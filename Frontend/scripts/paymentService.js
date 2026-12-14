// ============================================================
//  FLOAST — paymentService.js
//  Capa de datos para periodos de renta y validación de comprobantes.
// ============================================================

const API_BASE = "https://floast-api.onrender.com/api/payments";

// Datos locales de respaldo para probar el frontend antes del backend
let MOCK_PAYMENTS = [
  {
    id: "pay_101",
    propertyId: "prop_1",
    propertyName: "Casa Residencial Norte",
    unitLabel: "Propiedad completa",
    landlordId: "owner_1",
    landlordName: "Juan Ramírez",
    tenantName: "Carlos Méndez",
    tenantEmail: "carlos.mendez@gmail.com",
    periodLabel: "Diciembre 2026",
    dueDate: "2026-12-05",
    amount: 6500,
    status: "en_revision", // por_vencer | vencido | en_revision | aprobado | rechazado
    receiptUrl: "https://placehold.co/600x900/18181b/f59e0b?text=Comprobante+SPEI+%0A%246%2C500+MXN",
    referenceCode: "SPEI-8849201",
    notes: "Transferencia desde BBVA",
    uploadedAt: "2026-12-02",
    validatedAt: null,
    rejectionReason: ""
  },
  {
    id: "pay_102",
    propertyId: "prop_2",
    propertyName: "Edificio Central",
    unitLabel: "Habitación 1",
    landlordId: "owner_1",
    landlordName: "Juan Ramírez",
    tenantName: "Laura Pérez Díaz",
    tenantEmail: "laura.pd@gmail.com",
    periodLabel: "Diciembre 2026",
    dueDate: "2026-12-06",
    amount: 3200,
    status: "por_vencer",
    receiptUrl: null,
    referenceCode: "",
    notes: "",
    uploadedAt: null,
    validatedAt: null,
    rejectionReason: ""
  },
  {
    id: "pay_103",
    propertyId: "prop_2",
    propertyName: "Edificio Central",
    unitLabel: "Local 2",
    landlordId: "owner_1",
    landlordName: "Juan Ramírez",
    tenantName: "Comercializadora Sur",
    tenantEmail: "pagos@comsur.mx",
    periodLabel: "Noviembre 2026",
    dueDate: "2026-11-28",
    amount: 4800,
    status: "vencido",
    receiptUrl: null,
    referenceCode: "",
    notes: "",
    uploadedAt: null,
    validatedAt: null,
    rejectionReason: ""
  },
  {
    id: "pay_104",
    propertyId: "prop_2",
    propertyName: "Edificio Central",
    unitLabel: "Habitación 3",
    landlordId: "owner_1",
    landlordName: "Juan Ramírez",
    tenantName: "Sofía Aguilar",
    tenantEmail: "sofia.aguilar@gmail.com",
    periodLabel: "Diciembre 2026",
    dueDate: "2026-12-01",
    amount: 3000,
    status: "aprobado",
    receiptUrl: "https://placehold.co/600x900/18181b/22c55e?text=Comprobante+Validado+%0A%243%2C000+MXN",
    referenceCode: "SPEI-7731044",
    notes: "",
    uploadedAt: "2026-11-30",
    validatedAt: "2026-12-01",
    rejectionReason: ""
  }
];

/**
 * Obtiene los periodos de pago de todas las propiedades del arrendador
 */
export async function getLandlordPayments(landlordId) {
  try {
    const res = await fetch(
      `${API_BASE}/landlord/${encodeURIComponent(landlordId || "")}`
    );
    if (!res.ok) throw new Error("Endpoint de cobros no disponible aún");
    return await res.json();
  } catch (err) {
    console.warn("Usando pagos mock (arrendador):", err.message);
    return MOCK_PAYMENTS.map((p) => ({ ...p }));
  }
}

/**
 * Obtiene los periodos de renta donde el usuario actual es inquilino
 */
export async function getTenantPayments(tenantEmail, userId = "") {
  try {
    const query = `?email=${encodeURIComponent(tenantEmail || "")}&userId=${encodeURIComponent(userId || "")}`;
    const res = await fetch(`${API_BASE}/tenant${query}`);
    if (!res.ok) throw new Error("Endpoint de pagos de inquilino no disponible aún");
    return await res.json();
  } catch (err) {
    console.warn("Usando pagos mock (inquilino):", err.message);
    const normalized = (tenantEmail || "").toLowerCase().trim();
    const matches = MOCK_PAYMENTS.filter(
      (p) => p.tenantEmail.toLowerCase() === normalized
    );
    const list = matches.length
      ? matches
      : [MOCK_PAYMENTS[1], MOCK_PAYMENTS[0], MOCK_PAYMENTS[3]];
    return list.map((p) => ({ ...p }));
  }
}

/**
 * El inquilino sube el comprobante de transferencia para un periodo
 */
export async function submitPaymentReceipt(
  paymentId,
  { receiptUrl, referenceCode = "", notes = "", userId = "", tenantEmail = "" }
) {
  const payload = {
    receiptUrl,
    referenceCode,
    notes,
    uploadedAt: new Date().toISOString().split("T")[0]
  };

  try {
    const query = `?userId=${encodeURIComponent(userId)}&email=${encodeURIComponent(tenantEmail)}`;
    const res = await fetch(`${API_BASE}/${paymentId}/receipt${query}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error("No se pudo registrar el comprobante");
    return await res.json();
  } catch (err) {
    console.warn("Guardando comprobante en modo local:", err.message);
    const target = MOCK_PAYMENTS.find((p) => p.id === paymentId);
    if (target) {
      target.receiptUrl = payload.receiptUrl;
      target.referenceCode = payload.referenceCode;
      target.notes = payload.notes;
      target.uploadedAt = payload.uploadedAt;
      target.status = "en_revision";
      target.rejectionReason = "";
    }
    return target ? { ...target } : null;
  }
}

/**
 * El arrendador aprueba o rechaza un comprobante recibido
 */
export async function validatePaymentReceipt(
  paymentId,
  { decision, rejectionReason = "", landlordId = "" }
) {
  const payload = {
    status: decision, // "aprobado" | "rechazado"
    rejectionReason: decision === "rechazado" ? rejectionReason.trim() : "",
    validatedAt: new Date().toISOString().split("T")[0]
  };

  try {
    const query = `?userId=${encodeURIComponent(landlordId)}`;
    const res = await fetch(`${API_BASE}/${paymentId}/validate${query}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error("No se pudo actualizar el estado del pago");
    return await res.json();
  } catch (err) {
    console.warn("Validando comprobante en modo local:", err.message);
    const target = MOCK_PAYMENTS.find((p) => p.id === paymentId);
    if (target) {
      target.status = payload.status;
      target.rejectionReason = payload.rejectionReason;
      target.validatedAt = payload.validatedAt;
    }
    return target ? { ...target } : null;
  }
}