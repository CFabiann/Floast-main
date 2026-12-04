// ============================================================
//  FLOAST — payments.js
//  Panel dedicado de cobros, comprobantes y validación de pagos.
// ============================================================

import { onAuthChange } from "./auth.js";
import { openProfileModal } from "./profile.js";
import { renderUserMenu } from "./userMenu.js";
import { uploadImageToCloud } from "./imageService.js";
import {
  getLandlordPayments,
  getTenantPayments,
  submitPaymentReceipt,
  validatePaymentReceipt
} from "./paymentService.js";

// ── Estado global ─────────────────────────────────────────────
let activeUser = null;
let landlordPayments = [];
let tenantPayments = [];
let activeLandlordFilter = "todos";
let selectedReceiptFile = null;
let currentReviewPayment = null;

const STATUS_LABELS = {
  por_vencer: "Por vencer",
  vencido: "Vencido",
  en_revision: "En revisión",
  aprobado: "Aprobado",
  rechazado: "Rechazado"
};

const PENDING_PRIORITY = {
  vencido: 1,
  rechazado: 2,
  por_vencer: 3,
  en_revision: 4
};

// ── DOM ───────────────────────────────────────────────────────
const tabLandlord = document.getElementById("tabLandlord");
const tabTenant = document.getElementById("tabTenant");
const badgeLandlordPending = document.getElementById("badgeLandlordPending");
const badgeTenantAlert = document.getElementById("badgeTenantAlert");
const landlordView = document.getElementById("landlordView");
const tenantView = document.getElementById("tenantView");

// Arrendador
const kpiPendingReview = document.getElementById("kpiPendingReview");
const kpiDueSoon = document.getElementById("kpiDueSoon");
const kpiCollectedMonth = document.getElementById("kpiCollectedMonth");
const landlordSearch = document.getElementById("landlordSearch");
const landlordList = document.getElementById("landlordList");
const landlordEmpty = document.getElementById("landlordEmpty");

// Inquilino
const tenantAlertBanner = document.getElementById("tenantAlertBanner");
const tenantAlertText = document.getElementById("tenantAlertText");
const tenantPendingBlock = document.getElementById("tenantPendingBlock");
const tenantPendingCount = document.getElementById("tenantPendingCount");
const tenantPendingList = document.getElementById("tenantPendingList");
const tenantAllClear = document.getElementById("tenantAllClear");
const tenantHistoryBlock = document.getElementById("tenantHistoryBlock");
const tenantHistoryCount = document.getElementById("tenantHistoryCount");
const tenantHistoryList = document.getElementById("tenantHistoryList");
const tenantEmpty = document.getElementById("tenantEmpty");

// Modal Subir Comprobante
const modalUploadReceipt = document.getElementById("modalUploadReceipt");
const uploadModalClose = document.getElementById("uploadModalClose");
const uploadModalCancel = document.getElementById("uploadModalCancel");
const uploadReceiptForm = document.getElementById("uploadReceiptForm");
const uploadPaymentId = document.getElementById("uploadPaymentId");
const uploadSummaryProp = document.getElementById("uploadSummaryProp");
const uploadSummaryPeriod = document.getElementById("uploadSummaryPeriod");
const uploadSummaryAmount = document.getElementById("uploadSummaryAmount");
const receiptFileInput = document.getElementById("receiptFileInput");
const receiptDropzone = document.getElementById("receiptDropzone");
const receiptPreviewBox = document.getElementById("receiptPreviewBox");
const receiptPreviewImg = document.getElementById("receiptPreviewImg");
const btnRemoveReceiptFile = document.getElementById("btnRemoveReceiptFile");
const receiptFileError = document.getElementById("receiptFileError");
const receiptRefInput = document.getElementById("receiptRefInput");
const receiptNotesInput = document.getElementById("receiptNotesInput");
const uploadSubmitBtn = document.getElementById("uploadSubmitBtn");

