import { useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, Plus, RotateCcw, Trash2 } from "lucide-react";
import { DAYS, uid } from "../lib/time.js";
import { ANCHORS, DEFAULT_RULES, WHEN_LABELS, newRule } from "../lib/rules.js";
import { fallbackColor } from "../lib/colors.js";
import { DayChips, NumberInput, Switch } from "../components/ui.jsx";

const omit = (o, k) => { const { [k]: _gone, ...rest } = o; return rest; };

function Positions({ d, update, ask }) {
  const [name, setName] = useState("");
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const move = (from, to) => update((x) => { const p = [...x.positions]; p.splice(to, 0, ...p.splice(from, 1)); return { ...x, positions: p }; });
  const add = (e) => { e.preventDefault(); const n = name.trim(); if (!n || d.positions.includes(n)) return; update((x) => ({ ...x, positions: [...x.positions, n] })); setName(""); };
  const remove = (p) => ask({ title: `¿Eliminar el puesto ${p}?`, text: "Deja de aparecer en la lista. Los turnos que ya existan con ese puesto no se borran.", actions: [{ label: "Eliminar", danger: true, run: () => update((x) => ({ ...x, positions: x.positions.filter((y) => y !== p), positionGroupMap: omit(x.positionGroupMap, p), positionNotes: omit(x.positionNotes, p), positionColors: omit(x.positionColors, p) })) }] });
  return (
    <section className="panel panel-pad">
      <div className="panel-head"><div><h2>Puestos</h2><p className="muted">El orden es el de las filas del cuadrante. Sin grupo, lo puede hacer cualquiera.</p></div></div>
      {d.positions.map((p, i) => (
        <div key={p} className="pos-row" data-over={over === i && drag !== null && drag !== i} data-drag={drag === i}
          onDragOver={(e) => { if (drag !== null) { e.preventDefault(); setOver(i); } }} onDrop={(e) => { e.preventDefault(); if (drag !== null && drag !== i) move(drag, i); setDrag(null); setOver(null); }}>
          <span className="pos-move">
            <span className="grip" draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setDrag(i); }} onDragEnd={() => { setDrag(null); setOver(null); }}><GripVertical size={16} /></span>
            <button className="icon-btn" aria-label={`Subir ${p}`} disabled={i === 0} onClick={() => move(i, i - 1)}><ChevronUp size={15} /></button>
            <button className="icon-btn" aria-label={`Bajar ${p}`} disabled={i === d.positions.length - 1} onClick={() => move(i, i + 1)}><ChevronDown size={15} /></button>
          </span>
          <b>{p}{d.positionColors[p] && <button className="icon-btn" title="Quitar color" aria-label={`Quitar el color de ${p}`} onClick={() => update((x) => ({ ...x, positionColors: omit(x.positionColors, p) }))}><RotateCcw size={13} /></button>}</b>
          <input type="color" className="swatch" aria-label={`Color de ${p}`} value={d.positionColors[p] || fallbackColor(p)} onChange={(e) => update((x) => ({ ...x, positionColors: { ...x.positionColors, [p]: e.target.value } }), `pcol-${p}`)} />
          <select className="input" aria-label={`Grupo de ${p}`} value={d.positionGroupMap[p] || ""} onChange={(e) => update((x) => ({ ...x, positionGroupMap: e.target.value ? { ...x.positionGroupMap, [p]: e.target.value } : omit(x.positionGroupMap, p) }))}><option value="">Abierto a todos</option>{d.groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select>
          <input className="input" aria-label={`Nota fija de ${p}`} placeholder="Nota fija para el cuadrante" value={d.positionNotes[p] || ""} onChange={(e) => update((x) => ({ ...x, positionNotes: { ...x.positionNotes, [p]: e.target.value } }), `pnote-${p}`)} />
          <button className="icon-btn" aria-label={`Eliminar ${p}`} onClick={() => remove(p)}><Trash2 size={15} /></button>
        </div>
      ))}
      <form className="row" style={{ marginTop: 12 }} onSubmit={add}><input className="input" style={{ width: 230 }} placeholder="Nuevo puesto" aria-label="Nuevo puesto" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn"><Plus size={15} /> Añadir</button></form>
    </section>
  );
}

