# Deployment guide (GitHub, then Vercel)

Plan for Monday 30 Nov 2026. Submissions close **2:00 PM PKT**, so aim to be finished by **12:00 PKT** and keep two hours spare. Submit **once**, after everything below is ticked.

Vercel's pages change often. Where this guide describes a Vercel screen or limit, it says what to look for; if the screen differs, trust the screen and check the result with the smoke test, which does not depend on any dashboard.

---

## 0. Before you start (tonight)

- [ ] `npm run predeploy -- --full` passes (keys, ignore rules, lint, tests, build).
- [ ] `.env.local` holds your keys on this machine only. It is git-ignored; the predeploy check proves it.
- [ ] You have a GitHub account, a Vercel account (sign in with GitHub), and the LiteLLM key (the Agent-A-Thon one).
- [ ] The key's budget: run the spend check once (it only reads) so you know the starting figure.

## 1. Put the code on GitHub (public)

The rules require a **public** repository. Public means anyone can read every file and every old commit, which is why the key checks matter.

1. On github.com, create a new **empty public** repository named, for example, `content-crew`. Do not add a README, licence or `.gitignore` (the project has them).
2. Before the first push, turn on **push protection** so GitHub blocks a pushed secret: repository **Settings**, **Code security**, **Secret protection** (the wording has changed over time), switch on **Push protection**.
3. Commit and push (replace the URL):

```powershell
git add -A
git status
```

   Read the `git status` list. It must **not** show `.env.local`. Then:

```powershell
git commit -m "Content Crew: agents, idea bank, limits, docs"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/content-crew.git
git push -u origin main
```

4. Open the repository in a private window and confirm: the code is visible, `.env.example` is there with empty values, `.env.local` is not.

> The repository currently has one commit from `create-next-app`, so history is small and clean. `npm run predeploy` checks the history as well.

## 2. Create the Vercel project

1. vercel.com, **Add New**, **Project**, import the GitHub repository.
2. Framework preset: **Next.js** (auto-detected). Leave the build and output settings as they are.
3. **Do not deploy yet.** Open **Environment Variables** first (next section). A deploy without the keys works but every run fails.
4. Node version: the project pins `24.x` in `package.json`. In **Settings, General, Node.js Version** it should show 24.x. If it shows a different one, set it to 24.x.

## 3. Environment variables (Vercel, Project Settings)

Add these for **Production** (and Preview if you want preview deploys to work). Mark the keys as **Sensitive** when Vercel offers it, so their values cannot be read back from the dashboard.

| Variable | Value | Needed | Notes |
|---|---|---|---|
| `LLM_PROVIDER` | `litellm` | yes | Claude through the organizers' gateway: the rules' pass/fail item |
| `LITELLM_API_KEY` | the Agent-A-Thon key | yes | Sensitive. Never in the repo, chat or screenshots |
| `LITELLM_BASE_URL` | `https://apissidevbuddy-qa.ssidecisions.com/litellm/v1` | yes | Same as `.env.example` |
| `LLM_API_FORMAT` | `anthropic` | yes | |
| `MODEL_REASONING` | `claude-sonnet-5-5` | yes | |
| `MODEL_FAST` | `claude-haiku` | yes | |
| `GEMINI_API_KEY` | your free Google key | recommended | Sensitive. Powers **Free mode**, so visitors can try the app with no Claude cost |
| `ALLOW_FREE_MODE` | `true` | recommended | |
| `FREE_ONLY` | `true` | yes | |
| `LLM_FALLBACK` | leave empty | | There is no NVIDIA key on the server, so a fallback would only add confusion |
| `JINA_API_KEY` | your free Jina key | recommended | Sensitive. Better web search; without it search falls back to Wikipedia |
| `LIMIT_MAIN_PER_HOUR` | `60` | optional | Claude requests per visitor per hour (about 3 weeks) |
| `LIMIT_FREE_PER_HOUR` | `240` | optional | Free-mode requests per visitor per hour |
| `LIMIT_IMAGE_PER_HOUR` | `15` | optional | Pictures per visitor per hour |
| `BUDGET_RESERVE_USD` | `3` | optional | Live Claude runs pause when less than this is left on the key. See the note below |
| `LIVE_RUNS` | `on` | optional | The kill switch: set to `off` and redeploy to stop all Claude runs at once |
| `IMAGE_PROVIDERS` | `pollinations` (or `cloudflare,pollinations`) | optional | See `.env.example`. Cloudflare needs a free account and two more variables |

Do **not** set any `NEXT_PUBLIC_` variable for a key. Those are sent to every visitor's browser.

**About the budget reserve.** The guard reads the key's spend from the gateway before each Claude request and refuses when less than the reserve is left. The reserve exists because the same $25 has to cover judging. With $1.01 spent today, $3 is a sensible floor. If the gateway cannot be reached, the guard does not block (it fails open, so one bad moment does not stop everyone); the per-visitor limit still applies.