// Modal Revisar Comprobante
const modalReviewReceipt = document.getElementById("modalReviewReceipt");
const reviewModalClose = document.getElementById("reviewModalClose");
const reviewPaymentId = document.getElementById("reviewPaymentId");
const reviewReceiptImg = document.getElementById("reviewReceiptImg");
const btnZoomReceipt = document.getElementById("btnZoomReceipt");
const reviewStatusBadge = document.getElementById("reviewStatusBadge");
const reviewSummaryAmount = document.getElementById("reviewSummaryAmount");
const reviewSummaryProp = document.getElementById("reviewSummaryProp");
const reviewSummaryTenant = document.getElementById("reviewSummaryTenant");
const reviewSummaryPeriod = document.getElementById("reviewSummaryPeriod");
const reviewSummaryRef = document.getElementById("reviewSummaryRef");
const reviewSummaryDate = document.getElementById("reviewSummaryDate");
const reviewNotesRow = document.getElementById("reviewNotesRow");
const reviewSummaryNotes = document.getElementById("reviewSummaryNotes");
const reviewActionButtons = document.getElementById("reviewActionButtons");
const btnApprovePayment = document.getElementById("btnApprovePayment");
const btnShowRejectBox = document.getElementById("btnShowRejectBox");
const rejectReasonBox = document.getElementById("rejectReasonBox");
const rejectReasonInput = document.getElementById("rejectReasonInput");
const rejectReasonError = document.getElementById("rejectReasonError");
const btnCancelReject = document.getElementById("btnCancelReject");
const btnConfirmReject = document.getElementById("btnConfirmReject");
const reviewReadonlyNote = document.getElementById("reviewReadonlyNote");

// Lightbox
const lightboxModal = document.getElementById("lightboxModal");
const lightboxImage = document.getElementById("lightboxImage");
const lightboxClose = document.getElementById("lightboxClose");

// ── Auth e Inicialización ─────────────────────────────────────
onAuthChange(async (user) => {
  if (!user) {
    sessionStorage.setItem(
      "redirect_after_login",
      "payments.html" + window.location.search
    );
    window.location.href = "login.html";
    return;
  }

  activeUser = user;
  sessionStorage.setItem("floast_user", JSON.stringify(user));
  updateHeaderUser(user);

  await loadAllPayments();

  // Permite abrir directamente la pestaña de inquilino con ?tab=tenant
  const params = new URLSearchParams(window.location.search);
  if (params.get("tab") === "tenant") {
    switchRoleTab("tenant");
  }
});

async function loadAllPayments() {
  if (!activeUser) return;

  const [landlordData, tenantData] = await Promise.all([
    getLandlordPayments(activeUser.uid),
    getTenantPayments(activeUser.email || "", activeUser.uid)
  ]);

  landlordPayments = Array.isArray(landlordData) ? landlordData : [];
  tenantPayments = Array.isArray(tenantData) ? tenantData : [];

  renderLandlordKPIs();
  renderLandlordList();
  renderTenantView();
  updateRoleBadges();
  lucide.createIcons();
}

