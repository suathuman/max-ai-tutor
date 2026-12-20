const LA = await import("../../supabase/functions/_shared/lern-auswahl.ts");
const qs = JSON.parse(Deno.readTextFileSync(Deno.args[0])) as any[];
const roh = qs.filter((q) => Array.isArray(q.expected_skeleton) && q.expected_skeleton.some(LA.rohCozumJson));
const mitLabel = roh.filter((q) => /\bAufgab(?:e|en|a)\s+\d/.test(String(q.expected_skeleton.find(LA.rohCozumJson)).slice(0, 600)));
const w = qs.filter((q) => LA.loesungWiderspricht(q));
console.log(JSON.stringify({ rohJson: roh.length, bySource: Object.fromEntries([...new Set(roh.map((q) => q.source))].map((s) => [s, roh.filter((q) => q.source === s).length])), soruMitAufgabeLabel: mitLabel.length, widerspricht: w.map((q) => q.source_ref), mitLoesung: roh.filter((q) => LA.loesungZeile(q)).length }));
