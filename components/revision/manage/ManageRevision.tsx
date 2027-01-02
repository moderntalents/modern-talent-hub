import Link from "next/link";
import { notFound } from "next/navigation";
import { LinkButton } from "@/components/ui/Button";
import { Badge, Card, Field, Input, Select } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { GRADE_OPTIONS, gradeLabel, isGradeCode, levelForGrade, levelShortName } from "@/lib/education";
import { isUuid } from "@/lib/messages/rules";
import { createClient } from "@/lib/supabase/server";
import { isAiOn } from "@/lib/revision/ai";
import * as s from "@/lib/revision/service";
import { lookAtMarking } from "@/lib/revision/marking-update";
import { starterQuestions } from "@/lib/revision/starter";
import { DECISIONS } from "@/lib/revision/starter/decisions";
import { mayPrint } from "@/lib/revision/paper";
import { one, revisionContext, whenReady } from "@/lib/revision/pages";
import { ORIGIN_SHORT, STATUSES, assessmentLabel, durationText, markText, percentOf, type Origin } from "@/lib/revision/rules";
import { GradeTabs, NotReady, Pager, PercentBar, ProgressView, RevisionHeader, dayText, pill } from "../shared";
import { RichText } from "../RichText";
import { AnswerReview } from "../AnswerReview";
import { AiWriter, EditorAccess, StarterButton } from "./AdminTools";
import { ApprovalMode } from "./ApprovalMode";
import { AssignForm } from "./AssignForm";
import { BringInButton, UpdateMarkingButton } from "./BringIn";
import { ChangeMarks } from "./ChangeMarks";
import { MarkingCard } from "./MarkingCard";
import { NewPaperForm } from "./NewPaperForm";
import { PrintedPaper } from "./PrintedPaper";
import { PrintPaperButton } from "./PrintPaperButton";
import { PaperBadge, PaperEditor, PublishButton } from "./PaperEditor";
import { QuestionEditor } from "./QuestionEditor";
import { ReviewList } from "./ReviewList";
import { TopicForm, type SubjectChoice } from "./TopicForm";

// The teacher and administrator side of the Revision Centre. Both areas show the same screens; what each person
// may see and do is decided by the database, and screens they can't use are not found.

type Sp = Record<string, string | string[] | undefined>;
interface Ctx { base: string; userId: string; admin: s.Admin; home: s.ManageHome; sp: Sp }
const SIZE = 20;
const pageOf = (sp: Sp) => Math.min(10000, Math.max(1, Math.floor(Number(one(sp.page))) || 1));
const query = (base: string, values: Record<string, string | number | null | undefined>) => {
  const qs = new URLSearchParams(Object.entries(values).flatMap(([k, v]) => (v === null || v === undefined || v === "" ? [] : [[k, String(v)]])));
  return qs.size ? `${base}?${qs}` : base;
};

async function getSubjects(): Promise<SubjectChoice[]> {
  const { data } = await (await createClient()).from("subjects").select("id, name, level").eq("active", true).order("level").order("order_index");
  return data ?? [];
}

export async function ManageRevision({ base, path, search }: { base: string; path: string[]; search: Sp }) {
  const { userId, admin } = await revisionContext();
  const ready = await whenReady(() => s.getManageHome(admin, userId));
  if (!ready) return <NotReady title="Revision Centre" />;
  const ctx: Ctx = { base, userId, admin, home: ready, sp: search };
  const [screen, id, sub, ...rest] = path;
  if (rest.length) notFound();
  if (sub) {
    if (screen === "students") return <StudentTest {...ctx} id={id} attemptId={sub} />;
    if (screen === "papers" && sub === "students" && ctx.home.manage) return <Assign {...ctx} id={id} />;
    if (screen === "papers" && (sub === "print" || sub === "guide") && ctx.home.manage) return <PrintScreen {...ctx} id={id} guide={sub === "guide"} />;
    notFound();
  }
  if (!screen) return <Home {...ctx} />;
  if (screen === "marking" && !id) return <Marking {...ctx} />;
  if (screen === "insights" && !id) return <InsightsScreen {...ctx} />;
  if (screen === "students") return id ? <Student {...ctx} id={id} /> : <Students {...ctx} />;
  if (screen === "approvals" && !id && ctx.home.admin) return <Approvals {...ctx} />;
  if (ctx.home.manage) {
    if (screen === "questions") return id ? <Editor {...ctx} id={id} /> : <Questions {...ctx} />;
    if (screen === "topics" && !id) return <Topics {...ctx} />;
    if (screen === "papers") return id ? <PaperScreen {...ctx} id={id} /> : <Papers {...ctx} />;
  }
  notFound();
}

