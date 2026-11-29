import { hashtagLine } from "./hashtags.js";

// The text to paste into LinkedIn or Instagram: the post, its call to action (when the body does not already contain it), then the hashtags.
export function postText(item, tags = []) {
  const flat = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const { body, cta } = item.post;
  const parts = [body.trim()];
  if (cta && !flat(body).includes(flat(cta))) parts.push(cta.trim());
  if (tags.length) parts.push(hashtagLine(tags));
  return parts.join("\n\n");
}
