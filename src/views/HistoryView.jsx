import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus } from "lucide-react";
import { monthsOf, records, report } from "../lib/stats.js";
import { Switch } from "../components/ui.jsx";

const monthName = (m) => { const t = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`)); return t[0].toUpperCase() + t.slice(1); };

export function HistoryView({ d, update, openAssistant }) {
  const recs = useMemo(() => records(d), [d]);
  const months = monthsOf(recs);
  const current = d.weekStartDate.slice(0, 7);
  const [picked, setPeriod] = useState(null);
  const period = picked ?? (months.includes(current) ? current : months[0] || "");
  const [split, setSplit] = useState(false);
  const [sort, setSort] = useState({ by: null, dir: -1 });
  const { people, columns, weeks } = report(d, recs, period, split);
  const by = columns.includes(sort.by) || sort.by === "total" ? sort.by : split ? "total" : columns.includes("Sala") ? "Sala" : "total";
  const value = (p, c) => (c === "total" ? p.total : p.counts[c] || 0);
  const rows = [...people].sort((a, b) => sort.dir * (value(a, by) - value(b, by)) || a.name.localeCompare(b.name));
  const max = Object.fromEntries(columns.map((c) => [c, Math.max(1, ...people.map((p) => value(p, c)))]));
  const head = (c, label) => (
    <th key={c} scope="col" aria-sort={by === c ? (sort.dir < 0 ? "descending" : "ascending") : undefined}>
      <button onClick={() => setSort({ by: c, dir: by === c ? -sort.dir : -1 })}>{label}{by === c && (sort.dir < 0 ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}</button>
    </th>
  );
  const toggle = (p) => update((x) => ({ ...x, salaPositions: x.salaPositions.includes(p) ? x.salaPositions.filter((y) => y !== p) : [...x.salaPositions, p] }));
  return (
    <div className="stack">
      <div className="view-head">
        <div><h1>Historial</h1><p className="muted">Veces que cada persona ha hecho cada puesto. Se apunta solo con cada cuadrante, también con las semanas que ya tienes planificadas.</p></div>
        <button className="btn" onClick={openAssistant}><ImagePlus size={16} /> Añadir cuadrantes antiguos</button>
      </div>
      {!recs.length ? <div className="panel empty"><p>Aún no hay nada apuntado. Aparecerá en cuanto generes un cuadrante.</p></div> : (
        <>
          <div className="row" style={{ gap: 18 }}>
            <label className="merchan">Periodo
              <select className="input" value={period} onChange={(e) => setPeriod(e.target.value)}>
                {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
                {[...new Set(months.map((m) => m.slice(0, 4)))].map((y) => <option key={y} value={y}>Todo {y}</option>)}
                <option value="">Desde el principio</option>
              </select>
            </label>
            <Switch checked={split} onChange={setSplit}>Separar los puestos de sala</Switch>
            <span className="muted">{weeks === 1 ? "1 semana" : `${weeks} semanas`}</span>
          </div>
          <div className="panel table-wrap" style={{ padding: "6px 14px" }} tabIndex={0} role="region" aria-label="Puestos por persona">
            <table className="stats num">
              <thead><tr><th scope="col">Persona</th>{head("total", "Total")}{columns.map((c) => head(c, c))}</tr></thead>
              <tbody>{rows.map((p) => (
                <tr key={p.id}><td>{p.name}{p.former && <span className="muted"> (ya no está)</span>}</td><td><b>{p.total}</b></td>
                  {columns.map((c) => { const n = value(p, c); return <td key={c} className={n ? "" : "zero"} style={n ? { background: `rgb(53 101 232 / ${0.06 + 0.3 * (n / max[c])})` } : undefined}>{n}</td>; })}</tr>
              ))}</tbody>
            </table>
          </div>
          <details className="panel panel-pad"><summary style={{ cursor: "pointer", fontWeight: 600 }}>Qué puestos cuentan como sala</summary>
            <div className="chips" style={{ marginTop: 12 }}>{d.positions.map((p) => <button key={p} className="chip" aria-pressed={d.salaPositions.includes(p)} onClick={() => toggle(p)}>{p}</button>)}</div>
          </details>
        </>
      )}
    </div>
  );
}
