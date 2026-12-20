// dalga2.1: verdicts the live model WROTE into its speech instead of calling frage_bewerten are recovered (data only).
// Formats are real MAX-SIM transcripts (r2–r7); replay over 199 logs: 211 verdicts recovered in the 17 «spoken-tool» sessions, 0 fires on normal speech.
import assert from "node:assert/strict";
import { textBewertungen } from "../apps/web/lib/werkzeug-text.ts";
Deno.test("dalga2.1: brace, call:, key=value and (…) formats", () => {
  assert.deepEqual(textBewertungen("frage_bewerten{nr:1,status:unsicher}Mhm. Wenn wir uns Chlor-37 anschauen …"), [{ nr: 1, status: "unsicher" }]);
  assert.deepEqual(textBewertungen("call:frage_bewerten{nr:2,status:sitzt}"), [{ nr: 2, status: "sitzt" }]);
  assert.deepEqual(textBewertungen("Dokument: frage_bewerten(nr=6, status='sitzt', interventionen=0, eigenes_beispiel=true, urteil_mit_schluss=true)\nMhm."),
    [{ nr: 6, status: "sitzt", interventionen: 0, eigenes_beispiel: true, urteil_mit_schluss: true }]);
  const r = textBewertungen("frage_bewerten nr=1,status=unsicher,grund=Neutronen und Protonen vertauscht, interventionen=1,eigenes_beispiel=false,urteil_mit_schluss=false\n\nGut.");
  assert.equal(r.length, 1); assert.equal(r[0].nr, 1); assert.equal(r[0].status, "unsicher"); assert.equal(r[0].grund, "Neutronen und Protonen vertauscht"); assert.equal(r[0].interventionen, 1); assert.equal(r[0].eigenes_beispiel, false);
});
Deno.test("dalga2.1: grund with brackets and commas, verdict running into speech, two calls in one turn", () => {
  const r = textBewertungen("frage_bewerten{grund:Atombausteine teils verwechselt (Elektronen im Kern, Neutronen in Hülle), korrigiert,interventionen:1,nr:3,status:unsicher}Mhm.");
  assert.equal(r.length, 1); assert.equal(r[0].nr, 3); assert.equal(r[0].status, "unsicher");
  assert.deepEqual(textBewertungen("call:frage_bewerten{nr:1,status:unsicherMhm. Sie sagten, Z steht für die Anzahl von Neutronen."), [{ nr: 1, status: "unsicher" }]);
  assert.deepEqual(textBewertungen("urteil_mit_schluss:false}call:frage_bewerten{nr:4,status:sitzt}"), [{ nr: 4, status: "sitzt" }]);
});
Deno.test("dalga2.1: no fire on responses, missing nr/status, nr 0, or ordinary speech", () => {
  assert.deepEqual(textBewertungen("response:frage_bewerten{hinweis:Die Prüfungszeit ist abgelaufen.}"), []);
  assert.deepEqual(textBewertungen("frage_bewerten\nMhm. Wenn jetzt ein C-zwölf Atom ein Elektron aufnimmt …"), []);
  assert.deepEqual(textBewertungen("frage_bewerten nr=4"), []);
  assert.deepEqual(textBewertungen("startcall:frage_bewerten{grund:,interventionen:0,nr:0,status:sitzt}Gerne."), []);
  assert.deepEqual(textBewertungen("Das sitzt. Ihr Status als Kandidat: unsicher? Nein. Frage 2: Was bewerten Sie?"), []);
});
Deno.test("dalga2.1: page wires recovery as data only (no Regie hold), only when frage_bewerten is offered", () => {
  const src = Deno.readTextFileSync(new URL("../apps/web/app/call/page.tsx", import.meta.url));
  assert.match(src, /const rb = !ausText && regieRef\.current/);
  assert.match(src, /if \(frageBewertenAktivRef\.current && \/frage_bewerten\/i\.test\(maxVolltextRef\.current\)\)/);
  assert.equal((src.match(/frageBewertenAktivRef\.current = !!\(/g) ?? []).length, 2);
});
import { CaptionComposer, ohneWerkzeugText } from "../apps/web/app/call/caption-composer.ts";
Deno.test("dalga2.1 captions: tool-call text is never shown, ordinary speech is unchanged (replay: 12054 sentences unchanged, 264 tool sentences 0 residue)", () => {
  assert.equal(ohneWerkzeugText("frage_bewerten{nr:1,status:unsicher}Mhm. Wenn wir uns Chlor-37 anschauen?"), "Mhm. Wenn wir uns Chlor-37 anschauen?");
  assert.equal(ohneWerkzeugText("Falle zugeschnappt.,interventionen:1,nr:1,status:unsicher}Sie sagten, die Zahl siebzehn oben sei die Massenzahl."), "Falle zugeschnappt. Sie sagten, die Zahl siebzehn oben sei die Massenzahl.");
  assert.equal(ohneWerkzeugText("call:frage_bewerten{nr:2,status:sitzt}"), "");
  for (const s of ["Phase: Vorbereitung beginnt jetzt.", "Der Begriff: Isotop. Erklären Sie ihn.", "Kommen wir zu: Ionenbindung — was hält sie zusammen?", "Das sitzt."]) assert.equal(ohneWerkzeugText(s), s);
  const c = new CaptionComposer(); c.add("frage_bewerten{nr:1,status:unsicher}", 0); c.schliesseSatz(); c.add("Mhm. Was ist ein Ion?", 0);
  const v = c.view(10_000); assert.ok(!/frage_bewerten|status/.test(`${v.prev} ${v.current}`)); assert.match(String(v.current), /Was ist ein Ion\?|Mhm\./);
});
