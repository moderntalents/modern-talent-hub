"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CallMember, RoomView } from "@/lib/games/rules";
import type { Answer, Wire } from "@/components/games/useRoom";

// Voice and video between the players of one room. Sound and pictures go straight from device to device (WebRTC): no
// paid service and no recording. Our server only passes the short messages that let the devices find each other, and only
// between players in the same call. Two free public "STUN" helpers tell a device its own internet address. There is no
// relay, because relays cost money, so on some mobile networks a call can't connect; the game goes on regardless.

const HELPERS: RTCConfiguration = { iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }] };
const PICTURE: MediaTrackConstraints = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 20 }, facingMode: "user" };
const SOUND: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
/** Small enough to leave room for the game on a slow connection. */
const MOST_BITS = { audio: 32_000, video: 180_000 };
const TOO_LONG = 20_000;

export type Link = "connecting" | "connected" | "reconnecting" | "failed";
export interface Peer { session: string; id: string; link: Link; stream: MediaStream; muted: boolean; camera: boolean }
interface Connection {
  pc: RTCPeerConnection;
  stream: MediaStream;
  link: Link;
  offers: boolean;
  /** Messages are handled one at a time, in order. */
  queue: Promise<void>;
  waiting: RTCIceCandidateInit[];
  found: RTCIceCandidateInit[];
  timer?: ReturnType<typeof setTimeout>;
  slow?: ReturnType<typeof setTimeout>;
  restarts: number;
  /** The other device ended the call or closed the page. Known at once, even if the server hears of it later. */
  gone: boolean;
  lostAt: number;
}

const deviceProblem = (err: unknown, what: "microphone" | "camera"): string => {
  const name = err instanceof Error ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return `Your ${what} is blocked. Allow it for this site in your browser's settings, then try again. You can go on playing without it.`;
  if (name === "NotFoundError" || name === "OverconstrainedError") return `We couldn't find a ${what} on this device. You can go on playing without it.`;
  if (name === "NotReadableError") return `Another app is using your ${what}. Close it and try again.`;
  return `Your ${what} couldn't be started. You can go on playing without it.`;
};

