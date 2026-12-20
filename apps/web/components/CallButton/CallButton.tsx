"use client";
// MAX-DESIGN.md §9.2 — CallButton. Normal butondan farkı: içinde mini bir
// İz var (mode='idle'). CTA metni sabit "ANRUFEN" — kişilik display
// satırında yaşıyor (§15.2), burada değil.
import { useRouter } from "next/navigation";
import { Trace } from "../Trace/Trace";
import "./CallButton.css";

export interface CallButtonProps {
  /** Bekleyen sesli mesaj varsa izin rengi --max olur, nefes hızlanır. */
  waiting?: boolean;
  label?: string; // varsayılan "ANRUFEN"
}

export function CallButton({ waiting = false, label = "LOS QUATSCHEN" }: CallButtonProps) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="cta"
      data-waiting={waiting || undefined}
      onClick={() => router.push("/call")}
    >
      <span className="cta__trace" aria-hidden="true">
        <Trace mode="idle" height={56} accent={waiting ? "max" : undefined} />
      </span>
      <span className="cta__label label">{label}</span>
    </button>
  );
}
