import Image from "next/image";
import { Badge } from "@/components/ui/Card";
import { LevelBadge } from "@/components/progress/shared";
import { CONTACT_EMAIL } from "@/lib/legal";
import { LEVELS, formatDay, periodLabel } from "@/lib/progress/rules";
import type { ReportView } from "@/lib/progress/queries";

// The official MTH "Student Assessment Report Form" on screen and on paper: same title, fields, four-level
// scale, remarks, signature block and contact line. Only the activity and its skill areas change.

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0 border-b border-line pb-1.5">
      <dt className="text-xs font-semibold text-ink-faint">{label}</dt>
      <dd className="text-sm font-semibold text-ink">{value || "—"}</dd>
    </div>
  );
}

function SignatureLine({ label }: { label: string }) {
  return (
    <div>
      <div className="h-8 border-b border-ink" />
      <p className="mt-1 text-xs text-ink-soft">{label}</p>
    </div>
  );
}

export function ReportDocument({ report }: { report: ReportView }) {
  return (
    <article className="w-full min-w-0 overflow-hidden rounded-[var(--radius-brand)] border border-line bg-surface shadow-[var(--shadow-sm)] print:rounded-none print:border-0 print:shadow-none">
      <div className="flex h-1.5 [print-color-adjust:exact]" aria-hidden="true">
        <span className="flex-1 bg-[#00ADEF]" />
        <span className="flex-1 bg-[#F7941D]" />
        <span className="flex-1 bg-[#ED1B24]" />
      </div>
      <div className="flex flex-col gap-5 p-4 sm:p-6 print:gap-4 print:px-0 print:py-4">
        <header className="flex items-center gap-3">
          <Image
            src="/icons/logo-mark.png"
            alt="Modern Talent Hub"
            width={340}
            height={278}
            loading="eager"
            className="h-14 w-14 shrink-0 object-contain"
          />
          <div className="min-w-0">
            <h1 className="font-head text-base font-extrabold uppercase leading-tight sm:text-lg">
              {report.activityTitle} — Student Assessment Report Form
            </h1>
            <p className="text-sm text-ink-soft">{periodLabel(report)}</p>
            {report.status === "draft" && (
              <div className="mt-1">
                <Badge tone="warning">Draft, not published</Badge>
              </div>
            )}
          </div>
        </header>

        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-2">
          <Detail label="Student Name" value={report.studentName} />
          <Detail label="School Name" value={report.schoolName} />
          <Detail label="Activity Level" value={report.activityLevel} />
          <Detail label="Term" value={periodLabel(report)} />
          <Detail label="Coach Name" value={report.coachName} />
          <Detail label="Date" value={formatDay(report.reportDate)} />
        </dl>

        <section aria-labelledby="areas-heading">
          <h2 id="areas-heading" className="mb-2 font-head text-sm font-bold">
            Areas of Achievement
          </h2>
          {report.ratings.length === 0 && <p className="text-sm text-ink-soft">No skill areas added yet.</p>}

          {/* Phones: one line per skill. The form's five-column table doesn't fit a narrow screen. */}
          <ul className="flex flex-col divide-y divide-line sm:hidden print:hidden">
            {report.ratings.map((r) => (
              <li key={r.skill} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 text-sm font-semibold">{r.skill}</span>
                {r.level ? <LevelBadge level={r.level} /> : <span className="text-xs text-ink-faint">Not rated</span>}
              </li>
            ))}
          </ul>

          {report.ratings.length > 0 && (
            <table className="hidden w-full table-fixed border-collapse text-sm sm:table print:table">
              <thead>
                <tr>
                  <th scope="col" className="border border-line bg-surface-2 p-2 text-left">
                    Skill area
                  </th>
                  {LEVELS.map((l) => (
                    <th key={l.id} scope="col" className="border border-line bg-surface-2 p-2 text-center text-xs">
                      {l.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.ratings.map((r) => (
                  <tr key={r.skill}>
                    <th scope="row" className="border border-line p-2 text-left font-semibold">
                      {r.skill}
                    </th>
                    {LEVELS.map((l) => (
                      <td key={l.id} className="border border-line p-2 text-center font-bold">
                        {r.level === l.id && (
                          <span role="img" aria-label={l.label}>
                            ✓
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section aria-labelledby="remarks-heading">
          <h2 id="remarks-heading" className="mb-1 font-head text-sm font-bold">
            Coach Remarks
          </h2>
          <p className="whitespace-pre-wrap text-sm text-ink-soft">{report.remarks || "No remarks."}</p>
        </section>

        {/* Signed by hand, so only on paper. */}
        <section aria-label="Signatures" className="hidden break-inside-avoid grid-cols-2 gap-x-8 gap-y-3 print:grid">
          <SignatureLine label={`Coach Name: ${report.coachName}`} />
          <SignatureLine label="Coach Signature" />
          <SignatureLine label="Teacher’s Signature" />
          <SignatureLine label="Date" />
        </section>

        <footer className="border-t border-line pt-3 text-center text-xs text-ink-faint">
          Modern Talent Hub | Thika, Nairobi, Kenya | 0784 552 793 / 0747 859 353 | {CONTACT_EMAIL}
        </footer>
      </div>
    </article>
  );
}
