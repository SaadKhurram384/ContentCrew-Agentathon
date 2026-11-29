import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writerSystem, WRITER_LIMITS, CAROUSEL } from "../lib/agents/writer-prompt.js";
import { AGENTS } from "../lib/agents/definitions.js";
import { sampleInput } from "../lib/agents/describe.js";
import { getSample } from "../lib/samples.js";

const require = createRequire(import.meta.url);
const writerLib = require("../lib/carried/writer.cjs");

const business = getSample("ironleaf");
const pickOf = (platform, format) => ({ platform, angle: { pillar: "Education", hook_type: "Question", topic: "t", angle_summary: "s", target_pain: "p", format } });
const words = (n) => Array.from({ length: n }, (_, i) => "word" + String.fromCharCode(97 + (i % 26))).join(" ");
const postWith = (hookWords, bodyWords) => {
  const hook = words(hookWords);
  const rest = words(bodyWords - hookWords);
  return { hook, body: hook + "\n\n" + rest, cta: "", slides: [] };
};
const errorsFor = (platform, post) => writerLib.validatePost(post, platform, "text", "", {});

test("the limits written into the prompt are the limits the checker enforces", () => {
  for (const platform of ["linkedin", "instagram"]) {
    const lim = WRITER_LIMITS[platform];
    const [lo, hi] = lim.bodyWords;
    assert.deepEqual(errorsFor(platform, postWith(lim.hookWords, lo)), [], platform + " lower bound");
    assert.deepEqual(errorsFor(platform, postWith(lim.hookWords, hi)), [], platform + " upper bound");
    assert.ok(errorsFor(platform, postWith(lim.hookWords, lo - 1)).some((e) => /words, needs/.test(e)));
    assert.ok(errorsFor(platform, postWith(lim.hookWords, hi + 1)).some((e) => /words, needs/.test(e)));
    assert.ok(errorsFor(platform, postWith(lim.hookWords + 1, lo + 5)).some((e) => /hook/.test(e)));
  }
  const slides = (n) => Array.from({ length: n }, () => ({ title: "Short title", text: "Short text" }));
  const carousel = (n) => ({ hook: "A hook", body: "A hook\n\nA caption.", cta: "", slides: slides(n) });
  assert.deepEqual(writerLib.validatePost(carousel(CAROUSEL.slides[0]), "instagram", "carousel", "", {}), []);
  assert.deepEqual(writerLib.validatePost(carousel(CAROUSEL.slides[1]), "instagram", "carousel", "", {}), []);
  assert.ok(writerLib.validatePost(carousel(CAROUSEL.slides[0] - 1), "instagram", "carousel", "", {}).some((e) => /5-8 slides/.test(e)));
  assert.ok(writerLib.validatePost(carousel(CAROUSEL.slides[1] + 1), "instagram", "carousel", "", {}).some((e) => /5-8 slides/.test(e)));
});

