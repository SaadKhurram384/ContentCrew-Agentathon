// Weeks: each run is the content for one week. These helpers label a run ("Week of 30 Nov"), summarise how far it got,
// suggest the next step, and collect what earlier weeks covered so the next one does not repeat it. Pure functions, no storage.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n) => String(n).padStart(2, "0");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "2026-11-30" to a local Date, or null when it is not a real calendar day.
export function parseIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
}

// The Monday of the week a date falls in.
export function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toIso(d);
}

// Where a new plan starts: today when it is a Monday, otherwise the coming Monday.
export function defaultWeekStart(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7));
  return toIso(d);
}

export function weekLabel(iso, now = new Date()) {
  const d = parseIso(iso);
  if (!d) return "";
  return `Week of ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}

// A saved run's week: the one it was planned for, or (older runs) the Monday of the week it was made.
export function runWeek(entry) {
  if (parseIso(entry?.weekStart)) return entry.weekStart;
  return mondayOf(new Date(entry?.createdAt || entry?.updatedAt || Date.now()));
}

export const businessIdOf = (entry) => entry?.businessId || entry?.business?.id || "";

// The runs of one business, newest week first (ties: most recently changed first).
export function runsFor(runs, businessId) {
  return runs
    .filter((r) => businessIdOf(r) === businessId)
    .sort((a, b) => (runWeek(b) < runWeek(a) ? -1 : runWeek(b) > runWeek(a) ? 1 : (b.updatedAt || 0) - (a.updatedAt || 0)));
}

// What the last few weeks covered, so the next plan can steer away from it. Topics are the ideas that were picked for a
// week; hooks are the opening lines of the posts that were written.
export function recentTopics(runs, businessId, weeks = 3, maxTopics = 24, maxHooks = 12) {
  const topics = [];
  const hooks = [];
  const seen = new Set();
  let used = 0;
  for (const r of runsFor(runs, businessId)) {
    const picks = r.state?.ideas?.picks || [];
    const posts = (r.state?.posts || []).filter(Boolean);
    if (!picks.length && !posts.length) continue;
    if (used >= weeks) break;
    used += 1;
    const names = picks.length ? picks.map((p) => p.angle?.topic) : posts.map((p) => p.topic);
    for (const t of names) {
      const topic = String(t || "").trim();
      const key = topic.toLowerCase();
      if (topic && !seen.has(key)) {
        seen.add(key);
        topics.push(topic);
      }
    }
    for (const p of posts) if (p.post?.hook) hooks.push(String(p.post.hook).trim());
  }
  return { topics: topics.slice(0, maxTopics), hooks: hooks.slice(0, maxHooks), weeks: used };
}

// How far a week got, in a few words.
export function weekStatus(entry) {
  const c = entry?.counts || {};
  const posts = c.posts || 0;
  const approved = c.approved || 0;
  const posted = c.posted || 0;
  const st = entry?.state?.status;
  if (!posts) return st === "running" ? "Interrupted before any posts" : st === "failed" ? "Stopped by an error" : st === "stopped" ? "Stopped before any posts" : "Not started";
  if (posted >= posts) return `All ${posts} posted`;
  const parts = [`${approved} of ${posts} approved`];
  if (posted) parts.push(`${posted} posted`);
  if (st === "running") parts.push("interrupted");
  return parts.join(" · ");
}

// The one thing to do next in a week.
export function nextStep(entry) {
  const c = entry?.counts || {};
  const posts = c.posts || 0;
  const approved = c.approved || 0;
  const posted = c.posted || 0;
  if (!posts) return "Open it to try again";
  if (approved < posts) return `Review ${plural(posts - approved, "post")}`;
  const needVisuals = c.approvedNoVisuals ?? Math.max(0, approved - (c.withVisuals || 0));
  if (needVisuals > 0) return `Make visuals for ${plural(needVisuals, "post")}`;
  if (posted < approved) return `Download the week and post ${plural(approved - posted, "post")}`;
  return "Everything is done";
}

// What a business card on the home page should offer: carry on with this week, or plan the next one.
export function dashboardAction(runs, businessId, now = new Date()) {
  const latest = runsFor(runs, businessId)[0] || null;
  if (!latest) return { kind: "plan", latest: null };
  const thisMonday = mondayOf(now);
  return { kind: runWeek(latest) >= thisMonday ? "continue" : "plan", latest };
}
