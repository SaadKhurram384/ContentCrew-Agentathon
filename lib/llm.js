// Model client for the crew. Providers:
//   litellm (default): SSI's LiteLLM gateway with your Agent-A-Thon key (Claude Sonnet 5.5 / Haiku 5.5).
//                      Wire format by LLM_API_FORMAT: anthropic (Anthropic SDK, /v1/messages) or openai (/chat/completions).
//   nvidia:            NVIDIA NIM (build.nvidia.com), free, OpenAI-compatible. Nemotron models with thinking switched off.
//   gemini:            Google Gemini API (aistudio.google.com) through its OpenAI-compatible endpoint.
// LLM_PROVIDER picks the main provider; LLM_FALLBACK names a backup that takes over when the main one fails.
// Agents ask for a tier ("reasoning" or "fast"), and each provider maps it to its own model.
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

// How long one model request may take, in total. Override with LLM_TIMEOUT_MS.
export const DEFAULT_TIMEOUT_MS = 45_000; // normal answers take 3 to 30 seconds; a hang is cut off sooner and retried

export const PROVIDERS = ["litellm", "nvidia", "gemini"];
export const PROVIDER_NAMES = { litellm: "Claude via SSI LiteLLM", nvidia: "NVIDIA NIM", gemini: "Google Gemini" };

// USD per 1M tokens. Claude: Anthropic list prices (Nov 2026). NVIDIA's hosted API is free.
// Gemini has no entry yet, so its cost shows as unknown (null) until its prices are added here.
// The gateway's own cost header wins when it sends one.
const PRICES = [
  { match: /^nvidia\/|nemotron/i, in: 0, out: 0 },
  { match: /sonnet/i, in: 2.0, out: 10.0 },
  { match: /haiku/i, in: 0.1, out: 0.5 },
];

export function costUsd(model, inputTokens, outputTokens) {
  const p = PRICES.find((x) => x.match.test(model || ""));
  if (!p) return null;
  return (inputTokens * p.in + outputTokens * p.out) / 1e6;
}

export class LlmError extends Error {
  constructor(message, { status, retryable = false, provider, retryAfterMs, timedOut = false } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
    this.provider = provider;
    this.retryAfterMs = retryAfterMs;
    this.timedOut = timedOut; // the model did not finish answering in time
  }
}

