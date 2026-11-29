// Picture generation for posts, server side. Providers are tried in the order of IMAGE_PROVIDERS (default: pollinations).
//   pollinations: free, no key (image.pollinations.ai). Its old address ignores the model setting and always serves one small
//                 model (Sana) with a "pollinations.ai" mark in the bottom-right corner, so the card crops that corner off.
//   cloudflare:   Cloudflare Workers AI, FLUX.1 schnell: much better pictures, free for 10,000 neurons a day (a few hundred
//                 pictures) with a free Cloudflare account. Needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.
//   gemini:       Gemini image models. These are paid-only on a free Google key, so it is off unless you list it.
//   elevenlabs:   ElevenLabs Image & Video API (ELEVENLABS_API_KEY; needs a Pro plan or above and the Flows permission).
//                 Pictures use the workspace's credits, so it is off unless you list it, for example IMAGE_PROVIDERS=elevenlabs,pollinations.
// The page always has a fallback (a card drawn in the brand colours), so a failed picture never blocks a post.
import { NO_TEXT, MAX_PROMPT } from "./image-rules.js";

export { NO_TEXT };
// A function response may be at most 4.5 MB on Vercel and the picture travels as base64 (a third larger), so cap the raw size.
const MAX_BYTES = 3_000_000;

export class ImageError extends Error {}

const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const toBase64 = (buf) => Buffer.from(buf).toString("base64");

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GIVE_UP_AFTER_MS = 75_000;

