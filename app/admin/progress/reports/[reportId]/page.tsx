import { notFound } from "next/navigation";
import { BackLink, NotSetUp } from "@/components/progress/shared";
import { PrintButton } from "@/components/progress/PrintButton";
import { ReportDocument } from "@/components/progress/ReportDocument";
import { getReport, whenSetUp } from "@/lib/progress/queries";

export const dynamic = "force-dynamic";

export default async function AdminReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  const found = await whenSetUp(async () => ({ report: await getReport(reportId) }));
  if (!found) return <NotSetUp />;
  if (!found.report) notFound();

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4">
      <BackLink href="/admin/progress">All reports</BackLink>
      <ReportDocument report={found.report} />
      <PrintButton />
    </div>
  );
}
