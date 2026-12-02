import { DAY, dayKey, dayNightSleep, startOfDay, sleepMs } from "./stats";
import type { EventDoc } from "./types";

export interface RecapDay {
  k: number; // start of the day
  feeds: number;
  ml: number;
  sleep: number; // hours
  wet: number;
  dirty: number;
  entries: number;
}

export interface Recap {
  from: number;
  to: number;
  days: RecapDay[];
  daysLogged: number;
  entries: number;
  feeds: number;
  feedsPerDay: number;
  mlPerDay: number;
  sleepPerDay: number; // hours
  longest: { ms: number; start: number } | null;
  nightPct: number;
  diapers: number;
  diapersPerDay: number;
  wet: number;
  dirty: number;
  busiest: { k: number; entries: number } | null;
  temps: { count: number; maxC: number } | null;
  growth: EventDoc[];
  moments: EventDoc[];
  /** the 7 days before, for "vs last week"; null when there was nothing logged */
  prev: { feedsPerDay: number; sleepPerDay: number; diapersPerDay: number } | null;
}

const isFeed = (e: EventDoc) => e.type === "feed" && e.data.method !== "pump";

function dayStats(events: EventDoc[], k: number, now: number): RecapDay {
  const de = events.filter((e) => e.start >= k && e.start < k + DAY);
  const feeds = de.filter(isFeed);
  return {
    k,
    feeds: feeds.length,
    ml: feeds.reduce((a, e) => a + (e.data.ml ?? 0), 0),
    sleep: sleepMs(events, k, k + DAY, now) / 3600000,
    wet: de.filter((e) => e.type === "diaper" && e.data.kind !== "dirty").length,
    dirty: de.filter((e) => e.type === "diaper" && e.data.kind !== "wet").length,
    entries: de.length,
  };
}

/** The last seven days, today included, set against the seven before. */
export function computeRecap(events: EventDoc[], growth: EventDoc[], moments: EventDoc[], now = Date.now()): Recap {
  const d0 = startOfDay(now);
  const from = d0 - 6 * DAY;
  const to = d0 + DAY;
  const days = Array.from({ length: 7 }, (_, i) => dayStats(events, from + i * DAY, now));
  const inR = events.filter((e) => e.start >= from && e.start < to);
  // Averages use finished days only: today is still going, and would drag every "per day" figure down
  const todayDone = now - d0 >= 21 * 3600000;
  const logged = days.filter((d) => d.entries > 0);
  const counted = logged.filter((d) => d.k < d0 || todayDone);
  const base = counted.length ? counted : logged;
  const active = Math.max(1, base.length);
  const avg = (f: (d: RecapDay) => number) => base.reduce((a, d) => a + f(d), 0) / active;
  const sum = (f: (d: RecapDay) => number) => days.reduce((a, d) => a + f(d), 0);

  const sleeps = inR.filter((e) => e.type === "sleep" && e.end);
  const longest = sleeps.reduce<Recap["longest"]>((best, e) => (!best || e.end! - e.start > best.ms ? { ms: e.end! - e.start, start: e.start } : best), null);
  const dn = dayNightSleep(inR, now);
  const busiest = days.reduce<Recap["busiest"]>((best, d) => (d.entries > 0 && (!best || d.entries > best.entries) ? { k: d.k, entries: d.entries } : best), null);
  const temps = inR.filter((e) => e.type === "temperature" && e.data.tempC != null);

  const prevDays = Array.from({ length: 7 }, (_, i) => dayStats(events, from - 7 * DAY + i * DAY, now));
  const prevActive = prevDays.filter((d) => d.entries > 0).length;
  const prevSum = (f: (d: RecapDay) => number) => prevDays.reduce((a, d) => a + f(d), 0);

  return {
    from,
    to,
    days,
    daysLogged: new Set([...inR, ...growth.filter((e) => e.start >= from && e.start < to), ...moments.filter((e) => e.start >= from && e.start < to)].map((e) => dayKey(e.start))).size,
    entries: inR.length,
    feeds: sum((d) => d.feeds),
    feedsPerDay: avg((d) => d.feeds),
    mlPerDay: avg((d) => d.ml),
    sleepPerDay: avg((d) => d.sleep),
    longest,
    nightPct: dn.day + dn.night ? Math.round((dn.night / (dn.day + dn.night)) * 100) : 0,
    diapers: sum((d) => d.wet + d.dirty),
    diapersPerDay: avg((d) => d.wet + d.dirty),
    wet: sum((d) => d.wet),
    dirty: sum((d) => d.dirty),
    busiest,
    temps: temps.length ? { count: temps.length, maxC: Math.max(...temps.map((e) => e.data.tempC!)) } : null,
    growth: growth.filter((e) => e.start >= from && e.start < to),
    moments: moments.filter((e) => e.start >= from && e.start < to).sort((a, b) => a.start - b.start),
    prev: prevActive
      ? { feedsPerDay: prevSum((d) => d.feeds) / prevActive, sleepPerDay: prevSum((d) => d.sleep) / prevActive, diapersPerDay: prevSum((d) => d.wet + d.dirty) / prevActive }
      : null,
  };
}