// ---------- provider settings ----------
export function providerConfig(provider, env = process.env) {
  if (provider === "litellm") {
    return {
      provider,
      apiKey: env.LITELLM_API_KEY,
      baseURL: (env.LITELLM_BASE_URL || "").replace(/\/$/, ""),
      format: (env.LLM_API_FORMAT || "anthropic").toLowerCase(),
      models: { reasoning: env.MODEL_REASONING || "claude-sonnet-5-5", fast: env.MODEL_FAST || "claude-haiku" },
      supportsEffort: true,
      missing: !env.LITELLM_API_KEY || !env.LITELLM_BASE_URL ? "LITELLM_API_KEY and LITELLM_BASE_URL" : null,
    };
  }
  if (provider === "nvidia") {
    return {
      provider,
      apiKey: env.NVIDIA_API_KEY,
      baseURL: (env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1").replace(/\/$/, ""),
      format: "openai",
      models: {
        reasoning: env.NVIDIA_MODEL_REASONING || "nvidia/nemotron-3.5-lightning-30b-a3b",
        fast: env.NVIDIA_MODEL_FAST || "nvidia/nemotron-3.5-bolt-e4b",
      },
      // Nemotron 3.5 thinks for minutes unless asked not to (found in the earlier project, 2026-11-11).
      extraBody: { chat_template_kwargs: { enable_thinking: false } },
      supportsEffort: false,
      missing: !env.NVIDIA_API_KEY ? "NVIDIA_API_KEY" : null,
    };
  }
  if (provider === "gemini") {
    return {
      provider,
      apiKey: env.GEMINI_API_KEY,
      baseURL: (env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai").replace(/\/$/, ""),
      format: "openai",
      // Free-tier Flash models by default. `npm run check:llm` lists the models your key can use if one isn't available.
      models: { reasoning: env.GEMINI_MODEL_REASONING || "gemini-3.5-flash-lite", fast: env.GEMINI_MODEL_FAST || "gemini-3.5-flash-lite" },
      supportsEffort: true, // Gemini's OpenAI endpoint takes reasoning_effort
      missing: !env.GEMINI_API_KEY ? "GEMINI_API_KEY" : null,
    };
  }
  throw new LlmError(`Unknown LLM provider "${provider}". Use one of: ${PROVIDERS.join(", ")}.`);
}

export function isConfigured(provider, env = process.env) {
  return !providerConfig(provider, env).missing;
}

// FREE_ONLY (on unless set to false/0/off): the crew may only use models that cost you nothing.
//   nvidia: every model on NVIDIA's hosted API is free.
//   gemini: Flash models only (Gemini's free tier); Pro and other paid models are refused.
//   litellm: allowed; it runs on the organizers' Agent-A-Thon key, so nothing is billed to you.
export function freeOnly(env = process.env) {
  return !/^(0|false|no|off)$/i.test(String(env.FREE_ONLY ?? "true").trim());
}

export function notFreeReason(provider, model) {
  if (provider === "gemini" && !/flash/i.test(model || "")) return `${model} is not a free-tier Gemini model (FREE_ONLY allows Gemini Flash models only)`;
  return null;
}

// ---------- Anthropic format ----------
// Prompt caching: the long system prompt (the same for every call of an agent) and the first user message (the same for every
// step of one agent's tool loop) are marked as cacheable. Anthropic then bills a repeat read at about a tenth of the normal
// input price. Prompts below the model's minimum size are simply not cached, so this is always safe to send.
const CACHE = { type: "ephemeral" };
export function cachedRequestParts(state) {
  const system = state.system ? [{ type: "text", text: String(state.system), cache_control: CACHE }] : undefined;
  const messages = state.messages.map((m, i) =>
    i === 0 && typeof m.content === "string" ? { ...m, content: [{ type: "text", text: m.content, cache_control: CACHE }] } : m,
  );
  return { system, messages };
}

function anthropicAdapter(cfg) {
  // The SDK appends /v1/messages; the gateway serves it under /litellm, so drop a trailing /v1.
  const client = new Anthropic({ apiKey: cfg.apiKey, baseURL: cfg.baseURL.replace(/\/v1$/, ""), maxRetries: 1, timeout: cfg.timeoutMs });
  return {
    provider: cfg.provider,
    format: "anthropic",
    models: cfg.models,
    start: ({ system, user }) => ({ system, messages: [{ role: "user", content: user }] }),
    async step(state, { model, tools, maxTokens, effort }) {
      let res, cost;
      const signal = AbortSignal.timeout(cfg.timeoutMs); // covers the whole answer, not just the first bytes
      const parts = cachedRequestParts(state);
      try {
        const { data, response } = await client.messages
          .create({
            model,
            max_tokens: maxTokens,
            ...(parts.system ? { system: parts.system } : {}),
            messages: parts.messages,
            ...(tools?.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) } : {}),
            ...(effort && cfg.supportsEffort ? { output_config: { effort } } : {}),
          }, { signal })
          .withResponse();
        res = data;
        cost = Number(response.headers.get("x-litellm-response-cost")) || null;
      } catch (e) {
        throw wrapError(e, Anthropic, cfg.provider, signal.aborted ? cfg.timeoutMs : 0);
      }
      state.messages.push({ role: "assistant", content: res.content });
      return {
        text: res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(),
        toolCalls: res.content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, input: b.input })),
        stopReason: res.stop_reason,
        // Input tokens counted as written plus read from the cache, so the figure shown means "what the model was given".
        usage: usage(cfg.provider, model, (res.usage?.input_tokens || 0) + (res.usage?.cache_creation_input_tokens || 0) + (res.usage?.cache_read_input_tokens || 0), res.usage?.output_tokens, cost),
      };
    },
    addToolResults(state, results) {
      state.messages.push({
        role: "user",
        content: results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })),
      });
    },
  };
}

// ---------- OpenAI format (LiteLLM fallback format, NVIDIA) ----------
function openaiAdapter(cfg) {
  const client = new OpenAI({ apiKey: cfg.apiKey, baseURL: cfg.baseURL, maxRetries: 1, timeout: cfg.timeoutMs });
  return {
    provider: cfg.provider,
    format: "openai",
    models: cfg.models,
    start: ({ system, user }) => ({ messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    async step(state, { model, tools, maxTokens, effort }) {
      let data, cost;
      const signal = AbortSignal.timeout(cfg.timeoutMs); // covers the whole answer, not just the first bytes
      try {
        const out = await client.chat.completions
          .create({
            model,
            max_tokens: maxTokens,
            messages: state.messages,
            ...(tools?.length ? { tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })) } : {}),
            ...(effort && cfg.supportsEffort ? { reasoning_effort: effort } : {}),
            ...(cfg.extraBody || {}),
          }, { signal })
          .withResponse();
        data = out.data;
        cost = Number(out.response.headers.get("x-litellm-response-cost")) || null;
      } catch (e) {
        throw wrapError(e, OpenAI, cfg.provider, signal.aborted ? cfg.timeoutMs : 0);
      }
      const msg = data.choices?.[0]?.message || {};
      state.messages.push(msg);
      return {
        text: (msg.content || "").trim(),
        toolCalls: (msg.tool_calls || []).map((c) => ({ id: c.id, name: c.function.name, input: safeJson(c.function.arguments) })),
        stopReason: data.choices?.[0]?.finish_reason,
        usage: usage(cfg.provider, model, data.usage?.prompt_tokens, data.usage?.completion_tokens, cost),
      };
    },
    addToolResults(state, results) {
      for (const r of results) state.messages.push({ role: "tool", tool_call_id: r.id, content: r.content });
    },
  };
}

