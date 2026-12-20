// Language purity + opening anchor / Kurzfrage rules (2026-12-02, session bcaed65d: «Çünkü ich selbst entscheide …» spoken in a German session).
// Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { bereinige, einheitRein, inhaltBereinigt, istBegriff, istFrage, istTuerkisch, kurzFrageFuer } from "../supabase/functions/_shared/sprach-rein.ts";

Deno.test("detector flags the real fragments from the session", () => {
  assert.ok(istTuerkisch("Çünkü ich selbst entscheide, ob ich meine Arbeitskraft zur Verfügung stelle ..."));
  assert.ok(istTuerkisch("Bu yüzden stieg die Nachfrage"));
  assert.ok(istTuerkisch("Demek ki der Preis sinkt"));
  assert.ok(istTuerkisch("Yani das Angebot steigt"));
  assert.ok(istTuerkisch("İsteğe bağlı — hızlı geç: Erklären Sie die Inflation."));
  assert.ok(istTuerkisch("Erklären Sie X. (Kaynak: SBFI gerçek görev)"));
  assert.ok(istTuerkisch("Preis steigt. TR: Fiyat yükselir."));
  assert.ok(istTuerkisch("çünkü der Preis"), "lower case");
});
Deno.test("detector does not flag German, French, English", () => {
  for (const t of [
    "Erster Filter ist das Alter, es bleibt die Bevölkerung im erwerbsfähigen Alter.", "Über Müdigkeit, Größe und Tränen — schön gemäß Übung",
    "Ça va très bien, le garçon a appris le français à l'école", "Où est la façade ? Voilà un déjà-vu, île, âme, hôte, Noël",
    "Because the market clears, supply and demand meet", "Weil Nachfrage und Angebot sich treffen, entsteht ein Preis", "Das Kapital und die Arbeit", "Yanis Varoufakis erklärt den Euro",
    "Ein Vertrag ist ein Rechtsgeschäft. Der Kaynak-Test existiert nicht.",
  ]) assert.equal(istTuerkisch(t), false, t);
});
Deno.test("bereinige: Kaynak suffix, label, TR half, connector map", () => {
  assert.equal(bereinige("Erklären Sie den Zins. (Kaynak: SBFI 2019 gerçek görev)"), "Erklären Sie den Zins.");
  assert.equal(bereinige("İsteğe bağlı — hızlı geç: Was ist ein Vertrag?"), "Was ist ein Vertrag?");
  assert.equal(bereinige("Angebot und Nachfrage · TR: Arz ve talep"), "Angebot und Nachfrage");
  assert.equal(bereinige("Çünkü ich selbst entscheide, ob ich arbeite."), "Denn ich selbst entscheide, ob ich arbeite.");
  assert.equal(bereinige("Bu yüzden stieg der Preis"), "Deshalb stieg der Preis");
  assert.equal(bereinige("Çünkü diese Steuer jeden traf, verband sie die Kolonien."), "Weil diese Steuer jeden traf, verband sie die Kolonien.");
  assert.equal(bereinige("Demek ki gilt Art. 1"), "Also: gilt Art. 1");
  assert.equal(bereinige("Yani es bleibt"), "Das heisst, es bleibt");
  assert.equal(bereinige("Ama nur dann"), "Aber nur dann");
  assert.equal(bereinige("Ve dann"), "Und dann");
  assert.equal(bereinige(null), null);
  for (const t of ["Çünkü ich selbst entscheide", "Bu yüzden stieg der Preis", "İsteğe bağlı — hızlı geç: Was ist ein Vertrag? (Kaynak: x)"]) assert.equal(istTuerkisch(bereinige(t)), false, t);
});
Deno.test("istFrage / istBegriff: fragments are no questions", () => {
  assert.equal(istFrage("Erster Filter ist das Alter, es bleibt die Bevölkerung im ..."), false);
  assert.equal(istFrage("Çünkü ich selbst entscheide, ob ich meine Arbeitskraft zur Verfügung stelle ..."), false);
  assert.ok(istFrage("Erklären Sie den Unterschied zwischen Real- und Nominallohn."));
  assert.ok(istFrage("Warum sinkt der Preis bei Überangebot?"));
  assert.equal(istBegriff("Erster Filter ist das Alter, es bleibt die Bevölkerung im ..."), false);
  assert.ok(istBegriff("Arbeitsvertrag")); assert.ok(istBegriff("Die Peptidbindung"));
});
Deno.test("kurzFrageFuer: never «Erklären Sie kurz: <sentence fragment>»", () => {
  assert.equal(kurzFrageFuer({ art: "schritt", titel: "Erster Filter ist das Alter, es bleibt die Bevölkerung im ...", pruef_frage: null }), null);
  assert.equal(kurzFrageFuer({ art: "schritt", titel: "Çünkü ich selbst entscheide ...", pruef_frage: null }), null);
  assert.equal(kurzFrageFuer({ art: "begriff", titel: "Arbeitsvertrag", pruef_frage: null }), "Was versteht man unter «Arbeitsvertrag»?");
  assert.equal(kurzFrageFuer({ art: "frage", titel: "x", pruef_frage: "İsteğe bağlı — hızlı geç: Wann endet ein Arbeitsvertrag? (Kaynak: SBFI gerçek görev)" }), "Wann endet ein Arbeitsvertrag?");
  assert.equal(kurzFrageFuer({ art: "frage", titel: "x", pruef_frage: "Çünkü ich ..." }), null);
});
Deno.test("einheitRein: titel mapped, Turkish pruef_frage/erwartet dropped, inhalt connector heads mapped, original kept", () => {
  const u = einheitRein({ art: "schritt", titel: "Çünkü ich selbst entscheide", pruef_frage: "Bu yüzden değişir mi?", erwartet: "Lohn · TR: ücret", inhalt: "Demek ki der Staat war schwach.\nTR: Demek ki devlet zayıftı." });
  assert.equal(u.titel, "Denn ich selbst entscheide"); assert.equal(u.pruef_frage, null); assert.equal(u.erwartet, "Lohn");
  assert.equal(u.inhalt, "Also: der Staat war schwach.\nTR: Demek ki devlet zayıftı."); assert.equal(u.inhalt_orig, "Demek ki der Staat war schwach.\nTR: Demek ki devlet zayıftı.");
  assert.equal(bereinige("Was versteht man unter «İsteğe bağlı — hızlı geç: Ableitung (○)»?"), "Was versteht man unter «Ableitung»?");
  assert.equal(einheitRein({ art: "begriff", titel: "İsteğe bağlı — hızlı geç: Ableitung (○)", pruef_frage: null, erwartet: null }).titel, "Ableitung");
  assert.equal(einheitRein({ art: "beispiel", titel: "Durchgerechnet: Değişken değiştirme", pruef_frage: null, erwartet: null }).titel, "Beispiel");
  assert.equal(einheitRein({ art: "schritt", titel: "Aus dem Video (Bıyıklı Matematik, Trigonometri 4)", pruef_frage: null, erwartet: null }).titel, "Aus dem Video");
  assert.equal(einheitRein({ art: "frage", titel: "x", pruef_frage: "Wie erfolgt die Regenerierung von ATP? (Kaynak: ETH-Protokoll …", erwartet: null }).pruef_frage, "Wie erfolgt die Regenerierung von ATP?");
});
Deno.test("bereinige: Dikkat/Peki heads and mid-sentence connectors", () => {
  assert.equal(bereinige("Dikkat: der Barwert ist nicht der Endwert."), "Achtung: der Barwert ist nicht der Endwert.");
  assert.equal(bereinige("Dikkat, hier steckt ein Streitpunkt."), "Achtung, hier steckt ein Streitpunkt.");
  assert.equal(bereinige("Peki was geschieht, wenn der Preis steigt?"), "Und was geschieht, wenn der Preis steigt?");
  assert.equal(bereinige("Restauration heisst nicht alles wie vorher. Demek ki das Urteil lautet: ausgewogen."), "Restauration heisst nicht alles wie vorher. Also: das Urteil lautet: ausgewogen.");
  assert.equal(bereinige("Der Preis steigt, çünkü die Nachfrage wächst."), "Der Preis steigt, denn die Nachfrage wächst.");
  assert.ok(istTuerkisch("Dikkat: x") && istTuerkisch("Peki was nun"));
});
Deno.test("inhaltBereinigt: TR halves and Turkish aid lines stay, German lines with a Turkish connector head are mapped", () => {
  const ih = "Erster Filter ist das Alter.\nDemek ki Kinder fallen heraus.\nTR: Temel derste üretim faktörlerini\nÇünkü Arbeit nicht lagerbar ist.\nDemek ki neden çevrededir: Alüminyumlu asidik toprak.\n\nSchluss.";
  assert.equal(inhaltBereinigt(ih), "Erster Filter ist das Alter.\nAlso: Kinder fallen heraus.\nTR: Temel derste üretim faktörlerini\nDenn Arbeit nicht lagerbar ist.\nDemek ki neden çevrededir: Alüminyumlu asidik toprak.\n\nSchluss.");
  assert.equal(inhaltBereinigt("Ça va, le garçon français."), "Ça va, le garçon français.");
});
import { kurzFragenAusKonzept } from "../supabase/functions/_shared/exam-mode.ts";
import { erwartetePunkte } from "../supabase/functions/_shared/lern-auswahl.ts";
Deno.test("kurzFragenAusKonzept: Tagespaket AFB I/II first, then jury questions; today's question and Turkish excluded", () => {
  const paket = new Map([["c1", { concept_id: "c1", term_de: "Arbeit", fragenleiter: [
    { id: "a:c0:q1", afb: "III", frage: "Beurteilen Sie die Aussage.", erwartet: ["x"] },
    { id: "a:c0:q2", afb: "II", frage: "Warum ist Arbeit nicht lagerbar?", erwartet: ["Weil sie sofort verfällt", "Folge: Verlust"] },
    { id: "a:c0:q4", afb: "I", frage: "Definieren Sie den Faktor Arbeit.", erwartet: ["Tätigkeit gegen Entgelt"] },
    { id: "a:c0:q5", afb: "I", frage: "Çünkü neden böyle olur ve ne yapılır?" },
  ] }]]);
  const con = [{ id: "c1", jury_questions: [{ de: "Welche Gruppen zählen zu den Erwerbspersonen?" }] }];
  const r = kurzFragenAusKonzept(["c1"], paket, con, new Set(), 2);
  assert.deepEqual(r.map((x) => x.id), ["a:c0:q4", "jq:c1:0"]);
  assert.equal(r[0].erwartet, "Tätigkeit gegen Entgelt");
  assert.deepEqual(kurzFragenAusKonzept(["c1"], paket, con, new Set(["a:c0:q4", "a:c0:q2"]), 2).map((x) => x.id), ["jq:c1:0"]);
  assert.deepEqual(kurzFragenAusKonzept([], paket, con, new Set(), 2), []);
});
Deno.test("erwartetePunkte: Turkish skeleton halves are dropped, German points stay", () => {
  assert.deepEqual(erwartetePunkte({ expected_skeleton: ["Asymptote y = −6", "asimptot ve noktaları bulun", "Schnittpunkt (2|0)"] } as never), ["Asymptote y = −6", "Schnittpunkt (2|0)"]);
});
