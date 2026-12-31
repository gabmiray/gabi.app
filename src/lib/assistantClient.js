import { runTool, snapshot } from "./assistantTools.js";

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

// Una petición del usuario: la IA encadena herramientas sobre el borrador hasta terminar.
export async function runConversation({ messages, draft, text, images = [], includeState, password, onStep, ask = askServer }) {
  const today = new Date().toLocaleDateString("sv-SE");
  const content = [
    ...images.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
    ...(includeState ? [{ type: "text", text: `<estado hoy="${today}">\n${JSON.stringify(snapshot(draft))}\n</estado>` }] : []),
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
