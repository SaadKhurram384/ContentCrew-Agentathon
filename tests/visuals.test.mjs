import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanHashtags, hashtagLine, hashtagsEnough } from "../lib/hashtags.js";
import { slideSpecs, wrapText, fitLines, brandColors, luminance, readableOn, slideFileName, fitHero, POLLINATIONS_CROP } from "../lib/slides.js";
import { generateImage, providerList, ImageError, resetElevenUsage } from "../lib/images.js";
import { AGENTS, ideaProblems } from "../lib/agents/definitions.js";
import { makeVisuals, generatePicture } from "../lib/orchestrator.js";
import { promptProblem, MAX_PROMPT, NO_TEXT } from "../lib/image-rules.js";
import { postText } from "../lib/post-text.js";

// ---------- hashtags ----------
test("hashtags are cleaned: no # sign, one word, lowercase, no spam, no repeats, within the platform limit", () => {
  const raw = ["#Small Business", "smallbusiness", "#F4F", "followforfollow", "ab", "12345", "Café-Culture", "tax tips", "#TaxTips", "x".repeat(40)];
  assert.deepEqual(cleanHashtags(raw, "linkedin"), ["smallbusiness", "caféculture", "taxtips"]);
  const many = Array.from({ length: 30 }, (_, i) => `topic${i}`);
  assert.equal(cleanHashtags(many, "linkedin").length, 5);
  assert.equal(cleanHashtags(many, "instagram").length, 15);
  assert.deepEqual(cleanHashtags(undefined, "linkedin"), []);
  assert.equal(hashtagLine(["a1b", "c2d"]), "#a1b #c2d");
  assert.equal(hashtagsEnough(["one", "two"], "instagram"), false);
});

test("the designer cleans its hashtags for the platform and keeps the picture description", () => {
  const out = AGENTS.designer.finalize({ image_prompt: "A warm kitchen table at dawn", alt_text: "A table", hashtags: ["#Coffee", "Coffee", "brew time"] }, { pick: { platform: "linkedin" } });
  assert.deepEqual(out.hashtags, ["coffee", "brewtime"]);
  assert.equal(out.image_prompt, "A warm kitchen table at dawn");
  assert.match(AGENTS.designer.system({ pick: { platform: "instagram" } }), /Generate 8-15 relevant hashtags/);
  assert.match(AGENTS.designer.system({ pick: { platform: "linkedin" } }), /Generate 3-5 relevant hashtags/);
});

// ---------- slide layout ----------
const slides = (n) => Array.from({ length: n }, (_, i) => ({ title: `Title ${i + 1}`, text: `Text ${i + 1}` }));

test("a carousel becomes a cover, content slides and a call to action; a picture post becomes one card; text becomes nothing", () => {
  const specs = slideSpecs({ format: "carousel", post: { slides: slides(6) } });
  assert.deepEqual(specs.map((s) => s.kind), ["cover", "content", "content", "content", "content", "cta"]);
  assert.deepEqual([specs[0].index, specs[5].index, specs[5].total], [1, 6, 6]);
  assert.deepEqual(slideSpecs({ format: "text_image", post: { hook: "A hook" } }).map((s) => [s.kind, s.title]), [["image", "A hook"]]);
  assert.deepEqual(slideSpecs({ format: "text", post: { body: "b" } }), []);
  assert.deepEqual(slideSpecs({ format: "carousel", post: { slides: [] } }), []);
  assert.deepEqual(slideSpecs({ format: "carousel", post: { slides: slides(2) } }).map((s) => s.kind), ["cover", "content"]);
});

test("text wraps on words and never exceeds the width, even for one very long word", () => {
  const measure = (s) => s.length * 10;
  assert.deepEqual(wrapText(measure, "aaa bbb ccc ddd", 70), ["aaa bbb", "ccc ddd"]);
  assert.deepEqual(wrapText(measure, "supercalifragilistic", 50), ["supercalifragilistic"]);
  assert.deepEqual(wrapText(measure, "one\n\ntwo", 500), ["one", "two"]);
  assert.deepEqual(wrapText(measure, "", 100), []);
});

