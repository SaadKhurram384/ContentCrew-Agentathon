// State of one crew run, built from the event stream. Pure, so it is easy to test.
export const AGENT_LABELS = { planner: "Planner", researcher: "Researcher", strategist: "Strategist", writer: "Writer", critic: "Brand Critic", designer: "Designer" };
export const AGENT_JOBS = {
  planner: "Sets the goals and research questions",
  researcher: "Searches and reads public sources",
  strategist: "Builds and picks the post ideas",
  writer: "Drafts and rewrites each post",
  critic: "Scores each draft, sends weak ones back",
  designer: "Makes hashtags, pictures and carousels",
};
const MAX_EVENTS = 500;

export const initialState = () => ({
  week: null, // { weekStart, focus }: the week this run is for
  source: null, // { kind: "bank", researchedAt, unused, total } when the week took its ideas from the idea bank
  built: null, // { total, added } when an idea bank was built (the build page)
  status: "idle", // idle | running | done | failed | stopped
  agents: { planner: "waiting", researcher: "waiting", strategist: "waiting", writer: "waiting", critic: "waiting", designer: "waiting" },
  events: [],
  calls: [], // one record per finished agent call: its input, output and how it ran (for the inspector)
  plan: null,
  brief: null,
  ideas: null,
  posts: [],
  failed: [],
  making: {}, // post index -> true while its visuals (hashtags, picture) are being made
  picturing: {}, // post index -> true while its picture is being generated
  busy: {}, // post index -> true while a person's edit or rejection is being processed
  usd: 0,
  tokens: 0,
  provider: null,
  error: null,
});

const OUTPUT_KEY = { planner: "plan", researcher: "brief", strategist: "ideas" };

// What an agent was given, kept small: the business is named (it has its own page) and the research brief, which several
// agents receive, is not repeated for every call (it is shown once, under "The research brief").
export function slimInput(input) {
  if (!input || typeof input !== "object") return {};
  const { business, brief, _seen, ...rest } = input;
  return { ...(business ? { business: { id: business.id, name: business.name } } : {}), ...(brief ? { brief: "(the research brief)" } : {}), ...rest };
}

// The record the inspector shows for one finished agent call. The plan, brief and idea bank are already kept in the run
// state, so the call points at them instead of storing a second copy.
export function callRecord(ev, id) {
  const key = OUTPUT_KEY[ev.agent];
  return {
    id,
    agent: ev.agent,
    task: ev.task || null,
    input: slimInput(ev.input),
    ...(key ? { outputRef: key } : { output: ev.output }),
    usage: ev.usage || null,
    provider: ev.provider || null,
    model: ev.model || null,
    ms: ev.ms ?? null,
    toolCalls: ev.toolCalls ?? null,
    nudged: Boolean(ev.nudged),
    repaired: Boolean(ev.repaired),
    fellBackFrom: ev.fellBackFrom || null,
    at: ev.ts || null,
  };
}

export function reduce(state, ev) {
  if (ev.t === "reset") return initialState();
  if (ev.t === "start") return { ...initialState(), status: "running", week: ev.week || null };
  // A saved run opened from history. A run that was still going when it was saved cannot be resumed, so it shows as stopped.
  if (ev.t === "load") return { ...initialState(), ...ev.state, status: ev.state.status === "running" ? "stopped" : ev.state.status, busy: {}, making: {}, picturing: {} };
  const s = { ...state };
  const push = (row) => {
    // `id` is the row key. A tool call's own id (shared with its result) is kept as callId.
    const { id: callId, ...rest } = row;
    s.events = [...state.events, { ...rest, callId, id: state.events.length ? state.events[state.events.length - 1].id + 1 : 1 }].slice(-MAX_EVENTS);
  };
  switch (ev.t) {
    case "agent_state":
      s.agents = { ...state.agents, [ev.agent]: ev.state };
      return s;
    case "step":
    case "tool_call":
    case "tool_result":
    case "handoff":
    case "fallback":
    case "wait":
    case "sent_back":
      push(ev);
      return s;
    case "usage":
      return state;
    case "done": {
      s.usd = state.usd + (ev.usage?.usd || 0);
      s.tokens = state.tokens + (ev.usage?.inputTokens || 0) + (ev.usage?.outputTokens || 0);
      s.provider = ev.provider || state.provider;
      const key = OUTPUT_KEY[ev.agent];
      if (key) s[key] = ev.output;
      s.calls = [...state.calls, callRecord(ev, state.calls.length + 1)];
      push({ t: "done", agent: ev.agent, task: ev.task, tokens: (ev.usage?.inputTokens || 0) + (ev.usage?.outputTokens || 0), model: ev.model });
      return s;
    }
    case "post": {
      const posts = state.posts.slice();
      posts[ev.index] = ev.post;
      s.posts = posts;
      return s;
    }
    case "post_update": {
      const posts = state.posts.slice();
      posts[ev.index] = ev.post;
      s.posts = posts;
      return s;
    }
    case "visuals_patch": {
      // Merged into the current state, so two quick changes (the picture, then the prompt text) can never overwrite each other.
      const cur = state.posts[ev.index];
      if (!cur?.visuals) return state;
      const posts = state.posts.slice();
      posts[ev.index] = { ...cur, visuals: { ...cur.visuals, ...ev.patch } };
      s.posts = posts;
      return s;
    }
    case "picture_busy":
      s.picturing = { ...state.picturing, [ev.index]: Boolean(ev.busy) };
      return s;
    case "visuals_busy":
      s.making = { ...state.making, [ev.index]: Boolean(ev.busy) };
      return s;
    case "post_busy":
      s.busy = { ...state.busy, [ev.index]: ev.busy ? ev.label || true : false };
      return s;
    case "post_failed":
      s.failed = [...state.failed, { index: ev.index, topic: ev.topic, message: ev.message }];
      push({ t: "error", agent: "writer", task: ev.index + 1, text: `Could not write "${ev.topic}": ${ev.message}` });
      return s;
    // A week that starts from the idea bank: the research and the idea bank are the bank's, so those three agents did not run.
    case "bank_loaded":
      s.plan = ev.plan;
      s.brief = ev.brief;
      s.source = { kind: "bank", researchedAt: ev.researchedAt, unused: ev.unused, total: ev.total };
      s.agents = { ...state.agents, planner: "done", researcher: "done" };
      push({ t: "step", text: `Using your idea bank: ${ev.unused} unused of ${ev.total} ideas${ev.researchedAt ? `, researched on ${new Date(ev.researchedAt).toLocaleDateString()}` : ""}.` });
      return s;
    case "bank_topup":
      push({ t: "step", agent: "strategist", text: `Added ${ev.angles.length} new idea${ev.angles.length === 1 ? "" : "s"} to the idea bank.` });
      return s;
    case "ideas_ready":
      s.ideas = ev.ideas;
      s.agents = { ...s.agents, strategist: "done" };
      return s;
    case "bank_done":
      s.built = { total: ev.total, added: ev.added };
      s.status = "done";
      return s;
    case "run_done":
      s.status = "done";
      return s;
    case "run_stopped":
      s.status = "stopped";
      return s;
    case "run_failed": {
      s.status = "failed";
      s.error = ev.message;
      if (ev.agent && s.agents[ev.agent]) s.agents = { ...state.agents, [ev.agent]: "failed" };
      push({ t: "error", agent: ev.agent, text: ev.message });
      return s;
    }
    default:
      return state;
  }
}