function safeJson(s) {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return { _invalid: s };
  }
}

function usage(provider, model, inputTokens = 0, outputTokens = 0, gatewayCost = null) {
  return { provider, model, inputTokens, outputTokens, usd: gatewayCost ?? costUsd(model, inputTokens, outputTokens) };
}

// How long the provider asked us to wait: the Retry-After header, or a hint in the message ("retry in 18.5s", "retryDelay":"18s").
export function retryHint(e) {
  const header = Number(e?.headers?.get?.("retry-after"));
  if (Number.isFinite(header) && header > 0) return header * 1000;
  const m = /retry(?:Delay"?:\s*"|\s+in\s+)(\d+(?:\.\d+)?)s/i.exec(String(e?.message || ""));
  return m ? Math.ceil(Number(m[1]) * 1000) : undefined;
}

function wrapError(e, Sdk, provider, timedOutAfterMs = 0) {
  const name = PROVIDER_NAMES[provider] || provider;
  if (timedOutAfterMs) return new LlmError(`${name} did not finish answering within ${Math.round(timedOutAfterMs / 1000)} seconds.`, { retryable: true, provider, timedOut: true });
  if (e instanceof Sdk.APIError) {
    const status = e.status;
    const retryable = !status || status === 408 || status === 429 || status >= 500;
    const msg =
      status === 401 || status === 403 ? `${name} refused the key.`
      : status === 402 ? `${name} says the key has no credit left.`
      : status === 429 ? `Too many requests to ${name}; try again in a minute.`
      : status === 404 ? `${name} has no such model or endpoint.`
      : `${name} error${status ? ` ${status}` : ""}: ${e.message}`;
    return new LlmError(msg, { status, retryable, provider, retryAfterMs: retryHint(e) });
  }
  return new LlmError(`Could not reach ${name}: ${e.message}`, { retryable: true, provider });
}

