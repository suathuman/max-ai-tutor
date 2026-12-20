// Relay / repeat fix (apps/web/lib/voice/relay-devir.ts) — 2026-11-24. Run: deno test -A --no-check tests/
// Data: tests/fixtures/relay-2026-11-24.json = Suat's two real sessions of 2026-11-24 (79c5e4d8 Enzyme, d6c2d9cf Chemie):
// MAX sentences, the earlier-session questions the client gets as fruehereFragen, and the relay/nudge/close events.
import assert from "node:assert/strict";
import { FRAGE_WORT_STOP, frageWorteAlt, frageWorteStreng, gleicheFrage, gleicheFrageImGespraech, NACH_RELAY_MAX_MS, nachRelayAktiv, nachRelayFenster, nachRelayNotiz, RelayZeitgeber } from "../apps/web/lib/voice/relay-devir.ts";

const FIX = JSON.parse(await Deno.readTextFile(new URL("./fixtures/relay-2026-11-24.json", import.meta.url)));
const S = FIX.sitzungen["79c5e4d8"];
const MIN = 60_000;

/* ---------- fake clock ---------- */
function uhr() {
  let now = 0, seq = 0;
  const q = new Map<number, { at: number; fn: () => void }>();
  return {
    api: { now: () => now, setTimeout: (fn: () => void, ms: number) => { const h = ++seq; q.set(h, { at: now + ms, fn }); return h; }, clearTimeout: (h: unknown) => { q.delete(h as number); } },
    pending: () => q.size,
    lauf(bis: number) { // run all timers due up to `bis`, in time order
      for (;;) {
        const next = [...q.entries()].filter(([, v]) => v.at <= bis).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) { now = bis; return; }
        q.delete(next[0]); now = next[1].at; next[1].fn();
      }
    },
    get now() { return now; },
  };
}

Deno.test("relay timer: the measured session leaked — 10 relays in 41 min, children exactly 8.0 min after earlier relays", () => {
  const sw: number[] = S.ereignisse.filter((e: { e: string }) => e.e === "relay_switch").map((e: { min: number }) => e.min);
  const st: number[] = S.ereignisse.filter((e: { e: string }) => e.e === "relay_start").map((e: { min: number }) => e.min);
  assert.equal(sw.length, 10);
  // the relays at 21.0, 25.7, 29.4, 33.8, 36.3, 37.8 each start 8.0 (±0.1) min after an EARLIER relay_switch — parallel chains
  const kinder = st.filter((s) => sw.some((w) => Math.abs(s - w - 8) < 0.1));
  assert.ok(kinder.length >= 6, `children of earlier relays: ${kinder.length}`);
});

Deno.test("relay timer: one owner — re-arming (urgent close, resume, pre-block) never leaves a second timer", () => {
  const u = uhr();
  const z = new RelayZeitgeber(u.api);
  const relays: number[] = [];
  const BUDGET = 8 * MIN;
  const relay = () => { relays.push(u.now / MIN); z.arm(BUDGET, relay); }; // success path re-arms with the full budget
  z.arm(BUDGET, relay);
  // the measured disturbances of 79c5e4d8: abnormal closes (urgent relay now) at 12.72 and 17.52 min,
  // plus the arm sources that bypassed the old clear (resume / pre-block) — every one of them must replace, not add
  for (const t of [3.1, 5.4, 12.72, 17.52, 19.0]) { u.lauf(t * MIN); z.arm(t === 12.72 || t === 17.52 ? 0 : BUDGET, relay); assert.equal(u.pending(), 1); }
  u.lauf(41 * MIN);
  assert.equal(u.pending(), 1);
  // with ONE timer: urgent relays at 12.72 and 17.52, then only every 8 min — 19.0 re-armed the budget, so 27.0, 35.0
  assert.deepEqual(relays.map((x) => +x.toFixed(2)), [12.72, 17.52, 27, 35]);
});

Deno.test("relay timer: pause returns the remaining budget and a stale callback after cancel does nothing", () => {
  const u = uhr();
  const z = new RelayZeitgeber(u.api);
  let n = 0;
  z.arm(8 * MIN, () => n++);
  u.lauf(3 * MIN);
  const rest = z.pause();
  assert.equal(rest, 5 * MIN);
  assert.equal(z.armed, false);
  u.lauf(20 * MIN);
  assert.equal(n, 0);
  z.arm(rest, () => n++);
  u.lauf(26 * MIN);
  assert.equal(n, 1);
});

Deno.test("after relay: the first nudge forbids repeating and names one move; open question → long window", () => {
  for (const z of [{ offeneFrage: true, antwortOffen: false }, { offeneFrage: false, antwortOffen: true }, { offeneFrage: false, antwortOffen: false }]) {
    const t = nachRelayNotiz(z);
    assert.match(t, /wiederhole davon NICHTS/);
    assert.match(t, /MAX HAT SCHON GESAGT/); // the carryover label from session-relay.ts summarizeForCarryover
  }
  assert.match(nachRelayNotiz({ offeneFrage: true, antwortOffen: false }), /Lass dir ruhig Zeit/);
  assert.match(nachRelayNotiz({ offeneFrage: false, antwortOffen: true }), /NUR auf diese letzte Äusserung/);
  // 79c5e4d8: the «idle» nudge came 0.17–0.23 min after relay_switch, i.e. inside the 25-s open-question window
  assert.equal(nachRelayFenster({ offeneFrage: true, antwortOffen: false }, 10_000, 25_000), 25_000);
  assert.equal(nachRelayFenster(undefined, 10_000, 25_000), 10_000);
  const sw: number[] = S.ereignisse.filter((e: { e: string }) => e.e === "relay_switch").map((e: { min: number }) => e.min);
  const frueheNudges = S.ereignisse.filter((e: { e: string; d: string; min: number }) => e.e === "nudge" && e.d === "idle" && sw.some((w) => e.min - w >= 0 && (e.min - w) * MIN < 25_000));
  assert.ok(frueheNudges.length >= 2, "the measured replays were nudged inside 25 s after a relay");
});

