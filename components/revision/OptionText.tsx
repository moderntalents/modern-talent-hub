import { isLittleGrade } from "@/lib/revision/speech";
import { pictureOf } from "@/lib/revision/pictures";
import { Picture } from "./Picture";
import { RichText } from "./RichText";

/** An answer in a list for grown-ups: its words, with the small child's picture beside them in PP1 and PP2. */
export function OptionText({ text, grade }: { text: string; grade?: string | null }) {
  const token = isLittleGrade(grade) ? pictureOf(text) : null;
  if (!token) return <RichText text={text} />;
  return <span className="flex items-center gap-2"><Picture token={token} className="h-12 w-12 shrink-0 border border-line" /><RichText text={text} /></span>;
}
