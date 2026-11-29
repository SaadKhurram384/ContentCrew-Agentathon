import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// No model or picture service may be reached from these tests.
for (const k of ["LITELLM_API_KEY", "LITELLM_BASE_URL", "GEMINI_API_KEY", "LLM_PROVIDER", "LIVE_RUNS", "LIMIT_MAIN_PER_HOUR", "LIMIT_FREE_PER_HOUR", "LIMIT_IMAGE_PER_HOUR", "BUDGET_RESERVE_USD", "IMAGE_HOURLY_CAP"]) delete process.env[k];
process.env.IMAGE_PROVIDERS = "gemini"; // with no Gemini key this fails at once

const { hit, clientIp, limitsFromEnv, budgetStatus, gate, resetLimits } = await import("../lib/limits.js");
const agentsRoute = await import("../app/api/agents/[name]/route.js");
const imageRoute = await import("../app/api/image/route.js");
const { runCrew } = await import("../lib/orchestrator.js");

beforeEach(() => resetLimits());

const HOUR = 3_600_000;
const req = (headers = {}) => ({ headers: new Headers(headers) });

test("the allowance counts requests inside the last hour, then refuses, then forgives as the hour slides", () => {
  assert.deepEqual([hit("k", 2, 0).ok, hit("k", 2, 10).ok], [true, true]);
  const refused = hit("k", 2, 20);
  assert.equal(refused.ok, false);
  assert.equal(refused.retryAfter, Math.ceil((0 + HOUR - 20) / 1000)); // when the oldest request leaves the window
  assert.equal(hit("other", 2, 20).ok, true); // another key has its own count
  assert.equal(hit("k", 2, HOUR + 5).ok, true); // the first request is more than an hour old
  assert.equal(hit("none", 0, 0).ok, false); // 0 means nothing is allowed
});

test("the visitor's address comes from the host's forwarding header", () => {
  assert.equal(clientIp(req({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })), "203.0.113.7");
  assert.equal(clientIp(req({ "x-real-ip": "198.51.100.2" })), "198.51.100.2");
  assert.equal(clientIp(req()), "local");
});

test("limits have sensible defaults, can be set in the environment, and bad values are ignored", () => {
  assert.deepEqual(limitsFromEnv({}), { mainPerHour: 60, freePerHour: 240, imagePerHour: 15, reserveUsd: 3, liveRuns: true });
  const set = limitsFromEnv({ LIMIT_MAIN_PER_HOUR: "10", LIMIT_FREE_PER_HOUR: "0", LIMIT_IMAGE_PER_HOUR: "x", BUDGET_RESERVE_USD: "5.5", LIVE_RUNS: " OFF " });
  assert.deepEqual(set, { mainPerHour: 10, freePerHour: 0, imagePerHour: 15, reserveUsd: 5.5, liveRuns: false });
  assert.equal(limitsFromEnv({ LIMIT_MAIN_PER_HOUR: "-4" }).mainPerHour, 60);
});

const gateway = (info, calls = { n: 0, urls: [] }) => ({
  calls,
  fetchImpl: async (url, init) => {
    calls.n += 1;
    calls.urls.push([String(url), init.headers.Authorization]);
    if (info instanceof Error) throw info;
    return { ok: info !== null, json: async () => (info === null ? {} : { info }) };
  },
});
const env = { LITELLM_API_KEY: "secret-key", LITELLM_BASE_URL: "https://gateway.example/litellm/v1/" };

test("the budget guard reads what is left of the key from the gateway, and remembers it for 30 seconds", async () => {
  const g = gateway({ spend: 21.5, max_budget: 25 });
  const first = await budgetStatus(env, g.fetchImpl, 1000);
  assert.deepEqual(first, { spend: 21.5, max: 25, remaining: 3.5 });
  assert.deepEqual(g.calls.urls[0], ["https://gateway.example/litellm/key/info", "Bearer secret-key"]); // the /v1 is dropped, the key sent only to the gateway
  await budgetStatus(env, g.fetchImpl, 20_000);
  assert.equal(g.calls.n, 1); // still fresh
  await budgetStatus(env, g.fetchImpl, 40_000);
  assert.equal(g.calls.n, 2); // older than 30 seconds
});

