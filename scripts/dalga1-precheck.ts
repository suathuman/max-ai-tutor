// DALGA 1 — READ-ONLY pre/post check for the one-sitting deploy (scripts/dalga1-deploy-checklist.md). GET only; never writes.
//   deno run --allow-net --allow-read --allow-env --allow-run scripts/dalga1-precheck.ts [--relabel <relabel-set.json>]
// Exit 0 = no live session (safe to do the next step); exit 3 = a session is live or was active in the last 5 minutes → STOP.
const env: Record<string, string> = {};
for (const f of [".env.local", "apps/web/.env.local"]) {
  try { for (const l of Deno.readTextFileSync(`${Deno.env.get("HOME")}/max/${f}`).split("\n")) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l.trim()); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); } } catch { /* */ }
}
const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
const get = async <T>(q: string): Promise<T> => { const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${q}`, { headers: H }); if (!r.ok) throw new Error(`${q}: ${r.status}`); return r.json(); };
const U = env.MAX_USER_ID;
const jetzt = Date.now();

// 1) live sessions
const live = await get<{ id: string; started_at: string; status: string; checkpointAt: string | null; exam_kind: string | null }[]>(
  `sessions?select=id,started_at,status,checkpointAt:metrics->>checkpointAt,exam_kind:metrics->>exam_kind&user_id=eq.${U}&order=started_at.desc&limit=5`);
const aktiv = live.filter((s) => s.status === "live" && (jetzt - Date.parse(s.checkpointAt ?? s.started_at) < 5 * 60_000 || jetzt - Date.parse(s.started_at) < 70 * 60_000));
console.log(`letzte Sitzung: ${live[0]?.id.slice(0, 8)} ${live[0]?.status} ${live[0]?.started_at}`);
console.log(`status=live (alle): ${live.filter((s) => s.status === "live").map((s) => `${s.id.slice(0, 8)} cp=${s.checkpointAt ?? "—"}`).join(" · ") || "keine"}`);
console.log(aktiv.length ? `✗ AKTIVE SITZUNG: ${aktiv.map((s) => s.id.slice(0, 8)).join(", ")} — NICHT weitermachen` : "✓ keine aktive Sitzung (live + Checkpoint < 5 min oder Start < 70 min)");

// 2) progress counts
const P = await get<{ unit_id: string; status: string; notiz: string | null }[]>(`exam_unit_progress?select=unit_id,status,notiz&user_id=eq.${U}`);
const z = (s: string) => P.filter((p) => p.status === s).length;
console.log(`exam_unit_progress: ${P.length} Zeilen · unsicher ${z("unsicher")} · sitzt ${z("sitzt")} · gefestigt ${z("gefestigt")} · offen ${z("offen")} · dalga1-relabel ${P.filter((p) => /dalga1-relabel/.test(p.notiz ?? "")).length}`);
const ri = Deno.args.indexOf("--relabel");
if (ri >= 0) {
  const set = (JSON.parse(Deno.readTextFileSync(Deno.args[ri + 1])).set as { unit_id: string }[]).map((x) => x.unit_id);
  const by = new Map(P.map((p) => [p.unit_id, p]));
  const st = set.map((id) => by.get(id)?.status ?? "—");
  console.log(`Relabel-Satz (${set.length}): unsicher ${st.filter((x) => x === "unsicher").length} · offen ${st.filter((x) => x === "offen").length} · mit Notiz «dalga1-relabel» ${set.filter((id) => /dalga1-relabel/.test(by.get(id)?.notiz ?? "")).length} · andere ${st.filter((x) => x !== "unsicher" && x !== "offen").length}`);
}

// 3) web server + main tree (local, read-only)
const run = async (cmd: string[]) => { try { const o = await new Deno.Command(cmd[0], { args: cmd.slice(1), stdout: "piped", stderr: "null" }).output(); return new TextDecoder().decode(o.stdout).trim(); } catch { return "?"; } };
console.log(`~/max HEAD: ${await run(["git", "-C", `${Deno.env.get("HOME")}/max`, "log", "--oneline", "-1"])}`);
console.log(`~/max status: ${(await run(["git", "-C", `${Deno.env.get("HOME")}/max`, "status", "--short"])) || "sauber"}`);
let build = "?"; try { build = Deno.readTextFileSync(`${Deno.env.get("HOME")}/max/apps/web/.next/BUILD_ID`).trim(); } catch { /* */ }
console.log(`web BUILD_ID: ${build} · :3000 → ${(await run(["lsof", "-nP", "-iTCP:3000", "-sTCP:LISTEN", "-t"])) || "kein Prozess"}`);
Deno.exit(aktiv.length ? 3 : 0);
