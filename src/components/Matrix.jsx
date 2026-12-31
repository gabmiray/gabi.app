import { Crown, Pin } from "lucide-react";
import { eligibleGroup, isCoordDay, isFullVacation, isOnExtraDay, isOnVacationDay } from "../lib/engine.js";
import { DAYS, dateForDay, timeLabel } from "../lib/time.js";
import { colorOf, contrastColor } from "../lib/colors.js";
import { NamePill } from "./ui.jsx";

export function freeOn(d, day) {
  const busy = new Set((d.schedule.assignmentsByDay[day] || []).map((s) => s.personId));
  return d.staff.filter((s) => !s.external && !busy.has(s.id) && !isOnVacationDay(s, day) && !isCoordDay(s, day));
}

// Los externos conservan la hora del puesto, pero sin sumar horas; si no tiene hora, no se pone nada.
const SlotTime = ({ slot, person }) => (person?.external && !slot.startTime ? null : <div className="cell-time">{timeLabel(slot)}{slot.hours > 0 && !person?.external && ` · ${slot.hours} h`}</div>);

function PersonSelect({ d, day, slot, onAssign }) {
  const person = d.staff.find((s) => s.id === slot.personId);
  const c = person && colorOf(person);
  const list = d.staff.filter((s) => s.id === slot.personId || !isOnVacationDay(s, day));
  const own = list.filter((s) => eligibleGroup(slot.position, s, d.positionGroupMap));
  const others = list.filter((s) => !own.includes(s));
  const busy = Object.fromEntries((d.schedule.assignmentsByDay[day] || []).filter((s) => s.personId && !s.isCoord).map((s) => [s.personId, s.position]));
  const option = (s) => <option key={s.id} value={s.id}>{s.name}{s.id === slot.personId ? "" : isOnExtraDay(s, day) ? " · extra" : busy[s.id] ? ` · ${busy[s.id]}` : " · libre"}</option>;
  return (
    <select className={`cell-name ${person ? "" : "cell-uncovered"}`} style={c && { background: c.bg, color: c.fg }} value={slot.personId || ""} onChange={(e) => onAssign(e.target.value || null)} aria-label={`${slot.position}, ${day}, ${timeLabel(slot)}`}>
      <option value="">Sin cubrir</option>
      {others.length ? <><optgroup label="De su grupo">{own.map(option)}</optgroup><optgroup label="Otras personas">{others.map(option)}</optgroup></> : own.map(option)}
    </select>
  );
}

export function SlotEditor({ d, day, slot, actions }) {
  const person = d.staff.find((s) => s.id === slot.personId);
  const c = person && colorOf(person);
  const conflict = !slot.isCoord && person && d.schedule.conflicts.includes(`${day}|${person.id}`);
  return (
    <>
      <div className="cell-top" style={c && { background: c.bg, color: c.fg }}>
        <PersonSelect d={d} day={day} slot={slot} onAssign={(id) => actions.assign(day, slot.index, id)} />
        {person && !slot.isCoord && (
          <button className="pin" aria-pressed={slot.pinned} title={slot.pinned ? "Fijado: no se moverá al generar" : "Fijar a esta persona aquí"} aria-label={`Fijar a ${person.name} en ${slot.position} el ${day}`} onClick={() => actions.pin(day, slot.index, !slot.pinned)}>
            <Pin size={13} fill={slot.pinned ? "currentColor" : "none"} />
          </button>
        )}
      </div>
      <SlotTime slot={slot} person={person} />
      {slot.locked && person && !slot.isCoord && <div className="cell-tag"><Crown size={11} /> Coordina después</div>}
      {slot.notes && <div className="cell-note">{slot.notes}</div>}
      {conflict && <div className="cell-warn">Ya tiene otro puesto. <button onClick={() => actions.solve(day, slot)}>Dejarle aquí y recolocar</button></div>}
      {person && !person.external && !slot.locked && !slot.isCoord && !eligibleGroup(slot.position, person, d.positionGroupMap) && <div className="cell-warn">Fuera de su grupo</div>}
      {person && isOnVacationDay(person, day) && <div className="cell-warn">Vacaciones ese día</div>}
    </>
  );
}

