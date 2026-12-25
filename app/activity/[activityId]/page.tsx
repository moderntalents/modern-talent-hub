import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NextStep, PublicShell } from "@/components/public/PublicShell";
import { Avatar } from "@/components/ui/Avatar";
import { Badge, Card } from "@/components/ui/Card";
import { BILLING_LABELS, formatKes } from "@/lib/constants";
import { loadActivity, NOT_AVAILABLE, shareMetadata, viewerOrStudentPage } from "@/lib/share/page";
import { activityPath, coachPath, previewText } from "@/lib/share/rules";

// A published activity's shared page: no login needed. What may be shown is decided in lib/share/service.ts.
// Location and class times are left out on purpose, because children attend: they need a login.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ activityId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const activity = await loadActivity((await params).activityId);
  if (!activity) return NOT_AVAILABLE;
  const about = activity.description ?? `${activity.label} with ${activity.coach.name} on Modern Talent Hub.`;
  return shareMetadata(`${activity.title} · by ${activity.coach.name}`, previewText(about), activityPath(activity.id));
}

export default async function PublicActivityPage({ params }: Props) {
  const activity = await loadActivity((await params).activityId);
  if (!activity) notFound();
  const path = activityPath(activity.id);
  const viewer = await viewerOrStudentPage(activity.coach.id, `/student/marketplace/${activity.id}`);

  return (
    <PublicShell path={path} viewer={viewer}>
      <div>
        <Badge tone="info">{activity.label}</Badge>
        <h1 className="mt-2 font-head text-2xl font-extrabold break-words">{activity.title}</h1>
      </div>

      <Link href={coachPath(activity.coach.id)}>
        <Card className="flex items-center gap-3">
          <Avatar name={activity.coach.name} src={activity.coach.avatarSrc} size="md" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold break-words">{activity.coach.name}</p>
            <p className="text-xs text-ink-faint break-words">{activity.coach.specialty ?? "Coach"}</p>
          </div>
          <span className="keep-words text-sm font-semibold text-brand-cyan-deep">View profile</span>
        </Card>
      </Link>

      {(activity.level || activity.ageRange) && (
        <div className="flex flex-wrap gap-2">
          {activity.level && <Badge tone="info">Level: {activity.level}</Badge>}
          {activity.ageRange && <Badge tone="info">Ages {activity.ageRange}</Badge>}
        </div>
      )}

      {activity.description && <p className="whitespace-pre-line break-words text-sm text-ink-soft">{activity.description}</p>}

      <Card className="flex flex-col gap-3">
        <p className="font-head text-lg font-extrabold">
          {activity.price > 0 ? formatKes(activity.price) : "Free"}
          {activity.price > 0 && <span className="text-sm font-normal text-ink-faint">{BILLING_LABELS[activity.billing] ?? ""}</span>}
        </p>
        <NextStep path={path} viewer={viewer} actions={[{ label: "Enrol", primary: true }]} />
        <p className="text-xs text-ink-faint">
          {viewer === "visitor" ? "Log in to see any location and class times." : "Location and class times are not shown on this public page."} Files
          open once you&apos;re enrolled.
        </p>
      </Card>
    </PublicShell>
  );
}
