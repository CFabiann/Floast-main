// ============================================================
//  FLOAST — property.js  |  Vista de detalle de propiedad
//
//  Casos:
//  1. vivienda + completo   → ficha única (sin tabs)
//  2. vivienda + individual → tabs de habitaciones
//  3. edificio + completo   → ficha única (sin tabs)
//  4. edificio normal + individual → tabs de habitaciones
//  5. edificio híbrido + individual → tabs con dos grupos: locales y habitaciones
// ============================================================

import { getPropertyById, updateProperty } from "./propertyService.js";
import { getUnits, updateUnit } from "./unitService.js";
import { getReviews, addReview } from "./reviewService.js";
import { uploadImageToCloud, MAX_PHOTOS } from "./imageService.js";
import { onAuthChange, getCurrentUser } from "./auth.js";
import { renderUserMenu } from "./userMenu.js";

// Esperamos a que Firebase confirme la sesión ANTES de cargar la propiedad:
// así siempre sabemos quién es el usuario (y si es el dueño) al pintar los botones.
let authUser = null;
let started = false;
onAuthChange(user => {
  if (!user) { window.location.href = "login.html"; return; }
  authUser = user;
  renderUserMenu(document.getElementById("userMenuRoot"), user, { redirectTo: "login.html" });
  if (!started) { started = true; init(); }
});

const params = new URLSearchParams(window.location.search);
const propId = params.get("id");
if (!propId) window.location.href = "dashboard.html";

// ── DOM ───────────────────────────────────────────────────────
const loadingScreen = document.getElementById("loadingScreen");
const propMain = document.getElementById("propMain");
const headerName = document.getElementById("headerPropName");
const headerMeta = document.getElementById("headerMeta");
const propStatusBadge = document.getElementById("propStatusBadge");
const btnEditPropHeader = document.getElementById("btnEditProp");
const multiView = document.getElementById("multiView");
const singleView = document.getElementById("singleView");
const unitsBar = document.getElementById("unitsBar");
const unitDetail = document.getElementById("unitDetail");
const singleDetail = document.getElementById("singleDetail");

// Modal editar propiedad
const modalEditProp = document.getElementById("modalEditProp");
const editPropForm = document.getElementById("editPropForm");
const editPropClose = document.getElementById("editPropClose");
const editPropCancel = document.getElementById("editPropCancel");
const editPropSubmit = document.getElementById("editPropSubmit");

// Controles de fotos (Propiedad)
const ePropPhotosInput = document.getElementById("ePropPhotosInput");
const ePropPhotosPreview = document.getElementById("ePropPhotosPreview");
const ePropPhotosError = document.getElementById("ePropPhotosError");

// Modal editar unidad
const modalEditUnit = document.getElementById("modalEditUnit");
const editUnitForm = document.getElementById("editUnitForm");
const editUnitClose = document.getElementById("editUnitClose");
const editUnitCancel = document.getElementById("editUnitCancel");
const editUnitTitle = document.getElementById("editUnitTitle");

// Controles de fotos (Unidad)
const eUnitPhotosInput = document.getElementById("eUnitPhotosInput");
const eUnitPhotosPreview = document.getElementById("eUnitPhotosPreview");
const eUnitPhotosError = document.getElementById("eUnitPhotosError");

// Lightbox (Visor de fotos)
const lightboxModal = document.getElementById("lightboxModal");
const lightboxImage = document.getElementById("lightboxImage");
const lightboxClose = document.getElementById("lightboxClose");

let currentProp = null;
let currentUnits = [];
let activeUnitId = null;
let currentMap = null; // Instancia global de Leaflet

// Estado temporal de fotografías en los modales
// Cada elemento puede ser un string (URL ya guardada) o { file, previewUrl }
let tempPropPhotos = [];
let tempUnitPhotos = [];

// Variables de estado para Reseñas
let reviewPage = 1;
const reviewSize = 5;
let reviewTotalPages = 1;
let selectedRating = 0;
let selectedTags = [];
let verifiedTenantUnitLabel = null;

// ── Propietario ───────────────────────────────────────────────
// Solo el dueño del inmueble ve y puede usar los botones de edición.
function isOwner() {
  const user = authUser || getCurrentUser();
  return !!(user && currentProp && currentProp.userId && currentProp.userId === user.uid);
}

function applyOwnerView() {
  const owner = isOwner();

  const back = document.getElementById("btnBack");
  if (back) {
    back.href = owner ? "dashboard.html" : "explore.html";
    back.setAttribute("aria-label", owner ? "Volver a Mis propiedades" : "Volver al explorador");
  }
  const crumb = document.getElementById("breadcrumbHome");
  if (crumb) crumb.textContent = owner ? "Mis Propiedades" : "Explorar";

  if (btnEditPropHeader) {
    btnEditPropHeader.hidden = !owner;
    btnEditPropHeader.style.display = owner ? "" : "none";
  }
}

const TYPE_LABELS = { vivienda: "Vivienda", edificio: "Edificio" };
const BUILDING_LABELS = { normal: "Normal", hibrido: "Híbrido" };
const RENT_LABELS = { completo: "Completo", individual: "Por unidades" };

// ── Init ──────────────────────────────────────────────────────
async function init() {
  try {
    const prop = await getPropertyById(propId);
    if (!prop) { window.location.href = "dashboard.html"; return; }

    currentProp = prop;

    // Un inmueble deshabilitado solo lo puede ver su dueño
    if (prop.status && prop.status.toLowerCase() === "deshabilitada" && !isOwner()) {
      window.location.href = "explore.html";
      return;
    }
    applyOwnerView();

    let generatedUnits = [];

    if (prop.rentMode === "individual") {
      const numLocales = Number(prop.localCount) || 0;
      for (let i = 1; i <= numLocales; i++) {
        generatedUnits.push({
          id: `loc_${i}`,
          category: "local",
          label: `Local ${i}`,
          status: "disponible",
          price: 0,
          images: []
        });
      }

      const numHabitaciones = Number(prop.habCount) || 0;
      for (let i = 1; i <= numHabitaciones; i++) {
        generatedUnits.push({
          id: `hab_${i}`,
          category: "habitacion",
          label: `Habitación ${i}`,
          status: "disponible",
          price: 0,
          images: []
        });
      }
    }

    const savedUnits = await getUnits(propId);

    if (savedUnits && savedUnits.length > 0) {
      savedUnits.forEach(savedUnit => {
        const index = generatedUnits.findIndex(u => u.id === savedUnit.id);
        if (index !== -1) {
          generatedUnits[index] = { ...generatedUnits[index], ...savedUnit };
        }
      });
    }

    currentUnits = generatedUnits;

    // ==================================================================
    // AUTO-CORRECCIÓN DE ESTADO (Sincronizado con Firebase)
    // ==================================================================
    const rentadasTotales = currentUnits.filter(u =>
      (u.status && u.status.toLowerCase() === "rentada") ||
      (u.tenant && u.tenant.name && u.tenant.name.trim() !== "")
    ).length;

    let estadoCorrecto = currentProp.status;
    const isDisabled = (currentProp.status || "").toLowerCase() === "deshabilitada";

    if (!isDisabled) {
      if (rentadasTotales === currentUnits.length && currentUnits.length > 0) {
        estadoCorrecto = "rentada";
      } else if (rentadasTotales < currentUnits.length) {
        estadoCorrecto = "disponible";
      }
      // Propiedad completa con inquilino registrado => siempre "rentada"
      if (currentProp.rentMode === "completo" && currentProp.tenant?.name?.trim()) {
        estadoCorrecto = "rentada";
      }
    }

    if (currentProp.status !== estadoCorrecto) {
      currentProp.status = estadoCorrecto;

      // Solo el dueño sincroniza el estado con el backend
      if (isOwner()) {
        const user = getCurrentUser();
        updateProperty(propId, { status: estadoCorrecto }, user.uid)
          .then(() => console.log("Estado auto-corregido en Firebase a:", estadoCorrecto))
          .catch(err => console.error("Error sincronizando estado:", err));
      }
    }
    // ==================================================================

    // Mostrar el contenedor antes de renderizar para que el mapa calcule bien su tamaño
    loadingScreen.hidden = true;
    propMain.hidden = false;

    renderHeader(currentProp);
    renderContent(currentProp, currentUnits);
    renderContactCard(currentProp);
    await loadPropertyReviews(propId);
    lucide.createIcons();

  } catch (err) {
    console.error("Error cargando propiedad:", err);
    loadingScreen.hidden = true;
    propMain.hidden = false;
  }
}

