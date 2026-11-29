import { Suspense } from "react";
import BusinessForm from "@/components/BusinessForm";

export const metadata = { title: "Edit business" };

export default function EditBusinessPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-8">
      <h1 className="font-display text-3xl font-semibold">Business details</h1>
      <p className="mt-2 text-muted">Tell the crew about an imaginary or public business. You can come back and change this any time.</p>
      <Suspense fallback={<p className="mt-6 text-muted">Loading…</p>}>
        <BusinessForm />
      </Suspense>
    </main>
  );
}
