import { Badge } from "@/components/ui/Card";
import { ORIGIN_SHORT, STATUSES, difficultyLabel, kindLabel, type ManagedQuestion, type QuestionData } from "@/lib/revision/rules";
import { Figure } from "../Figure";
import { OptionText } from "../OptionText";
import { RichText } from "../RichText";

/** The marking words in plain English. The signs are explained at the top of lib/revision/starter/parse.ts. */
function lookingFor(keywords: string[]): string {
  const say = (k: string) => k.replace(/^\^/, "begins with ").replace(/&!/g, " but not ").replace(/&/g, " with ");
  const pick = (sign: string) => keywords.filter((k) => k.startsWith(sign)).map((k) => say(k.slice(1)));
  const find = keywords.filter((k) => !/^[@!]/.test(k)).map(say), never = pick("!"), names = pick("@").filter((n) => n !== "*");
  return [
    find.some((k) => k.includes("|")) ? `1 mark for each idea: ${find.map((k) => k.replaceAll("|", " or ")).join("; ")}` : `looks for: ${find.join(", ")}`,
    never.length ? `no marks for: ${never.join(", ")}` : "",
    names.length ? `names of this part: ${names.join(", ")}` : "",
    keywords.includes("@*") ? "answers without a name may come in any order" : "",
  ].filter(Boolean).join(". ");
}

export function StatusBadge({ status }: { status: string }) {
  const s = STATUSES.find((x) => x.id === status);
  return s ? <Badge tone={s.tone}>{s.label}</Badge> : null;
}

/** A question with its answers, as reviewers see it. */
export function QuestionBody({ q, grade }: { q: QuestionData; grade?: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm">
      <p className="text-base font-medium"><RichText text={q.prompt} /></p>
      <Figure figure={q.figure} />
      {(q.options?.length ?? 0) > 0 && (
        <ul className="flex flex-col gap-1">
          {q.options!.map((o, i) => (
            <li key={i} className={`rounded-lg px-3 py-1.5 ${o.correct ? "bg-success-tint font-semibold text-[var(--success-text)]" : "bg-surface-2"}`}>{o.correct ? "✓ " : ""}<OptionText text={o.text} grade={grade} />{o.correct && <span className="sr-only"> (correct answer)</span>}</li>
          ))}
        </ul>
      )}
      {(q.accepted?.length ?? 0) > 0 && <p><span className="font-semibold">Accepted answers: </span>{q.accepted!.join(" · ")}</p>}
      {(q.points?.length ?? 0) > 0 && (
        <div>
          <p className="font-semibold">Marking guide</p>
          <ul className="list-disc pl-5">{q.points!.map((p, i) => <li key={i}>{p.text} ({p.marks}) <span className="text-xs text-ink-faint">{lookingFor(p.keywords)}</span></li>)}</ul>
        </div>
      )}
      {q.model_answer && <p><span className="font-semibold">Good answer: </span><RichText text={q.model_answer} /></p>}
      <p><span className="font-semibold">Why: </span><RichText text={q.explanation} /></p>
      {q.common_mistake && <p><span className="font-semibold">Common mistake: </span><RichText text={q.common_mistake} /></p>}
    </div>
  );
}

export function QuestionTags({ q }: { q: ManagedQuestion }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <StatusBadge status={q.status} />
      <Badge tone={q.origin === "ai" ? "warning" : "info"}>{ORIGIN_SHORT[q.origin]}</Badge>
      <Badge>{kindLabel(q.kind)}</Badge>
      <Badge>{difficultyLabel(q.difficulty)}</Badge>
      <Badge>{q.marks} mark{q.marks === 1 ? "" : "s"}</Badge>
    </div>
  );
}
