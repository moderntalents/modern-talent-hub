"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CallPanel } from "@/components/games/CallPanel";
import { ChessBoard, MoveList, lastOf } from "@/components/games/ChessBoard";
import { Die, LudoBoard } from "@/components/games/LudoBoard";
import { ReportPlayer } from "@/components/games/ReportPlayer";
import { WaitingRoom } from "@/components/games/WaitingRoom";
import { useRoom, useServerNow, type Answer } from "@/components/games/useRoom";
import { Button, LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { apply, moveText, parseFen, type Move } from "@/lib/games/chess";
import { movable, type LudoEvent } from "@/lib/games/ludo";
import { clocksAt, type ScreenState } from "@/lib/games/referee";
import { GAMES, LUDO_COLOURS, REACTIONS, REASON_WORDS, outcomeWords, type Player, type Reaction, type RoomView } from "@/lib/games/rules";

type Ask = (body: object) => Promise<Answer>;
type ChessScreen = Extract<ScreenState, { game: "chess" }>;
type LudoScreen = Extract<ScreenState, { game: "ludo" }>;

const clockText = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  return s < 20 ? `0:${s.toFixed(1).padStart(4, "0")}` : `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, "0")}`;
};

function PlayerBar({ player, me, clock, active, mark }: { player: Player | undefined; me?: boolean; clock?: number | null; active: boolean; mark: string }) {
  return (
    <div className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 py-1.5 ${active ? "border-brand-cyan-deep bg-[var(--info-tint)]" : "border-line bg-surface"}`}>
      <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full border border-ink-faint" style={{ background: mark }} />
      <p className="min-w-0 flex-1 truncate text-sm font-semibold">
        {player?.name ?? "Player"}{me && " (you)"}
        {player && !me && <span className={`ml-2 text-xs font-normal ${player.online ? "text-[var(--success-text)]" : "text-ink-faint"}`}>{player.left ? "Left" : player.online ? "● Here" : "○ Lost connection"}</span>}
      </p>
      {player?.reaction && <span role="status" className="keep-words shrink-0 rounded-full bg-selected px-2 py-1 text-xs font-semibold text-on-selected">{REACTIONS[player.reaction]}</span>}
      {clock !== undefined && <span role="timer" className={`shrink-0 rounded-lg px-2 py-1 font-[family-name:var(--font-dm-mono)] text-lg tabular-nums ${active && clock !== null && clock < 30_000 ? "bg-[var(--danger-tint)] text-[var(--danger-text)]" : "bg-surface-2"}`}>{clock === null ? "–:––" : clockText(clock)}</span>}
    </div>
  );
}

function ChessTable({ view, state, ask, now, say }: { view: RoomView; state: ChessScreen; ask: Ask; now: number | null; say: (m: string | null) => void }) {
  const mine = view.me === state.w ? "w" : "b";
  // My own move shows at once; the server's answer replaces it a moment later.
  const [ahead, setAhead] = useState<{ count: number; move: Move } | null>(null);
  const base = useMemo(() => parseFen(state.fen), [state.fen]);
  const pending = ahead && ahead.count === state.moves.length && view.status === "playing" ? ahead.move : null;
  const position = useMemo(() => (pending ? apply(base, pending) : base), [base, pending]);
  const playing = view.status === "playing";
  const clocks = now === null ? null : playing ? clocksAt(state, now) : state.left;
  const turn = position.turn;
  const at = (side: "w" | "b") => view.players.find((p) => p.seat === state[side]);
  const bar = (side: "w" | "b") => <PlayerBar player={at(side)} me={side === mine} clock={clocks && clocks[side]} active={playing && turn === side} mark={side === "w" ? "#fff" : "#26303a"} />;
  const move = async (m: Move) => {
    say(null);
    setAhead({ count: state.moves.length, move: m });
    const a = await ask({ type: "move", move: moveText(m), count: state.moves.length });
    setAhead(null);
    if (!a.ok) say(a.message ?? null);
  };
  const act = async (body: object) => say((await ask(body)).message ?? null);
  return (
    <>
      <div className="flex min-w-0 flex-col gap-2">
        {bar(mine === "w" ? "b" : "w")}
        <ChessBoard position={position} view={mine} side={playing && !pending ? mine : null} last={pending ?? lastOf(state.moves.at(-1)?.uci)} onMove={move} />
        {bar(mine)}
        {playing && <p role="status" className="text-center text-sm font-semibold">{turn === mine ? "Your turn" : `${at(mine === "w" ? "b" : "w")?.name ?? "The other player"} is thinking…`}</p>}
        {playing && state.offer !== null && (state.offer === view.me ? <p role="status" className="text-center text-sm text-ink-soft">You offered a draw.</p> : (
          <div role="alert" className="flex flex-wrap items-center justify-center gap-2 rounded-xl bg-[var(--info-tint)] p-2 text-sm">
            <span className="font-semibold">The other player offers a draw.</span>
            <Button compact onClick={() => act({ type: "answer_draw", accept: true })}>Accept</Button>
            <Button compact variant="outline" onClick={() => act({ type: "answer_draw", accept: false })}>No, play on</Button>
          </div>
        ))}
      </div>
      <Card className="flex flex-col gap-2">
        <h2 className="font-head text-sm font-bold">Moves</h2>
        <MoveList sans={state.moves.map((m) => m.san)} />
        {playing && (
          <div className="flex flex-wrap gap-2">
            {state.claim && turn === mine && <Button compact onClick={() => act({ type: "claim_draw" })}>Claim a draw</Button>}
            {state.moves.length >= 2 && state.offer === null && <Button compact variant="outline" onClick={() => act({ type: "offer_draw" })}>Offer a draw</Button>}
            <GiveUp label="Resign" onYes={() => act({ type: "resign" })} />
          </div>
        )}
      </Card>
    </>
  );
}

/** Two taps, so that nobody gives up by accident. */
function GiveUp({ label, onYes }: { label: string; onYes: () => void }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <Button compact variant="outline" onClick={() => setSure(true)}>{label}</Button>;
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      Are you sure?
      <Button compact variant="danger" onClick={onYes}>Yes, {label.toLowerCase()}</Button>
      <Button compact variant="outline" onClick={() => setSure(false)}>No</Button>
    </span>
  );
}

const eventWords = (e: LudoEvent, name: (seat: number) => string): string => {
  const who = name(e.seat);
  if (e.kind === "roll") return `${who} rolled ${e.die}${e.result === "no_move" ? " and can't move" : e.result === "three_sixes" ? ": three 6s in a row, so the turn passes" : ""}.`;
  if (e.kind === "skip") return `${who} missed a turn.`;
  if (e.kind === "left") return `${who} left the game.`;
  const sent = e.captured.length ? ` and sent ${[...new Set(e.captured.map((c) => name(c.seat)))].join(" and ")} back to the yard` : "";
  return `${who} ${e.to === 57 ? "brought a token home" : e.from === 0 ? "brought a token out" : "moved"}${sent}.${e.again ? " Another roll!" : ""}`;
};

function LudoTable({ view, state, ask, now, say }: { view: RoomView; state: LudoScreen; ask: Ask; now: number | null; say: (m: string | null) => void }) {
  const p = state.position;
  const [rolling, setRolling] = useState(false);
  const [sent, setSent] = useState<number | null>(null); // the move count a tap was sent for: one tap each
  const playing = view.status === "playing";
  const mine = playing && p.turn === view.me;
  const playerAt = (seat: number) => view.players.find((x) => x.seat === seat);
  const name = (seat: number) => (seat === view.me ? "You" : (playerAt(seat)?.name ?? LUDO_COLOURS[seat].name));
  const last = state.recent.at(-1);
  const lastRoll = [...state.recent].reverse().find((e) => e.kind === "roll");
  const options = mine && p.die !== null && sent !== state.count ? movable(p) : [];
  const seconds = now === null || !playing ? null : Math.max(0, Math.ceil((state.deadline - now) / 1000));
  const send = async (body: object) => {
    say(null);
    setSent(state.count);
    const a = await ask({ ...body, count: state.count });
    setSent(null);
    if (!a.ok) say(a.message ?? null);
  };
  const colour = LUDO_COLOURS[p.turn];
  return (
    <>
      <div className="flex min-w-0 flex-col gap-3">
        <LudoBoard seats={p.seats.filter((s) => !p.out.includes(s))} tokens={p.tokens} movable={options.map((t) => view.me * 4 + t)} names={Object.fromEntries(p.seats.map((s) => [s, playerAt(s)?.name.slice(0, 12) ?? ""]))} onToken={(token) => send({ type: "token", token })} />
        {playing && (
          <div className="flex items-center gap-3 rounded-2xl border-2 bg-surface p-3" style={{ borderColor: colour.main }}>
            <Die value={p.die ?? (lastRoll?.kind === "roll" ? lastRoll.die : null)} colour={p.die === null && lastRoll ? LUDO_COLOURS[lastRoll.seat].main : colour.main} rolling={rolling} />
            <div className="min-w-0 flex-1">
              <p role="status" className="text-sm font-bold">{mine ? (p.die === null ? "Your turn: roll the dice" : "Tap one of your marked tokens") : `${name(p.turn)}'s turn`}</p>
              <p className="text-xs text-ink-soft">{seconds !== null && <span role="timer" className={seconds <= 10 ? "font-bold text-[var(--danger-text)]" : ""}>{seconds} s</span>}{last && ` · ${eventWords(last, name)}`}</p>
            </div>
            {mine && p.die === null && <Button loading={rolling} disabled={sent === state.count} onClick={async () => { setRolling(true); await send({ type: "roll" }); setRolling(false); }}>Roll</Button>}
          </div>
        )}
      </div>
      <Card className="flex flex-col gap-2">
        <h2 className="font-head text-sm font-bold">Players</h2>
        {p.seats.map((seat) => (
          <PlayerBar key={seat} player={playerAt(seat)} me={seat === view.me} active={playing && p.turn === seat} mark={LUDO_COLOURS[seat].main} />
        ))}
        <h2 className="mt-1 font-head text-sm font-bold">What happened</h2>
        <ul className="flex flex-col gap-1 text-xs text-ink-soft">{[...state.recent].reverse().slice(0, 6).map((e, i) => <li key={state.count - i}>{eventWords(e, name)}</li>)}</ul>
        {playing && !p.out.includes(view.me) && !p.finished.includes(view.me) && <div><GiveUp label="Give up" onYes={() => send({ type: "resign" })} /></div>}
      </Card>
    </>
  );
}

