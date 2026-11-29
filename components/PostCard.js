"use client";
import { useState } from "react";
import Visuals from "@/components/Visuals";

const PLATFORM = { linkedin: "LinkedIn", instagram: "Instagram" };
const FORMAT = { text: "Text", text_image: "Text + image", carousel: "Carousel" };

function Verdict({ item }) {
  const r = item.review;
  if (item.reviewStale) return <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn">Edited: Critic score is out of date</span>;
  if (!r) return <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs text-warn">Not reviewed by the Critic</span>;
  const good = r.verdict === "pass";
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${good ? "bg-good-soft text-good" : "bg-warn-soft text-warn"}`}>
      Critic {r.score}/10 · {good ? "passed" : "flagged"}
      {item.rewrites ? ` after ${item.rewrites} rewrite${item.rewrites === 1 ? "" : "s"}` : ""}
    </span>
  );
}

function History({ item }) {
  const rounds = item.history || [];
  if (rounds.length < 2) return null;
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted">Version history ({rounds.length} versions)</summary>
      <ol className="mt-2 space-y-2">
        {rounds.map((r, i) => (
          <li key={i} className="rounded-lg bg-code px-3 py-2">
            <div className="text-xs font-medium text-muted">
              Version {i + 1}
              {r.review ? ` · Critic ${r.review.score}/10 ${r.review.verdict === "pass" ? "passed" : "sent it back"}` : r.human ? " · written after your feedback" : ""}
            </div>
            <div className="mt-0.5 font-medium">{r.post.hook}</div>
            {r.review?.feedback ? <div className="mt-1 text-xs text-muted">Critic: {r.review.feedback}</div> : null}
            {r.human ? <div className="mt-1 text-xs text-muted">Your feedback: {r.human}</div> : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

function Editor({ item, onSave, onCancel, saving }) {
  const [body, setBody] = useState(item.post.body);
  const [cta, setCta] = useState(item.post.cta || "");
  const [slides, setSlides] = useState(item.post.slides || []);
  const setSlide = (i, key, v) => setSlides(slides.map((s, j) => (j === i ? { ...s, [key]: v } : s)));
  return (
    <form
      className="mt-3 space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ hook: body.split("\n")[0].trim(), body, cta, slides });
      }}
    >
      <label className="block">
        <span className="font-medium">Post text (the first line is the hook)</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} className="mt-1 w-full rounded-lg border border-line bg-bg p-2" />
      </label>
      <label className="block">
        <span className="font-medium">Call to action</span>
        <input value={cta} onChange={(e) => setCta(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-bg p-2" />
      </label>
      {slides.length ? (
        <fieldset className="space-y-2">
          <legend className="font-medium">Slides</legend>
          {slides.map((s, i) => (
            <div key={i} className="grid gap-1 rounded-lg bg-code p-2">
              <input aria-label={`Slide ${i + 1} title`} value={s.title} onChange={(e) => setSlide(i, "title", e.target.value)} className="rounded border border-line bg-bg p-1.5" />
              <input aria-label={`Slide ${i + 1} text`} value={s.text} onChange={(e) => setSlide(i, "text", e.target.value)} className="rounded border border-line bg-bg p-1.5" />
            </div>
          ))}
        </fieldset>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="rounded-lg bg-ink px-3 py-1.5 font-medium text-on-ink disabled:opacity-60">{saving ? "Checking…" : "Save and check"}</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-line px-3 py-1.5">Cancel</button>
      </div>
    </form>
  );
}

function Rejecter({ onSubmit, onCancel }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="mt-3 space-y-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim().length < 5) return setError("Tell the Writer what to change, in a few words.");
        onSubmit(reason.trim());
      }}
    >
      <label className="block">
        <span className="font-medium">What should change?</span>
        <textarea
          value={reason}
          onChange={(e) => { setReason(e.target.value); setError(""); }}
          rows={3}
          placeholder="For example: too salesy, open with the customer's problem instead."
          className="mt-1 w-full rounded-lg border border-line bg-bg p-2"
        />
      </label>
      {error ? <p role="alert" className="text-bad">{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" className="rounded-lg bg-ink px-3 py-1.5 font-medium text-on-ink">Rewrite with this feedback</button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-line px-3 py-1.5">Cancel</button>
      </div>
    </form>
  );
}

export default function PostCard({ item, business, busy, making, picturing, onApprove, onUndo, onTogglePosted, onSaveEdit, onReject, onReview, onCreateVisuals, onGeneratePicture, onUseCard, onPromptChange }) {
  const [mode, setMode] = useState("view"); // view | edit | reject
  const [saving, setSaving] = useState(false);
  const { post } = item;
  const approved = item.decision === "approved";
  const issues = [...new Set([...(item.review?.issues || []), ...(item.issues || [])])];
  const bodyRest = post.body.split("\n").slice(1).join("\n").trim() || post.body;
  const flat = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const showCta = post.cta && !flat(post.body).includes(flat(post.cta)); // the Writer often already ends the body with the CTA
  const canReview = item.status === "unreviewed" || item.reviewStale;

  return (
    <article className={`flex flex-col rounded-xl border bg-surface p-4 ${approved ? "border-accent" : "border-line"}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-0.5 font-medium ${item.platform === "instagram" ? "bg-designer-soft text-designer" : "bg-planner-soft text-planner"}`}>{PLATFORM[item.platform] || item.platform}</span>
        <span className="rounded-full bg-code px-2 py-0.5">{FORMAT[item.format] || item.format}</span>
        <span className="rounded-full bg-code px-2 py-0.5">{item.pillar}</span>
        <Verdict item={item} />
        {approved ? <span className="rounded-full bg-good-soft px-2 py-0.5 font-medium text-good">Approved</span> : null}
        {approved && item.posted ? <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">Posted</span> : null}
        {item.edited ? <span className="rounded-full bg-code px-2 py-0.5">Edited by you</span> : null}
      </div>

      {busy ? (
        <p className="mt-4 text-sm text-muted" aria-live="polite"><span className="working-dot mr-2 inline-block h-2 w-2 rounded-full bg-accent" />{typeof busy === "string" ? busy : "The Writer is rewriting this post and the Critic will review it again…"}</p>
      ) : (
        <>
          {mode !== "edit" ? (
          <>
          <h3 className="mt-3 font-display text-base font-semibold">{post.hook}</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm">{bodyRest}</p>
          {showCta ? <p className="mt-2 text-sm font-medium">{post.cta}</p> : null}
          {post.slides?.length ? (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-muted">{post.slides.length} slides</summary>
              <ol className="mt-2 space-y-1.5">
                {post.slides.map((s, i) => (
                  <li key={i} className="rounded-lg bg-code px-3 py-2">
                    <span className="font-medium">{i + 1}. {s.title}</span>
                    {s.text ? <span className="block text-muted">{s.text}</span> : null}
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
          </>
          ) : null}

          {issues.length ? (
            <div className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
              <span className="font-medium">Needs a look:</span> {issues.join("; ")}
            </div>
          ) : null}
          {item.fixes?.length ? (
            <details className="mt-2 rounded-lg bg-code px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium">The crew changed {item.fixes.length} thing{item.fixes.length === 1 ? "" : "s"} automatically</summary>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted">{item.fixes.map((f, i) => <li key={i}>{f}</li>)}</ul>
            </details>
          ) : null}
          {item.review?.feedback && item.review.verdict !== "pass" ? (
            <p className="mt-2 text-xs text-muted">Critic&apos;s last note: {item.review.feedback}</p>
          ) : null}
          {item.actionError ? <p role="alert" className="mt-2 text-xs text-bad">{item.actionError}</p> : null}
          <History item={item} />
          {mode === "view" ? (
            <Visuals
              item={item}
              business={business}
              making={making}
              picturing={picturing}
              onCreate={onCreateVisuals}
              onGeneratePicture={onGeneratePicture}
              onUseCard={onUseCard}
              onPromptChange={onPromptChange}
            />
          ) : null}

          {mode === "edit" ? (
            <Editor
              item={item}
              saving={saving}
              onCancel={() => setMode("view")}
              onSave={async (draft) => {
                setSaving(true);
                await onSaveEdit(draft);
                setSaving(false);
                setMode("view");
              }}
            />
          ) : null}
          {mode === "reject" ? <Rejecter onCancel={() => setMode("view")} onSubmit={(reason) => { setMode("view"); onReject(reason); }} /> : null}

          {mode === "view" ? (
            <div className="mt-auto flex flex-wrap gap-2 pt-4">
              {approved ? (
                <>
                  <button
                    type="button"
                    onClick={onTogglePosted}
                    aria-pressed={Boolean(item.posted)}
                    className={`rounded-lg px-3 py-1.5 text-sm ${item.posted ? "border border-accent text-accent" : "bg-ink font-medium text-on-ink hover:opacity-90"}`}
                  >
                    {item.posted ? "Posted ✓ (undo)" : "Mark as posted"}
                  </button>
                  <button type="button" onClick={onUndo} className="rounded-lg border border-line px-3 py-1.5 text-sm">Undo approval</button>
                </>
              ) : (
                <>
                  <button type="button" onClick={onApprove} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-on-ink hover:opacity-90">Approve</button>
                  <button type="button" onClick={() => setMode("edit")} className="rounded-lg border border-line px-3 py-1.5 text-sm">Edit</button>
                  <button type="button" onClick={() => setMode("reject")} className="rounded-lg border border-line px-3 py-1.5 text-sm">Reject</button>
                  {canReview ? <button type="button" onClick={onReview} className="rounded-lg border border-line px-3 py-1.5 text-sm">Ask the Critic to review</button> : null}
                </>
              )}
            </div>
          ) : null}
        </>
      )}
      <p className="pt-3 text-xs text-muted">Idea: {item.topic}</p>
    </article>
  );
}
