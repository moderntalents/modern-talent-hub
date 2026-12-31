import { notFound } from "next/navigation";
import { StartForm } from "@/components/revision/StartForm";
import { NotReady, RevisionHeader } from "@/components/revision/shared";
import { EmptyState } from "@/components/ui/EmptyState";
import { gradeLabel } from "@/lib/education";
import { getCatalogue, getTopics } from "@/lib/revision/service";
import { isReligious } from "@/lib/revision/faith";
import { isLittleGrade } from "@/lib/revision/speech";
import { one, revisionContext, studentGrade, whenReady, type Search } from "@/lib/revision/pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Start a test" };
const BASE = "/student/subjects/revision";

const MODES = {
  quick: { title: "⚡ Quick Practice", text: "A few questions to warm up. No clock." },
  random: { title: "🎲 Random Quiz", text: "A quick surprise mix: choose, tick or fill in." },
  timed: { title: "⏱️ Timed Test", text: "Answer as many as you can before the time ends." },
  exam: { title: "📝 Full Practice Examination", text: "A longer test in the style of an examination, with short and long written answers at the end." },
  topic: { title: "🧭 Topic practice", text: "Questions on one topic." },
} as const;

export default async function StartPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const mode = one(sp.mode) as keyof typeof MODES;
  if (!Object.hasOwn(MODES, mode ?? "")) notFound();
  const { userId, admin } = await revisionContext();
  const { grade } = await studentGrade(userId, one(sp.grade));
  if (!grade || (isLittleGrade(grade) && (mode === "timed" || mode === "exam"))) notFound();
  const data = await whenReady(() => Promise.all([getCatalogue(admin, grade), mode === "topic" ? getTopics(admin, userId, grade) : []]));
  if (!data) return <NotReady title="Start a test" />;
  const subjects = data[0].filter((s) => s.questions > 0 && !(isLittleGrade(grade) && isReligious(s.name))); // small children play CRE or IRE by topic only
  const topic = data[1].find((t) => t.id === one(sp.topic));
  if (mode === "topic" && !topic) notFound();
  const m = MODES[mode];
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <RevisionHeader back={{ href: `${BASE}?grade=${grade}`, label: "Revision & Practice" }} title={topic ? topic.name : m.title} text={topic ? `${topic.subject} · ${topic.strand} · ${gradeLabel(grade)}` : `${gradeLabel(grade)}. ${m.text}`} />
      {subjects.length === 0 && !topic ? (
        <EmptyState title={`${gradeLabel(grade)} questions are coming soon`} description="Please try another grade for now." />
      ) : (
        <StartForm mode={mode} grade={grade} topicId={topic?.id} subjects={subjects} subjectId={subjects.find((s) => s.id === one(sp.subject))?.id} />
      )}
    </div>
  );
}
