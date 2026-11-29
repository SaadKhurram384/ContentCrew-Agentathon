// "Download the week": every approved post as a folder with its text and its pictures or slides, in one ZIP.
// The drawing of slides needs a browser, so it is passed in (render); that keeps this function testable.
import { postText } from "./post-text.js";

const slug = (s) => String(s || "posts").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "posts";

export const weekZipName = (business, weekStart) => `${slug(business?.name)}-week-of-${weekStart || "plan"}.zip`;

// posts: the run's posts (some may be empty). Resolves to the files for buildZip/saveZip: { name, text } or { name, url }.
export async function weekFiles({ posts, business, render }) {
  const files = [];
  for (const [i, item] of (posts || []).entries()) {
    if (!item || item.decision !== "approved") continue;
    const dir = `${String(i + 1).padStart(2, "0")}-${item.platform}-${item.format}`;
    const v = item.visuals;
    files.push({ name: `${dir}/post.txt`, text: postText(item, v?.hashtags || []) });
    if (v && item.format !== "text") {
      const showCard = item.format !== "text_image" || v.heroSource !== "none";
      if (showCard) for (const s of await render(item, business, v.hero)) files.push({ name: `${dir}/${s.name}`, url: s.url });
    }
  }
  return files;
}