// ── Header, Menú de Usuario y Perfil ──────────────────────────
function updateHeaderUser(user) {
  renderUserMenu(document.getElementById("userMenuRoot"), user, {
    redirectTo: "login.html"
  });

  const name = user.name || user.displayName || user.email || "Usuario";
  document.getElementById("userName").textContent = name;
  document.getElementById("avatarInitials").textContent = getInitials(name);

  const userPlan = user.plan ? user.plan.toUpperCase() : "SPARK";
  document.getElementById("userRole").textContent =
    `Plan ${userPlan} · Control de Pagos y Rentas`;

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

// ── Cambio de Pestaña (Arrendador / Inquilino) ────────────────
function switchRoleTab(role) {
  const isLandlord = role === "landlord";
  tabLandlord.classList.toggle("active", isLandlord);
  tabLandlord.setAttribute("aria-selected", String(isLandlord));
  tabTenant.classList.toggle("active", !isLandlord);
  tabTenant.setAttribute("aria-selected", String(!isLandlord));

  landlordView.hidden = !isLandlord;
  tenantView.hidden = isLandlord;
  lucide.createIcons();
}

tabLandlord.addEventListener("click", () => switchRoleTab("landlord"));
tabTenant.addEventListener("click", () => switchRoleTab("tenant"));

function updateRoleBadges() {
  const pendingReviewCount = landlordPayments.filter(
    (p) => p.status === "en_revision"
  ).length;
  badgeLandlordPending.textContent = pendingReviewCount;
  badgeLandlordPending.hidden = pendingReviewCount === 0;

  const tenantActionCount = tenantPayments.filter((p) =>
    ["por_vencer", "vencido", "rechazado"].includes(p.status)
  ).length;
  badgeTenantAlert.textContent = tenantActionCount;
  badgeTenantAlert.hidden = tenantActionCount === 0;
}

// ── VISTA ARRENDADOR ──────────────────────────────────────────
function renderLandlordKPIs() {
  const pendingReview = landlordPayments.filter(
    (p) => p.status === "en_revision"
  ).length;
  const dueOrOverdue = landlordPayments.filter(
    (p) => p.status === "por_vencer" || p.status === "vencido"
  ).length;
  const collected = landlordPayments
    .filter((p) => p.status === "aprobado")
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  kpiPendingReview.textContent = pendingReview;
  kpiDueSoon.textContent = dueOrOverdue;
  kpiCollectedMonth.textContent = formatCurrency(collected);
}

function renderLandlordList() {
  const query = (landlordSearch?.value || "").trim().toLowerCase();

  const filtered = landlordPayments.filter((p) => {
    const matchesStatus =
      activeLandlordFilter === "todos" || p.status === activeLandlordFilter;
    const matchesQuery =
      !query ||
      (p.propertyName || "").toLowerCase().includes(query) ||
      (p.unitLabel || "").toLowerCase().includes(query) ||
      (p.tenantName || "").toLowerCase().includes(query);
    return matchesStatus && matchesQuery;
  });

  landlordList.innerHTML = "";

  if (filtered.length === 0) {
    landlordEmpty.hidden = false;
    return;
  }

  landlordEmpty.hidden = true;

  filtered.forEach((payment) => {
    const dueMeta = getDueCountdown(payment.dueDate, payment.status);
    const card = document.createElement("article");
    card.className = "payment-card";
    card.dataset.status = payment.status;

    let actionBtnHTML = "";
    if (payment.status === "en_revision") {
      actionBtnHTML = `
        <button type="button" class="btn-submit btn-review-receipt" data-id="${payment.id}">
          <i data-lucide="file-check-2"></i> Revisar comprobante
        </button>`;
    } else if (payment.receiptUrl) {
      actionBtnHTML = `
        <button type="button" class="btn-secondary btn-review-receipt" data-id="${payment.id}">
          <i data-lucide="eye"></i> Ver comprobante
        </button>`;
    } else {
      actionBtnHTML = `<span style="font-size:0.74rem; color:var(--color-text-dim);">Esperando comprobante</span>`;
    }

    card.innerHTML = `
      <div>
        <p class="payment-prop-title">
          ${payment.propertyName}
          ${payment.unitLabel ? `<span class="payment-unit-sub">· ${payment.unitLabel}</span>` : ""}
        </p>
        <div class="payment-meta-row">
          <span class="payment-meta-item"><i data-lucide="user"></i>${payment.tenantName}</span>
          <span class="payment-meta-item"><i data-lucide="calendar"></i>${payment.periodLabel}</span>
          ${payment.referenceCode ? `<span class="payment-meta-item"><i data-lucide="hash"></i>${payment.referenceCode}</span>` : ""}
        </div>
        ${payment.status === "rechazado" && payment.rejectionReason ? `
          <div class="payment-rejection-note">
            <i data-lucide="alert-circle"></i>
            <span>Motivo enviado: ${payment.rejectionReason}</span>
          </div>` : ""}
      </div>

      <div class="payment-middle">
        <span class="payment-status-badge" data-status="${payment.status}">
          ${STATUS_LABELS[payment.status] || payment.status}
        </span>
        <p class="payment-amount">${formatCurrency(payment.amount)}</p>
        <p class="payment-due-info ${dueMeta.cls}">${dueMeta.text}</p>
      </div>

      <div class="payment-actions">
        ${actionBtnHTML}
      </div>
    `;

    card.querySelector(".btn-review-receipt")?.addEventListener("click", () => {
      openReviewModal(payment, true);
    });

    landlordList.appendChild(card);
  });

  lucide.createIcons();
}

// Filtros y búsqueda (Arrendador)
document.querySelectorAll("#landlordFilterPills .filter-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document
      .querySelectorAll("#landlordFilterPills .filter-pill")
      .forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    activeLandlordFilter = pill.dataset.status;
    renderLandlordList();
  });
});

