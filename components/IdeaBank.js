"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { useBank } from "@/lib/hooks";
import { BANK_TARGET, BANK_BATCH, addIdeas, bankStats, removeIdea, researchAgeDays, saveBank, setStatus } from "@/lib/idea-bank";

const BTN = "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm no-underline";
const PRIMARY = `${BTN} bg-ink font-medium text-on-ink hover:opacity-90`;
const SECONDARY = `${BTN} border border-line bg-surface text-fg hover:bg-code`;
const SMALL = "inline-flex min-h-8 items-center rounded-md border border-line bg-surface px-2.5 text-xs hover:bg-code";

const FILTERS = [["unused", "Unused"], ["used", "Used"], ["skipped", "Skipped"], ["all", "All"]];
const STATUS_CLS = { unused: "bg-accent-soft text-accent", used: "bg-code text-muted", skipped: "bg-warn-soft text-warn" };
const PILLARS = ["Education", "Proof", "Opinion", "Behind-the-Scenes", "Story", "Offer"];
const PLATFORMS = [["linkedin", "LinkedIn"], ["instagram", "Instagram"], ["both", "Both"]];
const FORMATS = [["text", "Text (LinkedIn)"], ["text_image", "Text and picture"], ["carousel", "Carousel"]];

// Adding an idea by hand. The crew writes from the topic, so the summary and pain are optional.
function AddIdea({ bank, onDone }) {
  const [topic, setTopic] = useState("");
  const [summary, setSummary] = useState("");
  const [pillar, setPillar] = useState("Education");
  const [platform, setPlatform] = useState("linkedin");
  const [format, setFormat] = useState("text");
  const [error, setError] = useState("");
  const f = platform === "linkedin" ? format : format === "text" ? "text_image" : format; // "text" is LinkedIn-only

  const submit = (e) => {
    e.preventDefault();
    if (topic.trim().length < 8) return setError("Describe the idea in at least 8 characters.");
    const out = addIdeas(bank, [{ topic, angle_summary: summary, target_pain: "", pillar, hook_type: "How-to", platform_fit: platform, format: f }], { source: "own" });
    if (!out.added.length) return setError("That topic is already in the bank, or the bank is full.");
    saveBank(out.bank);
    setTopic("");
    setSummary("");
    setError("");
    onDone?.();
  };
  const FIELD = "mt-1 w-full rounded-lg border border-line bg-surface p-2 text-sm";
  return (
    <form onSubmit={submit} className="mt-3 grid gap-3 rounded-xl border border-line bg-surface-2 p-4 sm:grid-cols-2" noValidate>
      <label className="text-sm sm:col-span-2">Topic
        <input value={topic} onChange={(e) => { setTopic(e.target.value); setError(""); }} placeholder="For example: why our sourdough keeps for three days" className={FIELD} />
      </label>
      <label className="text-sm sm:col-span-2">What the post should say <span className="text-muted">(optional)</span>
        <input value={summary} onChange={(e) => setSummary(e.target.value)} className={FIELD} />
      </label>
      <label className="text-sm">Pillar
        <select value={pillar} onChange={(e) => setPillar(e.target.value)} className={FIELD}>{PILLARS.map((p) => <option key={p}>{p}</option>)}</select>
      </label>
      <label className="text-sm">Platform
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} className={FIELD}>{PLATFORMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <label className="text-sm">Format
        <select value={f} onChange={(e) => setFormat(e.target.value)} className={FIELD}>{FORMATS.filter(([v]) => platform === "linkedin" || v !== "text").map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <div className="flex items-end gap-2 sm:col-span-2">
        <button type="submit" className={PRIMARY}>Add to the bank</button>
        {error ? <p role="alert" className="text-sm text-bad">{error}</p> : null}
      </div>
    </form>
  );
}

function Row({ idea, onStatus, onRemove }) {
  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 font-medium leading-snug">{idea.topic}</p>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${STATUS_CLS[idea.status] || STATUS_CLS.unused}`}>{idea.status}</span>
      </div>
      {idea.angle_summary ? <p className="mt-1 text-sm text-muted">{idea.angle_summary}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="rounded-full bg-code px-2 py-0.5">{idea.pillar}</span>
        <span className="rounded-full bg-code px-2 py-0.5">{idea.hook_type}</span>
        <span className="rounded-full bg-code px-2 py-0.5">{idea.platform_fit === "both" ? "LinkedIn + Instagram" : idea.platform_fit}</span>
        <span className="rounded-full bg-code px-2 py-0.5">{idea.format.replace("_", " + ")}</span>
        {idea.source === "focus" ? <span className="rounded-full bg-strategist-soft px-2 py-0.5 text-strategist">made for a focus</span> : null}
        {idea.source === "own" ? <span className="rounded-full bg-designer-soft px-2 py-0.5 text-designer">your idea</span> : null}
        <span className="ml-auto flex gap-1.5">
          {idea.status === "unused" ? <button type="button" onClick={() => onStatus("skipped")} className={SMALL}>Skip</button> : <button type="button" onClick={() => onStatus("unused")} className={SMALL}>{idea.status === "used" ? "Mark unused" : "Restore"}</button>}
          <button type="button" onClick={onRemove} className={SMALL} aria-label={`Delete the idea ${idea.topic}`}><Trash2 size={13} aria-hidden="true" /></button>
        </span>
      </div>
    </li>
  );
}

// The Idea bank tab of a business: what is in the bank, and how to build it up.
export default function IdeaBank({ business }) {
  const bank = useBank(business.id);
  const [filter, setFilter] = useState("unused");
  const [adding, setAdding] = useState(false);
  const id = encodeURIComponent(business.id);
  if (bank === undefined) return <p className="text-muted">Loading the idea bank…</p>;

  if (!bank || !bank.angles.length) {
    return (
      <div className="rounded-xl border border-line bg-surface p-5">
        <h2 className="font-display text-xl font-medium">Build the idea bank once, use it every week</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">
          The crew researches {business.name}&apos;s audience one time and makes about {BANK_TARGET} post ideas in batches of {BANK_BATCH}. Each week then picks its ideas from the bank, so a week only has to write, check and design the posts. Nothing repeats, and you can read, skip or delete any idea.
        </p>
        <p className="mt-2 text-sm text-muted">It takes a few minutes, once. You can add more ideas or refresh the research later.</p>
        <div className="mt-4"><Link href={`/app/bank?biz=${id}&mode=build`} className={PRIMARY}><Sparkles size={16} aria-hidden="true" />Build the idea bank</Link></div>
      </div>
    );
  }

  const stats = bankStats(bank);
  const age = researchAgeDays(bank);
  const shown = bank.angles.filter((a) => filter === "all" || a.status === filter);
  const update = (next) => saveBank(next);
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-medium">{stats.unused} unused of {stats.total} ideas</h2>
          <p className="text-sm text-muted">
            {stats.used} used · {stats.skipped} skipped · researched {age === 0 ? "today" : `${age} day${age === 1 ? "" : "s"} ago`}
            {age >= 21 ? ". The research is getting old: consider refreshing it" : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/app/bank?biz=${id}&mode=more`} className={PRIMARY}><Sparkles size={15} aria-hidden="true" />Add more ideas</Link>
          <Link href={`/app/bank?biz=${id}&mode=refresh`} className={SECONDARY}><RefreshCw size={15} aria-hidden="true" />Refresh research</Link>
          <button type="button" onClick={() => setAdding(!adding)} className={SECONDARY} aria-expanded={adding}><Plus size={15} aria-hidden="true" />Add my own</button>
        </div>
      </div>

      {adding ? <AddIdea bank={bank} onDone={() => setFilter("unused")} /> : null}

      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Show ideas">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setFilter(key)} aria-pressed={filter === key} className={`inline-flex min-h-8 items-center rounded-full border px-3 text-xs ${filter === key ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface hover:bg-code"}`}>
            {label} {key === "all" ? stats.total : stats[key]}
          </button>
        ))}
      </div>

      {shown.length ? (
        <ul className="mt-3 space-y-2">
          {shown.map((idea) => (
            <Row key={idea.angle_id} idea={idea} onStatus={(s) => update(setStatus(bank, idea.angle_id, s))} onRemove={() => update(removeIdea(bank, idea.angle_id))} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-xl border border-line bg-surface p-4 text-sm text-muted">No {filter === "all" ? "" : `${filter} `}ideas here.</p>
      )}
    </div>
  );
}
