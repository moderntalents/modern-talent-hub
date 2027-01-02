import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { listAttentionItems } from "@/lib/payment-review";
import { formatKes } from "@/lib/constants";
import { Card } from "@/components/ui/Card";

export default async function AdminHome() {
  await requireRole("admin");
  const supabase = await createClient();
  const toCheck = await listAttentionItems(createAdminClient()).catch((err) => {
    console.error("[admin]", err instanceof Error ? err.message : err);
    return null;
  });

  const [{ count: pendingTeachers }, { count: pendingWithdrawals }, { data: volume }] = await Promise.all([
    supabase.from("teacher_profiles").select("*", { count: "exact", head: true }).eq("approved", false),
    supabase.from("withdrawal_requests").select("*", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("payment_transactions").select("amount, platform_share").eq("status", "completed"),
  ]);

  const totalVolume = (volume ?? []).reduce((sum, t) => sum + Number(t.amount), 0);
  const platformRevenue = (volume ?? []).reduce((sum, t) => sum + Number(t.platform_share), 0);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-head text-xl font-extrabold">Admin Overview</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card>
          <p className="text-2xl font-extrabold">{pendingTeachers ?? 0}</p>
          <p className="text-xs text-ink-faint">Pending teacher approvals</p>
        </Card>
        <Card>
          <p className="text-2xl font-extrabold">{pendingWithdrawals ?? 0}</p>
          <p className="text-xs text-ink-faint">Pending withdrawals</p>
        </Card>
        <Card>
          <p className="text-2xl font-extrabold">{formatKes(totalVolume)}</p>
          <p className="text-xs text-ink-faint">Total payment volume</p>
        </Card>
        <Card>
          <p className="text-2xl font-extrabold text-[var(--success-text)]">{formatKes(platformRevenue)}</p>
          <p className="text-xs text-ink-faint">Platform revenue (30%)</p>
        </Card>
      </div>
      {(toCheck === null || toCheck.length > 0) && (
        <Link href="/admin/payments">
          <Card className="flex items-center gap-3 border-[var(--warning-text)]">
            <span className="text-2xl">🔎</span>
            <div className="min-w-0">
              <p className="font-semibold">
                {toCheck === null
                  ? "Couldn't count the payments to check"
                  : toCheck.length === 1
                    ? "1 payment needs checking"
                    : `${toCheck.length} payments need checking`}
              </p>
              <p className="text-xs text-ink-faint">Money may have been received that isn&apos;t settled yet</p>
            </div>
          </Card>
        </Link>
      )}
      <Link href="/admin/progress">
        <Card className="flex items-center gap-3 hover:border-brand-cyan-deep">
          <span className="text-2xl">📈</span>
          <div className="min-w-0">
            <p className="font-semibold">Student progress &amp; reports</p>
            <p className="text-xs text-ink-faint">Read the term reports and progress notes coaches have written</p>
          </div>
        </Card>
      </Link>
      <Link href="/admin/hubs">
        <Card className="flex items-center gap-3 hover:border-brand-cyan-deep">
          <span aria-hidden="true" className="text-2xl">🤝</span>
          <div className="min-w-0">
            <p className="font-semibold">Hubs &amp; Communities</p>
            <p className="text-xs text-ink-faint">Approve hubs, communities, books and videos, answer reports and manage categories</p>
          </div>
        </Card>
      </Link>
      <Link href="/admin/games">
        <Card className="flex items-center gap-3 hover:border-brand-cyan-deep">
          <span aria-hidden="true" className="text-2xl">🎮</span>
          <div className="min-w-0">
            <p className="font-semibold">Games</p>
            <p className="text-xs text-ink-faint">Answer reports, and switch games and calls on or off</p>
          </div>
        </Card>
      </Link>
      <Link href="/admin/revision">
        <Card className="flex items-center gap-3 hover:border-brand-cyan-deep">
          <span aria-hidden="true" className="text-2xl">🧠</span>
          <div className="min-w-0">
            <p className="font-semibold">Revision Centre</p>
            <p className="text-xs text-ink-faint">Approve practice questions, make papers and see results</p>
          </div>
        </Card>
      </Link>
    </div>
  );
}
