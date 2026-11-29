# Content Crew

A crew of six Claude agents that plans, researches, writes, checks and designs a week of LinkedIn and Instagram posts for a small business. A person approves every post. Nothing is posted for you.

Built for the SSI Agent-A-Thon 2026 by one person. All businesses in the app are made up; the crew researches public web pages only.

**Live app:** see the submission (the production Vercel address).

## What it does

0. **The home page** greets you with the Crew ring logo and **Start creating**. The first time, six short visual cards slide up (the problem, the value, how the six agents work, safety, the road ahead, and a last card that plays the recorded demo week right there). After that, Start creating goes straight to the app, and "Watch the intro" brings the cards back.
1. **Tell the crew about a business once** (or try a sample business).
2. **Build an idea bank** once: the crew researches the audience and makes about 40 post ideas.
3. **Each week, plan it**: choose how many LinkedIn and Instagram posts, optionally a focus ("we are launching a winter blend"), and pick the ideas from your bank or run fresh research.
4. **Or watch a replay first**: a recorded week plays back with no model call. It is offered only on the intro's last card ("Watch a full week").
5. **Watch the crew work**: a live trace shows every agent, tool call and hand-off.
6. **Add your logo** (optional, in the business form): it is stamped on a corner of every slide and picture, on a light badge if you like.
7. **Review every post**: approve, edit, reject with a reason, or ask the Brand Critic to look again. Mark posts as posted.
8. **Download** the approved posts as a ZIP with pictures and carousel slides.

The agents: **Planner**, **Researcher** (web search and page reading), **Strategist** (idea bank), **Writer**, **Brand Critic** (sends weak drafts back, at most twice), **Designer** (hashtags, picture prompt, slides). Details are in [docs/architecture.md](docs/architecture.md).

## Run it yourself

Needs Node 24.

```bash
npm install
cp .env.example .env.local     # then fill in the keys you have
npm run dev                    # http://localhost:3000
```

- **Free mode** (header switch) runs everything on free Gemini models and needs only `GEMINI_API_KEY`. No Claude cost.
- **Claude mode** needs `LITELLM_API_KEY` and `LITELLM_BASE_URL` (the Agent-A-Thon gateway). Agents call Claude only through it.
- Keys live only in `.env.local` (git-ignored) or in the host's environment variables. See `.env.example` for every setting.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Develop, build, serve |
| `npm test` | 245 tests, with fake models and storage (no real model is called) |
| `npm run lint` | ESLint |
| `npm run check:llm` | Tests which LiteLLM wire format and tool calls work with your key |
| `npm run predeploy -- --full` | Secret scan, ignore rules, template check, lint, tests, build |
| `npm run smoke -- <url>` | Checks a running copy (no model call) |
| `node scripts/record-replay.mjs <sample> <id>` | Records a week as a replay file in `public/replays/` (free mode by default) |

## Keeping the budget safe

The Claude key has a fixed budget that also has to cover judging, so the server protects it: a per-visitor hourly allowance, a guard that pauses Claude runs when less than a reserve is left on the key, a kill switch (`LIVE_RUNS=off`), and a separate allowance for free mode. See `lib/limits.js` and [docs/deployment.md](docs/deployment.md).

## Deploying

[docs/deployment.md](docs/deployment.md) is the step-by-step guide: GitHub, Vercel, environment variables, private-window check, firewall rule, rollback.

## Data and privacy

There is no database. Businesses, weeks and idea banks are saved in the browser's local storage and never leave it, except as the text sent to the agents during a run. Use made-up or public data only.

## Project layout

`app/` pages and API routes, `components/` screens, `lib/` the crew, tools, limits and storage, `prompts/` the agent prompts as documents, `tests/`, `scripts/`, `docs/`, `plans/`.
