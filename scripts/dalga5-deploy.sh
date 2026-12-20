#!/usr/bin/env bash
# DALGA 5 web deploy (2026-12-13). Prepared and NOT run by Claude. Suat runs it himself, and only when no MAX session is open.
#
#   bash scripts/dalga5-deploy.sh             → deploy: session check → .next backup on the SSD → ff-merge → disk check → pnpm build → restart
#   bash scripts/dalga5-deploy.sh --rollback  → main back to f4312da + pnpm build + restart (the dalga5 commits stay on the branch)
#   bash scripts/dalga5-deploy.sh --dry-run   → only the checks, changes nothing
#
# Only the WEB is deployed here. The edge change (supabase/functions/_shared/exam-mode.ts, LANGANTWORT line «etwa N Minuten»)
# is NOT deployed by this script, BUT the ff-merge puts it (and scripts/exam-sync.mjs) on main. The nightly patrol (uzh-prep
# devriye.js → max-aktar.js) runs ~/max/scripts/exam-sync.mjs for real: measured 2026-12-13, buildUnits of f4312da and HEAD give
# identical units for all 716 paper items while DALGA5_BIRIM is unset (it is not in ~/max/.env.local). Do not set it.
# There is NO runtime flag: «dalga5 off» = edit apps/web/lib/lern-ablauf.ts (REGELN = REGELN_VOR_DALGA5) + rebuild, or --rollback.
# Nothing is deleted: the old build is kept as a copy on the SSD, and the replaced .next is renamed, not removed.
set -euo pipefail

MAX="$HOME/max"
WEB="$MAX/apps/web"
WT="${DEPLOY_WT:-/path/to/projects/max-wt/dalga5-oturum-kalitesi}"
BRANCH="${DEPLOY_BRANCH:-dalga5-oturum-kalitesi}"
LIVE_COMMIT="${DEPLOY_LIVE:-f4312da}"
YEDEK="/path/to/projects/max-yedek/dalga5/$(date +%F_%H%M)"
MIN_FREI_GB=3   # .next is ≈0.3 GB; pnpm build needs cache + a new .next. Measured 2026-12-13: only 5.7 GB free on the internal disk.
MODE="${1:-deploy}"

stop() { echo "STOP — $*" >&2; exit 1; }

# --- 1. no live session (exit 3 from the precheck = a session is live or ended <5 min ago) ---
sitzung_pruefen() {
  echo "== 1. Sitzungs-Check"
  (cd "$WT" && deno run --allow-net --allow-read --allow-env --allow-run scripts/dalga1-precheck.ts) || stop "aktive Sitzung oder Precheck-Fehler"
}

# --- live server PIDs (next-server on :3000 and its parent «pnpm start») ---
pids_3000() {
  local p; p=$(lsof -nP -iTCP:3000 -sTCP:LISTEN -t 2>/dev/null || true)
  [ -n "$p" ] && echo "$p $(ps -o ppid= -p $p | tr -d ' ')"
}

backup_next() {
  echo "== 2. .next sichern (Kopie auf der SSD, nichts wird verschoben)"
  [ -f "$WEB/.next/BUILD_ID" ] || stop "kein $WEB/.next/BUILD_ID"
  local id; id=$(cat "$WEB/.next/BUILD_ID")
  B="$YEDEK/next-$id"
  mkdir -p "$YEDEK"
  cp -R "$WEB/.next" "$B"
  [ "$(cat "$B/BUILD_ID")" = "$id" ] || stop "Sicherung unvollständig"
  local a b; a=$(find "$WEB/.next" -type f | wc -l | tr -d ' '); b=$(find "$B" -type f | wc -l | tr -d ' ')
  [ "$a" = "$b" ] || stop "Sicherung: $a Dateien live, $b in der Kopie"
  echo "   $B ($b Dateien, BUILD_ID $id)"
  echo "$id" > "$YEDEK/BUILD_ID-vorher"
  git -C "$MAX" rev-parse HEAD > "$YEDEK/HEAD-vorher"
}

disk_pruefen() {
  echo "== 4. Plattenplatz"
  local frei; frei=$(df -g "$WEB" | awk 'NR==2{print $4}')
  echo "   frei: ${frei} GB (mindestens ${MIN_FREI_GB} GB)"
  [ "$frei" -ge "$MIN_FREI_GB" ] || stop "zu wenig Platz — Build nicht starten (der alte Server läuft weiter)"
}

