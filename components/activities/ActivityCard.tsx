import Link from "next/link";
import { resourceKinds } from "@/lib/activities/resources";
import { priceLabel } from "@/lib/constants";
import { joinOption, PAYMENTS_SOON } from "@/lib/enrolment";
import { Card } from "@/components/ui/Card";
import { EnrollButton } from "./EnrollButton";
import { ResourceIcons } from "./ResourceIcons";

export interface ActivityCardData {
  id: string;
  title: string;
  activity_type: string;
  price: number;
  billing: string;
  activity_materials: { file_name: string; file_type: string | null }[];
}

/** An activity as a student sees it in a list. The whole card opens its page, except the Enroll button on top of it. */
export function ActivityCard({
  activity,
  paymentsOn,
  enrolled,
}: {
  activity: ActivityCardData;
  paymentsOn: boolean;
  enrolled: boolean;
}) {
  const join = joinOption(activity.price, paymentsOn);
  return (
    <Card className="relative flex items-center justify-between gap-3 hover:border-brand-cyan-deep">
      <div className="min-w-0">
        <Link
          href={`/student/marketplace/${activity.id}`}
          className="font-semibold break-words after:absolute after:inset-0 after:rounded-[var(--radius-brand)]"
        >
          {activity.title}
        </Link>
        <p className="text-xs text-ink-faint break-words">
          {activity.activity_type} · {priceLabel(activity.price, activity.billing)}
          {!enrolled && join === "opening_soon" && ` · ${PAYMENTS_SOON}`}
        </p>
        <ResourceIcons kinds={resourceKinds(activity.activity_materials)} />
      </div>
      <div className="relative z-10 shrink-0">
        <EnrollButton activity={{ id: activity.id, title: activity.title }} join={join} enrolled={enrolled} />
      </div>
    </Card>
  );
}
