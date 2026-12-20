// DRY RUN, writes nothing: buildUnits of the worktree exam-sync, gesch-usa-02 only, DALGA5_BIRIM off vs on; off is checked against the DB copy.
const fs = require("fs"), path = require("path");
const src = fs.readFileSync("/path/to/projects/max-wt/dalga5-oturum-kalitesi/scripts/exam-sync.mjs", "utf8");
const a = src.indexOf("function buildUnits"), b = src.indexOf("async function writeConceptsStable");
const mk = () => new Function("createHash", src.slice(a, b) + "\nreturn [buildUnits, typeof kagitEkleri === 'function' ? kagitEkleri : null];")(require("crypto").createHash);
const db = require("./units-all.json").rows.filter((r) => r.subtopic_id === "gesch-usa-02");
const K = "~/UZH/uzh-prep/data/konu-pdf/";
const wc = (t) => (String(t || "").match(/\S+/g) || []).length;
const concepts = [...new Set(db.map((r) => r.concept_id))];
for (const cid of concepts) {
  const tanimDb = db.find((r) => r.id === `${cid}:tanim`);
  let hit = null;
  for (const f of fs.readdirSync(K).filter((x) => /^ges-p.*\.json$/.test(x))) {
    const d = JSON.parse(fs.readFileSync(K + f, "utf8"));
    (d.maddeler || []).forEach((m, i) => { if (m.tanimDe && tanimDb && String(tanimDb.erwartet).slice(0, 60) === String(m.tanimDe).replace(/\*\*/g, "").trim().slice(0, 60)) hit = { f, i, m, d }; });
  }
  if (!hit) { console.log(cid.slice(0, 8), "no paper match"); continue; }
  const c = { id: cid, subtopic_id: "gesch-usa-02", term_de: hit.m.terimDe };
  delete process.env.DALGA5_BIRIM; const [bu0, ke0] = mk(); const ek = ke0 ? (ke0(hit.d, hit.d.maddeler.map(() => true)).ek || [])[hit.i] : undefined;
  const alt = bu0(c, hit.m, ek).units;
  process.env.DALGA5_BIRIM = "1"; const [bu1] = mk(); const neu = bu1(c, hit.m, ek).units;
  const dbVor = db.find((r) => r.id === `${cid}:vor`);
  console.log(`\n${cid.slice(0, 8)} «${hit.m.terimDe}» (${hit.f} madde ${hit.i + 1}) — off==DB: vor ${alt.find((u) => u.id.endsWith(":vor"))?.inhalt === dbVor?.inhalt}, tanim ${alt.find((u) => u.id.endsWith(":tanim"))?.erwartet === tanimDb?.erwartet}`);
  for (const key of ["vor", "vor-vertiefung", "tanim", "tanim-vertiefung"]) {
    const o = alt.find((u) => u.id === `${cid}:${key}`), n = neu.find((u) => u.id === `${cid}:${key}`);
    console.log(`  ${key.padEnd(17)} inhalt ${wc(o?.inhalt)} → ${wc(n?.inhalt)} Wörter · erwartet ${wc(o?.erwartet)} → ${wc(n?.erwartet)}`);
  }
  const all = (u) => u.map((x) => `${x.inhalt} ${x.erwartet ?? ""}`).join(" ");
  console.log(`  units ${alt.length} → ${neu.length} · total words ${wc(all(alt))} → ${wc(all(neu))}`);
  const tn = neu.find((u) => u.id === `${cid}:tanim`); console.log(`  new card: «${tn?.erwartet}»`);
}
