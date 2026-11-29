// Hashtag rules: LinkedIn 3 to 5, Instagram 8 to 15. Tags are one word, no # sign, no spam tags, no repeats.
export const HASHTAG_LIMITS = { linkedin: [3, 5], instagram: [8, 15] };
const SPAM = new Set(["followforfollow", "follow4follow", "f4f", "like4like", "likeforlike", "l4l", "followme", "followback", "instagood", "photooftheday"]);

export function cleanHashtags(raw, platform) {
  const [, max] = HASHTAG_LIMITS[platform] || [3, 5];
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    // "#Small Business" -> "smallbusiness"
    const tag = String(item ?? "").replace(/^#+/, "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
    if (tag.length < 3 || tag.length > 30 || /^\d+$/.test(tag) || SPAM.has(tag) || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}

export const hashtagsEnough = (tags, platform) => tags.length >= (HASHTAG_LIMITS[platform] || [3])[0];
export const hashtagLine = (tags) => tags.map((t) => `#${t}`).join(" ");
