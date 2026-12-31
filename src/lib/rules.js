// De las funciones de la semana (hora, aforo, oros, CX) a los turnos que hacen falta.
import { DAYS, fromMinutes, isoForDay, shiftHours, toMinutes, uid } from "./time.js";

export const DEFAULT_TIMING = {
  doors: 60,          // apertura de puertas, minutos antes de la función
  bar: 90,            // montaje de barras, minutos antes de la apertura de puertas
  barDelivery: 120,   // lo mismo cuando llega pedido
  oro: 120,           // Butaca Oro, minutos antes de la función
};

// Un extremo de turno: { from, min } con from = F1 (1ª función), F2 (última), barra, oro; o { at: "12:00" }.
const F1 = (min) => ({ from: "F1", min });
const F2 = (min) => ({ from: "F2", min });
const BAR = { from: "barra", min: 0 };
const ORO = { from: "oro", min: 0 };
const AT = (at) => ({ at });

export const ANCHORS = [
  { value: "F1", label: "1ª función" },
  { value: "F2", label: "Última función" },
  { value: "barra", label: "Montaje de barras" },
  { value: "oro", label: "Entrada de Oro" },
  { value: "fija", label: "Hora fija" },
];

let n = 0;
// shows: 1 = días de una función, 2 = días dobles, 0 = cualquiera
const R = (position, shows, start, end, extra = {}) => ({ id: `r${++n}`, position, shows, start, end, start2: null, end2: null, count: 1, notes: "", days: [], minAforo: 0, minOros: 0, when: "", ...extra });
const split = (min2) => ({ start2: F2(-105), end2: F2(min2) });

const NOTE_CLUB = "Cerrar puertas de sala Anfi en el intermedio - Hace ropero al final de función.";
const NOTE_ANFI = 'Hace "drinktruck" en el descanso (bajar antes del descanso para prepararse el carrito). - Cerrar puertas de sala Club al final de función (y una vez se quede vacío anfi bajar a club)';

export const DEFAULT_RULES = [
  R("Puerta", 1, F1(-60), F1(15), { count: 2 }),
  R("Puerta", 2, F1(-60), F1(45), { count: 2, ...split(15) }),
  R("Platea Par", 1, F1(-60), F1(15)),
  R("Platea Par", 2, F1(-60), F1(45), split(15)),
  R("Platea Impar", 1, F1(-60), F1(135), { notes: "Hace merchandising en el descanso." }),
  R("Platea Impar", 2, F1(-60), F2(180), { notes: "Hace merchandising en el descanso y final de función." }),
  R("Club", 0, F1(-60), F2(180), { notes: NOTE_CLUB }),
  R("Anfiteatro", 0, F1(-60), F2(180), { notes: NOTE_ANFI }),
  R("Ropero", 1, F1(-60), F1(15)),
  R("Ropero", 2, F1(-60), F1(45), split(15)),
  R("Butaca Oro", 0, ORO, F2(180), { minOros: 1, notes: "Hace carrito merchan al final de función" }),
  R("Butaca Oro", 0, ORO, F2(120), { minOros: 15 }),
  R("Merchan", 0, F1(-105), F1(15), { when: "pedido", notes: "Meter pedido" }),
  R("Merchan", 0, F1(-60), F2(180), { when: "merchan" }),
  R("Merchan", 2, F2(-60), F2(180), { when: "merchan2" }),
  R("Barra Schweppes", 0, F1(-60), F2(120)),
  R("Barra Platea 1", 0, BAR, F2(120)),
  R("Chiringuito", 0, BAR, F2(150)),
  R("Apoyo Chiringuito", 1, F1(-60), F1(30)),
  R("Apoyo Chiringuito", 2, F1(-60), F1(45), { ...split(30), days: ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] }),
  R("Apoyo Chiringuito", 2, F1(-60), F1(45), { ...split(15), days: ["Domingo"] }),
  R("Barra Club", 0, BAR, F2(120)),
  R("Barra Anfi", 0, F1(-60), F2(120), { minAforo: 251, when: "sin-pedido" }),
  R("Barra Anfi", 0, BAR, F2(120), { minAforo: 251, when: "pedido" }),
  R("Club Xperience", 0, null, null, { when: "cx" }),
  R("Apoyo general", 1, F1(-60), F1(60)),
  R("Apoyo general", 2, F1(-60), F2(90)),
  R("Taquilla", 0, AT("12:00"), AT("20:30"), { days: ["Miércoles", "Jueves"] }),
  R("Taquilla", 0, F1(-120), F1(0), { days: ["Miércoles", "Jueves"] }),
  R("Taquilla", 0, F2(-60), F2(60), { days: ["Viernes", "Sábado"] }),
  R("Taquilla", 0, AT("12:00"), AT("20:00"), { days: ["Domingo"] }),
  R("Taquilla", 0, F2(-75), F2(0), { days: ["Domingo"] }),
  R("Jefatura de Sala", 0, null, null),
];

export const newRule = (position) => ({ ...R(position, 0, F1(-60), F2(120)), id: uid() });

export const WHEN_LABELS = {
  "": "Siempre",
  pedido: "Solo si llega pedido",
  "sin-pedido": "Solo si no llega pedido",
  merchan: "Solo si cubrimos merchan",
  merchan2: "Solo si cubrimos merchan en la 2ª función",
  cx: "Solo si hay Club Xperience",
};

// merchan: false (lo cubre el externo o el cliente), true (nosotros) o "F2" (nosotros, solo la 2ª función).
// El pedido llega los miércoles salvo que se diga otra cosa.
export const optionsFor = (dayOptions, iso, day) => ({ pedido: day === "Miércoles", merchan: false, ...dayOptions?.[iso] });

