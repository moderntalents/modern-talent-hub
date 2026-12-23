import { ShareButton } from "@/components/share/ShareButton";
import { activityPath } from "@/lib/share/rules";
import { getSiteUrl } from "@/lib/site";

/** "Share Activity", for published activities only: a draft has nothing public to share. */
export function ShareActivity({ activity, compact }: { activity: { id: string; title: string; status: string }; compact?: boolean }) {
  if (activity.status !== "published") return null;
  return (
    <ShareButton
      label="Share Activity"
      compact={compact}
      url={`${getSiteUrl()}${activityPath(activity.id)}`}
      title={activity.title}
      visible={["This activity's title, description, category, level, ages and price", "Your name, photo and specialty"]}
      hidden="the location, class times, live class, files, enrolled students, and your phone, email and payment details."
    />
  );
}