// ── Tarjeta de Contacto del Arrendador ────────────────────────
function renderContactCard(prop) {
  const contactCard = document.getElementById("contactCard");
  if (!contactCard) return;

  if (prop.contactPhone) {
    contactCard.hidden = false;

    const phoneEl = document.getElementById("propDetailPhone");
    if (phoneEl) phoneEl.textContent = prop.contactPhone;

    // Limpia espacios o guiones para armar los enlaces
    const cleanPhone = prop.contactPhone.replace(/\D/g, "");
    const waMessage = encodeURIComponent(`Hola, vi tu inmueble "${prop.name}" en Floast y me interesa.`);

    const waBtn = document.getElementById("btnWhatsappContact");
    if (waBtn) waBtn.href = `https://wa.me/52${cleanPhone}?text=${waMessage}`;

    const callBtn = document.getElementById("btnCallContact");
    if (callBtn) callBtn.href = `tel:${cleanPhone}`;

    const secEl = document.getElementById("propDetailSecondaryPhone");
    if (secEl) {
      if (prop.secondaryPhone) {
        secEl.textContent = `Tel. secundario: ${prop.secondaryPhone}`;
        secEl.hidden = false;
      } else {
        secEl.hidden = true;
      }
    }
  } else {
    contactCard.hidden = true;
  }
}

// ── Header ────────────────────────────────────────────────────
function renderHeader(prop) {
  document.title = `Floast — ${prop.name}`;
  headerName.textContent = prop.name;

  const typeLabel = TYPE_LABELS[prop.type] || prop.type;
  const buildingLabel = prop.buildingType ? ` · ${BUILDING_LABELS[prop.buildingType]}` : "";
  const rentLabel = RENT_LABELS[prop.rentMode] || "";

  headerMeta.innerHTML = `
    <span class="header-meta-item"><i data-lucide="tag"></i>${typeLabel}${buildingLabel}</span>
    <span class="header-meta-item"><i data-lucide="map-pin"></i>${prop.location}</span>
    <span class="header-meta-item"><i data-lucide="key"></i>${rentLabel}</span>
  `;

  propStatusBadge.textContent = capitalize(prop.status);
  propStatusBadge.dataset.status = prop.status;
}

btnEditPropHeader?.addEventListener("click", () => openEditPropModal());

// ── Contenido principal ───────────────────────────────────────
function renderContent(prop, units) {
  const isCompleto = prop.rentMode === "completo";

  if (isCompleto) {
    multiView.hidden = true;
    singleView.hidden = false;
    singleDetail.innerHTML = buildSingleHTML(prop);
    bindDetailActions(singleDetail, null, true);
    initPropertyMap(prop);
  } else {
    multiView.hidden = false;
    singleView.hidden = true;
    renderUnitsBar(units, prop);
    if (units.length > 0) selectUnit(units[0].id);
  }
}

// ── Construcción de Galería Visual ────────────────────────────
function buildGalleryCardHTML(images, title, editAction, unitId = "") {
  const photos = Array.isArray(images) ? images.filter(Boolean) : [];
  const dataIdAttr = unitId ? `data-id="${unitId}"` : "";

  if (photos.length === 0) {
    return `
      <div class="detail-card full-width">
        <div class="detail-card-header">
          <span class="detail-card-title"><i data-lucide="image"></i>${title}</span>
          <button class="card-edit-btn" data-action="${editAction}" ${dataIdAttr}>
            <i data-lucide="camera"></i>Agregar fotos
          </button>
        </div>
        <div class="tenant-empty" style="padding: 1.25rem 0;">
          <i data-lucide="image-off"></i>
          <p>Sin fotografías registradas</p>
          ${isOwner() ? `<p style="font-size:.75rem;margin-top:.25rem">Haz clic en Agregar fotos para subir entre 1 y 5 imágenes</p>` : ""}
        </div>
      </div>
    `;
  }

  const mainPhoto = photos[0];
  const restPhotos = photos.slice(1, MAX_PHOTOS);
  const galleryClass = restPhotos.length === 0 ? "prop-gallery single-photo" : "prop-gallery";

  const thumbsHTML = restPhotos.length > 0
    ? `<div class="prop-gallery-thumbs">
        ${restPhotos.map((src, idx) => `
          <div class="prop-gallery-thumb" data-lightbox-src="${src}">
            <img src="${src}" alt="${title} - foto ${idx + 2}" loading="lazy">
          </div>
        `).join("")}
      </div>`
    : "";

  return `
    <div class="detail-card full-width">
      <div class="detail-card-header">
        <span class="detail-card-title"><i data-lucide="image"></i>${title} (${photos.length}/${MAX_PHOTOS})</span>
        <button class="card-edit-btn" data-action="${editAction}" ${dataIdAttr}>
          <i data-lucide="camera"></i>Gestionar fotos
        </button>
      </div>
      <div class="${galleryClass}">
        <div class="prop-gallery-main" data-lightbox-src="${mainPhoto}">
          <img src="${mainPhoto}" alt="${title} - Portada" loading="lazy">
        </div>
        ${thumbsHTML}
      </div>
    </div>
  `;
}