const back = (base: string) => ({ href: base, label: "Revision Centre" });

async function Home({ base, userId, admin, home }: Ctx) {
  const [editors, topics, approval] = home.admin ? await Promise.all([s.listEditors(admin, userId), isAiOn() ? s.listManagedTopics(admin, userId, null, null) : [], s.getApprovalSettings(admin, userId)]) : [[], [], null];
  const n = (k: string) => Number(home.counts?.[k] ?? 0);
  const cards = [
    ...(home.manage ? [
      { href: `${base}/questions?status=in_review`, icon: "✅", title: "Questions to review", text: `${n("in_review")} waiting for approval` },
      { href: `${base}/questions?status=approved`, icon: "🗃️", title: "Question bank", text: `${n("approved")} approved` },
      { href: `${base}/questions/new`, icon: "✏️", title: "Write a question", text: "Any of the five kinds" },
      { href: `${base}/topics`, icon: "🧭", title: "Topics", text: "Strands, sub-strands and outcomes" },
      { href: `${base}/papers`, icon: "📄", title: "Papers & mock exams", text: "Make a test from the bank" },
    ] : []),
    ...(home.admin && DECISIONS.length > 0 ? [{ href: `${base}/approvals`, icon: "📥", title: "Bring in my approvals", text: "Decisions made on the practice site" }] : []),
    { href: `${base}/marking`, icon: "🖊️", title: "Written answers", text: `${home.to_mark} to check` },
    { href: `${base}/students`, icon: "🎓", title: "Student results", text: home.admin ? "Every student who has practised" : "Students enrolled with you" },
    { href: `${base}/insights`, icon: "💡", title: "Difficult topics", text: "What students find hard, without names" },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <RevisionHeader title="Revision Centre" text="Practice questions, papers and results for School Subjects." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Link key={c.title} href={c.href} className="block">
            <Card className="flex h-full flex-col gap-1 hover:border-brand-cyan-deep"><span aria-hidden="true" className="text-2xl">{c.icon}</span><p className="font-semibold">{c.title}</p><p className="text-xs text-ink-faint">{c.text}</p></Card>
          </Link>
        ))}
      </div>
      {!home.manage && <p className="text-sm text-ink-soft">Would you like to write questions? Ask an MTH administrator to give you question access.</p>}
      {home.admin && <>{approval && <ApprovalMode settings={approval} base={base} changed={approval.at ? `Last changed on ${dayText(approval.at)}${approval.by ? ` by ${approval.by}` : ""}.` : null} />}<StarterButton /><EditorAccess teachers={editors} /><AiWriter on={isAiOn()} topics={topics} automatic={approval?.mode === "automatic"} /></>}
    </div>
  );
}

