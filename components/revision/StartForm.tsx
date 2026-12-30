"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, Field, Select } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { DIFFICULTIES, EXAM, MINUTES_PER_QUESTION, type Difficulty, type Mode } from "@/lib/revision/rules";
import { useStartTest } from "./StartButton";

/** The few choices before a test: subject, level and how many questions. */
export function StartForm({ mode, grade, topicId, subjects, subjectId }: {
  mode: Exclude<Mode, "assessment" | "weak">;
  grade: string;
  topicId?: string;
  subjects: { id: string; name: string; questions: number }[];
  subjectId?: string;
}) {
  const needsSubject = mode === "timed" || mode === "exam";
  const [subject, setSubject] = useState(subjectId ?? (needsSubject ? subjects[0]?.id ?? "" : ""));
  const [difficulty, setDifficulty] = useState("");
  const [count, setCount] = useState(10);
  const { start, pending, error } = useStartTest();
  const minutes = mode === "exam" ? EXAM.minutes : Math.ceil(count * MINUTES_PER_QUESTION);
  return (
    <Card>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          start({ mode, grade, topicId, subjectId: subject || null, difficulty: (difficulty || null) as Difficulty | null, count });
        }}
      >
        {!topicId && (
          <Field label="Subject" htmlFor="subject" hint={!needsSubject && subjects.some((s) => /religious/i.test(s.name)) ? "Mixed tests leave out religious education. Choose CRE or IRE here to practise it." : undefined}>
            <Select id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required={needsSubject}>
              {!needsSubject && <option value="">All subjects mixed</option>}
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Level" htmlFor="difficulty">
          <Select id="difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="">Mixed levels</option>
            {DIFFICULTIES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </Select>
        </Field>
        {mode !== "exam" && (
          <Field label="Number of questions" htmlFor="count" hint="If there are fewer questions ready, you'll get all of them.">
            <Select id="count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </Field>
        )}
        {needsSubject && (
          <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-ink-soft">
            ⏱ Up to {mode === "exam" ? EXAM.questions : count} questions in {minutes} minutes. If there are fewer questions, there is less time too. The clock starts at once, and your test is handed in by itself when time runs out.
          </p>
        )}
        {error && <div role="alert"><ErrorBanner message={error} /></div>}
        <Button type="submit" loading={pending}>{needsSubject ? "Start the clock" : "Start"}</Button>
      </form>
    </Card>
  );
}
