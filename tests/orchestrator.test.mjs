import { test } from "node:test";
import assert from "node:assert/strict";
import { runCrew, reviseWithFeedback } from "../lib/orchestrator.js";

// A fake /api/agents/<name>: streams a step event, then done with canned output (or an error event).
// outputs[name] may be a function of the request body. failOn(name, body) -> true makes that call return an error event.
function fakeFetch(outputs, { failOn = () => false } = {}) {
  const calls = [];
  const impl = async (url, init) => {
    const name = url.split("/").pop();
    const body = JSON.parse(init.body);
    calls.push({ name, body });
    const lines = [{ t: "step", agent: name, text: `${name} working` }];
    if (failOn(name, body, calls)) lines.push({ t: "error", agent: name, message: "Too many requests" });
    else lines.push({ t: "done", agent: name, output: typeof outputs[name] === "function" ? outputs[name](body, calls) : outputs[name], usage: { inputTokens: 1, outputTokens: 1, usd: 0.5 } });
    const enc = new TextEncoder().encode(lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    const cut = Math.floor(enc.length / 2); // split mid-line to prove the line buffer works
    const chunks = [enc.slice(0, cut), enc.slice(cut)];
    let i = 0;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (i < 2 ? { value: chunks[i++], done: false } : { value: undefined, done: true }) }) } };
  };
  return { impl, calls };
}

const picks = [1, 2, 3].map((n) => ({ platform: "linkedin", angle: { angle_id: `A${n}`, topic: `t${n}`, format: "text" } }));
const passReview = { score: 9, verdict: "pass", issues: [], feedback: "" };
const reviseReview = { score: 4, verdict: "revise", issues: ["generic hook"], feedback: "Use the stale-beans pain in the hook." };
const outputs = {
  planner: { goals: ["g"], questions: ["q1", "q2", "q3"] },
  researcher: { audience: {}, icp: {}, competitors: [{}], sources: [{}], what_gets_shared: {} },
  strategist: { angles: [], picks },
  writer: (b) => ({ platform: "linkedin", format: "text", topic: b.pick.angle.topic, post: { hook: `hook ${b.pick.angle.angle_id}${b.feedback ? " v2" : ""}`, body: "b", cta: "", slides: [] }, issues: [] }),
  critic: () => passReview,
};

const kinds = (events, t) => events.filter((e) => e.t === t);

test("the crew runs the agents in order, hands work over, and every post is reviewed by the critic", async () => {
  const { impl, calls } = fakeFetch(outputs);
  const events = [];
  const run = await runCrew({ business: { id: "ironleaf" }, onEvent: (e) => events.push(e), fetchImpl: impl });
  assert.deepEqual(calls.slice(0, 3).map((c) => c.name), ["planner", "researcher", "strategist"]);
  assert.equal(calls.filter((c) => c.name === "writer").length, 3);
  assert.equal(calls.filter((c) => c.name === "critic").length, 3);
  const pairs = kinds(events, "handoff").map((e) => `${e.from}>${e.to}`);
  assert.deepEqual(pairs.slice(0, 3), ["planner>researcher", "researcher>strategist", "strategist>writer"]);
  assert.equal(pairs.filter((p) => p === "writer>critic").length, 3);
  assert.equal(run.posts.length, 3);
  assert.ok(run.posts.every((p) => p.status === "passed" && p.decision === "pending" && p.pick.angle.angle_id));
  const done = events.at(-1);
  assert.equal(done.t, "run_done");
  assert.equal(done.usd, 0.5 * (3 + 3 + 3)); // 3 front agents + 3 writers + 3 critics
});

test("the critic sends a weak draft back, the writer rewrites with the feedback, and the second draft passes", async () => {
  let n = 0;
  const { impl, calls } = fakeFetch({ ...outputs, strategist: { angles: [], picks: [picks[0]] }, critic: () => (n++ === 0 ? reviseReview : passReview) });
  const events = [];
  const run = await runCrew({ business: { id: "x" }, onEvent: (e) => events.push(e), fetchImpl: impl });
  const sent = kinds(events, "sent_back");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].feedback, reviseReview.feedback);
  const writers = calls.filter((c) => c.name === "writer");
  assert.equal(writers.length, 2);
  assert.equal(writers[1].body.feedback, reviseReview.feedback);
  assert.equal(writers[1].body.previous.hook, "hook A1");
  const item = run.posts[0];
  assert.equal(item.post.hook, "hook A1 v2");
  assert.equal(item.status, "passed");
  assert.equal(item.rewrites, 1);
  assert.equal(item.history.length, 2);
});

test("after two rewrites the post is kept and flagged for a person", async () => {
  const { impl, calls } = fakeFetch({ ...outputs, strategist: { angles: [], picks: [picks[0]] }, critic: () => reviseReview });
  const run = await runCrew({ business: { id: "x" }, onEvent: () => {}, fetchImpl: impl });
  assert.equal(calls.filter((c) => c.name === "writer").length, 3); // draft + 2 rewrites
  assert.equal(calls.filter((c) => c.name === "critic").length, 3);
  assert.equal(run.posts[0].status, "flagged");
  assert.equal(run.posts[0].rewrites, 2);
});

