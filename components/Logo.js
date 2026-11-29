import Link from "next/link";

// The mark, "the crew ring": six dots, one per agent, circling a single post. The dot colours are the agents' own colours
// (planner, researcher, strategist, writer, critic, designer), so the logo is also a legend for the whole app.
// The same drawing is in app/icon.svg, which is the browser-tab icon.
const DOTS = [
  [48, 18, "#2f6f8f"],
  [74, 33, "#6b5bb5"],
  [74, 63, "#b7791f"],
  [48, 78, "#0f766e"],
  [22, 63, "#c2503a"],
  [22, 33, "#b5467e"],
];

// animated: the ring turns slowly and the dots pop in one after the other (the home page). Elsewhere the mark stands still.
export function LogoMark({ size = 24, animated = false, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width="96" height="96" rx="22" fill="#14231f" />
      <rect x="0.5" y="0.5" width="95" height="95" rx="21.5" fill="none" stroke="rgba(255,255,255,0.14)" />
      <g className={animated ? "crew-orbit" : undefined} style={animated ? { transformOrigin: "48px 48px" } : undefined}>
        {DOTS.map(([cx, cy, color], i) => (
          <circle key={color} cx={cx} cy={cy} r="7" fill={color} className={animated ? "crew-dot" : undefined} style={animated ? { transformOrigin: `${cx}px ${cy}px`, animationDelay: `${300 + i * 140}ms` } : undefined} />
        ))}
      </g>
      <rect x="35" y="37" width="26" height="22" rx="4" fill="#f6f1e7" />
      <rect x="39" y="42" width="14" height="3" rx="1.5" fill="#14231f" />
      <rect x="39" y="48" width="18" height="3" rx="1.5" fill="#9aa59f" />
      <rect x="39" y="53" width="10" height="3" rx="1.5" fill="#9aa59f" />
    </svg>
  );
}

export default function Logo({ href = "/", className = "" }) {
  return (
    <Link href={href} className={`inline-flex min-h-8 items-center gap-2 whitespace-nowrap font-display text-lg font-medium text-fg no-underline ${className}`}>
      <LogoMark />
      Content Crew
    </Link>
  );
}
