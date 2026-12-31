"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, Textarea } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { gradeLabel } from "@/lib/education";
import { reviewQuestions } from "@/lib/revision/actions";
import type { ReviewAction, SimilarRow } from "@/lib/revision/service";
import { AUTO_REASONS, STATUSES, type ManagedQuestion } from "@/lib/revision/rules";
import { RichText } from "../RichText";
import { Notice } from "./Notice";
import { QuestionBody, QuestionTags } from "./QuestionView";
import { useAction } from "./useAction";

const DONE: Record<ReviewAction, string> = { approve: "approved and ready for students", reject: "rejected", retire: "retired and no longer given to students", reopen: "moved back to the review list" };

/** Questions with everything a reviewer needs, and the buttons to decide. */
export function ReviewList({ items, base, userId, admin, similar }: { items: ManagedQuestion[]; base: string; userId: string; admin: boolean; similar: SimilarRow[] }) {
  const { run, pending, message } = useAction();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const canApprove = (q: ManagedQuestion) => q.status !== "approved" && (admin || (q.origin === "teacher" && q.created_by !== userId));
  const canChange = (q: ManagedQuestion) => admin || q.origin === "teacher";
  const act = (qs: ManagedQuestion[], action: ReviewAction, why = "") =>
    run(() => reviewQuestions(qs.map((q) => ({ id: q.id, version: q.version })), action, why), (r) => `${r.done} question${r.done === 1 ? "" : "s"} ${DONE[action]}.`);
  // Only teacher-written questions can be approved together; the rest are read and approved one by one.
  const canPick = (q: ManagedQuestion) => canApprove(q) && q.origin === "teacher";
  const choice = items.filter((q) => picked.has(q.id) && canPick(q));
  const pickable = items.filter(canPick);

  return (
    <div className="flex flex-col gap-3">
      {pickable.length > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="h-5 w-5" checked={choice.length === pickable.length} onChange={(e) => setPicked(new Set(e.target.checked ? pickable.map((q) => q.id) : []))} />
            Select teacher-written questions
          </label>
          <Button type="button" compact disabled={choice.length === 0} loading={pending} onClick={() => act(choice, "approve")}>Approve {choice.length || ""} selected</Button>
          <p className="text-xs text-ink-faint">Please read each question and its answer first.</p>
        </div>
      )}
      <Notice message={message} />
      {items.length === 0 && <EmptyState title="Nothing here" description="No question matches this choice." />}
      <ul className="flex flex-col gap-3">
        {items.map((q) => (
          <li key={q.id}>
            <Card className="flex min-w-0 flex-col gap-3">
              <div className="flex items-start gap-3">
                {pickable.length > 1 && canPick(q) && <input type="checkbox" aria-label={`Select: ${q.prompt.slice(0, 80)}`} className="mt-1 h-5 w-5 shrink-0" checked={picked.has(q.id)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(q.id); else n.delete(q.id); return n; })} />}
                <div className="flex min-w-0 flex-col gap-1.5"><p className="text-xs text-ink-faint">{gradeLabel(q.grade_code)} · {q.subject} · {q.topic}</p><QuestionTags q={q} /></div>
              </div>
              <QuestionBody q={q} grade={q.grade_code} />
              {q.ai_check && <p className={`rounded-xl px-3 py-2 text-xs ${q.ai_check.ok ? "bg-surface-2" : "bg-warning-tint text-[var(--warning-text)]"}`}><span className="font-semibold">Automatic check: {q.ai_check.ok ? "no problem found" : "please look closely"}. </span>{q.ai_check.note}</p>}
              {q.auto?.result === "approved" && <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs"><span className="font-semibold">Approved automatically. </span>It passed the app&apos;s checks. No person has read it yet.</p>}
              {q.auto?.result === "held" && (
                <div className="rounded-xl bg-warning-tint px-3 py-2 text-xs text-[var(--warning-text)]">
                  <p className="font-semibold">Automatic approval left this one for a person:</p>
                  <ul className="list-disc pl-5">{q.auto.reasons.map((r) => <li key={r}>{AUTO_REASONS[r] ?? r}</li>)}</ul>
                </div>
              )}
              {similar.some((x) => x.for === q.id) && (
                <div className="rounded-xl bg-warning-tint px-3 py-2 text-xs text-[var(--warning-text)]">
                  <p className="font-semibold">This looks much like another question. Please check it is not a repeat.</p>
                  <ul className="list-disc pl-5">{similar.filter((x) => x.for === q.id).slice(0, 3).map((x) => <li key={x.id}><Link href={`${base}/questions/${x.id}`} className="underline"><RichText text={x.prompt} /></Link> ({x.topic}, {STATUSES.find((t) => t.id === x.status)?.label.toLowerCase()})</li>)}</ul>
                </div>
              )}
              {q.source_note && <p className="text-xs"><span className="font-semibold">Source and permission: </span>{q.source_note}</p>}
              {q.review_note && <p className="text-xs"><span className="font-semibold">Reviewer&apos;s note: </span>{q.review_note}</p>}
              {rejecting === q.id ? (
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-semibold" htmlFor={`note-${q.id}`}>What is wrong with it?</label>
                  <Textarea id={`note-${q.id}`} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
                  <div className="flex gap-2"><Button type="button" compact variant="danger" loading={pending} onClick={() => { act([q], "reject", note); setRejecting(null); }}>Reject</Button><Button type="button" compact variant="ghost" onClick={() => setRejecting(null)}>Cancel</Button></div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {canApprove(q) && <Button type="button" compact disabled={pending} onClick={() => act([q], "approve")}>Approve</Button>}
                  <Link href={`${base}/questions/${q.id}`} className="keep-words inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:border-brand-cyan-deep">Edit</Link>
                  {canChange(q) && q.status === "in_review" && <Button type="button" compact variant="outline" disabled={pending} onClick={() => { setNote(""); setRejecting(q.id); }}>Reject</Button>}
                  {canChange(q) && q.status === "approved" && <Button type="button" compact variant="outline" disabled={pending} onClick={() => act([q], "retire")}>Stop using it</Button>}
                  {canChange(q) && (q.status === "rejected" || q.status === "retired") && <Button type="button" compact variant="outline" disabled={pending} onClick={() => act([q], "reopen")}>Back to review</Button>}
                </div>
              )}
              {q.status === "in_review" && !canApprove(q) && <p className="text-xs text-ink-faint">{q.created_by === userId ? "You wrote this one, so someone else needs to approve it." : "An administrator needs to approve this one."}</p>}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
