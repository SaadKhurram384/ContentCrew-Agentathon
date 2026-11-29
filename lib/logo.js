// The brand logo: a small picture kept with the business (in this browser only) and stamped on every slide, card and picture
// the crew makes. It is never sent to a model: agents get the business without it (withoutLogo), so it costs nothing and
// cannot slow a run. Drawing it happens in lib/slides.js, using the geometry here.
//
// A stored logo looks like { src: "data:image/png;base64,...", w, h, corner, size, badge }.

export const LOGO_CORNERS = ["bottom-right", "bottom-left"];
export const LOGO_SIZES = { small: { w: 190, h: 80 }, medium: { w: 250, h: 104 }, large: { w: 330, h: 136 } };
export const DEFAULT_LOGO = { corner: "bottom-right", size: "medium", badge: true };
export const MAX_LOGO_CHARS = 200_000; // size of the data URL kept per business (about 150 KB of picture)
export const MAX_UPLOAD_BYTES = 3_000_000; // the file a person picks, before it is shrunk
export const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

// Turns whatever was stored or typed into a valid logo, or null. Unknown settings fall back to the defaults.
export function cleanLogo(raw) {
  if (!raw || typeof raw !== "object") return null;
  const src = String(raw.src || "");
  if (src.length > MAX_LOGO_CHARS || !DATA_URL.test(src)) return null;
  const w = Math.round(Number(raw.w));
  const h = Math.round(Number(raw.h));
  if (!(w >= 1 && w <= 4000 && h >= 1 && h <= 4000)) return null;
  return {
    src,
    w,
    h,
    corner: LOGO_CORNERS.includes(raw.corner) ? raw.corner : DEFAULT_LOGO.corner,
    size: LOGO_SIZES[raw.size] ? raw.size : DEFAULT_LOGO.size,
    badge: raw.badge === undefined ? DEFAULT_LOGO.badge : raw.badge === true || raw.badge === "true",
  };
}

// The business without its logo: what agents, saved weeks and server requests carry.
export function withoutLogo(business) {
  if (!business || !("logo" in business)) return business;
  const { logo, ...rest } = business;
  void logo;
  return rest;
}

// A short text that changes whenever the logo or its settings do, so drawn slides are redrawn. The picture is summed up by a
// quick hash of all of it (FNV-1a), so two different pictures never share a key by accident.
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
export const logoKey = (logo) => (logo ? `${hash(logo.src)}:${logo.corner}:${logo.size}:${logo.badge}` : "no-logo");

// Scales w x h to fit inside maxW x maxH, keeping the proportions.
export function fitBox(w, h, maxW, maxH) {
  const scale = Math.min(maxW / w, maxH / h);
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

export const LOGO_MARGIN_X = 96; // lines up with the text column on the slides
export const LOGO_MARGIN_BOTTOM = 64;
export const BADGE_PAD = 20;
export const BADGE_RADIUS = 22;

// Where the logo (and its badge) go on a W x H slide. Returns { logo: {x,y,w,h}, badge: {x,y,w,h,r} | null, top } where `top`
// is the highest y the logo block reaches, so text above it can be kept clear.
export function logoPlacement(settings, logoW, logoH, W, H) {
  const box = LOGO_SIZES[settings.size] || LOGO_SIZES[DEFAULT_LOGO.size];
  const fit = fitBox(logoW, logoH, box.w, box.h);
  const pad = settings.badge ? BADGE_PAD : 0;
  const blockW = fit.w + pad * 2;
  const blockH = fit.h + pad * 2;
  const x = settings.corner === "bottom-left" ? LOGO_MARGIN_X : W - LOGO_MARGIN_X - blockW;
  const y = H - LOGO_MARGIN_BOTTOM - blockH;
  return {
    logo: { x: x + pad, y: y + pad, w: fit.w, h: fit.h },
    badge: settings.badge ? { x, y, w: blockW, h: blockH, r: BADGE_RADIUS } : null,
    top: y,
  };
}

// Reads a picture file a person chose and returns { src, w, h }: a PNG with transparency kept, at most 480 pixels on its long
// side, shrunk further if it is still too big to keep. Browser only. Throws an Error with a plain message.
export async function readLogoFile(file) {
  if (!file) throw new Error("No file was chosen.");
  if (!UPLOAD_TYPES.includes(file.type)) throw new Error("Use a PNG, JPG, WebP or SVG picture.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("That file is too big. Choose one under 3 MB.");
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.readAsDataURL(file);
  });
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("That file could not be opened as a picture."));
    el.src = url;
  });
  const iw = img.naturalWidth || 300; // an SVG without a size reports 0
  const ih = img.naturalHeight || 300;
  for (const longSide of [480, 320, 220]) {
    const scale = Math.min(1, longSide / Math.max(iw, ih));
    const w = Math.max(1, Math.round(iw * scale));
    const h = Math.max(1, Math.round(ih * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    const src = canvas.toDataURL("image/png");
    if (src.length <= MAX_LOGO_CHARS) return { src, w, h };
  }
  throw new Error("That picture is too detailed to keep. Try a simpler or smaller version of the logo.");
}
