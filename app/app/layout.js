import AppShell from "@/components/AppShell";

export const metadata = { title: { default: "Content Crew", template: "%s · Content Crew" } };

// Everything under /app shares the sidebar frame.
export default function AppLayout({ children }) {
  return <AppShell>{children}</AppShell>;
}
