"use client";
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useBank, useBusiness } from "@/lib/hooks";
import { getMode, subscribeMode } from "@/lib/mode";
import { buildIdeaBank } from "@/lib/orchestrator";
import { BANK_BATCH, BANK_TARGET, bankStats, getBank, saveBank } from "@/lib/idea-bank";
import { initialState, reduce } from "@/lib/run-state";
import Pipeline from "@/components/Pipeline";
import Trace from "@/components/Trace";

const BTN = "inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm no-underline";
const PRIMARY = `${BTN} bg-ink font-medium text-on-ink hover:opacity-90`;
const SECONDARY = `${BTN} border border-line bg-surface text-fg hover:bg-code`;
const THREE = ["planner", "researcher", "strategist"];

const COPY = {
  build: { title: "Build the idea bank", what: (n, have) => `The crew researches the audience of ${n} once, then makes ideas in batches of ${BANK_BATCH} until the bank holds about ${BANK_TARGET}${have ? " (it already has some, so it adds to them)" : ""}.`, cost: "about 4 batches" },
  more: { title: "Add more ideas", what: (n) => `The crew reuses the research already in the bank of ${n} and makes one more batch of ${BANK_BATCH} ideas that do not repeat what is there.`, cost: "one batch" },
  refresh: { title: "Refresh the research", what: (n) => `The crew does the research on the audience of ${n} again, so the picture of the audience and competitors is current. The ideas in the bank stay as they are.`, cost: "the research only" },
};

// The page that builds, extends or refreshes a business's idea bank. It starts only when the person presses the button, because
// it makes several model calls. Everything it makes is saved as it comes, so stopping or a failure loses nothing.
export default function BankBuilder() {
  const params = useSearchParams();
  const bizId = params.get("biz") || "";
  const mode = COPY[params.get("mode")] ? params.get("mode") : "build";
  const business = useBusiness(bizId);
  const bank = useBank(bizId);
  const free = useSyncExternalStore(subscribeMode, getMode, () => "main") === "free";
  const [state, dispatch] = useReducer(reduce, undefined, initialState);
  const abort = useRef(null);
  const [hadAtStart, setHadAtStart] = useState(null); // how many ideas the bank had when the run began (the page keeps updating as batches are saved)
  useEffect(() => () => abort.current?.abort(), []);

  if (business === undefined || bank === undefined) return <p className="mx-auto max-w-4xl px-4 py-10 text-muted sm:px-8">Loading…</p>;
  if (!business) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-8">
        <h1 className="font-display text-2xl font-medium">That business was not found</h1>
        <p className="mt-2 text-muted">It may have been deleted. <Link href="/app">Go to your businesses</Link>.</p>
      </main>
    );
  }

  const id = encodeURIComponent(business.id);
  const back = `/app/business?id=${id}&tab=bank`;
  const copy = COPY[mode];
  const stats = bankStats(bank);
  const started = state.status !== "idle";
  const running = state.status === "running";

  const start = () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    const existing = getBank(business.id);
    const total = bankStats(existing).total;
    setHadAtStart(total);
    const size = mode === "more" ? total + BANK_BATCH : mode === "refresh" ? total : BANK_TARGET;
    dispatch({ t: "start" });
    buildIdeaBank({
      business,
      existing,
      size,
      refreshResearch: mode === "refresh",
      signal: ctl.signal,
      onEvent: (ev) => abort.current === ctl && dispatch(ev),
      onBank: (b) => abort.current === ctl && saveBank(b),
    }).catch(() => {});
  };

  const labels = {};
  if (started && stats.total) labels.strategist = state.agents.strategist === "done" ? `${stats.total} ideas` : `${stats.total} so far`;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
      <p className="text-xs font-medium text-muted"><Link href="/app">Businesses</Link> / <Link href={`/app/business?id=${id}`}>{business.name}</Link> / <Link href={back}>Idea bank</Link></p>
      <h1 className="mt-1 font-display text-3xl font-medium">{copy.title}</h1>
      <p className="mt-1 text-muted">{copy.what(business.name, (hadAtStart ?? stats.total) > 0 && mode === "build")}</p>

      {!started ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-5">
          <p className="text-sm">
            {free ? (
              <>Free mode is <b className="font-medium">on</b>: this uses the free Gemini models and none of your Claude quota. It can take a few minutes if the free limit makes the crew wait.</>
            ) : (
              <>Free mode is <b className="font-medium">off</b>: this uses Claude through LiteLLM, <b className="font-medium">{copy.cost}</b>, and spends from your quota. Turn Free mode on in the sidebar to test without spending.</>
            )}
          </p>
          {stats.total ? <p className="mt-2 text-sm text-muted">The bank now has {stats.total} ideas ({stats.unused} unused).</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={start} className={PRIMARY}><Sparkles size={16} aria-hidden="true" />Start</button>
            <Link href={back} className={SECONDARY}>Cancel</Link>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium" aria-live="polite">
              {running ? "The crew is working" : state.status === "done" ? "Finished" : state.status === "stopped" ? "Stopped" : "Stopped by an error"}
              <span className="ml-2 font-normal text-muted">{state.tokens.toLocaleString()} tokens · {state.usd > 0 ? `$${state.usd.toFixed(4)}` : "free models"}{state.provider ? ` · ${state.provider}` : ""}</span>
            </p>
            {running ? <button type="button" onClick={() => abort.current?.abort()} className={SECONDARY}>Stop</button> : null}
          </div>

          <section className="mt-3 rounded-xl border border-line bg-surface p-4" aria-label="The crew">
            <Pipeline agents={state.agents} only={THREE} labels={labels} />
          </section>

          {state.error ? <div role="alert" className="mt-4 rounded-xl bg-bad-soft px-4 py-3 text-sm text-bad"><span className="font-medium">The run stopped:</span> {state.error}</div> : null}

          {state.built ? (
            <div className="mt-4 rounded-xl border border-accent bg-accent-soft p-4">
              <p className="font-medium">The idea bank is ready: {state.built.total} ideas{state.built.added ? ` (${state.built.added} added now)` : ""}.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={back} className={PRIMARY}>Open the idea bank</Link>
                <Link href={`/app/plan?biz=${id}`} className={SECONDARY}>Plan a week from it</Link>
              </div>
            </div>
          ) : !running && started ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {stats.total ? <Link href={back} className={PRIMARY}>Open the idea bank ({stats.total} ideas saved)</Link> : null}
              <button type="button" onClick={start} className={SECONDARY}>Try again</button>
            </div>
          ) : null}

          <section className="mt-4" aria-labelledby="trace-title">
            <h2 id="trace-title" className="mb-2 font-display text-lg font-medium">Live trace</h2>
            <Trace events={state.events} />
          </section>
        </>
      )}
    </main>
  );
}