async function Questions({ base, userId, admin, home, sp }: Ctx) {
  const page = pageOf(sp);
  const pick = <T extends string>(v: string | undefined, ok: (x: string) => boolean) => (v && ok(v) ? (v as T) : null);
  const status = pick(one(sp.status), (x) => x === "auto_approved" || STATUSES.some((t) => t.id === x));
  const grade = pick(one(sp.grade), isGradeCode);
  const subjectId = pick(one(sp.subject), isUuid);
  const topicId = pick(one(sp.topic), isUuid);
  const origin = pick(one(sp.origin), (x) => Object.hasOwn(ORIGIN_SHORT, x));
  const search = one(sp.q)?.trim() || null;
  const [list, subjects] = await Promise.all([s.listQuestions(admin, userId, { status, grade, subjectId, topicId, origin, search }, SIZE, (page - 1) * SIZE), getSubjects()]);
  const similar = await s.getSimilar(admin, userId, list.items.filter((q) => q.status === "in_review").map((q) => q.id));
  const href = (n: number) => query(`${base}/questions`, { status, grade, subject: subjectId, topic: topicId, origin, q: search, page: n });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={back(base)} title="Questions" text={`${list.total} question${list.total === 1 ? "" : "s"} found.`} />
      <Card>
        <form className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <Field label="Status" htmlFor="status"><Select id="status" name="status" defaultValue={status ?? ""}><option value="">Any</option>{STATUSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}<option value="auto_approved">Approved automatically</option></Select></Field>
          <Field label="Grade" htmlFor="grade"><Select id="grade" name="grade" defaultValue={grade ?? ""}><option value="">Any</option>{GRADE_OPTIONS.filter((g) => g.code.startsWith("G")).map((g) => <option key={g.code} value={g.code}>{g.label}</option>)}</Select></Field>
          <Field label="Subject" htmlFor="subject"><Select id="subject" name="subject" defaultValue={subjectId ?? ""}><option value="">Any</option>{subjects.map((x) => <option key={x.id} value={x.id}>{x.name} ({levelShortName(x.level)})</option>)}</Select></Field>
          <Field label="Written by" htmlFor="origin"><Select id="origin" name="origin" defaultValue={origin ?? ""}><option value="">Any</option>{(Object.keys(ORIGIN_SHORT) as Origin[]).map((o) => <option key={o} value={o}>{ORIGIN_SHORT[o]}</option>)}</Select></Field>
          <Field label="Words in the question" htmlFor="q"><Input id="q" name="q" defaultValue={search ?? ""} maxLength={100} /></Field>
          <button type="submit" className="keep-words min-h-11 self-end rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:border-brand-cyan-deep">Show</button>
        </form>
      </Card>
      <LinkButton href={query(`${base}/questions/new`, { topic: topicId })} variant="outline" className="self-start">+ Write a question</LinkButton>
      <ReviewList key={href(page)} items={list.items} base={base} userId={userId} admin={home.admin} similar={similar} />
      <Pager page={page} more={list.total > page * SIZE} href={href} />
    </div>
  );
}

const CARRIED = [
  { state: "ready", title: "Ready to bring in", text: "Every word is the same as when it was read." },
  { state: "different", title: "Not the same any more", text: "Something changed since it was read, so it stays hidden. Please review it here." },
  { state: "missing", title: "Not on this site yet", text: "Press Add starter questions on the Revision Centre page first." },
  { state: "decided", title: "Already decided on this site", text: "Nothing will change for these." },
] as const;

