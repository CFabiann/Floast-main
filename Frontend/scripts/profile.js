// ============================================================
//  FLOAST — profile.js
//  Modal de perfil de usuario: contacto, avatar, perfil mixto y acceso admin.
//  Se importa desde dashboard.js
// ============================================================

import { AVATAR_CATALOG, AVATAR_BASE_PATH } from "./avatarCatalog.js";
import { onAuthChange } from "./auth.js";
import { auth, db } from "./firebase.js";
import { updateProfile } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js";
import { doc, setDoc, getDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";

const USERS_API_URL = "https://floast-api.onrender.com/api/users";

// ── Estado ────────────────────────────────────────────────────
let currentUser      = null;
let selectedAvatar   = null;
let selectedView     = "arrendador";
let onProfileUpdated = null;

// ── Init: escucha auth para tener el usuario actualizado ──────
onAuthChange(async (user) => {
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    const profile = snap.exists() ? snap.data() : {};
    currentUser = { ...user, ...profile };
  } catch {
    currentUser = user;
  }
});

// ── Abrir modal ───────────────────────────────────────────────
export async function openProfileModal(user, onUpdate) {
  currentUser      = user;
  onProfileUpdated = onUpdate;

  // Traer datos frescos de Firestore (phone, activeView, isAdmin)
  try {
    const uid = user?.uid || auth.currentUser?.uid;
    if (uid) {
      const snap = await getDoc(doc(db, "users", uid));
      if (snap.exists()) {
        currentUser = { ...user, ...snap.data(), uid };
      }
    }
  } catch (err) {
    console.warn("No se pudo refrescar perfil:", err.message);
  }

  selectedAvatar = currentUser?.avatar || null;
  selectedView   = currentUser?.activeView || localStorage.getItem("floast_active_view") || "arrendador";

  buildModal();
  populateModal();
  document.getElementById("profileModal").hidden = false;
  document.body.style.overflow = "hidden";
}

