import { notFound } from "next/navigation";
import { BackLink, NotSetUp } from "@/components/progress/shared";
import { PrintButton } from "@/components/progress/PrintButton";
import { ReportDocument } from "@/components/progress/ReportDocument";
import { getReport, whenSetUp } from "@/lib/progress/queries";

export const dynamic = "force-dynamic";

// Row-level security returns a report only to the student it is about, and only once it is published.
export default async function StudentReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  const found = await whenSetUp(async () => ({ report: await getReport(reportId) }));
  if (!found) return <NotSetUp />;
  if (!found.report) notFound();

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4">
      <BackLink href="/student/progress">My progress</BackLink>
      <ReportDocument report={found.report} />
      <PrintButton />
    </div>
  );
}
