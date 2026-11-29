// Runs the crew from the browser: Planner -> Researcher -> Strategist -> then, for every picked idea,
// Writer -> Brand Critic (-> Writer again when the Critic sends it back, at most MAX_REWRITES times).
// One agent per request, so every call stays short. Each agent's events are passed on as they arrive, plus
// agent_state, handoff, sent_back, post and run_done events that the page uses to draw the pipeline.
import { getMode } from "./mode.js";
import { withoutLogo } from "./logo.js";
import { BANK_TARGET, MAX_BATCHES, addIdeas, bankStats, emptyBank, needsTopUp, pickWeek, prepareIdeas, withResearch } from "./idea-bank.js";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const STAGES = ["planner", "researcher", "strategist", "writer", "critic"];
export const MAX_REWRITES = 2;
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const looksTemporary = (msg) => /too many|rate|busy|try again|unavailable|reach|timed out/i.test(String(msg));

async function callAgent(fetchImpl, name, input, onEvent, signal, mode = getMode()) {
  // The brand logo is only ever drawn in the browser: an agent never receives it (it would add size and cost for nothing).
  const sent = input?.business?.logo ? { ...input, business: withoutLogo(input.business) } : input;
  const res = await fetchImpl(`/api/agents/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(mode === "free" ? { ...sent, mode } : sent),
    signal,
  });
  if (!res.ok || !res.body) {
    let msg = `The ${name} agent could not start (HTTP ${res.status}).`;
    try {
      msg = (await res.json()).error || msg;
    } catch {
      /* keep the default */
    }
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done = null;
  const handle = (line) => {
    if (!line.trim()) return;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.t === "ping") return; // a keep-alive from the server
    if (ev.t === "error") {
      const err = new Error(ev.message);
      err.agent = ev.agent;
      throw err;
    }
    // The inspector shows what each agent was given, so the finished call carries the input it was sent.
    onEvent(ev.t === "done" ? { ...ev, input } : ev);
    if (ev.t === "done") done = ev;
  };
  for (;;) {
    const { value, done: finished } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: !finished });
    let i;
    while ((i = buffer.indexOf("\n")) >= 0) {
      handle(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
    }
    if (finished) break;
  }
  handle(buffer);
  if (!done) throw new Error(`The ${name} agent stopped before it finished.`);
  return done;
}

// Draft (or rewrite) one post, have the Critic review it, and keep going until it passes or the rewrites run out.
// `first` is an already written draft to start from (used when a person rejects a post); otherwise the Writer drafts it.
async function writeAndReview({ call, business, brief, pick, hooks, onEvent, task, history = [], feedback, previous, maxRewrites = MAX_REWRITES, sleep = defaultSleep }) {
  const tag = (ev) => onEvent({ ...ev, task });
  let item = await call("writer", { business, brief, pick, hooks, ...(feedback ? { feedback, previous } : {}) }, tag);
  item = { ...item, pick };
  const rounds = [...history];
  let rewrites = 0;
  for (;;) {
    onEvent({ t: "handoff", from: "writer", to: "critic", what: item.topic, task, ts: Date.now() });
    let review = null;
    let failure = null;
    for (let attempt = 0; attempt < 2 && !review; attempt++) {
      try {
        review = await call("critic", { business, brief, pick, post: item.post }, tag);
      } catch (e) {
        failure = e;
        if (attempt === 0 && looksTemporary(e.message)) {
          onEvent({ t: "step", agent: "critic", task, text: "The review hit a limit; waiting a moment and trying once more." });
          await sleep(20_000);
        } else break;
      }
    }
    // A failed review must not lose the post: it is kept, marked as not reviewed, and can be reviewed again by hand.
    if (!review) onEvent({ t: "step", agent: "critic", task, text: `Could not review this post (${failure?.message}); keeping the draft.` });
    rounds.push({ post: item.post, review, ...(rounds.length === history.length && feedback ? { human: feedback } : {}) });
    if (!review || review.verdict === "pass" || rewrites >= maxRewrites) {
      return { ...item, review, rewrites: rounds.length - 1, history: rounds, status: !review ? "unreviewed" : review.verdict === "pass" ? "passed" : "flagged", decision: "pending" };
    }
    rewrites += 1;
    onEvent({ t: "sent_back", from: "critic", to: "writer", task, score: review.score, feedback: review.feedback, round: rewrites, ts: Date.now() });
    item = { ...(await call("writer", { business, brief, pick, hooks, previous: item.post, feedback: review.feedback }, tag)), pick };
  }
}

// weekPlan (optional): what the person chose on the plan screen: { weekStart, focus, linkedin, instagram }, plus what earlier
// weeks covered: { avoidTopics, avoidHooks }. Without it the crew uses the business's own settings and avoids nothing.
// bank (optional): the business's idea bank { plan, brief, angles }. With it the week skips the Planner, the Researcher and the
// Strategist and picks its ideas from the bank's unused ones; the Strategist runs only to top the bank up (for a focus, or
// when the bank is nearly empty). The caller saves the top-up ideas (event bank_topup) and marks ideas used (event post).
export async function runCrew({ business, weekPlan = null, bank = null, onEvent, fetchImpl = fetch, signal, parallel = 2, sleep = defaultSleep }) {
  const request = weekPlan ? { weekStart: weekPlan.weekStart, focus: weekPlan.focus, linkedin: weekPlan.linkedin, instagram: weekPlan.instagram } : null;
  const withRequest = request ? { request } : {};
  const avoidTopics = weekPlan?.avoidTopics || [];
  const avoidHooks = weekPlan?.avoidHooks || [];
  const runMode = getMode(); // one run uses one mode, even if the switch is flipped while it works
  const state = (agent, s) => onEvent({ t: "agent_state", agent, state: s });
  const handoff = (from, to, what) => onEvent({ t: "handoff", from, to, what, ts: Date.now() });
  let usd = 0;
  const call = async (name, input, forward = onEvent) => {
    const done = await callAgent(fetchImpl, name, input, (ev) => { forward(ev); if (ev.t === "done") usd += ev.usage?.usd || 0; }, signal, runMode);
    return done.output;
  };

  const run = { plan: null, brief: null, ideas: null, posts: [], failed: [] };
  try {
    if (bank) {
      run.plan = bank.plan;
      run.brief = bank.brief;
      const before = bankStats(bank);
      onEvent({ t: "bank_loaded", plan: bank.plan, brief: bank.brief, researchedAt: bank.researchedAt, unused: before.unused, total: before.total });
      let working = { ...bank, angles: bank.angles.map((a) => ({ ...a })) };
      const linkedin = request?.linkedin ?? business.posts_per_week_linkedin ?? 2;
      const instagram = request?.instagram ?? business.posts_per_week_instagram ?? 2;
      let freshIds = [];
      if (needsTopUp(working, linkedin + instagram, request?.focus)) {
        state("strategist", "working");
        onEvent({ t: "step", agent: "strategist", text: request?.focus ? "Adding ideas for this week's focus to the idea bank" : "The idea bank is running low, so adding more ideas to it" });
        const made = await call("strategist", { business, plan: bank.plan, brief: bank.brief, ...withRequest, avoid: working.angles.map((a) => a.topic).slice(-80) });
        const fresh = prepareIdeas(working, made.angles, { source: "focus" });
        working = { ...working, angles: [...working.angles, ...fresh] };
        freshIds = fresh.map((a) => a.angle_id);
        onEvent({ t: "bank_topup", angles: fresh });
        state("strategist", "done");
      }
      const sel = pickWeek(working, { linkedin, instagram, focus: request?.focus, freshIds, business });
      if (!sel.picks.length) throw new Error("The idea bank has no unused ideas that fit this week. Add more ideas to it, then try again.");
      run.ideas = { angles: working.angles, picks: sel.picks, warnings: sel.warnings || [] };
      onEvent({ t: "ideas_ready", ideas: run.ideas });
      handoff("strategist", "writer", `${plural(sel.picks.length, "idea")} picked from your idea bank`);
    } else {
      state("planner", "working");
      run.plan = await call("planner", { business, ...withRequest });
      state("planner", "done");
      handoff("planner", "researcher", plural(run.plan.questions.length, "research question"));

      state("researcher", "working");
      run.brief = await call("researcher", { business, plan: run.plan, ...withRequest });
      state("researcher", "done");
      handoff("researcher", "strategist", `Research brief: ${plural(run.brief.competitors.length, "competitor")}, ${plural(run.brief.sources.length, "source")}`);

      state("strategist", "working");
      run.ideas = await call("strategist", { business, plan: run.plan, brief: run.brief, ...withRequest, ...(avoidTopics.length ? { avoid: avoidTopics } : {}) });
      state("strategist", "done");
      handoff("strategist", "writer", `${plural(run.ideas.picks.length, "idea")} picked for the week`);
    }

    state("writer", "working");
    state("critic", "working");
    const hooks = [];
    let next = 0;
    const worker = async () => {
      while (next < run.ideas.picks.length) {
        const index = next++;
        const pick = run.ideas.picks[index];
        try {
          const item = await writeAndReview({ call, business, brief: run.brief, pick, hooks: [...hooks, ...avoidHooks], onEvent, task: index + 1, sleep });
          hooks.push(item.post.hook);
          run.posts[index] = item;
          onEvent({ t: "post", index, post: item });
        } catch (e) {
          if (signal?.aborted) throw e;
          run.failed.push({ index, message: e.message });
          onEvent({ t: "post_failed", index, message: e.message, topic: pick.angle.topic });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(parallel, run.ideas.picks.length) }, worker));
    run.posts = run.posts.filter(Boolean);
    if (!run.posts.length) throw new Error("None of the posts could be written. Try again in a minute.");
    state("writer", "done");
    state("critic", "done");
    onEvent({ t: "run_done", posts: run.posts.length, failed: run.failed.length, usd });
    return run;
  } catch (e) {
    if (e.name === "AbortError" || signal?.aborted) {
      onEvent({ t: "run_stopped" });
      return run;
    }
    onEvent({ t: "run_failed", message: e.message, agent: e.agent });
    throw e;
  }
}

// A person rejected a post: the Writer rewrites it with their reason, the Critic reviews the new version
// (and may send it back again). Returns the new item, which keeps the earlier versions in its history.
export async function reviseWithFeedback({ business, brief, item, feedback, onEvent = () => {}, fetchImpl = fetch, signal, task }) {
  const call = async (name, input, forward = onEvent) => (await callAgent(fetchImpl, name, input, forward, signal)).output;
  return writeAndReview({
    call,
    business,
    brief,
    pick: item.pick,
    hooks: [],
    onEvent,
    task,
    history: item.history || [],
    feedback,
    previous: item.post,
    maxRewrites: 1,
  });
}

// Ask the Critic to review a post again: one that was never reviewed (the Critic hit a limit), or one a person edited.
export async function reviewPost({ business, brief, item, onEvent = () => {}, fetchImpl = fetch, signal, task }) {
  const done = await callAgent(fetchImpl, "critic", { business, brief, pick: item.pick, post: item.post }, (ev) => onEvent({ ...ev, task }), signal);
  const review = done.output;
  const history = (item.history || []).slice();
  if (history.length && !history[history.length - 1].review) history[history.length - 1] = { ...history[history.length - 1], review };
  else history.push({ post: item.post, review });
  return { ...item, review, history, status: review.verdict === "pass" ? "passed" : "flagged", reviewStale: false };
}

// Visuals for one post. The Designer picks the hashtags, writes the alt text and drafts a picture prompt.
// For a single-image post the picture is NOT made here: the person reads the prompt, can edit it, and then asks for the
// picture (generatePicture). Carousel slides are drawn in the browser from the post's own slide text, so they need no call.
export async function makeVisuals({ business, item, onEvent = () => {}, fetchImpl = fetch, signal, task }) {
  const tag = (ev) => onEvent({ ...ev, task });
  const done = await callAgent(fetchImpl, "designer", { business, pick: item.pick, post: item.post }, tag, signal);
  return {
    ...done.output,
    hero: null,
    heroSource: item.format === "text_image" ? "none" : "pattern", // "none": no picture asked for yet
    heroError: null,
    createdAt: Date.now(),
  };
}

// Makes the picture from a prompt the person has read (and maybe edited), with a call to /api/image. A failing service does not
// throw: the post keeps a branded card (heroSource "pattern") and the reason, so it can be tried again with the same or a new prompt.
export async function generatePicture({ prompt, onEvent = () => {}, fetchImpl = fetch, signal, task }) {
  onEvent({ t: "step", agent: "designer", task, text: "Creating the picture (this can take up to a minute)." });
  try {
    const res = await fetchImpl("/api/image", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt }), signal });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    onEvent({ t: "step", agent: "designer", task, text: `Picture ready (${out.provider}).` });
    return { hero: `data:${out.mime};base64,${out.data}`, heroSource: out.provider, heroError: null, pictureAt: Date.now() };
  } catch (e) {
    if (signal?.aborted) throw e;
    onEvent({ t: "step", agent: "designer", task, text: `No picture this time (${e.message}). Using a branded card instead.` });
    return { hero: null, heroSource: "pattern", heroError: e.message, pictureAt: Date.now() };
  }
}

// Builds a business's idea bank: the research once (Planner, then Researcher), then the Strategist in batches until the bank holds
// about `size` ideas. Each batch is told the topics already in the bank so it makes new ones. `onBank(bank)` is called after every
// step so the caller can save it: a failure part-way keeps everything made so far.
//   existing: the bank so far (to add to it). refreshResearch: do the research again and keep the ideas.
export async function buildIdeaBank({ business, existing = null, size = BANK_TARGET, refreshResearch = false, onEvent, onBank = () => {}, fetchImpl = fetch, signal }) {
  const runMode = getMode();
  const state = (agent, s) => onEvent({ t: "agent_state", agent, state: s });
  let usd = 0;
  const call = async (name, input) => {
    const done = await callAgent(fetchImpl, name, input, (ev) => { onEvent(ev); if (ev.t === "done") usd += ev.usage?.usd || 0; }, signal, runMode);
    return done.output;
  };
  let bank = existing ? { ...existing, angles: existing.angles.map((a) => ({ ...a })) } : emptyBank(business.id);
  const startedWith = bank.angles.length;
  try {
    if (!bank.plan || !bank.brief || refreshResearch) {
      state("planner", "working");
      const plan = await call("planner", { business });
      state("planner", "done");
      onEvent({ t: "handoff", from: "planner", to: "researcher", what: plural(plan.questions.length, "research question"), ts: Date.now() });
      state("researcher", "working");
      const brief = await call("researcher", { business, plan });
      state("researcher", "done");
      onEvent({ t: "handoff", from: "researcher", to: "strategist", what: `Research brief: ${plural(brief.competitors.length, "competitor")}, ${plural(brief.sources.length, "source")}`, ts: Date.now() });
      bank = withResearch(bank, { plan, brief });
      onBank(bank);
    } else {
      state("planner", "done");
      state("researcher", "done");
      onEvent({ t: "step", text: "Using the research already in the idea bank." });
    }

    let batches = 0;
    let empty = 0;
    while (bankStats(bank).total < size && batches < MAX_BATCHES && empty < 2) {
      batches += 1;
      state("strategist", "working");
      onEvent({ t: "step", agent: "strategist", text: `Making ideas, batch ${batches}: ${plural(bank.angles.length, "idea")} in the bank so far, aiming for about ${size}.` });
      const made = await call("strategist", { business, plan: bank.plan, brief: bank.brief, avoid: bank.angles.map((a) => a.topic).slice(-80) });
      const next = addIdeas(bank, made.angles, { source: "research" });
      bank = next.bank;
      onBank(bank);
      empty = next.added.length ? 0 : empty + 1;
      onEvent({ t: "step", agent: "strategist", text: `Batch ${batches} added ${plural(next.added.length, "new idea")}.` });
    }
    state("strategist", "done");
    onEvent({ t: "bank_done", total: bankStats(bank).total, added: bankStats(bank).total - startedWith, usd });
    return bank;
  } catch (e) {
    if (e.name === "AbortError" || signal?.aborted) {
      onEvent({ t: "run_stopped" });
      return bank;
    }
    onEvent({ t: "run_failed", message: bank.angles.length > startedWith ? `${e.message} The ${plural(bank.angles.length - startedWith, "idea")} made so far ${bank.angles.length - startedWith === 1 ? "is" : "are"} saved.` : e.message, agent: e.agent });
    throw e;
  }
}
