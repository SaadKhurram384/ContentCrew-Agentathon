"use client";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, Download } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { runCrew, reviseWithFeedback, reviewPost, makeVisuals, generatePicture } from "@/lib/orchestrator";
import { initialState, reduce } from "@/lib/run-state";
import { isSavedId, loadBusinessOnce, withCurrentLogo } from "@/lib/businesses";
import { withoutLogo } from "@/lib/logo";
import ReplayBar from "@/components/ReplayBar";
import { REPLAY_ID, playEvents, validReplay } from "@/lib/replay";
import { loadSavedOnce, parseRuns, releaseSaved, saveRun, snapshotHistory } from "@/lib/history";
import { renderSlides, shrinkImage } from "@/lib/slides";
import { saveZip } from "@/lib/download";
import { cleanList, cleanPlan, readPlanHandoff } from "@/lib/plan";
import { recentTopics, runWeek, weekLabel } from "@/lib/weeks";
import { getBank, markUsed, saveBank } from "@/lib/idea-bank";
import { weekFiles, weekZipName } from "@/lib/week-zip";
import { httpHref } from "@/lib/safe-url";
import Pipeline from "@/components/Pipeline";
import AgentInspector from "@/components/AgentInspector";
import RunQuality from "@/components/RunQuality";
import Trace from "@/components/Trace";
import PostCard from "@/components/PostCard";

const STATUS = {
  idle: "Ready",
  running: "The crew is working",
  done: "Finished",
  failed: "Stopped by an error",
  stopped: "Stopped",
};

function Section({ title, children, open = false }) {
  return (
    <details open={open} className="rounded-xl border border-line bg-surface p-4">
      <summary className="cursor-pointer font-display text-base font-semibold">{title}</summary>
      <div className="mt-3 text-sm">{children}</div>
    </details>
  );
}

const List = ({ items }) => <ul className="list-disc space-y-1 pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;

// The picture state of a post that uses the business-colour card instead of a generated picture.
const brandedCardPatch = () => ({ hero: null, heroSource: "pattern", heroError: null, pictureAt: Date.now() });

