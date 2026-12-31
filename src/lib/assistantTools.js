// Lo que la IA puede hacer. Trabaja sobre un borrador: nada llega al cuadrante hasta que se aprueba.
import { adjustSchedule, diffSchedules, generateSchedule, sumHistory } from "./engine.js";
import { changeWeek, engineCtx, normalizeStaff, settle } from "./data.js";
import { buildWeekNeeds, keyTimes, optionsFor } from "./rules.js";
import { logWeek } from "./stats.js";
import { DAYS, TIME_RE, addDays, dayNameOf, isValidIso, isoForDay, mondayOf, shiftHours, timeLabel, uid } from "./time.js";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function match(list, name, label, what) {
  const q = norm(name);
  if (!q) throw new Error(`Falta indicar ${what}.`);
  const exact = list.filter((x) => norm(label(x)) === q);
  const found = exact.length ? exact : list.filter((x) => norm(label(x)).startsWith(q));
  if (found.length === 1) return found[0];
  if (found.length > 1) throw new Error(`"${name}" puede ser: ${found.map(label).join(", ")}. Pregunta cuál.`);
  throw new Error(`No existe ${what} "${name}". Opciones: ${list.map(label).join(", ")}.`);
}
const person = (d, name) => match(d.staff, name, (s) => s.name, "la persona");
const position = (d, name) => match(d.positions, name, (p) => p, "el puesto");
const dayOf = (v) => match(DAYS, v, (x) => x, "el día");
const time = (v, what) => {
  if (!TIME_RE.test(v || "")) throw new Error(`${what} debe tener formato HH:MM.`);
  return v;
};
const list = (v) => (Array.isArray(v) ? v : []);
const count = (v, what) => {
  if (!Number.isInteger(v) || v < 0) throw new Error(`${what} debe ser un número entero.`);
  return v;
};

export const historyFor = (d) => sumHistory(d.positionHistory, d.weekStartDate);
export function keptPins(d) {
  if (!d.schedule) return [];
  return DAYS.flatMap((day) => (d.schedule.assignmentsByDay[day] || []).filter((s) => s.pinned && s.personId).map((s) => ({ ...s, day })));
}

/* ---------- estado que lee la IA ---------- */
const needLine = (n) => `${n.id} | ${n.day} | ${n.position} | ${timeLabel(n)} | x${n.count}${n.notes ? ` | ${n.notes}` : ""}${n.manual ? " | añadido a mano" : ""}`;
const merchanText = (v) => (v === "F2" ? "segunda_funcion" : v ? "si" : "no");
const slotLine = (s) => `${s.position} ${timeLabel(s)}: ${s.person || "SIN CUBRIR"}${s.pinned ? " (fijado)" : ""}${s.isCoord ? " (coordina)" : ""}`;

function problems(d) {
  if (!d.schedule) return {};
  return {
    sin_cubrir: d.schedule.uncovered.map((u) => `${u.day} ${u.position} ${u.startTime}: ${u.why}`),
    doble_puesto: d.schedule.conflicts.map((c) => { const [day, id] = c.split("|"); return `${day}: ${d.staff.find((s) => s.id === id)?.name}`; }),
    sin_turno: d.schedule.zeroHours,
    superan_maximo: d.schedule.summary.filter((s) => s.status === "sobre-max").map((s) => `${s.name}: ${s.assigned}h de ${s.max}h`),
  };
}