test("a critic that fails does not lose the post", async () => {
  const { impl } = fakeFetch({ ...outputs, strategist: { angles: [], picks: [picks[0]] } }, { failOn: (name) => name === "critic" });
  const events = [];
  const run = await runCrew({ business: { id: "x" }, onEvent: (e) => events.push(e), fetchImpl: impl });
  assert.equal(run.posts.length, 1);
  assert.equal(run.posts[0].status, "unreviewed");
  assert.equal(run.posts[0].review, null);
  assert.ok(events.some((e) => e.t === "step" && /Could not review/.test(e.text)));
});

test("later writers see the hooks of the posts already written", async () => {
  const { impl, calls } = fakeFetch(outputs);
  await runCrew({ business: { id: "ironleaf" }, onEvent: () => {}, fetchImpl: impl, parallel: 1 });
  const writers = calls.filter((c) => c.name === "writer");
  assert.deepEqual(writers[0].body.hooks, []);
  assert.deepEqual(writers[2].body.hooks, ["hook A1", "hook A2"]);
});

test("one failed post does not stop the others", async () => {
  const { impl } = fakeFetch(outputs, { failOn: (name, body) => name === "writer" && body.pick.angle.angle_id === "A2" });
  const events = [];
  const run = await runCrew({ business: { id: "ironleaf" }, onEvent: (e) => events.push(e), fetchImpl: impl });
  assert.equal(run.posts.length, 2);
  assert.equal(kinds(events, "post_failed").length, 1);
  assert.equal(events.at(-1).failed, 1);
});

test("if every post fails the run fails with a clear message", async () => {
  const { impl } = fakeFetch(outputs, { failOn: (name) => name === "writer" });
  const events = [];
  await assert.rejects(runCrew({ business: { id: "x" }, onEvent: (e) => events.push(e), fetchImpl: impl }), /None of the posts/);
  assert.equal(events.at(-1).t, "run_failed");
});

test("an error from an early agent fails the run and names the agent", async () => {
  const { impl } = fakeFetch(outputs, { failOn: (name) => name === "planner" });
  const events = [];
  await assert.rejects(runCrew({ business: { id: "x" }, onEvent: (e) => events.push(e), fetchImpl: impl }), /Too many requests/);
  assert.deepEqual([events.at(-1).t, events.at(-1).agent], ["run_failed", "planner"]);
});

test("a person's rejection rewrites the post with their reason and the critic reviews it again", async () => {
  const { impl, calls } = fakeFetch(outputs);
  const item = { pick: picks[0], post: { hook: "old hook", body: "old", cta: "", slides: [] }, history: [{ post: { hook: "old hook" }, review: passReview }] };
  const events = [];
  const out = await reviseWithFeedback({ business: { id: "x" }, brief: { audience: {} }, item, feedback: "Too salesy, make it softer.", onEvent: (e) => events.push(e), fetchImpl: impl, task: 2 });
  const w = calls.find((c) => c.name === "writer");
  assert.equal(w.body.feedback, "Too salesy, make it softer.");
  assert.equal(w.body.previous.hook, "old hook");
  assert.equal(out.post.hook, "hook A1 v2");
  assert.equal(out.decision, "pending");
  assert.equal(out.history.length, 2); // the earlier round plus this one
  assert.equal(out.history[1].human, "Too salesy, make it softer.");
  assert.ok(events.every((e) => e.task === 2 || e.t === "handoff"));
});

test("a critic that hits a rate limit is retried once after a pause, and the post is reviewed", async () => {
  let n = 0;
  const { impl } = fakeFetch({ ...outputs, strategist: { angles: [], picks: [picks[0]] } }, { failOn: (name) => name === "critic" && n++ === 0 });
  const slept = [];
  const events = [];
  const run = await runCrew({ business: { id: "x" }, onEvent: (e) => events.push(e), fetchImpl: impl, sleep: async (ms) => slept.push(ms) });
  assert.deepEqual(slept, [20_000]);
  assert.equal(run.posts[0].status, "passed");
  assert.ok(events.some((e) => e.t === "step" && /trying once more/.test(e.text)));
});

test("reviewPost reviews an unreviewed post and fills in its history", async () => {
  const { reviewPost } = await import("../lib/orchestrator.js");
  const { impl, calls } = fakeFetch({ ...outputs, critic: () => reviseReview });
  const item = { pick: picks[0], post: { hook: "h", body: "b", cta: "", slides: [] }, review: null, status: "unreviewed", history: [{ post: { hook: "h" }, review: null }] };
  const out = await reviewPost({ business: { id: "x" }, brief: { audience: {} }, item, fetchImpl: impl, task: 3 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "critic");
  assert.equal(out.status, "flagged");
  assert.equal(out.reviewStale, false);
  assert.equal(out.history.length, 1);
  assert.equal(out.history[0].review.score, 4);
});

test("the Strategist is set up to require the check_angles tool and to be sent back if it skips it", async () => {
  const { AGENTS } = await import("../lib/agents/definitions.js");
  const s = AGENTS.strategist;
  assert.equal(s.minToolCalls, 1);
  assert.match(s.nudgeText, /check_angles/);
  assert.match(s.nudgeStep, /check_angles/);
  assert.ok(s.tools({}).some((t) => t.name === "check_angles"));
});