test("fitLines picks the biggest size that fits and shortens with an ellipsis as a last resort", () => {
  const measureAt = (size, s) => s.length * (size / 2);
  const fit = fitLines(measureAt, "aaa bbb ccc ddd eee fff", { maxWidth: 200, maxLines: 2, maxSize: 40, minSize: 20 });
  assert.ok(fit.lines.length <= 2);
  assert.ok(fit.size >= 20 && fit.size <= 40);
  const tooLong = fitLines(measureAt, Array.from({ length: 60 }, () => "word").join(" "), { maxWidth: 200, maxLines: 2, maxSize: 40, minSize: 20 });
  assert.equal(tooLong.lines.length, 2);
  assert.match(tooLong.lines[1], /…$/);
  assert.equal(tooLong.size, 20);
});

test("brand colours fall back to safe defaults, and text colour follows the background", () => {
  assert.deepEqual(brandColors({ colors: { primary: "#112233", secondary: "nope", accent: "#abcdef" } }), { primary: "#112233", secondary: "#f1f5f4", accent: "#abcdef" });
  assert.equal(brandColors({}).primary, "#0f766e");
  assert.ok(luminance("#ffffff") > luminance("#000000"));
  assert.equal(readableOn("#0f3d3e"), "#ffffff");
  assert.equal(readableOn("#f1f5f4"), "#14201e");
});

test("slide files are named after the business and the slide number", () => {
  assert.equal(slideFileName({ kind: "content", index: 3 }, { name: "Ironleaf Coffee Roasters" }), "ironleaf-coffee-roasters-slide-03.png");
  assert.equal(slideFileName({ kind: "image", index: 1 }, { name: "LedgerLight" }), "ledgerlight-image.png");
});

test("the post text to paste adds the call to action only when the body does not already end with it, then the hashtags", () => {
  const item = { post: { body: "Hook line.\n\nBody text. Book a call today.", cta: "Book a call today." } };
  assert.equal(postText(item, ["a1b", "c2d"]), "Hook line.\n\nBody text. Book a call today.\n\n#a1b #c2d");
  assert.equal(postText({ post: { body: "Body.", cta: "Book now" } }, []), "Body.\n\nBook now");
});

// ---------- pictures ----------
const jpeg = (n = 5000) => ({ ok: true, status: 200, headers: new Headers({ "content-type": "image/jpeg" }), arrayBuffer: async () => new Uint8Array(n).buffer });

test("a picture comes back as base64 from the free provider, with the no-text rule added to the prompt", async () => {
  let seen = "";
  const out = await generateImage({ prompt: "A warm coffee bag on a wooden table" }, {}, async (url) => ((seen = url), jpeg()));
  assert.equal(out.provider, "pollinations");
  assert.equal(out.mime, "image/jpeg");
  assert.ok(out.data.length > 100);
  assert.match(decodeURIComponent(seen), /No text, letters, words/);
});

test("a flaky provider is retried once, and a dead one gives a clear error naming the problem", async () => {
  let n = 0;
  const flaky = async () => (n++ === 0 ? { ok: false, status: 502, headers: new Headers() } : jpeg());
  assert.equal((await generateImage({ prompt: "A long enough description" }, {}, flaky)).provider, "pollinations");
  const dead = async () => ({ ok: false, status: 503, headers: new Headers() });
  await assert.rejects(generateImage({ prompt: "A long enough description" }, {}, dead), /pollinations: HTTP 503/);
  await assert.rejects(generateImage({ prompt: "hi" }, {}, dead), ImageError);
  const html = async () => ({ ok: true, status: 200, headers: new Headers({ "content-type": "text/html" }), arrayBuffer: async () => new Uint8Array(9000).buffer });
  await assert.rejects(generateImage({ prompt: "A long enough description" }, {}, html), /unexpected answer/);
});

