import { notFound } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { BackLink, NotSetUp } from "@/components/progress/shared";
import { PrintButton } from "@/components/progress/PrintButton";
import { ReportDocument } from "@/components/progress/ReportDocument";
import { getReport, getRoster, whenSetUp } from "@/lib/progress/queries";
import { parsePeriod, periodSlug } from "@/lib/progress/rules";
import { ReopenButton } from "./ReopenButton";

export const dynamic = "force-dynamic";

// Row-level security returns a report only to the coach who wrote it.
export default async function TeacherReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  const session = await getSessionProfile();
  const data = await whenSetUp(() => Promise.all([getReport(reportId), getRoster(session!.user.id)]));
  if (!data) return <NotSetUp />;
  const [report, roster] = data;
  if (!report) notFound();

  const base = report.activityId ? `/teacher/progress/${report.studentId}/${report.activityId}` : "/teacher/progress";
  // Correcting needs a current enrolment, and a term the editor still opens (this year or last year).
  const canReopen =
    report.status === "published" &&
    parsePeriod(periodSlug(report)) !== null &&
    roster.some((r) => r.student_id === report.studentId && r.activity_id === report.activityId);

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4">
      <BackLink href={base}>{report.activityId ? report.studentName : "All students"}</BackLink>
      <ReportDocument report={report} />
      <div className="flex flex-wrap items-start gap-3 print:hidden">
        <PrintButton />
        {canReopen && <ReopenButton reportId={report.id} editHref={`${base}/report/${periodSlug(report)}`} />}
      </div>
    </div>
  );
}
