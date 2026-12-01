import { collection, getDocsFromCache, getDocsFromServer, onSnapshot, orderBy, query, where, type FirestoreError, type QuerySnapshot } from "firebase/firestore";
import { db } from "./firebase";
import { DAY, startOfDay } from "./stats";

/*
 * Firestore bills every document a query reads from the server, so listening to weeks of history on every app
 * open is expensive. Instead:
 *  - only the last few days are followed live;
 *  - the full history is shown from the on-device cache (free, and it includes every local write);
 *  - that cache is refreshed from the server once a day per device.
 * The trade-off: a change another parent makes to an entry older than LIVE_DAYS can take a day to appear.
 */
const HISTORY_DAYS = 35;
const LIVE_DAYS = 3;
const REFRESH_MS = DAY;

// Rounded to midnight so the query stays identical between opens, which lets Firestore resume it and bill only changes
const daysAgo = (n: number) => startOfDay(Date.now() - n * DAY);

/** Everything from this moment on is held by the app. */
export const historyStart = () => daysAgo(HISTORY_DAYS);

interface Synced {
  at: number;
  count: number; // entries the last refresh returned, to notice a cleared cache
}

export function watchHistory(babyId: string, onData: (s: QuerySnapshot) => void, onError: (e: FirestoreError) => void): () => void {
  const col = collection(db, "babies", babyId, "events");
  const history = query(col, where("start", ">=", historyStart()), orderBy("start", "desc"));
  const key = `tt-history-${babyId}`;
  let synced: Synced | null = null;
  try {
    synced = JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {}

  let live = true;
  let busy = false;
  let shown = false;
  let latest: QuerySnapshot | null = null;
  let stopFull: (() => void) | undefined;
  // A device that never synced waits for the first refresh, so it doesn't briefly show only the last few days
  let waiting = !synced && navigator.onLine;
  const emit = () => {
    if (!latest || waiting) return;
    shown = true;
    onData(latest);
  };

  const refresh = async () => {
    if (busy || !navigator.onLine) return;
    busy = true;
    try {
      const s = await getDocsFromServer(history);
      // Without on-device storage (some private browsing modes) nothing is kept: follow the whole history live instead
      if (live && !stopFull && (await getDocsFromCache(history)).size < s.size / 2) {
        stopHistory();
        stopFull = onSnapshot(history, { includeMetadataChanges: true }, (full) => {
          latest = full;
          waiting = false;
          emit();
        }, onError);
      }
      synced = { at: Date.now(), count: s.size };
      try {
        localStorage.setItem(key, JSON.stringify(synced));
      } catch {}
    } catch (e) {
      console.warn(`[tots] History refresh failed: ${(e as FirestoreError).code}`);
    }
    busy = false;
    if (!live) return;
    waiting = false;
    emit();
  };
  const refreshIfStale = () => {
    if (!synced || Date.now() - synced.at > REFRESH_MS) void refresh();
  };

  const stopRecent = onSnapshot(query(col, where("start", ">=", daysAgo(LIVE_DAYS)), orderBy("start", "desc")), () => {}, onError);
  const stopHistory = onSnapshot(
    history,
    { source: "cache", includeMetadataChanges: true },
    (s) => {
      // fewer entries cached than the last refresh returned (allowing for deletions and ageing out): fetch again
      const lost = !shown && !!synced && s.size < synced.count / 2;
      latest = s;
      emit();
      if (lost) void refresh();
    },
    onError,
  );
  // if the server can't be reached, show what is on the device
  const fallback = setTimeout(() => {
    waiting = false;
    emit();
  }, 6000);

  refreshIfStale();
  // an app left open (or brought back from the background) still refreshes daily
  const onVisible = () => document.visibilityState === "visible" && refreshIfStale();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", refreshIfStale);

  return () => {
    live = false;
    clearTimeout(fallback);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", refreshIfStale);
    stopRecent();
    stopHistory();
    stopFull?.();
  };
}
