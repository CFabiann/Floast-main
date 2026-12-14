// ============================================================
//  FLOAST — checkoutService.js
//  Capa de comunicación para suscripciones con Mercado Pago.
//
//  SEGURIDAD (PCI-DSS):
//  - Nunca captura ni envía número de tarjeta, vencimiento ni CVV.
//  - Nunca envía el monto al backend: Spring Boot resuelve el precio
//    real consultando el planId en Firestore.
// ============================================================

import { auth } from "./firebase.js";
import { PLANS, updateUserPlan } from "./planService.js";

// Pega aquí tu Public Key de Mercado Pago cuando el equipo la genere:
// - Sandbox (Pruebas):    "TEST-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
// - Producción (Real):    "APP_USR-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
// Mientras quede vacía (""), checkout.html activa automáticamente el simulador seguro.
export const MP_PUBLIC_KEY = "APP_USR-264fb0a7-6669-4fc4-b03d-a0aac4510c77";

const CHECKOUT_API_URL = "https://floast-api.onrender.com/api/payments/checkout";

// Catálogo sincronizado con los IDs que César definirá en la colección `plans` de Firestore
export const CHECKOUT_PLANS = {
  sparkle_monthly: {
    planId: "sparkle_monthly",
    targetPlan: "sparkle",
    name: "Sparkle Pro",
    cycle: "monthly",
    cycleLabel: "Suscripción mensual",
    periodText: "MXN / mes",
    // Solo referencial para UI y para inicializar el Brick; el backend NO recibe este campo
    displayAmount: PLANS.sparkle.priceMonthly,
    equivNote: "Renovación mensual · Cancela cuando quieras.",
  },
  sparkle_yearly: {
    planId: "sparkle_yearly",
    targetPlan: "sparkle",
    name: "Sparkle Pro",
    cycle: "yearly",
    cycleLabel: "Suscripción anual (ahorro de 2 meses)",
    periodText: "MXN / año",
    displayAmount: PLANS.sparkle.priceYearly,
    equivNote: "Equivalente a $124 MXN/mes · Un solo pago anual.",
  },
};

export function hasMercadoPagoKey() {
  return Boolean(MP_PUBLIC_KEY && MP_PUBLIC_KEY.trim().length > 0);
}

export function getCheckoutPlanConfig(planId) {
  return CHECKOUT_PLANS[planId] || CHECKOUT_PLANS.sparkle_monthly;
}

/**
 * Genera una llave única por intento de pago para prevenir cobros duplicados
 * (el backend la reenvía en el header X-Idempotency-Key hacia Mercado Pago).
 */