test("providers follow IMAGE_PROVIDERS and fall through to the next when one fails", async () => {
  assert.deepEqual(providerList({}), ["pollinations"]);
  assert.deepEqual(providerList({ IMAGE_PROVIDERS: "gemini, pollinations, nope" }), ["gemini", "pollinations"]);
  const calls = [];
  const f = async (url) => {
    calls.push(String(url).includes("generativelanguage") ? "gemini" : "pollinations");
    return String(url).includes("generativelanguage") ? { ok: false, status: 429, headers: new Headers(), json: async () => ({}) } : jpeg();
  };
  const out = await generateImage({ prompt: "A long enough description" }, { IMAGE_PROVIDERS: "gemini,pollinations", GEMINI_API_KEY: "k" }, f);
  assert.equal(out.provider, "pollinations");
  assert.deepEqual(calls, ["gemini", "pollinations"]);
});

// ---------- making a post's visuals ----------
function fakeApi({ image }) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push(url);
    if (url === "/api/image") return image();
    const out = { image_prompt: "A cosy table at dawn", alt_text: "A table", hashtags: ["coffee", "morning", "brew"] };
    const text = JSON.stringify({ t: "done", agent: "designer", output: out, usage: { inputTokens: 1, outputTokens: 1, usd: 0 } }) + "\n";
    const bytes = new TextEncoder().encode(text);
    let sent = false;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { value: bytes, done: false })) }) } };
  };
  return { impl, calls };
}
const item = (format) => ({ format, pick: { platform: "instagram", angle: { topic: "t", format } }, post: { hook: "h", body: "b", cta: "", slides: [] } });

test("a picture post gets the Designer's hashtags and prompt, but no picture until the person asks for one", async () => {
  const { impl, calls } = fakeApi({ image: async () => assert.fail("the picture must not be made yet") });
  const v = await makeVisuals({ business: { id: "x" }, item: item("text_image"), fetchImpl: impl });
  assert.deepEqual(v.hashtags, ["coffee", "morning", "brew"]);
  assert.equal(v.image_prompt, "A cosy table at dawn");
  assert.equal(v.hero, null);
  assert.equal(v.heroSource, "none");
  assert.deepEqual(calls, ["/api/agents/designer"]);
});

test("the picture is made from the prompt the person left in the box, edited or not", async () => {
  let sent;
  const impl = async (url, init) => ((sent = JSON.parse(init.body)), { ok: true, json: async () => ({ mime: "image/jpeg", data: "QUJD", provider: "pollinations" }) });
  const out = await generatePicture({ prompt: "My own words about a bike on a quiet street", fetchImpl: impl });
  assert.equal(sent.prompt, "My own words about a bike on a quiet street");
  assert.equal(out.hero, "data:image/jpeg;base64,QUJD");
  assert.equal(out.heroSource, "pollinations");
  assert.equal(out.heroError, null);
});

test("when the picture service fails, the post keeps a branded card and the reason, and can try again", async () => {
  const impl = async () => ({ ok: false, status: 502, json: async () => ({ error: "pollinations: HTTP 503" }) });
  const events = [];
  const out = await generatePicture({ prompt: "A long enough description", fetchImpl: impl, onEvent: (e) => events.push(e) });
  assert.equal(out.hero, null);
  assert.equal(out.heroSource, "pattern");
  assert.match(out.heroError, /pollinations/);
  assert.ok(events.some((e) => /branded card/.test(e.text || "")));
});

test("the prompt rules: too short and too long are refused with a plain message, a normal prompt passes", () => {
  assert.match(promptProblem("short"), /at least 8/);
  assert.match(promptProblem("x".repeat(MAX_PROMPT + 1)), new RegExp("under " + MAX_PROMPT));
  assert.equal(promptProblem("A bike leaning on a brick wall at dawn"), "");
  assert.equal(promptProblem(undefined).length > 0, true);
  assert.match(NO_TEXT, /No text/);
});

test("carousels and text posts never call the picture route", async () => {
  for (const format of ["carousel", "text"]) {
    const { impl, calls } = fakeApi({ image: async () => assert.fail("no picture expected") });
    const v = await makeVisuals({ business: { id: "x" }, item: item(format), fetchImpl: impl });
    assert.deepEqual(calls, ["/api/agents/designer"]);
    assert.equal(v.hero, null);
  }
});