function Groups({ d, update, ask }) {
  const [label, setLabel] = useState("");
  const edit = (id, patch, key) => update((x) => ({ ...x, groups: x.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }), key);
  const remove = (g) => ask({ title: `¿Eliminar el grupo ${g.label}?`, text: "Sus puestos quedarán abiertos a todo el equipo.", actions: [{ label: "Eliminar", danger: true, run: () => update((x) => ({
    ...x, groups: x.groups.filter((y) => y.id !== g.id).map((y) => (y.fallback === g.id ? { ...y, fallback: "none" } : y)),
    positionGroupMap: Object.fromEntries(Object.entries(x.positionGroupMap).filter(([, v]) => v !== g.id)),
    staff: x.staff.map((s) => ({ ...s, groups: s.groups.filter((y) => y !== g.id) })),
  })) }] });
  return (
    <section className="panel panel-pad">
      <div className="panel-head"><div><h2>Grupos y suplentes</h2><p className="muted">Si un día faltan titulares, cubre el suplente solo ese día, repartiendo las horas.</p></div></div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Grupo</th><th>Titulares</th><th>Si falta el titular, cubre</th><th><span className="sr">Acciones</span></th></tr></thead>
        <tbody>{d.groups.map((g) => (
          <tr key={g.id}>
            <td style={{ minWidth: 150 }}><input className="input" aria-label="Nombre del grupo" value={g.label} onChange={(e) => edit(g.id, { label: e.target.value }, `group-${g.id}`)} /></td>
            <td className="muted">{d.staff.filter((s) => s.groups.includes(g.id)).map((s) => s.name).join(", ") || "Nadie"}</td>
            <td style={{ minWidth: 170 }}><select className="input" aria-label={`Suplentes de ${g.label}`} value={g.fallback} onChange={(e) => edit(g.id, { fallback: e.target.value })}><option value="none">Nadie, dejar sin cubrir</option><option value="any">Cualquiera del equipo</option>{d.groups.filter((y) => y.id !== g.id).map((y) => <option key={y.id} value={y.id}>Alguien de {y.label}</option>)}</select></td>
            <td><button className="icon-btn" aria-label={`Eliminar ${g.label}`} onClick={() => remove(g)}><Trash2 size={15} /></button></td>
          </tr>
        ))}</tbody>
      </table></div>
      <form className="row" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); if (!label.trim()) return; update((x) => ({ ...x, groups: [...x.groups, { id: uid(), label: label.trim(), fallback: "none" }] })); setLabel(""); }}><input className="input" style={{ width: 230 }} placeholder="Nuevo grupo" aria-label="Nuevo grupo" value={label} onChange={(e) => setLabel(e.target.value)} /><button className="btn"><Plus size={15} /> Añadir</button></form>
    </section>
  );
}

const pointText = (p) => {
  if (!p) return "sin hora";
  if (p.at) return p.at;
  const name = { F1: "la 1ª función", F2: "la última función", barra: "la hora de barras", oro: "la hora de Oro" }[p.from];
  if (!p.min) return `a ${name}`;
  const a = Math.abs(p.min), h = Math.floor(a / 60), m = a % 60;
  return `${[h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ")} ${p.min < 0 ? "antes de" : "después de"} ${name}`;
};
const SHOWS = ["Cualquier día", "Días de 1 función", "Días de 2 funciones"];

