import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIso, mondayOf, defaultWeekStart, weekLabel, runWeek, runsFor, businessIdOf, recentTopics, weekStatus, nextStep, dashboardAction } from "../lib/weeks.js";
import { cleanPlan, planProblem, cleanList, PLAN_LIMITS } from "../lib/plan.js";
import { weekFiles, weekZipName } from "../lib/week-zip.js";
import { prepareInput } from "../lib/agents/service.js";
import { AGENTS } from "../lib/agents/definitions.js";
import { runCrew } from "../lib/orchestrator.js";
import { angles as anglesLib } from "../lib/carried/index.js";

const day = (y, m, d) => new Date(y, m - 1, d); // local calendar day

test("dates: a real day is parsed, an impossible one is not", () => {
  assert.equal(parseIso("2026-11-30").getDate(), 30);
  assert.equal(parseIso("2026-02-30"), null);
  assert.equal(parseIso("30/11/2026"), null);
  assert.equal(parseIso(""), null);
});

test("a week starts on Monday, and a new plan defaults to the coming Monday (today when it is Monday)", () => {
  assert.equal(mondayOf(day(2026, 11, 28)), "2026-11-23"); // Saturday
  assert.equal(mondayOf(day(2026, 11, 29)), "2026-11-23"); // Sunday belongs to the week before
  assert.equal(mondayOf(day(2026, 11, 30)), "2026-11-30");
  assert.equal(defaultWeekStart(day(2026, 11, 28)), "2026-11-30"); // Saturday
  assert.equal(defaultWeekStart(day(2026, 11, 29)), "2026-11-30"); // Sunday
  assert.equal(defaultWeekStart(day(2026, 11, 30)), "2026-11-30"); // Monday
  assert.equal(defaultWeekStart(day(2026, 12, 1)), "2026-12-07"); // Tuesday
});

test("week labels read 'Week of 30 Nov' and add the year only when it differs", () => {
  const now = day(2026, 11, 28);
  assert.equal(weekLabel("2026-11-30", now), "Week of 30 Nov");
  assert.equal(weekLabel("2027-01-04", now), "Week of 4 Jan 2027");
  assert.equal(weekLabel("nope", now), "");
});

test("a run belongs to the week it was planned for, or the Monday of the week it was made", () => {
  assert.equal(runWeek({ weekStart: "2026-11-30", createdAt: day(2026, 11, 20).getTime() }), "2026-11-30");
  assert.equal(runWeek({ createdAt: day(2026, 11, 25).getTime() }), "2026-11-23");
  assert.equal(businessIdOf({ businessId: "a", business: { id: "b" } }), "a");
  assert.equal(businessIdOf({ business: { id: "b" } }), "b");
});

const run = (id, biz, week, topics = [], hooks = [], extra = {}) => ({
  id, businessId: biz, weekStart: week, updatedAt: Date.parse(week), counts: { posts: hooks.length },
  state: { status: "done", ideas: { picks: topics.map((t) => ({ angle: { topic: t } })) }, posts: hooks.map((h) => ({ post: { hook: h } })) }, ...extra,
});

test("a business's runs come newest week first, and only its own", () => {
  const runs = [run("1", "a", "2026-11-09"), run("2", "b", "2026-11-16"), run("3", "a", "2026-11-23"), run("4", "a", "2026-11-16")];
  assert.deepEqual(runsFor(runs, "a").map((r) => r.id), ["3", "4", "1"]);
});

