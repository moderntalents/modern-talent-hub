"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, LinkButton } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { MAX_PRICE_KES } from "@/lib/listing-edit";
import type { BillingCycle } from "@/lib/supabase/types";
import { updateActivity } from "../actions";

export function EditActivityForm({
  activity,
}: {
  activity: {
    id: string;
    title: string;
    description: string | null;
    level: string | null;
    age_range: string | null;
    location: string | null;
    billing: BillingCycle;
    price: number;
    status: "draft" | "published";
  };
}) {
  const router = useRouter();
  const [billing, setBilling] = useState<string>(activity.billing);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setError(null);
    setPending(true);
    try {
      const result = await updateActivity(activity.id, formData);
      if (result.error) setError(result.error);
      else router.push(`/teacher/activities/${activity.id}`);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field label="Listing title" htmlFor="title">
        <Input id="title" name="title" defaultValue={activity.title} required />
      </Field>
      <Field label="Description (optional)" htmlFor="description">
        <Textarea id="description" name="description" defaultValue={activity.description ?? ""} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Level (optional)" htmlFor="level">
          <Input id="level" name="level" defaultValue={activity.level ?? ""} placeholder="Beginner–Intermediate" />
        </Field>
        <Field label="Age range (optional)" htmlFor="ageRange">
          <Input id="ageRange" name="ageRange" defaultValue={activity.age_range ?? ""} placeholder="6–15" />
        </Field>
      </div>
      <Field label="Location (optional)" htmlFor="location">
        <Input id="location" name="location" defaultValue={activity.location ?? ""} placeholder="Nairobi" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Billing" htmlFor="billing">
          <Select id="billing" name="billing" value={billing} onChange={(e) => setBilling(e.target.value)}>
            <option value="month">Per month</option>
            <option value="week">Per week</option>
            <option value="lesson">Per lesson</option>
            <option value="day">Per day</option>
            <option value="one-time">One-time</option>
            <option value="free">Free</option>
          </Select>
        </Field>
        <Field label="Price (KSh)" htmlFor="price">
          <Input
            id="price"
            name="price"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_PRICE_KES}
            step={1}
            required={billing !== "free"}
            disabled={billing === "free"}
            defaultValue={activity.price > 0 ? activity.price : ""}
            placeholder="2800"
          />
        </Field>
      </div>
      <p className="text-xs text-ink-faint">
        A new price applies to payments made from now on. Payments already made don’t change, and students already enrolled stay
        enrolled.
      </p>

      {activity.status === "published" && (
        <p className="text-xs text-ink-faint">This activity is published, so students see your changes as soon as you save.</p>
      )}
      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-2 gap-3">
        <LinkButton href={`/teacher/activities/${activity.id}`} variant="outline" compact>
          Cancel
        </LinkButton>
        <Button type="submit" loading={pending} compact>
          Save changes
        </Button>
      </div>
    </form>
  );
}