export function generateIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `floast-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Traduce códigos de respuesta de Mercado Pago a mensajes claros para el usuario.
 */
export function getMercadoPagoErrorMessage(statusDetail, fallbackMessage = "") {
  const map = {
    cc_rejected_insufficient_amount:
      "Tu tarjeta no cuenta con fondos suficientes. Intenta con otra tarjeta o verifica tu saldo.",
    cc_rejected_bad_filled_security_code:
      "El código de seguridad (CVV) es incorrecto. Revísalo e intenta nuevamente.",
    cc_rejected_bad_filled_date:
      "La fecha de vencimiento ingresada no es válida. Verifica los datos de tu tarjeta.",
    cc_rejected_bad_filled_card_number:
      "El número de tarjeta es incorrecto. Revísalo y vuelve a intentarlo.",
    cc_rejected_bad_filled_other:
      "Algunos datos de la tarjeta no coinciden. Verifica la información e intenta de nuevo.",
    cc_rejected_call_for_authorize:
      "Tu banco requiere autorización para completar este cargo. Comunícate con tu banco o usa otra tarjeta.",
    cc_rejected_card_disabled:
      "Esta tarjeta se encuentra inactiva o bloqueada para compras en línea. Actívala en tu app bancaria o prueba con otra.",
    cc_rejected_duplicated_payment:
      "Detectamos un pago reciente por el mismo concepto. Revisa tu estado antes de reintentar.",
    cc_rejected_high_risk:
      "El pago fue declinado por medidas de seguridad. Intenta con otro método de pago.",
    cc_rejected_max_attempts:
      "Alcanzaste el límite de intentos con esta tarjeta. Prueba con una tarjeta diferente.",
    cc_rejected_other_reason:
      "El banco emisor declinó la transacción. Intenta con otra tarjeta.",
    pending_contingency:
      "Tu pago está siendo procesado por el banco. Te avisaremos en cuanto se acredite.",
    pending_review_manual:
      "Tu pago quedó en revisión de seguridad (menos de 48 h). No vuelvas a realizar el cargo.",
  };

  return (
    map[statusDetail] ||
    fallbackMessage ||
    "No fue posible procesar el pago. Verifica tu tarjeta o intenta nuevamente."
  );
}

/**
 * Envía el token generado por Mercado Pago Brick al backend de Floast.
 * Si el servidor aún no expone POST /api/payments/checkout, ejecuta
 * el flujo simulado localmente para permitir pruebas completas en frontend.
 */
export async function processSubscriptionCheckout({
  userId,
  planId,
  token,
  paymentMethodId,
  issuerId,
  installments = 1,
  payerEmail,
  idempotencyKey,
  simulatedScenario = null,
}) {
  // Payload limpio hacia Spring Boot (SIN monto / amount por seguridad)
  const payload = {
    userId,
    planId,
    token,
    paymentMethodId: paymentMethodId || "visa",
    issuerId: issuerId ? String(issuerId) : null,
    installments: Number(installments) || 1,
    payerEmail: payerEmail || "",
    idempotencyKey: idempotencyKey || generateIdempotencyKey(),
  };

  // Si estamos usando el simulador del frontend (sin Public Key), simulamos directo
  if (simulatedScenario) {
    return await runSimulatedCheckout(payload, simulatedScenario);
  }

  // Obtener JWT de Firebase Auth para que Daniel valide la sesión en Spring Boot
  const headers = { "Content-Type": "application/json" };
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (idToken) {
      headers["Authorization"] = `Bearer ${idToken}`;
    }
  } catch (err) {
    console.warn("No se pudo adjuntar token de Firebase:", err.message);
  }

  try {
    const res = await fetch(CHECKOUT_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return {
        ok: false,
        status: data.status || "rejected",
        statusDetail: data.statusDetail || "cc_rejected_other_reason",
        message: getMercadoPagoErrorMessage(data.statusDetail, data.message),
      };
    }

    const isApproved =
      data.status === "approved" || data.status === "succeeded";

    if (isApproved) {
      await updateUserPlan(userId, data.newPlan || "sparkle");
      return {
        ok: true,
        status: "approved",
        statusDetail: data.statusDetail || "accredited",
        paymentId: data.paymentId || `MP-${Date.now()}`,
        newPlan: data.newPlan || "sparkle",
        message:
          data.message || "Tu suscripción Sparkle Pro fue activada correctamente.",
      };
    }

    return {
      ok: false,
      status: data.status || "rejected",
      statusDetail: data.statusDetail || "cc_rejected_other_reason",
      message: getMercadoPagoErrorMessage(data.statusDetail, data.message),
    };
  } catch (networkErr) {
    console.error("Error conectando con POST /api/payments/checkout:", networkErr);
    return {
      ok: false,
      status: "network_error",
      statusDetail: "network_error",
      message:
        "No se pudo conectar con el servidor de pagos de Floast. Verifica que el backend esté activo e intenta de nuevo.",
    };
  }
}

// ── Simulador local (solo activo cuando MP_PUBLIC_KEY está vacía) ──
async function runSimulatedCheckout(payload, scenario) {
  await new Promise((resolve) => setTimeout(resolve, 1300));

  if (scenario === "approved") {
    await updateUserPlan(payload.userId, "sparkle");
    return {
      ok: true,
      simulated: true,
      status: "approved",
      statusDetail: "accredited",
      paymentId: `SANDBOX-${Math.floor(100000000 + Math.random() * 900000000)}`,
      newPlan: "sparkle",
      message: "Pago simulado aprobado. Tu plan Sparkle Pro quedó activo.",
    };
  }

  return {
    ok: false,
    simulated: true,
    status: "rejected",
    statusDetail: scenario,
    message: getMercadoPagoErrorMessage(scenario),
  };
}
