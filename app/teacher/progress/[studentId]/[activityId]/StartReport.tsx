"use client";

import { useState } from "react";
import { LinkButton } from "@/components/ui/Button";
import { Card, Field, Select } from "@/components/ui/Card";

export function StartReport({
  base,
  current,
  periods,
}: {
  base: string;
  current: string;
  /** Terms that have no report yet, newest first. */
  periods: { slug: string; label: string }[];
}) {
  const [chosen, setChosen] = useState(current);
  if (periods.length === 0) return null;
  const slug = periods.some((p) => p.slug === chosen) ? chosen : periods[0].slug;

  return (
    <Card className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1">
        <Field label="Write a new term report" htmlFor="report-period">
          <Select id="report-period" value={slug} onChange={(e) => setChosen(e.target.value)}>
            {periods.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <LinkButton href={`${base}/report/${slug}`}>Start report</LinkButton>
    </Card>
  );
}