// ── Vista completa (ficha única) ──────────────────────────────
function buildSingleHTML(prop) {
  const priceStr = prop.price
    ? `$${Number(prop.price).toLocaleString("es-MX")}<span class="summary-price-sub">/ mes</span>`
    : `<span class="summary-price-sub">Sin precio registrado</span>`;

  const hasTenant = !!prop.tenant?.name;
  const leaseWarning = prop.tenant?.leaseEnd ? isLeaseClose(prop.tenant.leaseEnd) : false;

  const tenantContent = hasTenant ? `
    <div class="tenant-header-row">
      <div class="tenant-avatar">${getInitials(prop.tenant.name)}</div>
      <div>
        <p class="tenant-name">${prop.tenant.name}</p>
        ${prop.tenant.leaseEnd ? `<p class="tenant-since">Contrato hasta: ${formatDate(prop.tenant.leaseEnd)}</p>` : ""}
      </div>
    </div>
    <div class="detail-data-list">
      ${prop.tenant.phone ? `<div class="detail-data-row"><span class="detail-data-label"><i data-lucide="phone"></i>Teléfono</span><span class="detail-data-value">${prop.tenant.phone}</span></div>` : ""}
      ${prop.tenant.email ? `<div class="detail-data-row"><span class="detail-data-label"><i data-lucide="mail"></i>Correo</span><span class="detail-data-value">${prop.tenant.email}</span></div>` : ""}
    </div>
    ${leaseWarning ? `<div class="lease-alert"><i data-lucide="alert-triangle"></i>El contrato vence en menos de 30 días.</div>` : ""}
  ` : `
    <div class="tenant-empty">
      <i data-lucide="user-x"></i>
      <p>Sin inquilino asignado</p>
      <p style="font-size:.75rem;margin-top:.25rem">Usa el botón Editar para agregar uno</p>
    </div>
  `;

  return `
    <div class="detail-grid">
      ${buildGalleryCardHTML(prop.images, "Fotografías del Inmueble", "edit-prop")}

      <div class="detail-card">
        <div class="detail-card-header">
          <span class="detail-card-title"><i data-lucide="home"></i>Resumen</span>
          <button class="card-edit-btn" data-action="edit-prop"><i data-lucide="pencil"></i>Editar</button>
        </div>
        <div class="summary-row">${priceStr}</div>
        <span class="unit-status-badge" data-status="${prop.status}">
          <span class="dot"></span>${capitalize(prop.status)}
        </span>
        ${prop.description ? `
        <div style="margin-top:1rem">
          <p class="detail-data-label" style="margin-bottom:.4rem"><i data-lucide="file-text" style="width:13px;height:13px"></i> Descripción</p>
          <p class="notes-text">${prop.description}</p>
        </div>` : ""}
      </div>

      ${(isOwner() || hasTenant) ? `
      <div class="detail-card" id="tenantCardSingle">
        <div class="detail-card-header">
          <span class="detail-card-title"><i data-lucide="user"></i>Inquilino</span>
          <button class="card-edit-btn" data-action="edit-tenant-single"><i data-lucide="pencil"></i>Editar</button>
        </div>
        ${tenantContent}
      </div>` : ""}

      <!-- Tarjeta de Ubicación y Mapa -->
      <div class="detail-card full-width">
        <div class="detail-card-header">
          <span class="detail-card-title"><i data-lucide="map"></i>Ubicación</span>
        </div>
        <p class="detail-data-label" style="margin-bottom: 0.85rem;">
          <i data-lucide="map-pin"></i> ${prop.location}
        </p>
        <div id="propertyMap" style="width: 100%; height: 280px; border-radius: var(--radius-md); z-index: 1;"></div>
      </div>
    </div>
  `;
}

// ── Barra de tabs ─────────────────────────────────────────────
function renderUnitsBar(units, prop) {
  unitsBar.innerHTML = "";

  const isHibrido = prop.type === "edificio" && prop.buildingType === "hibrido";

  if (isHibrido) {
    const locales = units.filter(u => u.category === "local");
    const habitaciones = units.filter(u => u.category === "habitacion");

    if (locales.length) {
      const sep = document.createElement("span");
      sep.className = "units-bar-label";
      sep.textContent = "Locales";
      unitsBar.appendChild(sep);
      locales.forEach(u => unitsBar.appendChild(buildTab(u)));
    }

    if (habitaciones.length) {
      const sep = document.createElement("span");
      sep.className = "units-bar-label";
      sep.style.marginLeft = "0.75rem";
      sep.textContent = "Habitaciones";
      unitsBar.appendChild(sep);
      habitaciones.forEach(u => unitsBar.appendChild(buildTab(u)));
    }
  } else {
    const sep = document.createElement("span");
    sep.className = "units-bar-label";
    sep.textContent = "Unidades";
    unitsBar.appendChild(sep);
    units.forEach(u => unitsBar.appendChild(buildTab(u)));
  }
}

function buildTab(unit) {
  const tab = document.createElement("button");
  tab.className = "unit-tab";
  tab.dataset.id = unit.id;
  tab.dataset.status = unit.status;
  tab.setAttribute("role", "tab");
  tab.setAttribute("aria-selected", "false");

  const dotColor = unit.category === "local" ? "var(--color-warning)" : "";
  tab.innerHTML = `<span class="tab-dot" style="${dotColor ? `background:${dotColor}` : ""}"></span>${unit.label}`;
  tab.addEventListener("click", () => selectUnit(unit.id));
  return tab;
}

function selectUnit(unitId) {
  activeUnitId = unitId;
  unitsBar.querySelectorAll(".unit-tab").forEach(t => {
    const active = t.dataset.id === unitId;
    t.classList.toggle("active", active);
    t.setAttribute("aria-selected", active);
  });

  const unit = currentUnits.find(u => u.id === unitId);
  if (!unit) return;

  unitDetail.innerHTML = "";
  unitDetail.insertAdjacentHTML("beforeend", buildUnitDetailHTML(unit));
  bindDetailActions(unitDetail, unit, false);
  initPropertyMap(currentProp);
  lucide.createIcons();
}

