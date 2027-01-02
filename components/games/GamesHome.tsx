"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AskGuardian } from "@/components/games/AskGuardian";
import { post } from "@/components/games/useRoom";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Field, Select } from "@/components/ui/Card";
import { CLOCKS, type GameKind } from "@/lib/games/referee";
import { GAMES, outcomeWords, type HomeView } from "@/lib/games/rules";

const STATUS = { waiting: "Waiting to start", playing: "Being played", finished: "Finished", closed: "Closed" } as const;
const and = (names: string[]) => names.join(", ") || "a former player";

export function GamesHome({ home, blocked }: { home: HomeView; blocked: { id: string; name: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [clock, setClock] = useState("10+5");
  const [players, setPlayers] = useState("2");
  const [friend, setFriend] = useState("");

  const go = async (name: string, body: object) => {
    setBusy(name);
    setMessage(null);
    const a = await post("/api/games", body);
    if (!a.ok) {
      setMessage(a.message ?? "Please try again.");
      setBusy(null);
      router.refresh();
    } else if (a.room) router.push(`/student/games/room/${a.room}`);
    else {
      setBusy(null);
      router.refresh();
    }
  };
  const create = (game: GameKind) => go(game, { type: "create", game, clock, players: Number(players), opponent: friend || undefined });
  const friendPicker = (game: GameKind) => home.opponents.length > 0 && (
    <Field label="Challenge someone you've played before (optional)" htmlFor={`friend-${game}`}>
      <Select id={`friend-${game}`} value={friend} onChange={(e) => setFriend(e.target.value)}>
        <option value="">Nobody: I&apos;ll send a private link</option>
        {home.opponents.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </Select>
    </Field>
  );
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {message && <p role="alert" className="rounded-xl bg-[var(--danger-tint)] px-4 py-3 text-sm font-medium text-[var(--danger-text)]">{message}</p>}

      {home.challenges.map((c) => (
        <Card key={c.id} className="flex flex-wrap items-center gap-3 border-brand-cyan-deep">
          <p className="min-w-0 flex-1 font-semibold">{GAMES[c.game].icon} {c.from} challenges you to {GAMES[c.game].name}!</p>
          <Button compact loading={busy === c.id} onClick={() => go(c.id, { type: "answer", invite: c.id, accept: true })}>Play</Button>
          <Button compact variant="outline" onClick={() => go(`no-${c.id}`, { type: "answer", invite: c.id, accept: false })}>No, thanks</Button>
        </Card>
      ))}

      {home.rooms.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-head text-lg font-extrabold">Your open rooms</h2>
          {home.rooms.map((r) => (
            <Link key={r.id} href={`/student/games/room/${r.id}`}>
              <Card className="flex items-center gap-3 hover:border-brand-cyan-deep">
                <span aria-hidden="true" className="text-2xl">{GAMES[r.game].icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{GAMES[r.game].name}{r.with.length > 0 && ` with ${and(r.with)}`}</p>
                  <p className="text-xs text-ink-faint">{STATUS[r.status]}</p>
                </div>
                <span className="shrink-0 text-sm font-semibold text-brand-cyan-deep">Go back in →</span>
              </Card>
            </Link>
          ))}
        </section>
      )}

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h2 className="font-head text-lg font-extrabold">♟️ Chess</h2>
          <p className="text-sm text-ink-soft">{GAMES.chess.line}. Play a friend in a private room.</p>
          <Field label="Time for each player" htmlFor="clock">
            <Select id="clock" value={clock} onChange={(e) => setClock(e.target.value)}>
              {Object.entries(CLOCKS).map(([value, c]) => <option key={value} value={value}>{c.label}</option>)}
            </Select>
          </Field>
          {friendPicker("chess")}
          <Button loading={busy === "chess"} onClick={() => create("chess")}>Play Chess with a friend</Button>
          <div className="grid grid-cols-2 gap-2 text-center text-sm font-semibold">
            <Link href="/student/games/practice" className="flex min-h-11 items-center justify-center rounded-xl border border-line px-2 hover:border-brand-cyan-deep">🤖 Practise alone</Link>
            <Link href="/student/games/puzzles" className="flex min-h-11 items-center justify-center rounded-xl border border-line px-2 hover:border-brand-cyan-deep">🧩 Puzzles</Link>
          </div>
        </Card>
        <Card className="flex flex-col gap-3">
          <h2 className="font-head text-lg font-extrabold">🎲 Ludo</h2>
          <p className="text-sm text-ink-soft">{GAMES.ludo.line}. Our server rolls, so nobody can cheat.</p>
          <Field label="How many players, at most?" htmlFor="players">
            <Select id="players" value={players} onChange={(e) => setPlayers(e.target.value)}>
              {[2, 3, 4].map((n) => <option key={n} value={n}>{n} players</option>)}
            </Select>
          </Field>
          {friendPicker("ludo")}
          <Button loading={busy === "ludo"} onClick={() => create("ludo")}>Play Ludo with friends</Button>
        </Card>
      </section>

      {(home.call_right === "ask" || home.call_right === "asked" || home.call_right === "declined") && (
        <Card className="flex flex-col gap-2">
          <h2 className="font-head text-sm font-bold">📞 Talking while you play</h2>
          <AskGuardian right={home.call_right} />
        </Card>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-head text-lg font-extrabold">Your results</h2>
        {(Object.keys(GAMES) as GameKind[]).some((g) => home.totals[g]) && (
          <p className="flex flex-wrap gap-2">
            {(Object.keys(GAMES) as GameKind[]).map((g) => home.totals[g] && <Badge key={g}>{GAMES[g].name}: {home.totals[g].win} won · {home.totals[g].draw} drawn · {home.totals[g].loss} lost</Badge>)}
          </p>
        )}
        {home.history.length === 0 ? <p className="text-sm text-ink-faint">Your finished games will be listed here.</p> : (
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
            {home.history.map((h) => (
              <li key={h.id}>
                <Link href={`/student/games/match/${h.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm hover:bg-surface-2">
                  <span aria-hidden="true">{GAMES[h.game].icon}</span>
                  <span className="min-w-0 flex-1"><strong>{outcomeWords(h.game, h.outcome, h.place, h.players, h.reason)}</strong> <span className="text-ink-soft">against {and(h.with)}</span></span>
                  <span className="shrink-0 text-xs text-ink-faint">{new Date(h.ended_at).toLocaleDateString("en-KE", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" })}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card className="flex flex-col gap-2 text-sm text-ink-soft">
        <h2 className="font-head text-sm font-bold text-ink">Play safely</h2>
        <ul className="ml-4 list-disc">
          <li>Everything here is free. There is nothing to buy, now or later in a game.</li>
          <li>Play with people you know. Others see only your first name.</li>
          <li>Never share your phone number, address, school or passwords, also not in a call.</li>
          <li>If someone makes you uncomfortable, leave the room, report them and tell an adult you trust.</li>
        </ul>
        <Link href="/student/games/rules" className="flex min-h-11 items-center font-semibold text-brand-cyan-deep">How to play: the rules of Chess and Ludo</Link>
        {blocked.length > 0 && (
          <div>
            <p className="font-semibold text-ink">Players you blocked</p>
            {blocked.map((b) => <p key={b.id} className="flex items-center gap-3">{b.name}<button type="button" className="min-h-11 text-xs font-semibold underline" onClick={() => go(`un-${b.id}`, { type: "unblock", player: b.id })}>Unblock</button></p>)}
          </div>
        )}
      </Card>
    </div>
  );
}
