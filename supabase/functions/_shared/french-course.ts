// Kullanıcı isteği (2026-09-16): "Fransızcanın amacı beni tamamen 0'dan
// geliştirmek olmalı — kurslar, okullar, hocalar bunu nasıl yapıyorsa öyle
// bir sistem kur."
//
// Kaynak: araştırma raporu (2026-09-16) — CEFR A1/A2 can-do tanımları, DELF
// A1/A2 sözlü sınav yapısı, Saison 1 / Alter Ego+ / Cosmopolite ünite
// sırası, Pimsleur (anticipation + graduated interval recall), TPRS soru
// merdiveni, lexical approach (chunk), Lyster & Saito 2010 (prompt > recast),
// Rowe (bekleme süresi), Kim & Webb 2022 (aralıklı tekrar), Türkçe/Almanca
// konuşanların Fransızca telaffuz tuzakları.
//
// Üç parça:
//   1. CURRICULUM — 36 ünite + 4 checkpoint, sıfırdan erken A2'ye.
//   2. buildFrenchCourseDirective() — seans başında o günün ders planı
//      (tekrar vadesi gelen kalıplar + yeni ünite) prompt bloğu olarak.
//   3. updateFrenchCourse() — seans sonrası transkripti kalıp kalıp
//      değerlendirip kutu (Leitner) / ünite ilerlemesini yazar.
// Durum profiles.settings.french_course'ta (JSON) tutuluyor — ayrı tablo
// gerekmesin diye; language_levels ile aynı yer.

// deno-lint-ignore-file no-explicit-any
import { callTextModel } from "./text-model.ts";
type SupabaseLike = any;

export interface CourseUnit {
  id: string; // "U01" | "CP1"
  stage: 0 | 1 | 2 | 3;
  title: string;
  canDo: string; // Deutsch, eine Zeile
  /** "français = Deutsch" */
  chunks: string[];
  grammar: string;
  pron: string;
  task: string;
  checkpoint?: boolean;
}

