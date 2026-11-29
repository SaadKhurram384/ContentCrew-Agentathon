// Simple, honest measures of how each agent did in a run, computed from the run's own data (no extra model call).
// Each measure is { label, value, tone?, detail? }: tone is "good", "warn" or "bad" when the number deserves a flag,
// and detail is a short list or sentence that explains it.
export const formatMs = (ms) => (ms == null ? "n/a" : ms < 1000 ? `${Math.round(ms)} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);

const posts = (state) => (state.posts || []).filter(Boolean);
const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);
const count = (list, key) => list.reduce((m, x) => ((m[x[key]] = (m[x[key]] || 0) + 1), m), {});
const tally = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const eventsOf = (state, agent, type) => (state.events || []).filter((e) => e.agent === agent && e.t === type);
const avg = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);

function planner(state, business) {
  const p = state.plan;
  if (!p) return [];
  const li = p.posts_linkedin ?? 0;
  const ig = p.posts_instagram ?? 0;
  // What was asked for: the numbers chosen on the plan screen (kept in the Planner's recorded input), else the business's own settings.
  const req = (state.calls || []).find((c) => c.agent === "planner")?.input?.request;
  const asked = req ? { li: req.linkedin, ig: req.instagram } : business ? { li: business.posts_per_week_linkedin, ig: business.posts_per_week_instagram } : null;
  const matches = !asked || (li === asked.li && ig === asked.ig);
  return [
    { label: "Goals set", value: String(p.goals?.length ?? 0) },
    { label: "Research questions", value: String(p.questions?.length ?? 0), tone: (p.questions?.length ?? 0) >= 3 ? "good" : "warn" },
    { label: "Posts planned", value: `LinkedIn ${li}, Instagram ${ig}`, tone: matches ? "good" : "warn", detail: matches ? undefined : `You asked for LinkedIn ${asked.li}, Instagram ${asked.ig}.` },
  ];
}

function researcher(state) {
  const b = state.brief;
  if (!b) return [];
  const calls = eventsOf(state, "researcher", "tool_call");
  const searches = calls.filter((e) => e.tool === "web_search").length;
  const pages = calls.filter((e) => e.tool === "read_page").length;
  const results = eventsOf(state, "researcher", "tool_result");
  const failed = results.filter((e) => e.error).length;
  const fellBack = results.filter((e) => e.data?.warning).map((e) => e.data.warning);
  return [
    { label: "Searches made", value: String(searches), tone: searches >= 2 ? "good" : "warn", detail: searches >= 2 ? undefined : "It searched very little, so the research leans on general knowledge." },
    { label: "Pages read", value: String(pages) },
    { label: "Lookups that failed", value: String(failed), tone: failed ? "warn" : "good" },
    ...(fellBack.length ? [{ label: "Search fell back to another source", value: String(fellBack.length), tone: "warn", detail: [...new Set(fellBack)].join("; ") }] : []),
    { label: "Sources listed", value: String(b.sources?.length ?? 0), tone: (b.sources?.length ?? 0) > 0 ? "good" : "warn", detail: (b.sources?.length ?? 0) > 0 ? undefined : "No source pages are cited." },
    { label: "Competitors described", value: String(b.competitors?.length ?? 0) },
  ];
}

function strategist(state) {
  const i = state.ideas;
  if (!i) return [];
  const kept = i.angles?.length ?? 0;
  const dropped = i.dropped || [];
  const warnings = i.warnings || [];
  return [
    { label: "Ideas proposed", value: String(kept + dropped.length) },
    { label: "Passed the checks", value: String(kept), tone: kept >= 8 ? "good" : "warn" },
    { label: "Dropped", value: String(dropped.length), tone: dropped.length ? "warn" : "good", detail: dropped.length ? dropped.map((d) => `${d.topic || "(no topic)"}: ${d.reason}`).join("; ") : undefined },
    { label: "Picked for the week", value: String(i.picks?.length ?? 0) },
    { label: "Pillars", value: tally(count(i.angles || [], "pillar")) },
    { label: "Hook types", value: tally(count(i.angles || [], "hook_type")) },
    { label: "Formats", value: tally(count(i.angles || [], "format")) },
    { label: "Warnings", value: String(warnings.length), tone: warnings.length ? "warn" : "good", detail: warnings.length ? warnings.join("; ") : undefined },
  ];
}

function writer(state) {
  const list = posts(state);
  if (!list.length) return [];
  const remaining = list.filter((p) => p.issues?.length);
  return [
    { label: "Drafts written", value: String(list.length) },
    { label: "Rewrites", value: String(sum(list, (p) => p.rewrites)), detail: "Rounds after the first draft, from the Critic or from you." },
    { label: "Automatic rule fixes", value: String(sum(list, (p) => p.fixes?.length)), detail: "For example hashtags taken out, or an invented figure removed." },
    { label: "Posts with issues left", value: String(remaining.length), tone: remaining.length ? "warn" : "good", detail: remaining.length ? remaining.map((p) => `${p.topic}: ${p.issues.join(", ")}`).join("; ") : undefined },
  ];
}

function critic(state) {
  const list = posts(state);
  const reviewed = list.filter((p) => p.review);
  if (!reviewed.length && !list.length) return [];
  const mean = avg(reviewed.map((p) => Number(p.review.score)));
  const flagged = list.filter((p) => p.status === "flagged");
  const unreviewed = list.filter((p) => p.status === "unreviewed");
  return [
    { label: "Posts reviewed", value: `${reviewed.length} of ${list.length}`, tone: reviewed.length === list.length ? "good" : "warn" },
    { label: "Average score", value: mean == null ? "n/a" : `${mean.toFixed(1)} / 10`, tone: mean == null ? undefined : mean >= 8 ? "good" : mean >= 7 ? undefined : "warn" },
    { label: "Sent back to the Writer", value: String((state.events || []).filter((e) => e.t === "sent_back").length) },
    { label: "Passed first time", value: `${list.filter((p) => p.status === "passed" && !p.rewrites).length} of ${list.length}` },
    { label: "Flagged for you", value: String(flagged.length), tone: flagged.length ? "warn" : "good", detail: flagged.length ? flagged.map((p) => `${p.topic}: ${p.review?.feedback || "still below the bar"}`).join("; ") : undefined },
    { label: "Not reviewed", value: String(unreviewed.length), tone: unreviewed.length ? "warn" : "good" },
  ];
}

function designer(state) {
  const list = posts(state);
  const made = list.filter((p) => p.visuals);
  if (!made.length) return [];
  const pictures = list.filter((p) => p.format === "text_image" && p.visuals);
  const by = pictures.reduce((m, p) => ((m[p.visuals.heroSource] = (m[p.visuals.heroSource] || 0) + 1), m), {});
  const label = { none: "not made yet", pattern: "branded card", pollinations: "AI picture", gemini: "AI picture" };
  return [
    { label: "Posts with visuals", value: `${made.length} of ${list.length}` },
    { label: "Hashtags per post", value: (avg(made.map((p) => p.visuals.hashtags?.length || 0)) ?? 0).toFixed(1) },
    ...(pictures.length ? [{ label: "Picture posts", value: Object.entries(by).map(([k, n]) => `${plural(n, label[k] || k)}`).join(", ") }] : []),
  ];
}

export function agentQuality(state, business) {
  return { planner: planner(state, business), researcher: researcher(state), strategist: strategist(state), writer: writer(state), critic: critic(state), designer: designer(state) };
}

// The whole run in a few numbers.
export function runQuality(state) {
  const list = posts(state);
  const reviewed = list.filter((p) => p.review);
  const mean = avg(reviewed.map((p) => Number(p.review.score)));
  const calls = state.calls || [];
  const flagged = list.filter((p) => p.status === "flagged").length;
  return [
    { label: "Posts written", value: String(list.length) },
    { label: "Average Critic score", value: mean == null ? "n/a" : `${mean.toFixed(1)} / 10`, tone: mean == null ? undefined : mean >= 8 ? "good" : mean >= 7 ? undefined : "warn" },
    { label: "Passed first time", value: `${list.filter((p) => p.status === "passed" && !p.rewrites).length} of ${list.length}` },
    { label: "Sent back by the Critic", value: String((state.events || []).filter((e) => e.t === "sent_back").length) },
    { label: "Flagged for you", value: String(flagged), tone: flagged ? "warn" : "good" },
    { label: "Approved by you", value: `${list.filter((p) => p.decision === "approved").length} of ${list.length}` },
    { label: "Agent calls", value: String(calls.length) },
    { label: "Time in the agents", value: formatMs(sum(calls, (c) => c.ms)) },
    { label: "Tokens", value: (state.tokens || 0).toLocaleString("en-US") },
    { label: "Cost", value: state.usd > 0 ? `$${state.usd.toFixed(4)}` : "free models" },
  ];
}
