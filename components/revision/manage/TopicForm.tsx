"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, Field, Input, Select, Textarea } from "@/components/ui/Card";
import { GRADE_OPTIONS, levelForGrade } from "@/lib/education";
import { saveTopic } from "@/lib/revision/actions";
import { Notice } from "./Notice";
import { useAction } from "./useAction";

export type SubjectChoice = { id: string; name: string; level: string };

export function TopicForm({ subjects, grade: firstGrade, subjectId }: { subjects: SubjectChoice[]; grade?: string; subjectId?: string }) {
  const { run, pending, message } = useAction();
  const [grade, setGrade] = useState(firstGrade ?? "G4");
  const [subject, setSubject] = useState(subjectId ?? "");
  const [f, setF] = useState({ strand: "", subStrand: "", topic: "", outcomes: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const choices = subjects.filter((s) => s.level === levelForGrade(grade));
  return (
    <Card>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => saveTopic({ subjectId: subject, grade, ...f, outcomes: f.outcomes.split("\n") }), "Topic saved."); }}>
        <Field label="Grade" htmlFor="t-grade"><Select id="t-grade" value={grade} onChange={(e) => { setGrade(e.target.value); setSubject(""); }}>{GRADE_OPTIONS.filter((g) => g.code.startsWith("G")).map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}</Select></Field>
        <Field label="Subject" htmlFor="t-subject"><Select id="t-subject" required value={choices.some((s) => s.id === subject) ? subject : ""} onChange={(e) => setSubject(e.target.value)}><option value="" disabled>Choose a subject</option>{choices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="Strand" htmlFor="t-strand"><Input id="t-strand" required maxLength={120} value={f.strand} onChange={set("strand")} /></Field>
        <Field label="Sub-strand" htmlFor="t-sub"><Input id="t-sub" required maxLength={120} value={f.subStrand} onChange={set("subStrand")} /></Field>
        <Field label="Topic" htmlFor="t-topic"><Input id="t-topic" required maxLength={120} value={f.topic} onChange={set("topic")} /></Field>
        <Field label="Learning outcomes" htmlFor="t-out" hint="One on each line, in your own words."><Textarea id="t-out" value={f.outcomes} onChange={set("outcomes")} /></Field>
        <div className="flex flex-col gap-3 sm:col-span-2"><Button type="submit" loading={pending} className="self-start">Save topic</Button><Notice message={message} /></div>
      </form>
    </Card>
  );
}