// ── HTML detalle de unidad individual ────────────────────────
function buildUnitDetailHTML(unit) {
  const priceFormatted = unit.price ? `$${Number(unit.price).toLocaleString("es-MX")}` : "—";
  const hasTenant = !!unit.tenant?.name;
  const leaseWarning = unit.tenant?.leaseEnd ? isLeaseClose(unit.tenant.leaseEnd) : false;
  const categoryLabel = unit.category === "local" ? "Local comercial" : "Habitación";

  return `
    <div class="detail-grid">
      ${buildGalleryCardHTML(unit.images, `Fotografías — ${unit.label}`, "edit-unit", unit.id)}

      <div class="detail-card">
        <div class="detail-card-header">
          <span class="detail-card-title"><i data-lucide="${unit.category === "local" ? "store" : "door-open"}"></i>${categoryLabel}</span>
          <button class="card-edit-btn" data-action="edit-unit" data-id="${unit.id}"><i data-lucide="pencil"></i>Editar</button>
        </div>
        <div class="summary-row">
          <span class="summary-price">${priceFormatted}</span>
          <span class="summary-price-sub">/ mes</span>
        </div>
        <span class="unit-status-badge" data-status="${unit.status}">
          <span class="dot"></span>${capitalize(unit.status)}
        </span>
        <div class="detail-data-list" style="margin-top:1rem">
          ${unit.area ? `<div class="detail-data-row"><span class="detail-data-label"><i data-lucide="square"></i>Área</span><span class="detail-data-value">${unit.area} m²</span></div>` : ""}
          <div class="detail-data-row"><span class="detail-data-label"><i data-lucide="hash"></i>Identificador</span><span class="detail-data-value">${unit.label}</span></div>
        </div>
        ${unit.description ? `<div style="margin-top:.85rem"><p class="notes-text">${unit.description}</p></div>` : ""}
      </div>

      ${(isOwner() || hasTenant) ? `
      <div class="detail-card">
        <div class="detail-card-header">
          <span class="detail-card-title"><i data-lucide="user"></i>Inquilino</span>
          <button class="card-edit-btn" data-action="edit-tenant-unit" data-id="${unit.id}"><i data-lucide="pencil"></i>Editar</button>
        </div>
        ${hasTenant ? `
          <div class="tenant-header-row">
            <div class="tenant-avatar">${getInitials(unit.tenant.name)}</div>
            <div>
              <p class="tenant-name">${unit.tenant.name}</p>${unit.tenant.leaseEnd ? `<p class="tenant-since">Contrato hasta: ${formatDate(unit.tenant.leaseEnd)}</p>` : ""}
            </div>
          </div>
          <div class="detail-data-list">
            ${unit.tenant.phone ? `<div class="detail-data-row"><span class="detail-data-label"><i data-lucide="phone"></i>Teléfono</span><span class="detail-data-value">${unit.tenant.phone}</span></div>` : ""}
            ${unit.tenant.email ? `<div class="detail-data-row"><span class="detail-data-label"><i data-lucide="mail"></i>Correo</span><span class="detail-data-value">${unit.tenant.email}</span></div>` : ""}
          </div>
          ${leaseWarning ? `<div class="lease-alert"><i data-lucide="alert-triangle"></i>El contrato vence en menos de 30 días.</div>` : ""}
        ` : `
          <div class="tenant-empty">
            <i data-lucide="user-x"></i>
            <p>Sin inquilino asignado</p>
          </div>
        `}
      </div>` : ""}

      ${unit.notes ? `
      <div class="detail-card full-width">
        <div class="detail-card-header">
          <span class="detail-card-title"><i data-lucide="file-text"></i>Notas</span>
        </div>
        <p class="notes-text">${unit.notes}</p>
      </div>` : ""}

      <!-- Tarjeta de Ubicación y Mapa -->
      <div class="detail-card full-width">
        <div class="detail-card-header">
          <span class="detail-card-title"><i data-lucide="map"></i>Ubicación del Inmueble</span>
        </div>
        <p class="detail-data-label" style="margin-bottom: 0.85rem;">
          <i data-lucide="map-pin"></i> ${currentProp?.location || ""}
        </p>
        <div id="propertyMap" style="width: 100%; height: 280px; border-radius: var(--radius-md); z-index: 1;"></div>
      </div>
    </div>
  `;
}

// ── Listeners de acciones en el panel ────────────────────────
function bindDetailActions(container, unit, isSingle) {
  // Quien no es dueño no ve ningún botón de edición
  if (!isOwner()) {
    container.querySelectorAll(".card-edit-btn").forEach(btn => btn.remove());
  }

  container.querySelectorAll("[data-action='edit-unit']").forEach(btn => {
    btn.addEventListener("click", () => openEditUnitModal(unit));
  });

  container.querySelectorAll("[data-action='edit-prop']").forEach(btn => {
    btn.addEventListener("click", () => openEditPropModal());
  });

  container.querySelectorAll("[data-action='edit-tenant-single']").forEach(btn => {
    btn.addEventListener("click", () => openEditTenantSingleModal());
  });

  container.querySelectorAll("[data-action='edit-tenant-unit']").forEach(btn => {
    btn.addEventListener("click", () => {
      const idUnidad = btn.getAttribute("data-id");
      openEditTenantUnitModal(idUnidad);
    });
  });

  // Abrir imagen en Lightbox al hacer clic
  container.querySelectorAll("[data-lightbox-src]").forEach(item => {
    item.addEventListener("click", () => {
      const src = item.getAttribute("data-lightbox-src");
      if (src) openLightbox(src);
    });
  });
}

// ── Gestión de Previsualización y Subida de Fotografías ──────
function renderPhotoPreviews(photoArray, previewContainer, errorElement) {
  if (!previewContainer) return;
  previewContainer.innerHTML = "";

  photoArray.forEach((item, index) => {
    const src = typeof item === "string" ? item : item.previewUrl;
    const div = document.createElement("div");
    div.className = "photo-preview-item";
    div.innerHTML = `
      <img src="${src}" alt="Previsualización ${index + 1}">
      ${index === 0 ? `<span class="photo-cover-badge">Portada</span>` : ""}
      <button type="button" class="photo-remove-btn" data-index="${index}" aria-label="Eliminar foto">✕</button>
    `;

    div.querySelector(".photo-remove-btn").addEventListener("click", () => {
      photoArray.splice(index, 1);
      if (errorElement) errorElement.textContent = "";
      renderPhotoPreviews(photoArray, previewContainer, errorElement);
    });

    previewContainer.appendChild(div);
  });
}

function handlePhotoInputSelection(inputEl, photoArray, previewContainer, errorElement) {
  const files = Array.from(inputEl.files || []);
  if (!files.length) return;

  if (photoArray.length + files.length > MAX_PHOTOS) {
    if (errorElement) {
      errorElement.textContent = `Máximo ${MAX_PHOTOS} fotografías permitidas.`;
    }
    inputEl.value = "";
    return;
  }

  if (errorElement) errorElement.textContent = "";

  files.forEach(file => {
    if (!file.type.startsWith("image/")) return;
    const previewUrl = URL.createObjectURL(file);
    photoArray.push({ file, previewUrl });
  });

  inputEl.value = "";
  renderPhotoPreviews(photoArray, previewContainer, errorElement);
}

ePropPhotosInput?.addEventListener("change", () => {
  handlePhotoInputSelection(ePropPhotosInput, tempPropPhotos, ePropPhotosPreview, ePropPhotosError);
});

eUnitPhotosInput?.addEventListener("change", () => {
  handlePhotoInputSelection(eUnitPhotosInput, tempUnitPhotos, eUnitPhotosPreview, eUnitPhotosError);
});

async function processPhotosArray(photoArray) {
  const finalUrls = [];
  for (const item of photoArray) {
    if (typeof item === "string") {
      finalUrls.push(item);
    } else if (item && item.file) {
      const uploadedUrl = await uploadImageToCloud(item.file);
      finalUrls.push(uploadedUrl);
    }
  }
  return finalUrls;
}