function Result({ view, ask, say }: { view: RoomView; ask: Ask; say: (m: string | null) => void }) {
  const r = view.result!;
  const me = r.players.find((p) => p.seat === view.me);
  const winner = r.players.find((p) => p.outcome === "win");
  const nameOf = (seat: number) => (seat === view.me ? "You" : (view.players.find((p) => p.seat === seat)?.name ?? "Player"));
  const here = view.players.filter((p) => !p.left);
  const my = view.players.find((p) => p.seat === view.me && !p.left);
  const wanting = here.filter((p) => p.rematch && p.seat !== view.me);
  const [busy, setBusy] = useState(false);
  return (
    <Card className="flex flex-col items-center gap-2 border-brand-cyan-deep text-center">
      <h2 role="status" className="font-head text-xl font-extrabold">{me ? outcomeWords(view.game, me.outcome, me.place, r.players.length, r.reason) : "Game over"}</h2>
      <p className="text-sm text-ink-soft">{winner && me?.outcome !== "win" ? `${nameOf(winner.seat)} won: ` : ""}{r.reason === "resigned" && me?.outcome === "loss" ? "you resigned" : REASON_WORDS[r.reason]}.</p>
      {r.players.length > 2 && <ol className="text-sm">{r.players.map((p) => <li key={p.seat}>{p.place}. {nameOf(p.seat)}</li>)}</ol>}
      {wanting.length > 0 && !my?.rematch && <p role="status" className="text-sm font-semibold">{wanting.map((p) => p.name).join(" and ")} {wanting.length === 1 ? "wants" : "want"} to play again!</p>}
      <div className="flex flex-wrap justify-center gap-2">
        {here.length < 2 ? <p className="text-sm text-ink-soft">The other player has left.</p>
          : my?.rematch ? <p role="status" className="text-sm font-semibold">Waiting for the other player to agree…</p>
            : <Button loading={busy} onClick={async () => { setBusy(true); say((await ask({ type: "rematch" })).message ?? null); setBusy(false); }}>Play again</Button>}
        <LinkButton href="/student/games" variant="outline">All games</LinkButton>
      </div>
    </Card>
  );
}