test("when the budget cannot be known, it is not a reason to stop everyone", async () => {
  assert.equal(await budgetStatus({}, gateway({}).fetchImpl, 1), null); // no gateway configured
  resetLimits();
  assert.equal(await budgetStatus(env, gateway(new Error("offline")).fetchImpl, 1), null);
  resetLimits();
  assert.equal(await budgetStatus(env, gateway(null).fetchImpl, 1), null); // not ok
  resetLimits();
  assert.equal(await budgetStatus(env, gateway({ spend: "x" }).fetchImpl, 1), null); // an unexpected shape
});

test("a Claude request is refused when the reserve is reached, while free mode carries on", async () => {
  const low = gateway({ spend: 23, max_budget: 25 }); // 2 left, the reserve is 3
  const claude = await gate({ ip: "1.1.1.1", mode: "main" }, { env, fetchImpl: low.fetchImpl, now: 5 });
  assert.equal(claude.ok, false);
  assert.equal(claude.status, 503);
  assert.match(claude.message, /budget is nearly used up/);
  assert.match(claude.message, /Turn on Free mode/);
  assert.equal((await gate({ ip: "1.1.1.1", mode: "free" }, { env, fetchImpl: low.fetchImpl, now: 5 })).ok, true);
  resetLimits();
  const fine = gateway({ spend: 5, max_budget: 25 });
  assert.equal((await gate({ ip: "1.1.1.1", mode: "main" }, { env, fetchImpl: fine.fetchImpl, now: 5 })).ok, true);
  resetLimits();
  assert.equal((await gate({ ip: "1.1.1.1", mode: "main" }, { env: { ...env, BUDGET_RESERVE_USD: "0" }, fetchImpl: low.fetchImpl, now: 5 })).ok, true); // a reserve of 0 never blocks
});

test("the kill switch turns live Claude runs off but not free mode", async () => {
  const off = { ...env, LIVE_RUNS: "off" };
  const g = gateway({ spend: 1, max_budget: 25 });
  const r = await gate({ ip: "x", mode: "main" }, { env: off, fetchImpl: g.fetchImpl, now: 1 });
  assert.deepEqual([r.ok, r.status], [false, 503]);
  assert.match(r.message, /switched off/);
  assert.equal(g.calls.n, 0, "it does not even ask the gateway");
  assert.equal((await gate({ ip: "x", mode: "free" }, { env: off, fetchImpl: g.fetchImpl, now: 1 })).ok, true);
});

test("each visitor has their own hourly allowance, separately for Claude and for free mode", async () => {
  const e = { LIMIT_MAIN_PER_HOUR: "2", LIMIT_FREE_PER_HOUR: "3" };
  const go = (ip, mode, now = 1) => gate({ ip, mode }, { env: e, fetchImpl: gateway(null).fetchImpl, now });
  assert.equal((await go("a", "main")).ok, true);
  assert.equal((await go("a", "main")).ok, true);
  const third = await go("a", "main");
  assert.deepEqual([third.ok, third.status], [false, 429]);
  assert.match(third.message, /allowance of 2 Claude requests/);
  assert.ok(third.retryAfter > 0);
  assert.equal((await go("b", "main")).ok, true); // another visitor
  assert.equal((await go("a", "free")).ok, true); // the same visitor in free mode
  for (let i = 0; i < 2; i++) await go("a", "free");
  const freeFull = await go("a", "free");
  assert.equal(freeFull.status, 429);
  assert.match(freeFull.message, /free-mode requests/);
  assert.equal((await go("a", "main", HOUR + 10)).ok, true); // an hour later
});

