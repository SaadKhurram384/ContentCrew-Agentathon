// The words on the intro cards that slide up from the home page. Plain data, so a test can check that every card stays short.
// Pictures, icons and motion live in components/IntroSlides.js; this file is only the copy.
export const INTRO_KEY = "crew.intro.seen.v1";

// The six agents in their logo colours (bright enough to read on the dark stage the home page and the cards sit on).
export const STAGE_AGENT = {
  planner: "#4aa3d1",
  researcher: "#8f80dc",
  strategist: "#e6a63a",
  writer: "#25bfb1",
  critic: "#ef6f55",
  designer: "#e5679f",
};

export const INTRO_SLIDES = [
  {
    id: "problem",
    label: "The problem",
    title: "Don't disappear from the feed.",
    line: "A marketing team is expensive. Budgets are tight. Time is tighter.",
    chips: ["Tight budgets", "No spare time", "No team"],
    punch: "Content Crew is your marketing team: six AI agents, no hiring.",
  },
  {
    id: "value",
    label: "The value",
    title: "More than posts. A whole content team.",
    points: [
      ["Consistency", "A plan, every week"],
      ["Credibility", "No invented facts"],
      ["Creativity", "Fresh ideas, no repeats"],
      ["Brand", "Your voice, always"],
      ["Control", "You approve everything"],
    ],
  },
  {
    id: "how",
    label: "How it works",
    title: "Six specialists. One workflow.",
    agents: [
      ["planner", "Planner", "Plans the week"],
      ["researcher", "Researcher", "Finds the facts"],
      ["strategist", "Strategist", "Shapes the ideas"],
      ["writer", "Writer", "Drafts the posts"],
      ["critic", "Brand Critic", "Checks, sends back"],
      ["designer", "Designer", "Makes the visuals"],
    ],
    you: "You approve every post",
    note: "Research once. Reuse about 40 ideas for weeks.",
  },
  {
    id: "safe",
    label: "See it, safely",
    title: "Try it. Nothing is posted.",
    badges: [
      ["Instant demo", "Replay a finished week"],
      ["Free AI models", "No cost to explore"],
      ["Budget guard", "Protects the Claude key"],
      ["Fictional data", "Nothing goes live"],
    ],
    note: "Pictures use a free image model: the Agent-A-Thon agent has no native image generation.",
  },
  {
    id: "next",
    label: "The road ahead",
    title: "A content team that grows with your brand.",
    line: "We're building a content system that knows your business better every week.",
    items: [
      ["Brand voice intelligence", "Learns your voice from your own posts"],
      ["Weekly content calendar", "Plans and organizes your schedule"],
      ["Performance insights", "Shows what your audience responds to"],
      ["Your business, everywhere", "Secure accounts, on any device"],
    ],
    later: ["Looking further ahead", "Direct publishing: your AI team handles distribution, and you stay in control, approval first."],
    vision: ["The bigger vision: a campaign builder and executor", "From weekly posts to whole marketing campaigns. The crew plans the campaign, creates every asset, launches it, and learns from the results, with you approving each step."],
    visionSteps: ["Plan", "Create", "Launch", "Learn"],
    foot: "Built for SSI Agent-A-Thon 2026. Browser-based today, no sign-up.",
  },
  {
    id: "demo",
    label: "See it work",
    title: "Watch a full week, start to finish.",
    ctas: { app: "Open the app", demo: "Watch a full week" },
  },
];

// Every word a slide shows, in one string (used to keep the cards short).
export function slideText(slide) {
  const parts = [slide.title, slide.line, slide.punch, slide.note, slide.foot, slide.you, ...(slide.later || []), ...(slide.vision || []), ...(slide.visionSteps || [])];
  for (const key of ["chips", "points", "agents", "badges", "items"]) for (const item of slide[key] || []) parts.push(Array.isArray(item) ? item.slice(key === "agents" ? 1 : 0).join(" ") : item);
  if (slide.ctas) parts.push(...Object.values(slide.ctas));
  return parts.filter(Boolean).join(" ");
}
