import { test } from "node:test";
import assert from "node:assert/strict";

// The image route counts pictures per hour; a small cap lets the test reach it without making any real picture.
process.env.IMAGE_HOURLY_CAP = "2";
process.env.IMAGE_PROVIDERS = "gemini"; // with no Gemini key this fails at once, so no network is touched
delete process.env.GEMINI_API_KEY;
delete process.env.LITELLM_API_KEY;
delete process.env.LLM_PROVIDER;

const agentsRoute = await import("../app/api/agents/[name]/route.js");
const checkRoute = await import("../app/api/check/route.js");
const imageRoute = await import("../app/api/image/route.js");

const post = (url, body, headers = {}) => new Request(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const callAgent = (name, body, headers) => agentsRoute.POST(post(`/api/agents/${name}`, body, headers), { params: Promise.resolve({ name }) });
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

test("agents route: an unknown agent is a 404, missing input a 400, bad JSON a 400, a huge request a 413", async () => {
  let r = await callAgent("nope", {});
  assert.equal(r.status, 404);
  assert.match((await r.json()).error, /no agent called "nope"/);
  r = await callAgent("writer", { business: { id: "ironleaf" } });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Missing input for the writer agent/);
  r = await callAgent("planner", "not json");
  assert.equal(r.status, 400);
  r = await callAgent("planner", "x".repeat(200_001));
  assert.equal(r.status, 413);
  r = await callAgent("planner", {}, { "content-length": "999999" });
  assert.equal(r.status, 413);
  assert.equal(r.headers.get("content-type").startsWith("application/json"), true);
});

test("agents route: a valid request streams events, and a missing model key ends with a clear error event", async () => {
  const r = await callAgent("planner", { business: { id: "ironleaf" } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /ndjson/);
  assert.equal(r.headers.get("cache-control").includes("no-store"), true);
  const events = (await r.text()).trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(events.at(-1).t, "error");
  assert.match(events.at(-1).message, /needs/); // for example "Claude via SSI LiteLLM needs LITELLM_API_KEY and LITELLM_BASE_URL."
  assert.equal(typeof events.at(-1).ts, "number");
});

test("agents route: the function may run for up to three minutes", () => {
  assert.equal(agentsRoute.maxDuration, 180);
});

test("check route: reports problems with a draft, and refuses bad input", async () => {
  const good = await checkRoute.POST(post("/api/check", { business: { id: "ironleaf" }, platform: "linkedin", format: "text", post: { body: `Stale beans hurt.\n\n${words(40)}.\n\n${words(40)}.`, cta: "Try it" } }));
  assert.equal(good.status, 200);
  assert.deepEqual((await good.json()).issues, []);
  const short = await (await checkRoute.POST(post("/api/check", { business: { id: "ironleaf" }, platform: "linkedin", format: "text", post: { body: "Too short." } }))).json();
  assert.match(short.issues[0], /needs 80-150/);
  assert.equal((await checkRoute.POST(post("/api/check", { business: { id: "ironleaf" }, platform: "tiktok", format: "text" }))).status, 400);
  assert.equal((await checkRoute.POST(post("/api/check", "nope"))).status, 400);
  assert.equal((await checkRoute.POST(post("/api/check", "a".repeat(100_001)))).status, 413);
});

test("image route: refuses bad prompts, reports a failing service as 502, and stops at the hourly cap", async () => {
  assert.equal((await imageRoute.POST(post("/api/image", "nope"))).status, 400);
  assert.equal((await imageRoute.POST(post("/api/image", { prompt: "hi" }))).status, 400);
  assert.equal((await imageRoute.POST(post("/api/image", { prompt: 42 }))).status, 400);
  assert.equal((await imageRoute.POST(post("/api/image", "a".repeat(4001)))).status, 413);
  const ok = { prompt: "A bicycle leaning on a brick wall at dawn" };
  const failed = await imageRoute.POST(post("/api/image", ok));
  assert.equal(failed.status, 502);
  assert.match((await failed.json()).error, /Could not create a picture \(gemini: no GEMINI_API_KEY\)/);
  assert.equal((await imageRoute.POST(post("/api/image", ok))).status, 502); // second allowed request (cap is 2)
  const capped = await imageRoute.POST(post("/api/image", ok));
  assert.equal(capped.status, 429);
  assert.match((await capped.json()).error, /limit reached/);
});
