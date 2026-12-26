// How a student may join an activity. The price decides, and the payments switch never makes a priced activity free.
// The database enforces the same rule (0031_guard_paid_enrolments.sql).

export type JoinOption = "free" | "pay" | "opening_soon";

/** Paid for (or joined free) and not past its end date. An empty end date means no end. The database checks the same. */
export function isCurrent(enrolment: { status: string; current_period_end: string | null } | null | undefined): boolean {
  return enrolment?.status === "active" && (!enrolment.current_period_end || Date.parse(enrolment.current_period_end) > Date.now());
}

export const PAYMENTS_SOON = "Payments opening soon";

export function joinOption(price: number, paymentsOn: boolean): JoinOption {
  if (!(price > 0)) return "free";
  return paymentsOn ? "pay" : "opening_soon";
}