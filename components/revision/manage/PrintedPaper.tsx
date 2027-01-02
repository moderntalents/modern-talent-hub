import Image from "next/image";
import { gradeLabel } from "@/lib/education";
import { answerLines, printedOptions, printedPrompt } from "@/lib/revision/paper";
import { assessmentLabel, durationText, type ManagedQuestion } from "@/lib/revision/rules";
import type { AssessmentFull } from "@/lib/revision/service";
import { Figure } from "../Figure";
import { RichText } from "../RichText";

const marksText = (n: number) => `${n} mark${n === 1 ? "" : "s"}`;
const PAGE = '@page { size: A4; margin: 14mm 14mm 18mm; @bottom-center { content: "Page " counter(page) " of " counter(pages); font: 9pt sans-serif; } }';

function Blank({ label, className = "" }: { label: string; className?: string }) {
  return <p className={`flex items-end gap-2 ${className}`}><span className="keep-words shrink-0 font-semibold">{label}:</span><span className="h-6 min-w-0 flex-1 border-b border-ink" /></p>;
}

/** What a student reads and writes on. It never holds an answer. */
function Ask({ q, paperId }: { q: ManagedQuestion; paperId: string }) {
  const options = printedOptions(paperId, q);
  const short = options.every((o) => o.text.length <= 30);
  return (
    <>
      {q.kind === "true_false" && <ul className="flex flex-wrap gap-x-10 gap-y-2">{options.map((o) => <li key={o.letter} className="flex items-center gap-2"><span aria-hidden="true" className="h-4 w-4 rounded-full border border-ink" /><RichText text={o.text} /></li>)}</ul>}
      {q.kind === "multiple_choice" && <ol className={`grid gap-x-8 gap-y-1.5 ${short ? "grid-cols-2" : ""}`}>{options.map((o) => <li key={o.letter} className="flex items-baseline gap-2"><span className="font-semibold">{o.letter}.</span><RichText text={o.text} /></li>)}</ol>}
      {answerLines(q) > 0 && <div aria-hidden="true">{Array.from({ length: answerLines(q) }, (_, i) => <div key={i} className="h-8 border-b border-line" />)}</div>}
    </>
  );
}

/** The answer and how the marks are given, for the teacher. */
function Guide({ q, paperId }: { q: ManagedQuestion; paperId: string }) {
  const right = printedOptions(paperId, q).find((o) => o.correct);
  return (
    <>
      {right && <p><span className="font-semibold">Answer: </span>{q.kind === "multiple_choice" ? <b>{right.letter}. </b> : null}<RichText text={right.text} /></p>}
      {(q.accepted?.length ?? 0) > 0 && <p><span className="font-semibold">Answer: </span>{q.accepted!.map((a, i) => <span key={i}>{i > 0 && " or "}<RichText text={a} /></span>)}</p>}
      {(q.points?.length ?? 0) > 0 && <div><p className="font-semibold">How the marks are given</p><ul className="list-disc pl-5">{q.points!.map((p, i) => <li key={i}><RichText text={p.text} /> ({marksText(p.marks)})</li>)}</ul></div>}
      {q.model_answer && <p><span className="font-semibold">A good answer: </span><RichText text={q.model_answer} /></p>}
      <p className="text-ink-soft"><span className="font-semibold">Why: </span><RichText text={q.explanation} /></p>
    </>
  );
}

export function PrintedPaper({ paper, subject, questions, guide }: { paper: AssessmentFull; subject: string; questions: ManagedQuestion[]; guide: boolean }) {
  const total = questions.reduce((sum, q) => sum + q.marks, 0);
  return (
    <article className="w-full min-w-0 overflow-hidden rounded-[var(--radius-brand)] border border-line bg-surface shadow-[var(--shadow-sm)] print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
      <style>{PAGE}</style>
      <div className="flex h-1.5 [print-color-adjust:exact]" aria-hidden="true"><span className="flex-1 bg-[#00ADEF]" /><span className="flex-1 bg-[#F7941D]" /><span className="flex-1 bg-[#ED1B24]" /></div>
      <div className="flex flex-col gap-5 p-4 text-[15px] leading-relaxed sm:p-6 print:block print:space-y-5 print:px-0 print:py-4 print:text-[11.5pt]">
        <header className="flex items-center gap-3">
          <Image src="/icons/logo-mark.png" alt="Modern Talent Hub" width={340} height={278} loading="eager" className="h-16 w-16 shrink-0 object-contain" />
          <div className="min-w-0">
            <h1 className="font-head text-xl font-extrabold leading-tight">{paper.title}</h1>
            <p className="text-sm">{gradeLabel(paper.grade_code)} · {subject} · {assessmentLabel(paper.kind)}</p>
            <p className="text-sm">{paper.duration_minutes ? `Time: ${durationText(paper.duration_minutes * 60)} · ` : ""}Total: {marksText(total)}</p>
          </div>
        </header>
        {guide ? <p className="rounded-lg border-2 border-ink px-3 py-2 font-semibold">MARKING GUIDE. For teachers only. Also give marks for other correct wording.</p> : (
          <div className="grid grid-cols-2 gap-x-8 gap-y-3"><Blank label="Name" className="col-span-2" /><Blank label="School" className="col-span-2" /><Blank label="Date" /><Blank label={`Marks (out of ${total})`} /></div>
        )}
        {!guide && paper.instructions?.trim() && <p className="whitespace-pre-wrap"><span className="font-semibold">Instructions: </span>{paper.instructions.trim()}</p>}
        <ol className="flex flex-col gap-6 print:block print:space-y-6">
          {questions.map((q, i) => (
            <li key={q.id} className="flex break-inside-avoid gap-3">
              <span className="w-7 shrink-0 font-bold">{i + 1}.</span>
              <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                <div className="flex items-start justify-between gap-4"><p className="min-w-0 font-medium"><RichText text={printedPrompt(q.prompt)} /></p><span className="keep-words shrink-0 text-sm">({marksText(q.marks)})</span></div>
                {q.figure && <div className="print:[zoom:0.75]"><Figure figure={q.figure} /></div>}
                {guide ? <Guide q={q} paperId={paper.id} /> : <Ask q={q} paperId={paper.id} />}
              </div>
            </li>
          ))}
        </ol>
        {paper.kind === "past_paper" && paper.permission_note && <p className="text-xs">Used with permission: {paper.permission_note}</p>}
        <p className="border-t border-line pt-3 text-center text-xs text-ink-faint">{guide ? "End of the marking guide" : "End of the paper"} · Modern Talent Hub</p>
      </div>
    </article>
  );
}
