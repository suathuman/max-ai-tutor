const j = require("./units-all.json");
const W = (t) => new Set((String(t || "").toLowerCase().normalize("NFC").match(/\p{L}{5,}/gu) || []));
const wc = (t) => (String(t || "").match(/\S+/g) || []).length;
const by = new Map();
for (const r of j.rows) { const c = by.get(r.concept_id) || {}; c[r.id.split(":").pop()] = r; c.sub = r.subtopic_id; by.set(r.concept_id, c); }
const fach = (s) => String(s || "?").split("-")[0];
const stat = {}; const ex = [];
for (const [cid, c] of by) {
  if (!c.kern) continue;
  const f = fach(c.sub); const s = stat[f] ??= { konzepte: 0, tanim: 0, tanimVoll: 0, tanimLang: 0, vor: 0, vorVoll: 0, vorLang: 0 };
  s.konzepte++;
  const kernTxt = String(c.kern.inhalt).split(/\nGERÜST:|\nPRÜFUNGSSÄTZE/)[0]; const K = W(kernTxt);
  const cov = (t) => { const T = W(t); return K.size ? [...K].filter((w) => T.has(w)).length / K.size : 0; };
  if (c.tanim) { s.tanim++; const cv = cov(c.tanim.erwartet || c.tanim.inhalt); const n = wc(c.tanim.erwartet); if (cv >= 0.5) s.tanimVoll++; if (n >= 80) s.tanimLang++; if (c.sub === "gesch-usa-02") ex.push(["tanim", cid.slice(0, 8), n, cv.toFixed(2)]); }
  if (c.vor) { s.vor++; const cv = cov(c.vor.inhalt); const n = wc(c.vor.inhalt); if (cv >= 0.5) s.vorVoll++; if (n >= 250) s.vorLang++; if (c.sub === "gesch-usa-02") ex.push(["vor", cid.slice(0, 8), n, cv.toFixed(2)]); }
}
const T = { konzepte: 0, tanim: 0, tanimVoll: 0, tanimLang: 0, vor: 0, vorVoll: 0, vorLang: 0 };
for (const [f, s] of Object.entries(stat).sort()) { console.log(f.padEnd(8), JSON.stringify(s)); for (const k in T) T[k] += s[k]; }
console.log("TOTAL   ", JSON.stringify(T)); console.log("gesch-usa-02:", ex);
