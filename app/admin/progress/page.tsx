import { Button, LinkButton } from "@/components/ui/Button";
import { Card, Field, Select } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { BackLink, EntryBody, NotSetUp, ReportLink, SectionTitle } from "@/components/progress/shared";
import { countReports, listEntries, listReports, whenSetUp } from "@/lib/progress/queries";
import { parsePeriod, periodLabel, periodSlug, writablePeriods } from "@/lib/progress/rules";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

/** Oversight for administrators: every report and note, to read. Only the coach who wrote them can change them. */
export default async function AdminProgressPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const one = (key: string): string => {
    const value = sp[key];
    return typeof value === "string" ? value : "";
  };
  const period = parsePeriod(one("term"));
  const status = one("status") === "draft" ? "draft" : one("status") === "published" ? "published" : undefined;
  const page = Math.min(Math.max(1, Number.parseInt(one("page"), 10) || 1), 1000);

  const data = await whenSetUp(() =>
    Promise.all([
      countReports(),
      // One more than a page, to know whether there is a next one.
      listReports({ status, period: period ?? undefined }, { from: (page - 1) * PAGE_SIZE, size: PAGE_SIZE + 1 }),
      listEntries({}, 10),
    ]),
  );
  const href = (n: number) => {
    const q = new URLSearchParams();
    if (period) q.set("term", periodSlug(period));
    if (status) q.set("status", status);
    if (n > 1) q.set("page", String(n));
    return `/admin/progress${q.size ? `?${q}` : ""}`;
  };
  const heading = (
    <div className="flex flex-col gap-2">
      <BackLink href="/admin">Admin home</BackLink>
      <h1 className="font-head text-xl font-extrabold">Student progress &amp; reports</h1>
      <p className="text-sm text-ink-soft">Read-only. Only the coach who wrote a record can change it.</p>
    </div>
  );
  if (!data) {
    return (
      <div className="flex min-w-0 flex-col gap-6">
        {heading}
        <NotSetUp />
      </div>
    );
  }
  const [counts, reports, notes] = data;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {heading}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { n: counts.published, label: "Published reports" },
          { n: counts.drafts, label: "Draft reports" },
          { n: counts.notes, label: "Progress notes" },
        ].map(({ n, label }) => (
          <Card key={label} className="min-w-0">
            <p className="text-2xl font-extrabold">{n}</p>
            <p className="text-xs text-ink-faint">{label}</p>
          </Card>
        ))}
      </div>

      <section>
        <SectionTitle>Term reports</SectionTitle>
        <form className="mb-3 grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="Term" htmlFor="filter-term">
            <Select id="filter-term" name="term" defaultValue={period ? periodSlug(period) : ""}>
              <option value="">All terms</option>
              {writablePeriods().map((p) => (
                <option key={periodSlug(p)} value={periodSlug(p)}>
                  {periodLabel(p)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="filter-status">
            <Select id="filter-status" name="status" defaultValue={status ?? ""}>
              <option value="">All</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </Select>
          </Field>
          <Button type="submit" variant="outline" className="col-span-2 sm:col-span-1">
            Show
          </Button>
        </form>

        {reports.length === 0 ? (
          <EmptyState title="No reports found" />
        ) : (
          <div className="flex flex-col gap-2">
            {reports.slice(0, PAGE_SIZE).map((r) => (
              <ReportLink
                key={r.id}
                report={r}
                href={`/admin/progress/reports/${r.id}`}
                detail={`${r.studentName} · ${r.activityTitle} · Coach: ${r.coachName}`}
                showStatus
              />
            ))}
          </div>
        )}
        {(page > 1 || reports.length > PAGE_SIZE) && (
          <div className="mt-3 flex items-center justify-between gap-3">
            {page > 1 ? (
              <LinkButton href={href(page - 1)} variant="outline">
                Newer
              </LinkButton>
            ) : (
              <span />
            )}
            {reports.length > PAGE_SIZE && (
              <LinkButton href={href(page + 1)} variant="outline">
                Older
              </LinkButton>
            )}
          </div>
        )}
      </section>

      <section>
        <SectionTitle>Latest progress notes</SectionTitle>
        {notes.length === 0 ? (
          <EmptyState title="No progress notes yet" />
        ) : (
          <ul className="flex flex-col gap-2">
            {notes.map((e) => (
              <li key={e.id}>
                <Card>
                  <EntryBody entry={e} byline={`${e.studentName} · ${e.activityTitle} · Coach: ${e.coachName}`} />
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
