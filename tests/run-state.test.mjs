import { test } from "node:test";
import assert from "node:assert/strict";
import { initialState, reduce } from "../lib/run-state.js";

const play = (events) => events.reduce(reduce, initialState());

test("a tool call and its result get different row keys even when they share a call id", () => {
  const s = play([
    { t: "tool_call", agent: "researcher", tool: "web_search", id: "call_1", input: { query: "x" } },
    { t: "tool_result", agent: "researcher", tool: "web_search", id: "call_1", data: { results: [] } },
    { t: "step", agent: "researcher", text: "next" },
  ]);
  const ids = s.events.map((e) => e.id);
  assert.equal(new Set(ids).size, 3);
  assert.equal(s.events[0].callId, "call_1");
});

test("agent outputs, cost and posts are collected", () => {
  const s = play([
    { t: "start" },
    { t: "agent_state", agent: "planner", state: "working" },
    { t: "done", agent: "planner", output: { goals: ["g"] }, usage: { inputTokens: 10, outputTokens: 5, usd: 0.01 }, provider: "gemini" },
    { t: "post", index: 1, post: { topic: "b" } },
    { t: "post", index: 0, post: { topic: "a" } },
    { t: "run_done", posts: 2 },
  ]);
  assert.deepEqual(s.plan, { goals: ["g"] });
  assert.equal(s.tokens, 15);
  assert.equal(s.usd, 0.01);
  assert.equal(s.agents.planner, "working");
  assert.deepEqual(s.posts.map((p) => p.topic), ["a", "b"]);
  assert.equal(s.status, "done");
});

test("a failed post is listed and the run can still finish", () => {
  const s = play([{ t: "start" }, { t: "post_failed", index: 2, topic: "t", message: "boom" }, { t: "run_done" }]);
  assert.equal(s.failed.length, 1);
  assert.match(s.events[0].text, /boom/);
  assert.equal(s.status, "done");
});

test("two quick changes to a post's visuals both survive: the picture and the edited prompt", () => {
  const post = { topic: "t", visuals: { image_prompt: "old prompt", hero: null, heroSource: "none", hashtags: ["a1b"] } };
  let s = reduce(initialState(), { t: "post_update", index: 0, post });
  s = reduce(s, { t: "visuals_patch", index: 0, patch: { hero: "data:image/jpeg;base64,QUJD", heroSource: "pollinations", heroError: null } });
  s = reduce(s, { t: "visuals_patch", index: 0, patch: { image_prompt: "my edited prompt" } });
  const v = s.posts[0].visuals;
  assert.equal(v.hero, "data:image/jpeg;base64,QUJD");
  assert.equal(v.heroSource, "pollinations");
  assert.equal(v.image_prompt, "my edited prompt");
  assert.deepEqual(v.hashtags, ["a1b"]);
});

test("a visuals patch for a post with no visuals is ignored", () => {
  const s = reduce(initialState(), { t: "post_update", index: 0, post: { topic: "t" } });
  assert.equal(reduce(s, { t: "visuals_patch", index: 0, patch: { hero: "x" } }), s);
  assert.equal(reduce(s, { t: "visuals_patch", index: 5, patch: { hero: "x" } }), s);
});