test("the free picture service's one-per-45-seconds limit is waited out, as long as it asks, then the picture is made", async () => {
  let n = 0;
  const slept = [];
  const limited = async () => (n++ < 2 ? { ok: false, status: 402, headers: new Headers({ "retry-after": "6" }) } : jpeg());
  const out = await generateImage({ prompt: "A long enough description" }, {}, limited, async (ms) => slept.push(ms));
  assert.equal(out.provider, "pollinations");
  assert.deepEqual(slept, [7000, 7000]);
});

test("if the limit never lifts, the error says so in plain words instead of a bare status code", async () => {
  const slept = [];
  const stuck = async () => ({ ok: false, status: 402, headers: new Headers({ "retry-after": "20" }) });
  await assert.rejects(generateImage({ prompt: "A long enough description" }, {}, stuck, async (ms) => slept.push(ms)), /busy \(one picture every 45 seconds\)/);
  assert.ok(slept.every((ms) => ms <= 20_000));
});

// ---------- ElevenLabs pictures ----------
const json = (body, status = 200) => ({ ok: status < 400, status, headers: new Headers({ "content-type": "application/json" }), json: async () => body });
const noWait = async () => {};

// A fake ElevenLabs: start a job, report it pending once, then completed with a signed link that serves a picture.
function fakeEleven({ create = () => json({ id: "gen1", status: "pending" }), steps = [{ status: "pending", id: "gen1" }, { status: "completed", id: "gen1", content_url: "https://signed.example/pic.png", content_mime_type: "image/png" }] } = {}) {
  const seen = { create: null, polls: 0, headers: [], download: null };
  let i = 0;
  const f = async (url, init = {}) => {
    const u = String(url);
    seen.headers.push(init.headers || {});
    if (u.endsWith("/v1/flows/image") && init.method === "POST") return create((seen.create = JSON.parse(init.body)));
    if (u.includes("/v1/flows/image/")) return (seen.polls++, json(steps[Math.min(i++, steps.length - 1)]));
    seen.download = u;
    return { ok: true, status: 200, headers: new Headers({ "content-type": "image/png" }), arrayBuffer: async () => new Uint8Array(6000).buffer };
  };
  return { f, seen };
}

test("ElevenLabs: the job is started, polled until it is completed, and the signed picture is downloaded", async () => {
  resetElevenUsage();
  const { f, seen } = fakeEleven();
  const out = await generateImage({ prompt: "A warm coffee bag on a wooden table" }, { IMAGE_PROVIDERS: "elevenlabs", ELEVENLABS_API_KEY: "xi-secret" }, f, noWait);
  assert.deepEqual([out.provider, out.mime], ["elevenlabs", "image/png"]);
  assert.ok(out.data.length > 100);
  assert.equal(seen.create.model_id, "gemini-2.5-flash-image");
  assert.equal(seen.create.aspect_ratio, "4:5"); // the post card is 864 x 1080
  assert.match(seen.create.prompt, /No text, letters, words/);
  assert.equal(seen.headers[0]["xi-api-key"], "xi-secret");
  assert.equal(seen.polls, 2);
  assert.equal(seen.download, "https://signed.example/pic.png");
  assert.equal(seen.headers.at(-1)["xi-api-key"], undefined); // no key is sent to the signed link
});

test("ElevenLabs: the model can be chosen, and a missing key is reported without any request", async () => {
  resetElevenUsage();
  const { f, seen } = fakeEleven();
  await generateImage({ prompt: "A long enough description" }, { IMAGE_PROVIDERS: "elevenlabs", ELEVENLABS_API_KEY: "k", ELEVENLABS_IMAGE_MODEL: "gemini-3.1-flash-lite-image" }, f, noWait);
  assert.equal(seen.create.model_id, "gemini-3.1-flash-lite-image");
  let called = false;
  await assert.rejects(generateImage({ prompt: "A long enough description" }, { IMAGE_PROVIDERS: "elevenlabs" }, async () => ((called = true), json({}))), /no ELEVENLABS_API_KEY/);
  assert.equal(called, false);
});