async function Approvals({ base, userId, admin }: Ctx) {
  const [{ items }, marking] = await Promise.all([s.lookAtDecisions(admin, userId, DECISIONS), lookAtMarking(admin, userId, starterQuestions(), DECISIONS)]);
  const kept = marking.filter((m) => m.state === "different" && m.question);
  const ready = items.filter((i) => i.state === "ready");
  const approved = ready.filter((i) => i.decision === "approved").length;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={back(base)} title="Bring in my approvals" text="Starter questions an administrator already approved on the practice site." />
      <BringInButton approved={approved} rejected={ready.length - approved} />
      {marking.some((m) => m.question) && <UpdateMarkingButton old={marking.filter((m) => m.state === "old").length} done={marking.filter((m) => m.state === "new").length} />}
      {kept.length > 0 && (
        <Card className="flex flex-col gap-2">
          <div><h2 className="font-head text-base font-bold">Marking left as it is: {kept.length}</h2><p className="text-sm text-ink-soft">These were edited on this site or are not approved, so their marking is not changed.</p></div>
          <ul className="flex flex-col divide-y divide-line text-sm">{kept.map((m) => <li key={m.key} className="py-2"><p className="text-xs text-ink-faint">{gradeLabel(m.question!.grade_code)} · {m.question!.subject} · {m.question!.topic}</p><p><RichText text={m.question!.prompt} /></p></li>)}</ul>
        </Card>
      )}
      {CARRIED.map(({ state, title, text }) => {
        const rows = items.filter((i) => i.state === state);
        return rows.length > 0 && (
          <Card key={state} className="flex flex-col gap-2">
            <div><h2 className="font-head text-base font-bold">{title}: {rows.length}</h2><p className="text-sm text-ink-soft">{text}</p></div>
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-cyan-deep">Show the questions</summary>
              <ul className="flex flex-col divide-y divide-line text-sm">
                {rows.map((i) => (
                  <li key={i.key} className="py-2">
                    {i.prompt ? <><p className="text-xs text-ink-faint">{gradeLabel(i.grade_code)} · {i.subject} · {i.topic}{i.decision === "rejected" ? " · rejected" : ""}</p><p><RichText text={i.prompt} /></p></> : <p className="text-ink-faint">{i.key}</p>}
                  </li>
                ))}
              </ul>
            </details>
          </Card>
        );
      })}
    </div>
  );
}

