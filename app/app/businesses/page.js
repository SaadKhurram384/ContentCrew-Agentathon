import BusinessList from "@/components/BusinessList";

export const metadata = { title: "Businesses" };

export default function BusinessesPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <h1 className="font-display text-3xl font-medium">Businesses</h1>
      <p className="mt-2 text-muted">Save the businesses you work with, edit them any time, and open one to plan its weeks.</p>
      <BusinessList />
    </main>
  );
}
