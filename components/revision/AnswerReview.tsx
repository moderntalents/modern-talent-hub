import { Badge, Card } from "@/components/ui/Card";
import { ORIGIN_LABEL, hasFirstMarks, markText, type AttemptItem, type Outcome } from "@/lib/revision/rules";
import { Figure } from "./Figure";
import { OptionText } from "./OptionText";
import { RichText } from "./RichText";

const OUTCOME: Record<Outcome, { label: string; tone: "success" | "info" | "danger" | "warning" }> = {
  correct: { label: "✓ Correct", tone: "success" },
  partial: { label: "◐ Partly correct", tone: "info" },
  incorrect: { label: "✗ Not correct", tone: "danger" },
  unanswered: { label: "– Not answered", tone: "warning" },
};

/** One marked question: the student's answer, the right answer and why. Only ever used after a test is submitted. */
export function AnswerReview({ item, grade, staff = false, children }: { item: AttemptItem; grade?: string | null; staff?: boolean; children?: React.ReactNode }) {
  const whose = staff ? "The student's" : "Your";
  const { question: q, answer_key: key, response } = item;
  if (!key) return null;
  // Until a teacher has looked, a written answer is not called correct or wrong to the student.
  const first = !staff && hasFirstMarks(item);
  const o = first || item.needs_review ? ({ label: staff ? "Waiting for a teacher" : "First marks", tone: "info" } as const) : OUTCOME[item.outcome ?? "unanswered"];
  const chosen = response && "option" in response ? response.option : null;
  const text = response && "text" in response ? response.text : "";
  return (
    <Card className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-head text-sm font-bold">Question {item.position}</h3>
        <div className="flex gap-1.5"><Badge tone={o.tone}>{o.label}</Badge><Badge>{markText(item.marks_awarded)} / {item.marks}</Badge></div>
      </div>
      <p className="font-medium"><RichText text={q.prompt} /></p>
      <Figure figure={q.figure} />
      {q.options ? (
        <ul className="flex flex-col gap-1.5">
          {q.options.map((x) => {
            const right = x.id === key.option;
            const mine = x.id === chosen;
            return (
              <li key={x.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm ${right ? "border-[var(--success)] bg-success-tint text-[var(--success-text)]" : mine ? "border-[var(--red-deep)] bg-[var(--danger-tint)] text-[var(--danger-text)]" : "border-line"}`}>
                <span className="min-w-0"><OptionText text={x.text} grade={grade} /></span>
                {(right || mine) && <span className="keep-words text-xs font-semibold">{right ? (mine ? `✓ ${whose} answer, correct` : "✓ Correct answer") : `✗ ${whose} answer`}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <p className="whitespace-pre-wrap"><span className="font-semibold">{whose} answer: </span>{text || "No answer"}</p>
          {q.kind === "fill_blank" ? (
            <p><span className="font-semibold">Correct answer: </span><RichText text={key.accepted[0] ?? ""} /></p>
          ) : (
            <>
              {key.model_answer && <p><span className="font-semibold">A good answer: </span><RichText text={key.model_answer} /></p>}
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-cyan-deep">How the marks are given</summary>
                <ul className="list-disc pl-5">{key.points.map((p, i) => <li key={i}>{p.text} ({p.marks})</li>)}</ul>
              </details>
              {first && <p className="text-sm text-ink-soft">These are first marks. The computer looks for key words, so it can make mistakes. Compare your answer with the good answer above.{item.needs_review ? " A teacher may check it later, and your result will update." : ""}</p>}
            </>
          )}
        </div>
      )}
      {item.feedback && <p className="whitespace-pre-wrap rounded-xl bg-surface-2 px-3 py-2 text-sm"><span className="font-semibold">{!item.marked_by_teacher ? "Feedback: " : staff ? "Teacher's feedback: " : "Your teacher's feedback: "}</span>{item.feedback}</p>}
      <p className="rounded-xl bg-[var(--info-tint)] px-3 py-2 text-sm text-[var(--info-text)]"><span className="font-semibold">Why: </span><RichText text={key.explanation} /></p>
      {key.common_mistake && item.outcome !== "correct" && <p className="text-sm text-ink-soft"><span className="font-semibold">Watch out: </span><RichText text={key.common_mistake} /></p>}
      <p className="text-xs text-ink-faint">{q.topic} · {ORIGIN_LABEL[q.origin]}{q.source ? `: ${q.source}` : ""}</p>
      {children}
    </Card>
  );
}
