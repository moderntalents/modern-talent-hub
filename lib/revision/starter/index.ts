import { parseStarter, type StarterQuestion } from "./parse";
import { MATHS } from "./maths";
import { ENGLISH } from "./english";
import { KISWAHILI } from "./kiswahili";
import { SCIENCE } from "./science";
import { SOCIAL } from "./social";
import { PRACTICAL } from "./practical";
import { CRE } from "./cre";
import { IRE } from "./ire";
import { CREATIVE } from "./creative";
import { LOWER_PRIMARY } from "./lower-primary";

/** Every starter question, Grades 1 to 9. Used once, when an administrator adds them to the review queue. */
export const starterQuestions = (): StarterQuestion[] => [MATHS, ENGLISH, KISWAHILI, SCIENCE, SOCIAL, PRACTICAL, CRE, IRE, CREATIVE, LOWER_PRIMARY].flatMap(parseStarter);
