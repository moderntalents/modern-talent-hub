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
import { PRE_PRIMARY } from "./pre-primary";
import { PRE_PRIMARY_2 } from "./pre-primary-2";
import { SENIOR } from "./senior";
import { SENIOR_SCIENCE } from "./senior-science";
import { SENIOR_SOCIAL } from "./senior-social";
import { SENIOR_11 } from "./senior-11";
import { SENIOR_11_SCIENCE } from "./senior-11-science";
import { SENIOR_11_SOCIAL } from "./senior-11-social";
import { SENIOR_12 } from "./senior-12";
import { SENIOR_12_SCIENCE } from "./senior-12-science";
import { SENIOR_12_SOCIAL } from "./senior-12-social";

/** Every starter question, PP1 to Grade 12, approved or not. startersToAdd in decisions.ts picks the ones a site may add. */
export const starterQuestions = (): StarterQuestion[] => [MATHS, ENGLISH, KISWAHILI, SCIENCE, SOCIAL, PRACTICAL, CRE, IRE, CREATIVE, LOWER_PRIMARY, LOWER_PRIMARY_2, PRE_PRIMARY, PRE_PRIMARY_2, SENIOR, SENIOR_SCIENCE, SENIOR_SOCIAL, SENIOR_11, SENIOR_11_SCIENCE, SENIOR_11_SOCIAL, SENIOR_12, SENIOR_12_SCIENCE, SENIOR_12_SOCIAL].flatMap(parseStarter);