const maxOr = (list) => {
  const known = list.filter((x) => typeof x === "number");
  return known.length ? Math.max(...known) : null;
};

function anchors(shows, opts, timing) {
  const t = { ...DEFAULT_TIMING, ...timing };
  const f1 = toMinutes(shows[0].time), f2 = toMinutes(shows.at(-1).time);
  // Si la primera función no tiene oros, Butaca Oro entra para la primera que sí los tenga.
  const withOro = shows.find((s) => s.oros !== 0) || shows[0];
  return { F1: f1, F2: f2, barra: f1 - t.doors - (opts.pedido ? t.barDelivery : t.bar), oro: toMinutes(withOro.time) - t.oro, doors: shows.map((s) => toMinutes(s.time) - t.doors) };
}

export function keyTimes(shows, opts, timing) {
  if (!shows?.length) return null;
  const a = anchors(shows, opts, timing);
  return { puertas: a.doors.map(fromMinutes), barras: fromMinutes(a.barra), oro: shows.some((s) => s.oros !== 0) ? fromMinutes(a.oro) : null };
}

const resolve = (p, a) => (!p ? "" : p.at ? p.at : fromMinutes(a[p.from] + (p.min || 0)));
const ord = (i) => `${i + 1}ª función`;

function countNote(shows, key, unit) {
  if (!shows.some((s) => typeof s[key] === "number")) return "";
  if (shows.length === 1) return `${shows[0][key]} ${unit}`;
  return shows.map((s, i) => (typeof s[key] === "number" ? `${ord(i)} ${s[key]} ${unit}` : null)).filter(Boolean).join(" / ");
}

export function needsForDay(day, shows, opts, rules, timing) {
  const sorted = [...shows].sort((x, y) => toMinutes(x.time) - toMinutes(y.time));
  const a = anchors(sorted, opts, timing);
  const aforo = maxOr(sorted.map((s) => s.aforo));
  const oros = maxOr(sorted.map((s) => s.oros));
  const withCx = sorted.map((s, i) => ({ ...s, i })).filter((s) => s.cx > 0);
  const out = [];
  rules.forEach((r) => {
    if (r.shows && r.shows !== Math.min(sorted.length, 2)) return;
    if (r.days?.length && !r.days.includes(day)) return;
    if (r.minAforo && aforo !== null && aforo < r.minAforo) return;
    if (r.minOros && (oros === null ? r.minOros > 1 : oros < r.minOros)) return;
    if (r.when === "pedido" && !opts.pedido) return;
    if (r.when === "sin-pedido" && opts.pedido) return;
    if (r.when === "merchan" && opts.merchan !== true) return;
    if (r.when === "merchan2" && opts.merchan !== "F2") return;
    const need = { id: uid(), day, position: r.position, startTime: resolve(r.start, a), endTime: resolve(r.end, a), startTime2: "", endTime2: "", count: r.count || 1, notes: r.notes || "", manual: false };
    if (r.start2 && r.end2) Object.assign(need, { startTime2: resolve(r.start2, a), endTime2: resolve(r.end2, a) });
    if (r.when === "cx") {
      if (!withCx.length) return;
      const seg = (s) => [fromMinutes(toMinutes(s.time) - 60), fromMinutes(toMinutes(s.time) + (s.i < sorted.length - 1 ? 90 : 105))];
      [need.startTime, need.endTime] = seg(withCx[0]);
      if (withCx.length > 1) [need.startTime2, need.endTime2] = seg(withCx.at(-1));
      need.notes = [sorted.length === 1 ? `${withCx[0].cx} CX` : withCx.map((s) => `${ord(s.i)} ${s.cx} CX`).join(" / "), r.notes].filter(Boolean).join(" - ");
    } else if (r.minOros) {
      need.notes = [countNote(sorted, "oros", "BO"), r.notes].filter(Boolean).join(" - ");
    }
    need.hoursPerShift = shiftHours(need);
    out.push(need);
  });
  return out;
}

// Puestos que alguien externo cubre siempre los mismos días: salen con su nombre y sin horario.
function regularNeeds(data, day, opts, rules) {
  return data.staff.flatMap((s) => (s.regular || []).filter((r) => r.days.includes(day))
    .filter((r) => !(opts.merchan === true && rules.some((x) => x.when === "merchan" && x.position === r.position)))
    .map((r) => ({ id: uid(), day, position: r.position, startTime: "", endTime: "", startTime2: "", endTime2: "", hoursPerShift: 0, count: 1, notes: "", manual: false, forId: s.id })));
}

// Crea los turnos de la semana. Los añadidos a mano (manual) se conservan.
export function buildWeekNeeds(data) {
  const warnings = [];
  let needs = data.needs.filter((x) => x.manual);
  const rules = data.shiftRules.filter((r) => data.positions.includes(r.position));
  const skipped = [...new Set(data.shiftRules.filter((r) => !data.positions.includes(r.position)).map((r) => r.position))];
  if (skipped.length) warnings.push(`Hay reglas de puestos que no existen en tu lista: ${skipped.join(", ")}.`);
  let days = 0;
  DAYS.forEach((day) => {
    const iso = isoForDay(data.weekStartDate, day);
    const shows = iso ? data.shows[iso] || [] : [];
    if (!shows.length) return;
    days++;
    if (shows.some((s) => typeof s.aforo !== "number")) warnings.push(`${day}: falta el aforo de alguna función.`);
    if (shows.some((s) => typeof s.oros !== "number")) warnings.push(`${day}: faltan los oros de alguna función.`);
    const opts = optionsFor(data.dayOptions, iso, day);
    needs = needs.concat(needsForDay(day, shows, opts, rules, data.timing), regularNeeds(data, day, opts, rules));
  });
  return { needs, warnings, days };
}
