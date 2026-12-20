"use client";
// "Raporda dinleme" — bir seansın kaydedilmiş ses parçalarını çalar.
//
// Eski kod her chunk'ı tek tek <audio>.src'ye veriyordu. Eski kayıtlarda
// (bugünkü tüm veri) yalnız 0000.webm'de EBML başlığı var; `ended`'de 0001'e
// geçince tarayıcı DEMUXER_ERROR_COULD_NOT_OPEN atıyor, `void play()` bunu
// yakalanmamış promise reddine çeviriyordu (dev'de kırmızı hata katmanı).
// Çözüm session-audio.ts'te: chunk'lar çalınabilir segmentlere gruplanıyor,
// burada da sırayla çalınıyor. Bkz. o dosyadaki iki-biçim notu.
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../components/Button/Button";
import { buildAllSegments, type AudioSegment } from "../../../lib/voice/session-audio";

type State = "idle" | "loading" | "playing" | "empty" | "error";

export function AudioPlayerButton({ sessionId }: { sessionId: string }) {
  const [state, setState] = useState<State>("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const segmentsRef = useRef<AudioSegment[]>([]);
  const segmentIndexRef = useRef(0);

  // Sayfadan ayrılırken çalmayı durdur ve blob URL'lerini serbest bırak.
  useEffect(
    () => () => {
      audioRef.current?.pause();
      segmentsRef.current.forEach((s) => URL.revokeObjectURL(s.url));
    },
    [],
  );

  function playSegment(i: number) {
    const segments = segmentsRef.current;
    if (i >= segments.length) {
      // Seans bitti — baştan dinlenebilsin.
      segmentIndexRef.current = 0;
      setState("idle");
      return;
    }
    segmentIndexRef.current = i;
    const audio = getAudio();
    audio.src = segments[i].url;
    void audio.play().catch(() => setState("error"));
  }

  function getAudio() {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.addEventListener("ended", () => playSegment(segmentIndexRef.current + 1));
      // Medya hatası artık sessizce dışarı sızmıyor — butonun kendisi söylüyor.
      audio.addEventListener("error", () => setState("error"));
      audioRef.current = audio;
    }
    return audioRef.current;
  }

  async function toggle() {
    if (state === "playing") {
      audioRef.current?.pause();
      setState("idle");
      return;
    }

    // İkinci kez basılıyorsa ses zaten indirilmiş — baştan indirme.
    if (segmentsRef.current.length > 0) {
      setState("playing");
      playSegment(segmentIndexRef.current);
      return;
    }

    setState("loading");
    try {
      const res = await fetch(`/api/sessions/${sessionId}/audio`);
      const data = (await res.json()) as { urls?: string[]; deleted?: boolean };
      if (!data.urls || data.urls.length === 0) {
        setState("empty");
        return;
      }

      const segments = await buildAllSegments(data.urls);
      if (segments.length === 0) {
        setState("empty");
        return;
      }
      segmentsRef.current = segments;
      setState("playing");
      playSegment(0);
    } catch {
      setState("error");
    }
  }

  const label =
    state === "loading"
      ? "Wird geladen… (Yükleniyor…)"
      : state === "playing"
        ? "STOPP (Durdur)"
        : state === "empty"
          ? "Keine Aufnahme (Kayıt yok)"
          : state === "error"
            ? "Fehler (Hata)"
            : "ANHÖREN (Dinle)";

  return (
    <Button variant="quiet" onClick={() => void toggle()} disabled={state === "loading" || state === "empty" || state === "error"}>
      {label}
    </Button>
  );
}
