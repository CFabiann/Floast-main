// ============================================================
//  FLOAST — planService.js
//  Gestión del plan del usuario: Spark (gratis) y Sparkle (Pro)
//
//  REGLA DE CUPOS (solo propiedades activas; "deshabilitada" no cuenta):
//  - Spark:   1 vivienda activa + 1 edificio activo
//  - Sparkle: viviendas y edificios ilimitados
// ============================================================

import { db } from "./firebase.js";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";

const USER_PLAN_API = "https://floast-api.onrender.com/api/users";

export const PLANS = {
  spark: {
    id: "spark",
    name: "Spark",
    label: "Gratis",
    priceMonthly: 0,
    priceYearly: 0,
    limits: { vivienda: 1, edificio: 1 },
    color: "var(--color-text-muted)",
    icon: "zap",
    features: [
      { text: "Hasta 1 vivienda activa", included: true },
      { text: "Hasta 1 edificio activo", included: true },
      { text: "Hasta 5 fotos por inmueble y unidad", included: true },
      { text: "Gestión de pagos, comprobantes y reseñas", included: true },
      { text: "Propiedades y edificios ilimitados", included: false },
      { text: "Insignia Pro en el explorador", included: false },
    ],
  },
  sparkle: {
    id: "sparkle",
    name: "Sparkle",
    label: "Pro",
    priceMonthly: 149,
    priceYearly: 1490,
    limits: { vivienda: Infinity, edificio: Infinity },
    color: "var(--color-accent-bright)",
    icon: "sparkles",
    features: [
      { text: "Viviendas activas ilimitadas", included: true },
      { text: "Edificios activos ilimitados", included: true },
      { text: "Hasta 5 fotos por inmueble y unidad", included: true },
      { text: "Gestión completa de pagos y validaciones", included: true },
      { text: "Insignia destacada Pro en Explorar", included: true },
      { text: "Soporte prioritario para arrendadores", included: true },
    ],
  },
};

// ── Helpers de normalización ──────────────────────────────────
export function normalizePropertyType(type) {
  const safe = (type || "").toLowerCase().trim();
  if (safe === "casa" || safe === "vivienda") return "vivienda";
  if (safe === "edificio") return "edificio";
  return safe || "vivienda";
}

export function isPropertyActive(prop) {
  return (prop?.status || "").toLowerCase().trim() !== "deshabilitada";
}

// ── Obtener plan actual ───────────────────────────────────────
export function getUserPlan(userObj = null) {
  if (userObj?.plan) return userObj.plan.toLowerCase();
  const stored = sessionStorage.getItem("floast_user");
  const user = stored ? JSON.parse(stored) : {};
  return (user.plan || "spark").toLowerCase();
}

// ── Guardar plan localmente en sesión ─────────────────────────
export function setUserPlan(plan) {
  const normalized = (plan || "spark").toLowerCase();
  const stored = sessionStorage.getItem("floast_user");
  const user = stored ? JSON.parse(stored) : {};
  user.plan = normalized;
  sessionStorage.setItem("floast_user", JSON.stringify(user));
  return normalized;
}

// ── Actualizar plan (Spring Boot + respaldo Firestore) ────────
export async function updateUserPlan(userId, newPlan) {
  const normalized = (newPlan || "spark").toLowerCase();
  setUserPlan(normalized);

  // 1. Intentar actualizar en el backend Spring Boot
  if (userId) {
    try {
      const res = await fetch(
        `${USER_PLAN_API}/${encodeURIComponent(userId)}/plan`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan: normalized }),
        }
      );
      if (res.ok) {
        return { plan: normalized, synced: "backend" };
      }
    } catch (err) {
      console.warn("Endpoint de plan en backend aún no disponible, usando Firestore:", err.message);
    }

    // 2. Respaldo persistente en Firestore (users/{uid})
    try {
      await setDoc(
        doc(db, "users", userId),
        { plan: normalized, planUpdatedAt: serverTimestamp() },
        { merge: true }
      );
      return { plan: normalized, synced: "firestore" };
    } catch (err) {
      console.warn("No se pudo guardar el plan en Firestore, guardado en sesión:", err.message);
    }
  }

  return { plan: normalized, synced: "session" };
}

// ── Calcular consumo actual (solo propiedades activas) ────────
export function getPlanUsage(plan, properties = []) {
  const planKey = (plan || "spark").toLowerCase();
  const limits = PLANS[planKey]?.limits || PLANS.spark.limits;

  const activeProps = properties.filter(isPropertyActive);
  const disabledCount = properties.length - activeProps.length;

  const usedViviendas = activeProps.filter(
    (p) => normalizePropertyType(p.type) === "vivienda"
  ).length;
  const usedEdificios = activeProps.filter(
    (p) => normalizePropertyType(p.type) === "edificio"
  ).length;

  const buildSlot = (used, limit) => ({
    used,
    limit,
    isUnlimited: !Number.isFinite(limit),
    remaining: Number.isFinite(limit) ? Math.max(0, limit - used) : Infinity,
    reached: Number.isFinite(limit) ? used >= limit : false,
  });

  return {
    plan: planKey,
    vivienda: buildSlot(usedViviendas, limits.vivienda),
    edificio: buildSlot(usedEdificios, limits.edificio),
    totalActive: activeProps.length,
    totalDisabled: disabledCount,
  };
}

// ── Verificar si puede agregar una propiedad activa ───────────
export function canAddProperty(plan, properties, newType) {
  const normalizedType = normalizePropertyType(newType);
  const usage = getPlanUsage(plan, properties);
  const slot = usage[normalizedType];

  if (!slot) return { allowed: true };

  if (slot.reached) {
    return {
      allowed: false,
      type: normalizedType,
      current: slot.used,
      limit: slot.limit,
    };
  }
  return { allowed: true, type: normalizedType, current: slot.used, limit: slot.limit };
}

// ── Verificar si puede habilitar una propiedad deshabilitada ──
export function canEnableProperty(plan, properties, propToEnable) {
  if (!propToEnable) return { allowed: true };
  // Excluimos el inmueble objetivo por seguridad y evaluamos el cupo activo actual
  const others = properties.filter((p) => p.id !== propToEnable.id);
  return canAddProperty(plan, others, propToEnable.type);
}

// ── Verificar si puede bajar de Sparkle a Spark ───────────────
export function canDowngradeToSpark(properties = []) {
  const sparkUsage = getPlanUsage("spark", properties);
  const excessViviendas = Math.max(0, sparkUsage.vivienda.used - PLANS.spark.limits.vivienda);
  const excessEdificios = Math.max(0, sparkUsage.edificio.used - PLANS.spark.limits.edificio);

  return {
    allowed: excessViviendas === 0 && excessEdificios === 0,
    excessViviendas,
    excessEdificios,
    usage: sparkUsage,
  };
}
