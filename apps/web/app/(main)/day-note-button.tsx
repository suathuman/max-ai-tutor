"use client";
// MAX-GELISTIRME.md §7.6 "Gün içi kurtarma" — basılı tut, konuş, bırak.
// Tek adım, onay yok, ekran yok. Web Speech API kullanıyor (tier0-chain.ts
// ile aynı mekanizma) — ses dosyası kaydedilmiyor, R2 gerekmiyor.
import { useRef, useState } from "react";
import { captureEvent } from "@max/core/api";

const USER_ID = process.env.NEXT_PUBLIC_MAX_USER_ID ?? "";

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

export function DayNoteButton() {
  const [state, setState] = useState<"idle" | "recording" | "saving" | "saved" | "unsupported">("idle");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTextRef = useRef("");

  function start() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setState("unsupported");
      window.setTimeout(() => setState("idle"), 2000);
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
    setState("saving");
    try {
      await fetch("/api/day-notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transcript, language: "mixed" }),
      });
      captureEvent(USER_ID, "day_note_recorded", {});
      setState("saved");
    } catch {
      setState("idle");
    }
    window.setTimeout(() => setState("idle"), 1500);
  }

  const label =
    state === "recording"
      ? "Hört zu…"
      : state === "saving"
        ? "Wird gespeichert…"
        : state === "saved"
          ? "Gespeichert"
          : state === "unsupported"
            ? "Nicht unterstützt"
            : "Notiz";

  return (
    <button
      type="button"
      className="daynote-btn label"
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
      disabled={state === "saving" || state === "saved"}
    >
      {label}
    </button>
  );
}
