"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type Hls from "hls.js";
import { formatVideoTime, qualityOptions, type QualityOption } from "@/lib/video";
import { isNativeApp } from "@/lib/native";
import type { VideoStream } from "@/lib/video-streams";

// The player for uploaded lesson and activity videos. With a stream it offers the qualities that really exist and
// an automatic one; without (or if the stream fails) it plays the uploaded file, which has a single quality.

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const HIDE_AFTER_MS = 3000;
// A small video may be enlarged this much in fullscreen; beyond that it only gets blurrier.
const MAX_ENLARGE = 2;

type IPhoneVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type Panel = "main" | "quality" | "speed" | null;
type Size = { width: number; height: number };

const ICONS = {
  play: "M8 5.1v13.8a.9.9 0 0 0 1.4.75l10.4-6.9a.9.9 0 0 0 0-1.5L9.4 4.35A.9.9 0 0 0 8 5.1Z",
  pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
  replay: "M12 5V1.8L7 6l5 4.2V7a5.5 5.5 0 1 1-5.5 5.5h-2A7.5 7.5 0 1 0 12 5Z",
  sound: "M4 9v6h4l5 4.5v-15L8 9H4Zm11.5-1.4v8.8a4.7 4.7 0 0 0 0-8.8Zm0-3.6v2a7 7 0 0 1 0 12v2a9 9 0 0 0 0-16Z",
  muted: "M4 9v6h4l5 4.5v-15L8 9H4Zm17.3.1-1.4-1.4-2.4 2.4-2.4-2.4-1.4 1.4 2.4 2.4-2.4 2.4 1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4-2.4-2.4 2.4-2.4Z",
  settings:
    "M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5H9L8.7 6a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4L4.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.3 2.5h6l.3-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4-2-1.6ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z",
  pip: "M3 5h18v14H3V5Zm2 2v10h14V7H5Zm7 5h6v4h-6v-4Z",
  full: "M4 4h6v2H6v4H4V4Zm10 0h6v6h-2V6h-4V4ZM4 14h2v4h4v2H4v-6Zm14 0h2v6h-6v-2h4v-4Z",
  exitFull: "M8 4h2v6H4V8h4V4Zm6 0h2v4h4v2h-6V4ZM4 14h6v6H8v-4H4v-2Zm10 0h6v2h-4v4h-2v-6Z",
};

function Icon({ name, className = "h-6 w-6" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d={ICONS[name]} />
    </svg>
  );
}

const CONTROL =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white";

