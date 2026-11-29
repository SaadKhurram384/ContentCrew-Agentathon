import { generateImage, ImageError } from "../../../lib/images.js";
import { clientIp, hit, limitsFromEnv } from "../../../lib/limits.js";

export const maxDuration = 90;

// A small guard so a public page cannot hammer the free picture service: this many pictures per hour per server instance.
const HOURLY_CAP = Number(process.env.IMAGE_HOURLY_CAP || 80);
const hits = [];

function allowed() {
  const cutoff = Date.now() - 3_600_000;
  while (hits.length && hits[0] < cutoff) hits.shift();
  if (hits.length >= HOURLY_CAP) return false;
  hits.push(Date.now());
  return true;
}

// POST /api/image { prompt } -> { mime, data (base64), provider }
export async function POST(request) {
  const text = await request.text();
  if (text.length > 4000) return Response.json({ error: "Request too large." }, { status: 413 });
  let body;
  try {
    body = JSON.parse(text || "{}");
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }
  if (typeof body.prompt !== "string" || body.prompt.trim().length < 8) return Response.json({ error: "Describe the picture (at least 8 characters)." }, { status: 400 });
  const mine = hit(`image:${clientIp(request)}`, limitsFromEnv().imagePerHour); // one visitor cannot use up the whole hour's pictures
  if (!mine.ok) return Response.json({ error: "You have used this hour's allowance of pictures. Try again later." }, { status: 429, headers: { "Retry-After": String(mine.retryAfter) } });
  if (!allowed()) return Response.json({ error: "Picture limit reached for this hour. Try again later." }, { status: 429 });
  try {
    return Response.json(await generateImage({ prompt: body.prompt }), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof ImageError ? e.message : "The picture could not be created." }, { status: 502 });
  }
}
