import { test } from "node:test";
import assert from "node:assert/strict";
import { agentQuality, runQuality, formatMs } from "../lib/quality.js";
import { initialState, reduce, slimInput, callRecord } from "../lib/run-state.js";

const find = (list, label) => list.find((m) => m.label === label);
const post = (over = {}) => ({ topic: "t", platform: "linkedin", format: "text", status: "passed", rewrites: 0, issues: [], fixes: [], review: { score: 8, verdict: "pass", feedback: "" }, decision: "pending", ...over });

const state = (over = {}) => ({
  ...initialState(),
  plan: { goals: ["g1", "g2"], questions: ["q1", "q2", "q3", "q4"], posts_linkedin: 2, posts_instagram: 2 },
  brief: { sources: [{ title: "a", url: "https://a.example" }], competitors: [{}, {}] },
  ideas: {
    angles: Array.from({ length: 12 }, (_, i) => ({ pillar: i < 5 ? "Education" : "Opinion", hook_type: i < 6 ? "Question" : "Story", format: i < 8 ? "text" : "carousel" })),
    dropped: [{ topic: "Weak idea", reason: "repeats a DO_NOT_REPEAT topic" }],
    warnings: ["instagram carousel: no unused idea prefers this format"],
    picks: [1, 2, 3, 4],
  },
  posts: [post(), post({ status: "flagged", rewrites: 2, review: { score: 5, verdict: "revise", feedback: "Hook is generic" }, issues: ["body has 60 words, needs 80-150"], fixes: ["removed hashtags"] }), post({ status: "unreviewed", review: null })],
  events: [
    { id: 1, t: "tool_call", agent: "researcher", tool: "web_search" },
    { id: 2, t: "tool_result", agent: "researcher", tool: "web_search", data: { source: "wikipedia", warning: "jina failed (HTTP 401); used Wikipedia instead" } },
    { id: 3, t: "tool_call", agent: "researcher", tool: "web_search" },
    { id: 4, t: "tool_result", agent: "researcher", tool: "web_search", error: "HTTP 429" },
    { id: 5, t: "tool_call", agent: "researcher", tool: "read_page" },
    { id: 6, t: "sent_back", from: "critic", to: "writer", task: 2 },
    { id: 7, t: "sent_back", from: "critic", to: "writer", task: 2 },
  ],
  calls: [{ ms: 2000 }, { ms: 61_000 }],
  tokens: 12345,
  usd: 0,
  ...over,
});
const biz = { posts_per_week_linkedin: 2, posts_per_week_instagram: 2 };

test("planner measures flag a plan that does not match what was asked for", () => {
  const q = agentQuality(state(), biz).planner;
  assert.equal(find(q, "Posts planned").tone, "good");
  const off = find(agentQuality(state(), { posts_per_week_linkedin: 3, posts_per_week_instagram: 1 }).planner, "Posts planned");
  assert.equal(off.tone, "warn");
  assert.match(off.detail, /You asked for LinkedIn 3, Instagram 1/);
  assert.deepEqual(agentQuality(initialState(), biz).planner, []);
});

test("researcher measures count searches, pages, failures and fallbacks, and warn about thin research", () => {
  const q = agentQuality(state(), biz).researcher;
  assert.equal(find(q, "Searches made").value, "2");
  assert.equal(find(q, "Searches made").tone, "good");
  assert.equal(find(q, "Pages read").value, "1");
  assert.equal(find(q, "Lookups that failed").value, "1");
  assert.match(find(q, "Search fell back to another source").detail, /jina failed/);
  assert.equal(find(q, "Sources listed").value, "1");
  const thin = agentQuality(state({ events: [], brief: { sources: [], competitors: [] } }), biz).researcher;
  assert.equal(find(thin, "Searches made").tone, "warn");
  assert.equal(find(thin, "Sources listed").tone, "warn");
});

test("strategist measures show what was dropped and why, the mix, and the picker's warnings", () => {
  const q = agentQuality(state(), biz).strategist;
  assert.equal(find(q, "Ideas proposed").value, "13");
  assert.equal(find(q, "Passed the checks").value, "12");
  assert.equal(find(q, "Dropped").value, "1");
  assert.match(find(q, "Dropped").detail, /Weak idea: repeats a DO_NOT_REPEAT topic/);
  assert.equal(find(q, "Pillars").value, "Opinion 7, Education 5");
  assert.equal(find(q, "Formats").value, "text 8, carousel 4");
  assert.equal(find(q, "Warnings").tone, "warn");
  assert.equal(find(q, "Picked for the week").value, "4");
});

test("writer and critic measures count rewrites, fixes, scores, send-backs and flagged posts", () => {
  const w = agentQuality(state(), biz).writer;
  assert.equal(find(w, "Drafts written").value, "3");
  assert.equal(find(w, "Rewrites").value, "2");
  assert.equal(find(w, "Automatic rule fixes").value, "1");
  assert.equal(find(w, "Posts with issues left").value, "1");
  const c = agentQuality(state(), biz).critic;
  assert.equal(find(c, "Posts reviewed").value, "2 of 3");
  assert.equal(find(c, "Average score").value, "6.5 / 10");
  assert.equal(find(c, "Average score").tone, "warn");
  assert.equal(find(c, "Sent back to the Writer").value, "2");
  assert.equal(find(c, "Passed first time").value, "1 of 3");
  assert.equal(find(c, "Flagged for you").value, "1");
  assert.match(find(c, "Flagged for you").detail, /Hook is generic/);
  assert.equal(find(c, "Not reviewed").value, "1");
});

