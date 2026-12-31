import { useEffect, useRef, useState } from "react";
import { ImagePlus, KeyRound, MessageSquarePlus, SendHorizontal, Sparkles, X } from "lucide-react";
import { runConversation, runInClaude } from "../lib/assistantClient.js";
import { SYSTEM } from "../lib/assistantPrompt.js";
import { inClaude } from "../lib/host.js";
import { TOOL_LABELS } from "../lib/assistantTools.js";
import { describeChanges } from "../lib/describe.js";

const PASS_KEY = "ctb-ai-password";
const MAX_FILES = 5;
const MAX_PDF = 3_000_000;
const EXAMPLES = [
  "Te paso los aforos de la semana. Prepárame los turnos y el cuadrante.",
  "El miércoles falta quien lleva Barra Club. Cúbrelo moviendo lo mínimo.",
  "¿A qué hora entran barras, Oro y el resto cada día?",
];

// Reduce las capturas para que lleguen rápido y cuesten menos.
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return { type: "image/jpeg", data: canvas.toDataURL("image/jpeg", 0.85).split(",")[1] };
}

const readPdf = (file) => new Promise((resolve, reject) => {
  if (file.size > MAX_PDF) { reject(new Error("grande")); return; }
  const r = new FileReader();
  r.onload = () => resolve({ type: "application/pdf", name: file.name, data: r.result.split(",")[1] });
  r.onerror = reject;
  r.readAsDataURL(file);
});

const Preview = ({ f, alt }) => (f.type === "application/pdf" ? <span className="file">PDF · {f.name}</span> : <img src={`data:${f.type};base64,${f.data}`} alt={alt} />);

function Password({ onSave, wrong }) {
  const [v, setV] = useState("");
  return (
    <form className="stack" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v.trim()); }}>
      <KeyRound className="spark" size={22} />
      <p>{wrong ? "Esa contraseña no es correcta. Prueba otra vez." : "Escribe la contraseña del asistente. Es la que pusiste en Vercel como APP_PASSWORD."}</p>
      <input className="input" type="password" autoComplete="current-password" aria-label="Contraseña del asistente" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn btn-primary">Entrar</button>
    </form>
  );
}

function Group({ title, items, max = 8 }) {
  if (!items.length) return null;
  return <div><b>{title}</b><ul>{items.slice(0, max).map((x, i) => <li key={i}>{x}</li>)}{items.length > max && <li className="muted">y {items.length - max} más</li>}</ul></div>;
}

function Proposal({ base, draft, stale, onApply, onDiscard }) {
  const c = describeChanges(base, draft);
  if (!c.any) return null;
  return (
    <div className="proposal">
      <div className="proposal-body">
        <h3>Cambios propuestos</h3>
        {c.week && <div>Se abre la semana <b>{c.week}</b>. La actual queda guardada.</div>}
        <Group title="Funciones" items={c.shows} max={14} />
        <Group title="Personas" items={c.people} />
        <Group title="Historial" items={c.log} />
        <Group title="Turnos nuevos" items={c.needs.added} max={6} />
        <Group title="Turnos que se quitan" items={c.needs.removed} max={6} />
        {c.fresh && <div><b>Cuadrante nuevo</b> con {c.total} turnos repartidos.</div>}
        <Group title={c.schedule.length === 1 ? "1 cambio en el cuadrante" : `${c.schedule.length} cambios en el cuadrante`} max={40}
          items={c.schedule.map((x) => <>{x.day} · {x.position}: {x.before && <s>{x.before}</s>} {x.after ? <b>{x.after}</b> : "turno quitado"}{x.oldTime && ` (${x.oldTime} pasa a ${x.time})`}</>)} />
        {c.warnings.length > 0 && <div className="msg-error"><Group title="Revisa" items={c.warnings} /></div>}
        {stale && <div className="msg-error">Has cambiado algo a mano desde esta propuesta. Descártala y vuelve a pedirla.</div>}
      </div>
      <div className="proposal-actions"><button className="btn btn-primary" disabled={stale} onClick={onApply}>Aplicar</button><button className="btn btn-quiet" onClick={onDiscard}>Descartar</button></div>
    </div>
  );
}

