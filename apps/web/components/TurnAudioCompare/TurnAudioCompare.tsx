"use client";
// PART IV "B1 — Yan yana dinleme" (2026-08-02). GERÇEK kullanıcı sesini
// (o turn'ün chunk'ı + start_ms'e göre <audio>.currentTime) ve Max'ın
// düzeltmesini (Max'ın sesi hiç KAYDEDİLMİYOR — bkz. recorder.ts, yalnız
// kullanıcı kanalı — bu yüzden tarayıcının kendi SpeechSynthesis'i,
// tier0-chain.ts'teki AYNI desen) yan yana, AÇIKÇA etiketlenmiş iki buton.
import { useRef, useState } from "react";
import { buildSegmentAt, offsetWithinSegment } from "../../lib/voice/session-audio";

const CHUNK_MS = 30_000; // recorder.ts / transcribe-turns ile aynı

interface TurnAudioCompareProps {
  sessionId: string;
  startMs: number;
  endMs: number;
  correction: string;
}

export function TurnAudioCompare({ sessionId, startMs, endMs, correction }: TurnAudioCompareProps) {
  const [state, setState] = useState<"idle" | "loading" | "playing" | "empty" | "error">("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function playOwnVoice() {
    if (state === "playing") {
      audioRef.current?.pause();
      if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
      setState("idle");
      return;
    }
    setState("loading");
    try {
      const res = await fetch(`/api/sessions/${sessionId}/audio`);
      const data = (await res.json()) as { urls?: string[]; deleted?: boolean };
      const chunkIndex = Math.floor(startMs / CHUNK_MS);
      // urls[chunkIndex] tek başına çalınamayabilir — bkz. session-audio.ts.
      const segment = data.urls ? await buildSegmentAt(data.urls, chunkIndex) : null;
      const url = segment?.url;
      if (!url) {
        setState("empty");
        return;
      }
      const audio = new Audio(url);
      const offsetSec = offsetWithinSegment(startMs, segment!, CHUNK_MS);
      const durationSec = Math.max(0.5, (endMs - startMs) / 1000);
      audio.addEventListener(
        "loadedmetadata",
        () => {
          audio.currentTime = offsetSec;
          void audio.play().catch(() => setState("error"));
        },
        { once: true },
      );
      audio.addEventListener("error", () => setState("error"));
      audio.addEventListener("ended", () => setState("idle"));
      audioRef.current = audio;
      setState("playing");
      // O turn bitince otomatik durdur — chunk'ın gerisini çalmaya devam etmesin.
      stopTimerRef.current = setTimeout(() => {
        audio.pause();
        setState("idle");
      }, durationSec * 1000 + 300);
    } catch {
      setState("error");
    }
  }

  function playCorrection() {
    const utterance = new SpeechSynthesisUtterance(correction);
    utterance.lang = "de-DE";
    speechSynthesis.speak(utterance);
  }

  const ownLabel =
    state === "loading"
      ? "…"
      : state === "playing"
        ? "■ Durdur"
        : state === "empty"
          ? "Ses yok"
          : state === "error"
            ? "Hata"
            : "▶ Kendi sesin";

  return (
    <div className="turn-compare">
      <button
        type="button"
        className="turn-compare__btn micro"
        onClick={() => void playOwnVoice()}
        disabled={state === "loading" || state === "empty" || state === "error"}
      >
        {ownLabel}
      </button>
      <button type="button" className="turn-compare__btn micro" onClick={playCorrection}>
        ▶ Doğrusu (sentetik ses)
      </button>
    </div>
  );
}
