// Output shapes of the agents, checked with Zod. An agent's JSON that fails these gets one repair attempt.
import { z } from "zod";

const text = z.string().trim().min(1);
const list = (min = 1, max = 12) => z.array(text).min(min).max(max);

export const PILLARS = ["Education", "Proof", "Opinion", "Behind-the-Scenes", "Story", "Offer"];
export const HOOKS = ["Question", "Stat", "Contrarian", "Mistake", "List", "Story", "How-to", "Myth-bust"];
export const FORMATS = ["text", "text_image", "carousel"];

export const planSchema = z.object({
  goals: list(1, 4),
  questions: list(3, 6),
  favour_pillars: z.array(z.enum(PILLARS)).max(3).default([]),
  posts_linkedin: z.coerce.number().int().min(0).max(4).optional(),
  posts_instagram: z.coerce.number().int().min(0).max(4).optional(),
});

export const briefSchema = z.object({
  audience: z.object({ pains: list(2, 6), desires: list(2, 6), objections: z.array(text).max(6).default([]) }),
  icp: z.object({ summary: text, roles: list(1, 4), triggers: list(1, 5) }),
  competitors: z.array(z.object({ name: text, what_they_post: text, gap: text })).min(1).max(5),
  what_gets_shared: z.object({ linkedin: list(2, 6), instagram: list(2, 6) }),
  sources: z.array(z.object({ title: text, url: z.string().trim().url() })).max(10).default([]),
});

export const angleSchema = z.object({
  pillar: text,
  hook_type: text,
  topic: text,
  angle_summary: text,
  target_pain: text,
  platform_fit: text,
  format: text,
});
export const anglesSchema = z.object({ angles: z.array(angleSchema).min(4).max(24) });

export const postSchema = z.object({
  hook: z.string().default(""),
  body: text,
  cta: z.string().default(""),
  slides: z.array(z.object({ title: z.string().default(""), text: z.string().default("") })).default([]),
});

export const reviewSchema = z.object({
  score: z.coerce.number().min(1).max(10),
  verdict: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.enum(["pass", "revise"])),
  issues: z.array(text).max(6).default([]),
  feedback: z.string().default(""),
});

export const designSchema = z.object({
  image_prompt: text,
  alt_text: z.string().default(""),
  hashtags: z.array(z.string()).max(30).default([]),
});

export const SCHEMAS = { planner: planSchema, researcher: briefSchema, strategist: anglesSchema, writer: postSchema, critic: reviewSchema, designer: designSchema };

export function schemaErrors(error) {
  return error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).slice(0, 8);
}