const post = (name, body, headers = {}) => agentsRoute.POST(new Request(`http://localhost/api/agents/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }), { params: Promise.resolve({ name }) });

test("agents route: invalid requests do not use the allowance, and the limit answers 429 with Retry-After", async () => {
  process.env.LIMIT_MAIN_PER_HOUR = "2";
  try {
    const ip = { "x-forwarded-for": "198.51.100.9" };
    for (let i = 0; i < 6; i++) assert.equal((await post("planner", { nothing: true }, ip)).status, 400); // refused before the gate
    assert.equal((await post("planner", { business: { id: "ironleaf" } }, ip)).status, 200); // reaches the (unconfigured) model: an error event, no network
    assert.equal((await post("planner", { business: { id: "ironleaf" } }, ip)).status, 200);
    const refused = await post("planner", { business: { id: "ironleaf" } }, ip);
    assert.equal(refused.status, 429);
    assert.ok(Number(refused.headers.get("retry-after")) > 0);
    assert.match((await refused.json()).error, /allowance of 2 Claude requests/);
    assert.equal((await post("planner", { business: { id: "ironleaf" } }, { "x-forwarded-for": "198.51.100.10" })).status, 200); // someone else is fine
  } finally {
    delete process.env.LIMIT_MAIN_PER_HOUR;
  }
});

test("agents route: the kill switch answers 503 with a plain message", async () => {
  process.env.LIVE_RUNS = "off";
  try {
    const r = await post("planner", { business: { id: "ironleaf" } }, { "x-forwarded-for": "198.51.100.20" });
    assert.equal(r.status, 503);
    assert.match((await r.json()).error, /Live runs with Claude are switched off/);
    // free mode still gets through to the (unconfigured) model
    assert.equal((await post("planner", { business: { id: "ironleaf" }, mode: "free" }, { "x-forwarded-for": "198.51.100.20" })).status, 200);
  } finally {
    delete process.env.LIVE_RUNS;
  }
});

test("image route: one visitor cannot use up the picture allowance", async () => {
  process.env.LIMIT_IMAGE_PER_HOUR = "1";
  try {
    const img = (ip) => imageRoute.POST(new Request("http://localhost/api/image", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ prompt: "A warm coffee bag on a wooden table" }) }));
    assert.equal((await img("203.0.113.50")).status, 502); // the picture service is not configured: it fails, but it counted
    const refused = await img("203.0.113.50");
    assert.equal(refused.status, 429);
    assert.match((await refused.json()).error, /allowance of pictures/);
    assert.equal((await img("203.0.113.51")).status, 502); // another visitor gets as far as the service
  } finally {
    delete process.env.LIMIT_IMAGE_PER_HOUR;
  }
});

test("a keep-alive ping from the server is ignored by the crew and does not disturb a run", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const name = url.split("/").pop();
    calls.push(name);
    const out = { planner: { goals: ["g"], questions: ["q"] }, researcher: { audience: {}, icp: {}, competitors: [{}], sources: [{}], what_gets_shared: {} }, strategist: { angles: [], picks: [{ platform: "linkedin", angle: { angle_id: "A1", topic: "t", format: "text" } }] }, writer: { platform: "linkedin", format: "text", topic: "t", post: { hook: "h", body: "b", cta: "", slides: [] }, issues: [] }, critic: { score: 9, verdict: "pass", issues: [], feedback: "" } }[name];
    const lines = [JSON.stringify({ t: "ping", ts: 1 }), JSON.stringify({ t: "done", agent: name, output: out, usage: { inputTokens: 1, outputTokens: 1, usd: 0 } })];
    const enc = new TextEncoder().encode(lines.join("\n") + "\n");
    let sent = false;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: enc, done: false })) }) } };
  };
  const events = [];
  const run = await runCrew({ business: { id: "x" }, onEvent: (e) => events.push(e), fetchImpl });
  assert.equal(run.posts.length, 1);
  assert.ok(!events.some((e) => e.t === "ping"), "pings never reach the page");
  assert.equal(events.at(-1).t, "run_done");
});
