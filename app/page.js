import Link from "next/link";
import { IntroButton } from "@/components/IntroSlides";
import { ArrowRight, Check, Play, Users } from "lucide-react";
import Logo from "@/components/Logo";
import { AGENT_ORDER, AGENT_STYLE } from "@/components/agent-style";
import { AgentTile } from "@/components/AgentTile";

export const metadata = { title: "Content Crew: a week of on-brand posts, written by a crew" };

const JOBS = {
  planner: "Sets the goals and the questions",
  researcher: "Reads the public web",
  strategist: "Picks the ideas for the week",
  writer: "Drafts each post",
  critic: "Scores every draft",
  designer: "Makes the visuals",
};

const STEPS = [
  ["01", "Plan", "Pick the week, the number of posts and an optional focus."],
  ["02", "Watch", "See every agent work, live, with the reasons for its choices."],
  ["03", "Approve", "Edit a post, reject it with feedback, or approve it."],
  ["04", "Download", "Get one ZIP with the text, hashtags, pictures and slides."],
];

const BTN = "inline-flex min-h-11 items-center gap-2 rounded-lg px-5 text-sm font-medium no-underline";

export default function Landing() {
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Logo href="/" />
          <div className="flex items-center gap-6">
            <nav aria-label="Page" className="hidden items-center gap-6 text-sm text-muted md:flex">
              <a href="#crew" className="text-muted no-underline hover:text-fg">The crew</a>
              <a href="#how" className="text-muted no-underline hover:text-fg">How it works</a>
            </nav>
            <Link href="/app" className="inline-flex min-h-9 items-center rounded-lg bg-ink px-4 text-sm font-medium text-on-ink no-underline hover:opacity-90">Open the app</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent">
              <Users size={14} strokeWidth={1.75} aria-hidden="true" />
              Six agents, one week of posts
            </span>
            <h1 className="mt-5 font-display text-4xl font-medium leading-[1.08] sm:text-5xl">A week of on-brand posts, written by a crew.</h1>
            <p className="mt-5 max-w-[34rem] text-lg text-muted">
              Tell the crew about your business once. Each week it plans, researches, writes, checks and designs your LinkedIn and Instagram posts. You approve every one.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/app" className={`${BTN} bg-ink text-on-ink hover:opacity-90`}>
                Plan your first week <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link href="/app/business?id=ironleaf" className={`${BTN} border border-ink text-fg hover:bg-code`}>
                <Play size={15} aria-hidden="true" /> Try a sample business
              </Link>
              <Link href="/app/run?replay=ironleaf-free" className={`${BTN} text-fg underline underline-offset-4 hover:bg-code`}>
                Watch a finished week (free, instant)
              </Link>
            </div>
            <p className="mt-4 text-xs text-muted">Made-up and public data only. Nothing is posted without you.</p>
          </div>

          <div className="relative mx-auto h-[19rem] w-full max-w-md" aria-hidden="true">
            <div className="absolute left-0 top-0 w-[62%] rounded-xl border border-line bg-surface p-3">
              <div className="flex items-center gap-2 text-[11px] text-muted"><span className="rounded-full bg-designer-soft px-2 py-0.5 font-medium text-designer">Instagram</span>Carousel</div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <div className="aspect-[4/5] rounded-md bg-writer" />
                <div className="aspect-[4/5] rounded-md bg-strategist-soft" />
                <div className="aspect-[4/5] rounded-md bg-planner-soft" />
              </div>
            </div>
            <div className="absolute right-0 top-20 w-[72%] rounded-xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-planner-soft px-2 py-0.5 text-[11px] font-medium text-planner">LinkedIn</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-writer-soft px-2 py-0.5 text-[11px] font-medium text-writer"><Check size={12} />Critic 9/10</span>
              </div>
              <p className="mt-3 font-display text-base leading-snug">Why do the roastery lights stay on after dark?</p>
              <div className="mt-3 space-y-1.5"><div className="h-1.5 rounded bg-code" /><div className="h-1.5 w-11/12 rounded bg-code" /><div className="h-1.5 w-2/3 rounded bg-code" /></div>
              <div className="mt-4 flex gap-2"><span className="rounded-md bg-ink px-3 py-1 text-[11px] font-medium text-on-ink">Approve</span><span className="rounded-md border border-line px-3 py-1 text-[11px]">Edit</span></div>
            </div>
          </div>
        </section>

        <section id="crew" className="mx-auto max-w-6xl scroll-mt-4 px-4 pb-14 sm:px-6" aria-labelledby="crew-title">
          <h2 id="crew-title" className="font-display text-2xl font-medium">Meet the crew</h2>
          <p className="mt-1 text-sm text-muted">Six agents work in order. Open any of them during a run to see what it was given and what it produced.</p>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {AGENT_ORDER.map((a) => (
              <li key={a} className="rounded-xl border border-line bg-surface p-3">
                <AgentTile agent={a} />
                <p className="mt-2 font-medium">{AGENT_STYLE[a].label}</p>
                <p className="text-xs text-muted">{JOBS[a]}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="how" className="mx-auto max-w-6xl scroll-mt-4 px-4 pb-14 sm:px-6" aria-labelledby="how-title">
          <h2 id="how-title" className="font-display text-2xl font-medium">Your week in four steps</h2>
          <ol className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([n, title, text]) => (
              <li key={n}>
                <p className="font-display text-3xl font-medium text-accent">{n}</p>
                <p className="mt-1 font-medium">{title}</p>
                <p className="text-sm text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-ink px-6 py-7 text-on-ink">
            <div>
              <h2 className="font-display text-2xl font-medium text-on-ink">Ready for next week&apos;s posts?</h2>
              <p className="mt-1 text-sm opacity-75">Set up a business in a minute, or try a built-in sample.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/app" className={`${BTN} bg-bg text-fg hover:opacity-90`}>Plan your first week</Link>
              <Link href="/app/business?id=ironleaf" className={`${BTN} border border-current text-on-ink hover:opacity-80`}>Try a sample</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-muted sm:px-6">
          <span>Content Crew. Made with made-up and public data only.</span>
          <span className="flex flex-wrap gap-4">
            <IntroButton className="text-muted underline underline-offset-2 hover:text-fg" />
            <Link href="/app/agents" className="text-muted">See the agents and their prompts</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
