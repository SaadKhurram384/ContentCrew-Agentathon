"use client";
import Link from "next/link";
import { FastForward, History } from "lucide-react";
import { SPEEDS } from "@/lib/replay";

// The strip above a replayed run: it says plainly that this is a recording, and lets the person speed it up or jump to the end.
export default function ReplayBar({ title, mode, playing, speed, onSpeed, onSkip, businessId }) {
  return (
    <div role="status" className="mt-4 rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-start gap-2">
          <History size={17} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
          <span>
            <span className="font-medium">Replay: {title}.</span>{" "}
            This is a recording of a real run{mode === "free" ? " on the free models" : ""}. It plays the same screens at no cost, and no model is called.
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {playing ? (
            <>
              <span className="text-xs text-muted">Speed</span>
              {SPEEDS.map((n) => (
                <button key={n} type="button" onClick={() => onSpeed(n)} aria-pressed={speed === n} className={`min-h-8 rounded-lg border px-2.5 text-xs ${speed === n ? "border-accent bg-surface font-medium" : "border-line bg-surface text-muted hover:bg-code"}`}>{n}x</button>
              ))}
              <button type="button" onClick={onSkip} className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-ink px-3 text-xs font-medium text-on-ink hover:opacity-90"><FastForward size={13} aria-hidden="true" />Skip to the end</button>
            </>
          ) : (
            <Link href={`/app/plan?biz=${encodeURIComponent(businessId)}`} className="inline-flex min-h-8 items-center rounded-lg bg-ink px-3 text-xs font-medium text-on-ink no-underline hover:opacity-90">Plan a real week</Link>
          )}
        </div>
      </div>
      {playing ? null : <p className="mt-2 text-xs text-muted">The recording has finished. You can review, approve and edit the posts and make their visuals. Actions that need a model (asking the Critic again, rewriting, making a picture) are off in a replay.</p>}
    </div>
  );
}
