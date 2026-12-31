// Motor de cuadrantes. Solo cálculo: no sabe nada de pantallas ni de la IA.
import { DAYS, computeHours, shiftHours, toMinutes, timeLabel } from "./time.js";

export const DEFAULT_COORD = { position: "Coordinación", endTime: "23:00", endByDay: {}, shortFirst: true };
const coordEndFor = (coord, day) => coord.endByDay?.[day] || coord.endTime;

export const isFullVacation = (s) => (s.vacationDays || []).length >= DAYS.length;
export const isOnVacationDay = (s, day) => (s.vacationDays || []).includes(day);
export const isOnExtraDay = (s, day) => (s.extraDays || []).includes(day);
export const isCoordDay = (s, day) => (s.coordDays || []).includes(day);
// No disponible para el reparto automático (el coordinador tiene sus puestos fijados aparte).
const unavailable = (s, day) => isOnVacationDay(s, day) || isOnExtraDay(s, day) || isCoordDay(s, day);

export function eligibleGroup(position, person, positionGroupMap) {
  const group = positionGroupMap[position];
  return !group || (person.groups || []).includes(group);
}

// ¿Puede cubrir el hueco si no está el titular? Lo decide el grupo del puesto:
// "none" (nadie), "any" (cualquiera) o el id del grupo que hace de suplente.
export function canBackUp(position, person, positionGroupMap, groups) {
  const g = (groups || []).find((x) => x.id === positionGroupMap[position]);
  if (!g || !g.fallback || g.fallback === "none") return false;
  return g.fallback === "any" || (person.groups || []).includes(g.fallback);
}

const isFixed = (s) => s.locked || s.pinned || s.held;

/* ---------- historial de rotación ---------- */
export function sumHistory(history, weekKey, weeksBack = 4) {
  const out = {};
  if (!history || !weekKey) return out;
  Object.keys(history)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && k < weekKey)
    .sort()
    .slice(-weeksBack)
    .forEach((k) => {
      Object.entries(history[k] || {}).forEach(([pid, counts]) => {
        out[pid] = out[pid] || {};
        Object.entries(counts || {}).forEach(([pos, c]) => { out[pid][pos] = (out[pid][pos] || 0) + c; });
      });
    });
  return out;
}

export function historyFromAssignments(assignmentsByDay) {
  const out = {};
  DAYS.forEach((d) => (assignmentsByDay[d] || []).forEach((a) => {
    if (!a.personId || a.isCoord) return;
    out[a.personId] = out[a.personId] || {};
    out[a.personId][a.position] = (out[a.personId][a.position] || 0) + 1;
  }));
  return out;
}

/* ---------- reparto justo de horas ---------- */
// Cada persona recibe horas en proporción a su objetivo, sin pasar de su máximo
// ni de lo que realmente puede hacer esa semana.
export function computeGoals(roster, slotsByDay, canDo) {
  let total = 0;
  const lo = {}, hi = {};
  roster.forEach((p) => { lo[p.id] = 0; });
  DAYS.forEach((d) => (slotsByDay[d] || []).forEach((s) => {
    if (s.personId && lo[s.personId] === undefined) return; // lo cubre alguien cuyas horas no cuentan
    total += s.hours || 0;
    if (isFixed(s) && s.personId && lo[s.personId] !== undefined) lo[s.personId] += s.hours || 0;
  }));
  roster.forEach((p) => {
    let cap = 0;
    DAYS.forEach((d) => {
      const list = slotsByDay[d] || [];
      if (list.some((s) => isFixed(s) && s.personId === p.id)) return;
      if (isOnVacationDay(p, d) || isOnExtraDay(p, d)) return;
      let best = 0;
      list.forEach((s) => { if (!isFixed(s) && canDo(p, s, d)) best = Math.max(best, s.hours || 0); });
      cap += best;
    });
    const max = typeof p.hoursMax === "number" ? p.hoursMax : Infinity;
    hi[p.id] = Math.max(lo[p.id], Math.min(max, lo[p.id] + cap));
  });
  const clampG = (p, k) => Math.min(hi[p.id], Math.max(lo[p.id], (p.hoursTarget || 0) * k));
  const sumAt = (k) => roster.reduce((acc, p) => acc + clampG(p, k), 0);
  let a = 0, b = 1;
  while (sumAt(b) < total && b < 1e4) b *= 2;
  for (let it = 0; it < 60; it++) {
    const mid = (a + b) / 2;
    if (sumAt(mid) < total) a = mid; else b = mid;
  }
  const goals = {};
  roster.forEach((p) => { goals[p.id] = Math.round(clampG(p, b) * 100) / 100; });
  return goals;
}

