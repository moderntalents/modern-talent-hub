"use client";

import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/Card";
import { LESSON_BILLING_OPTIONS } from "@/lib/constants";

// Billing and price on the New lesson and Edit lesson forms, laid out like the activity forms.
export function LessonPricingFields({ billing: initial = "", price }: { billing?: string; price?: number }) {
  const [billing, setBilling] = useState(initial);
  const free = billing === "free";
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Billing" htmlFor="billing">
        <Select id="billing" name="billing" value={billing} onChange={(e) => setBilling(e.target.value)} required>
          <option value="" disabled>
            Choose billing
          </option>
          {LESSON_BILLING_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Price (KSh)" htmlFor="price">
        <Input
          id="price"
          name="price"
          type="number"
          inputMode="numeric"
          min={1}
          max={250000}
          step={1}
          required={!free}
          disabled={free}
          defaultValue={price && price > 0 ? price : ""}
          placeholder={free ? "Free" : "500"}
        />
      </Field>
    </div>
  );
}