function Endpoint({ label, value, onChange }) {
  const from = !value ? "" : value.at ? "fija" : value.from;
  return (
    <div className="field">{label}
      <div className="endpoint">
        <select className="input" aria-label={`${label}, referencia`} value={from} onChange={(e) => onChange(e.target.value === "fija" ? { at: "12:00" } : e.target.value ? { from: e.target.value, min: value?.min || 0 } : null)}><option value="">Sin hora</option>{ANCHORS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select>
        {from === "fija" && <input type="time" className="input" aria-label={`${label}, hora`} value={value.at} onChange={(e) => e.target.value && onChange({ at: e.target.value })} />}
        {from && from !== "fija" && <NumberInput min={-1440} step={5} label={`${label}, minutos (negativo = antes)`} value={value.min} onChange={(v) => onChange({ ...value, min: v })} />}
      </div>
    </div>
  );
}

function ShiftRules({ d, update, ask }) {
  const [adding, setAdding] = useState(null);
  const edit = (id, patch) => update((x) => ({ ...x, shiftRules: x.shiftRules.map((r) => (r.id === id ? { ...r, ...patch } : r)) }), `rule-${id}-${Object.keys(patch)[0]}`);
  const setTiming = (k) => (v) => update((x) => ({ ...x, timing: { ...x.timing, [k]: v } }), `timing-${k}`);
  const resume = (r) => [r.when === "cx" ? "1 h antes de cada función con CX" : r.start ? `Entra ${pointText(r.start)}, sale ${pointText(r.end)}` : "Sin horario", r.start2 && "partido", r.count > 1 && `${r.count} personas`, r.shows > 0 && SHOWS[r.shows].toLowerCase(), r.days.length > 0 && r.days.length < 6 && r.days.join(" y "), r.minAforo > 0 && `aforo desde ${r.minAforo}`, r.minOros > 0 && `desde ${r.minOros} oros`, r.when && r.when !== "cx" && WHEN_LABELS[r.when].toLowerCase()].filter(Boolean).join(" · ");
  return (
    <section className="panel panel-pad">
      <div className="panel-head">
        <div><h2>Reglas de horarios</h2><p className="muted">Con esto se crean los turnos al pulsar “Preparar turnos”.</p></div>
        <button className="btn btn-quiet btn-sm" onClick={() => ask({ title: "¿Restaurar las reglas?", text: "Se pierden los cambios que hayas hecho en las reglas de horarios.", actions: [{ label: "Restaurar", danger: true, run: () => update((x) => ({ ...x, shiftRules: DEFAULT_RULES })) }] })}><RotateCcw size={14} /> Restaurar</button>
      </div>
      <div className="grid-4" style={{ marginBottom: 18 }}>
        <label className="field">Puertas, min antes de función<NumberInput step={5} value={d.timing.doors} onChange={setTiming("doors")} /></label>
        <label className="field">Barras, min antes de puertas<NumberInput step={5} value={d.timing.bar} onChange={setTiming("bar")} /></label>
        <label className="field">Barras con pedido, min antes de puertas<NumberInput step={5} value={d.timing.barDelivery} onChange={setTiming("barDelivery")} /></label>
        <label className="field">Butaca Oro, min antes de función<NumberInput step={5} value={d.timing.oro} onChange={setTiming("oro")} /></label>
      </div>
      {d.shiftRules.map((r) => (
        <details className="rule" key={r.id} open={adding === r.id || undefined}>
          <summary><b>{r.position}</b><span>{resume(r)}</span></summary>
          <div className="rule-grid">
            <label className="field">Puesto<select className="input" value={r.position} onChange={(e) => edit(r.id, { position: e.target.value })}>{[...new Set([...d.positions, r.position])].map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="field">Se aplica<select className="input" value={r.shows} onChange={(e) => edit(r.id, { shows: Number(e.target.value) })}>{SHOWS.map((s, i) => <option key={s} value={i}>{s}</option>)}</select></label>
            <label className="field">Condición<select className="input" value={r.when} onChange={(e) => edit(r.id, { when: e.target.value })}>{Object.entries(WHEN_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Personas<NumberInput min={1} value={r.count} onChange={(v) => edit(r.id, { count: Math.round(v) })} /></label>
            <label className="field">Aforo mínimo<NumberInput value={r.minAforo} onChange={(v) => edit(r.id, { minAforo: v })} /></label>
            <label className="field">Oros mínimos<NumberInput value={r.minOros} onChange={(v) => edit(r.id, { minOros: v })} /></label>
            {r.when !== "cx" && <>
              <Endpoint label="Entra" value={r.start} onChange={(v) => edit(r.id, { start: v })} />
              <Endpoint label="Sale" value={r.end} onChange={(v) => edit(r.id, { end: v })} />
              {r.start2 && <Endpoint label="Vuelve a entrar" value={r.start2} onChange={(v) => edit(r.id, { start2: v })} />}
              {r.start2 && <Endpoint label="Sale" value={r.end2} onChange={(v) => edit(r.id, { end2: v })} />}
              <Switch checked={!!r.start2} onChange={(on) => edit(r.id, on ? { start2: { from: "F2", min: -105 }, end2: { from: "F2", min: 15 } } : { start2: null, end2: null })}>Turno partido</Switch>
            </>}
            <div className="field">Solo estos días (ninguno = todos)<DayChips label="Días" value={r.days} onChange={(day, on) => edit(r.id, { days: DAYS.filter((x) => (x === day ? on : r.days.includes(x))) })} /></div>
            <label className="field" style={{ gridColumn: "1/-1" }}>Nota<input className="input" value={r.notes} onChange={(e) => edit(r.id, { notes: e.target.value })} /></label>
            <button className="btn btn-quiet btn-danger btn-sm" style={{ justifySelf: "start" }} onClick={() => update((x) => ({ ...x, shiftRules: x.shiftRules.filter((y) => y.id !== r.id) }))}><Trash2 size={14} /> Eliminar regla</button>
          </div>
        </details>
      ))}
      <button className="btn" style={{ marginTop: 14 }} disabled={!d.positions.length} onClick={() => { const r = newRule(d.positions[0]); setAdding(r.id); update((x) => ({ ...x, shiftRules: [...x.shiftRules, r] })); }}><Plus size={15} /> Añadir regla</button>
    </section>
  );
}

function Coordination({ d, update }) {
  const c = d.coordSettings;
  const set = (patch, key) => update((x) => ({ ...x, coordSettings: { ...x.coordSettings, ...patch } }), key);
  return (
    <section className="panel panel-pad">
      <div className="panel-head"><div><h2>Coordinación</h2><p className="muted">Quien coordina un día hace un turno corto y después coordina hasta su hora de salida. Los días se marcan en Equipo.</p></div></div>
      <div className="row" style={{ gap: 18, marginBottom: 14, alignItems: "end" }}>
        <label className="field">Puesto<select className="input" value={c.position} onChange={(e) => set({ position: e.target.value })}>{[...new Set([...d.positions, c.position])].map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="field">Hora de salida<input type="time" className="input" value={c.endTime} onChange={(e) => e.target.value && set({ endTime: e.target.value })} /></label>
        <Switch checked={!!c.shortFirst} onChange={(v) => set({ shortFirst: v })}>Hace primero un turno corto</Switch>
      </div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Día</th><th>Coordina</th><th>Salida distinta</th></tr></thead>
        <tbody>{DAYS.map((day) => (
          <tr key={day}><td><b>{day}</b></td><td className="muted">{d.staff.filter((s) => s.coordDays.includes(day)).map((s) => s.name).join(", ") || "Nadie"}</td>
            <td><div className="row" style={{ flexWrap: "nowrap" }}><input type="time" className="input" style={{ width: 120 }} aria-label={`Hora de salida del ${day}`} value={c.endByDay?.[day] || ""} onChange={(e) => set({ endByDay: e.target.value ? { ...c.endByDay, [day]: e.target.value } : omit(c.endByDay, day) })} /></div></td></tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}

export function RulesView(props) {
  return (
    <div className="stack">
      <div className="view-head"><div><h1>Puestos y reglas</h1><p className="muted">Lo que no cambia de una semana a otra.</p></div></div>
      <ShiftRules {...props} /><Groups {...props} /><Positions {...props} /><Coordination {...props} />
    </div>
  );
}
