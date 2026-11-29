// Checks every model provider that has a key in .env.local: does the key work, and do tool calls work?
// For LiteLLM it tries both wire formats and says which to use. Run: npm run check:llm
// Each provider gets 2 tiny calls (Claude and Gemini: well under one cent; NVIDIA: free).
import { createLlm, runToolLoop, isConfigured, providerConfig, freeOnly, PROVIDER_NAMES } from "../lib/llm.js";

// Gemini: when a model isn't found, show the text models this key can use (OpenAI-compatible /models list).
async function geminiTextModels() {
  const c = providerConfig("gemini");
  try {
    const r = await fetch(`${c.baseURL}/models`, { headers: { Authorization: `Bearer ${c.apiKey}` } });
    if (!r.ok) return `could not list models (${r.status})`;
    const ids = ((await r.json()).data || []).map((m) => String(m.id).replace(/^models\//, ""));
    const text = ids.filter((id) => /^gemini-/.test(id) && !/image|tts|embed|audio|live/.test(id));
    return (freeOnly() ? text.filter((id) => /flash/.test(id)) : text).join(", ");
  } catch (e) {
    return `could not list models (${e.message})`;
  }
}

const addTool = {
  name: "add",
  description: "Adds two numbers and returns the sum.",
  parameters: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } }, required: ["a", "b"], additionalProperties: false },
  run: ({ a, b }) => ({ sum: a + b }),
};

async function check(provider, env) {
  const out = { provider: PROVIDER_NAMES[provider], format: providerConfig(provider, env).format };
  try {
    const llm = createLlm(env, provider);
    out.format = llm.format;
    const plain = await runToolLoop(llm, { system: "Answer in one word.", user: "Reply with the word OK.", tier: "fast", maxTokens: 50 });
    out.plain = `ok (${plain.text.slice(0, 20)})`;
    const events = [];
    const tool = await runToolLoop(llm, {
      system: "Use the add tool for arithmetic, then answer with the number only.",
      user: "What is 19 + 23?",
      tier: "reasoning",
      tools: [addTool],
      maxTokens: 300,
      effort: "low",
      onEvent: (e) => events.push(e),
    });
    out.tools = events.some((e) => e.t === "tool_call" && e.tool === "add") ? `ok (answer ${tool.text.slice(0, 20)})` : "no tool call made";
    out.costUsd = ((tool.usage.usd || 0) + (plain.usage.usd || 0)).toFixed(5);
  } catch (e) {
    out.error = e.message;
  }
  return out;
}

const only = (process.argv[2] || "").toLowerCase(); // e.g. `npm run check:llm -- gemini` checks one provider
const want = (p) => (!only || only === p) && isConfigured(p);
const rows = [];
if (want("litellm")) {
  rows.push(await check("litellm", { ...process.env, LLM_API_FORMAT: "anthropic" }));
  rows.push(await check("litellm", { ...process.env, LLM_API_FORMAT: "openai" }));
}
if (want("nvidia")) rows.push(await check("nvidia", process.env));
if (want("gemini")) {
  const g = await check("gemini", process.env);
  rows.push(g);
  if (g.error && /no such model|not a free-tier/.test(g.error)) console.log(`Gemini text models for this key: ${await geminiTextModels()}\nSet GEMINI_MODEL_REASONING / GEMINI_MODEL_FAST in .env.local to two of these.`);
}
if (!rows.length) {
  console.error(only ? `${only} has no key yet in .env.local.` : "No provider has a key yet. Put LITELLM_API_KEY, NVIDIA_API_KEY and/or GEMINI_API_KEY in .env.local.");
  process.exit(1);
}
console.table(rows);
const lite = rows.filter((r) => r.provider === PROVIDER_NAMES.litellm);
const best = lite.find((r) => r.tools?.startsWith("ok")) || lite.find((r) => r.plain);
if (lite.length) console.log(best ? `LiteLLM: use LLM_API_FORMAT=${best.format}` : "LiteLLM: neither format worked; check the key and base URL.");
process.exitCode = rows.some((r) => r.plain) ? 0 : 1; // exitCode, not exit(): exit() mid-cleanup crashes libuv on Windows
