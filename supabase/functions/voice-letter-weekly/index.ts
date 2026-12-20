// Supabase Edge Function: voice-letter-weekly
//
// Source: MAX-GELISTIRME.md §7.9 "Haftalık sesli mektup" — Pazar 10:00
// cron'la tetiklenir (bkz. migration 0020 cron.schedule).
//
// Kapsam notu (bkz. DESIGN-NOTES.md): max_life_events şu an dolmuyor (Life
// Engine Faz 3) — script içeriği bu yüzden GERÇEKTEN var olan verilere
// dayanıyor: açık bir döngü varsa ona değinir, varsa henüz mektupta
// kullanılmamış life event'leri de ekler (ileride Life Engine yazmaya
// başlayınca otomatik devreye girer), yoksa yalnız genel bir kontrol +
// soru ile kısa tutar. Hiçbir zaman uydurma bir "bu hafta olanlar" hikayesi
// YAZILMAZ.
//
// TTS notu: Google Cloud TTS'te İsviçre Almancası (de-CH) sesi YOK — sadece
// de-DE. Mektup bu yüzden her zaman Hochdeutsch okunur, seans içi
// Schweizerdeutsch tercihinden bağımsız. `variant` kolonu yine de
// profiles.target_variant'ı kaydeder (gelecekte gerçek bir de-CH TTS
// sağlayıcısı eklenirse ayrım orada zaten var).
//
// Depolama notu: plan R2'yi öngörüyordu ama R2 hiç gerçekten kurulmamış
// (env değişkenleri boş — bkz. DESIGN-NOTES.md). Yeni bir Cloudflare hesabı
// açtırmak yerine zaten kimlik bilgilerine sahip olduğumuz Supabase Storage
// kullanıldı (private "voice-letters" bucket'ı). audio_url bu bucket'taki
// object key'i tutuyor, apps/web/app/api/voice-letters/[id]/audio bunu
// signed URL'e çeviriyor.
//
// Tek kullanıcılı Faz 1 kapsamı: pg_cron statik bir SQL çağrısı olduğu için
// body ile userId gönderemiyor — MAX_USER_ID secret'ından okunuyor (Next.js
// tarafındaki process.env.MAX_USER_ID ile aynı sözleşme).
import { getServiceClient } from "../_shared/supabase-client.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { requireCronSecret } from "../_shared/cron-auth.ts";
import { callTextModel } from "../_shared/text-model.ts";
import { geminiTextKey } from "../_shared/gemini-usage.ts";

function pcmToWav(pcm: Uint8Array, sampleRate: number): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const dataSize = pcm.length;
  const writeString = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  const wav = new Uint8Array(44 + dataSize);
  wav.set(new Uint8Array(header), 0);
  wav.set(pcm, 44);
  return wav;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function generateScript(
  openLoopQuestion: string | null,
  lifeEvents: { headline_de: string; detail_de: string }[],
): Promise<string | null> {
  const apiKey = geminiTextKey();
  if (!apiKey) return null;
  const contextLines: string[] = [];
  if (lifeEvents.length > 0) {
    contextLines.push(`Erzähl kurz von: ${lifeEvents.map((e) => `${e.headline_de} (${e.detail_de})`).join("; ")}.`);
  }
  if (openLoopQuestion) {
    contextLines.push(`Erwähne diese offene Frage/dieses Thema aus dem letzten Gespräch: "${openLoopQuestion}".`);
  }
  const context =
    contextLines.length > 0
      ? contextLines.join(" ")
      : "Nichts Besonderes diese Woche — halt es kurz und persönlich, wie ein Freund, der sich einfach meldet.";

  // 2026-10-20: CLAUDE ÖNDE, Gemini yedek (text-model.ts; yedekte eskisi gibi tek deneme).
  const reply = await callTextModel(
    `Du bist Max, ein Kollege aus Zürich, der einem Deutschlerner (B1, Muttersprache Türkisch) einmal wöchentlich eine kurze gesprochene Sprachnachricht schickt — reine Höraufgabe, er muss NICHT antworten. ~2 Minuten gesprochen (ca. 280-320 Wörter). Ton: locker, persönlich, wie eine Voice-Message an einen Freund, keine Lektion.

${context}

Beende die Nachricht mit EINER offenen Frage an ihn — aber sag klar, dass er nicht antworten muss, das ist nur zum Nachdenken.

Schreib NUR den gesprochenen Text, keine Regieanweisungen, keine Überschriften — natürliches Hochdeutsch zum Vorlesen.`,
    { service: "voice-letter", maxTokens: 4000, geminiAttempts: 1 },
  );
  if (!reply.ok) return null;
  const text = reply.text.trim();
  return text || null;
}

