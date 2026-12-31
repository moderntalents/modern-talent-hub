import type { ObjectName, Shape } from "@/lib/revision/shapes";
import { describePicture, pictureOf, type Colour, type PictureName, type Token } from "@/lib/revision/pictures";

// Pictures for young children. They always sit on white paper with dark lines, in light and dark mode alike, so a
// cow looks the same on every phone.

/** One thing to count, in a 30 by 30 square. */
export function Thing({ item }: { item: ObjectName }) {
  const edge = { stroke: "var(--ink)", strokeWidth: 1.5 } as const;
  switch (item) {
    case "mango": return <><path d="M15 6 q-1 -4 3 -5" fill="none" {...edge} /><path d="M15 6 C25 4 28 14 24 21 C20 28 9 28 5 21 C2 14 6 6 15 6 Z" fill="var(--orange)" {...edge} /><path d="M16 5 q7 -5 10 0 q-5 4 -10 0 Z" fill="var(--success)" /></>;
    case "ball": return <><circle cx="15" cy="15" r="12" fill="var(--cyan)" {...edge} /><path d="M3 15 H27 M15 3 q-9 12 0 24 M15 3 q9 12 0 24" fill="none" {...edge} /></>;
    case "egg": return <path d="M15 3 C22 3 26 13 26 18 C26 24 21 28 15 28 C9 28 4 24 4 18 C4 13 8 3 15 3 Z" fill="var(--warning-tint)" {...edge} />;
    case "star": return <path d="M15 2 L18.8 11 L28 11.6 L21 17.8 L23.2 27 L15 22 L6.8 27 L9 17.8 L2 11.6 L11.2 11 Z" fill="var(--selected)" {...edge} />;
    case "stick": return <rect x="12" y="2" width="6" height="26" rx="3" fill="var(--orange-deep)" {...edge} />;
  }
}

/** One flat shape, in a 60 by 60 square. */
export function FlatShape({ shape }: { shape: Shape }) {
  const look = { fill: "var(--info-tint)", stroke: "var(--ink)", strokeWidth: 2.5 } as const;
  switch (shape) {
    case "circle": return <circle cx="30" cy="30" r="24" {...look} />;
    case "square": return <rect x="8" y="8" width="44" height="44" {...look} />;
    case "rectangle": return <rect x="3" y="15" width="54" height="30" {...look} />;
    case "triangle": return <path d="M30 6 L55 52 H5 Z" {...look} />;
    case "oval": return <ellipse cx="30" cy="30" rx="27" ry="16" {...look} />;
  }
}

const RED = "#ed1c24", ORANGE = "#f5901a", YELLOW = "#ffd23f", GREEN = "#2fae66", BLUE = "#00a8f0", BROWN = "#a8683c", DARK = "#6f4323", PINK = "#f49aa8", GREY = "#c9d3db", WHITE = "#ffffff", INK = "#0f1a24";
const COLOUR: Record<Colour, string> = { red: RED, blue: "#1565d8", green: GREEN, yellow: YELLOW, orange: ORANGE, black: "#15181b" };
// Children playing: brown arms and legs, a coloured shirt and a plain round head.
const limbs = (d: string) => <><path d={d} stroke={INK} strokeWidth="8" /><path d={d} stroke={BROWN} strokeWidth="5" /></>;
const head = (x: number, y: number) => <><circle cx={x} cy={y} r="8" fill={BROWN} /><path d={`M${x - 7.6} ${y - 2} A8 8 0 0 1 ${x + 7.6} ${y - 2} Z`} fill={INK} stroke="none" /></>;
const eyes = (x1: number, x2: number, y: number) => <><circle cx={x1} cy={y} r="2.4" fill={INK} stroke="none" /><circle cx={x2} cy={y} r="2.4" fill={INK} stroke="none" /></>;
const rays = Array.from({ length: 8 }, (_, i) => <path key={i} d="M32 3 V10" transform={`rotate(${i * 45} 32 32)`} stroke={ORANGE} strokeWidth="4" />);
const palm = <path d="M20 58 V44 L10 33 Q8 28 13 28 L21 34 V14 Q21 10 24.5 10 T28 14 V28 V9 Q28 5 31.5 5 T35 9 V28 V11 Q35 7 38.5 7 T42 11 V30 V17 Q42 13 45.5 13 T49 17 V42 Q49 50 44 54 V58 Z" fill={BROWN} />;
const CLOUD = "M16 40 Q5 40 6 30 Q8 22 17 23 Q20 10 33 12 Q44 13 46 23 Q58 22 59 32 Q58 40 49 40 Z";

