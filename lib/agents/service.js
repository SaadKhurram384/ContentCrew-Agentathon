// Runs one named agent for the API route and reports everything as events. Kept separate from the route so tests can call it.
import { createCrewLlm, LlmError } from "../llm.js";
import { AGENTS, brandOf } from "./definitions.js";
import { writer as writerLib } from "../carried/index.js";
import { runAgent } from "./run-agent.js";
import { getSample } from "../samples.js";
import { cleanPlan, cleanList } from "../plan.js";

const MAX_TEXT = 4000;

// Only valid #rrggbb colours get through; anything else is dropped (slides fall back to safe defaults).
const HEX = /^#[0-9a-f]{6}$/i;
const cleanColors = (c) => Object.fromEntries(["primary", "secondary", "accent"].filter((k) => HEX.test(String(c?.[k] ?? ""))).map((k) => [k, String(c[k])]));

// The browser sends the business back with each call (no database). Only known fields are kept, and long text is cut.
export function cleanBusiness(raw) {
  if (!raw || typeof raw !== "object") return null;
  const sample = raw.id ? getSample(raw.id) : null;
  if (sample) return sample; // a sample business is always taken from the server copy
  const s = (v, n = 600) => String(v ?? "").trim().slice(0, n);
  const n = (v, d) => Math.max(0, Math.min(4, Number.isFinite(Number(v)) ? Math.floor(Number(v)) : d));
  if (!s(raw.name) || !s(raw.description)) return null;
  return {
    id: "custom",
    name: s(raw.name, 80),
    kind: s(raw.kind, 160),
    description: s(raw.description, MAX_TEXT),
    audience: s(raw.audience, 400),
    language: s(raw.language, 40) || "English",
    tone_of_voice: s(raw.tone_of_voice, 300),
    words_to_use: s(raw.words_to_use, 300),
    words_to_avoid: s(raw.words_to_avoid, 300),
    cta_default: s(raw.cta_default, 200),
    offer_link: s(raw.offer_link, 200),
    proof_points: s(raw.proof_points, 800),
    offer_details: s(raw.offer_details, 800),
    sample_posts: s(raw.sample_posts, 800),
    posts_per_week_linkedin: n(raw.posts_per_week_linkedin, 2),
    posts_per_week_instagram: n(raw.posts_per_week_instagram, 2),
    linkedin_format_mix: s(raw.linkedin_format_mix, 80),
    instagram_format_mix: s(raw.instagram_format_mix, 80),
    colors: cleanColors(raw.colors),
    sample: false,
  };
}

const HAS = {
  planner: (i) => i.business,
  researcher: (i) => i.business && i.plan?.questions,
  strategist: (i) => i.business && i.plan?.goals && i.brief?.audience,
  writer: (i) => i.business && i.brief?.audience && i.pick?.angle?.topic && i.pick?.platform,
  critic: (i) => i.business && i.brief?.audience && i.pick?.angle?.topic && i.pick?.platform && i.post?.body,
  designer: (i) => i.business && i.pick?.angle?.topic && i.pick?.platform && i.post?.body,
};

export function prepareInput(name, raw) {
  const def = AGENTS[name];
  if (!def) return { error: `There is no agent called "${name}".`, status: 404 };
  const input = { ...raw, business: cleanBusiness(raw?.business) };
  if (!HAS[name](input)) return { error: `Missing input for the ${name} agent.`, status: 400 };
  // The week the person planned (date, focus, post counts) and the topics to steer away from: cleaned, never trusted as sent.
  if (raw?.request) input.request = cleanPlan(raw.request, input.business);
  else delete input.request;
  delete input.mode; // the free-mode switch is for the server's provider choice, not something an agent sees
  if (name === "strategist") input.avoid = cleanList(raw?.avoid, 80, 160); // the topics already in the idea bank
  else delete input.avoid;
  if (name === "writer") {
    input.hooks = Array.isArray(raw.hooks) ? raw.hooks.slice(0, 12).map((h) => String(h).slice(0, 200)) : [];
    if (raw.feedback) input.feedback = String(raw.feedback).slice(0, 800);
  }
  return { def, input };
}

// Emits events through onEvent and resolves with the final { output, usage }. Never throws; failures become an error event.
export async function serveAgent(name, rawInput, onEvent, env = process.env, llmOverride) {
  const prepared = prepareInput(name, rawInput);
  if (prepared.error) {
    onEvent({ t: "error", agent: name, message: prepared.error });
    return null;
  }
  try {
    // The browser's free-mode switch: "free" uses the free Gemini models instead of the server's main provider.
    const llm = llmOverride || createCrewLlm(env, rawInput?.mode === "free" ? "free" : "main");
    const started = Date.now();
    const result = await runAgent(prepared.def, prepared.input, { llm, onEvent: (ev) => ev.t !== "text" && onEvent(ev) });
    onEvent({
      t: "done",
      agent: name,
      output: result.output,
      usage: result.usage,
      provider: result.provider,
      model: result.model,
      // How the agent ran, for the inspector: time, tool calls, and whether it was sent back or the backup provider answered.
      ms: Date.now() - started,
      toolCalls: result.toolCalls,
      nudged: result.nudged,
      repaired: result.repaired,
      fellBackFrom: result.fellBackFrom || null,
    });
    return result;
  } catch (e) {
    const message = e instanceof LlmError ? e.message : `The ${name} agent hit a problem: ${e.message}`;
    onEvent({ t: "error", agent: name, message, retryable: Boolean(e.retryable) });
    return null;
  }
}

// Checks a post a person edited by hand with the same rules the Writer and Critic use. No model call, so it is free.
export function checkDraft(raw) {
  const business = cleanBusiness(raw?.business);
  const platform = raw?.platform;
  const format = raw?.format;
  if (!business || !["linkedin", "instagram"].includes(platform) || !["text", "text_image", "carousel"].includes(format)) {
    return { error: "Missing business, platform or format.", status: 400 };
  }
  const p = raw.post || {};
  const slides = Array.isArray(p.slides) ? p.slides.slice(0, 12).map((s) => ({ title: String(s?.title ?? "").slice(0, 200), text: String(s?.text ?? "").slice(0, 400) })) : [];
  const draft = writerLib.normalizePost({ hook: String(p.hook ?? "").slice(0, 300), body: String(p.body ?? "").slice(0, 4000), cta: String(p.cta ?? "").slice(0, 400), slides }, format);
  const r = writerLib.repairAndCheck(draft, platform, format, business.words_to_avoid, brandOf(business));
  return { post: r.post, issues: r.errors, fixes: r.fixes };
}
