"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Card";
import { markWrittenAnswer } from "@/lib/revision/actions";
import { markText } from "@/lib/revision/rules";
import { Notice } from "./Notice";
import { useAction } from "./useAction";

/** Correcting the marks of one answer in a finished test. The student's result and progress are worked out again. */
export function ChangeMarks({ id, marks, given, feedback: first }: { id: string; marks: number; given: number; feedback: string | null }) {
  const { run, pending, message } = useAction();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(markText(given));
  const [feedback, setFeedback] = useState(first ?? "");
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      {!open ? (
        <Button type="button" compact variant="outline" className="self-start" onClick={() => setOpen(true)}>Change marks</Button>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(() => markWrittenAnswer(id, Number(value), feedback), "Marks saved. The student's result has been updated."); }}>
          <Field label={`Marks out of ${marks}`} htmlFor={`c-${id}`}><Input id={`c-${id}`} type="number" min={0} max={marks} step={0.5} required value={value} onChange={(e) => setValue(e.target.value)} className="max-w-28" /></Field>
          <Field label="Message for the student" htmlFor={`cf-${id}`} hint="Say why the marks changed."><Textarea id={`cf-${id}`} value={feedback} maxLength={2000} onChange={(e) => setFeedback(e.target.value)} /></Field>
          <div className="flex gap-2"><Button type="submit" compact loading={pending}>Save marks</Button><Button type="button" compact variant="ghost" onClick={() => setOpen(false)}>Close</Button></div>
        </form>
      )}
      <Notice message={message} />
    </div>
  );
}
