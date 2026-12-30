import type { Decision } from "@/lib/revision/service";
import saved from "./decisions.json";

/**
 * What an administrator decided about the starter questions on the practice site.
 * decisions.json is the result of "select _revision_decisions()" on the practice database. Never write in it by hand.
 * The first 28 were read one at a time. The rest were approved together, or corrected later, on the owner's instruction; their note says so. A question that is missing here still waits for approval.
 */
export const DECISIONS = saved as Decision[];
