# Content Crew: what is left to build

Written Fri 27 Nov 2026. **One submission, made once everything below is complete**, before **Mon 30 Nov, 2:00 PM PKT**. A Vercel deploy during the work is for testing only; nothing is submitted until the end.

## Where things stand

**Built and checked (72 tests, lint and production build pass):**
- Five agents with a live trace: Planner, Researcher (web search and page reading), Strategist (idea bank), Writer, Brand Critic (scores, sends weak drafts back, at most 2 rewrites).
- A sixth agent, the Designer, picks hashtags and describes a picture.
- Human review on every post: Approve, Edit, Reject with a reason, Ask the Critic to review again.
- Sample businesses and a "describe your own business" form.
- Carousel slides drawn in the business colours, picture posts with an AI image (free Pollinations service) and a branded fallback card, downloads, copy text.
- Saved runs in the browser, reopened from a "Saved runs" page.
- Model providers: Gemini (free Flash-Lite), NVIDIA, and Claude through the LiteLLM gateway, with automatic waits on rate limits and an optional backup provider.

**Running on:** Gemini's free tier. No key for LiteLLM or Tavily yet. Nothing is committed, pushed or deployed.

---

## A. Required to qualify

The deck's entry filter can remove an entry before scoring, so these come first.

### A1. Switch the agents to the LiteLLM key
**What:** Run all agents through the organizers' LiteLLM gateway (`claude-sonnet-5-5` for reasoning, `claude-haiku` for quick steps) instead of Gemini.
**Why:** The deck requires agents to "call Claude through your LiteLLM key" and lists it as pass or fail.
**Work:** Set the provider and key, run `npm run check:llm` (it tests both wire formats and tool calls), tune any prompt that behaves differently on Claude, and measure the real cost of one run against the $25 budget (which also has to cover judging).
**Done when:** A full run, including a rejection, an edit and visuals, works on LiteLLM, and the cost per run is known.
**Needs from you:** the LiteLLM key, saved in `.env.local` and later in Vercel (never pasted into chat).

### A2. Put the code on GitHub
**What:** Commit the work to a public repo with no keys in it.
**Done when:** The repo is public, `git grep` finds no keys, and `.env.example` has empty values.
**Needs from you:** an empty public GitHub repo (the GitHub CLI is not installed here, so you create it and give me the URL).

### A3. Deploy to Vercel and test the live app
**What:** Deploy from the repo and run everything on the live address.
**Why:** Evaluators open a public `.vercel.app` URL. The app has only run locally so far, so streaming responses, function time limits and the bundled helper files are untested there.
**Done when:** In a fresh private window, a full run works on the live URL, and the live health check reports the right provider.
**Needs from you:** a Vercel account linked to GitHub, and the environment variables set in Vercel.

### A4. Safe agent settings
**What:** Switch Claude Code to **Accept Edits** mode for the rest of the build. The rules require it; this session has been in auto mode.

### A5. The submission itself (once, at the end)
**What:** Fill in the portal's Submit page: GitHub repo URL, live URL, and a short summary of how the agents work together.
**Done when:** The summary is written (a draft is in the last section) and a final check on the live URL has passed.

---

## B. Keeping the live app up through judging

The app runs on limited quotas, so a few visitors could use them up. These protect it.

### B1. Limits on live runs
**What:** A daily cap on live runs and a rate limit per visitor, enforced on the server. A cost ceiling per run that stops a runaway one and keeps what is done.
**Why:** The agent route currently has no limit, so anyone with the URL could drain the key.
**Done when:** The cap is enforced on the server, the page shows runs left today, and a visitor past the limit sees a clear message with the replay option.

### B2. Replay mode
**What:** A "Watch a replay" button that plays back a recorded run through the same trace and review screens, instantly and at no cost, with a speed control.
**Why:** Judges always see a complete working example, even when the live model is busy or the daily cap is reached. It also keeps the $25 for judging.
**Work:** Record two runs on the final model setup (including visuals), save them with the app, and build the player.
**Done when:** Replay plays from the Start page without any model call, and looks the same as a live run.

### B3. Clear failure messages
**What:** Plain-language states for: the model is down, the daily cap is reached, search failed, a picture failed, a run was stopped.
**Done when:** Each of those cases has been triggered once and shows a message that says what to do.

### B4. Run speed
**What:** Measure how long a full live run takes on LiteLLM and trim calls if it is slow.
**Why:** On Gemini's free tier a run takes 3 to 5 minutes because agents wait out the per-minute limit. Claude through LiteLLM should be much faster (60 requests a minute), but that is not measured yet.

---

## C. Features not built yet

### C1. Weekly posting calendar
**What:** Give each approved post a posting slot (day and time in a chosen time zone, no double-booking) and show the week as a calendar, with each post opening to its text, hashtags and visuals.
**Why:** It turns a pile of posts into a plan someone can follow, which is what a real marketing team needs.
**Work:** The slot-booking helper is already copied over; it needs settings (days, times, time zone), a Week view and an export (CSV).
**Done when:** Approved posts land on a calendar, edits move or re-book them, and the week exports.

