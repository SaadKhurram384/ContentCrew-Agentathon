import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LOGO, LOGO_SIZES, MAX_LOGO_CHARS, cleanLogo, fitBox, logoKey, logoPlacement, withoutLogo } from "../lib/logo.js";
import { BLANK_FORM, deleteBusiness, duplicateBusiness, fromForm, saveBusiness, toForm, withCurrentLogo } from "../lib/businesses.js";
import { clearRuns, getRun, saveRun } from "../lib/history.js";
import { SLIDE_H, SLIDE_W, brandColors, drawSlide } from "../lib/slides.js";
import { makeVisuals } from "../lib/orchestrator.js";
import { SAMPLE_BUSINESSES } from "../lib/samples.js";
import { initialState } from "../lib/run-state.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const logo = (over = {}) => ({ src: PNG, w: 400, h: 160, ...over });

function fakeStorage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
beforeEach(() => {
  globalThis.localStorage = fakeStorage();
  clearRuns();
});

test("a logo is kept only when it is a small PNG, JPEG or WebP picture with a real size", () => {
  const ok = cleanLogo(logo());
  assert.deepEqual(ok, { ...logo(), ...DEFAULT_LOGO });
  assert.equal(ok.corner, "bottom-right");
  assert.equal(ok.badge, true);
  for (const bad of [null, undefined, "x", {}, logo({ src: "https://example.com/logo.png" }), logo({ src: "data:image/svg+xml;base64,PHN2Zz4=" }), logo({ src: "data:text/html;base64,PGI+" }), logo({ src: PNG + "<script>" }), logo({ w: 0 }), logo({ h: 99999 }), logo({ w: "wide" })]) {
    assert.equal(cleanLogo(bad), null, JSON.stringify(bad)?.slice(0, 60));
  }
  assert.equal(cleanLogo(logo({ src: `data:image/png;base64,${"A".repeat(MAX_LOGO_CHARS)}` })), null, "too big to keep");
});

test("unknown settings fall back to the defaults, and a badge can be turned off", () => {
  assert.deepEqual(cleanLogo(logo({ corner: "top-left", size: "huge" })), { ...logo(), ...DEFAULT_LOGO });
  assert.equal(cleanLogo(logo({ corner: "bottom-left", size: "large", badge: false })).badge, false);
  assert.equal(cleanLogo(logo({ badge: "false" })).badge, false);
  assert.equal(cleanLogo(logo({ badge: "true" })).badge, true);
  assert.equal(cleanLogo(logo({ corner: "bottom-left" })).corner, "bottom-left");
});

test("withoutLogo drops only the logo and leaves the business as it was", () => {
  const b = { id: "biz_1", name: "Acme", logo: logo() };
  assert.deepEqual(withoutLogo(b), { id: "biz_1", name: "Acme" });
  assert.ok(b.logo, "the original is not changed");
  const plain = { id: "x", name: "Y" };
  assert.equal(withoutLogo(plain), plain);
  assert.equal(withoutLogo(null), null);
});

test("the logo key changes when the picture or any setting changes", () => {
  const base = cleanLogo(logo());
  const keys = new Set([logoKey(null), logoKey(base), logoKey({ ...base, corner: "bottom-left" }), logoKey({ ...base, size: "large" }), logoKey({ ...base, badge: false }), logoKey({ ...base, src: PNG.replace("AAAA", "BBBB") })]);
  assert.equal(keys.size, 6);
});

test("a logo is fitted inside its size box without being stretched", () => {
  assert.deepEqual(fitBox(400, 160, 250, 104), { w: 250, h: 100 });
  assert.deepEqual(fitBox(100, 100, 250, 104), { w: 104, h: 104 });
  assert.deepEqual(fitBox(1000, 50, 250, 104), { w: 250, h: 13 });
});

test("the logo goes in the bottom-right corner on a badge, inside the slide and in line with the text column", () => {
  const p = logoPlacement(cleanLogo(logo()), 400, 160, SLIDE_W, SLIDE_H);
  assert.deepEqual(p.logo, { x: p.badge.x + 20, y: p.badge.y + 20, w: 250, h: 100 });
  assert.equal(p.badge.x + p.badge.w, SLIDE_W - 96, "right edge lines up with the text column");
  assert.equal(p.badge.y + p.badge.h, SLIDE_H - 64);
  assert.equal(p.top, p.badge.y);
  assert.ok(p.badge.x > SLIDE_W / 2, "on the right half");
});