test("recent topics and hooks come from the last few weeks only, without duplicates", () => {
  const runs = [
    run("old", "a", "2026-10-26", ["Ancient topic"], ["Ancient hook"]),
    run("w1", "a", "2026-11-09", ["Roast dates", "Storage"], ["Hook one"]),
    run("w2", "a", "2026-11-16", ["roast dates", "Grinders"], ["Hook two"]),
    run("w3", "a", "2026-11-23", ["Cold brew"], ["Hook three"]),
    run("other", "b", "2026-11-23", ["Not mine"], ["Not mine hook"]),
  ];
  const r = recentTopics(runs, "a", 3);
  assert.deepEqual(r.topics, ["Cold brew", "roast dates", "Grinders", "Roast dates", "Storage"].filter((t) => t !== "Roast dates"));
  assert.deepEqual(r.hooks, ["Hook three", "Hook two", "Hook one"]);
  assert.equal(r.weeks, 3);
  assert.ok(!r.topics.includes("Ancient topic") && !r.topics.includes("Not mine"));
  assert.deepEqual(recentTopics(runs, "zzz"), { topics: [], hooks: [], weeks: 0 });
  assert.equal(recentTopics([run("empty", "a", "2026-11-23")], "a").weeks, 0); // a run with nothing in it does not count
});

test("status and next step describe how far a week got", () => {
  const e = (counts, status = "done") => ({ counts, state: { status } });
  assert.equal(weekStatus(e({ posts: 4, approved: 3, posted: 0 })), "3 of 4 approved");
  assert.equal(weekStatus(e({ posts: 4, approved: 4, posted: 2 })), "4 of 4 approved · 2 posted");
  assert.equal(weekStatus(e({ posts: 4, approved: 4, posted: 4 })), "All 4 posted");
  assert.equal(weekStatus(e({ posts: 0 }, "failed")), "Stopped by an error");
  assert.equal(weekStatus(e({ posts: 2, approved: 1 }, "running")), "1 of 2 approved · interrupted");
  assert.equal(nextStep(e({ posts: 4, approved: 3 })), "Review 1 post");
  assert.equal(nextStep(e({ posts: 4, approved: 4, withVisuals: 2, approvedNoVisuals: 2 })), "Make visuals for 2 posts");
  assert.equal(nextStep(e({ posts: 4, approved: 4, approvedNoVisuals: 0, posted: 1 })), "Download the week and post 3 posts");
  assert.equal(nextStep(e({ posts: 4, approved: 4, approvedNoVisuals: 0, posted: 4 })), "Everything is done");
  assert.equal(nextStep(e({ posts: 0 })), "Open it to try again");
});

test("a business card offers to continue this week, or to plan the next one", () => {
  const now = day(2026, 11, 28); // Saturday; this week began Monday 23 Nov
  assert.deepEqual(dashboardAction([], "a", now), { kind: "plan", latest: null });
  const thisWeek = run("t", "a", "2026-11-23");
  const nextWeek = run("n", "a", "2026-11-30");
  const lastWeek = run("l", "a", "2026-11-16");
  assert.equal(dashboardAction([thisWeek], "a", now).kind, "continue");
  assert.equal(dashboardAction([nextWeek, lastWeek], "a", now).kind, "continue");
  assert.equal(dashboardAction([lastWeek], "a", now).kind, "plan");
});

test("cleanPlan: bad input becomes a valid plan within the limits", () => {
  const now = day(2026, 11, 28);
  const biz = { posts_per_week_linkedin: 3, posts_per_week_instagram: 1 };
  assert.deepEqual(cleanPlan(undefined, biz, now), { weekStart: "2026-11-30", focus: "", linkedin: 3, instagram: 1 });
  assert.equal(cleanPlan({ weekStart: "2026-02-30" }, biz, now).weekStart, "2026-11-30");
  assert.equal(cleanPlan({ weekStart: "2026-12-07" }, biz, now).weekStart, "2026-12-07");
  const long = cleanPlan({ focus: `  a   ${"x".repeat(500)}  ` }, biz, now).focus;
  assert.equal(long.length, PLAN_LIMITS.focus);
  assert.ok(long.startsWith("a x"));
  const big = cleanPlan({ linkedin: 99, instagram: 99 }, biz, now);
  assert.equal(big.linkedin, 4);
  assert.equal(big.instagram, 2); // at most 6 posts together
  assert.deepEqual([cleanPlan({ linkedin: -3, instagram: "x" }, biz, now).linkedin, cleanPlan({ linkedin: -3, instagram: "x" }, biz, now).instagram], [0, 1]);
  assert.equal(planProblem({ linkedin: 0, instagram: 0 }), "Choose at least one post.");
  assert.equal(planProblem({ linkedin: 2, instagram: 2 }), "");
});