export const CURRICULUM: CourseUnit[] = [
  // ---------------- Stufe 0 — Pre-A1 (viel Deutsch) ----------------
  { id: "U01", stage: 0, title: "Bonjour !", canDo: "grüssen, danken, sich verabschieden",
    chunks: ["bonjour = guten Tag", "salut = hallo", "merci beaucoup = vielen Dank", "s'il vous plaît = bitte", "au revoir = auf Wiedersehen", "oui / non = ja / nein", "pardon = Entschuldigung"],
    grammar: "keine", pron: "Nasal in bonjour; stumme Endbuchstaben; Betonung am Ende",
    task: "Max begrüssen, sich bedanken, verabschieden" },
  { id: "U02", stage: 0, title: "Je m'appelle…", canDo: "den eigenen Namen sagen und nach dem Namen fragen",
    chunks: ["je m'appelle… = ich heisse…", "comment tu t'appelles ? = wie heisst du?", "et toi ? = und du?", "et vous ? = und Sie?", "enchanté = freut mich", "moi, c'est… = ich bin…"],
    grammar: "je / tu / vous", pron: "/ʃ/ in appelle; Nasal /ɑ̃/ in enchanté",
    task: "Sich einer fremden Person vorstellen" },
  { id: "U03", stage: 0, title: "Ça va ?", canDo: "nach dem Befinden fragen und antworten",
    chunks: ["ça va ? = wie geht's?", "ça va bien = es geht gut", "pas mal = nicht schlecht", "très bien = sehr gut", "comment allez-vous ? = wie geht es Ihnen?", "bof = naja"],
    grammar: "Frage nur durch Intonation", pron: "steigende Satzmelodie bei Fragen",
    task: "Kleiner Smalltalk-Einstieg" },
  { id: "U04", stage: 0, title: "Je ne comprends pas", canDo: "sich durchschlagen, wenn man nichts versteht",
    chunks: ["je ne comprends pas = ich verstehe nicht", "vous pouvez répéter ? = können Sie wiederholen?", "plus lentement = langsamer", "comment on dit… en français ? = wie sagt man… auf Französisch?", "je ne sais pas = ich weiss nicht", "je parle un peu français = ich spreche ein bisschen Französisch"],
    grammar: "ne…pas als fester Block", pron: "/y/ in plus vs /u/ in vous (wie türkisch ü / u)",
    task: "Max spricht absichtlich zu schnell — er benutzt drei dieser Sätze" },
  { id: "U05", stage: 0, title: "D'où tu viens ?", canDo: "Herkunft, Wohnort und Sprachen nennen",
    chunks: ["je suis turc = ich bin Türke", "je viens de Turquie = ich komme aus der Türkei", "j'habite à Zurich = ich wohne in Zürich", "en Suisse = in der Schweiz", "tu habites où ? = wo wohnst du?", "je parle turc et allemand = ich spreche Türkisch und Deutsch"],
    grammar: "être; à + Stadt / en + Land", pron: "stumme Endkonsonanten; Bindung j'habite‿à",
    task: "Sich in drei Sätzen vorstellen" },
  { id: "U06", stage: 0, title: "Les nombres 0–20", canDo: "Zahlen und Alter verstehen und sagen",
    chunks: ["un, deux, trois… vingt = eins bis zwanzig", "j'ai … ans = ich bin … Jahre alt", "tu as quel âge ? = wie alt bist du?", "mon numéro, c'est… = meine Nummer ist…"],
    grammar: "Alter mit AVOIR (nicht être — Falle für Deutsch UND Türkisch)", pron: "Bindung deux‿ans, trois‿ans; six / dix",
    task: "Alter und Telefonnummer austauschen" },
  { id: "U07", stage: 0, title: "C'est quoi ?", canDo: "Alltagsdinge benennen",
    chunks: ["qu'est-ce que c'est ? = was ist das?", "c'est un… / une… = das ist ein / eine…", "un café = ein Kaffee", "une bière = ein Bier", "un croissant = ein Gipfeli", "un billet = ein Billett"],
    grammar: "un / une — deutsches Geschlecht NICHT übertragen", pron: "un /œ̃/ vs une /yn/",
    task: "Dinge nach Beschreibung erraten" },
  { id: "U08", stage: 0, title: "Au café", canDo: "im Café bestellen und bezahlen",
    chunks: ["je voudrais un café, s'il vous plaît = ich hätte gern einen Kaffee, bitte", "un thé / une eau = ein Tee / ein Wasser", "c'est combien ? = was kostet das?", "ça fait … francs = das macht … Franken", "l'addition, s'il vous plaît = die Rechnung, bitte", "voilà = bitte schön"],
    grammar: "je voudrais als fester Block", pron: "/ʁ/ in voudrais — vom deutschen Zäpfchen-R ausgehen",
    task: "Rollenspiel Café: Max ist Kellner" },
  { id: "CP1", stage: 0, title: "Checkpoint 1", canDo: "grüssen, sich vorstellen (Name, Herkunft, Stadt, Alter, Sprachen), einen Kaffee bestellen",
    chunks: [], grammar: "—", pron: "—", task: "Kurzes Gespräch mit allem aus U01–U08", checkpoint: true },

  // ---------------- Stufe 1 — A1.1 ----------------
  { id: "U09", stage: 1, title: "Mon travail", canDo: "über den Beruf sprechen",
    chunks: ["qu'est-ce que tu fais dans la vie ? = was machst du beruflich?", "je suis ingénieur = ich bin Ingenieur", "je suis étudiant = ich bin Student", "je travaille à… = ich arbeite in…", "je cherche du travail = ich suche Arbeit"],
    grammar: "kein Artikel vor Beruf; -er-Verben in der je-Form", pron: "/ɛ̃/ in ingénieur; stummes End-e",
    task: "Kurzes Interview über die Arbeit" },
  { id: "U10", stage: 1, title: "Nombres 20–100, prix", canDo: "Preise und Telefonnummern verstehen",
    chunks: ["vingt, trente, quarante, cinquante, soixante = 20–60", "septante, huitante, nonante = 70, 80, 90 (Schweiz)", "ça coûte combien ? = wie viel kostet das?", "c'est cher = das ist teuer", "c'est pas cher = das ist nicht teuer"],
    grammar: "Zahlenmuster (soixante-dix / quatre-vingts nur verstehen)", pron: "stummes t in vingt; vingt‿et‿un",
    task: "Preis-Diktat-Spiel" },
  { id: "U11", stage: 1, title: "Ma famille", canDo: "die Familie beschreiben",
    chunks: ["j'ai un frère = ich habe einen Bruder", "j'ai une sœur = ich habe eine Schwester", "je suis marié = ich bin verheiratet", "j'ai deux enfants = ich habe zwei Kinder", "mes parents habitent en Turquie = meine Eltern wohnen in der Türkei", "il s'appelle… / elle s'appelle… = er / sie heisst…"],
    grammar: "mon / ma / mes; il / elle", pron: "/œ/ in sœur (= türkisch ö); il vs elle",
    task: "Drei Familienmitglieder beschreiben" },
  { id: "U12", stage: 1, title: "J'aime…", canDo: "Vorlieben und Abneigungen ausdrücken",
    chunks: ["j'aime… = ich mag…", "j'adore… = ich liebe…", "je n'aime pas trop… = ich mag … nicht so", "je préfère… = ich bevorzuge…", "tu aimes… ? = magst du…?", "moi aussi / moi non plus = ich auch / ich auch nicht"],
    grammar: "bestimmter Artikel nach aimer; Verneinung", pron: "Elision j'aime; le /lə/ vs les /le/",
    task: "Vorlieben-Umfrage mit Max" },
  { id: "U13", stage: 1, title: "L'heure et les jours", canDo: "Uhrzeit und Wochentage",
    chunks: ["quelle heure est-il ? = wie spät ist es?", "il est trois heures = es ist drei Uhr", "et demie = halb (drei Uhr dreissig)", "lundi, mardi … dimanche = Montag … Sonntag", "aujourd'hui / demain = heute / morgen", "à quelle heure ? = um wie viel Uhr?"],
    grammar: "il est + Stunde", pron: "trois‿heures, deux‿heures — kein Knacklaut",
    task: "Den eigenen Wochenplan sagen" },
  { id: "U14", stage: 1, title: "On se voit ?", canDo: "sich verabreden",
    chunks: ["tu es libre samedi ? = hast du am Samstag Zeit?", "on se voit à… = wir sehen uns um…", "d'accord = einverstanden", "désolé, je ne peux pas = tut mir leid, ich kann nicht", "à demain = bis morgen", "à plus = bis später"],
    grammar: "on = wir; pouvoir", pron: "on /ɔ̃/ vs an /ɑ̃/",
    task: "Einen Termin ausmachen" },
  { id: "U15", stage: 1, title: "Manger et boire", canDo: "über Essgewohnheiten reden",
    chunks: ["je mange… = ich esse…", "je bois… = ich trinke…", "du pain, de la viande, des légumes = Brot, Fleisch, Gemüse", "j'ai faim = ich habe Hunger", "j'ai soif = ich habe Durst", "je ne mange pas de porc = ich esse kein Schweinefleisch"],
    grammar: "du / de la / des als Blöcke; avoir faim; pas de", pron: "/ɛ̃/ in pain, faim",
    task: "Frühstück und Abendessen beschreiben" },
  { id: "U16", stage: 1, title: "Faire les courses", canDo: "Lebensmittel einkaufen",
    chunks: ["vous avez… ? = haben Sie…?", "je prends… = ich nehme…", "un kilo de… = ein Kilo…", "une bouteille de… = eine Flasche…", "c'est tout = das ist alles", "par carte = mit Karte"],
    grammar: "de nach Mengenangaben", pron: "prends /pʁɑ̃/",
    task: "Rollenspiel Markt: Max ist Verkäufer" },
  { id: "U17", stage: 1, title: "Ma ville", canDo: "sagen, was es im Quartier gibt",
    chunks: ["il y a une gare = es gibt einen Bahnhof", "il n'y a pas de… = es gibt keinen…", "c'est près = das ist nah", "c'est loin = das ist weit", "où est… ? = wo ist…?", "à côté de / en face de = neben / gegenüber"],
    grammar: "il y a (= türkisch var / yok)", pron: "rue /y/ vs roue /u/",
    task: "Das eigene Quartier in Zürich beschreiben" },
  { id: "U18", stage: 1, title: "Le chemin", canDo: "nach dem Weg fragen und ihn erklären",
    chunks: ["excusez-moi, je cherche… = Entschuldigung, ich suche…", "tournez à gauche = biegen Sie links ab", "tournez à droite = biegen Sie rechts ab", "allez tout droit = gehen Sie geradeaus", "c'est à cinq minutes = das ist fünf Minuten entfernt"],
    grammar: "Imperativ mit vous", pron: "/ʁ/ in droite; Bindung",
    task: "Max zum Bahnhof lotsen" },
  { id: "CP2", stage: 1, title: "Checkpoint 2", canDo: "DELF-A1-Stil: gelenktes Gespräch über sich + vier Fragen aus Stichworten stellen",
    chunks: [], grammar: "—", pron: "—", task: "Max nennt Stichworte (travail, famille, week-end, sport) — er stellt die Fragen", checkpoint: true },

  // ---------------- Stufe 2 — A1.2 ----------------
  { id: "U19", stage: 2, title: "Transports", canDo: "ein Billett kaufen, nach Abfahrten fragen",
    chunks: ["un billet pour Genève = ein Billett nach Genf", "aller simple / aller-retour = einfach / retour", "le train part à quelle heure ? = wann fährt der Zug?", "je prends le tram = ich nehme das Tram", "je vais à Lausanne en train = ich fahre mit dem Zug nach Lausanne"],
    grammar: "aller à; en train / à pied", pron: "en /ɑ̃/ vs train /ɛ̃/",
    task: "Rollenspiel SBB-Schalter" },
  { id: "U20", stage: 2, title: "Ma journée", canDo: "den Tagesablauf beschreiben",
    chunks: ["je me lève à… = ich stehe um … auf", "je prends le petit-déjeuner = ich frühstücke", "je vais au travail = ich gehe zur Arbeit", "je rentre à… = ich komme um … nach Hause", "je me couche = ich gehe ins Bett", "d'habitude = normalerweise"],
    grammar: "reflexive Verben; au = à + le", pron: "verschlucktes e (je m'lève); petit /pti/",
    task: "Eine Minute: mein Tag" },
  { id: "U21", stage: 2, title: "Loisirs", canDo: "über Freizeit reden",
    chunks: ["je fais du sport = ich mache Sport", "je fais de la randonnée = ich wandere", "je joue au foot = ich spiele Fussball", "le week-end, je… = am Wochenende…", "souvent / parfois / jamais = oft / manchmal / nie"],
    grammar: "faire du / de la; jouer à", pron: "/ʒ/ (= türkisch j)",
    task: "Wochenenden vergleichen" },
  { id: "U22", stage: 2, title: "Mon logement", canDo: "die Wohnung beschreiben",
    chunks: ["j'habite dans un appartement = ich wohne in einer Wohnung", "il y a trois pièces = es hat drei Zimmer", "c'est grand / c'est petit = es ist gross / klein", "le loyer est de… = die Miete beträgt…", "je cherche un appartement = ich suche eine Wohnung"],
    grammar: "Adjektiv-Angleichung", pron: "grand vs grande — Geschlecht hört man am Endkonsonanten",
    task: "Telefonat Wohnungssuche" },
  { id: "U23", stage: 2, title: "Décrire quelqu'un", canDo: "Personen beschreiben",
    chunks: ["il est grand = er ist gross", "elle est sympa = sie ist nett", "elle a les yeux bleus = sie hat blaue Augen", "il a les cheveux courts = er hat kurze Haare", "il porte des lunettes = er trägt eine Brille"],
    grammar: "avoir für Körpermerkmale; Angleichung", pron: "les‿yeux /lezjø/",
    task: "Wer ist es? — Ratespiel" },
  { id: "U24", stage: 2, title: "Vêtements", canDo: "Kleider kaufen",
    chunks: ["je cherche un pull = ich suche einen Pulli", "vous avez la taille M ? = haben Sie Grösse M?", "je peux essayer ? = kann ich anprobieren?", "c'est trop grand = das ist zu gross", "je le prends = ich nehme ihn"],
    grammar: "Objektpronomen VOR dem Verb (als Block)", pron: "/ø/ in peux",
    task: "Rollenspiel Kleiderladen" },
  { id: "U25", stage: 2, title: "La météo", canDo: "über Wetter und Jahreszeiten reden",
    chunks: ["il fait beau = das Wetter ist schön", "il fait froid = es ist kalt", "il pleut = es regnet", "il neige = es schneit", "quel temps fait-il ? = wie ist das Wetter?", "en été / en hiver = im Sommer / im Winter"],
    grammar: "unpersönliches il fait", pron: "en‿été, en‿hiver",
    task: "Wetterbericht Zürich" },
  { id: "U26", stage: 2, title: "Chez le médecin", canDo: "einen Termin vereinbaren, sagen, was weh tut",
    chunks: ["allô ? = hallo? (Telefon)", "je voudrais prendre rendez-vous = ich möchte einen Termin", "est-ce que c'est possible jeudi ? = geht es am Donnerstag?", "j'ai mal à la tête = ich habe Kopfweh", "j'ai mal au dos = ich habe Rückenschmerzen"],
    grammar: "Fragen mit est-ce que; avoir mal à", pron: "est-ce que /ɛskə/",
    task: "Anruf in der Arztpraxis" },
  { id: "U27", stage: 2, title: "Mes projets", canDo: "über Pläne reden",
    chunks: ["ce week-end, je vais… = dieses Wochenende werde ich…", "qu'est-ce que tu vas faire ? = was wirst du machen?", "on va… = wir werden…", "je ne vais pas travailler = ich werde nicht arbeiten"],
    grammar: "futur proche (aller + Infinitiv)", pron: "vais vs va",
    task: "Einen Ausflug in die Romandie planen" },
  { id: "U28", stage: 2, title: "Pouvoir, vouloir, devoir", canDo: "um Erlaubnis bitten, Pflichten nennen, zusagen",
    chunks: ["je peux… ? = darf / kann ich…?", "je dois… = ich muss…", "il faut… = man muss…", "tu veux… ? = willst du…?", "je veux bien = gerne", "je n'ai pas le temps = ich habe keine Zeit"],
    grammar: "Modalverb + Infinitiv", pron: "/wa/ in dois",
    task: "Einen Plan mit Einschränkungen aushandeln" },
  { id: "CP3", stage: 2, title: "Checkpoint 3", canDo: "komplette DELF-A1-Simulation: Gespräch, Informationsaustausch, Rollenspiel",
    chunks: [], grammar: "—", pron: "—", task: "Drei Teile nacheinander, Max als freundlicher Prüfer", checkpoint: true },

  // ---------------- Stufe 3 — frühes A2 ----------------
  { id: "U29", stage: 3, title: "Hier (avoir)", canDo: "sagen, was man gemacht hat",
    chunks: ["hier, j'ai mangé… = gestern habe ich … gegessen", "j'ai travaillé = ich habe gearbeitet", "qu'est-ce que tu as fait ? = was hast du gemacht?", "le week-end dernier = letztes Wochenende", "j'ai bien dormi = ich habe gut geschlafen"],
    grammar: "passé composé mit avoir (wie deutsches Perfekt mit haben)", pron: "je /ʒə/ vs j'ai /ʒe/ — der EINZIGE hörbare Unterschied",
    task: "Gestern in vier Sätzen" },
  { id: "U30", stage: 3, title: "Hier (être)", canDo: "über Bewegung in der Vergangenheit reden",
    chunks: ["je suis allé… = ich bin … gegangen / gefahren", "je suis rentré = ich bin zurückgekommen", "je suis resté à la maison = ich bin zu Hause geblieben", "je suis né en… = ich bin … geboren", "tu es allé où ? = wohin bist du gegangen?"],
    grammar: "être als Hilfsverb (wie deutsches sein)", pron: "allé = allée (gleich ausgesprochen)",
    task: "Letztes Wochenende erzählen" },
  { id: "U31", stage: 3, title: "Mes vacances", canDo: "eine Reise der Reihe nach erzählen",
    chunks: ["d'abord = zuerst", "ensuite = danach", "enfin = schliesslich", "j'ai visité… = ich habe … besichtigt", "c'était super = es war super", "il a fait beau = das Wetter war schön"],
    grammar: "c'était nur als Block", pron: "/e/ vs /ɛ/",
    task: "Monolog 1–2 Minuten (DELF A2 Teil 2)" },
  { id: "U32", stage: 3, title: "Mon parcours", canDo: "eine kurze Lebensgeschichte erzählen",
    chunks: ["je suis arrivé en Suisse en… = ich bin … in die Schweiz gekommen", "j'ai étudié… = ich habe … studiert", "il y a deux ans = vor zwei Jahren", "j'apprends le français depuis… = ich lerne seit … Französisch"],
    grammar: "depuis + Präsens (= seit); il y a = vor", pron: "Jahreszahlen",
    task: "Lebenslauf-Monolog" },
  { id: "U33", stage: 3, title: "Comparer et donner son avis", canDo: "vergleichen und Meinung sagen",
    chunks: ["je pense que… = ich denke, dass…", "à mon avis = meiner Meinung nach", "c'est plus cher que… = das ist teurer als…", "c'est moins cher que… = das ist billiger als…", "je suis d'accord = ich bin einverstanden", "pas du tout = überhaupt nicht"],
    grammar: "Komparativ", pron: "plus /ply/ vs /plys/",
    task: "Zürich und Istanbul vergleichen" },
  { id: "U34", stage: 3, title: "Au travail", canDo: "einfache Gespräche unter Kollegen",
    chunks: ["je m'occupe de… = ich bin zuständig für…", "j'ai une réunion = ich habe ein Meeting", "tu peux m'aider ? = kannst du mir helfen?", "je t'envoie un mail = ich schicke dir eine Mail"],
    grammar: "indirekte Objektpronomen als Blöcke", pron: "enchaînement (Wörter verbinden)",
    task: "Rollenspiel Arbeitsplatz" },
  { id: "U35", stage: 3, title: "Un problème", canDo: "ein Problem höflich lösen",
    chunks: ["j'ai un problème avec… = ich habe ein Problem mit…", "ça ne marche pas = das funktioniert nicht", "qu'est-ce que je dois faire ? = was soll ich machen?", "je voudrais échanger… = ich möchte … umtauschen", "vous pouvez m'aider ? = können Sie mir helfen?"],
    grammar: "Verneinung mit Modalverb", pron: "höfliche Satzmelodie",
    task: "DELF-A2-Interaktion: Reklamation" },
  { id: "U36", stage: 3, title: "Inviter", canDo: "einladen, zu- und absagen, Wünsche aussprechen",
    chunks: ["ça te dit de… ? = hast du Lust zu…?", "avec plaisir = mit Vergnügen", "volontiers = gerne", "c'est gentil, mais… = das ist nett, aber…", "bonne soirée = schönen Abend", "bon anniversaire = alles Gute zum Geburtstag"],
    grammar: "Konditional als Block", pron: "c'est‿une bonne idée",
    task: "Mit Max eine Party planen" },
  { id: "CP4", stage: 3, title: "Checkpoint 4", canDo: "DELF-A2-Simulation: Gespräch, Monolog, Interaktion",
    chunks: [], grammar: "—", pron: "—", task: "Drei Teile, Max als freundlicher Prüfer", checkpoint: true },
];

