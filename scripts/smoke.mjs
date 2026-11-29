// Checks a running copy of the app (local or on Vercel) without asking any model anything:
//   npm run smoke -- https://your-app.vercel.app
//   npm run smoke                    (defaults to http://localhost:3000)
// Run it from a machine that is NOT signed in to Vercel, or use a private window as well: it catches the case
// where Vercel's login page stands in front of the app, which would make the submission useless.
const base = (process.argv[2] || "http://localhost:3000").replace(/\/+$/, "");
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

async function get(path, init) {
  const started = Date.now();
  const res = await fetch(base + path, { redirect: "manual", ...init, signal: AbortSignal.timeout(30_000) });
  const body = await res.text();
  return { res, body, ms: Date.now() - started };
}

const KEY_LIKE = /\bsk-[A-Za-z0-9_-]{16,}|\bAIza[0-9A-Za-z_-]{30,}|\bnvapi-[A-Za-z0-9_-]{16,}|\bsk_[a-f0-9]{30,}|Bearer\s+[A-Za-z0-9._-]{20,}/;

try {
  // The public pages open without a login
  for (const [path, mustHave] of [["/", /Content Crew/], ["/app", /Content Crew/], ["/app/agents", /Planner/], ["/app/plan?biz=ironleaf", /Content Crew/]]) {
    const { res, body, ms } = await get(path);
    const loginWall = res.status === 401 || /vercel\.com\/login|Vercel Authentication|Authentication Required/i.test(body) || (res.status >= 300 && res.status < 400 && /vercel\.com/.test(res.headers.get("location") || ""));
    check(`${path} opens without a login (${ms} ms)`, res.status === 200 && !loginWall && mustHave.test(body), `status ${res.status}${loginWall ? ", a Vercel login page is in front of the app: turn off Deployment Protection for production" : ""}`);
  }

  // The recorded replay is served as a static file and can be played
  {
    const { res, body } = await get("/replays/ironleaf-free.json");
    let json = null;
    try {
      json = JSON.parse(body);
    } catch {
      /* reported below */
    }
    check("The replay recording is served and readable", res.status === 200 && json?.v === 1 && Array.isArray(json.events) && json.events.length > 0, `status ${res.status}`);
  }

  // Old addresses still lead somewhere
  {
    const { res } = await get("/plan?biz=ironleaf");
    check("Old /plan address redirects to /app/plan", res.status >= 300 && res.status < 400 && /\/app\/plan\?biz=ironleaf/.test(res.headers.get("location") || ""), `status ${res.status}`);
  }

  // A page that does not exist is a proper 404
  {
    const { res } = await get("/definitely-not-a-page");
    check("Unknown address answers 404", res.status === 404, `status ${res.status}`);
  }

  // Health: ready, shows a live-run status, and leaks nothing
  {
    const { res, body } = await get("/api/health");
    let json = {};
    try {
      json = JSON.parse(body);
    } catch {
      /* reported below */
    }
    check("/api/health answers ok", res.status === 200 && json.ok === true, `status ${res.status}`);
    check("Health reports a live-run status", ["on", "low", "off", "unknown"].includes(json.liveRuns), `liveRuns = ${json.liveRuns}`);
    check("The main provider is ready", json.providers?.[json.provider]?.ready === true, `provider ${json.provider}: ${JSON.stringify(json.providers?.[json.provider])?.slice(0, 120)}`);
    check("Health shows no key-like text", !KEY_LIKE.test(body), "something in /api/health looks like a key");
    console.log(`        provider: ${json.provider}, fallback: ${json.fallback}, freeOnly: ${json.freeOnly}, liveRuns: ${json.liveRuns}, search: ${json.search}`);
  }

  // The agent route refuses bad requests before any model is reached
  {
    const { res, body } = await get("/api/agents/planner", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    check("Agent route refuses an empty request (400, no model call)", res.status === 400, `status ${res.status}`);
    check("Error answers show no key-like text", !KEY_LIKE.test(body));
    const unknown = await get("/api/agents/nobody", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    check("Agent route refuses an unknown agent name", unknown.res.status === 404 || unknown.res.status === 400, `status ${unknown.res.status}`);
  }
  {
    const { res } = await get("/api/agents/planner");
    check("Agent route does not answer GET", res.status === 405 || res.status === 404, `status ${res.status}`);
  }

  // The image route refuses a bad prompt without calling a picture service
  {
    const { res } = await get("/api/image", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: "" }) });
    check("Picture route refuses an empty prompt", res.status === 400, `status ${res.status}`);
  }

  // Security headers worth having (informational)
  {
    const { res } = await get("/");
    console.log(`        x-powered-by: ${res.headers.get("x-powered-by") || "(hidden)"}, cache-control: ${res.headers.get("cache-control") || "-"}`);
  }
} catch (e) {
  check("The app could be reached", false, `${e.cause?.code || e.name}: ${e.message}`);
}

let failed = 0;
console.log(`\nSmoke test of ${base}\n`);
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${!r.ok && r.detail ? `\n      ${r.detail}` : ""}`);
}
console.log(`\n${results.length - failed} of ${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
