«Kapalı = eski» kanıtı (2026-11-21): aynı DB'de (salt okuma) eski kod (2e248b3, geçici worktree ~/max-wt-webikiz-eski) ile yeni kod
REGELN_ALT dört ekranı çalıştırır; vergleiche.js farkı sayar (beklenen 0). Çalıştırma (bu klasörden):
  export TSX_TSCONFIG_PATH=$PWD/tsconfig.json NODE_OPTIONS="--require $PWD/css-stub.cjs"
  node --env-file=<apps/web/.env.local> <tsx>/dist/cli.mjs vergleich.ts <kök> eski|alt|neu <çıktı.json>
  node vergleiche.js   (eski.json alt.json neu.json aynı klasörde)
Eski ağaçta kalanBirim export edilmediği için lib/exam-plan.eski-export.ts = 2e248b3 exam-plan.ts + tek satır «export { kalanBirim }».
