// Shared runner: one agent = system prompt + input -> tool-calling loop -> JSON checked against a schema.
// Invalid JSON or a schema miss gets exactly one repair attempt. Every step is reported through onEvent.
import { runWithFallback, LlmError } from "../llm.js";
import { schemaErrors } from "../schemas.js";

export function extractJson(text) {
  let s = String(text || "").trim();
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in the reply");
  return JSON.parse(s.slice(start, end + 1));
}

function addUsage(a, b) {
  return { inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens, usd: a.usd + b.usd };
}

// def: { name, tier, maxTokens, effort, maxToolCalls, schema, step(input), system(input), user(input), tools(input), finalize(parsed, input) }
export async function runAgent(def, input, { llm, onEvent = () => {} }) {
  const emit = (ev) => onEvent({ ...ev, agent: def.name });
  emit({ t: "step", text: def.step(input) });
  const base = {
    system: def.system(input),
    tier: def.tier,
    tools: def.tools ? def.tools(input) : [],
    maxTokens: def.maxTokens || 2000,
    effort: def.effort || "low",
    maxToolCalls: def.maxToolCalls ?? 6,
    onEvent: emit,
  };

  let total = { inputTokens: 0, outputTokens: 0, usd: 0 };
  let provider, model, fellBackFrom;
  let toolCalls = 0; // tool calls made across every attempt
  let nudged = false; // sent back once for answering without using its tools
  let repaired = false; // sent back once for an answer that could not be used
  const ask = async (user, tools, extra = {}) => {
    const r = await runWithFallback(llm, { ...base, user, tools, ...extra });
    total = addUsage(total, r.usage);
    provider = r.provider;
    model = r.model;
    toolCalls += r.toolCalls || 0;
    if (r.fellBackFrom) fellBackFrom = r.fellBackFrom;
    return r;
  };
  const parse = (text, stopReason) => {
    // An empty reply is reported as what it is (often a busy or cut-off model), not as bad JSON.
    if (!String(text || "").trim()) return { errors: [`The model returned an empty reply (it stopped because: ${stopReason || "no reason given"}).`] };
    let raw;
    try {
      raw = extractJson(text);
    } catch (e) {
      return { errors: [`The reply was not valid JSON (${e.message}).`] };
    }
    const checked = def.schema.safeParse(raw);
    return checked.success ? { value: checked.data } : { errors: schemaErrors(checked.error) };
  };

  const userText = def.user(input);
  let r = await ask(userText, base.tools);
  // Some models answer without using their tools. An agent that must use them is sent back once.
  if (def.minToolCalls && r.toolCalls < def.minToolCalls) {
    nudged = true;
    emit({ t: "step", text: def.nudgeStep || "It answered without looking anything up; asking it to search first." });
    r = await ask(`${userText}

IMPORTANT: you answered without using your tools. ${def.nudgeText || `Call web_search at least ${def.minToolCalls} times first, then give your answer.`}`, base.tools);
  }
  let parsed = parse(r.text, r.stopReason);
  if (parsed.errors) {
    repaired = true;
    emit({ t: "step", text: "The answer needs fixing; asking once more." });
    // A reply that was cut off by the token limit gets more room the second time.
    const cutOff = /max_tokens|length/i.test(String(r.stopReason || ""));
    r = await ask(
      `${userText}\n\nYour previous reply could not be used:\n- ${parsed.errors.join("\n- ")}\n\nPrevious reply:\n${String(r.text).slice(0, 3000)}\n\nReply again with ONLY the corrected JSON object.`,
      [],
      cutOff ? { maxTokens: Math.min(base.maxTokens * 2, 4000) } : {},
    );
    parsed = parse(r.text, r.stopReason);
    if (parsed.errors) {
      // What the model actually said helps tell a refusal from a cut-off answer.
      const began = String(r.text || "").replace(/\s+/g, " ").trim().slice(0, 90);
      throw new LlmError(`${def.name} could not produce a usable answer: ${parsed.errors[0]}${began ? ` The reply began: "${began}"` : ""}`, { provider });
    }
  }
  const output = def.finalize ? def.finalize(parsed.value, input) : parsed.value;
  return { output, usage: total, provider, model, toolCalls, nudged, repaired, fellBackFrom };
}
