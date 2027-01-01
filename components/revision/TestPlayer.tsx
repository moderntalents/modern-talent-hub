"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Input, Textarea } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { saveTestAnswer, submitTest } from "@/lib/revision/actions";
import { MAX_ANSWER, ORIGIN_LABEL, difficultyLabel, type Attempt, type Response } from "@/lib/revision/rules";
import { pictureOf, sayPicture } from "@/lib/revision/pictures";
import { choiceBadge, isLittleGrade, isYoungGrade, speechLanguage, spokenQuestion } from "@/lib/revision/speech";
import { Figure } from "./Figure";
import { Picture } from "./Picture";
import { ReadAloud, speak } from "./ReadAloud";
import { RichText } from "./RichText";

const isAnswered = (r: Response) => r !== null && ("option" in r || r.text.trim() !== "");
const clock = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

/** The countdown. It uses the server's clock, so a wrong clock on a phone changes nothing. */
function Countdown({ seconds, onEnd }: { seconds: number; onEnd: () => void }) {
  const [left, setLeft] = useState(seconds);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  }, [onEnd]);
  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const now = Math.max(0, seconds - Math.floor((Date.now() - startedAt) / 1000));
      setLeft(now);
      if (now === 0) {
        clearInterval(timer);
        end.current();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [seconds]);
  const warning = left <= 60 ? "Less than one minute left" : left <= 300 ? "Less than five minutes left" : "";
  return (
    <div>
      <Badge tone={left <= 60 ? "danger" : left <= 300 ? "warning" : "info"}><span role="timer" aria-label="Time left" className="font-mono text-sm">⏱ {clock(left)}</span></Badge>
      <span className="sr-only" aria-live="polite">{warning}</span>
    </div>
  );
}

