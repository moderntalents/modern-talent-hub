// How a student may join an activity. The price decides, and the payments switch never makes a priced activity free.
// The database enforces the same rule (0031_guard_paid_enrolments.sql).

export type JoinOption = "free" | "pay" | "opening_soon";

export const PAYMENTS_SOON = "Payments opening soon";

export function joinOption(price: number, paymentsOn: boolean): JoinOption {
  if (!(price > 0)) return "free";
  return paymentsOn ? "pay" : "opening_soon";
}