// ── Lightbox ──────────────────────────────────────────────────
function openLightbox(src) {
  if (!lightboxModal || !lightboxImage) return;
  lightboxImage.src = src;
  showModal(lightboxModal);
}

lightboxClose?.addEventListener("click", () => hideModal(lightboxModal));
lightboxModal?.addEventListener("click", e => {
  if (e.target === lightboxModal) hideModal(lightboxModal);
});

// ── Modal editar propiedad ────────────────────────────────────
function openEditPropModal() {
  if (!isOwner()) return;
  const eName = document.getElementById("ePropName");
  const eType = document.getElementById("ePropType");
  const eLoc = document.getElementById("ePropLocation");
  const eStatus = document.getElementById("ePropStatus");
  const eDesc = document.getElementById("ePropDescription");

  if (eName) eName.value = currentProp.name || "";
  if (eType) eType.value = currentProp.type || "";
  if (eLoc) eLoc.value = currentProp.location || "";
  if (eStatus) eStatus.value = currentProp.status || "disponible";

  const ePhone = document.getElementById("ePropContactPhone");
  const eSecPhone = document.getElementById("ePropSecondaryPhone");
  if (ePhone) ePhone.value = currentProp.contactPhone || "";
  if (eSecPhone) eSecPhone.value = currentProp.secondaryPhone || "";

  // Con inquilino registrado el estado es forzosamente "rentada"
  const statusHint = document.getElementById("ePropStatusHint");
  const tieneInquilino = !!currentProp.tenant?.name?.trim();
  if (eStatus) {
    eStatus.disabled = tieneInquilino;
    if (tieneInquilino) eStatus.value = "rentada";
  }
  if (statusHint) {
    statusHint.hidden = !tieneInquilino;
    statusHint.textContent = "Hay un inquilino registrado, por eso el inmueble debe estar Rentada.";
  }
  if (eDesc) eDesc.value = currentProp.description || "";

  const priceGroup = document.getElementById("ePropPriceGroup");
  if (priceGroup) priceGroup.hidden = currentProp.rentMode !== "completo";

  const priceInput = document.getElementById("ePropPrice");
  if (priceInput) priceInput.value = currentProp.price || "";

  // Inicializar fotos actuales de la propiedad
  tempPropPhotos = Array.isArray(currentProp.images) ? [...currentProp.images] : [];
  if (ePropPhotosError) ePropPhotosError.textContent = "";
  renderPhotoPreviews(tempPropPhotos, ePropPhotosPreview, ePropPhotosError);

  showModal(modalEditProp);
}

[editPropClose, editPropCancel].forEach(b => b?.addEventListener("click", () => hideModal(modalEditProp)));
modalEditProp.addEventListener("click", e => { if (e.target === modalEditProp) hideModal(modalEditProp); });

editPropForm.addEventListener("submit", async e => {
  e.preventDefault();

  if (tempPropPhotos.length === 0) {
    if (ePropPhotosError) {
      ePropPhotosError.textContent = "Debes subir al menos 1 fotografía del inmueble.";
    }
    return;
  }

  editPropSubmit.disabled = true;
  editPropSubmit.textContent = "Subiendo fotos y guardando…";

  const user = getCurrentUser();
  if (!user || !user.uid) {
    alert("Debes iniciar sesión para editar esta propiedad.");
    editPropSubmit.disabled = false;
    editPropSubmit.textContent = "Guardar Cambios";
    return;
  }

  try {
    const uploadedImages = await processPhotosArray(tempPropPhotos);

    const data = {
      name: document.getElementById("ePropName").value.trim(),
      location: document.getElementById("ePropLocation").value.trim(),
      status: document.getElementById("ePropStatus").value,
      description: document.getElementById("ePropDescription").value.trim(),
      images: uploadedImages,
      contactPhone: document.getElementById("ePropContactPhone")?.value.trim() || "",
      secondaryPhone: document.getElementById("ePropSecondaryPhone")?.value.trim() || "",
    };

    if (currentProp.rentMode === "completo") {
      data.price = Number(document.getElementById("ePropPrice")?.value) || null;
    }

    await updateProperty(propId, data, user.uid);
    currentProp = { ...currentProp, ...data };
    renderHeader(currentProp);

    if (currentProp.rentMode === "completo") {
      singleDetail.innerHTML = buildSingleHTML(currentProp);
      bindDetailActions(singleDetail, null, true);
      initPropertyMap(currentProp);
    } else if (activeUnitId) {
      selectUnit(activeUnitId);
    }
    renderContactCard(currentProp);
    lucide.createIcons();
    hideModal(modalEditProp);
  } catch (err) {
    console.error("Error actualizando propiedad:", err);
    if (ePropPhotosError) {
      ePropPhotosError.textContent = err.message || "Error al procesar las fotografías. Intenta nuevamente.";
    }
  } finally {
    editPropSubmit.disabled = false;
    editPropSubmit.textContent = "Guardar Cambios";
  }
});

// ── Modal editar unidad ───────────────────────────────────────
// Regla: si hay inquilino la unidad queda "rentada" y el estado no se puede cambiar.
function applyUnitStatusRule(hasTenant, fromTyping = false) {
  const statusEl = document.getElementById("eUnitStatus");
  const hint = document.getElementById("eUnitStatusHint");
  if (!statusEl) return;

  if (hasTenant) {
    statusEl.value = "rentada";
    statusEl.disabled = true;
  } else {
    statusEl.disabled = false;
    // Si acaban de quitar al inquilino, la unidad se libera
    if (fromTyping && statusEl.value === "rentada") statusEl.value = "disponible";
  }
  if (hint) {
    hint.hidden = !hasTenant;
    hint.textContent = "Hay un inquilino registrado, por eso la unidad debe estar Rentada.";
  }
}

document.getElementById("eTenantName")?.addEventListener("input", e => {
  applyUnitStatusRule(e.target.value.trim() !== "", true);
});

function openEditUnitModal(unit) {
  if (!unit || !isOwner()) return;
  editUnitTitle.textContent = `Editar — ${unit.label}`;
  document.getElementById("editUnitId").value = unit.id;
  document.getElementById("eUnitLabel").value = unit.label;
  document.getElementById("eUnitStatus").value = unit.status;
  document.getElementById("eUnitPrice").value = unit.price || "";
  document.getElementById("eUnitArea").value = unit.area || "";
  document.getElementById("eUnitDesc").value = unit.description || "";

  // Reseteamos inquilino en este modal para no crear conflictos
  document.getElementById("eTenantName").value = unit.tenant?.name || "";
  document.getElementById("eTenantPhone").value = unit.tenant?.phone || "";
  document.getElementById("eTenantEmail").value = unit.tenant?.email || "";
  document.getElementById("eLeaseEnd").value = unit.tenant?.leaseEnd || "";
  document.getElementById("eUnitNotes").value = unit.notes || "";

  // Con inquilino registrado el estado es forzosamente "rentada"
  applyUnitStatusRule(!!unit.tenant?.name?.trim());

  // Inicializar fotos actuales de la unidad
  tempUnitPhotos = Array.isArray(unit.images) ? [...unit.images] : [];
  if (eUnitPhotosError) eUnitPhotosError.textContent = "";
  renderPhotoPreviews(tempUnitPhotos, eUnitPhotosPreview, eUnitPhotosError);

  showModal(modalEditUnit);
}

