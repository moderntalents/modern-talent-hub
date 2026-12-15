import Link from "next/link";
import { Badge, Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LEVEL_TONE, SETUP_MISSING_MESSAGE, formatDay, levelLabel, periodLabel, type AchievementLevel } from "@/lib/progress/rules";
import type { ReportSummary } from "@/lib/progress/queries";

// Small pieces shared by the coach, student and administrator progress pages.

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">{children}</h2>;
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="self-start text-sm font-semibold text-brand-cyan-deep print:hidden">
      ← {children}
    </Link>
  );
}

export function LevelBadge({ level }: { level: AchievementLevel | null }) {
  return level ? <Badge tone={LEVEL_TONE[level]}>{levelLabel(level)}</Badge> : null;
}

export function NotSetUp() {
  return <EmptyState title="Not available yet" description={SETUP_MISSING_MESSAGE} />;
}

/** One progress note as it is read (the coach's editable version wraps this). */
export function EntryBody({
  entry,
  byline,
}: {
  entry: { date: string; skill: string | null; level: AchievementLevel | null; note: string };
  byline?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-xs font-semibold text-ink-faint">{formatDay(entry.date)}</p>
        <LevelBadge level={entry.level} />
      </div>
      {entry.skill && <p className="text-sm font-semibold">{entry.skill}</p>}
      <p className="whitespace-pre-wrap text-sm text-ink-soft">{entry.note}</p>
      {byline && <p className="text-xs text-ink-faint">{byline}</p>}
    </div>
  );
}

/** A row that opens one term report. */
export function ReportLink({
  report,
  href,
  detail,
  showStatus,
}: {
  report: ReportSummary;
  href: string;
  detail: string;
  showStatus?: boolean;
}) {
  const published = report.status === "published";
  return (
    <Link href={href} className="block min-w-0">
      <Card className="flex items-center justify-between gap-3 hover:border-brand-cyan-deep">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{periodLabel(report)}</p>
          <p className="text-xs text-ink-faint">{detail}</p>
        </div>
        {showStatus ? (
          <Badge tone={published ? "success" : "warning"}>{published ? "Published" : "Draft"}</Badge>
        ) : (
          <span className="keep-words shrink-0 text-sm font-semibold text-brand-cyan-deep">Open</span>
        )}
      </Card>
    </Link>
  );
}
