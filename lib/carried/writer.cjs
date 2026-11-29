// n8n Code node helpers: "Plan Picks" / "Writer Prompts" / "Check Posts" / "Build Posts" (WF3 Writer).
// The builder pastes this file into the Code nodes next to pick-angles.js, so keep it plain JS with no
// require() and no top-level names that clash with pick-angles.js (FORMATS, pickAngles).
//
// baselineSection(base, key) -> parsed `${key}_json`, or `${key}_readable` when the JSON cell is empty (PRD rule).
// writerHistory(posts, n) -> { recent, hooks }
//   recent: newest n posts with status Approved or later (picker input, FR3.1).
//   hooks:  hooks of the newest n posts in any status, so drafts still in review are not repeated either.
// writerPrompt({platform, angle}, ctx, base, brand, hooks) -> { system, user } (prompts.md §6).
// normalizePost(raw, format) -> { hook, body, cta, slides }: hook = first line of body; slides only for carousels.
// validatePost(post, platform, format, wordsToAvoid) -> errors[] (prompts.md §6 rules; [] = OK).
// postRow(f) -> a full Posts row (every column of the Posts tab) for a new Draft (FR3.7).

const APPROVED_OR_LATER = ['Approved', 'Media Generating', 'Media Ready', 'Final Review', 'Final Approved', 'Scheduled', 'Published', 'Publish Failed'];
const WRITER_LIMITS = {
  linkedin: { hookWords: 12, bodyWords: [80, 150], maxEmoji: 0 },
  instagram: { hookWords: 10, bodyWords: [60, 150], maxEmoji: 3 },
};
// 2026-10-22 rules (plans/2026-10-22-post-format-style-visuals.md):
// - Figures (percentages, multipliers, money, numbers above 10 that are not years) only when they appear in the brand
//   kit's proof_points or CTA; invented statistics read as dishonest.
// - No CTA that promises to send an asset (template, playbook…) the brand kit does not offer.
// - Slide titles in plain words: the slide font has no ≠, ≥, → etc.
const ASSET_WORDS = 'playbook|template|checklist|guide|framework|e-?book|toolkit|swipe file|breakdown|audit|diagram|cheat ?sheet|worksheet|case study';
const PROMISE_RE = new RegExp("\\b(comment|reply|dm|message me|type)\\b[^\\n]{0,80}?\\b(i'?ll|i will|we'?ll|we will)\\s+(send|share|dm|give)", 'i');
const ASSET_RE = new RegExp('\\b(link in bio|download|grab)\\b[^\\n]{0,60}?\\b(' + ASSET_WORDS + ')s?\\b', 'i');
const SLIDE_SYMBOLS = /[≠≈≤≥∞→←↔⇒✓✔✗✘×÷±]/u;
const FIGURE_RE = /[$€£₹]\s?\d[\d,.]*\s?[kmb]?\b|\d[\d,.]*\s?(?:%|x\b|k\b|bn\b)|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d{2,}(?:[.,]\d+)*\b/gi; // the comma-grouped alternative stops "4,000" being read as "000"
// Offer terms and first-person anecdotes are only allowed when the brand kit states them (offer_details / proof_points).
const OFFER_TERMS = ['refund', 'money-back', 'guarantee', 'pilot', 'free trial', 'discount', 'per month', 'pricing'];
const ANECDOTE_RE = /\b(i|we)\s+(ran|did|tried|conducted|set up)\s+(a|an)\b[^.\n]{0,40}?\b(test|experiment|study|survey)\b/i;
const plainQuotes = (s) => String(s || '').replace(/[’‘]/g, "'");
const numbersIn = (s) => (String(s || '').match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/,/g, ''));
// Figures spelled out in words ("forty-thousand-dollar", "thirty percent"). "hundreds" / "dozens" do not match (vague).
const NUM_WORDS = Object.fromEntries(['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'].map((w, i) => [w, i])
  .concat(['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'].map((w, i) => [w, 20 + i * 10])));
