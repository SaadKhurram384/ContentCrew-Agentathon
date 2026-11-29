import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BANKS_KEY, emptyBank, prepareIdeas, addIdeas, withResearch, markUsed, setStatus, removeIdea, bankStats, researchAgeDays,
  focusPriority, prioritize, needsTopUp, pickWeek, recentFromBank, parseBanks, saveBank, getBank, deleteBank,
} from "../lib/idea-bank.js";
import { runCrew, buildIdeaBank } from "../lib/orchestrator.js";
import { reduce, initialState } from "../lib/run-state.js";

const PILLARS = ["Education", "Proof", "Opinion", "Behind-the-Scenes", "Story", "Offer"];
const idea = (n, extra = {}) => ({
  pillar: PILLARS[n % 6], hook_type: ["Question", "Mistake", "List", "How-to"][n % 4], topic: `Idea number ${n} about bread`, angle_summary: `Summary ${n}`,
  target_pain: `Pain ${n}`, platform_fit: n % 3 === 0 ? "both" : n % 2 ? "instagram" : "linkedin", format: n % 3 === 0 ? "text" : n % 2 ? "text_image" : "carousel", ...extra,
});
const ideas = (from, count) => Array.from({ length: count }, (_, i) => idea(from + i));
const bankWith = (n, over = {}) => ({ ...emptyBank("b1", 1000), plan: { goals: ["g"], questions: ["q"], favour_pillars: [], posts_linkedin: 2, posts_instagram: 2 }, brief: { audience: {}, icp: {}, competitors: [{}], sources: [{}], what_gets_shared: {} }, researchedAt: Date.parse("2026-11-01"), ...over, angles: addIdeas(emptyBank("b1", 1000), ideas(1, n), { now: 1000 }).bank.angles });

test("new ideas get ids, status and a source; repeats of a topic in the bank are left out", () => {
  const first = addIdeas(emptyBank("b1"), ideas(1, 3), { now: 5000 });
  assert.deepEqual(first.bank.angles.map((a) => a.angle_id), ["A1", "A2", "A3"]);
  assert.ok(first.bank.angles.every((a) => a.status === "unused" && a.source === "research" && a.times_used === 0));
  const again = addIdeas(first.bank, [idea(2), idea(9), { ...idea(10), topic: "  " }, { ...idea(11), topic: "Number idea 1 BREAD about!" }], { now: 6000 });
  assert.deepEqual(again.added.map((a) => a.topic), ["Idea number 9 about bread"]); // 2 repeats, an empty one, and a reworded repeat of idea 1 are all refused
  assert.equal(again.added[0].angle_id, "A4"); // ids continue and never collide
  const cleaned = prepareIdeas(emptyBank("b1"), [{ ...idea(1), topic: "  Spaced   out \n topic ", pillar: " Education " }])[0];
  assert.equal(cleaned.topic, "Spaced out topic");
  assert.equal(cleaned.pillar, "Education");
});

test("the bank never grows past its limit", () => {
  const big = addIdeas(emptyBank("b1"), ideas(1, 300)).bank;
  assert.equal(big.angles.length, 120);
});

test("using, skipping, restoring and removing ideas, and the counts", () => {
  let bank = bankWith(6);
  assert.deepEqual(bankStats(bank), { total: 6, unused: 6, used: 0, skipped: 0 });
  bank = markUsed(bank, ["A1", "A2"], "run-1", 7000);
  assert.deepEqual(bankStats(bank), { total: 6, unused: 4, used: 2, skipped: 0 });
  const a1 = bank.angles.find((a) => a.angle_id === "A1");
  assert.deepEqual([a1.status, a1.used_in, a1.used_at, a1.times_used], ["used", "run-1", 7000, 1]);
  bank = markUsed(bank, ["A1"], "run-2", 8000); // already used: unchanged
  assert.equal(bank.angles.find((a) => a.angle_id === "A1").used_in, "run-1");
  bank = setStatus(bank, "A3", "skipped");
  assert.deepEqual(bankStats(bank), { total: 6, unused: 3, used: 2, skipped: 1 });
  bank = setStatus(bank, "A1", "unused");
  assert.equal(bank.angles.find((a) => a.angle_id === "A1").used_in, undefined);
  assert.deepEqual(bankStats(bank), { total: 6, unused: 4, used: 1, skipped: 1 });
  bank = removeIdea(bank, "A6");
  assert.equal(bank.angles.length, 5);
  assert.deepEqual(bankStats(null), { total: 0, unused: 0, used: 0, skipped: 0 });
});

