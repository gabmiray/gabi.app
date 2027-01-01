import { runTool, snapshot, toolDefinitions } from "./assistantTools.js";

const MAX_TURNS = 16;

export class AssistantError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function askServer(messages, password) {
  let res;
  try {
    res = await fetch("/api/assistant", { method: "POST", headers: { "content-type": "application/json", "x-app-password": encodeURIComponent(password) }, body: JSON.stringify({ messages }) });
  } catch { throw new AssistantError("No hay conexión con el servidor.", 0); }
  if (res.status === 413) throw new AssistantError("Hay demasiadas capturas en esta conversación. Empieza una nueva.", 413);
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new AssistantError(body?.error || "La IA no está disponible. Solo funciona con la app desplegada en Vercel.", res.status);
  return body;
}

const stateBlock = (draft) => `<estado hoy="${new Date().toLocaleDateString("sv-SE")}">\n${JSON.stringify(snapshot(draft))}\n</estado>`;
const fileBlock = (f) => (f.type === "application/pdf"
  ? { type: "document", source: { type: "base64", media_type: f.type, data: f.data } }
  : { type: "image", source: { type: "base64", media_type: f.type, data: f.data } });

const CLAUDE_ERRORS = {
  not_granted: "No has dado permiso para usar Claude en esta página. Recárgala para que te lo pida otra vez.",
  sampling_disabled: "Claude no está disponible en esta cuenta.",
  rate_limited: "Has llegado al límite de uso por ahora. Prueba dentro de un rato.",
  image_rejected: "No se ha podido usar alguna captura. Prueba con otra en PNG o JPG.",
  images_unavailable: "Aquí no se pueden enviar capturas. Pega el texto.",
  refused: "La IA no ha podido responder a esa petición. Prueba a escribirla de otra forma.",
};

// En la vista previa dentro de Claude: misma lógica, pero responde la cuenta de quien abre la página.
// Se ofrece una sola herramienta que acepta varios pasos, porque ahí hay límite de herramientas y de rondas.
const ACTIONS = toolDefinitions.map((t) => `- ${t.name}: ${t.description}\n  datos: ${JSON.stringify(t.input_schema)}`).join("\n");
const STEPS = { type: "array", description: "Acciones en el orden en que deben ejecutarse", items: { type: "object", properties: { accion: { type: "string", enum: toolDefinitions.map((t) => t.name) }, datos: { type: "object", description: "Datos de la acción" } }, required: ["accion"] } };
const MAX_ROUNDS = 6;