test("cleanList keeps short non-empty strings, at most 30", () => {
  assert.deepEqual(cleanList(["  a  b ", "", null, "c"]), ["a b", "c"]);
  assert.equal(cleanList(Array.from({ length: 50 }, (_, i) => `t${i}`)).length, 30);
  assert.equal(cleanList(["x".repeat(500)])[0].length, 140);
  assert.deepEqual(cleanList("nope"), []);
});

test("the server cleans the plan and the topics to avoid, and only the Strategist gets the avoid list", () => {
  const req = { weekStart: "bad", focus: "Spring menu", linkedin: 9, instagram: 9 };
  const p = prepareInput("planner", { business: { id: "ironleaf" }, request: req, avoid: ["x"] });
  assert.equal(p.input.request.focus, "Spring menu");
  assert.equal(p.input.request.linkedin, 4);
  assert.match(p.input.request.weekStart, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(p.input.avoid, undefined);
  const s = prepareInput("strategist", { business: { id: "ironleaf" }, plan: { goals: ["g"], questions: [], favour_pillars: [] }, brief: { audience: {} }, avoid: ["Topic A", "", "Topic B"] });
  assert.deepEqual(s.input.avoid, ["Topic A", "Topic B"]);
  const none = prepareInput("planner", { business: { id: "ironleaf" } });
  assert.equal(none.input.request, undefined);
});

test("the agents are told the week's focus, the post counts and the topics already covered", () => {
  const business = { name: "B", kind: "k", description: "d", audience: "a", tone_of_voice: "t", posts_per_week_linkedin: 2, posts_per_week_instagram: 2 };
  const request = { weekStart: "2026-11-30", focus: "Launching the winter blend", linkedin: 3, instagram: 1 };
  const planner = AGENTS.planner.user({ business, request });
  assert.match(planner, /LinkedIn 3, Instagram 1/);
  assert.match(planner, /Week starting 2026-11-30/);
  assert.match(planner, /Launching the winter blend/);
  assert.match(AGENTS.planner.user({ business }), /LinkedIn 2, Instagram 2/);
  const fin = AGENTS.planner.finalize({ goals: ["g"], questions: ["q"], favour_pillars: [], posts_linkedin: 1, posts_instagram: 4 }, { business, request });
  assert.deepEqual([fin.posts_linkedin, fin.posts_instagram], [3, 1]); // the person's numbers win
  const plan = { goals: ["g"], favour_pillars: [], questions: ["q"] };
  const brief = { audience: {}, icp: {}, competitors: [], what_gets_shared: {} };
  const strat = AGENTS.strategist.user({ business, plan, brief, request, avoid: ["Roast dates", "Storage"] });
  assert.match(strat, /do not repeat them or lightly rephrase them\): Roast dates; Storage/);
  assert.match(strat, /Launching the winter blend/);
  assert.match(AGENTS.researcher.user({ business, plan, request }), /Launching the winter blend/);
  assert.doesNotMatch(AGENTS.strategist.user({ business, plan, brief }), /already covered/);
});

test("the idea check refuses a topic that an earlier week already covered", () => {
  const angle = { pillar: "Education", hook_type: "Question", topic: "Roast dates explained", angle_summary: "s", target_pain: "p", platform_fit: "linkedin", format: "text" };
  const tool = (avoid) => AGENTS.strategist.tools({ avoid }).find((t) => t.name === "check_angles");
  assert.equal(tool([]).run({ angles: [angle] }).valid, 1);
  assert.equal(tool(["Roast dates explained"]).run({ angles: [angle] }).valid, 0);
  assert.equal(typeof anglesLib.validateAngles, "function");
});

