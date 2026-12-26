import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { arePaymentsEnabled } from "@/lib/settings";
import { joinOption } from "@/lib/enrolment";
import { priceLabel } from "@/lib/constants";
import { getPublishedLessons } from "@/lib/lessons";
import { getLiveSummaries } from "@/lib/live/queries";
import { formatSchedule } from "@/lib/live/status";
import { Card } from "@/components/ui/Card";
import { SubscribeForm } from "../../marketplace/[activityId]/SubscribeForm";

// A priced lesson the student hasn't paid for, or whose paid time has ended: what it is, what it costs, and how to pay.
export async function LockedLesson({
  lessonId,
  enrolment,
}: {
  lessonId: string;
  enrolment: { id: string; status: string } | null;
}) {
  const [lesson] = await getPublishedLessons({ lessonId });
  // Free lessons are never locked, so not being able to read one means it isn't for this student.
  if (!lesson || !(lesson.price > 0)) notFound();

  const supabase = await createClient();
  const [paymentsOn, live, { data: openPayment }] = await Promise.all([
    arePaymentsEnabled(),
    getLiveSummaries("lesson", [lessonId], createAdminClient()),
    enrolment
      ? supabase
          .from("payment_transactions")
          .select("id, status")
          .eq("subscription_id", enrolment.id)
          .in("status", ["pending", "review"])
          .limit(1)
          .maybeSingle()
      : { data: null },
  ]);
  const liveClass = live.get(lessonId);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{lesson.subject.name}</p>
        <h1 className="font-head text-xl font-extrabold break-words">{lesson.title}</h1>
        {lesson.description && <p className="mt-1 text-sm text-ink-soft break-words">{lesson.description}</p>}
        {liveClass && (
          <p className="mt-1 text-sm text-ink-soft">
            Live class · {formatSchedule(liveClass.scheduled_at)} · {liveClass.duration_minutes} min
          </p>
        )}
      </div>
      <Card>
        <p className="font-head text-lg font-extrabold">{priceLabel(lesson.price, lesson.billing)}</p>
        <p className="mt-1 text-xs text-ink-faint">
          {enrolment?.status === "active"
            ? "The time you paid for has ended. Pay again to open this lesson."
            : "Pay to open this lesson, with any video, files, homework and live class."}
        </p>
        <div className="mt-3">
          <SubscribeForm
            lessonId={lesson.id}
            join={joinOption(lesson.price, paymentsOn)}
            alreadySubscribed={false}
            openPayment={openPayment}
          />
        </div>
      </Card>
    </div>
  );
}
