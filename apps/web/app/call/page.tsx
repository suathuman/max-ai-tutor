"use client";
// Source: MAX.md §16.3 "/call — aktif seans" + §16.4 state machine.
// Gösterilenler: ses dalgası (placeholder), geçen süre, kapat butonu,
// varsayılan KAPALI altyazı toggle'ı. Gösterilmeyenler (kesin, §16.3):
// hata işareti, skor, kelime sayacı, "iyi gidiyorsun" tipi geri bildirim.
import { frageTeile } from "@/lib/frage-box";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createProvider } from "@max/voice";
import type { NormalizedEvent, RealtimeProvider } from "@max/voice/provider";
import { callStateReducer } from "@max/core/voice";
import { CONNECTION_BUDGET_MS, relaySession } from "../../lib/voice/session-relay";
import { NACHFRAGE_HINWEIS, STUMM_GRENZE_WARTE_MS, STUMM_HINWEIS } from "../../lib/voice/stumm-karar";
import { carryoverKompakt, letzterMaxTurnWoertlich, woertlichNotiz, beantworteteFragenSeitPunkt, FRAGE_WORT_STOP, frageWorteAlt, frageWorteStreng, fruehFrageSofortNotiz, gleicheFrage, gleicheFrageImGespraech, letzteMaxFragen, RelayZeitgeber, schonGestelltSatz, wiederholungNotiz, wiederholungStufe } from "../../lib/voice/relay-devir";
import { connectRealtime, type RealtimeConnection } from "../../lib/voice/webrtc-client";
import { getLiveUsage, resetLiveUsage } from "../../lib/voice/live-usage";
import { getLatencyLog, logLatency, resetLatencyLog } from "../../lib/voice/latency-log";
import { startTier0Chain, type Tier0ChainHandle } from "../../lib/voice/tier0-chain";
import { getUserAudioStream, startSessionRecording } from "../../lib/voice/recorder";
import { useWakeLock } from "../../lib/hooks/useWakeLock";
import type { SessionStartResponse } from "@max/core/api";
import { getStoredLanguageMode, LANGUAGE_BADGE, SPEECH_LANGUAGE_CODE } from "../../lib/language-mode";
import { getCaptionsDefault, getShowRestControl, getShowTalkRatio } from "../../lib/settings";
import { Trace, readRMS } from "../../components/Trace/Trace";
import { Shell } from "../../components/Shell/Shell";
import { Button } from "../../components/Button/Button";
import { type AntwortBefund, BEFUNDE_MAX, befundMarke, befundNotiz, blockBesprechung, checkLohnt, hatBefund } from "../../lib/antwort-check";
import { abschlussErlaubt, suatWillBeenden } from "../../lib/abschluss";
import { anTranskript, aufgeschobeneKarteVorEnde, blockRelayNotiz, blockVorabNotiz, sitzungLaeuftSatz, WERKZEUG_LAUT, lobNachSchwach, vorabNotiz, VORAB_RUHE_MS, wiederholungGemeldet, KORREKTUR_ABER, regieZeileBereinigen, lernplanSetzen, maxText, minutenTick, neuerLernState, NICHT_VERSTANDEN, NV_STRIKT, punktAbschliessen as ablaufPunktAbschliessen, pauseSetzen, punktZeigen, ABBILDUNG_FEHLT_NOTIZ, zeichenHinweis, zeichnenFertig, ZEICHNEN_MAX_MS, type Effekte, BLOCK_RELAY_HALTE, blockRelayNoetig, SATZBAU_KACIS_MIN, SATZBAU_SOLL, simAbschlussPruefen, userText, userTurnEnde, type AbschlussDeps, type LernPunkt as AblaufPunkt, type PunktArgs } from "../../lib/lern-ablauf";

/* zeit_starten aracı olan kipler. werkbegleitung/werkrueckblick (2026-10-19): 5. adımda 1 dk Redeplan + 2/5 dk konuşma. */
const ZEIT_KINDS = new Set<string>(["werkkurz", "werkprova", "werkbegleitung", "werkrueckblick"]);
const REDE_MIN: Record<string, number> = { werkkurz: 4, werkbegleitung: 2, werkrueckblick: 5 };
/* PRÜFUNGSUHR (2026-11-15, Suat: «gerçek süre + ekranda saat»). session-start «pruefungsZeit» gönderdiğinde (pruefung, vertiefung,
   gesamt, werk, werkprova) ekran 20 dk hazırlığı (dil sözlüsü / Vertiefung) ve 20 dk sınavı tutar; modele Regie notuyla geçen/kalan
   süreyi bildirir. Lernen'de alan gelmez → bu kod hiç çalışmaz. */
const mmss = (sec: number) => `${String(Math.floor(Math.max(0, sec) / 60)).padStart(2, "0")}:${String(Math.max(0, sec) % 60).padStart(2, "0")}`;
type PruefMaterial = NonNullable<SessionStartResponse["pruefungsMaterial"]>;
/* 2026-10-20 — EN/FR oturumu Almanca Regie notlarından sonra Almancaya kayıyordu (316329d4 FR, 3adc00fa EN: ilk Lob-Hinweis'ten
   sonra sonuna kadar Almanca). Her nota ve punkt_abschliessen cevabına sınav dilinde hatırlatma. FR: Suat «karışık» seçti. */
const REGIE_SPRACHE: Record<string, string> = {
  englisch: "[LANGUAGE: this note is in German only as an instruction for you. Keep speaking ENGLISH with him — every sentence, also praise, corrections and questions.]",
  franzoesisch: "[LANGUE : cette note est en allemand seulement pour toi. Continue en FRANÇAIS : exemples, questions, corrections et ses réponses en français ; une explication de grammaire peut être donnée en 1–2 phrases simples en allemand, puis retour immédiat au français.]",
};
const MIN_WORT: Record<number, string> = { 2: "zwei", 4: "vier", 5: "fünf", 20: "zwanzig" };
import { captureEvent } from "@max/core/api";
import { neuerRegieState, regieFrageBewertet, regieMaxTurn, regieOptsFuerFach, UHR_MELDUNGEN, uhrNotiz, type RegieState } from "../../lib/pruef-regie"; // dalga2: Prüfung clock notes + Regie (shared with tools/max-sim)
import { NICHT_ABGESPIELT_NOTIZ, nichtAbgespieltMarkieren } from "../../lib/voice/hold-karar";
import { textBewertungen } from "../../lib/werkzeug-text"; // dalga2.1: verdicts the model wrote as text instead of calling frage_bewerten
import { captureException } from "../../lib/monitoring/sentry";
import { ohneRegieText } from "../../lib/regie-text";
import { CaptionComposer, markTerms, termStems, type CaptionTerm, type CaptionView } from "./caption-composer";

// goAway sonrası devir: Gemini bağlantıyı birazdan kapatıyor, cümle
// sınırını en fazla bu kadar bekleriz (normalde 75s'ye kadar beklenir).
const URGENT_BOUNDARY_WAIT_MS = 8_000;
const TRACE_SAMPLE_INTERVAL_MS = 300;
const TRACE_SAMPLE_TARGET_LEN = 80; // ana ekrandaki ghost/stack İz ile aynı yoğunluk
// Fransızca altyazı (2026-09-16, kullanıcı: "geçip gitmesin, altta birikssin,
// altında Türkçesi yazsın"): konuşmacı değişene kadar parçalar aynı satıra
// eklenir; parça akışı bu kadar durunca satır Türkçeye çevrilir.
const TRANSLATE_DEBOUNCE_MS = 1_200;

interface CaptionLine {
  id: number;
  speaker: "user" | "max";
  text: string;
  tr?: string;
}

// Ana ekrandaki ghost/stack İz için gerçek genlik örnekleri — sahte veri değil
// (§8.8), her seansta gerçekten kaydedilen RMS değerlerinin özeti. Hedeften
// kısaysa olduğu gibi bırakılır (daha seyrek gerçek veri, dolgu değil).
function downsample(samples: number[], targetLen: number): number[] {
  if (samples.length <= targetLen) return samples;
  const out: number[] = [];
  const bucket = samples.length / targetLen;
  for (let i = 0; i < targetLen; i++) {
    const start = Math.floor(i * bucket);
    const end = Math.max(start + 1, Math.floor((i + 1) * bucket));
    const slice = samples.slice(start, end);
    out.push(slice.reduce((a, b) => a + b, 0) / slice.length);
  }
  return out;
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const USER_ID = process.env.NEXT_PUBLIC_MAX_USER_ID ?? "";
const SESSION_START_URL = `${SUPABASE_URL}/functions/v1/session-start`;
const SESSION_END_URL = `${SUPABASE_URL}/functions/v1/session-end`;
// Supabase Edge Functions varsayılan olarak JWT doğrulaması istiyor (gateway
// seviyesinde, fonksiyon koduna hiç girmeden 401 dönüyor) — anon key bunun
// için yeterli, kullanıcı bazlı auth Faz 1 kapsamında yok.
const SUPABASE_FN_HEADERS = {
  "content-type": "application/json",
  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
};

/* DÖKÜM SATIRI (2026-10-14): anTranskript → lib/lern-ablauf.ts. */

/* BAĞLAM SIKIŞTIRMA KAPALI (2026-10-17 21:30, Suat: «3. dakikada 3 kere baştan başladı»). Oturum 4e82b20c: kayan pencere
   sys+12k'da tetiklendi ve EN ESKİ geçmişi attı — Lernen'de Punkt talimatı (Punkt 1 ≈3,4k token) sistem talimatında değil
   GEÇMİŞTE (sendContext); atılınca MAX yalnız sistem talimatıyla kaldı ve «Hallo Suat!» ile baştan açtı (~1 dk arayla 3 kez).
   Yeniden açmadan önce: güncel Punkt metni her sıkıştırmadan sonra yeniden gönderilmeli (ya da sistem talimatına girmeli). */
const KOMPRESYON_ACIK = false;

/* ÜCRETSİZ ANAHTAR KOTASI (2026-10-17). Ücretsiz katman bağlantı ortasında 1011/429 ile kapanınca oturum ücretli anahtarla
   DEVREDER (aynı relay yolu: carryover + plan durumu ekranda — sıfırlama yok). Ölçüldü: ücretsiz Live sınırı DAKİKALIK
   (~50–72k token/dk) — engel bu yüzden 10 dk (gece yarısına kadar değil); sonraki oturum yine önce ücretsizi dener. Günlük
   kota dolmuşsa ücretsiz anahtar kurulumda reddedilir → istemci AYNI oturum satırıyla ücretliye kendiliğinden bağlanır. */
const tierLog = (sessionId: string | null, von: string, nach: string, grund: string, startedAt: number) => {
  // 2026-10-20 (uzh-cb: «günde kaç ücretsiz dakika?»): her katman geçişi quota_events'e (provider «tier-switch»; preflight saymaz).
  try { void fetch("/api/voice/quota-event", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: "tier-switch", detail: `session=${sessionId ?? "?"} ${von}→${nach} at_sec=${startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0} ${grund}`.slice(0, 480) }) }); } catch { /* ölçüm, asla engellemez */ }
};
type KeyTier = "free" | "free2" | "free3" | "free4" | "paid";
const SIRA_TIER: KeyTier[] = ["free", "free2", "free3", "free4", "paid"]; // 2026-12-02 Suat: dört ücretsiz, en son ücretli
const blockKey = (t: KeyTier) => `max.${t}KeyBlockedUntil`;
function tierBlocked(t: KeyTier): boolean { try { return Number(localStorage.getItem(blockKey(t)) ?? 0) > Date.now(); } catch { return false; } }
/* 2026-11-23: kredi hatası («prepayment … depleted», billing) dakikalık kota değil, kendiliğinden geçmez → 12 sa engel; böylece her
   oturum boşuna ücretsiz-1'e bağlanıp 1011 alıp sonra ücretsiz-2'ye geçmez (bağlantı gecikmesi). Dakikalık kota → 10 dk (eski). */
const KREDI_RE = /prepayment|credits? (are )?depleted|billing/i;
function blockTier(t: KeyTier, grund = "") { if (t === "paid") return; try { localStorage.setItem(blockKey(t), String(Date.now() + (KREDI_RE.test(grund) ? 12 * 60 : 10) * 60_000)); } catch { /* yok */ } }
/** sıradaki yuva (ücretsiz-1 → ücretsiz-2 → ücretli); engelliyse atlanır */
function naechsterTier(nach?: KeyTier): KeyTier { const i = nach ? SIRA_TIER.indexOf(nach) + 1 : 0; return SIRA_TIER.slice(i).find((t) => t === "paid" || !tierBlocked(t)) ?? "paid"; }

/** DALGA 5: whole-turn verbatim-replay check of MAX → screen marker (measure only; false = off). */
const WOERTLICH_PRUEFEN = true;
/** DALGA 5, UNPROVEN, off: the Regie note on a verbatim replay. Every replay in 900321ea followed an injection on an idle model —
 *  a note is an injection too and quotes the replayed words back. Turn on only after a live A/B. Corpus (20 older Lernen
 *  sessions): 71 turns ≥ 20 words verbatim, mostly real replays (statements 30–66 words), some re-asked exam questions. */
const WOERTLICH_NOTIZ = false;
/** DALGA 5: the ?komp=2 dialog resend uses the same compact form as the relay carryover. */
const KOMP_DIALOG_KOMPAKT = true;

