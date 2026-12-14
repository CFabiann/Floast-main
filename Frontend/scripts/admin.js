import { auth } from "./firebase.js";

const ADMIN_API_URL = "https://floast-api.onrender.com/api/admin";

const adminAlert = document.getElementById("adminAlert");
const adminEmailLabel = document.getElementById("adminEmailLabel");
const usersTableBody = document.getElementById("usersTableBody");
const propertiesTableBody = document.getElementById("propertiesTableBody");

let currentUser = null;

function showAlert(msg, type = "success") {
  adminAlert.textContent = msg;
  adminAlert.className = `admin-alert ${type}`;
  adminAlert.hidden = false;
  if (type === "success") {
    setTimeout(() => { adminAlert.hidden = true; }, 3500);
  }
}

async function authHeaders() {
  const token = await currentUser.getIdToken();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

async function loadStats() {
  const res = await fetch(`${ADMIN_API_URL}/stats`, { headers: await authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "Acceso denegado.");

  document.getElementById("statUsers").textContent = data.totalUsers ?? 0;
  document.getElementById("statSparkle").textContent = data.sparkleUsers ?? 0;
  document.getElementById("statProperties").textContent = data.totalProperties ?? 0;
  document.getElementById("statPayments").textContent = data.approvedPayments ?? 0;
  document.getElementById("statRevenue").textContent = `$${Number(data.totalRevenue || 0).toFixed(2)} MXN`;
}

async function loadUsers() {
  const res = await fetch(`${ADMIN_API_URL}/users`, { headers: await authHeaders() });
  const users = await res.json();
  if (!res.ok) throw new Error(users.message || "Error al cargar usuarios.");

  usersTableBody.innerHTML = users.map(u => `
    <tr>
      <td>${u.name || "Sin nombre"}</td>
      <td>${u.email || "—"}</td>
      <td>${u.phone || "—"}</td>
      <td><span class="badge ${u.plan === "sparkle" ? "badge-sparkle" : "badge-spark"}">${(u.plan || "spark").toUpperCase()}</span></td>
      <td>${u.isAdmin ? '<span class="badge badge-admin">ADMIN</span>' : "Usuario"}</td>
      <td>
        <button class="btn-mini" data-action="toggle-plan" data-id="${u.id}" data-plan="${u.plan || "spark"}">
          Cambiar a ${u.plan === "sparkle" ? "Spark" : "Sparkle"}
        </button>
        <button class="btn-mini" data-action="toggle-admin" data-id="${u.id}" data-admin="${u.isAdmin}">
          ${u.isAdmin ? "Quitar Admin" : "Hacer Admin"}
        </button>
      </td>
    </tr>
  `).join("");
}

async function loadProperties() {
  const res = await fetch(`${ADMIN_API_URL}/properties`, { headers: await authHeaders() });
  const props = await res.json();
  if (!res.ok) throw new Error(props.message || "Error al cargar propiedades.");

  propertiesTableBody.innerHTML = props.map(p => {
    const isOff = (p.status || "").toLowerCase() === "deshabilitada";
    return `
      <tr>
        <td>${p.name || "Sin nombre"}</td>
        <td>${p.type || "—"}</td>
        <td>${p.location || "—"}</td>
        <td>${p.price != null ? `$${p.price}` : "—"}</td>
        <td><span class="badge ${isOff ? "badge-off" : "badge-active"}">${p.status || "Disponible"}</span></td>
        <td>
          <button class="btn-mini" data-action="toggle-prop" data-id="${p.id}" data-off="${isOff}">
            ${isOff ? "Habilitar" : "Deshabilitar"}
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

usersTableBody.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const { action, id } = btn.dataset;

  try {
    const body = action === "toggle-plan"
      ? { plan: btn.dataset.plan === "sparkle" ? "spark" : "sparkle" }
      : { isAdmin: btn.dataset.admin !== "true" };

    const res = await fetch(`${ADMIN_API_URL}/users/${id}`, {
      method: "PATCH",
      headers: await authHeaders(),
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "No se pudo actualizar.");

    showAlert("Usuario actualizado correctamente.");
    await Promise.all([loadStats(), loadUsers()]);
  } catch (err) {
    showAlert(err.message, "error");
  }
});

propertiesTableBody.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action='toggle-prop']");
  if (!btn) return;
  const { id, off } = btn.dataset;
  const newStatus = off === "true" ? "Disponible" : "Deshabilitada";

  try {
    const res = await fetch(`${ADMIN_API_URL}/properties/${id}/status`, {
      method: "PATCH",
      headers: await authHeaders(),
      body: JSON.stringify({ status: newStatus }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "No se pudo actualizar.");

    showAlert(`Propiedad marcada como ${newStatus}.`);
    await loadProperties();
  } catch (err) {
    showAlert(err.message, "error");
  }
});

async function initAdmin() {
  try {
    await Promise.all([loadStats(), loadUsers(), loadProperties()]);
  } catch (err) {
    showAlert(err.message, "error");
    usersTableBody.innerHTML = `<tr><td colspan="6">${err.message}</td></tr>`;
    propertiesTableBody.innerHTML = `<tr><td colspan="6">${err.message}</td></tr>`;
  }
}

auth.onAuthStateChanged((user) => {
  if (!user) {
    window.location.href = "login.html";
    return;
  }
  currentUser = user;
  adminEmailLabel.textContent = user.email;
  initAdmin();
});

if (window.lucide) {
  lucide.createIcons();
}