// ── Construir modal (solo la primera vez) ─────────────────────
function buildModal() {
  if (document.getElementById("profileModal")) return;

  const overlay = document.createElement("div");
  overlay.id        = "profileModal";
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal profile-modal" role="dialog" aria-modal="true" aria-labelledby="profileModalTitle">

      <div class="modal-header">
        <h3 class="modal-title" id="profileModalTitle">Mi Perfil</h3>
        <button class="modal-close" id="profileClose" aria-label="Cerrar">
          <i data-lucide="x"></i>
        </button>
      </div>

      <!-- Vista previa del avatar actual -->
      <div class="profile-preview">
        <div class="profile-avatar-wrap">
          <div class="profile-avatar" id="profileAvatarPreview">
            <span class="profile-avatar-initials" id="profileAvatarInitials"></span>
            <img id="profileAvatarImg" src="" alt="Avatar" hidden>
          </div>
          <div class="profile-avatar-badge">
            <i data-lucide="camera"></i>
          </div>
        </div>
        <div class="profile-preview-info">
          <p class="profile-preview-name" id="profilePreviewName"></p>
          <p class="profile-preview-sub" id="profilePreviewEmail">Toca una imagen del catálogo para seleccionarla</p>
        </div>
      </div>

      <!-- Acceso rápido Admin (solo visible si isAdmin === true) -->
      <a href="admin.html" class="profile-admin-link" id="profileAdminLink" hidden>
        <i data-lucide="shield"></i>
        <span>Abrir Panel de Administrador General</span>
        <i data-lucide="arrow-right"></i>
      </a>

      <!-- Perfil Mixto: Arrendador / Arrendatario -->
      <div class="mixed-view-section">
        <p class="catalog-title">
          <i data-lucide="repeat"></i>
          Modo de perfil mixto
        </p>
        <div class="mixed-view-toggle">
          <button type="button" class="mixed-view-btn" id="btnModeArrendador" data-view="arrendador">
            <i data-lucide="building-2"></i>
            <span>Arrendador</span>
          </button>
          <button type="button" class="mixed-view-btn" id="btnModeArrendatario" data-view="arrendatario">
            <i data-lucide="search"></i>
            <span>Arrendatario</span>
          </button>
        </div>
      </div>

      <!-- Nombre -->
      <div class="form-group">
        <label for="profileName">Nombre completo</label>
        <input
          type="text"
          id="profileName"
          placeholder="Tu nombre completo"
          autocomplete="name"
          maxlength="60"
        >
        <span class="error-message" id="profileNameError"></span>
      </div>

      <!-- Teléfono de contacto -->
      <div class="form-group">
        <label for="profilePhone">Teléfono de contacto</label>
        <input
          type="tel"
          id="profilePhone"
          placeholder="+52 747 000 0000"
          autocomplete="tel"
          maxlength="20"
        >
      </div>

      <!-- Catálogo de avatares -->
      <div class="catalog-section">
        <p class="catalog-title">
          <i data-lucide="image"></i>
          Elige tu avatar
        </p>
        <div class="catalog-grid" id="avatarCatalogGrid"></div>
      </div>

      <!-- Acciones -->
      <div class="modal-actions">
        <button type="button" class="btn-secondary" id="profileCancel">Cancelar</button>
        <button type="button" class="btn-submit" id="profileSave">
          <i data-lucide="check"></i>
          Guardar Cambios
        </button>
      </div>

    </div>
  `;

  document.body.appendChild(overlay);

  // Eventos
  overlay.addEventListener("click", e => { if (e.target === overlay) closeProfileModal(); });
  document.getElementById("profileClose").addEventListener("click",  closeProfileModal);
  document.getElementById("profileCancel").addEventListener("click", closeProfileModal);
  document.getElementById("profileSave").addEventListener("click",   saveProfile);
  document.getElementById("profileName").addEventListener("input",   onNameInput);

  document.getElementById("btnModeArrendador").addEventListener("click", () => selectViewMode("arrendador"));
  document.getElementById("btnModeArrendatario").addEventListener("click", () => selectViewMode("arrendatario"));

  lucide.createIcons();
}

// ── Poblar con datos del usuario actual ───────────────────────
function populateModal() {
  const nameInput    = document.getElementById("profileName");
  const phoneInput   = document.getElementById("profilePhone");
  const previewName  = document.getElementById("profilePreviewName");
  const previewEmail = document.getElementById("profilePreviewEmail");
  const initials     = document.getElementById("profileAvatarInitials");
  const nameError    = document.getElementById("profileNameError");
  const adminLink    = document.getElementById("profileAdminLink");

  const name  = currentUser?.name || currentUser?.displayName || "";
  const email = currentUser?.email || auth.currentUser?.email || "";

  nameInput.value          = name;
  phoneInput.value         = currentUser?.phone || "";
  previewName.textContent  = name || "Tu nombre";
  previewEmail.textContent = email || "Toca una imagen del catálogo para seleccionarla";
  initials.textContent     = getInitials(name);
  nameError.textContent    = "";

  // Mostrar enlace a Panel Admin solo si es admin
  adminLink.hidden = currentUser?.isAdmin !== true;

  // Vista mixta activa
  highlightViewMode();

  // Avatar actual y catálogo
  updateAvatarPreview(currentUser?.avatar || null);
  buildCatalog();
  selectedAvatar = currentUser?.avatar || null;
  highlightSelected();
}

function selectViewMode(view) {
  selectedView = view;
  highlightViewMode();
}

function highlightViewMode() {
  document.getElementById("btnModeArrendador")?.classList.toggle("active", selectedView === "arrendador");
  document.getElementById("btnModeArrendatario")?.classList.toggle("active", selectedView === "arrendatario");
}

// ── Catálogo de imágenes ──────────────────────────────────────
function buildCatalog() {
  const grid = document.getElementById("avatarCatalogGrid");
  grid.innerHTML = "";

  const noneItem = document.createElement("button");
  noneItem.type      = "button";
  noneItem.className = "catalog-item catalog-item-none";
  noneItem.dataset.value = "";
  noneItem.title     = "Sin avatar (usar iniciales)";
  noneItem.innerHTML = `
    <div class="catalog-initials-preview" id="catalogInitialsPreview">
      ${getInitials(currentUser?.name || "?")}
    </div>
    <span class="catalog-item-label">Iniciales</span>
  `;
  noneItem.addEventListener("click", () => selectAvatar(""));
  grid.appendChild(noneItem);

  AVATAR_CATALOG.forEach(filename => {
    const item = document.createElement("button");
    item.type          = "button";
    item.className     = "catalog-item";
    item.dataset.value = filename;
    item.title         = filename;

    const img = document.createElement("img");
    img.src       = AVATAR_BASE_PATH + filename;
    img.alt       = filename;
    img.className = "catalog-img";

    img.onerror = () => {
      item.innerHTML = `
        <div class="catalog-broken">
          <i data-lucide="image-off"></i>
        </div>
        <span class="catalog-item-label">${filename}</span>
      `;
      lucide.createIcons();
    };

    const label = document.createElement("span");
    label.className   = "catalog-item-label";
    label.textContent = filename.replace(/\.[^.]+$/, "");

    item.appendChild(img);
    item.appendChild(label);
    item.addEventListener("click", () => selectAvatar(filename));
    grid.appendChild(item);
  });
}

function selectAvatar(filename) {
  selectedAvatar = filename;
  highlightSelected();
  updateAvatarPreview(filename);
}

function highlightSelected() {
  document.querySelectorAll(".catalog-item").forEach(item => {
    item.classList.toggle("catalog-item-selected", item.dataset.value === (selectedAvatar ?? ""));
  });
}

function updateAvatarPreview(filename) {
  const img      = document.getElementById("profileAvatarImg");
  const initials = document.getElementById("profileAvatarInitials");

  if (filename) {
    img.src         = AVATAR_BASE_PATH + filename;
    img.hidden      = false;
    initials.hidden = true;
    img.onerror     = () => { img.hidden = true; initials.hidden = false; };
  } else {
    img.hidden      = true;
    initials.hidden = false;
  }
}

function onNameInput() {
  const val = document.getElementById("profileName").value;
  document.getElementById("profilePreviewName").textContent    = val || "Tu nombre";
  document.getElementById("profileAvatarInitials").textContent = getInitials(val);
  document.getElementById("profileNameError").textContent      = "";

  const preview = document.getElementById("catalogInitialsPreview");
  if (preview) preview.textContent = getInitials(val) || "?";
}

// ── Guardar ───────────────────────────────────────────────────
async function saveProfile() {
  const nameInput  = document.getElementById("profileName");
  const phoneInput = document.getElementById("profilePhone");
  const saveBtn    = document.getElementById("profileSave");
  const nameError  = document.getElementById("profileNameError");

  const name  = nameInput.value.trim();
  const phone = phoneInput.value.trim();
  const previousView = currentUser?.activeView || "arrendador";

  if (!name) {
    nameError.textContent = "El nombre no puede estar vacío.";
    nameInput.focus();
    return;
  }

  saveBtn.disabled = true;
  saveBtn.innerHTML = `<i data-lucide="loader-2" class="spin"></i> Guardando…`;
  lucide.createIcons();

  try {
    const firebaseUser = auth.currentUser;
    const idToken = await firebaseUser.getIdToken();

    // 1. Actualizar displayName en Firebase Auth
    await updateProfile(firebaseUser, { displayName: name });

    // 2. Guardar en Firestore (nombre, teléfono, avatar y vista mixta)
    await setDoc(doc(db, "users", firebaseUser.uid), {
      name,
      phone,
      avatar:     selectedAvatar || null,
      activeView: selectedView,
      roles:      ["arrendador", "arrendatario"],
      updatedAt:  serverTimestamp(),
    }, { merge: true });

    // 3. Sincronizar vista mixta con Spring Boot
    fetch(`${USERS_API_URL}/${firebaseUser.uid}/view`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ activeView: selectedView }),
    }).catch(() => {});

    localStorage.setItem("floast_active_view", selectedView);

    const updatedUser = {
      ...currentUser,
      name,
      displayName: name,
      phone,
      avatar: selectedAvatar || null,
      activeView: selectedView,
    };

    sessionStorage.setItem("floast_user", JSON.stringify(updatedUser));
    currentUser = updatedUser;

    if (onProfileUpdated) onProfileUpdated(updatedUser);
    closeProfileModal();

    // Si cambió de modo, redirigir a la vista correspondiente
    if (selectedView !== previousView) {
      window.location.href = selectedView === "arrendatario" ? "explore.html" : "dashboard.html";
    }

  } catch (err) {
    console.error("Error guardando perfil:", err);
    nameError.textContent = "Ocurrió un error. Intenta de nuevo.";
  } finally {
    saveBtn.disabled = false;
    saveBtn.innerHTML = `<i data-lucide="check"></i> Guardar Cambios`;
    lucide.createIcons();
  }
}

function closeProfileModal() {
  const modal = document.getElementById("profileModal");
  if (modal) modal.hidden = true;
  document.body.style.overflow = "";
}

function getInitials(name) {
  return (name || "").split(" ").filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
}