test("sections 7 and 13 carry only the rules for this platform and format", () => {
  const li = writerSystem({ business, pick: pickOf("linkedin", "text") });
  assert.match(li, /7\. LINKEDIN TEXT POST REQUIREMENTS/);
  assert.match(li, /Total length: 80-150 words/);
  assert.match(li, /Maximum 12 words/);
  assert.match(li, /No emojis/);
  assert.match(li, /"slides": \[\]/);
  assert.match(li, /slides must always be an empty array/);
  assert.doesNotMatch(li, /link in bio/);
  assert.doesNotMatch(li, /FORMAT is carousel/);

  const ig = writerSystem({ business, pick: pickOf("instagram", "text_image") });
  assert.match(ig, /7\. INSTAGRAM TEXT WITH A PICTURE POST REQUIREMENTS/);
  assert.match(ig, /Total length: 60-150 words/);
  assert.match(ig, /Maximum 10 words/);
  assert.match(ig, /At most 3 emoji/);
  assert.match(ig, /link in bio/);
  assert.match(ig, /do not describe it, mention it/);
  assert.doesNotMatch(ig, /80-150/);

  const car = writerSystem({ business, pick: pickOf("instagram", "carousel") });
  assert.match(car, /7\. INSTAGRAM CAROUSEL POST REQUIREMENTS/);
  assert.match(car, /5 to 8 slides/);
  assert.match(car, /at most 8 words/);
  assert.match(car, /at most 25 words/);
  assert.match(car, /"slides": \[\{"title"/);
  assert.match(car, /must hold every slide/);
  assert.doesNotMatch(car, /slides must always be an empty array/);
});

test("the brand block is filled from the chosen business and no placeholder is left", () => {
  const zed = {
    name: "Zed Dental", kind: "Family dental clinic.", tone_of_voice: "Calm and reassuring.", words_to_use: "gentle, clear",
    words_to_avoid: "painless, cheap", language: "English", description: "A neighbourhood clinic that explains every step.",
  };
  const p = writerSystem({ business: zed, pick: pickOf("linkedin", "text") });
  assert.match(p, /writing on behalf of Zed Dental, a Family dental clinic\./);
  assert.match(p, /Tone of voice: Calm and reassuring$/m);
  assert.match(p, /Preferred vocabulary: gentle, clear$/m);
  assert.match(p, /Words and expressions to avoid: painless, cheap$/m);
  assert.match(p, /Brand positioning: A neighbourhood clinic that explains every step$/m);
  assert.doesNotMatch(p, /ironleaf/i);
  assert.doesNotMatch(p, /\[[A-Z][A-Z ]+\]/);
  assert.doesNotMatch(writerSystem({ business, pick: pickOf("linkedin", "text") }), /\[[A-Z][A-Z ]+\]/);
  assert.match(p, /call the check_post tool/);
});

test("the Writer agent builds its system prompt from the picked platform and format", () => {
  const input = sampleInput();
  const sys = AGENTS.writer.system({ ...input, pick: pickOf("instagram", "carousel"), hooks: [] });
  assert.match(sys, /7\. INSTAGRAM CAROUSEL POST REQUIREMENTS/);
  assert.doesNotMatch(sys, /When PLATFORM is LinkedIn/);
});

test("figures that appear in the offer details are real; invented ones are still refused", () => {
  const kit = { cta_default: "Try it.", proof_points: "", offer_details: "A 30-day free trial. Cancel any time." };
  assert.deepEqual(writerLib.unsourcedFigures("Start with a 30 day trial.", kit), []);
  assert.deepEqual(writerLib.unsourcedFigures("Join 4,000 happy brewers.", kit), ["4,000"]);
});

test("the Critic is shown the CTA and proof points so it does not call real figures invented", () => {
  const input = sampleInput();
  const text = AGENTS.critic.user({ ...input, post: input.post });
  assert.match(text, /CTA we use: .*15% off/);
  assert.match(text, /PROOF POINTS/);
  assert.match(AGENTS.critic.system({ business: input.business, pick: input.pick }), /CTA, in PROOF POINTS or in the offer details is REAL/);
});

test("the Critic prompt names the business, fits the platform and matches the review schema", async () => {
  const { criticSystem } = await import("../lib/agents/critic-prompt.js");
  const { reviewSchema } = await import("../lib/schemas.js");
  const li = criticSystem({ business, pick: pickOf("linkedin", "text") });
  assert.match(li, /draft written for Ironleaf Coffee Roasters/);
  assert.match(li, /80 to 150 words/);
  assert.doesNotMatch(li, /link in bio/);
  const ig = criticSystem({ business, pick: pickOf("instagram", "carousel") });
  assert.match(ig, /5 to 8 slides/);
  assert.match(ig, /link in bio/);
  assert.doesNotMatch(ig, /80 to 150 words/);
  assert.equal(/\[[A-Z][A-Z ]+\]/.test(li), false);
  // the prompt promises at most 6 issues, and the schema must accept exactly that many and no more
  assert.match(li, /at most 6 short problems/);
  const six = { score: 6, verdict: "revise", issues: ["a", "b", "c", "d", "e", "f"], feedback: "x" };
  assert.equal(reviewSchema.safeParse(six).success, true);
  assert.equal(reviewSchema.safeParse({ ...six, issues: [...six.issues, "g"] }).success, false);
  assert.match(li, /"pass" only when the score is 7 or more AND the AUTOMATIC CHECKS found nothing/);
});

test("the Critic agent builds its system prompt from the post being reviewed", () => {
  const input = sampleInput();
  const sys = AGENTS.critic.system({ business: input.business, pick: pickOf("instagram", "text_image") });
  assert.match(sys, /Instagram post/);
  assert.match(sys, /A picture is made separately/);
});

test("the Critic is told the hook and cta copy lines of the body by design, so it never flags them as repeats", async () => {
  const { criticSystem } = await import("../lib/agents/critic-prompt.js");
  const p = criticSystem({ business, pick: pickOf("linkedin", "text") });
  assert.match(p, /"hook" is a copy of the first line of "body"/);
  assert.match(p, /Never say the hook is repeated/);
});

test("an offer term is only flagged as a whole word start: 'autopilot' is fine, 'a pilot program' is not", () => {
  const kit = { cta_default: "Try it.", proof_points: "", offer_details: "A weekly subscription." };
  const check = (body) => writerLib.validatePost({ hook: "Hook words here", body: "Hook words here\n\n" + body, cta: "", slides: Array.from({ length: 5 }, () => ({ title: "Short title", text: "Short text" })) }, "instagram", "carousel", "", kit);
  const filler = "A short caption that stays well within the limits.";
  assert.deepEqual(check(filler + " Most of us run on autopilot at the shop."), []);
  assert.ok(check(filler + " Join our pilot program today.").some((e) => /mentions "pilot"/.test(e)));
  assert.ok(check(filler + " We offer full refunds.").some((e) => /mentions "refund"/.test(e)));
  assert.ok(check(filler + " There is a money-back promise.").some((e) => /mentions "money-back"/.test(e)));
});