export function GameRoom({ first }: { first: RoomView }) {
  const room = useRoom(first.id, first);
  const { view, ask } = room;
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const now = useServerNow(room.offset, view.status === "playing");
  const top = useRef<HTMLDivElement>(null);
  const ended = view.status === "finished";
  useEffect(() => {
    if (ended) top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [ended]);

  if (room.stopped || (view.status === "closed" && !leaving)) {
    return (
      <Card className="flex flex-col items-center gap-3 py-8 text-center">
        <h1 className="font-head text-xl font-extrabold">This room is closed</h1>
        <p role="status" className="text-sm text-ink-soft">{room.stopped ?? "The player who opened it has left, or nobody has used it for a day."}</p>
        <LinkButton href="/student/games">All games</LinkButton>
      </Card>
    );
  }
  const leave = async () => {
    setLeaving(true);
    const a = await ask({ type: "leave" });
    if (a.ok) router.push("/student/games");
    else {
      setLeaving(false);
      setMessage(a.message ?? null);
    }
  };
  const others = view.players.filter((p) => p.seat !== view.me);
  return (
    <div ref={top} className="flex min-w-0 scroll-mt-20 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-head text-xl font-extrabold">{GAMES[view.game].icon} {GAMES[view.game].name}</h1>
        <Link href={`/student/games/rules#${view.game}`} target="_blank" className="flex min-h-11 items-center text-sm font-semibold text-brand-cyan-deep">Rules</Link>
      </div>
      {!room.online && <p role="alert" className="rounded-xl bg-warning-tint px-4 py-3 text-sm font-semibold text-[var(--warning-text)]">Connection lost. Trying to reconnect… Your game is saved.</p>}
      {message && <p role="alert" className="rounded-xl bg-[var(--danger-tint)] px-4 py-3 text-sm font-medium text-[var(--danger-text)]">{message}</p>}
      {ended && view.result && <Result key={view.round} view={view} ask={ask} say={setMessage} />}
      {view.status === "waiting" ? <WaitingRoom view={view} ask={ask} /> : null}
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {view.state && view.status !== "waiting" && (
          <div className="contents">
            {view.state.game === "chess"
              ? <ChessTable view={view} state={view.state} ask={ask} now={now} say={setMessage} />
              : <LudoTable view={view} state={view.state} ask={ask} now={now} say={setMessage} />}
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-full">
          {view.status !== "waiting" && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Say something friendly">
              {(Object.keys(REACTIONS) as Reaction[]).map((r) => (
                <button key={r} type="button" onClick={() => void ask({ type: "react", reaction: r })} className="keep-words min-h-10 rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:border-brand-cyan-deep">{REACTIONS[r]}</button>
              ))}
            </div>
          )}
          <CallPanel view={view} ask={ask} wire={room.wire} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ReportPlayer players={others} ask={ask} />
            <GiveUp label={view.status === "playing" ? "Leave the game" : "Leave the room"} onYes={leave} />
          </div>
          <p className="text-xs text-ink-faint">{room.live ? "Live" : "Updating every few seconds"} · Free for every student</p>
        </div>
      </div>
    </div>
  );
}
