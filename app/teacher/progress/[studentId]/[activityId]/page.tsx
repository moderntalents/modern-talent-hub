import { notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { BackLink, EntryBody, NotSetUp, ReportLink, SectionTitle } from "@/components/progress/shared";
import { isUuid } from "@/lib/messages/rules";
import { getRoster, listEntries, listReports, whenSetUp } from "@/lib/progress/queries";
import { currentPeriod, formatDay, kenyaToday, officialSkills, periodLabel, periodSlug, writablePeriods } from "@/lib/progress/rules";
import { EntryForm } from "./EntryForm";
import { EntryItem } from "./EntryItem";
import { StartReport } from "./StartReport";

export const dynamic = "force-dynamic";

const NOTES_SHOWN = 100;

export default async function TeacherStudentProgressPage({
  params,
}: {
  params: Promise<{ studentId: string; activityId: string }>;
}) {
  const { studentId, activityId } = await params;
  if (!isUuid(studentId) || !isUuid(activityId)) notFound();
  const session = await getSessionProfile();
  const teacherId = session!.user.id;

  const data = await whenSetUp(() =>
    Promise.all([
      getRoster(teacherId),
      listReports({ teacherId, studentId, activityId }),
      listEntries({ teacherId, studentId, activityId }, NOTES_SHOWN),
    ]),
  );
  if (!data) return <NotSetUp />;
  const [roster, reports, entries] = data;

  const enrolment = roster.find((r) => r.student_id === studentId && r.activity_id === activityId);
  const known = reports[0] ?? entries[0];
  // Not this coach's student, and nothing this coach wrote: looks the same as a student who doesn't exist.
  if (!enrolment && !known) notFound();

  const studentName = enrolment?.student_name ?? known.studentName;
  const activityTitle = enrolment?.activity_title ?? known.activityTitle;
  const base = `/teacher/progress/${studentId}/${activityId}`;
  const today = kenyaToday();
  const skills = [...new Set([...officialSkills(enrolment?.activity_type), ...reports.flatMap((r) => r.ratings.map((x) => x.skill))])];
  const written = new Set(reports.map(periodSlug));

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-2">
        <BackLink href="/teacher/progress">All students</BackLink>
        <h1 className="font-head text-xl font-extrabold">{studentName}</h1>
        <p className="text-sm text-ink-soft">
          {activityTitle}
          {enrolment?.school_name ? ` · ${enrolment.school_name}` : ""}
        </p>
        {!enrolment && <p className="text-sm text-ink-soft">This enrolment has ended, so these records are read-only.</p>}
      </div>

      <section>
        <SectionTitle>Term reports</SectionTitle>
        <div className="flex flex-col gap-2">
          {reports.map((r) => (
            <ReportLink
              key={r.id}
              report={r}
              href={r.status === "draft" && enrolment ? `${base}/report/${periodSlug(r)}` : `/teacher/progress/reports/${r.id}`}
              detail={`Dated ${formatDay(r.reportDate)}`}
              showStatus
            />
          ))}
          {enrolment ? (
            <StartReport
              base={base}
              current={periodSlug(currentPeriod())}
              periods={writablePeriods()
                .filter((p) => !written.has(periodSlug(p)))
                .map((p) => ({ slug: periodSlug(p), label: periodLabel(p) }))}
            />
          ) : (
            reports.length === 0 && <EmptyState title="No term reports" />
          )}
        </div>
      </section>

      {enrolment && (
        <section>
          <SectionTitle>Add a progress note</SectionTitle>
          <Card>
            <EntryForm studentId={studentId} activityId={activityId} today={today} skills={skills} />
          </Card>
        </section>
      )}

      <section>
        <SectionTitle>Progress notes</SectionTitle>
        {entries.length === 0 ? (
          <EmptyState title="No progress notes yet" />
        ) : (
          <ul className="flex flex-col gap-2">
            {entries.map((e) => (
              <li key={e.id}>
                <Card>
                  {enrolment ? (
                    <EntryItem entry={e} studentId={studentId} activityId={activityId} today={today} skills={skills} />
                  ) : (
                    <EntryBody entry={e} />
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
        {entries.length === NOTES_SHOWN && <p className="mt-2 text-xs text-ink-faint">Showing the latest {NOTES_SHOWN} notes.</p>}
      </section>
    </div>
  );
}