landlordSearch?.addEventListener("input", () => renderLandlordList());

// ── VISTA INQUILINO ───────────────────────────────────────────
function renderTenantView() {
  const urgent = tenantPayments.filter((p) =>
    ["por_vencer", "vencido", "rechazado"].includes(p.status)
  );

  if (urgent.length > 0) {
    const first = urgent[0];
    tenantAlertBanner.hidden = false;
    tenantAlertText.textContent =
      first.status === "rechazado"
        ? `Tu comprobante de ${first.propertyName} (${first.periodLabel}) fue rechazado. Revisa el motivo y vuelve a enviarlo.`
        : `Tu renta de ${first.propertyName} (${first.periodLabel}) por ${formatCurrency(first.amount)} vence el ${formatDate(first.dueDate)}.`;
  } else {
    tenantAlertBanner.hidden = true;
  }

  tenantPendingList.innerHTML = "";
  tenantHistoryList.innerHTML = "";

  // Caso: el usuario no tiene ninguna renta registrada
  if (tenantPayments.length === 0) {
    tenantPendingBlock.hidden = true;
    tenantHistoryBlock.hidden = true;
    tenantEmpty.hidden = false;
    return;
  }

  tenantEmpty.hidden = true;

  // Separar pendientes/activos vs aprobados (historial)
  const pendingItems = tenantPayments
    .filter((p) => p.status !== "aprobado")
    .sort((a, b) => {
      const diff =
        (PENDING_PRIORITY[a.status] || 9) - (PENDING_PRIORITY[b.status] || 9);
      if (diff !== 0) return diff;
      return (a.dueDate || "").localeCompare(b.dueDate || "");
    });

  const historyItems = tenantPayments
    .filter((p) => p.status === "aprobado")
    .sort((a, b) =>
      (b.validatedAt || b.dueDate || "").localeCompare(
        a.validatedAt || a.dueDate || ""
      )
    );

  // 1. Bloque de pagos pendientes y en revisión
  tenantPendingBlock.hidden = false;
  tenantPendingCount.textContent = pendingItems.length;

  if (pendingItems.length === 0) {
    tenantAllClear.hidden = false;
  } else {
    tenantAllClear.hidden = true;
    pendingItems.forEach((payment) => {
      tenantPendingList.appendChild(buildTenantPaymentCard(payment));
    });
  }

  // 2. Bloque de historial de meses aprobados
  if (historyItems.length === 0) {
    tenantHistoryBlock.hidden = true;
  } else {
    tenantHistoryBlock.hidden = false;
    tenantHistoryCount.textContent = historyItems.length;
    historyItems.forEach((payment) => {
      tenantHistoryList.appendChild(buildTenantPaymentCard(payment));
    });
  }

  lucide.createIcons();
}