// The free service allows one picture every 45 seconds per address and says how long to wait (Retry-After). When it does,
// wait that long and ask again, within a time budget, rather than failing.
async function pollinations({ prompt, width, height }, env, f, sleep = defaultSleep) {
  let lastError = "no answer";
  const started = Date.now();
  for (let attempt = 0; attempt < 5 && Date.now() - started < GIVE_UP_AFTER_MS; attempt++) {
    const seed = Math.floor(Math.random() * 1_000_000);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&nologo=true&private=true&model=flux&seed=${seed}`;
    try {
      const r = await f(url, { signal: AbortSignal.timeout(40_000), headers: { "User-Agent": "ContentCrew/1.0 (hackathon demo)" } });
      if (!r.ok) {
        lastError = r.status === 402 || r.status === 429 ? "the free picture service is busy (one picture every 45 seconds)" : `HTTP ${r.status}`;
        if (r.status === 402 || r.status === 429) {
          const wait = Math.min(Math.max(Number(r.headers.get("retry-after")) || 8, 3) + 1, 20);
          if (Date.now() - started + wait * 1000 < GIVE_UP_AFTER_MS) await sleep(wait * 1000);
        }
        continue;
      }
      const mime = (r.headers.get("content-type") || "").split(";")[0];
      if (!/^image\/(jpeg|png|webp)$/.test(mime)) {
        lastError = `unexpected answer (${mime || "no type"})`;
        continue;
      }
      const buf = await r.arrayBuffer();
      if (buf.byteLength < 2000) {
        lastError = "the image was empty";
        continue;
      }
      if (buf.byteLength > MAX_BYTES) throw new ImageError("the image was too large");
      return { mime, data: toBase64(buf), provider: "pollinations" };
    } catch (e) {
      if (e instanceof ImageError) throw e;
      lastError = e.name === "TimeoutError" ? "it took too long" : e.message;
    }
  }
  throw new ImageError(lastError);
}

async function gemini({ prompt }, env, f) {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new ImageError("no GEMINI_API_KEY");
  const model = env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
  const r = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"] } }),
    signal: AbortSignal.timeout(50_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ImageError(r.status === 429 ? "the Gemini key has no free image quota" : `HTTP ${r.status}`);
  const part = (j.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData || p.inline_data);
  const d = part && (part.inlineData || part.inline_data);
  if (!d?.data) throw new ImageError("Gemini returned no image");
  return { mime: d.mimeType || d.mime_type || "image/png", data: d.data, provider: "gemini" };
}

// ElevenLabs makes a picture in three steps: start the job (it answers with an id at once), ask for its status every two seconds,
// then download the finished picture from a signed link. A failed job is not charged.
const RATIOS = { "1:1": 1, "4:5": 0.8, "3:4": 0.75, "2:3": 2 / 3, "9:16": 9 / 16, "16:9": 16 / 9, "4:3": 4 / 3, "3:2": 1.5, "5:4": 1.25 };
const nearestRatio = (w, h, shapes = Object.keys(RATIOS)) =>
  Object.entries(RATIOS).filter(([name]) => shapes.includes(name)).sort((a, b) => Math.abs(a[1] - w / h) - Math.abs(b[1] - w / h))[0][0];
// Which shapes and sizes a model accepts. ElevenLabs rejects fields a model does not have, so only these are sent. The Gemini
// models take 4:5 and no resolution; Seedream has no 4:5 (3:4 is the nearest) and a smaller size keeps the file light.
const SEEDREAM_SHAPES = ["1:1", "3:4", "4:3", "9:16", "16:9"];
export const ELEVEN_MODEL_SETTINGS = {
  "bytedance-seedream-5-pro": { shapes: SEEDREAM_SHAPES, resolution: "1K" },
  "bytedance-seedream-5-lite": { shapes: SEEDREAM_SHAPES, resolution: "2K" },
};
const ELEVEN_POLL_MS = 2000;
const ELEVEN_GIVE_UP_MS = 70_000;

// ElevenLabs pictures spend a limited credit balance, so they have their own hourly cap (per server instance), far below the
// general picture cap. Once it is reached the next provider (the free one) makes the picture. 0 switches ElevenLabs off.
const elevenUsed = [];
export const resetElevenUsage = () => (elevenUsed.length = 0);
function elevenAllowed(env) {
  const cap = env.ELEVENLABS_HOURLY_CAP === undefined || env.ELEVENLABS_HOURLY_CAP === "" ? 5 : Math.max(0, Number(env.ELEVENLABS_HOURLY_CAP) || 0);
  const cutoff = Date.now() - 3_600_000;
  while (elevenUsed.length && elevenUsed[0] < cutoff) elevenUsed.shift();
  if (elevenUsed.length >= cap) return false;
  elevenUsed.push(Date.now());
  return true;
}

async function elevenlabs({ prompt, width, height }, env, f, sleep = defaultSleep) {
  const key = env.ELEVENLABS_API_KEY;
  if (!key) throw new ImageError("no ELEVENLABS_API_KEY");
  if (!elevenAllowed(env)) throw new ImageError("the ElevenLabs picture limit for this hour is used up, so the free service is used");
  const base = String(env.ELEVENLABS_BASE_URL || "https://api.elevenlabs.io").replace(/\/$/, "");
  const headers = { "xi-api-key": key, "Content-Type": "application/json" };
  const model = env.ELEVENLABS_IMAGE_MODEL || "gemini-2.5-flash-image";
  const settings = ELEVEN_MODEL_SETTINGS[model] || {};
  const resolution = env.ELEVENLABS_IMAGE_RESOLUTION || settings.resolution;
  const fail = (r, detail) =>
    new ImageError(
      r.status === 402 ? "ElevenLabs images need a Pro plan or above"
      : r.status === 401 || r.status === 403 ? "ElevenLabs refused the key or its Image & Video (Flows) permission"
      : r.status === 422 ? `ElevenLabs rejected the request${detail ? ` (${detail})` : ""}`
      : r.status === 429 ? "ElevenLabs is busy, try again in a moment"
      : `ElevenLabs HTTP ${r.status}${detail ? ` (${detail})` : ""}`,
    );
  const detailOf = async (r) => {
    const j = await r.json().catch(() => ({}));
    const d = Array.isArray(j.detail) ? j.detail[0]?.msg : j.detail?.message || j.detail;
    return typeof d === "string" ? d.slice(0, 220) : "";
  };

  const started = Date.now();
  const created = await f(`${base}/v1/flows/image`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model_id: model,
      prompt,
      aspect_ratio: nearestRatio(width, height, settings.shapes),
      ...(resolution ? { resolution } : {}),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!created.ok) throw fail(created, await detailOf(created));
  const id = (await created.json().catch(() => ({}))).id;
  if (!id) throw new ImageError("ElevenLabs did not return a generation id");

  while (Date.now() - started < ELEVEN_GIVE_UP_MS) {
    await sleep(ELEVEN_POLL_MS);
    const r = await f(`${base}/v1/flows/image/${encodeURIComponent(id)}`, { headers, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw fail(r, await detailOf(r));
    const j = await r.json().catch(() => ({}));
    if (j.status === "failed") {
      throw new ImageError(j.failure_reason === "moderated" ? "ElevenLabs declined this prompt (moderation); edit it and try again" : `ElevenLabs could not make it (${j.failure_reason || "failed"}: ${String(j.error_message || "").slice(0, 100)})`);
    }
    if (j.status !== "completed") continue;
    // The link is signed, so no key is sent to it.
    const img = await f(j.content_url, { signal: AbortSignal.timeout(30_000) });
    if (!img.ok) throw new ImageError(`the finished picture could not be downloaded (HTTP ${img.status})`);
    const mime = String(j.content_mime_type || img.headers.get("content-type") || "").split(";")[0];
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new ImageError(`unexpected answer (${mime || "no type"})`);
    const buf = await img.arrayBuffer();
    if (buf.byteLength < 2000) throw new ImageError("the image was empty");
    if (buf.byteLength > MAX_BYTES) throw new ImageError("the image was too large");
    return { mime, data: toBase64(buf), provider: "elevenlabs" };
  }
  throw new ImageError("ElevenLabs took too long");
}

// Cloudflare Workers AI makes the picture in one call and answers with it as base64 inside the usual Cloudflare JSON envelope.
// Past the free daily allowance on a free plan the call is refused (429), so the next provider takes over.
async function cloudflare({ prompt }, env, f) {
  const account = env.CLOUDFLARE_ACCOUNT_ID;
  const token = env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) throw new ImageError("no CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN");
  const model = env.CLOUDFLARE_IMAGE_MODEL || "@cf/black-forest-labs/flux-1-schnell";
  const r = await f(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${model}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: 8 }),
    signal: AbortSignal.timeout(55_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) {
    const said = String(j.errors?.[0]?.message || "").slice(0, 140);
    throw new ImageError(
      r.status === 401 || r.status === 403 ? "Cloudflare refused the token (it needs the Workers AI permission)"
      : r.status === 429 ? "the free Cloudflare picture allowance for today is used up"
      : `Cloudflare HTTP ${r.status}${said ? ` (${said})` : ""}`,
    );
  }
  const data = j.result?.image ?? j.image;
  if (typeof data !== "string" || data.length < 2000) throw new ImageError("Cloudflare returned no picture");
  if (Math.floor((data.length * 3) / 4) > MAX_BYTES) throw new ImageError("the image was too large");
  const mime = data.startsWith("iVBOR") ? "image/png" : data.startsWith("UklGR") ? "image/webp" : "image/jpeg";
  return { mime, data, provider: "cloudflare" };
}

export const IMAGE_PROVIDERS = { pollinations, gemini, elevenlabs, cloudflare };

export function providerList(env = process.env) {
  const list = String(env.IMAGE_PROVIDERS || "pollinations")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => IMAGE_PROVIDERS[s]);
  return list.length ? list : ["pollinations"];
}

// Returns { mime, data (base64), provider }, or throws an ImageError that names what went wrong with each provider.
export async function generateImage({ prompt, width = 864, height = 1080 }, env = process.env, f = fetch, sleep = defaultSleep) {
  const text = clip(prompt, MAX_PROMPT);
  if (text.length < 8) throw new ImageError("The picture description is too short.");
  const full = `${text}. ${NO_TEXT}`;
  const problems = [];
  for (const name of providerList(env)) {
    try {
      return await IMAGE_PROVIDERS[name]({ prompt: full, width, height }, env, f, sleep);
    } catch (e) {
      problems.push(`${name}: ${e.message}`);
    }
  }
  throw new ImageError(`Could not create a picture (${problems.join("; ")}).`);
}
