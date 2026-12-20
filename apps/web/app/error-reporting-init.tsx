"use client";
// FUNDAMENT.md §7.5 (2026-08-03) — global client hata yakalama, tek sefer.
import { useEffect } from "react";
import { installGlobalErrorReporting } from "../lib/monitoring/sentry";

export function ErrorReportingInit() {
  useEffect(() => {
    installGlobalErrorReporting();
  }, []);
  return null;
}