// One line of the "Finish the week" checklist.
function StepRow({ done, label }) {
  return (
    <li className="flex items-center gap-2 py-1">
      <span aria-hidden="true" className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${done ? "bg-accent text-accent-fg" : "bg-code"}`}>
        {done ? <Check size={12} strokeWidth={2.5} /> : null}
      </span>
      <span className={done ? "text-fg" : "text-muted"}>{label}</span>
    </li>
  );
}

// A built-in sample comes from the code, a saved business from this browser's storage. Both are read once per page.
const noSubscribe = () => () => {};

// A run has an id from the moment it is planned: /run?new=<id> starts that run once, and opening the same address again
// (a refresh, the back button) shows the saved run instead of paying for a second one. /run?run=<id> opens a saved run.
export default function RunView() {
  const router = useRouter();
  const params = useSearchParams();
  const bizId = params.get("biz") || "";
  const runParam = params.get("run") || "";
  const newId = params.get("new") || "";
  const replayParam = params.get("replay") || "";
  const replayId = REPLAY_ID.test(replayParam) ? replayParam : replayParam ? "bad" : ""; // a recorded run to play back, no model involved
  const loadId = runParam || newId;
  // localStorage only exists in the browser: the server render sees null and shows the loading line.
  const picked = useSyncExternalStore(noSubscribe, () => (!runParam && bizId ? loadBusinessOnce(bizId) : false), () => null); // false = not found
  // An earlier run; false = not found. The page that starts a new run (?new=) keeps "not saved yet" until it is left.
  const saved = useSyncExternalStore(noSubscribe, () => (loadId ? loadSavedOnce(loadId, { freezeMissing: !runParam }) : null), () => null);
  // Leaving the page (or opening another week in it) gives the remembered copy back, so the next visit reads what was saved since.
  useEffect(() => () => { if (loadId) releaseSaved(loadId); }, [loadId]);
  const [replay, setReplay] = useState(null); // the recording once loaded; false = missing or unreadable
  const business = useMemo(() => {
    if (replayId) return replayId === "bad" || replay === false ? null : replay === null ? undefined : replay.business;
    if (saved) return withCurrentLogo(saved.business); // a saved week picks up the business's current logo
    if (runParam) return saved === null ? undefined : null;
    return picked === null ? undefined : picked || null;
  }, [picked, runParam, saved, replayId, replay]); // undefined = still looking, null = not found
  const [state, dispatch] = useReducer(reduce, undefined, initialState);
  const [selected, setSelected] = useState(null); // the agent whose details are open
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState("");
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  const skipRef = useRef(false);
  const abort = useRef(null);
  const runId = useRef(null); // the history entry this page keeps up to date
  const createdAt = useRef(0);
  const loadedRun = useRef(null); // the saved run already loaded into this page

  // The plan for this run: what was chosen on the plan screen (else the business's defaults, or the saved run's own week),
  // and the topics and hooks from earlier weeks to steer away from.
  const weekPlanFor = useCallback((id) => {
    const handoff = saved ? null : readPlanHandoff(id);
    const base = saved ? { weekStart: runWeek(saved), focus: saved.focus } : handoff || {};
    const plan = cleanPlan(base, business);
    const others = parseRuns(snapshotHistory()).filter((r) => r.id !== id);
    const earlier = recentTopics(others, business.id);
    return {
      ...plan,
      avoidTopics: Array.isArray(handoff?.avoidTopics) ? cleanList(handoff.avoidTopics) : earlier.topics,
      avoidHooks: Array.isArray(handoff?.avoidHooks) ? cleanList(handoff.avoidHooks, 12, 200) : earlier.hooks,
      // where the ideas come from: the idea bank, or a round of fresh research (a retried saved week keeps what it used)
      source: saved ? (saved.state?.source?.kind === "bank" ? "bank" : "fresh") : handoff?.source === "bank" ? "bank" : "fresh",
    };
  }, [business, saved]);

  const start = useCallback(() => {
    if (!business) return;
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    // A retry keeps the run's id (and so its place in the past weeks); a new plan brings its own id.
    runId.current = runId.current || newId || globalThis.crypto?.randomUUID?.() || `run-${Date.now()}`;
    createdAt.current = createdAt.current || Date.now();
    const weekPlan = weekPlanFor(runId.current);
    dispatch({ t: "start", week: { weekStart: weekPlan.weekStart, focus: weekPlan.focus } });
    // Events from a run that was replaced or cancelled (React's dev double-mount, Try again) must not touch the page.
    // A week from the idea bank needs unused ideas in it; without them it falls back to fresh research.
    const bank = weekPlan.source === "bank" ? getBank(business.id) : null;
    const fromBank = Boolean(bank?.angles?.some((a) => a.status === "unused"));
    const runIdNow = runId.current;
    const onEvent = (ev) => {
      if (abort.current !== ctl) return;
      dispatch(ev);
      if (!fromBank) return;
      // The bank is kept up to date as the week goes: ideas made for a focus are added, and an idea is marked used once its post exists.
      const current = getBank(business.id);
      if (!current) return;
      if (ev.t === "bank_topup") saveBank({ ...current, angles: [...current.angles, ...ev.angles.filter((a) => !current.angles.some((x) => x.angle_id === a.angle_id))] });
      if (ev.t === "post" && ev.post?.pick?.angle?.angle_id) saveBank(markUsed(current, [ev.post.pick.angle.angle_id], runIdNow));
    };
    runCrew({ business, weekPlan, bank: fromBank ? bank : null, onEvent, signal: ctl.signal }).catch(() => {});
  }, [business, newId, weekPlanFor]);

  useEffect(() => {
    if (saved) {
      // An earlier run is shown as it was; no new run starts.
      runId.current = saved.id;
      createdAt.current = saved.createdAt;
      // Once per saved run: re-applying the snapshot later (a hot reload in development) would overwrite newer changes.
      if (loadedRun.current !== saved.id) {
        loadedRun.current = saved.id;
        dispatch({ t: "load", state: saved.state });
      }
      return undefined;
    }
    if (runParam || !newId) return undefined; // not found, still looking, or not a planned run
    start();
    return () => abort.current?.abort();
  }, [start, saved, runParam, newId]);

  // A replay: load the recording, then play its events through the same reducer a live run uses.
  useEffect(() => {
    if (!replayId || replayId === "bad") return undefined;
    let cancelled = false;
    fetch(`/replays/${replayId}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => !cancelled && setReplay(validReplay(json) ? json : false))
      .catch(() => !cancelled && setReplay(false));
    return () => { cancelled = true; };
  }, [replayId]);
  useEffect(() => {
    if (!replay) return undefined;
    const ctl = new AbortController();
    skipRef.current = false;
    dispatch({ t: "start", week: replay.week });
    playEvents({ events: replay.events, dispatch, speed: () => speedRef.current, skipped: () => skipRef.current, signal: ctl.signal });
    return () => ctl.abort();
  }, [replay]);
  const changeSpeed = (n) => { speedRef.current = n; setSpeed(n); };
  const REPLAY_ONLY = "This is a replay, so no model is called. Plan a real week to use this.";

  // An old-style address with only a business goes to the plan screen, so a run never starts by accident.
  useEffect(() => {
    if (!runParam && !newId && bizId) router.replace(`/app/plan?biz=${encodeURIComponent(bizId)}`);
  }, [router, runParam, newId, bizId]);

  // ---- a person's decisions on a post ----
  const setPost = (index, patch) => dispatch({ t: "post_update", index, post: { ...state.posts[index], ...patch } });
  const approve = (index) => setPost(index, { decision: "approved", actionError: null });
  const undo = (index) => setPost(index, { decision: "pending", posted: false });
  const togglePosted = (index) => setPost(index, { posted: !state.posts[index]?.posted });
  const approveAllPassed = () => state.posts.forEach((p, i) => p && p.status === "passed" && p.decision !== "approved" && approve(i));

  const saveEdit = async (index, draft) => {
    const item = state.posts[index];
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business: withoutLogo(business), platform: item.platform, format: item.format, post: draft }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "The check failed.");
      const history = [...(item.history || []), { post: out.post, review: null, human: "Edited by hand" }];
      setPost(index, { post: out.post, issues: out.issues, fixes: out.fixes, edited: true, reviewStale: true, decision: "pending", history, actionError: null });
    } catch (e) {
      setPost(index, { actionError: e.message });
    }
  };

  // The latest state, for actions that finish after the person has already done something else.
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  // Save the run to this browser's history as it goes and after every change. Pictures are shrunk to keep storage small.
  useEffect(() => {
    if (!runId.current || !business || state.status === "idle") return undefined;
    if (!state.plan && !state.posts.some(Boolean)) return undefined; // nothing worth saving yet
    const timer = setTimeout(async () => {
      const s = latest.current;
      const posts = await Promise.all(
        s.posts.map(async (p) => {
          if (!p?.visuals?.hero) return p;
          try {
            return { ...p, visuals: { ...p.visuals, hero: await shrinkImage(p.visuals.hero) } };
          } catch {
            return { ...p, visuals: { ...p.visuals, hero: null } };
          }
        }),
      );
      saveRun({ id: runId.current, createdAt: createdAt.current, business, state: { ...s, posts }, weekStart: s.week?.weekStart || "", focus: s.week?.focus || "" });
    }, 1200);
    return () => clearTimeout(timer);
  }, [state.status, state.plan, state.brief, state.ideas, state.posts, state.failed, state.week, business]);

  // One ZIP with a folder per approved post: its text with hashtags, and the pictures or slides that exist.
  const downloadWeek = async () => {
    setZipBusy(true);
    setZipError("");
    try {
      const files = await weekFiles({ posts: latest.current.posts, business, render: renderSlides });
      if (!files.length) throw new Error("There are no approved posts to download yet.");
      await saveZip(files, weekZipName(business, latest.current.week?.weekStart));
    } catch (e) {
      setZipError(`The download did not work: ${e.message}`);
    } finally {
      setZipBusy(false);
    }
  };

  const createVisuals = async (index) => {
    const item = latest.current.posts[index];
    if (!item || latest.current.making[index]) return;
    dispatch({ t: "visuals_busy", index, busy: true });
    dispatch({ t: "agent_state", agent: "designer", state: "working" });
    try {
      let fresh;
      if (replay) {
        // The Designer's recorded work is played back instead of asking a model.
        const rec = replay.designs?.[String(index)];
        if (!rec) throw new Error("this replay has no recorded design for that post");
        await playEvents({ events: rec.events, dispatch, speed: () => speedRef.current });
        fresh = { ...rec.visuals, createdAt: Date.now() };
      } else {
        fresh = await makeVisuals({ business, item, task: index + 1, onEvent: dispatch });
      }
      // A new prompt must not throw away a picture that was already made; it stays until the person makes another.
      const prev = latest.current.posts[index]?.visuals;
      const visuals = prev?.hero ? { ...fresh, hero: prev.hero, heroSource: prev.heroSource, heroError: null, pictureAt: prev.pictureAt } : fresh;
      dispatch({ t: "post_update", index, post: { ...latest.current.posts[index], visuals, actionError: null } });
    } catch (e) {
      dispatch({ t: "post_update", index, post: { ...latest.current.posts[index], actionError: `The visuals could not be made: ${e.message}` } });
    } finally {
      dispatch({ t: "visuals_busy", index, busy: false });
      dispatch({ t: "agent_state", agent: "designer", state: "done" });
    }
  };

  // Changes to one post's visuals, made against the latest state because these actions finish after the person has moved on.
  const patchVisuals = (index, patch) => dispatch({ t: "visuals_patch", index, patch });

  // The picture is made only when the person asks, from the prompt as they left it (they may have edited it).
  const generatePictureFor = async (index, prompt) => {
    const item = latest.current.posts[index];
    if (!item?.visuals || latest.current.picturing[index]) return;
    if (replay) return dispatch({ t: "post_update", index, post: { ...item, actionError: REPLAY_ONLY } });
    dispatch({ t: "picture_busy", index, busy: true });
    dispatch({ t: "agent_state", agent: "designer", state: "working" });
    try {
      const picture = await generatePicture({ prompt, task: index + 1, onEvent: dispatch });
      patchVisuals(index, { ...picture, image_prompt: prompt });
    } catch (e) {
      dispatch({ t: "post_update", index, post: { ...latest.current.posts[index], actionError: `The picture could not be made: ${e.message}` } });
    } finally {
      dispatch({ t: "picture_busy", index, busy: false });
      dispatch({ t: "agent_state", agent: "designer", state: "done" });
    }
  };
  const chooseBrandedCard = (index) => patchVisuals(index, brandedCardPatch());
  const changePrompt = (index, text) => patchVisuals(index, { image_prompt: text });

  // One at a time, so the free picture service and the free model are never hit in parallel.
  const createAllApproved = async () => {
    for (let i = 0; i < latest.current.posts.length; i++) {
      const p = latest.current.posts[i];
      if (p && p.decision === "approved" && !p.visuals) await createVisuals(i);
    }
  };

  const rereview = async (index) => {
    const item = state.posts[index];
    if (replay) return setPost(index, { actionError: REPLAY_ONLY });
    dispatch({ t: "post_busy", index, busy: true, label: "The Critic is reviewing this post…" });
    try {
      dispatch({ t: "post_update", index, post: await reviewPost({ business, brief: state.brief, item, task: index + 1, onEvent: dispatch }) });
    } catch (e) {
      setPost(index, { actionError: `The review did not work: ${e.message}` });
    } finally {
      dispatch({ t: "post_busy", index, busy: false });
    }
  };

  const reject = async (index, reason) => {
    const item = state.posts[index];
    if (replay) return setPost(index, { actionError: REPLAY_ONLY });
    dispatch({ t: "post_busy", index, busy: true });
    try {
      const next = await reviseWithFeedback({ business, brief: state.brief, item, feedback: reason, task: index + 1, onEvent: dispatch });
      dispatch({ t: "post_update", index, post: next });
    } catch (e) {
      setPost(index, { actionError: `The rewrite did not work: ${e.message}` });
    } finally {
      dispatch({ t: "post_busy", index, busy: false });
    }
  };

  if (business === undefined) return <p className="mx-auto max-w-6xl px-4 py-10 text-muted">Loading the crew…</p>;
  if (!runParam && !newId && bizId) return <p className="mx-auto max-w-6xl px-4 py-10 text-muted">Opening the plan screen…</p>;
  if (!business) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <h1 className="font-display text-2xl font-medium">{replayId ? "That replay was not found" : runParam ? "That saved week was not found" : bizId ? "That business was not found" : "Pick a business first"}</h1>
        <p className="mt-2 text-muted">{replayId ? "That recording is not available." : runParam ? "It may have been deleted, or saved in a different browser." : bizId ? "It may have been deleted." : "No business was chosen."} <Link href="/app">Go to your businesses</Link> or <Link href="/app/history">open a saved run</Link>.</p>
      </main>
    );
  }

  const running = state.status === "running";
  const planned = state.ideas?.picks.length || 0;
  const posts = state.posts;
  const written = posts.filter(Boolean).length;
  const reviewed = posts.filter((p) => p && p.status !== undefined).length;
  const approvedCount = posts.filter((p) => p?.decision === "approved").length;
  const passedPending = posts.filter((p) => p && p.status === "passed" && p.decision !== "approved").length;
  const approvedNoVisuals = posts.filter((p) => p && p.decision === "approved" && !p.visuals).length;
  const postedCount = posts.filter((p) => p && p.decision === "approved" && p.posted).length;
  const week = weekLabel(state.week?.weekStart);
  // A week that took its ideas from the idea bank: the agents that did not run say so instead of "Done".
  const fromBankRun = state.source?.kind === "bank";
  const strategistRan = (state.calls || []).some((c) => c.agent === "strategist");
  const bankLabels = fromBankRun ? { planner: "From bank", researcher: "From bank", ...(strategistRan || state.agents.strategist !== "done" ? {} : { strategist: "From bank" }) } : {};
  const visualsDone = approvedCount - approvedNoVisuals;
  // How far the week is from finished: the average of review, visuals and posting.
  const finishPct = approvedCount && written ? Math.round(((approvedCount / written + visualsDone / approvedCount + postedCount / approvedCount) / 3) * 100) : 0;
  const anyMaking = Object.values(state.making).some(Boolean);
  const writerProgress = planned ? `${written} of ${planned} posts` : "";

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted">
            <Link href="/app">Businesses</Link> / <Link href={`/app/business?id=${encodeURIComponent(business.id)}`}>{business.name}</Link> / {week || "This week"}
          </p>
          <h1 className="font-display text-2xl font-semibold">{business.name}{week ? <span className="font-normal text-muted"> · {week}</span> : null}</h1>
          <p className="mt-1 text-sm text-muted">{state.week?.focus ? `Focus: ${state.week.focus}` : business.tagline || business.kind}</p>
          <p className="mt-1 flex flex-wrap gap-3 text-sm">
            <Link href={`/app/business?id=${encodeURIComponent(business.id)}&tab=past`} className="inline-flex min-h-8 items-center">Past weeks</Link>
            {isSavedId(business.id) ? <Link href={`/app/businesses/edit?id=${business.id}`} className="inline-flex min-h-8 items-center">Edit this business</Link> : null}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right text-xs text-muted" aria-live="polite">
            <div className="text-sm font-medium text-fg">{STATUS[state.status]}</div>
            <div>{state.tokens.toLocaleString()} tokens · {state.usd > 0 ? `$${state.usd.toFixed(4)}` : "free models"}{state.provider ? ` · ${state.provider}` : ""}</div>
          </div>
          {running && !replay ? (
            <button type="button" onClick={() => abort.current?.abort()} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm hover:bg-code">Stop</button>
          ) : state.status === "done" ? (
            <Link href={`/app/plan?biz=${encodeURIComponent(business.id)}`} className="inline-flex rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-on-ink no-underline hover:opacity-90">Plan another week</Link>
          ) : state.status === "idle" || replay ? null : (
            <button type="button" onClick={start} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-on-ink hover:opacity-90">Try again</button>
          )}
        </div>
      </div>

      {replay ? <ReplayBar title={replay.title} mode={replay.mode} playing={running} speed={speed} onSpeed={changeSpeed} onSkip={() => { skipRef.current = true; }} businessId={business.id} /> : null}

      {state.error ? (
        <div role="alert" className="mt-4 rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad">
          <span className="font-medium">The run stopped:</span> {state.error}
        </div>
      ) : null}

      <section className="mt-6 rounded-xl border border-line bg-surface p-4" aria-label="The crew">
        <Pipeline agents={state.agents} writerProgress={writerProgress} selected={selected} onSelect={setSelected} labels={bankLabels} />
      </section>

      {selected ? <AgentInspector agent={selected} state={state} business={business} onClose={() => setSelected(null)} /> : null}

      <section className="mt-4" aria-labelledby="trace-title">
        <h2 id="trace-title" className="mb-2 font-display text-lg font-medium">Live trace</h2>
        <Trace events={state.events} />
      </section>

      {written > 0 ? <RunQuality state={state} /> : null}

      <div className="mt-6 space-y-3">
        {state.plan ? (
          <Section title="1. The plan" open>
            <p className="font-medium">Goals</p>
            <List items={state.plan.goals} />
            <p className="mt-3 font-medium">Research questions</p>
            <List items={state.plan.questions} />
          </Section>
        ) : null}

        {state.brief ? (
          <Section title="2. The research brief">
            <div className="grid gap-4 md:grid-cols-2">
              <div><p className="font-medium">Audience pains</p><List items={state.brief.audience.pains} /></div>
              <div><p className="font-medium">What they want</p><List items={state.brief.audience.desires} /></div>
              <div><p className="font-medium">Ideal customer</p><p>{state.brief.icp.summary}</p></div>
              <div>
                <p className="font-medium">Competitors</p>
                <ul className="list-disc space-y-1 pl-5">
                  {state.brief.competitors.map((c, i) => <li key={i}><b>{c.name}</b>: {c.what_they_post}. Gap: {c.gap}</li>)}
                </ul>
              </div>
            </div>
            {state.brief.sources.length ? (
              <div className="mt-4">
                <p className="font-medium">Sources</p>
                <ul className="list-disc space-y-1 pl-5">
                  {state.brief.sources.map((s, i) => <li key={i}>{httpHref(s.url) ? <a href={httpHref(s.url)} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}</li>)}
                </ul>
              </div>
            ) : <p className="mt-4 text-muted">No web sources were found, so the crew used general knowledge.</p>}
          </Section>
        ) : null}

        {state.ideas ? (
          <Section title={`3. The idea bank (${state.ideas.angles.length} ideas, ${planned} picked)`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="text-xs text-muted"><tr><th className="py-1 pr-3">Picked</th><th className="pr-3">Topic</th><th className="pr-3">Pillar</th><th className="pr-3">Hook</th><th>Format</th></tr></thead>
                <tbody>
                  {state.ideas.angles.map((a) => {
                    const picked = state.ideas.picks.some((p) => p.angle.angle_id === a.angle_id);
                    return (
                      <tr key={a.angle_id} className="border-t border-line align-top">
                        <td className="py-1.5 pr-3">{picked ? <span className="font-medium text-accent">Yes</span> : ""}</td>
                        <td className="pr-3">{a.topic}</td>
                        <td className="pr-3">{a.pillar}</td>
                        <td className="pr-3">{a.hook_type}</td>
                        <td>{a.format}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
        ) : null}
      </div>

      {written > 0 || state.failed.length > 0 ? (
        <section className="mt-8" aria-label="Posts for your review">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold">Your review</h2>
              <p className="text-sm text-muted">
                {approvedCount} of {written} approved{reviewed < written ? " · the Critic is still reviewing" : ""}. Approve, edit or reject each post.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {passedPending > 0 ? (
                <button type="button" onClick={approveAllPassed} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm hover:bg-code">
                  Approve all {passedPending} that passed
                </button>
              ) : null}
              {approvedNoVisuals > 0 ? (
                <button type="button" onClick={createAllApproved} disabled={anyMaking} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-on-ink hover:opacity-90 disabled:opacity-60">
                  {anyMaking ? "The Designer is working…" : `Create visuals for ${approvedNoVisuals} approved post${approvedNoVisuals === 1 ? "" : "s"}`}
                </button>
              ) : null}
            </div>
          </div>
          <div className={`mt-3 grid gap-4 ${approvedCount > 0 ? "lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start" : ""}`}>
          {approvedCount > 0 ? (
            <aside className="order-first rounded-xl border border-line bg-surface p-4 lg:sticky lg:top-4 lg:order-last" aria-label="Finish the week">
              <h3 className="font-display text-base font-medium">Finish the week</h3>
              <ol className="mt-2 space-y-0.5 text-sm">
                <StepRow done={approvedCount === written} label={`Review: ${approvedCount} of ${written}`} />
                <StepRow done={approvedNoVisuals === 0} label={`Visuals: ${visualsDone} of ${approvedCount}`} />
                <StepRow done={postedCount === approvedCount} label={`Posted: ${postedCount} of ${approvedCount}`} />
              </ol>
              <div className="my-3 h-1.5 overflow-hidden rounded-full bg-code" role="progressbar" aria-valuenow={finishPct} aria-valuemin={0} aria-valuemax={100} aria-label="Week finished">
                <div className="h-full rounded-full bg-accent" style={{ width: `${finishPct}%` }} />
              </div>
              <button type="button" onClick={downloadWeek} disabled={zipBusy} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 text-sm font-medium text-on-ink hover:opacity-90 disabled:opacity-60">
                <Download size={16} aria-hidden="true" />
                {zipBusy ? "Preparing the download…" : "Download the week (ZIP)"}
              </button>
              <p className="mt-2 text-xs text-muted">
                One folder per approved post, with its text and hashtags and its pictures or slides.
                {approvedNoVisuals > 0 ? ` ${approvedNoVisuals} approved post${approvedNoVisuals === 1 ? " has" : "s have"} no visuals yet and will be text only.` : ""}
              </p>
              {zipError ? <p role="alert" className="mt-2 text-sm text-bad">{zipError}</p> : null}
            </aside>
          ) : null}
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {posts.map((item, i) =>
              item ? (
                <PostCard
                  key={i}
                  item={item}
                  busy={state.busy[i] || false}
                  onApprove={() => approve(i)}
                  onUndo={() => undo(i)}
                  onTogglePosted={() => togglePosted(i)}
                  onSaveEdit={(draft) => saveEdit(i, draft)}
                  onReject={(reason) => reject(i, reason)}
                  onReview={() => rereview(i)}
                  business={business}
                  making={Boolean(state.making[i])}
                  onCreateVisuals={() => createVisuals(i)}
                  picturing={Boolean(state.picturing[i])}
                  onGeneratePicture={(prompt) => generatePictureFor(i, prompt)}
                  onUseCard={() => chooseBrandedCard(i)}
                  onPromptChange={(text) => changePrompt(i, text)}
                />
              ) : null,
            )}
          </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
