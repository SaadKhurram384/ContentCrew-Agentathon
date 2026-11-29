import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import CopyPrompt from "@/components/CopyPrompt";
import { describeAgents } from "@/lib/agents/describe";

export const metadata = { title: "The agents" };

const Fact = ({ label, children }) => (
  <div>
    <dt className="text-xs font-medium text-muted">{label}</dt>
    <dd className="mt-0.5 text-sm">{children}</dd>
  </div>
);

// The page itself is static; the part that reads this server's settings sits inside a loading boundary.
export default function AgentsPage() {
  return (
    <Suspense fallback={<p className="mx-auto max-w-4xl px-4 py-10 text-muted">Loading the agents…</p>}>
      <AgentsContent />
    </Suspense>
  );
}

async function AgentsContent() {
  await connection(); // the model names depend on the settings of this server, so read them at request time
  const { providerName, agents } = describeAgents(process.env);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <h1 className="font-display text-3xl font-medium">The agents</h1>
      <p className="mt-2 max-w-3xl text-muted">
        Six agents hand work to each other. Below is what each one is for, what it uses, and the exact instructions (the system prompt) it follows. The prompts are produced by the same code the
        agents run, filled in for a sample business, so they match what is really sent to the model. Models shown are those of the current provider: {providerName}.
      </p>

      <nav aria-label="Agents" className="mt-4 flex flex-wrap gap-2 text-sm">
        {agents.map((a, i) => <a key={a.name} href={`#${a.name}`} className="rounded-full border border-line bg-surface px-3 py-1 no-underline">{i + 1}. {a.label}</a>)}
      </nav>

      <div className="mt-8 space-y-8">
        {agents.map((a, i) => (
          <section key={a.name} id={a.name} className="scroll-mt-6 rounded-xl border border-line bg-surface p-5">
            <p className="text-xs font-medium text-muted">Agent {i + 1}</p>
            <h2 className="font-display text-2xl font-semibold">{a.label}</h2>
            <p className="mt-2">{a.role}</p>

            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <Fact label="Receives from">{a.receivesFrom}</Fact>
              <Fact label="Hands work to">{a.handsTo}</Fact>
              <Fact label="Model">{a.model ? <><code className="rounded bg-code px-1.5 py-0.5 font-mono text-xs">{a.model}</code> ({a.tier === "fast" ? "the fast model" : "the reasoning model"})</> : "Not set"}</Fact>
              <Fact label="Tools">
                {a.tools.length ? (
                  <ul className="space-y-1">
                    {a.tools.map((t) => <li key={t.name}><code className="rounded bg-code px-1.5 py-0.5 font-mono text-xs">{t.name}</code> {t.description}</li>)}
                  </ul>
                ) : "None. It answers from what it is given."}
              </Fact>
              <Fact label="Limits">
                Up to {a.limits.maxTokens.toLocaleString("en-US")} tokens per reply; {a.limits.maxToolCalls === 0 ? "no tool calls" : `at most ${a.limits.maxToolCalls} tool calls`}
                {a.limits.minToolCalls ? `; sent back once if it makes fewer than ${a.limits.minToolCalls}` : ""}.
              </Fact>
              <Fact label="What it produces">{a.output}</Fact>
            </dl>

            <details className="mt-5">
              <summary className="cursor-pointer font-medium">System prompt</summary>
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-xs text-muted">The instructions the agent follows on every call.</p>
                <CopyPrompt text={a.systemPrompt} label="Copy prompt" />
              </div>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-code p-3 font-mono text-xs leading-relaxed">{a.systemPrompt}</pre>
            </details>

            <details className="mt-3">
              <summary className="cursor-pointer font-medium">Example of what it is given</summary>
              <p className="mt-2 text-xs text-muted">The message sent with the system prompt, for the sample business (Ironleaf Coffee Roasters).</p>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-code p-3 font-mono text-xs leading-relaxed">{a.exampleInput}</pre>
            </details>
          </section>
        ))}
      </div>
      <p className="mt-8 text-sm text-muted">
        These prompts contain no keys or private data. To see what an agent was given and produced in a real run, open a run and click the agent in the pipeline. <Link href="/app">Back to the start</Link>.
      </p>
    </main>
  );
}