async function synthesize(scriptDe: string): Promise<{ pcm: Uint8Array; sampleRate: number } | null> {
  const apiKey = Deno.env.get("GOOGLE_TTS_API_KEY");
  if (!apiKey) return null;
  const voiceName = Deno.env.get("GOOGLE_TTS_VOICE_NAME") ?? "de-DE-Wavenet-B";
  const sampleRate = 24000;
  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${apiKey}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      input: { text: scriptDe },
      voice: { languageCode: "de-DE", name: voiceName },
      audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: sampleRate },
    }),
  });
  if (!res.ok) {
    console.error("TTS failed:", res.status, await res.text());
    return null;
  }
  const data = await res.json();
  if (!data.audioContent) return null;
  return { pcm: base64ToBytes(data.audioContent), sampleRate };
}

async function uploadToStorage(
  supabase: ReturnType<typeof getServiceClient>,
  key: string,
  wav: Uint8Array,
): Promise<boolean> {
  const { error } = await supabase.storage.from("voice-letters").upload(key, wav, {
    contentType: "audio/wav",
    upsert: false,
  });
  if (error) {
    console.error("Supabase Storage upload failed:", error.message);
    return false;
  }
  return true;
}

Deno.serve(async (req: Request) => {
  const preflightResponse = handleCorsPreflight(req);
  if (preflightResponse) return preflightResponse;

  // NATIVE.md §10.1 (2026-08-04) — TTS ÜRETİYOR (para harcıyor), bkz.
  // _shared/cron-auth.ts.
  const unauthorized = requireCronSecret(req);
  if (unauthorized) return unauthorized;

  const userId = Deno.env.get("MAX_USER_ID");
  if (!userId) return jsonResponse({ ok: false, skipped: true, reason: "MAX_USER_ID not set" });
  if (!Deno.env.get("GOOGLE_TTS_API_KEY")) {
    return jsonResponse({ ok: false, skipped: true, reason: "GOOGLE_TTS_API_KEY not set — voice letters disabled" });
  }

  const supabase = getServiceClient();

  const [{ data: profile }, { data: dueLoops }, { data: lifeEvents }] = await Promise.all([
    supabase.from("profiles").select("target_variant").eq("id", userId).single(),
    supabase
      .from("open_loops")
      .select("question_de")
      .eq("user_id", userId)
      .eq("status", "open")
      .order("opened_session", { ascending: false })
      .limit(1),
    supabase
      .from("max_life_events")
      .select("id, headline_de, detail_de")
      .eq("user_id", userId)
      .is("used_in_letter", null)
      .order("occurred_on", { ascending: false })
      .limit(2),
  ]);

  const scriptDe = await generateScript(dueLoops?.[0]?.question_de ?? null, lifeEvents ?? []);
  if (!scriptDe) return jsonResponse({ ok: false, error: "script generation failed" }, { status: 502 });

  const audio = await synthesize(scriptDe);
  if (!audio) return jsonResponse({ ok: false, error: "tts synthesis failed" }, { status: 502 });

  const wav = pcmToWav(audio.pcm, audio.sampleRate);
  const durationSec = Math.round(audio.pcm.length / (audio.sampleRate * 2));
  const key = `${userId}/${Date.now()}.wav`; // bucket adı "voice-letters" zaten, path'e tekrar eklenmiyor

  const uploaded = await uploadToStorage(supabase, key, wav);
  if (!uploaded) return jsonResponse({ ok: false, error: "storage upload failed" }, { status: 502 });

  const { data: inserted, error } = await supabase
    .from("voice_letters")
    .insert({
      user_id: userId,
      script_de: scriptDe,
      audio_url: key,
      duration_sec: durationSec,
      variant: profile?.target_variant ?? "de-CH-standard",
    })
    .select("id")
    .single();
  if (error || !inserted) {
    return jsonResponse({ ok: false, error: error?.message ?? "insert failed" }, { status: 500 });
  }

  if (lifeEvents && lifeEvents.length > 0) {
    await supabase
      .from("max_life_events")
      .update({ used_in_letter: inserted.id })
      .in(
        "id",
        lifeEvents.map((e) => e.id),
      );
  }

  return jsonResponse({ ok: true, id: inserted.id, durationSec });
});
