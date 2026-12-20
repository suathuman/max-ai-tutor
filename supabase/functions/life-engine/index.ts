// Supabase Edge Function: life-engine
//
// Source: MAX.md §1 invariant I4 "Max her seansa anlatacak bir şeyle
// gelir" — max_life_events tablosu şemada vardı ama hiç doldurulmuyordu
// ("Life Engine cron'u Faz 3" notu). Bu, 7 maddelik geliştirme
// önerisinin 2. maddesi (Pazartesi 05:00 UTC cron, bkz. migration
// 0021_life_engine_cron.sql).
//
// Haftada 5-7 olay üretir: %60 sıradan / %30 orta / %10 kayda değer
// dağılım, %40'ı önceki bir arc'ın devamı, hooks_to kullanıcının
// pinlenmiş profil gerçeklerinden. Olay ASLA kullanıcının kendi
// hayatının kopyası değil — Max ayrı bir insan.
import { getServiceClient } from "../_shared/supabase-client.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { IDENTITY_DE, renderIdentity } from "../_shared/prompts.ts";
import { withErrorReporting } from "../_shared/monitoring.ts";
import { callTextModel } from "../_shared/text-model.ts";
import { geminiTextKey } from "../_shared/gemini-usage.ts";

interface GeneratedEvent {
  headline_de: string;
  detail_de: string;
  emotion: "annoyed" | "excited" | "tired" | "amused" | "worried";
  category: "work" | "social" | "hobby" | "mundane" | "opinion";
  occurs_in_days: number; // 0-6, bu haftanın içinde hangi gün
  continues_arc: boolean;
  hooks_to: string[];
}

async function generateEvents(
  bioDe: string,
  pinnedFacts: string[],
  recentEvents: { headlineDe: string; arcId: string | null; parentEvent: string | null }[],
  debug?: (d: unknown) => void,
): Promise<GeneratedEvent[] | null> {
  const apiKey = geminiTextKey();
  if (!apiKey) return null;

  const arcContext =
    recentEvents.length > 0
      ? `Sein letzter Wochen aus deinem Leben (falls du eine Geschichte weiterführen willst): ${recentEvents.map((e) => `"${e.headlineDe}"`).join("; ")}.`
      : "Noch keine früheren Ereignisse — du fängst frisch an.";

  const prompt = `Du bist Max. Das ist deine eigene, unveränderliche Biografie — HALT DICH GENAU DARAN (Job, Mitbewohner, Beziehungen dürfen NIE widersprochen werden):

${bioDe}

Erfinde 5-7 Ereignisse aus DEINEM Leben (dem oben beschriebenen) für die kommende Woche — Dinge, die DIR passieren, NICHT dem Nutzer (Suat). Diese Ereignisse wirst du in Gesprächen mit ihm erzählen, als Gesprächseinstieg.

Was du über Suat weisst (nutze das NUR um Ereignisse zu finden, die ihn interessieren könnten — erzähl NIE seine eigene Geschichte zurück): ${pinnedFacts.join(" ")}

${arcContext}

Regeln:
- Verteilung: ca. 60% ganz alltäglich (kaputte Waschmaschine, verpasster Zug, nerviger Kunde), 30% mittel (WG-Streit, Arbeitsstress, Wochenendplan), 10% bedeutsam (Beförderung, Beziehungskrise) — nicht jeden Tag Drama, das wäre unglaubwürdig. Die 60% "alltäglich" müssen WIRKLICH banal bleiben — kein Twist, keine Eskalation, kein "und dann wurde es noch schlimmer". Einfach eine kleine, vergessliche Unannehmlichkeit, sonst kippt die ganze Verteilung Richtung Drama.
- Ca. 40% der Ereignisse sollten eine Geschichte aus "${arcContext}" weiterführen (continues_arc: true) — z.B. eine Unsicherheit von letzter Woche entwickelt sich weiter. Der Rest sind neue, eigenständige Ereignisse.
- hooks_to: 0-2 Stichwörter aus Suats Interessen (aus dem, was du über ihn weisst), NUR wenn es wirklich naheliegt — nicht erzwingen.
- NIEMALS eine Kopie von Suats eigenem Leben. Max ist eine eigenständige Person mit seinem EIGENEN, oben beschriebenen Leben — Job, Wohnsituation, Mitbewohner und Beziehungen sind FEST, erfinde dafür keine abweichenden Details (kein anderer Arbeitgeber, keine anderen Mitbewohner, keine Person, die laut Biografie in einer anderen Stadt wohnt, plötzlich bei dir zuhause).
- NIEMALS ein bereits in der Biografie etabliertes Detail (z.B. einen laufenden Insider-Witz) als "neues" Ereignis präsentieren — nur wirklich neue Vorkommnisse.
- headline_de: ein Satz, wie eine Schlagzeile ("Mein Velo wurde geklaut").
- detail_de: 3-5 Sätze, was genau passiert ist — das erzählst du im Gespräch mit eigenen Worten.
- occurs_in_days: 0 = heute/morgen, bis 6 = Ende der Woche. Über die Woche verteilen.

Antworte NUR als JSON-Array, exakt in diesem Format:
[{"headline_de": "...", "detail_de": "...", "emotion": "annoyed|excited|tired|amused|worried", "category": "work|social|hobby|mundane|opinion", "occurs_in_days": 0-6, "continues_arc": true|false, "hooks_to": ["stichwort"]}]`;

  // 2026-10-20: CLAUDE ÖNDE, Gemini yedek (text-model.ts; yedekte eskisi gibi tek deneme).
  const reply = await callTextModel(prompt, { service: "life-engine", maxTokens: 8000, json: true, geminiAttempts: 1 });
  if (!reply.ok) {
    debug?.({ step: "fetch", status: reply.status });
    return null;
  }
  // Claude bazen ```json çiti koyuyor → çit varsa içi.
  const fence = reply.text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const text = (fence ? fence[1] : reply.text).trim();
  if (!text) {
    debug?.({ step: "no_text", provider: reply.provider });
    return null;
  }
  try {
    const parsed = JSON.parse(text) as GeneratedEvent[];
    return Array.isArray(parsed) ? parsed.slice(0, 7) : null;
  } catch (err) {
    console.error("life-engine JSON parse failed:", err, text);
    debug?.({ step: "parse", text: text.slice(0, 2000) });
    return null;
  }
}

