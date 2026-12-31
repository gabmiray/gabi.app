import { useState } from "react";
import { CalendarPlus, Check, Pencil, Plus, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { DAYS, TIME_RE, dateForDay, isoForDay, shiftHours, timeLabel, uid } from "../lib/time.js";
import { buildWeekNeeds, keyTimes, optionsFor } from "../lib/rules.js";
import { totalHours } from "../lib/describe.js";
import { NumberInput, Switch } from "../components/ui.jsx";

const byTime = (a, b) => a.time.localeCompare(b.time);

function DayCard({ day, d, update }) {
  const iso = isoForDay(d.weekStartDate, day);
  const shows = d.shows[iso] || [];
  const opts = optionsFor(d.dayOptions, iso, day);
  const times = keyTimes([...shows].sort(byTime), opts, d.timing);
  const setShows = (list, key) => update((x) => ({ ...x, shows: { ...x.shows, [iso]: list } }), key);
  const edit = (i, patch) => setShows(shows.map((s, j) => (j === i ? { ...s, ...patch } : s)), `show-${iso}-${i}-${Object.keys(patch)[0]}`);
  const setOpt = (k, v) => update((x) => ({ ...x, dayOptions: { ...x.dayOptions, [iso]: { ...x.dayOptions[iso], [k]: v } } }));
  const add = () => setShows([...shows, { time: shows.length ? "21:00" : "19:00" }]);
  return (
    <section className={`panel day ${shows.length ? "" : "day-off"}`} aria-label={day}>
      <div className="day-head">
        <h3>{day}<span>{dateForDay(d.weekStartDate, day)}</span></h3>
        <button className="btn btn-quiet btn-sm" onClick={add}><Plus size={15} /> Función</button>
      </div>
      {shows.map((s, i) => (
        <div className="show-row" key={i}>
          <label className="field">Hora<input type="time" className="input num" value={s.time} onChange={(e) => TIME_RE.test(e.target.value) && edit(i, { time: e.target.value })} /></label>
          <label className="field">Aforo<NumberInput allowEmpty value={s.aforo} onChange={(v) => edit(i, { aforo: v })} placeholder="?" /></label>
          <label className="field">Oros<NumberInput allowEmpty value={s.oros} onChange={(v) => edit(i, { oros: v })} placeholder="?" /></label>
          <label className="field">CX<NumberInput allowEmpty value={s.cx} onChange={(v) => edit(i, { cx: v })} placeholder="0" /></label>
          <button className="icon-btn" aria-label={`Quitar la función de las ${s.time} del ${day}`} onClick={() => setShows(shows.filter((_, j) => j !== i))}><X size={16} /></button>
          {s.note && <div className="show-note">{s.note}</div>}
        </div>
      ))}
      {shows.length > 0 && (
        <>
          <div className="row" style={{ gap: 18 }}>
            <Switch checked={opts.pedido} onChange={(v) => setOpt("pedido", v)}>Llega pedido</Switch>
            <label className="merchan">Merchan
              <select className="input" value={String(opts.merchan)} onChange={(e) => setOpt("merchan", { false: false, true: true, F2: "F2" }[e.target.value])}><option value="false">No lo cubrimos</option><option value="true">Lo cubrimos</option>{(shows.length > 1 || opts.merchan === "F2") && <option value="F2">Solo la 2ª función</option>}</select>
            </label>
          </div>
          <div className="day-times num">
            <span>Barras <b>{times.barras}</b></span>
            {times.oro && <span>Oro <b>{times.oro}</b></span>}
            <span>Puertas <b>{times.puertas.join(" y ")}</b></span>
          </div>
        </>
      )}
    </section>
  );
}

const blank = (d, day) => ({ day, position: d.positions[0] || "", startTime: "19:00", endTime: "22:00", startTime2: "", endTime2: "", count: 1, notes: "" });

function NeedForm({ d, initial, onSave, onCancel, isNew }) {
  const [n, setN] = useState(initial);
  const set = (k) => (e) => setN({ ...n, [k]: e.target.value });
  const split = !!(n.startTime2 || n.endTime2);
  const half = !!n.startTime2 !== !!n.endTime2 || !!n.startTime !== !!n.endTime;
  const hours = shiftHours(n);
  return (
    <form className="need-form" onSubmit={(e) => { e.preventDefault(); if (n.position && !half) onSave({ ...n, count: Math.max(1, Math.round(Number(n.count)) || 1), hoursPerShift: hours }); }}>
      {isNew && <label className="field">Día<select className="input" value={n.day} onChange={set("day")}>{DAYS.map((x) => <option key={x}>{x}</option>)}</select></label>}
      <label className="field">Puesto<select className="input" value={n.position} onChange={set("position")}>{[...new Set([...d.positions, n.position])].map((p) => <option key={p}>{p}</option>)}</select></label>
      <label className="field">Entra<input type="time" className="input" value={n.startTime} onChange={set("startTime")} /></label>
      <label className="field">Sale<input type="time" className="input" value={n.endTime} onChange={set("endTime")} /></label>
      {split && <label className="field">Vuelve a entrar<input type="time" className="input" value={n.startTime2} onChange={set("startTime2")} /></label>}
      {split && <label className="field">Sale<input type="time" className="input" value={n.endTime2} onChange={set("endTime2")} /></label>}
      <label className="field">Personas<input type="number" min="1" className="input" value={n.count} onChange={set("count")} /></label>
      <label className="field wide">Nota<input className="input" value={n.notes} onChange={set("notes")} placeholder="Ej: hace ropero al final" /></label>
      <Switch checked={split} onChange={(on) => setN({ ...n, startTime2: on ? n.endTime || "20:00" : "", endTime2: on ? "22:00" : "" })}>Turno partido</Switch>
      <div className="row"><span className="muted num">{hours} h</span><button className="btn btn-primary btn-sm" disabled={half}><Check size={15} /> {isNew ? "Añadir" : "Guardar"}</button><button type="button" className="btn btn-quiet btn-sm" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

export function WeekView({ d, update, ask, notify, onGenerate, openAssistant, onImport }) {
  const [editing, setEditing] = useState(null);
  if (!d.weekStartDate) {
    return <div className="panel empty"><CalendarPlus size={30} /><h2>Elige la semana</h2><p>Toca “Elige una semana” arriba y marca cualquier día. La app coge siempre de lunes a domingo.</p>{!d.staff.length && <><p>¿Vienes de la versión anterior? Importa tu copia y tendrás tu equipo, puestos y turnos.</p><button className="btn btn-primary" onClick={onImport}>Importar copia</button></>}</div>;
  }
  const withShows = DAYS.filter((day) => (d.shows[isoForDay(d.weekStartDate, day)] || []).length);
  const prepare = () => {
    const run = () => {
      const r = buildWeekNeeds(d);
      update((x) => ({ ...x, needs: r.needs }));
      notify(r.warnings.length ? r.warnings.join(" ") : `${r.needs.length} turnos preparados.`);
    };
    if (!d.needs.some((n) => !n.manual)) { run(); return; }
    ask({ title: "¿Crear de nuevo los turnos?", text: `Se sustituyen todos los turnos de la semana por los de los días con función (${withShows.join(", ")}). Los que hayas añadido a mano se conservan.`, actions: [{ label: "Crear turnos", primary: true, run }] });
  };
  const save = (n) => {
    update((x) => ({ ...x, needs: n.id ? x.needs.map((y) => (y.id === n.id ? n : y)) : [...x.needs, { ...n, id: uid(), manual: true }] }));
    setEditing(null);
  };
  const clear = () => ask({ title: "¿Vaciar la semana?", text: "Se borran los turnos y el cuadrante de esta semana. Las funciones y la plantilla se quedan. Puedes deshacerlo.", actions: [{ label: "Vaciar", danger: true, run: () => update((x) => ({ ...x, needs: [], schedule: null, avoid: [] })) }] });
  return (
    <div className="stack">
      <div className="view-head">
        <div><h1>Funciones</h1><p className="muted">Pon la hora, el aforo y lo vendido de cada función, o pásale la captura al asistente.</p></div>
        <div className="row"><button className="btn" onClick={openAssistant}><Sparkles size={16} /> Pasar captura</button><button className="btn btn-primary" onClick={prepare} disabled={!withShows.length}><Wand2 size={16} /> Preparar turnos</button></div>
      </div>
      <div className="shows">{DAYS.map((day) => <DayCard key={day} day={day} d={d} update={update} />)}</div>

      <div className="view-head" style={{ marginTop: 14 }}>
        <div><h1>Turnos</h1><p className="muted num">{d.needs.length ? `${d.needs.reduce((t, n) => t + n.count, 0)} turnos, ${totalHours(d.needs)} horas en total.` : "Los puestos que hay que cubrir esta semana."}</p></div>
        <div className="row">
          {d.needs.length > 0 && <button className="btn btn-quiet btn-danger" onClick={clear}><Trash2 size={15} /> Vaciar semana</button>}
          <button className="btn" onClick={() => setEditing("new")}><Plus size={16} /> Añadir turno</button>
          <button className="btn btn-primary" onClick={onGenerate} disabled={!d.needs.length || !d.staff.length}><Wand2 size={16} /> Generar cuadrante</button>
        </div>
      </div>
      {editing === "new" && <NeedForm d={d} isNew initial={blank(d, withShows[0] || DAYS[0])} onSave={save} onCancel={() => setEditing(null)} />}
      {!d.needs.length && editing !== "new" && <div className="panel empty"><p>Todavía no hay turnos. Rellena las funciones y pulsa “Preparar turnos”, o añádelos uno a uno.</p></div>}
      {d.needs.length > 0 && (
        <div className="panel">
          {DAYS.filter((day) => d.needs.some((n) => n.day === day)).map((day) => (
            <section className="needs-day" key={day}>
              <h3 style={{ marginBottom: 6 }}>{day}</h3>
              {d.needs.filter((n) => n.day === day).sort((a, b) => d.positions.indexOf(a.position) - d.positions.indexOf(b.position)).map((n) => (editing === n.id
                ? <NeedForm key={n.id} d={d} initial={n} onSave={save} onCancel={() => setEditing(null)} />
                : (
                  <div className="need" key={n.id}>
                    <b>{n.position}{n.count > 1 && ` ×${n.count}`}</b>
                    <span className="num">{n.forId ? d.staff.find((s) => s.id === n.forId)?.name || "sin horario" : timeLabel(n)}</span>
                    <span className="muted num">{shiftHours(n) || ""}{shiftHours(n) > 0 && " h"}</span>
                    <span className="muted need-note">{n.notes}</span>
                    <span className="row" style={{ gap: 0, flexWrap: "nowrap" }}>
                      <button className="icon-btn" aria-label={`Editar ${n.position} del ${day}`} onClick={() => setEditing(n.id)}><Pencil size={15} /></button>
                      <button className="icon-btn" aria-label={`Quitar ${n.position} del ${day}`} onClick={() => update((x) => ({ ...x, needs: x.needs.filter((y) => y.id !== n.id) }))}><Trash2 size={15} /></button>
                    </span>
                  </div>
                )))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
