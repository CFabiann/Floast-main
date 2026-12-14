// ============================================================
//  FLOAST — propertyService.js
//  Capa de datos para propiedades.
//  Mismo patrón: mock hoy, Firestore mañana.
//
//  MODELO:
//  type:         "vivienda" | "edificio"
//  rentMode:     "completo" | "individual"
//  buildingType: "normal" | "hibrido"  (solo edificios)
//  price:        número global (solo rentMode === "completo")
//  description:  descripción general
//  status:       "disponible" | "rentada" | "mantenimiento"
// ============================================================

// ── Descomentar cuando Firestore esté listo ──────────────────
// import { auth } from "./firebase.js";
// import { getFirestore, collection, doc, getDocs,
//          addDoc, updateDoc, deleteDoc, getDoc,
//          query, where, serverTimestamp }
//   from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";
// const db = getFirestore();
// ─────────────────────────────────────────────────────────────

// ── MOCK ─────────────────────────────────────────────────────
let MOCK_PROPERTIES = [
  // Vivienda rentada completa
  {
    id: "prop_1",
    name: "Casa las Torres",
    type: "vivienda",
    rentMode: "completo",
    buildingType: null,
    location: "Col. Centro",
    description:
      "Casa de un piso con 3 habitaciones, 2 baños, sala, comedor y cocina integral. Cuenta con patio trasero y estacionamiento para 1 auto.",
    habCount: 3,
    localCount: 0,
    price: 8500,
    status: "rentada",
    ownerId: "mock_user",
    createdAt: new Date("2024-01-15"),
  },
  // Vivienda rentada por habitaciones individuales
  {
    id: "prop_2",
    name: "Casa Madero",
    type: "vivienda",
    rentMode: "individual",
    buildingType: null,
    location: "Fco. I. Madero",
    description:
      "Casa amplia dividida en 4 habitaciones independientes con baño compartido, cocina y área de lavado de uso común.",
    habCount: 4,
    localCount: 0,
    price: null,
    status: "disponible",
    ownerId: "mock_user",
    createdAt: new Date("2024-03-08"),
  },
  // Edificio normal, renta individual por habitaciones
  {
    id: "prop_3",
    name: "Edificio Antonieta",
    type: "edificio",
    rentMode: "individual",
    buildingType: "normal",
    location: "Av. Juárez",
    description:
      "Edificio de 3 pisos con 12 habitaciones amuebladas, baño privado en cada una, área de lavandería común y acceso controlado.",
    habCount: 12,
    localCount: 0,
    price: null,
    status: "rentada",
    ownerId: "mock_user",
    createdAt: new Date("2024-06-21"),
  },
  // Edificio híbrido, renta individual (habitaciones + locales)
  {
    id: "prop_4",
    name: "Edificio Juárez Centro",
    type: "edificio",
    rentMode: "individual",
    buildingType: "hibrido",
    location: "Av. Juárez 45",
    description:
      "Edificio mixto de 4 pisos: planta baja con 4 locales comerciales, pisos 1-3 con 8 habitaciones. Ideal para emprendimientos y renta habitacional.",
    habCount: 8,
    localCount: 4,
    price: null,
    status: "disponible",
    ownerId: "mock_user",
    createdAt: new Date("2024-09-10"),
  },
  // Edificio rentado completo
  {
    id: "prop_5",
    name: "Edificio Norte",
    type: "edificio",
    rentMode: "completo",
    buildingType: "normal",
    location: "Col. Norte",
    description:
      "Edificio completo de 2 pisos con 6 habitaciones, ideal para empresas que requieren alojamiento para su personal.",
    habCount: 6,
    localCount: 0,
    price: 18000,
    status: "rentada",
    ownerId: "mock_user",
    createdAt: new Date("2024-11-01"),
  },
];

let mockIdCounter = 6;
// ─────────────────────────────────────────────────────────────

// Importamos la función para saber quién está logueado
import { getCurrentUser } from "./auth.js";

