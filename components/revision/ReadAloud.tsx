"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window ? window.speechSynthesis : null);
const watchVoices = (changed: () => void) => {
  const s = synth();
  s?.addEventListener?.("voiceschanged", changed);
  return () => s?.removeEventListener?.("voiceschanged", changed);
};
const voiceFor = (language: string) => synth()?.getVoices().find((v) => v.lang.toLowerCase().startsWith(language)) ?? null;

/**
 * Reads a question out with the device's own voice. It is only shown where the device can do it: some phones have no
 * Kiswahili voice, and an English voice reading Kiswahili would teach the wrong sounds.
 */
export function ReadAloud({ parts, language }: { parts: string[]; language: "sw" | "en" }) {
  const ready = useSyncExternalStore(watchVoices, () => voiceFor(language) !== null, () => false);
  const [reading, setReading] = useState(false);
  useEffect(() => () => synth()?.cancel(), []);
  if (!ready) return null;

  const press = () => {
    const s = synth();
    if (!s) return;
    s.cancel();
    if (reading) return setReading(false);
    setReading(true);
    parts.forEach((text, i) => {
      const u = new SpeechSynthesisUtterance(text);
      const voice = voiceFor(language);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      u.rate = 0.85;
      if (i === parts.length - 1) u.onend = () => setReading(false);
      u.onerror = () => setReading(false);
      s.speak(u);
    });
  };
  return (
    <button type="button" onClick={press} className="flex min-h-12 items-center gap-2 self-start rounded-full border border-line bg-surface-2 px-5 text-base font-semibold hover:border-brand-cyan-deep">
      <span aria-hidden="true">{reading ? "⏹" : "🔊"}</span>{reading ? "Stop reading" : "Read to me"}
    </button>
  );
}
