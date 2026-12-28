import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NextStep, PublicShell } from "@/components/public/PublicShell";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Card";
import { Heart } from "@/components/ui/Heart";
import { priceLabel } from "@/lib/constants";
import { subtitleOf } from "@/lib/directory/rules";
import { loadCoach, NOT_AVAILABLE, shareMetadata, totalsFor, viewerOrStudentPage } from "@/lib/share/page";
import { activityPath, coachPath, lessonPath, previewText } from "@/lib/share/rules";

// A coach's shared profile: no login needed. What may be shown is decided in lib/share/service.ts.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ coachId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const coach = await loadCoach((await params).coachId);
  if (!coach) return NOT_AVAILABLE;
  const about = coach.bio ?? `See ${coach.name}'s activities and lessons on Modern Talent Hub.`;
  return shareMetadata(`${coach.name} · ${subtitleOf(coach)}`, previewText(about), coachPath(coach.id));
}

export default async function PublicCoachPage({ params }: Props) {
  const coach = await loadCoach((await params).coachId);
  if (!coach) notFound();
  const path = coachPath(coach.id);
  const viewer = await viewerOrStudentPage(coach.id, `/student/teachers/${coach.id}`);
  const totals = await totalsFor(viewer, coach.id);
  const first = coach.name.split(/\s+/)[0];

  return (
    <PublicShell path={path} viewer={viewer}>
      <Card className="flex flex-col items-center gap-4 text-center sm:flex-row sm:gap-6 sm:text-left">
        <Avatar name={coach.name} src={coach.avatarSrc} size="xl" />
        <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
          <div>
            <h1 className="font-head text-xl font-extrabold break-words">{coach.name}</h1>
            <p className="mt-1 text-sm font-medium text-ink-soft break-words">{subtitleOf(coach)}</p>
          </div>
          {totals && (
            <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm font-semibold sm:justify-start">
              <span className="inline-flex items-center gap-1.5">
                <Heart filled /> {totals.likes.toLocaleString("en")} {totals.likes === 1 ? "like" : "likes"}
              </span>
              <span>
                {totals.followers.toLocaleString("en")} {totals.followers === 1 ? "follower" : "followers"}
              </span>
            </p>
          )}
          {totals && viewer === "owner" && <p className="text-xs text-ink-faint">Only signed-in students and coaches see these numbers.</p>}
          <NextStep path={path} viewer={viewer} actions={[{ label: "Like", icon: <Heart filled={false} /> }, { label: "Follow" }]} centered />
        </div>
      </Card>

      {coach.bio && (
        <section aria-labelledby="about-heading">
          <h2 id="about-heading" className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
            About
          </h2>
          <Card>
            <p className="whitespace-pre-line break-words text-sm">{coach.bio}</p>
          </Card>
        </section>
      )}

      {coach.activities.length > 0 && (
        <section aria-labelledby="activities-heading">
          <h2 id="activities-heading" className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
            Activities by {first}
          </h2>
          <ul className="flex flex-col gap-2">
            {coach.activities.map((a) => (
              <li key={a.id}>
                <Link href={activityPath(a.id)}>
                  <Card className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{a.title}</p>
                      <p className="text-xs text-ink-faint break-words">
                        {a.label} · {priceLabel(a.price, a.billing)}
                      </p>
                    </div>
                    <span aria-hidden="true" className="text-ink-faint">
                      →
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {coach.lessons.length > 0 && (
        <section aria-labelledby="lessons-heading">
          <h2 id="lessons-heading" className="mb-2 font-head text-sm font-bold uppercase tracking-wide text-ink-faint">
            Lessons by {first}
          </h2>
          <ul className="flex flex-col gap-2">
            {coach.lessons.map((l) => (
              <li key={l.id}>
                <Link href={lessonPath(l.id)}>
                  <Card className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{l.title}</p>
                      <p className="text-xs text-ink-faint break-words">
                        {l.subject} · {priceLabel(l.price, l.billing)}
                      </p>
                    </div>
                    <span aria-hidden="true" className="text-ink-faint">
                      →
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PublicShell>
  );
}
