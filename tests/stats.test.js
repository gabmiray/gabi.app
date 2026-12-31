import test from "node:test";
import assert from "node:assert/strict";
import { changeWeek, normalizeData, settle } from "../src/lib/data.js";
import { monthsOf, records, report } from "../src/lib/stats.js";
import { runTool, toolDefinitions } from "../src/lib/assistantTools.js";
import { sample } from "./fixture.js";

const slot = (position, personId) => ({ position, personId, hours: 1, startTime: "19:00", endTime: "20:00" });
const base = () => { const d = sample(); return settle(d, { ...d, schedule: { assignmentsByDay: { Jueves: [slot("Club", "s1"), slot("Puerta", "s2")], Domingo: [slot("Platea Par", "s1")] } } }); };
const get = (d, period, id, split) => report(d, records(d), period, split).people.find((p) => p.id === id);

test("agrupa la sala y separa el resto, por meses", () => {
  const d = base();
  assert.deepEqual(get(d, "2027-01", "s1").counts, { Sala: 2 });
  assert.deepEqual(get(d, "2027-01", "s1", true).counts, { Club: 1, "Platea Par": 1 });
  assert.equal(get(d, "2027-01", "s2").counts.Puerta, 1);
  assert.equal(get(d, "2026", "s1").total, 0);
});

test("se conserva al cambiar de semana y desaparece al vaciarla", () => {
  const d = base();
  assert.equal(get(changeWeek(d, "2027-01-11"), "2027", "s1").total, 2);
  assert.equal(get(settle(d, { ...d, schedule: null }), "2027", "s1").total, 0);
  assert.equal(get(normalizeData(JSON.parse(JSON.stringify(d))), "2027", "s1").total, 2);
});

test("aprovecha los totales de la versión anterior sin contar dos veces la misma semana", () => {
  const d = { ...base(), positionHistory: { "2026-11-30": { s1: { Club: 2 } }, "2026-12-03": { s1: { Club: 2 } }, "2027-01-04": { s1: { Club: 9 } } } };
  assert.equal(get(d, "", "s1").total, 4);
  assert.deepEqual(monthsOf(records(d)), ["2027-01", "2026-12"]);
});

test("la IA apunta cuadrantes antiguos y avisa de lo que no reconoce", () => {
  const d = base();
  const r = runTool(d, "registrar_historial", { dias: [{ fecha: "2026-10-08", turnos: [{ persona: "Persona s3", puesto: "Anfiteatro" }, { persona: "Fulano", puesto: "Club" }] }] });
  assert.ok(!r.isError, r.content);
  assert.equal(JSON.parse(r.content).no_reconocidos.length, 1);
  assert.equal(get(r.draft, "2026-10", "s3").counts.Sala, 1);
  assert.equal(r.draft.schedule, d.schedule);
  assert.ok(runTool(d, "registrar_historial", { dias: [{ fecha: "2027-01-07", turnos: [] }] }).isError);
});

test("la IA añade externos con puestos fijos", () => {
  const r = runTool(sample(), "personal_externo", { persona: "Externa N", crear: true, externo: true, puestos_fijos: [{ puesto: "Merchan", dias: ["Jueves"] }] });
  assert.ok(!r.isError, r.content);
  const p = runTool(r.draft, "preparar_turnos", {}).draft;
  assert.ok(p.needs.some((n) => n.day === "Jueves" && n.position === "Merchan" && n.forId));
  assert.ok(runTool(sample(), "personal_externo", { persona: "Externa N", externo: true }).isError);
});

test("las herramientas caben en los límites de la vista previa", () => {
  toolDefinitions.forEach((t) => {
    assert.ok(Buffer.byteLength(t.description) <= 1024, t.name);
    assert.ok(JSON.stringify(t.input_schema).length <= 4096, t.name);
  });
});