// ---------------------------------------------------------------------------
// Zustand
// ---------------------------------------------------------------------------

export interface ChunkState {
  box: number; // 1..6 (0 = eingeführt, aber noch nicht gesichert)
  due: string; // YYYY-MM-DD
  reps: number;
  lapses: number;
  spontaneous: number;
  lastGrade: number;
  sessions: number;
}

export interface FrenchCourseState {
  version: 1;
  unitIndex: number; // Index in CURRICULUM
  unitSessions: number; // Sitzungen in der aktuellen Einheit
  provisional: string[]; // Einheiten, die nach 3 Sitzungen ohne Meisterschaft weitergeschoben wurden
  chunks: Record<string, ChunkState>; // key = chunkId
  focusErrors: Record<string, { count: number; sessions: number; absentStreak: number }>;
  sessionsTotal: number;
  lastSessionId?: string;
  log: { date: string; unit: string; passed: boolean; note: string }[];
  /** Haftalık seviye merdiveni (2026-10-08) — bkz. FR_LADDER. */
  ladder?: LadderState;
}

// ---------------------------------------------------------------------------
// Haftalık seviye merdiveni
// ---------------------------------------------------------------------------
// Kullanıcı isteği (2026-10-08): "Fransızcada sadece kelime öğretiyor —
// orada da sohbet edeceğiz, ama seviye düşük, A1–A2, her hafta artıracak,
// bizi geliştirecek şekilde."
//
// Eskiden seviye language_levels.fr'de elle duruyordu ve hiç değişmiyordu
// (A1). Şimdi her basamak bir HAFTA: tempo, cümle uzunluğu, kullanılan
// zamanlar ve Fransızca payı her hafta biraz artıyor. Basamak yalnız
// gerçekten çalışılan haftadan sonra çıkıyor (bkz. effectiveLadder) —
// pratik yapılmayan hafta seviyeyi yükseltmiyor, anlamadığı hafta da.

