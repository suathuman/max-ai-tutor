// Model-silent escalation (apps/web/lib/voice/stumm-karar.ts) — 2026-12-02. Run: deno test -A --no-check tests/
// Fixtures: real sessions.metrics.latencyLog (tests/fixtures/stumm/latency-*.json), replayed by fixtures/stumm/replay.ts.
import assert from "node:assert/strict";
import { STUMM_MAX_VERSUCHE, STUMM_MIN_ABSTAND_MS, STUMM_NACH_NUDGE_MS, STUMM_RUHE_MS, stummEntscheid, type StummLage } from "../apps/web/lib/voice/stumm-karar.ts";
import { replay, type Ev } from "./fixtures/stumm/replay.ts";

const load = (id: string): Ev[] => JSON.parse(Deno.readTextFileSync(new URL(`./fixtures/stumm/latency-${id}.json`, import.meta.url))).events;

Deno.test("stumm: bcaed65d (3.4 min, user_tx 170.9 s, three nudges, no audio since 99 s) → relay at ~195 s, 24 s after his answer, before he hung up (201 s)", () => {
  const f = replay(load("bcaed65d"), { stopAfterFirst: true });
  assert.equal(f.length, 1);
  assert.equal(f[0].entscheid, "relay");
  assert.ok(f[0].atSec > 184.6 + STUMM_NACH_NUDGE_MS / 1000 - 0.5 && f[0].atSec < 200, `fired at ${f[0].atSec}`);
});

Deno.test("stumm: 822f68a2 (unanswered user_tx at 890.6 s after punkt_abschliessen) → relay at ~916 s, then 2nd attempt, then the visible message", () => {
  const f = replay(load("822f68a2"));
  assert.deepEqual(f.map((x) => x.entscheid), ["relay", "relay", "hinweis"]);
  assert.ok(f[0].atSec > 901 && f[0].atSec < 925, `first at ${f[0].atSec}`);
  assert.ok(f[1].atSec - f[0].atSec >= STUMM_MIN_ABSTAND_MS / 1000, "loop guard: ≥ 25 s between stall relays");
});

Deno.test("stumm: healthy session 91c82897 (23 answered turns, slowest 6.8 s) never fires", () => {
  assert.deepEqual(replay(load("91c82897")), []);
});

Deno.test("stumm: the decision needs an UNANSWERED utterance + an ignored nudge + a quiet Suat", () => {
  const basis: StummLage = {
    now: 100_000, unbeantwortetSeit: 60_000, letzteModellAktivitaet: 50_000, letzterNudge: 80_000, letzteNutzerAktivitaet: 61_000,
    nutzerSpricht: false, modellSpricht: false, toolPending: 0, pausiert: false, stillHalten: false, relayLaeuft: false,
    versuch: 0, letzterStummAt: 0, hinweisGezeigt: false,
  };
  assert.equal(stummEntscheid(basis), "relay");
  const nein = (p: Partial<StummLage>) => assert.equal(stummEntscheid({ ...basis, ...p }), "warten", JSON.stringify(p));
  nein({ letzteModellAktivitaet: 70_000 }); // the model answered after his utterance
  nein({ unbeantwortetSeit: 0 });
  nein({ letzterNudge: 0 }); // the nudge has not been sent yet → the nudge goes first
  nein({ letzterNudge: 100_000 - STUMM_NACH_NUDGE_MS + 1 });
  nein({ letzteNutzerAktivitaet: 100_000 - STUMM_RUHE_MS + 1 }); // he is still talking / his transcript is not in yet
  nein({ nutzerSpricht: true }); nein({ modellSpricht: true }); nein({ toolPending: 1 });
  nein({ pausiert: true }); nein({ stillHalten: true }); nein({ relayLaeuft: true });
  nein({ letzterStummAt: 100_000 - STUMM_MIN_ABSTAND_MS + 1 });
});

Deno.test("stumm: loop guard — after STUMM_MAX_VERSUCHE the visible message comes once, then silence", () => {
  const l: StummLage = {
    now: 100_000, unbeantwortetSeit: 60_000, letzteModellAktivitaet: 50_000, letzterNudge: 80_000, letzteNutzerAktivitaet: 61_000,
    nutzerSpricht: false, modellSpricht: false, toolPending: 0, pausiert: false, stillHalten: false, relayLaeuft: false,
    versuch: STUMM_MAX_VERSUCHE, letzterStummAt: 0, hinweisGezeigt: false,
  };
  assert.equal(stummEntscheid({ ...l, versuch: STUMM_MAX_VERSUCHE - 1 }), "relay");
  assert.equal(stummEntscheid(l), "hinweis");
  assert.equal(stummEntscheid({ ...l, hinweisGezeigt: true }), "warten");
});
