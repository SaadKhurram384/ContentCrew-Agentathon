import { test } from "node:test";
import assert from "node:assert/strict";
import { describeAgents, sampleInput, AGENT_ORDER_FULL } from "../lib/agents/describe.js";
import { AGENTS } from "../lib/agents/definitions.js";
import { runAgent } from "../lib/agents/run-agent.js";
import { serveAgent } from "../lib/agents/service.js";
import { LlmError } from "../lib/llm.js";

// A scripted model that remembers the system and user text it was sent. Each reply is a string (the model's answer) or an Error.
function recordingLlm(replies = []) {
  const sent = [];
  const adapter = {
    provider: "fake",
    models: { reasoning: "big-model", fast: "small-model" },
    start: ({ system, user }) => (sent.push({ system, user }), {}),
    async step() {
      const r = replies.shift();
      if (r === undefined || r instanceof Error) throw r || new LlmError("no more replies");
      return { stopReason: "end_turn", toolCalls: [], text: r, usage: { model: "big-model", inputTokens: 10, outputTokens: 5, usd: 0 } };
    },
    addToolResults() {},
  };
  return { llm: { primary: adapter, backup: null }, sent };
}

test("the page describes all six agents, in order, with their tools, limits and models for the current provider", () => {
  const d = describeAgents({ LLM_PROVIDER: "gemini" });
  assert.deepEqual(d.agents.map((a) => a.name), ["planner", "researcher", "strategist", "writer", "critic", "designer"]);
  assert.equal(d.providerName, "Google Gemini");
  const by = Object.fromEntries(d.agents.map((a) => [a.name, a]));
  assert.deepEqual(by.researcher.tools.map((t) => t.name), ["web_search", "read_page"]);
  assert.deepEqual(by.strategist.tools.map((t) => t.name), ["check_angles"]);
  assert.deepEqual(by.writer.tools.map((t) => t.name), ["check_post"]);
  assert.deepEqual(by.critic.tools, []);
  assert.deepEqual(by.designer.tools, []);
  assert.equal(by.researcher.limits.minToolCalls, 2);
  assert.equal(by.critic.limits.maxToolCalls, 0);
  assert.equal(by.critic.model, "gemini-3.5-flash-lite");
  for (const a of d.agents) {
    assert.ok(a.systemPrompt.length > 300, `${a.name} prompt`);
    assert.ok(a.exampleInput.length > 100, `${a.name} example input`);
    assert.ok(a.role && a.receivesFrom && a.handsTo && a.output, `${a.name} descriptions`);
  }
  assert.deepEqual(AGENT_ORDER_FULL, d.agents.map((a) => a.name));
});

test("an unknown provider does not break the page", () => {
  const d = describeAgents({ LLM_PROVIDER: "nope" });
  assert.equal(d.agents.length, 6);
  assert.equal(d.agents[0].model, null);
});

test("the prompt the page shows is exactly the prompt the agent sends to the model", async () => {
  const shown = Object.fromEntries(describeAgents({}).agents.map((a) => [a.name, a]));
  for (const name of AGENT_ORDER_FULL) {
    const { llm, sent } = recordingLlm([new LlmError("stop after the first call")]);
    await assert.rejects(runAgent(AGENTS[name], sampleInput(), { llm }));
    assert.equal(sent[0].system, shown[name].systemPrompt, `${name}: system prompt`);
    assert.equal(sent[0].user, shown[name].exampleInput, `${name}: message`);
  }
});

test("a finished call reports how it ran: time, tool calls, and whether it was sent back", async () => {
  const plan = JSON.stringify({ goals: ["g"], questions: ["q1", "q2", "q3"], favour_pillars: [] });
  const ok = recordingLlm([plan]);
  const events = [];
  await serveAgent("planner", { business: { id: "ironleaf" } }, (e) => events.push(e), {}, ok.llm);
  const done = events.find((e) => e.t === "done");
  assert.equal(typeof done.ms, "number");
  assert.equal(done.toolCalls, 0);
  assert.equal(done.repaired, false);
  assert.equal(done.nudged, false);
  assert.equal(done.fellBackFrom, null);
  assert.equal(done.model, "big-model");

  const fixed = recordingLlm(["not json at all", plan]);
  const ev2 = [];
  await serveAgent("planner", { business: { id: "ironleaf" } }, (e) => ev2.push(e), {}, fixed.llm);
  const done2 = ev2.find((e) => e.t === "done");
  assert.equal(done2.repaired, true);
  assert.equal(fixed.sent.length, 2);
});
