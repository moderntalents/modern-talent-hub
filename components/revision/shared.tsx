import Link from "next/link";
import { BackLink } from "@/components/progress/shared";
import { Badge, Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { GRADE_OPTIONS, type GradeCode } from "@/lib/education";
import { TOPIC_LEVEL, markText, percentOf, type ResultRow, type StudentProgress, type TopicLevel } from "@/lib/revision/rules";

// Small pieces shared by the student, teacher and administrator pages of the Revision Centre.

export const pill = (active: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-xs font-semibold ${active ? "border-selected bg-selected text-on-selected" : "border-line bg-surface"}`;

export function RevisionHeader({ title, text, back }: { title: string; text?: string; back?: { href: string; label: string } }) {
  return (
    <div className="flex flex-col gap-1">
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <h1 className="font-head text-xl font-extrabold">{title}</h1>
      {text && <p className="text-sm text-ink-soft">{text}</p>}
    </div>
  );
}

export function NotReady({ title = "Revision & Practice" }: { title?: string }) {
  return (
    <div className="flex flex-col gap-4">
      <RevisionHeader title={title} />
      <EmptyState title="Not available yet" description="The Revision Centre is being set up. Please check again soon." />
    </div>
  );
}

const SCHOOL_GRADES = GRADE_OPTIONS.filter((g) => g.code.startsWith("G"));

export function GradeTabs({ grade, mine, href }: { grade: GradeCode | null; mine?: GradeCode | null; href: (grade: string) => string }) {
  return (
    <nav aria-label="Grades" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
      {/* The learner's own grade first (for staff, the one on show), so it is on the screen on a phone. */}
      {[...SCHOOL_GRADES].sort((a, b) => Number(b.code === (mine ?? grade)) - Number(a.code === (mine ?? grade))).map((g) => (
        <Link key={g.code} href={href(g.code)} aria-current={grade === g.code ? "page" : undefined} className={pill(grade === g.code)}>
          {g.label}{mine === g.code ? " · Mine" : ""}
        </Link>
      ))}
    </nav>
  );
}

const ICONS: [RegExp, string][] = [
  [/math/i, "🔢"], [/english|literature/i, "📖"], [/kiswahili|fasihi/i, "🗣️"], [/integrated science|science &/i, "🔬"], [/biology/i, "🧬"], [/chemistry/i, "⚗️"],
  [/physics/i, "🧲"], [/agriculture/i, "🌱"], [/geography/i, "🌍"], [/history/i, "🏛️"], [/social/i, "🗺️"], [/technical/i, "🛠️"], [/computer/i, "💻"], [/business/i, "💼"],
  [/religious/i, "🕊️"], [/music/i, "🎵"], [/theatre/i, "🎭"], [/sport|recreation/i, "🏅"], [/art|creative/i, "🎨"], [/environment/i, "🌳"], [/language/i, "🔤"], [/service/i, "🤝"],
];
export const subjectIcon = (name: string) => ICONS.find(([re]) => re.test(name))?.[1] ?? "📘";

const COLOURS: Record<string, string> = { cyan: "var(--cyan)", orange: "var(--orange)", red: "var(--red)", blue: "var(--blue)" };
export const subjectColour = (color: string) => COLOURS[color] ?? COLOURS.cyan;

/** A filled bar with its number in words beside it, so colour is never the only sign. */
export function PercentBar({ percent, colour = "var(--cyan)", label }: { percent: number; colour?: string; label: string }) {
  return (
    <div role="img" aria-label={`${label}: ${percent}%`} className="h-2.5 w-full overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, percent))}%`, background: colour }} />
    </div>
  );
}

export function LevelBadge({ level }: { level: TopicLevel | null }) {
  return level ? <Badge tone={TOPIC_LEVEL[level].tone}>{TOPIC_LEVEL[level].label}</Badge> : null;
}

export function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <Card>
      <p className="text-2xl font-extrabold">{value}</p>
      <p className="text-xs text-ink-faint">{label}</p>
    </Card>
  );
}

export const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Nairobi" });

