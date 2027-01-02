"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, LinkButton } from "@/components/ui/Button";
import { Badge, Card, Field, Input, Select, Textarea } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { publishAssessment, saveAssessment } from "@/lib/revision/actions";
import { ASSESSMENT_KINDS, difficultyLabel, kindLabel, type ManagedQuestion } from "@/lib/revision/rules";
import type { AssessmentFull } from "@/lib/revision/service";
import { RichText } from "../RichText";
import { Notice } from "./Notice";
import { useAction } from "./useAction";

export function PaperEditor({ paper, subjectId, grade, bank, base, admin }: { paper: AssessmentFull | null; subjectId: string; grade: string; bank: ManagedQuestion[]; base: string; admin: boolean }) {
  const router = useRouter();
  const { run, pending, message } = useAction();
  const [title, setTitle] = useState(paper?.title ?? "");
  const [kind, setKind] = useState(paper?.kind ?? "practice_paper");
  const [minutes, setMinutes] = useState(paper ? String(paper.duration_minutes ?? "") : "40");
  const [instructions, setInstructions] = useState(paper?.instructions ?? "Answer all the questions.");
  const [permission, setPermission] = useState(paper?.permission_note ?? "");
  const [ids, setIds] = useState<string[]>((paper?.question_ids ?? []).filter((id) => bank.some((q) => q.id === id)));
  const total = bank.filter((q) => ids.includes(q.id)).reduce((sum, q) => sum + q.marks, 0);
  if (bank.length === 0) return <EmptyState title="No approved questions yet" description="A paper is made from approved questions of one subject and grade." />;
  return (
    <form className="flex min-w-0 flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      run(() => saveAssessment({ id: paper?.id ?? null, title, kind, subjectId, grade, minutes: minutes ? Number(minutes) : null, instructions, permission, questionIds: ids }), "Paper saved.", (r) => (paper ? router.refresh() : router.push(`${base}/papers/${r.id}`)));
    }}>
      <Card className="grid gap-3 sm:grid-cols-2">
        <Field label="Title" htmlFor="p-title"><Input id="p-title" required minLength={3} maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Kind" htmlFor="p-kind"><Select id="p-kind" value={kind} onChange={(e) => setKind(e.target.value)}>{ASSESSMENT_KINDS.filter((k) => admin || k.id !== "past_paper").map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</Select></Field>
        <Field label="Minutes" htmlFor="p-min" hint="Leave empty for no clock."><Input id="p-min" type="number" min={1} max={240} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
        <Field label="Instructions" htmlFor="p-ins"><Textarea id="p-ins" maxLength={2000} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
        {kind === "past_paper" && <Field label="What permission does MTH have to use this paper?" htmlFor="p-perm"><Input id="p-perm" required maxLength={500} value={permission} onChange={(e) => setPermission(e.target.value)} /></Field>}
      </Card>
      <Card className="flex flex-col gap-2">
        <h2 className="font-head text-base font-bold">Questions: {ids.length} chosen, {total} marks</h2>
        <p className="text-xs text-ink-faint">They appear in the order you choose them.</p>
        <ul className="flex max-h-[32rem] flex-col divide-y divide-line overflow-y-auto">
          {bank.map((q) => (
            <li key={q.id}>
              <label className="flex cursor-pointer items-start gap-3 py-2.5 text-sm">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={ids.includes(q.id)} onChange={(e) => setIds(e.target.checked ? [...ids, q.id] : ids.filter((x) => x !== q.id))} />
                <span className="min-w-0"><RichText text={q.prompt} /><span className="block text-xs text-ink-faint">{ids.includes(q.id) ? `Number ${ids.indexOf(q.id) + 1} · ` : ""}{q.topic} · {kindLabel(q.kind)} · {difficultyLabel(q.difficulty)} · {q.marks} mark{q.marks === 1 ? "" : "s"}</span></span>
              </label>
            </li>
          ))}
        </ul>
      </Card>
      <Notice message={message} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={pending} disabled={ids.length === 0}>Save paper</Button>
        {paper && <LinkButton variant="outline" href={`${base}/papers/${paper.id}/students`}>Set for students</LinkButton>}
        {paper && <LinkButton variant="outline" href={`${base}/papers/${paper.id}/print`}>Download PDF</LinkButton>}
        {paper && <PublishButton id={paper.id} published={paper.status === "published"} />}
      </div>
    </form>
  );
}

export function PaperBadge({ published }: { published: boolean }) {
  return <Badge tone={published ? "success" : "warning"}>{published ? "Published" : "Draft"}</Badge>;
}

export function PublishButton({ id, published, badge = false }: { id: string; published: boolean; badge?: boolean }) {
  const router = useRouter();
  const { run, pending, message } = useAction();
  // Changes as soon as the server says yes, rather than when the slower page refresh arrives.
  const [on, setOn] = useState(published);
  const [seen, setSeen] = useState(published);
  if (seen !== published) {
    setSeen(published);
    setOn(published);
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {badge && <PaperBadge published={on} />}
        <Button type="button" variant="outline" loading={pending} onClick={() => run(() => publishAssessment(id, !on), on ? "Hidden. Only students it was set for can take it." : "Published. Every student in the grade can see it now.", () => { setOn(!on); router.refresh(); })}>{on ? "Hide from the grade" : "Publish to the grade"}</Button>
      </div>
      <Notice message={message} />
    </div>
  );
}
