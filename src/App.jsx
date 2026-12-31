import { useCallback, useEffect, useRef, useState } from "react";
import { ChartNoAxesColumn, CalendarDays, ChevronLeft, ChevronRight, Download, SlidersHorizontal, Sparkles, Table2, Undo2, Upload, Users } from "lucide-react";
import logo from "./assets/logo.png";
import { useCuadrante } from "./lib/useCuadrante.js";
import { changeWeek, normalizeData } from "./lib/data.js";
import { addDays } from "./lib/time.js";
import { weekLabel } from "./lib/describe.js";
import { adjust, generate, setSlot } from "./lib/actions.js";
import { diffSchedules } from "./lib/engine.js";
import { Assistant } from "./components/Assistant.jsx";
import { Dialog } from "./components/ui.jsx";
import { WeekView } from "./views/WeekView.jsx";
import { ScheduleView } from "./views/ScheduleView.jsx";
import { HistoryView } from "./views/HistoryView.jsx";
import { inClaude, saveFile } from "./lib/host.js";
import { TeamView } from "./views/TeamView.jsx";
import { RulesView } from "./views/RulesView.jsx";

const VIEWS = [["semana", "Semana", CalendarDays], ["cuadrante", "Cuadrante", Table2], ["equipo", "Equipo", Users], ["historial", "Historial", ChartNoAxesColumn], ["reglas", "Reglas", SlidersHorizontal]];