function buildTenantPaymentCard(payment) {
  const dueMeta = getDueCountdown(payment.dueDate, payment.status);
  const canUpload = ["por_vencer", "vencido", "rechazado"].includes(
    payment.status
  );

  const card = document.createElement("article");
  card.className = "payment-card";
  card.dataset.status = payment.status;

  let actionHTML = "";
  if (canUpload) {
    const btnText =
      payment.status === "rechazado"
        ? "Reenviar comprobante"
        : "Subir comprobante";
    actionHTML = `
      <button type="button" class="btn-submit btn-open-upload" data-id="${payment.id}">
        <i data-lucide="upload"></i> ${btnText}
      </button>`;
  } else if (payment.receiptUrl) {
    actionHTML = `
      <button type="button" class="btn-secondary btn-view-own-receipt" data-id="${payment.id}">
        <i data-lucide="eye"></i> Ver comprobante
      </button>`;
  }

  const dateMeta =
    payment.status === "aprobado" && payment.validatedAt
      ? `<span class="payment-meta-item"><i data-lucide="check-check"></i>Aprobado: ${formatDate(payment.validatedAt)}</span>`
      : payment.uploadedAt
        ? `<span class="payment-meta-item"><i data-lucide="clock"></i>Enviado: ${formatDate(payment.uploadedAt)}</span>`
        : "";

  card.innerHTML = `
    <div>
      <p class="payment-prop-title">
        ${payment.propertyName}
        ${payment.unitLabel ? `<span class="payment-unit-sub">· ${payment.unitLabel}</span>` : ""}
      </p>
      <div class="payment-meta-row">
        <span class="payment-meta-item"><i data-lucide="user-check"></i>Arrendador: ${payment.landlordName || "Propietario"}</span>
        <span class="payment-meta-item"><i data-lucide="calendar"></i>${payment.periodLabel}</span>
        ${dateMeta}
      </div>
      ${payment.status === "rechazado" && payment.rejectionReason ? `
        <div class="payment-rejection-note">
          <i data-lucide="alert-triangle"></i>
          <span>Comprobante rechazado: ${payment.rejectionReason}</span>
        </div>` : ""}
    </div>

    <div class="payment-middle">
      <span class="payment-status-badge" data-status="${payment.status}">
        ${STATUS_LABELS[payment.status] || payment.status}
      </span>
      <p class="payment-amount">${formatCurrency(payment.amount)}</p>
      <p class="payment-due-info ${dueMeta.cls}">${dueMeta.text}</p>
    </div>

    <div class="payment-actions">
      ${actionHTML}
    </div>
  `;

  card.querySelector(".btn-open-upload")?.addEventListener("click", () => {
    openUploadModal(payment);
  });

  card.querySelector(".btn-view-own-receipt")?.addEventListener("click", () => {
    openReviewModal(payment, false);
  });

  return card;
}

// ── MODAL 1: SUBIR COMPROBANTE (INQUILINO) ────────────────────
function openUploadModal(payment) {
  selectedReceiptFile = null;
  uploadPaymentId.value = payment.id;
  uploadSummaryProp.textContent = `${payment.propertyName}${payment.unitLabel ? " · " + payment.unitLabel : ""}`;
  uploadSummaryPeriod.textContent = `Periodo: ${payment.periodLabel} · Límite: ${formatDate(payment.dueDate)}`;
  uploadSummaryAmount.textContent = formatCurrency(payment.amount);

  receiptFileInput.value = "";
  receiptRefInput.value = "";
  receiptNotesInput.value = "";
  receiptFileError.textContent = "";
  receiptDropzone.hidden = false;
  receiptPreviewBox.hidden = true;

  showModal(modalUploadReceipt);
  lucide.createIcons();
}

receiptFileInput.addEventListener("change", () => {
  const file = receiptFileInput.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    receiptFileError.textContent =
      "Por favor selecciona un archivo de imagen válido.";
    receiptFileInput.value = "";
    return;
  }

  selectedReceiptFile = file;
  receiptFileError.textContent = "";
  receiptPreviewImg.src = URL.createObjectURL(file);
  receiptDropzone.hidden = true;
  receiptPreviewBox.hidden = false;
});

btnRemoveReceiptFile.addEventListener("click", () => {
  selectedReceiptFile = null;
  receiptFileInput.value = "";
  receiptPreviewImg.src = "";
  receiptPreviewBox.hidden = true;
  receiptDropzone.hidden = false;
});

[uploadModalClose, uploadModalCancel].forEach((btn) =>
  btn?.addEventListener("click", () => hideModal(modalUploadReceipt))
);
modalUploadReceipt.addEventListener("click", (e) => {
  if (e.target === modalUploadReceipt) hideModal(modalUploadReceipt);
});

uploadReceiptForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!selectedReceiptFile) {
    receiptFileError.textContent =
      "Debes adjuntar la imagen de tu comprobante de transferencia.";
    return;
  }

  uploadSubmitBtn.disabled = true;
  uploadSubmitBtn.textContent = "Subiendo comprobante…";

  try {
    const receiptUrl = await uploadImageToCloud(selectedReceiptFile);

    await submitPaymentReceipt(uploadPaymentId.value, {
      receiptUrl,
      referenceCode: receiptRefInput.value.trim(),
      notes: receiptNotesInput.value.trim(),
      userId: activeUser?.uid || "",
      tenantEmail: activeUser?.email || ""
    });

    hideModal(modalUploadReceipt);
    await loadAllPayments();

    Swal.fire({
      icon: "success",
      title: "Comprobante enviado",
      text: "Tu arrendador ya puede revisar y validar tu pago.",
      background: "#141416",
      color: "#F0EEE8",
      confirmButtonColor: "#F27000"
    });
  } catch (err) {
    console.error("Error enviando comprobante:", err);
    receiptFileError.textContent =
      err.message || "No se pudo subir el comprobante. Intenta de nuevo.";
  } finally {
    uploadSubmitBtn.disabled = false;
    uploadSubmitBtn.textContent = "Enviar Comprobante";
  }
});

// ── MODAL 2: REVISAR / VALIDAR COMPROBANTE (ARRENDADOR) ───────
function openReviewModal(payment, isLandlordMode) {
  currentReviewPayment = payment;
  reviewPaymentId.value = payment.id;

  reviewReceiptImg.src = payment.receiptUrl || "";
  reviewStatusBadge.textContent =
    STATUS_LABELS[payment.status] || payment.status;
  reviewStatusBadge.dataset.status = payment.status;
  reviewSummaryAmount.textContent = formatCurrency(payment.amount);
  reviewSummaryProp.textContent = `${payment.propertyName}${payment.unitLabel ? " · " + payment.unitLabel : ""}`;
  reviewSummaryTenant.textContent = payment.tenantName || "—";
  reviewSummaryPeriod.textContent = payment.periodLabel || "—";
  reviewSummaryRef.textContent =
    payment.referenceCode || "Sin referencia registrada";
  reviewSummaryDate.textContent = payment.uploadedAt
    ? formatDate(payment.uploadedAt)
    : "—";

  if (payment.notes) {
    reviewSummaryNotes.textContent = payment.notes;
    reviewNotesRow.hidden = false;
  } else {
    reviewNotesRow.hidden = true;
  }

  // Resetear caja de rechazo
  rejectReasonBox.hidden = true;
  rejectReasonInput.value = "";
  rejectReasonError.textContent = "";

  const canValidate = isLandlordMode && payment.status === "en_revision";
  reviewActionButtons.hidden = !canValidate;

  if (!canValidate) {
    reviewReadonlyNote.hidden = false;
    if (payment.status === "aprobado") {
      reviewReadonlyNote.textContent = `Pago aprobado el ${formatDate(payment.validatedAt || payment.uploadedAt)}.`;
    } else if (payment.status === "rechazado") {
      reviewReadonlyNote.textContent = `Comprobante rechazado. Motivo: ${payment.rejectionReason || "Sin especificar"}.`;
    } else {
      reviewReadonlyNote.textContent =
        "Este comprobante se encuentra en espera de revisión por el arrendador.";
    }
  } else {
    reviewReadonlyNote.hidden = true;
  }

  showModal(modalReviewReceipt);
  lucide.createIcons();
}

reviewModalClose?.addEventListener("click", () =>
  hideModal(modalReviewReceipt)
);
modalReviewReceipt.addEventListener("click", (e) => {
  if (e.target === modalReviewReceipt) hideModal(modalReviewReceipt);
});

btnShowRejectBox.addEventListener("click", () => {
  reviewActionButtons.hidden = true;
  rejectReasonBox.hidden = false;
  rejectReasonInput.focus();
});

btnCancelReject.addEventListener("click", () => {
  rejectReasonBox.hidden = true;
  rejectReasonError.textContent = "";
  reviewActionButtons.hidden = false;
});

