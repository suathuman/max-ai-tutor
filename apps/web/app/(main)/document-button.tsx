"use client";
// MAX-GELISTIRME.md §7.1 "Belge modu" — ⚠ GİZLİLİK bölümü madde 4: ilk
// kullanımda kısaltmasız açık onay ekranı zorunlu, verbatim metin.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getDocumentConsent, setDocumentConsent } from "../../lib/settings";

type State = "idle" | "consent" | "uploading" | "error";

export function DocumentButton() {
  const [state, setState] = useState<State>("idle");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function openPicker() {
    fileInputRef.current?.click();
  }

  function handleClick() {
    if (getDocumentConsent()) {
      openPicker();
    } else {
      setState("consent");
    }
  }

  function acceptConsent() {
    setDocumentConsent(true);
    setState("idle");
    openPicker();
  }

  async function handleFile(file: File) {
    setState("uploading");
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("kind", "sonstiges");
      const res = await fetch("/api/documents", { method: "POST", body: form });
      if (!res.ok) throw new Error("upload failed");
      router.push("/call");
    } catch {
      setState("error");
      window.setTimeout(() => setState("idle"), 2500);
    }
  }

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleFile(file);
        }}
      />
      <button
        type="button"
        className="document-btn label"
        onClick={handleClick}
        disabled={state === "uploading"}
      >
        {state === "uploading" ? "Wird hochgeladen…" : state === "error" ? "Nochmal versuchen" : "Dokument"}
      </button>

      {state === "consent" && (
        <div className="document-consent" role="dialog" aria-modal="true">
          <div className="document-consent__box">
            <p>
              Das Foto des Dokuments wird in Text umgewandelt, Max liest es und es wird innerhalb von 24 Stunden
              gelöscht. Das Foto selbst wird nie gespeichert. Für diesen Vorgang werden deine Daten an einen
              Dienst gesendet, der nicht fürs Modelltraining verwendet wird.
            </p>
            <div className="document-consent__actions">
              <button type="button" className="label" onClick={acceptConsent}>
                VERSTANDEN
              </button>
              <button type="button" className="label" onClick={() => setState("idle")}>
                ABBRECHEN
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
