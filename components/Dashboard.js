"use client";
import Link from "next/link";
import { ArrowRight, CalendarRange, CirclePlus, ClipboardCheck, Plus, Send } from "lucide-react";
import { SAMPLE_BUSINESSES } from "@/lib/samples";
import { useBanks, useRuns, useSavedBusinesses } from "@/lib/hooks";
import { bankStats } from "@/lib/idea-bank";
import { dashboardAction, nextStep, parseIso, runWeek, runsFor, weekLabel, weekStatus } from "@/lib/weeks";

const BTN = "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm no-underline";
const PRIMARY = `${BTN} bg-ink font-medium text-on-ink hover:opacity-90`;
const SECONDARY = `${BTN} border border-line bg-surface text-fg hover:bg-code`;

// A short state for the card's corner: where the business's current week stands.
function stateOf(action) {
  const latest = action.latest;
  if (!latest) return { text: "Not started", cls: "bg-code text-muted" };
  if (action.kind === "plan") return { text: "Plan next week", cls: "bg-code text-muted" };
  const c = latest.counts || {};
  if (c.posts && (c.posted || 0) >= c.posts) return { text: "All posted", cls: "bg-good-soft text-good" };
  if (c.posts && (c.approved || 0) >= c.posts) return { text: "Ready to post", cls: "bg-accent-soft text-accent" };
  if (!c.posts) return { text: "Interrupted", cls: "bg-warn-soft text-warn" };
  return { text: "In progress", cls: "bg-warn-soft text-warn" };
}

function Card({ business, runs, bank }) {
  const action = dashboardAction(runs, business.id);
  const latest = action.latest;
  const planHref = `/app/plan?biz=${business.id}`;
  const state = stateOf(action);
  const tint = tintFor(business.id);
  const ideas = bankStats(bank);
  const c = latest?.counts || {};
  const pct = c.posts ? Math.round(((c.approved || 0) / c.posts) * 100) : 0;
  return (
    <li className="lift relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface p-4" style={{ "--c": tint.bar }}>
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${tint.bar}, color-mix(in srgb, ${tint.bar} 35%, var(--logo-pink)))` }} />
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-lg font-semibold text-white" style={{ background: tint.bar }}>
            {String(business.name || "?").trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-medium leading-tight">{business.name}</h3>
            <p className="mt-0.5 text-xs text-muted">{business.tagline || business.kind}</p>
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${state.cls}`}>{state.text}</span>
      </div>

      {latest ? (
        <div className="mt-4">
          <p className="text-sm font-medium">{weekLabel(runWeek(latest))}</p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-code" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Posts approved">
            <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted">{weekStatus(latest)}</p>
          <p className="mt-2 flex items-start gap-1.5 text-sm"><ArrowRight size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />Next: {nextStep(latest)}</p>
        </div>
      ) : (
        <p className="mt-4 rounded-lg bg-code px-3 py-2 text-sm text-muted">No weeks planned yet. The first one takes a few minutes.</p>
      )}

      <p className="mt-3 text-xs text-muted">
        {ideas.total ? (
          <>Idea bank: <Link href={`/app/business?id=${business.id}&tab=bank`}>{ideas.unused} unused of {ideas.total} ideas</Link></>
        ) : (
          <>No idea bank yet. <Link href={`/app/bank?biz=${business.id}&mode=build`}>Build one</Link> and weeks get quicker.</>
        )}
      </p>

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        {action.kind === "continue" ? (
          <>
            <Link href={`/app/run?run=${encodeURIComponent(latest.id)}`} className={PRIMARY}>Continue this week</Link>
            <Link href={planHref} className={SECONDARY}>Plan another week</Link>
          </>
        ) : (
          <Link href={planHref} className={PRIMARY}>{latest ? "Plan next week" : "Plan the first week"}</Link>
        )}
        <Link href={`/app/business?id=${business.id}`} className={SECONDARY}>All weeks</Link>
      </div>
    </li>
  );
}

// Businesses that were worked on most recently come first.
const lastTouched = (runs, id) => runsFor(runs, id).reduce((m, r) => Math.max(m, r.updatedAt || 0), 0);

