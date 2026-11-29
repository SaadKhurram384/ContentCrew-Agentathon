// Draws carousel slides and single-image post cards (1080 x 1350, the 4:5 size both Instagram and LinkedIn use) on a canvas,
// in the business's own colours. Everything here runs in the browser and costs no model call.
// The pure parts (slideSpecs, wrapText, fitLines, colours) can be tested without a canvas.
import { cleanLogo, logoPlacement } from "./logo.js";

export const SLIDE_W = 1080;
export const SLIDE_H = 1350;
const PAD = 96;

// ---------- colours ----------
const DEFAULT_COLORS = { primary: "#0f766e", secondary: "#f1f5f4", accent: "#e0a526" };
const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ""));

export function brandColors(business) {
  const c = business?.colors || {};
  return { primary: isHex(c.primary) ? c.primary : DEFAULT_COLORS.primary, secondary: isHex(c.secondary) ? c.secondary : DEFAULT_COLORS.secondary, accent: isHex(c.accent) ? c.accent : DEFAULT_COLORS.accent };
}

export function luminance(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

// Dark text on light colours, white text on dark ones.
export const readableOn = (hex) => (luminance(hex) > 0.4 ? "#14201e" : "#ffffff");

// ---------- what to draw ----------
// carousel -> one spec per slide (first = cover, last = call to action); text_image -> one image card; text -> nothing.
export function slideSpecs(item) {
  const post = item?.post || {};
  if (item?.format === "carousel" && post.slides?.length) {
    const n = post.slides.length;
    return post.slides.map((s, i) => ({
      kind: i === 0 ? "cover" : i === n - 1 && n > 2 ? "cta" : "content",
      title: String(s.title || "").trim(),
      text: String(s.text || "").trim(),
      index: i + 1,
      total: n,
    }));
  }
  if (item?.format === "text_image") return [{ kind: "image", title: String(post.hook || "").trim(), text: "", index: 1, total: 1 }];
  return [];
}

export const slideFileName = (spec, business) => {
  const base = String(business?.name || "post").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "post";
  return `${base}-${spec.kind === "image" ? "image" : `slide-${String(spec.index).padStart(2, "0")}`}.png`;
};

// ---------- text layout ----------
// measure(text) -> width in pixels at the current font.
export function wrapText(measure, text, maxWidth) {
  const lines = [];
  for (const para of String(text || "").split(/\n+/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (measure(test) <= maxWidth || !line) {
        line = test;
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

// The biggest font size (between min and max) at which the text fits in maxLines. setFont(size) sets the canvas font first.
export function fitLines(measureAt, text, { maxWidth, maxLines, maxSize, minSize, step = 4 }) {
  for (let size = maxSize; size >= minSize; size -= step) {
    const lines = wrapText((s) => measureAt(size, s), text, maxWidth);
    if (lines.length <= maxLines) return { size, lines };
  }
  const lines = wrapText((s) => measureAt(minSize, s), text, maxWidth);
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s.,;:!?-]+$/, "")}…`;
  return { size: minSize, lines: kept };
}

// ---------- drawing (browser only) ----------
function fontFamilies() {
  const css = getComputedStyle(document.documentElement);
  const pick = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return { heading: pick("--font-heading", "system-ui, sans-serif"), body: pick("--font-body", "system-ui, sans-serif") };
}

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The picture could not be loaded."));
    img.src = src;
  });

function drawText(ctx, text, { x, y, font, size, color, maxWidth, maxLines, maxSize, minSize, lineHeight = 1.18, weight = 600, family }) {
  const measureAt = (s, t) => {
    ctx.font = `${weight} ${s}px ${family}`;
    return ctx.measureText(t).width;
  };
  const { size: fitted, lines } = fitLines(measureAt, text, { maxWidth, maxLines, maxSize: maxSize ?? size, minSize: minSize ?? Math.round(size * 0.6) });
  ctx.font = `${weight} ${fitted}px ${family}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * fitted * lineHeight));
  return { bottom: y + lines.length * fitted * lineHeight, size: fitted, lines: lines.length };
}

