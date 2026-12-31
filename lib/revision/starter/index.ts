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
import { LOWER_PRIMARY_2 } from "./lower-primary-2";

/** Every starter question, Grades 1 to 9. Used once, when an administrator adds them to the review queue. */
export const starterQuestions = (): StarterQuestion[] => [MATHS, ENGLISH, KISWAHILI, SCIENCE, SOCIAL, PRACTICAL, CRE, IRE, CREATIVE, LOWER_PRIMARY, LOWER_PRIMARY_2].flatMap(parseStarter);