export function TestPlayer({ attempt, secondsLeft }: { attempt: Attempt; secondsLeft: number | null }) {
  const router = useRouter();
  const { id, items } = attempt;
  const [index, setIndex] = useState(() => Math.max(0, items.findIndex((i) => !isAnswered(i.response))));
  const [answers, setAnswers] = useState<Record<number, Response>>(() => Object.fromEntries(items.map((i) => [i.position, i.response])));
  const [saving, setSaving] = useState<"saved" | "saving" | "offline">("saved");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // Answers waiting to be sent. Only the newest answer to each question is kept, and one is sent at a time.
  const waiting = useRef(new Map<number, Response>());
  const sending = useRef<Promise<void> | null>(null);
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handedIn = useRef(false);

  const flush = useCallback((): Promise<void> => {
    if (typing.current) clearTimeout(typing.current);
    sending.current ??= (async () => {
      setSaving(waiting.current.size ? "saving" : "saved");
      while (waiting.current.size) {
        const [position, response] = waiting.current.entries().next().value!;
        waiting.current.delete(position);
        const result = await saveTestAnswer(id, position, response).catch(() => null);
        if (result?.ok) continue;
        if (result && ["time_up", "already_submitted", "not_found", "bad_answer"].includes(result.reason ?? "")) {
          if (result.reason === "bad_answer") setError(result.message);
          continue; // sending it again wouldn't help
        }
        if (!waiting.current.has(position)) waiting.current.set(position, response);
        setSaving("offline");
        return;
      }
      setSaving("saved");
    })().finally(() => {
      sending.current = null;
    });
    return sending.current;
  }, [id]);

  const submit = useCallback(async () => {
    if (handedIn.current) return;
    handedIn.current = true;
    setSubmitting(true);
    setError(null);
    await flush();
    if (waiting.current.size) await flush();
    const result = await submitTest(id).catch(() => null);
    if (result?.ok) {
      router.replace(`/student/subjects/revision/results/${id}`);
      return;
    }
    handedIn.current = false;
    setSubmitting(false);
    setError(result?.message ?? "We couldn't reach Modern Talent Hub. Your answers are safe on this page. Check your internet and try again.");
  }, [flush, id, router]);

  const onTimeUp = useCallback(() => {
    setTimeUp(true);
    dialog.current?.close();
    void submit();
  }, [submit]);

  // The connection came back, or a moment has passed: try the waiting answers again.
  useEffect(() => {
    if (saving !== "offline") return;
    const retry = () => void flush();
    const timer = setInterval(retry, 5000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [saving, flush]);

  const answer = (position: number, response: Response, wait: boolean) => {
    setAnswers((a) => ({ ...a, [position]: response }));
    waiting.current.set(position, response);
    if (typing.current) clearTimeout(typing.current);
    if (wait) typing.current = setTimeout(() => void flush(), 700);
    else void flush();
  };
  const go = (to: number) => {
    void flush();
    setIndex(to);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "nearest" });
    });
  };

  const item = items[index];
  const q = item.question;
  const current = answers[item.position] ?? null;
  const text = current && "text" in current ? current.text : "";
  const answered = items.filter((i) => isAnswered(answers[i.position] ?? null)).length;
  const last = index === items.length - 1;
  const locked = submitting || timeUp;
  const young = isYoungGrade(attempt.grade_code);
  const little = isLittleGrade(attempt.grade_code);
  // Every answer needs a picture; if one hasn't, the question is shown the ordinary way.
  const pictures = little && q.options ? q.options.map((o) => pictureOf(o.text)) : [];
  const tapping = pictures.length > 0 && pictures.every((p) => p !== null);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="sticky top-[var(--inset-top)] z-20 -mx-4 flex flex-col gap-2 border-b border-line bg-paper px-4 py-2 md:mx-0 md:px-0">
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 truncate font-head text-base font-extrabold">{attempt.title}</h1>
          {secondsLeft !== null && <Countdown seconds={secondsLeft} onEnd={onTimeUp} />}
        </div>
        <div className="flex items-center gap-3">
          <div role="progressbar" aria-label="Questions answered" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={answered} className="h-2 flex-1 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-brand-cyan transition-[width]" style={{ width: `${(100 * answered) / items.length}%` }} />
          </div>
          <p className="keep-words text-xs text-ink-soft">{answered} of {items.length} answered</p>
        </div>
      </div>

      <Card className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 ref={heading} tabIndex={-1} className="scroll-mt-28 font-head text-sm font-bold outline-none">Question {index + 1} of {items.length}</h2>
          {!little && <div className="flex gap-1.5"><Badge>{difficultyLabel(q.difficulty)}</Badge><Badge>{item.marks} mark{item.marks === 1 ? "" : "s"}</Badge></div>}
        </div>
        {young && <ReadAloud key={item.position} parts={spokenQuestion(q, little)} language={speechLanguage(q.subject)} little={little} />}
        <p id="prompt" className={`${young ? "text-xl" : "text-base"} font-medium leading-relaxed`}><RichText text={q.prompt} /></p>
        <Figure figure={q.figure} />

        {q.options && tapping ? (
          <div role="radiogroup" aria-labelledby="prompt" className="grid max-w-md grid-cols-2 gap-3">
            {q.options.map((o, i) => {
              const chosen = current !== null && "option" in current && current.option === o.id;
              const word = sayPicture(pictures[i]!);
              return (
                <label key={o.id} className={`relative flex cursor-pointer items-center justify-center rounded-2xl border-4 bg-white p-2 focus-within:ring-4 focus-within:ring-brand-cyan-deep ${chosen ? "border-brand-cyan-deep" : "border-line hover:border-brand-cyan-deep"}`}>
                  <input type="radio" name={`q-${item.position}`} checked={chosen} disabled={locked} className="sr-only"
                    onClick={() => word && speak([word], speechLanguage(q.subject))} onChange={() => answer(item.position, { option: o.id }, false)} />
                  <Picture token={pictures[i]!} className={`aspect-square w-full ${q.figure ? "max-w-28" : "max-w-36"}`} />
                  {/* Not a tick: that would tell a child a wrong answer is right. */}
                  {chosen && <span aria-hidden="true" className="absolute right-1 top-1 h-7 w-7 rounded-full border-4 border-white bg-brand-cyan-deep" />}
                </label>
              );
            })}
          </div>
        ) : q.options ? (
          <div role="radiogroup" aria-labelledby="prompt" className="flex flex-col gap-2">
            {q.options.map((o, i) => {
              const chosen = current !== null && "option" in current && current.option === o.id;
              return (
                <label key={o.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 ${young ? "min-h-16 text-lg" : "min-h-12 text-sm"} focus-within:ring-2 focus-within:ring-brand-cyan-deep ${chosen ? "border-selected bg-selected font-semibold text-on-selected" : "border-line bg-surface hover:border-brand-cyan-deep"}`}>
                  <input type="radio" name={`q-${item.position}`} checked={chosen} disabled={locked} onChange={() => answer(item.position, { option: o.id }, false)} className="sr-only" />
                  {choiceBadge(q, i) && <span aria-hidden="true" className="keep-words flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-current text-xs font-bold">{choiceBadge(q, i)}</span>}
                  <span className="min-w-0"><RichText text={o.text} /></span>
                </label>
              );
            })}
          </div>
        ) : q.kind === "fill_blank" ? (
          <Input aria-label="Your answer" aria-describedby="prompt" placeholder="Type your answer" value={text} maxLength={200} disabled={locked} autoComplete="off" autoCapitalize="off" spellCheck={false}
            onChange={(e) => answer(item.position, e.target.value.trim() ? { text: e.target.value } : null, true)} />
        ) : (
          <div className="flex flex-col gap-1">
            <Textarea aria-label="Your answer" aria-describedby="prompt" placeholder="Write your answer in your own words" value={text} maxLength={MAX_ANSWER} disabled={locked} rows={q.kind === "long_answer" ? 10 : 4}
              onChange={(e) => answer(item.position, e.target.value.trim() ? { text: e.target.value } : null, true)} />
            <p className="text-xs text-ink-faint">{q.kind === "long_answer" ? "You get first marks straight away. A teacher may check this answer later." : "You get first marks straight away. Afterwards, compare your answer with the good answer."}</p>
          </div>
        )}
        {isAnswered(current) && q.options && !locked && !little && (
          <button type="button" onClick={() => answer(item.position, null, false)} className="min-h-11 self-start text-xs font-semibold text-brand-cyan-deep">Clear my answer</button>
        )}
        <p className={little ? "sr-only" : "text-xs text-ink-faint"}>{q.subject} · {q.topic} · {ORIGIN_LABEL[q.origin]}{q.source ? `: ${q.source}` : ""}</p>
      </Card>

      <div aria-live="polite" className="min-h-4 text-xs">
        {saving === "saving" && <span className="text-ink-faint">Saving…</span>}
        {saving === "saved" && answered > 0 && <span className="text-ink-faint">✓ Answers saved</span>}
        {saving === "offline" && <span className="font-semibold text-[var(--danger-text)]">Not saved yet. Check your internet and keep this page open. We&apos;ll keep trying.</span>}
      </div>
      {timeUp && <div role="status" className="rounded-xl bg-warning-tint px-4 py-3 text-sm font-semibold text-[var(--warning-text)]">Time is up! Handing in your answers…</div>}
      {error && <div role="alert"><ErrorBanner message={error} /></div>}
      {error && timeUp && !submitting && <Button type="button" onClick={() => void submit()}>Hand in again</Button>}

      <div className="grid grid-cols-2 gap-3">
        <Button type="button" variant="outline" disabled={index === 0 || locked} onClick={() => go(index - 1)}>← Previous</Button>
        {last ? (
          <Button type="button" loading={submitting} disabled={timeUp} onClick={() => (little && answered === items.length ? void submit() : dialog.current?.showModal())}>{little ? "Finish ⭐" : "Finish test"}</Button>
        ) : (
          <Button type="button" disabled={locked} onClick={() => go(index + 1)}>Next →</Button>
        )}
      </div>

      {!little && <Card className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">All questions</h2>
        <div className="flex flex-wrap gap-2">
          {items.map((i, n) => {
            const done = isAnswered(answers[i.position] ?? null);
            return (
              <button key={i.position} type="button" disabled={locked} onClick={() => go(n)} aria-current={n === index ? "step" : undefined} aria-label={`Question ${n + 1}, ${done ? "answered" : "not answered"}`}
                className={`flex h-11 w-11 items-center justify-center rounded-full border text-sm font-semibold ${n === index ? "border-selected bg-selected text-on-selected" : done ? "border-[var(--success)] bg-success-tint text-[var(--success-text)]" : "border-line bg-surface"}`}>
                {n + 1}
              </button>
            );
          })}
        </div>
        {!last && <Button type="button" variant="outline" loading={submitting} disabled={timeUp} onClick={() => dialog.current?.showModal()}>Finish test</Button>}
      </Card>}

      <dialog ref={dialog} aria-labelledby="finish-title" className="m-auto w-[min(92vw,26rem)] rounded-[var(--radius-brand)] border border-line bg-surface p-5 text-ink backdrop:bg-black/50">
        <h2 id="finish-title" className="font-head text-lg font-extrabold">Hand in your test?</h2>
        <p className="mt-2 text-sm text-ink-soft">
          {answered === items.length ? "You have answered every question." : `You have answered ${answered} of ${items.length}. ${items.length - answered === 1 ? "1 question is" : `${items.length - answered} questions are`} still empty.`} You can&apos;t change your answers after this.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <Button type="button" onClick={() => { dialog.current?.close(); void submit(); }}>Yes, hand it in</Button>
          <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>Go back to the test</Button>
        </div>
      </dialog>
    </div>
  );
}