test("designer measures count visuals, hashtags and where each picture came from", () => {
  const withVisuals = state({
    posts: [
      post({ format: "text_image", visuals: { hashtags: ["a1b", "c2d"], heroSource: "pollinations" } }),
      post({ format: "text_image", visuals: { hashtags: ["e3f"], heroSource: "pattern" } }),
      post({ format: "carousel", visuals: { hashtags: ["g4h", "i5j", "k6l"], heroSource: "pattern" } }),
      post(),
    ],
  });
  const q = agentQuality(withVisuals, biz).designer;
  assert.equal(find(q, "Posts with visuals").value, "3 of 4");
  assert.equal(find(q, "Hashtags per post").value, "2.0");
  assert.equal(find(q, "Picture posts").value, "1 AI picture, 1 branded card");
  assert.deepEqual(agentQuality(state(), biz).designer, []);
});

test("the run summary gathers the whole run in a few numbers", () => {
  const q = runQuality(state({ posts: [post({ decision: "approved" }), post({ review: { score: 6, verdict: "revise" }, status: "flagged", rewrites: 1 })] }));
  assert.equal(find(q, "Posts written").value, "2");
  assert.equal(find(q, "Average Critic score").value, "7.0 / 10");
  assert.equal(find(q, "Passed first time").value, "1 of 2");
  assert.equal(find(q, "Sent back by the Critic").value, "2");
  assert.equal(find(q, "Flagged for you").value, "1");
  assert.equal(find(q, "Approved by you").value, "1 of 2");
  assert.equal(find(q, "Agent calls").value, "2");
  assert.equal(find(q, "Time in the agents").value, "1 min 3 s");
  assert.equal(find(q, "Tokens").value, "12,345");
  assert.equal(find(q, "Cost").value, "free models");
  assert.equal(find(runQuality(state({ usd: 0.0123 })), "Cost").value, "$0.0123");
  assert.equal(find(runQuality(initialState()), "Average Critic score").value, "n/a");
});

test("times are shown in plain units", () => {
  assert.equal(formatMs(null), "n/a");
  assert.equal(formatMs(450), "450 ms");
  assert.equal(formatMs(2500), "2.5 s");
  assert.equal(formatMs(125_000), "2 min 5 s");
});

// ---------- recording each call ----------
test("what an agent was given is kept small: the business is named and the research brief is not repeated", () => {
  const slim = slimInput({ business: { id: "ironleaf", name: "Ironleaf", description: "long text" }, brief: { audience: {} }, pick: { platform: "linkedin" }, hooks: ["h"], _seen: new Map() });
  assert.deepEqual(slim, { business: { id: "ironleaf", name: "Ironleaf" }, brief: "(the research brief)", pick: { platform: "linkedin" }, hooks: ["h"] });
  assert.deepEqual(slimInput(null), {});
});

test("a finished call becomes one record, and the plan, brief and ideas are pointed at rather than stored twice", () => {
  const done = (agent, extra = {}) => ({ t: "done", agent, output: { x: 1 }, usage: { inputTokens: 5, outputTokens: 2, usd: 0 }, provider: "gemini", model: "m", ms: 1500, toolCalls: 3, nudged: true, repaired: false, fellBackFrom: null, input: { business: { id: "a", name: "A" } }, ...extra });
  let s = reduce(initialState(), done("planner"));
  s = reduce(s, done("writer", { task: 2 }));
  assert.equal(s.calls.length, 2);
  assert.deepEqual([s.calls[0].agent, s.calls[0].outputRef, s.calls[0].output], ["planner", "plan", undefined]);
  assert.deepEqual([s.calls[1].agent, s.calls[1].task, s.calls[1].output], ["writer", 2, { x: 1 }]);
  assert.equal(s.calls[0].ms, 1500);
  assert.equal(s.calls[0].toolCalls, 3);
  assert.equal(s.calls[0].nudged, true);
  assert.deepEqual(s.plan, { x: 1 });
  assert.deepEqual(callRecord({ agent: "critic" }, 9), { id: 9, agent: "critic", task: null, input: {}, output: undefined, usage: null, provider: null, model: null, ms: null, toolCalls: null, nudged: false, repaired: false, fellBackFrom: null, at: null });
});

test("a saved run from before the inspector existed still opens, with no calls", () => {
  const old = { ...initialState(), status: "done", plan: { goals: ["g"] } };
  delete old.calls;
  assert.deepEqual(reduce(initialState(), { t: "load", state: old }).calls, []);
});

test("the planner's 'asked for' is the week's own choice from the plan screen, not the business default", () => {
  const withRequest = (linkedin, instagram, plan) => state({ plan: { goals: ["g"], questions: ["a", "b", "c"], posts_linkedin: plan[0], posts_instagram: plan[1] }, calls: [{ agent: "planner", ms: 1000, input: { request: { linkedin, instagram } } }] });
  // the person chose 1 + 2 for this week although the business default is 2 + 2: a plan of 1 + 2 is exactly what was asked
  const ok = find(agentQuality(withRequest(1, 2, [1, 2]), biz).planner, "Posts planned");
  assert.equal(ok.tone, "good");
  assert.equal(ok.detail, undefined);
  // a plan that differs from the week's own choice is still flagged, naming the week's numbers
  const off = find(agentQuality(withRequest(3, 1, [1, 2]), biz).planner, "Posts planned");
  assert.equal(off.tone, "warn");
  assert.match(off.detail, /You asked for LinkedIn 3, Instagram 1/);
});
