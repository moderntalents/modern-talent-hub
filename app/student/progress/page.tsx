import { getSessionProfile } from "@/lib/auth";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { BackLink, EntryBody, NotSetUp, ReportLink, SectionTitle } from "@/components/progress/shared";
import { listEntries, listMarkedAssignments, listReports, whenSetUp } from "@/lib/progress/queries";

export const dynamic = "force-dynamic";

const NOTES_SHOWN = 50;

export default async function StudentProgressPage() {
  const session = await getSessionProfile();
  const studentId = session!.user.id;
  const [records, marked] = await Promise.all([
    whenSetUp(() => Promise.all([listReports({ studentId, status: "published" }), listEntries({ studentId }, NOTES_SHOWN)])),
    listMarkedAssignments(studentId),
  ]);
  const [reports, entries] = records ?? [[], []];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-2">
        <BackLink href="/student">Home</BackLink>
        <h1 className="font-head text-xl font-extrabold">My progress</h1>
        <p className="text-sm text-ink-soft">Term reports and notes from your coaches.</p>
      </div>

      {records ? (
        <>
          <section>
            <SectionTitle>Term reports</SectionTitle>
            {reports.length === 0 ? (
              <EmptyState title="No term reports yet" description="Your report appears here when your coach publishes it." />
            ) : (
              <div className="flex flex-col gap-2">
                {reports.map((r) => (
                  <ReportLink
                    key={r.id}
                    report={r}
                    href={`/student/progress/reports/${r.id}`}
                    detail={`${r.activityTitle} · ${r.coachName}`}
                  />
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionTitle>Notes from my coaches</SectionTitle>
            {entries.length === 0 ? (
              <EmptyState title="No progress notes yet" />
            ) : (
              <ul className="flex flex-col gap-2">
                {entries.map((e) => (
                  <li key={e.id}>
                    <Card>
                      <EntryBody entry={e} byline={`${e.activityTitle} · ${e.coachName}`} />
                    </Card>
                  </li>
                ))}
              </ul>
            )}
            {entries.length === NOTES_SHOWN && (
              <p className="mt-2 text-xs text-ink-faint">Showing the latest {NOTES_SHOWN} notes.</p>
            )}
          </section>
        </>
      ) : (
        <NotSetUp />
      )}

      {marked.length > 0 && (
        <section>
          <SectionTitle>Marked assignments</SectionTitle>
          <ul className="flex flex-col gap-2">
            {marked.map((m) => (
              <li key={m.id}>
                <Card className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{m.title}</p>
                    {m.lessonTitle && <p className="text-xs text-ink-faint">{m.lessonTitle}</p>}
                    {m.feedback && <p className="mt-1 whitespace-pre-wrap text-sm text-ink-soft">{m.feedback}</p>}
                  </div>
                  <p className="keep-words shrink-0 text-sm font-semibold">
                    {m.grade} / {m.maxScore}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