export default function App() {
  const { data: d, update, undo, canUndo, saveError, current } = useCuadrante();
  const [view, setView] = useState("semana");
  const [assistant, setAssistant] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState(null);
  const file = useRef(null);
  const started = useRef(false);

  const notify = useCallback((text, withUndo = false) => setToast({ text, withUndo, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.withUndo ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (d && !started.current) { started.current = true; if (d.schedule) setView("cuadrante"); }
  }, [d]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  if (!d) return <div className="shell"><p className="main muted">Cargando…</p></div>;

  const reportDiff = (before, after) => {
    const n = diffSchedules(before.schedule, after.schedule).length;
    notify(n === 0 ? "No ha hecho falta mover a nadie." : n === 1 ? "1 cambio en el cuadrante." : `${n} cambios en el cuadrante.`, n > 0);
  };
  const onAdjust = () => { const before = current.current; reportDiff(before, update(adjust)); };
  const onGenerate = () => {
    const run = () => { update(generate); setView("cuadrante"); notify("Cuadrante generado.", true); };
    if (!d.schedule) { run(); return; }
    setDialog({ title: "Ya hay un cuadrante", text: "Rehacerlo reparte toda la semana otra vez y solo respeta lo que hayas fijado. Ajustar mueve únicamente lo necesario.", actions: [{ label: "Rehacer todo", run }, { label: "Ajustar lo mínimo", primary: true, run: () => { onAdjust(); setView("cuadrante"); } }] });
  };
  const slotActions = {
    assign: (day, i, personId) => update((x) => setSlot(x, day, i, { personId, pinned: false })),
    pin: (day, i, pinned) => update((x) => setSlot(x, day, i, { pinned })),
    solve: (day, slot) => { const before = current.current; reportDiff(before, update((x) => adjust(x, [{ day, position: slot.position, personId: slot.personId, startTime: slot.startTime, endTime: slot.endTime, startTime2: slot.startTime2, endTime2: slot.endTime2 }]))); },
  };
  // Al teclear una fecha llegan años a medias ("0002"): se ignoran.
  const go = (date) => { if (date >= "2020") update((x) => changeWeek(x, date)); };

  const step = (n) => go(d.weekStartDate ? addDays(d.weekStartDate, n) : new Date().toLocaleDateString("sv-SE"));

  const exportConfig = () => saveFile(`cuadrante-${d.weekStartDate || "copia"}.json`, JSON.stringify(d, null, 2), "application/json")
    .then(() => notify("Copia descargada."), () => notify("No se ha descargado la copia."));
  const importConfig = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    let next;
    try { next = normalizeData(JSON.parse(await f.text())); } catch { notify("Ese archivo no es una copia del cuadrante."); return; }
    const run = () => { update(() => next); setView(next.schedule ? "cuadrante" : "semana"); notify("Copia importada.", true); };
    if (!d.staff.length) { run(); return; }
    setDialog({ title: "¿Sustituir lo que hay?", text: `La copia trae ${next.staff.length} personas y reemplaza equipo, reglas y semanas de este navegador. Puedes deshacerlo.`, actions: [{ label: "Importar", primary: true, run }] });
  };

  const props = { d, update, ask: setDialog, notify, onGenerate, onAdjust, actions: slotActions, openAssistant: () => setAssistant(true), goWeek: () => setView("semana"), onImport: () => file.current.click() };
  return (
    <div className={`shell ${assistant ? "with-assistant" : ""}`}>
      <nav className="nav" aria-label="Secciones">
        <img className="nav-logo" src={logo} alt="Cuadrante" />
        {VIEWS.map(([id, label, Icon]) => <button key={id} aria-current={view === id ? "page" : undefined} onClick={() => { setView(id); window.scrollTo(0, 0); }}><Icon size={18} />{label}</button>)}
        <div className="nav-foot">
          <button onClick={() => file.current.click()}><Upload size={16} /> Importar copia</button>
          <button onClick={exportConfig}><Download size={16} /> Exportar copia</button>
        </div>
      </nav>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={importConfig} />

      <main className="main">
        <header className="topbar">
          <div className="week">
            <button className="icon-btn" aria-label="Semana anterior" onClick={() => step(-7)}><ChevronLeft size={20} /></button>
            <label className="week-label num">{weekLabel(d.weekStartDate)}<input type="date" aria-label="Ir a una fecha" value={d.weekStartDate} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* el navegador abre el suyo */ } }} onChange={(e) => go(e.target.value)} /></label>
            <button className="icon-btn" aria-label="Semana siguiente" onClick={() => step(7)}><ChevronRight size={20} /></button>
          </div>
          <div className="topbar-actions">
            <button className="btn btn-quiet" aria-label="Deshacer" disabled={!canUndo} onClick={undo}><Undo2 size={17} /><span>Deshacer</span></button>
            <button className="btn" aria-expanded={assistant} onClick={() => setAssistant(!assistant)}><Sparkles size={17} className="spark" /> Asistente</button>
          </div>
        </header>
        {inClaude && <div className="notice" style={{ marginBottom: 16 }}><div><b>Vista previa.</b> La IA funciona con tu cuenta de Claude. Lo que guardes aquí se queda en este navegador: exporta una copia para llevártelo.</div></div>}
        {saveError && <div className="notice notice-danger" style={{ marginBottom: 16 }}><div>No se está guardando en este navegador. Exporta una copia antes de cerrar.</div></div>}
        {view === "semana" && <WeekView {...props} />}
        {view === "cuadrante" && <ScheduleView {...props} />}
        {view === "equipo" && <TeamView {...props} />}
        {view === "historial" && <HistoryView {...props} />}
        {view === "reglas" && <RulesView {...props} />}
        <div className="only-mobile row" style={{ marginTop: 24 }}><button className="btn btn-quiet btn-sm" onClick={() => file.current.click()}><Upload size={15} /> Importar copia</button> <button className="btn btn-quiet btn-sm" onClick={exportConfig}><Download size={15} /> Exportar copia</button></div>
      </main>

      <Assistant open={assistant} onClose={() => setAssistant(false)} data={d} update={update} onApplied={(schedule) => { if (schedule) setView("cuadrante"); notify("Cambios aplicados.", true); }} />
      <Dialog ask={dialog} onClose={() => setDialog(null)} />
      {toast && <div className="toast" role="status">{toast.text}{toast.withUndo && <button onClick={() => { undo(); setToast(null); }}>Deshacer</button>}</div>}
    </div>
  );
}
