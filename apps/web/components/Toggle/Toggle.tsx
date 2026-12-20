"use client";
// MAX-DESIGN.md §9.4 — gerçek toggle, durum görsel olarak belli, pill buton
// değil. call/page.tsx'teki UNTERTITEL kontrolüyle aynı görsel dil,
// paylaşılan tek bileşene çıkarıldı (settings ekranı da kullanıyor).
import "./Toggle.css";

export interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}

export function Toggle({ checked, onChange, label }: ToggleProps) {
  return (
    <button type="button" className="tg" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}>
      <span className="tg__label">{label}</span>
      <span className="tg__track" aria-hidden="true">
        <span className="tg__thumb" />
      </span>
    </button>
  );
}
