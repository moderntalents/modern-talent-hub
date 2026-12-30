"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Select, Textarea } from "@/components/ui/Card";
import { Note, smallAction } from "@/components/hubs/Note";
import { useAction } from "@/components/revision/manage/useAction";
import { reportHub } from "@/lib/hubs/actions";
import { REPORT_REASONS } from "@/lib/hubs/rules";

/** Reports a hub, or one message in it, to the administrators. The organiser is never told who reported. */
export function ReportForm({ hubId, postId = null, label, shop = false }: { hubId: string; postId?: string | null; label: string; shop?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const { run, pending, message } = useAction();
  const id = `report-${postId ?? hubId}`;
  if (message?.ok) return <Note message={message} />;
  if (!open) {
    return (
      <button type="button" className={smallAction} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => reportHub(hubId, postId, reason, details), "Thank you. Our administrators will look at this.");
      }}
    >
      <Field label="What is wrong?" htmlFor={`${id}-why`}>
        <Select id={`${id}-why`} required value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">Choose…</option>
          {Object.entries(REPORT_REASONS).filter(([value]) => shop || value !== "not_received").map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Anything else we should know? (optional)" htmlFor={`${id}-more`} hint="Only Modern Talent Hub administrators see your report. If someone is in danger now, tell an adult you trust or call 116 (Childline Kenya).">
        <Textarea id={`${id}-more`} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      <Note message={message} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" compact loading={pending}>
          Send report
        </Button>
        <Button type="button" compact variant="outline" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
