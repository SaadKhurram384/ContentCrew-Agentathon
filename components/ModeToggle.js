"use client";
import { useSyncExternalStore } from "react";
import { Leaf } from "lucide-react";
import { getMode, setMode, subscribeMode } from "@/lib/mode";

// The free-mode switch. On: the crew uses the free Gemini models, so testing spends none of the LiteLLM (Claude) quota.
// Off: the crew uses the server's main provider. Kept in this browser, and read once at the start of every run.
export default function ModeToggle({ compact = false }) {
  const mode = useSyncExternalStore(subscribeMode, getMode, () => "main");
  const free = mode === "free";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={free}
      onClick={() => setMode(free ? "main" : "free")}
      title={free ? "Free mode is on: the free Gemini models are used and no LiteLLM quota is spent. Click to switch back to Claude." : "Free mode is off: Claude through LiteLLM is used and spends quota. Click to use the free Gemini models instead."}
      className={`w-full rounded-xl border text-left ${compact ? "flex min-h-10 items-center px-3" : "px-3 py-2.5"} ${free ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-code"}`}
    >
      <span className="flex w-full items-center justify-between gap-2 text-xs font-medium">
        <span className={`inline-flex items-center gap-1.5 ${free ? "text-accent" : "text-fg"}`}>
          <Leaf size={14} strokeWidth={1.75} aria-hidden="true" />
          Free mode {free ? "on" : "off"}
        </span>
        <span aria-hidden="true" className={`relative inline-block h-4 w-7 shrink-0 rounded-full ${free ? "bg-accent" : "bg-line"}`}>
          <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-surface transition-all ${free ? "left-[14px]" : "left-0.5"}`} />
        </span>
      </span>
      {compact ? null : <span className="mt-0.5 block text-[11px] text-muted">{free ? "Gemini · no quota used" : "Claude · LiteLLM"}</span>}
    </button>
  );
}
