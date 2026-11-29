"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useBank, useBusiness, useRuns } from "@/lib/hooks";
import { bankStats } from "@/lib/idea-bank";
import IdeaBank from "@/components/IdeaBank";
import { MAX_BUSINESSES, duplicateBusiness, isSavedId } from "@/lib/businesses";
import { deleteRun } from "@/lib/history";
import { dashboardAction, defaultWeekStart, nextStep, runWeek, runsFor, weekLabel, weekStatus } from "@/lib/weeks";

const BTN = "inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-sm no-underline";
const PRIMARY = `${BTN} bg-ink font-medium text-on-ink hover:opacity-90`;
const SECONDARY = `${BTN} border border-line`;
const TABS = [["week", "This week"], ["bank", "Idea bank"], ["past", "Past weeks"], ["details", "Details"]];
const RUN_STATUS = { done: "Finished", running: "Interrupted", stopped: "Stopped", failed: "Stopped by an error", idle: "Not started" };

function ThisWeek({ business, runs }) {
  const action = dashboardAction(runs, business.id);
  const latest = action.latest;
  const planHref = `/app/plan?biz=${business.id}`;
  if (action.kind === "continue") {
    return (
      <div className="rounded-xl border border-line bg-surface p-5">
        <p className="text-xs font-medium text-muted">Current week</p>
        <h2 className="font-display text-xl font-semibold">{weekLabel(runWeek(latest))}</h2>
        {latest.focus ? <p className="mt-1 text-sm text-muted">Focus: {latest.focus}</p> : null}
        <p className="mt-2">{weekStatus(latest)}</p>
        <p className="text-sm text-muted">Next: {nextStep(latest)}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/app/run?run=${encodeURIComponent(latest.id)}`} className={PRIMARY}>Continue this week</Link>
          <Link href={planHref} className={SECONDARY}>Plan another week</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <h2 className="font-display text-xl font-semibold">{latest ? "Nothing planned for this week yet" : "No weeks yet"}</h2>
      <p className="mt-1 text-sm text-muted">
        {latest ? `Last time: ${weekLabel(runWeek(latest))}, ${weekStatus(latest).toLowerCase()}.` : "Plan the first week and the crew will get to work."} The next plan starts on {weekLabel(defaultWeekStart()).replace("Week of ", "")} unless you pick another date.
      </p>
      <div className="mt-4"><Link href={planHref} className={PRIMARY}>{latest ? "Plan next week" : "Plan the first week"}</Link></div>
    </div>
  );
}

function PastWeeks({ business, runs }) {
  const [confirming, setConfirming] = useState("");
  const list = runsFor(runs, business.id);
  if (!list.length) return <p className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">No weeks yet. Every week you run is kept here, with its plan, research, posts, edits and visuals.</p>;
  return (
    <ul className="space-y-3">
      {list.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold">{weekLabel(runWeek(r))}</p>
            <p className="text-sm">{weekStatus(r)}</p>
            <p className="text-xs text-muted">{RUN_STATUS[r.state.status] || r.state.status} · last changed {new Date(r.updatedAt).toLocaleString()}{r.focus ? ` · focus: ${r.focus}` : ""}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {confirming === r.id ? (
              <>
                <span className="text-sm text-bad">Delete this week?</span>
                <button type="button" onClick={() => { deleteRun(r.id); setConfirming(""); }} className="rounded-lg border border-bad px-3 py-1.5 text-sm text-bad">Yes, delete</button>
                <button type="button" onClick={() => setConfirming("")} className="rounded-lg border border-line px-3 py-1.5 text-sm">Keep it</button>
              </>
            ) : (
              <>
                <Link href={`/app/run?run=${encodeURIComponent(r.id)}`} className={PRIMARY}>Open</Link>
                <button type="button" onClick={() => setConfirming(r.id)} className={SECONDARY} aria-label={`Delete ${weekLabel(runWeek(r))}`}>Delete</button>
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

const ROWS = [
  ["What it does", "description"], ["Audience", "audience"], ["Tone of voice", "tone_of_voice"], ["Words to use", "words_to_use"],
  ["Words to avoid", "words_to_avoid"], ["Call to action", "cta_default"], ["Offer", "offer_details"], ["Proof points", "proof_points"],
];

function Details({ business }) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const copy = () => {
    const out = duplicateBusiness(business);
    if (out.ok) router.push(`/app/businesses/edit?id=${out.business.id}`);
    else setNotice(out.reason === "limit" ? `You can keep up to ${MAX_BUSINESSES} businesses. Delete one first.` : "This browser would not save the copy.");
  };
  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <dl className="space-y-3 text-sm">
        {ROWS.filter(([, k]) => business[k]).map(([label, k]) => (
          <div key={k}><dt className="font-medium">{label}</dt><dd className="text-muted">{business[k]}</dd></div>
        ))}
        <div><dt className="font-medium">Posts per week</dt><dd className="text-muted">{business.posts_per_week_linkedin} LinkedIn + {business.posts_per_week_instagram} Instagram (you can change this when you plan a week)</dd></div>
      </dl>
      {notice ? <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{notice}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {isSavedId(business.id) ? <Link href={`/app/businesses/edit?id=${business.id}`} className={PRIMARY}>Edit this business</Link> : null}
        <button type="button" onClick={copy} className={isSavedId(business.id) ? SECONDARY : PRIMARY}>{isSavedId(business.id) ? "Duplicate" : "Make my own copy to edit"}</button>
      </div>
      {business.sample ? <p className="mt-2 text-xs text-muted">This is a built-in sample, so it cannot be edited. A copy can.</p> : null}
    </div>
  );
}

export default function BusinessHome() {
  const params = useSearchParams();
  const id = params.get("id") || "";
  const tab = TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : "week";
  const business = useBusiness(id);
  const runs = useRuns();
  const bank = useBank(id);
  if (business === undefined || runs === null) return <p className="mx-auto max-w-4xl px-4 py-10 text-muted sm:px-8">Loading…</p>;
  if (!business) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
        <h1 className="font-display text-2xl font-semibold">Business not found</h1>
        <p className="mt-2 text-muted">It may have been deleted. <Link href="/app">Go to your businesses</Link>.</p>
      </main>
    );
  }
  const count = runsFor(runs, business.id).length;
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
      <p className="text-xs font-medium text-muted"><Link href="/app">Businesses</Link> / {business.name}</p>
      <h1 className="mt-1 font-display text-3xl font-medium">{business.name}</h1>
      <p className="mt-1 text-muted">{business.tagline || business.kind}</p>

      <div role="tablist" aria-label="Business" className="mt-6 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            role="tab"
            aria-selected={tab === key}
            href={`/app/business?id=${encodeURIComponent(business.id)}&tab=${key}`}
            replace
            className={`inline-flex min-h-9 shrink-0 items-center whitespace-nowrap border-b-2 px-3 text-sm no-underline ${tab === key ? "border-accent font-medium text-fg" : "border-transparent text-muted hover:text-fg"}`}
          >
            {label}{key === "past" ? ` (${count})` : key === "bank" && bank?.angles?.length ? ` (${bankStats(bank).unused} unused)` : ""}
          </Link>
        ))}
      </div>
      <div className="mt-5" role="tabpanel">
        {tab === "week" ? <ThisWeek business={business} runs={runs} /> : null}
        {tab === "bank" ? <IdeaBank business={business} /> : null}
        {tab === "past" ? <PastWeeks business={business} runs={runs} /> : null}
        {tab === "details" ? <Details business={business} /> : null}
      </div>
    </main>
  );
}
