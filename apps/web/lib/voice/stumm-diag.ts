// STALL SELF-DIAGNOSIS (2026-12-02). Pure. When a reply nudge / a stall relay fires, webrtc-client logs ONE compact `diag` event:
// which server messages arrived since Suat's last transcript (by key), how many mic frames we SENT since then, the socket's bufferedAmount.
// Reading: rx=… empty → the server sent NOTHING (server/network side); only usage/tc without audio → the model ended an EMPTY turn;
// tx=0 → our mic stream never went out (client side); buf>0 → the send queue is backed up.

const ABK: Record<string, string> = {
  inputTranscription: "iT", outputTranscription: "oT", modelTurn: "mT", turnComplete: "tc", generationComplete: "gc", interrupted: "int",
  usageMetadata: "use", toolCall: "tool", toolCallCancellation: "tcc", goAway: "away", sessionResumptionUpdate: "res", setupComplete: "set",
  waitingForInput: "wait", serverContent: "sc",
};

/** Keys of one server payload, abbreviated (serverContent is expanded into its sub-keys). */
export function nachrichtSchluessel(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return ["?"];
  const out: string[] = [];
  for (const k of Object.keys(payload as Record<string, unknown>)) {
    if (k === "serverContent") {
      const sc = (payload as { serverContent?: Record<string, unknown> }).serverContent;
      const sub = sc && typeof sc === "object" ? Object.keys(sc) : [];
      if (!sub.length) out.push("sc");
      for (const s of sub) out.push(ABK[s] ?? s.slice(0, 6));
    } else out.push(ABK[k] ?? k.slice(0, 6));
  }
  return out;
}

export function zaehle(map: Record<string, number>, keys: string[]): void {
  for (const k of keys) map[k] = (map[k] ?? 0) + 1;
}

/** «rx=iT:2,use:1|tx=37|buf=0|dt=6.7|why=reply» — ≤ 120 chars (latency-log keeps 120 for `diag`). */
export function diagFormat(i: { rx: Record<string, number>; audioGesendet: number; buffered: number; seitMs: number; grund: string }): string {
  const rx = Object.entries(i.rx).map(([k, n]) => `${k}:${n}`).join(",") || "-";
  return `rx=${rx}|tx=${i.audioGesendet}|buf=${i.buffered}|dt=${(i.seitMs / 1000).toFixed(1)}|${i.grund}`.slice(0, 120);
}
