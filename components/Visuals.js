"use client";
import { useEffect, useId, useState } from "react";
import { renderSlides } from "@/lib/slides";
import { logoKey } from "@/lib/logo";
import { saveDataUrl, saveZip } from "@/lib/download";
import { postText } from "@/lib/post-text";
import { MAX_PROMPT, NO_TEXT, promptProblem } from "@/lib/image-rules";

const LABEL = { carousel: "Create the carousel", text_image: "Write the picture prompt", text: "Create the hashtags" };
const HELP = {
  carousel: "Draws the slides in the business colours and picks hashtags.",
  text_image: "The Designer writes a prompt for the picture and picks hashtags. You can read and edit the prompt before the picture is made.",
  text: "Picks hashtags for the post.",
};

function CopyButton({ text, label = "Copy text" }) {
  const [state, setState] = useState("idle");
  return (
    <button
      type="button"
      className="rounded-lg border border-line px-3 py-1.5 text-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 2500);
      }}
    >
      {state === "done" ? "Copied" : state === "failed" ? "Copy was blocked: select the text instead" : label}
    </button>
  );
}

// The picture prompt the Designer wrote: shown in full, editable, and only sent when the person presses the button.
// The parent gives this a key that changes when the Designer writes a new prompt, so the text box restarts from it.
function PictureStep({ v, busy, onGenerate, onUseCard, onPromptChange, onNewPrompt, designing }) {
  const id = useId();
  const [text, setText] = useState(v.image_prompt || "");
  const problem = promptProblem(text);
  const hasPicture = v.heroSource !== "none" && v.heroSource !== "pattern";
  const disabled = busy || designing;

  return (
    <div className="mt-3 rounded-lg border border-line p-3">
      <label htmlFor={id} className="block font-medium">Picture prompt</label>
      <p className="text-xs text-muted">Written by the Designer for this post. Edit it if you do not like it, then make the picture.</p>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== v.image_prompt && onPromptChange(text)}
        rows={4}
        maxLength={MAX_PROMPT}
        disabled={busy}
        className="mt-2 w-full rounded-lg border border-line bg-bg p-2"
      />
      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted">
        <span>{text.length} / {MAX_PROMPT}</span>
        <span>This is always added: &ldquo;{NO_TEXT}&rdquo;</span>
      </div>
      {problem ? <p role="alert" className="mt-1 text-xs text-bad">{problem}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled || Boolean(problem)}
          onClick={() => onGenerate(text.trim())}
          className="rounded-lg bg-ink px-3 py-1.5 font-medium text-on-ink disabled:opacity-60"
        >
          {busy ? "Creating the picture…" : hasPicture ? "Make the picture again" : "Make the picture"}
        </button>
        <button type="button" disabled={disabled} onClick={onUseCard} className="rounded-lg border border-line px-3 py-1.5 disabled:opacity-60">Use a branded card instead</button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onNewPrompt();
          }}
          className="rounded-lg border border-line px-3 py-1.5 disabled:opacity-60"
        >
          {designing ? "The Designer is working…" : "Ask the Designer for a new prompt"}
        </button>
      </div>
      {busy ? <p aria-live="polite" className="mt-2 text-xs text-muted">Making a picture can take up to a minute (the free service allows one every 45 seconds).</p> : null}
    </div>
  );
}