export interface LadderStep {
  label: string;
  cefr: "A1" | "A2";
  wpm: number;
  maxWords: number;
  /** Max'in konuşmasında Fransızca payı. */
  frenchShare: string;
  /** O hafta Max'in kullanabildiği yapılar (öncekiler + bunlar). */
  structures: string;
  /** Konuşulabilecek şeyler — bir önceki basamağın üstüne. */
  topics: string;
}

export const FR_LADDER: LadderStep[] = [
  { label: "A1.1", cefr: "A1", wpm: 70, maxWords: 6, frenchShare: "etwa 30 %; jeder neue Satz: Französisch — dann Deutsch erklärt",
    structures: "nur Präsens von être, avoir, aimer, habiter; c'est…; il y a…",
    topics: "sich vorstellen, Familie, Katzen, Essen und Trinken, was er mag" },
  { label: "A1.2", cefr: "A1", wpm: 80, maxWords: 7, frenchShare: "etwa 30 %; der Rest ist deine deutsche Erklärung",
    structures: "+ Präsens häufiger -er-Verben (manger, travailler, regarder, jouer); je voudrais; ne…pas",
    topics: "+ der Tagesablauf, Uhrzeit, Wochentage, Wetter" },
  { label: "A1.3", cefr: "A1", wpm: 90, maxWords: 8, frenchShare: "etwa 35 %; der Rest Deutsch",
    structures: "+ aller und faire im Präsens; futur proche (je vais + Infinitiv)",
    topics: "+ Hobbys (Angeln, Sport, Fitness), Pläne fürs Wochenende" },
  { label: "A1.4", cefr: "A1", wpm: 100, maxWords: 10, frenchShare: "etwa 35 %; der Rest Deutsch",
    structures: "+ passé composé mit avoir bei häufigen Verben (j'ai mangé, j'ai fait, j'ai vu)",
    topics: "+ was er gestern/am Wochenende gemacht hat, Einkaufen, Zürich" },
  { label: "A2.1", cefr: "A2", wpm: 110, maxWords: 11, frenchShare: "etwa 40 %; der Rest Deutsch",
    structures: "+ passé composé mit être (je suis allé); parce que, mais, et puis",
    topics: "+ seine Lehrstelle als Elektriker (einfach), das Lernen, Reisen" },
  { label: "A2.2", cefr: "A2", wpm: 120, maxWords: 12, frenchShare: "etwa 40 %; der Rest Deutsch",
    structures: "+ imparfait für Beschreibungen (c'était, il y avait, il faisait)",
    topics: "+ Erinnerungen, früher und heute, die Schweiz und die Türkei" },
  { label: "A2.3", cefr: "A2", wpm: 130, maxWords: 14, frenchShare: "etwa 40 %; der Rest Deutsch",
    structures: "+ Vergleiche (plus/moins… que), je pense que, à mon avis",
    topics: "+ einfache Meinungen: was besser ist, was ihm gefällt und warum" },
  { label: "A2.4", cefr: "A2", wpm: 135, maxWords: 15, frenchShare: "etwa 40 %; der Rest Deutsch",
    structures: "+ kurze Erzählungen mit d'abord / ensuite / enfin; futur simple bei häufigen Verben",
    topics: "+ kleine Geschichten erzählen, Zukunftspläne, Probleme im Alltag lösen" },
];

