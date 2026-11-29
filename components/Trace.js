"use client";
import { useEffect, useRef, useState } from "react";
import { AGENT_LABELS } from "@/lib/run-state";
import { AGENT_STYLE } from "@/components/agent-style";

const short = (v, n = 90) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

function who(ev) {
  const base = AGENT_LABELS[ev.agent] || ev.agent || "Crew";
  return ev.task ? `${base} #${ev.task}` : base;
}

function describeInput(input) {
  if (!input) return "";
  return input.query || input.url || (input.body ? "a draft post" : Array.isArray(input.angles) ? `${input.angles.length} ideas` : short(input, 80));
}

function summarizeResult(ev) {
  if (ev.error) return `Error: ${ev.error}`;
  const d = ev.data;
  if (d?.results) return `${d.results.length} results from ${d.source}`;
  if (d?.text) return `Read "${d.title || d.url}"`;
  if (d && "ok" in d) return d.ok ? "All checks passed" : `${d.errors?.length || 0} problem${d.errors?.length === 1 ? "" : "s"} to fix`;
  return short(d, 100);
}

function Row({ ev }) {
  const style = AGENT_STYLE[ev.agent];
  const tag = <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium ${style ? `${style.soft} ${style.text}` : "bg-code"}`}>{who(ev)}</span>;
  if (ev.t === "handoff") {
    return (
      <li className="rounded-lg border border-accent bg-accent-soft px-3 py-2 text-sm">
        <span className="font-medium text-accent">Handoff</span> {AGENT_LABELS[ev.from]} → {AGENT_LABELS[ev.to]}{ev.task ? ` (post #${ev.task})` : ""}: {ev.what}
      </li>
    );
  }
  if (ev.t === "sent_back") {
    return (
      <li className="rounded-lg border border-warn bg-warn-soft px-3 py-2 text-sm text-warn">
        <span className="font-medium">Sent back</span> Brand Critic → Writer (post #{ev.task}, scored {ev.score}/10, rewrite {ev.round}): {ev.feedback}
      </li>
    );
  }
  if (ev.t === "fallback") {
    return (
      <li className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
        Switched from {ev.from} to {ev.to}: {ev.reason}
      </li>
    );
  }
  if (ev.t === "wait") {
    return (
      <li className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
        {tag}<span>{ev.seconds > 0 ? `Waiting ${ev.seconds}s for the ${ev.provider} ${ev.reason}, then trying again` : `The ${ev.provider} model took too long to answer; trying again`}</span>
      </li>
    );
  }
  if (ev.t === "error") {
    return <li className="flex items-start gap-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{tag}<span>{ev.text}</span></li>;
  }
  if (ev.t === "tool_call") {
    return <li className="flex items-start gap-2 px-1 text-sm">{tag}<span><span className="font-mono text-xs text-accent">{ev.tool}</span> {describeInput(ev.input)}</span></li>;
  }
  if (ev.t === "tool_result") {
    return (
      <li className="px-1 text-sm">
        <details>
          <summary className="cursor-pointer text-muted"><span className="font-mono text-xs">{ev.tool}</span> → {summarizeResult(ev)}</summary>
          <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-code p-2 font-mono text-xs">{JSON.stringify(ev.error ? { error: ev.error } : ev.data, null, 2)}</pre>
        </details>
      </li>
    );
  }
  if (ev.t === "done") {
    return <li className="flex items-start gap-2 px-1 text-sm text-good">{tag}<span>Finished · {ev.tokens.toLocaleString()} tokens</span></li>;
  }
  return <li className="flex items-start gap-2 px-1 text-sm">{tag}<span>{ev.text}</span></li>;
}

export default function Trace({ events }) {
  const box = useRef(null);
  const [follow, setFollow] = useState(true);

  useEffect(() => {
    const el = box.current;
    if (el && follow) el.scrollTop = el.scrollHeight;
  }, [events, follow]);

  return (
    <div className="relative">
      <div
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
        }}
        className="h-[22rem] overflow-y-auto rounded-xl border border-line bg-surface p-3"
        role="log"
        aria-label="Crew trace"
      >
        {events.length === 0 ? (
          <p className="text-sm text-muted">Each agent&apos;s steps, tool calls and handoffs will appear here.</p>
        ) : (
          <ul className="space-y-1.5">{events.map((ev) => <Row key={ev.id} ev={ev} />)}</ul>
        )}
      </div>
      {!follow && (
        <button
          type="button"
          onClick={() => setFollow(true)}
          className="absolute bottom-3 right-5 rounded-full bg-ink px-3 py-1 text-xs font-medium text-on-ink shadow"
        >
          Jump to latest
        </button>
      )}
    </div>
  );
}
