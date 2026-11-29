# How Content Crew works

## The idea

A business is described once. Each week a crew of agents turns that description into a week of LinkedIn and Instagram posts, and a person approves every post. Nothing is published by the app.

## The crew

| Agent | Job | Tools | Output |
|---|---|---|---|
| **Planner** | Turns the business and the week's focus into goals and research questions | none | goals, questions |
| **Researcher** | Answers the questions from public web sources | `web_search`, `read_page` | a research brief: audience, ideal customer, competitors, sources |
| **Strategist** | Turns the brief into post ideas (the idea bank) and checks them | `check_angles` | ideas with pillar, hook, format, platform |
| **Writer** | Drafts one post from one idea, in the business's voice | `check_post` | hook, body, call to action, slides |
| **Brand Critic** | Scores the draft against the brand; weak drafts go back to the Writer (at most 2 rewrites) | none | score, verdict, specific feedback |
| **Designer** | Hashtags, a picture prompt, carousel slide plan | none | design for the post |

The tools are real code, not prompt wording: `check_angles` and `check_post` refuse banned words, unsourced figures, repeated topics and wrong lengths, so a model cannot talk its way past them. The Researcher can only cite pages its tools actually returned.

## The two ways a week is made

1. **Fresh research**: Planner, Researcher, Strategist, Writer, Critic, Designer, for the week.
2. **From the idea bank**: the Planner and Researcher are skipped (their result is stored with the bank). The Strategist only runs to top the bank up when the week has a focus or the bank is low. Ideas are picked by a small deterministic picker (platform fit, format mix, rotating pillars, focus first), written, checked and designed. Picked ideas are marked used when their post arrives, so nothing repeats.

Building the bank is a separate run: research once, then batches of 12 ideas (each batch told what is already in the bank) until there are about 40.

## Where things run

```
Browser                                        Server (Vercel, Next.js route handlers)
-------                                        ---------------------------------------
lib/orchestrator.js  --- one POST per agent -->  app/api/agents/[name]/route.js
  runs the crew, handles hand-offs, retries         gate(): visitor allowance, budget guard, kill switch
  keeps the week in the run page                    runs ONE agent (lib/agents/*), streams NDJSON events
lib/run-state.js (reducer) <-- events ---------     lib/llm.js: LiteLLM (Claude) | Gemini (free) | NVIDIA
localStorage: businesses, weeks, idea banks         lib/tools/web.js: search and page reading
Canvas: carousel slides, branded cards              app/api/image/route.js: picture providers, per-visitor limit
                                                    app/api/check/route.js: re-check an edited post (no model)
                                                    app/api/health/route.js: status, no secrets
```

Why the orchestrator is in the browser: each agent call is its own short server request (well inside serverless time limits), the run page can show every hand-off live, and **no database is needed**. All of a person's data stays in their browser.

## Replay

A replay is a recorded week: the crew's events with their timing, plus the Designer's output for each post, saved as `public/replays/<id>.json` by `scripts/record-replay.mjs`. The run page (`/app/run?replay=<id>`) loads that one static file and feeds the events through the same reducer a live run uses, with the waiting compressed and a speed control. It calls no model and no API route, it is never saved to the person's weeks, and actions that would need a model (ask the Critic again, rewrite, make a picture) are switched off. "Make visuals" plays back the recorded design. This lets a judge always see a complete run, instantly, even when live models are busy or the budget is paused.

## The first screen

`app/page.js` shows `components/HomeHero.js`: the animated Crew ring logo (`components/Logo.js`, also `app/icon.svg` for the browser tab), the name, and **Start creating**. The first time, that button slides up `components/IntroSlides.js`, six cards whose words live in `lib/intro-content.js` (a test keeps each card short). The sixth and last card is the demo: it embeds a small player that feeds the recorded replay through the same reducer a live run uses, so the demo plays inside the card with no model call, and pins "Open the app" and "Watch a full week" in the footer. A returning visitor (flag `crew.intro.seen.v1` in local storage) goes straight to the app from Start creating. The demo link appears nowhere else in the app; a test enforces that.

## The brand logo

A business can have a logo, uploaded in the business form. The browser shrinks it to a small PNG (transparency kept, at most about 150 KB) and keeps it with the business in local storage. `drawSlide` in `lib/slides.js` stamps it on a corner of every carousel slide, picture card and branded card, on a light badge by default, and moves titles and the cover's swipe hint out of its way (`lib/logo.js` holds the geometry). The logo is never sent to a model (`withoutLogo` strips it from every agent request), and saved weeks do not each carry a copy: they pick up the business's current logo when opened, so changing the logo or its corner updates the slides of earlier weeks too.

## What each part guarantees

- **Keys** are read only on the server from environment variables. No `NEXT_PUBLIC_` key exists. Errors and `/api/health` never contain a key.
- **Claude spend** is protected by three layers (`lib/limits.js`): a per-visitor hourly allowance, a budget guard that reads the key's remaining budget from the gateway and pauses Claude runs below a reserve, and a kill switch (`LIVE_RUNS=off`). Free mode (Gemini) has its own larger allowance and never touches the Claude budget.
- **Reliability**: model calls retry on rate limits and busy servers, a stalled answer is cut off at 45 seconds and retried, and the stream sends a heartbeat so proxies do not close it.
- **Human control**: every post is approved, edited (with a no-model re-check), or rejected with a reason; the Critic can be asked to review again; each post can be marked posted.
- **Prompt caching**: the stable part of each agent's instructions is cached on the Claude path, which lowers the cost of a week.

## Files worth knowing

| Path | What it holds |
|---|---|
| `lib/agents/definitions.js` and `*-prompt.js` | Each agent: schema, tools, prompt |
| `lib/agents/service.js` | Cleans and checks each request, runs the agent, streams events |
| `lib/orchestrator.js` | `runCrew` (a week) and `buildIdeaBank` (the bank) |
| `lib/idea-bank.js` | Bank storage and the pure functions: add, pick, mark used, top-up rules |
| `lib/carried/` | Dependency-free rules and picker from the earlier Content Studio project |
| `lib/limits.js` | Allowances, budget guard, kill switch |
| `lib/llm.js` | Provider clients, retries, fallback, free mode |
| `lib/slides.js`, `lib/images.js` | Carousel drawing and picture providers |
| `components/` | The screens (dashboard, plan form, run view, idea bank, review cards) |
| `tests/` | 245 tests with fake models and storage; no test calls a real model |
| `scripts/` | `predeploy` (publish checks), `smoke` (live checks), `check-llm`, `run-crew` |

## Tests and checks

`npm test` runs the 199 tests with fake network and storage. `npm run predeploy -- --full` adds the secret scan, lint and a production build. `npm run smoke -- <url>` checks a running copy without calling any model.
