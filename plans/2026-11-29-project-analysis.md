# Content Crew: business analysis and suggestions

Written Sun 29 Nov 2026, the day before the deadline (Mon 30 Nov, 2:00 PM PKT). Competitor and market statements come from general knowledge, not live checks; treat them as framing, not evidence.

## 1. What the product is, in one paragraph

A small business tells the crew about itself once. Each week the crew plans, researches, writes, checks and designs a week of LinkedIn and Instagram posts, and a person approves every post before anything is final. It posts nothing itself. Six agents hand work to each other and the page shows every step, so the owner can see why a post says what it says.

## 2. Who it is for and the problem it solves

| Persona | Pain | What they get |
|---|---|---|
| Owner of a small shop or studio (1 to 10 people) | No time or marketing skill; posts in bursts, then goes quiet | A week of posts in minutes, in their own voice, that they only have to approve |
| Freelance marketer with several small clients | Writing and checking for each client eats the margin | One business profile per client, a reusable idea bank each, fast weekly runs |
| Founder doing their own LinkedIn | Knows the topics, hates the blank page | An idea bank to pick from, with the unsourced claims and banned words already caught |

The pain is not "AI can write a post" (every tool does that). It is **consistency without a blank page, and trust**: the posts must not invent figures, must not repeat last week, and must sound like the business. That is where the crew design earns its place.

## 3. How it differs from what exists

General-purpose chat assistants write one post on request and forget the business. Social schedulers with AI helpers (Buffer, Hootsuite, Later and similar) are built around posting, not around checking and variety. Writing suites (Jasper, Copy.ai) have brand voice but no visible, reviewable process. Content Crew's differences, in order of strength:

1. **A separate checker.** The Brand Critic reviews every draft against the brand and sends weak ones back (at most 2 rewrites). Rules for banned words and unsourced figures are code, not just prompt wording.
2. **A visible, reviewable process.** Trace, per-agent inspector and hand-offs. Judges and customers can see the crew work.
3. **Memory that stops repetition.** Earlier weeks feed the avoid list, and the idea bank marks ideas used.
4. **The reusable idea bank.** Research once, pick from about 40 ideas for many weeks, top up when there is a focus.
5. **Human approval on every post**, with edit, reject-with-reason and re-check.

Honest weak spots: no real posting or scheduling, no analytics loop (we do not learn what worked), pictures are free-tier quality, and data lives only in the browser.

## 4. Unit economics (the part a customer or judge will ask about)

- A full fresh week on Claude measured at roughly **$0.40** (about 20 model calls, with prompt caching). On the $25 key that is about 60 weeks, shared with judging.
- A week from the idea bank skips the Planner and Researcher, the two steps that read the web. It is the cheaper path (estimate: about a third less; not measured on Claude, only token counts in free mode: about 49k tokens for 3 posts including a 12-idea top-up).
- Free mode (Gemini) costs nothing against the key and is what all testing used. LiteLLM spend after today's testing: $1.0106 of $25, unchanged.
- At a price of, say, $20 a month per business, one week of Claude is about 2 percent of revenue. The product is cheap to run; the hard part is trust and distribution, not cost.

## 5. Hackathon fit

The kickoff deck's pass/fail items: Claude through the organizers' LiteLLM key (done, with a spend guard), public GitHub repo (you create it; no keys inside), live public Vercel URL, keys only in environment variables, made-up or public data only, one submission. Likely scoring themes: agents that genuinely collaborate (Planner, Researcher, Strategist, Writer, Critic, Designer with real tools and hand-offs), a human in the loop, a working live demo, and robustness. The app answers all four. I do not have the scoring weights, so I would not claim more than this.

## 6. Risks, ranked by how much they could hurt on judging day

