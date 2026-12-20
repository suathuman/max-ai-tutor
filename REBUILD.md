# REBUILD — MAX'ı sıfırdan yeniden kurmak

Nightly export: `~/max-yedek/<YYYY-MM-DD>/`. It is written by `scripts/max-export.mjs` every night at 03:00 (launchd `ch.max.export`). The last 7 days are kept.
The export contains no API keys and no `.env` file. Keys are always created fresh during a rebuild.

## What's in the export
| File | Content |
|---|---|
| `db/<tablo>.json.gz` | All Supabase tables as JSON arrays (53 tables) |
| `storage-index.json` | Names and sizes of the storage objects (session audio, voice letters, highlights) |
| `repo.tar.gz` | The whole of `~/max`: prompts (`packages/prompts`), edge functions (`supabase/functions`), migrations (`supabase/migrations`), DB schema (`packages/db`), scripts, web app. Excludes node_modules, .next, .env*, .git |
| `MANIFEST.json` | Date, row count per table, errors |

The `db/` tables include:
- learning units and progress: `exam_units`, `exam_unit_progress`
- sessions and transcripts: `sessions` (`realtime_transcript`, `metrics`), `turns`
- prognosis: `exam_readiness_snapshot`
- weak points: `error_*`, `lexical_gaps`
- material: `exam_materials`, `exam_concepts`, `exam_questions`
- korrektur, Muster-Langantwort, Begriff cards, day types: `exam_knowledge`

Session audio is not in the default export (it is large; the transcripts are in `sessions`). `MAX_YEDEK_SES=1 node scripts/max-export.mjs` also downloads the audio files.

## 1. Code
```sh
mkdir -p ~/max && tar -xzf ~/max-yedek/<tarih>/repo.tar.gz -C ~/   # or: git clone
cd ~/max && pnpm install
```

## 2. Database (new Supabase project, or any Postgres)
1. Create the project and apply the schema: `npx supabase link --project-ref <yeni>` then `npx supabase db push` (supabase/migrations).
2. Load the data, in dependency order (subjects → syllabus → concepts → units → progress → sessions), via the REST API:
   ```sh
   node -e '
   const fs=require("fs"),zlib=require("zlib");const U=process.env.U,K=process.env.K;const d=process.argv[1];
   const order=["exam_subjects","exam_syllabus_topics","exam_concepts","exam_units","exam_materials","exam_questions","exam_visuals","exam_knowledge","profiles","persona_templates","sessions","exam_unit_progress"];
   const all=fs.readdirSync(d+"/db").map(f=>f.replace(".json.gz",""));
   (async()=>{for(const t of [...order,...all.filter(x=>!order.includes(x))]){const rows=JSON.parse(zlib.gunzipSync(fs.readFileSync(`${d}/db/${t}.json.gz`)));
     for(let i=0;i<rows.length;i+=500){const r=await fetch(`${U}/rest/v1/${t}`,{method:"POST",headers:{apikey:K,Authorization:"Bearer "+K,"content-type":"application/json",Prefer:"resolution=merge-duplicates"},body:JSON.stringify(rows.slice(i,i+500))});if(!r.ok)console.log(t,r.status,(await r.text()).slice(0,200));}
     console.log(t,rows.length);}})()' ~/max-yedek/<tarih>
   ```
   (`U` = new project URL, `K` = new service role key, both supplied via env.)
3. Write the new URL and keys into `apps/web/.env.local` and the Supabase secrets.
4. Alternatively, `exam_*` can be regenerated from scratch: `node scripts/exam-sync.mjs` rebuilds units, materials, korrektur, day types and the daily list from uzh-prep (~/UZH/uzh-prep). User progress (`exam_unit_progress`, `sessions`) can only come from the export.

## 3. Edge functions
```sh
for f in session-start session-end process-jobs transcribe-measure; do
  npx supabase functions deploy $f --project-ref <yeni> --agent no --use-api; done
npx supabase secrets set --project-ref <yeni> --env-file <(echo GEMINI_API_KEY=...; echo ANTHROPIC_API_KEY=...)   # anahtarları ELLE gir
```

## 4. Voice model: new Gemini account, or another provider
- **New Gemini key:** set `GEMINI_API_KEY` (and optionally `MAX_FREE_KEY` for the free tier) as Supabase secrets; nothing else changes. The model id comes from env or the default (`GEMINI_LIVE_MODEL_ID`; today gemini-3.1-flash-live-preview, which shuts down on 2026-11-17 → gemini-3.8-live).
- **Without Google (fallback):** the provider abstraction is in `packages/voice/src/provider.ts` (`openai-realtime` id defined). To switch:
  - session-start mints an ephemeral key for the OpenAI Realtime (mini) API instead of a Gemini token;
  - add an OpenAI Realtime path next to `apps/web/lib/voice/webrtc-client.ts`.
  The system prompt (`systemPrompt.cached + dynamic`), the Lernplan Punkt texts and the tools (`punkt_abschliessen`, `frage_bewerten`, `material_abrufen`, `zeit_starten`, `sitzung_abschliessen`) are provider-independent; only the setup/message format changes.
- **Text jobs** (scoring, report, translation) already run Claude-first with Gemini as fallback (`supabase/functions/_shared/claude-text.ts`, `apps/web/lib/claude-text.ts`). They keep working without Google if `MODEL_SAGLAYICI` is unset.

## 5. Check
- `node scripts/max-export.mjs` → `MANIFEST.json` row counts should match the old export.
- session-start dry run (`dryRun: true`) → system prompt + Lernplan arrive.
- No-loss guard: `deno run --allow-net --allow-env --allow-read <guard.ts>` (see the 2026-10-17 note) → «FARK = 0».