async function Editor({ base, userId, admin, home, sp, id }: Ctx & { id: string }) {
  if (id !== "new" && !isUuid(id)) notFound();
  const [question, topics] = await Promise.all([id === "new" ? null : s.getQuestion(admin, userId, id), s.listManagedTopics(admin, userId, null, null)]);
  if (id !== "new" && !question) notFound();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={{ href: `${base}/questions`, label: "Questions" }} title={question ? "Edit question" : "Write a question"} text={question?.origin === "ai" ? "This question was written by AI. After an edit, an administrator has to approve it again." : "Use your own wording. Please don't copy from textbooks or exam papers."} />
      {topics.length === 0 ? <EmptyState title="Add a topic first" description="Every question belongs to a topic." action={<LinkButton href={`${base}/topics`}>Topics</LinkButton>} /> : <QuestionEditor key={question?.version ?? "new"} question={question} topics={topics} base={base} admin={home.admin} topicId={one(sp.topic)} />}
      {question?.history && question.history.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-cyan-deep">History</summary>
          <ul className="flex flex-col gap-1 text-xs text-ink-soft">{question.history.map((h, i) => <li key={i}>{dayText(h.at)}: {h.action === "auto_approve" ? "approved automatically" : h.action}{h.by ? ` by ${h.by}` : ""}{h.note ? `. ${h.note}` : ""}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

async function Topics({ base, userId, admin, sp }: Ctx) {
  const picked = one(sp.grade);
  const grade = isGradeCode(picked) ? picked : "G4";
  const [topics, subjects] = await Promise.all([s.listManagedTopics(admin, userId, grade, null), getSubjects()]);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={back(base)} title="Topics" text="Grade, subject, strand, sub-strand and topic. Saving a topic with the same names updates its outcomes." />
      <GradeTabs grade={grade} href={(g) => `${base}/topics?grade=${g}`} />
      {topics.length === 0 && <EmptyState title={`No ${gradeLabel(grade)} topics yet`} description="Add the first one below." />}
      <ul className="grid gap-2 md:grid-cols-2">
        {topics.map((t) => (
          <li key={t.id}>
            <Card className="flex h-full flex-col gap-2">
              <div><p className="font-semibold">{t.name}</p><p className="text-xs text-ink-faint">{t.subject} · {t.strand} · {t.sub_strand}</p></div>
              {t.outcomes.length > 0 && <ul className="list-disc pl-5 text-xs text-ink-soft">{t.outcomes.map((o) => <li key={o}>{o}</li>)}</ul>}
              <Link href={`${base}/questions?topic=${t.id}`} className="mt-auto inline-flex min-h-11 items-center text-sm font-semibold text-brand-cyan-deep">{t.approved} approved · {t.waiting} waiting →</Link>
            </Card>
          </li>
        ))}
      </ul>
      <h2 className="font-head text-lg font-extrabold">Add a topic</h2>
      <TopicForm key={grade} subjects={subjects} grade={grade} />
    </div>
  );
}

async function Papers({ base, userId, admin }: Ctx) {
  const [papers, subjects] = await Promise.all([s.listAssessments(admin, userId), getSubjects()]);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={back(base)} title="Papers & mock exams" text="Tests made from approved questions. Publish one for the whole grade, or set it for students you choose." />
      <NewPaperForm subjects={subjects} base={base} />
      {papers.length === 0 && <EmptyState title="No papers yet" description="Choose a grade and subject above to make the first one." />}
      <ul className="flex flex-col gap-2">
        {papers.map((p) => (
          <li key={p.id}>
            <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><p className="font-semibold">{p.title}</p><p className="text-xs text-ink-faint">{assessmentLabel(p.kind)} · {gradeLabel(p.grade_code)} · {p.subject} · {p.questions} questions · taken {p.taken} time{p.taken === 1 ? "" : "s"}{p.assigned > 0 ? ` · set for ${p.assigned}` : ""}</p></div>
              <div className="flex flex-wrap items-center gap-2">{p.can_assign && p.questions > 0 && <LinkButton compact variant="outline" href={`${base}/papers/${p.id}/print`} ariaLabel={`Download ${p.title} as a PDF`}>PDF</LinkButton>}{p.can_assign && <LinkButton compact variant="outline" href={`${base}/papers/${p.id}/students`} ariaLabel={`Choose students for ${p.title}`}>Set for students</LinkButton>}{p.can_edit ? <><LinkButton compact variant="outline" href={`${base}/papers/${p.id}`} ariaLabel={`Edit ${p.title}`}>Edit</LinkButton><PublishButton id={p.id} published={p.status === "published"} badge /></> : <PaperBadge published={p.status === "published"} />}</div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

async function PaperScreen({ base, userId, admin, home, sp, id }: Ctx & { id: string }) {
  if (id !== "new" && !isUuid(id)) notFound();
  const paper = id === "new" ? null : await s.getAssessment(admin, userId, id);
  if (id !== "new" && !paper) notFound();
  const subjectId = paper?.subject_id ?? one(sp.subject);
  const grade = paper?.grade_code ?? one(sp.grade);
  const subject = (await getSubjects()).find((x) => x.id === subjectId);
  if (!isGradeCode(grade) || !subjectId) notFound();
  const match = subject?.level === levelForGrade(grade);
  const bank = match ? (await s.listQuestions(admin, userId, { status: "approved", grade, subjectId }, 500, 0)).items : [];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={{ href: `${base}/papers`, label: "Papers & mock exams" }} title={paper ? paper.title : "New paper"} text={`${gradeLabel(grade)} · ${subject?.name ?? "Subject"}`} />
      {match ? <PaperEditor paper={paper} subjectId={subjectId} grade={grade} bank={bank} base={base} admin={home.admin} /> : <EmptyState title={`That subject isn't taught in ${gradeLabel(grade)}`} description="Go back and choose a subject for the same level of school." />}
    </div>
  );
}

/** The paper as it is printed, and its marking guide. Another teacher's paper can be printed once it is published. */
async function PrintScreen({ base, userId, admin, home, id, guide }: Ctx & { id: string; guide: boolean }) {
  const paper = isUuid(id) ? await s.getAssessment(admin, userId, id) : null;
  if (!paper || !mayPrint(home.admin, userId, paper)) notFound();
  const [subjects, bank] = await Promise.all([getSubjects(), s.listQuestions(admin, userId, { status: "approved", grade: paper.grade_code, subjectId: paper.subject_id }, 500, 0)]);
  const found = await Promise.all(paper.question_ids.map((q) => bank.items.find((x) => x.id === q) ?? s.getQuestion(admin, userId, q)));
  const questions = found.filter((q) => q !== null);
  const url = `${base}/papers/${id}`;
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-4 print:hidden">
        <RevisionHeader back={{ href: `${base}/papers`, label: "Papers & mock exams" }} title="Download as PDF" text="The exam paper has no answers on it. The marking guide is for teachers only." />
        <nav aria-label="What to download" className="flex flex-wrap gap-2">
          {[["print", "Exam paper"], ["guide", "Marking guide"]].map(([to, label]) => <Link key={to} href={`${url}/${to}`} aria-current={guide === (to === "guide") ? "page" : undefined} className={pill(guide === (to === "guide"))}>{label}</Link>)}
        </nav>
        {questions.length > 0 && <PrintPaperButton fileName={`${paper.title} - ${guide ? "marking guide" : "exam paper"}`} />}
      </div>
      {questions.length > 0 ? <PrintedPaper paper={paper} subject={subjects.find((x) => x.id === paper.subject_id)?.name ?? ""} questions={questions} guide={guide} /> : <EmptyState title="No questions in this paper" description="Add approved questions to it first." />}
    </div>
  );
}

async function Assign({ base, userId, admin, home, id }: Ctx & { id: string }) {
  const list = isUuid(id) ? await s.getAssignments(admin, userId, id) : null;
  if (!list) notFound();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={{ href: `${base}/papers`, label: "Papers & mock exams" }} title={list.title} text={`${gradeLabel(list.grade_code)} · ${list.published ? "Every student in the grade can take it. The ones you choose here also see it at the top of their page." : "Only the students you choose here can take it, until you publish it."}`} />
      {list.students.length === 0 && <EmptyState title="No students to choose" description={home.admin ? "Students of this grade appear here." : "Students appear here when they are enrolled with you."} />}
      <AssignForm paperId={id} grade={list.grade_code} students={list.students} base={base} today={today} />
      {list.students.length === 300 && <p className="text-xs text-ink-faint">Showing the first 300 students. To reach everyone, publish the paper to the whole grade.</p>}
    </div>
  );
}

async function Marking({ base, userId, admin }: Ctx) {
  const rows = await s.getMarkingQueue(admin, userId);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={back(base)} title="Written answers" text="Long answers, and short answers the computer is unsure about, already have first marks from the marking guide. Check them and add a kind word." />
      {rows.length === 0 && <EmptyState title="Nothing to check" description="New written answers will appear here." />}
      {rows.map((r) => <MarkingCard key={r.id} row={r} />)}
    </div>
  );
}

async function Students({ base, userId, admin, home, sp }: Ctx) {
  const page = pageOf(sp);
  const rows = await s.getStudents(admin, userId, SIZE + 1, (page - 1) * SIZE);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={back(base)} title="Student results" text={home.admin ? "Students who have finished at least one practice test." : "Only students who are enrolled with you now."} />
      {rows.length === 0 && <EmptyState title="No results yet" description={home.admin ? "Results appear when students finish practice tests." : "When a student enrolled with you finishes a practice test, their results appear here."} />}
      <ul className="flex flex-col gap-2">
        {rows.slice(0, SIZE).map((r) => (
          <li key={r.id}><Link href={`${base}/students/${r.id}`} className="block"><Card className="flex items-center justify-between gap-3 hover:border-brand-cyan-deep">
            <div className="min-w-0"><p className="text-sm font-semibold">{r.name}</p><p className="text-xs text-ink-faint">{gradeLabel(r.grade_code) || "Grade not set"} · {r.tests} test{r.tests === 1 ? "" : "s"} · last {dayText(r.last_at)}</p></div>
            <Badge>{r.average === null ? "–" : `${Math.round(r.average)}%`}</Badge>
          </Card></Link></li>
        ))}
      </ul>
      <Pager page={page} more={rows.length > SIZE} href={(n) => `${base}/students?page=${n}`} />
    </div>
  );
}

async function Student({ base, userId, admin, id }: Ctx & { id: string }) {
  const p = isUuid(id) ? await s.getStudentReport(admin, userId, id) : null;
  if (!p) notFound();
  return <div className="flex min-w-0 flex-col gap-5"><RevisionHeader back={{ href: `${base}/students`, label: "Student results" }} title={p.name} text="Practice results. Please keep them private." /><ProgressView p={p} staff resultHref={(a) => `${base}/students/${id}/${a}`} /></div>;
}

async function StudentTest({ base, userId, admin, home, id, attemptId }: Ctx & { id: string; attemptId: string }) {
  const a = await s.getStaffAttempt(admin, userId, attemptId);
  if (!a || a.student_id !== id) notFound();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={{ href: `${base}/students/${id}`, label: a.student_name }} title={a.title} text={`${a.student_name} · ${dayText(a.submitted_at!)} · ${markText(a.marks_obtained)} of ${a.total_marks} marks (${percentOf(a.marks_obtained, a.total_marks)}%) · ${durationText(a.seconds_taken)}`} />
      {a.items.map((i) => {
        const change = a.changes.find((c) => c.position === i.position);
        const choice = i.question.kind === "multiple_choice" || i.question.kind === "true_false";
        return (
          <AnswerReview key={i.position} item={i} grade={a.grade_code} staff>
            {change && <p className="text-xs text-ink-faint">Marked by {change.by ?? "a teacher"} on {dayText(change.at)}{change.first_marks !== null ? `. The computer first gave ${markText(change.first_marks)}` : ""}.</p>}
            {i.outcome !== "unanswered" && (home.admin || !choice) && <ChangeMarks key={`${i.id}-${i.marks_awarded}`} id={i.id!} marks={i.marks} given={Number(i.marks_awarded)} feedback={i.feedback ?? null} />}
          </AnswerReview>
        );
      })}
    </div>
  );
}

async function InsightsScreen({ base, userId, admin, sp }: Ctx) {
  const picked = one(sp.grade);
  const grade = isGradeCode(picked) ? picked : "G4";
  const data = await s.getInsights(admin, userId, grade, null);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <RevisionHeader back={back(base)} title="Difficult topics" text="All students together, without names. Hardest first." />
      <GradeTabs grade={grade} href={(g) => `${base}/insights?grade=${g}`} />
      {data.topics.length === 0 && <EmptyState title="Nothing to show yet" description={`This fills in as ${gradeLabel(grade)} students practise.`} />}
      <ul className="grid gap-2 md:grid-cols-2">
        {data.topics.map((t) => (
          <li key={t.id}><Card className="flex h-full flex-col gap-2">
            <div><p className="font-semibold">{t.name}</p><p className="text-xs text-ink-faint">{t.subject} · {t.answers} answer{t.answers === 1 ? "" : "s"}</p></div>
            {t.percent === null ? <p className="text-xs text-ink-soft">The score shows once 3 students have practised this.</p> : <div className="flex items-center gap-2"><PercentBar percent={t.percent} label={t.name} colour={t.percent < 50 ? "var(--red)" : "var(--cyan)"} /><span className="keep-words text-sm font-semibold">{t.percent}%</span></div>}
          </Card></li>
        ))}
      </ul>
      {data.questions.length > 0 && <h2 className="font-head text-lg font-extrabold">Questions most often missed</h2>}
      {data.questions.map((q) => (
        <Card key={q.id} className="flex flex-col gap-1.5 text-sm">
          <p className="font-medium"><RichText text={q.prompt} /></p>
          <p className="text-xs text-ink-faint">{q.topic} · {q.percent}% of marks earned</p>
          {q.wrong_choice && <p><span className="font-semibold">Most chosen wrong answer: </span><RichText text={q.wrong_choice} /></p>}
          {q.common_mistake && <p><span className="font-semibold">Common mistake: </span><RichText text={q.common_mistake} /></p>}
        </Card>
      ))}
    </div>
  );
}
