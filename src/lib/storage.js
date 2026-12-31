// Dentro de Claude usa window.storage; en el resto, localStorage del navegador.
import { normalizeData } from "./data.js";

const native = typeof window !== "undefined" && typeof window.storage?.get === "function" ? window.storage : null;
const KEY = "ctb-data-v3";
const LEGACY = {
  staff: "ctb-staff", positions: "ctb-positions", groups: "ctb-groups", positionGroupMap: "ctb-position-group-map",
  positionNotes: "ctb-position-notes", positionColors: "ctb-position-colors", weekStartDate: "ctb-week-start-date",
  needs: "ctb-needs", schedule: "ctb-schedule", coordSettings: "ctb-coord-settings", positionHistory: "ctb-position-history",
};

async function read(key) {
  try {
    const raw = native ? (await native.get(key))?.value : localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch { return undefined; }
}

export async function loadData() {
  const current = await read(KEY);
  if (current) return normalizeData(current);
  // Primera vez con esta versión: recoge lo guardado por la anterior, que se deja intacto como copia.
  const old = {};
  for (const [field, key] of Object.entries(LEGACY)) old[field] = await read(key);
  return Array.isArray(old.staff) ? normalizeData(old) : null;
}

export async function saveData(data) {
  const raw = JSON.stringify(data);
  if (native) await native.set(KEY, raw); else localStorage.setItem(KEY, raw);
}