export interface LadderState {
  step: number;
  /** Basamağın sayıldığı haftanın pazartesisi (YYYY-MM-DD, Zürich). */
  weekKey: string;
  /** O hafta yapılmış Fransızca seans sayısı. */
  sessions: number;
  /** O haftanın, Max'i çoğunlukla anlamadığı seans sayısı. */
  lowComprehension: number;
}

/** Bir basamağın çıkması için haftada gereken en az seans. */
const LADDER_MIN_SESSIONS = 2;

export function mondayOf(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const dow = d.getUTCDay(); // 0 = Pazar
  d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  return d.toISOString().slice(0, 10);
}

/**
 * Bugün geçerli basamak. Yeni bir hafta başladıysa önceki hafta
 * değerlendirilir: en az LADDER_MIN_SESSIONS seans yapıldıysa ve
 * seansların en fazla yarısında anlama sorunu olduysa bir basamak çıkılır.
 * SAF fonksiyon — kalıcı yazım updateFrenchCourse'ta.
 */
export function effectiveLadder(state: FrenchCourseState, today: string): LadderState & { advanced: boolean } {
  const week = mondayOf(today);
  const cur = state.ladder ?? { step: 0, weekKey: week, sessions: 0, lowComprehension: 0 };
  if (cur.weekKey === week) return { ...cur, advanced: false };
  const earned =
    cur.sessions >= LADDER_MIN_SESSIONS &&
    cur.lowComprehension * 2 <= cur.sessions &&
    cur.step < FR_LADDER.length - 1;
  return { step: earned ? cur.step + 1 : cur.step, weekKey: week, sessions: 0, lowComprehension: 0, advanced: earned };
}

export function initialCourseState(): FrenchCourseState {
  return { version: 1, unitIndex: 0, unitSessions: 0, provisional: [], chunks: {}, focusErrors: {}, sessionsTotal: 0, log: [] };
}

export function chunkId(unitId: string, index: number): string {
  return `${unitId}.${index + 1}`;
}

function splitChunk(chunk: string): { fr: string; de: string } {
  const i = chunk.indexOf(" = ");
  return i < 0 ? { fr: chunk, de: "" } : { fr: chunk.slice(0, i), de: chunk.slice(i + 3) };
}

function chunkById(id: string): { fr: string; de: string; unit: CourseUnit } | null {
  const [unitId, n] = id.split(".");
  const unit = CURRICULUM.find((u) => u.id === unitId);
  const raw = unit?.chunks[Number(n) - 1];
  return unit && raw ? { ...splitChunk(raw), unit } : null;
}

const BOX_INTERVAL_DAYS = [0, 1, 2, 4, 7, 14, 30];

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function zurichToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" });
}

export function readCourseState(settings: unknown): FrenchCourseState {
  const raw = (settings as { french_course?: FrenchCourseState } | null)?.french_course;
  if (!raw || raw.version !== 1) return initialCourseState();
  return { ...initialCourseState(), ...raw };
}

// ---------------------------------------------------------------------------
// Prompt-Block für die Sitzung
// ---------------------------------------------------------------------------

function formatChunkList(ids: string[]): string {
  return ids
    .map((id) => {
      const c = chunkById(id);
      return c ? `- [${id}] ${c.fr}  (${c.de})` : null;
    })
    .filter(Boolean)
    .join("\n");
}

export interface CourseDirective {
  directive: string;
  openerDirective: string;
  unitId: string;
  /** O haftanın seviye basamağı — session-start dil ayarını buradan alıyor. */
  level: LadderStep;
  ladderStep: number;
}

