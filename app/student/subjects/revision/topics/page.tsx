import Link from "next/link";
import { GradeTabs, LevelBadge, NotReady, RevisionHeader, pill, subjectIcon } from "@/components/revision/shared";
import { ChangeFaith, FaithChoice } from "@/components/revision/FaithChoice";
import { StartButton } from "@/components/revision/StartButton";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { gradeLabel } from "@/lib/education";
import { isUuid } from "@/lib/messages/rules";
import { getCatalogue, getTopics } from "@/lib/revision/service";
import { isReligious, topicsFor } from "@/lib/revision/faith";
import { LITTLE_COUNT, isLittleGrade } from "@/lib/revision/speech";
import { chosenFaith, one, revisionContext, studentGrade, whenReady, type Search } from "@/lib/revision/pages";
import type { TopicRow } from "@/lib/revision/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Topics" };
const BASE = "/student/subjects/revision";

export default async function TopicsPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const { userId, admin } = await revisionContext();
  const { grade, mine } = await studentGrade(userId, one(sp.grade));
  if (!grade) return <div className="flex flex-col gap-4"><RevisionHeader back={{ href: BASE, label: "Revision & Practice" }} title="Topics" /><GradeTabs grade={null} href={(g) => `${BASE}/topics?grade=${g}`} /></div>;
  const little = isLittleGrade(grade);
  const wanted = one(sp.subject);
  const data = await whenReady(() => Promise.all([getCatalogue(admin, grade), getTopics(admin, userId, grade, isUuid(wanted) ? wanted! : null)]));
  if (!data) return <NotReady title="Topics" />;
  const faith = little ? await chosenFaith() : null;
  const [catalogue, found] = data;
  const topics = little ? topicsFor(found, faith) : found;
  const subjects = catalogue.filter((s) => s.questions > 0);
  const subject = subjects.find((s) => s.id === wanted);
  const strands = new Map<string, TopicRow[]>();
  for (const t of topics) {
    const key = `${subject ? "" : `${t.subject} · `}${t.strand}`;
    strands.set(key, [...(strands.get(key) ?? []), t]);
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={{ href: `${BASE}?grade=${grade}`, label: "Revision & Practice" }} title={subject ? `${subjectIcon(subject.name)} ${subject.name}` : "Browse topics"} text={`${gradeLabel(grade)} strands and topics.`} />
      <GradeTabs grade={grade} mine={mine} href={(g) => `${BASE}/topics?grade=${g}`} />
      <nav aria-label="Subjects" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
        <Link href={`${BASE}/topics?grade=${grade}`} aria-current={!subject ? "page" : undefined} className={pill(!subject)}>All subjects</Link>
        {subjects.map((s) => <Link key={s.id} href={`${BASE}/topics?grade=${grade}&subject=${s.id}`} aria-current={s === subject ? "page" : undefined} className={pill(s === subject)}>{s.name}</Link>)}
      </nav>
      {subject && !little && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <LinkButton href={`${BASE}/start?mode=quick&grade=${grade}&subject=${subject.id}`}>⚡ Quick practice</LinkButton>
          <LinkButton variant="outline" href={`${BASE}/start?mode=timed&grade=${grade}&subject=${subject.id}`}>⏱️ Timed test</LinkButton>
          <LinkButton variant="outline" href={`${BASE}/start?mode=exam&grade=${grade}&subject=${subject.id}`}>📝 Practice exam</LinkButton>
        </div>
      )}
      {little && isReligious(subject?.name) && (faith ? <ChangeFaith /> : <Card><FaithChoice /></Card>)}
      {topics.length === 0 && !(little && isReligious(subject?.name) && !faith) && <EmptyState title="No topics here yet" description="Questions for this choice are coming soon." />}
      {[...strands].map(([strand, rows]) => (
        <section key={strand} className="flex flex-col gap-2">
          <h2 className="font-head text-base font-extrabold">{strand}</h2>
          <ul className="grid gap-2 md:grid-cols-2">
            {rows.map((t) => (
              <li key={t.id}>
                <Card className="flex h-full flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="font-semibold">{t.name}</p><p className="text-xs text-ink-faint">{t.sub_strand} · {t.questions} question{t.questions === 1 ? "" : "s"}{t.percent === null || little ? "" : ` · your score ${t.percent}%`}</p></div>
                    {!little && <LevelBadge level={t.level} />}
                  </div>
                  {t.outcomes.length > 0 && <ul className="list-disc pl-5 text-xs text-ink-soft">{t.outcomes.map((o) => <li key={o}>{o}</li>)}</ul>}
                  <div className="mt-auto">{little ? <StartButton variant="outline" choice={{ mode: "topic", grade, topicId: t.id, count: LITTLE_COUNT }}>▶️ Play</StartButton> : <LinkButton variant="outline" compact href={`${BASE}/start?mode=topic&grade=${grade}&topic=${t.id}`} ariaLabel={`Practise ${t.name}`}>Practise</LinkButton>}</div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
