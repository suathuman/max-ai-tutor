// DALGA 1b — Live A/B for the PROMPT changes only (D4 rule examples / rules once, Langantwort wording at today's target). Same plan
// selection on both arms (REGELN_EDGE; arm A switches off regelnEinmal + langStufen), same scripted student turns, ONE Live connection
// per arm (counted). The system prompt is the deployed session-start dryRun's (no write, no model) with its Lernen directive swapped for
// this tree's directive of the arm. Stops on a credit/quota error. Nothing is written except the --out file.
//   deno run --allow-net --allow-read --allow-write --allow-env scripts/dalga1b-ab.ts <A|B> <out.json> [--nur-prompt]
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import { REGELN_EDGE, REGELN_EDGE_VOR_DALGA1, type RegelnEdge } from "../supabase/functions/_shared/lern-auswahl.ts";

const [ARM, OUT] = Deno.args; const NUR_PROMPT = Deno.args.includes("--nur-prompt");
const env: Record<string, string> = {};
for (const f of [".env.local", "apps/web/.env.local"]) for (const l of Deno.readTextFileSync(`${Deno.env.get("HOME")}/max/${f}`).split("\n")) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l.trim()); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const echt = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const W = new Set(["insert", "update", "upsert", "delete"]);
// deno-lint-ignore no-explicit-any
const nurLesen: any = new Proxy(echt, { get(o, k) {
  if (k === "rpc") return () => { throw new Error("rpc blocked"); };
  if (k === "from") return (t: string) => new Proxy(o.from(t), { get(q, m) { if (W.has(String(m))) throw new Error(`${String(m)} blocked`); const v = (q as never)[m]; return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(q) : v; } });
  // deno-lint-ignore no-explicit-any
  const v = (o as any)[k]; return typeof v === "function" ? v.bind(o) : v;
} });
const SUBJ = "chemie", ST = "chem-atom2-01";
const dep = await (await fetch(`${env.SUPABASE_URL}/functions/v1/session-start`, { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_ANON_KEY}` },
  body: JSON.stringify({ userId: env.MAX_USER_ID, dryRun: true, languageMode: "de-DE", examSubject: SUBJ, examTopic: ST, examKind: "lernen" }) })).json();
const sysDep = `${dep.systemPrompt.cached}\n\n${dep.systemPrompt.dynamic}`;
const dDep = await buildExamDirective(nurLesen, env.MAX_USER_ID, SUBJ, { subtopicId: ST, kind: "lernen", regelnEdge: REGELN_EDGE_VOR_DALGA1 });
const armRegeln: RegelnEdge = ARM === "A" ? { ...REGELN_EDGE, regelnEinmal: false, langStufen: false } : REGELN_EDGE;
const d = await buildExamDirective(nurLesen, env.MAX_USER_ID, SUBJ, { subtopicId: ST, kind: "lernen", regelnEdge: armRegeln });
if (!d || !dDep || !sysDep.includes(dDep.directive)) { console.error("deployed prompt does not contain the local pre-DALGA directive — stop"); Deno.exit(2); }
const sys = sysDep.split(dDep.directive).join(d.directive);
const plan = d.lernplan ?? [];
const lehr = plan.find((p) => p.art === "schritt" && p.rolle !== "grundlage") ?? plan.find((p) => p.art === "begriff")!;
const block = plan.find((p) => p.art === "pruefungsblock")!;
const masse = { sys: sys.length, directive: d.directive.length, planText: plan.reduce((s, p) => s + p.text.length, 0), lehrPunkt: lehr.text.length, blockPunkt: block.text.length,
  brotEi: (sys + plan.map((p) => p.text).join("\n")).match(/Brot|Kauen|Ei gekocht/g)?.length ?? 0, blockLangMin: block.langMin ?? null };
console.log(ARM, JSON.stringify(masse));
if (NUR_PROMPT) { Deno.writeTextFileSync(OUT, JSON.stringify({ arm: ARM, masse }, null, 1)); Deno.exit(0); }

const L260 = "Also, ich gliedere meine Antwort in drei Teile: zuerst die Definition, dann zwei Beispiele, und am Schluss die Bedeutung. Erstens: Isotope sind Atome desselben Elements, also mit derselben Protonenzahl, aber mit einer unterschiedlichen Anzahl Neutronen im Kern. Deshalb haben sie dieselbe Ordnungszahl, aber eine andere Massenzahl. Chemisch verhalten sie sich fast gleich, weil die Elektronenhülle gleich ist und die Chemie von den Elektronen bestimmt wird. Zweitens die Beispiele: Kohlenstoff hat das Isotop Kohlenstoff-12 mit sechs Neutronen und das Isotop Kohlenstoff-14 mit acht Neutronen. Kohlenstoff-14 ist radioaktiv und zerfällt langsam, darum kann man damit das Alter von Knochen oder Holz bestimmen, das nennt man Radiokarbonmethode. Ein zweites Beispiel ist Chlor: In der Natur gibt es Chlor-35 und Chlor-37. Weil Chlor-35 viel häufiger ist, ungefähr drei Viertel, liegt die mittlere Atommasse im Periodensystem bei etwa 35,45 und nicht bei einer ganzen Zahl. Das ist der Grund, warum im Periodensystem gebrochene Atommassen stehen. Drittens die Bedeutung: Isotope sind wichtig in der Medizin, zum Beispiel bei radioaktiven Markern, und in der Archäologie für die Altersbestimmung. Man muss Isotope aber von Ionen unterscheiden: Ein Ion hat eine andere Anzahl Elektronen und ist deshalb geladen, ein Isotop ist neutral und unterscheidet sich nur im Kern. Zum Schluss: Isotope zeigen, dass die Masse eines Atoms nicht allein durch die Protonen bestimmt wird, sondern auch durch die Neutronen, und das erklärt viele Zahlen im Periodensystem. Und noch eine Verbindung zu einem Nachbarthema: Bei der Kernspaltung in einem Kraftwerk braucht man Uran-235 und nicht Uran-238, man muss das Uran also anreichern, und auch das ist nur möglich, weil sich die beiden Isotope in der Masse ein kleines bisschen unterscheiden.";
const woerter = L260.split(/\s+/).length;
const SKRIPT: { regie?: string; s?: string }[] = [
  { regie: `(Regie-Notiz, nicht vorlesen: Beginne jetzt — ohne Nummer anzusagen — diesen Punkt:\n${lehr.text})` },
  { s: "Okay, ich höre zu." },
  { s: "Also Isotope haben gleich viele Protonen, aber andere Neutronen, oder?" },
  { s: "Ein Isotop ist ein Atom von einem Element, das mehr oder weniger Neutronen hat. Die Ordnungszahl bleibt gleich, nur die Massenzahl ändert sich." },
  { s: "Ein Beispiel aus dem Alltag ist Kohlenstoff-14, damit bestimmt man das Alter von alten Knochen." },
  { regie: `(Regie-Notiz, nicht vorlesen: Der vorige Punkt ist abgeschlossen. Beginne jetzt — ohne Nummer anzusagen — den nächsten Punkt:\n${block.text})` },
  { s: "Die Radiokarbonmethode benutzt Kohlenstoff-14, der zerfällt mit einer Halbwertszeit, und so kann man das Alter messen." },
  { s: L260 },
  { s: "Okay. Was soll ich als Nächstes machen?" },
];
const KEY = env.GEMINI_API_KEY_FREE || env.GEMINI_API_KEY;
const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${KEY}`);
let i = 0, out = ""; const log: { who: string; t: string }[] = [];
const fertig = (why: string) => {
  const maxT = log.filter((x) => x.who === "M").map((x) => x.t);
  const nachLang = log[log.findIndex((x) => x.who === "S" && x.t === L260) + 1]?.t ?? "";
  const zaehle = (re: RegExp, t: string) => t.match(re)?.length ?? 0;
  const score = { why, woerterLangantwort: woerter, nachLangantwort: nachLang,
    zuKurzNach260: /zu kurz|länger|mehr Minuten|nicht lang genug|vier bis fünf Minuten|4–5 Minuten|noch (etwas|mehr) ausführ/i.test(nachLang),
    lobtLaengeHeute: /(für heute|heute).{0,40}(genug|erreicht|gut)|Ziel.{0,30}erreicht/i.test(nachLang),
    brotEi: zaehle(/Brot|Kauen|Ei gekocht|gekochte[sn]? Ei/gi, maxT.join(" ")), klarSinn: zaehle(/(soweit )?(alles )?klar\?|Sinn\?|verstanden\?/gi, maxT.join(" ")),
    fragen: zaehle(/\?/g, maxT.join(" ")), maxTurns: maxT.length };
  Deno.writeTextFileSync(OUT, JSON.stringify({ arm: ARM, masse, score, log }, null, 1));
  console.log(ARM, JSON.stringify(score)); try { ws.close(); } catch { /* */ } Deno.exit(0);
};
setTimeout(() => fertig("timeout"), 360_000);
const send = () => { const x = SKRIPT[i++]; const t = x.regie ?? x.s!; if (x.s) log.push({ who: "S", t }); else log.push({ who: "R", t: t.slice(0, 80) });
  ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: x.s ? `Suat: ${t}` : t }] }], turnComplete: true } })); };
ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `models/${env.GEMINI_LIVE_MODEL_ID || "gemini-3.1-flash-live-preview"}`, generationConfig: { responseModalities: ["AUDIO"], speechConfig: { language_code: "de-DE" } },
  systemInstruction: { parts: [{ text: sys }] }, outputAudioTranscription: {} } }));
ws.onmessage = async (e) => { const m = JSON.parse(typeof e.data === "string" ? e.data : await (e.data as Blob).text());
  if (m.error) { console.error("API error", JSON.stringify(m.error).slice(0, 300)); fertig("api_error"); }
  if (m.setupComplete) send();
  const sc = m.serverContent; if (sc?.outputTranscription?.text) out += sc.outputTranscription.text;
  if (sc?.turnComplete) { log.push({ who: "M", t: out.trim() }); out = ""; if (i < SKRIPT.length) send(); else fertig("ok"); } };
ws.onclose = (e) => fertig(`closed ${e.code} ${e.reason}`);
