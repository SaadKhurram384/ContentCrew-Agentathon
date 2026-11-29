// n8n Code node helpers: "Plan Bank" / "Validate" (WF2 Angle Bank). The builder pastes this file
// into the Code nodes, so keep it plain JS with no require().
//
// computeRules(bankSize, existingUnused, count) -> the distribution rules for the NEW batch (incl. format minimums:
//   minIgImage = Instagram-fit text_image ideas, minText = LinkedIn text ideas, for the weekly format mix).
//   Targets apply to the final unused bank; in top_up mode the batch only has to cover what the
//   existing unused angles do not (FR2.2 + FR2.3).
// normTopic(topic) -> lowercase, punctuation + stop-words removed, words sorted (FR2.4).
// fillRules(rules, kept, count) -> rules for the angles a short batch still needs: the batch rules minus
//   what its kept angles already cover (floor 0). Used by the fill retry so it only asks for the gap.
// doNotRepeat(mode, bank, posts, historyN) -> topics the new angles must not repeat.
//   generate: topics + hooks of the last historyN posts. top_up: also every angle that is not retired
//   (retired angles were never posted, so their topics are free to come back).
// splitPlan(rules, maxPerCall) -> [{count, pillars, rules}] batches small enough for one LLM call.
// validateAngles(angles, rules, doNotRepeat) -> { angles, dropped, errors }
//   Drops invalid / duplicate angles; errors list every broken rule (sent back to the LLM once).

const PILLARS = ['Education', 'Proof', 'Opinion', 'Behind-the-Scenes', 'Story', 'Offer'];
const HOOKS = ['Question', 'Stat', 'Contrarian', 'Mistake', 'List', 'Story', 'How-to', 'Myth-bust'];
const PLATFORM_FITS = ['linkedin', 'instagram', 'both'];
const FORMATS = ['text', 'text_image', 'carousel'];

const STOP_WORDS = new Set(('a an and are as at be but by can do does for from how i if in into is it its ' +
  'me my no not of on or our so than that the their them then there these they this to too us vs was we ' +
  'what when where which who why will with you your').split(' '));

function normTopic(topic) {
  const words = String(topic ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w));
  return [...new Set(words)].sort().join(' ');
}

// 'behind the scenes' -> 'Behind-the-Scenes', 'how to' -> 'How-to'
const key = (s) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
const canon = (list, value) => list.find((v) => key(v) === key(value));

const fitsIg = (a) => a.platform_fit === 'instagram' || a.platform_fit === 'both';
const fitsLi = (a) => a.platform_fit === 'linkedin' || a.platform_fit === 'both';
// The weekly format mix (pick-angles.js) needs image-post ideas for Instagram and text ideas for LinkedIn.
const igImage = (a) => fitsIg(a) && a.format === 'text_image';
const liText = (a) => a.format === 'text';

function computeRules(bankSize, existingUnused, count) {
  const N = Number(bankSize) || 40;
  const have = existingUnused || [];
  const short = (target, n) => Math.max(0, target - n);
  const pillarMins = {};
  for (const p of PILLARS) pillarMins[p] = short(Math.round(N * 0.1), have.filter((a) => a.pillar === p).length);
  pillarMins.Offer = Math.min(pillarMins.Offer, short(Math.floor(N * 0.15), have.filter((a) => a.pillar === 'Offer').length));
  return {
    count,
    pillarMins,
    minIg: short(Math.round(N * 0.2), have.filter(fitsIg).length),
    minLi: short(Math.round(N * 0.2), have.filter(fitsLi).length),
    minCarousel: short(Math.round(N * 0.15), have.filter((a) => a.format === 'carousel').length),
    minIgImage: short(Math.round(N * 0.2), have.filter(igImage).length),
    minText: short(Math.round(N * 0.15), have.filter(liText).length),
    maxOffer: short(Math.floor(N * 0.15), have.filter((a) => a.pillar === 'Offer').length),
    maxPerHook: Math.max(1, Math.floor(count * 0.25)),
  };
}

function fillRules(rules, kept, count) {
  const have = kept || [];
  const short = (target, n) => Math.max(0, (target || 0) - n);
  const pillarMins = {};
  for (const p of PILLARS) pillarMins[p] = short(rules.pillarMins[p], have.filter((a) => a.pillar === p).length);
  return {
    count,
    pillarMins,
    minIg: short(rules.minIg, have.filter(fitsIg).length),
    minLi: short(rules.minLi, have.filter(fitsLi).length),
    minCarousel: short(rules.minCarousel, have.filter((a) => a.format === 'carousel').length),
    minIgImage: short(rules.minIgImage, have.filter(igImage).length),
    minText: short(rules.minText, have.filter(liText).length),
    maxOffer: short(rules.maxOffer, have.filter((a) => a.pillar === 'Offer').length),
    maxPerHook: Math.max(1, Math.floor(count * 0.25)),
  };
}

function doNotRepeat(mode, bank, posts, historyN) {
  const topicById = Object.fromEntries((bank || []).map((a) => [a.angle_id, a.topic]));
  const recent = (posts || []).filter((p) => p.post_id)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, historyN);
  const live = mode === 'generate' ? [] : (bank || []).filter((a) => a.status !== 'retired').map((a) => a.topic);
  return [...new Set([...live, ...recent.flatMap((p) => [topicById[p.angle_id], p.hook])].filter(Boolean))];
}