| # | Risk | Likelihood | Impact | What reduces it |
|---|---|---|---|---|
| 1 | The live URL fails or is behind Vercel's login | Medium (first deploy) | Fatal | Test the URL in a private window; smoke script; turn off Deployment Protection for production |
| 2 | Budget drained by visitors before or during judging | Medium | High | Done: per-visitor allowance, budget guard that pauses at $3 left, kill switch; Vercel firewall rate rule as a second line |
| 3 | A live run is slow or fails in front of a judge | Medium | High | Replay mode (two recorded weeks); Free mode as a fallback; clear failure messages |
| 4 | In-memory limits reset on serverless cold starts | High | Low | Known and accepted; the budget guard reads the real spend from the gateway so it does not depend on memory |
| 5 | Free image service gives weak or watermarked pictures | High | Medium | Branded fallback card exists; Cloudflare FLUX (free account) is built and waiting for keys |
| 6 | Browser-only storage: clearing site data loses weeks and banks | Medium | Medium | Add export and import of all data (Section 7, item 6) |
| 7 | Function time limit on long runs | Low | High | Each agent is its own request (under the limit); streaming with a heartbeat; confirm the limit in the Vercel dashboard |

## 7. Improvements and suggestions

Ordered by value for the deadline. "Cost" is my estimate of build effort.

**Must do before submitting (tomorrow morning)**

1. **Deploy and test the live URL** with the smoke script and a free-mode run in a private window. Cost: 30 minutes. Biggest single risk.
2. **Set Vercel environment variables and the firewall rate rule**, and check the app's health reports `liveRuns: on`. Cost: 15 minutes.
3. **Turn on GitHub push protection** and run the predeploy check (secrets scan, lint, tests, build). Cost: 10 minutes.
4. **Write the submission summary** (how the agents work together). A draft is in `docs/submission-draft.md`.

**Strongly recommended (if time remains tonight)**

5. **Replay mode** (BUILT on 29 Nov with one free-mode recording; a Claude-quality recording is optional and costs about 40 cents), so a judge always sees a finished run instantly and for free. This also protects the budget. Cost: 2 to 3 hours. This is the best remaining value for judging.
6. **Export and import of all data** (businesses, weeks, banks) as one JSON file. Removes the "my data vanished" risk and is a good story for "your data stays yours". Cost: 1 hour.
7. **Better free pictures**: create the free Cloudflare account and set the two variables. Cost: 15 minutes of yours, then a quick test. Parked at your request.

**Good next steps after the hackathon**

8. **Brand voice from samples**: paste three past posts, the Writer matches them. Strongest quality lever for real customers.
9. **Weekly calendar with posting slots** (day, time, time zone, no double booking) and a downloadable calendar file.
10. **Learn from results**: let the owner mark which posts did well; feed that into the Strategist's next batch.
11. **Real accounts and a database** (so data follows the person across devices), then teams and approval by a second person.
12. **Posting integrations** (LinkedIn and Instagram APIs) behind an explicit "post for me" action, keeping approval first.
13. **More platforms and languages** once the two core ones are solid.

**Small polish found while testing today** (fixed or listed)

- Fixed: the build page said "Roasters's" and "it already has some" mid-run.
- Fixed: removed the unused `luxon` dependency, the five leftover starter images, an unused helper file, and the dead "last business" code.
- Open: deleting an idea has no confirmation (acceptable, ideas are cheap, but "undo" would be kinder).
- Open: a bank build overshoots the target by up to one batch (48 for a 40 target). Harmless; the text says "about 40".

## 8. Suggested three-minute demo (for the video or a live walk-through)

1. **Dashboard** (10 s): "Each business has its own weeks and its own idea bank."
2. **Idea bank** (30 s): 40-plus ideas, filter, skip one, add your own. "Research once, reuse for weeks."
3. **Plan a week** (20 s): pick from the bank, type a focus ("winter blend launch"). Point at the cost line: only writing, checking and design run.
4. **The crew at work** (60 s): watch the trace; open the Writer's input; show the Critic sending a draft back.
5. **Review** (40 s): edit a post, reject one with a reason, approve two, mark one posted.
6. **Download** (10 s): the ZIP of approved posts with pictures and slides.
7. **Close** (10 s): "Free mode costs nothing; Claude mode is guarded by a budget limit; everything is human-approved."

## 9. What I would tell the judges in one sentence

"Content Crew is a team of six Claude agents that plans, writes and double-checks a week of posts for a small business, shows its work, and never publishes without a person's approval."
