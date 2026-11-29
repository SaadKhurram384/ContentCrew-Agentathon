"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getSample } from "@/lib/samples";
import { readLogoFile } from "@/lib/logo";
import { BLANK_FORM, MAX_BUSINESSES, duplicateBusiness, fromForm, parseBusinesses, saveBusiness, snapshotBusinesses, subscribeBusinesses, toForm } from "@/lib/businesses";

const input = "w-full rounded-lg border border-line bg-surface p-2 text-sm";

function Field({ id, label, hint, error, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      <div className="mt-1">{children}</div>
      {error ? <p role="alert" className="mt-1 text-xs text-bad">{error}</p> : null}
    </div>
  );
}

const REASONS = {
  limit: `You can keep up to ${MAX_BUSINESSES} businesses. Delete one you no longer need first.`,
  storage: "This browser would not save it. Allow site data for this page and try again.",
  invalid: "That business could not be saved.",
};

function Form({ existing }) {
  const router = useRouter();
  const [form, setForm] = useState(existing ? toForm(existing) : BLANK_FORM);
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => {
    setForm({ ...form, [k]: e.target.value });
    if (errors[k]) setErrors({ ...errors, [k]: undefined });
  };

  // The chosen picture is shrunk in the browser and kept with the form until the business is saved.
  const pickLogo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // choosing the same file again must work
    if (!file) return;
    try {
      const logo = await readLogoFile(file);
      setForm((f) => ({ ...f, logo }));
      setErrors((er) => ({ ...er, logo: undefined }));
    } catch (err) {
      setErrors((er) => ({ ...er, logo: err.message }));
    }
  };
  const removeLogo = () => setForm((f) => ({ ...f, logo: null }));

  const save = (thenRun) => (e) => {
    e.preventDefault();
    const r = fromForm(form, existing || {});
    if (r.errors) return setErrors(r.errors);
    const out = saveBusiness(existing ? { ...r.value, id: existing.id } : r.value);
    if (!out.ok) return setErrors({ save: REASONS[out.reason] });
    router.push(thenRun ? `/app/plan?biz=${out.business.id}` : `/app/business?id=${out.business.id}`);
  };

  return (
    <form onSubmit={save(false)} className="mt-6 space-y-4" noValidate>
      <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Use a made-up or public business. Do not enter client or internal company information.</p>
      <Field id="name" label="Business name" error={errors.name}>
        <input id="name" value={form.name} onChange={set("name")} className={input} maxLength={80} />
      </Field>
      <Field id="kind" label="What kind of business is it?" hint="For example: family bakery, or B2B payroll software">
        <input id="kind" value={form.kind} onChange={set("kind")} className={input} maxLength={160} />
      </Field>
      <Field id="description" label="What does it do?" error={errors.description}>
        <textarea id="description" value={form.description} onChange={set("description")} rows={4} className={input} maxLength={1200} />
      </Field>
      <Field id="audience" label="Who is it for?">
        <input id="audience" value={form.audience} onChange={set("audience")} className={input} maxLength={400} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="tone" label="Tone of voice">
          <input id="tone" value={form.tone_of_voice} onChange={set("tone_of_voice")} className={input} maxLength={300} />
        </Field>
        <Field id="cta" label="Call to action" hint="For example: Book a free call">
          <input id="cta" value={form.cta_default} onChange={set("cta_default")} className={input} maxLength={200} />
        </Field>
        <Field id="use" label="Words to use">
          <input id="use" value={form.words_to_use} onChange={set("words_to_use")} className={input} maxLength={300} />
        </Field>
        <Field id="avoid" label="Words to avoid">
          <input id="avoid" value={form.words_to_avoid} onChange={set("words_to_avoid")} className={input} maxLength={300} />
        </Field>
      </div>
      <Field id="offer" label="What can the posts promise?" hint="Offers, guarantees and prices the posts may mention. Anything not listed here will not be mentioned.">
        <textarea id="offer" value={form.offer_details} onChange={set("offer_details")} rows={2} className={input} maxLength={800} />
      </Field>

      <fieldset>
        <legend className="text-sm font-medium">Brand colours</legend>
        <p className="text-xs text-muted">Used for the carousel slides and picture cards.</p>
        <div className="mt-2 flex flex-wrap gap-4">
          {[["color_primary", "Main"], ["color_secondary", "Background"], ["color_accent", "Accent"]].map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="color" value={form[k]} onChange={set(k)} className="h-9 w-12 cursor-pointer rounded border border-line bg-surface" aria-label={`${label} colour`} />
              <span>{label} <span className="font-mono text-xs text-muted">{form[k]}</span></span>
            </label>
          ))}
        </div>
        {errors.colors ? <p role="alert" className="mt-1 text-xs text-bad">{errors.colors}</p> : null}
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">Logo <span className="font-normal text-muted">(optional)</span></legend>
        <p className="text-xs text-muted">Added to a corner of every slide and picture the crew makes. It stays in this browser and is never sent to the AI agents. Use a made-up or public logo.</p>
        <div className="mt-2 flex flex-wrap items-start gap-4">
          <div className={`flex h-24 w-40 items-center justify-center rounded-lg border border-line ${form.logo && form.logo_badge ? "bg-white" : "bg-code"}`}>
            {form.logo ? (
              // a data URL kept in this browser: there is nothing for the image optimizer to do
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.logo.src} alt="Your logo" className="max-h-20 max-w-36 object-contain" />
            ) : (
              <span className="text-xs text-muted">No logo yet</span>
            )}
          </div>
          <div className="space-y-2">
            <input id="logo-file" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={pickLogo} aria-label="Upload a logo" className="block text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-sm file:text-fg" />
            <p className="text-xs text-muted">PNG, JPG, WebP or SVG, under 3 MB. A transparent PNG works best.</p>
            {form.logo ? <button type="button" onClick={removeLogo} className="rounded-lg border border-line px-3 py-1 text-sm hover:bg-code">Remove the logo</button> : null}
          </div>
        </div>
        {form.logo ? (
          <div className="mt-3 flex flex-wrap items-end gap-4">
            <label className="text-sm">Corner
              <select value={form.logo_corner} onChange={set("logo_corner")} className={`${input} mt-1`}>
                <option value="bottom-right">Bottom right</option>
                <option value="bottom-left">Bottom left</option>
              </select>
            </label>
            <label className="text-sm">Size
              <select value={form.logo_size} onChange={set("logo_size")} className={`${input} mt-1`}>
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </label>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input type="checkbox" checked={form.logo_badge} onChange={(e) => setForm({ ...form, logo_badge: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
              Light badge behind it
            </label>
          </div>
        ) : null}
        {errors.logo ? <p role="alert" className="mt-1 text-xs text-bad">{errors.logo}</p> : null}
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">Posts this week</legend>
        <div className="mt-1 grid grid-cols-2 gap-4 sm:max-w-sm">
          <label className="text-sm">
            LinkedIn
            <input type="number" min={0} max={4} value={form.posts_per_week_linkedin} onChange={set("posts_per_week_linkedin")} className={`${input} mt-1`} />
          </label>
          <label className="text-sm">
            Instagram
            <input type="number" min={0} max={4} value={form.posts_per_week_instagram} onChange={set("posts_per_week_instagram")} className={`${input} mt-1`} />
          </label>
        </div>
        {errors.posts ? <p role="alert" className="mt-1 text-xs text-bad">{errors.posts}</p> : null}
      </fieldset>

      {errors.save ? <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{errors.save}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium hover:bg-code">Save business</button>
        <button type="button" onClick={save(true)} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-on-ink hover:opacity-90">Save and plan the first week</button>
        <Link href="/app/businesses" className="rounded-lg border border-line px-4 py-2 text-sm no-underline">Cancel</Link>
      </div>
    </form>
  );
}

export default function BusinessForm() {
  const params = useSearchParams();
  const id = params.get("id") || "";
  const router = useRouter();
  // localStorage only exists in the browser: the server render sees null and shows the loading line.
  const raw = useSyncExternalStore(subscribeBusinesses, snapshotBusinesses, () => null);
  if (raw === null) return <p className="mt-6 text-muted">Loading…</p>;

  const sample = id ? getSample(id) : null;
  if (sample) {
    return (
      <div className="mt-6 rounded-xl border border-line bg-surface p-5">
        <p className="font-medium">{sample.name} is a built-in sample, so it cannot be changed.</p>
        <p className="mt-1 text-sm text-muted">Make your own copy and edit that.</p>
        <button
          type="button"
          onClick={() => {
            const out = duplicateBusiness(sample);
            if (out.ok) router.push(`/app/businesses/edit?id=${out.business.id}`);
          }}
          className="mt-3 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-on-ink"
        >
          Make an editable copy
        </button>
      </div>
    );
  }

  const existing = id ? parseBusinesses(raw).find((b) => b.id === id) : null;
  if (id && !existing) {
    return (
      <p className="mt-6 text-muted">
        That business was not found. It may have been deleted. <Link href="/app/businesses">Back to your businesses</Link>.
      </p>
    );
  }
  return <Form key={id || "new"} existing={existing} />;
}
