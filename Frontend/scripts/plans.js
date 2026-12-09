// ============================================================
//  FLOAST — plans.js
//  Lógica de la vista dedicada de Planes (Spark / Sparkle)
// ============================================================

import { onAuthChange } from "./auth.js";
import { openProfileModal } from "./profile.js";
import { renderUserMenu } from "./userMenu.js";
import { getProperties } from "./propertyService.js";
import {
  PLANS,
  getUserPlan,
  updateUserPlan,
  getPlanUsage,
  canDowngradeToSpark,
} from "./planService.js";
import { renderPlanBadge } from "./planGate.js";

// ── Estado ────────────────────────────────────────────────────
let activeUser = null;
let userProperties = [];
let billingCycle = "monthly"; // "monthly" | "yearly"

// ── DOM ───────────────────────────────────────────────────────
const currentPlanEyebrow = document.getElementById("currentPlanEyebrow");
const usageDisabledPill = document.getElementById("usageDisabledPill");
const usageDisabledText = document.getElementById("usageDisabledText");
const meterViviendaValue = document.getElementById("meterViviendaValue");
const meterViviendaFill = document.getElementById("meterViviendaFill");
const meterEdificioValue = document.getElementById("meterEdificioValue");
const meterEdificioFill = document.getElementById("meterEdificioFill");

const btnBillingMonthly = document.getElementById("btnBillingMonthly");
const btnBillingYearly = document.getElementById("btnBillingYearly");
const sparklePriceAmount = document.getElementById("sparklePriceAmount");
const sparklePricePeriod = document.getElementById("sparklePricePeriod");
const sparkleBillingNote = document.getElementById("sparkleBillingNote");

const sparkFeaturesList = document.getElementById("sparkFeaturesList");
const sparkleFeaturesList = document.getElementById("sparkleFeaturesList");
const sparkActivePill = document.getElementById("sparkActivePill");
const sparkleActivePill = document.getElementById("sparkleActivePill");
const btnSelectSpark = document.getElementById("btnSelectSpark");
const btnSelectSparkle = document.getElementById("btnSelectSparkle");

