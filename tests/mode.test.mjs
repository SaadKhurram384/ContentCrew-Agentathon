import { test } from "node:test";
import assert from "node:assert/strict";
import { createCrewLlm } from "../lib/llm.js";
import { prepareInput, serveAgent } from "../lib/agents/service.js";
import { getMode, setMode, MODE_KEY } from "../lib/mode.js";
import { runCrew } from "../lib/orchestrator.js";

const base = { LLM_PROVIDER: "litellm", LITELLM_API_KEY: "k", LITELLM_BASE_URL: "https://gateway.example/litellm/v1", LLM_FALLBACK: "" };
const withGemini = { ...base, GEMINI_API_KEY: "g" };

test("main mode uses the server's provider; free mode uses Gemini with no backup, whatever the server's provider is", () => {
  const main = createCrewLlm(withGemini);
  assert.equal(main.primary.provider, "litellm");
  const free = createCrewLlm(withGemini, "free");
  assert.equal(free.primary.provider, "gemini");
  assert.equal(free.backup, null);
  assert.equal(createCrewLlm(withGemini, "main").primary.provider, "litellm");
  assert.equal(createCrewLlm({ ...withGemini, LLM_FALLBACK: "gemini" }, "free").backup, null); // never falls back to the paid provider
});

test("free mode explains itself when Gemini is not set up or the server has switched it off", () => {
  assert.throws(() => createCrewLlm(base, "free"), /Free mode: .*GEMINI_API_KEY/);
  assert.throws(() => createCrewLlm({ ...withGemini, ALLOW_FREE_MODE: "false" }, "free"), /Free mode is switched off/);
  assert.equal(createCrewLlm({ ...withGemini, ALLOW_FREE_MODE: "true" }, "free").primary.provider, "gemini");
});

test("the server reads the switch from the request body and keeps it out of the agent's input", async () => {
  assert.equal(prepareInput("planner", { business: { id: "ironleaf" }, mode: "free" }).input.mode, undefined);
  const events = [];
  await serveAgent("planner", { business: { id: "ironleaf" }, mode: "free" }, (e) => events.push(e), base);
  const error = events.find((e) => e.t === "error");
  assert.match(error.message, /Free mode: .*GEMINI_API_KEY/); // it tried the free path, not LiteLLM
  const normal = [];
  await serveAgent("planner", { business: { id: "ironleaf" }, mode: "anything else" }, (e) => normal.push(e), { ...base, LITELLM_API_KEY: "" });
  assert.match(normal.find((e) => e.t === "error").message, /LITELLM_API_KEY/); // an unknown value means the main provider
});

function withStorage(initial, fn) {
  const data = new Map(initial ? [[MODE_KEY, initial]] : []);
  const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } });
  return Promise.resolve(fn(data)).finally(() => (had ? Object.defineProperty(globalThis, "localStorage", had) : delete globalThis.localStorage));
}

test("the switch is remembered in the browser, and anything unknown means main", async () => {
  assert.equal(getMode(), "main"); // no storage at all
  await withStorage(null, () => {
    assert.equal(getMode(), "main");
    setMode("free");
    assert.equal(getMode(), "free");
    setMode("whatever");
    assert.equal(getMode(), "main");
  });
  await withStorage("free", () => assert.equal(getMode(), "free"));
});

function crewFetch(bodies) {
  return async (url, init) => {
    const name = url.split("/").pop();
    bodies.push({ name, body: JSON.parse(init.body) });
    const out = {
      planner: { goals: ["g"], questions: ["q"] },
      researcher: { audience: {}, icp: {}, competitors: [{}], sources: [{}], what_gets_shared: {} },
      strategist: { angles: [], picks: [{ platform: "linkedin", angle: { angle_id: "A1", topic: "t1", format: "text" } }] },
      writer: { platform: "linkedin", format: "text", topic: "t1", post: { hook: "h", body: "b", cta: "", slides: [] }, issues: [] },
      critic: { score: 9, verdict: "pass", issues: [], feedback: "" },
    }[name];
    const enc = new TextEncoder().encode(JSON.stringify({ t: "done", agent: name, output: out, usage: { inputTokens: 1, outputTokens: 1, usd: 0 } }) + "\n");
    let sent = false;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: enc, done: false })) }) } };
  };
}

test("every agent call of a run carries the free-mode switch, and a run keeps the mode it started with", async () => {
  const bodies = [];
  await withStorage("free", async (data) => {
    const fetchImpl = crewFetch(bodies);
    await runCrew({
      business: { id: "x" },
      onEvent: (e) => {
        if (e.t === "agent_state" && e.agent === "researcher") data.set(MODE_KEY, "main"); // flipped mid-run
      },
      fetchImpl,
    });
  });
  assert.ok(bodies.length >= 5);
  assert.ok(bodies.every((b) => b.body.mode === "free"), "all calls of the run used free mode");
  const plain = [];
  await withStorage("main", () => runCrew({ business: { id: "x" }, onEvent: () => {}, fetchImpl: crewFetch(plain) }));
  assert.ok(plain.every((b) => !("mode" in b.body)), "main mode sends nothing extra");
});
