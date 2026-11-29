import HistoryList from "@/components/HistoryList";

export const metadata = { title: "All runs" };

export default function HistoryPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
      <h1 className="font-display text-3xl font-medium">All runs</h1>
      <p className="mt-2 text-muted">Every week you have run, across all businesses. Open one to read its plan, research and posts, keep editing, or make its visuals.</p>
      <HistoryList />
    </main>
  );
}