export default function CallPage() {
  const router = useRouter();
  const [state, dispatch] = useReducer(callStateReducer, "idle");
  // handleEvent useCallback([]) ile kuruluyor — içeride `state` bayat kalır.
  // Soket kapanışında "canlı mıydık" kararı için ref üzerinden okunuyor.
  const stateRef = useRef(state);
  stateRef.current = state;
  const [elapsedSec, setElapsedSec] = useState(0);
  const [captionsEnabled, setCaptionsEnabled] = useState(false); // varsayılan KAPALI (§16.3)
  // Yalnız Fransızca seansta: biriken altyazı + Türkçe çevirisi.
  const isFrench = getStoredLanguageMode() === "fr";
  // Altyazı (2026-10-09): cümle birleştirici + sese göre zamanlama + Begriff vurgusu (caption-composer.ts)
  const composerRef = useRef(new CaptionComposer());
  const stemsRef = useRef<{ stem: string; term: CaptionTerm }[]>([]);
  const [capView, setCapView] = useState<CaptionView>({ prev: null, current: null });
  const [userLine, setUserLine] = useState<{ text: string; at: number } | null>(null);
  const [seenTerms, setSeenTerms] = useState<CaptionTerm[]>([]);
  // Şema paneli (2026-10-09): MAX zeige_abbildung çağırınca kâğıttaki SVG gösterilir. <img> ile — betik çalışmaz.
  const visualsRef = useRef<{ id: string; titel: string }[]>([]);
  const [visual, setVisual] = useState<{ id: string; titel: string; src: string } | null>(null);
  // EKRAN YÖNETİMLİ LERNEN (2026-10-09): birimler tek tek; «sitzt» burada doğrulanır; şema otomatik açılır.
  type LernPunkt = AblaufPunkt; // = SessionStartResponse["lernplan"][number] (visualTitel optional)
  const L = useRef(neuerLernState()).current; // Lernen flow state (counters, plan, results) — lib/lern-ablauf.ts
  const maxTurnTextRef = useRef("");
  /* TEKRAR SAYACI (2026-10-21, uzh-cb 005a169a: «Bildung als Investition» ~7×, aynı soru 4–5× — ≤2 kuralı tutmadı). Punkt içinde
     MAX'ın soru ve emir cümleleri («?» ya da erklär/fass … zusammen/nenn/beschreib/stell dir vor; ≥6 kelime, ≥3 içerik kelimesi —
     «Und warum?» sayılmaz) OTURUM boyunca (tekrarlar Punkt'lar arasına yayılıyordu); örtüşme ≥0,6 → aynı; 3. kez → Regie notu.
     005a169a geriye dönük: Bildung-Investition, Kernpunkte, Coiffeuse, Bevölkerungszahl hepsi 3.'de durur. */
  const frageBewertenAktivRef = useRef(false); // dalga2.1: frage_bewerten is offered in this session (Prüfung without Lernplan)
  const maxVolltextRef = useRef(""); // MAX'ın tüm turu (maxTurnTextRef 400 karaktere kesiliyor) — Soru kutusu için
  /* dalga3: MAX's current turn exactly as it arrived (raw fragments, no inserted spaces), reset ONLY when Suat's line starts — the same
     boundary regieZeileBereinigen uses in the transcript. Not maxTurnTextRef (cut to 400 chars, blanked mid-turn) nor maxVolltextRef
     (blanked when a Punkt is shown). Spoken Regie text is detected on this. */
  const maxTurnRohRef = useRef("");
  const [frageBox, setFrageBox] = useState<string[] | null>(null);
  // A4b (2026-11-20, Suat KARAR 2): neutral «Richtig ist» card — the unit's ERWARTET after a Punkt that did not sit. No red, no score.
  const [karte, setKarte] = useState<string | null>(null);
  /** DALGA 7: correction of his last answers (lib/antwort-check.ts). In a Prüfungsblock collected (L.blockBefunde) and shown after it. */
  const [befund, setBefund] = useState<{ sache: string[]; deutsch: string[]; block: boolean } | null>(null);
  const befundBlockRef = useRef<string | null>(null);
  const punktFragenRef = useRef<{ w: Set<string>; n: number; gemeldet: boolean; frueher?: boolean }[]>([]);
  /* 2026-10-23 — ÖNCEKİ OTURUMLARIN SORULARI (Suat: «kaç kere aynı şeyi yaptım, hep aynı şeyleri sormasın»). session-start
     fruehereFragen'i (aynı alt konunun son 5 Lernen'i) n=1, frueher=true olarak yükler: MAX böyle bir soruyu bu oturumda İLK kez
     sorduğunda bile not gider. Oturum içinde 3. tekrardan itibaren HER tekrarda not (önceden yalnız bir kez — soru yine geliyordu). */
  /* 2026-11-24: in-session repeats keep the old rule (frageWorte + gleicheFrageImGespraech); EARLIER-session questions use the strict
     rule (frageWorteStreng + gleicheFrage) — 79c5e4d8 «frühere Sitzung» alarms fired on «würde, passieren». lib/voice/relay-devir.ts */
  const frageWorte = (satz: string) => frageWorteAlt(satz, FRAGE_WORT_STOP);
  const frageWorteFrueher = (satz: string) => frageWorteStreng(satz, FRAGE_WORT_STOP);
  // ÖĞRETİM DERİNLİĞİ (2026-10-09, e2e: birimler TEK soru-cevapla kapanıyordu — «kurz erklärt, eine Frage, sitzt»).
  // Suat'ın bu birimdeki cevap SAYISI ekranda tutulur: «sitzt» için ≥3 (geri anlatma + yardımsız Prüffrage + etkileşim),
  // «unsicher» için ≥4 (iki tam tur); WIEDERHOLUNG birimi önce sorar → 1 / 2.
  // DÜZELTMEDEN SONRA YENİ SORU (e2e5 2026-10-09: hata → MAX düzeltir → Suat düzeltilmişi TEKRARLAR → «sitzt»).
  // MAX'ın turu düzeltmeyle başlıyorsa o anki cevap sayısı tutulur; «sitzt» için ondan sonra ≥2 cevap gerekir
  // (tekrar + YENİ Prüffrageye kendi doğru cevabı). Sezgisel — yanılırsa bedeli bir soru fazlası.
  // İnceleme 2026-10-10: «Aber du hast … vertauscht» büyük harfle kaçıyordu; «Falsch», «Moment», «Eigentlich» yoktu;
  // «halt» «Halten wir fest»i yakalıyordu. Ölçü: tools/max-davranis e2e dökümleri (3–6) — gerçek düzeltmelerin hepsi.
  /* ÖVGÜ KAPISI + BAŞKA KONUDAN SORU KAPISI (2026-10-11, Suat: «max olan eksik kısmı düzelt»). e2e: Lernen turlarının
     %30–47'si «Ganz genau / Absolut richtig / Perfekt» ile açılıyordu (yarım cevaplarda bile) — LOB_REGEL talimatta tek
     başına tutmadı. «Was ist eigentlich ein Ion?» iki testte de material_abrufen'siz, hafızadan cevaplandı. Ekran ikisini de
     yakalayıp Regie notu gönderir (sendContext, respond=false → ek ücretli tur YOK, not bir sonraki tura girer). */
  const lobTurRef = useRef(-1);
  const lobSayacRef = useRef({ turlar: 0, lob: 0 });
  const lobNotAtRef = useRef(0);
  const vorabTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null); // DALGA 5 phase 3
  const frageRef = useRef<{ begriffe: string[]; at: number; zweiterHinweis: boolean } | null>(null);
  const materialAtRef = useRef(0);
  // LANGANTWORT (2026-10-10). Suat: «kısa cevap ver bitti mantığı değil; sözlüde bir sorudan 4–5 dk kazanmalıyız.»
  // Prüfungsantwort (art «kern») birimi ancak Suat bu birimde ≈4 dk konuşunca «sitzt» olur. Ölçü: söylediği kelime
  // (2026-10-11: ~130 kelime/dk → 550 kelime KESİNTİSİZ ≈ 4–4,5 dk). Kapı kaçışı (3 ret) olsa da kısa kalan «unsicher» kaydolur.
  /* LANGANTWORT «AM STÜCK» (2026-10-11, uzh-cb denetimi): önceden birimdeki BÜTÜN öğrenci kelimeleri toplanıyordu —
     birkaç kısa cevap da 350'ye ulaşıyordu. Artık en uzun KESİNTİSİZ konuşma ölçülür: MAX'ın arada «Mhm», «Weiter.»
     gibi ≤4 kelimelik dinleme sesleri kesinti sayılmaz, içerikli bir MAX turu sayacı sıfırlar. punktWoerterRef = en uzunu. */
  // «ANLAMADIM» KAPISI (2026-10-11). Suat: «anlamadığımı söyledim, yine de Hydrolyse ile devam etti … öğretene kadar
  // anlatmalı.» Döküm 299d5122: «keine Idee» / «ich habe eigentlich nichts» → Punkt 7 «unsicher» kapandı. Suat'ın turunda
  // anlamadığını söyleyen bir ifade olursa: MAX'a hemen yeniden-anlat notu gider ve punkt_abschliessen (sitzt da unsicher
  // da) o andan sonra ≥3 cevap gelmeden kabul edilmez; «unsicher» için en az iki ayrı yeniden anlatım (iki sinyal arası).
  // 2026-10-14 (uzh-cb incelemesi): «Ich weiß eigentlich nichts», «Ich weiß nur so viel» kaçıyordu — weiß + 1-2 dolgu + nichts/nicht, «nur so viel/wenig».
  // NICHT_VERSTANDEN, KORREKTUR, KORREKTUR_ABER, WEITER_WUNSCH, LANG_MIN_WOERTER_DE → lib/lern-ablauf.ts (2026-11-20)
  /* «WEITER» İSTEĞİ (2026-10-30, Suat: «Max weiter dedim, Max yoklamaya devam etti»). Kısa, tek başına «weiter / geç / devam / nächster Punkt»
     = Suat bu Punkt'u bitirmek istiyor. Ekran: Punkt'un kapıları (≥3 cevap, Stufe III, eigenes Beispiel, Prüfer…) bu istek için devre dışı,
     birim «unsicher» yazılır (dürüst: oturmadı), Nochmal kuyruğuna GİRMEZ (Suat bilerek geçti). */
  const LOB_ANFANG = /^\W*(ganz genau|genau|absolut( richtig)?|richtig|perfekt|hervorragend|super|sehr gut|ausgezeichnet|exakt|toll|prima|klasse|korrekt|stimmt( genau)?|wunderbar|bravo)\b/i;
  /* 2026-10-14 (uzh-cb incelemesi: «Frage ausserhalb» 6×, hepsi yanlış alarm — ASR tereddütlü CEVABI «?» ile bitiriyordu).
     Artık yalnız gerçek soru kelimesi ya da «?» + soru başı (W-sözcüğü / fiil-başta: Ist, Sind, Kann, Gibt es …). */
  const FRAGE_RE = /\b(was ist|was sind|was bedeutet|was heisst|was heißt|was versteht man|wie funktioniert|wieso|weshalb|warum|wozu|wofür|ne demek|nedir)\b|(^|[.!?]\s+)(was|wie|wer|wo|welche[rsmn]?|ist|sind|kann|können|gibt es|heisst|heißt|bedeutet|muss|darf|hat|haben)\b[^.!?]*\?/i;
  const FRAGE_STOP = new Set(["ich", "das", "die", "der", "den", "dem", "des", "ein", "eine", "einen", "und", "aber", "oder", "also", "wenn", "dann", "warum", "wieso", "weshalb", "was", "wie", "wer", "wo", "ist", "sind", "eigentlich", "genau", "okay", "ja", "nein", "max", "herr", "frau", "sie", "du", "beispiel", "frage", "punkt", "danke", "bitte", "moment", "entschuldigung"]);
  const [punkt, setPunkt] = useState<{ nr: number; von: number; titel: string } | null>(null);
  const blockBefundZeigen = () => { const b = blockBesprechung(L.blockBefunde ?? []); if (b.sache.length || b.deutsch.length) setBefund({ ...b, block: true }); };
  const zeigePunkt = (p: LernPunkt | undefined) => {
    // DALGA 7: the Prüfungsblock is over → its collected findings appear now (nothing during the block)
    if (befundBlockRef.current) blockBefundZeigen();
    befundBlockRef.current = p?.art === "pruefungsblock" ? p.unitId : null;
    if (befundBlockRef.current) setBefund(null);
    if (!p) { setPunkt(null); setFrageBox(null); return; }
    setPunkt({ nr: p.nr, von: p.von, titel: p.titel });
    setFrageBox(null); maxVolltextRef.current = "";
    // Per-Punkt counters restart + screen marker (lib/lern-ablauf.ts punktZeigen).
    transcriptRef.current += punktZeigen(L, p, Date.now());
    // Kademe 2 contract (A3 web): the Punkt's visualId opens on screen by itself (not left to the model); title from the Punkt
    if (p.visualId) showVisualRef.current?.(p.visualId, p.visualTitel ?? undefined); else { visualSeqRef.current++; gezeigtRef.current = null; setVisual(null); }
    zeichnungZeigenRef.current();
  };
  /* B3 web (2026-11-20): drawing step «Zeichne auf Papier — dann beschreibe». The watchdog stays quiet while he draws; the step ends
     with his «fertig», the button or after ZEICHNEN_MAX_MS (lib/lern-ablauf.ts zeichnenFertig). */
  const [zeichnung, setZeichnung] = useState<string | null>(null);
  const zeichenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const effekteAnwenden = (e: Effekte) => {
    for (const m of e.marken) transcriptRef.current += m;
    for (const n of e.notizen) connectionRef.current?.sendContext?.(n.text, n.respond);
    zeichnungZeigenRef.current();
  };
  const zeichnungTextRef = useRef<string | null>(null);
  const zeichnungZeigen = () => {
    const z = L.zeichnung;
    const soll = z && !z.fertig ? z.text : null;
    if (soll === zeichnungTextRef.current) return;
    zeichnungTextRef.current = soll;
    if (zeichenTimerRef.current) { clearTimeout(zeichenTimerRef.current); zeichenTimerRef.current = null; }
    if (z && soll) {
      const rest = Math.max(0, z.ab + ZEICHNEN_MAX_MS - Date.now());
      connectionRef.current?.holdIdle?.(rest);
      zeichenTimerRef.current = setTimeout(() => effekteAnwenden(zeichnenFertig(L, Date.now(), "zeit")), rest);
    } else connectionRef.current?.holdIdle?.(0);
    setZeichnung(soll);
  };
  const zeichnungZeigenRef = useRef(zeichnungZeigen); zeichnungZeigenRef.current = zeichnungZeigen;
  const showVisualRef = useRef<((id: string, titel?: string) => void) | null>(null);
  /* PRÜFUNG SORU SONUCU (2026-10-11, e2e-pruefung 3b): Besprechung'daki «Frage X: sitzt» satırları model tarafından
     unutuluyordu (eski talimatla da) — MAX artık her sorudan sonra frage_bewerten'i SESSİZCE çağırır, ekran işareti
     dökümüne girer; exam-assess bunu okur (yalnız aşağı çekebilir, notu yükseltemez). */
  const frageBewerten = useCallback((a: { nr?: number; status?: string; grund?: string; interventionen?: number; eigenes_beispiel?: boolean; urteil_mit_schluss?: boolean }, ausText = false): Record<string, unknown> => {
    const nr = Math.round(Number(a.nr));
    if (!(nr >= 1)) return { ok: false, hinweis: "Nummer fehlt — nr aus PRÜFUNGSFRAGEN HEUTE («### Punkt n/N»)." };
    // 2026-10-24 (denetim §3/§2): yardım = müdahale → o soru en çok «unsicher»; 6 koşulları (kendi örneği, sonuçlu yargı) işarette.
    const iv = Math.max(0, Math.round(Number(a.interventionen) || 0));
    const st = a.status === "sitzt" && iv === 0 ? "sitzt" : "unsicher";
    transcriptRef.current += `\n[Bildschirm: Frage ${nr} abgeschlossen — ${st}${a.grund ? ` · ${String(a.grund)}` : ""}${iv ? ` · Interventionen ${iv}` : ""}${a.eigenes_beispiel ? " · eigenes Beispiel" : ""}${a.urteil_mit_schluss ? " · Urteil mit Schluss" : ""}]`;
    // Simulationsschritt-Material: nach Schritt nr zeigt der Bildschirm das Material von Schritt nr+1 (falls es eines hat)
    const schritte = pMaterialRef.current?.schritte ?? [];
    if (schritte.length) setSchrittMat(schritte.find((x) => x.nr === nr + 1) ?? null);
    // dalga2 Prüfungs-Regie: a verdict before the Hauptfrage was followed up four deep is held once (the tool answer is the one synchronous lever)
    // a verdict recovered from text (dalga2.1) has no tool response to carry a hold → data only
    const rb = !ausText && regieRef.current && uhrRef.current.phase === "pruefung" ? regieFrageBewertet(regieRef.current, (Date.now() - uhrRef.current.startAt) / 60_000) : null;
    if (rb) return { ok: true, hinweis: rb.hinweis };
    return { ok: true, hinweis: "Festgehalten. Nicht erwähnen. Die Prüfung läuft weiter (20 Minuten): nächste Hauptfrage, und dort wieder in die Tiefe nachhaken." };
  }, []);
  /* SESSİZ FAZ SAATİ (2026-10-14, werkkurz/werkprova — uzh-prep «Almanca sözlü 4 dk»). Live model zaman ölçemiyor, sessizlik
     gözcüsü de 10–30 sn'de dürtüyordu: MAX zeit_starten'i çağırır, ekran süreyi tutar, gözcüyü susturur, süre bitince
     Regie-Notiz gönderir. Redephase sonunda MAX'ı konuşturmaz (cümlesinin ortasında kesmesin) — bir sonraki duraklamada devralır. */
  const examKindRef = useRef<string | null>(null);
  const liveModelRef = useRef<string | null>(null);
  const keyTierRef = useRef<KeyTier>("paid");
  /* SIKIŞTIRMA v2 (2026-10-17, YALNIZ ?komp=2 ile — test). Bugünkü sıfırlamanın (4e82b20c) çaresi: kayan pencere en eski
     geçmişi atar ve Lernen'de Punkt talimatı geçmişte durur. Sıkıştırma TUR ÖNCESİ olduğundan düşüşü görünce göndermek geç
     kalır → bağlam tetiğe 3k kala güncel Punkt metni + STAND + bu Punktaki diyalog (Spracherkennung, Suat'ın hataları
     AYNEN) metin olarak YENİDEN gönderilir; en yeni içerik olduğu için kesimden sağ çıkar. Düşüş görülürse (beklenmedik
     kesim) bir kez daha. Eski ses geçmişi düşer, yerine metin kalır ($3/M yerine $0,75/M). */
  const kompV2Ref = useRef(false);
  const sysTokRef = useRef(0);
  const ptLastRef = useRef(0);
  const ptResentRef = useRef(false);
  const kompResendRef = useRef<(grund: string) => void>(() => {});
  /* TEKRAR EDEN KURALLAR BİR KEZ (2026-10-24, uzh-prep E — tur başı token). Her punkt metni LOB_REGEL, VERSTEH_REGEL,
     ABLAUF gibi aynı uzun satırları taşıyor (bio-mol-01 dryRun: 118k karakterin 32k'sı). Aynı BAĞLANTIDA zaten gönderilmiş
     uzun satırlar (≥300 karakter) kısa bir notla değişir. Bağlantı devrinde ve yeniden gönderimde küme sıfırlanır ve punkt
     TAM gider — yeni bağlantının geçmişinde kurallar yok. */
  const gesendetRef = useRef(new Set<string>());
  const punktRegistrieren = (text: string, neu = false) => {
    if (neu) gesendetRef.current = new Set();
    for (const z of text.split("\n")) if (z.length >= 300) gesendetRef.current.add(z);
  };
  const punktKompakt = (text: string) => {
    const out: string[] = []; let weg = 0;
    for (const z of text.split("\n")) {
      if (z.length >= 300 && gesendetRef.current.has(z)) { weg += z.length; if (out[out.length - 1] !== "§") out.push("§"); continue; }
      out.push(z);
    }
    punktRegistrieren(text);
    return weg ? out.map((z) => z === "§" ? "(Regeln wie in den vorigen Punkten — gelten unverändert weiter.)" : z).join("\n") : text;
  };
  const wunschTierRef = useRef<KeyTier>("free"); // session-start'a istenen başlangıç yuvası
  const setupRetryRef = useRef(0);
  const connectRef = useRef<((retryTier?: KeyTier) => Promise<void>) | null>(null);
  const zeitHoldUntilRef = useRef(0);
  const zeitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zeitStarten = useCallback((a: { phase?: string; minuten?: number }): Record<string, unknown> => {
    if (pruefZeitRef.current) {
      // Prüfungsuhr-Kipleri: hazırlık ekranın saatiyle; «rede»/«redeplan» yok (eski werkprova 20 dk monoloğu kaldırıldı).
      const ph = uhrRef.current.phase;
      if (ph === "pruefung" || ph === "ende") return { ok: true, hinweis: ph === "ende" ? "Nicht nötig: die Prüfungszeit ist um — mach mit der Rückmeldung weiter." : "Nicht nötig: die Prüfung läuft schon (Uhr auf dem Bildschirm). Mach genau dort weiter, wo ihr wart — keine neue Vorbereitung." };
      if (a.phase === "vorbereitung" && pruefZeitRef.current.vorbereitungMin > 0) {
        vorbereitungStartenRef.current("modell");
        return { ok: true, hinweis: "Vorbereitung läuft — zwanzig Minuten, die Uhr steht auf seinem Bildschirm. Schweig jetzt; eine Regie-Notiz meldet das Ende." };
      }
      return { ok: true, hinweis: "Nicht nötig: die Prüfungsuhr führt der Bildschirm (Regie-Notizen melden die Zeit). Mach mit der Prüfung weiter." };
    }
    const kind = examKindRef.current;
    const phase = a.phase === "vorbereitung" || a.phase === "rede" ? a.phase : "redeplan";
    const soll = phase === "redeplan" ? 1 : phase === "vorbereitung" ? 20 : REDE_MIN[kind ?? ""] ?? 4;
    const begleit = kind === "werkbegleitung" || kind === "werkrueckblick";
    const redeMin = REDE_MIN[kind ?? ""] ?? 4;
    const min = soll; // Dauer kommt aus dem Ablauf, nicht aus dem Modell (Modell nannte sonst gern «zwei Minuten»)
    const ms = min * 60_000;
    zeitHoldUntilRef.current = Date.now() + ms;
    connectionRef.current?.holdIdle?.(ms);
    if (zeitTimerRef.current) clearTimeout(zeitTimerRef.current);
    transcriptRef.current += `\n[Bildschirm: ${phase === "rede" ? "Redezeit" : phase === "vorbereitung" ? "Vorbereitung" : "Redeplan"} gestartet — ${min} Min.]`;
    zeitTimerRef.current = setTimeout(() => {
      zeitHoldUntilRef.current = 0;
      transcriptRef.current += `\n[Bildschirm: ${phase === "rede" ? "Redezeit" : phase === "vorbereitung" ? "Vorbereitung" : "Redeplan"} um]`;
      const notiz = phase === "redeplan"
        ? begleit
          ? `(Regie-Notiz, nicht vorlesen: Die Minute Redeplan ist um. Sag jetzt: «Bitte beginn. Du hast ${MIN_WORT[redeMin] ?? redeMin} Minuten, ich unterbreche dich nicht.» und ruf sofort zeit_starten mit phase «rede» auf.)`
          : `(Regie-Notiz, nicht vorlesen: Die Minute Redeplan ist um. Sag jetzt: «Bitte beginnen Sie. Sie haben ${MIN_WORT[redeMin] ?? redeMin} Minuten, ich unterbreche Sie nicht.» und ruf sofort zeit_starten mit phase «rede» auf.)`
        : phase === "vorbereitung"
        ? "(Regie-Notiz, nicht vorlesen: Die zwanzig Minuten Vorbereitung sind um. Beginne jetzt das Gespräch an der Stelle (Schritt 2 des Ablaufs) und ruf zeit_starten mit phase «rede» auf, sobald er spricht.)"
        : `(Regie-Notiz, nicht vorlesen: Die ${min} Minuten Redezeit sind um. Lass ihn seinen Satz beenden; dann ${kind === "werkbegleitung" ? "kurz danken und die kurze Rückmeldung ohne Note, danach Schritt 6 (drei Sätze «Das musst du wissen»)" : kind === "werkrueckblick" ? "kurz danken und die zwei Nachfragen, die kurze Rückmeldung ohne Note, danach Schritt 6 (drei Sätze «Das musst du wissen»)" : "kurz danken und die zwei Nachfragen"}${begleit ? "" : ", danach die kurze Rückmeldung ohne Note"}.)`;
      if (phase === "rede") redeEndeRef.current = true;
      connectionRef.current?.sendContext?.(notiz, phase !== "rede");
    }, ms);
    return { ok: true, hinweis: `Zeit läuft: ${min} Minuten. Schweig jetzt; die Regie-Notiz meldet das Ende.` };
  }, []);
  const pruefZeitRef = useRef<{ vorbereitungMin: number; pruefungMin: number } | null>(null);
  const uhrRef = useRef<{ phase: "warten" | "vorbereitung" | "pruefung" | "ende"; startAt: number; endAt: number; gemeldet: number }>({ phase: "warten", startAt: 0, endAt: 0, gemeldet: 0 });
  const [uhr, setUhr] = useState<{ phase: "warten" | "vorbereitung" | "pruefung" | "ende"; rest: number; vergangen: number } | null>(null);
  const pruefungEndeRef = useRef(false);
  /* PRÜFUNGS-REGIE (dalga2): depth / escalation / next Hauptfrage / early-end gate, state lives in lib/pruef-regie.ts (kind «pruefung» only) */
  const regieRef = useRef<RegieState | null>(null);
  const ersteAntwortRef = useRef(false);
  const pMaterialRef = useRef<PruefMaterial | null>(null);
  const [pMaterial, setPMaterial] = useState<PruefMaterial | null>(null);
  const [schrittMat, setSchrittMat] = useState<{ nr: number; material: string } | null>(null);
  const pruefungStarten = useCallback((grund: "um" | "beendet" | "direkt") => {
    const u = uhrRef.current; if (u.phase === "pruefung" || u.phase === "ende") return;
    const min = pruefZeitRef.current?.pruefungMin ?? 20;
    const warVorbereitung = u.phase === "vorbereitung";
    if (zeitTimerRef.current) { clearTimeout(zeitTimerRef.current); zeitTimerRef.current = null; }
    zeitHoldUntilRef.current = 0; connectionRef.current?.holdIdle?.(0);
    uhrRef.current = { phase: "pruefung", startAt: Date.now(), endAt: Date.now() + min * 60_000, gemeldet: 0 };
    transcriptRef.current += `\n[Bildschirm: Prüfung gestartet — ${min} Min.${warVorbereitung ? ` (Vorbereitung ${grund === "beendet" ? "vorzeitig beendet" : "um"})` : ""}]`;
    const v = pMaterialRef.current?.vorbereitung;
    if (pMaterialRef.current?.schritte?.length) setSchrittMat(pMaterialRef.current.schritte.find((x) => x.nr === 1) ?? null);
    if (warVorbereitung) connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: Die Vorbereitung ist ${grund === "beendet" ? "zu Ende — er hat sie auf dem Bildschirm selbst beendet" : "um"}. JETZT beginnt die Prüfung: ${min} Minuten, die Uhr läuft auf seinem Bildschirm (Prüfungszeit 0 von ${min} Minuten). Bitte ihn im Sie-Ton zu beginnen — ${v?.art === "aufgabe" ? "er beginnt mit seiner Bearbeitung der Aufgabenstellung" : "er ordnet die Stelle ein und deutet sie"}, zusammenhängend; du schweigst dabei bis auf «Mhm.». Kein zeit_starten mehr.)`, true);
  }, []);
  const pruefungStartenRef = useRef(pruefungStarten); pruefungStartenRef.current = pruefungStarten;
  const vorbereitungStarten = useCallback((quelle: "modell" | "auto") => {
    const u = uhrRef.current; if (u.phase !== "warten") return;
    const min = pruefZeitRef.current?.vorbereitungMin ?? 0; if (!min) return;
    const ms = min * 60_000;
    uhrRef.current = { phase: "vorbereitung", startAt: Date.now(), endAt: Date.now() + ms, gemeldet: 0 };
    zeitHoldUntilRef.current = Date.now() + ms; connectionRef.current?.holdIdle?.(ms);
    transcriptRef.current += `\n[Bildschirm: Vorbereitung gestartet — ${min} Min.${quelle === "auto" ? " (automatisch)" : ""}]`;
    if (zeitTimerRef.current) clearTimeout(zeitTimerRef.current);
    zeitTimerRef.current = setTimeout(() => pruefungStartenRef.current("um"), ms);
    if (quelle === "auto") connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: Die ${min} Minuten Vorbereitung laufen jetzt auf seinem Bildschirm. Schweig, bis die nächste Regie-Notiz das Ende meldet.)`, false);
  }, []);
  const vorbereitungStartenRef = useRef(vorbereitungStarten); vorbereitungStartenRef.current = vorbereitungStarten;
  /** Saniye saati: hazırlık otomatiği, sınav başlangıcı (hazırlıksız kiplerde ilk cevap ya da 60 sn), 5/10/15/18/20. dk notları. */
  const uhrTick = useCallback(() => {
    const z = pruefZeitRef.current; if (!z || !startedAtRef.current) return;
    const now = Date.now(); const u = uhrRef.current;
    if (pausedRef.current) { if (u.phase === "vorbereitung" || u.phase === "pruefung") { u.startAt += 1000; u.endAt += 1000; if (u.phase === "vorbereitung" && zeitTimerRef.current) { clearTimeout(zeitTimerRef.current); zeitTimerRef.current = setTimeout(() => pruefungStartenRef.current("um"), u.endAt - now); } } return; }
    if (u.phase === "warten") {
      if (z.vorbereitungMin > 0) { if (now - startedAtRef.current > 120_000) vorbereitungStartenRef.current("auto"); }
      else if (ersteAntwortRef.current || now - startedAtRef.current > 60_000) pruefungStartenRef.current("direkt");
    }
    const v = uhrRef.current;
    if (v.phase === "pruefung") {
      const m = Math.floor((now - v.startAt) / 60_000);
      const faellig = UHR_MELDUNGEN.filter((x) => x <= m && x > v.gemeldet).pop();
      if (faellig) {
        v.gemeldet = faellig;
        const u = uhrNotiz(faellig, z.pruefungMin); // the note strings live in lib/pruef-regie.ts (the MAX-SIM harness sends the same ones)
        transcriptRef.current += u.marker;
        if (u.ende) { v.phase = "ende"; pruefungEndeRef.current = true; redeEndeRef.current = true; }
        connectionRef.current?.sendContext?.(u.text, false);
      }
    }
    const w = uhrRef.current;
    setUhr({ phase: w.phase, rest: w.phase === "vorbereitung" || w.phase === "pruefung" ? Math.round((w.endAt - now) / 1000) : 0, vergangen: w.phase === "pruefung" ? Math.round((now - w.startAt) / 1000) : 0 });
  }, []);
  /* OTOMATİK KAPANIŞ (2026-10-14, Suat: «her şey bitince kendiliğinden kapansın»). Yalnız DOĞAL SONDA: Lernen'de plan
     (Nochmal turu dahil) bitti, werkkurz/werkprova'da Redezeit doldu, Prüfung'da ≥12 dk. MAX kapanış özetinden sonra
     sitzung_abschliessen çağırır → ekran sesin bitmesini bekler → 10 sn geri sayım («Weiter» ya da Suat konuşursa iptal)
     → «Beenden» ile AYNI yol (endSession: son checkpoint, rapor, notlama). Sessizlik ya da bağlantı kopması ASLA kapatmaz. */
  /* PRÜFUNGSSIMULATION (2026-10-20 akşam, bio febe2bef — Suat: «UZH sözlüsü gibi soru yok»): session-start metni verir; ekran
     son ~8 dakikada (50 dk Lernen → 42. dk'dan sonraki ilk Punkt geçişinde) ya da plan bitince onu verir. Açık birimler
     bir sonraki Lernen'de ilk sırada kalır (kayıp yok). */
  /* 2026-10-23 — UZUN CEVAP KİPİ (webrtc-client longPhase): Lernen'de kern (Langantwort) / fall punktu ya da son simülasyon;
     Lernen dışı sınav kiplerinde her zaman. Bu kipte MAX'ın erken sesi tutulur, cevap bekçisi daha geç dürter. */
  const longPhase = useCallback(() => {
    if (!examFachRef.current) return false;
    if (!L.plan.length) return examKindRef.current !== "lernen";
    if (L.simAktiv) return true;
    const art = L.plan[L.idx]?.art;
    return art === "kern" || art === "fall" || art === "pruefungsblock";
  }, []);
  // SIM_AB_MIN, SIM_HINWEIS_MIN, BLOCK_ZWANG_MIN → lib/lern-ablauf.ts
  const asrGemeldetRef = useRef(-1);
  const redeEndeRef = useRef(false);
  const [abschluss, setAbschluss] = useState<number | null>(null);
  const abschlussRef = useRef<{ poll?: ReturnType<typeof setInterval>; tick?: ReturnType<typeof setInterval> } | null>(null);
  const endSessionRef = useRef<((reason: string) => Promise<void>) | null>(null);
  const abschlussAbbrechen = useCallback(() => {
    const a = abschlussRef.current; if (!a) return;
    if (a.poll) clearInterval(a.poll); if (a.tick) clearInterval(a.tick);
    abschlussRef.current = null; setAbschluss(null);
  }, []);
  const satzbauAbgelehntRef = useRef(false); // A7: sitzung_abschliessen refused once for the Satzbau quota
  const sitzungAbschliessen = useCallback(async (a: { zusammenfassung?: string }): Promise<Record<string, unknown>> => {
    const kind = examKindRef.current;
    const lern = L.plan.length > 0;
    const minuten = startedAtRef.current ? (Date.now() - startedAtRef.current) / 60_000 : 0;
    const satzbau = L.regeln.satzbau && lern ? { zyklen: L.satzbauZyklen, soll: SATZBAU_SOLL, abgelehnt: satzbauAbgelehntRef.current, kacisMin: SATZBAU_KACIS_MIN } : undefined;
    // 2026-11-27 (91c82897): HIS explicit wish to stop always closes (lib/abschluss.ts suatWillBeenden) — open units stay open
    const sz = transcriptRef.current.split("\n").filter((z) => z.startsWith("Suat: "));
    const wunsch = suatWillBeenden(sz[sz.length - 1] ?? "");
    const regulaer = abschlussErlaubt({ lernplan: lern, planFertig: L.planFertig, kind, redeEnde: redeEndeRef.current, minuten, pruefungsUhr: Boolean(pruefZeitRef.current), pruefungEnde: pruefungEndeRef.current, satzbau });
    const ok = regulaer || wunsch;
    if (wunsch && !regulaer) transcriptRef.current += "\n[Bildschirm: Abschluss auf seinen Wunsch — offene Punkte bleiben offen]";
    // A7: the plan is done but the Satzbau quota is not — refused once, with what to do (the next call passes)
    if (!ok && lern && L.planFertig && satzbau) {
      satzbauAbgelehntRef.current = true;
      transcriptRef.current += `\n[Bildschirm: Abschluss — erst ${L.satzbauZyklen}/${SATZBAU_SOLL} Satzbau-Zyklen]`;
      return { ok: false, hinweis: `Noch nicht: heute erst ${L.satzbauZyklen} von ${SATZBAU_SOLL} Satzbau-Zyklen (Bildschirm). Mach jetzt EINEN kurzen Zyklus mit einem seiner Fehler von heute (Fehler in einem Satz → «So klingt es prüfungsreif: …» → «Sag ihn jetzt du.»), dann ruf sitzung_abschliessen erneut auf.` };
    }
    if (!ok && pruefZeitRef.current) {
      const u = uhrRef.current;
      return { ok: false, hinweis: u.phase === "vorbereitung" ? "Noch nicht: die Vorbereitung läuft noch — schweig." : `Noch nicht: die Prüfungsuhr steht bei Minute ${u.phase === "pruefung" ? Math.floor((Date.now() - u.startAt) / 60_000) : 0} von ${pruefZeitRef.current.pruefungMin}. Prüf weiter — tiefer nachfragen (Warum → Transfer → Grenzfall) oder ein neues Gebiet; die Regie-Notiz meldet das Ende.` };
    }
    if (!ok) return { ok: false, hinweis: lern ? "Noch nicht: der Lernplan ist nicht fertig — mach mit dem aktuellen Punkt weiter." : "Noch nicht: die Sitzung ist noch nicht an ihrem Ende — mach weiter." };
    if (abschlussRef.current) return { ok: true, hinweis: "Schon angenommen. Sag nichts mehr." };
    // A4a (2026-11-20): end of the Prüfungssimulation — Prüfer check; «teilweise/falsch» → «Richtig ist» card, he says it once, then close.
    // DALGA 5 phase 3: a «Richtig ist» card held back before a Prüfungsblock is shown before the session closes (never lost)
    { const ak = aufgeschobeneKarteVorEnde(L, ablaufDepsRef.current(), { wunsch }); if (ak) return ak; }
    if (!wunsch) { const pr = await simAbschlussPruefen(L, ablaufDepsRef.current()); if (pr) return pr; }
    transcriptRef.current += `\n[Bildschirm: Abschluss — ${String(a.zusammenfassung ?? "").slice(0, 200)}]`;
    const st: { poll?: ReturnType<typeof setInterval>; tick?: ReturnType<typeof setInterval> } = {};
    abschlussRef.current = st;
    let ruhig = 0;
    st.poll = setInterval(() => {
      ruhig = connectionRef.current?.isSpeaking?.() ? 0 : ruhig + 500;
      if (ruhig < 1500) return;
      clearInterval(st.poll); st.poll = undefined;
      let n = 10; setAbschluss(n);
      st.tick = setInterval(() => {
        n -= 1; setAbschluss(n);
        if (n > 0) return;
        abschlussAbbrechen();
        void endSessionRef.current?.("plan_complete");
      }, 1000);
    }, 500);
    return { ok: true, hinweis: "Angenommen. Sag nichts mehr — das System beendet die Sitzung." };
  }, [abschlussAbbrechen]);
  /* punkt_abschliessen — all gates live in lib/lern-ablauf.ts (2026-11-20, replay-tested against session 07a32c1e).
     The page only supplies the clock, the transcript, the Prüfer call (server route, 4 s cap) and the screen. */
  const ablaufDeps = (): AbschlussDeps => ({
    now: () => Date.now(), startedAt: startedAtRef.current, fach: examFachRef.current,
    transcript: () => transcriptRef.current, mark: (x) => { transcriptRef.current += x; },
    pruefer: async (e) => {
      // 2026-10-23: üst sınır 4 sn — model BLOCKING araç cevabını bekliyor; ölçülen 1,4–3,1 sn, takılırsa kapalı başarısızlık.
      const r = await fetch("/api/exam/sitzt-pruefen", { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(4000),
        body: JSON.stringify({ sessionId: sessionIdRef.current, unitId: e.unitId, art: e.art, titel: e.titel, inhalt: e.inhalt, erwartet: e.erwartet, antworten: e.antworten, fragen: e.fragen, sprache: examFachRef.current, lehrerVorher: e.lehrerVorher, punktFehler: e.punktFehler }) });
      const j = (await r.json()) as { ok?: boolean; urteil?: string; grund?: string };
      return j.ok && j.urteil ? { urteil: j.urteil, grund: j.grund ?? "" } : null;
    },
    zeigePunkt: (p) => zeigePunkt(p), ladeFortschritt: () => { void ladeFortschritt(); }, kompakt: punktKompakt,
    karte: (t) => setKarte(t),
  });
  const ablaufDepsRef = useRef(ablaufDeps); ablaufDepsRef.current = ablaufDeps;
  /* DALGA 7 (e014a94d): his finished answer is checked while MAX speaks — wrong content and ONE German correction go on the screen, whether
     or not MAX corrects it. Lernen with a plan, subjects taught in German only; inside a Prüfungsblock nothing is shown before it ends. */
  const antwortPruefen = (frage: string, antwort: string, cur: LernPunkt | undefined) => {
    const fach = examFachRef.current;
    if (!L.regeln.dalga7 || !cur || L.planFertig || L.simAktiv || pruefZeitRef.current || fach === "englisch" || fach === "franzoesisch") return;
    if (!checkLohnt(antwort, NV_STRIKT)) return;
    const block = cur.art === "pruefungsblock", liste = block ? (L.blockBefunde ??= []) : [];
    void (async () => {
      try {
        const r = await fetch("/api/exam/antwort-check", { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(9000),
          body: JSON.stringify({ sessionId: sessionIdRef.current, unitId: cur.unitId, frage, antwort, titel: cur.titel, stoff: cur.text }) });
        const j = (await r.json()) as { ok?: boolean; befund?: AntwortBefund };
        if (!j.ok || !j.befund) { transcriptRef.current += "\n[Bildschirm: Antwort-Check — nicht möglich]"; return; }
        const b = j.befund;
        // he is already at another Punkt (or in a Prüfungsblock that has begun): no card, no note — it would belong to nothing on the screen
        if (!block && L.plan[L.idx] !== cur) { transcriptRef.current += befundMarke(b); return; }
        if (!hatBefund(b)) { if (!block && b.urteil === "richtig") setBefund((x) => (x?.block ? x : null)); return; }
        transcriptRef.current += befundMarke(b);
        if (block) {
          if (liste.length < BEFUNDE_MAX) liste.push(b);
          if (!befundBlockRef.current && L.blockBefunde === liste) blockBefundZeigen(); // the block ended while the check was running
          return;
        }
        setBefund({ sache: b.richtig ? [b.richtig] : [], deutsch: b.deutschBesser ? [`«${b.deutschFalsch}» → «${b.deutschBesser}»`] : [], block: false });
        const n = befundNotiz(b, L.letzteKorrektur === L.userTurns);
        if (n) connectionRef.current?.sendContext?.(n, false);
      } catch { transcriptRef.current += "\n[Bildschirm: Antwort-Check — nicht möglich]"; }
    })();
  };
  const antwortStandRef = useRef<{ frage: string; punkt: LernPunkt | undefined } | null>(null);
  const antwortPruefenRef = useRef(antwortPruefen); antwortPruefenRef.current = antwortPruefen;
  /* A9a (2026-11-20): a Prüfungsblock that would start on a connection older than 3 min gets a fresh connection first — MAX says
     one hold sentence, the relay runs now, the block text goes to the NEW connection (so the 8-min relay does not split it). */
  const verbindungSeitRef = useRef(0);
  const blockNachRelayRef = useRef<string | null>(null);
  const vorBlockRelay = (blockText: string): boolean => {
    if (!blockRelayNoetig(L, Date.now() - verbindungSeitRef.current) || !verbindungSeitRef.current) return false;
    if (relayInFlightRef.current || !providerRef.current || !scheduleRelayRef.current || blockNachRelayRef.current) return false;
    blockNachRelayRef.current = blockText;
    transcriptRef.current += `\n[Bildschirm: Verbindung vor dem Prüfungsblock erneuert (${Math.round((Date.now() - verbindungSeitRef.current) / 60_000)} Min. alt)]`;
    relayZeitRef.current?.cancel();
    scheduleRelayRef.current(0, "vor_block");
    // Fallback: the relay waits for a speech boundary (up to 75 s) — the block text must not get lost. After 25 s it goes to the
    // connection that is live now (the block may then be split by the relay, as before).
    setTimeout(() => {
      if (blockNachRelayRef.current !== blockText) return;
      blockNachRelayRef.current = null;
      transcriptRef.current += "\n[Bildschirm: Prüfungsblock ohne Erneuerung (Relay noch nicht fertig, 25 s)]";
      connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: ${blockText})`, true);
    }, 25_000);
    return true;
  };
  const vorBlockRelayRef = useRef(vorBlockRelay); vorBlockRelayRef.current = vorBlockRelay;
  const punktAbschliessen = useCallback(async (a: PunktArgs): Promise<Record<string, unknown>> => {
    const r = await ablaufPunktAbschliessen(L, a, ablaufDepsRef.current());
    if (typeof r.naechster_punkt === "string" && vorBlockRelayRef.current(`Beginne jetzt — ohne Nummer anzusagen — den nächsten Punkt:\n${r.naechster_punkt}`)) {
      const { naechster_punkt: _n, ...rest } = r;
      return { ...rest, ok: true, hinweis: BLOCK_RELAY_HALTE };
    }
    return r;
  }, []);
  const recherche = useCallback(async (frage: string): Promise<string> => {
    transcriptRef.current += `\n[Bildschirm: Recherche — ${frage.slice(0, 120)}]`;
    const r = await fetch("/api/exam/recherche", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: frage, sessionId: sessionIdRef.current }) });
    return ((await r.json()) as { text?: string }).text ?? "";
  }, []);
  /* 2026-10-17 sentetik test #1: hedef (+4,5k/+8k) yeniden gönderilen bloktan (Punkt ≈3,5k + diyalog + STAND) KÜÇÜKTÜ → blok da
     kesildi, «Hallo Suat» 132. ve 388. sn. Hedef ≥ blok + pay: +12k; tetik +20k; blok tetiğe 4k kala; diyalog ≤3 000 karakter. */
  const KOMP_V2 = { trigger: 20_000, target: 12_000 };
  kompResendRef.current = (grund: string) => {
    const plan = L.plan; const cur = plan[L.idx];
    if (!cur || !connectionRef.current?.sendContext) return;
    const durum = new Map<number, string>(); for (const r of L.results) if (r.status !== "abgelehnt") durum.set(r.nr, r.status);
    const ad = (nr: number) => plan.find((p) => p.nr === nr)?.titel ?? `Punkt ${nr}`;
    const sitzt = [...durum].filter(([, v]) => v === "sitzt").map(([k]) => ad(k)), unsicher = [...durum].filter(([, v]) => v === "unsicher").map(([k]) => ad(k));
    const seg = transcriptRef.current.slice(transcriptRef.current.lastIndexOf("[Bildschirm: Punkt ")).split("\n")
      .filter((z) => z.startsWith("Max: ") || z.startsWith("Suat: ")).join("\n");
    // 2026-10-21 (620c7cb2): diyalog satırları senaryo gibi yeniden oynanmasın — «schon gesagt» etiketi (relay carryover ile aynı).
    const dialog0 = seg.length > 3000 ? "…" + seg.slice(-3000) : seg;
    const dialog = KOMP_DIALOG_KOMPAKT ? carryoverKompakt(dialog0) : dialog0.split("\n").map((z) => z.startsWith("Max: ") ? `[MAX HAT SCHON GESAGT — nicht wiederholen] ${z.slice(5)}` : z.startsWith("Suat: ") ? `[Suat sagte] ${z.slice(6)}` : z).join("\n");
    punktRegistrieren(cur.text, true); // geçmiş kısaltılıyor → kurallar yeniden TAM
    connectionRef.current.sendContext(`(Regie-Notiz, kein Gesprächsbeitrag — der ältere Gesprächsverlauf wird technisch gekürzt. Mach GENAU dort weiter, wo ihr gerade seid: NICHT neu begrüssen, NICHT neu anfangen, nichts wiederholen, was unten schon steht.
STAND (vom System, nicht vorlesen): ${sitzt.length} sitzen${sitzt.length ? ` (${sitzt.slice(-6).join(" · ")})` : ""}; unsicher: ${unsicher.length ? unsicher.join(" · ") : "keiner"}; noch ${plan.length - L.idx} Punkte heute.
AKTUELLER PUNKT:
${cur.text}
BISHERIGER DIALOG ZU DIESEM PUNKT (wörtlich aus der Spracherkennung, ungeglättet — kann Hörfehler enthalten; was hier schon besprochen und korrigiert ist, NICHT erneut korrigieren; Korrekturen gelten seinem nächsten Beitrag, den du hörst):
${dialog || "(noch nichts)"})`, false);
    transcriptRef.current += `\n[Bildschirm: Kontext — Punkt neu gesendet (${grund})]`;
  };
  const kontextWaechter = useCallback((n: number) => {
    const sys = sysTokRef.current;
    if (ptLastRef.current && n < ptLastRef.current - 2000) { if (!ptResentRef.current) kompResendRef.current("nach Kürzung"); ptResentRef.current = false; }
    else if (sys && n >= sys + KOMP_V2.trigger - 4000 && !ptResentRef.current) { kompResendRef.current("vor Kürzung"); ptResentRef.current = true; }
    ptLastRef.current = n;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const visualSeqRef = useRef(0);
  // KONU PANELİ (2026-10-11): bu konuyu kaç kez çalıştım, hangi Begriff oturdu, tekrar gerekir mi — açılır kapanır
  type Fortschritt = { oturum: { gesamt: number; lernen: number; pruefung: number; minuten: number }; einheiten: { gesamt: number; sitzt: number; unsicher: number; offen: number };
    begriffe: { titel: string; status: string }[]; fragen: { gesamt: number; sitzt: number }; stufe: string; wiederholung: boolean; hinweis: string };
  const [fortschritt, setFortschritt] = useState<Fortschritt | null>(null);
  const topicIdRef = useRef<string | null>(null);
  const examFachRef = useRef<string | null>(null);
  const ladeFortschritt = useCallback(async () => {
    const t = topicIdRef.current; if (!t) return;
    try { const r = await fetch(`/api/exam/fortschritt?topic=${encodeURIComponent(t)}`); const j = await r.json(); if (j.ok) setFortschritt(j); } catch { /* panel isteğe bağlı */ }
  }, []);
  const gezeigtRef = useRef<string | null>(null); // ekrandaki şemanın kimliği — aynı şemaya geçişte yeniden getirip titretme
  const showVisual = useCallback((id: string, titelPunkt?: string) => {
    if (gezeigtRef.current === id) return;
    gezeigtRef.current = id;
    const titel = visualsRef.current.find((v) => v.id === id)?.titel ?? titelPunkt ?? "";
    // Sıra koruması: yavaş gelen eski şema, sonraki birimin şemasının üstüne yazmasın.
    const seq = ++visualSeqRef.current;
    setVisual(null); // getirme düşerse önceki birimin şeması ekranda kalmasın
    // Kademe 2 (A3 web): shown / not loadable is recorded in the transcript; not loadable → the model must not talk about an image
    const fehlt = () => {
      if (seq !== visualSeqRef.current) return;
      gezeigtRef.current = null;
      transcriptRef.current += `\n[Bildschirm: Abbildung nicht verfügbar — ${titel || id}]`;
      connectionRef.current?.sendContext?.(ABBILDUNG_FEHLT_NOTIZ, false);
    };
    void fetch(`/api/exam/visual?id=${encodeURIComponent(id)}`).then((r) => (r.ok ? r.text() : null)).then((svg) => {
      if (!svg) return fehlt();
      if (seq !== visualSeqRef.current) return;
      setVisual({ id, titel, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
      transcriptRef.current += `\n[Bildschirm: Abbildung gezeigt — ${titel || id}]`;
    }).catch(fehlt);
  }, []);
  const [captionLog, setCaptionLog] = useState<CaptionLine[]>([]);
  const captionLogRef = useRef<CaptionLine[]>([]);
  const translateTimersRef = useRef<Map<number, number>>(new Map());
  const captionScrollRef = useRef<HTMLDivElement | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Bildschirm ruhen (§2.2) — kullanıcı tetiklemeli, otomatik değil.
  const [resting, setResting] = useState(false);
  // "Görüşmeyi duraklat" (2026-08-01, kullanıcı istedi) — Bildschirm ruhen'den
  // farklı: o yalnız ekranı karartıyor, bağlantı/ses akışı hiç durmuyordu. Bu
  // GERÇEKTEN durduruyor (bkz. webrtc-client.ts pause()/resume()) — Max tam
  // konuştuğu kelimede donuyor, tekrar basılınca oradan devam ediyor.
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false); pausedRef.current = paused; // Prüfungsuhr hält während PAUSE an
  // Prüfungsuhr: saniyede bir (yalnız session-start pruefungsZeit gönderdiyse iş yapar)
  useEffect(() => {
    if (state !== "live") return;
    const id = window.setInterval(() => uhrTick(), 1000);
    return () => window.clearInterval(id);
  }, [state, uhrTick]);
  // /settings'ten gelen kullanıcı tercihleri — SSR'da window yok, mount'ta okunur.
  const [variantBadge, setVariantBadge] = useState<string>(LANGUAGE_BADGE["de-CH"]);
  const [showRestControl, setShowRestControl] = useState(true);
  const [showTalkRatio, setShowTalkRatio] = useState(false);
  const [talkRatio, setTalkRatio] = useState<number | null>(null);
  useEffect(() => {
    // Fransızcada altyazı hep açık başlar — kullanıcı her an görmek istiyor.
    setCaptionsEnabled(getStoredLanguageMode() === "fr" ? true : getCaptionsDefault());
    setShowRestControl(getShowRestControl());
    setShowTalkRatio(getShowTalkRatio());
    setVariantBadge(LANGUAGE_BADGE[getStoredLanguageMode()]);
  }, []);
  // İz (Trace) gerçek genlik verisi — DESIGN-BRIEF.md §C1. State (ref değil)
  // çünkü relay sonrası yeni bağlantının analyser'larıyla yeniden render
  // gerekiyor (bkz. scheduleRelay).
  const [analysers, setAnalysers] = useState<{ you: AnalyserNode; max: AnalyserNode } | null>(null);
  // Ana ekranın ghost/stack İz'i için gerçek RMS örnekleri — bkz. downsample().
  const youSamplesRef = useRef<number[]>([]);
  const maxSamplesRef = useRef<number[]>([]);
  // §5.2 "Opt-in konuşma payı" — son ~20 örnekten (300ms*20≈6sn) yuvarlanan
  // gerçek oran, sayı değil ince bir bar (§D1 — canlı gramer/skor göstergesi
  // yasak ama konuşma payı bir dil-öğretim skoru değil, sadece kim konuşuyor).
  const talkRatioWindowRef = useRef<{ you: number; max: number }[]>([]);

  const localStreamRef = useRef<MediaStream | null>(null);
  const connectionRef = useRef<RealtimeConnection | null>(null);
  const tier0Ref = useRef<Tier0ChainHandle | null>(null);
  const providerRef = useRef<RealtimeProvider | null>(null);
  const recorderRef = useRef<{ stop: () => void } | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const transcriptRef = useRef<string>("");
  // "Gerçek metrik motoru" (2026-08-02) — NormalizedEvent zaten gerçek
  // Date.now() taşıyor ama şimdiye kadar atılıyordu. Artık her tur
  // sınırında {speaker,text,ts} olarak biriktirilip session-end'e ayrıca
  // gönderiliyor (transcriptRef'in YERİNE değil, EK) — transcribe-turns
  // Edge Function'ı bunu Groq'un kelime zaman damgalarıyla hizalıyor.
  const turnLogRef = useRef<{ speaker: "user" | "max"; text: string; ts: number }[]>([]);
  // recordingStartedAtMs: startSessionRecording() TAM çağrıldığı andaki
  // gerçek client saati — session.started_at (DB zaman damgası, session-start
  // yanıtı client'a ulaşmadan ÖNCE yazılıyor) chunk ofsetleri için YANLIŞ
  // referans olurdu (Plan ajanının bulduğu kritik düzeltme).
  const recordingStartedAtMsRef = useRef<number>(0);
  const modelIdRef = useRef<string>("");
  const promptRef = useRef<{ cached: string; dynamic: string } | null>(null);
  const startedAtRef = useRef<number>(0);
  /* 2026-11-24 (Suat: «tekrarlar eksikler var»): ONE relay timer. scheduleRelay() used to overwrite relayTimerRef without clearing the
     timer already in it → 79c5e4d8 ran parallel 8-min chains (10 relays in 41 min, each a replay risk). lib/voice/relay-devir.ts */
  const relayZeitRef = useRef<RelayZeitgeber | null>(null);
  if (!relayZeitRef.current) relayZeitRef.current = new RelayZeitgeber({ setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), now: () => Date.now() });
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Duraklatma sırasında relay zamanlayıcısını KORUMAK için: ne zaman
  // kurulduğu + o an ne kadar kalmıştı. Gemini'nin gerçek bağlantı yaşı
  // duraklamayla durmuyor (soket açık kalıyor) — relay'i tam CONNECTION_
  // BUDGET_MS'e sıfırlamak yerine kalan süreyle devam ettirmek, uzun bir
  // duraklamanın Gemini'nin kendi ~10dk bağlantı sınırını aşma riskini
  // büyütmesini önlüyor.
  const relayRemainingMsRef = useRef<number>(CONNECTION_BUDGET_MS);
  const relaySeqRef = useRef<number>(0);
  const relaySucceededRef = useRef<number>(0);
  const pausedAtRef = useRef<number>(0);
  // React 19 dev modunda (reactStrictMode: true, next.config.ts) effect'ler
  // mount->cleanup->mount olarak iki kez çalışır. Cleanup burada sadece
  // timer'ları temizliyor, connect()'i iptal etmiyor — guard olmadan iki
  // eşzamanlı session-start + WebSocket bağlantısı açılıyordu (bulundu:
  // 2026-07-30, "opts.systemPrompt undefined" hatasının kök nedeni).
  const hasStartedRef = useRef(false);
  // Kök neden (2026-08-31): devir başarısız olduğunda bir sonraki deneme
  // yine TAM 8 dakika sonraya kuruluyordu — ama eski bağlantı Gemini'nin
  // kendi ~10dk sınırına takılıp o aralıkta ölüyordu (kullanıcı bunu
  // "10. dakikada bitti" olarak yaşadı). Başarısız devir artık kısa
  // aralıkla tekrar denenir.
  const relayRetryRef = useRef<number>(0);
  // Aynı anda iki devir başlatılmasın (8dk zamanlayıcısı + goAway aynı
  // pencereye düşebilir) — ikisi de yeni bağlantı açar, biri sahipsiz kalır.
  const relayInFlightRef = useRef(false);
  // goAway ile tetiklenen devir acildir: cümle sınırını uzun uzun bekleyemez.
  const relayUrgentRef = useRef(false);
  // 2026-12-02: the urgent relay was started because the model is SILENT (stumm-karar.ts) — no sentence-boundary wait.
  const relayStummRef = useRef(false);
  // handleEvent (socket closure'ında bir kez bağlanıyor) devri tetikleyebilsin
  // diye: scheduleRelay'e ref üzerinden erişilir, bayat closure sorunu olmaz.
  const scheduleRelayRef = useRef<((delayMs?: number, grund?: string) => void) | null>(null);

  useWakeLock(state === "live" || state === "reconnecting");

  // Seans artık canlı değilse dinlenme halinde kalmanın anlamı yok —
  // otomatik döner (§2.2: "Seans biterse otomatik döner").
  useEffect(() => {
    if (state !== "live" && resting) setResting(false);
  }, [state, resting]);

  useEffect(() => {
    if (!analysers) return;
    const youBuf = new Uint8Array(analysers.you.fftSize);
    const maxBuf = new Uint8Array(analysers.max.fftSize);
    const id = window.setInterval(() => {
      const you = readRMS(analysers.you, youBuf);
      const max = readRMS(analysers.max, maxBuf);
      youSamplesRef.current.push(you);
      maxSamplesRef.current.push(max);

      if (showTalkRatio) {
        const win = talkRatioWindowRef.current;
        win.push({ you, max });
        if (win.length > 20) win.shift();
        const youSum = win.reduce((a, s) => a + s.you, 0);
        const maxSum = win.reduce((a, s) => a + s.max, 0);
        const total = youSum + maxSum;
        setTalkRatio(total > 0 ? youSum / total : null);
      }
    }, TRACE_SAMPLE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [analysers, showTalkRatio]);

  // Bug (2026-07-31, kullanıcı bildirdi): altyazı düğmesi seans sırasında
  // hiçbir etki yapmıyordu. Kök sebep: handleEvent yalnızca connect()'te
  // BİR KEZ WebSocket'e bağlanıyor (webrtc-client.ts opts.onEvent) — sonraki
  // her captionsEnabled değişimi handleEvent'in YENİ bir closure'ını yaratsa
  // da, socket zaten ESKİ closure'ı tutuyor, hiç güncellenmiyordu. Ref ile
  // her zaman güncel değeri okuyarak çözüldü — handleEvent'in kendisi hâlâ
  // bir kez bağlanıyor ama artık okuduğu değer asla bayatlamıyor.
  const captionsEnabledRef = useRef(captionsEnabled);
  useEffect(() => {
    captionsEnabledRef.current = captionsEnabled;
  }, [captionsEnabled]);

  const translateLine = useCallback((id: number) => {
    const line = captionLogRef.current.find((l) => l.id === id);
    if (!line) return;
    const sourceText = line.text.trim();
    if (!sourceText) return;
    fetch("/api/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: USER_ID, sessionId: sessionIdRef.current ?? undefined, text: sourceText, from: "fr", to: "tr" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { translation?: string } | null) => {
        if (!data?.translation) return;
        // Bu arada satıra yeni parça geldiyse eski çeviriyi yazma — yeni
        // zamanlayıcı güncel metni çevirecek.
        const current = captionLogRef.current.find((l) => l.id === id);
        if (!current || current.text.trim() !== sourceText) return;
        captionLogRef.current = captionLogRef.current.map((l) => (l.id === id ? { ...l, tr: data.translation } : l));
        setCaptionLog(captionLogRef.current);
      })
      .catch(() => {});
  }, []);

  const appendCaption = useCallback(
    (speaker: CaptionLine["speaker"], fragment: string) => {
      const log = captionLogRef.current;
      const last = log[log.length - 1];
      let id: number;
      if (last && last.speaker === speaker) {
        id = last.id;
        captionLogRef.current = [...log.slice(0, -1), { ...last, text: last.text + fragment }];
      } else {
        id = (last?.id ?? 0) + 1;
        captionLogRef.current = [...log, { id, speaker, text: fragment.trimStart() }];
      }
      setCaptionLog(captionLogRef.current);
      const timers = translateTimersRef.current;
      const prev = timers.get(id);
      if (prev) window.clearTimeout(prev);
      timers.set(
        id,
        window.setTimeout(() => {
          timers.delete(id);
          translateLine(id);
        }, TRANSLATE_DEBOUNCE_MS),
      );
    },
    [translateLine],
  );

  useEffect(() => {
    const el = captionScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [captionLog]);

  useEffect(() => {
    const timers = translateTimersRef.current;
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  // OTURUM KAYBOLMASIN (2026-10-09). Döküm yalnız AUFLEGEN'de gidiyordu; sekme kapanınca oturum «live»
  // kalıyor, döküm/not/prova sayısı kayboluyordu. (1) Dakikada bir ara kayıt (oturum bitmez).
  // (2) Sayfa kapanırken keepalive ile bitiş — tarayıcı kapansa da istek tamamlanır (gövde ≤64 KB;
  // döküm büyükse gönderilmez, sunucu ara kaydı korur).
  useEffect(() => {
    if (state !== "live") return;
    // keepalive gövdesi ≤64 KB — sınır YALNIZ kapanış isteğinde. Ara kayıt normal istek, dökümün tamamı gider
    // (önceden 55k üstünde döküm hiç gitmiyordu ve sunucu kayıtlı dökümü null ile eziyordu — gözden geçirme 2026-10-09).
    const send = (extra: Record<string, unknown>, keepalive: boolean) => {
      if (!sessionIdRef.current) return;
      const t = transcriptRef.current.trim();
      const liveSeconds = startedAtRef.current ? (Date.now() - startedAtRef.current) / 1000 : 0;
      // Sınır BAYT (64 KB keepalive gövdesi) — Türkçe/Almanca karakter çok baytlı; aşınca istek tamamen düşüyordu.
      let body = JSON.stringify({ sessionId: sessionIdRef.current, liveSeconds, liveUsage: getLiveUsage(), realtimeTranscript: t || undefined, ...extra });
      if (keepalive && new Blob([body]).size > 60_000) body = JSON.stringify({ sessionId: sessionIdRef.current, liveSeconds, liveUsage: getLiveUsage(), ...extra });
      try { void fetch(SESSION_END_URL, { method: "POST", headers: SUPABASE_FN_HEADERS, body, keepalive }); } catch { /* best effort */ }
    };
    const id = window.setInterval(() => {
      send({ checkpoint: true, unitResults: L.results, latencyLog: getLatencyLog(), ...(L.gezeigtRefs.length ? { shownRefs: L.gezeigtRefs } : {}) }, false);
      // Lernen part of the tick (soft Punkt budget, sim hint, 4-min reminder) → lib/lern-ablauf.ts minutenTick
      { const vorIdx = L.idx;
        const eff = minutenTick(L, Date.now(), startedAtRef.current, ablaufDepsRef.current());
        // A9a: the tick moved to a Prüfungsblock on an old connection → the switch note goes to the fresh connection
        const blockNote = L.idx !== vorIdx && eff.notizen.length ? eff.notizen.map((n) => n.text).join("\n") : null;
        if (blockNote && vorBlockRelayRef.current(blockNote)) eff.notizen = [];
        effekteAnwenden(eff); }
    }, 60_000);
    // persisted = sayfa geri dönebilir (bfcache) — oturumu BİTİRME, yalnız ara kayıt.
    const onHide = (e: PageTransitionEvent) => { const sr = L.gezeigtRefs.length ? { shownRefs: L.gezeigtRefs } : {}; send(e.persisted ? { checkpoint: true, unitResults: L.results, ...sr } : { endReason: "page_closed", unitResults: L.results, ...sr }, true); };
    window.addEventListener("pagehide", onHide);
    return () => { window.clearInterval(id); window.removeEventListener("pagehide", onHide); };
  }, [state]);

  // Altyazı saati: saniyede 10 kez «şimdi hangi cümle» — cümle değişince çizilir.
  useEffect(() => {
    if (!captionsEnabled || isFrench) return;
    const id = window.setInterval(() => {
      const v = composerRef.current.view(Date.now());
      setCapView((old) => (old.current === v.current && old.prev === v.prev ? old : v));
      if (v.current && stemsRef.current.length) {
        const hits = markTerms(v.current, stemsRef.current).filter((p) => p.term).map((p) => p.term!) ;
        if (hits.length) setSeenTerms((old) => {
          const add = hits.filter((h, i) => hits.findIndex((x) => x.terim === h.terim) === i && !old.some((o) => o.terim === h.terim));
          return add.length ? [...old, ...add].slice(-8) : old;
        });
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [captionsEnabled, isFrench]);

  /* 2026-11-20: the long-phase hold dropped MAX's turn — the transcript must not say he heard it (07a32c1e 2348 s / 2448 s →
     «Ich höre dich nicht»). MAX's line gets «(nicht abgespielt)»; the model gets a silent note. */
  const nichtAbgespieltOffenRef = useRef(false);
  const holdVerworfen = useCallback((turnEnde?: boolean) => {
    // the dropped turn is over (webrtc-client: turnComplete) → later MAX lines are played again
    if (turnEnde) { nichtAbgespieltOffenRef.current = false; return; }
    nichtAbgespieltOffenRef.current = true; // every MAX line of this turn is marked (his transcript may split it)
    const t = nichtAbgespieltMarkieren(transcriptRef.current);
    if (t !== null) transcriptRef.current = t;
    connectionRef.current?.sendContext?.(NICHT_ABGESPIELT_NOTIZ, false);
  }, []);
  /* 2026-12-02 (bcaed65d, 822f68a2, df4b66ea, c22893b8): the model went SILENT on an open socket — nudges did nothing, Suat hung up.
     The connection reports it (lib/voice/stumm-karar.ts: nudge unanswered for 10 s, Suat quiet) → the EXISTING urgent relay with
     reason «stumm». The carryover has his last line as «[Suat sagte]» and the new connection gets the nach_relay note at once. */
  const stummBehandeln = useCallback((_info: { versuch: number }) => {
    if (relayInFlightRef.current) return;
    if (stateRef.current !== "live") return;
    relayUrgentRef.current = true;
    relayStummRef.current = true;
    relayZeitRef.current?.cancel();
    scheduleRelayRef.current?.(0, "stumm");
  }, []);
  const stummHinweisZeigen = useCallback((aktiv: boolean) => {
    setNotice(aktiv ? STUMM_HINWEIS : (n) => (n === STUMM_HINWEIS ? null : n));
  }, []);
  const nachfrageZeigen = useCallback((aktiv: boolean) => {
    setNotice(aktiv ? (n) => n ?? NACHFRAGE_HINWEIS : (n) => (n === NACHFRAGE_HINWEIS ? null : n));
  }, []);
  const handleEvent = useCallback((event: NormalizedEvent) => {
    if (event.t === "user_transcript_final") {
      // Konuşmacı etiketi: session-end'in analiz geçişi (özet/hata/açık
      // döngü çıkarımı) kimin ne dediğini ayırt edebilsin (kullanıcı kararı
      // 2026-07-30 — gerçek episodic hafıza + hata takibi).
      transcriptRef.current = anTranskript(transcriptRef.current, "Suat", event.text);
      maxTurnRohRef.current = ""; // dalga3: his line starts → MAX's next words are a new turn (regieZeileBereinigen's region starts here too)
      if (pruefZeitRef.current && uhrRef.current.phase === "warten" && event.text.trim()) ersteAntwortRef.current = true;
      // Kapanış beklerken/geri sayımda gerçekten konuşursa (≥4 kelime) kapanış iptal — devam etmek istiyor.
      // 2026-10-20: «Ja, ich bin bereit. Danke, Max.» kapanışı iptal ediyordu (febe2bef) — veda/teşekkür/onay iptal etmez.
      const veda = /^\W*(ja|ok(ay)?|gut|super|alles klar|gerne?|danke|vielen dank|merci|tschüss|ciao|bis (dann|morgen|bald|zum nächsten mal)|ich bin bereit|bin bereit|mach(en wir)? (das|so)|teşekkür|sağ ?ol)\b[\w\s,.!?]*$/i.test(event.text.trim()) && event.text.split(/\s+/).filter(Boolean).length <= 12 && !/\?|\b(aber|frage|was|wie|warum|wieso|moment|noch eine?)\b/i.test(event.text);
      if (abschlussRef.current && !veda && event.text.split(/\s+/).filter(Boolean).length >= 4) { abschlussAbbrechen(); transcriptRef.current += "\n[Bildschirm: Abschluss abgebrochen — er spricht weiter]"; }
      // Langantwort word count, «weiter» wish, «nicht verstanden» detection → lib/lern-ablauf.ts userText
      { const eff = userText(L, event.text, Date.now());
      /* DALGA 5 phase 3 (K4): weak answer → short note BEFORE MAX answers. His transcript arrives in chunks: wait VORAB_RUHE_MS of quiet;
         if MAX has not started by then, the note goes out (marker = measurable). */
      if (L.regeln.dalga5 && examFachRef.current) {
        if (vorabTimerRef.current) clearTimeout(vorabTimerRef.current);
        vorabTimerRef.current = setTimeout(() => {
          const vn = vorabNotiz(L, Date.now());
          if (vn) { transcriptRef.current += "\n[Bildschirm: Vorab-Hinweis — schwache Antwort]"; connectionRef.current?.sendContext?.(vn, false); }
          const bv = blockVorabNotiz(L, Date.now()); // phase 4: block full (question + Langantwort + 2 follow-ups) → close note before MAX's next turn
          if (bv) { transcriptRef.current += "\n[Bildschirm: Prüfungsblock vollständig — Abschluss]"; connectionRef.current?.sendContext?.(bv, false); }
        }, VORAB_RUHE_MS);
      }
        effekteAnwenden({ marken: eff.marken, notizen: eff.notizen });
        const idx = eff.weiterNachfassIdx;
        // Model aracı çağırmazsa 12 sn sonra bir kez daha, bu sefer tur tetikleyerek
        if (idx !== undefined) setTimeout(() => { if (L.idx === idx && L.weiterWunsch === idx) connectionRef.current?.sendContext?.("(Regie-Notiz, nicht vorlesen: Er wollte weiter. Ruf JETZT punkt_abschliessen mit status «unsicher» auf und mach mit dem nächsten Punkt weiter.)", true); }, 12_000); }
      // Başka konudan soru: aktif Punkt metninde geçmeyen bir isim + soru kalıbı → önce material_abrufen.
      // Yalnız Lernen (lernplan var): Prüfung'da jüri ders anlatmaz — öğrencinin «Meinen Sie …?» sorusu bakma notu doğurmamalı.
      if (examFachRef.current && L.plan.length && FRAGE_RE.test(L.userTurnText) && (!frageRef.current || Date.now() - frageRef.current.at > 15_000)) {
        const cur = L.plan[L.idx];
        const bekannt = (cur?.text ?? "").toLowerCase();
        // Yalnız SORU cümlelerine bakılır; «was ist (ein) X» kalıbındaki X önce gelir. Kısa terimler (Ion, ATP, pH) dahil.
        const saetze = L.userTurnText.split(/(?<=[.!?])\s+/).filter((x) => FRAGE_RE.test(x));
        const gezielt = saetze.flatMap((x) => [...x.matchAll(/\b(?:was (?:ist|sind|bedeutet|heisst|heißt)|was versteht man unter|wie funktioniert)\s+(?:eigentlich\s+|denn\s+|genau\s+)*(?:(?:ein|eine|einen|der|die|das|den)\s+)?([\p{L}][\p{L}-]+)/giu)].map((m) => m[1]));
        const nomen = saetze.flatMap((x) => [...x.matchAll(/(?<=\s)(\p{Lu}[\p{L}-]+|[A-Z]{2,5}|p[A-Z])\b/gu)].map((m) => m[1]));
        const kandidaten = [...gezielt, ...nomen]
          .filter((w) => w.length >= 2 && !FRAGE_STOP.has(w.toLowerCase()) && !bekannt.includes(w.toLowerCase().slice(0, Math.max(3, w.length - 2))));
        const begriffe = [...new Set(kandidaten)].slice(0, 3);
        if (begriffe.length) {
          frageRef.current = { begriffe, at: Date.now(), zweiterHinweis: false };
          transcriptRef.current += `\n[Bildschirm: Frage ausserhalb des Punkts — ${begriffe.join(", ")}]`;
          connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: Er fragt nach «${begriffe.join("», «")}» — das steht NICHT im aktuellen Punkt. Ruf ZUERST material_abrufen mit «${begriffe[0]}» auf und antworte aus dem WÖRTLICHEN Lernheft-Text, nicht aus dem Gedächtnis. Danach zurück zum aktuellen Punkt.)`);
        }
      }
      /* SPRACHERKENNUNG (2026-10-20, febe2bef: Almanca cevabı Portekizce yazıldı, MAX «Soweit schon mal gut» dedi; Prüfer ve
         notlama dökümü okuyor). Almanca anlatılan derste ≥10 kelimelik turda hiç Almanca işlev kelimesi yoksa: dökümde işaret
         + MAX'a not. (Live API'de giriş dökümü için dil seçme alanı doğrulanmadı — o yüzden tespit.) */
      if (examFachRef.current && examFachRef.current !== "englisch" && examFachRef.current !== "franzoesisch") {
        const tur = L.userTurns + (L.sonSprecher !== "user" ? 1 : 0);
        const w = L.userTurnText.toLowerCase().match(/[\p{L}]+/gu) ?? [];
        const DE = /^(der|die|das|den|dem|des|und|ist|sind|ein|eine|einen|nicht|ich|es|zu|mit|von|wird|werden|man|auch|also|dass|wenn|bei|aus|für|auf|im|in|zwei|wasser|sie|er|wir)$/;
        // Yalnız YABANCI DİL KANITI varsa (Roman dili işlev kelimesi ≥2 ya da ã/õ/ç/ñ): Almanca isim listesi işaretlenmez.
        const ROM = /^(o|os|as|é|um|uma|para|que|do|da|dos|não|el|los|las|es|y|por|una|con|il|le|les|et|est|une|des)$/;
        const fremd = w.filter((x) => ROM.test(x)).length >= 2 || /[ãõçñ]/.test(L.userTurnText);
        if (w.length >= 10 && !w.some((x) => DE.test(x)) && fremd && asrGemeldetRef.current !== tur) {
          asrGemeldetRef.current = tur;
          transcriptRef.current += "\n[Bildschirm: Spracherkennung unsicher — der letzte Beitrag wurde nicht als Deutsch erkannt]";
          connectionRef.current?.sendContext?.("(Regie-Notiz, nicht vorlesen: Die Spracherkennung hat seinen letzten Beitrag NICHT als Deutsch erkannt. Hast du ihn akustisch sicher verstanden, mach normal weiter; sonst bitte ihn kurz, es noch einmal zu sagen. Nichts bestätigen, was du nicht sicher gehört hast.)", false);
        }
      }
      /* DALGA 5 (900321ea): MAX replayed a 58–63-word block of his own word for word (from the relay carryover) three times; the
         question check below sees only questions. Whole-turn check → marker (note only with WOERTLICH_NOTIZ) (relay-devir.ts §5). */
      if (L.sonSprecher === "max" && L.plan.length && WOERTLICH_PRUEFEN) {
        const ww = letzterMaxTurnWoertlich(transcriptRef.current);
        if (ww) {
          transcriptRef.current += `\n[Bildschirm: wörtliche Wiederholung — ${ww.n} Wörter]`;
          if (WOERTLICH_NOTIZ) connectionRef.current?.sendContext?.(woertlichNotiz(ww.n, ww.text), false);
        }
      }
      /* DALGA 5 phase 2 (K4): praise ANYWHERE in MAX's finished turn after a weak answer of his (LOB_ANFANG below only sees the first
         words; 900321ea «Du hast … super beschrieben», «… also gut verstanden»). Shares the 45-s cooldown with the start-of-turn check. */
      if (L.sonSprecher === "max" && L.plan.length && L.regeln.dalga5 && examFachRef.current && Date.now() - lobNotAtRef.current > 45_000) {
        const ln = lobNachSchwach(maxVolltextRef.current, L.letzteUserAntwort ?? "");
        if (ln) { lobNotAtRef.current = Date.now(); transcriptRef.current += `\n[Bildschirm: Lob nach schwacher Antwort]`; connectionRef.current?.sendContext?.(ln, false); }
      }
      if (L.sonSprecher === "max" && L.plan.length) {
        for (const satz of maxTurnTextRef.current.split(/(?<=[.!?])\s+/).filter((x) => x.trim().endsWith("?") || /\b(erklär(?:e|en|st)?|fass\w*\b.*zusammen|nenn\w*|beschreib\w*|stell dir vor)\b/i.test(x))) {
          const w = frageWorte(satz);
          if (w.size < 3 || satz.split(/\s+/).length < 6) continue; // kısa takip soruları («Und warum?») sayılmaz
          const wF = frageWorteFrueher(satz);
          const alt = punktFragenRef.current.find((f) => (f.frueher ? gleicheFrage(wF, f.w) : gleicheFrageImGespraech(w, f.w)));
          if (!alt) { punktFragenRef.current.push({ w, n: 1, gemeldet: false }); continue; }
          alt.n += 1;
          if (alt.frueher && !alt.gemeldet) {
            alt.gemeldet = true;
            transcriptRef.current += `\n[Bildschirm: Frage aus einer früheren Sitzung — Wiederholungsstopp]`;
            if (L.regeln.wiederholungSofort) connectionRef.current?.sendContext?.(fruehFrageSofortNotiz(satz), true); // round 2: replace it at once
            else connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: Diese Frage («${satz.slice(0, 80)}») hattet ihr schon in einer FRÜHEREN Sitzung. Lass sie ihn kurz beantworten, aber stell sie nie wieder; die nächste Frage zu diesem Begriff kommt eine Stufe höher (Anwendung, Prüfung — FRAGENLEITER im Punkt), nicht dieselbe in anderen Worten.)`, false);
          } else if (wiederholungStufe(alt.n, L.regeln.wiederholungFrueh) !== "keine") { // D5 (DALGA 1b): from the FIRST repeat
            alt.gemeldet = true;
            transcriptRef.current += `\n[Bildschirm: gleiche Frage ${alt.n}× — Wiederholungsstopp]`;
            // 2026-10-27 (uzh-a4 ölçümü, en-gram-01: uyarı 15× çıktı, MAX yine sordu): 4. tekrardan itibaren sert not + bu Punkt'ta
            // «unsicher» kapanışı en-az-cevap kapısından muaf (aksi halde kapı «Noch nicht aufgeben» der, döngü sürer).
            const stufe = wiederholungStufe(alt.n, L.regeln.wiederholungFrueh) as "notiz" | "stopp";
            wiederholungGemeldet(L, stufe); // DALGA 5 (c): stoppPunkt as before + the Punkt may now close «unsicher» (lern-ablauf gate)
            connectionRef.current?.sendContext?.(wiederholungNotiz(stufe, alt.n, satz, L.regeln.wiederholungFrueh), false);
          } else if (alt.frueher && alt.gemeldet && alt.n >= 2) {
            // Eski oturum sorusu uyarıdan sonra YİNE soruldu (ilk uyarı ekranda yazıyordu, MAX uymadı).
            transcriptRef.current += `\n[Bildschirm: Frage aus einer früheren Sitzung nochmals — Wiederholungsstopp]`;
            connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: Du hast schon wieder eine Frage gestellt, die in einer früheren Sitzung dran war («${satz.slice(0, 80)}»). Wechsle JETZT zu einer Frage anderer Struktur auf höherer Stufe.)`, false);
          }
        }
      }
      // Prüfungs-Regie: MAX's turn is complete when the first chunk of his answer arrives → ONE short note before MAX answers again
      if (regieRef.current && uhrRef.current.phase === "pruefung" && maxVolltextRef.current.trim()) {
        const rn = regieMaxTurn(regieRef.current, maxVolltextRef.current, (Date.now() - uhrRef.current.startAt) / 60_000);
        if (rn) { if (rn.marker) transcriptRef.current += rn.marker; connectionRef.current?.sendContext?.(rn.text, rn.respond); }
      }
      // dalga2.1: the model wrote frage_bewerten into its speech instead of calling it (MAX-SIM 8.5 % of sessions, then every verdict) → keep the verdicts
      if (frageBewertenAktivRef.current && /frage_bewerten/i.test(maxVolltextRef.current)) {
        for (const b of textBewertungen(maxVolltextRef.current)) { frageBewerten(b, true); transcriptRef.current += "\n[Bildschirm: Urteil aus Text übernommen — Werkzeug nicht aufgerufen]"; }
      }
      maxTurnTextRef.current = ""; // Suat konuştu: MAX'ın yeni turu başlıyor
      maxVolltextRef.current = "";
      if (L.sonSprecher !== "user") antwortStandRef.current = { frage: L.maxTurnVoll, punkt: L.plan[L.idx] }; // question and Punkt as he answers — a tool call may move on before MAX speaks
      if (userTurnEnde(L)) composerRef.current.schliesseSatz(); // döküm parça parça gelir: yeni TUR yalnız MAX'tan sonra
      turnLogRef.current.push({ speaker: "user", text: event.text, ts: event.ts });
      if (isFrench) appendCaption("user", event.text);
      // Kendi sözlerin tek satırda birikir (kelime kelime değil); Max konuşmaya başlayınca yeni satır.
      else setUserLine((u) => (u && Date.now() - u.at < 4000 ? { text: (u.text + " " + event.text).replace(/\s+/g, " "), at: Date.now() } : { text: event.text.trim(), at: Date.now() }));
    }
    if (event.t === "assistant_transcript_final") {
      // word count, correction at turn start, A5 «mit Hilfe» (Vorwegnahme), speaker = max (lib/lern-ablauf.ts)
      if (L.sonSprecher === "user" && antwortStandRef.current) { const a = antwortStandRef.current; antwortStandRef.current = null; antwortPruefenRef.current(a.frage, L.userTurnText.trim(), a.punkt); }
      const maxEff = maxText(L, event.text, Date.now()); // phase 5: the time of MAX's chunk guards the pre-notes
      for (const n of maxEff.notizen) connectionRef.current?.sendContext?.(n.text, n.respond);
      if (L.karte === null) setKarte((k) => (k === null ? k : null)); // he read the card aloud, MAX goes on → card goes
      // 2026-10-20 (febe2bef): «sitzung_abschliessen zusammenfassung: …» SESLİ okundu, Suat «ich höre dich nichts mehr» dedi.
      if (WERKZEUG_LAUT.test(event.text)) {
        transcriptRef.current += "\n[Bildschirm: Werkzeugname laut vorgelesen]";
        connectionRef.current?.sendContext?.("(Regie-Notiz, nicht vorlesen: Du hast eben einen Werkzeugaufruf LAUT vorgelesen — er hat das gehört. Sag kurz «Entschuldigung, das war ein technischer Fehler» und mach genau dort weiter, wo ihr wart. Werkzeuge rufst du NUR als Werkzeug auf, nie als gesprochenen Text.)", false);
      }
      if (examFachRef.current) {
        const anfang = L.maxTurnAnfang;
        // Övgü: her MAX turu bir kez, başı ≥12 karakter olunca değerlendirilir.
        if (anfang.length >= 12 && lobTurRef.current !== L.userTurns) {
          lobTurRef.current = L.userTurns;
          const z = lobSayacRef.current; z.turlar += 1;
          if (LOB_ANFANG.test(anfang)) {
            z.lob += 1;
            const letzte = L.userTurnText.trim();
            const schwach = letzte.split(/\s+/).filter(Boolean).length < 8 || NICHT_VERSTANDEN.test(letzte) || /\?\s*$/.test(letzte);
            const zuOft = z.turlar >= 4 && z.lob / z.turlar > 0.25;
            if ((schwach || KORREKTUR_ABER.test(anfang.slice(0, 240)) || zuOft) && Date.now() - lobNotAtRef.current > 45_000) {
              lobNotAtRef.current = Date.now();
              transcriptRef.current += `\n[Bildschirm: Lob-Hinweis]`;
              connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: Du hast gerade mit Lob angefangen («${anfang.slice(0, 40).trim()}…»). LOB NUR FÜR EINE VOLLSTÄNDIGE, RICHTIGE ANTWORT IN GANZEN SÄTZEN. Fang deine nächsten Antworten NEUTRAL an — «Okay.», «Gut, weiter:», «Mhm — und …?» — und sag sachlich, was fehlt oder falsch ist.)`);
            }
          }
        }
        // Soru hafızadan cevaplanıyor: MAX ~25 kelime konuştu ve sorudan beri material_abrufen yok → ikinci, daha kesin not.
        const f = frageRef.current;
        if (f && !f.zweiterHinweis && materialAtRef.current < f.at && L.maxTurWoerter >= 25) {
          f.zweiterHinweis = true;
          connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: Du hast eben aus dem Gedächtnis geantwortet. Ruf JETZT material_abrufen mit «${f.begriffe[0]}» auf und korrigiere oder ergänze danach in einem Satz, falls der Lernheft-Text etwas anderes oder mehr sagt.)`);
        }
      }
      transcriptRef.current = anTranskript(transcriptRef.current, "Max", event.text);
      if (nichtAbgespieltOffenRef.current) { const t = nichtAbgespieltMarkieren(transcriptRef.current); if (t !== null) transcriptRef.current = t; }
      // dalga3: spoken Regie text («Regie-Notiz: Er schweigt. Sag …») leaves the transcript (and so the relay carryover) — raw stays in turnLog; no note to the model
      maxTurnRohRef.current += event.text;
      { const t = regieZeileBereinigen(transcriptRef.current, maxTurnRohRef.current); if (t !== null) transcriptRef.current = t; }
      for (const m of maxEff.marken) transcriptRef.current += m;
      turnLogRef.current.push({ speaker: "max", text: event.text, ts: event.ts });
      // Parça artık HEMEN geliyor, sesinin başlama anıyla (playAt) — gösterim zamanını altyazı belirler.
      const playAt = event.playAt ?? Date.now();
      if (isFrench) {
        const wait = playAt - Date.now();
        if (wait > 50) window.setTimeout(() => appendCaption("max", event.text), wait);
        else appendCaption("max", event.text);
      } else composerRef.current.add(event.text, playAt, event.msPerChar ?? 0);
      // Ekran yönetimli Lernen: MAX «Punkt X sitzt» dedi ama aracı çağırmadıysa — hemen not (kendi başına ilerlemesin)
      // Döküm 2–5 kelimelik parçalar halinde geliyor — «Punkt 1» ile «sitzt» aynı parçaya hiç düşmüyordu
      // (e2e 2026-10-09: 3 kendi kendine «sitzt», 0 not). Bu yüzden turun BİRİKMİŞ metnine bakılır.
      maxTurnTextRef.current = (maxTurnTextRef.current + event.text).slice(-400);
      // Soru kutusu: uzun (>25 kelime) ya da çok parçalı soru ekranda numaralı kalır; yeni (kısa) soru gelince kalkar.
      maxVolltextRef.current += event.text;
      { const t = frageTeile(ohneRegieText(maxVolltextRef.current, { laufend: true }).text); // dalga3: no Regie text in the question box
        if (t) setFrageBox((o) => (o && o.join("\n") === t.join("\n") ? o : t));
        else if (maxVolltextRef.current.includes("?")) setFrageBox(null); }
      // İkinci işaret: MAX ekrandakinden BAŞKA bir punkt numarası söylüyor (kendi sayıyor).
      const genannt = [...maxTurnTextRef.current.matchAll(/Punkt\s+(\d+)/gi)].map((m) => Number(m[1]));
      const aktNr = L.plan[L.idx]?.nr;
      const fremd = aktNr != null && genannt.some((n) => n > aktNr); // yalnız İLERİ sayma; geriye atıf («wie bei Punkt 1») değil
      if (L.plan.length && (fremd || /Punkt\s+\d+\s+(sitzt|ist noch unsicher)|sitzt\s+Punkt\s+\d+|damit sitzt/i.test(maxTurnTextRef.current)) && Date.now() - L.lastToolAt > 20_000) {
        maxTurnTextRef.current = "";
        const cur = L.plan[L.idx];
        if (cur) connectionRef.current?.sendContext?.(`(Regie-Notiz, nicht vorlesen: Ruf JETZT punkt_abschliessen auf. Erst die Antwort enthält den nächsten Punkt — zähle nicht selbst weiter. Aktuell ist Punkt ${cur.nr}: ${cur.titel}.)`, false);
        L.lastToolAt = Date.now(); // en az 20 sn arayla (önceden −15 sn → 5 sn'de bir tekrar edebiliyordu)
      }
    }
    if (event.t === "error" && event.code === "going_away") {
      // Gemini "bu bağlantıyı birazdan kapatıyorum" diyor. Bu bir HATA
      // DEĞİL, planlı kapanış habercisi — seansı bitirmek yerine devri
      // hemen tetikliyoruz (önceden PROVIDER_ERROR'a düşüp seansı
      // öldürüyordu).
      if (relayInFlightRef.current) return; // zaten devrediliyor
      relayUrgentRef.current = true;
      relayZeitRef.current?.cancel();
      scheduleRelayRef.current?.(0, "going_away");
      return;
    }
    if (event.t === "error" && (event.code === "socket_closed" || event.code === "socket_error")) {
      // Kök neden (2026-09-04, kullanıcı bildirdi — "4. dakikada birden
      // durdu"): soket beklenmedik şekilde kapandığında istemci HİÇ
      // yeniden bağlanmıyordu — doğrudan PROVIDER_ERROR'a düşüp seansı
      // öldürüyor, ekranda da hiçbir şey yazmıyordu. Kullanıcı Max'ın
      // sustuğunu görüyor, sebebini göremiyor.
      //
      // Oysa devir (relay) makinesi TAM BUNU yapabiliyor: yeni bir
      // bağlantı açıp sohbeti kaldığı yerden sürdürüyor (goAway dalı
      // zaten böyle çalışıyor). Anormal kapanış artık aynı yola giriyor;
      // devir de başarısız olursa scheduleRelay kendi retry'ını yapıyor
      // ve orada PROVIDER_ERROR'a düşülüyor.
      if (stateRef.current !== "live" && stateRef.current !== "reconnecting") {
        dispatch({ type: "PROVIDER_ERROR" });
        return;
      }
      if (relayInFlightRef.current) return;
      const atSec = startedAtRef.current ? Math.round((Date.now() - startedAtRef.current) / 1000) : 0;
      captureEvent(USER_ID, "connection_dropped", { at_sec: atSec, recovered: false });
      relayUrgentRef.current = true;
      relayZeitRef.current?.cancel();
      scheduleRelayRef.current?.(0, "socket_closed");
      return;
    }
    if (event.t === "error" && event.code === "quota_exhausted" && keyTierRef.current !== "paid" && wunschTierRef.current === keyTierRef.current
        && (stateRef.current === "live" || stateRef.current === "reconnecting") && !relayInFlightRef.current) {
      blockTier(keyTierRef.current, String((event as { message?: string }).message ?? "")); wunschTierRef.current = naechsterTier(keyTierRef.current);
      tierLog(sessionIdRef.current, keyTierRef.current, wunschTierRef.current, String((event as { message?: string }).message ?? ""), startedAtRef.current);
      // Kurulumda ret (MAX henüz konuşmadı): devir değil, AYNI oturumla sıradaki yuvada TAZE başlangıç (açılış talimatı gider)
      if (!/\nMax: /.test(transcriptRef.current) && setupRetryRef.current < 2 && sessionIdRef.current) { setupRetryRef.current += 1; void connectRef.current?.(wunschTierRef.current); return; }
      transcriptRef.current += `\n[Bildschirm: kostenloses Kontingent (${keyTierRef.current}) erschöpft — weiter mit ${wunschTierRef.current}]`;
      relayUrgentRef.current = true;
      relayZeitRef.current?.cancel();
      scheduleRelayRef.current?.(0, "quota");
      return;
    }
    if (event.t === "error" && event.code === "quota_exhausted") {
      // Kök neden (2026-09-03, kullanıcı bildirdi — "Max çalışmıyor,
      // sohbet edemiyorum"): Gemini Live'ın günlük ücretsiz kotası dolunca
      // bağlantı sessizce ölüyordu ve ekranda HİÇBİR ŞEY yazmıyordu —
      // kullanıcı uygulamanın bozulduğunu sandı. webrtc-client artık bu
      // durumu ayrı bir kod olarak bildiriyor ve quota_events'e yazıyor,
      // böylece BİR SONRAKİ arama otomatik olarak ekonomik moda düşüyor.
      // 2026-10-10: ön ödemeli KREDİ bitti (402/1011 «prepayment credits are depleted») günlük kota değil — yarın
      // kendiliğinden düzelmez, ekonomik mod da aynı anahtarla çalışır. Ekran bunu açıkça söyler.
      const kredi = /prepayment|credits? (are )?depleted|billing/i.test(String((event as { message?: string }).message ?? ""));
      // 2026-11-22 (uyum denetimi): ücretsiz-1 projesi «prepayment» veriyor (billing açık, kredi yok) — ücretsiz katmanda kredi hatası da
      // SIRADAKİ yuvaya geçer (free → free2 → paid); yalnız ücretli anahtar da kredi hatası verirse durup uyarır. Ölçüm: free2 setupComplete.
      if (keyTierRef.current !== "paid") {
        blockTier(keyTierRef.current, String((event as { message?: string }).message ?? "")); wunschTierRef.current = naechsterTier(keyTierRef.current); captureEvent(USER_ID, "quota_exhausted", { at_sec: 0 });
        tierLog(sessionIdRef.current, keyTierRef.current, wunschTierRef.current, String((event as { message?: string }).message ?? ""), startedAtRef.current);
        if (setupRetryRef.current < 2 && sessionIdRef.current) { setupRetryRef.current += 1; void connectRef.current?.(wunschTierRef.current); return; } // aynı oturum, sıradaki yuva
        setNotice("Ücretsiz kota doldu — tekrar ara, Max ücretli anahtarla devam eder."); dispatch({ type: "PROVIDER_ERROR" }); return;
      }
      setNotice(kredi
        ? "Gemini kredisi bitti — Max şu an çalışamaz. AI Studio → Billing'den kredi yükle (ai.studio/projects); yükleyince hemen düzelir."
        : "Gemini'nin günlük ücretsiz kotası doldu. Kapat ve tekrar ara — Max ekonomik modda devam eder.");
      captureEvent(USER_ID, "quota_exhausted", { at_sec: startedAtRef.current ? Math.round((Date.now() - startedAtRef.current) / 1000) : 0 });
      dispatch({ type: "PROVIDER_ERROR" });
      return;
    }
    if (event.t === "error") {
      // §7.3 "connection_dropped" — recovered:false burada (relay/yeniden
      // bağlanma sonucu henüz bilinmiyor; bir sonraki başarılı relay_performed
      // olayı PostHog'da ayrı bir sinyal olarak zaten akıyor, ikisinin
      // korelasyonu şimdilik göstergede elle yapılabilir, otomatik
      // "recovered:true" güncellemesi bu turun kapsamı dışı).
      const atSec = startedAtRef.current ? Math.round((Date.now() - startedAtRef.current) / 1000) : 0;
      captureEvent(USER_ID, "connection_dropped", { at_sec: atSec, recovered: false });
      // Kullanıcı bildirdi (2026-09-04): "birden durdu, problem ne
      // bilmiyorum." Seans ölürken ekranda hiçbir şey yazmıyordu. Sessizlik
      // artık her zaman bir sebeple birlikte geliyor.
      setNotice(`Bağlantı koptu (${event.code}). Kapat ve tekrar ara.`);
      dispatch({ type: "PROVIDER_ERROR" });
    }
  }, []);

  const endSession = useCallback(
    async (endReason: string) => {
      abschlussAbbrechen();
      dispatch({ type: "USER_HANGUP" });
      recorderRef.current?.stop();
      connectionRef.current?.close();
      tier0Ref.current?.stop();
      relayZeitRef.current?.cancel();
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      localStreamRef.current?.getTracks().forEach((t) => t.stop());

      const liveSeconds = startedAtRef.current ? (Date.now() - startedAtRef.current) / 1000 : 0;
      // §7.3/§7.4 "talk_ratio_bucket"/"Konuşma payı" — tüm seansın gerçek RMS
      // örneklerinden (ghost İz için zaten toplanan youSamplesRef/
      // maxSamplesRef, showTalkRatio ayarından bağımsız, kapalıyken de dolu).
      const youTotal = youSamplesRef.current.reduce((a, b) => a + b, 0);
      const maxTotal = maxSamplesRef.current.reduce((a, b) => a + b, 0);
      const totalRms = youTotal + maxTotal;
      const talkRatioPct = totalRms > 0 ? (youTotal / totalRms) * 100 : undefined;

      // §7.3 — <60sn kapatma "abandoned" sayılır (/call/done'daki tooShort
      // eşiğiyle AYNI kavram değil — bu daha kısa, "hiç başlamadı" eşiği).
      if (liveSeconds < 60) {
        captureEvent(USER_ID, "session_abandoned", { duration_sec: Math.round(liveSeconds) });
      } else {
        captureEvent(USER_ID, "session_ended", { duration_sec: Math.round(liveSeconds), end_reason: endReason });
        if (talkRatioPct !== undefined) {
          const bucket = talkRatioPct < 45 ? "<45" : talkRatioPct < 55 ? "45-55" : talkRatioPct < 75 ? "55-75" : ">75";
          captureEvent(USER_ID, "talk_ratio_bucket", { bucket });
        }
      }
      // En az birkaç örnek yoksa gönderme — anlamsız/gürültü-tek-nokta bir
      // "ghost" göstermektense hiç göstermemek daha dürüst (§8.8).
      const traceSamples =
        youSamplesRef.current.length >= 4
          ? {
              you: downsample(youSamplesRef.current, TRACE_SAMPLE_TARGET_LEN),
              max: downsample(maxSamplesRef.current, TRACE_SAMPLE_TARGET_LEN),
            }
          : undefined;

      if (sessionIdRef.current) {
        try {
          await fetch(SESSION_END_URL, {
            method: "POST",
            headers: SUPABASE_FN_HEADERS,
            body: JSON.stringify({
              sessionId: sessionIdRef.current,
              liveSeconds,
              liveUsage: getLiveUsage(),
              endReason,
              traceSamples,
              realtimeTranscript: transcriptRef.current.trim() || undefined,
              unitResults: L.results.length ? L.results : undefined,
              // DALGA 1 · D7: refs of the real questions shown today (block history even when the block never closed)
              shownRefs: L.gezeigtRefs.length ? L.gezeigtRefs : undefined,
              turnLog: turnLogRef.current.length > 0 ? turnLogRef.current : undefined,
              latencyLog: getLatencyLog(),
              recordingStartedAtMs: recordingStartedAtMsRef.current || undefined,
              talkRatioPct,
              relayStats:
                relaySeqRef.current > 0
                  ? { attempted: relaySeqRef.current, succeeded: relaySucceededRef.current }
                  : undefined,
            }),
          });
        } catch {
          // Best-effort — kısmi seans da kaydedilmeye çalışıldı, network
          // hatası kullanıcıyı bloklamaz (§19).
        }
      }
      dispatch({ type: "UPLOAD_DONE" });
      dispatch({ type: "PROCESSING_DONE" });
      // §5.3 — kapatma direkt ana ekrana değil, sayım ekranına gider.
      router.push(sessionIdRef.current ? `/call/done?session=${sessionIdRef.current}` : "/");
    },
    [router, abschlussAbbrechen],
  );
  endSessionRef.current = endSession;

  const scheduleRelay = useCallback(
    (delayMs: number = CONNECTION_BUDGET_MS, grund: string = "budget") => {
      relayRemainingMsRef.current = delayMs;
      relayZeitRef.current?.arm(delayMs, () => { void (async () => {
        logLatency("relay_grund", -1, grund); // 2026-11-24: who armed this relay (79c5e4d8: the 28.2-min relay had no visible cause)
        if (!connectionRef.current || !providerRef.current || !localStreamRef.current || !sessionIdRef.current) return;
        const previous = connectionRef.current;
        relaySeqRef.current += 1;
        relayInFlightRef.current = true;
        const next = await relaySession(
          providerRef.current,
          previous,
          {
            userId: USER_ID,
            sessionId: sessionIdRef.current,
            modelId: modelIdRef.current,
            localStream: localStreamRef.current,
            onEvent: handleEvent,
            onShowVisual: showVisual,
            onPunktAbschliessen: L.plan.length ? punktAbschliessen : undefined,
            onFrageBewerten: (frageBewertenAktivRef.current = !!(examFachRef.current && !L.plan.length)) ? frageBewerten : undefined,
            onZeitStarten: ZEIT_KINDS.has(examKindRef.current ?? "") || pruefZeitRef.current ? zeitStarten : undefined,
            onSitzungAbschliessen: examFachRef.current ? sitzungAbschliessen : undefined,
            compressHistory: (KOMPRESYON_ACIK || kompV2Ref.current) && Boolean(examFachRef.current),
            compressionTokens: kompV2Ref.current ? KOMP_V2 : undefined,
            onPromptTokens: kompV2Ref.current ? kontextWaechter : undefined,
            liveModel: liveModelRef.current ?? undefined,
            keyTierWunsch: () => wunschTierRef.current,
            onRecherche: recherche,
            regieSuffix: examFachRef.current ? REGIE_SPRACHE[examFachRef.current] : undefined,
            examFach: examFachRef.current,
            // 2026-12-04: devirden sonra da ilk bağlantıyla AYNI eşik (Suat 2026-10-30 «düşünürken bölünüyor» → Lernen 2000; devir yolu 1200 kalmıştı)
            silenceMs: examFachRef.current ? (examKindRef.current === "lernen" ? 2000 : 2200) : undefined,
            longPhase,
            onHoldVerworfen: holdVerworfen,
            onStumm: stummBehandeln,
            onStummHinweis: stummHinweisZeigen,
            onNachfrage: nachfrageZeigen,
            stummTest: typeof window !== "undefined" && new URLSearchParams(window.location.search).get("stummtest") === "1",
            onKeyTier: (t) => { keyTierRef.current = t; },
            onMaterialAbrufen: examFachRef.current ? async (begriff: string, teil?: number) => {
              materialAtRef.current = Date.now();
              transcriptRef.current += `\n[Bildschirm: Lernheft nachgeschlagen — ${begriff}]`;
              const r = await fetch(`/api/exam/material?q=${encodeURIComponent(begriff)}&subject=${encodeURIComponent(examFachRef.current ?? "")}${teil && teil > 1 ? `&teil=${teil}` : ""}`);
              return ((await r.json()) as { text?: string }).text ?? "";
            } : undefined,
            // dalga3: a relay in the middle of MAX's turn hands over the turn so far without a half-spoken Regie note
            getTranscriptSoFar: () => regieZeileBereinigen(transcriptRef.current, maxTurnRohRef.current, { laufend: true }) ?? transcriptRef.current,
            relayFragen: L.regeln.wiederholungFrueh,
            sessionStartUrl: SESSION_START_URL,
          },
          relayStummRef.current ? STUMM_GRENZE_WARTE_MS : relayUrgentRef.current ? URGENT_BOUNDARY_WAIT_MS : undefined,
        );
        relayUrgentRef.current = false;
        relayStummRef.current = false;
        // relaySession() devir başarısızsa AYNI (eski) bağlantıyı döner —
        // §7.3 "relay_performed" başarı sinyali bu kimlik karşılaştırmasıyla.
        relayInFlightRef.current = false;
        const relaySucceeded = next !== previous;
        if (relaySucceeded) relaySucceededRef.current += 1;
        captureEvent(USER_ID, "relay_performed", { seq: relaySeqRef.current, success: relaySucceeded });
        connectionRef.current = next;
        // v2 (yalnız ?komp=2): yeni bağlantıda Punkt talimatı yok (carryover yalnız dökümün sonu) → hemen yeniden gönder
        if (relaySucceeded && kompV2Ref.current && L.plan.length) { ptLastRef.current = 0; ptResentRef.current = false; setTimeout(() => kompResendRef.current("nach Devir"), 300); }
        setAnalysers(next.analysers);
        // Sessiz faz sürüyorsa yeni bağlantının gözcüsü de beklesin
        if (zeitHoldUntilRef.current > Date.now()) next.holdIdle?.(zeitHoldUntilRef.current - Date.now());
        // Devirden sonra yeni bağlantıya kalınan birim (modeli konuşturmadan bağlam notu)
        if (relaySucceeded) gesendetRef.current = new Set(); // yeni bağlantının geçmişinde punkt kuralları yok
        if (relaySucceeded) verbindungSeitRef.current = Date.now();
        const blockText = blockNachRelayRef.current; blockNachRelayRef.current = null;
        if (blockText) {
          // A9a: the pre-block relay — the block starts now (on the new connection; if the relay failed, on the old one)
          if (relaySucceeded && L.plan[L.idx]) punktRegistrieren(L.plan[L.idx].text, true);
          const sg = relaySucceeded && L.regeln.wiederholungFrueh ? letzteMaxFragen(transcriptRef.current, 3) : [];
          next.sendContext?.(`(Regie-Notiz, nicht vorlesen: ${relaySucceeded ? "Die Verbindung wurde erneuert. " : ""}${sg.length ? `${schonGestelltSatz(sg)} ` : ""}${blockText})`, true);
          transcriptRef.current += `\n[Bildschirm: Prüfungsblock ${relaySucceeded ? "auf neuer Verbindung" : "ohne Erneuerung (Relay fehlgeschlagen)"}]`;
        } else if (relaySucceeded && L.plan[L.idx]) {
          punktRegistrieren(L.plan[L.idx].text, true);
          // DALGA 5 phase 4: mid-block relay → the block POSITION kept by the page (the block script's step (1) restarted the block)
          const brn = blockRelayNotiz(L);
          if (brn) { next.sendContext?.(brn, false); transcriptRef.current += "\n[Bildschirm: Prüfungsblock — Stand an neue Verbindung]"; }
          else next.sendContext?.(`(Regie-Notiz, nicht vorlesen: Die Verbindung wurde erneuert. ${sitzungLaeuftSatz(L)}Ihr seid bei diesem Punkt:\n${L.plan[L.idx].text}\n${(() => { const b = beantworteteFragenSeitPunkt(transcriptRef.current); return b.length ? `SCHON GESTELLT UND BEANTWORTET — diese Fragen NICHT noch einmal stellen, auch nicht umformuliert:\n${b.map((f) => "- " + f).join("\n")}\n` : ""; })()}${L.regeln.wiederholungFrueh && letzteMaxFragen(transcriptRef.current, 3).length ? `${schonGestelltSatz(letzteMaxFragen(transcriptRef.current, 3))}\n` : ""}Mach dort weiter, wo ihr wart — aber wiederhole NICHTS, was im Verlauf als «MAX HAT SCHON GESAGT» steht (keine Frage, kein Lob, keine Erklärung noch einmal); danach punkt_abschliessen.)`, false);
        }
        if (relaySucceeded && pruefZeitRef.current && (uhrRef.current.phase === "vorbereitung" || uhrRef.current.phase === "pruefung" || uhrRef.current.phase === "ende")) {
          const u = uhrRef.current, z = pruefZeitRef.current;
          next.sendContext?.(u.phase === "vorbereitung"
            ? `(Regie-Notiz, nicht vorlesen: Die Verbindung wurde erneuert. Die Vorbereitung läuft noch ${Math.max(1, Math.round((u.endAt - Date.now()) / 60_000))} Minuten — schweig weiter, bis die Regie-Notiz das Ende meldet.)`
            : u.phase === "pruefung"
            ? `(Regie-Notiz, nicht vorlesen: Die Verbindung wurde erneuert. Prüfungszeit: ${Math.floor((Date.now() - u.startAt) / 60_000)} von ${z.pruefungMin} Minuten. Mach genau dort weiter, wo ihr wart — kein neuer Einstieg, keine Begrüssung.)`
            : "(Regie-Notiz, nicht vorlesen: Die Verbindung wurde erneuert. Die Prüfungszeit ist um — mach mit der Rückmeldung weiter, wo ihr wart; danach sitzung_abschliessen.)", false);
        }
        if (relaySucceeded) {
          relayRetryRef.current = 0;
          scheduleRelay(); // bir sonraki devir için tam bütçeyle tekrar kur
        } else {
          // Devir olmadı: eski bağlantı Gemini'nin ~10dk sınırına doğru
          // gidiyor, 8 dakika daha bekleyemeyiz. Artan aralıkla tekrar
          // dene (20s, 40s, 60s… en fazla 60s) — pencere ~2 dakika.
          relayRetryRef.current += 1;
          scheduleRelay(Math.min(60_000, 20_000 * relayRetryRef.current), "retry");
        }
      })(); });
    },
    [handleEvent],
  );

  useEffect(() => {
    scheduleRelayRef.current = scheduleRelay;
  }, [scheduleRelay]);

  const togglePause = useCallback(() => {
    if (!paused) {
      connectionRef.current?.pause();
      tier0Ref.current?.pause();
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      pausedAtRef.current = Date.now();
      if (relayZeitRef.current?.armed) relayRemainingMsRef.current = relayZeitRef.current.pause();
      pauseSetzen(L, true);
      setPaused(true);
    } else {
      connectionRef.current?.resume();
      tier0Ref.current?.resume();
      // startedAtRef'i duraklama süresi kadar ileri kaydır — sayaç
      // duraklamadan önceki gerçek konuşma süresini göstermeye devam eder.
      const pausedForMs = Date.now() - pausedAtRef.current;
      startedAtRef.current += pausedForMs;
      pauseSetzen(L, false, pausedForMs); // Lernen screen clock (Punkt time, forced switches) pauses too
      elapsedTimerRef.current = setInterval(() => {
        setElapsedSec(Math.round((Date.now() - startedAtRef.current) / 1000));
      }, 1000);
      if (relayRemainingMsRef.current > 0) scheduleRelay(relayRemainingMsRef.current, "resume");
      setPaused(false);
    }
  }, [paused, scheduleRelay]);

  const connect = useCallback(async (retryTier?: KeyTier) => {
    const paidRetry = Boolean(retryTier); // kurulum reddi sonrası yeniden deneme (adı tarihsel: artık sıradaki YUVA)
    try {
      if (paidRetry) { // kurulumda reddedilen ücretsiz bağlantının kalıntıları (≈1 sn) temizlenir; oturum satırı aynı kalır
        try { connectionRef.current?.close(); } catch { /* */ } recorderRef.current?.stop();
        relayZeitRef.current?.cancel(); if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
      }
      const stream = await getUserAudioStream();
      localStreamRef.current = stream;
      dispatch({ type: "PERMISSION_GRANTED" });

      // "Nur 5 Minuten" ana ekran aksiyonu /call?duration=5'e yönlendiriyor.
      const urlParams = new URLSearchParams(window.location.search);
      const shortSession = urlParams.get("duration") === "5";
      // §7.4 — ana ekrandaki "Üben →" satırı /call?rehearse={eventId}'e yönlendiriyor.
      const rehearseEventId = urlParams.get("rehearse") ?? undefined;
      // Kullanıcı isteği (2026-09-02) — /exam'deki ders seçimi
      // /call?exam={subjectCode}'a yönlendiriyor (sözlü sınav provası).
      const examSubject = urlParams.get("exam") ?? undefined;
      // /exam ekranından konu ve kip seçimi (karar 2026-09-06).
      const examTopic = urlParams.get("topic") ?? undefined;
      topicIdRef.current = examTopic ?? null;
      examFachRef.current = examSubject ?? null;
      void ladeFortschritt();
      const examKind = urlParams.get("kind") ?? undefined;
      // uzh-prep takvimi maddeyi terim adıyla sabitliyor (2026-10-08).
      const examTerms = urlParams.get("terms")?.split("|").map((t) => t.trim()).filter(Boolean) || undefined;
      // 2. tur: iki birim tek sınavda (2026-10-08).
      const examTopic2 = urlParams.get("topic2") ?? undefined;
      const examTerms2 = urlParams.get("terms2")?.split("|").map((t) => t.trim()).filter(Boolean) || undefined;
      // 2026-10-14 — uzh-prep «Almanca sözlü» görevi: /call?exam=deutsch&kind=werkkurz|werkprova&werk=<slug>&frage=…&tip=…&stelle=…&seiteBis=<n>
      examKindRef.current = examKind ?? null;
      // 2026-10-14 — model karşılaştırması (?model=gemini-3.8-live); izin listesi SUNUCUDA (session-start). Devirde de aynı model.
      const liveModel = urlParams.get("model") ?? undefined;
      liveModelRef.current = liveModel ?? null;
      kompV2Ref.current = urlParams.get("komp") === "2";
      // 2026-10-19 — werkbegleitung|werkrueckblick: &werk=<slug>&von=<p>&bis=<p>&gelesenBis=<p> (gelesenBis = spoiler sınırı → seiteBis)
      const examWerk = examKind === "werkkurz" || examKind === "werkprova"
        ? { id: urlParams.get("werk") ?? undefined, frage: urlParams.get("frage") ?? undefined, tip: urlParams.get("tip") ?? undefined,
            stelle: urlParams.get("stelle") ?? undefined, seiteBis: Number(urlParams.get("seiteBis")) || undefined, auszug: urlParams.get("auszug") ?? undefined }
        : examKind === "werkbegleitung" || examKind === "werkrueckblick"
        ? { id: urlParams.get("werk") ?? undefined, von: Number(urlParams.get("von")) || undefined, bis: Number(urlParams.get("bis")) || undefined,
            seiteBis: Number(urlParams.get("gelesenBis")) || Number(urlParams.get("bis")) || undefined }
        : undefined;

      resetLiveUsage();
      resetLatencyLog();
      wunschTierRef.current = retryTier ?? naechsterTier();
      const res = await fetch(SESSION_START_URL, {
        method: "POST",
        headers: SUPABASE_FN_HEADERS,
        body: JSON.stringify({ userId: USER_ID, languageMode: getStoredLanguageMode(), shortSession, rehearseEventId, examSubject, examTopic, examKind, examTerms, examTopic2, examTerms2, examWerk, liveModel, keyTier: wunschTierRef.current,
          // ücretli yeniden deneme: AYNI oturum satırı (continuation yolu yeni satır açmaz; talimat satırın metrics'inden yeniden kurulur)
          ...(paidRetry && sessionIdRef.current ? { sessionId: sessionIdRef.current, continuation: { carryoverText: "" } } : {}) }),
      });
      if (!res.ok) {
        throw new Error(`session-start failed: ${res.status} ${await res.text()}`);
      }
      const body = (await res.json()) as SessionStartResponse;
      sessionIdRef.current = body.sessionId;
      promptRef.current = body.systemPrompt;
      if (examKind === "pruefung" && body.pruefungsZeit && !regieRef.current) regieRef.current = neuerRegieState(`${body.systemPrompt.cached}\n\n${body.systemPrompt.dynamic}`, body.pruefungsZeit.pruefungMin, regieOptsFuerFach(examSubject));
      // Sınav oturumu: Begriffe altyazıda vurgulanır ve altyazı açık başlar (2026-10-09).
      if (body.captionTerms?.length) stemsRef.current = termStems(body.captionTerms);
      if (body.visuals?.length) visualsRef.current = body.visuals;
      // 2026-11-15 — Prüfungsuhr + Material (yeniden bağlanmada saat sıfırlanmaz)
      if (body.pruefungsZeit && uhrRef.current.phase === "warten") pruefZeitRef.current = body.pruefungsZeit;
      if (body.pruefungsMaterial && !pMaterialRef.current) { pMaterialRef.current = body.pruefungsMaterial; setPMaterial(body.pruefungsMaterial); }
      showVisualRef.current = showVisual;
      if (body.fruehereFragen?.length) punktFragenRef.current = body.fruehereFragen.map((f) => ({ w: frageWorteFrueher(f), n: 1, gemeldet: false, frueher: true })).filter((f) => f.w.size >= 3);
      if (body.lernplan?.length) zeigePunkt(lernplanSetzen(L, body.lernplan, body.pruefungssimulation ?? "", Date.now()));
      if (examSubject) setCaptionsEnabled(true);
      if (body.notice) setNotice(body.notice);

      captureEvent(USER_ID, "session_started", {
        mode: "call",
        variant: getStoredLanguageMode(),
        is_short: shortSession,
      });
      if (body.provider === "browser-chained") {
        captureEvent(USER_ID, "quota_fallback_triggered", { provider: "gemini-live" });
        tier0Ref.current = startTier0Chain({
          userId: USER_ID,
          sessionId: body.sessionId,
          systemPromptCached: body.systemPrompt.cached,
          systemPromptDynamic: body.systemPrompt.dynamic,
          onEvent: handleEvent,
        });
      } else {
        modelIdRef.current = body.modelId ?? "";
        const provider = createProvider("gemini-live", {
          sessionStartUrl: SESSION_START_URL,
          chainedLlmUrl: "/api/voice/chained-llm",
        });
        providerRef.current = provider;
        const connection = await connectRealtime({
          provider,
          credentials: { token: body.token ?? "", expiresAt: body.expiresAt ?? "" },
          modelId: body.modelId ?? "",
          keyTier: (keyTierRef.current = body.keyTier ?? "paid"),
          ...((sysTokRef.current = Math.round((body.systemPrompt.cached.length + body.systemPrompt.dynamic.length) / 3.4) + 2000), {}), // +2k: araç/arama bildirimleri
          // Fransızca seansta sesin telaffuzunu Fransızcaya kilitle —
          // yoksa Fransızca cümleler Almanca fonetikle çıkıyor ve A1'de
          // anlaşılmıyor (kullanıcı bildirdi, 2026-09-04).
          languageCode: body.speechLanguageCode ?? SPEECH_LANGUAGE_CODE[getStoredLanguageMode()],
          systemPrompt: body.systemPrompt,
          localStream: stream,
          onEvent: handleEvent,
          voiceName: body.voiceId,
          googleSearch: body.googleSearch,
          // 2026-10-20 (ASR: «Konsultation» = Kondensation): Almanca anlatılan sınav dersinde döküm ipucu.
          ...(examSubject && examSubject !== "englisch" && examSubject !== "franzoesisch"
            ? { transcriptionLanguageCodes: ["de-DE"], transcriptionVocabulary: (body.captionTerms ?? []).map((t) => t.terim).slice(0, 100) }
            // 2026-10-30 (ASR: Almanca cümle bir kez Korece «잘 자요» yazıldı): sınav dışı ALMANCA modunda da döküm dili ipucu (tek, doğrulanmış kod).
            : !examSubject && (getStoredLanguageMode() === "de-CH" || getStoredLanguageMode() === "de-DE") ? { transcriptionLanguageCodes: ["de-DE"] } : {}),
          onRecherche: body.recherche ? recherche : undefined,
          regieSuffix: examSubject ? REGIE_SPRACHE[examSubject] : undefined,
          // Sınavda 4–5 dk'lık cevap: düşünme duraklamasında MAX sözü almasın (klasik sohbet değişmez)
          // 2026-10-21: 1800 → 2200 (uzh-cb: cevap ortasında «Mhm, weiter»). 2026-10-23: Lernen 1200 — uzun cevap kipini
          // webrtc-client'ın tamponu karşılıyor (longPhase); Lernen dışı sınav kipleri 2200'de kalır.
          // 2026-10-30 (Suat: «cümlem düşünürken bölünüyor, MAX araya giriyor»): ölçüm 20 konuşma başlangıcı / 8 cümle; Lernen 1200 → 2000 ms (Suat 2026-10-30)
          silenceDurationMs: examSubject ? (examKind === "lernen" ? 2000 : 2200) : undefined,
          longPhase,
          onHoldVerworfen: holdVerworfen,
          onStumm: stummBehandeln,
          onStummHinweis: stummHinweisZeigen,
            onNachfrage: nachfrageZeigen,
            stummTest: typeof window !== "undefined" && new URLSearchParams(window.location.search).get("stummtest") === "1",
          visuals: body.visuals,
          onShowVisual: showVisual,
          onPunktAbschliessen: body.lernplan?.length ? punktAbschliessen : undefined,
          onFrageBewerten: (frageBewertenAktivRef.current = !!(examSubject && !body.lernplan?.length)) ? frageBewerten : undefined,
          onZeitStarten: ZEIT_KINDS.has(examKind ?? "") || body.pruefungsZeit ? zeitStarten : undefined,
          onSitzungAbschliessen: examSubject ? sitzungAbschliessen : undefined,
          compressHistory: (KOMPRESYON_ACIK || (kompV2Ref.current = kompV2Ref.current && Boolean(body.lernplan?.length))) && Boolean(examSubject),
          compressionTokens: kompV2Ref.current ? KOMP_V2 : undefined,
          onPromptTokens: kompV2Ref.current ? kontextWaechter : undefined,
          onMaterialAbrufen: examSubject ? async (begriff: string, teil?: number) => {
            materialAtRef.current = Date.now();
            transcriptRef.current += `\n[Bildschirm: Lernheft nachgeschlagen — ${begriff}]`;
            const r = await fetch(`/api/exam/material?q=${encodeURIComponent(begriff)}&subject=${encodeURIComponent(examSubject)}${teil && teil > 1 ? `&teil=${teil}` : ""}`);
            return ((await r.json()) as { text?: string }).text ?? "";
          } : undefined,
          beginText: body.lernplan?.length && (punktRegistrieren(body.lernplan[0].text, true), true)
            ? `(Regie-Notiz, kein Gesprächsbeitrag: Beginne JETZT. Ein Satz zum Thema, dann sofort der erste Punkt — ohne Nummer anzusagen.\n${body.lernplan[0].text}${zeichenHinweis(body.lernplan[0])}\nWenn du über den Punkt entschieden hast, ruf punkt_abschliessen auf.)`
            : undefined,
        });
        connectionRef.current = connection;
        setAnalysers(connection.analysers);
        recordingStartedAtMsRef.current = Date.now();
        recorderRef.current = startSessionRecording(body.sessionId, stream);
        verbindungSeitRef.current = Date.now(); // A9a: connection age
        scheduleRelay();
      }

      startedAtRef.current = Date.now();
      elapsedTimerRef.current = setInterval(() => {
        setElapsedSec(Math.round((Date.now() - startedAtRef.current) / 1000));
      }, 1000);
      dispatch({ type: "CONNECTED" });
    } catch (err) {
      // Faz 1 debug: hata sessizce yutulmasın, hem konsola hem ekrana yazılsın.
      console.error("connect() failed:", err);
      setNotice(`Fehler (Hata): ${err instanceof Error ? err.message : String(err)}`);
      captureException(err, { tags: { source: "call:connect" } });
      dispatch({ type: "PERMISSION_DENIED" });
    }
  }, [handleEvent, scheduleRelay]);
  connectRef.current = connect;

  useEffect(() => {
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;
    dispatch({ type: "START" });
    void connect();
    return () => {
      relayZeitRef.current?.cancel();
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const minutes = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const seconds = String(elapsedSec % 60).padStart(2, "0");
  // §10.3 — sayacın yanında mono varyant rozeti. Geçiş UI'dan değil sesle
  // yapılır (§14.2); rozet sadece o an hangi modda olunduğunu gösterir.
  // React #418 (2026-11-20): the badge came from localStorage during render — the server renders «CH» (no window), the client
  // the stored mode («HD», «FR», «EN») → text mismatch on hydration whenever the stored mode is not de-CH. Now state, set on mount.
  // §2.3 — bağlanırken oda susar: chrome/dock çekilir, yalnız İz büyür.
  // Zemin DEĞİŞMEZ (Papier kalır) — MAX-DESIGN.md §11.2'nin eski koyu-zemin
  // sekansı yerine (bkz. DESIGN-NOTES.md, §2 tek değişiklik).
  const isConnecting = state === "requesting_permission" || state === "connecting";

  return (
    <>
      <Shell
        surface="call"
        stage="flow"
        chrome={
          <span className={`call-top${isConnecting ? " call-top--hidden" : ""}`}>
            <span className="call-elapsed mono">
              {minutes}:{seconds}
            </span>
            <span className="call-badge label">{variantBadge}</span>
            {uhr && uhr.phase !== "warten" && (
              <span className={`call-uhr mono call-uhr--${uhr.phase}`} role="timer" aria-live="off">
                {uhr.phase === "vorbereitung" ? `Vorbereitung · noch ${mmss(uhr.rest)}` : uhr.phase === "pruefung" ? `Prüfung ${mmss(uhr.vergangen)} / 20:00 · noch ${mmss(uhr.rest)}` : "Prüfungszeit um"}
              </span>
            )}
          </span>
        }
        dock={
          <div className={`call-controls safe-b${isConnecting ? " call-controls--hidden" : ""}`}>
            {abschluss !== null && (
              <div className="call-abschluss" role="status" aria-live="polite">
                <p className="call-notice">Alles erledigt — die Sitzung endet in {abschluss} s.</p>
                <Button onClick={abschlussAbbrechen}>Weiter</Button>
              </div>
            )}
            {notice && <p className="call-notice">{notice}</p>}
            {fortschritt && (
              <details className="call-fortschritt">
                <summary className="label">Dieses Thema: {fortschritt.einheiten.sitzt}/{fortschritt.einheiten.gesamt} Punkte sitzen · {fortschritt.stufe}{fortschritt.wiederholung ? " · Wiederholung nötig" : ""}</summary>
                <p>{fortschritt.oturum.gesamt}× mit MAX gelernt ({fortschritt.oturum.lernen} Lernen, {fortschritt.oturum.pruefung} Prüfung · {fortschritt.oturum.minuten} min) · unsicher {fortschritt.einheiten.unsicher} · offen {fortschritt.einheiten.offen} · Prüfungsfragen {fortschritt.fragen.sitzt}/{fortschritt.fragen.gesamt}</p>
                <p>{fortschritt.hinweis}</p>
                <ul>{fortschritt.begriffe.map((b, i) => <li key={i} className={`cf-${b.status}`}><span lang="de">{b.titel}</span> — {b.status === "sitzt" || b.status === "gefestigt" ? "kann ich erklären" : b.status === "unsicher" ? "noch unsicher" : "noch nicht gelernt"}</li>)}</ul>
              </details>
            )}
            {/* 2026-10-20 (Suat): «Punkt 2 von 9 — Nochmal» 4/9'dan sonra ilerleme geri düştü gibi okunuyordu → tekrar turunda
                sıra numarası yerine «Wiederholung · X/N sitzen». */}
            {punkt && (punkt.titel.startsWith("Nochmal: ") ? (
              <p className="call-punkt label">Wiederholung · <span lang="de">{punkt.titel.replace(/^Nochmal: /, "")}</span> · {new Set(L.results.filter((r) => r.status === "sitzt").map((r) => r.unitId)).size}/{new Set(L.plan.map((p) => p.unitId)).size} sitzen</p>
            ) : (
              <p className="call-punkt label">Punkt {punkt.nr}/{punkt.von} · <span lang="de">{punkt.titel}</span></p>
            ))}
            {uhr?.phase === "vorbereitung" && (
              <div className="call-vorb">
                <Button onClick={() => pruefungStarten("beendet")}>Vorbereitung beenden (hazırım)</Button>
              </div>
            )}
            {pMaterial?.vorbereitung && (
              <section className="call-material" aria-label="Prüfungsmaterial (sınav materyali)">
                <p className="label">{pMaterial.vorbereitung.art === "aufgabe" ? "Aufgabenstellung" : "Textausschnitt"} · <span lang="de">{pMaterial.vorbereitung.titel}</span></p>
                {pMaterial.vorbereitung.text ? <pre className="call-material__text">{pMaterial.vorbereitung.text}</pre> : null}
                {pMaterial.vorbereitung.hinweis ? <p className="call-material__hinweis">{pMaterial.vorbereitung.hinweis}</p> : null}
              </section>
            )}
            {schrittMat && (
              <section className="call-material" aria-label="Material (materyal)">
                <p className="label">Material zur Frage {schrittMat.nr} (Beschreibung — kein Bild)</p>
                <pre className="call-material__text">{schrittMat.material}</pre>
              </section>
            )}
            {zeichnung && (
              <section className="call-material" aria-label="Zeichnen (çizim)">
                <p className="label">Zeichne auf Papier — dann beschreibe (kâğıda çiz, sonra anlat)</p>
                <p className="call-material__text" lang="de">{zeichnung}</p>
                <Button onClick={() => effekteAnwenden(zeichnenFertig(L, Date.now(), "knopf"))}>Fertig (bitti)</Button>
              </section>
            )}
            {karte && (
              <section className="call-material" aria-label="Richtig ist (doğrusu)">
                <p className="label">Richtig ist (doğrusu)</p>
                <p className="call-material__text" lang="de">{karte}</p>
              </section>
            )}
            {befund && (
              <section className="call-material" aria-label="Korrektur (düzeltme)">
                <p className="label">{befund.block ? "Rückmeldung zum Prüfungsblock (bloğun özeti)" : "Korrektur (düzeltme)"}</p>
                {befund.sache.length > 0 && <p className="call-material__text" lang="de">{befund.sache.map((x) => `Richtig ist: ${x}`).join("\n")}</p>}
                {befund.deutsch.length > 0 && <p className="call-material__text" lang="de">{befund.deutsch.map((x) => `Deutsch: ${x}`).join("\n")}</p>}
              </section>
            )}
            {frageBox && (
              <section className="call-frage" aria-label="Frage (soru)">
                <p className="label">Frage (soru)</p>
                <ol>{frageBox.map((t, i) => <li key={i}>{t}</li>)}</ol>
              </section>
            )}
            {visual && (
              <figure className="call-visual">
                <img src={visual.src} alt={visual.titel} />
                <figcaption><span lang="de">{visual.titel}</span>
                  <button type="button" className="call-visual__x label" onClick={() => { gezeigtRef.current = null; setVisual(null); }}>schliessen (kapat)</button>
                </figcaption>
              </figure>
            )}
            {captionsEnabled && !isFrench && (capView.current || userLine) && (
              <div className="call-sub" aria-live="polite">
                {capView.prev && <p className="call-sub__prev">{capView.prev}</p>}
                {capView.current && (
                  <p className="call-sub__now">
                    {markTerms(capView.current, stemsRef.current).map((p, i) =>
                      p.term ? <mark key={i} className="call-sub__term" title={p.term.tr ?? ""}>{p.text}</mark> : <span key={i}>{p.text}</span>)}
                  </p>
                )}
                {userLine && Date.now() - userLine.at < 15000 && <p className="call-sub__du"><span className="label">Du</span> {userLine.text}</p>}
                {seenTerms.length > 0 && (
                  <div className="call-sub__terms">
                    {seenTerms.map((t) => <span key={t.terim} className="call-sub__chip"><b lang="de">{t.terim}</b>{t.tr ? ` · ${t.tr}` : ""}</span>)}
                  </div>
                )}
              </div>
            )}
            {captionsEnabled && isFrench && captionLog.length > 0 && (
              <div className="call-caption-log" ref={captionScrollRef} aria-live="polite">
                {captionLog.map((line) => (
                  <div key={line.id} className={`call-caption-line call-caption-line--${line.speaker}`}>
                    <span className="call-caption-line__who label">{line.speaker === "max" ? "Max" : "Du"}</span>
                    <p className="call-caption-line__fr">{line.text.trim()}</p>
                    {line.tr && <p className="call-caption-line__tr">{line.tr}</p>}
                  </div>
                ))}
              </div>
            )}

            <div className="call-controls__row">
              <button
                type="button"
                className="call-toggle"
                role="switch"
                aria-checked={captionsEnabled}
                onClick={() => setCaptionsEnabled((v) => !v)}
              >
                <span className="call-toggle__track" aria-hidden="true">
                  <span className="call-toggle__thumb" />
                </span>
                <span className="label">UNTERTITEL (Altyazı)</span>
              </button>

              {/* §2.2 — Ruhezustand, kullanıcı tetiklemeli, yalnız canlıyken anlamlı,
                  /settings'te kapatılabilir. */}
              {state === "live" && showRestControl && (
                <button type="button" className="call-rest-btn label" onClick={() => setResting(true)}>
                  Bildschirm ruhen (Ekranı dinlendir)
                </button>
              )}

              {(state === "live" || paused) && (
                <button type="button" className="call-rest-btn label" onClick={togglePause}>
                  {paused ? "WEITER (Devam et)" : "PAUSE (Duraklat)"}
                </button>
              )}
            </div>

            <Button variant="destructive" onClick={() => void endSession("user_hangup")}>
              AUFLEGEN (Kapat)
            </Button>
          </div>
        }
      >
        {/* §5.2 "Opt-in konuşma payı" — sayı yok, sadece ince bir bar. */}
        {showTalkRatio && talkRatio !== null && state === "live" && (
          <div
            className="call-talkbar"
            role="img"
            aria-label={`Dein Redeanteil ist etwa ${Math.round(talkRatio * 100)} Prozent (Konuşma payın yaklaşık yüzde ${Math.round(talkRatio * 100)})`}
          >
            <div className="call-talkbar__fill" style={{ width: `${Math.round(talkRatio * 100)}%` }} />
          </div>
        )}
        <div className={`call-trace-wrap${isConnecting ? " call-trace-wrap--connecting" : ""}`}>
          {!resting && <Trace mode="live" youAnalyser={analysers?.you} maxAnalyser={analysers?.max} />}
        </div>
      </Shell>

      {resting && (
        <div
          className="call__rest"
          role="button"
          tabIndex={0}
          aria-label="Bildschirm aufwecken (Ekranı uyandır)"
          onClick={() => setResting(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " " || e.key === "Escape") setResting(false);
          }}
        >
          <span className="call__rest-timer mono" aria-live="off">
            {minutes}:{seconds}
          </span>
        </div>
      )}
    </>
  );
}
