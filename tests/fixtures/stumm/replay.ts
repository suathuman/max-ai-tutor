// Replays a recorded latencyLog (sessions.metrics.latencyLog) through stummEntscheid() at 500-ms steps, the way webrtc-client's
// 1-s watchdog would see it. Approximations: «speaking» = model audio within 1.5 s; mic active = between user_speech_start/end.
import { stummEntscheid, type StummLage } from "../../../apps/web/lib/voice/stumm-karar.ts";

export type Ev = { t: number; e: string; c: number; d?: string | number; t2?: number; n?: number };
export type Fire = { atSec: number; entscheid: "relay" | "hinweis"; unansweredForSec: number };

export function replay(events: Ev[], opts: { stopAfterFirst?: boolean } = {}): Fire[] {
  const ev = [...events].sort((a, b) => a.t - b.t);
  const t0 = ev[0].t, end = Math.max(...ev.map((x) => x.t2 ?? x.t)) + 40_000;
  const fires: Fire[] = [];
  let i = 0;
  let unanswered = 0, lastModel = 0, lastNudge = 0, lastVoice = 0, lastTx = 0, micOn = false, tool = 0, versuch = 0, lastStumm = 0, hinweis = false;
  for (let now = t0; now <= end; now += 500) {
    while (i < ev.length && ev[i].t <= now) {
      const x = ev[i++];
      const t2 = Math.min(x.t2 ?? x.t, now);
      if (x.e === "user_tx") { lastTx = t2; if (unanswered <= lastModel) unanswered = x.t; }
      else if (x.e === "audio" || x.e === "max_tx" || x.e === "gen_complete") { lastModel = Math.max(lastModel, t2); versuch = 0; hinweis = false; }
      else if (x.e === "nudge") lastNudge = x.t;
      else if (x.e === "user_speech_start") micOn = true;
      else if (x.e === "user_speech_end") { micOn = false; lastVoice = x.t; }
      else if (x.e === "tool_call") tool++;
      else if (x.e === "tool_resp") tool = Math.max(0, tool - 1);
      else if (x.e === "relay_switch") { unanswered = 0; lastNudge = 0; versuch = 0; lastStumm = 0; } // new connection, fresh state
    }
    const l: StummLage = {
      now, unbeantwortetSeit: unanswered, letzteModellAktivitaet: lastModel, letzterNudge: lastNudge,
      letzteNutzerAktivitaet: Math.max(lastVoice, lastTx), nutzerSpricht: micOn, modellSpricht: now - lastModel < 1_500 && lastModel > 0,
      toolPending: tool, pausiert: false, stillHalten: false, relayLaeuft: false, versuch, letzterStummAt: lastStumm, hinweisGezeigt: hinweis,
    };
    const d = stummEntscheid(l);
    if (d === "relay") { fires.push({ atSec: (now - t0) / 1000, entscheid: d, unansweredForSec: (now - unanswered) / 1000 }); versuch++; lastStumm = now; if (opts.stopAfterFirst) return fires; }
    if (d === "hinweis") { fires.push({ atSec: (now - t0) / 1000, entscheid: d, unansweredForSec: (now - unanswered) / 1000 }); hinweis = true; }
  }
  return fires;
}
