// Runs the whole crew against a running app (npm run dev) and prints the trace. Usage: node scripts/run-crew.mjs [ironleaf|ledgerlight|northwind] [baseUrl]
import { runCrew } from "../lib/orchestrator.js";
import { getSample } from "../lib/samples.js";

const biz = getSample(process.argv[2] || "ironleaf");
const base = process.argv[3] || "http://localhost:3000";
if (!biz) {
  console.error("Unknown sample business.");
  process.exit(1);
}
const t0 = Date.now();
const secs = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s`;
const who = (e) => `${e.agent || ""}${e.task ? "#" + e.task : ""}`;

const run = await runCrew({
  business: biz,
  fetchImpl: (path, init) => fetch(base + path, init),
  onEvent: (e) => {
    if (e.t === "step") console.log(secs(), who(e), "-", e.text);
    else if (e.t === "tool_call") console.log(secs(), who(e), "tool", e.tool, JSON.stringify(e.input).slice(0, 90));
    else if (e.t === "tool_result") console.log(secs(), who(e), "  ->", e.error ? "ERROR " + e.error : JSON.stringify(e.data).slice(0, 90));
    else if (e.t === "handoff") console.log(secs(), "HANDOFF", e.from, "->", e.to, ":", e.what);
    else if (e.t === "fallback") console.log(secs(), "FALLBACK", e.from, "->", e.to, e.reason);
    else if (e.t === "done") console.log(secs(), who(e), "done", e.model, JSON.stringify(e.usage));
    else if (e.t === "post_failed") console.log(secs(), "POST FAILED", e.topic, e.message);
    else if (e.t === "run_done") console.log(secs(), "RUN DONE", JSON.stringify(e));
    else if (e.t === "run_failed") console.log(secs(), "RUN FAILED", e.message);
  },
}).catch((e) => ({ error: e.message }));

if (run.error) process.exit(1);
for (const p of run.posts) {
  console.log(`\n--- ${p.platform} ${p.format} (${p.topic})${p.issues.length ? "  ISSUES: " + p.issues.join("; ") : ""}`);
  console.log(p.post.body);
  if (p.post.slides.length) console.log("slides:", p.post.slides.map((s) => s.title).join(" | "));
}
