const LA = await import("../../supabase/functions/_shared/lern-auswahl.ts");
const qs = JSON.parse(Deno.readTextFileSync(Deno.args[0])) as any[];
const AUS = { ...LA.REGELN_EDGE, bildWeit2: false };
const neu = qs.filter((q) => LA.nichtMuendlich(q.question_de, LA.REGELN_EDGE) && !LA.nichtMuendlich(q.question_de, AUS));
console.log(JSON.stringify({ pool: qs.length, nichtMuendlichVorher: qs.filter((q) => LA.nichtMuendlich(q.question_de, AUS)).length, neu: neu.length }));
for (const q of neu) console.log(`${q.id.slice(0,8)} ${q.source} ${q.subtopic_id} «${LA.bildWeit2Treffer(q.question_de)}» ${q.question_de.replace(/\s+/g," ").slice(0,140)}`);
