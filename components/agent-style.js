import { Target, Search, Lightbulb, PencilLine, ClipboardCheck, Palette } from "lucide-react";

// One colour and one icon per agent, used everywhere the crew is shown (landing, pipeline, trace, inspector).
// Plain data (no JSX), so tests can read it. The icon tile that uses it is components/AgentTile.js.
// The class names are written out in full so Tailwind can see them.
export const AGENT_STYLE = {
  planner: { label: "Planner", Icon: Target, text: "text-planner", soft: "bg-planner-soft", solid: "bg-planner", halo: "ring-planner/25" },
  researcher: { label: "Researcher", Icon: Search, text: "text-researcher", soft: "bg-researcher-soft", solid: "bg-researcher", halo: "ring-researcher/25" },
  strategist: { label: "Strategist", Icon: Lightbulb, text: "text-strategist", soft: "bg-strategist-soft", solid: "bg-strategist", halo: "ring-strategist/25" },
  writer: { label: "Writer", Icon: PencilLine, text: "text-writer", soft: "bg-writer-soft", solid: "bg-writer", halo: "ring-writer/25" },
  critic: { label: "Brand Critic", Icon: ClipboardCheck, text: "text-critic", soft: "bg-critic-soft", solid: "bg-critic", halo: "ring-critic/25" },
  designer: { label: "Designer", Icon: Palette, text: "text-designer", soft: "bg-designer-soft", solid: "bg-designer", halo: "ring-designer/25" },
};

export const AGENT_ORDER = ["planner", "researcher", "strategist", "writer", "critic", "designer"];
