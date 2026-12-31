"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window ? window.speechSynthesis : null);
const watchVoices = (changed: () => void) => {
  const s = synth();
  s?.addEventListener?.("voiceschanged", changed);
  return () => s?.removeEventListener?.("voiceschanged", changed);
};
const voiceFor = (language: string) => synth()?.getVoices().find((v) => v.lang.toLowerCase().startsWith(language)) ?? null;

/** Says these words now, instead of whatever was being said. Does nothing on a device with no voice for the language. */
export function speak(parts: string[], language: "sw" | "en", onEnd?: () => void) {
  const s = synth(), voice = voiceFor(language);
  s?.cancel();
  if (!s || !voice) return;
  parts.forEach((text, i) => {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.85;
    if (onEnd) {
      if (i === parts.length - 1) u.onend = onEnd;
      u.onerror = onEnd;
    }
    s.speak(u);
  });
}

/**
 * Reads a question out with the device's own voice. It is only shown where the device can do it: some phones have no
 * Kiswahili voice, and an English voice reading Kiswahili would teach the wrong sounds.
 * `little` is for children who can't read: it starts by itself, and says so when a grown-up has to read instead.
 */
export function ReadAloud({ parts, language, little = false }: { parts: string[]; language: "sw" | "en"; little?: boolean }) {
  const ready = useSyncExternalStore(watchVoices, () => voiceFor(language) !== null, () => false);
  const [reading, setReading] = useState(false);
  const all = parts.join("\n");
  useEffect(() => {
    if (little && ready) speak(all.split("\n"), language);
  }, [little, ready, all, language]);
  useEffect(() => () => synth()?.cancel(), []);
  if (!ready) return little ? <p className="text-sm text-ink-soft">Grown-up: please read the question out loud.</p> : null;

  const press = () => {
    if (reading) {
      synth()?.cancel();
      return setReading(false);
    }
    setReading(true);
    speak(parts, language, () => setReading(false));
  };
  return (
    <button type="button" onClick={press} className={`flex items-center gap-2 self-start rounded-full border border-line bg-surface-2 font-semibold hover:border-brand-cyan-deep ${little ? "min-h-14 px-6 text-lg" : "min-h-12 px-5 text-base"}`}>
      <span aria-hidden="true">{reading ? "⏹" : "🔊"}</span>{reading ? "Stop reading" : "Read to me"}
    </button>
  );
}
