// The four M1 agents: Planner, Researcher, Strategist, Writer. Each one is a plain definition for runAgent().
import { criticSystem } from "./critic-prompt.js";
import { writerSystem } from "./writer-prompt.js";
import { STRATEGIST_SYSTEM } from "./strategist-prompt.js";
import { RESEARCHER_SYSTEM } from "./researcher-prompt.js";
import { PLANNER_SYSTEM } from "./planner-prompt.js";
import { designerSystem } from "./designer-prompt.js";
import { MAX_PROMPT } from "../image-rules.js";
import { planSchema, briefSchema, anglesSchema, postSchema, reviewSchema, designSchema, PILLARS, HOOKS, FORMATS } from "../schemas.js";
import { cleanHashtags, HASHTAG_LIMITS } from "../hashtags.js";
import { angles as anglesLib, picker, writer as writerLib } from "../carried/index.js";
import { WEB_TOOLS, REAL_SEARCH_SOURCES } from "../tools/web.js";

const JSON_ONLY = "Reply with ONLY one JSON object, no commentary and no code fences.";

export const brandOf = (b) => ({
  tone_of_voice: b.tone_of_voice,
  words_to_use: b.words_to_use,
  words_to_avoid: b.words_to_avoid,
  cta_default: b.cta_default,
  offer_link: b.offer_link,
  proof_points: b.proof_points,
  offer_details: b.offer_details,
  sample_posts: b.sample_posts,
});

const businessText = (b) =>
  [
    `Business: ${b.name} (${b.kind}).`,
    `What it does: ${b.description}`,
    `Audience: ${b.audience}`,
    `Offer: ${b.offer_details || "(none listed)"}`,
    `Tone: ${b.tone_of_voice}`,
  ].join("\n");

// What the person asked for this week (date, focus, post counts) and what earlier weeks already covered. Both are optional:
// the server cleans them first (see prepareInput), so only valid values get here.
const weekText = (input) => {
  const r = input.request;
  if (!r) return "";
  return [r.weekStart ? `Week starting ${r.weekStart}.` : "", r.focus ? `The owner's focus for this week: ${r.focus}` : ""].filter(Boolean).join(" ");
};
const avoidText = (input) =>
  input.avoid?.length ? `Topics already covered in recent weeks (do not repeat them or lightly rephrase them): ${input.avoid.join("; ")}.` : "";
const withExtra = (text, ...extra) => [text, ...extra.filter(Boolean)].join("\n");

// ---------------- Planner ----------------
const planner = {
  name: "planner",
  tier: "reasoning",
  maxTokens: 1200,
  step: ({ business }) => `Planning this week's content for ${business.name}`,
  system: () => PLANNER_SYSTEM,
  user: (input) => {
    const { business, request } = input;
    const li = request?.linkedin ?? business.posts_per_week_linkedin;
    const ig = request?.instagram ?? business.posts_per_week_instagram;
    return withExtra(`${businessText(business)}\nRequested posts this week: LinkedIn ${li}, Instagram ${ig}.`, weekText(input), avoidText(input));
  },
  schema: planSchema,
  finalize: (p, { business, request }) => {
    const clamp = (n, d) => Math.max(0, Math.min(4, Number.isFinite(n) ? n : d));
    // When the person chose the numbers on the plan screen, those numbers are used as they are.
    return {
      ...p,
      posts_linkedin: request ? request.linkedin : clamp(p.posts_linkedin, business.posts_per_week_linkedin),
      posts_instagram: request ? request.instagram : clamp(p.posts_instagram, business.posts_per_week_instagram),
    };
  },
};

