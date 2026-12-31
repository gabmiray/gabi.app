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
export async function runInClaude({ messages, draft, text, files = [], onStep, prompt }) {
  const sample = await window.claude.use("sample");
  if (!sample) throw new AssistantError("La IA no está disponible en esta vista.", 0);
  const said = text || "Aquí tienes la información de la semana.";
  const tools = toolDefinitions.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema, execute: (input) => {
    onStep?.(t.name);
    const r = runTool(draft, t.name, input);
    draft = r.draft;
    if (r.isError) throw new Error(r.content);
    return r.content;
  } }));
  const images = files.map((f) => new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: f.type }));
  try {
    const r = await sample([{ role: "user", content: `${prompt}\n\n${stateBlock(draft)}` }, ...messages.slice(-12), { role: "user", content: said }], { tools, cache: false, ...(images.length ? { images } : {}) });
    const reply = r.text + (r.truncated ? "\n\n(La respuesta se ha cortado. Pídelo en partes.)" : "");
    return { messages: [...messages, { role: "user", content: files.length ? `${said}\n(Adjuntó ${files.length} captura(s))` : said }, { role: "assistant", content: r.text }], draft, reply };
  } catch (e) {
    console.error("sample", e?.code, e?.message);
    throw new AssistantError(CLAUDE_ERRORS[e?.code] || "La IA no ha terminado. Inténtalo otra vez.", 200);
  }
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
