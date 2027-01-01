import { notFound, redirect } from "next/navigation";
import { AnswerReview } from "@/components/revision/AnswerReview";
import { StartButton } from "@/components/revision/StartButton";
import { NotReady, RevisionHeader, Stat, dayText } from "@/components/revision/shared";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { getAttempt } from "@/lib/revision/service";
import { revisionContext, whenReady } from "@/lib/revision/pages";
import { hasFirstMarks, durationText, encouragement, littleResult, markText, percentOf } from "@/lib/revision/rules";
import { isReligious } from "@/lib/revision/faith";
import { LITTLE_COUNT, isLittleGrade } from "@/lib/revision/speech";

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
  if (isLittleGrade(a.grade_code)) {
    const r = littleResult(Number(a.correct_count), a.items.length, a.items[0]?.question.subject);
    // CRE and IRE share a subject here, so playing again stays on the same topic.
    const religious = a.items.some((i) => isReligious(i.question.subject));
    return (
      <div className="flex min-w-0 flex-col gap-5">
        <RevisionHeader back={{ href: `${BASE}?grade=${a.grade_code}`, label: "Revision & Practice" }} title={r.title} />
        <Card className="flex flex-col items-center gap-3 text-center">
          <p role="img" aria-label={`${r.stars} star${r.stars === 1 ? "" : "s"}`} className="text-5xl leading-tight tracking-wide">{"⭐".repeat(r.stars)}</p>
          <p className="font-head text-lg font-extrabold">You have {r.stars} star{r.stars === 1 ? "" : "s"}!</p>
          <p className="text-sm text-ink-soft">One star for each right answer, and one for finishing.</p>
        </Card>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          {(!religious || a.topic_id) && <StartButton choice={religious ? { mode: "topic", grade: a.grade_code, topicId: a.topic_id, count: LITTLE_COUNT } : { mode: "quick", grade: a.grade_code, subjectId: a.subject_id, count: LITTLE_COUNT }} className="w-full sm:w-auto">▶️ Play again</StartButton>}
          <LinkButton variant="outline" href={`${BASE}?grade=${a.grade_code}`}>Choose something else</LinkButton>
        </div>
        <Card className="flex flex-col gap-1"><h2 className="text-sm font-semibold">For the grown-up</h2><p className="text-sm text-ink-soft">{r.tip}</p></Card>
        <details className="min-w-0">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-cyan-deep">Look at the answers together</summary>
          <div className="mt-2 flex flex-col gap-3">{a.items.map((i) => <AnswerReview key={i.position} item={i} grade={a.grade_code} />)}</div>
        </details>
      </div>
    );
  }
  const percent = percentOf(a.marks_obtained, a.total_marks);
  const first = a.items.filter(hasFirstMarks).length;
  const praise = a.review_count > 0 ? { title: "Well done for finishing! 👍", text: "These are first marks. Compare your written answers with the good answers below." } : encouragement(percent);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <RevisionHeader back={{ href: `${BASE}/results`, label: "My results" }} title={a.title} text={`${dayText(a.submitted_at!)}${a.auto_submitted ? " · handed in by the clock" : ""}`} />
      <Card className="flex flex-col items-center gap-2 text-center">
        <p className="font-head text-5xl font-extrabold">{percent}%</p>
        <p className="text-sm font-semibold">{markText(a.marks_obtained)} out of {a.total_marks} marks</p>
        <p className="font-head text-lg font-extrabold">{praise.title}</p>
        <p className="max-w-md text-sm text-ink-soft">{praise.text}</p>
        {first > 0 && a.review_count === 0 && <p className="text-xs text-ink-faint">{first} written answer{first === 1 ? " has" : "s have"} first marks. Compare {first === 1 ? "it" : "them"} with the good answer{first === 1 ? "" : "s"} below.</p>}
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
