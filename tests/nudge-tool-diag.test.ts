// 2026-12-02 — nudge gates, tool deadline, stall self-diagnosis, stuck-tool escalation. Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { idleNudgeErlaubt, replyNudgeErlaubt, NUDGE_MIN_ABSTAND_MS, type NudgeLage } from "../apps/web/lib/voice/nudge-karar.ts";
import { mitFrist } from "../apps/web/lib/voice/tool-frist.ts";
import { diagFormat, nachrichtSchluessel, zaehle } from "../apps/web/lib/voice/stumm-diag.ts";
import { STUMM_TOOL_HAENGT_MS, stummEntscheid, type StummLage } from "../apps/web/lib/voice/stumm-karar.ts";

const basis: NudgeLage = { now: 100_000, letzterNudge: 0, antwortOffen: false, letzteToolAntwort: 0, letztesModellSignal: 0, replyNach: 6_500 };

Deno.test("idle nudge: never while his answer is unanswered (822f68a2@890 / 79c5e4d8@1479 / 2a797df9@2413: tool_resp +0 ms, idle nudge ~10 s later → interrupted)", () => {
  assert.equal(idleNudgeErlaubt({ ...basis, antwortOffen: true }), false);
  assert.equal(idleNudgeErlaubt({ ...basis, antwortOffen: false }), true);
});

Deno.test("nudges keep a minimum gap (bcaed65d idle 181.6 → reply 184.6; 79c5e4d8 idle 1489.8 → reply 1490.8 cancelled each other)", () => {
  const n = 181_600;
  assert.equal(replyNudgeErlaubt({ ...basis, now: 184_600, letzterNudge: n, antwortOffen: true }), false);
  assert.equal(replyNudgeErlaubt({ ...basis, now: n + NUDGE_MIN_ABSTAND_MS, letzterNudge: n, antwortOffen: true }), true);
  assert.equal(idleNudgeErlaubt({ ...basis, now: n + 1_000, letzterNudge: n }), false);
});

Deno.test("reply nudge waits after a tool response and while the model still signals (2a797df9@2017: tool resp 4 s, reply nudge 0.6 s later)", () => {
  assert.equal(replyNudgeErlaubt({ ...basis, letzteToolAntwort: 100_000 - 600, antwortOffen: true }), false);
  assert.equal(replyNudgeErlaubt({ ...basis, letzteToolAntwort: 100_000 - 7_000, antwortOffen: true }), true);
  assert.equal(replyNudgeErlaubt({ ...basis, letztesModellSignal: 100_000 - 1_000, antwortOffen: true }), false);
});

Deno.test("mitFrist: rejecting / throwing / hanging handlers always settle with the fallback; a good one passes through", async () => {
  assert.equal(await mitFrist(() => Promise.reject(new Error("x")), 1_000, "fb"), "fb");
  assert.equal(await mitFrist((() => { throw new Error("sync"); }) as () => string, 1_000, "fb"), "fb");
  const t0 = Date.now();
  assert.equal(await mitFrist(() => new Promise<string>(() => {}), 60, "fb"), "fb");
  assert.ok(Date.now() - t0 < 500);
  assert.equal(await mitFrist(async () => "ok", 1_000, "fb"), "ok");
});

Deno.test("stall escalation is not blocked for ever by a stuck tool (toolPending > 0 longer than STUMM_TOOL_HAENGT_MS)", () => {
  const l: StummLage = {
    now: 100_000, unbeantwortetSeit: 60_000, letzteModellAktivitaet: 50_000, letzterNudge: 80_000, letzteNutzerAktivitaet: 61_000,
    nutzerSpricht: false, modellSpricht: false, toolPending: 1, pausiert: false, stillHalten: false, relayLaeuft: false,
    versuch: 0, letzterStummAt: 0, hinweisGezeigt: false, toolPendingSeit: 100_000 - 2_000,
  };
  assert.equal(stummEntscheid(l), "warten");
  assert.equal(stummEntscheid({ ...l, toolPendingSeit: 100_000 - STUMM_TOOL_HAENGT_MS - 1 }), "relay");
});

Deno.test("diag record: server keys by abbreviation, mic frames sent, bufferedAmount, ≤ 120 chars", () => {
  const rx: Record<string, number> = {};
  zaehle(rx, nachrichtSchluessel({ serverContent: { inputTranscription: { text: "a" } } }));
  zaehle(rx, nachrichtSchluessel({ usageMetadata: { promptTokenCount: 1 }, serverContent: { turnComplete: true } }));
  zaehle(rx, nachrichtSchluessel({ toolCall: {} }));
  assert.deepEqual(rx, { iT: 1, use: 1, tc: 1, tool: 1 });
  const d = diagFormat({ rx, audioGesendet: 37, buffered: 0, seitMs: 6700, grund: "reply" });
  assert.equal(d, "rx=iT:1,use:1,tc:1,tool:1|tx=37|buf=0|dt=6.7|reply");
  assert.ok(diagFormat({ rx: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, 1])), audioGesendet: 1, buffered: 1, seitMs: 1, grund: "x" }).length <= 120);
  assert.equal(diagFormat({ rx: {}, audioGesendet: 0, buffered: 0, seitMs: 0, grund: "stumm" }).startsWith("rx=-|"), true);
});
