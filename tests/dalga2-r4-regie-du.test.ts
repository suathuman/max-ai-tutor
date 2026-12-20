// dalga2 round 4 (A1): Regie notes address MAX in du-form — the Regie-note half of r3 fb6fc3d, WITHOUT r3's Lernen rule 6.
import assert from "node:assert/strict";
const src = Deno.readTextFileSync(new URL("../apps/web/lib/pruef-regie.ts", import.meta.url));
Deno.test("r4/A1: Regie notes address MAX in du-form (no Sie-imperative to MAX outside quoted exam text)", () => {
  const notes = [...src.matchAll(/`(\(Regie-Notiz[^`]*|Festgehalten[^`]*)`/g)].map((m) => m[1].replace(/«[^»]*»/g, "«…»"));
  assert(notes.length >= 3);
  for (const n of notes) assert(!/\b(Stellen|Fragen|Machen|Gehen|Greifen|Beginnen|Halten|Lassen) Sie\b/.test(n), n.slice(0, 120));
});
