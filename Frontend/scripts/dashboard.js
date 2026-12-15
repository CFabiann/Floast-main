// ============================================================
//  FLOAST — dashboard.js
// ============================================================

import {
  getProperties,
  addProperty,
  updateProperty,
  disableProperty,
  enableProperty,
} from "./propertyService.js";
import { onAuthChange, getCurrentUser } from "./auth.js";
import { openProfileModal } from "./profile.js";
import { renderUserMenu } from "./userMenu.js";
import {
  getUserPlan,
  canAddProperty,
  canEnableProperty,
  getPlanUsage,
} from "./planService.js";
import { renderPlanBadge, showLimitModal } from "./planGate.js";
import { uploadImageToCloud, MAX_PHOTOS } from "./imageService.js";

// ── Lógica del Mapa (Leaflet) ──────────────────────────────────
let pickerMap = null;
let pickerMarker = null;

function initMapPicker() {
  const defaultLat = 17.5500;
  const defaultLng = -99.5000;

  if (!pickerMap) {
    pickerMap = L.map("mapPicker").setView([defaultLat, defaultLng], 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap",
    }).addTo(pickerMap);

    pickerMarker = L.marker([defaultLat, defaultLng], { draggable: true }).addTo(pickerMap);

    pickerMarker.on("dragend", function () {
      const position = pickerMarker.getLatLng();
      document.getElementById("latInput").value = position.lat;
      document.getElementById("lngInput").value = position.lng;
    });

    pickerMap.on("click", function (e) {
      pickerMarker.setLatLng(e.latlng);
      document.getElementById("latInput").value = e.latlng.lat;
      document.getElementById("lngInput").value = e.latlng.lng;
    });
  } else {
    pickerMap.setView([defaultLat, defaultLng], 14);
    pickerMarker.setLatLng([defaultLat, defaultLng]);
    document.getElementById("latInput").value = "";
    document.getElementById("lngInput").value = "";
  }

  // Recalcular tamaño después de que se despliegue el modal
  setTimeout(() => {
    pickerMap.invalidateSize();
  }, 300);
}

// ── Lógica del Mapa de Edición (Leaflet) ───────────────────────
let editMap = null;
let editMarker = null;

function initEditMapPicker(lat, lng) {
  const defaultLat = 17.5500;
  const defaultLng = -99.5000;

  const validLat = Number.isFinite(Number(lat)) && lat !== null && lat !== "" ? Number(lat) : defaultLat;
  const validLng = Number.isFinite(Number(lng)) && lng !== null && lng !== "" ? Number(lng) : defaultLng;

  const editLatEl = document.getElementById("editLatInput");
  const editLngEl = document.getElementById("editLngInput");
  if (editLatEl) editLatEl.value = validLat;
  if (editLngEl) editLngEl.value = validLng;

  if (!document.getElementById("editMapPicker")) return;

  if (!editMap) {
    editMap = L.map("editMapPicker").setView([validLat, validLng], 15);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap",
    }).addTo(editMap);

    editMarker = L.marker([validLat, validLng], { draggable: true }).addTo(editMap);

    editMarker.on("dragend", function () {
      const position = editMarker.getLatLng();
      if (editLatEl) editLatEl.value = position.lat;
      if (editLngEl) editLngEl.value = position.lng;
    });

    editMap.on("click", function (e) {
      editMarker.setLatLng(e.latlng);
      if (editLatEl) editLatEl.value = e.latlng.lat;
      if (editLngEl) editLngEl.value = e.latlng.lng;
    });
  } else {
    editMap.setView([validLat, validLng], 15);
    editMarker.setLatLng([validLat, validLng]);
  }

  // Recalcular tamaño después de que se despliegue el modal
  setTimeout(() => {
    editMap.invalidateSize();
  }, 300);
}

// ── Auth ──────────────────────────────────────────────────────
onAuthChange(async (user) => {
  if (!user) {
    window.location.href = "login.html";
    return;
  }

  try {
    const { db } = await import("./firebase.js");
    const { doc, getDoc } =
      await import("https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js");
    const snap = await getDoc(doc(db, "users", user.uid));
    const profile = snap.exists() ? snap.data() : {};
    const fullUser = { ...user, ...profile };
    sessionStorage.setItem("floast_user", JSON.stringify(fullUser));

    updateHeaderUser(fullUser);

    allProperties = await getProperties();
    renderGrid(allProperties);
  } catch (error) {
    console.error("Error al cargar perfil de usuario:", error);
    updateHeaderUser(user);

    allProperties = await getProperties();
    renderGrid(allProperties);
  }
});

