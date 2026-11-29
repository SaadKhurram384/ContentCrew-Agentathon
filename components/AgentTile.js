import { AGENT_STYLE } from "@/components/agent-style";

// A square icon tile in the agent's colour.
export function AgentTile({ agent, size = "md" }) {
  const s = AGENT_STYLE[agent];
  if (!s) return null;
  const box = size === "lg" ? "h-10 w-10 rounded-xl" : size === "sm" ? "h-7 w-7 rounded-lg" : "h-9 w-9 rounded-xl";
  const icon = size === "lg" ? 22 : size === "sm" ? 15 : 19;
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${box} ${s.soft} ${s.text}`}>
      <s.Icon size={icon} strokeWidth={1.75} />
    </span>
  );
}
