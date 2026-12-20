"use client";
// PART V "B2 — Eski/yeni kayıt kıyası" (2026-08-02). AudioPlayerButton'ın
// (raporda dinleme) küçültülmüş hâli — tek dosya, sıralı chunk yok.
import { useRef, useState } from "react";

type State = "idle" | "loading" | "playing" | "empty" | "error";

export function HighlightListenButton({
  sessionId,
  endpoint = "highlight-audio",
}: {
  sessionId: string;
  /** FUNDAMENT.md §5.7 (2026-08-03) — "milestone-audio" için de aynı bileşen yeniden kullanılıyor. */
  endpoint?: "highlight-audio" | "milestone-audio";
}) {
  const [state, setState] = useState<State>("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  async function toggle() {
    if (state === "playing") {
      audioRef.current?.pause();
      setState("idle");
      return;
    }
    if (audioRef.current) {
      setState("playing");
      void audioRef.current.play().catch(() => setState("error"));
      return;
    }
    setState("loading");
    try {
      const res = await fetch(`/api/sessions/${sessionId}/${endpoint}`);
      const data = (await res.json()) as { url?: string | null };
      if (!data.url) {
        setState("empty");
        return;
      }
      const audio = new Audio(data.url);
      audio.addEventListener("ended", () => setState("idle"));
      // Çalınamayan dosya sessizce dışarı sızmasın (yakalanmamış medya hatası).
      audio.addEventListener("error", () => setState("error"));
      audioRef.current = audio;
      setState("playing");
      void audio.play().catch(() => setState("error"));
    } catch {
      setState("error");
    }
  }

  const label =
    state === "loading"
      ? "…"
      : state === "playing"
        ? "■ Durdur"
        : state === "empty"
          ? "Kayıt yok"
          : state === "error"
            ? "Hata"
            : "▶ Dinle";

  return (
    <button
      type="button"
      className="pg__compare-listen micro"
      onClick={() => void toggle()}
      disabled={state === "loading" || state === "empty" || state === "error"}
    >
      {label}
    </button>
  );
}
