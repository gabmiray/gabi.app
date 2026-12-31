// Acciones de los botones. Son las mismas operaciones que usa la IA.
import { adjustSchedule, generateSchedule } from "./engine.js";
import { engineCtx } from "./data.js";
import { historyFor, keptPins } from "./assistantTools.js";

export const generate = (d) => ({ ...d, schedule: generateSchedule({ ...engineCtx(d), hist: historyFor(d), pins: keptPins(d) }) });

export function adjust(d, pins = []) {
  const { problems: _problems, ...schedule } = adjustSchedule({ ...engineCtx(d), hist: historyFor(d), schedule: d.schedule, pins });
  return { ...d, schedule };
}

export const setSlot = (d, day, index, patch) => ({
  ...d,
  schedule: { ...d.schedule, assignmentsByDay: { ...d.schedule.assignmentsByDay, [day]: d.schedule.assignmentsByDay[day].map((s, i) => (i === index ? { ...s, ...patch } : s)) } },
});
