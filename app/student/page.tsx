import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProgressNotice } from "@/components/progress/ProgressNotice";
import { normalizeSearch } from "@/lib/directory/rules";
import { CoachBrowser } from "@/components/directory/CoachBrowser";
import { getActiveEnrolments } from "@/lib/active-enrolments";
import { getActiveHubs } from "@/lib/hubs/service";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function StudentHome({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const sp = await searchParams;
  const query = normalizeSearch(Array.isArray(sp.q) ? sp.q[0] : sp.q);
  const session = await getSessionProfile();
  const supabase = await createClient();

  const [own, hubs] = await Promise.all([getActiveEnrolments(supabase, session!.user.id), getActiveHubs(createAdminClient(), session!.user.id)]);
  const enrolments = [...own, ...hubs];

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <h1 className="font-head text-xl font-extrabold">
          Vizuri sana, {session!.profile.full_name.split(" ")[0]}! 👋
        </h1>
        <p className="text-sm text-ink-soft">Your learning &amp; activities in one place.</p>
      </div>

      <ProgressNotice role="student" userId={session!.user.id} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Link href="/student/subjects">
          <Card className="flex flex-col gap-1">
            <span className="text-2xl">📘</span>
            <p className="font-semibold">School Subjects</p>
            <p className="text-xs text-ink-faint">Primary &amp; High School</p>
          </Card>
        </Link>
        <Link href="/student/marketplace">
          <Card className="flex flex-col gap-1">
            <span className="text-2xl">🎯</span>
            <p className="font-semibold">Activities</p>
            <p className="text-xs text-ink-faint">Sports, arts, music &amp; more</p>
          </Card>
        </Link>
        <Link href="/student/hubs" className="col-span-2 md:col-span-1">
          <Card className="flex h-full items-center gap-3 md:flex-col md:items-start md:gap-1">
            <span aria-hidden="true" className="text-2xl">🤝</span>
            <div className="min-w-0">
              <p className="font-semibold">Hubs &amp; Communities</p>
              <p className="text-xs text-ink-faint">Short courses, clubs, books and videos</p>
            </div>
          </Card>
        </Link>
        <Link href="/student/games" className="col-span-2 md:col-span-3">
          <Card className="flex items-center gap-3">
            <span aria-hidden="true" className="text-2xl">🎮</span>
            <div className="min-w-0">
              <p className="font-semibold">Games</p>
              <p className="text-xs text-ink-faint">Chess and Ludo with friends, always free</p>
            </div>
          </Card>
        </Link>
        <Link href="/student/progress" className="col-span-2 md:col-span-3">
          <Card className="flex items-center gap-3">
            <span className="text-2xl">📈</span>
            <div className="min-w-0">
              <p className="font-semibold">My Progress</p>
              <p className="text-xs text-ink-faint">Term reports and notes from your coaches</p>
            </div>
          </Card>
        </Link>
      </div>

      <section aria-labelledby="find-coach-heading" className="flex min-w-0 flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 id="find-coach-heading" className="font-head text-lg font-extrabold">
              Find Your Teacher or Coach
            </h2>
            <p className="text-sm text-ink-soft">Meet the people who teach on Modern Talent Hub.</p>
          </div>
          <Link href="/student/teachers" className="shrink-0 text-sm font-semibold text-brand-cyan-deep">
            See all
          </Link>
        </div>
        <CoachBrowser studentId={session!.user.id} query={query} pageSize={6} basePath="/student" searchOnly />
      </section>

      <div>
        <h2 className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
          Active enrolments
        </h2>
        {enrolments.length > 0 ? (
          <div className="flex flex-col gap-2">
            {enrolments.map((e) => {
              const card = (
                <Card className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words">{e.title}</p>
                    {e.note && <p className="text-xs text-ink-faint">{e.note}</p>}
                  </div>
                  {e.href && (
                    <span aria-hidden="true" className="shrink-0 text-ink-faint">
                      →
                    </span>
                  )}
                </Card>
              );
              return e.href ? (
                <Link key={e.id} href={e.href}>
                  {card}
                </Link>
              ) : (
                <div key={e.id}>{card}</div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No active enrolments yet"
            description="Browse Activities to subscribe to a teacher's sports, arts or music activity."
          />
        )}
      </div>
    </div>
  );
}