### C2. LinkedIn carousel as a PDF
**What:** Download a LinkedIn carousel as a single PDF, the format LinkedIn expects for document posts. Today carousels download as separate PNGs.

### C3. Better research sources
**What:** Use Tavily search when a key is set, so the research brief cites real, relevant pages.
**Why:** The Wikipedia fallback often returns loosely related pages, which weakens the research and the sources judges see.
**Needs from you (optional):** a free Tavily key (about 1,000 searches a month).

### C4. Review the picture prompt, and retry only the picture (built)
**What:** For a picture post, the Designer writes the picture prompt and shows it in an editable box before anything is generated. The person can edit it, press "Make the picture" (or use a branded card instead, or ask the Designer for a new prompt), and "Make the picture again" repeats only the picture step with the current prompt.
**Checked live:** the Designer's prompt appeared, a too-short prompt was refused with a message, my edited prompt was the exact text sent to the picture service, the picture matched it, and the prompt and picture were saved with the run. A new Designer prompt keeps an existing picture until the next one is made.

### C5. Business management: save, edit, delete, and choose before running
**What:** A business library in the browser. A person can save a business, edit it later, delete it, and choose which one to run before the crew starts.
**Why:** Today there are three built-in sample businesses and a "describe your own" form whose business exists only for that one browser tab. To change a single detail or run the same business again, the person has to retype everything. A real team works with the same few businesses week after week.

**How it works**
- **Business list page** (`/businesses`):
  - One card per business. The three built-in samples are read-only and have a "Duplicate to edit" button.
  - A saved business has Run, Edit, Duplicate and Delete. Delete asks for confirmation on the page itself (no browser pop-up).
  - A "New business" button opens the form.
- **Create and edit form:** the fields the form has now (name, kind, description, audience, tone of voice, words to use and avoid, call to action, what the posts may promise, posts per platform), plus **three brand colour pickers** so slides and picture cards use the business's own colours. Inline messages for missing or invalid fields, with a reminder to use made-up or public information only.
- **Choose before running:** the Start page shows a business picker (all saved businesses and the samples). "Run the crew" runs the one chosen, and the last choice is remembered. The run page shows which business is running and offers "Change business".
- **Where it is kept:** this browser (`localStorage`), not on a server. Each business has its own id and edit time, up to 20 are kept, and a full or blocked store gives a clear message instead of failing silently.
- **Deleting and editing never break history:** a saved run already keeps its own copy of the business it ran for, so deleting or changing a business does not change or remove old runs, and they still open and re-run as before.
- **Server stays stateless:** the chosen business is sent with each agent call, as now. The server already trims every field and limits its length, and always reads a built-in sample from its own copy, so a saved business must never use a sample's id (saved ones get ids like `biz_...`).
- **Replaces the one-off form:** `/custom` goes away (it redirects to the new-business form), and a business created there is saved automatically.
- **Optional, if time allows:** export a business as a small JSON file and import it back, so it can move between browsers.

**Done when:**
- A business can be created, edited, duplicated and deleted, and the list survives a page refresh.
- The Start page lets a person choose any business and run it, and the run uses the latest saved version.
- Brand colours chosen in the form appear on that business's slides and picture cards.
- Deleting a business leaves its earlier runs openable in Saved runs.
- Invalid input is blocked with a clear message, and a sample can never be overwritten or spoofed.
- Automated tests cover saving, validation, the 20-business limit and storage errors, and the screens work on a phone.

**Work:** a small storage module like the history one, the list and form pages (reusing the current form), the picker on the Start page, and a pass over the run page to name the business and let it be changed. About half a day.

### C6. Agent inspector: see what each agent is, what it was given, what it produced, and how good it was
**What:** A way to open any agent and see everything about it: its role, its system prompt, the model and tools it uses, the input it received in a run, the raw output it produced, and simple quality measures for that output.
**Why:** Today the run page shows the plan, the research brief, the idea bank and the posts, but a person cannot tell how good an agent's work was, and cannot see the instructions each agent follows. Seeing the prompts and the raw work makes the system understandable and trustworthy, and it shows judges the orchestration, which the deck asks for.

**Part 1: an "Agents" page** (`/agents`, also linked from "How it works")
- One section per agent: Planner, Researcher, Strategist, Writer, Brand Critic, Designer.
- For each: its **role in one sentence**, **which agent hands it work and which it hands to**, the **model it uses** (the reasoning model or the fast one, and the actual model name on the current provider), its **tools** (for example web search and page reading for the Researcher), its **limits** (maximum tool calls, maximum reply size), and the **format of its answer**.
- The **full system prompt**, shown as the text the agent really receives. It is generated from the same code the agents run, using a sample business, so it can never drift from the real thing. A copy button on each prompt.
- A note that prompts contain no keys or private data.

**Part 2: a per-run inspector** (on the run page: click an agent in the pipeline, or "Details" on a trace row)
- **What it was given:** a short summary of the input (for example, the Strategist received the research brief and the plan), with the full input expandable.
- **What it produced:** the raw output as formatted JSON, expandable, plus a copy button.
- **How it ran:** the model and provider that answered, tokens in and out, time taken, tool calls made, whether the answer needed a repair, and whether the backup provider or a rate-limit wait was involved.
- For the Writer and Critic, which post it was working on (one entry per post), including each rewrite round.

