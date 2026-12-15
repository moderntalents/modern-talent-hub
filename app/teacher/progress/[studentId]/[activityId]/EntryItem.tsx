"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { EntryBody } from "@/components/progress/shared";
import { deleteProgressEntry } from "@/lib/progress/actions";
import type { EntryView } from "@/lib/progress/queries";
import { EntryForm } from "./EntryForm";

/** A coach's own note, with Edit and Delete. */
export function EntryItem({
  entry,
  studentId,
  activityId,
  today,
  skills,
}: {
  entry: EntryView;
  studentId: string;
  activityId: string;
  today: string;
  skills: string[];
}) {
  const [mode, setMode] = useState<"read" | "edit" | "delete">("read");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setPending(true);
    setError(null);
    try {
      const result = await deleteProgressEntry(entry.id);
      if (!result.ok) setError(result.message);
    } catch {
      setError("We couldn't reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (mode === "edit") {
    return (
      <EntryForm
        studentId={studentId}
        activityId={activityId}
        today={today}
        skills={skills}
        entry={entry}
        onDone={() => setMode("read")}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <EntryBody entry={entry} />
      {error && <ErrorBanner message={error} />}
      {mode === "delete" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold">Delete this note?</p>
          <Button type="button" compact variant="danger" loading={pending} onClick={remove}>
            Delete note
          </Button>
          <Button type="button" compact variant="outline" disabled={pending} onClick={() => setMode("read")}>
            Keep it
          </Button>
        </div>
      ) : (
        <div className="-ml-3 flex gap-1">
          <Button type="button" compact variant="ghost" onClick={() => setMode("edit")}>
            Edit
          </Button>
          <Button type="button" compact variant="ghost" onClick={() => setMode("delete")}>
            Delete
          </Button>
        </div>
      )}
    </div>
  );
}
