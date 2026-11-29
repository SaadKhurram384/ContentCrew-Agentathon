// What a person chooses on the "Plan next week" screen. cleanPlan is shared by the page and the server, so the same limits
// apply on both sides. The plan is handed to the run page through sessionStorage (it can hold free text, so not the address).
import { defaultWeekStart, parseIso } from "./weeks.js";

export const PLAN_LIMITS = { focus: 300, perPlatform: 4, total: 6 };
const KEY = (id) => `crew.plan.${id}`;

const whole = (v) => (Number.isFinite(Number(v)) && String(v ?? "").trim() !== "" ? Math.floor(Number(v)) : null);
const clampCount = (v, fallback) => {
  const n = whole(v);
  return Math.max(0, Math.min(PLAN_LIMITS.perPlatform, n === null ? fallback : n));
};

// Anything goes in, a valid plan comes out: a real date, tidy focus text and post counts that respect the limits.
export function cleanPlan(raw, business = {}, now = new Date()) {
  const r = raw && typeof raw === "object" ? raw : {};
  const defaultLi = clampCount(business.posts_per_week_linkedin, 2);
  const defaultIg = clampCount(business.posts_per_week_instagram, 2);
  const linkedin = clampCount(r.linkedin, defaultLi);
  let instagram = clampCount(r.instagram, defaultIg);
  if (linkedin + instagram > PLAN_LIMITS.total) instagram = Math.max(0, PLAN_LIMITS.total - linkedin);
  return {
    weekStart: parseIso(r.weekStart) ? r.weekStart : defaultWeekStart(now),
    focus: String(r.focus ?? "").replace(/\s+/g, " ").trim().slice(0, PLAN_LIMITS.focus),
    linkedin,
    instagram,
  };
}

// A plain-words problem with a plan, or "" when it can run.
export function planProblem(plan) {
  if (plan.linkedin + plan.instagram < 1) return "Choose at least one post.";
  if (plan.linkedin + plan.instagram > PLAN_LIMITS.total) return `A week can have at most ${PLAN_LIMITS.total} posts.`;
  return "";
}

// A list of short strings from untrusted input (topics and hooks to avoid).
export function cleanList(raw, max = 30, each = 140) {
  return Array.isArray(raw) ? raw.map((s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, each)).filter(Boolean).slice(0, max) : [];
}

// ---- hand-off from the plan screen to the run page (this browser tab only) ----
const session = () => {
  try {
    return globalThis.sessionStorage || null;
  } catch {
    return null;
  }
};

export function savePlanHandoff(runId, plan) {
  try {
    session()?.setItem(KEY(runId), JSON.stringify(plan));
  } catch {
    /* the run then starts with the business's own defaults */
  }
}

export function readPlanHandoff(runId) {
  try {
    const raw = session()?.getItem(KEY(runId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// A fresh id for a planned run.
export const newRunId = () => globalThis.crypto?.randomUUID?.() || `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