function circle(ctx, x, y, r, color, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function brandTag(ctx, name, fam, color, x = PAD, y = 80) {
  ctx.font = `600 28px ${fam.heading}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  ctx.fillText(String(name || "").toUpperCase().slice(0, 32), x, y);
}

function counter(ctx, spec, fam, color) {
  ctx.font = `500 28px ${fam.body}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  const label = `${spec.index} / ${spec.total}`;
  ctx.fillText(label, SLIDE_W - PAD - ctx.measureText(label).width, 80);
}

// heroCrop: the share of the picture's height to cut off the bottom before it is fitted to the card. The free Pollinations
// service stamps its name in that corner, so its pictures are cropped by a few percent.
export const POLLINATIONS_CROP = 0.08;

// How a picture of iw x ih pixels fills a W x H card: the top (1 - crop) of it is used, scaled to cover the card and centred.
// Returns the source rectangle and the destination rectangle for drawImage.
export function fitHero(iw, ih, W, H, crop = 0) {
  const sh = ih * (1 - crop);
  const scale = Math.max(W / iw, H / sh);
  return { sx: 0, sy: 0, sw: iw, sh, dx: (W - iw * scale) / 2, dy: (H - sh * scale) / 2, dw: iw * scale, dh: sh * scale };
}

// How many lines of body text fit above the logo (when there is one), never fewer than 2 and never more than `cap`.
const linesFor = (y, minSize, place, cap) => (place ? Math.max(2, Math.min(cap, Math.floor((place.top - 28 - y) / (minSize * 1.18)))) : cap);

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The brand logo, on a light rounded badge when the business asked for one, so a dark logo stays readable on any background.
function drawLogo(ctx, img, place) {
  ctx.save();
  if (place.badge) {
    const b = place.badge;
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    roundedRect(ctx, b.x, b.y, b.w, b.h, b.r);
    ctx.fill();
    ctx.shadowColor = "transparent";
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, place.logo.x, place.logo.y, place.logo.w, place.logo.h);
  ctx.restore();
}

// Draws one slide, then the logo on top when there is one (logoImg is the loaded picture, logo its settings).
export function drawSlide(ctx, spec, opts) {
  const { logoImg, logo } = opts;
  const place = logoImg && logo ? logoPlacement(logo, logoImg.naturalWidth || logoImg.width, logoImg.naturalHeight || logoImg.height, SLIDE_W, SLIDE_H) : null;
  drawSlideBody(ctx, spec, { ...opts, place, logoCorner: logo?.corner });
  if (place) drawLogo(ctx, logoImg, place);
}

function drawSlideBody(ctx, spec, { business, brand, fam, hero, heroCrop = 0, place = null, logoCorner = "" }) {
  const W = SLIDE_W;
  const H = SLIDE_H;
  const name = business?.name || "";
  const bw = W - PAD * 2;

  if (spec.kind === "cover") {
    ctx.fillStyle = brand.primary;
    ctx.fillRect(0, 0, W, H);
    circle(ctx, W - 120, 230, 380, brand.accent, 0.9);
    circle(ctx, 120, H - 90, 260, brand.secondary, 0.14);
    const ink = readableOn(brand.primary);
    brandTag(ctx, name, fam, ink);
    const t = drawText(ctx, spec.title, { x: PAD, y: 470, size: 112, minSize: 64, maxWidth: bw, maxLines: 6, color: ink, family: fam.heading });
    ctx.fillStyle = brand.accent;
    ctx.fillRect(PAD, t.bottom + 36, 140, 12);
    if (spec.text) drawText(ctx, spec.text, { x: PAD, y: t.bottom + 84, size: 44, minSize: 32, maxWidth: bw, maxLines: 4, color: ink, weight: 400, family: fam.body });
    ctx.font = `500 32px ${fam.body}`;
    ctx.fillStyle = ink;
    ctx.textBaseline = "top";
    const swipe = "Swipe  →";
    ctx.fillText(swipe, logoCorner === "bottom-left" ? W - PAD - ctx.measureText(swipe).width : PAD, H - 130); // out of the logo's way
    return;
  }

  if (spec.kind === "cta") {
    ctx.fillStyle = brand.accent;
    ctx.fillRect(0, 0, W, H);
    circle(ctx, W - 80, H - 120, 330, brand.primary, 0.22);
    const ink = readableOn(brand.accent);
    brandTag(ctx, name, fam, ink);
    counter(ctx, spec, fam, ink);
    const t = drawText(ctx, spec.title, { x: PAD, y: 420, size: 100, minSize: 60, maxWidth: bw, maxLines: 5, color: ink, family: fam.heading });
    if (spec.text) drawText(ctx, spec.text, { x: PAD, y: t.bottom + 56, size: 50, minSize: 34, maxWidth: bw, maxLines: linesFor(t.bottom + 56, 34, place, 5), color: ink, weight: 400, family: fam.body });
    return;
  }

  if (spec.kind === "image") {
    if (hero) {
      const iw = hero.naturalWidth || hero.width;
      const r = fitHero(iw, hero.naturalHeight || hero.height, W, H, heroCrop);
      ctx.drawImage(hero, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    } else {
      // No picture available: a branded pattern card, so the post still has a visual.
      ctx.fillStyle = brand.primary;
      ctx.fillRect(0, 0, W, H);
      circle(ctx, W - 160, 300, 420, brand.accent, 0.85);
      circle(ctx, 140, H - 360, 300, brand.secondary, 0.16);
    }
    const g = ctx.createLinearGradient(0, H * 0.4, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.78)");
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.4, W, H * 0.6);
    brandTag(ctx, name, fam, "#ffffff");
    const lines = fitLines((s, t) => ((ctx.font = `600 ${s}px ${fam.heading}`), ctx.measureText(t).width), spec.title, { maxWidth: bw, maxLines: 4, maxSize: 84, minSize: 50 });
    const lh = lines.size * 1.18;
    const bottom = place ? Math.min(H - 120, place.top - 28) : H - 120; // the title stays clear of the logo
    drawText(ctx, spec.title, { x: PAD, y: bottom - lines.lines.length * lh, size: 84, minSize: 50, maxWidth: bw, maxLines: 4, color: "#ffffff", family: fam.heading });
    return;
  }

  // content slide
  ctx.fillStyle = brand.secondary;
  ctx.fillRect(0, 0, W, H);
  const ink = readableOn(brand.secondary);
  brandTag(ctx, name, fam, brand.primary);
  counter(ctx, spec, fam, ink);
  ctx.fillStyle = brand.accent;
  ctx.fillRect(PAD, 300, 14, 520);
  ctx.font = `600 150px ${fam.heading}`;
  ctx.fillStyle = brand.accent;
  ctx.textBaseline = "top";
  ctx.fillText(String(spec.index - 1).padStart(2, "0"), PAD + 56, 250);
  const t = drawText(ctx, spec.title, { x: PAD + 56, y: 450, size: 84, minSize: 54, maxWidth: bw - 56, maxLines: 4, color: brand.primary, family: fam.heading });
  if (spec.text) drawText(ctx, spec.text, { x: PAD + 56, y: t.bottom + 48, size: 48, minSize: 34, maxWidth: bw - 56, maxLines: linesFor(t.bottom + 48, 34, place, 8), color: ink, weight: 400, family: fam.body });
}

// Draws every slide for a post. Resolves to [{ spec, name, url (PNG data URL), canvas }].
// heroSrc is an optional picture (data URL) for single-image posts.
export async function renderSlides(item, business, heroSrc) {
  const specs = slideSpecs(item);
  if (!specs.length) return [];
  const fam = fontFamilies();
  try {
    await Promise.all([document.fonts.load(`600 60px ${fam.heading}`), document.fonts.load(`400 40px ${fam.body}`), document.fonts.load(`500 28px ${fam.body}`)]);
  } catch {
    /* fall back to whatever font is available */
  }
  const brand = brandColors(business);
  let hero = null;
  if (heroSrc) {
    try {
      hero = await loadImage(heroSrc);
    } catch {
      hero = null;
    }
  }
  // The business's logo, if it has one that can still be read. A logo that fails to load never stops the slides.
  const logo = cleanLogo(business?.logo);
  let logoImg = null;
  if (logo) {
    try {
      logoImg = await loadImage(logo.src);
    } catch {
      logoImg = null;
    }
  }
  return specs.map((spec) => {
    const canvas = document.createElement("canvas");
    canvas.width = SLIDE_W;
    canvas.height = SLIDE_H;
    drawSlide(canvas.getContext("2d"), spec, { business, brand, fam, hero, logoImg, logo: logoImg ? logo : null, heroCrop: item.visuals?.heroSource === "pollinations" ? POLLINATIONS_CROP : 0 });
    return { spec, name: slideFileName(spec, business), url: canvas.toDataURL("image/png"), canvas };
  });
}

// Shrinks a picture data URL for storage (history keeps small copies).
export async function shrinkImage(src, maxWidth = 432, quality = 0.7) {
  const img = await loadImage(src);
  const scale = Math.min(1, maxWidth / (img.naturalWidth || img.width));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((img.naturalWidth || img.width) * scale);
  canvas.height = Math.round((img.naturalHeight || img.height) * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}
