import { Suspense } from "react";
import BusinessHome from "@/components/BusinessHome";

export const metadata = { title: "Business" };

export default function BusinessPage() {
  return (
    <Suspense fallback={<p className="mx-auto max-w-3xl px-4 py-10 text-muted">Loading…</p>}>
      <BusinessHome />
    </Suspense>
  );
}
