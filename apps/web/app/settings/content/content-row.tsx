"use client";
import { useState } from "react";

export function ContentRow({ id, title, discussed }: { id: string; title: string; discussed: boolean }) {
  const [deleted, setDeleted] = useState(false);
  if (deleted) return null;
  return (
    <div className="memrow" data-hidden={discussed || undefined}>
      <p className="memrow__text">
        {title}
        {discussed && " — besprochen (konuşuldu)"}
      </p>
      <div className="memrow__actions">
        <button
          type="button"
          className="memrow__action memrow__action--destructive label"
          onClick={async () => {
            await fetch(`/api/content-log?id=${id}`, { method: "DELETE" });
            setDeleted(true);
          }}
        >
          löschen (sil)
        </button>
      </div>
    </div>
  );
}