function updateHeaderUser(user) {
  renderUserMenu(document.getElementById("userMenuRoot"), user, { redirectTo: "login.html" });
  renderPlanBadge();

  const name = user.name || user.displayName || user.email || "Usuario";
  document.getElementById("userName").textContent = name;
  document.getElementById("avatarInitials").textContent = getInitials(name);
  const userPlan = getUserPlan(user).toUpperCase();

  document.getElementById("userRole").textContent =
    `Plan ${userPlan} · Gestión de Propiedades`;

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

// ── DOM ───────────────────────────────────────────────────────
const grid = document.getElementById("propertiesGrid");

document.getElementById("avatarBtn").addEventListener("click", () => {
  const storedUser = JSON.parse(sessionStorage.getItem("floast_user") || "{}");
  openProfileModal(storedUser, (updatedUser) => {
    updateHeaderUser(updatedUser);
  });
});

const addCard = document.getElementById("btnAddCard");
const btnNew = document.getElementById("btnNewProperty");
const btnEmptyNew = document.getElementById("btnEmptyNew");
const searchInput = document.getElementById("searchInput");

const modalProperty = document.getElementById("modalProperty");
const modalTitle = document.getElementById("modalTitle");
const modalClose = document.getElementById("modalClose");
const modalCancel = document.getElementById("modalCancel");
const propertyForm = document.getElementById("propertyForm");
const propIdInput = document.getElementById("propertyId");
const propStepsIndicator = document.getElementById("propStepsIndicator");

const propStep1 = document.getElementById("propStep1");
const typeVivienda = document.getElementById("typeVivienda");
const typeEdificio = document.getElementById("typeEdificio");
const buildingTypeRow = document.getElementById("buildingTypeRow");
const buildingNormal = document.getElementById("buildingNormal");
const buildingHibrido = document.getElementById("buildingHibrido");
const step1Next = document.getElementById("step1Next");

const propStep2 = document.getElementById("propStep2");
const rentCompleto = document.getElementById("rentCompleto");
const rentIndividual = document.getElementById("rentIndividual");
const step2Back = document.getElementById("step2Back");
const step2Next = document.getElementById("step2Next");

const propStep3 = document.getElementById("propStep3");
const propName = document.getElementById("propName");
const propLocation = document.getElementById("propLocation");
const propPriceGroup = document.getElementById("propPriceGroup");
const propPrice = document.getElementById("propPrice");
const propStatus = document.getElementById("propStatus");
const propDescription = document.getElementById("propDescription");
const propHabCount = document.getElementById("propHabCount");
const propHabLabel = document.getElementById("propHabLabel");
const propLocalGroup = document.getElementById("propLocalGroup");
const propLocalCount = document.getElementById("propLocalCount");
const step3Back = document.getElementById("step3Back");
const modalSubmit = document.getElementById("modalSubmit");

const newPropPhotosInput = document.getElementById("newPropPhotosInput");
const newPropPhotosPreview = document.getElementById("newPropPhotosPreview");
const newPropPhotosError = document.getElementById("newPropPhotosError");

const propStepEdit = document.getElementById("propStepEdit");
const editPropName = document.getElementById("editPropName");
const editPropLocation = document.getElementById("editPropLocation");
const editPriceGroup = document.getElementById("editPriceGroup");
const editPropPrice = document.getElementById("editPropPrice");
const editPropStatus = document.getElementById("editPropStatus");
const editPropDescription = document.getElementById("editPropDescription");
const editPropHabCount = document.getElementById("editPropHabCount");
const editHabLabel = document.getElementById("editHabLabel");
const editLocalGroup = document.getElementById("editLocalGroup");
const editPropLocalCount = document.getElementById("editPropLocalCount");
const editSubmit = document.getElementById("editSubmit");

const editPropPhotosInput = document.getElementById("editPropPhotosInput");
const editPropPhotosPreview = document.getElementById("editPropPhotosPreview");
const editPropPhotosError = document.getElementById("editPropPhotosError");

const modalDelete = document.getElementById("modalDelete");
const deleteClose = document.getElementById("deleteClose");
const deleteCancel = document.getElementById("deleteCancel");
const deleteConfirm = document.getElementById("deleteConfirm");
const deletePropName = document.getElementById("deletePropName");

let formState = { type: null, buildingType: null, rentMode: null };
let allProperties = [];
let deleteTargetId = null;
let tempNewPropPhotos = [];
let tempEditPropPhotos = [];

const TYPE_ICONS = { vivienda: "house", edificio: "building-2" };
const TYPE_LABELS = { vivienda: "Vivienda", edificio: "Edificio" };
const RENT_LABELS = { completo: "Completo", individual: "Por unidades" };
const BUILDING_LABELS = { normal: "Normal", hibrido: "Híbrido" };

// ── Renderizado grid y cupo del plan ──────────────────────────
function renderGrid(properties) {
  grid.querySelectorAll(".property-card").forEach((c) => c.remove());
  properties.forEach((prop, i) => {
    const card = buildCard(prop, i);
    grid.insertBefore(card, addCard);
  });
  renderQuotaBanner();
  lucide.createIcons();
}

function renderQuotaBanner() {
  const bar = document.getElementById("planQuotaBar");
  if (!bar) return;

  const plan = getUserPlan();
  const usage = getPlanUsage(plan, allProperties);
  bar.hidden = false;

  if (plan === "sparkle") {
    bar.innerHTML = `
      <span class="quota-slot">
        <i data-lucide="sparkles" style="width:13px;height:13px;color:var(--color-accent-bright)"></i>
        <strong>Sparkle Pro</strong> · Propiedades ilimitadas
      </span>
      <a href="plans.html" class="quota-upgrade-link">Ver plan</a>
    `;
  } else {
    bar.innerHTML = `
      <span class="quota-slot ${usage.vivienda.reached ? "is-full" : ""}">
        Viviendas: <strong>${usage.vivienda.used}/${usage.vivienda.limit}</strong>
      </span>
      <span class="quota-sep">·</span>
      <span class="quota-slot ${usage.edificio.reached ? "is-full" : ""}">
        Edificios: <strong>${usage.edificio.used}/${usage.edificio.limit}</strong>
      </span>
      <a href="plans.html" class="quota-upgrade-link">
        <i data-lucide="sparkles"></i> Subir a Sparkle
      </a>
    `;
  }

  if (typeof lucide !== "undefined") lucide.createIcons();
}

function updateStep1LimitHints() {
  const plan = getUserPlan();
  const usage = getPlanUsage(plan, allProperties);
  const vivPill = document.getElementById("viviendaLimitPill");
  const edPill = document.getElementById("edificioLimitPill");

  [
    { el: vivPill, slot: usage.vivienda },
    { el: edPill, slot: usage.edificio },
  ].forEach(({ el, slot }) => {
    if (!el) return;
    if (slot.isUnlimited) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.className = `type-limit-pill ${slot.reached ? "type-limit-pill--full" : "type-limit-pill--ok"}`;
    el.textContent = slot.reached
      ? `Límite alcanzado (${slot.used}/${slot.limit})`
      : `Disponible (${slot.used}/${slot.limit})`;
  });
}

function buildCard(prop, index) {
  const card = document.createElement("div");
  card.className = "property-card";
  const isDisabled = (prop.status || "").toLowerCase() === "deshabilitada";
  if (isDisabled) card.classList.add("is-disabled");
  card.dataset.id = prop.id;
  card.style.animationDelay = `${index * 60}ms`;

  const safeType = prop.type ? prop.type.toLowerCase() : "vivienda";
  const normalizedType = safeType === "casa" ? "vivienda" : safeType;

  const icon = TYPE_ICONS[normalizedType] || "building";
  const typeLabel = TYPE_LABELS[normalizedType] || normalizedType;

  const rentLabel = RENT_LABELS[prop.rentMode] || "";
  const buildLabel = prop.buildingType
    ? ` · ${BUILDING_LABELS[prop.buildingType]}`
    : "";
  const priceStr =
    prop.rentMode === "completo"
      ? `$${Number(prop.price).toLocaleString("es-MX")}<span>/ mes</span>`
      : `<span style="font-size:0.78rem;color:var(--color-text-dim)">Precio por unidad</span>`;

  const coverImg =
    Array.isArray(prop.images) && prop.images.length > 0
      ? prop.images[0]
      : null;

  const illustrationMedia = coverImg
    ? `<img src="${coverImg}" alt="${prop.name}" class="card-cover-img" loading="lazy">`
    : `<i data-lucide="${icon}" class="prop-icon"></i>`;

  card.innerHTML = `
    <div class="card-illustration" data-type="${normalizedType}">
      ${illustrationMedia}
      <span class="status-badge" data-status="${prop.status}">${capitalize(prop.status)}</span>
    </div>
    <div class="card-body">
      <p class="card-type">${typeLabel}${buildLabel} · ${rentLabel}</p>
      <p class="card-name">${prop.name}</p>
      <div class="card-meta">
        <span class="card-meta-item"><i data-lucide="map-pin"></i>${prop.location}</span>
        ${prop.habCount ? `<span class="card-meta-item"><i data-lucide="door-open"></i>${prop.habCount} hab.</span>` : ""}
        ${prop.localCount ? `<span class="card-meta-item"><i data-lucide="store"></i>${prop.localCount} locales</span>` : ""}
      </div>
      ${prop.description ? `<p class="card-desc">${prop.description}</p>` : ""}
      <div class="card-footer">
        <p class="card-price">${priceStr}</p>
        <div class="card-actions">
          <button class="card-btn edit-btn" data-id="${prop.id}" title="Editar"><i data-lucide="pencil"></i></button>
          ${isDisabled
            ? `<button class="card-btn delete-btn" data-id="${prop.id}" title="Habilitar"><i data-lucide="rotate-ccw"></i></button>`
            : `<button class="card-btn danger delete-btn" data-id="${prop.id}" title="Deshabilitar"><i data-lucide="eye-off"></i></button>`}
        </div>
      </div>
    </div>
  `;

  card.addEventListener("click", (e) => {
    if (e.target.closest(".card-btn")) return;
    window.location.href = `property.html?id=${prop.id}`;
  });
  card.querySelector(".edit-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    openEditModal(prop);
  });
  card.querySelector(".delete-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    openDeleteModal(prop);
  });
  return card;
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
      <img src="${src}" alt="Foto ${index + 1}">
      ${index === 0 ? `<span class="photo-cover-badge">Portada</span>` : ""}
      <button type="button" class="photo-remove-btn" aria-label="Eliminar foto">✕</button>
    `;
    div.querySelector(".photo-remove-btn").addEventListener("click", () => {
      photoArray.splice(index, 1);
      if (errorElement) errorElement.textContent = "";
      renderPhotoPreviews(photoArray, previewContainer, errorElement);
    });
    previewContainer.appendChild(div);
  });
}

function handlePhotoSelection(inputEl, photoArray, previewContainer, errorElement) {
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
  files.forEach((file) => {
    if (!file.type.startsWith("image/")) return;
    photoArray.push({ file, previewUrl: URL.createObjectURL(file) });
  });

  inputEl.value = "";
  renderPhotoPreviews(photoArray, previewContainer, errorElement);
}

newPropPhotosInput?.addEventListener("change", () => {
  handlePhotoSelection(
    newPropPhotosInput,
    tempNewPropPhotos,
    newPropPhotosPreview,
    newPropPhotosError
  );
});

editPropPhotosInput?.addEventListener("change", () => {
  handlePhotoSelection(
    editPropPhotosInput,
    tempEditPropPhotos,
    editPropPhotosPreview,
    editPropPhotosError
  );
});

async function uploadPhotoBatch(photoArray) {
  const uploadedUrls = [];
  for (const item of photoArray) {
    if (typeof item === "string") {
      uploadedUrls.push(item);
    } else if (item && item.file) {
      const url = await uploadImageToCloud(item.file);
      uploadedUrls.push(url);
    }
  }
  return uploadedUrls;
}

// ── Búsqueda ──────────────────────────────────────────────────
searchInput.addEventListener("input", () => {
  const q = searchInput.value.trim().toLowerCase();
  renderGrid(
    allProperties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q)
    )
  );
});

// ── Modal nueva propiedad — pasos ─────────────────────────────
[btnNew, btnEmptyNew, addCard].forEach((btn) =>
  btn?.addEventListener("click", handleNewPropertyClick)
);

function handleNewPropertyClick() {
  openNewModal();
}

function openNewModal() {
  propIdInput.value = "";
  propertyForm.reset();
  formState = { type: null, buildingType: null, rentMode: null };

  tempNewPropPhotos = [];
  if (newPropPhotosError) newPropPhotosError.textContent = "";
  renderPhotoPreviews(tempNewPropPhotos, newPropPhotosPreview, newPropPhotosError);

  [
    typeVivienda,
    typeEdificio,
    buildingNormal,
    buildingHibrido,
    rentCompleto,
    rentIndividual,
  ].forEach((b) => b.classList.remove("selected"));
  buildingTypeRow.hidden = true;
  propLocalGroup.hidden = true;

  propStepEdit.classList.remove("active");
  propStepsIndicator.hidden = false;
  goToStep(1);
  updateStep1LimitHints();

  modalTitle.textContent = "Nueva Propiedad";
  showModal(modalProperty);

  // INICIALIZACIÓN DEL MAPA AL ABRIR EL MODAL
  initMapPicker();
}

// Paso 1: selección de tipo
[typeVivienda, typeEdificio].forEach((btn) => {
  btn.addEventListener("click", () => {
    [typeVivienda, typeEdificio].forEach((b) => b.classList.remove("selected"));
    btn.classList.add("selected");
    formState.type = btn.dataset.value;
    formState.buildingType = null;
    [buildingNormal, buildingHibrido].forEach((b) =>
      b.classList.remove("selected")
    );

    if (formState.type === "edificio") {
      buildingTypeRow.hidden = false;
    } else {
      buildingTypeRow.hidden = true;
      formState.buildingType = null;
    }
    lucide.createIcons();
  });
});

[buildingNormal, buildingHibrido].forEach((btn) => {
  btn.addEventListener("click", () => {
    [buildingNormal, buildingHibrido].forEach((b) =>
      b.classList.remove("selected")
    );
    btn.classList.add("selected");
    formState.buildingType = btn.dataset.value;
  });
});

step1Next.addEventListener("click", () => {
  if (!formState.type) {
    alert("Selecciona el tipo de inmueble.");
    return;
  }
  if (formState.type === "edificio" && !formState.buildingType) {
    alert("Selecciona el tipo de edificio.");
    return;
  }

  const plan = getUserPlan();
  const result = canAddProperty(plan, allProperties, formState.type);

  if (!result.allowed) {
    const savedSelection = {
      type: formState.type,
      buildingType: formState.buildingType,
    };
    hideModal(modalProperty);
    showLimitModal(
      result.type,
      () => {},
      () => {
        const storedUser = JSON.parse(sessionStorage.getItem("floast_user") || "{}");
        updateHeaderUser(storedUser);
        renderQuotaBanner();
        updateStep1LimitHints();
        formState.type = savedSelection.type;
        formState.buildingType = savedSelection.buildingType;
        showModal(modalProperty);
        goToStep(2);
      },
      "add"
    );
    return;
  }

  goToStep(2);
});

// Paso 2: modo de renta
[rentCompleto, rentIndividual].forEach((btn) => {
  btn.addEventListener("click", () => {
    [rentCompleto, rentIndividual].forEach((b) =>
      b.classList.remove("selected")
    );
    btn.classList.add("selected");
    formState.rentMode = btn.dataset.value;
    lucide.createIcons();
  });
});

step2Back.addEventListener("click", () => goToStep(1));
step2Next.addEventListener("click", () => {
  if (!formState.rentMode) {
    alert("Selecciona cómo se rentará el inmueble.");
    return;
  }

  propPriceGroup.hidden = formState.rentMode !== "completo";

  if (formState.type === "vivienda") {
    propHabLabel.textContent = "Número de habitaciones";
  } else {
    propHabLabel.textContent = "Número de habitaciones / cuartos";
  }

  propLocalGroup.hidden = !(
    formState.type === "edificio" && formState.buildingType === "hibrido"
  );

  goToStep(3);

  if (pickerMap) {
    setTimeout(() => {
      pickerMap.invalidateSize();
    }, 100);
  }
});

// Paso 3: datos
step3Back.addEventListener("click", () => goToStep(2));

function goToStep(n) {
  [propStep1, propStep2, propStep3].forEach((s, i) =>
    s?.classList.toggle("active", i === n - 1)
  );

  const dots = [
    document.getElementById("pDot1"),
    document.getElementById("pDot2"),
    document.getElementById("pDot3"),
  ];
  const conns = [
    document.getElementById("pConn1"),
    document.getElementById("pConn2"),
  ];

  dots.forEach((d, i) => {
    if (!d) return;
    d.classList.remove("active", "completed");
    if (i < n - 1) {
      d.classList.add("completed");
      d.querySelector(".dot").textContent = "✓";
    } else if (i === n - 1) {
      d.classList.add("active");
      d.querySelector(".dot").textContent = i + 1;
    } else {
      d.querySelector(".dot").textContent = i + 1;
    }
  });
  conns.forEach((c, i) => c?.classList.toggle("completed", i < n - 1));
}

// ── Submit nueva propiedad ────────────────────────────────────
propertyForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const isEdit = !!propIdInput.value;
  if (isEdit) {
    await handleEdit();
    return;
  }

  if (!validateStep3()) return;

  const user = getCurrentUser();
  if (!user) {
    alert("Debes iniciar sesión para crear propiedades.");
    return;
  }

  modalSubmit.disabled = true;
  modalSubmit.textContent = "Subiendo fotos y guardando…";

  // LECTURA DE COORDENADAS DEL MAPA
  let mapLat = parseFloat(document.getElementById("latInput").value);
  let mapLng = parseFloat(document.getElementById("lngInput").value);

  try {
    const uploadedImages = await uploadPhotoBatch(tempNewPropPhotos);

    const data = {
      userId: user.uid,
      name: propName.value.trim(),
      type: formState.type.toUpperCase(),
      buildingType: formState.buildingType,
      rentMode: formState.rentMode,
      location: propLocation.value.trim(),
      price: formState.rentMode === "completo" ? Number(propPrice.value) : null,
      status: propStatus.value,
      description: propDescription.value.trim(),
      habCount: Number(propHabCount.value) || 0,
      localCount:
        formState.type === "edificio" && formState.buildingType === "hibrido"
          ? Number(propLocalCount.value) || 0
          : 0,
      images: uploadedImages,
      policies: {
        petsAllowed: document.getElementById("propPets").checked,
        childrenAllowed: document.getElementById("propChildren").checked,
      },
      amenities: [
        ...(document.getElementById("propWifi").checked ? ["internet"] : []),
        ...(document.getElementById("propWater").checked ? ["agua"] : []),
      ],
      lat: isNaN(mapLat) ? null : mapLat,
      lng: isNaN(mapLng) ? null : mapLng,
      contactPhone: document.getElementById("propContactPhone")?.value.trim() || "",
      secondaryPhone: document.getElementById("propSecondaryPhone")?.value.trim() || null,
    };

    const newProp = await addProperty(data);

    allProperties.push(newProp);
    renderGrid(allProperties);
    hideModal(modalProperty);
  } catch (err) {
    console.error("Error guardando propiedad:", err);

    Swal.fire({
      icon: "warning",
      title: "Aviso",
      text: err.message,
      background: "#1a1a1a",
      color: "#ffffff",
      iconColor: "#ea580c",
      confirmButtonText: "Entendido",
      confirmButtonColor: "#ea580c",
      customClass: {
        popup: "rounded-2xl border border-gray-700",
        title: "text-xl font-bold",
        confirmButton: "font-bold rounded-lg px-6 py-2",
      },
    });
  } finally {
    modalSubmit.disabled = false;
    modalSubmit.textContent = "Guardar Propiedad";
  }
});

function validateStep3() {
  let valid = true;
  if (!propName.value.trim()) {
    setErr("propName", "propNameError", "Obligatorio.");
    valid = false;
  } else clearErr("propName", "propNameError");

  if (!propLocation.value.trim()) {
    setErr("propLocation", "propLocationError", "Obligatorio.");
    valid = false;
  } else clearErr("propLocation", "propLocationError");

  if (!propHabCount.value || Number(propHabCount.value) < 1) {
    setErr("propHabCount", "propHabCountError", "Ingresa al menos 1.");
    valid = false;
  } else clearErr("propHabCount", "propHabCountError");

  if (
    formState.type === "edificio" &&
    formState.buildingType === "hibrido" &&
    (!propLocalCount.value || Number(propLocalCount.value) < 0)
  ) {
    setErr(
      "propLocalCount",
      "propLocalCountError",
      "Ingresa el número de locales."
    );
    valid = false;
  } else clearErr("propLocalCount", "propLocalCountError");

  if (formState.rentMode === "completo" && !propPrice.value) {
    setErr("propPrice", "propPriceError", "Ingresa el precio.");
    valid = false;
  } else clearErr("propPrice", "propPriceError");

  if (!propStatus.value) {
    setErr("propStatus", "propStatusError", "Selecciona un estado.");
    valid = false;
  } else clearErr("propStatus", "propStatusError");

  if (tempNewPropPhotos.length === 0) {
    if (newPropPhotosError) {
      newPropPhotosError.textContent = "Debes subir al menos 1 fotografía del inmueble.";
    }
    valid = false;
  } else if (newPropPhotosError) {
    newPropPhotosError.textContent = "";
  }

  const phoneInput = document.getElementById("propContactPhone");
  if (!phoneInput?.value.trim()) {
    setErr("propContactPhone", "propContactPhoneError", "Ingresa un teléfono de contacto.");
    valid = false;
  } else {
    clearErr("propContactPhone", "propContactPhoneError");
  }

  return valid;
}

// ── Editar propiedad ──────────────────────────────────────────
function openEditModal(prop) {
  propIdInput.value = prop.id;
  propStepsIndicator.hidden = true;
  [propStep1, propStep2, propStep3].forEach((s) =>
    s?.classList.remove("active")
  );
  propStepEdit.classList.remove("active");
  propStepEdit.classList.add("active");

  editPropName.value = prop.name;
  editPropLocation.value = prop.location;
  editPropStatus.value = prop.status;

  const editPhone = document.getElementById("editPropContactPhone");
  const editSecPhone = document.getElementById("editPropSecondaryPhone");
  if (editPhone) editPhone.value = prop.contactPhone || "";
  if (editSecPhone) editSecPhone.value = prop.secondaryPhone || "";

  const tieneInquilino = !!prop.tenant?.name?.trim();
  editPropStatus.disabled = tieneInquilino;
  if (tieneInquilino) editPropStatus.value = "rentada";
  const editStatusHint = document.getElementById("editPropStatusHint");
  if (editStatusHint) {
    editStatusHint.hidden = !tieneInquilino;
    editStatusHint.textContent = "Hay un inquilino registrado, por eso el inmueble debe estar Rentada.";
  }
  editPropDescription.value = prop.description || "";
  editPriceGroup.hidden = prop.rentMode !== "completo";
  editPropPrice.value = prop.price || "";

  const safeType = prop.type ? prop.type.toLowerCase() : "vivienda";
  editPropHabCount.value = prop.habCount || "";
  editHabLabel.textContent =
    safeType === "vivienda" || safeType === "casa"
      ? "Número de habitaciones"
      : "Número de habitaciones / cuartos";
  const isHibrido = safeType === "edificio" && prop.buildingType === "hibrido";
  editLocalGroup.hidden = !isHibrido;
  editPropLocalCount.value = isHibrido ? prop.localCount || "" : "";

  tempEditPropPhotos = Array.isArray(prop.images) ? [...prop.images] : [];
  if (editPropPhotosError) editPropPhotosError.textContent = "";
  renderPhotoPreviews(
    tempEditPropPhotos,
    editPropPhotosPreview,
    editPropPhotosError
  );

  modalTitle.textContent = "Editar Propiedad";
  showModal(modalProperty);

  // INICIALIZACIÓN DEL MAPA DE EDICIÓN CON LAS COORDENADAS ACTUALES
  initEditMapPicker(prop.lat, prop.lng);
}

async function handleEdit() {
  if (tempEditPropPhotos.length === 0) {
    if (editPropPhotosError) {
      editPropPhotosError.textContent = "El inmueble debe tener al menos 1 fotografía.";
    }
    return;
  }

  // Validar límite del plan si intenta rehabilitar desde el selector de estado
  const targetEditProp = allProperties.find((p) => p.id === propIdInput.value);
  const wasDisabled = (targetEditProp?.status || "").toLowerCase() === "deshabilitada";
  const willBeActive = (editPropStatus.value || "").toLowerCase() !== "deshabilitada";

  if (wasDisabled && willBeActive) {
    const check = canEnableProperty(getUserPlan(), allProperties, targetEditProp);
    if (!check.allowed) {
      hideModal(modalProperty);
      showLimitModal(
        check.type,
        () => {},
        () => {
          const storedUser = JSON.parse(sessionStorage.getItem("floast_user") || "{}");
          updateHeaderUser(storedUser);
          renderQuotaBanner();
        },
        "enable"
      );
      return;
    }
  }

  editSubmit.disabled = true;
  editSubmit.textContent = "Subiendo fotos y guardando…";

  const id = propIdInput.value;
  const prop = targetEditProp;
  const user = getCurrentUser();
  if (!user || !user.uid) {
    alert("Debes iniciar sesión para editar propiedades.");
    editSubmit.disabled = false;
    editSubmit.textContent = "Guardar Cambios";
    return;
  }

  // LECTURA DE COORDENADAS EDITADAS DEL MAPA
  const editLatVal = parseFloat(document.getElementById("editLatInput")?.value);
  const editLngVal = parseFloat(document.getElementById("editLngInput")?.value);

  try {
    const uploadedImages = await uploadPhotoBatch(tempEditPropPhotos);
    const safeType = prop?.type ? prop.type.toLowerCase() : "vivienda";
    const isHibrido =
      safeType === "edificio" && prop?.buildingType === "hibrido";

    const data = {
      name: editPropName.value.trim(),
      location: editPropLocation.value.trim(),
      status: editPropStatus.value,
      description: editPropDescription.value.trim(),
      price: prop?.rentMode === "completo" ? Number(editPropPrice.value) : null,
      habCount: Number(editPropHabCount.value) || 0,
      localCount: isHibrido ? Number(editPropLocalCount.value) || 0 : 0,
      images: uploadedImages,
      lat: isNaN(editLatVal) ? (prop?.lat ?? null) : editLatVal,
      lng: isNaN(editLngVal) ? (prop?.lng ?? null) : editLngVal,
      contactPhone: document.getElementById("editPropContactPhone")?.value.trim() || "",
      secondaryPhone: document.getElementById("editPropSecondaryPhone")?.value.trim() || "",
    };

    const updatedProp = await updateProperty(id, data, user.uid);
    const idx = allProperties.findIndex((p) => p.id === id);
    if (idx !== -1) {
      allProperties[idx] = { ...allProperties[idx], ...(updatedProp || data) };
    }
    renderGrid(allProperties);
    hideModal(modalProperty);
  } catch (err) {
    console.error("Error editando propiedad:", err);
    alert(err.message || "No se pudo actualizar la propiedad.");
  } finally {
    editSubmit.disabled = false;
    editSubmit.textContent = "Guardar Cambios";
  }
}

[modalClose, modalCancel].forEach((btn) =>
  btn?.addEventListener("click", () => {
    propStepEdit.classList.remove("active");
    [propStep1, propStep2, propStep3].forEach((s) =>
      s?.classList.remove("active")
    );
    propStepsIndicator.hidden = false;
    hideModal(modalProperty);
  })
);
modalProperty.addEventListener("click", (e) => {
  if (e.target === modalProperty) hideModal(modalProperty);
});

// ── Modal deshabilitar / habilitar ────────────────────────────
let statusModalMode = "disable";

function openDeleteModal(prop) {
  deleteTargetId = prop.id;
  statusModalMode =
    (prop.status || "").toLowerCase() === "deshabilitada" ? "enable" : "disable";

  const enable = statusModalMode === "enable";
  document.getElementById("deleteTitle").textContent = enable
    ? "Habilitar propiedad"
    : "Deshabilitar propiedad";
  document.getElementById("deleteText").innerHTML = enable
    ? `¿Quieres habilitar de nuevo <strong id="deletePropName"></strong>? Volverá a estar disponible según su estado.`
    : `¿Quieres deshabilitar <strong id="deletePropName"></strong>? Dejará de aparecer en el explorador, pero no se borra: podrás habilitarla de nuevo cuando quieras.`;
  document.getElementById("deletePropName").textContent = prop.name;
  deleteConfirm.textContent = enable ? "Sí, habilitar" : "Sí, deshabilitar";
  deleteConfirm.classList.toggle("btn-danger", !enable);
  deleteConfirm.classList.toggle("btn-submit", enable);
  showModal(modalDelete);
}

[deleteClose, deleteCancel].forEach((btn) =>
  btn.addEventListener("click", () => {
    deleteTargetId = null;
    hideModal(modalDelete);
  })
);
modalDelete.addEventListener("click", (e) => {
  if (e.target === modalDelete) hideModal(modalDelete);
});

deleteConfirm.addEventListener("click", async () => {
  if (!deleteTargetId) return;
  const enable = statusModalMode === "enable";
  const idleLabel = enable ? "Sí, habilitar" : "Sí, deshabilitar";

  // Validar límite de propiedades activas del plan antes de rehabilitar
  if (enable) {
    const targetProp = allProperties.find((p) => p.id === deleteTargetId);
    const plan = getUserPlan();
    const check = canEnableProperty(plan, allProperties, targetProp);
    if (!check.allowed) {
      hideModal(modalDelete);
      deleteTargetId = null;
      showLimitModal(
        check.type,
        () => {},
        () => {
          const storedUser = JSON.parse(sessionStorage.getItem("floast_user") || "{}");
          updateHeaderUser(storedUser);
          renderQuotaBanner();
        },
        "enable"
      );
      return;
    }
  }

  deleteConfirm.disabled = true;
  deleteConfirm.textContent = enable ? "Habilitando…" : "Deshabilitando…";
  const user = getCurrentUser();
  if (!user || !user.uid) {
    alert("Debes iniciar sesión para modificar propiedades.");
    deleteConfirm.disabled = false;
    deleteConfirm.textContent = idleLabel;
    return;
  }
  try {
    const updated = enable
      ? await enableProperty(deleteTargetId, user.uid)
      : await disableProperty(deleteTargetId, user.uid);
    allProperties = allProperties.map((p) =>
      p.id === deleteTargetId ? { ...p, status: updated.status } : p
    );
    renderGrid(allProperties);
    hideModal(modalDelete);
  } catch (err) {
    console.error("Error cambiando estado:", err);
    alert(err.message || "No se pudo cambiar el estado de la propiedad.");
  } finally {
    deleteConfirm.disabled = false;
    deleteConfirm.textContent = idleLabel;
    deleteTargetId = null;
  }
});

// ── Escape ────────────────────────────────────────────────────
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!modalProperty.hidden) hideModal(modalProperty);
    if (!modalDelete.hidden) hideModal(modalDelete);
  }
});

// ── Helpers ───────────────────────────────────────────────────
function showModal(m) {
  m.hidden = false;
  document.body.style.overflow = "hidden";
  setTimeout(() => m.querySelector("input,select,button")?.focus(), 50);
}
function hideModal(m) {
  m.hidden = true;
  document.body.style.overflow = "";
}
function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}
function getInitials(name) {
  return (name || "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}
function setErr(inputId, errorId, msg) {
  document
    .getElementById(inputId)
    ?.closest(".form-group")
    ?.classList.add("has-error");
  const e = document.getElementById(errorId);
  if (e) e.textContent = msg;
}
function clearErr(inputId, errorId) {
  document
    .getElementById(inputId)
    ?.closest(".form-group")
    ?.classList.remove("has-error");
  const e = document.getElementById(errorId);
  if (e) e.textContent = "";
}

// ── Auto-abrir modal si viene de explorar ─────────────────────
document.addEventListener("DOMContentLoaded", () => {
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get("action") === "new") {
    setTimeout(() => {
      handleNewPropertyClick();
      window.history.replaceState({}, document.title, window.location.pathname);
    }, 500);
  }
});