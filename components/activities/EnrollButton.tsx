"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { enrolFree } from "@/app/student/marketplace/[activityId]/actions";
import { Button, LinkButton } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Card";
import type { JoinOption } from "@/lib/enrolment";

/**
 * "Enroll" on an activity's card. It adds no way of joining of its own: a free activity uses the same action as its
 * page, and a priced one opens the payment form on its page, which also knows about a payment still being checked.
 */
export function EnrollButton({
  activity,
  join,
  enrolled,
}: {
  activity: { id: string; title: string };
  join: JoinOption;
  enrolled: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const page = `/student/marketplace/${activity.id}`;
  const label = `Enroll in ${activity.title}`;

  if (enrolled) return <Badge tone="success">✓ Enrolled</Badge>;
  if (join === "pay") return <LinkButton href={`${page}#enrol`} ariaLabel={label}>Enroll</LinkButton>;
  // The card says "Payments opening soon" beside it.
  if (join === "opening_soon") return <Button type="button" disabled aria-label={label}>Enroll</Button>;

  return (
    <div className="flex flex-col items-end gap-1.5">
      <Button
        type="button"
        loading={pending}
        aria-label={label}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await enrolFree(activity.id);
              if (result.error) setError(result.error);
              else router.push(page);
            } catch {
              setError("Could not enrol. Please try again.");
            }
          });
        }}
      >
        Enroll
      </Button>
      {error && (
        <p role="alert" className="max-w-48 text-right text-xs font-medium text-[var(--danger-text)]">
          {error}
        </p>
      )}
    </div>
  );
}
