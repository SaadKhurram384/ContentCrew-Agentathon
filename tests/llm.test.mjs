import { test } from "node:test";
import assert from "node:assert/strict";
import { runToolLoop, runWithFallback, costUsd, createLlm, createCrewLlm, providerConfig, freeOnly, LlmError } from "../lib/llm.js";

// A scripted stand-in for the gateway: returns the queued replies in order.
function fakeAdapter(replies) {
  const seen = [];
  return {
    seen,
    start: ({ system, user }) => ({ system, messages: [{ role: "user", content: user }] }),
    async step(state, opts) {
      seen.push({ tools: opts.tools.map((t) => t.name), model: opts.model });
      const r = replies.shift();
      return { stopReason: "end_turn", toolCalls: [], text: "", ...r, usage: { model: opts.model, inputTokens: 10, outputTokens: 5, usd: 0.001 } };
    },
    addToolResults(state, results) {
      state.messages.push({ role: "user", content: results });
    },
  };
}

const echo = { name: "echo", description: "Echo", parameters: { type: "object" }, run: (i) => ({ got: i.x }) };

test("tool loop runs tools, sends results back and returns the final text", async () => {
  const llm = fakeAdapter([{ toolCalls: [{ id: "1", name: "echo", input: { x: 7 } }] }, { text: "done" }]);
  const events = [];
  const out = await runToolLoop(llm, { system: "s", user: "u", model: "claude-haiku", tools: [echo], onEvent: (e) => events.push(e) });
  assert.equal(out.text, "done");
  assert.equal(out.toolCalls, 1);
  assert.deepEqual(events.find((e) => e.t === "tool_result").data, { got: 7 });
  assert.equal(out.usage.inputTokens, 20);
});

test("tool loop stops offering tools after the cap", async () => {
  const call = { toolCalls: [{ id: "x", name: "echo", input: {} }] };
  const llm = fakeAdapter([call, call, { text: "final" }]);
  const out = await runToolLoop(llm, { system: "s", user: "u", model: "m", tools: [echo], maxToolCalls: 2 });
  assert.equal(out.text, "final");
  assert.deepEqual(llm.seen.map((s) => s.tools.length), [1, 1, 0]);
});

test("a failing or unknown tool becomes an error result, not a crash", async () => {
  const bad = { ...echo, name: "bad", run: () => { throw new Error("boom"); } };
  const llm = fakeAdapter([{ toolCalls: [{ id: "1", name: "bad", input: {} }, { id: "2", name: "nope", input: {} }] }, { text: "ok" }]);
  const events = [];
  await runToolLoop(llm, { system: "s", user: "u", model: "m", tools: [bad], onEvent: (e) => events.push(e) });
  const errors = events.filter((e) => e.t === "tool_result").map((e) => e.error);
  assert.deepEqual(errors, ["boom", "Unknown tool nope"]);
});

test("a refusal stops the run with a clear error", async () => {
  const llm = fakeAdapter([{ stopReason: "refusal" }]);
  await assert.rejects(runToolLoop(llm, { system: "s", user: "u", model: "m" }), LlmError);
});

test("cost uses Sonnet 5.5 and Haiku 5.5 list prices, and NVIDIA is free", () => {
  assert.equal(costUsd("claude-sonnet-5-5", 1_000_000, 100_000), 3);
  assert.equal(costUsd("claude-haiku", 1_000_000, 1_000_000), 0.6);
  assert.equal(costUsd("nvidia/nemotron-3.5-lightning-30b-a3b", 1_000_000, 1_000_000), 0);
  assert.equal(costUsd("unknown-model", 10, 10), null);
});

test("createLlm refuses to start without a key and picks the provider", () => {
  assert.throws(() => createLlm({}), LlmError);
  assert.throws(() => createLlm({ LLM_PROVIDER: "nvidia" }), /NVIDIA_API_KEY/);
  assert.throws(() => createLlm({ LLM_PROVIDER: "other" }), /Unknown LLM provider/);
  assert.equal(createLlm({ LITELLM_API_KEY: "k", LITELLM_BASE_URL: "https://x/litellm/v1", LLM_API_FORMAT: "openai" }).format, "openai");
  const nv = createLlm({ LLM_PROVIDER: "nvidia", NVIDIA_API_KEY: "n" });
  assert.equal(nv.provider, "nvidia");
  assert.equal(nv.models.reasoning, "nvidia/nemotron-3.5-lightning-30b-a3b");
});

test("NVIDIA turns Nemotron thinking off and skips effort", () => {
  const c = providerConfig("nvidia", { NVIDIA_API_KEY: "n" });
  assert.deepEqual(c.extraBody, { chat_template_kwargs: { enable_thinking: false } });
  assert.equal(c.supportsEffort, false);
});

