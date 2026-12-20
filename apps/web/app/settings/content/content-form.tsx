"use client";
// Yeni "girdi diyeti" kaydı ekleme formu — event-form.tsx ile aynı desen.
import { useState } from "react";
import { useRouter } from "next/navigation";

const KINDS = [
  { id: "podcast", label: "Podcast" },
  { id: "video", label: "Video" },
  { id: "artikel", label: "Artikel (Makale)" },
];

export function ContentForm() {
  const router = useRouter();
  const [kind, setKind] = useState(KINDS[0].id);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);

  async function submit() {
    if (!title.trim()) return;
    setPending(true);
    try {
      await fetch("/api/content-log", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, title: title.trim(), url: url.trim() || undefined }),
      });
      setTitle("");
      setUrl("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="event-form">
      <select className="event-form__select" value={kind} onChange={(e) => setKind(e.target.value)}>
        {KINDS.map((k) => (
          <option key={k.id} value={k.id}>
            {k.label}
          </option>
        ))}
      </select>
      <input
        className="blocklist__input"
        placeholder="Titel, z.B. SRF Einstein — Klimawandel (Başlık)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <input className="blocklist__input" placeholder="Link (optional) (Link, opsiyonel)" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button type="button" className="blocklist__add-btn label" disabled={pending} onClick={() => void submit()}>
        Hinzufügen (Ekle)
      </button>
    </div>
  );
}
