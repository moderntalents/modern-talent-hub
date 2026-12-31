import Link from "next/link";
import { GradePicker } from "../GradePicker";
import { ChangeFaith, FaithChoice } from "@/components/revision/FaithChoice";
import { StartButton } from "@/components/revision/StartButton";
import { GradeTabs, NotReady, PercentBar, RevisionHeader, dayText, subjectColour, subjectIcon } from "@/components/revision/shared";
import { LinkButton } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { gradeLabel } from "@/lib/education";
import { getCatalogue, getMyAssignments, getMyProgress } from "@/lib/revision/service";
import { byPathway, mathsFor } from "@/lib/revision/rules";
import { FAITHS, isReligious } from "@/lib/revision/faith";
import { LITTLE_COUNT, isLittleGrade } from "@/lib/revision/speech";
import { chosenFaith, one, revisionContext, studentGrade, whenReady, type Search } from "@/lib/revision/pages";

export const dynamic = "force-dynamic";
export const metadata = { title: "Revision & Practice" };

const BASE = "/student/subjects/revision";

/** School Subjects -> Revision & Practice: where a student chooses what to practise. Free, with no limits. */
export default async function RevisionHome({ searchParams }: { searchParams: Search }) {
  const { userId, admin } = await revisionContext();
  const { grade, mine } = await studentGrade(userId, one((await searchParams).grade));
  const data = await whenReady(() => Promise.all([grade ? getCatalogue(admin, grade) : [], getMyProgress(admin, userId), getMyAssignments(admin, userId)]));
  if (!data) return <NotReady />;
  const [subjects, progress, set] = data;
  const chosen = await chosenFaith();
  const g = `grade=${grade}`;
  const faith = isLittleGrade(grade) ? FAITHS.find((f) => f.id === chosen) : undefined;
  const senior = grade === "G10" || grade === "G11" || grade === "G12";
  const ready = subjects.filter((s) => s.questions > 0);
  const weak = progress.topics.filter((t) => t.grade === grade && t.percent < 80);
  const unfinished = progress.unfinished[0];

  const subjectCard = (s: (typeof subjects)[number]) => {
    const p = progress.subjects.find((x) => x.id === s.id);
    const card = (
      <Card className={`flex h-full flex-col gap-3 ${s.questions ? "hover:border-brand-cyan-deep" : "bg-surface-2"}`}>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl" style={{ background: `color-mix(in srgb, ${subjectColour(s.color)} 20%, transparent)` }}>{subjectIcon(s.name)}</span>
          <div className="min-w-0">
            <p className="font-semibold leading-tight">{s.name}</p>
            <p className="text-xs text-ink-faint">{s.questions ? `${s.topics} topic${s.topics === 1 ? "" : "s"} · ${s.questions} question${s.questions === 1 ? "" : "s"}` : "Coming soon"}</p>
            {mathsFor(s.name) && <p className="text-xs text-ink-soft">{mathsFor(s.name)}</p>}
          </div>
        </div>
        {p && <div className="flex items-center gap-2"><PercentBar percent={p.percent} colour={subjectColour(s.color)} label={s.name} /><span className="keep-words text-xs font-semibold">{p.percent}%</span></div>}
      </Card>
    );
    return s.questions ? <Link key={s.id} href={`${BASE}/topics?${g}&subject=${s.id}`} className="block">{card}</Link> : <div key={s.id}>{card}</div>;
  };

  const tiles = [
    { href: "#subjects", icon: "📚", title: "Browse Subjects", text: "Pick a subject", colour: "var(--cyan)" },
    { href: `${BASE}/topics?${g}`, icon: "🧭", title: "Browse Topics", text: "Strands and topics", colour: "var(--orange)" },
    { href: `${BASE}/start?mode=quick&${g}`, icon: "⚡", title: "Quick Practice", text: "A few questions, no clock", colour: "var(--red)" },
    { href: `${BASE}/start?mode=random&${g}`, icon: "🎲", title: "Random Quiz", text: "A surprise mix", colour: "var(--blue)" },
    { href: `${BASE}/start?mode=timed&${g}`, icon: "⏱️", title: "Timed Tests", text: "Beat the clock", colour: "var(--orange)" },
    { href: `${BASE}/start?mode=exam&${g}`, icon: "📝", title: "Full Practice Examinations", text: "Like the real thing", colour: "var(--red)" },
    { href: `${BASE}/papers?${g}`, icon: "📄", title: "Papers & Mock Exams", text: "Set by teachers", colour: "var(--blue)" },
    { href: `${BASE}/results`, icon: "🏆", title: "My Results", text: `${progress.tests} test${progress.tests === 1 ? "" : "s"} done`, colour: "var(--cyan)" },
    { href: `${BASE}/progress`, icon: "📈", title: "My Progress", text: progress.average === null ? "See how you improve" : `Average ${Math.round(progress.average)}%`, colour: "var(--success)" },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <RevisionHeader back={{ href: "/student/subjects", label: "Subjects" }} title="Revision & Practice" text="Practise what you learn at school, see your marks at once and get better. It's free." />

      {unfinished && (
        <Card className="flex flex-col gap-3 border-brand-cyan-deep sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-semibold"><span aria-hidden="true">▶️ </span>Continue Revision</p>
            <p className="text-sm text-ink-soft">{unfinished.title} · {unfinished.answered} of {unfinished.question_count} answered</p>
          </div>
          <LinkButton href={`${BASE}/test/${unfinished.id}`}>Continue</LinkButton>
        </Card>
      )}

      {set.length > 0 && (
        <section aria-labelledby="set-title" className="flex flex-col gap-2">
          <h2 id="set-title" className="font-head text-lg font-extrabold">Set for you</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {set.map((p) => (
              <li key={p.id}>
                <Card className="flex h-full flex-col gap-2 border-brand-cyan-deep">
                  <div className="flex items-start justify-between gap-2"><p className="font-semibold">{p.title}</p>{p.done_at ? <Badge tone="success">Done</Badge> : p.late && <Badge tone="warning">Late</Badge>}</div>
                  <p className="text-xs text-ink-faint">{p.subject} · {p.questions} question{p.questions === 1 ? "" : "s"} · {p.marks} marks · {p.minutes ? `${p.minutes} minute${p.minutes === 1 ? "" : "s"}` : "no clock"}</p>
                  <p className="text-sm text-ink-soft">{p.set_by ? `From ${p.set_by}. ` : ""}{p.due_at ? `Finish by ${dayText(p.due_at)}.` : ""}</p>
                  <div className="mt-auto pt-1">
                    {p.open_id ? <LinkButton href={`${BASE}/test/${p.open_id}`}>Continue</LinkButton>
                      : p.attempt_id ? <LinkButton variant="outline" href={`${BASE}/results/${p.attempt_id}`}>See my result</LinkButton>
                      : <StartButton choice={{ mode: "assessment", assessmentId: p.id }}>{p.minutes ? "Start the clock" : "Start"}</StartButton>}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!mine && <Card className="flex flex-col gap-2"><p className="text-sm font-semibold">Choose your grade to see your subjects</p><GradePicker /></Card>}
      <GradeTabs grade={grade} mine={mine} href={(x) => `${BASE}?grade=${x}`} />

      {!grade ? (
        <EmptyState title="Which grade are you in?" description="Pick a grade above to start practising." />
      ) : isLittleGrade(grade) ? (
        <section aria-labelledby="play-title" className="flex flex-col gap-3">
          <h2 id="play-title" className="font-head text-lg font-extrabold">{gradeLabel(grade)}: tap and learn</h2>
          <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm text-ink-soft"><span className="font-semibold">For the grown-up:</span> sit together and turn the sound up. The phone reads each question and your child taps a picture. There are only {LITTLE_COUNT} questions and no clock.</p>
          {ready.length === 0 && <EmptyState title={`${gradeLabel(grade)} questions are coming soon`} description="We are adding questions for more grades. Try another grade above for now." />}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ready.map((s) => (
              <Card key={s.id} className="flex h-full flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl" style={{ background: `color-mix(in srgb, ${subjectColour(s.color)} 20%, transparent)` }}>{subjectIcon(s.name)}</span>
                  <p className="min-w-0 font-semibold leading-tight">{isReligious(s.name) && faith ? faith.name : s.name}</p>
                </div>
                {isReligious(s.name) ? (faith ? (
                  <div className="mt-auto flex flex-col gap-2">
                    <LinkButton href={`${BASE}/topics?${g}&subject=${s.id}`} ariaLabel={`Play ${faith.name}`}>▶️ Choose and play</LinkButton>
                    <ChangeFaith />
                  </div>
                ) : <FaithChoice />) : <div className="mt-auto flex flex-col gap-2">
                  <StartButton choice={{ mode: "quick", grade, subjectId: s.id, count: LITTLE_COUNT }} className="w-full">▶️ Play</StartButton>
                  <LinkButton variant="outline" compact href={`${BASE}/topics?${g}&subject=${s.id}`} ariaLabel={`Topics in ${s.name}`}>Choose a topic</LinkButton>
                </div>}
              </Card>
            ))}
          </div>
          <LinkButton variant="outline" href={`${BASE}/results`}>🏆 What we have done</LinkButton>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {tiles.map((t) => (
              <Link key={t.title} href={t.href} className="block">
                <Card className="flex h-full flex-col gap-1 border-t-4 hover:border-brand-cyan-deep">
                  <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl" style={{ background: `color-mix(in srgb, ${t.colour} 18%, transparent)` }}>{t.icon}</span>
                  <p className="font-semibold leading-tight">{t.title}</p>
                  <p className="text-xs text-ink-faint">{t.text}</p>
                </Card>
              </Link>
            ))}
          </div>

          {weak.length > 0 && (
            <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><p className="font-semibold">Practise Again</p><p className="text-sm text-ink-soft">A test on the topics you find hardest: {weak.slice(0, 3).map((t) => t.name).join(", ")}.</p></div>
              <StartButton choice={{ mode: "weak", grade, count: 10 }}>Practise again</StartButton>
            </Card>
          )}

          <section id="subjects" aria-labelledby="subjects-title" className="flex scroll-mt-20 flex-col gap-3">
            <h2 id="subjects-title" className="font-head text-lg font-extrabold">{gradeLabel(grade)} subjects</h2>
            {ready.length === 0 && <EmptyState title={`${gradeLabel(grade)} questions are coming soon`} description="We are adding questions for more grades. Try another grade above for now." />}
            {senior ? (
              <>
                {byPathway(ready).map((group) => (
                  <section key={group.name} aria-label={group.name} className="flex flex-col gap-2">
                    <h3 className="font-head text-base font-bold">{group.name}</h3>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{group.subjects.map(subjectCard)}</div>
                  </section>
                ))}
                {ready.length > 0 && ready.length < subjects.length && <p className="text-sm text-ink-soft"><span className="font-semibold">Coming soon:</span> {subjects.filter((s) => !s.questions).map((s) => s.name).join(", ")}.</p>}
              </>
            ) : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{subjects.map(subjectCard)}</div>}
          </section>
        </>
      )}
      <p className="text-xs text-ink-faint">These are original practice questions, not official KNEC examination questions. Any official paper is clearly marked.</p>
    </div>
  );
}
