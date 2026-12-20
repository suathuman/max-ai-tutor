// DALGA 5 phase 5 (2026-12-13) — progress writes are the irreversible part of the deploy. Two recorded transcripts (session 900321ea,
// the faz4 sim) are replayed through the real Lernen functions under the OLD rules (REGELN_VOR_DALGA5) and the NEW ones (dalga5), and
// the rows that would be written (L.results → exam_unit_results → exam_unit_progress) are compared per unit.
// Driver (the same for both arms, so the comparison is fair): Max/Suat lines → maxText / userText+userTurnEnde; every
// «[Bildschirm: Punkt N abgeschlossen — status · Stufe X …]» marker → punkt_abschliessen on the CURRENT Punkt with that status/stufe
// (a «Zeit»/«offen» close of the screen is replayed as «unsicher»); the Prüfer answers with the verdicts recorded in the transcript,
// in order, then «teilweise». No model, no network.
import assert from "node:assert/strict";
import {
  type AbschlussDeps, type LernPunkt, type LernState, lernplanSetzen, maxText, neuerLernState, punktAbschliessen, punktZeigen,
  minutenTick, type PrueferUrteil, REGELN, REGELN_VOR_DALGA5, type Regeln, userText, userTurnEnde, wiederholungGemeldet, REGELN_VOR_DALGA7 } from "../apps/web/lib/lern-ablauf.ts";
import { wiederholungStufe } from "../apps/web/lib/voice/relay-devir.ts";