test("ElevenLabs: plan, key, moderation and failure problems are explained in plain words", async () => {
  resetElevenUsage();
  const env = { IMAGE_PROVIDERS: "elevenlabs", ELEVENLABS_API_KEY: "k" };
  const prompt = "A long enough description";
  await assert.rejects(generateImage({ prompt }, env, fakeEleven({ create: () => json({}, 402) }).f, noWait), /Pro plan or above/);
  await assert.rejects(generateImage({ prompt }, env, fakeEleven({ create: () => json({}, 401) }).f, noWait), /refused the key/);
  await assert.rejects(generateImage({ prompt }, env, fakeEleven({ create: () => json({ detail: [{ msg: "Unknown field resolution" }] }, 422) }).f, noWait), /rejected the request \(Unknown field resolution\)/);
  await assert.rejects(generateImage({ prompt }, env, fakeEleven({ steps: [{ status: "failed", id: "gen1", failure_reason: "moderated", error_message: "blocked" }] }).f, noWait), /declined this prompt \(moderation\)/);
  await assert.rejects(generateImage({ prompt }, env, fakeEleven({ steps: [{ status: "failed", id: "gen1", failure_reason: "timeout", error_message: "too slow" }] }).f, noWait), /timeout: too slow/);
});

test("ElevenLabs first, free Pollinations next: a refused plan falls through to the free picture", async () => {
  resetElevenUsage();
  const f = async (url, init = {}) => (String(url).includes("elevenlabs.io") ? json({}, 402) : (init, jpeg()));
  const out = await generateImage({ prompt: "A long enough description" }, { IMAGE_PROVIDERS: "elevenlabs,pollinations", ELEVENLABS_API_KEY: "k" }, f, noWait);
  assert.equal(out.provider, "pollinations");
  assert.deepEqual(providerList({ IMAGE_PROVIDERS: "elevenlabs,pollinations" }), ["elevenlabs", "pollinations"]);
});

test("ElevenLabs has its own small hourly cap, then the free service takes over; 0 switches it off", async () => {
  resetElevenUsage();
  const hits = { eleven: 0, free: 0 };
  const { f: elevenF } = fakeEleven();
  const f = async (url, init = {}) => {
    if (String(url).includes("pollinations")) return (hits.free++, jpeg());
    if (String(url).endsWith("/v1/flows/image") && init.method === "POST") hits.eleven++;
    return elevenF(url, init);
  };
  const env = { IMAGE_PROVIDERS: "elevenlabs,pollinations", ELEVENLABS_API_KEY: "k", ELEVENLABS_HOURLY_CAP: "2" };
  const providers = [];
  for (let i = 0; i < 4; i++) providers.push((await generateImage({ prompt: "A long enough description" }, env, f, noWait)).provider);
  assert.deepEqual(providers, ["elevenlabs", "elevenlabs", "pollinations", "pollinations"]);
  assert.equal(hits.eleven, 2); // never more ElevenLabs jobs than the cap
  resetElevenUsage();
  const off = await generateImage({ prompt: "A long enough description" }, { ...env, ELEVENLABS_HOURLY_CAP: "0" }, f, noWait);
  assert.equal(off.provider, "pollinations");
  assert.equal(hits.eleven, 2);
  resetElevenUsage();
});