const SCALES = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
const NUM_WORD = '(?:' + Object.keys(NUM_WORDS).concat(Object.keys(SCALES)).join('|') + ')';
const SEP = '[\\s\\u2010\\u2011-]+'; // models often write non-breaking hyphens (U+2011)
const WORD_FIGURE_RE = new RegExp('\\b' + NUM_WORD + '(?:(?:' + SEP + '|\\s+and\\s+)' + NUM_WORD + ')*\\b'
  + '(?:' + SEP + '(?:dollars?|bucks|euros?|pounds?|rupees?|percent|per\\s+cent)\\b)?', 'gi');
const wordValue = (phrase) => {
  let total = 0;
  let cur = 0;
  for (const w of phrase.toLowerCase().match(new RegExp(NUM_WORD, 'g'))) {
    if (w in NUM_WORDS) cur += NUM_WORDS[w];
    else if (w === 'hundred') cur = (cur || 1) * 100;
    else { total += (cur || 1) * SCALES[w]; cur = 0; }
  }
  return total + cur;
};
const POST_COLUMNS = ['post_id', 'workspace_id', 'role_id', 'angle_id', 'batch_id', 'platform', 'format', 'pillar', 'status', 'cycle',
  'hook', 'body', 'cta', 'slides_json', 'edited_by_human', 'reviewer_feedback', 'caption_final', 'hashtags', 'image_prompt', 'alt_text',
  'asset_urls', 'pdf_url', 'scheduled_at', 'published_at', 'platform_post_url', 'provider_post_id', 'publish_attempts', 'error',
  'created_at', 'updated_at', 'manual_token', 'manual_sent_at', 'manual_reminded_at'];

const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const asText = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

function baselineSection(base, key) {
  const raw = base[key + '_json'];
  if (raw) { try { return JSON.parse(raw); } catch (e) { return raw; } }
  return base[key + '_readable'] || '';
}

function writerHistory(posts, n) {
  const newest = posts.filter((p) => p.post_id)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return {
    recent: newest.filter((p) => APPROVED_OR_LATER.includes(p.status)).slice(0, n),
    hooks: newest.slice(0, n).map((p) => p.hook).filter(Boolean),
  };
}