test("how old the research is, in whole days", () => {
  const bank = withResearch(emptyBank("b1"), { plan: {}, brief: {}, now: Date.parse("2026-11-01") });
  assert.equal(researchAgeDays(bank, Date.parse("2026-11-04T10:00:00")), 3);
  assert.equal(researchAgeDays(emptyBank("b1")), null);
});

test("the focus favours ideas that share its words, and a top-up is needed for a focus or a nearly empty bank", () => {
  const winter = { topic: "The winter blend origin story", angle_summary: "How we chose it", target_pain: "Plain coffee" };
  const other = { topic: "Storing beans correctly", angle_summary: "Airtight jars", target_pain: "Stale beans" };
  assert.equal(focusPriority(winter, "We are launching a winter blend"), 2); // "winter" and "blend"
  assert.equal(focusPriority(other, "We are launching a winter blend"), 0);
  assert.equal(focusPriority(winter, ""), 0);
  const p = prioritize([{ angle_id: "A1", ...winter }, { angle_id: "A2", ...other }], "winter blend", ["A2"]);
  assert.deepEqual(p.map((a) => a.priority), [2, 5]); // a freshly made idea gets a boost
  const bank = bankWith(12);
  assert.equal(needsTopUp(bank, 4, ""), false);
  assert.equal(needsTopUp(bank, 4, "winter launch"), true);
  assert.equal(needsTopUp(markUsed(bank, bank.angles.slice(0, 5).map((a) => a.angle_id), "r"), 4, ""), true); // 7 left, 4 wanted, fewer than 4 spare would remain? no: 7 >= 8 is false
});

test("a week's picks come from unused ideas, fill each platform, rotate pillars, and put the focus first", () => {
  const bank = bankWith(20);
  const sel = pickWeek(bank, { linkedin: 2, instagram: 2, business: {} });
  assert.equal(sel.picks.length, 4);
  assert.deepEqual(sel.picks.map((p) => p.platform).sort(), ["instagram", "instagram", "linkedin", "linkedin"]);
  const li = sel.picks.filter((p) => p.platform === "linkedin").map((p) => p.angle.pillar);
  assert.equal(new Set(li).size, li.length, "no repeated pillar on one platform in a week");
  // used and skipped ideas are never picked
  const spent = bank.angles.map((a) => a.angle_id).slice(0, 15);
  const nearly = spent.reduce((b, id, i) => (i % 2 ? setStatus(b, id, "skipped") : markUsed(b, [id], "r")), bank);
  const left = new Set(nearly.angles.filter((a) => a.status === "unused").map((a) => a.angle_id));
  assert.ok(pickWeek(nearly, { linkedin: 1, instagram: 1 }).picks.every((p) => left.has(p.angle.angle_id)));
  // the focus: an idea about the winter blend beats an older, equal one
  const withWinter = addIdeas(bank, [{ ...idea(99), topic: "The winter blend launch story", platform_fit: "linkedin", format: "text", pillar: "Story" }], { source: "focus" });
  const fresh = withWinter.added.map((a) => a.angle_id);
  const focused = pickWeek(withWinter.bank, { linkedin: 1, instagram: 0, focus: "launching our winter blend", freshIds: fresh });
  assert.equal(focused.picks[0].angle.topic, "The winter blend launch story");
  assert.ok(recentFromBank(markUsed(bank, ["A1", "A2"], "r", 5)).length === 2);
});

function withStorage(fn) {
  const data = new Map();
  const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } });
  return Promise.resolve(fn(data)).finally(() => (had ? Object.defineProperty(globalThis, "localStorage", had) : delete globalThis.localStorage));
}

