"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { saveProgressEntry } from "@/lib/progress/actions";
import { LEVELS, MAX_NOTE, MAX_SKILL } from "@/lib/progress/rules";

export function EntryForm({
  studentId,
  activityId,
  today,
  skills,
  entry,
  onDone,
}: {
  studentId: string;
  activityId: string;
  today: string;
  /** Suggestions for the skill box. */
  skills: string[];
  /** The note being changed; leave out to add a new one. */
  entry?: { id: string; date: string; skill: string | null; level: string | null; note: string };
  onDone?: () => void;
}) {
  const id = useId();
  const [date, setDate] = useState(entry?.date ?? today);
  const [skill, setSkill] = useState(entry?.skill ?? "");
  const [level, setLevel] = useState(entry?.level ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      const result = await saveProgressEntry({ studentId, activityId, entryId: entry?.id, date, skill, level: level || null, note });
      if (!result.ok) return setError(result.message);
      if (!entry) {
        setSkill("");
        setLevel("");
        setNote("");
        setSaved(true);
      }
      onDone?.();
    } catch {
      setError("We couldn't reach the server. Your note hasn't been saved. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Date" htmlFor={`${id}-date`}>
          <Input id={`${id}-date`} type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Skill (optional)" htmlFor={`${id}-skill`}>
          <Input id={`${id}-skill`} list={`${id}-skills`} maxLength={MAX_SKILL} value={skill} onChange={(e) => setSkill(e.target.value)} />
          <datalist id={`${id}-skills`}>
            {skills.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field label="Level (optional)" htmlFor={`${id}-level`}>
          <Select id={`${id}-level`} value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">Not rated</option>
            {LEVELS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Progress note" htmlFor={`${id}-note`} hint="The student can read this note.">
        <Textarea id={`${id}-note`} required maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error && <ErrorBanner message={error} />}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending}>
          {entry ? "Save changes" : "Save note"}
        </Button>
        {entry && (
          <Button type="button" variant="outline" disabled={pending} onClick={onDone}>
            Cancel
          </Button>
        )}
        {saved && (
          <p role="status" className="text-sm font-semibold text-[var(--success-text)]">
            Note saved
          </p>
        )}
      </div>
    </form>
  );
}
