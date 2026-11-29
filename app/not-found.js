import Link from "next/link";
import Logo from "@/components/Logo";

export const metadata = { title: "Page not found · Content Crew" };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <Logo href="/" />
      <p className="mt-10 text-xs font-medium text-muted">404</p>
      <h1 className="font-display text-3xl font-medium">That page does not exist</h1>
      <p className="mt-2 text-muted">The address may be mistyped, or the page may have moved.</p>
      <p className="mt-6 flex flex-wrap gap-4 text-sm">
        <Link href="/app">Your dashboard</Link>
        <Link href="/app/businesses">Your businesses</Link>
        <Link href="/app/history">All weeks</Link>
        <Link href="/app/agents">The crew</Link>
      </p>
    </main>
  );
}
