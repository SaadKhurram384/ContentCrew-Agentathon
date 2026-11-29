"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Play } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import IntroSlides, { markIntroSeen, useIntroSeen } from "@/components/IntroSlides";
import { AGENT_STYLE } from "@/components/agent-style";
import { AGENT_LABELS } from "@/lib/run-state";
import { STAGE_AGENT } from "@/lib/intro-content";

const AGENTS = ["planner", "researcher", "strategist", "writer", "critic", "designer"];
const GLOWS = [
  { c: "#6b5bb5", cls: "-right-40 -top-40 h-[34rem] w-[34rem]", delay: "0s" },
  { c: "#0f766e", cls: "-bottom-48 -left-40 h-[36rem] w-[36rem]", delay: "-5s" },
  { c: "#b5467e", cls: "left-1/3 -top-56 h-[28rem] w-[28rem]", delay: "-9s" },
  { c: "#b7791f", cls: "-bottom-40 right-10 h-[24rem] w-[24rem]", delay: "-3s" },
];

// The first screen: the logo assembles, the name rises, six agents float. "Start creating" slides the intro cards up the first
// time; after that it goes straight to the app, with the intro one click away.
export default function HomeHero() {
  const router = useRouter();
  const seen = useIntroSeen();
  const [open, setOpen] = useState(false);
  const start = () => (seen ? router.push("/app") : setOpen(true));

  return (
    <>
      <main className="relative flex min-h-screen flex-col overflow-hidden text-[#e8ece4]" style={{ background: "#0e1815" }}>
        {GLOWS.map((g) => (
          <span key={g.c} aria-hidden="true" className={`crew-drift pointer-events-none absolute rounded-full blur-3xl ${g.cls}`} style={{ background: g.c, opacity: 0.32, animationDelay: g.delay }} />
        ))}
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)", backgroundSize: "30px 30px", maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)", WebkitMaskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)" }} />

        <header className="relative z-10 flex items-center justify-between px-5 py-4 sm:px-8">
          <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/70">SSI Agent-A-Thon 2026</span>
          <Link href="/app" onClick={markIntroSeen} className="text-sm text-white/70 no-underline hover:text-white">Skip to the app</Link>
        </header>

        <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 pb-10 text-center">
          <div className="crew-rise" style={{ animationDelay: "0s" }}>
            <LogoMark size={148} animated className="drop-shadow-[0_18px_50px_rgba(107,91,181,0.55)]" />
          </div>
          <h1 className="crew-rise mt-8 font-display text-5xl font-semibold tracking-tight text-white sm:text-7xl" style={{ animationDelay: "0.35s" }}>
            Content <span style={{ backgroundImage: "linear-gradient(90deg, #25bfb1, #4aa3d1 40%, #8f80dc 70%, #e5679f)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>Crew</span>
          </h1>
          <p className="crew-rise mt-4 max-w-xl text-lg text-white/80 sm:text-xl" style={{ animationDelay: "0.5s" }}>A week of on-brand posts, written by a crew of six AI agents. You approve every post.</p>

          <div className="crew-rise mt-9 flex flex-wrap items-center justify-center gap-3" style={{ animationDelay: "0.65s" }}>
            <button type="button" onClick={start} className="group inline-flex min-h-14 items-center gap-2 rounded-2xl bg-ink px-9 text-lg font-medium text-white shadow-[0_14px_40px_-10px_rgba(47,111,143,0.9)]">
              Start creating
              <ArrowRight size={20} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </button>
            {seen ? (
              <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-14 items-center gap-2 rounded-2xl border border-white/25 px-6 text-base text-white hover:bg-white/10"><Play size={16} aria-hidden="true" />Watch the intro</button>
            ) : null}
          </div>

          <ul className="crew-rise mt-14 flex flex-wrap items-center justify-center gap-3 sm:gap-4" style={{ animationDelay: "0.85s" }} aria-label="The six agents">
            {AGENTS.map((id, i) => {
              const Icon = AGENT_STYLE[id].Icon;
              return (
                <li key={id} className="crew-float flex flex-col items-center gap-1.5" style={{ animationDelay: `${i * 0.45}s` }}>
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl shadow-lg" style={{ background: STAGE_AGENT[id], color: "#0e1815", boxShadow: `0 10px 26px -8px ${STAGE_AGENT[id]}` }}><Icon size={22} aria-hidden="true" /></span>
                  <span className="text-xs text-white/70">{AGENT_LABELS[id]}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <footer className="relative z-10 px-5 pb-4 text-center text-xs text-white/45">Made-up and public data only. Nothing is posted without you. <Link href="/app/agents" className="text-white/60 underline underline-offset-2">See the agents and their prompts</Link></footer>
      </main>
      {open ? <IntroSlides onClose={() => setOpen(false)} /> : null}
    </>
  );
}