test("banks are saved per business in the browser, and bad data is ignored", async () => {
  assert.deepEqual(parseBanks("not json"), {});
  assert.deepEqual(parseBanks("[1,2]"), {});
  assert.equal(getBank("b1"), null); // no storage at all
  await withStorage(() => {
    assert.equal(saveBank(bankWith(3)).ok, true);
    assert.equal(saveBank({ ...bankWith(2), businessId: "b2" }).ok, true);
    assert.equal(getBank("b1").angles.length, 3);
    assert.equal(getBank("b2").angles.length, 2);
    assert.equal(saveBank({}).ok, false);
    deleteBank("b1");
    assert.equal(getBank("b1"), null);
    assert.equal(getBank("b2").angles.length, 2);
  });
  assert.equal(BANKS_KEY, "crew.banks.v1");
});

// ---- the crew, with fake agents ----
function fakeAgents({ topUp = 12 } = {}) {
  const calls = [];
  let batch = 0;
  const fetchImpl = async (url, init) => {
    const name = url.split("/").pop();
    const body = JSON.parse(init.body);
    calls.push({ name, body });
    let out;
    if (name === "planner") out = { goals: ["g"], questions: ["q1", "q2", "q3"], favour_pillars: [], posts_linkedin: 2, posts_instagram: 2 };
    else if (name === "researcher") out = { audience: {}, icp: {}, competitors: [{}], sources: [{}], what_gets_shared: {} };
    else if (name === "strategist") {
      batch += 1;
      out = { angles: ideas(batch * 100, topUp).map((a, i) => ({ ...a, topic: body.request?.focus ? `Winter blend idea ${batch} number ${i}` : a.topic })), picks: [], warnings: [] };
    } else if (name === "writer") out = { platform: body.pick.platform, format: body.pick.angle.format, topic: body.pick.angle.topic, angle_id: body.pick.angle.angle_id, post: { hook: `hook ${body.pick.angle.angle_id}`, body: "b", cta: "", slides: [] }, issues: [] };
    else out = { score: 9, verdict: "pass", issues: [], feedback: "" };
    const enc = new TextEncoder().encode(JSON.stringify({ t: "done", agent: name, output: out, usage: { inputTokens: 1, outputTokens: 1, usd: 0 } }) + "\n");
    let sent = false;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: enc, done: false })) }) } };
  };
  return { fetchImpl, calls };
}

test("building the bank: research once, then batches of ideas, each told what is already in the bank, saved after every step", async () => {
  const { fetchImpl, calls } = fakeAgents();
  const saved = [];
  const events = [];
  const bank = await buildIdeaBank({ business: { id: "b1" }, onEvent: (e) => events.push(e), onBank: (b) => saved.push(b.angles.length), fetchImpl });
  assert.equal(calls.filter((c) => c.name === "planner").length, 1);
  assert.equal(calls.filter((c) => c.name === "researcher").length, 1);
  const strategist = calls.filter((c) => c.name === "strategist");
  assert.equal(strategist.length, 4); // 12 + 12 + 12 = 36 is under 40, so a fourth batch
  assert.equal(bank.angles.length, 48);
  assert.deepEqual(strategist.map((c) => (c.body.avoid || []).length), [0, 12, 24, 36]); // each batch is told the earlier topics
  assert.deepEqual(saved, [0, 12, 24, 36, 48]); // saved after the research and after every batch
  assert.ok(bank.plan && bank.brief && bank.researchedAt);
  assert.ok(bank.angles.every((a) => a.status === "unused" && a.source === "research"));
  assert.equal(new Set(bank.angles.map((a) => a.angle_id)).size, 48);
  assert.equal(events.at(-1).t, "bank_done");
  assert.equal(events.at(-1).total, 48);
});

