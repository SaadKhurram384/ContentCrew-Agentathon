// Saved businesses, kept in this browser (localStorage). The three built-in samples stay in the code and are read-only.
// A saved business has an id like "biz_..." so it can never be mistaken for a sample (the server always reads a sample from its own copy).
import { SAMPLE_BUSINESSES, getSample } from "./samples.js";
import { DEFAULT_LOGO, cleanLogo, withoutLogo } from "./logo.js";

export const BUSINESSES_KEY = "crew.businesses.v1";
export const MAX_BUSINESSES = 20;
const EVENT = "crew-businesses";

export const DEFAULT_COLORS = { primary: "#0f766e", secondary: "#f1f5f4", accent: "#e0a526" };
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ""));
export const isSavedId = (id) => String(id || "").startsWith("biz_");

const store = () => {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
};
const notify = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
};

// ---------- the form ----------
export const BLANK_FORM = {
  name: "",
  kind: "",
  description: "",
  audience: "",
  tone_of_voice: "Clear, friendly and direct",
  words_to_use: "",
  words_to_avoid: "",
  cta_default: "",
  offer_details: "",
  posts_per_week_linkedin: "2",
  posts_per_week_instagram: "2",
  color_primary: DEFAULT_COLORS.primary,
  color_secondary: DEFAULT_COLORS.secondary,
  color_accent: DEFAULT_COLORS.accent,
  logo: null, // { src, w, h } once a logo was uploaded
  logo_corner: DEFAULT_LOGO.corner,
  logo_size: DEFAULT_LOGO.size,
  logo_badge: DEFAULT_LOGO.badge,
};

export function toForm(b) {
  const c = b?.colors || {};
  return {
    name: b?.name || "",
    kind: b?.kind || "",
    description: b?.description || "",
    audience: b?.audience || "",
    tone_of_voice: b?.tone_of_voice ?? BLANK_FORM.tone_of_voice,
    words_to_use: b?.words_to_use || "",
    words_to_avoid: b?.words_to_avoid || "",
    cta_default: b?.cta_default || "",
    offer_details: b?.offer_details || "",
    posts_per_week_linkedin: String(b?.posts_per_week_linkedin ?? 2),
    posts_per_week_instagram: String(b?.posts_per_week_instagram ?? 2),
    color_primary: isHex(c.primary) ? c.primary : DEFAULT_COLORS.primary,
    color_secondary: isHex(c.secondary) ? c.secondary : DEFAULT_COLORS.secondary,
    color_accent: isHex(c.accent) ? c.accent : DEFAULT_COLORS.accent,
    logo: cleanLogo(b?.logo) ? { src: b.logo.src, w: b.logo.w, h: b.logo.h } : null,
    logo_corner: cleanLogo(b?.logo)?.corner || DEFAULT_LOGO.corner,
    logo_size: cleanLogo(b?.logo)?.size || DEFAULT_LOGO.size,
    logo_badge: cleanLogo(b?.logo)?.badge ?? DEFAULT_LOGO.badge,
  };
}

const DEFAULTS = { language: "English", offer_link: "", proof_points: "", sample_posts: "", linkedin_format_mix: "", instagram_format_mix: "" };

// Turns the form into a business. `base` carries the fields the form does not show (for example a duplicated sample's proof points).
// Returns { value } or { errors: { field: message } }.
export function fromForm(form, base = {}) {
  const t = (v, n) => String(v ?? "").trim().slice(0, n);
  const errors = {};
  const name = t(form.name, 80);
  const description = t(form.description, 1200);
  if (name.length < 2) errors.name = "Give the business a name.";
  if (description.length < 20) errors.description = "Describe what it does in a sentence or two (at least 20 characters).";
  const li = Math.floor(Number(form.posts_per_week_linkedin));
  const ig = Math.floor(Number(form.posts_per_week_instagram));
  const bad = (n) => !Number.isFinite(n) || n < 0 || n > 4;
  if (bad(li) || bad(ig)) errors.posts = "Choose a number from 0 to 4 for each platform.";
  else if (li + ig < 1) errors.posts = "Ask for at least one post.";
  const colors = { primary: form.color_primary, secondary: form.color_secondary, accent: form.color_accent };
  if (!Object.values(colors).every(isHex)) errors.colors = "Pick all three brand colours.";
  if (Object.keys(errors).length) return { errors };
  const kind = t(form.kind, 160) || "Small business";
  const { id, sample, createdAt, updatedAt, ...rest } = base;
  return {
    value: {
      ...DEFAULTS,
      ...rest,
      name,
      kind,
      tagline: t(form.kind, 160),
      description,
      audience: t(form.audience, 400) || "Customers of this business",
      tone_of_voice: t(form.tone_of_voice, 300) || BLANK_FORM.tone_of_voice,
      words_to_use: t(form.words_to_use, 300),
      words_to_avoid: t(form.words_to_avoid, 300),
      cta_default: t(form.cta_default, 200),
      offer_details: t(form.offer_details, 800),
      posts_per_week_linkedin: li,
      posts_per_week_instagram: ig,
      colors,
      // The logo and how to place it. Without a valid logo the key is dropped, so removing one in the form really removes it.
      logo: cleanLogo(form.logo ? { ...form.logo, corner: form.logo_corner, size: form.logo_size, badge: form.logo_badge } : null) || undefined,
    },
  };
}