Deno.serve(withErrorReporting(async (req: Request) => {
  const preflightResponse = handleCorsPreflight(req);
  if (preflightResponse) return preflightResponse;

  const userId = Deno.env.get("MAX_USER_ID");
  if (!userId) return jsonResponse({ ok: false, skipped: true, reason: "MAX_USER_ID not set" });

  const supabase = getServiceClient();

  // FUNDAMENT.md §8.2 (2026-08-03) — gerçek verle bulundu: bu fonksiyon
  // Max'ın gerçek biyografisini (iş yeri, ev arkadaşları) hiç bilmiyordu,
  // sadece genel bir "WG, Nadine/Timo, Chef" ipucuyla üretim yapıyordu.
  // Sonuç: gerçek üretilen olaylarda Max'ın işi bir "fintech startup"tan
  // bir "pazarlama ajansı, müşterilerle"ye dönüşmüştü, Bern'de yaşayan
  // Timo bir seansta WG'de balık çorbası pişirirken bulundu — ikisi de
  // kanonik biyografiyle çelişiyordu. Şimdi gerçek biyografi (persona_
  // templates'ten, IDENTITY_DE'ye düşerek) doğrudan prompt'a veriliyor.
  let bioDe = IDENTITY_DE;
  try {
    const { data: profileForPersona } = await supabase
      .from("profiles")
      .select("persona_id, persona_name")
      .eq("id", userId)
      .maybeSingle();
    const { data: personaRow } = await supabase
      .from("persona_templates")
      .select("bio_de, personality_de, opinions_de, speech_de")
      .eq("id", profileForPersona?.persona_id ?? "young_male")
      .eq("active", true)
      .maybeSingle();
    if (personaRow) {
      bioDe = renderIdentity(profileForPersona?.persona_name ?? "Max", {
        bioDe: personaRow.bio_de,
        personalityDe: personaRow.personality_de,
        opinionsDe: personaRow.opinions_de as string[],
        speechDe: personaRow.speech_de,
      });
    }
  } catch (err) {
    console.error("life-engine persona lookup failed (non-fatal, falling back to IDENTITY_DE):", err);
  }

  const [{ data: pinnedMemories }, { data: recentEvents }] = await Promise.all([
    supabase
      .from("memories")
      .select("content")
      .eq("user_id", userId)
      .eq("layer", "profile")
      .eq("user_pinned", true)
      .eq("user_hidden", false)
      .order("importance", { ascending: false })
      .limit(15),
    // Son 3 haftanın olayları — devam edebilecek arc'lar için bağlam.
    supabase
      .from("max_life_events")
      .select("id, headline_de, arc_id")
      .eq("user_id", userId)
      .gte("occurred_on", new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))
      .order("occurred_on", { ascending: false })
      .limit(10),
  ]);

  const pinnedFacts = (pinnedMemories ?? []).map((m) => m.content);
  const recentForContext = (recentEvents ?? []).map((e) => ({
    headlineDe: e.headline_de,
    arcId: e.arc_id as string | null,
    parentEvent: null,
  }));

  let debugInfo: unknown = null;
  const events = await generateEvents(bioDe, pinnedFacts, recentForContext, (d) => (debugInfo = d));
  if (!events || events.length === 0) {
    return jsonResponse({ ok: false, error: "generation failed or empty", debugInfo }, { status: 502 });
  }

  // continues_arc=true olan olaylar ya en son mevcut olayın arc_id'sini
  // devralır ya da (önceki hafta bir arc yoksa) bu haftanın kendi içinde
  // yeni bir arc_id ile birbirine bağlanır. parent_event, o arc'taki en
  // son mevcut olaya işaret eder (basit "en son neye bağlı" zinciri —
  // aynı haftanın kendi olayları arasında sıkı bir zincir kurmuyoruz,
  // yalnızca "hangi hikayenin parçası" gruplaması yeterli).
  const existingArcId = recentEvents?.find((e) => e.arc_id)?.arc_id ?? null;
  const existingParentId = recentEvents?.[0]?.id ?? null;

  const rows = events.map((ev) => {
    const occurredOn = new Date(Date.now() + Math.max(0, Math.min(6, ev.occurs_in_days ?? 0)) * 24 * 60 * 60 * 1000);
    const expiresAt = new Date(occurredOn.getTime() + 4 * 24 * 60 * 60 * 1000);

    let arcId: string | null = null;
    let parentEvent: string | null = null;
    if (ev.continues_arc) {
      // Gerçek bir önceki arc varsa ona bağlan (asıl "devam" bu). Yoksa
      // (soğuk başlangıç) her continues_arc olayı KENDİ yeni, BAĞIMSIZ
      // arc_id'sini alır — aksi halde bu haftanın birbiriyle alakasız
      // "yeni hikaye" olayları yanlışlıkla tek bir arc'a birleşirdi
      // (gerçek testte bulunan bug: WG kavgası + patron/reklam olayı
      // aynı arc_id'yi paylaşıyordu).
      arcId = existingArcId ?? crypto.randomUUID();
      parentEvent = existingArcId ? existingParentId : null;
    }

    return {
      user_id: userId,
      headline_de: ev.headline_de,
      detail_de: ev.detail_de,
      emotion: ev.emotion,
      category: ev.category,
      occurred_on: occurredOn.toISOString().slice(0, 10),
      usable_from: occurredOn.toISOString(),
      expires_at: expiresAt.toISOString(),
      parent_event: parentEvent,
      arc_id: arcId,
      hooks_to: ev.hooks_to ?? [],
    };
  });

  const { data: inserted, error } = await supabase.from("max_life_events").insert(rows).select("id");
  if (error) {
    return jsonResponse({ ok: false, error: error.message }, { status: 500 });
  }

  return jsonResponse({ ok: true, count: inserted?.length ?? 0 });
}, "life-engine"));
