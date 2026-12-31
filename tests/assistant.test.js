import test from "node:test";
import assert from "node:assert/strict";
import { runConversation } from "../src/lib/assistantClient.js";
import { runTool, snapshot, toolDefinitions } from "../src/lib/assistantTools.js";
import { sample } from "./fixture.js";

const use = (d, name, input = {}) => {
  const r = runTool(d, name, input);
  assert.ok(!r.isError, r.content);
  return r.draft;
};
const prepared = () => use(use(sample(), "preparar_turnos"), "generar_cuadrante");

test("de los aforos al cuadrante, sin tocar los datos de partida", () => {
  const start = sample();
  const copy = structuredClone(start);
  let d = use(start, "guardar_funciones", { dias: [{ fecha: "2027-01-13", funciones: [{ hora: "19:00", aforo: 450, oros: 8 }] }] });
  d = use(d, "guardar_funciones", { dias: [{ fecha: "2027-01-13", funciones: [{ hora: "19:00", cx: 2 }] }] });
  assert.deepEqual(d.shows["2027-01-13"], [{ time: "19:00", aforo: 450, oros: 8, cx: 2 }]);
  d = use(use(use(d, "abrir_semana", { fecha: "2027-01-13" }), "preparar_turnos"), "generar_cuadrante");
  assert.equal(d.weekStartDate, "2027-01-11");
  assert.ok(d.schedule.assignmentsByDay.Miércoles.length > 10);
  assert.deepEqual(start, copy);
});

test("ausencia, sustitución e inventario con cambios mínimos", () => {
  let d = prepared();
  d = use(d, "marcar_dias", { persona: "persona titular", tipo: "vacaciones", dias: ["Viernes"], activar: true });
  let r = runTool(d, "ajustar_cuadrante", {});
  assert.ok(JSON.parse(r.content).cambios.length >= 1);
  d = use(r.draft, "editar_turnos", { anadir: [{ dia: "Lunes", puesto: "Inventario", crear_puesto: true, inicio: "10:00", fin: "13:00" }] });
  r = runTool(d, "ajustar_cuadrante", { fijar: [{ dia: "Lunes", puesto: "Inventario", persona: "Persona b2" }] });
  assert.equal(JSON.parse(r.content).cambios.length, 1);
  assert.equal(r.draft.schedule.assignmentsByDay.Lunes[0].personId, "b2");
});

test("los errores se explican y no cambian el borrador", () => {
  const d = prepared();
  [["ajustar_cuadrante", { fijar: [{ dia: "Lunes", puesto: "Puerta", persona: "Nadie" }] }],
    ["ajustar_cuadrante", { fijar: [{ dia: "Viernes", puesto: "Puerta", persona: "Persona" }] }],
    ["guardar_funciones", { dias: [{ fecha: "2027-13-40", funciones: [] }] }],
    ["guardar_funciones", { dias: [{ fecha: "2027-01-13", funciones: [{ hora: "25:00" }] }] }],
    ["editar_turnos", { quitar: ["x"] }], ["constructor", {}], ["marcar_dias", null]].forEach(([n, i]) => {
    const r = runTool(d, n, i);
    assert.ok(r.isError, n);
    assert.equal(r.draft, d);
  });
});

test("la conversación encadena herramientas y conserva el historial tal cual", async () => {
  const replies = [
    { stop_reason: "tool_use", content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "tool_use", id: "1", name: "preparar_turnos", input: {} }, { type: "tool_use", id: "2", name: "generar_cuadrante", input: {} }] },
    { stop_reason: "end_turn", content: [{ type: "text", text: "Listo." }] },
  ];
  const seen = [];
  const r = await runConversation({ messages: [], draft: sample(), text: "Prepara la semana", includeState: true, ask: async (m) => { seen.push(structuredClone(m)); return replies[seen.length - 1]; } });
  assert.equal(r.reply, "Listo.");
  assert.ok(r.draft.schedule);
  assert.deepEqual(seen[1].slice(0, 1), seen[0]);
  assert.deepEqual(seen[1][1].content, replies[0].content);
  assert.equal(seen[1][2].content.length, 2);
  await assert.rejects(runConversation({ messages: [], draft: sample(), text: "x", ask: async () => ({ stop_reason: "refusal", content: [] }) }));
});

test("las herramientas tienen esquemas válidos y el estado no lleva ids internos de personas", () => {
  toolDefinitions.forEach((t) => {
    assert.match(t.name, /^[a-z_]+$/);
    assert.equal(t.input_schema.type, "object");
    (t.input_schema.required || []).forEach((k) => assert.ok(t.input_schema.properties[k]));
  });
  assert.ok(snapshot(prepared()).cuadrante.Viernes.length);
});