// One LLM call for 40 angles runs into NVIDIA's ~300s gateway limit, so big requests are split.
// Each batch owns some pillars (round-robin), so batches can't produce the same points; the
// platform/format minimums are shared out (rounded up) and Offer's cap goes to the batch that owns it.
function splitPlan(rules, maxPerCall) {
  const n = Math.ceil(rules.count / maxPerCall);
  if (n <= 1) return [{ count: rules.count, pillars: PILLARS.slice(), rules }];
  return Array.from({ length: n }, (_, k) => {
    const count = Math.floor(rules.count / n) + (k < rules.count % n ? 1 : 0);
    const pillars = PILLARS.filter((_, i) => i % n === k);
    const pillarMins = {};
    for (const p of PILLARS) pillarMins[p] = pillars.includes(p) ? rules.pillarMins[p] : 0;
    return {
      count,
      pillars,
      rules: {
        count,
        pillarMins,
        minIg: Math.ceil(rules.minIg / n),
        minLi: Math.ceil(rules.minLi / n),
        minCarousel: Math.ceil(rules.minCarousel / n),
        minIgImage: Math.ceil((rules.minIgImage || 0) / n),
        minText: Math.ceil((rules.minText || 0) / n),
        maxOffer: pillars.includes('Offer') ? rules.maxOffer : 0,
        maxPerHook: Math.max(1, Math.floor(count * 0.25)),
      },
    };
  });
}

function validateAngles(angles, rules, doNotRepeat) {
  const errors = [];
  const dropped = [];
  const seen = new Set((doNotRepeat || []).map(normTopic).filter(Boolean));
  const batch = new Set();
  const kept = [];

  for (const raw of angles || []) {
    const a = {
      ...raw,
      pillar: canon(PILLARS, raw.pillar),
      hook_type: canon(HOOKS, raw.hook_type),
      platform_fit: canon(PLATFORM_FITS, raw.platform_fit),
      format: canon(FORMATS, raw.format),
      topic: String(raw.topic ?? '').trim(),
    };
    const t = normTopic(a.topic);
    let reason = '';
    if (!a.pillar) reason = `unknown pillar "${raw.pillar}"`;
    else if (!a.hook_type) reason = `unknown hook_type "${raw.hook_type}"`;
    else if (!a.platform_fit) reason = `unknown platform_fit "${raw.platform_fit}"`;
    else if (!a.format) reason = `unknown format "${raw.format}"`;
    else if (a.format === 'text' && a.platform_fit !== 'linkedin') reason = `format "text" is LinkedIn-only but platform_fit is "${a.platform_fit}"`;
    else if (!t) reason = 'empty topic';
    else if (seen.has(t)) reason = 'repeats a DO_NOT_REPEAT topic';
    else if (batch.has(t)) reason = 'duplicate topic in this list';
    if (reason) {
      dropped.push({ topic: a.topic, reason });
      if (!/repeat|duplicate/.test(reason)) errors.push(`"${a.topic}": ${reason}`);
      continue;
    }
    batch.add(t);
    kept.push(a);
  }

  const dups = dropped.filter((d) => /repeat|duplicate/.test(d.reason));
  if (dups.length) errors.push(`${dups.length} topic(s) repeat existing or each other: ${dups.map((d) => `"${d.topic}"`).join(', ')}`);
  if (kept.length < rules.count) errors.push(`only ${kept.length} valid distinct angles, need ${rules.count}`);

  const n = (f) => kept.filter(f).length;
  for (const p of PILLARS) {
    const c = n((a) => a.pillar === p);
    if (c < rules.pillarMins[p]) errors.push(`pillar ${p}: ${c} angles, need at least ${rules.pillarMins[p]}`);
  }
  const offer = n((a) => a.pillar === 'Offer');
  if (offer > rules.maxOffer) errors.push(`pillar Offer: ${offer} angles, at most ${rules.maxOffer}`);
  for (const h of HOOKS) {
    const c = n((a) => a.hook_type === h);
    if (c > rules.maxPerHook) errors.push(`hook type ${h}: used ${c} times, at most ${rules.maxPerHook}`);
  }
  if (n(fitsIg) < rules.minIg) errors.push(`only ${n(fitsIg)} angles fit instagram (instagram or both), need at least ${rules.minIg}`);
  if (n(fitsLi) < rules.minLi) errors.push(`only ${n(fitsLi)} angles fit linkedin (linkedin or both), need at least ${rules.minLi}`);
  const car = n((a) => a.format === 'carousel');
  if (car < rules.minCarousel) errors.push(`only ${car} carousel angles, need at least ${rules.minCarousel}`);
  if (n(igImage) < (rules.minIgImage || 0)) errors.push(`only ${n(igImage)} text_image (image-post) angles that fit instagram, need at least ${rules.minIgImage}`);
  if (n(liText) < (rules.minText || 0)) errors.push(`only ${n(liText)} text angles (linkedin only), need at least ${rules.minText}`);

  return { angles: kept, dropped, errors };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { PILLARS, HOOKS, computeRules, fillRules, splitPlan, normTopic, validateAngles, doNotRepeat };
