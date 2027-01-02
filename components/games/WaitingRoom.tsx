"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge, Card } from "@/components/ui/Card";
import type { Answer } from "@/components/games/useRoom";
import { CLOCKS, isClock } from "@/lib/games/referee";
import { GAMES, LUDO_COLOURS, type RoomView } from "@/lib/games/rules";

export function WaitingRoom({ view, ask }: { view: RoomView; ask: (body: object) => Promise<Answer> }) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const run = async (name: string, body: object, after?: (a: Answer) => void) => {
    setBusy(name);
    setMessage(null);
    const a = await ask(body);
    setBusy(null);
    if (a.ok) after?.(a);
    else setMessage(a.message ?? "Please try again.");
  };
  const text = `Play ${GAMES[view.game].name} with me on Modern Talent Hub:`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!);
      setMessage("Link copied. Send it to your friend.");
    } catch {
      setMessage("Press and hold the link to copy it.");
    }
  };
  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ text, url: link! });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return; // they closed the share menu
    }
    await copy();
  };
  const full = view.players.length >= view.max_players;
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <h2 className="font-head text-base font-bold">Players ({view.players.length} of {view.max_players})</h2>
        <ul className="flex flex-col gap-2">
          {view.players.map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <span aria-hidden="true" className="h-4 w-4 rounded-full border border-line" style={{ background: view.game === "ludo" ? LUDO_COLOURS[p.seat].main : p.seat === 0 ? "#fff" : "#26303a" }} />
              <span className="font-semibold">{p.name}{p.seat === view.me && " (you)"}</span>
              {p.host && <Badge>Opened the room</Badge>}
              <span className={p.online ? "text-[var(--success-text)]" : "text-ink-faint"}>{p.online ? "Here" : "Away"}</span>
            </li>
          ))}
        </ul>
        {view.game === "chess" && isClock(view.options.clock) && <p className="text-sm text-ink-soft">⏱️ {CLOCKS[view.options.clock].label}</p>}
        {view.host
          ? <Button disabled={view.players.length < 2} loading={busy === "start"} onClick={() => run("start", { type: "start" })}>{view.players.length < 2 ? "Waiting for a friend…" : "Start the game"}</Button>
          : <p role="status" className="text-sm font-semibold">Waiting for the host to start the game…</p>}
      </Card>
      {!full && (
        <Card className="flex flex-col gap-3">
          <h2 className="font-head text-base font-bold">Invite a friend</h2>
          <p className="text-sm text-ink-soft">Send a private link to someone you know. It works for 24 hours, opens only this room, and doesn&apos;t show your name. Your friend signs in with their own student account.</p>
          {link ? (
            <>
              <p className="select-all break-all rounded-xl bg-surface-2 p-3 text-sm">{link}</p>
              <div className="flex flex-wrap gap-2">
                <Button compact onClick={share}>Share the link</Button>
                <Button compact variant="outline" onClick={copy}>Copy</Button>
                <Button compact variant="outline" loading={busy === "cancel"} onClick={() => run("cancel", { type: "cancel_links" }, () => { setLink(null); setMessage("All links to this room are cancelled."); })}>Cancel the links</Button>
              </div>
            </>
          ) : <div><Button loading={busy === "invite"} onClick={() => run("invite", { type: "invite" }, (a) => setLink(`${window.location.origin}/game/${a.token}`))}>Get a private link</Button></div>}
          <p className="text-xs text-ink-faint">Only share it with people you know, never in public. Adults and under-18s play in separate rooms.</p>
        </Card>
      )}
      {message && <p role="status" className="text-sm font-medium">{message}</p>}
    </div>
  );
}
