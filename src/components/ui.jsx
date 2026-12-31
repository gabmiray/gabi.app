import { useEffect, useRef } from "react";
import { DAYS, DAY_ABBR } from "../lib/time.js";
import { colorOf } from "../lib/colors.js";

export function DayChips({ value, onChange, label }) {
  return (
    <div className="day-chips" role="group" aria-label={label}>
      {DAYS.map((d) => {
        const on = value.includes(d);
        return <button key={d} type="button" className="chip" aria-pressed={on} aria-label={`${label}: ${d}`} title={d} onClick={() => onChange(d, !on)}>{DAY_ABBR[d]}</button>;
      })}
    </div>
  );
}

export function NumberInput({ value, onChange, placeholder, min = 0, step = 1, label, allowEmpty = false }) {
  return (
    <input
      type="number" inputMode="decimal" className="input num" min={min} step={step} aria-label={label} placeholder={placeholder} value={value ?? ""}
      onChange={(e) => {
        if (e.target.value === "") { if (allowEmpty) onChange(undefined); return; }
        const n = Number(e.target.value);
        if (Number.isFinite(n) && n >= min) onChange(n);
      }}
    />
  );
}

export function Switch({ checked, onChange, children }) {
  return <label className="switch"><input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />{children}</label>;
}

export function NamePill({ person }) {
  const c = colorOf(person);
  return <span className="name-pill" style={{ background: c.bg, color: c.fg }}>{person.name}</span>;
}

// ask: { title, text, actions: [{ label, run, primary, danger }] }
export function Dialog({ ask, onClose }) {
  const ref = useRef(null);
  useEffect(() => { if (ask) ref.current?.showModal(); }, [ask]);
  if (!ask) return null;
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="dialog-title">
      <h2 id="dialog-title">{ask.title}</h2>
      <p>{ask.text}</p>
      <div className="row">
        <button className="btn btn-quiet" onClick={() => ref.current.close()}>Cancelar</button>
        {ask.actions.map((a) => <button key={a.label} className={`btn ${a.primary ? "btn-primary" : ""} ${a.danger ? "btn-danger" : ""}`} onClick={() => { a.run(); ref.current.close(); }}>{a.label}</button>)}
      </div>
    </dialog>
  );
}
