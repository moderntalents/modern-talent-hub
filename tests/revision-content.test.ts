// The starter questions, marking and maths layout of the Revision & Practice Centre. No database.

import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { starterQuestions } from "@/lib/revision/starter";
import { hasKeyword, markAnswer, normalise } from "@/lib/revision/marking";
import { parseMath, parseRich, speakMath } from "@/lib/revision/math";
import { describeFigure, isFigure } from "@/lib/revision/figures";
import { describePicture, pictureOf, sayPicture } from "@/lib/revision/pictures";
import { choiceBadge, isLittleGrade, isYoungGrade, spokenQuestion, spokenText } from "@/lib/revision/speech";
import { FAITHS, faithOf, isReligious, topicsFor } from "@/lib/revision/faith";
import { cleanQuestion } from "@/lib/revision/service";
import { byPathway, durationText, hasFirstMarks, littleResult, mathsFor, percentOf, type AnswerKey } from "@/lib/revision/rules";

const key = (k: Partial<AnswerKey>): AnswerKey => ({ option: null, accepted: [], points: [], model_answer: null, explanation: "", common_mistake: null, ...k });

describe("starter questions", () => {
  const all = starterQuestions();
  test("cover the main subjects of PP1 to Grade 11, with three topics each, or six in Senior School", () => {
    const groups = new Map<string, Set<string>>();
    for (const q of all) {
      const g = `${q.grade} ${q.subject}`;
      groups.set(g, (groups.get(g) ?? new Set()).add(q.topic));
    }
    assert.equal(groups.size, 3 * 7 + 3 * 6 + 3 * 7 + 6 * 3 + 2 * 3 + 2 * 2 + 12 + 12 + 12);
    // PP1 and PP2 have one religious subject, with three CRE and three IRE topics.
    const times = (g: string) => (g.endsWith("Religious Education Activities") || /^G1[0-2] /.test(g) ? 2 : 1);
    for (const [g, topics] of groups) assert.equal(topics.size, 3 * times(g), g);
    for (const g of groups.keys()) assert.equal(all.filter((q) => `${q.grade} ${q.subject}` === g).length, 12 * times(g), g);
    assert.equal(new Set(all.map((q) => q.key)).size, all.length, "keys are unique");
    assert.equal(new Set(all.map((q) => `${q.grade}${q.topic}${q.prompt}${JSON.stringify(q.figure ?? null)}`)).size, all.length, "no question twice");
  });
  test("every question is complete, and nothing in its wording breaks the layout", () => {
    for (const q of all) {
      const c = cleanQuestion(q);
      assert.ok(c, q.key);
      assert.ok(q.outcomes.length > 0, q.key);
      if (q.figure) assert.ok(isFigure(q.figure), q.key);
      if (q.options) {
        const texts = q.options.map((o) => normalise(o.text) + o.text);
        assert.equal(q.options.length, q.kind === "multiple_choice" ? 4 : 2, q.key);
        assert.equal(q.options.filter((o) => o.correct).length, 1, q.key);
        assert.equal(new Set(texts).size, texts.length, q.key);
      }
      if (q.kind === "fill_blank") assert.ok(q.prompt.includes("____"), q.key);
      for (const text of [q.prompt, q.explanation, ...(q.options ?? []).map((o) => o.text)]) assert.equal((text.match(/\$/g) ?? []).length % 2, 0, `${q.key}: ${text}`);
    }
  });
  test("every accepted answer and every model answer earns full marks", () => {
    const short: string[] = [];
    for (const q of all) {
      for (const a of q.accepted ?? []) assert.equal(markAnswer(q.kind, key({ accepted: q.accepted }), { text: a }, 1).marks, 1, q.key);
      if (!q.points) continue;
      const m = markAnswer(q.kind, key({ points: q.points }), { text: q.model_answer! }, q.marks);
      if (m.marks !== q.marks) short.push(`${q.key}: ${m.marks}/${q.marks} ${m.feedback}`);
    }
    assert.deepEqual(short, []);
  });
  test("always choosing true, or always choosing false, earns about half", () => {
    const right = all.filter((q) => q.kind === "true_false").map((q) => q.options![0].correct);
    const share = right.filter(Boolean).length / right.length;
    assert.ok(share >= 0.4 && share <= 0.6, `${Math.round(share * 100)}% are true`);
  });
  test("other right answers a teacher would accept", () => {
    const yes = (start: string, answer: string) => {
      const found = all.filter((q) => q.prompt.startsWith(start));
      assert.equal(found.length, 1, start);
      assert.equal(markAnswer("fill_blank", key({ accepted: found[0].accepted }), { text: answer }, 1, found[0].prompt).marks, 1, answer);
    };
    yes("4,506 + 2,738", "7 244");
    yes("The value of $5^{0}$", "One");
    yes("Fill in one word: If I were you", "might");
    yes("Kamilisha kwa kiunganishi: Hakuja", "maana");
    yes("Animals that eat both", "omnivorous");
  });
});

