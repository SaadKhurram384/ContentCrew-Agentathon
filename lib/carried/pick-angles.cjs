// n8n Code node: "Pick Angles" (WF3 Writer) — mode: Run Once for All Items
// Deterministically picks this week's angles for ONE role so the LLM never chooses topics.
//
// Inputs (wire these node names or rename below):
//   'Get Unused Angles'  -> Angle Bank rows for this role where status = unused
//   'Get Recent Posts'   -> Posts rows for this role, statuses Approved..Published, newest first
//   'Get Settings'       -> the workspace Settings row
//
// Output: one item per picked angle, with { platform, angle } plus a shortage flag item when the bank is too small.
//
// Formats (plans/2026-10-22-post-format-style-visuals.md): each platform fills a weekly format mix
// (Settings.linkedin_format_mix / instagram_format_mix, e.g. "text:1,text_image:1,carousel:1"; empty = at least one of
// each format the platform allows). An angle's format is only its preferred one: the picker assigns the format the
// slot needs (angle.format = assigned, angle.preferred_format = original). A slot no angle prefers is a shortfall:
// warning + needs_top_up so WF2 adds such ideas.

const FORMATS = {
  linkedin: ['text', 'text_image', 'carousel'],
  instagram: ['text_image', 'carousel'],
};
const ALL_FORMATS = ['text', 'text_image', 'carousel'];

// "text:1, carousel:2" -> { text: 1, carousel: 2 }; empty or nothing valid -> null. Unknown formats are ignored.
function parseMix(str) {
  const mix = {};
  String(str || '').split(',').forEach((tok) => {
    const [f, n] = tok.split(':').map((s) => (s || '').trim());
    if (ALL_FORMATS.includes(f) && Number(n) > 0) mix[f] = (mix[f] || 0) + Math.floor(Number(n));
  });
  return Object.keys(mix).length ? mix : null;
}

// The week's format per post slot on one platform; null = any format. Required formats come first.
function formatSlots(platform, n, mixStr) {
  const mix = parseMix(mixStr);
  const required = mix
    ? Object.entries(mix).filter(([f]) => FORMATS[platform].includes(f)).flatMap(([f, k]) => Array(k).fill(f))
    : platform === 'instagram' ? ['carousel', 'text_image'] : [...FORMATS[platform]];
  return Array.from({ length: n }, (_, i) => required[i] || null);
}

// The angle's own format where the platform allows it; a LinkedIn-only text idea becomes an image post on Instagram.
const nearestFormat = (a, platform) => (FORMATS[platform].includes(a.format) ? a.format : 'text_image');

function pickAngles(angles, recentPosts, settings) {
  const slots = [
    ...formatSlots('linkedin', Number(settings.posts_per_week_linkedin ?? 3), settings.linkedin_format_mix)
      .map((format) => ({ platform: 'linkedin', format })),
    ...formatSlots('instagram', Number(settings.posts_per_week_instagram ?? 3), settings.instagram_format_mix)
      .map((format) => ({ platform: 'instagram', format })),
  ];

  // How recently each pillar was used (index in history; lower = more recent). Unused pillars score Infinity.
  const pillarRecency = {};
  recentPosts.forEach((p, i) => {
    if (p.pillar && pillarRecency[p.pillar] === undefined) pillarRecency[p.pillar] = i;
  });

  const pool = angles.filter((a) => a.status === 'unused');
  const usedThisWeek = { linkedin: new Set(), instagram: new Set(), all: new Set() };
  const hooksThisWeek = { linkedin: new Set(), instagram: new Set() };
  const formatsThisWeek = { linkedin: new Set(), instagram: new Set() };
  const picks = [];
  const warnings = [];
  const shortfall = new Set();

  for (const { platform, format: want } of slots) {
    const candidates = pool.filter(
      (a) =>
        !a._taken &&
        (a.platform_fit === platform || a.platform_fit === 'both') &&
        !usedThisWeek[platform].has(a.pillar) // hard rule: no repeated pillar on same platform in one week
    );
    if (!candidates.length) continue;

    const assign = (a) => want || nearestFormat(a, platform);
    const score = (a) => [
      -Number(a.priority || 0), // an idea that fits the week's focus goes first (set by lib/idea-bank.js; absent = 0)
      a.hook_type && hooksThisWeek[platform].has(a.hook_type) ? 1 : 0, // prefer a new hook type on this platform
      usedThisWeek.all.has(a.pillar) ? 1 : 0, // prefer pillars not used on the other platform this week
      want ? (a.format === want ? 0 : 1) : (formatsThisWeek[platform].has(assign(a)) ? 1 : 0), // preferred format / variety
      -(pillarRecency[a.pillar] ?? Infinity), // prefer least-recently-used pillar
      Number(a.times_used || 0),
      String(a.created_at || ''), // oldest first
      String(a.angle_id),
    ];
    candidates.sort((x, y) => {
      const sx = score(x), sy = score(y);
      for (let i = 0; i < sx.length; i++) if (sx[i] !== sy[i]) return sx[i] < sy[i] ? -1 : 1;
      return 0;
    });

    const chosen = candidates[0];
    const format = assign(chosen);
    if (want && chosen.format !== want && !candidates.some((a) => a.format === want)) {
      shortfall.add(platform + ':' + want);
      warnings.push(platform + ' ' + want + ': no unused idea prefers this format; ' + chosen.angle_id + ' reassigned from ' + chosen.format);
    }
    chosen._taken = true;
    usedThisWeek[platform].add(chosen.pillar);
    usedThisWeek.all.add(chosen.pillar);
    if (chosen.hook_type) hooksThisWeek[platform].add(chosen.hook_type);
    formatsThisWeek[platform].add(format);
    picks.push({ platform, angle: chosen, format });
  }

  const remaining = pool.filter((a) => !a._taken).length;
  const lowWatermark = Number(settings.angle_low_watermark ?? 6);
  return {
    picks: picks.map(({ platform, angle, format }) => {
      const { _taken, ...clean } = angle;
      return { platform, angle: { ...clean, preferred_format: angle.format, format } };
    }),
    shortage: picks.length < slots.length,
    needs_top_up: remaining < lowWatermark || shortfall.size > 0,
    remaining_unused: remaining,
    format_shortfall: [...shortfall],
    warnings,
  };
}

// ---- n8n wrapper (ignored outside n8n) ----
if (typeof $ !== 'undefined') {
  const angles = $('Get Unused Angles').all().map((i) => i.json);
  const recent = $('Get Recent Posts').all().map((i) => i.json);
  const settings = $('Get Settings').first().json;
  const r = pickAngles(angles, recent, settings);
  return r.picks.map((p) => ({
    json: { ...p, shortage: r.shortage, needs_top_up: r.needs_top_up, remaining_unused: r.remaining_unused },
  }));
}

if (typeof module !== 'undefined') module.exports = { pickAngles, parseMix };
