import test from "node:test";
import assert from "node:assert/strict";
import { adjustSchedule, buildSchedule, diffSchedules, eligibleGroup, generateSchedule } from "../src/lib/engine.js";
import { changeWeek, engineCtx, normalizeData, settle } from "../src/lib/data.js";
import { buildWeekNeeds } from "../src/lib/rules.js";
import { DAYS } from "../src/lib/time.js";
import { sample } from "./fixture.js";

function ready(tweak = (d) => d) {
  const base = tweak(sample());
  const d = { ...base, needs: buildWeekNeeds(base).needs };
  return { ...d, schedule: generateSchedule(engineCtx(d)) };
}
const all = (s) => DAYS.flatMap((d) => s.assignmentsByDay[d]);
const at = (s, day, position) => s.assignmentsByDay[day].filter((a) => a.position === position);
const vac = (id, days) => (d) => ({ ...d, staff: d.staff.map((s) => (s.id === id ? { ...s, vacationDays: days } : s)) });

test("cada persona hace un solo puesto al día y respeta su grupo y sus vacaciones", () => {
  const d = ready(vac("b1", ["Viernes"]));
  assert.equal(d.schedule.conflicts.length, 0);
  assert.equal(d.schedule.uncovered.length, 0);
  all(d.schedule).forEach((a) => {
    const p = d.staff.find((s) => s.id === a.personId);
    assert.ok(eligibleGroup(a.position, p, d.positionGroupMap), `${a.day} ${a.position} ${p.name}`);
    assert.ok(!p.vacationDays.includes(a.day));
  });
});

test("si falta el titular un día, lo cubre un suplente solo ese día", () => {
  const d = ready(vac("titular", ["Miércoles"]));
  const wed = at(d.schedule, "Miércoles", "Barra Club")[0];
  assert.match(wed.personId, /^b\d$/);
  ["Jueves", "Viernes", "Domingo"].forEach((day) => assert.equal(at(d.schedule, day, "Barra Club")[0].personId, "titular"));
});

test("sin suplentes configurados el puesto queda sin cubrir y se explica el motivo", () => {
  const d = ready((x) => vac("titular", ["Miércoles"])({ ...x, groups: x.groups.map((g) => ({ ...g, fallback: "none" })) }));
  const u = d.schedule.uncovered.find((x) => x.position === "Barra Club");
  assert.equal(u.day, "Miércoles");
  assert.match(u.why, /vacaciones/);
});

test("ajustar sin cambios no mueve nada", () => {
  const d = ready();
  assert.deepEqual(diffSchedules(d.schedule, adjustSchedule({ ...engineCtx(d), schedule: d.schedule })), []);
});

test("cambiar a una persona de puesto mueve lo mínimo y solo ese día", () => {
  const d = ready();
  const target = at(d.schedule, "Viernes", "Barra Schweppes")[0];
  const who = at(d.schedule, "Viernes", "Chiringuito")[0].personId;
  const next = adjustSchedule({ ...engineCtx(d), schedule: d.schedule, pins: [{ day: "Viernes", position: target.position, personId: who }] });
  const diff = diffSchedules(d.schedule, next);
  assert.equal(at(next, "Viernes", "Barra Schweppes")[0].personId, who);
  assert.equal(next.uncovered.length, 0);
  assert.ok(diff.length <= 2, JSON.stringify(diff));
  assert.ok(diff.every((c) => c.day === "Viernes"));
});

test("una baja de un día se cubre sin rehacer los demás días", () => {
  const d = ready();
  const absent = vac("titular", ["Viernes"])(d);
  const next = adjustSchedule({ ...engineCtx(absent), schedule: d.schedule });
  assert.equal(next.uncovered.length, 0);
  assert.ok(diffSchedules(d.schedule, next).every((c) => c.day === "Viernes"));
});

test("lo fijado y lo prohibido se respetan al generar", () => {
  const d = ready();
  const avoid = [{ personId: "b2", position: "Barra Schweppes" }];
  const s = generateSchedule({ ...engineCtx(d), avoid, pins: [{ day: "Jueves", position: "Chiringuito", personId: "b3" }] });
  assert.equal(at(s, "Jueves", "Chiringuito")[0].personId, "b3");
  assert.ok(at(s, "Jueves", "Chiringuito")[0].pinned);
  assert.ok(!all(s).some((a) => a.personId === "b2" && a.position === "Barra Schweppes"));
});

test("quien destaca en un puesto lo hace más a menudo", () => {
  // El reparto tiene algo de azar, así que se compara el total de varios.
  const times = (strengths) => Array.from({ length: 12 }, () => ready((x) => ({ ...x, staff: x.staff.map((s) => (s.id === "b4" ? { ...s, strengths } : s)) })))
    .reduce((n, d) => n + all(d.schedule).filter((a) => a.personId === "b4" && a.position === "Chiringuito").length, 0);
  const withIt = times(["Chiringuito"]), without = times([]);
  assert.ok(withIt > without * 1.3, `${withIt} frente a ${without}`);
});

