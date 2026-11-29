import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { runAgent, extractJson } from "../lib/agents/run-agent.js";

// A scripted model: each reply may ask for tools or give text. Records the user text of every first turn.
function scripted(replies) {
  const asked = [];
  const adapter = {
    provider: "fake",
    models: { reasoning: "m" },
    start: ({ user }) => (asked.push(user), { messages: [] }),
    async step() {
      const r = replies.shift();
      return { stopReason: "end_turn", toolCalls: [], text: "", ...r, usage: { model: "m", inputTokens: 10, outputTokens: 5, usd: 0 } };
    },
    addToolResults() {},
  };
  return { llm: { primary: adapter, backup: null }, asked };
}

const search = { name: "web_search", description: "s", parameters: { type: "object" }, run: async () => ({ results: [] }) };
const def = (extra = {}) => ({
  name: "researcher",
  tier: "reasoning",
  step: () => "working",
  system: () => "sys",
  user: () => "task",
  tools: () => [search],
  schema: z.object({ answer: z.string().min(1) }),
  ...extra,
});

test("extractJson copes with code fences and chatter", () => {
  assert.deepEqual(extractJson('Here you go:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.throws(() => extractJson("no json here"), /no JSON/);
});

test("a valid answer is returned with the usage added up", async () => {
  const { llm } = scripted([{ text: '{"answer":"x"}' }]);
  const out = await runAgent(def(), {}, { llm });
  assert.deepEqual(out.output, { answer: "x" });
  assert.equal(out.usage.inputTokens, 10);
});

test("an answer that fails the schema gets one repair attempt", async () => {
  const { llm, asked } = scripted([{ text: '{"answer":""}' }, { text: '{"answer":"fixed"}' }]);
  const events = [];
  const out = await runAgent(def(), {}, { llm, onEvent: (e) => events.push(e) });
  assert.equal(out.output.answer, "fixed");
  assert.equal(asked.length, 2);
  assert.match(asked[1], /could not be used/);
  assert.ok(events.some((e) => e.t === "step" && /fixing/.test(e.text)));
});

test("two bad answers in a row fail with a clear error", async () => {
  const { llm } = scripted([{ text: "nope" }, { text: "still nope" }]);
  await assert.rejects(runAgent(def(), {}, { llm }), /could not produce a usable answer/);
});

test("an agent that must use its tools is sent back once when it skips them", async () => {
  const call = { toolCalls: [{ id: "1", name: "web_search", input: { query: "q" } }] };
  const { llm, asked } = scripted([{ text: '{"answer":"guess"}' }, call, call, { text: '{"answer":"researched"}' }]);
  const out = await runAgent(def({ minToolCalls: 2 }), {}, { llm });
  assert.equal(out.output.answer, "researched");
  assert.match(asked[1], /without using your tools/);
});

test("an agent that already used its tools is not sent back", async () => {
  const call = { toolCalls: [{ id: "1", name: "web_search", input: {} }] };
  const { llm, asked } = scripted([call, call, { text: '{"answer":"ok"}' }]);
  await runAgent(def({ minToolCalls: 2 }), {}, { llm });
  assert.equal(asked.length, 1);
});

test("the nudge can name a different tool and show its own step text", async () => {
  const check = { toolCalls: [{ id: "1", name: "web_search", input: {} }] };
  const { llm, asked } = scripted([{ text: '{"answer":"unchecked"}' }, check, { text: '{"answer":"checked"}' }]);
  const events = [];
  const out = await runAgent(def({ minToolCalls: 1, nudgeStep: "Run the check first.", nudgeText: "Call check_angles first." }), {}, { llm, onEvent: (e) => events.push(e) });
  assert.equal(out.output.answer, "checked");
  assert.equal(out.nudged, true);
  assert.match(asked[1], /Call check_angles first\./);
  assert.doesNotMatch(asked[1], /web_search/);
  assert.ok(events.some((e) => e.t === "step" && e.text === "Run the check first."));
});

test("an empty reply is reported as empty, with the reason the model stopped", async () => {
  const { llm } = scripted([{ text: "", stopReason: "length" }, { text: "   ", stopReason: "length" }]);
  const events = [];
  await assert.rejects(runAgent(def(), {}, { llm, onEvent: (e) => events.push(e) }), /empty reply \(it stopped because: length\)/);
  assert.ok(events.some((e) => e.t === "step" && /fixing/.test(e.text)));
});

test("the final error says how the bad answer began, so a refusal can be told from a cut-off", async () => {
  const { llm } = scripted([{ text: "I would first analyse the post, then" }, { text: "Let me think about the central message of" }]);
  await assert.rejects(runAgent(def(), {}, { llm }), /usable answer: .*The reply began: "Let me think about the central message of"/);
});

test("a reply that was cut off at the token limit gets twice the room on the second try", async () => {
  const seen = [];
  const replies = [{ text: "Analysis of the post...", stopReason: "max_tokens" }, { text: '{"answer":"ok"}' }];
  const adapter = {
    provider: "fake",
    models: { reasoning: "m" },
    start: () => ({ messages: [] }),
    async step(_state, opts) {
      seen.push(opts.maxTokens);
      return { stopReason: "end_turn", toolCalls: [], text: "", ...replies.shift(), usage: { model: "m", inputTokens: 1, outputTokens: 1, usd: 0 } };
    },
    addToolResults() {},
  };
  const out = await runAgent(def({ maxTokens: 1000 }), {}, { llm: { primary: adapter, backup: null } });
  assert.equal(out.output.answer, "ok");
  assert.deepEqual(seen, [1000, 2000]);
});

test("a reply that was not cut off is retried with the same limit", async () => {
  const seen = [];
  const replies = [{ text: "no json" }, { text: '{"answer":"ok"}' }];
  const adapter = {
    provider: "fake",
    models: { reasoning: "m" },
    start: () => ({ messages: [] }),
    async step(_state, opts) {
      seen.push(opts.maxTokens);
      return { stopReason: "end_turn", toolCalls: [], text: "", ...replies.shift(), usage: { model: "m", inputTokens: 1, outputTokens: 1, usd: 0 } };
    },
    addToolResults() {},
  };
  await runAgent(def({ maxTokens: 1000 }), {}, { llm: { primary: adapter, backup: null } });
  assert.deepEqual(seen, [1000, 1000]);
});
