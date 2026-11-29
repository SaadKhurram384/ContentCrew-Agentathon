"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { subscribeHistory, snapshotHistory, parseRuns, deleteRun, clearRuns } from "@/lib/history";
import { runWeek, weekLabel } from "@/lib/weeks";

const STATUS = { done: "Finished", running: "Interrupted", stopped: "Stopped", failed: "Stopped by an error", idle: "Not started" };

export default function HistoryList() {
  // The server render sees null and shows the loading line; localStorage only exists in the browser.
  const raw = useSyncExternalStore(subscribeHistory, snapshotHistory, () => null);
  const [confirmAll, setConfirmAll] = useState(false);

  if (raw === null) return <p className="mt-6 text-muted">Loading your saved runs…</p>;
  const runs = parseRuns(raw).sort((a, b) => b.updatedAt - a.updatedAt);

  if (!runs.length) {
    return (
      <div className="mt-6 rounded-xl border border-line bg-surface p-6">
        <p className="font-medium">No runs yet.</p>
        <p className="mt-1 text-sm text-muted">Every run is saved in this browser automatically, with its plan, research, posts, edits and visuals. <Link href="/app">Plan a week</Link> and it will appear here.</p>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <ul className="space-y-3">
        {runs.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold">{r.name} <span className="font-normal text-muted">· {weekLabel(runWeek(r))}</span></p>
              <p className="text-sm text-muted">
                {new Date(r.updatedAt).toLocaleString()} · {STATUS[r.state.status] || r.state.status}
              </p>
              <p className="mt-1 text-sm">
                {r.counts.posts} post{r.counts.posts === 1 ? "" : "s"} · {r.counts.approved} approved · {r.counts.withVisuals} with visuals · {r.counts.posted || 0} posted ·{" "}
                {r.state.usd > 0 ? `$${r.state.usd.toFixed(4)}` : "free models"}
              </p>
            </div>
            <div className="flex gap-2">
              <Link href={`/app/run?run=${encodeURIComponent(r.id)}`} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-on-ink no-underline hover:opacity-90">Open</Link>
              <button type="button" onClick={() => deleteRun(r.id)} className="rounded-lg border border-line px-3 py-1.5 text-sm" aria-label={`Delete the saved run for ${r.name}`}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        {confirmAll ? (
          <>
            <span>Delete all {runs.length} saved runs?</span>
            <button type="button" onClick={() => { clearRuns(); setConfirmAll(false); }} className="rounded-lg border border-bad px-3 py-1.5 text-bad">Yes, delete them all</button>
            <button type="button" onClick={() => setConfirmAll(false)} className="rounded-lg border border-line px-3 py-1.5">Keep them</button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirmAll(true)} className="rounded-lg border border-line px-3 py-1.5">Delete all</button>
        )}
        <span className="text-xs text-muted">Saved in this browser only. Clearing the browser&apos;s site data removes them.</span>
      </div>
    </div>
  );
}