// One provider's adapter. provider defaults to LLM_PROVIDER, else litellm.
export function createLlm(env = process.env, provider = env.LLM_PROVIDER || "litellm") {
  const cfg = providerConfig(provider.toLowerCase(), env);
  if (cfg.missing) throw new LlmError(`${PROVIDER_NAMES[cfg.provider]} needs ${cfg.missing}.`, { provider: cfg.provider });
  if (freeOnly(env)) {
    const reason = Object.values(cfg.models).map((m) => notFreeReason(cfg.provider, m)).find(Boolean);
    if (reason) throw new LlmError(`${reason}. Pick a free model or set FREE_ONLY=false.`, { provider: cfg.provider });
  }
  const timeoutMs = Number(env.LLM_TIMEOUT_MS) > 0 ? Number(env.LLM_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
  const withTimeout = { ...cfg, timeoutMs };
  return cfg.format === "anthropic" ? anthropicAdapter(withTimeout) : openaiAdapter(withTimeout);
}

// The main provider plus its backup (when LLM_FALLBACK names a configured provider other than the main one).
// mode "free" ignores LLM_PROVIDER and uses the free Gemini models with no backup, so a test never touches the LiteLLM quota.
// ALLOW_FREE_MODE=false switches that off for a server that must only use its main provider.
export function createCrewLlm(env = process.env, mode = "main") {
  if (mode === "free") {
    if (String(env.ALLOW_FREE_MODE || "").toLowerCase() === "false") throw new LlmError("Free mode is switched off on this server.");
    try {
      return { primary: createLlm(env, "gemini"), backup: null };
    } catch (e) {
      throw new LlmError(`Free mode: ${e.message}`, { provider: "gemini" });
    }
  }
  const primary = createLlm(env);
  const fb = (env.LLM_FALLBACK || "").toLowerCase();
  let backup = null;
  if (fb && fb !== primary.provider && isConfigured(fb, env)) {
    try {
      backup = createLlm(env, fb);
    } catch {
      backup = null; // e.g. a paid backup model while FREE_ONLY is on: run without a backup rather than fail
    }
  }
  return { primary, backup };
}

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_RATE_WAITS = 3;
const MAX_STALL_RETRIES = 2; // three attempts in all, at most about 135 seconds
const MAX_WAIT_MS = 25_000;
// 429 is a per-minute quota; 500, 502, 503 and 504 are the provider being busy for a moment (Gemini sends 503 "high demand"). Both are waited out.
const BUSY_STATUSES = new Set([429, 500, 502, 503, 504]);

// A 429 is a per-minute quota, not a failure: wait as long as the provider asks (capped) and try the same step again.
// The conversation state is only changed after a successful step, so a retry is safe.
async function stepWithRetry(adapter, state, opts, onEvent, sleep) {
  let stalls = 0;
  for (let attempt = 0; ; attempt++) {
    try {
      return await adapter.step(state, opts);
    } catch (e) {
      // An answer that stalls is tried twice more before giving up (the next provider may then take over).
      if (e instanceof LlmError && e.timedOut && stalls < MAX_STALL_RETRIES) {
        stalls += 1;
        onEvent({ t: "wait", provider: adapter.provider, seconds: 0, reason: "stalled answer" });
        continue;
      }
      if (!(e instanceof LlmError) || !BUSY_STATUSES.has(e.status) || attempt >= MAX_RATE_WAITS) throw e;
      const ms = Math.min(Math.max(e.retryAfterMs ?? 8000, 3000), MAX_WAIT_MS);
      onEvent({ t: "wait", provider: adapter.provider, seconds: Math.round(ms / 1000), reason: e.status === 429 ? "rate limit" : "busy period" });
      await sleep(ms);
    }
  }
}

// Runs one agent turn with tools until the model stops asking for them.
// adapter: from createLlm() (or a fake in tests). tier: "reasoning" | "fast" (or pass model directly).
// tools: [{ name, description, parameters, run(input) }]. onEvent receives tool_call, tool_result, usage and text events.
export async function runToolLoop(adapter, { system, user, tier = "reasoning", model, tools = [], maxTokens = 2000, effort, maxToolCalls = 6, onEvent = () => {}, sleep = defaultSleep }) {
  const useModel = model || adapter.models?.[tier];
  const state = adapter.start({ system, user });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const total = { inputTokens: 0, outputTokens: 0, usd: 0 };
  let calls = 0;
  for (;;) {
    const allowTools = calls < maxToolCalls;
    const r = await stepWithRetry(adapter, state, { model: useModel, tools: allowTools ? tools : [], maxTokens, effort }, onEvent, sleep);
    total.inputTokens += r.usage.inputTokens;
    total.outputTokens += r.usage.outputTokens;
    total.usd += r.usage.usd || 0;
    onEvent({ t: "usage", ...r.usage });
    if (r.stopReason === "refusal") throw new LlmError("The model declined this request.", { provider: adapter.provider });
    if (!r.toolCalls.length || !allowTools) {
      if (r.text) onEvent({ t: "text", text: r.text });
      return { text: r.text, usage: total, toolCalls: calls, provider: adapter.provider, model: useModel, stopReason: r.stopReason };
    }
    const results = await Promise.all(
      r.toolCalls.map(async (c) => {
        calls += 1;
        onEvent({ t: "tool_call", tool: c.name, input: c.input, id: c.id });
        const tool = byName[c.name];
        try {
          if (!tool) throw new Error(`Unknown tool ${c.name}`);
          const out = await tool.run(c.input || {});
          onEvent({ t: "tool_result", tool: c.name, id: c.id, data: out });
          return { id: c.id, content: typeof out === "string" ? out : JSON.stringify(out) };
        } catch (e) {
          onEvent({ t: "tool_result", tool: c.name, id: c.id, error: e.message });
          return { id: c.id, content: `Error: ${e.message}`, isError: true };
        }
      }),
    );
    adapter.addToolResults(state, results);
  }
}

// Errors that the backup provider can fix: the main one is down, busy, out of credit, refusing the key or missing the model.
const SWITCH_STATUSES = new Set([401, 402, 403, 404]);
export function shouldFallBack(err) {
  return err instanceof LlmError && (err.retryable || SWITCH_STATUSES.has(err.status));
}

// runToolLoop on the main provider; when it fails in a way the backup can fix, the whole turn reruns on the backup.
// Tools are read-only, so a rerun is safe. The trace gets a "fallback" event saying who took over and why.
export async function runWithFallback({ primary, backup }, opts) {
  try {
    return await runToolLoop(primary, opts);
  } catch (e) {
    if (!backup || !shouldFallBack(e)) throw e;
    (opts.onEvent || (() => {}))({ t: "fallback", from: primary.provider, to: backup.provider, reason: e.message });
    return { ...(await runToolLoop(backup, opts)), fellBackFrom: primary.provider };
  }
}