/** Each picture, in a 64 by 64 square. */
function art(name: PictureName): React.ReactNode {
  switch (name) {
    case "apple": return <><path d="M32 20 C24 12 8 16 9 34 C10 50 22 60 32 54 C42 60 54 50 55 34 C56 16 40 12 32 20 Z" fill={RED} /><path d="M32 20 Q31 12 35 6" /><path d="M35 13 Q43 4 51 9 Q45 18 35 13 Z" fill={GREEN} /></>;
    case "banana": return <><path d="M15 9 L21 8 Q23 34 53 42 Q58 44 55 48 Q38 56 23 43 Q12 32 15 9 Z" fill={YELLOW} /><path d="M19 22 Q25 41 49 46" strokeWidth="1.3" /><path d="M15 9 L14 4 L20 3 L21 8 Z" fill={DARK} /></>;
    case "bed": return <><path d="M6 14 V54 M58 34 V54" strokeWidth="5" stroke={DARK} /><rect x="8" y="38" width="48" height="9" fill={BROWN} /><rect x="10" y="27" width="15" height="11" rx="5" fill={WHITE} /><path d="M24 38 V31 Q24 27 30 27 H50 Q56 27 56 33 V38 Z" fill={BLUE} /></>;
    case "book": return <><path d="M32 18 Q20 9 5 14 V50 Q20 45 32 54 Q44 45 59 50 V14 Q44 9 32 18 Z" fill={WHITE} /><path d="M32 18 V54" /><path d="M11 22 q8 -1 15 3 M11 30 q8 -1 15 3 M11 38 q8 -1 15 3 M53 22 q-8 -1 -15 3 M53 30 q-8 -1 -15 3 M53 38 q-8 -1 -15 3" stroke={BLUE} /></>;
    case "bus": return <><rect x="4" y="14" width="56" height="34" rx="5" fill={YELLOW} /><path d="M9 20 h9 v10 h-9 Z M22 20 h9 v10 h-9 Z M35 20 h9 v10 h-9 Z" fill="#cfeefc" /><path d="M48 20 h8 v28 h-8 Z" fill="#cfeefc" /><path d="M4 37 H48" stroke={RED} strokeWidth="3" /><circle cx="17" cy="49" r="6" fill={INK} /><circle cx="41" cy="49" r="6" fill={INK} /><circle cx="17" cy="49" r="2" fill={WHITE} stroke="none" /><circle cx="41" cy="49" r="2" fill={WHITE} stroke="none" /></>;
    case "cat": return <><path d="M12 30 L11 7 L25 17 Q32 15 39 17 L53 7 L52 30 Q55 54 32 56 Q9 54 12 30 Z" fill={ORANGE} /><path d="M15 14 L16 22 L21 18 Z M49 14 L48 22 L43 18 Z" fill={PINK} stroke="none" />{eyes(23, 41, 32)}<path d="M29 39 H35 L32 42.5 Z" fill={PINK} /><path d="M32 42.5 Q31 48 26 47 M32 42.5 Q33 48 38 47" /><path d="M20 41 L4 38 M20 45 L5 48 M44 41 L60 38 M44 45 L59 48" strokeWidth="1.5" /></>;
    case "chair": return <><path d="M17 6 V58 M46 38 V58" stroke={DARK} strokeWidth="6" /><path d="M17 12 H22 M17 20 H22" /><rect x="14" y="6" width="7" height="30" rx="2" fill={BROWN} /><rect x="14" y="33" width="36" height="7" rx="2" fill={BROWN} /></>;
    case "cloud": return <path d={CLOUD} transform="translate(0 6)" fill="#dfe8ee" />;
    case "comb": return <><path d="M6 20 H58 V31 H6 Z" fill={RED} /><path d="M9 31 V48 M15 31 V48 M21 31 V48 M27 31 V48 M33 31 V48 M39 31 V48 M45 31 V48 M51 31 V48 M56 31 V48" strokeWidth="3" stroke={RED} /></>;
    case "cow": return <><path d="M20 15 Q9 13 11 3 Q17 9 25 11 M44 15 Q55 13 53 3 Q47 9 39 11" fill="#efe3c4" /><path d="M17 20 Q5 14 3 23 Q8 31 18 27 M47 20 Q59 14 61 23 Q56 31 46 27" fill={WHITE} /><path d="M18 14 Q32 6 46 14 Q50 30 44 44 H20 Q14 30 18 14 Z" fill={WHITE} /><path d="M18 14 Q24 10 30 10 Q32 24 21 30 Q16 24 18 14 Z" fill={INK} stroke="none" /><circle cx="24.5" cy="24" r="3" fill={WHITE} stroke="none" />{eyes(24.5, 40, 24)}<ellipse cx="32" cy="47" rx="17" ry="11" fill={PINK} /><circle cx="26" cy="45" r="2" fill={INK} /><circle cx="38" cy="45" r="2" fill={INK} /><path d="M26 52 Q32 55 38 52" /></>;
    case "cup": return <><path d="M44 23 H49 Q58 23 57 32 Q56 42 43 42" strokeWidth="5" stroke={BLUE} /><path d="M10 16 H46 L43 50 Q42 54 38 54 H18 Q14 54 13 50 Z" fill={BLUE} /><ellipse cx="28" cy="16" rx="18" ry="4" fill="#8a4f24" /></>;
    case "dog": return <><path d="M15 18 Q32 6 49 18 Q54 34 45 48 Q32 60 19 48 Q10 34 15 18 Z" fill="#d9a066" /><path d="M17 15 Q4 14 4 32 Q5 45 12 42 Q18 36 18 22 Z M47 15 Q60 14 60 32 Q59 45 52 42 Q46 36 46 22 Z" fill={DARK} />{eyes(25, 39, 28)}<path d="M27 48 Q28 59 32 59 Q37 59 37 48 Z" fill={RED} /><ellipse cx="32" cy="37" rx="5.5" ry="4" fill={INK} /><path d="M32 41 V46 M32 46 Q27 51 22 46 M32 46 Q37 51 42 46" /></>;
    case "ear": return <><path d="M22 54 Q29 62 37 54 Q40 48 45 42 Q55 30 49 16 Q43 4 30 5 Q15 7 14 24 Q14 30 17 32" fill={BROWN} /><path d="M21 26 Q20 13 31 12 Q42 12 42 23 Q42 32 35 37 Q31 41 33 47 M28 27 Q28 20 33 21 Q37 24 32 30 Q28 34 24 33" /></>;
    case "eye": return <><path d="M4 34 Q32 6 60 34 Q32 58 4 34 Z" fill={WHITE} /><circle cx="32" cy="33" r="12" fill={DARK} /><circle cx="32" cy="33" r="6" fill={INK} /><circle cx="35.5" cy="29" r="2.5" fill={WHITE} stroke="none" /><path d="M8 18 Q32 -2 56 18" strokeWidth="5" /></>;
    case "fire": return <><path d="M32 4 Q36 16 45 23 Q55 34 48 46 Q42 55 32 55 Q20 55 15 45 Q11 34 20 25 Q22 32 26 33 Q24 18 32 4 Z" fill={RED} /><path d="M33 24 Q43 34 41 43 Q38 52 31 52 Q23 51 23 42 Q24 36 28 34 Q32 38 33 24 Z" fill={YELLOW} stroke={ORANGE} /><path d="M8 60 L56 53 M8 53 L56 60" stroke={DARK} strokeWidth="5" /></>;
    case "fish": return <><path d="M45 32 L60 17 V47 Z" fill={ORANGE} /><path d="M4 32 Q22 8 47 32 Q22 56 4 32 Z" fill={BLUE} /><path d="M26 17 Q33 8 38 24 Z" fill={ORANGE} /><circle cx="15" cy="29" r="3" fill={WHITE} /><circle cx="15" cy="29" r="1.2" fill={INK} /><path d="M23 22 Q29 32 23 42 M31 27 q3 5 0 10 M37 28 q2 4 0 8" /></>;
    case "flower": return <><path d="M32 34 V60" stroke={GREEN} strokeWidth="4" /><path d="M32 52 Q42 40 51 46 Q45 56 32 52 Z" fill={GREEN} />{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="32" cy="11" rx="8" ry="9.5" fill={RED} transform={`rotate(${a} 32 24)`} />)}<circle cx="32" cy="24" r="7" fill={YELLOW} /></>;
    case "foot": return <><path d="M20 4 H38 V28 Q40 36 50 40 Q60 43 60 50 Q59 56 52 56 H20 Q13 55 15 46 Q20 34 20 4 Z" fill={BROWN} /><path d="M50 41 Q47 44 49 48 M44 38 Q41 41 42 45" /><path d="M54 45 Q60 45 59 50 Q55 51 54 45 Z" fill="#f3cbb0" /></>;
    case "goat": return <><path d="M25 16 Q21 3 10 5 Q17 9 19 20 M39 16 Q43 3 54 5 Q47 9 45 20" fill={GREY} /><path d="M20 24 Q6 22 4 33 Q13 38 21 30 M44 24 Q58 22 60 33 Q51 38 43 30" fill={BROWN} /><path d="M21 17 Q32 9 43 17 Q46 31 39 48 Q32 53 25 48 Q18 31 21 17 Z" fill="#e8d5b5" />{eyes(26, 38, 27)}<path d="M28 41 L32 44 L36 41 M32 44 V47" /><path d="M27 50 Q29 62 33 62 Q36 58 37 50 Q32 53 27 50 Z" fill={WHITE} /></>;
    case "good morning": return <>{rays}<circle cx="32" cy="32" r="16" fill={YELLOW} />{eyes(27, 37, 29)}<path d="M25 35 Q32 43 39 35" /><path d="M0 50 Q16 40 32 49 Q48 57 64 46 V64 H0 Z" fill={GREEN} /></>;
    case "good night": return <><rect x="0" y="0" width="64" height="64" rx="6" fill="#1d2f5e" stroke="none" /><path d="M36 8 Q17 12 17 32 Q18 52 39 55 Q22 38 36 8 Z" fill={YELLOW} stroke="none" /><path d="M46 14 l2 4 4 2 -4 2 -2 4 -2 -4 -4 -2 4 -2 Z M51 38 l1.5 3 3 1.5 -3 1.5 -1.5 3 -1.5 -3 -3 -1.5 3 -1.5 Z" fill={WHITE} stroke="none" /></>;
    case "goodbye": return <><g transform="rotate(12 32 40) translate(6 8) scale(.84)">{palm}</g><path d="M6 24 Q5 13 13 7 M13 25 Q13 18 18 14 M60 40 Q62 48 55 55" stroke={BLUE} strokeWidth="3" /></>;
    case "hand": return palm;
    case "hat": return <><ellipse cx="32" cy="46" rx="29" ry="8" fill={YELLOW} /><path d="M16 45 Q15 16 32 16 Q49 16 48 45 Q32 51 16 45 Z" fill={YELLOW} /><path d="M16 37 Q32 44 48 37 L48 45 Q32 51 16 45 Z" fill={RED} /></>;
    case "hen": return <><path d="M27 48 V59 M22 60 H31 M37 48 V59 M32 60 H41" stroke={ORANGE} strokeWidth="3" /><path d="M14 20 Q16 30 27 29 Q40 30 46 16 L58 12 Q61 48 34 50 Q14 50 11 30 Z" fill={BROWN} /><path d="M10 12 Q8 5 13 7 Q15 1 18 6 Q23 3 22 11 Z" fill={RED} /><circle cx="16" cy="19" r="9" fill={BROWN} /><path d="M8 17 L1 21 L8 23 Z" fill={ORANGE} /><path d="M10 25 Q8 32 12 32 Q15 30 13 26 Z" fill={RED} /><circle cx="14" cy="17" r="2" fill={INK} stroke="none" /><path d="M27 35 Q38 45 47 31" /></>;
    case "key": return <><circle cx="17" cy="32" r="12" fill={YELLOW} /><circle cx="17" cy="32" r="5" fill={WHITE} /><path d="M29 29 H60 V43 H54 V35 H49 V41 H43 V35 H29 Z" fill={YELLOW} /></>;
    case "knife": return <><path d="M24 34 L56 5 Q62 20 34 43 Z" fill={GREY} /><path d="M22 32 L36 44 L31 49 L17 37 Z" fill={INK} /><path d="M18 38 L30 48 L13 61 Q4 60 6 52 Z" fill={DARK} /></>;
    case "leaf": return <><path d="M10 54 Q4 14 56 8 Q58 56 18 48 Z" fill={GREEN} /><path d="M6 60 Q20 38 46 18 M24 39 V25 M34 29 V17 M26 37 H41 M36 27 H49" /></>;
    case "moon": return <path d="M40 5 Q14 8 13 33 Q15 58 43 59 Q22 40 40 5 Z" fill={YELLOW} />;
    case "mouth": return <><path d="M4 29 Q18 15 32 23 Q46 15 60 29 Q46 50 32 50 Q18 50 4 29 Z" fill="#d2525f" /><path d="M4 29 Q18 33 32 31 Q46 33 60 29" /></>;
    case "nose": return <path d="M26 5 Q27 26 17 38 Q9 47 17 53 Q23 56 26 52 Q32 60 38 52 Q41 56 47 53 Q55 47 47 38 Q37 26 38 5" fill={BROWN} />;
    case "pencil": return <><path d="M8 56 L13 41 L46 8 L56 18 L23 51 Z" fill={YELLOW} /><path d="M46 8 L50 4 Q53 2 56 5 L59 8 Q62 11 60 14 L56 18 Z" fill={PINK} /><path d="M8 56 L13 41 L23 51 Z" fill="#f1d3ac" /><path d="M8 56 L10 50 L14 54 Z" fill={INK} /></>;
    case "plate": return <><circle cx="32" cy="32" r="28" fill="#cfeefc" /><circle cx="32" cy="32" r="18" fill={WHITE} /></>;
    case "pot": return <><path d="M9 34 H3 V41 H11 M55 34 H61 V41 H53" strokeWidth="4" /><path d="M10 28 H54 V46 Q54 57 43 57 H21 Q10 57 10 46 Z" fill={GREY} /><path d="M8 28 Q32 8 56 28 Z" fill="#9fb0bd" /><circle cx="32" cy="14" r="4" fill={INK} /></>;
    case "rain": return <><path d={CLOUD} transform="translate(0 -5)" fill="#9fb0bd" /><path d="M16 42 L12 51 M27 42 L23 51 M38 42 L34 51 M49 42 L45 51 M22 53 L19 60 M33 53 L30 60 M44 53 L41 60" stroke={BLUE} strokeWidth="3.5" /></>;
    case "roots": return <><path d="M32 22 V6" stroke={GREEN} strokeWidth="3" /><path d="M32 14 Q24 4 18 9 Q22 17 32 14 Z M32 12 Q40 2 46 7 Q42 15 32 12 Z" fill={GREEN} /><path d="M2 22 H62" stroke={DARK} strokeWidth="3" /><path d="M32 22 V60 M32 28 Q20 32 12 48 M32 28 Q44 32 52 48 M32 38 Q26 44 22 59 M32 38 Q38 44 42 59 M20 36 Q12 38 7 38 M44 36 Q52 38 57 38" stroke={ORANGE} strokeWidth="4" /></>;
    case "shoe": return <><path d="M6 22 Q15 30 24 20 Q32 34 48 37 Q60 39 59 48 H6 Z" fill={BLUE} /><path d="M4 48 H60 V52 Q60 55 56 55 H8 Q4 55 4 52 Z" fill={WHITE} /><path d="M27 31 L33 25 M34 35 L39 29" strokeWidth="3" stroke={WHITE} /></>;
    case "soap": return <><rect x="6" y="30" width="44" height="24" rx="10" fill={PINK} /><rect x="14" y="36" width="28" height="12" rx="6" /><circle cx="47" cy="22" r="7" fill="#dff4fd" /><circle cx="33" cy="16" r="5" fill="#dff4fd" /><circle cx="55" cy="9" r="4" fill="#dff4fd" /><circle cx="20" cy="22" r="3.5" fill="#dff4fd" /></>;
    case "spoon": return <><rect x="29" y="26" width="6" height="35" rx="3" fill={GREY} /><ellipse cx="32" cy="16" rx="10.5" ry="13" fill={GREY} /><ellipse cx="32" cy="16" rx="6" ry="8" strokeWidth="1.3" /></>;
    case "stem": return <><circle cx="32" cy="9" r="6" fill={WHITE} strokeWidth="1.3" /><path d="M32 15 V60" stroke={INK} strokeWidth="10" /><path d="M32 16 V59" stroke={GREEN} strokeWidth="6" /><path d="M36 34 Q46 24 54 30 Q48 39 36 36 M28 46 Q18 36 10 42 Q16 51 28 48" fill={WHITE} strokeWidth="1.3" /></>;
    case "sun": return <>{rays}<circle cx="32" cy="32" r="16" fill={YELLOW} /></>;
    case "table": return <><path d="M13 28 V57 M51 28 V57" stroke={DARK} strokeWidth="6" /><rect x="3" y="20" width="58" height="9" rx="2" fill={BROWN} /></>;
    case "teeth": return <><path d="M4 22 Q32 14 60 22 Q58 52 32 54 Q6 52 4 22 Z" fill="#8e1f2b" /><path d="M8 23 Q32 16 56 23 L54 33 Q32 28 10 33 Z M13 42 Q32 37 51 42 Q44 51 32 51 Q20 51 13 42 Z" fill={WHITE} /><path d="M17 21 V31 M25 20 V30 M32 19 V29.5 M39 20 V30 M47 21 V31 M22 40 V48 M32 39 V51 M42 40 V48" strokeWidth="1.3" /></>;
    case "thank you": return <><rect x="9" y="28" width="46" height="30" fill={RED} /><rect x="5" y="19" width="54" height="11" fill={RED} /><path d="M27 19 H37 V58 H27 Z" fill={YELLOW} /><path d="M32 19 Q12 18 15 8 Q21 1 32 19 Q43 1 49 8 Q52 18 32 19 Z" fill={YELLOW} /></>;
    case "tongue": return <><path d="M4 20 Q18 9 32 14 Q46 9 60 20 Q50 38 32 38 Q14 38 4 20 Z" fill="#8e1f2b" /><path d="M10 20 Q32 14 54 20 L52 24 Q32 20 12 24 Z" fill={WHITE} strokeWidth="1.3" /><path d="M20 28 Q32 22 44 28 V46 Q43 60 32 60 Q21 60 20 46 Z" fill={PINK} /><path d="M32 30 V50" /></>;
    case "toothbrush": return <><path d="M3 34 H61 Q62 41 58 41 H6 Q2 41 3 34 Z" fill={BLUE} /><path d="M38 20 V34 M43 20 V34 M48 20 V34 M53 20 V34 M58 20 V34" strokeWidth="4" stroke={GREEN} /><path d="M35 20 Q38 11 46 15 Q53 9 60 17 L60 20 Z" fill="#e8f6fd" /></>;
    case "towel": return <><path d="M3 10 H61" strokeWidth="5" stroke={DARK} /><path d="M13 8 H51 V56 H13 Z" fill={GREEN} /><path d="M13 42 H51 M13 48 H51" stroke={WHITE} strokeWidth="3" /><path d="M15 56 V61 M21 56 V61 M27 56 V61 M33 56 V61 M39 56 V61 M45 56 V61 M50 56 V61" stroke={GREEN} /></>;
    case "umbrella": return <><path d="M32 30 V52 Q32 60 25 60 Q19 60 19 53" strokeWidth="4" /><path d="M4 34 Q6 8 32 8 Q58 8 60 34 Q53 27 46 34 Q39 27 32 34 Q25 27 18 34 Q11 27 4 34 Z" fill={RED} /><path d="M18 34 Q20 15 32 8 Q44 15 46 34 M32 8 V3" /></>;
    case "water": return <><path d="M6 18 H34 Q46 18 46 30 V34 H35 V31 Q35 29 32 29 H6 Z" fill={GREY} /><path d="M22 18 V10 M13 8 H31" strokeWidth="5" /><path d="M40.5 38 Q49 49 46 55 Q40.5 62 35 55 Q32 49 40.5 38 Z" fill={BLUE} /></>;
    case "wind": return <><path d="M4 24 H36 Q46 23 45 15 Q42 8 35 13 M4 34 H50 Q61 35 58 45 Q52 52 46 45 M4 44 H28 Q38 45 35 54 Q29 60 24 54" stroke={BLUE} strokeWidth="4" /></>;
    case "bell": return <><path d="M32 8 V3" strokeWidth="5" /><path d="M12 48 Q18 42 18 28 Q18 10 32 10 Q46 10 46 28 Q46 42 52 48 Z" fill={YELLOW} /><circle cx="32" cy="54" r="5" fill={DARK} /><path d="M6 18 Q3 28 7 36 M58 18 Q61 28 57 36" stroke={BLUE} strokeWidth="3" /></>;
    case "bend": return <>{limbs("M44 24 V58 M52 58 H42 M35 28 L22 50")}<path d="M44 26 L30 23" stroke={BLUE} strokeWidth="13" />{head(19, 28)}<path d="M4 61 H60" stroke={GREEN} strokeWidth="3" /></>;
    case "bible": return <><path d="M12 6 H50 V54 H16 Q10 54 10 49 V10 Q10 6 12 6 Z" fill={DARK} /><path d="M10 50 Q10 59 17 59 H50 V54 H16 Q11 54 10 50 Z" fill={WHITE} /><path d="M31 14 V42 M22 23 H40" stroke={YELLOW} strokeWidth="5" /></>;
    case "bin": return <><path d="M12 20 H52 L47 58 Q47 61 43 61 H21 Q17 61 17 58 Z" fill={GREEN} /><rect x="8" y="12" width="48" height="8" rx="3" fill={GREEN} /><path d="M26 12 V7 H38 V12 M24 28 L26 52 M32 28 V52 M40 28 L38 52" /></>;
    case "bird": return <><path d="M28 48 V58 M36 48 V58" stroke={ORANGE} strokeWidth="3" /><path d="M50 34 L63 24 L61 42 Z" fill={BLUE} /><path d="M10 24 Q12 10 24 12 Q34 14 36 24 Q48 24 54 36 Q46 52 28 50 Q10 46 10 24 Z" fill={BLUE} /><path d="M11 20 L2 24 L11 28 Z" fill={ORANGE} /><circle cx="20" cy="21" r="2.4" fill={INK} stroke="none" /><path d="M28 32 Q36 4 56 5 Q56 26 44 38 Q34 42 28 32 Z" fill="#7fd3f7" /></>;
    case "boat": return <><path d="M12 26 H52 V38 H12 Z" fill={YELLOW} /><path d="M8 27 L32 9 L56 27 Z" fill={RED} /><path d="M20 30 h6 v6 h-6 Z M38 30 h6 v6 h-6 Z" fill={DARK} /><path d="M2 36 H62 Q57 54 47 54 H17 Q7 54 2 36 Z" fill={BROWN} /><path d="M0 57 q5 -5 10 0 t10 0 t10 0 t10 0 t10 0 t10 0" stroke={BLUE} strokeWidth="4" /></>;
    case "church": return <><path d="M32 2 V14 M27 6 H37" strokeWidth="3" /><path d="M22 26 L32 14 L42 26 V58 H22 Z" fill="#efe3c4" /><path d="M4 40 L22 30 V58 H4 Z M60 40 L42 30 V58 H60 Z" fill="#efe3c4" /><path d="M2 41 L22 29 M62 41 L42 29 M20 28 L32 13 L44 28" stroke={RED} strokeWidth="4" /><path d="M27 58 V47 Q32 40 37 47 V58 Z" fill={DARK} /><circle cx="32" cy="32" r="4" fill={BLUE} /><path d="M10 44 h6 v7 h-6 Z M48 44 h6 v7 h-6 Z" fill={BLUE} /></>;
    case "clap": return <><g transform="translate(2 16) rotate(18 20 24) scale(.6)">{palm}</g><g transform="translate(62 16) scale(-1 1) rotate(18 20 24) scale(.6)">{palm}</g><path d="M32 4 V14 M18 6 L22 15 M46 6 L42 15" stroke={ORANGE} strokeWidth="4" /></>;
    case "crawl": return <>{limbs("M22 32 V52 M44 34 L43 53 H57")}<path d="M22 31 L43 34" stroke={RED} strokeWidth="13" />{head(11, 23)}<path d="M2 57 H62" stroke={GREEN} strokeWidth="3" /></>;
    case "dates": return <><path d="M32 3 V20 M32 10 L16 22 M32 10 L48 22" stroke={GREEN} strokeWidth="3" />{[[16, 32], [32, 30], [48, 32], [24, 49], [41, 49]].map(([x, y]) => <g key={x}><ellipse cx={x} cy={y} rx="7" ry="10.5" fill="#7a3b1c" /><path d={"M" + (x - 2.5) + " " + (y - 5) + " q-2 5 0 9"} stroke="#c98a5e" strokeWidth="1.5" /></g>)}</>;
    case "drum": return <><path d="M10 20 V46 Q12 57 32 57 Q52 57 54 46 V20 Z" fill={RED} /><path d="M10 24 L20 53 L32 29 L44 53 L54 24" stroke={WHITE} /><ellipse cx="32" cy="20" rx="22" ry="8" fill="#efe3c4" /><path d="M30 18 L8 4 M36 18 L58 4" stroke={DARK} strokeWidth="4" /></>;
    case "eating": return <><ellipse cx="32" cy="46" rx="29" ry="10" fill={WHITE} /><path d="M12 43 Q12 24 28 25 Q36 18 44 26 Q53 28 52 43 Q32 50 12 43 Z" fill="#f4dfa0" /><path d="M18 40 Q26 34 32 40 M36 34 q6 -3 10 3" stroke={GREEN} strokeWidth="4" /><path d="M20 16 q-4 -4 0 -8 M32 14 q-4 -4 0 -8 M44 16 q-4 -4 0 -8" stroke={GREY} strokeWidth="3" /></>;
    case "gift": return <><rect x="9" y="28" width="46" height="30" fill={BLUE} /><rect x="5" y="19" width="54" height="11" fill={BLUE} /><path d="M27 19 H37 V58 H27 Z" fill={YELLOW} /><path d="M32 19 Q12 18 15 8 Q21 1 32 19 Q43 1 49 8 Q52 18 32 19 Z" fill={YELLOW} /></>;
    case "jump": return <>{limbs("M28 36 L18 40 L22 49 M36 36 L46 40 L42 49 M27 24 L14 12 M37 24 L50 12")}<path d="M32 24 V34" stroke={YELLOW} strokeWidth="14" />{head(32, 11)}<path d="M18 61 H46" stroke={GREEN} strokeWidth="3" /><path d="M10 48 V56 M54 48 V56" stroke={BLUE} strokeWidth="3" /></>;
    case "kaaba": return <><path d="M8 18 L38 10 L56 20 V50 L30 60 L8 48 Z" fill="#20262c" /><path d="M8 18 L30 26 L56 20 M30 26 V60" stroke="#5d6a75" /><path d="M8 26 L30 34.5 L56 28 V33 L30 40 L8 31.5 Z" fill={YELLOW} stroke="none" /><path d="M39 44 L47 41.5 V53 L39 56 Z" fill={YELLOW} /></>;
    case "manger": return <><path d="M14 40 L6 60 M50 40 L58 60 M14 60 L22 42 M50 60 L42 42" stroke={DARK} strokeWidth="5" /><path d="M8 26 Q14 14 22 22 Q30 12 38 21 Q48 13 56 26 Z" fill={YELLOW} /><path d="M16 26 L12 15 M27 22 L25 10 M38 22 L42 10 M49 25 L54 14" stroke={ORANGE} /><path d="M4 26 H60 L52 45 H12 Z" fill={BROWN} /><path d="M8 34 H56" /></>;
    case "meeting a friend": return <><path d="M0 22 H16 V44 H0 Z" fill={BLUE} /><path d="M64 22 H48 V44 H64 Z" fill={RED} /><path d="M16 25 H28 Q42 25 46 34 Q47 41 40 42 H16 Z" fill={BROWN} /><path d="M48 25 H38 Q28 27 24 33 Q26 39 33 36 L40 33 L48 42 Z" fill="#8a5230" /><path d="M32 6 V16 M20 9 L23 17 M44 9 L41 17" stroke={ORANGE} strokeWidth="3.5" /></>;
    case "mosque": return <><path d="M14 58 V34 H50 V58 Z" fill="#efe3c4" /><path d="M17 34 Q17 25 25 21 Q31 18 32 13 Q33 18 39 21 Q47 25 47 34 Z" fill={GREEN} /><path d="M35 3 Q28 3 28 8 Q28 12.5 35 12 Q31.5 10 31.5 7.5 Q31.5 5 35 3 Z" fill={YELLOW} strokeWidth="1.2" /><path d="M4 58 V22 L8 14 L12 22 V58 Z M52 58 V22 L56 14 L60 22 V58 Z" fill={WHITE} /><path d="M4 29 H12 M52 29 H60" /><path d="M26 58 V48 Q26 43 32 39 Q38 43 38 48 V58 Z" fill={DARK} /></>;
    case "pray": return <><path d="M12 62 L24 40 L32 46 V62 Z M52 62 L40 40 L32 46 V62 Z" fill={BLUE} /><path d="M32 6 Q26 7 26 15 V30 L22 41 L30 52 L32 50 Z" fill={BROWN} /><path d="M32 6 Q38 7 38 15 V30 L42 41 L34 52 L32 50 Z" fill={BROWN} /><path d="M32 6 V50 M23 38 Q29 35 28 26 M41 38 Q35 35 36 26" /></>;
    case "prayer mat": return <><path d="M14 8 H50 V56 H14 Z" fill={RED} /><path d="M18 12 H46 V52 H18 Z" stroke={YELLOW} strokeWidth="2.5" /><path d="M23 52 V32 Q23 25 32 18 Q41 25 41 32 V52 Z" fill={GREEN} stroke={YELLOW} /><path d="M16 8 V3 M22 8 V3 M28 8 V3 M34 8 V3 M40 8 V3 M46 8 V3 M16 56 V61 M22 56 V61 M28 56 V61 M34 56 V61 M40 56 V61 M46 56 V61" /></>;
    case "qur'an": return <><path d="M14 6 H52 Q54 6 54 10 V49 Q54 54 48 54 H14 Z" fill="#0d7a4a" /><path d="M54 50 Q53 59 47 59 H14 V54 H48 Q53 54 54 50 Z" fill={WHITE} /><path d="M18 10 H50 V50 H18 Z" stroke={YELLOW} strokeWidth="2.5" /><path d="M34 18 L46 30 L34 42 L22 30 Z M25.5 21.5 H42.5 V38.5 H25.5 Z" fill={YELLOW} strokeWidth="1.2" /><circle cx="34" cy="30" r="5" fill="#0d7a4a" strokeWidth="1.2" /></>;
    case "rabbit": return <><path d="M22 28 Q12 4 19 3 Q28 3 29 25 M42 28 Q52 4 45 3 Q36 3 35 25" fill={GREY} /><path d="M22 22 Q17 9 20 8 Q25 10 26 22 Z M42 22 Q47 9 44 8 Q39 10 38 22 Z" fill={PINK} stroke="none" /><path d="M32 22 Q51 22 50 41 Q49 59 32 59 Q15 59 14 41 Q13 22 32 22 Z" fill={GREY} />{eyes(24, 40, 37)}<path d="M29 43 H35 L32 47 Z" fill={PINK} /><path d="M29 50 H35 V56 H29 Z M32 47 V56" fill={WHITE} strokeWidth="1.5" /><path d="M20 46 L5 43 M20 49 L6 52 M44 46 L59 43 M44 49 L58 52" strokeWidth="1.5" /></>;
    case "rainbow": return <>{[[RED, 28], [ORANGE, 23.5], [YELLOW, 19], [GREEN, 14.5], [BLUE, 10], ["#7a4bc2", 5.5]].map(([c, r]) => <path key={c} d={"M" + (32 - Number(r)) + " 48 A" + r + " " + r + " 0 0 1 " + (32 + Number(r)) + " 48"} stroke={String(c)} strokeWidth="4.8" strokeLinecap="butt" />)}<path d="M2 54 Q1 46 9 46 Q14 40 19 46 Q24 48 21 54 Z M43 54 Q40 48 45 46 Q50 40 55 46 Q63 46 62 54 Z" fill={WHITE} /></>;
    case "run": return <>{limbs("M31 38 L43 45 L39 57 M29 38 L22 49 L9 47 M37 23 L48 30 L56 22 M34 24 L21 26 L17 37")}<path d="M36 25 L30 37" stroke={RED} strokeWidth="13" />{head(41, 11)}<path d="M3 24 H12 M1 32 H9" stroke={BLUE} strokeWidth="3" /><path d="M4 61 H60" stroke={GREEN} strokeWidth="3" /></>;
    case "sheep": return <><path d="M22 46 V59 M30 48 V59 M42 48 V59 M50 46 V59" strokeWidth="5" /><path d="M18 24 Q18 14 28 16 Q34 8 42 15 Q52 12 54 22 Q63 26 58 35 Q60 46 49 46 Q42 53 35 47 Q25 52 21 43 Q12 38 18 24 Z" fill={WHITE} /><path d="M6 24 Q14 17 22 23 Q24 36 15 42 Q6 38 6 24 Z" fill="#4a4f55" /><path d="M20 25 Q27 24 28 30 Q23 33 20 29 Z" fill="#4a4f55" /><circle cx="12" cy="29" r="2.4" fill={WHITE} stroke="none" /><path d="M34 26 q4 -5 8 0 M42 36 q4 -5 8 0 M31 38 q3 -4 6 0" strokeWidth="1.5" /></>;
    case "shirt": return <><path d="M22 8 L4 20 L11 33 L18 29 V58 H46 V29 L53 33 L60 20 L42 8 Q32 18 22 8 Z" fill={BLUE} /><path d="M32 15 V58" /><circle cx="35.5" cy="25" r="1.5" fill={INK} /><circle cx="35.5" cy="35" r="1.5" fill={INK} /><circle cx="35.5" cy="45" r="1.5" fill={INK} /></>;
    case "sit": return <><path d="M14 44 H40 V60 M16 44 V60" stroke={DARK} strokeWidth="5" />{limbs("M28 38 H46 V58 H54 M29 26 L43 33")}<path d="M27 25 V37" stroke={GREEN} strokeWidth="14" />{head(27, 11)}</>;
    case "sleeping": return <><path d="M5 22 V58 M59 38 V58" strokeWidth="5" stroke={DARK} /><rect x="6" y="46" width="52" height="7" fill={BROWN} /><rect x="9" y="36" width="17" height="10" rx="5" fill={WHITE} />{head(18, 33)}<path d="M26 46 V36 Q34 28 46 32 Q57 34 57 46 Z" fill={BLUE} /><path d="M30 20 H37 L30 28 H37 M43 7 H53 L43 18 H53" strokeWidth="3" /></>;
    case "snake": return <><path d="M9 54 H46 Q58 54 58 45 Q58 36 46 36 H24 Q13 36 13 28 Q13 19 24 19 H42" stroke={INK} strokeWidth="13" /><path d="M9 54 H46 Q58 54 58 45 Q58 36 46 36 H24 Q13 36 13 28 Q13 19 24 19 H42" stroke={GREEN} strokeWidth="9" /><ellipse cx="46" cy="18" rx="10" ry="8" fill={GREEN} /><circle cx="48" cy="15" r="2.2" fill={INK} stroke="none" /><path d="M56 19 H59 M59 19 L62 16 M59 19 L62 22" stroke={RED} /></>;
    case "sneezing": return <><path d="M12 6 Q32 4 34 20 L43 31 Q43 35 36 35 Q38 39 34 41 Q38 45 34 48 Q32 53 24 51 V60 H6" fill={BROWN} /><path d="M20 19 L28 21 M33 40 H28" /><path d="M45 33 L61 27 M45 38 H62 M45 43 L61 49" stroke={BLUE} strokeWidth="3.5" strokeDasharray="1 6" /><path d="M36 35 L42 36" stroke={BLUE} strokeWidth="3" /></>;
    case "stone": return <><path d="M8 46 Q4 32 16 25 Q24 14 38 18 Q54 20 57 36 Q60 48 50 51 H16 Q10 51 8 46 Z" fill="#9aa5ae" /><path d="M20 30 Q26 22 36 25 M42 40 q6 0 8 -5 M20 42 q5 3 10 1" stroke="#66727c" /></>;
  }
}

