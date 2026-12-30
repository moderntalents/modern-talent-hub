"use client";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { checkWaitingQuestions, setApprovalMode } from "@/lib/revision/actions";
import type { ApprovalSettings } from "@/lib/revision/service";
import { Notice } from "./Notice";
import { useAction } from "./useAction";

const CHOICES = [
  { mode: "manual", title: "Manual", text: "Every question waits until a person approves it." },
  { mode: "automatic", title: "Automatic", text: "The app checks each new or edited question. If it passes, students can use it at once. If not, it waits for a person, with the reason." },
] as const;

/** The administrator's switch between manual and automatic approval. */
export function ApprovalMode({ settings, base, changed }: { settings: ApprovalSettings; base: string; changed: string | null }) {
  const { run, pending, message } = useAction();
  const { mode } = settings;
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-head text-base font-bold">How questions are approved</h2>
        <p className="text-sm text-ink-soft">You can change this at any time. Questions already approved stay as they are.</p>
      </div>
      <div role="group" aria-label="How questions are approved" className="grid gap-2 sm:grid-cols-2">
        {CHOICES.map((c) => (
          <button key={c.mode} type="button" aria-pressed={mode === c.mode} disabled={pending || mode === c.mode}
            onClick={() => run(() => setApprovalMode(c.mode), c.mode === "manual" ? "Manual approval is on. Nothing is approved without a person." : "Automatic approval is on for new and edited questions.")}
            className={`flex min-h-11 flex-col gap-1 rounded-xl border p-3 text-left ${mode === c.mode ? "border-brand-cyan-deep bg-surface-2" : "border-line bg-surface hover:border-brand-cyan-deep"}`}>
            <span className="font-semibold">{mode === c.mode ? "✓ " : ""}{c.title}{mode === c.mode && <span className="font-normal"> (on now)</span>}</span>
            <span className="text-xs text-ink-soft">{c.text}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-soft">
        The app checks that a question is complete, that its own answer earns full marks, that simple sums are right, and that it does not repeat another question.
        It cannot tell whether every fact is true. So AI-written questions pass only if a second AI check found no problem, and official questions, uploaded pictures and anything a person turned down before always wait for a person.
      </p>
      {mode === "automatic" && settings.waiting > 0 && (
        <Button type="button" variant="outline" loading={pending} className="self-start"
          onClick={() => run(checkWaitingQuestions, (r) => `${r.approved} approved. ${r.held} still waiting for a person, with the reason beside each one.`)}>
          Check the {settings.waiting} waiting now
        </Button>
      )}
      {settings.approved > 0 && <Link href={`${base}/questions?status=auto_approved`} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-cyan-deep">See the {settings.approved} approved automatically →</Link>}
      {changed && <p className="text-xs text-ink-faint">{changed}</p>}
      <Notice message={message} />
    </Card>
  );
}
