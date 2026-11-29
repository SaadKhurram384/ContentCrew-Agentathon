// The idea bank: a stock of post ideas ("angles") kept for each business, built once from one round of research and then used
// week after week. Each idea is unused, used or skipped. A week picks its ideas from the unused ones, so nothing repeats and
// the research and the Strategist do not have to run again. Kept in this browser (localStorage), like businesses and weeks.
import { angles as anglesLib, picker } from "./carried/index.js";

export const BANKS_KEY = "crew.banks.v1";
export const BANK_TARGET = 40; // about ten weeks of content at four posts a week
export const BANK_BATCH = 12; // ideas the Strategist makes in one call; a bigger answer would be slow and drift
export const MAX_BATCHES = 6;
export const MAX_IDEAS = 120;
export const LOW_UNUSED = 4; // when fewer than this many ideas would be left over, a week tops the bank up first
const EVENT = "crew-banks";

const store = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
};
const notify = () => typeof window !== "undefined" && window.dispatchEvent(new Event(EVENT));

// ---------- storage: one bank per business, in one object ----------
export function parseBanks(raw) {
  try {
    const o = JSON.parse(raw || "{}");
    return o && typeof o === "object" && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}
export function subscribeBanks(cb) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
export const snapshotBanks = () => store()?.getItem(BANKS_KEY) || "";
export const getBank = (businessId) => parseBanks(snapshotBanks())[businessId] || null;

export function saveBank(bank) {
  const ls = store();
  if (!ls || !bank?.businessId) return { ok: false };
  const all = parseBanks(ls.getItem(BANKS_KEY));
  all[bank.businessId] = { ...bank, updatedAt: Date.now() };
  try {
    ls.setItem(BANKS_KEY, JSON.stringify(all));
  } catch {
    return { ok: false };
  }
  notify();
  return { ok: true };
}
export function deleteBank(businessId) {
  const ls = store();
  if (!ls) return;
  const all = parseBanks(ls.getItem(BANKS_KEY));
  delete all[businessId];
  ls.setItem(BANKS_KEY, JSON.stringify(all));
  notify();
}

// ---------- the bank itself: pure functions that return a new bank ----------
export const emptyBank = (businessId, now = Date.now()) => ({ businessId, createdAt: now, updatedAt: now, researchedAt: 0, plan: null, brief: null, angles: [] });

const idNumber = (id) => Number(String(id).replace(/\D/g, "")) || 0;
export const nextIdNumber = (bank) => bank.angles.reduce((m, a) => Math.max(m, idNumber(a.angle_id)), 0) + 1;

const IDEA_FIELDS = ["pillar", "hook_type", "topic", "angle_summary", "target_pain", "platform_fit", "format"];
const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

// Gives new ideas their ids and status. Returns the ideas that were really new (not repeats of a topic already in the bank).
export function prepareIdeas(bank, ideas, { source = "research", now = Date.now() } = {}) {
  const seen = new Set(bank.angles.map((a) => anglesLib.normTopic(a.topic)));
  let n = nextIdNumber(bank);
  const out = [];
  for (const raw of Array.isArray(ideas) ? ideas : []) {
    const topic = clean(raw?.topic);
    const key = anglesLib.normTopic(topic);
    if (!topic || !key || seen.has(key) || bank.angles.length + out.length >= MAX_IDEAS) continue;
    seen.add(key);
    const idea = Object.fromEntries(IDEA_FIELDS.map((f) => [f, clean(raw[f])]));
    out.push({ ...idea, topic, angle_id: `A${n++}`, status: "unused", times_used: 0, source, created_at: new Date(now).toISOString() });
  }
  return out;
}

export function addIdeas(bank, ideas, options) {
  const added = prepareIdeas(bank, ideas, options);
  return { bank: { ...bank, angles: [...bank.angles, ...added], updatedAt: options?.now ?? Date.now() }, added };
}

// What the research found: kept with the bank so every week can use the same audience picture.
export const withResearch = (bank, { plan, brief, now = Date.now() }) => ({ ...bank, plan, brief, researchedAt: now, updatedAt: now });

const patch = (bank, id, change) => ({ ...bank, angles: bank.angles.map((a) => (a.angle_id === id ? { ...a, ...change } : a)) });

export function markUsed(bank, ids, runId, now = Date.now()) {
  const set = new Set(ids);
  return {
    ...bank,
    angles: bank.angles.map((a) => (set.has(a.angle_id) && a.status !== "used" ? { ...a, status: "used", used_in: runId, used_at: now, times_used: (a.times_used || 0) + 1 } : a)),
  };
}
// "unused" brings a used or skipped idea back; "skipped" keeps it in the bank but out of the picks.
export const setStatus = (bank, id, status) => patch(bank, id, status === "unused" ? { status, used_in: undefined, used_at: undefined } : { status });
export const removeIdea = (bank, id) => ({ ...bank, angles: bank.angles.filter((a) => a.angle_id !== id) });

export function bankStats(bank) {
  const count = (s) => (bank?.angles || []).filter((a) => a.status === s).length;
  return { total: bank?.angles?.length || 0, unused: count("unused"), used: count("used"), skipped: count("skipped") };
}

// How long ago the research was done, in whole days (null when it never was).
export const researchAgeDays = (bank, now = Date.now()) => (bank?.researchedAt ? Math.max(0, Math.floor((now - bank.researchedAt) / 86_400_000)) : null);

// ---------- picking a week's ideas ----------
const STOP = new Set("this that with from have will your what when into more about week make want need like just than then them they their there these those been being over under again also very much some such only most each both".split(" "));
const words = (s) => new Set((String(s || "").toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter((w) => !STOP.has(w)));

// How well an idea fits the week's focus: the number of focus words its topic, summary or pain share.
export function focusPriority(idea, focus) {
  const f = words(focus);
  if (!f.size) return 0;
  const own = words(`${idea.topic} ${idea.angle_summary} ${idea.target_pain}`);
  let n = 0;
  for (const w of f) if (own.has(w)) n += 1;
  return n;
}

// A copy of the ideas with a priority: focus words they share, plus a boost for the ones just made for this focus.
export const prioritize = (angles, focus, freshIds = []) => angles.map((a) => ({ ...a, priority: focusPriority(a, focus) + (freshIds.includes(a.angle_id) ? 5 : 0) }));

// The used ideas, newest first, in the shape the picker uses to rotate pillars.
export const recentFromBank = (bank) => bank.angles.filter((a) => a.status === "used").sort((a, b) => (b.used_at || 0) - (a.used_at || 0)).map((a) => ({ pillar: a.pillar }));

// Should the week add ideas before picking? When there is a focus to serve, or the bank would be nearly empty afterwards.
export const needsTopUp = (bank, posts, focus) => Boolean(clean(focus)) || bankStats(bank).unused < posts + LOW_UNUSED;

// The week's picks from the unused ideas: { picks: [{ platform, angle }], shortage, remaining_unused, warnings, ... }.
export function pickWeek(bank, { linkedin, instagram, focus = "", freshIds = [], business = {} }) {
  return picker.pickAngles(prioritize(bank.angles, focus, freshIds), recentFromBank(bank), {
    posts_per_week_linkedin: linkedin,
    posts_per_week_instagram: instagram,
    linkedin_format_mix: business.linkedin_format_mix,
    instagram_format_mix: business.instagram_format_mix,
    angle_low_watermark: LOW_UNUSED,
  });
}
