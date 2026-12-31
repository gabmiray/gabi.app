import { emptyData, normalizeData } from "../src/lib/data.js";

// Plantilla inventada: ningún dato real.
const P = (id, groups, extra = {}) => ({ id, name: `Persona ${id}`, hoursTarget: 20, hoursMax: 30, groups, ...extra });
export const show = (time, aforo, oros, cx = 0) => ({ time, aforo, oros, cx });

export function sample() {
  return normalizeData({
    ...emptyData(),
    weekStartDate: "2027-01-04",
    groups: [{ id: "bar", label: "Bares" }, { id: "club", label: "Barra club" }, { id: "oro", label: "Oro" }, { id: "taq", label: "Taquilla" }],
    positionGroupMap: { "Barra Schweppes": "bar", "Barra Platea 1": "bar", Chiringuito: "bar", "Barra Anfi": "bar", "Barra Club": "club", "Butaca Oro": "oro", Taquilla: "taq" },
    staff: [
      P("titular", ["club"], { hoursTarget: 12, hoursMax: 40 }),
      ...["b1", "b2", "b3", "b4", "b5", "b6", "b7"].map((x) => P(x, ["bar"])),
      ...["o1", "o2", "o3"].map((x) => P(x, ["oro", "taq"])),
      ...["t1", "t2", "t3"].map((x) => P(x, ["taq"])),
      ...["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"].map((x) => P(x, [])),
    ],
    shows: {
      "2027-01-06": [show("19:00", 400, 12)],
      "2027-01-07": [show("20:00", 400, 8, 2)],
      "2027-01-08": [show("17:00", 400, 19, 6), show("21:00", 400, 14, 4)],
      "2027-01-10": [show("14:00", 200, 9), show("18:00", 180, 4)],
    },
  });
}
