// Replay: a finished run, recorded as the stream of events the crew produced, played back through the same screens at no cost.
// A recording is a JSON file in public/replays/<id>.json:
//   { v: 1, id, title, description, mode, recordedAt, business, week: { weekStart, focus },
//     events: [{ at, ev }],                   the crew's events, `at` = milliseconds since the run began
//     designs: { "<post index>": { events: [{ at, ev }], visuals } } }   what the Designer made for each post
// Playing it calls no model and no server route: the page reads one static file and feeds the events to the same reducer a live run uses.

// The recordings that ship with the app. A test checks that each one has a valid file.
export const REPLAYS = [
  {
    id: "ironleaf-free",
    title: "A full week for a coffee roaster",
    blurb: "Ironleaf Coffee Roasters: the whole crew from the plan to reviewed posts, in a few minutes.",
  },
];

// Only plain names are loaded, so an address cannot point at another file.
export const REPLAY_ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

export const SPEEDS = [1, 2, 4];

// A real run takes minutes because the models think. Playback keeps the rhythm but not the waiting.
export const compressGap = (ms) => Math.min(Math.max(ms * 0.2, 60), 1400);

const isEvents = (list) => Array.isArray(list) && list.every((x) => x && typeof x.at === "number" && x.ev && typeof x.ev.t === "string");

// True when a parsed file looks like a recording the page can play.
export function validReplay(r) {
  return Boolean(
    r && r.v === 1 && typeof r.id === "string" && r.business && typeof r.business.id === "string" && typeof r.business.name === "string" &&
      r.week && isEvents(r.events) && r.events.length > 0 && (r.designs === undefined || Object.values(r.designs).every((d) => isEvents(d?.events))),
  );
}

const sleepFor = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });

// Feeds the events to `dispatch` with their rhythm. `speed()` and `skipped()` are read before every event so the person can change
// the speed, or jump to the end, while it plays. Resolves true when every event was delivered, false when it was cancelled.
export async function playEvents({ events, dispatch, speed = () => 1, skipped = () => false, signal, sleep = sleepFor }) {
  let previous = 0;
  for (const { at, ev } of events) {
    if (signal?.aborted) return false;
    if (!skipped()) await sleep(compressGap(at - previous) / Math.max(0.1, speed()), signal);
    if (signal?.aborted) return false;
    previous = at;
    dispatch(ev);
  }
  return true;
}

// Collects events with the time they arrived, for scripts/record-replay.mjs.
export function createRecorder(now = Date.now) {
  const start = now();
  const events = [];
  return { events, push: (ev) => events.push({ at: now() - start, ev }) };
}

// What a small player (the last intro card) shows of a replay in progress, from the run state built so far:
// the six agents and how each is doing, the latest few lines of what the crew said, and the posts written so far.
const ORDER = ["planner", "researcher", "strategist", "writer", "critic", "designer"];
const firstLine = (text) => String(text || "").split("\n").find((l) => l.trim())?.trim() || "";

export function replaySummary(state, labels = {}) {
  const lines = (state.events || [])
    .filter((e) => (e.t === "step" && e.text) || e.t === "handoff")
    .slice(-4)
    .map((e) => (e.t === "handoff" ? `${labels[e.from] || e.from} → ${labels[e.to] || e.to}: ${e.what}` : `${labels[e.agent] || e.agent}: ${e.text}`));
  return {
    agents: ORDER.map((id) => [id, state.agents?.[id] || "waiting"]),
    lines,
    tokens: state.tokens || 0,
    posts: (state.posts || []).filter(Boolean).map((p) => ({ platform: p.platform, format: p.format, hook: firstLine(p.post?.hook) || firstLine(p.post?.body), score: p.review?.score ?? null })),
    done: state.status === "done",
  };
}