describe("written answers", () => {
  const written = starterQuestions().filter((q) => q.points);
  const mark = (q: (typeof written)[number], text: string) => markAnswer(q.kind, key({ points: q.points, model_answer: q.model_answer }), { text }, q.marks, q.prompt);
  const at = (k: string, text: string) => mark(written.find((q) => q.key === k)!, text);

  test("copying the question earns nothing, however it is copied", () => {
    for (const q of written) {
      const sentences = q.prompt.split(/(?<=[.?!:])\s+/).filter((s) => s.split(" ").length >= 4);
      for (const copy of [q.prompt, q.prompt.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ""), `${q.prompt} I think so yes`, ...sentences]) assert.equal(mark(q, copy).marks, 0, `${q.key}: ${copy}`);
    }
  });
  test("a right answer keeps full marks, also when the question is written out first", () => {
    for (const q of written) for (const a of [q.model_answer!, `${q.prompt} ${q.model_answer}`]) assert.equal(mark(q, a).marks, q.marks, `${q.key}: ${a}`);
    assert.equal(at("g4-kiswahili-nomino-na-vitenzi-4", "Paka, amelala").marks, 2);
    assert.equal(at("g5-english-conjunctions-and-punctuation-4", "Although the road was muddy we arrived on time").marks, 2);
    assert.equal(at("g4-english-the-lost-goat-4", "She is caring because every evening Kendi counted her goats.").marks, 2);
  });
  test("a right short answer doesn't wait for a teacher, unless the question asks for a difference", () => {
    const waiting = written.filter((q) => q.kind === "short_answer" && mark(q, q.model_answer!).review);
    assert.ok(waiting.every((q) => /difference|tofauti/i.test(q.prompt)), waiting.map((q) => q.key).join());
    assert.equal(at("g4-science-technology-parts-of-a-plant-4", "They hold the plant so it does not fall and take in water").review, false);
  });
  test("Grades 4 to 10: an answer in the wrong place or the opposite of a right one earns nothing", () => {
    const wrong: [string, string, number][] = [
      ["g4-mathematics-place-value-4", "The largest is 2,058 and the smallest is 8,520", 0],
      ["g4-mathematics-area-and-time-in-daily-life-4", "The area is 36 and the distance around is 81", 0],
      ["g5-mathematics-operations-on-whole-numbers-4", "18. Subtraction is done first", 1],
      ["g7-mathematics-linear-equations-4", "Kiprop is 16 and Chebet is 11", 0],
      ["g8-mathematics-rates-ratio-and-proportion-4", "15, because fewer workers finish faster", 1],
      ["g8-mathematics-circles-4", "The circumference is 22 and the distance is 220", 0],
      ["g4-kiswahili-nomino-na-vitenzi-4", "Nomino ni amelala na kitenzi ni paka", 0],
      ["g5-kiswahili-vivumishi-4", "Umoja ni watoto wadogo na wingi ni mtoto mdogo", 0],
      ["g7-kiswahili-mnyambuliko-wa-vitenzi-4", "Kutendwa ni alisomesha na kutendesha ni kilisomwa", 0],
      ["g8-kiswahili-ushairi-4", "Vina ni idadi ya silabi, na mizani ni silabi zinazofanana mwishoni", 0],
      ["g9-kiswahili-hadithi-fupi-na-tamathali-za-usemi-4", "Sitiari hutumia kama, lakini tashbihi hulinganisha moja kwa moja", 0],
      ["g10-kiswahili-aina-za-maneno-4", "Kiwakilishi hutoa sifa ya nomino, lakini kivumishi hutumika badala ya nomino", 0],
      ["g10-kiswahili-uundaji-wa-maneno-na-vinyume-4", "Kinyume cha ingia ni fupi, na kinyume cha refu ni toka", 0],
      ["g6-science-technology-the-breathing-system-4", "By smoking and staying in dusty places", 0],
      ["g8-integrated-science-elements-compounds-and-changes-4", "A new substance is formed in a physical change", 0],
      ["g8-integrated-science-pressure-and-energy-changes-4", "The large area increases the pressure so the tractor sinks", 1],
      ["g9-social-studies-climate-change-4", "Cut down trees and burn the waste", 0],
      ["g7-social-studies-human-rights-and-the-constitution-4", "By caning learners who make noise", 0],
      ["g4-agriculture-soil-and-its-care-4", "Cutting trees and overgrazing", 0],
      ["g7-agriculture-and-nutrition-nutrients-and-balanced-diet-4", "Beans for energy, sukuma wiki for body building and rice for protection", 0],
      ["g9-agriculture-and-nutrition-organic-and-integrated-farming-4", "It costs more and has more risk", 0],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Wearing gloves and following the rules", 0],
      ["g8-pre-technical-studies-computer-systems-and-safety-4", "Share your password with friends", 0],
      ["g4-christian-religious-education-god-the-creator-4", "Cut trees and throw rubbish anywhere", 0],
      ["g8-islamic-religious-education-justice-honesty-and-wastefulness-4", "Tell lies and cheat in exams", 0],
      ["g5-creative-arts-football-skills-and-rules-4", "Insult the other team and injure a player", 0],
      ["g6-creative-arts-string-instruments-4", "Leave it in the sun and pour water on it", 0],
      ["g10-islamic-religious-education-virtues-and-prohibitions-4", "Use false scales and hide the faults", 0],
      ["g10-business-studies-money-and-banking-4", "Share the PIN with a friend", 0],
      ["g10-business-studies-entrepreneurship-and-production-4", "The advantage is that work is boring. The disadvantage is that work is faster", 0],
      ["g10-business-studies-business-transactions-and-records-4", "The money in the bank increases and the amount it owes decreases", 1],
      ["g10-business-studies-business-transactions-and-records-4", "The money in the bank decreases but the amount it owes stays the same", 1],
      ["g10-english-nouns-quantifiers-and-pronouns-4", "A few means almost none but few means some", 0],
      ["g10-english-phrases-4", "The adjective phrase is bridge and the noun is extremely dangerous", 0],
      ["g10-core-mathematics-quadratic-expressions-and-equations-4", "x(x + 3) = 40, so the width is 8 and the length is 5", 1],
      ["g10-core-mathematics-vectors-and-linear-motion-4", "The distance is 100 km. The time is 20 hours. The speed is 5 km/h", 1],
      ["g10-essential-mathematics-area-surface-area-and-volume-4", "The volume is 3,000 cubic metres and it holds 3 litres", 0],
      ["g10-essential-mathematics-commercial-arithmetic-4", "The commission is 24,000 and the total pay is 4,000", 0],
      ["g10-biology-chemicals-of-life-4", "At 5 °C it is denatured. When it is boiled it becomes inactive", 0],
      ["g10-biology-transport-in-animals-4", "The right ventricle pumps blood to the whole body", 0],
      ["g10-chemistry-chemical-bonding-4", "Diamond has delocalised electrons", 0],
      ["g10-chemistry-periodicity-4", "The outer electron of sodium is further from the nucleus", 0],
      ["g10-physics-pressure-4", "The pressure is 4,000 and the force is 20", 0],
      ["g10-physics-temperature-and-expansion-4", "The cables contract when hot", 0],
      ["g10-physics-energy-work-power-and-machines-4", "The mechanical advantage is 80 and the efficiency is 3.2", 0],
      ["g10-physics-electrostatics-and-current-electricity-4", "The resistance is 1.5 and the current is 12", 0],
      ["g4-mathematics-area-and-time-in-daily-life-4", "Area = 36 square metres. Perimeter = 81 m", 0],
      ["g10-physics-pressure-4", "Force = 20 N, pressure = 4000 N/cm²", 0],
      ["g10-essential-mathematics-commercial-arithmetic-4", "Commission KSh 24,000, total KSh 4,000", 0],
      ["g4-agriculture-soil-and-its-care-4", "Remove the trees and let many animals graze", 0],
      ["g10-kiswahili-aina-za-maneno-4", "Kivumishi husimama badala ya nomino. Kiwakilishi hueleza sifa ya nomino", 0],
      ["g8-pre-technical-studies-computer-systems-and-safety-4", "Give your password to strangers", 0],
      ["g6-creative-arts-string-instruments-4", "Play it in the rain", 0],
      ["g10-english-phrases-4", "Noun: dangerous. Adjective phrase: old bridge", 0],
    ];
    for (const [k, text, marks] of wrong) assert.equal(at(k, text).marks, marks, `${k}: ${text}`);
  });
  test("Grades 4 to 10: right answers in many forms keep full marks under the stricter marking", () => {
    const right: [string, string][] = [
      ["g4-mathematics-place-value-4", "Smallest 2058, largest 8520"],
      ["g4-mathematics-place-value-4", "8520 and 2058"],
      ["g4-mathematics-area-and-time-in-daily-life-4", "Perimeter = 9+9+9+9 = 36 m. Area = 81 m²"],
      ["g4-mathematics-area-and-time-in-daily-life-4", "81 square metres, 36 m"],
      ["g5-mathematics-operations-on-whole-numbers-4", "18, I multiplied first and then subtracted"],
      ["g7-mathematics-linear-equations-4", "2x + 5 = 27, x = 11, so Chebet is 16"],
      ["g8-mathematics-rates-ratio-and-proportion-4", "15 days. Fewer workers take more time"],
      ["g8-mathematics-rates-ratio-and-proportion-4", "15 days, because more workers finish faster and fewer workers are slower"],
      ["g8-mathematics-circles-4", "One turn is 220 cm, distance = 220 × 10 = 2200 cm = 22 m"],
      ["g8-mathematics-circles-4", "22 m because the circumference is 220 cm"],
      ["g4-kiswahili-nomino-na-vitenzi-4", "paka, amelala"],
      ["g4-kiswahili-nomino-na-vitenzi-4", "Kitenzi ni amelala. Nomino ni paka"],
      ["g5-kiswahili-vivumishi-4", "Wingi: watoto wadogo. Umoja: mtoto mdogo"],
      ["g7-kiswahili-mnyambuliko-wa-vitenzi-4", "Mama anamsomesha mtoto. Barua ilisomwa na baba."],
      ["g8-kiswahili-ushairi-4", "Vina ni silabi zinazolingana mwishoni. Mizani ni hesabu ya silabi"],
      ["g9-kiswahili-hadithi-fupi-na-tamathali-za-usemi-4", "Sitiari haitumii maneno kama 'mithili ya' ila tashbihi hutumia kama"],
      ["g10-kiswahili-aina-za-maneno-4", "Kiwakilishi husimama badala ya nomino. Kivumishi hufafanua nomino"],
      ["g10-kiswahili-uundaji-wa-maneno-na-vinyume-4", "toka, fupi"],
      ["g10-kiswahili-uundaji-wa-maneno-na-vinyume-4", "refu - fupi, ingia - ondoka"],
      ["g6-science-technology-the-breathing-system-4", "Do not smoke. Do exercise"],
      ["g6-science-technology-the-breathing-system-4", "Smoking should be avoided and we should wear masks"],
      ["g8-integrated-science-elements-compounds-and-changes-4", "A physical change makes no new substance. A chemical change cannot be reversed"],
      ["g8-integrated-science-elements-compounds-and-changes-4", "A chemical change makes a new substance but a physical change does not. A physical change is reversible"],
      ["g8-integrated-science-pressure-and-energy-changes-4", "They have a bigger area so there is less pressure and it does not sink"],
      ["g8-integrated-science-pressure-and-energy-changes-4", "The larger area lowers the pressure, which stops it from sinking"],
      ["g9-social-studies-climate-change-4", "Plant trees and stop burning rubbish. Trees take in carbon dioxide"],
      ["g9-social-studies-climate-change-4", "Do not cut trees. Turn off lights to save electricity, so less fuel is burnt"],
      ["g9-social-studies-climate-change-4", "Recycle waste and use solar power to reduce smoke"],
      ["g7-social-studies-human-rights-and-the-constitution-4", "Ban caning and teach learners about their rights"],
      ["g7-social-studies-human-rights-and-the-constitution-4", "No caning. Treat everyone equally"],
      ["g4-agriculture-soil-and-its-care-4", "Avoid overgrazing. Plant trees"],
      ["g4-agriculture-soil-and-its-care-4", "Do not cut trees and make terraces"],
      ["g4-agriculture-soil-and-its-care-4", "Planting grass and building gabions"],
      ["g7-agriculture-and-nutrition-nutrients-and-balanced-diet-4", "Rice, cabbage and beans"],
      ["g7-agriculture-and-nutrition-nutrients-and-balanced-diet-4", "Protection: mango. Energy: chapati. Body building: eggs"],
      ["g7-agriculture-and-nutrition-nutrients-and-balanced-diet-4", "Ugali gives energy, fish builds the body and kale protects us from diseases"],
      ["g9-agriculture-and-nutrition-organic-and-integrated-farming-4", "It lowers costs. There is less risk"],
      ["g9-agriculture-and-nutrition-organic-and-integrated-farming-4", "More income and more food for the family"],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Not wearing gloves and breaking the rules"],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Lack of protective clothing. Poor lighting"],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Careless playing and slippery floors"],
      ["g8-pre-technical-studies-computer-systems-and-safety-4", "Never share your password. Do not talk to strangers"],
      ["g8-pre-technical-studies-computer-systems-and-safety-4", "Use a strong password and keep your address private. Avoid strangers"],
      ["g4-christian-religious-education-god-the-creator-4", "Picking up litter and planting trees"],
      ["g4-christian-religious-education-god-the-creator-4", "Do not cut trees. Throw waste in the bin"],
      ["g4-christian-religious-education-god-the-creator-4", "Feed animals and water plants"],
      ["g8-islamic-religious-education-justice-honesty-and-wastefulness-4", "Do not tell lies. Do not cheat in exams"],
      ["g8-islamic-religious-education-justice-honesty-and-wastefulness-4", "Avoid cheating and always tell the truth"],
      ["g5-creative-arts-football-skills-and-rules-4", "Not insulting others and helping an injured player"],
      ["g5-creative-arts-football-skills-and-rules-4", "Accept losing. Congratulate the winner and follow the rules"],
      ["g6-creative-arts-string-instruments-4", "Keep it away from water. Clean it"],
      ["g6-creative-arts-string-instruments-4", "Do not leave it in the sun. Put it in its case"],
      ["g6-creative-arts-string-instruments-4", "Keep it dry and replace broken strings"],
      ["g10-islamic-religious-education-virtues-and-prohibitions-4", "Use correct scales. Tell buyers about faults"],
      ["g10-islamic-religious-education-virtues-and-prohibitions-4", "Not hiding defects and not overcharging customers"],
      ["g10-islamic-religious-education-virtues-and-prohibitions-4", "Avoid false measures and pay debts on time"],
      ["g10-business-studies-money-and-banking-4", "Do not share the PIN. Log out after use"],
      ["g10-business-studies-money-and-banking-4", "Keep the password secret and avoid strangers"],
      ["g10-business-studies-money-and-banking-4", "Have a strong PIN and confirm the number"],
      ["g10-business-studies-entrepreneurship-and-production-4", "Disadvantage: it is monotonous. Advantage: output is higher"],
      ["g10-business-studies-entrepreneurship-and-production-4", "It is boring but workers become skilled"],
      ["g10-business-studies-business-transactions-and-records-4", "Both the bank balance and the amount it owes are reduced by 20,000"],
      ["g10-business-studies-business-transactions-and-records-4", "The bank falls by 20,000. The creditor's balance goes down by the same amount"],
      ["g10-english-nouns-quantifiers-and-pronouns-4", "A few friends means several friends, while few friends means hardly any"],
      ["g10-english-nouns-quantifiers-and-pronouns-4", "Few means not many and a few means some"],
      ["g10-english-phrases-4", "Bridge is the noun. Extremely dangerous to cyclists is the adjective phrase"],
      ["g10-english-phrases-4", "extremely dangerous to cyclists, bridge"],
      ["g10-core-mathematics-quadratic-expressions-and-equations-4", "x² + 3x = 40. x = 5, so the width is 5 m and the length is 8 m"],
      ["g10-core-mathematics-vectors-and-linear-motion-4", "20 km/h, because the distance is 100 km and the time is 5 hours"],
      ["g10-core-mathematics-vectors-and-linear-motion-4", "Total distance 100 km, total time 5 h, average speed 20 km/h"],
      ["g10-essential-mathematics-area-surface-area-and-volume-4", "3 m³ and 3000 litres"],
      ["g10-essential-mathematics-area-surface-area-and-volume-4", "It holds 3,000 litres. Volume = 3 m³"],
      ["g10-essential-mathematics-commercial-arithmetic-4", "Total pay = 20,000 + 4,000 = 24,000. Commission = 4,000"],
      ["g10-essential-mathematics-commercial-arithmetic-4", "4,000 and 24,000"],
      ["g10-biology-chemicals-of-life-4", "At 5 °C the enzyme is inactive. Boiling destroys it"],
      ["g10-biology-chemicals-of-life-4", "When it is boiled its shape changes. In the cold it has less energy"],
      ["g10-biology-chemicals-of-life-4", "At 5 °C it is not denatured, only inactive. Boiling denatures it"],
      ["g10-biology-transport-in-animals-4", "The right ventricle only pumps to the lungs but the left pumps to all parts of the body, so it needs more force"],
      ["g10-chemistry-chemical-bonding-4", "Graphite has delocalised electrons. Diamond has no free electrons"],
      ["g10-chemistry-chemical-bonding-4", "Diamond uses four electrons in bonds. Graphite has free electrons"],
      ["g10-chemistry-periodicity-4", "Potassium is larger than sodium so it loses its electron more easily"],
      ["g10-chemistry-periodicity-4", "Its outer electron is farther from the nucleus, so the attraction is weaker"],
      ["g10-physics-pressure-4", "4,000 N is the force and 20 N/cm² is the pressure"],
      ["g10-physics-pressure-4", "P = 100/5 = 20 N/cm². F = 20 × 200 = 4000 N"],
      ["g10-physics-pressure-4", "4000 N, 20 N/cm²"],
      ["g10-physics-temperature-and-expansion-4", "Metals expand when hot and contract when cold, so tight cables would snap"],
      ["g10-physics-temperature-and-expansion-4", "At night they shrink and could break"],
      ["g10-physics-energy-work-power-and-machines-4", "MA = 160/50 = 3.2, efficiency = MA/VR × 100 = 80%"],
      ["g10-physics-energy-work-power-and-machines-4", "Efficiency 80%, mechanical advantage 3.2"],
      ["g10-physics-electrostatics-and-current-electricity-4", "I = 18/12 = 1.5 A, R = 12 Ω"],
      ["g10-physics-electrostatics-and-current-electricity-4", "1.5 A and 12 Ω"],
      ["g4-mathematics-place-value-4", "Biggest = 8520; least = 2058"],
      ["g4-mathematics-place-value-4", "The largest number is 8,520. The smallest number is 2,058 because zero cannot be first."],
      ["g4-mathematics-area-and-time-in-daily-life-4", "9 x 9 = 81 m2 and 9 x 4 = 36 m"],
      ["g4-mathematics-area-and-time-in-daily-life-4", "The distance around the garden is 36 m and its area is 81 square metres"],
      ["g4-mathematics-area-and-time-in-daily-life-4", "36 m around, 81 square metres"],
      ["g7-mathematics-linear-equations-4", "Let Kiprop be x. Chebet is x + 5. x + x + 5 = 27. 2x = 22. x = 11. Chebet = 16"],
      ["g7-mathematics-linear-equations-4", "x + (x + 5) = 27, Kiprop is 11 and Chebet is 16"],
      ["g8-mathematics-rates-ratio-and-proportion-4", "15 days. It is bigger because there are fewer workers so the work is slower"],
      ["g8-mathematics-rates-ratio-and-proportion-4", "6 x 10 = 60, 60 / 4 = 15. Less people need more days"],
      ["g8-mathematics-rates-ratio-and-proportion-4", "15 days since the number of workers has reduced"],
      ["g8-mathematics-circles-4", "C = 22/7 x 70 = 220 cm, 220 x 10 = 2200 cm = 22 m"],
      ["g8-mathematics-circles-4", "Circumference = 2.2 m. In 10 turns it travels 22 m"],
      ["g8-mathematics-circles-4", "Distance covered is 10 x 220 cm = 22 m"],
      ["g4-kiswahili-nomino-na-vitenzi-4", "Nomino: paka. Kitenzi: amelala"],
      ["g4-kiswahili-nomino-na-vitenzi-4", "Paka ni nomino na amelala ni kitenzi"],
      ["g5-kiswahili-vivumishi-4", "Umoja - mtoto mdogo, wingi - watoto wadogo"],
      ["g5-kiswahili-vivumishi-4", "Mtoto mdogo analia. Watoto wadogo wanalia"],
      ["g7-kiswahili-mnyambuliko-wa-vitenzi-4", "Kutendwa: Kitabu kinasomwa na Juma. Kutendesha: Mwalimu anasomesha Kiswahili"],
      ["g7-kiswahili-mnyambuliko-wa-vitenzi-4", "Mwalimu alimsomesha Ali. Hadithi ilisomwa jana"],
      ["g8-kiswahili-ushairi-4", "Mizani ni idadi ya silabi katika kila mshororo ilhali vina ni silabi zinazofanana"],
      ["g8-kiswahili-ushairi-4", "Mizani: jumla ya silabi. Vina: silabi za mwisho zinazofanana"],
      ["g9-kiswahili-hadithi-fupi-na-tamathali-za-usemi-4", "Tashbihi hulinganisha vitu kwa kutumia kama. Sitiari hulinganisha bila kutumia kama"],
      ["g9-kiswahili-hadithi-fupi-na-tamathali-za-usemi-4", "Tashbihi ina maneno kama mithili ya, sitiari haina maneno hayo"],
      ["g10-kiswahili-aina-za-maneno-4", "Kivumishi hueleza zaidi kuhusu nomino ilhali kiwakilishi huchukua nafasi ya nomino"],
      ["g10-kiswahili-uundaji-wa-maneno-na-vinyume-4", "ingia: toka; refu: fupi"],
      ["g10-kiswahili-uundaji-wa-maneno-na-vinyume-4", "Kinyume cha refu ni fupi na cha ingia ni toka"],
      ["g6-science-technology-the-breathing-system-4", "Avoid smoking and stay away from dusty places"],
      ["g6-science-technology-the-breathing-system-4", "We should not smoke and we should do exercises"],
      ["g6-science-technology-the-breathing-system-4", "Stay in places with fresh air. Wear a mask when sweeping"],
      ["g6-science-technology-the-breathing-system-4", "Stop smoking cigarettes and eat well"],
      ["g8-integrated-science-elements-compounds-and-changes-4", "No new substance is formed in a physical change but a new one is formed in a chemical change. Physical changes are easy to reverse"],
      ["g8-integrated-science-elements-compounds-and-changes-4", "1. In physical change, no new substance is formed. 2. Chemical change is irreversible"],
      ["g8-integrated-science-elements-compounds-and-changes-4", "A chemical change cannot be easily reversed. It gives a new substance"],
      ["g8-integrated-science-pressure-and-energy-changes-4", "Wide tyres increase the area and reduce the pressure, so the tractor will not sink"],
      ["g8-integrated-science-pressure-and-energy-changes-4", "The area is large so pressure is low and it cannot get stuck. Narrow tyres would have more pressure"],
      ["g8-integrated-science-pressure-and-energy-changes-4", "A wide tyre has a big area. Pressure is smaller. This prevents the tractor from sinking into the soil"],
      ["g9-social-studies-climate-change-4", "Planting more trees and using bicycles. Bicycles do not burn fuel"],
      ["g9-social-studies-climate-change-4", "Avoid burning litter and plant trees. This keeps the air clean because there is less smoke"],
      ["g9-social-studies-climate-change-4", "Use solar panels. Switch off lights. This uses less fuel in power stations"],
      ["g9-social-studies-climate-change-4", "Reduce the cutting of trees and reuse paper, because trees absorb carbon dioxide"],
      ["g7-social-studies-human-rights-and-the-constitution-4", "Having rules against bullying and letting learners speak freely"],
      ["g7-social-studies-human-rights-and-the-constitution-4", "Stopping caning. Reporting abuse to the office"],
      ["g7-social-studies-human-rights-and-the-constitution-4", "Teachers should not beat learners but should listen to them. Everyone should be respected"],
      ["g4-agriculture-soil-and-its-care-4", "Making terraces and mulching"],
      ["g4-agriculture-soil-and-its-care-4", "Planting trees and not overgrazing"],
      ["g4-agriculture-soil-and-its-care-4", "Keep few animals to avoid overgrazing. Put stones across the slope"],
      ["g4-agriculture-soil-and-its-care-4", "We should stop cutting down trees and use cover crops"],
      ["g7-agriculture-and-nutrition-nutrients-and-balanced-diet-4", "Energy food: ugali. Body-building food: beans. Protective food: sukuma wiki"],
      ["g7-agriculture-and-nutrition-nutrients-and-balanced-diet-4", "Energy - rice, body building - meat, protection - cabbage and oranges"],
      ["g7-agriculture-and-nutrition-nutrients-and-balanced-diet-4", "Chapati for energy, ndengu for body building and an avocado for protection"],
      ["g7-agriculture-and-nutrition-nutrients-and-balanced-diet-4", "I would serve githeri with maize for energy and beans for body building, then a banana and spinach for protection"],
      ["g9-agriculture-and-nutrition-organic-and-integrated-farming-4", "If one crop fails the farmer still has animals. Manure is used on crops"],
      ["g9-agriculture-and-nutrition-organic-and-integrated-farming-4", "It reduces the cost of fertiliser and gives more income"],
      ["g9-agriculture-and-nutrition-organic-and-integrated-farming-4", "The farmer saves money and gets different products"],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Playing in the workshop and not wearing goggles"],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Working without gloves. Using broken tools"],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Failure to follow safety rules and tools left on the floor"],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Carelessness and not following rules"],
      ["g8-pre-technical-studies-computer-systems-and-safety-4", "Do not give your phone number to people you do not know. Use antivirus"],
      ["g8-pre-technical-studies-computer-systems-and-safety-4", "Not sharing personal information and telling your parents when something is wrong"],
      ["g8-pre-technical-studies-computer-systems-and-safety-4", "Create strong passwords, do not click on unknown links"],
      ["g8-pre-technical-studies-computer-systems-and-safety-4", "Keep your password secret. Talk to a teacher if you are bullied"],
      ["g10-business-studies-money-and-banking-4", "Never tell anyone your PIN. Report a lost phone at once"],
      ["g10-business-studies-money-and-banking-4", "By not sharing passwords and by checking the number before sending"],
      ["g10-business-studies-money-and-banking-4", "Change your PIN often and lock the phone"],
      ["g10-business-studies-money-and-banking-4", "Keep your PIN to yourself and ignore scam messages"],
      ["g4-christian-religious-education-god-the-creator-4", "Plant trees and flowers. Do not throw litter"],
      ["g4-christian-religious-education-god-the-creator-4", "By watering plants and by collecting rubbish"],
      ["g4-christian-religious-education-god-the-creator-4", "Keeping the environment clean and feeding cows"],
      ["g4-christian-religious-education-god-the-creator-4", "Not cutting down trees and being kind to animals"],
      ["g8-islamic-religious-education-justice-honesty-and-wastefulness-4", "Telling the truth to teachers. Not copying in exams"],
      ["g8-islamic-religious-education-justice-honesty-and-wastefulness-4", "Doing his own work and giving back what he finds to the owner"],
      ["g8-islamic-religious-education-justice-honesty-and-wastefulness-4", "He should not lie and he should not steal, he returns things"],
      ["g5-creative-arts-football-skills-and-rules-4", "Respecting the referee and obeying the rules"],
      ["g5-creative-arts-football-skills-and-rules-4", "Shaking hands with the other team. Playing without hurting or injuring others"],
      ["g5-creative-arts-football-skills-and-rules-4", "Greeting the opponents and not fighting"],
      ["g6-creative-arts-string-instruments-4", "Keep it in a bag away from the sun. Wipe the strings with a cloth"],
      ["g6-creative-arts-string-instruments-4", "Do not let it get wet with water and tune it well"],
      ["g6-creative-arts-string-instruments-4", "Protect it from rain and hang it on the wall"],
      ["g10-islamic-religious-education-virtues-and-prohibitions-4", "By weighing goods correctly and keeping promises"],
      ["g10-islamic-religious-education-virtues-and-prohibitions-4", "Give the full measure and tell the customer the truth"],
      ["g10-islamic-religious-education-virtues-and-prohibitions-4", "He should show the defects of the goods. He should charge fair prices"],
      ["g10-islamic-religious-education-virtues-and-prohibitions-4", "Not selling expired goods and not using false weights"],
      ["g10-business-studies-entrepreneurship-and-production-4", "Workers become experts and produce more goods, but they get tired of repeating one task"],
      ["g10-business-studies-entrepreneurship-and-production-4", "Advantage: each one becomes skilled at the job. Disadvantage: boredom"],
      ["g10-business-studies-entrepreneurship-and-production-4", "It saves time. If one worker is absent everything stops"],
      ["g10-business-studies-business-transactions-and-records-4", "Its cash in the bank decreases by 20,000 and its creditors decrease by 20,000"],
      ["g10-business-studies-business-transactions-and-records-4", "Bank reduces and liabilities reduce by KSh 20,000"],
      ["g10-business-studies-business-transactions-and-records-4", "The bank account will have 20,000 less. It now owes 20,000 less"],
      ["g10-english-nouns-quantifiers-and-pronouns-4", "\"Few\" shows that there are not enough friends, but \"a few\" shows that there are some friends"],
      ["g10-english-nouns-quantifiers-and-pronouns-4", "A few is positive and means some; few is negative"],
      ["g10-english-phrases-4", "Adjective phrase: extremely dangerous to cyclists. Noun: bridge"],
      ["g10-english-phrases-4", "\"extremely dangerous to cyclists\" describes the bridge"],
      ["g10-core-mathematics-quadratic-expressions-and-equations-4", "x(x+3)=40, x²+3x-40=0, (x+8)(x-5)=0, x=5 m"],
      ["g10-core-mathematics-quadratic-expressions-and-equations-4", "x² + 3x - 40 = 0. x = 5 or x = -8. Width is 5 m"],
      ["g10-core-mathematics-vectors-and-linear-motion-4", "60 + 40 = 100 km. 3 + 1 + 1 = 5 hours. 100 ÷ 5 = 20 km/h"],
      ["g10-core-mathematics-vectors-and-linear-motion-4", "Speed = distance ÷ time = 100 ÷ 5 = 20 km/h"],
      ["g10-core-mathematics-vectors-and-linear-motion-4", "The total time taken is 5 hours and the total distance is 100 km. Average speed is 20 km per hour"],
      ["g10-essential-mathematics-area-surface-area-and-volume-4", "2 x 1.5 x 1 = 3 cubic metres = 3000 litres"],
      ["g10-essential-mathematics-area-surface-area-and-volume-4", "V = 3 m3. 1 m3 = 1000 litres so it holds 3000 L"],
      ["g10-essential-mathematics-commercial-arithmetic-4", "5/100 x 80,000 = 4,000. 20,000 + 4,000 = 24,000"],
      ["g10-essential-mathematics-commercial-arithmetic-4", "Commission: KSh 4000. Total: 4000 + 20000 = KSh 24000"],
      ["g10-essential-mathematics-commercial-arithmetic-4", "She is paid 24,000 in total, of which 4,000 is commission"],
      ["g10-biology-chemicals-of-life-4", "At 5 °C the enzyme has little energy so it works slowly. When boiled, it is denatured"],
      ["g10-biology-chemicals-of-life-4", "The low temperature makes it inactive. High heat changes its shape so it cannot work"],
      ["g10-biology-chemicals-of-life-4", "It becomes inactive at 5 degrees and denatured at 100 degrees"],
      ["g10-biology-transport-in-animals-4", "The left ventricle pumps blood to all parts of the body while the right pumps to the lungs. This needs high pressure"],
      ["g10-biology-transport-in-animals-4", "Because it pushes blood around the body with great force"],
      ["g10-chemistry-chemical-bonding-4", "Graphite has free electrons which carry the current, while diamond has none free since all four are bonded"],
      ["g10-chemistry-chemical-bonding-4", "In graphite there are electrons that move. In diamond each carbon is bonded to four others"],
      ["g10-chemistry-chemical-bonding-4", "Diamond does not have free electrons because all electrons are used. Graphite has delocalised electrons"],
      ["g10-chemistry-periodicity-4", "Potassium has more shells than sodium, therefore its electron is lost easily"],
      ["g10-chemistry-periodicity-4", "Sodium is smaller and its electron is held strongly. Potassium has a bigger atom and loses the electron easily"],
      ["g10-chemistry-periodicity-4", "The outermost electron in potassium is far from the nucleus so it needs less energy to remove"],
      ["g10-physics-pressure-4", "Pressure = force/area = 100/5 = 20. The same pressure acts on the large piston: 20 x 200 = 4000 N"],
      ["g10-physics-pressure-4", "20 N/cm2, 4,000 N"],
      ["g10-physics-pressure-4", "The force on the large piston is 4,000 N because the pressure is 20 N/cm²"],
      ["g10-physics-temperature-and-expansion-4", "When it gets cold the wires contract and may break"],
      ["g10-physics-temperature-and-expansion-4", "Cables expand when hot. On cold days they become shorter and if they were tight they would snap"],
      ["g10-physics-temperature-and-expansion-4", "To leave room for contraction in cold weather so that they are not cut"],
      ["g10-physics-energy-work-power-and-machines-4", "M.A = L/E = 160/50 = 3.2 and Eff = 3.2/4 x 100% = 80%"],
      ["g10-physics-energy-work-power-and-machines-4", "Mechanical advantage is 3.2. Efficiency is 0.8 or 80%"],
      ["g10-physics-energy-work-power-and-machines-4", "Its efficiency is 80% since the mechanical advantage is 3.2"],
      ["g10-physics-electrostatics-and-current-electricity-4", "R = 2+4+6 = 12. I = V/R = 18/12 = 1.5"],
      ["g10-physics-electrostatics-and-current-electricity-4", "Current = 18 V ÷ 12 Ω = 1.5 A. Resistance = 12 Ω"],
      ["g10-physics-electrostatics-and-current-electricity-4", "Total resistance is 12 ohms and the current is 1.5 amps"],
      ["g10-essential-mathematics-area-surface-area-and-volume-4", "Volume = 3000 litres = 3 m³"],
      ["g10-essential-mathematics-area-surface-area-and-volume-4", "It holds 3 m³ × 1000 = 3000 litres"],
      ["g10-physics-pressure-4", "Force = pressure × area = 20 N/cm² × 200 = 4000 N"],
      ["g10-physics-energy-work-power-and-machines-4", "Efficiency = mechanical advantage ÷ 4 = 3.2 ÷ 4 = 80%"],
      ["g10-physics-electrostatics-and-current-electricity-4", "I = V ÷ total resistance = 18 ÷ 12 = 1.5 A"],
      ["g7-pre-technical-studies-safety-in-the-workplace-4", "Lack of training and dark rooms"],
      ["g4-agriculture-soil-and-its-care-4", "Contour ploughing. Planting grass"],
      ["g8-mathematics-circles-4", "Circumference = πd = 22/7 × 70 cm = 220 cm. Distance = 220 cm × 10 = 2,200 cm = 22 metres"],
    ];
    const ask = (k: string) => written.find((q) => q.key === k)!;
    for (const [k, text] of right) for (const given of [text, `${ask(k).prompt} ${text}`]) assert.equal(at(k, given).marks, ask(k).marks, `${k}: ${given}`);
  });
  test("a doubtful short answer goes to a teacher, with the reason", () => {
    const doubtful: [string, string, RegExp][] = [
      ["g4-mathematics-area-and-time-in-daily-life-4", "Area is 36 and distance around is 81", /swapped/],
      ["g4-mathematics-place-value-4", "smallest is 8,520 and largest is 2,058", /swapped/],
      ["g8-kiswahili-ushairi-4", "Vina ni idadi ya silabi, mizani ni sauti zinazofanana", /swapped/],
      ["g8-kiswahili-ushairi-4", "Mizani ni idadi ya silabi, vina ni sauti zinazofanana", /difference/],
      ["g7-mathematics-pythagorean-relationship-4", "The height is not 4 m", /opposite/],
      ["g4-science-technology-parts-of-a-plant-4", "roots suck drinks from the ground for the plant", /other words/],
      ["g4-english-the-lost-goat-4", "She took her torch at once and followed small hoof prints to the river", /quotation/],
    ];
    for (const [k, text, why] of doubtful) {
      const m = at(k, text);
      assert.equal(m.review, true, text);
      assert.match(m.why ?? "", why);
    }
    for (const q of written) if (q.kind === "short_answer") assert.equal(mark(q, "I do not remember this one xyz").review, false, q.key);
  });
});

