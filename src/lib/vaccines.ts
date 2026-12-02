import { addDays, addMonths, addWeeks, addYears } from "date-fns";
import { DAY } from "./stats";
import type { Baby } from "./types";

/*
 * The Dutch national immunisation programme (Rijksvaccinatieprogramma) for children, as published at
 * rijksvaccinatieprogramma.nl. The app only reminds and records: invitations and advice come from the
 * consultatiebureau / GGD, and the dates here are guidance.
 */
export type VaccineCode = "rsv" | "rota" | "dkthibhepb" | "pneu" | "bmr" | "menacwy" | "dkt" | "hpv" | "dtp";

export interface VaccineMoment {
  id: string;
  /** "rsv" follows the birth-month rule; otherwise from/to in weeks, months or years of age */
  age: "rsv" | { kind: "weeks" | "months" | "years"; from: number; to?: number };
  vaccines: VaccineCode[];
  note?: "pertussis" | "hpv2" | "rsv";
}

export const SCHEDULE: VaccineMoment[] = [
  { id: "rsv", age: "rsv", vaccines: ["rsv"], note: "rsv" },
  { id: "w6", age: { kind: "weeks", from: 6, to: 9 }, vaccines: ["rota", "dkthibhepb"], note: "pertussis" },
  { id: "m3", age: { kind: "months", from: 3 }, vaccines: ["rota", "dkthibhepb", "pneu"] },
  { id: "m5", age: { kind: "months", from: 5 }, vaccines: ["dkthibhepb", "pneu"] },
  { id: "m12", age: { kind: "months", from: 12 }, vaccines: ["dkthibhepb", "pneu"] },
  { id: "m14", age: { kind: "months", from: 14 }, vaccines: ["bmr", "menacwy"] },
  { id: "y3", age: { kind: "years", from: 3 }, vaccines: ["bmr"] },
  { id: "y5", age: { kind: "years", from: 5 }, vaccines: ["dkt"] },
  { id: "y10", age: { kind: "years", from: 10 }, vaccines: ["hpv"], note: "hpv2" },
  { id: "y14", age: { kind: "years", from: 14 }, vaccines: ["dtp", "menacwy"] },
];

export interface Win {
  from: number;
  to: number;
}

const parseBirth = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();

/** When a vaccination moment is meant to happen for a baby with this birth date. */
export function windowOf(birthDate: string, m: VaccineMoment): Win {
  const b = parseBirth(birthDate);
  const a = m.age;
  if (a === "rsv") {
    const month = b.getMonth();
    // born October to March: within two weeks; born April to September: in September or October
    if (month >= 9 || month <= 2) return { from: b.getTime(), to: endOfDay(addDays(b, 14)) };
    return { from: Math.max(b.getTime(), new Date(b.getFullYear(), 8, 1).getTime()), to: endOfDay(new Date(b.getFullYear(), 9, 31)) };
  }
  if (a.kind === "weeks") return { from: addWeeks(b, a.from).getTime(), to: endOfDay(addWeeks(b, a.to ?? a.from)) };
  if (a.kind === "months") {
    const f = addMonths(b, a.from);
    return { from: f.getTime(), to: endOfDay(addMonths(f, 1)) };
  }
  const f = addYears(b, a.from);
  return { from: f.getTime(), to: endOfDay(addMonths(f, 3)) };
}

export type VStatus = "done" | "due" | "soon" | "overdue" | "past" | "later";
const SOON = 14 * DAY; // "coming up" this long before the window opens
const OVERDUE = 60 * DAY; // after this a missed moment stops nagging

export function statusOf(w: Win, doneAt: number | undefined, now: number): VStatus {
  if (doneAt) return "done";
  if (now > w.to + OVERDUE) return "past";
  if (now > w.to) return "overdue";
  if (now >= w.from) return "due";
  if (w.from - now <= SOON) return "soon";
  return "later";
}

export interface Row {
  m: VaccineMoment;
  win: Win;
  doneAt?: number;
  status: VStatus;
}

/** Every moment with its dates and status, in the order they happen. */
export function rowsFor(baby: Pick<Baby, "birthDate" | "vaccines">, now: number): Row[] {
  return SCHEDULE.map((m) => {
    const win = windowOf(baby.birthDate, m);
    const doneAt = baby.vaccines?.[m.id];
    return { m, win, doneAt, status: statusOf(win, doneAt, now) };
  }).sort((a, b) => a.win.from - b.win.from);
}

/** The one moment worth a card on Home: what is due or overdue, otherwise what is about to open. */
export function attention(baby: Pick<Baby, "birthDate" | "vaccines">, now: number): Row | null {
  const rows = rowsFor(baby, now);
  return rows.find((r) => r.status === "due" || r.status === "overdue") ?? rows.find((r) => r.status === "soon") ?? null;
}

/** The next moment that has not happened yet, for the push reminder (a week before its window opens, at 09:00). */
export function nextToNotify(baby: Pick<Baby, "birthDate" | "vaccines">, now: number): { row: Row; at: number } | null {
  const row = rowsFor(baby, now).find((r) => !r.doneAt && r.win.to >= now);
  if (!row) return null;
  const d = new Date(row.win.from - 7 * DAY);
  d.setHours(9, 0, 0, 0);
  return { row, at: d.getTime() };
}
