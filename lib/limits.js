// Protects the live app's budget without a database. Three layers, all on the server:
//   1. a per-visitor allowance per hour (kept in the server's memory, so it is best effort on a serverless host; Vercel's own
//      firewall rule is the second line, see docs/deployment.md),
//   2. a budget guard: before a Claude (LiteLLM) request the key's remaining budget is read from the gateway, and the request is
//      refused when less than BUDGET_RESERVE_USD is left, so something is always kept for judging,
//   3. a kill switch: LIVE_RUNS=off turns live Claude runs off at once.
// Free mode (the free Gemini models) never touches the Claude budget and has its own, larger allowance.
const WINDOW_MS = 3_600_000;
const buckets = new Map(); // "main:1.2.3.4" -> request times inside the last hour
const budgetCache = { at: 0, value: undefined };
const BUDGET_CACHE_MS = 30_000;

const num = (v, d) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);

export function limitsFromEnv(env = process.env) {
  return {
    mainPerHour: num(env.LIMIT_MAIN_PER_HOUR, 60), // about three Claude weeks an hour per visitor
    freePerHour: num(env.LIMIT_FREE_PER_HOUR, 240),
    imagePerHour: num(env.LIMIT_IMAGE_PER_HOUR, 15),
    reserveUsd: num(env.BUDGET_RESERVE_USD, 3),
    liveRuns: String(env.LIVE_RUNS || "").trim().toLowerCase() !== "off",
  };
}

export const resetLimits = () => {
  buckets.clear();
  budgetCache.at = 0;
  budgetCache.value = undefined;
};

// Counts one request for `key` and says whether it is allowed. max 0 means none are.
export function hit(key, max, now = Date.now()) {
  const list = (buckets.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= max) {
    buckets.set(key, list);
    return { ok: false, retryAfter: Math.max(1, Math.ceil(((list[0] ?? now) + WINDOW_MS - now) / 1000)) };
  }
  list.push(now);
  buckets.set(key, list);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] >= WINDOW_MS) buckets.delete(k);
  return { ok: true, remaining: max - list.length };
}

// The visitor's address as the host reports it (Vercel sets x-forwarded-for); "local" when there is none.
export function clientIp(request) {
  const xff = request.headers.get("x-forwarded-for");
  return (xff && xff.split(",")[0].trim()) || request.headers.get("x-real-ip") || "local";
}

// What is left of the Claude key's budget: { spend, max, remaining }, or null when it cannot be known (no gateway configured,
// the gateway did not answer). The answer is kept for 30 seconds so a busy crew does not ask for it on every call.
export async function budgetStatus(env = process.env, fetchImpl = fetch, now = Date.now()) {
  if (budgetCache.value !== undefined && now - budgetCache.at < BUDGET_CACHE_MS) return budgetCache.value;
  let value = null;
  const base = String(env.LITELLM_BASE_URL || "").replace(/\/+$/, "").replace(/\/v1$/, "");
  if (base && env.LITELLM_API_KEY) {
    try {
      const r = await fetchImpl(`${base}/key/info`, { headers: { Authorization: `Bearer ${env.LITELLM_API_KEY}` }, signal: AbortSignal.timeout(4000) });
      const info = (await r.json())?.info;
      if (r.ok && Number.isFinite(info?.spend) && Number.isFinite(info?.max_budget)) value = { spend: info.spend, max: info.max_budget, remaining: info.max_budget - info.spend };
    } catch {
      value = null; // not knowing is not a reason to stop everyone; the per-visitor allowance still applies
    }
  }
  budgetCache.at = now;
  budgetCache.value = value;
  return value;
}

const refuse = (status, message, retryAfter) => ({ ok: false, status, message, retryAfter });
const minutes = (s) => Math.max(1, Math.ceil(s / 60));

// Decides whether an agent request may go ahead. mode is "free" or "main" (anything else counts as main).
export async function gate({ ip = "local", mode = "main" }, { env = process.env, fetchImpl = fetch, now = Date.now() } = {}) {
  const lim = limitsFromEnv(env);
  if (mode === "free") {
    const h = hit(`free:${ip}`, lim.freePerHour, now);
    return h.ok ? { ok: true } : refuse(429, `You have used this hour's allowance of ${lim.freePerHour} free-mode requests. Try again in about ${minutes(h.retryAfter)} minutes.`, h.retryAfter);
  }
  if (!lim.liveRuns) return refuse(503, "Live runs with Claude are switched off on this server. Turn on Free mode in the sidebar to try the app on the free models.", 300);
  const budget = await budgetStatus(env, fetchImpl, now);
  if (budget && budget.remaining < lim.reserveUsd) {
    return refuse(503, "The demo's Claude budget is nearly used up, so live Claude runs are paused to keep some for everyone. Turn on Free mode in the sidebar to keep trying the app on the free models.", 600);
  }
  const h = hit(`main:${ip}`, lim.mainPerHour, now);
  return h.ok ? { ok: true } : refuse(429, `You have used this hour's allowance of ${lim.mainPerHour} Claude requests (about ${Math.floor(lim.mainPerHour / 20)} weeks). Turn on Free mode in the sidebar, or try again in about ${minutes(h.retryAfter)} minutes.`, h.retryAfter);
}
