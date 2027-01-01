"use client";

import { useId, useRef, useState, useTransition } from "react";
import { deleteDraft, setActivityArchived } from "@/app/teacher/draft-actions";
import { Button } from "@/components/ui/Button";

type Item = { id: string; title: string; status: string; archived_at?: string | null };

/**
 * "Delete draft" for an activity: asks first, then deletes. When students have used it, the server refuses, and the
 * same box offers to archive it instead. Published activities have to be unpublished first, so they have no button.
 */
export function DeleteActivityDraft({ item, compact }: { item: Item; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [used, setUsed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (item.status !== "draft" || item.archived_at) return null;

  const remove = () =>
    startTransition(async () => {
      setError(null);
      try {
        // On success the server opens the list, so there is an answer only when it didn't work.
        const result = await deleteDraft("activity", item.id);
        if (result?.used) setUsed(true);
        else if (result?.error) setError(result.error);
      } catch (err) {
        if (isRedirect(err)) throw err;
        setError("This draft couldn't be deleted. Please try again.");
      }
    });
  const archive = () =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await setActivityArchived(item.id, true);
        if (result.error) setError(result.error);
        else dialog.current?.close();
      } catch {
        setError("This draft couldn't be archived. Please try again.");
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
          setUsed(false);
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
          {used ? "This draft can't be deleted" : "Delete this draft?"}
        </h2>
        <p className="mt-2 font-semibold break-words">{item.title}</p>
        <p className="mt-2 text-sm text-ink-soft">
          {used
            ? "Students have used it, so their records must be kept. You can archive it instead: it leaves your main list, students can't see it, no record is lost, and you can bring it back at any time."
            : "The draft and all its files will be removed for good. This can't be undone."}
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger-text)]">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => dialog.current?.close()}>
            {used ? "Not now" : "Keep draft"}
          </Button>
          {used ? (
            <Button type="button" loading={pending} onClick={archive}>
              Archive it
            </Button>
          ) : (
            <Button type="button" variant="danger" loading={pending} onClick={remove}>
              Delete for good
            </Button>
          )}
        </div>
      </dialog>
    </div>
  );
}

const isRedirect = (err: unknown) => String((err as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");

/** "Bring back", for an archived activity: it becomes an ordinary draft again. */
export function RestoreActivity({ item }: { item: Item }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Button
        type="button"
        variant="outline"
        compact
        loading={pending}
        aria-label={`Bring back: ${item.title}`}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            try {
              setError((await setActivityArchived(item.id, false)).error ?? null);
            } catch {
              setError("This draft couldn't be brought back. Please try again.");
            }
          })
        }
      >
        Bring back
      </Button>
      {error && (
        <p role="alert" className="text-xs font-medium text-[var(--danger-text)]">
          {error}
        </p>
      )}
    </div>
  );
}