export async function getProperties() {
  const user = getCurrentUser();

  // DEBUG: Agrega esto para ver qué pasa en la consola del navegador
  console.log("Usuario actual detectado:", user);

  if (!user || !user.uid) {
    console.warn("No hay usuario o no tiene UID.");
    return [];
  }

  try {
    const url = `${API_URL}/user/${user.uid}`;
    console.log("Consultando URL:", url); // <--- DEBUG: Verifica que la URL esté bien

    const response = await fetch(url);

    if (!response.ok) {
      const errText = await response.text();
      console.error("Error del servidor:", errText);
      throw new Error("Error en servidor: " + errText);
    }

    const properties = await response.json();
    console.log("Propiedades recibidas:", properties); // <--- DEBUG
    return properties;
  } catch (error) {
    console.error("Error en getProperties:", error);
    return [];
  }
}

export async function getPropertyById(id) {
  try {
    // El backend oculta los datos del inquilino a quien no sea el dueño ni el propio inquilino
    const user = getCurrentUser();
    const query = user
      ? `?userId=${encodeURIComponent(user.uid)}&email=${encodeURIComponent(user.email || "")}`
      : "";
    const response = await fetch(`${API_URL}/${id}${query}`);

    if (!response.ok) {
      console.warn("Propiedad no encontrada en el servidor");
      return null;
    }

    const property = await response.json();
    return property;
  } catch (error) {
    console.error("Error obteniendo propiedad por ID:", error);
    return null;
  }
}

// URL de tu backend en Spring Boot
const API_URL = "https://floast-api.onrender.com/api/properties";

export async function addProperty(propertyData) {
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(propertyData),
    });

    if (!response.ok) {
      const errorMessage = await response.text();
      throw new Error(errorMessage); 
    }

    const savedProperty = await response.json();
    return savedProperty;
  } catch (error) {
    console.error("Error en el servicio de propiedades:", error);
    throw error;
  }
}

export async function updateProperty(id, data, userId) {
  try {
    const payload = { ...data };
    if (userId) payload.userId = userId;

    const response = await fetch(`${API_URL}/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(errText || "Error al actualizar la propiedad.");
    }

    return await response.json();
  } catch (error) {
    console.error("Error en updateProperty:", error);
    throw error;
  }
}

// Los inmuebles no se eliminan: solo se deshabilitan (y se pueden volver a habilitar)
async function changePropertyEnabled(id, userId, action) {
  const response = await fetch(
    `${API_URL}/${id}/${action}?userId=${encodeURIComponent(userId)}`,
    { method: "PUT" }
  );

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(errText || "No se pudo cambiar el estado de la propiedad.");
  }
  return await response.json();
}

export function disableProperty(id, userId) {
  return changePropertyEnabled(id, userId, "disable");
}

export function enableProperty(id, userId) {
  return changePropertyEnabled(id, userId, "enable");
}

// Añadimos page (por defecto 0 o 1, según configure Spring Boot) y size (ej. 12 tarjetas)
export async function getPublicProperties(filters = {}, page = 1, size = 12) {
  try {
    const url = new URL(`${API_URL}/public`);

    // Paginación
    url.searchParams.append("page", page);
    url.searchParams.append("size", size);

    if (filters.lat && filters.lng) {
      url.searchParams.append("lat", filters.lat);
      url.searchParams.append("lng", filters.lng);
    }
    if (filters.petsAllowed) url.searchParams.append("petsAllowed", "true");
    if (filters.childrenAllowed)
      url.searchParams.append("childrenAllowed", "true");
    if (filters.type) url.searchParams.append("type", filters.type);
    if (filters.rentMode) url.searchParams.append("rentMode", filters.rentMode);
    if (filters.buildingType) url.searchParams.append("buildingType", filters.buildingType);

    if (filters.amenities && filters.amenities.length > 0) {
      url.searchParams.append("amenities", filters.amenities.join(","));
    }

    const response = await fetch(url);
    if (!response.ok) throw new Error("Error fetching public properties");

    return await response.json();
  } catch (error) {
    console.error("Error:", error);
    return null;
  }
}

function _delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
