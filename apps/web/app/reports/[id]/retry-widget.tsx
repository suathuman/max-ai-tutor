"use client";
// MAX-GELISTIRME.md §7.3 "İkinci deneme". TURNS-WHISPER.md §8 (2026-08-03) —
// ses oynatma artık tamamlandı: turns tablosu gerçekten doluyor, transcribe-
// measure bu gap'in turn_id'sini (metin-örtüşme eşlemesiyle) buluyorsa
// audio_start_ms/audio_end_ms yazıyor. audioStartMs YOKSA (eşleşme
// bulunamadıysa) oynat butonu HİÇ gösterilmez — sahte zaman damgası asla
// (§8.8). Basılı tut → Web Speech API (day-note-button.tsx ile aynı
// mekanizma) → /api/retry-attempts kontrol ediyor.
import { useRef, useState } from "react";
import { buildSegmentAt, offsetWithinSegment } from "../../../lib/voice/session-audio";
import { captureEvent } from "@max/core/api";

const CHUNK_MS = 30_000; // recorder.ts / transcribe-measure ile aynı
const USER_ID = process.env.NEXT_PUBLIC_MAX_USER_ID ?? "";

function fmtMmSs(ms: number): string {
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: any) => void) | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  onend: (() => void) | null;
  onerror: ((ev: any) => void) | null; // eslint-disable-line @typescript-eslint/no-explicit-any
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    SpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.webkitSpeechRecognition ?? w.SpeechRecognition ?? null;
}

interface RetryWidgetProps {
  gapId: number;
  attempted: string;
  targetDe: string;
  /** PART V "C2" — bu hedef kelimeyi kaç seansta hâlâ çözemedi (lexical_gaps, resolved_at IS NULL). */
  repeatCount?: number;
  sessionId: string;
  audioStartMs?: number | null;
  audioEndMs?: number | null;
}

export function RetryWidget({ gapId, attempted, targetDe, repeatCount = 0, sessionId, audioStartMs, audioEndMs }: RetryWidgetProps) {
  const [state, setState] = useState<"idle" | "recording" | "checking" | "hit" | "miss" | "unsupported">("idle");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTextRef = useRef("");
  const [playState, setPlayState] = useState<"idle" | "loading" | "playing" | "empty">("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function togglePlay() {
    if (audioStartMs === null || audioStartMs === undefined) return;
    if (playState === "playing") {
      audioRef.current?.pause();
      if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
      setPlayState("idle");
      return;
    }
    setPlayState("loading");
    try {
      const res = await fetch(`/api/sessions/${sessionId}/audio`);
      const data = (await res.json()) as { urls?: string[] };
      const chunkIndex = Math.floor(audioStartMs / CHUNK_MS);
      // Doğrudan urls[chunkIndex] ALINAMAZ: eski kayıtlarda o chunk başlıksız
      // ve tek başına çalınamaz. buildSegmentAt başlıklı chunk'a kadar geriye
      // yürüyüp çalınabilir bir segment kuruyor (bkz. session-audio.ts).
      const segment = data.urls ? await buildSegmentAt(data.urls, chunkIndex) : null;
      if (!segment) {
        setPlayState("empty");
        return;
      }
      const audio = new Audio(segment.url);
      const offsetSec = offsetWithinSegment(audioStartMs, segment, CHUNK_MS);
      const durationSec = Math.max(0.5, ((audioEndMs ?? audioStartMs + 3000) - audioStartMs) / 1000);
      audio.addEventListener(
        "loadedmetadata",
        () => {
          audio.currentTime = Math.max(0, offsetSec);
          void audio.play().catch(() => setPlayState("empty"));
        },
        { once: true },
      );
      audio.addEventListener("error", () => setPlayState("empty"));
      audio.addEventListener("ended", () => setPlayState("idle"));
      audioRef.current = audio;
      setPlayState("playing");
      stopTimerRef.current = setTimeout(() => {
        audio.pause();
        setPlayState("idle");
      }, durationSec * 1000 + 300);
    } catch {
      setPlayState("empty");
    }
  }

  function start() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setState("unsupported");
      return;
    }
    finalTextRef.current = "";
    const recognition = new Ctor();
    recognition.lang = "de-DE";
    recognition.continuous = true;
    recognition.interimResults = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (ev: any) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) finalTextRef.current += ` ${ev.results[i][0].transcript}`;
      }
    };
    recognitionRef.current = recognition;
    recognition.start();
    setState("recording");
  }

  async function stop() {
    recognitionRef.current?.stop();
    const transcript = finalTextRef.current.trim();
    if (!transcript) {
      setState("idle");
      return;
    }
    setState("checking");
    try {
      const res = await fetch("/api/retry-attempts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gapId, attemptText: transcript }),
      });
      const data = (await res.json()) as { hit?: boolean };
      captureEvent(USER_ID, "retry_attempted", { hit: Boolean(data.hit) });
      setState(data.hit ? "hit" : "miss");
    } catch {
      setState("idle");
    }
  }

  return (
    <li className="retry-widget">
      {typeof audioStartMs === "number" && (
        <button type="button" className="retry-widget__play micro" onClick={() => void togglePlay()} disabled={playState === "loading"}>
          {playState === "playing" ? "■" : "▶"} {fmtMmSs(audioStartMs)}
        </button>
      )}
      <span className="retry-widget__context" lang="de">
        „{attempted}"
      </span>
      <span className="retry-widget__target" lang="de">
        → {targetDe}
      </span>
      {repeatCount >= 2 && (
        <span className="retry-widget__repeat micro">Bu kelimeyi {repeatCount}. kez arıyorsun.</span>
      )}
      {state === "hit" && (
        <p className="retry-widget__result retry-widget__result--hit">
          Genau. Jetzt kannst du&apos;s. (Aynen. Şimdi yapabiliyorsun.)
        </p>
      )}
      {state === "miss" && <p className="retry-widget__result">Nächstes Mal. (Bir dahaki sefere.)</p>}
      {state === "unsupported" && (
        <p className="retry-widget__result">
          Auf diesem Gerät nicht verfügbar. (Bu cihazda kullanılamıyor.)
        </p>
      )}
      {(state === "idle" || state === "recording" || state === "checking") && (
        <button
          type="button"
          className="retry-widget__btn label"
          data-active={state === "recording" || undefined}
          onPointerDown={(e) => {
            e.preventDefault();
            if (state === "idle") start();
          }}
          onPointerUp={() => {
            if (state === "recording") void stop();
          }}
          onPointerLeave={() => {
            if (state === "recording") void stop();
          }}
          disabled={state === "checking"}
        >
          {state === "recording"
            ? "Hört zu… (Dinliyor…)"
            : state === "checking"
              ? "Wird geprüft… (Kontrol ediliyor…)"
              : "NOCHMAL VERSUCHEN (Tekrar Dene)"}
        </button>
      )}
    </li>
  );
}
