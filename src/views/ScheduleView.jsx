import { useState } from "react";
import { LayoutGrid, Printer, RefreshCw, Table2, Wand2 } from "lucide-react";
import { DAYS } from "../lib/time.js";
import { colorOf } from "../lib/colors.js";
import { pendingChanges, weekLabel } from "../lib/describe.js";
import { printHtml } from "../lib/print.js";
import { HoursList, Matrix, PrintSheet, SlotEditor, freeOn } from "../components/Matrix.jsx";
import { NamePill } from "../components/ui.jsx";

const STATUS = { ok: "Equilibrado", bajo: "Por debajo", sobre: "Por encima", "sobre-max": "Supera su máximo", coord: "Coordina" };
const quarter = (n) => Math.round(n * 4) / 4;

function Hours({ d }) {
  const top = Math.max(1, ...d.schedule.summary.map((s) => Math.max(s.assigned, s.max || 0)));
  return (
    <section className="panel panel-pad">
      <div className="panel-head"><div><h2>Horas por persona</h2><p className="muted">La marca negra es su reparto justo: las horas que le tocan según su objetivo.</p></div></div>
      <div className="hours">
        {[...d.schedule.summary].sort((a, b) => b.diff - a.diff).map((s) => (
          <div className="hour" key={s.id} title={`Objetivo ${s.target} h, máximo ${s.max} h`}>
            <span className="dot" style={{ background: colorOf(d.staff.find((x) => x.id === s.id)).bg }} />
            <span className="hour-name">{s.name}</span>
            <span className="num">{s.assigned} h <span className={`tag tag-${s.status}`}>{s.status === "ok" ? "OK" : s.status === "sobre-max" ? `máx. ${s.max}` : s.status === "coord" ? STATUS.coord : `${s.diff > 0 ? "+" : "−"}${quarter(Math.abs(s.diff))}`}</span></span>
            <span className="bar"><i className={s.status === "sobre-max" ? "over" : ""} style={{ width: `${(100 * s.assigned) / top}%` }} /><b style={{ left: `${Math.min(99, (100 * s.goal) / top)}%` }} /></span>
          </div>
        ))}
      </div>
      <details style={{ marginTop: 12 }}>
        <summary className="muted" style={{ cursor: "pointer" }}>Ver como tabla</summary>
        <div className="table-wrap">
          <table className="table num">
            <thead><tr><th>Nombre</th><th>Objetivo</th><th>Reparto justo</th><th>Asignadas</th><th>Diferencia</th><th>Estado</th></tr></thead>
            <tbody>{d.schedule.summary.map((s) => <tr key={s.id}><td>{s.name}</td><td>{s.target} h</td><td>{quarter(s.goal)} h</td><td>{s.assigned} h</td><td>{s.diff > 0 && "+"}{quarter(s.diff)} h</td><td><span className={`tag tag-${s.status}`}>{STATUS[s.status]}</span></td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

export function ScheduleView({ d, update, actions, onGenerate, onAdjust, goWeek, notify }) {
  const daysWith = d.schedule ? DAYS.filter((x) => d.schedule.assignmentsByDay[x].length) : [];
  const [picked, setDay] = useState(null);
  if (!d.schedule) {
    return (
      <div className="panel empty">
        <Table2 size={30} /><h2>Esta semana no tiene cuadrante</h2>
        <p>{d.needs.length ? "Los turnos están listos. Genera el reparto y luego ajusta lo que quieras." : "Primero indica las funciones y prepara los turnos."}</p>
        {d.needs.length ? <button className="btn btn-primary" onClick={onGenerate}><Wand2 size={16} /> Generar cuadrante</button> : <button className="btn btn-primary" onClick={goWeek}>Ir a la semana</button>}
      </div>
    );
  }
  const day = daysWith.includes(picked) ? picked : daysWith[0];
  const { uncovered, zeroHours } = d.schedule;
  const title = weekLabel(d.weekStartDate);
  const extra = day ? freeOn(d, day) : [];
  const exportPdf = async () => {
    try {
      const { renderToStaticMarkup } = await import("react-dom/server");
      await printHtml(renderToStaticMarkup(<PrintSheet d={d} title={title} />), `Cuadrante ${title}`);
    } catch { notify("No se ha podido preparar la hoja."); }
  };
  return (
    <div className="stack">
      <div className="view-head">
        <div className="row"><h1>Cuadrante</h1>
          <div className="segmented" role="group" aria-label="Vista">
            <button aria-pressed={d.viewMode === "matrix"} onClick={() => update((x) => ({ ...x, viewMode: "matrix" }))}><Table2 size={15} /> Semana</button>
            <button aria-pressed={d.viewMode === "cards"} onClick={() => update((x) => ({ ...x, viewMode: "cards" }))}><LayoutGrid size={15} /> Por día</button>
          </div>
        </div>
        <div className="row"><button className="btn" onClick={exportPdf}><Printer size={16} /> PDF</button><button className="btn" onClick={onGenerate}><Wand2 size={16} /> Generar</button></div>
      </div>

      {pendingChanges(d) && <div className="notice notice-warn"><div>Has cambiado turnos o ausencias y el cuadrante aún no lo recoge.</div><button className="btn btn-sm" onClick={onAdjust}><RefreshCw size={14} /> Ajustar lo mínimo</button></div>}
      {uncovered.length > 0 && <div className="notice notice-danger"><div><b>{uncovered.length === 1 ? "1 turno sin cubrir" : `${uncovered.length} turnos sin cubrir`}</b><ul>{uncovered.map((u, i) => <li key={i}>{u.day}, {u.position} {u.startTime}. {u.why}.</li>)}</ul></div></div>}
      {zeroHours.length > 0 && <div className="notice"><div><b>Sin turno esta semana:</b> {zeroHours.join(", ")}.</div></div>}

      {d.viewMode === "matrix" ? (
        <div className="with-hours">
          <div className="panel sheet-panel"><div className="sheet sheet-scroll" tabIndex={0} role="region" aria-label="Tabla del cuadrante"><Matrix d={d} actions={actions} /></div></div>
          <aside className="panel sheet side-hours" aria-label="Horas de la semana por persona"><HoursList d={d} /></aside>
        </div>
      ) : (
        <div className="stack">
          <div className="row"><div className="segmented" role="group" aria-label="Día" style={{ flexWrap: "wrap" }}>{daysWith.map((x) => <button key={x} aria-pressed={x === day} onClick={() => setDay(x)}>{x}</button>)}</div></div>
          <div className="slot-grid sheet">{(d.schedule.assignmentsByDay[day] || []).map((s, index) => <div className="panel slot" key={index}><div className="slot-head">{s.position}</div><SlotEditor d={d} day={day} slot={{ ...s, index }} actions={actions} /></div>)}</div>
          {extra.length > 0 && <div><p className="label">Personal extra este día ({extra.length})</p>{extra.map((s) => <NamePill key={s.id} person={s} />)}</div>}
        </div>
      )}
      <Hours d={d} />
    </div>
  );
}