[editUnitClose, editUnitCancel].forEach(b => b?.addEventListener("click", () => hideModal(modalEditUnit)));
modalEditUnit.addEventListener("click", e => { if (e.target === modalEditUnit) hideModal(modalEditUnit); });

editUnitForm.addEventListener("submit", async e => {
  e.preventDefault();

  if (tempUnitPhotos.length === 0) {
    if (eUnitPhotosError) {
      eUnitPhotosError.textContent = "Debes agregar al menos 1 fotografía para esta unidad.";
    }
    return;
  }

  const submitBtn = editUnitForm.querySelector('[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = "Subiendo fotos y guardando…";

  const unitId = document.getElementById("editUnitId").value;
  const user = getCurrentUser();

  try {
    if (!user || !user.uid) throw new Error("Debes iniciar sesión para editar esta unidad.");

    const uploadedImages = await processPhotosArray(tempUnitPhotos);

    const tenantName = document.getElementById("eTenantName").value.trim();
    const hasTenant = tenantName !== "";

    const data = {
      label: document.getElementById("eUnitLabel").value.trim(),
      // Con inquilino => siempre "rentada"
      status: hasTenant ? "rentada" : document.getElementById("eUnitStatus").value,
      price: Number(document.getElementById("eUnitPrice").value) || 0,
      area: Number(document.getElementById("eUnitArea").value) || null,
      description: document.getElementById("eUnitDesc").value.trim(),
      notes: document.getElementById("eUnitNotes").value.trim(),
      images: uploadedImages,
      tenant: hasTenant ? {
        name: tenantName,
        phone: document.getElementById("eTenantPhone").value.trim(),
        email: document.getElementById("eTenantEmail").value.trim(),
        leaseEnd: document.getElementById("eLeaseEnd").value || null,
      } : null,
    };

    // Para quitar un inquilino el backend espera un tenant con nombre vacío
    // (solo si la unidad realmente tenía uno)
    const hadTenant = !!currentUnits.find(u => u.id === unitId)?.tenant?.name?.trim();
    const payload = { ...data, tenant: data.tenant || (hadTenant ? { name: "" } : undefined) };
    await updateUnit(propId, unitId, payload, user.uid);
    const idx = currentUnits.findIndex(u => u.id === unitId);
    if (idx !== -1) currentUnits[idx] = { ...currentUnits[idx], ...data };
    await syncPropertyStatusFromUnits(user);
    renderUnitsBar(currentUnits, currentProp);
    selectUnit(unitId);
    checkIfUserIsTenant(currentProp, currentUnits);
    lucide.createIcons();
    hideModal(modalEditUnit);
  } catch (err) {
    console.error("Error actualizando unidad:", err);
    if (eUnitPhotosError) {
      eUnitPhotosError.textContent = err.message || "Error al subir las fotografías. Intenta de nuevo.";
    }
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Guardar Unidad";
  }
});

// ── Escape ────────────────────────────────────────────────────
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if (lightboxModal && !lightboxModal.hidden) hideModal(lightboxModal);
    if (!modalEditProp.hidden) hideModal(modalEditProp);
    if (!modalEditUnit.hidden) hideModal(modalEditUnit);
    const modalRev = document.getElementById("modalReview");
    if (modalRev && !modalRev.hidden) hideModal(modalRev);
  }
});

// ============================================================
// MODAL INQUILINO (PROPIEDAD COMPLETA)
// ============================================================
const modalEditTenantSingle = document.getElementById("modalEditTenantSingle");
const editTenantSingleForm = document.getElementById("editTenantSingleForm");
const editTenantSingleClose = document.getElementById("editTenantSingleClose");
const editTenantSingleCancel = document.getElementById("editTenantSingleCancel");

function openEditTenantSingleModal() {
  if (!isOwner()) return;
  const tenant = currentProp.tenant || {};
  document.getElementById("eSingleTenantName").value = tenant.name || "";
  document.getElementById("eSingleTenantPhone").value = tenant.phone || "";
  document.getElementById("eSingleTenantEmail").value = tenant.email || "";
  document.getElementById("eSingleLeaseEnd").value = tenant.leaseEnd || "";
  showModal(modalEditTenantSingle);
}

[editTenantSingleClose, editTenantSingleCancel].forEach(b => b?.addEventListener("click", () => hideModal(modalEditTenantSingle)));
modalEditTenantSingle?.addEventListener("click", e => { if (e.target === modalEditTenantSingle) hideModal(modalEditTenantSingle); });

