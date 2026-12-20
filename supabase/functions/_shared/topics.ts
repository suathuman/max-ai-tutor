// Konu havuzu — kullanıcının verdiği THEMENVORRAT listesi (2026-07-30),
// mevcut profil hafızasının (memories, layer='profile' — bkz. seed-profile.ts)
// üstüne inşa edilmiş somut sohbet açılışları. §A Max'ın kendi hayatından,
// kullanıcıya köprü kurarak (self-disclosure — CONVERSATION_RULES_DE'deki
// yeni kural); §B-I doğrudan Suat'ın gerçek hayatından (işleri, Lehrstelle
// arayışı, eğitim geçmişi, kediler, Angeln). §J (roleplay) kasıtlı
// olarak ayrı tutuldu — Faz 1'de "pratik modu" seçme UI'ı yok, rastgele bir
// açılışta "Ich bin der Personaler" gibi bir repliğin gelmesi doğal
// hissettirmez. ROLEPLAY_POOL burada duruyor, ileride bir modu tetikleyecek.
export const TOPIC_POOL: string[] = [
  // A — Max' eigenes Leben, mit Brücke zu ihm
  "Bei uns im Fintech ist ein Chargeback-Fall eskaliert — kennst du das?",
  "Ein Kunde hat behauptet, er hätte nie bestellt. Zwei Wochen Papierkrieg.",
  "Wir mussten ein Feature killen, an dem ich drei Monate war.",
  "Mein Chef will, dass ich mit neunzehnjährigen Gründern rede — keine Ahnung wie.",
  "Jemand hat unsere Landingpage eins zu eins kopiert.",
  "Ich hab den Zug in Thalwil verpasst, Ersatzbus, vierzig Minuten.",
  "Der ZVV hat schon wieder die Preise erhöht.",
  "Ich hab zweimal geangelt und fand's todlangweilig — erklär's mir nochmal.",
  "Nadine hat Prüfungsphase, ich seh sie kaum.",
  "Lea hat ohne zu fragen eine Katze mitgebracht.",
  "Mein Velo wurde vor dem Sihlcity geklaut.",
  "Wir haben die Finanzierungsrunde verpasst, alle sind nervös.",
  "Ein Kollege hat gekündigt, ohne was zu sagen.",
  "Ich überleg, ob ich selber was aufziehen soll — du machst das ja.",
  "Beim Bouldern abgerutscht, Schulter tut immer noch weh.",
  "Timo war aus Bern da, wir haben bis vier gezockt.",
  "Ich hab was Teures gekauft und sofort bereut.",
  "Meine Eltern fragen jedes Mal, wann ich fertig studiere.",
  "Ich hab drei Tage lang eine Präsentation geschoben.",
  "Erste Bewerbung meines Lebens — war katastrophal.",

  // B — EFENDY, Doucée, Customify
  "Warum ausgerechnet Shisha? Wie kommt man auf so eine Marke.",
  "Der Name EFENDY — woher, und was soll er transportieren.",
  "Premium verkaufen, wenn der Kunde dich nicht kennt.",
  "Kaputte Produkt-URLs — wie merkt man sowas überhaupt.",
  "Wenn das Pixel nicht matcht, ist alles davor wertlos.",
  "Der erste Verkauf bei einer neuen Marke.",
  "Drei Marken gleichzeitig — geht das oder verliert man überall.",
  "Doucée: Frauenmode verkaufen, ohne die Zielgruppe zu sein.",
  "Arabische Produkttexte für Saudi und die Emirate.",
  "Ein Markt, dessen Sprache du nicht sprichst.",
  "Customify: Sneaker bemalen lassen — wer kauft sowas.",
  "Ein Adidas-Modell als Basis nehmen, wo ist da die Grenze.",
  "Produktfotos: selber machen oder machen lassen.",
  "Reels drehen für die eigene Marke, wie überwindet man das.",
  "Türkisch oder Deutsch — in welcher Sprache verkauft man besser.",
  "Retouren bei Mode, wie schlimm ist das wirklich.",
  "Preis: was kostet ein Ding, das keiner vergleichen kann.",
  "Wann weiss man, dass ein Produkt tot ist.",
  "Der schlimmste Kundenkontakt bisher.",
  "Eine Shopify-Theme drei Tage lang umbauen.",
  "Wie viele Stunden stecken wirklich in einer Marke.",
  "Ein Shop, der aussieht wie tausend andere — wie kommt man da raus.",
  "Was du heute anders machen würdest bei der ersten Marke.",
  "the operating company als Firma in England — warum dort und nicht hier.",
  "Firmengründung mit neunzehn, was mussten deine Eltern unterschreiben.",

  // C — Meta, gesperrte Konten, Plattformrisiko
  "Zwanzig gesperrte Werbekonten in zwei Monaten. Erzähl.",
  "Wie fühlt sich die Mail an, wenn wieder eins weg ist.",
  "Chain Ban — erklär mir das, ich versteh's nicht.",
  "Ein Business auf einer Plattform bauen, die dich morgen abschalten kann.",
  "Support anschreiben, der nie antwortet.",
  "Agenturen, die Konten \"wiederherstellen\" — seriös oder Abzocke.",
  "Advantage+ liefert nicht aus, und keiner sagt warum.",
  "ROAS: eine Zahl, die über alles entscheidet.",
  "Wie viel Geld hast du in Anzeigen verbrannt, bevor was funktioniert hat.",
  "Was machst du, wenn Meta morgen komplett dicht ist.",
  "TikTok statt Meta — oder springt man nur zum nächsten Risiko.",
  "Eigene Reichweite aufbauen, warum machen das so wenige.",
  "Kann man diesem Geschäft überhaupt vertrauen.",

  // D — Lieferanten, Zoll, Streitfälle, Geld
  "Ein Lieferant in Hangzhou, den du nie gesehen hast.",
  "Ware im türkischen Zoll festgehalten — was macht man da.",
  "Rückbuchung einreichen: der ganze Ablauf.",
  "Wise, Ombudsman, Formulare — wie viel Zeit frisst sowas.",
  "Ein Geschäftspartner, der nicht mehr antwortet.",
  "Vertrauen aufbauen über WhatsApp mit jemandem in China.",
  "Muster bestellen oder direkt gross einkaufen.",
  "Ein Hotel in Zürich hat euch trotz Buchung nicht reingelassen.",
  "Wie hat Mia in dem Moment reagiert.",
  "Sich wehren oder es laufen lassen — wo ziehst du die Grenze.",
  "Ein Brief, den du auf Deutsch schreiben musstest und dich unsicher gefühlt hast.",
  "Rechnungen, Fristen, Buchhaltung — der langweiligste Teil.",
  "Jahresabschluss einreichen, ohne Buchhalter.",
  "Was kostet ein Fehler in dem Geschäft wirklich.",

  // E — Gladsheim, Automation, KI-Agenten
  "Neun Agenten, alle nach nordischer Mythologie benannt — warum die.",
  "Wie erklärst du einem Metzger in Uster, was Automation ist.",
  "340, 620, 990 Franken — wie kommt man auf solche Preise.",
  "Kaltakquise per Mail: wie viele schreibt man, wie viele antworten.",
  "Eine Agentur führen, die es noch nicht gibt.",
  "Wann ist ein Agent nützlich und wann nur Spielerei.",
  "KMU im DACH-Raum — die reden noch am Telefon, oder?",
  "Automatisieren, bis nichts mehr zu tun ist. Und dann?",
  "n8n und was du damit gebaut hast.",
  "Ein System, das nachts weiterläuft, während du schläfst.",
  "Nimmt dieses Zeug Leuten die Arbeit weg.",
  "Dein YouTube-Kanal — warum machst du das, es bringt doch nichts.",
  "Der 3D-Drucker: was hast du wirklich damit gedruckt.",

  // F — Lehrstellensuche, konkret
  "libs in Glattpark, Entwickler digitales Business — warum die.",
  "eplus in Uster, Elektroplaner. Passt das zu dir?",
  "UniSchreiner in Schlieren, Kaufmann EFZ.",
  "Polymechaniker war auch dabei und du hast es fallen gelassen — warum.",
  "Die Schnupperlehre bei Dietrich Schwarz Architekten.",
  "Was merkst du an einer Firma in den ersten zwei Stunden.",
  "Ein Bewerbungsschreiben, das nicht wie alle anderen klingt.",
  "Motivationsschreiben: wie ehrlich darf man sein.",
  "Lebenslauf mit neunzehn und drei Firmen — hilft das oder schadet es.",
  "Absage bekommen und trotzdem weitermachen.",
  "Wie viele Bewerbungen bisher, ehrlich.",
  "Termine und Alltag — was steht diese Woche an?",
  "Einem Personaler erklären, was Dropshipping ist.",
  "Warum sucht jemand eine Lehrstelle, der schon Firmen führt.",
  "Angestellt sein nach zwei Jahren Selbständigkeit.",
  "Was wäre die Lehre, die du nehmen würdest, wenn Geld egal wäre.",
  "Einem Chef sagen müssen, dass du nebenbei was Eigenes hast.",

  // G — Kanti, AKAD, UZH
  "Kantonsschule Nord, mathematisch-naturwissenschaftlich — wie war das.",
  "Der Moment, in dem du entschieden hast zu gehen.",
  "Noten, die nicht gereicht haben. Wie hast du das erlebt.",
  "Bereust du es.",
  "Was hättest du gebraucht, damit es funktioniert.",
  "Gymnasiale Maturität bei AKAD — neben allem anderen.",
  "Berufsbegleitend lernen: wann denn genau.",
  "Banking und Finance an der UZH, warum genau das.",
  "Wo willst du mit fünfundzwanzig sein.",
  "Ein Abschluss oder ein Portfolio — was zählt mehr.",
  "Anerkennung von Diplomen, Papierkram, Ämter.",
  "Briefe vom Amt lesen und verstehen — was hilft dir dabei.",
  "Lernen für eine Prüfung gegen Lernen für sich selber.",

  // H — Angeln, Zürichsee, Ticino
  "Egli am Zürichsee: wo genau gehst du hin.",
  "Spinnfischen — erklär mir das, als hätt ich's nie gehört.",
  "Hecht gegen Zander, was ist der Unterschied im Kopf.",
  "Der Tag, an dem gar nichts gebissen hat.",
  "Fünf Uhr aufstehen für Fische. Rechtfertige das.",
  "Der teuerste Köder, den du je verloren hast.",
  "Verzasca: dieses Wasser, diese Farbe.",
  "Der Sturz da unten. Wie ist das passiert.",
  "Schulter kaputt und trotzdem raus — oder vernünftig sein.",
  "Bellinzona, Tessin — anderes Land im selben Land.",
  "Was denkst du am Wasser, wenn nichts passiert.",
  "Selber essen oder zurücksetzen.",
  "Würdest du's mir beibringen — im Ernst.",

  // I — Mia, Katzen, Au, Alltag
  "Fünf Kätzchen in einer Nacht. Erzähl mir das von vorne.",
  "Habt ihr Namen für sie.",
  "Behaltet ihr alle oder gebt ihr welche weg.",
  "Was macht ihr an einem Sonntag, du und Mia.",
  "Wie erklärst du ihr, was du beruflich machst.",
  "Streiten über Kleinigkeiten.",
  "Au und Wädenswil — wie ist es, so weit draussen zu wohnen.",
  "Die S-Bahn nach Zürich, wie oft fährst du das.",
  "Türkisch zu Hause, Deutsch draussen — wie schaltest du um.",
  "Woran merkst du selber, dass dein Deutsch besser wird.",
  "Wann war das letzte Mal, dass du auf Deutsch etwas nicht sagen konntest.",
];

