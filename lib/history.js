// Saved runs, kept in this browser (localStorage). Nothing leaves the browser.
// A run is saved as it goes and after every change a person makes, so old content can be opened again from /history.
import { withoutLogo } from "./logo.js";

export const HISTORY_KEY = "crew.history.v1";
export const MAX_RUNS = 30; // runs are kept per browser; when storage is full the oldest go first
const EVENT = "crew-history";
const MAX_SAVED_EVENTS = 300;

const store = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
};

function notify() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

export function parseRuns(raw) {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter((r) => r && r.id && r.state) : [];
  } catch {
    return [];
  }
}

// useSyncExternalStore pieces for the history page.
export function subscribeHistory(cb) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
export const snapshotHistory = () => store()?.getItem(HISTORY_KEY) || "";

export const listRuns = () => parseRuns(snapshotHistory()).sort((a, b) => b.updatedAt - a.updatedAt);
export const getRun = (id) => parseRuns(snapshotHistory()).find((r) => r.id === id) || null;

// Reading a saved run once and remembering it, so the page does not restart when its own autosave changes storage.
// A run that is not saved YET is remembered as missing only for the page that is creating it (freezeMissing): that page must not
// flip into "an earlier run" when its own first autosave lands. Any other page asking for the same id looks in storage again,
// so "Continue this week" finds a week that was created earlier in the same browser session.
// The page that read a run gives it back with releaseSaved when it is left, so the next visit sees what was saved since.
const loaded = new Map();
export function loadSavedOnce(id, { freezeMissing = false } = {}) {
  if (loaded.has(id)) {
    const remembered = loaded.get(id);
    if (remembered || freezeMissing) return remembered;
  }
  const run = getRun(id);
  if (run || freezeMissing) loaded.set(id, run || false);
  return run || false;
}
export const releaseSaved = (id) => loaded.delete(id);

// Keeps what is worth keeping: big tool answers are cut down, and only the latest events are kept.
export function toStorable(state) {
  const slim = (ev) => {
    if (ev.t !== "tool_result") return ev;
    if (ev.error) return ev;
    const d = ev.data;
    if (d?.results) return { ...ev, data: { source: d.source, results: d.results.map((r) => ({ title: r.title, url: r.url })) } };
    if (d?.text) return { ...ev, data: { title: d.title, url: d.url, text: "" } };
    return JSON.stringify(d ?? "").length > 1200 ? { ...ev, data: { note: "details not saved" } } : ev;
  };
  const { busy, making, picturing, events, ...rest } = state;
  return { ...rest, events: events.slice(-MAX_SAVED_EVENTS).map(slim) };
}

export function summarize(state) {
  const posts = state.posts.filter(Boolean);
  return {
    posts: posts.length,
    approved: posts.filter((p) => p.decision === "approved").length,
    withVisuals: posts.filter((p) => p.visuals).length,
    approvedNoVisuals: posts.filter((p) => p.decision === "approved" && !p.visuals).length,
    posted: posts.filter((p) => p.posted).length,
  };
}

// Saves (or updates) one run. Returns { ok, dropped }. When the browser's storage is full, the oldest runs are removed first.
// weekStart and focus belong to the week the person planned; businessId lets a business list its own weeks.
export function saveRun({ id, createdAt, business, state, weekStart = "", focus = "" }) {
  const ls = store();
  if (!ls) return { ok: false, dropped: 0 };
  // The logo stays with the business, not with every saved week (it would fill the browser's storage).
  const entry = { id, createdAt, updatedAt: Date.now(), name: business?.name || "Untitled", businessId: business?.id || "", weekStart, focus, business: withoutLogo(business), counts: summarize(state), state: toStorable(state) };
  let runs = parseRuns(ls.getItem(HISTORY_KEY)).filter((r) => r.id !== id);
  runs = [entry, ...runs].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_RUNS);
  let dropped = 0;
  for (;;) {
    try {
      ls.setItem(HISTORY_KEY, JSON.stringify(runs));
      notify();
      return { ok: true, dropped };
    } catch {
      if (runs.length <= 1) return { ok: false, dropped };
      runs = runs.slice(0, -1); // storage full: drop the oldest run and try again
      dropped += 1;
    }
  }
}

export function deleteRun(id) {
  const ls = store();
  if (!ls) return;
  ls.setItem(HISTORY_KEY, JSON.stringify(parseRuns(ls.getItem(HISTORY_KEY)).filter((r) => r.id !== id)));
  loaded.delete(id);
  notify();
}

export function clearRuns() {
  store()?.removeItem(HISTORY_KEY);
  loaded.clear();
  notify();
}
