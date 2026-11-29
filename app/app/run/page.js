import { Suspense } from "react";
import RunView from "@/components/RunView";

export const metadata = { title: "Crew run" };

export default function RunPage() {
  return (
    <Suspense fallback={<p className="mx-auto max-w-6xl px-4 py-10 text-muted">Loading the crew…</p>}>
      <RunView />
    </Suspense>
  );
}
