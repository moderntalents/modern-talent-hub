"use client";

import { useState, useTransition } from "react";
import { deleteDraft } from "@/app/teacher/draft-actions";
import { Button } from "@/components/ui/Button";

/** "Delete draft", for drafts only: published work has to be unpublished first. */
export function DeleteDraftButton({
  kind,
  item,
  compact,
}: {
  kind: "lesson" | "activity";
  item: { id: string; title: string; status: string };
  compact?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (item.status !== "draft") return null;

  return (
    <div className="flex flex-col items-start gap-1.5">
      <Button
        type="button"
        variant="danger"
        compact={compact}
        loading={pending}
        aria-label={`Delete draft: ${item.title}`}
        onClick={() => {
          if (!window.confirm(`Delete the draft "${item.title}" and its files? This can't be undone.`)) return;
          setError(null);
          startTransition(async () => {
            const result = await deleteDraft(kind, item.id);
            if (result?.error) setError(result.error);
          });
        }}
      >
        Delete draft
      </Button>
      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--danger-text)]">
          {error}
        </p>
      )}
    </div>
  );
}
