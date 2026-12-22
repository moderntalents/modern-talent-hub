"use client";

import { useState, useTransition } from "react";
import { ErrorBanner } from "@/components/ui/EmptyState";
import { reactToCoach } from "@/lib/reactions/actions";
import type { CoachReactions, ReactionKind } from "@/lib/reactions/service";

type State = { on: boolean; count: number };

const look = {
  love: {
    off: "border-line bg-surface text-ink hover:border-brand-red-deep",
    on: "border-brand-red-deep bg-[var(--danger-tint)] text-[var(--danger-text)]",
  },
  follow: {
    off: "border-line bg-surface text-ink hover:border-brand-cyan-deep",
    on: "border-brand-cyan-deep bg-[var(--info-tint)] text-[var(--info-text)]",
  },
} as const;

/**
 * Love and Follow on a teacher/coach profile, each with its total. A click shows at once and is then
 * replaced by what the server says, so the total is always the real one; if saving fails it goes back.
 * Only totals are shown, never who.
 */
export function CoachReactionButtons({ coachId, coachName, initial }: { coachId: string; coachName: string; initial: CoachReactions }) {
  const [love, setLove] = useState<State>({ on: initial.loved, count: initial.loves });
  const [follow, setFollow] = useState<State>({ on: initial.following, count: initial.follows });
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
        <ReactionButton kind="love" coachId={coachId} coachName={coachName} state={love} setState={setLove} setError={setError} />
        <ReactionButton kind="follow" coachId={coachId} coachName={coachName} state={follow} setState={setFollow} setError={setError} />
      </div>
      {error && <ErrorBanner message={error} />}
    </div>
  );
}

function ReactionButton({
  kind,
  coachId,
  coachName,
  state,
  setState,
  setError,
}: {
  kind: ReactionKind;
  coachId: string;
  coachName: string;
  state: State;
  setState: (s: State) => void;
  setError: (message: string | null) => void;
}) {
  const [pending, startTransition] = useTransition();
  const love = kind === "love";
  const label = love ? (state.on ? "Loved" : "Love") : state.on ? "Following" : "Follow";
  const unit = love ? (state.count === 1 ? "love" : "loves") : state.count === 1 ? "follower" : "followers";

  function click() {
    if (pending) return; // one request at a time per button
    const before = state;
    const on = !before.on;
    setError(null);
    setState({ on, count: Math.max(0, before.count + (on ? 1 : -1)) });
    startTransition(async () => {
      try {
        const result = await reactToCoach({ coachId, kind, on });
        if (result.ok) {
          const r = result.reactions;
          setState(love ? { on: r.loved, count: r.loves } : { on: r.following, count: r.follows });
        } else {
          setState(before);
          setError(result.message);
        }
      } catch {
        setState(before);
        setError("We couldn't reach the server. Please check your connection and try again.");
      }
    });
  }

  return (
    <button
      type="button"
      onClick={click}
      aria-busy={pending}
      className={`keep-words inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${state.on ? look[kind].on : look[kind].off}`}
    >
      {love ? <Heart filled={state.on} /> : <FollowIcon on={state.on} />}
      <span>
        {label}
        <span className="sr-only"> {coachName},</span>
      </span>
      <span className="font-bold tabular-nums">
        {state.count.toLocaleString("en")}
        <span className="sr-only"> {unit}</span>
      </span>
    </button>
  );
}

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill={filled ? "var(--red)" : "none"} stroke="var(--red)" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 21s-7.5-4.7-9.6-9.2C.9 8.5 2.7 4.8 6.3 4.8c2.3 0 4 1.2 5.7 3.4 1.7-2.2 3.4-3.4 5.7-3.4 3.6 0 5.4 3.7 3.9 7C19.500 16.300 12 21 12 21z" />
    </svg>
  );
}

function FollowIcon({ on }: { on: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={on ? "M5 12.500l4.500 4.500L19 7.500" : "M12 5v14M5 12h14"} />
    </svg>
  );
}