// ---------------- Researcher ----------------
const researcher = {
  name: "researcher",
  tier: "reasoning",
  maxTokens: 3000,
  maxToolCalls: 6,
  minToolCalls: 2,
  step: ({ plan }) => `Researching ${plan.questions.length} questions on the public web`,
  // Remembers every real page the tools returned (per run, on the input object), so sources can never be invented.
  tools: (input) => {
    const seen = (input._seen = new Map());
    const note = (title, url, source) => url && !seen.has(url) && seen.set(url, { title: String(title || url).slice(0, 120), url, source });
    return WEB_TOOLS.map((t) => ({
      ...t,
      run: async (args) => {
        const out = await t.run(args);
        for (const r of out?.results || []) note(r.title, r.url, out.source);
        if (out?.text) note(out.title, out.url, "page");
        return out;
      },
    }));
  },
  system: () => RESEARCHER_SYSTEM,
  user: (input) => {
    const { business, plan } = input;
    return withExtra(`${businessText(business)}\n\nGoals: ${plan.goals.join("; ")}\nQuestions to answer:\n- ${plan.questions.join("\n- ")}`, weekText(input));
  },
  schema: briefSchema,
  // Sources are the real pages the tools returned: the ones the model cited that were really seen, then any others seen.
  finalize: (brief, input) => {
    const seen = input._seen || new Map();
    const cited = brief.sources.filter((x) => seen.has(x.url));
    // Cited pages are kept. Pages the model did not cite are added only when they came from a real web search (Jina or Tavily); Wikipedia matches are too loose to show as sources unasked.
    const rest = [...seen.values()].filter((x) => REAL_SEARCH_SOURCES.includes(x.source) && !cited.some((c) => c.url === x.url));
    return { ...brief, sources: [...cited, ...rest].slice(0, 5) };
  },
};

// ---------------- Strategist ----------------
const IDEA_COUNT = 12;
const rulesFor = () => anglesLib.computeRules(IDEA_COUNT, 0, IDEA_COUNT);

// An idea's topic, summary and pain become the Writer's brief, so a banned word or an invented figure there ("Why 85% of
// subscribers never go back") would flow into the post. This lists them, for the idea check and for the run's warnings.
const wholeWord = (word) => new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu");
export function ideaProblems(angles, business) {
  const kit = brandOf(business || {});
  const banned = String(business?.words_to_avoid || "").split(/[,;\n]/).map((w) => w.trim()).filter(Boolean);
  const out = [];
  for (const a of Array.isArray(angles) ? angles : []) {
    const text = [a?.topic, a?.angle_summary, a?.target_pain].filter(Boolean).join(" ");
    const label = `"${String(a?.topic || "").slice(0, 60)}"`;
    const figures = writerLib.unsourcedFigures(text, kit);
    if (figures.length) out.push(`${label} contains ${figures.map((f) => `"${f}"`).join(", ")}, which is not in the brand's proof points or offer details: remove the figure`);
    for (const w of banned) if (wholeWord(w).test(text)) out.push(`${label} uses the avoided word "${w}": rephrase it`);
  }
  return out;
}

