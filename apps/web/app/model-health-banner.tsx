"use client";
// MODEL SAĞLIĞI ŞERİDİ (2026-10-24, Suat: «bidaha sakın hata olmasın böyle bir konuda»). Her sayfa açılışında
// /api/health/models (30 dk önbellekli) — bir model adı ya da anahtar bozuksa üstte kırmızı şerit: NE bozuk, NEYİ etkiliyor.
// Sessiz kalan tek durum: her şey yolunda. Ağ hatası da şerit olarak görünür (kontrolün kendisi susmasın).
import { useEffect, useState } from "react";

interface Failed { name: string; uses: string; detail?: string }

export function ModelHealthBanner() {
  const [failed, setFailed] = useState<Failed[] | null>(null);
  useEffect(() => {
    fetch("/api/health/models")
      .then((r) => r.json() as Promise<{ failed?: Failed[] }>)
      .then((j) => setFailed(j.failed ?? []))
      .catch((e) => setFailed([{ name: "Model kontrolü", uses: "kontrolün kendisi", detail: String(e).slice(0, 80) }]));
  }, []);
  if (!failed?.length) return null;
  return (
    <div role="alert" style={{ position: "sticky", top: 0, zIndex: 1000, background: "var(--sever)", color: "var(--ground)",
      padding: "var(--s-1) 16px", fontFamily: "var(--font-sans)", fontSize: 14, lineHeight: 1.4 }}>
      <strong>Model hatası — şu özellikler çalışmıyor:</strong>
      {failed.map((f) => (
        <div key={f.name}>{f.name} → {f.uses}{f.detail ? ` (${f.detail.slice(0, 80)})` : ""}</div>
      ))}
    </div>
  );
}