export function snapshot(d) {
  const label = (id) => d.groups.find((g) => g.id === id)?.label;
  const nameOf = (id) => d.staff.find((s) => s.id === id)?.name;
  const week = d.weekStartDate ? DAYS.map((day) => {
    const iso = isoForDay(d.weekStartDate, day);
    const opts = optionsFor(d.dayOptions, iso, day);
    return { dia: day, fecha: iso, funciones: d.shows[iso] || [], llega_pedido: opts.pedido, cubrimos_merchan: merchanText(opts.merchan), horas_clave: keyTimes(d.shows[iso], opts, d.timing) };
  }) : [];
  const end = d.weekStartDate ? addDays(d.weekStartDate, 6) : "";
  return {
    semana_del_lunes: d.weekStartDate || null,
    dias: week,
    otras_fechas_con_funciones: Object.keys(d.shows).filter((k) => d.shows[k].length && (k < d.weekStartDate || k > end)).sort().slice(-40).map((k) => `${k} ${d.shows[k].map((s) => s.time).join(" y ")}`),
    antelaciones_min: { puertas_antes_funcion: d.timing.doors, barras_antes_puertas: d.timing.bar, barras_con_pedido_antes_puertas: d.timing.barDelivery, oro_antes_funcion: d.timing.oro },
    puestos: d.positions.map((p) => (d.positionGroupMap[p] ? `${p} [${label(d.positionGroupMap[p])}]` : p)),
    grupos: d.groups.map((g) => ({ grupo: g.label, si_falta_titular_cubre: g.fallback === "any" ? "cualquiera" : g.fallback === "none" ? "nadie" : label(g.fallback) || "nadie" })),
    plantilla: d.staff.map((s) => ({
      nombre: s.name, ...(s.external ? { externo: true, puestos_fijos: s.regular.map((r) => `${r.position}: ${r.days.join(", ")}`) } : {}), objetivo_h: s.hoursTarget, max_h: s.hoursMax, asignadas_h: d.schedule?.summary.find((x) => x.id === s.id)?.assigned ?? null,
      grupos: s.groups.map(label).filter(Boolean), destaca_en: s.strengths, vacaciones: s.vacationDays, extra: s.extraDays, coordina: s.coordDays,
    })),
    no_poner: d.avoid.map((a) => `${nameOf(a.personId)} en ${a.position}${a.day ? ` el ${a.day}` : ""}`),
    turnos_necesarios: d.needs.map(needLine),
    cuadrante: d.schedule ? Object.fromEntries(DAYS.map((day) => [day, d.schedule.assignmentsByDay[day].map(slotLine)]).filter(([, l]) => l.length)) : null,
    problemas: problems(d),
  };
}

const changesOf = (before, after) => diffSchedules(before, after).map((c) => `${c.day} ${c.position} ${c.time}: ${c.before ?? "(nuevo)"} -> ${c.after ?? "(quitado)"}`);

/* ---------- herramientas ---------- */
const S = (description, extra = {}) => ({ type: "string", description, ...extra });
const A = (items, description) => ({ type: "array", items, ...(description ? { description } : {}) });
const O = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const DAY = S("Día de la semana", { enum: DAYS });
const PIN = O({ dia: DAY, puesto: S("Nombre del puesto"), persona: S("Quién debe hacerlo"), en_lugar_de: S("Persona que lo hace ahora, si el puesto tiene varias") }, ["dia", "puesto", "persona"]);

function readPins(d, items) {
  return list(items).map((x) => {
    const pin = { day: dayOf(x.dia), position: position(d, x.puesto), personId: person(d, x.persona).id };
    if (x.en_lugar_de) pin.replacesId = person(d, x.en_lugar_de).id;
    return pin;
  });
}