test("la coordinación empieza al acabar el turno, aunque se cambie a mano", () => {
  const d = ready((x) => ({ ...x, staff: x.staff.map((s) => (s.id === "s1" ? { ...s, coordDays: ["Jueves"] } : s)) }));
  const day = d.schedule.assignmentsByDay.Jueves;
  const coord = day.find((a) => a.isCoord), short = day.find((a) => a.personId === "s1" && !a.isCoord);
  assert.equal(coord.startTime, short.endTime);
  const edited = day.map((a) => (a === short ? { ...a, personId: null } : a.position === "Apoyo general" ? { ...a, personId: "s1" } : a));
  const s = buildSchedule({ ...d.schedule.assignmentsByDay, Jueves: edited }, engineCtx(d));
  assert.equal(s.assignmentsByDay.Jueves.find((a) => a.isCoord).startTime, "21:00");
  assert.equal(s.assignmentsByDay.Jueves.find((a) => a.isCoord).hours, 2);
  // Quien ocupa a mano el turno que tenía el coordinador no se convierte en coordinador.
  const taken = buildSchedule({ ...d.schedule.assignmentsByDay, Jueves: day.map((a) => (a === short ? { ...a, personId: "s2" } : a)) }, engineCtx(d));
  assert.notEqual(taken.summary.find((p) => p.id === "s2").status, "coord");
});

test("cambiar de semana guarda la anterior y la recupera igual", () => {
  const d = ready(vac("b1", ["Viernes"]));
  const other = changeWeek(d, "2027-01-13");
  assert.equal(other.weekStartDate, "2027-01-11");
  assert.equal(other.schedule, null);
  assert.deepEqual(other.staff.find((s) => s.id === "b1").vacationDays, []);
  const back = changeWeek(other, "2027-01-04");
  assert.deepEqual(back.schedule, d.schedule);
  assert.deepEqual(back.staff, d.staff);
});

test("lee configuraciones de la versión anterior y rechaza otros archivos", () => {
  const d = normalizeData({ version: 2, staff: [{ id: "x", name: "X", hoursTarget: 10, hoursMax: 12, vacation: true }], weekStartDate: "2027-01-06" });
  assert.equal(d.weekStartDate, "2027-01-04");
  assert.equal(d.staff[0].vacationDays.length, 7);
  assert.ok(d.shiftRules.length > 0);
  assert.throws(() => normalizeData({ hola: 1 }));
});

test("el historial apunta los puestos de la semana sin la coordinación", () => {
  const d = ready((x) => ({ ...x, staff: x.staff.map((s) => (s.id === "s1" ? { ...s, coordDays: ["Jueves"] } : s)) }));
  const h = settle(sample(), d).positionHistory["2027-01-04"];
  assert.ok(h.s1);
  assert.equal(h.s1["Coordinación"], undefined);
});

test("los externos hacen lo suyo, no cuentan horas y su ausencia la cubre un suplente", () => {
  const ext = (x) => ({ ...x, staff: x.staff.map((s) => (s.id === "titular" ? { ...s, external: true, hoursMax: 1 } : s)) });
  const d = ready(ext);
  ["Miércoles", "Jueves", "Viernes", "Domingo"].forEach((day) => assert.equal(at(d.schedule, day, "Barra Club")[0].personId, "titular"));
  assert.ok(!all(d.schedule).some((a) => a.personId === "titular" && a.position !== "Barra Club"));
  assert.ok(!d.schedule.summary.some((s) => s.id === "titular") && !d.schedule.zeroHours.includes("Persona titular"));
  const total = d.schedule.summary.reduce((t, s) => t + s.goal, 0), done = d.schedule.summary.reduce((t, s) => t + s.assigned, 0);
  assert.ok(Math.abs(total - done) < 1, `${total} ${done}`);
  const absent = vac("titular", ["Viernes"])(d);
  const next = adjustSchedule({ ...engineCtx(absent), schedule: d.schedule });
  assert.match(at(next, "Viernes", "Barra Club")[0].personId, /^b\d$/);
  assert.equal(at(next, "Jueves", "Barra Club")[0].personId, "titular");
});

test("un externo con puesto fijo sale con su nombre, sin hora, y solo sus días", () => {
  const add = (merchan) => (x) => ({ ...x, dayOptions: { "2027-01-08": { merchan } }, staff: [...x.staff, { ...x.staff[0], id: "m", name: "Externa M", external: true, groups: [], regular: [{ position: "Merchan", days: ["Jueves", "Viernes", "Domingo"] }] }] });
  const d = ready(add("F2"));
  const jue = at(d.schedule, "Jueves", "Merchan");
  assert.equal(jue.length, 1);
  assert.equal(jue[0].personId, "m");
  assert.equal(jue[0].startTime, "");
  const vie = at(d.schedule, "Viernes", "Merchan");
  assert.equal(vie.length, 2);
  const ours = vie.find((a) => a.personId !== "m");
  assert.equal(ours.startTime, "20:00");
  assert.ok(ours.personId);
  assert.notEqual(at(d.schedule, "Miércoles", "Merchan")[0].personId, "m");
  assert.equal(all(d.schedule).filter((a) => a.personId === "m").length, 3);
  assert.deepEqual(diffSchedules(d.schedule, adjustSchedule({ ...engineCtx(d), schedule: d.schedule })), []);
  assert.ok(!at(ready(add(true)).schedule, "Viernes", "Merchan").some((a) => a.personId === "m"));
  const gone = vac("m", ["Jueves"])(d);
  const u = adjustSchedule({ ...engineCtx(gone), schedule: d.schedule }).uncovered;
  assert.deepEqual(u.map((x) => `${x.day} ${x.position}`), ["Jueves Merchan"]);
});