function writerPrompt(pick, ctx, base, brand, hooks) {
  const { platform, angle } = pick;
  const virality = baselineSection(base, 'virality');
  const example = {
    hook: 'the opening line alone, within the hook word limit',
    body: 'the full post: the hook line, a blank line, then short paragraphs of 1-2 sentences separated by blank lines',
    cta: '…',
    slides: angle.format === 'carousel' ? [{ title: '…', text: '…' }] : [],
  };
  return {
    system: [
      'You are a top-tier copywriter writing as ' + ctx.role_name + ' (' + ctx.type + '). Brand voice: ' + (brand.tone_of_voice || 'clear and direct')
        + '. Never use: ' + (brand.words_to_avoid || '(nothing listed)') + '.',
      'Write ONE post for ' + platform + ' from the given angle. Use the research only as background; make one clear point.',
      '',
      'LinkedIn rules: hook in the first line (≤ 12 words); short paragraphs (1–2 lines); 80–150 words for text/text_image; no emoji; no hashtags (added later); end with a question or the CTA; link only if CTA needs it.',
      'Instagram rules: hook ≤ 10 words; caption 60–150 words; conversational; at most 3 emoji; CTA "link in bio" style; no hashtags (added later).',
      'Carousel rules: 5–8 slides. Slide 1 = hook (≤ 8 words). Middle slides = one idea each, title ≤ 6 words, text ≤ 25 words. Last slide = CTA. Body = short caption that complements, not repeats, the slides. Slide titles in plain words: no symbols such as ≠ → ≥.',
      'Numbers: never invent results or statistics, and never cite studies. Use a percentage, multiplier, money amount or any number above 10 ONLY if it appears in PROOF POINTS. Otherwise describe it without a number ("most teams", "a few hundred accounts"); a number spelled out in words ("forty thousand dollars") still counts as a number. Counting the points in your own post ("3 filters") is fine.',
      'Proof: use at most one proof point per post, only when it directly supports the point; most posts need none.',
      'Offer: describe our service, guarantees, refunds, pilots, prices, tools and data sources ONLY as written in OFFER DETAILS; never invent them. No first-person stories or tests ("I ran a test", "one client told me") unless they are in PROOF POINTS.',
      'Ending: use the CTA below (rephrased to fit) or a genuine question that invites discussion. Never promise to send something (template, playbook, checklist, audit, diagram…) unless the CTA below offers it.',
      '',
      "Anti-repetition: do NOT reuse any opening, structure, example or statistic from RECENT_HOOKS. Use the angle's hook_type.",
      'Write in ' + ctx.language + '. Output ONLY the JSON, shaped like this example (slides = [] unless FORMAT is carousel):',
      JSON.stringify(example),
    ].join('\n'),
    user: [
      'ANGLE: ' + JSON.stringify({ pillar: angle.pillar, hook_type: angle.hook_type, topic: angle.topic, angle_summary: angle.angle_summary, target_pain: angle.target_pain })
        + '    PLATFORM: ' + platform + '    FORMAT: ' + angle.format,
      'ICP: ' + asText(baselineSection(base, 'icp')),
      'VIRALITY (' + platform + ', illustrative patterns; figures in them are unverified, do not reuse them): '
        + asText(virality && typeof virality === 'object' && virality[platform] ? virality[platform] : virality),
      'CTA: ' + [brand.cta_default, brand.offer_link].filter(Boolean).join(' '),
      'PROOF POINTS (the only figures you may use): ' + (String(brand.proof_points || '').trim().replace(/\r?\n+/g, ' | ') || '(none: use no statistics)'),
      'OFFER DETAILS (the only offers, guarantees, pilots, prices and tools you may mention): ' + (String(brand.offer_details || '').trim().replace(/\r?\n+/g, ' | ') || '(none listed)'),
      'SAMPLE POSTS WE LIKE: ' + (brand.sample_posts || '(none)'),
      'RECENT_HOOKS (do not reuse): ' + (hooks.length ? hooks.join(' | ') : '(none)'),
    ].join('\n'),
  };
}

function normalizePost(raw, format) {
  const s = (v) => String(v == null ? '' : v).trim();
  const r = raw || {};
  let body = s(r.body);
  // P8: lightning often answers with one paragraph, which made the whole paragraph the "hook". When the first line is
  // that long, the hook field (else the first sentence) becomes its own line, and a wall of text is split into short
  // paragraphs of at most 2 sentences. A well-formed body is kept as it is.
  const first = body.split('\n')[0].trim();
  if (wordCount(first) > 15) {
    const h = s(r.hook);
    const flat = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    let head = h;
    let rest = body;
    if (h && flat(first).startsWith(flat(h))) {
      const words = wordCount(h);
      const m = first.match(new RegExp('^(?:\\S+\\s+){' + (words - 1) + '}\\S+'));
      head = m ? m[0] : h;
      rest = body.slice(head.length).trim();
    } else if (!h || wordCount(h) > 15) {
      head = (first.match(/^[^.!?]+[.!?]+/) || [first])[0].trim();
      rest = body.slice(head.length).trim();
    }
    if (!/\n\s*\n/.test(rest)) {
      const sentences = rest.split('\n').join(' ').match(/[^.!?]+(?:[.!?]+|$)/g) || [rest];
      const paras = [];
      for (let i = 0; i < sentences.length; i += 2) paras.push(sentences.slice(i, i + 2).join('').trim());
      rest = paras.filter(Boolean).join('\n\n');
    }
    body = rest ? head + '\n\n' + rest : head;
  }
  const hook = body ? body.split('\n')[0].trim() : s(r.hook); // Posts.hook = first line of the body
  if (!body) body = hook;
  const slides = format === 'carousel' && Array.isArray(r.slides)
    ? r.slides.map((x) => ({ title: s(x && x.title), text: s(x && x.text) }))
    : [];
  return { hook, body, cta: s(r.cta), slides };
}

