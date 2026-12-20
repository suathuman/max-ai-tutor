"use client";
// FUNDAMENT.md §7.3 "app_opened" (2026-08-03). Sunucu bileşeninde (page.tsx)
// tespit edilemez — kaynak (ikon/bildirim/doğrudan) yalnız tarayıcıda bilinir
// (PWA standalone display-mode, ya da bildirimden gelen ?source= parametresi).
// Görsel hiçbir şey render etmiyor, tek seferlik bir efekt.
import { useEffect } from "react";
import { captureEvent } from "@max/core/api";

const USER_ID = process.env.NEXT_PUBLIC_MAX_USER_ID ?? "";

export function AppOpenedTracker() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromNotification = params.get("source") === "notification";
    const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches;
    captureEvent(USER_ID, "app_opened", {
      source: fromNotification ? "notification" : isStandalone ? "icon" : "direct",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
