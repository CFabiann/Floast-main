// ============================================================
//  FLOAST — checkout.js
//  Montaje del Card Payment Brick de Mercado Pago y flujo de cobro.
// ============================================================

import { onAuthChange } from "./auth.js";
import { openProfileModal } from "./profile.js";
import { renderUserMenu } from "./userMenu.js";
import { PLANS, getUserPlan } from "./planService.js";
import { renderPlanBadge } from "./planGate.js";
import {
  MP_PUBLIC_KEY,
  hasMercadoPagoKey,
  getCheckoutPlanConfig,
  generateIdempotencyKey,
  processSubscriptionCheckout,
} from "./checkoutService.js";

// ── Estado global ─────────────────────────────────────────────
let activeUser = null;
let selectedPlanId = "sparkle_monthly";
let returnToUrl = "dashboard.html";
let mpBrickController = null;
let isProcessing = false;

// ── DOM ───────────────────────────────────────────────────────
const checkoutLoading = document.getElementById("checkoutLoading");
const alreadyProState = document.getElementById("alreadyProState");
const checkoutGrid = document.getElementById("checkoutGrid");
const checkoutSuccessState = document.getElementById("checkoutSuccessState");

const modeBadge = document.getElementById("modeBadge");
const checkoutErrorBanner = document.getElementById("checkoutErrorBanner");
const checkoutErrorTitle = document.getElementById("checkoutErrorTitle");
const checkoutErrorText = document.getElementById("checkoutErrorText");
const btnDismissError = document.getElementById("btnDismissError");

const brickLoadingState = document.getElementById("brickLoadingState");
const brickContainer = document.getElementById("cardPaymentBrick_container");
const sandboxSimulatorBox = document.getElementById("sandboxSimulatorBox");
const processingOverlay = document.getElementById("processingOverlay");

// Resumen
const summaryCycleMonthly = document.getElementById("summaryCycleMonthly");
const summaryCycleYearly = document.getElementById("summaryCycleYearly");
const summaryPlanName = document.getElementById("summaryPlanName");
const summaryPlanCycle = document.getElementById("summaryPlanCycle");
const summaryPlanPrice = document.getElementById("summaryPlanPrice");
const summaryPlanPeriod = document.getElementById("summaryPlanPeriod");
const summaryPlanEquiv = document.getElementById("summaryPlanEquiv");
const summaryFeaturesList = document.getElementById("summaryFeaturesList");
const summarySubtotal = document.getElementById("summarySubtotal");
const summaryTotalAmount = document.getElementById("summaryTotalAmount");

// Éxito
const successPlanLabel = document.getElementById("successPlanLabel");
const successPaymentId = document.getElementById("successPaymentId");
const successDate = document.getElementById("successDate");
const successAmount = document.getElementById("successAmount");
const btnSuccessPrimary = document.getElementById("btnSuccessPrimary");

// ── Leer parámetros de URL (?plan=sparkle_yearly&returnTo=...) ─
function readUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const planParam = params.get("plan");
  if (planParam === "sparkle_yearly" || planParam === "sparkle_monthly") {
    selectedPlanId = planParam;
  }

  const returnParam = params.get("returnTo");
  if (returnParam && /^[\w-]+\.html(\?[\w=&%.-]*)?$/.test(returnParam)) {
    returnToUrl = returnParam;
  }
}

// ── Auth e Inicialización ─────────────────────────────────────
readUrlParams();

onAuthChange(async (user) => {
  if (!user) {
    sessionStorage.setItem(
      "redirect_after_login",
      "checkout.html" + window.location.search
    );
    window.location.href = "login.html";
    return;
  }

  activeUser = user;
  sessionStorage.setItem("floast_user", JSON.stringify(user));
  updateHeaderUser(user);

  checkoutLoading.hidden = true;

  // Si ya es Sparkle Pro, evitar cobro duplicado
  if (getUserPlan(user) === "sparkle") {
    alreadyProState.hidden = false;
    checkoutGrid.hidden = true;
    lucide.createIcons();
    return;
  }

  alreadyProState.hidden = true;
  checkoutGrid.hidden = false;
  renderPlanSummary();
  await initPaymentMethodUI();
  lucide.createIcons();
});

// ── Header y Perfil ───────────────────────────────────────────
function updateHeaderUser(user) {
  renderUserMenu(document.getElementById("userMenuRoot"), user, {
    redirectTo: "login.html",
  });
  renderPlanBadge();

  const name = user.name || user.displayName || user.email || "Usuario";
  document.getElementById("userName").textContent = name;
  document.getElementById("avatarInitials").textContent = getInitials(name);

  const avatarEl = document.getElementById("avatarBtn");
  const initialsEl = document.getElementById("avatarInitials");
  let imgEl = document.getElementById("avatarHeaderImg");

  if (user.avatar) {
    if (!imgEl) {
      imgEl = document.createElement("img");
      imgEl.id = "avatarHeaderImg";
      imgEl.alt = "Avatar";
      imgEl.style.cssText =
        "width:100%;height:100%;object-fit:cover;border-radius:50%;position:absolute;inset:0;";
      avatarEl.style.position = "relative";
      avatarEl.appendChild(imgEl);
    }
    imgEl.src = "../assets/resources/" + user.avatar;
    imgEl.hidden = false;
    initialsEl.style.opacity = "0";
    imgEl.onerror = () => {
      imgEl.hidden = true;
      initialsEl.style.opacity = "1";
    };
  } else {
    if (imgEl) imgEl.hidden = true;
    initialsEl.style.opacity = "1";
  }
}

