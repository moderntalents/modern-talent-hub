import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { formatKes } from "@/lib/constants";
import { Card } from "@/components/ui/Card";
import { LinkButton } from "@/components/ui/Button";
import { Heart } from "@/components/ui/Heart";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProgressNotice } from "@/components/progress/ProgressNotice";
import { PAYMENT_VISIBLE_COLUMNS } from "@/lib/payment-columns";
import { ShareProfile } from "@/components/share/ShareProfile";
import { getCoachTotals } from "@/lib/reactions/service";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCoachApproved } from "@/lib/coach-approval";
import { kenyaDate } from "@/lib/kenya-time";

export default async function TeacherHome() {
  const session = await getSessionProfile();
  const supabase = await createClient();

  const [{ data: teacherProfile }, { count: lessonCount }, { count: activeStudents }, { data: recentTx }, totals] =
    await Promise.all([
      supabase.from("teacher_profiles").select("*").eq("profile_id", session!.user.id).single(),
      supabase.from("lessons").select("*", { count: "exact", head: true }).eq("teacher_id", session!.user.id),
      supabase
        .from("subscriptions")
        .select("*", { count: "exact", head: true })
        .eq("teacher_id", session!.user.id)
        .eq("status", "active")
        .or("activity_id.not.is.null,lesson_id.not.is.null"), // not people in Hubs & Communities
      supabase
        .from("payment_transactions")
        .select(PAYMENT_VISIBLE_COLUMNS)
        .eq("teacher_id", session!.user.id)
        .order("created_at", { ascending: false })
        .limit(5),
      getCoachTotals(createAdminClient(), session!.user.id),
    ]);

  // Asked again when needed: this page can load before the layout has finished approving a new coach.
  if (!teacherProfile || !(teacherProfile.approved || (await isCoachApproved(session!.user.id)))) {
    return (
      <EmptyState
        title="Your teacher account is pending approval"
        description="An admin needs to review and approve your account before you can publish lessons or activities. You can still prepare drafts in the meantime."
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-head text-xl font-extrabold">Karibu, {session!.profile.full_name.split(" ")[0]}</h1>
        <p className="text-sm text-ink-soft">Your teaching &amp; earnings overview.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Link href="/teacher/lessons">
          <Card className="flex h-full flex-col gap-1">
            <span aria-hidden="true" className="text-2xl">📘</span>
            <p className="font-semibold">School Subjects</p>
            <p className="text-xs text-ink-faint">Primary &amp; High School</p>
          </Card>
        </Link>
        <Link href="/teacher/activities">
          <Card className="flex h-full flex-col gap-1">
            <span aria-hidden="true" className="text-2xl">🎯</span>
            <p className="font-semibold">Activities</p>
            <p className="text-xs text-ink-faint">Sports, arts, music &amp; more</p>
          </Card>
        </Link>
        <Link href="/teacher/hubs" className="col-span-2 md:col-span-1">
          <Card className="flex h-full items-center gap-3 md:flex-col md:items-start md:gap-1">
            <span aria-hidden="true" className="text-2xl">🤝</span>
            <div className="min-w-0">
              <p className="font-semibold">Hubs &amp; Communities</p>
              <p className="text-xs text-ink-faint">Short courses, clubs, books and videos</p>
            </div>
          </Card>
        </Link>
      </div>

      <Link href="/teacher/revision">
        <Card className="flex items-center gap-3 hover:border-brand-cyan-deep">
          <span aria-hidden="true" className="text-2xl">🧠</span>
          <div className="min-w-0">
            <p className="font-semibold">Revision Centre</p>
            <p className="text-xs text-ink-faint">Practice questions, written answers to check and results</p>
          </div>
        </Card>
      </Link>

      <ProgressNotice role="teacher" userId={session!.user.id} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Card>
          <p className="text-2xl font-extrabold text-[var(--success-text)]">{formatKes(teacherProfile.wallet_balance)}</p>
          <p className="text-xs text-ink-faint">Wallet balance</p>
        </Card>
        <Card>
          <p className="text-2xl font-extrabold">{lessonCount ?? 0}</p>
          <p className="text-xs text-ink-faint">Lessons</p>
        </Card>
        <Card>
          <p className="text-2xl font-extrabold">{activeStudents ?? 0}</p>
          <p className="text-xs text-ink-faint">Active students</p>
        </Card>
        {totals && (
          <>
            <Card>
              <p className="text-2xl font-extrabold">{totals.followers.toLocaleString("en")}</p>
              <p className="text-xs text-ink-faint">Followers</p>
            </Card>
            <Card>
              <p className="flex items-center gap-2 text-2xl font-extrabold">
                {totals.likes.toLocaleString("en")} <Heart filled />
              </p>
              <p className="text-xs text-ink-faint">Likes</p>
            </Card>
          </>
        )}
      </div>

      <ShareProfile coachId={session!.user.id} />

      <details>
        <summary className="keep-words inline-flex min-h-11 cursor-pointer list-none items-center justify-center rounded-full bg-brand-cyan px-5 text-sm font-semibold text-ink transition-colors hover:bg-brand-cyan-deep hover:text-white [&::-webkit-details-marker]:hidden">
          + Add lesson
        </summary>
        <div className="mt-2 flex flex-wrap gap-3">
          <LinkButton href="/teacher/lessons/new" variant="outline" compact>
            <span aria-hidden="true">📘</span> School Subjects
          </LinkButton>
          <LinkButton href="/teacher/activities/new" variant="outline" compact>
            <span aria-hidden="true">🎯</span> Activities
          </LinkButton>
        </div>
      </details>

      <div>
        <h2 className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
          Recent payments
        </h2>
        {recentTx && recentTx.length > 0 ? (
          <div className="flex flex-col gap-2">
            {recentTx.map((t) => (
              <Card key={t.id} className="flex items-center justify-between">
                <p className="text-sm">{kenyaDate(t.created_at)}</p>
                <p className="font-mono text-sm font-semibold">
                  {t.status === "completed" ? `+${formatKes(t.teacher_share)}` : t.status}
                </p>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState title="No payments yet" description="Once a student subscribes and pays, you'll see it here." />
        )}
      </div>
    </div>
  );
}
