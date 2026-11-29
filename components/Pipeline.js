import { Check, X } from "lucide-react";
import { AGENT_LABELS } from "@/lib/run-state";
import { AGENT_ORDER, AGENT_STYLE } from "@/components/agent-style";

const STATUS = {
  waiting: "Waiting",
  working: "Working",
  done: "Done",
  failed: "Failed",
};

// The circle for one agent: its icon in its own colour while waiting, solid while it works, a tick when it is done.
function Circle({ agent, status }) {
  const s = AGENT_STYLE[agent];
  if (status === "done") return <span className={`flex h-10 w-10 items-center justify-center rounded-full ${s.soft} ${s.text}`}><Check size={19} strokeWidth={2} aria-hidden="true" /></span>;
  if (status === "failed") return <span className="flex h-10 w-10 items-center justify-center rounded-full bg-bad-soft text-bad"><X size={19} strokeWidth={2} aria-hidden="true" /></span>;
  if (status === "working") {
    return (
      <span className={`working-dot flex h-10 w-10 items-center justify-center rounded-full text-white ring-4 ring-offset-0 ${s.solid} ${s.halo}`}>
        <s.Icon size={19} strokeWidth={1.75} aria-hidden="true" />
      </span>
    );
  }
  return <span className={`flex h-10 w-10 items-center justify-center rounded-full bg-code ${s.text} opacity-70`}><s.Icon size={19} strokeWidth={1.75} aria-hidden="true" /></span>;
}

// Each agent is a button: pressing it opens that agent's details (what it was given, what it produced, how it did).
// only: show just these agents (the idea-bank page uses three). labels: text that replaces an agent's status, for example "From your bank".
export default function Pipeline({ agents, writerProgress, selected, onSelect, only, labels = {} }) {
  const order = only || AGENT_ORDER;
  return (
    <div>
      <ol className={`grid grid-cols-3 gap-x-2 gap-y-4 ${order.length > 3 ? "sm:grid-cols-6" : ""}`} aria-label="Agent pipeline">
        {order.map((key) => {
          const status = agents[key] || "waiting";
          const label = STATUS[status] || STATUS.waiting;
          const on = selected === key;
          const detail = labels[key] || (key === "writer" && writerProgress && status !== "waiting" ? writerProgress : label);
          return (
            <li key={key} className="relative">
              <button
                type="button"
                onClick={() => onSelect?.(on ? null : key)}
                aria-pressed={on}
                aria-label={`${AGENT_LABELS[key]}: ${label}. ${on ? "Hide" : "Show"} details`}
                className={`flex w-full flex-col items-center gap-1 rounded-xl px-1 py-2 text-center ${on ? "bg-code ring-2 ring-accent" : "hover:bg-code"}`}
              >
                <Circle agent={key} status={status} />
                <span className="text-sm font-medium leading-tight">{AGENT_LABELS[key]}</span>
                <span className={`text-xs ${status === "working" ? AGENT_STYLE[key].text : status === "failed" ? "text-bad" : "text-muted"}`}>{detail}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-center text-xs text-muted">Select an agent to see what it was given, what it produced and how it did.</p>
    </div>
  );
}