test("adding more reuses the research; a refresh redoes the research and keeps the ideas; repeats stop the loop", async () => {
  const start = bankWith(10);
  const more = fakeAgents();
  const bigger = await buildIdeaBank({ business: { id: "b1" }, existing: start, size: 22, onEvent: () => {}, fetchImpl: more.fetchImpl });
  assert.equal(more.calls.filter((c) => c.name === "planner" || c.name === "researcher").length, 0);
  assert.equal(more.calls.filter((c) => c.name === "strategist").length, 1);
  assert.equal(bigger.angles.length, 22);
  const refresh = fakeAgents();
  const same = await buildIdeaBank({ business: { id: "b1" }, existing: bigger, size: bigger.angles.length, refreshResearch: true, onEvent: () => {}, fetchImpl: refresh.fetchImpl });
  assert.deepEqual(refresh.calls.map((c) => c.name), ["planner", "researcher"]);
  assert.equal(same.angles.length, 22);
  assert.ok(same.researchedAt > start.researchedAt);
  // a Strategist that only repeats itself adds nothing: two empty batches in a row end the loop
  const stuck = { calls: [], fetchImpl: null };
  stuck.fetchImpl = async (url, init) => {
    const name = url.split("/").pop();
    stuck.calls.push(name);
    const out = name === "strategist" ? { angles: ideas(1, 12), picks: [], warnings: [] } : name === "planner" ? { goals: ["g"], questions: ["q"] } : { audience: {}, icp: {}, competitors: [], sources: [], what_gets_shared: {} };
    const enc = new TextEncoder().encode(JSON.stringify({ t: "done", agent: name, output: out, usage: { inputTokens: 1, outputTokens: 1, usd: 0 } }) + "\n");
    let sent = false;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: enc, done: false })) }) } };
  };
  const out = await buildIdeaBank({ business: { id: "b1" }, onEvent: () => {}, fetchImpl: stuck.fetchImpl });
  assert.equal(out.angles.length, 12);
  assert.equal(stuck.calls.filter((n) => n === "strategist").length, 3); // 12 new, then 0, then 0
});

test("a failure part-way keeps the ideas already made and says so", async () => {
  const good = fakeAgents();
  let strategistCalls = 0;
  const fetchImpl = async (url, init) => {
    if (url.endsWith("/strategist") && ++strategistCalls === 2) return { ok: false, status: 500, json: async () => ({ error: "The model is down." }), body: null };
    return good.fetchImpl(url, init);
  };
  const saved = [];
  const events = [];
  await assert.rejects(buildIdeaBank({ business: { id: "b1" }, onEvent: (e) => events.push(e), onBank: (b) => saved.push(b.angles.length), fetchImpl }), /The model is down/);
  assert.equal(saved.at(-1), 12); // the first batch was saved
  assert.match(events.at(-1).message, /The model is down\. The 12 ideas made so far are saved/);
});

test("a week from the bank skips the first three agents, picks from unused ideas and marks them for use", async () => {
  const { fetchImpl, calls } = fakeAgents();
  const bank = bankWith(20);
  const events = [];
  const run = await runCrew({ business: { id: "b1" }, bank, weekPlan: { weekStart: "2026-11-30", focus: "", linkedin: 2, instagram: 2 }, onEvent: (e) => events.push(e), fetchImpl });
  assert.deepEqual([...new Set(calls.map((c) => c.name))].sort(), ["critic", "writer"]); // no Planner, Researcher or Strategist
  assert.equal(run.posts.length, 4);
  const loaded = events.find((e) => e.t === "bank_loaded");
  assert.deepEqual([loaded.unused, loaded.total], [20, 20]);
  const ready = events.find((e) => e.t === "ideas_ready");
  assert.equal(ready.ideas.picks.length, 4);
  assert.equal(ready.ideas.angles.length, 20);
  const postedIds = events.filter((e) => e.t === "post").map((e) => e.post.pick.angle.angle_id);
  assert.deepEqual(postedIds.sort(), ready.ideas.picks.map((p) => p.angle.angle_id).sort());
  assert.ok(!events.some((e) => e.t === "bank_topup"));
  assert.equal(events.at(-1).t, "run_done");
  // the run does not change the bank it was given; the page saves ideas as used when their posts arrive
  assert.equal(bankStats(bank).used, 0);
});

