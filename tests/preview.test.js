import test from "node:test";
import assert from "node:assert/strict";
import { runInClaude } from "../src/lib/assistantClient.js";
import { sample as data } from "./fixture.js";

const open = { accion: "abrir_semana", datos: { fecha: "2027-01-13" } };
const ask = (fn, json) => {
  globalThis.window = { claude: { use: async () => Object.assign(fn, { json }) } };
  return runInClaude({ messages: [], draft: data(), text: "abre la semana siguiente", prompt: "P" });
};
const fails = (code) => async () => { throw { code, message: "detalle" }; };

test("vista previa: una sola herramienta con varios pasos", async () => {
  const r = await ask(async (turns, o) => {
    assert.equal(o.tools.length, 1);
    assert.ok(JSON.stringify(o.tools[0].inputSchema).length < 4096);
    const out = o.tools[0].execute({ pasos: [open, { accion: "no_existe" }] });
    assert.ok(out[0].resultado && out[1].error);
    return { text: "Listo", truncated: false };
  });
  assert.equal(r.draft.weekStartDate, "2027-01-11");
  assert.equal(r.reply, "Listo");
});

test("vista previa: si las herramientas fallan, sigue por texto", async () => {
  const replies = [{ pasos: [open], mensaje: "" }, { pasos: [], mensaje: "Hecho así" }];
  const r = await ask(fails("invalid_request"), async (turns) => { assert.equal(turns.at(-1).role, "user"); return replies.shift(); });
  assert.equal(r.draft.weekStartDate, "2027-01-11");
  assert.equal(r.reply, "Hecho así");
});

test("vista previa: no se pierde lo hecho si se corta, y se ve el motivo si no hay nada", async () => {
  const r = await ask(async (t, o) => { o.tools[0].execute({ pasos: [open] }); throw { code: "upstream_error" }; });
  assert.equal(r.draft.weekStartDate, "2027-01-11");
  assert.match(r.reply, /se ha cortado/);
  await assert.rejects(ask(fails("upstream_error"), fails("upstream_error")), /upstream_error \(detalle\)/);
  await assert.rejects(ask(fails("rate_limited"), () => assert.fail("no debe reintentar")), /límite de uso/);
});