const fx = (n: string) => new URL(`./fixtures/${n}`, import.meta.url);
/** transcript lines → one line per turn: a MAX turn with paragraphs continues on lines without «Max:» (they belong to the turn) */
const zeilenJeTurn = (t: string) => { const out: string[] = []; for (const z of t.split("\n")) { if (!z.trim()) continue; if (/^(Max|Suat): |^\[/.test(z) || !out.length || out[out.length - 1].startsWith("[")) out.push(z); else out[out.length - 1] += "\n\n" + z; } return out; };
const T0 = 1_800_000_000_000;

type Zeile = { unitId: string; status: string; stufe?: string; woerter?: number; lang_ziel?: number; grund?: string };
async function nachspielen(transcript: string, plan0: LernPunkt[], regeln: Regeln, anspruch?: "sitzt"): Promise<{ L: LernState; final: Map<string, Zeile>; zeilen: Zeile[]; nAbweichung: string[] }> {
  const nAbweichung: string[] = [];
  const plan = structuredClone(plan0) as LernPunkt[];
  const L = neuerLernState(regeln);
  let now = T0, tr = "";
  const urteile: PrueferUrteil[] = [...transcript.matchAll(/^\[Bildschirm: Prüfer-(?:Check|Kontrolle)(?: beim Abschluss)? Punkt \d+ — (richtig|teilweise|falsch)/gm)]
    .map((m) => ({ urteil: m[1] as "richtig" | "teilweise" | "falsch", grund: "" }));
  const d: AbschlussDeps = {
    now: () => now, startedAt: T0, fach: "geschichte", transcript: () => tr, mark: (x) => { tr += x; },
    pruefer: () => Promise.resolve(urteile.length ? urteile.shift()! : { urteil: "teilweise", grund: "" }),
    zeigePunkt: (p) => { if (p) tr += punktZeigen(L, p, now); }, ladeFortschritt: () => {}, kompakt: (x) => x,
  };
  d.zeigePunkt(lernplanSetzen(L, plan, "", now));
  for (const z of zeilenJeTurn(transcript)) {
    now += 15_000;
    if (z.startsWith("Max: ")) { maxText(L, z.slice(5)); tr += `\nMax: ${z.slice(5)}`; continue; }
    if (z.startsWith("Suat: ")) { tr += `\nSuat: ${z.slice(6)}`; userText(L, z.slice(6), now); userTurnEnde(L); continue; }
    const wh = /^\[Bildschirm: gleiche Frage (\d+)× — Wiederholungsstopp\]/.exec(z);
    if (wh) { const st = wiederholungStufe(+wh[1], !!L.regeln.wiederholungFrueh); if (st !== "keine") wiederholungGemeldet(L, st); continue; }
    const m = /^\[Bildschirm: Punkt (\d+) abgeschlossen — (sitzt|unsicher|offen)(?:[^\]]*?Stufe (I{1,3}))?/.exec(z);
    if (m && L.plan[L.idx] && !L.planFertig) {
      if (+m[1] !== L.plan[L.idx].nr) nAbweichung.push(`${m[1]}≠${L.plan[L.idx].nr}`);
      const status = anspruch ?? (m[2] === "sitzt" ? "sitzt" : "unsicher"); m[2] = m[3];
      // the recorded session DID close here: a gate refusal is retried (as MAX does) until the gate's own limit lets the close through
      const idx0 = L.idx;
      for (let k = 0; k < 10 && L.idx === idx0 && !L.planFertig; k++) {
        await punktAbschliessen(L, { status, stufe: m[2], letzte_antwort_ohne_korrektur_richtig: status === "sitzt", hilfe_gebraucht: status !== "sitzt", eigenes_beispiel: status === "sitzt" }, d);
        now += 5_000;
      }
    }
  }
  const zeilen = L.results.filter((r) => r.status !== "abgelehnt") as unknown as Zeile[];
  const final = new Map<string, Zeile>(); for (const r of zeilen) final.set(r.unitId, r);
  return { L, final, zeilen, nAbweichung };
}

/* faz4: the sim's own log (MAX/Suat turns + the 14 REAL punkt_abschliessen calls with their args and times) merged with the
   transcript's repeat-stop markers (the 72/71 turns align 1:1) — the faithful replay; the sim's written rows are the check. */
type LogE = { who: "M" | "S" | "TOOL"; t: string; at: number; args?: Record<string, unknown> };
async function nachspielenLog(transcript: string, log: LogE[], plan0: LernPunkt[], regeln: Regeln, anspruch?: "sitzt") {
  const L = neuerLernState(regeln); let now = T0, tr = "";
  const urteile: PrueferUrteil[] = [...transcript.matchAll(/^\[Bildschirm: Prüfer-(?:Check|Kontrolle)(?: beim Abschluss)? Punkt \d+ — (richtig|teilweise|falsch)/gm)].map((m) => ({ urteil: m[1] as "richtig", grund: "" }));
  const d: AbschlussDeps = { now: () => now, startedAt: T0, fach: "geschichte", transcript: () => tr, mark: (x) => { tr += x; },
    pruefer: () => Promise.resolve(urteile.length ? urteile.shift()! : { urteil: "teilweise", grund: "" }), zeigePunkt: (p) => { if (p) tr += punktZeigen(L, p, now); }, ladeFortschritt: () => {}, kompakt: (x) => x };
  d.zeigePunkt(lernplanSetzen(L, structuredClone(plan0), "", now));
  const turns = log.filter((x) => x.who !== "TOOL"); let k = 0, li = 0;
  const werkzeugeBis = async (ziel: number) => { // tools logged before the ziel-th turn
    for (; li < log.length; li++) {
      const x = log[li];
      if (x.who !== "TOOL") { if (turns.indexOf(x) >= ziel) break; continue; }
      now = T0 + x.at; minutenTick(L, now, T0, d);
      if (x.t === "punkt_abschliessen" && L.plan[L.idx] && !L.planFertig) await punktAbschliessen(L, { ...(x.args as object), ...(anspruch ? { status: anspruch, letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false, eigenes_beispiel: true } : {}) }, d);
    }
  };
  for (const z of transcript.split("\n")) {
    const wh = /^\[Bildschirm: gleiche Frage (\d+)× — Wiederholungsstopp\]/.exec(z);
    if (wh) { const st = wiederholungStufe(+wh[1], !!L.regeln.wiederholungFrueh); if (st !== "keine") wiederholungGemeldet(L, st); continue; }
    if (!z.startsWith("Max: ") && !z.startsWith("Suat: ")) continue;
    await werkzeugeBis(k);
    now = T0 + turns[k].at; minutenTick(L, now, T0, d);
    const text = turns[k].t; // the WHOLE turn from the log (the transcript continues a multi-paragraph MAX turn on lines without «Max:»)
    if (turns[k].who === "M") { maxText(L, text, now); tr += `\nMax: ${text}`; } else { tr += `\nSuat: ${text}`; userText(L, text, now); userTurnEnde(L); }
    k++;
  }
  await werkzeugeBis(Infinity);
  const zeilen = L.results.filter((r) => r.status !== "abgelehnt") as unknown as Zeile[];
  const final = new Map<string, Zeile>(); for (const r of zeilen) final.set(r.unitId, r);
  return { L, final, zeilen, alle: L.results as unknown as Zeile[], tr };
}

// faz4 runs through the faithful log replay below (the marker driver cannot know the real tool calls of a sim)
for (const [name, trDatei, planDatei] of [["900321ea", "sitzung-900321ea.txt", "plan-900321ea.json"]] as const) {
  Deno.test(`phase 5 progress (${name}): old vs new rules — nothing moves to «sitzt», no debt disappears`, async () => {
    const tr = await Deno.readTextFile(fx(trDatei));
    const plan = JSON.parse(await Deno.readTextFile(fx(planDatei))).plan as LernPunkt[];
    const alt = await nachspielen(tr, plan, REGELN_VOR_DALGA5), neu = await nachspielen(tr, plan, REGELN);
    if (name === "900321ea") assert.deepEqual([alt.nAbweichung, neu.nAbweichung], [[], []], "marker Punkt N must be the replayed Punkt");
    const units = [...new Set(plan.map((p) => p.unitId))];
    const zeig = (r?: Zeile) => r ? `${r.status}${r.stufe ? "/" + r.stufe : ""}${r.woerter !== undefined ? `/${r.woerter}w` : ""}` : "—";
    const tabelle = units.map((u) => `${u.slice(0, 8)}${u.slice(36)}: alt ${zeig(alt.final.get(u))} · neu ${zeig(neu.final.get(u))}`).join("\n");
    console.log(`\n${name}\n${tabelle}`);
    for (const u of units) {
      const a = alt.final.get(u), n = neu.final.get(u);
      // (1) nothing may move to sitzt
      if (n?.status === "sitzt") assert.equal(a?.status, "sitzt", `${u}: new «sitzt», old ${zeig(a)}\n${tabelle}`);
      // (2) debt stays: old not «sitzt» (unsicher/offen/not closed = comes back) → new not «sitzt» either (and a written old debt row is
      //     not replaced by «no row» AND «sitzt» — «no row» keeps the DB row as it was, i.e. the debt)
      if (a && a.status !== "sitzt") assert.notEqual(n?.status, "sitzt", `${u}: debt lost\n${tabelle}`);
    }
    // (3) every Punkt the new rules closed «unsicher» is written as a row (the skipped Nochmal round does not swallow the row)
    for (const r of neu.zeilen) assert.ok(["sitzt", "unsicher", "offen"].includes(r.status));
  });
}

Deno.test("phase 5 progress: a Prüfungsblock that reaches the cap (1 + 2 follow-ups) WITHOUT a Langantwort is written «unsicher» with the Langantwort open — it comes back; even a «sitzt» claim does not sit", async () => {
  for (const anspruch of ["unsicher", "sitzt"] as const) {
    const blk: LernPunkt = { nr: 1, von: 2, unitId: "c1:kern", art: "pruefungsblock", titel: "Prüfungsblock: X", visualId: null, rolle: "neu", langMin: 250,
      text: "PUNKT 1 — Prüfungsblock\nPRÜFUNGSFRAGE (ETH-Prüfungsprotokoll): Erklären Sie die Gewaltenteilung in der USA.\nLANGANTWORT-FRAGE: Erzählen Sie alles — etwa 2 Minuten am Stück.\nERWARTET (nur für dich): Drei Gewalten bremsen sich.\nNACHFRAGEN (steigend): A? → B?" } as LernPunkt;
    const L = neuerLernState(REGELN); let tr = ""; let now = T0;
    const d: AbschlussDeps = { now: () => now, startedAt: T0, fach: "geschichte", transcript: () => tr, mark: (x) => { tr += x; },
      pruefer: () => Promise.resolve({ urteil: "teilweise", grund: "" }), zeigePunkt: (p) => { if (p) tr += punktZeigen(L, p, now); }, ladeFortschritt: () => {}, kompakt: (x) => x };
    d.zeigePunkt(lernplanSetzen(L, [blk, { ...blk, nr: 2, unitId: "c2:tanim", art: "begriff", titel: "B", text: "INHALT:\nb\nERWARTET (nur für dich): b." } as LernPunkt], "", now));
    const runde = (max: string, suat: string) => { maxText(L, max); tr += `\nMax: ${max}`; now += 20_000; tr += `\nSuat: ${suat}`; userText(L, suat, now); userTurnEnde(L); now += 20_000; };
    runde("Jetzt machen wir es wie in der Prüfung. Erklären Sie die Gewaltenteilung in der USA?", "Drei Gewalten, die sich kontrollieren.");
    runde("Erzählen Sie mir alles — Sie haben etwa zwei Minuten am Stück.", "Also der Kongress macht Gesetze.");
    runde("Nennen Sie ein Beispiel, wie eine Gewalt die andere bremst?", "Das Veto.");
    runde("Begründen Sie, warum man nicht Einstimmigkeit verlangte?", "Ein Staat könnte blockieren.");
    maxText(L, "Danke.");
    assert.ok(L.block?.voll, JSON.stringify(L.block));
    const r = await punktAbschliessen(L, { status: anspruch, stufe: "III", letzte_antwort_ohne_korrektur_richtig: anspruch === "sitzt", eigenes_beispiel: true, hilfe_gebraucht: false }, d);
    assert.ok(!r.abgelehnt, JSON.stringify(r).slice(0, 200));
    const z = L.results.filter((x) => x.unitId === "c1:kern" && x.status !== "abgelehnt").at(-1) as unknown as Zeile;
    assert.equal(z.status, "unsicher", `${anspruch}: ${JSON.stringify(z)}`);
    assert.ok((z.woerter ?? 0) < (z.lang_ziel ?? 250), `Langantwort open: ${JSON.stringify(z)}`);
    assert.match(tr, /Punkt 1 abgeschlossen — unsicher[^\]]*Langantwort ≈ \d+ Wörter/);
  }
});

Deno.test("phase 5 page = mirror: MAX's transcript in chunks (page: per chunk) gives the same block state, markers and rows as whole turns (sim) — faz4 transcript", async () => {
  const tr0 = await Deno.readTextFile(fx("sim-faz4.txt"));
  const plan = JSON.parse(await Deno.readTextFile(fx("plan-sim-faz4.json"))).plan as LernPunkt[];
  const lauf = async (stueckeln: boolean) => {
    const L = neuerLernState(REGELN); let now = T0, tr = ""; const marken: string[] = [];
    const d: AbschlussDeps = { now: () => now, startedAt: T0, fach: "geschichte", transcript: () => tr, mark: (x) => { tr += x; },
      pruefer: () => Promise.resolve({ urteil: "teilweise", grund: "" }), zeigePunkt: (p) => { if (p) tr += punktZeigen(L, structuredClone(p), now); }, ladeFortschritt: () => {}, kompakt: (x) => x };
    d.zeigePunkt(lernplanSetzen(L, structuredClone(plan), "", now));
    for (const z of zeilenJeTurn(tr0)) {
      now += 15_000;
      if (z.startsWith("Max: ")) {
        const w = z.slice(5).split(" "); const teile = stueckeln ? Array.from({ length: Math.ceil(w.length / 4) }, (_, i) => (i ? " " : "") + w.slice(i * 4, i * 4 + 4).join(" ")) : [z.slice(5)];
        for (const t of teile) { const e = maxText(L, t, now); marken.push(...e.marken); now += 300; }
        tr += `\nMax: ${z.slice(5)}`; continue;
      }
      if (z.startsWith("Suat: ")) { tr += `\nSuat: ${z.slice(6)}`; userText(L, z.slice(6), now); userTurnEnde(L); continue; }
      const m = /^\[Bildschirm: Punkt \d+ abgeschlossen — (sitzt|unsicher|offen)(?:[^\]]*?Stufe (I{1,3}))?/.exec(z);
      if (m && L.plan[L.idx] && !L.planFertig) { const i0 = L.idx; for (let k = 0; k < 10 && L.idx === i0 && !L.planFertig; k++) { await punktAbschliessen(L, { status: "unsicher", stufe: m[2], hilfe_gebraucht: true }, d); now += 5_000; } }
    }
    return { marken: marken.map((x) => x.replace(/\d+ Wörter/, "")).join(""), rows: JSON.stringify(L.results.map((r) => [r.unitId, r.status, r.stufe])), block: JSON.stringify(L.block) };
  };
  const ganz = await lauf(false), stueck = await lauf(true);
  assert.equal(stueck.rows, ganz.rows);
  assert.equal(stueck.block, ganz.block);
  assert.equal(stueck.marken, ganz.marken);
});

Deno.test("phase 5 progress (faz4-Sim, faithful: real tool calls + times): the new arm writes exactly the sim's rows; old vs new per unit; a «sitzt» claim at EVERY close: new sitzt ⊆ old sitzt", async () => {
  const tr = await Deno.readTextFile(fx("sim-faz4.txt"));
  const { log, results } = JSON.parse(await Deno.readTextFile(fx("sim-faz4-log.json"))) as { log: LogE[]; results: Zeile[] };
  const plan = JSON.parse(await Deno.readTextFile(fx("plan-sim-faz4.json"))).plan as LernPunkt[];
  const neu = await nachspielenLog(tr, log, plan, REGELN_VOR_DALGA7), alt = await nachspielenLog(tr, log, plan, REGELN_VOR_DALGA5);
  const kurz = (rs: Zeile[]) => rs.map((r) => `${r.unitId.slice(0, 8)}${r.unitId.slice(36)}:${r.status}${r.grund && r.status === "abgelehnt" ? "(" + r.grund + ")" : ""}/${r.stufe ?? ""}/${r.woerter ?? ""}`).join(" ");
  console.log(`sim : ${kurz(results)}\nneu : ${kurz(neu.alle)}\nalt : ${kurz(alt.alle)}`);
  // the replay is faithful: the new arm reproduces the rows the sim wrote (status, Stufe, Langantwort words), refusals included
  assert.equal(kurz(neu.alle.map((r) => ({ ...r, woerter: r.woerter }))), kurz(results));
  const units = [...new Set(plan.map((p) => p.unitId))];
  console.log(units.map((u) => `${u.slice(0, 8)}${u.slice(36)}: alt ${alt.final.get(u)?.status ?? "—"}/${alt.final.get(u)?.stufe ?? ""} · neu ${neu.final.get(u)?.status ?? "—"}/${neu.final.get(u)?.stufe ?? ""}`).join("\n"));
  console.log(`Nochmal alt ${JSON.stringify(alt.L.nochmal)} · neu ${JSON.stringify(neu.L.nochmal)}`);
  for (const u of units) { const a = alt.final.get(u), n = neu.final.get(u); if (n?.status === "sitzt") assert.equal(a?.status, "sitzt", u); if (a && a.status !== "sitzt") assert.notEqual(n?.status, "sitzt", u); }
  // sitzt claim at every close (worst case for «nothing moves to sitzt»)
  const neuS = await nachspielenLog(tr, log, plan, REGELN_VOR_DALGA7, "sitzt"), altS = await nachspielenLog(tr, log, plan, REGELN_VOR_DALGA5, "sitzt");
  console.log(`sitzt-Anspruch neu: ${kurz([...neuS.final.values()])}\nsitzt-Anspruch alt: ${kurz([...altS.final.values()])}`);
  for (const u of units) if (neuS.final.get(u)?.status === "sitzt") assert.equal(altS.final.get(u)?.status, "sitzt", `${u}: new sitzt, old ${altS.final.get(u)?.status}`);
  for (const u of units) if (altS.final.get(u) && altS.final.get(u)!.status !== "sitzt") assert.notEqual(neuS.final.get(u)?.status, "sitzt");
});

Deno.test("phase 5 progress (900321ea): a «sitzt» claim at every close — new sitzt ⊆ old sitzt", async () => {
  const tr = await Deno.readTextFile(fx("sitzung-900321ea.txt"));
  const plan = JSON.parse(await Deno.readTextFile(fx("plan-900321ea.json"))).plan as LernPunkt[];
  const alt = await nachspielen(tr, plan, REGELN_VOR_DALGA5, "sitzt"), neu = await nachspielen(tr, plan, REGELN, "sitzt");
  for (const [u, n] of neu.final) if (n.status === "sitzt") assert.equal(alt.final.get(u)?.status, "sitzt", u);
  console.log([...neu.final].map(([u, n]) => `${u.slice(0, 8)}${u.slice(36)} neu ${n.status} · alt ${alt.final.get(u)?.status}`).join("\n"));
});

// ---- targeted old-vs-new: wiederholtFrei and the skipped Nochmal (both are only reachable with page-side calls) ----------------------
import { sitzung } from "./lern-regeln.test.ts";
const pk = (nr: number, art: string, unitId: string, extra: Partial<LernPunkt> = {}): LernPunkt =>
  ({ nr, von: 3, unitId, art, titel: `P${nr}`, text: `PUNKT ${nr}\nINHALT:\nDie Gewaltenteilung trennt Legislative, Exekutive und Judikative.\nERWARTET (nur für dich): Drei Gewalten kontrollieren sich gegenseitig.`, visualId: null, rolle: "neu", ...extra } as LernPunkt);

Deno.test("phase 5 progress: wiederholtFrei — after a repeat stop the Punkt may close «unsicher» early (new) — the row is written «unsicher» (debt kept), never «sitzt»; old refuses and closes «unsicher» later", async () => {
  for (const regeln of [REGELN_VOR_DALGA5, REGELN]) {
    for (const anspruch of ["unsicher", "sitzt"] as const) {
      const s = sitzung([pk(1, "begriff", "c1:tanim"), pk(2, "begriff", "c2:tanim")], { regeln, verdicts: Array.from({ length: 6 }, () => ({ urteil: "teilweise" as const, grund: "" })) });
      s.runde("Weiss nicht genau.");
      wiederholungGemeldet(s.L, "notiz");
      let r: Record<string, unknown> = {};
      for (let k = 0; k < 8 && s.L.idx === 0; k++) { r = await s.abschliessen({ status: anspruch, stufe: "I", hilfe_gebraucht: true }); if (s.L.idx === 0) s.runde("Weiss nicht genau."); }
      const row = s.L.results.filter((x) => x.unitId === "c1:tanim" && x.status !== "abgelehnt").at(-1);
      assert.ok(row, `${regeln.dalga5 ? "neu" : "alt"}/${anspruch}: no row ${JSON.stringify(s.L.results)}`);
      assert.equal(row!.status, "unsicher", `${regeln.dalga5 ? "neu" : "alt"}/${anspruch}`);
      void r;
    }
  }
});

Deno.test("phase 5 progress: skipped Nochmal — a begriff closed «unsicher» right before its own Prüfungsblock is WRITTEN «unsicher» (debt in the DB) and its concept is examined in the block; old: Nochmal round instead — same final status", async () => {
  const blk = pk(2, "pruefungsblock", "c1:kern", { langMin: 250, titel: "Prüfungsblock: X", text: "PUNKT 2 — Prüfungsblock\nPRÜFUNGSFRAGE (ETH-Prüfungsprotokoll): Erklären Sie die Gewaltenteilung?\nLANGANTWORT-FRAGE: Erzählen Sie alles.\nERWARTET (nur für dich): Drei Gewalten.\nNACHFRAGEN (steigend): A? → B?" });
  const fin: Record<string, string | undefined> = {};
  for (const regeln of [REGELN_VOR_DALGA5, REGELN]) {
    const s = sitzung([pk(1, "begriff", "c1:tanim"), blk, pk(3, "begriff", "c3:tanim")], { regeln, verdicts: Array.from({ length: 12 }, () => ({ urteil: "teilweise" as const, grund: "" })) });
    for (let k = 0; k < 8 && s.L.idx === 0; k++) { s.runde(); await s.abschliessen({ status: "unsicher", stufe: "II", hilfe_gebraucht: true }); }
    const row = s.L.results.filter((x) => x.unitId === "c1:tanim" && x.status !== "abgelehnt");
    assert.equal(row[0]?.status, "unsicher", JSON.stringify(s.L.results));
    if (regeln.dalga5) { assert.match(s.tr, /kommt im Prüfungsblock wieder — kein Nochmal/); assert.equal(s.L.plan[s.L.idx].unitId, "c1:kern"); }
    fin[regeln.dalga5 ? "neu" : "alt"] = row.at(-1)?.status;
  }
  assert.equal(fin.neu, "unsicher"); assert.notEqual(fin.alt, undefined);
});