editTenantSingleForm?.addEventListener("submit", async e => {
  e.preventDefault();
  const submitBtn = editTenantSingleForm.querySelector('[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = "Guardando...";

  const user = getCurrentUser();

  const tenantData = {
    name: document.getElementById("eSingleTenantName").value.trim(),
    phone: document.getElementById("eSingleTenantPhone").value.trim(),
    email: document.getElementById("eSingleTenantEmail").value.trim(),
    leaseEnd: document.getElementById("eSingleLeaseEnd").value || null,
  };

  const hasTenant = tenantData.name !== "";
  // Para quitar un inquilino el backend espera un tenant con nombre vacío
  const dataToUpdate = {
    tenant: hasTenant ? tenantData : { name: "" }
  };

  try {
    await updateProperty(propId, dataToUpdate, user.uid);

    currentProp.tenant = hasTenant ? tenantData : null;
    // Con inquilino => siempre "rentada"
    currentProp.status = hasTenant ? "rentada" : "disponible";

    renderHeader(currentProp);
    singleDetail.innerHTML = buildSingleHTML(currentProp);
    bindDetailActions(singleDetail, null, true);
    initPropertyMap(currentProp);
    checkIfUserIsTenant(currentProp, currentUnits);
    lucide.createIcons();

    hideModal(modalEditTenantSingle);
  } catch (err) {
    console.error("Error actualizando inquilino:", err);
    alert("Hubo un error al guardar el inquilino.");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Guardar Inquilino";
  }
});


// ============================================================
// MODAL INQUILINO (POR UNIDADES)
// ============================================================
const modalEditTenantUnit = document.getElementById("modalEditTenantUnit");
const editTenantUnitForm = document.getElementById("editTenantUnitForm");
const editTenantUnitClose = document.getElementById("editTenantUnitClose");
const editTenantUnitCancel = document.getElementById("editTenantUnitCancel");

function openEditTenantUnitModal(unitId) {
  if (!isOwner()) return;
  const unit = currentUnits.find(u => u.id === unitId);
  if (!unit) return;

  document.getElementById("eUnitTenantId").value = unit.id;

  const tenant = unit.tenant || {};
  document.getElementById("eUnitTenantName").value = tenant.name || "";
  document.getElementById("eUnitTenantPhone").value = tenant.phone || "";
  document.getElementById("eUnitTenantEmail").value = tenant.email || "";
  document.getElementById("eUnitLeaseEnd").value = tenant.leaseEnd || "";

  showModal(modalEditTenantUnit);
}

[editTenantUnitClose, editTenantUnitCancel].forEach(b => b?.addEventListener("click", () => hideModal(modalEditTenantUnit)));
modalEditTenantUnit?.addEventListener("click", e => { if (e.target === modalEditTenantUnit) hideModal(modalEditTenantUnit); });

editTenantUnitForm?.addEventListener("submit", async e => {
  e.preventDefault();
  const submitBtn = editTenantUnitForm.querySelector('[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = "Guardando...";

  const unitId = document.getElementById("eUnitTenantId").value;

  const tenantData = {
    name: document.getElementById("eUnitTenantName").value.trim(),
    phone: document.getElementById("eUnitTenantPhone").value.trim(),
    email: document.getElementById("eUnitTenantEmail").value.trim(),
    leaseEnd: document.getElementById("eUnitLeaseEnd").value || null,
  };

  const hasTenant = tenantData.name !== "";
  const nuevoEstado = hasTenant ? "rentada" : "disponible";

  // Para quitar un inquilino el backend espera un tenant con nombre vacío
  const dataToUpdate = {
    tenant: hasTenant ? tenantData : { name: "" },
    status: nuevoEstado
  };

  try {
    const user = getCurrentUser();
    await updateUnit(propId, unitId, dataToUpdate, user.uid);

    const unitIndex = currentUnits.findIndex(u => u.id === unitId);
    if (unitIndex !== -1) {
      currentUnits[unitIndex].tenant = hasTenant ? tenantData : null;
      currentUnits[unitIndex].status = nuevoEstado;
    }

    await syncPropertyStatusFromUnits(user);

    renderUnitsBar(currentUnits, currentProp);
    selectUnit(unitId);
    checkIfUserIsTenant(currentProp, currentUnits);
    lucide.createIcons();

    hideModal(modalEditTenantUnit);
  } catch (err) {
    console.error("Error actualizando inquilino de unidad:", err);
    alert("Error al guardar el inquilino.");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Guardar Inquilino";
  }
});

// Recalcula el estado del inmueble según sus unidades:
// todas rentadas => "rentada"; si alguna se libera => "disponible".
async function syncPropertyStatusFromUnits(user) {
  const current = (currentProp.status || "").toLowerCase();
  if (current === "deshabilitada") return;

  const rentadasCount = currentUnits.filter(u =>
    (u.status && u.status.toLowerCase() === "rentada") ||
    (u.tenant && u.tenant.name && u.tenant.name.trim() !== "")
  ).length;

  const totalUnits = currentUnits.length;
  let nuevoEstadoPropiedad = currentProp.status;

  if (rentadasCount === totalUnits && totalUnits > 0) {
    nuevoEstadoPropiedad = "rentada";
  } else if (current === "rentada" && rentadasCount < totalUnits) {
    nuevoEstadoPropiedad = "disponible";
  }

  if (current !== (nuevoEstadoPropiedad || "").toLowerCase()) {
    await updateProperty(propId, { status: nuevoEstadoPropiedad }, user.uid);
    currentProp.status = nuevoEstadoPropiedad;
    renderHeader(currentProp);
  }
}

// ============================================================
// SISTEMA DE RESEÑAS (INQUILINOS VERIFICADOS)
// ============================================================
async function loadPropertyReviews(id) {
  const data = await getReviews(id, reviewPage, reviewSize);
  if (!data) return;

  reviewTotalPages = data.totalPages || 1;

  // 1. Actualizar Resumen (Estrellas y Promedio)
  const avgEl = document.getElementById("reviewsAvg");
  const starsEl = document.getElementById("reviewsStars");
  const countEl = document.getElementById("reviewsCount");

  if (avgEl) avgEl.textContent = data.averageRating > 0 ? Number(data.averageRating).toFixed(1) : "—";
  if (countEl) countEl.textContent = `(${data.totalReviews || 0} opiniones)`;

  if (starsEl) {
    starsEl.innerHTML = "";
    const fullStars = Math.round(data.averageRating || 0);
    for (let i = 1; i <= 5; i++) {
      starsEl.innerHTML += `<i data-lucide="star" style="color: ${i <= fullStars ? 'var(--color-warning)' : 'var(--color-border)'}"></i>`;
    }
  }

  // 2. Renderizar Lista de Reseñas
  const listEl = document.getElementById("reviewsList");
  if (listEl) {
    listEl.innerHTML = "";

    if (!data.content || data.content.length === 0) {
      listEl.innerHTML = `<p class="tenant-empty" style="padding:1rem 0;">Aún no hay reseñas de inquilinos para este inmueble.</p>`;
    } else {
      data.content.forEach(rev => {
        const card = document.createElement("div");
        card.className = "review-card";

        let tagsHtml = "";
        if (rev.tags && rev.tags.length > 0) {
          tagsHtml = `<div class="review-tags-display">` +
            rev.tags.map(t => `<span class="review-tag-chip">${t}</span>`).join("") +
            `</div>`;
        }

        let revStars = "";
        for (let s = 1; s <= 5; s++) {
          revStars += `<i data-lucide="star" style="width:12px;height:12px; color: ${s <= rev.rating ? 'var(--color-warning)' : 'var(--color-border)'}"></i>`;
        }

        card.innerHTML = `
          <div class="review-card-header">
            <div class="review-author-info">
              <div class="review-avatar">${getInitials(rev.userName)}</div>
              <div>
                <p class="review-author-name">${rev.userName}</p>
                <div style="display:flex; gap:4px; align-items:center;">
                  <div style="display:flex; gap:1px;">${revStars}</div>
                  ${rev.unitLabel ? `<span style="font-size:0.68rem; color:var(--color-text-dim);">· ${rev.unitLabel}</span>` : ""}
                </div>
              </div>
            </div>
            <span class="review-date">${rev.createdAt || ""}</span>
          </div>
          <p class="review-comment">${rev.comment}</p>
          ${tagsHtml}
        `;
        listEl.appendChild(card);
      });
    }
  }

  // 3. Actualizar Paginación de Reseñas
  updateReviewsPaginationUI();

  // 4. Validar si el usuario actual es el inquilino verificado de este inmueble
  checkIfUserIsTenant(currentProp, currentUnits);

  lucide.createIcons();
}

function updateReviewsPaginationUI() {
  const pagContainer = document.getElementById("reviewsPagination");
  const btnPrev = document.getElementById("btnPrevReviews");
  const btnNext = document.getElementById("btnNextReviews");
  const indicator = document.getElementById("reviewsPageIndicator");

  if (!pagContainer) return;

  if (reviewTotalPages <= 1) {
    pagContainer.hidden = true;
    return;
  }

  pagContainer.hidden = false;
  if (indicator) indicator.textContent = `Página ${reviewPage} de ${reviewTotalPages}`;
  if (btnPrev) btnPrev.disabled = reviewPage <= 1;
  if (btnNext) btnNext.disabled = reviewPage >= reviewTotalPages;
}

document.getElementById("btnPrevReviews")?.addEventListener("click", () => {
  if (reviewPage > 1) {
    reviewPage--;
    loadPropertyReviews(propId);
  }
});

document.getElementById("btnNextReviews")?.addEventListener("click", () => {
  if (reviewPage < reviewTotalPages) {
    reviewPage++;
    loadPropertyReviews(propId);
  }
});

// Validación de Inquilino Verificado por correo electrónico
function checkIfUserIsTenant(prop, units) {
  const user = getCurrentUser();
  const btnOpenModal = document.getElementById("btnOpenReviewModal");
  const noticeBadge = document.getElementById("tenantOnlyNotice");

  verifiedTenantUnitLabel = null;

  if (!user || !user.email || !prop) {
    if (btnOpenModal) btnOpenModal.hidden = true;
    if (noticeBadge) noticeBadge.hidden = false;
    return;
  }

  const userEmail = user.email.toLowerCase().trim();
  let isTenantFound = false;

  // Revisar si es inquilino de propiedad completa
  if (prop.tenant?.email && prop.tenant.email.toLowerCase().trim() === userEmail) {
    isTenantFound = true;
  }

  // O si es inquilino de alguna unidad individual en un edificio
  if (!isTenantFound && units && units.length > 0) {
    const matchUnit = units.find(u => u.tenant?.email && u.tenant.email.toLowerCase().trim() === userEmail);
    if (matchUnit) {
      isTenantFound = true;
      verifiedTenantUnitLabel = matchUnit.label;
    }
  }

  if (isTenantFound) {
    if (btnOpenModal) btnOpenModal.hidden = false;
    if (noticeBadge) noticeBadge.hidden = true;
  } else {
    if (btnOpenModal) btnOpenModal.hidden = true;
    if (noticeBadge) noticeBadge.hidden = false;
  }
}

// ── Lógica del Modal de Reseñas ───────────────────────────────
const modalReview = document.getElementById("modalReview");
const btnOpenReviewModal = document.getElementById("btnOpenReviewModal");
const reviewModalClose = document.getElementById("reviewModalClose");
const reviewModalCancel = document.getElementById("reviewModalCancel");
const reviewForm = document.getElementById("reviewForm");

btnOpenReviewModal?.addEventListener("click", () => {
  selectedRating = 0;
  selectedTags = [];
  const commentEl = document.getElementById("reviewComment");
  if (commentEl) commentEl.value = "";
  document.getElementById("reviewRatingError").textContent = "";
  document.getElementById("reviewCommentError").textContent = "";
  document.querySelectorAll(".star-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".tag-chip").forEach(c => c.classList.remove("selected"));
  showModal(modalReview);
});

[reviewModalClose, reviewModalCancel].forEach(b => b?.addEventListener("click", () => hideModal(modalReview)));
modalReview?.addEventListener("click", e => { if (e.target === modalReview) hideModal(modalReview); });

// Selección de estrellas interactivas
document.querySelectorAll(".star-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    selectedRating = Number(btn.getAttribute("data-value"));
    document.querySelectorAll(".star-btn").forEach((b, idx) => {
      b.classList.toggle("active", idx < selectedRating);
    });
    document.getElementById("reviewRatingError").textContent = "";
  });
});

