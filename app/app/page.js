import Dashboard from "@/components/Dashboard";

export const metadata = { title: "Dashboard" };

export default function AppHome() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">
      <Dashboard />
    </main>
  );
}
