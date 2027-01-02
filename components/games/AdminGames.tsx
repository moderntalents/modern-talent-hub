"use client";

import { Note } from "@/components/hubs/Note";
import { useAction } from "@/components/revision/manage/useAction";
import { Button } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/Card";
import { closeGameRoom, resolveGameReport, restrictPlayer, saveGameSettings } from "@/lib/games/actions";
import { GAMES, REPORT_REASONS, type AdminView } from "@/lib/games/rules";
import { formatSchedule } from "@/lib/live/status";

const EVENTS: Record<string, string> = {
  games_stopped: "stopped games for", games_allowed: "allowed games again for", calls_stopped: "stopped calls for", calls_allowed: "allowed calls again for",
  report_closed: "closed a report about", room_closed: "closed a room",
};

export function AdminGames({ data }: { data: AdminView }) {
  const { run, pending, message } = useAction();
  const s = data.settings;
  const switches = [
    { on: s.games_on, title: "Games", text: "When off, students can't open, join or go on with games.", flip: () => saveGameSettings(!s.games_on, s.calls_on, s.minors_calls_on) },
    { on: s.calls_on, title: "Voice and video calls", text: "When off, every call ends at once. Games go on.", flip: () => saveGameSettings(s.games_on, !s.calls_on, s.minors_calls_on) },
    { on: s.minors_calls_on, title: "Calls for under-18s", text: "Even when on, each under-18 also needs their own parent or guardian's yes by email.", flip: () => saveGameSettings(s.games_on, s.calls_on, !s.minors_calls_on) },
  ];
  const heading = "font-head text-lg font-extrabold";
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Note message={message} />
      <section className="flex flex-col gap-3">
        <h2 className={heading}>Reports ({data.reports.length})</h2>
        {data.reports.length === 0 && <p className="text-sm text-ink-faint">No reports waiting.</p>}
        {data.reports.map((r) => (
          <Card key={r.id} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="danger">{REPORT_REASONS[r.reason]}</Badge>
              {r.in_call && <Badge tone="warning">During a call</Badge>}
              {r.minor && <Badge>Under 18</Badge>}
            </div>
            <p className="text-sm"><strong>{r.reported}</strong> was reported by {r.reporter} in {GAMES[r.game].name}, {formatSchedule(r.at)}.{r.before > 0 && ` Reported ${r.before} ${r.before === 1 ? "time" : "times"} before.`}</p>
            {r.details && <p className="text-sm text-ink-soft break-words">“{r.details}”</p>}
            <div className="flex flex-wrap gap-2">
              <Button compact variant="outline" disabled={pending} onClick={() => run(() => resolveGameReport(r.id, "no_action"), "Closed.")}>Nothing wrong</Button>
              <Button compact disabled={pending} onClick={() => run(() => resolveGameReport(r.id, "calls_stopped"), `${r.reported} can't join calls any more.`)}>Stop their calls</Button>
              <Button compact variant="danger" disabled={pending} onClick={() => run(() => resolveGameReport(r.id, "games_stopped"), `${r.reported} can't play any more.`)}>Stop their games</Button>
            </div>
          </Card>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className={heading}>Switches</h2>
        {switches.map((x) => (
          <Card key={x.title} className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-semibold">{x.title}: {x.on ? "on" : "off"}</p>
              <p className="text-xs text-ink-faint">{x.text}</p>
            </div>
            <Button compact variant={x.on ? "outline" : "primary"} disabled={pending} onClick={() => run(x.flip, `${x.title}: ${x.on ? "off" : "on"}.`)}>Turn {x.on ? "off" : "on"}</Button>
          </Card>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className={heading}>Students with a limit ({data.restricted.length})</h2>
        {data.restricted.length === 0 && <p className="text-sm text-ink-faint">Nobody.</p>}
        {data.restricted.map((p) => (
          <Card key={p.id} className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 basis-40 font-semibold">{p.name}</p>
            {p.games && <Button compact variant="outline" disabled={pending} onClick={() => run(() => restrictPlayer(p.id, "games", false), `${p.name} may play again.`)}>Allow games again</Button>}
            {p.calls && <Button compact variant="outline" disabled={pending} onClick={() => run(() => restrictPlayer(p.id, "calls", false), `${p.name} may join calls again.`)}>Allow calls again</Button>}
          </Card>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className={heading}>Rooms used today ({data.rooms.length})</h2>
        <p className="text-sm text-ink-faint">{data.played} {data.played === 1 ? "game has" : "games have"} been finished so far. You can&apos;t listen to calls, and neither can we.</p>
        {data.rooms.map((r) => (
          <Card key={r.id} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{GAMES[r.game].icon} {GAMES[r.game].name}</p>
              <Badge>{r.status}</Badge>
              <Badge>{r.adults ? "Adults" : "Under 18"}</Badge>
              {r.call > 0 && <Badge tone="warning">{r.call} in a call</Badge>}
              <span className="text-xs text-ink-faint">{formatSchedule(r.at)}</span>
            </div>
            {r.players.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 basis-40">{p.name}</span>
                <button type="button" disabled={pending} className="min-h-11 px-1 text-xs font-semibold underline" onClick={() => run(() => restrictPlayer(p.id, "calls", true), `${p.name} can't join calls any more.`)}>Stop calls</button>
                <button type="button" disabled={pending} className="min-h-11 px-1 text-xs font-semibold underline" onClick={() => run(() => restrictPlayer(p.id, "games", true), `${p.name} can't play any more.`)}>Stop games</button>
              </div>
            ))}
            <div><Button compact variant="danger" disabled={pending} onClick={() => run(() => closeGameRoom(r.id), "Room closed.")}>Close this room</Button></div>
          </Card>
        ))}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className={heading}>What administrators did</h2>
        {data.events.length === 0 && <p className="text-sm text-ink-faint">Nothing yet.</p>}
        <ul className="flex flex-col gap-1 text-sm text-ink-soft">{data.events.map((e, i) => <li key={i}>{formatSchedule(e.at)}: {e.by ?? "An administrator"} {EVENTS[e.action] ?? e.action} {e.about ?? ""}</li>)}</ul>
      </section>
    </div>
  );
}
