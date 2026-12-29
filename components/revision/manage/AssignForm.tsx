"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Field, Input } from "@/components/ui/Card";
import { gradeLabel } from "@/lib/education";
import { assignPaper, unassignPaper } from "@/lib/revision/actions";
import type { AssignStudent } from "@/lib/revision/service";
import { dayText } from "../shared";
import { Notice } from "./Notice";
import { useAction } from "./useAction";

/** Choosing who gets a paper, and seeing who has done it. */
export function AssignForm({ paperId, grade, students, base, today }: { paperId: string; grade: string; students: AssignStudent[]; base: string; today: string }) {
  const { run, pending, message } = useAction();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [due, setDue] = useState("");
  const set = students.filter((s) => s.assigned_at);
  const free = students.filter((s) => !s.assigned_at);
  const chosen = free.filter((s) => picked.has(s.id)).map((s) => s.id);
  const same = free.filter((s) => s.grade_code === grade);
  const toggle = (ids: string[], on: boolean) => setPicked((p) => { const n = new Set(p); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Notice message={message} />
      {free.length > 0 && (
        <Card>
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(() => assignPaper(paperId, chosen, due || null), (r) => `Set for ${r.done} student${r.done === 1 ? "" : "s"}. They see it on their Revision page.`); }}>
            <h2 className="font-head text-base font-bold">Choose students</h2>
            {same.length > 1 && (
              <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                <input type="checkbox" className="h-5 w-5" checked={same.every((s) => picked.has(s.id))} onChange={(e) => toggle(same.map((s) => s.id), e.target.checked)} /> Everyone in {gradeLabel(grade)}
              </label>
            )}
            <ul className="flex max-h-96 flex-col divide-y divide-line overflow-y-auto">
              {free.map((s) => (
                <li key={s.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm">
                    <input type="checkbox" className="h-5 w-5 shrink-0" checked={picked.has(s.id)} onChange={(e) => toggle([s.id], e.target.checked)} />
                    <span className="min-w-0">{s.name} <span className="text-xs text-ink-faint">{gradeLabel(s.grade_code) || "Grade not set"}</span></span>
                  </label>
                </li>
              ))}
            </ul>
            <Field label="Finish by (optional)" htmlFor="due" hint="Until the end of that day. Late work is still accepted and shown as late."><Input id="due" type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} className="max-w-52" /></Field>
            <Button type="submit" loading={pending} disabled={chosen.length === 0} className="self-start">Set for {chosen.length || ""} student{chosen.length === 1 ? "" : "s"}</Button>
          </form>
        </Card>
      )}
      {set.length > 0 && <h2 className="font-head text-lg font-extrabold">Set for {set.length} student{set.length === 1 ? "" : "s"}</h2>}
      <ul className="flex flex-col gap-2">
        {set.map((s) => (
            <li key={s.id}>
              <Card className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{s.name}</p>
                  <p className="text-xs text-ink-faint">{s.due_at ? `Finish by ${dayText(s.due_at)}` : "No date"}{s.done_at ? ` · done ${dayText(s.done_at)}` : ""}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {s.late && <Badge tone="warning">Late</Badge>}
                  {s.attempt_id ? <Link href={`${base}/students/${s.id}/${s.attempt_id}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-cyan-deep">{s.percent ?? 0}% · See answers →</Link> : <Badge>Not done yet</Badge>}
                  {s.can_change && !s.done_at && <Button type="button" compact variant="outline" disabled={pending} aria-label={`Take it back from ${s.name}`} onClick={() => run(() => unassignPaper(paperId, s.id), `Taken back from ${s.name}.`)}>Take back</Button>}
                </div>
              </Card>
            </li>
        ))}
      </ul>
    </div>
  );
}
