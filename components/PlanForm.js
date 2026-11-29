"use client";
import { useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useBank, useBusiness, useRuns } from "@/lib/hooks";
import { BANK_TARGET, bankStats, researchAgeDays } from "@/lib/idea-bank";
import { PLAN_LIMITS, cleanPlan, newRunId, planProblem, savePlanHandoff } from "@/lib/plan";
import { defaultWeekStart, recentTopics, runsFor, weekLabel } from "@/lib/weeks";

const COUNTS = Array.from({ length: PLAN_LIMITS.perPlatform + 1 }, (_, i) => i);
const FIELD = "mt-1 w-full rounded-lg border border-line bg-surface p-2.5";

// The form itself mounts only once the business and the earlier weeks are known, so its starting values are decided in the browser.
function Form({ business, runs, bank }) {
  const router = useRouter();
  const past = recentTopics(runs, business.id);
  const start = cleanPlan({}, business);
  const [weekStart, setWeekStart] = useState(() => defaultWeekStart());
  const [linkedin, setLinkedin] = useState(start.linkedin);
  const [instagram, setInstagram] = useState(start.instagram);
  const [focus, setFocus] = useState("");
  const stats = bankStats(bank);
  const hasBank = stats.unused > 0;
  const [source, setSource] = useState(hasBank ? "bank" : "fresh"); // where the week's ideas come from
  const [avoid, setAvoid] = useState(true);
  const [error, setError] = useState("");

  const submit = (e) => {
    e.preventDefault();
    const plan = cleanPlan({ weekStart, focus, linkedin, instagram }, business);
    const problem = planProblem(plan);
    if (problem) return setError(problem);
    const id = newRunId();
    const fresh = source === "fresh" && avoid;
    savePlanHandoff(id, { ...plan, source, avoidTopics: fresh ? past.topics : [], avoidHooks: fresh ? past.hooks : [] });
    router.push(`/app/run?biz=${encodeURIComponent(business.id)}&new=${encodeURIComponent(id)}`);
  };

  const total = Number(linkedin) + Number(instagram);
  const first = runsFor(runs, business.id).length === 0;
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <p className="text-xs font-medium text-muted"><Link href="/app">Businesses</Link> / <Link href={`/app/business?id=${business.id}`}>{business.name}</Link> / Plan</p>
      <h1 className="mt-1 font-display text-3xl font-medium">{first ? "Plan the first week" : "Plan next week"}</h1>
      <p className="mt-1 text-muted">for {business.name}. The crew takes a few minutes, and you review every post before anything is final.</p>

      <form onSubmit={submit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] lg:items-start" noValidate>
        <div className="space-y-5 rounded-xl border border-line bg-surface-2 p-5">
          <div>
            <label htmlFor="weekStart" className="block text-sm font-medium">Week starting</label>
            <input id="weekStart" type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className={`${FIELD} sm:w-56`} />
            <p className="mt-1 text-xs text-muted">{weekLabel(weekStart) || "Pick a date"}. Defaults to the coming Monday.</p>
          </div>

          <fieldset>
            <legend className="text-sm font-medium">How many posts?</legend>
            <div className="mt-1 flex flex-wrap gap-4">
              <label className="text-sm text-muted">LinkedIn
                <select value={linkedin} onChange={(e) => { setLinkedin(Number(e.target.value)); setError(""); }} className={`${FIELD} w-28 text-fg`}>{COUNTS.map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
              <label className="text-sm text-muted">Instagram
                <select value={instagram} onChange={(e) => { setInstagram(Number(e.target.value)); setError(""); }} className={`${FIELD} w-28 text-fg`}>{COUNTS.map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
            </div>
            <p className="mt-1 text-xs text-muted">{total} post{total === 1 ? "" : "s"}. A week can have at most {PLAN_LIMITS.total}. Defaults come from the business.</p>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-medium">Where do the ideas come from?</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm ${source === "bank" ? "border-accent bg-accent-soft" : "border-line bg-surface"} ${hasBank ? "" : "cursor-not-allowed opacity-60"}`}>
                <input type="radio" name="source" value="bank" checked={source === "bank"} disabled={!hasBank} onChange={() => setSource("bank")} className="mt-1 accent-[var(--accent)]" />
                <span>
                  <span className="block font-medium">My idea bank</span>
                  <span className="block text-xs text-muted">
                    {hasBank ? `${stats.unused} unused of ${stats.total} ideas, researched ${researchAgeDays(bank) === 0 ? "today" : `${researchAgeDays(bank)} days ago`}. Faster and cheaper: only writing, checking and design run.` : "No ideas yet. Build the bank once and every week gets quicker."}
                  </span>
                </span>
              </label>
              <label className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm ${source === "fresh" ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}>
                <input type="radio" name="source" value="fresh" checked={source === "fresh"} onChange={() => setSource("fresh")} className="mt-1 accent-[var(--accent)]" />
                <span>
                  <span className="block font-medium">Fresh research</span>
                  <span className="block text-xs text-muted">The crew researches the audience again and comes up with new ideas for this week. Slower and uses more.</span>
                </span>
              </label>
            </div>
            {hasBank ? null : <p className="mt-2 text-xs"><Link href={`/app/bank?biz=${encodeURIComponent(business.id)}&mode=build`}>Build the idea bank (about {BANK_TARGET} ideas, once)</Link></p>}
          </fieldset>

          <div>
            <label htmlFor="focus" className="block text-sm font-medium">This week&apos;s focus <span className="font-normal text-muted">(optional)</span></label>
            <textarea id="focus" rows={3} maxLength={PLAN_LIMITS.focus} value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="For example: we are launching a winter blend, or we want more subscribers this week." className={FIELD} />
            <p className="mt-1 text-xs text-muted">{focus.length} / {PLAN_LIMITS.focus}. The crew uses it as a steer, not as a script.{source === "bank" ? " With a focus, it first adds a few ideas for it to your bank." : ""}</p>
          </div>

          {error ? <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-ink px-5 text-sm font-medium text-on-ink hover:opacity-90"><Play size={15} aria-hidden="true" />Run the crew for this week</button>
            <Link href="/app" className="inline-flex min-h-10 items-center rounded-lg border border-line bg-surface px-4 text-sm text-fg no-underline hover:bg-code">Cancel</Link>
          </div>
        </div>

        {source === "bank" ? (
          <aside className="rounded-xl border border-line bg-surface p-4">
            <p className="font-medium">Picking from your idea bank</p>
            <p className="mt-1 text-xs text-muted">The week takes {total} unused idea{total === 1 ? "" : "s"} that fit the platforms and the format mix, rotating the content pillars. Once a post is written, its idea is marked used, so nothing repeats. {stats.unused - total < 4 ? "The bank is getting low, so the crew adds more ideas first." : `${Math.max(0, stats.unused - total)} would be left afterwards.`}</p>
            <p className="mt-2 text-xs"><Link href={`/app/business?id=${encodeURIComponent(business.id)}&tab=bank`}>Open the idea bank</Link></p>
          </aside>
        ) : (
        <aside className="rounded-xl border border-line bg-surface p-4">
          <label className="flex items-start justify-between gap-3 font-medium">
            <span>Not repeating earlier topics</span>
            <input type="checkbox" checked={avoid} onChange={(e) => setAvoid(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--accent)]" aria-label="Don't repeat earlier topics" />
          </label>
          {past.topics.length ? (
            <>
              <p className="mt-1 text-xs text-muted">Steering away from the {past.topics.length} topic{past.topics.length === 1 ? "" : "s"} covered in the last {past.weeks} week{past.weeks === 1 ? "" : "s"}{avoid ? "" : " (switched off)"}:</p>
              <ul className={`mt-3 flex flex-wrap gap-1.5 text-xs ${avoid ? "" : "opacity-50"}`}>
                {past.topics.map((t) => <li key={t} className="rounded-full bg-code px-2.5 py-0.5">{t}</li>)}
              </ul>
            </>
          ) : (
            <p className="mt-1 text-xs text-muted">There are no earlier weeks for this business yet, so there is nothing to avoid.</p>
          )}
        </aside>
        )}
      </form>
    </main>
  );
}

export default function PlanForm() {
  const id = useSearchParams().get("biz") || "";
  const business = useBusiness(id);
  const runs = useRuns();
  const bank = useBank(id);
  if (business === undefined || runs === null || bank === undefined) return <p className="mx-auto max-w-5xl px-4 py-10 text-muted sm:px-8">Loading…</p>;
  if (!business) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-8">
        <h1 className="font-display text-2xl font-medium">Pick a business first</h1>
        <p className="mt-2 text-muted">{id ? "That business was not found. It may have been deleted." : "No business was chosen."} <Link href="/app">Go to your businesses</Link>.</p>
      </main>
    );
  }
  return <Form key={business.id} business={business} runs={runs} bank={bank} />;
}