test("bottom-left and no-badge placements", () => {
  const left = logoPlacement(cleanLogo(logo({ corner: "bottom-left" })), 400, 160, SLIDE_W, SLIDE_H);
  assert.equal(left.badge.x, 96);
  const bare = logoPlacement(cleanLogo(logo({ badge: false, size: "small" })), 400, 160, SLIDE_W, SLIDE_H);
  assert.equal(bare.badge, null);
  assert.equal(bare.logo.w, LOGO_SIZES.small.w);
  assert.equal(bare.logo.x + bare.logo.w, SLIDE_W - 96);
  assert.equal(bare.top, bare.logo.y);
});

test("the form keeps an uploaded logo, its settings, and really removes it", () => {
  const form = { ...BLANK_FORM, name: "Brightside Bikes", description: "A small made-up bike shop that fixes commuter bikes in a day.", logo: { src: PNG, w: 400, h: 160 }, logo_corner: "bottom-left", logo_size: "large", logo_badge: false };
  const made = fromForm(form).value;
  assert.deepEqual(made.logo, { ...logo(), corner: "bottom-left", size: "large", badge: false });
  assert.deepEqual(toForm(made).logo, { src: PNG, w: 400, h: 160 });
  assert.equal(toForm(made).logo_corner, "bottom-left");
  assert.equal(toForm(made).logo_badge, false);
  // editing the business and removing the logo drops it, even though the saved business had one
  const removed = fromForm({ ...toForm(made), logo: null }, { ...made, id: "biz_a" }).value;
  assert.equal("logo" in JSON.parse(JSON.stringify(removed)), false);
  // a business without a logo gets the default settings in the form
  assert.equal(toForm({ name: "X" }).logo, null);
  assert.equal(toForm({ name: "X" }).logo_corner, "bottom-right");
  assert.equal(toForm({ name: "X" }).logo_badge, true);
  // a broken stored logo is ignored instead of breaking the form
  assert.equal(toForm({ name: "X", logo: { src: "javascript:alert(1)", w: 1, h: 1 } }).logo, null);
});

test("a built-in sample has no logo, and a copy of it can be given one", () => {
  for (const s of SAMPLE_BUSINESSES) assert.equal(s.logo, undefined);
  const copy = duplicateBusiness(SAMPLE_BUSINESSES[0]).business;
  assert.equal(copy.logo, undefined);
});

test("saved weeks do not carry the logo, and open with the business's current one", () => {
  const biz = saveBusiness({ ...fromForm({ ...BLANK_FORM, name: "Brightside Bikes", description: "A small made-up bike shop that fixes commuter bikes in a day.", logo: { src: PNG, w: 400, h: 160 } }).value }).business;
  assert.ok(biz.logo);
  saveRun({ id: "r1", createdAt: 1, business: biz, state: { ...initialState(), posts: [], events: [] } });
  const entry = getRun("r1");
  assert.equal("logo" in entry.business, false, "not copied into every saved week");
  assert.equal(localStorage.getItem("crew.history.v1").includes(PNG), false);
  assert.deepEqual(withCurrentLogo(entry.business).logo, biz.logo, "the current logo is put back when the week is opened");
  deleteBusiness(biz.id);
  assert.equal(withCurrentLogo(entry.business).logo, undefined, "a deleted business leaves no logo behind");
  assert.equal(withCurrentLogo(null), null);
  assert.equal(withCurrentLogo(SAMPLE_BUSINESSES[0]).logo, undefined);
});

test("an agent request never carries the logo", async () => {
  let sent = "";
  const out = { image_prompt: "A warm kitchen table at dawn", alt_text: "A table", hashtags: ["coffee"] };
  const lines = [JSON.stringify({ t: "done", agent: "designer", output: out, usage: { inputTokens: 1, outputTokens: 1, usd: 0 } })].join("\n") + "\n";
  const fetchImpl = async (url, init) => {
    sent = init.body;
    const enc = new TextEncoder().encode(lines);
    let done = false;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (done ? { done: true } : ((done = true), { value: enc, done: false })) }) } };
  };
  const business = { id: "biz_1", name: "Brightside Bikes", description: "A small made-up bike shop.", logo: cleanLogo(logo()) };
  const item = { platform: "linkedin", format: "text", pick: { platform: "linkedin", angle: { topic: "t", format: "text" } }, post: { hook: "h", body: "b", cta: "", slides: [] } };
  await makeVisuals({ business, item, fetchImpl });
  assert.ok(sent.includes("Brightside Bikes"), "the business itself is sent");
  assert.equal(sent.includes("logo"), false);
  assert.equal(sent.includes("base64"), false);
  assert.ok(business.logo, "the caller's business still has its logo");
});

