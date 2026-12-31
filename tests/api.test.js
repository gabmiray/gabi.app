import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import handler from "../api/assistant.js";

function call({ method = "POST", password = "clave ñ", body = { messages: [{ role: "user", content: "hola" }] } } = {}) {
  return new Promise((resolve) => {
    const res = { setHeader() {}, status(s) { this.code = s; return this; }, json(b) { resolve({ status: this.code, body: b }); } };
    handler({ method, headers: { "x-app-password": encodeURIComponent(password) }, body }, res);
  });
}

test("sin configurar o sin contraseña correcta no se llega a la IA", async () => {
  delete process.env.APP_PASSWORD;
  assert.equal((await call()).status, 503);
  process.env.APP_PASSWORD = "clave ñ";
  process.env.ANTHROPIC_API_KEY = "prueba";
  assert.equal((await call({ method: "GET" })).status, 405);
  assert.equal((await call({ password: "otra" })).status, 401);
  assert.equal((await call({ body: {} })).status, 400);
  assert.equal((await call({ body: { messages: [{ role: "system", content: "x" }] } })).status, 400);
});

test("reenvía la conversación con instrucciones y herramientas, y traduce los errores", async (t) => {
  let sent, headers, status = 200;
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; }).on("end", () => {
      sent = JSON.parse(raw); headers = req.headers;
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(status === 200 ? { id: "m", type: "message", role: "assistant", content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: {} } : { type: "error", error: { type: "authentication_error", message: "x" } }));
    });
  });
  await new Promise((r) => { server.listen(0, r); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.NO_PROXY = "127.0.0.1";
  const ok = await call();
  assert.deepEqual(ok, { status: 200, body: { content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" } });
  assert.equal(headers.authorization, "Bearer prueba");
  assert.ok(sent.system[0].text.includes("cuadrante") && sent.tools.length === 11);
  status = 401;
  assert.equal((await call()).status, 502);
});