// brand (optional): the Brand Kit row; proof_points / cta_default / offer_link decide which figures and offers are real.
function validatePost(post, platform, format, wordsToAvoid, brand) {
  if (!post.body) return ['body is empty'];
  const errors = [];
  const lim = WRITER_LIMITS[platform];
  const hw = wordCount(post.hook);
  if (hw > lim.hookWords) errors.push('hook (first line) has ' + hw + ' words, max ' + lim.hookWords);
  if (platform === 'linkedin' && /^\p{Extended_Pictographic}/u.test(post.hook)) errors.push('LinkedIn hook must not start with an emoji');
  const all = [post.body, post.cta, ...post.slides.flatMap((x) => [x.title, x.text])].join('\n');
  // Only the posted text: slide text is rendered into images, where "#channel" is not a hashtag.
  if (/(^|\s)#[\p{L}\p{N}_]+/u.test(post.body + '\n' + post.cta)) errors.push('remove all hashtags from body and cta (they are added later)');
  if (format === 'carousel') {
    const n = post.slides.length;
    if (n < 5 || n > 8) errors.push('carousel needs 5-8 slides, got ' + n);
    post.slides.forEach((x, i) => {
      const maxTitle = i === 0 ? 8 : 6;
      const tw = wordCount(x.title);
      const xw = wordCount(x.text);
      if (tw > maxTitle) errors.push('slide ' + (i + 1) + ' title has ' + tw + ' words, max ' + maxTitle);
      if (xw > 25) errors.push('slide ' + (i + 1) + ' text has ' + xw + ' words, max 25');
    });
  } else {
    const bw = wordCount(post.body);
    const [lo, hi] = lim.bodyWords;
    if (bw < lo || bw > hi) errors.push('body has ' + bw + ' words, needs ' + lo + '-' + hi);
  }
  String(wordsToAvoid || '').split(/[,;\n]/).map((w) => w.trim()).filter(Boolean).forEach((w) => {
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp('(^|[^\\p{L}])' + esc + '($|[^\\p{L}])', 'iu').test(all)) errors.push('uses the avoided word "' + w + '"');
  });

  const kit = brand || {};
  const offered = plainQuotes([kit.cta_default, kit.offer_link].filter(Boolean).join('\n'));
  const figures = unsourcedFigures(all, kit);
  if (figures.length) errors.push('figures not in the brand kit proof points: ' + figures.map((f) => '"' + f + '"').join(', ')
    + '. Remove them (numbers written in words count too); never invent results');

  // One proof point per post: count the proof-point lines whose figures the post quotes.
  const postNums = new Set(numbersIn(all));
  const quoted = String(kit.proof_points || '').split(/\r?\n/).map((l) => numbersIn(l))
    .filter((nums) => nums.length && nums.every((n) => postNums.has(n))).length;
  if (quoted > 1) errors.push('quotes ' + quoted + ' proof points; use at most one proof point per post');

  const backed = plainQuotes([kit.offer_details, kit.proof_points, offered].filter(Boolean).join('\n')).toLowerCase();
  const text = plainQuotes(all).toLowerCase();
  // A term counts only at the start of a word ("pilot" in "pilot program", not in "autopilot"); endings like "refunds" still match.
  OFFER_TERMS.filter((t) => new RegExp('(^|[^a-z])' + t).test(text) && !backed.includes(t)).forEach((t) => {
    errors.push('mentions "' + t + '", which is not in the brand kit offer details; never invent offer terms');
  });
  if (ANECDOTE_RE.test(plainQuotes(all)) && !ANECDOTE_RE.test(plainQuotes(kit.proof_points)))
    errors.push('tells a first-person anecdote (a test or experiment) that is not in the brand kit proof points; remove it');

  const ending = plainQuotes(post.body + '\n' + post.cta);
  if (PROMISE_RE.test(ending) && !PROMISE_RE.test(offered))
    errors.push('the ending promises to send something the brand kit does not offer; use the CTA or a genuine question instead');
  const asset = ending.match(ASSET_RE);
  if (asset && !new RegExp('\\b' + asset[2] + '\\b', 'i').test(offered))
    errors.push('the CTA offers a ' + asset[2].toLowerCase() + ' the brand kit does not offer; use the CTA or a genuine question instead');

  const emoji = (String(post.body + '\n' + post.cta).match(/\p{Extended_Pictographic}/gu) || []).length;
  if (emoji > lim.maxEmoji) errors.push(lim.maxEmoji ? 'at most ' + lim.maxEmoji + ' emoji, got ' + emoji : platform + ' posts use no emoji');

  post.slides.forEach((x, i) => {
    const sym = String(x.title).match(SLIDE_SYMBOLS);
    if (sym) errors.push('slide ' + (i + 1) + ' title uses "' + sym[0] + '"; write it in words');
  });
  return errors;
}