export function useCall(view: RoomView, ask: (body: object) => Promise<Answer>, wire: Wire) {
  const [me, setMe] = useState<string | null>(null); // this device's place in the call
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [camera, setCamera] = useState(false);
  const [own, setOwn] = useState<MediaStream | null>(null);
  const [links, setLinks] = useState<Record<string, { link: Link; stream: MediaStream; gone: boolean }>>({});
  const peers = useRef(new Map<string, Connection>());
  const tracks = useRef<{ audio: MediaStreamTrack | null; video: MediaStreamTrack | null }>({ audio: null, video: null });
  const alive = useRef(true);
  const members = view.call.members;

  const publish = useCallback(() => setLinks(Object.fromEntries([...peers.current].map(([id, c]) => [id, { link: c.link, stream: c.stream, gone: c.gone }]))), []);
  const drop = useCallback((id: string) => {
    const c = peers.current.get(id);
    if (!c) return;
    clearTimeout(c.timer);
    clearTimeout(c.slow);
    c.gone = true; // so that closing our own side isn't taken for theirs
    c.pc.onconnectionstatechange = c.pc.onicecandidate = c.pc.ontrack = null;
    c.pc.close();
    peers.current.delete(id);
  }, []);

  /** Ends everything on this device. */
  const close = useCallback((why: string | null) => {
    for (const id of [...peers.current.keys()]) drop(id);
    tracks.current.audio?.stop();
    tracks.current.video?.stop();
    tracks.current.audio = tracks.current.video = null;
    wire.setPlace(null);
    setMe(null);
    setOwn(null);
    setMuted(false);
    setCamera(false);
    setLinks({});
    setNote(why);
  }, [drop, wire]);

  const send = useCallback((to: string, data: object) => void ask({ type: "signal", to, data }), [ask]);

  const offer = useCallback(async (id: string, c: Connection, restart = false) => {
    await c.pc.setLocalDescription(await c.pc.createOffer({ iceRestart: restart }));
    send(id, { description: { type: c.pc.localDescription!.type, sdp: c.pc.localDescription!.sdp } });
  }, [send]);

  const connect = useCallback((id: string): Connection => {
    const pc = new RTCPeerConnection(HELPERS);
    // One of the two makes the offer: the one whose number comes first. So both never offer at once.
    const c: Connection = { pc, stream: new MediaStream(), link: "connecting", offers: wire.place()! < id, queue: Promise.resolve(), waiting: [], found: [], restarts: 0, gone: false, lostAt: 0 };
    peers.current.set(id, c);
    const late = () => {
      clearTimeout(c.slow);
      c.slow = setTimeout(() => {
        if (pc.connectionState === "connected") return;
        c.link = "failed";
        publish();
      }, TOO_LONG);
    };
    late();
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) c.found.push(candidate.toJSON());
      clearTimeout(c.timer);
      const go = () => c.found.length && send(id, { candidates: c.found.splice(0) });
      if (candidate) c.timer = setTimeout(go, 250);
      else go();
    };
    pc.ontrack = ({ track }) => {
      if (!c.stream.getTracks().includes(track)) c.stream.addTrack(track);
      publish();
    };
    // Nothing is ever sent on this line. It closes the moment the other device hangs up or closes the page; a lost
    // connection doesn't close it until much later, and that is shown as "Reconnecting".
    const line = pc.createDataChannel("here", { negotiated: true, id: 0 });
    line.onclose = () => {
      if (c.gone || (c.lostAt && Date.now() - c.lostAt > 3000)) return;
      c.gone = true;
      clearTimeout(c.slow);
      publish();
    };
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === "connected") c.lostAt = 0;
      else if (!c.lostAt) c.lostAt = Date.now();
      if (state === "connected") {
        c.link = "connected";
        c.restarts = 0;
        clearTimeout(c.slow);
      } else if (state === "disconnected") {
        c.link = "reconnecting";
        late();
      } else if (state === "failed") {
        if (c.restarts < 2) {
          c.restarts++;
          c.link = "reconnecting";
          late();
          if (c.offers && !c.gone) void offer(id, c, true).catch(() => {});
        } else c.link = "failed";
      }
      publish();
    };
    if (c.offers) {
      for (const kind of ["audio", "video"] as const) {
        pc.addTransceiver(tracks.current[kind] ?? kind, { direction: "sendrecv", sendEncodings: [{ maxBitrate: MOST_BITS[kind] }] });
      }
      c.queue = c.queue.then(() => offer(id, c)).catch((err) => console.error("[games] offer failed:", err));
    }
    publish();
    return c;
  }, [offer, publish, send, wire]);

  const receive = useCallback(async (id: string, c: Connection, data: { description?: RTCSessionDescriptionInit; candidates?: RTCIceCandidateInit[]; again?: boolean }) => {
    const { pc } = c;
    if (data.again && c.offers) return offer(id, c, true); // the other side pressed "Try again"
    if (data.description) {
      await pc.setRemoteDescription(data.description);
      for (const x of c.waiting.splice(0)) await pc.addIceCandidate(x).catch(() => {});
      if (data.description.type === "offer") {
        // The offer always has sound first and picture second. Both stay open, so turning the camera on later needs no
        // new agreement between the devices.
        for (const [i, kind] of (["audio", "video"] as const).entries()) {
          const t = pc.getTransceivers()[i];
          if (!t) continue;
          t.direction = "sendrecv";
          await t.sender.replaceTrack(tracks.current[kind]);
          const p = t.sender.getParameters();
          if (p.encodings?.[0]) {
            p.encodings[0].maxBitrate = MOST_BITS[kind];
            await t.sender.setParameters(p).catch(() => {});
          }
        }
        await pc.setLocalDescription(await pc.createAnswer());
        send(id, { description: { type: pc.localDescription!.type, sdp: pc.localDescription!.sdp } });
      }
    }
    for (const x of data.candidates ?? []) {
      if (pc.remoteDescription) await pc.addIceCandidate(x).catch(() => {});
      else c.waiting.push(x);
    }
  }, [offer, send]);

  useEffect(() => {
    wire.listen((signals) => {
      if (!wire.place()) return;
      for (const s of signals) {
        const c = peers.current.get(s.from) ?? connect(s.from);
        c.queue = c.queue.then(() => receive(s.from, c, s.data as object)).catch((err) => console.error("[games] call message failed:", err));
      }
    });
  }, [connect, receive, wire]);

  // People joining and leaving, as the server sees it.
  const here = useRef(false);
  useEffect(() => {
    if (!me) {
      here.current = false;
      return;
    }
    const listed = members.some((m) => m.session === me);
    // The server took this device out: an administrator, a parent's answer, or the same person on another device.
    const sync = setTimeout(() => {
      if (listed) here.current = true;
      else if (here.current) return close("You are no longer in the call.");
      for (const m of members) if (m.session !== me && !peers.current.has(m.session)) connect(m.session);
      for (const id of [...peers.current.keys()]) if (!members.some((m) => m.session === id)) { drop(id); publish(); }
    }, 0);
    return () => clearTimeout(sync);
  }, [me, members, connect, drop, close, publish]);

  const join = useCallback(async (withCamera: boolean) => {
    setNote(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") return setNote("This browser can't make calls. You can go on playing without one.");
    setBusy(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: SOUND });
      } catch (err) {
        return setNote(deviceProblem(err, "microphone"));
      }
      tracks.current.audio = stream.getAudioTracks()[0];
      let problem: string | null = null;
      if (withCamera) {
        try {
          const picture = await navigator.mediaDevices.getUserMedia({ video: PICTURE });
          tracks.current.video = picture.getVideoTracks()[0];
          stream.addTrack(tracks.current.video);
        } catch (err) {
          problem = deviceProblem(err, "camera");
        }
      }
      if (!alive.current) return [tracks.current.audio, tracks.current.video].forEach((t) => t?.stop()); // left the page while the browser was asking
      const id = crypto.randomUUID();
      wire.setPlace(id);
      const answer = await ask({ type: "call_join", camera: !!tracks.current.video });
      if (!answer.ok) return close(answer.message ?? "The call couldn't be started.");
      setOwn(stream);
      setCamera(!!tracks.current.video);
      setMe(id);
      setNote(problem && `${problem} You joined with sound only.`);
    } finally {
      setBusy(false);
    }
  }, [ask, close, wire]);

  const leave = useCallback(async () => {
    if (!wire.place()) return;
    await Promise.race([ask({ type: "call_leave" }), new Promise((r) => setTimeout(r, 1500))]);
    close(null);
  }, [ask, close, wire]);

  const mute = useCallback(() => {
    const next = !muted;
    if (tracks.current.audio) tracks.current.audio.enabled = !next;
    setMuted(next);
    void ask({ type: "call_update", muted: next, camera });
  }, [ask, camera, muted]);

  /** Camera on or off: switches between a voice and a video call without interrupting it. */
  const switchCamera = useCallback(async () => {
    setNote(null);
    setBusy(true);
    try {
      let track: MediaStreamTrack | null = null;
      if (!camera) {
        try {
          track = (await navigator.mediaDevices.getUserMedia({ video: PICTURE })).getVideoTracks()[0];
        } catch (err) {
          return setNote(deviceProblem(err, "camera"));
        }
        const answer = await ask({ type: "call_update", muted, camera: true });
        if (!answer.ok) {
          track.stop();
          return setNote(answer.message ?? "Your camera couldn't be started.");
        }
      }
      tracks.current.video?.stop(); // the camera's light goes off
      tracks.current.video = track;
      for (const c of peers.current.values()) await c.pc.getTransceivers()[1]?.sender.replaceTrack(track).catch(() => {});
      setOwn(new MediaStream([tracks.current.audio, track].filter((t): t is MediaStreamTrack => !!t)));
      setCamera(!!track);
      if (!track) void ask({ type: "call_update", muted, camera: false });
    } finally {
      setBusy(false);
    }
  }, [ask, camera, muted]);

  const retry = useCallback((id: string) => {
    const c = peers.current.get(id);
    if (!c) return;
    c.restarts = 0;
    c.link = "connecting";
    clearTimeout(c.slow);
    c.slow = setTimeout(() => {
      if (c.pc.connectionState !== "connected") {
        c.link = "failed";
        publish();
      }
    }, TOO_LONG);
    publish();
    if (c.offers) void offer(id, c, true).catch(() => {});
    else send(id, { again: true });
  }, [offer, publish, send]);

  // Leaving the page ends the call, also when the page is closed suddenly.
  const roomId = view.id;
  useEffect(() => {
    alive.current = true;
    const gone = () => {
      if (wire.place()) navigator.sendBeacon(`/api/games/${roomId}`, JSON.stringify({ type: "call_leave", session: wire.place() }));
    };
    window.addEventListener("pagehide", gone);
    const open = peers.current;
    const mine = tracks.current;
    return () => {
      alive.current = false;
      window.removeEventListener("pagehide", gone);
      gone();
      for (const c of open.values()) c.pc.close();
      open.clear();
      mine.audio?.stop();
      mine.video?.stop();
    };
  }, [roomId, wire]);

  const others: Peer[] = members.filter((m: CallMember) => m.session !== me && !links[m.session]?.gone).map((m) => ({
    session: m.session, id: m.id, muted: m.muted, camera: m.camera, link: links[m.session]?.link ?? "connecting", stream: links[m.session]?.stream ?? EMPTY,
  }));
  return { inCall: me !== null, busy, note, muted, camera, own, others, join, leave, mute, switchCamera, retry };
}
const EMPTY = typeof MediaStream === "undefined" ? (null as unknown as MediaStream) : new MediaStream();