test("Gemini uses its OpenAI-compatible endpoint and its own models", () => {
  assert.throws(() => createLlm({ LLM_PROVIDER: "gemini" }), /GEMINI_API_KEY/);
  const g = createLlm({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "g" });
  assert.equal(g.provider, "gemini");
  assert.equal(g.format, "openai");
  assert.deepEqual(g.models, { reasoning: "gemini-3.5-flash-lite", fast: "gemini-3.5-flash-lite" });
  assert.equal(providerConfig("gemini", { GEMINI_API_KEY: "g" }).baseURL, "https://generativelanguage.googleapis.com/v1beta/openai");
  assert.equal(costUsd("gemini-3.6-flash", 100, 100), null); // price not set yet: shown as unknown
  const lite = { LITELLM_API_KEY: "k", LITELLM_BASE_URL: "https://x/litellm/v1" };
  assert.equal(createCrewLlm({ ...lite, LLM_FALLBACK: "gemini", GEMINI_API_KEY: "g" }).backup.provider, "gemini");
});

test("FREE_ONLY (on by default) refuses paid Gemini models and allows free ones", () => {
  const g = { LLM_PROVIDER: "gemini", GEMINI_API_KEY: "g" };
  assert.throws(() => createLlm({ ...g, GEMINI_MODEL_REASONING: "gemini-3-pro" }), /not a free-tier Gemini model/);
  assert.equal(createLlm({ ...g, GEMINI_MODEL_REASONING: "gemini-3-pro", FREE_ONLY: "false" }).models.reasoning, "gemini-3-pro");
  assert.equal(createLlm({ LLM_PROVIDER: "nvidia", NVIDIA_API_KEY: "n" }).provider, "nvidia");
  assert.equal(createLlm({ LITELLM_API_KEY: "k", LITELLM_BASE_URL: "https://x/litellm/v1" }).provider, "litellm");
  assert.equal(freeOnly({}), true);
  assert.equal(freeOnly({ FREE_ONLY: "off" }), false);
});

test("a paid backup is dropped under FREE_ONLY instead of breaking the crew", () => {
  const lite = { LITELLM_API_KEY: "k", LITELLM_BASE_URL: "https://x/litellm/v1" };
  const crew = createCrewLlm({ ...lite, LLM_FALLBACK: "gemini", GEMINI_API_KEY: "g", GEMINI_MODEL_REASONING: "gemini-3-pro" });
  assert.equal(crew.primary.provider, "litellm");
  assert.equal(crew.backup, null);
});

test("createCrewLlm adds the backup only when it has a key and differs from the main provider", () => {
  const lite = { LITELLM_API_KEY: "k", LITELLM_BASE_URL: "https://x/litellm/v1" };
  assert.equal(createCrewLlm({ ...lite, LLM_FALLBACK: "nvidia" }).backup, null);
  assert.equal(createCrewLlm({ ...lite, LLM_FALLBACK: "nvidia", NVIDIA_API_KEY: "n" }).backup.provider, "nvidia");
  assert.equal(createCrewLlm({ ...lite, LLM_FALLBACK: "litellm" }).backup, null);
});

test("tier picks each provider's own model", async () => {
  const llm = { ...fakeAdapter([{ text: "a" }]), models: { reasoning: "big", fast: "small" } };
  await runToolLoop(llm, { system: "s", user: "u", tier: "fast" });
  assert.equal(llm.seen[0].model, "small");
});

test("the backup takes over when the main provider fails, and the trace says so", async () => {
  const primary = { provider: "litellm", start: () => ({}), step: async () => { throw new LlmError("no credit", { status: 402, provider: "litellm" }); } };
  const backup = { ...fakeAdapter([{ text: "from backup" }]), provider: "nvidia" };
  const events = [];
  const out = await runWithFallback({ primary, backup }, { system: "s", user: "u", model: "m", onEvent: (e) => events.push(e) });
  assert.equal(out.text, "from backup");
  assert.equal(out.fellBackFrom, "litellm");
  assert.deepEqual(events[0], { t: "fallback", from: "litellm", to: "nvidia", reason: "no credit" });
});

test("a bad request is not retried on the backup", async () => {
  const primary = { provider: "litellm", start: () => ({}), step: async () => { throw new LlmError("bad request", { status: 400 }); } };
  const backup = fakeAdapter([{ text: "x" }]);
  await assert.rejects(runWithFallback({ primary, backup }, { system: "s", user: "u", model: "m" }), /bad request/);
  assert.equal(backup.seen.length, 0);
});