export function buildFrenchCourseDirective(state: FrenchCourseState, today = zurichToday(), shortSession = false): CourseDirective {
  const unit = CURRICULUM[Math.min(state.unitIndex, CURRICULUM.length - 1)];
  // Sohbet biçiminde (2026-10-08) bir seansa sığan: 3–4 yeni kelime, 6
  // tekrar. Ders biçimindeki 5–7 yeni + 10 tekrar sohbeti boğuyordu.
  const reviewCap = shortSession ? 4 : 6;

  // Fällige Blöcke: überfällig zuerst, dann niedrige Box; "Blutegel" (≥3 lapses) vorne.
  const dueIds = Object.entries(state.chunks)
    .filter(([id, c]) => c.due <= today && !id.startsWith(`${unit.id}.`))
    .sort(([, a], [, b]) => (b.lapses >= 3 ? 1 : 0) - (a.lapses >= 3 ? 1 : 0) || a.due.localeCompare(b.due) || a.box - b.box)
    .map(([id]) => id);
  const heavyReview = dueIds.length > 12;
  const reviewIds = dueIds.slice(0, reviewCap);

  // Blöcke der aktuellen Einheit, die noch nicht sitzen (Box < 2 oder neu).
  const unitIds = unit.chunks.map((_, i) => chunkId(unit.id, i));
  const newCap = unit.stage === 0 ? 3 : 4;
  const pendingUnitIds = unitIds.filter((id) => (state.chunks[id]?.box ?? 0) < 2).slice(0, heavyReview ? 2 : newCap);

  // Bekannter Wortschatz = alles, was schon einmal eingeführt wurde.
  const knownFr = Object.keys(state.chunks)
    .map((id) => chunkById(id)?.fr)
    .filter(Boolean) as string[];

  const focus = Object.entries(state.focusErrors)
    .filter(([, f]) => f.count >= 3 && f.sessions >= 2 && f.absentStreak < 3)
    .map(([code]) => code)
    .slice(0, 2);

  const isFirstEver = state.sessionsTotal === 0;
  const ladder = effectiveLadder(state, today);
  const level = FR_LADDER[ladder.step];
  // İlk SOHBET biçimli seans: merdiven henüz hiç yazılmamış (eski ders
  // biçiminden geliyor ya da ilk kez başlıyor).
  const firstConversation = !state.ladder;

  // Kullanıcı isteği (2026-10-08): "sadece kelime öğretiyor, orada da sohbet
  // edeceğiz." Eskiden her seans 7 fazlı bir dersti (tekrar → yeni blok →
  // nachsprechen → rol oyunu) ve serbest sohbet yalnız sonda, "isterse"
  // vardı. Şimdi tersine: SOHBET esas; yeni bloklar ve tekrarlar sohbetin
  // içine serpiliyor. Kalıp takibi (Leitner kutuları) ve ünite sırası aynen
  // çalışıyor — kelime hazinesini o veriyor, ders akışını değil.
  const newWords = unit.checkpoint
    ? `Heute keine neuen Wörter. Stattdessen, irgendwo im Gespräch und ohne es
"Test" zu nennen: ${unit.task} — Ziel: ${unit.canDo}.`
    : `${formatChunkList(pendingUnitIds) || "(alle Wörter dieses Themas sitzen schon — benutz sie einfach oft)"}
Thema, aus dem sie kommen: ${unit.title} (${unit.canDo}).
Bring sie EINZELN ins Gespräch, genau dann, wenn er sie brauchen könnte —
nicht als Liste, nicht alle hintereinander. Beim ersten Mal: du benutzt
das Wort in einem kurzen Satz, gibst die deutsche Bedeutung einmal, und
erklärst, woran er es sich merkt, und gibst ein zweites Beispiel. Eine
Frage dazu nur als Ja/Nein oder A/B — er muss das Wort nicht selbst sagen.${unit.stage >= 1 ? `
Rollenspiel (${unit.task}) nur, wenn er es selbst möchte.` : ""}`;

  const directive = `# FRANZÖSISCH — DU BIST SEIN LEHRER, AUF DEUTSCH (unsichtbar — sprich nie über "Kurs", "Niveau", "Woche" oder "System")

Suat sagt (2026-10-29): "Französisch-Gespräch ist zu schwer für mein Niveau.
Sprich Deutsch, bring mir Französisch bei — zwing mich nicht zum Sprechen
oder Nachsprechen." Du bist also ein geduldiger Lehrer, der AUF DEUTSCH
erklärt: Du sagst einen französischen Satz, erklärst ihn auf Deutsch (was
er bedeutet, warum er so gebaut ist, wo Deutsch/Türkisch anders ist) und
gibst ein Beispiel. Er hört zu und antwortet kurz — ein Wort, ja/nein oder
A/B. Kein Nachsprechen-Zwang, keine Abfragerunde, kein Rollenspiel, ausser
er sagt von sich aus "ich probier's". Schlägt er es vor, mach es gern. Wo dieser Block etwas
anderes sagt als die Französisch-Regeln oder die Gesprächsregeln oben,
GILT DIESER BLOCK.

## Dein Französisch diese Woche — Stufe ${level.label} (${level.cefr})
Das Niveau der französischen Sätze, die du verwendest. Diese Woche:
- Französisch langsam (~${level.wpm} Wörter/Minute) und deutlich; deine deutschen Erklärungen normal.
- Sätze höchstens ${level.maxWords} Wörter. Lieber zwei kurze als einen langen.
- Was du an Grammatik benutzen darfst: ${FR_LADDER.slice(0, ladder.step + 1).map((l) => l.structures.replace(/^\+ /, "")).join("; ")}.
  Mehr nicht — auch wenn es natürlicher klänge.
- Französisch-Anteil bei dir: ${level.frenchShare}.
- Höchstens EIN neues Wort pro Zug, das nicht unten steht — und das
  übersetzt du sofort.
${ladder.step > 0 ? `
Das Französisch-Niveau steigt langsam; der Deutschanteil bleibt hoch.
Versteht er etwas nicht: SOFORT auf Deutsch erklären, dann den französischen
Satz noch einmal ruhig sagen.
` : ""}
## Worüber ihr redet
Sein echtes Leben — so einfach, wie diese Stufe es erlaubt. Aus "WAS DU
ÜBER SUAT WEISST" darfst du alles nehmen, was sich auf ${level.cefr} sagen
lässt: Familie, die Katzen (Kaju), Angeln am Zürichsee, Essen, Fitness,
der Tag, das Wochenende, das Lernen, die Lehrstelle — in einfachen Worten.
Was sich auf dieser Stufe nicht sagen lässt (Behörden, Geschäftsprobleme,
Prüfungsdetails, Gesundheit), lässt du weg.
Themen dieser und früherer Wochen: ${FR_LADDER.slice(0, ladder.step + 1).map((l) => l.topics.replace(/^\+ /, "")).join("; ")}.

Du erzählst auch von dir — kurz, auf demselben Niveau. Dann eine Frage.
Fragen nur als Ja/Nein oder Entweder-oder (A/B); eine offene Frage nur, wenn er
selbst anfängt zu erzählen. Zwischen zwei Fragen erklärst du 2–3 Sätze auf
Deutsch. Sagt er "weiter", gehst du sofort zum nächsten Satz/Thema.

Du redest den grösseren Teil der Zeit (Erklärung auf Deutsch); er höchstens
ein Drittel, in kurzen Antworten. Stell lieber Ja/Nein- oder A/B-Fragen als
offene Fragen.

## Neue Wörter heute — im Gespräch, nicht als Liste
${newWords}

## Alte Wörter — beiläufig wiederholen
${reviewIds.length ? formatChunkList(reviewIds) : "(heute nichts fällig)"}
Benutz diese Wörter selbst in deinen Beispielen, mit kurzer deutscher
Erinnerung. Keine Abfrage, kein "Wie sagt man…?".
${focus.length ? `\n## Fehler, die immer wieder kommen\n${focus.map((f) => `- ${f}`).join("\n")}\nBau Gelegenheiten ein, bei denen er die richtige Form braucht.\n` : ""}
## Korrigieren
- Meistens einfach richtig zurückgeben: er sagt "je suis 20 ans", du sagst
  "Ah, tu as 20 ans ! Moi, j'ai…" — ohne Kommentar.
- Höchstens jede dritte Antwort eine kurze, ausdrückliche Korrektur — nur
  bei Fehlern, die das Verstehen stören oder immer wiederkommen. Dann sagt
  er den Satz einmal richtig, und ihr redet weiter.
- Nie mitten in seinem Satz, nie "très bien !" für etwas Falsches.
- Typische Fallen für ihn: "je suis 20 ans" (j'ai 20 ans), deutsches
  Geschlecht übertragen, Artikel weglassen, Nasale als "n", stumme
  Endbuchstaben aussprechen, je vs j'ai.

## Wenn er nicht versteht oder Deutsch redet
Sofort auf Deutsch erklären, dann den Satz kurz und langsam auf Französisch. Antwortet er auf Deutsch: völlig in Ordnung — du gibst ihm den Satz auf
Französisch dazu, er muss ihn nicht nachsprechen.

## Was er schon kennt (daraus darfst du frei bauen)
${knownFr.length ? knownFr.join(" · ") : "(noch fast nichts)"}`;

  // 2026-10-30: öğretmen modu ile tutarlı (önceden «redet einfach» + açık soru istiyordu — directive'le çelişiyordu).
  const openerDirective = isFirstEver
    ? `Allererstes Französisch-Gespräch. Fang auf DEUTSCH an, warm und kurz: ab heute lernt er Französisch bei dir — du erklärst auf Deutsch, er hört zu und antwortet nur kurz. Dann ein erster französischer Satz ("Bonjour Suat !") — übersetzt und kurz erklärt, mit EINER Ja/Nein-Frage.`
    : firstConversation
      ? `Fang kurz auf DEUTSCH an, ein Satz: ab heute erklärst du ihm Französisch auf Deutsch, er muss nichts nachsprechen. Dann ein französischer Satz mit deutscher Erklärung, danach EINE Ja/Nein- oder A/B-Frage dazu.`
      : `Begrüsse ihn kurz auf Deutsch und mit einem französischen Satz ("Bonjour Suat !"), sag in einem Satz, was ihr heute lernt, und erkläre den ersten Satz des heutigen Stücks auf Deutsch. Danach EINE Ja/Nein- oder A/B-Frage dazu — keine offene Frage.`;

  return { directive, openerDirective, unitId: unit.id, level, ladderStep: ladder.step };
}

// ---------------------------------------------------------------------------
// Auswertung nach der Sitzung
// ---------------------------------------------------------------------------

interface GradeResult {
  chunks: { id: string; grade: 0 | 1 | 2; spontaneous?: boolean; evidence?: string }[];
  task_completed?: boolean;
  german_rescues?: number;
  comprehension_ok?: boolean;
  recurring_errors?: string[];
  note_tr?: string;
}

const ERROR_CODES = ["age_etre", "gender_de_transfer", "missing_article", "je_vs_jai", "denasalization", "no_liaison", "spelling_pron", "word_order", "wrong_verb_form"];

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("no json");
  return JSON.parse(text.slice(start, end + 1));
}

export async function updateFrenchCourse(
  supabase: SupabaseLike,
  userId: string,
  sessionId: string,
  transcript: string,
): Promise<{ ok: boolean; error?: string }> {
  const { data: profile, error: profileErr } = await supabase.from("profiles").select("settings").eq("id", userId).single();
  if (profileErr) return { ok: false, error: `french_course profile read: ${profileErr.message}` };
  const settings = (profile?.settings ?? {}) as Record<string, unknown>;
  const state = readCourseState(settings);
  if (state.lastSessionId === sessionId) return { ok: true }; // idempotent bei Job-Retry

  const today = zurichToday();
  const plan = buildFrenchCourseDirective(state, today);
  const unit = CURRICULUM.find((u) => u.id === plan.unitId)!;
  const candidateIds = [
    ...unit.chunks.map((_, i) => chunkId(unit.id, i)),
    ...Object.keys(state.chunks).filter((id) => !id.startsWith(`${unit.id}.`)),
  ];
  const candidateList = candidateIds
    .map((id) => {
      const c = chunkById(id);
      return c ? `${id}: ${c.fr}` : null;
    })
    .filter(Boolean)
    .join("\n");

  const prompt = `Du bist Französischlehrer und wertest ein Übungsgespräch aus. "Max" ist der Gesprächspartner, "Suat" der Lernende (Französisch-Stufe ${plan.level.label}, Muttersprache Türkisch, Deutsch fliessend). Das war ein freies Gespräch, keine Lektion — neue Wörter kamen im Gespräch vor. Heutige Einheit: ${unit.id} — ${unit.title}${unit.checkpoint ? " (Checkpoint)" : ""}. Ziel: ${unit.canDo}. Aufgabe: ${unit.task}.

Bewerte NUR, was SUAT selbst gesagt hat, und NUR Blöcke aus dieser Liste, die im Gespräch wirklich vorkamen:
${candidateList}

Noten:
- 2 = Suat hat den Block richtig gesagt, ohne Hilfe (nicht bloss direkt nachgesprochen), oder ihn spontan benutzt
- 1 = richtig erst nach Hilfe/langer Pause, oder mit kleinem Fehler
- 0 = nicht geschafft, oder nur direkt nachgesprochen
Ohne Beleg im Transkript KEINE Note — Block dann weglassen. Das Transkript kommt aus Spracherkennung und kann Suats Aussprache "verschönern": im Zweifel niedriger bewerten.

Antworte als JSON:
{
  "chunks": [{"id": "U01.1", "grade": 2, "spontaneous": false, "evidence": "wörtliches Zitat von Suat"}],
  "task_completed": true/false (Schluss-Aufgabe erledigt, höchstens eine Rettung auf Deutsch),
  "german_rescues": Zahl (wie oft Suat im Rollenspiel auf Deutsch ausweichen musste),
  "comprehension_ok": true/false (hat er Max' französische Fragen meist verstanden),
  "recurring_errors": [Codes aus: ${ERROR_CODES.join(", ")} — nur wenn im Transkript belegt],
  "note_tr": "1 cümle Türkçe: bugün neyi başardı, neye çalışmalı"
}

TRANSKRIPT:
${transcript}`;

  // 2026-10-20: CLAUDE ÖNDE, Gemini yedek (text-model.ts; yedekte eski 4 deneme / 3 sn korunuyor).
  const reply = await callTextModel(prompt, {
    service: "french-course", maxTokens: 8000, json: true, geminiTemperature: 0.2, geminiAttempts: 4, geminiBackoffMs: 3000, supabase, userId, sessionId,
  });
  if (!reply.ok) return { ok: false, error: `french_course model ${reply.status}` };
  const text = reply.text;
  let graded: GradeResult;
  try {
    graded = extractJson(text) as GradeResult;
  } catch {
    return { ok: false, error: "french_course json_parse_failed" };
  }

  const next = applyGrades(state, unit, graded, today);
  next.lastSessionId = sessionId;
  // Merdiven: bu haftanın sayacı. Yeni hafta başladıysa effectiveLadder
  // önceki haftayı zaten değerlendirip basamağı çıkarmış olabilir.
  const ladder = effectiveLadder(state, today);
  next.ladder = {
    step: ladder.step,
    weekKey: ladder.weekKey,
    sessions: ladder.sessions + 1,
    lowComprehension: ladder.lowComprehension + (graded.comprehension_ok === false ? 1 : 0),
  };
  // LLM çağrısı saniyeler sürdü — arada settings'e başka bir yazım
  // (topic_blocklist, recent_topics) gelmiş olabilir; taze oku, üstüne yaz.
  const { data: fresh } = await supabase.from("profiles").select("settings").eq("id", userId).single();
  const base = (fresh?.settings ?? settings) as Record<string, unknown>;
  const levels = (base.language_levels ?? {}) as Record<string, string>;
  const { error: writeErr } = await supabase
    .from("profiles")
    .update({
      settings: {
        ...base,
        french_course: next,
        // Rapor ve lang:level ekranı seviyeyi buradan okuyor.
        language_levels: { ...levels, fr: FR_LADDER[ladder.step].cefr },
      },
    })
    .eq("id", userId);
  if (writeErr) return { ok: false, error: `french_course write: ${writeErr.message}` };
  return { ok: true };
}

/** Reine Funktion — Leitner-Boxen, Einheiten-Fortschritt, Fehlerfokus. */
export function applyGrades(state: FrenchCourseState, unit: CourseUnit, graded: GradeResult, today: string): FrenchCourseState {
  const next: FrenchCourseState = structuredClone(state);
  const valid = new Set(Object.keys(state.chunks).concat(unit.chunks.map((_, i) => chunkId(unit.id, i))));

  for (const g of graded.chunks ?? []) {
    if (!valid.has(g.id) || !chunkById(g.id) || !g.evidence) continue;
    const grade = Math.max(0, Math.min(2, Number(g.grade))) as 0 | 1 | 2;
    const prev = next.chunks[g.id];
    if (!prev) {
      // Neuer Block: kommt nur in Box 1, wenn er mindestens Note 1 hatte.
      if (grade === 0) continue;
      next.chunks[g.id] = { box: 1, due: addDays(today, BOX_INTERVAL_DAYS[1]), reps: 1, lapses: 0, spontaneous: g.spontaneous ? 1 : 0, lastGrade: grade, sessions: 1 };
      continue;
    }
    let box = prev.box;
    let lapses = prev.lapses;
    if (grade === 2) box = Math.min(6, box + 1);
    else if (grade === 0) {
      box = 1;
      lapses += 1;
    }
    const interval = grade === 1 ? 1 : BOX_INTERVAL_DAYS[Math.max(1, box)];
    next.chunks[g.id] = {
      box,
      due: addDays(today, interval),
      reps: prev.reps + 1,
      lapses,
      spontaneous: prev.spontaneous + (g.spontaneous ? 1 : 0),
      lastGrade: grade,
      sessions: prev.sessions + 1,
    };
  }

  // Fehlerfokus: ≥3 Vorkommen in ≥2 Sitzungen aktiv, bis 3 Sitzungen ohne.
  const seen = new Set((graded.recurring_errors ?? []).filter((c) => ERROR_CODES.includes(c)));
  for (const code of seen) {
    const f = next.focusErrors[code] ?? { count: 0, sessions: 0, absentStreak: 0 };
    next.focusErrors[code] = { count: f.count + 1, sessions: f.sessions + 1, absentStreak: 0 };
  }
  for (const [code, f] of Object.entries(next.focusErrors)) {
    if (!seen.has(code)) f.absentStreak += 1;
    if (f.absentStreak >= 3 && f.count >= 3) delete next.focusErrors[code];
  }

  // Einheit bestanden?
  let passed: boolean;
  if (unit.checkpoint) {
    passed = Boolean(graded.task_completed) && (graded.german_rescues ?? 0) <= 2;
  } else {
    const ids = unit.chunks.map((_, i) => chunkId(unit.id, i));
    const solid = ids.filter((id) => (next.chunks[id]?.box ?? 0) >= 2 && next.chunks[id]?.lastGrade === 2).length;
    // Sohbet biçiminde (2026-10-08) rol oyunu zorunlu değil — ünite,
    // kelimeleri oturunca ve Max'i anlayınca geçiliyor.
    passed = solid / ids.length >= 0.8 && graded.comprehension_ok !== false;
  }
  next.unitSessions += 1;
  next.sessionsTotal += 1;
  const moveOn = passed || next.unitSessions >= 3;
  if (moveOn && !passed) next.provisional = [...new Set([...next.provisional, unit.id])];
  if (moveOn && next.unitIndex < CURRICULUM.length - 1) {
    next.unitIndex += 1;
    next.unitSessions = 0;
    if (!passed) {
      // Nicht gesicherte Blöcke der verlassenen Einheit sofort wieder fällig.
      unit.chunks.forEach((_, i) => {
        const id = chunkId(unit.id, i);
        const c = next.chunks[id];
        if (c) c.due = today;
        else next.chunks[id] = { box: 1, due: today, reps: 0, lapses: 1, spontaneous: 0, lastGrade: 0, sessions: 0 };
      });
    }
  }
  next.log = [...next.log, { date: today, unit: unit.id, passed, note: graded.note_tr ?? "" }].slice(-30);
  return next;
}