// Figures in text that the brand kit (proof_points, CTA, offer link) does not back: digits, money, % and numbers in words.
function unsourcedFigures(text, brand) {
  const kit = brand || {};
  const all = String(text || '');
  const offered = plainQuotes([kit.cta_default, kit.offer_link].filter(Boolean).join('\n'));
  const sourced = new Set(numbersIn([kit.proof_points, kit.offer_details, offered].join('\n')));
  const figures = [...new Set((all.match(FIGURE_RE) || []).map((f) => f.trim()))].filter((f) => {
    const nums = numbersIn(f);
    if (!/[%$€£₹]|\d\s?(x|k|bn)$/i.test(f) && nums.every((n) => Number(n) <= 10 || /^(19|20)\d\d$/.test(n))) return false; // counts, years
    return !nums.every((n) => sourced.has(n));
  });
  // Same rule for words: money and percentages always count, other numbers only above 10.
  (all.match(WORD_FIGURE_RE) || []).map((f) => f.trim()).forEach((f) => {
    const value = wordValue(f);
    const unit = /(dollar|buck|euro|pound|rupee|cent)s?$/i.test(f);
    const vague = !unit && !new RegExp('\\b(' + Object.keys(NUM_WORDS).join('|') + ')\\b', 'i').test(f); // "a few hundred"
    if (!vague && (unit || value > 10) && !sourced.has(String(value)) && !figures.includes(f)) figures.push(f);
  });
  return figures;
}

