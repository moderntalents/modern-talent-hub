import Link from "next/link";
import { getSessionProfile } from "@/lib/auth";
import { Badge, Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { NotSetUp, SectionTitle } from "@/components/progress/shared";
import { getRoster, listEntries, listReports, whenSetUp } from "@/lib/progress/queries";
import { currentPeriod, formatDay, periodLabel } from "@/lib/progress/rules";

export const dynamic = "force-dynamic";

const pairKey = (studentId: string, activityId: string) => `${studentId}/${activityId}`;

export default async function TeacherProgressPage() {
  const session = await getSessionProfile();
  const teacherId = session!.user.id;
  const period = currentPeriod();

  const data = await whenSetUp(() =>
    Promise.all([getRoster(teacherId), listReports({ teacherId }, { from: 0, size: 1000 }), listEntries({ teacherId }, 1000)]),
  );

  if (!data) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="font-head text-xl font-extrabold">Student progress</h1>
        <NotSetUp />
      </div>
    );
  }
  const [roster, reports, entries] = data;

  // Both lists are newest first, so the first one seen for a student and activity is the latest.
  const lastNote = new Map<string, string>();
  const past = new Map<string, { name: string; activity: string }>();
  const current = new Set(roster.map((r) => pairKey(r.student_id, r.activity_id)));
  for (const e of entries) {
    if (!e.activityId) continue;
    const key = pairKey(e.studentId, e.activityId);
    if (!lastNote.has(key)) lastNote.set(key, e.date);
    if (!current.has(key)) past.set(key, { name: e.studentName, activity: e.activityTitle });
  }
  const thisTerm = new Map<string, "draft" | "published">();
  for (const r of reports) {
    if (!r.activityId) continue;
    const key = pairKey(r.studentId, r.activityId);
    if (r.year === period.year && r.term === period.term) thisTerm.set(key, r.status);
    if (!current.has(key)) past.set(key, { name: r.studentName, activity: r.activityTitle });
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <h1 className="font-head text-xl font-extrabold">Student progress</h1>
        <p className="text-sm text-ink-soft">Record progress and write term reports for the students enrolled in your activities.</p>
      </div>

      <section>
        <SectionTitle>My students ({roster.length})</SectionTitle>
        {roster.length === 0 ? (
          <EmptyState title="No students enrolled yet" description="When a student enrols in one of your activities, they appear here." />
        ) : (
          <ul className="flex flex-col gap-2">
            {roster.map((r) => {
              const key = pairKey(r.student_id, r.activity_id);
              const status = thisTerm.get(key);
              const noted = lastNote.get(key);
              return (
                <li key={key}>
                  <Link href={`/teacher/progress/${key}`} className="block">
                    <Card className="flex flex-col gap-2 hover:border-brand-cyan-deep sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{r.student_name}</p>
                        <p className="text-xs text-ink-faint">
                          {r.activity_title} · {noted ? `Last note ${formatDay(noted)}` : "No notes yet"}
                        </p>
                      </div>
                      <div className="sm:shrink-0">
                        <Badge tone={status === "published" ? "success" : status === "draft" ? "warning" : "info"}>
                          {periodLabel(period)}: {status ?? "no report"}
                        </Badge>
                      </div>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {past.size > 0 && (
        <section>
          <SectionTitle>Past students</SectionTitle>
          <p className="mb-2 text-xs text-ink-faint">Their enrolment has ended. You can still read what you wrote, but not change it.</p>
          <ul className="flex flex-col gap-2">
            {[...past].map(([key, p]) => (
              <li key={key}>
                <Link href={`/teacher/progress/${key}`} className="block">
                  <Card className="hover:border-brand-cyan-deep">
                    <p className="text-sm font-semibold">{p.name}</p>
                    <p className="text-xs text-ink-faint">{p.activity}</p>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
