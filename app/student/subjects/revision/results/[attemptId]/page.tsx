import { notFound, redirect } from "next/navigation";
import { AnswerReview } from "@/components/revision/AnswerReview";
import { StartButton } from "@/components/revision/StartButton";
import { NotReady, RevisionHeader, Stat, dayText } from "@/components/revision/shared";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { getAttempt } from "@/lib/revision/service";
import { revisionContext, whenReady } from "@/lib/revision/pages";
import { durationText, encouragement, markText, percentOf } from "@/lib/revision/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your result" };
const BASE = "/student/subjects/revision";

export default async function ResultPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  const { userId, admin } = await revisionContext();
  const data = await whenReady(async () => ({ attempt: await getAttempt(admin, userId, attemptId) }));
  if (!data) return <NotReady title="Your result" />;
  const a = data.attempt;
  if (!a) notFound();
  if (a.status !== "submitted") redirect(`${BASE}/test/${a.id}`);
  const percent = percentOf(a.marks_obtained, a.total_marks);
  const praise = a.review_count > 0 ? { title: "Well done for finishing! 👍", text: "These are first marks. Compare your written answers with the good answers below." } : encouragement(percent);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <RevisionHeader back={{ href: `${BASE}/results`, label: "My results" }} title={a.title} text={`${dayText(a.submitted_at!)}${a.auto_submitted ? " · handed in by the clock" : ""}`} />
      <Card className="flex flex-col items-center gap-2 text-center">
        <p className="font-head text-5xl font-extrabold">{percent}%</p>
        <p className="text-sm font-semibold">{markText(a.marks_obtained)} out of {a.total_marks} marks</p>
        <p className="font-head text-lg font-extrabold">{praise.title}</p>
        <p className="max-w-md text-sm text-ink-soft">{praise.text}</p>
        {a.review_count > 0 && <p className="text-xs text-ink-faint">{a.review_count} written answer{a.review_count === 1 ? " has" : "s have"} first marks. A teacher may check {a.review_count === 1 ? "it" : "them"} later, and your result will update.</p>}
      </Card>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat value={a.correct_count} label="Correct" />
        <Stat value={Number(a.incorrect_count) + Number(a.partial_count)} label={a.partial_count ? `Not fully correct (${a.partial_count} partly)` : "Incorrect"} />
        <Stat value={a.unanswered_count} label="Unanswered" />
        <Stat value={durationText(a.seconds_taken)} label="Time taken" />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <StartButton choice={{ mode: "weak", grade: a.grade_code, subjectId: a.subject_id, count: 10 }} className="w-full sm:w-auto">PRACTISE AGAIN</StartButton>
        <LinkButton variant="outline" href={`${BASE}/progress`}>My progress</LinkButton>
        <LinkButton variant="outline" href={`${BASE}?grade=${a.grade_code}`}>Choose something else</LinkButton>
      </div>
      <p className="-mt-2 text-xs text-ink-faint">Practise Again makes a new test that starts with the topics you find hardest.</p>
      <section className="flex flex-col gap-3">
        <h2 className="font-head text-lg font-extrabold">Every question explained</h2>
        {a.items.map((i) => <AnswerReview key={i.position} item={i} />)}
      </section>
    </div>
  );
}
