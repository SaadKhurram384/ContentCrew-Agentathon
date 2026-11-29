import { connection } from "next/server";
import { PROVIDERS, PROVIDER_NAMES, providerConfig, freeOnly } from "@/lib/llm";
import { budgetStatus, limitsFromEnv } from "@/lib/limits";

// Cheap status for the header and for uptime checks during judging. Makes no model call, so it costs nothing.
export async function GET() {
  await connection(); // read env at request time, never at build time
  const lim = limitsFromEnv();
  const budget = await budgetStatus(process.env); // read-only; costs nothing
  const main = (process.env.LLM_PROVIDER || "litellm").toLowerCase();
  const fallback = (process.env.LLM_FALLBACK || "").toLowerCase() || null;
  const providers = Object.fromEntries(
    PROVIDERS.map((p) => {
      const c = providerConfig(p);
      return [p, { name: PROVIDER_NAMES[p], ready: !c.missing, ...(c.missing ? { needs: c.missing } : {}), models: c.models }];
    }),
  );
  return Response.json({
    ok: Boolean(providers[main]?.ready),
    provider: main,
    fallback: fallback && fallback !== main && providers[fallback]?.ready ? fallback : null,
    freeOnly: freeOnly(),
    // Whether live Claude runs are being accepted, without showing any amounts: on, low (the budget guard has paused them), off (kill switch), unknown.
    liveRuns: !lim.liveRuns ? "off" : !budget ? "unknown" : budget.remaining < lim.reserveUsd ? "low" : "on",
    providers,
    search: process.env.JINA_API_KEY ? "jina" : process.env.TAVILY_API_KEY ? "tavily" : "wikipedia",
  });
}
