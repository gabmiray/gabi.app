// Historial: quién ha hecho qué puesto y cuántas veces.
import { DAYS, addDays, isValidIso, mondayOf } from "./time.js";

export const DEFAULT_SALA = ["Platea Par", "Platea Impar", "Club", "Anfiteatro", "Club corto", "Anfiteatro corto"];
const MAX_WEEKS = 160;

// Registro compacto de una semana: { names, rows: [[día 0-6, persona, puesto]] }. Los externos no cuentan.
export function logWeek(assignmentsByDay, staff) {
  const counted = new Map(staff.filter((s) => !s.external).map((s) => [s.id, s.name]));
  const rows = DAYS.flatMap((day, i) => (assignmentsByDay[day] || []).filter((s) => counted.has(s.personId)).map((s) => [i, s.personId, s.position]));
  return { names: Object.fromEntries(rows.map(([, id]) => [id, counted.get(id)])), rows };
}

export function trimLog(log) {
  const keys = Object.keys(log).sort();
  return keys.length <= MAX_WEEKS ? log : Object.fromEntries(keys.slice(-MAX_WEEKS).map((k) => [k, log[k]]));
}

// Las semanas de la versión anterior solo guardaban totales: se cuentan enteras en la fecha de su jueves.
export function records(d) {
  const out = [];
  Object.entries(d.log).forEach(([week, w]) => w.rows.forEach(([i, id, position]) => out.push({ date: addDays(week, i), id, position, n: 1, name: w.names[id] })));
  const seen = new Set(Object.keys(d.log));
  Object.keys(d.positionHistory).filter(isValidIso).sort((a, b) => (b === mondayOf(b)) - (a === mondayOf(a)) || a.localeCompare(b)).forEach((k) => {
    const week = mondayOf(k);
    if (seen.has(week)) return;
    seen.add(week);
    Object.entries(d.positionHistory[k]).forEach(([id, counts]) => Object.entries(counts).forEach(([position, n]) => { if (n > 0) out.push({ date: addDays(week, 3), id, position, n }); }));
  });
  return out;
}

export const monthsOf = (recs) => [...new Set(recs.map((r) => r.date.slice(0, 7)))].sort().reverse();

// period: "2027-01" (mes), "2027" (año) o "" (todo)
export function report(d, recs, period, splitSala = false) {
  const staff = new Map(d.staff.map((s) => [s.id, s]));
  const people = new Map(d.staff.filter((s) => !s.external).map((s) => [s.id, { id: s.id, name: s.name, counts: {}, total: 0 }]));
  const used = new Set();
  const weeks = new Set();
  recs.forEach((r) => {
    if (!r.date.startsWith(period) || staff.get(r.id)?.external) return;
    if (!people.has(r.id)) { if (!r.name) return; people.set(r.id, { id: r.id, name: r.name, counts: {}, total: 0, former: true }); }
    const p = people.get(r.id);
    const key = !splitSala && d.salaPositions.includes(r.position) ? "Sala" : r.position;
    p.counts[key] = (p.counts[key] || 0) + r.n;
    p.total += r.n;
    used.add(key);
    weeks.add(mondayOf(r.date));
  });
  const order = (c) => (c === "Sala" ? -1 : d.positions.indexOf(c) < 0 ? 999 : d.positions.indexOf(c));
  return { people: [...people.values()], columns: [...used].sort((a, b) => order(a) - order(b)), weeks: weeks.size };
}
