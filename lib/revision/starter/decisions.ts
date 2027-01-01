import type { Decision } from "@/lib/revision/service";
import { starterQuestions } from "./index";
import type { StarterQuestion } from "./parse";
import saved from "./decisions.json";

/**
 * What an administrator decided about the starter questions on the practice site.
 * decisions.json is the result of "select _revision_decisions()" on the practice database. Never write in it by hand.
 * The first 28 were read one at a time. The rest were approved together, or corrected later, on the owner's instruction; their note says so. A question that is missing here still waits for approval.
 */
export const DECISIONS = saved as Decision[];

/**
 * What "Add starter questions" adds. Only the practice site gets every question, because new ones are read there first.
 * Everywhere else, the live site included, a question comes in only after it was approved on the practice site.
 */
export function startersToAdd(site = process.env.VERCEL_ENV): StarterQuestion[] {
  const all = starterQuestions();
  if (site === "preview") return all;
  const approved = new Set(DECISIONS.filter((d) => d.decision === "approved").map((d) => d.key));
  return all.filter((q) => approved.has(q.key));
}
