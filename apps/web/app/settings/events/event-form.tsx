"use client";
// Yeni "yaklaşan olay" ekleme formu — §7.4.
import { useState } from "react";
import { useRouter } from "next/navigation";

const KINDS = [
  { id: "vorstellungsgespräch", label: "Vorstellungsgespräch (İş görüşmesi)" },
  { id: "rav", label: "RAV (İş bulma kurumu)" },
  { id: "amt", label: "Amt (Daire)" },
  { id: "arzt", label: "Arzt (Doktor)" },
  { id: "wohnung", label: "Wohnung (Ev)" },
  { id: "bank", label: "Bank (Banka)" },
  { id: "sonstiges", label: "Sonstiges (Diğer)" },
];

export function EventForm() {
  const router = useRouter();
  const [kind, setKind] = useState(KINDS[0].id);
  const [title, setTitle] = useState("");
  const [orgName, setOrgName] = useState("");
  const [occursAt, setOccursAt] = useState("");
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);

  async function submit() {
    if (!title.trim() || !occursAt) return;
    setPending(true);
    try {
      await fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, title: title.trim(), orgName: orgName.trim() || undefined, occursAt, notes: notes.trim() || undefined }),
      });
      setTitle("");
      setOrgName("");
      setOccursAt("");
      setNotes("");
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
      <input className="blocklist__input" placeholder="Titel, z.B. libs Glattpark (Başlık)" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input className="blocklist__input" placeholder="Organisation (optional) (Kurum)" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
      <input className="blocklist__input" type="datetime-local" value={occursAt} onChange={(e) => setOccursAt(e.target.value)} />
      <input className="blocklist__input" placeholder="Notiz (optional) (Not)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <button type="button" className="blocklist__add-btn label" disabled={pending} onClick={() => void submit()}>
        Hinzufügen (Ekle)
      </button>
    </div>
  );
}
