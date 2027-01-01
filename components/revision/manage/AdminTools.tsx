"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, Field, Select } from "@/components/ui/Card";
import { gradeLabel } from "@/lib/education";
import { addStarterQuestions, setQuestionAccess, writeAiQuestions } from "@/lib/revision/actions";
import type { EditorRow } from "@/lib/revision/service";
import { DIFFICULTIES, KINDS, type Difficulty, type ManagedTopic, type QuestionKind } from "@/lib/revision/rules";
import { Notice } from "./Notice";
import { useAction } from "./useAction";

export function StarterButton() {
  const { run, pending, message } = useAction();
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-head text-base font-bold">Starter questions</h2>
        <p className="text-sm text-ink-soft">Adds the ready-written questions to the review list. On the live website it adds only the questions that were approved on the practice site first. They were written by AI, and students see none of them until they are approved here too. Pressing it again adds only what is missing.</p>
      </div>
      <Button type="button" loading={pending} className="self-start" onClick={() => run(addStarterQuestions, (r) => `${r.added} questions added to the review list${r.skipped ? `. ${r.skipped} were left out: already there, or MTH does not have that subject` : ""}.`)}>Add starter questions</Button>
      <Notice message={message} />
    </Card>
  );
}

export function EditorAccess({ teachers }: { teachers: EditorRow[] }) {
  const { run, pending, message } = useAction();
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-head text-base font-bold">Who may manage questions</h2>
        <p className="text-sm text-ink-soft">These teachers can write questions, make papers and approve another teacher&apos;s questions. Only administrators can approve AI-written or official ones.</p>
      </div>
      {teachers.length === 0 && <p className="text-sm text-ink-faint">There are no approved teachers yet.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {teachers.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0"><p className="text-sm font-semibold">{t.name}</p>{t.specialty && <p className="text-xs text-ink-faint">{t.specialty}</p>}</div>
            <Button type="button" compact variant={t.on ? "danger" : "outline"} disabled={pending} aria-label={`${t.on ? "Remove question access from" : "Give question access to"} ${t.name}`}
              onClick={() => run(() => setQuestionAccess(t.id, !t.on), t.on ? `${t.name} can no longer manage questions.` : `${t.name} can now manage questions.`)}>
              {t.on ? "Remove" : "Give access"}
            </Button>
          </li>
        ))}
      </ul>
      <Notice message={message} />
    </Card>
  );
}

export function AiWriter({ on, topics, automatic }: { on: boolean; topics: ManagedTopic[]; automatic: boolean }) {
  const { run, pending, message } = useAction();
  const [topic, setTopic] = useState("");
  const [kind, setKind] = useState<QuestionKind>("multiple_choice");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [count, setCount] = useState(5);
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-head text-base font-bold">AI question writer</h2>
        <p className="text-sm text-ink-soft">
          {on ? `Writes new questions for a topic and checks them a second time. ${automatic ? "Automatic approval is on, so those that pass every check go straight to students." : "They go to the review list, never straight to students."} Each use costs a little money.`
            : "Switched off. The Revision Centre works without it. To use it later, MTH needs a paid Claude API key, saved in Vercel."}
        </p>
      </div>
      {on && (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run(() => writeAiQuestions({ topicId: topic, kind, difficulty, count }), (r) => `${r.added} questions added${r.approved ? `, ${r.approved} of them approved automatically` : " to the review list"}.`); }}>
          <Field label="Topic" htmlFor="ai-topic">
            <Select id="ai-topic" required value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="" disabled>Choose a topic</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{gradeLabel(t.grade_code)} · {t.subject} · {t.name}</option>)}
            </Select>
          </Field>
          <Field label="Kind" htmlFor="ai-kind"><Select id="ai-kind" value={kind} onChange={(e) => setKind(e.target.value as QuestionKind)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select></Field>
          <Field label="Level" htmlFor="ai-level"><Select id="ai-level" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>{DIFFICULTIES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</Select></Field>
          <Field label="How many" htmlFor="ai-count"><Select id="ai-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>{[3, 5, 10].map((n) => <option key={n}>{n}</option>)}</Select></Field>
          <Button type="submit" loading={pending} className="sm:col-span-2">{pending ? "Writing and checking… this can take a few minutes" : "Write questions"}</Button>
        </form>
      )}
      <Notice message={message} />
    </Card>
  );
}
