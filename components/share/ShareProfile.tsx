import { ShareButton } from "@/components/share/ShareButton";
import { Card } from "@/components/ui/Card";
import { subtitleOf } from "@/lib/directory/rules";
import { coachPath } from "@/lib/share/rules";
import { getPublicCoach } from "@/lib/share/service";
import { getSiteUrl } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

/** The coach dashboard's sharing card. It lists what is really public, read the same way as the public page itself. */
export async function ShareProfile({ coachId }: { coachId: string }) {
  let coach;
  let site;
  try {
    site = getSiteUrl();
    coach = await getPublicCoach(createAdminClient(), coachId, process.env.NEXT_PUBLIC_SUPABASE_URL);
  } catch (err) {
    console.error("[share] profile card unavailable:", err); // never takes the dashboard down with it
    return null;
  }

  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-head text-base font-bold">Share your work</h2>
        <p className="text-sm text-ink-soft">
          {coach
            ? "Send parents and students a link that opens your profile directly."
            : "Publish your first activity or lesson, and your profile link will appear here."}
        </p>
      </div>
      {coach && (
        <ShareButton
          label="Share Profile"
          url={`${site}${coachPath(coach.id)}`}
          title={`${coach.name} on Modern Talent Hub`}
          visible={[
            `Your name${coach.avatarSrc ? " and photo" : ""}: ${coach.name}`,
            `Your role and specialty: ${subtitleOf(coach)}`,
            coach.bio ? "Everything in your bio" : "No bio yet (you can add one in Settings)",
            coach.activities.length > 0
              ? `Your published activities, with prices: ${coach.activities.map((a) => a.title).join(", ")}`
              : "No activities yet",
            coach.lessons.length > 0
              ? `Your published lessons, with subjects: ${coach.lessons.map((l) => l.title).join(", ")}`
              : "No lessons yet",
          ]}
          hidden="your phone, email, wallet and payout details, drafts, lesson videos, files, homework, students, locations and class times."
        />
      )}
    </Card>
  );
}
