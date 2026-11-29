import { runQuality } from "@/lib/quality";

const TONE = { good: "text-good", warn: "text-warn", bad: "text-bad" };

// The whole run in a few numbers.
export default function RunQuality({ state }) {
  const list = runQuality(state);
  return (
    <section aria-label="Run quality" className="mt-6 rounded-xl border border-line bg-surface p-4">
      <h2 className="font-display text-lg font-semibold">Run quality</h2>
      <p className="text-sm text-muted">How this run went, from its own data. Select an agent above for the detail behind each number.</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {list.map((m) => (
          <div key={m.label} className="rounded-lg bg-code p-3">
            <dt className="text-xs text-muted">{m.label}</dt>
            <dd className={`mt-0.5 font-medium ${TONE[m.tone] || ""}`}>{m.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
