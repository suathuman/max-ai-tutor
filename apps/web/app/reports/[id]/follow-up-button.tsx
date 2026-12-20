"use client";
// PART V "D4 — Bunu yarın konuşalım" (2026-08-02). error-row.tsx'teki
// "Das war kein Fehler" butonuyla aynı desen — tek POST, client state.
import { useState } from "react";

export function FollowUpButton({ sessionId }: { sessionId: string }) {
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">("idle");
  const [questionDe, setQuestionDe] = useState<string | null>(null);

  async function schedule() {
    setState("pending");
    try {
      const res = await fetch("/api/reports/schedule-followup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
      if (!res.ok) {
        setState("error");
        return;
      }
      const data = (await res.json()) as { questionDe?: string };
      setQuestionDe(data.questionDe ?? null);
      setState("done");
    } catch {
      setState("error");
    }
  }

  if (state === "done") {
    return (
      <p className="report__followup-done micro">
        Beim nächsten Mal fragt Max danach. (Sonraki sefere Max bunu soracak.)
        {questionDe && (
          <>
            <br />
            <span lang="de">„{questionDe}"</span>
          </>
        )}
      </p>
    );
  }

  return (
    <button type="button" className="report__followup-btn label" onClick={() => void schedule()} disabled={state === "pending"}>
      {state === "error"
        ? "Fehler, nochmal versuchen (Hata, tekrar dene)"
        : "BEIM NÄCHSTEN MAL FRAGEN (Sonraki sefere sor)"}
    </button>
  );
}
