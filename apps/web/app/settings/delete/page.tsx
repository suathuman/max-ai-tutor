"use client";
// MAX-GELISTIRME.md §5.8 "Hesabı sil" — destructive, çift onay. Tıklama
// yetmez, tam metin yazmak gerekiyor — kazara silmeye karşı.
import { useState } from "react";
import { Shell } from "../../../components/Shell/Shell";
import { Button } from "../../../components/Button/Button";

const CONFIRM_PHRASE = "HESABIMI SİL";

export default function DeleteAccountPage() {
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/delete-account", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: text }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? "Unbekannter Fehler (Bilinmeyen hata)");
        return;
      }
      setDone(true);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <Shell stage="flow" chrome={<span className="label">Konto gelöscht (Hesap silindi)</span>}>
        <p>Dein Konto und alle deine Daten wurden gelöscht. (Hesabın ve tüm verilerin silindi.)</p>
      </Shell>
    );
  }

  return (
    <Shell
      stage="flow"
      chrome={
        <>
          <span className="label">Konto löschen (Hesabı sil)</span>
          <Button variant="quiet" href="/settings">
            ZURÜCK (GERİ)
          </Button>
        </>
      }
    >
      <p className="delete-warn">
        Das ist nicht rückgängig zu machen. Dein gesamter Gesprächsverlauf, dein Gedächtnis, deine Berichte und
        dein Konto werden dauerhaft gelöscht.
        <br />
        <em>
          (Bu geri alınamaz. Tüm konuşma geçmişin, hafızan, raporların ve hesabın kalıcı olarak silinecek.)
        </em>
      </p>
      <p className="delete-warn">
        Um fortzufahren, schreib unten genau <strong>{CONFIRM_PHRASE}</strong>.
        <br />
        <em>(Devam etmek için aşağıya tam olarak {CONFIRM_PHRASE} yaz.)</em>
      </p>
      <input
        className="blocklist__input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={CONFIRM_PHRASE}
      />
      {error && <p className="delete-error">{error}</p>}
      <Button
        variant="destructive"
        disabled={text !== CONFIRM_PHRASE || pending}
        onClick={() => void submit()}
      >
        Konto dauerhaft löschen (Hesabı kalıcı olarak sil)
      </Button>
    </Shell>
  );
}
