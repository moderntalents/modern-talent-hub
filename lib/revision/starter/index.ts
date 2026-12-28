import { parseStarter, type StarterQuestion } from "./parse";
import { MATHS } from "./maths";
import { ENGLISH } from "./english";
import { KISWAHILI } from "./kiswahili";
import { SCIENCE } from "./science";
import { SOCIAL } from "./social";
import { PRACTICAL } from "./practical";

/** Every starter question, Grades 4 to 9. Used once, when an administrator adds them to the review queue. */
export const starterQuestions = (): StarterQuestion[] => [MATHS, ENGLISH, KISWAHILI, SCIENCE, SOCIAL, PRACTICAL].flatMap(parseStarter);
