import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_RULES, buildWeekNeeds, keyTimes, needsForDay } from "../src/lib/rules.js";
import { computeHours, fromMinutes, isoForDay, mondayOf, timeLabel } from "../src/lib/time.js";
import { sample, show } from "./fixture.js";

const no = { pedido: false, merchan: false };
const of = (day, shows, opts = no) => (position) => needsForDay(day, shows, opts, DEFAULT_RULES).filter((n) => n.position === position).map(timeLabel);

test("día de una función: puertas 1 h antes, barras 1 h 30 antes de puertas, oro 2 h antes", () => {
  const t = of("Jueves", [show("20:00", 400, 8)]);
  assert.deepEqual(t("Puerta"), ["19:00–20:15"]);
  assert.deepEqual(t("Barra Club"), ["17:30–22:00"]);
  assert.deepEqual(t("Butaca Oro"), ["18:00–23:00"]);
  assert.deepEqual(t("Barra Anfi"), ["19:00–22:00"]);
  assert.deepEqual(t("Merchan"), []);
});

test("con pedido las barras entran 2 h antes de puertas y aparece el turno de meter pedido", () => {
  const t = of("Miércoles", [show("19:00", 400, 12)], { ...no, pedido: true });
  assert.deepEqual(t("Barra Platea 1"), ["16:00–21:00"]);
  assert.deepEqual(t("Barra Anfi"), ["16:00–21:00"]);
  assert.deepEqual(t("Merchan"), ["17:15–19:15"]);
});

test("día doble: turnos partidos y segunda persona de oro, que sale una hora antes", () => {
  const t = of("Viernes", [show("21:00", 400, 14, 4), show("17:00", 400, 19, 6)]);
  assert.deepEqual(t("Puerta"), ["16:00–17:45 + 19:15–21:15"]);
  assert.deepEqual(t("Butaca Oro"), ["15:00–00:00", "15:00–23:00"]);
  assert.deepEqual(t("Club Xperience"), ["16:00–18:30 + 20:00–22:45"]);
});

test("aforo bajo quita Barra Anfi; sin oros no hay Butaca Oro; CX solo en la función vendida", () => {
  const t = of("Domingo", [show("16:00", 250, 0), show("20:00", 180, 0, 4)]);
  assert.deepEqual(t("Barra Anfi"), []);
  assert.deepEqual(t("Butaca Oro"), []);
  assert.deepEqual(t("Club Xperience"), ["19:00–21:45"]);
  assert.equal(of("Domingo", [show("16:00", 251, 0)])("Barra Anfi").length, 1);
});

test("si faltan aforo u oros se incluyen los puestos y se avisa", () => {
  const d = sample();
  d.shows["2027-01-07"] = [{ time: "20:00" }];
  const r = buildWeekNeeds(d);
  assert.ok(r.needs.some((n) => n.day === "Jueves" && n.position === "Barra Anfi"));
  assert.equal(r.needs.filter((n) => n.day === "Jueves" && n.position === "Butaca Oro").length, 1);
  assert.equal(r.warnings.filter((w) => w.startsWith("Jueves")).length, 2);
});

test("volver a preparar conserva los turnos añadidos a mano", () => {
  const d = sample();
  d.needs = [{ id: "m", day: "Jueves", position: "Inventario", startTime: "10:00", endTime: "12:00", count: 1, manual: true }, { id: "a", day: "Lunes", position: "Puerta", count: 1 }];
  const { needs } = buildWeekNeeds(d);
  assert.ok(needs.some((n) => n.id === "m"));
  assert.ok(!needs.some((n) => n.id === "a"));
});

test("horas clave y utilidades de tiempo", () => {
  assert.deepEqual(keyTimes([show("17:00", 300, 5), show("21:00", 300, 5)], no), { puertas: ["16:00", "20:00"], barras: "14:30", oro: "15:00" });
  assert.equal(computeHours("16:00", "00:00"), 8);
  assert.equal(fromMinutes(-30), "23:30");
  assert.equal(mondayOf("2027-01-10"), "2027-01-04");
  assert.equal(isoForDay("2027-03-22", "Domingo"), "2027-03-28");
});
