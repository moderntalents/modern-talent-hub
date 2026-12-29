import { StartButton } from "@/components/revision/StartButton";
import { GradeTabs, NotReady, RevisionHeader } from "@/components/revision/shared";
import { Badge, Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { gradeLabel } from "@/lib/education";
import { getPapers } from "@/lib/revision/service";
import { one, revisionContext, studentGrade, whenReady, type Search } from "@/lib/revision/pages";
import type { AssessmentKind } from "@/lib/revision/rules";

export const dynamic = "force-dynamic";
export const metadata = { title: "Papers & mock exams" };
const BASE = "/student/subjects/revision";

const SECTIONS: { kind: AssessmentKind; title: string; text: string }[] = [
  { kind: "mock_exam", title: "Mock examinations", text: "Practice exams put together by teachers. They are not official papers." },
  { kind: "practice_paper", title: "Practice papers", text: "Exam-style questions written for practice." },
  { kind: "topic_test", title: "Topic assessments", text: "Short tests on one part of a subject." },
  { kind: "past_paper", title: "Official past papers", text: "Real past papers, shown only when Modern Talent Hub has permission to use them." },
];

export default async function PapersPage({ searchParams }: { searchParams: Search }) {
  const { userId, admin } = await revisionContext();
  const { grade, mine } = await studentGrade(userId, one((await searchParams).grade));
  const papers = await whenReady(async () => (grade ? getPapers(admin, grade) : []));
  if (!papers) return <NotReady title="Papers & mock exams" />;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <RevisionHeader back={{ href: grade ? `${BASE}?grade=${grade}` : BASE, label: "Revision & Practice" }} title="Papers & mock exams" text="Whole papers to try when you feel ready." />
      <GradeTabs grade={grade} mine={mine} href={(g) => `${BASE}/papers?grade=${g}`} />
      {papers.length === 0 && <EmptyState title={grade ? `No ${gradeLabel(grade)} papers yet` : "Pick a grade"} description="Papers appear here as soon as teachers publish them. You can take a Full Practice Examination any time." />}
      {SECTIONS.map((s) => {
        const rows = papers.filter((p) => p.kind === s.kind);
        return rows.length > 0 && (
          <section key={s.kind} className="flex flex-col gap-2">
            <h2 className="font-head text-lg font-extrabold">{s.title}</h2>
            <p className="text-sm text-ink-soft">{s.text}</p>
            <ul className="grid gap-3 md:grid-cols-2">
              {rows.map((p) => (
                <li key={p.id}>
                  <Card className="flex h-full flex-col gap-2">
                    <div className="flex items-start justify-between gap-2"><p className="font-semibold">{p.title}</p>{p.kind === "past_paper" && <Badge tone="success">Official</Badge>}</div>
                    <p className="text-xs text-ink-faint">{p.subject} · {p.questions} questions · {p.marks} marks · {p.minutes ? `${p.minutes} minute${p.minutes === 1 ? "" : "s"}` : "no clock"}</p>
                    {p.instructions && <p className="whitespace-pre-wrap text-sm text-ink-soft">{p.instructions}</p>}
                    {p.permission && <p className="text-xs text-ink-faint">{p.permission}</p>}
                    <div className="mt-auto pt-1"><StartButton choice={{ mode: "assessment", assessmentId: p.id }}>{p.minutes ? "Start the clock" : "Start"}</StartButton></div>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
