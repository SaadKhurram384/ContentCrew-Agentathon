import { Suspense } from "react";
import BankBuilder from "@/components/BankBuilder";

export const metadata = { title: "Idea bank" };

export default function BankPage() {
  return (
    <Suspense fallback={<p className="mx-auto max-w-4xl px-4 py-10 text-muted sm:px-8">Loading…</p>}>
      <BankBuilder />
    </Suspense>
  );
}