const TOOLS = {
  consultar_estado: {
    description: "Devuelve el estado completo del borrador: funciones, turnos necesarios (con su id), plantilla, cuadrante y problemas. Úsala si necesitas datos que no tengas o que hayan cambiado.",
    schema: O({}),
    run: (d) => ({ d, out: snapshot(d) }),
  },
  guardar_funciones: {
    description: "Guarda las funciones de una o varias fechas, de cualquier semana. Sirve para el calendario de horarios y para los aforos. Cada fecha enviada sustituye la lista de funciones de esa fecha, así que manda todas las de ese día. Omite aforo, oros o cx si no se conocen; se conservan los que ya hubiera a esa hora. Con 0 funciones, el día queda sin función. No crea turnos: para eso usa preparar_turnos.",
    schema: O({ dias: A(O({
      fecha: S("Fecha AAAA-MM-DD"),
      funciones: A(O({ hora: S("HH:MM"), aforo: { type: "integer" }, oros: { type: "integer", description: "Butacas Oro vendidas" }, cx: { type: "integer", description: "Club Xperience vendidos" }, nota: S("Detalle, p. ej. '2 de los CX son oros'") }, ["hora"])),
      llega_pedido: { type: "boolean" }, cubrimos_merchan: S("Si el merchan lo cubre nuestro personal: no (lo hace el externo), si, o segunda_funcion en días dobles", { enum: ["no", "si", "segunda_funcion"] }),
    }, ["fecha", "funciones"])) }, ["dias"]),
    run: (d, i) => {
      const shows = { ...d.shows }, dayOptions = { ...d.dayOptions };
      const out = list(i.dias).map((x) => {
        if (!isValidIso(x.fecha)) throw new Error(`Fecha no válida: ${x.fecha}. Usa AAAA-MM-DD.`);
        const prev = shows[x.fecha] || [];
        shows[x.fecha] = list(x.funciones).map((f) => {
          const old = prev.find((p) => p.time === f.hora) || {};
          const s = { ...old, time: time(f.hora, "La hora de la función") };
          if (f.aforo !== undefined) s.aforo = count(f.aforo, "El aforo");
          if (f.oros !== undefined) s.oros = count(f.oros, "Los oros");
          if (f.cx !== undefined) s.cx = count(f.cx, "Los CX");
          if (f.nota) s.note = String(f.nota);
          return s;
        }).sort((a, b) => a.time.localeCompare(b.time));
        const o = { ...dayOptions[x.fecha] };
        if (typeof x.llega_pedido === "boolean") o.pedido = x.llega_pedido;
        if (x.cubrimos_merchan !== undefined) {
          if (!["no", "si", "segunda_funcion"].includes(x.cubrimos_merchan)) throw new Error("cubrimos_merchan debe ser no, si o segunda_funcion.");
          o.merchan = { no: false, si: true, segunda_funcion: "F2" }[x.cubrimos_merchan];
        }
        if (Object.keys(o).length) dayOptions[x.fecha] = o;
        const day = dayNameOf(x.fecha);
        return { fecha: x.fecha, dia: day, semana_del_lunes: mondayOf(x.fecha), funciones: shows[x.fecha], horas_clave: keyTimes(shows[x.fecha], optionsFor(dayOptions, x.fecha, day), d.timing) };
      });
      return { d: { ...d, shows, dayOptions }, out: { semana_abierta: d.weekStartDate || null, guardadas: out } };
    },
  },
  abrir_semana: {
    description: "Abre otra semana. La actual se guarda y se puede volver a ella. Una semana nueva empieza sin vacaciones, extras ni cuadrante.",
    schema: O({ fecha: S("Cualquier fecha de esa semana, AAAA-MM-DD") }, ["fecha"]),
    run: (d, i) => {
      if (!isValidIso(i.fecha)) throw new Error("Fecha no válida. Usa AAAA-MM-DD.");
      const next = changeWeek(d, i.fecha);
      return { d: next, out: snapshot(next) };
    },
  },
  preparar_turnos: {
    description: "Crea los turnos necesarios de la semana abierta aplicando las reglas de horarios a las funciones guardadas. Sustituye los turnos actuales, salvo los añadidos a mano. No reparte personas.",
    schema: O({}),
    run: (d) => {
      const r = buildWeekNeeds(d);
      if (!r.days) throw new Error("La semana abierta no tiene funciones guardadas. Usa antes guardar_funciones y abrir_semana.");
      return { d: { ...d, needs: r.needs }, out: { turnos: r.needs.map(needLine), avisos: r.warnings } };
    },
  },
  editar_turnos: {
    description: "Añade, modifica o quita turnos necesarios de la semana abierta (p. ej. una persona más en barra, un inventario o una entrada más temprana). No reparte personas: después usa ajustar_cuadrante o generar_cuadrante.",
    schema: O({
      anadir: A(O({ dia: DAY, puesto: S("Nombre del puesto"), crear_puesto: { type: "boolean", description: "true si el puesto no existe y hay que crearlo" }, inicio: S("HH:MM"), fin: S("HH:MM"), inicio2: S("HH:MM, solo turno partido"), fin2: S("HH:MM, solo turno partido"), personas: { type: "integer" }, nota: S("Nota") }, ["dia", "puesto", "inicio", "fin"])),
      modificar: A(O({ id: S("id del turno"), inicio: S("HH:MM"), fin: S("HH:MM"), inicio2: S("HH:MM"), fin2: S("HH:MM"), personas: { type: "integer" }, nota: S("Nota") }, ["id"])),
      quitar: A(S("id del turno")),
    }),
    run: (d, i) => {
      let needs = d.needs, positions = d.positions;
      const get = (id) => { const x = needs.find((y) => y.id === id); if (!x) throw new Error(`No existe el turno con id ${id}.`); return x; };
      const people = (v) => { if (!Number.isInteger(v) || v < 1 || v > 30) throw new Error("El número de personas debe estar entre 1 y 30."); return v; };
      list(i.quitar).forEach((id) => { get(id); needs = needs.filter((x) => x.id !== id); });
      list(i.modificar).forEach((x) => {
        const cur = { ...get(x.id) };
        [["inicio", "startTime"], ["fin", "endTime"], ["inicio2", "startTime2"], ["fin2", "endTime2"]].forEach(([k, f]) => { if (x[k] !== undefined) cur[f] = x[k] === "" ? "" : time(x[k], k); });
        if (x.personas !== undefined) cur.count = people(x.personas);
        if (x.nota !== undefined) cur.notes = x.nota;
        cur.hoursPerShift = shiftHours(cur);
        needs = needs.map((y) => (y.id === cur.id ? cur : y));
      });
      const added = list(i.anadir).map((x) => {
        let pos;
        try { pos = position({ positions }, x.puesto); } catch (e) {
          if (!x.crear_puesto) throw e;
          pos = String(x.puesto).trim();
          positions = [...positions, pos];
        }
        const nd = { id: uid(), day: dayOf(x.dia), position: pos, startTime: time(x.inicio, "inicio"), endTime: time(x.fin, "fin"), startTime2: "", endTime2: "", count: people(x.personas ?? 1), notes: x.nota || "", manual: true };
        if (x.inicio2 && x.fin2) Object.assign(nd, { startTime2: time(x.inicio2, "inicio2"), endTime2: time(x.fin2, "fin2") });
        nd.hoursPerShift = shiftHours(nd);
        return nd;
      });
      needs = [...needs, ...added];
      return { d: { ...d, needs, positions }, out: { anadidos: added.map(needLine), total_turnos: needs.length } };
    },
  },
  marcar_dias: {
    description: "Marca o desmarca vacaciones, personal extra o coordinación de una persona en días de la semana abierta. Si ya hay cuadrante, después usa ajustar_cuadrante para cubrir sus turnos.",
    schema: O({ persona: S("Nombre"), tipo: S("vacaciones = no viene; extra = sin puesto asignado; coordina = coordina ese día", { enum: ["vacaciones", "extra", "coordina"] }), dias: A(DAY), activar: { type: "boolean" } }, ["persona", "tipo", "dias", "activar"]),
    run: (d, i) => {
      const p = person(d, i.persona);
      const key = { vacaciones: "vacationDays", extra: "extraDays", coordina: "coordDays" }[i.tipo];
      if (!key) throw new Error("Tipo no válido.");
      const days = list(i.dias).map(dayOf);
      const staff = d.staff.map((s) => (s.id === p.id ? setDayKind(s, key, days, !!i.activar) : s));
      const me = staff.find((s) => s.id === p.id);
      return { d: { ...d, staff }, out: { persona: p.name, vacaciones: me.vacationDays, extra: me.extraDays, coordina: me.coordDays } };
    },
  },
  personal_externo: {
    description: "Personas que figuran en el cuadrante pero no son del equipo que se reparte (stage, productora): sus horas no cuentan y nunca se las pone en otros puestos. Con puestos_fijos aparecen con su nombre y sin horario esos días. Tras cambiarlos, usa preparar_turnos y después generar_cuadrante o ajustar_cuadrante.",
    schema: O({ persona: S("Nombre"), crear: { type: "boolean", description: "true si no está en la plantilla y hay que añadirla" }, externo: { type: "boolean" }, puestos_fijos: A(O({ puesto: S("Puesto"), dias: A(DAY) }, ["puesto", "dias"]), "Lista completa; sustituye la anterior. Vacía para quitarlos") }, ["persona", "externo"]),
    run: (d, i) => {
      let staff = d.staff, p;
      try { p = person(d, i.persona); } catch (e) {
        if (!i.crear || d.staff.some((s) => norm(s.name) === norm(i.persona))) throw e;
        p = normalizeStaff({ id: uid(), name: String(i.persona).trim(), hoursTarget: 0, hoursMax: 0 });
        staff = [...staff, p];
      }
      const regular = i.puestos_fijos ? list(i.puestos_fijos).map((r) => ({ position: position(d, r.puesto), days: list(r.dias).map(dayOf) })) : p.regular;
      const next = { ...p, external: !!i.externo, regular: i.externo ? regular : [] };
      return { d: { ...d, staff: staff.map((s) => (s.id === p.id ? next : s)) }, out: { persona: p.name, externo: next.external, puestos_fijos: next.regular } };
    },
  },
  registrar_historial: {
    description: "Apunta en el historial cuadrantes ANTIGUOS leídos de capturas o PDF, para contar qué puestos ha hecho cada uno. No crea turnos ni cambia la semana abierta. Envía todos los turnos de cada fecha: sustituyen lo que hubiera ese día. Una llamada por semana.",
    schema: O({ dias: A(O({ fecha: S("AAAA-MM-DD"), turnos: A(O({ persona: S("Nombre"), puesto: S("Puesto") }, ["persona", "puesto"])) }, ["fecha", "turnos"])) }, ["dias"]),
    run: (d, i) => {
      const log = { ...d.log }, unknown = new Set();
      let saved = 0;
      list(i.dias).forEach((x) => {
        if (!isValidIso(x.fecha)) throw new Error(`Fecha no válida: ${x.fecha}. Usa AAAA-MM-DD.`);
        const week = mondayOf(x.fecha), day = dayNameOf(x.fecha);
        if ((week === d.weekStartDate && d.schedule) || d.weeks[week]?.schedule) throw new Error(`La semana del ${week} ya tiene cuadrante en la app y ya cuenta en el historial.`);
        const slots = list(x.turnos).flatMap((t) => {
          let who, pos;
          try { who = person(d, t.persona); } catch { unknown.add(`persona ${t.persona}`); }
          try { pos = position(d, t.puesto); } catch { unknown.add(`puesto ${t.puesto}`); }
          return who && pos ? [{ personId: who.id, position: pos }] : [];
        });
        const add = logWeek({ [day]: slots }, d.staff), old = log[week] || { names: {}, rows: [] };
        log[week] = { names: { ...old.names, ...add.names }, rows: [...old.rows.filter((r) => DAYS[r[0]] !== day), ...add.rows] };
        saved += add.rows.length;
      });
      return { d: { ...d, log }, out: { turnos_apuntados: saved, no_reconocidos: [...unknown] } };
    },
  },
  condiciones: {
    description: "Condiciones sobre quién hace qué. no_poner: esta semana esa persona no hace ese puesto (un día o toda la semana). destaca_en: preferencia permanente para que esa persona tienda a hacer ese puesto.",
    schema: O({
      no_poner: A(O({ persona: S("Nombre"), puesto: S("Puesto"), dia: DAY, activar: { type: "boolean" } }, ["persona", "puesto", "activar"])),
      destaca_en: A(O({ persona: S("Nombre"), puesto: S("Puesto"), activar: { type: "boolean" } }, ["persona", "puesto", "activar"])),
    }),
    run: (d, i) => {
      let { avoid, staff } = d;
      list(i.no_poner).forEach((x) => {
        const e = { personId: person(d, x.persona).id, position: position(d, x.puesto), ...(x.dia ? { day: dayOf(x.dia) } : {}) };
        avoid = avoid.filter((a) => !(a.personId === e.personId && a.position === e.position && a.day === e.day));
        if (x.activar) avoid = [...avoid, e];
      });
      list(i.destaca_en).forEach((x) => {
        const p = person(d, x.persona), pos = position(d, x.puesto);
        staff = staff.map((s) => (s.id === p.id ? { ...s, strengths: [...s.strengths.filter((y) => y !== pos), ...(x.activar ? [pos] : [])] } : s));
      });
      return { d: { ...d, avoid, staff }, out: "Guardado." };
    },
  },
  generar_cuadrante: {
    description: "Reparte TODA la semana desde cero respetando grupos, horas, rotación y lo fijado. Úsala para el primer reparto de la semana o si piden rehacerlo entero. Para cambios concretos sobre un cuadrante existente usa ajustar_cuadrante.",
    schema: O({ fijar: A(PIN, "Personas que deben ir en un puesto concreto") }),
    run: (d, i) => {
      if (!d.needs.length) throw new Error("No hay turnos. Usa antes preparar_turnos.");
      const pins = readPins(d, i.fijar);
      const kept = keptPins(d).filter((k) => !pins.some((p) => p.day === k.day && (p.personId === k.personId || p.position === k.position)));
      const schedule = generateSchedule({ ...engineCtx(d), hist: historyFor(d), pins: [...pins, ...kept] });
      const next = { ...d, schedule };
      const missed = pins.filter((p) => !schedule.assignmentsByDay[p.day].some((s) => s.position === p.position && s.personId === p.personId));
      return { d: next, out: { cuadrante: snapshot(next).cuadrante, problemas: problems(next), fijos_no_aplicados: missed.map((p) => `${p.day} ${p.position}`), horas: schedule.summary.map((s) => `${s.name} ${s.assigned}h (reparto justo ${Math.round(s.goal * 4) / 4}h, máx ${s.max}h)`) } };
    },
  },
  ajustar_cuadrante: {
    description: "Cambia lo mínimo del cuadrante existente: coloca a las personas pedidas, libera a quien falte, incorpora turnos añadidos o quitados y cubre los huecos, sin tocar el resto. Devuelve los cambios exactos.",
    schema: O({ fijar: A(PIN), liberar: A(O({ dia: DAY, persona: S("Nombre") }, ["dia", "persona"]), "Quitar a alguien de su puesto ese día y no volver a asignarlo ese día") }),
    run: (d, i) => {
      if (!d.schedule) throw new Error("Todavía no hay cuadrante. Usa generar_cuadrante.");
      const pins = readPins(d, i.fijar);
      const release = list(i.liberar).map((x) => ({ day: dayOf(x.dia), personId: person(d, x.persona).id }));
      const { problems: failed, ...schedule } = adjustSchedule({ ...engineCtx(d), hist: historyFor(d), schedule: d.schedule, pins, release });
      const next = { ...d, schedule };
      return { d: next, out: { cambios: changesOf(d.schedule, schedule), no_aplicado: failed, problemas: problems(next) } };
    },
  },
};

