"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { nextDeadline, type MatchState } from "@/lib/games/referee";
import type { RoomView, Signal } from "@/lib/games/rules";

export type Answer = { ok: boolean; message?: string; view?: RoomView | null; token?: string; until?: string; refused?: boolean; signedOut?: boolean };

/** What a call needs from its room: this device's place in the call, and the messages the other devices sent it. */
export interface Wire { place: () => string | null; setPlace: (session: string | null) => void; listen: (hear: (s: Signal[]) => void) => void }

export async function post(path: string, body: object): Promise<Answer & { room?: string | null }> {
  try {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return await r.json();
  } catch {
    return { ok: false, message: "We couldn't reach Modern Talent Hub. Check your internet and try again." };
  }
}

/**
 * Keeps one room on the screen up to date. The server's answer is always what is shown. Supabase sends an empty "look
 * again" notice when something changes; if that isn't working, it simply asks more often. Either way a lost connection
 * heals by itself, because every answer holds the whole game.
 */
export function useRoom(room: string, first: RoomView) {
  const [view, setView] = useState(first);
  const [online, setOnline] = useState(true);
  const [stopped, setStopped] = useState<string | null>(null);
  const [offset, setOffset] = useState<number | null>(null); // server time minus this device's time
  const session = useRef<string | null>(null);
  const lastSignal = useRef(0);
  const onSignals = useRef<(s: Signal[]) => void>(() => {});
  const order = useRef({ sent: 0, shown: 0 });
  const latest = useRef(first);
  const changedAt = useRef(0); // when something last happened in the room
  const path = `/api/games/${room}`;

  /** Shows an answer, unless a newer one is on the screen already. */
  const show = useCallback((n: number, next: RoomView) => {
    const fresh = next.call.signals.filter((s) => s.id > lastSignal.current);
    if (fresh.length) {
      lastSignal.current = fresh[fresh.length - 1].id;
      onSignals.current(fresh);
    }
    if (n < order.current.shown || next.version < latest.current.version) return;
    order.current.shown = n;
    if (next.version !== latest.current.version || !changedAt.current) changedAt.current = Date.now();
    latest.current = next;
    setOffset(next.now - Date.now());
    setView(next);
  }, []);

  const query = () => (session.current ? `?session=${session.current}&after=${lastSignal.current}` : "");
  const refresh = useCallback(async () => {
    const n = ++order.current.sent;
    try {
      const r = await fetch(path + query(), { cache: "no-store" });
      const answer = (await r.json()) as Answer;
      if (answer.ok && answer.view) {
        setOnline(true);
        show(n, answer.view);
      } else if (answer.refused || answer.signedOut) setStopped(answer.message ?? "You are not in this room.");
      else setOnline(false);
    } catch {
      setOnline(false);
    }
  }, [path, show]);

  const ask = useCallback(async (body: object): Promise<Answer> => {
    const n = ++order.current.sent;
    const answer = await post(path, { ...body, session: session.current ?? undefined, after: lastSignal.current });
    if (answer.ok && answer.view) {
      setOnline(true);
      show(n, answer.view);
    } else if (!answer.ok) void refresh();
    return answer;
  }, [path, show, refresh]);

  // The "look again" notices.
  const [live, setLive] = useState(false);
  useEffect(() => {
    const supabase = createClient();
    let gone = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let soon: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      try {
        await supabase.realtime.setAuth(); // the room's notices are only for its players
        if (gone) return;
        channel = supabase.channel(`game:${room}`, { config: { private: true } })
          .on("broadcast", { event: "changed" }, () => {
            clearTimeout(soon);
            soon = setTimeout(refresh, 60); // several notices at once need one look
          })
          .subscribe((status) => {
            if (gone) return;
            setLive(status === "SUBSCRIBED");
            if (status === "SUBSCRIBED") void refresh(); // anything missed meanwhile
          });
      } catch {
        setLive(false);
      }
    })();
    return () => {
      gone = true;
      clearTimeout(soon);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [room, refresh]);

  // Asking by itself: seldom when notices arrive, often when they don't, and at the moment someone's time runs out.
  // Every question costs the website a little of its free allowance, so a room where nothing happens asks less and less.
  const over = stopped !== null || view.status === "closed";
  useEffect(() => {
    if (over) return;
    let timer: ReturnType<typeof setTimeout>;
    const pause = () => {
      const quiet = Date.now() - changedAt.current;
      if (live && online) return view.status !== "playing" && quiet > 300_000 && !session.current ? 60_000 : 15_000;
      return quiet > 300_000 && view.status !== "playing" ? 15_000 : quiet > 60_000 ? 5000 : 2500;
    };
    const again = () => {
      const due = view.status === "playing" && view.state && offset !== null ? nextDeadline(view.state as unknown as MatchState) - (Date.now() + offset) + 300 : Infinity;
      timer = setTimeout(async () => {
        await refresh();
        again();
      }, Math.max(400, Math.min(pause(), due)));
    };
    again();
    const back = () => document.visibilityState === "visible" && void refresh();
    const lost = () => setOnline(false);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    window.addEventListener("offline", lost);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
      window.removeEventListener("offline", lost);
    };
  }, [view.version, view.status, view.state, offset, live, online, over, refresh]);

  const [wire] = useState<Wire>(() => ({
    place: () => session.current,
    setPlace: (id) => { session.current = id; },
    listen: (hear) => { onSignals.current = hear; },
  }));
  return { view, online, live, stopped, offset, ask, refresh, wire };
}

/** The server's time, for clocks: ticks while `running`. Null until the first answer, so that pages match when they load. */
export function useServerNow(offset: number | null, running: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (offset === null) return;
    const tick = () => setNow(Date.now() + offset);
    const first = setTimeout(tick, 0);
    const timer = running ? setInterval(tick, 250) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [offset, running]);
  return now;
}