function PrintSlot({ d, slot }) {
  const person = d.staff.find((s) => s.id === slot.personId);
  const c = person && colorOf(person);
  return (
    <>
      <div className={`cell-name ${person ? "" : "cell-uncovered"}`} style={c && { background: c.bg, color: c.fg }}>{person?.name || "Sin cubrir"}</div>
      <SlotTime slot={slot} person={person} />
      {slot.locked && person && !slot.isCoord && <div className="cell-tag">Coordina después</div>}
      {slot.notes && <div className="cell-note">{slot.notes}</div>}
    </>
  );
}

export function Matrix({ d, actions, print = false }) {
  const byDay = DAYS.map((day) => (d.schedule.assignmentsByDay[day] || []).map((s, index) => ({ ...s, index })));
  const used = new Set(byDay.flat().map((s) => s.position));
  const positions = [...d.positions, ...[...used].filter((p) => !d.positions.includes(p))].filter((p) => used.has(p) || !print);
  const people = (cls, label, pick) => {
    const lists = DAYS.map((day) => pick(day));
    if (!lists.some((l) => l.length)) return null;
    return (
      <tr className={`extra ${cls}`}>
        <td className="pos">{label}</td>
        {lists.map((l, i) => <td key={DAYS[i]}>{l.map((s) => <NamePill key={s.id} person={s} />)}</td>)}
        <td className="pos pos-right">{label}</td>
      </tr>
    );
  };
  return (
    <table className="matrix">
      <thead>
        <tr>
          <th scope="col">Puesto</th>
          {DAYS.map((day) => <th key={day} scope="col">{day}<span className="matrix-date">{dateForDay(d.weekStartDate, day)}</span></th>)}
          <th scope="col">Puesto</th>
        </tr>
      </thead>
      <tbody>
        {positions.flatMap((position) => {
          const lists = byDay.map((l) => l.filter((s) => s.position === position));
          const rows = Math.max(1, ...lists.map((l) => l.length));
          const color = d.positionColors[position];
          const label = (right) => <td className={`pos ${right ? "pos-right" : ""}`} rowSpan={rows} style={color && { background: color, color: contrastColor(color) }}>{position}{d.positionNotes[position] && <div className="pos-note">{d.positionNotes[position]}</div>}</td>;
          return Array.from({ length: rows }, (_, r) => (
            <tr key={`${position}-${r}`} className={r === rows - 1 ? "row-end" : ""}>
              {r === 0 && label(false)}
              {lists.map((l, i) => (l[r]
                ? <td key={DAYS[i]} className="cell">{print ? <PrintSlot d={d} slot={l[r]} /> : <SlotEditor d={d} day={DAYS[i]} slot={l[r]} actions={actions} />}</td>
                : <td key={DAYS[i]} className="cell cell-empty" style={color && { background: `${color}40` }} />))}
              {r === 0 && label(true)}
            </tr>
          ));
        })}
        {people("", "Libres", (day) => (byDay[DAYS.indexOf(day)].length ? freeOn(d, day).filter((s) => !isOnExtraDay(s, day)) : []))}
        {people("extra-req", "Personal extra", (day) => d.staff.filter((s) => isOnExtraDay(s, day) && !isOnVacationDay(s, day)))}
        {people("extra-vac", "Vacaciones", (day) => d.staff.filter((s) => isOnVacationDay(s, day)))}
      </tbody>
    </table>
  );
}

// Horas de la semana de cada persona, en su color. Los externos no cuentan horas y no salen.
export function HoursList({ d }) {
  return (
    <>
      <div className="hours-title">Horas de la semana</div>
      <div className="hours-list">
        {d.staff.filter((s) => !isFullVacation(s) && !s.external).map((s) => {
          const c = colorOf(s);
          return <div key={s.id} className="hours-row" style={{ background: c.bg, color: c.fg }}><span>{s.name}</span><span>{d.schedule.summary.find((x) => x.id === s.id)?.assigned ?? 0} h</span></div>;
        })}
      </div>
    </>
  );
}

export function PrintSheet({ d, title }) {
  return (
    <div className="sheet">
      <p className="print-title">Cuadrante {title}</p>
      <div className="print-layout">
        <div style={{ flex: 1, minWidth: 0 }}><Matrix d={d} print /></div>
        <div className="print-hours"><HoursList d={d} /></div>
      </div>
    </div>
  );
}
