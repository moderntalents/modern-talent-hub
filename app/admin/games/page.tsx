import type { Metadata } from "next";
import { AdminGames } from "@/components/games/AdminGames";
import { requireRole } from "@/lib/auth";
import { gamesOverview } from "@/lib/games/service";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Games — Modern Talent Hub" };
export const dynamic = "force-dynamic";

export default async function AdminGamesPage() {
  const { user } = await requireRole("admin"); // this page reads with the server's own access, so it checks for itself
  const data = await gamesOverview(createAdminClient(), user.id);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <h1 className="font-head text-xl font-extrabold">Games</h1>
        <p className="text-sm text-ink-soft">Chess and Ludo between students: reports, limits and switches.</p>
      </div>
      <AdminGames data={data} />
    </div>
  );
}
