"use client";

// Werkliste okuma notları. Sınavda MAX'ın elindeki tek metin bu — eserin
// kendisi projede yok, uydurması da yasak (§8.8). Not girildiği anda `werk`
// seansı somut bir yerden başlayabiliyor.
import { useState } from "react";

export interface WorkRow {
  index: number;
  autor: string;
  titel: string;
  gattung: string;
  note: string;
}

export function WorkNotes({ subjectCode, works }: { subjectCode: string; works: WorkRow[] }) {
  const [notes, setNotes] = useState<Record<number, string>>(
    Object.fromEntries(works.map((w) => [w.index, w.note])),
  );
  const [saving, setSaving] = useState<number | null>(null);
  const [saved, setSaved] = useState<Record<number, boolean>>({});

  async function save(w: WorkRow) {
    const note = notes[w.index]?.trim();
    if (!note) return;
    setSaving(w.index);
    try {
      const res = await fetch("/api/exam/work-notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subjectCode, workIndex: w.index, autor: w.autor, titel: w.titel, note }),
      });
      setSaved((s) => ({ ...s, [w.index]: res.ok }));
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="wn">
      <p className="label wn__label">WERKLISTE — OKUMA NOTLARIN</p>
      <p className="wn__intro">
        Eserlerin metni Max&apos;ta yok. Buraya yazdığın kadarı sınavda kullanılıyor: özet, aklında
        kalan bir sahne, bir alıntı. Boşsa Max uydurmuyor — sana &ldquo;aklında kalan bir yeri
        anlat&rdquo; diyor.
      </p>
      {works.map((w) => (
        <div key={w.index} className="wn__item">
          <p className="wn__work" lang="de">
            {w.autor} — {w.titel}
            {w.gattung && <span className="wn__gattung"> · {w.gattung}</span>}
          </p>
          <textarea
            className="wn__ta"
            rows={4}
            value={notes[w.index] ?? ""}
            onChange={(e) => {
              setNotes((n) => ({ ...n, [w.index]: e.target.value }));
              setSaved((s) => ({ ...s, [w.index]: false }));
            }}
            placeholder="Konu, sahne, karakter, alıntı…"
          />
          <div className="wn__row">
            <button
              type="button"
              className="wn__save"
              disabled={saving === w.index || !notes[w.index]?.trim()}
              onClick={() => save(w)}
            >
              {saving === w.index ? "kaydediliyor" : "kaydet"}
            </button>
            {saved[w.index] && <span className="wn__ok">kaydedildi</span>}
          </div>
        </div>
      ))}

      <style>{`
        .wn { margin-bottom: var(--s-8); padding-bottom: var(--s-4); border-bottom: 1px solid var(--hairline); }
        .wn__label { color: var(--ink-faint); }
        .wn__intro { margin: var(--s-2) 0 var(--s-4); color: var(--ink-muted); font-size: var(--t-label); line-height: var(--lh-normal); max-width: 46ch; }
        .wn__item { margin-bottom: var(--s-4); }
        .wn__work { margin: 0 0 var(--s-2); line-height: 1.3; }
        .wn__gattung { color: var(--ink-faint); font-size: var(--t-label); }
        .wn__ta { width: 100%; box-sizing: border-box; padding: var(--s-2); background: var(--surface); border: 1px solid var(--hairline); border-radius: var(--r-1); color: var(--ink); font: inherit; font-size: var(--t-body); line-height: var(--lh-normal); resize: vertical; }
        .wn__ta:focus-visible { outline: 1px solid var(--max); outline-offset: 1px; }
        .wn__row { display: flex; align-items: center; gap: var(--s-3); margin-top: var(--s-2); }
        .wn__save { padding: var(--s-2) var(--s-3); background: none; border: 1px solid var(--hairline); border-radius: var(--r-1); color: var(--ink); font: inherit; font-size: var(--t-label); cursor: pointer; }
        .wn__save:disabled { color: var(--ink-faint); cursor: default; }
        .wn__ok { color: var(--ink-muted); font-size: var(--t-label); }
      `}</style>
    </section>
  );
}
