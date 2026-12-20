// TALİMAT DÖKÜMÜ (2026-10-24, uzh-prep tools/max-kural-denetimi.js için). Yayındaki session-start'ı dryRun ile çağırır ve
// MAX'ın o oturumda göreceği HER metni düz dosyaya yazar: sistem talimatı (önbellekli + dinamik, yönerge dahil) ve Lernplan'ın
// BÜTÜN punktları tam metin. dryRun yan etkisizdir (session-start: oturum satırı, kota, ayar yazımı yok) — betik DB'ye yazmaz.
//
//   cd ~/max && node --env-file=.env.local scripts/dryrun-dump.mjs [--out tmp] [--kombi bio-mol-01:lernen,bio-mol-01:pruefung,en-gram-01:lernen]
//   werkkurz/werkprova: üçüncü alan eser görevi <slug>[@seite] → examWerk, ör. de-oral-01:werkkurz:der-besuch-der-alten-dame@44
//
// Çıktı: <out>/dryrun-<subtopic>-<kind>.txt. ÇIKIŞ KODU: 0 = hepsi yazıldı · 1 = en az biri başarısız (sebep stderr) · 2 = ortam eksik.
// Ders kodu alt konudan çıkarılır (exam_syllabus_topics). Not: canlı istemci aynı bağlantıda tekrar eden kural satırlarını kısaltır;
// döküm onları KISALTMADAN gösterir.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const out = arg("--out", "tmp");
const kombi = arg("--kombi", "bio-mol-01:lernen,bio-mol-01:pruefung,en-gram-01:lernen").split(",").map((x) => x.trim().split(":")).filter((x) => x.length === 2 || x.length === 3);
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: pub, SUPABASE_SERVICE_ROLE_KEY: svc, MAX_USER_ID: userId } = process.env;
const zaman = new Date().toISOString();
if (!url || !pub || !svc || !userId) { console.error(`${zaman} dryrun-dump: HATA — SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY / SUPABASE_SERVICE_ROLE_KEY / MAX_USER_ID eksik (--env-file=.env.local?)`); process.exit(2); }
mkdirSync(out, { recursive: true });

async function fachVon(st) {
  const r = await fetch(`${url}/rest/v1/exam_syllabus_topics?select=subject_code&subtopic_id=eq.${encodeURIComponent(st)}&limit=1`, { headers: { apikey: svc, Authorization: `Bearer ${svc}` } });
  const j = await r.json().catch(() => []);
  return Array.isArray(j) && j[0]?.subject_code ? j[0].subject_code : null;
}

let fehler = 0;
for (const [st, kind, werkSpec] of kombi) {
  const [wid, ws] = (werkSpec ?? "").split("@");
  const examWerk = wid ? { id: wid, ...(ws ? { seiteBis: +ws } : {}) } : undefined;
  const tag = wid ? `-${wid}${ws ? `@${ws}` : ""}` : "";
  try {
    const fach = await fachVon(st);
    if (!fach) throw new Error(`Alt konu bulunamadı: ${st}`);
    const r = await fetch(`${url}/functions/v1/session-start`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${pub}` },
      body: JSON.stringify({ userId, examSubject: fach, examTopic: st, examKind: kind, examWerk, dryRun: true }) });
    const j = await r.json();
    if (!r.ok || !j.systemPrompt) throw new Error(`session-start ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
    const lp = j.lernplan ?? [];
    const txt = `# MAX dryRun — ${fach} / ${st} / ${kind}${tag} — ${new Date().toISOString()}
# scripts/dryrun-dump.mjs (yayındaki kod). Bölümler: SYSTEM PROMPT (cached + dynamic, yönerge dahil), ardından Lernplan'ın BÜTÜN
# punktları tam metin (punkt 1 başlangıç notu, 2+ punkt_abschliessen cevabı). Canlı istemci aynı bağlantıda daha önce gönderilmiş
# kural satırlarını «(Regeln wie in den vorigen Punkten — gelten unverändert weiter.)» ile kısaltır; döküm KISALTMADAN gösterir.
# Lernplan: ${lp.length} punkt.

===================== SYSTEM PROMPT — CACHED (${j.systemPrompt.cached.length} chars) =====================
${j.systemPrompt.cached}

===================== SYSTEM PROMPT — DYNAMIC (${j.systemPrompt.dynamic.length} chars; contains the directive) =====================
${j.systemPrompt.dynamic}
${lp.map((p) => `\n===================== PUNKT ${p.nr}/${p.von} — art=${p.art} rolle=${p.rolle} — ${p.titel} (${p.text.length} chars) =====================\n${p.text}`).join("\n")}
`;
    const f = join(out, `dryrun-${st}-${kind}${tag}.txt`);
    writeFileSync(f, txt);
    console.log(`${zaman} dryrun-dump: ${f} · ${txt.length} Zeichen · ${lp.length} Punkte`);
  } catch (e) {
    fehler++;
    console.error(`${zaman} dryrun-dump: HATA ${st}:${kind} — ${String(e?.message ?? e).slice(0, 200)}`);
  }
}
process.exit(fehler ? 1 : 0);
