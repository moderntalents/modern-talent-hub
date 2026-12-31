"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card, Field, Input, Select, Textarea } from "@/components/ui/Card";
import { gradeLabel } from "@/lib/education";
import { createClient } from "@/lib/supabase/client";
import { checkQuestionImage, prepareQuestionImage, saveQuestion } from "@/lib/revision/actions";
import { IMAGE_BUCKET, isFigure, type Figure } from "@/lib/revision/figures";
import { DIFFICULTIES, KINDS, type Difficulty, type ManagedQuestion, type ManagedTopic, type QuestionData, type QuestionKind } from "@/lib/revision/rules";
import { Notice } from "./Notice";
import { QuestionBody } from "./QuestionView";
import { useAction } from "./useAction";

type Point = { text: string; keywords: string; marks: number };
const blankOptions = (kind: QuestionKind) => (kind === "true_false" ? ["True", "False"] : ["", "", "", ""]);
const tableText = (f: Figure | null) => (f?.type === "table" ? [f.headers, ...f.rows].map((r) => r.join(" | ")).join("\n") : "");

export function QuestionEditor({ question, topics, base, admin, topicId }: { question: ManagedQuestion | null; topics: ManagedTopic[]; base: string; admin: boolean; topicId?: string }) {
  const router = useRouter();
  const { run, pending, message } = useAction();
  const [topic, setTopic] = useState(question?.topic_id ?? topicId ?? "");
  const [kind, setKind] = useState<QuestionKind>(question?.kind ?? "multiple_choice");
  const [difficulty, setDifficulty] = useState<Difficulty>(question?.difficulty ?? "easy");
  const [marks, setMarks] = useState(question?.marks ?? 1);
  const [prompt, setPrompt] = useState(question?.prompt ?? "");
  const [options, setOptions] = useState(question?.options?.length ? question.options.map((o) => o.text) : blankOptions(kind));
  const [correct, setCorrect] = useState(Math.max(0, question?.options?.findIndex((o) => o.correct) ?? 0));
  const [accepted, setAccepted] = useState((question?.accepted ?? []).join("\n"));
  const [points, setPoints] = useState<Point[]>(question?.points?.length ? question.points.map((p) => ({ ...p, keywords: p.keywords.join(", ") })) : [{ text: "", keywords: "", marks: 1 }]);
  const [model, setModel] = useState(question?.model_answer ?? "");
  const [explanation, setExplanation] = useState(question?.explanation ?? "");
  const [mistake, setMistake] = useState(question?.common_mistake ?? "");
  const [official, setOfficial] = useState(question?.origin === "official");
  const [source, setSource] = useState(question?.source_note ?? "");
  const [examStyle, setExamStyle] = useState(question?.exam_style ?? false);
  const [figure, setFigure] = useState<Figure | null>(question?.figure ?? null);
  const [figureKind, setFigureKind] = useState(question?.figure ? (["table", "image"].includes(question.figure.type) ? question.figure.type : "keep") : "none");
  const [table, setTable] = useState(tableText(question?.figure ?? null));
  const [alt, setAlt] = useState(question?.figure?.type === "image" ? question.figure.alt : "");
  const [upload, setUpload] = useState<string | null>(null);

  const chosen = kind === "multiple_choice" || kind === "true_false";
  const written = kind === "short_answer" || kind === "long_answer";
  const rows = table.split("\n").filter((l) => l.trim()).map((l) => l.split("|").map((c) => c.trim()));
  const drawn: Figure | null =
    figureKind === "table" ? { type: "table", headers: rows[0] ?? [], rows: rows.slice(1) }
      : figureKind === "image" ? (figure?.type === "image" ? { ...figure, alt } : null)
        : figureKind === "keep" ? (question?.figure ?? null) : null;
  const data: QuestionData = {
    kind, difficulty, prompt, explanation, common_mistake: mistake || null, exam_style: examStyle, figure: drawn,
    marks: written ? points.reduce((sum, p) => sum + p.marks, 0) : marks,
    options: chosen ? options.map((text, i) => ({ text, correct: i === correct })) : [],
    accepted: kind === "fill_blank" ? accepted.split("\n").map((a) => a.trim()).filter(Boolean) : [],
    points: written ? points.map((p) => ({ ...p, keywords: p.keywords.split(",").map((k) => k.trim()).filter(Boolean) })) : [],
    model_answer: written ? model : null, origin: official ? "official" : "teacher", source_note: official ? source : null,
  };
  const figureProblem = figureKind === "table" && !isFigure(drawn) ? "Every row of the table needs the same number of columns, with | between them."
    : figureKind === "image" && !isFigure(drawn) ? "Upload a picture and describe it in words." : null;

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setUpload("Uploading…");
    try {
      const ticket = await prepareQuestionImage(file.type, file.size);
      if (!ticket.ok) return setUpload(ticket.message);
      const { error } = await createClient().storage.from(IMAGE_BUCKET).uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
      const checked = error ? null : await checkQuestionImage(ticket.path);
      if (!checked?.ok) return setUpload(checked?.message ?? "The upload didn't go through. Please try again.");
      setFigure({ type: "image", path: ticket.path, alt });
      setUpload("Picture added.");
    } catch {
      setUpload("The upload didn't go through. Please try again.");
    }
  }

  return (
    <form
      className="grid min-w-0 gap-4 lg:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveQuestion({ id: question?.id ?? null, version: question?.version ?? null, topicId: topic, data }), (r) => (r.approved ? "Saved and approved automatically." : "Saved. It is waiting for approval."), (r) => router.push(`${base}/questions?status=${r.approved ? "approved" : "in_review"}&topic=${topic}`));
      }}
    >
      <Card className="flex min-w-0 flex-col gap-4">
        <Field label="Topic" htmlFor="topic">
          <Select id="topic" required value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="" disabled>Choose a topic</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{gradeLabel(t.grade_code)} · {t.subject} · {t.name}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kind" htmlFor="kind"><Select id="kind" value={kind} onChange={(e) => { const k = e.target.value as QuestionKind; setKind(k); if (k === "true_false" || kind === "true_false") { setOptions(blankOptions(k)); setCorrect(0); } }}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select></Field>
          <Field label="Level" htmlFor="level"><Select id="level" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>{DIFFICULTIES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</Select></Field>
        </div>
        <Field label="Question" htmlFor="prompt" hint={`Write maths between dollar signs: $\\frac{3}{4}$, $x^{2}$, $\\sqrt{16}$.${kind === "fill_blank" ? " Show the gap as ____." : ""}`}>
          <Textarea id="prompt" required minLength={3} maxLength={4000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </Field>

        <Field label="Diagram, table or picture" htmlFor="figure" error={figureProblem ?? undefined}>
          <Select id="figure" value={figureKind} onChange={(e) => setFigureKind(e.target.value)}>
            <option value="none">None</option>
            {question?.figure && !["table", "image"].includes(question.figure.type) && <option value="keep">Keep the diagram it has</option>}
            <option value="table">A table</option>
            <option value="image">A picture</option>
          </Select>
        </Field>
        {figureKind === "table" && <Field label="Table" htmlFor="table" hint="One row on each line, with | between the columns. The first line is the headings."><Textarea id="table" value={table} onChange={(e) => setTable(e.target.value)} placeholder={"Day | Rain (mm)\nMonday | 12"} /></Field>}
        {figureKind === "image" && (
          <>
            <Field label="Picture" htmlFor="picture" hint="JPG, PNG or WebP under 1 MB. Use only pictures you made or have permission to use."><input id="picture" type="file" accept="image/jpeg,image/png,image/webp" className="min-h-11 text-sm" onChange={(e) => void pickImage(e.target.files?.[0])} /></Field>
            {upload && <p role="status" className="text-xs font-semibold">{upload}</p>}
            <Field label="Describe the picture" htmlFor="alt" hint="For learners who can't see it. Don't give away the answer."><Input id="alt" value={alt} maxLength={300} onChange={(e) => setAlt(e.target.value)} /></Field>
          </>
        )}

        {chosen && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">Answers. Mark the correct one.</legend>
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-3">
                <input type="radio" name="correct" aria-label={`Answer ${i + 1} is correct`} checked={correct === i} onChange={() => setCorrect(i)} className="h-5 w-5 shrink-0" />
                <Input required aria-label={`Answer ${i + 1}`} value={o} maxLength={500} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
              </div>
            ))}
          </fieldset>
        )}
        {kind === "fill_blank" && <Field label="Answers that count as correct" htmlFor="accepted" hint="One on each line. Capitals and full stops don't matter."><Textarea id="accepted" required value={accepted} onChange={(e) => setAccepted(e.target.value)} /></Field>}
        {written && (
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-semibold">Marking guide</legend>
            <p className="text-xs text-ink-faint">For each point, list words that show the learner has it, with commas between them. A * at the end matches any ending: evaporat* also finds evaporation. For &quot;give any two&quot;, put | between words for the same idea and commas between ideas: each idea earns 1 mark, as in fish*|fishing, boat*|transport. If the question has two results, @total names the part that this result belongs to. A word after ! earns no marks, and heart*&amp;fast* needs both words in the same part of a sentence.</p>
            {points.map((p, i) => {
              const set = (change: Partial<Point>) => setPoints(points.map((x, j) => (j === i ? { ...x, ...change } : x)));
              return (
                <div key={i} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                  <Input required aria-label={`Point ${i + 1}`} placeholder="What earns the marks" value={p.text} onChange={(e) => set({ text: e.target.value })} />
                  <Input required aria-label={`Words to look for in point ${i + 1}`} placeholder="Words to look for" value={p.keywords} onChange={(e) => set({ keywords: e.target.value })} />
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-sm">Marks <Input type="number" min={1} max={10} required value={p.marks} onChange={(e) => set({ marks: Number(e.target.value) })} className="w-20" /></label>
                    {points.length > 1 && <Button type="button" compact variant="ghost" onClick={() => setPoints(points.filter((_, j) => j !== i))}>Remove</Button>}
                  </div>
                </div>
              );
            })}
            <Button type="button" compact variant="outline" className="self-start" onClick={() => setPoints([...points, { text: "", keywords: "", marks: 1 }])}>+ Add a point</Button>
            <Field label="A good answer" htmlFor="model"><Textarea id="model" required value={model} maxLength={4000} onChange={(e) => setModel(e.target.value)} /></Field>
          </fieldset>
        )}
        {!written && <Field label="Marks" htmlFor="marks"><Input id="marks" type="number" min={1} max={20} required value={marks} onChange={(e) => setMarks(Number(e.target.value))} /></Field>}
        <Field label="Explanation" htmlFor="why" hint="Students read this after the test."><Textarea id="why" required minLength={3} maxLength={4000} value={explanation} onChange={(e) => setExplanation(e.target.value)} /></Field>
        <Field label="Common mistake (optional)" htmlFor="mistake"><Input id="mistake" value={mistake} maxLength={1000} onChange={(e) => setMistake(e.target.value)} /></Field>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={examStyle} onChange={(e) => setExamStyle(e.target.checked)} />Exam-style question</label>
        {admin && question?.origin !== "ai" && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={official} onChange={(e) => setOfficial(e.target.checked)} />This is from an official examination paper</label>}
        {official && <Field label="Which paper, and what permission does MTH have?" htmlFor="source"><Input id="source" required value={source} maxLength={500} onChange={(e) => setSource(e.target.value)} /></Field>}
      </Card>
      <div className="flex min-w-0 flex-col gap-4">
        <Card className="flex flex-col gap-3 lg:sticky lg:top-4"><h2 className="font-head text-base font-bold">How it will look</h2>{prompt ? <QuestionBody q={data} grade={topics.find((t) => t.id === topic)?.grade_code} /> : <p className="text-sm text-ink-faint">Start typing the question.</p>}</Card>
        <Notice message={message} />
        <Button type="submit" loading={pending} disabled={figureProblem !== null}>Save and send for approval</Button>
        {question?.status === "approved" && <p className="text-xs text-ink-faint">Students stop getting this question until the change is approved.</p>}
      </div>
    </form>
  );
}
