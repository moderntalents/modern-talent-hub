"use client";

import { useState } from "react";
import { Card, Field, Select } from "@/components/ui/Card";
import { GRADE_OPTIONS, levelForGrade } from "@/lib/education";
import type { SubjectChoice } from "./TopicForm";

/** Choosing the grade and subject of a new paper. Only subjects taught in that grade are offered. */
export function NewPaperForm({ subjects, base }: { subjects: SubjectChoice[]; base: string }) {
  const [grade, setGrade] = useState("G4");
  const [subject, setSubject] = useState("");
  const choices = subjects.filter((s) => s.level === levelForGrade(grade));
  return (
    <Card>
      <form action={`${base}/papers/new`} className="grid gap-3 sm:grid-cols-3">
        <Field label="Grade" htmlFor="grade"><Select id="grade" name="grade" value={grade} onChange={(e) => setGrade(e.target.value)}>{GRADE_OPTIONS.filter((g) => g.code.startsWith("G")).map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}</Select></Field>
        <Field label="Subject" htmlFor="subject"><Select id="subject" name="subject" required value={choices.some((s) => s.id === subject) ? subject : ""} onChange={(e) => setSubject(e.target.value)}><option value="" disabled>Choose a subject</option>{choices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <button type="submit" className="keep-words min-h-11 self-end rounded-full bg-brand-cyan px-5 text-sm font-semibold text-ink hover:bg-brand-cyan-deep hover:text-white">+ New paper</button>
      </form>
    </Card>
  );
}