const inner = (token: Token): React.ReactNode => {
  switch (token.t) {
    case "picture": return art(token.name);
    case "shape": return <g transform="translate(2 2)"><FlatShape shape={token.name} /></g>;
    case "colour": return <rect x="8" y="8" width="48" height="48" rx="12" fill={COLOUR[token.name]} />;
    case "object": {
      if (token.name === "mango" && token.plain) return <><path d="M22 14 Q42 2 54 22 Q62 42 44 54 Q26 62 14 48 Q4 36 12 24 Q16 17 22 14 Z" fill="#f7a823" /><path d="M23 15 Q41 4 53 22 Q58 34 53 43 Q50 22 23 15 Z" fill={RED} stroke="none" opacity=".55" /><path d="M23 14 Q21 7 24 3" strokeWidth="3" stroke={DARK} /><path d="M24 7 Q34 -1 43 5 Q35 13 24 7 Z" fill={GREEN} /></>;
      if (token.count === 1) return <g transform={token.plain ? "translate(2 2) scale(2)" : "translate(17 17)"}><Thing item={token.name} /></g>;
      const across = token.count <= 4 ? 2 : token.count <= 9 ? 3 : 4, down = Math.ceil(token.count / across), size = 64 / Math.max(across, down);
      return Array.from({ length: token.count }, (_, i) => <g key={i} transform={`translate(${(i % across) * size + 1} ${Math.floor(i / across) * size + (64 - down * size) / 2 + 1}) scale(${(size - 2) / 30})`}><Thing item={token.name} /></g>);
    }
    case "sign":
    case "word": {
      const size = token.text.length === 1 ? 50 : token.text.length === 2 ? 40 : 25;
      return <text x="32" y={32 + size * 0.34} textAnchor="middle" fontSize={size} fontWeight="700" fill={INK} stroke="none">{token.text}</text>;
    }
  }
};

const PAPER = { "--ink": INK, "--warning-tint": "#fceeda", "--info-tint": "#bfe6fa", background: WHITE } as React.CSSProperties;

export function Picture({ token, className = "" }: { token: Token; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" role="img" aria-label={describePicture(token)} className={`rounded-lg ${className}`} style={PAPER} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {inner(token)}
    </svg>
  );
}

/** Pictures side by side: one thing to look at, a pattern, or letters to join. */
export function PictureRow({ items, title }: { items: string[]; title: string }) {
  const tokens = items.map(pictureOf);
  return (
    <div role="img" aria-label={title} className="flex flex-wrap items-center justify-center gap-2">
      {tokens.map((t, i) => t && <span key={i} aria-hidden="true" className={`rounded-xl border border-line bg-white p-1 ${tokens.length === 1 ? "w-28" : "w-14"}`}><Picture token={t} className="w-full" /></span>)}
    </div>
  );
}