export function ResultList({ rows, href }: { rows: ResultRow[]; href?: (id: string) => string }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => {
        const percent = percentOf(r.marks_obtained, r.total_marks);
        const card = (
          <Card className={`flex items-center justify-between gap-3 ${href ? "hover:border-brand-cyan-deep" : ""}`}>
            <div className="min-w-0">
              <p className="text-sm font-semibold">{r.title}</p>
              <p className="text-xs text-ink-faint">
                {dayText(r.submitted_at)} · {markText(r.marks_obtained)} of {r.total_marks} marks{r.review_count > 0 ? " · a teacher may still check a written answer" : ""}
              </p>
            </div>
            <Badge tone={percent >= 80 ? "success" : percent >= 50 ? "info" : "warning"}>{percent}%</Badge>
          </Card>
        );
        return <li key={r.id}>{href ? <Link href={href(r.id)} className="block">{card}</Link> : card}</li>;
      })}
    </ul>
  );
}

/** Totals, subjects, topics and recent tests: a student's own page and their coach's report show the same. */
export function ProgressView({ p, resultHref, staff }: { p: StudentProgress; resultHref?: (id: string) => string; staff?: boolean }) {
  const by = (level: TopicLevel) => p.topics.filter((t) => t.level === level);
  const history = [...p.recent].reverse();
  const title = "font-head text-lg font-extrabold";
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat value={p.tests} label="Tests completed" />
        <Stat value={p.average === null ? "–" : `${Math.round(p.average)}%`} label="Average score" />
        <Stat value={p.subjects.length} label="Subjects practised" />
        <Stat value={by("mastered").length} label="Topics mastered" />
      </div>
      {history.length > 1 && (
        <section className="flex flex-col gap-2">
          <h2 className={title}>Improvement over time</h2>
          <Card>
            <ol className="flex h-40 items-end gap-2" aria-label="Score in each of the latest tests, oldest first">
              {history.map((r) => {
                const percent = percentOf(r.marks_obtained, r.total_marks);
                return (
                  <li key={r.id} className="flex h-full min-w-0 max-w-14 flex-1 flex-col items-center justify-end gap-1" title={`${r.title}, ${dayText(r.submitted_at)}`}>
                    <span className="keep-words text-[11px] font-semibold">{percent}%</span>
                    <span aria-hidden="true" className="w-full rounded-t-md" style={{ height: `${Math.max(3, percent)}%`, background: "var(--cyan)" }} />
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-xs text-ink-faint">The latest {history.length} tests, oldest on the left.</p>
          </Card>
        </section>
      )}
      {p.subjects.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={title}>Subjects</h2>
          <Card className="flex flex-col gap-4">
            {p.subjects.map((s) => (
              <div key={s.id} className="flex flex-col gap-1">
                <p className="flex justify-between gap-3 text-sm"><span className="font-semibold"><span aria-hidden="true">{subjectIcon(s.name)} </span>{s.name}</span><span className="keep-words">{s.percent}%</span></p>
                <PercentBar percent={s.percent} colour={subjectColour(s.color)} label={s.name} />
                <p className="text-xs text-ink-faint">{s.mastered} of {s.topics} practised topic{s.topics === 1 ? "" : "s"} mastered</p>
              </div>
            ))}
          </Card>
        </section>
      )}
      {(["revise", "learning", "mastered"] as const).map((level) => by(level).length > 0 && (
        <section key={level} className="flex flex-col gap-2">
          <h2 className={title}>{{ revise: "Topics that need revision", learning: staff ? "Topics that are getting better" : "Topics you are getting better at", mastered: "Topics mastered" }[level]}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {by(level).map((t) => (
              <li key={t.id}>
                <Card className="flex h-full items-center justify-between gap-3">
                  <div className="min-w-0"><p className="text-sm font-semibold">{t.name}</p><p className="text-xs text-ink-faint">{t.subject} · {GRADE_OPTIONS.find((g) => g.code === t.grade)?.label}</p></div>
                  <Badge tone={TOPIC_LEVEL[level].tone}>{t.percent}%</Badge>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {p.recent.length > 0 && (
        <section className="flex flex-col gap-2"><h2 className={title}>Previous results</h2><ResultList rows={p.recent} href={resultHref} /></section>
      )}
    </>
  );
}

export function Pager({ page, more, href }: { page: number; more: boolean; href: (page: number) => string }) {
  if (page === 1 && !more) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3">
      {page > 1 ? <Link href={href(page - 1)} className={pill(false)}>← Previous</Link> : <span />}
      <span className="text-xs text-ink-faint">Page {page}</span>
      {more ? <Link href={href(page + 1)} className={pill(false)}>Next →</Link> : <span />}
    </nav>
  );
}
