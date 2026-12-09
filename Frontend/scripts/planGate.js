// ============================================================
//  FLOAST — planGate.js
//  Badge de plan en header + Modal de límite alcanzado + Toast
// ============================================================

import { PLANS, getUserPlan } from "./planService.js";

// ── Badge interactivo en el header (abre plans.html) ──────────
export function renderPlanBadge() {
  const plan = getUserPlan();
  const planInfo = PLANS[plan] || PLANS.spark;

  let badge = document.getElementById("planBadge");
  if (!badge) {
    badge = document.createElement("a");
    badge.id = "planBadge";
    badge.href = "plans.html";
    const userInfo = document.querySelector(".header-user-info");
    if (userInfo) userInfo.insertAdjacentElement("afterend", badge);
  }

  badge.title =
    plan === "spark"
      ? "Plan Spark · Ver planes y mejorar"
      : "Plan Sparkle Pro · Administrar plan";
  badge.className = `plan-badge plan-badge--${plan}`;
  badge.innerHTML = `
    <i data-lucide="${planInfo.icon}" class="plan-badge-icon"></i>
    <span>${planInfo.name}</span>
  `;

  if (typeof lucide !== "undefined") lucide.createIcons();
}

// ── Modal de límite alcanzado ─────────────────────────────────
// reason: "add" (crear nueva) | "enable" (rehabilitar deshabilitada)
export function showLimitModal(type, onContinueFree, _onUpgrade, reason = "add") {
  const existing = document.getElementById("limitModal");
  if (existing) existing.remove();

  const normalizedType = type === "edificio" ? "edificio" : "vivienda";
  const singularLabel =
    normalizedType === "vivienda" ? "vivienda activa" : "edificio activo";
  const limit = PLANS.spark.limits[normalizedType];

  const descText =
    reason === "enable"
      ? `Ya tienes <strong>${limit} ${singularLabel}</strong> en el plan gratuito. Para habilitar otra al mismo tiempo, deshabilita la actual o pásate a <strong>Sparkle</strong>.`
      : `Alcanzaste el límite de <strong>${limit} ${singularLabel}</strong> del plan gratuito. Actualiza a <strong>Sparkle</strong> para registrar inmuebles sin límite.`;

  const overlay = document.createElement("div");
  overlay.id = "limitModal";
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal limit-modal" role="dialog" aria-modal="true" aria-labelledby="limitModalTitle">

      <div class="limit-icon-wrap">
        <div class="limit-icon-ring">
          <i data-lucide="zap" class="limit-icon"></i>
        </div>
      </div>

      <div class="limit-content">
        <h3 class="limit-title" id="limitModalTitle">Límite del plan Spark alcanzado</h3>
        <p class="limit-desc">${descText}</p>
      </div>

      <div class="plan-compare">
        <div class="plan-compare-col plan-compare-col--spark">
          <div class="plan-compare-header">
            <i data-lucide="zap"></i>
            <span>Spark</span>
            <span class="plan-compare-label">Actual</span>
          </div>
          <ul class="plan-compare-list">
            <li><i data-lucide="check"></i>1 vivienda activa</li>
            <li><i data-lucide="check"></i>1 edificio activo</li>
            <li><i data-lucide="x" class="icon-no"></i>Inmuebles ilimitados</li>
            <li><i data-lucide="x" class="icon-no"></i>Insignia Pro</li>
          </ul>
        </div>
        <div class="plan-compare-col plan-compare-col--sparkle">
          <div class="plan-compare-header">
            <i data-lucide="sparkles"></i>
            <span>Sparkle</span>
            <span class="plan-compare-label plan-compare-label--pro">$${PLANS.sparkle.priceMonthly}/mes</span>
          </div>
          <ul class="plan-compare-list">
            <li><i data-lucide="check"></i>Viviendas ilimitadas</li>
            <li><i data-lucide="check"></i>Edificios ilimitados</li>
            <li><i data-lucide="check"></i>Insignia Pro en Explorar</li>
            <li><i data-lucide="check"></i>Soporte prioritario</li>
          </ul>
        </div>
      </div>

      <div class="limit-actions">
        <button type="button" class="btn-secondary limit-btn-free" id="limitKeepFree">
          Seguir en Spark
        </button>
        <button type="button" class="btn-upgrade" id="limitUpgrade">
          <i data-lucide="sparkles"></i>
          Cambiar a Sparkle
        </button>
      </div>

      <a href="plans.html" class="limit-details-link">
        Ver comparativa completa y facturación anual
        <i data-lucide="arrow-right"></i>
      </a>

    </div>
  `;

  document.body.appendChild(overlay);
  document.body.style.overflow = "hidden";
  if (typeof lucide !== "undefined") lucide.createIcons();

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeLimitModal(onContinueFree);
  });

  document.getElementById("limitKeepFree").addEventListener("click", () => {
    closeLimitModal(onContinueFree);
  });

  // Redirige siempre a la pasarela de pago (checkout.html)
  document.getElementById("limitUpgrade").addEventListener("click", () => {
    closeLimitModal();
    const returnTarget =
      reason === "add" ? "dashboard.html?action=new" : "dashboard.html";
    window.location.href = `checkout.html?plan=sparkle_monthly&returnTo=${encodeURIComponent(returnTarget)}`;
  });
}

// ── Cerrar modal ──────────────────────────────────────────────
function closeLimitModal(callback) {
  const modal = document.getElementById("limitModal");
  if (modal) modal.remove();
  document.body.style.overflow = "";
  if (callback) callback();
}

// ── Toast ─────────────────────────────────────────────────────
export function showToast(message) {
  const existing = document.getElementById("floastToast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.id = "floastToast";
  toast.className = "floast-toast";
  toast.textContent = message;
  document.body.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("floast-toast--visible"));

  setTimeout(() => {
    toast.classList.remove("floast-toast--visible");
    setTimeout(() => toast.remove(), 400);
  }, 3500);
}
