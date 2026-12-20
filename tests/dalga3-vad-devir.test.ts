// 2026-12-04: Lernen sessizlik eşiği ilk bağlantıda 2000 ms idi ama bağlantı devrinde (session-relay, ~8 dk'da bir) 1200 kalmıştı →
// devirden sonra MAX Suat'ın düşünme duraklamasında yine söze giriyordu. İki yol aynı değeri kullanmalı.
import { assertEquals } from "jsr:@std/assert@1";
Deno.test("Lernen/Prüfung sessizlik eşiği: ilk bağlantı = devir", () => {
  const src = Deno.readTextFileSync(new URL("../apps/web/app/call/page.tsx", import.meta.url));
  const ilk = /silenceDurationMs: examSubject \? \(examKind === "lernen" \? (\d+) : (\d+)\)/.exec(src);
  const devir = /silenceMs: examFachRef\.current \? \(examKindRef\.current === "lernen" \? (\d+) : (\d+)\)/.exec(src);
  if (!ilk || !devir) throw new Error("eşik satırları bulunamadı");
  assertEquals([devir[1], devir[2]], [ilk[1], ilk[2]]);
});
