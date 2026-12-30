import { Categories, Reports } from "@/components/hubs/AdminPanels";
import { ManagedGrid } from "@/components/hubs/ManagePages";
import { LinkButton } from "@/components/ui/Button";
import { requireRole } from "@/lib/auth";
import { adminOverview, listCategories } from "@/lib/hubs/service";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminHubsPage() {
  const { user } = await requireRole("admin"); // this page reads with the server's own access, so it checks for itself
  const admin = createAdminClient();
  const [{ hubs, reports }, categories] = await Promise.all([adminOverview(admin, user.id), listCategories(admin, user.id)]);
  const pending = hubs.filter((h) => h.status === "pending").reverse(); // longest wait first
  const others = hubs.filter((h) => h.status !== "pending");
  const section = (title: string, children: React.ReactNode) => (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="font-head text-lg font-extrabold">{title}</h2>
      {children}
    </section>
  );
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-head text-xl font-extrabold">Hubs &amp; Communities</h1>
          <p className="text-sm text-ink-soft">Nothing is listed until you approve it.</p>
        </div>
        <LinkButton href="/admin/hubs/new" compact>New hub or community</LinkButton>
      </div>
      {section(`Reports (${reports.length})`, <Reports reports={reports} />)}
      {section(`Waiting for approval (${pending.length})`, pending.length ? <ManagedGrid hubs={pending} base="/admin/hubs" /> : <p className="text-sm text-ink-faint">Nothing is waiting.</p>)}
      {section(`All others (${others.length})`, others.length ? <ManagedGrid hubs={others} base="/admin/hubs" /> : <p className="text-sm text-ink-faint">None yet.</p>)}
      {section("Categories", <Categories categories={categories} />)}
    </div>
  );
}
