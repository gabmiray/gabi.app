export const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
export const DAY_ABBR = { Lunes: "L", Martes: "M", Miércoles: "X", Jueves: "J", Viernes: "V", Sábado: "S", Domingo: "D" };
export const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const uid = () => Math.random().toString(36).slice(2, 10);

export function toMinutes(t) {
  if (!t) return 0;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function fromMinutes(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// Un turno que acaba antes de la hora a la que empieza termina al día siguiente.
export function computeHours(start, end) {
  if (!start || !end) return 0;
  const s = toMinutes(start);
  let e = toMinutes(end);
  if (e <= s) e += 1440;
  return Math.round(((e - s) / 60) * 100) / 100;
}

export function shiftHours(s) {
  return computeHours(s.startTime, s.endTime) + (s.startTime2 && s.endTime2 ? computeHours(s.startTime2, s.endTime2) : 0);
}

// Las fechas se manejan en UTC para que el cambio de hora no mueva los días.
const parseIso = (iso) => new Date(`${iso}T00:00:00Z`);
const toIso = (d) => d.toISOString().slice(0, 10);

export function isValidIso(iso) {
  return ISO_RE.test(iso || "") && !Number.isNaN(parseIso(iso).getTime()) && toIso(parseIso(iso)) === iso;
}
export function addDays(iso, n) {
  const d = parseIso(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
}
export function mondayOf(iso) {
  return addDays(iso, -((parseIso(iso).getUTCDay() + 6) % 7));
}
export function dayNameOf(iso) {
  return DAYS[(parseIso(iso).getUTCDay() + 6) % 7];
}
export function isoForDay(weekStartDate, day) {
  return isValidIso(weekStartDate) ? addDays(mondayOf(weekStartDate), DAYS.indexOf(day)) : null;
}
export function dateForDay(weekStartDate, day) {
  const iso = isoForDay(weekStartDate, day);
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : null;
}

export function timeLabel(s) {
  if (!s.startTime) return "sin horario";
  return `${s.startTime}–${s.endTime}${s.startTime2 && s.endTime2 ? ` + ${s.startTime2}–${s.endTime2}` : ""}`;
}