const strategist = {
  name: "strategist",
  tier: "reasoning",
  maxTokens: 3500,
  maxToolCalls: 4,
  minToolCalls: 1,
  nudgeStep: "It skipped the idea check; asking it to run check_angles first.",
  nudgeText: "Call check_angles with your 12 ideas first, fix every problem it lists, then give your answer.",
  step: () => "Turning the research into a bank of post ideas",
  tools: (input) => [
    {
      name: "check_angles",
      description: "Check your list of ideas against the rules (valid values, no duplicate topics, no topic already covered in recent weeks, no avoided words, no invented figures, pillar and format mix). Returns the problems to fix.",
      parameters: { type: "object", properties: { angles: { type: "array", items: { type: "object" } } }, required: ["angles"] },
      run: ({ angles }) => {
        const v = anglesLib.validateAngles(angles, rulesFor(), input?.avoid || []);
        const errors = [...ideaProblems(angles, input?.business), ...v.errors];
        return { ok: errors.length === 0, valid: v.angles.length, errors: errors.slice(0, 10) };
      },
    },
  ],
  system: () => STRATEGIST_SYSTEM,
  user: (input) => {
    const { business, plan, brief } = input;
    return withExtra(
      `${businessText(business)}\nGoals: ${plan.goals.join("; ")}\nFavour pillars: ${plan.favour_pillars.join(", ") || "none in particular"}`,
      `Keep these words out of every topic and summary: ${business.words_to_avoid || "(none listed)"}. Put a number or statistic in an idea only if it appears in the brand's proof points or offer details (proof points: ${String(business.proof_points || "").trim() || "none, so use no figures"}).`,
      weekText(input),
      avoidText(input),
      `\nRESEARCH:\n${JSON.stringify({ audience: brief.audience, icp: brief.icp, competitors: brief.competitors, what_gets_shared: brief.what_gets_shared })}`,
    );
  },
  schema: anglesSchema,
  finalize: (parsed, { business, plan, avoid }) => {
    const v = anglesLib.validateAngles(parsed.angles, rulesFor(), avoid || []);
    const bank = v.angles.map((a, i) => ({ ...a, angle_id: `A${i + 1}`, status: "unused" }));
    const sel = picker.pickAngles(bank, [], {
      posts_per_week_linkedin: plan.posts_linkedin,
      posts_per_week_instagram: plan.posts_instagram,
      linkedin_format_mix: business.linkedin_format_mix,
      instagram_format_mix: business.instagram_format_mix,
    });
    if (!sel.picks.length) throw new Error("The ideas were not usable; none could be picked for this week.");
    return { angles: bank, picks: sel.picks, warnings: [...ideaProblems(parsed.angles, business), ...v.errors, ...sel.warnings].slice(0, 10), dropped: v.dropped };
  },
};

// ---------------- Writer ----------------
const writerCtx = (b) => ({ role_name: b.name, type: b.kind, language: b.language || "English" });
const writerBase = (brief) => ({
  icp_json: JSON.stringify({ audience: brief.audience, icp: brief.icp }),
  virality_json: JSON.stringify(brief.what_gets_shared),
});

const writer = {
  name: "writer",
  tier: "reasoning",
  maxTokens: 2200,
  maxToolCalls: 3,
  step: ({ pick, feedback }) => `${feedback ? "Rewriting" : "Drafting"} a ${pick.platform} ${pick.angle.format.replace("_", " ")} post: ${pick.angle.topic}`,
  tools: ({ business, pick }) => [
    {
      name: "check_post",
      description: "Check your draft post against the writing rules (length, hook, hashtags, invented figures, slide limits). Returns the problems to fix.",
      parameters: {
        type: "object",
        properties: {
          hook: { type: "string" },
          body: { type: "string" },
          cta: { type: "string" },
          slides: { type: "array", items: { type: "object", properties: { title: { type: "string" }, text: { type: "string" } } } },
        },
        required: ["body"],
      },
      run: (draft) => {
        const post = writerLib.normalizePost(draft, pick.angle.format);
        const r = writerLib.repairAndCheck(post, pick.platform, pick.angle.format, business.words_to_avoid, brandOf(business));
        return { ok: r.errors.length === 0, errors: r.errors };
      },
    },
  ],
  system: ({ business, pick }) => writerSystem({ business, pick }),
  user: ({ business, brief, pick, hooks, previous, feedback }) => {
    const base = writerLib.writerPrompt(pick, writerCtx(business), writerBase(brief), brandOf(business), hooks || []).user;
    if (!feedback) return base;
    return [
      base,
      "",
      "REVISION: a reviewer rejected your previous draft. Keep the same angle and platform. Fix exactly what the feedback says; if the feedback is vague, change the hook and structure substantially.",
      "PREVIOUS DRAFT: " + JSON.stringify(previous || {}),
      "FEEDBACK: " + String(feedback).slice(0, 800),
    ].join("\n");
  },
  schema: postSchema,
  finalize: (raw, { business, pick }) => {
    const post = writerLib.normalizePost(raw, pick.angle.format);
    const r = writerLib.repairAndCheck(post, pick.platform, pick.angle.format, business.words_to_avoid, brandOf(business));
    return {
      platform: pick.platform,
      format: pick.angle.format,
      angle_id: pick.angle.angle_id,
      pillar: pick.angle.pillar,
      hook_type: pick.angle.hook_type,
      topic: pick.angle.topic,
      post: r.post,
      issues: r.errors,
      fixes: r.fixes,
    };
  },
};

