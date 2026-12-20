# DALGA 1 + 1b — deploy in one sitting

Branch `fix/dalga1-2026-12-01` lives in the worktree `/path/to/projects/max-wt/dalga1`.
Suat runs the steps himself, only when no MAX session is open.
Before every step, run the precheck. Exit 3 means a session is live or ended less than 5 minutes ago: **STOP**.

```sh
W="/path/to/projects/max-wt/dalga1"
R="/path/to/projects/uzh-prep-uretim/scratch/max-dalga1/relabel/2026-12-01T23-32-54-496Z/relabel-set.json"
pre() { (cd "$W" && deno run --allow-net --allow-read --allow-env --allow-run scripts/dalga1-precheck.ts --relabel "$R") || { echo "STOP — aktive Sitzung"; return 1; }; }
```

## 0. Starting state

`pre` → expected values:
- exit 0
- `exam_unit_progress: 81 … unsicher 59 … offen 0`
- `Relabel-Satz (11): unsicher 11`
- `~/max HEAD: 108fc09`
- `web BUILD_ID: hXEDsaO2Cnm92xOpBfIIb` on :3000

Also write down the edge versions:
```sh
cd ~/max && npm run sb:list
```
Note the version numbers of session-start, session-end and process-jobs. They are the rollback reference.

## 1. Edge (session-start, session-end, process-jobs — all three together)

1. Run `pre`.
2. Deploy:
   ```sh
   cd "$W" && npx --yes supabase@latest functions deploy --use-api --project-ref YOUR_PROJECT_REF --yes session-start session-end process-jobs
   ```
   - This must run in Suat's own terminal: the CLI reads its key from the macOS keychain.
3. Check: `npm run sb:list` shows the version numbers raised by 1.
4. Check the live dryRun (no writes, no model call):
   ```sh
   cd ~/max && node --env-file=.env.local -e 'fetch(process.env.SUPABASE_URL+"/functions/v1/session-start",{method:"POST",headers:{"content-type":"application/json",Authorization:"Bearer "+process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY},body:JSON.stringify({userId:process.env.MAX_USER_ID,dryRun:true,languageMode:"de-DE",examSubject:"chemie",examTopic:"chem-atom2-01",examKind:"lernen"})}).then(r=>r.json()).then(b=>{const p=b.lernplan||[];console.log(p.map(x=>x.unitId.slice(0,8)+":"+x.art+(x.rolle==="grundlage"?"*G":"")).join(" "));console.log("langMin",p.filter(x=>x.langMin).map(x=>x.langMin),"leiter",p.filter(x=>x.leiter).length,"Brot",JSON.stringify(b).includes("Brot beim langen Kauen"))})'
   ```
   Expected:
   - Punkt 1 is **not** `dd7b7c30:vor*G`. Today it is `921d14bd:begriff*G`.
   - `langMin [250]`, `leiter 1`, `Brot false`.
5. **Rollback** (≈1 min; the data needs no change: every new field is additive):
   ```sh
   cd ~/max && npx --yes supabase@latest functions deploy --use-api --project-ref YOUR_PROJECT_REF --yes session-start session-end process-jobs
   ```
   - ~/max main = 108fc09 = the deployed state before step 1, as long as step 2 has not been done yet.
   - After step 2, use `git -C ~/max worktree add ~/max-wt-108 108fc09` and deploy from there.

## 2. Web (production build — the merge alone is NOT the deploy)

- `:3000` is `next-server` started by `pnpm start` (production). Measured 2026-12-02: PID 76066, parent 76047 `corepack pnpm start`, BUILD_ID hXEDsaO2Cnm92xOpBfIIb, built 27.11 22:20.
- A test build of this branch in the worktree PASSED (`next build`, exit 0).
  - The build needs network for Google Fonts (`lib/fonts.ts`). Inside a sandbox it fails at `next/font` — a network error, not a code error.

Steps:
1. Run `pre`.
2. Back up the current build as an APFS clone (nothing is moved):
   ```sh
   B=~/max-yedek/$(date +%F)/next-$(cat ~/max/apps/web/.next/BUILD_ID); mkdir -p "$(dirname "$B")" && cp -cR ~/max/apps/web/.next "$B" && ls "$B/BUILD_ID"
   ```
3. Fast-forward main:
   ```sh
   git -C ~/max merge --ff-only fix/dalga1-2026-12-01
   ```
   - Afterwards, git log must show the branch's last commit.
   - The nightly patrol runs from main, so the edge code in main now matches the deployed edge.
4. Build:
   ```sh
   cd ~/max/apps/web && pnpm build
   ```
   - Must end with exit 0. If it fails: do NOT restart. The old server keeps running and step 5 below is the rollback.
5. Restart:
   ```sh
   kill 76047 76066
   ```
   - Use the PIDs that `pre` printed.
   - Then start detached:
   ```sh
   cd ~/max/apps/web && nohup pnpm start > ~/max-yedek/$(date +%F)/web-start.log 2>&1 &
   ```
6. Check:
   - `curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/` → 200; same for `/exam` → 200.
   - `pre` shows the new BUILD_ID.
   - Do not open `/call`: it starts a session.
7. **Rollback web:**
   ```sh
   kill <new PIDs>; mv ~/max/apps/web/.next ~/max/apps/web/.next-dalga1-$(cat ~/max/apps/web/.next/BUILD_ID); cp -cR "$B" ~/max/apps/web/.next; cd ~/max/apps/web && nohup pnpm start > … &
   ```
   - The code switch alone would be `REGELN = REGELN_VOR_DALGA1` in apps/web/lib/lern-ablauf.ts plus a rebuild.

## 3. Relabel (11 rows, unsicher → offen, never deleted)

1. Run `pre`. It must still show `Relabel-Satz (11): unsicher 11`.
2. Apply:
   ```sh
   cd "$W" && deno run --allow-net --allow-read --allow-write --allow-env scripts/dalga1-relabel.ts --apply --bestaetigt 11
   ```
   - The script exports first (a new SSD folder with all 81 rows plus `rueckgaengig.json`).
   - Every PATCH carries the guard `status = unsicher`.
   - If the set is not 11 right now, the script refuses: STOP and look at the export.
3. **Confirm with a SELECT:** `pre`. Expected:
   - `unsicher 48 · offen 11 · dalga1-relabel 11`
   - `Relabel-Satz (11): offen 11 · mit Notiz «dalga1-relabel» 11`
4. **Rollback:** take `rueckgaengig.json` from the export folder and, for each row, run
   ```
   PATCH exam_unit_progress?user_id=eq.<U>&unit_id=eq.<id>&status=eq.offen
   ```
   with body `{status:"unsicher", notiz:<old>}`.

## 4. Packet gate D12 (uzh-prep, after the deploy)

- Turn it on: add `"lernenKopya": true` to `~/UZH/uzh-prep/data/max-tagespaket-ayar.json`.
  - From then on the 06:10 morning job uploads the Lernen copy of red packets. It removes:
    - concepts with an unsourced number or another content error;
    - non-verbatim «seine_fehler» quotes;
    - a red simulation.
  - The copy goes through the same V-01 gate.
- Turn it off: set the field to false, or remove it.

## 5. After his first session

```sh
cd ~/UZH/uzh-prep && node tools/max-ders-olcum.js <session-id>
```

Read the KABUL line. Targets:
- Grundlage ≤1
- the Grundlage concept is not in the last 3 sessions
- in-session repetitions ≤1
- III ≥ 25 %
- Brot/Ei = 0