describe("marking", () => {
  test("small differences in writing never make an answer wrong", () => {
    const yes = (a: string, b: string) => assert.equal(normalise(a), normalise(b), `${a} = ${b}`);
    yes(" Oxygen. ", "oxygen");
    yes("7,000", "7000");
    yes("0.50", "0.5");
    yes("24 cm", "24cm");
    yes("1 / 2", "1/2");
    yes("x = 4", "x=4");
    yes("−3", "-3");
    yes("‘Tis", "'tis".replace(/^'/, ""));
    const gap = (accepted: string, answer: string) => markAnswer("fill_blank", key({ accepted: [accepted] }), { text: answer }, 1, "____").marks;
    assert.equal(gap("7244", "7 244"), 1);
    assert.equal(gap("12", "1 2"), 0);
    assert.equal(gap("7244", "72 44"), 0);
    assert.notEqual(normalise("1/2"), normalise("12"));
    assert.notEqual(normalise("1.5"), normalise("15"));
  });
  test("keywords: whole words, endings with *, and pairs with +", () => {
    assert.ok(hasKeyword("The water evaporates quickly.", "evaporat*"));
    assert.ok(!hasKeyword("The category is wrong", "cat"));
    assert.ok(hasKeyword("more pressure, smaller area", "area+pressure"));
    assert.ok(!hasKeyword("more pressure", "area+pressure"));
    assert.ok(hasKeyword("It is 36 minutes, at 8:36am", "8:36*"));
    assert.ok(!hasKeyword("the answer is 118", "18"));
    for (const a of ["It is 36 cm", "36cm", "36"]) assert.ok(hasKeyword(a, "36*"), a);
    assert.ok(!hasKeyword("360 cm", "36*"));
    assert.ok(hasKeyword("Kitabu kinasomwa leo.", "*somwa"));
    assert.ok(!hasKeyword("Kitabu kinasomwa leo.", "somwa"));
    assert.ok(hasKeyword("Ngeli ni U - ZI", "u zi"));
  });
  test("any two: each idea earns one mark, once", () => {
    const p = key({ points: [{ text: "Two uses, such as fish or boats", keywords: ["fish*|catching", "boat*|transport", "sand"], marks: 2 }] });
    const mark = (text: string) => markAnswer("short_answer", p, { text }, 2);
    assert.equal(mark("Fishing and boats").marks, 2);
    assert.equal(mark("Transport, sand and fish").marks, 2);
    assert.equal(mark("Fishing and catching fish").marks, 1);
    assert.equal(mark("Fishing").feedback, "You have 1 of 2 for: Two uses, such as fish or boats.");
    assert.equal(mark("Nothing").marks, 0);
  });
  test("each kind of question", () => {
    const o = key({ option: "a" });
    assert.deepEqual(markAnswer("multiple_choice", o, { option: "a" }, 2), { outcome: "correct", marks: 2, feedback: null, review: false });
    assert.equal(markAnswer("true_false", o, { option: "b" }, 1).outcome, "incorrect");
    assert.equal(markAnswer("multiple_choice", o, null, 1).outcome, "unanswered");
    assert.equal(markAnswer("fill_blank", key({ accepted: ["Tana"] }), { text: "  " }, 1).outcome, "unanswered");
    assert.equal(markAnswer("fill_blank", key({ accepted: ["Tana"] }), { text: "river" }, 1).outcome, "incorrect");
    const fill = (prompt: string, accepted: string, text: string) => markAnswer("fill_blank", key({ accepted: [accepted] }), { text }, 1, prompt).marks;
    const area = "The area is ____ square centimetres. Use $\\pi = 3.14$.";
    for (const text of ["314", "314 square centimetres", "314 sq cm", "314cm²"]) assert.equal(fill(area, "314", text), 1, text);
    for (const text of ["314 cm", "314 m²", "31.4", "square centimetres"]) assert.equal(fill(area, "314", text), 0, text);
    for (const text of ["KSh 680", "680/=", "sh 680"]) assert.equal(fill("The new price is KSh ____.", "680", text), 1, text);
    assert.equal(fill("The carrying away of top soil is called soil ____.", "erosion", "soil erosion"), 1);
    assert.equal(fill("The carrying away of top soil is called soil ____.", "erosion", "soil"), 0);
    assert.equal(fill("They said that they ____ won.", "had", "have won"), 0);
    const p = key({ points: [{ text: "One", keywords: ["one"], marks: 1 }, { text: "Two", keywords: ["two"], marks: 2 }] });
    assert.deepEqual(markAnswer("short_answer", p, { text: "two" }, 3), { outcome: "partial", marks: 2, feedback: "You covered: Two. To earn more marks, add: One.", review: false });
    assert.equal(markAnswer("long_answer", p, { text: "one two" }, 3).review, true);
  });
});

describe("maths and figures", () => {
  test("fractions, powers and roots are laid out, and broken input never fails", () => {
    assert.deepEqual(parseMath("\\frac{3}{4}"), [{ t: "frac", a: [{ t: "text", s: "3" }], b: [{ t: "text", s: "4" }] }]);
    assert.equal(speakMath(parseMath("x^{2} + \\sqrt{9}")).replace(/\s+/g, " ").trim(), "x squared + square root of 9");
    for (const s of ["\\frac{3", "{", "}", "^", "\\", "\\frac", "_{a", "\\evil{x}"]) assert.ok(Array.isArray(parseMath(s)), s);
    assert.deepEqual(parseRich("Is $x$ **big**?").map((x) => x.t), ["text", "math", "text", "bold", "text"]);
    assert.deepEqual(parseRich("<script>alert(1)</script>"), [{ t: "text", s: "<script>alert(1)</script>" }]);
  });
  test("only figures we can draw are accepted", () => {
    assert.ok(isFigure({ type: "fraction", parts: 4, shaded: 1 }));
    for (const f of [null, "x", { type: "fraction", parts: 4, shaded: 5 }, { type: "html", html: "<b>" }, { type: "image", path: "../../secret.png", alt: "x" }, { type: "image", path: "https://evil.example/a.png", alt: "x" }, { type: "number_line", from: 0, to: 1e9, step: 1 }]) assert.ok(!isFigure(f), JSON.stringify(f));
  });
  test("numbers in words", () => {
    assert.deepEqual([durationText(0), durationText(65), durationText(3600), durationText(3725)], ["0 s", "1 min 5 s", "1 h", "1 h 2 min"]);
    assert.deepEqual([percentOf(1, 3), percentOf(0, 0), percentOf(null, 5)], [33, 0, 0]);
  });
});

describe("Grades 1 to 3", () => {
  const young = starterQuestions().filter((q) => ["G1", "G2", "G3"].includes(q.grade));
  test("nothing long to write, and few words to read", () => {
    assert.equal(young.length, 252);
    for (const q of young) {
      assert.ok(["multiple_choice", "true_false", "fill_blank"].includes(q.kind), q.key);
      for (const s of [q.prompt, q.explanation].flatMap((t) => t.split(/(?<=[.?!:])\s+/))) assert.ok(s.split(/\s+/).length <= 20, `${q.key}: ${s}`);
    }
  });
  test("true is not the usual answer", () => {
    const right = young.filter((q) => q.kind === "true_false").map((q) => q.options![0].correct);
    assert.ok(Math.abs(right.filter(Boolean).length / right.length - 0.5) <= 0.1);
  });
  test("the answer to every counting, clock and money picture is the answer marked right", () => {
    const right = (q: (typeof young)[number]) => q.options?.find((o) => o.correct)?.text ?? q.accepted![0];
    const seen: Record<string, string> = {};
    for (const q of young) {
      const f = q.figure;
      if (f?.type === "objects") {
        const n = f.groups.reduce((a, b) => a + b, 0) - (f.crossed ?? 0);
        assert.equal(right(q), String(n), q.key);
      }
      if (f?.type === "money" && q.kind === "fill_blank") assert.equal(right(q), String(f.amounts.reduce((a, b) => a + b, 0)), q.key);
      if (f?.type === "clock") seen[`${f.hour}:${f.minute}`] = right(q);
    }
    assert.deepEqual(seen, { "3:0": "3 o'clock", "4:30": "Half past 4", "9:15": "Quarter past 9" });
  });
  test("a picture's words let a blind child work it out, without giving the answer away", () => {
    assert.equal(describeFigure({ type: "objects", item: "egg", groups: [3], crossed: 1 }), "Picture to count. egg, egg, crossed out egg");
    assert.equal(describeFigure({ type: "clock", hour: 12, minute: 30 }), "Clock. The short hand is between 12 and 1. The long hand is at 6");
    for (const q of young) if (q.figure?.type === "shapes") assert.doesNotMatch(describeFigure(q.figure), /circle|triangle|rectangle|oval|square/i);
    for (const f of [{ type: "objects", item: "bomb", groups: [1] }, { type: "objects", item: "egg", groups: [11] }, { type: "objects", item: "egg", groups: [2], crossed: 3 }, { type: "objects", item: "egg", groups: [] },
      { type: "clock", hour: 13, minute: 0 }, { type: "clock", hour: 1, minute: 60 }, { type: "money", amounts: [40] }, { type: "shapes", shapes: ["star"] }]) assert.equal(isFigure(f), false, JSON.stringify(f));
  });
  test("Read to me says signs and gaps as words", () => {
    assert.equal(spokenText("58 − 23 = ____"), "58 take away 23 equals blank");
    assert.equal(spokenText("4 × 5 = ____"), "4 times 5 equals blank");
    assert.equal(spokenText("A well-known boy, 3 - 1."), "A well-known boy, 3 take away 1.");
    assert.deepEqual(spokenQuestion({ kind: "multiple_choice", subject: "English", prompt: "I ____ a girl.", options: [{ id: "x", text: "am" }, { id: "y", text: "is" }] }), ["I blank a girl.", "A. am", "B. is"]);
    assert.ok(isYoungGrade("G3") && !isYoungGrade("G4"));
    // Letters marked on a drawing stand alone, so "A" is never shown or read beside "B".
    const parts = { kind: "multiple_choice", options: ["B", "A", "None of them"].map((text) => ({ id: text, text })) } as const;
    assert.deepEqual([0, 1, 2].map((i) => choiceBadge({ ...parts, options: [...parts.options] }, i)), [null, null, null]);
    assert.equal(choiceBadge({ kind: "multiple_choice", options: [{ id: "x", text: "am" }, { id: "y", text: "I am" }] }, 1), "B");
  });
});

describe("Senior School", () => {
  const senior = starterQuestions().filter((q) => q.grade === "G10");
  test("six topics of four questions in each subject", () => {
    assert.deepEqual([...new Set(senior.map((q) => q.subject))], ["English", "Kiswahili", "Core Mathematics", "Essential Mathematics", "Biology", "Chemistry", "Physics",
      "History and Citizenship", "Geography", "Business Studies", "Christian Religious Education", "Islamic Religious Education"]);
    const topics = new Map<string, number>();
    for (const q of senior) topics.set(`${q.subject} ${q.topic}`, (topics.get(`${q.subject} ${q.topic}`) ?? 0) + 1);
    assert.equal(topics.size, 72);
    assert.ok([...topics.values()].every((n) => n === 4));
  });
  test("every reasonable way to write a right answer is accepted", () => {
    const mark = (k: string, text: string) => {
      const x = senior.find((q) => q.key === k)!;
      return markAnswer(x.kind, key({ accepted: x.accepted, points: x.points, model_answer: x.model_answer }), { text }, x.marks, x.prompt).marks;
    };
    const maths = "g10-core-mathematics-", essential = "g10-essential-mathematics-", vinyume = "g10-kiswahili-uundaji-wa-maneno-na-vinyume-4";
    for (const a of ["x(x+3)=40, x=5", "x² + 3x = 40 so the width is 5m", "(x + 3)x = 40; 5 metres"]) assert.equal(mark(`${maths}quadratic-expressions-and-equations-4`, a), 2, a);
    for (const a of ["(x+3)(x+4)=0, x=-3 or x=-4", "(x + 4)(x + 3), so −4 and −3"]) assert.equal(mark(`${essential}quadratic-equations-4`, a), 3, a);
    assert.equal(mark(`${essential}quadratic-equations-4`, "(x+3)(x+4)=0, x=3 or x=4"), 1);
    assert.equal(mark(`${essential}area-surface-area-and-volume-4`, "3 m³ and 3 000 litres"), 2);
    assert.equal(mark(`${essential}area-surface-area-and-volume-2`, "1,540 cm³"), 1);
    assert.equal(mark(`${essential}commercial-arithmetic-4`, "Commission = 5% x 80,000 = 4,000/=. Total = KSh 24,000"), 2);
    assert.equal(mark(`${maths}vectors-and-linear-motion-4`, "100km, 5 hrs, 20km/h"), 3);
    assert.equal(mark(`${maths}trigonometry-2`, "60°"), 1);
    for (const a of ["toka, fupi", "ondoka, mfupi"]) assert.equal(mark(vinyume, a), 2, a);
    assert.equal(mark("g10-english-verbs-tense-and-aspect-2", "has taught"), 1);
    const science: [string, string, number][] = [
      ["biology-cell-structure-2", "×800", 1], ["biology-cell-structure-4", "It is long so it has a big surface area, and it has a thin wall", 2],
      ["biology-cell-structure-4", "its cell sap is more concentrated", 1],
      ["biology-chemicals-of-life-4", "It is inactive at 5°C. Boiling denatures it", 2], ["biology-chemicals-of-life-4", "It is slow and then it stops", 0],
      ["biology-nutrition-in-plants-and-animals-4", "there are many capillaries and the walls are one cell thick", 2],
      ["biology-transport-in-animals-2", "5,040", 1], ["biology-transport-in-animals-4", "It has to pump blood to all parts of the body, so it needs higher pressure", 2],
      ["chemistry-the-atom-4", "75/100 x 35 + 25/100 x 37 = 35.5", 2], ["chemistry-the-atom-4", "0.75 × 35 + 0.25 × 37 = 35.5", 2], ["chemistry-the-atom-4", "36", 0],
      ["chemistry-chemical-bonding-4", "Graphite has delocalised electrons. Diamond uses all its electrons in bonding", 2],
      ["chemistry-periodicity-4", "Its atom is larger so it loses the electron more easily", 2],
      ["chemistry-introduction-to-salts-4", "Barium nitrate and sodium sulphate. Filter, then rinse and dry", 3], ["chemistry-introduction-to-salts-4", "barium chloride + sulphuric acid, filter it", 2],
      ["physics-pressure-2", "400 N/m²", 1], ["physics-pressure-4", "20 N/cm2 and 4,000N", 2], ["physics-temperature-and-expansion-1", "300K", 1],
      ["physics-temperature-and-expansion-4", "They shrink at night and may snap", 2], ["physics-moments-and-equilibrium-2", "12Nm", 1],
      ["physics-energy-work-power-and-machines-4", "M.A = 3.2, efficiency = 80 %", 2], ["physics-waves-2", "20m/s", 1],
      ["physics-electrostatics-and-current-electricity-2", "5Ω", 1], ["physics-electrostatics-and-current-electricity-4", "R = 12 ohms, I = 1.5A", 2],
    ];
    assert.deepEqual(science.filter(([k, a, marks]) => mark(`g10-${k}`, a) !== marks).map(([k, a]) => `${k}: ${a} = ${mark(`g10-${k}`, a)}`), []);
  });
  test("written answers in the humanities are marked fairly", () => {
    const h = "history-and-citizenship-", g = "geography-", b = "business-studies-", c = "christian-religious-education-", i = "islamic-religious-education-";
    const answers: [string, string, number][] = [
      [h + "peoples-of-kenya-4", "They fought over land and they intermarried", 2], [h + "peoples-of-kenya-4", "They were many", 0],
      [h + "early-humans-and-african-civilisations-4", "People stopped moving from place to place and there was more food", 2],
      [h + "colonial-rule-in-kenya-and-africa-4", "To get raw materials and a market for goods", 2], [h + "colonial-rule-in-kenya-and-africa-4", "To stop slave trade", 1],
      [h + "african-nationalism-and-the-global-wars-4", "African soldiers learned to use guns, and Britain became weak", 2],
      [h + "public-participation-and-elections-4", "attending a baraza and writing to the MCA", 2], [h + "public-participation-and-elections-4", "By fighting", 0],
      [h + "industrial-revolution-and-the-commonwealth-4", "Africans were colonised and their resources like cotton were taken", 2],
      [g + "map-reading-2", "3km", 1], [g + "map-reading-4", "2km, gradient 1 in 10", 2], [g + "map-reading-4", "2,000 m and 1:10", 2], [g + "map-reading-4", "200,000 cm, 1:1000", 0],
      [g + "statistical-methods-2", "125mm", 1], [g + "statistical-methods-4", "farmers who cannot read, and some will not send it back", 2],
      [g + "rocks-4", "building houses and making cement", 1], [g + "rocks-4", "Building stones; tourist attraction", 2],
      [g + "folding-volcanoes-and-earthquakes-4", "Have drills and build strong houses", 2], [g + "folding-volcanoes-and-earthquakes-4", "Pray and run", 0],
      [g + "agriculture-4", "Use irrigation and add manure", 2], [g + "mining-energy-and-industry-4", "To reduce transport costs. It causes air pollution", 2], [g + "mining-energy-and-industry-4", "It causes air pollution", 1],
      [b + "money-and-banking-4", "Do not share your PIN with anyone and do not open strange links", 2],
      [b + "business-goals-and-budgeting-2", "7,000", 1], [b + "business-goals-and-budgeting-4", "Reduce expenses and get a loan", 2],
      [b + "business-activities-and-ownership-2", "Ksh 60,000", 0], [b + "business-activities-and-ownership-3", "KSh 10,000", 1], [b + "business-activities-and-ownership-4", "they get loans and better prices", 2],
      [b + "entrepreneurship-and-production-3", "16,000/=", 1], [b + "entrepreneurship-and-production-4", "It saves time but the worker gets bored", 2],
      [b + "public-finance-and-international-trade-4", "building roads and buying medicines", 2],
      [b + "business-transactions-and-records-3", "180,000", 1], [b + "business-transactions-and-records-4", "Bank reduces by 20,000 and creditors reduce by 20,000", 2],
      [b + "business-transactions-and-records-4", "The bank balance decreases and the debt becomes less", 2], [b + "business-transactions-and-records-4", "The bank goes up", 0],
      [c + "the-holy-bible-4", "The writers were led by the Holy Spirit so it is true", 2], [c + "the-exodus-and-the-sinai-covenant-4", "He gave them quails and water", 2],
      [c + "elijah-and-amos-4", "bribery in the courts and idolatry", 2], [c + "early-life-of-jesus-and-the-galilean-ministry-4", "turn the other cheek and love your enemies", 2],
      [c + "the-holy-spirit-and-spiritual-gifts-4", "He would teach and comfort them", 2], [c + "christian-ethics-and-family-life-4", "praying with them and counselling", 2],
      [i + "compilation-of-the-qur-an-4", "Because people were reading it differently. He sent copies to different provinces", 2],
      [i + "study-of-hadith-2", "Matn", 1], [i + "study-of-hadith-4", "good memory and honesty", 2],
      [i + "special-prayers-and-funeral-rites-4", "If a few people do it the others are excused, and if no one does it everyone gets a sin", 2],
      [i + "zakat-2", "20,000", 1], [i + "zakat-4", "It reduces poverty and removes greed", 2],
      [i + "virtues-and-prohibitions-4", "Using correct scales and telling the truth", 2], [i + "the-umayyad-dynasty-and-muslim-scholars-4", "Built the Dome of the Rock and minted coins", 2],
    ];
    const wrong = answers.flatMap(([k, text, marks]) => {
      const x = senior.find((q) => q.key === `g10-${k}`);
      if (!x) return [`no question ${k}`];
      const got = markAnswer(x.kind, key({ accepted: x.accepted, points: x.points, model_answer: x.model_answer }), { text }, x.marks, x.prompt).marks;
      return got === marks ? [] : [`${k}: ${text} = ${got}, not ${marks}`];
    });
    assert.deepEqual(wrong, []);
  });
  const eleven = starterQuestions().filter((q) => q.grade === "G11");
  test("Grade 11 has six topics of four questions in each subject", () => {
    assert.deepEqual([...new Set(eleven.map((q) => q.subject))], ["English", "Kiswahili", "Core Mathematics", "Essential Mathematics", "Biology", "Chemistry", "Physics",
      "History and Citizenship", "Geography", "Business Studies", "Christian Religious Education", "Islamic Religious Education"]);
    const topics = new Map<string, number>();
    for (const q of eleven) topics.set(`${q.subject} ${q.topic}`, (topics.get(`${q.subject} ${q.topic}`) ?? 0) + 1);
    assert.equal(topics.size, 72);
    assert.ok([...topics.values()].every((n) => n === 4));
  });
  test("Grade 11 written answers that say the opposite, or swap two things, earn no marks", () => {
    const lines = readFileSync(new URL("./fixtures/g11-marking.txt", import.meta.url), "utf8").split(/\r?\n/).filter(Boolean).map((l) => l.split("|"));
    assert.equal(new Set(lines.map(([k]) => k)).size, 40);
    const wrong = lines.flatMap(([k, marks, text]) => {
      const x = eleven.find((q) => q.key === k);
      if (!x) return [`no question ${k}`];
      const got = markAnswer(x.kind, key({ accepted: x.accepted, points: x.points, model_answer: x.model_answer }), { text }, x.marks, x.prompt).marks;
      return got === Number(marks) ? [] : [`${k}: ${text} = ${got}, not ${marks}`];
    });
    assert.deepEqual(wrong, []);
  });
  test("Grade 4 to 10 written answers: right ones in other words earn full marks, opposite ones earn none", () => {
    const lines = readFileSync(new URL("./fixtures/g4-g10-marking.txt", import.meta.url), "utf8").split(/\r?\n/).filter(Boolean).map((l) => l.split("|"));
    const written = new Map(starterQuestions().filter((q) => q.points && /^G([4-9]|10)$/.test(q.grade)).map((q) => [q.key, q]));
    assert.deepEqual([...new Set(lines.map(([k]) => k))].sort(), [...written.keys()].sort());
    const wrong = lines.flatMap(([k, marks, text]) => {
      const x = written.get(k)!;
      const got = markAnswer(x.kind, key({ accepted: x.accepted, points: x.points, model_answer: x.model_answer }), { text }, x.marks, x.prompt).marks;
      return got === Number(marks) ? [] : [`${k}: ${text} = ${got}, not ${marks}`];
    });
    assert.deepEqual(wrong, []);
  });
  test("Grade 12 written answers: right ones in other words earn full marks, opposite ones earn none", () => {
    const lines = readFileSync(new URL("./fixtures/g12-marking.txt", import.meta.url), "utf8").split(/\r?\n/).filter(Boolean).map((l) => l.split("|"));
    const written = new Map(starterQuestions().filter((q) => q.points && q.grade === "G12").map((q) => [q.key, q]));
    assert.deepEqual([...new Set(lines.map(([k]) => k))].sort(), [...written.keys()].sort());
    const wrong = lines.flatMap(([k, marks, text]) => {
      const x = written.get(k)!;
      const got = markAnswer(x.kind, key({ accepted: x.accepted, points: x.points, model_answer: x.model_answer }), { text }, x.marks, x.prompt).marks;
      return got === Number(marks) ? [] : [`${k}: ${text} = ${got}, not ${marks}`];
    });
    assert.deepEqual(wrong, []);
  });
  test("Grade 11 answers are marked fairly", () => {
    const e = "english-", k = "kiswahili-", c = "core-mathematics-", m = "essential-mathematics-";
    const answers: [string, string, number][] = [
      [e + "nouns-adjectives-and-prepositions-4", "The game went on in spite of the rain.", 2], [e + "nouns-adjectives-and-prepositions-4", "In spite of it rained, the game went on.", 1],
      [e + "nouns-adjectives-and-prepositions-4", "Although it rained, the game went on.", 0],
      [e + "main-and-helping-verbs-2", "doesn’t play", 1], [e + "main-and-helping-verbs-2", "does not plays", 0],
      [e + "adverbs-and-phrases-4", "chairs, under the mango tree", 2], [e + "adverbs-and-phrases-4", "under the mango tree", 1], [e + "adverbs-and-phrases-4", "tree", 0],
      [e + "relative-adverbial-and-noun-clauses-4", "The nurse who treated you is my aunt", 2], [e + "relative-adverbial-and-noun-clauses-4", "My aunt is the nurse who treated you", 2],
      [e + "relative-adverbial-and-noun-clauses-4", "The nurse is my aunt who treated you.", 1],
      [e + "close-reading-and-clear-sentences-4", "It is in poor condition because there is a puddle on the floor", 2], [e + "close-reading-and-clear-sentences-4", "Wanjiru loves it", 0],
      [k + "aina-za-maneno-4", "walikuwa, maktabani", 2], [k + "aina-za-maneno-4", "wanasoma", 0],
      [k + "ngeli-za-nomino-2", "zimeanguka", 1], [k + "ngeli-za-nomino-2", "umeanguka", 0],
      [k + "hali-za-me-hu-ka-na-ukanushaji-4", "Yanafuatana na yalifanyika zamani", 2], [k + "hali-za-me-hu-ka-na-ukanushaji-4", "mfuatano wa matendo, wakati uliopita", 2],
      [k + "uundaji-wa-maneno-na-visawe-4", "somo, mapishi", 2], [k + "uundaji-wa-maneno-na-visawe-4", "someka, pikia", 0],
      [k + "sehemu-za-sentensi-na-uakifishaji-4", "Kiima: wachezaji wetu. Kiarifu: wameshinda kombe", 2], [k + "sehemu-za-sentensi-na-uakifishaji-3", "alama ya kuuliza", 1],
      [c + "sequences-and-series-4", "1,600/= and total 3100", 2], [c + "sequences-and-series-4", "3,200 and 6,300", 0],
      [c + "angles-in-a-circle-2", "140°", 1], [c + "angles-in-a-circle-4", "PRQ = 90° and PQR = 55°", 2], [c + "angles-in-a-circle-4", "90 degrees, 55 degrees", 2],
      [c + "permutations-combinations-and-probability-4", "3/8 x 2/7 = 6/56 and 5/8 x 4/7 = 20/56", 2], [c + "permutations-combinations-and-probability-4", "9/64 and 25/64", 0],
      [c + "functions-and-differentiation-4", "v=3t^2+2, 14m/s", 2], [c + "functions-and-differentiation-4", "ds/dt = 3t² + 2 = 14 m/s", 2], [c + "functions-and-differentiation-4", "4 m", 0],
      [m + "variation-4", "k=30, cost = 12,000", 2], [m + "arithmetic-sequences-and-series-2", "−4", 1], [m + "arithmetic-sequences-and-series-2", "4", 0],
      [m + "arithmetic-sequences-and-series-4", "Sh 230 and Sh 1,400", 2], [m + "speed-and-relative-motion-2", "2 hours", 1],
      [m + "customs-duty-and-vat-2", "50,000", 1], [m + "customs-duty-and-vat-4", "250,000 and 125,000", 2], [m + "customs-duty-and-vat-4", "250,000 and 100,000", 1],
      [m + "scale-drawing-and-bearings-2", "200,000", 1], [m + "scale-drawing-and-bearings-2", "2000", 0], [m + "grouped-data-and-probability-2", "15 minutes", 1],
      [m + "grouped-data-and-probability-4", "0.7 and 0.6", 2], [m + "grouped-data-and-probability-4", "70% and 3/5", 2],
      ["biology-classification-of-living-things-4","Genus begins with a capital letter; it should be underlined",2],
      ["biology-classification-of-living-things-4","It must be long",0],
      ["biology-ecology-4","It has spines instead of leaves and a fleshy stem to store water",2],
      ["biology-ecology-4","It likes the sun",0],
      ["biology-ecology-4","It has long roots",1],
      ["biology-cell-division-4","Mitosis gives 2 cells but meiosis gives 4. Meiosis halves the chromosomes",2],
      ["biology-cell-division-4","They are both in cells",0],
      ["biology-reproduction-in-plants-and-animals-4","They mature quickly but they can all get the same disease",2],
      ["biology-reproduction-in-plants-and-animals-4","It is cheap",0],
      ["biology-growth-and-development-2","Pupa",1],
      ["biology-growth-and-development-4","The seed is alive but cannot germinate. Soak it in warm water",2],
      ["biology-growth-and-development-4","rub them with sand paper",1],
      ["biology-excretion-and-homeostasis-4","We sweat and the blood vessels dilate",2],
      ["biology-excretion-and-homeostasis-4","The hairs stand up",0],
      ["chemistry-the-mole-2","0.10",1],
      ["chemistry-the-mole-4","moles = 4/40 = 0.1, conc = 0.2M",2],
      ["chemistry-the-mole-4","0.1 mol, 0.2 mol/dm³",2],
      ["chemistry-the-mole-4","40 and 8",0],
      ["chemistry-oxygen-nitrogen-and-hydrogen-4","Nitrogen, its boiling point is lower",2],
      ["chemistry-oxygen-nitrogen-and-hydrogen-4","Oxygen because it is lighter",0],
      ["chemistry-oxygen-nitrogen-and-hydrogen-4","Nitrogen because it boils at a lower temperature",2],
      ["chemistry-gas-laws-2","400cm³",1],
      ["chemistry-gas-laws-4","Particles gain kinetic energy and the pressure increases",2],
      ["chemistry-gas-laws-4","The can melts",0],
      ["chemistry-hydrocarbons-2","Butane",1],
      ["chemistry-hydrocarbons-4","ethene has C=C double bond while ethane has only single bonds",2],
      ["physics-linear-and-projectile-motion-2","30m/s",1],
      ["physics-linear-and-projectile-motion-4","h = 20m, distance = 16m",2],
      ["physics-linear-and-projectile-motion-4","16 metres",1],
      ["physics-heat-transmission-4","No conduction or convection in a vacuum, and shiny surfaces reflect heat",2],
      ["physics-heat-transmission-4","It is closed tightly",0],
      ["physics-refraction-of-light-2","1.50",1],
      ["physics-refraction-of-light-4","from glass to air, a less dense medium, and the angle is bigger than the critical angle",2],
      ["physics-electromagnetic-waves-and-x-rays-2","3m",1],
      ["physics-electromagnetic-waves-and-x-rays-4","Wear lead aprons and go to another room",2],
      ["physics-electromagnetic-waves-and-x-rays-4","Wash hands",0],
      ["physics-capacitors-and-diodes-2","6µF",1],
      ["physics-magnetic-effect-of-electric-current-4","Iron is demagnetised but steel remains a magnet",2],
      ["physics-magnetic-effect-of-electric-current-4","Iron is cheaper",0],
      ["history-and-citizenship-kenyan-responses-to-colonialism-3","Giriama people",1],
      ["history-and-citizenship-kenyan-responses-to-colonialism-4","They only had spears and they did not unite",2],
      ["history-and-citizenship-kenyan-responses-to-colonialism-4","They were few",0],
      ["history-and-citizenship-county-governments-and-public-resources-2","the governor",1],
      ["history-and-citizenship-county-governments-and-public-resources-4","From the national government and from parking fees",2],
      ["history-and-citizenship-county-governments-and-public-resources-4","By printing it",0],
      ["history-and-citizenship-national-security-in-kenya-2","Inspector-General",1],
      ["history-and-citizenship-national-security-in-kenya-4","Join nyumba kumi and report criminals",2],
      ["history-and-citizenship-national-security-in-kenya-4","Stay at home",0],
      ["history-and-citizenship-colonial-administration-and-independent-africa-4","Military coups and tribal wars",2],
      ["history-and-citizenship-colonial-administration-and-independent-africa-4","corruption",1],
      ["history-and-citizenship-the-french-revolution-and-the-second-industrial-revolution-2","King Louis XVI",1],
      ["history-and-citizenship-the-french-revolution-and-the-second-industrial-revolution-4","The poor were taxed heavily and there was no food",2],
      ["history-and-citizenship-human-rights-and-peace-building-2","mediator",1],
      ["history-and-citizenship-human-rights-and-peace-building-4","People die and children stop going to school",2],
      ["geography-weather-and-climate-2","23°C",1],
      ["geography-weather-and-climate-4","Plant trees and use solar power",2],
      ["geography-weather-and-climate-4","Pray",0],
      ["geography-vegetation-4","They bring rain and we get herbs",2],
      ["geography-weathering-mass-wasting-and-soils-3","landslide",1],
      ["geography-weathering-mass-wasting-and-soils-4","planting trees and evacuating people when it rains",2],
      ["geography-the-water-cycle-and-rivers-2","ox-bow",1],
      ["geography-the-water-cycle-and-rivers-4","The soft rock is eroded faster than the hard rock",2],
      ["geography-the-water-cycle-and-rivers-4","Water falls down",0],
      ["geography-wildlife-and-tourism-3","exchange",1],
      ["geography-wildlife-and-tourism-4","Poaching and lack of water",2],
      ["geography-transport-and-communication-4","Paying by M-Pesa and studying online",2],
      ["geography-transport-and-communication-4","They are nice",0],
      ["business-studies-private-and-public-limited-companies-3","dividends",1],
      ["business-studies-private-and-public-limited-companies-4","It raises more capital but it is costly to start",2],
      ["business-studies-demand-supply-and-price-3","40 packets",1],
      ["business-studies-demand-supply-and-price-4","It is raining and they were advertised",2],
      ["business-studies-demand-supply-and-price-4","They like them",0],
      ["business-studies-the-ledger-and-trial-balance-3","20,000",1],
      ["business-studies-the-ledger-and-trial-balance-4","No, because an item can be posted to the wrong account",2],
      ["business-studies-the-ledger-and-trial-balance-4","Yes it proves it",0],
      ["business-studies-cash-books-and-bank-reconciliation-2","KSh 5,000",1],
      ["business-studies-cash-books-and-bank-reconciliation-4","bank charges and unpresented cheques",2],
      ["business-studies-savings-investments-and-financial-markets-2","6,000/=",1],
      ["business-studies-savings-investments-and-financial-markets-4","To reduce risk. It promises to double your money",2],
      ["business-studies-consumer-protection-and-international-trade-3","lading",1],
      ["business-studies-consumer-protection-and-international-trade-4","KEBS mark and expiry date",2],
      ["christian-religious-education-joshua-and-the-judges-4","He anointed Saul and prayed for them",2],
      ["christian-religious-education-kingship-in-israel-and-prophet-jeremiah-4","idolatry and oppressing the poor",2],
      ["christian-religious-education-kingship-in-israel-and-prophet-jeremiah-4","laziness",0],
      ["christian-religious-education-parables-of-jesus-2","ninety nine",1],
      ["christian-religious-education-parables-of-jesus-4","He hugged him. God is merciful",2],
      ["christian-religious-education-parables-of-jesus-4","He sent him away",0],
      ["christian-religious-education-prayer-and-faith-3","one",1],
      ["christian-religious-education-prayer-and-faith-4","To thank God and to confess sins",2],
      ["christian-religious-education-the-early-church-and-missionaries-4","Built schools and hospitals",2],
      ["christian-religious-education-christian-views-on-work-money-and-leisure-3","Sabbath",1],
      ["christian-religious-education-christian-views-on-work-money-and-leisure-4","Pay them well and give them leave",2],
      ["islamic-religious-education-translation-of-the-qur-an-and-collections-of-hadith-4","Fluent in Arabic and trustworthy",2],
      ["islamic-religious-education-sources-of-sharia-and-the-schools-of-law-2","Ijma'",1],
      ["islamic-religious-education-sources-of-sharia-and-the-schools-of-law-4","Using analogy, for example bhang is haram like wine",2],
      ["islamic-religious-education-islamic-finance-and-waqf-3","capital",1],
      ["islamic-religious-education-islamic-finance-and-waqf-4","Donating property for charity, like a mosque",2],
      ["islamic-religious-education-care-for-orphans-virtues-and-prohibitions-3","slander",1],
      ["islamic-religious-education-care-for-orphans-virtues-and-prohibitions-4","The innocent are jailed and people hate each other",2],
      ["islamic-religious-education-the-abbasid-and-fatimid-dynasties-3","Cairo",1],
      ["islamic-religious-education-the-abbasid-and-fatimid-dynasties-4","Mongol invasion and weak caliphs",2],
      ["islamic-religious-education-the-abbasid-and-fatimid-dynasties-4","It was old",0],
      ["islamic-religious-education-islam-in-africa-and-muslim-scholars-3","Kadhi",1],
      ["islamic-religious-education-islam-in-africa-and-muslim-scholars-4","Merchants and marriage",2],
    ];
    const wrong = answers.flatMap(([k, text, marks]) => {
      const x = eleven.find((q) => q.key === `g11-${k}`);
      if (!x) return [`no question ${k}`];
      const got = markAnswer(x.kind, key({ accepted: x.accepted, points: x.points, model_answer: x.model_answer }), { text }, x.marks, x.prompt).marks;
      return got === marks ? [] : [`${k}: ${text} = ${got}, not ${marks}`];
    });
    assert.deepEqual(wrong, []);
  });

  const twelve = starterQuestions().filter((q) => q.grade === "G12");
  test("Grade 12 has six topics of four questions in each subject", () => {
    assert.deepEqual([...new Set(twelve.map((q) => q.subject))], ["English", "Kiswahili", "Core Mathematics", "Essential Mathematics", "Biology", "Chemistry", "Physics", "History and Citizenship", "Geography", "Business Studies", "Christian Religious Education", "Islamic Religious Education"]);
    const topics = new Map<string, number>();
    for (const q of twelve) topics.set(`${q.subject} ${q.topic}`, (topics.get(`${q.subject} ${q.topic}`) ?? 0) + 1);
    assert.equal(topics.size, 72);
    assert.ok([...topics.values()].every((n) => n === 4));
  });
  test("Grade 12 answers are marked fairly", () => {
    const answers: [string, string, number][] = [
      ["english-word-formation-and-reciprocal-pronouns-2","Other",1],
      ["english-word-formation-and-reciprocal-pronouns-4","arrival, decision",2],
      ["english-word-formation-and-reciprocal-pronouns-4","arriving, decided",0],
      ["english-phrasal-verbs-and-verb-usage-2","for",0],
      ["english-phrasal-verbs-and-verb-usage-4","postponed, cancelled",2],
      ["english-adjectives-and-determiners-4","A boring speaker makes people sleepy but a bored one feels tired of it",2],
      ["english-adjectives-and-determiners-4","They are the same",0],
      ["english-noun-clauses-and-adverbial-clauses-4","The box was so heavy that no one could lift it.",2],
      ["english-noun-clauses-and-adverbial-clauses-4","The box was heavy so nobody could lift it.",0],
      ["english-inversion-and-reported-speech-2","have I seen",1],
      ["english-inversion-and-reported-speech-2","I have seen",0],
      ["english-inversion-and-reported-speech-4","Mr Kiptoo said he would visit the school the following day.",2],
      ["english-inversion-and-reported-speech-4","Mr Kiptoo said that he will visit the school tomorrow.",0],
      ["english-punctuation-linking-words-and-clear-writing-4","Either Akinyi won or Nekesa won",2],
      ["english-punctuation-linking-words-and-clear-writing-4","She won",0],
      ["kiswahili-viwakilishi-viunganishi-vihusishi-na-vihisishi-4","Lo, yeye",2],
      ["kiswahili-viwakilishi-viunganishi-vihusishi-na-vihisishi-4","ameanguka",0],
      ["kiswahili-ngeli-za-nomino-2","yameenea",1],
      ["kiswahili-ngeli-za-nomino-2","zimeenea",0],
      ["kiswahili-hali-ya-masharti-na-ukanushaji-2","Usiposoma",1],
      ["kiswahili-hali-ya-masharti-na-ukanushaji-4","La, haikunyesha. Mimea haikustawi",2],
      ["kiswahili-hali-ya-masharti-na-ukanushaji-4","Ndiyo, ilinyesha na ilistawi",0],
      ["kiswahili-uundaji-wa-maneno-na-vitawe-4","Kupanda mbegu na kupanda mlima",2],
      ["kiswahili-uundaji-wa-maneno-na-vitawe-4","Ni neno",0],
      ["kiswahili-virai-na-vishazi-4","Mtoto mdogo",1],
      ["core-mathematics-sets-4","Both = 17, Biology only = 15",2],
      ["core-mathematics-sets-4","7 and 25",0],
      ["core-mathematics-binomial-expansion-4","1 + 5x + 10x^2 and 1.104",2],
      ["core-mathematics-binomial-expansion-4","1+5x+10x², 1.10",1],
      ["core-mathematics-rates-of-work-and-mixtures-2","2 hours",1],
      ["core-mathematics-rates-of-work-and-mixtures-4","360 hours, 9 days",2],
      ["core-mathematics-vectors-in-three-dimensions-4","(4, 6, 12) and 14",2],
      ["core-mathematics-vectors-in-three-dimensions-4","AB=4i+6j+12k, |AB|=14",2],
      ["core-mathematics-vectors-in-three-dimensions-4","(6, 10, 18)",0],
      ["core-mathematics-standard-deviation-and-quartiles-4","mean = 10, SD = 5",2],
      ["core-mathematics-standard-deviation-and-quartiles-4","10 and 25",1],
      ["core-mathematics-stationary-points-and-integration-4","3 s and 45 m",2],
      ["core-mathematics-stationary-points-and-integration-4","6 s, 0 m",0],
      ["essential-mathematics-sets-4","20 and 6",2],
      ["essential-mathematics-proportion-rates-of-work-and-mixtures-4","1,950/= and 130/=",2],
      ["essential-mathematics-proportion-rates-of-work-and-mixtures-4","1,950 and 135",1],
      ["essential-mathematics-linear-inequalities-4","12 pens, KSh 20 left",2],
      ["essential-mathematics-latitude-longitude-and-time-4","10:00 a.m., 1,800 nm",2],
      ["essential-mathematics-latitude-longitude-and-time-4","10 am and 1800",2],
      ["essential-mathematics-latitude-longitude-and-time-4","2 pm",0],
      ["essential-mathematics-interest-depreciation-and-hire-purchase-2","12,100",1],
      ["essential-mathematics-interest-depreciation-and-hire-purchase-4","23,200 and 4,700",2],
      ["essential-mathematics-interest-depreciation-and-hire-purchase-4","19,200 and 700",0],
      ["essential-mathematics-quartiles-standard-deviation-and-probability-4","IQR 24, QD 12",2],
      ["biology-genetics-2","Thymine",1],
      ["biology-genetics-4","SS 25% and AS 50%",2],
      ["biology-genetics-4","3/4 and 1/8",0],
      ["biology-evolution-4","Some germs were resistant and reproduced",2],
      ["biology-evolution-4","The medicine expired",0],
      ["biology-response-in-plants-2","auxin",1],
      ["biology-response-in-plants-4","The dark side, where cells elongate",2],
      ["biology-response-in-plants-4","The bright side, it kills them",0],
      ["biology-support-in-plants-4","Water was lost by transpiration, later cells became turgid",2],
      ["biology-support-in-plants-4","It was tired",0],
      ["biology-response-and-coordination-in-animals-2","synaptic gap",1],
      ["biology-response-and-coordination-in-animals-4","fast heartbeat and fast breathing",2],
      ["biology-support-and-movement-in-animals-2","ligament",0],
      ["biology-support-and-movement-in-animals-4","fins and slimy scales",2],
      ["chemistry-carbon-metals-and-industrial-chemicals-4","Graphite has delocalised electrons while diamond has all of its electrons in bonds",2],
      ["chemistry-energy-changes-3","4,200 J",1],
      ["chemistry-energy-changes-4","Endothermic, it absorbs heat",2],
      ["chemistry-energy-changes-4","Exothermic",0],
      ["chemistry-electrochemistry-2","+7",1],
      ["chemistry-electrochemistry-4","Zinc, 1.1 V",2],
      ["chemistry-electrochemistry-4","Copper, 0.42 V",0],
      ["chemistry-nuclear-chemistry-2","10 g",1],
      ["chemistry-nuclear-chemistry-4","They break up. They join together",2],
      ["chemistry-alkanols-and-alkanoic-acids-2","CO2",1],
      ["chemistry-alkanols-and-alkanoic-acids-4","Liver disease and road accidents",2],
      ["chemistry-detergents-and-polymers-2","ethane",0],
      ["chemistry-detergents-and-polymers-4","The hydrophilic one and the hydrophobic one which holds grease",2],
      ["physics-newton-s-laws-and-momentum-4","a = 3 m/s², F = 3,000 N",2],
      ["physics-newton-s-laws-and-momentum-4","300 and 10,000",0],
      ["physics-circular-motion-and-satellites-2","0.5 s",1],
      ["physics-circular-motion-and-satellites-4","9 m/s² and 18 N",2],
      ["physics-floating-and-sinking-4","3 kg, 30 N",2],
      ["physics-heat-capacity-and-latent-heat-2","42,000 J",1],
      ["physics-heat-capacity-and-latent-heat-4","Water evaporates and takes heat from the skin",2],
      ["physics-thin-lenses-2","15 cm",1],
      ["physics-thin-lenses-4","m = 3, f = 15 cm",2],
      ["physics-thin-lenses-4","40 and 80",0],
      ["physics-electromagnetic-induction-and-mains-electricity-2","6 kWh",1],
      ["physics-electromagnetic-induction-and-mains-electricity-4","The current is low so there are fewer power losses",2],
      ["history-and-citizenship-the-national-government-and-the-constitution-4","Power is shared by three arms so that nobody becomes a dictator",2],
      ["history-and-citizenship-the-national-government-and-the-constitution-4","It is a kind of election",0],
      ["history-and-citizenship-kenya-s-economy-since-independence-4","Unemployment and debt",2],
      ["history-and-citizenship-external-security-in-kenya-4","Alshabaab, because they were kidnapping tourists",2],
      ["history-and-citizenship-the-russian-revolution-2","II",1],
      ["history-and-citizenship-the-russian-revolution-4","Hunger and the cruel Tsar",2],
      ["history-and-citizenship-the-african-union-united-nations-and-brics-plus-2","Health",1],
      ["history-and-citizenship-the-african-union-united-nations-and-brics-plus-4","Bigger markets and new technology",2],
      ["history-and-citizenship-the-computer-age-and-kenyan-innovations-4","We communicate faster but there are hackers",2],
      ["geography-map-sections-surveying-and-gis-2","20",1],
      ["geography-map-sections-surveying-and-gis-4","The borders of the plot. A chain",2],
      ["geography-map-sections-surveying-and-gis-4","The rainfall. A thermometer",0],
      ["geography-wind-and-water-in-dry-areas-4","Planting trees and building fences",2],
      ["geography-lakes-oceans-and-coasts-4","Fish and tourism",2],
      ["geography-underground-water-and-karst-scenery-2","stalagmite",0],
      ["geography-underground-water-and-karst-scenery-4","The rain becomes acidic and it dissolves the rock",2],
      ["geography-glaciation-4","Global warming. Farmers get less water",2],
      ["geography-fishing-trade-and-towns-2","deficit",1],
      ["geography-fishing-trade-and-towns-4","Slums and crime",2],
      ["business-studies-marketing-and-business-plans-4","The price people can pay and her competitors",2],
      ["business-studies-income-statement-2","30,000",1],
      ["business-studies-income-statement-4","KSh 120,000 and KSh 80,000",2],
      ["business-studies-income-statement-4","150,000 and 50,000",0],
      ["business-studies-statement-of-financial-position-2","KSh 320,000",1],
      ["business-studies-statement-of-financial-position-4","A debt that the business has, like money for suppliers",2],
      ["business-studies-insurance-4","Report to the police and call an assessor",2],
      ["business-studies-foreign-exchange-and-money-markets-2","26,000",1],
      ["business-studies-foreign-exchange-and-money-markets-4","You can lose money and there are scammers",2],
      ["business-studies-inflation-and-national-income-2","10%",1],
      ["business-studies-inflation-and-national-income-4","200 dollars, but a few rich people have most of it",2],
      ["christian-religious-education-king-david-and-king-solomon-2","wisdom",1],
      ["christian-religious-education-king-david-and-king-solomon-4","He worshipped idols and had many wives",2],
      ["christian-religious-education-the-divided-kingdom-and-prophet-hosea-4","He was harsh. Leaders must be humble",2],
      ["christian-religious-education-nehemiah-4","He was a man of prayer and courage",2],
      ["christian-religious-education-jesus-in-jerusalem-his-death-and-resurrection-4","It was a den of robbers. We should respect the church",2],
      ["christian-religious-education-letters-of-james-and-1-peter-4","Praying and visiting them",2],
      ["christian-religious-education-church-and-state-law-and-justice-4","Schools and clinics",2],
      ["islamic-religious-education-tafsir-and-surah-yusuf-2","Mufassir",1],
      ["islamic-religious-education-tafsir-and-surah-yusuf-4","Patience and forgiveness",2],
      ["islamic-religious-education-fabricated-and-selected-hadith-4","Giving food and not making noise",2],
      ["islamic-religious-education-inheritance-and-bequests-2","half",0],
      ["islamic-religious-education-inheritance-and-bequests-4","Funeral costs and debts",2],
      ["islamic-religious-education-rah-n-takaful-and-settling-disagreements-2","rahn",1],
      ["islamic-religious-education-rah-n-takaful-and-settling-disagreements-4","Listen and go to the Kadhi",2],
      ["islamic-religious-education-islamic-values-prohibitions-and-care-for-the-elderly-4","Obey them and make dua for them",2],
      ["islamic-religious-education-al-khwarizmi-and-ibn-khaldun-4","Studying and hard work",2],
    ];
    const wrong = answers.flatMap(([k, text, marks]) => {
      const x = twelve.find((q) => q.key === `g12-${k}`);
      if (!x) return [`no question ${k}`];
      const got = markAnswer(x.kind, key({ accepted: x.accepted, points: x.points, model_answer: x.model_answer }), { text }, x.marks, x.prompt).marks;
      return got === marks ? [] : [`${k}: ${text} = ${got}, not ${marks}`];
    });
    assert.deepEqual(wrong, []);
  });
  test("the faults that the quality review found stay corrected", () => {
    // [question, answer, marks, whether a teacher should look (left out when it doesn't matter)]
    const answers: [string, string, number, boolean?][] = [
      ["g11-core-mathematics-sequences-and-series-4", "3,100 and 1,600", 0, true], ["g11-core-mathematics-sequences-and-series-4", "The total is 1,600 and the 5th week is 3,100", 0, true],
      ["g11-core-mathematics-sequences-and-series-4", "The total is 3,100 and the 5th week is 1,600", 2, false], ["g11-core-mathematics-sequences-and-series-4", "5th week 1600 total 3100", 2, false],
      ["g11-core-mathematics-angles-in-a-circle-4", "55 and 90", 0, true], ["g11-core-mathematics-angles-in-a-circle-4", "PQR = 55, PRQ = 90", 2, false], ["g11-core-mathematics-angles-in-a-circle-4", "PQR = 90, PRQ = 55", 0, true],
      ["g11-core-mathematics-permutations-combinations-and-probability-4", "5/14 and 3/28", 0, true], ["g11-core-mathematics-permutations-combinations-and-probability-4", "blue 5/14, red 3/28", 2, false],
      ["g11-core-mathematics-functions-and-differentiation-4", "3t squared + 2, 14", 2, false], ["g11-core-mathematics-functions-and-differentiation-4", "14 and 3t² + 2", 0, true],
      ["g11-essential-mathematics-variation-4", "12,000 and 30", 0, true], ["g11-essential-mathematics-variation-4", "The cost is 12,000 and the constant is 30", 2, false],
      ["g11-essential-mathematics-arithmetic-sequences-and-series-4", "1,400 and 230", 0, true], ["g11-essential-mathematics-arithmetic-sequences-and-series-4", "T10 = 50 + 180 = 230. S10 = 1400", 2, false],
      ["g11-essential-mathematics-customs-duty-and-vat-4", "Import duty is 125,000 and excise duty is 250,000", 0, true], ["g11-essential-mathematics-customs-duty-and-vat-4", "Excise duty = 10% x (1,000,000 + import duty 250,000) = 125,000. Import duty = 250,000", 2, false],
      ["g11-essential-mathematics-grouped-data-and-probability-4", "Red or green is 6/10 and not red is 7/10", 0, true], ["g11-essential-mathematics-grouped-data-and-probability-4", "Not red is 6/10. Red or green is 7/10", 2, false],
      ["g11-chemistry-the-mole-4", "0.2 and 0.1", 0, true], ["g11-chemistry-the-mole-4", "The concentration is 0.2 moles per litre and the number of moles is 0.1", 2, false],
      ["g11-physics-linear-and-projectile-motion-4", "16 m and 20 m", 0, true], ["g11-physics-linear-and-projectile-motion-4", "It lands 16 m away. The height is 20 m", 2, false], ["g11-physics-linear-and-projectile-motion-4", "The height is 16 m and it lands 20 m away", 0, true],
      ["g12-core-mathematics-sets-4", "15 and 17", 0, true], ["g12-core-mathematics-sets-4", "Biology only: 32 − 17 = 15. Both: 17", 2, false],
      ["g12-core-mathematics-binomial-expansion-4", "1.104 and 1 + 5x + 10x²", 0, true],
      ["g12-core-mathematics-rates-of-work-and-mixtures-4", "9 and 360", 0, true], ["g12-core-mathematics-rates-of-work-and-mixtures-4", "9 days, 360 worker-hours", 2, false],
      ["g12-core-mathematics-vectors-in-three-dimensions-4", "14 and (4, 6, 12)", 0, true], ["g12-core-mathematics-vectors-in-three-dimensions-4", "The magnitude of the vector is 14 and AB = 4i + 6j + 12k", 2, false],
      ["g12-core-mathematics-standard-deviation-and-quartiles-4", "The mean is 5 and the standard deviation is 10", 0, true], ["g12-core-mathematics-standard-deviation-and-quartiles-4", "The standard deviation is 5 and the mean is 10", 2, false],
      ["g12-core-mathematics-stationary-points-and-integration-4", "45 s and 3 m", 0, true], ["g12-core-mathematics-stationary-points-and-integration-4", "The greatest height is 45 m at t = 3", 2, false],
      ["g12-essential-mathematics-sets-4", "6 and 20", 0, true], ["g12-essential-mathematics-sets-4", "6 drink neither and 20 drink tea only", 2, false],
      ["g12-essential-mathematics-proportion-rates-of-work-and-mixtures-4", "130 and 1,950", 0, true], ["g12-essential-mathematics-proportion-rates-of-work-and-mixtures-4", "1 kg costs 130 and the total is 1,950", 2, false],
      ["g12-essential-mathematics-linear-inequalities-4", "20 pens and KSh 12 left", 0, true], ["g12-essential-mathematics-linear-inequalities-4", "KSh 20 is left after buying 12 pens", 2, false],
      ["g12-essential-mathematics-latitude-longitude-and-time-4", "1,800 and 10 am", 0, true], ["g12-essential-mathematics-latitude-longitude-and-time-4", "The distance is 1,800 nautical miles and the time is 10 a.m.", 2, false],
      ["g12-essential-mathematics-interest-depreciation-and-hire-purchase-4", "4,700 and 23,200", 0, true], ["g12-essential-mathematics-interest-depreciation-and-hire-purchase-4", "It is 4,700 more. The total is 23,200", 2, false],
      ["g12-essential-mathematics-quartiles-standard-deviation-and-probability-4", "12 and 24", 0, true], ["g12-essential-mathematics-quartiles-standard-deviation-and-probability-4", "Interquartile range 12, quartile deviation 24", 0, true],
      ["g12-biology-genetics-4", "AS is 1/4 and SS is 1/2", 0, true], ["g12-biology-genetics-4", "AS is 1/2 and SS is 1/4", 2, false], ["g12-biology-genetics-4", "1/4 as one box in four is SS, and 1/2 for AS", 2, false],
      ["g12-physics-newton-s-laws-and-momentum-4", "3,000 and 3", 0, true], ["g12-physics-newton-s-laws-and-momentum-4", "30/10 = 3, then force = 1,000 × 3 = 3,000 N", 2, false],
      ["g12-physics-circular-motion-and-satellites-4", "18 and 9", 0, true], ["g12-physics-floating-and-sinking-4", "30 and 3", 0, true], ["g12-physics-floating-and-sinking-4", "Upthrust = 3 × 10 = 30 N, mass = 3 kg", 2, false],
      ["g12-physics-thin-lenses-4", "15 and 3", 0, true], ["g12-business-studies-income-statement-4", "Cost of sales 80,000 and gross profit 120,000", 0, true],
      ["g12-business-studies-income-statement-4", "Gross profit = 200,000 − 120,000 = 80,000 and cost of sales = 120,000", 2, false],
      ["g12-business-studies-inflation-and-national-income-4", "200 dollars. Everyone is rich", 1], ["g12-business-studies-inflation-and-national-income-4", "Some are poor. It is 200 dollars", 2, false],
      ["g11-english-nouns-adjectives-and-prepositions-4", "In spite of the fact that it rained, the game went on.", 2, false], ["g11-english-adverbs-and-phrases-4", "The main noun is under the mango tree and the phrase is chairs", 0, true],
      ["g11-english-close-reading-and-clear-sentences-4", "Wanjiru does not like it because of the puddle", 2], ["g12-english-adjectives-and-determiners-4", "A boring speaker bores people but a bored speaker is tired of listening", 2],
      ["g12-english-noun-clauses-and-adverbial-clauses-4", "The box was so heavy that no person could lift it.", 2, false], ["g12-english-noun-clauses-and-adverbial-clauses-4", "The box was so heavy that it could not be lifted.", 2, false],
      ["g12-english-phrasal-verbs-and-verb-usage-4", "Put off means cancelled, called off means postponed", 0, true], ["g12-english-punctuation-linking-words-and-clear-writing-4", "Either Akinyi or Nekesa may have won", 2, false],
      ["g11-kiswahili-aina-za-maneno-4", "Kitenzi kisaidizi ni maktabani na kielezi ni walikuwa", 0, true], ["g11-kiswahili-sehemu-za-sentensi-na-uakifishaji-4", "Kiima ni wameshinda kombe. Kiarifu ni wachezaji wetu", 0, true],
      ["g11-kiswahili-uundaji-wa-maneno-na-visawe-4", "soma - mpishi, pika - msomaji", 0, true], ["g11-kiswahili-uundaji-wa-maneno-na-visawe-4", "Kutokana na pika: mpishi. Kutokana na soma: somo", 2, false],
      ["g12-kiswahili-viwakilishi-viunganishi-vihusishi-na-vihisishi-4", "Kihisishi ni yeye. Kiwakilishi ni lo", 0, true], ["g12-kiswahili-hali-ya-masharti-na-ukanushaji-4", "Mvua haikustawi. Mimea haikunyesha", 0, true],
      ["g11-biology-classification-of-living-things-4", "The first name starts with a small letter and the second with a capital letter. Do not underline it", 0], ["g11-biology-classification-of-living-things-4", "First name capital, second name small. Underline both", 2, false],
      ["g11-biology-ecology-4", "Broad leaves and a thin stem", 0], ["g11-biology-growth-and-development-4", "A seed is not able to grow although there is water. Soak it", 2, false],
      ["g12-biology-evolution-4", "Some had a change, so they did not die. They multiplied", 2, false],
      ["g12-biology-support-in-plants-4", "It droops because the cells become turgid. After watering they are flaccid", 0, true], ["g12-biology-response-and-coordination-in-animals-4", "Her heart beats slower and her pupils become smaller", 0],
      ["g12-biology-response-and-coordination-in-animals-4", "Her heart beats faster and her pupils become wider", 2, false], ["g12-biology-response-and-coordination-in-animals-4", "The heart rate increases and she breathes quickly", 2, false],
      ["g11-chemistry-oxygen-nitrogen-and-hydrogen-4", "Oxygen boils off first because nitrogen has a lower boiling point", 0], ["g11-chemistry-oxygen-nitrogen-and-hydrogen-4", "Oxygen boils at a higher temperature, so nitrogen boils off first. It has a lower boiling point", 2, false],
      ["g11-chemistry-hydrocarbons-4", "Ethane has a double bond and ethene has a single bond", 0, true], ["g12-chemistry-electrochemistry-4", "Copper loses electrons to zinc", 0], ["g12-chemistry-electrochemistry-4", "Zn, 1.1 V", 2, false],
      ["g12-chemistry-nuclear-chemistry-4", "In fission nuclei join, and in fusion a nucleus splits", 0, true], ["g12-chemistry-nuclear-chemistry-4", "Fusion is when nuclei join and fission is when a nucleus splits", 2, false],
      ["g11-physics-heat-transmission-4", "The vacuum reflects heat and the shiny walls stop conduction", 0, true], ["g11-physics-refraction-of-light-4", "Light goes from a less dense to a denser material and the angle is smaller than the critical angle", 0],
      ["g11-physics-magnetic-effect-of-electric-current-4", "Steel loses its magnetism and soft iron keeps it", 0, true], ["g11-physics-magnetic-effect-of-electric-current-4", "Steel keeps its magnetism but soft iron loses it", 2, false],
      ["g11-physics-electromagnetic-waves-and-x-rays-4", "Do not stay in the room and wear an apron", 2], ["g12-physics-heat-capacity-and-latent-heat-4", "Water on the skin evaporates using body heat", 2, false],
      ["g12-physics-electromagnetic-induction-and-mains-electricity-4", "A high voltage gives more current and less heat", 1],
      ["g11-history-and-citizenship-kenyan-responses-to-colonialism-4", "Poor weapons, and they fought alone without uniting", 2], ["g11-history-and-citizenship-kenyan-responses-to-colonialism-4", "They had better weapons than the British", 0],
      ["g11-history-and-citizenship-human-rights-and-peace-building-2", "arbiter", 0], ["g12-history-and-citizenship-the-national-government-and-the-constitution-4", "Each arm does its own work, so no one has too much power", 2],
      ["g11-geography-weathering-mass-wasting-and-soils-4", "Cut the trees and build more houses on the slope", 0], ["g11-geography-weathering-mass-wasting-and-soils-4", "Do not cut trees and do not build on slopes", 2],
      ["g11-geography-the-water-cycle-and-rivers-4", "Soft rock lies over hard rock. The river erodes the hard rock faster", 0], ["g11-geography-transport-and-communication-4", "Calling relatives and sending money", 2, false], ["g11-geography-transport-and-communication-4", "Calling for help", 1],
      ["g12-geography-wind-and-water-in-dry-areas-4", "Cut down the trees and keep more goats", 0], ["g12-geography-wind-and-water-in-dry-areas-4", "Plant trees and reduce the number of animals", 2, false], ["g12-geography-glaciation-4", "Volcanic heat", 0],
      ["g11-business-studies-the-ledger-and-trial-balance-4", "Yes, it proves there are no mistakes", 0], ["g12-business-studies-statement-of-financial-position-4", "Money that customers owe the business", 0],
      ["g12-business-studies-foreign-exchange-and-money-markets-4", "You can be conned and you can lose money", 2], ["g11-christian-religious-education-parables-of-jesus-4", "God hates sinners", 0],
      ["g11-christian-religious-education-christian-views-on-work-money-and-leisure-4", "Make them work without rest and pay them little", 0], ["g12-islamic-religious-education-fabricated-and-selected-hadith-4", "Do not greet them, and make noise", 0],
    ];
    const both = [...eleven, ...twelve];
    const wrong = answers.flatMap(([k, text, marks, look]) => {
      const x = both.find((q) => q.key === k);
      if (!x) return [`no question ${k}`];
      const got = markAnswer(x.kind, key({ accepted: x.accepted, points: x.points, model_answer: x.model_answer }), { text }, x.marks, x.prompt);
      return got.marks === marks && (look === undefined || got.review === look) ? [] : [`${k}: ${text} = ${got.marks}${got.review ? " (teacher)" : ""}, not ${marks}`];
    });
    assert.deepEqual(wrong, []);
  });
  test("subjects are grouped by pathway, and each Mathematics says who it is for", () => {
    const s = (name: string, pathway: string | null) => ({ name, pathway });
    assert.deepEqual(byPathway([s("Biology", "stem"), s("English", "core"), s("Chess", null)]).map((g) => [g.name, g.subjects.length]), [["Core subjects", 1], ["STEM", 1], ["Other subjects", 1]]);
    assert.match(mathsFor("Core Mathematics")!, /STEM/);
    assert.equal(mathsFor("Mathematics"), null);
  });
});

describe("PP1 and PP2", () => {
  const little = starterQuestions().filter((q) => isLittleGrade(q.grade));
  const right = (q: (typeof little)[number]) => q.options!.find((o) => o.correct)!.text;
  test("every answer is a picture, and every question is short enough to listen to", () => {
    assert.equal(little.length, 144);
    for (const q of little) {
      assert.equal(q.kind, "multiple_choice", q.key);
      for (const o of q.options!) assert.ok(pictureOf(o.text), `${q.key}: ${o.text}`);
      for (const s of q.prompt.split(/(?<=[.?!:])\s+/)) assert.ok(s.split(/\s+/).length <= 13, `${q.key}: ${s}`);
      assert.equal(spokenQuestion({ kind: q.kind, subject: q.subject, prompt: q.prompt, options: [] }, true).length, 1);
    }
  });
  test("counting pictures, and sorting out the row, have the right answer", () => {
    for (const q of little) {
      const f = q.figure;
      if (f?.type === "objects") assert.equal(right(q), String(f.groups.reduce((a, b) => a + b, 0) - (f.crossed ?? 0)), q.key);
      if (f?.type === "row" && f.items.includes("+") && f.items[0].length === 1) assert.equal(right(q), f.items[0] + f.items[2], q.key);
      if (f?.type === "row" && /different/.test(q.prompt)) assert.equal(f.items.filter((x) => x === right(q)).length, 1, q.key);
      if (/same one\.$/.test(q.prompt)) assert.deepEqual(f, { type: "row", items: [right(q)] }, q.key);
      if (/start with\?$/.test(q.prompt)) assert.ok(f?.type === "row" && f.items[0].startsWith(right(q)), q.key);
    }
  });
  test("a tap says a picture's name, but never counts or spells for the child", () => {
    const say = (s: string) => sayPicture(pictureOf(s)!);
    assert.deepEqual(["cow", "good night", "7", "4 eggs", "1 egg", "3 mangoes", "b", "ba", "**cat**", "red"].map(say), ["cow", "good night", "7", "eggs", "eggs", "mangoes", null, null, null, "red"]);
    assert.equal(describePicture(pictureOf("2 eggs")!), "egg, egg");
    assert.equal(describePicture(pictureOf("G")!), "big letter G");
    assert.equal(describePicture(pictureOf("ب")!), "the Arabic letter ba");
    assert.equal(sayPicture(pictureOf("ب")!), null);
    for (const s of ["crocodile", "11 eggs", "0 eggs", "2 egg", "It is cold", "", "constructor"]) assert.equal(pictureOf(s), null, s);
    assert.ok(isFigure({ type: "row", items: ["cow", "?"] }));
    for (const items of [[], ["nothing"], Array(8).fill("cow"), "cow"]) assert.equal(isFigure({ type: "row", items }), false);
  });
  test("CRE and IRE are kept apart", () => {
    const religious = little.filter((q) => isReligious(q.subject));
    for (const f of FAITHS) assert.equal(religious.filter((q) => faithOf(q.strand) === f.id).length, 24, f.id);
    const cre = topicsFor(little, "cre"), ire = topicsFor(little, "ire");
    assert.deepEqual([cre.length, ire.length, topicsFor(little, null).length], [120, 120, 96]);
    assert.ok(cre.every((q) => faithOf(q.strand) !== "ire") && ire.every((q) => faithOf(q.strand) !== "cre"));
    // Nor does one ever appear inside the other's questions, even as a wrong answer.
    const words = (q: (typeof little)[number]) => JSON.stringify([q.prompt, q.explanation, q.options, q.outcomes, q.topic]);
    for (const q of religious) assert.doesNotMatch(words(q), faithOf(q.strand) === "cre" ? /allah|muslim|mosque|qur|kaaba|prayer mat|\beid\b|muhammad/i : /\bgod\b|christ|jesus|church|bible|manger|noah/i, q.key);
    assert.deepEqual([faithOf("Creation"), faithOf("IREland"), topicsFor([{ subject: "Religious Education Activities", strand: "Creation" }], "cre").length], [null, null, 0]);
  });
  test("finishing always earns a star", () => {
    assert.deepEqual([littleResult(0, 5, null).stars, littleResult(5, 5, "Mathematical Activities").stars], [1, 6]);
    assert.ok(isLittleGrade("PP2") && !isLittleGrade("G1") && !isLittleGrade(null));
  });
});

describe("first marks", () => {
  const item = (kind: string, text: string | null, more = {}) => ({ question: { kind }, response: text === null ? null : { text }, ...more }) as unknown as Parameters<typeof hasFirstMarks>[0];
  test("every written answer has first marks until a teacher marks it, and nothing else does", () => {
    assert.equal(hasFirstMarks(item("short_answer", "It loses water")), true);
    assert.equal(hasFirstMarks(item("long_answer", "It loses water")), true);
    assert.equal(hasFirstMarks(item("short_answer", "It loses water", { marked_by_teacher: true })), false);
    assert.equal(hasFirstMarks(item("short_answer", "  ")), false);
    assert.equal(hasFirstMarks(item("short_answer", null)), false);
    assert.equal(hasFirstMarks(item("fill_blank", "turgid")), false);
    assert.equal(hasFirstMarks({ ...item("multiple_choice", null), response: { option: "a" } }), false);
  });
});