// ---------------- Brand Critic ----------------
// The code checks run first (length, hook, hashtags, invented figures, slide limits) and their findings are handed
// to the critic, then enforced again in finalize: a post that breaks a hard rule can never pass.
const hardErrors = (business, pick, post) => writerLib.validatePost(post, pick.platform, pick.angle.format, business.words_to_avoid, brandOf(business));

const critic = {
  name: "critic",
  tier: "fast",
  maxTokens: 1500,
  maxToolCalls: 0,
  step: ({ pick }) => `Reviewing the ${pick.platform} post: ${pick.angle.topic}`,
  system: ({ business, pick }) => criticSystem({ business, pick }),
  user: ({ business, brief, pick, post }) => {
    const errors = hardErrors(business, pick, post);
    return [
      businessText(business),
      `Brand voice: ${business.tone_of_voice}. Words to use: ${business.words_to_use || "(none)"}. Never use: ${business.words_to_avoid || "(none)"}.`,
      `Customer pains from the research: ${(brief.audience?.pains || []).join("; ")}`,
      `CTA we use: ${[business.cta_default, business.offer_link].filter(Boolean).join(" ") || "(none)"}`,
      `PROOF POINTS (the only statistics that are real): ${String(business.proof_points || "").trim().split(String.fromCharCode(10)).join(" | ") || "(none)"}`,
      `PLATFORM: ${pick.platform}   FORMAT: ${pick.angle.format}   IDEA: ${pick.angle.topic} (${pick.angle.pillar}, ${pick.angle.hook_type} hook)`,
      `AUTOMATIC CHECKS: ${errors.length ? errors.join("; ") : "all passed"}`,
      "DRAFT:",
      JSON.stringify(post),
    ].join("\n");
  },
  schema: reviewSchema,
  finalize: (review, { business, pick, post }) => {
    const errors = hardErrors(business, pick, post);
    const revise = errors.length > 0 || review.score < 7 || review.verdict === "revise";
    return {
      score: errors.length ? Math.min(review.score, 6) : review.score,
      verdict: revise ? "revise" : "pass",
      issues: [...errors, ...review.issues].slice(0, 8),
      feedback: revise ? [errors.length ? `Fix: ${errors.join("; ")}.` : "", review.feedback].filter(Boolean).join(" ") : "",
    };
  },
};

// ---------------- Designer ----------------
// Runs on one approved post: picks the hashtags, describes the picture, and writes the alt text.
// The slides themselves are drawn in the browser from the post's own slide text, so they cost no model call.
const designer = {
  name: "designer",
  tier: "fast",
  maxTokens: 1600, // room for the answer even if the model starts to think out loud
  maxToolCalls: 0,
  step: ({ pick }) => `Designing the visuals for the ${pick.platform} post: ${pick.angle.topic}`,
  system: ({ pick }) => {
    const [lo, hi] = HASHTAG_LIMITS[pick.platform] || [3, 5];
    return designerSystem(pick.platform, lo, hi);
  },
  user: ({ business, pick, post }) =>
    [
      businessText(business),
      `Brand colours: ${Object.values(business.colors || {}).join(", ") || "not specified"}.`,
      `PLATFORM: ${pick.platform}   FORMAT: ${pick.angle.format}   TOPIC: ${pick.angle.topic}`,
      `POST: ${post.body}`,
      "Reply with ONLY the JSON object. Do your thinking silently: write no analysis, no notes and no text before or after the JSON.",
    ].join("\n"),
  schema: designSchema,
  finalize: (d, { pick }) => ({
    image_prompt: d.image_prompt.slice(0, MAX_PROMPT),
    alt_text: d.alt_text.slice(0, 300),
    hashtags: cleanHashtags(d.hashtags, pick.platform),
  }),
};

export const AGENTS = { planner, researcher, strategist, writer, critic, designer };
export const AGENT_ORDER = ["planner", "researcher", "strategist", "writer", "critic"];
