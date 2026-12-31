import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { DAYS, uid } from "../lib/time.js";
import { colorOf } from "../lib/colors.js";
import { normalizeStaff } from "../lib/data.js";
import { setDayKind } from "../lib/assistantTools.js";
import { DayChips, NumberInput, Switch } from "../components/ui.jsx";

const KINDS = [["vacationDays", "Vacaciones", "kind-vac"], ["extraDays", "Extra", "kind-extra"], ["coordDays", "Coordina", "kind-coord"]];

function Regular({ s, d, edit }) {
  const set = (regular) => edit({ regular });
  return (
    <div>
      <p className="label">Puestos que cubre siempre, sin horario</p>
      {s.regular.map((r, i) => (
        <div className="row regular" key={r.position}><b>{r.position}</b>
          <DayChips label={`${r.position} de ${s.name}`} value={r.days} onChange={(day, on) => set(s.regular.map((x, j) => (j === i ? { ...x, days: DAYS.filter((y) => (y === day ? on : x.days.includes(y))) } : x)))} />
          <button className="icon-btn" aria-label={`Quitar ${r.position}`} onClick={() => set(s.regular.filter((_, j) => j !== i))}><X size={15} /></button>
        </div>
      ))}
      <select className="chip" aria-label={`Añadir un puesto fijo a ${s.name}`} value="" onChange={(e) => set([...s.regular, { position: e.target.value, days: [] }])}><option value="">Añadir puesto…</option>{d.positions.filter((p) => !s.regular.some((r) => r.position === p)).map((p) => <option key={p}>{p}</option>)}</select>
    </div>
  );
}

function Person({ s, d, edit, remove }) {
  const strengths = d.positions.filter((p) => !s.strengths.includes(p));
  return (
    <article className="person" aria-label={s.name}>
      <div className="person-id">
        <input type="color" className="swatch" aria-label={`Color de ${s.name}`} value={colorOf(s).bg} onChange={(e) => edit({ color: e.target.value }, "color")} />
        <input className="input" style={{ fontWeight: 600 }} aria-label="Nombre" value={s.name} onChange={(e) => edit({ name: e.target.value }, "name")} />
        {!s.external && <div className="hoursline">
          <label className="field">Horas objetivo<NumberInput step={0.5} value={s.hoursTarget} onChange={(v) => edit({ hoursTarget: v }, "target")} /></label>
          <label className="field">Horas máximas<NumberInput step={0.5} value={s.hoursMax} onChange={(v) => edit({ hoursMax: v }, "max")} /></label>
        </div>}
        <div style={{ gridColumn: "1/-1" }}><Switch checked={s.external} onChange={(v) => edit({ external: v })}>Externo, no cuenta horas</Switch></div>
      </div>
      <div className="person-groups">
        <div>
          <p className="label">Grupos que puede hacer</p>
          <div className="chips">{d.groups.map((g) => { const on = s.groups.includes(g.id); return <button key={g.id} className="chip" aria-pressed={on} onClick={() => edit({ groups: on ? s.groups.filter((x) => x !== g.id) : [...s.groups, g.id] })}>{g.label}</button>; })}</div>
        </div>
        {s.external && <Regular s={s} d={d} edit={edit} />}
        {!s.external && <div>
          <p className="label">Destaca en</p>
          <div className="chips">
            {s.strengths.map((p) => <button key={p} className="chip" aria-pressed="true" aria-label={`Quitar ${p}`} onClick={() => edit({ strengths: s.strengths.filter((x) => x !== p) })}>{p} <X size={12} style={{ verticalAlign: -1 }} /></button>)}
            <select className="chip" aria-label={`Añadir un puesto en el que destaca ${s.name}`} value="" onChange={(e) => edit({ strengths: [...s.strengths, e.target.value] })}><option value="">Añadir puesto…</option>{strengths.map((p) => <option key={p}>{p}</option>)}</select>
          </div>
        </div>}
      </div>
      <div className="person-days">
        {KINDS.map(([key, label, cls]) => <div key={key} className={`day-kind ${cls}`}><span>{label}</span><DayChips label={`${label} de ${s.name}`} value={s[key]} onChange={(day, on) => edit((x) => setDayKind(x, key, [day], on))} /></div>)}
      </div>
      <div className="person-side"><button className="icon-btn" aria-label={`Eliminar a ${s.name}`} onClick={remove}><Trash2 size={16} /></button></div>
    </article>
  );
}

export function TeamView({ d, update, ask }) {
  const [query, setQuery] = useState("");
  const edit = (id) => (patch, field) => update((x) => ({ ...x, staff: x.staff.map((s) => (s.id === id ? (typeof patch === "function" ? patch(s) : { ...s, ...patch }) : s)) }), field && `staff-${id}-${field}`);
  const remove = (s) => ask({ title: `¿Eliminar a ${s.name}?`, text: "Sus turnos de esta semana quedarán sin cubrir. Puedes deshacerlo.", actions: [{ label: "Eliminar", danger: true, run: () => update((x) => ({ ...x, staff: x.staff.filter((y) => y.id !== s.id) })) }] });
  const shown = d.staff.filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase()));
  const off = d.staff.filter((s) => s.vacationDays.length).length;
  return (
    <div className="stack">
      <div className="view-head">
        <div><h1>Equipo</h1><p className="muted">{d.staff.length} personas{off ? `, ${off} con vacaciones esta semana` : ""}. Las vacaciones y los días extra son de la semana abierta.</p></div>
        <div className="row">
          {d.staff.length > 6 && <input className="input" style={{ width: 190 }} type="search" placeholder="Buscar persona" aria-label="Buscar persona" value={query} onChange={(e) => setQuery(e.target.value)} />}
          <button className="btn btn-primary" onClick={() => { setQuery(""); update((x) => ({ ...x, staff: [normalizeStaff({ id: uid(), name: "Nueva persona" }), ...x.staff] })); }}><Plus size={16} /> Añadir persona</button>
        </div>
      </div>
      {d.staff.length ? <div className="panel">{shown.map((s) => <Person key={s.id} s={s} d={d} edit={edit(s.id)} remove={() => remove(s)} />)}{!shown.length && <div className="empty"><p>No hay nadie con ese nombre.</p></div>}</div>
        : <div className="panel empty"><h2>Aún no hay nadie</h2><p>Añade a tu equipo o importa el archivo que exportaste de la versión anterior.</p></div>}
    </div>
  );
}