export const DAY_KIND_KEYS = ["vacationDays", "extraDays", "coordDays"];
// Vacaciones, extra y coordinación son excluyentes en un mismo día.
export function setDayKind(s, key, days, on) {
  const next = { ...s };
  DAY_KIND_KEYS.forEach((k) => {
    const rest = s[k].filter((x) => !days.includes(x));
    if (k === key) next[k] = on ? DAYS.filter((x) => rest.includes(x) || days.includes(x)) : rest;
    else if (on) next[k] = rest;
  });
  return next;
}

export const toolDefinitions = Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, input_schema: t.schema }));

export const TOOL_LABELS = {
  consultar_estado: "Revisando el cuadrante", guardar_funciones: "Guardando funciones", abrir_semana: "Abriendo la semana",
  preparar_turnos: "Preparando turnos", editar_turnos: "Editando turnos", marcar_dias: "Marcando días",
  personal_externo: "Ajustando personal externo", registrar_historial: "Apuntando el historial", condiciones: "Guardando condiciones", generar_cuadrante: "Generando el cuadrante", ajustar_cuadrante: "Ajustando lo mínimo",
};

// Ejecuta una herramienta. Si falla, el borrador no cambia y la IA recibe el motivo.
export function runTool(draft, name, input) {
  const tool = Object.hasOwn(TOOLS, name) ? TOOLS[name] : null;
  try {
    if (!tool) throw new Error(`Herramienta desconocida: ${name}`);
    const { d, out } = tool.run(draft, input && typeof input === "object" ? input : {});
    return { draft: d === draft ? d : settle(draft, d), content: typeof out === "string" ? out : JSON.stringify(out), isError: false };
  } catch (e) {
    return { draft, content: e.message, isError: true };
  }
}
