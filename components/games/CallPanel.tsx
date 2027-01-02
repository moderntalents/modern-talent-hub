"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { AskGuardian } from "@/components/games/AskGuardian";
import { useCall, type Peer } from "@/components/games/useCall";
import type { Answer, Wire } from "@/components/games/useRoom";
import type { RoomView } from "@/lib/games/rules";

const LINK_WORDS = { connecting: "Connecting…", connected: "Connected", reconnecting: "Reconnecting…", failed: "Not connected" } as const;

function Tile({ name, stream, camera, muted, self, status, onRetry }: { name: string; stream: MediaStream | null; camera: boolean; muted: boolean; self?: boolean; status: string; onRetry?: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current;
    if (!el || el.srcObject === stream) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => {});
  }, [stream]);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#26303a]">
        {/* The element also carries the sound, so it stays even when there is no picture. Your own sound is never played back. */}
        <video ref={video} autoPlay playsInline muted={self} className={`h-full w-full object-cover ${self ? "-scale-x-100" : ""} ${camera ? "" : "invisible"}`} />
        {!camera && <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center text-3xl">{muted ? "🔇" : "🎙️"}</span>}
        {muted && camera && <span aria-hidden="true" className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-sm">🔇</span>}
      </div>
      <p className="truncate text-xs font-semibold">{name}<span className="sr-only">{camera ? ", camera on" : ", camera off"}</span>{muted && <span className="font-normal text-ink-faint"> · muted</span>}</p>
      <p role="status" className={`text-xs ${status === LINK_WORDS.connected ? "text-[var(--success-text)]" : status === LINK_WORDS.failed ? "text-[var(--danger-text)]" : "text-ink-faint"}`}>{status}</p>
      {onRetry && <button type="button" onClick={onRetry} className="min-h-11 text-left text-xs font-semibold text-brand-cyan-deep underline">Try again</button>}
    </div>
  );
}

export function CallPanel({ view, ask, wire }: { view: RoomView; ask: (body: object) => Promise<Answer>; wire: Wire }) {
  const call = useCall(view, ask, wire);
  const [asking, setAsking] = useState(false); // the short explanation before a device is ever asked for
  const { right, members } = view.call;
  const join = async (camera: boolean) => {
    await call.join(camera);
    setAsking(false);
  };
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? "Player";
  const others = view.players.filter((p) => !p.left && p.seat !== view.me);

  if (!call.inCall) {
    const waiting = members.length > 0;
    if (right === "off" && !waiting) return null;
    return (
      <Card className={`flex flex-col gap-2 ${waiting && (right === "audio" || right === "video") ? "border-brand-cyan-deep" : ""}`}>
        <h2 className="font-head text-sm font-bold">📞 Call <span className="font-body text-xs font-normal text-ink-faint">(only if you want to)</span></h2>
        {call.note && <p role="alert" className="text-sm text-[var(--danger-text)]">{call.note}</p>}
        {waiting && <p role="status" className="text-sm font-semibold">{members.map((m) => nameOf(m.id)).join(", ")} {members.length === 1 ? "is" : "are"} in a call.</p>}
        {right === "off" && <p className="text-sm text-ink-soft">Calls are switched off at the moment.</p>}
        {right === "stopped" && <p className="text-sm text-ink-soft">An administrator has stopped calls on your account. You can still play.</p>}
        {(right === "ask" || right === "asked" || right === "declined") && <AskGuardian right={right} />}
        {(right === "audio" || right === "video") && (others.length === 0 ? <p className="text-sm text-ink-soft">You can start a call when someone has joined the room.</p> : asking ? (
          <>
            <ul className="ml-4 list-disc text-sm text-ink-soft">
              <li>Only players in this room can join. Nothing is recorded.</li>
              <li>Your device will ask to use your microphone{right === "video" ? " (and camera, if you choose video)" : ""}.</li>
              <li>Never share your phone number, address, school or passwords.</li>
              <li>The call goes straight to the other player&apos;s device, so that device can see your internet (IP) address.</li>
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button compact loading={call.busy} onClick={() => join(false)}>🎙️ {waiting ? "Join" : "Start"} audio call</Button>
              {right === "video" && <Button compact loading={call.busy} onClick={() => join(true)}>🎥 {waiting ? "Join" : "Start"} video call</Button>}
              <Button compact variant="outline" onClick={() => setAsking(false)}>Not now</Button>
            </div>
            {right === "audio" && <p className="text-xs text-ink-faint">Your parent or guardian allowed voice calls only.</p>}
          </>
        ) : <div><Button compact variant={waiting ? "primary" : "outline"} onClick={() => setAsking(true)}>{waiting ? "Join the call" : "Start a call"}</Button></div>)}
      </Card>
    );
  }

  const status = (p: Peer) => LINK_WORDS[p.link];
  const failed = call.others.some((p) => p.link === "failed");
  return (
    <Card className="flex flex-col gap-3 border-brand-cyan-deep">
      <h2 className="font-head text-sm font-bold">📞 You are in a call</h2>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-2">
        <Tile self name="You" stream={call.own} camera={call.camera} muted={call.muted} status={call.muted ? "Microphone off" : "Microphone on"} />
        {call.others.map((p) => <Tile key={p.session} name={nameOf(p.id)} stream={p.stream} camera={p.camera && p.link === "connected"} muted={p.muted} status={status(p)} onRetry={p.link === "failed" ? () => call.retry(p.session) : undefined} />)}
      </div>
      {call.others.length === 0 && <p role="status" className="text-sm text-ink-soft">Waiting for someone to join the call…</p>}
      {failed && <p role="alert" className="text-sm text-ink-soft">The two devices couldn&apos;t reach each other. Some mobile networks don&apos;t allow direct calls: Wi-Fi often works. Your game goes on as normal.</p>}
      {call.note && <p role="alert" className="text-sm text-[var(--danger-text)]">{call.note}</p>}
      <div className="flex flex-wrap gap-2">
        <Button compact variant="outline" aria-pressed={call.muted} onClick={call.mute}>{call.muted ? "🎙️ Unmute" : "🔇 Mute"}</Button>
        {right === "video" && <Button compact variant="outline" aria-pressed={call.camera} loading={call.busy} onClick={call.switchCamera}>{call.camera ? "Camera off" : "🎥 Camera on"}</Button>}
        <Button compact variant="danger" onClick={call.leave}>End call</Button>
      </div>
    </Card>
  );
}
