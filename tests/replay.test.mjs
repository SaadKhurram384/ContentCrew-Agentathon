import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { REPLAYS, REPLAY_ID, SPEEDS, compressGap, createRecorder, playEvents, validReplay } from "../lib/replay.js";
import { initialState, reduce } from "../lib/run-state.js";

const ev = (t, extra = {}) => ({ t, ...extra });

test("a replay name is a plain name, so an address cannot point at another file", () => {
  for (const ok of ["ironleaf-free", "a", "week-2"]) assert.ok(REPLAY_ID.test(ok), ok);
  for (const bad of ["", "../secret", "a/b", "A", "-x", "a.json", "a b", "x".repeat(70)]) assert.ok(!REPLAY_ID.test(bad), bad);
});

test("playback keeps the rhythm but not the waiting", () => {
  assert.equal(compressGap(0), 60);
  assert.equal(compressGap(1000), 200);
  assert.equal(compressGap(600_000), 1400);
  assert.deepEqual(SPEEDS, [1, 2, 4]);
});

test("events are delivered in order, each after its compressed gap divided by the speed", async () => {
  const waits = [];
  const got = [];
  const done = await playEvents({
    events: [{ at: 0, ev: ev("a") }, { at: 1000, ev: ev("b") }, { at: 11_000, ev: ev("c") }],
    dispatch: (e) => got.push(e.t),
    speed: () => 2,
    sleep: async (ms) => waits.push(ms),
  });
  assert.equal(done, true);
  assert.deepEqual(got, ["a", "b", "c"]);
  assert.deepEqual(waits, [30, 100, 700]); // 60/2, 200/2, 1400/2
});

test("skipping to the end delivers the rest at once, and the speed can change while it plays", async () => {
  const waits = [];
  let skip = false;
  let speed = 1;
  const got = [];
  await playEvents({
    events: [1, 2, 3, 4].map((n) => ({ at: n * 1000, ev: ev(`e${n}`) })),
    dispatch: (e) => { got.push(e.t); if (e.t === "e1") speed = 4; if (e.t === "e2") skip = true; },
    speed: () => speed,
    skipped: () => skip,
    sleep: async (ms) => waits.push(ms),
  });
  assert.deepEqual(got, ["e1", "e2", "e3", "e4"]);
  assert.deepEqual(waits, [200, 50]); // first at 1x, second at 4x, then nothing once skipped
});

test("cancelling stops the playback and reports that it did not finish", async () => {
  const ctl = new AbortController();
  const got = [];
  const done = await playEvents({
    events: [1, 2, 3].map((n) => ({ at: n, ev: ev(`e${n}`) })),
    dispatch: (e) => { got.push(e.t); if (e.t === "e2") ctl.abort(); },
    signal: ctl.signal,
    sleep: async () => {},
  });
  assert.equal(done, false);
  assert.deepEqual(got, ["e1", "e2"]);
});

test("the recorder stamps each event with the time since the run began", () => {
  let t = 5000;
  const rec = createRecorder(() => t);
  t = 5400;
  rec.push(ev("x"));
  t = 7000;
  rec.push(ev("y"));
  assert.deepEqual(rec.events.map((e) => e.at), [400, 2000]);
});

test("a file is only played when it has the expected shape", () => {
  const good = { v: 1, id: "x", business: { id: "b", name: "B" }, week: { weekStart: "2026-11-30", focus: "" }, events: [{ at: 0, ev: ev("a") }] };
  assert.equal(validReplay(good), true);
  assert.equal(validReplay({ ...good, designs: { 0: { events: [{ at: 1, ev: ev("d") }], visuals: {} } } }), true);
  for (const bad of [null, {}, { ...good, v: 2 }, { ...good, events: [] }, { ...good, events: [{ at: "0", ev: ev("a") }] }, { ...good, business: { id: "b" } }, { ...good, designs: { 0: { events: "no" } } }]) {
    assert.equal(validReplay(bad), false);
  }
});

for (const entry of REPLAYS) {
  const file = new URL(`../public/replays/${entry.id}.json`, import.meta.url);
  const raw = readFileSync(file, "utf8");
  const replay = JSON.parse(raw);

  test(`recording "${entry.id}" is valid, small and has no secrets`, () => {
    assert.equal(validReplay(replay), true);
    assert.equal(replay.id, entry.id);
    assert.ok(statSync(file).size < 2_000_000, "keep recordings under 2 MB");
    assert.doesNotMatch(raw, /\bsk-[A-Za-z0-9_-]{16,}|\bAIza[0-9A-Za-z_-]{30,}|\bnvapi-[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]{20,}/);
  });

  test(`recording "${entry.id}" plays through the same reducer to a finished week`, () => {
    let state = reduce(initialState(), { t: "start", week: replay.week });
    for (const { ev: e } of replay.events) state = reduce(state, e);
    assert.equal(state.status, "done");
    const posts = state.posts.filter(Boolean);
    assert.ok(posts.length >= 1);
    assert.ok(state.plan && state.brief && state.ideas, "plan, research brief and ideas are all there");
    assert.ok(posts.every((p) => p.post?.hook !== undefined || p.post?.body), "every post has text");
    // each written post has a recorded design, so "Make visuals" works without a model
    posts.forEach((_, i) => assert.ok(replay.designs?.[String(i)]?.visuals, `a recorded design for post ${i}`));
  });
}

import { replaySummary } from "../lib/replay.js";
import { AGENT_LABELS } from "../lib/run-state.js";

test("the intro's mini player can draw a replay as it plays: agents, the latest lines, and the posts so far", () => {
  const replay = JSON.parse(readFileSync(new URL("../public/replays/ironleaf-free.json", import.meta.url), "utf8"));
  let state = reduce(initialState(), { t: "start", week: replay.week });
  const empty = replaySummary(state, AGENT_LABELS);
  assert.equal(empty.done, false);
  assert.deepEqual(empty.agents.map((a) => a[0]), ["planner", "researcher", "strategist", "writer", "critic", "designer"]);
  assert.ok(empty.agents.every(([, s]) => s === "waiting"));
  let sawLines = false;
  let sawWorking = false;
  for (const { ev: e } of replay.events) {
    state = reduce(state, e);
    const s = replaySummary(state, AGENT_LABELS);
    assert.ok(s.lines.length <= 4);
    if (s.lines.length) sawLines = true;
    if (s.agents.some(([, st]) => st === "working")) sawWorking = true;
  }
  assert.ok(sawLines && sawWorking, "the player has something to show while it plays");
  const end = replaySummary(state, AGENT_LABELS);
  assert.equal(end.done, true);
  assert.ok(end.posts.length >= 1 && end.posts.every((p) => p.hook && p.platform), "every post shows a hook");
  assert.ok(end.tokens > 1000);
  assert.ok(end.lines.every((l) => !/undefined/.test(l)), "labels are real names");
});

test("playback can be slowed below normal speed (the intro's player runs at half speed)", async () => {
  const waits = [];
  await playEvents({ events: [{ at: 0, ev: ev("a") }, { at: 1000, ev: ev("b") }], dispatch: () => {}, speed: () => 0.5, sleep: async (ms) => waits.push(ms) });
  assert.deepEqual(waits, [120, 400]); // 60 / 0.5 and 200 / 0.5
  const tiny = [];
  await playEvents({ events: [{ at: 0, ev: ev("a") }], dispatch: () => {}, speed: () => 0, sleep: async (ms) => tiny.push(ms) });
  assert.equal(tiny[0], 600, "a speed of 0 is treated as the slowest allowed, never as a stop or a division by zero");
});