build() {
  echo "== 5. pnpm build"
  # In place, as in the dalga1 checklist (no session is live). If it fails: the broken .next is renamed (not deleted), the SSD copy
  # goes back, and there is NO restart — the old server keeps running on the old build.
  if ! (cd "$WEB" && pnpm build); then
    echo "BUILD FEHLGESCHLAGEN — kein Neustart. ACHTUNG: main steht jetzt auf $(git -C "$MAX" rev-parse --short HEAD) (gemergt), der Server läuft noch mit dem alten Build." >&2
    echo "   Zurück: bash scripts/dalga5-deploy.sh --rollback" >&2
    if [ -n "${B:-}" ] && [ -d "$B" ]; then
      [ -d "$WEB/.next" ] && mv "$WEB/.next" "$WEB/.next-fehlbuild-$(date +%H%M%S)"
      cp -R "$B" "$WEB/.next" && echo "   alter Build zurück: $(cat "$WEB/.next/BUILD_ID")"
    fi
    exit 2
  fi
}

restart() {
  echo "== 6. Neustart"
  local p; p=$(pids_3000 || true)
  [ -n "$p" ] && { echo "   kill $p"; kill $p || true; sleep 3; }
  (cd "$WEB" && nohup pnpm start > "$YEDEK/web-start.log" 2>&1 &)
  for i in $(seq 1 30); do sleep 2; [ "$(curl -s -o /dev/null -w '%{http_code}' localhost:3000/ || true)" = "200" ] && break; done
  echo "   / → $(curl -s -o /dev/null -w '%{http_code}' localhost:3000/)  /exam → $(curl -s -o /dev/null -w '%{http_code}' localhost:3000/exam)  BUILD_ID $(cat "$WEB/.next/BUILD_ID")"
  echo "   /call NICHT öffnen (startet eine Sitzung)."
}

sauber_pruefen() {
  # untracked files (e.g. .env.local backups) are fine; tracked changes in ~/max would be mixed into the build
  [ -z "$(git -C "$MAX" status --porcelain --untracked-files=no)" ] || stop "~/max hat uncommittete Änderungen"
  [ "$(git -C "$MAX" branch --show-current)" = "main" ] || stop "~/max ist nicht auf main"
}

case "$MODE" in
  --dry-run)
    sitzung_pruefen; sauber_pruefen
    git -C "$MAX" merge-base --is-ancestor main "$BRANCH" && echo "   ff möglich: main $(git -C "$MAX" rev-parse --short main) → $BRANCH $(git -C "$MAX" rev-parse --short "$BRANCH")" || stop "kein fast-forward möglich"
    disk_pruefen; echo "   live: $(pids_3000 || echo 'kein Prozess') · BUILD_ID $(cat "$WEB/.next/BUILD_ID")"
    echo "dry-run ok — nichts geändert" ;;
  deploy)
    sitzung_pruefen; sauber_pruefen
    backup_next
    echo "== 3. ff-merge main → $BRANCH"
    git -C "$MAX" merge --ff-only "$BRANCH"
    git -C "$MAX" log --oneline -1
    disk_pruefen
    build
    sitzung_pruefen   # once more right before the restart (the build takes minutes)
    restart
    echo "fertig. Rückweg: bash scripts/dalga5-deploy.sh --rollback  (Sicherung: $YEDEK)" ;;
  --rollback)
    # ROLLBACK — written here, NOT run by Claude.
    #   git -C ~/max reset --hard f4312da && (cd ~/max/apps/web && pnpm build) && restart
    # reset --hard only moves main back: the dalga5 commits stay on branch dalga5-oturum-kalitesi and on tag dalga5-faz4-yedek;
    # sauber_pruefen first, so no uncommitted file in ~/max is lost.
    # Faster alternative without a build: copy the SSD backup back: cp -R "<YEDEK>/next-<BUILD_ID>" ~/max/apps/web/.next (after renaming the current .next), then restart.
    sitzung_pruefen; sauber_pruefen
    backup_next   # the dalga5 build is kept on the SSD too; a failed rollback build restores it
    git -C "$MAX" rev-parse HEAD > "$YEDEK/HEAD-vor-rollback"
    git -C "$MAX" branch -f "dalga5-deploy-stand-$(date +%F_%H%M)" HEAD   # the deployed state stays reachable
    git -C "$MAX" reset --hard "$LIVE_COMMIT"
    disk_pruefen
    build
    restart
    echo "Rollback fertig: main = $(git -C "$MAX" rev-parse --short HEAD)" ;;
  *) stop "unbekannter Modus $MODE" ;;
esac
