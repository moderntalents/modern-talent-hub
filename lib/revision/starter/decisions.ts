import type { Decision } from "@/lib/revision/service";
import saved from "./decisions.json";

/**
 * What an administrator decided about the starter questions on the practice site, one by one.
 * decisions.json is the result of "select _revision_decisions()" on the practice database. Never write in it by hand:
 * a question belongs there only once a person has read it.
 */
export const DECISIONS = saved as Decision[];
