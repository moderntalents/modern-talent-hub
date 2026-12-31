"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { bringInDecisions, updateMarkingWords } from "@/lib/revision/actions";
import { Notice } from "./Notice";
import { useAction } from "./useAction";

export function BringInButton({ approved, rejected }: { approved: number; rejected: number }) {
  const { run, pending, message } = useAction();
  const total = approved + rejected;
  return (
    <Card className="flex flex-col gap-3">
      <p className="text-sm">
        {total === 0 ? "There is nothing new to bring in." : `${approved} approved question${approved === 1 ? "" : "s"} will open for students on this site.${rejected ? ` ${rejected} rejected will stay hidden.` : ""}`}
      </p>
      {total > 0 && <Button type="button" loading={pending} className="self-start" onClick={() => run(bringInDecisions, (r) => `${r.done} decision${r.done === 1 ? "" : "s"} brought in.`)}>Bring in my approvals</Button>}
      <Notice message={message} />
    </Card>
  );
}

export function UpdateMarkingButton({ old, done }: { old: number; done: number }) {
  const { run, pending, message } = useAction();
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-head text-base font-bold">Stricter marking</h2>
        <p className="text-sm text-ink-soft">
          {old > 0 ? `${old} written question${old === 1 ? "" : "s"} still use${old === 1 ? "s" : ""} the older marking. Updating changes only the marking words, never the question or its answer, and approves ${old === 1 ? "it" : "each"} again. Finished tests keep their marks.`
            : `Nothing to update. ${done} written question${done === 1 ? " has" : "s have"} the stricter marking.`}
        </p>
      </div>
      {old > 0 && <Button type="button" loading={pending} className="self-start" onClick={() => run(updateMarkingWords, (r) => `${r.done} question${r.done === 1 ? "" : "s"} updated.${r.left ? ` ${r.left} could not be updated. Please check this page and try again.` : ""}`)}>Update marking</Button>}
      <Notice message={message} />
    </Card>
  );
}