**Part 3: quality measures for each agent** (shown in the inspector and as a small "Run quality" summary on the run page)
- **Planner:** number of goals and research questions, and whether the post counts match the request.
- **Researcher:** searches made, pages read, sources found, how many sources were really cited, and a warning when it searched very little.
- **Strategist:** how many ideas it proposed, how many passed the checks and how many were dropped (with the reason for each), the mix of pillars, hooks and formats against the rules, which ideas were picked, and the warnings the picker raised. None of this is shown today, even though it is already computed.
- **Writer:** how many drafts needed rule fixes, which fixes were applied automatically, and which issues remain.
- **Brand Critic:** the score for each post, how many were sent back, how many passed first time, and the feedback it gave.
- **Designer:** hashtags chosen, whether a picture was made or the branded card was used, and from which service.
- **Run summary:** average Critic score, posts passed without a rewrite, posts flagged, total tokens, time and cost.

**Done when:**
- `/agents` lists all six agents with their real system prompts, models, tools and limits, and the prompt text matches what the code sends.
- After a run, clicking any agent shows its input, raw output and run details, including each Writer and Critic round per post.
- The Strategist's dropped ideas and warnings are visible, with reasons.
- A "Run quality" summary appears on the run page, and it is also kept in saved runs and in Replay.
- Automated tests check that the prompt shown is the prompt used, and that the quality measures are computed correctly from sample outputs.

**Work:** record each agent's input summary, duration and repair information in the events the server already sends, store them in the run state and saved runs, add the Agents page and the inspector panel, and add the quality measures as small pure functions that are easy to test. The recorded Replay runs must include this detail, so build this before recording them. About half to one day.

---

## D. Docs and presentation

Judges score "presentation and live product" and look for the orchestration to be visible.

### D1. "How it works" page
**What:** A page in the app with the agent table (who does what, what each hands to the next), the architecture diagram, the tools, and the guardrails (limits, free models, human review).

### D2. Architecture doc in the repo
**What:** `docs/architecture.md` with a diagram of the agents and handoffs, the request flow, and where each limit applies. The deck says judges can use a diagram in the repo to see the orchestration.

### D3. README
**What:** What the product does, the agents, how to run it locally, the environment variables, the tech used, and the third-party services (Vercel, the LiteLLM gateway, Tavily, Pollinations, Wikipedia).

### D4. Polish pass
**What:** Check phone layout, dark mode, loading and empty states, keyboard access and visible focus on every page. Fix what looks off.

---

## E. Quality and clean-up

### E1. Test what has never been exercised
**What:** The Download PNG, ZIP and Copy buttons were never run (the browser pane cannot observe downloads). Test them by hand on the live app. Add automated tests for the Visuals section and the saved-run flow.

### E2. Remove the dead NVIDIA key
**What:** The NVIDIA key in `.env.local` is refused, so remove it or replace it, so it cannot cause confusing failures.

### E3. Tidy
**What:** Remove unused copied code (`lib/carried`'s slide builder, assign-slots until C1 uses it), keep `.env.example` current, and make sure `npm test`, `npm run lint` and `npm run build` all pass at the end.

---

## Order of work

1. **A4** now (Accept Edits mode).
2. **B1** run limits, so nothing can drain the keys while the rest is built.
3. **A2, A3** commit, push and deploy for testing only. Nothing is submitted.
4. **A1** switch to LiteLLM, measure cost and speed (**B4**).
5. **B3** failure messages, and the **B2** Replay player (the recordings themselves are made after step 6).
6. **C5** business management (save, edit, delete, choose before running), then **C6** agent inspector (before recording Replay runs, so they carry the detail), then **record the two Replay runs (B2)** on the final model setup, then **C1** posting calendar, then **C2** and **C3** as time allows (**C4** is built).
7. **D1, D2, D3** docs, then **D4** polish.
8. **E1, E2, E3** testing and clean-up.
9. **Final check** on the live URL, then **A5** the single submission.

If time runs short, cut in this order: C2, C3, then D4. Never cut A, B1, B2, C5 or D2.

## Open decisions

- **Backup provider in production:** the plan is Claude through LiteLLM only. Gemini stays for local testing, because a quiet fallback to another provider might break "through your LiteLLM key".
- **Pictures:** the free service allows one picture per 45 seconds per address. Accept slow pictures with the branded fallback, or add a free Pollinations account key (untested).

## Draft of the submission summary

> Content Crew plans, researches, writes, checks, designs and schedules a week of LinkedIn and Instagram posts for a business. Agents hand work to each other: a Planner sets the goals and research questions, a Researcher answers them from public web sources, a Strategist turns the research into post ideas, a Writer drafts each post, a Brand Critic scores it and sends weak drafts back for a rewrite, and a Designer makes hashtags, pictures and carousel slides. A person approves, edits or rejects every post. A live trace shows each agent's steps, tool calls and handoffs, and every run can be reopened from saved history or watched as a replay.
