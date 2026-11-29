"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SAMPLE_BUSINESSES } from "@/lib/samples";
import { MAX_BUSINESSES, deleteBusiness, duplicateBusiness, parseBusinesses, snapshotBusinesses, subscribeBusinesses } from "@/lib/businesses";

const swatchColors = (b) => [b.colors?.primary, b.colors?.secondary, b.colors?.accent].filter(Boolean);

function Swatches({ business }) {
  return (
    <span className="flex gap-1" aria-hidden="true">
      {swatchColors(business).map((c) => <span key={c} className="h-4 w-4 rounded-full border border-line" style={{ background: c }} />)}
    </span>
  );
}

function Card({ b, saved, onDuplicate, onDelete, confirming, setConfirming }) {
  return (
    <li className="flex flex-col rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-display text-lg font-semibold">{b.name}</h3>
        {saved ? null : <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent">Built-in sample</span>}
      </div>
      <p className="mt-1 text-sm text-muted">{b.tagline || b.kind}</p>
      <div className="mt-2 flex items-center gap-3 text-xs text-muted">
        <Swatches business={b} />
        <span>{b.posts_per_week_linkedin} LinkedIn + {b.posts_per_week_instagram} Instagram</span>
      </div>
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <Link href={`/app/business?id=${b.id}`} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-on-ink no-underline hover:opacity-90">Open</Link>
        {saved ? <Link href={`/app/businesses/edit?id=${b.id}`} className="rounded-lg border border-line px-3 py-1.5 text-sm no-underline">Edit</Link> : null}
        <button type="button" onClick={onDuplicate} className="rounded-lg border border-line px-3 py-1.5 text-sm">{saved ? "Duplicate" : "Duplicate to edit"}</button>
        {saved && !confirming ? <button type="button" onClick={() => setConfirming(b.id)} className="rounded-lg border border-line px-3 py-1.5 text-sm" aria-label={`Delete ${b.name}`}>Delete</button> : null}
      </div>
      {saved && confirming ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">
          <span>Delete {b.name}? Its earlier weeks stay in All runs.</span>
          <button type="button" onClick={onDelete} className="rounded-lg border border-bad px-2 py-1">Yes, delete</button>
          <button type="button" onClick={() => setConfirming("")} className="rounded-lg border border-line px-2 py-1 text-fg">Keep it</button>
        </div>
      ) : null}
    </li>
  );
}

export default function BusinessList() {
  const router = useRouter();
  const raw = useSyncExternalStore(subscribeBusinesses, snapshotBusinesses, () => ""); // server and first render: no saved ones yet
  const saved = parseBusinesses(raw).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const [confirming, setConfirming] = useState("");
  const [notice, setNotice] = useState("");

  const duplicate = (b) => {
    const out = duplicateBusiness(b);
    if (out.ok) router.push(`/app/businesses/edit?id=${out.business.id}`);
    else setNotice(out.reason === "limit" ? `You can keep up to ${MAX_BUSINESSES} businesses. Delete one first.` : "This browser would not save the copy.");
  };

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{saved.length} of {MAX_BUSINESSES} saved businesses. They are kept in this browser only.</p>
        <Link href="/app/businesses/edit" className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-on-ink no-underline hover:opacity-90">New business</Link>
      </div>
      {notice ? <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{notice}</p> : null}

      <h2 className="mt-6 font-display text-xl font-semibold">Your businesses</h2>
      {saved.length ? (
        <ul className="mt-3 grid gap-4 sm:grid-cols-2">
          {saved.map((b) => (
            <Card key={b.id} b={b} saved confirming={confirming === b.id} setConfirming={setConfirming} onDuplicate={() => duplicate(b)} onDelete={() => { deleteBusiness(b.id); setConfirming(""); }} />
          ))}
        </ul>
      ) : (
        <p className="mt-2 rounded-xl border border-line bg-surface p-4 text-sm text-muted">You have not saved a business yet. Create one, or duplicate a sample below and change it.</p>
      )}

      <h2 className="mt-8 font-display text-xl font-semibold">Built-in samples</h2>
      <p className="text-sm text-muted">Invented businesses to try the crew with. They cannot be edited, but you can duplicate them.</p>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2">
        {SAMPLE_BUSINESSES.map((b) => <Card key={b.id} b={b} saved={false} onDuplicate={() => duplicate(b)} />)}
      </ul>
    </div>
  );
}
