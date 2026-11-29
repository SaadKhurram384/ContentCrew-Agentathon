"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarCheck, Fingerprint, FlaskConical, Gauge, Gift, Image as ImageIcon, Play, ShieldCheck, Sparkles, UserCheck, X } from "lucide-react";
import { AGENT_ORDER, AGENT_STYLE } from "@/components/agent-style";

// The first-visit introduction: five short screens that say why the product exists, what it does and how it works.
// It opens once per browser on the landing page (/) or the app home (/app), is remembered, and can be reopened from the landing footer.
const KEY = "crew.intro.seen.v1";
const EVENT = "crew-intro";
let forced = false; // opened again on purpose, from the footer

const read = () => {
  try {
    return globalThis.localStorage?.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const subscribe = (cb) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};
const notify = () => window.dispatchEvent(new Event(EVENT));

function finish() {
  try {
    globalThis.localStorage?.setItem(KEY, "1");
  } catch {
    /* it then simply shows again next time */
  }
  forced = false;
  notify();
}

export function IntroButton({ className = "" }) {
  return (
    <button type="button" onClick={() => { forced = true; notify(); }} className={className}>
      Watch the intro
    </button>
  );
}

const AGENT_LINES = {
  planner: "Builds your weekly content strategy and publishing plan.",
  researcher: "Finds relevant insights, trends and supporting facts.",
  strategist: "Transforms research into engaging content angles.",
  writer: "Creates platform-ready LinkedIn and Instagram posts.",
  critic: "Reviews quality, accuracy, brand voice and guidelines. Sends weak drafts back for improvement.",
  designer: "Creates visuals to bring your content to life.",
};

function Points({ items }) {
  return (
    <ul className="mt-5 grid gap-3 sm:grid-cols-2">
      {items.map(({ Icon, title, text }) => (
        <li key={title} className="flex gap-3 rounded-xl border border-line bg-surface p-3.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent"><Icon size={17} aria-hidden="true" /></span>
          <span className="text-sm"><span className="block font-medium">{title}</span><span className="text-muted">{text}</span></span>
        </li>
      ))}
    </ul>
  );
}

const VALUE = [
  { Icon: CalendarCheck, title: "Consistency", text: "A structured weekly content plan, not just one-off posts." },
  { Icon: ShieldCheck, title: "Credibility", text: "Researched content without invented facts or unsupported claims." },
  { Icon: Sparkles, title: "Creativity", text: "Fresh ideas and varied content without repeating last week's posts." },
  { Icon: Fingerprint, title: "Brand alignment", text: "Content that reflects your business's unique voice and identity." },
  { Icon: UserCheck, title: "Control", text: "Nothing gets published without your approval." },
];

const SAFE = [
  { Icon: Play, title: "Instant demo", text: "Replay a finished content week without signing up." },
  { Icon: Gift, title: "Free AI models", text: "The demo uses free-tier models to keep experimentation accessible." },
  { Icon: ImageIcon, title: "Image generation", text: "Visuals use a free image-generation model. The Agent-A-Thon-provided agent has no native image generation, so we integrated an alternative." },
  { Icon: Gauge, title: "Budget protection", text: "A usage guard helps protect your connected Claude API budget." },
  { Icon: FlaskConical, title: "Safe sandbox", text: "All demo businesses are fictional. Nothing is published automatically." },
];

const NEXT = [
  ["Brand voice intelligence", "Learn your brand's voice from your existing posts and content."],
  ["Weekly content calendar", "Plan and organize your publishing schedule automatically."],
  ["Performance insights", "Learn from engagement and discover what resonates with your audience."],
  ["Your business, everywhere", "Secure accounts and cross-device access so your data follows you."],
];

// Each screen: a small label, a headline, and its body.
const SLIDES = [
  {
    label: "The problem",
    title: "The world never stops scrolling. Your business shouldn't stop showing up.",
    body: (
      <div className="mt-5 space-y-3 text-base text-muted">
        <p>In today&apos;s crowded digital world, businesses that don&apos;t consistently show up risk being forgotten.</p>
        <p>But for small businesses, keeping up with content marketing isn&apos;t easy. Hiring a dedicated marketing team is expensive, budgets are tight, and finding time to create content every week is a challenge.</p>
        <p className="rounded-xl border border-accent bg-accent-soft p-4 text-fg"><span className="font-medium">That&apos;s where Content Crew comes in.</span> Six specialized AI agents work together as your marketing team, planning, researching, writing, reviewing and designing content without the cost of hiring a full team.</p>
      </div>
    ),
  },
  {
    label: "The value",
    title: "More than AI-generated posts. A complete content team.",
    body: (
      <>
        <p className="mt-4 text-base text-muted">Creating one post is easy. Building a consistent brand presence takes a system. Content Crew brings together six specialized AI agents to deliver:</p>
        <Points items={VALUE} />
      </>
    ),
  },
  {
    label: "How it works",
    title: "Six AI specialists. One seamless workflow.",
    body: (
      <>
        <p className="mt-4 text-base text-muted">Every agent has a role. Together, they turn ideas into publication-ready content.</p>
        <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {AGENT_ORDER.map((id, i) => {
            const s = AGENT_STYLE[id];
            return (
              <li key={id} className="flex gap-3 rounded-xl border border-line bg-surface p-3.5">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${s.soft} ${s.text}`}><s.Icon size={18} aria-hidden="true" /></span>
                <span className="text-sm"><span className="block font-medium"><span className="text-muted">0{i + 1}</span> {s.label}</span><span className="text-muted">{AGENT_LINES[id]}</span></span>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 flex gap-3 rounded-xl bg-ink p-3.5 text-sm text-on-ink"><UserCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><span><span className="block font-medium">You: the final approval</span>Every post goes through your review before it&apos;s ready to publish.</span></p>
        <p className="mt-3 text-sm text-muted"><span className="font-medium text-fg">A smarter way to work:</span> research also builds a reusable bank of about 40 content ideas, making future content cycles faster and more cost-efficient.</p>
      </>
    ),
  },
  {
    label: "See it, safely",
    title: "Explore the crew. See what it can do.",
    body: (
      <>
        <p className="mt-4 text-base text-muted">Experience a complete sample week and watch six AI agents collaborate to turn ideas into ready-to-publish content.</p>
        <Points items={SAFE} />
        <p className="mt-3 text-xs text-muted">Image quality reflects the limitations of the current free-model integration, rather than the intended production experience.</p>
      </>
    ),
  },
  {
    label: "The road ahead",
    title: "A smarter content team that grows with your brand.",
    body: (
      <>
        <p className="mt-4 text-base text-muted">We&apos;re building towards a content system that understands your business better with every week. Coming next:</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {NEXT.map(([t, d]) => (
            <li key={t} className="rounded-xl border border-line bg-surface p-3.5 text-sm"><span className="block font-medium">{t}</span><span className="text-muted">{d}</span></li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted"><span className="font-medium text-fg">Looking further ahead:</span> direct publishing integrations that let your AI team handle distribution, while keeping you in control and approval-first.</p>
        <p className="mt-3 text-xs text-muted">Built for SSI Agent-A-Thon 2026. Content Crew is currently browser-based, using local browser storage. No sign-up required to explore the demo.</p>
      </>
    ),
  },
];

const LAST = SLIDES.length - 1;
const BTN = "inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm no-underline";

function Deck() {
  const [i, setI] = useState(0);
  const nextRef = useRef(null);
  const slide = SLIDES[i];
  const go = (n) => setI(Math.max(0, Math.min(LAST, n)));

  useEffect(() => {
    nextRef.current?.focus();
    const keys = (e) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setI((n) => Math.min(LAST, n + 1));
      if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("keydown", keys);
      document.body.style.overflow = overflow;
    };
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="intro-title" className="fixed inset-0 z-50 flex flex-col bg-bg text-fg">
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <span className="text-xs font-medium text-muted">Content Crew · {i + 1} of {SLIDES.length}</span>
        <button type="button" onClick={finish} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-muted hover:bg-code hover:text-fg"><X size={15} aria-hidden="true" />Skip intro</button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-4 pb-6 pt-2 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">{String(i + 1).padStart(2, "0")} · {slide.label}</p>
          <h1 id="intro-title" className="mt-2 font-display text-3xl font-semibold leading-tight sm:text-4xl">{slide.title}</h1>
          {slide.body}
        </div>
      </div>

      <div className="border-t border-line bg-surface-2">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-1.5" role="group" aria-label="Choose a screen">
            {SLIDES.map((s, n) => (
              <button key={s.label} type="button" onClick={() => go(n)} aria-label={`Go to screen ${n + 1}: ${s.label}`} aria-current={n === i ? "step" : undefined} className="flex h-6 w-6 items-center justify-center">
                <span className={`block h-2 rounded-full transition-all ${n === i ? "w-6 bg-accent" : "w-2 bg-line"}`} />
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {i > 0 ? <button type="button" onClick={() => go(i - 1)} className={`${BTN} border border-line bg-surface hover:bg-code`}><ArrowLeft size={15} aria-hidden="true" />Back</button> : null}
            {i === LAST ? (
              <>
                <Link href="/app/run?replay=ironleaf-free" onClick={finish} className={`${BTN} border border-line bg-surface hover:bg-code`}><Play size={15} aria-hidden="true" />Watch a finished week</Link>
                <Link href="/app" onClick={finish} ref={nextRef} className={`${BTN} bg-ink font-medium text-on-ink hover:opacity-90`}>Open the app<ArrowRight size={15} aria-hidden="true" /></Link>
              </>
            ) : (
              <button type="button" ref={nextRef} onClick={() => go(i + 1)} className={`${BTN} bg-ink font-medium text-on-ink hover:opacity-90`}>Next<ArrowRight size={15} aria-hidden="true" /></button>
            )}
          </div>
        </div>
        <p className="pb-2 text-center text-[11px] text-muted">Your AI marketing team. Your brand. Your control.</p>
      </div>
    </div>
  );
}

// Mounted once in the root layout. The server render and the first browser render show nothing; the intro appears after load.
export default function IntroSlides() {
  const path = usePathname();
  const open = useSyncExternalStore(subscribe, () => forced || !read(), () => false);
  const onEntryPage = path === "/" || path === "/app";
  return open && (forced || onEntryPage) ? <Deck /> : null;
}