test("a 429 waits as long as the provider asks, then retries the same step", async () => {
  let calls = 0;
  const llm = {
    provider: "gemini",
    models: { reasoning: "m" },
    start: () => ({ messages: [] }),
    step: async () => {
      calls += 1;
      if (calls < 3) throw new LlmError("slow down", { status: 429, retryable: true, retryAfterMs: 12_000, provider: "gemini" });
      return { stopReason: "end_turn", toolCalls: [], text: "ok", usage: { model: "m", inputTokens: 1, outputTokens: 1, usd: 0 } };
    },
    addToolResults() {},
  };
  const waits = [];
  const slept = [];
  const out = await runToolLoop(llm, { system: "s", user: "u", onEvent: (e) => e.t === "wait" && waits.push(e.seconds), sleep: async (ms) => slept.push(ms) });
  assert.equal(out.text, "ok");
  assert.deepEqual(waits, [12, 12]);
  assert.deepEqual(slept, [12_000, 12_000]);
});

test("rate-limit waits give up after three tries and never hide other errors", async () => {
  const always = { provider: "g", models: {}, start: () => ({}), step: async () => { throw new LlmError("busy", { status: 429, retryable: true }); }, addToolResults() {} };
  const slept = [];
  await assert.rejects(runToolLoop(always, { system: "s", user: "u", model: "m", sleep: async (ms) => slept.push(ms) }), /busy/);
  assert.equal(slept.length, 3);
  const bad = { provider: "g", models: {}, start: () => ({}), step: async () => { throw new LlmError("nope", { status: 400 }); }, addToolResults() {} };
  const slept2 = [];
  await assert.rejects(runToolLoop(bad, { system: "s", user: "u", model: "m", sleep: async (ms) => slept2.push(ms) }), /nope/);
  assert.equal(slept2.length, 0);
});

test("retryHint reads Retry-After and Gemini's retry delay text", async () => {
  const { retryHint } = await import("../lib/llm.js");
  assert.equal(retryHint({ headers: new Headers({ "retry-after": "7" }) }), 7000);
  assert.equal(retryHint({ message: 'quota exceeded. Please retry in 18.5s.' }), 18500);
  assert.equal(retryHint({ message: '{"retryDelay":"23s"}' }), 23000);
  assert.equal(retryHint({ message: "something else" }), undefined);
});

test("researcher sources are only pages the tools really returned", async () => {
  const { AGENTS } = await import("../lib/agents/definitions.js");
  const def = AGENTS.researcher;
  const input = { business: {}, plan: { questions: ["q"], goals: ["g"] } };
  const tools = def.tools(input);
  const search = tools.find((t) => t.name === "web_search");
  // swap the network call for a stub by calling the wrapped run through a fake result
  const stub = { ...search, run: search.run };
  assert.equal(typeof stub.run, "function");
  input._seen.set("https://real.example/a", { title: "Real A", url: "https://real.example/a", source: "tavily" });
  input._seen.set("https://real.example/b", { title: "Real B", url: "https://real.example/b", source: "wikipedia" });
  input._seen.set("https://loose.example/c", { title: "Loose match", url: "https://loose.example/c", source: "wikipedia" });
  const brief = { audience: {}, icp: {}, competitors: [], what_gets_shared: {}, sources: [{ title: "Made up", url: "https://fake.example/x" }, { title: "Real B", url: "https://real.example/b" }] };
  const out = def.finalize(brief, input);
  // the cited, really-seen page stays; the uncited Tavily page is added; the uncited Wikipedia match and the made-up URL are dropped
  assert.deepEqual(out.sources.map((s) => s.url), ["https://real.example/b", "https://real.example/a"]);
});

// ---------- a model answer that stalls ----------
// A fetch that sends the headers and the first bytes of the body, then goes quiet, as a real network connection can.
// It honours the abort signal the way a real fetch does: aborting makes the body stream fail.
function stallingFetch() {
  const calls = { n: 0 };
  const f = async (url, init = {}) => {
    calls.n += 1;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"choices":[{"mess'));
        init.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
      },
    });
    return new Response(stream, { status: 200, headers: { "content-type": "application/json" } });
  };
  return { f, calls };
}

