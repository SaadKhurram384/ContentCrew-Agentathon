// Describes every agent for the Agents page. The system prompts are produced by the same code the agents run, with a sample
// business, so what the page shows can never drift from what is sent to the model.
import { AGENTS } from "./definitions.js";
import { getSample } from "../samples.js";
import { providerConfig, PROVIDER_NAMES } from "../llm.js";

export const AGENT_ORDER_FULL = ["planner", "researcher", "strategist", "writer", "critic", "designer"];

// A made-up input of the right shape for every agent. A fresh copy each time, because some agents note things on it as they run.
export function sampleInput() {
  const business = getSample("ironleaf");
  const angle = {
    angle_id: "A1",
    pillar: "Education",
    hook_type: "Question",
    topic: "How to read the roast date on a bag of coffee",
    angle_summary: "A quick guide to telling fresh beans from stale ones.",
    target_pain: "Stale supermarket beans that taste flat",
    format: "text",
  };
  return {
    business,
    plan: {
      goals: ["Help home brewers tell fresh coffee from stale", "Show what ordering by subscription is like"],
      questions: ["What do home brewers complain about most?", "Which coffee content gets shared?", "How do competitors describe freshness?"],
      favour_pillars: ["Education"],
      posts_linkedin: business.posts_per_week_linkedin,
      posts_instagram: business.posts_per_week_instagram,
    },
    brief: {
      audience: { pains: ["Stale beans", "Confusing coffee jargon"], desires: ["Great coffee at home"], objections: ["Subscriptions feel like a commitment"] },
      icp: { summary: "A home brewer aged 25 to 45 who wants better coffee without the snobbery.", roles: ["Home brewer"], triggers: ["A flat-tasting bag"] },
      competitors: [{ name: "A big subscription roaster", what_they_post: "Origin stories and discounts", gap: "Little practical help for beginners" }],
      what_gets_shared: { linkedin: ["Short, practical tips"], instagram: ["Close-up photos with one clear idea"] },
      sources: [],
    },
    pick: { platform: "linkedin", angle },
    post: {
      hook: "Do you know how old your coffee really is?",
      body: "Do you know how old your coffee really is?\n\nLook for the roast date, not the best-before date. Beans taste best in the first few weeks after roasting.",
      cta: business.cta_default,
      slides: [],
    },
    hooks: [],
  };
}

const INFO = {
  planner: {
    label: "Planner",
    role: "Decides what the crew must learn and what the week should achieve, before any writing starts.",
    receivesFrom: "You: the business and how many posts you asked for.",
    handsTo: "Researcher",
    output: "goals (1 to 4), research questions (3 to 6), pillars to favour, and how many LinkedIn and Instagram posts.",
  },
  researcher: {
    label: "Researcher",
    role: "Answers the Planner's questions about the audience, competitors and what content gets shared, using web search and page reading.",
    receivesFrom: "Planner: the goals and research questions.",
    handsTo: "Strategist",
    output: "audience pains and wants, the ideal customer, competitors and the gap they leave, what gets shared on each platform, and the sources it used.",
  },
  strategist: {
    label: "Strategist",
    role: "Turns the research into a bank of post ideas, checks them against the rules, and picks this week's ideas.",
    receivesFrom: "Researcher: the research brief.",
    handsTo: "Writer (one idea per post)",
    output: "twelve ideas, each with a pillar, hook type, topic, customer pain, platform and format. Code then drops invalid or repeated ideas and picks the week's mix.",
  },
  writer: {
    label: "Writer",
    role: "Drafts one post from one idea, checks it against the writing rules, and rewrites it when the Critic or you send it back.",
    receivesFrom: "Strategist: one idea. Brand Critic or you: feedback when a draft is sent back.",
    handsTo: "Brand Critic",
    output: "the hook, the post text, the call to action, and slide text for a carousel.",
  },
  critic: {
    label: "Brand Critic",
    role: "Judges one draft against the brand and the research, and sends weak drafts back to the Writer with a specific instruction.",
    receivesFrom: "Writer: one draft.",
    handsTo: "You (approve, edit or reject), or back to the Writer.",
    output: "a score from 1 to 10, pass or revise, the problems found, and feedback for the Writer. Rule checks run in code too, so a draft that breaks a hard rule can never pass.",
  },
  designer: {
    label: "Designer",
    role: "Chooses hashtags, writes the alt text and drafts a picture prompt for one post. Slides are drawn in your browser, and the picture is only made after you have read and approved the prompt.",
    receivesFrom: "You: a post you asked to create visuals for.",
    handsTo: "You (the visuals), or the picture service.",
    output: "a picture prompt, alt text and hashtags (3 to 5 for LinkedIn, 8 to 15 for Instagram).",
  },
};

export function describeAgents(env = process.env) {
  const provider = String(env.LLM_PROVIDER || "litellm").toLowerCase();
  let models = {};
  try {
    models = providerConfig(provider, env).models;
  } catch {
    /* an unknown provider name: the model line just says so */
  }
  const agents = AGENT_ORDER_FULL.map((name) => {
    const def = AGENTS[name];
    const input = sampleInput();
    const tools = def.tools ? def.tools(input).map((t) => ({ name: t.name, description: t.description })) : [];
    return {
      name,
      ...INFO[name],
      tier: def.tier,
      model: models[def.tier] || null,
      tools,
      limits: { maxTokens: def.maxTokens || 2000, maxToolCalls: def.maxToolCalls ?? 6, minToolCalls: def.minToolCalls || 0 },
      systemPrompt: def.system(input),
      exampleInput: def.user(input),
    };
  });
  return { provider, providerName: PROVIDER_NAMES[provider] || provider, agents };
}
