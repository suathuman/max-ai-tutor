"use client";
// "Max'ın açmayacağı konular" — profiles.settings.topic_blocklist.
import { useState } from "react";
import { useRouter } from "next/navigation";

export function Blocklist({ initial }: { initial: string[] }) {
  const router = useRouter();
  const [list, setList] = useState(initial);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);

  async function add() {
    const t = draft.trim();
    if (!t) return;
    setPending(true);
    try {
      const res = await fetch("/api/settings/blocklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topic: t }),
      });
      const body = (await res.json()) as { topic_blocklist?: string[] };
      if (body.topic_blocklist) setList(body.topic_blocklist);
      setDraft("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function remove(topic: string) {
    setPending(true);
    try {
      const res = await fetch("/api/settings/blocklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ remove: topic }),
      });
      const body = (await res.json()) as { topic_blocklist?: string[] };
      if (body.topic_blocklist) setList(body.topic_blocklist);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="blocklist">
      <ul className="blocklist__items">
        {list.map((t) => (
          <li key={t} className="blocklist__item">
            <span>{t}</span>
            <button type="button" className="blocklist__remove" disabled={pending} onClick={() => void remove(t)} aria-label={`${t} entfernen (kaldır)`}>
              ×
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="blocklist__empty">Kein Thema blockiert. (Hiçbir konu engellenmedi.)</li>}
      </ul>
      <div className="blocklist__add">
        <input
          className="blocklist__input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void add()}
          placeholder="Neues Thema hinzufügen (Yeni konu ekle)"
        />
        <button type="button" className="blocklist__add-btn label" disabled={pending} onClick={() => void add()}>
          Hinzufügen (Ekle)
        </button>
      </div>
    </div>
  );
}
