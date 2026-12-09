// ============================================================
//  FLOAST — userMenu.js
//  Menú de usuario compacto: avatar + nombre. Al pulsarlo se despliega
//  una tarjeta con nombre completo, correo, estado "Sesión activa",
//  acceso a "Mi Plan" y "Salir".
// ============================================================

import { logoutUser } from "./auth.js";

const ICON_CHEVRON =
  '<svg class="um-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const ICON_SPARKLES =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>';
const ICON_LOGOUT =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>';

function initialOf(name) {
  return (name || "?").trim().charAt(0).toUpperCase() || "?";
}

function buildAvatar(user, name, extraClass = "") {
  const el = document.createElement("span");
  el.className = `um-avatar ${extraClass}`.trim();
  el.textContent = initialOf(name);

  if (user.avatar) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = "../assets/resources/" + user.avatar;
    img.onerror = () => img.remove();
    el.appendChild(img);
  }
  return el;
}

export function renderUserMenu(root, user, options = {}) {
  if (!root) return;

  if (!user) {
    root.hidden = true;
    root.innerHTML = "";
    return;
  }

  const name = user.name || user.displayName || user.email || "Usuario";
  const email = user.email || "";
  const planName = (user.plan || "spark").toLowerCase() === "sparkle" ? "Sparkle Pro" : "Spark";
  const wasOpen = root.classList.contains("open");

  root.innerHTML = "";
  root.classList.add("user-menu");

  // ── Botón en la barra ──
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "um-trigger";
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");

  const avatar = buildAvatar(user, name);
  const statusDot = document.createElement("span");
  statusDot.className = "um-status-dot";
  statusDot.title = "Sesión activa";
  avatar.appendChild(statusDot);

  const label = document.createElement("span");
  label.className = "um-name";
  label.textContent = name;

  trigger.append(avatar, label);
  trigger.insertAdjacentHTML("beforeend", ICON_CHEVRON);

  // ── Tarjeta desplegable ──
  const dropdown = document.createElement("div");
  dropdown.className = "um-dropdown";
  dropdown.setAttribute("role", "menu");
  dropdown.hidden = true;

  const card = document.createElement("div");
  card.className = "um-card";
  const info = document.createElement("div");
  info.className = "um-info";
  const fullName = document.createElement("p");
  fullName.className = "um-fullname";
  fullName.textContent = name;
  info.appendChild(fullName);
  if (email) {
    const mail = document.createElement("p");
    mail.className = "um-email";
    mail.textContent = email;
    info.appendChild(mail);
  }
  card.append(buildAvatar(user, name, "um-avatar-lg"), info);

  const session = document.createElement("div");
  session.className = "um-session";
  session.innerHTML = '<span class="um-session-dot"></span>Sesión activa';

  const planLink = document.createElement("a");
  planLink.href = "plans.html";
  planLink.className = "um-item";
  planLink.style.textDecoration = "none";
  planLink.setAttribute("role", "menuitem");
  planLink.innerHTML = `${ICON_SPARKLES}<span>Mi Plan (${planName})</span>`;

  const logout = document.createElement("button");
  logout.type = "button";
  logout.className = "um-item";
  logout.setAttribute("role", "menuitem");
  logout.innerHTML = `<span>Salir</span>${ICON_LOGOUT}`;
  logout.addEventListener("click", async () => {
    logout.disabled = true;
    try {
      await logoutUser();
    } finally {
      sessionStorage.clear();
      window.location.href = options.redirectTo || "login.html";
    }
  });

  dropdown.append(card, session, planLink, logout);
  root.append(trigger, dropdown);
  root.hidden = false;

  const setOpen = (open) => {
    root.classList.toggle("open", open);
    dropdown.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
  };
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(!root.classList.contains("open"));
  });
  setOpen(wasOpen);
}

function closeAll(except) {
  document.querySelectorAll(".user-menu.open").forEach((menu) => {
    if (menu === except) return;
    menu.classList.remove("open");
    menu.querySelector(".um-dropdown")?.setAttribute("hidden", "");
    menu.querySelector(".um-trigger")?.setAttribute("aria-expanded", "false");
  });
}
document.addEventListener("click", (e) => closeAll(e.target.closest?.(".user-menu")));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeAll(null);
});
