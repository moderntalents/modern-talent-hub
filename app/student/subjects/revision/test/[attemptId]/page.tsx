import { notFound, redirect } from "next/navigation";
import { TestPlayer } from "@/components/revision/TestPlayer";
import { NotReady } from "@/components/revision/shared";
import { getAttempt, submitAttempt } from "@/lib/revision/service";
import { revisionContext, whenReady } from "@/lib/revision/pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Test" };

export default async function TestPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  const { userId, admin } = await revisionContext();
  const data = await whenReady(async () => ({ attempt: await getAttempt(admin, userId, attemptId) }));
  if (!data) return <NotReady title="Test" />;
  const { attempt } = data;
  if (!attempt) notFound();
  const secondsLeft = attempt.deadline_at ? Math.max(0, Math.ceil((Date.parse(attempt.deadline_at) - Date.parse(attempt.now)) / 1000)) : null;
  // Time ran out while the page was closed, or marking was interrupted: finish it now.
  if (attempt.status === "marking" || (attempt.status === "in_progress" && secondsLeft === 0)) await submitAttempt(admin, userId, attemptId);
  if (attempt.status !== "in_progress" || secondsLeft === 0) redirect(`/student/subjects/revision/results/${attemptId}`);
  return <TestPlayer attempt={attempt} secondsLeft={secondsLeft} />;
}
