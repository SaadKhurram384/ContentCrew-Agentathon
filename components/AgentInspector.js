"use client";
import Link from "next/link";
import { AGENT_LABELS, AGENT_JOBS } from "@/lib/run-state";

import { agentQuality, formatMs } from "@/lib/quality";

const THREE = ["planner", "researcher", "strategist"]; // the agents a week from the idea bank does not run

const TONE = { good: "text-good", warn: "text-warn", bad: "text-bad" };
const json = (v) => JSON.stringify(v, null, 2);

function Measures({ list }) {
  if (!list.length) return <p className="text-sm text-muted">There is nothing to measure yet. This agent has not produced anything in this run.</p>;
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((m) => (
        <div key={m.label} className="rounded-lg bg-code p-3">
          <dt className="text-xs text-muted">{m.label}</dt>
          <dd className={`mt-0.5 font-medium ${TONE[m.tone] || ""}`}>{m.value}</dd>
          {m.detail ? <dd className="mt-1 text-xs text-muted">{m.detail}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

const Badge = ({ children }) => <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn">{children}</span>;

function Call({ c, state }) {
  const tokens = (c.usage?.inputTokens || 0) + (c.usage?.outputTokens || 0);
  const output = c.outputRef ? state[c.outputRef] : c.output;
  return (
    <li className="rounded-lg border border-line">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-sm">
          <span className="font-medium">Call {c.id}{c.task ? ` · post ${c.task}` : ""}</span>
          <span className="text-muted">{formatMs(c.ms)} · {tokens.toLocaleString("en-US")} tokens{c.toolCalls ? ` · ${c.toolCalls} tool call${c.toolCalls === 1 ? "" : "s"}` : ""}</span>
          {c.repaired ? <Badge>Sent back once for a fix</Badge> : null}
          {c.nudged ? <Badge>Asked to search first</Badge> : null}
          {c.fellBackFrom ? <Badge>Backup provider answered</Badge> : null}
        </summary>
        <div className="space-y-3 border-t border-line px-3 py-3 text-sm">
          <div>
            <p className="font-medium">How it ran</p>
            <p className="text-muted">
              {c.provider || "provider unknown"} · {c.model || "model unknown"} · {(c.usage?.inputTokens || 0).toLocaleString("en-US")} tokens in, {(c.usage?.outputTokens || 0).toLocaleString("en-US")} out ·{" "}
              {c.usage?.usd > 0 ? `$${c.usage.usd.toFixed(4)}` : "free"} · {formatMs(c.ms)}
            </p>
          </div>
          <div>
            <p className="font-medium">What it was given</p>
            <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-code p-2 font-mono text-xs">{json(c.input)}</pre>
          </div>
          <div>
            <p className="font-medium">What it produced</p>
            {output === undefined || output === null ? (
              <p className="text-muted">The result was not kept for this call.</p>
            ) : (
              <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-code p-2 font-mono text-xs">{json(output)}</pre>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}

export default function AgentInspector({ agent, state, business, onClose }) {
  const calls = (state.calls || []).filter((c) => c.agent === agent);
  const measures = agentQuality(state, business)[agent] || [];
  return (
    <section aria-label={`${AGENT_LABELS[agent]} details`} className="mt-5 rounded-xl border border-accent bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold">{AGENT_LABELS[agent]}: details of this run</h2>
          <p className="text-sm text-muted">{AGENT_JOBS[agent]}. <Link href={`/app/agents#${agent}`}>See its system prompt and tools</Link>.</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg border border-line px-3 py-1 text-sm">Close</button>
      </div>

      <h3 className="mt-4 text-sm font-medium">How it did</h3>
      <div className="mt-2"><Measures list={measures} /></div>

      <h3 className="mt-5 text-sm font-medium">Its calls ({calls.length})</h3>
      {calls.length ? (
        <ul className="mt-2 space-y-2">{calls.map((c) => <Call key={c.id} c={c} state={state} />)}</ul>
      ) : (
        <p className="mt-2 text-sm text-muted">{state.source?.kind === "bank" && THREE.includes(agent) ? "This week took its ideas from your idea bank, so this agent did not run. Its research and ideas are the bank's." : (state.calls || []).length ? "This agent has not been called in this run." : "No call details were saved for this run. Runs made before this feature existed do not have them."}</p>
      )}
    </section>
  );
}