After saving the variables, **Deploy**.

## 4. Check the live app (do this in a private window)

Vercel's **Deployment Protection** can put a Vercel login in front of an app. For a public submission nobody may need to sign in.

1. Open the project's **production domain** (the short `your-project.vercel.app` address shown under **Domains**) in a **private window**. Do not use the long address with random letters; those per-deployment addresses may stay protected and are not the ones to submit.
2. If you see a Vercel login page: **Settings, Deployment Protection**, set protection so that the **production** deployment is public (for example, Standard Protection with the production domain public, or turn Vercel Authentication off). Reload in the private window.
3. Run the smoke test from this machine against the production domain:

```powershell
npm run smoke -- https://YOUR-PROJECT.vercel.app
```

   Expected: every line PASS, and `liveRuns: on`. The smoke test makes **no model call**.
4. Open `/app/run?replay=ironleaf-free` in the private window: the recorded week should play and finish with no model call. Then switch **Free mode on** and run one small week on a sample business (1 LinkedIn and 1 Instagram). This confirms streaming, the time limits and the files all work on the real host, at no Claude cost.
5. Check the spend did not move (read-only):

```powershell
bash "C:\Users\skhurram\AppData\Local\Temp\claude\8ff19acd231d3d2b\8da64036-7184-4dbe-9b27-0bbd544ae5ec\scratchpad\spend.sh"
```

6. Run **one** small Claude week with Free mode off (a 1 + 1 week costs about 15 to 20 cents), to prove the LiteLLM path works on Vercel. Check the spend moved by cents, not dollars. Do this once; there is no need to repeat it.

## 5. Protect the budget (second line of defence)

The app already limits each visitor and watches the key's budget. The in-app allowance is kept in memory, and on a serverless host memory can be reset when an instance restarts, so add Vercel's own rule:

1. Project, **Firewall** (the name may be **Security**), **Custom Rules** or **Rate limiting**, **Add rule**.
2. Condition: **Request path** starts with `/api/`.
3. Action: **Rate limit**, for example **30 requests per 1 minute per IP**; on exceeding, return **429**.
4. Save and **Publish** the change (Vercel firewall changes need publishing).

If the app is ever hit by a flood: **Firewall, Attack Challenge Mode** turns on a challenge for all visitors within seconds. It is the emergency switch; remember to turn it off afterwards, because it also challenges judges.

Two more switches to know:

- **Stop live Claude runs now:** set `LIVE_RUNS` to `off`, redeploy. Free mode keeps working.
- **Budget is gone:** nothing to do. The guard pauses Claude runs by itself and the page tells visitors to turn on Free mode.

## 6. Watch it while judging happens

- Vercel keeps runtime logs for a short time on the free plan (about an hour), so they will not help after the fact. If you want to watch live, open the project's **Logs** tab and leave it open.
- Check the key's spend now and then with the spend script above.
- After the deadline, keep the project and the key as they are. The rules say the app must stay up through judging.

## 7. If something goes wrong

| Symptom | Likely cause | Fix |
|---|---|---|
| Vercel login page in the private window | Deployment Protection | Section 4, step 2 |
| Health says `provider ... ready: false` | A variable is missing or has a typo | Check the table in section 3; redeploy |
| Runs fail at once with a "budget" or "switched off" message | `LIVE_RUNS=off`, or the reserve was reached | Check `LIVE_RUNS`; check the spend; use Free mode |
| Runs stop after about a minute with no message | A function time limit is lower than expected | Vercel Project, **Settings, Functions**, check the maximum duration; the agent route asks for 180 s |
| Everything is slow | The free Gemini tier is busy | The app waits and retries by itself; Claude mode is faster |
| A deploy broke something | A bad change | Vercel, **Deployments**, find the last good one, **Instant Rollback** (the `...` menu, **Promote to Production**) |
| A key was pasted somewhere public | Human error | Treat it as leaked: ask the organizers for a new key, replace it in Vercel and `.env.local`, redeploy |

## 8. The submission (once, at the end)

1. Open the portal's submit page.
2. GitHub repository URL (the public one).
3. Live URL: the **production domain**, tested in a private window.
4. Summary: paste from `docs/submission-draft.md`, then trim to the form's limit.
5. Re-run `npm run smoke -- <live url>` one last time. Then submit.

## Quick checklist for the day

- [ ] `npm run predeploy -- --full` passes
- [ ] GitHub push protection on; repo public; `.env.local` not in it
- [ ] Vercel variables set (keys marked Sensitive)
- [ ] Production domain opens in a private window with no login
- [ ] `npm run smoke -- <url>` all PASS, `liveRuns: on`
- [ ] One free week and one small Claude week done on the live URL; spend moved by cents
- [ ] Vercel rate-limit rule on `/api/` published
- [ ] Submission summary pasted; submit once
