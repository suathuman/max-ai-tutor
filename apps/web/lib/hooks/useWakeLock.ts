"use client";
// Source: MAX.md §16.6 PWA gereksinimleri — seans sırasında ekran kapanmasın.
import { useEffect, useRef } from "react";

export function useWakeLock(active: boolean) {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;

    let cancelled = false;

    async function acquire() {
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
      } catch {
        // Best-effort — iOS PWA'da güvenilmez olduğu §16.6'da zaten kabul edildi.
      }
    }

    acquire();

    return () => {
      cancelled = true;
      sentinelRef.current?.release().catch(() => {});
      sentinelRef.current = null;
    };
  }, [active]);
}