document.getElementById("avatarBtn")?.addEventListener("click", () => {
  const storedUser = JSON.parse(sessionStorage.getItem("floast_user") || "{}");
  openProfileModal(storedUser, (updatedUser) => {
    activeUser = { ...activeUser, ...updatedUser };
    updateHeaderUser(activeUser);
  });
});

// ── Resumen del plan y cambio de ciclo ────────────────────────
function renderPlanSummary() {
  const cfg = getCheckoutPlanConfig(selectedPlanId);
  const formattedPrice = `$${cfg.displayAmount.toLocaleString("es-MX")}`;

  summaryPlanName.textContent = cfg.name;
  summaryPlanCycle.textContent = cfg.cycleLabel;
  summaryPlanPrice.textContent = formattedPrice;
  summaryPlanPeriod.textContent = cfg.periodText;
  summaryPlanEquiv.textContent = cfg.equivNote;
  summarySubtotal.textContent = `${formattedPrice} MXN`;
  summaryTotalAmount.textContent = `${formattedPrice} MXN`;

  const isYearly = cfg.cycle === "yearly";
  summaryCycleMonthly.classList.toggle("active", !isYearly);
  summaryCycleYearly.classList.toggle("active", isYearly);

  summaryFeaturesList.innerHTML = PLANS.sparkle.features
    .filter((f) => f.included)
    .map(
      (f) => `
      <li>
        <i data-lucide="check"></i>
        <span>${f.text}</span>
      </li>`
    )
    .join("");

  lucide.createIcons();
}

[summaryCycleMonthly, summaryCycleYearly].forEach((btn) => {
  btn.addEventListener("click", async () => {
    const newPlanId = btn.dataset.planId;
    if (isProcessing || newPlanId === selectedPlanId) return;

    selectedPlanId = newPlanId;
    renderPlanSummary();
    hideErrorBanner();

    // Actualizar URL sin recargar
    const url = new URL(window.location.href);
    url.searchParams.set("plan", selectedPlanId);
    window.history.replaceState({}, "", url.toString());

    // Si Mercado Pago Brick está montado, remontarlo con el nuevo monto referencial
    if (hasMercadoPagoKey()) {
      await mountMercadoPagoBrick();
    }
  });
});

// ── Inicialización de Mercado Pago Brick o Simulador ──────────
async function initPaymentMethodUI() {
  if (hasMercadoPagoKey()) {
    sandboxSimulatorBox.hidden = true;
    const isTestKey = MP_PUBLIC_KEY.startsWith("TEST-");
    modeBadge.classList.toggle("is-sandbox", isTestKey);
    modeBadge.innerHTML = isTestKey
      ? `<i data-lucide="flask-conical"></i><span>Mercado Pago · Sandbox</span>`
      : `<i data-lucide="lock"></i><span>Mercado Pago · Pago Seguro</span>`;

    await mountMercadoPagoBrick();
  } else {
    brickLoadingState.hidden = true;
    brickContainer.innerHTML = "";
    sandboxSimulatorBox.hidden = false;
    modeBadge.classList.add("is-sandbox");
    modeBadge.innerHTML = `<i data-lucide="flask-conical"></i><span>Modo Simulación</span>`;
  }

  lucide.createIcons();
}

