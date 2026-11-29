import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDraft, cleanBusiness, prepareInput } from "../lib/agents/service.js";
import { AGENTS } from "../lib/agents/definitions.js";

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const longBody = `Stale beans are the real problem.\n\n${words(40)}.\n\n${words(40)}.`;

test("checkDraft accepts a well-formed LinkedIn post and flags a short one", () => {
  const ok = checkDraft({ business: { id: "ironleaf" }, platform: "linkedin", format: "text", post: { body: longBody, cta: "Try it" } });
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.post.hook, "Stale beans are the real problem.");
  const short = checkDraft({ business: { id: "ironleaf" }, platform: "linkedin", format: "text", post: { body: "Too short." } });
  assert.ok(short.issues.some((i) => /needs 80-150/.test(i)));
});

test("checkDraft flags hashtags, banned words and carousels with too few slides", () => {
  const tags = checkDraft({ business: { id: "ironleaf" }, platform: "linkedin", format: "text", post: { body: `${longBody} #coffee` } });
  assert.deepEqual(tags.fixes, ["removed hashtags"]); // hashtags are taken out automatically, not flagged
  assert.ok(!tags.post.body.includes("#"));
  const banned = checkDraft({ business: { id: "ironleaf" }, platform: "linkedin", format: "text", post: { body: `${longBody} It is artisanal.` } });
  assert.ok(banned.issues.length > 0);
  const car = checkDraft({ business: { id: "ironleaf" }, platform: "instagram", format: "carousel", post: { body: longBody, slides: [{ title: "One", text: "a" }] } });
  assert.ok(car.issues.some((i) => /5-8 slides/.test(i)));
});

test("checkDraft rejects bad input without crashing", () => {
  assert.equal(checkDraft({}).status, 400);
  assert.equal(checkDraft({ business: { id: "ironleaf" }, platform: "tiktok", format: "text" }).status, 400);
});

test("a sample business is always read from the server copy, a custom one is cleaned and limited", () => {
  assert.equal(cleanBusiness({ id: "ironleaf", name: "Hacked", words_to_avoid: "" }).name, "Ironleaf Coffee Roasters");
  const c = cleanBusiness({ name: "Acme", description: "x".repeat(9000), posts_per_week_linkedin: 99, posts_per_week_instagram: -3, evil: "ignored" });
  assert.equal(c.description.length, 4000);
  assert.equal(c.posts_per_week_linkedin, 4);
  assert.equal(c.posts_per_week_instagram, 0);
  assert.equal(c.evil, undefined);
  assert.equal(cleanBusiness({ name: "", description: "" }), null);
});

test("every agent refuses a request that is missing what it needs", () => {
  for (const name of Object.keys(AGENTS)) assert.equal(prepareInput(name, { business: { id: "ironleaf" } }).status === 400 || name === "planner", true, name);
  assert.equal(prepareInput("critic", { business: { id: "ironleaf" }, brief: { audience: {} }, pick: { platform: "linkedin", angle: { topic: "t" } } }).status, 400);
  const ok = prepareInput("critic", { business: { id: "ironleaf" }, brief: { audience: {} }, pick: { platform: "linkedin", angle: { topic: "t" } }, post: { body: "b" } });
  assert.ok(ok.def);
});

test("a writer revision carries the reviewer's feedback and the previous draft into the prompt", () => {
  const pick = { platform: "linkedin", angle: { angle_id: "A1", topic: "t", pillar: "Education", hook_type: "Question", format: "text", angle_summary: "s", target_pain: "p" } };
  const input = { business: { id: "ironleaf", ...cleanBusiness({ id: "ironleaf" }) }, brief: { audience: {}, icp: {}, what_gets_shared: {} }, pick, hooks: [], previous: { hook: "Old hook" }, feedback: "Make it softer." };
  const user = AGENTS.writer.user(input);
  assert.match(user, /FEEDBACK: Make it softer\./);
  assert.match(user, /Old hook/);
  assert.match(AGENTS.writer.step(input), /Rewriting/);
  assert.doesNotMatch(AGENTS.writer.user({ ...input, feedback: undefined }), /FEEDBACK/);
});

test("the critic can never pass a post that breaks a hard rule, and passes a clean good one", () => {
  const business = cleanBusiness({ id: "ironleaf" });
  const pick = { platform: "linkedin", angle: { format: "text", topic: "t", pillar: "Education", hook_type: "Question" } };
  const bad = AGENTS.critic.finalize({ score: 10, verdict: "pass", issues: [], feedback: "" }, { business, pick, post: { hook: "Hi", body: "Hi", cta: "", slides: [] } });
  assert.equal(bad.verdict, "revise");
  assert.ok(bad.score <= 6);
  assert.match(bad.feedback, /needs 80-150/);
  const post = { hook: "Stale beans are the real problem.", body: longBody, cta: "", slides: [] };
  const good = AGENTS.critic.finalize({ score: 8, verdict: "pass", issues: [], feedback: "" }, { business, pick, post });
  assert.equal(good.verdict, "pass");
  assert.equal(AGENTS.critic.finalize({ score: 5, verdict: "pass", issues: [], feedback: "Sharper hook." }, { business, pick, post }).verdict, "revise");
  assert.equal(AGENTS.critic.finalize({ score: "7", verdict: "pass", issues: [], feedback: "" }, { business, pick, post }).verdict, "pass");
});
