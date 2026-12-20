const LA = await import("../../supabase/functions/_shared/lern-auswahl.ts");
const qs = (JSON.parse(Deno.readTextFileSync(Deno.args[0])) as any[]).filter((q) => LA.FORM_ARTIK_QUELLEN.has(q.source));
const temiz = JSON.parse(Deno.readTextFileSync("~/UZH/uzh-prep/data/sbfi-soru-temiz.json")).gorevler ?? {};
const n = (t: string) => String(t).replace(/\s+/g, " ").trim();
const gorevler: Record<string, unknown> = {}; let sbfiOhneId = 0;
for (const q of qs) { const a = n(q.question_de), b = LA.formArtikTemiz(a); if (a === b) continue;
  const id = q.source === "sbfi_aufgabe" ? q.source_ref : null; if (!id) { sbfiOhneId++; }
  gorevler[id ?? `sbfi:${q.id}`] = { soru: b, _quelle: q.source, _schonInSbfiSoruTemiz: Boolean(id && temiz[id]), _entfernt: a.length - b.length, _grund: "FA: Punktzahl vor Imperativ / leere Antwortfelder (MAX edge formArtikTemiz, 2026-11-22)" }; }
Deno.writeTextFileSync(Deno.args[1], JSON.stringify({ _hakkinda: "Vorschlag für data/sbfi-soru-temiz.json (gorevler.{id}.soru) — NICHT geschrieben; soru = question_de (live, GET 2026-11-22) ohne Formreste. anahtar[] nicht betroffen.", gorevler }, null, 1));
console.log(Object.keys(gorevler).length, "rows;", sbfiOhneId, "sbfi without id;", Object.values(gorevler).filter((g: any) => g._schonInSbfiSoruTemiz).length, "already in sbfi-soru-temiz");