async function mountMercadoPagoBrick() {
  if (typeof window.MercadoPago === "undefined") {
    showErrorBanner(
      "SDK no disponible",
      "No se pudo cargar el script oficial de Mercado Pago. Revisa tu conexión e intenta recargar la página."
    );
    return;
  }

  // Desmontar instancia previa antes de volver a crear (evita iframes duplicados)
  if (mpBrickController) {
    try {
      await mpBrickController.unmount();
    } catch (_) {
      // Ignorar si ya fue desmontado
    }
    mpBrickController = null;
  }

  brickContainer.innerHTML = "";
  brickLoadingState.hidden = false;

  const cfg = getCheckoutPlanConfig(selectedPlanId);
  const mp = new window.MercadoPago(MP_PUBLIC_KEY, { locale: "es-MX" });
  const bricksBuilder = mp.bricks();

  const settings = {
    initialization: {
      amount: cfg.displayAmount,
      payer: {
        email: activeUser?.email || "",
      },
    },
    customization: {
      visual: {
        style: {
          theme: "dark",
          customVariables: {
            baseColor: "#F27000",
            baseColorFirstVariant: "#FF8C00",
            baseColorSecondVariant: "#C84E00",
            formBackgroundColor: "transparent",
            inputBackgroundColor: "rgba(255, 255, 255, 0.05)",
            textPrimaryColor: "#F0EEE8",
            textSecondaryColor: "rgba(240, 238, 232, 0.55)",
            borderRadiusMedium: "10px",
            borderRadiusLarge: "14px",
          },
        },
        texts: {
          formSubmit: `Pagar $${cfg.displayAmount.toLocaleString("es-MX")} MXN`,
        },
      },
      paymentMethods: {
        maxInstallments: 1,
      },
    },
    callbacks: {
      onReady: () => {
        brickLoadingState.hidden = true;
      },
      onSubmit: (cardFormData) => {
        return new Promise(async (resolve, reject) => {
          if (isProcessing) {
            reject();
            return;
          }

          const success = await executeCheckout({
            token: cardFormData.token,
            paymentMethodId: cardFormData.payment_method_id,
            issuerId: cardFormData.issuer_id,
            installments: cardFormData.installments || 1,
            payerEmail: cardFormData.payer?.email || activeUser?.email || "",
          });

          if (success) {
            resolve();
          } else {
            reject();
          }
        });
      },
      onError: (error) => {
        console.error("Error interno en Mercado Pago Brick:", error);
        brickLoadingState.hidden = true;
        showErrorBanner(
          "Revisa los datos de tu tarjeta",
          "Ocurrió un problema al validar el formulario seguro. Verifica los campos e intenta de nuevo."
        );
      },
    },
  };

  try {
    mpBrickController = await bricksBuilder.create(
      "cardPayment",
      "cardPaymentBrick_container",
      settings
    );
  } catch (err) {
    console.error("No se pudo montar CardPayment Brick:", err);
    brickLoadingState.hidden = true;
    showErrorBanner(
      "Error inicializando pasarela",
      "Verifica que MP_PUBLIC_KEY sea una llave pública válida de Mercado Pago."
    );
  }
}

// ── Botones del simulador (cuando MP_PUBLIC_KEY está vacía) ───
document.querySelectorAll("[data-sim-scenario]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    if (isProcessing) return;
    const scenario = btn.dataset.simScenario;

    await executeCheckout({
      token: `mp_test_tok_${Math.random().toString(36).slice(2, 14)}`,
      paymentMethodId: "visa",
      issuerId: "24",
      installments: 1,
      payerEmail: activeUser?.email || "",
      simulatedScenario: scenario,
    });
  });
});

// ── Ejecución unificada del cobro ─────────────────────────────
async function executeCheckout({
  token,
  paymentMethodId,
  issuerId,
  installments,
  payerEmail,
  simulatedScenario = null,
}) {
  isProcessing = true;
  hideErrorBanner();
  setProcessingState(true);

  try {
    const result = await processSubscriptionCheckout({
      userId: activeUser?.uid || "",
      planId: selectedPlanId,
      token,
      paymentMethodId,
      issuerId,
      installments,
      payerEmail,
      idempotencyKey: generateIdempotencyKey(),
      simulatedScenario,
    });

    if (result.ok) {
      // Actualizar usuario en memoria, menú y badge inmediatamente
      activeUser = { ...activeUser, plan: result.newPlan || "sparkle" };
      sessionStorage.setItem("floast_user", JSON.stringify(activeUser));
      updateHeaderUser(activeUser);

      showSuccessScreen(result);
      return true;
    }

    showErrorBanner("Pago rechazado", result.message);
    return false;
  } catch (err) {
    console.error("Error inesperado en checkout:", err);
    showErrorBanner(
      "Error inesperado",
      "Ocurrió un problema al procesar la solicitud. Intenta nuevamente."
    );
    return false;
  } finally {
    isProcessing = false;
    setProcessingState(false);
  }
}

// ── Estados visuales ──────────────────────────────────────────
function setProcessingState(loading) {
  processingOverlay.hidden = !loading;
  document.querySelectorAll("[data-sim-scenario], .cycle-chip").forEach((el) => {
    el.disabled = loading;
  });
}

function showErrorBanner(title, message) {
  checkoutErrorTitle.textContent = title;
  checkoutErrorText.textContent = message;
  checkoutErrorBanner.hidden = false;
  checkoutErrorBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
  lucide.createIcons();
}

function hideErrorBanner() {
  checkoutErrorBanner.hidden = true;
}

btnDismissError?.addEventListener("click", hideErrorBanner);

function showSuccessScreen(result) {
  const cfg = getCheckoutPlanConfig(selectedPlanId);

  checkoutGrid.hidden = true;
  alreadyProState.hidden = true;
  checkoutSuccessState.hidden = false;

  successPlanLabel.textContent = `${cfg.name} · ${cfg.cycle === "yearly" ? "Anual" : "Mensual"}`;
  successPaymentId.textContent = result.paymentId || "—";
  successDate.textContent = new Date().toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  successAmount.textContent = `$${cfg.displayAmount.toLocaleString("es-MX")} MXN`;

  if (returnToUrl && returnToUrl !== "dashboard.html") {
    btnSuccessPrimary.href = returnToUrl;
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
  lucide.createIcons();
}

function getInitials(name) {
  return (name || "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}