test("a focus (or a nearly empty bank) makes the Strategist add ideas first, and the focus ideas are picked", async () => {
  const { fetchImpl, calls } = fakeAgents();
  const events = [];
  const run = await runCrew({ business: { id: "b1" }, bank: bankWith(20), weekPlan: { weekStart: "2026-11-30", focus: "Launching our winter blend", linkedin: 2, instagram: 2 }, onEvent: (e) => events.push(e), fetchImpl });
  const strategist = calls.filter((c) => c.name === "strategist");
  assert.equal(strategist.length, 1);
  assert.equal(strategist[0].body.request.focus, "Launching our winter blend");
  assert.equal(strategist[0].body.avoid.length, 20); // it is told every topic already in the bank
  assert.ok(!calls.some((c) => c.name === "planner" || c.name === "researcher"));
  const topup = events.find((e) => e.t === "bank_topup");
  assert.equal(topup.angles.length, 12);
  assert.ok(topup.angles.every((a) => a.source === "focus" && a.status === "unused" && /^A\d+$/.test(a.angle_id)));
  assert.ok(new Set(topup.angles.map((a) => a.angle_id)).size === 12 && !topup.angles.some((a) => Number(a.angle_id.slice(1)) <= 20), "new ids do not collide with the bank");
  const topics = run.ideas.picks.map((p) => p.angle.topic);
  assert.ok(topics.some((t) => /Winter blend/.test(t)), "an idea made for the focus is among the picks");
  // no focus but only 5 ideas left for 4 posts: topped up anyway
  const low = fakeAgents();
  await runCrew({ business: { id: "b1" }, bank: bankWith(5), weekPlan: { weekStart: "2026-11-30", focus: "", linkedin: 2, instagram: 2 }, onEvent: () => {}, fetchImpl: low.fetchImpl });
  assert.equal(low.calls.filter((c) => c.name === "strategist").length, 1);
});

test("an idea bank with nothing usable stops with a clear message", async () => {
  const empty = bankWith(4);
  const spent = { ...empty, angles: empty.angles.map((a) => ({ ...a, status: "used" })) };
  const { fetchImpl } = fakeAgents({ topUp: 0 });
  const events = [];
  await assert.rejects(runCrew({ business: { id: "b1" }, bank: spent, weekPlan: { weekStart: "2026-11-30", focus: "", linkedin: 2, instagram: 2 }, onEvent: (e) => events.push(e), fetchImpl }), /no unused ideas that fit this week/);
  assert.equal(events.at(-1).t, "run_failed");
});

test("the run page state: a bank week shows the research as the bank's, and a built bank shows its totals", () => {
  let s = reduce(initialState(), { t: "start" });
  s = reduce(s, { t: "bank_loaded", plan: { goals: ["g"] }, brief: { audience: {} }, researchedAt: Date.parse("2026-11-01"), unused: 18, total: 20 });
  assert.deepEqual([s.agents.planner, s.agents.researcher, s.agents.strategist], ["done", "done", "waiting"]);
  assert.deepEqual(s.source, { kind: "bank", researchedAt: Date.parse("2026-11-01"), unused: 18, total: 20 });
  assert.ok(s.plan && s.brief);
  assert.match(s.events.at(-1).text, /Using your idea bank: 18 unused of 20 ideas/);
  s = reduce(s, { t: "bank_topup", angles: [{}, {}] });
  assert.match(s.events.at(-1).text, /Added 2 new ideas/);
  s = reduce(s, { t: "ideas_ready", ideas: { angles: [1], picks: [2] } });
  assert.deepEqual([s.ideas.picks.length, s.agents.strategist], [1, "done"]);
  const built = reduce(reduce(initialState(), { t: "start" }), { t: "bank_done", total: 40, added: 40 });
  assert.deepEqual([built.status, built.built], ["done", { total: 40, added: 40 }]);
  assert.equal(reduce(built, { t: "start" }).built, null); // a new start clears it
});
