"use client";

import { useId, useRef, useState, useTransition } from "react";
import { deleteDraft } from "@/app/teacher/draft-actions";
import { Button } from "@/components/ui/Button";

type Item = { id: string; title: string; status: string; archived_at?: string | null };

/**
 * "Delete draft" for an activity: asks first, then it is gone from the coach's pages, also when students have used it
 * (the server then keeps those students' records). Published activities have to be unpublished first, so no button.
 */
export function DeleteActivityDraft({ item, compact }: { item: Item; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (item.status !== "draft" || item.archived_at) return null;

  const remove = () =>
    startTransition(async () => {
      setError(null);
      try {
        // On success the server opens the list, so there is an answer only when it didn't work.
        const result = await deleteDraft("activity", item.id);
        if (result?.error) setError(result.error);
      } catch (err) {
        if (isRedirect(err)) throw err;
        setError("This draft couldn't be deleted. Please try again.");
      }
    });

  return (
    <div>
      <Button
        type="button"
        variant="danger"
        compact={compact}
        aria-label={`Delete draft: ${item.title}`}
        onClick={() => {
          setError(null);
          dialog.current?.showModal();
        }}
      >
        Delete draft
      </Button>

      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onCancel={(e) => pending && e.preventDefault()}
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-[var(--radius-brand)] border border-line bg-surface p-5 text-ink backdrop:bg-black/50"
      >
        <h2 id={heading} className="font-head text-lg font-extrabold">
          Delete this draft?
        </h2>
        <p className="mt-2 font-semibold break-words">{item.title}</p>
        <p className="mt-2 text-sm text-ink-soft">
          It will be gone from your pages for good. This can&apos;t be undone. If students have joined it, their enrolment and payment records are kept safely.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger-text)]">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => dialog.current?.close()}>
            Keep draft
          </Button>
          <Button type="button" variant="danger" loading={pending} onClick={remove}>
            Delete for good
          </Button>
        </div>
      </dialog>
    </div>
  );
}

const isRedirect = (err: unknown) => String((err as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");
