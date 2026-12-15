import { notFound, redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { BackLink, NotSetUp } from "@/components/progress/shared";
import { isUuid } from "@/lib/messages/rules";
import { getRoster, listReports, whenSetUp } from "@/lib/progress/queries";
import { MAX_ACTIVITY_LEVEL, kenyaToday, officialSkills, parsePeriod, periodLabel, type SkillRating } from "@/lib/progress/rules";
import { ReportEditor } from "./ReportEditor";

export const dynamic = "force-dynamic";

export default async function TermReportEditorPage({
  params,
}: {
  params: Promise<{ studentId: string; activityId: string; period: string }>;
}) {
  const { studentId, activityId, period: slug } = await params;
  const period = parsePeriod(slug);
  if (!isUuid(studentId) || !isUuid(activityId) || !period) notFound();
  const session = await getSessionProfile();
  const teacherId = session!.user.id;

  const data = await whenSetUp(() =>
    Promise.all([
      getRoster(teacherId),
      listReports({ teacherId, studentId, activityId, period }),
      // This coach's latest report for the activity, whoever it was about: only its skill NAMES are used.
      listReports({ teacherId, activityId }, { from: 0, size: 1 }),
    ]),
  );
  if (!data) return <NotSetUp />;
  const [roster, [existing], [latest]] = data;

  const enrolment = roster.find((r) => r.student_id === studentId && r.activity_id === activityId);
  if (existing && (existing.status === "published" || !enrolment)) redirect(`/teacher/progress/reports/${existing.id}`);
  if (!enrolment) notFound();

  const official = officialSkills(enrolment.activity_type);
  const saved = new Map((existing?.ratings ?? []).map((r) => [r.skill, r.level]));
  let ratings: SkillRating[];
  if (official.length > 0) ratings = official.map((skill) => ({ skill, level: saved.get(skill) ?? null }));
  else if (existing && existing.ratings.length > 0) ratings = existing.ratings;
  else ratings = (latest?.ratings ?? []).map(({ skill }) => ({ skill, level: null }));

  const base = `/teacher/progress/${studentId}/${activityId}`;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-col gap-2">
        <BackLink href={base}>{enrolment.student_name}</BackLink>
        <h1 className="font-head text-xl font-extrabold">{periodLabel(period)} report</h1>
        <p className="text-sm text-ink-soft">
          {enrolment.student_name} · {enrolment.activity_title}
          {enrolment.school_name ? ` · ${enrolment.school_name}` : ""}
        </p>
      </div>
      <ReportEditor
        studentId={studentId}
        activityId={activityId}
        period={period}
        base={base}
        today={kenyaToday()}
        fixedSkills={official.length > 0}
        initial={{
          id: existing?.id ?? null,
          activityLevel: existing ? (existing.activityLevel ?? "") : (enrolment.activity_level ?? "").slice(0, MAX_ACTIVITY_LEVEL),
          reportDate: existing?.reportDate ?? kenyaToday(),
          ratings,
          remarks: existing?.remarks ?? "",
        }}
      />
    </div>
  );
}