/* ---------- repeat matcher on the real questions ---------- */
const istFrage = (x: string) => x.trim().endsWith("?") || /\b(erklär(?:e|en|st)?|fass\w*\b.*zusammen|nenn\w*|beschreib\w*|stell dir vor)\b/i.test(x);
const alt = (w: Set<string>, f: Set<string>) => [...w].filter((x) => f.has(x)).length / Math.max(1, Math.min(w.size, f.size)) >= 0.6;
const altWorte = (s: string) => new Set((s.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).filter((x) => !FRAGE_WORT_STOP.test(x)));

function frueherAlarme(sess: { frueher: string[]; maxSaetze: string[] }, neu: boolean): string[] {
  const F = sess.frueher.map((q) => ({ q, w: neu ? frageWorteStreng(q, FRAGE_WORT_STOP) : altWorte(q) })).filter((f) => f.w.size >= 3);
  const out: string[] = [];
  for (const satz of sess.maxSaetze.filter(istFrage)) {
    const w = neu ? frageWorteStreng(satz, FRAGE_WORT_STOP) : altWorte(satz);
    if (w.size < 3 || satz.split(/\s+/).length < 6) continue;
    if (F.some((f) => (neu ? gleicheFrage(w, f.w) : alt(w, f.w)))) out.push(satz);
  }
  return out;
}

Deno.test("früher-Sitzung alarms: the old rule fired on generic words, the new one does not", () => {
  const vorher = frueherAlarme(S, false);
  const nachher = frueherAlarme(S, true);
  assert.ok(vorher.length >= 7, `old rule alarms: ${vorher.length}`);
  assert.ok(vorher.some((s) => /Verdauung passieren/.test(s)), "«Was würde mit der Verdauung passieren?» matched «Was würde passieren, wenn wir diesen Cofaktor entfernen?»");
  for (const s of nachher) assert.ok(!/Verdauung passieren|weiteres Beispiel|nennt man diese Hürde/.test(s), `false alarm left: ${s}`);
  assert.ok(nachher.length <= 1, `new rule alarms: ${nachher.join(" | ")}`);
});

Deno.test("in-session repeats keep the old rule: the 3×/4× stopper fires as before", () => {
  const fragen = S.maxSaetze.filter(istFrage).filter((s: string) => s.split(/\s+/).length >= 6);
  const gesehen: { w: Set<string>; n: number; s: string }[] = [];
  for (const s of fragen) {
    const w = frageWorteAlt(s, FRAGE_WORT_STOP);
    if (w.size < 3) continue;
    const a = gesehen.find((g) => gleicheFrageImGespraech(w, g.w));
    if (a) a.n++; else gesehen.push({ w, n: 1, s });
  }
  // identical to the pre-2026-11-24 matcher (altWorte + alt) on the same data
  const altGesehen: { w: Set<string>; n: number }[] = [];
  for (const s of fragen) { const w = altWorte(s); if (w.size < 3) continue; const a = altGesehen.find((g) => alt(w, g.w)); if (a) a.n++; else altGesehen.push({ w, n: 1 }); }
  assert.deepEqual(gesehen.map((g) => g.n), altGesehen.map((g) => g.n));
  const papier = gesehen.find((g) => /auf Papier/.test(g.s));
  assert.ok(papier && papier.n >= 3, `drawing question counted ${papier?.n} (stop fires at 3)`);
});

Deno.test("post-relay note: only for the first silence — gone after activity or 60 s (d6c2d9cf: first idle nudge 6.7 min after relay)", () => {
  assert.equal(nachRelayAktiv(0, 14_000, false), true);   // 79c5e4d8: nudge 0.23 min after relay_switch
  assert.equal(nachRelayAktiv(0, 14_000, true), false);   // Suat or MAX spoke on the new connection
  assert.equal(nachRelayAktiv(0, NACH_RELAY_MAX_MS + 1, false), false);
  const D = FIX.sitzungen["d6c2d9cf"];
  const sw: number[] = D.ereignisse.filter((e: { e: string }) => e.e === "relay_switch").map((e: { min: number }) => e.min);
  const spaet = D.ereignisse.filter((e: { e: string; d: string; min: number }) => e.e === "nudge" && e.d === "idle")
    .map((e: { min: number }) => { const r = Math.max(...sw.filter((w) => w <= e.min)); return (e.min - r) * MIN; })
    .filter((dt: number) => Number.isFinite(dt) && dt > NACH_RELAY_MAX_MS);
  assert.ok(spaet.length >= 1, "a late idle nudge exists in the data and must NOT get the post-relay note");
  for (const dt of spaet) assert.equal(nachRelayAktiv(0, dt, false), false);
});