test("a model answer that stalls after the first bytes is cut off at the time limit instead of hanging", async () => {
  const { f, calls } = stallingFetch();
  const real = globalThis.fetch;
  globalThis.fetch = f;
  try {
    const llm = createLlm({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "k", LLM_TIMEOUT_MS: "300" });
    const started = Date.now();
    await assert.rejects(llm.step(llm.start({ system: "s", user: "u" }), { model: "gemini-3.6-flash", tools: [], maxTokens: 50 }), (e) => {
      assert.ok(e instanceof LlmError);
      assert.equal(e.timedOut, true);
      assert.equal(e.retryable, true);
      assert.match(e.message, /Google Gemini did not finish answering within 0 seconds/);
      return true;
    });
    assert.ok(Date.now() - started < 5000, "it must give up quickly, not hang");
    assert.ok(calls.n >= 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("a stalled answer is retried, then reported, and the backup provider may take over", async () => {
  const stalled = () => new LlmError("did not answer in time", { retryable: true, timedOut: true, provider: "gemini" });
  let calls = 0;
  const flaky = { provider: "gemini", models: { reasoning: "m" }, start: () => ({}), step: async () => { if (calls++ === 0) throw stalled(); return { stopReason: "end_turn", toolCalls: [], text: "ok", usage: { model: "m", inputTokens: 1, outputTokens: 1, usd: 0 } }; }, addToolResults() {} };
  const events = [];
  const out = await runToolLoop(flaky, { system: "s", user: "u", onEvent: (e) => events.push(e) });
  assert.equal(out.text, "ok");
  assert.deepEqual(events.filter((e) => e.t === "wait").map((e) => [e.seconds, e.reason]), [[0, "stalled answer"]]);

  const dead = { provider: "gemini", models: { reasoning: "m" }, start: () => ({}), step: async () => { throw stalled(); }, addToolResults() {} };
  const backup = fakeAdapter([{ text: "from backup" }]);
  const result = await runWithFallback({ primary: dead, backup: { ...backup, provider: "nvidia" } }, { system: "s", user: "u", model: "m" });
  assert.equal(result.text, "from backup");
  assert.equal(result.fellBackFrom, "gemini");
});

test("a 503 'high demand' is waited out like a rate limit; a 400 is not", async () => {
  let calls = 0;
  const llm = {
    provider: "gemini",
    models: { reasoning: "m" },
    start: () => ({ messages: [] }),
    step: async () => {
      calls += 1;
      if (calls < 3) throw new LlmError("high demand", { status: 503, retryable: true, provider: "gemini" });
      return { stopReason: "end_turn", toolCalls: [], text: "ok", usage: { model: "m", inputTokens: 1, outputTokens: 1, usd: 0 } };
    },
    addToolResults() {},
  };
  const waits = [];
  const out = await runToolLoop(llm, { system: "s", user: "u", onEvent: (e) => e.t === "wait" && waits.push(e.reason), sleep: async () => {} });
  assert.equal(out.text, "ok");
  assert.deepEqual(waits, ["busy period", "busy period"]);
  assert.equal(out.stopReason, "end_turn");
});

test("two stalls in a row are survived; a third gives up", async () => {
  const stalled = () => new LlmError("did not answer in time", { retryable: true, timedOut: true, provider: "gemini" });
  let calls = 0;
  const twice = { provider: "gemini", models: { reasoning: "m" }, start: () => ({}), step: async () => { if (calls++ < 2) throw stalled(); return { stopReason: "end_turn", toolCalls: [], text: "ok", usage: { model: "m", inputTokens: 1, outputTokens: 1, usd: 0 } }; }, addToolResults() {} };
  const out = await runToolLoop(twice, { system: "s", user: "u" });
  assert.equal(out.text, "ok");
  assert.equal(calls, 3);
  let n = 0;
  const never = { provider: "gemini", models: { reasoning: "m" }, start: () => ({}), step: async () => { n += 1; throw stalled(); }, addToolResults() {} };
  await assert.rejects(runToolLoop(never, { system: "s", user: "u" }), /did not answer in time/);
  assert.equal(n, 3);
});

test("prompt caching marks the system prompt and the first user message, and never changes the conversation itself", async () => {
  const { cachedRequestParts } = await import("../lib/llm.js");
  const state = { system: "SYS", messages: [{ role: "user", content: "task" }, { role: "assistant", content: [{ type: "text", text: "a" }] }, { role: "user", content: [{ type: "tool_result" }] }] };
  const p = cachedRequestParts(state);
  assert.deepEqual(p.system, [{ type: "text", text: "SYS", cache_control: { type: "ephemeral" } }]);
  assert.deepEqual(p.messages[0], { role: "user", content: [{ type: "text", text: "task", cache_control: { type: "ephemeral" } }] });
  assert.deepEqual(p.messages.slice(1), state.messages.slice(1)); // later turns are sent as they are
  assert.equal(state.messages[0].content, "task"); // the stored conversation is untouched
  assert.equal(cachedRequestParts({ system: "", messages: [{ role: "user", content: "x" }] }).system, undefined);
});