btnApprovePayment.addEventListener("click", async () => {
  if (!currentReviewPayment || !activeUser) return;

  btnApprovePayment.disabled = true;
  btnApprovePayment.textContent = "Validando…";

  try {
    await validatePaymentReceipt(currentReviewPayment.id, {
      decision: "aprobado",
      landlordId: activeUser.uid
    });

    hideModal(modalReviewReceipt);
    await loadAllPayments();

    Swal.fire({
      icon: "success",
      title: "Pago aprobado",
      text: "El periodo quedó marcado como pagado y validado.",
      background: "#141416",
      color: "#F0EEE8",
      confirmButtonColor: "#3DB87A"
    });
  } catch (err) {
    console.error("Error aprobando pago:", err);
    Swal.fire({
      icon: "error",
      title: "Error",
      text: "No se pudo validar el pago. Intenta nuevamente.",
      background: "#141416",
      color: "#F0EEE8",
      confirmButtonColor: "#F27000"
    });
  } finally {
    btnApprovePayment.disabled = false;
    btnApprovePayment.innerHTML = `<i data-lucide="check-circle-2"></i> Aprobar pago`;
    lucide.createIcons();
  }
});

btnConfirmReject.addEventListener("click", async () => {
  if (!currentReviewPayment || !activeUser) return;

  const reason = rejectReasonInput.value.trim();
  if (!reason) {
    rejectReasonError.textContent =
      "Indica el motivo para que tu inquilino sepa qué corregir.";
    return;
  }

  btnConfirmReject.disabled = true;
  btnConfirmReject.textContent = "Rechazando…";

  try {
    await validatePaymentReceipt(currentReviewPayment.id, {
      decision: "rechazado",
      rejectionReason: reason,
      landlordId: activeUser.uid
    });

    hideModal(modalReviewReceipt);
    await loadAllPayments();

    Swal.fire({
      icon: "info",
      title: "Comprobante rechazado",
      text: "Se notificará al inquilino para que suba un nuevo comprobante.",
      background: "#141416",
      color: "#F0EEE8",
      confirmButtonColor: "#F27000"
    });
  } catch (err) {
    console.error("Error rechazando pago:", err);
  } finally {
    btnConfirmReject.disabled = false;
    btnConfirmReject.textContent = "Confirmar rechazo";
  }
});

// ── Lightbox ──────────────────────────────────────────────────
btnZoomReceipt?.addEventListener("click", () => {
  if (!reviewReceiptImg.src) return;
  lightboxImage.src = reviewReceiptImg.src;
  showModal(lightboxModal);
});

lightboxClose?.addEventListener("click", () => hideModal(lightboxModal));
lightboxModal?.addEventListener("click", (e) => {
  if (e.target === lightboxModal) hideModal(lightboxModal);
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!lightboxModal.hidden) hideModal(lightboxModal);
    else if (!modalUploadReceipt.hidden) hideModal(modalUploadReceipt);
    else if (!modalReviewReceipt.hidden) hideModal(modalReviewReceipt);
  }
});

// ── Helpers ───────────────────────────────────────────────────
function showModal(m) {
  m.hidden = false;
  document.body.style.overflow = "hidden";
}

function hideModal(m) {
  m.hidden = true;
  document.body.style.overflow = "";
}

function formatCurrency(val) {
  return `$${Number(val || 0).toLocaleString("es-MX")} MXN`;
}

function formatDate(d) {
  if (!d) return "—";
  return new Date(d + "T00:00:00").toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function getDueCountdown(dueDateStr, status) {
  if (status === "aprobado") {
    return { text: "Pago al corriente", cls: "" };
  }
  if (!dueDateStr) return { text: "Sin fecha límite", cls: "" };

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDateStr + "T00:00:00");
  const diffDays = Math.round((due - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      text: `Venció hace ${Math.abs(diffDays)} día${Math.abs(diffDays) === 1 ? "" : "s"}`,
      cls: "overdue"
    };
  }
  if (diffDays === 0) {
    return { text: "Vence hoy", cls: "overdue" };
  }
  if (diffDays <= 5) {
    return {
      text: `Vence en ${diffDays} día${diffDays === 1 ? "" : "s"} (${formatDate(dueDateStr)})`,
      cls: "soon"
    };
  }
  return { text: `Vence el ${formatDate(dueDateStr)}`, cls: "" };
}

function getInitials(name) {
  return (name || "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}