// Records one week of the crew as a replay file that the app can play back for free.
//   node scripts/record-replay.mjs <sample id> <replay id> [--base http://localhost:3151] [--linkedin 1] [--instagram 2] [--focus "..."]
// The app must be running (npm run start) with GEMINI_API_KEY set. It records in FREE mode, which spends nothing from the Claude key.
// Recording on Claude spends the key (about 40 cents a week) and is refused unless you add both --claude and --spend.
import { mkdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const [sampleId, replayId] = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
const claude = args.includes("--claude");
if (!sampleId || !replayId || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(replayId)) {
  console.error('Usage: node scripts/record-replay.mjs <sample id> <replay id> [--base url] [--linkedin n] [--instagram n] [--focus "text"]');
  process.exit(1);
}
if (claude && !args.includes("--spend")) {
  console.error("Recording on Claude spends the LiteLLM key. Add --spend as well if you mean it.");
  process.exit(1);
}

// The crew reads its mode from the browser's storage, so give it a small one that says which mode this recording uses.
const mode = claude ? "main" : "free";
globalThis.localStorage = { getItem: (k) => (k === "crew.mode" ? mode : null), setItem() {}, removeItem() {} };

const base = flag("base", "http://localhost:3151").replace(/\/+$/, "");
const { runCrew, makeVisuals } = await import("../lib/orchestrator.js");
const { getSample } = await import("../lib/samples.js");
const { cleanPlan } = await import("../lib/plan.js");
const { defaultWeekStart } = await import("../lib/weeks.js");
const { initialState, reduce } = await import("../lib/run-state.js");
const { createRecorder } = await import("../lib/replay.js");

const business = getSample(sampleId);
if (!business) {
  console.error(`Unknown sample business "${sampleId}".`);
  process.exit(1);
}
const health = await fetch(`${base}/api/health`).then((r) => r.json()).catch(() => null);
if (!health?.ok) {
  console.error(`The app is not answering at ${base}. Start it first (npm run start).`);
  process.exit(1);
}
if (!claude && !health.providers?.gemini?.ready) {
  console.error("Free mode needs GEMINI_API_KEY on the server.");
  process.exit(1);
}

const plan = cleanPlan({ weekStart: defaultWeekStart(), focus: flag("focus", ""), linkedin: Number(flag("linkedin", 1)), instagram: Number(flag("instagram", 2)) }, business);
const weekPlan = { ...plan, avoidTopics: [], avoidHooks: [], source: "fresh" };
const fetchImpl = (path, init) => fetch(base + path, init);

console.log(`Recording "${replayId}" for ${business.name} in ${mode === "free" ? "FREE mode (no Claude spend)" : "CLAUDE mode (spends the key)"}...`);
const rec = createRecorder();
let state = reduce(initialState(), { t: "start", week: { weekStart: weekPlan.weekStart, focus: weekPlan.focus } });
await runCrew({
  business,
  weekPlan,
  fetchImpl,
  onEvent: (ev) => {
    rec.push(ev);
    state = reduce(state, ev);
    if (ev.t === "step" || ev.t === "handoff") process.stdout.write(".");
  },
});
console.log(`\nThe crew finished: status ${state.status}, ${state.posts.filter(Boolean).length} posts.`);
if (state.status !== "done" || !state.posts.filter(Boolean).length) {
  console.error("The run did not finish cleanly, so nothing was saved. Try again.");
  process.exit(1);
}

// What the Designer makes for each post, so "Make visuals" works in the replay without a model.
const designs = {};
for (let i = 0; i < state.posts.length; i++) {
  const item = state.posts[i];
  if (!item) continue;
  const designRec = createRecorder();
  const visuals = await makeVisuals({ business, item, task: i + 1, onEvent: (ev) => designRec.push(ev), fetchImpl });
  designs[String(i)] = { events: designRec.events, visuals };
  process.stdout.write("d");
}

const out = {
  v: 1,
  id: replayId,
  title: flag("title", `A full week for ${business.name}`),
  description: `${business.name}: recorded in ${mode === "free" ? "free mode on Gemini" : "Claude mode"}.`,
  mode,
  recordedAt: new Date().toISOString(),
  business,
  week: { weekStart: weekPlan.weekStart, focus: weekPlan.focus },
  events: rec.events,
  designs,
};
mkdirSync("public/replays", { recursive: true });
const file = `public/replays/${replayId}.json`;
writeFileSync(file, JSON.stringify(out));
console.log(`\nSaved ${file} (${Math.round(JSON.stringify(out).length / 1024)} KB, ${out.events.length} events).`);
console.log(`Spend: usd ${state.usd.toFixed(4)}, tokens ${state.tokens}.`);
