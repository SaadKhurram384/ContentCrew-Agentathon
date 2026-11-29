import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { saveRun, listRuns, getRun, deleteRun, clearRuns, toStorable, summarize, loadSavedOnce, releaseSaved, parseRuns, MAX_RUNS, HISTORY_KEY } from "../lib/history.js";
import { initialState, reduce } from "../lib/run-state.js";

// A tiny localStorage stand-in. `limit` is the biggest value it will accept, to act like a full browser store.
function fakeStorage(limit = Infinity) {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > limit) throw new Error("QuotaExceededError");
      data.set(k, String(v));
    },
    removeItem: (k) => data.delete(k),
  };
}
beforeEach(() => {
  globalThis.localStorage = fakeStorage();
  clearRuns();
});

const post = (over = {}) => ({ topic: "t", platform: "linkedin", format: "text", post: { hook: "h", body: "b", cta: "", slides: [] }, decision: "pending", ...over });
const state = (over = {}) => ({ ...initialState(), status: "done", plan: { goals: ["g"] }, posts: [post(), post({ decision: "approved", visuals: { hashtags: ["a1b"] } })], events: [], ...over });
const biz = { id: "x", name: "Acme" };
let n = 0;
const run = (over = {}) => ({ id: `r${++n}`, createdAt: 1, business: biz, state: state(), ...over });

test("a saved run can be listed and opened again with its posts, edits and visuals", () => {
  const r = run();
  assert.equal(saveRun(r).ok, true);
  const got = getRun(r.id);
  assert.equal(got.name, "Acme");
  assert.deepEqual(got.counts, { posts: 2, approved: 1, withVisuals: 1, approvedNoVisuals: 0, posted: 0 });
  assert.equal(got.state.posts[1].visuals.hashtags[0], "a1b");
  assert.equal(listRuns().length, 1);
});

test("saving the same run again updates it instead of adding a second copy", () => {
  const r = run();
  saveRun(r);
  saveRun({ ...r, state: state({ posts: [post({ decision: "approved" })] }) });
  assert.equal(listRuns().length, 1);
  assert.equal(getRun(r.id).counts.approved, 1);
});

test("only the newest runs are kept", () => {
  for (let i = 0; i < MAX_RUNS + 4; i++) saveRun(run());
  assert.equal(listRuns().length, MAX_RUNS);
});

test("when the browser's storage is full the oldest runs are dropped to make room, and the newest is kept", () => {
  const big = () => state({ events: Array.from({ length: 40 }, (_, i) => ({ id: i, t: "step", agent: "writer", text: "x".repeat(200) })) });
  globalThis.localStorage = fakeStorage(30_000);
  const ids = [];
  for (let i = 0; i < 6; i++) {
    const r = run({ state: big() });
    ids.push(r.id);
    assert.equal(saveRun(r).ok, true);
  }
  const kept = listRuns().map((r) => r.id);
  assert.ok(kept.length < 6 && kept.length >= 1);
  assert.ok(kept.includes(ids.at(-1)));
});

test("a run that cannot fit at all reports failure instead of throwing", () => {
  globalThis.localStorage = fakeStorage(50);
  assert.equal(saveRun(run()).ok, false);
});

test("storage that is missing or blocked never crashes the page", () => {
  globalThis.localStorage = undefined;
  assert.deepEqual(saveRun(run()), { ok: false, dropped: 0 });
  assert.deepEqual(listRuns(), []);
  assert.deepEqual(parseRuns("not json"), []);
  assert.deepEqual(parseRuns('{"a":1}'), []);
});

test("delete removes one run, clear removes all", () => {
  const a = run();
  const b = run();
  saveRun(a);
  saveRun(b);
  deleteRun(a.id);
  assert.deepEqual(listRuns().map((r) => r.id), [b.id]);
  clearRuns();
  assert.equal(globalThis.localStorage.getItem(HISTORY_KEY), null);
});

test("saving cuts big tool answers and old events but keeps what the trace shows", () => {
  const events = [
    { id: 1, t: "tool_result", tool: "web_search", data: { source: "wikipedia", results: [{ title: "T", url: "https://x.example", snippet: "long ".repeat(200) }] } },
    { id: 2, t: "tool_result", tool: "read_page", data: { title: "P", url: "https://y.example", text: "huge ".repeat(1000) } },
    { id: 3, t: "tool_result", tool: "check_post", data: { ok: true, errors: [] } },
    { id: 4, t: "tool_result", tool: "web_search", error: "HTTP 429" },
    ...Array.from({ length: 400 }, (_, i) => ({ id: 10 + i, t: "step", text: "s" })),
  ];
  const slim = toStorable(state({ events, busy: { 1: true }, making: { 0: true } }));
  assert.equal(slim.events.length, 300);
  const [a, b, c, d] = toStorable(state({ events: events.slice(0, 4) })).events;
  assert.deepEqual(a.data, { source: "wikipedia", results: [{ title: "T", url: "https://x.example" }] });
  assert.equal(b.data.text, "");
  assert.deepEqual(c.data, { ok: true, errors: [] });
  assert.equal(d.error, "HTTP 429");
  assert.equal("busy" in slim, false);
  assert.equal("making" in slim, false);
  assert.equal(summarize(state()).approved, 1);
});

test("a saved run is read once and the same object comes back, so the page does not restart when it autosaves", () => {
  const r = run();
  saveRun(r);
  const first = loadSavedOnce(r.id);
  saveRun({ ...r, state: state({ posts: [] }) });
  assert.equal(loadSavedOnce(r.id), first);
  assert.equal(loadSavedOnce("missing"), false);
});

test("opening a saved run restores the page state, and a run saved mid-way shows as stopped", () => {
  const saved = state({ status: "running", usd: 0.5 });
  const s = reduce(initialState(), { t: "load", state: saved });
  assert.equal(s.status, "stopped");
  assert.equal(s.usd, 0.5);
  assert.deepEqual(s.busy, {});
  assert.equal(reduce(initialState(), { t: "load", state: state() }).status, "done");
});

// The bug behind "Continue this week" saying "That saved week was not found": the run page read the new run's id before the run
// was saved, remembered "missing", and a later visit to the same id in the same browser session was told the same.
test("a week that was not saved yet when its own page opened is found by the next page that asks for it", () => {
  const r = run();
  assert.equal(loadSavedOnce(r.id, { freezeMissing: true }), false); // the page that starts the run: nothing saved yet
  saveRun(r); // its autosave lands
  assert.equal(loadSavedOnce(r.id, { freezeMissing: true }), false, "the page that is creating the run does not flip into 'an earlier run'");
  const opened = loadSavedOnce(r.id); // "Continue this week" opens the same id from another page
  assert.ok(opened, "the saved week is found");
  assert.equal(opened.id, r.id);
});

test("an unknown id is reported as missing without being remembered, so a later save is seen", () => {
  assert.equal(loadSavedOnce("later"), false);
  saveRun(run({ id: "later" }));
  assert.equal(loadSavedOnce("later").id, "later");
});

test("leaving the page gives the remembered week back, so the next visit sees what was saved in between", () => {
  const r = run();
  saveRun(r);
  const first = loadSavedOnce(r.id);
  assert.equal(first.counts.posts, 2);
  saveRun({ ...r, state: state({ posts: [post()] }) }); // the person kept working, and the page autosaved
  assert.equal(loadSavedOnce(r.id), first, "while the page is open it keeps the copy it started with");
  releaseSaved(r.id); // the page is left
  assert.equal(loadSavedOnce(r.id).counts.posts, 1, "the next visit reads the latest save, not a stale copy");
});
