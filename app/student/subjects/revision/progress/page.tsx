import { StartButton } from "@/components/revision/StartButton";
import { NotReady, ProgressView, RevisionHeader } from "@/components/revision/shared";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { getMyProgress } from "@/lib/revision/service";
import { revisionContext, whenReady } from "@/lib/revision/pages";
import { gradeLabel } from "@/lib/education";

export const dynamic = "force-dynamic";
export const metadata = { title: "My practice progress" };
const BASE = "/student/subjects/revision";

export default async function ProgressPage() {
  const { userId, admin } = await revisionContext();
  const p = await whenReady(() => getMyProgress(admin, userId));
  if (!p) return <NotReady title="My progress" />;
  const weakest = p.topics.filter((t) => t.percent < 80).sort((a, b) => a.percent - b.percent)[0];
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <RevisionHeader back={{ href: BASE, label: "Revision & Practice" }} title="My progress" text="How your practice is going. Only you, your enrolled teachers and MTH administrators can see it." />
      {p.tests === 0 ? (
        <EmptyState title="No tests yet" description="Finish your first test and your progress will show here." action={<LinkButton href={BASE}>Start practising</LinkButton>} />
      ) : (
        <>
          {weakest && (
            <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm">Ready to improve? We&apos;ll make a new {gradeLabel(weakest.grade)} test on your weakest topics.</p>
              <StartButton choice={{ mode: "weak", grade: weakest.grade, count: 10 }}>PRACTISE AGAIN</StartButton>
            </Card>
          )}
          <ProgressView p={p} resultHref={(id) => `${BASE}/results/${id}`} />
        </>
      )}
    </div>
  );
}