export default function Visuals({ item, business, making, picturing, onCreate, onGeneratePicture, onUseCard, onPromptChange }) {
  const v = item.visuals;
  const isPicturePost = item.format === "text_image";
  // A picture post shows its card only once a picture was made or the branded card was chosen; until then, just the prompt.
  const showCard = Boolean(v) && (!isPicturePost || v.heroSource !== "none");
  const [rendered, setRendered] = useState({ key: "", slides: [], error: "" });
  const key = showCard ? `${JSON.stringify(item.post)}|${item.format}|${v.createdAt}|${v.heroSource}|${v.pictureAt || 0}|${logoKey(business?.logo)}` : "";

  // Slides are drawn from the post's own text, so editing the post changes them. Drawing happens in the browser, no model call.
  useEffect(() => {
    if (!showCard) return undefined;
    let cancelled = false;
    renderSlides(item, business, v.hero)
      .then((slides) => !cancelled && setRendered({ key, slides, error: "" }))
      .catch((e) => !cancelled && setRendered({ key, slides: [], error: e.message }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, business]);

  if (!v) {
    return (
      <div className="mt-3 border-t border-line pt-3">
        <button type="button" disabled={making} onClick={onCreate} className="rounded-lg border border-accent px-3 py-1.5 text-sm font-medium text-accent disabled:opacity-60">
          {making ? "The Designer is working…" : LABEL[item.format] || "Create visuals"}
        </button>
        <p className="mt-1 text-xs text-muted">{HELP[item.format] || HELP.text}</p>
      </div>
    );
  }

  const slides = showCard && rendered.key === key ? rendered.slides : [];
  const files = () => [...slides.map((s) => ({ name: s.name, url: s.url })), { name: "post.txt", text: postText(item, v.hashtags) }];
  const zipName = `${(business?.name || "post").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${item.platform}-${item.format}.zip`;

  return (
    <div className="mt-3 border-t border-line pt-3 text-sm">
      <p className="font-medium">Visuals</p>
      {v.hashtags?.length ? (
        <p className="mt-1 flex flex-wrap gap-1.5" aria-label="Hashtags">
          {v.hashtags.map((t) => <span key={t} className="rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">#{t}</span>)}
        </p>
      ) : <p className="mt-1 text-xs text-warn">The Designer did not find usable hashtags.</p>}
      {v.alt_text ? <p className="mt-1 text-xs text-muted">Alt text: {v.alt_text}</p> : null}

      {isPicturePost ? (
        <PictureStep
          key={v.createdAt}
          v={v}
          busy={Boolean(picturing)}
          designing={Boolean(making)}
          onGenerate={onGeneratePicture}
          onUseCard={onUseCard}
          onPromptChange={onPromptChange}
          onNewPrompt={onCreate}
        />
      ) : null}

      {isPicturePost && v.heroSource === "pattern" ? (
        <p className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
          {v.heroError ? `The picture service did not answer (${v.heroError}). ` : ""}This card uses the business colours instead. Edit the prompt if you like and press &quot;Make the picture again&quot; to try for a picture.
        </p>
      ) : null}
      {rendered.error ? <p role="alert" className="mt-2 text-xs text-bad">The slides could not be drawn: {rendered.error}</p> : null}

      {slides.length ? (
        <ul className={`mt-2 grid gap-2 ${slides.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {slides.map((s) => (
            <li key={s.name} className="rounded-lg border border-line bg-code p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.url} alt={s.spec.kind === "image" ? v.alt_text || "The post picture" : `Slide ${s.spec.index} of ${s.spec.total}: ${s.spec.title}`} className="w-full rounded" />
              <button type="button" onClick={() => saveDataUrl(s.url, s.name)} className="mt-1.5 w-full rounded-md border border-line px-2 py-1 text-xs">Download PNG</button>
            </li>
          ))}
        </ul>
      ) : showCard && item.format !== "text" && !rendered.error ? <p className="mt-2 text-xs text-muted">Drawing the slides…</p> : null}

      <div className="mt-3 flex flex-wrap gap-2">
        <CopyButton text={postText(item, v.hashtags)} label="Copy text with hashtags" />
        {slides.length ? <button type="button" onClick={() => saveZip(files(), zipName)} className="rounded-lg border border-line px-3 py-1.5 text-sm">Download all (ZIP)</button> : null}
        {!isPicturePost ? <button type="button" disabled={making} onClick={onCreate} className="rounded-lg border border-line px-3 py-1.5 text-sm disabled:opacity-60">{making ? "Working…" : "Create again"}</button> : null}
      </div>
    </div>
  );
}
