"use client";
// SPRACHEN.md §7.1 — öğrenilen dil seçimi. Aktif: de, de-CH. Kilitli
// (fr, en): "bald" rozeti, tıklanınca language_interest'e kaydedilir,
// seçilemez.
import { useEffect, useState } from "react";

interface LanguageRow {
  code: string;
  nameNative: string;
  nameDe: string;
  kind: string;
  comingSoon: boolean;
  sortOrder: number;
}

export function TargetLanguageSelect({ onSelect }: { onSelect: (code: string) => void }) {
  const [languages, setLanguages] = useState<LanguageRow[] | null>(null);
  const [selected, setSelected] = useState<string | null>("de");
  const [interested, setInterested] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch("/api/languages")
      .then((r) => r.json())
      .then((data: { languages: LanguageRow[] }) => {
        setLanguages(data.languages.filter((l) => l.kind === "target" || l.kind === "both").sort((a, b) => a.sortOrder - b.sortOrder));
      })
      .catch(() => setLanguages([]));
  }, []);

  function pick(code: string) {
    setSelected(code);
    onSelect(code);
  }

  async function markInterest(code: string) {
    setInterested((prev) => new Set(prev).add(code));
    try {
      await fetch("/api/settings/language", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interestedIn: code }),
      });
    } catch {
      // sessiz — bu bir "tıklama sayılıyor" sinyali, kritik değil
    }
  }

  if (!languages) return null;

  return (
    <div className="langsel">
      {languages.map((lang) => {
        const isLocked = lang.comingSoon;
        const subline = lang.code === "de-CH" ? "Ihr redet beide Mundart" : lang.code === "de" ? "Hochdeutsch" : null;
        return (
          <button
            key={lang.code}
            type="button"
            className={`langsel__row ${selected === lang.code ? "langsel__row--selected" : ""} ${isLocked ? "langsel__row--locked" : ""}`}
            onClick={() => (isLocked ? void markInterest(lang.code) : pick(lang.code))}
            aria-pressed={selected === lang.code}
          >
            <span className="langsel__radio" aria-hidden="true">
              {selected === lang.code ? "●" : "○"}
            </span>
            <span className="langsel__label">
              <span className="langsel__name">{lang.nameNative}</span>
              {subline && <span className="langsel__sub">{subline}</span>}
            </span>
            {isLocked && <span className="langsel__badge">{interested.has(lang.code) ? "bildirilecek" : "bald"}</span>}
          </button>
        );
      })}
      <style>{`
        .langsel { display: grid; gap: var(--s-2); }
        .langsel__row {
          display: flex; align-items: center; gap: var(--s-3);
          padding: var(--s-3) var(--s-4); border: 1px solid var(--line);
          border-radius: var(--radius-md, 8px); background: none; cursor: pointer;
          text-align: left; font: inherit; color: var(--ink);
        }
        .langsel__row--selected { border-color: var(--ink); }
        .langsel__row--locked { opacity: 0.55; cursor: default; }
        .langsel__radio { font-size: 1rem; color: var(--ink-muted); flex-shrink: 0; }
        .langsel__label { display: grid; gap: 2px; flex: 1; }
        .langsel__name { }
        .langsel__sub { font-size: 0.85em; color: var(--ink-muted); }
        .langsel__badge {
          font-size: 0.75em; text-transform: uppercase; letter-spacing: 0.04em;
          color: var(--ink-muted); flex-shrink: 0;
        }
      `}</style>
    </div>
  );
}