// The six logo colours: `bar` is the exact logo colour (fills, stripes), `ink` the brighter shade of it that reads as text.
const PALETTE = [
  { bar: "var(--logo-teal)", ink: "var(--writer)" },
  { bar: "var(--logo-blue)", ink: "var(--planner)" },
  { bar: "var(--logo-purple)", ink: "var(--researcher)" },
  { bar: "var(--logo-amber)", ink: "var(--strategist)" },
  { bar: "var(--logo-coral)", ink: "var(--critic)" },
  { bar: "var(--logo-pink)", ink: "var(--designer)" },
];
// A business keeps the same colour: it comes from its id.
const tintFor = (id) => PALETTE[[...String(id)].reduce((n, c) => n + c.charCodeAt(0), 0) % PALETTE.length];

function Metric({ label, value, tint, Icon }) {
  return (
    <div className="lift relative overflow-hidden rounded-xl border border-line px-4 py-3" style={{ "--c": tint.bar, background: `color-mix(in srgb, ${tint.bar} 18%, var(--surface))`, borderTop: `3px solid ${tint.bar}` }}>
      <span className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-white" style={{ background: tint.bar }}><Icon size={16} aria-hidden="true" /></span>
      <p className="text-xs text-muted">{label}</p>
      <p className="font-display text-3xl font-medium leading-tight" style={{ color: tint.ink }}>{value}</p>
    </div>
  );
}

export default function Dashboard() {
  const saved = useSavedBusinesses();
  const runs = useRuns();
  const banks = useBanks();
  if (saved === null || runs === null || banks === null) return <p className="mt-8 text-muted">Loading your businesses…</p>;

  const mine = [...saved].sort((a, b) => lastTouched(runs, b.id) - lastTouched(runs, a.id));
  const all = [...saved, ...SAMPLE_BUSINESSES];
  const latestRuns = all.map((b) => runsFor(runs, b.id)[0]).filter(Boolean);
  const toReview = latestRuns.reduce((n, r) => n + Math.max(0, (r.counts?.posts || 0) - (r.counts?.approved || 0)), 0);
  const toPost = latestRuns.reduce((n, r) => n + Math.max(0, (r.counts?.approved || 0) - (r.counts?.posted || 0)), 0);
  const now = new Date();
  const thisMonth = runs.filter((r) => {
    const d = parseIso(runWeek(r));
    return d && d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }).length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted">{now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="font-display text-3xl font-medium">Your businesses</h1>
        </div>
        <Link href="/app/businesses/edit" className={PRIMARY}><Plus size={16} aria-hidden="true" />New business</Link>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Metric label="Posts to review" value={toReview} tint={PALETTE[4]} Icon={ClipboardCheck} />
        <Metric label="Ready to post" value={toPost} tint={PALETTE[0]} Icon={Send} />
        <Metric label="Weeks this month" value={thisMonth} tint={PALETTE[2]} Icon={CalendarRange} />
      </div>

      <section className="mt-8" aria-labelledby="mine-title">
        <h2 id="mine-title" className="font-display text-xl font-medium">{mine.length ? "Your businesses" : "Start with your business"}</h2>
        <p className="mt-1 text-sm text-muted">
          {mine.length ? "Each business keeps its own weeks. Pick up where you left off, or plan the next week." : "Tell the crew about a business once. Every week after that is a single click."}
        </p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {mine.map((b) => <Card key={b.id} business={b} runs={runs} bank={banks[b.id]} />)}
          <li className="flex min-h-[10rem] flex-col items-center justify-center rounded-xl border border-dashed border-line px-4 py-6 text-center">
            <CirclePlus size={26} strokeWidth={1.5} className="text-accent" aria-hidden="true" />
            <p className="mt-1 font-medium">Add a business</p>
            <p className="text-xs text-muted">Set it up once. Every week after is one click.</p>
            <Link href="/app/businesses/edit" className={`${SECONDARY} mt-3`}>New business</Link>
          </li>
        </ul>
        {mine.length ? null : <p className="mt-3 text-xs text-muted">Use made-up or public businesses only.</p>}
      </section>

      <section className="mt-10" aria-labelledby="samples-title">
        <h2 id="samples-title" className="font-display text-xl font-medium">Try a sample business</h2>
        <p className="mt-1 text-sm text-muted">Invented businesses to see the crew work. Duplicate one from its page to make it your own.</p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {SAMPLE_BUSINESSES.map((b) => <Card key={b.id} business={b} runs={runs} bank={banks[b.id]} />)}
        </ul>
      </section>
    </div>
  );
}
