"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card, Field, Input, Textarea } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { deleteTermReportDraft, saveTermReport } from "@/lib/progress/actions";
import {
  LEVELS,
  MAX_ACTIVITY_LEVEL,
  MAX_REMARKS,
  MAX_SKILL,
  MAX_SKILLS,
  publishProblem,
  type Period,
  type SkillRating,
} from "@/lib/progress/rules";

type Row = SkillRating & { key: number };

export function ReportEditor({
  studentId,
  activityId,
  period,
  base,
  today,
  fixedSkills,
  initial,
}: {
  studentId: string;
  activityId: string;
  period: Period;
  base: string;
  today: string;
  /** True when the official form already lists this activity's skill areas (Karate). */
  fixedSkills: boolean;
  initial: { id: string | null; activityLevel: string; reportDate: string; ratings: SkillRating[]; remarks: string };
}) {
  const router = useRouter();
  const nextKey = useRef(initial.ratings.length + 1);
  const [reportId, setReportId] = useState(initial.id);
  const [activityLevel, setActivityLevel] = useState(initial.activityLevel);
  const [reportDate, setReportDate] = useState(initial.reportDate);
  const [rows, setRows] = useState<Row[]>(() =>
    (initial.ratings.length > 0 ? initial.ratings : [{ skill: "", level: null }]).map((r, i) => ({ ...r, key: i })),
  );
  const [remarks, setRemarks] = useState(initial.remarks);
  const [pending, setPending] = useState<"save" | "publish" | "delete" | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const change = (key: number, patch: Partial<SkillRating>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function save(publish: boolean) {
    setError(null);
    setSaved(false);
    // A row left completely blank is not a skill area.
    const ratings = rows.filter((r) => r.skill.trim() || r.level).map(({ skill, level }) => ({ skill, level }));
    const problem = publish ? publishProblem(ratings) : null;
    if (problem) return setError(problem);

    setPending(publish ? "publish" : "save");
    try {
      const result = await saveTermReport({ studentId, activityId, ...period, activityLevel, reportDate, ratings, remarks }, publish);
      if (!result.ok) return setError(result.message);
      setReportId(result.id);
      if (result.published) router.push(`/teacher/progress/reports/${result.id}`);
      else setSaved(true);
    } catch {
      setError("We couldn't reach the server. Your latest changes haven't been saved. Please try again.");
    } finally {
      setPending(null);
    }
  }

  async function remove() {
    if (!reportId) return;
    setPending("delete");
    setError(null);
    try {
      const result = await deleteTermReportDraft(reportId);
      if (!result.ok) return setError(result.message);
      router.push(base);
    } catch {
      setError("We couldn't reach the server. Please try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
      onChange={() => setSaved(false)}
      className="flex min-w-0 flex-col gap-5"
    >
      <Card className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Activity level" htmlFor="activity-level" hint="For example: Beginner">
          <Input
            id="activity-level"
            maxLength={MAX_ACTIVITY_LEVEL}
            value={activityLevel}
            onChange={(e) => setActivityLevel(e.target.value)}
          />
        </Field>
        <Field label="Report date" htmlFor="report-date">
          <Input
            id="report-date"
            type="date"
            required
            min={`${period.year}-01-01`}
            max={today}
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
          />
        </Field>
      </Card>

      <section className="flex min-w-0 flex-col gap-2" aria-labelledby="areas-title">
        <h2 id="areas-title" className="font-head text-base font-bold">
          Areas of Achievement
        </h2>
        {!fixedSkills && <p className="text-sm text-ink-soft">Name each skill area you assessed in this activity, then rate it.</p>}
        {rows.map((r, i) => (
          <Card key={r.key} className="min-w-0">
            <div role="group" aria-label={r.skill || `Skill area ${i + 1}`} className="flex min-w-0 flex-col gap-3">
              {fixedSkills ? (
                <p className="text-sm font-semibold">{r.skill}</p>
              ) : (
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Field label={`Skill area ${i + 1}`} htmlFor={`skill-${r.key}`}>
                      <Input
                        id={`skill-${r.key}`}
                        maxLength={MAX_SKILL}
                        value={r.skill}
                        onChange={(e) => change(r.key, { skill: e.target.value })}
                      />
                    </Field>
                  </div>
                  <Button
                    type="button"
                    compact
                    variant="ghost"
                    aria-label={`Remove ${r.skill || `skill area ${i + 1}`}`}
                    onClick={() => {
                      setSaved(false);
                      setRows((all) => all.filter((x) => x.key !== r.key));
                    }}
                  >
                    Remove
                  </Button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {LEVELS.map((l) => (
                  <label
                    key={l.id}
                    className={`relative flex min-h-11 cursor-pointer items-center justify-center rounded-xl border px-2 py-1.5 text-center text-xs font-semibold focus-within:ring-2 focus-within:ring-brand-cyan-deep ${
                      r.level === l.id ? "border-transparent bg-selected text-on-selected" : "border-line bg-surface text-ink-soft"
                    }`}
                  >
                    <input
                      type="radio"
                      className="sr-only"
                      name={`level-${r.key}`}
                      checked={r.level === l.id}
                      onChange={() => change(r.key, { level: l.id })}
                    />
                    {l.label}
                  </label>
                ))}
              </div>
            </div>
          </Card>
        ))}
        {!fixedSkills && rows.length < MAX_SKILLS && (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() => {
              const key = nextKey.current++;
              setRows((all) => [...all, { skill: "", level: null, key }]);
            }}
          >
            Add a skill area
          </Button>
        )}
      </section>

      <Field label="Coach remarks" htmlFor="remarks">
        <Textarea id="remarks" className="min-h-32" maxLength={MAX_REMARKS} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </Field>

      {error && <ErrorBanner message={error} />}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" loading={pending === "publish"} disabled={pending !== null} onClick={() => save(true)}>
          Publish to student
        </Button>
        <Button type="submit" variant="outline" loading={pending === "save"} disabled={pending !== null}>
          Save draft
        </Button>
        {saved && (
          <p role="status" className="text-sm font-semibold text-[var(--success-text)]">
            Draft saved
          </p>
        )}
      </div>
      <p className="text-xs text-ink-faint">
        Only you and the administrator can see a draft. The student sees the report once you publish it.
      </p>

      {reportId &&
        (confirmingDelete ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">Delete this draft?</p>
            <Button type="button" compact variant="danger" loading={pending === "delete"} disabled={pending !== null} onClick={remove}>
              Delete draft
            </Button>
            <Button type="button" compact variant="outline" onClick={() => setConfirmingDelete(false)}>
              Keep it
            </Button>
          </div>
        ) : (
          <Button type="button" compact variant="ghost" className="self-start" onClick={() => setConfirmingDelete(true)}>
            Delete draft
          </Button>
        ))}
    </form>
  );
}