test("ElevenLabs: a 400 shows what ElevenLabs said, for example that a key ID was used instead of the key", async () => {
  resetElevenUsage();
  const bad = () => json({ detail: { type: "authentication_error", code: "invalid_api_key", message: "API key ID used as API key - only valid API keys can be used." } }, 400);
  await assert.rejects(
    generateImage({ prompt: "A long enough description" }, { IMAGE_PROVIDERS: "elevenlabs", ELEVENLABS_API_KEY: "k" }, fakeEleven({ create: bad }).f, noWait),
    /ElevenLabs HTTP 400 \(API key ID used as API key/,
  );
  resetElevenUsage();
});

test("ElevenLabs: each model gets only the shape and size it accepts (Seedream has no 4:5)", async () => {
  const ask = async (model, extra = {}) => {
    resetElevenUsage();
    const { f, seen } = fakeEleven();
    await generateImage({ prompt: "A long enough description" }, { IMAGE_PROVIDERS: "elevenlabs", ELEVENLABS_API_KEY: "k", ELEVENLABS_IMAGE_MODEL: model, ...extra }, f, noWait);
    return seen.create;
  };
  const pro = await ask("bytedance-seedream-5-pro");
  assert.deepEqual([pro.model_id, pro.aspect_ratio, pro.resolution], ["bytedance-seedream-5-pro", "3:4", "1K"]);
  const lite = await ask("bytedance-seedream-5-lite");
  assert.deepEqual([lite.aspect_ratio, lite.resolution], ["3:4", "2K"]);
  const gemini = await ask("gemini-2.5-flash-image");
  assert.equal(gemini.aspect_ratio, "4:5");
  assert.equal("resolution" in gemini, false); // unknown fields are rejected, so none is sent
  assert.equal((await ask("bytedance-seedream-5-pro", { ELEVENLABS_IMAGE_RESOLUTION: "2K" })).resolution, "2K");
  resetElevenUsage();
});

// ---------- Cloudflare pictures (FLUX.1 schnell) ----------
const b64 = (n, prefix = "/9j/") => prefix + "A".repeat(n); // base64 text of about 0.75 * n bytes
function fakeCloudflare({ status = 200, body } = {}) {
  const seen = { url: "", init: null };
  const f = async (url, init = {}) => {
    seen.url = String(url);
    seen.init = init;
    return json(body ?? { success: true, result: { image: b64(9000) }, errors: [] }, status);
  };
  return { f, seen };
}
const cfEnv = { IMAGE_PROVIDERS: "cloudflare", CLOUDFLARE_ACCOUNT_ID: "acct123", CLOUDFLARE_API_TOKEN: "tok" };

test("Cloudflare: one call with the token, the prompt and 8 steps, and the picture comes back from the JSON envelope", async () => {
  const { f, seen } = fakeCloudflare();
  const out = await generateImage({ prompt: "A warm coffee bag on a wooden table" }, cfEnv, f);
  assert.deepEqual([out.provider, out.mime], ["cloudflare", "image/jpeg"]);
  assert.ok(out.data.length > 2000);
  assert.equal(seen.url, "https://api.cloudflare.com/client/v4/accounts/acct123/ai/run/@cf/black-forest-labs/flux-1-schnell");
  assert.equal(seen.init.headers.Authorization, "Bearer tok");
  const body = JSON.parse(seen.init.body);
  assert.deepEqual([body.steps, /No text, letters, words/.test(body.prompt)], [8, true]);
  // the Workers binding shape (image at the top level) and other formats are understood too
  assert.equal((await generateImage({ prompt: "A long enough description" }, cfEnv, fakeCloudflare({ body: { image: b64(9000, "iVBOR") } }).f)).mime, "image/png");
  const other = await generateImage({ prompt: "A long enough description" }, { ...cfEnv, CLOUDFLARE_IMAGE_MODEL: "@cf/black-forest-labs/flux-2-klein-4b" }, fakeCloudflare().f);
  assert.equal(other.provider, "cloudflare");
});

test("Cloudflare: a missing token, a refusal and a used-up allowance are explained, and the free service takes over", async () => {
  let called = false;
  await assert.rejects(generateImage({ prompt: "A long enough description" }, { IMAGE_PROVIDERS: "cloudflare" }, async () => ((called = true), json({}))), /no CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN/);
  assert.equal(called, false);
  await assert.rejects(generateImage({ prompt: "A long enough description" }, cfEnv, fakeCloudflare({ status: 403, body: { success: false } }).f), /refused the token \(it needs the Workers AI permission\)/);
  await assert.rejects(generateImage({ prompt: "A long enough description" }, cfEnv, fakeCloudflare({ status: 429, body: { success: false } }).f), /allowance for today is used up/);
  await assert.rejects(generateImage({ prompt: "A long enough description" }, cfEnv, fakeCloudflare({ status: 400, body: { success: false, errors: [{ message: "prompt too long" }] } }).f), /Cloudflare HTTP 400 \(prompt too long\)/);
  await assert.rejects(generateImage({ prompt: "A long enough description" }, cfEnv, fakeCloudflare({ body: { success: true, result: {} } }).f), /returned no picture/);
  const f = async (url) => (String(url).includes("cloudflare.com") ? json({ success: false }, 429) : jpeg());
  const out = await generateImage({ prompt: "A long enough description" }, { ...cfEnv, IMAGE_PROVIDERS: "cloudflare,pollinations" }, f);
  assert.equal(out.provider, "pollinations");
  assert.deepEqual(providerList({ IMAGE_PROVIDERS: "cloudflare,pollinations" }), ["cloudflare", "pollinations"]);
});

test("the watermark corner of a Pollinations picture is cropped off before it is fitted to the card", () => {
  const plain = fitHero(686, 858, 1080, 1350, 0);
  assert.equal(plain.sh, 858);
  const cropped = fitHero(686, 858, 1080, 1350, POLLINATIONS_CROP);
  assert.ok(Math.abs(cropped.sh - 858 * (1 - POLLINATIONS_CROP)) < 1e-9, "the bottom 8% is left out of the source");
  assert.ok(cropped.dw >= 1080 && cropped.dh >= 1350, "the picture still covers the whole card");
  assert.ok(cropped.dx <= 0 && cropped.dy <= 0, "and is centred");
  assert.ok(cropped.dh > plain.dh * 0.99 || cropped.dw > plain.dw, "cropping makes it a little bigger, never smaller than the card");
});

// ---------- idea titles must not carry banned words or invented figures ----------
test("the idea check flags an avoided word and a figure that is not in the proof points, and passes a clean idea", () => {
  const business = { words_to_avoid: "artisanal, gourmet", proof_points: "Rated 4.9 by 1,200 customers", cta_default: "Order now.", offer_details: "Weekly subscription." };
  const dirty = [
    { topic: "Why 85% of subscribers never go back to supermarket bread", angle_summary: "s", target_pain: "p" },
    { topic: "The true cost of artisanal sourdough", angle_summary: "A gourmet look", target_pain: "p" },
  ];
  const problems = ideaProblems(dirty, business);
  assert.ok(problems.some((p) => /85%/.test(p) && /proof points/.test(p)));
  assert.ok(problems.some((p) => /avoided word "artisanal"/.test(p)));
  assert.ok(problems.some((p) => /avoided word "gourmet"/.test(p)));
  assert.deepEqual(ideaProblems([{ topic: "Why fresh bread tastes different by lunchtime", angle_summary: "s", target_pain: "p" }], business), []);
  assert.deepEqual(ideaProblems([{ topic: "Rated 4.9 by 1,200 neighbours", angle_summary: "s", target_pain: "p" }], business), []); // the brand's own figures are fine
  assert.deepEqual(ideaProblems(undefined, business), []);
  // the tool the Strategist runs reports them, and the Strategist is told the rules up front
  const tool = AGENTS.strategist.tools({ business, avoid: [] }).find((t) => t.name === "check_angles");
  const res = tool.run({ angles: dirty.map((a) => ({ ...a, pillar: "Education", hook_type: "Question", platform_fit: "linkedin", format: "text" })) });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /artisanal/.test(e)));
  const user = AGENTS.strategist.user({ business: { name: "B", kind: "k", description: "d", audience: "a", tone_of_voice: "t", words_to_avoid: "artisanal, gourmet" }, plan: { goals: ["g"], favour_pillars: [] }, brief: { audience: {}, icp: {}, competitors: [], what_gets_shared: {} } });
  assert.match(user, /Keep these words out of every topic and summary: artisanal, gourmet/);
  assert.match(user, /use no figures/);
});