export function VideoPlayer({ src, title, stream }: { src: string; title: string; stream?: VideoStream }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Where to carry on (and whether to play) after swapping the stream for the original.
  const resumeRef = useRef<{ time: number; play: boolean } | null>(null);
  const startedRef = useRef(false);

  const [useOriginal, setUseOriginal] = useState(!stream);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(stream?.duration ?? 0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [showControls, setShowControls] = useState(true);
  const [panel, setPanel] = useState<Panel>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [canPip, setCanPip] = useState(false);
  const [qualities, setQualities] = useState<QualityOption[]>([]);
  const [chosen, setChosen] = useState(-1); // -1 is Auto
  const [playingLevel, setPlayingLevel] = useState(-1);
  const [size, setSize] = useState<Size | null>(
    stream?.width && stream.height ? { width: stream.width, height: stream.height } : null,
  );

  const streamUrl = useOriginal ? null : (stream?.hls ?? null);
  const sourceWidth = stream?.width ?? null;
  const sourceHeight = stream?.height ?? null;

  const fallBack = useCallback(() => {
    const video = videoRef.current;
    if (video && startedRef.current) resumeRef.current = { time: video.currentTime, play: !video.paused };
    hlsRef.current?.destroy();
    hlsRef.current = null;
    setQualities([]);
    setChosen(-1);
    setPlayingLevel(-1);
    setUseOriginal(true);
  }, []);

  // Connects the stream. Nothing but the picture and the playlist is loaded until the student presses play.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;
    let cancelled = false;

    (async () => {
      const { default: HlsPlayer } = await import("hls.js/light");
      if (cancelled) return;
      if (!HlsPlayer.isSupported()) {
        // Older iPhones play the stream themselves and choose the quality themselves.
        if (video.canPlayType("application/vnd.apple.mpegurl")) video.src = streamUrl;
        else fallBack();
        return;
      }
      const hls = new HlsPlayer({
        autoStartLoad: false,
        capLevelToPlayerSize: true, // Auto never downloads more than this screen can show
        maxBufferLength: 30,
      });
      hlsRef.current = hls;
      hls.on(HlsPlayer.Events.MANIFEST_PARSED, () =>
        setQualities(
          qualityOptions(
            hls.levels.map((l) => ({ width: l.width, height: l.height, uri: l.uri })),
            { width: sourceWidth, height: sourceHeight },
          ),
        ),
      );
      hls.on(HlsPlayer.Events.LEVEL_SWITCHED, (_event, data) => setPlayingLevel(data.level));
      let recovered = false;
      hls.on(HlsPlayer.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === HlsPlayer.ErrorTypes.MEDIA_ERROR && !recovered) {
          recovered = true;
          hls.recoverMediaError();
        } else {
          fallBack();
        }
      });
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      if (startedRef.current) hls.startLoad(); // play was pressed while this was loading
    })().catch(() => {
      if (!cancelled) fallBack();
    });

    return () => {
      cancelled = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [streamUrl, sourceWidth, sourceHeight, fallBack]);

  // The browser starts on the original as soon as the page arrives, often before this code runs, so news that was
  // missed is announced again.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || streamUrl) return;
    if (video.error) video.dispatchEvent(new Event("error"));
    else if (video.readyState >= 1) video.dispatchEvent(new Event("loadedmetadata"));
  }, [streamUrl]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === boxRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      clearTimeout(hideTimer.current);
    };
  }, []);

  // In the app the page itself fills the screen, so stop what is behind it from scrolling.
  useEffect(() => {
    if (!fullscreen || document.fullscreenElement) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [fullscreen]);

  const wake = useCallback(() => {
    setShowControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (!videoRef.current?.paused) setShowControls(false);
    }, HIDE_AFTER_MS);
  }, []);

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    if (!startedRef.current) {
      startedRef.current = true;
      setStarted(true);
      video.currentTime = 0; // the preview picture is taken from a moment into the video
      hlsRef.current?.startLoad();
    }
    setWaiting(video.readyState < 3);
    video.play().catch(() => setWaiting(false));
    wake();
  }

  function seek(to: number) {
    const video = videoRef.current;
    if (!video || !started) return;
    video.currentTime = Math.min(Math.max(to, 0), duration || 0);
    setTime(video.currentTime);
    wake();
  }

  function changeVolume(value: number) {
    const video = videoRef.current;
    if (!video) return;
    video.volume = value;
    video.muted = value === 0;
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted && video.volume === 0) video.volume = 1;
    video.muted = !video.muted;
  }

  function changeSpeed(value: number) {
    if (videoRef.current) videoRef.current.playbackRate = value;
    setSpeed(value);
    setPanel(null);
  }

  function changeQuality(level: number) {
    // Takes effect from the next piece of video, without a pause.
    if (hlsRef.current) hlsRef.current.nextLevel = level;
    setChosen(level);
    setPanel(null);
  }

  async function toggleFullscreen() {
    const box = boxRef.current;
    const video = videoRef.current as IPhoneVideo | null;
    if (!box || !video) return;
    if (fullscreen) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      else setFullscreen(false);
      return;
    }
    // The Android app has no browser fullscreen, so there the player covers the whole app.
    if (!isNativeApp() && box.requestFullscreen) {
      try {
        // Some in-app browsers never answer, which would leave a button that does nothing.
        await Promise.race([
          box.requestFullscreen(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("no answer")), 1000)),
        ]);
        if (size && size.width > size.height) {
          const orientation = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
          await orientation.lock?.("landscape").catch(() => {});
        }
        return;
      } catch {
        // Refused or ignored: cover the page instead.
      }
    } else if (video.webkitEnterFullscreen) {
      video.webkitEnterFullscreen(); // iPhones allow only their own fullscreen player
      return;
    }
    setFullscreen(true);
  }

  async function togglePip() {
    if (document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
    else await videoRef.current?.requestPictureInPicture().catch(() => {});
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      if (panel) setPanel(null);
      else if (fullscreen && !document.fullscreenElement) setFullscreen(false);
      return;
    }
    const target = e.target as HTMLElement;
    const onSlider = target.tagName === "INPUT";
    const onButton = target.tagName === "BUTTON";
    const video = videoRef.current;
    if (!video) return;
    const actions: Record<string, (() => void) | undefined> = {
      " ": onButton ? undefined : togglePlay,
      k: togglePlay,
      ArrowLeft: onSlider ? undefined : () => seek(video.currentTime - 5),
      ArrowRight: onSlider ? undefined : () => seek(video.currentTime + 5),
      f: toggleFullscreen,
      m: toggleMute,
    };
    const action = actions[e.key];
    if (!action) return;
    e.preventDefault();
    action();
    wake();
  }

  function onSurface(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if (panel) setPanel(null);
    // A first tap on a phone brings the controls back; a mouse click always plays or pauses.
    else if (e.pointerType !== "mouse" && started && !showControls) wake();
    else togglePlay();
  }

  function onLoadedMetadata() {
    const video = videoRef.current;
    if (!video) return;
    if (Number.isFinite(video.duration)) setDuration(video.duration);
    // The original's own size; a stream's size is known already and changes with the quality.
    if (video.videoWidth && !(streamUrl && size)) setSize({ width: video.videoWidth, height: video.videoHeight });
    video.playbackRate = speed;
    setCanPip(Boolean(document.pictureInPictureEnabled) && !video.disablePictureInPicture);
    const resume = resumeRef.current;
    if (resume) {
      resumeRef.current = null;
      video.currentTime = resume.time;
      if (resume.play) video.play().catch(() => {});
    } else if (!startedRef.current && !streamUrl) {
      // Shows a real picture from the video: the very first one is often black.
      video.currentTime = Math.min(1, video.duration / 10 || 0);
    }
  }

  const visible = showControls || !playing || panel !== null;
  const ratio = size ? size.width / size.height : 16 / 9;
  // Upright phone videos get a taller box, but never one that is taller than the screen.
  const boxRatio = Math.min(Math.max(ratio, 0.8), 2.4);
  const auto = qualities.find((q) => q.level === playingLevel);
  const current = qualities.find((q) => q.level === chosen);
  const progress = duration > 0 ? (time / duration) * 100 : 0;

  return (
    <figure className="flex w-full flex-col gap-2">
      <div
        ref={boxRef}
        tabIndex={0}
        role="group"
        aria-label={`Video player: ${title}`}
        onKeyDown={onKeyDown}
        onPointerMove={(e) => e.pointerType === "mouse" && wake()}
        style={fullscreen ? undefined : { aspectRatio: boxRatio }}
        className={`group flex select-none items-center justify-center overflow-hidden bg-black outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-cyan ${
          fullscreen
            ? "fixed inset-0 z-[100] h-full w-full"
            : "relative max-h-[75vh] w-full rounded-[var(--radius-brand)] shadow-[var(--shadow)]"
        } ${visible ? "" : "cursor-none"}`}
      >
        <video
          key={streamUrl ? "stream" : "original"}
          ref={videoRef}
          src={streamUrl ? undefined : src}
          poster={stream?.poster}
          preload="metadata"
          playsInline
          aria-label={title}
          className="absolute inset-0 m-auto h-full w-full object-contain"
          style={
            fullscreen && size
              ? { maxWidth: size.width * MAX_ENLARGE, maxHeight: size.height * MAX_ENLARGE }
              : undefined
          }
          onLoadedMetadata={onLoadedMetadata}
          onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
          onTimeUpdate={(e) => {
            const video = e.currentTarget;
            if (startedRef.current) setTime(video.currentTime);
            const ranges = video.buffered;
            for (let i = 0; i < ranges.length; i++) {
              if (ranges.start(i) <= video.currentTime && video.currentTime <= ranges.end(i)) setBuffered(ranges.end(i));
            }
          }}
          onPlay={() => {
            // Also reached from the phone's own controls and the small floating window.
            startedRef.current = true;
            setStarted(true);
            setPlaying(true);
            setEnded(false);
            wake();
          }}
          onPause={() => setPlaying(false)}
          onWaiting={() => setWaiting(true)}
          onPlaying={() => setWaiting(false)}
          onCanPlay={() => setWaiting(false)}
          onEnded={() => {
            setEnded(true);
            setPlaying(false);
          }}
          onVolumeChange={(e) => {
            setVolume(e.currentTarget.volume);
            setMuted(e.currentTarget.muted);
          }}
          onError={() => (streamUrl ? !hlsRef.current && fallBack() : setFailed(true))}
        />

        {failed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-4 text-center text-white">
            <p className="text-sm">This video couldn&apos;t be played. Its link may have run out.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full bg-white px-5 py-2 text-sm font-bold text-black"
            >
              Reload the page
            </button>
          </div>
        ) : (
          <>
            <div className="absolute inset-0" onPointerUp={onSurface} aria-hidden="true" />

            {waiting ? (
              <span
                role="status"
                aria-label="Loading"
                className="pointer-events-none absolute h-14 w-14 animate-spin rounded-full border-4 border-white/30 border-t-white"
              />
            ) : (
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? "Pause" : ended ? "Play again" : "Play"}
                className={`absolute flex items-center justify-center rounded-full text-white transition focus-visible:outline-2 focus-visible:outline-white ${
                  started ? "h-16 w-16 bg-black/50" : "h-20 w-20 bg-brand-orange shadow-lg hover:scale-105"
                } ${visible ? "opacity-100" : "pointer-events-none opacity-0"}`}
              >
                <Icon name={playing ? "pause" : ended ? "replay" : "play"} className={started ? "h-9 w-9" : "h-11 w-11"} />
              </button>
            )}

            {!started && duration > 0 && (
              <span className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-black/80 px-2 py-0.5 text-sm font-bold text-white">
                {formatVideoTime(duration)}
              </span>
            )}

            {started && (
              <div
                className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2 pb-1 pt-10 transition-opacity ${
                  visible ? "opacity-100" : "pointer-events-none opacity-0"
                } ${fullscreen ? "pb-[max(0.5rem,env(safe-area-inset-bottom))]" : ""}`}
                onPointerDown={wake}
              >
                <input
                  type="range"
                  aria-label="Position in the video"
                  aria-valuetext={`${formatVideoTime(time)} of ${formatVideoTime(duration)}`}
                  min={0}
                  max={duration || 1}
                  step={0.1}
                  value={Math.min(time, duration || 1)}
                  onChange={(e) => seek(Number(e.target.value))}
                  style={{
                    background: `linear-gradient(to right, var(--orange) ${progress}%, rgba(255,255,255,.55) ${progress}%, rgba(255,255,255,.55) ${
                      duration > 0 ? Math.max((buffered / duration) * 100, progress) : 0
                    }%, rgba(255,255,255,.25) 0)`,
                  }}
                  className="video-range mx-1.5 block w-[calc(100%-0.75rem)]"
                />
                <div className="flex items-center">
                  <button type="button" className={CONTROL} onClick={togglePlay} aria-label={playing ? "Pause" : "Play"}>
                    <Icon name={playing ? "pause" : ended ? "replay" : "play"} />
                  </button>
                  <button type="button" className={CONTROL} onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}>
                    <Icon name={muted || volume === 0 ? "muted" : "sound"} />
                  </button>
                  <input
                    type="range"
                    aria-label="Volume"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => changeVolume(Number(e.target.value))}
                    style={{
                      background: `linear-gradient(to right, #fff ${(muted ? 0 : volume) * 100}%, rgba(255,255,255,.35) 0)`,
                    }}
                    // Phones set the volume with their own buttons, and iPhones ignore this altogether.
                    className="video-range hidden w-20 pointer-fine:sm:block"
                  />
                  <span className="ml-2 whitespace-nowrap text-xs font-semibold tabular-nums text-white">
                    {formatVideoTime(time)} / {formatVideoTime(duration)}
                  </span>
                  <span className="flex-1" />
                  <button
                    type="button"
                    className={CONTROL}
                    onClick={() => setPanel(panel ? null : "main")}
                    aria-label="Quality and speed"
                    aria-expanded={panel !== null}
                  >
                    <Icon name="settings" />
                  </button>
                  {canPip && (
                    <button type="button" className={CONTROL} onClick={togglePip} aria-label="Picture in picture">
                      <Icon name="pip" />
                    </button>
                  )}
                  <button
                    type="button"
                    className={CONTROL}
                    onClick={toggleFullscreen}
                    aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                  >
                    <Icon name={fullscreen ? "exitFull" : "full"} />
                  </button>
                </div>
              </div>
            )}

            {panel && (
              <div className="absolute bottom-16 right-2 max-h-[calc(100%-4.5rem)] w-60 max-w-[calc(100%-1rem)] overflow-y-auto rounded-xl bg-black/90 py-1 text-sm text-white shadow-lg">
                {panel === "main" && (
                  <>
                    {qualities.length > 0 ? (
                      <MenuRow
                        label="Quality"
                        value={current ? current.label : auto ? `Auto (${auto.lines}p)` : "Auto"}
                        onClick={() => setPanel("quality")}
                      />
                    ) : (
                      <p className="flex justify-between gap-3 px-4 py-2.5">
                        <span>Quality</span>
                        <span className="text-white/70">{streamUrl ? "Auto" : size ? `Original (${Math.min(size.width, size.height)}p)` : "Original"}</span>
                      </p>
                    )}
                    <MenuRow label="Speed" value={speed === 1 ? "Normal" : `${speed}x`} onClick={() => setPanel("speed")} />
                  </>
                )}
                {panel === "quality" && (
                  <>
                    <MenuOption label={auto && chosen === -1 ? `Auto (${auto.lines}p)` : "Auto"} on={chosen === -1} onClick={() => changeQuality(-1)} />
                    {qualities.map((q) => (
                      <MenuOption key={q.level} label={q.label} on={chosen === q.level} onClick={() => changeQuality(q.level)} />
                    ))}
                  </>
                )}
                {panel === "speed" &&
                  SPEEDS.map((s) => (
                    <MenuOption key={s} label={s === 1 ? "1x (normal)" : `${s}x`} on={speed === s} onClick={() => changeSpeed(s)} />
                  ))}
              </div>
            )}
          </>
        )}
      </div>
      <figcaption className="font-head text-base font-bold leading-snug">{title}</figcaption>
    </figure>
  );
}

function MenuRow({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full justify-between gap-3 px-4 py-2.5 hover:bg-white/15">
      <span>{label}</span>
      <span className="text-white/70">{value} ›</span>
    </button>
  );
}

function MenuOption({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="flex w-full gap-3 px-4 py-2.5 text-left hover:bg-white/15">
      <span className="w-4" aria-hidden="true">
        {on ? "✓" : ""}
      </span>
      {label}
    </button>
  );
}
