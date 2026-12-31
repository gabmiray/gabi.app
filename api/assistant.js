// Puente entre la app y Claude. La clave vive solo aquí, en el servidor.
import { createHash, timingSafeEqual } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { toolDefinitions } from "../src/lib/assistantTools.js";
import { SYSTEM } from "../src/lib/assistantPrompt.js";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-6";
const MAX_MESSAGES = 120;

const digest = (s) => createHash("sha256").update(String(s)).digest();
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

function decode(v) {
  try { return decodeURIComponent(v || ""); } catch { return ""; }
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  const fail = (status, error) => res.status(status).json({ error });
  if (req.method !== "POST") return fail(405, "Método no permitido.");
  if (!process.env.APP_PASSWORD || !process.env.ANTHROPIC_API_KEY) return fail(503, "Falta configurar la IA en Vercel: APP_PASSWORD y ANTHROPIC_API_KEY.");
  if (!timingSafeEqual(digest(decode(req.headers["x-app-password"])), digest(process.env.APP_PASSWORD))) {
    await wait(800);
    return fail(401, "Contraseña incorrecta.");
  }
  const messages = req.body?.messages;
  if (!Array.isArray(messages) || !messages.length || !messages.every((m) => m && ["user", "assistant"].includes(m.role) && m.content)) return fail(400, "Petición no válida.");
  if (messages.length > MAX_MESSAGES) return fail(400, "La conversación es muy larga. Empieza una nueva.");

  try {
    const client = new Anthropic({ timeout: 110_000, maxRetries: 1 });
    const reply = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
      // Si el modelo principal rechaza por error una petición, la atiende otro.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      tools: toolDefinitions,
      messages,
    });
    return res.status(200).json({ content: reply.content, stop_reason: reply.stop_reason });
  } catch (e) {
    console.error("assistant", e?.status, e?.message);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return fail(502, "La clave de Anthropic no es válida o no tiene permiso.");
    if (e instanceof Anthropic.RateLimitError) return fail(429, "Demasiadas peticiones seguidas. Espera un minuto.");
    if (e instanceof Anthropic.BadRequestError) return fail(502, /credit|billing/i.test(e.message) ? "La cuenta de Anthropic no tiene saldo." : "La IA ha rechazado la petición. Empieza una conversación nueva.");
    if (e instanceof Anthropic.APIConnectionError) return fail(504, "La IA ha tardado demasiado. Inténtalo otra vez.");
    return fail(502, "La IA no responde ahora mismo. Inténtalo en un momento.");
  }
}
