"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, Field, Input, Textarea } from "@/components/ui/Card";
import { gradeLabel } from "@/lib/education";
import { markWrittenAnswer } from "@/lib/revision/actions";
import type { MarkingRow } from "@/lib/revision/service";
import { Figure } from "../Figure";
import { RichText } from "../RichText";
import { Notice } from "./Notice";
import { useAction } from "./useAction";

export function MarkingCard({ row }: { row: MarkingRow }) {
  const { run, pending, message } = useAction();
  const [marks, setMarks] = useState(String(Number(row.marks_awarded)));
  const [feedback, setFeedback] = useState(row.feedback ?? "");
  return (
    <Card className="flex min-w-0 flex-col gap-3 text-sm">
      <p className="text-xs text-ink-faint">{gradeLabel(row.grade_code)} · {row.question.subject} · {row.question.topic} · {row.student_name ?? "A student (name hidden)"}</p>
      <p className="text-base font-medium"><RichText text={row.question.prompt} /></p>
      <Figure figure={row.question.figure} />
      <div className="rounded-xl bg-surface-2 p-3"><p className="font-semibold">The student&apos;s answer</p><p className="whitespace-pre-wrap">{row.response?.text}</p></div>
      {row.why && <p className="rounded-xl border border-line p-3"><span className="font-semibold">Why it is here: </span>{row.why}</p>}
      <div><p className="font-semibold">Marking guide</p><ul className="list-disc pl-5">{row.answer_key.points.map((p, i) => <li key={i}>{p.text} ({p.marks})</li>)}</ul></div>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(() => markWrittenAnswer(row.id, Number(marks), feedback), "Marked. The student's result has been updated."); }}>
        <Field label={`Marks out of ${row.marks}`} htmlFor={`m-${row.id}`} hint="The number here is the computer's first estimate."><Input id={`m-${row.id}`} type="number" min={0} max={row.marks} step={0.5} required value={marks} onChange={(e) => setMarks(e.target.value)} className="max-w-28" /></Field>
        <Field label="Feedback for the student" htmlFor={`f-${row.id}`}><Textarea id={`f-${row.id}`} value={feedback} maxLength={2000} onChange={(e) => setFeedback(e.target.value)} /></Field>
        <Button type="submit" loading={pending} className="self-start">Save marks</Button>
        <Notice message={message} />
      </form>
    </Card>
  );
}
