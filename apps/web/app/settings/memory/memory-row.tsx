"use client";
// MAX-GELISTIRME.md §5.8 /settings/memory — her satır: metin + iki sessiz
// eylem: sabitle / gizle. Silme YOK (kullanıcı kararı 2026-08-01: "hafizayi
// silme... hicbir zaman yanlislikla yapmayalim" — kazara hafıza kaybı
// riskini tamamen ortadan kaldırmak için silme butonu UI'dan kaldırıldı;
// istemediği bir anıyı "gizle" ile Max'ın konuşurken kullanmasını
// engelleyebiliyor, kalıcı silme olmadan).
import { useState } from "react";

export function MemoryRow({
  id,
  text,
  textTr,
  pinned,
  hidden,
}: {
  id: string;
  text: string;
  textTr?: string | null;
  pinned: boolean;
  hidden: boolean;
}) {
  const [state, setState] = useState({ pinned, hidden });
  const [pending, setPending] = useState(false);

  async function patch(field: "userPinned" | "userHidden", value: boolean) {
    setPending(true);
    try {
      await fetch("/api/settings/memory", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, [field]: value }),
      });
      setState((s) => ({ ...s, [field === "userPinned" ? "pinned" : "hidden"]: value }));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="memrow" data-hidden={state.hidden || undefined}>
      <p className="memrow__text">
        {text}
        {textTr && ` (${textTr})`}
      </p>
      <div className="memrow__actions">
        <button
          type="button"
          className="memrow__action label"
          data-active={state.pinned || undefined}
          disabled={pending}
          onClick={() => patch("userPinned", !state.pinned)}
        >
          {state.pinned ? "fixiert (sabit)" : "fixieren (sabitle)"}
        </button>
        <button
          type="button"
          className="memrow__action label"
          data-active={state.hidden || undefined}
          disabled={pending}
          onClick={() => patch("userHidden", !state.hidden)}
        >
          {state.hidden ? "verborgen (gizli)" : "verbergen (gizle)"}
        </button>
      </div>
    </div>
  );
}