export async function runInClaude({ messages, draft, text, files = [], onStep, prompt }) {
  const sample = await window.claude.use("sample");
  if (!sample) throw new AssistantError("La IA no está disponible en esta vista. Abre el enlace en claude.ai desde el navegador, con tu sesión iniciada.", 0);
  const start = draft;
  const said = text || "Aquí tienes la información de la semana.";
  const images = files.map((f) => new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: f.type }));
  const options = { cache: false, ...(images.length ? { images } : {}) };
  const turns = (how) => [{ role: "user", content: `${prompt}\n\n${how}\n\nAcciones disponibles:\n${ACTIONS}\n\n${stateBlock(draft)}` }, ...messages.slice(-12), { role: "user", content: said }];
  const runSteps = (steps) => (Array.isArray(steps) ? steps : []).map((x) => {
    onStep?.(x?.accion);
    const r = runTool(draft, x?.accion, x?.datos);
    draft = r.draft;
    return { accion: x?.accion, [r.isError ? "error" : "resultado"]: r.content };
  });
  const withTool = async () => {
    const r = await sample(turns("Para hacer algo usa la herramienta usar_app. Mete en una sola llamada todos los pasos que puedas."), {
      ...options,
      tools: [{ name: "usar_app", description: "Ejecuta en orden una o varias acciones de la app del cuadrante sobre el borrador y devuelve el resultado de cada una.", inputSchema: { type: "object", properties: { pasos: STEPS }, required: ["pasos"] }, execute: (input) => runSteps(input?.pasos) }],
    });
    return r.text + (r.truncated ? "\n\n(La respuesta se ha cortado. Pídelo en partes.)" : "");
  };
  // Si las herramientas no van en esta vista, la IA escribe los pasos como texto y la app los ejecuta.
  const withText = async () => {
    const list = turns('Responde siempre y solo con un JSON: {"pasos":[{"accion":"...","datos":{}}],"mensaje":"..."}. La app ejecutará los pasos y te devolverá los resultados. Mete todos los que puedas a la vez. Cuando no quede nada por hacer, deja pasos vacío y escribe en mensaje la respuesta para la persona.');
    let last = "";
    for (let i = 0; i < MAX_ROUNDS; i++) {
      const r = await sample.json(list, options);
      last = typeof r?.mensaje === "string" ? r.mensaje : last;
      if (!Array.isArray(r?.pasos) || !r.pasos.length) break;
      list.push({ role: "assistant", content: JSON.stringify(r) }, { role: "user", content: `Resultados:\n${JSON.stringify(runSteps(r.pasos))}` });
    }
    return last || "Hecho.";
  };
  const fail = (e) => {
    console.error("sample", e?.code, e?.message);
    if (CLAUDE_ERRORS[e?.code]) return new AssistantError(CLAUDE_ERRORS[e.code], 200);
    return new AssistantError(`La IA no ha podido terminar. Motivo: ${e?.code || "desconocido"}${e?.message ? ` (${String(e.message).slice(0, 200)})` : ""}.`, 200);
  };
  const cut = () => "La IA se ha cortado antes de terminar de explicarse, pero estos cambios sí están preparados. Revísalos antes de aplicarlos.";
  let reply;
  try { reply = await withTool(); } catch (e) {
    if (draft !== start) reply = [e?.text, cut()].filter(Boolean).join("\n\n");
    else if (CLAUDE_ERRORS[e?.code]) throw fail(e);
    else {
      console.warn("sample con herramientas", e?.code, e?.message);
      try { reply = await withText(); } catch (e2) {
        if (draft === start) throw fail(e2);
        reply = cut();
      }
    }
  }
  return { messages: [...messages, { role: "user", content: files.length ? `${said}\n(Adjuntó ${files.length} captura(s))` : said }, { role: "assistant", content: reply }], draft, reply };
}

// Una petición del usuario: la IA encadena herramientas sobre el borrador hasta terminar.
export async function runConversation({ messages, draft, text, files = [], includeState, password, onStep, ask = askServer }) {
  const content = [
    ...files.map(fileBlock),
    ...(includeState ? [{ type: "text", text: stateBlock(draft) }] : []),
    { type: "text", text: text || "Aquí tienes la información de la semana." },
  ];
  const history = [...messages, { role: "user", content }];
  for (let i = 0; i < MAX_TURNS; i++) {
    const reply = await ask(history, password);
    if (reply.stop_reason === "refusal") throw new AssistantError("La IA no ha podido responder a esa petición. Prueba a escribirla de otra forma.", 200);
    if (reply.stop_reason === "max_tokens") throw new AssistantError("La respuesta era demasiado larga. Pídelo en partes más pequeñas.", 200);
    history.push({ role: "assistant", content: reply.content });
    const calls = reply.content.filter((b) => b.type === "tool_use");
    if (reply.stop_reason !== "tool_use" || !calls.length) {
      return { messages: history, draft, reply: reply.content.filter((b) => b.type === "text").map((b) => b.text).join("\n\n").trim() || "Hecho." };
    }
    history.push({ role: "user", content: calls.map((c) => {
      onStep?.(c.name);
      const r = runTool(draft, c.name, c.input);
      draft = r.draft;
      return { type: "tool_result", tool_use_id: c.id, content: r.content, ...(r.isError ? { is_error: true } : {}) };
    }) });
  }
  throw new AssistantError("La petición necesitaba demasiados pasos. Divídela en partes.", 200);
}
