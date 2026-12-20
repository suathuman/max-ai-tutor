// DRY, writes nothing: DALGA5_BIRIM off vs on over every paper in data/konu-pdf (same builder slice as uzh-prep max-gunluk.js).
const fs = require("fs");
const src = fs.readFileSync("/path/to/projects/max-wt/dalga5-oturum-kalitesi/scripts/exam-sync.mjs", "utf8");
const a = src.indexOf("function buildUnits"), b = src.indexOf("async function writeConceptsStable");
const mk = () => new Function("createHash", src.slice(a, b) + "\nreturn buildUnits;")(require("crypto").createHash);
const K = "~/UZH/uzh-prep/data/konu-pdf/"; const wc = (t) => (String(t || "").match(/\S+/g) || []).length;
const st = {};
for (const f of fs.readdirSync(K).filter((x) => /^[a-z]+-p.*\.json$/.test(x))) {
  let d; try { d = JSON.parse(fs.readFileSync(K + f, "utf8")); } catch { continue; } if (d.durum === "devredildi") continue;
  const fach = f.split("-")[0]; const s = st[fach] ??= { maddeler: 0, tanimKurz: 0, neuTV: 0, neuVV: 0, vorWAlt: 0, vorWNeu: 0, tanimEAlt: 0, tanimENeu: 0, wortAlt: 0, wortNeu: 0 };
  (d.maddeler || []).forEach((m, i) => {
    const c = { id: `${f}#${i}`, subtopic_id: "x", term_de: m.terimDe };
    delete process.env.DALGA5_BIRIM; let o; try { o = mk()(c, m).units; } catch { return; }
    process.env.DALGA5_BIRIM = "1"; const n = mk()(c, m).units;
    s.maddeler++;
    const g = (u, k) => u.find((x) => x.id === `${c.id}:${k}`);
    if (g(n, "tanim-vertiefung")) s.neuTV++; if (g(n, "vor-vertiefung")) s.neuVV++;
    if (g(o, "tanim") && wc(g(n, "tanim")?.erwartet) < wc(g(o, "tanim")?.erwartet)) s.tanimKurz++;
    s.vorWAlt += wc(g(o, "vor")?.inhalt); s.vorWNeu += wc(g(n, "vor")?.inhalt); s.tanimEAlt += wc(g(o, "tanim")?.erwartet); s.tanimENeu += wc(g(n, "tanim")?.erwartet);
    s.wortAlt += wc(o.map((x) => x.inhalt).join(" ")); s.wortNeu += wc(n.map((x) => x.inhalt).join(" "));
  });
}
const T = {}; for (const [f, s] of Object.entries(st)) { for (const k in s) T[k] = (T[k] || 0) + s[k]; console.log(f.padEnd(6), JSON.stringify(s)); }
console.log("TOTAL ", JSON.stringify(T));
// German content check: every old line (≥25 chars, no Turkish letters, not «(TR:») must still appear in the new units
let lost = 0, lines = 0; const ex = [];
for (const f of fs.readdirSync(K).filter((x) => /^[a-z]+-p.*\.json$/.test(x))) {
  let d; try { d = JSON.parse(fs.readFileSync(K + f, "utf8")); } catch { continue; } if (d.durum === "devredildi") continue;
  (d.maddeler || []).forEach((m, i) => { const c = { id: "x", subtopic_id: "x", term_de: m.terimDe };
    delete process.env.DALGA5_BIRIM; let o; try { o = mk()(c, m).units; } catch { return; } process.env.DALGA5_BIRIM = "1"; const n = mk()(c, m).units;
    const N = n.map((u) => `${u.inhalt}\n${u.erwartet ?? ""}`).join("\n").replace(/\s+/g, " ");
    for (const u of o) for (const z of String(u.inhalt).split(/\n|(?<=[.!?])\s+/)) { const t = z.replace(/^(EINSTIEG \(aus dem Alltag\)|VORAUSSETZUNGEN|ALLTAGSBEISPIELE):\s*/, "").trim(); if (t.length < 25 || /[ışğİ]|\(TR:|^TR:/.test(t)) continue; lines++; if (!N.includes(t.replace(/\s+/g, " ").replace(/ \(TR: .*$/, ""))) { lost++; if (ex.length < 400) ex.push(`${f}#${i} ${u.id.split(":")[1]}: ${t.slice(0, 90)}`); } }
  });
}
console.log("German lines", lines, "lost", lost); ex.forEach((x) => console.log("  ", x));
