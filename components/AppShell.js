"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, LayoutDashboard, Store, Users } from "lucide-react";
import Logo from "@/components/Logo";
import ModeToggle from "@/components/ModeToggle";

// Which sidebar item a page belongs to: the journey pages (business, plan, run) sit under the dashboard.
const ITEMS = [
  { href: "/app", label: "Dashboard", Icon: LayoutDashboard, match: (p) => p === "/app" || /^\/app\/(business|plan|run)(\/|$)/.test(p) },
  { href: "/app/businesses", label: "Businesses", Icon: Store, match: (p) => p.startsWith("/app/businesses") },
  { href: "/app/history", label: "All weeks", Icon: CalendarDays, match: (p) => p.startsWith("/app/history") },
  { href: "/app/agents", label: "The crew", Icon: Users, match: (p) => p.startsWith("/app/agents") },
];

function NavLink({ item, active, row }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-9 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-sm no-underline ${row ? "" : "w-full"} ${active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-code hover:text-fg"}`}
    >
      <item.Icon size={17} strokeWidth={1.75} aria-hidden="true" />
      {item.label}
    </Link>
  );
}

// The app frame: a sidebar on wide screens (navigation, with the Free mode switch at the bottom), a top bar on narrow ones.
export default function AppShell({ children }) {
  const path = usePathname() || "";
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="hidden border-r border-line bg-surface-2 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:px-3 lg:py-4">
        <div className="px-1 pb-4"><Logo href="/" /></div>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {ITEMS.map((i) => <NavLink key={i.href} item={i} active={i.match(path)} />)}
        </nav>
        <div className="mt-auto space-y-3 border-t border-line pt-4">
          <ModeToggle />
          <p className="px-1 text-[11px] leading-snug text-muted">Made-up businesses and public data only. Nothing is posted for you.</p>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="border-b border-line bg-surface-2 px-3 py-2 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <Logo href="/" />
            <div className="w-44"><ModeToggle compact /></div>
          </div>
          <nav aria-label="Main" className="-mx-1 mt-1 flex gap-1 overflow-x-auto">
            {ITEMS.map((i) => <NavLink key={i.href} item={i} active={i.match(path)} row />)}
          </nav>
        </header>
        {children}
      </div>
    </div>
  );
}
