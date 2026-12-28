import { NotReady, Pager, ResultList, RevisionHeader } from "@/components/revision/shared";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { getMyResults } from "@/lib/revision/service";
import { one, revisionContext, whenReady, type Search } from "@/lib/revision/pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "My results" };
const BASE = "/student/subjects/revision";
const SIZE = 20;

export default async function ResultsPage({ searchParams }: { searchParams: Search }) {
  const page = Math.min(1000, Math.max(1, Math.floor(Number(one((await searchParams).page))) || 1));
  const { userId, admin } = await revisionContext();
  const rows = await whenReady(() => getMyResults(admin, userId, SIZE + 1, (page - 1) * SIZE));
  if (!rows) return <NotReady title="My results" />;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={{ href: BASE, label: "Revision & Practice" }} title="My results" text="Every test you have finished. Tap one to read the explanations again." />
      {rows.length === 0 ? <EmptyState title="No results here yet" description="Finish a test and it will show here." action={<LinkButton href={BASE}>Start practising</LinkButton>} /> : <ResultList rows={rows.slice(0, SIZE)} href={(id) => `${BASE}/results/${id}`} />}
      <Pager page={page} more={rows.length > SIZE} href={(n) => `${BASE}/results?page=${n}`} />
    </div>
  );
}
