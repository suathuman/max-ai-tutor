"use client";
// §7.9 "Haftalık sesli mektup" — dinleme arayüzü. Plandaki "▁▂▄▆▂" gerçek
// dalga formu görselleştirmesi UYGULANMADI: Trace bileşeni yalnız gerçek
// you/max RMS örnek çiftlerinden çiziyor, TTS'ten çıkan tek kanallı sese
// böyle bir veri yok — sahte bir dalga çizmek yerine düz metin + süre.
import { useRef, useState } from "react";
import { captureEvent } from "@max/core/api";

const USER_ID = process.env.NEXT_PUBLIC_MAX_USER_ID ?? "";

interface VoiceLetterRowProps {
  id: string;
  durationSec: number;
}

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VoiceLetterRow({ id, durationSec }: VoiceLetterRowProps) {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastReportedRef = useRef(0);

  function reportProgress(pct: number) {
    if (pct - lastReportedRef.current < 0.05 && pct < 1) return; // %5'te bir raporla
    lastReportedRef.current = pct;
    captureEvent(USER_ID, "voice_letter_played", { pct: Math.round(pct * 100) });
    void fetch(`/api/voice-letters/${id}/progress`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pct }),
    });
  }

  function toggle() {
    if (!audioRef.current) {
      const audio = new Audio(`/api/voice-letters/${id}/audio`);
      audio.addEventListener("timeupdate", () => {
        if (audio.duration > 0) reportProgress(audio.currentTime / audio.duration);
      });
      audio.addEventListener("ended", () => {
        reportProgress(1);
        setPlaying(false);
      });
      // Çalınamayan mektup sessizce dışarı sızmasın.
      audio.addEventListener("error", () => setPlaying(false));
      audioRef.current = audio;
    }
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      void audioRef.current.play().catch(() => setPlaying(false));
      setPlaying(true);
    }
  }

  return (
    <button type="button" className="home__listrow voice-letter-row" onClick={toggle}>
      <span>{playing ? "Max' Wochenbrief — läuft…" : "Max' Wochenbrief"}</span>
      <span aria-hidden="true">{fmtDuration(durationSec)}</span>
    </button>
  );
}
