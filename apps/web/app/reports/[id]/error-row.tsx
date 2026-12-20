"use client";
// MAX-GELISTIRME.md §5.5 — hata satırı. Düzeltilen kısım altı çizili
// (--max), kırmızı dalgalı çizgi yok. "Bu hata değildi" sessiz buton.
import { useState } from "react";
import { TurnAudioCompare } from "../../../components/TurnAudioCompare/TurnAudioCompare";
import { captureEvent } from "@max/core/api";

const USER_ID = process.env.NEXT_PUBLIC_MAX_USER_ID ?? "";

export function ErrorRow({
  id,
  utterance,
  correction,
  classCode,
  labelDe,
  labelTr,
  explanationTr,
  sessionId,
  turnStartMs,
  turnEndMs,
}: {
  id: number;
  utterance: string;
  correction: string;
  classCode: string;
  labelDe?: string;
  labelTr: string;
  explanationTr: string;
  sessionId: string;
  /** PART IV "B1" — yalnız transcribe-turns'ün geriye dönük eşlemesi bir turn bulduysa dolu. */
  turnStartMs?: number | null;
  turnEndMs?: number | null;
}) {
  const [disputed, setDisputed] = useState(false);
  const [pending, setPending] = useState(false);

  async function dispute() {
    setPending(true);
    try {
      await fetch("/api/reports/dispute-error", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ errorId: id }),
      });
      // §7.2 — sadece class_code, cümle/utterance İÇERİĞİ asla gönderilmiyor.
      captureEvent(USER_ID, "error_disputed", { class_code: classCode });
      setDisputed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="report__error" data-disputed={disputed || undefined}>
      <span className="report__error-label label">
        {labelDe ? `${labelDe} (${labelTr})` : labelTr}
      </span>
      <p className="report__error-utterance" lang="de">
        „{utterance}"
      </p>
      <p className="report__error-correction" lang="de">
        „{correction}"
      </p>
      <p className="report__error-explain">{explanationTr}</p>
      {typeof turnStartMs === "number" && typeof turnEndMs === "number" && (
        <TurnAudioCompare sessionId={sessionId} startMs={turnStartMs} endMs={turnEndMs} correction={correction} />
      )}
      {disputed ? (
        <span className="report__error-disputed micro">
          Gespeichert, dieser Fehler zählt nicht. (Kaydedildi, bu hata sayılmayacak.)
        </span>
      ) : (
        <button type="button" className="report__error-dispute label" onClick={() => void dispute()} disabled={pending}>
          Das war kein Fehler (Bu hata değildi)
        </button>
      )}
    </div>
  );
}