// A canvas that records what is drawn, so the layout can be checked without a browser.
function fakeCtx() {
  const calls = [];
  const ctx = {
    calls,
    font: "",
    measureText(t) {
      const size = Number(/(\d+)px/.exec(this.font)?.[1] || 20);
      return { width: String(t).length * size * 0.5 };
    },
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  for (const m of ["save", "restore", "fillRect", "beginPath", "moveTo", "arcTo", "closePath", "fill", "arc"]) ctx[m] = (...a) => calls.push([m, ...a]);
  ctx.fillText = (text, x, y) => calls.push(["fillText", text, x, y, ctx.font]);
  ctx.drawImage = (img, ...a) => calls.push(["drawImage", img, ...a]);
  return ctx;
}
const business = { id: "x", name: "Brightside Bikes", colors: { primary: "#1f3a5f", secondary: "#f4f1ea", accent: "#e07a1f" } };
const fam = { heading: "H", body: "B" };
const logoImg = { naturalWidth: 400, naturalHeight: 160 };
const draw = (spec, settings) => {
  const ctx = fakeCtx();
  drawSlide(ctx, spec, { business, brand: brandColors(business), fam, hero: null, logoImg: settings ? logoImg : null, logo: settings ? cleanLogo({ ...logo(), ...settings }) : null });
  return ctx.calls;
};
const specs = {
  cover: { kind: "cover", index: 1, total: 4, title: "Fix your commute before it fixes you", text: "A bike that works is a day that works." },
  content: { kind: "content", index: 2, total: 4, title: "Check the brakes first", text: "Squeeze both levers. If they touch the bar, they need adjusting." },
  cta: { kind: "cta", index: 4, total: 4, title: "Book a same-day repair", text: "Drop it off before nine, ride it home by five." },
  image: { kind: "image", index: 1, total: 1, title: "A bike that is ready when you are, every single morning of the week" },
};

for (const [kind, spec] of Object.entries(specs)) {
  test(`${kind} slide: the logo is drawn once, bottom-right, on its badge, and nothing is drawn under it`, () => {
    const calls = draw(spec, {});
    const images = calls.filter((c) => c[0] === "drawImage");
    assert.equal(images.length, 1);
    const [, , x, y, w, h] = images[0];
    assert.ok(x + w <= SLIDE_W - 96 && y + h <= SLIDE_H - 64, "inside the margins");
    assert.ok(x > SLIDE_W / 2, "on the right");
    assert.ok(calls.some((c) => c[0] === "arcTo"), "the rounded badge is drawn");
    const top = y - 20;
    const badgeLeft = x - 20;
    for (const c of calls.filter((c) => c[0] === "fillText")) {
      // each line of text is either above the logo, or entirely to the left of it
      const size = Number(/(\d+)px/.exec(c[4])?.[1] || 20);
      const right = c[2] + String(c[1]).length * size * 0.5;
      assert.ok(c[3] < top || right < badgeLeft, `text "${c[1]}" at y=${c[3]} must not run into the logo (top ${top}, left ${badgeLeft})`);
    }
    assert.equal(calls.at(-1)[0] === "drawImage" || calls.at(-2)[0] === "drawImage" || calls.at(-3)[0] === "drawImage", true, "the logo is drawn last, on top");
  });

  test(`${kind} slide: with no logo the slide is exactly as before`, () => {
    assert.equal(draw(spec, null).filter((c) => c[0] === "drawImage").length, 0);
    assert.equal(draw(spec, null).some((c) => c[0] === "arcTo"), false);
  });
}

test("with the badge off the logo is drawn alone, and on the left the cover's swipe hint moves to the right", () => {
  const bare = draw(specs.content, { badge: false });
  assert.equal(bare.some((c) => c[0] === "arcTo"), false);
  assert.equal(bare.filter((c) => c[0] === "drawImage").length, 1);
  const left = draw(specs.cover, { corner: "bottom-left" });
  const [, , x] = left.find((c) => c[0] === "drawImage");
  assert.equal(x, 96 + 20, "on the left, inside its badge");
  const swipe = left.find((c) => c[0] === "fillText" && /Swipe/.test(c[1]));
  assert.ok(swipe[2] > SLIDE_W / 2, "the swipe hint is on the right, out of the logo's way");
  const right = draw(specs.cover, { corner: "bottom-right" });
  assert.equal(right.find((c) => c[0] === "fillText" && /Swipe/.test(c[1]))[2], 96, "unchanged when the logo is on the right");
});