// ── Auth e Inicio ─────────────────────────────────────────────
onAuthChange(async (user) => {
  if (!user) {
    sessionStorage.setItem("redirect_after_login", "plans.html");
    window.location.href = "login.html";
    return;
  }

  activeUser = user;
  sessionStorage.setItem("floast_user", JSON.stringify(user));

  updateHeaderUser(user);
  renderFeatureLists();

  try {
    userProperties = await getProperties();
  } catch (err) {
    console.warn("No se pudieron cargar propiedades para medir consumo:", err);
    userProperties = [];
  }

  refreshPlanUI();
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

  const plan = getUserPlan(user);
  document.getElementById("userRole").textContent =
    `Plan ${plan.toUpperCase()} · Planes y Suscripción`;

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

// ── Listas de beneficios ──────────────────────────────────────
function renderFeatureLists() {
  const buildList = (features) =>
    features
      .map(
        (f) => `
        <li class="${f.included ? "" : "excluded"}">
          <i data-lucide="${f.included ? "check" : "x"}"></i>
          <span>${f.text}</span>
        </li>`
      )
      .join("");

  sparkFeaturesList.innerHTML = buildList(PLANS.spark.features);
  sparkleFeaturesList.innerHTML = buildList(PLANS.sparkle.features);
}

// ── Estado del plan y medidores ───────────────────────────────
function refreshPlanUI() {
  const plan = getUserPlan(activeUser);
  const isPro = plan === "sparkle";
  const usage = getPlanUsage(plan, userProperties);

  currentPlanEyebrow.classList.toggle("is-pro", isPro);
  currentPlanEyebrow.innerHTML = isPro
    ? `<i data-lucide="sparkles"></i> Plan actual: Sparkle (Pro)`
    : `<i data-lucide="zap"></i> Plan actual: Spark (Gratis)`;

  if (usage.totalDisabled > 0) {
    usageDisabledPill.hidden = false;
    usageDisabledText.textContent =
      `${usage.totalDisabled} deshabilitada${usage.totalDisabled === 1 ? "" : "s"} (sin consumir cupo)`;
  } else {
    usageDisabledPill.hidden = true;
  }

  updateMeter(meterViviendaValue, meterViviendaFill, usage.vivienda);
  updateMeter(meterEdificioValue, meterEdificioFill, usage.edificio);

  sparkActivePill.hidden = isPro;
  sparkleActivePill.hidden = !isPro;

  if (isPro) {
    btnSelectSpark.disabled = false;
    btnSelectSpark.textContent = "Cambiar a Spark (Gratis)";

    btnSelectSparkle.disabled = true;
    btnSelectSparkle.innerHTML = `<i data-lucide="check-circle-2"></i> Plan activo`;
  } else {
    btnSelectSpark.disabled = true;
    btnSelectSpark.textContent = "Plan actual";

    btnSelectSparkle.disabled = false;
    btnSelectSparkle.innerHTML = `<i data-lucide="sparkles"></i> Actualizar a Sparkle`;
  }

  if (activeUser) {
    activeUser.plan = plan;
    updateHeaderUser(activeUser);
  }

  updateBillingPrices();
  lucide.createIcons();
}

function updateMeter(valueEl, fillEl, slot) {
  fillEl.classList.remove("is-full", "is-unlimited");

  if (slot.isUnlimited) {
    valueEl.textContent = `${slot.used} / Ilimitadas`;
    fillEl.style.width = "100%";
    fillEl.classList.add("is-unlimited");
    return;
  }

  const pct = Math.min(100, Math.round((slot.used / slot.limit) * 100));
  valueEl.textContent = `${slot.used} / ${slot.limit}`;
  fillEl.style.width = `${pct}%`;
  if (slot.reached) fillEl.classList.add("is-full");
}

// ── Toggle Mensual / Anual ────────────────────────────────────
function updateBillingPrices() {
  const isYearly = billingCycle === "yearly";
  btnBillingMonthly.classList.toggle("active", !isYearly);
  btnBillingMonthly.setAttribute("aria-checked", String(!isYearly));
  btnBillingYearly.classList.toggle("active", isYearly);
  btnBillingYearly.setAttribute("aria-checked", String(isYearly));

  if (isYearly) {
    sparklePriceAmount.textContent = `$${PLANS.sparkle.priceYearly.toLocaleString("es-MX")}`;
    sparklePricePeriod.textContent = "MXN / año";
    sparkleBillingNote.textContent = "Equivalente a $124 MXN/mes · 2 meses gratis.";
  } else {
    sparklePriceAmount.textContent = `$${PLANS.sparkle.priceMonthly.toLocaleString("es-MX")}`;
    sparklePricePeriod.textContent = "MXN / mes";
    sparkleBillingNote.textContent = "Cancela o cambia de plan cuando quieras.";
  }
}

btnBillingMonthly.addEventListener("click", () => {
  billingCycle = "monthly";
  updateBillingPrices();
});

btnBillingYearly.addEventListener("click", () => {
  billingCycle = "yearly";
  updateBillingPrices();
});

// ── Upgrade a Sparkle: redirige a la vista de pago checkout.html ──
btnSelectSparkle.addEventListener("click", () => {
  const planId =
    billingCycle === "yearly" ? "sparkle_yearly" : "sparkle_monthly";
  window.location.href = `checkout.html?plan=${planId}&returnTo=dashboard.html`;
});

// ── Downgrade a Spark (valida cupo activo 1 + 1) ──────────────
btnSelectSpark.addEventListener("click", async () => {
  if (!activeUser) return;

  const check = canDowngradeToSpark(userProperties);

  if (!check.allowed) {
    const detalles = [];
    if (check.excessViviendas > 0) {
      detalles.push(
        `${check.excessViviendas} vivienda${check.excessViviendas === 1 ? "" : "s"}`
      );
    }
    if (check.excessEdificios > 0) {
      detalles.push(
        `${check.excessEdificios} edificio${check.excessEdificios === 1 ? "" : "s"}`
      );
    }

    const res = await Swal.fire({
      icon: "warning",
      title: "Deshabilita tus excedentes primero",
      text: `El plan Spark permite máximo 1 vivienda activa y 1 edificio activo. Deshabilita ${detalles.join(" y ")} en Mis Propiedades para bajar de plan sin perder tu historial.`,
      background: "#141416",
      color: "#F0EEE8",
      iconColor: "#F2B200",
      showCancelButton: true,
      confirmButtonText: "Ir a Mis Propiedades",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#F27000",
    });

    if (res.isConfirmed) {
      window.location.href = "dashboard.html";
    }
    return;
  }

  const confirm = await Swal.fire({
    icon: "question",
    title: "¿Cambiar al plan Spark?",
    text: "Tu cuenta volverá al límite de 1 vivienda activa y 1 edificio activo.",
    background: "#141416",
    color: "#F0EEE8",
    showCancelButton: true,
    confirmButtonText: "Sí, cambiar a Spark",
    cancelButtonText: "Cancelar",
    confirmButtonColor: "#F27000",
  });

  if (!confirm.isConfirmed) return;

  await updateUserPlan(activeUser.uid, "spark");
  refreshPlanUI();

  Swal.fire({
    icon: "info",
    title: "Plan actualizado a Spark",
    text: "Puedes regresar a Sparkle cuando lo necesites.",
    background: "#141416",
    color: "#F0EEE8",
    confirmButtonColor: "#F27000",
  });
});

// ── Helpers ───────────────────────────────────────────────────
function getInitials(name) {
  return (name || "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}
