import { Suspense } from "react";
import PlanForm from "@/components/PlanForm";

export const metadata = { title: "Plan the week" };

export default function PlanPage() {
  return (
    <Suspense fallback={<p className="mx-auto max-w-2xl px-4 py-10 text-muted">Loading…</p>}>
      <PlanForm />
    </Suspense>
  );
}
