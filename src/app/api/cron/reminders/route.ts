import { NextResponse } from "next/server";
import { adminDb } from "@/lib/server/admin";
import { sendToUser } from "@/lib/server/push";
import { sweepDueWrapped, sweepYearWrapped } from "@/lib/server/wrapped";

export const dynamic = "force-dynamic";

const TXT = {
  en: {
    feedTitle: "Time for the next feed?",
    feedBody: (n: string, ago: string) => `${n} was last fed ${ago} ago.`,
    weeklyTitle: (n: string) => `${n}'s week is ready 📊`,
    weeklyBody: "See how the past 7 days went.",
  },
  nl: {
    feedTitle: "Tijd voor de volgende voeding?",
    feedBody: (n: string, ago: string) => `${n} is ${ago} geleden voor het laatst gevoed.`,
    weeklyTitle: (n: string) => `De week van ${n} is klaar 📊`,
    weeklyBody: "Bekijk hoe de afgelopen 7 dagen waren.",
  },
};

function localParts(ts: number, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hour12: false, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(ts).map((x) => [x.type, x.value]));
  const hh = p.hour === "24" ? "00" : p.hour;
  return { day: `${p.year}-${p.month}-${p.day}`, hm: `${hh}:${p.minute}`, minutes: parseInt(hh) * 60 + parseInt(p.minute), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}
const toMin = (s: string) => parseInt(s.slice(0, 2)) * 60 + parseInt(s.slice(3, 5));
const inQuiet = (m: number, start: string, end: string) => {
  const a = toMin(start), b = toMin(end);
  return a <= b ? m >= a && m < b : m >= a || m < b;
};

/**
 * This route runs every minute, so reading everything fresh each time would use up the daily Firestore quota.
 * Lookups are remembered for a few minutes on the warm server instance, and re-read right before anything is sent.
 */
const TTL = 5 * 60000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

/** Called every minute by a Cloudflare Worker cron trigger (see /workers/reminders). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || (auth !== `Bearer ${secret}` && req.headers.get("x-cron-secret") !== secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = adminDb();
  const now = Date.now();
  // Wrapped periods last three months (and opening the app checks them too), so an hourly sweep is plenty
  const wrapped = new Date(now).getUTCMinutes() === 0 ? await sweepDueWrapped().catch(() => -1) : 0;
  // New Year Wrapped: one daily slot (17:00 UTC) during the season, then a marker makes it a single read
  const nowD = new Date(now);
  const yearWrapped = nowD.getUTCHours() === 17 && nowD.getUTCMinutes() < 5 ? await sweepYearWrapped(now).catch(() => -1) : 0;
  const read = async (path: string) => (await db.doc(path).get()).data();
  const reminders = await cached("reminders", async () => (await db.collection("reminders").where("enabled", "==", true).get()).docs.map((d) => ({ id: d.id, data: d.data() })));
  let sent = 0;

  /** What to send for this reminder right now, or null if nothing is due. */
  const check = (id: string, r: FirebaseFirestore.DocumentData, u: FirebaseFirestore.DocumentData, b: FirebaseFirestore.DocumentData) => {
    if (!(b.memberUids as string[])?.includes(r.ownerUid)) return null;
    const tz = u.tz || "UTC";
    const lang: "en" | "nl" = u.locale === "nl" ? "nl" : "en";
    const lp = localParts(now, tz);

    if (r.type === "feed") {
      if (!b.lastFeedAt || !r.intervalHours) return null;
      const due = b.lastFeedAt + r.intervalHours * 3600000;
      if (now < due || now - due > 6 * 3600000 || (r.lastSentAt ?? 0) >= due) return null;
      if (u.quiet?.enabled && inQuiet(lp.minutes, u.quiet.start, u.quiet.end)) return null;
      const mins = Math.round((now - b.lastFeedAt) / 60000);
      const ago = `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
      return { payload: { title: TXT[lang].feedTitle, body: TXT[lang].feedBody(b.name, ago), url: "/home", tag: `feed-${r.babyId}` }, mark: { lastSentAt: now } };
    }
    if (r.type === "daily") {
      if (!r.time || r.time !== lp.hm || r.lastSentDay === lp.day) return null;
      // the baby's daily vitamin was already given today: nothing to remind about
      if (b.vitamin?.enabled && b.vitamin.name === r.label && b.lastSupplementAt && localParts(b.lastSupplementAt, tz).day === lp.day) return null;
      return { payload: { title: r.label || "Reminder", body: b.name, url: "/home", tag: `daily-${id}` }, mark: { lastSentDay: lp.day } };
    }
    if (r.type === "vaccine") {
      // the app keeps notifyAt, title and body pointed at the next vaccination
      if (!r.notifyAt || !r.title || now < r.notifyAt || now - r.notifyAt > 3 * 86400000 || (r.lastSentAt ?? 0) >= r.notifyAt) return null;
      if (u.quiet?.enabled && inQuiet(lp.minutes, u.quiet.start, u.quiet.end)) return null;
      return { payload: { title: r.title, body: r.body ?? "", url: "/vaccines", tag: `vaccine-${id}` }, mark: { lastSentAt: now } };
    }
    if (r.type === "weekly") {
      if (!r.time || r.time !== lp.hm || r.lastSentDay === lp.day || lp.weekday !== (r.weekday ?? 0)) return null;
      return { payload: { title: TXT[lang].weeklyTitle(b.name), body: TXT[lang].weeklyBody, url: "/recap", tag: `weekly-${id}` }, mark: { lastSentDay: lp.day } };
    }
    return null;
  };

  for (const { id, data: r } of reminders) {
    const userPath = `users/${r.ownerUid}`, babyPath = `babies/${r.babyId}`;
    const u = await cached(userPath, () => read(userPath));
    const b = await cached(babyPath, () => read(babyPath));
    if (!u || !b || !check(id, r, u, b)) continue;

    // It looks due: confirm with fresh data (a feed may just have been logged, or the reminder turned off)
    const [fr, fu, fb] = await Promise.all([read(`reminders/${id}`), read(userPath), read(babyPath)]);
    cache.set(userPath, { at: now, value: Promise.resolve(fu) });
    cache.set(babyPath, { at: now, value: Promise.resolve(fb) });
    if (!fr?.enabled || !fu || !fb) continue;
    const due = check(id, fr, fu, fb);
    if (!due) continue;
    const n = await sendToUser(fr.ownerUid, due.payload);
    await db.doc(`reminders/${id}`).update(due.mark);
    Object.assign(r, due.mark);
    sent += n;
  }
  return NextResponse.json({ checked: reminders.length, sent, wrapped, yearWrapped });
}
