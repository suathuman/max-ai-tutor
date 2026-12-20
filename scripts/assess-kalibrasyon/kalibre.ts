// Notlayıcı kalibrasyonu — deno run -A --env-file=../../.env.local kalibre.ts
// Beklenen: stark ≥4.5 · mittel 3.5–4.5 · schwach ≤3 · sıra stark > mittel > schwach · aynı döküm iki koşuda ≤0.5 fark.
import { createClient } from "npm:@supabase/supabase-js@2";
import { assessPrompt, callAssessModel, normalizeAssessment } from "../../supabase/functions/_shared/exam-assess.ts";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const { data: items } = await db.from("exam_official_items").select("id, text_de").contains("covers", ["chem-atom2-01"]);
const key = Deno.env.get("GEMINI_API_KEY")!;
const bek: Record<string, [number, number]> = { stark: [4.5, 6], mittel: [3.5, 4], schwach: [1, 3], lernen: [3, 4], flussig: [1, 3] };
const sonuc: Record<string, (number | null)[]> = {};
let fail = 0;
for (const ad of ["stark", "mittel", "schwach", "lernen", "flussig"]) {
  const transcript = Deno.readTextFileSync(new URL(`./${ad}.txt`, import.meta.url));
  sonuc[ad] = [];
  for (let k = 0; k < 2; k++) {
    const p = assessPrompt({ subjectName: "Chemie", examLanguage: "de", kind: ad === "lernen" ? "lernen" : "pruefung", learnerName: "Suat", nativeNameDe: "Türkisch", targetGrade: 5,
      concepts: ["Element und Isotope"], officialItems: (items ?? []) as { id: string; text_de: string }[], transcript });
    const r = await callAssessModel(key, p);
    if (!r.ok) { console.log(ad, "HATA", r.status); fail++; continue; }
    const a = normalizeAssessment(r.json, transcript);
    sonuc[ad].push(a.grade);
    console.log(`${ad.padEnd(7)} #${k + 1} not ${a.grade} · dims ${JSON.stringify(a.dims)} · selbst ${a.selbststaendigkeit}% · ${a.bestehen} · items ${a.items.map((i) => i.status[0]).join("")} · fragen ${(a.fragen||[]).map((f)=>({selbst:"s",mit_hilfe:"h",falsch:"F",nicht_beantwortet:"N"} as Record<string,string>)[f.ergebnis]).join("")} · belege ${a.belege.length}${a.regel?.length ? " · KURAL: " + a.regel.join("; ") : ""}`);
  }
}
const ort = (x: (number | null)[]) => { const v = x.filter((n): n is number => n !== null); return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length); };
for (const [ad, [lo, hi]] of Object.entries(bek)) {
  const m = ort(sonuc[ad]), v = sonuc[ad].filter((n): n is number => n !== null);
  const ok = m >= lo && m <= hi, stabil = v.length === 2 && Math.abs(v[0] - v[1]) <= 0.5;
  if (!ok || !stabil) fail++;
  console.log(`${ok && stabil ? "✓" : "✗"} ${ad}: ort ${m.toFixed(2)} (beklenen ${lo}–${hi}) · fark ${v.length === 2 ? Math.abs(v[0] - v[1]) : "?"}`);
}
const sira = ort(sonuc.stark) > ort(sonuc.mittel) && ort(sonuc.mittel) > ort(sonuc.schwach);
if (!sira) fail++;
console.log(`${sira ? "✓" : "✗"} sıra stark > mittel > schwach`);
/* eksen bağımsızlığı: akıcı ama yanlış → Darstellung ≥ Verständnis + 1.5 */
console.log("(eksen ayrımı yukarıdaki flussig satırlarında: darstellung yüksek, verstaendnis düşük olmalı)");
console.log(fail ? `✗ ${fail} sorun` : "✓ kalibrasyon geçti");
Deno.exit(fail ? 1 : 0);