// Selección de etiquetas rápidas (Chips)
document.querySelectorAll(".tag-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    const tag = chip.getAttribute("data-tag");
    if (selectedTags.includes(tag)) {
      selectedTags = selectedTags.filter(t => t !== tag);
      chip.classList.remove("selected");
    } else {
      selectedTags.push(tag);
      chip.classList.add("selected");
    }
  });
});

// Enviar Reseña
reviewForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const comment = document.getElementById("reviewComment").value.trim();
  const ratingError = document.getElementById("reviewRatingError");
  const commentError = document.getElementById("reviewCommentError");

  let valid = true;
  if (selectedRating === 0) {
    ratingError.textContent = "Selecciona al menos 1 estrella.";
    valid = false;
  } else {
    ratingError.textContent = "";
  }

  if (!comment) {
    commentError.textContent = "Escribe un comentario sobre tu experiencia.";
    valid = false;
  } else {
    commentError.textContent = "";
  }

  if (!valid) return;

  const submitBtn = document.getElementById("reviewSubmitBtn");
  submitBtn.disabled = true;
  submitBtn.textContent = "Publicando...";

  const user = getCurrentUser();
  const reviewPayload = {
    userId: user.uid,
    userName: user.name || user.displayName || "Inquilino Verificado",
    userEmail: user.email,
    unitLabel: verifiedTenantUnitLabel,
    rating: selectedRating,
    tags: selectedTags,
    comment: comment
  };

  try {
    await addReview(propId, reviewPayload);
    hideModal(modalReview);
    reviewPage = 1;
    await loadPropertyReviews(propId);
  } catch (err) {
    console.error("Error al publicar reseña:", err);
    alert("No se pudo publicar la reseña. Intenta de nuevo.");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Publicar Reseña";
  }
});

// ── Inicialización del Mapa (Leaflet) ─────────────────────────
function initPropertyMap(prop) {
  const mapContainer = document.getElementById("propertyMap");
  if (!mapContainer || typeof L === "undefined") return;

  if (currentMap) {
    currentMap.remove();
    currentMap = null;
  }

  // Coordenadas del inmueble (con fallback temporal si aún no tiene lat/lng en BD)
  const lat = prop?.lat ?? 17.5506;
  const lng = prop?.lng ?? -99.5024;

  currentMap = L.map("propertyMap").setView([lat, lng], 16);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(currentMap);

  L.marker([lat, lng])
    .addTo(currentMap)
    .bindPopup(`<b>${prop?.name || "Inmueble"}</b><br>${prop?.location || ""}`)
    .openPopup();

  setTimeout(() => {
    if (currentMap) currentMap.invalidateSize();
  }, 150);
}

// ── Helpers ───────────────────────────────────────────────────
function showModal(m) { m.hidden = false; document.body.style.overflow = "hidden"; setTimeout(() => m.querySelector("input,select,button")?.focus(), 50); }
function hideModal(m) { m.hidden = true; document.body.style.overflow = ""; }
function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }
function getInitials(n) { return (n || "").split(" ").filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join(""); }
function formatDate(d) { if (!d) return ""; return new Date(d + "T00:00:00").toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" }); }
function isLeaseClose(d) { if (!d) return false; const diff = new Date(d) - new Date(); return diff > 0 && diff < 30 * 24 * 60 * 60 * 1000; }