test("runCrew passes the week's plan to the agents, and earlier hooks to every writer", async () => {
  const calls = [];
  const impl = async (url, init) => {
    const name = url.split("/").pop();
    calls.push({ name, body: JSON.parse(init.body) });
    const out = {
      planner: { goals: ["g"], questions: ["q"] },
      researcher: { audience: {}, icp: {}, competitors: [{}], sources: [{}], what_gets_shared: {} },
      strategist: { angles: [], picks: [{ platform: "linkedin", angle: { angle_id: "A1", topic: "t1", format: "text" } }] },
      writer: { platform: "linkedin", format: "text", topic: "t1", post: { hook: "new hook", body: "b", cta: "", slides: [] }, issues: [] },
      critic: { score: 9, verdict: "pass", issues: [], feedback: "" },
    }[name];
    const enc = new TextEncoder().encode(JSON.stringify({ t: "done", agent: name, output: out, usage: { inputTokens: 1, outputTokens: 1, usd: 0 } }) + "\n");
    let sent = false;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: enc, done: false })) }) } };
  };
  const weekPlan = { weekStart: "2026-11-30", focus: "Winter blend", linkedin: 1, instagram: 0, avoidTopics: ["Old topic"], avoidHooks: ["Old hook"] };
  await runCrew({ business: { id: "x" }, weekPlan, onEvent: () => {}, fetchImpl: impl });
  const by = (n) => calls.find((c) => c.name === n).body;
  assert.deepEqual(by("planner").request, { weekStart: "2026-11-30", focus: "Winter blend", linkedin: 1, instagram: 0 });
  assert.equal(by("researcher").request.focus, "Winter blend");
  assert.deepEqual(by("strategist").avoid, ["Old topic"]);
  assert.deepEqual(by("writer").hooks, ["Old hook"]);
  calls.length = 0;
  await runCrew({ business: { id: "x" }, onEvent: () => {}, fetchImpl: impl });
  assert.equal("request" in by("planner"), false);
  assert.equal("avoid" in by("strategist"), false);
});

test("the week's ZIP holds only approved posts, each in its own folder, with the pictures that exist", async () => {
  const post = (platform, format, decision, extra = {}) => ({ platform, format, decision, post: { body: "Body text", cta: "", hook: "h", slides: [] }, ...extra });
  const posts = [
    post("linkedin", "text", "approved", { visuals: { hashtags: ["coffee"] } }),
    post("instagram", "text_image", "pending", { visuals: { heroSource: "ai", hero: "data:x" } }),
    null,
    post("instagram", "carousel", "approved", { visuals: { heroSource: "pattern", hero: null, hashtags: [] } }),
    post("instagram", "text_image", "approved", { visuals: { heroSource: "none", hashtags: ["a"] } }),
  ];
  const rendered = [];
  const render = async (item) => (rendered.push(item.format), [{ name: `slide-1.png`, url: "data:image/png;base64,AA" }, { name: `slide-2.png`, url: "data:image/png;base64,BB" }]);
  const files = await weekFiles({ posts, business: { name: "B" }, render });
  assert.deepEqual(files.map((f) => f.name), ["01-linkedin-text/post.txt", "04-instagram-carousel/post.txt", "04-instagram-carousel/slide-1.png", "04-instagram-carousel/slide-2.png", "05-instagram-text_image/post.txt"]);
  assert.deepEqual(rendered, ["carousel"]); // a text post needs no drawing; a picture post without a picture yet has no card
  assert.match(files[0].text, /Body text/);
  assert.match(files[0].text, /#coffee/);
  assert.deepEqual(await weekFiles({ posts: [], business: {}, render }), []);
  assert.equal(weekZipName({ name: "Ironleaf Coffee Roasters" }, "2026-11-30"), "ironleaf-coffee-roasters-week-of-2026-11-30.zip");
});