// repairPost(post, platform, format, wordsToAvoid, brand) -> { post, fixes[] }: deterministic fixes for what the model
// still gets wrong after its retries (P8). Never changes the input. Honesty first: a sentence with a figure the brand
// kit does not back is cut even if the body gets short; that is then flagged for the reviewer, not hidden.
const SENTENCE_RE = /[^.!?\n]+(?:[.!?]+|$)\s*/g;
const HASHTAG_RE = /(^|\s)#[\p{L}\p{N}_]+/gu;
function repairPost(post, platform, format, wordsToAvoid, brand) {
  const kit = brand || {};
  const fixes = [];
  const p = { ...post, slides: (post.slides || []).map((x) => ({ ...x })) };
  const cutFigures = (text, where) => String(text || '').split('\n').map((line) => {
    const kept = (line.match(SENTENCE_RE) || [line]).filter((sen) => {
      const bad = unsourcedFigures(sen, kit);
      if (bad.length) fixes.push('removed "' + sen.trim() + '" from the ' + where + ' (' + bad.join(', ') + ' is not in the proof points)');
      return !bad.length;
    });
    return kept.join('').trim();
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const noTags = (s) => String(s || '').replace(HASHTAG_RE, '').replace(/[ \t]+$/gm, '').trim();
  if (new RegExp(HASHTAG_RE.source, 'u').test(p.body + '\n' + p.cta)) {
    p.body = noTags(p.body);
    p.cta = noTags(p.cta);
    fixes.push('removed hashtags');
  }
  p.body = cutFigures(p.body, 'body');
  if (unsourcedFigures(p.cta, kit).length) {
    fixes.push('replaced the CTA "' + p.cta + '" (its figure is not in the proof points)');
    p.cta = String(kit.cta_default || '').trim();
  }
  p.slides.forEach((x, i) => { x.text = cutFigures(x.text, 'slide ' + (i + 1) + ' text'); });
  // Slide titles are short phrases, so only the figure itself goes ("15%+ reply rate proof" → "Reply rate proof").
  p.slides.forEach((x, i) => {
    const bad = unsourcedFigures(x.title, kit);
    if (!bad.length) return;
    let t = String(x.title);
    bad.forEach((f) => { t = t.split(f).join(''); });
    t = t.replace(/^[\s+:;,.–—-]+/, '').replace(/\s+[+]/g, ' ').replace(/^\+/, '').replace(/\s{2,}/g, ' ')
      .replace(/([:;,])\s*[+]?\s*/g, '$1 ').replace(/\s+([:;,.!?])/g, '$1').trim();
    t = t.charAt(0).toUpperCase() + t.slice(1);
    fixes.push('removed ' + bad.join(', ') + ' from the slide ' + (i + 1) + ' title (not in the proof points)');
    x.title = /[\p{L}\p{N}]/u.test(t) ? t : '';
  });
  p.slides = p.slides.filter((x) => x.title || x.text);
  // Hook too long: end it at the last sentence break (else comma or dash) that still fits; the rest starts the next line.
  const lim = WRITER_LIMITS[platform];
  const lines = p.body.split('\n');
  if (lim && wordCount(lines[0]) > lim.hookWords) {
    const first = lines[0];
    const fits = (n) => wordCount(first.slice(0, n)) <= lim.hookWords && wordCount(first.slice(0, n)) >= 2;
    const cut = [/[.!?:;](?=\s)/g, /[,—–](?=\s)/g]
      .map((re) => [...first.matchAll(re)].map((m) => m.index + 1).filter(fits).pop())
      .find((n) => n);
    if (cut) {
      lines.splice(0, 1, first.slice(0, cut).trim(), first.slice(cut).trim());
      p.body = lines.join('\n');
      fixes.push('shortened the hook to "' + first.slice(0, cut).trim() + '"');
    }
  }
  p.hook = p.body.split('\n')[0].trim();
  return { post: fixes.length ? p : post, fixes };
}

// repairAndCheck(...) -> { post, errors, fixes }: validate, and use the repaired post when it removes an invented figure
// (always, even if the body gets short) or breaks fewer rules. WF3 Final Drafts and the WF4/WF6 rewrites use it.
function repairAndCheck(post, platform, format, wordsToAvoid, brand) {
  const before = validatePost(post, platform, format, wordsToAvoid, brand);
  if (!before.length) return { post, errors: [], fixes: [] };
  const fixed = repairPost(post, platform, format, wordsToAvoid, brand);
  const after = validatePost(fixed.post, platform, format, wordsToAvoid, brand);
  const lied = before.some((e) => e.startsWith('figures not in'));
  if (fixed.fixes.length && (lied || after.length < before.length)) return { post: fixed.post, errors: after, fixes: fixed.fixes };
  return { post, errors: before, fixes: [] };
}

function postRow(f) {
  const row = Object.fromEntries(POST_COLUMNS.map((c) => [c, '']));
  return Object.assign(row, {
    post_id: f.post_id, workspace_id: f.workspace_id, role_id: f.role_id, angle_id: f.angle.angle_id,
    platform: f.platform, format: f.angle.format, pillar: f.angle.pillar, status: 'Draft', cycle: 0,
    hook: f.post.hook, body: f.post.body, cta: f.post.cta, slides_json: JSON.stringify(f.post.slides),
    edited_by_human: 'FALSE', publish_attempts: 0, created_at: f.now, updated_at: f.now,
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { POST_COLUMNS, baselineSection, writerHistory, writerPrompt, normalizePost, validatePost, unsourcedFigures, repairPost, repairAndCheck, postRow };
}