// ---------- storage ----------
export function parseBusinesses(raw) {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter((b) => b && isSavedId(b.id) && b.name) : [];
  } catch {
    return [];
  }
}

export function subscribeBusinesses(cb) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
export const snapshotBusinesses = () => store()?.getItem(BUSINESSES_KEY) || "";
export const listBusinesses = () => parseBusinesses(snapshotBusinesses()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
export const allBusinesses = () => [...SAMPLE_BUSINESSES, ...listBusinesses()];
export const findBusiness = (id) => getSample(id) || listBusinesses().find((b) => b.id === id) || null;

// A saved week does not carry its own copy of the logo (that would fill the browser's storage); when it is opened, the business's
// current logo is put back, so a logo added or changed later shows on that week's slides too.
export function withCurrentLogo(business) {
  if (!business) return business;
  const live = findBusiness(business.id);
  return live?.logo ? { ...business, logo: live.logo } : withoutLogo(business);
}

// A run page reads its business once and keeps it, so editing the business elsewhere never restarts a run that is going.
// Saving or deleting a business clears its entry so the next run sees the latest version.
const loaded = new Map();
export function loadBusinessOnce(id) {
  if (!loaded.has(id)) loaded.set(id, findBusiness(id) || false);
  return loaded.get(id);
}

const newId = () => `biz_${globalThis.crypto?.randomUUID?.().replace(/-/g, "").slice(0, 16) || Date.now().toString(36)}`;

// Creates or updates one business. Returns { ok: true, business } or { ok: false, reason: "limit" | "storage" | "invalid" }.
export function saveBusiness(business) {
  const ls = store();
  if (!ls) return { ok: false, reason: "storage" };
  if (!business || !business.name || getSample(business.id)) return { ok: false, reason: "invalid" }; // a sample can never be overwritten
  const now = Date.now();
  const all = parseBusinesses(ls.getItem(BUSINESSES_KEY));
  const existing = business.id ? all.find((b) => b.id === business.id) : null;
  if (!existing && all.length >= MAX_BUSINESSES) return { ok: false, reason: "limit" };
  const saved = { ...business, id: existing ? existing.id : newId(), sample: false, createdAt: existing?.createdAt || now, updatedAt: now };
  const next = existing ? all.map((b) => (b.id === saved.id ? saved : b)) : [saved, ...all];
  try {
    ls.setItem(BUSINESSES_KEY, JSON.stringify(next));
  } catch {
    return { ok: false, reason: "storage" };
  }
  loaded.delete(saved.id);
  notify();
  return { ok: true, business: saved };
}

export function deleteBusiness(id) {
  const ls = store();
  if (!ls || !isSavedId(id)) return;
  ls.setItem(BUSINESSES_KEY, JSON.stringify(parseBusinesses(ls.getItem(BUSINESSES_KEY)).filter((b) => b.id !== id)));
  loaded.delete(id);
  notify();
}

// A saved copy of any business (a sample or a saved one), ready to edit.
export function duplicateBusiness(source) {
  const { id, sample, createdAt, updatedAt, ...rest } = source;
  return saveBusiness({ ...rest, name: `${String(source.name).slice(0, 72)} (copy)` });
}

