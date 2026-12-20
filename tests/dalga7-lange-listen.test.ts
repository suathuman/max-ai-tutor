import { assertEquals } from "jsr:@std/assert@1";
import { eigeneBlockFrage, inStuecken, istBlockAuftrag, passtGeschwister, GK_ECHT_BODEN, GK_ECHT_VERHAELTNIS, REGELN_EDGE } from "../supabase/functions/_shared/lern-auswahl.ts";

Deno.test("inStuecken: every id is asked once, no request holds more than 80 ids", async () => {
  const ids = Array.from({ length: 205 }, (_, i) => `u${i}`), groessen: number[] = [];
  const r = await inStuecken<string>([...ids, "u0"], (t) => { groessen.push(t.length); return Promise.resolve({ data: t, error: null }); }, "t");
  assertEquals(r, ids); assertEquals(groessen, [80, 80, 45]);
});
Deno.test("inStuecken: one failed part is asked again, the others are kept", async () => {
  let n = 0;
  const r = await inStuecken<string>(Array.from({ length: 100 }, (_, i) => `u${i}`), (t) => Promise.resolve(n++ === 0 ? { data: null, error: { message: "URI too long" } } : { data: t, error: null }), "t");
  assertEquals(r.length, 100);
});
Deno.test("plan queries: no unit progress query outside inStuecken", async () => {
  const s = await Deno.readTextFile(new URL("../supabase/functions/_shared/exam-mode.ts", import.meta.url));
  for (const z of s.split("\n")) if (z.includes('.from("exam_unit_progress")') && z.includes('.in("unit_id"')) assertEquals(/\.in\("unit_id", t\)/.test(z), true, z.slice(0, 120));
});

Deno.test("eigeneBlockFrage: a task before a «frage» row, a judging question before naming steps, an unasked one before an asked one", () => {
  const u = (id: string, art: string, pruef_frage: string) => ({ id, art, pruef_frage, erwartet: "x", concept_id: "c" });
  // deno-lint-ignore no-explicit-any
  const f = (xs: any[], g = new Set<string>()) => eigeneBlockFrage(xs, g, REGELN_EDGE);
  const schritte = u("1", "frage", "Beschreiben Sie die Normenhierarchie des Bundes in vier Schritten."), warum = u("2", "frage", "Begründen Sie, warum Knappheit zum Wirtschaften zwingt.");
  const aufgabe = u("3", "aufgabe", "Ein Salz leitet als Feststoff keinen Strom. Erklären Sie, warum die Schmelze leitet.");
  assertEquals(f([schritte, warum])?.frage, warum.pruef_frage);
  assertEquals(f([schritte, warum, aufgabe])?.frage, aufgabe.pruef_frage);
  assertEquals(f([warum, aufgabe], new Set([f([aufgabe])!.ref]))?.frage, warum.pruef_frage);
  assertEquals(f([u("4", "aufgabe", "Das Salz besitzt die Verhältnisformel CuSO4.")]), null);
});
Deno.test("real exam tasks: the wrong block question of e014a94d (own 1.94, sibling 4.05) is rejected, a near-even one is kept", () => {
  assertEquals(passtGeschwister({ own: 1.94, ref: 4.05, bester: "x" }, GK_ECHT_VERHAELTNIS, GK_ECHT_BODEN), false);
  assertEquals(passtGeschwister({ own: 6, ref: 10, bester: "x" }, GK_ECHT_VERHAELTNIS, GK_ECHT_BODEN), true);
});

Deno.test("istBlockAuftrag: a candidate's story about the exam is no question, a quoted «ich habe» in a task is", () => {
  assertEquals(istBlockAuftrag({ source: "eth_protocol", question_de: "Zellwand drückt…, aber damit war er nicht zufrieden. Weis nicht was er wollte. Danach hatte er verschiedene Phasen der Meiose auf Bildern?" }), false);
  assertEquals(istBlockAuftrag({ source: "eth_protocol", question_de: "Ein Drucker notiert: «Heute habe ich die erste Marke gekauft.» Erklären Sie, welches Gesetz gemeint ist." }), true);
  assertEquals(istBlockAuftrag({ source: "eth_protocol", question_de: "Was ist eine kovalente Bindung, wie entsteht diese?" }), true);
});
