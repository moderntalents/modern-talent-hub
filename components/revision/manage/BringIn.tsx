"use client";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { bringInDecisions } from "@/lib/revision/actions";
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