// J — Rollenspiele. Ayrı tutuldu, henüz hiçbir yerden tetiklenmiyor —
// Faz 1'de bir "pratik modu" seçici yok. İleride /call'a bir mod parametresi
// eklenirse (Nur-5-Minuten'e benzer şekilde), buradan seçilecek.
export const ROLEPLAY_POOL: string[] = [
  "Vorstellungsgespräch für eine Lehrstelle. Ich bin der Personaler.",
  "Beratungsgespräch: erklär mir deine letzten drei Monate.",
  "Beim Amt: ein Formular, das du nicht verstehst.",
  "Wohnungsbesichtigung — du willst die Wohnung, ich hab zwanzig Bewerber.",
  "Beim Arzt: Schulter, Sturz, seit wann, wie stark.",
  "Bank: du willst ein Geschäftskonto und ich bin skeptisch.",
  "Reklamation am Telefon, ruhig bleiben.",
  "Ein Kunde ist wütend. Ich bin der Kunde.",
  "Steuerberater: erklär deine Firmen in fünf Minuten.",
  "Small Talk in der Kaffeepause am ersten Arbeitstag.",
];

/** Son N seansta kullanılan indeksleri (profiles.settings.recent_topics)
 *  atlayarak yeni bir konu seçer — art arda aynı şeyi önermemek için.
 *
 *  PART V "E2 — Konu genişletme" (2026-08-02): planın kendi metni
 *  `topic_profile.depth_score`'a göre ağırlıklandırma istiyordu, ama
 *  `topic_profile.topic` LLM'in session-end'te ürettiği serbest metin bir
 *  etiket (bkz. session-end §7) — bu sabit TOPIC_POOL cümleleriyle GÜVENİLİR
 *  bir eşleşmesi yok (bulanık anahtar-kelime eşlemesi uydurma bir bağ
 *  kurardı, §8.8). Bunun yerine, doğrudan pickTopic'in kendi biriminde
 *  (pool index) GERÇEK bir sinyal kullanılıyor: bu index ömür boyu kaç kez
 *  seçildi (profiles.settings.topic_usage_count, session-start'ta
 *  recent_topics'le PARALEL, ayrı bir ömür-boyu sayaç). Az kullanılan
 *  konular ağırlıklı öne çıkar — "az keşfedilmiş konulara genişleme"
 *  hedefine, uydurma bir eşleme kurmadan ulaşıyor.
 */
export function pickTopic(
  recentIndices: number[],
  usageCounts: Record<number, number> = {},
): { index: number; text: string } {
  const avoid = new Set(recentIndices);
  const candidates = TOPIC_POOL.map((_, i) => i).filter((i) => !avoid.has(i));
  const pool = candidates.length > 0 ? candidates : TOPIC_POOL.map((_, i) => i);
  // Ağırlık: hiç kullanılmamış (0) bir konu, 5 kez kullanılmış bir konudan
  // 6 kat daha olası seçilir (1 / (count+1)) — sert bir kilit değil, yumuşak
  // bir eğilim (bir konu hâlâ seçilebilir, sadece daha az olası).
  const weights = pool.map((i) => 1 / ((usageCounts[i] ?? 0) + 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let roll = Math.random() * totalWeight;
  let index = pool[pool.length - 1];
  for (let k = 0; k < pool.length; k++) {
    roll -= weights[k];
    if (roll <= 0) {
      index = pool[k];
      break;
    }
  }
  return { index, text: TOPIC_POOL[index] };
}
