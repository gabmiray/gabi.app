// Resume en lenguaje llano qué cambia entre dos estados, para que la persona decida.
import { diffSchedules } from "./engine.js";
import { DAYS, dayNameOf, isValidIso, shiftHours, timeLabel } from "./time.js";

const shortDate = (iso) => `${dayNameOf(iso)} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export function weekLabel(monday) {
  if (!isValidIso(monday)) return "Elige una semana";
  const f = (iso, opts) => new Intl.DateTimeFormat("es-ES", { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)).replace(".", "");
  const end = new Date(`${monday}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  const last = end.toISOString().slice(0, 10);
  const sameMonth = last.slice(0, 7) === monday.slice(0, 7);
  return `${f(monday, sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" })} – ${f(last, { day: "numeric", month: "short", year: "numeric" })}`;
}
export const showText = (s) => [s.time, typeof s.aforo === "number" && `aforo ${s.aforo}`, typeof s.oros === "number" && `${s.oros} oros`, s.cx > 0 && `${s.cx} CX`, s.note].filter(Boolean).join(", ");

const needKey = (n) => `${n.day} · ${n.position} ${timeLabel(n)}${n.count > 1 ? ` (${n.count} personas)` : ""}`;

export function describeChanges(a, b) {
  const out = { week: null, shows: [], needs: { added: [], removed: [] }, people: [], log: [], schedule: [], fresh: false, warnings: [] };
  if (a.weekStartDate !== b.weekStartDate) out.week = weekLabel(b.weekStartDate);
  [...new Set([...Object.keys(a.shows), ...Object.keys(b.shows)])].sort().forEach((iso) => {
    if (JSON.stringify(a.shows[iso] || []) !== JSON.stringify(b.shows[iso] || [])) out.shows.push(`${shortDate(iso)}: ${(b.shows[iso] || []).map(showText).join(" | ") || "sin función"}`);
  });
  [...new Set([...Object.keys(a.dayOptions), ...Object.keys(b.dayOptions)])].sort().forEach((iso) => {
    const x = a.dayOptions[iso] || {}, y = b.dayOptions[iso] || {};
    if (x.pedido !== y.pedido) out.shows.push(`${shortDate(iso)}: ${y.pedido ? "llega pedido" : "sin pedido"}`);
    if ((x.merchan || false) !== (y.merchan || false)) out.shows.push(`${shortDate(iso)}: ${y.merchan === "F2" ? "cubrimos merchan solo en la 2ª función" : y.merchan ? "el merchan lo cubrimos nosotros" : "no cubrimos merchan"}`);
  });
  b.staff.forEach((s) => {
    const p = a.staff.find((x) => x.id === s.id);
    const regular = (x) => (x?.regular || []).map((r) => `${r.position} (${r.days.join(", ")})`).join("; ");
    if (!p) out.people.push(`${s.name}: se añade${s.external ? " como personal externo" : ""}`);
    else if (p.external !== s.external) out.people.push(`${s.name}: ${s.external ? "pasa a ser externo, sin contar horas" : "vuelve a contar horas"}`);
    if (regular(p) !== regular(s)) out.people.push(`${s.name}: ${regular(s) ? `cubre siempre ${regular(s)}` : "ya no tiene puestos fijos"}`);
    if (!p) return;
    [["vacationDays", "vacaciones"], ["extraDays", "personal extra"], ["coordDays", "coordina"]].forEach(([k, label]) => {
      if (out.week && k !== "coordDays") { if (s[k].length) out.people.push(`${s.name}: ${label} ${s[k].join(", ")}`); return; }
      const on = s[k].filter((d) => !p[k].includes(d)), off = p[k].filter((d) => !s[k].includes(d));
      if (on.length) out.people.push(`${s.name}: ${label} ${on.join(", ")}`);
      if (off.length) out.people.push(`${s.name}: ya no ${label} ${off.join(", ")}`);
    });
    if (p.strengths.join() !== s.strengths.join()) out.people.push(`${s.name}: destaca en ${s.strengths.join(", ") || "ningún puesto"}`);
  });
  const avoidText = (d) => d.avoid.map((x) => `${d.staff.find((s) => s.id === x.personId)?.name} no hace ${x.position}${x.day ? ` el ${x.day}` : ""}`);
  const before = avoidText(a), after = avoidText(b);
  out.people.push(...after.filter((x) => !before.includes(x)), ...before.filter((x) => !after.includes(x)).map((x) => `Ya no se aplica: ${x}`));

  Object.keys(b.log).filter((k) => JSON.stringify(a.log[k]) !== JSON.stringify(b.log[k]) && k !== b.weekStartDate).sort().forEach((k) => out.log.push(`Semana ${weekLabel(k)}: ${b.log[k].rows.length} ${b.log[k].rows.length === 1 ? "turno" : "turnos"}`));

  const nameIn = (d) => (n) => needKey(n) + (n.forId ? `, ${d.staff.find((s) => s.id === n.forId)?.name}` : "");
  const old = a.needs.map(nameIn(a));
  b.needs.map(nameIn(b)).forEach((k) => { const i = old.indexOf(k); if (i >= 0) old.splice(i, 1); else out.needs.added.push(k); });
  out.needs.removed = old;

  if (b.schedule) {
    out.fresh = !!out.week || !a.schedule;
    out.total = DAYS.reduce((n, d) => n + b.schedule.assignmentsByDay[d].length, 0);
    out.schedule = out.fresh ? [] : diffSchedules(a.schedule, b.schedule);
    out.warnings = b.schedule.uncovered.map((u) => `${u.day} · ${u.position} sin cubrir`);
  }
  out.any = !!(out.week || out.shows.length || out.people.length || out.log.length || out.needs.added.length || out.needs.removed.length || out.schedule.length || (out.fresh && b.schedule));
  return out;
}

// ¿Hay algo cambiado que el cuadrante todavía no recoge?
export function pendingChanges(d) {
  if (!d.schedule) return false;
  const key = (day, s) => [day, s.position, s.startTime || "", s.endTime || "", s.startTime2 || "", s.endTime2 || ""].join("|");
  const have = {};
  let absent = false;
  const coordDays = new Set();
  DAYS.forEach((day) => (d.schedule.assignmentsByDay[day] || []).forEach((s) => {
    const p = s.personId && d.staff.find((x) => x.id === s.personId);
    if (p && p.vacationDays.includes(day)) absent = true;
    if (s.isCoord) coordDays.add(day); else have[key(day, s)] = (have[key(day, s)] || 0) + 1;
  }));
  d.needs.forEach((n) => {
    if (n.position === d.coordSettings.position && coordDays.has(n.day)) return;
    have[key(n.day, n)] = (have[key(n.day, n)] || 0) - n.count;
  });
  return absent || Object.values(have).some((n) => n !== 0);
}

export const totalHours = (needs) => Math.round(needs.reduce((t, n) => t + shiftHours(n) * n.count, 0) * 100) / 100;
