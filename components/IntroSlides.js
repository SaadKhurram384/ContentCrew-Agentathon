"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarCheck, CalendarDays, Check, FlaskConical, Fingerprint, Gauge, Gift, Megaphone, Play, RotateCcw, Rocket, Send, ShieldCheck, Smartphone, Sparkles, TrendingUp, UserCheck, X } from "lucide-react";
import { AGENT_STYLE } from "@/components/agent-style";
import { LogoMark } from "@/components/Logo";
import { INTRO_KEY, INTRO_SLIDES, STAGE_AGENT } from "@/lib/intro-content";
import { playEvents, replaySummary, validReplay } from "@/lib/replay";
import { AGENT_LABELS, initialState, reduce } from "@/lib/run-state";

// The introduction: five cards that slide up from the home page when someone presses "Start creating". Mostly pictures and motion,
// with a few words each. The last card plays the recorded demo week right there. The words are in lib/intro-content.js.

// ---------- "seen" (kept in this browser, so a returning visitor goes straight to the app) ----------
const EVENT = "crew-intro";
const read = () => {
  try {
    return globalThis.localStorage?.getItem(INTRO_KEY) === "1";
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
export const useIntroSeen = () => useSyncExternalStore(subscribe, read, () => false);
export function markIntroSeen() {
  try {
    globalThis.localStorage?.setItem(INTRO_KEY, "1");
  } catch {
    /* it then simply shows again next time */
  }
  window.dispatchEvent(new Event(EVENT));
}

const DARK = "#0e1815";
const POINT_ICONS = [CalendarCheck, ShieldCheck, Sparkles, Fingerprint, UserCheck];
const POINT_COLORS = ["planner", "writer", "strategist", "designer", "researcher"];
const BADGE_ICONS = [Play, Gift, Gauge, FlaskConical];
const BADGE_COLORS = ["critic", "writer", "strategist", "researcher"];
const SLIDE_COLORS = ["critic", "strategist", "writer", "researcher", "designer", "planner"];
const ROAD_ICONS = [Megaphone, CalendarDays, TrendingUp, Smartphone];
const ROAD_COLORS = ["designer", "planner", "strategist", "writer"];
const VISION_COLORS = ["planner", "writer", "strategist", "designer"];

const Tile = ({ color, children, size = 56 }) => (
  <span className="flex shrink-0 items-center justify-center rounded-2xl" style={{ width: size, height: size, background: STAGE_AGENT[color], color: DARK }}>{children}</span>
);

// ---------- 1. the problem: a feed scrolls by, and the business is missing from it ----------
function FeedVisual({ slide }) {
  const posts = [["planner", "Fresh bread today"], ["strategist", "Weekend sale"], ["researcher", "New arrivals"], ["designer", "Behind the scenes"]];
  const post = ([c], i) => (
    <div key={i} className="mb-3 rounded-2xl bg-white/[0.07] p-3">
      <div className="flex items-center gap-2"><span className="h-7 w-7 rounded-full" style={{ background: STAGE_AGENT[c] }} /><span className="h-2.5 w-24 rounded bg-white/25" /></div>
      <div className="mt-3 h-24 rounded-xl" style={{ background: `linear-gradient(135deg, ${STAGE_AGENT[c]}, ${STAGE_AGENT[c]}44)` }} />
      <div className="mt-3 h-2 w-4/5 rounded bg-white/20" />
    </div>
  );
  return (
    <div className="grid items-center gap-8 md:grid-cols-[auto_1fr]">
      <div className="relative mx-auto h-80 w-64 overflow-hidden rounded-[2rem] border border-white/15 bg-black/30 p-3">
        <div className="crew-feed">{[...posts, ...posts].map(post)}</div>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-12" style={{ background: `linear-gradient(${DARK}, transparent)` }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12" style={{ background: `linear-gradient(transparent, ${DARK})` }} />
        <div className="crew-pulse-ring absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-2xl border-2 border-dashed p-4 text-center text-sm font-medium" style={{ borderColor: STAGE_AGENT.writer, background: `${DARK}e6`, color: STAGE_AGENT.writer }}>Where is your business?</div>
      </div>
      <div>
        <p className="text-lg text-white/80">{slide.line}</p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {slide.chips.map((c, i) => (
            <li key={c} className="rounded-full border px-3.5 py-1.5 text-sm font-medium" style={{ borderColor: STAGE_AGENT[["critic", "strategist", "planner"][i]], color: STAGE_AGENT[["critic", "strategist", "planner"][i]] }}>{c}</li>
          ))}
        </ul>
        <p className="mt-6 flex items-start gap-3 rounded-2xl p-4 text-base font-medium text-white" style={{ background: `linear-gradient(135deg, #0f766e, #2f6f8f 55%, #6b5bb5)` }}>
          <Sparkles size={20} className="mt-0.5 shrink-0" aria-hidden="true" />{slide.punch}
        </p>
      </div>
    </div>
  );
}

// ---------- 2. the value: five coloured tiles ----------
function ValueVisual({ slide }) {
  return (
    <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {slide.points.map(([title, line], i) => {
        const Icon = POINT_ICONS[i];
        const c = STAGE_AGENT[POINT_COLORS[i]];
        return (
          <li key={title} className="crew-rise rounded-2xl border p-4 text-center" style={{ animationDelay: `${i * 90}ms`, borderColor: `${c}66`, background: `${c}1f` }}>
            <Tile color={POINT_COLORS[i]} size={52}><Icon size={24} aria-hidden="true" /></Tile>
            <p className="mt-3 font-display text-lg font-medium text-white">{title}</p>
            <p className="mt-1 text-sm text-white/70">{line}</p>
          </li>
        );
      })}
    </ul>
  );
}

// ---------- 3. how it works: a post travels along the crew ----------
function HowVisual({ slide }) {
  return (
    <div className="mt-2">
      <div className="relative">
        <div className="absolute left-[8%] right-[8%] top-7 hidden h-0.5 rounded bg-white/15 md:block">
          <span className="crew-token absolute -top-[5px] h-3 w-3 rounded-full bg-white shadow-[0_0_14px_3px_rgba(255,255,255,0.8)]" />
        </div>
        <ol className="relative grid grid-cols-3 gap-y-6 md:grid-cols-6">
          {slide.agents.map(([id, name, line], i) => {
            const Icon = AGENT_STYLE[id].Icon;
            return (
              <li key={id} className="crew-rise text-center" style={{ animationDelay: `${i * 110}ms` }}>
                <span className="crew-float mx-auto flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: STAGE_AGENT[id], color: DARK, animationDelay: `${i * 300}ms` }}><Icon size={26} aria-hidden="true" /></span>
                <p className="mt-2 text-sm font-medium text-white">{name}</p>
                <p className="px-1 text-xs text-white/65">{line}</p>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="mx-auto mt-6 flex w-fit items-center gap-2 rounded-full border border-white/25 px-5 py-2 text-sm font-medium text-white"><Check size={16} className="text-[#25bfb1]" aria-hidden="true" />{slide.you}</p>
      <p className="mt-4 text-center text-sm text-white/65">{slide.note}</p>
    </div>
  );
}

// ---------- 4. see it, safely ----------
function SafeVisual({ slide }) {
  return (
    <div className="mt-2">
      <ul className="grid gap-3 sm:grid-cols-2">
        {slide.badges.map(([title, line], i) => {
          const Icon = BADGE_ICONS[i];
          const c = STAGE_AGENT[BADGE_COLORS[i]];
          return (
            <li key={title} className="crew-rise flex items-center gap-4 rounded-2xl border p-4" style={{ animationDelay: `${i * 100}ms`, borderColor: `${c}66`, background: `${c}1f` }}>
              <Tile color={BADGE_COLORS[i]}><Icon size={26} aria-hidden="true" /></Tile>
              <span><span className="block font-display text-lg font-medium text-white">{title}</span><span className="text-sm text-white/70">{line}</span></span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-white/55">{slide.note}</p>
    </div>
  );
}

// ---------- 5. the last card: the demo plays right here ----------
function MiniPlayer() {
  const [replay, setReplay] = useState(null); // null = loading, false = could not be loaded
  const [view, setView] = useState(null);
  const [round, setRound] = useState(0);
  const [ended, setEnded] = useState(false); // the whole demo, designer included, has played

  useEffect(() => {
    let cancelled = false;
    fetch("/replays/ironleaf-free.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => !cancelled && setReplay(validReplay(json) ? json : false))
      .catch(() => !cancelled && setReplay(false));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!replay) return undefined;
    const ctl = new AbortController();
    let state = reduce(initialState(), { t: "start", week: replay.week });
    // The week itself, then the Designer's recorded work on the first post, so all six agents finish.
    const design = replay.designs?.["0"];
    const base = (replay.events.at(-1)?.at || 0) + 1500;
    const tail = design
      ? [
          { at: base, ev: { t: "agent_state", agent: "designer", state: "working" } },
          ...design.events.map((e) => ({ at: base + 800 + e.at, ev: e.ev })),
          { at: base + 800 + (design.events.at(-1)?.at || 0) + 1200, ev: { t: "agent_state", agent: "designer", state: "done" } },
        ]
      : [];
    playEvents({
      events: [...replay.events, ...tail],
      dispatch: (ev) => {
        state = reduce(state, ev);
        setView(replaySummary(state, AGENT_LABELS));
      },
      speed: () => 0.5, // half speed: a calm 15 seconds, so each step can be seen
      signal: ctl.signal,
    }).then((finished) => finished && setEnded(true));
    return () => ctl.abort();
  }, [replay, round]);

  const again = () => { setView(null); setEnded(false); setRound((n) => n + 1); };
  if (replay === false) return <p className="rounded-2xl border border-white/15 p-4 text-sm text-white/70">The demo could not be loaded here. Open the full replay below.</p>;

  const v = view || replaySummary(initialState(), AGENT_LABELS);
  return (
    <section aria-label="The demo week, playing" className="rounded-2xl border border-white/15 bg-black/25 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-white">Live demo: a full week for a coffee roaster</p>
        <p className="text-xs text-white/60" aria-live="off">{ended ? "Finished" : view ? "Playing" : "Starting"} · {v.tokens.toLocaleString()} tokens · free models</p>
      </div>
      <ol className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {v.agents.map(([id, st]) => {
          const Icon = AGENT_STYLE[id].Icon;
          const c = STAGE_AGENT[id];
          const done = st === "done";
          const working = st === "working";
          return (
            <li key={id} className="rounded-xl border px-2 py-2 text-center transition-all duration-300" style={{ borderColor: done || working ? c : "rgba(255,255,255,0.12)", background: done ? `${c}33` : working ? `${c}22` : "transparent", opacity: st === "waiting" ? 0.5 : 1, boxShadow: working ? `0 0 18px -2px ${c}` : "none" }}>
              <span className={`mx-auto flex h-8 w-8 items-center justify-center rounded-lg ${working ? "crew-pulse-ring" : ""}`} style={{ background: c, color: DARK }}>{done ? <Check size={16} aria-hidden="true" /> : <Icon size={16} aria-hidden="true" />}</span>
              <span className="mt-1 block text-[11px] font-medium text-white">{AGENT_LABELS[id]}</span>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 h-[5.5rem] overflow-hidden rounded-xl bg-black/30 p-3 font-mono text-xs" role="log" aria-live="off">
        {v.lines.length ? v.lines.map((l, i) => <p key={l + i} className="truncate" style={{ color: i === v.lines.length - 1 ? "#ffffff" : "rgba(255,255,255,0.5)" }}>{l}</p>) : <p className="text-white/50">Getting the crew ready…</p>}
      </div>
      {v.posts.length ? (
        <ul className="mt-3 grid gap-2 sm:grid-cols-3">
          {v.posts.map((p, i) => (
            <li key={i} className="crew-rise rounded-xl border border-white/15 bg-white/[0.06] p-3">
              <p className="flex items-center justify-between text-[11px]"><span className="rounded-full px-2 py-0.5 font-medium" style={{ background: p.platform === "linkedin" ? `${STAGE_AGENT.planner}44` : `${STAGE_AGENT.designer}44`, color: "#ffffff" }}>{p.platform}</span>{p.score ? <span style={{ color: STAGE_AGENT.writer }}>Critic {p.score}/10</span> : null}</p>
              <p className="mt-2 line-clamp-2 text-sm font-medium text-white">{p.hook}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {ended ? (
        <button type="button" onClick={again} className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/20 px-3 text-xs text-white hover:bg-white/10"><RotateCcw size={13} aria-hidden="true" />Play again</button>
      ) : null}
    </section>
  );
}

// ---------- 5. the road ahead: four things coming next, then the longer view ----------
function RoadVisual({ slide }) {
  return (
    <div className="mt-2">
      <p className="mb-4 text-base text-white/75">{slide.line}</p>
      <ol className="relative grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {slide.items.map(([title, line], i) => {
          const Icon = ROAD_ICONS[i];
          const c = STAGE_AGENT[ROAD_COLORS[i]];
          return (
            <li key={title} className="crew-rise rounded-2xl border p-4" style={{ animationDelay: `${i * 100}ms`, borderColor: `${c}66`, background: `${c}1f` }}>
              <span className="flex items-center justify-between"><Tile color={ROAD_COLORS[i]} size={46}><Icon size={22} aria-hidden="true" /></Tile><span className="text-xs font-semibold uppercase tracking-widest" style={{ color: c }}>Next</span></span>
              <p className="mt-3 font-display text-base font-medium leading-snug text-white">{title}</p>
              <p className="mt-1 text-sm text-white/70">{line}</p>
            </li>
          );
        })}
      </ol>
      <div className="crew-rise mt-3 flex items-start gap-4 rounded-2xl border-2 border-dashed p-4" style={{ animationDelay: "450ms", borderColor: `${STAGE_AGENT.designer}99`, background: `${STAGE_AGENT.designer}14` }}>
        <Tile color="designer" size={46}><Send size={22} aria-hidden="true" /></Tile>
        <span><span className="block font-display text-base font-medium text-white">{slide.later[0]}</span><span className="text-sm text-white/70">{slide.later[1]}</span></span>
      </div>
      <div className="crew-rise mt-3 rounded-2xl p-[2px]" style={{ animationDelay: "600ms", background: "linear-gradient(135deg, #0f766e, #2f6f8f 35%, #6b5bb5 70%, #b5467e)" }}>
        <div className="rounded-[14px] p-4" style={{ background: DARK }}>
          <p className="flex items-center gap-2 font-display text-lg font-medium text-white"><Rocket size={20} style={{ color: STAGE_AGENT.strategist }} aria-hidden="true" />{slide.vision[0]}</p>
          <p className="mt-1 text-sm text-white/75">{slide.vision[1]}</p>
          <ol className="mt-3 flex flex-wrap items-center gap-2" aria-label="The campaign flow">
            {slide.visionSteps.map((step, i) => (
              <li key={step} className="flex items-center gap-2">
                <span className="rounded-full px-3.5 py-1 text-sm font-medium" style={{ background: STAGE_AGENT[VISION_COLORS[i]], color: DARK }}>{step}</span>
                {i < slide.visionSteps.length - 1 ? <ArrowRight size={14} className="text-white/45" aria-hidden="true" /> : null}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="mt-4 text-xs text-white/50">{slide.foot}</p>
    </div>
  );
}

// ---------- 6. the last card: the demo plays on its own ----------
function DemoVisual() {
  return (
    <div className="mt-2">
      <MiniPlayer />
    </div>
  );
}

const VISUALS = { problem: FeedVisual, value: ValueVisual, how: HowVisual, safe: SafeVisual, next: RoadVisual, demo: DemoVisual };
const LAST = INTRO_SLIDES.length - 1;
const BTN = "inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm no-underline";

// The cards. Slides up over the home page; onClose puts the home page back.
export default function IntroSlides({ onClose }) {
  const router = useRouter();
  const [i, setI] = useState(0);
  const nextRef = useRef(null);
  const slide = INTRO_SLIDES[i];
  const Visual = VISUALS[slide.id];
  const go = (n) => setI(Math.max(0, Math.min(LAST, n)));
  const leave = () => markIntroSeen();
  const skip = () => { markIntroSeen(); router.push("/app"); };

  useEffect(() => {
    nextRef.current?.focus();
    const keys = (e) => {
      if (e.key === "Escape") { markIntroSeen(); onClose?.(); }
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
  }, [onClose]);

  const accent = STAGE_AGENT[SLIDE_COLORS[i]];
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="intro-title" className="crew-slide-up fixed inset-0 z-50 flex flex-col text-[#e8ece4]" style={{ background: `radial-gradient(48rem 30rem at 100% 0%, ${accent}2e, transparent 60%), radial-gradient(40rem 28rem at 0% 100%, rgba(15,118,110,0.22), transparent 60%), ${DARK}` }}>
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <span className="flex items-center gap-2 text-sm font-medium text-white"><LogoMark size={28} />Content Crew<span className="ml-2 text-xs font-normal text-white/50">{i + 1} of {INTRO_SLIDES.length}</span></span>
        <button type="button" onClick={skip} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-white/70 hover:bg-white/10 hover:text-white"><X size={15} aria-hidden="true" />Skip to the app</button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div key={slide.id} className="crew-card-in mx-auto w-full max-w-5xl px-4 pb-6 pt-2 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: accent }}>{String(i + 1).padStart(2, "0")} · {slide.label}</p>
          <h1 id="intro-title" className="mt-2 mb-5 font-display text-3xl font-semibold leading-tight text-white sm:text-5xl">{slide.title}</h1>
          <Visual slide={slide} />
        </div>
      </div>

      <div className="border-t border-white/10 bg-black/20">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-1.5" role="group" aria-label="Choose a card">
            {INTRO_SLIDES.map((s, n) => (
              <button key={s.id} type="button" onClick={() => go(n)} aria-label={`Go to card ${n + 1}: ${s.label}`} aria-current={n === i ? "step" : undefined} className="flex h-6 w-6 items-center justify-center">
                <span className="block h-2 rounded-full transition-all" style={{ width: n === i ? 24 : 8, background: n === i ? STAGE_AGENT[SLIDE_COLORS[n]] : "rgba(255,255,255,0.25)" }} />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {i > 0 ? <button type="button" onClick={() => go(i - 1)} className={`${BTN} border border-white/20 text-white hover:bg-white/10`}><ArrowLeft size={15} aria-hidden="true" />Back</button> : null}
            {i < LAST ? (
              <button type="button" ref={nextRef} onClick={() => go(i + 1)} className={`${BTN} bg-ink font-medium text-white`}>Next<ArrowRight size={15} aria-hidden="true" /></button>
            ) : (
              <>
                <Link href="/app/run?replay=ironleaf-free" onClick={leave} className={`${BTN} border border-white/30 text-white hover:bg-white/10`}><Play size={15} aria-hidden="true" />{slide.ctas.demo}</Link>
                <Link href="/app" onClick={leave} ref={nextRef} className={`${BTN} bg-ink font-medium text-white`}>{slide.ctas.app}<ArrowRight size={15} aria-hidden="true" /></Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
