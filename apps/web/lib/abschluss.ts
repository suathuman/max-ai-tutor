// OTOMATİK KAPANIŞ KOŞULU (2026-10-14) — call/page.tsx sitzung_abschliessen. Saf fonksiyon: kredisiz test edilebilsin.
// Yalnız DOĞAL SON: Lernen'de plan (Nochmal turu dahil) bitti; werkkurz/werkbegleitung/werkrueckblick'te Redezeit doldu; öteki
// sınavlarda en az 12 dakika geçti. Sessizlik/bağlantı kopması bu fonksiyona hiç gelmez (yalnız MAX'ın araç çağrısı).
// 2026-11-15 (Suat: gerçek süre + ekranda saat): ekranın 20 dk sınav saatini tuttuğu kiplerde (pruefung, vertiefung, gesamt, werk,
// werkprova — session-start «pruefungsZeit» gönderir) kapanış YALNIZ saat 20:00'ye ulaşınca. Eski 12 dk kuralı bu kiplerde yok;
// hazırlık dakikaları bağlantı başından sayıldığı için «minuten» burada ölçü olamaz. Lernen değişmedi.
// A7 (2026-11-20): Lernen with the Satzbau quota (satzbau given): fewer than `soll` cycles → refused ONCE (satzbau.abgelehnt then
// true), or passes from minute `kacisMin` — the gate never traps the session.
export function abschlussErlaubt(a: { lernplan: boolean; planFertig: boolean; kind: string | null; redeEnde: boolean; minuten: number; pruefungsUhr?: boolean; pruefungEnde?: boolean;
  satzbau?: { zyklen: number; soll: number; abgelehnt: boolean; kacisMin: number } }): boolean {
  if (a.lernplan) return a.planFertig && (!a.satzbau || a.satzbau.zyklen >= a.satzbau.soll || a.satzbau.abgelehnt || a.minuten >= a.satzbau.kacisMin);
  if (a.pruefungsUhr) return Boolean(a.pruefungEnde);
  if (a.kind === "werkkurz" || a.kind === "werkprova" || a.kind === "werkbegleitung" || a.kind === "werkrueckblick") return a.redeEnde;
  return a.minuten >= 12;
}

/* 2026-11-27 (91c82897, Suat: «Wir können abschließen» → MAX «wir machen also weiter» + Zeichenaufgabe): Lernen refused every
   close before the plan was done, even when HE asked to stop. His explicit wish to end now always closes the session (the
   unfinished units stay open and come back — they are not marked done). Only first-person / «wir» wishes count, so a sentence
   about a finished reaction («die Reaktion ist abgeschlossen») does not. */
const ENDE_WUNSCH = /\b(wir (k[öo]nnen|sind|machen) (jetzt |heute |hier )?(abschlie(ß|ss)en|fertig|schluss|aufh[öo]ren)|lass(t)? uns (jetzt |heute |f[üu]r heute )?(aufh[öo]ren|abschlie(ß|ss)en|schluss machen)|ich (will|m[öo]chte|muss) (jetzt |heute )?(aufh[öo]ren|beenden|abschlie(ß|ss)en|gehen|schluss machen)|(die |diese )?(sitzung|stunde|lektion) (jetzt )?(beenden|abschlie(ß|ss)en)|schluss f[üu]r heute|(heute|f[üu]r heute) (ist|sind wir) fertig|bitirelim|bitirebiliriz|bitirmek istiyorum|yeter bug[üu]nl[üu]k|let'?s (stop|finish|end)|i (want|need) to (stop|finish|end)|on (arr[êe]te|peut arr[êe]ter))\b/i;
export function suatWillBeenden(letzterBeitrag: string): boolean {
  return ENDE_WUNSCH.test(String(letzterBeitrag || ""));
}
