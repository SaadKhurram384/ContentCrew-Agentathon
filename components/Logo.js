import Link from "next/link";

// The mark: an ink tile with three dots, one each for the writing, checking and designing of a post.
export function LogoMark({ size = 24 }) {
  return (
    <span aria-hidden="true" className="inline-flex items-center justify-center gap-[2px] rounded-[7px] bg-ink" style={{ width: size, height: size }}>
      <span className="h-1 w-1 rounded-full bg-writer-soft" />
      <span className="h-1 w-1 rounded-full bg-strategist-soft" />
      <span className="h-1 w-1 rounded-full bg-critic-soft" />
    </span>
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