export function Assistant({ open, onClose, data, update, onApplied }) {
  const [password, setPassword] = useState(() => (inClaude ? "claude" : localStorage.getItem(PASS_KEY) || ""));
  const [wrong, setWrong] = useState(false);
  const [chat, setChat] = useState([]);
  const [text, setText] = useState("");
  const [images, setImages] = useState([]);
  const [step, setStep] = useState(null);
  const [proposal, setProposal] = useState(null);
  const session = useRef({ messages: [], seen: null });
  const run = useRef(0);
  const end = useRef(null);
  const input = useRef(null);
  const picker = useRef(null);

  useEffect(() => { if (open) end.current?.scrollIntoView({ block: "end" }); }, [chat, step, proposal, open]);
  useEffect(() => { if (open && window.matchMedia("(min-width:861px)").matches) input.current?.focus(); }, [open]);

  const say = (m) => setChat((c) => [...c, m]);
  const addFiles = async (files) => {
    const picked = [...files].filter((f) => f.type.startsWith("image/") || (f.type === "application/pdf" && !inClaude));
    if (picked.length < files.length) say({ role: "error", text: inClaude ? "En la vista previa solo puedo leer imágenes. Haz una captura del PDF." : "Solo puedo leer imágenes y PDF." });
    const done = await Promise.allSettled(picked.map((f) => (f.type === "application/pdf" ? readPdf(f) : shrink(f))));
    if (done.some((x) => x.status === "rejected")) say({ role: "error", text: "No he podido abrir algún archivo. Prueba con una captura en PNG o JPG, o un PDF de menos de 3 MB." });
    setImages((prev) => [...prev, ...done.filter((x) => x.status === "fulfilled").map((x) => x.value)].slice(0, MAX_FILES));
  };
  const reset = () => { run.current++; session.current = { messages: [], seen: null }; setChat([]); setProposal(null); setStep(null); };

  const send = async () => {
    const asked = text.trim(), pics = images;
    if (step || (!asked && !pics.length)) return;
    const id = ++run.current;
    const base = proposal && proposal.base === data ? data : null;
    const draft = base ? proposal.draft : data;
    if (!base) setProposal(null);
    say({ role: "user", text: asked, images: pics });
    setText(""); setImages([]); setStep("Pensando");
    try {
      const r = await (inClaude ? runInClaude : runConversation)({ messages: session.current.messages, draft, text: asked, files: pics, password, prompt: SYSTEM, includeState: session.current.seen !== draft, onStep: (n) => run.current === id && setStep(TOOL_LABELS[n] || "Trabajando") });
      if (run.current !== id) return;
      session.current = { messages: r.messages, seen: r.draft };
      say({ role: "assistant", text: r.reply });
      setProposal(r.draft !== data ? { base: data, draft: r.draft } : null);
    } catch (e) {
      if (run.current !== id) return;
      setText(asked); setImages(pics);
      if (e.status === 401) { localStorage.removeItem(PASS_KEY); setPassword(""); setWrong(true); setChat((c) => c.slice(0, -1)); } else say({ role: "error", text: e.message });
    } finally { if (run.current === id) setStep(null); }
  };
  const apply = () => {
    const newWeek = proposal.draft.schedule && proposal.draft.schedule !== proposal.base.schedule;
    session.current.seen = update(() => proposal.draft);
    setProposal(null);
    onApplied(newWeek);
  };

  return (
    <aside className="assistant" hidden={!open} style={open ? undefined : { display: "none" }} aria-label="Asistente">
      <div className="assistant-head"><Sparkles className="spark" size={19} /><h2>Asistente</h2>
        {chat.length > 0 && <button className="icon-btn" title="Conversación nueva" aria-label="Conversación nueva" onClick={reset}><MessageSquarePlus size={18} /></button>}
        <button className="icon-btn" aria-label="Cerrar asistente" onClick={onClose}><X size={19} /></button>
      </div>
      <div className="chat" aria-live="polite">
        {!password ? <Password wrong={wrong} onSave={(p) => { localStorage.setItem(PASS_KEY, p); setPassword(p); setWrong(false); }} /> : (
          <>
            {!chat.length && <><p className="msg">Cuéntame la semana o pega una captura con los aforos o el calendario. También puedo leer cuadrantes antiguos para el historial. Te enseño los cambios antes de aplicarlos.</p><div className="examples">{EXAMPLES.map((x) => <button key={x} onClick={() => { setText(x); input.current?.focus(); }}>{x}</button>)}</div></>}
            {chat.map((m, i) => <div key={i} className={`msg msg-${m.role}`}>{m.images?.map((f, j) => <Preview key={j} f={f} alt="Captura enviada" />)}{m.text}</div>)}
            {step && <div className="thinking">{step}…</div>}
            {proposal && !step && <Proposal base={proposal.base} draft={proposal.draft} stale={proposal.base !== data} onApply={apply} onDiscard={() => setProposal(null)} />}
          </>
        )}
        <div ref={end} />
      </div>
      {password && (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
          {images.length > 0 && <div className="thumbs">{images.map((f, i) => <div className="thumb" key={i}><Preview f={f} alt={`Captura ${i + 1}`} /><button type="button" className="icon-btn" aria-label={`Quitar captura ${i + 1}`} onClick={() => setImages(images.filter((_, j) => j !== i))}><X size={13} /></button></div>)}</div>}
          <textarea ref={input} className="input" aria-label="Mensaje" placeholder="Escribe o pega una captura" value={text} onChange={(e) => setText(e.target.value)}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <div className="composer-row">
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => picker.current.click()}><ImagePlus size={16} /> Captura</button>
            <input ref={picker} type="file" accept={inClaude ? "image/*" : "image/*,application/pdf"} multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <button className="btn btn-primary btn-sm" disabled={!!step || (!text.trim() && !images.length)}><SendHorizontal size={15} /> Enviar</button>
          </div>
        </form>
      )}
    </aside>
  );
}
