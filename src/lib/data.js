// Modelo de datos: valores iniciales, migración de configuraciones antiguas y cambio de semana.
import { DEFAULT_COORD, buildSchedule, historyFromAssignments } from "./engine.js";
import { DEFAULT_SALA, logWeek, trimLog } from "./stats.js";
import { DEFAULT_RULES, DEFAULT_TIMING } from "./rules.js";
import { DAYS, ISO_RE, isValidIso, mondayOf } from "./time.js";

export const DATA_VERSION = 3;
const DEFAULT_POSITIONS = ["Puerta", "Platea Par", "Platea Impar", "Club", "Anfiteatro", "Ropero", "Butaca Oro", "Merchan", "Barra Schweppes", "Barra Platea 1", "Chiringuito", "Apoyo Chiringuito", "Barra Club", "Barra Anfi", "Club Xperience", "Apoyo general", "Taquilla", "Coordinación", "Jefatura de Sala"];

export const emptyData = () => ({
  version: DATA_VERSION,
  staff: [], positions: DEFAULT_POSITIONS, groups: [], positionGroupMap: {}, positionNotes: {}, positionColors: {},
  weekStartDate: "", needs: [], schedule: null, avoid: [],
  coordSettings: { ...DEFAULT_COORD }, positionHistory: {},
  shows: {}, dayOptions: {}, timing: { ...DEFAULT_TIMING }, shiftRules: DEFAULT_RULES,
  weeks: {}, log: {}, salaPositions: DEFAULT_SALA, viewMode: "matrix",
});

export const normalizeStaff = (s) => ({
  color: null, hoursTarget: 20, hoursMax: 26, ...s,
  external: !!s.external, regular: s.regular || [],
  groups: s.groups || [], strengths: s.strengths || [],
  vacationDays: s.vacationDays || (s.vacation ? [...DAYS] : []), extraDays: s.extraDays || [], coordDays: s.coordDays || [],
});

// Suplentes por defecto: en los grupos de una barra concreta cubre el grupo general de bares.
function withFallback(groups) {
  const bars = groups.find((g) => /^(bares|barras)$/i.test(g.label.trim()));
  return groups.map((g) => (g.fallback ? g : { ...g, fallback: bars && g !== bars && /^barra\b/i.test(g.label.trim()) ? bars.id : "none" }));
}

export const engineCtx = (d) => ({
  staff: d.staff, needs: d.needs, positionGroupMap: d.positionGroupMap, groups: d.groups, coordSettings: d.coordSettings, avoid: d.avoid,
});

const obj = (v, fallback) => (v && typeof v === "object" && !Array.isArray(v) ? v : fallback);
const arr = (v, fallback) => (Array.isArray(v) ? v : fallback);

export function normalizeData(raw) {
  if (!obj(raw, null) || !Array.isArray(raw.staff)) throw new Error("El archivo no es una configuración del cuadrante.");
  const e = emptyData();
  const d = {
    version: DATA_VERSION,
    staff: raw.staff.map(normalizeStaff),
    positions: arr(raw.positions, e.positions),
    groups: withFallback(arr(raw.groups, [])),
    positionGroupMap: obj(raw.positionGroupMap, {}),
    positionNotes: obj(raw.positionNotes, {}),
    positionColors: obj(raw.positionColors, {}),
    weekStartDate: isValidIso(raw.weekStartDate) ? mondayOf(raw.weekStartDate) : "",
    needs: arr(raw.needs, []),
    schedule: null,
    avoid: arr(raw.avoid, []),
    coordSettings: { ...DEFAULT_COORD, ...obj(raw.coordSettings, {}) },
    positionHistory: obj(raw.positionHistory, {}),
    shows: obj(raw.shows, {}),
    dayOptions: obj(raw.dayOptions, {}),
    timing: { ...DEFAULT_TIMING, ...obj(raw.timing, {}) },
    shiftRules: arr(raw.shiftRules, e.shiftRules),
    weeks: obj(raw.weeks, {}),
    log: obj(raw.log, {}),
    salaPositions: arr(raw.salaPositions, e.salaPositions),
    viewMode: raw.viewMode === "cards" ? "cards" : "matrix",
  };
  if (obj(raw.schedule?.assignmentsByDay, null)) d.schedule = buildSchedule(raw.schedule.assignmentsByDay, engineCtx(d));
  if (d.schedule && d.weekStartDate) d.log = { ...d.log, [d.weekStartDate]: logWeek(d.schedule.assignmentsByDay, d.staff) };
  return d;
}

// Tras cada cambio: recalcula lo derivado del cuadrante y apunta la rotación en su semana.
export function settle(prev, next) {
  if (!next.schedule) {
    if (!prev.schedule || prev.weekStartDate !== next.weekStartDate) return next;
    // Semana vaciada: tampoco cuenta en el historial.
    const { [next.weekStartDate]: _l, ...log } = next.log;
    const { [next.weekStartDate]: _h, ...positionHistory } = next.positionHistory;
    return { ...next, log, positionHistory };
  }
  const same = ["schedule", "staff", "positionGroupMap", "groups", "coordSettings", "avoid", "weekStartDate"].every((k) => prev[k] === next[k]);
  if (same) return next;
  const schedule = buildSchedule(next.schedule.assignmentsByDay, engineCtx(next));
  const out = { ...next, schedule };
  if (next.weekStartDate) {
    const h = { ...next.positionHistory, [next.weekStartDate]: historyFromAssignments(schedule.assignmentsByDay) };
    Object.keys(h).filter((k) => ISO_RE.test(k)).sort().slice(0, -60).forEach((k) => { delete h[k]; });
    out.positionHistory = h;
    out.log = trimLog({ ...next.log, [next.weekStartDate]: logWeek(schedule.assignmentsByDay, next.staff) });
  }
  return out;
}

const MAX_WEEKS = 26;
// Guarda la semana actual y abre otra. Una semana nueva hereda los turnos, sin vacaciones ni extras.
export function changeWeek(d, date) {
  if (!isValidIso(date)) return d;
  const monday = mondayOf(date);
  if (monday === d.weekStartDate) return d;
  if (!d.weekStartDate) return { ...d, weekStartDate: monday };
  const flags = Object.fromEntries(d.staff.map((s) => [s.id, { vacationDays: s.vacationDays, extraDays: s.extraDays, coordDays: s.coordDays }]));
  const weeks = { ...d.weeks, [d.weekStartDate]: { needs: d.needs, schedule: d.schedule && { assignmentsByDay: d.schedule.assignmentsByDay }, avoid: d.avoid, flags } };
  const saved = weeks[monday];
  delete weeks[monday];
  Object.keys(weeks).sort().slice(0, -MAX_WEEKS).forEach((k) => { delete weeks[k]; });
  const none = { vacationDays: [], extraDays: [] };
  const next = {
    ...d, weeks, weekStartDate: monday,
    needs: saved ? saved.needs : d.needs.map((x) => ({ ...x, manual: false })),
    avoid: saved?.avoid || [],
    staff: d.staff.map((s) => ({ ...s, ...(saved ? saved.flags?.[s.id] || none : none) })),
    schedule: null,
  };
  if (saved?.schedule) next.schedule = buildSchedule(saved.schedule.assignmentsByDay, engineCtx(next));
  return next;
}
