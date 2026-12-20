// «MATERYALE BAK» ARACI (2026-10-11). Suat: «başka bir konudan soru sorarsam MAX o bölümün tam metnini anında çeksin —
// 110k'nın tamamı ulaşılabilir kalsın, ama masada yalnız o anki konu dursun» (kredi tasarrufu). MAX material_abrufen
// çağırır → arama burada. 2026-10-11 (max-d1, kayıpsızlık denetimi): yalnız exam_units'te aramak kavram metinlerinin
// %49'unu, PDF materyalinin %36'sını erişilemez bırakıyordu; ders önekleri de yanlıştı (Geschichte, Wirtschaft & Recht
// hiç bulunmuyordu). Artık dört kaynak + sayfalama, kırpma yok — bkz. lib/exam-material-search.ts,
// denetim: apps/web/scripts/lossless-check.mts.
import { searchMaterial } from "../../../../lib/exam-material-search";
import { paketAbrufen } from "../../../../lib/tagespaket-abruf";
import { werkAbschnitt } from "../../../../lib/werk-abruf";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const q = (u.searchParams.get("q") ?? "").trim();
  const fach = u.searchParams.get("subject") ?? "";
  const teil = Math.max(1, Number(u.searchParams.get("teil") ?? 1) || 1);
  if (q.length < 2) return Response.json({ ok: false, text: "Suchbegriff zu kurz." }); // «pH», «Ei» geçerli
  // 2026-10-24: «paket <Begriff> <feld>» → günlük paketin punkta girmeyen kısmı (lib/tagespaket-abruf.ts).
  const pk = /^paket\s+(.+?)\s+(musterantwort|beispiele|fragetypen|aufgabe)$/i.exec(q);
  if (pk) return Response.json({ ok: true, text: await paketAbrufen(pk[1], pk[2].toLowerCase()) });
  // 2026-10-24 (wd-1): «werk <slug> <abschnitt-id | seite N>» → Werkdossier-Abschnitt, Spoiler-Grenze im Code (lib/werk-abruf.ts).
  const wk = /^werk\s+([a-z0-9-]+)\s+(.+)$/i.exec(q);
  // Teil als Werkzeug-Parameter (teil=2) statt im Text → an «… teil N» anhängen.
  if (wk) return Response.json({ ok: true, text: await werkAbschnitt(wk[1].toLowerCase(), teil > 1 && !/\bteil\s*\d+\s*$/i.test(wk[2]) ? `${wk[2]} teil ${teil}` : wk[2]) });
  const r = await searchMaterial(q, fach, teil);
  if (!r.treffer) return Response.json({ ok: true, text: `Im Lernheft dieses Fachs steht nichts zu «${q}». Sag ihm das ehrlich und erfinde nichts.` });
  const n = Math.min(teil, r.teile);
  const weiter = n < r.teile ? `\n\n(Teil ${n} von ${r.teile}. Steht die Antwort hier nicht, ruf material_abrufen mit demselben Begriff und teil=${n + 1} auf — oder mit einem genaueren Begriff.)` : "";
  return Response.json({ ok: true, teile: r.teile, text: `LERNHEFT-AUSZUG zu «${q}» (wörtlich, nur dafür verwenden; Teil ${n}/${r.teile}):\n\n${r.text}${weiter}` });
}