// Asignación de coste mínimo (algoritmo húngaro). filas <= columnas.
function hungarian(a) {
  const n = a.length, m = a[0].length;
  const zeros = (k) => Array.from({ length: k }, () => 0);
  const u = zeros(n + 1), v = zeros(m + 1), p = zeros(m + 1), way = zeros(m + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = Array.from({ length: m + 1 }, () => Infinity);
    const used = Array.from({ length: m + 1 }, () => false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = a[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const ans = Array.from({ length: n }, () => -1);
  for (let j = 1; j <= m; j++) if (p[j]) ans[p[j] - 1] = j - 1;
  return ans;
}

/* ---------- costes ---------- */
const IMPOSSIBLE = 1e7;
const COST_OVER_MAX = 800;
const uncoveredCost = (slot) => 5000 + 200 * (slot.hours || 0); // mejor sin cubrir uno corto que uno largo
const REPEAT_STEP_COST = [0, 0, 0.8, 2.5, 40]; // hacer el mismo puesto por 1ª, 2ª, 3ª, 4ª+ vez
const repeatCost = (n) => { let c = 0; for (let k = 2; k <= n; k++) c += REPEAT_STEP_COST[Math.min(k, 4)]; return c; };
const COST_REPEAT_HIST = 0.3;
const HOURS_WEIGHT = 12;
const COST_BACKUP = 60;    // un suplente solo entra si no queda titular libre
const BONUS_STRENGTH = 4;  // persona que destaca en ese puesto
const COST_CHANGE = 60;    // al ajustar: cada cambio respecto al cuadrante actual

// Estado común al generar y al ajustar.
function createModel(slots, roster, { positionGroupMap, groups = [], hist = {}, avoid = [] }) {
  const byId = Object.fromEntries(roster.map((s) => [s.id, s]));
  const byDay = {};
  DAYS.forEach((d) => { byDay[d] = slots.filter((s) => s.day === d); });

  const hours = {}, count = {};
  roster.forEach((s) => { hours[s.id] = 0; count[s.id] = {}; });
  const add = (pid, slot, sign) => {
    if (hours[pid] === undefined) return;
    hours[pid] += sign * (slot.hours || 0);
    count[pid][slot.position] = (count[pid][slot.position] || 0) + sign;
  };

  const busyFixed = (pid, day) => byDay[day].some((s) => s.personId === pid && isFixed(s));
  const isAvoided = (p, slot) => avoid.some((x) => x.personId === p.id && x.position === slot.position && (!x.day || x.day === slot.day));

  // Un puesto se abre a los suplentes solo los días en que faltan titulares.
  const shortage = {};
  const groupShort = (group, day) => {
    const key = `${group}|${day}`;
    if (shortage[key] === undefined) {
      const wanted = byDay[day].filter((s) => !isFixed(s) && !s.forId && positionGroupMap[s.position] === group).length;
      const have = roster.filter((p) => (p.groups || []).includes(group) && !unavailable(p, day) && !busyFixed(p.id, day)).length;
      shortage[key] = have < wanted;
    }
    return shortage[key];
  };
  // "titular" | "suplente" | null
  const role = (p, slot, day = slot.day) => {
    if (slot.forId) return p.id === slot.forId ? "titular" : null;
    if (isAvoided(p, { ...slot, day })) return null;
    if (p.external) return isOwnGroup(slot.position, p, positionGroupMap) ? "titular" : null;
    if (eligibleGroup(slot.position, p, positionGroupMap)) return "titular";
    if (canBackUp(slot.position, p, positionGroupMap, groups) && groupShort(positionGroupMap[slot.position], day)) return "suplente";
    return null;
  };
  const canWork = (p, slot) => !unavailable(p, slot.day) && !busyFixed(p.id, slot.day) && role(p, slot) !== null;

  const goals = {};
  const refreshGoals = () => Object.assign(goals, computeGoals(roster.filter((p) => !p.external), byDay, (p, s, d) => role(p, s, d) !== null));

  const personCost = (pid) => {
    const p = byId[pid];
    if (!p || p.external) return 0;
    const g = goals[pid] || 0, h = hours[pid];
    let c = (HOURS_WEIGHT * (h - g) ** 2) / Math.max(g, 4);
    const excess = h - (typeof p.hoursMax === "number" ? p.hoursMax : Infinity);
    if (excess > 0.001) c += COST_OVER_MAX + 40 * excess;
    Object.entries(count[pid]).forEach(([pos, n]) => {
      if (n > 0) {
        const strong = (p.strengths || []).includes(pos);
        c += strong ? -BONUS_STRENGTH * n : repeatCost(n) + COST_REPEAT_HIST * (hist[pid]?.[pos] || 0) * n;
      }
    });
    return c;
  };
  const addedCost = (p, slot) => {
    const before = personCost(p.id);
    add(p.id, slot, 1);
    const after = personCost(p.id);
    add(p.id, slot, -1);
    return after - before;
  };
  const roleCost = (p, slot) => (role(p, slot) === "suplente" ? COST_BACKUP : 0);

  return { byId, byDay, hours, add, canWork, role, roleCost, personCost, addedCost, refreshGoals, busyFixed };
}

const newSlot = (n, day = n.day) => ({
  day, position: n.position, hours: n.hoursPerShift ?? shiftHours(n),
  startTime: n.startTime || "", endTime: n.endTime || "", startTime2: n.startTime2 || "", endTime2: n.endTime2 || "",
  notes: n.notes || "", ...(n.forId ? { forId: n.forId } : {}), personId: null, locked: false, isCoord: false, pinned: false,
});

// El personal externo (stage, productora…) va siempre a lo suyo y no entra en el reparto de horas:
// se coloca antes que nadie en sus puestos fijos o en los de su grupo, y ya no se mueve.
const isOwnGroup = (position, p, map) => !!map[position] && (p.groups || []).includes(map[position]);
function placeExternals(slots, staff, { positionGroupMap, avoid = [] }, skip = () => false) {
  const ext = staff.filter((p) => p.external);
  const ids = new Set(ext.map((p) => p.id));
  slots.forEach((s) => { if (ids.has(s.personId)) s.held = true; });
  const place = (test) => slots.forEach((s) => {
    if (s.personId || isFixed(s)) return;
    const p = ext.find((x) => test(x, s) && !unavailable(x, s.day) && !skip(x, s.day)
      && !avoid.some((a) => a.personId === x.id && a.position === s.position && (!a.day || a.day === s.day))
      && !slots.some((y) => y.day === s.day && y.personId === x.id));
    if (p) { s.personId = p.id; s.held = true; }
  });
  place((p, s) => s.forId === p.id);
  place((p, s) => !s.forId && isOwnGroup(s.position, p, positionGroupMap));
}

const lastEnd = (slot) => (slot.startTime2 && slot.endTime2 ? slot.endTime2 : slot.endTime);
const sameTimes = (a, b) => ["startTime", "endTime", "startTime2", "endTime2"].every((k) => (a[k] || "") === (b[k] || ""));

// Localiza el turno al que se refiere un "fijo": mismo horario si se conoce, y si no, el primero libre.
function findSlot(slots, pin) {
  const list = slots.filter((s) => s.day === pin.day && s.position === pin.position && !s.isCoord).sort((a, b) => !!a.forId - !!b.forId);
  if (pin.replacesId) return list.find((s) => s.personId === pin.replacesId) || null;
  const free = list.filter((s) => !isFixed(s));
  return list.find((s) => s.personId === pin.personId)
    || (pin.startTime !== undefined && free.find((s) => sameTimes(s, pin)))
    || free.find((s) => !s.personId) || free[0] || null;
}

/* ---------- generar ---------- */
// ctx: { staff, needs, positionGroupMap, groups, coordSettings, hist, avoid, pins }
export function generateSchedule(ctx) {
  const { staff, needs } = ctx;
  const coord = { ...DEFAULT_COORD, ...ctx.coordSettings };
  const hist = ctx.hist || {};
  const roster = staff.filter((s) => !isFullVacation(s));
  const coordsByDay = {};
  DAYS.forEach((d) => { coordsByDay[d] = roster.filter((s) => isCoordDay(s, d) && !isOnVacationDay(s, d)); });

  const slots = [];
  needs.forEach((n) => {
    // Si ese día hay coordinador, la coordinación la cubre él automáticamente.
    if (n.position === coord.position && coordsByDay[n.day]?.length > 0) return;
    for (let i = 0; i < n.count; i++) slots.push(newSlot(n));
  });

  (ctx.pins || []).forEach((pin) => {
    const s = findSlot(slots, pin);
    if (s && !slots.some((x) => x.day === pin.day && x.personId === pin.personId)) { s.personId = pin.personId; s.pinned = true; }
  });

  placeExternals(slots, roster, ctx);

  const count = {};
  // 1) Coordinadores: turno corto y después coordinación hasta la hora de salida.
  DAYS.forEach((day) => {
    const daySlots = slots.filter((s) => s.day === day);
    if (!daySlots.length) return;
    coordsByDay[day].forEach((c) => {
      const own = (count[c.id] ||= {});
      let short = daySlots.find((s) => s.personId === c.id) || null;
      if (!short && coord.shortFirst) {
        const open = daySlots.filter((s) => !s.personId && s.startTime && s.position !== coord.position);
        const mine = open.filter((s) => eligibleGroup(s.position, c, ctx.positionGroupMap));
        const rot = (s) => (own[s.position] || 0) * 2 + (hist[c.id]?.[s.position] || 0) * 0.5;
        short = (mine.length ? mine : open).sort((x, y) => (x.hours - y.hours) || (rot(x) - rot(y)) || (toMinutes(x.startTime) - toMinutes(y.startTime)))[0] || null;
      }
      let start;
      if (short) {
        short.personId = c.id;
        short.locked = true;
        own[short.position] = (own[short.position] || 0) + 1;
        start = lastEnd(short);
      } else {
        start = daySlots.map((s) => s.startTime).filter(Boolean).sort((x, y) => toMinutes(x) - toMinutes(y))[0];
      }
      const end = coordEndFor(coord, day);
      const h = computeHours(start, end);
      if (h > 0 && h <= 12) slots.push({ ...newSlot({ day, position: coord.position, startTime: start, endTime: end }), personId: c.id, locked: true, isCoord: true });
    });
  });

  const m = createModel(slots, roster, { ...ctx, hist });
  slots.forEach((s) => { if (s.personId) m.add(s.personId, s, 1); });
  m.refreshGoals();

  const dayWork = {};
  DAYS.forEach((d) => { dayWork[d] = new Set(); });
  const setSlot = (s, pid) => {
    if (s.personId) { m.add(s.personId, s, -1); dayWork[s.day].delete(s.personId); }
    s.personId = pid;
    if (pid) { m.add(pid, s, 1); dayWork[s.day].add(pid); }
  };

  // 2) Reparto día a día con asignación óptima.
  DAYS.forEach((day) => {
    const rows = m.byDay[day].filter((s) => !isFixed(s));
    if (!rows.length) return;
    const matrix = rows.map((s) => [
      ...roster.map((p) => (m.canWork(p, s) ? m.addedCost(p, s) + m.roleCost(p, s) + Math.random() * 0.2 : IMPOSSIBLE)),
      ...rows.map(() => uncoveredCost(s)),
    ]);
    hungarian(matrix).forEach((col, r) => {
      if (col >= 0 && col < roster.length && matrix[r][col] < IMPOSSIBLE) setSlot(rows[r], roster[col].id);
    });
  });

  // 3) Mejora global: sustituciones e intercambios mientras mejoren el conjunto.
  const free = slots.filter((s) => !isFixed(s));
  const rc = (pid, s) => (pid ? m.roleCost(m.byId[pid], s) : 0);
  for (let pass = 0; pass < 120; pass++) {
    let improved = false;
    for (const s of free) {
      const cur = s.personId;
      for (const q of roster) {
        if (q.id === cur || dayWork[s.day].has(q.id) || !m.canWork(q, s)) continue;
        const before = (cur ? m.personCost(cur) + rc(cur, s) : uncoveredCost(s)) + m.personCost(q.id);
        setSlot(s, q.id);
        const after = (cur ? m.personCost(cur) : 0) + m.personCost(q.id) + rc(q.id, s);
        if (after < before - 0.01) { improved = true; break; }
        setSlot(s, cur);
      }
    }
    for (let x = 0; x < free.length; x++) {
      for (let y = x + 1; y < free.length; y++) {
        const a = free[x], b = free[y], p = a.personId, q = b.personId;
        if (!p || !q || p === q) continue;
        if (!m.canWork(m.byId[p], b) || !m.canWork(m.byId[q], a)) continue;
        if (a.day !== b.day && (dayWork[b.day].has(p) || dayWork[a.day].has(q))) continue;
        const before = m.personCost(p) + m.personCost(q) + rc(p, a) + rc(q, b);
        setSlot(a, null); setSlot(b, null); setSlot(a, q); setSlot(b, p);
        const after = m.personCost(p) + m.personCost(q) + rc(q, a) + rc(p, b);
        if (after < before - 0.01) { improved = true; continue; }
        setSlot(a, null); setSlot(b, null); setSlot(a, p); setSlot(b, q);
      }
    }
    if (!improved) break;
  }
  return finish(slots, ctx);
}

/* ---------- ajustar sin rehacer ---------- */
// Parte del cuadrante actual y cambia lo mínimo para cumplir los fijos, las ausencias
// y los turnos nuevos o eliminados. Solo toca los días que tienen algo que resolver.
// ctx añade: { schedule, pins, release: [{day, personId}] }
export function adjustSchedule(ctx) {
  const { staff, needs, schedule, pins = [], release = [] } = ctx;
  const coord = { ...DEFAULT_COORD, ...ctx.coordSettings };
  const byId = Object.fromEntries(staff.map((s) => [s.id, s]));
  const slots = [];

  // a) Turnos según las necesidades actuales, conservando a quien ya estaba.
  DAYS.forEach((day) => {
    const old = (schedule.assignmentsByDay[day] || []).map((s) => ({ ...s, day }));
    const coordRows = old.filter((s) => s.isCoord && byId[s.personId] && !isOnVacationDay(byId[s.personId], day));
    const wanted = [];
    needs.filter((n) => n.day === day).forEach((n) => {
      if (n.position === coord.position && coordRows.length) return;
      for (let i = 0; i < n.count; i++) wanted.push(newSlot(n));
    });
    const pool = old.filter((s) => !s.isCoord);
    const take = (test) => { const i = pool.findIndex(test); return i < 0 ? null : pool.splice(i, 1)[0]; };
    const inherit = (s, o) => { if (o) Object.assign(s, { personId: o.personId, locked: !!o.locked, pinned: !!o.pinned, matched: true }); };
    const kin = (o, s) => o.position === s.position && (o.forId || "") === (s.forId || "");
    wanted.forEach((s) => inherit(s, take((o) => kin(o, s) && sameTimes(o, s))));
    wanted.filter((s) => !s.matched).forEach((s) => inherit(s, take((o) => kin(o, s))));
    slots.push(...wanted.map(({ matched: _m, ...s }) => s), ...coordRows);
  });
  slots.forEach((s) => { s.orig = s.personId; });

  // b) Ausencias.
  slots.forEach((s) => {
    if (!s.personId || s.isCoord) return;
    const p = byId[s.personId];
    if (!p || isOnVacationDay(p, s.day) || release.some((r) => r.personId === p.id && r.day === s.day)) {
      Object.assign(s, { personId: null, pinned: false, locked: false });
    }
  });

  // c) Fijos pedidos.
  const problems = [];
  pins.forEach((pin) => {
    const target = findSlot(slots, pin);
    if (!target) { problems.push(`No hay ningún turno de ${pin.position} el ${pin.day} que se pueda cambiar.`); return; }
    slots.forEach((s) => {
      if (s !== target && s.day === pin.day && s.personId === pin.personId && !s.isCoord) Object.assign(s, { personId: null, pinned: false, locked: false });
    });
    Object.assign(target, { personId: pin.personId, pinned: true, locked: false });
  });

  // d) Reparto de los días con huecos, penalizando cada cambio.
  const roster = staff.filter((s) => !isFullVacation(s));
  const released = (p, day) => release.some((r) => r.personId === p.id && r.day === day);
  placeExternals(slots, roster, ctx, released);
  const m = createModel(slots, roster, ctx);
  slots.forEach((s) => { if (s.personId) m.add(s.personId, s, 1); });
  m.refreshGoals();
  DAYS.forEach((day) => {
    const list = m.byDay[day];
    if (!list.some((s) => !s.personId)) return;
    const rows = list.filter((s) => !isFixed(s));
    if (!rows.length) return;
    rows.forEach((s) => { if (s.personId) m.add(s.personId, s, -1); });
    const matrix = rows.map((s) => [
      ...roster.map((p) => {
        if (released(p, day) || m.busyFixed(p.id, day)) return IMPOSSIBLE;
        // Las decisiones manuales anteriores se respetan aunque se salgan del grupo.
        if (s.orig === p.id && s.personId) return m.addedCost(p, s);
        return m.canWork(p, s) ? m.addedCost(p, s) + m.roleCost(p, s) + COST_CHANGE : IMPOSSIBLE;
      }),
      ...rows.map(() => uncoveredCost(s)),
    ]);
    const ans = hungarian(matrix);
    rows.forEach((s, r) => {
      const col = ans[r];
      s.personId = col >= 0 && col < roster.length && matrix[r][col] < IMPOSSIBLE ? roster[col].id : null;
      if (s.personId) m.add(s.personId, s, 1);
    });
  });
  slots.forEach((s) => { delete s.orig; });
  return { ...finish(slots, ctx), problems };
}

function finish(slots, ctx) {
  const assignmentsByDay = {};
  DAYS.forEach((day) => {
    assignmentsByDay[day] = slots.filter((s) => s.day === day).map(({ held: _held, ...s }) => s).sort((x, y) => toMinutes(x.startTime) - toMinutes(y.startTime));
  });
  return buildSchedule(assignmentsByDay, ctx);
}

// Deja coherentes los datos derivados tras cualquier cambio: nombres, coordinación y resumen.
export function buildSchedule(assignmentsByDay, ctx) {
  const coord = { ...DEFAULT_COORD, ...ctx.coordSettings };
  const byId = Object.fromEntries(ctx.staff.map((s) => [s.id, s]));
  const out = {};
  DAYS.forEach((day) => {
    const list = assignmentsByDay[day] || [];
    const coordIds = new Set(list.filter((s) => s.isCoord && s.personId).map((s) => s.personId));
    out[day] = list.map((s) => {
      const personId = byId[s.personId] ? s.personId : null;
      const next = { ...s, day, personId, person: personId ? byId[personId].name : null, pinned: !!(s.pinned && personId) };
      if (!s.isCoord) { next.locked = !!(s.locked && coordIds.has(personId)); return next; }
      next.locked = true;
      // La coordinación empieza cuando termina el último turno de esa persona.
      const own = list.filter((x) => !x.isCoord && x.personId === s.personId && x.startTime);
      if (own.length) {
        const abs = (x) => { const e = toMinutes(lastEnd(x)); return e <= toMinutes(x.startTime) ? e + 1440 : e; };
        const last = own.reduce((a, b) => (abs(b) > abs(a) ? b : a));
        const endRaw = toMinutes(s.endTime || coordEndFor(coord, day));
        const end = endRaw <= toMinutes(last.startTime) ? endRaw + 1440 : endRaw;
        next.startTime = lastEnd(last);
        next.hours = end > abs(last) ? Math.round(((end - abs(last)) / 60) * 100) / 100 : 0;
        if (!next.hours) next.startTime = next.endTime;
      }
      return next;
    });
  });
  return { assignmentsByDay: out, ...deriveFromAssignments(out, ctx) };
}

export function deriveFromAssignments(assignmentsByDay, { staff, positionGroupMap = {}, groups = [], avoid = [] }) {
  const available = staff.filter((s) => !isFullVacation(s));
  const all = DAYS.flatMap((d) => (assignmentsByDay[d] || []).map((a) => ({ ...a, day: d })));
  const hoursAssigned = {};
  available.forEach((s) => { hoursAssigned[s.id] = 0; });
  all.forEach((a) => { if (hoursAssigned[a.personId] !== undefined) hoursAssigned[a.personId] += a.hours || 0; });

  const m = createModel(all, available, { positionGroupMap, groups, avoid });
  // Quien solo hace puestos sin horario (p. ej. jefatura) no cuenta para el reparto de horas.
  const untimed = new Set(available.filter((s) => !hoursAssigned[s.id] && all.some((a) => a.personId === s.id)).map((s) => s.id));
  const counted = available.filter((s) => !s.external);
  const goals = computeGoals(counted.filter((s) => !untimed.has(s.id)), m.byDay, (p, s, d) => m.role(p, s, d) !== null);

  const summary = counted.map((s) => {
    const assigned = Math.round((hoursAssigned[s.id] || 0) * 100) / 100;
    const goal = goals[s.id] ?? 0;
    const diff = assigned - goal;
    let status = "ok";
    if (all.some((a) => a.isCoord && a.personId === s.id)) status = "coord";
    else if (assigned > s.hoursMax + 0.001) status = "sobre-max";
    else if (diff > 1.5) status = "sobre";
    else if (diff < -1.5) status = "bajo";
    return { id: s.id, name: s.name, target: s.hoursTarget, goal, max: s.hoursMax, assigned, diff, status };
  });
  const zeroHours = counted.filter((s) => !all.some((a) => a.personId === s.id)).map((s) => s.name);

  const uncovered = [];
  const conflicts = new Set();
  DAYS.forEach((day) => {
    const seen = new Map();
    m.byDay[day].forEach((a) => {
      if (!a.personId) { uncovered.push({ day, position: a.position, startTime: a.startTime, endTime: a.endTime, why: explainUncovered(a, staff, m.byDay[day], positionGroupMap, groups) }); return; }
      if (!a.isCoord) seen.set(a.personId, (seen.get(a.personId) || 0) + 1);
    });
    seen.forEach((n, id) => { if (n > 1) conflicts.add(`${day}|${id}`); });
  });
  return { summary, zeroHours, uncovered, conflicts: Array.from(conflicts) };
}

export function explainUncovered(slot, staff, daySlots, positionGroupMap, groups) {
  if (slot.forId) return `${staff.find((p) => p.id === slot.forId)?.name || "Quien lo cubría"} no está ese día`;
  const groupId = positionGroupMap[slot.position];
  const group = groups.find((g) => g.id === groupId);
  const people = staff.filter((p) => eligibleGroup(slot.position, p, positionGroupMap));
  if (!people.length) return `nadie tiene marcado el grupo ${group?.label || "de este puesto"}`;
  const why = people.map((p) => {
    if (isOnVacationDay(p, slot.day)) return `${p.name}: vacaciones`;
    if (isOnExtraDay(p, slot.day)) return `${p.name}: personal extra`;
    const other = daySlots.find((s) => s.personId === p.id);
    return other ? `${p.name}: en ${other.position}` : `${p.name}: libre`;
  });
  const shown = why.length > 4 ? `${why.slice(0, 4).join(", ")} y ${why.length - 4} más` : why.join(", ");
  const tip = group && (!group.fallback || group.fallback === "none") ? ". El grupo no tiene suplentes configurados" : "";
  return shown + tip;
}

/* ---------- comparar ---------- */
export function diffSchedules(before, after) {
  const out = [];
  DAYS.forEach((day) => {
    const a = [...(before?.assignmentsByDay?.[day] || [])];
    const rest = [];
    (after?.assignmentsByDay?.[day] || []).forEach((s) => {
      const i = a.findIndex((x) => x.position === s.position && sameTimes(x, s) && x.personId === s.personId);
      if (i >= 0) a.splice(i, 1); else rest.push(s);
    });
    rest.forEach((s) => {
      let i = a.findIndex((x) => x.position === s.position && sameTimes(x, s));
      if (i < 0) i = a.findIndex((x) => x.position === s.position);
      const old = i >= 0 ? a.splice(i, 1)[0] : null;
      out.push({
        day, position: s.position, time: timeLabel(s), oldTime: old && !sameTimes(old, s) ? timeLabel(old) : null,
        before: old ? old.person || "Sin cubrir" : null, after: s.person || "Sin cubrir",
      });
    });
    a.forEach((s) => out.push({ day, position: s.position, time: timeLabel(s), oldTime: null, before: s.person || "Sin cubrir", after: null }));
  });
  return out;
}
