"use client";
import { useState } from "react";

export function EventRow({ id, title, occursAt }: { id: string; title: string; occursAt: string }) {
  const [deleted, setDeleted] = useState(false);
  if (deleted) return null;
  return (
    <div className="memrow">
      <p className="memrow__text">
        {title} — {occursAt}
      </p>
      <div className="memrow__actions">
        <button
          type="button"
          className="memrow__action memrow__action--destructive label"
          onClick={async () => {
            await fetch(`/api/events?id=${id}`, { method: "DELETE" });
            setDeleted(true);
          }}
        >
          löschen (sil)
        </button>
      </div>
    </div>
  );
}
