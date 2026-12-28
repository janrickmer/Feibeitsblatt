// feibeitsblatt.spec.mjs – kompletter Ablauf im echten Browser gegen den echten Worker (wrangler dev --local, lokale D1).
// Simuliert werden nur LanguageTool (page.route) und die KI (test/mock-ai.mjs als Anbieter „custom“, eingerichtet über
// die Oberfläche). Die Tests bauen aufeinander auf (eine Datenbank, eine Lehrkraft) → seriell, ein Worker.
import { test, expect } from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync, deflateSync } from "node:zlib";
import { createHash, pbkdf2Sync, hkdfSync, createDecipheriv } from "node:crypto";
import { expectedChecklist, expectedCheck, expectedCheckState, expectedHint, expectedSolution, parsePrompt } from "../mock-ai.mjs";
import { WIPPE_FIXED } from "../../worker/ai.js";
import jsQR from "jsqr";
import { deriveTeacherKeys, makeEnvelope, openPrivateKey, openEnvelope, deriveLiveKeys, openLive } from "../smoke.mjs";
import { makePng } from "../png.mjs";
import { escHull, b64url, overviewPdf } from "../escape-fixture.mjs";
import { MOCK_URL, MOCK_PORT, BASE_URL } from "./env.mjs";
import {
  UNKNOWN_CODE_MSG, NO_SOLUTION_NOTE, GREEN, RED, CK_ORANGE, openPage, closePage, confirmDialog, teacherLogin,
  lineHeightOf, gapAfterTask, mockState, mockReset, mockMode, mockRequests, mockCount, d1Query, scanState, isYouTubeUrl,
  LIVE_OFF_MSG, LIVE_SETUP_FAIL, liveUnavailable, chooseGroupHost, fillGroup, startGroupHost, openGroupSheet, joinGroup, startGroupLocal,
  bEdit, bDone,
} from "./helpers.mjs";

test.describe.configure({ mode: "serial" });

/* ---------- Testdaten (frei erfunden) ---------- */
const PW = "Lehrkraft-Passwort 2026!";
const NEW_PW = "Neues Passwort für 2027?";
const AI_KEY = "e2e-test-key-WXYZ";
const AI_MODEL = "openai/gpt-oss-120b";
const TITLE = "Das Gewissen – Ethik";
// solution = Vorschläge für die Checkliste (interner Feldname; früher „Auftrag an die KI“); hier als Stichpunkte – der Mock macht aus jeder Zeile einen Stichpunkt
const TASKS = [
  { text: "Erkläre, was das Gewissen ist.",
    solution: "- Innere Instanz des Menschen\n- Unterscheidet zwischen gut und böse\n- Meldet sich als schlechtes Gewissen" },
  { text: "Nenne ein Beispiel aus deinem Alltag,\nin dem sich dein Gewissen gemeldet hat.",
    solution: "- Konkrete Situation aus dem Alltag\n- Begründung, warum sich das Gewissen meldet" },
  { text: "Wie fühlst du dich, wenn du etwas falsch gemacht hast?", solution: "" },
];
const SOLUTION_LINES = TASKS.flatMap((t) => t.solution.split("\n").map((l) => l.replace(/^- /, "")).filter(Boolean));
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{3}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{3}$/;
// Schalter in index.html: Tippzeiten im Zwischenstand speichern (true) oder nur im Arbeitsspeicher halten (false)
const TT_KEEP = /\bconst TT_KEEP_IN_DRAFT = true;/.test(readFileSync(new URL("../../index.html", import.meta.url), "utf8"));
/* Ablauf-Kasten „So gehst du vor“ (oben auf dem Blatt) */
const STEP_LATE = "– nur direkt nach der Abgabe auf der Bestätigungsseite (nicht nach Neuladen oder „Neues Feibeitsblatt öffnen“)";
const STEPS_AI = ["Aufgaben bearbeiten", "KI-Feedback anfordern (freiwillig, empfohlen)", "Antworten mithilfe der Checkliste überarbeiten und erneut prüfen lassen", "Abgeben",
  "Lösungen herunterladen " + STEP_LATE];
const STEPS_NO_AI = ["Aufgaben bearbeiten", "Abgeben", "Lösungen herunterladen " + STEP_LATE];
const STEP_FB_BLOCKED = "KI-Feedback anfordern (freiwillig, empfohlen – gerade nicht möglich)";   // kein KI-Dienst eingerichtet bzw. Grund gemeldet
/* Tippzeiten im Zwischenstand: je Antwort (bzw. erster Fassung) genau so viele Werte wie Zeichen – oder gar keine (Schalter aus) */
function expectDraftTyping(d, answers, first) {
  if (!TT_KEEP) { expect(d.typing).toBeUndefined(); return; }
  expect(d.typing.v).toBe(1);
  expect(d.typing.answers.map((b) => Buffer.from(b, "base64").length)).toEqual(answers.map((a) => a.length));
  if (first) expect(d.typing.first.map((b) => Buffer.from(b, "base64").length)).toEqual(first.map((a) => a.length));
  else expect(d.typing.first).toBeNull();
}

// Schüler:in A: tippt Kürzel klein/groß gemischt, überarbeitet nach dem Feedback
const A = {
  input: { vorname: "max", nachname: "MU", geb: "--05-04", klasse: " 8b " },
  person: { vorname: "Max", nachname: "Mu", geburtsdatum: "--05-04", klasse: "8b" },
  lines1: ["Das Gewissn ist eine innere Instanz.", "Es unterscheidet zwischen gut und böse.", "Man hört es im Kopf."],
  line4: "Das finde ich sehr toll.",
  a2start: "Eine konkrete ", a2rest: "Situation: Ich habe meine Schwester angelogen.",
  a3: "Ich fühle mich schlecht und entschuldige mich.",
  rev1: "\nEs meldet sich als schlechtes Gewissen.",
  rev2: " Die Begründung: Lügen ist unfair.",
};
A.first = [[...A.lines1, A.line4].join("\n"), A.a2start + A.a2rest, A.a3];
A.final = [A.first[0] + A.rev1, A.first[1] + A.rev2, A.first[2]];
// LanguageTool-Attrappe: Gewissn → Gewissen, „gut und böse“ → „Gut und Böse“; Stilhinweis „sehr toll“ bleibt
const A_LT = "Das Gewissen ist eine innere Instanz.\nEs unterscheidet zwischen Gut und Böse.\nMan hört es im Kopf.\nDas finde ich sehr toll.";

// Schüler:in B: Umlaute im Kürzel, andere Klasse; gibt ohne Überarbeitung ab
const B = {
  input: { vorname: "özg", nachname: "ün", geb: "--01-15", klasse: "7a" },
  person: { vorname: "Özg", nachname: "Ün", geburtsdatum: "--01-15", klasse: "7a" },
  first: ["Das Gewissen ist eine innere Stimme.", "Keine Ahnung, ehrlich gesagt.", "Schlecht, dann rede ich darüber."],
};
B.final = B.first.slice();
// Schüler:in C: Die KI fällt zweimal aus → Abgabe ohne KI-Feedback (sortiert als Letzte: Klasse 9c)
const C = {
  input: { vorname: "lea", nachname: "sc", geb: "--02-29", klasse: "9 c" },   // „9 c“ → Klasse 9c; Geburtstag am 29. Februar
  person: { vorname: "Lea", nachname: "Sc", geburtsdatum: "--02-29", klasse: "9c" },
  first: ["Das Gewissen sagt mir, was richtig ist.", "Ich habe einmal gelogen und mich danach schlecht gefühlt.", "Ich schäme mich dann."],
};
// Schüler:in D: holt nur das KI-Feedback und gibt nicht ab → „Erstversuch ohne Überarbeitung“ (orange in der Lehrkraft-Ansicht)
const D = {
  input: { vorname: "tom", nachname: "ze", geb: "--02-02", klasse: "9c" },
  person: { vorname: "Tom", nachname: "Ze", geburtsdatum: "--02-02", klasse: "9c" },
  first: ["Das Gewissen ist so etwas wie ein innerer Richter.", "Ich habe beim Test abgeschrieben und mich danach mies gefühlt.", "Ich will es dann wiedergutmachen."],
};
// Schüler:in E: die KI bleibt ausgelastet → bricht das Warten zweimal ab, sieht dann den Grund (gibt nicht ab)
const E = {
  input: { vorname: "ida", nachname: "kr", geb: "--09-09", klasse: "8b" },
  first: ["Das Gewissen ist wie eine innere Stimme.", "Ich habe gelogen.", "Nicht gut."],
};
const RECIPIENT_SUFFIX = " (Betreiber und Sitz: vom Betreiber dieser Seite zu prüfen)";   // Empfänger-Label des eigenen Dienstes
// Empfänger-Satz in den Dialogen (Einzelarbeit), wenn nur die Mock-KI eingerichtet ist (Anbieter „custom“ unter MOCK_URL)
const RS_MOCK = "Deine Antworten gehen – ohne Namenskürzel, Geburtstag und Klasse – über den Server dieser Seite an den KI-Dienst „" + new URL(MOCK_URL).host + RECIPIENT_SUFFIX + "“.";
// Datenschutzhinweis: was beim KI-Feedback an die KI geht (Abgleich mit der Checkliste; nach der Abgabe nichts mehr)
const CK_SEND = " Die KI vergleicht deine Antworten dabei mit der Checkliste deiner Lehrkraft – zu jeder Aufgabe bis zu 5-mal (beim Lückentext 3-mal); " +
  "mit „Ausführlichere Hinweise erhalten“ gehen die geprüfte Antwort und das Ergebnis der Prüfung noch einmal auf demselben Weg an die KI. Nach der Abgabe geht nichts mehr an die KI.";
// KI-Einstellungen: Workers AI ohne Schlüssel; Reserve im selben Cloudflare-Konto
const KEYLESS_HINT = "Kein API-Schlüssel nötig – der Server nutzt Workers AI in seinem eigenen Cloudflare-Konto.";
const AI_SAME_ACCOUNT = "Cloudflare Workers AI ist schon der erste Anbieter. Eine Reserve im selben Cloudflare-Konto bringt kein zusätzliches Kontingent – bitte einen anderen Anbieter wählen.";
const AI_SAME_RESERVE = "Die Reserve-KI ist schon Cloudflare Workers AI – beide teilten sich dasselbe Kontingent des Cloudflare-Kontos. Bitte zuerst die Reserve ändern oder entfernen.";
const AI_MAIN_FIRST = "Bitte zuerst den ersten Anbieter speichern – die Reserve-KI springt nur für ihn ein.";
const CF_TIER = "Kostenloses Kontingent: 10.000 Neurons pro Tag für das ganze Cloudflare-Konto (Neustart 0:00 Uhr UTC).";
const CF_RECIPIENT = "Cloudflare, Inc. (San Francisco, USA) – betreibt auch den Server, der die Abgaben speichert";
const GROQ_RECIPIENT = "Groq LLC (USA) – Vertragspartner im EWR: Groq UK Limited (London); Datenhaltung in den USA, Verarbeitung auch in anderen Ländern";
const QUOTA_REASON = "KI-Kontingent für heute aufgebraucht";
const FB_VOLUNTARY = "Das KI-Feedback ist freiwillig – du kannst auch ohne KI-Feedback abgeben, ohne dass dir daraus ein Nachteil entsteht.";
const FIN_TEXT = "Wenn du alle Aufgaben bearbeitet hast, kannst du die KI um ein Feedback bitten – sie vergleicht deine Antworten mit der Checkliste deiner Lehrkraft. " + FB_VOLUNTARY;
const FIN_TEXT_AGAIN = "Hast du deine Antworten überarbeitet, kannst du sie erneut von der KI prüfen lassen – zu jeder Aufgabe bis zu 5-mal (beim Lückentext 3-mal). " + FB_VOLUNTARY;
const SUBMIT_AFTER = "Nach der Abgabe kannst du deine Lösungen herunterladen.";
const SUBMIT_HINT_NO_FB = "Du kannst auch ohne KI-Feedback abgeben. Deine Antworten werden verschlüsselt; nur deine Lehrkraft kann sie lesen. " + SUBMIT_AFTER;
const SUBMIT_HINT_FB = "Abgegeben werden beide Fassungen: deine Antworten vom ersten KI-Feedback und deine überarbeiteten Antworten. Alles wird verschlüsselt; nur deine Lehrkraft kann es lesen. " + SUBMIT_AFTER;
// Abgabe-Dialog mit KI-Feedback (nach der Abgabe geht nichts mehr an die KI)
const SUBMIT_DLG_FB = "Nach der Abgabe kannst du deine Antworten nicht mehr ändern. Abgegeben werden deine erste Fassung (vom ersten KI-Feedback) und deine überarbeitete Fassung – samt deinen KI-Feedbacks. An die KI wird dabei nichts gesendet.\n" + SUBMIT_AFTER;
// Hinweise unter dem KI-Feedback (Checkliste)
const CK_REVISE = "Grün markierte Punkte erfüllt deine Antwort schon. Orange markierte (mit dem Fragezeichen) fehlen noch, bei rot markierten (mit dem Kreuz) steht in deiner Antwort noch etwas Falsches. Ergänze und verbessere deine Antwort und lass sie danach erneut prüfen. " +
  "Wenn du fertig bist, klicke auf „Abgeben“ – abgegeben werden deine Antworten vom ersten KI-Feedback und deine überarbeiteten Antworten.";
// Hinweis unter der Checkliste: oks = erfüllt je Punkt, wrong = angesprochen, aber falsch je Punkt (sonst fehlt er noch)
const ckNoteOf = (oks, used, max = 5, wrong = []) => { const bad = oks.filter((x, k) => !x && wrong[k]).length, miss = oks.filter((x, k) => !x && !wrong[k]).length, left = max - used;
  return !miss && !bad ? "Deine Antwort erfüllt alle Punkte der Checkliste – prima!" + (left ? " Du kannst trotzdem noch an ihr feilen." : "")
    : (miss ? "Ergänze die orange markierten Punkte – sie fehlen noch in deiner Antwort. " : "") + (bad ? "Verbessere die rot markierten Punkte – dazu steht in deiner Antwort noch etwas Falsches. " : "") +
      (left ? `Danach kannst du sie noch ${left === 1 ? "einmal" : left + "-mal"} von der KI prüfen lassen.` : "Eine weitere KI-Prüfung gibt es zu dieser Aufgabe nicht mehr."); };
const DONE_PREP = "Deine Lösungen werden vorbereitet …";
// Abgabe-Dialog ohne KI-Feedback, wenn das KI-Feedback nicht möglich war (Grund) – bei der Abgabe geht nichts an die KI
const NO_FB_TAIL = " Du kannst es später noch einmal versuchen oder jetzt ohne KI-Feedback abgeben – ohne dass dir daraus ein Nachteil entsteht.\nNach der Abgabe kannst du deine Antworten nicht mehr ändern. Deine Antworten gehen verschlüsselt an deine Lehrkraft; sie sieht, dass das KI-Feedback nicht möglich war. Bei der Abgabe geht nichts an die KI.\n" + SUBMIT_AFTER;
const noFbDialog = (reason) => "Das KI-Feedback hat bisher nicht geklappt (" + reason + ")." + (reason === QUOTA_REASON ? NO_FB_TAIL.replace("später", "morgen") : NO_FB_TAIL);
const ORANGE = "rgb(184, 92, 0)";   // .st-first
// Rechtschreibprüfung: Selbstauskunft im Dialog (Altersgrenze des Anbieters) und Hinweis nach „Trifft nicht zu“
const LT_CONSENT = "Die Prüfung übernimmt LanguageTool (languagetool.org, Betreiber Learneo, Inc., USA). Dabei wird nur der Text dieser Antwort an LanguageTool gesendet – ohne deinen Namen oder deine Angaben, aber mit der Internetadresse deines Geräts. Die Prüfung ist freiwillig.\n\n" +
  "Laut Anbieter darfst du LanguageTool nur nutzen, wenn du\n• mindestens 18 Jahre alt bist oder\n• 16 oder 17 Jahre alt bist und deine Eltern es dir erlaubt haben.\n\n" +
  "Trifft das nicht auf dich zu, wähle „Trifft nicht zu“ – du schreibst und gibst ganz normal ab, ohne Nachteil.\nDie Bestätigung gilt, solange dieses Feibeitsblatt geöffnet ist.";
const LT_OFF = "Rechtschreibprüfung (LanguageTool): erst ab 16 Jahren – mit 16 und 17 nur mit Erlaubnis deiner Eltern.";
const LT_PRIVACY = "Die Rechtschreibprüfung ist freiwillig, laut Anbieter erst ab 16 Jahren (mit 16 und 17 nur mit Erlaubnis deiner Eltern) und läuft nur nach deiner Bestätigung";
const ATTEMPT = /^[0-9a-f]{16}$/;
// Datenschutz: verantwortlich ist der Betreiber (fest in index.html, window.FEIBEITSBLATT_OPERATOR – bei einer eigenen Installation
// hier dieselben Angaben eintragen), keine Schule; Kennzeichnung KI-erzeugter Inhalte
const OP = { name: "Jan-Rickmer Feindt", addr: "An der Bauna 30, 34270 Schauenburg, Deutschland", email: "j.feindt@kollegium.lg-ks.de" };
const OP_AUTH = "Der Hessische Beauftragte für Datenschutz und Informationsfreiheit, Gustav-Stresemann-Ring 1, 65189 Wiesbaden";
const OP_AUTH_URL = "https://datenschutz.hessen.de";
const OP_RESP = OP.name + ", " + OP.addr + ", E-Mail: " + OP.email + ". Feibeitsblatt ist ein privates, nicht kommerzielles und kostenloses Angebot – kein Angebot einer Schule.";
const OP_SHORT = "Verantwortlich ist " + OP.name + " – Feibeitsblatt ist ein privates, kostenloses Angebot.";
const OP_COMPLAIN = "Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren – für den Betreiber zuständig ist: " + OP_AUTH + ", datenschutz.hessen.de (öffnet in neuem Tab).";
const OP_INFO = "Verantwortlich für den Datenschutz: " + OP.name + " (Betreiber dieser Seite, privates Angebot). ";
// Rechtsgrundlagen (du-Form): Bearbeiten/Abgeben/KI-Feedback (b), Tippzeiten (f, Widerspruch per Schalter), LanguageTool (a),
// Aufruf/Missbrauchsschutz (f), Speicher im Browser (§ 25 TDDDG – nur Angaben und Antworten im Zwischenstand, nicht die Tippzeiten)
const TT_USE = "nur als Anlass für ein Gespräch über die Arbeitsweise – nicht für Noten und nicht bei einem Täuschungsverdacht";
const TT_SWITCH = "Tippzeiten für dieses Feibeitsblatt nicht messen", TT_SWITCH_G = "Tippzeiten für euer Feibeitsblatt nicht messen";
// Tippzeiten im ausführlichen Hinweis (du-Form, Blatt mit KI-Feedback): Zweck, Wirkung und Geltungsbereich des Schalters für den
// Widerspruch – was zum Zwischenstand gesagt wird, folgt dem Schalter TT_KEEP_IN_DRAFT (beide Stellungen)
const TT_PURPOSE = "Beim Schreiben misst diese Seite außerdem die Tippzeiten – wie viel Zeit zwischen zwei eingegebenen Zeichen vergeht –, um den Schreibprozess sichtbar zu machen: " +
  "Deine Lehrkraft sieht deine Antworten farbig markiert und den Anteil roter und eingefügter Zeichen in Prozent (je Aufgabe und für die ganze Abgabe); rot sind Zeichen, die sehr schnell oder zusammen mit anderen in einem Zug entstanden sind, zum Beispiel " +
  "durch Wortvorschläge, Autokorrektur, Diktat oder einen übernommenen Korrekturvorschlag des Browsers. Text einzufügen ist erlaubt; was du aus der Zwischenablage einfügst, sieht deine Lehrkraft zusätzlich gelb markiert. So kann sie bei Auffälligkeiten mit dir über deine Arbeitsweise sprechen. " +
  "Die Färbung dient " + TT_USE + "; sie ist kein Beweis, und es gibt keine automatische Entscheidung. Beim Schreiben zeigt dir die Seite die Messung nicht an.";
// erste Ebene (Kurzfassung auf dem Angaben-Bildschirm und in der Vorschau der Lehrkraft, Hinweis im Schreibbereich): zur Tippzeit-Messung
// genau dieser eine neutrale Satz (Gruppe auf dem Angaben-Bildschirm: „ihr“-Form) – Schalter, Wirkung und Geltungsbereich stehen im
// eigenen Abschnitt „Widerspruch gegen die Tippzeit-Messung“ des ausführlichen Hinweises (Entscheidung des Betreibers, zweite Fassung)
const TT_SHORT = "Beim Schreiben misst diese Seite außerdem die Tippzeiten und markiert eingefügten Text für deine Lehrkraft; widersprechen kannst du unter „Alle Informationen zum Datenschutz“.";
const TT_SHORT_G = "Beim Schreiben misst diese Seite außerdem die Tippzeiten und markiert eingefügten Text für eure Lehrkraft; widersprechen könnt ihr unter „Alle Informationen zum Datenschutz“.";
const TT_OBJ_HEAD = "Widerspruch gegen die Tippzeit-Messung";
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NO_TT = /Tippzeit|misst|Messung|gemessen|Zeitmess|Schreibprozess|widersprech|Widerspruch|Schalter|Haken/i;
// Feibeitsblatt als Finale eines Escape-Rooms: Sätze im Datenschutzhinweis (ein Blatt mit Namen, „Impressum & Datenschutz“ allgemein)
const ESC_PURPOSE = (name) => `Dieses Feibeitsblatt ist das Finale des Escape-Rooms „${name}“: Damit du nichts noch einmal eintragen musst, übernimmt diese Seite deine Angaben und Ergebnisse aus dem Escape-Room, und deine Lehrkraft sieht, wie du die Stationen gelöst hast.`;
const ESC_PURPOSE_GENERAL = "Ist ein Feibeitsblatt das Finale eines Escape-Rooms, übernimmt diese Seite deine Angaben und Ergebnisse aus dem Escape-Room, damit du nichts noch einmal eintragen musst, und deine Lehrkraft sieht, wie du die Stationen gelöst hast.";
const ESC_DATA = (name) => `Bei einem Escape-Room-Finale übernimmt diese Seite aus dem Escape-Room${name ? ` „${name}“` : ""} deinen vollen Namen, dein Geburtsdatum, deine Klasse, deinen Bestätigungscode und deine Ergebnisse ` +
  "(je Station die Zahl der Versuche und die Fehler im ersten Versuch mit deinen Antworten, die Lösungserläuterungen, wann du fertig warst und wann du Zwischenstand-Dateien des Escape-Rooms genutzt hast). " +
  "Daraus bildet sie deine Kürzel und deinen Geburtstag ohne Jahr. Sie gehören zum Bearbeiten und Abgeben (Art. 6 Abs. 1 Buchst. b DSGVO; im Zwischenstand auf diesem Gerät § 25 Abs. 2 Nr. 2 TDDDG).";
const ESC_TEACHER = "Bei einem Escape-Room-Finale bekommt deine Lehrkraft verschlüsselt auch deine Ergebnisse aus dem Escape-Room und ob die Prüfsumme des Datensatzes stimmt – nicht deinen vollen Namen, " +
  "dein Geburtsdatum, deinen Bestätigungscode oder die Lösungserläuterungen. Gespeichert werden diese Ergebnisse wie deine Antworten nur verschlüsselt bei Cloudflare (Server und Datenbank dieser Seite). " +
  "An einen KI-Dienst gehen die Daten aus dem Escape-Room nie.";
const ESC_MAIL = "Nur wenn deine Abgabe bei einem Escape-Room-Finale wegen eines technischen Fehlers scheitert und du deine Abschluss-PDF per E-Mail schickst: der Betreiber (" + OP.name + ", E-Mail " + OP.email + "). " +
  "Die Datei enthält deinen vollen Namen, dein Geburtsdatum, deinen Bestätigungscode, deine Antworten, das KI-Feedback und deine Ergebnisse aus dem Escape-Room; sie geht unverschlüsselt über deinen E-Mail-Anbieter und den des Betreibers.";
const ESC_STAY = "Bei einem Escape-Room-Finale stehen dein voller Name, dein Geburtsdatum und dein Bestätigungscode bis zur Abgabe auch in deinem Zwischenstand (sicherst du ihn online, verschlüsselt auch auf dem Server) und in jeder Zwischenstand-PDF-Datei, " +
  "die du sicherst, und – wenn du sie herunterlädst – in deiner Abschluss-PDF; diese Dateien löschst du selbst. Der Link aus dem Escape-Room enthält dieselben Daten: Diese Seite entfernt ihn " +
  "sofort aus der Adresszeile, im Verlauf deines Browsers bleibt er aber in der Regel stehen – lösche ihn dort auf einem geteilten Gerät. " +
  "Ist die Synchronisierung des Verlaufs eingeschaltet (z. B. über ein Google- oder Firefox-Konto), gelangt er auch dorthin. " +
  "Schickst du deine Abschluss-PDF nach einer gescheiterten Abgabe per E-Mail an den Betreiber, bewahrt der Betreiber sie auf, bis deine Lehrkraft sie übernommen hat.";
// Kurzfassung (Locator): genau einmal der Satz, sonst kein Wort zur Messung
async function expectTtShort(loc, sentence = TT_SHORT) {
  const txt = await loc.textContent();
  expect(txt.split(sentence).length - 1, txt).toBe(1);
  expect(txt.split(sentence).join(" ")).not.toMatch(NO_TT);
}
// … und sonst nirgends, solange „Alle Informationen zum Datenschutz“ zu ist: alles Sichtbare (innerText lässt den Inhalt eines
// geschlossenen details weg), dazu Namen und Beschreibungen sichtbarer Elemente (aria-label, title, placeholder, alt und die Texte
// hinter aria-labelledby/-describedby), auch in einem offenen Dialog; n = wie oft der Satz sichtbar ist (eine Kurzfassung je Bildschirm)
async function expectOnlyTtShort(page, where, n = 1) {
  const r = await page.evaluate(([src, shorts]) => {
    const re = new RegExp(src, "i"), out = [], strip = (x) => shorts.reduce((y, k) => y.split(k).join(" "), x);
    const text = document.body.innerText;
    let count = 0; for (const k of shorts) count += text.split(k).length - 1;
    for (const d of document.querySelectorAll("details.privfull")) if (d.open && d.checkVisibility()) out.push("offen: " + (d.parentElement.id || d.id));
    for (const line of strip(text).split("\n")) if (re.test(line)) out.push(line.trim());
    for (const el of document.querySelectorAll("[aria-label], [title], [placeholder], [alt], [aria-labelledby], [aria-describedby]")) {
      if (!el.checkVisibility()) continue;
      for (const a of ["aria-label", "title", "placeholder", "alt"]) { const v = el.getAttribute(a); if (v && re.test(strip(v))) out.push(a + ": " + v); }
      for (const a of ["aria-labelledby", "aria-describedby"]) {
        for (const id of (el.getAttribute(a) || "").split(/\s+/).filter(Boolean)) {
          const t = document.getElementById(id);
          if (t && re.test(strip(t.textContent))) out.push(a + " #" + id + ": " + t.textContent.trim());
        }
      }
    }
    return { out, count };
  }, [NO_TT.source, [TT_SHORT, TT_SHORT_G]]);
  expect(r.out, where).toEqual([]);
  expect(r.count, where).toBe(n);
}
const BACKUP = "bis zu 7 Tage (bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage)";
const TT_EFFECT = "Setzt du den Haken, misst diese Seite bei diesem Feibeitsblatt keine Tippzeiten mehr, markiert eingefügten Text nicht mehr und verwirft die schon gemessenen Tippzeiten" + (TT_KEEP ? " – auch in deinem Zwischenstand" : "") + ". " +
  "Einen schon an deine Lehrkraft gesendeten Erstversuch ersetzt sie durch einen ohne Tippzeiten; die alte Fassung bleibt verschlüsselt noch " + BACKUP + " in der Datensicherung der Datenbank. " +
  "Bei deiner Abgabe sieht deine Lehrkraft dann „ohne Messung (widersprochen)“ – das ist dein Recht und für deine Lehrkraft kein Anlass für einen Verdacht. " +
  "Nimmst du den Haken wieder weg, misst die Seite erst ab dann wieder.";
const TT_SCOPE = "Der Haken gilt für deine Bearbeitung auf diesem Gerät und für Zwischenstand-PDF-Dateien, die du danach sicherst. " +
  "Fängst du auf einem anderen Gerät oder nach „Abbrechen und Zwischenstand löschen“ neu an, setze ihn erneut. " +
  (TT_KEEP ? "Eine schon gesicherte Zwischenstand-PDF-Datei enthält die bisherigen Tippzeiten weiter – lösche sie und sichere den Zwischenstand bei Bedarf neu. " : "") +
  "Einen Erstversuch, den du auf einem anderen Gerät gesendet hast, kann diese Seite nicht ersetzen – wende dich dafür an deine Lehrkraft (sie kann ihn löschen). " +
  "Nach der Abgabe lassen sich die Tippzeiten nur zusammen mit deiner ganzen Abgabe löschen – wende dich für einen Widerspruch dann an deine Lehrkraft oder an den Betreiber.";
// „Welche Daten?“: Zugriff auf das Gerät im Sinne von § 25 TDDDG – nur die Tatsache (Zwischenstand nur mit TT_KEEP_IN_DRAFT); nach der
// Abgabe hält die Seite keine Tippzeiten mehr (nach der Abgabe wird nichts nachgereicht)
const TT_ACCESS = "Für die Tippzeiten liest diese Seite beim Schreiben in deinem Browser die Zeitpunkte deiner Eingaben und ob du Text eingefügt hast aus" +
  (TT_KEEP ? ", hält sie bis zur Abgabe im Arbeitsspeicher und speichert die Tippzeiten bis zur Abgabe auch in deinem Zwischenstand in diesem Browser" : " und hält sie bis zur Abgabe im Arbeitsspeicher") +
  " (nach einem Widerspruch nicht mehr) – das ist ein Zugriff auf dein Gerät im Sinne von § 25 TDDDG.";
// „Wie lange …?“: Tippzeiten im Zwischenstand und in einer Zwischenstand-PDF (die bleibt, bis sie gelöscht wird) – nur mit TT_KEEP_IN_DRAFT
const TT_STAY = "Die Tippzeiten gehören zu Erstversuch und Abgabe und werden mit ihnen gelöscht; " + (TT_KEEP
  ? "bis zur Abgabe stehen sie auch in deinem Zwischenstand – und in jeder Zwischenstand-PDF-Datei, die du sicherst, bis du sie löschst."
  : "bis zur Abgabe hält diese Seite sie nur im Arbeitsspeicher – in deinem Zwischenstand und in einer Zwischenstand-PDF-Datei stehen sie nicht.");
// Rechtsgrundlagen: Tippzeiten eigene Grundlage (Buchst. f); Buchst. b und § 25 TDDDG nehmen sie ausdrücklich aus
const ttWhere = (your, withAi) => [TT_KEEP && "in " + your + " Zwischenstand", withAi && "im Erstversuch", "in der Abgabe"].filter(Boolean).join(", ").replace(/, (?=[^,]*$)/, " und ");
// Buchst. b nimmt die Tippzeiten aus – ohne TT_KEEP nur bei Erstversuch und Abgabe (im Zwischenstand stehen dann keine)
const ttOutB = (withAi) => " (" + (TT_KEEP ? "" : withAi ? "bei Erstversuch und Abgabe " : "bei der Abgabe ") + "außer den Tippzeiten darin, siehe nächster Punkt)";
const privBases = (withAi, deliver) => [
  "Bearbeiten und Abgeben – deine Angaben (bei Partner- oder Gruppenarbeit auch die Kürzel der anderen), dein Zwischenstand (auch der online gesicherte)" + (withAi ? ", der Erstversuch" : "") + " und die Abgabe" + ttOutB(withAi) +
    (withAi ? " – und das KI-Feedback, wenn du es anforderst: " : ": ") + "Art. 6 Abs. 1 Buchst. b DSGVO. Du nutzt dieses kostenlose Angebot und forderst " +
    (withAi ? "das KI-Feedback selbst an." : "es selbst an."),
  "Tippzeiten (wie viel Zeit zwischen zwei eingegebenen Zeichen vergeht und ob Text eingefügt wurde; sie stehen " + ttWhere("deinem", withAi) + "): " +
    "Art. 6 Abs. 1 Buchst. f DSGVO – das berechtigte Interesse, den Schreibprozess sichtbar zu machen, damit deine Lehrkraft bei Auffälligkeiten mit dir über deine Arbeitsweise sprechen kann; " +
    "die Tippzeiten dienen " + TT_USE + ". Der Messung kannst du widersprechen – mit dem Schalter „" + TT_SWITCH + "“ (siehe „" + TT_OBJ_HEAD + "“).",
  "Rechtschreibprüfung (LanguageTool): deine Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO. Du gibst sie mit dem Klick auf „Rechtschreibung und Grammatik prüfen“ und deiner Bestätigung im Dialog – ohne Bestätigung wird nichts gesendet. " +
    "Du kannst sie jederzeit für die Zukunft widerrufen, indem du die Prüfung nicht mehr nutzt.",
  "Aufruf und Auslieferung dieser Seite (" + deliver + ") und Schutz vor Missbrauch und Überlastung (Zähler mit unkenntlich gemachter IP-Adresse): Art. 6 Abs. 1 Buchst. f DSGVO – " +
    "das berechtigte Interesse, die Seite sicher und zuverlässig bereitzustellen. Dagegen kannst du Widerspruch einlegen (siehe „Deine Rechte“).",
  "Speichern im Browser deines Geräts (dein Zwischenstand" + (TT_KEEP ? " – außer den Tippzeiten darin –" : "") + ", die Häkchen einer Checkliste): § 25 Abs. 2 Nr. 2 TDDDG – für die von dir gewünschte Funktion unbedingt erforderlich.",
];
const DELIVER_WORKER = "über Cloudflare; die Checklisten-Seite über GitHub Pages";   // Tests: die Seite kommt vom Worker, der QR-Code führt auf GitHub Pages
const PRIV_HEADS = ["Wer ist verantwortlich?", "Wozu werden deine Daten verarbeitet?", "Rechtsgrundlage", "Welche Daten?",
  "Wer bekommt die Daten?", "Wie lange werden die Daten gespeichert?", "Musst du mitmachen?", "Entscheidet die KI über dich?", TT_OBJ_HEAD, "Deine Rechte"];
// Angaben-Bildschirm einer Partner- / Gruppenarbeit: derselbe Hinweis in der „ihr“-Form
// (Partner- und Gruppenarbeit misst keine Tippzeiten: kein Abschnitt zum Widerspruch)
const PRIV_HEADS_GROUP = ["Wer ist verantwortlich?", "Wozu werden eure Daten verarbeitet?", "Rechtsgrundlage", "Welche Daten?",
  "Wer bekommt die Daten?", "Wie lange werden die Daten gespeichert?", "Müsst ihr mitmachen?", "Entscheidet die KI über euch?", "Eure Rechte"];
const KLASSE_HINT = "z. B. 8b oder E1. Deine Angaben gehen verschlüsselt an deine Lehrkraft, sobald du das KI-Feedback bekommst (als „Erstversuch“) – ohne KI-Feedback erst bei der Abgabe. Bis dahin bleibt dein Zwischenstand nur auf diesem Gerät – außer du sicherst ihn selbst online.";
const AI_SOURCE = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";
// Partner- / Gruppenarbeit: Texte in der „ihr“-Form dort, wo es um alle geht (Angaben, Datenschutz-Kurzfassung, Rechtschreibprüfung)
const MEMBERS_HINT = "Tragt für jede Person die ersten drei Buchstaben des Vornamens und die ersten zwei des Nachnamens in ein Feld ein, z. B. „MaxMu“ für Max Mustermann (bei kürzerem Vornamen den ganzen Vornamen). Tragt nur Personen ein, die mitarbeiten – alle sollten wissen, dass ihre Kürzel mit eurer Abgabe an die Lehrkraft gehen.";
const KLASSE_HINT_GROUP = "z. B. 8b oder E1. Eure Angaben gehen verschlüsselt an eure Lehrkraft, sobald ihr das KI-Feedback bekommt (als „Erstversuch“) – ohne KI-Feedback erst bei der Abgabe. Bis dahin liegen sie mit eurem gemeinsamen Stand verschlüsselt auf dem Server dieser Seite – lesbar nur mit eurem Zugangswort und Zahlencode.";
const LT_CONSENT_GROUP = "Die Prüfung übernimmt LanguageTool (languagetool.org, Betreiber Learneo, Inc., USA). Dabei wird nur der Text dieser Antwort an LanguageTool gesendet – ohne eure Namen oder eure Angaben, aber mit der Internetadresse eures Geräts. Die Prüfung ist freiwillig.\n\n" +
  "Laut Anbieter darf LanguageTool nur nutzen, wer\n• mindestens 18 Jahre alt ist oder\n• 16 oder 17 Jahre alt ist und die Erlaubnis der Eltern hat.\n\n" +
  "Trifft das auf alle in eurer Gruppe zu? Wenn nicht, wählt „Trifft nicht auf alle zu“ – ihr schreibt und gebt ganz normal ab, ohne Nachteil.\nDie Bestätigung gilt, solange dieses Feibeitsblatt geöffnet ist.";
const GROUP_DATA = "bei Partner- oder Gruppenarbeit die Kürzel aller Mitglieder (je die ersten Buchstaben von Vor- und Nachnamen) und die Klasse, kein Geburtstag – wer die Angaben einträgt, trägt die Kürzel der anderen mit ein, deshalb sollen alle in der Gruppe davon wissen.";
// GRUPPE_SHOTS_OUT=<Ordner> npm run test:e2e speichert Bildschirmfotos von Arbeitsform, Gruppen-Angaben und Lehrkraft-Liste (375 und 1280 px)
const SHOTS_OUT = process.env.GRUPPE_SHOTS_OUT || "";
async function shots(page, name, widths = [375, 1280], out = SHOTS_OUT) {
  if (!out) return;
  await mkdir(out, { recursive: true });
  const vp = page.viewportSize();
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(out, `${name}-${w}.png`), fullPage: true });
  }
  await page.setViewportSize(vp);
}
const DAYS = 14;   // Löschfrist, die die Lehrkraft in Test 1b speichert
const deDate = (ms) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(ms));
// KI-Kennzeichnung einer Box: [data-ai-generated, data-ai-content, data-digital-source-type] (null = nicht gekennzeichnet)
const aiMarks = (loc) => loc.evaluate((e) => [e.getAttribute("data-ai-generated"), e.getAttribute("data-ai-content"), e.getAttribute("data-digital-source-type")]);
// Aufbau einer im Browser erzeugten PDF-Datei prüfen: startxref → xref, jeder Eintrag zeigt auf „n 0 obj“, /Size stimmt, jede /Length
// endet genau vor „endstream“ → {s (Latin-1), count, objAt(n) → Text des Objekts}; info = Nummer des Info-Objekts
function pdfStructure(buf, info = 5) {
  const s = buf.toString("latin1");
  const sx = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(s)[1]);
  const head = /^xref\n0 (\d+)\n/.exec(s.slice(sx));
  expect(head, "xref an startxref").not.toBeNull();
  const count = Number(head[1]), rows = s.slice(sx + head[0].length).split("\n").slice(0, count), offs = [];
  expect(rows[0]).toBe("0000000000 65535 f ");
  for (let i = 1; i < count; i++) {
    expect(rows[i]).toMatch(/^\d{10} 00000 n $/);
    offs[i] = Number(rows[i].slice(0, 10));
    expect(s.slice(offs[i], offs[i] + String(i).length + 6), "xref-Eintrag " + i).toBe(i + " 0 obj");
  }
  expect(s).toContain("/Size " + count + " /Root 1 0 R /Info " + info + " 0 R");
  for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
    const start = m.index + m[0].length;
    expect(s.slice(start + Number(m[1]), start + Number(m[1]) + 10), "/Length bei Byte " + m.index).toBe("\nendstream");
  }
  return { s, count, objAt: (n) => s.slice(offs[n], s.indexOf("endobj", offs[n])) };
}

// privater Schlüssel der Lehrkraft (zum Entschlüsseln der Umschläge in D1)
async function teacherPriv(pw = PW) {
  const teacher = JSON.parse((await d1Query("SELECT value FROM settings WHERE key='teacher'"))[0].value);
  return openPrivateKey((await deriveTeacherKeys(pw, teacher.kdf)).encKey, teacher.encPrivateKey);
}
// Zeile(n) einer Bearbeitung in D1 (Kennung attempt): Umschlag, final_env (nur ältere Abgaben: finale KI-Rückmeldung) und final_at
// (Lösungen geholt – danach ist die Abgabe abgeschlossen)
const subRowsOf = (code, attempt) => d1Query(`SELECT id, stage, envelope, final_env, final_at FROM submissions WHERE sheet_code='${code}' AND attempt='${attempt}' ORDER BY id`);
// stage „feedback2“ (Nachreichen älterer Seiten) sendet diese Seite nie
const fb2Posts = async (x) => (await x.calls((e) => e.path === "/api/submit")).map((e) => JSON.parse(e.reqBody || "{}")).filter((b) => b.stage === "feedback2");

const S = { code: "", shown: "", sheetBodies: [], imgs: [], material: [], pdf: null, utPdf: null };   // gemeinsamer Zustand der Tests (imgs: Bilder, material: Material je Aufgabe, pdf: PDF-Datei zu Aufgabe 2, utPdf: Zwischenstand-PDF aus 3f für 3g)
// PDF-Datei der Lehrkraft zu Aufgabe 2 (600 KB → zwei Teile beim Hochladen und Herunterladen)
const PDF_BUF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(600 * 1024, 0x41), Buffer.from("\n%%EOF\n")]);
const PDF_NAME = "Arbeitsblatt- Zelle.pdf";   // aus „Arbeitsblatt: Zelle.pdf“ – Doppelpunkt ist in Dateinamen nicht erlaubt
// Material, das Test 1 im Editor erzeugt (Aufgabe 1 getippt und formatiert, Aufgabe 2 als HTML eingefügt)
const LINK_URL = BASE_URL + "/api/health";
const LINK_URL2 = LINK_URL + "?v=2";
const MATERIAL_1 = [
  [{ t: "Lies zuerst den " }, { t: "Textauszug", f: "b" }, { t: " und dann " }, { t: "diese Seite", f: "i" }, { t: ":" }],
  [{ t: "Hinweis:", f: "u" }, { t: " " }, { t: "Quelle 2", h: LINK_URL2 }, { t: " – Verlag" }],
];
const MATERIAL_2 = [[{ t: "Siehe " }, { t: "Kapitel 3", f: "b" }, { t: " und böse sowie " }, { t: "gut", h: "https://example.org/x" }, { t: "." }]];
const fmtBd = (b) => b.slice(5) + "." + b.slice(2, 4) + ".";   // "--05-04" → "04.05."
// Sichtbarer Text einer im Browser erzeugten PDF-Datei: alle „(…) Tj“ in Reihenfolge (WinAnsi-Oktal → Zeichen), mit Leerzeichen verbunden
const WIN = { 0x84: "„", 0x93: "“", 0x95: "•", 0x96: "–" };
const pdfDecode = (x) => x.replace(/\\([0-7]{3}|[\s\S])/g, (_, c) => (c.length === 3 ? WIN[parseInt(c, 8)] || String.fromCharCode(parseInt(c, 8)) : c));
const pdfShownText = (buf) => [...buf.toString("latin1").matchAll(/\(((?:\\[\s\S]|[^\\)])*)\) Tj/g)].map((m) => pdfDecode(m[1])).join(" ");
// Textzeilen einer (unkomprimierten) Lösungs-PDF: {color, bold, size, text} je „BT … rg /Fn s Tf … Td (…) Tj ET“
const pdfTextOps = (sol) => [...sol.matchAll(/BT ([\d. ]+?) rg \/F(\d) ([\d.]+) Tf [\d.-]+ [\d.-]+ Td \(((?:\\[\s\S]|[^\\)])*)\) Tj ET/g)]
  .map((m) => ({ color: m[1], bold: m[2] === "2", size: Number(m[3]), text: pdfDecode(m[4]) }));
// Text einer Aufgabe in der Lösungs-PDF (von „Aufgabe n“ bis zur nächsten Aufgabe; ohne Fußzeilen) – Zeilen mit Leerzeichen verbunden
function pdfTaskText(sol, n) {
  const ops = pdfTextOps(sol).filter((o) => !o.text.startsWith("Feibeitsblatt · "));
  const a = ops.findIndex((o) => o.bold && o.size === 13 && o.text === "Aufgabe " + n);
  expect(a, "Aufgabe " + n + " in der PDF").toBeGreaterThanOrEqual(0);
  let b = ops.findIndex((o, i) => i > a && o.bold && o.size === 13 && /^Aufgabe \d+$/.test(o.text));
  if (b < 0) b = ops.length;
  return { text: ops.slice(a, b).map((o) => o.text).join(" "), ops: ops.slice(a, b) };
}
/* Lösungs-PDF (seit dem 02.12.2026): je Aufgabe „Aufgabe n“ (fett), Aufgabenstellung (normal – bis 07.12.2026 fett), Antwort (grau hinterlegt), Checkliste der Lehrkraft (blauer Kasten)
   und Musterlösung (grüner Kasten; Lückentext und Weltkarte: „Lösung“); am Ende Sachlage, Fachbegriffe (oranger Kasten) und der Anhang */
const SOL_CK_HEAD = "Checkliste deiner Lehrkraft – das sollte eine gute Antwort enthalten:";
const SOL_MODEL_HEAD = "Musterlösung – so hätte eine Antwort aussehen können:";
// exp je Aufgabe: {answer?, points: [Punkte] | [], model: Text | "" , gap?: true (Kasten „Lösung“)}
function expectSolPdf(sol, exp, label = "Meine Antwort (abgegebene Fassung):") {
  exp.forEach((e, i) => {
    const { text, ops } = pdfTaskText(sol, i + 1);
    if (e.answer !== undefined) expect(text, "Aufgabe " + (i + 1)).toContain(label + " " + e.answer.replace(/\n/g, " "));   // Zeilen der Antwort: je eine Textzeile
    if (e.points.length) expect(text, "Aufgabe " + (i + 1)).toContain(SOL_CK_HEAD + " " + e.points.map((p) => "• " + p).join(" "));
    else expect(text, "Aufgabe " + (i + 1)).not.toContain(SOL_CK_HEAD);
    if (e.model) expect(text, "Aufgabe " + (i + 1)).toContain((e.gap ? "Lösung " : SOL_MODEL_HEAD + " ") + e.model);
    else expect(text, "Aufgabe " + (i + 1)).not.toContain(SOL_MODEL_HEAD);
    // Aufgabenstellung in normaler Schrift (/F1, 11 pt) direkt unter der fetten Überschrift „Aufgabe n“ (seit 08.12.2026; vorher fett)
    expect(ops[0] && ops[0].bold && ops[0].size === 13, "„Aufgabe n“ fett").toBe(true);
    expect(ops[1] && !ops[1].bold && ops[1].size === 11, "Aufgabenstellung normal").toBe(true);
  });
}
// Lösungsteil der Mock-KI (expectedSolution) in der PDF: Sachlage und Fachbegriffe
function expectSolRest(sol, nrs) {
  const e = expectedSolution(nrs), all = pdfTextOps(sol).filter((o) => !o.text.startsWith("Feibeitsblatt · ")).map((o) => o.text).join(" ");
  expect(all).toContain("Informationen zur Sachlage " + e.sachlage);
  expect(all).toContain("Fachbegriffe " + e.terms.map((x) => "• " + x.t + " " + x.d).join(" "));
}

/* KI-Feedback als Abgleich mit der Checkliste (#fb-n): Kopf, Punkte (grün/rot), Hinweis, ausführlichere Hinweise */
const CK_ALL_FIRST = "KI um ein Feedback bitten", CK_ALL_AGAIN = "Antworten erneut prüfen lassen", CK_ALL_DONE = "Keine KI-Prüfungen mehr übrig";
const CK_BTN_FIRST = "KI-Feedback nur zu dieser Aufgabe", CK_HINT_BTN = "Ausführlichere Hinweise erhalten";
const ckBtnText = (used, left) => (!used ? CK_BTN_FIRST : left ? `Erneut prüfen lassen (noch ${left}-mal)` : "Keine KI-Prüfung mehr übrig");
const checkOf = (page, n) => page.$eval("#fb-" + n, (box) => ({
  visible: !box.classList.contains("hidden"),
  head: box.querySelector(".ck-head") ? box.querySelector(".ck-head").textContent : null,
  items: Array.from(box.querySelectorAll("ul.ck-list > li")).map((li) => [li.classList.contains("ck-ok"), li.querySelector(".ck-text").textContent, li.querySelector(".sr-only").textContent]),
  note: box.querySelector(".ck-note") ? box.querySelector(".ck-note").textContent : null,
  hint: box.querySelector(".ck-hint-text") ? box.querySelector(".ck-hint-text").textContent : null,
  hintBtn: !!box.querySelector(".ck-hint-btn"),
}));
// erwartete Punkte einer Prüfung (Mock-KI): [erfüllt?, Punkt, Text für Screenreader]
// je Punkt [erfüllt?, Text, Wort für Screenreader] – grün „Erfüllt“, orange „Fehlt noch“, rot „Angesprochen, aber falsch“ (Mock: „falsch <Schlüsselwort>“)
const ckItems = (points, answer) => expectedCheckState(points, answer).map((st, k) => [st === "ok", points[k], st === "ok" ? "Erfüllt: " : st === "wrong" ? "Angesprochen, aber falsch: " : "Fehlt noch: "]);
// Checkliste der Mock-KI zu den Aufgaben des Haupt-Blattes (TASKS) – Aufgaben ohne Auftrag: aus der Aufgabenstellung
const CK_MAIN = TASKS.map((t) => expectedChecklist(t.solution || t.text));

/* ---------- YouTube-Videos unter dem Material (Test 7q; Gegenproben in 1, 1b, 2, 4b, 5, 7d) ---------- */
// Kennungen echter, öffentlich bekannter Videos (11 Zeichen, Groß-/Kleinschreibung zählt) – YouTube selbst erreichen die Tests nie
const YT_ID1 = "M7lc1UVf-VE", YT_ID2 = "aqz-KE-bpKQ", YT_ID3 = "dQw4w9WgXcQ";
const YT_LOAD = "Video von YouTube laden", YT_TAB = "Video in neuem Tab öffnen";
// Hinweis unter jedem Platzhalter (Wortlaut fest)
const YT_CONSENT = "Erst nach diesem Klick wird das Video von YouTube (Google) geladen. Dabei erhält Google unter anderem deine IP-Adresse und kann Cookies setzen; Daten können in die USA gelangen.";
const ytWatch = (id, s) => "https://www.youtube.com/watch?v=" + id + (s ? "&t=" + s + "s" : "");   // überall derselbe Link (auch QR-Code)
const ytEmbed = (id, s) => "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1" + (s ? "&start=" + s : "");   // nur im iframe nach dem Klick
const YT_ERR_OTHER = "Das ist kein Link zu einem YouTube-Video. Erlaubt sind Links von youtube.com und youtu.be, z. B. https://www.youtube.com/watch?v=…";
const YT_ERR_PLAYLIST = "Playlists lassen sich nicht einbetten – bitte den Link eines einzelnen Videos eingeben.";
const YT_ERR_EMPTY = "Bitte den Link des YouTube-Videos eingeben.";
// Datenschutz (nur bei Blättern mit Videos): Kurzsatz unter der Kurzfassung, Absätze und Punkte im ausführlichen Hinweis (du bzw. ihr)
const YT_SHORT = "Zu diesem Feibeitsblatt gehören Videos von YouTube: Ein Video lädt diese Seite erst nach deinem Klick auf „Video von YouTube laden“ – dabei erhält Google unter anderem deine IP-Adresse und kann Cookies setzen; Daten können in die USA gelangen.";
const YT_SHORT_G = "Zu eurem Feibeitsblatt gehören Videos von YouTube: Ein Video lädt diese Seite erst nach eurem Klick auf „Video von YouTube laden“ – dabei erhält Google unter anderem eure IP-Adresse und kann Cookies setzen; Daten können in die USA gelangen.";
const YT_PURPOSE = "Hat deine Lehrkraft zu einer Aufgabe ein Video von YouTube eingebettet, kannst du es auf dieser Seite ansehen – geladen wird es erst nach deinem Klick auf „Video von YouTube laden“.";
const YT_DATA = "Lädst du ein Video, erhält Google die Internetadresse (IP-Adresse) deines Geräts, technische Daten zu deinem Browser und Gerät, die Adresse dieser Seite (ohne den Code deines Feibeitsblattes) " +
  "und welches Video du lädst und wie du es abspielst; YouTube kann dabei Cookies und ähnliche Daten in deinem Browser speichern und auslesen. " +
  "Deine Angaben und Antworten bekommt Google nicht, und diese Seite speichert nicht, welche Videos du geladen hast.";
const YT_BASIS = "Videos von YouTube: deine Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO – für Cookies und ähnliche Daten in deinem Browser zusammen mit § 25 Abs. 1 TDDDG. " +
  "Du gibst sie für jedes Video mit dem Klick auf „Video von YouTube laden“ – ohne Klick wird nichts von YouTube geladen. " +
  "Du kannst sie jederzeit für die Zukunft widerrufen, indem du keine weiteren Videos lädst; ein geladenes Video verschwindet, wenn du die Seite neu lädst, schließt oder den Schreibbereich verlässt.";
const YT_BASIS_G = "Videos von YouTube: eure Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO – für Cookies und ähnliche Daten in eurem Browser zusammen mit § 25 Abs. 1 TDDDG. " +
  "Ihr gebt sie für jedes Video mit dem Klick auf „Video von YouTube laden“ – ohne Klick wird nichts von YouTube geladen. " +
  "Ihr könnt sie jederzeit für die Zukunft widerrufen, indem ihr keine weiteren Videos ladet; ein geladenes Video verschwindet, wenn ihr die Seite neu ladet, schließt oder den Schreibbereich verlasst.";
const YT_RECIPIENT = "Nur wenn du ein Video lädst (freiwillig, mit dem Klick auf „Video von YouTube laden“): Google Ireland Limited (Dublin, Irland), Anbieter von YouTube im EWR. " +
  "Google bekommt dabei die Internetadresse deines Geräts und welches Video du lädst – ohne deine Angaben und Antworten – und verarbeitet die Daten nach seinen eigenen Bedingungen, auch in den USA (Google LLC). " +
  "Für Übermittlungen in die USA stützt sich Google auf das EU-US Data Privacy Framework, ersatzweise auf Standardvertragsklauseln. " +
  "Öffnest du ein Video mit „Video in neuem Tab öffnen“ (oder über einen Link im Video), rufst du YouTube direkt auf; dort gelten die Bedingungen von YouTube.";
const YT_STAY = "Wie lange Google die Daten zu einem geladenen Video aufbewahrt, regeln die Bedingungen von Google. Cookies und ähnliche Daten von YouTube bleiben in deinem Browser, " +
  "bis sie ablaufen oder du sie in den Einstellungen deines Browsers löschst.";
const YT_CHOICE = "Ob du ein Video von YouTube lädst, entscheidest du selbst – ohne deinen Klick lädt diese Seite nichts von YouTube.";
const YT_RIGHTS = "Deine Einwilligung zum Laden von Videos kannst du jederzeit für die Zukunft widerrufen – lade dann einfach keine weiteren Videos; Ladevorgänge, die schon stattgefunden haben, " +
  "bleiben davon unberührt. Deine Rechte zu den Daten, die Google beim Laden eines Videos erhält, kannst du auch direkt bei Google geltend machen.";
// Lehrkraft: Satz unter der Vorschau des Datenschutzhinweises
const PV_VIDEO_NOTE = "Bei Feibeitsblättern mit Videos von YouTube kommen Sätze zu YouTube hinzu: Ein Video wird erst nach einem Klick der Schüler:innen geladen (Einwilligung, " +
  "Art. 6 Abs. 1 Buchst. a DSGVO und § 25 Abs. 1 TDDDG); dann erhält Google Ireland Limited unter anderem die IP-Adresse und kann Cookies setzen, Daten können in die USA gelangen.";

/* ---------- Hilfen für den Schreibbereich ---------- */
async function enterCode(page, typed) {
  await page.fill("#code-input", typed);
  await page.press("#code-input", "Enter");
}
// Nach dem Code fragt die Seite nach der Arbeitsform: „Einzelarbeit“ → Angaben wie bisher (Kürzel, Geburtstag, Klasse)
async function chooseSingle(page) {
  await expect(page.locator("#screen-mode")).toHaveClass(/active/);
  await expect(page.locator("#mode-single")).toBeFocused();
  await page.click("#mode-single");
  await expect(page.locator("#screen-person")).toHaveClass(/active/);
}
async function fillPerson(page, input) {
  await expect(page.locator("#screen-mode.active, #screen-person.active")).toHaveCount(1);   // nach dem Code (Blatt geladen) oder schon gewählt
  if (await page.locator("#screen-mode.active").count()) await chooseSingle(page);
  await expect(page.locator("#p-vorname")).toBeFocused();   // die Seite setzt den Fokus kurz nach dem Öffnen; danach stiehlt sie ihn nicht mehr
  await page.fill("#p-vorname", input.vorname);
  await page.fill("#p-nachname", input.nachname);
  const [, mm, dd] = /^--(\d\d)-(\d\d)$/.exec(input.geb);   // Geburtstag "--MM-TT" → Felder Tag und Monat (ohne führende Null)
  await page.fill("#p-gtag", String(+dd));
  await page.fill("#p-gmonat", String(+mm));
  await page.fill("#p-klasse", input.klasse);
  await page.click("#p-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
}
async function typeAt(page, sel, text, opts) {   // opts z. B. { delay: 120 } (Tippzeiten: jede Taste mit Pause)
  await page.click(sel);
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text, opts);
}
async function requestFeedback(page, inDialog, title = "KI-Feedback anfordern?") {
  await expect(page.locator("#submit-btn")).toBeEnabled();   // das KI-Feedback ist freiwillig: Abgeben geht immer
  await page.click("#fb-btn");
  if (inDialog) { await expect(page.locator("#dlg.open")).toBeVisible(); await inDialog(); }
  await confirmDialog(page, title);
  await expect(page.locator("#fb-btn")).toHaveText(new RegExp("^(" + CK_ALL_AGAIN + "|" + CK_ALL_DONE + ")$"), { timeout: 60_000 });
  // der Fokus wandert 50 ms nach der Antwort in die Box der geprüften Aufgabe (wie in checkAgain) – abwarten, bevor ein Test weitertippt
  await page.waitForFunction(() => /^fb-\d+$/.test((document.activeElement && document.activeElement.id) || ""), null, { timeout: 3000 }).catch(() => {});
}
// erneute Prüfung (ohne Dialog) über den Button unten bzw. an einer Aufgabe (n) – wartet, bis die Antwort da ist
async function checkAgain(page, n) {
  const btn = page.locator(n ? "#fbt-btn-" + n : "#fb-btn");
  const resp = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/feedback", { timeout: 60_000 });
  await btn.click();
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  await resp;
  await expect(page.locator((n ? "#fbt-st-" + n : "#fb-status") + " .spinner")).toHaveCount(0, { timeout: 60_000 });
  // 50 ms nach der Antwort wandert der Fokus in die Box der geprüften Aufgabe (requestFeedback) – erst danach weitertippen, sonst gehen
  // Tasten an die Box verloren
  await expect.poll(() => page.evaluate(() => (document.activeElement && document.activeElement.id) || ""), { timeout: 5000 }).toMatch(/^fb-\d+$/);
}
// Blatt-Editor: Jahrgangsstufe (Pflichtfeld) wählen, falls noch keine gewählt ist, dann „Code generieren“
const GRADE = "8";
async function clickGen(page, grade = GRADE) {
  if (!(await page.locator("#b-grade").inputValue())) await page.selectOption("#b-grade", grade);
  await page.click("#b-gen");
}
/* Nach „Code generieren“: Vorschlag der Checkliste abwarten (edit: vor dem Bestätigen ändern), „Checkliste bestätigen“; danach schlägt die KI
   den Lösungsteil vor – solution: true bestätigt ihn, false lässt ihn unbestätigt (dann fehlt er in der Lösungs-PDF) */
/* Checkliste und Lösungsteil schreibt Claude über Unterricks (in den Tests nicht erreichbar); bis dahin steht der Editor mit den Vorschlägen
   der Lehrkraft vorausgefüllt da. Die Tests holen den Vorschlag des Mocks über die Notlösung (KI des Feibeitsblatts, nur auf Klick). */
const CK_FALLBACK_OK = "Die KI des Feibeitsblatts hat eine Checkliste vorgeschlagen (Notlösung, nicht Claude).";
const SO_FALLBACK_OK = "Die KI des Feibeitsblatts hat einen Lösungsteil vorgeschlagen (Notlösung, nicht Claude).";
async function ckFallback(page, dialog = null) {
  await expect(page.locator("#ck-regen")).toBeEnabled({ timeout: 60_000 });
  await page.click("#ck-regen");
  if (dialog) await confirmDialog(page, dialog);
  await expect(page.locator("#ck-status")).toHaveText(CK_FALLBACK_OK, { timeout: 60_000 });
}
async function soFallback(page, dialog = null) {
  await expect(page.locator("#so-regen")).toBeEnabled({ timeout: 60_000 });
  await page.click("#so-regen");
  if (dialog) await confirmDialog(page, dialog);
  await expect(page.locator("#so-status")).toHaveText(SO_FALLBACK_OK, { timeout: 60_000 });
}
async function confirmChecklist(page, { solution = true, edit = null, fallback = true } = {}) {
  await expect(page.locator("#ck-save")).toBeEnabled({ timeout: 60_000 });
  await expect(page.locator("#ck-status")).not.toHaveText(/…$/, { timeout: 60_000 });
  if (fallback && await page.locator("#ck-regen").isVisible() && !(await page.locator("#ck-state").textContent()).startsWith("Vorschlag der KI des Feibeitsblatts")) await ckFallback(page);
  if (edit) await edit();
  await page.click("#ck-save");
  await expect(page.locator("#ck-status")).toHaveText(/^(Checkliste bestätigt\.|Gespeichert – ohne Checklistenpunkte\.)$/, { timeout: 30_000 });
  await expect(page.locator("#so-save")).toBeEnabled({ timeout: 60_000 });
  if (solution) {
    if (fallback && await page.locator("#so-regen").isVisible() && !(await page.locator("#so-state").textContent()).startsWith("Vorschlag der KI des Feibeitsblatts")) await soFallback(page);
    await page.click("#so-save");
    await expect(page.locator("#so-status")).toHaveText("Lösungsteil bestätigt.", { timeout: 30_000 });
  }
}
// Abgabe: „Jetzt abgeben?“ bestätigen → Bestätigungsseite; die Lösungen der Lehrkraft sind geladen (#done-wait weg)
async function submit(page, { title = "Jetzt abgeben?" } = {}) {
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await page.click("#submit-btn");
  await confirmDialog(page, title);
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-time")).toHaveText(/^Abgegeben am [A-Za-z]+, \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr\.$/);
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  await expect(page.locator("#done-pdf")).toBeEnabled();
  await expect(page.locator("#done-pdf")).not.toHaveAttribute("aria-disabled", "true");
}
// Lösungs-PDF auf der Bestätigungsseite herunterladen → Buffer
async function donePdf(page) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#done-pdf")]);
  const buf = await readFile(await dl.path());
  await expect(page.locator("#done-status")).toHaveText(/^Die PDF-Datei wird heruntergeladen – speichere sie in deinen Unterlagen\./, { timeout: 30_000 });
  return { buf, name: dl.suggestedFilename() };
}

/* ====================================================================== */

test("1 Lehrkraft: 1104 → Passwort festlegen → KI-Einstellungen (Mock) + Verbindungstest → Feibeitsblatt mit Code", async ({ browser, request }) => {
  const t = await openPage(browser, { clipboard: true });
  const { page } = t;

  // lokal (127.0.0.1) spricht die Seite ihren eigenen Ursprung an; nur außerhalb von workers.dev/localhost die Worker-Adresse
  expect(await page.evaluate(() => [window.FEIBEITSBLATT_API, /^https:\/\/[a-z0-9.-]+\.workers\.dev$/.test(window.FEIBEITSBLATT_WORKER)])).toEqual(["", true]);
  // die Worker-Kopie (dist/) trägt das Kennzeichen aus scripts/build.mjs – die Kopie im Repository (GitHub Pages) nicht
  expect(await page.evaluate(() => document.querySelectorAll('meta[name="feibeitsblatt-host"][content="worker"]').length)).toBe(1);
  expect(await readFile(new URL("../../index.html", import.meta.url), "utf8")).not.toContain('<meta name="feibeitsblatt-host"');
  expect(await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content)).toContain("connect-src 'self' https://api.languagetool.org " + await page.evaluate(() => window.FEIBEITSBLATT_WORKER));
  await enterCode(page, "1104");
  await expect(page.locator("#screen-tsetup")).toHaveClass(/active/);
  await page.fill("#ts-pw1", "zu kurz"); await page.fill("#ts-pw2", "zu kurz"); await page.click("#ts-btn");
  await expect(page.locator("#ts-err")).toHaveText("Das Passwort muss mindestens 10 Zeichen lang sein.");
  await page.fill("#ts-pw1", PW); await page.fill("#ts-pw2", PW + "x"); await page.click("#ts-btn");
  await expect(page.locator("#ts-err")).toHaveText("Die beiden Passwörter stimmen nicht überein.");
  await page.fill("#ts-pw2", PW); await page.click("#ts-btn");
  await expect(page.locator("#screen-teacher")).toHaveClass(/active/, { timeout: 60_000 });
  await expect(page.locator("#tv-overview h1")).toHaveText("Lehrkräfte-Übersicht");
  await expect(page.locator("#t-aiwarn")).toBeVisible();
  // Vorauswahl Workers AI ist noch nicht gespeichert: ein Hinweis, keine doppelte Aufforderung
  await expect(page.locator("#t-aiwarn")).toHaveText("Das KI-Feedback ist noch nicht eingerichtet. Schüler:innen können dann nur ohne KI-Feedback abgeben – bitte wählen Sie unter „KI-Einstellungen“ einen Anbieter (empfohlen: Cloudflare Workers AI, ohne API-Schlüssel) und klicken Sie auf „Speichern“.");
  // Neuinstallation: automatische Löschung nach 30 Tagen als Vorgabe – keine Warnung; verantwortlich ist der Betreiber (fest eingetragen)
  await expect(page.locator("#t-privwarn")).toBeHidden();
  await expect(page.locator("#t-privinfo")).toHaveText(OP_INFO + "Abgaben und Erstversuche werden 30 Tage nach dem Eingang automatisch gelöscht (Vorgabe – unter „Datenschutz und Löschfrist“ änderbar).");
  await expect(page.locator("#t-sheets-body")).toContainText("Noch keine Feibeitsblätter");

  // Die Einrichtung geht nur einmal (409), und die Tür liefert jetzt die KDF-Parameter fürs Anmelden
  const again = await request.post("/api/teacher/setup", { data: { doorCode: "1104", authKey: "x" } });
  expect(again.status()).toBe(409);
  expect((await again.json()).code).toBe("already_setup");
  const door = await (await request.post("/api/teacher/door", { data: { doorCode: "1104" } })).json();
  expect(door).toMatchObject({ ok: true, setup: true, kdf: { iterations: 600000 } });

  // KI-Einstellungen: Vorauswahl Cloudflare Workers AI – ohne Schlüssel, aktiv erst nach „Speichern“; lokal (wrangler dev --local)
  // antwortet Workers AI nie, der Verbindungstest sagt das
  await page.click("#t-ai");
  await expect(page.locator("#tv-ai")).toBeVisible();
  await expect(page.locator("#ai-save")).toBeEnabled();
  await expect(page.locator("#ai-prov")).toHaveValue("cloudflare");
  // keine Wartezeit auf eine finale KI-Rückmeldung mehr (seit dem 02.12.2026 gibt es nach der Abgabe keine KI-Rückmeldung)
  await expect(page.locator("fieldset.fwset, #fw-save")).toHaveCount(0);
  expect(JSON.parse((await t.calls((e) => e.path === "/api/teacher/ai" && e.method === "GET")).at(-1).body).finalWaitSec).toBeUndefined();
  await expect(page.locator("#ai-prov option:checked")).toHaveText("Cloudflare Workers AI – Empfehlung (ohne API-Schlüssel)");
  const cfInfo = page.locator('.provinfo[data-prov="cloudflare"]');
  await expect(cfInfo).toBeVisible();
  await expect(cfInfo).toContainText("Die Datenbank liegt in der EU, die KI-Verarbeitung durch Workers AI kann aber auch außerhalb der EU stattfinden");
  await expect(cfInfo).toContainText("Der Server nutzt kein AI Gateway");
  await expect(page.locator("#ai-key-field")).toBeHidden();
  await expect(page.locator("#ai-keyless-hint")).toHaveText(KEYLESS_HINT + " Aktiv wird Workers AI erst, wenn Sie „Speichern“ klicken.");
  // Verbrauch heute über Feibeitsblatt je KI: Token und Anfragen, Grenze samt Rücksetzzeit (Ortszeit des Browsers, wie fmtUntil)
  const fmtUntilIn = (ms) => page.evaluate((x) => {
    const d = new Date(x);
    return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) + " um " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
  }, ms);
  const nextMid = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); };
  const resetCf = await fmtUntilIn(nextMid());
  await expect(page.locator("#ai-usage")).toHaveText("Heute über Feibeitsblatt noch keine Anfrage. Vom kostenlosen Tageskontingent (10.000 Neurons) ist über Feibeitsblatt noch nichts verbraucht. " +
    "Es gilt für das ganze Cloudflare-Konto (genau im Cloudflare-Dashboard unter „Workers AI“) und wird am " + resetCf + " (0:00 Uhr UTC) zurückgesetzt; dann beginnt auch diese Zählung neu.");
  await expect(page.locator("#ai-usage")).not.toHaveClass(/\bover\b/);
  await page.click("#ai-test");   // nicht gespeichert: nichts wird getestet
  await expect(page.locator("#ai-status")).toHaveText("Bitte zuerst „Speichern“ klicken – erst dann ist Workers AI aktiv.");
  // Eine Reserve ohne gespeicherten ersten Anbieter wäre der einzige Empfänger: abgelehnt, bevor ein Dialog kommt
  await expect(page.locator("#ai2-prov")).toHaveValue("groq");
  await page.fill("#ai2-key", "gsk-e2e-nicht-gespeichert");
  await page.click("#ai2-save");
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  await expect(page.locator("#ai2-status")).toHaveText(AI_MAIN_FIRST);
  await page.fill("#ai2-key", "");
  await page.click("#ai-save");
  await expect(page.locator("#ai-status")).toHaveText("Gespeichert. " + CF_TIER + " Mit „Verbindung testen“ prüfen Sie, ob die KI antwortet.");
  await expect(page.locator("#ai2-status")).toHaveText("");   // der Hinweis der Reserve gilt nicht mehr
  await expect(page.locator("#ai-keyless-hint")).toHaveText(KEYLESS_HINT);
  await page.click("#ai-test");
  await expect(page.locator("#ai-status")).toHaveText(/lokalen Entwicklung \(wrangler dev --local\) gibt es keine Verbindung/, { timeout: 60_000 });
  await expect(page.locator("#ai-status")).toHaveClass(/\bbad\b/);
  // Erfolgreicher Test über Workers AI (lokal nicht erreichbar → Antwort des Servers vorgegeben): Token-Zahlen ohne Inhalt
  const cfTest = { ok: true, which: "main", provider: "cloudflare", label: "Cloudflare Workers AI", model: "@cf/google/gemma-4-26b-a4b-it", sample: "Verbindung steht.",
    fallbacks: [], modelCount: 3, rotated: [], tierNote: CF_TIER, usage: { prompt_tokens: 1234, completion_tokens: 12, reasoning_tokens: 0 } };
  await page.route("**/api/teacher/ai/test", (route) => route.fulfill({ json: cfTest }));
  await page.click("#ai-test");
  await expect(page.locator("#ai-status")).toHaveText("Verbindung erfolgreich: Cloudflare Workers AI, Modell „@cf/google/gemma-4-26b-a4b-it“. Testantwort: „Verbindung steht.“ " + CF_TIER + " Token dieses Tests: 1.234 Eingabe, 12 Ausgabe (davon 0 im Denkmodus).");
  await expect(page.locator("#ai-status")).toHaveClass(/\bok\b/);
  await page.unroute("**/api/teacher/ai/test");
  // Eine Reserve im selben Cloudflare-Konto: sofort ein Hinweis, „Reserve speichern“ fragt gar nicht erst
  await page.selectOption("#ai2-prov", "cloudflare");
  await expect(page.locator("#ai2-status")).toHaveText(AI_SAME_ACCOUNT);
  await expect(page.locator("#ai2-key-field")).toBeHidden();
  await page.click("#ai2-save");
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  await expect(page.locator("#ai2-status")).toHaveText(AI_SAME_ACCOUNT);
  // Ungeeignete Reserve: die Warnung steht im selben Dialog wie der weitere Empfänger (ein Dialog, nicht zwei); Abbrechen speichert nichts
  await page.selectOption("#ai2-prov", "gemini");
  await expect(page.locator("#ai2-status")).toHaveText("");
  await expect(page.locator("#ai2-info .provwarn")).toHaveText(/^Nicht für den Schuleinsatz geeignet: Laut den Zusatzbedingungen der Gemini-API/);
  await page.fill("#ai2-key", "AIza-e2e-nicht-gespeichert");
  await page.check("#ai2-gemini-ok");
  await page.click("#ai2-save");
  await expect(page.locator("#dlg-ok")).toHaveText("Trotzdem speichern");
  expect(await confirmDialog(page, "Weiteren KI-Empfänger hinzufügen?", false)).toMatch(/^Achtung: „Google Gemini“ ist für den Einsatz mit Schüler:innen nicht geeignet: Laut den Zusatzbedingungen [\s\S]* freigegeben hat\.\n\nMit dieser Reserve kann jede Feedback-Anfrage zusätzlich an „Google \(Gemini-API/);
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  await expect(page.locator("#ai2-key-hint")).toHaveText("Keine Reserve-KI eingerichtet.");
  await page.fill("#ai2-key", "");
  await page.selectOption("#ai2-prov", "groq");
  await expect(page.locator("#ai2-status")).toHaveText("");
  // Ungeeignete Anbieter: gekennzeichnet (Option, roter Hinweis), Speichern nur nach Bestätigung – Abbrechen speichert nichts
  await page.fill("#ai-model", "@cf/test/x");
  await page.selectOption("#ai-prov", "gemini");
  await expect(page.locator("#ai-model")).toHaveValue("");   // eine Modell-ID passt nur zu ihrem Anbieter
  await expect(page.locator("#ai-prov option:checked")).toHaveText("Google Gemini – nicht für den Schuleinsatz geeignet");
  const warn = page.locator('.provinfo[data-prov="gemini"] .provwarn');
  await expect(warn).toBeVisible();
  await expect(warn).toHaveText(/^Nicht für den Schuleinsatz geeignet: Laut den Zusatzbedingungen der Gemini-API \(Stand 28\.04\.2026\) müssen Nutzer:innen mindestens 18 Jahre alt sein/);
  await expect(warn).toHaveCSS("color", RED);
  await expect(page.locator("#ai-key-field")).toBeVisible();
  await expect(page.locator("#ai-key-hint")).toHaveText("Noch kein Schlüssel gespeichert.");
  await page.fill("#ai-key", "AIza-e2e-nicht-gespeichert");
  await page.check("#ai-gemini-ok");
  await page.click("#ai-save");
  expect(await confirmDialog(page, "Anbieter trotz Warnung speichern?", false)).toMatch(/^„Google Gemini“ ist für den Einsatz mit Schüler:innen nicht geeignet: Laut den Zusatzbedingungen .* Speichern Sie diesen Anbieter nur, wenn der Betreiber dieser Seite \(verantwortlich für den Datenschutz\) ihn ausdrücklich geprüft und freigegeben hat\.$/);
  await expect(page.locator("#ai-status")).toHaveText("");
  for (const pv of ["openrouter", "cerebras"]) await expect(page.locator('#ai-prov option[value="' + pv + '"]')).toHaveText(/ – nicht für den Schuleinsatz geeignet$/);
  await page.click("#ai-back");
  await expect(page.locator("#t-aiinfo")).toHaveText("KI-Feedback über Cloudflare Workers AI.");   // gespeichert bleibt Workers AI
  // „Trotzdem speichern“: die Übersicht kennzeichnet den Anbieter weiter. Gespeichert wird hier nur scheinbar (Antworten des
  // Servers vorgegeben) – ein echter Gemini-Schlüssel wäre nötig; der Serverweg steht in den Unit-Tests.
  const geminiView = (j) => ({ ...j, provider: "gemini", label: "Google Gemini", model: "", defaultModel: "gemini-flash-latest", baseUrl: "", hasKey: true, ready: true,
    saved: true, keyless: false, keyHint: "…wert", keyError: undefined, quotaUntil: null });
  let geminiSaved = false, lastView = null;
  await page.route("**/api/teacher/ai", async (route) => {
    if (route.request().method() === "PUT") {   // nie zum Server
      geminiSaved = true;
      return route.fulfill({ json: { ...geminiView(lastView), warning: "Gespeichert, aber die Verbindung konnte nicht geprüft werden: Netzwerkfehler." } });
    }
    lastView = await (await route.fetch()).json();
    return route.fulfill({ json: geminiSaved ? geminiView(lastView) : lastView });
  });
  await page.click("#t-ai");
  await expect(page.locator("#ai-save")).toBeEnabled();   // openAi hat die Einstellungen geladen
  await page.selectOption("#ai-prov", "gemini");
  await page.fill("#ai-key", "AIza-e2e-nur-scheinbar-wert");
  await page.check("#ai-gemini-ok");
  await page.click("#ai-save");
  await confirmDialog(page, "Anbieter trotz Warnung speichern?");
  await expect(page.locator("#ai-status")).toHaveText("Gespeichert, aber die Verbindung konnte nicht geprüft werden: Netzwerkfehler.");
  await page.click("#ai-back");
  await expect(page.locator("#t-aiinfo")).toHaveText("KI-Feedback über Google Gemini – nicht für den Schuleinsatz geeignet.");
  await page.unroute("**/api/teacher/ai");
  // Tageskontingent aufgebraucht (Sperre bis 0:00 UTC) – lokal nicht herbeizuführen: Verbrauch und Sperre in der Antwort vorgegeben
  const until = Date.now() + 3 * 3600e3, untilText = await page.evaluate((ms) => {   // wie fmtUntil (Ortszeit des Browsers)
    const d = new Date(ms);
    return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) + " um " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
  }, until);
  await page.route("**/api/teacher/ai", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const res = await route.fetch();
    return route.fulfill({ json: { ...(await res.json()), quotaUntil: until, usage: { day: "2026-10-22", requests: 37, neurons: 10012, limit: 10000 },
      consumption: { main: { provider: "cloudflare", day: "2026-10-22", requests: 37, tokens: 81234, resetAt: until, limits: "neurons", neurons: 10012, neuronLimit: 10000 }, reserve: null } } });
  });
  await page.click("#t-ai");
  await expect(page.locator("#ai-save")).toBeEnabled();
  await expect(page.locator("#ai-usage")).toHaveText("Heute über Feibeitsblatt verbraucht: 81.234 Token in 37 Anfragen. Das sind geschätzt 10.012 von 10.000 Neurons des kostenlosen Tageskontingents. " +
    "Es gilt für das ganze Cloudflare-Konto (genau im Cloudflare-Dashboard unter „Workers AI“) und wird am " + untilText + " (0:00 Uhr UTC) zurückgesetzt; dann beginnt auch diese Zählung neu. Tageskontingent aufgebraucht bis " + untilText + " (Neustart 0:00 Uhr UTC).");
  await expect(page.locator("#ai-usage")).toHaveClass(/\bover\b/);
  await expect(page.locator("#ai-usage")).toHaveCSS("color", RED);
  await page.click("#ai-back");
  await expect(page.locator("#t-aiinfo")).toHaveText("KI-Feedback über Cloudflare Workers AI. Das Tageskontingent von Cloudflare Workers AI ist aufgebraucht bis " + untilText + " (Neustart 0:00 Uhr UTC).");
  await page.unroute("**/api/teacher/ai");
  // Groq meldet mit jeder Antwort die Grenze für Anfragen pro Tag je Modell (Header) – lokal nicht erreichbar: Ansicht vorgegeben
  const gNow = Date.now(), gReset = gNow + 20 * 60e3, gOld = gNow - 3600e3, gMid = nextMid();
  await page.route("**/api/teacher/ai", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const j = await (await route.fetch()).json();
    return route.fulfill({ json: { ...j, provider: "groq", label: "Groq", model: "", defaultModel: "openai/gpt-oss-120b", baseUrl: "", hasKey: true, ready: true, saved: true,
      keyless: false, keyHint: "…test", keyError: undefined, quotaUntil: null, reserve: null,
      consumption: { ...j.consumption, main: { provider: "groq", day: "2026-11-06", requests: 12, tokens: 45678, resetAt: gMid, limits: "requests", rate: [
        { model: "openai/gpt-oss-120b", limit: 1000, left: 988, at: gNow - 60e3, resetAt: gReset },
        { model: "llama-3.3-70b-versatile", limit: 1000, left: 999, at: gOld - 3600e3, resetAt: gOld }] }, reserve: null } } });
  });
  await page.click("#t-ai");
  await expect(page.locator("#ai-save")).toBeEnabled();
  await expect(page.locator("#ai-prov")).toHaveValue("groq");
  const gStand = await page.evaluate((x) => new Date(x).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr", gNow - 60e3);
  await expect(page.locator("#ai-usage")).toHaveText("Heute über Feibeitsblatt verbraucht: 45.678 Token in 12 Anfragen. Diese Zählung beginnt am " + (await fmtUntilIn(gMid)) + " (0:00 Uhr UTC) neu. " +
    "Grenze für Anfragen pro Tag laut Groq (gilt für Ihr ganzes Groq-Konto; je Modell, Stand der jeweils letzten Antwort): „openai/gpt-oss-120b“ noch 988 von 1.000 (Stand " + gStand + "), spätestens am " + (await fmtUntilIn(gReset)) + " wieder vollständig verfügbar; " +
    "„llama-3.3-70b-versatile“ seit dem " + (await fmtUntilIn(gOld)) + " wieder vollständig verfügbar (1.000; seither keine Antwort über Feibeitsblatt). Eine Grenze für Token pro Tag meldet Groq in seinen Antworten nicht – sie steht in Ihrem Konto bei Groq.");
  await expect(page.locator("#ai-usage")).not.toHaveClass(/\bover\b/);
  // Reserve: keine gespeichert, vorausgewählt Workers AI – dessen Kontingent gilt für das ganze Konto, deshalb steht es trotzdem da
  await expect(page.locator("#ai2-prov")).toHaveValue("cloudflare");
  await expect(page.locator("#ai2-usage")).toHaveText(/^Heute über Feibeitsblatt noch keine Anfrage\. Vom kostenlosen Tageskontingent \(10\.000 Neurons\) ist über Feibeitsblatt noch nichts verbraucht\./);
  await page.selectOption("#ai2-prov", "groq");   // Groq als Reserve ist nicht gespeichert: keine Zahlen
  await expect(page.locator("#ai2-usage")).toBeHidden();
  await page.selectOption("#ai-prov", "openrouter");   // ein anderer als der gespeicherte Anbieter: keine Zahlen (sie gehörten nicht zu ihm)
  await expect(page.locator("#ai-usage")).toBeHidden();
  await page.selectOption("#ai-prov", "groq");
  await expect(page.locator("#ai-usage")).toBeVisible();
  await page.click("#ai-back");
  await expect(page.locator("#t-aiinfo")).toHaveText(/^KI-Feedback über Groq\./);   // die Übersicht hat ihre Anfrage beantwortet bekommen
  await page.unroute("**/api/teacher/ai");
  // Gespeichert, aber nicht nutzbar (älterer Deploy ohne Binding „AI“): nur der Grund – keine Aufforderung, etwas zu speichern
  const noBinding = "Workers AI ist für diesen Worker nicht eingerichtet (Binding „AI“ fehlt). Bitte den Workflow „Deploy“ erneut ausführen – die aktuelle wrangler.jsonc enthält es.";
  await page.route("**/api/teacher/ai", async (route) => route.fulfill({ json: { ...(await (await route.fetch()).json()), hasKey: false, ready: false, keyError: noBinding } }));
  await page.click("#t-ai");
  await expect(page.locator("#ai-save")).toBeEnabled();
  await page.click("#ai-back");
  await expect(page.locator("#t-aiwarn")).toHaveText(noBinding + " Bis dahin können Schüler:innen nur ohne KI-Feedback abgeben.");
  await expect(page.locator("#t-aiinfo")).toBeHidden();
  await page.unroute("**/api/teacher/ai");
  await page.click("#t-ai");
  await expect(page.locator("#ai-save")).toBeEnabled();
  await expect(page.locator("#ai-prov")).toHaveValue("cloudflare");
  await expect(page.locator("#ai-key")).toHaveValue("");
  // anderer OpenAI-kompatibler Dienst = Mock-KI
  await page.selectOption("#ai-prov", "custom");
  await expect(page.locator("#ai-base-field")).toBeVisible();
  await expect(page.locator('.provinfo[data-prov="custom"]')).toBeVisible();
  await page.fill("#ai-base", "http://ki.example.org/v1");
  await page.fill("#ai-model", AI_MODEL);
  await page.fill("#ai-key", AI_KEY);
  await page.click("#ai-save");
  await expect(page.locator("#ai-status")).toHaveText("Die Basis-URL muss mit https:// beginnen (http:// nur für 127.0.0.1 oder localhost).");
  await page.fill("#ai-base", MOCK_URL + "/v1/");
  await page.click("#ai-save");
  await expect(page.locator("#ai-status")).toHaveText(/^Gespeichert\. \d+ passende Modelle gefunden\./, { timeout: 30_000 });
  await expect(page.locator("#ai-status")).toHaveClass(/\bok\b/);
  await expect(page.locator("#ai-key")).toHaveValue("");
  await expect(page.locator("#ai-key-hint")).toHaveText("Gespeichert: …" + AI_KEY.slice(-4) + " – leer lassen, um ihn zu behalten.");
  await mockReset();
  await page.click("#ai-test");
  await expect(page.locator("#ai-status")).toHaveText(/^Verbindung erfolgreich: Eigener Dienst, Modell „openai\/gpt-oss-120b“\. Testantwort: „Verbindung steht\.“/, { timeout: 60_000 });
  expect((await mockState()).count).toBeGreaterThanOrEqual(1);
  // Der Test zählt mit (Token aus der Antwort der Mock-KI); ein eigener Dienst meldet keine Grenze
  await expect(page.locator("#ai-usage")).toHaveText(new RegExp("^Heute über Feibeitsblatt verbraucht: [1-9][\\d.]* Token in 1 Anfrage\\. Diese Zählung beginnt am " + (await fmtUntilIn(nextMid())).replace(/[.]/g, "\\.") +
    " \\(0:00 Uhr UTC\\) neu\\. Grenze hier nicht abfragbar: Feibeitsblatt liest vom Dienst weder das Kontingent noch, wann es zurückgesetzt wird – beides steht in Ihrem Konto beim Anbieter des Dienstes\\.$"));

  // Reserve-KI: eigener Block mit eigenem Schlüssel, Test über ?which=reserve, „entfernen“ räumt wieder auf
  await expect(page.locator("#ai2-key-hint")).toHaveText("Keine Reserve-KI eingerichtet.");
  await expect(page.locator("#ai2-test")).toBeDisabled();
  await expect(page.locator("#ai2-remove")).toBeDisabled();
  await page.selectOption("#ai2-prov", "custom");
  await expect(page.locator("#ai2-base-field")).toBeVisible();
  await page.fill("#ai2-base", MOCK_URL + "/v1");
  await page.fill("#ai2-model", AI_MODEL);
  await page.click("#ai2-save");
  await expect(page.locator("#ai2-status")).toHaveText("Bitte den API-Schlüssel der Reserve eintragen.");
  await page.fill("#ai2-key", "e2e-reserve-key-5555");
  await page.click("#ai2-save");
  const rtext = await confirmDialog(page, "Weiteren KI-Empfänger hinzufügen?");   // jede Reserve = weiterer Empfänger: ausdrückliche Bestätigung
  expect(rtext).toContain("„127.0.0.1:"); expect(rtext).toContain("stimmen Sie sich mit dem Betreiber dieser Seite ab (verantwortlich für den Datenschutz, falls Sie es nicht selbst sind)");
  await expect(page.locator("#ai2-status")).toHaveText(/^Reserve gespeichert\. \d+ passende Modelle gefunden\./, { timeout: 30_000 });
  await expect(page.locator("#ai2-key")).toHaveValue("");
  await expect(page.locator("#ai2-key-hint")).toHaveText("Gespeichert: …5555 – leer lassen, um ihn zu behalten.");
  await expect(page.locator("#ai-key-hint")).toHaveText("Gespeichert: …" + AI_KEY.slice(-4) + " – leer lassen, um ihn zu behalten.");   // erster Anbieter unberührt
  await page.click("#ai2-test");
  await expect(page.locator("#ai2-status")).toHaveText(/^Reserve erfolgreich: Eigener Dienst, Modell „openai\/gpt-oss-120b“\. Testantwort: „Verbindung steht\.“/, { timeout: 60_000 });
  await page.click("#ai-back");
  await expect(page.locator("#t-aiinfo")).toHaveText(/^KI-Feedback über Eigener Dienst \(Modell: openai\/gpt-oss-120b\)\. Reserve: Eigener Dienst \(Modell: openai\/gpt-oss-120b\)\.$/);
  await page.click("#t-ai");
  await expect(page.locator("#ai2-prov")).toHaveValue("custom");
  await page.click("#ai2-remove");
  await confirmDialog(page, "Reserve-KI entfernen?");
  await expect(page.locator("#ai2-status")).toHaveText("Reserve-KI entfernt.");
  await expect(page.locator("#ai2-key-hint")).toHaveText("Keine Reserve-KI eingerichtet.");
  // Workers AI als Reserve (ohne Schlüssel): eigener Text im Entfernen-Dialog; der Konflikt-Hinweis beim ersten Anbieter
  // („Reserve ist schon Workers AI“) verschwindet mit dem Entfernen
  await page.selectOption("#ai2-prov", "cloudflare");
  await expect(page.locator("#ai2-key-field")).toBeHidden();
  await page.click("#ai2-save");
  expect(await confirmDialog(page, "Weiteren KI-Empfänger hinzufügen?")).toContain("„" + CF_RECIPIENT + "“");
  await expect(page.locator("#ai2-status")).toHaveText("Reserve gespeichert. " + CF_TIER + " Mit „Reserve testen“ prüfen Sie, ob sie antwortet.", { timeout: 30_000 });
  await page.selectOption("#ai-prov", "cloudflare");
  await expect(page.locator("#ai-status")).toHaveText(AI_SAME_RESERVE);
  await page.click("#ai2-remove");
  expect(await confirmDialog(page, "Reserve-KI entfernen?")).toBe("Die Reserve-KI (Cloudflare Workers AI) wird entfernt. Der erste Anbieter bleibt unverändert.");
  await expect(page.locator("#ai2-status")).toHaveText("Reserve-KI entfernt.");
  await expect(page.locator("#ai-status")).toHaveText("");
  await page.selectOption("#ai-prov", "custom");
  await expect(page.locator("#ai-model")).toHaveValue(AI_MODEL);   // gespeicherter Anbieter: sein Modell kommt zurück
  await page.click("#ai-back");
  await expect(page.locator("#t-aiinfo")).toHaveText(/^KI-Feedback über Eigener Dienst \(Modell: openai\/gpt-oss-120b\)\.$/);
  await expect(page.locator("#t-aiwarn")).toBeHidden();

  // Neues Feibeitsblatt: 3 Zeilen, Vorschläge für die Checkliste 1 per Strg+V
  await page.click("#t-new");
  await expect(page.locator("#tv-builder")).toBeVisible();
  await expect(page.locator("#b-rows > tr")).toHaveCount(3);
  // Unter jeder Aufgabe stehen die Vorschläge für die Checkliste (intern weiter „solution“; bis 03.12.2026 „Auftrag an die KI“), nur für die
  // Lehrkraft sichtbar: Beschriftung, Platzhalter und Hinweise erklären sie – daraus schreibt Claude die Checkliste. Leer sind sie gleich offen.
  await expect(page.locator("#b-rows > tr.btask").nth(0).locator(".bsec-sol .bedit .fhint")).toHaveText("Was eine gute Antwort enthalten soll – eine Zeile je Punkt. Daraus schreibt Claude die Checkliste und die Musterlösung; die Schüler:innen sehen Ihre Vorschläge nicht.");
  await expect(page.locator('label[for="bs-1"]')).toHaveText("Vorschläge für die Checkliste 1");
  await expect(page.locator("#bs-1")).toHaveAttribute("placeholder", /^Was soll eine gute Antwort enthalten\? Eine Zeile je Punkt, z\. B\. „/);
  await expect(page.locator("#b-soltip")).toContainText("Nach „Code generieren“ macht Claude daraus eine konkrete Checkliste (die Punkte, die eine gute Antwort erfüllt), ergänzt, was fehlt, und schreibt die Musterlösungen");
  await expect(page.locator("#tv-builder")).not.toContainText("Auftrag an die KI");
  await expect(page.locator("#b-soltip")).toContainText("je Punkt erfüllt (grün) oder noch nicht (rot)");
  await expect(page.locator("#b-soltip")).toContainText("Ohne bestätigte Checkliste gibt es zu einer Text- oder Tabellenaufgabe kein KI-Feedback");
  await expect(page.locator("#b-soltip b").nth(1)).toHaveText("Beispiel");
  for (const w of ["Kernpunkt", "angesprochen"]) await expect(page.locator("#tv-builder")).not.toContainText(w);
  // Jahrgangsstufe der Lerngruppe (Pflicht): 1–13, ohne Vorauswahl
  await expect(page.locator("#b-grade")).toHaveValue("");
  await expect(page.locator("#b-grade option")).toHaveCount(14);
  await page.fill("#b-title", TITLE);
  // Aufgabenstellung: derselbe formatierbare Editor wie beim Material (Name über aria-labelledby, eigene Werkzeugleiste)
  await expect(page.locator("#bq-1")).toHaveAttribute("contenteditable", "true");
  await expect(page.locator("#bq-1")).toHaveAttribute("role", "textbox");
  await expect(page.locator("#bq-1")).toHaveAttribute("aria-placeholder", "Aufgabenstellung …");
  await expect(page.locator("#bq-1")).toHaveAccessibleName("Aufgabe 1");
  await expect(page.locator("#b-rows > tr").nth(0).locator('.bq-bar[role="toolbar"]')).toHaveAttribute("aria-label", "Formatierung der Aufgabenstellung 1");
  await expect(page.locator("#b-rows > tr").nth(0).locator(".bq-bar .fmtbtn")).toHaveText(["F", "K", "U", "Link"]);
  await page.fill("#bq-1", TASKS[0].text);
  await page.evaluate((s) => navigator.clipboard.writeText(s), TASKS[0].solution);
  await page.click("#bs-1");
  await page.keyboard.press("Control+V");
  await expect(page.locator("#bs-1")).toHaveValue(TASKS[0].solution);
  await page.fill("#bq-2", TASKS[1].text); await page.fill("#bs-2", TASKS[1].solution);
  await page.fill("#bq-3", TASKS[2].text);

  // Material zu Aufgabe 1 (über „+ Material hinzufügen“ unter „Ergänzen“): tippen, fett/kursiv per Tastenkürzel, unterstrichen per Knopf, Link per Dialog
  await expect(page.locator("#b-rows > tr.btask").nth(0).locator(".bmat-add")).toHaveAccessibleName("Material zu Aufgabe 1 hinzufügen");
  await bEdit(page, 1, "mat");
  const ed1 = page.locator("#b-rows > tr").nth(0).locator(".bmat-edit");
  await expect(ed1).toBeFocused();
  await expect(ed1).toHaveAttribute("aria-label", "Material zu Aufgabe 1");
  await expect(ed1).toHaveClass(/is-empty/);
  await ed1.click();
  await page.keyboard.type("Lies zuerst den ");
  await page.keyboard.press("Control+B"); await page.keyboard.type("Textauszug"); await page.keyboard.press("Control+B");
  await page.keyboard.type(" und dann ");
  await page.keyboard.press("Control+I"); await page.keyboard.type("diese Seite"); await page.keyboard.press("Control+I");
  await page.keyboard.type(":");
  await page.keyboard.press("Enter");
  const row0 = page.locator("#b-rows > tr").nth(0);
  await row0.locator(".bmat .fmtbtn", { hasText: "U" }).click(); await page.keyboard.type("Hinweis:"); await row0.locator(".bmat .fmtbtn", { hasText: "U" }).click();
  await page.keyboard.type(" Quelle");
  for (let i = 0; i < 6; i++) await page.keyboard.press("Shift+ArrowLeft");   // „Quelle“ markieren
  await row0.locator(".bmat .fmtbtn", { hasText: "Link" }).click();
  await expect(page.locator("#linkdlg")).toHaveClass(/open/);
  await expect(page.locator("#ld-title")).toHaveText("Link einfügen");
  await expect(page.locator("#ld-text")).toHaveValue("Quelle");
  await page.fill("#ld-url", "javascript:alert(1)");
  await page.click("#ld-ok");
  await expect(page.locator("#ld-err")).toHaveText("Bitte eine gültige Adresse eingeben, z. B. https://www.beispiel.de");
  await page.fill("#ld-url", LINK_URL);
  await page.keyboard.press("Enter");
  await expect(page.locator("#linkdlg")).not.toHaveClass(/open/);
  await expect(ed1.locator("a")).toHaveText("Quelle");
  await expect(ed1.locator("b")).toHaveText("Textauszug");
  await expect(ed1).not.toHaveClass(/is-empty/);
  // Link bearbeiten: Cursor im Link → Dialog zeigt die Adresse, „Link entfernen“ steht bereit; Abbrechen ändert nichts
  await ed1.locator("a").click();
  await row0.locator(".bmat .fmtbtn", { hasText: "Link" }).click();
  await expect(page.locator("#ld-title")).toHaveText("Link bearbeiten");
  await expect(page.locator("#ld-url")).toHaveValue(LINK_URL);
  await expect(page.locator("#ld-remove")).toBeVisible();
  await page.click("#ld-cancel");
  await expect(ed1.locator("a")).toHaveCount(1);
  // Link bearbeiten („Übernehmen“): Text und Adresse ändern
  await ed1.locator("a").click();
  await row0.locator(".bmat .fmtbtn", { hasText: "Link" }).click();
  await expect(page.locator("#ld-ok")).toHaveText("Übernehmen");
  await page.fill("#ld-text", "Quelle 2"); await page.fill("#ld-url", LINK_URL2);
  await page.click("#ld-ok");
  await expect(ed1.locator("a")).toHaveText("Quelle 2");
  await expect(ed1.locator("a")).toHaveAttribute("href", LINK_URL2);
  // neuen Link ohne Markierung am Ende einfügen (Adresse ohne Schema → https://), dann wieder entfernen
  await ed1.click(); await page.keyboard.press("Control+End");
  await page.keyboard.type(" – ");
  await row0.locator(".bmat .fmtbtn", { hasText: "Link" }).click();
  await expect(page.locator("#ld-title")).toHaveText("Link einfügen");
  await expect(page.locator("#ld-text")).toHaveValue("");
  await page.fill("#ld-text", "Verlag"); await page.fill("#ld-url", "www.beispiel.de");
  await page.keyboard.press("Enter");
  await expect(ed1.locator("a")).toHaveCount(2);
  await expect(ed1.locator("a").nth(1)).toHaveAttribute("href", "https://www.beispiel.de/");
  await ed1.locator("a").nth(1).click();
  await row0.locator(".bmat .fmtbtn", { hasText: "Link" }).click();
  await expect(page.locator("#ld-url")).toHaveValue("https://www.beispiel.de/");
  await page.click("#ld-remove");
  await expect(ed1.locator("a")).toHaveCount(1);
  await expect(ed1).toContainText("Hinweis: Quelle 2 – Verlag");
  // Tab bleibt im Link-Dialog (erst den Anfangsfokus des Dialogs abwarten, dann vom letzten Knopf weiter)
  await row0.locator(".bmat .fmtbtn", { hasText: "Link" }).click();
  await expect(page.locator("#ld-text")).toBeFocused();
  await page.locator("#ld-ok").focus(); await page.keyboard.press("Tab");
  await expect(page.locator("#ld-text")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.locator("#ld-ok")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#linkdlg")).not.toHaveClass(/open/);
  // Werkzeugleiste: Zustand der Formatknöpfe folgt dem Cursor
  await ed1.locator("b").click();
  await expect(row0.locator('.bmat .fmtbtn[aria-pressed="true"]')).toHaveCount(1);
  await expect(row0.locator(".bmat .fmtbtn", { hasText: "F" })).toHaveAttribute("aria-pressed", "true");
  // die Werkzeugleiste des Materials bleibt, wie sie ist; der Knopf für YouTube-Videos steht darunter (eigener Tab-Stopp, kein Formatknopf)
  await expect(row0.locator(".bmat .fmtbtn")).toHaveText(["F", "K", "U", "Link"]);
  const vidAdd0 = row0.locator(".badd .bvid-add");
  await expect(vidAdd0).toHaveText("YouTube-Video im Feibeitsblatt einbetten");
  await expect(vidAdd0).toHaveAccessibleName("YouTube-Video im Feibeitsblatt einbetten – zu Aufgabe 1");
  await expect(vidAdd0).not.toHaveClass(/fmtbtn/);
  expect(await vidAdd0.evaluate((b) => !!(b.closest(".bmat-bar") || b.closest(".acts")))).toBe(false);
  await expect(row0.locator(".bvid")).toHaveCount(0);
  // Material zu Aufgabe 2 aus der Zwischenablage (HTML): nur fett/kursiv/unterstrichen und http(s)-Links bleiben
  await bEdit(page, 2, "mat");
  const ed2 = page.locator("#b-rows > tr").nth(1).locator(".bmat-edit");
  await ed2.click();
  await ed2.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData("text/html", '<b style="font-weight:normal" id="docs-internal-guid-1"><p style="color:red">Siehe <span style="font-weight:700">Kapitel 3</span> und <a href="javascript:alert(1)">böse</a> sowie <a href="https://example.org/x">gut</a>.</p></b><script>window.__pasted = 1</script><img src="https://example.org/t.png">');
    dt.setData("text/plain", "Siehe Kapitel 3 und böse sowie gut.");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(ed2.locator("b")).toHaveText("Kapitel 3");
  await expect(ed2.locator("a")).toHaveCount(1);
  await expect(ed2.locator("a")).toHaveAttribute("href", "https://example.org/x");
  await expect(ed2.locator("img, script")).toHaveCount(0);
  expect(await page.evaluate(() => window.__pasted)).toBeUndefined();

  // Bilder zu Aufgabe 1: ein großes PNG wird auf 1600 px verkleinert, ein „Foto“ wird als JPEG neu kodiert; je Bild die Anzeigeart
  const row1 = page.locator("#b-rows > tr").nth(0);
  await expect(row1.locator(".bimg-add")).toHaveText("+ Bild hinzufügen");
  await row1.locator("input.bimg-input").setInputFiles([
    { name: "skizze.png", mimeType: "image/png", buffer: makePng(2400, 1200, (x, y) => [x & 255, (y >> 2) & 255, 60]) },
    { name: "foto.jpg", mimeType: "image/jpeg", buffer: makePng(300, 450, [30, 90, 160]) },
  ]);
  await expect(row1.locator(".bimg")).toHaveCount(2, { timeout: 30_000 });
  await expect(row1.locator(".bimg").nth(0).locator(".bimg-meta")).toHaveText(/^1600 × 800 px · \d+ KB$/);
  await expect(row1.locator(".bimg").nth(1).locator(".bimg-meta")).toHaveText(/^300 × 450 px · \d+ KB$/);
  await expect(row1.locator(".bimg img").nth(0)).toHaveAttribute("src", /^blob:/);
  await expect(row1.locator(".bimg-mode").nth(0)).toHaveValue("thumb");
  await row1.locator(".bimg-mode").nth(1).selectOption("inline");
  await row1.locator(".bimg-alt").nth(0).fill("Skizze: Zelle mit Zellkern");
  // unlesbare Datei → Meldung, kein Eintrag; Grenze: höchstens 5 je Aufgabe
  await row1.locator("input.bimg-input").setInputFiles([{ name: "text.heic", mimeType: "image/heic", buffer: Buffer.from("kein Bild") }]);
  await expect(row1.locator(".bimg-stat")).toContainText("„text.heic“: Das Bild kann der Browser nicht lesen");
  await expect(row1.locator(".bimg")).toHaveCount(2);
  await row1.locator("input.bimg-input").setInputFiles(Array.from({ length: 4 }, (_, i) => ({ name: `b${i}.png`, mimeType: "image/png", buffer: makePng(8, 8, [i * 40, 0, 0]) })));
  await expect(row1.locator(".bimg")).toHaveCount(5, { timeout: 30_000 });
  await expect(row1.locator(".bimg-stat")).toContainText("Nur noch 3 Bilder möglich (höchstens 5 je Aufgabe)");
  await expect(row1.locator(".bimg-add")).toBeDisabled();
  for (let i = 0; i < 3; i++) await row1.locator(".bimg .iconbtn.x").nth(2).click();   // die drei kleinen wieder entfernen
  await expect(row1.locator(".bimg")).toHaveCount(2);
  await expect(row1.locator(".bimg-add")).toBeEnabled();
  await expect(page.locator("#b-rows > tr").nth(1).locator(".bimg")).toHaveCount(0);
  // PDF-Datei zu Aufgabe 2: keine PDF → Meldung; eine echte PDF wird angenommen (Name ohne Doppelpunkt); höchstens 3 je Aufgabe
  const row2 = page.locator("#b-rows > tr").nth(1);
  await expect(row2.locator(".bfile-add")).toHaveText("+ PDF-Datei hinzufügen");
  await row2.locator("input.bfile-input").setInputFiles([{ name: "text.pdf", mimeType: "application/pdf", buffer: Buffer.from("kein PDF") }]);
  await expect(row2.locator(".bfile-stat")).toContainText("„text.pdf“: Das ist keine PDF-Datei");
  await expect(row2.locator(".bfile")).toHaveCount(0);
  await row2.locator("input.bfile-input").setInputFiles([{ name: "Arbeitsblatt: Zelle.pdf", mimeType: "application/pdf", buffer: PDF_BUF }]);
  await expect(row2.locator(".bfile")).toHaveCount(1);
  await expect(row2.locator(".bfile-name")).toHaveText(PDF_NAME);
  await expect(row2.locator(".bfile .bimg-meta")).toHaveText("600 KB");
  await row2.locator("input.bfile-input").setInputFiles(Array.from({ length: 3 }, (_, i) => ({ name: `k${i}.pdf`, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%k\n") })));
  await expect(row2.locator(".bfile")).toHaveCount(3);
  await expect(row2.locator(".bfile-stat")).toContainText("Nur noch 2 PDF-Dateien möglich (höchstens 3 je Aufgabe)");
  await expect(row2.locator(".bfile-add")).toBeDisabled();
  for (let i = 0; i < 2; i++) await row2.locator(".bfile .iconbtn.x").nth(1).click();   // die zwei kleinen wieder entfernen
  await expect(row2.locator(".bfile")).toHaveCount(1);
  await expect(row2.locator(".bfile-add")).toBeEnabled();
  await expect(row1.locator(".bfile")).toHaveCount(0);
  // der erste Bild-Upload scheitert (simulierter Serverfehler) → das zweite Bild derselben Aufgabe wird zurückgestellt;
  // von der PDF-Datei kommt Teil 1 an, Teil 2 scheitert. Das Blatt ist trotzdem angelegt, „Fehlende Dateien erneut
  // hochladen“ holt beide Bilder in der richtigen Reihenfolge nach und setzt die PDF-Datei beim fehlenden Teil fort
  let failOnce = true;
  await page.route("**/api/teacher/sheets/*/images", (route) => {
    if (!failOnce) return route.continue();
    failOnce = false;
    return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Testfehler", code: "server_error" }) });
  });
  let failPartOnce = true;
  await page.route("**/api/teacher/sheets/*/files", (route) => {
    if (!failPartOnce || JSON.parse(route.request().postData() || "{}").n !== 1) return route.continue();
    failPartOnce = false;
    return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Testfehler", code: "server_error" }) });
  });
  // Jahrgangsstufe ist Pflicht: ohne Wahl kein Anlegen (nichts gesendet)
  await expect(page.locator("#b-grade")).toHaveValue("");
  await page.click("#b-gen");
  await expect(page.locator("#b-err")).toHaveText("Bitte wählen Sie die Jahrgangsstufe der Lerngruppe – danach richtet die KI die Sprache ihrer Vorschläge und Hinweise aus.");
  await expect(page.locator("#b-grade")).toBeFocused();
  expect(await t.calls((r) => r.method === "POST" && r.path === "/api/teacher/sheets")).toEqual([]);
  await page.selectOption("#b-grade", "8");
  await page.click("#b-gen");
  await expect(page.locator("#b-result")).toBeVisible();
  await expect(page.locator("#b-res-img")).toHaveText("3 Dateien konnten nicht gespeichert werden (Aufgabe 1, Bild 1: Testfehler; Aufgabe 1, Bild 2: zurückgestellt; Aufgabe 2, PDF-Datei 1: Testfehler). Das Feibeitsblatt selbst ist angelegt.", { timeout: 60_000 });
  await expect(page.locator("#b-res-retry")).toBeVisible();
  await expect(page.locator("#b-res-retry")).toHaveText("Fehlende Dateien erneut hochladen");
  await expect(page.locator("#b-res-back")).toBeEnabled();
  await page.click("#b-res-retry");
  S.shown = (await page.locator("#b-res-code").textContent()).trim();
  expect(S.shown).toMatch(CODE_RE);
  expect(S.shown).toMatch(/[A-Z]/); expect(S.shown).toMatch(/[2-9]/);
  S.code = S.shown.replace("-", "");
  await expect(page.locator("#b-res-title")).toHaveText(TITLE);
  const created = (await t.calls((r) => r.method === "POST" && r.path === "/api/teacher/sheets"))[0];
  const sentTasks = JSON.parse(created.reqBody).tasks;
  expect(sentTasks.map((x) => x.material)).toEqual([MATERIAL_1, MATERIAL_2, undefined]);   // Modell statt HTML
  expect(created.reqBody).not.toContain("<");
  S.material = [MATERIAL_1, MATERIAL_2, []];
  await expect(page.locator("#b-res-img")).toHaveText("2 Bilder und 1 PDF-Datei sind gespeichert.", { timeout: 60_000 });
  await expect(page.locator("#b-res-retry")).toBeHidden();
  await page.unroute("**/api/teacher/sheets/*/images");
  await page.unroute("**/api/teacher/sheets/*/files");
  const allUps = await t.calls((r) => r.method === "POST" && r.path.endsWith("/images"));
  expect(allUps.map((r) => r.status)).toEqual([500, 200, 200]);
  const ups = allUps.filter((r) => r.status === 200);
  expect(JSON.parse(allUps[0].reqBody).id).toBe(JSON.parse(ups[0].reqBody).id);   // Wiederholung mit derselben Kennung
  for (const [i, u] of ups.entries()) {
    const req = JSON.parse(u.reqBody), res = JSON.parse(u.body);
    expect(Object.keys(req).sort()).toEqual(["alt", "data", "id", "mode", "task"]);   // kein Dateiname, nichts Persönliches
    expect(req).toMatchObject({ task: 1, mode: i === 0 ? "thumb" : "inline", alt: i === 0 ? "Skizze: Zelle mit Zellkern" : "" });
    expect(req.id).toMatch(/^[0-9a-f]{16}$/);
    expect(req.data).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(res.image).toMatchObject({ id: req.id, task: 1, pos: i, mode: req.mode, alt: req.alt, w: i === 0 ? 1600 : 300, h: i === 0 ? 800 : 450 });
    expect(res.image.bytes).toBeLessThanOrEqual(500 * 1024);
    S.imgs.push(res.image);
  }
  expect(S.imgs[1].mime).toBe("image/jpeg");
  // die PDF-Datei ging in zwei Teilen (je ≤ 512 KB) an den Server; nach dem Fehler bei Teil 2 setzt die Wiederholung genau
  // dort fort (Teil 1 wird nicht noch einmal gesendet); erst der zweite Teil macht die Datei vollständig
  const fAll = await t.calls((r) => r.method === "POST" && r.path.endsWith("/files"));
  expect(fAll.map((r) => [JSON.parse(r.reqBody).n, r.status])).toEqual([[0, 200], [1, 500], [1, 200]]);
  const fUps = fAll.filter((r) => r.status === 200);
  for (const [n, u] of fUps.entries()) {
    const req = JSON.parse(u.reqBody), res = JSON.parse(u.body);
    expect(Object.keys(req).sort()).toEqual(["bytes", "chunks", "data", "id", "n", "name", "task"]);
    expect(req).toMatchObject({ task: 2, name: PDF_NAME, bytes: PDF_BUF.length, chunks: 2, n });
    expect(req.id).toMatch(/^[0-9a-f]{16}$/);
    expect(Buffer.from(req.data, "base64").length).toBe(n === 0 ? 512 * 1024 : PDF_BUF.length - 512 * 1024);
    expect(res.file).toMatchObject({ id: req.id, task: 2, n, chunks: 2, complete: n === 1 });
    expect(res.existing).toBeUndefined();
    if (n === 0) S.pdf = { id: res.file.id, name: res.file.name, bytes: res.file.bytes };
  }
  expect(S.pdf).toEqual({ id: expect.stringMatching(/^[0-9a-f]{16}$/), name: PDF_NAME, bytes: PDF_BUF.length });
  // Checkliste beim Anlegen (Wunsch der Lehrkraft vom 03.12.2026): keine automatische Anfrage an eine andere KI als Claude – der Editor steht
  // mit den Vorschlägen der Lehrkraft vorausgefüllt da (ohne Aufzählungszeichen), „Mit Claude schreiben“ öffnet Unterricks mit diesem Blatt
  await expect(page.locator("#ck-save")).toBeEnabled({ timeout: 60_000 });
  await expect(page.locator("#ck-state")).toHaveText("Noch nicht bestätigt – vorausgefüllt mit Ihren Vorschlägen für die Checkliste. Lassen Sie Claude daraus eine konkrete Checkliste schreiben (oben) oder ändern Sie die Punkte selbst; erst mit „Checkliste bestätigen“ gilt die Checkliste (KI-Feedback, Lösungs-PDF der Schüler:innen, QR-Code).");
  for (const [i, t] of TASKS.entries()) await expect(page.locator("#ck-" + (i + 1))).toHaveValue(t.solution.split("\n").map((l) => l.replace(/^- /, "")).join("\n"));
  await expect(page.locator("#ck-claude")).toHaveAttribute("href", "https://unterricks.de/#/lk/feibeitsblatt/" + S.code);
  await expect(page.locator("#ck-claude")).toHaveAttribute("target", "_blank");
  await expect(page.locator("#ck-claude")).toHaveText("Checkliste und Musterlösungen mit Claude schreiben (öffnet Unterricks in neuem Tab)");
  await expect(page.locator("#so-state")).toHaveText("Noch kein Lösungsteil. Lassen Sie Claude die Musterlösungen, Informationen zur Sachlage und Fachbegriffe schreiben („Mit Claude schreiben“ oben – Claude schreibt sie zusammen mit der Checkliste), oder tragen Sie ihn selbst ein.");
  expect((await mockCount("checklist")) + (await mockCount("solution"))).toBe(0);   // nichts ging an die KI des Feibeitsblatts
  // Notlösung (nur auf Klick): Vorschlag der KI des Feibeitsblatts (je Zeile der Vorschläge ein Punkt, ohne Vorschläge aus der Aufgabenstellung)
  await ckFallback(page);
  await expect(page.locator("#ck-state")).toHaveText("Vorschlag der KI des Feibeitsblatts (Notlösung, nicht von Claude) – noch nicht gespeichert. Bitte prüfen und ändern Sie die Punkte; erst mit „Checkliste bestätigen“ gilt die Checkliste (KI-Feedback, Lösungs-PDF der Schüler:innen, QR-Code).");
  await expect(page.locator("#ck-sugg-1")).toHaveText("Ihre Vorschläge: Innere Instanz des Menschen · Unterscheidet zwischen gut und böse · Meldet sich als schlechtes Gewissen");
  await expect(page.locator("#ck-grade")).toHaveValue("8");
  for (const [i, pts] of CK_MAIN.entries()) await expect(page.locator("#ck-" + (i + 1))).toHaveValue(pts.join("\n"));
  await confirmChecklist(page);
  const soExp = expectedSolution([1, 2, 3]);
  for (const x of soExp.tasks) await expect(page.locator("#so-" + x.n)).toHaveValue(x.text);
  await expect(page.locator("#so-sach")).toHaveValue(soExp.sachlage);
  await expect(page.locator("#so-t-1")).toHaveValue(soExp.terms[0].t);
  await expect(page.locator("#so-d-1")).toHaveValue(soExp.terms[0].d);
  await expect(page.locator("#so-state")).toHaveText(/^Bestätigter Lösungsteil vom \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr – die Schüler:innen bekommen ihn nach ihrer Abgabe in ihrer Lösungs-PDF\.$/);
  await page.click("#b-res-back");
  await expect(page.locator("#t-sel")).toBeVisible();
  await expect(page.locator("#t-sel-code")).toHaveText(S.shown);
  await expect(page.locator("#t-subs-sum")).toHaveText("Noch keine Abgaben.");
  const row = page.locator("#t-sheets-body tr", { hasText: S.shown });
  await expect(row.locator("td")).toHaveText([TITLE, S.shown, /\d\d\.\d\d\.\d{4}, \d\d:\d\d/, "3", "0"]);
  await page.locator("#t-sel-det summary").click();
  await expect(page.locator("#t-sel-det summary")).toHaveText("Aufgaben und Vorschläge für die Checkliste");
  await expect(page.locator("#t-sel-tasks .si")).toHaveCount(3);
  await expect(page.locator("#t-sel-tasks .si").nth(0).locator(".task-label").last()).toHaveText("Vorschläge für die Checkliste");
  await expect(page.locator("#t-sel-tasks .si").nth(0).locator(".sol")).toHaveText(TASKS[0].solution);
  await expect(page.locator("#t-sel-tasks .si").nth(2).locator(".sol")).toHaveText("– keine (die Checkliste entsteht aus Aufgabenstellung und Material) –");
  const si0 = page.locator("#t-sel-tasks .si").nth(0);
  await expect(si0.locator(".material p")).toHaveCount(2);
  await expect(si0.locator(".material a")).toHaveAttribute("target", "_blank");
  await expect(page.locator("#t-sel-tasks .si").nth(2).locator(".material")).toHaveCount(0);
  await expect(si0.locator(".timgs .thumbbtn")).toHaveCount(2);
  await expect(si0.locator(".timgs .thumbbtn img").nth(0)).toHaveAttribute("src", /^data:image\/(png|jpeg);base64,/, { timeout: 15_000 });
  expect(await si0.locator(".timgs .thumbbtn img").nth(0).evaluate((e) => [e.naturalWidth, e.naturalHeight])).toEqual([1600, 800]);
  await expect(si0.locator(".timgs .thumbbtn").nth(0)).toHaveAttribute("title", "Miniatur rechts (Klick vergrößert) – Skizze: Zelle mit Zellkern");
  await expect(si0.locator(".timgs .thumbbtn").nth(1)).toHaveAttribute("title", "Groß zwischen Aufgabe und Antwortfeld");
  await expect(page.locator("#t-sel-tasks .si").nth(1).locator(".timgs")).toHaveCount(0);
  // die PDF-Datei erscheint bei Aufgabe 2 als Download-Button (Name und Größe), sonst nirgends
  const si1 = page.locator("#t-sel-tasks .si").nth(1);
  await expect(si1.locator(".tfiles .filebtn")).toHaveCount(1);
  await expect(si1.locator(".tfiles .filebtn .filebtn-name")).toHaveText(PDF_NAME);
  await expect(si1.locator(".tfiles .filebtn .filebtn-meta")).toHaveText("PDF, 600 KB · in neuem Tab öffnen");
  await expect(page.locator("#t-sel-tasks .si").nth(0).locator(".tfiles")).toHaveCount(0);
  await expect(page.locator("#t-sel-tasks .si").nth(2).locator(".tfiles")).toHaveCount(0);
  await expect(page.locator("#t-sel-tasks .tvideos, #t-sel-tasks iframe")).toHaveCount(0);   // ohne Videos

  // Der API-Schlüssel verlässt den Server nie
  for (const r of await t.calls()) expect(r.body, r.method + " " + r.path).not.toContain(AI_KEY);
  await closePage(t);
});

// Am Worker (Tests: 127.0.0.1) ist die Checklisten-Seite hinter dem QR-Code eine andere Adresse (PUBLIC_URL, GitHub Pages)
const CHECK_GITHUB = "Nur wenn du eine Checkliste über den QR-Code öffnest: GitHub, Inc. (USA) liefert die Checklisten-Seite (feibeitsblatt.janrickmer.de) aus (GitHub Pages) " +
  "und verarbeitet dabei technisch die Internetadresse deines Geräts. Für Übermittlungen in die USA stützt sich GitHub auf das EU-US Data Privacy Framework, ersatzweise auf Standardvertragsklauseln.";
// Über GitHub Pages ausgeliefert: GitHub ist Empfänger für die ganze Seite
const GITHUB_PAGES_ITEM = "GitHub, Inc. (USA) liefert diese Seite aus (GitHub Pages) und verarbeitet dabei technisch die Internetadresse deines Geräts. Für Übermittlungen in die USA stützt sich GitHub auf das EU-US Data Privacy Framework, ersatzweise auf Standardvertragsklauseln.";
// Liste „Wer bekommt die Daten?“ im ausführlichen Hinweis (H = Ebene der Abschnittsüberschriften) – die Rechtsgrundlagen nennen GitHub Pages auch
const recipients = (loc, H) => loc.locator(H + '.privh:text-is("Wer bekommt die Daten?") + ul > li');
// Seite „Impressum & Datenschutz“ (#screen-legal) prüfen: Impressum aus window.FEIBEITSBLATT_OPERATOR, darunter der vollständige
// Hinweis mit Frist und KI-Empfängern von GET /api/privacy
async function checkLegal(lp, { days = 30, deliver = DELIVER_WORKER, github = CHECK_GITHUB } = {}) {
  await expect(lp.locator("#screen-legal")).toHaveClass(/active/);
  await expect(lp.locator("#legal-h")).toHaveText("Impressum & Datenschutz");
  await expect(lp.locator("#legal-h")).toBeFocused();
  await expect(lp.locator("#screen-legal h2").first()).toHaveText("Impressum");
  await expect(lp.locator(".legal-lead")).toHaveText("Angaben gemäß § 18 Abs. 1 Medienstaatsvertrag (MStV)");
  expect(await lp.locator("#legal-addr").innerText()).toBe("Jan-Rickmer Feindt\nAn der Bauna 30\n34270 Schauenburg\nDeutschland");
  await expect(lp.locator("#legal-mail")).toHaveText("E-Mail: " + OP.email);
  await expect(lp.locator("#legal-mail a")).toHaveAttribute("href", "mailto:" + OP.email);
  await expect(lp.locator(".legal-free")).toHaveText("Feibeitsblatt ist ein nicht kommerzielles Angebot und wird unentgeltlich bereitgestellt.");
  await expect(lp.locator("#legal-status")).toHaveText("");
  const lpriv = lp.locator("#legal-privfull");
  await expect(lpriv.locator("h2")).toHaveText("Datenschutzerklärung");   // offen, kein details – Abschnitte als h3
  await expect(lpriv.locator("details")).toHaveCount(0);
  await expect(lpriv.locator("h3.privh")).toHaveText(PRIV_HEADS);
  await expect(lpriv).toContainText(OP_RESP);
  await expect(lpriv.locator('h3.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText(privBases(true, deliver));
  await expect(lpriv).toContainText("wird " + days + " Tage nach dem Eingang auf dem Server automatisch gelöscht (oder kurz danach)");   // Frist von GET /api/privacy
  await expect(lpriv).toContainText(new RegExp("Wenn du das KI-Feedback anforderst: der KI-Dienst „127\\.0\\.0\\.1:\\d+ \\(Betreiber und Sitz: vom Betreiber dieser Seite zu prüfen\\)“\\. Er bekommt deine Antworten zusammen mit den Aufgaben, dem Material, der Checkliste und den Erwartungen deiner Lehrkraft"));
  await expect(lpriv).toContainText(CK_SEND);   // Empfänger wie bei einem Blatt
  await expect(lpriv).toContainText("Grundlage einer Übermittlung außerhalb der EU: vom Betreiber dieser Seite beim Anbieter zu prüfen.");
  await expect(lpriv).toContainText("Wende dich dafür an den Betreiber (E-Mail: " + OP.email + ").");
  await expect(lpriv).toContainText("Einer Verarbeitung nach Art. 6 Abs. 1 Buchst. f DSGVO kannst du aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO).");
  await expect(lpriv).toContainText(OP_COMPLAIN);
  // Widerspruch gegen die Tippzeit-Messung: ohne geöffnetes Blatt kein Schalter, aber wo er steht und was er bewirkt
  await expect(lpriv.locator("input")).toHaveCount(0);
  // (eigener Abschnitt, gleiche Ebene wie die übrigen, vor „Deine Rechte“ – dort nur ein Verweis)
  await expect(lpriv.locator(`h3.privh:text-is("${TT_OBJ_HEAD}") + p`)).toHaveText("Der Messung der Tippzeiten kannst du direkt widersprechen, sobald du ein Feibeitsblatt geöffnet hast: Unter „Alle Informationen zum Datenschutz“ – " +
    "auf der Seite „Deine Angaben“ und im Schreibbereich unter den Aufgaben – steht im Abschnitt „" + TT_OBJ_HEAD + "“ der Schalter „" + TT_SWITCH + "“. " + TT_EFFECT + " " + TT_SCOPE);
  await expect(lpriv.locator(`h3.privh:text-is("${TT_OBJ_HEAD}") + p + h3`)).toHaveText("Deine Rechte");
  await expect(lpriv).toContainText("Der Tippzeit-Messung kannst du direkt mit einem Schalter widersprechen – siehe „" + TT_OBJ_HEAD + "“.");
  await expect(lpriv).toContainText(TT_PURPOSE);
  await expect(lpriv.locator('h3.privh:text-is("Welche Daten?") + p + p')).toHaveText(TT_ACCESS);   // § 25 TDDDG: nur die Tatsache
  await expect(recipients(lpriv, "h3").filter({ hasText: "GitHub" })).toHaveText([github]);
  const auth = lpriv.locator(`a[href="${OP_AUTH_URL}"]`);
  await expect(auth).toHaveAttribute("target", "_blank");
  await expect(auth).toHaveAttribute("rel", "noopener noreferrer");
  await expect(lp.locator("#legal-other")).toHaveText("Bei Feibeitsblättern ohne KI-Feedback (ohne bestätigte Checkliste der Lehrkraft und ohne Lückentext) entfallen die Angaben zum KI-Feedback – deine Antworten gehen dann an keine KI. " +
    "Bei Partner- oder Gruppenarbeit gilt es ebenso für alle in der Gruppe – mit den Besonderheiten im Abschnitt „Partner- und Gruppenarbeit live“ weiter unten; wer die Angaben einträgt, trägt die Kürzel der anderen mit ein. " +
    "Was für dein Feibeitsblatt gilt, steht nach der Eingabe des Codes auf der Seite „Deine Angaben“ und im Schreibbereich unter den Aufgaben.");
  // Feibeitsblatt als Finale eines Escape-Rooms: eigener Abschnitt in allgemeiner Form (der Hinweis darüber bleibt unverändert)
  const lesc = lp.locator("#legal-escape");
  await expect(lesc.locator("h2")).toHaveText("Feibeitsblatt als Finale eines Escape-Rooms");
  await expect(lesc.locator("p")).toHaveText([
    "Manche Feibeitsblätter sind das Finale eines Escape-Rooms: Du öffnest sie über den Link am Ende des Escape-Rooms oder mit deiner Überblick-PDF (auf der Startseite „Zwischenstand-PDF hochladen“); es gibt dann nur Einzelarbeit. Zusätzlich zu den Angaben oben gilt:",
    ESC_PURPOSE_GENERAL, ESC_DATA(""), ESC_TEACHER, ESC_MAIL, ESC_STAY]);
  await expect(lesc.locator(`a[href="mailto:${OP.email}"]`)).toHaveCount(1);
  // Feibeitsblätter mit YouTube-Videos: ebenso ein eigener Abschnitt in allgemeiner Form (der Hinweis darüber nennt YouTube nicht)
  const lvid = lp.locator("#legal-video");
  await expect(lvid.locator("h2")).toHaveText("Feibeitsblätter mit Videos von YouTube");
  await expect(lvid.locator("p")).toHaveText([
    "Manche Feibeitsblätter enthalten Videos von YouTube, die deine Lehrkraft unter dem Material einer Aufgabe eingebettet hat; zuerst siehst du dort nur einen Platzhalter ohne Vorschaubild. Zusätzlich zu den Angaben oben gilt dann:",
    YT_PURPOSE, YT_DATA, YT_BASIS, YT_RECIPIENT, YT_STAY, YT_CHOICE, YT_RIGHTS,
    "Auf einem ausgedruckten Feibeitsblatt führt zu jedem Video ein QR-Code mit der ausgeschriebenen Adresse direkt zu YouTube: Scannst du ihn oder gibst du die Adresse ein, rufst du YouTube direkt auf; dort gelten die Bedingungen von YouTube."]);
  await expect(lvid.locator("iframe, img, a")).toHaveCount(0);
  await expect(lpriv).not.toContainText(/YouTube|Google/);
  // Partner- und Gruppenarbeit live: eigener Abschnitt in allgemeiner Form (nach den Foto-Aufgaben)
  const llive = lp.locator("#legal-live");
  await expect(llive.locator("h2")).toHaveText("Partner- und Gruppenarbeit live");
  expect(await lp.$eval("#legal-live", (e) => e.previousElementSibling.id)).toBe("legal-photo");
  await expect(llive.locator("p").nth(0)).toHaveText("Wählst du „Partner- / Gruppenarbeit“, arbeitet ihr live an einem oder an mehreren Geräten zusammen. Zusätzlich zu den Angaben oben gilt dann:");
  await expect(llive.locator("p").nth(1)).toHaveText(LIVE_SHORT);
  await expect(llive).toContainText("Zugangswort und Zahlencode erhält der Server nie.");
  await expect(llive).toContainText("dieser Speicher liegt in der EU");
  await expect(llive).toContainText("ohne Abgabe 30 Tage nach der letzten Änderung gelöscht");
  await expect(llive.locator("p").last()).toHaveText("Tippzeiten misst diese Seite bei Partner- und Gruppenarbeit nicht – auch nicht, wenn ihr ohne Live-Verbindung gemeinsam an einem Gerät arbeitet; die Angaben oben zur Tippzeit-Messung gelten nur für die Einzelarbeit.");
  expect(await llive.textContent()).not.toMatch(/Server in der EU/);
  for (const w of ["Deine Schule", "Datenschutzbeauftragte", "Schulgesetz", "HSchG", "frag deine Lehrkraft"]) await expect(lp.locator("#screen-legal")).not.toContainText(w);
  await expect(lp.locator("#foot-legal")).toBeHidden();   // auf der Seite selbst kein Link auf sich
  await expect(lp.locator("#pagefoot")).toContainText("Copyright Jan-Rickmer Feindt");
}
// Link „Impressum & Datenschutz“ in der Fußzeile: öffnet die Seite in einem neuen Tab (die erste Seite bleibt, wie sie war)
async function openLegalTab(page) {
  const foot = page.locator("#foot-legal");
  await expect(foot).toBeVisible();
  await expect(foot).toHaveText("Impressum & Datenschutz (öffnet in neuem Tab)");
  expect(await foot.evaluate((a) => [a.getAttribute("href"), a.target, a.rel])).toEqual(["#impressum", "_blank", "noopener"]);
  const ctx = page.context(), errors = [];
  const loaded = ctx.waitForEvent("response", (r) => new URL(r.url()).pathname === "/api/privacy");
  const [lp] = await Promise.all([ctx.waitForEvent("page"), foot.click()]);
  lp.on("pageerror", (e) => errors.push(String(e)));
  expect((await loaded).status()).toBe(200);
  expect(new URL(lp.url()).hash).toBe("#impressum");
  return { lp, errors };
}
// PRIVAT_SHOTS_OUT=<Ordner> npm run test:e2e speichert Bildschirmfotos der Seite „Impressum & Datenschutz“, des Lehrkraft-Bereichs
// „Datenschutz und Löschfrist“ und des Angaben-Bildschirms mit der Kurzfassung (375 und 1280 px)
const PRIVAT_SHOTS = process.env.PRIVAT_SHOTS_OUT || "";
test("1b Datenschutz: verantwortlich ist der Betreiber (privates Angebot) – „Impressum & Datenschutz“ über die Fußzeile (neuer Tab) und #impressum, auch über GitHub Pages; Lehrkraft: Betreiber schreibgeschützt, Löschfrist, Vorschau", async ({ browser }) => {
  // Schüler:in: Startseite mit Link in der Fußzeile → neuer Tab, die Startseite bleibt
  const s = await openPage(browser);
  const sp = s.page;
  await expect(sp.locator("#start-privacy")).toHaveText("Datenschutz: Beim Laden dieser Seite und beim Prüfen des Codes verarbeitet Cloudflare, Inc. (USA; betreibt den Server dieser Seite) technisch die Internetadresse (IP-Adresse) deines Geräts. " +
    "Alle Informationen zum Datenschutz – auch, wer verantwortlich ist – findest du unter „Impressum & Datenschutz“ ganz unten auf der Seite und nach der Eingabe des Codes passend zu deinem Feibeitsblatt.");
  const { lp, errors } = await openLegalTab(sp);
  await expect(sp.locator("#screen-start")).toHaveClass(/active/);
  await checkLegal(lp);
  await shots(lp, "impressum", [375, 1280], PRIVAT_SHOTS);
  // „← zur Startseite“: Hash weg, Startseite mit Fokus im Code-Feld
  await lp.click("#legal-home");
  await expect(lp.locator("#screen-start")).toHaveClass(/active/);
  expect(new URL(lp.url()).hash).toBe("");
  await expect(lp.locator("#code-input")).toBeFocused();
  await expect(lp.locator("#foot-legal")).toBeVisible();
  expect(errors).toEqual([]);
  await lp.close();
  // direkt über #impressum: nur der Hash ändert sich (hashchange) – und mit „Zurück“ wieder zur Startseite
  await sp.goto("/#impressum");
  await checkLegal(sp);
  await sp.goBack();
  await expect(sp.locator("#screen-start")).toHaveClass(/active/);
  // Abruf scheitert: allgemeine Angaben statt falscher (KI-Dienst wird vor dem Senden genannt, Frist nach der Eingabe des Codes)
  await sp.route("**/api/privacy", (r) => r.abort());
  await sp.goto("/#impressum");
  await expect(sp.locator("#legal-status")).toHaveText("Die aktuellen Angaben zum KI-Dienst und zur Löschfrist konnten gerade nicht geladen werden – deshalb stehen hier allgemeine Angaben. " +
    "Den KI-Dienst (und eine Reserve) nennt dir diese Seite, bevor etwas gesendet wird; die Löschfrist steht nach der Eingabe des Codes auf der Seite „Deine Angaben“.");
  await expect(sp.locator("#legal-privfull")).toContainText("Wenn du das KI-Feedback anforderst: der KI-Dienst, den deine Lehrkraft eingerichtet hat – und, falls sie eine Reserve eingerichtet hat, ein zweiter KI-Dienst, wenn der erste nicht antwortet, ausgelastet ist, sein Tageskontingent aufgebraucht hat oder kein brauchbares Feedback liefert. Diese Seite nennt dir jeden mit Sitz und Grundlage der Übermittlung, bevor etwas gesendet wird.");
  await expect(sp.locator("#legal-privfull")).toContainText("wird nach der Frist automatisch gelöscht, die deine Lehrkraft festgelegt hat – sie steht nach der Eingabe des Codes auf der Seite „Deine Angaben“");
  await expect(sp.locator("#legal-privfull")).toContainText(OP_RESP);
  await sp.unroute("**/api/privacy");
  await sp.click("#legal-home2");
  await expect(sp.locator("#screen-start")).toHaveClass(/active/);

  // Angaben-Bildschirm (Zeitpunkt der Erhebung): Kurzfassung und alle Informationen nennen den Betreiber; Frist 30 Tage (Vorgabe)
  await enterCode(sp, S.shown);
  await chooseSingle(sp);
  await expect(sp.locator("#p-klasse-hint")).toHaveText(KLASSE_HINT);   // die Angaben gehen schon mit dem KI-Feedback (Erstversuch) an die Lehrkraft
  const short = sp.locator("#p-privacy-short");
  await expect(short).toHaveText(new RegExp("^Datenschutz: " + OP_SHORT.replace(/[.()]/g, "\\$&") + " Auf dem Server werden deine Angaben und Antworten nur verschlüsselt gespeichert – lesen kann sie dort nur deine Lehrkraft\\. Nach 30 Tagen werden sie automatisch gelöscht\\. " +
    "Nur wenn du deinen Zwischenstand online sicherst, liegt auch er verschlüsselt auf dem Server – laden kann ihn nur, wer deinen Zwischenstand-Code kennt\\. " +
    "Das KI-Feedback ist freiwillig\\. Deine Antworten gehen – ohne deine Angaben – an den KI-Dienst „127\\.0\\.0\\.1:\\d+ \\(Betreiber und Sitz: vom Betreiber dieser Seite zu prüfen\\)“, wenn du das KI-Feedback anforderst – die KI vergleicht sie dann mit der Checkliste deiner Lehrkraft\\. Auch die Rechtschreibprüfung ist freiwillig\\. " +
    reEsc(TT_SHORT) + "$"));
  await expectTtShort(short);   // zur Tippzeit-Messung nur dieser eine Satz – Schalter, Wirkung und Geltungsbereich im ausführlichen Hinweis darunter
  await shots(sp, "angaben", [375, 1280], PRIVAT_SHOTS);
  const full = sp.locator("#p-privfull");
  expect(await full.evaluate((e) => e.open)).toBe(false);   // aufklappbar
  await full.locator("summary").click();
  await expect(full.locator("summary")).toHaveText("Alle Informationen zum Datenschutz");
  await expect(full.locator("h2.privh")).toHaveText(PRIV_HEADS);   // unter h1 „Deine Angaben“ → h2
  await expect(full).toContainText(OP_RESP + " Deine Angaben und Antworten liest deine Lehrkraft, die das Feibeitsblatt mit dem Lehrkraft-Zugang dieser Seite angelegt hat. Bei Fragen kannst du dich an den Betreiber oder an deine Lehrkraft wenden.");
  await expect(full.locator('h2.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText(privBases(true, DELIVER_WORKER));
  await expect(full).toContainText("wird 30 Tage nach dem Eingang auf dem Server automatisch gelöscht");
  await expect(full).toContainText("bis zu 7 Tage (bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage)");
  // nie behaupten, der Server sehe die Antworten nur verschlüsselt: für das KI-Feedback verarbeitet er sie kurz unverschlüsselt
  await expect(full).toContainText("Für das KI-Feedback verarbeitet der Server deine Antworten – ohne deine Angaben – kurz unverschlüsselt, um sie an den KI-Dienst weiterzugeben; er speichert sie nicht.");
  // nach der Abgabe gibt es keine KI-Rückmeldung mehr – nichts geht dann an die KI
  await expect(full).toContainText(CK_SEND);
  await expect(full).not.toContainText("finale KI-Rückmeldung");
  await expect(full).not.toContainText("nachgereicht");
  await expect(full).toContainText("Grundlage einer Übermittlung außerhalb der EU: vom Betreiber dieser Seite beim Anbieter zu prüfen.");
  await expect(full).toContainText("Learneo ist nach dem EU-US Data Privacy Framework zertifiziert");
  await expect(full).toContainText("in Zählern, die Missbrauch und Überlastung verhindern (z. B. zu viele Abgaben aus einem Netz) – höchstens etwa einen Tag lang.");
  // die Checklisten-Seite hinter dem QR-Code eines ausgedruckten Arbeitsblattes verweist hierher: Zweck und Speicherdauer der Häkchen
  // Diese Seite kommt hier vom Worker, der QR-Code führt aber auf GitHub Pages (PUBLIC_URL): dort liegt die Checklisten-Seite
  await expect(full).toContainText("Bekommst du ein Feibeitsblatt ausgedruckt, kann ein QR-Code darauf zu einer Checkliste deiner Lehrkraft führen: Dort hakst du ab, was deine Antwort schon erfüllt. Dafür lädt die Checklisten-Seite (feibeitsblatt.janrickmer.de) nur die Checkliste vom Server – ohne Angaben zu dir; die Internetadresse deines Geräts wird dabei wie beim Laden der Seite verarbeitet. Deine Häkchen bleiben auf diesem Gerät und werden nicht gesendet. " +
    "Nach jeder Abgabe lädt diese Seite die Checkliste und den Lösungsteil deiner Lehrkraft (Musterlösungen, Informationen zur Sachlage, Fachbegriffe) vom Server – ohne Angaben zu dir –, damit sie in deiner Lösungs-PDF stehen.");
  await expect(full).toContainText("Die Häkchen einer solchen Checkliste löscht die Checklisten-Seite (feibeitsblatt.janrickmer.de) beim nächsten Aufruf in diesem Browser, wenn du sie 7 Tage nicht geändert hast; früher geht es mit „Alle Häkchen entfernen“.");
  await expect(full).toContainText("Deine Einwilligung zur Rechtschreibprüfung kannst du jederzeit für die Zukunft widerrufen – nutze die Prüfung dann einfach nicht mehr; Prüfungen, die schon stattgefunden haben, bleiben davon unberührt.");
  await expect(full).toContainText(OP_COMPLAIN);
  expect(await full.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(["mailto:" + OP.email, "mailto:" + OP.email, OP_AUTH_URL]);
  // Tippzeiten: Zweck (nur als Anlass für ein Gespräch), Daten samt Zugriff auf das Gerät (§ 25 TDDDG), Empfänger, Speicherdauer,
  // Freiwilligkeit – und der Schalter im eigenen Abschnitt „Widerspruch gegen die Tippzeit-Messung“ vor „Deine Rechte“
  await expect(full).toContainText(TT_PURPOSE);
  await expect(full.locator('h2.privh:text-is("Welche Daten?") + p + p')).toHaveText(TT_ACCESS);
  await expect(full).toContainText("Außerdem deine Antworten mit ihren Tippzeiten (je eingegebenem Zeichen, wie viele Millisekunden seit dem vorangehenden Zeichen vergangen sind – längere Pausen nur als „mehr als 70 Millisekunden“, keine Uhrzeiten –, bei eingefügtem Text nur der Vermerk „eingefügt“; nach einem Widerspruch keine), die KI-Rückmeldungen");
  await expect(recipients(full, "h2").first()).toHaveText("Deine Lehrkraft – nur sie kann deine auf dem Server gespeicherten Angaben und Antworten lesen. Sie sieht auch die Tippzeiten – als Färbung deiner Antworten; an einen KI-Dienst oder an die Rechtschreibprüfung gehen die Tippzeiten nie. " +
    "Einen Zwischenstand, den du online sicherst, kann auch sie nicht lesen – ihn kann nur laden, wer deinen Zwischenstand-Code kennt.");   // online gesicherter Zwischenstand (3h)
  await expect(full).toContainText("Gespeichert werden deine Angaben und Antworten (samt Tippzeiten) dort nur verschlüsselt.");
  await expect(full).toContainText(TT_STAY);
  await expect(full).toContainText("Die Tippzeiten misst diese Seite, solange du nicht widersprichst (siehe „" + TT_OBJ_HEAD + "“).");
  await expect(full).toContainText("Einer Verarbeitung nach Art. 6 Abs. 1 Buchst. f DSGVO kannst du aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO). " +
    "Der Tippzeit-Messung kannst du direkt mit einem Schalter widersprechen – siehe „" + TT_OBJ_HEAD + "“. Deine Einwilligung zur Rechtschreibprüfung");
  const ttSw = full.getByRole("checkbox", { name: TT_SWITCH });
  // eigener Abschnitt: Überschrift (h2 wie die übrigen) → Schalter mit Wirkung und Geltungsbereich → „Deine Rechte“
  expect(await ttSw.evaluate((e) => { const b = e.closest(".ttoptbox"); return [b.previousElementSibling.tagName, b.previousElementSibling.className, b.previousElementSibling.textContent, b.nextElementSibling.textContent]; }))
    .toEqual(["H2", "privh", TT_OBJ_HEAD, "Deine Rechte"]);
  await expect(ttSw).toBeEnabled();
  await expect(ttSw).not.toBeChecked();
  // Wirkung und Geltungsbereich per aria-describedby (zwei Absätze); die Rückmeldung (role=status) direkt unter dem Schalter
  expect(await ttSw.evaluate((e) => [e.id, e.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id).textContent),
    e.closest(".ttoptbox").firstElementChild.textContent, e.closest("label").nextElementSibling.className]))
    .toEqual(["p-privfull-ttoff", [TT_EFFECT, TT_SCOPE], "Der Messung der Tippzeiten kannst du direkt hier widersprechen:", "ttopt-st"]);
  expect(await ttSw.evaluate((e) => e.closest("label").getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);   // ganze Zeile klickbar
  // die Seite kommt hier vom Worker: GitHub nur für die Checklisten-Seite hinter dem QR-Code
  await expect(recipients(full, "h2").filter({ hasText: "GitHub" })).toHaveText([CHECK_GITHUB]);
  await expect(full).not.toContainText("liefert diese Seite aus");
  for (const w of ["sieht deine Angaben und Antworten nur verschlüsselt", "erst bei der Abgabe verschlüsselt an die Lehrkraft", "Deine Schule", "Datenschutzbeauftragte", "Schulgesetz"]) await expect(sp.locator("#screen-person")).not.toContainText(w);
  await closePage(s);

  // dieselbe Seite über GitHub Pages ausgeliefert (FEIBEITSBLATT_API ≠ ""): GitHub ist ein weiterer Empfänger (IP-Adresse)
  const gctx = await browser.newContext();
  await gctx.addInitScript(() => { window.FEIBEITSBLATT_API = location.origin; window.FEIBEITSBLATT_PROGRESS_MS = 0; });
  const gp = await gctx.newPage();
  const gerrors = [];
  gp.on("pageerror", (e) => gerrors.push(String(e)));
  await gp.goto("/");
  await expect(gp.locator("#start-privacy")).toContainText("verarbeiten GitHub, Inc. (USA; liefert diese Seite aus) und Cloudflare, Inc. (USA; betreibt den Server dieser Seite)");
  const g = await openLegalTab(gp);   // der neue Tab bekommt dasselbe Init-Skript (GitHub Pages)
  await checkLegal(g.lp, { deliver: "über Cloudflare und GitHub Pages", github: GITHUB_PAGES_ITEM });
  expect(g.errors).toEqual([]);
  await g.lp.close();
  await gp.goto("/#impressum");
  await checkLegal(gp, { deliver: "über Cloudflare und GitHub Pages", github: GITHUB_PAGES_ITEM });
  await gp.click("#legal-home");
  await enterCode(gp, S.shown);
  await chooseSingle(gp);
  await gp.locator("#p-privfull summary").click();
  await expect(recipients(gp.locator("#p-privfull"), "h2").filter({ hasText: "GitHub" })).toHaveText([GITHUB_PAGES_ITEM]);
  await expect(gp.locator('#p-privfull h2.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText(privBases(true, "über Cloudflare und GitHub Pages"));
  await expect(gp.locator("#p-privfull")).toContainText("Dafür lädt diese Seite nur die Checkliste vom Server");   // hier ist es dieselbe Seite
  expect(gerrors).toEqual([]);
  await gctx.close();

  // Lehrkraft: keine Warnung (Frist 30 Tage gilt), Infozeile nennt den Betreiber → „Datenschutz und Löschfrist“
  const t = await openPage(browser);
  const page = t.page;
  await teacherLogin(page, PW);
  await expect(page.locator("#t-privwarn")).toBeHidden();
  await expect(page.locator("#t-privinfo")).toHaveText(OP_INFO + "Abgaben und Erstversuche werden 30 Tage nach dem Eingang automatisch gelöscht (Vorgabe – unter „Datenschutz und Löschfrist“ änderbar).");
  await page.click("#t-privacy");
  await expect(page.locator("#tv-privacy")).toBeVisible();
  await expect(page.locator("#tv-privacy h1")).toHaveText("Datenschutz und Löschfrist");
  await expect(page.locator("#tv-privacy .sub")).toHaveText("Feibeitsblatt ist ein privates, nicht kommerzielles Angebot, kein Angebot einer Schule. Verantwortlich für die Verarbeitung ist der Betreiber dieser Seite – ihn nennt der Datenschutzhinweis, den die Schüler:innen vor dem Schreiben sehen (Informationspflicht nach Art. 13 DSGVO). Hier legen Sie fest, wann Abgaben und Erstversuche automatisch gelöscht werden.");
  // Betreiber und Aufsichtsbehörde: schreibgeschützt (fest in index.html), keine Schulfelder und keine Vorlage „Hessen“ mehr
  await expect(page.locator("#tv-privacy h2.pvh").first()).toHaveText("Verantwortlich (fest in index.html eingetragen)");
  await expect(page.locator("#pv-operator p")).toHaveText([OP.name + ", " + OP.addr + ", E-Mail: " + OP.email,
    "Feibeitsblatt ist ein privates, nicht kommerzielles und kostenloses Angebot – kein Angebot einer Schule.",
    "Zuständige Datenschutz-Aufsichtsbehörde: " + OP_AUTH + ", datenschutz.hessen.de (öffnet in neuem Tab)"]);
  await expect(page.locator("#pv-operator input, #pv-operator textarea")).toHaveCount(0);
  await expect(page.locator("#pv-operator-hint a")).toHaveAttribute("href", "#impressum");
  await expect(page.locator("#pv-operator-hint a")).toHaveAttribute("target", "_blank");
  for (const id of ["pv-name", "pv-addr", "pv-dpo", "pv-basis", "pv-auth", "pv-url", "pv-hessen"]) await expect(page.locator("#" + id)).toHaveCount(0);
  await expect(page.locator("#pv-days")).toHaveValue("30");
  await expect(page.locator("#pv-days")).toBeFocused();
  await expect(page.locator("#pv-days option")).toHaveText(["7 Tagen", "14 Tagen", "30 Tagen (Vorgabe)", "60 Tagen", "90 Tagen", "180 Tagen", "365 Tagen"]);
  await expect(page.locator("#pv-status")).toHaveText("Die Löschfrist von 30 Tagen ist die Vorgabe dieser Installation – mit „Speichern“ legen Sie sie selbst fest.");
  await expect(page.locator("#pv-days-effect")).toHaveText("Mit dieser Frist würde jetzt nichts gelöscht.");
  const pv = page.locator("#pv-preview");
  expect(await pv.locator("details.privfull").evaluate((e) => e.open)).toBe(true);   // Vorschau aufgeklappt
  await expect(pv.locator("h3.privh")).toHaveText(PRIV_HEADS);
  await expect(pv.getByRole("checkbox", { name: TT_SWITCH })).toBeDisabled();   // Vorschau: der Schalter der Schüler:innen ohne Wirkung
  await expect(pv.locator(".privacy")).toContainText(OP_SHORT);
  await expect(pv.locator(".privacy")).toContainText("Auch die Rechtschreibprüfung ist freiwillig.");   // Vorschau: dieselbe Kurzfassung wie auf dem Angaben-Bildschirm …
  await expectTtShort(pv.locator(".privacy"));   // … mit dem einen Satz zur Tippzeit-Messung
  await expect(pv.locator("details.privfull")).toContainText(TT_PURPOSE);   // alles Weitere steht im ausführlichen Hinweis
  await expect(pv.locator(`h3.privh:text-is("${TT_OBJ_HEAD}") + .ttoptbox`)).toHaveCount(1);
  await expect(pv).toContainText(OP_RESP);
  // die Vorschau gilt für diese Adresse (Worker): GitHub nur für die Checklisten-Seite, für die ganze Seite als Zusatz darunter
  // (Zwischenstand-PDF und QR-Code führen auf GitHub Pages)
  await expect(recipients(pv, "h3").filter({ hasText: "GitHub" })).toHaveText([CHECK_GITHUB]);
  await expect(page.locator("#pv-preview-note")).toHaveText("Rufen die Schüler:innen die Seite über GitHub Pages auf (feibeitsblatt.janrickmer.de, z. B. über den Link in der Zwischenstand-PDF oder den QR-Code des analogen Arbeitsblattes), " +
    "nennt der Hinweis GitHub bei den Empfängern für die ganze Seite statt nur für die Checklisten-Seite: „GitHub, Inc. (USA) liefert diese Seite aus (GitHub Pages) und verarbeitet dabei technisch die Internetadresse deines Geräts. " +
    "Für Übermittlungen in die USA stützt sich GitHub auf das EU-US Data Privacy Framework, ersatzweise auf Standardvertragsklauseln.“ " +
    "Bei Feibeitsblättern nur mit Weltkarten-Zuordnung, Fotos und Lückentexten entfallen der Satz zur Tippzeit-Messung in der Kurzfassung und alle Angaben dazu im ausführlichen Hinweis samt dem Abschnitt „" + TT_OBJ_HEAD + "“ – dort wird nichts gemessen. " +
    "Bei Feibeitsblättern ohne KI-Feedback (keine bestätigte Checkliste und kein Lückentext) entfallen die Angaben zum KI-Feedback. " +
    "Bei Feibeitsblättern für einen Escape-Room kommen Sätze zu den Daten aus dem Escape-Room hinzu (voller Name, Geburtsdatum und Bestätigungscode bleiben auf dem Gerät " +
    "der Schüler:innen – außer sie sichern ihren Zwischenstand online (dann liegen sie verschlüsselt mit darin) oder schicken nach einer technisch gescheiterten Abgabe ihre Abschluss-PDF per E-Mail; ihre Ergebnisse gehen verschlüsselt an Sie). " +
    PV_VIDEO_NOTE + " " +
    "Bei Partner- oder Gruppenarbeit arbeiten die Schüler:innen live an mehreren Geräten: Dann kommen Sätze zum gemeinsamen Stand hinzu, der laufend verschlüsselt auf dem Server liegt " +
    "(Schlüssel aus Zugangswort und Zahlencode, die der Server nie erhält; lesen und ändern kann ihn, wer beides und den Code des Feibeitsblattes kennt). " +
    "Bei Partner- oder Gruppenarbeit stehen auf dem Angaben-Bildschirm die Kurzfassung und dieser Hinweis außerdem in der „ihr“-Form („Auf dem Server werden eure Angaben …“, „Eure Rechte“) – ohne die Sätze zur Tippzeit-Messung, denn dort wird nicht gemessen.");
  // Vorschau mit der (noch ungespeicherten) Frist – derselbe Baustein wie bei den Schüler:innen
  await page.selectOption("#pv-days", String(DAYS));
  await expect(page.locator("#pv-days-effect")).toHaveText("Mit dieser Frist würde jetzt nichts gelöscht.");
  await expect(pv.locator(".privacy")).toContainText("Nach " + DAYS + " Tagen werden sie automatisch gelöscht.");
  await expect(pv).toContainText("wird " + DAYS + " Tage nach dem Eingang auf dem Server automatisch gelöscht (oder kurz danach)");
  await expect(pv).toContainText("Für Übermittlungen in die USA stützt sich Cloudflare auf das EU-US Data Privacy Framework, ersatzweise auf Standardvertragsklauseln.");
  await expect(pv).toContainText(OP_COMPLAIN);
  const link = pv.locator(`a[href="${OP_AUTH_URL}"]`);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link.locator(".sr-only")).toHaveText(" (öffnet in neuem Tab)");
  await shots(page, "lehrkraft-datenschutz", [375, 1280], PRIVAT_SHOTS);
  // eine ältere, noch gecachte Seite schickte Schulangaben mit: der Server speichert trotzdem nur die Frist
  await page.route("**/api/teacher/privacy", async (r) => {
    if (r.request().method() !== "PUT") return r.continue();
    const body = JSON.parse(r.request().postData());
    expect(Object.keys(body).sort()).toEqual(["confirmDelete", "retentionDays"]);   // die Seite schickt nur die Frist
    return r.continue({ postData: JSON.stringify({ ...body, school: { name: "Musterschule am See" } }) });
  });
  await page.click("#pv-save");
  await expect(page.locator("#pv-status")).toHaveText("Gespeichert. Die Schüler:innen sehen die Löschfrist beim nächsten Öffnen eines Feibeitsblattes.");
  await expect(page.locator("#pv-status")).toHaveClass(/\bok\b/);
  await page.unroute("**/api/teacher/privacy");
  const stored = JSON.parse((await d1Query("SELECT value FROM settings WHERE key='privacy'"))[0].value);
  expect(Object.keys(stored).sort()).toEqual(["retentionDays", "updatedAt", "v"]);   // jetzt von der Lehrkraft festgelegt (kein auto), keine Schule
  expect(stored).toMatchObject({ v: 1, retentionDays: DAYS });
  await page.click("#pv-back");   // gespeichert → ohne Nachfrage zurück
  await expect(page.locator("#tv-overview")).toBeVisible();
  await expect(page.locator("#t-privwarn")).toBeHidden();
  await expect(page.locator("#t-privinfo")).toHaveText(OP_INFO + "Abgaben und Erstversuche werden " + DAYS + " Tage nach dem Eingang automatisch gelöscht.");
  // früher gespeicherte Angaben einer Schule (ältere Version): das Aufräumen beim Laden der Übersicht entfernt sie, die Frist bleibt
  await d1Query(`UPDATE settings SET value=json_set(value,'$.school',json('{"name":"Musterschule am See","dpo":"ds@example.org"}')) WHERE key='privacy'`);
  expect(JSON.parse((await d1Query("SELECT value FROM settings WHERE key='privacy'"))[0].value).school.name).toBe("Musterschule am See");
  await page.locator("#t-sheets-body tr", { hasText: S.shown }).click();
  await page.click("#t-refresh");   // lädt die Übersicht neu (GET /api/teacher/sheets räumt vorher auf)
  await expect(page.locator("#t-refresh")).toHaveText("Aktualisieren");
  await expect.poll(async () => JSON.parse((await d1Query("SELECT value FROM settings WHERE key='privacy'"))[0].value)).toEqual(stored);
  // ungespeicherte Änderung der Frist → Nachfrage beim Zurückgehen
  await page.click("#t-privacy");
  await expect(page.locator("#pv-days")).toHaveValue(String(DAYS));
  await expect(page.locator("#pv-status")).toHaveText("");
  await page.selectOption("#pv-days", "60");
  await expect(page.locator("#pv-days-effect")).toHaveText("Mit dieser Frist würde jetzt nichts gelöscht.");
  await page.click("#pv-back");
  expect(await confirmDialog(page, "Ohne Speichern zurück?")).toBe("Die geänderte Löschfrist geht verloren.");
  await expect(page.locator("#tv-overview")).toBeVisible();
  expect(JSON.parse((await d1Query("SELECT value FROM settings WHERE key='privacy'"))[0].value).retentionDays).toBe(DAYS);
  // der Link im Kasten öffnet „Impressum & Datenschutz“ in einem neuen Tab – mit der gespeicherten Frist
  await page.click("#t-privacy");
  const [ip] = await Promise.all([page.context().waitForEvent("page"), page.click("#pv-operator-hint a")]);
  await checkLegal(ip, { days: DAYS });
  await ip.close();
  await page.click("#pv-back");
  await closePage(t);
});

test("2 Schüler:in A: Code → Einzelarbeit → Angaben → Schreiben, Einfügen erlaubt, Feld wächst, LanguageTool, KI-Feedback, Überarbeiten, Abgabe", async ({ browser }) => {
  const s = await openPage(browser, { clipboard: true });
  const { page } = s;

  // Code klein, mit Bindestrich und Leerzeichen → wird normalisiert (Enter löst aus)
  await enterCode(page, " " + S.code.slice(0, 3).toLowerCase() + " - " + S.code.slice(3).toLowerCase() + " ");
  await chooseSingle(page);
  const [lookup] = await s.calls((r) => r.path.startsWith("/api/sheet/"));
  expect(lookup.status).toBe(200);
  await expect(page.locator("#p-sheet")).toContainText(TITLE);
  await expect(page.locator("#p-sheet small")).toHaveText("Code " + S.shown + " · 3 Aufgaben");
  // Datenschutzhinweis zum Zeitpunkt der Erhebung: Betreiber und die in Test 1b gespeicherte Frist, alles nur per textContent
  await expect(page.locator("#p-privacy-short")).toContainText(OP_SHORT + " Auf dem Server werden deine Angaben und Antworten nur verschlüsselt gespeichert – lesen kann sie dort nur deine Lehrkraft. Nach " + DAYS + " Tagen werden sie automatisch gelöscht.");
  await expectTtShort(page.locator("#p-privacy-short"));
  await expect(page.locator("#p-klasse-hint")).toHaveText(KLASSE_HINT);
  const pfull = page.locator("#p-privfull");
  await pfull.locator("summary").click();
  await expect(pfull).toContainText(OP_RESP);
  await expect(pfull.locator('h2.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText(privBases(true, DELIVER_WORKER));
  await expect(pfull).toContainText("Cloudflare, Inc. (San Francisco, USA) betreibt den Server und die Datenbank dieser Seite; die Datenbank liegt in der EU.");
  await expect(pfull).toContainText("LanguageTool (Learneo, Inc., USA)");
  await expect(pfull).toContainText(OP_COMPLAIN);
  await expect(pfull).toContainText("wird " + DAYS + " Tage nach dem Eingang auf dem Server automatisch gelöscht (oder kurz danach)");
  const auth = pfull.locator(`a[href="${OP_AUTH_URL}"]`);
  await expect(auth).toHaveAttribute("target", "_blank");
  expect(await auth.getAttribute("rel")).toBe("noopener noreferrer");
  await expect(pfull.locator('a[href^="mailto:"]')).toHaveText([OP.email, OP.email]);   // Verantwortlicher und Kontakt für die Rechte
  await pfull.locator("summary").click();   // wieder zu
  await expectOnlyTtShort(page, "Angaben (Einzelarbeit)");
  await expect(page.locator("#p-privacy-yt")).toHaveCount(0);   // Blatt ohne Videos: kein Wort zu YouTube (Google)
  await expect(page.locator("#p-privacy")).not.toContainText(/YouTube|Google/);

  // Angaben: Prüfungen der Reihe nach
  const err = page.locator("#p-err");
  const tryPerson = async (sel, value, msg) => {
    if (sel) await page.fill(sel, value);
    await page.click("#p-btn");
    await expect(err).toHaveText(msg);
    await expect(page.locator("#screen-person")).toHaveClass(/active/);
  };
  await tryPerson(null, "", "Bitte gib die ersten drei Buchstaben deines Vornamens ein.");
  await expect(page.locator("#p-vorname")).toHaveClass(/invalid/);
  await tryPerson("#p-vorname", "M4x", "Beim Vornamen sind nur Buchstaben erlaubt.");
  await tryPerson("#p-vorname", "M", "Bitte gib die ersten drei Buchstaben deines Vornamens ein (bei kürzerem Vornamen den ganzen Vornamen).");
  await tryPerson("#p-vorname", A.input.vorname, "Bitte gib die ersten zwei Buchstaben deines Nachnamens ein.");
  await tryPerson("#p-nachname", "M1", "Beim Nachnamen sind nur Buchstaben erlaubt.");
  await tryPerson("#p-nachname", A.input.nachname, "Bitte gib deinen Geburtstag ein (Tag und Monat).");
  await expect(page.locator("#p-gtag")).toHaveClass(/invalid/);
  await expect(page.locator("#p-gtag")).toBeFocused();
  await tryPerson("#p-gtag", "0", "Bitte gib beim Tag eine Zahl von 1 bis 31 ein.");
  await tryPerson("#p-gtag", "32", "Bitte gib beim Tag eine Zahl von 1 bis 31 ein.");
  await tryPerson("#p-gtag", "30", "Bitte gib den Monat deines Geburtstags ein.");
  await expect(page.locator("#p-gmonat")).toBeFocused();
  await tryPerson("#p-gmonat", "13", "Bitte gib beim Monat eine Zahl von 1 bis 12 ein (z. B. 5 für Mai).");
  await tryPerson("#p-gmonat", "2", "Den 30. Februar gibt es nicht. Bitte prüfe deinen Geburtstag.");
  await expect(page.locator("#p-gtag")).toBeFocused();
  await tryPerson("#p-gtag", "29", "Bitte gib deine Klasse ein (z. B. 8b).");   // 29. Februar gibt es
  await expect(page.locator("#p-gtag")).not.toHaveClass(/invalid/);
  await page.fill("#p-gtag", "٣١"); await tryPerson("#p-gmonat", "٤", "Den 31. April gibt es nicht. Bitte prüfe deinen Geburtstag.");   // Ziffern anderer Schriften zählen wie 0–9
  await page.fill("#p-gtag", "04"); await page.fill("#p-gmonat", "5");          // führende Null ist erlaubt
  // Autofill-Werte für den Geburtstag (WCAG 2.2, 1.3.5); die übrigen Angaben ohne Autofill
  expect(await page.$eval("#p-gtag", (e) => [e.inputMode, e.maxLength, e.autocomplete, e.labels[0].textContent])).toEqual(["numeric", 2, "bday-day", "Tag"]);
  expect(await page.$eval("#p-gmonat", (e) => [e.inputMode, e.maxLength, e.autocomplete, e.labels[0].textContent, e.closest("fieldset").querySelector("legend").textContent])).toEqual(["numeric", 2, "bday-month", "Monat", "Geburtstag (Tag und Monat)"]);
  for (const id of ["#p-vorname", "#p-nachname", "#p-klasse"]) expect(await page.$eval(id, (e) => e.autocomplete)).toBe("off");
  await tryPerson("#p-klasse", "8b!", "Bitte gib deine Klasse nur mit Buchstaben und Ziffern ein (z. B. 8b).");
  await page.fill("#p-klasse", A.input.klasse);
  await page.click("#p-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);

  // Schreibbereich
  await expect(page.locator("#who-name")).toHaveText("Max · Mu · 04.05. · Klasse 8b");
  await expect(page.locator("#ed-title")).toHaveText(TITLE);
  await expect(page.locator("#sheet-title")).toHaveText(TITLE);
  await expect(page.locator("#tasks .task-label")).toHaveText(["Aufgabe 1", "Aufgabe 2", "Aufgabe 3"]);
  expect(await page.locator("#q-2").textContent()).toBe(TASKS[1].text);
  expect(await page.$eval("#q-2", (e) => getComputedStyle(e).whiteSpace)).toBe("pre-wrap");
  const css = await page.$eval("#a-1", (e) => { const c = getComputedStyle(e); return { fs: c.fontSize, ov: c.overflowY, rs: c.resize, ac: e.getAttribute("autocomplete") }; });
  expect(css).toEqual({ fs: "18.5px", ov: "hidden", rs: "none", ac: "off" });
  const lh = await lineHeightOf(page, "#a-1");
  expect(Math.abs(lh - 1.78 * 18.5)).toBeLessThan(0.1);

  // Material der Lehrkraft unter der Aufgabenstellung: Formatierung erhalten, Links öffnen in neuem Tab (ohne Opener)
  const mat1 = page.locator("#t-1 .task-material");
  await expect(mat1.locator(".sublabel")).toHaveText("Material");
  await expect(mat1.locator(".material p")).toHaveCount(2);
  await expect(mat1.locator(".material p").nth(0)).toHaveText("Lies zuerst den Textauszug und dann diese Seite:");
  await expect(mat1.locator("b")).toHaveText("Textauszug"); await expect(mat1.locator("i")).toHaveText("diese Seite"); await expect(mat1.locator("u")).toHaveText("Hinweis:");
  const matLink = mat1.locator("a");
  expect(await matLink.evaluate((e) => e.firstChild.textContent)).toBe("Quelle 2");
  await expect(matLink.locator(".sr-only")).toHaveText("(öffnet in neuem Tab)");
  await expect(matLink).toHaveAttribute("href", LINK_URL2);
  await expect(matLink).toHaveAttribute("target", "_blank");
  expect(await matLink.getAttribute("rel")).toMatch(/noopener/);
  const [popup] = await Promise.all([page.context().waitForEvent("page"), matLink.click()]);
  await popup.waitForLoadState();
  expect(popup.url()).toBe(LINK_URL2);
  expect(await popup.evaluate(() => window.opener)).toBeNull();
  await popup.close();
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);   // das Blatt bleibt offen
  await expect(page.locator("#t-2 .task-material a")).toHaveAttribute("href", "https://example.org/x");
  await expect(page.locator("#t-2 .task-material")).toContainText("Siehe Kapitel 3 und böse sowie gut");
  await expect(page.locator("#t-3 .task-material")).toHaveCount(0);
  expect(JSON.parse(lookup.body).sheet.tasks.map((x) => x.material)).toEqual(S.material);
  expect(lookup.body).not.toContain("<b>");

  // PDF-Datei der Lehrkraft unter Aufgabe 2: Klick lädt sie in zwei Teilen und öffnet sie in einem neuen Tab (Wunsch der Lehrkraft vom 25.11.2026)
  await expect(page.locator("#t-1 .task-files, #t-3 .task-files")).toHaveCount(0);
  const fileBtn = page.locator("#t-2 .task-files .filebtn");
  await expect(fileBtn).toHaveCount(1);
  await expect(page.locator("#t-2 .task-files .sublabel")).toHaveText("Material als PDF-Datei");
  await expect(fileBtn).toHaveAttribute("aria-label", `${PDF_NAME} (PDF, 600 KB) in neuem Tab öffnen – Datei zu Aufgabe 2`);
  await expect(fileBtn.locator(".filebtn-name")).toHaveText(PDF_NAME);
  expect(await s.calls((r) => r.path.includes("/files/"))).toEqual([]);   // vor dem Klick wird nichts geladen
  // erster Klick scheitert (simulierter Serverfehler) → „erneut versuchen“, auch für Screenreader; der zweite Klick lädt
  await page.route("**/api/sheet/*/files/**", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Testfehler", code: "server_error" }) }));
  const [pop0] = await Promise.all([page.waitForEvent("popup"), fileBtn.click()]);
  await expect(fileBtn).toHaveClass(/failed/);
  await expect(fileBtn.locator(".filebtn-meta")).toHaveText("konnte nicht geladen werden – erneut versuchen");
  await expect(fileBtn).toHaveAttribute("aria-label", `${PDF_NAME} konnte nicht geladen werden, erneut versuchen – Datei zu Aufgabe 2`);
  await expect.poll(() => pop0.isClosed()).toBe(true);   // der neue Tab schließt sich wieder
  await page.unroute("**/api/sheet/*/files/**");
  const [pop] = await Promise.all([page.waitForEvent("popup"), fileBtn.click()]);
  await expect(fileBtn).not.toHaveClass(/loading|failed/);
  // der neue Tab zeigt die Datei (blob:-Adresse dieser Seite, keine weitere Anfrage, kein Download); das Feibeitsblatt bleibt offen und bearbeitbar
  await expect.poll(() => pop.url()).toMatch(new RegExp("^blob:" + new URL(page.url()).origin.replace(/[.]/g, "\\.") + "/"));
  expect(await pop.evaluate(() => document.contentType).catch(() => "application/pdf")).toBe("application/pdf");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#a-2")).toBeEditable();
  await pop.close();
  await expect(fileBtn.locator(".filebtn-meta")).toHaveText("PDF, 600 KB · in neuem Tab öffnen");
  await expect(fileBtn).toHaveAttribute("aria-label", `${PDF_NAME} (PDF, 600 KB) in neuem Tab öffnen – Datei zu Aufgabe 2`);
  const fGets = await s.calls((r) => r.path.includes("/files/"));
  expect(fGets.map((r) => [r.method, r.status, r.path.endsWith("/files/" + S.pdf.id), r.query])).toEqual([["GET", 500, true, ""], ["GET", 200, true, ""], ["GET", 200, true, "?part=1"]]);
  expect(JSON.parse(lookup.body).sheet.tasks.map((x) => x.files)).toEqual([[], [S.pdf], []]);
  // daneben das Download-Symbol (Wunsch der Lehrkraft vom 25.11.2026): speichert die Datei byte-genau, ohne neuen Tab, ohne das
  // Feibeitsblatt zu verlassen und ohne weitere Anfrage (schon geladen)
  const dlBtn = page.locator("#t-2 .task-files .fileitem .filedl");
  await expect(dlBtn).toHaveCount(1);
  await expect(dlBtn).toHaveAttribute("aria-label", `${PDF_NAME} herunterladen – Datei zu Aufgabe 2`);
  const pagesBefore = page.context().pages().length, urlBefore = page.url();
  const [fdl] = await Promise.all([page.waitForEvent("download"), dlBtn.click()]);
  expect(fdl.suggestedFilename()).toBe(PDF_NAME);
  expect(Buffer.compare(await readFile(await fdl.path()), PDF_BUF)).toBe(0);
  await expect(dlBtn).not.toHaveClass(/loading|failed/);
  expect(page.context().pages().length).toBe(pagesBefore);
  expect(page.url()).toBe(urlBefore);
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#a-2")).toBeEditable();
  expect((await s.calls((r) => r.path.includes("/files/"))).length).toBe(3);

  // Bilder der Lehrkraft: Miniatur rechts neben Aufgabe 1 und Antwortfeld, das zweite größer zwischen Aufgabenstellung und Antwortfeld
  const t1 = page.locator("#t-1");
  await expect(t1).toHaveClass(/has-thumbs/);
  await expect(t1.locator(".task-thumbs .thumbbtn")).toHaveCount(1);
  await expect(t1.locator(".task-body .task-figs .figbtn")).toHaveCount(1);
  const thumbImg = t1.locator(".task-thumbs .thumbbtn img"), figImg = t1.locator(".task-figs .figbtn img");
  await expect(thumbImg).toHaveAttribute("src", /^data:image\/(png|jpeg);base64,/, { timeout: 15_000 });
  await expect(figImg).toHaveAttribute("src", /^data:image\/jpeg;base64,/, { timeout: 15_000 });
  await expect(thumbImg).toHaveAttribute("alt", "Skizze: Zelle mit Zellkern");            // Bildbeschreibung der Lehrkraft
  await expect(figImg).toHaveAttribute("alt", "Bild 2 zu Aufgabe 1");                      // ohne Beschreibung: Standardtext
  await expect(t1.locator(".task-thumbs .thumbbtn")).toHaveAttribute("aria-label", "Skizze: Zelle mit Zellkern – vergrößern");
  await expect(t1.locator(".task-thumbs .thumbbtn")).toBeEnabled();
  await expect(t1.locator(".task-thumbs .thumbbtn .spinner")).toHaveCount(0);
  expect(await thumbImg.evaluate((e) => [e.naturalWidth, e.naturalHeight, Math.round(e.getBoundingClientRect().width)])).toEqual([1600, 800, 110]);
  const [qBox, figBox, aBox1, thBox, aBox2] = await Promise.all(["#q-1", "#t-1 .task-figs .figbtn img", "#a-1", "#t-1 .task-thumbs", "#a-2"].map((sel) => page.locator(sel).boundingBox()));
  expect(figBox.height).toBeLessThanOrEqual(300);                        // 300 × 450 → auf 300 px Höhe skaliert …
  expect(Math.round(figBox.width)).toBeGreaterThanOrEqual(199); expect(Math.round(figBox.width)).toBeLessThanOrEqual(201);   // … also 200 px breit
  expect(thBox.x).toBeGreaterThan(aBox1.x + aBox1.width - 1);           // Miniatur rechts neben dem Antwortfeld …
  expect(thBox.y).toBeLessThan(qBox.y + qBox.height);                    // … auf Höhe der Aufgabenstellung
  expect(aBox2.width - aBox1.width).toBeGreaterThan(100);                // Aufgabe 2 ohne Bilder nutzt die volle Breite
  expect(figBox.y).toBeGreaterThanOrEqual(qBox.y + qBox.height - 1);     // Reihenfolge: Aufgabenstellung → Bild → Antwortfeld
  expect(aBox1.y).toBeGreaterThanOrEqual(figBox.y + figBox.height - 1);
  await expect(page.locator("#t-2 .thumbbtn, #t-2 .figbtn, #t-3 .thumbbtn, #t-3 .figbtn")).toHaveCount(0);
  // Frage und Antwortteil bleiben direkt untereinander (die Miniaturspalte erzeugt keinen Leerraum im Raster)
  const [qArea, bodyArea] = await Promise.all(["#t-1 .task-q", "#t-1 .task-body"].map((sel) => page.locator(sel).boundingBox()));
  expect(bodyArea.y - (qArea.y + qArea.height)).toBeLessThan(10);
  // schmaler Bildschirm: Miniaturen als Reihe zwischen Aufgabenstellung und Antwortfeld, Antwortfeld in voller Breite
  await page.setViewportSize({ width: 400, height: 800 });
  const [mq, mth, ma1, ma2] = await Promise.all(["#q-1", "#t-1 .task-thumbs", "#a-1", "#a-2"].map((sel) => page.locator(sel).boundingBox()));
  expect(mth.y).toBeGreaterThanOrEqual(mq.y + mq.height - 1);
  expect(ma1.y).toBeGreaterThanOrEqual(mth.y + mth.height - 1);
  expect(Math.abs(ma1.width - ma2.width)).toBeLessThan(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  // Klick auf die Miniatur vergrößert (mit Bildunterschrift); Esc schließt und gibt den Fokus zurück; Klick ins große Bild schließt ebenfalls
  await t1.locator(".task-thumbs .thumbbtn").click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await expect(page.locator("#lb-img")).toHaveAttribute("src", /^data:image\//);
  await expect(page.locator("#lb-img")).toHaveAttribute("alt", "Skizze: Zelle mit Zellkern");
  await expect(page.locator("#lb-cap")).toHaveText("Skizze: Zelle mit Zellkern");
  await expect(page.locator("#lb-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#lightbox")).toBeHidden();
  await expect(t1.locator(".task-thumbs .thumbbtn")).toBeFocused();
  await t1.locator(".task-figs .figbtn").click();
  await expect(page.locator("#lightbox")).toBeVisible();
  await page.locator("#lb-img").click();
  await expect(page.locator("#lightbox")).toBeHidden();
  // Bilddaten kommen nur über den Bild-Endpunkt (Base64), nicht im Blatt-JSON
  expect(lookup.body.length).toBeLessThan(20_000);
  expect(JSON.parse(lookup.body).sheet.tasks[0].images.map((m) => m.id)).toEqual(S.imgs.map((m) => m.id));
  expect((await s.calls((r) => /\/api\/sheet\/[^/]+\/images\//.test(r.path))).map((r) => r.status)).toEqual([200, 200]);
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await expect(page.locator("#submit-hint")).toHaveText(SUBMIT_HINT_NO_FB);
  await expect(page.locator("#fin-text")).toHaveText(FIN_TEXT);
  await expect(page.locator("#fb-btn")).toHaveText("KI um ein Feedback bitten");
  await expect(page.locator("#fb-btn")).toBeEnabled();
  const aiProvider = JSON.parse(lookup.body).sheet.aiProvider;
  expect(aiProvider).toMatch(/^127\.0\.0\.1:\d+$/);
  const privacy = page.locator("#privacy");
  await expect(privacy).toContainText("ohne Namenskürzel, Geburtstag und Klasse");
  await expect(privacy).toContainText("„" + aiProvider + RECIPIENT_SUFFIX + "“");   // Empfänger mit Betreiber-Hinweis
  await expect(privacy).toContainText("wiederholt diese Seite die Anfrage automatisch (bis zu 5 Versuche");
  await expect(privacy).toContainText("speichert selbst nichts davon");
  // KI-Feedback = Abgleich mit der Checkliste; beide Wege (Button unten und an einer Aufgabe), bis zu fünf Prüfungen je Aufgabe, Hinweise
  await expect(privacy).toContainText("Das KI-Feedback ist freiwillig: Nur wenn du auf „KI um ein Feedback bitten“ oder bei einer Aufgabe auf „KI-Feedback nur zu dieser Aufgabe“ klickst, gehen deine Antworten an eine KI – sie vergleicht sie mit der Checkliste deiner Lehrkraft (beim Button einer Aufgabe nur deine Antwort zu dieser Aufgabe); vor dem ersten KI-Feedback zu einer Aufgabe fragt diese Seite nach. " +
    "Zu jeder Aufgabe geht das bis zu 5-mal (beim Lückentext 3-mal), und mit „Ausführlichere Hinweise erhalten“ geht die geprüfte Antwort noch einmal an die KI.");
  await expect(privacy).toContainText("Dabei werden nur deine Antworten – ");
  await expect(privacy).not.toContainText("finale KI-Rückmeldung");
  await expect(privacy).toContainText("LanguageTool");
  await expect(privacy).toContainText("(Cloudflare, Inc., USA; Datenbank in der EU)");
  await expect(privacy).toContainText("Erstversuch und Abgabe werden " + DAYS + " Tage nach dem Eingang automatisch gelöscht; deine Lehrkraft kann sie auch früher löschen.");
  await expect(privacy).not.toContainText("Die Lehrkraft löscht alles nach der Durchsicht.");
  // Tippzeiten: wie in der Kurzfassung auf dem Angaben-Bildschirm nur der eine Satz – Schalter, Wirkung und Geltungsbereich im ausführlichen Hinweis darunter
  await expectTtShort(privacy);
  await expect(privacy).toContainText("deine Lehrkraft kann sie auch früher löschen. " + TT_SHORT + " Dein Zwischenstand liegt bis zur Abgabe nur auf diesem Gerät");   // ohne Hervorhebung im Fließtext
  await expect(page.locator("#privfull-ed")).toContainText(TT_PURPOSE);
  await expect(page.locator("#privfull-ed")).toContainText(TT_STAY);
  expect(await privacy.evaluate((e) => getComputedStyle(e).color)).toBe("rgb(111, 103, 90)");
  // darunter alle Informationen (beim Weiterschreiben gibt es keinen Angaben-Bildschirm) – Überschriften unter h2 „Abschluss“ als h3
  await expect(page.locator("#privfull-ed details.privfull summary")).toHaveText("Alle Informationen zum Datenschutz");
  await expect(page.locator("#privfull-ed h3.privh")).toHaveText(PRIV_HEADS);
  await expect(page.locator("#privfull-ed")).toContainText(OP_RESP);
  // der ausführliche Hinweis ist beim Öffnen zu – der Schalter darin ist dann weder sichtbar noch per Tab oder Skript fokussierbar
  expect(await page.locator("#privfull-ed details.privfull").evaluate((d) => d.open)).toBe(false);
  expect(await page.locator("#privfull-ed-d-ttoff").evaluate((el) => { el.focus(); return document.activeElement === el; })).toBe(false);
  await expectOnlyTtShort(page, "Schreibbereich vor dem Tippen");
  // Blatt ohne Videos: kein Platzhalter, kein Satz zu YouTube (Google) – weder im Hinweis noch im ausführlichen Hinweis
  await expect(page.locator("#tasks .task-video, #tasks iframe")).toHaveCount(0);
  await expect(page.locator("#privacy")).not.toContainText(/YouTube|Google/);
  await expect(page.locator("#privacy-yt")).toBeHidden();
  await expect(page.locator("#privfull-ed")).not.toContainText(/YouTube|Google/);

  // Abstand zur nächsten Aufgabe: eine Leerzeile
  expect(Math.abs((await gapAfterTask(page, 1)) - lh)).toBeLessThan(1);

  // Tippen: drei Zeilen passen ins Feld, die vierte vergrößert es um genau eine Zeile und schiebt Aufgabe 2 und 3 nach unten
  await page.click("#a-1");
  await page.keyboard.type(A.lines1.join("\n"));
  const geo = () => page.evaluate(() => {
    const a = document.getElementById("a-1"), top = a.getBoundingClientRect().top;
    return { h: a.offsetHeight, sh: a.scrollHeight, ch: a.clientHeight,
      l2: document.getElementById("l-2").getBoundingClientRect().top - top, l3: document.getElementById("l-3").getBoundingClientRect().top - top };
  });
  const g3 = await geo();
  await page.keyboard.type("\n" + A.line4);
  const g4 = await geo();
  const grow = g4.h - g3.h;
  expect(grow).toBeGreaterThanOrEqual(lh - 1.5);
  expect(grow).toBeLessThanOrEqual(lh + 1.5);
  expect(Math.abs((g4.l2 - g3.l2) - grow)).toBeLessThan(1.01);
  expect(Math.abs((g4.l3 - g3.l3) - grow)).toBeLessThan(1.01);
  expect(g4.sh).toBeLessThanOrEqual(g4.ch + 1);   // kein innerer Scrollbereich
  expect(Math.abs((await gapAfterTask(page, 1)) - lh)).toBeLessThan(1);
  expect(await page.inputValue("#a-1")).toBe(A.first[0]);

  // Einfügen ist erlaubt (die Lehrkraft sieht eingefügten Text markiert – Test 7l): Strg+V mit gefüllter Zwischenablage fügt ein, ohne Meldung
  const CLIP = "Kopierter Text aus dem Internet, den ich nicht selbst geschrieben habe.";
  await page.evaluate((c) => navigator.clipboard.writeText(c), CLIP);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CLIP);
  await page.click("#a-2");
  await page.keyboard.type(A.a2start);
  await page.keyboard.press("Control+V");
  await expect(page.locator("#a-2")).toHaveValue(A.a2start + CLIP);
  await expect(page.locator("#pe-2")).toHaveText("");
  // synthetisches paste, drop und beforeinput insertFromPaste/-Drop: nichts abgebrochen, keine Meldung; ein Sprung ohne Eingabeart bleibt stehen
  const synth = await page.$eval("#a-2", (ta) => {
    const pe = document.getElementById("pe-2"), res = {};
    const fire = (name, ev) => { const notCancelled = ta.dispatchEvent(ev); res[name] = { cancelled: !notCancelled || ev.defaultPrevented, warned: pe.textContent !== "" }; };
    const dt = () => { const d = new DataTransfer(); d.setData("text/plain", "Fremder Text aus einer anderen Quelle"); return d; };
    fire("paste", new ClipboardEvent("paste", { clipboardData: dt(), bubbles: true, cancelable: true }));
    fire("drop", new DragEvent("drop", { dataTransfer: dt(), bubbles: true, cancelable: true }));
    fire("beforeinputPaste", new InputEvent("beforeinput", { inputType: "insertFromPaste", data: "x", bubbles: true, cancelable: true }));
    fire("beforeinputDrop", new InputEvent("beforeinput", { inputType: "insertFromDrop", data: "x", bubbles: true, cancelable: true }));
    const prev = ta.value, more = "Das wurde irgendwie hineinkopiert, ohne zu tippen.";
    ta.value = prev + more;
    ta.dispatchEvent(new InputEvent("input", { inputType: "", bubbles: true }));
    res.jump = { kept: ta.value === prev + more, warned: pe.textContent !== "" };
    return res;
  });
  for (const k of ["paste", "drop", "beforeinputPaste", "beforeinputDrop"]) expect(synth[k], k).toEqual({ cancelled: false, warned: false });
  expect(synth.jump).toEqual({ kept: true, warned: false });
  // echtes Ziehen von markiertem Text (Aufgabenstellung) ins Feld: wird abgelegt
  await page.evaluate(() => {
    window.__drag = [];
    for (const type of ["dragstart", "dragover", "drop"]) document.addEventListener(type, (e) => window.__drag.push(type + ":" + (e.target.id || e.target.nodeName)), true);
    const r = document.createRange(); r.selectNodeContents(document.getElementById("q-2")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  });
  const from = await page.locator("#q-2").boundingBox(), to = await page.locator("#a-2").boundingBox();
  await page.mouse.move(from.x + 30, from.y + 10); await page.mouse.down();
  await page.mouse.move(to.x + 200, to.y + 20, { steps: 12 }); await page.mouse.up();
  const drag = await page.evaluate(() => window.__drag);
  expect(drag.some((d) => d.startsWith("dragstart:")), JSON.stringify(drag)).toBe(true);
  expect(drag).toContain("drop:a-2");
  await expect(page.locator("#a-2")).toHaveValue(/in dem sich dein Gewissen gemeldet hat\./);
  await expect(page.locator("#pe-2")).toHaveText("");
  // für die folgenden Schritte wieder nur der eigene Anfang (alles markieren, löschen, neu tippen)
  await page.click("#a-2");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await expect(page.locator("#a-2")).toHaveValue("");
  await page.keyboard.type(A.a2start);
  expect(await page.inputValue("#a-2")).toBe(A.a2start);
  // selbst weitertippen geht
  await typeAt(page, "#a-2", A.a2rest);
  await typeAt(page, "#a-3", A.a3);
  for (let i = 0; i < 3; i++) expect(await page.inputValue("#a-" + (i + 1))).toBe(A.first[i]);

  // Rechtschreibung und Grammatik (LanguageTool-Attrappe): Button bei jedem Textfeld, aber erst nach der Selbstauskunft im Dialog
  // (ohne Geburtsjahr kennt die Seite das Alter nicht); „Trifft nicht zu“ prüft Test 3
  await expect(page.locator("#t-1 .ltbtn")).toHaveText("Rechtschreibung und Grammatik prüfen");
  await expect(page.locator(".ltbtn")).toHaveCount(3);
  await expect(page.locator(".lt-off")).toHaveCount(0);
  await page.click("#t-1 .ltbtn");
  await expect(page.locator("#dlg-ok")).toHaveText("Trifft auf mich zu – prüfen");
  await expect(page.locator("#dlg-cancel")).toHaveText("Trifft nicht zu");
  await expect(page.locator("#dlg-cancel")).toBeFocused();   // der sichere Knopf hat den Fokus
  expect(s.lt).toHaveLength(0);                               // vor der Bestätigung geht nichts raus
  await expectOnlyTtShort(page, "Dialog vor der Rechtschreibprüfung");
  expect(await confirmDialog(page, "Rechtschreibung und Grammatik prüfen")).toBe(LT_CONSENT);
  const out = page.locator("#t-1 .lt-out");
  await expect(out).toBeVisible();
  expect(s.lt).toHaveLength(1);
  expect(s.lt[0].method).toBe("POST");
  expect(s.lt[0].url).toBe("https://api.languagetool.org/v2/check");
  expect(s.lt[0].params).toMatchObject({ text: A.first[0], language: "de-DE", enabledRules: "GERMAN_WORD_REPEAT_RULE" });
  expect(s.lt[0].headers.authorization).toBeUndefined();
  expect(s.lt[0].headers.referer).toBeUndefined();
  expect(await out.locator(".lt-text").textContent()).toBe(A_LT);
  await expect(out.locator(".lt-text mark")).toHaveText(["Gewissen", "Gut und Böse"]);
  expect(await out.locator(".lt-text").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeLessThanOrEqual(15);
  const note = out.locator(".lt-note");
  await expect(note).toContainText("Dies ist die Antwort einer KI (LanguageTool). Sie kann selbst Fehler machen. Nutze sie, um Rechtschreibung und Grammatik deines eigenen Textes zu überarbeiten – übernimm nichts ungeprüft.");
  expect(await note.evaluate((e) => { const c = getComputedStyle(e); return [c.color, c.fontSize]; })).toEqual(["rgb(111, 103, 90)", "12px"]);
  const link = note.locator('a[href^="https://languagetool.org"]');
  await expect(link).toBeVisible();
  expect(await link.getAttribute("rel") || "").not.toContain("nofollow");
  expect(await page.inputValue("#a-1")).toBe(A.first[0]);   // das Feld selbst bleibt unverändert
  expect(Math.abs((await gapAfterTask(page, 1)) - lh)).toBeLessThan(1);
  // zweite Prüfung in derselben Sitzung: keine erneute Bestätigung (gleicher Text → aus dem Zwischenspeicher)
  await page.click("#t-1 .ltbtn");
  await expect(page.locator("#dlg")).not.toHaveClass(/open/);
  await expect(out).toBeVisible();
  expect(s.lt).toHaveLength(1);

  // KI-Feedback (eine Anfrage an die KI, alle Aufgaben mit bestätigter Checkliste, keine Personendaten) – Abgleich mit der Checkliste
  await expect(page.locator("#fbt-btn-1")).toHaveText(CK_BTN_FIRST);   // Buttons je Aufgabe (drei Aufgaben mit Checkliste)
  await expect(page.locator(".fbtbtn")).toHaveCount(3);
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await mockReset();
  let fbDlg = "";
  await requestFeedback(page, async () => { await expectOnlyTtShort(page, "Dialog vor dem KI-Feedback"); fbDlg = await page.locator("#dlg-text").textContent(); });
  expect(fbDlg).toContain(FB_VOLUNTARY);
  expect(fbDlg).toContain("„" + aiProvider + RECIPIENT_SUFFIX + "“");
  expect(fbDlg).toContain("Die KI vergleicht deine Antwort mit der Checkliste deiner Lehrkraft und zeigt dir, was schon passt (grün), was noch fehlt (orange) und wo noch etwas Falsches steht (rot). Zu jeder Aufgabe kannst du dir bis zu 5-mal ein KI-Feedback holen (beim Lückentext 3-mal) – nach jedem auch ausführlichere Hinweise.");
  const fbReq = await s.calls((r) => r.path === "/api/feedback");
  expect(fbReq).toHaveLength(1);
  expect(fbReq[0].status).toBe(200);
  const sent = JSON.parse(fbReq[0].reqBody);
  expect(sent).toEqual({ code: S.code, answers: A.first, recipients: ["custom:" + aiProvider], only: [1, 2, 3], v: 2, tries: [1, 1, 1], sv: 1 });   // recipients = Empfänger, über die informiert wurde
  const ms = await mockState();
  expect(ms.requests.map((r) => r.kind)).toEqual(["check"]);
  const prompt = JSON.stringify(ms.requests[0].messages);
  expect(prompt).toContain("innere Instanz");
  for (const p of [A.person.geburtsdatum, fmtBd(A.person.geburtsdatum), "8b", "Max"]) expect(prompt).not.toContain(p);
  // Format der Nachricht: erst Aufgaben, Material, Erwartungen und Checklisten der Lehrkraft (je Blatt gleich → Präfix-Caching), dann die Antworten
  const user = ms.requests[0].messages.find((m) => m.role === "user").content;
  expect(user.startsWith("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 1, 2, 3):\n\n### Aufgabe 1\nAufgabenstellung:\n<<<\n" + TASKS[0].text + "\n>>>\n")).toBe(true);
  for (const t of TASKS.slice(0, 2)) expect(user).toContain("Erwartungen der Lehrkraft (nur zur Beurteilung):\n<<<\n" + t.solution + "\n>>>");
  for (const pts of CK_MAIN) expect(user).toContain("Checkliste (Punkte 1 bis " + pts.length + "):\n<<<\n" + pts.map((x, k) => (k + 1) + ". " + x).join("\n") + "\n>>>");
  expect(user.lastIndexOf("Checkliste (Punkte")).toBeLessThan(user.indexOf("Antworten der Schülerin bzw. des Schülers:\n\n### Antwort zu Aufgabe 1\n<<<\n" + A.first[0] + "\n>>>"));
  expect(user.endsWith("\n\nGib für jede der 3 Aufgaben (Nummern: 1, 2, 3) als JSON zurück, welche Punkte erfüllt sind, welche fehlen und welche falsch sind.")).toBe(true);
  expect(ms.requests[0].messages[0].role).toBe("system");
  expect(ms.requests[0].messages[0].content).toContain('{"aufgaben":[{"nr":1,"erfuellt":[1,3],"fehlt":[2],"falsch":[4]}]}');
  expect(prompt).toContain(JSON.stringify("Material zur Aufgabe (von der Lehrkraft bereitgestellt):\n<<<\nLies zuerst den Textauszug und dann diese Seite:\nHinweis: Quelle 2 – Verlag\n>>>").slice(1, -1));   // prompt ist JSON-kodiert
  expect(prompt).not.toContain(LINK_URL);

  // je Aufgabe: Kopf mit der Zahl der Prüfungen, die Punkte grün (Häkchen) bzw. orange (Fragezeichen), ein Hinweis und „Ausführlichere Hinweise erhalten“
  expect(expectedCheck(CK_MAIN[0], A.first[0])).toEqual([false, true, false]);   // Plausibilität der Testdaten
  for (let n = 1; n <= 3; n++) {
    const f = await checkOf(page, n), oks = expectedCheck(CK_MAIN[n - 1], A.first[n - 1]);
    expect(f, "Aufgabe " + n).toEqual({ visible: true, head: "Checkliste deiner Lehrkraft – Prüfung 1 von 5", items: ckItems(CK_MAIN[n - 1], A.first[n - 1]), note: ckNoteOf(oks, 1), hint: null, hintBtn: true });
  }
  await expect(page.locator("#fb-1 li.ck-ok")).toHaveCSS("color", GREEN);
  await expect(page.locator("#fb-1 li.ck-miss").first()).toHaveCSS("color", CK_ORANGE);
  await expect(page.locator("#fb-1 li.ck-ok svg.ck-ico")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#fb-1 li.ck-miss svg.ck-ico circle.ck-dot").first()).toBeAttached();   // Fragezeichen
  await expect(page.locator("#ckb-1")).toHaveText("Ausführlichere Hinweise erhalten");
  await expect(page.locator("#ckb-1")).toHaveAccessibleName("Ausführlichere Hinweise erhalten – Aufgabe 1");
  // maschinenlesbare KI-Kennzeichnung (Art. 50 Abs. 2 KI-VO): Boxen mit einem Urteil der KI; die Antwort ebenso
  for (let n = 1; n <= 3; n++) expect(await aiMarks(page.locator("#fb-" + n))).toEqual(["true", "feedback", AI_SOURCE]);
  expect(JSON.parse(fbReq[0].body)).toMatchObject({ v: 2, aiGenerated: true, digitalSourceType: AI_SOURCE });
  // der Zwischenstand vermerkt es ebenfalls (cleanDraft liest das Feld nicht)
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("feibeitsblatt:draft:"))))).feedbackAi).toEqual({ aiGenerated: true, digitalSourceType: AI_SOURCE });
  // erneut prüfen geht (bis zu fünfmal je Aufgabe)
  await expect(page.locator("#fb-btn")).toBeEnabled();
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  for (let n = 1; n <= 3; n++) await expect(page.locator("#fbt-btn-" + n)).toHaveText(ckBtnText(1, 4));
  await expect(page.locator("#fbt-btn-1")).toHaveAccessibleName("Erneut prüfen lassen (noch 4-mal) – Aufgabe 1");
  await expect(page.locator("#revise-hint")).toBeVisible();
  await expect(page.locator("#revise-hint")).toHaveText(CK_REVISE);
  await expect(page.locator("#fin-text")).toHaveText(FIN_TEXT_AGAIN);
  await expect(page.locator("#submit-hint")).toHaveText(SUBMIT_HINT_FB);
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await expectOnlyTtShort(page, "Schreibbereich nach dem KI-Feedback");

  // Mit dem Feedback geht die erste Fassung verschlüsselt als „Erstversuch“ an die Lehrkraft (Kennung wie später die Abgabe)
  await expect.poll(async () => (await s.calls((r) => r.path === "/api/submit")).length, { timeout: 30_000 }).toBe(1);
  const firstPost = (await s.calls((r) => r.path === "/api/submit"))[0];
  expect(firstPost.status).toBe(200);
  const fp = JSON.parse(firstPost.reqBody);
  expect(Object.keys(fp).sort()).toEqual(["attempt", "code", "envelope", "stage"]);
  expect(fp.stage).toBe("first");
  expect(fp.attempt).toMatch(ATTEMPT);
  expect(Object.keys(fp.envelope).sort()).toEqual(["ct", "ek", "iv", "v"]);
  // kein Klartext neben dem Umschlag (der Umschlag selbst ist Base64 – Klartext oder ein „-“ wie in „--05-04“ kann darin nicht stehen)
  for (const p of ["Gewissn", "Schwester", "Max", A.person.geburtsdatum, "vorname"]) expect(firstPost.reqBody).not.toContain(p);

  // Überarbeiten → die Prüfung von Aufgabe 1 bezieht sich jetzt auf einen älteren Stand
  await typeAt(page, "#a-1", A.rev1);
  await typeAt(page, "#a-2", A.rev2);
  await expect(page.locator("#t-1 .lt-out")).toHaveClass(/stale/);
  await expect(page.locator("#t-1 .lt-stale")).toBeVisible();
  for (let i = 0; i < 3; i++) expect(await page.inputValue("#a-" + (i + 1))).toBe(A.final[i]);
  // erneut prüfen lassen (ohne Dialog): nur die geänderten Antworten gehen an die KI (Aufgabe 3 ist unverändert)
  await checkAgain(page);
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  const fbReq2 = (await s.calls((r) => r.path === "/api/feedback"))[1];
  expect(JSON.parse(fbReq2.reqBody)).toEqual({ code: S.code, answers: [A.final[0], A.final[1], ""], recipients: ["custom:" + aiProvider], only: [1, 2], v: 2, tries: [2, 2, 0], sv: 1 });
  expect(expectedCheck(CK_MAIN[0], A.final[0])).toEqual([false, true, true]);   // die Überarbeitung erfüllt einen Punkt mehr
  expect(await checkOf(page, 1)).toMatchObject({ head: "Checkliste deiner Lehrkraft – Prüfung 2 von 5", items: ckItems(CK_MAIN[0], A.final[0]), note: ckNoteOf([false, true, true], 2) });
  expect(await checkOf(page, 3)).toMatchObject({ head: "Checkliste deiner Lehrkraft – Prüfung 1 von 5" });
  await expect(page.locator("#fbt-btn-1")).toHaveText(ckBtnText(2, 3));
  await expect(page.locator("#fbt-btn-3")).toHaveText(ckBtnText(1, 4));
  // unverändert: der Button an Aufgabe 3 schickt nichts
  await page.click("#fbt-btn-3");
  await expect(page.locator("#fbt-st-3")).toHaveText("Du hast deine Antwort seit dem letzten KI-Feedback nicht verändert. Überarbeite sie zuerst – dann lohnt sich eine neue Prüfung.");
  expect((await s.calls((r) => r.path === "/api/feedback")).length).toBe(2);
  expect((await s.calls((r) => r.path === "/api/submit")).length).toBe(1);   // kein neuer Erstversuch (dieselben Aufgaben)
  // ausführlichere Hinweise zu Aufgabe 1 (einmal je Prüfung): die geprüfte Fassung und das Ergebnis gehen an die KI
  await page.click("#ckb-1");
  await expect(page.locator("#ckh-1 .ck-hint-text")).toHaveText(expectedHint([false, true, true]), { timeout: 60_000 });
  await expect(page.locator("#ckh-1 .ck-hint-head")).toHaveText("Ausführlichere Hinweise (von einer KI erzeugt)");
  await expect(page.locator("#ckh-1")).toBeFocused();
  await expect(page.locator("#ckb-1")).toHaveCount(0);
  expect(await aiMarks(page.locator("#ckh-1"))).toEqual(["true", "feedback-hint", AI_SOURCE]);
  const hintReq = (await s.calls((r) => r.path === "/api/feedback"))[2];
  expect(JSON.parse(hintReq.reqBody)).toEqual({ code: S.code, answers: [A.final[0], "", ""], recipients: ["custom:" + aiProvider], only: [1], v: 2, mode: "hint", hint: { ok: [false, true, true] }, tries: [2, 0, 0], sv: 1 });
  expect((await mockState()).requests.map((r) => r.kind)).toEqual(["check", "check", "hint"]);
  await expectOnlyTtShort(page, "Schreibbereich nach den Hinweisen");

  // Zwischenstand als PDF-Datei: eine Seite mit orangem Hinweiskasten und Link (URI-Aktion), Daten als eingebettete Datei
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ed-pdf")]);
  expect(dl.suggestedFilename()).toMatch(new RegExp("^Feibeitsblatt-Zwischenstand-" + S.shown + "-\\d{4}-\\d\\d-\\d\\d_\\d\\d-\\d\\d\\.pdf$"));
  const pdfPath = await dl.path();
  const pdf = await readFile(pdfPath);
  const pdfText = pdf.toString("latin1");
  expect(pdfText.startsWith("%PDF-1.7")).toBe(true);
  expect(pdfText).toMatch(/\/Type \/Pages \/Kids \[3 0 R 11 0 R[\d R]*\] \/Count \d+ >>/);   // Seite 1 wie bisher, ab Seite 2 die Antworten
  expect(pdfShownText(pdf)).toContain("Deine Antworten (Stand beim Sichern)");
  pdfStructure(pdf, 10);
  expect(pdfText).toContain("/Subtype /Link /Rect [");
  expect(pdfText).toContain("/A << /S /URI /URI (https://feibeitsblatt.janrickmer.de/) >>");   // Link klickbar (öffnet im Browser)
  expect(pdfText).toContain("1 0.93 0.82 rg 0.86 0.45 0 RG 1.5 w");                            // orangener Hinweiskasten
  expect(pdfText).toContain("(Zwischenstand f\\374r ein Feibeitsblatt) Tj");                  // sichtbarer Titel (WinAnsi: ü = \374)
  expect(pdfText).toContain("(So arbeitest du weiter:) Tj");
  expect(pdfText).toContain("(https://feibeitsblatt.janrickmer.de/) Tj");
  const i0 = pdf.indexOf("/FbDraft 1"), d0 = pdf.indexOf("stream\n", i0) + 7, d1 = pdf.indexOf("\nendstream", d0);
  expect(i0).toBeGreaterThan(0);
  const draft = JSON.parse(pdf.subarray(d0, d1).toString("utf8"));
  expect(draft).toMatchObject({ v: 1, kind: "feibeitsblatt-draft", code: S.code, sheetTitle: TITLE, person: A.person, answers: A.final, first: A.first, attempt: fp.attempt, firstSent: true });
  expectDraftTyping(draft, A.final, A.first);   // Tippzeiten im selben Datensatz (unverschlüsselt in der PDF – zeigen nur das Tempo)
  // je Aufgabe der Datensatz der Prüfungen (v2): Punkte, je Prüfung das Ergebnis, Hinweise
  expect(draft.feedback.map((f) => [f.v, f.kind, f.points, f.checks.map((c) => c.ok)])).toEqual([
    [2, "list", CK_MAIN[0], [[false, true, false], [false, true, true]]], [2, "list", CK_MAIN[1], [expectedCheck(CK_MAIN[1], A.first[1]), expectedCheck(CK_MAIN[1], A.final[1])]],
    [2, "list", CK_MAIN[2], [expectedCheck(CK_MAIN[2], A.first[2])]]]);
  expect(draft.feedback[0].checks[1].hint.text).toBe(expectedHint([false, true, true]));
  expect(pdfShownText(pdf)).toContain("KI-Prüfungen zu dieser Aufgabe: 2 von 5 – es bleiben noch 3.");
  await expect(page.locator("#save-state")).toHaveText(/^Zwischenstand online und als PDF-Datei gesichert – dein Zwischenstand-Code: [A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);   // online gesichert: siehe 3h
  expect(draft.saveCode).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  // … auf einem „frischen“ Gerät (neuer Kontext ohne Browserdaten) hochgeladen: erst eine fremde PDF → Meldung, dann die echte →
  // Antworten, Feedback und Kennung sind zurück, kein neuer Erstversuch, Abgabe möglich
  const fresh = await openPage(browser);
  await fresh.page.setInputFiles("#start-pdf-file", { name: "irgendwas.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n") });
  await expect(fresh.page.locator("#start-err")).toHaveText(/^In dieser Datei steckt kein Feibeitsblatt-Zwischenstand\./);
  await expect(fresh.page.locator("#screen-start")).toHaveClass(/active/);
  await fresh.page.setInputFiles("#start-pdf-file", pdfPath);
  await expect(fresh.page.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(fresh.page.locator("#who-name")).toHaveText("Max · Mu · 04.05. · Klasse 8b");
  for (let i = 0; i < 3; i++) expect(await fresh.page.inputValue("#a-" + (i + 1))).toBe(A.final[i]);
  await expect(fresh.page.locator("#save-state")).toHaveText("Zwischenstand aus der PDF-Datei übernommen");
  expect(await checkOf(fresh.page, 1)).toMatchObject({ head: "Checkliste deiner Lehrkraft – Prüfung 2 von 5", items: ckItems(CK_MAIN[0], A.final[0]), hint: expectedHint([false, true, true]) });
  await expect(fresh.page.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  await expect(fresh.page.locator("#fbt-btn-1")).toHaveText(ckBtnText(2, 3));   // die Zahl der Prüfungen kommt mit
  await expect(fresh.page.locator("#submit-btn")).toBeEnabled();
  expect(await fresh.calls((r) => r.path === "/api/submit")).toEqual([]);
  expect(await fresh.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("feibeitsblatt:draft:")).length)).toBe(1);
  const freshDraft = JSON.parse(await fresh.page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("feibeitsblatt:draft:")))));
  expect(freshDraft).toMatchObject({ attempt: fp.attempt, firstSent: true });
  expectDraftTyping(freshDraft, A.final, A.first);   // aus der PDF übernommen (cleanDraft prüft sie gegen die Texte)
  if (TT_KEEP) expect(freshDraft.typing).toEqual(draft.typing);
  await closePage(fresh);

  // Abgabe: nur {code, envelope, stage, attempt}, alles verschlüsselt; Entwurf auf dem Gerät gelöscht. Danach holt die Seite die Lösungen
  // der Lehrkraft (Checkliste, Musterlösungen, Sachlage, Fachbegriffe) – hier hält der Test sie zuerst an: „Deine Lösungen werden vorbereitet …“
  let releaseSol;
  const solGate = new Promise((r) => { releaseSol = r; });
  await page.route("**/api/solution", async (route) => { await solGate; return route.continue(); });
  await expect(page.locator("#submit-hint")).toHaveText(SUBMIT_HINT_FB);
  await page.click("#submit-btn");
  await expect(page.locator("#dlg.open")).toBeVisible();
  await expectOnlyTtShort(page, "Abgabe-Dialog");
  const submitText = await confirmDialog(page, "Jetzt abgeben?", true, { check: "none" });
  expect(submitText).toBe(SUBMIT_DLG_FB);   // keine finale KI-Rückmeldung mehr – nach der Abgabe geht nichts an die KI
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-time")).toHaveText(/^Abgegeben am [A-Za-z]+, \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr\.$/);
  await expect(page.locator("#done-wait")).toBeVisible();
  await expect(page.locator("#done-wait .spinner")).toBeVisible();
  await expect(page.locator("#done-wait-text")).toHaveText(DONE_PREP);
  await expect(page.locator("#done-wait-text")).toHaveAttribute("role", "status");
  await expect(page.locator("#done-pdf")).not.toHaveAttribute("aria-disabled", "true");   // keine Sperre: der Download wartet höchstens kurz auf die Lösungen
  await expect(page.locator("#done-pdf")).toHaveAttribute("aria-describedby", "done-pdf-note");
  await expect(page.locator("#done-fb, #done-wait-count, #done-fb-retry")).toHaveCount(0);
  // Bestätigung: großer grüner Haken; Download-Button (mit Symbol, deutlich als Knopf) ganz oben, darunter ein kleiner, blasser Hinweis
  await expect(page.locator("#done-h")).toHaveText("Abgabe erfolgreich");
  await expect(page.locator("#screen-done .done-check")).toBeVisible();
  expect(await page.locator("#screen-done .done-check circle").evaluate((e) => getComputedStyle(e).fill)).toBe(GREEN);
  expect((await page.locator("#screen-done .done-check").boundingBox()).width).toBeGreaterThanOrEqual(96);
  await expect(page.locator("#done-pdf")).toHaveText("Lade dir deine Lösungen herunter und speichere sie in deinen Unterlagen zu unserem Unterricht");
  await expect(page.locator("#done-pdf")).toHaveClass(/\bdl\b/);
  await expect(page.locator("#done-pdf svg.dl-ico")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator("#done-pdf-note")).toHaveText("Es ist möglich, dass du mit diesen Aufgaben für die Klausur / Klassenarbeit relevante Inhalte erlernt hast.");
  expect(await page.$eval("#done-pdf", (e) => [e.nextElementSibling.id, e.nextElementSibling.nextElementSibling.id])).toEqual(["done-wait", "done-pdf-note"]);   // Warten und Hinweis direkt unter dem Button
  // Löschdatum laut Frist beim Server (Antwort von /api/submit), zwischen Zeitpunkt und Download-Button
  const subRes = JSON.parse((await s.calls((r) => r.path === "/api/submit"))[1].body);
  expect(subRes.retentionDays).toBe(DAYS);
  await expect(page.locator("#done-del")).toHaveText("Bei deiner Lehrkraft wird deine Abgabe nach " + DAYS + " Tagen automatisch gelöscht (am " + deDate(subRes.receivedAt + DAYS * 864e5) + " oder kurz danach). Wenn du deine Lösungen behalten möchtest, lade sie dir herunter.");
  expect(await page.$eval("#done-del", (e) => [e.previousElementSibling.id, e.nextElementSibling.id])).toEqual(["done-time", "done-group"]);
  await expect(page.locator("#done-group")).toBeHidden();   // der Hinweis zum Weiterschicken nur bei Partner- und Gruppenarbeit (2b)
  const [noteCss, btnCss, mutedCss] = await page.evaluate(() => [getComputedStyle(document.getElementById("done-pdf-note")), getComputedStyle(document.getElementById("done-pdf")), getComputedStyle(document.querySelector("#screen-done .sub"))].map((c) => ({ size: parseFloat(c.fontSize), color: c.color })));
  expect(noteCss.size).toBeLessThan(btnCss.size);                                                 // klein …
  expect(noteCss.color).toBe(mutedCss.color);                                                     // … und blass (gedämpfte Farbe wie „Deine Lösung ist … angekommen.“)
  await expect(page.locator("#screen-done .donehint, #screen-done .donelist")).toHaveCount(0);
  await expectOnlyTtShort(page, "Bestätigung nach der Abgabe", 0);   // keine Kurzfassung mehr – und nichts zur Messung
  // die Lösungen kommen: „vorbereitet …“ verschwindet
  releaseSol();
  await expect(page.locator("#done-wait")).toBeHidden();
  await page.unroute("**/api/solution");
  const solReqs = await s.calls((r) => r.path === "/api/solution");
  expect(solReqs.map((r) => [r.method, r.status])).toEqual([["POST", 200]]);
  expect(JSON.parse(solReqs[0].reqBody)).toEqual({ code: S.code, attempt: fp.attempt, receivedAt: subRes.receivedAt });   // nur Kennung und Eingang der eigenen Abgabe – keine Angaben
  const solRes = JSON.parse(solReqs[0].body);
  expect(solRes.checklist).toEqual({ ai: true, tasks: CK_MAIN.map((points, i) => ({ n: i + 1, points })) });
  expect(solRes.solution).toMatchObject({ ai: true, sachlage: expectedSolution([1, 2, 3]).sachlage });
  // Lösungs-PDF: je Aufgabe Aufgabenstellung, Antwort, Checkliste und Musterlösung; Sachlage, Fachbegriffe, Anhang mit dem Material
  const { buf: solBuf, name: solName } = await donePdf(page);
  expect(solName).toMatch(new RegExp("^Feibeitsblatt-Loesungen-" + S.shown + "-\\d{4}-\\d\\d-\\d\\d\\.pdf$"));
  await expect(page.locator("#done-status")).toHaveText("Die PDF-Datei wird heruntergeladen – speichere sie in deinen Unterlagen.");
  const sol = solBuf.toString("latin1");
  S.solA = pdfShownText(solBuf);   // Test 4: die Lösungs-PDF aus der Übersicht der Lehrkraft zeigt dieselben Lösungen
  expect(sol.startsWith("%PDF-1.7")).toBe(true);
  expect(sol).toContain("(Meine L\\366sungen \\226 " + TITLE.replace("–", "\\226") + ") Tj");   // Titel (WinAnsi: ö = \366, – = \226)
  expectSolPdf(sol, A.final.map((a, i) => ({ answer: a.replace(/\n/g, " "), points: CK_MAIN[i], model: "Musterlösung der Mock-KI zu Aufgabe " + (i + 1) + "." })));
  expectSolRest(sol, [1, 2, 3]);
  expect(S.solA).toContain("Checkliste, Musterlösungen, Informationen zur Sachlage und Fachbegriffe hat deine Lehrkraft aus einem Vorschlag einer KI erstellt und geprüft.");
  // nur die abgegebene Fassung: weder die erste Fassung noch das KI-Feedback zu ihr – also auch keine KI-Kennzeichnung als XMP
  for (const x of ["(Erste Fassung", "(KI-Feedback zur ersten Fassung", "Finale KI-R", "/Metadata "]) expect(sol, x).not.toContain(x);
  expect(S.solA).not.toContain("Die Rückmeldungen in dieser Datei hat eine KI erzeugt");
  expect(S.solA).not.toContain("Prüfung 2 von 5");
  // Anhang: das Material (Text, Links als Link-Anmerkungen, Bilder als JPEG; die PDF-Datei der Lehrkraft ist keine echte PDF – ein Hinweis)
  expect(S.solA).toContain("Anhang: Material zu den Aufgaben");
  expect(S.solA).toContain("Material zu Aufgabe 1 Lies zuerst den Textauszug und dann diese Seite: Hinweis: Quelle 2 (" + LINK_URL2 + ") – Verlag");   // Links mit Adresse
  expect(S.solA).toContain("• Quelle 2: " + LINK_URL2);
  expect(sol).toContain("/A << /S /URI /URI (" + LINK_URL2 + ") >>");
  expect(sol).toContain("/A << /S /URI /URI (https://example.org/x) >>");
  expect((sol.match(/\/Subtype \/Image [^>]*\/Filter \/DCTDecode/g) || []).length).toBe(2);   // die beiden Bilder zu Aufgabe 1
  expect(S.solA).toContain("Skizze: Zelle mit Zellkern");
  expect(S.solA).toContain("PDF-Datei „" + PDF_NAME + "“ – ließ sich hier nicht einbinden. Du findest sie im Feibeitsblatt mit dem Code " + S.shown + " bei Aufgabe 2.");
  pdfStructure(solBuf);
  expect(sol).toContain("Max \\267 Mu \\267 Klasse 8b");
  expect(sol).not.toContain("--05-04"); expect(sol).not.toMatch(/04\.05\.(?!\d)/);   // kein Geburtstag in der Datei („04.05.2026“ wäre ein Abgabedatum)
  // Erstversuch (beim Feedback) + Abgabe – mehr nicht: der Browser reicht nichts nach und ersetzt die Abgabe nie
  const sub = await s.calls((r) => r.path === "/api/submit");
  expect(sub.map((r) => r.status)).toEqual([200, 200]);
  expect(await fb2Posts(s)).toEqual([]);
  expect((await s.calls((r) => r.path === "/api/feedback")).length).toBe(3);   // nach der Abgabe keine KI-Anfrage
  const sb = JSON.parse(sub[1].reqBody);
  // in D1: eine Zeile (die Abgabe hat den Erstversuch ersetzt), der Umschlag genau wie abgegeben; mit dem Holen der Lösungen abgeschlossen
  const rowsA = await subRowsOf(S.code, fp.attempt);
  expect(rowsA.map((r) => r.stage)).toEqual(["final"]);
  expect(JSON.parse(rowsA[0].envelope)).toEqual(sb.envelope);
  expect(rowsA[0].final_at).toBeGreaterThan(0);
  expect(rowsA[0].final_env).toBeNull();
  expect(Object.keys(sb).sort()).toEqual(["attempt", "code", "envelope", "stage", "sv"]);
  expect(sb.stage).toBe("final");
  expect(sb.attempt).toBe(fp.attempt);                           // ersetzt den Erstversuch auf dem Server
  expect(Object.keys(sb.envelope).sort()).toEqual(["ct", "ek", "iv", "v"]);
  for (const p of ["Gewissn", "Schwester", "Max", A.person.geburtsdatum, "vorname"]) expect(sub[1].reqBody).not.toContain(p);   // kein Klartext neben dem Umschlag (s. o.)
  // die Abgabe trägt die Prüfungen (v2) und den Vermerk checkMode – entschlüsselt mit dem Schlüssel der Lehrkraft
  const payA = await openEnvelope(await teacherPriv(), sb.envelope);
  expect(payA.checkMode).toBe(true);
  expect(payA.answers.map((a) => [a.first, a.final])).toEqual(A.first.map((f, i) => [f, A.final[i]]));
  expect(payA.feedback.map((f) => f.checks.length)).toEqual([2, 2, 1]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("feibeitsblatt:draft:")))).toEqual([]);
  S.sheetBodies.push(lookup.body);
  await closePage(s);
});

test("2b Partner- / Gruppenarbeit ohne Live-Verbindung (an einem Gerät): nach dem Code Einzel- oder Gruppenarbeit → Gruppensprecher:in → Kürzel aller Mitglieder (hinzufügen, entfernen, Grenzen) und einmal die Klasse → Live-Verbindung nicht einzurichten → an diesem Gerät: KI-Feedback ohne Kürzel, Weiterschreiben, Zwischenstand-PDF, Abgabe → Lehrkraft sieht alle Kürzel als eine Gruppe (ohne Tippzeit-Messung)", async ({ browser }) => {
  // eigenes Blatt mit zwei Aufgaben mit Vorschlägen für die Checkliste; am Ende gelöscht (die folgenden Tests zählen die Einträge des Hauptblattes)
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  const GTITLE = "Gruppenarbeit – Gewissen";
  await tp.fill("#b-title", GTITLE);
  for (let i = 0; i < 2; i++) { await tp.fill("#bq-" + (i + 1), TASKS[i].text); await tp.fill("#bs-" + (i + 1), TASKS[i].solution); }
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await confirmChecklist(tp, { solution: false });   // ohne bestätigte Checkliste gäbe es kein KI-Feedback (Lösungsteil bleibt unbestätigt)
  const shown = (await tp.locator("#b-res-code").textContent()).trim();
  const G = { first: ["Das Gewissen ist eine innere Instanz, die zwischen richtig und falsch unterscheidet.", "Wir haben einmal geflunkert."], rev2: " Die Begründung: Lügen ist unfair." };
  const NAMES = ["MaxMu", "LiMu", "TimBe"];

  const s = await openPage(browser);
  const { page } = s;
  await liveUnavailable(s.context);   // die Live-Gruppenarbeit lässt sich hier nicht einrichten (Test 2c prüft sie) – die Gruppe arbeitet an einem Gerät
  await enterCode(page, shown);
  // Arbeitsform: zwei große Buttons mit Erklärzeile, Fokus auf „Einzelarbeit“
  await expect(page.locator("#screen-mode")).toHaveClass(/active/);
  await expect(page.locator("#mode-h")).toHaveText("Wie arbeitest du?");
  await expect(page.locator("#m-sheet")).toContainText(GTITLE);
  await expect(page.locator("#m-sheet small")).toHaveText("Code " + shown + " · 2 Aufgaben");
  await expect(page.locator("#mode-single")).toBeFocused();
  await expect(page.getByRole("button", { name: "Einzelarbeit", exact: true })).toHaveAttribute("id", "mode-single");
  await expect(page.getByRole("button", { name: "Partner- / Gruppenarbeit", exact: true })).toHaveAttribute("id", "mode-group");
  await expect(page.locator("#mode-single-d")).toHaveText("Du bearbeitest das Feibeitsblatt allein.");
  await expect(page.locator("#mode-group-d")).toHaveText("Ihr arbeitet zu zweit oder in einer Gruppe (bis zu 10 Personen) live zusammen – an einem oder an mehreren Geräten – und gebt gemeinsam ab.");
  await expect(page.locator("#mode-group")).toHaveAttribute("aria-describedby", "mode-group-d");
  await shots(page, "1-arbeitsform");
  // „anderen Code eingeben“ führt zur Startseite (der Code steht noch im Feld)
  await expect(page.locator("#m-back")).toHaveText("← anderen Code eingeben");
  await page.click("#m-back");
  await expect(page.locator("#screen-start")).toHaveClass(/active/);
  await expect(page.locator("#code-input")).toBeFocused();
  await page.press("#code-input", "Enter");
  await expect(page.locator("#screen-mode")).toHaveClass(/active/);
  // Einzelarbeit wie bisher; der Backlink dort führt zurück zur Auswahl
  await page.click("#mode-single");
  await expect(page.locator("#person-h")).toHaveText("Deine Angaben");
  await expect(page.locator("#p-vorname")).toBeFocused();
  await expect(page.locator("#p-gtag")).toBeVisible();
  await expect(page.locator("#p-group")).toBeHidden();
  await expect(page.locator("#p-klasse-hint")).toHaveText(KLASSE_HINT);
  await page.locator("#p-privfull summary").click();   // Einzelarbeit: alle Informationen in der „du“-Form, „Welche Daten?“ nennt beide Formen
  await expect(page.locator("#p-privfull h2.privh")).toHaveText(PRIV_HEADS);
  await expect(page.locator("#p-privfull")).toContainText("Bei Einzelarbeit die ersten Buchstaben deines Vor- und Nachnamens, dein Geburtstag (Tag und Monat, ohne Jahr) und deine Klasse; " + GROUP_DATA + " Außerdem deine Antworten");
  await page.locator("#p-privfull summary").click();
  await expect(page.locator("#p-back")).toHaveText("← zurück zur Auswahl");
  await page.click("#p-back");
  await expect(page.locator("#screen-mode")).toHaveClass(/active/);
  await expect(page.locator("#mode-single")).toBeFocused();

  // Partner- / Gruppenarbeit: erst Gruppensprecher:in oder dazuschalten; dann „ihr“-Form, ein Feld je Person, kein Geburtstag
  await page.click("#mode-group");
  await expect(page.locator("#screen-live")).toHaveClass(/active/);
  await expect(page.locator("#live-host")).toBeFocused();
  await page.click("#live-host");
  await expect(page.locator("#screen-person")).toHaveClass(/active/);
  await expect(page.locator("#person-h")).toHaveText("Eure Angaben");
  await expect(page.locator("#p-sub")).toHaveText("Bitte tragt eure Angaben ein. Danach bekommt ihr ein Zugangswort und einen Zahlencode für eure Gruppe.");
  await expect(page.locator("#p-btn")).toHaveText("Weiter");
  await expect(page.locator("#p-members-hint")).toHaveText(MEMBERS_HINT);
  await expect(page.locator("#p-group legend")).toHaveText("Kürzel aller Personen");
  await expect(page.locator("#p-single")).toBeHidden();
  await expect(page.locator("#p-gtag")).toBeHidden();
  await expect(page.locator("#p-members input")).toHaveCount(1);
  await expect(page.locator("#p-m-1")).toBeFocused();
  expect(await page.$eval("#p-m-1", (e) => [e.labels[0].textContent, e.autocomplete, e.getAttribute("autocorrect"), e.spellcheck, e.maxLength, e.placeholder]))
    .toEqual(["Person 1", "off", "off", false, 8, "z. B. MaxMu"]);
  await expect(page.locator("#p-members button")).toHaveCount(0);   // Person 1 bleibt immer
  await expect(page.locator("#p-add")).toHaveText("Person hinzufügen");
  await expect(page.locator("#p-add-hint")).toBeHidden();
  await expect(page.locator("#p-klasse-hint")).toHaveText(KLASSE_HINT_GROUP);
  await expect(page.locator("#p-privacy-short")).toHaveText(new RegExp("^Datenschutz: " + OP_SHORT.replace(/[.()]/g, "\\$&") + " Auf dem Server werden eure Angaben und Antworten nur verschlüsselt gespeichert – lesen kann sie dort nur eure Lehrkraft\\. " +
    "Nach " + DAYS + " Tagen werden sie automatisch gelöscht\\. Nur wenn ihr euren Zwischenstand online sichert, liegt auch er verschlüsselt auf dem Server – laden kann ihn nur, wer euren Zwischenstand-Code kennt\\. " +
    "Das KI-Feedback ist freiwillig\\. Eure Antworten gehen – ohne eure Angaben – an den KI-Dienst „127\\.0\\.0\\.1:\\d+ \\(Betreiber und Sitz: vom Betreiber dieser Seite zu prüfen\\)“, " +
    "wenn ihr das KI-Feedback anfordert – die KI vergleicht sie dann mit der Checkliste eurer Lehrkraft\\. Auch die Rechtschreibprüfung ist freiwillig\\.$"));
  expect(await page.locator("#p-privacy-short").textContent()).not.toMatch(NO_TT);   // Partner- und Gruppenarbeit: keine Tippzeit-Messung – kein Satz dazu
  await expect(page.locator("#p-privacy-live")).toHaveText(LIVE_SHORT);
  // auch alle Informationen zum Datenschutz in der „ihr“-Form (derselbe Inhalt; „Welche Daten?“ nennt beide Arbeitsformen)
  await page.locator("#p-privfull summary").click();
  await expect(page.locator("#p-privfull h2.privh")).toHaveText(PRIV_HEADS_GROUP);
  await expect(page.locator("#p-privfull")).toContainText("Bei Partner- oder Gruppenarbeit (so wie bei euch) die Kürzel aller Mitglieder (je die ersten Buchstaben von Vor- und Nachnamen) und die Klasse, kein Geburtstag – " +
    "wer die Angaben einträgt, trägt die Kürzel der anderen mit ein, deshalb sollen alle in der Gruppe davon wissen; bei Einzelarbeit die ersten Buchstaben des Vor- und Nachnamens, der Geburtstag (Tag und Monat, ohne Jahr) und die Klasse. Außerdem eure Antworten");
  await expect(page.locator("#p-privfull")).toContainText("Eure Lehrkraft – nur sie kann eure auf dem Server gespeicherten Angaben und Antworten lesen.");
  await expect(page.locator("#p-privfull")).toContainText("Jede und jeder von euch kann Auskunft über die eigenen gespeicherten Daten verlangen");
  await expect(page.locator("#p-privfull")).toContainText("– ohne eure Namenskürzel und die Klasse –");
  await expect(page.locator("#p-privfull")).toContainText(OP_RESP + " Eure Angaben und Antworten liest eure Lehrkraft, die das Feibeitsblatt mit dem Lehrkraft-Zugang dieser Seite angelegt hat. Bei Fragen könnt ihr euch an den Betreiber oder an eure Lehrkraft wenden.");
  await expect(page.locator('#p-privfull h2.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText([
    "Bearbeiten und Abgeben – eure Angaben (die Kürzel aller in der Gruppe und die Klasse), euer Zwischenstand (auch der online gesicherte), der Erstversuch und die Abgabe – und das KI-Feedback, wenn ihr es anfordert: Art. 6 Abs. 1 Buchst. b DSGVO. Ihr nutzt dieses kostenlose Angebot und fordert das KI-Feedback selbst an.",
    "Rechtschreibprüfung (LanguageTool): eure Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO. Ihr gebt sie mit dem Klick auf „Rechtschreibung und Grammatik prüfen“ und eurer Bestätigung im Dialog – ohne Bestätigung wird nichts gesendet. Ihr könnt sie jederzeit für die Zukunft widerrufen, indem ihr die Prüfung nicht mehr nutzt.",
    "Aufruf und Auslieferung dieser Seite (" + DELIVER_WORKER + ") und Schutz vor Missbrauch und Überlastung (Zähler mit unkenntlich gemachter IP-Adresse): Art. 6 Abs. 1 Buchst. f DSGVO – das berechtigte Interesse, die Seite sicher und zuverlässig bereitzustellen. Dagegen könnt ihr Widerspruch einlegen (siehe „Eure Rechte“).",
    "Speichern im Browser eures Geräts (euer Zwischenstand, die Häkchen einer Checkliste): § 25 Abs. 2 Nr. 2 TDDDG – für die von euch gewünschte Funktion unbedingt erforderlich."]);
  await expect(page.locator("#p-privfull")).toContainText("Wendet euch dafür an den Betreiber (E-Mail: " + OP.email + ").");
  // Partner- und Gruppenarbeit: nichts zur Tippzeit-Messung (kein Absatz, kein Abschnitt, kein Schalter) – dafür die Absätze zur Live-Gruppenarbeit
  expect(await page.locator("#p-privfull").textContent()).not.toMatch(NO_TT_ANY);
  await expect(page.locator("#p-privfull .ttopt, #p-privfull .ttoptbox")).toHaveCount(0);
  await expect(page.locator('#p-privfull h2.privh:text-is("Welche Daten?") + p + p')).toHaveText(/^Bei Partner- und Gruppenarbeit gehören zum gemeinsamen Stand eure Antworten \(auch Fotos\), .* Zugangswort und Zahlencode erhält der Server nie\. .* Rechtsgrundlage ist wie beim Bearbeiten und Abgeben Art\. 6 Abs\. 1 Buchst\. b DSGVO\.$/);
  await expect(page.locator("#p-privfull")).toContainText("Den gemeinsamen Stand einer Partner- oder Gruppenarbeit speichert Cloudflare in einem eigenen Speicher je Gruppe – nur verschlüsselt; dieser Speicher liegt in der EU.");
  await expect(page.locator("#p-privfull")).toContainText("Partner- und Gruppenarbeit gibt es nur live: Möchtet ihr nicht, dass der gemeinsame Stand auf dem Server gespeichert wird, wählt Einzelarbeit.");
  await expect(page.locator("#p-privfull")).toContainText("Außerdem könnt ihr euch bei einer Datenschutz-Aufsichtsbehörde beschweren – für den Betreiber zuständig ist: " + OP_AUTH + ", datenschutz.hessen.de (öffnet in neuem Tab).");
  expect(await page.locator("#p-privfull").textContent()).not.toMatch(/\b(du|dein\w*|dir|dich)\b/i);
  await page.locator("#p-privfull summary").click();
  await expectOnlyTtShort(page, "Angaben (Partner- / Gruppenarbeit)", 0);   // nirgends ein Wort zur Messung

  // Prüfungen: leeres Feld, eine Person, Zeichen, doppeltes Kürzel, Form; Fehler in #p-err, Feld markiert und fokussiert
  const err = page.locator("#p-err");
  const tryGroup = async (msg, focus) => {
    await page.click("#p-btn");
    await expect(err).toHaveText(msg);
    await expect(page.locator("#screen-person")).toHaveClass(/active/);
    await expect(page.locator(focus)).toBeFocused();
  };
  await tryGroup("Bitte tragt für Person 1 die ersten drei Buchstaben des Vornamens und die ersten zwei des Nachnamens ein (z. B. „MaxMu“).", "#p-m-1");
  await expect(page.locator("#p-m-1")).toHaveClass(/invalid/);
  await page.fill("#p-m-1", "max mu");
  await tryGroup("Für Partner- oder Gruppenarbeit tragt bitte mindestens zwei Personen ein. Arbeitest du allein, wähle „Einzelarbeit“.", "#p-add");
  await expect(page.locator("#p-m-1")).not.toHaveClass(/invalid/);
  await page.click("#p-add");
  await expect(page.locator("#p-m-2")).toBeFocused();
  await expect(page.locator("#p-members label")).toHaveText(["Person 1", "Person 2"]);
  await expect(page.locator("#p-members button")).toHaveCount(1);
  await expect(page.locator("#p-members button")).toHaveAttribute("aria-label", "Person 2 entfernen");
  await tryGroup("Bitte tragt für Person 2 die ersten drei Buchstaben des Vornamens und die ersten zwei des Nachnamens ein (z. B. „MaxMu“) – oder entfernt das leere Feld.", "#p-m-2");
  await page.fill("#p-m-2", "Li7");
  await tryGroup("Bei Person 2 sind nur Buchstaben erlaubt – zwischen Vor- und Nachnamen auch ein Leerzeichen oder ein Bindestrich.", "#p-m-2");
  await page.fill("#p-m-2", "MAXMU");   // ohne Groß-/Kleinschreibung dasselbe Kürzel
  await tryGroup("Person 1 und Person 2 haben dasselbe Kürzel („MaxMu“). Bitte prüft eure Eingaben – heißen zwei von euch wirklich so, lasst bei einer Person einen Buchstaben weg (z. B. „MaMu“ statt „MaxMu“).", "#p-m-2");
  await expect(page.locator("#p-m-2")).toHaveClass(/invalid/);
  await page.fill("#p-m-2", "li-mu");
  await page.click("#p-add");
  await page.keyboard.type("Tom Berg");
  await tryGroup("Bitte tragt für Person 3 die ersten drei Buchstaben des Vornamens und die ersten zwei des Nachnamens ein, z. B. „MaxMu“ (bei kürzerem Vornamen den ganzen Vornamen).", "#p-m-3");
  // Person 3 entfernen: Person 4 rückt nach (Nummer, Beschriftung, Entfernen-Knopf), der Fokus bleibt an dieser Stelle
  await page.click("#p-add");
  await expect(page.locator("#p-m-4")).toBeFocused();
  await page.keyboard.type("tim be");
  await page.getByRole("button", { name: "Person 3 entfernen" }).click();
  await expect(page.locator("#p-members input")).toHaveCount(3);
  await expect(page.locator("#p-m-3")).toHaveValue("tim be");
  await expect(page.locator("#p-m-3")).toBeFocused();
  await expect(page.locator("#p-members label")).toHaveText(["Person 1", "Person 2", "Person 3"]);
  await expect(page.locator("#p-members button")).toHaveCount(2);
  expect(await page.locator("#p-members button").evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")))).toEqual(["Person 2 entfernen", "Person 3 entfernen"]);
  await expect(err).toHaveText("");   // die Meldung betraf das entfernte Feld
  await expect(page.locator("#p-members input.invalid")).toHaveCount(0);
  // betrifft die Meldung ein Feld vor der entfernten Zeile, bleibt sie samt Markierung (die Nummer stimmt weiter)
  const EMPTY2 = "Bitte tragt für Person 2 die ersten drei Buchstaben des Vornamens und die ersten zwei des Nachnamens ein (z. B. „MaxMu“) – oder entfernt das leere Feld.";
  await page.fill("#p-m-2", "");
  await page.click("#p-add");
  await page.keyboard.type("ali ka");
  await tryGroup(EMPTY2, "#p-m-2");
  await page.getByRole("button", { name: "Person 4 entfernen" }).click();
  await expect(page.locator("#p-members input")).toHaveCount(3);
  await expect(err).toHaveText(EMPTY2);
  await expect(page.locator("#p-m-2")).toHaveClass(/invalid/);
  await page.fill("#p-m-2", "li-mu");
  // höchstens 10 Personen: danach ist „Person hinzufügen“ gesperrt
  for (let n = 4; n <= 10; n++) { await page.click("#p-add"); await expect(page.locator("#p-m-" + n)).toBeFocused(); }
  await expect(page.locator("#p-members input")).toHaveCount(10);
  await expect(page.locator("#p-add")).toBeDisabled();
  await expect(page.locator("#p-add-hint")).toBeVisible();
  await expect(page.locator("#p-add-hint")).toHaveText("Höchstens 10 Personen.");
  // gesperrt per aria-disabled: per Tab erreichbar, der Grund steht in der Beschreibung; der Hinweis ist eine Statusmeldung
  await expect(page.locator("#p-add")).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("#p-add")).toHaveAttribute("aria-describedby", "p-add-hint");
  await expect(page.locator("#p-add-hint")).toHaveAttribute("role", "status");
  await page.keyboard.press("Tab"); await expect(page.getByRole("button", { name: "Person 10 entfernen" })).toBeFocused();
  await page.keyboard.press("Tab"); await expect(page.locator("#p-add")).toBeFocused();
  await expect(page.locator("#p-add")).toHaveAccessibleDescription("Höchstens 10 Personen.");
  await page.keyboard.press("Enter");   // tut nichts
  await expect(page.locator("#p-members input")).toHaveCount(10);
  await expect(page.locator("#p-add")).toBeFocused();
  await page.getByRole("button", { name: "Person 10 entfernen" }).click();
  await expect(page.locator("#p-m-9")).toBeFocused();   // das letzte Feld entfernt → das vorige
  await expect(page.locator("#p-add")).toBeEnabled();
  await expect(page.locator("#p-add")).toHaveAttribute("aria-disabled", "false");
  await expect(page.locator("#p-add-hint")).toBeHidden();
  await expect(page.locator("#p-add-hint")).toHaveText("");
  for (let n = 9; n >= 4; n--) await page.getByRole("button", { name: `Person ${n} entfernen` }).click();
  await expect(page.locator("#p-members input")).toHaveCount(3);
  // Enter springt ins nächste Feld, am Ende zur Klasse (einmal für die ganze Gruppe)
  await page.focus("#p-m-1");
  await page.keyboard.press("Enter"); await expect(page.locator("#p-m-2")).toBeFocused();
  await page.keyboard.press("Enter"); await expect(page.locator("#p-m-3")).toBeFocused();
  await page.keyboard.press("Enter"); await expect(page.locator("#p-klasse")).toBeFocused();
  await page.click("#p-btn");
  await expect(err).toHaveText("Bitte gebt eure Klasse ein (z. B. 8b).");
  await expect(page.locator("#p-klasse")).toHaveClass(/invalid/);
  // eine Person hinzufügen und wieder entfernen: die Meldung betrifft die Klasse – sie bleibt samt Markierung stehen
  await page.click("#p-add");
  await page.getByRole("button", { name: "Person 4 entfernen" }).click();
  await expect(page.locator("#p-m-3")).toBeFocused();
  await expect(err).toHaveText("Bitte gebt eure Klasse ein (z. B. 8b).");
  await expect(page.locator("#p-klasse")).toHaveClass(/invalid/);
  await page.fill("#p-klasse", "8b!");
  await page.click("#p-btn");
  await expect(err).toHaveText("Bitte gebt eure Klasse nur mit Buchstaben und Ziffern ein (z. B. 8b).");
  await shots(page, "2a-gruppe-fehler", [375]);
  await page.fill("#p-klasse", "8 b");
  if (SHOTS_OUT) await page.evaluate(() => { document.getElementById("p-err").textContent = ""; document.getElementById("p-klasse").classList.remove("invalid"); document.activeElement.blur(); });   // Foto ohne die alte Meldung
  await shots(page, "2-gruppe-angaben");
  await page.press("#p-klasse", "Enter");
  // die Live-Verbindung lässt sich nicht einrichten: Meldung samt dem Grund des Servers, darunter zwei Wege – hier: an diesem einen Gerät
  await expect(page.locator("#p-live-fail")).toBeVisible({ timeout: 30_000 });
  await expect(err).toHaveText(LIVE_SETUP_FAIL + " " + LIVE_OFF_MSG);
  await expect(page.locator("#p-live-retry")).toBeFocused();
  await shots(page, "2c-gruppe-ohne-live", [375]);
  await page.click("#p-live-local");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#live-bar")).toBeHidden();
  await expect(page.locator("#who-lbl")).toHaveText("Gruppe");
  await expect(page.locator("#who-name")).toHaveText("MaxMu, LiMu, TimBe · Klasse 8b");
  await shots(page, "2b-editor", [375]);
  await expect(page.locator("#privacy")).toContainText("werden deine erste Fassung und das Feedback zusammen mit den Namenskürzeln der Gruppe und der Klasse verschlüsselt");
  await expect(page.locator("#privacy")).toContainText("werden nur deine Antworten – ohne die Namenskürzel der Gruppe und die Klasse – an den Server dieser Seite geschickt");
  await expect(page.locator("#privacy")).not.toContainText("Geburtstag");
  // auch der ausführliche Hinweis im Schreibbereich („du“-Form) nennt bei der Gruppe keinen Geburtstag beim KI-Dienst
  await expect(page.locator("#privfull-ed")).toContainText("– ohne die Namenskürzel der Gruppe und die Klasse – und verarbeitet sie");
  await expect(page.locator("#privfull-ed")).not.toContainText("ohne Namenskürzel, Geburtstag und Klasse");
  for (let i = 0; i < 2; i++) await typeAt(page, "#a-" + (i + 1), G.first[i]);

  // Rechtschreibprüfung: die Altersgrenze gilt für alle, die mitschreiben – der Dialog fragt die ganze Gruppe
  await page.click("#t-1 .ltbtn");
  await expect(page.locator("#dlg-ok")).toHaveText("Trifft auf alle in eurer Gruppe zu – prüfen");
  await expect(page.locator("#dlg-cancel")).toHaveText("Trifft nicht auf alle zu");
  await expect(page.locator("#dlg-cancel")).toBeFocused();
  expect(await confirmDialog(page, "Rechtschreibung und Grammatik prüfen")).toBe(LT_CONSENT_GROUP);
  await expect(page.locator("#t-1 .lt-out .lt-text")).toHaveText("Keine Rechtschreib- oder Grammatikfehler gefunden.");
  expect(s.lt.map((r) => r.params.text)).toEqual([G.first[0]]);   // nur der Text der Antwort

  // KI-Feedback: weder Kürzel noch Klasse gehen an den Server oder die KI (der Dialog nennt keinen Geburtstag)
  await mockReset();
  await page.click("#fb-btn");
  const fbDlg = await confirmDialog(page, "KI-Feedback anfordern?");
  expect(fbDlg).toContain("Nur deine Antworten zu den Aufgaben 1 und 2 gehen – ohne die Namenskürzel der Gruppe und die Klasse – über den Server dieser Seite an den KI-Dienst „");
  expect(fbDlg).not.toContain("Geburtstag");
  await expect(page.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  const [fbCall] = await s.calls((r) => r.path === "/api/feedback");
  expect(Object.keys(JSON.parse(fbCall.reqBody)).sort()).toEqual(["answers", "code", "only", "recipients", "sv", "tries", "v"]);
  const prompt = JSON.stringify((await mockState()).requests.map((r) => r.messages));
  expect(prompt).toContain(G.first[1]);
  for (const w of [...NAMES, "Klasse 8b"]) { expect(prompt).not.toContain(w); expect(fbCall.reqBody).not.toContain(w); }
  await expect.poll(async () => (await s.calls((r) => r.path === "/api/submit" && r.status === 200)).length, { timeout: 30_000 }).toBe(1);   // Erstversuch
  const firstSub = JSON.parse((await s.calls((r) => r.path === "/api/submit"))[0].reqBody);
  expect(firstSub.stage).toBe("first");
  for (const w of NAMES) expect(JSON.stringify(firstSub)).not.toContain(w);   // nur verschlüsselt

  // Neu laden → „Weiterschreiben?“ nennt die Gruppe → direkt in den Schreibbereich
  await typeAt(page, "#a-2", G.rev2);
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator("#resume-box")).toBeVisible();
  await expect(page.locator("#resume-text")).toHaveText("Auf diesem Gerät liegt ein Zwischenstand der Gruppe MaxMu, LiMu, TimBe · Klasse 8b (Code " + shown + "). Seid ihr das?");
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#who-name")).toHaveText("MaxMu, LiMu, TimBe · Klasse 8b");
  expect(await page.inputValue("#a-2")).toBe(G.first[1] + G.rev2);
  await expect(page.locator("#t-1 .fbbox")).toBeVisible();
  // dieselbe Gruppe in anderer Reihenfolge (gleiches Gerät, zweiter Tab) findet denselben Zwischenstand
  const tab2 = await s.context.newPage();
  await tab2.goto("/");
  await enterCode(tab2, shown);
  await tab2.click("#mode-group"); await tab2.click("#live-host");
  await tab2.fill("#p-m-1", "TimBe"); await tab2.click("#p-add"); await tab2.keyboard.type("limu"); await tab2.click("#p-add"); await tab2.keyboard.type("Max Mu");
  await tab2.fill("#p-klasse", "8b");
  await tab2.click("#p-btn");
  await tab2.click("#p-live-local");
  await expect(tab2.locator("#screen-editor")).toHaveClass(/active/);
  await expect(tab2.locator("#save-state")).toHaveText("Zwischenstand von diesem Gerät wiederhergestellt");
  await expect(tab2.locator("#who-name")).toHaveText("TimBe, Limu, MaxMu · Klasse 8b");   // „limu“ ohne Groß-/Kleinwechsel bleibt ein Teil – gleich ohne Groß-/Kleinschreibung
  expect(await tab2.inputValue("#a-2")).toBe(G.first[1] + G.rev2);
  await tab2.close();

  // Zwischenstand-PDF: Gruppe sichtbar und im Datensatz (ohne Geburtstag) → auf einem anderen Gerät wieder hochladen
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ed-pdf")]);
  expect(dl.suggestedFilename()).toMatch(new RegExp("^Feibeitsblatt-Zwischenstand-" + shown + "-\\d{4}-\\d\\d-\\d\\d_\\d\\d-\\d\\d\\.pdf$"));
  const dpdf = await readFile(await dl.path());
  expect(pdfShownText(dpdf)).toContain("Gruppe: MaxMu, LiMu, TimBe · Klasse 8b");
  const i0 = dpdf.indexOf("/FbDraft 1"), d0 = dpdf.indexOf("stream\n", i0) + 7, d1 = dpdf.indexOf("\nendstream", d0);
  const draft = JSON.parse(dpdf.subarray(d0, d1).toString("utf8"));
  expect(draft.person).toEqual({ gruppe: NAMES, klasse: "8b" });
  expect(draft.answers).toEqual([G.first[0], G.first[1] + G.rev2]);
  const fresh = await openPage(browser);
  await fresh.page.setInputFiles("#start-pdf-file", await dl.path());
  await expect(fresh.page.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(fresh.page.locator("#who-lbl")).toHaveText("Gruppe");
  await expect(fresh.page.locator("#who-name")).toHaveText("MaxMu, LiMu, TimBe · Klasse 8b");
  await expect(fresh.page.locator("#save-state")).toHaveText("Zwischenstand aus der PDF-Datei übernommen");
  expect(await fresh.page.inputValue("#a-2")).toBe(G.first[1] + G.rev2);
  await closePage(fresh);

  // Ein anderes Gerät: dieselbe Gruppe in anderer Reihenfolge holt ebenfalls KI-Feedback (eigener Erstversuch), gibt aber nicht ab
  const o = await openPage(browser);
  await liveUnavailable(o.context);
  await enterCode(o.page, shown);
  await o.page.click("#mode-group"); await o.page.click("#live-host");
  await o.page.fill("#p-m-1", "TimBe"); await o.page.click("#p-add"); await o.page.keyboard.type("LiMu"); await o.page.click("#p-add"); await o.page.keyboard.type("maxmu");
  await o.page.fill("#p-klasse", "8b");
  await o.page.click("#p-btn");
  await o.page.click("#p-live-local");
  await expect(o.page.locator("#screen-editor")).toHaveClass(/active/);
  for (let i = 0; i < 2; i++) await typeAt(o.page, "#a-" + (i + 1), "Unsere erste Idee " + (i + 1) + ".");
  await requestFeedback(o.page);
  await expect.poll(async () => (await o.calls((r) => r.path === "/api/submit" && r.status === 200)).length, { timeout: 30_000 }).toBe(1);
  await closePage(o);
  // Einzelarbeit derselben Klasse (gibt ohne KI-Feedback ab) – steht in der Liste vor der Gruppe
  const e = await openPage(browser);
  await enterCode(e.page, shown);
  await fillPerson(e.page, { vorname: "eva", nachname: "zo", geb: "--07-07", klasse: "8b" });
  for (let i = 0; i < 2; i++) await typeAt(e.page, "#a-" + (i + 1), "Meine Antwort " + (i + 1) + ".");
  await e.page.click("#submit-btn");
  await confirmDialog(e.page, "Ohne KI-Feedback abgeben?", true, { check: "none" });   // kein Kästchen (keine finale KI-Rückmeldung mehr)
  await expect(e.page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(e.page.locator("#done-wait")).toBeHidden();
  await expect(e.page.locator("#done-group")).toBeHidden();
  await expect(e.page.locator("#done-pdf")).toHaveAttribute("aria-describedby", "done-pdf-note");
  await closePage(e);

  // Abgabe der Gruppe → Lösungs-PDF nennt die Gruppe (Kopf und Fußzeile), der Dateiname keine Kürzel
  await page.click("#submit-btn");
  const subDlg = await confirmDialog(page, "Jetzt abgeben?", true, { check: "none" });
  expect(subDlg).toBe(SUBMIT_DLG_FB);   // nach der Abgabe geht nichts mehr an die KI
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });   // Lösungen geladen (Lösungsteil unbestätigt: nur die Checkliste)
  // Gruppe: direkt über dem Download-Button rot und fett die Aufforderung, die Lösungen an die anderen weiterzuschicken
  const grpNote = page.locator("#done-group");
  await expect(grpNote).toBeVisible();
  await expect(grpNote).toHaveText("Schicke die Lösungen nach dem Herunterladen auch an die anderen Mitglieder deiner Gruppe!");
  expect(await page.$eval("#done-pdf", (e) => e.previousElementSibling.id)).toBe("done-group");
  expect(await grpNote.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).fontWeight])).toEqual(["rgb(179, 38, 30)", "700"]);   // --red, fett
  const [grpBox, dlBox] = await Promise.all([grpNote.boundingBox(), page.locator("#done-pdf").boundingBox()]);
  expect(grpBox.y + grpBox.height).toBeLessThanOrEqual(dlBox.y);
  await expect(page.locator("#done-pdf")).toHaveAttribute("aria-describedby", "done-group done-pdf-note");
  await expect(page.locator("#done-pdf")).toHaveAccessibleDescription("Schicke die Lösungen nach dem Herunterladen auch an die anderen Mitglieder deiner Gruppe! Es ist möglich, dass du mit diesen Aufgaben für die Klausur / Klassenarbeit relevante Inhalte erlernt hast.");
  await shots(page, "5-bestaetigung");
  const [sdl] = await Promise.all([page.waitForEvent("download"), page.click("#done-pdf")]);
  expect(sdl.suggestedFilename()).toMatch(new RegExp("^Feibeitsblatt-Loesungen-" + shown + "-\\d{4}-\\d\\d-\\d\\d\\.pdf$"));
  const sol = pdfShownText(await readFile(await sdl.path()));
  expect(sol).toMatch(/Gruppe: MaxMu, LiMu, TimBe · Klasse 8b · abgegeben am \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr · Code /);
  expect(sol).toContain("Feibeitsblatt · " + GTITLE + " · Gruppe MaxMu, LiMu, TimBe · Seite 1 von ");
  expect(sol).not.toContain("undefined");
  await closePage(s);

  // Lehrkraft: Einzelarbeit unverändert, die Gruppe in einer Zeile mit allen Kürzeln und „Gruppe (3)“; der Erstversuch derselben
  // Gruppe (andere Reihenfolge, anderes Gerät) ist ausgeblendet
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-subs-sum")).toHaveText("2 Abgaben · 1 älterer Erstversuch von Schüler:innen, die inzwischen abgegeben haben, wird nicht angezeigt");
  const mains = tp.locator("#t-subs-body tr.main");
  await expect(mains).toHaveCount(2);
  await expect(mains.nth(0).locator("td:not(.arrowcol)")).toHaveText(["Zo", "Eva", "07.07.", "8b"]);
  await expect(mains.nth(1).locator("td:not(.arrowcol)")).toHaveText(["MaxMu, LiMu, TimBe Gruppe (3)", "–", "8b"]);
  await expect(mains.nth(1).locator("td.grpcell .grpnames")).toHaveText("MaxMu, LiMu, TimBe");
  await expect(mains.nth(1).locator("td.grpcell .grpbadge")).toHaveText("Gruppe (3)");
  await expect(mains.nth(1).locator("td.grpcell")).toHaveAttribute("colspan", "2");
  await expect(mains.nth(1).locator("td.grpcell")).toHaveClass(/st-final/);
  expect(await mains.nth(1).locator(".sr-only").evaluateAll((x) => x.map((e) => e.closest("td").className))).toEqual(["arrowcol"]);   // Screenreader-Text nur in der Pfeilspalte
  await shots(tp, "3-lehrkraft-liste");
  await mains.nth(1).click();
  const det = tp.locator("#t-subs-body tr.details:visible");
  await expect(det.locator(".detbox:not(.older) > .dgroup")).toHaveText("Gruppenarbeit: MaxMu, LiMu, TimBe");
  // Partner- und Gruppenarbeit misst nie Tippzeiten – auch ohne Live-Verbindung an einem Gerät
  await expect(det.locator(".detbox:not(.older) > .dtt-sum")).toHaveText("Tippzeiten: ohne Messung (Partner- oder Gruppenarbeit).");
  await expect(det.locator(".detbox:not(.older) .tt-r, .detbox:not(.older) .tt-y, .detbox:not(.older) .tt-g")).toHaveCount(0);
  const older = det.locator("details.dolder");
  await expect(older.locator("summary")).toHaveText("1 älterer Erstversuch dieser Gruppe (in der Liste ausgeblendet)");
  await older.locator("summary").click();
  await expect(older.locator(".detbox.older .dgroup")).toHaveText("Gruppenarbeit: TimBe, LiMu, MaxMu");
  await expect(older.locator(".detbox.older .moodle-hint")).toHaveText("Eine frühere Bearbeitung derselben Gruppe (z. B. auf einem anderen Gerät): erste Fassung mit dem KI-Feedback. In der Liste ist sie ausgeblendet, weil diese Gruppe inzwischen abgegeben hat.");
  await shots(tp, "4-lehrkraft-details", [1280]);
  // „Diesen Eintrag löschen“ nennt alle Kürzel und löscht die ganze Gruppenabgabe samt dem ausgeblendeten Erstversuch
  await det.getByRole("button", { name: "Diesen Eintrag löschen" }).click();
  expect(await confirmDialog(tp, "Diesen Eintrag löschen?")).toMatch(/^Die Abgabe der Gruppe MaxMu, LiMu, TimBe \(Klasse 8b\) vom \d\d\.\d\d\.\d{4}, \d\d:\d\d wird endgültig aus der Datenbank gelöscht – mitsamt einem älteren, ausgeblendeten Erstversuch derselben Gruppe\. Alle anderen Einträge bleiben\. Das lässt sich nicht rückgängig machen\.$/);
  await expect(tp.locator("#t-subs-status")).toHaveText("2 Einträge gelöscht.");
  await expect(mains).toHaveCount(1);
  await expect(mains.nth(0).locator("td:not(.arrowcol)")).toHaveText(["Zo", "Eva", "07.07.", "8b"]);
  // aufräumen: das Blatt samt der Einzelabgabe löschen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

/* ---------- 2c Live-Gruppenarbeit ---------- */
const LIVE_HINT_WRITE = "Hier schreibt gerade jemand aus eurer Gruppe – du siehst den Text mitwachsen.";
const LIVE_ASK_TEXT_FB = "Die KI-Prüfungen gelten für eure ganze Gruppe: Zu jeder Aufgabe gibt es bis zu 5 (beim Lückentext 3) – egal, auf welchem Gerät ihr sie anfordert. Hol dir deshalb zuerst die Zusage aller Gruppenmitglieder.";
const LIVE_ASK_TEXT_SUB = "Abgeben kann eure Gruppe nur einmal – egal, auf welchem Gerät. Danach lässt sich auf keinem Gerät mehr etwas ändern. Hol dir deshalb zuerst die Zusage aller Gruppenmitglieder.";
const LIVE_SHORT = "Bei Partner- und Gruppenarbeit arbeitet ihr live zusammen: Was ihr schreibt, wird laufend verschlüsselt auf dem Server dieser Seite gespeichert, damit alle Geräte eurer Gruppe denselben Stand sehen. " +
  "Lesen und ändern kann ihn, wer den Code des Feibeitsblattes, euer Zugangswort und euren Zahlencode kennt – gebt beides nur an eure Gruppe weiter.";
const LIVE_INFO_TEXT = "Zeige das deinen Gruppenmitgliedern. Sie öffnen Feibeitsblatt, geben den Code des Feibeitsblattes ein, wählen „Partner- / Gruppenarbeit“ und dann „Ich schalte mich dazu“. " +
  "Zugangswort und Zahlencode stehen auch während der Arbeit oben in der Kopfzeile. Gebt beides nur an eure Gruppe weiter: Wer beides und den Code des Feibeitsblattes kennt, kann euren Stand lesen und ändern.";
const LIVE_GONE_SERVER = "Zu diesem Zugangswort und Zahlencode gibt es bei diesem Feibeitsblatt keine Gruppenarbeit (mehr). Prüft beides und den Code des Feibeitsblattes.";
const LD_SAVE = "Lade dir die Lösungen eurer Gruppe herunter und speichere sie in deinen Unterlagen zu unserem Unterricht.";
// LIVE_SHOTS_OUT=<Ordner> npm run test:e2e speichert Bildschirmfotos (Zugang, Dazuschalten, Schreibbereich mit Sperr-Hinweis, Abgabe-Ansicht; 375 und 1280 px)
const LIVE_SHOTS = process.env.LIVE_SHOTS_OUT || "";
// im ausführlichen Hinweis einer Gruppe steht nichts zur Tippzeit-Messung (das Wort „Widerspruch“ kommt dort bei anderen Rechten vor)
const NO_TT_ANY = /Tippzeit|Zeitmess|Schreibprozess|gemessen|\bmisst\b/i;
// Verbindung eines Geräts zum Raum unter Kontrolle des Tests (vor dem Verbinden einrichten): ctl.sock.close() trennt sie, ctl.block lässt
// neue Verbindungen sofort wieder enden, ctl.drop(nachricht) → true verschluckt eine Nachricht des Raums
async function liveWire(context) {
  const ctl = { sock: null, block: false, drop: null };
  await context.routeWebSocket(/\/api\/live\/ws/, (ws) => {
    if (ctl.block) { ws.close({ code: 4000, reason: "test" }); return; }
    const server = ws.connectToServer();
    ctl.sock = ws;
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => { if (ctl.drop && ctl.drop(m)) return; ws.send(m); });
  });
  return ctl;
}
const wsFrames = (page, log) => page.on("websocket", (ws) => { ws.on("framesent", (f) => log.push(String(f.payload))); });

test("2c Live-Gruppenarbeit: Gruppensprecher:in bekommt Zugangswort und Zahlencode → ein zweites Gerät schaltet sich dazu (falsche Eingaben: Meldung) → Tippen auf A kommt auf B an (Vorschau, Sperre mit Hinweis), gleichzeitig in einer anderen Aufgabe, Freigabe nach einer Pause; Tabelle und Foto; Verbindung weg und wieder da; KI-Feedback und Abgabe je nur einmal für die Gruppe – immer erst „Erst die Gruppe fragen“; die anderen Geräte sehen „Diese Gruppenarbeit wurde abgegeben“ mit den Lösungen als PDF (ohne Abgabe kein Knopf); Lehrkraft: ohne Messung (Live-Gruppenarbeit); ohne Live-Verbindung an einem Gerät", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  // eigenes Blatt: 1 Text (Auftrag), 2 Tabelle, 3 Text (Auftrag), 4 Foto – am Ende gelöscht
  const LTITLE = "Live-Gruppenarbeit – Gewissen";
  await tp.click("#t-new");
  await tp.fill("#b-title", LTITLE);
  await tp.click("#b-add"); await expect(tp.locator("#bq-4")).toBeFocused();
  await tp.fill("#bq-1", TASKS[0].text); await tp.fill("#bs-1", TASKS[0].solution);
  await tp.fill("#bq-2", "Tragt zwei Begriffe in die Tabelle ein.");
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "table"); await tp.fill("#bc-2", "Begriff; Erklärung"); await tp.fill("#br-2", "2");
  await tp.fill("#bq-3", TASKS[1].text); await tp.fill("#bs-3", TASKS[1].solution);
  await tp.fill("#bq-4", "Fotografiert euer Plakat."); await bEdit(tp, 4, "ans"); await tp.selectOption("#bt-4", "photo");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await ckFallback(tp);   // Notlösung (Mock) statt Claude
  // Checkliste bestätigen – ohne Punkte zur Tabelle (dort dann kein KI-Feedback), samt Lösungsteil
  await confirmChecklist(tp, { edit: () => tp.fill("#ck-2", "") });
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const NAMES = ["MaxMu", "LiMu"];
  const T1 = "Das Gewissen ist eine innere Instanz.", T1B = " Sie meldet sich bei Unrecht.", T3 = "Wir haben einmal geflunkert.", CELLS = ["Gewissen", "innere Stimme"];
  const shot = async (page, name) => shots(page, name, [375, 1280], LIVE_SHOTS);

  /* ---- Gerät A: Gruppensprecher:in ---- */
  const a = await openPage(browser);
  const A = a.page, aFrames = [];
  wsFrames(A, aFrames);
  await enterCode(A, shown);
  await expect(A.locator("#mode-group-d")).toHaveText("Ihr arbeitet zu zweit oder in einer Gruppe (bis zu 10 Personen) live zusammen – an einem oder an mehreren Geräten – und gebt gemeinsam ab.");
  await A.click("#mode-group");
  await expect(A.locator("#screen-live")).toHaveClass(/active/);
  await expect(A.locator("#live-h")).toHaveText("Partner- / Gruppenarbeit");
  await expect(A.locator("#lv-sheet small")).toHaveText("Code " + shown + " · 4 Aufgaben");
  await expect(A.locator("#live-host")).toBeFocused();
  await expect(A.getByRole("button", { name: "Ich bin Gruppensprecherin / Gruppensprecher", exact: true })).toHaveAttribute("id", "live-host");
  await expect(A.getByRole("button", { name: "Ich schalte mich dazu", exact: true })).toHaveAttribute("id", "live-join");
  await expect(A.locator("#live-host-d")).toHaveText("Du startest die Gruppenarbeit, trägst die Namenskürzel aller Gruppenmitglieder ein und bekommst ein Zugangswort und einen Zahlencode für deine Gruppe.");
  await expect(A.locator("#live-join-d")).toHaveText("Deine Gruppe arbeitet schon. Du brauchst das Zugangswort und den Zahlencode von eurer Gruppensprecherin oder eurem Gruppensprecher.");
  await expect(A.locator("#live-host")).toHaveAccessibleDescription("Du startest die Gruppenarbeit, trägst die Namenskürzel aller Gruppenmitglieder ein und bekommst ein Zugangswort und einen Zahlencode für deine Gruppe.");
  await shot(A, "1-sprecher-oder-dazuschalten");
  // zurück zur Auswahl (Fokus auf „Partner- / Gruppenarbeit“) und wieder hin; per Tastatur weiter
  await expect(A.locator("#lv-back")).toHaveText("← zurück zur Auswahl");
  await A.click("#lv-back");
  await expect(A.locator("#screen-mode")).toHaveClass(/active/);
  await expect(A.locator("#mode-group")).toBeFocused();
  await A.keyboard.press("Enter");
  await expect(A.locator("#screen-live")).toHaveClass(/active/);
  await expect(A.locator("#live-host")).toBeFocused();
  await A.keyboard.press("Enter");
  await expect(A.locator("#screen-person")).toHaveClass(/active/);
  await expect(A.locator("#person-h")).toHaveText("Eure Angaben");
  await expect(A.locator("#p-sub")).toHaveText("Bitte tragt eure Angaben ein. Danach bekommt ihr ein Zugangswort und einen Zahlencode für eure Gruppe.");
  await expect(A.locator("#p-btn")).toHaveText("Weiter");
  await expect(A.locator("#p-privacy-live")).toHaveText(LIVE_SHORT);
  expect(await A.locator("#p-privacy-short").textContent()).not.toMatch(NO_TT);   // Gruppen: keine Messung, kein Satz, kein Abschnitt, kein Schalter
  expect(await A.locator("#p-privacy").textContent()).not.toMatch(NO_TT_ANY);
  await expect(A.locator("#p-privfull .ttopt")).toHaveCount(0);
  // der Backlink führt zurück zu „Gruppensprecher:in oder dazuschalten“
  await A.click("#p-back");
  await expect(A.locator("#screen-live")).toHaveClass(/active/);
  await expect(A.locator("#live-host")).toBeFocused();
  await A.click("#live-host");
  await fillGroup(A, NAMES, "8b");
  await A.click("#p-btn");
  await expect(A.locator("#screen-liveinfo")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(A.locator("#li-h")).toHaveText("Euer Zugang zur Gruppenarbeit");
  await expect(A.locator("#li-h")).toBeFocused();
  const word = (await A.locator("#li-word").textContent()).trim(), num = (await A.locator("#li-num").textContent()).trim();
  expect(word).toMatch(/^[a-z]{4,9}$/);
  expect(num).toMatch(/^[1-9]\d{4}$/);
  await expect(A.locator("#li-code")).toHaveText(shown);
  await expect(A.locator("#li-text")).toHaveText(LIVE_INFO_TEXT);
  await expect(A.locator("#li-go")).toHaveText("Zum Feibeitsblatt");
  expect(await A.$eval("#li-word", (e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(34);   // groß und gut ablesbar
  await shot(A, "2-zugang");
  // an den Server gingen nur die abgeleitete Kennung und verschlüsselte Angaben – weder Zugangswort noch Zahlencode noch Kürzel
  const [create] = await a.calls((r) => r.path === "/api/live/create");
  expect(create.status).toBe(200);
  const cb = JSON.parse(create.reqBody);
  expect(Object.keys(cb).sort()).toEqual(["code", "meta", "room"]);
  expect(cb.code).toBe(code); expect(cb.room).toMatch(/^[0-9a-f]{64}$/); expect(cb.meta).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
  for (const w of [word, num, ...NAMES]) expect(create.reqBody).not.toContain(w);
  // dieselbe Ableitung wie im Smoke-Test (so prüft er den Server): Kennung des Raums und die Angaben der Gruppe
  const keys = await deriveLiveKeys(code, word, num);
  expect(cb.room).toBe(keys.room);
  const meta = await openLive(keys.key, cb.meta);
  expect(Object.keys(meta).sort()).toEqual(["attempt", "gruppe", "klasse", "v"]);
  expect([meta.v, meta.gruppe, meta.klasse]).toEqual([1, NAMES, "8b"]);
  expect(meta.attempt).toMatch(/^[0-9a-f]{16}$/);
  // „Weiterschreiben?“ merkt sich nur Zugangswort und Zahlencode (keine Kürzel)
  expect(await A.evaluate(() => { const d = JSON.parse(localStorage.getItem("feibeitsblatt:last")); return [Object.keys(d).sort(), d.live]; })).toEqual([["code", "live", "t", "title", "v"], { word, num }]);
  await A.keyboard.press("Tab");
  await expect(A.locator("#li-go")).toBeFocused();
  await A.keyboard.press("Enter");
  await expect(A.locator("#screen-editor")).toHaveClass(/active/);
  await expect(A.locator("#live-bar")).toBeVisible();
  await expect(A.locator("#live-word")).toHaveText(word);
  await expect(A.locator("#live-num")).toHaveText(num);
  await expect(A.locator("#live-bar .live-acc")).toHaveText("Zugangswort: " + word + " · Zahlencode: " + num);
  await expect(A.locator("#live-state")).toHaveText("Live verbunden · nur dieses Gerät");
  await expect(A.locator("#live-state")).toHaveAttribute("role", "status");
  await expect(A.locator("#who-lbl")).toHaveText("Gruppe");
  await expect(A.locator("#who-name")).toHaveText("MaxMu, LiMu · Klasse 8b");
  await expect(A.locator("#ed-pdf")).toHaveText("Stand als PDF-Datei sichern");
  await expect(A.locator("#ed-cancel")).toHaveText("Gruppenarbeit verlassen");
  await expect(A.locator("#draft-code")).toBeHidden();
  await expect(A.locator("#privacy-live")).toHaveText(LIVE_SHORT);
  await expect(A.locator("#privacy")).toContainText("Euer gemeinsamer Stand liegt nicht auf diesem Gerät, sondern verschlüsselt auf dem Server dieser Seite");
  await expect(A.locator("#privacy")).not.toContainText("Zwischenstand");
  expect(await A.locator("#privacy").textContent()).not.toMatch(NO_TT);
  await expect(A.locator("#privfull-ed .ttopt")).toHaveCount(0);
  await expect(A.locator("#privfull-ed")).toContainText("Zugangswort und Zahlencode erhält der Server nie.");
  await expect(A.locator(".fbtbtn")).toHaveCount(2);   // Aufgaben 1 und 3 mit Vorschlägen für die Checkliste

  /* ---- Gerät B: schaltet sich dazu ---- */
  const b = await openPage(browser);
  const B = b.page, wire = await liveWire(b.context);
  await B.reload();   // die Steuerung der Verbindung gilt für Seiten, die danach laden
  await enterCode(B, shown);
  await B.click("#mode-group");
  await B.click("#live-join");
  await expect(B.locator("#screen-livejoin")).toHaveClass(/active/);
  await expect(B.locator("#lj-h")).toHaveText("Zur Gruppenarbeit dazuschalten");
  await expect(B.locator("#lj-word")).toBeFocused();
  expect(await B.$eval("#lj-word", (e) => [e.labels[0].textContent, e.getAttribute("autocapitalize"), e.autocomplete, e.spellcheck])).toEqual(["Zugangswort", "none", "off", false]);
  expect(await B.$eval("#lj-num", (e) => [e.labels[0].textContent, e.inputMode, e.maxLength, e.autocomplete])).toEqual(["Zahlencode", "numeric", 5, "off"]);
  await expect(B.locator("#lj-err")).toHaveAttribute("role", "alert");
  await expect(B.locator("#lj-go")).toHaveText("Zum Feibeitsblatt");
  await expect(B.locator("#lj-privacy-live")).toHaveText(LIVE_SHORT);
  await expect(B.locator("#lj-privacy-short")).toContainText("Auf dem Server werden eure Angaben und Antworten nur verschlüsselt gespeichert");
  expect(await B.locator("#lj-privacy-short").textContent()).not.toMatch(NO_TT);
  expect(await B.locator("#lj-privacy").textContent()).not.toMatch(NO_TT_ANY);
  await B.locator("#lj-privfull summary").click();
  await expect(B.locator("#lj-privfull")).toContainText("die Kürzel trägt die Gruppensprecherin oder der Gruppensprecher für alle ein");
  await expect(B.locator("#lj-privfull")).toContainText("dieser Speicher liegt in der EU");
  await expect(B.locator("#lj-privfull")).toContainText("30 Tage nach der letzten Änderung gelöscht");
  expect(await B.locator("#lj-privfull").textContent()).not.toMatch(/Server in der EU/);
  await B.locator("#lj-privfull summary").click();
  await shot(B, "3-dazuschalten");
  // leer, Zahlencode zu kurz, falsches Zugangswort (Meldung des Servers) – erst dann richtig (Großbuchstaben und Leerzeichen sind egal)
  await B.click("#lj-go");
  await expect(B.locator("#lj-err")).toHaveText("Bitte gib das Zugangswort deiner Gruppe ein.");
  await expect(B.locator("#lj-word")).toBeFocused(); await expect(B.locator("#lj-word")).toHaveClass(/invalid/);
  await B.fill("#lj-word", word);
  await B.press("#lj-word", "Enter");
  await expect(B.locator("#lj-num")).toBeFocused();
  await B.fill("#lj-num", "123");
  await B.press("#lj-num", "Enter");
  await expect(B.locator("#lj-err")).toHaveText("Bitte gib den Zahlencode deiner Gruppe ein – er hat genau 5 Ziffern.");
  await expect(B.locator("#lj-num")).toBeFocused(); await expect(B.locator("#lj-num")).toHaveClass(/invalid/);
  await B.fill("#lj-word", word === "falke" ? "adler" : "falke");
  await B.fill("#lj-num", num);
  await B.click("#lj-go");
  await expect(B.locator("#lj-err")).toHaveText(LIVE_GONE_SERVER);
  await expect(B.locator("#screen-livejoin")).toHaveClass(/active/);
  await B.fill("#lj-word", " " + word.toUpperCase() + " ");
  await B.press("#lj-num", "Enter");
  await expect(B.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(B.locator("#live-bar .live-acc")).toHaveText("Zugangswort: " + word + " · Zahlencode: " + num);
  await expect(B.locator("#who-name")).toHaveText("MaxMu, LiMu · Klasse 8b");   // aus den verschlüsselten Angaben des Raums
  await expect(B.locator("#live-state")).toHaveText("Live verbunden · 2 Geräte");
  await expect(A.locator("#live-state")).toHaveText("Live verbunden · 2 Geräte");
  const joins = await b.calls((r) => r.path === "/api/live/join");
  expect(joins.map((r) => r.status)).toEqual([404, 200]);
  for (const j of joins) { expect(Object.keys(JSON.parse(j.reqBody)).sort()).toEqual(["code", "room"]); expect(j.reqBody).not.toContain(word); expect(j.reqBody).not.toContain(num); }

  /* ---- A tippt → B sieht den Text mitwachsen, das Feld ist gesperrt, der Hinweis steht darunter ---- */
  await A.click("#a-1");
  await A.keyboard.type(T1.slice(0, 20), { delay: 60 });
  await expect(B.locator("#lh-1")).toHaveText(LIVE_HINT_WRITE);   // schon mit der ersten Vorschau
  await expect(B.locator("#lh-1")).toHaveAttribute("role", "status");
  await expect(B.locator("#t-1")).toHaveClass(/live-locked/);
  expect(await B.$eval("#a-1", (e) => e.readOnly)).toBe(true);
  // B schreibt währenddessen in einer anderen Aufgabe – beide gleichzeitig
  await B.click("#a-3");
  await B.keyboard.type(T3.slice(0, 10), { delay: 60 });
  await A.click("#a-1"); await A.keyboard.press("Control+End");
  await A.keyboard.type(T1.slice(20), { delay: 60 });
  await B.keyboard.type(T3.slice(10), { delay: 60 });
  await expect(B.locator("#a-1")).toHaveValue(T1);
  await expect(A.locator("#a-3")).toHaveValue(T3);
  expect(await A.inputValue("#a-1")).toBe(T1);   // der Schreibende wird nie überschrieben
  expect(await B.inputValue("#a-3")).toBe(T3);
  await shot(B, "4-schreibbereich-gesperrt");
  // nach einer Pause sind beide Aufgaben wieder frei („Live gespeichert“), der Hinweis ist weg
  await expect(B.locator("#lh-1")).toHaveText("", { timeout: 15_000 });
  expect(await B.$eval("#a-1", (e) => e.readOnly)).toBe(false);
  await expect(B.locator("#t-1")).not.toHaveClass(/live-locked/);
  await expect(A.locator("#lh-3")).toHaveText("", { timeout: 15_000 });
  await expect(A.locator("#save-state")).toHaveText("Live gespeichert");
  await expect(B.locator("#save-state")).toHaveText("Live gespeichert");
  // sparsamer Takt: für die 37 Zeichen von A nur wenige Vorschauen und Speicherungen, kein Wert im Klartext
  const sentA = aFrames.filter((f) => f !== "ping").map((f) => JSON.parse(f));
  expect(sentA.filter((m) => m.t === "pv").length).toBeLessThanOrEqual(8);
  expect(sentA.filter((m) => m.t === "set").length).toBeLessThanOrEqual(4);
  expect(sentA.filter((m) => m.t === "unlock").length).toBeGreaterThanOrEqual(1);
  expect(aFrames.join("\n")).not.toContain("Gewissen");
  for (const m of sentA.filter((x) => x.t === "set" || x.t === "pv")) expect(m.v).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
  // B übernimmt Aufgabe 1 und schreibt weiter; A sieht es
  await typeAt(B, "#a-1", T1B, { delay: 30 });
  await expect(A.locator("#a-1")).toHaveValue(T1 + T1B);
  await expect(A.locator("#lh-1")).toHaveText(LIVE_HINT_WRITE);
  // Feld verlassen → sofort gespeichert und frei
  await B.click("#sheet-title");
  await expect(A.locator("#lh-1")).toHaveText("", { timeout: 10_000 });

  /* ---- Tabelle (ein Feld) und Foto ---- */
  await A.locator("#a-2 textarea.tcell:not(.measure)").nth(0).click(); await A.keyboard.type(CELLS[0], { delay: 30 });
  await A.keyboard.press("Tab"); await A.keyboard.type(CELLS[1], { delay: 30 });
  await expect(B.locator("#a-2 textarea.tcell:not(.measure)").nth(1)).toHaveValue(CELLS[1]);
  await expect(B.locator("#a-2 textarea.tcell:not(.measure)").nth(0)).toHaveValue(CELLS[0]);
  expect(await B.locator("#a-2 textarea.tcell:not(.measure)").evaluateAll((l) => l.every((c) => c.readOnly))).toBe(true);   // die ganze Tabelle ist ein Feld
  await expect(B.locator("#lh-2")).toHaveText(LIVE_HINT_WRITE);
  await B.locator("#a-4 input.photo-file").nth(1).setInputFiles({ name: "plakat.png", mimeType: "image/png", buffer: makePng(800, 600, [200, 120, 40]) });
  await expect(B.locator("#a-4 .photo-stat")).toHaveText("Foto übernommen.");
  await expect(A.locator("#a-4 .photo-view img")).toHaveAttribute("src", /^data:image\/jpeg;base64,\/9j\//, { timeout: 15_000 });
  expect(await A.getAttribute("#a-4 .photo-view img", "src")).toBe(await B.getAttribute("#a-4 .photo-view img", "src"));   // dasselbe Foto
  await expect(A.locator("#a-4 .photo-meta")).toHaveText(/^800 × 600 Pixel · \d+ KB$/);
  await expect(B.locator("#lh-2")).toHaveText("", { timeout: 15_000 });

  const A1 = T1 + T1B, A3 = T3 + " Danach ging es uns schlecht.", A2 = "Begriff | Erklärung\n" + CELLS[0] + " | " + CELLS[1];

  /* ---- „Stand als PDF-Datei sichern“: lesbar, Zugangswort und Zahlencode rot ganz oben, kein eingebetteter Datensatz, nichts an /api/draft ---- */
  const [ldl] = await Promise.all([A.waitForEvent("download"), A.click("#ed-pdf")]);
  expect(ldl.suggestedFilename()).toMatch(new RegExp("^Feibeitsblatt-Gruppenarbeit-" + shown + "-\\d{4}-\\d\\d-\\d\\d_\\d\\d-\\d\\d\\.pdf$"));
  const lpdf = await readFile(await ldl.path()), ltext = pdfShownText(lpdf);
  expect(ltext.indexOf("Zugangswort: " + word + " · Zahlencode: " + num + " (Code des Feibeitsblattes: " + shown + ")")).toBe(0);
  expect(pdfTextOps(lpdf.toString("latin1"))[0]).toMatchObject({ color: "0.75 0.1 0.1", bold: true });
  expect(ltext).toContain("Gruppe: MaxMu, LiMu · Klasse 8b · Stand: ");
  expect(ltext).toContain(A1); expect(ltext).toContain(CELLS[0] + " | " + CELLS[1]);
  expect(lpdf.includes("/DCTDecode")).toBe(true);
  expect(lpdf.includes("/FbDraft")).toBe(false); expect(lpdf.includes("/EmbeddedFile")).toBe(false);
  expect(lpdf.includes("/FbLive 1")).toBe(true);
  { // als Zwischenstand hochgeladen: eigener Hinweis, wie man sich dazuschaltet (statt „kein Zwischenstand“)
    const up = await openPage(browser);
    await up.page.setInputFiles("#start-pdf-file", { name: "gruppe.pdf", mimeType: "application/pdf", buffer: lpdf });
    await expect(up.page.locator("#start-err")).toHaveText(/^Diese PDF-Datei ist ein Stand einer Live-Gruppenarbeit – sie enthält keinen Zwischenstand zum Hochladen\. .*„Ich schalte mich dazu“/);
    await closePage(up);
  }
  await expect(A.locator("#save-state")).toHaveText("Stand als PDF-Datei gesichert");
  expect((await a.calls((r) => r.path.startsWith("/api/draft"))).length).toBe(0);
  expect(await A.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("feibeitsblatt:draft:")).length)).toBe(0);   // kein Zwischenstand auf dem Gerät

  /* ---- KI-Feedback: immer erst „Erst die Gruppe fragen“, dann der bisherige Dialog; die Prüfungen je Aufgabe teilt sich die ganze Gruppe ---- */
  await mockReset();
  // B erfährt von der Prüfung zu Aufgabe 1 zunächst nichts (die Nachricht des Raums geht im Test verloren) – so prüft B dieselbe Aufgabe
  // selbst; danach führt der Raum beide Prüfungen zusammen (beide Geräte: „Prüfung 2 von 5“)
  wire.drop = (m) => typeof m === "string" && m.startsWith('{"t":"set","k":"f0"');
  await A.click("#fbt-btn-1");
  await expect(A.locator("#dlg-cancel")).toBeFocused();
  await expect(A.locator("#dlg-ok")).toHaveText("Alle sind einverstanden");
  await expect(A.locator("#dlg-cancel")).toHaveText("Noch nicht");
  expect(await confirmDialog(A, "Erst die Gruppe fragen", false)).toBe(LIVE_ASK_TEXT_FB);
  await expect(A.locator("#dlg.open")).toHaveCount(0);   // „Noch nicht“: kein weiterer Dialog, nichts gesendet
  expect((await a.calls((r) => r.path === "/api/feedback")).length).toBe(0);
  await A.click("#fbt-btn-1");
  await confirmDialog(A, "Erst die Gruppe fragen", true, { then: "KI-Feedback zu Aufgabe 1 anfordern?" });
  expect(await confirmDialog(A, "KI-Feedback zu Aufgabe 1 anfordern?")).toContain("Zu jeder Aufgabe kannst du dir bis zu 5-mal ein KI-Feedback holen");
  await expect(A.locator("#fb-1")).toBeVisible({ timeout: 60_000 });
  expect(await mockCount("check")).toBe(1);
  expect((await checkOf(A, 1)).head).toBe("Checkliste deiner Lehrkraft – Prüfung 1 von 5");
  await expect(B.locator("#fb-1")).toBeHidden();
  await B.click("#fbt-btn-1");
  await confirmDialog(B, "Erst die Gruppe fragen", true, { then: "KI-Feedback zu Aufgabe 1 anfordern?" });
  await confirmDialog(B, "KI-Feedback zu Aufgabe 1 anfordern?");
  await expect(B.locator("#fb-1 .ck-head")).toHaveText("Checkliste deiner Lehrkraft – Prüfung 2 von 5", { timeout: 60_000 });
  await expect(A.locator("#fb-1 .ck-head")).toHaveText("Checkliste deiner Lehrkraft – Prüfung 2 von 5", { timeout: 15_000 });
  expect(await mockCount("check")).toBe(2);

  /* ---- Verbindung von B weg: Felder und Knöpfe gesperrt; wieder da: der Stand des Raums ist da (auch das KI-Feedback) ---- */
  wire.drop = null; wire.block = true;
  await wire.sock.close({ code: 4001, reason: "test" });
  await expect(B.locator("#live-state")).toHaveText("Verbindung unterbrochen – wird wiederhergestellt …", { timeout: 15_000 });
  await expect(B.locator("#save-state")).toHaveText("nicht verbunden");
  expect(await B.$eval("#a-1", (e) => e.readOnly)).toBe(true);
  expect(await B.locator("#a-2 textarea.tcell:not(.measure)").evaluateAll((l) => l.every((c) => c.readOnly))).toBe(true);
  await expect(B.locator("#fb-btn")).toBeDisabled();
  await expect(B.locator("#submit-btn")).toBeDisabled();
  await expect(A.locator("#live-state")).toHaveText("Live verbunden · nur dieses Gerät");
  await typeAt(A, "#a-3", " Danach ging es uns schlecht.", { delay: 20 });
  wire.block = false;
  await expect(B.locator("#live-state")).toHaveText("Live verbunden · 2 Geräte", { timeout: 40_000 });
  await expect(B.locator("#a-3")).toHaveValue(A3);
  await expect(B.locator("#lh-3")).toHaveText("", { timeout: 15_000 });
  expect(await B.$eval("#a-1", (e) => e.readOnly)).toBe(false);
  await expect(B.locator("#submit-btn")).toBeEnabled();
  // B: Box sichtbar, beide Geräte zeigen dasselbe; noch drei Prüfungen zu Aufgabe 1
  await expect(B.locator("#fb-1")).toBeVisible({ timeout: 15_000 });
  await expect(B.locator("#fbt-st-1")).toHaveText("");
  expect(await checkOf(B, 1)).toEqual(await checkOf(A, 1));
  await expect(B.locator("#fbt-btn-1")).toHaveText(ckBtnText(2, 3));
  await expect(A.locator("#fbt-btn-1")).toHaveText(ckBtnText(2, 3));
  await expect(B.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  const fbA = JSON.parse((await a.calls((r) => r.path === "/api/feedback"))[0].reqBody);
  expect(fbA.only).toEqual([1]); expect(fbA.answers).toEqual([A1, "", "", ""]); expect(fbA.tries).toEqual([1, 0, 0, 0]);
  // Erstversuch der Gruppe (gemeinsame Kennung): vom Gerät, das das Feedback bekommen hat
  await expect.poll(async () => (await a.calls((r) => r.path === "/api/submit" && r.status === 200)).length, { timeout: 30_000 }).toBe(1);
  const priv = await teacherPriv();
  let rows = await subRowsOf(code, meta.attempt);
  expect(rows.map((r) => r.stage)).toEqual(["first"]);
  const first = await openEnvelope(priv, JSON.parse(rows[0].envelope));
  expect(first.person).toEqual({ gruppe: NAMES, klasse: "8b" });
  expect(first.typing).toEqual({ v: 1, omitted: "live" });
  expect(first.answers.map((x) => x.first)).toEqual([A1, null, null, null]);
  // B fordert über den Button unten die übrige Aufgabe an (wieder beide Fenster) – Aufgabe 1 ist seit der Prüfung unverändert und geht nicht mit
  await B.click("#fb-btn");
  await confirmDialog(B, "Erst die Gruppe fragen", true, { then: "KI-Feedback zu Aufgabe 3 anfordern?" });
  expect(await confirmDialog(B, "KI-Feedback zu Aufgabe 3 anfordern?")).toMatch(/^Aufgabe 1 geht diesmal nicht mit \(noch leer oder seit dem letzten KI-Feedback unverändert\)\.\n/);
  await expect(B.locator("#fb-3")).toBeVisible({ timeout: 60_000 });
  await expect(A.locator("#fb-3")).toBeVisible({ timeout: 15_000 });
  await expect(A.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  expect(await mockCount("check")).toBe(3);
  const prompts = (await mockRequests("check")).map((r) => JSON.stringify(r.messages));
  expect(prompts[0]).toContain(A1); expect(prompts[0]).not.toContain(T3);
  expect(prompts[1]).toContain(A1); expect(prompts[1]).not.toContain(T3);
  expect(prompts[2]).toContain(T3); expect(prompts[2]).not.toContain(A1);
  for (const pr of prompts) for (const w of [...NAMES, "Klasse 8b", "Zugangswort", "Zahlencode"]) expect(pr).not.toContain(w);
  // der Erstversuch wurde ersetzt (dieselbe Zeile, jetzt mit beiden Aufgaben)
  await expect.poll(async () => { const r = await subRowsOf(code, meta.attempt); return r.length === 1 ? (await openEnvelope(priv, JSON.parse(r[0].envelope))).answers.map((x) => x.first) : null; }, { timeout: 30_000 }).toEqual([A1, null, A3, null]);

  /* ---- Abgabe durch B: erst „Erst die Gruppe fragen“, dann der bisherige Dialog; A sieht die Abgabe-Ansicht mit den Lösungen ---- */
  await typeAt(A, "#a-1", " Überarbeitet.", { delay: 20 });
  await expect(B.locator("#a-1")).toHaveValue(A1 + " Überarbeitet.");
  await expect(B.locator("#lh-1")).toHaveText("", { timeout: 15_000 });
  await B.click("#submit-btn");
  expect(await confirmDialog(B, "Erst die Gruppe fragen", false)).toBe(LIVE_ASK_TEXT_SUB);
  await expect(B.locator("#screen-editor")).toHaveClass(/active/);
  await B.click("#submit-btn");
  await confirmDialog(B, "Erst die Gruppe fragen", true, { then: "Jetzt abgeben?" });
  // die Lösungen der Lehrkraft für B hält der Test kurz an: so lange sagt die Abgabe-Ansicht der anderen, dass sie noch vorbereitet werden
  let letSol; const solHeld = new Promise((r) => { letSol = r; });
  await B.route("**/api/solution", async (route) => { await solHeld; await route.continue(); });
  expect(await confirmDialog(B, "Jetzt abgeben?", true, { check: "none" })).toBe(SUBMIT_DLG_FB);
  await expect(B.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(B.locator("#done-group")).toHaveText(`Die anderen Mitglieder deiner Gruppe können die Lösungen selbst herunterladen: Sie öffnen die Gruppenarbeit mit dem Code des Feibeitsblattes, dem Zugangswort „${word}“ und dem Zahlencode ${num}.`);
  await expect(A.locator("#screen-livedone")).toHaveClass(/active/, { timeout: 15_000 });
  await expect(A.locator("#ld-h")).toHaveText("Diese Gruppenarbeit wurde abgegeben");
  await expect(A.locator("#ld-h")).toBeFocused();
  await expect(A.locator("#ld-sub")).toHaveText(/^Ein Mitglied eurer Gruppe hat das Feibeitsblatt am \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr abgegeben\. Ändern lässt sich nichts mehr\.$/);
  await expect(A.locator("#ld-pdf")).toBeVisible();
  await expect(A.locator("#ld-pdf")).toHaveText("Abgegebene Lösungen als PDF-Datei herunterladen");
  // fett direkt über dem Knopf: herunterladen und speichern (Wunsch der Lehrkraft vom 07.12.2026)
  await expect(A.locator("#ld-save")).toHaveText(LD_SAVE);
  await expect(A.locator("#ld-save")).toBeVisible();
  expect(await A.evaluate(() => document.getElementById("ld-save").nextElementSibling.id)).toBe("ld-pdf");
  await expect(A.locator("#ld-pdf")).toHaveAttribute("aria-describedby", "ld-save ld-pdf-note");
  await expect(A.locator("#ld-pdf-note")).toHaveText("Es ist möglich, dass du mit diesen Aufgaben für die Klausur / Klassenarbeit relevante Inhalte erlernt hast.");
  await expect(A.locator("#ld-none")).toBeHidden();
  await expect(A.locator("#ld-wait-text")).toHaveText("Die Lösungen werden gerade vorbereitet – sie stehen in der PDF-Datei, sobald dieser Hinweis verschwindet.");
  await expect(A.locator("#ld-wait-text")).toHaveAttribute("role", "status");
  // die Lösungen kommen beim abgebenden Gerät an und werden für die PDF der anderen nachgereicht
  letSol();
  await expect(B.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  await expect(A.locator("#ld-wait")).toBeHidden({ timeout: 30_000 });
  await shot(A, "5-abgegeben");
  const [adl] = await Promise.all([A.waitForEvent("download"), A.click("#ld-pdf")]);
  expect(adl.suggestedFilename()).toMatch(new RegExp("^Feibeitsblatt-Loesungen-" + shown + "-\\d{4}-\\d\\d-\\d\\d\\.pdf$"));
  const apdf = await readFile(await adl.path()), atext = pdfShownText(apdf);
  expect(atext).toMatch(/Gruppe: MaxMu, LiMu · Klasse 8b · abgegeben am \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr · Code /);
  expect(atext).toContain(A1 + " Überarbeitet."); expect(atext).toContain(A3); expect(atext).toContain(CELLS[0] + " | " + CELLS[1]);
  expect(atext).toContain("Musterlösung der Mock-KI zu Aufgabe 1.");   // der Lösungsteil der Lehrkraft
  expect(atext).toContain(SOL_CK_HEAD);
  expect(apdf.includes("/DCTDecode")).toBe(true);   // das Foto steht mit darin
  await expect(A.locator("#ld-status")).toHaveText("Die PDF-Datei wird heruntergeladen – speichere sie in deinen Unterlagen.");
  // dieselbe Datei wie beim abgebenden Gerät (gleicher Text)
  const [bdl] = await Promise.all([B.waitForEvent("download"), B.click("#done-pdf")]);
  expect(pdfShownText(await readFile(await bdl.path()))).toBe(atext);
  // D1: genau eine Abgabe der Gruppe (der Erstversuch wurde ersetzt), ohne Tippzeit-Werte; mit dem Holen der Lösungen abgeschlossen
  rows = await subRowsOf(code, meta.attempt);
  expect(rows.map((r) => r.stage)).toEqual(["final"]);
  expect((await d1Query(`SELECT COUNT(*) AS n FROM submissions WHERE sheet_code='${code}'`))[0].n).toBe(1);
  const fin = await openEnvelope(priv, JSON.parse(rows[0].envelope));
  expect(fin.person).toEqual({ gruppe: NAMES, klasse: "8b" });
  expect(fin.typing).toEqual({ v: 1, omitted: "live" });
  expect(fin.answers.map((x) => x.final)).toEqual([A1 + " Überarbeitet.", A2, A3, "[Foto]"]);
  expect(fin.answers.map((x) => x.first)).toEqual([A1, A2, A3, "[Foto]"]);
  expect(fin.answers[3].photo).toMatch(/^data:image\/jpeg;base64,\/9j\//);
  expect(fin.feedback.map((f) => (f ? f.checks.length : 0))).toEqual([2, 0, 1, 0]);   // die zusammengeführten Prüfungen beider Geräte
  expect(rows[0].final_at).toBeGreaterThan(0);
  expect(rows[0].final_env).toBeNull();
  // weder im Speicher des Raums noch in der Datenbank steht etwas davon im Klartext
  const scan = await scanState([A1.slice(0, 30), T3, CELLS[1], word + "|" + num, "MaxMu"]);
  expect(Object.values(scan.count).every((n) => n === 0), JSON.stringify(scan.count)).toBe(true);
  // A: „Neues Feibeitsblatt öffnen“ → Startseite, Zugangswort und Zahlencode sind von diesem Gerät entfernt
  await A.click("#ld-home");
  await expect(A.locator("#screen-start")).toHaveClass(/active/);
  await expect(A.locator("#resume-box")).toBeHidden();
  expect(await A.evaluate(() => localStorage.getItem("feibeitsblatt:last"))).toBeNull();
  await closePage(a);
  await closePage(b);

  /* ---- ein drittes Gerät öffnet später mit Zugangswort und Zahlencode: abgegeben, Lösungen als PDF ---- */
  const c = await openPage(browser);
  const C = c.page;
  await enterCode(C, shown);
  await joinGroup(C, word, num);
  await expect(C.locator("#screen-livedone")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(C.locator("#ld-h")).toHaveText("Diese Gruppenarbeit wurde abgegeben");
  await expect(C.locator("#ld-sub")).toHaveText(/^Ein Mitglied eurer Gruppe hat das Feibeitsblatt am \d\d\.\d\d\.\d{4} um \d\d:\d\d Uhr abgegeben\. Ändern lässt sich nichts mehr\.$/);
  await expect(C.locator("#ld-save")).toHaveText(LD_SAVE);
  await expect(C.locator("#ld-pdf")).toBeVisible();
  await expect(C.locator("#ld-wait")).toBeHidden();
  // nichts zu bearbeiten: kein Schreibbereich, kein Antwortfeld
  await expect(C.locator("#screen-editor")).not.toHaveClass(/active/);
  await expect(C.locator("#tasks textarea.answer:visible")).toHaveCount(0);
  const [cdl] = await Promise.all([C.waitForEvent("download"), C.click("#ld-pdf")]);
  expect(pdfShownText(await readFile(await cdl.path()))).toBe(atext);
  // nach dem Neuladen: „Weiterarbeiten an eurer Gruppenarbeit …?“ führt ohne erneute Eingabe wieder dorthin
  await C.reload();
  await expect(C.locator("#resume-box")).toBeVisible();
  await expect(C.locator("#resume-text")).toHaveText(`Weiterarbeiten an eurer Gruppenarbeit zu „${LTITLE}“? (Zugangswort ${word}, Zahlencode ${num})`);
  await expect(C.locator("#resume-btn")).toHaveText("Weiterarbeiten");
  await expect(C.locator("#resume-del")).toHaveText("Nein, Zugangswort und Zahlencode von diesem Gerät entfernen");
  await C.click("#resume-btn");
  await expect(C.locator("#screen-livedone")).toHaveClass(/active/, { timeout: 30_000 });

  /* ---- Lehrkraft: eine Gruppenzeile, „ohne Messung (Live-Gruppenarbeit)“; sie löscht den Eintrag ---- */
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  const mains = tp.locator("#t-subs-body tr.main");
  await expect(mains).toHaveCount(1);
  await expect(mains.nth(0).locator("td:not(.arrowcol)")).toHaveText(["MaxMu, LiMu Gruppe (2)", "–", "8b"]);
  await mains.nth(0).click();
  const det = tp.locator("#t-subs-body tr.details:visible");
  await expect(det.locator(".dtt-sum")).toHaveText("Tippzeiten: ohne Messung (Live-Gruppenarbeit).");
  await expect(det.locator(".dtt")).toHaveCount(0);
  await expect(det.locator(".tt-r, .tt-y, .tt-g")).toHaveCount(0);
  await expect(det).toContainText("KI-Feedback: 2 von 5 Prüfungen");
  await expect(tp.locator("#t-tt-hint")).toContainText("Bei Partner- und Gruppenarbeit wird nicht gemessen");
  await det.getByRole("button", { name: "Diesen Eintrag löschen" }).click();
  await confirmDialog(tp, "Diesen Eintrag löschen?");
  await expect(tp.locator("#t-subs-status")).toHaveText("1 Eintrag gelöscht.");
  // beim nächsten Öffnen erkennt der Raum das sofort: weiter „abgegeben“, aber kein Knopf mehr
  await C.reload();
  await C.click("#resume-btn");
  await expect(C.locator("#screen-livedone")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(C.locator("#ld-pdf")).toBeHidden();
  await expect(C.locator("#ld-save")).toBeHidden();
  await expect(C.locator("#ld-none")).toHaveText("Die Abgabe wurde inzwischen gelöscht – die Lösungen lassen sich hier nicht mehr herunterladen.");
  await expect(C.locator("#ld-none")).toHaveAttribute("role", "status");
  await shot(C, "6-abgegeben-geloescht");
  await C.click("#ld-home");
  await expect(C.locator("#screen-start")).toHaveClass(/active/);
  // „Weiterarbeiten“ mit einem Zugang, den es nicht mehr gibt: Meldung des Servers, der Eintrag verschwindet
  await C.evaluate(([code, t]) => localStorage.setItem("feibeitsblatt:last", JSON.stringify({ v: 1, t: Date.now(), code, title: t, live: { word: "zebra", num: "12345" } })), [code, LTITLE]);
  await C.reload();
  await expect(C.locator("#resume-text")).toHaveText(`Weiterarbeiten an eurer Gruppenarbeit zu „${LTITLE}“? (Zugangswort zebra, Zahlencode 12345)`);
  await C.click("#resume-btn");
  await expect(C.locator("#start-err")).toHaveText(LIVE_GONE_SERVER);
  await expect(C.locator("#resume-box")).toBeHidden();
  expect(await C.evaluate(() => localStorage.getItem("feibeitsblatt:last"))).toBeNull();
  await closePage(c);

  /* ---- Rückfall: die Live-Verbindung lässt sich nicht einrichten → Meldung, „Erneut versuchen“, „Ohne Live-Verbindung an diesem Gerät arbeiten“ ---- */
  const d = await openPage(browser);
  const D = d.page;
  await liveUnavailable(d.context);
  await enterCode(D, shown);
  await chooseGroupHost(D);
  await fillGroup(D, ["EvaZo", "TimBe"], "8c");
  await D.click("#p-btn");
  await expect(D.locator("#p-err")).toHaveText(LIVE_SETUP_FAIL + " " + LIVE_OFF_MSG);
  await expect(D.locator("#p-live-fail")).toBeVisible();
  await expect(D.locator("#p-live-hint")).toHaveText("Ohne Live-Verbindung arbeitet ihr gemeinsam an diesem einen Gerät: Nur dieses Gerät hat dann euren Stand – dazuschalten kann sich niemand.");
  await expect(D.locator("#p-live-fail button")).toHaveText(["Erneut versuchen", "Ohne Live-Verbindung an diesem Gerät arbeiten"]);
  await D.click("#p-live-retry");
  await expect(D.locator("#p-err")).toHaveText(LIVE_SETUP_FAIL + " " + LIVE_OFF_MSG);
  expect((await d.calls((r) => r.path === "/api/live/create")).length).toBe(2);
  await D.click("#p-live-local");
  await expect(D.locator("#screen-editor")).toHaveClass(/active/);
  await expect(D.locator("#live-bar")).toBeHidden();
  await expect(D.locator("#who-name")).toHaveText("EvaZo, TimBe · Klasse 8c");
  await expect(D.locator("#ed-pdf")).toHaveText("Zwischenstand sichern (online und als PDF-Datei)");
  await expect(D.locator("#ed-cancel")).toHaveText("Abbrechen und Zwischenstand von diesem Gerät löschen");
  await expect(D.locator("#privacy-live")).toBeHidden();
  await expect(D.locator("#privacy")).toContainText("Dein Zwischenstand liegt bis zur Abgabe nur auf diesem Gerät");
  expect(await D.locator("#privacy").textContent()).not.toMatch(NO_TT);   // auch ohne Live-Verbindung: Gruppen messen keine Tippzeiten
  await typeAt(D, "#a-1", "Nur an diesem Gerät.", { delay: 20 });
  await expect(D.locator("#save-state")).toHaveText("Zwischenstand auf diesem Gerät gespeichert");
  expect(await D.$eval("#a-1", (e) => [e.value.length, e._tt])).toEqual([20, null]);   // nichts gemessen
  await D.click("#ed-cancel");
  await confirmDialog(D, "Zwischenstand löschen?");
  await closePage(d);

  // aufräumen: das Blatt löschen – der Raum der Gruppe verschwindet mit ihm
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  expect((await request.post("/api/live/join", { data: { code, room: keys.room } })).status()).toBe(404);
  await closePage(t);
});

/* ---------- 2d Live-Gruppenarbeit ohne Gruppensprecher:in (Frage der Lehrkraft vom 09.12.2026) ----------
   Der gemeinsame Stand liegt verschlüsselt im Raum auf dem Server: Wer den Code des Blattes, das Zugangswort und den Zahlencode kennt, kann ihn
   lesen und live bearbeiten – auch wenn die Gruppensprecherin bzw. der Gruppensprecher die Seite längst geschlossen hat. */
test("2d Live-Gruppenarbeit ohne Gruppensprecher:in: Sprecher:in schreibt und schließt die Seite → zwei Geräte schalten sich nur mit Code, Zugangswort und Zahlencode dazu, sehen den gespeicherten Stand und bearbeiten ihn gemeinsam live (Vorschau, Sperre, Freigabe); Neuladen und ein späteres Gerät sehen alles", async ({ browser }) => {
  test.setTimeout(240_000);
  // eigenes Blatt (zwei Textaufgaben, ohne KI-Feedback) – am Ende gelöscht
  const t = await openPage(browser), tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Live ohne Sprecher");
  await tp.fill("#bq-1", "Was ist ein Gewissen?");
  await tp.fill("#bq-2", "Nenne ein Beispiel aus eurem Alltag.");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown = (await tp.locator("#b-res-code").textContent()).trim();
  const A1 = "Das Gewissen ist eine innere Stimme.", B1 = " Es meldet sich, wenn wir Unrecht tun.", B2 = "Ich habe eine Fundsache abgegeben.", C2 = " Das fiel mir nicht leicht.";

  /* ---- Gerät A (Sprecher:in): Gruppe anlegen, schreiben, speichern lassen, Seite schließen ---- */
  const a = await openPage(browser), A = a.page;
  await enterCode(A, shown);
  const { word, num } = await startGroupHost(A, ["NoaNo", "EliEl", "KimKi"], "9a");
  await openGroupSheet(A);
  await typeAt(A, "#a-1", A1);
  await expect(A.locator("#save-state")).toHaveText("Live gespeichert", { timeout: 20_000 });
  await closePage(a);

  /* ---- Gerät B schaltet sich dazu (niemand sonst ist verbunden): der gespeicherte Stand ist da und lässt sich bearbeiten ---- */
  const b = await openPage(browser), B = b.page;
  await enterCode(B, shown);
  await joinGroup(B, word, num);
  await expect(B.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(B.locator("#live-state")).toHaveText("Live verbunden · nur dieses Gerät");
  await expect(B.locator("#who-name")).toHaveText("NoaNo, EliEl, KimKi · Klasse 9a");
  await expect(B.locator("#a-1")).toHaveValue(A1);
  await expect.poll(() => B.$eval("#a-1", (e) => e.readOnly), { timeout: 15_000 }).toBe(false);   // keine Sperre des geschlossenen Geräts
  await expect(B.locator("#lh-1")).toHaveText("");
  await expect(B.locator("#submit-btn")).toBeEnabled();
  await typeAt(B, "#a-1", B1);
  await typeAt(B, "#a-2", B2);
  await expect(B.locator("#save-state")).toHaveText("Live gespeichert", { timeout: 20_000 });

  /* ---- Gerät C schaltet sich dazu: sieht den Stand von A und B; beide sehen das Tippen des anderen live ---- */
  const c = await openPage(browser), C = c.page;
  await enterCode(C, shown);
  await joinGroup(C, word, num);
  await expect(C.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(C.locator("#a-1")).toHaveValue(A1 + B1);
  await expect(C.locator("#a-2")).toHaveValue(B2);
  await expect(C.locator("#live-state")).toHaveText("Live verbunden · 2 Geräte");
  await expect(B.locator("#live-state")).toHaveText("Live verbunden · 2 Geräte", { timeout: 15_000 });
  // C schreibt in Aufgabe 2, sobald B sie freigegeben hat (in einer Aufgabe schreibt immer nur ein Gerät – einige Sekunden nach der letzten
  // Eingabe ist sie wieder frei): B sieht den Text mitwachsen, die Aufgabe ist dort gesperrt (mit Hinweis) …
  await expect.poll(() => C.$eval("#a-2", (e) => e.readOnly), { timeout: 20_000 }).toBe(false);
  await expect(C.locator("#lh-2")).toHaveText("");
  await typeAt(C, "#a-2", C2, { delay: 30 });
  await expect(B.locator("#a-2")).toHaveValue(B2 + C2, { timeout: 15_000 });
  await expect(B.locator("#lh-2")).toHaveText(LIVE_HINT_WRITE);
  expect(await B.$eval("#a-2", (e) => e.readOnly)).toBe(true);
  // … während B gleichzeitig in Aufgabe 1 weiterschreibt (C sieht es)
  await typeAt(B, "#a-1", " Man kann es nicht abschalten.");
  await expect(C.locator("#a-1")).toHaveValue(A1 + B1 + " Man kann es nicht abschalten.", { timeout: 15_000 });
  // nach einer Pause ist Aufgabe 2 auf B wieder frei, und B ergänzt sie – C sieht es
  await expect(B.locator("#lh-2")).toHaveText("", { timeout: 20_000 });
  expect(await B.$eval("#a-2", (e) => e.readOnly)).toBe(false);
  await typeAt(B, "#a-2", " Danach ging es mir gut.");
  await expect(C.locator("#a-2")).toHaveValue(B2 + C2 + " Danach ging es mir gut.", { timeout: 15_000 });
  await expect(B.locator("#save-state")).toHaveText("Live gespeichert", { timeout: 20_000 });
  await expect(C.locator("#save-state")).toHaveText("Live gespeichert", { timeout: 20_000 });
  const ALL1 = A1 + B1 + " Man kann es nicht abschalten.", ALL2 = B2 + C2 + " Danach ging es mir gut.";

  /* ---- C lädt neu („Weiterarbeiten“), B schließt; ein viertes Gerät sieht später alles ---- */
  await C.reload();
  await expect(C.locator("#resume-btn")).toBeVisible();
  await C.click("#resume-btn");
  await expect(C.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(C.locator("#a-1")).toHaveValue(ALL1);
  await expect(C.locator("#a-2")).toHaveValue(ALL2);
  await closePage(b);
  await closePage(c);
  const d = await openPage(browser), D = d.page;
  await enterCode(D, shown);
  await joinGroup(D, word, num);
  await expect(D.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(D.locator("#live-state")).toHaveText("Live verbunden · nur dieses Gerät");
  await expect(D.locator("#a-1")).toHaveValue(ALL1);
  await expect(D.locator("#a-2")).toHaveValue(ALL2);
  expect(await D.$eval("#a-2", (e) => e.readOnly)).toBe(false);
  await closePage(d);

  // aufräumen: das Blatt löschen – der Raum der Gruppe verschwindet mit ihm
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("3 Schüler:in B (andere Angaben) gibt ebenfalls ab – vorher schlägt eine KI-Anfrage fehl", async ({ browser }) => {
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, S.shown);
  await chooseSingle(page);
  await fillPerson(page, B.input);
  await expect(page.locator("#who-name")).toHaveText("Özg · Ün · 15.01. · Klasse 7a");
  // Ohne Geburtsjahr kennt die Seite das Alter nicht: Der Button steht bei jedem Textfeld, B (unter 16) lehnt im Dialog ab → nichts geht raus
  await expect(page.locator(".ltbtn")).toHaveCount(3);
  await expect(page.locator(".lt-off")).toHaveCount(0);
  await expect(page.locator("#privacy")).toContainText(LT_PRIVACY);
  for (let i = 0; i < 3; i++) await typeAt(page, "#a-" + (i + 1), B.first[i]);
  await page.click("#t-1 .ltbtn");
  await expect(page.locator("#dlg-title")).toHaveText("Rechtschreibung und Grammatik prüfen");
  await expect(page.locator("#dlg-cancel")).toBeFocused();
  // Klick neben den Dialog (z. B. vertippt auf dem Tablet): schließt nur – nichts gesendet, keine Antwort, die Buttons bleiben
  await page.waitForTimeout(450);                                        // (ein Klick direkt nach dem Öffnen zählt absichtlich nicht)
  await page.mouse.click(5, 5);
  await expect(page.locator("#dlg")).not.toHaveClass(/open/);
  await expect(page.locator(".ltbtn")).toHaveCount(3);
  await expect(page.locator(".lt-off")).toHaveCount(0);
  await expect(page.locator("#t-1 .ltstat:not(.lt-off)")).toHaveText("Ohne Bestätigung wird nichts an LanguageTool gesendet.");
  await expect(page.locator("#t-1 .ltbtn")).toBeFocused();
  expect(s.lt).toHaveLength(0);
  await page.click("#t-1 .ltbtn");                                       // der Dialog fragt wieder
  await expect(page.locator("#dlg-title")).toHaveText("Rechtschreibung und Grammatik prüfen");
  await expect(page.locator("#t-1 .ltstat:not(.lt-off)")).toHaveText("");
  await expect(page.locator("#dlg-cancel")).toBeFocused();               // der Dialog setzt den Fokus erst nach 20 ms – vorher ginge Esc daneben
  await page.keyboard.press("Escape");                                   // Esc gilt wie „Trifft nicht zu“
  await expect(page.locator("#dlg")).not.toHaveClass(/open/);
  await expect(page.locator(".ltbtn")).toHaveCount(0);                   // für dieses geöffnete Blatt kein Button mehr …
  await expect(page.locator(".lt-off")).toHaveText([LT_OFF, LT_OFF, LT_OFF]);   // … sondern der Hinweis
  await expect(page.locator("#t-1 .lt-off")).toBeFocused();
  await expect(page.locator("#t-1 .ltstat:not(.lt-off)")).toHaveText("Ohne Bestätigung wird nichts an LanguageTool gesendet.");
  expect(s.lt).toHaveLength(0);
  await typeAt(page, "#a-1", " Ja.");                                    // Weiterschreiben räumt die Meldung weg
  await expect(page.locator("#t-1 .ltstat:not(.lt-off)")).toHaveText("");
  await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
  expect(await page.inputValue("#a-1")).toBe(B.first[0]);
  // gespeichert wird die Auswahl nicht: nach dem Neuladen („Weiterschreiben“) gibt es die Buttons wieder
  await page.waitForTimeout(700);
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  // „Weiterschreiben“ überspringt den Angaben-Bildschirm – der vollständige Datenschutzhinweis steht deshalb auch im Editor
  await expect(page.locator("#screen-person")).not.toHaveClass(/active/);
  await page.locator("#privfull-ed summary").click();
  await expect(page.locator("#privfull-ed h3.privh")).toHaveText(PRIV_HEADS);
  await expect(page.locator("#privfull-ed")).toContainText(OP_RESP);
  await expect(page.locator('#privfull-ed h3.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText(privBases(true, DELIVER_WORKER));
  await expect(page.locator(".ltbtn")).toHaveCount(3);
  await expect(page.locator(".lt-off")).toHaveCount(0);
  for (let i = 0; i < 3; i++) expect(await page.inputValue("#a-" + (i + 1))).toBe(B.first[i]);
  // der Knopf „Trifft nicht zu“ selbst wirkt wie Esc
  await page.click("#t-1 .ltbtn");
  await expect(page.locator("#dlg-cancel")).toHaveText("Trifft nicht zu");
  await page.click("#dlg-cancel");
  await expect(page.locator("#dlg")).not.toHaveClass(/open/);
  await expect(page.locator(".ltbtn")).toHaveCount(0);
  await expect(page.locator(".lt-off")).toHaveText([LT_OFF, LT_OFF, LT_OFF]);
  await expect(page.locator("#t-1 .lt-off")).toBeFocused();
  expect(s.lt).toHaveLength(0);

  // KI lehnt ab (Mock: HTTP 401) → kurze Meldung ohne Interna, Feedback erneut möglich; „Abgeben“ ging die ganze Zeit
  await mockMode("401");
  try {
    await page.click("#fb-btn");
    await confirmDialog(page, "KI-Feedback anfordern?");
    await expect(page.locator("#fb-status")).toHaveClass(/\bbad\b/, { timeout: 60_000 });
  } finally { await mockMode("ok"); }
  await expect(page.locator("#fb-status")).toHaveText("Die KI-Rückmeldung ist gerade nicht verfügbar. Bitte versuche es später noch einmal oder frag deine Lehrkraft.");
  const failed = await s.calls((r) => r.path === "/api/feedback");
  expect(failed.map((r) => r.status)).toEqual([502]);
  expect(JSON.parse(failed[0].body)).toMatchObject({ ok: false, code: "ai_error" });
  expect(failed[0].body).not.toContain(AI_KEY);
  await expect(page.locator("#fb-btn")).toBeEnabled();
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await expect(page.locator("#submit-hint")).toHaveText(SUBMIT_HINT_NO_FB);
  await expect(page.locator("#fb-fallback")).toBeHidden();
  await expect(page.locator("#t-1 .fbbox")).toBeHidden();
  expect(await page.$eval("#a-1", (e) => e.readOnly)).toBe(false);

  // zweiter Fehlschlag → Hinweis, dass das KI-Feedback gerade nicht möglich ist (die Lehrkraft sieht den Grund), Feedback bleibt möglich
  await mockMode("500");
  try {
    await page.click("#fb-btn");
    await confirmDialog(page, "KI-Feedback anfordern?");
    await expect(page.locator("#fb-fallback")).toBeVisible({ timeout: 90_000 });
  } finally { await mockMode("ok"); }
  await expect(page.locator("#fb-fallback")).toContainText("Das KI-Feedback ist gerade nicht möglich");
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await expect(page.locator("#submit-hint")).toHaveText("Du kannst ohne KI-Feedback abgeben. Deine Antworten werden verschlüsselt; nur deine Lehrkraft kann sie lesen. " + SUBMIT_AFTER);
  await expect(page.locator("#fb-btn")).toBeEnabled();

  // dritter Versuch klappt → normales Feedback, Hinweis verschwindet
  await page.click("#fb-btn");
  await confirmDialog(page, "KI-Feedback anfordern?");
  await expect(page.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#fb-fallback")).toBeHidden();
  // die gescheiterten Versuche zählen nicht als Prüfung: „Prüfung 1 von 5“
  for (let n = 1; n <= 3; n++) expect(await checkOf(page, n), "Aufgabe " + n).toMatchObject({ head: "Checkliste deiner Lehrkraft – Prüfung 1 von 5", items: ckItems(CK_MAIN[n - 1], B.first[n - 1]) });
  // B hat nach dem Feedback nichts geändert – nach der Abgabe geht nichts mehr an die KI; die Lösungs-PDF enthält Checkliste und Musterlösung
  await page.click("#submit-btn");
  const bDlg = await confirmDialog(page, "Jetzt abgeben?", true, { check: "none" });
  expect(bDlg).toBe(SUBMIT_DLG_FB);
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  await expect(page.locator("#done-fb")).toHaveCount(0);
  expect((await s.calls((r) => r.path === "/api/feedback")).map((r) => r.status)).toEqual([502, 502, 200]);
  const { buf: bbuf } = await donePdf(page);
  const bsol = bbuf.toString("latin1");
  expectSolPdf(bsol, B.final.map((a, i) => ({ answer: a, points: CK_MAIN[i], model: "Musterlösung der Mock-KI zu Aufgabe " + (i + 1) + "." })));
  for (const x of ["Finale KI-R", "(KI-Feedback zur ersten Fassung", "(Erste Fassung"]) expect(bsol, x).not.toContain(x);
  // Erstversuch und Abgabe – nichts wird nachgereicht
  expect((await s.calls((r) => r.path === "/api/submit")).map((r) => r.status)).toEqual([200, 200]);
  expect(await fb2Posts(s)).toEqual([]);
  S.sheetBodies.push(...(await s.calls((r) => r.path.startsWith("/api/sheet/"))).map((r) => r.body));
  await closePage(s);
});

test("3b Schüler:in C: KI fällt zweimal aus → Abgabe ohne KI-Feedback (der Dialog nennt den Grund)", async ({ browser }) => {
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, S.shown);
  await fillPerson(page, C.input);
  await expect(page.locator("#who-name")).toHaveText("Lea · Sc · 29.02. · Klasse 9c");
  for (let i = 0; i < 3; i++) await typeAt(page, "#a-" + (i + 1), C.first[i]);
  await mockMode("500");
  try {
    for (let k = 0; k < 2; k++) {
      await page.click("#fb-btn");
      await confirmDialog(page, "KI-Feedback anfordern?");
      await expect(page.locator("#fb-status")).toHaveClass(/\bbad\b/, { timeout: 90_000 });
      await expect(page.locator("#fb-btn")).toBeEnabled();
    }
  } finally { await mockMode("ok"); }
  await expect(page.locator("#fb-fallback")).toBeVisible();
  await expect(page.locator("#t-1 .fbbox")).toBeHidden();
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await page.click("#submit-btn");
  await expect(page.locator("#dlg-ok")).toHaveText("Ohne KI-Feedback abgeben");
  // nach der Abgabe geht nichts an die KI (keine finale KI-Rückmeldung mehr)
  expect(await confirmDialog(page, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toBe(noFbDialog("KI nicht erreichbar"));
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  await expect(page.locator("#done-pdf")).not.toHaveAttribute("aria-disabled");
  await expect(page.locator("#done-del")).toContainText("nach " + DAYS + " Tagen automatisch gelöscht");
  // Lösungs-PDF ohne KI-Inhalt: keine KI-Kennzeichnung (kein Hinweis, kein XMP, kein Subject/Keywords), Aufbau gültig
  const [dlC] = await Promise.all([page.waitForEvent("download"), page.click("#done-pdf")]);
  const pdfC = await readFile(await dlC.path());
  const stC = pdfStructure(pdfC);
  for (const w of ["/Metadata", "compositeSynthetic", "/Keywords", "/Subject"]) expect(stC.s).not.toContain(w);
  expect(pdfShownText(pdfC)).not.toContain("hat eine KI erzeugt");
  expect(pdfShownText(pdfC)).toContain("Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (KI nicht erreichbar).");
  expect(pdfShownText(pdfC)).not.toContain("Finale KI-Rückmeldung");
  expectSolPdf(pdfC.toString("latin1"), C.first.map((x, i) => ({ answer: x, points: CK_MAIN[i], model: "Musterlösung der Mock-KI zu Aufgabe " + (i + 1) + "." })));
  const sub = await s.calls((r) => r.path === "/api/submit");
  expect(sub.map((r) => r.status)).toEqual([200]);
  expect((await s.calls((r) => r.path === "/api/feedback")).length).toBe(2);   // nur die zwei gescheiterten Versuche
  await closePage(s);
});

test("3c Schüler:in D: holt nur das KI-Feedback und gibt nicht ab → Erstversuch liegt verschlüsselt bei der Lehrkraft", async ({ browser }) => {
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, S.shown);
  await fillPerson(page, D.input);
  await expect(page.locator("#who-name")).toHaveText("Tom · Ze · 02.02. · Klasse 9c");
  for (let i = 0; i < 3; i++) await typeAt(page, "#a-" + (i + 1), D.first[i]);
  // Ausgelastete KI: zweimal 429 ai_busy (Attrappe über route, retryAfter 5 s) → die Seite wartet mit Countdown und wiederholt
  // von selbst; währenddessen darf weitergeschrieben werden, der dritte Versuch schickt den aktuellen Text und geht durch
  let busy = 0;
  await page.route("**/api/feedback", async (route) => {
    if (busy < 2) { busy++; await route.fulfill({ status: 429, contentType: "application/json", headers: { "retry-after": "5" }, body: JSON.stringify({ ok: false, error: "Die KI ist gerade ausgelastet.", code: "ai_busy", aiCode: "RATE_LIMIT", retryAfter: 5 }) }); return; }
    await route.continue();
  });
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await page.click("#fb-btn");
  const dlgText = await confirmDialog(page, "KI-Feedback anfordern?");
  expect(dlgText).toContain(FB_VOLUNTARY);
  expect(dlgText).toContain("an den KI-Dienst „127.0.0.1:");                       // der Empfänger steht im Dialog, nicht nur im Kleingedruckten
  expect(dlgText).toContain(RECIPIENT_SUFFIX + "“");
  expect(dlgText).toContain("ohne Namenskürzel, Geburtstag und Klasse");
  await expect(page.locator("#fb-status")).toContainText("Versuch 2 von 5", { timeout: 20_000 });
  await expect(page.locator("#fb-status")).toContainText("die KI ist ausgelastet");
  await expect(page.locator("#fb-wait")).toBeVisible();
  await expect(page.locator("#fb-wait-num")).toHaveText(/^Nächster Versuch in \d+ s$/);
  await expect(page.locator("#fb-btn")).toBeDisabled();
  expect(await page.$eval("#a-1", (e) => e.readOnly)).toBe(false);                 // im Wartefenster schreibbar …
  await typeAt(page, "#a-3", " Nachtrag.");                                         // … und der nächste Versuch schickt den aktuellen Text
  await expect(page.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await page.unroute("**/api/feedback");
  const fbCalls = await s.calls((r) => r.path === "/api/feedback");
  expect(fbCalls.map((r) => r.status)).toEqual([429, 429, 200]);
  const lastBody = JSON.parse(fbCalls[2].reqBody);
  expect(lastBody.answers[2]).toBe(D.first[2] + " Nachtrag.");
  expect(lastBody.recipients).toEqual([expect.stringMatching(/^custom:127\.0\.0\.1:\d+$/)]);   // worüber informiert wurde
  await expect(page.locator("#fb-wait")).toBeHidden();
  await expect(page.locator("#fb-fallback")).toBeHidden();
  await expect.poll(async () => (await s.calls((r) => r.path === "/api/submit")).length, { timeout: 30_000 }).toBe(1);
  const [post] = await s.calls((r) => r.path === "/api/submit");
  expect(post.status).toBe(200);
  const body = JSON.parse(post.reqBody);
  expect(body.stage).toBe("first");
  expect(body.attempt).toMatch(ATTEMPT);
  // kein Klartext neben dem Base64-Umschlag („9c“ fehlt in der Liste: als Base64-Zufallstreffer möglich)
  for (const p of ["Richter", "Tom", D.person.geburtsdatum, "vorname", "klasse"]) expect(post.reqBody).not.toContain(p);
  await expect(page.locator("#submit-btn")).toBeEnabled();   // … gibt aber nicht ab
  // „Abbrechen“ nimmt den Erstversuch nicht zurück – der Dialog sagt es (und wie falsche Angaben gelöscht werden)
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("feibeitsblatt:draft:")))).firstSent)).toBe(true);
  await page.click("#ed-cancel");
  expect(await confirmDialog(page, "Zwischenstand löschen?", false)).toBe("Deine Antworten und Angaben werden von diesem Gerät gelöscht und nicht abgegeben. Das lässt sich nicht rückgängig machen. " +
    "Deine erste Fassung mit dem KI-Feedback und deinen Angaben hat deine Lehrkraft schon verschlüsselt als Erstversuch bekommen; waren deine Angaben falsch, sag ihr Bescheid – sie kann den Eintrag löschen.");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await closePage(s);
});

test("3d Schüler:in E: KI bleibt ausgelastet → „Nicht länger warten“ zählt als Fehlversuch; nach dem zweiten Abbruch nennt die Seite den Grund (KI ausgelastet)", async ({ browser }) => {
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, S.shown);
  await fillPerson(page, E.input);
  for (let i = 0; i < 3; i++) await typeAt(page, "#a-" + (i + 1), E.first[i]);
  let n = 0;
  await page.route("**/api/feedback", (route) => { n++; return route.fulfill({ status: 429, contentType: "application/json", headers: { "retry-after": "30" }, body: JSON.stringify({ ok: false, error: "Gerade fragen sehr viele gleichzeitig.", code: "ai_busy", aiCode: "BUSY", retryAfter: 30 }) }); });
  for (let cycle = 1; cycle <= 2; cycle++) {
    await page.click("#fb-btn");
    await confirmDialog(page, "KI-Feedback anfordern?");
    await expect(page.locator("#fb-wait")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("#fb-status")).toContainText("Versuch 2 von 5");
    await expect(page.locator("#fb-status")).not.toContainText("in einer Minute noch einmal");   // kein Servertext während des automatischen Wartens
    await page.click("#fb-wait-stop");
    await expect(page.locator("#fb-status")).toHaveText("Du wartest nicht länger. Deine Antworten bleiben gespeichert – du kannst das KI-Feedback später noch einmal anfordern.");
    await expect(page.locator("#fb-wait")).toBeHidden();
    await expect(page.locator("#fb-btn")).toBeEnabled();
    if (cycle === 1) { await expect(page.locator("#fb-fallback")).toBeHidden(); await expect(page.locator("#submit-btn")).toBeEnabled(); }
  }
  expect(n).toBe(2);   // je Zyklus genau eine Anfrage – nach dem Abbruch wird nichts mehr gesendet
  await expect(page.locator("#fb-fallback")).toBeVisible();
  await expect(page.locator("#fb-fallback")).toContainText("KI ausgelastet");
  await expect(page.locator("#submit-btn")).toBeEnabled();
  const draft = JSON.parse(await page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("feibeitsblatt:draft:")))));
  expect(draft).toMatchObject({ fbFails: 2, fbUnavailable: "KI ausgelastet" });   // Fehlversuche überdauern ein Neuladen
  expect(await s.calls((r) => r.path === "/api/submit")).toEqual([]);           // nichts beim Server (E gibt nicht ab)
  await closePage(s);
});

test("3e Übergang: Zwischenstände und Zwischenstand-PDFs mit vollem Geburtsdatum bleiben nutzbar (der jüngste gewinnt), unmögliche Geburtstage nicht – danach liegt nur noch Tag und Monat auf dem Gerät; nach BDAY_LEGACY_UNTIL wird nicht mehr gesucht", async ({ browser }) => {
  const s = await openPage(browser);
  const { page } = s;
  // Feste Uhrzeit im Browser vor bzw. nach dem Ende des Übergangs – so hängt der Test nicht vom heutigen Datum ab
  const until = /const BDAY_LEGACY_UNTIL = "(\d{4}-\d{2}-\d{2})";/.exec(await readFile(new URL("../../index.html", import.meta.url), "utf8"))[1];
  const T_IN = new Date(until + "T10:00:00").getTime() - 14 * 864e5, T_OUT = new Date(until + "T10:00:00").getTime() + 864e5;
  await page.clock.setFixedTime(T_IN);
  const OLD = { vorname: "Ole", nachname: "Al", geburtsdatum: "2010-03-07", klasse: "8a" };   // so speicherte die Seite bis zur Umstellung
  const OLD2 = { ...OLD, geburtsdatum: "2011-03-07" };                                         // gleiche Angaben, anderes Jahr
  const NEW = { ...OLD, geburtsdatum: "--03-07" };
  // Speicherschlüssel wie draftKeyFor in index.html: SHA-256 über Code|Kürzel|Geburtstag|Klasse (klein geschrieben)
  const keyOf = (p) => "feibeitsblatt:draft:" + createHash("sha256").update([S.code, p.vorname, p.nachname, p.geburtsdatum, p.klasse].join("|").toLocaleLowerCase("de-DE")).digest("hex");
  const oldKey = keyOf(OLD), oldKey2 = keyOf(OLD2), newKey = keyOf(NEW);
  expect(new Set([oldKey, oldKey2, newKey]).size).toBe(3);
  const draft = { v: 1, t: T_IN - 2 * 3600e3, answers: ["Alter Stand eins.", "", "Alter Stand drei."], first: null, feedback: null, feedbackAt: null, fbUnavailable: "", fbFails: 0, attempt: "00112233445566aa", firstSent: false };
  const draft2 = { ...draft, t: T_IN - 3600e3, answers: ["Jüngerer Stand eins.", "", "Jüngerer Stand drei."], attempt: "00112233445566bb" };
  const stored = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("feibeitsblatt:")).sort());
  const values = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("feibeitsblatt:")).map((k) => localStorage.getItem(k)).join("\n"));
  const setItems = (pairs) => page.evaluate((pairs) => { for (const [k, v] of pairs) localStorage.setItem(k, JSON.stringify(v)); }, pairs);
  const restored = async (state, d = draft) => {
    await expect(page.locator("#screen-editor")).toHaveClass(/active/);
    await expect(page.locator("#who-name")).toHaveText("Ole · Al · 07.03. · Klasse 8a");
    expect(await page.inputValue("#a-1")).toBe(d.answers[0]);
    expect(await page.inputValue("#a-3")).toBe(d.answers[2]);
    await expect(page.locator("#save-state")).toHaveText(state);
    expect(await stored()).toEqual([newKey, "feibeitsblatt:last"].sort());   // umgezogen, alte Schlüssel weg
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem("feibeitsblatt:last"))).person).toEqual(NEW);
    for (const g of [OLD.geburtsdatum, OLD2.geburtsdatum]) expect(await values()).not.toContain(g);
  };
  const cancel = async () => {
    await page.click("#ed-cancel");
    await confirmDialog(page, "Zwischenstand löschen?");
    await expect(page.locator("#screen-start")).toHaveClass(/active/);
    expect(await stored()).toEqual([]);
  };

  // 1) „Weiterschreiben“ nach Neuladen: Angaben und Speicherschlüssel noch mit vollem Datum → Anzeige ohne Jahr, Umzug beim Laden
  await setItems([[oldKey, draft], ["feibeitsblatt:last", { v: 1, t: T_IN - 2 * 3600e3, code: S.code, person: OLD }]]);
  await page.reload();
  await expect(page.locator("#resume-text")).toHaveText(`Auf diesem Gerät liegt ein Zwischenstand von Ole · Al · 07.03. · Klasse 8a (Code ${S.shown}). Bist du das?`);
  expect(await stored()).toEqual([newKey, "feibeitsblatt:last"].sort());
  await page.click("#resume-btn");
  await restored("Zwischenstand von diesem Gerät wiederhergestellt");
  await cancel();

  // 1b) Speicher des Geräts voll: Der Umzug löscht zuerst den alten Schlüssel – derselbe Stand passt dann unter den neuen
  const fill = () => page.evaluate(() => {   // bis zum Quota-Fehler füllen (zuletzt Zeichen für Zeichen)
    let n = 0;
    for (let size = 1 << 20; size >= 1;) { try { localStorage.setItem("fill:" + n, "x".repeat(size)); n++; } catch (e) { size >>= 1; } }
    return n;
  });
  const unfill = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fill:")).forEach((k) => localStorage.removeItem(k)));
  await setItems([[oldKey, draft], ["feibeitsblatt:last", { v: 1, t: T_IN - 2 * 3600e3, code: S.code, person: OLD }]]);
  expect(await fill()).toBeGreaterThan(0);
  expect(await page.evaluate(() => { try { localStorage.setItem("fill:probe", "x"); return true; } catch (e) { return false; } })).toBe(false);
  await page.reload();
  await expect(page.locator("#resume-text")).toContainText("Ole · Al · 07.03. · Klasse 8a");
  await page.click("#resume-btn");
  await restored("Zwischenstand von diesem Gerät wiederhergestellt");
  await cancel();
  await unfill();

  // 1c) Scheitert das Speichern unter dem neuen Schlüssel trotzdem, bleibt der Stand für diese Sitzung im Arbeitsspeicher: Die
  //     Antworten sind da, die Statuszeile sagt, dass nicht gespeichert werden konnte; „Abbrechen und Zwischenstand löschen“ löscht
  //     auch diese Kopie
  await setItems([[oldKey, draft]]);
  await page.evaluate((k) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, v) { if (key === k) throw new DOMException("Speicher voll", "QuotaExceededError"); return set.call(this, key, v); };
  }, newKey);
  await enterCode(page, S.shown);
  await fillPerson(page, { vorname: "ole", nachname: "al", geb: "--03-07", klasse: "8a" });
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  expect(await page.inputValue("#a-1")).toBe(draft.answers[0]);
  expect(await page.inputValue("#a-3")).toBe(draft.answers[2]);
  await expect(page.locator("#save-state")).toHaveText("Zwischenstand konnte auf diesem Gerät nicht gespeichert werden");
  await expect(page.locator("#save-state")).toHaveClass(/\bbad\b/);
  expect(await stored()).toEqual(["feibeitsblatt:last"]);   // alter Schlüssel weg, neuer nicht speicherbar
  await cancel();
  await enterCode(page, S.shown);
  await fillPerson(page, { vorname: "ole", nachname: "al", geb: "--03-07", klasse: "8a" });
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  expect(await page.inputValue("#a-1")).toBe("");            // nichts mehr da – auch nicht im Arbeitsspeicher
  await cancel();
  await page.reload();                                       // Speicher wieder normal

  // 2) Code und Angaben neu eingegeben (nur Tag und Monat): von zwei alten Ständen (verschiedene Jahre) gilt der jüngste,
  //    beide alten Schlüssel verschwinden (mit Tag und Monat lassen sie sich nicht mehr unterscheiden)
  await setItems([[oldKey, draft], [oldKey2, draft2]]);
  await enterCode(page, S.shown);
  await fillPerson(page, { vorname: "ole", nachname: "al", geb: "--03-07", klasse: "8a" });
  await restored("Zwischenstand von diesem Gerät wiederhergestellt", draft2);
  await cancel();

  // 3) Zwischenstand-PDF aus der Zeit davor (eingebetteter Datensatz mit vollem Datum, wie ihn makeDraftPdf schrieb) → das Jahr wird verworfen
  const draftPdf = (person) => {
    const rec = Buffer.from(JSON.stringify({ ...draft, kind: "feibeitsblatt-draft", code: S.code, sheetTitle: TITLE, person }), "utf8");
    return Buffer.concat([Buffer.from(`%PDF-1.7\n6 0 obj\n<< /Type /EmbeddedFile /Subtype /application#2Fjson /FbDraft 1 /Length ${rec.length} >>\nstream\n`), rec, Buffer.from("\nendstream\nendobj\n%%EOF\n")]);
  };
  // … liegt auf dem Gerät (noch unter einem alten Schlüssel) ein neuerer Stand, fragt die Seite; „Neueren Stand von diesem Gerät“
  // nimmt den umgezogenen Stand
  await setItems([[oldKey2, draft2]]);
  await page.setInputFiles("#start-pdf-file", { name: "alt.pdf", mimeType: "application/pdf", buffer: draftPdf(OLD) });
  await expect(page.locator("#dlg-title")).toHaveText("Neuerer Zwischenstand auf diesem Gerät");
  await expect(page.locator("#dlg-cancel")).toHaveText("Neueren Stand von diesem Gerät");
  await page.click("#dlg-cancel");
  await restored("Zwischenstand von diesem Gerät wiederhergestellt", draft2);
  await cancel();
  // … sonst gilt die PDF-Datei
  await page.setInputFiles("#start-pdf-file", { name: "alt.pdf", mimeType: "application/pdf", buffer: draftPdf(OLD) });
  await restored("Zwischenstand aus der PDF-Datei übernommen");
  await cancel();
  // … aber kein Zwischenstand mit einem Geburtstag, den es nicht gibt
  for (const [k, g] of ["--02-30", "--13-01", "2011-02-29"].entries()) {
    await page.evaluate(() => { document.getElementById("start-err").textContent = ""; });
    await page.setInputFiles("#start-pdf-file", { name: `falsch-${k}.pdf`, mimeType: "application/pdf", buffer: draftPdf({ ...NEW, geburtsdatum: g }) });
    await expect(page.locator("#start-err")).toContainText("In dieser Datei steckt kein Feibeitsblatt-Zwischenstand.");
    await expect(page.locator("#screen-start")).toHaveClass(/active/);
  }
  expect(await stored()).toEqual([]);

  // 4) Nach BDAY_LEGACY_UNTIL sucht die Seite nicht mehr unter alten Schlüsseln (nach DRAFT_DAYS gibt es dort ohnehin nichts mehr)
  await page.clock.setFixedTime(T_OUT);
  await setItems([[oldKey, { ...draft, t: T_OUT - 3600e3 }]]);
  await enterCode(page, S.shown);
  await fillPerson(page, { vorname: "ole", nachname: "al", geb: "--03-07", klasse: "8a" });
  await expect(page.locator("#save-state")).toHaveText("Zwischenstand wird auf diesem Gerät gespeichert");
  expect(await page.inputValue("#a-1")).toBe("");
  expect(await stored()).toEqual([oldKey, "feibeitsblatt:last"].sort());
  await page.click("#ed-cancel");
  await confirmDialog(page, "Zwischenstand löschen?");
  await expect(page.locator("#screen-start")).toHaveClass(/active/);
  expect(await stored()).toEqual([oldKey]);   // bleibt liegen, bis cleanupDrafts ihn nach DRAFT_DAYS löscht
  await page.evaluate(() => localStorage.clear());
  expect(await s.calls((r) => r.path === "/api/submit")).toEqual([]);   // nichts beim Server
  await closePage(s);
});

/* ---------- Unterricks-Attrappe (Zwischenstand-PDF aus Unterricks: Tests 3f, 3g, 7n) ----------
   Eine kleine Seite per Route (kein Server) unter einer frei gewählten Adresse: lokal (3f, 7n – Feibeitsblatt läuft in den Tests auf 127.0.0.1
   und nimmt dann auch lokale Herkünfte an), unter der Adresse von Unterricks selbst (3g) oder fremd. Wie Unterricks öffnet sie das
   Feibeitsblatt per window.open ohne noopener (mit bzw. ohne #von-unterricks), sammelt die Nachrichten des neuen Tabs und schickt die gewählte
   PDF als ArrayBuffer – übertragen wird eine Kopie, die gewählte Datei bleibt für einen weiteren Klick auf „Im Feibeitsblatt weiterarbeiten“. */
const UT_PATH = "/unterricks-attrappe/sitzung";
const UT_LOCAL = MOCK_URL + UT_PATH;                                  // lokal: 127.0.0.1, anderer Port als Feibeitsblatt
const UT_LOCAL_FOREIGN = "http://127.0.0.2:" + MOCK_PORT + UT_PATH;   // lokal, aber weder 127.0.0.1 noch localhost → fremd
// die Adressen von Unterricks (3g): unterricks.de (laufendes System) und die frühere Adresse; dazu fremde, die nur ähnlich aussehen
const UT_ONLINE = "https://unterricks.de/sitzung", UT_ONLINE_OLD = "https://unterricks.janrickmer.de/sitzung";
const UT_ONLINE_FOREIGN = ["https://test.unterricks.de/sitzung", "https://unterricks.de.example.org/sitzung", "https://unterricks.example.org/sitzung"];
const UT_ROUTE_RE = /^(?:http:\/\/127\.0\.0\.[12]:\d+\/unterricks-attrappe\/|https:\/\/(?:unterricks\.de|unterricks\.janrickmer\.de|test\.unterricks\.de|unterricks\.de\.example\.org|unterricks\.example\.org)\/)/;
const UT_FB_ORIGIN = new URL(BASE_URL).origin;
const UT_READY = { origin: UT_FB_ORIGIN, fromW: true, data: { kind: "feibeitsblatt-bereit", v: 1 } };
const UT_ARRIVED = (x) => ({ origin: UT_FB_ORIGIN, fromW: true, data: { kind: "feibeitsblatt-zwischenstand-angekommen", v: 1, ...x } });
const UT_PAGE = `<!doctype html><html lang="de"><meta charset="utf-8"><title>Unterricks (Attrappe)</title>
<button type="button" id="open">Im Feibeitsblatt weiterarbeiten</button> <button type="button" id="open-plain">Feibeitsblatt öffnen</button>
<script>
  const FB_URL = ${JSON.stringify(BASE_URL + "/")}, FB_ORIGIN = new URL(FB_URL).origin;
  window.__msgs = []; window.__w = null; window.__file = null;
  const open = (hash) => { window.__msgs = []; window.__w = window.open(FB_URL + hash, "_blank"); };
  document.getElementById("open").addEventListener("click", () => open("#von-unterricks"));
  document.getElementById("open-plain").addEventListener("click", () => open(""));
  window.addEventListener("message", (e) => { window.__msgs.push({ origin: e.origin, fromW: !!window.__w && e.source === window.__w, data: e.data }); });
  // Datei wählen (Bytes als Base64) – wie Unterricks einmal in den Arbeitsspeicher gelesen
  window.__choose = (b64) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); window.__file = u.buffer; return u.length; };
  // what: "pdf" (die gewählte Datei) | "too-big" (5 MB + 1 Byte) | "string" (kein ArrayBuffer) | "other" (andere Nachricht)
  //  → [Länge der gewählten Datei, Länge der übertragenen Kopie] danach (übertragen: 0) bzw. -1
  window.__send = (what) => {
    if (what === "other") { window.__w.postMessage({ kind: "etwas-anderes", v: 1 }, FB_ORIGIN); return -1; }
    if (what === "string") { window.__w.postMessage({ kind: "unterricks-zwischenstand", v: 1, name: "Zwischenstand.pdf", pdf: "%PDF-1.7" }, FB_ORIGIN); return -1; }
    const file = what === "too-big" ? new ArrayBuffer(5 * 1024 * 1024 + 1) : window.__file, pdf = file.slice(0);
    window.__w.postMessage({ kind: "unterricks-zwischenstand", v: 1, name: "Zwischenstand.pdf", pdf }, FB_ORIGIN, [pdf]);
    return [file.byteLength, pdf.byteLength];
  };
</script>`;
async function unterricksStandIn(context, url = UT_LOCAL) {
  // Fehler und Anfragen aller Tabs dieses Kontexts von Anfang an: Ein neuer Tab kann sein Skript schon ausgeführt haben, bevor das „page“-Ereignis
  // im Test ankommt – an der Seite angemeldete Listener verpassten Fehler beim Start
  const errors = [], reqs = [];
  context.on("weberror", (e) => errors.push(String(e.error())));
  context.on("request", (r) => {
    let page = null;
    try { page = r.frame().page(); } catch (e) { page = null; }   // Navigation, bevor der Rahmen existiert
    reqs.push({ page, method: r.method(), url: r.url() });
  });
  await context.route(UT_ROUTE_RE, (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: UT_PAGE }));
  const op = await context.newPage();
  const ut = {
    op, errors,
    async goto(u) { await op.goto(u); await expect(op.locator("#open")).toBeVisible(); },
    msgs: () => op.evaluate(() => window.__msgs),
    choose: (buf) => op.evaluate((b64) => window.__choose(b64), Buffer.from(buf).toString("base64")),
    send: (what = "pdf") => op.evaluate((what) => window.__send(what), what),
    // Feibeitsblatt im neuen Tab („#open“ mit #von-unterricks, „#open-plain“ ohne)
    async openFb(btn = "#open") {
      const [page] = await Promise.all([context.waitForEvent("page"), op.click(btn)]);
      await expect(page, "Feibeitsblatt im neuen Tab, ohne #von-unterricks in der Adresse (auch nicht im Verlauf des Tabs)").toHaveURL(BASE_URL + "/");
      await expect(page.locator("#screen-start")).toHaveClass(/active/);
      return { page };
    },
    api: (t) => reqs.filter((r) => (!t || r.page === t.page) && r.url.startsWith(BASE_URL + "/api/")),
    sheetLoads: (t, code = S.code) => ut.api(t).filter((r) => r.method === "GET" && r.url === BASE_URL + "/api/sheet/" + code).length,
    async quiet(t, n) { await t.page.waitForTimeout(1000); expect(await ut.msgs()).toHaveLength(n); },   // keine (weitere) Antwort
    async closeFb(t) {
      expect(errors, "keine JavaScript-Fehler in den Tabs (auch nicht beim Start eines neuen Tabs)").toEqual([]);
      expect(await t.page.evaluate(() => window.__csp), "keine CSP-Verstöße").toEqual([]);
      await t.page.close();
    },
  };
  await ut.goto(url);
  return ut;
}

test("3f Zwischenstand-PDF aus Unterricks: Unterricks öffnet das Feibeitsblatt mit #von-unterricks in einem neuen Tab → Hash sofort weg, bereit gemeldet → genau eine Nachricht mit der PDF (nur vom öffnenden Tab, nur von einer erlaubten Herkunft, nur auf der Startseite) öffnet den Zwischenstand wie „Zwischenstand-PDF hochladen“ und meldet ok – mit einem neueren Stand auf dem Gerät erst nach der Rückfrage (ok bei beiden Antworten); eine zweite Nachricht, eine fremde Herkunft und eine Seite ohne Hash bleiben ohne Wirkung; zu groß, kein PDF, beschäftigt → ok:false mit Grund; nichts geht an einen Server (Attrappe unter einer lokalen Adresse, die Adressen von Unterricks selbst: 3g)", async ({ browser }) => {
  // 1) Eine echte Zwischenstand-PDF: Schüler:in U schreibt und sichert mit „Zwischenstand als PDF-Datei sichern“ (eigenes Gerät)
  const U = { input: { vorname: "uma", nachname: "RE", geb: "--06-11", klasse: "7c" }, label: "Uma · Re · 11.06. · Klasse 7c",
    answers: ["Mein Gewissen meldet sich, wenn ich lüge.", "", "Ich entschuldige mich danach."] };
  const LATER = "Später auf diesem Gerät weitergeschrieben.";
  const w = await openPage(browser);
  await enterCode(w.page, S.shown);
  await fillPerson(w.page, U.input);
  await typeAt(w.page, "#a-1", U.answers[0]);
  await typeAt(w.page, "#a-3", U.answers[2]);
  const [dl] = await Promise.all([w.page.waitForEvent("download"), w.page.click("#ed-pdf")]);
  const pdf = await readFile(await dl.path());
  expect(pdf.includes("/FbDraft 1")).toBe(true);
  expect((await w.calls((r) => r.method !== "GET")).map((r) => r.method + " " + r.path + " " + r.status)).toEqual(["PUT /api/draft 200"]);   // nur der verschlüsselte Zwischenstand (siehe 3h)
  await closePage(w);
  S.utPdf = pdf;   // auch für 3g
  const FOREIGN_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");   // eine PDF ohne Zwischenstand

  // 2) Unterricks als Attrappe unter einer lokalen Adresse – so hängt der Ablauf nicht davon ab, ob Chromium ein Pop-up von einer öffentlichen
  //    Adresse auf den lokalen Server zulässt (das prüft 3g mit den Adressen von Unterricks selbst)
  const s = await openPage(browser);
  const ut = await unterricksStandIn(s.context);
  expect(await ut.choose(pdf)).toBe(pdf.length);

  // A) Von Unterricks: bereit (lokal an „*“, online genau an die Adressen von Unterricks) → eine andere Nachricht zählt nicht → die PDF öffnet
  //    den Zwischenstand wie „Zwischenstand-PDF hochladen“ → Antwort ok:true; eine zweite Nachricht bleibt ohne Wirkung und ohne Antwort
  let t = await ut.openFb();
  await expect.poll(ut.msgs).toEqual([UT_READY]);
  expect(await ut.send("other")).toBe(-1);
  expect(await ut.send()).toEqual([pdf.length, 0]);   // übertragen wird eine Kopie – die gewählte Datei bleibt in Unterricks
  await expect(t.page.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(t.page.locator("#who-name")).toHaveText(U.label);
  for (let n = 0; n < 3; n++) expect(await t.page.inputValue("#a-" + (n + 1))).toBe(U.answers[n]);
  await expect(t.page.locator("#save-state")).toHaveText("Zwischenstand aus der PDF-Datei übernommen");
  await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: true })]);
  expect(await ut.send()).toEqual([pdf.length, 0]);
  await ut.quiet(t, 2);
  await expect(t.page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(t.page.locator("#dlg.open")).toHaveCount(0);   // nicht noch einmal hochgeladen (sonst die Rückfrage zum neueren Stand auf diesem Gerät)
  expect(ut.sheetLoads(t)).toBe(1);                            // an den Server nur das Laden des Blattes per Code
  // weitergeschrieben: der Stand auf diesem Gerät ist jetzt neuer als die PDF-Datei
  await typeAt(t.page, "#a-2", LATER);
  await expect.poll(async () => ((await draftOfPage(t.page)) || { answers: [] }).answers[1]).toBe(LATER);
  await ut.closeFb(t);

  // A2) Noch einmal „Im Feibeitsblatt weiterarbeiten“ mit derselben Datei: auf diesem Gerät liegt ein neuerer Stand → dieselbe Rückfrage wie
  //     beim eigenen Hochladen; die Antwort an Unterricks kommt erst danach – ok:true bei beiden Antworten
  for (const usePdf of [false, true]) {
    t = await ut.openFb();
    await expect.poll(ut.msgs).toEqual([UT_READY]);
    expect(await ut.send()).toEqual([pdf.length, 0]);
    await expect(t.page.locator("#dlg-title")).toHaveText("Neuerer Zwischenstand auf diesem Gerät");
    await ut.quiet(t, 1);   // keine Antwort, solange die Rückfrage offen ist
    await confirmDialog(t.page, "Neuerer Zwischenstand auf diesem Gerät", usePdf);   // „Stand aus der PDF-Datei“ bzw. „Neueren Stand von diesem Gerät“
    await expect(t.page.locator("#screen-editor")).toHaveClass(/active/);
    await expect(t.page.locator("#save-state")).toHaveText(usePdf ? "Zwischenstand aus der PDF-Datei übernommen" : "Zwischenstand von diesem Gerät wiederhergestellt");
    expect(await t.page.inputValue("#a-1")).toBe(U.answers[0]);
    expect(await t.page.inputValue("#a-2")).toBe(usePdf ? U.answers[1] : LATER);
    await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: true })]);
    expect(ut.sheetLoads(t)).toBe(1);
    if (usePdf) {   // Zwischenstand vom Gerät löschen – die weiteren Tabs beginnen ohne ihn
      await t.page.click("#ed-cancel");
      await confirmDialog(t.page, "Zwischenstand löschen?");
      await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
    }
    await ut.closeFb(t);
  }

  // B) Nicht mehr auf der Startseite (Code schon eingegeben) → ok:false „beschaeftigt“, der Bildschirm bleibt; zurück auf der Startseite gilt
  //    auch eine weitere Nachricht nicht mehr (eine je Seitenaufruf)
  t = await ut.openFb();
  await expect.poll(ut.msgs).toEqual([UT_READY]);
  await enterCode(t.page, S.shown);
  await expect(t.page.locator("#screen-mode")).toHaveClass(/active/);
  await ut.send();
  await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: false, grund: "beschaeftigt" })]);
  await expect(t.page.locator("#screen-mode")).toHaveClass(/active/);
  await t.page.click("#m-back");
  await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
  await ut.send();
  await ut.quiet(t, 2);
  await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
  await expect(t.page.locator("#start-err")).toHaveText("");
  expect(ut.sheetLoads(t)).toBe(1);   // nur durch den eingegebenen Code
  await ut.closeFb(t);

  // C) Zu groß → ok:false „zu-gross“ mit derselben Meldung wie beim eigenen Hochladen; danach gilt keine Nachricht mehr
  t = await ut.openFb();
  await expect.poll(ut.msgs).toEqual([UT_READY]);
  await ut.send("too-big");
  await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: false, grund: "zu-gross" })]);
  await expect(t.page.locator("#start-err")).toHaveText(/^Diese Datei ist zu groß für einen Zwischenstand\. In dieser Datei steckt kein Feibeitsblatt-Zwischenstand\./);
  await ut.send();
  await ut.quiet(t, 2);
  await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
  expect(ut.sheetLoads(t)).toBe(0);
  await ut.closeFb(t);

  // D) Kein ArrayBuffer → „kein-pdf“; eine PDF ohne Zwischenstand geht den Weg des Hochladens und scheitert dort → ok:false ohne Grund
  t = await ut.openFb();
  await expect.poll(ut.msgs).toEqual([UT_READY]);
  await ut.send("string");
  await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: false, grund: "kein-pdf" })]);
  await expect(t.page.locator("#start-err")).toHaveText(/^In dieser Datei steckt kein Feibeitsblatt-Zwischenstand\./);
  await ut.closeFb(t);
  await ut.choose(FOREIGN_PDF);
  t = await ut.openFb();
  await expect.poll(ut.msgs).toEqual([UT_READY]);
  await ut.send();
  await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: false })]);
  await expect(t.page.locator("#start-err")).toHaveText(/^In dieser Datei steckt kein Feibeitsblatt-Zwischenstand\./);
  await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
  await ut.closeFb(t);
  await ut.choose(pdf);

  // E) Ohne #von-unterricks (normaler Aufruf, auch aus einem Tab von Unterricks): keine Bereitschaftsnachricht, eine PDF bleibt ohne Wirkung
  t = await ut.openFb("#open-plain");
  await ut.quiet(t, 0);
  await ut.send();
  await ut.quiet(t, 0);
  await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
  await expect(t.page.locator("#start-err")).toHaveText("");
  expect(ut.api(t)).toEqual([]);
  await ut.closeFb(t);

  // F) Fremde Herkunft (lokal, aber weder 127.0.0.1 noch localhost): die PDF wird nicht angenommen und nicht beantwortet. Lokal (nur Tests)
  //    geht die Bereitschaftsnachricht an „*“ (der Port einer lokalen Unterricks-Seite lässt sich nicht erkennen) – sie enthält nichts außer
  //    kind und v; online geht sie nur an die Adressen von Unterricks (Unit-Test)
  await ut.goto(UT_LOCAL_FOREIGN);
  await ut.choose(pdf);
  t = await ut.openFb();
  await expect.poll(ut.msgs).toEqual([UT_READY]);
  await ut.send();
  await ut.quiet(t, 1);
  await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
  await expect(t.page.locator("#start-err")).toHaveText("");
  expect(ut.api(t)).toEqual([]);
  await ut.closeFb(t);

  // Nichts an einen Server außer dem Laden des Blattes (GET), keine fremden Adressen außer den Attrappen von Unterricks
  expect(ut.api().filter((r) => r.method !== "GET")).toEqual([]);
  expect(s.foreign.filter((u) => !UT_ROUTE_RE.test(u))).toEqual([]);
  await closePage(s);
});

test("3g Zwischenstand-PDF aus Unterricks unter den Adressen von Unterricks: von https://unterricks.de und https://unterricks.janrickmer.de angenommen (ok:true), von https://test.unterricks.de, https://unterricks.de.example.org und https://unterricks.example.org nicht (keine Antwort)", async ({ browser }) => {
  // Hier öffnet eine öffentliche Adresse (Attrappe per Route) den lokalen Server (127.0.0.1) in einem neuen Tab. Bleibt der Test schon beim
  // Öffnen hängen, lässt diese Chromium-Version das womöglich nicht zu (Local Network Access) – der Ablauf selbst ist in 3f geprüft.
  expect(S.utPdf, "Zwischenstand-PDF aus 3f").toBeTruthy();
  const s = await openPage(browser);
  const ut = await unterricksStandIn(s.context, UT_ONLINE);
  let t;
  for (const url of [UT_ONLINE, UT_ONLINE_OLD]) {
    await ut.goto(url);
    await ut.choose(S.utPdf);
    t = await ut.openFb();
    await expect.poll(ut.msgs).toEqual([UT_READY]);
    await ut.send();
    await expect(t.page.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
    await expect(t.page.locator("#save-state")).toHaveText("Zwischenstand aus der PDF-Datei übernommen");
    await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: true })]);
    expect(ut.sheetLoads(t)).toBe(1);
    await t.page.click("#ed-cancel");
    await confirmDialog(t.page, "Zwischenstand löschen?");
    await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
    await ut.closeFb(t);
  }
  // fremde Herkünfte: nicht angenommen, keine Antwort
  for (const url of UT_ONLINE_FOREIGN) {
    await ut.goto(url);
    await ut.choose(S.utPdf);
    t = await ut.openFb();
    await expect.poll(ut.msgs).toEqual([UT_READY]);   // lokal an „*“ (siehe 3f)
    await ut.send();
    await ut.quiet(t, 1);
    await expect(t.page.locator("#screen-start")).toHaveClass(/active/);
    await expect(t.page.locator("#start-err")).toHaveText("");
    expect(ut.api(t)).toEqual([]);
    await ut.closeFb(t);
  }
  expect(s.foreign.filter((u) => !UT_ROUTE_RE.test(u))).toEqual([]);
  await closePage(s);
});

/* ---------- Online-Zwischenstand mit Zwischenstand-Code (DRAFTCODE in index.html; Server: PUT /api/draft, POST /api/draft/load, DELETE) ---------- */
const DC_BTN = "Zwischenstand sichern (online und als PDF-Datei)";
const DC_CODE_RE = /^[A-HJKMNP-Z2-9]{8}$/;   // Alphabet der Blatt-Codes (ohne I, L, O, 0, 1)
const DC_NOT_FOUND = "Zu diesem Zwischenstand-Code ist kein Zwischenstand gespeichert (mehr). Prüfe den Code – online gesicherte Zwischenstände werden 30 Tage nach dem letzten Sichern gelöscht. " +
  "Hast du die Zwischenstand-PDF noch, lade sie unter „Zwischenstand-PDF hochladen“ hoch.";
const DC_LEN_ERR = "Ein Code hat 6 Zeichen (z. B. K7Q-M4X), ein Zwischenstand-Code 8 (z. B. 7KQM-4XWP). Bitte prüfe deine Eingabe.";
const DC_BAD = "Diesen Zwischenstand-Code gibt es nicht. Bitte prüfe den Code. (In Codes kommen I, L, O, 0 und 1 nicht vor.)";
const dcShown = (c) => c.slice(0, 4) + "-" + c.slice(4);
const deClock = (ms) => new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
const dcNote = (c, at, until) => `Zwischenstand-Code: ${dcShown(c)} – online gesichert am ${deDate(at).slice(0, 6)} um ${deClock(at)} Uhr, abrufbar bis ${deDate(until)}. Was du danach schreibst, ist erst nach erneutem Sichern online.`;
// Ableitung wie in der Spezifikation (unabhängig von index.html nachgerechnet): PBKDF2-HMAC-SHA256 → HKDF-SHA256 → Kennung (hex) und AES-GCM-256-Schlüssel
function dcKeysOf(code8) {
  const master = pbkdf2Sync(Buffer.from("feibeitsblatt/draft/v1|" + code8, "utf8"), Buffer.from("feibeitsblatt/draft/v1", "utf8"), 600000, 32, "sha256");
  const hk = (info) => Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), Buffer.from(info, "utf8"), 32));
  return { id: hk("feibeitsblatt/draft/id/v1").toString("hex"), key: hk("feibeitsblatt/draft/enc/v1") };
}
function dcDecrypt(key, env) {
  const ct = Buffer.from(env.ct, "base64"), dec = createDecipheriv("aes-256-gcm", key, Buffer.from(env.iv, "base64"));
  dec.setAuthTag(ct.subarray(ct.length - 16));
  return JSON.parse(Buffer.concat([dec.update(ct.subarray(0, ct.length - 16)), dec.final()]).toString("utf8"));
}
const draftDataset = (pdf) => { const i0 = pdf.indexOf("/FbDraft 1"), d0 = pdf.indexOf("stream\n", i0) + 7, d1 = pdf.indexOf("\nendstream", d0); return JSON.parse(pdf.subarray(d0, d1).toString("utf8")); };
const draftCalls = (p, method) => p.calls((r) => r.path === "/api/draft" && (!method || r.method === method));

test("3h Online-Zwischenstand: „Zwischenstand sichern (online und als PDF-Datei)“ speichert den Stand verschlüsselt auf dem Server (nur Kennung, Blatt-Code, Umschlag – kein Name, nie der Zwischenstand-Code) und nennt den Code im Schreibbereich und rot oben in der PDF → auf einem frischen Gerät lädt der Code genau diesen Stand, erneutes Sichern ersetzt ihn; falscher Code, gescheitertes Online-Speichern, „Abbrechen“ behält den Online-Stand, nach der Abgabe und mit dem Blatt gelöscht", async ({ browser }) => {
  test.setTimeout(240_000);
  // eigenes Blatt ohne Vorschläge für die Checkliste (zwei Textaufgaben): so stören weder Abgaben noch die KI die übrigen Tests; am Ende gelöscht
  const t = await openPage(browser);
  await teacherLogin(t.page, PW);
  await t.page.click("#t-new");
  await t.page.fill("#b-title", "Online sichern");
  await t.page.fill("#bq-1", "Was bedeutet Verantwortung?");
  await t.page.fill("#bq-2", "Nenne ein Beispiel aus deinem Alltag.");
  await clickGen(t.page);
  await expect(t.page.locator("#b-result")).toBeVisible();
  const shown = (await t.page.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const rowsOf = () => d1Query(`SELECT id, sheet_code, saved_at, bytes, data FROM drafts WHERE sheet_code='${code}' ORDER BY saved_at, id`);
  const V = { input: { vorname: "vio", nachname: "la", geb: "--09-21", klasse: "9c" }, person: { vorname: "Vio", nachname: "La", geburtsdatum: "--09-21", klasse: "9c" },
    a1: "Verantwortung bedeutet, für die Folgen des eigenen Handelns einzustehen.", a2: "Ich füttere jeden Morgen unseren Hund.", more: " Außerdem gieße ich die Pflanzen." };

  /* ---------- A. Gerät 1: Startseite nennt den Zwischenstand-Code; schreiben und sichern ---------- */
  const s1 = await openPage(browser), p1 = s1.page;
  await expect(p1.locator("#screen-start .sub")).toHaveText("Gib den Code ein, den du von deiner Lehrkraft bekommen hast – oder deinen Zwischenstand-Code.");
  await expect(p1.locator("#code-hint")).toHaveText("6 Zeichen, z. B. K7Q-M4X. Dein Zwischenstand-Code (8 Zeichen, steht oben in deiner Zwischenstand-PDF) gehört auch hierher.");
  await expect(p1.locator("#screen-start .pdfrow .fhint")).toHaveText("Am einfachsten gibst du oben deinen Zwischenstand-Code ein. Ohne Code kannst du hier die PDF-Datei hochladen, mit der du deinen Zwischenstand gesichert hast, und weiterarbeiten. Kommst du aus einem Escape-Room, lade hier deine Überblick-PDF hoch.");
  // weder 6 noch 8 Zeichen: die Meldung nennt beide Längen; 8 Zeichen, die kein Code sein können: ohne Anfrage
  await enterCode(p1, "K7QM4");
  await expect(p1.locator("#start-err")).toHaveText(DC_LEN_ERR);
  await enterCode(p1, "7KQM4XW");
  await expect(p1.locator("#start-err")).toHaveText(DC_LEN_ERR);
  await enterCode(p1, "7KQM-4XW0");
  await expect(p1.locator("#start-err")).toHaveText(DC_BAD);
  expect(await s1.calls((r) => r.path.startsWith("/api/draft"))).toEqual([]);
  await enterCode(p1, shown);
  await fillPerson(p1, V.input);
  await expect(p1.locator("#ed-pdf")).toHaveText(DC_BTN);
  await expect(p1.locator("#draft-code")).toBeHidden();
  // Datenschutz im Schreibbereich: online nur auf Klick, verschlüsselt, Schlüssel aus dem Code, 30 Tage – und weiter „nur auf diesem Gerät“ ohne Klick
  const priv1 = await p1.locator("#privacy").textContent();
  expect(priv1).toContain("Dein Zwischenstand liegt bis zur Abgabe nur auf diesem Gerät (ist er älter als 7 Tage, löscht ihn diese Seite beim nächsten Aufruf in diesem Browser) – " +
    "auf einem geteilten Gerät also bitte abgeben oder oben „Abbrechen und Zwischenstand löschen“ wählen. " +
    "Nur wenn du oben auf „" + DC_BTN + "“ klickst, wird er zusätzlich verschlüsselt auf dem Server dieser Seite gespeichert, und du bekommst eine PDF-Datei mit deinem Zwischenstand-Code – mit dem Code lädst du den Stand auf jedem Gerät wieder. " +
    "Den Schlüssel bildet der Code, den der Server nie erhält: Wer den Code kennt, kann den Stand laden; die Datei enthält außerdem deine Antworten lesbar – gib Datei und Code nicht weiter. " +
    "Online wird der Stand 30 Tage nach dem letzten Sichern gelöscht, schon vorher nach deiner Abgabe oder mit dem Feibeitsblatt; „Abbrechen und Zwischenstand löschen“ löscht ihn dort nicht.");
  expect(priv1).not.toContain("Server in der EU");
  const full1 = await p1.locator("#privfull-ed").textContent();
  for (const x of ["Nur wenn du auf „" + DC_BTN + "“ klickst, wird er zusätzlich verschlüsselt auf dem Server gespeichert. Dort wird er 30 Tage nach dem letzten Sichern gelöscht – schon vorher, wenn du deine Arbeit abgibst " +
      "(dann löscht ihn diese Seite von dem Gerät aus, auf dem du mit ihm weitergearbeitet hast) oder wenn deine Lehrkraft das Feibeitsblatt löscht – und liegt danach noch " + BACKUP + " in der Datensicherung der Datenbank; " +
      "„Abbrechen und Zwischenstand löschen“ löscht nur den Stand auf diesem Gerät. Die PDF-Datei mit deinem Zwischenstand, die du dabei herunterlädst, löschst du selbst.",
    "Sicherst du deinen Zwischenstand online („" + DC_BTN + "“), liegt auch er dort – verschlüsselt mit einem Schlüssel, den diese Seite in deinem Browser aus deinem Zwischenstand-Code bildet; den Code erhält der Server nie. " +
      "Er speichert dazu nur den Code des Feibeitsblattes, den Zeitpunkt und die Größe – keinen Namen. Wer den Zwischenstand-Code kennt (er steht auch in der Zwischenstand-PDF-Datei), kann den Stand laden.",
    "Sicherst du deinen Zwischenstand online, kannst du ihn mit deinem Zwischenstand-Code auf jedem Gerät wieder laden und weiterarbeiten – ohne eine Datei hochzuladen.",
    "Ob du deinen Zwischenstand online sicherst, entscheidest du selbst – ohne deinen Klick bleibt er nur auf diesem Gerät.",
    "Einen online gesicherten Zwischenstand kann auch der Betreiber nur mit deinem Zwischenstand-Code finden und löschen."]) expect(full1, x).toContain(x);
  await typeAt(p1, "#a-1", V.a1);
  await typeAt(p1, "#a-2", V.a2);
  await expect(p1.locator("#save-state")).toHaveText("Zwischenstand auf diesem Gerät gespeichert");
  expect(await s1.calls((r) => r.path.startsWith("/api/draft"))).toEqual([]);   // nie automatisch – erst auf Klick
  expect((await draftOfPage(p1)).saveCode).toBeUndefined();
  const [dl1] = await Promise.all([p1.waitForEvent("download"), p1.click("#ed-pdf")]);
  expect(dl1.suggestedFilename()).toMatch(new RegExp("^Feibeitsblatt-Zwischenstand-" + shown + "-\\d{4}-\\d\\d-\\d\\d_\\d\\d-\\d\\d\\.pdf$"));
  const pdf1 = await readFile(await dl1.path());
  await expect(p1.locator("#ed-pdf")).toBeEnabled();
  await expect(p1.locator("#ed-pdf")).toHaveText(DC_BTN);
  // die Anfrage: PUT /api/draft mit genau {id, code, envelope} – Kennung 64 Hex, Umschlag {v, iv, ct}; kein Klartext, kein Name
  const [put1] = await draftCalls(s1);
  expect([put1.method, put1.status]).toEqual(["PUT", 200]);
  const b1 = JSON.parse(put1.reqBody), r1 = JSON.parse(put1.body);
  expect(Object.keys(b1).sort()).toEqual(["code", "envelope", "id"]);
  expect(b1.id).toMatch(/^[0-9a-f]{64}$/);
  expect(b1.code).toBe(code);
  expect(Object.keys(b1.envelope).sort()).toEqual(["ct", "iv", "v"]);
  expect(b1.envelope.v).toBe(1);
  expect(b1.envelope.iv).toMatch(/^[A-Za-z0-9+/]{16}$/);
  expect(b1.envelope.ct).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
  for (const x of ["Verantwortung", "Hund", "vorname", "nachname", "klasse", V.person.geburtsdatum, "answers", "saveCode"]) expect(put1.reqBody, x).not.toContain(x);
  expect(Object.keys(r1).sort()).toEqual(["days", "expiresAt", "ok", "savedAt"]);
  expect([r1.days, r1.expiresAt - r1.savedAt]).toEqual([30, 30 * 864e5]);
  // Statuszeile und – dauerhaft sichtbar im Kopf des Blattes – der Zwischenstand-Code mit Zeitpunkt und Frist
  const state1 = await p1.locator("#save-state").textContent();
  expect(state1).toMatch(/^Zwischenstand online und als PDF-Datei gesichert – dein Zwischenstand-Code: [A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  await expect(p1.locator("#save-state")).not.toHaveClass(/\bbad\b/);
  const code8 = state1.slice(-9).replace("-", "");
  expect(code8).toMatch(DC_CODE_RE);
  expect(/[A-Z]/.test(code8) && /[2-9]/.test(code8)).toBe(true);
  expect(put1.reqBody).not.toContain(code8);   // der Code verlässt den Browser nie
  const note = p1.locator("#draft-code");
  await expect(note).toHaveText(dcNote(code8, r1.savedAt, r1.expiresAt));
  await expect(note).toHaveAttribute("role", "status");
  await expect(note.locator("b.dcode")).toHaveText(dcShown(code8));
  expect(await note.evaluate((e) => e.closest("header.sheet-head") !== null && e.getBoundingClientRect().height > 0)).toBe(true);
  await expectOnlyTtShort(p1, "Schreibbereich nach dem Online-Sichern");   // zur Tippzeit-Messung weiter nur der eine Satz der Kurzfassung
  // die Kennung ist aus dem Code abgeleitet (hier unabhängig nachgerechnet), der Umschlag enthält genau den Datensatz der PDF
  const k = dcKeysOf(code8);
  expect(b1.id).toBe(k.id);
  const ds1 = draftDataset(pdf1), { savedOnlineAt: at1, savedOnlineUntil: until1, ...ds1Rest } = ds1;
  expect(ds1).toMatchObject({ v: 1, kind: "feibeitsblatt-draft", code, sheetTitle: "Online sichern", person: V.person, answers: [V.a1, V.a2], saveCode: code8 });
  expect([at1, until1]).toEqual([r1.savedAt, r1.expiresAt]);
  expect(dcDecrypt(k.key, b1.envelope)).toEqual(ds1Rest);
  expect(ds1.typing).toBeUndefined();   // Tippzeiten stehen nicht im Zwischenstand – also auch nicht online (TT_KEEP_IN_DRAFT aus)
  // … und so steht er auch im Zwischenstand dieses Geräts (Code, Zeitpunkt, Frist)
  expect(await draftOfPage(p1)).toMatchObject({ saveCode: code8, savedOnlineAt: r1.savedAt, savedOnlineUntil: r1.expiresAt });
  // die PDF: ganz oben rot und fett der Code (deutlich größer als der Fließtext), darunter rot die Frist – sonst wie bisher, Seite 1 wie bisher
  const txt1 = pdf1.toString("latin1"), ops1 = pdfTextOps(txt1), RED_PDF = "0.75 0.1 0.1";
  pdfStructure(pdf1, 10);
  expect(txt1).toMatch(/\/Type \/Pages \/Kids \[3 0 R 11 0 R[\d R]*\] \/Count \d+ >>/);
  expect(ops1[0]).toEqual({ color: RED_PDF, bold: true, size: 20, text: "Zwischenstand-Code: " + dcShown(code8) });
  const title1 = ops1.findIndex((o) => o.text === "Zwischenstand für ein Feibeitsblatt");
  expect(title1).toBeGreaterThan(1);
  expect(ops1.slice(1, title1).every((o) => o.color === RED_PDF && !o.bold && o.size === 11)).toBe(true);
  expect(ops1.slice(1, title1).map((o) => o.text).join(" ")).toBe("Mit diesem Code lädst du diesen Zwischenstand bis zum " + deDate(r1.expiresAt) +
    " auf der Startseite von Feibeitsblatt wieder – ohne die Datei hochzuladen. Gib ihn dort in das Feld „Code“ ein.");
  expect(ops1.slice(title1).some((o) => o.color === RED_PDF)).toBe(false);   // danach geht es wie bisher weiter
  expect([ops1[title1].color, ops1[title1].bold, ops1[title1].size]).toEqual(["0.1 0.1 0.1", true, 21]);
  const shown1 = pdfShownText(pdf1);
  for (const x of ["So arbeitest du weiter:", "Klicke dort auf „Zwischenstand-PDF hochladen“ und wähle diese Datei aus.",
    "Die Datei enthält deine Antworten lesbar und deinen Zwischenstand-Code: Wer den Code kennt, kann deinen online gesicherten Zwischenstand laden. Gib Datei und Code nicht weiter und lade die Datei nirgendwo sonst hoch.",
    "Online liegt der Stand vom " + deDate(r1.savedAt) + ", " + deClock(r1.savedAt) + " Uhr – was du danach schreibst, erst nach erneutem Sichern.", "Dein Zwischenstand-Code bleibt derselbe, eine ältere Datei enthält nur den älteren Stand.",
    "Diese Datei kannst du weiterhin hochladen (siehe oben) – zum Beispiel, wenn der online gesicherte Stand schon gelöscht ist."]) expect(shown1, x).toContain(x);
  // der Server: eine Zeile zu diesem Blatt – unter einem Hash der Kennung (nicht der Kennung selbst), mit Zeitpunkt, Größe und genau dem Umschlag; kein Klartext
  let rows = await rowsOf();
  expect(rows.length).toBe(1);
  expect(rows[0].id).toMatch(/^[0-9a-f]{64}$/);
  expect(rows[0].id).not.toBe(b1.id);
  expect([rows[0].sheet_code, rows[0].saved_at, rows[0].bytes]).toEqual([code, r1.savedAt, rows[0].data.length]);
  expect(JSON.parse(rows[0].data)).toEqual(b1.envelope);
  expect(Object.keys((await d1Query("SELECT * FROM drafts LIMIT 1"))[0]).sort()).toEqual(["bytes", "data", "id", "saved_at", "sheet_code"]);   // kein Name, keine Kennung der Bearbeitung
  for (const x of ["Verantwortung", "Hund", "Vio", code8]) expect(JSON.stringify(rows), x).not.toContain(x);

  /* ---------- B. frisches Gerät: der Code (klein, mit Bindestrich) lädt genau diesen Stand; weiterschreiben, erneut sichern → ersetzt ---------- */
  const s2 = await openPage(browser), p2 = s2.page;
  await enterCode(p2, dcShown(code8).toLowerCase());
  await expect(p2.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(p2.locator("#who-name")).toHaveText("Vio · La · 21.09. · Klasse 9c");
  await expect(p2.locator("#sheet-title")).toHaveText("Online sichern");
  expect([await p2.inputValue("#a-1"), await p2.inputValue("#a-2")]).toEqual([V.a1, V.a2]);
  await expect(p2.locator("#save-state")).toHaveText("Online gesicherten Zwischenstand übernommen");
  await expect(p2.locator("#draft-code")).toHaveText(dcNote(code8, r1.savedAt, r1.expiresAt));   // derselbe Code gilt hier weiter
  const [load2] = await s2.calls((r) => r.path === "/api/draft/load");
  expect([load2.method, load2.status, JSON.parse(load2.reqBody)]).toEqual(["POST", 200, { id: k.id }]);   // an den Server geht nur die Kennung
  const l2 = JSON.parse(load2.body);
  expect(Object.keys(l2).sort()).toEqual(["code", "days", "envelope", "expiresAt", "ok", "savedAt"]);
  expect([l2.code, l2.savedAt, l2.expiresAt, l2.envelope]).toEqual([code, r1.savedAt, r1.expiresAt, b1.envelope]);
  expect(await draftOfPage(p2)).toMatchObject({ answers: [V.a1, V.a2], attempt: ds1.attempt, saveCode: code8, savedOnlineAt: r1.savedAt, savedOnlineUntil: r1.expiresAt });   // sofort auf diesem Gerät gespeichert
  await typeAt(p2, "#a-2", V.more);
  const [dl2] = await Promise.all([p2.waitForEvent("download"), p2.click("#ed-pdf")]);
  const pdf2 = await readFile(await dl2.path()), ds2 = draftDataset(pdf2);
  const [put2] = await draftCalls(s2, "PUT");
  const b2 = JSON.parse(put2.reqBody), r2 = JSON.parse(put2.body);
  expect([put2.status, b2.id, b2.code]).toEqual([200, k.id, code]);   // dieselbe Kennung: der Online-Stand wird ersetzt
  expect(r2.savedAt).toBeGreaterThan(r1.savedAt);
  await expect(p2.locator("#save-state")).toHaveText("Zwischenstand online und als PDF-Datei gesichert – dein Zwischenstand-Code: " + dcShown(code8));
  await expect(p2.locator("#draft-code")).toHaveText(dcNote(code8, r2.savedAt, r2.expiresAt));
  expect(ds2).toMatchObject({ answers: [V.a1, V.a2 + V.more], saveCode: code8, savedOnlineAt: r2.savedAt, savedOnlineUntil: r2.expiresAt });
  expect(pdfShownText(pdf2).startsWith("Zwischenstand-Code: " + dcShown(code8) + " ")).toBe(true);
  expect(dcDecrypt(k.key, b2.envelope).answers).toEqual([V.a1, V.a2 + V.more]);
  rows = await rowsOf();
  expect(rows.length).toBe(1);   // ersetzt, nicht zusätzlich
  expect([rows[0].saved_at, JSON.parse(rows[0].data)]).toEqual([r2.savedAt, b2.envelope]);

  /* ---------- C. Gerät 1 hat inzwischen weitergeschrieben (neuerer Stand auf dem Gerät): Rückfrage wie bei der PDF-Datei ---------- */
  await typeAt(p1, "#a-1", " Nachtrag auf Gerät 1.");
  await expect.poll(async () => (await draftOfPage(p1)).answers[0]).toBe(V.a1 + " Nachtrag auf Gerät 1.");
  await p1.reload();
  await expect(p1.locator("#resume-box")).toBeVisible();
  await enterCode(p1, code8);   // ohne Bindestrich
  expect(await confirmDialog(p1, "Neuerer Zwischenstand auf diesem Gerät", false)).toMatch(/^Auf diesem Gerät liegt schon ein Zwischenstand von \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr; der online gesicherte Stand ist von \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr\. Welchen Stand möchtest du verwenden\?$/);
  await expect(p1.locator("#screen-editor")).toHaveClass(/active/);   // „Neueren Stand von diesem Gerät“: der Stand des Geräts, sein Code bleibt
  await expect(p1.locator("#save-state")).toHaveText("Zwischenstand von diesem Gerät wiederhergestellt");
  expect(await p1.inputValue("#a-1")).toBe(V.a1 + " Nachtrag auf Gerät 1.");
  // der Code ist nach dem Neuladen wieder da (aus dem Zwischenstand des Geräts) – mit dem Zeitpunkt, zu dem der Online-Stand zuletzt gesichert wurde (laut Server: auf dem anderen Gerät)
  await expect(p1.locator("#draft-code")).toHaveText(dcNote(code8, r2.savedAt, r2.expiresAt));
  await expect.poll(async () => (await draftOfPage(p1)).savedOnlineAt).toBe(r2.savedAt);
  // „Abbrechen“: löscht nur den Stand dieses Geräts – der Dialog sagt, dass der online gesicherte bleibt (mit Code und Frist)
  await p1.click("#ed-cancel");
  expect(await confirmDialog(p1, "Zwischenstand löschen?")).toBe("Deine Antworten und Angaben werden von diesem Gerät gelöscht und nicht abgegeben. Das lässt sich nicht rückgängig machen. " +
    "Dein online gesicherter Zwischenstand (Stand vom " + deDate(r2.savedAt).slice(0, 6) + " um " + deClock(r2.savedAt) + " Uhr) wird dabei nicht gelöscht: Mit deinem Zwischenstand-Code " + dcShown(code8) +
    " kannst du ihn bis zum " + deDate(r2.expiresAt) + " auf der Startseite wieder laden.");
  await expect(p1.locator("#screen-start")).toHaveClass(/active/);
  await expect(p1.locator("#resume-box")).toBeHidden();
  expect(await p1.evaluate(() => Object.keys(localStorage).filter((x) => x.startsWith("feibeitsblatt:")))).toEqual([]);
  expect(await draftCalls(s1, "DELETE")).toEqual([]);
  expect((await rowsOf()).length).toBe(1);
  // … und er lädt sich mit dem Code wieder: jetzt der zuletzt (auf dem anderen Gerät) gesicherte Stand, ohne Rückfrage
  await enterCode(p1, dcShown(code8));
  await expect(p1.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  expect([await p1.inputValue("#a-1"), await p1.inputValue("#a-2")]).toEqual([V.a1, V.a2 + V.more]);
  await expect(p1.locator("#save-state")).toHaveText("Online gesicherten Zwischenstand übernommen");
  await expect(p1.locator("#draft-code")).toHaveText(dcNote(code8, r2.savedAt, r2.expiresAt));

  /* ---------- D. falscher Code: Meldung auf der Startseite, nichts geöffnet ---------- */
  const s3 = await openPage(browser), p3 = s3.page;
  const wrong = code8.slice(0, 7) + (code8[7] === "A" ? "B" : "A");
  await enterCode(p3, wrong);
  await expect(p3.locator("#start-err")).toHaveText(DC_NOT_FOUND);
  await expect(p3.locator("#start-status")).toHaveText("");
  await expect(p3.locator("#screen-start")).toHaveClass(/active/);
  await expect(p3.locator("#start-btn")).toBeEnabled();
  const [miss] = await s3.calls((r) => r.path === "/api/draft/load");
  expect([miss.status, JSON.parse(miss.body).code]).toEqual([404, "draft_not_found"]);
  expect(JSON.parse(miss.reqBody).id).not.toBe(k.id);
  await closePage(s3);

  /* ---------- E. Online-Speichern scheitert: die PDF entsteht trotzdem – ohne Code-Zeile, die Statuszeile sagt es ---------- */
  await typeAt(p2, "#a-1", " Später.");
  await p2.route("**/api/draft", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Auf dem Server ist ein Fehler aufgetreten.", code: "server_error" }) }));
  const [dl3] = await Promise.all([p2.waitForEvent("download"), p2.click("#ed-pdf")]);
  const pdf3 = await readFile(await dl3.path()), txt3 = pdf3.toString("latin1");
  await expect(p2.locator("#save-state")).toHaveText("Zwischenstand nur als PDF-Datei gesichert – online hat es nicht geklappt (der Server hat ihn nicht angenommen). Die Datei kannst du wie bisher unter „Zwischenstand-PDF hochladen“ hochladen.");
  await expect(p2.locator("#save-state")).toHaveClass(/\bbad\b/);
  pdfStructure(pdf3, 10);
  expect(txt3).not.toContain("0.75 0.1 0.1 rg");
  expect(pdfShownText(pdf3)).not.toMatch(/Zwischenstand-Code|online gesichert|Online liegt|weiterhin hochladen/);   // (der Titel des Blattes heißt „Online sichern“)
  expect(pdfShownText(pdf3).startsWith("Zwischenstand für ein Feibeitsblatt ")).toBe(true);
  expect(pdfShownText(pdf3)).toContain("Die Datei enthält deine Antworten lesbar. Gib sie nicht weiter und lade sie nirgendwo sonst hoch.");
  // der Datensatz der Datei: der neue Stand, weiter mit dem Code (und dem Zeitpunkt des letzten gelungenen Sicherns) – sie bleibt hochladbar
  expect(draftDataset(pdf3)).toMatchObject({ answers: [V.a1 + " Später.", V.a2 + V.more], saveCode: code8, savedOnlineAt: r2.savedAt, savedOnlineUntil: r2.expiresAt });
  await expect(p2.locator("#draft-code")).toHaveText(dcNote(code8, r2.savedAt, r2.expiresAt));   // online liegt weiter der Stand von vorhin
  await p2.unroute("**/api/draft");
  // … ebenso ohne Verbindung
  await p2.route("**/api/draft", (route) => route.abort("failed"));
  const [dl4] = await Promise.all([p2.waitForEvent("download"), p2.click("#ed-pdf")]);
  expect((await readFile(await dl4.path())).toString("latin1")).not.toContain("0.75 0.1 0.1 rg");
  await expect(p2.locator("#save-state")).toHaveText("Zwischenstand nur als PDF-Datei gesichert – online hat es nicht geklappt (keine Verbindung zum Server). Die Datei kannst du wie bisher unter „Zwischenstand-PDF hochladen“ hochladen.");
  await p2.unroute("**/api/draft");
  expect((await rowsOf())[0].saved_at).toBe(r2.savedAt);
  // die Datei ohne Code-Zeile lässt sich wie bisher hochladen (frisches Gerät) – dort gilt derselbe Code weiter
  const s4 = await openPage(browser), p4 = s4.page;
  await p4.setInputFiles("#start-pdf-file", { name: "stand.pdf", mimeType: "application/pdf", buffer: pdf3 });
  await expect(p4.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(p4.locator("#save-state")).toHaveText("Zwischenstand aus der PDF-Datei übernommen");
  expect(await p4.inputValue("#a-1")).toBe(V.a1 + " Später.");
  await expect(p4.locator("#draft-code")).toHaveText(dcNote(code8, r2.savedAt, r2.expiresAt));
  expect(await s4.calls((r) => r.path.startsWith("/api/draft"))).toEqual([]);
  await closePage(s4);

  /* ---------- F. nach der Abgabe: die Seite löscht den Online-Stand (DELETE mit der Kennung), der Code lädt nichts mehr ---------- */
  await p2.click("#submit-btn");
  await confirmDialog(p2, "Jetzt abgeben?", true, { check: "none" });
  await expect(p2.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect.poll(async () => (await draftCalls(s2, "DELETE")).length).toBe(1);
  const [del] = await draftCalls(s2, "DELETE");
  expect([del.status, JSON.parse(del.reqBody), JSON.parse(del.body)]).toEqual([200, { id: k.id }, { ok: true, deleted: 1 }]);
  expect(await rowsOf()).toEqual([]);
  await expectOnlyTtShort(p2, "Bestätigung", 0);
  await p2.click("#done-btn");
  await expect(p2.locator("#screen-start")).toHaveClass(/active/);
  await enterCode(p2, dcShown(code8));
  await expect(p2.locator("#start-err")).toHaveText(DC_NOT_FOUND);
  await closePage(s2);

  /* ---------- G. mit dem Blatt gelöscht: Gerät 1 (weiß nichts von der Abgabe) sichert noch einmal – dann löscht die Lehrkraft das Blatt ---------- */
  const [dl5] = await Promise.all([p1.waitForEvent("download"), p1.click("#ed-pdf")]);
  expect(draftDataset(await readFile(await dl5.path())).saveCode).toBe(code8);
  await expect(p1.locator("#save-state")).toHaveText("Zwischenstand online und als PDF-Datei gesichert – dein Zwischenstand-Code: " + dcShown(code8));
  expect((await rowsOf()).length).toBe(1);
  await t.page.click("#b-res-back");
  await expect(t.page.locator("#t-sel-code")).toHaveText(shown);
  await t.page.click("#t-del-sheet");
  expect(await confirmDialog(t.page, "Feibeitsblatt löschen?")).toContain("Der Code wird ungültig. Auch Zwischenstände, die Schüler:innen zu diesem Feibeitsblatt online gesichert haben, werden dabei gelöscht (ihre Zwischenstand-PDF-Dateien bleiben).");
  await expect(t.page.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  expect(await rowsOf()).toEqual([]);
  const s5 = await openPage(browser);
  await enterCode(s5.page, code8);
  await expect(s5.page.locator("#start-err")).toHaveText(DC_NOT_FOUND);
  await closePage(s5);
  // Gerät 1 sichert danach noch einmal: das Blatt gibt es nicht mehr – nur die Datei
  const [dl6] = await Promise.all([p1.waitForEvent("download"), p1.click("#ed-pdf")]);
  expect((await readFile(await dl6.path())).toString("latin1")).not.toContain("0.75 0.1 0.1 rg");
  await expect(p1.locator("#save-state")).toHaveText("Zwischenstand nur als PDF-Datei gesichert – online hat es nicht geklappt (dieses Feibeitsblatt gibt es auf dem Server nicht mehr). Die Datei kannst du wie bisher unter „Zwischenstand-PDF hochladen“ hochladen.");
  await closePage(s1);
  await closePage(t);
});

test("3i Laufender Zwischenstand: Einzelarbeit schickt den Stand verschlüsselt an die Lehrkraft (nur bei Änderungen, ohne Fotos, mit Tippzeiten bzw. nach Widerspruch ohne) → in der Übersicht grau, aktualisiert sich selbst, Details bleiben offen → die Abgabe ersetzt ihn; Gruppen senden nichts; Abbrechen und Löschen", async ({ browser }) => {
  test.setTimeout(300_000);
  const MS = 2000;   // Takt in diesem Test (sonst 30 s); der Server nimmt trotzdem höchstens alle 20 s eine Fassung (zurückdatiert, siehe back())
  const PROG_NOTE = "Deine Lehrkraft sieht deinen Zwischenstand schon, während du schreibst: Etwa alle 30 Sekunden schickt diese Seite ihn verschlüsselt an sie – nur sie kann ihn lesen.";
  const t = await openPage(browser, { progress: MS }), tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Laufender Zwischenstand");
  await tp.fill("#bq-1", "Was bedeutet Zivilcourage?");
  await tp.fill("#bq-2", "Nenne ein Beispiel.");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-subs-sum")).toHaveText("Noch keine Abgaben.");
  await expect(tp.locator("#t-subs-auto")).toHaveText(/^Zuletzt aktualisiert um \d\d:\d\d:\d\d Uhr – die Liste aktualisiert sich alle 30 Sekunden\.$/);
  const rowsOf = () => d1Query(`SELECT id, stage, attempt, envelope, received_at FROM submissions WHERE sheet_code='${code}' ORDER BY id`);
  const back = () => d1Query(`UPDATE submissions SET received_at=received_at-60000 WHERE sheet_code='${code}' AND stage='live'`);   // Drossel (20 s) umgehen
  const priv = await teacherPriv();
  const progOf = (pp) => pp.calls((r) => r.path === "/api/progress");

  /* ---------- A. Einzelarbeit: Hinweis, Datenschutz, erst nach dem ersten Zeichen gesendet ---------- */
  const s1 = await openPage(browser, { progress: MS }), p1 = s1.page;
  await enterCode(p1, shown);
  await chooseSingle(p1);
  await expect(p1.locator("#p-klasse-hint")).toHaveText("z. B. 8b oder E1. Schon während du schreibst, schickt diese Seite deine Angaben mit deinem Zwischenstand etwa alle 30 Sekunden verschlüsselt an deine Lehrkraft – nur sie kann sie lesen.");
  await expect(p1.locator("#p-privacy-short")).toContainText("Schon während du schreibst, schickt diese Seite deinen Zwischenstand etwa alle 30 Sekunden verschlüsselt an deine Lehrkraft. Nur wenn du deinen Zwischenstand online sicherst");
  await fillPerson(p1, { vorname: "zoe", nachname: "ar", geb: "--03-14", klasse: "9a" });
  await expect(p1.locator("#prog-note")).toHaveText(PROG_NOTE);
  await expect(p1.locator("#privacy")).toContainText("Dein Zwischenstand liegt bis zur Abgabe auf diesem Gerät (ist er älter als 7 Tage, löscht ihn diese Seite beim nächsten Aufruf in diesem Browser) und geht etwa alle 30 Sekunden verschlüsselt an deine Lehrkraft (ohne Fotos und Zeichnungen; deine Abgabe ersetzt ihn dort) – auf einem geteilten Gerät also bitte abgeben");
  const full = await p1.locator("#privfull-ed").textContent();
  for (const x of ["Bei Einzelarbeit schickt diese Seite deinen Zwischenstand schon beim Schreiben etwa alle 30 Sekunden (nur wenn sich etwas geändert hat) verschlüsselt an deine Lehrkraft",
    "dein Zwischenstand (auch der online gesicherte und der laufende, den diese Seite bei Einzelarbeit an deine Lehrkraft schickt)",
    "sie stehen im laufenden Zwischenstand bei deiner Lehrkraft und in der Abgabe",
    "Zum laufenden Zwischenstand bei Einzelarbeit gehören deine Angaben, deine Antworten in ihrer jetzigen Fassung samt Tippzeiten (nach einem Widerspruch ohne) und der Zeitpunkt – keine Fotos und Zeichnungen",
    "Den laufenden Zwischenstand ersetzt jedes neue Senden; deine Abgabe ersetzt ihn ganz.",
    "Bei Einzelarbeit geht er beim Schreiben außerdem automatisch an deine Lehrkraft – das lässt sich nicht abschalten.",
    "Deinen laufenden Zwischenstand bei deiner Lehrkraft ersetzt sie beim nächsten Senden durch einen ohne Tippzeiten",
    "Deinen laufenden Zwischenstand kann deine Lehrkraft lesen und löschen"]) expect(full, x).toContain(x);
  await p1.waitForTimeout(MS * 2);
  expect(await progOf(s1)).toEqual([]);   // noch nichts geschrieben: nichts gesendet
  const A1 = "Zivilcourage heißt, für andere einzustehen.";
  await typeAt(p1, "#a-1", A1, { delay: 30 });
  await expect.poll(async () => (await progOf(s1)).filter((r) => r.status === 200).length, { timeout: 20_000 }).toBeGreaterThan(0);
  const [c1] = (await progOf(s1)).filter((r) => r.status === 200);
  const b1 = JSON.parse(c1.reqBody);
  expect(Object.keys(b1).sort()).toEqual(["attempt", "code", "envelope"]);
  expect(b1.code).toBe(code);
  expect(b1.attempt).toMatch(/^[0-9a-f]{16}$/);
  expect(Object.keys(b1.envelope).sort()).toEqual(["ct", "ek", "iv", "v"]);
  expect(c1.reqBody).not.toContain("Zivilcourage");   // nur verschlüsselt
  let rows = await rowsOf();
  expect(rows.map((r) => [r.stage, r.attempt])).toEqual([["live", b1.attempt]]);
  const pay1 = await openEnvelope(priv, JSON.parse(rows[0].envelope));
  expect(pay1.stage).toBe("live");
  expect(pay1.person).toEqual({ vorname: "Zoe", nachname: "Ar", geburtsdatum: "--03-14", klasse: "9a" });
  expect(pay1.answers).toEqual([{ first: null, final: A1 }, { first: null, final: "" }]);
  expect(pay1.feedback).toBe(null);
  expect(typeof pay1.typing.answers[0].final).toBe("string");   // Tippzeiten (Base64) der ersten Antwort
  expect(pay1.typing.answers[1].final).toBe(null);
  // unverändert: nichts mehr gesendet
  const n1 = (await progOf(s1)).length;
  await p1.waitForTimeout(MS * 2);
  expect((await progOf(s1)).length).toBe(n1);

  /* ---------- B. Lehrkraft: grau, aktualisiert sich selbst, aufgeklappte Details bleiben offen ---------- */
  const live = tp.locator("#t-subs-body tr.main.row-live");
  await expect(live).toHaveCount(1, { timeout: 20_000 });
  await expect(tp.locator("#t-subs-sum")).toHaveText("Noch keine Abgabe · 1 laufender Zwischenstand (noch nicht abgegeben)");
  await expect(tp.locator("#t-subs-legend")).toContainText("Grau = laufender Zwischenstand bei Einzelarbeit (noch nicht abgegeben;");
  await expect(live.locator("td").nth(1)).toHaveText("Ar");
  expect(await live.locator("td").nth(1).evaluate((el) => getComputedStyle(el).color)).toBe("rgb(111, 103, 90)");   // --muted
  await expect(live.locator(".sr-only")).toHaveText("Laufender Zwischenstand – noch nicht abgegeben");
  await expect(tp.locator("#t-sheets-body tr.selected .st-live")).toHaveText(" +1 laufender Zwischenstand");
  await live.click();
  const det = tp.locator("#t-subs-body tr.details:not(.hidden)");
  await expect(det.locator(".dmeta")).toHaveText(/^Laufender Zwischenstand – noch nicht abgegeben, zuletzt gesendet am .+/);
  await expect(det.locator(".dlive")).toHaveText("Diese Schülerin oder dieser Schüler arbeitet in Einzelarbeit an diesem Feibeitsblatt und hat noch nicht abgegeben. Gezeigt wird der zuletzt gesendete Stand (etwa alle 30 Sekunden, solange sich etwas ändert) – ohne Fotos und Zeichnungen und ohne KI-Feedback. Die Abgabe ersetzt diesen Eintrag.");
  await expect(det.locator("table.cmp th").first()).toHaveText("Aktueller Stand (noch nicht abgegeben)");
  await expect(det.locator("table.cmp td").first()).toHaveText(A1);
  expect(await det.locator("table.cmp td span[class^='tt-']").count()).toBeGreaterThan(0);   // Tippzeiten als Färbung
  await expect(det.locator(".dpdf")).toHaveCount(0);   // keine Lösungs-PDF vor der Abgabe
  const A1b = " Auch im Alltag.";
  await typeAt(p1, "#a-1", A1b);
  await back();
  await expect(det.locator("table.cmp td").first()).toHaveText(A1 + A1b, { timeout: 20_000 });   // dieselbe Zeile aktualisiert, die Details bleiben offen
  await expect(tp.locator("#t-subs-body tr.main.row-live")).toHaveAttribute("aria-expanded", "true");
  rows = await rowsOf();
  expect(rows.map((r) => r.stage)).toEqual(["live"]);   // ersetzt, nicht zusätzlich
  // „Jetzt aktualisieren“
  await tp.click("#t-subs-refresh");
  await expect(tp.locator("#t-subs-auto")).toHaveText(/^Zuletzt aktualisiert um \d\d:\d\d:\d\d Uhr/);

  /* ---------- C. Widerspruch gegen die Tippzeit-Messung: der laufende Zwischenstand kommt ohne Tippzeiten ---------- */
  await p1.locator("#privfull-ed summary").click();
  await back();
  await p1.locator("#privfull-ed-d-ttoff").check();
  await expect.poll(async () => { const r = await rowsOf(); return r.length === 1 ? (await openEnvelope(priv, JSON.parse(r[0].envelope))).typing : null; }, { timeout: 20_000 }).toEqual({ v: 1, optOut: true });
  await p1.locator("#privfull-ed summary").click();

  /* ---------- D. Gruppe (live): nie ein laufender Zwischenstand ---------- */
  const g = await openPage(browser, { progress: MS }), gp = g.page;
  await enterCode(gp, shown);
  await startGroupHost(gp, ["MaxMu", "LiMu"], "9a");
  await openGroupSheet(gp);
  await expect(gp.locator("#prog-note")).toBeHidden();
  await typeAt(gp, "#a-1", "Gemeinsam schreiben wir.");
  await gp.waitForTimeout(MS * 3);
  expect(await progOf(g)).toEqual([]);
  await closePage(g);

  /* ---------- E. Abbrechen: der Dialog sagt, dass die Lehrkraft den Stand schon hat; die Lehrkraft löscht ihn ---------- */
  const s2 = await openPage(browser, { progress: MS }), p2 = s2.page;
  await enterCode(p2, shown);
  await fillPerson(p2, { vorname: "ben", nachname: "ko", geb: "--07-01", klasse: "9a" });
  await typeAt(p2, "#a-2", "Ein Beispiel aus dem Bus.");
  await expect.poll(async () => (await progOf(s2)).filter((r) => r.status === 200).length, { timeout: 20_000 }).toBeGreaterThan(0);
  await p2.click("#ed-cancel");
  expect(await confirmDialog(p2, "Zwischenstand löschen?", false)).toContain(" Deinen laufenden Zwischenstand hat deine Lehrkraft schon verschlüsselt bekommen; er bleibt dort, bis sie ihn löscht oder die Löschfrist abläuft.");
  await closePage(s2);
  await expect(tp.locator("#t-subs-body tr.main.row-live")).toHaveCount(2, { timeout: 20_000 });
  await expect(tp.locator("#t-subs-body tr.main.row-live").nth(0).locator("td").nth(1)).toHaveText("Ar");   // aufgeklappt geblieben
  await expect(tp.locator("#t-subs-body tr.main.row-live").nth(0)).toHaveAttribute("aria-expanded", "true");
  const ko = tp.locator("#t-subs-body tr.main.row-live", { hasText: "Ko" });
  await ko.click();
  await tp.locator("#t-subs-body tr.details:not(.hidden) button", { hasText: "Diesen Eintrag löschen" }).last().click();
  const delText = await confirmDialog(tp, "Diesen Eintrag löschen?");
  expect(delText).toContain("Der laufende Zwischenstand von Ko · Ben (Geburtstag 01.07., Klasse 9a) vom ");
  expect(delText).toContain(" Schreibt die Person danach weiter, kommt mit dem nächsten Senden wieder ein laufender Zwischenstand.");
  await expect(tp.locator("#t-subs-body tr.main.row-live")).toHaveCount(1);
  expect((await rowsOf()).map((r) => r.stage)).toEqual(["live"]);

  /* ---------- F. Abgabe ersetzt den laufenden Zwischenstand; danach nichts mehr gesendet ---------- */
  await submit(p1);
  rows = await rowsOf();
  expect(rows.map((r) => [r.stage, r.attempt])).toEqual([["final", b1.attempt]]);
  await expect(tp.locator("#t-subs-body tr.main.row-final")).toHaveCount(1, { timeout: 20_000 });
  await expect(tp.locator("#t-subs-body tr.main.row-live")).toHaveCount(0);
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Abgabe");
  const n2 = (await progOf(s1)).length;
  await p1.waitForTimeout(MS * 2);
  expect((await progOf(s1)).length).toBe(n2);
  await closePage(s1);

  // aufräumen: Blatt löschen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("4 Lehrkraft: Anmelden → Abgaben eingeklappt (4 Spalten, sortiert) → Aufklappen zeigt erste und überarbeitete Fassung", async ({ browser }) => {
  const t = await openPage(browser);
  const { page } = t;
  await teacherLogin(page, PW);
  const row = page.locator("#t-sheets-body tr", { hasText: S.shown });
  await expect(row.locator("td").nth(4)).toHaveText(/^3 \+1 Erstversuch ohne Überarbeitung$/);   // „+1“ orange, Rest nur für Screenreader
  expect(await row.locator("td").nth(4).locator(".st-first").evaluate((e) => getComputedStyle(e).color)).toBe(ORANGE);
  await row.click();
  await expect(page.locator("#t-subs-sum")).toHaveText("3 Abgaben · 1 Erstversuch ohne Überarbeitung");
  // die Abgabenliste liefert je Eintrag finalEnv (finale KI-Rückmeldung älterer Abgaben) – seit dem 02.12.2026 gibt es keine mehr: null
  const listed = (await t.calls((e) => e.path === "/api/teacher/sheets/" + S.code + "/submissions" && e.method === "GET")).flatMap((e) => JSON.parse(e.body).submissions);
  expect(listed).toHaveLength(4);
  for (const x of listed) {
    expect(Object.keys(x).sort()).toEqual(["envelope", "finalEnv", "id", "receivedAt", "stage"]);
    if (x.finalEnv !== null) expect(Object.keys(JSON.parse(x.finalEnv)).sort()).toEqual(["ct", "ek", "iv", "v"]);
  }
  expect(listed.filter((x) => x.finalEnv !== null)).toEqual([]);
  await expect(page.locator("#t-subs-legend")).toBeVisible();
  await expect(page.locator("#t-subs-legend")).toHaveText("Grün = Abgabe nach der Überarbeitung · Orange = Erstversuch ohne Überarbeitung (nur KI-Feedback angefordert, noch nicht abgegeben)");

  // Kopf: schmale Pfeilspalte + genau vier sichtbare Datenspalten
  const heads = await page.$$eval("#t-subs thead th", (ths) => ths.map((th) => ({ text: th.textContent.trim(), arrow: th.classList.contains("arrowcol"),
    srOnly: !!th.querySelector(".sr-only"), w: th.getBoundingClientRect().width })));
  expect(heads).toHaveLength(5);
  expect(heads[0].arrow && heads[0].srOnly).toBe(true);
  expect(heads[0].w).toBeLessThan(60);
  expect(heads.slice(1).map((h) => h.text)).toEqual(["Kürzel Nachname", "Kürzel Vorname", "Geburtstag", "Klasse"]);

  // eingeklappt und sortiert nach Klasse, Nachname, Vorname (B: 7a vor A: 8b, obwohl A zuerst abgegeben hat)
  const mains = page.locator("#t-subs-body tr.main");
  await expect(mains).toHaveCount(4);
  for (let i = 0; i < 4; i++) await expect(mains.nth(i)).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#t-subs-body tr.details:visible")).toHaveCount(0);
  const cells = (i) => mains.nth(i).locator("td:not(.arrowcol)");
  await expect(cells(0)).toHaveText([B.person.nachname, B.person.vorname, fmtBd(B.person.geburtsdatum), B.person.klasse]);
  await expect(cells(1)).toHaveText([A.person.nachname, A.person.vorname, fmtBd(A.person.geburtsdatum), A.person.klasse]);
  await expect(cells(2)).toHaveText([C.person.nachname, C.person.vorname, fmtBd(C.person.geburtsdatum), C.person.klasse]);
  await expect(cells(3)).toHaveText([D.person.nachname, D.person.vorname, fmtBd(D.person.geburtsdatum), D.person.klasse]);
  await expect(page.locator("#t-subs-body")).not.toContainText(A.first[1]);   // Lösungen erst nach dem Aufklappen
  // Kürzel: grün bei Abgaben nach der Überarbeitung (A, B, C), orange beim Erstversuch ohne Überarbeitung (D); Screenreader-Text dazu
  for (let i = 0; i < 3; i++) {
    await expect(cells(i).nth(0)).toHaveClass("st-final"); await expect(cells(i).nth(1)).toHaveClass("st-final");
    expect(await cells(i).nth(0).evaluate((e) => getComputedStyle(e).color)).toBe(GREEN);
    await expect(mains.nth(i).locator(".arrowcol .sr-only")).toHaveText("Abgabe nach der Überarbeitung");
  }
  await expect(cells(3).nth(0)).toHaveClass("st-first"); await expect(cells(3).nth(1)).toHaveClass("st-first");
  expect(await cells(3).nth(0).evaluate((e) => getComputedStyle(e).color)).toBe(ORANGE);
  expect(await cells(3).nth(1).evaluate((e) => getComputedStyle(e).color)).toBe(ORANGE);
  expect(await cells(3).nth(2).evaluate((e) => getComputedStyle(e).color)).not.toBe(ORANGE);   // nur die Kürzel sind orange
  await expect(mains.nth(3).locator(".arrowcol .sr-only")).toHaveText("Erstversuch ohne Überarbeitung");

  // A aufklappen: je Aufgabe Spalte 1 = erste Eingabe (vor dem Feedback), Spalte 2 = überarbeitete Eingabe
  await mains.nth(1).click();
  await expect(mains.nth(1)).toHaveAttribute("aria-expanded", "true");
  const det = page.locator("#t-subs-body tr.details:visible");
  await expect(det).toHaveCount(1);
  await expect(det.locator(".dmeta")).toHaveText(/^Abgegeben am \d\d\.\d\d\.\d{4}, \d\d:\d\d · KI-Feedback am \d\d\.\d\d\.\d{4}, \d\d:\d\d · automatische Löschung ab dem \d\d\.\d\d\.\d{4}$/);
  const [, gotA, delA] = /^Abgegeben am (\d\d\.\d\d\.\d{4}).* automatische Löschung ab dem (\d\d\.\d\d\.\d{4})$/.exec(await det.locator(".dmeta").textContent()) || [];
  const dmy = (x) => { const [d, m, y] = x.split(".").map(Number); return Date.UTC(y, m - 1, d); };
  expect([DAYS - 1, DAYS]).toContain(Math.round((dmy(delA) - dmy(gotA)) / 864e5));   // Eingang + Frist (Ortszeit: bei Zeitumstellung kurz nach Mitternacht ein Tag weniger)
  await expect(page.locator("#t-subs-retention")).toHaveText("Abgaben und Erstversuche werden " + DAYS + " Tage nach dem Eingang automatisch gelöscht. Notieren Sie, was Sie länger brauchen (z. B. Bewertungen), außerhalb von Feibeitsblatt.");
  const tasks = det.locator(".dtask");
  await expect(tasks).toHaveCount(3);
  // je Aufgabe die Prüfungen gegen die Checkliste (A: Aufgaben 1 und 2 zweimal geprüft, Aufgabe 3 einmal) – die letzte grün/rot, der Verlauf, Hinweise
  const lastA = [A.final[0], A.final[1], A.first[2]];
  for (let i = 0; i < 3; i++) {
    const dt = tasks.nth(i);
    await expect(dt.locator(".task-label")).toHaveText("Aufgabe " + (i + 1));
    expect(await dt.locator(".dtask-text").textContent()).toBe(TASKS[i].text);
    await expect(dt.locator(".timgs .thumbbtn")).toHaveCount(i === 0 ? 2 : 0);   // Bilder der Aufgabe auch in der Detailansicht
    await expect(dt.locator(".tfiles .filebtn")).toHaveCount(i === 1 ? 1 : 0);   // … und die PDF-Datei
    await expect(dt.locator("table.cmp thead th")).toHaveText(["Erste Eingabe (vor dem KI-Feedback)", "Eingabe nach dem KI-Feedback"]);
    const td = dt.locator("table.cmp tbody td");
    await expect(td).toHaveCount(2);
    expect(await td.nth(0).textContent()).toBe(A.first[i]);
    if (A.final[i] === A.first[i]) expect(await td.nth(1).textContent()).toBe(A.final[i] + "(unverändert)");
    else expect(await td.nth(1).textContent()).toBe(A.final[i]);
    const fb = dt.locator(".dfb");
    await expect(fb.locator(".fb-head")).toHaveText(new RegExp("^KI-Feedback: " + (i < 2 ? 2 : 1) + " von 5 Prüfungen \\(zuletzt am \\d\\d\\.\\d\\d\\.\\d{4}, \\d\\d:\\d\\d\\)$"));
    await expect(fb.locator("ul.ck-list li .ck-text")).toHaveText(CK_MAIN[i]);
    expect(await fb.locator("ul.ck-list li").evaluateAll((l) => l.map((x) => x.classList.contains("ck-ok")))).toEqual(expectedCheck(CK_MAIN[i], lastA[i]));
  }
  const fb1 = (i) => tasks.nth(i).locator(".dfb");
  await expect(fb1(0).locator(".fb-note")).toHaveText(["Checkliste bei der letzten Prüfung:", "Verlauf: Prüfung 1: 1 von 3 erfüllt · Prüfung 2: 2 von 3 erfüllt",
    "Ausführlichere Hinweise zu Prüfung 2 (von einer KI erzeugt): " + expectedHint([false, true, true])]);
  expect(await aiMarks(fb1(0))).toEqual(["true", "feedback", AI_SOURCE]);   // KI-Kennzeichnung auch hier
  expect(await aiMarks(fb1(2))).toEqual(["true", "feedback", AI_SOURCE]);
  await expect(fb1(0).locator("li.ck-ok").first()).toHaveCSS("color", GREEN);
  await expect(fb1(0).locator("li.ck-miss").first()).toHaveCSS("color", CK_ORANGE);
  await expect(det).not.toContainText("ngesprochen");
  // keine finale KI-Rückmeldung (und kein Vermerk dazu)
  await expect(det.locator(".dfinal, .dfb2")).toHaveCount(0);
  await expect(det).not.toContainText("Finale KI-Rückmeldung");
  // Lösungs-PDF aus der Übersicht: dieselben Lösungen, die A nach der Abgabe bekam (Test 2) – nur „Lösungen“ statt „Meine Lösungen“ und
  // „Abgegebene Antwort:“; Dateiname mit Klasse, Kürzel und Abgabedatum, nie mit dem Geburtstag
  await expect(det.locator(".ddel button")).toHaveText(["Lösungs-PDF herunterladen", "Diesen Eintrag löschen"]);
  const [adl] = await Promise.all([page.waitForEvent("download"), det.locator("button.dpdf").click()]);
  const [dd, mm, yy] = gotA.split(".");
  expect(adl.suggestedFilename()).toBe(`Feibeitsblatt-Loesungen-${S.shown}-8b-MaxMu-${yy}-${mm}-${dd}.pdf`);
  const aBuf = await readFile(await adl.path());
  pdfStructure(aBuf);
  expect(aBuf.toString("latin1")).not.toContain("/Metadata ");   // keine KI-Kennzeichnung als XMP (nur Checkliste und Lösungsteil – ein sichtbarer Satz)
  expect(pdfShownText(aBuf)).toBe(S.solA.replace("Meine Lösungen – ", "Lösungen – ").split("Meine Antwort (abgegebene Fassung):").join("Abgegebene Antwort:"));
  expect(pdfShownText(aBuf)).not.toContain(fmtBd(A.person.geburtsdatum));
  await expect(page.locator("#t-subs-status")).toHaveText("");

  // C: ohne KI-Feedback abgegeben, weil die KI ausfiel → Hinweis mit Grund, nur eine Spalte (die abgegebene Fassung)
  await mains.nth(2).click();
  const detC = page.locator("#t-subs-body tr.details").nth(2);
  await expect(detC.locator(".moodle-hint:not(.dfinal)")).toHaveText("Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (KI nicht erreichbar).");
  await expect(detC.locator(".dfinal")).toHaveCount(0);
  await expect(detC.locator(".dmeta")).toHaveText(/^Abgegeben am \d\d\.\d\d\.\d{4}, \d\d:\d\d · ohne KI-Feedback zum Überarbeiten · automatische Löschung ab dem \d\d\.\d\d\.\d{4}$/);
  await expect(detC.locator(".dtask").nth(0).locator("table.cmp thead th")).toHaveText(["Abgegebene Fassung (ohne KI-Feedback zum Überarbeiten)"]);
  const tdC = detC.locator(".dtask").nth(0).locator("table.cmp tbody td");
  await expect(tdC).toHaveCount(1);
  expect(await tdC.nth(0).textContent()).toBe(C.first[0]);
  await expect(detC.locator(".dfb")).toHaveCount(0);
  const [cdl] = await Promise.all([page.waitForEvent("download"), detC.locator("button.dpdf").click()]);
  const cText = pdfShownText(await readFile(await cdl.path()));
  expect(cText).toContain("Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (KI nicht erreichbar).");
  expect(cText).not.toContain("Finale KI-Rückmeldung");
  expect(cText).toContain(SOL_CK_HEAD);   // die bestätigte Checkliste und die Musterlösungen der Lehrkraft
  expect(cText).toContain("Musterlösung der Mock-KI zu Aufgabe 1.");
  await mains.nth(2).click();

  // D: Erstversuch ohne Überarbeitung → Hinweis, Spalte 1 = erste Fassung, Spalte 2 „(noch nicht überarbeitet)“, Feedback dabei
  await mains.nth(3).click();
  const detD = page.locator("#t-subs-body tr.details").nth(3);
  await expect(detD.locator(".dmeta")).toHaveText(/^Erstversuch ohne Überarbeitung – noch nicht abgegeben · KI-Feedback am \d\d\.\d\d\.\d{4}, \d\d:\d\d · automatische Löschung ab dem \d\d\.\d\d\.\d{4}$/);
  await expect(detD.locator(".dmeta")).toHaveClass(/st-first/);
  await expect(detD.locator(".moodle-hint")).toContainText("hat das KI-Feedback angefordert, aber (noch) nicht abgegeben");
  const tdD = detD.locator(".dtask").nth(0).locator("table.cmp tbody td");
  expect(await tdD.nth(0).textContent()).toBe(D.first[0]);
  expect(await tdD.nth(1).textContent()).toBe("(noch nicht überarbeitet)");
  await expect(detD.locator(".dtask").nth(0).locator(".dfb ul.ck-list li .ck-text")).toHaveText(CK_MAIN[0]);
  expect(await detD.locator(".dtask").nth(0).locator(".dfb ul.ck-list li").evaluateAll((l) => l.map((x) => x.classList.contains("ck-ok")))).toEqual(expectedCheck(CK_MAIN[0], D.first[0]));
  await expect(detD.locator("button.dpdf")).toHaveCount(0);   // ein Erstversuch hat noch keine abgegebene Fassung
  await expect(detD.locator(".dfb2")).toHaveCount(0);
  await mains.nth(3).click();

  // Alle aufklappen / zuklappen; B: erste = letzte Fassung
  await page.click("#t-expand-all");
  await expect(page.locator("#t-subs-body tr.details:visible")).toHaveCount(4);
  await expect(page.locator("#t-expand-all")).toHaveText("Alle zuklappen");
  const bFirst = page.locator("#t-subs-body tr.details").nth(0).locator(".dtask").nth(0).locator("table.cmp tbody td");
  expect(await bFirst.nth(0).textContent()).toBe(B.first[0]);
  expect(await bFirst.nth(1).textContent()).toBe(B.final[0] + "(unverändert)");
  const detB = page.locator("#t-subs-body tr.details").nth(0);
  await expect(detB.locator(".dfb2")).toHaveCount(0);
  const [bdl] = await Promise.all([page.waitForEvent("download"), detB.locator("button.dpdf").click()]);
  const bBuf = await readFile(await bdl.path()), bText = pdfShownText(bBuf);
  expectSolPdf(bBuf.toString("latin1"), B.final.map((x, i) => ({ answer: x, points: CK_MAIN[i], model: "Musterlösung der Mock-KI zu Aufgabe " + (i + 1) + "." })), "Abgegebene Antwort:");
  for (const x of ["gilt auch für", "KI-Feedback zur ersten Fassung", "Erste Fassung"]) expect(bText, x).not.toContain(x);
  expect(bText).not.toContain("nicht an die Lehrkraft übermittelt");
  expect(bdl.suggestedFilename()).toMatch(/^Feibeitsblatt-Loesungen-[A-Z0-9]{3}-[A-Z0-9]{3}-7a-OezgUen-\d{4}-\d\d-\d\d\.pdf$/);   // Umlaute als ASCII
  await page.click("#t-expand-all");
  await expect(page.locator("#t-subs-body tr.details:visible")).toHaveCount(0);

  // „Als Vorlage verwenden“ nimmt die Bilder samt Anzeigeart mit
  await page.click("#t-template");
  await expect(page.locator("#tv-builder")).toBeVisible();
  const vRow = page.locator("#b-rows > tr").nth(0);
  await expect(vRow.locator(".bimg")).toHaveCount(2);
  await expect(vRow.locator(".bimg-mode").nth(0)).toHaveValue("thumb");
  await expect(vRow.locator(".bimg-mode").nth(1)).toHaveValue("inline");
  await expect(vRow.locator(".bimg").nth(0).locator(".bimg-meta")).toHaveText(/^1600 × 800 px · \d+ KB$/);
  await expect(vRow.locator(".bimg-alt").nth(0)).toHaveValue("Skizze: Zelle mit Zellkern");
  await expect(vRow.locator(".bmat-edit b")).toHaveText("Textauszug");
  await expect(vRow.locator(".bmat-edit a")).toHaveAttribute("href", LINK_URL2);
  const vRow2 = page.locator("#b-rows > tr").nth(1);   // … und die PDF-Datei (vom Server geladen)
  await expect(vRow2.locator(".bfile")).toHaveCount(1);
  await expect(vRow2.locator(".bfile-name")).toHaveText(PDF_NAME);
  await expect(vRow2.locator(".bfile .bimg-meta")).toHaveText("600 KB");
  await expect(page.locator("#b-err")).toHaveText("");
  // … und bis zum neuen Blatt: Bilder und PDF-Datei werden erneut hochgeladen (Reihenfolge, Art und Beschreibung bleiben)
  await clickGen(page);
  await expect(page.locator("#b-result")).toBeVisible();
  await expect(page.locator("#b-res-img")).toHaveText("2 Bilder und 1 PDF-Datei sind gespeichert.", { timeout: 60_000 });
  const newCode = (await page.locator("#b-res-code").textContent()).trim().replace("-", "");
  expect(newCode).not.toBe(S.code);
  const tUps = (await t.calls((r) => r.method === "POST" && r.path.endsWith("/images"))).map((r) => JSON.parse(r.body).image);
  expect(tUps.map((m) => [m.task, m.pos, m.mode, m.alt, m.w, m.h])).toEqual([[1, 0, "thumb", "Skizze: Zelle mit Zellkern", 1600, 800], [1, 1, "inline", "", 300, 450]]);
  const pub = await (await t.page.request.get("/api/sheet/" + newCode)).json();
  expect(pub.sheet.tasks[0].images.map((m) => [m.mode, m.w, m.h, m.alt])).toEqual([["thumb", 1600, 800, "Skizze: Zelle mit Zellkern"], ["inline", 300, 450, ""]]);
  expect(pub.sheet.tasks.map((x) => x.material)).toEqual(S.material);   // Material der Vorlage unverändert übernommen
  expect(pub.sheet.tasks.map((x) => x.files)).toEqual([[], [{ id: expect.stringMatching(/^[0-9a-f]{16}$/), name: PDF_NAME, bytes: PDF_BUF.length }], []]);
  expect(pub.sheet.tasks[1].files[0].id).not.toBe(S.pdf.id);
  const copied = await (await t.page.request.get("/api/sheet/" + newCode + "/files/" + pub.sheet.tasks[1].files[0].id + "?part=1")).json();
  expect(Buffer.from(copied.data, "base64").equals(PDF_BUF.subarray(512 * 1024))).toBe(true);
  // das Vorlagen-Blatt wieder löschen (die späteren Tests rechnen mit genau einem Blatt)
  await page.click("#b-res-back");
  await expect(page.locator("#t-sel-code")).toHaveText(newCode.slice(0, 3) + "-" + newCode.slice(3));
  await page.click("#t-del-sheet");
  await confirmDialog(page, "Feibeitsblatt löschen?");
  await expect(page.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await expect(page.locator("#t-sheets-body tr", { hasText: S.shown })).toHaveCount(1);
  await closePage(t);
});

// Stream mit Kennzeichen (z. B. „/FbBlob (…)“) aus einer von Feibeitsblatt erzeugten PDF: {start, len, dict}
function pdfStream(pdf, mark) {
  const s = pdf.toString("latin1"), j = s.indexOf(mark);
  expect(j, mark).toBeGreaterThan(0);
  const obj = s.lastIndexOf(" obj", j) + 4, st = s.indexOf("stream\n", j);
  const dict = s.slice(obj, st);
  return { obj, dict, start: st + 7, len: +/\/Length (\d+)/.exec(dict)[1] };
}
// Wie ein PDF-Programm, das neu speichert: Wörterbuch und Daten eines Streams ändern; lenRef = Länge als Verweis ans Dateiende
function editStream(pdf, mark, { dict = (d) => d, data = (b) => b, lenRef = 0 } = {}) {
  const x = pdfStream(pdf, mark), body = data(Buffer.from(pdf.subarray(x.start, x.start + x.len)));
  const d = dict(x.dict).replace(/\/Length \d+/, lenRef ? `/Length ${lenRef} 0 R` : "/Length " + body.length);
  const eof = pdf.toString("latin1").lastIndexOf("%%EOF");
  return Buffer.concat([pdf.subarray(0, x.obj), Buffer.from(d + "stream\n", "latin1"), body, pdf.subarray(x.start + x.len, eof),
    Buffer.from((lenRef ? `${lenRef} 0 obj\n${body.length}\nendobj\n` : "") + "%%EOF\n", "latin1")]);
}

test("4b Lehrkraft: Feibeitsblatt als PDF-Datei sichern → wieder hochladen → neuer Code mit denselben Aufgaben, Vorschlägen für die Checkliste, Material, Bildern und PDF-Dateien", async ({ browser }) => {
  const t = await openPage(browser);
  const { page } = t;
  await teacherLogin(page, PW);
  await expect(page.locator("#t-storage")).toHaveText(/^Bilder und PDF-Dateien aller Feibeitsblätter belegen \d+(,\d)? (KB|MB) von 200 MB\.$/);
  await expect(page.locator("#t-storage")).not.toHaveClass(/bad/);
  await page.locator("#t-sheets-body tr", { hasText: S.shown }).click();
  await expect(page.locator("#t-sel-meta")).toContainText("3 Aufgaben");

  // Sichern: Dateiname mit Code und Titel; sichtbar Aufgaben, Bilder (als JPEG) und Hinweis; im Hintergrund alles
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#t-export")]);
  expect(dl.suggestedFilename()).toBe(`Feibeitsblatt-${S.shown}-Das Gewissen - Ethik.pdf`);   // Titel nur ASCII („–“ → „-“)
  await expect(page.locator("#t-export-status")).toHaveText(/^Die PDF-Datei \(\d+(,\d)? (KB|MB)\) wird heruntergeladen\. Bewahren Sie sie gut auf – sie enthält auch Ihre Vorschläge für die Checkliste\.$/);
  const pdf = await readFile(await dl.path()), text = pdf.toString("latin1");
  expect(text.startsWith("%PDF-1.7")).toBe(true);
  expect((text.match(/\/Subtype \/Image /g) || []).length).toBe(2);   // beide Bilder sichtbar
  expect(text).toContain("/Filter /DCTDecode");
  expect(text).toContain("(Aufgabe 1) Tj");
  expect(text).toContain("(Nicht an Sch\\374ler:innen weitergeben");   // Warnung (fett, rot) – Umbruch je nach Breite
  expect(text).toContain("Vorschl\\344ge f\\374r die Checkliste");          // … die Datei enthält die Vorschläge für die Checkliste (ä = \344, ü = \374)
  expect(text).not.toContain("Musterl\\366sung");
  const dx = pdfStream(pdf, "/FbSheet 1");
  expect(dx.dict).toContain("/Filter /FlateDecode");
  const rec = JSON.parse(inflateSync(pdf.subarray(dx.start, dx.start + dx.len)).toString("utf8"));
  expect(rec).toMatchObject({ kind: "feibeitsblatt-sheet", v: 1, code: S.code, title: TITLE });
  expect(rec.exportId).toMatch(/^[0-9a-f]{16}$/);
  expect(rec.tasks.map((x) => [x.text, x.solution])).toEqual(TASKS.map((x) => [x.text, x.solution]));
  expect(rec.tasks.map((x) => x.material)).toEqual(S.material);
  expect(rec.tasks[0].images.map((m) => [m.mode, m.alt, m.mime, m.w, m.h])).toEqual(S.imgs.map((m) => [m.mode, m.alt, m.mime, m.w, m.h]));
  expect(rec.tasks.map((x) => x.images.length)).toEqual([2, 0, 0]);
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  expect(rec.tasks.map((x) => x.files)).toEqual([[], [{ ref: rec.exportId + "-3", name: PDF_NAME, bytes: PDF_BUF.length, sha256: sha(PDF_BUF) }], []]);
  expect(rec.tasks.some((x) => "videos" in x)).toBe(false);   // videos nur, wenn vorhanden (Sicherungen ohne Videos bleiben gleich)
  const blob = (ref) => { const x = pdfStream(pdf, "/FbBlob (" + ref + ")"); return pdf.subarray(x.start, x.start + x.len); };
  expect(blob(rec.tasks[1].files[0].ref).equals(PDF_BUF)).toBe(true);   // PDF-Datei unverändert angehängt
  for (const [k, m] of rec.tasks[0].images.entries()) {   // Bilder: Original-Bytes wie auf dem Server, Prüfsumme stimmt
    const srv = Buffer.from((await (await page.request.get("/api/sheet/" + S.code + "/images/" + S.imgs[k].id)).json()).data, "base64");
    expect(blob(m.ref).equals(srv)).toBe(true);
    expect([m.bytes, m.sha256]).toEqual([srv.length, sha(srv)]);
  }
  for (const p of [...A.first, ...A.final, A.person.vorname, A.person.geburtsdatum]) expect(JSON.stringify(rec)).not.toContain(p);   // keine Abgaben

  // eine fremde PDF und ein Zwischenstand von Schüler:innen → Meldung, der Editor öffnet sich nicht
  await page.setInputFiles("#t-import-file", { name: "fremd.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n") });
  await expect(page.locator("#t-import-status")).toHaveText("In dieser PDF-Datei steckt kein Feibeitsblatt. Bitte wählen Sie eine Datei, die Sie mit „Als PDF-Datei herunterladen“ gesichert haben.");
  await page.setInputFiles("#t-import-file", { name: "z.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n9 0 obj\n<< /Type /EmbeddedFile /FbDraft 1 /Length 2 >>\nstream\n{}\nendstream\nendobj\n%%EOF\n") });
  await expect(page.locator("#t-import-status")).toHaveText(/^Das ist ein Zwischenstand von Schüler:innen, kein gesichertes Feibeitsblatt\./);
  await expect(page.locator("#tv-overview")).toBeVisible();

  // ein beschädigtes Bild (Prüfsumme falsch) wird mit Hinweis weggelassen, der Rest geladen; zurück zur Übersicht
  const [img1, img2] = rec.tasks[0].images.map((m) => m.ref), fileRef = rec.tasks[1].files[0].ref;
  const damaged = editStream(pdf, "/FbBlob (" + img2 + ")", { data: (b) => { b[b.length - 10] ^= 0xff; return b; } });
  await page.setInputFiles("#t-import-file", { name: "beschaedigt.pdf", mimeType: "application/pdf", buffer: damaged });
  await expect(page.locator("#tv-builder")).toBeVisible();
  await expect(page.locator("#b-err")).toHaveText("Ein Bild aus der PDF-Datei war beschädigt oder nicht lesbar und fehlt hier.");
  await expect(page.locator("#b-rows > tr").nth(0).locator(".bimg")).toHaveCount(1);
  await expect(page.locator("#b-rows > tr").nth(1).locator(".bfile")).toHaveCount(1);
  await page.click("#b-back");
  await expect(page.locator("#tv-overview")).toBeVisible();
  await expect(page.locator("#t-import-status")).toHaveText("");

  // Laden einer „neu gespeicherten“ Fassung, wie sie PDF-Programme schreiben: die angehängte PDF-Datei komprimiert, das
  // Kennzeichen kompakt („/FbBlob(…)“, Bindestrich oktal maskiert), Länge als Verweis; bei Bild 1 fehlt das Kennzeichen
  // ganz (wird über Größe und Prüfsumme gefunden) – der Editor wird trotzdem vollständig gefüllt
  let resaved = editStream(pdf, "/FbBlob (" + fileRef + ")", { lenRef: 999, data: (b) => deflateSync(b),
    dict: (d) => d.replace("/FbBlob (" + fileRef + ")", "/FbBlob(" + fileRef.replace("-", "\\055") + ")").replace("/Length", "/Filter/FlateDecode/Length") });
  resaved = editStream(resaved, "/FbBlob (" + img1 + ")", { dict: (d) => d.replace("/FbBlob (", "/XxBlob (") });
  // dieselbe Objektnummer der Länge kommt vorher noch einmal mit anderem Wert vor (wie in einer angehängten PDF-Datei)
  const hdr = resaved.indexOf("\n", 9) + 1;
  resaved = Buffer.concat([resaved.subarray(0, hdr), Buffer.from("999 0 obj\n43\nendobj\n", "latin1"), resaved.subarray(hdr)]);
  expect(resaved.toString("latin1")).toContain("/FbBlob(" + fileRef.slice(0, 16) + "\\0553)");
  expect(resaved.toString("latin1")).toContain("/Filter/FlateDecode/Length 999 0 R");
  expect(resaved.toString("latin1")).not.toContain("/FbBlob (" + img1 + ")");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#t-import")]);   // Button öffnet die Dateiauswahl
  await chooser.setFiles({ name: "Feibeitsblatt.pdf", mimeType: "application/pdf", buffer: resaved });
  await expect(page.locator("#tv-builder")).toBeVisible();
  await expect(page.locator("#t-import-status")).toHaveText("");
  await expect(page.locator("#b-import")).toBeVisible();
  await expect(page.locator("#b-import")).toContainText(`„${TITLE}“ wurde aus der PDF-Datei geladen (bisheriger Code ${S.shown}, gesichert am `);
  await expect(page.locator("#b-import")).toContainText("bekommt einen neuen Code");
  await expect(page.locator("#b-err")).toHaveText("");
  await expect(page.locator("#b-title")).toHaveValue(TITLE);
  const rows = page.locator("#b-rows > tr");
  await expect(rows).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await bEdit(page, i + 1, "q");   // Zeilenumbrüche zeigt innerText nur im offenen Editor
    await expect(rows.nth(i).locator(".bq-edit")).toHaveText(TASKS[i].text, { useInnerText: true });
    await expect(rows.nth(i).locator("textarea.s:not(.measure)")).toHaveValue(TASKS[i].solution);
  }
  await expect(rows.nth(0).locator(".bmat-edit b")).toHaveText("Textauszug");
  await expect(rows.nth(0).locator(".bimg")).toHaveCount(2);
  await expect(rows.nth(0).locator(".bimg-mode").nth(0)).toHaveValue("thumb");
  await expect(rows.nth(0).locator(".bimg-mode").nth(1)).toHaveValue("inline");
  await expect(rows.nth(0).locator(".bimg-alt").nth(0)).toHaveValue("Skizze: Zelle mit Zellkern");
  await expect(rows.nth(0).locator(".bimg").nth(0).locator(".bimg-meta")).toHaveText(/^1600 × 800 px · \d+ KB$/);
  await expect(rows.nth(1).locator(".bfile-name")).toHaveText(PDF_NAME);
  await expect(rows.nth(2).locator(".bimg, .bfile")).toHaveCount(0);
  // die Sicherung selbst (mit den Vorschlägen für die Checkliste) lässt sich nicht als Material für Schüler:innen anhängen
  await rows.nth(2).locator("input.bfile-input").setInputFiles({ name: "Sicherung.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(rows.nth(2).locator(".bfile-stat")).toHaveText("„Sicherung.pdf“: Das ist eine gesicherte Feibeitsblatt-Datei – sie enthält Ihre Vorschläge für die Checkliste und darf nicht an Schüler:innen gehen. Zum Wiederverwenden: „Feibeitsblatt aus PDF-Datei laden“ in der Übersicht.");
  await expect(rows.nth(2).locator(".bfile")).toHaveCount(0);
  // … auch dann nicht, wenn ein PDF-Programm das Kennzeichen /FbSheet entfernt hat (erkannt am eingebetteten Datensatz)
  const unmarked = editStream(pdf, "/FbSheet 1", { dict: (d) => d.replace("/FbSheet 1", "/XxSheet 1") });
  expect(unmarked.toString("latin1")).not.toContain("/FbSheet");
  await rows.nth(2).locator("input.bfile-input").setInputFiles({ name: "Sicherung2.pdf", mimeType: "application/pdf", buffer: unmarked });
  await expect(rows.nth(2).locator(".bfile-stat")).toContainText("„Sicherung2.pdf“: Das ist eine gesicherte Feibeitsblatt-Datei");
  await expect(rows.nth(2).locator(".bfile")).toHaveCount(0);

  // neuer Titel für die Parallelgruppe → neues Blatt mit neuem Code; Bilder und PDF-Datei werden hochgeladen
  // (nicht „…klasse“: Test 5 sucht dieses Wort als Klartext-Feldnamen im Datenbankordner)
  const TITLE2 = TITLE + " – Kurs B";
  await bEdit(page, 0, "title");   // nach dem Laden steht der Titel als Ansicht da
  await page.fill("#b-title", TITLE2);
  await clickGen(page);
  await expect(page.locator("#b-result")).toBeVisible();
  await expect(page.locator("#b-res-img")).toHaveText("2 Bilder und 1 PDF-Datei sind gespeichert.", { timeout: 60_000 });
  const newCode = (await page.locator("#b-res-code").textContent()).trim().replace("-", "");
  expect(newCode).not.toBe(S.code);
  const [row] = await d1Query(`SELECT title, tasks FROM sheets WHERE code='${newCode}'`);
  expect(row.title).toBe(TITLE2);
  expect(JSON.parse(row.tasks).map((x) => [x.text, x.solution, x.material || []])).toEqual(rec.tasks.map((x) => [x.text, x.solution, x.material]));
  const pub = await (await page.request.get("/api/sheet/" + newCode)).json();
  expect(pub.sheet.tasks[0].images.map((m) => [m.mode, m.alt, m.w, m.h])).toEqual(S.imgs.map((m) => [m.mode, m.alt, m.w, m.h]));
  for (const [k, m] of pub.sheet.tasks[0].images.entries()) {
    const a = await (await page.request.get("/api/sheet/" + newCode + "/images/" + m.id)).json(), b = await (await page.request.get("/api/sheet/" + S.code + "/images/" + S.imgs[k].id)).json();
    expect(a.data).toBe(b.data);   // byte-genau dasselbe Bild
  }
  const f = pub.sheet.tasks[1].files[0];
  expect([pub.sheet.tasks[1].files.length, f.name, f.bytes]).toEqual([1, PDF_NAME, PDF_BUF.length]);
  const p0 = await (await page.request.get(`/api/sheet/${newCode}/files/${f.id}`)).json(), p1 = await (await page.request.get(`/api/sheet/${newCode}/files/${f.id}?part=1`)).json();
  expect(Buffer.concat([Buffer.from(p0.data, "base64"), Buffer.from(p1.data, "base64")]).equals(PDF_BUF)).toBe(true);

  // Übersicht: zwei getrennte Blätter, das neue ohne Abgaben; das alte bleibt unverändert. Danach das neue wieder löschen
  await page.click("#b-res-back");
  const fmt = (c) => c.slice(0, 3) + "-" + c.slice(3);
  await expect(page.locator("#t-sel-code")).toHaveText(fmt(newCode));
  await expect(page.locator("#t-sheets-body tr", { hasText: fmt(newCode) }).locator("td").nth(4)).toHaveText("0");
  await expect(page.locator("#t-sheets-body tr", { hasText: S.shown }).locator("td").nth(4)).toHaveText(/^3 \+1/);
  await page.click("#t-del-sheet");
  await confirmDialog(page, "Feibeitsblatt löschen?");
  await expect(page.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await expect(page.locator("#t-sheets-body tr")).toHaveCount(1);
  await closePage(t);
});

test("5 Datenbank enthält keinen Klartext der Abgaben; /api/sheet liefert nie die Vorschläge für die Checkliste", async ({ request }) => {
  // gespeicherte Umschläge (wrangler d1 execute auf derselben lokalen D1)
  const rows = await d1Query("SELECT id, sheet_code, received_at, envelope, stage, attempt FROM submissions ORDER BY id");
  // eine finale KI-Rückmeldung gibt es nicht mehr; abgeschlossen (final_at) sind die Abgaben, zu denen die Lösungen geholt wurden (A, B, C)
  const fins = await d1Query("SELECT id, final_env, final_at FROM submissions ORDER BY id");
  expect(fins.map((r) => r.final_env)).toEqual([null, null, null, null]);
  expect(fins.map((r) => r.final_at !== null)).toEqual([true, true, true, false]);
  expect(rows).toHaveLength(4);
  expect(rows.map((r) => r.stage)).toEqual(["final", "final", "final", "first"]);   // A (Erstversuch → Abgabe, eine Zeile), B, C, D
  for (const r of rows) expect(r.attempt).toMatch(ATTEMPT);
  expect(new Set(rows.map((r) => r.attempt)).size).toBe(4);
  // Klartext, der nur verschlüsselt gespeichert sein darf. Im Umschlag selbst (Base64, geprüft per Regex) kann keiner dieser Texte
  // stehen – die Liste fängt Klartext neben dem Umschlag und unten in allen Dateien des lokalen Zustands (Logs, WAL)
  const forbidden = [...A.first, ...A.final, ...B.first, ...C.first, ...D.first].flatMap((a) => a.split("\n")).concat(
    ["Gewissn", "Schwester angelogen", "Lügen ist unfair", "innere Stimme", "Keine Ahnung", "innerer Richter",
      '"Max"', '"Mu"', '"8b"', '"Özg"', '"Ün"', '"7a"', "Özg", '"Lea"', '"9c"', '"Tom"', '"Ze"', ...[A, B, C, D].map((x) => x.person.geburtsdatum),
      "vorname", "nachname", "geburtsdatum", "klasse", "person", "feedbackError", "unavailable"]);   // C: noAi "unavailable"
  for (const r of rows) {
    expect(r.sheet_code).toBe(S.code);
    expect(Object.keys(r).sort()).toEqual(["attempt", "envelope", "id", "received_at", "sheet_code", "stage"]);
    const env = JSON.parse(r.envelope);
    expect(Object.keys(env).sort()).toEqual(["ct", "ek", "iv", "v"]);
    expect(env.v).toBe(1);
    for (const k of ["ct", "ek", "iv"]) expect(env[k]).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    for (const f of forbidden) expect(r.envelope, "Klartext „" + f + "“ in der Datenbank").not.toContain(f);
  }
  const sheets = await d1Query("SELECT code, title, tasks FROM sheets");
  expect(sheets.map((s) => s.code)).toEqual([S.code]);
  const settings = await d1Query("SELECT key, value FROM settings ORDER BY key");
  expect(settings.map((s) => s.key)).toEqual(["ai", "privacy", "teacher"]);
  expect(Object.keys(JSON.parse(settings[1].value)).sort()).toEqual(["retentionDays", "updatedAt", "v"]);   // nur die Löschfrist (keine Schulangaben)
  for (const f of forbidden) expect(settings[1].value).not.toContain(f);
  const ai = JSON.parse(settings[0].value);
  expect(ai.apiKey).toBeUndefined();                // mit SETTINGS_SECRET verschlüsselt
  expect(Object.keys(ai.apiKeyEnc).sort()).toEqual(["ct", "iv"]);
  expect(settings[0].value).not.toContain(AI_KEY);
  expect(settings[2].value).not.toContain(PW);

  // Rohbytes aller Dateien des lokalen Zustands (inkl. WAL); Gegenprobe: Aufgabentext und Umschlag sind auffindbar
  const control = [TASKS[0].text, '"ek":"', '"apiKeyEnc"'];
  const scan = await scanState([...control, ...forbidden.filter((f) => f.length >= 6 || /[^A-Za-z0-9]/.test(f)), AI_KEY, PW]);
  expect(scan.files).toBeGreaterThan(0);
  for (const c of control) expect(scan.count[c], "Gegenprobe „" + c + "“").toBeGreaterThan(0);
  for (const [needle, n] of Object.entries(scan.count)) if (!control.includes(needle)) expect(n, "Klartext „" + needle + "“ im Zustandsordner").toBe(0);

  // öffentlicher Abruf (auch mit Kleinbuchstaben/Bindestrich): nur Aufgabentexte, nie die Vorschläge für die Checkliste (solution)
  for (const c of [S.code, S.shown.toLowerCase(), S.shown]) {
    const res = await request.get("/api/sheet/" + encodeURIComponent(c));
    expect(res.status()).toBe(200);
    const body = await res.text();
    const j = JSON.parse(body);
    expect(Object.keys(j.sheet).sort()).toEqual(["aiFeedback", "aiProvider", "aiRecipients", "aiTasks", "code", "editing", "escape", "privacy", "publicKey", "tasks", "tids", "title", "version"]);
    expect(j.sheet.aiFeedback).toBe(true);
    expect(j.sheet.aiTasks).toEqual([1, 2, 3]);   // Aufgaben mit bestätigter Checkliste (nur die Nummern, nie die Punkte oder der Auftrag)
    expect(j.sheet.escape).toBe(null);   // kein Finale eines Escape-Rooms
    expect(j.sheet.aiRecipients).toEqual([{ id: "custom:" + j.sheet.aiProvider, label: j.sheet.aiProvider + RECIPIENT_SUFFIX, transfer: "vom Betreiber dieser Seite beim Anbieter zu prüfen" }]);
    expect(j.sheet.privacy).toEqual({ retentionDays: DAYS });   // nur die Frist (ohne updatedAt; verantwortlich ist der Betreiber, fest in index.html)
    expect(j.sheet.tasks).toEqual(TASKS.map((t, i) => ({ text: t.text, textFmt: [], material: S.material[i], images: i === 0 ? S.imgs.map((m) => ({ id: m.id, mode: m.mode, w: m.w, h: m.h, alt: m.alt })) : [], files: i === 1 ? [S.pdf] : [], answer: { type: "text" }, videos: [] })));   // videos wie material: immer da, hier leer
    expect(j.sheet.tasks[0].images.map((m) => m.mode)).toEqual(["thumb", "inline"]);
    S.sheetBodies.push(body);
  }
  expect(S.sheetBodies.length).toBeGreaterThanOrEqual(5);
  for (const body of S.sheetBodies) for (const line of SOLUTION_LINES) expect(body).not.toContain(line);
  for (const body of S.sheetBodies) for (const pt of CK_MAIN.flat()) expect(body).not.toContain(pt);   // auch nie die Checkliste
  for (const body of S.sheetBodies) expect(body).not.toContain("Musterlösung der Mock-KI");          // … und nie der Lösungsteil
});

test("6 Falscher Türcode → allgemeine Meldung; falsches Passwort → Fehler", async ({ browser }) => {
  const p = await openPage(browser);
  const { page } = p;
  await enterCode(page, "1105");
  await expect(page.locator("#start-err")).toHaveText(UNKNOWN_CODE_MSG);   // identisch zu einem unbekannten Blatt-Code
  expect((await p.calls((r) => r.path === "/api/teacher/door")).map((r) => r.status)).toEqual([403]);
  await expect(page.locator("#screen-start")).toHaveClass(/active/);
  await enterCode(page, "ABC-234");
  await expect(page.locator("#start-err")).toHaveText(UNKNOWN_CODE_MSG);
  expect((await p.calls((r) => r.path === "/api/sheet/ABC234")).map((r) => r.status)).toEqual([404]);

  await enterCode(page, "1104");
  await expect(page.locator("#screen-tlogin")).toHaveClass(/active/);
  await page.fill("#tl-pw", "Das ist falsch 123");
  await page.click("#tl-btn");
  await expect(page.locator("#tl-err")).toHaveText("Passwort falsch.", { timeout: 30_000 });
  await expect(page.locator("#screen-tlogin")).toHaveClass(/active/);
  expect((await p.calls((r) => r.path === "/api/teacher/login")).map((r) => r.status)).toEqual([401]);
  await closePage(p);
});

test("7 Alle Abgaben löschen → Tabelle leer; Feibeitsblatt löschen → Code ungültig", async ({ browser, request }) => {
  const t = await openPage(browser);
  const { page } = t;
  await teacherLogin(page, PW);
  await page.locator("#t-sheets-body tr", { hasText: S.shown }).click();
  await expect(page.locator("#t-subs-sum")).toHaveText("3 Abgaben · 1 Erstversuch ohne Überarbeitung");
  await expect(page.locator("#t-del-subs")).toBeEnabled();
  // „Ganz unten“: die Lösch-Schaltflächen stehen unter der Abgaben-Tabelle
  const yTable = (await page.locator("#t-subs").boundingBox()).y, yDel = (await page.locator("#t-del-subs").boundingBox()).y;
  expect(yDel).toBeGreaterThan(yTable);

  await page.click("#t-del-subs");
  const text = await confirmDialog(page, "Alle Abgaben löschen?");
  expect(text).toContain("Alle 4 Abgaben und Erstversuche zu „" + TITLE + "“ werden endgültig");
  await expect(page.locator("#t-del-status")).toHaveText("4 Abgaben gelöscht.");
  await expect(page.locator("#t-subs-sum")).toHaveText("Noch keine Abgaben.");
  await expect(page.locator("#t-subs-legend")).toBeHidden();
  await expect(page.locator("#t-subs-body tr.main")).toHaveCount(0);
  await expect(page.locator("#t-subs-body")).toHaveText("Zu diesem Feibeitsblatt ist noch nichts abgegeben worden.");
  await expect(page.locator("#t-del-subs")).toBeDisabled();
  await expect(page.locator("#t-sheets-body tr", { hasText: S.shown }).locator("td").nth(4)).toHaveText("0");
  expect(await d1Query("SELECT COUNT(*) AS n FROM submissions")).toEqual([{ n: 0 }]);

  await page.click("#t-del-sheet");
  await confirmDialog(page, "Feibeitsblatt löschen?");
  await expect(page.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await expect(page.locator("#t-sel")).toBeHidden();
  await expect(page.locator("#t-sheets-body")).toContainText("Noch keine Feibeitsblätter");
  await closePage(t);

  const s = await openPage(browser);
  await enterCode(s.page, S.shown);
  await expect(s.page.locator("#start-err")).toHaveText(UNKNOWN_CODE_MSG);
  await expect(s.page.locator("#screen-start")).toHaveClass(/active/);
  await closePage(s);
  const res = await request.get("/api/sheet/" + S.code);
  expect(res.status()).toBe(404);
  expect(await res.json()).toMatchObject({ ok: false, code: "not_found", error: UNKNOWN_CODE_MSG });
  // die Bilder des Blattes sind mit gelöscht
  expect((await request.get("/api/sheet/" + S.code + "/images/" + S.imgs[0].id)).status()).toBe(404);
  expect(await d1Query("SELECT COUNT(*) AS n FROM sheet_images")).toEqual([{ n: 0 }]);
  // … die PDF-Dateien ebenso
  expect((await request.get("/api/sheet/" + S.code + "/files/" + S.pdf.id)).status()).toBe(404);
  expect(await d1Query("SELECT COUNT(*) AS n FROM sheet_files")).toEqual([{ n: 0 }]);
});

test("7h Tageskontingent der KI aufgebraucht (503 ai_quota): Q bekommt sofort den Weg ohne KI-Feedback (kein automatischer Versuch), R gibt nach dem ersten Feedback ab (danach geht nichts an die KI); die Lehrkraft sieht den Grund", async ({ browser }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Kontingent");
  for (let i = 0; i < 2; i++) { await tp.fill("#bq-" + (i + 1), TASKS[i].text); await tp.fill("#bs-" + (i + 1), TASKS[i].solution); }
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await confirmChecklist(tp, { solution: false });
  const shownQ = (await tp.locator("#b-res-code").textContent()).trim();
  const quota = (route) => route.fulfill({ status: 503, contentType: "application/json",
    body: JSON.stringify({ ok: false, error: "Das KI-Kontingent für heute ist aufgebraucht. Morgen geht es wieder.", code: "ai_quota", aiCode: "DAILY_LIMIT" }) });

  // Q: schon die erste Anfrage trifft auf das aufgebrauchte Kontingent. Empfänger wie bei Workers AI als erstem Anbieter und Groq als
  // Reserve (Antwort des Servers ergänzt): Hinweis und Dialog sagen, wann die Reserve einspringt, und widersprechen sich beim Sitz nicht
  const Q = { input: { vorname: "quirin", nachname: "qu", geb: "--11-11", klasse: "8a" }, first: ["Das Gewissen ist eine innere Stimme.", "Ich habe gelogen."] };
  const s = await openPage(browser);
  const { page } = s;
  const codeQ = shownQ.replace("-", "");
  await page.route((u) => u.pathname === "/api/sheet/" + codeQ, async (route) => {
    const res = await route.fetch(), j = await res.json();
    return route.fulfill({ json: { ...j, sheet: { ...j.sheet, aiProvider: "Cloudflare Workers AI", aiRecipients: [{ id: "cloudflare", label: CF_RECIPIENT }, { id: "groq", label: GROQ_RECIPIENT }] } } });
  });
  await enterCode(page, shownQ);
  await fillPerson(page, Q.input);
  await expect(page.locator("#privacy")).toContainText("an den KI-Dienst „" + CF_RECIPIENT + "“ weiter – nur wenn dieser nicht antwortet, ausgelastet ist, sein Tageskontingent aufgebraucht hat oder kein brauchbares Feedback liefert, nacheinander an „" + GROQ_RECIPIENT + "“ – und speichert selbst nichts davon; der KI-Dienst verarbeitet sie nach seinen eigenen Bedingungen, bei Cloudflare auch außerhalb der EU möglich, bei den übrigen Diensten mit Sitz in den USA außerhalb der EU. ");
  for (let i = 0; i < 2; i++) await typeAt(page, "#a-" + (i + 1), Q.first[i]);
  await page.route("**/api/feedback", quota);
  await page.click("#fb-btn");
  const RS_CF_GROQ = "Nur deine Antworten zu den Aufgaben 1 und 2 gehen – ohne Namenskürzel, Geburtstag und Klasse – über den Server dieser Seite an den KI-Dienst „" + CF_RECIPIENT + "“. " +
    "Nur wenn dieser Dienst nicht antwortet, ausgelastet ist, sein Tageskontingent aufgebraucht hat oder kein brauchbares Feedback liefert, geht dieselbe Anfrage danach an „" + GROQ_RECIPIENT + "“. " +
    "Bei Cloudflare ist die KI-Verarbeitung auch außerhalb der EU möglich. Die übrigen Dienste mit Sitz in den USA verarbeiten deine Texte außerhalb der EU.";
  expect(await confirmDialog(page, "KI-Feedback anfordern?")).toContain(RS_CF_GROQ + "\n");
  const QUOTA_FALLBACK = "Das KI-Feedback ist gerade nicht möglich (" + QUOTA_REASON + "). Du kannst es morgen noch einmal versuchen oder ohne KI-Feedback abgeben – deine Lehrkraft sieht dann, dass das KI-Feedback nicht möglich war.";
  await expect(page.locator("#fb-status")).toHaveText("Das KI-Kontingent für heute ist aufgebraucht. Du kannst ohne KI-Feedback abgeben oder es morgen noch einmal versuchen.");
  await expect(page.locator("#fb-fallback")).toHaveText(QUOTA_FALLBACK);
  await expect(page.locator("#ed-steps-list li").nth(1)).toHaveText(STEP_FB_BLOCKED);
  await expect(page.locator("#ed-steps-list li.cur")).toHaveText(STEPS_AI[0]);
  await expect(page.locator("#fb-wait")).toBeHidden();   // kein automatischer neuer Versuch
  await page.waitForTimeout(500);
  expect((await s.calls((r) => r.path === "/api/feedback")).length).toBe(1);
  // Zwischenstand von gestern (das Kontingent wird um 0:00 UTC erneuert): kein „morgen“ mehr und kein Grund für die Lehrkraft –
  // der Fehlversuch bleibt
  const today = new Date().toISOString().slice(0, 10), yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const dKey = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("feibeitsblatt:draft:")));
  const d0 = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), dKey));
  expect(d0).toMatchObject({ fbUnavailable: QUOTA_REASON, fbUnavailableDay: today, fbFails: 1 });
  // erst nach dem Speichern beim Verlassen der Seite (beforeunload der Seite läuft vorher) den Tag zurückdatieren
  await page.evaluate(([k, day]) => window.addEventListener("beforeunload", () => {
    const d = JSON.parse(localStorage.getItem(k)); d.fbUnavailableDay = day; localStorage.setItem(k, JSON.stringify(d));
  }), [dKey, yesterday]);
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#fb-fallback")).toBeHidden();
  await expect(page.locator("#fb-btn")).toBeEnabled();
  await expect(page.locator("#ed-steps-list li")).toHaveText(STEPS_AI);   // Kontingent erneuert: wieder „(freiwillig, empfohlen)“
  expect(JSON.parse(await page.evaluate((k) => localStorage.getItem(k), dKey))).toMatchObject({ fbUnavailable: "", fbUnavailableDay: "", fbFails: 1 });
  await page.click("#submit-btn");
  // der Grund ist nicht mehr das Kontingent
  expect(await confirmDialog(page, "Ohne KI-Feedback abgeben?", false, { check: "none" })).toBe(noFbDialog("Anfrage nicht abgeschlossen"));
  // heute noch einmal versucht: wieder aufgebraucht – jetzt gilt der Grund wieder
  await page.click("#fb-btn");
  await confirmDialog(page, "KI-Feedback anfordern?");
  await expect(page.locator("#fb-fallback")).toHaveText(QUOTA_FALLBACK);
  await page.click("#submit-btn");
  // Kontingent aufgebraucht: „morgen“, nichts geht an die KI
  expect(await confirmDialog(page, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toBe(noFbDialog(QUOTA_REASON));
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  expect((await s.calls((r) => r.path === "/api/feedback")).length).toBe(2);   // nach der Abgabe keine Anfrage
  await closePage(s);

  // R: bekommt das erste Feedback, überarbeitet und gibt ab – danach geht nichts mehr an die KI (das aufgebrauchte Kontingent spielt keine Rolle)
  const R = { input: { vorname: "rosa", nachname: "ro", geb: "--12-12", klasse: "8a" }, first: ["Eine innere Stimme.", "Ich habe geschummelt."] };
  const s2 = await openPage(browser);
  const p2 = s2.page;
  await enterCode(p2, shownQ);
  await fillPerson(p2, R.input);
  for (let i = 0; i < 2; i++) await typeAt(p2, "#a-" + (i + 1), R.first[i]);
  await requestFeedback(p2);
  await typeAt(p2, "#a-2", " Das war unfair.");
  await p2.route("**/api/feedback", quota);
  await submit(p2);
  await p2.waitForTimeout(500);
  expect((await s2.calls((r) => r.path === "/api/feedback")).map((r) => r.status)).toEqual([200]);
  expect((await s2.calls((r) => r.path === "/api/submit")).length).toBe(2);   // Erstversuch + Abgabe – nichts nachgereicht
  await closePage(s2);

  // Lehrkraft: Q mit Grund, R wie gewohnt; danach aufräumen
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shownQ);
  await expect(tp.locator("#t-subs-body tr.main")).toHaveCount(2);
  await tp.click("#t-expand-all");
  const notes = tp.locator("#t-subs-body tr.details .moodle-hint:not(.dfinal)");
  await expect(notes).toHaveCount(1);
  await expect(notes).toHaveText("Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (" + QUOTA_REASON + ").");
  // keine finale KI-Rückmeldung (und kein Vermerk dazu); R: Lösungs-PDF aus der Übersicht mit der bestätigten Checkliste
  await expect(tp.locator("#t-subs-body tr.details .dfinal, #t-subs-body tr.details .dfb2")).toHaveCount(0);
  const detR = tp.locator("#t-subs-body tr.details").nth(1);
  const [rdl] = await Promise.all([tp.waitForEvent("download"), detR.locator("button.dpdf").click()]);
  const rText = pdfShownText(await readFile(await rdl.path()));
  expect(rText).toContain(SOL_CK_HEAD);
  expect(rText).not.toContain(SOL_MODEL_HEAD);   // nur die Checkliste ist bestätigt, der Lösungsteil nicht
  for (const x of ["Finale KI-Rückmeldung", "KI-Rückmeldung zur abgegebenen Fassung:", "KI-Feedback zur ersten Fassung", "Erste Fassung", "Gelingt schon:", "Tipp:"]) expect(rText, x).not.toContain(x);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("7f Freiwilliges KI-Feedback: G gibt ohne KI ab (nichts an die KI, kein Erstversuch), H/P entscheiden um, während die KI arbeitet, I nach einem Fehlversuch, J/N brechen eine laufende bzw. wartende Anfrage ab (Abgabe scheitert erst), M scheitert hinter dem Dialog, K ohne eingerichtete KI, L schließt den Tab während der Anfrage, O ältere Abgabe ohne Vermerk; Blatt ohne Vorschläge für die Checkliste hat keinen Feedback-Button; Lehrkraft sieht neutrale Hinweise", async ({ browser, request }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  const makeSheet = async (title, rows, ck = true) => {
    await tp.click("#t-new");
    await tp.fill("#b-title", title);
    for (let i = 0; i < rows.length; i++) {
      await tp.fill("#bq-" + (i + 1), rows[i].text);
      if (rows[i].solution) await tp.fill("#bs-" + (i + 1), rows[i].solution);
    }
    await clickGen(tp);
    await expect(tp.locator("#b-result")).toBeVisible();
    if (ck) await confirmChecklist(tp, { solution: false });   // ohne bestätigte Checkliste gäbe es kein KI-Feedback
    else await expect(tp.locator("#ck-save")).toBeEnabled({ timeout: 60_000 });   // Vorschlag da, bleibt unbestätigt
    return (await tp.locator("#b-res-code").textContent()).trim();
  };
  const shownG = await makeSheet("Freiwillig", TASKS.slice(0, 2));
  const student = async (who) => {
    const s = await openPage(browser);
    await enterCode(s.page, shownG);
    await fillPerson(s.page, who.input);
    return s;
  };
  const draftPdfText = async (page) => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ed-pdf")]);
    return pdfShownText(await readFile(await dl.path()));
  };
  const solutionsPdfText = async (page) => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#done-pdf")]);
    return pdfShownText(await readFile(await dl.path()));
  };
  const toTeacherUnavailable = " Deine Antworten gehen verschlüsselt an deine Lehrkraft; sie sieht, dass das KI-Feedback nicht möglich war.";
  const draftOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("feibeitsblatt:draft:")))));
  const NOT_DONE_NOTE = "Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (Anfrage nicht abgeschlossen).";
  const NOT_DONE_PDF = NOT_DONE_NOTE;
  const busyDialogStart = "Deine Anfrage um KI-Feedback läuft noch. Gibst du jetzt ab, wird sie abgebrochen. Was schon gesendet wurde, hat der KI-Dienst bereits erhalten.";

  // G: Abschluss-Text, Hinweis und Datenschutz nennen die Freiwilligkeit; „Abgeben“ geht sofort – aber nicht mit lauter leeren Feldern
  const G = { input: { vorname: "jan", nachname: "gr", geb: "--03-03", klasse: "7b" }, first: ["Das Gewissen ist eine innere Stimme.", ""] };
  const s = await student(G);
  const { page } = s;
  await expect(page.locator("#fin-text")).toHaveText(FIN_TEXT);
  // zwei Aufgaben mit bestätigter Checkliste → auch Buttons „KI-Feedback nur zu dieser Aufgabe“ (7t): der Hinweis nennt beide Wege
  await expect(page.locator("#privacy")).toContainText("Das KI-Feedback ist freiwillig: Nur wenn du auf „KI um ein Feedback bitten“ oder bei einer Aufgabe auf „KI-Feedback nur zu dieser Aufgabe“ klickst, gehen deine Antworten an eine KI – sie vergleicht sie mit der Checkliste deiner Lehrkraft (beim Button einer Aufgabe nur deine Antwort zu dieser Aufgabe); vor dem ersten KI-Feedback zu einer Aufgabe fragt diese Seite nach. " +
    "Zu jeder Aufgabe geht das bis zu 5-mal (beim Lückentext 3-mal), und mit „Ausführlichere Hinweise erhalten“ geht die geprüfte Antwort noch einmal an die KI. Du kannst auch ohne KI-Feedback abgeben, ohne dass dir daraus ein Nachteil entsteht.");
  await expect(page.locator("#privacy")).toContainText("Gibst du ohne KI-Feedback ab, wird nur deine Abgabe gespeichert (ebenso verschlüsselt, mit dem Vermerk „ohne KI-Feedback“ und – falls das KI-Feedback nicht möglich war – dem Grund).");
  await expect(page.locator("#submit-btn")).toBeEnabled();
  await expect(page.locator("#submit-btn")).toHaveAccessibleDescription(SUBMIT_HINT_NO_FB);
  await page.click("#submit-btn");
  await expect(page.locator("#submit-status")).toHaveText("Bitte beantworte zuerst die Aufgaben – alle Felder sind noch leer.");
  await expect(page.locator("#dlg.open")).toHaveCount(0);   // ganz leer: kein Dialog, nichts gesendet
  await typeAt(page, "#a-1", G.first[0]);
  expect(await draftPdfText(page)).toContain("Stand: 1 von 2 Aufgaben mit Text · KI-Feedback nicht angefordert");
  await mockReset();
  // Erst abbrechen: nichts passiert, der Fokus kehrt zu „Abgeben“ zurück
  await page.click("#submit-btn");
  await expect(page.locator("#dlg-cancel")).toBeFocused();   // die sichere Wahl hat den Fokus
  await expect(page.locator("#dlg-ok")).toHaveText("Ohne KI-Feedback abgeben");
  await expect(page.locator("#dlg-cancel")).toHaveText("Weiterschreiben");
  const dlg = await confirmDialog(page, "Ohne KI-Feedback abgeben?", false);
  // nach der Abgabe geht nichts an die KI (keine finale KI-Rückmeldung mehr)
  expect(dlg).toBe("Achtung: Aufgabe 2 ist noch leer.\nDu hast kein KI-Feedback angefordert. Das ist in Ordnung: " + FB_VOLUNTARY + "\nNach der Abgabe kannst du deine Antworten nicht mehr ändern. Deine Antworten gehen verschlüsselt an deine Lehrkraft; sie sieht, dass du ohne KI-Feedback abgegeben hast. An die KI wird nichts gesendet.\n" + SUBMIT_AFTER);
  await expect(page.locator("#submit-btn")).toBeFocused();
  // Umkehrbar bis zur Abgabe: der Feedback-Dialog nennt die Freiwilligkeit (hier abgebrochen)
  await page.click("#fb-btn");
  expect(await confirmDialog(page, "KI-Feedback zu Aufgabe 1 anfordern?", false)).toMatch(new RegExp("^Aufgabe 2 geht diesmal nicht mit \\(noch leer oder seit dem letzten KI-Feedback unverändert\\)\\.\\n" + reEsc(FB_VOLUNTARY)));   // Aufgabe 2 ist leer
  await page.click("#submit-btn");
  await confirmDialog(page, "Ohne KI-Feedback abgeben?", true, { check: "none" });   // nichts an die KI
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  expect(await s.calls((r) => r.path === "/api/feedback")).toEqual([]);
  expect((await mockState()).requests.filter((r) => r.kind !== "solution" && r.kind !== "checklist")).toEqual([]);
  const subs = await s.calls((r) => r.path === "/api/submit");
  expect(subs.map((r) => [r.status, JSON.parse(r.reqBody).stage])).toEqual([[200, "final"]]);   // kein Erstversuch
  const solG = await solutionsPdfText(page);
  expect(solG).toContain("Ohne KI-Feedback zum Überarbeiten abgegeben.");
  expect(solG).toContain(SOL_CK_HEAD);   // die bestätigte Checkliste der Lehrkraft
  expect(solG).not.toMatch(/nicht möglich|KI-Feedback zur|KI-Rückmeldung zur|Gelingt schon|Tipp:/);
  await closePage(s);

  // H: fordert Feedback an, will während der Anfrage doch ohne KI abgeben – die Antwort kommt, solange der Dialog offen ist
  const H = { input: { vorname: "eva", nachname: "ha", geb: "--04-04", klasse: "7b" }, first: ["Das Gewissen ist eine innere Instanz.", "Ich habe gelogen."] };
  const s2 = await student(H);
  const p2 = s2.page;
  for (let i = 0; i < 2; i++) await typeAt(p2, "#a-" + (i + 1), H.first[i]);
  let release;
  const gate = new Promise((r) => { release = r; });
  await p2.route("**/api/feedback", async (route) => { await gate; await route.continue(); });
  await p2.click("#fb-btn");
  await confirmDialog(p2, "KI-Feedback anfordern?");
  await expect(p2.locator("#fb-status")).toContainText("Die KI prüft");
  // die Statuszeile steht direkt unter dem Button – nicht erst unter dem langen Datenschutzhinweis
  expect(await p2.$eval("#fb-btn", (b) => b.nextElementSibling.id)).toBe("fb-status");
  const [fbBox, stBox] = [await p2.locator("#fb-btn").boundingBox(), await p2.locator("#fb-status").boundingBox()];
  expect(stBox.y).toBeGreaterThanOrEqual(fbBox.y + fbBox.height);
  expect(stBox.y - (fbBox.y + fbBox.height)).toBeLessThan(24);
  expect(await p2.$eval("#fb-status", (st) => !!(st.compareDocumentPosition(document.getElementById("privacy")) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await p2.click("#submit-btn");
  await expect(p2.locator("#dlg.open")).toBeVisible();
  await expect(p2.locator("#dlg-cancel")).toHaveText("Auf das KI-Feedback warten");
  release();
  await expect(p2.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });   // hinter dem Dialog angekommen …
  await p2.waitForTimeout(200);
  await expect(p2.locator("#dlg-cancel")).toBeFocused();                       // … ohne den Fokus aus dem Dialog zu holen
  expect(await confirmDialog(p2, "Ohne KI-Feedback abgeben?")).toBe(busyDialogStart + "\nNach der Abgabe kannst du deine Antworten nicht mehr ändern." + toTeacherUnavailable + " Bei der Abgabe geht nichts mehr an die KI.\n" + SUBMIT_AFTER);
  await expect(p2.locator("#submit-status")).toHaveText("Gerade ist dein KI-Feedback angekommen – es steht jetzt unter deinen Antworten. Abgegeben wurde noch nichts: Lies es dir durch, überarbeite, wenn du möchtest, und klicke dann erneut auf „Abgeben“.");
  await expect(p2.locator("#revise-hint")).toBeFocused();   // der beim Eintreffen unterdrückte Fokuswechsel wird nachgeholt
  await expect(p2.locator("#screen-editor")).toHaveClass(/active/);
  await p2.unroute("**/api/feedback");
  await expect.poll(async () => (await s2.calls((r) => r.path === "/api/submit")).map((r) => JSON.parse(r.reqBody).stage), { timeout: 30_000 }).toEqual(["first"]);
  await submit(p2);   // jetzt normal mit KI-Feedback („Jetzt abgeben?“)
  await closePage(s2);

  // I: ein gescheiterter Versuch → die Abgabe ohne Feedback gilt nicht als „ohne Anfrage“; Zwischenstand-PDF und Dialog sagen es
  const I = { input: { vorname: "ina", nachname: "ib", geb: "--06-06", klasse: "7b" }, first: ["Eine innere Stimme.", "Ich habe geschwindelt."] };
  const s4 = await student(I);
  const p4 = s4.page;
  for (let i = 0; i < 2; i++) await typeAt(p4, "#a-" + (i + 1), I.first[i]);
  await p4.route("**/api/feedback", (route) => route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Die KI-Rückmeldung ist gerade nicht verfügbar. Bitte versuche es später noch einmal oder frag deine Lehrkraft.", code: "ai_error" }) }));
  await p4.click("#fb-btn");
  await confirmDialog(p4, "KI-Feedback anfordern?");
  await expect(p4.locator("#fb-status")).toHaveClass(/\bbad\b/);
  await expect(p4.locator("#fb-fallback")).toBeHidden();   // erst nach dem zweiten Fehlversuch
  await expect(p4.locator("#submit-hint")).toHaveText(SUBMIT_HINT_NO_FB);
  expect(await draftPdfText(p4)).toContain("Stand: 2 von 2 Aufgaben mit Text · KI-Feedback bisher nicht geklappt (Anfrage nicht abgeschlossen)");
  await p4.click("#submit-btn");
  expect(await confirmDialog(p4, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toBe(noFbDialog("Anfrage nicht abgeschlossen"));
  await expect(p4.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  expect(await solutionsPdfText(p4)).toContain(NOT_DONE_PDF);
  expect((await s4.calls((r) => r.path === "/api/submit")).map((r) => JSON.parse(r.reqBody).stage)).toEqual(["final"]);
  await closePage(s4);

  // J: die Abgabe bricht eine laufende Anfrage ab und scheitert dann selbst → Felder und Feedback-Button sind wieder frei;
  // die abgebrochene Anfrage (fetch abgebrochen) liefert kein Feedback und keinen Erstversuch; der zweite Anlauf klappt
  const J = { input: { vorname: "jon", nachname: "jo", geb: "--07-07", klasse: "7b" }, first: ["Das Gewissen urteilt.", "Ich habe etwas versteckt."] };
  const s5 = await student(J);
  const p5 = s5.page;
  for (let i = 0; i < 2; i++) await typeAt(p5, "#a-" + (i + 1), J.first[i]);
  let releaseJ;
  const gateJ = new Promise((r) => { releaseJ = r; });
  await p5.route("**/api/feedback", async (route) => {
    await gateJ;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, results: [{ covered: ["Zu spät"], missing: [] }, { covered: ["Zu spät"], missing: [] }] }) }).catch(() => {});
  });
  let submitsJ = 0;
  await p5.route("**/api/submit", (route) => (++submitsJ === 1
    ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Auf dem Server ist ein Fehler aufgetreten.", code: "server_error" }) })
    : route.continue()));
  await mockReset();
  await p5.click("#fb-btn");
  await confirmDialog(p5, "KI-Feedback anfordern?");
  await expect(p5.locator("#fb-status")).toContainText("Die KI prüft");
  expect(await p5.$eval("#a-1", (e) => e.readOnly)).toBe(true);
  await p5.click("#submit-btn");
  expect(await confirmDialog(p5, "Ohne KI-Feedback abgeben?")).toContain("Was schon gesendet wurde, hat der KI-Dienst bereits erhalten.");
  await expect(p5.locator("#submit-status")).toContainText("Deine Antworten sind noch da – versuche es gleich noch einmal.");
  await expect(p5.locator("#screen-editor")).toHaveClass(/active/);
  expect(await p5.$eval("#a-1", (e) => e.readOnly)).toBe(false);   // wieder schreibbar …
  await expect(p5.locator("#fb-btn")).toBeEnabled();                // … Feedback wieder möglich …
  await expect(p5.locator("#fb-status")).toHaveText("");            // … und kein „Die KI prüft …“ mehr
  await expect(p5.locator("#submit-btn")).toBeEnabled();
  await expect(p5.locator("#ed-steps-list li")).toHaveText(STEPS_AI);   // der Kasten steht wieder auf „Aufgaben bearbeiten“
  await expect(p5.locator("#ed-steps-list li.cur")).toHaveText(STEPS_AI[0]);
  await expect(p5.locator("#ed-steps-list li[aria-current]")).toHaveCount(1);
  await typeAt(p5, "#a-2", " Nachtrag.");
  releaseJ();
  await p5.waitForTimeout(500);
  await expect(p5.locator("#t-1 .fbbox")).toBeHidden();
  expect(JSON.parse(await p5.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("feibeitsblatt:draft:")))))).toMatchObject({ fbFails: 1, feedback: null });
  await p5.click("#submit-btn");
  expect(await confirmDialog(p5, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toBe(noFbDialog("Anfrage nicht abgeschlossen"));
  await expect(p5.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await p5.waitForTimeout(300);
  const subsJ = await s5.calls((r) => r.path === "/api/submit");
  expect(subsJ.map((r) => [r.status, JSON.parse(r.reqBody).stage])).toEqual([[500, "final"], [200, "final"]]);   // kein Erstversuch
  expect(new Set(subsJ.map((r) => JSON.parse(r.reqBody).attempt)).size).toBe(1);   // dieselbe Bearbeitung
  expect((await mockState()).count).toBe(0);   // die angehaltene Anfrage hat die KI nie erreicht
  await closePage(s5);

  // K: Blatt mit Vorschlägen für die Checkliste, aber keine KI eingerichtet (Antwort ohne Empfänger nachgestellt: beim Laden und beim ersten
  // Nachsehen, danach „eingerichtet“) → Hinweis und Dialog nennen keinen KI-Dienst; der Feedback-Button sieht nach (nur GET), sendet nichts
  const K = { input: { vorname: "kai", nachname: "ka", geb: "--08-08", klasse: "7b" }, first: ["Mein Gewissen.", "Beim Spielen geschummelt."] };
  const s6 = await openPage(browser);
  const p6 = s6.page;
  let sheetGets = 0;
  await p6.route("**/api/sheet/" + shownG.replace("-", ""), async (route) => {
    const res = await route.fetch();
    const j = await res.json();
    if (++sheetGets <= 2) { delete j.sheet.aiRecipients; delete j.sheet.aiReserve; j.sheet.aiProvider = null; }
    await route.fulfill({ response: res, json: j });
  });
  await enterCode(p6, shownG);
  await fillPerson(p6, K.input);
  const NO_AI_SET = "Ein KI-Dienst ist für dieses Feibeitsblatt gerade nicht eingerichtet – deine Antworten gehen an keine KI.";
  await expect(p6.locator("#privacy")).toContainText(NO_AI_SET + " Richtet deine Lehrkraft einen ein, nennt dir diese Seite ihn, bevor etwas gesendet wird.");
  await expect(p6.locator("#privacy")).not.toContainText("KI-Dienst deiner Lehrkraft");
  await expect(p6.locator("#submit-hint")).toHaveText(SUBMIT_HINT_NO_FB);
  await expect(p6.locator("#privfull-ed")).toContainText(NO_AI_SET);   // derselbe Inhalt wie im ausführlichen Hinweis
  await expect(p6.locator("#ed-steps-list li").nth(1)).toHaveText(STEP_FB_BLOCKED);   // schon vor dem ersten Klick erkennbar
  await expect(p6.locator("#ed-steps-list li.cur")).toHaveText(STEPS_AI[0]);
  for (let i = 0; i < 2; i++) await typeAt(p6, "#a-" + (i + 1), K.first[i]);
  await p6.click("#submit-btn");
  // ohne Empfänger: nichts geht an die KI
  expect(await confirmDialog(p6, "Ohne KI-Feedback abgeben?", false, { check: "none" })).toBe("Das KI-Feedback ist gerade nicht möglich (KI nicht eingerichtet). Du kannst es später versuchen oder jetzt ohne KI-Feedback abgeben – ohne dass dir daraus ein Nachteil entsteht.\nNach der Abgabe kannst du deine Antworten nicht mehr ändern." + toTeacherUnavailable + " Bei der Abgabe geht nichts an die KI.\n" + SUBMIT_AFTER);
  await p6.focus("#fb-btn");
  await p6.keyboard.press("Enter");   // per Tastatur: während des Nachsehens ist der Button gesperrt – danach hat er den Fokus wieder
  await expect(p6.locator("#fb-status")).toHaveText("Deine Lehrkraft hat das KI-Feedback noch nicht eingerichtet – du kannst ohne KI-Feedback abgeben.");
  await expect(p6.locator("#fb-btn")).toBeFocused();
  await expect(p6.locator("#dlg.open")).toHaveCount(0);   // kein Dialog
  await expect(p6.locator("#fb-fallback")).toHaveText("Das KI-Feedback ist gerade nicht möglich (KI nicht eingerichtet). Du kannst es später noch einmal versuchen oder ohne KI-Feedback abgeben – deine Lehrkraft sieht dann, dass das KI-Feedback nicht möglich war.");
  expect(sheetGets).toBe(2);
  expect((await draftOf(p6)).fbUnavailable).toBe("KI nicht eingerichtet");
  // inzwischen eingerichtet: der nächste Klick lädt die Empfänger neu und zeigt den normalen Dialog mit dem echten Empfänger;
  // „Weiterschreiben“ gibt den Fokus an den Button zurück (nicht an body, obwohl er während des Nachsehens gesperrt war)
  await p6.focus("#fb-btn");
  await p6.keyboard.press("Enter");
  expect(await confirmDialog(p6, "KI-Feedback anfordern?", false)).toContain("an den KI-Dienst „127.0.0.1:");
  await expect(p6.locator("#fb-btn")).toBeFocused();
  expect(sheetGets).toBe(3);
  await expect(p6.locator("#fb-fallback")).toBeHidden();   // „KI nicht eingerichtet“ gilt nicht mehr …
  await expect(p6.locator("#ed-steps-list li")).toHaveText(STEPS_AI);
  await expect(p6.locator("#submit-hint")).toHaveText(SUBMIT_HINT_NO_FB);
  await expect(p6.locator("#privacy")).toContainText("an den KI-Dienst „127.0.0.1:");
  expect(await s6.calls((r) => r.path === "/api/feedback")).toEqual([]);   // nichts gesendet
  await p6.click("#submit-btn");   // … die Abgabe trägt aber den Grund des gescheiterten Versuchs
  expect(await confirmDialog(p6, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toBe(noFbDialog("KI nicht eingerichtet"));   // Grund „nicht eingerichtet“
  await expect(p6.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(p6.locator("#done-wait")).toBeHidden();
  expect(await s6.calls((r) => r.path === "/api/feedback")).toEqual([]);
  await closePage(s6);

  // M: die laufende Anfrage scheitert, während der Abgabe-Dialog offen ist → der Fokus bleibt im Dialog; eingestuft wird
  // erst nach dem Dialog (wasBusy): „nicht möglich (Anfrage nicht abgeschlossen)“
  const M = { input: { vorname: "mia", nachname: "mo", geb: "--10-10", klasse: "7b" }, first: ["Das Gewissen mahnt.", "Ich war unfair."] };
  const s8 = await student(M);
  const p8 = s8.page;
  for (let i = 0; i < 2; i++) await typeAt(p8, "#a-" + (i + 1), M.first[i]);
  let releaseM;
  const gateM = new Promise((r) => { releaseM = r; });
  await p8.route("**/api/feedback", async (route) => {
    await gateM;
    await route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Die KI-Rückmeldung ist gerade nicht verfügbar. Bitte versuche es später noch einmal oder frag deine Lehrkraft.", code: "ai_error" }) });
  });
  await p8.click("#fb-btn");
  await confirmDialog(p8, "KI-Feedback anfordern?");
  await expect(p8.locator("#fb-status")).toContainText("Die KI prüft");
  await p8.click("#submit-btn");
  await expect(p8.locator("#dlg-cancel")).toHaveText("Auf das KI-Feedback warten");
  await expect(p8.locator("#dlg-cancel")).toBeFocused();
  releaseM();
  await expect(p8.locator("#fb-status")).toHaveClass(/\bbad\b/);   // hinter dem Dialog gescheitert …
  await p8.waitForTimeout(200);
  await expect(p8.locator("#dlg-cancel")).toBeFocused();            // … der Fokus bleibt im Dialog
  expect(await confirmDialog(p8, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toContain(busyDialogStart);   // Text vom Öffnen des Dialogs
  await expect(p8.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  expect(await solutionsPdfText(p8)).toContain(NOT_DONE_PDF);
  await closePage(s8);

  // N: die Abgabe bricht eine nach „ausgelastet“ wartende Anfrage ab (Countdown) und scheitert dann selbst → Countdown und
  // Wartehinweis sind weg, der Feedback-Button ist frei; der zweite Anlauf trägt „nicht möglich (Anfrage nicht abgeschlossen)“
  const N = { input: { vorname: "nik", nachname: "ne", geb: "--11-11", klasse: "7b" }, first: ["Eine innere Waage.", "Ich habe geflunkert."] };
  const s9 = await student(N);
  const p9 = s9.page;
  for (let i = 0; i < 2; i++) await typeAt(p9, "#a-" + (i + 1), N.first[i]);
  await p9.route("**/api/feedback", (route) => route.fulfill({ status: 429, contentType: "application/json", headers: { "Retry-After": "30" },
    body: JSON.stringify({ ok: false, error: "Die KI ist gerade ausgelastet.", code: "ai_busy", retryAfter: 30 }) }));
  let submitsN = 0;
  await p9.route("**/api/submit", (route) => (++submitsN === 1
    ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Auf dem Server ist ein Fehler aufgetreten.", code: "server_error" }) })
    : route.continue()));
  await p9.click("#fb-btn");
  await confirmDialog(p9, "KI-Feedback anfordern?");
  await expect(p9.locator("#fb-wait")).toBeVisible();
  await p9.click("#submit-btn");
  expect(await confirmDialog(p9, "Ohne KI-Feedback abgeben?")).toContain(busyDialogStart);
  await expect(p9.locator("#submit-status")).toContainText("Deine Antworten sind noch da – versuche es gleich noch einmal.");
  await expect(p9.locator("#fb-wait")).toBeHidden();
  await expect(p9.locator("#fb-status")).toHaveText("");
  await expect(p9.locator("#fb-btn")).toBeEnabled();
  expect(await p9.$eval("#a-1", (e) => e.readOnly)).toBe(false);
  expect(await draftOf(p9)).toMatchObject({ fbFails: 1, fbPending: false, feedback: null });
  await p9.click("#submit-btn");
  expect(await confirmDialog(p9, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toBe(noFbDialog("Anfrage nicht abgeschlossen"));
  await expect(p9.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  expect(await solutionsPdfText(p9)).toContain(NOT_DONE_PDF);
  await closePage(s9);

  // P: wie H, aber „Auf das KI-Feedback warten“ → kein Hinweis unter „Abgeben“, der Fokus springt zum Überarbeiten-Hinweis
  const P = { input: { vorname: "pia", nachname: "pi", geb: "--12-12", klasse: "7b" }, first: ["Das Gewissen ist ein Kompass.", "Ich habe Kekse genascht."] };
  const s10 = await student(P);
  const p10 = s10.page;
  for (let i = 0; i < 2; i++) await typeAt(p10, "#a-" + (i + 1), P.first[i]);
  let releaseP;
  const gateP = new Promise((r) => { releaseP = r; });
  await p10.route("**/api/feedback", async (route) => { await gateP; await route.continue(); });
  await p10.click("#fb-btn");
  await confirmDialog(p10, "KI-Feedback anfordern?");
  await expect(p10.locator("#fb-status")).toContainText("Die KI prüft");
  await p10.click("#submit-btn");
  await expect(p10.locator("#dlg.open")).toBeVisible();
  releaseP();
  await expect(p10.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await p10.waitForTimeout(200);
  await expect(p10.locator("#dlg-cancel")).toBeFocused();
  await confirmDialog(p10, "Ohne KI-Feedback abgeben?", false);
  await expect(p10.locator("#revise-hint")).toBeFocused();
  await expect(p10.locator("#submit-status")).toHaveText("");
  await p10.unroute("**/api/feedback");
  await expect.poll(async () => (await s10.calls((r) => r.path === "/api/submit")).map((r) => JSON.parse(r.reqBody).stage), { timeout: 30_000 }).toEqual(["first"]);
  await submit(p10);
  await closePage(s10);

  // L: schließt den Tab, während die KI-Anfrage läuft (die KI hat die Antworten schon) → beim nächsten Öffnen zählt das als
  // Fehlversuch: „bisher nicht geklappt“, die Abgabe trägt „nicht möglich“ – nie „ohne Anfrage“
  const L = { input: { vorname: "lis", nachname: "lu", geb: "--09-09", klasse: "7b" }, first: ["Satz eins mit Inhalt.", "Satz zwei mit Inhalt."] };
  const s7 = await student(L);
  let p7 = s7.page;
  for (let i = 0; i < 2; i++) await typeAt(p7, "#a-" + (i + 1), L.first[i]);
  await mockReset();
  await fetch(MOCK_URL + "/__mock/mode", { method: "POST", body: JSON.stringify({ mode: "slow", delayMs: 6000 }) });
  await p7.click("#fb-btn");
  await confirmDialog(p7, "KI-Feedback anfordern?");
  await expect.poll(async () => (await mockState()).count, { timeout: 15_000 }).toBe(1);   // die KI hat die Antworten erhalten …
  expect(JSON.stringify((await mockState()).requests[0].messages)).toContain(L.first[0]);
  await mockMode("ok");   // gilt für spätere Anfragen; diese wartet weiter
  expect(await draftOf(p7)).toMatchObject({ fbPending: true, fbFails: 0, feedback: null });   // … vor dem Senden vermerkt
  expect(await draftPdfText(p7)).toContain("KI-Feedback angefordert, beim Sichern noch nicht erhalten");
  const keep = await s7.context.newPage();   // derselbe Browser (derselbe Speicher) bleibt offen
  keep.on("pageerror", (e) => s7.errors.push(String(e)));
  await keep.goto("/");
  await p7.close({ runBeforeUnload: false });   // Tab zu, ohne dass die Seite noch etwas tun kann
  p7 = s7.page = keep;
  await expect(p7.locator("#resume-box")).toBeVisible();
  expect(await draftOf(p7)).toMatchObject({ fbPending: true, fbFails: 0, feedback: null });   // die Seite konnte nichts mehr zählen
  await p7.click("#resume-btn");
  await expect(p7.locator("#screen-editor")).toHaveClass(/active/);
  await expect(p7.locator("#a-1")).toHaveValue(L.first[0]);
  expect(await draftOf(p7)).toMatchObject({ fbPending: false, fbFails: 1, feedback: null });   // einmal gezählt und gespeichert
  await p7.click("#submit-btn");
  expect(await confirmDialog(p7, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toBe(noFbDialog("Anfrage nicht abgeschlossen"));
  await expect(p7.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  expect(await solutionsPdfText(p7)).toContain(NOT_DONE_PDF);
  await closePage(s7);

  // O: ältere Abgabe ohne noAi (früher nur möglich, wenn die KI nicht erreichbar war) → „nicht möglich (Grund)“
  const codeG = shownG.replace("-", "");
  const pubG = (await (await request.get("/api/sheet/" + codeG)).json()).sheet.publicKey;
  const old = { v: 1, stage: "final", sheetCode: codeG, sheetTitle: "Freiwillig", person: { vorname: "Ole", nachname: "Ol", geburtsdatum: "2010-01-01", klasse: "7b" },
    answers: [{ first: "Ein altes Gewissen.", final: "Ein altes Gewissen." }, { first: "Eine alte Lüge.", final: "Eine alte Lüge." }],
    feedback: null, feedbackAt: null, feedbackError: "KI nicht erreichbar", submittedAt: new Date().toISOString() };
  expect((await request.post("/api/submit", { data: { code: codeG, envelope: await makeEnvelope(pubG, old) } })).status()).toBe(200);

  // Lehrkraft: neutrale Hinweise – G „Ohne KI-Feedback zum Überarbeiten abgegeben.“ (keine Wertung, kein „selbst gewählt“), I/J/K/L/M/N/O mit
  // Grund; H und P wie gewohnt
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shownG);
  await expect(tp.locator(".batchhint", { hasText: "Klicken Sie auf eine Zeile" })).toHaveText("Klicken Sie auf eine Zeile, um die Lösungen zu sehen: links die erste Eingabe vor dem KI-Feedback, rechts die überarbeitete Eingabe (ohne KI-Feedback: nur die abgegebene Fassung).");
  const mains = tp.locator("#t-subs-body tr.main");
  await expect(mains).toHaveCount(10);
  for (const [k, n] of ["Gr", "Ha", "Ib", "Jo", "Ka", "Lu", "Mo", "Ne", "Ol", "Pi"].entries()) await expect(mains.nth(k).locator("td:not(.arrowcol)").nth(0)).toHaveText(n);
  await tp.click("#t-expand-all");
  const det = (k) => tp.locator("#t-subs-body tr.details").nth(k);
  await expect(det(0).locator(".moodle-hint:not(.dfinal)")).toHaveText("Ohne KI-Feedback zum Überarbeiten abgegeben.");
  await expect(det(0).locator(".dfinal")).toHaveCount(0);   // keine finale KI-Rückmeldung (mehr) – kein Vermerk
  await expect(det(0).locator(".dmeta")).toHaveText(/ · ohne KI-Feedback zum Überarbeiten · automatische Löschung ab dem \d\d\.\d\d\.\d{4}$/);
  await expect(det(0).locator(".dtask").nth(0).locator("table.cmp.one thead th")).toHaveText(["Abgegebene Fassung (ohne KI-Feedback zum Überarbeiten)"]);
  await expect(det(0).locator(".dtask").nth(0).locator("table.cmp tbody td")).toHaveText([G.first[0]]);
  await expect(det(0).locator(".dtask").nth(1).locator("table.cmp tbody td")).toHaveText(["(leer)"]);
  await expect(det(0).locator(".dfb")).toHaveCount(0);
  await expect(det(1).locator(".moodle-hint")).toHaveCount(0);
  await expect(det(1).locator(".dtask").nth(0).locator("table.cmp thead th")).toHaveCount(2);
  await expect(det(1).locator(".dfb:not(.dfb2)")).toHaveCount(2);   // KI-Feedback (Prüfungen gegen die Checkliste)
  await expect(det(1).locator(".dfb2")).toHaveCount(0);
  for (const k of [2, 3, 5, 6, 7]) {
    await expect(det(k).locator(".moodle-hint:not(.dfinal)")).toHaveText(NOT_DONE_NOTE);
    await expect(det(k).locator(".dfinal")).toHaveCount(0);
    await expect(det(k).locator("table.cmp.one")).toHaveCount(2);
  }
  await expect(det(3).locator(".dtask").nth(1).locator("table.cmp tbody td")).toHaveText([J.first[1] + " Nachtrag."]);
  await expect(det(4).locator(".moodle-hint")).toHaveText("Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (KI nicht eingerichtet).");   // nicht angeboten: kein Vermerk dazu
  await expect(det(8).locator(".moodle-hint")).toHaveText("Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (KI nicht erreichbar).");   // ältere Abgabe ohne noAi
  await expect(det(8).locator(".dtask").nth(0).locator("table.cmp.one tbody td")).toHaveText([old.answers[0].final]);
  await expect(det(9).locator(".moodle-hint")).toHaveCount(0);
  await expect(det(9).locator(".dfb:not(.dfb2)")).toHaveCount(2);
  await expect(det(9).locator(".dfb2")).toHaveCount(0);
  await expect(tp.locator("#t-subs-body")).not.toContainText("selbst gewählt");

  // Blatt ohne Vorschläge für die Checkliste: kein Feedback-Button, Datenschutz ohne KI-Dienst, schlichter Abgabe-Dialog, keine Kennzeichnung
  // (Ohne Auftrag schlägt die KI die Checkliste aus der Aufgabenstellung vor – unbestätigt gibt es kein KI-Feedback)
  const shownN = await makeSheet("Ohne Auftrag", [{ text: "Wie fühlst du dich, wenn du etwas falsch gemacht hast?", solution: "" }], false);
  const s3 = await openPage(browser);
  const p3 = s3.page;
  await enterCode(p3, shownN);
  await fillPerson(p3, { vorname: "kim", nachname: "no", geb: "--05-05", klasse: "7b" });
  expect(JSON.parse((await s3.calls((r) => r.path.startsWith("/api/sheet/")))[0].body).sheet.aiFeedback).toBe(false);
  await expect(p3.locator("#fb-btn")).toBeHidden();
  await expect(p3.locator("#fin-text")).toHaveText("Zu diesem Feibeitsblatt gibt es kein KI-Feedback. Wenn du alle Aufgaben bearbeitet hast, gib ab.");
  await expect(p3.locator("#ed-steps-list li")).toHaveText(STEPS_NO_AI);   // Ablauf-Kasten: drei Schritte, ohne KI-Feedback
  await expect(p3.locator("#ed-steps-list li").nth(0)).toHaveAttribute("aria-current", "step");
  await expect(p3.locator("#ed-steps-list li[aria-current]")).toHaveCount(1);
  await expect(p3.locator("#privacy")).toContainText("Zu diesem Feibeitsblatt gibt es kein KI-Feedback – deine Antworten gehen an keine KI.");
  await expect(p3.locator("#privacy")).not.toContainText("KI-Dienst");
  // ausführlicher Hinweis und Klasse-Hinweis ohne KI: kein KI-Dienst, kein Abschnitt zur KI, Angaben erst bei der Abgabe
  await expect(p3.locator("#p-klasse-hint")).toHaveText("z. B. 8b oder E1. Deine Angaben gehen erst bei der Abgabe verschlüsselt an deine Lehrkraft. Bis dahin bleibt dein Zwischenstand nur auf diesem Gerät – außer du sicherst ihn selbst online.");
  await expect(p3.locator("#privfull-ed h3.privh")).toHaveText(PRIV_HEADS.filter((x) => x !== "Entscheidet die KI über dich?"));
  await expect(p3.locator("#privfull-ed")).toContainText("Zu diesem Feibeitsblatt gibt es kein KI-Feedback – deine Antworten gehen an keine KI.");
  await expect(p3.locator("#privfull-ed")).not.toContainText("kurz unverschlüsselt");   // keine Verarbeitung für eine KI
  await expect(p3.locator("#privfull-ed")).toContainText("Dein Zwischenstand liegt bis zur Abgabe unverschlüsselt in diesem Browser");
  await expect(p3.locator("#privfull-ed")).toContainText("Deine Häkchen bleiben auf diesem Gerät und werden nicht gesendet.");   // auch ohne KI: die Checklisten-Seite
  await expect(p3.locator("#submit-hint")).toHaveText("Deine Antworten werden verschlüsselt; nur deine Lehrkraft kann sie lesen. " + SUBMIT_AFTER);
  await typeAt(p3, "#a-1", "Ich schäme mich dann.");
  const draftN = await draftPdfText(p3);
  expect(draftN).toContain("Stand: 1 von 1 Aufgabe mit Text");
  expect(draftN).not.toContain("KI-Feedback");   // kein Hinweis zum KI-Feedback, das es hier nicht gibt
  await p3.click("#submit-btn");
  expect(await confirmDialog(p3, "Jetzt abgeben?", true, { check: "none" })).toBe("Nach der Abgabe kannst du deine Antworten nicht mehr ändern. Deine Antworten gehen verschlüsselt an deine Lehrkraft; nur sie kann sie lesen.\n" + SUBMIT_AFTER);
  await expect(p3.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  expect(await solutionsPdfText(p3)).not.toContain("Ohne KI-Feedback");
  expect(await s3.calls((r) => r.path === "/api/feedback")).toEqual([]);
  await closePage(s3);
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shownN);
  await tp.locator("#t-subs-body tr.main").first().click();
  const detN = tp.locator("#t-subs-body tr.details").first();
  await expect(detN.locator(".moodle-hint")).toHaveCount(0);
  await expect(detN.locator("table.cmp.one tbody td")).toHaveText(["Ich schäme mich dann."]);

  // aufräumen: beide Blätter samt Abgaben löschen
  for (const c of [shownN, shownG]) {
    await tp.locator("#t-sheets-body tr", { hasText: c }).click();
    await expect(tp.locator("#t-sel-code")).toHaveText(c);
    await tp.click("#t-del-sheet");
    await confirmDialog(tp, "Feibeitsblatt löschen?");
    await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  }
  await closePage(t);
});

test("7g Übergang Geburtstag: Lehrkraft sieht auch bei älteren Abgaben und Erstversuchen mit vollem Geburtsdatum nur Tag und Monat; Erstversuch (altes Format) und Abgabe (neues Format) derselben Person gehören zusammen – die Details der Abgabe zeigen den ausgeblendeten Erstversuch, „Diesen Eintrag löschen“ löscht beide (auch sehr viele, in Blöcken), alle anderen bleiben; ein nicht lesbarer Eintrag lässt sich einzeln löschen", async ({ browser, request }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Übergang");
  await tp.fill("#bq-1", "Beschreibe deinen Schulweg.");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const pub = (await (await request.get("/api/sheet/" + code)).json()).sheet.publicKey;
  const now = new Date().toISOString();
  const send = async (payload, meta = {}) => expect((await request.post("/api/submit", { data: { code, envelope: await makeEnvelope(pub, payload), ...meta } })).status()).toBe(200);
  const base = (vorname, nachname, geburtsdatum, text) => ({ v: 1, sheetCode: code, sheetTitle: "Übergang", person: { vorname, nachname, geburtsdatum, klasse: "9c" },
    answers: [{ first: text, final: text }], feedback: [{ covered: [], missing: [], note: NO_SOLUTION_NOTE }], feedbackAt: now, submittedAt: now });
  // Ole: ältere Abgabe mit vollem Geburtsdatum
  await send(base("Ole", "Ol", "2009-11-30", "Ich gehe zu Fuß."));
  // Kim: Erstversuch noch mit vollem Datum, Abgabe (andere Bearbeitung) nur mit Tag und Monat → derselbe Mensch
  const kimFirst = base("Kim", "Wo", "2010-02-03", "Ich fahre mit dem Rad.");
  await send({ ...kimFirst, stage: "first", answers: [{ first: kimFirst.answers[0].first, final: null }], submittedAt: null }, { stage: "first", attempt: "0123456789abcdef" });
  await send(base("Kim", "Wo", "--02-03", "Ich fahre jeden Tag mit dem Rad zur Schule."));
  // Ute: nur ein Erstversuch mit vollem Datum (noch nicht abgegeben) → bleibt sichtbar, ebenfalls ohne Jahr
  const uteFirst = base("Ute", "Un", "2011-06-15", "Mit dem Bus.");
  await send({ ...uteFirst, stage: "first", answers: [{ first: uteFirst.answers[0].first, final: null }], submittedAt: null }, { stage: "first", attempt: "fedcba9876543210" });

  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-subs-sum")).toHaveText("2 Abgaben · 1 Erstversuch ohne Überarbeitung · 1 älterer Erstversuch von Schüler:innen, die inzwischen abgegeben haben, wird nicht angezeigt");
  const mains = tp.locator("#t-subs-body tr.main");
  await expect(mains).toHaveCount(3);
  await expect(mains.nth(0).locator("td:not(.arrowcol)")).toHaveText(["Ol", "Ole", "30.11.", "9c"]);
  await expect(mains.nth(1).locator("td:not(.arrowcol)")).toHaveText(["Un", "Ute", "15.06.", "9c"]);
  await expect(mains.nth(1).locator("td.st-first")).toHaveCount(2);
  await expect(mains.nth(2).locator("td:not(.arrowcol)")).toHaveText(["Wo", "Kim", "03.02.", "9c"]);

  // Auskunft: die Details von Kims Abgabe zeigen den in der Liste ausgeblendeten älteren Erstversuch auf Wunsch (erst beim
  // Aufklappen gebaut, ohne eigenen Löschknopf)
  await mains.nth(2).click();
  const detKim = tp.locator("#t-subs-body tr.details:visible");
  await expect(detKim).toHaveCount(1);
  const olderKim = detKim.locator("details.dolder");
  await expect(olderKim.locator("summary")).toHaveText("1 älterer Erstversuch dieser Person (in der Liste ausgeblendet)");
  await expect(olderKim.locator(".detbox")).toHaveCount(0);
  await olderKim.locator("summary").click();
  await expect(olderKim.locator(".detbox.older")).toHaveCount(1);
  await expect(olderKim.locator(".dmeta")).toHaveText(/^Älterer Erstversuch vom \d\d\.\d\d\.\d{4}, \d\d:\d\d \(ohne Überarbeitung\) · KI-Feedback am /);
  await expect(olderKim.locator("table.cmp tbody td")).toHaveText([kimFirst.answers[0].first, "(noch nicht überarbeitet)"]);
  await expect(olderKim.locator("button")).toHaveCount(0);
  // Tippzeiten: diese Stände wurden ohne Messung abgegeben – ein Satz statt Prozenten, keine Färbung
  await expect(detKim.locator(".detbox:not(.older) > .dtt-sum")).toHaveText("Tippzeiten: ohne Messung (älterer Stand).");
  await expect(olderKim.locator(".detbox.older > .dtt-sum")).toHaveText("Tippzeiten: ohne Messung (älterer Stand).");
  await expect(detKim.locator(".dtt")).toHaveCount(0);
  await expect(tp.locator("#t-subs-body .tt-r, #t-subs-body .tt-y, #t-subs-body .tt-g")).toHaveCount(0);
  await expect(detKim.getByRole("button", { name: "Diesen Eintrag löschen" })).toHaveCount(1);
  // Löschwunsch einer Person: „Diesen Eintrag löschen“ löscht Kims Abgabe samt dem ausgeblendeten Erstversuch, alle anderen bleiben
  await detKim.getByRole("button", { name: "Diesen Eintrag löschen" }).click();
  await expect(tp.locator("#dlg-ok")).toHaveText("Eintrag löschen");
  expect(await confirmDialog(tp, "Diesen Eintrag löschen?", false)).toMatch(/^Die Abgabe von Wo · Kim \(Geburtstag 03\.02\., Klasse 9c\) vom \d\d\.\d\d\.\d{4}, \d\d:\d\d wird endgültig aus der Datenbank gelöscht – mitsamt einem älteren, ausgeblendeten Erstversuch derselben Person\. Alle anderen Einträge bleiben\. Das lässt sich nicht rückgängig machen\.$/);
  expect(await d1Query(`SELECT COUNT(*) AS n FROM submissions WHERE sheet_code='${code}'`)).toEqual([{ n: 4 }]);   // Abbrechen ändert nichts

  // Viele ausgeblendete Erstversuche mit Kims Angaben (z. B. über das öffentliche /api/submit angelegt) – mehr, als der Server je
  // Löschauftrag annimmt (50) – und ein Eintrag, der sich nicht entschlüsseln lässt
  await d1Query(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 54) INSERT INTO submissions (sheet_code, received_at, envelope, stage, attempt) SELECT s.sheet_code, s.received_at + n.i, s.envelope, 'first', printf('%016x', n.i) FROM submissions s, n WHERE s.sheet_code='${code}' AND s.attempt='0123456789abcdef'`);
  await d1Query(`INSERT INTO submissions (sheet_code, received_at, envelope, stage) VALUES ('${code}', ${Date.now()}, '{"v":1,"ek":"AAAA","iv":"AAAAAAAAAAAAAAAA","ct":"AAAA"}', 'final')`);
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-subs-sum")).toHaveText("3 Abgaben · 1 Erstversuch ohne Überarbeitung · 55 ältere Erstversuche von Schüler:innen, die inzwischen abgegeben haben, werden nicht angezeigt");
  const errRow = tp.locator("#t-subs-body tr.errrow");
  await expect(errRow).toHaveCount(1);
  await expect(errRow).toContainText("konnte nicht entschlüsselt werden");
  await errRow.getByRole("button", { name: "Eintrag löschen" }).click();
  expect(await confirmDialog(tp, "Diesen Eintrag löschen?")).toMatch(/^Die Abgabe vom \d\d\.\d\d\.\d{4}, \d\d:\d\d, die sich nicht entschlüsseln lässt, wird endgültig aus der Datenbank gelöscht\. Alle anderen Einträge bleiben\. Das lässt sich nicht rückgängig machen\.$/);
  await expect(tp.locator("#t-subs-status")).toHaveText("1 Eintrag gelöscht.");
  await expect(errRow).toHaveCount(0);
  await expect(mains).toHaveCount(3);
  await mains.nth(2).click();
  await expect(detKim.locator("details.dolder summary")).toHaveText("55 ältere Erstversuche dieser Person (in der Liste ausgeblendet)");
  await detKim.getByRole("button", { name: "Diesen Eintrag löschen" }).click();
  expect(await confirmDialog(tp, "Diesen Eintrag löschen?")).toContain(" – mitsamt 55 älteren, ausgeblendeten Erstversuchen derselben Person. ");
  await expect(tp.locator("#t-subs-status")).toHaveText("56 Einträge gelöscht.");
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Abgabe · 1 Erstversuch ohne Überarbeitung");
  await expect(mains).toHaveCount(2);
  await expect(mains.nth(0).locator("td:not(.arrowcol)")).toHaveText(["Ol", "Ole", "30.11.", "9c"]);
  await expect(mains.nth(1).locator("td:not(.arrowcol)")).toHaveText(["Un", "Ute", "15.06.", "9c"]);
  const delCalls = (await t.calls((r) => r.method === "DELETE" && r.path.endsWith("/submissions"))).map((r) => [r.status, JSON.parse(r.reqBody).ids]);
  expect(delCalls.map(([st, ids]) => [st, ids.length])).toEqual([[200, 1], [200, 50], [200, 6]]);   // der nicht lesbare, dann Kim in zwei Blöcken
  const delIds = delCalls.flatMap(([, ids]) => ids);
  const left = (await d1Query(`SELECT id, stage FROM submissions WHERE sheet_code='${code}' ORDER BY id`));
  expect(left.map((r) => r.stage)).toEqual(["final", "first"]);   // Ole (Abgabe) und Ute (Erstversuch)
  expect(left.some((r) => delIds.includes(r.id))).toBe(false);
  await expect(tp.locator("#t-sheets-body tr", { hasText: "Übergang" }).locator("td").nth(4)).toHaveText(/^1 \+1/);   // Zähler neu geladen

  // aufräumen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

/* ---------- Antwortarten: Tabelle und Weltkarten-Zuordnung ---------- */
const FIXTURE = new URL("../fixtures/02_Feibeitsblatt_Ein-Auto-eine-Welt.pdf", import.meta.url);
// Punkt im Inneren eines Landes (das Land muss dort auch oben liegen) in Bildschirmkoordinaten
const countryPoint = (page, n, id) => page.evaluate(([n, id]) => {
  const p = document.querySelector(`#a-${n} .mapw-svg path[data-id="${id}"]`);
  const bb = p.getBBox(), m = p.getScreenCTM();
  for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) for (const g of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
    const pt = new DOMPoint(bb.x + bb.width * f, bb.y + bb.height * g);
    if (!p.isPointInFill(pt)) continue;
    const s = pt.matrixTransform(m);
    if (document.elementFromPoint(s.x, s.y) === p) return { x: s.x, y: s.y };
  }
  return null;
}, [n, id]);
async function clickCountry(page, n, id) {
  await page.locator(`#a-${n} .mapw-map`).scrollIntoViewIfNeeded();
  const pt = await countryPoint(page, n, id);
  expect(pt, "Land " + id + " sichtbar").not.toBeNull();
  await page.mouse.click(pt.x, pt.y);
}
// Datensatz einer gesicherten Feibeitsblatt-PDF lesen (tolerant: Länge direkt oder als Verweis, komprimiert oder roh)
function sheetRecordOf(pdf) {
  const s = pdf.toString("latin1"), j = s.search(/\/FbSheet\s+1\b/);
  expect(j).toBeGreaterThan(0);
  const st = s.indexOf("stream", j), from = st + (s.slice(st, st + 8).startsWith("stream\r\n") ? 8 : 7), to = s.indexOf("endstream", from);
  const raw = pdf.subarray(from, to).subarray(0, to - from), dict = s.slice(s.lastIndexOf(" obj", j), st);
  let body = raw;
  if (/FlateDecode/.test(dict)) { for (let cut = 0; cut <= 2; cut++) { try { body = inflateSync(raw.subarray(0, raw.length - cut)); break; } catch (e) { body = null; } } }
  return JSON.parse(body.toString("utf8"));
}

test("7c Antwortarten: Lehrkraft legt Weltkarten-Zuordnung (mit Kartenbild) und Tabelle an → Schüler:in ordnet zu, füllt die Tabelle, lädt neu und gibt ab → Lehrkraft sieht Tabelle und Zuordnungen", async ({ browser, request }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Welthandel");
  await tp.fill("#bq-1", "Ordne die Produkte ihren Herkunftsländern zu.");
  await tp.fill("#bs-1", "wird nicht gespeichert");
  await bEdit(tp, 1, "ans"); await tp.selectOption("#bt-1", "map");
  await expect(tp.locator("#bs-1")).toBeHidden();   // keine Vorschläge für die Checkliste bei der Weltkarte
  await expect(tp.locator("#b-rows > tr").nth(0).locator(".nosol")).toHaveText("Für die Weltkarten-Zuordnung gibt es keine Checkliste: Die richtigen Länder stehen bei den Karten im Antwortfeld (Stift) – die Schüler:innen prüfen ihre Zuordnungen direkt auf der Karte.");
  const r1 = tp.locator("#b-rows > tr").nth(0);
  const card = async (k, label, hint, countries) => {
    if (k > 0) await r1.locator(".bitem-add").click();
    const it = r1.locator(".bitem").nth(k);
    await it.locator(".bitem-label").fill(label);
    if (hint) await it.locator(".bitem-hint").fill(hint);
    for (const c of countries) { await it.locator(".bitem-country").fill(c); await it.locator(".bitem-country").press("Enter"); }
  };
  await card(0, "Kaffee", "Bohnen aus dem Hochland", ["Brasilien", "Vietnam"]);
  await r1.locator(".bitem").nth(0).locator(".bitem-file").setInputFiles({ name: "kaffee.png", mimeType: "image/png", buffer: makePng(60, 40, [120, 70, 20]) });
  await expect(r1.locator(".bitem").nth(0).locator(".bitem-pic img")).toHaveCount(1);
  await card(1, "Tee", "", ["Indien"]);
  await card(2, "Kakao", "", ["Elfenbeinküste"]);
  await card(3, "Auto", "Montage", ["Deutschland"]);
  await expect(r1.locator(".bchip")).toHaveText(["Brasilien✕", "Vietnam✕", "Indien✕", "Elfenbeinküste✕", "Deutschland✕"]);
  await r1.locator(".bitem").nth(3).locator(".bitem-country").fill("Atlantis");
  await r1.locator(".bitem").nth(3).locator(".bitem-cadd").click();
  await expect(r1.locator(".bitem-stat")).toHaveText("„Atlantis“ gibt es auf der Weltkarte nicht – bitte einen Namen aus der Vorschlagsliste wählen.");
  await tp.fill("#bq-2", "Trage zwei Produkte und ihr Herkunftsland ein.");
  await tp.fill("#bs-2", "- Weizen\n- Reis");
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "table");
  await tp.fill("#bc-2", "Produkt; Land");
  await expect(tp.locator("#b-rows > tr").nth(1).locator(".bans-prev th")).toHaveText(["Produkt", "Land"]);
  await tp.fill("#br-2", "2");
  await tp.fill("#bq-3", "Warum handeln Länder miteinander?");
  await tp.fill("#bs-3", "- Spezialisierung");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-img")).toHaveText("Das Bild ist gespeichert.", { timeout: 30_000 });
  await confirmChecklist(tp, { solution: false });   // Tabelle und Text: KI-Feedback erst mit bestätigter Checkliste (Weltkarte: keine)
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  // Gespeichert: Antwortarten vollständig für die Lehrkraft; öffentlich nie die Länder, nur Prüfwerte
  const pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.tasks.map((x) => x.answer.type)).toEqual(["map", "table", "text"]);
  expect(pub.sheet.tasks[1].answer).toEqual({ type: "table", columns: ["Produkt", "Land"], rows: 2 });
  expect(pub.sheet.tasks[0].answer.items.map((x) => [x.id, x.label, x.checks.length])).toEqual([["kaffee", "Kaffee", 2], ["tee", "Tee", 1], ["kakao", "Kakao", 1], ["auto", "Auto", 1]]);
  expect(pub.sheet.tasks[0].answer.items[0].checks).toContain(createHash("sha256").update(code + "|kaffee|076").digest("hex"));
  expect(pub.sheet.tasks[0].images.map((m) => m.mode)).toEqual(["card"]);
  expect(JSON.stringify(pub)).not.toMatch(/Brasilien|Vietnam|Indien|Elfenbein|Deutschland|countries|"076"|wird nicht gespeichert/);

  // Schüler:in
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "jo", nachname: "ka", geb: "--10-10", klasse: "8c" });
  const cards = page.locator("#a-1 .mcard");
  await expect(cards).toHaveCount(4);
  await expect(cards.nth(0).locator(".mcard-img img")).toHaveCount(1);
  await expect(cards.nth(0)).toContainText("Bohnen aus dem Hochland");
  await expect(page.locator("#mp-1")).toHaveText("0 von 4 Karten zugeordnet");
  await expect(page.locator("#t-1 .ltbtn, #t-2 .ltbtn")).toHaveCount(0);   // Rechtschreibprüfung nur für Textfelder
  // ohne gewählte Karte passiert nichts
  await clickCountry(page, 1, "076");
  await expect(page.locator("#a-1 path.done")).toHaveCount(0);
  // falsches Land: Karte und Land 3 s rot, die Wahl bleibt
  await cards.nth(0).click();
  await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");
  await clickCountry(page, 1, "124");
  await expect(cards.nth(0)).toHaveClass(/wrong/);
  await expect(page.locator('#a-1 path[data-id="124"]')).toHaveClass(/wrong/);
  await expect(cards.nth(0).locator(".mcard-ans")).toHaveText("✗ Kanada passt nicht");
  await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1500);
  await expect(cards.nth(0)).toHaveClass(/wrong/);   // noch rot …
  await expect(cards.nth(0)).not.toHaveClass(/wrong/, { timeout: 3000 });   // … nach 3 s nicht mehr
  await expect(page.locator('#a-1 path[data-id="124"]')).not.toHaveClass(/wrong/);
  await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "true");
  // richtiges Land: gleiche Farbe für Karte, Land und Pfeil; Name unter der Karte; Karte erledigt
  await clickCountry(page, 1, "076");
  await expect(cards.nth(0)).toHaveClass(/done/);
  await expect(cards.nth(0).locator(".mcard-ans")).toHaveText("✓ Brasilien");
  await expect(cards.nth(0)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#mp-1")).toHaveText("1 von 4 Karten zugeordnet");
  const colorOf = async (k, id) => page.evaluate(([k, id]) => {
    const c = document.querySelectorAll("#a-1 .mcard")[k], p = document.querySelector(`#a-1 path[data-id="${id}"]`), a = document.querySelector(`#a-1 .mapw-arrows g.arrow[data-item="${["kaffee", "tee", "kakao", "auto"][k]}"] .shaft`);
    const norm = (v) => { const d = document.createElement("i"); d.style.color = v; document.body.appendChild(d); const x = getComputedStyle(d).color; d.remove(); return x; };
    return { card: norm(getComputedStyle(c).getPropertyValue("--mc").trim()), land: getComputedStyle(p).fill, arrow: a ? norm(a.getAttribute("stroke")) : null };
  }, [k, id]);
  const arrowOf = (item) => page.locator(`#a-1 .mapw-arrows g.arrow[data-item="${item}"] .shaft`);   // gezeichnet im nächsten Frame (rAF)
  await expect(arrowOf("kaffee")).toHaveCount(1);
  const c1 = await colorOf(0, "076");
  expect(c1.land).toBe(c1.card); expect(c1.arrow).toBe(c1.card);
  expect(c1.card).not.toBe("rgb(217, 48, 37)");
  await cards.nth(1).click();
  await clickCountry(page, 1, "356");
  await expect(cards.nth(1).locator(".mcard-ans")).toHaveText("✓ Indien");
  await expect(arrowOf("tee")).toHaveCount(1);
  const c2 = await colorOf(1, "356");
  expect(c2.land).toBe(c2.card); expect(c2.arrow).toBe(c2.card); expect(c2.card).not.toBe(c1.card);
  await expect(page.locator("#a-1 .mapw-arrows g.arrow")).toHaveCount(2);
  // Zoomen: „+“ vergrößert, „−“ verkleinert; Mausrad zoomt um den Mauszeiger (Deutschland bleibt darunter); „Ansicht zurücksetzen“
  const scale = () => page.$eval("#a-1 .vp", (g) => Number(/scale\(([\d.]+)\)/.exec(g.getAttribute("transform"))[1]));
  expect(await scale()).toBe(1);
  await expect(page.locator("#a-1 .mapw-zbtn[aria-label='Karte verkleinern']")).toBeDisabled();
  await page.click("#a-1 .mapw-zbtn[aria-label='Karte vergrößern']");
  expect(await scale()).toBeCloseTo(1.6, 3);
  await page.click("#a-1 .mapw-zbtn[aria-label='Karte verkleinern']");
  expect(await scale()).toBe(1);
  await page.locator("#a-1 .mapw-map").scrollIntoViewIfNeeded();
  const de = await countryPoint(page, 1, "276");
  await page.mouse.move(de.x, de.y);
  await page.mouse.wheel(0, -400);   // ohne Klick in die Karte scrollt das Mausrad die Seite (Hinweis), statt zu zoomen
  await expect(page.locator("#a-1 .mapw-tip")).toHaveText("Zum Zoomen erst in die Karte klicken (oder Strg + Mausrad)");
  expect(await scale()).toBe(1);
  await page.locator("#a-1 .mapw-map").scrollIntoViewIfNeeded();
  const deA = await countryPoint(page, 1, "276");
  await page.mouse.move(deA.x, deA.y);
  await page.keyboard.down("Control"); await page.mouse.wheel(0, -400); await page.keyboard.up("Control");
  await expect.poll(scale).toBeGreaterThan(1.5);
  const de2 = await countryPoint(page, 1, "276");
  expect(Math.hypot(de2.x - deA.x, de2.y - deA.y)).toBeLessThan(60);   // Deutschland bleibt unter dem Mauszeiger
  await cards.nth(3).click();
  await clickCountry(page, 1, "276");
  await expect(cards.nth(3).locator(".mcard-ans")).toHaveText("✓ Deutschland");
  await page.click("#a-1 .mapw-zbtn:has-text('Ansicht zurücksetzen')");
  expect(await scale()).toBe(1);
  // ohne Maus: Karte per Tastatur wählen → Eingabefeld „Land eingeben“
  await cards.nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#mi-1")).toBeFocused();
  await page.keyboard.type("Ghana"); await page.keyboard.press("Enter");
  await expect(cards.nth(2).locator(".mcard-ans")).toHaveText("✗ Ghana passt nicht");
  await page.keyboard.type("Elfenbeinküste"); await page.keyboard.press("Enter");   // der falsche Name ist markiert und wird ersetzt
  await expect(cards.nth(2).locator(".mcard-ans")).toHaveText("✓ Elfenbeinküste");
  await expect(page.locator("#mp-1")).toHaveText("4 von 4 Karten zugeordnet");
  await expect(page.locator("#a-1 .mapw-arrows g.arrow")).toHaveCount(4);
  // Tabelle: Tab wandert durch die Zellen, Einfügen erlaubt, „+ Zeile“
  const cells = page.locator("#a-2 textarea.tcell:not(.measure)");
  await expect(page.locator("#a-2 th")).toHaveText(["Produkt", "Land"]);
  await expect(cells).toHaveCount(4);
  await cells.nth(0).click();
  await page.keyboard.type("Weizen"); await page.keyboard.press("Tab"); await page.keyboard.type("Kanada");
  await page.keyboard.press("Tab"); await page.keyboard.type("Reis");
  await page.keyboard.press("Enter");   // Enter → Zelle darunter (neue Zeile)
  await expect(cells).toHaveCount(6);
  await page.keyboard.type("Tee"); await page.keyboard.press("Shift+Tab"); await page.keyboard.type("China");   // zurück in Zeile 2, Spalte „Land“
  // Einfügen ist erlaubt: ein paste-Ereignis in einer Zelle wird nicht abgebrochen, keine Meldung
  expect(await cells.nth(1).evaluate((c) => c.dispatchEvent(new ClipboardEvent("paste", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })))).toBe(true);
  await expect(page.locator("#pe-2")).toHaveText("");
  await page.click("#a-2 .tbl-add");
  await expect(cells).toHaveCount(8);
  expect(await cells.evaluateAll((l) => l.map((x) => x.value))).toEqual(["Weizen", "Kanada", "Reis", "China", "Tee", "", "", ""]);
  await typeAt(page, "#a-3", "Weil sich Länder spezialisieren.");
  // Neu laden → „Weiterschreiben“: Tabelle und Zuordnungen kommen zurück (Zuordnungen erneut gegen die Prüfwerte geprüft)
  await page.waitForTimeout(700);
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#mp-1")).toHaveText("4 von 4 Karten zugeordnet");
  await expect(page.locator("#a-1 .mcard-ans")).toHaveText(["✓ Brasilien", "✓ Indien", "✓ Elfenbeinküste", "✓ Deutschland"]);
  await expect(page.locator("#a-1 .mapw-arrows g.arrow")).toHaveCount(4);
  expect(await cells.evaluateAll((l) => l.map((x) => x.value))).toEqual(["Weizen", "Kanada", "Reis", "China", "Tee", ""]);   // leere Zeilen entfallen
  // „Alle Zuordnungen löschen“ mit Bestätigung (abgebrochen: alles bleibt)
  await page.click("#a-1 .mapw-clear");
  await confirmDialog(page, "Alle Zuordnungen löschen?", false);
  await expect(page.locator("#mp-1")).toHaveText("4 von 4 Karten zugeordnet");
  // KI-Feedback: die Weltkarte geht nicht an die KI (nicht einmal an den Server), die Tabelle mit ihren Spalten
  const mapText = "Kaffee → Brasilien\nTee → Indien\nAuto → Deutschland\nKakao → Elfenbeinküste\nZugeordnet: 4 von 4";
  const tableText = "Produkt | Land\nWeizen | Kanada\nReis | China\nTee |";
  await mockReset();
  await page.click("#fb-btn");
  await confirmDialog(page, "KI-Feedback anfordern?");
  await expect(page.locator("#t-2 .fbbox")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#t-1 .fbbox")).toBeHidden();   // kein KI-Feedback zur Weltkarte
  const prompt = (await mockRequests("check"))[0].messages.map((m) => m.content).join("\n");
  expect(prompt).toContain("### Antwort zu Aufgabe 2\nAntwort als Tabelle mit den Spalten: Produkt, Land\n<<<\n" + tableText + "\n>>>");
  expect(prompt).not.toMatch(/Brasilien|Kaffee|Aufgabe 1\b/);
  const fbCall = (await s.calls((r) => r.path === "/api/feedback"))[0];
  expect(JSON.parse(fbCall.reqBody).answers).toEqual(["", tableText, "Weil sich Länder spezialisieren."]);
  expect(JSON.parse(fbCall.reqBody).only).toEqual([2, 3]);
  expect(mapText).toContain("Brasilien");
  await submit(page);
  await closePage(s);

  // Lehrkraft: Antwortart in den Blattdetails, Tabelle und Zuordnungen in den Abgaben
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-sel-tasks .ansinfo").nth(0)).toContainText("Antwortart: Weltkarten-Zuordnung (4 Karten)");
  await expect(tp.locator("#t-sel-tasks .ansmap li").nth(0)).toHaveText("Kaffee – Bohnen aus dem Hochland: Brasilien, Vietnam");
  await expect(tp.locator("#t-sel-tasks .ansinfo").nth(1)).toContainText("Spalten: Produkt · Land – 2 Zeilen vorgegeben");
  await tp.locator("#t-subs-body tr.main").first().click();
  const det = tp.locator("#t-subs-body tr.details").first();
  await expect(det.locator(".dtask").nth(0).locator(".task-label").first()).toHaveText("Aufgabe 1 · Weltkarten-Zuordnung");
  // abgegebene Fassung: Spalte „Eingabe nach dem KI-Feedback“ bzw. – Weltkarte, nie mit KI-Feedback – die einzige Spalte
  const finalCell = (k) => det.locator(".dtask").nth(k).locator("table.cmp > tbody > tr > td").last();
  await expect(det.locator(".dtask").nth(0).locator("table.cmp > thead th")).toHaveText(["Abgegebene Fassung (ohne KI-Feedback zum Überarbeiten)"]);
  await expect(finalCell(0).locator(".mapans-list li")).toHaveText(["Kaffee → zugeordnet zu Brasilien", "Tee → zugeordnet zu Indien", "Auto → zugeordnet zu Deutschland", "Kakao → zugeordnet zu Elfenbeinküste"]);
  await expect(finalCell(0).locator(".mapans-sum")).toHaveText("Zugeordnet: 4 von 4");
  await expect(det.locator(".dtask").nth(1).locator(".task-label").first()).toHaveText("Aufgabe 2 · Tabelle");
  await expect(finalCell(1).locator("table.anstable th")).toHaveText(["Produkt", "Land"]);
  await expect(finalCell(1).locator("table.anstable tbody tr")).toHaveCount(3);
  await expect(finalCell(1).locator("table.anstable tbody td")).toHaveText(["Weizen", "Kanada", "Reis", "China", "Tee", ""]);

  // Sichern und wieder laden: Antwortarten und Kartenbild reisen mit
  const [dl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-export")]);
  const pdf = await readFile(await dl.path());
  const rec = sheetRecordOf(pdf);
  expect(rec.tasks.map((x) => (x.answer || { type: "text" }).type)).toEqual(["map", "table", "text"]);
  expect(rec.tasks[0].images).toEqual([expect.objectContaining({ mode: "card", ref: rec.tasks[0].answer.items[0].image })]);
  expect(rec.tasks[0].answer.items.map((x) => x.countries.map((c) => c.id))).toEqual([["076", "704"], ["356"], ["384"], ["276"]]);
  expect(pdf.toString("latin1")).toContain("(Antwortart: Weltkarten-Zuordnung mit 4 Karten");
  await tp.setInputFiles("#t-import-file", { name: "w.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(tp.locator("#tv-builder")).toBeVisible({ timeout: 30_000 });
  expect(await tp.$$eval(".bans-type", (l) => l.map((x) => x.value))).toEqual(["map", "table", "text"]);
  expect(await tp.locator("#b-rows > tr").nth(0).locator(".bitem-label").evaluateAll((l) => l.map((x) => x.value))).toEqual(["Kaffee", "Tee", "Kakao", "Auto"]);
  await expect(tp.locator("#b-rows > tr").nth(0).locator(".bitem-pic img")).toHaveCount(1);
  await expect(tp.locator("#bc-2")).toHaveValue("Produkt\nLand");
  await expect(tp.locator("#b-err")).toHaveText("");
  // aufräumen
  await tp.click("#b-back");   // frisch geladen, nichts geändert → ohne Rückfrage
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await tp.locator("#t-sheets-body tr", { hasText: shown }).click();
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

/* ---------- Antwortart Foto ---------- */
test("7s Antwortart Foto: Lehrkraft legt eine Foto-Aufgabe an (mit Vorschlägen für die Checkliste – nie an eine KI) → Schüler:in nimmt ein Foto auf (verkleinert, JPEG), lädt neu, ersetzt es, holt KI-Feedback (das Foto geht nie an die KI) und gibt ab (verschlüsselt, Lösungs-PDF mit Foto) → Lehrkraft sieht, vergrößert und lädt das Foto", async ({ browser, request }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Plakat-Galerie");
  await tp.fill("#bq-1", "Fotografiere dein Kunstwerk so, dass alles zu sehen ist.");
  await tp.fill("#bs-1", "Das ganze Kunstwerk ist zu sehen");
  expect(await tp.$$eval("#bt-1 option", (l) => l.map((o) => [o.value, o.textContent]))).toEqual([["text", "Textfeld (Vorgabe)"], ["table", "Tabelle"], ["map", "Weltkarten-Zuordnung"], ["photo", "Foto oder Zeichnung"], ["gap", "Lückentext"], ["wippe", "Argumentationswippe"]]);
  await bEdit(tp, 1, "ans"); await tp.selectOption("#bt-1", "photo");
  await expect(tp.locator("#bs-1")).toBeVisible();   // Vorschläge für die Checkliste auch bei einer Foto-Aufgabe (seit 03.12.2026; für die Lösungs-PDF)
  await expect(tp.locator("#b-rows > tr").nth(0).locator(".nosol")).toHaveText("Foto oder Zeichnung: Beschreiben Sie, was auf dem Bild zu sehen sein soll. Die Punkte stehen in der Lösungs-PDF; das Bild selbst geht nie an eine KI, ein KI-Feedback gibt es dazu nicht.");
  await expect(tp.locator("#b-rows > tr").nth(0).locator(".bans-photo")).toContainText("Höchstens 3 Foto-Aufgaben je Feibeitsblatt.");
  await tp.fill("#bq-2", "Erkläre, was dein Kunstwerk zeigt.");
  await tp.fill("#bs-2", "- Farben\n- Licht");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await confirmChecklist(tp, { solution: false });   // KI-Feedback zur Textaufgabe (die Punkte zur Foto-Aufgabe stehen nur in der Lösungs-PDF)
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.tasks.map((x) => x.answer)).toEqual([{ type: "photo" }, { type: "text" }]);
  expect(JSON.stringify(pub)).not.toContain("Das ganze Kunstwerk ist zu sehen");   // nie öffentlich

  // Schüler:in: Foto aufnehmen (die Kamera-Auswahl mit capture="environment"), Vorschau, Größe
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "fo", nachname: "to", geb: "--06-07", klasse: "9a" });
  await expect(page.locator("#sheet-meta")).toContainText("Bei einer Foto-Aufgabe nimmst du ein Foto auf, wählst ein Bild aus oder zeichnest direkt auf einer weißen Fläche.");
  await expect(page.locator("#privacy-photo")).toBeVisible();
  await expect(page.locator("#privfull-ed")).toContainText("Bei einer Foto-Aufgabe gehört das Foto, das du aufnimmst oder auswählst, zu deinen Antworten");
  const w = page.locator("#a-1");
  await expect(w.locator(".photo-none")).toHaveText("Noch kein Foto.");
  await expect(w.locator(".photo-cam")).toHaveText("Foto aufnehmen");
  await expect(w.locator(".photo-pick")).toHaveText("Bild auswählen");
  await expect(w.locator(".photo-del")).toBeHidden();
  await expect(page.locator("#t-1 .ltbtn, #t-1 .charcount")).toHaveCount(0);   // keine Rechtschreibprüfung, kein Zähler
  expect(await w.locator("input.photo-file").evaluateAll((l) => l.map((x) => [x.accept, x.getAttribute("capture")]))).toEqual([["image/*", "environment"], ["image/*", null]]);
  await w.locator("input.photo-file").nth(0).setInputFiles({ name: "kunstwerk.png", mimeType: "image/png", buffer: makePng(1600, 1200, [40, 120, 200]) });
  await expect(w.locator(".photo-stat")).toHaveText("Foto übernommen.");
  await expect(w.locator(".photo-view img")).toHaveAttribute("src", /^data:image\/jpeg;base64,\/9j\//);
  await expect(w.locator(".photo-meta")).toHaveText(/^1280 × 960 Pixel · \d+ KB$/);   // längste Seite 1280 px
  await expect(w.locator(".photo-cam")).toHaveText("Neues Foto aufnehmen");
  await expect(w.locator(".photo-pick")).toHaveText("Anderes Bild auswählen");
  await expect(w.locator(".photo-del")).toBeVisible();
  const shots = process.env.PHOTO_SHOTS_OUT;   // PHOTO_SHOTS_OUT=<Ordner>: Bildschirmfotos der Foto-Aufgabe (Schreibbereich, Lehrkraft) und die Lösungs-PDF
  if (shots) { await mkdir(shots, { recursive: true }); await page.locator("#t-1").screenshot({ path: join(shots, "7s-schueler.png") }); }
  // Vergrößern (eigene Vergrößerung der Seite), Esc schließt
  await w.locator(".photo-view").click();
  await expect(page.locator("#lightbox")).toBeVisible();
  expect(await page.locator("#lb-img").getAttribute("src")).toBe(await w.locator(".photo-view img").getAttribute("src"));
  await page.keyboard.press("Escape");
  await expect(page.locator("#lightbox")).toBeHidden();
  // Zwischenstand: Textform „[Foto]“, das Foto in photos (JPEG als data:-URL)
  const draftOf = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")); return k ? JSON.parse(localStorage.getItem(k)) : null; });
  await expect.poll(async () => ((await draftOf()) || {}).answers).toEqual(["[Foto]", ""]);
  const photo1 = (await draftOf()).photos[0];
  expect(photo1).toMatch(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
  expect((await draftOf()).photos[1]).toBeNull();
  await typeAt(page, "#a-2", "Es zeigt den Himmel mit Licht.");
  // Neu laden → „Weiterschreiben“: das Foto ist wieder da
  await page.waitForTimeout(700);
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(w.locator(".photo-view img")).toHaveAttribute("src", photo1);
  await expect(w.locator(".photo-meta")).toHaveText(/^1280 × 960 Pixel · \d+ KB$/);
  // Ersetzen mit „Bild auswählen“ (kleiner als 1280 px: Größe bleibt), Entfernen abgebrochen
  await w.locator("input.photo-file").nth(1).setInputFiles({ name: "kunstwerk2.png", mimeType: "image/png", buffer: makePng(400, 300, [200, 60, 30]) });
  await expect(w.locator(".photo-meta")).toHaveText(/^400 × 300 Pixel · \d+ KB$/);
  const photo2 = await w.locator(".photo-view img").getAttribute("src");
  expect(photo2).not.toBe(photo1);
  await w.locator(".photo-del").click();
  await confirmDialog(page, "Foto entfernen?", false);
  await expect(w.locator(".photo-view img")).toHaveAttribute("src", photo2);
  // kein Bild → Fehlermeldung, das Foto bleibt
  await w.locator("input.photo-file").nth(1).setInputFiles({ name: "notiz.txt", mimeType: "text/plain", buffer: Buffer.from("kein Bild") });
  await expect(w.locator(".photo-stat")).toHaveText("Das ist kein Bild. Bitte nimm ein Foto auf oder wähle ein Bild aus.");
  await expect(w.locator(".photo-view img")).toHaveAttribute("src", photo2);
  // KI-Feedback: das Foto geht nie an den Server oder die KI – nicht einmal die Textform „[Foto]“, und die Foto-Aufgabe nicht in den Prompt
  await mockReset();
  await page.click("#fb-btn");
  await confirmDialog(page, "KI-Feedback zu Aufgabe 2 anfordern?");
  await expect(page.locator("#t-2 .fbbox")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#t-1 .fbbox")).toBeHidden();   // kein KI-Feedback zum Foto
  const fbCall = (await s.calls((r) => r.path === "/api/feedback"))[0];
  expect(JSON.parse(fbCall.reqBody).answers).toEqual(["", "Es zeigt den Himmel mit Licht."]);
  const prompt = (await mockRequests("check"))[0].messages.map((m) => m.content).join("\n");
  expect(prompt).not.toMatch(/Kunstwerk so|\[Foto\]|### Aufgabe 1\b|base64/);
  // Erstversuch (nach dem KI-Feedback): erste Fassung ohne Foto – das Foto kommt erst mit der Abgabe
  await expect.poll(async () => (await s.calls((e) => e.path === "/api/submit" && JSON.parse(e.reqBody || "{}").stage === "first" && e.status === 200)).length, { timeout: 30_000 }).toBe(1);
  const priv = await teacherPriv();
  const firstRow = (await d1Query(`SELECT stage, envelope FROM submissions WHERE sheet_code='${code}'`))[0];
  expect(firstRow.stage).toBe("first");
  const firstP = await openEnvelope(priv, JSON.parse(firstRow.envelope));
  expect(firstP.answers).toEqual([{ first: null, final: null }, { first: "Es zeigt den Himmel mit Licht.", final: null }]);   // nur Aufgaben mit KI-Feedback
  await submit(page);
  // Abgabe in D1: verschlüsselt (kein Base64 des Fotos im Klartext), entschlüsselt mit dem Foto in answers[0].photo
  const row = (await d1Query(`SELECT stage, envelope, final_env FROM submissions WHERE sheet_code='${code}'`))[0];
  expect(row.stage).toBe("final");
  expect(row.envelope).not.toContain(photo2.slice(23, 120));
  const fin = await openEnvelope(priv, JSON.parse(row.envelope));
  expect(fin.answers[0]).toEqual({ first: "[Foto]", final: "[Foto]", photo: photo2 });
  expect(fin.answers[1]).toEqual({ first: "Es zeigt den Himmel mit Licht.", final: "Es zeigt den Himmel mit Licht." });
  expect(row.final_env).toBeNull();   // keine finale KI-Rückmeldung
  // Lösungs-PDF: das Foto ist eingebettet (JPEG, /DCTDecode), Aufbau gültig, XMP zuletzt
  const [sdl] = await Promise.all([page.waitForEvent("download"), page.click("#done-pdf")]);
  const sol = await readFile(await sdl.path());
  if (shots) await writeFile(join(shots, "7s-loesungen.pdf"), sol);
  const st = pdfStructure(sol);
  expect(st.s).toMatch(/\/Type \/XObject \/Subtype \/Image \/Width 400 \/Height 300 \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode \/Length \d+ >>\nstream\n\xFF\xD8/);
  expect(st.s).toMatch(/\/XObject << \/Im1 \d+ 0 R >>/);
  const xmp = /\/Metadata (\d+) 0 R/.exec(st.objAt(1));
  if (xmp) expect(Number(xmp[1])).toBe(st.count - 1);
  const solTask = pdfTaskText(sol.toString("latin1"), 1).text;
  expect(solTask).toContain("Meine Antwort (abgegebene Fassung):");
  expect(solTask).not.toMatch(/\[Foto|\(kein Foto\)|KI-Rückmeldung|kein KI-Feedback/);   // statt der Textform das Foto, keine KI-Hinweise
  expect(await draftOf()).toBeNull();   // nach der Abgabe kein Zwischenstand (samt Foto) mehr auf dem Gerät
  await closePage(s);

  // Lehrkraft: Antwortart in den Blattdetails, Foto in den Details (vergrößern, herunterladen), Lösungs-PDF mit Foto
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-sel-tasks .ansinfo").nth(0)).toContainText("Antwortart: Foto oder Zeichnung");
  await expect(tp.locator("#t-sel-tasks .si").nth(0).locator(".sol")).toHaveText("Das ganze Kunstwerk ist zu sehen");   // die Vorschläge für die Checkliste
  await tp.locator("#t-subs-body tr.main").first().click();
  const det = tp.locator("#t-subs-body tr.details").first();
  await expect(det.locator(".dtask").nth(0).locator(".task-label").first()).toHaveText("Aufgabe 1 · Foto oder Zeichnung");
  await expect(det.locator(".dtask").nth(0).locator("table.cmp th")).toHaveText(["Abgegebenes Foto"]);
  await expect(det.locator(".dtask").nth(0).locator(".dphoto img")).toHaveAttribute("src", photo2);
  await expect(det.locator(".dtask").nth(0).locator(".dphoto .photo-meta")).toHaveText(/^400 × 300 Pixel · \d+ KB$/);
  await expect(det.locator(".dtask").nth(0).locator(".dfb")).toHaveCount(0);   // kein KI-Feedback zum Foto
  if (shots) await det.locator(".dtask").nth(0).screenshot({ path: join(shots, "7s-lehrkraft.png") });
  await det.locator(".dtask").nth(0).locator(".dphoto-view").click();
  await expect(tp.locator("#lightbox")).toBeVisible();
  expect(await tp.locator("#lb-img").getAttribute("src")).toBe(photo2);
  await tp.click("#lb-close");
  await expect(tp.locator("#lightbox")).toBeHidden();
  const [pdl] = await Promise.all([tp.waitForEvent("download"), det.locator(".dphoto-dl").click()]);
  expect(pdl.suggestedFilename()).toBe(`Feibeitsblatt-Foto-${shown}-9a-FoTo-Aufgabe-1.jpg`);
  const jpg = await readFile(await pdl.path());
  expect(jpg.toString("base64")).toBe(photo2.slice(23));
  const [adl] = await Promise.all([tp.waitForEvent("download"), det.locator("button.dpdf").click()]);
  expect(pdfStructure(await readFile(await adl.path())).s).toContain("/Filter /DCTDecode");
  // analoges Arbeitsblatt (Checkliste bestätigt: gleich das PDF): bei der Foto-Aufgabe ein Rahmen zum Zeichnen oder Einkleben statt Schreiblinien
  await expect(tp.locator("#ck-intro1")).toContainText("bei einer Foto-Aufgabe einen Rahmen zum Zeichnen oder Einkleben");
  const [ndl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);
  const analog = pdfStreams(await readFile(await ndl.path())).map((x) => pdfPieces(x.data.toString("latin1")).map((q) => q.t).join(" ")).join(" ");
  expect(analog).toContain("Hier kannst du zeichnen oder ein Foto einkleben.");
  expect(analog.match(/Hier kannst du zeichnen/g)).toHaveLength(1);   // nur bei der Foto-Aufgabe
  // Sichern und wieder laden: die Antwortart reist mit (samt Vorschlägen für die Checkliste)
  const [xdl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-export")]);
  const xpdf = await readFile(await xdl.path());
  const rec = sheetRecordOf(xpdf);
  expect(rec.tasks.map((x) => [x.answer || { type: "text" }, x.solution])).toEqual([[{ type: "photo" }, "Das ganze Kunstwerk ist zu sehen"], [{ type: "text" }, "- Farben\n- Licht"]]);
  expect(pdfShownText(xpdf)).toContain("Antwortart: Foto oder Zeichnung – die Schüler:innen nehmen ein Foto auf, wählen ein Bild aus oder zeichnen auf einer weißen Fläche (nie an eine KI)");
  await tp.setInputFiles("#t-import-file", { name: "p.pdf", mimeType: "application/pdf", buffer: xpdf });
  await expect(tp.locator("#tv-builder")).toBeVisible({ timeout: 30_000 });
  expect(await tp.$$eval(".bans-type", (l) => l.map((x) => x.value))).toEqual(["photo", "text"]);
  // seit dem 03.12.2026 auch bei Fotos: Vorschläge für die Checkliste (nach dem Laden als Ansicht, nur für die Lehrkraft)
  await expect(tp.locator("#b-rows > tr").nth(0).locator(".bsec-sol .bteach-list li")).toHaveText(["Das ganze Kunstwerk ist zu sehen"]);
  await expect(tp.locator("#bs-1")).toHaveValue("Das ganze Kunstwerk ist zu sehen");
  await expect(tp.locator("#b-err")).toHaveText("");
  await tp.click("#b-back");   // frisch geladen, nichts geändert → ohne Rückfrage
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await tp.locator("#t-sheets-body tr", { hasText: shown }).click();
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  // aufräumen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("7d Testdatei „Ein Auto – eine Welt“: Import übernimmt alles (Weltkarte mit Kartenbildern, Tabelle, Textaufgaben) → neues Blatt erscheint bei den Schüler:innen richtig", async ({ browser }) => {
  const pdf = await readFile(FIXTURE), rec = sheetRecordOf(pdf);
  const types = rec.tasks.map((x) => (x.answer && x.answer.type) || "text");
  expect(types).toEqual(["map", "table", "text", "text"]);
  const map = rec.tasks[0].answer, cardImgs = rec.tasks[0].images.filter((m) => m.mode === "card");
  expect(map.items).toHaveLength(12); expect(cardImgs).toHaveLength(12);
  expect(rec.tasks.some((x) => "videos" in x)).toBe(false);   // Sicherung aus der Zeit vor den Videos: lädt unverändert
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.setInputFiles("#t-import-file", FIXTURE.pathname);
  await expect(tp.locator("#tv-builder")).toBeVisible({ timeout: 30_000 });
  await expect(tp.locator("#b-import")).toContainText(`„${rec.title}“ wurde aus der PDF-Datei geladen`);
  await expect(tp.locator("#b-err")).toHaveText("");
  expect(await tp.$$eval(".bans-type", (l) => l.map((x) => x.value))).toEqual(types);
  const r1 = tp.locator("#b-rows > tr").nth(0);
  expect(await r1.locator(".bitem-label").evaluateAll((l) => l.map((x) => x.value))).toEqual(map.items.map((x) => x.label));
  await expect(r1.locator(".bitem-pic img")).toHaveCount(map.items.filter((x) => x.image).length);
  await expect(r1.locator(".bchip")).toHaveCount(map.items.reduce((n, x) => n + x.countries.length, 0));
  await expect(r1.locator(".bchip.bad")).toHaveCount(0);   // alle Länder sind auf der Weltkarte anklickbar
  await expect(tp.locator("#bs-1")).toBeHidden();
  await expect(tp.locator("#bc-2")).toHaveValue(rec.tasks[1].answer.columns.join("\n"));
  await expect(tp.locator("#br-2")).toHaveValue(String(rec.tasks[1].answer.rows));
  for (const [i, x] of rec.tasks.entries()) { await bEdit(tp, i + 1, "q"); await expect(tp.locator("#bq-" + (i + 1))).toHaveText(x.text, { useInnerText: true }); }
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-img")).toHaveText(`Alle ${cardImgs.length} Bilder sind gespeichert.`, { timeout: 60_000 });
  const shown = (await tp.locator("#b-res-code").textContent()).trim();
  expect(shown).not.toBe(fmtCodeOf(rec.code));
  // Schüler:innen: zwölf Karten mit Bild, Tabelle mit den Spalten, zwei Textfelder; eine Zuordnung klappt
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "mo", nachname: "si", geb: "--11-11", klasse: "7b" });
  await expect(page.locator("#a-1 .mcard")).toHaveCount(12);
  await expect(page.locator("#a-1 .mcard-label")).toHaveText(map.items.map((x) => x.label));
  await expect(page.locator("#a-1 .mcard-img img")).toHaveCount(map.items.filter((x) => x.image).length);
  await expect(page.locator("#a-2 th")).toHaveText(rec.tasks[1].answer.columns);
  await expect(page.locator("#a-2 tbody tr")).toHaveCount(rec.tasks[1].answer.rows);
  await expect(page.locator("textarea.answer:not(.measure)")).toHaveCount(2);
  await expect(page.locator("#t-1 .task-material")).toHaveCount(rec.tasks[0].material.length ? 1 : 0);
  await expect(page.locator(".task-video, .task-videos")).toHaveCount(0);
  const big = map.items.findIndex((x) => x.countries.some((c) => ["076", "036", "156", "643", "840", "124"].includes(c.id)));
  const cid = map.items[big].countries.find((c) => ["076", "036", "156", "643", "840", "124"].includes(c.id)).id;
  await page.locator("#a-1 .mcard").nth(big).click();
  await clickCountry(page, 1, cid);
  await expect(page.locator("#a-1 .mcard").nth(big)).toHaveClass(/done/);
  await expect(page.locator("#mp-1")).toHaveText("1 von 12 Karten zugeordnet");
  await closePage(s);
  // aufräumen
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});
const fmtCodeOf = (c) => String(c || "").slice(0, 3) + "-" + String(c || "").slice(3);

test("7e Formatierte Aufgabenstellung: Lehrkraft setzt ein Wort fett und fügt einen Link ein → Schüler:in sieht beides (Link in neuem Tab), die KI nur den reinen Text; Vorlage und Sicherung → Import behalten die Formatierung", async ({ browser, request }) => {
  const LINK = BASE_URL + "/api/health?q=aufgabe";
  const PLAIN1 = "Erkläre den Wasserkreislauf.\nNutze die Grafik auf dieser Seite";
  const FMT1 = [[{ t: "Erkläre den " }, { t: "Wasserkreislauf", f: "b" }, { t: "." }], [{ t: "Nutze die Grafik auf " }, { t: "dieser Seite", h: LINK }]];
  const FMT2 = [[{ t: "Beschreibe " }, { t: "einen", f: "i" }, { t: " Regentag." }]];
  const TEXT3 = "Was passiert mit Pfützen in der Sonne?\n\n    Tipp: Denk an die Wärme.";   // Leerzeile und Einrückung bleiben
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Formatierte Aufgaben");
  const r0 = tp.locator("#b-rows > tr").nth(0), q1 = tp.locator("#bq-1");
  await expect(q1).toHaveClass(/is-empty/);
  // Aufgabe 1: tippen, ein Wort per Strg+B fett, Zeilenumbruch, Link über die Werkzeugleiste der Aufgabenstellung
  await q1.click();
  await tp.keyboard.type("Erkläre den ");
  await tp.keyboard.press("Control+B"); await tp.keyboard.type("Wasserkreislauf"); await tp.keyboard.press("Control+B");
  await tp.keyboard.type(".");
  await tp.keyboard.press("Enter");
  await tp.keyboard.type("Nutze die Grafik auf dieser Seite");
  for (let i = 0; i < "dieser Seite".length; i++) await tp.keyboard.press("Shift+ArrowLeft");
  await r0.locator(".bq-bar .fmtbtn", { hasText: "Link" }).click();
  await expect(tp.locator("#linkdlg")).toHaveClass(/open/);
  await expect(tp.locator("#ld-text")).toHaveValue("dieser Seite");
  await tp.fill("#ld-url", "javascript:alert(1)");
  await tp.click("#ld-ok");
  await expect(tp.locator("#ld-err")).toHaveText("Bitte eine gültige Adresse eingeben, z. B. https://www.beispiel.de");
  await tp.fill("#ld-url", LINK);
  await tp.keyboard.press("Enter");
  await expect(tp.locator("#linkdlg")).not.toHaveClass(/open/);
  await expect(q1.locator("b")).toHaveText("Wasserkreislauf");
  await expect(q1.locator("a")).toHaveText("dieser Seite");
  await expect(q1.locator("a")).toHaveAttribute("href", LINK);
  await expect(q1).not.toHaveClass(/is-empty/);
  await expect(r0.locator(".bmat-edit a, .bmat-edit b")).toHaveCount(0);   // das Material bleibt unberührt
  // die Knöpfe der Aufgabenstellung folgen dem Cursor, die des Materials nicht
  await q1.locator("b").click();
  await expect(r0.locator(".bq-bar .fmtbtn", { hasText: "F" })).toHaveAttribute("aria-pressed", "true");
  await expect(r0.locator('.bmat .fmtbtn[aria-pressed="true"]')).toHaveCount(0);
  await tp.fill("#bs-1", "Achte darauf, ob Verdunstung und Niederschlag erklärt werden.");
  // Aufgabe 2: HTML aus der Zwischenablage – nur fett/kursiv/unterstrichen und http(s)-Links bleiben (wie beim Material)
  await tp.locator("#bq-2").click();
  await tp.locator("#bq-2").evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData("text/html", '<p style="color:red">Beschreibe <i>einen</i> <a href="javascript:alert(1)">Regen</a>tag.</p><script>window.__q = 1</script><img src="https://example.org/t.png">');
    dt.setData("text/plain", "Beschreibe einen Regentag.");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(tp.locator("#bq-2 i")).toHaveText("einen");
  await expect(tp.locator("#bq-2 a, #bq-2 img, #bq-2 script")).toHaveCount(0);
  expect(await tp.evaluate(() => window.__q)).toBeUndefined();
  // Aufgabe 3: reiner Text (bleibt ohne textFmt), getippt mit Leerzeile und eingerückter Zeile
  await tp.locator("#bq-3").click();
  await tp.keyboard.type("Was passiert mit Pfützen in der Sonne?");
  await tp.keyboard.press("Enter"); await tp.keyboard.press("Enter");
  await tp.keyboard.type("    Tipp: Denk an die Wärme.");
  await tp.fill("#bs-3", "Achte auf das Wort Verdunstung.");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await confirmChecklist(tp, { solution: false });
  // auch der Vorschlag der Checkliste bekommt die Aufgabenstellung nur als reinen Text
  const ckPrompt = (await mockRequests("checklist")).at(-1).messages.map((m) => m.content).join("\n");
  expect(ckPrompt).toContain(PLAIN1);
  expect(ckPrompt).not.toContain("/api/health");
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const [row] = await d1Query(`SELECT tasks FROM sheets WHERE code='${code}'`);
  expect(JSON.parse(row.tasks).map((x) => [x.text, x.textFmt])).toEqual([[PLAIN1, FMT1], ["Beschreibe einen Regentag.", FMT2], [TEXT3, undefined]]);
  const pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.tasks.map((x) => [x.text, x.textFmt])).toEqual([[PLAIN1, FMT1], ["Beschreibe einen Regentag.", FMT2], [TEXT3, []]]);
  expect(JSON.stringify(pub)).not.toMatch(/Verdunstung und Niederschlag|solution/);

  // Schüler:in: fettes Wort und Link (neuer Tab, ohne Opener/Referrer); der übrige Text ist dann normal, damit Fett auffällt
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "jo", nachname: "wa", geb: "--04-04", klasse: "7c" });
  await expect(page.locator("#q-1 b")).toHaveText("Wasserkreislauf");
  const a = page.locator("#q-1 a");
  await expect(a).toHaveAttribute("href", LINK);
  await expect(a).toHaveAttribute("target", "_blank");
  await expect(a).toHaveAttribute("rel", "noopener noreferrer");
  await expect(a.locator(".sr-only")).toHaveText("(öffnet in neuem Tab)");
  await expect(page.locator("#q-1 p")).toHaveCount(2);   // zwei Zeilen wie im Editor
  await expect(page.locator("#q-1")).toHaveClass(/has-b/);
  expect(await page.$eval("#q-1", (e) => getComputedStyle(e).fontWeight)).toBe("400");
  expect(await page.$eval("#q-1 b", (e) => getComputedStyle(e).fontWeight)).toBe("700");
  await expect(page.locator("#q-2 i")).toHaveText("einen");
  expect(await page.$eval("#q-2", (e) => getComputedStyle(e).fontWeight)).toBe("400");   // Aufgabenstellung in normaler Schrift (seit 08.12.2026)
  // „Aufgabe n“ darüber fett, größer und in Schriftfarbe (nicht mehr klein, grau und in Großbuchstaben)
  const lbl = await page.$eval("#l-2", (e) => { const c = getComputedStyle(e); return { w: c.fontWeight, size: parseFloat(c.fontSize), tt: c.textTransform, color: c.color }; });
  const qs = await page.$eval("#q-2", (e) => ({ size: parseFloat(getComputedStyle(e).fontSize), color: getComputedStyle(e).color }));
  expect(lbl).toMatchObject({ w: "700", tt: "none", color: qs.color });
  expect(lbl.size).toBeGreaterThan(qs.size);
  await expect(page.locator("#l-2")).toHaveText("Aufgabe 2");
  await expect(page.locator("#q-3")).toHaveText(TEXT3);
  await expect(page.locator("#q-3")).not.toHaveClass(/qtext/);
  expect(await page.$eval("#q-1", (e) => getComputedStyle(e).fontFamily)).toBe(await page.$eval("#q-3", (e) => getComputedStyle(e).fontFamily));
  // KI: die Aufgabenstellung nur als reiner Text – ohne Formatierung und ohne Link-Adresse
  for (let i = 1; i <= 3; i++) await typeAt(page, "#a-" + i, "Wasser verdunstet in der Sonne.");
  await mockReset();
  await requestFeedback(page);
  const prompt = (await mockRequests("check"))[0].messages.map((m) => m.content).join("\n");
  expect(prompt).toContain("### Aufgabe 1\nAufgabenstellung:\n<<<\n" + PLAIN1 + "\n>>>");
  expect(prompt).toContain("### Aufgabe 3\nAufgabenstellung:\n<<<\n" + TEXT3 + "\n>>>");
  expect(prompt).not.toContain("/api/health");
  expect(prompt).not.toMatch(/<b>|"f":|textFmt/);
  await submit(page);
  await closePage(s);

  // Lehrkraft: Blattdetails und Abgaben-Details zeigen die Formatierung, Links in neuem Tab
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  const si0 = tp.locator("#t-sel-tasks .si").nth(0);
  await expect(si0.locator(".qtext b")).toHaveText("Wasserkreislauf");
  await expect(si0.locator(".qtext a")).toHaveAttribute("target", "_blank");
  await expect(tp.locator("#t-sel-tasks .si").nth(2).locator(".qtext")).toHaveCount(0);
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-subs-body tr.main")).toHaveCount(1);
  await tp.locator("#t-subs-body tr.main").nth(0).click();
  const dt0 = tp.locator("#t-subs-body tr.details:visible .dtask").nth(0);
  await expect(dt0.locator(".dtask-text b")).toHaveText("Wasserkreislauf");
  await expect(dt0.locator(".dtask-text a")).toHaveAttribute("rel", "noopener noreferrer");
  expect(await tp.locator("#t-subs-body tr.details:visible .dtask").nth(2).locator(".dtask-text").textContent()).toBe(TEXT3);

  // „Als Vorlage verwenden“ übernimmt die Formatierung in den Editor
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#bq-1 b")).toHaveText("Wasserkreislauf");
  await expect(tp.locator("#bq-1 a")).toHaveAttribute("href", LINK);
  await expect(tp.locator("#bq-3")).toHaveText(TEXT3);
  await tp.click("#b-back");   // nichts geändert → ohne Rückfrage
  await expect(tp.locator("#tv-overview")).toBeVisible();

  // Sicherung: Datensatz mit textFmt (nur bei formatierten Aufgaben); Import → Editor formatiert → neues Blatt mit derselben Formatierung
  await tp.locator("#t-sheets-body tr", { hasText: shown }).click();
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  const [dl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-export")]);
  const pdf = await readFile(await dl.path()), rec = sheetRecordOf(pdf);
  expect(rec.tasks.map((x) => [x.text, x.textFmt])).toEqual([[PLAIN1, FMT1], ["Beschreibe einen Regentag.", FMT2], [TEXT3, undefined]]);
  await tp.setInputFiles("#t-import-file", { name: "Formatiert.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#b-err")).toHaveText("");
  await expect(tp.locator("#bq-1 b")).toHaveText("Wasserkreislauf");
  await expect(tp.locator("#bq-1 a")).toHaveAttribute("href", LINK);
  await bEdit(tp, 1, "q");
  await expect(tp.locator("#bq-1")).toHaveText(PLAIN1, { useInnerText: true });
  await expect(tp.locator("#bq-2 i")).toHaveText("einen");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown2 = (await tp.locator("#b-res-code").textContent()).trim();
  expect(shown2).not.toBe(shown);
  const pub2 = await (await request.get("/api/sheet/" + shown2.replace("-", ""))).json();
  expect(pub2.sheet.tasks.map((x) => [x.text, x.textFmt])).toEqual(pub.sheet.tasks.map((x) => [x.text, x.textFmt]));

  // aufräumen: beide Blätter löschen
  await tp.click("#b-res-back");
  for (const c of [shown2, shown]) {
    await tp.locator("#t-sheets-body tr", { hasText: c }).click();
    await expect(tp.locator("#t-sel-code")).toHaveText(c);
    await tp.click("#t-del-sheet");
    await confirmDialog(tp, "Feibeitsblatt löschen?");
    await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  }
  await closePage(t);
});

test("7i Löschfrist: Kürzen fragt nach und löscht ältere Einträge sofort (der Server löscht nie mehr als bestätigt), Verlängern erinnert an die neue Information, Laden/Speichern scheitert ohne Folgen; aufgeklappte Abgaben nennen nach einer Friständerung sofort das neue Löschdatum; der tägliche Zeitplan löscht nach der Frist (lokal ausgelöst)", async ({ browser, request }) => {
  const t = await openPage(browser);
  const page = t.page;
  await teacherLogin(page, PW);
  // eigenes Blatt mit drei Abgaben (ohne KI-Auftrag); eine davon per D1 zehn Tage zurückdatiert
  await page.click("#t-new");
  await page.fill("#b-title", "Löschfrist");
  await page.fill("#bq-1", "Wie heißt deine Lieblingsstadt?");
  await clickGen(page);
  await expect(page.locator("#b-result")).toBeVisible();
  const code = (await page.locator("#b-res-code").textContent()).trim().replace("-", "");
  const sheet = (await (await request.get("/api/sheet/" + code)).json()).sheet;
  expect(sheet.privacy.retentionDays).toBe(DAYS);
  const ids = [];
  for (const v of ["Ole", "Pia", "Uwe"]) {
    const env = await makeEnvelope(sheet.publicKey, { v: 1, sheetCode: code, sheetTitle: sheet.title, person: { vorname: v, nachname: "Lf", geburtsdatum: "--06-06", klasse: "6a" },
      answers: [{ first: "Rom", final: "Rom" }], feedback: null, feedbackAt: null, noAi: "none", submittedAt: new Date().toISOString() });
    const r = await request.post("/api/submit", { data: { code, envelope: env } });
    expect(r.status()).toBe(200);
    const j = await r.json();
    expect(j.retentionDays).toBe(DAYS);
    ids.push(j.id);
  }
  const back10 = (id) => d1Query(`UPDATE submissions SET received_at = received_at - ${10 * 864e5} WHERE id = ${id}`);
  const idsNow = async () => (await d1Query(`SELECT id FROM submissions WHERE sheet_code='${code}' ORDER BY id`)).map((r) => r.id);
  const storedDays = async () => JSON.parse((await d1Query("SELECT value FROM settings WHERE key='privacy'"))[0].value).retentionDays;
  await back10(ids[1]);
  await page.click("#b-res-back");
  const row = page.locator("#t-sheets-body tr", { hasText: "Löschfrist" });
  await expect(row.locator("td").nth(4)).toHaveText("3");   // innerhalb der Frist von 14 Tagen bleibt alles
  await expect(page.locator("#t-subs-sum")).toHaveText("3 Abgaben");

  // Laden scheitert: Frist und „Speichern“ bleiben gesperrt (sonst stünde eine falsche Frist darin, und „Speichern“ überschriebe
  // sie und löschte ohne Nachfrage); „Erneut laden“ holt den Stand
  await page.route("**/api/teacher/privacy", (r) => r.request().method() === "GET"
    ? r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Der Server ist gerade nicht erreichbar.", code: "unavailable" }) })
    : r.continue());
  await page.click("#t-privacy");
  await expect(page.locator("#pv-status")).toHaveText("Die gespeicherte Löschfrist konnte nicht geladen werden: Der Server ist gerade nicht erreichbar. Speichern ist erst möglich, wenn sie geladen ist.");
  for (const id of ["#pv-save", "#pv-days"]) await expect(page.locator(id)).toBeDisabled();
  await expect(page.locator("#pv-days-effect")).toHaveText("");
  await expect(page.locator("#pv-reload")).toBeVisible();
  await expect(page.locator("#pv-reload")).toBeFocused();
  await page.unroute("**/api/teacher/privacy");
  await page.click("#pv-reload");
  await expect(page.locator("#pv-save")).toBeEnabled();
  await expect(page.locator("#pv-reload")).toBeHidden();
  await expect(page.locator("#pv-days")).toHaveValue(String(DAYS));

  // Kürzen auf 7 Tage: die Seite nennt, was jetzt gelöscht würde, und fragt vor dem Speichern nach (Abbrechen ändert nichts)
  await page.selectOption("#pv-days", "7");
  await expect(page.locator("#pv-days-effect")).toHaveText("Mit dieser Frist würde jetzt 1 älterer Eintrag gelöscht.");
  await page.click("#pv-save");
  await expect(page.locator("#dlg-ok")).toHaveText("Speichern und löschen");
  expect(await confirmDialog(page, "Ältere Abgaben jetzt löschen?", false)).toBe("Mit einer Frist von 7 Tagen wird 1 Abgabe bzw. Erstversuch, der älter ist, sofort endgültig gelöscht. Das lässt sich nicht rückgängig machen.");
  expect(await storedDays()).toBe(DAYS);
  expect(await idsNow()).toEqual(ids);
  // inzwischen ist eine zweite Abgabe älter geworden (die Seite war lange offen): Der Server löscht nie mehr als bestätigt –
  // er speichert nichts, die Seite fragt mit der neuen Zahl erneut (Abbrechen ändert weiter nichts)
  await back10(ids[2]);
  await page.click("#pv-save");
  // erste Rückfrage mit der alten Zahl bestätigen; lokal antwortet der Server so schnell, dass die zweite Rückfrage (dieselbe
  // Dialogbox) erscheint, bevor die erste sichtbar geschlossen ist – deshalb hier auf den neuen Text warten statt aufs Schließen
  await expect(page.locator("#dlg.open")).toBeVisible();
  await expect(page.locator("#dlg-title")).toHaveText("Ältere Abgaben jetzt löschen?");
  await expect(page.locator("#dlg-text")).toHaveText("Mit einer Frist von 7 Tagen wird 1 Abgabe bzw. Erstversuch, der älter ist, sofort endgültig gelöscht. Das lässt sich nicht rückgängig machen.");
  await page.click("#dlg-ok");
  await expect(page.locator("#dlg-text")).toHaveText(/^Nach dem aktuellen Stand/);
  expect(await confirmDialog(page, "Ältere Abgaben jetzt löschen?", false)).toBe("Nach dem aktuellen Stand ist mehr zu löschen als zuvor angezeigt. Mit einer Frist von 7 Tagen werden 2 Abgaben bzw. Erstversuche, die älter sind, sofort endgültig gelöscht. Das lässt sich nicht rückgängig machen.");
  await expect(page.locator("#pv-status")).toHaveText("Nicht gespeichert – es wurde nichts gelöscht.");
  await expect(page.locator("#pv-days-effect")).toHaveText("Mit dieser Frist würden jetzt 2 ältere Einträge gelöscht.");
  expect(await storedDays()).toBe(DAYS);
  expect(await idsNow()).toEqual(ids);
  await page.click("#pv-save");
  await confirmDialog(page, "Ältere Abgaben jetzt löschen?");
  await expect(page.locator("#pv-status")).toHaveText("Gespeichert. Die Schüler:innen sehen die Löschfrist beim nächsten Öffnen eines Feibeitsblattes. 2 ältere Einträge wurden gelöscht.");
  await expect(page.locator("#pv-days-effect")).toHaveText("Mit dieser Frist würde jetzt nichts gelöscht.");
  expect(await idsNow()).toEqual([ids[0]]);
  // Speichern scheitert (Server-Fehler): nichts gespeichert, nichts gelöscht, die Seite sagt es
  await page.selectOption("#pv-days", String(DAYS));
  await page.route("**/api/teacher/privacy", (r) => r.request().method() === "PUT"
    ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Interner Fehler.", code: "internal" }) })
    : r.continue());
  await page.click("#pv-save");
  await expect(page.locator("#pv-status")).toHaveText("Nicht gespeichert – Interner Fehler.");
  await page.unroute("**/api/teacher/privacy");
  expect(await storedDays()).toBe(7);
  // wieder verlängern: gilt auch für schon gespeicherte Abgaben → Hinweis, die Schüler:innen neu zu informieren
  await page.click("#pv-save");
  await expect(page.locator("#pv-status")).toHaveText("Gespeichert. Die Schüler:innen sehen die Löschfrist beim nächsten Öffnen eines Feibeitsblattes. Die längere Frist gilt auch für schon gespeicherte Abgaben – informieren Sie die Schüler:innen neu.");
  // zurück: die Übersicht lädt Blätter und Abgaben neu (gelöschte Einträge zählen sofort nicht mehr – ohne „Aktualisieren“)
  await page.click("#pv-back");
  await expect(page.locator("#t-privinfo")).toContainText(DAYS + " Tage nach dem Eingang automatisch gelöscht.");
  await expect(row.locator("td").nth(4)).toHaveText("1");
  await expect(page.locator("#t-subs-sum")).toHaveText("1 Abgabe");
  // Frist ändern, ohne dass etwas gelöscht wird: ein schon aufgeklapptes Detail nennt sofort das neue Löschdatum
  await page.locator("#t-subs-body tr.main").first().click();
  const dmeta = page.locator("#t-subs-body tr.details:visible .dmeta");
  const dmy = (x) => { const [d, m, y] = x.split(".").map(Number); return Date.UTC(y, m - 1, d); };
  const keepDays = async () => {
    const [, got, del] = /^Abgegeben am (\d\d\.\d\d\.\d{4}).* automatische Löschung ab dem (\d\d\.\d\d\.\d{4})$/.exec(await dmeta.textContent()) || [];
    return Math.round((dmy(del) - dmy(got)) / 864e5);
  };
  expect([DAYS - 1, DAYS]).toContain(await keepDays());
  for (const d of [30, DAYS]) {   // verlängern, dann wieder kürzen (nichts ist älter als die Frist)
    await page.click("#t-privacy");
    await expect(page.locator("#pv-save")).toBeEnabled();
    await page.selectOption("#pv-days", String(d));
    await page.click("#pv-save");
    await expect(page.locator("#pv-status")).toHaveText(/^Gespeichert\./);
    await page.click("#pv-back");
    await expect(dmeta).toBeVisible();
    await expect.poll(async () => [d - 1, d].includes(await keepDays())).toBe(true);   // Eingang + Frist (Ortszeit: bei Zeitumstellung ein Tag weniger)
  }

  // täglicher Zeitplan (Cron „17 2 * * *“, lokal über /cdn-cgi/local/scheduled): löscht, was älter als die Frist ist; das Blatt bleibt
  await d1Query(`UPDATE submissions SET received_at = received_at - ${(DAYS + 1) * 864e5} WHERE id = ${ids[0]}`);
  const cron = await request.get("/cdn-cgi/local/scheduled?cron=" + encodeURIComponent("17 2 * * *") + "&format=json");
  expect(cron.status()).toBe(200);
  expect(await cron.json()).toMatchObject({ outcome: "ok" });
  expect(await d1Query(`SELECT id FROM submissions WHERE sheet_code='${code}'`)).toEqual([]);
  expect((await request.get("/api/sheet/" + code)).status()).toBe(200);
  await page.click("#t-del-sheet");
  await confirmDialog(page, "Feibeitsblatt löschen?");
  await expect(page.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("7j Während die Abgabe gesendet wird: KI-Feedback und „Abbrechen“ sind gesperrt, ein währenddessen geöffneter Dialog schließt sich mit der Bestätigung; ein Nachsehen der Empfänger verwandelt keinen offenen Abgabe-Dialog; erstes Feedback, aber beim Weiterschreiben kein Empfänger → Abgabe wie gewohnt, nichts an die KI", async ({ browser }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Abgabe läuft");
  await tp.fill("#bq-1", TASKS[0].text);
  await tp.fill("#bs-1", TASKS[0].solution);
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await confirmChecklist(tp, { solution: false });
  const shown = (await tp.locator("#b-res-code").textContent()).trim();

  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "sam", nachname: "se", geb: "--09-09", klasse: "7b" });
  await typeAt(page, "#a-1", "Das Gewissen ist eine innere Stimme.");
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route("**/api/submit", async (route) => { await held; await route.continue(); });   // die Abgabe hängt (langsames Netz)
  await page.click("#submit-btn");
  await confirmDialog(page, "Ohne KI-Feedback abgeben?", true, { check: "none" });   // gar nichts an die KI
  await expect(page.locator("#submit-status")).toHaveText("Deine Abgabe wird verschlüsselt und gesendet …");
  await expect(page.locator("#fb-btn")).toBeDisabled();   // kein KI-Feedback nach „ohne KI-Feedback abgegeben“
  await page.click("#ed-cancel");   // „Abbrechen“ fragt nicht erst – die Abgabe käme trotzdem an
  await expect(page.locator("#submit-status")).toHaveText("Deine Abgabe wird gerade gesendet – abbrechen geht jetzt nicht mehr.");
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  // ein Dialog, der während des Sendens aufgeht (Rechtschreibprüfung), bleibt nicht über der Bestätigung stehen
  await page.click("#t-1 .ltbtn");
  await expect(page.locator("#dlg.open")).toBeVisible();
  release();
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  await expect(page.locator("#done-btn")).toBeFocused();
  expect((await s.calls((r) => r.path === "/api/submit")).map((r) => r.status)).toEqual([200]);
  expect(await s.calls((r) => r.path === "/api/feedback")).toEqual([]);
  expect(s.lt).toEqual([]);   // nichts an LanguageTool
  await closePage(s);

  // Beim Laden kennt die Seite keinen KI-Dienst; „KI um ein Feedback bitten“ sieht nach (GET, hier angehalten) – währenddessen
  // öffnet die Schülerin „Abgeben“. Die Antwort (KI inzwischen eingerichtet) verwandelt den offenen Dialog nicht in „KI-Feedback
  // anfordern?“: dieselbe Frage, derselbe Text, nichts geht an die KI; die Abgabe trägt den Grund, den der Dialog genannt hat
  const code = shown.replace("-", "");
  const noAiSheet = (j) => { delete j.sheet.aiRecipients; delete j.sheet.aiReserve; j.sheet.aiProvider = null; };
  const s2 = await openPage(browser);
  const p2 = s2.page;
  let gets2 = 0, releaseGet;
  const heldGet = new Promise((r) => { releaseGet = r; });
  await p2.route("**/api/sheet/" + code, async (route) => {
    const n = ++gets2;
    if (n === 2) await heldGet;
    const res = await route.fetch();
    const j = await res.json();
    if (n === 1) noAiSheet(j);
    await route.fulfill({ response: res, json: j });
  });
  await enterCode(p2, shown);
  await fillPerson(p2, { vorname: "ria", nachname: "ra", geb: "--04-04", klasse: "7b" });
  await typeAt(p2, "#a-1", "Das Gewissen meldet sich.");
  await p2.click("#fb-btn");
  await expect(p2.locator("#fb-status")).toHaveText("Einen Moment …");
  await expect(p2.locator("#submit-btn")).toBeEnabled();   // Abgeben geht auch jetzt
  await p2.click("#submit-btn");
  await expect(p2.locator("#dlg-title")).toHaveText("Ohne KI-Feedback abgeben?");
  const asked = await p2.locator("#dlg-text").textContent();
  expect(asked).toMatch(/^Das KI-Feedback ist gerade nicht möglich \(KI nicht eingerichtet\)\./);
  releaseGet();
  await expect(p2.locator("#privacy")).toContainText("an den KI-Dienst „127.0.0.1:");   // die Antwort ist angekommen
  await p2.waitForTimeout(300);
  await expect(p2.locator("#dlg-title")).toHaveText("Ohne KI-Feedback abgeben?");
  await expect(p2.locator("#dlg-ok")).toHaveText("Ohne KI-Feedback abgeben");
  await expect(p2.locator("#dlg-text")).toHaveText(asked);
  await expect(p2.locator("#fb-status")).toHaveText("");
  expect(await confirmDialog(p2, "Ohne KI-Feedback abgeben?", true, { check: "none" })).toBe(asked);
  await expect(p2.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  expect(await s2.calls((r) => r.path === "/api/feedback")).toEqual([]);
  expect((await s2.calls((r) => r.path === "/api/submit")).map((r) => [r.status, JSON.parse(r.reqBody).stage])).toEqual([[200, "final"]]);
  await closePage(s2);

  // Erstes KI-Feedback geholt und überarbeitet; beim Weiterschreiben kennt die Seite keinen KI-Dienst mehr (z. B. inzwischen
  // entfernt): die Abgabe geht wie gewohnt – nach der Abgabe geht ohnehin nichts an die KI
  await mockMode("ok");
  await mockReset();
  const s3 = await openPage(browser);
  const p3 = s3.page;
  let strip = false;
  await p3.route("**/api/sheet/" + code, async (route) => {
    const res = await route.fetch();
    const j = await res.json();
    if (strip) noAiSheet(j);
    await route.fulfill({ response: res, json: j });
  });
  await enterCode(p3, shown);
  await fillPerson(p3, { vorname: "tom", nachname: "to", geb: "--06-06", klasse: "7b" });
  await typeAt(p3, "#a-1", "Das Gewissen ist eine innere Stimme.");
  await requestFeedback(p3, null, "KI-Feedback zu Aufgabe 1 anfordern?");
  await expect.poll(async () => (await s3.calls((r) => r.path === "/api/submit")).map((r) => JSON.parse(r.reqBody).stage), { timeout: 30_000 }).toEqual(["first"]);
  await typeAt(p3, "#a-1", " Es meldet sich nach einer Tat.");
  await p3.waitForTimeout(700);
  strip = true;
  await p3.reload();
  await p3.click("#resume-btn");
  await expect(p3.locator("#screen-editor")).toHaveClass(/active/);
  await expect(p3.locator("#t-1 .fbbox")).toBeVisible();
  await expect(p3.locator("#submit-hint")).toHaveText(SUBMIT_HINT_FB);
  await p3.click("#submit-btn");
  expect(await confirmDialog(p3, "Jetzt abgeben?", true, { check: "none" })).toBe(SUBMIT_DLG_FB);
  await expect(p3.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(p3.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  await expect(p3.locator("#done-pdf")).toBeEnabled();
  await p3.waitForTimeout(300);
  expect((await s3.calls((r) => r.path === "/api/feedback")).length).toBe(1);   // nur das erste Feedback
  expect((await s3.calls((r) => r.path === "/api/submit")).map((r) => JSON.parse(r.reqBody).stage)).toEqual(["first", "final"]);
  expect((await mockRequests()).filter((r) => r.kind !== "checklist" && r.kind !== "solution").map((r) => r.kind)).toEqual(["check"]);
  const [dl3] = await Promise.all([p3.waitForEvent("download"), p3.click("#done-pdf")]);
  const sol3 = pdfShownText(await readFile(await dl3.path()));
  for (const x of ["Finale KI-Rückmeldung", "finale KI-Rückmeldung", "KI-Feedback zur ersten Fassung"]) expect(sol3, x).not.toContain(x);
  expect(sol3).toContain(SOL_CK_HEAD);   // die bestätigte Checkliste
  await closePage(s3);

  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-subs-sum")).toHaveText("3 Abgaben");
  const mains = tp.locator("#t-subs-body tr.main");
  for (const [k, n] of ["Ra", "Se", "To"].entries()) await expect(mains.nth(k).locator("td:not(.arrowcol)").nth(0)).toHaveText(n);
  await tp.click("#t-expand-all");
  const det = (k) => tp.locator("#t-subs-body tr.details").nth(k);
  await expect(det(0).locator(".moodle-hint")).toHaveText("Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (KI nicht eingerichtet).");
  await expect(det(0).locator(".dfinal")).toHaveCount(0);   // nicht angeboten
  await expect(det(1).locator(".moodle-hint:not(.dfinal)")).toHaveText("Ohne KI-Feedback zum Überarbeiten abgegeben.");
  await expect(det(1).locator(".dfinal")).toHaveCount(0);
  await expect(det(2).locator(".moodle-hint")).toHaveCount(0);
  await expect(det(2).locator(".dtask").nth(0).locator("table.cmp tbody td")).toHaveText(["Das Gewissen ist eine innere Stimme.", "Das Gewissen ist eine innere Stimme. Es meldet sich nach einer Tat."]);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

/* ---------- Analoges Arbeitsblatt (PDF zum Ausdrucken) und Checkliste hinter dem QR-Code ---------- */
// Stream-Objekte einer im Browser erzeugten PDF-Datei in Reihenfolge: {num, dict, data (entpackt, falls FlateDecode)}
function pdfStreams(buf) {
  const s = buf.toString("latin1"), out = [];
  for (const m of s.matchAll(/(\d+) 0 obj\n(<<(?:(?!endobj)[\s\S])*?>>)\nstream\n/g)) {
    const len = Number(/\/Length (\d+)/.exec(m[2])[1]), start = m.index + m[0].length;
    const raw = buf.subarray(start, start + len);
    out.push({ num: Number(m[1]), dict: m[2], data: /\/FlateDecode/.test(m[2]) ? inflateSync(raw) : raw });
  }
  return out;
}
// Textstücke einer Seite {x, y, font, size, t} und die Zeilen (Stücke gleicher Höhe von links nach rechts verbunden, von oben nach unten)
function pdfPieces(content) {
  return [...content.matchAll(/BT [\d. ]+ rg \/(F\d) ([\d.]+) Tf ([\d.]+) ([\d.]+) Td \(((?:\\[\s\S]|[^\\)])*)\) Tj ET/g)]
    .map((m) => ({ font: m[1], size: Number(m[2]), x: Number(m[3]), y: Number(m[4]), t: pdfDecode(m[5]) }));
}
function pdfLinesOf(content) {
  const rows = new Map();
  for (const p of pdfPieces(content)) { if (!rows.has(p.y)) rows.set(p.y, []); rows.get(p.y).push(p); }
  return [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, ps]) => ps.sort((a, b) => a.x - b.x).map((p) => p.t).join(""));
}
// QR-Code aus dem Inhalt lesen: Module als Rechtecke in Modul-Einheiten (mit Ruhezone) → Bild → jsQR
function pdfQr(content) {
  const m = /q 0 g ([\d.]+) 0 0 -([\d.]+) ([\d.]+) ([\d.]+) cm\n((?:\d+ \d+ \d+ 1 re\n)+)f\nQ/.exec(content);
  if (!m) return null;
  const rects = m[5].trim().split("\n").map((l) => l.split(" ").map(Number));
  const n = Math.max(...rects.map(([c, , len]) => c + len), ...rects.map(([, r]) => r + 1)) + 4, sc = 4, w = n * sc;
  expect(Math.min(...rects.map(([c]) => c)), "Ruhezone links").toBe(4);
  expect(Math.min(...rects.map(([, r]) => r)), "Ruhezone oben").toBe(4);
  const img = new Uint8ClampedArray(w * w * 4).fill(255);
  for (const [c, r, len] of rects) for (let x = c * sc; x < (c + len) * sc; x++) for (let y = r * sc; y < (r + 1) * sc; y++) { const o = (y * w + x) * 4; img[o] = img[o + 1] = img[o + 2] = 0; }
  const res = jsQR(img, w, w, { inversionAttempts: "dontInvert" });
  return { text: res && res.data, module: Number(m[1]), side: n * Number(m[1]) };
}
// alle QR-Codes eines Seiteninhalts in Reihenfolge (pdfQr liest nur den ersten): {text, module, side, x, top (PDF-Koordinate der Oberkante)}
function pdfQrs(content) {
  return [...content.matchAll(/q 0 g ([\d.]+) 0 0 -([\d.]+) ([\d.]+) ([\d.]+) cm\n((?:\d+ \d+ \d+ 1 re\n)+)f\nQ/g)]
    .map((m) => ({ ...pdfQr(m[0]), x: Number(m[3]), top: Number(m[4]) }));
}
function analogPdfOf(buf) {
  const streams = pdfStreams(buf), contents = streams.filter((x) => !/\/Subtype/.test(x.dict)).map((x) => x.data.toString("latin1"));
  return { streams, contents, lines: contents.map(pdfLinesOf), pieces: contents.map(pdfPieces), all: contents.join("\n"),
    form: streams.find((x) => /\/Subtype \/Form/.test(x.dict)), images: streams.filter((x) => /\/Subtype \/Image/.test(x.dict)) };
}

test("7k Analoges Arbeitsblatt: KI schlägt die Checkliste beim Anlegen einmal vor → Lehrkraft ändert und ergänzt (noch nicht bestätigt: beim analogen Arbeitsblatt) → PDF mit Schreiblinien, Tabelle, Umrisskarte, Links als Adresse und QR-Code; danach lädt „Analoges Arbeitsblatt“ das PDF direkt, „Checkliste bearbeiten“ öffnet den Editor; die Checklisten-Seite zeigt nur Gespeichertes, Häkchen bleiben auf dem Gerät", async ({ browser, request }) => {
  const TITLE_A = "Wasser und Welt – analog";
  const SOL1 = "- Verdunstung über dem Meer\n- Kondensation zu Wolken\n- Niederschlag als Regen", SOL2 = "Weizen. Reis.";
  const QUELLE = "https://example.org/quelle";
  // Wikipedia-Adresse mit Umlaut: gedruckt lesbar, die Annotation kodiert; zwei Links direkt hintereinander: getrennt gedruckt
  const WIKI = "https://de.wikipedia.org/wiki/Gewässer", WIKI_ENC = "https://de.wikipedia.org/wiki/Gew%C3%A4sser", ZWEI = "https://example.org/zwei";
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", TITLE_A);
  await tp.click("#b-add");
  const rows = tp.locator("#b-rows > tr");
  const paste = (loc, html, text) => loc.evaluate((el, [html, text]) => {
    const dt = new DataTransfer();
    dt.setData("text/html", html); dt.setData("text/plain", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [html, text]);
  // Aufgabe 1: Textfeld – ein Wort fett, Vorschläge für die Checkliste mehrzeilig, Material mit dem Link „hier klicken“
  await tp.locator("#bq-1").click();
  await paste(tp.locator("#bq-1"), "<p>Erkläre den <b>Wasserkreislauf</b> mit eigenen Worten.</p>", "Erkläre den Wasserkreislauf mit eigenen Worten.");
  await expect(tp.locator("#bq-1 b")).toHaveText("Wasserkreislauf");
  await tp.fill("#bs-1", SOL1);
  const mat1 = rows.nth(0).locator(".bmat-edit");
  await bEdit(tp, 1, "mat");
  await paste(mat1, `<p>Lies den Text <a href="${QUELLE}">hier klicken</a> und notiere Stichworte.</p><p>Mehr: <a href="${WIKI}">Gewässer</a><a href="${ZWEI}">Teil zwei</a>.</p>` +
    `<p>Den <a href="${QUELLE}">Quellen</a>-Text kennst du schon.</p>`,
    "Lies den Text hier klicken und notiere Stichworte.\nMehr: GewässerTeil zwei.\nDen Quellen-Text kennst du schon.");
  await expect(mat1.locator("a")).toHaveCount(4);
  await expect(mat1.locator("a").nth(0)).toHaveAttribute("href", QUELLE);
  // Aufgabe 2: Tabelle mit 3 Spalten und 4 Zeilen
  await tp.fill("#bq-2", "Trage Lebensmittel, ihr Herkunftsland und die Menge ein.");
  await tp.fill("#bs-2", SOL2);
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "table");
  await tp.fill("#bc-2", "Produkt; Land; Menge");
  await tp.fill("#br-2", "4");
  // Aufgabe 3: Weltkarte mit zwei Karten (eine mit Hinweis und Bild)
  await tp.fill("#bq-3", "Ordne die Produkte ihren Herkunftsländern zu.");
  await bEdit(tp, 3, "ans"); await tp.selectOption("#bt-3", "map");
  const r3 = rows.nth(2);
  await r3.locator(".bitem").nth(0).locator(".bitem-label").fill("Kaffee");
  await r3.locator(".bitem").nth(0).locator(".bitem-hint").fill("Bohnen aus dem Hochland");
  await r3.locator(".bitem").nth(0).locator(".bitem-country").fill("Brasilien");
  await r3.locator(".bitem").nth(0).locator(".bitem-country").press("Enter");
  await r3.locator(".bitem").nth(0).locator(".bitem-file").setInputFiles({ name: "kaffee.png", mimeType: "image/png", buffer: makePng(60, 40, [120, 70, 20]) });
  await expect(r3.locator(".bitem").nth(0).locator(".bitem-pic img")).toHaveCount(1);
  await r3.locator(".bitem-add").click();
  await r3.locator(".bitem").nth(1).locator(".bitem-label").fill("Tee");
  await r3.locator(".bitem").nth(1).locator(".bitem-country").fill("Indien");
  await r3.locator(".bitem").nth(1).locator(".bitem-country").press("Enter");
  // Aufgabe 4: Textfeld ohne Vorschläge für die Checkliste
  await tp.fill("#bq-4", "Was hat dir heute gefallen?");
  // Beim Anlegen fragt das Feibeitsblatt keine KI (Claude schreibt über Unterricks): der Editor steht mit den Vorschlägen vorausgefüllt da;
  // die Notlösung (KI des Feibeitsblatts, nur auf Klick) schlägt dann vor (ohne Antworten, Länder oder Personendaten) – als Entwurf
  await mockReset();
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-img")).toHaveText("Das Bild ist gespeichert.", { timeout: 30_000 });
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const CHECK_URL = "https://feibeitsblatt.janrickmer.de/#checkliste=" + code;
  await expect(tp.locator("#b-ck")).toBeVisible();
  await expect(tp.locator("#b-ck > h2")).toHaveText("Checkliste und Lösungsteil");
  await expect(tp.locator("#b-ck-slot #ck-box")).toHaveCount(1);   // derselbe Editor, hier im Ergebnis des Blatt-Editors
  await expect(tp.locator("#ck-save")).toHaveText("Checkliste bestätigen");
  await expect(tp.locator("#ck-sheet")).toBeHidden();   // die Kopfzeile der Ansicht „Analoges Arbeitsblatt“ steht hier nicht
  await expect(tp.locator("#ck-save")).toBeEnabled();
  await expect(tp.locator("#ck-1")).toHaveValue("Verdunstung über dem Meer\nKondensation zu Wolken\nNiederschlag als Regen");   // vorausgefüllt (ohne „- “)
  await expect(tp.locator("#ck-2")).toHaveValue("Weizen. Reis.");
  await expect(tp.locator("#ck-4")).toHaveValue("");
  expect((await mockState()).requests).toHaveLength(0);
  await expect(tp.locator("#ck-regen")).toHaveText("Notlösung: KI des Feibeitsblatts vorschlagen lassen");
  await expect(tp.locator("#ck-regen")).toHaveAccessibleDescription("Die Notlösung fragt die KI, die in den KI-Einstellungen des Feibeitsblatts eingerichtet ist – nicht Claude. Ihr Vorschlag ist als solcher gekennzeichnet; nutzen Sie sie nur, wenn Claude gerade nicht geht.");
  await ckFallback(tp);   // unverändert vorausgefüllt: ohne Rückfrage
  const draft1 = expectedChecklist(SOL1), draft2 = expectedChecklist(SOL2), draft4 = expectedChecklist("Was hat dir heute gefallen?");
  expect(draft1).toEqual(["Du beachtest: Verdunstung über dem Meer", "Du beachtest: Kondensation zu Wolken", "Du beachtest: Niederschlag als Regen"]);
  await expect(tp.locator("#ck-1")).toHaveValue(draft1.join("\n"));
  await expect(tp.locator("#ck-2")).toHaveValue(draft2.join("\n"));
  await expect(tp.locator("#ck-3")).toHaveCount(0);   // Weltkarte: keine Checkliste
  await expect(tp.locator("#ck-list .cktask").nth(2).locator(".fhint")).toHaveText("Weltkarten-Zuordnung: Die Schüler:innen prüfen ihre Zuordnungen direkt auf der Karte – eine Checkliste gibt es hier nicht.");
  await expect(tp.locator("#ck-4")).toHaveValue(draft4.join("\n"));   // ohne Vorschläge: aus der Aufgabenstellung
  await expect(tp.locator("#ck-state")).toHaveText("Vorschlag der KI des Feibeitsblatts (Notlösung, nicht von Claude) – noch nicht gespeichert. Bitte prüfen und ändern Sie die Punkte; erst mit „Checkliste bestätigen“ gilt die Checkliste (KI-Feedback, Lösungs-PDF der Schüler:innen, QR-Code).");
  await expect(tp.locator("#ck-status")).toHaveText(CK_FALLBACK_OK);
  await expect(tp.locator("#ck-hint-1")).toHaveText("Höchstens 8 Punkte, je höchstens 160 Zeichen.");
  await expect(tp.locator("#ck-hint-4")).toHaveText("Höchstens 8 Punkte, je höchstens 160 Zeichen.");
  await expect(tp.locator("#ck-1")).toHaveAccessibleName("Punkte der Checkliste zu Aufgabe 1 – eine Zeile je Punkt");
  await expect(tp.locator("#ck-4")).toHaveAccessibleName("Punkte der Checkliste zu Aufgabe 4 – eine Zeile je Punkt");
  await expect(tp.locator("#ck-open")).toBeHidden();   // noch nichts gespeichert
  await expect(tp.locator("#ck-aiwarn")).toBeHidden();
  let mock = await mockState();
  expect(mock.requests.map((r) => r.kind)).toEqual(["checklist"]);
  const sys = mock.requests[0].messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const user = mock.requests[0].messages.filter((m) => m.role === "user").map((m) => m.content).join("\n");
  expect(sys).toContain("Checkliste");
  expect(user).toContain("Vorschläge der Lehrkraft für die Checkliste (mach sie konkret und ergänze, was fehlt):\n<<<\n" + SOL1 + "\n>>>");
  expect(user).toContain("Produkt | Land | Menge");
  expect(user).toContain("(Nummern: 1, 2, 4):");   // Text- und Tabellenaufgaben (auch ohne Vorschläge), nie die Weltkarte
  expect(user).not.toMatch(/### Aufgabe 3|### Antwort|Brasilien|Indien|Kaffee/);
  const posts = () => t.calls((r) => r.method === "POST" && r.path === `/api/teacher/sheets/${code}/checklist`);
  expect(await posts()).toHaveLength(1);
  // nicht bestätigt (unverändert: ohne Rückfrage) zur Übersicht; „Analoges Arbeitsblatt“ öffnet dann den Editor mit dem Entwurf – ohne
  // die KI noch einmal zu fragen
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-sel-tasks .si")).toHaveCount(4);
  await expect(tp.locator("#t-analog")).toHaveText("Notfall-Feibeitsblatt (analog) als PDF herunterladen");
  await expect(tp.locator("#t-ck-edit")).toHaveText("Checkliste und Lösungsteil bearbeiten");
  // „Mit Claude überarbeiten“: Unterricks mit diesem Blatt in einem neuen Tab (Wunsch der Lehrkraft vom 03.12.2026)
  await expect(tp.locator("#t-ck-claude")).toHaveAttribute("href", "https://unterricks.de/#/lk/feibeitsblatt/" + code);
  await expect(tp.locator("#t-ck-claude")).toHaveAttribute("target", "_blank");
  await expect(tp.locator("#t-ck-claude")).toHaveAccessibleName("Mit Claude überarbeiten (öffnet Unterricks in neuem Tab)");
  await tp.click("#t-analog");
  await expect(tp.locator("#tv-analog")).toBeVisible();
  await expect(tp.locator("#ck-home #ck-box")).toHaveCount(1);
  await expect(tp.locator("#ck-h1")).toHaveText("Analoges Arbeitsblatt");
  await expect(tp.locator("#ck-intro1")).toBeVisible();
  await expect(tp.locator("#ck-save")).toHaveText("Speichern und PDF herunterladen");
  await expect(tp.locator("#ck-sheet")).toHaveText(`${TITLE_A} · Code ${shown}`);
  await expect(tp.locator("#ck-1")).toHaveValue(draft1.join("\n"));
  await expect(tp.locator("#ck-state")).toHaveText("Vorschlag der KI des Feibeitsblatts (Notlösung, nicht von Claude) – noch nicht gespeichert. Bitte prüfen und ändern Sie die Punkte; erst mit „Speichern und PDF herunterladen“ gilt die Checkliste (KI-Feedback, Lösungs-PDF der Schüler:innen, QR-Code).");
  await expect(tp.locator("#ck-status")).toHaveText("");
  expect(await posts()).toHaveLength(1);
  expect((await mockState()).requests).toHaveLength(1);

  // Schüler:in: vor dem Speichern gibt es keine Checkliste (der Entwurf ist nicht öffentlich) – auch beim Wechsel des Hashes
  const s = await openPage(browser);
  const { page } = s;
  await page.goto("/#checkliste=" + shown.toLowerCase());   // nur der Hash ändert sich: hashchange; der Code wird normalisiert
  await expect(page.locator("#screen-check")).toHaveClass(/active/);
  await expect(page.locator("#chk-err")).toHaveText("Zu diesem Feibeitsblatt gibt es noch keine Checkliste.");
  await expect(page.locator("#chk-sheet")).toHaveText("Code " + shown);
  await expect(page.locator("#chk-open")).toBeVisible();
  await expect(page.locator("#chk-body")).toBeHidden();
  await expect(page.locator("#chk-privacy")).toHaveText("Datenschutz: Deine Häkchen bleiben auf diesem Gerät und werden nicht gesendet. Beim Laden dieser Seite und der Checkliste verarbeitet Cloudflare, Inc. (USA; betreibt den Server dieser Seite) technisch die Internetadresse (IP-Adresse) deines Geräts. Alle Informationen zum Datenschutz – auch, wer verantwortlich ist, und was mit den Häkchen geschieht – findest du unter „Impressum & Datenschutz“ ganz unten auf der Seite; " +
    "passend zu deinem Feibeitsblatt auch, wenn du es mit seinem Code digital öffnest (auf der Startseite „Weiter“).");
  await expect(page.locator("#foot-legal")).toBeVisible();   // der Link dorthin steht auch unter der Checkliste

  // Lehrkraft: Grenzen wie der Server; dann einen Punkt ändern, einen ergänzen (Doppeltes und Leerzeilen entfallen) → speichern
  await tp.fill("#ck-2", Array.from({ length: 9 }, (_, k) => "Punkt " + (k + 1)).join("\n"));
  await tp.click("#ck-save");
  await expect(tp.locator("#ck-status")).toHaveText("Aufgabe 2: höchstens 8 Punkte.");
  await expect(tp.locator("#ck-2")).toHaveAttribute("aria-invalid", "true");
  await expect(tp.locator("#ck-2")).toBeFocused();
  await tp.fill("#ck-2", "x".repeat(161));
  await tp.click("#ck-save");
  await expect(tp.locator("#ck-status")).toHaveText("Aufgabe 2: Ein Punkt ist zu lang (höchstens 160 Zeichen).");
  await tp.fill("#ck-2", draft2.join("\n") + "\n\n  du beachtest:   weizen ");
  await expect(tp.locator("#ck-2")).not.toHaveAttribute("aria-invalid", "true");
  const final1 = ["Du nennst die Verdunstung über dem Meer.", draft1[1], draft1[2]], final4 = ["Du nennst etwas, das dir gefallen hat."];
  await tp.fill("#ck-1", final1.join("\n"));
  await tp.fill("#ck-4", final4[0]);
  const [dl] = await Promise.all([tp.waitForEvent("download"), tp.click("#ck-save")]);
  await expect(tp.locator("#ck-status")).toHaveText(/^Gespeichert\. Das PDF \(\d+ KB\) wird heruntergeladen\.$/, { timeout: 30_000 });
  expect(dl.suggestedFilename()).toBe(`Notfall-Feibeitsblatt-Wasser und Welt - analog-${shown}.pdf`);
  const put = (await t.calls((r) => r.method === "PUT" && r.path === `/api/teacher/sheets/${code}/checklist`))[0];
  expect(JSON.parse(put.reqBody)).toEqual({ ai: true, tasks: [{ n: 1, points: final1 }, { n: 2, points: draft2 }, { n: 3, points: [] }, { n: 4, points: final4 }], grade: 8, sheetVersion: 1 });
  const [ckRow] = await d1Query(`SELECT draft, final FROM sheet_checklists WHERE sheet_code='${code}'`);
  expect(ckRow.draft).toBeNull();
  expect(JSON.parse(ckRow.final).tasks.map((x) => x.points)).toEqual([final1, draft2, [], final4]);
  await expect(tp.locator("#ck-2")).toHaveValue(draft2.join("\n"));   // so, wie gespeichert (ohne Doppeltes)
  await expect(tp.locator("#ck-state")).toHaveText(/^Gespeicherte Checkliste vom \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr – sie ist die Grundlage des KI-Feedbacks und steht in der Lösungs-PDF der Schüler:innen; über den QR-Code ist sie sichtbar\.$/);
  await expect(tp.locator("#ck-open")).toBeVisible();
  await expect(tp.locator("#ck-open")).toHaveAttribute("href", CHECK_URL);   // genau das Ziel des QR-Codes
  await expect(tp.locator("#ck-open")).toHaveAttribute("rel", "noopener noreferrer");

  // Das PDF
  const buf = await readFile(await dl.path());
  if (process.env.ANALOG_PDF_OUT) { await mkdir(process.env.ANALOG_PDF_OUT, { recursive: true }); await writeFile(join(process.env.ANALOG_PDF_OUT, "7k-analog.pdf"), buf); }
  const st = pdfStructure(buf, 7);
  expect(st.s).toMatch(/\/Type \/Font \/Subtype \/Type1 \/BaseFont \/Helvetica-BoldOblique \/Encoding \/WinAnsiEncoding/);
  const A = analogPdfOf(buf), text = A.lines.map((ls) => ls.join("\n")).join("\n"), flat = A.lines.flat().join(" ");
  expect(A.contents.length).toBeGreaterThanOrEqual(2);
  expect(A.lines[0][0]).toBe(TITLE_A);
  expect(flat).toContain(`Du kannst dieses Arbeitsblatt mit dem Code ${shown} auch digital auf https://feibeitsblatt.janrickmer.de/ aufrufen. Dort steht dir eine KI-Rückmeldung zu deinen Antworten zur Verfügung, die es auf dem Papier nicht gibt.`);
  expect(A.pieces[0].find((p) => p.t === shown).font).toBe("F2");   // der Code fett
  expect(A.pieces[0].filter((p) => /^(Name|Klasse|Datum):$/.test(p.t)).map((p) => p.t)).toEqual(["Name:", "Klasse:", "Datum:"]);
  expect(text).toContain("Erkläre den Wasserkreislauf mit eigenen Worten.");
  expect(A.pieces.flat().find((p) => p.t === "Wasserkreislauf").font).toBe("F2");
  // Link im Material: nur die Adresse (nie der Linktext), anklickbar
  expect(text).toContain("Lies den Text " + QUELLE + " und notiere Stichworte.");
  expect(text).not.toContain("hier klicken");
  expect(st.s).toContain(`/A << /S /URI /URI (${QUELLE}) >>`);
  expect(text).toContain(`Mehr: ${WIKI} ${ZWEI}.`);   // Umlaut lesbar, die beiden Adressen getrennt; der Punkt danach bleibt dran
  expect(text).toContain(`Den ${QUELLE} -Text kennst du schon.`);   // „[Quellen]-Text“: sonst sähe „…/quelle-Text“ wie eine Adresse aus
  expect(text).not.toContain("Quellen-Text");
  expect(text).not.toMatch(/Teil zwei|%C3%A4/);
  expect(st.s).toContain(`/A << /S /URI /URI (${WIKI_ENC}) >>`);
  expect(st.s).toContain(`/A << /S /URI /URI (${ZWEI}) >>`);
  expect(st.s).toContain("/A << /S /URI /URI (https://feibeitsblatt.janrickmer.de/) >>");
  // Schreiblinien: 8 je Textaufgabe (Aufgaben 1 und 4), Abstand 24 pt, über die volle Breite
  const lineYs = A.contents.map((c) => [...c.matchAll(/q 0\.6 G 0\.5 w 50\.00 ([\d.]+) m 545\.28 \1 l S Q/g)].map((m) => Number(m[1])));
  expect(lineYs.flat()).toHaveLength(16);
  for (const ys of lineYs) for (let k = 1; k < ys.length; k++) if (ys[k - 1] - ys[k] < 30) expect(ys[k - 1] - ys[k]).toBeCloseTo(24, 2);
  // Tabelle: Kopf mit den Spalten, 4 Zeilen zu je zwei Schreibzeilen (helle Hilfslinie in der Mitte)
  expect(A.all.match(/q 0\.8 G 0\.4 w 50\.00 [\d.]+ m 545\.28 [\d.]+ l S Q/g)).toHaveLength(4);
  for (const c of ["Produkt", "Land", "Menge"]) expect(A.pieces.flat().some((p) => p.t === c && p.font === "F2")).toBe(true);
  // Weltkarte: alle Umrisse einmal als Form-XObject (y gespiegelt), darunter die Karten mit Hinweis, Bild und Linie für das Land
  const html = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  const mapSrc = html.slice(html.indexOf("const WORLD_MAP"), html.indexOf("/* WORLDMAP:END */"));
  const form = A.form.data.toString("latin1");
  expect(form.startsWith("1 0 0 -1 0 520 cm 1 g 0.5 G ")).toBe(true);
  expect(form.match(/ m\n/g)).toHaveLength(mapSrc.match(/[Z"]M-?\d/g).length);
  expect(form.match(/ l\n/g).length).toBeGreaterThan(5000);
  expect(A.all).toMatch(/q [\d.]+ 0 0 [\d.]+ 50\.00 [\d.]+ cm \/Wm Do Q/);
  expect(text).toContain("Schreibe zu jeder Karte das passende Land.");
  expect(A.pieces.flat().filter((p) => /^\d\.$|^Kaffee$|^Tee$|^Bohnen aus dem Hochland$|^Land:$/.test(p.t)).map((p) => p.t)).toEqual(["1.", "Kaffee", "Bohnen aus dem Hochland", "Land:", "2.", "Tee", "Land:"]);
  expect(A.images).toHaveLength(1);   // das Kartenbild (als JPEG)
  expect(A.images[0].dict).toContain("/Filter /DCTDecode");
  // Keine Vorschläge für die Checkliste, keine Länder, keine Checklistenpunkte im PDF – nur der QR-Code mit der Adresse
  expect(text).not.toMatch(/Verdunstung|Kondensation|Niederschlag|Weizen|Reis|Brasilien|Indien|Du beachtest|Du nennst/);
  const qr = pdfQr(A.contents[A.contents.length - 1]);
  expect(qr.text).toBe(CHECK_URL);
  expect(qr.side).toBeCloseTo(90, 1);
  const last = A.lines[A.lines.length - 1];
  expect(last).toContain("Checkliste");
  expect(last.join(" ")).toContain("Scanne den QR-Code. Dort kannst du für jede Aufgabe abhaken, ob deine Antwort die Erwartungen erfüllt.");
  expect(last).toContain(CHECK_URL);
  expect(st.s).toContain(`/A << /S /URI /URI (${CHECK_URL}) >>`);
  // Fußzeile jeder Seite
  A.pieces.forEach((ps, k) => {
    expect(ps.map((p) => p.t)).toContain(`Feibeitsblatt ${shown} · ${TITLE_A}`);
    expect(ps.map((p) => p.t)).toContain(`Seite ${k + 1} von ${A.pieces.length}`);
  });

  // Schüler:in: die Seite zeigt jetzt die gespeicherten Punkte (Aufgaben ohne Punkte entfallen)
  await page.reload();
  await expect(page.locator("#screen-check")).toHaveClass(/active/);
  await expect(page.locator("#chk-sheet")).toHaveText(TITLE_A + "Code " + shown);
  await expect(page.locator("#chk-err")).toHaveText("");
  await expect(page.locator("#chk-ai")).toHaveText("Die Punkte hat eine KI aus den Vorgaben deiner Lehrkraft vorgeschlagen; deine Lehrkraft hat sie geprüft.");
  // maschinenlesbar gekennzeichnet wie das KI-Feedback (KI-Vorschlag, von der Lehrkraft geprüft und ggf. geändert)
  await expect(page.locator("#chk-tasks")).toHaveAttribute("data-ai-generated", "true");
  await expect(page.locator("#chk-tasks")).toHaveAttribute("data-ai-content", "checklist");
  await expect(page.locator("#chk-tasks")).toHaveAttribute("data-digital-source-type", "http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia");
  await expect(page.locator("#chk-lead")).toHaveText("Hake ab, was deine Antwort schon erfüllt. Was noch fehlt, kannst du ergänzen.");
  await expect(page.locator("#chk-tasks legend")).toHaveText(["Aufgabe 1", "Aufgabe 2", "Aufgabe 4"]);
  await expect(page.locator("#chk-t-1 .chk-text")).toHaveText("Erkläre den Wasserkreislauf mit eigenen Worten.");
  await expect(page.locator("#chk-t-1 .chk-item")).toHaveText(final1);
  await expect(page.locator("#chk-t-2 .chk-item")).toHaveText(draft2);
  await expect(page.locator("#chk-t-4 .chk-item")).toHaveText(final4);
  await expect(page.locator("#chk-c-1")).toHaveText("0 von 3 abgehakt");
  expect(await page.locator("#chk-1-1").evaluate((e) => e.closest("label").getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await page.locator("label[for=chk-1-1]").click();
  await page.locator("#chk-1-3").check();
  await page.locator("#chk-4-1").check();
  await expect(page.locator("#chk-c-1")).toHaveText("2 von 3 abgehakt");
  await expect(page.locator("#chk-c-4")).toHaveText("1 von 1 abgehakt");
  await expect(page.locator("#chk-c-4")).toHaveClass(/full/);
  await expect(page.locator("#ck-live")).toHaveText("Aufgabe 4: 1 von 1 abgehakt.");
  const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), "feibeitsblatt:check:" + code);
  expect(stored.ticks).toEqual({ 1: [0, 2], 4: [0] });
  expect(stored.sig).toMatch(/^[0-9a-f]{8}$/);
  // eine ungespeicherte Änderung der Lehrkraft erscheint nicht; die Häkchen bleiben nach dem Neuladen
  await tp.fill("#ck-1", "Ungespeicherter Punkt");
  await page.reload();
  await expect(page.locator("#chk-t-1 .chk-item")).toHaveText(final1);
  await expect(page.locator("#chk-1-1")).toBeChecked();
  await expect(page.locator("#chk-1-2")).not.toBeChecked();
  await expect(page.locator("#chk-1-3")).toBeChecked();
  await expect(page.locator("#chk-c-1")).toHaveText("2 von 3 abgehakt");
  // „Alle Häkchen entfernen“ fragt nach
  await page.click("#chk-clear");
  await confirmDialog(page, "Alle Häkchen entfernen?");
  await expect(page.locator("#chk-tasks input:checked")).toHaveCount(0);
  await expect(page.locator("#chk-c-1")).toHaveText("0 von 3 abgehakt");
  expect(await page.evaluate((k) => localStorage.getItem(k), "feibeitsblatt:check:" + code)).toBeNull();
  // „Feibeitsblatt digital öffnen“: Startseite mit eingetragenem Code, ohne Hash, Fokus auf „Weiter“
  await page.click("#chk-open");
  await expect(page.locator("#screen-start")).toHaveClass(/active/);
  await expect(page.locator("#code-input")).toHaveValue(shown);
  await expect(page.locator("#start-btn")).toBeFocused();
  expect(new URL(page.url()).hash).toBe("");
  // unbekannter Code → die bekannte Meldung; zurück zur Startseite über den Hash
  await page.goto("/#checkliste=ZZZ999");
  await expect(page.locator("#screen-check")).toHaveClass(/active/);
  await expect(page.locator("#chk-err")).toHaveText(UNKNOWN_CODE_MSG);
  await expect(page.locator("#chk-open")).toBeHidden();
  await page.evaluate(() => { location.hash = ""; });
  await expect(page.locator("#screen-start")).toHaveClass(/active/);

  // Lehrkraft: ungespeicherte Änderung → „Ohne Speichern zurück?“; mit bestätigter Checkliste lädt „Analoges Arbeitsblatt“ das PDF
  // direkt (ohne Editor, ohne Frage); „Checkliste bearbeiten“ öffnet den Editor – die KI wird nicht noch einmal gefragt
  await tp.click("#ck-back");
  await confirmDialog(tp, "Ohne Speichern zurück?");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  const [dlDirect] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);
  await expect(tp.locator("#t-export-status")).toHaveText(/^Das analoge Arbeitsblatt \(\d+ KB\) wird heruntergeladen – mit der Checkliste, die Sie bestätigt haben\.$/, { timeout: 30_000 });
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await expect(tp.locator("#tv-analog")).toBeHidden();
  expect(dlDirect.suggestedFilename()).toBe(`Notfall-Feibeitsblatt-Wasser und Welt - analog-${shown}.pdf`);
  const D = analogPdfOf(await readFile(await dlDirect.path()));
  expect(pdfQr(D.contents[D.contents.length - 1]).text).toBe(CHECK_URL);
  expect(D.lines.flat().join("\n")).toBe(A.lines.flat().join("\n"));   // dasselbe Arbeitsblatt wie eben
  await tp.click("#t-ck-edit");
  await expect(tp.locator("#tv-analog")).toBeVisible();
  await expect(tp.locator("#ck-h1")).toHaveText("Checkliste");
  await expect(tp.locator("#ck-intro1")).toBeHidden();
  await expect(tp.locator("#ck-save")).toHaveText("Checkliste speichern");
  await expect(tp.locator("#ck-state")).toContainText("Gespeicherte Checkliste vom");
  await expect(tp.locator("#ck-1")).toHaveValue(final1.join("\n"));
  await expect(tp.locator("#ck-sugg-1")).toHaveText("Ihre Vorschläge: Verdunstung über dem Meer · Kondensation zu Wolken · Niederschlag als Regen");
  await expect(tp.locator("#ck-status")).toHaveText("");
  expect(await posts()).toHaveLength(1);   // die Checkliste fragt die KI nicht noch einmal – den Lösungsteil (bisher keiner) auch nicht von selbst
  await expect(tp.locator("#so-save")).toBeEnabled();
  await expect(tp.locator("#so-state")).toHaveText("Noch kein Lösungsteil. Lassen Sie Claude die Musterlösungen, Informationen zur Sachlage und Fachbegriffe schreiben („Mit Claude schreiben“ oben – Claude schreibt sie zusammen mit der Checkliste), oder tragen Sie ihn selbst ein.");
  expect((await mockState()).requests.map((r) => r.kind)).toEqual(["checklist"]);
  await soFallback(tp);   // Notlösung auf Klick (noch kein Lösungsteil: ohne Rückfrage)
  mock = await mockState();
  expect(mock.requests.map((r) => r.kind)).toEqual(["checklist", "solution"]);
  // Tageskontingent aufgebraucht (Antwort vom Server vorgegeben): der Grund steht nur einmal da, der Editor bleibt stehen
  const QUOTA = "Das kostenlose Tageskontingent von Cloudflare Workers AI ist aufgebraucht (es gilt für das ganze Cloudflare-Konto). Ab 0:00 Uhr UTC (1:00 Uhr MEZ bzw. 2:00 Uhr MESZ) geht es wieder.";
  const ckRoute = `**/api/teacher/sheets/${code}/checklist`;
  await tp.route(ckRoute, (route) => (route.request().method() === "POST"
    ? route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, code: "ai_quota", error: QUOTA, aiCode: "DAILY_LIMIT" }) })
    : route.continue()));
  await tp.click("#ck-regen");
  await confirmDialog(tp, "Notlösung: ohne Claude vorschlagen lassen?");
  await expect(tp.locator("#ck-status")).toHaveText("Die KI des Feibeitsblatts konnte gerade keine Checkliste vorschlagen. " + QUOTA + " Sie können die Punkte selbst eintragen.");
  await expect(tp.locator("#ck-1")).toHaveValue(final1.join("\n"));
  await expect(tp.locator("#ck-regen")).toBeEnabled();
  await expect(tp.locator("#ck-regen")).toBeFocused();   // der Fokus geht nach dem Sperren nicht verloren
  await tp.unroute(ckRoute);
  // die Notlösung fragt erst (eine Checkliste ist gespeichert), ersetzt den Editorinhalt; die gespeicherte Checkliste bleibt öffentlich
  await tp.click("#ck-regen");
  await confirmDialog(tp, "Notlösung: ohne Claude vorschlagen lassen?");
  await expect(tp.locator("#ck-1")).toHaveValue(draft1.join("\n"));
  await expect(tp.locator("#ck-state")).toContainText("Vorschlag der KI des Feibeitsblatts (Notlösung, nicht von Claude) – noch nicht gespeichert");
  await expect(tp.locator("#ck-regen")).toBeFocused();
  expect((await mockState()).requests.map((r) => r.kind)).toEqual(["checklist", "solution", "checklist"]);
  const pubCk = await (await request.get(`/api/sheet/${code}/checklist`)).json();
  expect(pubCk.tasks.map((x) => x.points)).toEqual([final1, draft2, [], final4]);
  // Ohne Punkte: „Checkliste bearbeiten“ speichert ohne Rückfrage (kein PDF) eine leere Checkliste; das PDF hat dann keinen QR-Code
  for (const n of [1, 2, 4]) await tp.fill("#ck-" + n, "");   // Aufgabe 3 (Weltkarte) hat keine Punkte
  const noPdf = [], onNoPdf = (d) => noPdf.push(d);
  tp.on("download", onNoPdf);
  await tp.click("#ck-save");
  await expect(tp.locator("#ck-status")).toHaveText("Die Checkliste ist gespeichert.");
  await expect(tp.locator("#dlg.open")).toHaveCount(0);
  tp.off("download", onNoPdf);
  expect(noPdf).toEqual([]);
  await tp.click("#ck-back");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  const [dl2] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);
  await expect(tp.locator("#t-export-status")).toHaveText(/^Das analoge Arbeitsblatt \(\d+ KB\) wird heruntergeladen – mit der Checkliste, die Sie bestätigt haben\. Ohne Checklistenpunkte enthält es keinen QR-Code zur Checkliste\.$/, { timeout: 30_000 });
  const B = analogPdfOf(await readFile(await dl2.path()));
  expect(pdfQr(B.all)).toBeNull();
  expect(B.lines.flat()).not.toContain("Checkliste");
  await page.goto("/#checkliste=" + code);
  await expect(page.locator("#chk-tasks")).toHaveText("Deine Lehrkraft hat zu diesem Feibeitsblatt keine Checkliste hinterlegt.");
  await expect(page.locator("#chk-tasks")).not.toHaveAttribute("data-ai-generated", "true");
  await expect(page.locator("#chk-clear")).toBeHidden();
  await closePage(s);

  // Zurück, während gespeichert wird („Checkliste bearbeiten“): Die Rückfrage sagt, dass das Speichern weiterläuft (hier gibt es kein PDF)
  await tp.click("#t-ck-edit");
  await expect(tp.locator("#ck-save")).toHaveText("Checkliste speichern");
  await expect(tp.locator("#ck-1")).toHaveValue("");
  await tp.fill("#ck-1", "Während des Speicherns zurück");
  let releasePut;
  const putHeld = new Promise((r) => { releasePut = r; });
  await tp.route(ckRoute, async (route) => { if (route.request().method() === "PUT") await putHeld; return route.continue(); });
  const putDone = tp.waitForResponse((res) => res.request().method() === "PUT" && new URL(res.url()).pathname === `/api/teacher/sheets/${code}/checklist`);
  let lateDownload = false;
  const onDownload = () => { lateDownload = true; };
  tp.on("download", onDownload);
  await tp.click("#ck-save");
  await expect(tp.locator("#ck-status")).toHaveText("Die Checkliste wird gespeichert …");
  await tp.click("#ck-back");
  expect(await confirmDialog(tp, "Zurück zur Übersicht?", false)).toBe("Die Checkliste wird gerade gespeichert. Das Speichern läuft weiter, auch wenn Sie jetzt zurückgehen.");
  await expect(tp.locator("#tv-analog")).toBeVisible();   // „Hier bleiben“
  await tp.click("#ck-back");
  await confirmDialog(tp, "Zurück zur Übersicht?");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  releasePut();
  expect((await putDone).status()).toBe(200);
  await tp.unroute(ckRoute);
  expect((await (await request.get(`/api/sheet/${code}/checklist`)).json()).tasks[0].points).toEqual(["Während des Speicherns zurück"]);

  // Antworten des Servers vorgegeben: ein Blatt ohne KI-Feedback und ohne Aufgaben mit Checkliste (der Hinweis sagt es; im PDF kein Satz zur
  // KI-Rückmeldung) und eine Tabelle mit vielen Spalten (der Kopf wird kleiner – bis 7 pt –, statt Wörter mitten im Wort zu trennen; erst darunter mit „-“)
  const wideCols = ["Land", "Hauptstadt", "Besonderheit", "Einwohnerzahl (geschätzt, 2024)", "Fläche", "Sprache", "Währung", "Donaudampfschifffahrtskapitän"];
  const sheetRoute = `**/api/teacher/sheets/${code}`;
  await tp.route(sheetRoute, async (route) => {
    const res = await route.fetch(), json = await res.json();
    json.sheet.tasks[1].answer.columns = wideCols;
    return route.fulfill({ response: res, json });
  });
  await tp.route(ckRoute, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch(), json = await res.json();
    return route.fulfill({ response: res, json: Object.assign(json, { aiFeedback: false, ckTasks: [] }) });
  });
  await tp.locator("#t-sheets-body tr", { hasText: shown }).click();
  await expect(tp.locator("#t-sel-tasks .si")).toHaveCount(4);
  await tp.click("#t-ck-edit");
  await expect(tp.locator("#ck-1")).toHaveValue("Während des Speicherns zurück");
  // „Checkliste bearbeiten“ macht kein PDF: der Hinweis nennt nur, dass es keine Checkliste gibt
  await expect(tp.locator("#ck-aiwarn")).toHaveText("Dieses Feibeitsblatt hat keine Text-, Tabellen- oder Foto-Aufgabe – eine Checkliste gibt es dazu nicht.");
  await expect(tp.locator("#ck-regen")).toBeHidden();
  expect(lateDownload).toBe(false);   // nach dem Verlassen kam kein PDF
  tp.off("download", onDownload);
  await tp.click("#ck-back");   // nichts geändert: ohne Rückfrage
  await expect(tp.locator("#tv-overview")).toBeVisible();
  const [dl3] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);
  await expect(tp.locator("#t-export-status")).toHaveText(/^Das analoge Arbeitsblatt \(\d+ KB\) wird heruntergeladen – mit der Checkliste, die Sie bestätigt haben\.$/, { timeout: 30_000 });
  await tp.unroute(sheetRoute); await tp.unroute(ckRoute);
  const bufC = await readFile(await dl3.path());
  if (process.env.ANALOG_PDF_OUT) await writeFile(join(process.env.ANALOG_PDF_OUT, "7k-analog-breit.pdf"), bufC);
  const C = analogPdfOf(bufC);
  expect(C.lines.flat().join(" ")).not.toContain("KI-Rückmeldung");
  const headCells = C.pieces.flat().filter((p) => p.font === "F2" && p.size < 10);
  expect([...new Set(headCells.map((p) => p.size))]).toEqual([7]);
  const HEAD = ["Land", "Hauptstadt", "Besonderheit", "Einwohnerzahl", "(geschätzt,", "2024)", "Fläche", "Sprache", "Währung", "Donaudampfs-", "chifffahrtskapi-", "tän"];
  expect(headCells.map((p) => p.t).slice(0, HEAD.length)).toEqual(HEAD);   // (der Kopf wiederholt sich auf einer neuen Seite)
  expect(headCells.length % HEAD.length).toBe(0);

  // Ein Blatt ohne bestätigte Checkliste (wie ein älteres Blatt; hier nachgestellt: die gespeicherte wird wieder zum Entwurf) – frische
  // Seite (Bilder nicht im Zwischenspeicher): „Analoges Arbeitsblatt“ öffnet den Editor; ohne Punkte fragt er vor dem PDF nach. Scheitert
  // das Speichern, während „Zurück zur Übersicht?“ offen ist, fragt die Bestätigung neu – jetzt gingen ungespeicherte Änderungen verloren;
  // während das PDF entsteht, sind die Felder gesperrt
  await d1Query(`UPDATE sheet_checklists SET draft=final, final=NULL WHERE sheet_code='${code}'`);
  const t2 = await openPage(browser);
  const tp2 = t2.page;
  await teacherLogin(tp2, PW);
  await tp2.locator("#t-sheets-body tr", { hasText: shown }).click();
  await tp2.click("#t-analog");
  await expect(tp2.locator("#ck-save")).toHaveText("Speichern und PDF herunterladen");
  await expect(tp2.locator("#ck-1")).toHaveValue("Während des Speicherns zurück");
  for (const n of [1, 2, 4]) await tp2.fill("#ck-" + n, "");
  await tp2.click("#ck-save");
  expect(await confirmDialog(tp2, "Ohne Checkliste herunterladen?", false)).toBe("Ohne Checklistenpunkte enthält das PDF keinen QR-Code zur Checkliste. Trotzdem herunterladen?");
  expect((await t2.calls((r) => r.method === "PUT")).length).toBe(0);   // abgebrochen: nichts gespeichert
  await tp2.fill("#ck-1", "Gleich scheitert das Speichern");
  let failPut;
  const putFails = new Promise((r) => { failPut = r; });
  await tp2.route(ckRoute, async (route) => { if (route.request().method() !== "PUT") return route.continue(); await putFails; return route.abort("failed"); });
  await tp2.click("#ck-save");
  await expect(tp2.locator("#ck-status")).toHaveText("Die Checkliste wird gespeichert …");
  await tp2.click("#ck-back");
  await expect(tp2.locator("#dlg-title")).toHaveText("Zurück zur Übersicht?");
  await expect(tp2.locator("#dlg-text")).toHaveText("Die Checkliste wird gerade gespeichert. Das Speichern läuft weiter, auch wenn Sie jetzt zurückgehen – das PDF wird dann aber nicht heruntergeladen.");
  failPut();
  await expect(tp2.locator("#ck-status")).toHaveText(/^Nicht gespeichert – /);
  await tp2.click("#dlg-ok");   // die Rückfrage versprach, dass weiter gespeichert wird – das stimmt nicht mehr
  expect(await confirmDialog(tp2, "Ohne Speichern zurück?", false)).toBe("Ihre Änderungen an der Checkliste gehen verloren.");
  await expect(tp2.locator("#tv-analog")).toBeVisible();
  await expect(tp2.locator("#ck-1")).toHaveValue("Gleich scheitert das Speichern");
  await expect(tp2.locator("#ck-1")).toHaveJSProperty("readOnly", false);
  await tp2.unroute(ckRoute);
  // Das PDF anhalten: die Kompression seiner Inhalte wartet (die Bilder liegen schon im Speicher der Seite)
  await tp2.evaluate(() => {
    const Orig = window.CompressionStream;
    let go;
    const gate = new Promise((r) => { go = r; });
    window.__pdfGo = go; window.__pdfWaits = 0;
    window.CompressionStream = class {
      constructor(f) {
        window.__pdfWaits++;
        const c = new Orig(f);
        this.writable = c.writable;
        this.readable = c.readable.pipeThrough(new TransformStream({ async transform(ch, ctl) { await gate; ctl.enqueue(ch); } }));
      }
    };
  });
  const dl4 = tp2.waitForEvent("download");
  await tp2.click("#ck-save");
  await expect.poll(() => tp2.evaluate(() => window.__pdfWaits)).toBeGreaterThan(0);   // gespeichert, das PDF entsteht
  await expect(tp2.locator("#ck-status")).toHaveText(/^Gespeichert\. /);
  await expect(tp2.locator("#ck-1")).toHaveJSProperty("readOnly", true);
  await tp2.evaluate(() => window.__pdfGo());
  await dl4;
  await expect(tp2.locator("#ck-1")).toHaveJSProperty("readOnly", false);
  expect((await (await request.get(`/api/sheet/${code}/checklist`)).json()).tasks[0].points).toEqual(["Gleich scheitert das Speichern"]);
  await closePage(t2);

  // aufräumen: Blatt löschen – die Checkliste verschwindet mit
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  expect(await d1Query(`SELECT sheet_code FROM sheet_checklists WHERE sheet_code='${code}'`)).toEqual([]);
  await closePage(t);
});

/* ---------- YouTube-Videos unter dem Material ---------- */
// Gespeicherte Videos je Aufgabe eines Blattes (D1, wie der Worker sie ablegt: nur Kennung, Startzeit, Titel)
// VIDEO_SHOTS_OUT=<Ordner> npm run test:e2e speichert Bildschirmfotos von Blatt-Editor, Platzhalter, geladenem Video (Attrappe) und
// Lehrkraft-Ansicht (375 bzw. 1280 px); das analoge Arbeitsblatt mit Videos landet mit ANALOG_PDF_OUT wie in 7k
const VIDEO_SHOTS = process.env.VIDEO_SHOTS_OUT || "";
const videosInD1 = async (code) => JSON.parse((await d1Query(`SELECT tasks FROM sheets WHERE code='${code}'`))[0].tasks).map((x) => x.videos);
test("7q YouTube-Videos: Lehrkraft bettet unter dem Material Videos ein (Link, Shorts, Einbettungscode – fremde Hosts und Playlists abgelehnt, höchstens 3) → Schüler:in sieht nur Platzhalter, nichts lädt vor; erst ein Klick lädt genau dieses Video über youtube-nocookie.com (nur mit der Herkunft als Referer), nichts wird gespeichert; Datenschutzhinweis nennt YouTube nur hier; nie an die KI; Lehrkraft-Ansichten nur mit Links; Vorlage, Sicherung → Import (manipulierte Einträge fallen weg) und analoges Arbeitsblatt mit QR-Code und Adresse in Courier", async ({ browser, request }) => {
  const YT_TITLE = "Blätter unter dem Mikroskop – Teil 1";
  const Q1 = "Beschreibe, was du auf den Aufnahmen siehst.", Q2 = "Erkläre, wozu Blätter Spaltöffnungen haben.", Q3 = "Was hat dich überrascht?";
  const SOL1 = "Achte darauf, ob Zellen und Chloroplasten genannt werden.", SOL2 = "Gasaustausch und Verdunstung sollen vorkommen.";
  const MAT1 = "Sieh dir die Aufnahmen in Ruhe an und notiere drei Stichworte.";
  const V1 = { id: YT_ID1, start: 90, title: YT_TITLE }, V2 = { id: YT_ID2 }, V3 = { id: YT_ID3, start: 42 };
  const STORED = [[V1, V2], [V3], undefined];   // videos nur, wenn vorhanden (wie material)
  const LINKS = [ytWatch(YT_ID1, 90), ytWatch(YT_ID2), ytWatch(YT_ID3, 42)];
  const TAB = " (öffnet in neuem Tab)";
  const SMALL_PDF = Buffer.from("%PDF-1.4\n% Anleitung\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n");
  // Rechtsgrundlagen bei einem Blatt mit Videos: die Einwilligung für YouTube direkt nach der Rechtschreibprüfung, sonst unverändert
  const ytBases = privBases(true, DELIVER_WORKER);
  ytBases.splice(3, 0, YT_BASIS);
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Blätter und Licht");
  const rows = tp.locator("#b-rows > tr"), r0 = rows.nth(0), r1 = rows.nth(1);
  await tp.fill("#bq-1", Q1);
  await tp.fill("#bs-1", SOL1);
  await bEdit(tp, 1, "mat");
  await tp.keyboard.type(MAT1);
  await r0.locator("input.bfile-input").setInputFiles({ name: "Anleitung.pdf", mimeType: "application/pdf", buffer: SMALL_PDF });
  await expect(r0.locator(".bfile")).toHaveCount(1);

  // Knopf unter „Ergänzen“ (nicht in der Werkzeugleiste des Materials) → eigener Dialog: Fokus im Feld, Tab bleibt im Dialog, Esc schließt
  await expect(r0.locator(".bmat .fmtbtn")).toHaveText(["F", "K", "U", "Link"]);
  await expect(r0.locator(".bmat .bvid-add")).toHaveCount(0);
  const add0 = r0.locator(".badd .bvid-add"), dlg = tp.locator("#ytdlg");
  await expect(add0).toHaveText("YouTube-Video im Feibeitsblatt einbetten");
  await expect(add0).toHaveAccessibleName("YouTube-Video im Feibeitsblatt einbetten – zu Aufgabe 1");
  await add0.click();
  await expect(dlg).toHaveClass(/open/);
  await expect(dlg).toHaveAccessibleName("YouTube-Video einbetten");
  await expect(tp.locator("#yd-desc")).toHaveText("Die Schüler:innen sehen zuerst nur einen Platzhalter; das Video wird erst nach ihrem Klick von YouTube geladen. Auf dem analogen Arbeitsblatt steht ein QR-Code mit dem Link.");
  await expect(tp.locator("#yd-url")).toBeFocused();
  await expect(tp.locator("#yd-url")).toHaveAccessibleName("Link des YouTube-Videos");
  await expect(tp.locator("#yd-url")).toHaveAttribute("placeholder", "https://www.youtube.com/watch?v=…");
  await expect(tp.locator("#yd-title")).toHaveAccessibleName("Titel (freiwillig)");
  await expect(tp.locator("#yd-title")).toHaveAttribute("maxlength", "120");
  await expect(tp.locator("#yd-ok")).toHaveText("Einbetten");
  await expect(tp.locator("#yd-cancel")).toHaveText("Abbrechen");
  await expect(tp.locator("#yd-err")).toHaveAttribute("role", "alert");
  await tp.locator("#yd-ok").focus();
  await tp.keyboard.press("Tab");
  await expect(tp.locator("#yd-url")).toBeFocused();
  await tp.keyboard.press("Shift+Tab");
  await expect(tp.locator("#yd-ok")).toBeFocused();
  await tp.keyboard.press("Escape");
  await expect(dlg).not.toHaveClass(/open/);
  await expect(add0).toBeFocused();
  // Eine Markierung, die im Feld beginnt und neben dem Kasten endet, schließt den Dialog nicht (Eingaben bleiben); ein Klick auf den
  // Hintergrund schon
  await add0.click();
  await tp.fill("#yd-url", "https://youtu.be/" + YT_ID1);
  await tp.waitForTimeout(450);   // Schutz gegen den Doppelklick auf den Öffner (400 ms) ist vorbei
  const fb = await tp.locator("#yd-url").boundingBox(), bb = await dlg.locator(".box").boundingBox();
  await tp.mouse.move(fb.x + fb.width - 10, fb.y + fb.height / 2);
  await tp.mouse.down();
  await tp.mouse.move(bb.x - 20, fb.y + fb.height / 2, { steps: 5 });
  await tp.mouse.up();
  await expect(dlg).toHaveClass(/open/);
  await expect(tp.locator("#yd-url")).toHaveValue("https://youtu.be/" + YT_ID1);
  await tp.mouse.click(Math.max(2, bb.x - 20), Math.max(2, bb.y - 20));
  await expect(dlg).not.toHaveClass(/open/);
  await expect(add0).toBeFocused();
  await expect(r0.locator("li.bvid")).toHaveCount(0);
  // abgelehnt (die Meldung nennt den Grund, nichts wird übernommen): leer, fremder Host (auch mit „youtube.com“ vorn), javascript:,
  // Playlist, Kennung mit 10 bzw. 12 Zeichen
  await add0.click();
  await expect(tp.locator("#yd-url")).toBeFocused();
  for (const [input, msg] of [["", YT_ERR_EMPTY], ["example.org/watch?v=" + YT_ID1, YT_ERR_OTHER], ["https://www.youtube.com.evil.de/watch?v=" + YT_ID1, YT_ERR_OTHER],
    ["javascript:alert(1)", YT_ERR_OTHER], ["https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG", YT_ERR_PLAYLIST],
    ["https://youtu.be/" + YT_ID1.slice(0, 10), YT_ERR_OTHER], ["https://www.youtube.com/watch?v=" + YT_ID1 + "x", YT_ERR_OTHER]]) {
    await tp.fill("#yd-url", input);
    await tp.click("#yd-ok");
    await expect(tp.locator("#yd-err"), input).toHaveText(msg);
    await expect(tp.locator("#yd-url")).toHaveClass(/invalid/);
    await expect(tp.locator("#yd-url")).toBeFocused();
    await expect(dlg).toHaveClass(/open/);
  }
  // angenommen: youtu.be mit Tracking-Parameter und Startzeit („1m30s“) → nur Kennung und Startzeit, dazu ein Titel
  await tp.fill("#yd-url", "https://youtu.be/" + YT_ID1 + "?si=TRACKING&t=1m30s");
  await expect(tp.locator("#yd-err")).toHaveText("");
  await expect(tp.locator("#yd-url")).not.toHaveClass(/invalid/);
  await expect(tp.locator("#yd-found")).toHaveText("Erkannt: " + LINKS[0] + " (Start bei 1:30)");
  await tp.fill("#yd-title", YT_TITLE);
  await tp.keyboard.press("Enter");
  await expect(dlg).not.toHaveClass(/open/);
  await expect(add0).toBeFocused();
  const bv = r0.locator(".bvid");
  await expect(bv).toHaveCount(1);
  await expect(bv.nth(0).locator(".bvid-name")).toHaveText(YT_TITLE + " · " + LINKS[0] + TAB);
  await expect(bv.nth(0).locator(".bimg-meta")).toHaveText("ab 1:30");
  expect(await bv.nth(0).locator("a").evaluate((a) => [a.getAttribute("href"), a.target, a.rel])).toEqual([LINKS[0], "_blank", "noopener noreferrer"]);
  // ohne Schema und ohne Titel (feature=, pp= fallen weg)
  await add0.click();
  await tp.fill("#yd-url", "www.youtube.com/watch?v=" + YT_ID2 + "&feature=share&pp=ygUFdGVzdA");
  await tp.click("#yd-ok");
  await expect(bv).toHaveCount(2);
  await expect(bv.nth(1).locator(".bvid-name")).toHaveText(LINKS[1] + TAB);
  await expect(bv.nth(1).locator(".bimg-meta")).toHaveCount(0);
  // dasselbe Video mit derselben Startzeit nur einmal je Aufgabe; Shorts → drittes Video, danach ist der Knopf gesperrt (per Tab erreichbar)
  await add0.click();
  await tp.fill("#yd-url", "https://www.youtube.com/watch?v=" + YT_ID1 + "&t=90");
  await tp.click("#yd-ok");
  await expect(tp.locator("#yd-err")).toHaveText("Dieses Video ist bei dieser Aufgabe schon eingebettet.");
  await tp.fill("#yd-url", "https://www.youtube.com/shorts/" + YT_ID3);
  await tp.click("#yd-ok");
  await expect(bv).toHaveCount(3);
  await expect(add0).toHaveAttribute("aria-disabled", "true");
  await expect(r0.locator(".bvid-stat")).toHaveText("Höchstens 3 Videos je Aufgabe.");
  await expect(add0).toHaveAccessibleDescription("Höchstens 3 Videos je Aufgabe.");
  await add0.focus();
  await tp.keyboard.press("Enter");   // tut nichts
  await expect(dlg).not.toHaveClass(/open/);
  await expect(bv).toHaveCount(3);
  // Entfernen (eigener Knopf je Video, nicht der der Zeile); der Fokus geht zurück auf den Knopf zum Einbetten
  const del3 = bv.nth(2).locator(".iconbtn.x");
  await expect(del3).toHaveAccessibleName("Video 3 zu Aufgabe 1 entfernen");
  await del3.click();
  await expect(bv).toHaveCount(2);
  await expect(add0).toHaveAttribute("aria-disabled", "false");
  await expect(r0.locator(".bvid-stat")).toHaveText("");
  await expect(add0).toBeFocused();
  await expect(rows).toHaveCount(3);
  // Aufgabe 2: eingefügter Einbettungscode von YouTube (nur der src wird gelesen, &amp; → &)
  await tp.fill("#bq-2", Q2);
  await tp.fill("#bs-2", SOL2);
  await r1.locator(".bvid-add").click();
  await tp.fill("#yd-url", `<iframe width="560" height="315" src="https://www.youtube-nocookie.com/embed/${YT_ID3}?si=abc123&amp;start=42" title="YouTube video player" frameborder="0" allowfullscreen></iframe>`);
  await tp.click("#yd-ok");
  await expect(r1.locator(".bvid")).toHaveCount(1);
  await expect(r1.locator(".bvid a")).toHaveAttribute("href", LINKS[2]);
  // eine Zeile nur mit einem Video ist nicht leer: „Zeile entfernen“ fragt nach, „Code generieren“ verlangt eine Aufgabenstellung
  const r2 = rows.nth(2);
  await r2.locator(".bvid-add").click();
  await tp.fill("#yd-url", "https://youtu.be/" + YT_ID2);
  await tp.click("#yd-ok");
  await expect(r2.locator(".bvid")).toHaveCount(1);
  await r2.locator(".acts .x").click();
  expect(await confirmDialog(tp, "Zeile entfernen?", false)).toBe("Aufgabenstellung, Vorschläge für die Checkliste, Material, Videos, Bilder, PDF-Dateien und Antwortart dieser Zeile werden entfernt.");
  await expect(rows).toHaveCount(3);
  await clickGen(tp);
  await expect(tp.locator("#b-err")).toHaveText("Zeile 3: Bitte eine Aufgabenstellung eintragen.");
  await r2.locator(".bvid .iconbtn.x").click();
  await expect(r2.locator(".bvid")).toHaveCount(0);
  await tp.fill("#bq-3", Q3);
  await shots(tp, "7q-blatt-editor", [1280], VIDEO_SHOTS);
  // im Blatt-Editor nie ein Player oder Vorschaubild
  expect(await tp.evaluate(() => document.querySelectorAll('iframe, img[src*="ytimg"], img[src*="youtube"]').length)).toBe(0);
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-img")).toHaveText("Die PDF-Datei ist gespeichert.", { timeout: 30_000 });
  await expect(tp.locator("#b-res-vid")).toBeHidden();   // der Server hat alle Videos übernommen
  await confirmChecklist(tp);   // KI-Feedback erst mit bestätigter Checkliste
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const posted = (await t.calls((r) => r.method === "POST" && r.path === "/api/teacher/sheets")).at(-1);
  expect(JSON.parse(posted.reqBody).tasks.map((x) => x.videos)).toEqual(STORED);
  expect(JSON.parse(posted.body).videoCount).toBe(3);
  // D1: nur Kennung, Startzeit und Titel – keine Adresse, keine Tracking-Parameter
  const [row] = await d1Query(`SELECT tasks FROM sheets WHERE code='${code}'`);
  expect(JSON.parse(row.tasks).map((x) => x.videos)).toEqual(STORED);
  expect(row.tasks).not.toMatch(/si=|TRACKING|abc123|feature|ygUF|youtube|youtu\.be|iframe|"url"/i);
  const pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.tasks.map((x) => x.videos)).toEqual([[V1, V2], [V3], []]);
  expect(JSON.stringify(pub)).not.toMatch(/solution|Chloroplasten|Gasaustausch/);

  // Schüler:in: Angaben mit eigenem Satz zu YouTube unter der Kurzfassung und YouTube im ausführlichen Hinweis
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await chooseSingle(page);
  await expect(page.locator("#p-privacy-short")).not.toContainText(/YouTube|Google/);   // die Kurzfassung selbst bleibt unverändert
  await expectTtShort(page.locator("#p-privacy-short"));
  await expect(page.locator("#p-privacy-yt")).toHaveText(YT_SHORT);
  const pf = page.locator("#p-privfull");
  await pf.locator("summary").click();
  await expect(pf.locator("h2.privh")).toHaveText(PRIV_HEADS);   // keine eigene Überschrift
  await expect(pf.locator('h2.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText(ytBases);
  await expect(recipients(pf, "h2").filter({ hasText: "Google" })).toHaveText([YT_RECIPIENT]);
  await expect(pf.locator('h2.privh:text-is("Wozu werden deine Daten verarbeitet?") + p + p')).toHaveText(YT_PURPOSE);
  await expect(pf.locator('h2.privh:text-is("Welche Daten?") + p + p')).toHaveText(TT_ACCESS);   // die übrigen Absätze bleiben, wo sie sind
  await expect(pf.locator('h2.privh:text-is("Welche Daten?") + p + p + p')).toHaveText(YT_DATA);
  await expect(pf.locator('h2.privh:text-is("Wie lange werden die Daten gespeichert?") + p + p')).toHaveText(YT_STAY);
  await expect(pf.locator('h2.privh:text-is("Musst du mitmachen?") + p')).toHaveText(/ Ob du ein Video von YouTube lädst, entscheidest du selbst – ohne deinen Klick lädt diese Seite nichts von YouTube\.$/);
  await expect(pf).toContainText(YT_RIGHTS);
  expect(await pf.textContent()).not.toMatch(/\blit\.|Deine Schule|Datenschutzbeauftragte/);
  await pf.locator("summary").click();
  await expectOnlyTtShort(page, "Angaben (Videos)");
  await page.fill("#p-vorname", "lu"); await page.fill("#p-nachname", "ha");
  await page.fill("#p-gtag", "3"); await page.fill("#p-gmonat", "3"); await page.fill("#p-klasse", "6a");
  await page.click("#p-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);

  // Schreibbereich: direkt unter dem Material je Video ein Platzhalter (Titel, Hinweis, „Video von YouTube laden“, „Video in neuem Tab öffnen“)
  const fig = (n, k) => page.locator(`#v-${n}-${k}`);
  await expect(page.locator("#t-1 figure.task-video")).toHaveCount(2);
  await expect(page.locator("#t-2 figure.task-video")).toHaveCount(1);
  await expect(page.locator("#t-3 .task-video, #t-3 .task-videos")).toHaveCount(0);
  expect(await page.$$eval("#t-1 .task-body > *", (l) => l.slice(0, 3).map((e) => e.className))).toEqual(["task-material", "task-videos", "task-files"]);
  await expect(page.locator("#t-1 .yt-title")).toHaveText([YT_TITLE + " (ab 1:30)", "Video 2 zu Aufgabe 1"]);
  await expect(page.locator("#t-2 .yt-title")).toHaveText(["Video 1 zu Aufgabe 2 (ab 0:42)"]);
  await expect(page.locator("#tasks .yt-note")).toHaveText([YT_CONSENT, YT_CONSENT, YT_CONSENT]);
  const load11 = fig(1, 1).locator("button.yt-load");
  await expect(page.locator("#tasks button.yt-load")).toHaveText([YT_LOAD, YT_LOAD, YT_LOAD]);
  await expect(load11).toHaveAccessibleName(YT_LOAD + " – " + YT_TITLE);
  await expect(load11).toHaveAccessibleDescription(YT_CONSENT);
  await expect(fig(1, 2).locator("button.yt-load")).toHaveAccessibleName(YT_LOAD + " – Video 2 zu Aufgabe 1");
  const opens = page.locator("#tasks a.yt-open");
  await expect(opens).toHaveText([YT_TAB + TAB, YT_TAB + TAB, YT_TAB + TAB]);
  await expect(opens.nth(0).locator(".sr-only")).toHaveText("(öffnet in neuem Tab)");
  await expect(opens.nth(0)).toHaveAccessibleName(YT_TAB + " – " + YT_TITLE);
  await expect(opens.nth(1)).toHaveAccessibleName(YT_TAB + " – Video 2 zu Aufgabe 1");
  expect(await opens.evaluateAll((l) => l.map((a) => [a.getAttribute("href"), a.target, a.rel]))).toEqual(LINKS.map((u) => [u, "_blank", "noopener noreferrer"]));
  // vor dem Klick lädt nichts: kein iframe, kein Vorschaubild (auch nicht als Hintergrund), keine Anfrage an YouTube/Google
  const noPreload = () => page.evaluate(() => [document.querySelectorAll("iframe").length,
    document.querySelectorAll('img[src*="ytimg"], img[src*="youtube"], img[src*="google"], link[href*="youtube"], link[href*="ytimg"], link[href*="google"]').length,
    [...document.querySelectorAll(".task-video, .task-video *")].filter((e) => /url\(/.test(getComputedStyle(e).backgroundImage)).length]);
  expect(await noPreload()).toEqual([0, 0, 0]);
  expect(s.yt).toEqual([]);
  expect(s.foreign.filter(isYouTubeUrl)).toEqual([]);
  // schmaler Bildschirm: der Platzhalter bleibt in der Aufgabe, der Hinweis wird nicht abgeschnitten
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => [...document.querySelectorAll("#tasks .task-video")].map((f) => {
    const r = f.getBoundingClientRect(), t = f.closest(".task").getBoundingClientRect(), note = f.querySelector(".yt-note");
    return r.left >= t.left - 0.5 && r.right <= t.right + 0.5 && note.scrollWidth <= note.clientWidth && note.scrollHeight <= note.clientHeight;
  }))).toEqual([true, true, true]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await shots(page, "7q-platzhalter", [375, 1280], VIDEO_SHOTS);
  // Datenschutz im Schreibbereich (immer „du“): der Hinweis selbst bleibt gleich, darunter ein eigener Absatz; YouTube im ausführlichen Hinweis
  await expect(page.locator("#privacy")).not.toContainText(/YouTube|Google/);
  await expect(page.locator("#privacy-yt")).toBeVisible();
  await expect(page.locator("#privacy-yt")).toHaveText(YT_SHORT);
  await expect(recipients(page.locator("#privfull-ed"), "h3").filter({ hasText: "Google" })).toHaveText([YT_RECIPIENT]);
  await expect(page.locator('#privfull-ed h3.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText(ytBases);
  await expectOnlyTtShort(page, "Schreibbereich (Videos)");
  // Tippen, Zwischenstand: weder Kennungen noch „youtube“ auf dem Gerät
  await typeAt(page, "#a-1", "Ich sehe viele grüne Zellen.");
  await typeAt(page, "#a-2", "Für den Gasaustausch.");
  await typeAt(page, "#a-3", "Wie klein alles ist.");
  await page.waitForTimeout(700);
  const lsDump = () => page.evaluate(() => Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]));
  const ls1 = await lsDump();
  expect(ls1.some(([k]) => k.startsWith("feibeitsblatt:draft:"))).toBe(true);
  expect(JSON.stringify(ls1)).not.toMatch(/youtube|M7lc1UVf|aqz-KE|dQw4w9|Mikroskop/i);
  // Neuladen → „Weiterschreiben“: wieder nur Platzhalter, nichts geladen
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#tasks .yt-ph")).toHaveCount(3);
  expect(await page.inputValue("#a-2")).toBe("Für den Gasaustausch.");
  expect(await noPreload()).toEqual([0, 0, 0]);
  expect(s.yt).toEqual([]);

  // Per Tastatur laden (Enter): genau dieses Video als iframe über youtube-nocookie.com – erst jetzt eine Anfrage, mit der Herkunft als Referer
  const keys1 = (await lsDump()).map(([k]) => k);
  await load11.focus();
  await page.keyboard.press("Enter");
  const fr11 = fig(1, 1).locator(".yt-frame iframe");
  await expect(fr11).toHaveCount(1);
  await expect(fig(1, 1).locator(".yt-ph")).toHaveCount(0);
  expect(await fr11.evaluate((f) => [f.src, f.title, f.getAttribute("referrerpolicy"), f.getAttribute("allow"), f.hasAttribute("allowfullscreen"), f.getAttribute("sandbox")])).toEqual([
    ytEmbed(YT_ID1, 90), "YouTube-Video: " + YT_TITLE, "strict-origin-when-cross-origin", "autoplay; encrypted-media; picture-in-picture; fullscreen", true,
    "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"]);
  await expect(fr11).toBeFocused();   // der Knopf ist weg – der Fokus springt nicht an den Seitenanfang
  await expect.poll(() => s.yt.length).toBe(1);
  expect(s.yt[0].url).toBe(ytEmbed(YT_ID1, 90));
  expect(s.yt[0].isNav).toBe(true);
  expect(s.yt[0].headers.referer).toBe(BASE_URL + "/");   // nur die Herkunft – nie Pfad, Hash oder Code
  expect(s.yt[0].headers.cookie).toBeUndefined();
  await expect(page.frameLocator("#v-1-1 iframe").locator("#yt-stub")).toBeVisible();
  const frame = page.frames().find((f) => f.url() === ytEmbed(YT_ID1, 90));
  expect(await frame.evaluate(() => document.referrer)).toBe(BASE_URL + "/");
  // Titel und „Video in neuem Tab öffnen“ bleiben neben dem Video
  await expect(fig(1, 1).locator(".yt-after .yt-title")).toHaveText(YT_TITLE + " (ab 1:30)");
  await expect(fig(1, 1).locator(".yt-after a.yt-open")).toHaveAttribute("href", LINKS[0]);
  await shots(page, "7q-video-geladen", [375, 1280], VIDEO_SHOTS);
  // die übrigen Videos bleiben Platzhalter (Zustimmung je Video); auf dem Gerät wird nichts gespeichert
  await expect(fig(1, 2).locator(".yt-ph")).toBeVisible();
  await expect(fig(2, 1).locator(".yt-ph")).toBeVisible();
  await page.waitForTimeout(300);
  expect(s.yt.map((r) => r.url)).toEqual([ytEmbed(YT_ID1, 90)]);
  const ls2 = await lsDump();
  expect(ls2.map(([k]) => k)).toEqual(keys1);
  expect(JSON.stringify(ls2)).not.toMatch(/youtube|M7lc1UVf|aqz-KE|dQw4w9/i);
  await expect(page.locator("#privacy-yt")).toHaveText(YT_SHORT);
  // „Video in neuem Tab öffnen“: YouTube direkt, ohne Opener und ohne Referer; das Video im Blatt bleibt ungeladen
  const [popup] = await Promise.all([page.context().waitForEvent("page"), fig(1, 2).locator("a.yt-open").click()]);
  await popup.waitForLoadState();
  expect(popup.url()).toBe(LINKS[1]);
  expect(await popup.evaluate(() => [window.opener, document.referrer])).toEqual([null, ""]);
  await popup.close();
  const watch = s.yt.find((r) => r.url === LINKS[1]);
  expect(watch.headers.referer).toBeUndefined();
  await expect(fig(1, 2).locator(".yt-ph")).toBeVisible();
  expect(s.yt.map((r) => r.url)).toEqual([ytEmbed(YT_ID1, 90), LINKS[1]]);
  // Neuladen → „Weiterschreiben“: wieder der Platzhalter (die Zustimmung gilt nur für diesen Seitenaufruf)
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#tasks .yt-ph")).toHaveCount(3);
  expect(await noPreload()).toEqual([0, 0, 0]);
  await page.waitForTimeout(300);
  expect(s.yt).toHaveLength(2);
  // per Maus laden, dann KI-Feedback: der Prompt enthält nichts zu den Videos
  await fig(1, 1).locator("button.yt-load").click();
  await expect.poll(() => s.yt.length).toBe(3);
  await expect(page.frameLocator("#v-1-1 iframe").locator("#yt-stub")).toBeVisible();
  // der Player im Format 16:9, nie breiter als die Aufgabe (auch schmal)
  await page.setViewportSize({ width: 375, height: 800 });
  const [frBox, taskBox] = await Promise.all([fig(1, 1).locator("iframe").boundingBox(), page.locator("#t-1").boundingBox()]);
  expect(frBox.x).toBeGreaterThanOrEqual(taskBox.x - 0.5);
  expect(frBox.x + frBox.width).toBeLessThanOrEqual(taskBox.x + taskBox.width + 0.5);
  expect(Math.abs(frBox.height - frBox.width * 9 / 16)).toBeLessThan(1.5);
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockReset();
  await requestFeedback(page);
  const prompt = (await mockRequests("check"))[0].messages.map((m) => m.content).join("\n");
  expect(prompt).toContain(MAT1);   // Gegenprobe: das Material geht mit
  expect(prompt).not.toMatch(/youtube|youtu\.be|M7lc1UVf-VE|aqz-KE-bpKQ|dQw4w9WgXcQ|Mikroskop|nocookie/i);
  await expect(fig(1, 1).locator(".yt-frame iframe")).toHaveCount(1);   // das Feedback lässt das Video stehen
  // Abgabe: der Schreibbereich wird verlassen – das Video stoppt (iframe entfernt)
  await submit(page);
  await expect(page.locator("#tasks iframe, #tasks .task-video.loaded")).toHaveCount(0);
  expect(s.yt.map((r) => r.url)).toEqual([ytEmbed(YT_ID1, 90), LINKS[1], ytEmbed(YT_ID1, 90)]);
  s.allowYouTube = true;   // nur die beiden Videos nach dem Klick (und der Link in neuem Tab)
  await closePage(s);

  // Partner- / Gruppenarbeit: auf dem Angaben-Bildschirm „ihr“, im Schreibbereich „du“
  const g = await openPage(browser);
  const gp = g.page;
  await enterCode(gp, shown);
  await expect(gp.locator("#screen-mode")).toHaveClass(/active/);
  await chooseGroupHost(gp);   // Partner- / Gruppenarbeit → Gruppensprecher:in → „Eure Angaben“
  await expect(gp.locator("#p-privacy-yt")).toHaveText(YT_SHORT_G);
  const gpf = gp.locator("#p-privfull");
  await gpf.locator("summary").click();
  await expect(gpf.locator("h2.privh")).toHaveText(PRIV_HEADS_GROUP);
  await expect(gpf.locator('h2.privh:text-is("Rechtsgrundlage") + ul > li').nth(2)).toHaveText(YT_BASIS_G);   // Gruppen: kein Punkt zu Tippzeiten davor
  await expect(recipients(gpf, "h2").filter({ hasText: "Google" })).toHaveCount(1);
  await expect(recipients(gpf, "h2").filter({ hasText: "Google" })).toContainText("Nur wenn ihr ein Video ladet (freiwillig, mit dem Klick auf „Video von YouTube laden“): Google Ireland Limited (Dublin, Irland), Anbieter von YouTube im EWR.");
  expect(await gpf.textContent()).not.toMatch(/\b(du|dein\w*|dir|dich)\b/i);
  await gpf.locator("summary").click();
  await expectOnlyTtShort(gp, "Angaben einer Gruppe (Videos)", 0);   // Partner- und Gruppenarbeit: kein Satz zur Messung
  await fillGroup(gp, ["MaxMu", "LiMu"], "6a");
  await gp.click("#p-btn");
  await expect(gp.locator("#screen-liveinfo")).toHaveClass(/active/, { timeout: 30_000 });   // Live-Gruppenarbeit: Zugangswort und Zahlencode
  await openGroupSheet(gp);
  await expect(gp.locator("#privacy-yt")).toHaveText(YT_SHORT);
  await expect(gp.locator("#tasks .yt-note")).toHaveText([YT_CONSENT, YT_CONSENT, YT_CONSENT]);
  expect(g.yt).toEqual([]);
  await closePage(g);

  // Manipulierte Antwort des Servers: ungültige Kennungen und Startzeiten entfallen, höchstens 3, Titel nur als Text
  const m = await openPage(browser);
  const mp = m.page;
  await mp.route(`**/api/sheet/${code}`, async (route) => {
    const res = await route.fetch(), json = await res.json();
    json.sheet.tasks[0].videos = [
      { id: "../../x?a=", start: 5, title: "Weg" },
      { id: YT_ID1, start: "1;alert(1)", title: '<img src=x onerror="window.__xss=1">', url: "https://evil.example/" },
      { id: YT_ID2, start: 1e9 },
      { id: YT_ID3, start: 30, title: "Drei‮abc" },
      { id: "AAAAAAAAAAA", title: "Vier" },
    ];
    json.sheet.tasks[1].videos = { id: YT_ID3 };
    return route.fulfill({ response: res, json });
  });
  await enterCode(mp, shown);
  await fillPerson(mp, { vorname: "ab", nachname: "cd", geb: "--07-07", klasse: "6a" });
  await expect(mp.locator("#t-1 figure.task-video")).toHaveCount(3);
  await expect(mp.locator("#t-1 .yt-title")).toHaveText(['<img src=x onerror="window.__xss=1">', "Video 2 zu Aufgabe 1", "Dreiabc (ab 0:30)"]);
  await expect(mp.locator("#t-2 .task-video")).toHaveCount(0);
  expect(await mp.locator("#t-1 a.yt-open").evaluateAll((l) => l.map((a) => a.getAttribute("href")))).toEqual([ytWatch(YT_ID1), ytWatch(YT_ID2), ytWatch(YT_ID3, 30)]);
  await expect(mp.locator("#tasks .task-videos img")).toHaveCount(0);
  expect(await mp.evaluate(() => window.__xss)).toBeUndefined();
  expect(m.yt).toEqual([]);
  await closePage(m);

  // Lehrkraft: Blattdetails und Abgaben-Details nennen die Videos nur als Links (neuer Tab) – kein Player, kein Vorschaubild
  const LI = [`${YT_TITLE} (ab 1:30): ${LINKS[0]}${TAB}`, `Video 2: ${LINKS[1]}${TAB}`];
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  const si = tp.locator("#t-sel-tasks .si");
  await expect(si.nth(0).locator(".tvideos .sublabel")).toHaveText("Videos (YouTube)");
  await expect(si.nth(0).locator(".tvideos li")).toHaveText(LI);
  expect(await si.nth(0).locator(".tvideos a").evaluateAll((l) => l.map((a) => [a.getAttribute("href"), a.target, a.rel]))).toEqual([[LINKS[0], "_blank", "noopener noreferrer"], [LINKS[1], "_blank", "noopener noreferrer"]]);
  await expect(si.nth(1).locator(".tvideos li")).toHaveText([`Video 1 (ab 0:42): ${LINKS[2]}${TAB}`]);
  await expect(si.nth(2).locator(".tvideos")).toHaveCount(0);
  await expect(si.nth(0).locator(".material")).toHaveCount(1);
  await shots(tp, "7q-lehrkraft-blatt", [1280], VIDEO_SHOTS);
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-subs-body tr.main")).toHaveCount(1);
  await tp.locator("#t-subs-body tr.main").nth(0).click();
  const dts = tp.locator("#t-subs-body tr.details:visible .dtask");
  await expect(dts.nth(0).locator(".tvideos li")).toHaveText(LI);
  await expect(dts.nth(1).locator(".tvideos li")).toHaveText([`Video 1 (ab 0:42): ${LINKS[2]}${TAB}`]);
  await expect(dts.nth(2).locator(".tvideos")).toHaveCount(0);
  expect(await tp.evaluate(() => document.querySelectorAll('iframe, img[src*="ytimg"], img[src*="youtube"]').length)).toBe(0);

  // Analoges Arbeitsblatt: je Video ein QR-Code zum Link auf youtube.com, rechts „Video auf YouTube (Google)“ und der Titel, darunter die
  // Adresse in Courier (anklickbar); am Ende der QR-Code zur Checkliste
  const CHECK_URL = "https://feibeitsblatt.janrickmer.de/#checkliste=" + code;
  const [adl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);   // Checkliste bestätigt: das PDF direkt
  await expect(tp.locator("#t-export-status")).toHaveText(/^Das analoge Arbeitsblatt \(\d+ KB\) wird heruntergeladen – mit der Checkliste, die Sie bestätigt haben\.$/, { timeout: 30_000 });
  const abuf = await readFile(await adl.path());
  if (process.env.ANALOG_PDF_OUT) { await mkdir(process.env.ANALOG_PDF_OUT, { recursive: true }); await writeFile(join(process.env.ANALOG_PDF_OUT, "7q-analog-videos.pdf"), abuf); }
  const ast = pdfStructure(abuf, 7);   // Info bleibt Objekt 7, Courier danach
  expect(ast.s).toContain("/Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding");
  const AP = analogPdfOf(abuf), atext = AP.lines.map((ls) => ls.join("\n")).join("\n");
  const qrs = AP.contents.flatMap((c, k) => pdfQrs(c).map((q) => ({ ...q, page: k })));
  expect(qrs.map((q) => q.text)).toEqual([...LINKS, CHECK_URL]);   // Blattreihenfolge, die Checkliste zuletzt
  for (const q of qrs) expect(q.side).toBeCloseTo(90, 1);
  const mono = AP.pieces.flat().filter((p) => p.font === "F5");
  expect(mono.map((p) => p.t)).toEqual(LINKS);   // nur die Adressen der Videos in Courier
  for (const [k, q] of qrs.slice(0, 3).entries()) {   // genau eine Zeile direkt unter dem QR-Code: die Adresse
    const under = AP.pieces[q.page].filter((p) => p.y < q.top - q.side && p.y > q.top - q.side - 20);
    expect(under.map((p) => [p.font, p.t])).toEqual([["F5", LINKS[k]]]);
    expect(under[0].x).toBeCloseTo(50, 1);
  }
  for (const u of LINKS) expect(ast.s.split(`/A << /S /URI /URI (${u}) >>`).length - 1, u).toBe(2);   // QR-Code und Adresse
  expect(atext.split("Video auf YouTube (Google)").length - 1).toBe(3);
  expect(AP.pieces.flat().filter((p) => p.t === "Video auf YouTube (Google)").map((p) => p.font)).toEqual(["F2", "F2", "F2"]);
  expect(atext).toContain(YT_TITLE);
  expect(atext).toContain("ab 1:30");
  expect(atext).toContain("ab 0:42");
  // Reihenfolge: Material → Videos → Namen der PDF-Dateien
  expect(atext.indexOf(MAT1)).toBeLessThan(atext.indexOf("Video auf YouTube (Google)"));
  expect(atext.indexOf("Video auf YouTube (Google)")).toBeLessThan(atext.indexOf("Material zum Herunterladen (nur digital): Anleitung.pdf"));
  expect(abuf.toString("latin1") + AP.all).not.toMatch(/youtube-nocookie|ytimg/);
  expect(AP.images).toHaveLength(0);   // kein Vorschaubild
  expect(atext).not.toMatch(/Chloroplasten|Gasaustausch|Du beachtest/);
  await expect(tp.locator("#tv-overview")).toBeVisible();

  // „Als Vorlage verwenden“: der Editor zeigt die Videos; nichts geändert → zurück ohne Rückfrage; gespeichert → neues Blatt mit denselben Videos
  const codes = [shown];
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(rows.nth(0).locator(".bvid-name")).toHaveText([YT_TITLE + " · " + LINKS[0] + TAB, LINKS[1] + TAB]);
  await expect(rows.nth(1).locator(".bvid a")).toHaveAttribute("href", LINKS[2]);
  await expect(rows.nth(2).locator(".bvid")).toHaveCount(0);
  await tp.click("#b-back");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await expect(tp.locator("#dlg.open")).toHaveCount(0);
  await tp.locator("#t-sheets-body tr", { hasText: shown }).click();
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(rows.nth(0).locator(".bvid")).toHaveCount(2);
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-img")).toHaveText("Die PDF-Datei ist gespeichert.", { timeout: 30_000 });
  await expect(tp.locator("#b-res-vid")).toBeHidden();
  codes.push((await tp.locator("#b-res-code").textContent()).trim());
  expect(await videosInD1(codes[1].replace("-", ""))).toEqual(STORED);
  await tp.click("#b-res-back");

  // Sicherung: Datensatz mit videos (nur bei Aufgaben mit Videos), sichtbar je Video eine Zeile mit dem Link; kein Anhang, kein Bild
  await tp.locator("#t-sheets-body tr", { hasText: shown }).click();
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  const [edl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-export")]);
  const pdf = await readFile(await edl.path()), rec = sheetRecordOf(pdf);
  expect(rec.v).toBe(1);
  expect(rec.tasks.map((x) => x.videos)).toEqual(STORED);
  expect(rec.tasks.map((x) => x.files.length)).toEqual([1, 0, 0]);
  const ps = pdf.toString("latin1");
  expect(ps.match(/\/FbBlob ?\(/g)).toHaveLength(1);   // nur die PDF-Datei – Videos sind reine Daten
  expect(ps).not.toMatch(/\/Subtype \/Image|youtube-nocookie|ytimg/);
  const shownTxt = pdfShownText(pdf);
  expect(shownTxt).toContain(`Video: ${YT_TITLE} – ${LINKS[0]}`);
  expect(shownTxt).toContain(`Video: ${LINKS[1]}`);
  expect(shownTxt).toContain(`Video: ${LINKS[2]}`);
  expect(shownTxt).toContain("Videos (als Links zu YouTube)");
  // Import: der Editor zeigt die Videos (ohne Hinweis); zurück ohne Rückfrage
  await tp.setInputFiles("#t-import-file", { name: "Blaetter.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#b-err")).toHaveText("");
  await expect(rows.nth(0).locator(".bvid-name")).toHaveText([YT_TITLE + " · " + LINKS[0] + TAB, LINKS[1] + TAB]);
  await expect(rows.nth(1).locator(".bvid a")).toHaveAttribute("href", LINKS[2]);
  await tp.click("#b-back");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await expect(tp.locator("#dlg.open")).toHaveCount(0);
  // manipulierter Datensatz (wie von einem PDF-Programm neu gespeichert): ein Eintrag mit ungültiger Kennung fällt weg – mit Hinweis
  const mod = JSON.parse(JSON.stringify(rec));
  mod.tasks[0].videos = [{ id: "../../x?a=", title: "Kaputt" }, ...rec.tasks[0].videos];
  const modJson = Buffer.from(JSON.stringify(mod), "utf8");
  const pdfMod = editStream(pdf, "/FbSheet 1", { data: () => deflateSync(modJson), dict: (d) => d.replace(/\/Size \d+/, "/Size " + modJson.length) });
  await tp.setInputFiles("#t-import-file", { name: "Blaetter-geaendert.pdf", mimeType: "application/pdf", buffer: pdfMod });
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#b-err")).toHaveText("Ein YouTube-Video aus der PDF-Datei ließ sich nicht übernehmen (ungültige Angaben oder mehr als 3 Videos je Aufgabe) und fehlt hier.");
  await expect(rows.nth(0).locator(".bvid-name")).toHaveText([YT_TITLE + " · " + LINKS[0] + TAB, LINKS[1] + TAB]);
  await expect(tp.locator("#tv-builder")).not.toContainText("Kaputt");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-img")).toHaveText("Die PDF-Datei ist gespeichert.", { timeout: 30_000 });
  codes.push((await tp.locator("#b-res-code").textContent()).trim());
  expect(new Set(codes).size).toBe(3);
  expect(await videosInD1(codes[2].replace("-", ""))).toEqual(STORED);
  await tp.click("#b-res-back");

  // aufräumen: alle drei Blätter löschen; die Lehrkraft-Seite hat YouTube nie angefragt
  for (const c of codes.reverse()) {
    await tp.locator("#t-sheets-body tr", { hasText: c }).click();
    await expect(tp.locator("#t-sel-code")).toHaveText(c);
    await tp.click("#t-del-sheet");
    await confirmDialog(tp, "Feibeitsblatt löschen?");
    await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
    await expect(tp.locator("#t-sheets-body tr", { hasText: c })).toHaveCount(0);
  }
  for (const c of codes) expect(await d1Query(`SELECT code FROM sheets WHERE code='${c.replace("-", "")}'`)).toEqual([]);
  expect(t.yt).toEqual([]);
  await closePage(t);
});

test("7l Tippzeiten und Ablauf-Kasten: Schüler:in tippt (langsam, auch Leerzeichen gemessen), fügt per Wortvorschlag ein und füllt eine Tabelle → Werte je Zeichen im Zwischenstand, auch nach Neuladen vor und nach dem KI-Feedback; nie an die KI; Erstversuch und Abgabe tragen sie verschlüsselt; der Kasten zeigt den aktuellen Schritt; 413 → einmal ohne Messung; Lehrkraft sieht Textmarker, Rot-Anteile (ab 50 % „hoch“, auch in der Gesamtzeile) beim Erstversuch, bei der Abgabe, ohne KI-Feedback und bei einem ausgeblendeten älteren Erstversuch (lang: Gelb und Grün zusammengefasst), Legende, Hinweis und „Färbung aus“ (auch nach einem Neubau der Details); Blatt nur mit Weltkarten ohne Tippzeiten-Kasten; per Strg+V eingefügter Text erscheint markiert (rote Schrift auf gelbem Textmarker, „% eingefügt“)", async ({ browser, request }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  // Schlüssel der Lehrkraft zum Entschlüsseln dessen, was der Browser sendet (wie die Lehrkraft-Seite, nur in Node)
  const teacher = JSON.parse((await d1Query("SELECT value FROM settings WHERE key='teacher'"))[0].value);
  const priv = await openPrivateKey((await deriveTeacherKeys(PW, teacher.kdf)).encKey, teacher.encPrivateKey);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Tippzeiten");
  await tp.fill("#bq-1", "Schreibe einen kurzen Satz.");
  await tp.fill("#bs-1", "- Ein Satz");
  await tp.fill("#bq-2", "Erkläre einen Begriff.");
  await tp.fill("#bs-2", "- Haus");
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "table");
  await tp.fill("#bc-2", "Begriff; Erklärung");
  await tp.fill("#br-2", "2");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await confirmChecklist(tp, { solution: false });
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const rowsOf = () => d1Query(`SELECT id, stage, attempt, envelope FROM submissions WHERE sheet_code='${code}' ORDER BY id`);

  /* ---------- Schüler:in 1 ---------- */
  const s = await openPage(browser);
  const { page } = s;
  const logTypes = () => page.evaluate(() => { window.__types = []; document.addEventListener("input", (e) => window.__types.push(e.inputType + ":" + (e.data || "").length), true); });
  await logTypes();
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "tim", nachname: "ti", geb: "--01-02", klasse: "7a" });
  // Ablauf-Kasten: fünf Schritte, der erste aktuell (fett, aria-current), zwischen Kopf und Aufgaben im Fluss des Blattes
  const steps = page.locator("#ed-steps-list li"), cur = page.locator("#ed-steps-list li.cur");
  await expect(page.locator("#ed-steps-h")).toHaveText("So gehst du vor");
  await expect(steps).toHaveText(STEPS_AI);
  await expect(steps.nth(0)).toHaveAttribute("aria-current", "step");
  await expect(page.locator("#ed-steps-list li[aria-current]")).toHaveCount(1);
  await expect(page.locator("#a-1")).toBeFocused();
  expect(await page.evaluate(() => {
    const e = document.getElementById("ed-steps");
    return { pos: getComputedStyle(e).position, prev: e.previousElementSibling.className, next: e.nextElementSibling.id,
      weight: getComputedStyle(document.querySelector("#ed-steps-list li.cur")).fontWeight, top: document.getElementById("paperwrap").scrollTop };
  })).toEqual({ pos: "static", prev: "sheet-head", next: "tasks", weight: "700", top: 0 });   // beim Öffnen nicht weggescrollt
  const moved = await page.evaluate(() => {
    const w = document.getElementById("paperwrap"), e = document.getElementById("ed-steps"), y0 = e.getBoundingClientRect().top;
    w.scrollTop = 200; const d = w.scrollTop, y1 = e.getBoundingClientRect().top; w.scrollTop = 0;
    return { d, dy: y0 - y1 };
  });
  expect(moved.d).toBeGreaterThan(0);
  expect(moved.dy).toBeCloseTo(moved.d, 0);   // scrollt mit dem Blatt (weder sticky noch fixed)

  // Tippen mit Pausen (grün), ein Wortvorschlag in einem Zug (erstes Zeichen gemessen, der Rest 0 ms = rot), Tabelle
  await page.click("#a-1");
  await page.keyboard.type("Ich tippe ", { delay: 120 });
  await page.waitForTimeout(150);
  await page.keyboard.insertText("Wortvorschlag");
  await page.waitForTimeout(150);   // Leerzeichen werden gemessen (seit dem 02.12.2026) – das nach dem Wortvorschlag mit Pause (grün)
  await page.keyboard.type(" ja", { delay: 120 });
  const cells = page.locator("#a-2 textarea.tcell:not(.measure)");
  await cells.nth(0).click(); await page.waitForTimeout(150);
  await page.keyboard.type("Haus", { delay: 120 });
  await cells.nth(1).click(); await page.waitForTimeout(150);
  await page.keyboard.insertText("Gebäude");
  const types = await page.evaluate(() => window.__types);
  expect(types).toContain("insertText:13");   // so lässt sich ein Fehlschlag deuten (Eingabeart und Länge je Ereignis)
  expect(types).toContain("insertText:7");
  const A1 = "Ich tippe Wortvorschlag ja", A1b = A1 + " weiter", A1c = A1b + " Ende", A2 = "Begriff | Erklärung\nHaus | Gebäude";
  const rep = (v, n) => Array(n).fill(v), codesOf = (b) => Array.from(Buffer.from(b, "base64"));
  // Leerzeichen werden gemessen (seit dem 02.12.2026): hier mit Pause getippt → 71
  const EXP1 = [...rep(71, 11), ...rep(0, 12), 71, 71, 71], W = rep(71, 7), E = rep(71, 5);
  const EXP2 = [...rep(255, 20), 71, 71, 71, 71, 255, 255, 255, 71, ...rep(0, 6)];
  const draftOf = (pg) => pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")); return k ? JSON.parse(localStorage.getItem(k)) : null; });
  const draftWhen = async (pred, pg = page) => { await expect.poll(async () => { const d = await draftOf(pg); return !!d && pred(d); }, { timeout: 10_000 }).toBe(true); return draftOf(pg); };
  let d = await draftWhen((x) => x.answers[0] === A1 && x.answers[1] === A2);
  if (TT_KEEP) {
    expect(codesOf(d.typing.answers[0])).toEqual(EXP1);
    expect(codesOf(d.typing.answers[1])).toEqual(EXP2);   // Kopf, „ | “ und Zeilenumbruch ohne Messung (255)
    expect(d.typing.first).toBeNull();
    // Neuladen: die Werte bleiben (eingefroren), ein neues Zeichen dahinter gilt als Pause
    await page.reload();
    await logTypes();
    await page.click("#resume-btn");
    await expect(page.locator("#screen-editor")).toHaveClass(/active/);
    await typeAt(page, "#a-1", " weiter", { delay: 120 });
    d = await draftWhen((x) => x.answers[0] === A1b);
    expect(codesOf(d.typing.answers[0])).toEqual([...EXP1, ...W]);
    expect(codesOf(d.typing.answers[1])).toEqual(EXP2);
  } else {   // Schalter aus: nur im Arbeitsspeicher – nach Neuladen wäre der Text „ohne Messung“, deshalb hier ohne Neuladen
    expect(d.typing).toBeUndefined();
    await typeAt(page, "#a-1", " weiter", { delay: 120 });
  }

  // KI-Feedback: während die Anfrage läuft, ist Schritt 2 aktuell, danach Schritt 3; an die KI gehen nur die Texte
  let releaseFb; const fbHeld = new Promise((r) => { releaseFb = r; });
  await page.route("**/api/feedback", async (route) => { await fbHeld; await route.continue(); });
  await page.click("#fb-btn");
  await confirmDialog(page, "KI-Feedback anfordern?");
  await expect(cur).toHaveText(STEPS_AI[1]);
  await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
  releaseFb();
  await expect(page.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await page.unroute("**/api/feedback");
  await expect(cur).toHaveText(STEPS_AI[2]);
  await expect(page.locator("#ed-steps-list li[aria-current]")).toHaveCount(1);
  const fb1 = await s.calls((e) => e.path === "/api/feedback");
  expect(fb1).toHaveLength(1);
  expect(Object.keys(JSON.parse(fb1[0].reqBody)).sort()).toEqual(["answers", "code", "only", "recipients", "sv", "tries", "v"]);
  expect(JSON.parse(fb1[0].reqBody).answers).toEqual([A1b, A2]);
  expect(fb1[0].reqBody).not.toContain("typing");

  // Erstversuch (im Hintergrund gesendet): erst seine Zeile in D1 abwarten, dann den gespeicherten Umschlag entschlüsseln – derselbe
  // Inhalt wie gesendet; Tippzeiten der ersten Fassung, final null
  const sealed = async (stage) => {
    const c = (await s.calls((e) => e.path === "/api/submit" && e.status === 200)).map((e) => JSON.parse(e.reqBody)).filter((b) => b.stage === stage);
    return c.length ? openEnvelope(priv, c.at(-1).envelope) : null;
  };
  await expect.poll(async () => (await rowsOf()).map((x) => x.stage), { timeout: 30_000 }).toEqual(["first"]);
  const [row1] = await rowsOf();
  expect(Object.keys(JSON.parse(row1.envelope)).sort()).toEqual(["ct", "ek", "iv", "v"]);   // beim Server nur der Umschlag
  const first = await openEnvelope(priv, JSON.parse(row1.envelope));
  await expect.poll(async () => !!(await sealed("first")), { timeout: 30_000 }).toBe(true);
  expect(await sealed("first")).toEqual(first);
  expect(first.stage).toBe("first");
  expect(first.answers).toEqual([{ first: A1b, final: null }, { first: A2, final: null }]);
  expect(first.typing.v).toBe(1);
  expect(first.typing.answers.map((a) => a.final)).toEqual([null, null]);
  expect(codesOf(first.typing.answers[0].first)).toEqual([...EXP1, ...W]);
  expect(codesOf(first.typing.answers[1].first)).toEqual(EXP2);
  // die Lehrkraft sieht den Erstversuch: nur die erste Fassung mit ihrem Rot-Anteil (zweite Spalte „noch nicht überarbeitet“)
  const ZERO = "Fast alle roten Zeichen kamen zusammen mit anderen in einem Zug (z. B. Wortvorschlag, Wischen, Autokorrektur, Diktat oder ein übernommener Korrekturvorschlag des Browsers).";
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Erstversuch ohne Überarbeitung");
  await expect(tp.locator("#t-tt")).toBeVisible();
  await tp.locator("#t-subs-body tr.main").first().click();
  const detF = tp.locator("#t-subs-body tr.details:visible"), dtF = (k) => detF.locator(".dtask").nth(k);
  await expect(detF.locator(".dtt-sum")).toHaveText("Tippzeiten – Rot-Anteil über alle Aufgaben: erste Fassung 45 % (von 40 Zeichen)");
  await expect(dtF(0).locator("table.cmp tbody td")).toHaveText([A1b, "(noch nicht überarbeitet)"]);
  await expect(dtF(0).locator("table.cmp tbody td").first().locator(".tt-r")).toHaveText(["ortvorschlag"]);
  await expect(dtF(0).locator(".dtt")).toHaveText("Tippzeiten – Rot-Anteil: erste Eingabe 41 % (von 29 Zeichen)");
  await expect(dtF(1).locator(".dtt")).toHaveText("Tippzeiten – Rot-Anteil: erste Eingabe 55 % (von 11 Zeichen) – hoch. " + ZERO);
  await expect(dtF(1).locator(".dtt .tt-high")).toHaveText(["erste Eingabe 55 % (von 11 Zeichen) – hoch"]);
  if (TT_KEEP) {
    // Neuladen nach dem KI-Feedback: die erste Fassung behält ihre Werte (Abgabe nach „Weiterschreiben“)
    d = await draftWhen((x) => x.firstSent === true && Array.isArray(x.typing && x.typing.first));
    expect(d.typing.first).toEqual(first.typing.answers.map((a) => a.first));
    await page.reload();
    await page.click("#resume-btn");
    await expect(page.locator("#screen-editor")).toHaveClass(/active/);
    await expect(cur).toHaveText(STEPS_AI[2]);
    await typeAt(page, "#a-1", " Ende", { delay: 120 });
    d = await draftWhen((x) => x.answers[0] === A1c);
    expect(d.typing.first).toEqual(first.typing.answers.map((a) => a.first));
  } else await typeAt(page, "#a-1", " Ende", { delay: 120 });

  // Abgabe: während des Sendens ist „Abgeben“ der aktuelle Schritt; der Erstversuch geht ungehindert durch
  let releaseSub; const subHeld = new Promise((r) => { releaseSub = r; });
  await page.route("**/api/submit", async (route) => { if (JSON.parse(route.request().postData() || "{}").stage === "final") await subHeld; await route.continue(); });
  await page.click("#submit-btn");
  await confirmDialog(page, "Jetzt abgeben?");
  await expect(cur).toHaveText("Abgeben");
  await expect(steps.nth(3)).toHaveAttribute("aria-current", "step");
  await expect(page.locator("#ed-steps-list li[aria-current]")).toHaveCount(1);
  releaseSub();
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#ed-steps-list li")).toHaveCount(0);   // Schreibfläche geleert (gemeinsam genutzte Geräte)
  // die Abgabe ersetzt den Erstversuch (gleiche Kennung, dieselbe Zeile); gespeichert ist genau das Gesendete
  const rows2 = await rowsOf();
  expect(rows2.map((x) => [x.id, x.stage, x.attempt])).toEqual([[row1.id, "final", row1.attempt]]);
  const fin = await sealed("final");
  expect(await openEnvelope(priv, JSON.parse(rows2[0].envelope))).toEqual(fin);
  expect(fin.answers).toEqual([{ first: A1b, final: A1c }, { first: A2, final: A2 }]);
  expect(fin.answers.every((a) => typeof a.first === "string" && typeof a.final === "string")).toBe(true);
  expect(fin.typing.v).toBe(1);
  expect(fin.typing.answers[0].first).toBe(first.typing.answers[0].first);
  expect(codesOf(fin.typing.answers[0].final)).toEqual([...EXP1, ...W, ...E]);
  expect(fin.typing.answers[1].first).toBe("=");   // Tabelle unverändert: gleiche Werte, gleicher Text
  expect(codesOf(fin.typing.answers[1].final)).toEqual(EXP2);
  // nach der Abgabe geht nichts mehr an die KI; die Bestätigungsseite holt nur die Lösungen der Lehrkraft (Kennung und Eingang, nie Tippzeiten)
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  expect((await s.calls((e) => e.path === "/api/feedback")).length).toBe(1);
  const solReq = (await s.calls((e) => e.path === "/api/solution"))[0];
  expect(Object.keys(JSON.parse(solReq.reqBody)).sort()).toEqual(["attempt", "code", "receivedAt"]);
  const [row3] = await subRowsOf(code, row1.attempt);
  expect(row3.id).toBe(row1.id);
  expect(await openEnvelope(priv, JSON.parse(row3.envelope))).toEqual(fin);   // unverändert, samt Tippzeiten – nichts wird nachgereicht
  expect(row3.final_env).toBeNull();
  expect(await fb2Posts(s)).toEqual([]);
  expect((await s.calls((e) => e.path === "/api/submit")).map((e) => JSON.parse(e.reqBody).stage).filter((x) => x !== "first")).toEqual(["final"]);
  // die Lösungs-PDF (aus dem Arbeitsspeicher der Bestätigungsseite) enthält Texte, nie Tippzeiten
  const [sdl] = await Promise.all([page.waitForEvent("download"), page.click("#done-pdf")]);
  const sol = await readFile(await sdl.path());
  expect(pdfShownText(sol)).toContain(A1c);
  for (const b of [fin.typing.answers[0].first, fin.typing.answers[0].final, fin.typing.answers[1].final]) expect(sol.toString("latin1")).not.toContain(b);
  expect(sol.toString("latin1")).not.toContain("typing");   // (der Titel des Blattes heißt „Tippzeiten“)
  await closePage(s);

  /* ---------- Schüler:in 2: der Server lehnt die erste Abgabe als zu groß ab → einmal dieselbe Nutzlast ohne Tippzeiten ---------- */
  const s2 = await openPage(browser);
  const p2 = s2.page, bodies = [];
  await p2.route("**/api/submit", async (route) => {
    bodies.push(route.request().postData());
    if (bodies.length === 1) return route.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ ok: false, code: "too_large", error: "Die Abgabe ist zu groß." }) });
    return route.continue();
  });
  await enterCode(p2, shown);
  await fillPerson(p2, { vorname: "uli", nachname: "ul", geb: "--03-04", klasse: "7a" });
  await typeAt(p2, "#a-1", "Kurz", { delay: 120 });
  // Neuladen (in beiden Stellungen des Schalters): mit TT_KEEP_IN_DRAFT behält „Kurz“ seine Werte, ohne gilt es danach als
  // „ohne Messung“ (255, nie rot) – neu Getipptes wird weiter gemessen
  const d2 = await draftWhen((x) => x.answers[0] === "Kurz", p2);
  if (TT_KEEP) expect(codesOf(d2.typing.answers[0])).toEqual([71, 71, 71, 71]);
  else {
    expect(d2.typing).toBeUndefined();
    // ein Stand aus der Zeit mit Schalter an (Tippzeiten im Zwischenstand) – nach dem Speichern beim Verlassen der Seite nachgestellt
    await p2.evaluate(() => window.addEventListener("beforeunload", () => {
      const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")), d = JSON.parse(localStorage.getItem(k));
      d.typing = { v: 1, answers: ["R0dHRw==", ""], first: null }; localStorage.setItem(k, JSON.stringify(d)); sessionStorage.setItem("tt-t", String(d.t));
    }));
  }
  await p2.reload();
  if (!TT_KEEP) {   // … beim Laden der Seite sind die Tippzeiten weg, Text und Zeitpunkt bleiben (auch ohne „Weiterschreiben“)
    const d2b = await draftOf(p2);
    expect(d2b.typing).toBeUndefined();
    expect([d2b.answers, String(d2b.t)]).toEqual([["Kurz", ""], await p2.evaluate(() => sessionStorage.getItem("tt-t"))]);
  }
  await p2.click("#resume-btn");
  await expect(p2.locator("#screen-editor")).toHaveClass(/active/);
  await expect(p2.locator("#a-1")).toHaveValue("Kurz");
  await typeAt(p2, "#a-1", " da", { delay: 120 });
  await draftWhen((x) => x.answers[0] === "Kurz da", p2);
  await p2.click("#submit-btn");
  await confirmDialog(p2, "Ohne KI-Feedback abgeben?", true, { check: "none" });   // kein Kästchen (keine finale KI-Rückmeldung mehr)
  await expect(p2.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  expect(bodies).toHaveLength(2);
  const e1 = await openEnvelope(priv, JSON.parse(bodies[0]).envelope), e2 = await openEnvelope(priv, JSON.parse(bodies[1]).envelope);
  expect(e1.answers).toEqual([{ first: "Kurz da", final: "Kurz da" }, { first: "", final: "" }]);
  expect(e1.typing.answers.map((a) => a.first)).toEqual(["=", "="]);   // ohne KI-Feedback: erste = abgegebene Fassung
  expect(codesOf(e1.typing.answers[0].final)).toEqual([...(TT_KEEP ? [71, 71, 71, 71] : [255, 255, 255, 255]), 71, 71, 71]);   // das Leerzeichen gemessen
  expect(e1.typing.answers[1].final).toBe("");   // leere Tabelle: leerer Text, keine Werte
  expect(e2.typing).toEqual({ v: 1, omitted: "too_large" });
  const strip = (x) => { const y = { ...x }; delete y.typing; return y; };
  expect(strip(e2)).toEqual(strip(e1));
  await closePage(s2);

  /* ---------- Schüler:in 3: ohne KI-Feedback, ein Wort per Wortvorschlag → eine Fassung, Rot-Anteil hoch (auch über alle Aufgaben) ---------- */
  const s3 = await openPage(browser);
  const p3 = s3.page;
  await enterCode(p3, shown);
  await fillPerson(p3, { vorname: "vic", nachname: "vo", geb: "--05-06", klasse: "7a" });
  await p3.click("#a-1");
  await p3.keyboard.insertText("Vorschlag");
  await p3.click("#submit-btn");
  await confirmDialog(p3, "Ohne KI-Feedback abgeben?", true, { check: "none" });
  await expect(p3.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await closePage(s3);

  // ein älterer Erstversuch von Schüler:in 1 (z. B. auf einem anderen Gerät), sehr lang und im üblichen Tempo getippt: mehr Farbwechsel,
  // als die Ansicht zeigt → Gelb und Grün zusammengefasst (grün) mit Hinweis, nie „ohne Messung“
  const pub = (await (await request.get("/api/sheet/" + code)).json()).sheet.publicKey;
  const LONG = "ab".repeat(3100), nowIso = new Date().toISOString();
  const olderPayload = { v: 1, stage: "first", sheetCode: code, sheetTitle: "Tippzeiten", person: { vorname: "Tim", nachname: "Ti", geburtsdatum: "--01-02", klasse: "7a" },
    answers: [{ first: LONG, final: null }, { first: "", final: null }], feedback: [{ covered: ["Ein Satz"], missing: [] }, { covered: [], missing: ["Haus"] }],
    feedbackAt: nowIso, submittedAt: null,
    typing: { v: 1, answers: [{ first: Buffer.from(Array.from(LONG, (_, x) => (x % 2 ? 30 : 71))).toString("base64"), final: null }, { first: "", final: null }] } };
  expect((await request.post("/api/submit", { data: { code, stage: "first", attempt: "00112233445566aa", envelope: await makeEnvelope(pub, olderPayload) } })).status()).toBe(200);

  /* ---------- Lehrkraft: Textmarker, Rot-Anteile, Legende, Hinweis, „Färbung aus“ ---------- */
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-subs-sum")).toHaveText("3 Abgaben · 1 älterer Erstversuch von Schüler:innen, die inzwischen abgegeben haben, wird nicht angezeigt");
  await expect(tp.locator("#t-tt")).toBeVisible();
  await expect(tp.locator("#t-tt-legend")).toHaveText("Tippzeiten in den aufgeklappten Lösungen (je Zeichen der Abstand zum vorangehenden Zeichen), als Schriftfarbe: rot (unterstrichen) = höchstens 15 ms oder zusammen mit anderen Zeichen in einem Zug eingegeben (z. B. Wortvorschlag, Autokorrektur, Diktat, ein übernommener Korrekturvorschlag des Browsers) · gelb = über 15 bis 70 ms · grün = mehr als 70 ms oder erstes Zeichen · rot auf gelbem Textmarker = aus der Zwischenablage eingefügt. " +
    "Leerzeichen haben keine sichtbare Schrift und stehen deshalb als Textmarker in ihrer Farbe: rot (auch eingefügte), gelb, grün. Ohne Färbung = Text ohne Messung (" + (TT_KEEP ? "z. B. ältere Stände oder nach einem Widerspruch" : "z. B. ältere Stände, nach einem Widerspruch oder vor einem Neuladen der Seite geschrieben – der Zwischenstand speichert keine Tippzeiten") + "). " +
    "Den Rot-Anteil (eingefügte Zeichen zählen mit, Leerzeichen nicht) und den eingefügten Anteil nennen die Details unter jeder Aufgabe (Rot-Anteil ab 50 % mit „hoch“).");
  await expect(tp.locator("#t-tt-hint")).toHaveText("Die Färbung zeigt nur, wie schnell Zeichen eingegeben wurden und ob sie aus der Zwischenablage eingefügt wurden – nicht, wer sie verfasst hat. Einfügen ist erlaubt; eingefügt kann z. B. auch eigener Text aus Notizen oder aus einer anderen Aufgabe sein. In Lückentexten wird nichts gemessen. " +
    "Rot entsteht z. B. durch Wortvorschläge, Wischen, Autokorrektur oder Diktat der Tastatur, durch einen per Rechtsklick übernommenen Korrekturvorschlag des Browsers, durch sehr schnelles Tippen oder gedrückt gehaltene Tasten, und wer sich technisch auskennt, kann die Messung verändern. Nutzen Sie die Färbung " + TT_USE + ". Schüler:innen können der Messung widersprechen: Die Kurzfassung des Datenschutzhinweises nennt die Messung in einem Satz, im ausführlichen Hinweis („Alle Informationen zum Datenschutz“) steht im Abschnitt „" + TT_OBJ_HEAD + "“ der Schalter „" + TT_SWITCH + "“. Nach einem Widerspruch steht in den Details „ohne Messung (widersprochen)“ – das ist ihr Recht und kein Anlass für einen Verdacht. Bei Partner- und Gruppenarbeit wird nicht gemessen: Dort steht „ohne Messung (Live-Gruppenarbeit)“ bzw. „ohne Messung (Partner- oder Gruppenarbeit)“.");
  const off = tp.locator("#t-tt-off");
  await expect(off).toHaveAttribute("aria-pressed", "false");
  const mains = tp.locator("#t-subs-body tr.main");
  await expect(mains).toHaveCount(3);
  await expect(mains.nth(0).locator("td:not(.arrowcol)")).toHaveText(["Ti", "Tim", "02.01.", "7a"]);
  expect(await tp.locator("#t-subs-body").textContent()).not.toContain("%");   // der Rot-Anteil steht nie in der Liste
  await mains.nth(0).click();
  const det = tp.locator("#t-subs-body tr.details:visible");
  await expect(det.locator(".dtt-sum")).toHaveText("Tippzeiten – Rot-Anteil über alle Aufgaben: erste Fassung 45 % (von 40 Zeichen) · abgegebene Fassung 41 % (von 44 Zeichen)");
  const dt = (k) => det.locator(".dtask").nth(k);
  // Aufgabe 1: der Text der Zellen bleibt genau die Antwort; grün getippt, der Wortvorschlag rot (bis auf sein erstes Zeichen)
  const td1 = dt(0).locator("table.cmp tbody td");
  expect(await td1.nth(0).textContent()).toBe(A1b);
  expect(await td1.nth(1).textContent()).toBe(A1c);
  // Leerzeichen eigene Abschnitte (Textmarker in ihrer Farbe, hier grün: mit Pause getippt)
  await expect(td1.nth(0).locator(".tt-g")).toHaveText(["Ich", "tippe", "W", "ja", "weiter"]);
  await expect(td1.nth(1).locator(".tt-g")).toHaveText(["Ich", "tippe", "W", "ja", "weiter", "Ende"]);
  await expect(td1.nth(1).locator(".tt-sg")).toHaveCount(5);
  await expect(td1.nth(1).locator(".tt-r")).toHaveText(["ortvorschlag"]);
  await expect(dt(0).locator(".tt-p, .tt-sr, .tt-sy")).toHaveCount(0);
  await expect(dt(0).locator(".tt-y")).toHaveCount(0);
  await expect(dt(0).locator(".dtt")).toHaveText("Tippzeiten – Rot-Anteil: erste Eingabe 41 % (von 29 Zeichen) · nach dem KI-Feedback 36 % (von 33 Zeichen)");
  await expect(dt(0).locator(".dtt .tt-high")).toHaveCount(0);
  // Aufgabe 2 (Tabelle): je Zelle gefärbt, der Kopf nie; Rot-Anteil hoch – fast alles in einem Zug
  await expect(dt(1).locator("table.anstable td")).toHaveText(["Haus", "Gebäude", "Haus", "Gebäude"]);
  await expect(dt(1).locator("table.anstable td .tt-r")).toHaveText(["ebäude", "ebäude"]);
  await expect(dt(1).locator("table.anstable td .tt-g")).toHaveText(["Haus", "G", "Haus", "G"]);
  await expect(dt(1).locator("table.anstable th span")).toHaveCount(0);
  await expect(dt(1).locator(".dtt")).toHaveText("Tippzeiten – Rot-Anteil: erste Eingabe 55 % (von 11 Zeichen) – hoch · nach dem KI-Feedback 55 % (von 11 Zeichen) – hoch. " + ZERO);
  await expect(dt(1).locator(".dtt .tt-high")).toHaveText(["erste Eingabe 55 % (von 11 Zeichen) – hoch", "nach dem KI-Feedback 55 % (von 11 Zeichen) – hoch"]);
  expect(await dt(1).locator(".dtt .tt-high").first().evaluate((e) => getComputedStyle(e).color)).toBe(RED);
  // der ausgeblendete ältere Erstversuch: gemessen, aber zu viele Wechsel für die Anzeige → grün zusammengefasst, mit Hinweis
  const older = det.locator("details.dolder");
  await expect(older.locator("summary")).toHaveText("1 älterer Erstversuch dieser Person (in der Liste ausgeblendet)");
  await older.locator("summary").click();
  const olderBox = older.locator(".detbox.older");
  await expect(older.locator(".detbox.older > .dtt-sum")).toHaveText("Tippzeiten – Rot-Anteil über alle Aufgaben: erste Fassung 0 % (von 6.200 Zeichen)");
  await expect(olderBox.locator(".dtask").nth(0).locator(".dtt")).toHaveText("Tippzeiten – Rot-Anteil: erste Eingabe 0 % (von 6.200 Zeichen). Wegen der Länge sind Gelb und Grün in der Färbung zusammengefasst (beides grün).");
  await expect(olderBox.locator(".dtask").nth(0).locator("table.cmp tbody td").first().locator(".tt-g")).toHaveText([LONG]);
  await expect(olderBox.locator(".tt-y, .tt-r, .tt-p")).toHaveCount(0);
  await expect(olderBox.locator(".dtask").nth(1).locator(".dtt")).toHaveCount(0);   // leere Antwort: keine Zeile
  await older.locator("summary").click();
  const red = dt(0).locator(".tt-r").first();
  // Schriftfarbe (seit dem 02.12.2026; Textmarker nur für Leerzeichen und eingefügten Text); Rot nicht nur über die Farbe: unterstrichen
  const look = (loc) => loc.evaluate((e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor, c.textDecorationLine]; });
  const INK = await td1.nth(1).evaluate((e) => getComputedStyle(e).color);
  expect(await look(red)).toEqual(["rgb(179, 38, 30)", "rgba(0, 0, 0, 0)", "underline"]);
  expect(await look(td1.nth(1).locator(".tt-sg").first())).toEqual([INK, "rgb(205, 238, 198)", "none"]);
  // „Färbung aus“: gedrückt (sichtbar gefüllt), alle Details ohne Farben, der Text bleibt; die Legende bleibt farbig; übersteht Aktualisieren
  await off.click();
  await expect(off).toHaveAttribute("aria-pressed", "true");
  await expect(tp.locator("#t-subs")).toHaveClass(/\btt-off\b/);
  await tp.mouse.move(0, 0);   // ohne Hover; die Farbe geht mit einem Übergang über
  await expect(off).toHaveCSS("background-color", "rgb(34, 31, 26)");
  expect(await look(red)).toEqual([INK, "rgba(0, 0, 0, 0)", "none"]);
  expect(await look(td1.nth(1).locator(".tt-sg").first())).toEqual([INK, "rgba(0, 0, 0, 0)", "none"]);
  expect(await td1.nth(1).textContent()).toBe(A1c);
  expect(await tp.locator("#t-tt-legend .tt-r").evaluate((e) => getComputedStyle(e).color)).toBe("rgb(179, 38, 30)");
  expect(await tp.locator("#t-tt-legend .tt-p").evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor])).toEqual(["rgb(179, 38, 30)", "rgb(255, 240, 160)"]);
  // aufgeklappte Details werden neu gebaut (renderRetentionHint – hier über „Datenschutz und Löschfrist“ und zurück): auch dann ohne Farben
  const builtBefore = await dt(0).elementHandle();
  await tp.click("#t-privacy");
  await expect(tp.locator("#pv-days")).toBeEnabled();
  await tp.click("#pv-back");
  await expect(tp.locator("#t-subs")).toBeVisible();
  expect(await builtBefore.evaluate((e) => e.isConnected)).toBe(false);   // wirklich neu gebaut
  await expect(dt(0).locator(".dtt")).toHaveCount(1);
  expect(await look(dt(0).locator(".tt-r").first())).toEqual([INK, "rgba(0, 0, 0, 0)", "none"]);
  expect(await td1.nth(1).textContent()).toBe(A1c);
  await tp.click("#t-refresh");
  await expect(mains).toHaveCount(3);
  await expect(off).toHaveAttribute("aria-pressed", "true");
  await expect(tp.locator("#t-subs")).toHaveClass(/\btt-off\b/);
  await off.click();
  await expect(off).toHaveAttribute("aria-pressed", "false");
  await expect(tp.locator("#t-subs")).not.toHaveClass(/\btt-off\b/);
  // Schüler:in 2: Tippzeiten wegen der Größe weggelassen – ein Satz, keine Färbung
  await mains.nth(1).click();
  const det2 = tp.locator("#t-subs-body tr.details:visible").filter({ hasText: "Kurz da" });
  await expect(det2.locator(".dtt-sum")).toHaveText("Tippzeiten: nicht übermittelt – die Abgabe wäre sonst zu groß gewesen.");
  await expect(det2.locator(".dtt")).toHaveCount(0);
  await expect(det2.locator(".tt-r, .tt-y, .tt-g")).toHaveCount(0);
  expect(await det2.locator("table.cmp.one tbody td").first().textContent()).toBe("Kurz da");
  // Schüler:in 3 (ohne KI-Feedback): eine Spalte, eine Zeile ohne Bezeichnung; hoch – auch die Gesamtzeile rot und fett hervorgehoben
  await mains.nth(2).click();
  const det3 = tp.locator("#t-subs-body tr.details:visible").filter({ hasText: "Vorschlag" });
  await expect(det3.locator("table.cmp.one tbody td").first().locator(".tt-r")).toHaveText(["orschlag"]);
  await expect(det3.locator("table.cmp.one tbody td").first().locator(".tt-g")).toHaveText(["V"]);
  await expect(det3.locator(".dtask").nth(0).locator(".dtt")).toHaveText("Tippzeiten – Rot-Anteil: 89 % (von 9 Zeichen) – hoch. " + ZERO);
  await expect(det3.locator(".dtask").nth(1).locator(".dtt")).toHaveCount(0);
  await expect(det3.locator(".dtt-sum")).toHaveText("Tippzeiten – Rot-Anteil über alle Aufgaben: 89 % (von 9 Zeichen) – hoch. " + ZERO);
  const sumHigh = det3.locator(".dtt-sum .tt-high");
  await expect(sumHigh).toHaveText(["89 % (von 9 Zeichen) – hoch"]);
  expect(await sumHigh.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).fontWeight])).toEqual([RED, "700"]);
  // Blatt nur mit Weltkarten (hier per Antwort des Servers nachgestellt): dort wird nie gemessen – kein Tippzeiten-Kasten, keine Zeilen
  const sheetUrl = "**/api/teacher/sheets/" + code;
  const mapOnly = async (route) => {
    const res = await route.fetch(), j = await res.json();
    j.sheet.tasks = j.sheet.tasks.map((x) => ({ ...x, answer: { type: "map", map: "world", items: [{ id: "x", label: "X", countries: [{ id: "276", name: "Deutschland" }] }] } }));
    await route.fulfill({ response: res, json: j });
  };
  await tp.route(sheetUrl, mapOnly);
  await tp.locator("#t-sheets-body tr", { hasText: shown }).click();
  await expect(mains).toHaveCount(3);
  await expect(tp.locator("#t-subs-legend")).toBeVisible();
  await expect(tp.locator("#t-tt")).toBeHidden();
  await mains.nth(0).click();
  await expect(tp.locator("#t-subs-body tr.details:visible .dtask")).toHaveCount(2);
  await expect(tp.locator("#t-subs-body .dtt-sum, #t-subs-body .dtt, #t-subs-body .tt-r, #t-subs-body .tt-g")).toHaveCount(0);
  await tp.unroute(sheetUrl, mapOnly);
  await tp.locator("#t-sheets-body tr", { hasText: shown }).click();
  await expect(mains).toHaveCount(3);
  await expect(tp.locator("#t-tt")).toBeVisible();
  // … und bei den Schüler:innen: weder die Kurzfassung (kein TT_SHORT) noch der ausführliche Hinweis (kein Abschnitt zum Widerspruch,
  // kein Satz zu § 25 TDDDG für die Tippzeiten, kein Schalter) nennen die Messung
  const m = await openPage(browser);
  await m.page.route("**/api/sheet/" + code, async (route) => {
    const res = await route.fetch(), j = await res.json();
    j.sheet.tasks = j.sheet.tasks.map((x) => ({ ...x, answer: { type: "map", map: "world", items: [{ id: "x", label: "X", checks: [] }] } }));
    await route.fulfill({ response: res, json: j });
  });
  await enterCode(m.page, shown);
  await chooseSingle(m.page);
  await expect(m.page.locator("#p-privacy-short")).toContainText("Auch die Rechtschreibprüfung ist freiwillig.");
  await expect(m.page.locator("#p-privacy-short")).not.toHaveText(NO_TT);
  const mfull = m.page.locator("#p-privfull");
  await mfull.locator("summary").click();
  await expect(mfull.locator("h2.privh")).toHaveText(PRIV_HEADS.filter((x) => x !== TT_OBJ_HEAD));
  await expect(mfull).not.toContainText("Tippzeit");
  await expect(mfull).not.toContainText("Zugriff auf dein Gerät");
  await expect(mfull.locator("input")).toHaveCount(0);
  await closePage(m);

  /* ---------- Schüler:in 4: die Abgabe kommt erst ohne Tippzeit-Werte an (413); nichts wird nachgereicht, die Abgabe bleibt, wie sie
     angekommen ist ---------- */
  const ttHasValues = (t) => !!t && Array.isArray(t.answers) && t.answers.some((a) => [a.first, a.final].some((b) => typeof b === "string" && b.length > 1));
  const x4 = await openPage(browser), p4 = x4.page, bodies4 = [];
  await enterCode(p4, shown);
  await fillPerson(p4, { vorname: "via", nachname: "vi", geb: "--04-04", klasse: "7a" });
  await typeAt(p4, "#a-1", "Ein Satz von via", { delay: 30 });
  await p4.click("#fb-btn");
  expect(await confirmDialog(p4, "KI-Feedback zu Aufgabe 1 anfordern?")).toMatch(/^Aufgabe 2 geht diesmal nicht mit/);   // die Tabelle bleibt leer
  await expect(p4.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await typeAt(p4, "#a-1", " und mehr", { delay: 30 });
  await p4.route("**/api/submit", async (route) => {
    const b = JSON.parse(route.request().postData());
    if (b.stage !== "final") return route.continue();
    bodies4.push(b);
    if (bodies4.length === 1) return route.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ ok: false, code: "too_large", error: "Die Abgabe ist zu groß." }) });
    return route.continue();
  });
  await submit(p4);
  await p4.waitForTimeout(1000);
  expect(bodies4).toHaveLength(2);
  const [s4a, s4b] = await Promise.all(bodies4.map((b) => openEnvelope(priv, b.envelope)));
  expect(ttHasValues(s4a.typing)).toBe(true);
  expect(s4b.typing).toEqual({ v: 1, omitted: "too_large" });
  expect((await x4.calls((e) => e.path === "/api/feedback")).length).toBe(1);   // nur das KI-Feedback vor der Abgabe
  const rows4 = await subRowsOf(code, bodies4[0].attempt);
  expect(rows4.map((r) => r.stage)).toEqual(["final"]);
  expect(await openEnvelope(priv, JSON.parse(rows4[0].envelope))).toEqual(s4b);   // genau die angenommene Abgabe
  expect(rows4[0].final_env).toBeNull();
  expect(await fb2Posts(x4)).toEqual([]);
  await closePage(x4);

  /* ---------- Schüler:in 5: Einfügen ist erlaubt (seit dem 02.12.2026) – der eingefügte Satz erscheint bei der Lehrkraft markiert (rote
     Schrift auf gelbem Textmarker, Leerzeichen darin rot), ein danach mit Pause getipptes Leerzeichen grün; „% eingefügt“ im Rot-Anteil ---------- */
  const x5 = await openPage(browser, { clipboard: true }), p5 = x5.page;
  await enterCode(p5, shown);
  await fillPerson(p5, { vorname: "pia", nachname: "pa", geb: "--06-07", klasse: "7b" });
  const PASTED = "Das habe ich kopiert.", A5 = "Zitat: " + PASTED + " Gut";
  await p5.evaluate((c) => navigator.clipboard.writeText(c), PASTED);
  await typeAt(p5, "#a-1", "Zitat: ", { delay: 120 });
  await p5.keyboard.press("Control+V");
  await expect(p5.locator("#a-1")).toHaveValue("Zitat: " + PASTED);
  await expect(p5.locator("#pe-1")).toHaveText("");   // keine Meldung
  await p5.waitForTimeout(1500);   // langsam: das Leerzeichen danach misst den Abstand zum Einfügen (grün)
  await p5.keyboard.type(" Gut", { delay: 120 });
  await expect(p5.locator("#a-1")).toHaveValue(A5);
  await p5.click("#submit-btn");
  await confirmDialog(p5, "Ohne KI-Feedback abgeben?", true, { check: "none" });
  await expect(p5.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  const sub5 = (await x5.calls((e) => e.path === "/api/submit" && e.status === 200)).map((e) => JSON.parse(e.reqBody)).filter((b) => b.stage === "final");
  expect(sub5).toHaveLength(1);
  const fin5 = await openEnvelope(priv, sub5[0].envelope);
  expect(fin5.answers[0]).toEqual({ first: A5, final: A5 });
  // je UTF-16-Einheit: getippt mit Pause 71 (auch die Leerzeichen), eingefügt 254 (auch die Leerzeichen darin)
  expect(codesOf(fin5.typing.answers[0].final)).toEqual([...rep(71, 7), ...rep(254, PASTED.length), ...rep(71, 4)]);
  await closePage(x5);
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.locator("#t-subs-body tr.main").filter({ hasText: "Pia" }).click();
  const det5 = tp.locator("#t-subs-body tr.details:visible").filter({ hasText: "kopiert" });
  const td5 = det5.locator("table.cmp.one tbody td").first();
  expect(await td5.textContent()).toBe(A5);   // der Text der Zelle bleibt genau die Antwort
  await expect(td5.locator(".tt-p")).toHaveText(["Das", "habe", "ich", "kopiert."]);
  await expect(td5.locator(".tt-sr")).toHaveCount(3);   // Leerzeichen im eingefügten Text
  await expect(td5.locator(".tt-g")).toHaveText(["Zitat:", "Gut"]);
  await expect(td5.locator(".tt-sg")).toHaveCount(2);   // getippt mit Pause – auch das langsam getippte nach dem Einfügen
  expect(await td5.evaluate((e) => Array.from(e.querySelectorAll("span"), (x) => x.className + ":" + x.textContent))).toEqual(
    ["tt-g:Zitat:", "tt-sg: ", "tt-p:Das", "tt-sr: ", "tt-p:habe", "tt-sr: ", "tt-p:ich", "tt-sr: ", "tt-p:kopiert.", "tt-sg: ", "tt-g:Gut"]);
  await expect(td5.locator(".tt-r, .tt-y, .tt-sy")).toHaveCount(0);
  const look5 = (loc) => loc.evaluate((e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor, c.textDecorationLine]; });
  expect(await look5(td5.locator(".tt-p").first())).toEqual(["rgb(179, 38, 30)", "rgb(255, 240, 160)", "underline"]);
  expect((await look5(td5.locator(".tt-sr").first()))[1]).toBe("rgb(255, 196, 189)");
  // eingefügte Zeichen zählen als rot und dazu als eingefügt (18 von 27 Zeichen ohne Leerzeichen); getippt war nichts rot → kein Hinweis
  await expect(det5.locator(".dtask").nth(0).locator(".dtt")).toHaveText("Tippzeiten – Rot-Anteil: 67 % (von 27 Zeichen; 67 % eingefügt) – hoch");
  await expect(det5.locator(".dtask").nth(0).locator(".dtt")).toContainText("% eingefügt");
  await expect(det5.locator(".dtt-sum")).toHaveText("Tippzeiten – Rot-Anteil über alle Aufgaben: 67 % (von 27 Zeichen; 67 % eingefügt) – hoch");
  // aufräumen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("7m Widerspruch gegen die Tippzeit-Messung: Schalter im Datenschutzhinweis (Schreibbereich und Angaben-Bildschirm; bei Partner- und Gruppenarbeit gibt es ihn nicht – dort wird nie gemessen) → keine Tippzeiten mehr im Zwischenstand und in der Zwischenstand-PDF, ein schon gesendeter Erstversuch wird mit derselben Kennung ohne sie ersetzt (scheitert das, beim nächsten Öffnen; auch beim Öffnen über „Deine Angaben“), Zurücknehmen misst nur ab dann, auch während einer laufenden KI-Anfrage; gilt sofort im zweiten Tab (nach der Abgabe im ersten bleibt die Abgabe, wie sie ist – nichts wird nachgereicht, die finale Rückmeldung speichert der Server ohne Tippzeiten), bleibt beim Neuladen ohne Eingabe und beim Hochladen einer älteren Zwischenstand-PDF; während des Sendens abgelehnt; Abgabe trägt optOut, die Lehrkraft sieht „ohne Messung (widersprochen)“ – auch beim Erstversuch und beim ausgeblendeten älteren Erstversuch", async ({ browser }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  const teacher = JSON.parse((await d1Query("SELECT value FROM settings WHERE key='teacher'"))[0].value);
  const priv = await openPrivateKey((await deriveTeacherKeys(PW, teacher.kdf)).encKey, teacher.encPrivateKey);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Widerspruch");
  await tp.fill("#bq-1", "Schreibe einen kurzen Satz.");
  await tp.fill("#bs-1", "- Ein Satz");
  await tp.fill("#bq-2", "Erkläre einen Begriff.");
  await tp.fill("#bs-2", "- Haus");
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "table");
  await tp.fill("#bc-2", "Begriff; Erklärung");
  await tp.fill("#br-2", "2");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await confirmChecklist(tp, { solution: false });
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  // gespeicherte Einträge dieses Blattes, entschlüsselt wie auf der Lehrkraft-Seite
  const rows = async () => Promise.all((await d1Query(`SELECT id, stage, attempt, envelope FROM submissions WHERE sheet_code='${code}' ORDER BY id`))
    .map(async (r) => ({ id: r.id, stage: r.stage, attempt: r.attempt, p: await openEnvelope(priv, JSON.parse(r.envelope)) })));
  const rowsOf = async (vorname) => (await rows()).filter((x) => x.p.person.vorname === vorname);
  const draftOf = (pg) => pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")); return k ? JSON.parse(localStorage.getItem(k)) : null; });
  const draftWhen = async (pg, pred) => { await expect.poll(async () => { const d = await draftOf(pg); return !!d && pred(d); }, { timeout: 10_000 }).toBe(true); return draftOf(pg); };
  const codesOf = (b) => Array.from(Buffer.from(b, "base64"));
  // Wirkung und Geltungsbereich des Schalters (aria-describedby: zwei Absätze)
  const described = (sw) => sw.evaluate((e) => [e.id, e.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id).textContent)]);
  // Messungen in den Feldern (Textfeld und die vier Zellen der Tabelle): null = verworfen
  const ttStateOf = (pg) => pg.evaluate(() => [document.getElementById("a-1")._tt, Array.from(document.querySelectorAll("#a-2 textarea.tcell:not(.measure)"), (c) => c._tt)]);
  const NONE = [null, [null, null, null, null]];
  const ON = "Widerspruch eingetragen: Auf diesem Gerät misst diese Seite bei diesem Feibeitsblatt keine Tippzeiten mehr.";
  const OFF = "Widerspruch zurückgenommen: Ab jetzt misst diese Seite die Tippzeiten wieder.";
  const TAB = "Widerspruch eingetragen (in einem anderen Tab mit diesem Feibeitsblatt): Auf diesem Gerät misst diese Seite bei diesem Feibeitsblatt keine Tippzeiten mehr.";
  const LATE = "Deine Abgabe wird gerade gesendet – für sie gilt ein Widerspruch nicht mehr. Scheitert das Senden, kannst du den Haken danach setzen. " +
    "Nach der Abgabe lassen sich die Tippzeiten nur zusammen mit deiner ganzen Abgabe löschen – wende dich für einen Widerspruch dann an deine Lehrkraft oder an den Betreiber.";
  const LATE_OFF = "Deine Abgabe wird gerade gesendet – ohne Tippzeiten, wie du es eingetragen hast. Scheitert das Senden, kannst du den Haken danach entfernen.";
  const ORANGE_INK = "rgb(138, 69, 0)";   // --orange-ink: Ablehnung während des Sendens – keine Erfolgsfarbe
  // eine Anfrage anhalten, bis der Test sie freigibt (dann weiter zum Server bzw. abgebrochen)
  const hold = async (pg, path, how = "continue") => {
    let release; const held = new Promise((r) => { release = r; });
    await pg.route("**" + path, async (route) => { await held; await (how === "abort" ? route.abort() : route.continue()); });
    return () => release();
  };

  /* ---------- Schüler:in 1: KI-Feedback (Erstversuch mit Tippzeiten), dann Widerspruch im Schreibbereich ---------- */
  const s = await openPage(browser);
  const { page } = s, warns = [];
  page.on("console", (m) => { if (m.type() === "warning" && m.text().startsWith("Feibeitsblatt")) warns.push(m.text()); });
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "wil", nachname: "wi", geb: "--07-08", klasse: "7a" });
  await typeAt(page, "#a-1", "Ich tippe", { delay: 120 });
  const cells = page.locator("#a-2 textarea.tcell:not(.measure)");
  await cells.nth(0).click();
  await page.keyboard.type("Haus", { delay: 120 });
  const A2 = "Begriff | Erklärung\nHaus |";
  let d = await draftWhen(page, (x) => x.answers[0] === "Ich tippe" && x.answers[1] === A2);
  if (TT_KEEP) expect(codesOf(d.typing.answers[0])).toEqual(Array(9).fill(71));   // auch das Leerzeichen gemessen (seit dem 02.12.2026)
  await requestFeedback(page);
  await expect.poll(async () => (await rows()).map((x) => x.stage), { timeout: 30_000 }).toEqual(["first"]);
  const [r1] = await rows();
  expect(r1.p.answers).toEqual([{ first: "Ich tippe", final: null }, { first: A2, final: null }]);
  expect(codesOf(r1.p.typing.answers[0].first)).toEqual(Array(9).fill(71));   // auch das Leerzeichen gemessen (seit dem 02.12.2026)
  d = await draftWhen(page, (x) => x.firstSent === true);
  if (TT_KEEP) expect(d.typing.first.map((b) => Buffer.from(b, "base64").length)).toEqual(["Ich tippe".length, A2.length]);

  // der Schalter steht im ausführlichen Hinweis unter den Aufgaben („du“), per Tastatur bedienbar; das Ersetzen scheitert erst
  let aborted = 0;
  await page.route("**/api/submit", (route) => { aborted++; return route.abort(); });
  const ed = page.locator("#privfull-ed");
  await ed.locator("summary").click();
  const sw = ed.getByRole("checkbox", { name: TT_SWITCH });
  await expect(sw).not.toBeChecked();
  expect(await described(sw)).toEqual(["privfull-ed-d-ttoff", [TT_EFFECT, TT_SCOPE]]);
  await sw.focus();
  await page.keyboard.press("Space");
  await expect(sw).toBeChecked();
  await expect(sw).toBeFocused();
  await expect(ed.locator(".ttopt-st")).toHaveText(ON);
  await expect(ed.locator(".ttopt-st")).toHaveAttribute("role", "status");
  // sofort gespeichert: keine Tippzeiten mehr, der Widerspruch und das noch fällige Ersetzen gemerkt
  d = await draftWhen(page, (x) => x.ttOptOut === true && x.ttResend === true);
  expect(d.typing).toBeUndefined();
  expect(await ttStateOf(page)).toEqual(NONE);   // Messungen in den Feldern verworfen
  await expect.poll(() => aborted, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => warns.length).toBe(1);
  expect(warns[0]).toBe("Feibeitsblatt: Erstversuch ohne Tippzeiten noch nicht ersetzt – wird beim nächsten Öffnen nachgeholt.");   // leise, ohne Inhalte
  expect((await rows())[0].p.typing.answers).toBeTruthy();   // noch der alte Eintrag
  await page.unroute("**/api/submit");
  // ohne Messung weitergeschrieben: nichts gemessen, nichts gespeichert
  await typeAt(page, "#a-1", " neu", { delay: 120 });
  d = await draftWhen(page, (x) => x.answers[0] === "Ich tippe neu");
  expect(d.typing).toBeUndefined();
  expect(await ttStateOf(page)).toEqual(NONE);
  // die Zwischenstand-PDF merkt sich den Widerspruch (und das noch fällige Ersetzen) – ohne Tippzeiten
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ed-pdf")]);
  const pdf = await readFile(await dl.path());
  const i0 = pdf.indexOf("/FbDraft 1"), d0 = pdf.indexOf("stream\n", i0) + 7, d1 = pdf.indexOf("\nendstream", d0);
  const rec = JSON.parse(pdf.subarray(d0, d1).toString("utf8"));
  expect([rec.ttOptOut, rec.ttResend, rec.typing, rec.answers[0]]).toEqual([true, true, undefined, "Ich tippe neu"]);

  // Neuladen → „Weiterschreiben“: der Schalter zeigt den Widerspruch, das Ersetzen wird nachgeholt (dieselbe Zeile, dieselbe Kennung)
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect.poll(async () => (await rows())[0].p.typing, { timeout: 30_000 }).toEqual({ v: 1, optOut: true });
  const [r2] = await rows();
  expect([r2.id, r2.stage, r2.attempt]).toEqual([r1.id, "first", r1.attempt]);
  expect([r2.p.answers, r2.p.feedback, r2.p.person]).toEqual([r1.p.answers, r1.p.feedback, r1.p.person]);   // sonst derselbe Erstversuch
  d = await draftWhen(page, (x) => x.ttOptOut === true && !("ttResend" in x));
  await ed.locator("summary").click();
  await expect(sw).toBeChecked();
  await expect(ed.locator(".ttopt-st")).toHaveText("");
  // die Zwischenstand-PDF auf einem anderen Gerät hochgeladen: der Widerspruch gilt dort weiter (Schalter gesetzt, nichts gemessen)
  const o = await openPage(browser);
  await o.page.setInputFiles("#start-pdf-file", { name: "stand.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(o.page.locator("#screen-editor")).toHaveClass(/active/);
  await o.page.locator("#privfull-ed summary").click();
  await expect(o.page.locator("#privfull-ed").getByRole("checkbox", { name: TT_SWITCH })).toBeChecked();
  await typeAt(o.page, "#a-1", "!", { delay: 120 });
  const od = await draftWhen(o.page, (x) => x.answers[0] === "Ich tippe neu!" && !("ttResend" in x));   // das Ersetzen ist erledigt
  expect([od.ttOptOut, od.typing]).toEqual([true, undefined]);
  await closePage(o);
  expect((await rows())[0].p.typing).toEqual({ v: 1, optOut: true });

  // zurücknehmen: ab jetzt wird wieder gemessen – der vorhandene Text bleibt „ohne Messung“ (255), auch die erste Fassung
  await sw.click();
  await expect(sw).not.toBeChecked();
  await expect(ed.locator(".ttopt-st")).toHaveText(OFF);
  await typeAt(page, "#a-1", " ja", { delay: 120 });
  d = await draftWhen(page, (x) => x.answers[0] === "Ich tippe neu ja");
  expect(d.ttOptOut).toBeUndefined();
  if (TT_KEEP) {
    expect(codesOf(d.typing.answers[0])).toEqual([...Array(13).fill(255), 71, 71, 71]);
    expect(codesOf(d.typing.answers[1]).every((c) => c === 255)).toBe(true);
    expect(d.typing.first).toEqual([null, null]);
  }
  // … und wieder widersprechen; die Abgabe trägt dann nur den Widerspruch
  await sw.click();
  await expect(sw).toBeChecked();
  await expect(ed.locator(".ttopt-st")).toHaveText(ON);
  d = await draftWhen(page, (x) => x.ttOptOut === true);
  expect(d.typing).toBeUndefined();
  // während die Abgabe gesendet wird, wirkt der Schalter nicht (die Nutzlast ist gebaut): der Haken bleibt, die Meldung sagt warum
  const go1 = await hold(page, "/api/submit");
  await page.click("#submit-btn");
  await confirmDialog(page, "Jetzt abgeben?");
  await expect(page.locator("#submit-status")).toHaveText("Deine Abgabe wird verschlüsselt und gesendet …");
  await sw.click();
  await expect(sw).toBeChecked();
  await expect(ed.locator(".ttopt-st")).toHaveText(LATE_OFF);
  expect(await ed.locator(".ttopt-st").evaluate((e) => getComputedStyle(e).color)).toBe(ORANGE_INK);
  go1();
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await page.unroute("**/api/submit");
  await expect.poll(async () => (await rows()).map((x) => [x.id, x.stage]), { timeout: 30_000 }).toEqual([[r1.id, "final"]]);
  const fin = (await rows())[0].p;
  expect(fin.typing).toEqual({ v: 1, optOut: true });
  expect(fin.answers).toEqual([{ first: "Ich tippe", final: "Ich tippe neu ja" }, { first: A2, final: A2 }]);
  // an die KI gingen nie Tippzeiten (eine Anfrage: das KI-Feedback vor der Abgabe – danach geht nichts mehr an die KI)
  expect((await s.calls((e) => e.path === "/api/feedback")).length).toBe(1);
  for (const c of await s.calls((e) => e.path === "/api/feedback")) expect(c.reqBody).not.toMatch(/typing|ttOptOut|optOut/);
  // die Abgabe mit dem Widerspruch bleibt, wie sie ist (nach der Abgabe geht nichts mehr an die KI, nichts wird nachgereicht)
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  const [rowW] = await subRowsOf(code, r1.attempt);
  expect(await openEnvelope(priv, JSON.parse(rowW.envelope))).toEqual(fin);
  expect(rowW.final_env).toBeNull();
  expect(await fb2Posts(s)).toEqual([]);
  await closePage(s);

  /* ---------- Schüler:in 2, Gerät 1: Erstversuch mit Tippzeiten → neu über „Deine Angaben“ geöffnet, Haken schon dort ---------- */
  const Z = { vorname: "zwe", nachname: "zw", geb: "--09-10", klasse: "7a" };
  const z = await openPage(browser);
  const zp = z.page;
  await enterCode(zp, shown);
  await fillPerson(zp, Z);
  await typeAt(zp, "#a-1", "Zwei", { delay: 120 });
  await zp.click("#fb-btn");
  await confirmDialog(zp, "KI-Feedback zu Aufgabe 1 anfordern?");   // Aufgabe 2 bleibt leer (geht nicht mit)
  await expect(zp.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await rowsOf("Zwe")).length, { timeout: 30_000 }).toBe(1);
  const [z1] = await rowsOf("Zwe");
  expect(codesOf(z1.p.typing.answers[0].first)).toEqual([71, 71, 71, 71]);
  await draftWhen(zp, (x) => x.firstSent === true);
  await zp.reload();
  await enterCode(zp, shown);
  await chooseSingle(zp);
  await zp.fill("#p-vorname", Z.vorname);
  await zp.fill("#p-nachname", Z.nachname);
  await zp.fill("#p-gtag", "10");
  await zp.fill("#p-gmonat", "9");
  await zp.fill("#p-klasse", Z.klasse);
  const zpf = zp.locator("#p-privfull");
  await zpf.locator("summary").click();
  const zsw = zpf.getByRole("checkbox", { name: TT_SWITCH });
  expect(await described(zsw)).toEqual(["p-privfull-ttoff", [TT_EFFECT, TT_SCOPE]]);
  await zsw.check();
  await expect(zpf.locator(".ttopt-st")).toHaveText(ON);
  await zp.click("#p-btn");
  await expect(zp.locator("#screen-editor")).toHaveClass(/active/);
  await expect(zp.locator("#a-1")).toHaveValue("Zwei");
  // sofort: Zwischenstand ohne Tippzeiten (auch die der ersten Fassung), derselbe Erstversuch (Zeile, Kennung) ohne sie ersetzt
  d = await draftWhen(zp, (x) => x.ttOptOut === true);
  expect(d.typing).toBeUndefined();
  expect(await ttStateOf(zp)).toEqual(NONE);
  await expect.poll(async () => (await rowsOf("Zwe")).map((x) => [x.id, x.stage, x.attempt, x.p.typing]), { timeout: 30_000 })
    .toEqual([[z1.id, "first", z1.attempt, { v: 1, optOut: true }]]);
  expect((await rowsOf("Zwe"))[0].p.answers).toEqual(z1.p.answers);
  await draftWhen(zp, (x) => x.ttOptOut === true && !("ttResend" in x));
  await closePage(z);

  /* ---------- Schüler:in 2, Gerät 2 (andere Kennung, kein Widerspruch): Schalter während des Sendens, zweiter Tab ---------- */
  const z2 = await openPage(browser);
  const za = z2.page;
  await enterCode(za, shown);
  await fillPerson(za, Z);
  const zed = za.locator("#privfull-ed");
  await zed.locator("summary").click();
  const zsa = zed.getByRole("checkbox", { name: TT_SWITCH });
  await expect(zsa).not.toBeChecked();   // der Widerspruch steht im Zwischenstand von Gerät 1, nicht beim Server
  await typeAt(za, "#a-1", "Drei", { delay: 120 });
  await draftWhen(za, (x) => x.answers[0] === "Drei");
  // Abgabe wird gesendet (angehalten): Haken springt zurück, Meldung ohne Erfolgsfarbe; das Senden scheitert → Meldung weg, Schalter wirkt
  const go2 = await hold(za, "/api/submit", "abort");
  await za.click("#submit-btn");
  await confirmDialog(za, "Ohne KI-Feedback abgeben?");
  await expect(za.locator("#submit-status")).toHaveText("Deine Abgabe wird verschlüsselt und gesendet …");
  await zsa.click();
  await expect(zsa).not.toBeChecked();
  const zst = zed.locator(".ttopt-st");
  await expect(zst).toHaveText(LATE);
  expect(await zst.evaluate((e) => getComputedStyle(e).color)).toBe(ORANGE_INK);
  go2();
  await expect(za.locator("#submit-status")).toContainText("Deine Antworten sind noch da");
  await expect(zst).toHaveText("");
  await za.unroute("**/api/submit");
  expect(await rowsOf("Zwe")).toHaveLength(1);   // nichts angekommen
  // zweiter Tab mit demselben Stand (gleicher Speicher): ein Widerspruch im ersten gilt sofort auch dort
  const zb = await z2.context.newPage();
  const zbErrors = [];
  zb.on("pageerror", (e) => zbErrors.push(String(e)));
  await zb.goto("/");
  await zb.click("#resume-btn");
  await expect(zb.locator("#screen-editor")).toHaveClass(/active/);
  await expect(zb.locator("#a-1")).toHaveValue("Drei");
  await zsa.click();
  await expect(zsa).toBeChecked();
  await expect(zst).toHaveText(ON);
  await expect(zst).not.toHaveClass(/late/);
  await zb.locator("#privfull-ed summary").click();
  const zsb = zb.locator("#privfull-ed").getByRole("checkbox", { name: TT_SWITCH });
  await expect(zsb).toBeChecked();
  await expect(zb.locator("#privfull-ed .ttopt-st")).toHaveText(TAB);
  expect(await ttStateOf(zb)).toEqual(NONE);
  await typeAt(zb, "#a-1", " B", { delay: 120 });
  d = await draftWhen(zb, (x) => x.answers[0] === "Drei B");
  expect([d.ttOptOut, d.typing]).toEqual([true, undefined]);   // der zweite Tab überschreibt den Widerspruch nicht
  await zb.click("#submit-btn");
  await confirmDialog(zb, "Ohne KI-Feedback abgeben?", true, { check: "none" });   // kein Kästchen (keine finale KI-Rückmeldung mehr)
  await expect(zb.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect.poll(async () => (await rowsOf("Zwe")).map((x) => x.stage), { timeout: 30_000 }).toEqual(["first", "final"]);
  const zf = (await rowsOf("Zwe"))[1];
  expect(zf.attempt).not.toBe(z1.attempt);   // anderes Gerät, andere Kennung: der Erstversuch von Gerät 1 bleibt (ausgeblendet)
  expect([zf.p.typing, zf.p.answers[0]]).toEqual([{ v: 1, optOut: true }, { first: "Drei B", final: "Drei B" }]);
  expect(zbErrors).toEqual([]);
  await closePage(z2);

  /* ---------- Schüler:in 3: Haken während einer laufenden KI-Anfrage an und wieder aus; ältere Zwischenstand-PDF hochgeladen ---------- */
  const v = await openPage(browser);
  const vp = v.page;
  await enterCode(vp, shown);
  await fillPerson(vp, { vorname: "vie", nachname: "vi", geb: "--11-12", klasse: "7a" });
  await typeAt(vp, "#a-1", "Vier", { delay: 120 });
  await draftWhen(vp, (x) => x.answers[0] === "Vier");
  const [dl4] = await Promise.all([vp.waitForEvent("download"), vp.click("#ed-pdf")]);   // vor dem Widerspruch gesichert (samt Tippzeiten)
  const pdf4 = await readFile(await dl4.path());
  const go4 = await hold(vp, "/api/feedback");
  await vp.click("#fb-btn");
  await confirmDialog(vp, "KI-Feedback zu Aufgabe 1 anfordern?");   // Aufgabe 2 bleibt leer (geht nicht mit)
  await expect(vp.locator("#fb-status")).toHaveText("Die KI prüft deine Antwort … das kann bis zu einer Minute dauern.");
  const ved = vp.locator("#privfull-ed");
  await ved.locator("summary").click();
  const vsw = ved.getByRole("checkbox", { name: TT_SWITCH });
  await vsw.click();
  await expect(vsw).toBeChecked();
  await vsw.click();
  await expect(vsw).not.toBeChecked();
  go4();
  await expect(vp.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await vp.unroute("**/api/feedback");
  // die vor dem Widerspruch gelesenen Werte gelten nicht mehr: erste Fassung ohne Messung (Zwischenstand und Erstversuch)
  d = await draftWhen(vp, (x) => x.firstSent === true);
  if (TT_KEEP) expect(d.typing.first).toEqual([null, null]);
  else expect(d.typing).toBeUndefined();
  await expect.poll(async () => (await rowsOf("Vie")).length, { timeout: 30_000 }).toBe(1);
  const [v1] = await rowsOf("Vie");
  expect(v1.p.typing).toEqual({ v: 1, answers: [{ first: null, final: null }, { first: null, final: null }] });
  // widersprechen (der Erstversuch wird ersetzt), dann auf diesem Gerät die ältere Zwischenstand-PDF hochladen und ihren Stand wählen
  await vsw.click();
  await expect(vsw).toBeChecked();
  await expect.poll(async () => (await rowsOf("Vie")).map((x) => [x.id, x.p.typing]), { timeout: 30_000 }).toEqual([[v1.id, { v: 1, optOut: true }]]);
  await draftWhen(vp, (x) => x.ttOptOut === true && !("ttResend" in x));
  await vp.reload();
  await vp.setInputFiles("#start-pdf-file", { name: "alt.pdf", mimeType: "application/pdf", buffer: pdf4 });
  await confirmDialog(vp, "Neuerer Zwischenstand auf diesem Gerät");   // „Stand aus der PDF-Datei“
  await expect(vp.locator("#screen-editor")).toHaveClass(/active/);
  await expect(vp.locator("#a-1")).toHaveValue("Vier");
  await ved.locator("summary").click();
  await expect(vsw).toBeChecked();   // ein Import nimmt den Widerspruch auf diesem Gerät nie zurück
  d = await draftWhen(vp, (x) => x.ttOptOut === true && x.answers[0] === "Vier");
  expect([d.typing, d.feedback]).toEqual([undefined, null]);
  expect(await ttStateOf(vp)).toEqual(NONE);
  await closePage(v);

  /* ---------- Gruppe: Partner- und Gruppenarbeit misst nie Tippzeiten – kein Satz, kein Abschnitt, kein Schalter (weder auf „Eure
   * Angaben“ noch im Schreibbereich); die Abgabe trägt statt Werten „ohne Messung (Live-Gruppenarbeit)“ ---------- */
  const g = await openPage(browser);
  const gp = g.page;
  await enterCode(gp, shown);
  await chooseGroupHost(gp);
  const pf = gp.locator("#p-privfull");
  await pf.locator("summary").click();
  await expect(pf.getByRole("checkbox")).toHaveCount(0);
  await expect(pf.locator(".ttoptbox, .ttopt")).toHaveCount(0);
  await expect(pf.locator("h2.privh")).toHaveText(PRIV_HEADS_GROUP);   // ohne „Widerspruch gegen die Tippzeit-Messung“
  expect(await pf.textContent()).not.toMatch(NO_TT_ANY);
  expect(await pf.textContent()).not.toMatch(/\b(du|dein\w*|dir|dich)\b/i);
  await pf.locator("summary").click();
  expect(await gp.locator("#p-privacy").textContent()).not.toMatch(NO_TT_ANY);   // (der Titel dieses Blattes enthält selbst das Wort „Widerspruch“)
  await fillGroup(gp, ["max mu", "li mu"], "7a");
  await gp.click("#p-btn");
  await expect(gp.locator("#screen-liveinfo")).toHaveClass(/active/, { timeout: 30_000 });
  await openGroupSheet(gp);
  await expect(gp.locator("#privfull-ed").getByRole("checkbox")).toHaveCount(0);
  expect(await gp.locator("#privfull-ed").textContent()).not.toMatch(NO_TT_ANY);
  expect(await gp.locator("#privacy").textContent()).not.toMatch(NO_TT);
  expect(await ttStateOf(gp)).toEqual(NONE);
  await typeAt(gp, "#a-1", "Wir", { delay: 120 });
  await gp.locator("#a-2 textarea.tcell:not(.measure)").nth(0).click();
  await gp.keyboard.type("Ort", { delay: 120 });
  expect(await ttStateOf(gp)).toEqual(NONE);   // in keinem Feld gemessen
  expect(await gp.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("feibeitsblatt:draft:")).length)).toBe(0);   // kein Zwischenstand auf dem Gerät
  await gp.click("#sheet-title");
  await expect(gp.locator("#save-state")).toHaveText("Live gespeichert");
  await gp.click("#submit-btn");
  await confirmDialog(gp, "Erst die Gruppe fragen", true, { then: "Ohne KI-Feedback abgeben?" });
  await confirmDialog(gp, "Ohne KI-Feedback abgeben?", true, { check: "none" });
  await expect(gp.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect.poll(async () => (await rows()).filter((x) => x.p.person.gruppe).length, { timeout: 30_000 }).toBe(1);
  const grp = (await rows()).find((x) => x.p.person.gruppe).p;
  expect([grp.person.gruppe, grp.typing]).toEqual([["MaxMu", "LiMu"], { v: 1, omitted: "live" }]);
  expect(grp.answers.map((x) => x.final).slice(0, 2)).toEqual(["Wir", "Begriff | Erklärung\nOrt |"]);
  await closePage(g);

  /* ---------- Lehrkraft: „ohne Messung (widersprochen)“ bei Abgaben, beim Erstversuch und beim ausgeblendeten älteren Erstversuch; bei der Gruppe „ohne Messung (Live-Gruppenarbeit)“ ---------- */
  await tp.click("#t-refresh");
  const mains = tp.locator("#t-subs-body tr.main");
  await expect(mains).toHaveCount(4);   // Wil, Zwe (Erstversuch von Gerät 1 ausgeblendet), Vie (Erstversuch), Gruppe
  await tp.click("#t-expand-all");
  const dets = tp.locator("#t-subs-body tr.details:visible");
  await expect(dets).toHaveCount(4);
  await expect(dets.locator(".detbox > .dtt-sum")).toHaveText([...Array(3).fill("Tippzeiten: ohne Messung (widersprochen)."), "Tippzeiten: ohne Messung (Live-Gruppenarbeit)."]);   // die Gruppe zuletzt: nie gemessen
  await expect(dets.locator(".dtt, .tt-r, .tt-y, .tt-g")).toHaveCount(0);
  const wil = dets.filter({ hasText: "Ich tippe neu ja" });
  expect(await wil.locator(".dtask").nth(0).locator("table.cmp tbody td").nth(1).textContent()).toBe("Ich tippe neu ja");
  const vie = dets.filter({ hasText: "Erstversuch ohne Überarbeitung – noch nicht abgegeben" });
  await expect(vie.locator(".detbox > .dtt-sum")).toHaveText("Tippzeiten: ohne Messung (widersprochen).");
  const older = dets.locator("details.dolder");
  await expect(older).toHaveCount(1);
  await expect(older.locator("summary")).toHaveText("1 älterer Erstversuch dieser Person (in der Liste ausgeblendet)");
  await older.locator("summary").click();
  await expect(older.locator(".detbox.older > .dtt-sum")).toHaveText("Tippzeiten: ohne Messung (widersprochen).");
  await expect(older.locator(".dtt, .tt-r, .tt-y, .tt-g")).toHaveCount(0);

  /* ---------- Schüler:in 5: zwei Tabs – der erste gibt ab, der zweite widerspricht danach, während die Bestätigungsseite noch die Lösungen holt ----------
   * Nach der Abgabe hält die Seite keine Tippzeiten mehr (TT_ACCESS „bis zur Abgabe“) und reicht nichts nach: Die Abgabe bleibt beim Server,
   * wie sie angekommen ist – mit ihren Tippzeit-Werten (bewusst, Entscheidung des Betreibers vom 08.11.2026: löschen lässt sich danach nur die
   * ganze Abgabe, TT_SWITCH_SCOPE). Der zweite Tab (eingefroren: storage-Ereignis verpasst) und der erste bleiben dabei ohne Fehler. */
  {
    const x = await openPage(browser), xa = x.page;
    await enterCode(xa, shown);
    await fillPerson(xa, { vorname: "fue", nachname: "fu", geb: "--02-03", klasse: "7a" });
    await typeAt(xa, "#a-1", "Fünf", { delay: 120 });
    await xa.click("#fb-btn");
    await confirmDialog(xa, "KI-Feedback zu Aufgabe 1 anfordern?");   // Aufgabe 2 bleibt leer (geht nicht mit)
    await expect(xa.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
    await draftWhen(xa, (y) => y.firstSent === true);
    await typeAt(xa, "#a-1", " und mehr", { delay: 120 });
    await draftWhen(xa, (y) => y.answers[0] === "Fünf und mehr");
    const xb = await x.context.newPage(), xbErrors = [];
    xb.on("pageerror", (e) => xbErrors.push(String(e)));
    await xb.goto("/");
    await xb.click("#resume-btn");
    await expect(xb.locator("#screen-editor")).toHaveClass(/active/);
    await expect(xb.locator("#a-1")).toHaveValue("Fünf und mehr");
    let release; const held = new Promise((r) => { release = r; });
    await xa.route("**/api/solution", async (route) => { await held; await route.continue(); });   // die Lösungen werden noch geholt
    await xa.click("#submit-btn");
    await confirmDialog(xa, "Jetzt abgeben?");
    await expect(xa.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
    const finalOf = async () => (await rowsOf("Fue")).find((r) => r.stage === "final");
    await expect.poll(async () => !!(await finalOf()), { timeout: 30_000 }).toBe(true);
    const fin5 = (await finalOf()).p;
    expect(fin5.typing.answers.some((a) => typeof a.final === "string" && a.final.length > 1)).toBe(true);   // die Abgabe trägt Tippzeit-Werte
    // der zweite Tab widerspricht (er zeigt noch den Schreibbereich)
    await xb.locator("#privfull-ed summary").click();
    const sb = xb.locator("#privfull-ed").getByRole("checkbox", { name: TT_SWITCH });
    await sb.click();
    await expect(sb).toBeChecked();
    await expect(xb.locator("#privfull-ed .ttopt-st")).toHaveText(ON);
    await draftWhen(xb, (y) => y.ttOptOut === true);
    release();
    await expect(xa.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
    await xa.waitForTimeout(1500);   // danach nichts mehr
    const rows5 = await rowsOf("Fue");
    expect(rows5.map((r) => r.stage)).toEqual(["final"]);
    expect(rows5[0].p).toEqual(fin5);   // unverändert – nichts nachgereicht, nichts ersetzt
    const [raw5] = await subRowsOf(code, rows5[0].attempt);
    expect(raw5.final_env).toBeNull();
    expect(await fb2Posts(x)).toEqual([]);
    expect(xbErrors).toEqual([]);
    await closePage(x);
  }
  // aufräumen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

/* ---------- Feibeitsblatt als Finale eines Escape-Rooms (Schnittstelle v1) ----------
 * Daten frei erfunden; confirm ist eine beliebige Ziffernfolge. Die Gegenseite (Hülle, Link-Kodierung, Überblick-PDF) baut
 * test/escape-fixture.mjs genau wie der Quelltext eines Escape-Rooms. */
const ESC_ROOM = { id: "test-escape", name: "FastFashion-Test" };
const ESC_STATIONS = [
  { label: "Station 1 · Was steckt im Preis?", attempts: 1, errors: [] },
  { label: "Station 2 · Feld oder Ölquelle?", attempts: 3, errors: [{ item: "Rohstoff für Polyester", wrong: "Baumwolle", right: "Erdöl", note: "Polyester ist ein Kunststoff." }, { item: "Wasserbedarf", right: "Wasser" }] },
  { label: "Station 3 · Nähen für die Welt", attempts: 2, errors: [{ item: "Lohnanteil am Preis", wrong: "10 %", right: "ca. 1 %" }] },
  { label: "Station 4 · Ware unter Verdacht", attempts: 1, errors: [] },
  { label: "Station 5 · Zweites Leben oder Müll?", attempts: 1, errors: [] },
  { label: "Station 6 · Was darf Kaya posten?", attempts: 1, errors: [] },
];
const escRec = (code, o = {}) => ({
  code, room: { ...ESC_ROOM, url: "https://escape.example/" },
  person: { vorname: "Maximilian", nachname: "Mustermann", geburtsdatum: "04.05.2010", klasse: "10b" },
  confirm: "31415926", word: "GLOBUS", completedAt: "2026-10-27T10:15:00.000Z", stations: ESC_STATIONS,
  notes: ESC_STATIONS.map((st, i) => ({ label: st.label, text: `Erläuterung zu Station ${i + 1}.\n\nGenaue Daten: −23,8 % gegenüber dem Vorjahr; ≈ 81 % Anteil.` })),
  resumes: [{ place: "nach Station 2", savedAt: "2026-10-26T09:00:00.000Z", loadedAt: "2026-10-27T08:00:00.000Z" }],
  ...o,
});
const escLink = (hull) => "/#escape=" + b64url(JSON.stringify(hull));
const ESCT = { code: "", shown: "", normalShown: "" };   // gemeinsamer Zustand von 7n und 7o
const ESC_START_MSG = "Dieses Feibeitsblatt gehört zum Escape-Room „FastFashion-Test“. Öffne es über den Arena-Tunnel am Ende des Escape-Rooms – oder lade deine Überblick-PDF unter „Zwischenstand-PDF hochladen“ hoch.";
const ESC_LINK_BAD = "Der Link aus dem Escape-Room ist unvollständig. Lade deine Überblick-PDF unter „Zwischenstand-PDF hochladen“ hoch.";
const ESC_PDF_BAD = "In dieser Überblick-PDF steckt kein vollständiger Datensatz aus dem Escape-Room. Lade genau die Datei hoch, die du im Escape-Room heruntergeladen hast – kein Screenshot und kein Ausdruck davon.";
const ESC_NOT_OPEN = "Dieses Escape-Room-Finale ist noch nicht freigeschaltet. Deine Lehrkraft sagt dir, wann es losgeht – dann kommst du über den Arena-Tunnel am Ende des Escape-Rooms hierher (mit der Zwischenstand-Datei des Escape-Rooms kommst du dorthin zurück).";
const ESC_NO_SHEET = "Zu diesem Escape-Room-Finale gibt es kein Feibeitsblatt (mehr). Bitte sag deiner Lehrkraft Bescheid.";
const ESC_WRONG = "Die Daten aus dem Escape-Room passen nicht zu diesem Feibeitsblatt. Bitte sag deiner Lehrkraft Bescheid.";
const ESC_NEED = "Dieser Zwischenstand gehört zu einem Escape-Room-Finale, enthält aber keine Daten aus dem Escape-Room. Lade deine Überblick-PDF unter „Zwischenstand-PDF hochladen“ hoch.";
const ESC_BACK = "Diese Seite hat deine Daten aus dem Escape-Room nicht gespeichert. Du kannst jederzeit über den Arena-Tunnel oder mit deiner Überblick-PDF zurückkommen.";
// per Link angekommen: der Link steht im Verlauf des Browsers (replaceState entfernt ihn nur aus der Adresszeile)
const ESC_BACK_LINK = "Diese Seite hat deine Daten aus dem Escape-Room nicht gespeichert. Der Link aus dem Escape-Room mit diesen Daten steht aber noch im Verlauf deines Browsers – " +
  "auf einem geteilten Gerät lösche ihn dort. Du kannst jederzeit über den Arena-Tunnel oder mit deiner Überblick-PDF zurückkommen.";
const ESC_UPDATED = "Die Daten aus dem Escape-Room „FastFashion-Test“ in deinem Zwischenstand wurden durch die gerade mitgebrachten ersetzt (Escape-Room abgeschlossen am 27.10.2026, 11:15 Uhr).";
const ESC_NOTE = "Du kommst aus dem Escape-Room „FastFashion-Test“ – deine Angaben sind schon eingetragen.";
const ESC_SHORT = "Aus dem Escape-Room „FastFashion-Test“ bleiben dein voller Name, dein Geburtsdatum und dein Bestätigungscode auf diesem Gerät – außer du sicherst deinen Zwischenstand online (dann liegen sie verschlüsselt mit darin); nur deine Ergebnisse dort gehen verschlüsselt an deine Lehrkraft.";
const ESC_EDITOR = "Aus dem Escape-Room „FastFashion-Test“ stehen dein voller Name, dein Geburtsdatum und dein Bestätigungscode nur in deinem Zwischenstand (auf diesem Gerät und – wenn du ihn online sicherst – verschlüsselt auf dem Server) und in PDF-Dateien, die du herunterlädst; " +
  "an deine Lehrkraft gehen davon nur deine Ergebnisse aus dem Escape-Room – verschlüsselt mit Erstversuch und Abgabe, nie an eine KI.";
const ESC_STEP_LAST = "Lösungen und Escape-Room-Überblick herunterladen " + STEP_LATE;
const DONE_PDF_ESC = "Lade dir deine Lösungen und deinen Escape-Room-Überblick herunter und speichere sie in deinen Unterlagen zu unserem Unterricht";
const ESC_FAILED = "Noch nicht abgegeben: Die Abgabe ist wegen eines technischen Fehlers fehlgeschlagen. Reiche diese Datei bitte per E-Mail bei " + OP.email + " ein.";
const personValues = (page) => page.evaluate(() => ["p-vorname", "p-nachname", "p-gtag", "p-gmonat", "p-klasse"].map((id) => document.getElementById(id).value));
const draftOfPage = (pg) => pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")); return k ? JSON.parse(localStorage.getItem(k)) : null; });
const embedPdf = (obj, marker = "/FbDraft 1") => {   // kleine PDF-Datei mit einem eingebetteten Datensatz (wie eine Zwischenstand-PDF)
  const j = Buffer.from(JSON.stringify(obj), "utf8");
  return Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /EmbeddedFile ${marker} /Length ${j.length} >>\nstream\n`, "latin1"), j, Buffer.from("\nendstream\nendobj\n%%EOF\n", "latin1")]);
};
// ESCAPE_PDF_OUT=<Ordner> npm run test:e2e speichert die PDF-Dateien aus 7n/7o und Bildschirmfotos der Ankunft lokal zum Ansehen
const ESC_OUT = process.env.ESCAPE_PDF_OUT || "";
const escSave = async (name, buf) => { if (ESC_OUT) { await mkdir(ESC_OUT, { recursive: true }); await writeFile(join(ESC_OUT, name), buf); } };
// Typ jedes Downloads mitschreiben (application/octet-stream: nur speichern, nie im Tab öffnen)
const blobSpy = () => {
  window.__blobTypes = [];
  const orig = URL.createObjectURL;
  URL.createObjectURL = function (b) { try { window.__blobTypes.push(b && b.type); } catch (e) { /* egal */ } return orig.apply(this, arguments); };
};
// heutiges Datum wie im Browser (playwright.config.mjs: timezoneId Europe/Berlin) – nicht in der Zeitzone des Rechners, sonst passt
// es zwischen Mitternacht in Berlin und Mitternacht UTC nicht zu den Dateinamen der Seite
const ymd = () => { const p = Object.fromEntries(new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };

test("7n Escape-Room-Finale (1): Lehrkraft legt das Blatt an (Name und Kennung geprüft, Überblick-PDF als Material abgelehnt) → Code-Eingabe gesperrt → Ankunft per Link (Laden, Hash-Wechsel, Netzfehler mit „Erneut versuchen“) und mit der Überblick-PDF (auch neu gespeichert und mit manipulierter Prüfsumme) → Angaben vorausgefüllt, Datenschutzhinweis mit den Daten aus dem Raum → Zwischenstand mit der Hülle, Neuladen, Zwischenstand-PDF → vorhandener Zwischenstand direkt; Fehlerfälle (nicht freigeschaltet, fremder Raum, kaputt, ohne Daten aus dem Raum, Hash im Schreibbereich, liegen gebliebene Ankunft; „Weiterschreiben“ bleibt erreichbar)", async ({ browser }) => {
  /* ---------- 1. Lehrkraft ---------- */
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");   // ein normales Blatt für den Wechsel aus einer liegen gebliebenen Ankunft (Schritt 7)
  await tp.fill("#b-title", "Normales Blatt");
  await tp.fill("#bq-1", "Schreibe einen Satz.");
  await tp.fill("#bs-1", "- Ein Satz");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  ESCT.normalShown = (await tp.locator("#b-res-code").textContent()).trim();
  await confirmChecklist(tp, { solution: false });   // KI-Feedback erst mit bestätigter Checkliste
  await tp.click("#b-res-back");
  await tp.click("#t-new");
  await tp.fill("#b-title", "Finale FastFashion");
  await tp.fill("#bq-1", "Fasse Kayas wichtigste Erkenntnis zusammen.");
  await tp.fill("#bs-1", "- Kaya\n- Preis");
  await tp.fill("#bq-2", "Begründe deine Meinung.");
  await tp.fill("#bs-2", "- Meinung");
  await expect(tp.locator("#b-esc-fields")).toBeHidden();
  await tp.check("#b-esc");
  await expect(tp.locator("#b-esc-fields")).toBeVisible();
  await expect(tp.locator("#b-esc")).toBeFocused();   // kein Fokussprung beim Setzen des Hakens (WCAG 3.2.2) – die Felder folgen per Tab
  await tp.keyboard.press("Tab");
  await expect(tp.locator("#b-esc-name")).toBeFocused();
  // Name und Kennung prüft schon der Browser (dieselben Regeln wie der Server)
  await clickGen(tp);
  await expect(tp.locator("#b-err")).toHaveText("Escape-Room: Bitte den Namen des Escape-Rooms eintragen.");
  await expect(tp.locator("#b-esc-name")).toBeFocused();
  await expect(tp.locator("#b-esc-name")).toHaveClass(/invalid/);
  await tp.fill("#b-esc-name", ESC_ROOM.name);
  await tp.fill("#b-esc-id", "Test Escape");
  await clickGen(tp);
  await expect(tp.locator("#b-err")).toHaveText("Escape-Room: Die Kennung braucht 3 bis 60 Zeichen (nur a–z, 0–9 und Bindestrich) – genau wie ESCAPE_ROOM.id im Quelltext des Escape-Rooms.");
  await expect(tp.locator("#b-esc-id")).toBeFocused();
  await expect(tp.locator("#b-result")).toBeHidden();
  await tp.fill("#b-esc-id", " Test-Escape ");   // Großbuchstaben und Leerraum am Rand werden zur Kennung „test-escape“
  await tp.locator("#b-rows tr").first().locator("input.bfile-input").setInputFiles({ name: "Ueberblick.pdf", mimeType: "application/pdf", buffer: overviewPdf(escHull(escRec("K7QM4X"))) });
  await expect(tp.locator("#b-rows tr .bfile-stat").first()).toContainText("Das ist eine Überblick-PDF aus einem Escape-Room mit persönlichen Angaben von Schüler:innen – bitte nicht als Material anhängen.");
  // … auch neu gespeichert ohne Kennzeichen (erkannt an der eingebetteten Hülle)
  await tp.locator("#b-rows tr").first().locator("input.bfile-input").setInputFiles({ name: "Ueberblick2.pdf", mimeType: "application/pdf", buffer: overviewPdf(escHull(escRec("K7QM4X")), { flate: true, marker: false, compact: true }) });
  await expect(tp.locator("#b-rows tr .bfile-stat").first()).toContainText("„Ueberblick2.pdf“: Das ist eine Überblick-PDF aus einem Escape-Room");
  await expect(tp.locator("#b-rows tr").first().locator(".bfile")).toHaveCount(0);
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-esc")).toHaveText("Tragen Sie diesen Code im Quelltext des Escape-Rooms „FastFashion-Test“ ein (FEIBEITSBLATT_CODE). Schüler:innen öffnen das Feibeitsblatt über den Arena-Tunnel am Ende des Escape-Rooms oder mit ihrer Überblick-PDF.");
  await expect(tp.locator("#b-res-normal")).toBeHidden();
  await confirmChecklist(tp);   // KI-Feedback erst mit bestätigter Checkliste (auch beim Finale eines Escape-Rooms)
  ESCT.shown = (await tp.locator("#b-res-code").textContent()).trim(); ESCT.code = ESCT.shown.replace("-", "");
  const pub = await (await tp.request.get("/api/sheet/" + ESCT.code)).json();
  expect(pub.sheet.escape).toEqual(ESC_ROOM);   // öffentlich nur Kennung und Name
  await tp.click("#b-res-back");
  const row = tp.locator("#t-sheets-body tr", { hasText: "Finale FastFashion" });
  await expect(row.locator("td").nth(1)).toHaveText("Escape-Room " + ESC_ROOM.name);   // kein Code in der Liste
  await expect(row).not.toContainText(ESCT.shown);
  await expect(tp.locator("#t-sheets-body tr", { hasText: "Normales Blatt" })).toContainText(ESCT.normalShown);
  await row.click();
  await expect(tp.locator("#t-sel-code-lbl")).toHaveText("Code für den Quelltext des Escape-Rooms");
  await expect(tp.locator("#t-sel-code")).toHaveText(ESCT.shown);
  await expect(tp.locator("#t-sel-meta")).toContainText(" · Escape-Room „FastFashion-Test“ (Kennung test-escape)");
  await expect(tp.locator("#t-sel-esc")).toHaveText("Schüler:innen öffnen dieses Feibeitsblatt nur über den Escape-Room „FastFashion-Test“ (Arena-Tunnel am Ende oder ihre Überblick-PDF); " +
    "die Eingabe des Codes auf der Startseite ist gesperrt. Die Prüfsumme in den Abgaben zeigt nur, ob der Datensatz aus dem Escape-Room unverändert ankam – ein Indiz, kein Beweis (der Quelltext ist öffentlich).");
  await expect(tp.locator("#t-analog")).toBeHidden();
  await expect(tp.locator("#t-analog-hint")).toBeHidden();
  // ein normales Blatt danach: wieder „Code für die Schüler:innen“ und analoges Arbeitsblatt
  await tp.locator("#t-sheets-body tr", { hasText: "Normales Blatt" }).click();
  await expect(tp.locator("#t-sel-code-lbl")).toHaveText("Code für die Schüler:innen");
  await expect(tp.locator("#t-sel-esc")).toBeHidden();
  await expect(tp.locator("#t-analog")).toBeVisible();
  await closePage(t);

  /* ---------- 2. Code-Eingabe gesperrt ---------- */
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, ESCT.shown);
  await expect(page.locator("#start-err")).toHaveText(ESC_START_MSG);
  await expect(page.locator("#screen-start")).toHaveClass(/active/);
  await expect(page.locator("#code-input")).toBeFocused();

  /* ---------- 3. Ankunft per Link (Seite neu geladen): Adresse sofort ohne Daten, Angaben vorausgefüllt, nur Einzelarbeit ---------- */
  const hull = escHull(escRec(ESCT.code));
  await s.context.addInitScript(blobSpy);
  await page.goto("about:blank");
  await page.goto(escLink(hull));
  await expect(page.locator("#screen-person")).toHaveClass(/active/);
  expect(page.url()).toBe(BASE_URL + "/");
  expect(await page.evaluate(() => [location.hash, history.state, "FEIBEITSBLATT_ESCAPE_LINK" in window])).toEqual(["", null, false]);   // Übergabe aus dem Kopf-Skript gelöscht
  expect(await personValues(page)).toEqual(["Max", "Mu", "4", "5", "10b"]);
  await expect(page.locator("#p-escape")).toHaveText(ESC_NOTE);
  await expect(page.locator("#p-sheet small")).toHaveText("Escape-Room „FastFashion-Test“ · 2 Aufgaben");
  await expect(page.locator("#p-back")).toHaveText("← zur Startseite");
  await expect(page.locator("#p-btn")).toBeFocused();
  await expect(page.locator("#p-btn")).toHaveAttribute("aria-describedby", "p-escape");   // der Hinweis wird beim Ankommen mit vorgelesen
  await expect(page.locator("#p-group")).toBeHidden();
  await expect(page.locator("#p-privacy-esc")).toHaveText(ESC_SHORT);
  await expectTtShort(page.locator("#p-privacy-short"));
  await expectOnlyTtShort(page, "Angaben (Escape-Room)");
  const pf = page.locator("#p-privfull");
  await expect(pf.locator('h2.privh:text-is("Welche Daten?") + p + p + p')).toHaveText(ESC_DATA(ESC_ROOM.name));   // nach dem Satz zu § 25 TDDDG
  for (const x of [ESC_PURPOSE(ESC_ROOM.name), ESC_STAY]) await expect(pf).toContainText(x);
  await expect(recipients(pf, "h2").filter({ hasText: "Escape-Room" })).toHaveText([ESC_TEACHER, ESC_MAIL]);
  await expect(pf.locator('h2.privh:text-is("Rechtsgrundlage") + ul > li')).toHaveText(privBases(true, DELIVER_WORKER));   // die Liste bleibt gleich
  await shots(page, "escape-angaben", [375, 1280], ESC_OUT);

  /* ---------- 4. Schreibbereich: Hülle sofort im Zwischenstand, Neuladen → Weiterschreiben ---------- */
  await page.click("#p-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#who-name")).toHaveText("Max · Mu · 04.05. · Klasse 10b");
  await expect(page.locator("#sheet-meta")).toContainText("Finale des Escape-Rooms „FastFashion-Test“");
  await expect(page.locator("#esc-updated")).toBeHidden();   // noch kein Zwischenstand – nichts ersetzt
  await expect.poll(async () => ((await draftOfPage(page)) || {}).escape).toEqual(hull);
  await expect(page.locator("#ed-steps-list li")).toHaveText([...STEPS_AI.slice(0, 4), ESC_STEP_LAST]);
  await expect(page.locator("#privacy-esc")).toHaveText(ESC_EDITOR);
  await expect(page.locator("#privfull-ed")).toContainText(ESC_PURPOSE(ESC_ROOM.name));
  const TXT = "Kaya prüft die Preise.";
  await typeAt(page, "#a-1", TXT);
  await expect.poll(async () => ((await draftOfPage(page)) || { answers: [] }).answers[0]).toBe(TXT);
  await page.reload();
  await expect(page.locator("#resume-box")).toBeVisible();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  expect(await page.inputValue("#a-1")).toBe(TXT);
  expect((await draftOfPage(page)).escape).toEqual(hull);
  await expect(page.locator("#privacy-esc")).toBeVisible();

  /* ---------- 5. Zwischenstand-PDF: trägt die Hülle, nennt den Escape-Room; auf einem anderen Gerät hochgeladen geht es weiter ---------- */
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ed-pdf")]);
  expect((await page.evaluate(() => window.__blobTypes)).at(-1)).toBe("application/octet-stream");   // voller Name, Geburtsdatum, Bestätigungscode: nur speichern
  const dpdf = await readFile(await dl.path());
  await escSave("7n-zwischenstand.pdf", dpdf);
  const i0 = dpdf.indexOf("/FbDraft 1"), d0 = dpdf.indexOf("stream\n", i0) + 7, d1 = dpdf.indexOf("\nendstream", d0);
  const ddraft = JSON.parse(dpdf.subarray(d0, d1).toString("utf8"));
  expect(ddraft.escape).toEqual(hull);
  expect(dpdf.includes("/FbEscape 1")).toBe(false);   // ein Zwischenstand, keine Überblick-PDF
  const dtext = pdfShownText(dpdf);
  expect(dtext).toContain("Escape-Room: „FastFashion-Test“ – mit deinen Daten aus dem Escape-Room");
  expect(dtext).toContain("Die Datei enthält auch deine Daten aus dem Escape-Room (voller Name, Geburtsdatum, Bestätigungscode und Ergebnisse)");
  const f = await openPage(browser);
  await f.page.setInputFiles("#start-pdf-file", { name: "z.pdf", mimeType: "application/pdf", buffer: dpdf });
  await expect(f.page.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  expect(await f.page.inputValue("#a-1")).toBe(TXT);
  await expect.poll(async () => ((await draftOfPage(f.page)) || {}).escape).toEqual(hull);
  // … ohne die Daten aus dem Raum (umgebaut) → nicht möglich
  const noEsc = { ...ddraft }; delete noEsc.escape;
  const g = await openPage(browser);
  await g.page.setInputFiles("#start-pdf-file", { name: "z.pdf", mimeType: "application/pdf", buffer: embedPdf(noEsc) });
  await expect(g.page.locator("#start-err")).toHaveText(ESC_NEED);
  await expect(g.page.locator("#screen-start")).toHaveClass(/active/);
  await closePage(g);
  await closePage(f);

  /* ---------- 6. Überblick-PDF hochladen ---------- */
  const u = await openPage(browser);
  const up = u.page;
  const upload = (buf) => up.setInputFiles("#start-pdf-file", { name: "Ueberblick.pdf", mimeType: "application/pdf", buffer: buf });
  await upload(overviewPdf(hull));
  await expect(up.locator("#screen-person")).toHaveClass(/active/);
  expect(await personValues(up)).toEqual(["Max", "Mu", "4", "5", "10b"]);
  await up.click("#p-back");   // zur Startseite: die Daten werden verworfen
  await expect(up.locator("#screen-start")).toHaveClass(/active/);
  await expect(up.locator("#start-status")).toHaveText(ESC_BACK);
  await expect(up.locator("#code-input")).toBeFocused();
  await upload(overviewPdf(hull, { flate: true, marker: false, compact: true, lenRef: true }));   // neu gespeichert
  await expect(up.locator("#screen-person")).toHaveClass(/active/);
  await expect(up.locator("#start-status")).toHaveText("");
  await up.click("#p-back");
  // Prüfsumme manipuliert (FlateDecode): die Daten werden trotzdem übernommen – ob sie stimmt, sieht nur die Lehrkraft (Test 7o)
  const forged = { ...hull, d: hull.d.replace('"attempts":3', '"attempts":1') };
  expect(forged.d).not.toBe(hull.d);
  await upload(overviewPdf(forged, { flate: true }));
  await expect(up.locator("#screen-person")).toHaveClass(/active/);
  expect(await personValues(up)).toEqual(["Max", "Mu", "4", "5", "10b"]);
  await expect(up.locator("#p-escape")).toHaveText(ESC_NOTE);
  await up.click("#p-back");
  await upload(overviewPdf(escHull(escRec(""))));
  await expect(up.locator("#start-err")).toHaveText(ESC_NOT_OPEN);
  await upload(overviewPdf(escHull(escRec(ESCT.code, { room: { id: "anderer-raum", name: "Anders" } }))));
  await expect(up.locator("#start-err")).toHaveText(ESC_WRONG);
  await upload(overviewPdf('{"kind":"feibeitsblatt-escape","v":1,"d":"{'));
  await expect(up.locator("#start-err")).toHaveText(ESC_PDF_BAD);
  // unvollständige Angaben: die Lücken nennt der Hinweis, der Fokus steht im ersten leeren Feld
  await upload(overviewPdf(escHull(escRec(ESCT.code, { person: { vorname: "Maximilian", nachname: "Mustermann", geburtsdatum: "31.04.2010", klasse: "" } }))));
  await expect(up.locator("#p-escape")).toHaveText(ESC_NOTE + " Bitte trage noch deinen Geburtstag und deine Klasse ein.");
  await expect(up.locator("#p-gtag")).toBeFocused();
  await expect(up.locator("#p-gtag")).toHaveAttribute("aria-describedby", "p-escape");
  await expect(up.locator("#p-btn")).not.toHaveAttribute("aria-describedby", /p-escape/);
  await up.click("#p-back");
  // … auch von Unterricks übergeben (#von-unterricks, Attrappe wie in 3f): derselbe Weg; Antwort ok:true, sobald die Angaben offen sind –
  // nicht freigeschaltet → ok:false (die Meldung steht auf der Startseite des neuen Tabs)
  const ut = await unterricksStandIn(u.context);
  await ut.choose(overviewPdf(hull));
  let ft = await ut.openFb();
  await expect.poll(ut.msgs).toEqual([UT_READY]);
  await ut.send();
  await expect(ft.page.locator("#screen-person")).toHaveClass(/active/);
  expect(await personValues(ft.page)).toEqual(["Max", "Mu", "4", "5", "10b"]);
  await expect(ft.page.locator("#p-escape")).toHaveText(ESC_NOTE);
  await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: true })]);
  expect(ut.sheetLoads(ft, ESCT.code)).toBe(1);
  await ut.closeFb(ft);
  await ut.choose(overviewPdf(escHull(escRec(""))));
  ft = await ut.openFb();
  await expect.poll(ut.msgs).toEqual([UT_READY]);
  await ut.send();
  await expect(ft.page.locator("#start-err")).toHaveText(ESC_NOT_OPEN);
  await expect.poll(ut.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: false })]);
  expect(ut.api(ft)).toEqual([]);
  await ut.closeFb(ft);
  await ut.op.close();

  /* ---------- 7. Link-Varianten ---------- */
  await up.goto("about:blank"); await up.goto("/#escape=%%%");
  await expect(up.locator("#start-err")).toHaveText(ESC_LINK_BAD);
  expect(up.url()).toBe(BASE_URL + "/");
  await up.evaluate((x) => { location.hash = x; }, escLink(hull).slice(1));   // Hash-Wechsel auf der Startseite
  await expect(up.locator("#screen-person")).toHaveClass(/active/);
  expect(up.url()).toBe(BASE_URL + "/");
  await up.click("#p-back");
  await expect(up.locator("#start-status")).toHaveText(ESC_BACK_LINK);   // per Link angekommen: der Link steht im Verlauf des Browsers
  // Netzfehler beim Laden des Blattes: die Daten bleiben, „Erneut versuchen“ holt es nach – scheitert auch das, bleibt der Fokus auf dem Knopf
  let aborted = 0;
  await up.route("**/api/sheet/*", (r) => (aborted++ < 2 ? r.abort() : r.continue()));
  await up.goto("about:blank"); await up.goto(escLink(hull));
  await expect(up.locator("#start-err")).toHaveText(/Deine Daten aus dem Escape-Room sind noch da – versuche es gleich noch einmal\.$/);
  await expect(up.locator("#start-esc-retry")).toBeVisible();
  await up.focus("#start-esc-retry");
  await up.keyboard.press("Enter");
  await expect.poll(() => aborted).toBe(2);
  await expect(up.locator("#start-esc-retry")).toBeVisible();
  await expect(up.locator("#start-esc-retry")).toBeFocused();
  await up.keyboard.press("Enter");
  await expect(up.locator("#screen-person")).toHaveClass(/active/);
  await expect(up.locator("#start-esc-retry")).toBeHidden();
  await up.unroute("**/api/sheet/*");
  // fremde Texte bleiben Text
  const xss = escHull(escRec(ESCT.code, { person: { vorname: "<img src=x onerror=window.__x=1>", nachname: "Mustermann", geburtsdatum: "04.05.2010", klasse: "10b" },
    stations: [{ label: "<img src=x onerror=window.__x=2>", attempts: 2, errors: [{ item: "<img src=x onerror=window.__x=3>" }] }] }));
  await up.goto("about:blank"); await up.goto(escLink(xss));
  await expect(up.locator("#screen-person")).toHaveClass(/active/);
  expect(await up.evaluate(() => [document.querySelectorAll("img[src=x]").length, window.__x])).toEqual([0, undefined]);
  // liegen gebliebene Ankunft: über „Impressum & Datenschutz“ weg, dann ein normaler Code → keine Daten aus dem Raum
  await up.evaluate(() => { location.hash = "#impressum"; });
  await expect(up.locator("#screen-legal")).toHaveClass(/active/);
  await up.click("#legal-home");
  await enterCode(up, ESCT.normalShown);
  await fillPerson(up, { vorname: "Max", nachname: "Mu", geb: "--05-04", klasse: "10b" });
  await expect(up.locator("#privacy-esc")).toBeHidden();
  await typeAt(up, "#a-1", "Ein Satz.");
  await expect.poll(async () => !!(await draftOfPage(up))).toBe(true);
  expect((await draftOfPage(up)).escape).toBeUndefined();
  await expect(up.locator("#ed-steps-list li")).toHaveText(STEPS_AI);
  // Wettlauf: das Escape-Blatt lädt langsam, währenddessen kommt ein Zwischenstand eines normalen Blattes → die späte Antwort ändert
  // nichts mehr; Schreibbereich und Abgabe gehören zum normalen Blatt
  let release;
  const held = new Promise((r) => { release = r; });
  await up.route(`**/api/sheet/${ESCT.code}`, async (r) => { await held; await r.continue(); });
  await up.goto("about:blank"); await up.goto(escLink(hull));
  await expect(up.locator("#start-btn")).toBeDisabled();   // lädt (angehalten)
  const normalCode = ESCT.normalShown.replace("-", "");
  const lia = { v: 1, kind: "feibeitsblatt-draft", code: normalCode, sheetTitle: "Normales Blatt", t: Date.now(),
    person: { vorname: "Lia", nachname: "Wa", geburtsdatum: "--03-02", klasse: "10c" }, answers: ["Satz aus dem Wettlauf."] };
  await up.setInputFiles("#start-pdf-file", { name: "z.pdf", mimeType: "application/pdf", buffer: embedPdf(lia) });
  await expect(up.locator("#screen-editor")).toHaveClass(/active/);
  const late = up.waitForResponse((r) => r.url().endsWith("/api/sheet/" + ESCT.code));
  release();
  await late;
  await up.waitForTimeout(300);   // die späte Antwort ist verarbeitet
  await up.unroute(`**/api/sheet/${ESCT.code}`);
  await expect(up.locator("#screen-editor")).toHaveClass(/active/);
  await expect(up.locator("#sheet-title")).toHaveText("Normales Blatt");
  await expect(up.locator("#tasks .task")).toHaveCount(1);
  await expect(up.locator("#ed-steps-list li")).toHaveText(STEPS_AI);
  await expect(up.locator("#privacy-esc")).toBeHidden();
  expect(await up.inputValue("#a-1")).toBe("Satz aus dem Wettlauf.");
  const posted = [];
  await up.route("**/api/submit", (r) => { posted.push(JSON.parse(r.request().postData()).code); return r.abort(); });
  await up.click("#submit-btn");
  await confirmDialog(up, "Ohne KI-Feedback abgeben?");
  await expect.poll(() => posted.length).toBe(1);
  expect(posted).toEqual([normalCode]);   // nicht an das Escape-Blatt
  await expect(up.locator("#submit-status")).toHaveClass(/bad/);
  await expect(up.locator("#submit-esc")).toBeHidden();
  await up.unroute("**/api/submit");
  await closePage(u);
  // Der Hash verschwindet schon im Kopf der Seite – auch wenn das große Skript gar nicht läuft (hier mit einem eingeschleusten Syntaxfehler)
  const bctx = await browser.newContext();
  const bp = await bctx.newPage();
  await bp.route((url) => url.pathname === "/", async (r) => {
    const resp = await r.fetch(), html = await resp.text(), mark = '"use strict";\n(function(){';
    expect(html.split(mark).length).toBe(2);
    await r.fulfill({ response: resp, body: html.replace(mark, mark + " @@@ ") });
  });
  const perr = [];
  bp.on("pageerror", (e) => perr.push(String(e)));
  await bp.goto(escLink(hull));
  await expect.poll(() => perr.length).toBeGreaterThan(0);   // das große Skript scheitert …
  expect(bp.url()).toBe(BASE_URL + "/");                      // … die Daten stehen trotzdem nicht mehr in der Adresse
  expect(await bp.evaluate(() => [location.hash, typeof window.FEIBEITSBLATT_ESCAPE_LINK])).toEqual(["", "string"]);
  await bctx.close();
  // Link im Schreibbereich: sofort aus der Adresse entfernt, nichts übernommen
  const other = escHull(escRec(ESCT.code, { confirm: "27182818" }));
  await page.evaluate((x) => { location.hash = x; }, escLink(other).slice(1));
  await expect.poll(() => page.url()).toBe(BASE_URL + "/");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  expect(await page.inputValue("#a-1")).toBe(TXT);
  expect((await draftOfPage(page)).escape).toEqual(hull);

  /* ---------- 8. Vorhandener Zwischenstand: erneute Ankunft → direkt in den Schreibbereich (neue Daten gewinnen, sichtbar gemeldet) ---------- */
  await page.goto("about:blank");
  await page.goto(escLink(other));
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  expect(await page.inputValue("#a-1")).toBe(TXT);
  await expect.poll(async () => ((await draftOfPage(page)) || {}).escape).toEqual(other);
  await expect(page.locator("#esc-updated")).toBeVisible();
  await expect(page.locator("#esc-updated")).toHaveText(ESC_UPDATED);
  // dieselben Daten noch einmal: keine Meldung
  await page.goto("about:blank");
  await page.goto(escLink(other));
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#save-state")).toHaveText(/./);
  await expect(page.locator("#esc-updated")).toBeHidden();
  // Fehler bei der Ankunft: der vorhandene Zwischenstand bleibt über „Weiterschreiben“ erreichbar
  for (const [link, msg] of [["/#escape=%%%", ESC_LINK_BAD], [escLink(escHull(escRec(""))), ESC_NOT_OPEN]]) {
    await page.goto("about:blank"); await page.goto(link);
    await expect(page.locator("#start-err")).toHaveText(msg);
    expect(page.url()).toBe(BASE_URL + "/");
    await expect(page.locator("#resume-box")).toBeVisible();
  }
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  expect(await page.inputValue("#a-1")).toBe(TXT);
  expect((await draftOfPage(page)).escape).toEqual(other);
  // … auch über Unterricks (Überblick-PDF, #von-unterricks): vorhandener Zwischenstand → direkt in den Schreibbereich, Antwort ok:true
  const ut8 = await unterricksStandIn(s.context);
  await ut8.choose(overviewPdf(other));
  const ft8 = await ut8.openFb();
  await expect.poll(ut8.msgs).toEqual([UT_READY]);
  await ut8.send();
  await expect(ft8.page.locator("#screen-editor")).toHaveClass(/active/);
  expect(await ft8.page.inputValue("#a-1")).toBe(TXT);
  await expect.poll(ut8.msgs).toEqual([UT_READY, UT_ARRIVED({ ok: true })]);
  await expect(ft8.page.locator("#esc-updated")).toBeHidden();   // dieselben Daten wie im Zwischenstand
  expect((await draftOfPage(ft8.page)).escape).toEqual(other);
  await ut8.closeFb(ft8);
  await ut8.op.close();
  await closePage(s);
});

test("7o Escape-Room-Finale (2): Abgabe mit den Ergebnissen aus dem Raum (verschlüsselt, ohne vollen Namen und Bestätigungscode, nie an die KI) → Abschluss-PDF (nur zum Speichern, mit Überblick und Lösungserläuterungen, ohne Tippzeiten) → technisch gescheiterte Abgabe mit E-Mail-Weg (403 ja, bad_envelope nein) → Lehrkraft: Kurzfassung, Prüfsumme, Überblick, PDF mit Kürzeln; Überblick-PDF ist keine Sicherung; „Als Vorlage“ und Sicherung → Import → neues Blatt für denselben Raum; Blatt gelöscht → Finale meldet es", async ({ browser }) => {
  const teacher = JSON.parse((await d1Query("SELECT value FROM settings WHERE key='teacher'"))[0].value);
  const priv = await openPrivateKey((await deriveTeacherKeys(PW, teacher.kdf)).encKey, teacher.encPrivateKey);
  const SECRET = ["Maximilian", "Mustermann", "04.05.2010", "31415926", "Erika", "Musterfrau", "09.11.2009", "27182818", "Genaue Daten", "escape.example"];
  const mock0 = (await mockState()).requests.length;

  /* ---------- 9. Abgabe mit KI-Feedback ---------- */
  const s = await openPage(browser);
  const { page } = s;
  await s.context.addInitScript(blobSpy);
  const hull = escHull(escRec(ESCT.code));
  await page.goto("about:blank"); await page.goto(escLink(hull));
  await expect(page.locator("#screen-person")).toHaveClass(/active/);
  await page.click("#p-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await typeAt(page, "#a-1", "Kaya hat gelernt, dass der Preis wenig über die Herstellung sagt.");
  await typeAt(page, "#a-2", "Ich finde, sie sollte nicht werben.");
  await requestFeedback(page);
  await expect.poll(async () => (await s.calls((e) => e.path === "/api/submit" && e.status === 200)).length, { timeout: 30_000 }).toBe(1);   // Erstversuch
  await typeAt(page, "#a-2", " Denn Fast Fashion schadet.");
  await submit(page);
  // an die KI und an den Server: nie die Daten aus dem Raum im Klartext
  const fbCalls = await s.calls((e) => e.path === "/api/feedback");
  expect(fbCalls.length).toBeGreaterThanOrEqual(1);
  for (const c of fbCalls) for (const x of [...SECRET, "Rohstoff für Polyester", "GLOBUS", "escape"]) expect(c.reqBody, x).not.toContain(x);
  for (const r of (await mockState()).requests.slice(mock0)) for (const x of [...SECRET, "Rohstoff für Polyester", "GLOBUS"]) expect(JSON.stringify(r.messages), x).not.toContain(x);
  const subCalls = (await s.calls((e) => e.path === "/api/submit" && e.status === 200)).map((e) => JSON.parse(e.reqBody));
  expect(subCalls.map((b) => b.stage)).toEqual(["first", "final"]);   // nichts nachgereicht (nach der Abgabe geht nichts an die KI)
  for (const b of subCalls) expect(Object.keys(b).sort()).toEqual(b.stage === "final" ? ["attempt", "code", "envelope", "stage", "sv"] : ["attempt", "code", "envelope", "stage"]);   // sv: Stand des Blattes (Live-Bearbeiten)
  const firstP = await openEnvelope(priv, subCalls.find((b) => b.stage === "first").envelope);
  const finalP = await openEnvelope(priv, subCalls.find((b) => b.stage === "final").envelope);
  for (const p of [firstP, finalP]) {
    expect(Object.keys(p.escape)).toEqual(["room", "word", "completedAt", "stations", "resumes", "check"]);
    expect(p.escape.check).toBe("ok");
    expect(p.escape.room).toEqual(ESC_ROOM);
    expect(p.escape.stations).toEqual(ESC_STATIONS);
    expect(p.person).toEqual({ vorname: "Max", nachname: "Mu", geburtsdatum: "--05-04", klasse: "10b" });
    for (const x of SECRET) expect(JSON.stringify(p), x).not.toContain(x);
  }
  const rows = await d1Query(`SELECT stage, envelope FROM submissions WHERE sheet_code='${ESCT.code}'`);
  expect(rows.map((r) => r.stage)).toEqual(["final"]);   // die Abgabe ersetzt den Erstversuch
  expect(await openEnvelope(priv, JSON.parse(rows[0].envelope))).toEqual(finalP);
  const scan = await scanState(SECRET.slice(0, 4).concat(["Rohstoff für Polyester"]));
  expect(Object.values(scan.count)).toEqual([0, 0, 0, 0, 0]);   // beim Server nur verschlüsselt

  /* ---------- 10. Abschluss-PDF ---------- */
  await expect(page.locator("#done-pdf")).toHaveText(DONE_PDF_ESC);
  await expect(page.locator("#done-pdf-note")).toHaveText("Es ist möglich, dass du mit diesen Aufgaben für die Klausur / Klassenarbeit relevante Inhalte erlernt hast.");
  // die Lösungen holt die Bestätigungsseite ohne KI (nur Code, Kennung und Eingang – keine Daten aus dem Raum); die Abgabe samt Daten aus
  // dem Raum (ohne vollen Namen und Bestätigungscode) und Tippzeiten bleibt, wie sie angekommen ist – nach der Abgabe geht nichts an die KI
  const solEsc = await s.calls((e) => e.path === "/api/solution");
  expect(solEsc.map((e) => e.status)).toEqual([200]);
  expect(Object.keys(JSON.parse(solEsc[0].reqBody)).sort()).toEqual(["attempt", "code", "receivedAt"]);
  expect((await s.calls((e) => e.path === "/api/feedback")).length).toBe(fbCalls.length);
  const rowsFb2 = await d1Query(`SELECT stage, envelope, final_env, final_at FROM submissions WHERE sheet_code='${ESCT.code}'`);
  expect(rowsFb2.map((r) => [r.stage, r.final_env, r.final_at > 0])).toEqual([["final", null, true]]);
  const keptP = await openEnvelope(priv, JSON.parse(rowsFb2[0].envelope));
  expect(keptP).toEqual(finalP);
  expect(keptP.typing.answers.some((a) => typeof a.final === "string" && a.final.length > 1)).toBe(true);
  expect(await fb2Posts(s)).toEqual([]);
  const [sdl] = await Promise.all([page.waitForEvent("download"), page.click("#done-pdf")]);
  expect(sdl.suggestedFilename()).toBe(`Escape-Room-FastFashion-Test-Abschluss-${ymd()}.pdf`);
  expect((await page.evaluate(() => window.__blobTypes)).at(-1)).toBe("application/octet-stream");
  const spdf = await readFile(await sdl.path());
  await escSave("7o-abschluss.pdf", spdf);
  pdfStructure(spdf, 5);
  const stext = pdfShownText(spdf);
  const at = (x) => { const k = stext.indexOf(x); expect(k, x).toBeGreaterThan(-1); return k; };
  const order = ["Meine Lösungen – Finale FastFashion", SOL_MODEL_HEAD, "Escape-Room „FastFashion-Test“ – Überblick", "Lösungserläuterungen", "Verwendung von Zwischenstand-Dateien des Escape-Rooms"].map(at);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  for (const x of ["Name: Maximilian Mustermann", "Geburtsdatum: 04.05.2010 · Klasse: 10b", "Bestätigungscode: 31415926", "Codewort: GLOBUS", "Stationen im ersten Versuch fehlerfrei: 4 von 6",
    "Fehler im ersten Versuch insgesamt: 3", "• Rohstoff für Polyester", "Antwort: Baumwolle", "Richtig: Erdöl", "Genaue Daten: -23,8 % gegenüber dem Vorjahr; ~ 81 % Anteil.", "• nach Station 2"]) at(x);
  expect(stext).not.toContain("Tippzeit");
  expect(stext).not.toContain("?23,8");
  for (const a of finalP.typing.answers) for (const b of [a.first, a.final]) if (typeof b === "string" && b.length > 4) expect(spdf.toString("latin1")).not.toContain(b);
  await closePage(s);

  /* ---------- 11. Abgabe technisch gescheitert: E-Mail-Weg mit Abschluss-PDF (Prüfsumme manipuliert → „stimmt nicht“) ---------- */
  const f = await openPage(browser);
  const fp = f.page;
  const erika = escRec(ESCT.code, { person: { vorname: "Erika", nachname: "Musterfrau", geburtsdatum: "09.11.2009", klasse: "10a" }, confirm: "27182818",
    stations: [{ label: "Station 1 · Was steckt im Preis?", attempts: 2, errors: [{ item: "<img src=x onerror=window.__x=1>", wrong: "<b>w</b>" }] }], resumes: [] });
  const bad = { ...escHull(erika), s: "0123456789abcdef" };
  await f.context.addInitScript(blobSpy);
  await fp.goto("about:blank"); await fp.goto(escLink(bad));
  await expect(fp.locator("#screen-person")).toHaveClass(/active/);
  expect(await personValues(fp)).toEqual(["Eri", "Mu", "9", "11", "10a"]);
  await fp.click("#p-btn");
  await expect(fp.locator("#screen-editor")).toHaveClass(/active/);
  await typeAt(fp, "#a-1", "Antwort von Eri.");
  // jede Antwort auf /api/submit vorgeben (status 0 = Netzfehler); ein Versuch gilt erst als beendet, wenn er gesendet hat und
  // „Abgeben“ wieder frei ist (sonst prüfte die Erwartung noch den Zustand des vorigen Versuchs)
  let posts = 0;
  const failWith = async (status, body) => {
    await fp.unroute("**/api/submit");
    await fp.route("**/api/submit", (r) => { posts++; return status ? r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }) : r.abort(); });
  };
  const trySubmit = async () => {
    const n = posts;
    await fp.click("#submit-btn");
    await confirmDialog(fp, "Ohne KI-Feedback abgeben?");
    await expect.poll(() => posts).toBeGreaterThan(n);
    await expect(fp.locator("#submit-btn")).toBeEnabled();
    await expect(fp.locator("#submit-status")).toHaveClass(/bad/);
  };
  await failWith(0);
  await trySubmit();
  const box = fp.locator("#submit-esc");
  await expect(box).toBeVisible();
  await expect(fp.locator("#submit-esc-text")).toHaveText("Noch nicht abgegeben: Die Abgabe ist wegen eines technischen Fehlers fehlgeschlagen. Versuche es gleich noch einmal. Klappt es nicht, lade diese Datei herunter und reiche sie per E-Mail bei " + OP.email + " ein.");
  await expect(fp.locator(`#submit-esc-text a[href="mailto:${OP.email}"]`)).toHaveCount(1);
  await expect(fp.locator("#submit-esc-note")).toHaveText("Die Datei enthält deinen vollen Namen, dein Geburtsdatum, deinen Bestätigungscode und deine Antworten – schicke sie nur an diese Adresse.");
  const [fdl] = await Promise.all([fp.waitForEvent("download"), fp.click("#submit-esc-pdf")]);
  expect(fdl.suggestedFilename()).toBe(`Escape-Room-FastFashion-Test-Abschluss-${ymd()}-nicht-abgegeben.pdf`);
  expect((await fp.evaluate(() => window.__blobTypes)).at(-1)).toBe("application/octet-stream");
  const fpdf = await readFile(await fdl.path());
  await escSave("7o-nicht-abgegeben.pdf", fpdf);
  await shots(fp, "escape-gescheitert", [375, 1280], ESC_OUT);
  pdfStructure(fpdf, 5);
  const ftext = pdfShownText(fpdf);
  expect(ftext.indexOf(ESC_FAILED)).toBe(0);   // ganz oben
  for (const x of ["noch nicht abgegeben", "Antwort von Eri.", "Name: Erika Musterfrau", "Bestätigungscode: 27182818", "• <img src=x onerror=window.__x=1>"]) expect(ftext).toContain(x);
  expect(ftext).not.toContain("Tippzeit");
  expect(ftext).not.toContain("abgegeben am");
  // Antwort ohne JSON (z. B. eine Zwischenstelle) → ebenso technisch
  await fp.unroute("**/api/submit");
  await fp.route("**/api/submit", (r) => { posts++; return r.fulfill({ status: 403, contentType: "text/html", body: "<html><body>Forbidden</body></html>" }); });
  await trySubmit();
  await expect(box).toBeVisible();
  // Prüffehler des Servers → kein E-Mail-Weg (neu laden und noch einmal abgeben hilft)
  await failWith(400, { ok: false, error: "Die Abgabe ist beschädigt.", code: "bad_envelope" });
  await trySubmit();
  await expect(box).toBeHidden();
  // Blatt voll (409): zuerst die Lehrkraft (sie kann Einträge löschen) – der E-Mail-Weg erst, wenn es danach wieder scheitert
  await failWith(409, { ok: false, error: "Für dieses Feibeitsblatt sind bereits sehr viele Abgaben gespeichert. Bitte wende dich an deine Lehrkraft.", code: "too_many_submissions" });
  await trySubmit();
  await expect(fp.locator("#submit-status")).toContainText("Bitte wende dich an deine Lehrkraft.");
  await expect(box).toBeHidden();
  await trySubmit();
  await expect(box).toBeVisible();
  // Blatt gelöscht (404): sofort
  await failWith(404, { ok: false, error: "Zu diesem Code gibt es kein Feibeitsblatt.", code: "not_found" });
  await trySubmit();
  await expect(box).toBeVisible();
  // zu viele Abgaben aus diesem Netz (429): erst warten – vor Ablauf der Wartezeit kein E-Mail-Weg, auch nicht beim zweiten Mal …
  const RATE = "Gerade wurden von diesem Netzwerk sehr viele Abgaben gesendet. Bitte versuche es in etwa 1 Minute erneut – deine Antworten bleiben auf diesem Gerät gespeichert.";
  await failWith(429, { ok: false, error: RATE, code: "rate_limited", retryAfter: 60 });
  await trySubmit();
  await expect(fp.locator("#submit-status")).toHaveText(RATE + " Deine Antworten sind noch da.");
  await expect(box).toBeHidden();
  await trySubmit();
  await expect(box).toBeHidden();
  // … nach der Wartezeit schon (hier 1 Sekunde; ein Netzfehler dazwischen beginnt neu)
  await failWith(0);
  await trySubmit();
  await expect(box).toBeVisible();
  await failWith(429, { ok: false, error: RATE, code: "rate_limited", retryAfter: 1 });
  await trySubmit();
  await expect(box).toBeHidden();
  await fp.waitForTimeout(1200);
  await trySubmit();
  await expect(box).toBeVisible();
  await fp.unroute("**/api/submit");
  await fp.click("#submit-btn");
  await confirmDialog(fp, "Ohne KI-Feedback abgeben?", true, { check: "none" });   // kein Kästchen (keine finale KI-Rückmeldung mehr)
  await expect(fp.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(box).toBeHidden();
  expect(await fp.evaluate(() => [document.querySelectorAll("img[src=x]").length, window.__x])).toEqual([0, undefined]);
  await closePage(f);

  /* ---------- 11b. Abgabe zu groß (zweimal 413): erst ohne Tippzeiten, dann ohne die Fehler-Einzelheiten – sie scheitert nie daran ---------- */
  const l = await openPage(browser);
  const lp = l.page;
  const lena = escRec(ESCT.code, { person: { vorname: "Lena", nachname: "Beispiel", geburtsdatum: "12.03.2010", klasse: "10c" }, confirm: "16180339" });
  await lp.goto("about:blank"); await lp.goto(escLink(escHull(lena)));
  await expect(lp.locator("#screen-person")).toHaveClass(/active/);
  await lp.click("#p-btn");
  await expect(lp.locator("#screen-editor")).toHaveClass(/active/);
  await typeAt(lp, "#a-1", "Antwort von Len.");
  const sent = [];
  await lp.route("**/api/submit", (r) => {
    sent.push(JSON.parse(r.request().postData()));
    return sent.length <= 2 ? r.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ ok: false, error: "Die Abgabe ist zu groß.", code: "too_large" }) }) : r.continue();
  });
  await lp.click("#submit-btn");
  await confirmDialog(lp, "Ohne KI-Feedback abgeben?", true, { check: "none" });   // nur die Abgabe (kein Kästchen)
  await expect(lp.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  expect(sent.length).toBe(3);
  const [l1, l2, l3] = await Promise.all(sent.map((b) => openEnvelope(priv, b.envelope)));
  const withErrors = (x) => x.stations.some((st) => st.errors.length > 0);
  expect(l1.typing.answers.length).toBe(2);   // erst mit Tippzeiten und Fehlern
  expect(withErrors(l1.escape)).toBe(true);
  expect(l2.typing).toEqual({ v: 1, omitted: "too_large" });   // dann ohne Tippzeiten
  expect(withErrors(l2.escape)).toBe(true);
  expect(l3.typing).toEqual({ v: 1, omitted: "too_large" });   // zuletzt auch ohne die Fehler-Einzelheiten
  expect(l3.escape.omitted).toBe("too_large");
  expect(withErrors(l3.escape)).toBe(false);
  expect(l3.escape.stations.map((st) => st.attempts)).toEqual(ESC_STATIONS.map((st) => st.attempts));
  await lp.unroute("**/api/submit");
  await closePage(l);

  /* ---------- 12. Lehrkraft-Ansicht ---------- */
  const t = await openPage(browser);
  const tp = t.page;
  await t.context.addInitScript(blobSpy);
  await tp.reload();
  await expect(tp.locator("#screen-start")).toHaveClass(/active/);
  await teacherLogin(tp, PW);
  await tp.locator("#t-sheets-body tr", { hasText: "Finale FastFashion" }).click();
  await expect(tp.locator("#t-subs-body tr.main")).toHaveCount(3);
  await tp.click("#t-expand-all");
  const dmax = tp.locator("#t-subs-body tr.details", { hasText: "Kaya hat gelernt" }).locator(".desc").first();
  const deri = tp.locator("#t-subs-body tr.details", { hasText: "Antwort von Eri." }).locator(".desc").first();
  await expect(tp.locator("#t-subs-body tr.details .desc")).toHaveCount(3);
  // Lena: Abgabe nur ohne Tippzeiten und ohne Fehler-Einzelheiten angekommen (11b)
  const dlen = tp.locator("#t-subs-body tr.details", { hasText: "Antwort von Len." });
  await expect(dlen.locator(".desc-sum")).toHaveText("Abgeschlossen am 27.10.2026, 11:15 Uhr · im ersten Versuch fehlerfrei: 4 von 6 Stationen · " +
    "Fehler im ersten Versuch: nicht übermittelt (die Abgabe wäre sonst zu groß gewesen) · Zwischenstand-Dateien des Escape-Rooms: 1");
  await expect(dlen.locator(".dtt-sum")).toHaveText("Tippzeiten: nicht übermittelt – die Abgabe wäre sonst zu groß gewesen.");
  await dlen.locator("details.desc-more summary").click();
  await expect(dlen.locator(".desc-att, .desc-ok").nth(1)).toHaveText("3 Versuche – die Fehler im ersten Versuch wurden nicht übermittelt");
  await expect(dmax.locator(".desc-h")).toHaveText("Escape-Room „FastFashion-Test“");
  await expect(dmax.locator(".desc-sum")).toHaveText("Abgeschlossen am 27.10.2026, 11:15 Uhr · im ersten Versuch fehlerfrei: 4 von 6 Stationen · Fehler im ersten Versuch insgesamt: 3 · Zwischenstand-Dateien des Escape-Rooms: 1");
  await expect(dmax.locator(".desc-check")).toHaveText("Prüfsumme des Datensatzes: stimmt – ein Indiz, kein Beweis.");
  await expect(deri.locator(".desc-check")).toHaveText("Prüfsumme des Datensatzes: stimmt nicht – der Datensatz wurde verändert oder ist beschädigt.");
  await expect(deri.locator(".desc-check")).toHaveClass(/bad/);
  await expect(deri.locator(".desc-sum")).toHaveText(/ · im ersten Versuch fehlerfrei: 0 von 1 Station · Fehler im ersten Versuch insgesamt: 1 · Zwischenstand-Dateien des Escape-Rooms: keine$/);
  // „Überblick ansehen“ wird erst beim Aufklappen gebaut: Codewort, je Station Versuche und Fehler, Zwischenstand-Dateien
  await expect(dmax.locator(".desc-body")).toHaveCount(0);
  await dmax.locator("details.desc-more summary").click();
  const mbody = dmax.locator(".desc-body");
  await expect(mbody.locator(".desc-word")).toHaveText("Codewort: GLOBUS");
  await expect(mbody.locator("h5")).toHaveText([...ESC_STATIONS.map((st) => st.label), "Zwischenstand-Dateien des Escape-Rooms"]);
  await expect(mbody.locator(".desc-ok, .desc-att")).toHaveText(["1 Versuch – fehlerfrei", "3 Versuche – beim ersten Versuch nicht korrekt:", "2 Versuche – beim ersten Versuch nicht korrekt:",
    "1 Versuch – fehlerfrei", "1 Versuch – fehlerfrei", "1 Versuch – fehlerfrei"]);
  await expect(mbody.locator(".desc-errs li").first()).toHaveText("Rohstoff für PolyesterAntwort: BaumwolleRichtig: ErdölPolyester ist ein Kunststoff.");
  await expect(mbody.locator(".desc-errs li b")).toHaveText(["Rohstoff für Polyester", "Wasserbedarf", "Lohnanteil am Preis"]);
  await expect(mbody.locator(".desc-res li")).toHaveText(["nach Station 2 · gespeichert am 26.10.2026, 10:00 Uhr · geladen am 27.10.2026, 09:00 Uhr"]);
  await deri.locator("details.desc-more summary").click();
  await expect(deri.locator(".desc-errs li b")).toHaveText(["<img src=x onerror=window.__x=1>"]);
  await expect(deri.locator(".desc-body > p").last()).toHaveText("Keine.");
  expect(await tp.evaluate(() => [document.querySelectorAll("img[src=x]").length, window.__x])).toEqual([0, undefined]);
  for (const x of ["Maximilian", "Mustermann", "31415926", "27182818", "Erika", "Beispiel", "16180339"]) await expect(tp.locator("#t-subs")).not.toContainText(x);
  const [tdl] = await Promise.all([tp.waitForEvent("download"), dmax.locator("button.desc-pdf").click()]);
  expect(tdl.suggestedFilename()).toMatch(new RegExp(`^Escape-Room-FastFashion-Test-Ueberblick-${ESCT.shown}-Eintrag-\\d+\\.pdf$`));
  const tpdf = await readFile(await tdl.path());
  await escSave("7o-lehrkraft-ueberblick.pdf", tpdf);
  pdfStructure(tpdf, 5);
  expect((await tp.evaluate(() => window.__blobTypes)).at(-1)).toBe("application/octet-stream");
  const ttext = pdfShownText(tpdf);
  expect(ttext).toContain("Mu · Max · Geburtstag 04.05. · Klasse 10b");
  expect(ttext).toContain("Prüfsumme des Datensatzes: stimmt – ein Indiz, kein Beweis.");
  for (const x of ["Maximilian", "Mustermann", "31415926", "Bestätigungscode:", "Genaue Daten"]) expect(ttext).not.toContain(x);
  // Lösungs-PDF der Abgabe (wie bei jedem Blatt): nur die Lösungsseiten (Checkliste, Musterlösung) – ohne die Seiten aus dem Escape-Room
  // (dafür „Überblick als PDF herunterladen“), ohne Tippzeiten, ohne vollen Namen und Bestätigungscode
  const detMax = tp.locator("#t-subs-body tr.details", { hasText: "Kaya hat gelernt" });
  for (const k of [0, 1]) await expect(detMax.locator(".dtask").nth(k).locator(".dfb .fb-head")).toHaveText(/^KI-Feedback: 1 von 5 Prüfungen \(zuletzt am .+\)$/);
  await expect(detMax.locator(".dfb2, .dfinal")).toHaveCount(0);   // keine finale KI-Rückmeldung mehr
  await expect(detMax.locator(".dtt-sum")).toHaveCount(1);   // die Tippzeiten der Abgabe stehen daneben (die Abgabe bleibt, wie sie ist)
  const [ldl] = await Promise.all([tp.waitForEvent("download"), detMax.locator("button.dpdf").click()]);
  // Datum im Dateinamen = Tag des Eingangs (Ortszeit des Browsers, wie „Abgegeben am …“) – nicht der Tag des Downloads
  const [, gd, gm, gy] = /^Abgegeben am (\d\d)\.(\d\d)\.(\d{4}), /.exec(await detMax.locator(".dmeta").textContent()) || [];
  expect(gy).toBeTruthy();
  expect(ldl.suggestedFilename()).toBe(`Feibeitsblatt-Loesungen-${ESCT.shown}-10b-MaxMu-${gy}-${gm}-${gd}.pdf`);
  const lpdf = await readFile(await ldl.path());
  await escSave("7o-lehrkraft-loesungen.pdf", lpdf);
  pdfStructure(lpdf, 5);
  expect(lpdf.toString("latin1")).not.toContain("/Metadata ");   // kein KI-Text in der Datei (Checkliste und Lösungsteil: nur der sichtbare Satz)
  const ltext = pdfShownText(lpdf);
  for (const x of ["Lösungen – Finale FastFashion", "Max · Mu · Klasse 10b", SOL_CK_HEAD, SOL_MODEL_HEAD, "Ich finde, sie sollte nicht werben. Denn Fast Fashion schadet."]) expect(ltext, x).toContain(x);
  expect(ltext).not.toContain("Meine Lösungen");
  for (const x of [...SECRET, "Überblick", "Escape-Room", "Codewort", "GLOBUS", "Rohstoff für Polyester", "Lösungserläuterungen", "Tippzeit"]) expect(ltext, x).not.toContain(x);
  for (const a of finalP.typing.answers) for (const b of [a.first, a.final]) if (typeof b === "string" && b.length > 4) expect(lpdf.toString("latin1")).not.toContain(b);
  // eine Überblick-PDF ist keine Sicherung eines Feibeitsblatts
  await tp.setInputFiles("#t-import-file", { name: "Ueberblick.pdf", mimeType: "application/pdf", buffer: overviewPdf(hull) });
  await expect(tp.locator("#t-import-status")).toHaveText("Das ist eine Überblick-PDF aus einem Escape-Room (von Schüler:innen), kein gesichertes Feibeitsblatt. Bitte wählen Sie eine Datei, die Sie mit „Als PDF-Datei herunterladen“ gesichert haben.");
  // „Als Vorlage verwenden“: das neue Blatt gehört wieder zum Escape-Room
  const finale = tp.locator("#t-sheets-body tr", { hasText: "Finale FastFashion" });
  await finale.click();
  await expect(tp.locator("#t-sel-meta")).toContainText("2 Aufgaben");
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#b-esc")).toBeChecked();
  await expect(tp.locator("#b-esc-fields")).toBeVisible();
  expect([await tp.inputValue("#b-esc-name"), await tp.inputValue("#b-esc-id")]).toEqual([ESC_ROOM.name, ESC_ROOM.id]);
  await expect(tp.locator("#b-import")).toHaveText("Das neue Feibeitsblatt gehört wieder zum Escape-Room „FastFashion-Test“ und bekommt einen neuen Code – tragen Sie ihn danach im Quelltext des Escape-Rooms ein.");
  // der Hinweis gilt nur, solange das neue Blatt wirklich zu diesem Escape-Room gehört (Haken, Name und Kennung)
  await tp.click("#b-esc");
  await expect(tp.locator("#b-esc")).not.toBeChecked();
  await expect(tp.locator("#b-esc")).toBeFocused();   // kein Fokussprung
  await expect(tp.locator("#b-import")).toBeHidden();
  await tp.click("#b-esc");
  await expect(tp.locator("#b-esc")).toBeFocused();
  await expect(tp.locator("#b-import")).toBeVisible();
  await tp.fill("#b-esc-name", "Anderer Raum");
  await expect(tp.locator("#b-import")).toBeHidden();
  await tp.fill("#b-esc-name", ESC_ROOM.name);
  await expect(tp.locator("#b-import")).toBeVisible();
  await tp.click("#b-back");   // geändert (und zurückgeändert) → Rückfrage
  await confirmDialog(tp, "Eingaben verwerfen?");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  // Sicherung: Datensatz mit escape (ohne Abgaben), sichtbar eine Zeile zum Escape-Room → Import → neues Blatt für denselben Raum
  await finale.click();
  await expect(tp.locator("#t-sel-meta")).toContainText("2 Aufgaben");
  const [xdl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-export")]);
  expect(xdl.suggestedFilename()).toBe(`Feibeitsblatt-${ESCT.shown}-Finale FastFashion.pdf`);
  const xpdf = await readFile(await xdl.path());
  await escSave("7o-sicherung.pdf", xpdf);
  const xs = pdfStream(xpdf, "/FbSheet 1"), xraw = xpdf.subarray(xs.start, xs.start + xs.len);
  const xrec = JSON.parse((xs.dict.includes("/FlateDecode") ? inflateSync(xraw) : xraw).toString("utf8"));
  expect(xrec).toMatchObject({ kind: "feibeitsblatt-sheet", v: 1, code: ESCT.code, title: "Finale FastFashion", escape: ESC_ROOM });
  for (const x of [...SECRET, "Kaya hat gelernt", "Antwort von Eri.", "GLOBUS", "Rohstoff für Polyester"]) expect(JSON.stringify(xrec), x).not.toContain(x);   // keine Abgaben
  expect(pdfShownText(xpdf)).toContain("Escape-Room: „FastFashion-Test“ (Kennung test-escape) – Schüler:innen öffnen dieses Feibeitsblatt über den Escape-Room.");
  await tp.setInputFiles("#t-import-file", { name: "Sicherung.pdf", mimeType: "application/pdf", buffer: xpdf });
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#b-esc")).toBeChecked();
  expect([await tp.inputValue("#b-esc-name"), await tp.inputValue("#b-esc-id")]).toEqual([ESC_ROOM.name, ESC_ROOM.id]);
  await expect(tp.locator("#b-import")).toContainText(`(bisheriger Code ${ESCT.shown}`);
  await expect(tp.locator("#b-import")).toContainText("Es gehört zum Escape-Room „FastFashion-Test“ – den neuen Code tragen Sie danach im Quelltext des Escape-Rooms ein.");
  await tp.uncheck("#b-esc");   // ohne Haken: ein normales Blatt – der Satz zum Escape-Room verschwindet, der übrige Hinweis bleibt
  await expect(tp.locator("#b-import-esc")).toBeHidden();
  await expect(tp.locator("#b-import")).toBeVisible();
  await tp.check("#b-esc");
  await expect(tp.locator("#b-import-esc")).toBeVisible();
  await bEdit(tp, 0, "title");
  await tp.fill("#b-title", "Finale FastFashion – Kurs B");
  await clickGen(tp);
  await expect(tp.locator("#b-res-esc")).toBeVisible();
  const code2 = (await tp.locator("#b-res-code").textContent()).trim();
  expect(code2).not.toBe(ESCT.shown);
  expect((await (await tp.request.get("/api/sheet/" + code2.replace("-", ""))).json()).sheet.escape).toEqual(ESC_ROOM);
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(code2);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  // Blatt löschen: der Dialog nennt den Escape-Room; danach meldet das Finale, dass es kein Blatt mehr gibt
  await finale.click();
  await expect(tp.locator("#t-sel-code")).toHaveText(ESCT.shown);
  await tp.click("#t-del-sheet");
  expect(await confirmDialog(tp, "Feibeitsblatt löschen?")).toContain("Der Escape-Room „FastFashion-Test“ verweist mit seinem Arena-Tunnel auf diesen Code");
  await expect(tp.locator("#t-sheets-body tr", { hasText: "Finale FastFashion" })).toHaveCount(0);
  await closePage(t);
  const n = await openPage(browser);
  await n.page.goto("about:blank"); await n.page.goto(escLink(hull));
  await expect(n.page.locator("#start-err")).toHaveText(ESC_NO_SHEET);
  await expect(n.page.locator("#screen-start")).toHaveClass(/active/);
  await closePage(n);
});

/* ---------- Lösungen nach der Abgabe und KI-Feedback als Abgleich mit der Checkliste ----------
 * SOLUTION_SHOTS_OUT=<Ordner> npm run test:e2e speichert Bildschirmfotos (Checkliste und Lösungsteil beim Anlegen, KI-Feedback mit
 * grünen/roten Punkten, Bestätigungsseite) und die Lösungs-PDF */
const SOL_SHOTS = process.env.SOLUTION_SHOTS_OUT || "";
const PDF_IMPORT_FIXTURE = new URL("../fixtures/pdfimport/rl-zwei-seiten.pdf", import.meta.url);
test("7r Lösungen und Checklisten-Abgleich: Lehrkraft legt ein Blatt an (Jahrgangsstufe, Text und Tabelle mit Auftrag, Lückentext, Bild, PDF-Datei, Link) → Checkliste vorgeschlagen, geändert, bestätigt → Lösungsteil vorgeschlagen, bestätigt; Schüler:in prüft (erst rot, dann grün), holt ausführlichere Hinweise, Lückentext dreimal (dann vorgesagt), bis „keine KI-Prüfung mehr übrig“ → Abgabe → Lösungs-PDF mit Aufgabenstellung, Checkliste, Musterlösung, Sachlage, Fachbegriffen und Anhang (Material, Link, Bild, Seiten der PDF-Datei); Lehrkraft-Ansicht und ihre Lösungs-PDF; Übersicht markiert ein Blatt ohne bestätigte Checkliste", async ({ browser }) => {
  test.setTimeout(300_000);
  const shot = (page, name) => shots(page, name, [375, 1280], SOL_SHOTS);
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  const RTITLE = "Klimawandel – Lösungen";
  const SOLR1 = "- Sonnenstrahlung erwärmt die Erde\n- Treibhausgase halten Wärme zurück", SOLR2 = "- Meeresspiegel steigt\n- Dürren nehmen zu";
  const KLIMA = "https://example.org/klima", PDFR = await readFile(PDF_IMPORT_FIXTURE);
  await tp.click("#t-new");
  await tp.fill("#b-title", RTITLE);
  // Aufgabe 1: Textfeld mit Auftrag, Material mit Link, ein Bild und eine PDF-Datei (zwei Seiten)
  await tp.fill("#bq-1", "Erkläre den Treibhauseffekt.");
  await tp.fill("#bs-1", SOLR1);
  const r1 = tp.locator("#b-rows > tr").nth(0), mat = r1.locator(".bmat-edit");
  await bEdit(tp, 1, "mat");
  await mat.evaluate((el, url) => {
    const dt = new DataTransfer();
    dt.setData("text/html", `<p>Lies den <a href="${url}">Artikel zum Klima</a> und schau dir die Grafik an.</p>`);
    dt.setData("text/plain", "Lies den Artikel zum Klima und schau dir die Grafik an.");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, KLIMA);
  await expect(mat.locator("a")).toHaveAttribute("href", KLIMA);
  await r1.locator("input.bimg-input").setInputFiles([{ name: "grafik.png", mimeType: "image/png", buffer: makePng(320, 200, (x, y) => [x & 255, 120, y & 255]) }]);
  await expect(r1.locator(".bimg")).toHaveCount(1, { timeout: 30_000 });
  await r1.locator("input.bfile-input").setInputFiles([{ name: "Klima-Daten.pdf", mimeType: "application/pdf", buffer: PDFR }]);
  await expect(r1.locator(".bfile")).toHaveCount(1);
  // Aufgabe 2: Tabelle mit Auftrag; Aufgabe 3: Lückentext ohne Vorgaben (die KI bekommt die Lösungen automatisch)
  await tp.fill("#bq-2", "Nenne zwei Folgen des Klimawandels.");
  await tp.fill("#bs-2", SOLR2);
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "table"); await tp.fill("#bc-2", "Folge; Region"); await tp.fill("#br-2", "2");
  await tp.fill("#bq-3", "Ergänze den Text.");
  await bEdit(tp, 3, "ans"); await tp.selectOption("#bt-3", "gap");
  await tp.locator("#b-rows > tr").nth(2).locator("input.bgap-mode[value=free]").check();
  await tp.fill("#bg-3", "Das wichtigste Treibhausgas ist [Kohlendioxid|CO2]. Es entsteht beim Verbrennen von [Kohle].");
  // Jahrgangsstufe: Pflicht – danach richtet die KI die Sprache von Checkliste, Lösungsteil und Hinweisen aus
  await expect(tp.locator("#b-grade-hint")).toContainText("in einer Sprache, die zu diesem Alter passt");
  await tp.selectOption("#b-grade", "10");
  await mockReset();
  await tp.click("#b-gen");
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-img")).toHaveText("1 Bild und 1 PDF-Datei sind gespeichert.", { timeout: 60_000 });
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");

  /* ---- Checkliste: Vorschlag der KI des Feibeitsblatts (Notlösung auf Klick; Lückentext ohne Punkte) → ändern → bestätigen ---- */
  await expect(tp.locator("#b-ck")).toBeVisible();
  await ckFallback(tp);
  await expect(tp.locator("#ck-grade")).toHaveValue("10");
  const draft1 = expectedChecklist(SOLR1), draft2 = expectedChecklist(SOLR2);
  await expect(tp.locator("#ck-1")).toHaveValue(draft1.join("\n"));
  await expect(tp.locator("#ck-2")).toHaveValue(draft2.join("\n"));
  await expect(tp.locator("#ck-3")).toHaveCount(0);   // Lückentext: jede Lücke ist ein Punkt – keine Checkliste
  await expect(tp.locator("#ck-list .cktask").nth(2).locator(".fhint")).toHaveText("Lückentext: Jede Lücke ist ein Punkt – die KI prüft die Lücken anhand Ihrer Lösungen. Eine Checkliste brauchen Sie hier nicht.");
  await expect(tp.locator("#ck-state")).toHaveText("Vorschlag der KI des Feibeitsblatts (Notlösung, nicht von Claude) – noch nicht gespeichert. Bitte prüfen und ändern Sie die Punkte; erst mit „Checkliste bestätigen“ gilt die Checkliste (KI-Feedback, Lösungs-PDF der Schüler:innen, QR-Code).");
  const ckPrompt = (await mockRequests("checklist"))[0].messages.find((m) => m.role === "user").content;
  expect(ckPrompt).toContain("Lerngruppe: Klasse 10 (Sekundarstufe I)");   // die Jahrgangsstufe
  expect(ckPrompt).toContain("Vorschläge der Lehrkraft für die Checkliste (mach sie konkret und ergänze, was fehlt):\n<<<\n" + SOLR1 + "\n>>>");
  expect(ckPrompt).not.toMatch(/Kohlendioxid|CO2|Kohle\b/);   // nie die Lösungen des Lückentexts
  await expect(tp.locator("#so-box")).toBeVisible();
  await expect(tp.locator("#so-state")).toHaveText("Noch kein Lösungsteil. Lassen Sie Claude die Musterlösungen, Informationen zur Sachlage und Fachbegriffe schreiben („Mit Claude schreiben“ oben – Claude schreibt sie zusammen mit der Checkliste), oder tragen Sie ihn selbst ein.");
  const CKR1 = [draft1[0], "Du nennst Kohlendioxid.", "Du nennst Methan."];
  await shot(tp, "7r-checkliste-vorschlag");
  await confirmChecklist(tp, { solution: false, edit: () => tp.fill("#ck-1", CKR1.join("\n")) });
  const ckPut = (await t.calls((r) => r.method === "PUT" && r.path === `/api/teacher/sheets/${code}/checklist`))[0];
  expect(JSON.parse(ckPut.reqBody)).toEqual({ ai: true, tasks: [{ n: 1, points: CKR1 }, { n: 2, points: draft2 }, { n: 3, points: [] }], grade: 10, sheetVersion: 1 });
  await expect(tp.locator("#ck-state")).toHaveText(/^Gespeicherte Checkliste vom \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr – sie ist die Grundlage des KI-Feedbacks und steht in der Lösungs-PDF der Schüler:innen; über den QR-Code ist sie sichtbar\.$/);
  /* ---- Lösungsteil: Notlösung auf Klick (passend zur bestätigten Checkliste) → bestätigen ---- */
  expect(await mockCount("solution")).toBe(0);   // nach dem Bestätigen fragt das Feibeitsblatt keine KI von selbst
  await soFallback(tp);
  const soExp = expectedSolution([1, 2]);
  await expect(tp.locator("#so-1")).toHaveValue(soExp.tasks[0].text);
  await expect(tp.locator("#so-2")).toHaveValue(soExp.tasks[1].text);
  await expect(tp.locator("#so-3")).toHaveCount(0);   // Lückentext: in der Lösungs-PDF stehen die Lösungswörter
  await expect(tp.locator("#so-sach")).toHaveValue(soExp.sachlage);
  await expect(tp.locator("#so-t-1")).toHaveValue(soExp.terms[0].t);
  await expect(tp.locator("#so-state")).toHaveText("Vorschlag der KI des Feibeitsblatts (Notlösung, nicht von Claude) – noch nicht bestätigt. Bitte prüfen und ändern Sie ihn; erst mit „Lösungsteil bestätigen“ steht er in der Lösungs-PDF der Schüler:innen.");
  const soPrompt = (await mockRequests("solution"))[0].messages.find((m) => m.role === "user").content;
  expect(soPrompt).toContain("Lerngruppe: Klasse 10 (Sekundarstufe I)");
  for (const p of CKR1) expect(soPrompt).toContain(p);   // die bestätigten Punkte (mit der Änderung)
  // ein zweiter Fachbegriff von Hand
  await tp.fill("#so-t-2", "Treibhausgas");
  await tp.fill("#so-d-2", "Ein Gas, das Wärme in der Atmosphäre zurückhält.");
  await shot(tp, "7r-loesungsteil");
  await tp.click("#so-save");
  await expect(tp.locator("#so-status")).toHaveText("Lösungsteil bestätigt.");
  const soPut = (await t.calls((r) => r.method === "PUT" && r.path === `/api/teacher/sheets/${code}/solution`))[0];
  expect(JSON.parse(soPut.reqBody)).toEqual({ ai: true, tasks: [{ n: 1, text: soExp.tasks[0].text }, { n: 2, text: soExp.tasks[1].text }], sachlage: soExp.sachlage,
    terms: [soExp.terms[0], { t: "Treibhausgas", d: "Ein Gas, das Wärme in der Atmosphäre zurückhält." }], sheetVersion: 1 });
  await expect(tp.locator("#so-state")).toHaveText(/^Bestätigter Lösungsteil vom \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr – die Schüler:innen bekommen ihn nach ihrer Abgabe in ihrer Lösungs-PDF\.$/);
  const pub = await (await tp.request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.aiTasks).toEqual([1, 2, 3]);   // Text und Tabelle mit Checkliste, der Lückentext immer
  for (const x of [...CKR1, soExp.sachlage, "Musterlösung", "Kohlendioxid"]) expect(JSON.stringify(pub)).not.toContain(x);   // nie öffentlich im Blatt

  /* ---- Schüler:in: prüfen lassen (erst rot, dann grün), Hinweise, Lückentext bis zum Vorsagen, bis keine Prüfung mehr übrig ist ---- */
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "kim", nachname: "kl", geb: "--03-04", klasse: "10a" });
  const R1a = "Die Sonnenstrahlung erwärmt die Erde.", R1b = " Kohlendioxid und Methan halten die Wärme zurück.";
  await typeAt(page, "#a-1", R1a);
  const cells = page.locator("#a-2 textarea.tcell:not(.measure)");
  await cells.nth(0).click(); await page.keyboard.type("Meeresspiegel steigt");
  await cells.nth(1).click(); await page.keyboard.type("Küsten");
  const gaps = page.locator("#a-3 input.ginput");
  await gaps.nth(0).click(); await page.keyboard.type("Sauerstoff");
  await gaps.nth(1).click(); await page.keyboard.type("Holz");
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_FIRST);
  for (let n = 1; n <= 3; n++) await expect(page.locator("#fbt-btn-" + n)).toHaveText(CK_BTN_FIRST);
  await mockReset();
  const dlgText = await (async () => { let x = ""; await requestFeedback(page, async () => { x = await page.locator("#dlg-text").textContent(); }); return x; })();
  expect(dlgText).toContain("Die KI vergleicht deine Antwort mit der Checkliste deiner Lehrkraft und zeigt dir, was schon passt (grün), was noch fehlt (orange) und wo noch etwas Falsches steht (rot).");
  const fb1 = JSON.parse((await s.calls((r) => r.path === "/api/feedback"))[0].reqBody);
  expect(fb1).toMatchObject({ only: [1, 2, 3], v: 2, tries: [1, 1, 1] });
  // Aufgabe 1: orange, was fehlt (Fragezeichen), grün, was passt (Häkchen); Lückentext: rot, was eingesetzt, aber falsch ist (Kreuz)
  const TAB1 = "Folge | Region\nMeeresspiegel steigt | Küsten";
  expect(await checkOf(page, 1)).toEqual({ visible: true, head: "Checkliste deiner Lehrkraft – Prüfung 1 von 5", items: ckItems(CKR1, R1a), note: ckNoteOf([true, false, false], 1), hint: null, hintBtn: true });
  expect(expectedCheck(CKR1, R1a)).toEqual([true, false, false]);
  expect(await checkOf(page, 2)).toMatchObject({ head: "Checkliste deiner Lehrkraft – Prüfung 1 von 5", items: ckItems(draft2, TAB1) });
  // Lückentext: je Lücke ein Punkt mit dem eingesetzten Wort
  expect(await checkOf(page, 3)).toMatchObject({ head: "Deine Lücken – Prüfung 1 von 3",
    items: [[false, "Lücke 1: „Sauerstoff“", "Falsches Wort: "], [false, "Lücke 2: „Holz“", "Falsches Wort: "]], note: "Ändere die rot markierten Lücken. Du hast noch zwei Versuche." });
  await expect(page.locator("#fb-1 li.ck-miss").first()).toHaveCSS("color", CK_ORANGE);
  await expect(page.locator("#fb-1 li.ck-ok")).toHaveCSS("color", GREEN);
  await expect(page.locator("#fb-3 li.ck-wrong")).toHaveCount(2);
  await expect(page.locator("#fb-3 li.ck-wrong").first()).toHaveCSS("color", RED);
  await expect(page.locator("#fb-3 li.ck-wrong svg.ck-ico circle")).toHaveCount(0);   // Kreuz, kein Fragezeichen
  const checkPrompt = (await mockRequests("check"))[0].messages.find((m) => m.role === "user").content;
  expect(checkPrompt).toContain("Checkliste (Punkte 1 bis 3):\n<<<\n" + CKR1.map((x, k) => (k + 1) + ". " + x).join("\n") + "\n>>>");
  expect(checkPrompt).toContain("Zu beurteilende Lücken (je Zeile „Lücke n: eingesetztes Wort“):\n<<<\nLücke 1: Sauerstoff\nLücke 2: Holz\n>>>");
  await shot(page, "7r-ki-feedback");
  // ausführlichere Hinweise (einmal je Prüfung)
  await page.click("#ckb-1");
  await expect(page.locator("#ckh-1 .ck-hint-text")).toHaveText(expectedHint([true, false, false]), { timeout: 60_000 });
  expect(JSON.parse((await s.calls((r) => r.path === "/api/feedback"))[1].reqBody)).toMatchObject({ only: [1], mode: "hint", hint: { ok: [true, false, false] }, tries: [1, 0, 0] });
  // unverändert erneut prüfen: nichts geht raus
  await page.click("#fbt-btn-1");
  await expect(page.locator("#fbt-st-1")).toHaveText("Du hast deine Antwort seit dem letzten KI-Feedback nicht verändert. Überarbeite sie zuerst – dann lohnt sich eine neue Prüfung.");
  expect((await s.calls((r) => r.path === "/api/feedback")).length).toBe(2);
  // das Schlüsselwort ergänzen → grün
  await typeAt(page, "#a-1", R1b);
  await checkAgain(page, 1);
  expect(await checkOf(page, 1)).toMatchObject({ head: "Checkliste deiner Lehrkraft – Prüfung 2 von 5", items: ckItems(CKR1, R1a + R1b), note: ckNoteOf([true, true, true], 2), hint: null });
  expect(expectedCheck(CKR1, R1a + R1b)).toEqual([true, true, true]);
  await expect(page.locator("#fbt-btn-1")).toHaveText(ckBtnText(2, 3));
  // Lückentext: zweiter Versuch (Lücke 1 jetzt richtig – ein weiteres richtiges Wort der Lehrkraft), dritter Versuch sagt das richtige Wort vor
  await gaps.nth(0).fill("CO2");
  await gaps.nth(1).fill("Holzkohle");
  await checkAgain(page, 3);
  expect(await checkOf(page, 3)).toMatchObject({ head: "Deine Lücken – Prüfung 2 von 3", items: [[true, "Lücke 1: „CO2“", "Erfüllt: "], [false, "Lücke 2: „Holzkohle“", "Falsches Wort: "]],
    note: "Ändere die rot markierten Lücken. Du hast noch einen Versuch – danach wird dir das richtige Wort vorgesagt." });
  await gaps.nth(1).fill("Erdöl");
  await checkAgain(page, 3);
  expect(JSON.parse((await s.calls((r) => r.path === "/api/feedback")).at(-1).reqBody)).toMatchObject({ only: [3], tries: [0, 0, 3] });
  expect(await checkOf(page, 3)).toMatchObject({ head: "Deine Lücken – Prüfung 3 von 3", items: [[true, "Lücke 1: „CO2“", "Erfüllt: "], [false, "Lücke 2: „Erdöl“ – richtig ist: „Kohle“", "Falsches Wort: "]],
    note: "Bei den Lücken, die noch nicht stimmen, steht jetzt das richtige Wort. Setze es ein, bevor du abgibst." });
  await expect(page.locator("#fbt-btn-3")).toHaveText("Keine KI-Prüfung mehr übrig");
  await expect(page.locator("#fbt-btn-3")).toBeDisabled();
  await gaps.nth(1).fill("Kohle");
  // Aufgabe 1 bis zur fünften Prüfung
  for (const [k, more] of [[3, " Das ist der Treibhauseffekt."], [4, " Er wird stärker."], [5, " Deshalb wird es wärmer."]].values()) {
    await typeAt(page, "#a-1", more);
    await checkAgain(page, 1);
    await expect(page.locator("#fb-1 .ck-head")).toHaveText("Checkliste deiner Lehrkraft – Prüfung " + k + " von 5");
    await expect(page.locator("#fbt-btn-1")).toHaveText(ckBtnText(k, 5 - k));
  }
  await expect(page.locator("#fbt-btn-1")).toHaveText("Keine KI-Prüfung mehr übrig");
  await expect(page.locator("#fbt-btn-1")).toBeDisabled();
  await expect(page.locator("#fb-1 .ck-note")).toHaveText("Deine Antwort erfüllt alle Punkte der Checkliste – prima!");
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);   // die Tabelle hat noch Prüfungen übrig
  const R1 = R1a + R1b + " Das ist der Treibhauseffekt. Er wird stärker. Deshalb wird es wärmer.";
  expect((await mockRequests()).map((r) => r.kind)).toEqual(["check", "hint", "check", "check", "check", "check", "check", "check"]);
  // Abgabe: nach der Abgabe geht nichts mehr an die KI; die Bestätigungsseite holt die Lösungen der Lehrkraft
  await page.click("#submit-btn");
  expect(await confirmDialog(page, "Jetzt abgeben?", true, { check: "none" })).toBe(SUBMIT_DLG_FB);
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  await expect(page.locator("#done-pdf")).not.toHaveAttribute("aria-disabled", "true");
  await shot(page, "7r-bestaetigung");
  const { buf, name } = await donePdf(page);
  expect(name).toMatch(new RegExp("^Feibeitsblatt-Loesungen-" + shown + "-\\d{4}-\\d\\d-\\d\\d\\.pdf$"));
  if (SOL_SHOTS) { await mkdir(SOL_SHOTS, { recursive: true }); await writeFile(join(SOL_SHOTS, "7r-loesungen.pdf"), buf); }
  const sol = buf.toString("latin1"), text = pdfShownText(buf);
  expect((await mockRequests()).length).toBe(8);   // keine KI-Anfrage nach der Abgabe
  // je Aufgabe: „Aufgabe n“ fett, Aufgabenstellung normal (/F1, seit 08.12.2026), Antwort, Checkliste (blau), Musterlösung (grün); Lückentext: „Lösung“ mit den Wörtern der Lehrkraft
  expect(pdfTextOps(sol).find((o) => o.text === "Erkläre den Treibhauseffekt.")).toMatchObject({ bold: false, size: 11 });
  expectSolPdf(sol, [{ answer: R1, points: CKR1, model: soExp.tasks[0].text }, { answer: TAB1, points: draft2, model: soExp.tasks[1].text },
    { points: [], model: "Das wichtigste Treibhausgas ist [Kohlendioxid]. Es entsteht beim Verbrennen von [Kohle].", gap: true }]);
  expect(pdfTaskText(sol, 3).text).toContain("Meine Antwort (abgegebene Fassung): Das wichtigste Treibhausgas ist [CO2]. Es entsteht beim Verbrennen von [Kohle].");
  expect(sol).toContain("0.894 0.929 0.988 rg 0.3 0.45 0.72 RG");   // blauer Kasten (Checkliste)
  expect(sol).toContain("0.894 0.957 0.878 rg 0.3 0.58 0.3 RG");    // grüner Kasten (Musterlösung)
  expect(sol).toContain("1 0.925 0.835 rg 0.88 0.52 0.14 RG");      // oranger Kasten (Fachbegriffe)
  expect(text).toContain("Informationen zur Sachlage " + soExp.sachlage);
  expect(text).toContain("Fachbegriffe • " + soExp.terms[0].t + " " + soExp.terms[0].d + " • Treibhausgas Ein Gas, das Wärme in der Atmosphäre zurückhält.");
  expect(text).toContain("Checkliste, Musterlösungen, Informationen zur Sachlage und Fachbegriffe hat deine Lehrkraft aus einem Vorschlag einer KI erstellt und geprüft.");
  for (const x of ["Prüfung 5 von 5", "Ausführlichere Hinweise", "Hinweis der Mock-KI", "Finale KI-R"]) expect(text, x).not.toContain(x);   // nie das KI-Feedback
  // Anhang: Material (Text, Link mit Link-Anmerkung), Bild als JPEG, die Seiten der PDF-Datei als Form-XObjects
  expect(text).toContain("Anhang: Material zu den Aufgaben");
  expect(text).toContain("Material zu Aufgabe 1 Lies den Artikel zum Klima (" + KLIMA + ") und schau dir die Grafik an.");
  expect(text).toContain("• Artikel zum Klima: " + KLIMA);
  expect(sol).toContain("/A << /S /URI /URI (" + KLIMA + ") >>");
  expect(sol).toMatch(/\/Subtype \/Image \/Width 320 \/Height 200 \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode/);
  expect(text).toContain("PDF-Datei „Klima-Daten.pdf“ zu Aufgabe 1 – Seite 1 von 2");
  expect(text).toContain("PDF-Datei „Klima-Daten.pdf“ zu Aufgabe 1 – Seite 2 von 2");
  expect((sol.match(/\/Type \/XObject \/Subtype \/Form/g) || []).length).toBeGreaterThanOrEqual(2);
  expect(sol).toMatch(/\/XObject << \/Fx1 \d+ 0 R >>/);
  pdfStructure(buf);
  await closePage(s);

  /* ---- Lehrkraft: die Prüfungen in den Details (Checkliste, Verlauf, Hinweise) und dieselbe Lösungs-PDF ---- */
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-sel-ckwarn")).toBeHidden();
  await tp.locator("#t-subs-body tr.main").first().click();
  const det = tp.locator("#t-subs-body tr.details:visible");
  const d1 = det.locator(".dtask").nth(0).locator(".dfb");
  await expect(d1.locator(".fb-head")).toHaveText(/^KI-Feedback: 5 von 5 Prüfungen \(zuletzt am \d\d\.\d\d\.\d{4}, \d\d:\d\d\)$/);
  await expect(d1.locator("ul.ck-list li .ck-text")).toHaveText(CKR1);
  await expect(d1.locator("ul.ck-list li.ck-ok")).toHaveCount(3);
  await expect(d1.locator(".fb-note")).toHaveText(["Checkliste bei der letzten Prüfung:", "Verlauf: Prüfung 1: 1 von 3 erfüllt · Prüfung 2: 3 von 3 erfüllt · Prüfung 3: 3 von 3 erfüllt · Prüfung 4: 3 von 3 erfüllt · Prüfung 5: 3 von 3 erfüllt",
    "Ausführlichere Hinweise zu Prüfung 1 (von einer KI erzeugt): " + expectedHint([true, false, false])]);
  const d3 = det.locator(".dtask").nth(2).locator(".dfb");
  await expect(d3.locator(".fb-head")).toHaveText(/^KI-Feedback: 3 von 3 Prüfungen/);
  await expect(d3.locator("ul.ck-list li .ck-text")).toHaveText(["Lücke 1", "Lücke 2 – richtig ist: „Kohle“"]);
  const [tdl] = await Promise.all([tp.waitForEvent("download"), det.locator("button.dpdf").click()]);
  const tbuf = await readFile(await tdl.path());
  expect(pdfShownText(tbuf)).toBe(text.replace("Meine Lösungen – ", "Lösungen – ").split("Meine Antwort (abgegebene Fassung):").join("Abgegebene Antwort:"));
  pdfStructure(tbuf);

  /* ---- Übersicht: ein Blatt ohne bestätigte Checkliste ist markiert – nach dem Bestätigen nicht mehr ---- */
  await tp.click("#t-new");
  await tp.fill("#b-title", "Ohne Checkliste");
  await tp.fill("#bq-1", "Was weißt du über Gletscher?");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#ck-save")).toBeEnabled({ timeout: 60_000 });
  await expect(tp.locator("#ck-state")).toHaveText("Noch nicht gespeichert. Lassen Sie Claude die Checkliste schreiben (oben) oder tragen Sie die Punkte selbst ein.");
  await expect(tp.locator("#ck-1")).toHaveValue("");   // ohne Vorschläge leer – keine KI-Anfrage
  const shown2 = (await tp.locator("#b-res-code").textContent()).trim(), code2 = shown2.replace("-", "");
  await tp.click("#b-res-back");   // unverändert, nicht bestätigt: ohne Rückfrage, aber mit Hinweis
  await expect(tp.locator("#t-sel-code")).toHaveText(shown2);
  await expect(tp.locator("#t-export-status")).toHaveText("Die Checkliste zu diesem Feibeitsblatt ist noch nicht bestätigt – ohne sie gibt es zu Text- und Tabellenaufgaben kein KI-Feedback, und in der Lösungs-PDF der Schüler:innen steht keine Checkliste. Sie können das unter „Checkliste und Lösungsteil bearbeiten“ nachholen.");
  const row2 = tp.locator("#t-sheets-body tr", { hasText: shown2 });
  await expect(row2.locator("span.ckmiss")).toHaveText("Checkliste und Lösungsteil fehlen");
  await expect(tp.locator("#t-sheets-body tr", { hasText: shown }).locator("span.ckmiss")).toHaveCount(0);
  await expect(tp.locator("#t-ckinfo")).toBeVisible();
  await expect(tp.locator("#t-ckinfo")).toContainText("fehlt noch die bestätigte Checkliste – zu ihren Text- und Tabellenaufgaben gibt es kein KI-Feedback, bis Sie sie bestätigen.");
  await expect(tp.locator("#t-ckinfo")).toContainText("Sie sind in der Liste markiert – wählen Sie ein Feibeitsblatt und dann „Checkliste und Lösungsteil bearbeiten“.");
  await expect(tp.locator("#t-sel-ckwarn")).toHaveText("Zu einer Text- bzw. Tabellenaufgabe gibt es noch keine bestätigte Checkliste – dort bekommen die Schüler:innen kein KI-Feedback, bis Sie sie bestätigen. " +
    "Es gibt noch keinen bestätigten Lösungsteil (Musterlösungen, Informationen zur Sachlage, Fachbegriffe) – die Lösungs-PDF der Schüler:innen enthält dann nur Antworten, Checkliste und Material. Holen Sie das unter „Checkliste und Lösungsteil bearbeiten“ nach.");
  expect((await (await tp.request.get("/api/sheet/" + shown2.replace("-", ""))).json()).sheet.aiFeedback).toBe(false);   // ohne bestätigte Checkliste kein KI-Feedback
  await expect(tp.locator("#t-ck-edit")).toHaveText("Checkliste und Lösungsteil bearbeiten");
  await tp.click("#t-ck-edit");
  await expect(tp.locator("#tv-analog")).toBeVisible();
  await expect(tp.locator("#ck-h1")).toHaveText("Checkliste");
  await expect(tp.locator("#ck-save")).toHaveText("Checkliste speichern");
  await expect(tp.locator("#ck-1")).toHaveValue("");
  await expect(tp.locator("#so-save")).toBeEnabled();
  /* ---- Mit Claude schreiben: der Knopf öffnet Unterricks (hier eine Attrappe) mit diesem Blatt; dort bestätigt die Lehrkraft Claudes
     Vorschlag, und Unterricks speichert per PUT mit by:"claude" (hier mit dem Schlüssel der Sitzung nachgestellt). Zurück in diesem Tab
     übernimmt der Editor den neuen Stand – ohne eine KI des Feibeitsblatts zu fragen ---- */
  await tp.context().route("https://unterricks.de/**", (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>Unterricks (Attrappe)</title>" }));
  await expect(tp.locator("#ck-claude")).toHaveAttribute("href", "https://unterricks.de/#/lk/feibeitsblatt/" + code2);
  const [pop] = await Promise.all([tp.waitForEvent("popup"), tp.click("#ck-claude")]);
  await pop.waitForURL("https://unterricks.de/#/lk/feibeitsblatt/" + code2);   // ein neuer Tab steht beim Ereignis womöglich noch auf about:blank
  expect(await pop.evaluate(() => window.opener)).toBeNull();   // rel="noopener"
  const auth = (await t.calls((r) => r.path === "/api/teacher/sheets/" + code2 + "/checklist" && !!r.auth)).pop().auth;
  const CLAUDE_CK = ["Du erklärst, dass Gletscher aus verdichtetem Schnee entstehen.", "Du nennst die Erderwärmung als Grund für das Abschmelzen."];
  const CLAUDE_SO = { tasks: [{ n: 1, text: "Gletscher entstehen, wenn Schnee über Jahre liegen bleibt und zu Eis verdichtet wird. Weil es wärmer wird, schmelzen viele Gletscher." }],
    sachlage: "Gletscher sind große Eismassen, die sich langsam bewegen.", terms: [{ t: "Gletscher", d: "Eine große Masse aus Eis, die aus Schnee entsteht." }] };
  let put = await tp.request.put(`/api/teacher/sheets/${code2}/checklist`, { headers: { authorization: auth }, data: { ai: true, by: "claude", grade: 10, tasks: [{ n: 1, points: CLAUDE_CK }] } });
  expect(put.status()).toBe(200);
  put = await tp.request.put(`/api/teacher/sheets/${code2}/solution`, { headers: { authorization: auth }, data: Object.assign({ ai: true, by: "claude" }, CLAUDE_SO) });
  expect(put.status()).toBe(200);
  expect((await put.json()).final).toMatchObject({ ai: true, by: "claude" });
  await pop.close();   // zurück in diesem Tab (Fokus bzw. Sichtbarkeit; hier zusätzlich ausgelöst – ein zweites Nachsehen ändert nichts)
  await tp.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(tp.locator("#ck-claude-status")).toHaveText("Der in Unterricks bestätigte Stand ist übernommen: Checkliste und Lösungsteil.");
  await expect(tp.locator("#ck-1")).toHaveValue(CLAUDE_CK.join("\n"));
  await expect(tp.locator("#ck-state")).toHaveText(/^Gespeicherte Checkliste vom \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr \(aus einem Vorschlag von Claude\) – sie ist die Grundlage des KI-Feedbacks /);
  await expect(tp.locator("#so-1")).toHaveValue(CLAUDE_SO.tasks[0].text);
  await expect(tp.locator("#so-sach")).toHaveValue(CLAUDE_SO.sachlage);
  await expect(tp.locator("#so-state")).toHaveText(/^Bestätigter Lösungsteil vom \d\d\.\d\d\.\d{4}, \d\d:\d\d Uhr \(aus einem Vorschlag von Claude\) – die Schüler:innen bekommen ihn /);
  expect(await t.calls((r) => r.method === "POST" && r.path.startsWith(`/api/teacher/sheets/${code2}/`))).toHaveLength(0);   // keine Notlösung gefragt
  // Ändert die Lehrkraft danach selbst etwas, bleibt die Herkunft „Claude“ erhalten
  await tp.fill("#ck-1", CLAUDE_CK.join("\n") + "\nDu nennst ein Beispiel aus den Alpen.");
  await tp.click("#ck-save");
  await expect(tp.locator("#ck-status")).toHaveText("Die Checkliste ist gespeichert.");
  const ckPut2 = (await t.calls((r) => r.method === "PUT" && r.path === `/api/teacher/sheets/${code2}/checklist`)).pop();
  expect(JSON.parse(ckPut2.reqBody)).toEqual({ ai: true, by: "claude", tasks: [{ n: 1, points: [...CLAUDE_CK, "Du nennst ein Beispiel aus den Alpen."] }], grade: 10, sheetVersion: 1 });
  await expect(tp.locator("#ck-state")).toContainText("(aus einem Vorschlag von Claude)");
  await tp.click("#ck-back");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await expect(row2.locator("span.ckmiss")).toHaveCount(0);
  await expect(tp.locator("#t-sel-ckwarn")).toBeHidden();
  expect((await (await tp.request.get("/api/sheet/" + shown2.replace("-", ""))).json()).sheet.aiTasks).toEqual([1]);
  // aufräumen: beide Blätter löschen
  for (const c of [shown2, shown]) {
    await tp.locator("#t-sheets-body tr", { hasText: c }).click();
    await expect(tp.locator("#t-sel-code")).toHaveText(c);
    await tp.click("#t-del-sheet");
    await confirmDialog(tp, "Feibeitsblatt löschen?");
    await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  }
  await closePage(t);
});

/* ---------- KI-Feedback je Aufgabe (Entscheidung der Lehrkraft vom 17.11.2026) ---------- */
test("7t KI-Feedback je Aufgabe: Buttons „KI-Feedback nur zu dieser Aufgabe“ nur bei Text- und Tabellenaufgaben mit bestätigter Checkliste (nicht bei nur einer solchen Aufgabe, nicht mit einem älteren Worker) → leer: kein Dialog, nichts gesendet; ausgelastet: Warten an der Aufgabe, der Button bleibt; Dialog nur vor der ersten Prüfung einer Aufgabe (Empfänger, nur diese Antwort mit only), erneute Prüfung ohne Dialog, unverändert keine → Erstversuch nur mit geprüften Aufgaben, bei der ersten Prüfung einer weiteren Aufgabe in derselben Zeile ersetzt; Neuladen und Zwischenstand-PDF behalten den Stand; der Button unten prüft nur geänderte, nicht leere Antworten; Abgabe (ohne Feedback: erste Fassung = abgegebene); Lehrkraft-Ansicht je Aufgabe; Lösungs-PDF", async ({ browser, request }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  // Blatt: 1 Text, 2 Tabelle, 3 und 4 Text (alle mit Auftrag), 5 Text (Checkliste beim Bestätigen geleert), 6 Foto
  const T7 = [
    { text: TASKS[0].text, solution: TASKS[0].solution },
    { text: "Erkläre zwei Begriffe in der Tabelle.", solution: "- Gewissen\n- Moral\n- Beispiel nennen" },
    { text: TASKS[1].text, solution: TASKS[1].solution },
    { text: "Wie fühlst du dich, wenn du etwas falsch gemacht hast?", solution: "- Gefühl benennen\n- Wiedergutmachung" },
    { text: "Was möchtest du noch sagen?", solution: "" },
    { text: "Fotografiere dein Plakat.", solution: "" },
  ];
  const P = T7.map((x) => expectedChecklist(x.solution || x.text));
  P[4] = [];   // die Lehrkraft leert die Checkliste zu Aufgabe 5 → dort kein KI-Feedback
  await tp.click("#t-new");
  await tp.fill("#b-title", "KI-Feedback je Aufgabe");
  for (let k = 4; k <= 6; k++) { await tp.click("#b-add"); await expect(tp.locator("#bq-" + k)).toBeFocused(); }   // die neue Zeile holt sich kurz danach den Fokus
  for (let i = 0; i < T7.length; i++) {
    await tp.fill("#bq-" + (i + 1), T7[i].text);
    if (T7[i].solution) await tp.fill("#bs-" + (i + 1), T7[i].solution);
  }
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "table");
  await tp.fill("#bc-2", "Begriff; Erklärung");
  await tp.fill("#br-2", "2");
  await bEdit(tp, 6, "ans"); await tp.selectOption("#bt-6", "photo");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await ckFallback(tp);   // der Vorschlag der Checkliste ist da (Notlösung auf Klick – eigene KI-Anfrage)
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  // noch nicht bestätigt: kein KI-Feedback (Entscheidung der Lehrkraft: „Kein KI-Feedback bis zur Bestätigung“)
  let pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.aiTasks).toEqual([]);
  expect(pub.sheet.aiFeedback).toBe(false);
  await confirmChecklist(tp, { edit: () => tp.fill("#ck-5", "") });
  // öffentlich nur die Nummern der Aufgaben mit KI-Feedback (nie Checkliste oder Auftrag; nie Foto oder Text ohne Checkliste)
  pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.aiTasks).toEqual([1, 2, 3, 4]);
  expect(pub.sheet.aiFeedback).toBe(true);
  for (const x of T7) for (const line of x.solution.split("\n").map((l) => l.replace(/^- /, "")).filter((l) => l.length >= 15)) expect(JSON.stringify(pub)).not.toContain(line);
  for (const p of P.flat()) expect(JSON.stringify(pub)).not.toContain(p);

  const ANS = {
    a1: "Das Gewissen ist eine innere Instanz.",
    cells: ["Gewissen", "innere Stimme", "Moral", "Regeln für alle"],
    a3: "Ich habe einmal gelogen.",
    a4: "Ich fühle mich schlecht.",
    a5: "Danke für die Stunde.",
    rev1: " Es unterscheidet zwischen gut und böse.",
    rev3: " Die Begründung: Lügen ist unfair.",
  };
  const A2T = "Begriff | Erklärung\n" + ANS.cells[0] + " | " + ANS.cells[1] + "\n" + ANS.cells[2] + " | " + ANS.cells[3];
  // Plausibilität der Testdaten: gemischte Ergebnisse, die Überarbeitung von Aufgabe 1 erfüllt einen Punkt mehr
  expect(expectedCheck(P[0], ANS.a1)).toEqual([false, false, true]);
  expect(expectedCheck(P[0], ANS.a1 + ANS.rev1)).toEqual([false, true, true]);
  expect(expectedCheck(P[1], A2T)).toEqual([true, true, false]);
  const CK_HOW = "Die KI vergleicht deine Antwort mit der Checkliste deiner Lehrkraft und zeigt dir, was schon passt (grün), was noch fehlt (orange) und wo noch etwas Falsches steht (rot). " +
    "Zu jeder Aufgabe kannst du dir bis zu 5-mal ein KI-Feedback holen (beim Lückentext 3-mal) – nach jedem auch ausführlichere Hinweise.";
  const listN = (a) => (a.length === 1 ? String(a[0]) : a.slice(0, -1).join(", ") + " und " + a[a.length - 1]);
  const rsTo = (nums) => RS_MOCK.replace("Deine Antworten gehen", nums.length === 1 ? "Nur deine Antwort zu Aufgabe " + nums[0] + " geht" : "Nur deine Antworten zu den Aufgaben " + listN(nums) + " gehen");
  // Dialog vor der ersten Prüfung: (übersprungene Aufgaben,) Freiwilligkeit, Empfänger, wie die Prüfung läuft, Erstversuch
  const ckDlg = (nums, skipped = []) => (skipped.length ? (skipped.length === 1 ? "Aufgabe " + skipped[0] + " geht" : "Die Aufgaben " + listN(skipped) + " gehen") +
    " diesmal nicht mit (noch leer oder seit dem letzten KI-Feedback unverändert).\n" : "") + FB_VOLUNTARY + "\n" + rsTo(nums) + "\n" + CK_HOW + " " +
    (nums.length === 1 ? "Deine Antwort beim ersten KI-Feedback wird" : "Deine Antworten beim ersten KI-Feedback werden") +
    " als erste Fassung gespeichert, verschlüsselt an deine Lehrkraft übermittelt (als Erstversuch) und später mit abgegeben.";
  const CK_SAME_ONE = "Du hast deine Antwort seit dem letzten KI-Feedback nicht verändert. Überarbeite sie zuerst – dann lohnt sich eine neue Prüfung.";
  const btnOf = (page, n) => page.locator("#fbt-btn-" + n);
  const expectBtn = async (page, n, used, enabled) => {
    const txt = ckBtnText(used, 5 - used);
    await expect(btnOf(page, n)).toHaveText(txt);
    await expect(btnOf(page, n)).toHaveAccessibleName(txt + " – Aufgabe " + n);   // sichtbarer Text samt Nummer der Aufgabe
    if (enabled) await expect(btnOf(page, n)).toBeEnabled(); else await expect(btnOf(page, n)).toBeDisabled();
  };
  // Box einer Aufgabe nach k Prüfungen (Mock-KI: erfüllt, wenn die Antwort das Schlüsselwort enthält)
  const expectBox = async (page, n, used, answer) => {
    const oks = expectedCheck(P[n - 1], answer);
    expect(await checkOf(page, n), "Aufgabe " + n).toMatchObject({ visible: true, head: "Checkliste deiner Lehrkraft – Prüfung " + used + " von 5", items: ckItems(P[n - 1], answer), note: ckNoteOf(oks, used) });
  };
  const oksOf = (f) => f.checks.map((c) => c.ok);
  const draftOf = (pg) => pg.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")); return k ? JSON.parse(localStorage.getItem(k)) : null; });
  const steps = (pg) => pg.locator("#ed-steps-list li");
  const curStep = (pg) => pg.evaluate(() => Array.from(document.querySelectorAll("#ed-steps-list li")).findIndex((li) => li.classList.contains("cur")) + 1);
  const fbPosts = async (x) => (await x.calls((e) => e.path === "/api/feedback" && e.method === "POST")).map((e) => ({ status: e.status, body: JSON.parse(e.reqBody || "{}"), res: e.body }));
  const firstOk = async (x) => (await x.calls((e) => e.path === "/api/submit" && e.status === 200)).map((e) => JSON.parse(e.reqBody || "{}")).filter((b) => b.stage === "first");
  const checkNrs = async () => (await mockRequests("check")).map((r) => parsePrompt(r.messages.find((m) => m.role === "user").content).filter((b) => b.answer).map((b) => b.nr));
  const priv = await teacherPriv();
  const rowsOf = () => d1Query(`SELECT id, stage, attempt, received_at, envelope, final_env, final_at FROM submissions WHERE sheet_code='${code}' ORDER BY id`);
  const nulls = (n) => Array(n).fill(null);

  /* ---------- Schüler:in Kai ---------- */
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "kai", nachname: "je", geb: "--03-03", klasse: "8c" });
  // Buttons nur bei den Aufgaben 1–4 (Text und Tabelle mit Checkliste): Text in der Zeile der Rechtschreibprüfung, Tabelle in einer eigenen Zeile
  await expect(page.locator(".fbtbtn")).toHaveCount(4);
  for (let n = 1; n <= 4; n++) await expectBtn(page, n, 0, true);
  await expect(page.locator("#t-1 .checkrow").locator(".ltbtn, .fbtbtn")).toHaveCount(2);
  await expect(page.locator("#t-2 .checkrow.fbt-row #fbt-btn-2")).toHaveCount(1);
  await expect(page.locator("#t-2 .ltbtn")).toHaveCount(0);
  await expect(page.locator("#t-5 .fbtbtn, #t-6 .fbtbtn")).toHaveCount(0);
  await expect(page.locator("#t-5 .ltbtn")).toHaveCount(1);
  for (let n = 1; n <= 4; n++) await expect(page.locator("#fbt-st-" + n)).toHaveAttribute("role", "status");
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_FIRST);
  await expect(page.locator("#fin-text")).toHaveText(FIN_TEXT);
  await expect(steps(page)).toHaveText(STEPS_AI);
  expect(await curStep(page)).toBe(1);
  // Datenschutz unter dem Button: beide Wege; der Erstversuch wird bei der ersten Prüfung einer weiteren Aufgabe ersetzt
  await expect(page.locator("#privacy")).toContainText("Das KI-Feedback ist freiwillig: Nur wenn du auf „KI um ein Feedback bitten“ oder bei einer Aufgabe auf „" + CK_BTN_FIRST + "“ klickst, " +
    "gehen deine Antworten an eine KI – sie vergleicht sie mit der Checkliste deiner Lehrkraft (beim Button einer Aufgabe nur deine Antwort zu dieser Aufgabe); vor dem ersten KI-Feedback zu einer Aufgabe fragt diese Seite nach.");
  await expect(page.locator("#privacy")).toContainText("Er enthält nur die Aufgaben, zu denen du schon KI-Feedback hast, und wird ersetzt, sobald du zu einer weiteren Aufgabe KI-Feedback bekommst.");
  await expectOnlyTtShort(page, "Schreibbereich mit Buttons je Aufgabe");
  await mockReset();

  // leere Antwort: kein Dialog, nichts gesendet – keine Prüfung verschenkt
  await btnOf(page, 1).click();
  await expect(page.locator("#fbt-st-1")).toHaveText("Schreibe zuerst eine Antwort zu Aufgabe 1.");
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  await expectBtn(page, 1, 0, true);
  expect(await fbPosts(s)).toEqual([]);

  // Antworten (Aufgabe 4 bleibt vorerst leer), Foto zu Aufgabe 6
  await typeAt(page, "#a-1", ANS.a1);
  const cells = page.locator("#a-2 textarea.tcell:not(.measure)");
  for (let k = 0; k < 4; k++) { await cells.nth(k).click(); await page.keyboard.type(ANS.cells[k]); }
  await typeAt(page, "#a-3", ANS.a3);
  await page.locator("#a-6 input.photo-file").nth(1).setInputFiles({ name: "plakat.png", mimeType: "image/png", buffer: makePng(400, 300, [30, 140, 90]) });
  await expect(page.locator("#a-6 .photo-stat")).toHaveText("Foto übernommen.");

  // ausgelastet (429 ai_busy): Warten an der Aufgabe, alle Feedback-Buttons gesperrt; „Nicht länger warten“ → der Button bleibt (keine Prüfung verbraucht)
  await page.route("**/api/feedback", (route) => route.fulfill({ status: 429, contentType: "application/json", headers: { "retry-after": "30" },
    body: JSON.stringify({ ok: false, error: "Gerade fragen sehr viele gleichzeitig.", code: "ai_busy", aiCode: "BUSY", retryAfter: 30 }) }));
  await btnOf(page, 3).click();
  expect(await confirmDialog(page, "KI-Feedback zu Aufgabe 3 anfordern?")).toBe(ckDlg([3]));
  await expect(page.locator("#fbt-wait-3")).toBeVisible();
  await expect(page.locator("#fbt-wait-num-3")).toHaveText(/^Nächster Versuch in \d+ s$/);
  await expect(page.locator("#fbt-st-3")).toContainText("die KI ist ausgelastet. Nächster Versuch automatisch in etwa");
  await expect(page.locator("#fbt-st-3")).toContainText("(Versuch 2 von 5)");
  await expect(page.locator("#fb-wait")).toBeHidden();
  await expect(page.locator("#fb-status")).toHaveText("");
  for (const n of [1, 2, 3, 4]) await expect(btnOf(page, n)).toBeDisabled();   // immer nur eine Anfrage
  await expect(page.locator("#fb-btn")).toBeDisabled();
  expect(await curStep(page)).toBe(2);
  await expect(page.locator("#fbt-wait-stop-3")).toHaveAccessibleName("Nicht länger warten – KI-Feedback zu Aufgabe 3");
  await page.click("#fbt-wait-stop-3");
  await expect(page.locator("#fbt-st-3")).toHaveText("Du wartest nicht länger. Deine Antworten bleiben gespeichert – du kannst das KI-Feedback später noch einmal anfordern.");
  await expect(page.locator("#fbt-wait-3")).toBeHidden();
  for (const n of [1, 2, 3, 4]) await expectBtn(page, n, 0, true);
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_FIRST);
  await expect(page.locator("#fb-btn")).toBeEnabled();
  await page.unroute("**/api/feedback");
  let posts = await fbPosts(s);
  expect(posts.map((p) => p.status)).toEqual([429]);
  expect(posts[0].body).toEqual({ code, answers: ["", "", ANS.a3, "", "", ""], recipients: posts[0].body.recipients, only: [3], v: 2, tries: [0, 0, 1, 0, 0, 0], sv: 1 });
  expect(await mockCount("check")).toBe(0);

  // Aufgabe 1 einzeln: Dialog mit Empfängern (nur diese Antwort), Freiwilligkeit wie bisher – keine Wörter zur Tippzeit-Messung
  await btnOf(page, 1).click();
  await expect(page.locator("#dlg.open")).toBeVisible();
  await expectOnlyTtShort(page, "Dialog „KI-Feedback zu Aufgabe 1 anfordern?“");
  await expect(page.locator("#dlg-ok")).toHaveText("Feedback anfordern");
  await expect(page.locator("#dlg-cancel")).toHaveText("Weiterschreiben");
  expect(await confirmDialog(page, "KI-Feedback zu Aufgabe 1 anfordern?")).toBe(ckDlg([1]));
  await expect(page.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#fb-1")).toBeFocused();   // Fokus in die Box der Aufgabe (nicht ans Blattende)
  await expectBox(page, 1, 1, ANS.a1);
  for (const n of [2, 3, 4, 5, 6]) await expect(page.locator("#t-" + n + " .fbbox")).toBeHidden();
  await expectBtn(page, 1, 1, true);   // erneut prüfen geht (bis zu fünfmal)
  for (const n of [2, 3, 4]) await expectBtn(page, n, 0, true);
  await expect(page.locator("#fbt-st-3")).toHaveText("Du wartest nicht länger. Deine Antworten bleiben gespeichert – du kannst das KI-Feedback später noch einmal anfordern.");   // nur die Statuszeile der angefragten Aufgabe ändert sich
  await expect(page.locator("#fbt-st-1")).toHaveText("");
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  await expect(page.locator("#fb-btn")).toBeEnabled();
  await expect(page.locator("#revise-hint")).toHaveText(CK_REVISE);
  await expect(page.locator("#fin-text")).toHaveText(FIN_TEXT_AGAIN);
  await expect(page.locator("#submit-hint")).toHaveText(SUBMIT_HINT_FB);
  expect(await curStep(page)).toBe(3);
  await expectOnlyTtShort(page, "Schreibbereich nach dem KI-Feedback zu Aufgabe 1");
  posts = await fbPosts(s);
  expect(posts.map((p) => p.status)).toEqual([429, 200]);
  expect(Object.keys(posts[1].body).sort()).toEqual(["answers", "code", "only", "recipients", "sv", "tries", "v"]);
  expect(posts[1].body).toMatchObject({ code, answers: [ANS.a1, "", "", "", "", ""], only: [1], v: 2, tries: [1, 0, 0, 0, 0, 0] });   // nur diese Antwort, die übrigen ""
  let ms = await mockRequests("check");
  expect(ms).toHaveLength(1);
  const user1 = ms[0].messages.find((m) => m.role === "user").content;
  expect(parsePrompt(user1).filter((b) => b.answer).map((b) => [b.nr, b.answer])).toEqual([[1, ANS.a1]]);
  expect(user1).toContain("(Nummern: 1):");
  for (const x of [ANS.a3, ANS.cells[1], T7[2].text]) expect(user1).not.toContain(x);

  // Erstversuch: nur Aufgabe 1 (erste Fassung und Prüfung), die übrigen null
  await expect.poll(async () => (await firstOk(s)).length, { timeout: 30_000 }).toBe(1);
  const attempt = (await firstOk(s))[0].attempt;
  expect(attempt).toMatch(ATTEMPT);
  let rows = await rowsOf();
  expect(rows.map((r) => [r.stage, r.attempt])).toEqual([["first", attempt]]);
  const row1 = rows[0];
  let fp = await openEnvelope(priv, JSON.parse(row1.envelope));
  expect(fp).toMatchObject({ v: 1, stage: "first", sheetCode: code, person: { vorname: "Kai", nachname: "Je", geburtsdatum: "--03-03", klasse: "8c" }, submittedAt: null });
  expect(fp.answers).toEqual([{ first: ANS.a1, final: null }, ...Array(5).fill({ first: null, final: null })]);
  expect(fp.feedback[0]).toMatchObject({ v: 2, kind: "list", points: P[0] });
  expect(oksOf(fp.feedback[0])).toEqual([expectedCheck(P[0], ANS.a1)]);
  expect(fp.feedback.slice(1)).toEqual(nulls(5));
  expect(fp.feedbackAts).toEqual([fp.feedbackAt, ...nulls(5)]);
  expect(fp.typing.v).toBe(1);
  expect(typeof fp.typing.answers[0].first).toBe("string");
  expect(fp.typing.answers.slice(1)).toEqual(Array(5).fill({ first: null, final: null }));
  expect(JSON.stringify(fp)).not.toContain(ANS.a3);   // Datensparsamkeit: unfertige Antworten anderer Aufgaben kommen erst mit der Abgabe

  // unverändert: keine neue Prüfung (nichts gesendet); überarbeitet: Prüfung 2 ohne Dialog – der Erstversuch bleibt (keine weitere Aufgabe)
  await btnOf(page, 1).click();
  await expect(page.locator("#fbt-st-1")).toHaveText(CK_SAME_ONE);
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  expect((await fbPosts(s)).length).toBe(2);
  await typeAt(page, "#a-1", ANS.rev1);
  await checkAgain(page, 1);
  await expectBox(page, 1, 2, ANS.a1 + ANS.rev1);
  await expectBtn(page, 1, 2, true);
  posts = await fbPosts(s);
  expect(posts[2].body).toMatchObject({ answers: [ANS.a1 + ANS.rev1, "", "", "", "", ""], only: [1], tries: [2, 0, 0, 0, 0, 0] });
  await page.waitForTimeout(700);
  expect((await firstOk(s)).length).toBe(1);

  // Aufgabe 2 (Tabelle) einzeln – während die Anfrage läuft: nur die Zellen der Tabelle schreibgeschützt, alle Feedback-Buttons gesperrt
  let release; const held = new Promise((r) => { release = r; });
  await page.route("**/api/feedback", async (route) => { await held; await route.continue(); });
  await btnOf(page, 2).click();
  expect(await confirmDialog(page, "KI-Feedback zu Aufgabe 2 anfordern?")).toBe(ckDlg([2]));
  await expect(page.locator("#fbt-st-2")).toHaveText("Die KI prüft deine Antwort … das kann bis zu einer Minute dauern.");
  expect(await page.evaluate(() => [document.getElementById("a-1").readOnly, document.getElementById("a-3").readOnly, document.getElementById("a-5").readOnly,
    ...Array.from(document.querySelectorAll("#a-2 textarea.tcell:not(.measure)"), (c) => c.readOnly)])).toEqual([false, false, false, true, true, true, true]);
  for (const n of [1, 2, 3, 4]) await expect(btnOf(page, n)).toBeDisabled();
  await expect(page.locator("#fb-btn")).toBeDisabled();
  await expect(page.locator("#ckb-1")).toBeDisabled();   // auch „Ausführlichere Hinweise erhalten“
  expect(await curStep(page)).toBe(2);
  release();
  await expect(page.locator("#t-2 .fbbox")).toBeVisible({ timeout: 60_000 });
  await page.unroute("**/api/feedback");
  await expect(page.locator("#fb-2")).toBeFocused();
  await expectBox(page, 2, 1, A2T);
  await expectBox(page, 1, 2, ANS.a1 + ANS.rev1);   // die Prüfungen zu Aufgabe 1 bleiben
  expect(await page.evaluate(() => Array.from(document.querySelectorAll("#a-2 textarea.tcell:not(.measure)"), (c) => c.readOnly))).toEqual([false, false, false, false]);
  await expectBtn(page, 2, 1, true);
  for (const n of [3, 4]) await expectBtn(page, n, 0, true);
  posts = await fbPosts(s);
  expect(posts[3].body).toMatchObject({ code, answers: ["", A2T, "", "", "", ""], only: [2], tries: [0, 1, 0, 0, 0, 0] });
  ms = await mockRequests("check");
  expect(await checkNrs()).toEqual([[1], [1], [2]]);
  expect(ms[2].messages.find((m) => m.role === "user").content).toContain("Antwort als Tabelle mit den Spalten: Begriff, Erklärung");

  // Erstversuch ersetzt: dieselbe Zeile (gleiche Kennung), jetzt mit den Aufgaben 1 (erste Fassung = bei der ersten Prüfung, beide Prüfungen) und 2
  await expect.poll(async () => (await firstOk(s)).length, { timeout: 30_000 }).toBe(2);
  expect((await firstOk(s)).map((b) => b.attempt)).toEqual([attempt, attempt]);
  rows = await rowsOf();
  expect(rows.map((r) => [r.id, r.stage, r.attempt])).toEqual([[row1.id, "first", attempt]]);
  expect(rows[0].envelope).not.toBe(row1.envelope);
  expect(rows[0].received_at).toBeGreaterThanOrEqual(row1.received_at);
  fp = await openEnvelope(priv, JSON.parse(rows[0].envelope));
  expect(fp.answers).toEqual([{ first: ANS.a1, final: null }, { first: A2T, final: null }, ...Array(4).fill({ first: null, final: null })]);
  expect(oksOf(fp.feedback[0])).toEqual([expectedCheck(P[0], ANS.a1), expectedCheck(P[0], ANS.a1 + ANS.rev1)]);
  expect(fp.feedback[1]).toMatchObject({ v: 2, kind: "list", points: P[1] });
  expect(oksOf(fp.feedback[1])).toEqual([expectedCheck(P[1], A2T)]);
  expect(fp.feedback.slice(2)).toEqual(nulls(4));
  expect(fp.feedbackAts.slice(2)).toEqual(nulls(4));
  expect(fp.feedbackAts[1] > fp.feedbackAts[0]).toBe(true);
  expect(fp.feedbackAt).toBe(fp.feedbackAts[0]);   // das früheste

  // Lehrkraft: der Erstversuch zeigt je Aufgabe – mit Feedback zwei Spalten und die Prüfungen, ohne „noch nicht übermittelt“
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Erstversuch ohne Überarbeitung");
  await tp.locator("#t-subs-body tr.main").first().click();
  let det = tp.locator("#t-subs-body tr.details:visible");
  const dt = (k) => det.locator(".dtask").nth(k), heads = (k) => dt(k).locator("table.cmp > thead > tr > th");
  await expect(det.locator(".dmeta")).toContainText("Erstversuch ohne Überarbeitung – noch nicht abgegeben · KI-Feedback zu den Aufgaben 1 und 2, zuerst am ");
  await expect(det.locator(".moodle-hint").first()).toHaveText("Diese Schülerin oder dieser Schüler hat KI-Feedback zu den Aufgaben 1 und 2 angefordert, aber (noch) nicht abgegeben. Gezeigt wird zu diesen Aufgaben die erste Fassung mit dem Feedback; die übrigen Antworten kommen erst mit der Abgabe. Eine spätere Abgabe ersetzt diesen Eintrag.");
  await expect(heads(0)).toHaveText(["Erste Eingabe (vor dem KI-Feedback)", "Eingabe nach dem KI-Feedback"]);
  await expect(dt(0).locator("table.cmp > tbody > tr > td")).toHaveText([ANS.a1, "(noch nicht überarbeitet)"]);
  await expect(heads(1)).toHaveText(["Erste Eingabe (vor dem KI-Feedback)", "Eingabe nach dem KI-Feedback"]);
  await expect(dt(0).locator(".dfb .fb-head")).toHaveText(/^KI-Feedback: 2 von 5 Prüfungen \(zuletzt am .+\)$/);
  await expect(dt(0).locator(".dfb .ck-text")).toHaveText(P[0]);
  await expect(dt(0).locator(".dfb .fb-note").nth(1)).toHaveText("Verlauf: Prüfung 1: 1 von 3 erfüllt · Prüfung 2: 2 von 3 erfüllt");
  await expect(dt(1).locator(".dfb .fb-head")).toHaveText(/^KI-Feedback: 1 von 5 Prüfungen \(zuletzt am .+\)$/);
  for (const k of [2, 3]) {
    await expect(heads(k)).toHaveText(["Antwort"]);
    await expect(dt(k).locator("table.cmp td")).toHaveText("(zu dieser Aufgabe noch kein KI-Feedback – noch nicht übermittelt)");
    await expect(dt(k).locator(".dfb")).toHaveCount(0);
  }
  await expect(dt(4).locator("table.cmp td")).toHaveText("(noch nicht übermittelt – kommt erst mit der Abgabe)");   // ohne Vorschläge für die Checkliste
  await expect(dt(5).locator("table.cmp td")).toHaveText("(ein Foto kommt erst mit der Abgabe)");

  // Neuladen → „Weiterschreiben“: Stand je Aufgabe bleibt (samt Zahl der Prüfungen), kein neuer Erstversuch
  let d = await draftOf(page);
  expect(d).toMatchObject({ attempt, firstSent: true, firstSentSig: "1,2" });
  expect(d.first).toEqual([ANS.a1, A2T, ...nulls(4)]);
  expect(d.feedback.map((f) => (f ? oksOf(f).length : null))).toEqual([2, 1, ...nulls(4)]);
  expect(d.checked).toEqual([ANS.a1 + ANS.rev1, A2T, ...nulls(4)]);
  expect(d.feedbackAts.slice(0, 2).every((x) => typeof x === "string")).toBe(true);
  expect(d.feedbackAts.slice(2)).toEqual(nulls(4));
  await page.waitForTimeout(700);
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expectBox(page, 1, 2, ANS.a1 + ANS.rev1);
  await expectBox(page, 2, 1, A2T);
  for (const n of [3, 4, 5, 6]) await expect(page.locator("#t-" + n + " .fbbox")).toBeHidden();
  await expectBtn(page, 1, 2, true);
  await expectBtn(page, 2, 1, true);
  for (const n of [3, 4]) await expectBtn(page, n, 0, true);
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  expect(await curStep(page)).toBe(3);
  await typeAt(page, "#a-5", ANS.a5);   // nach dem Neuladen getippt: gemessen (für die Zeile zum Rot-Anteil der Lehrkraft)
  await page.waitForTimeout(500);
  expect((await firstOk(s)).length).toBe(2);   // gleicher Stand → nichts erneut gesendet

  // Zwischenstand-PDF: Stand „zu den Aufgaben 1 und 2 erhalten“, je Aufgabe die letzte Prüfung und wie viele bleiben; auf einem frischen Gerät derselbe Stand
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#ed-pdf")]);
  const dpdf = await readFile(await dl.path());
  const i0 = dpdf.indexOf("/FbDraft 1"), d0 = dpdf.indexOf("stream\n", i0) + 7, d1 = dpdf.indexOf("\nendstream", d0);
  const drec = JSON.parse(dpdf.subarray(d0, d1).toString("utf8"));
  expect(drec).toMatchObject({ kind: "feibeitsblatt-draft", code, attempt, firstSent: true, firstSentSig: "1,2" });
  expect(drec.first).toEqual([ANS.a1, A2T, ...nulls(4)]);
  expect(drec.feedback.slice(2)).toEqual(nulls(4));
  const dtext = pdfShownText(dpdf);
  expect(dtext).toContain("KI-Feedback zu den Aufgaben 1 und 2 erhalten");
  expect(dtext).toContain("Hast du schon KI-Feedback bekommen, bleibt es in der Datei erhalten – auch, wie oft du deine Antworten schon hast prüfen lassen.");
  for (const x of ["Deine Antworten (Stand beim Sichern)", "Aufgabe 1", "Begriff | Erklärung", ANS.a5, "Checkliste deiner Lehrkraft – Prüfung 2 von 5 (von einer KI geprüft):",
    "Checkliste deiner Lehrkraft – Prüfung 1 von 5 (von einer KI geprüft):", "• fehlt noch: " + P[0][0], "• erfüllt: " + P[0][1],
    "KI-Prüfungen zu dieser Aufgabe: 2 von 5 – es bleiben noch 3.", "KI-Prüfungen zu dieser Aufgabe: 1 von 5 – es bleiben noch 4.", "Sicherungsdaten", "Seite 1 von "])
    expect(dtext).toContain(x);
  const fresh = await openPage(browser);
  await fresh.page.setInputFiles("#start-pdf-file", { name: "stand.pdf", mimeType: "application/pdf", buffer: dpdf });
  await expect(fresh.page.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expectBox(fresh.page, 1, 2, ANS.a1 + ANS.rev1);
  await expectBox(fresh.page, 2, 1, A2T);
  await expect(fresh.page.locator("#t-3 .fbbox")).toBeHidden();
  await expectBtn(fresh.page, 1, 2, true);
  for (const n of [3, 4]) await expectBtn(fresh.page, n, 0, true);
  await expect(fresh.page.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  await fresh.page.waitForTimeout(500);
  expect(await fresh.calls((r) => r.path === "/api/submit")).toEqual([]);   // der Erstversuch mit diesem Stand ist schon gesendet
  await closePage(fresh);
  const dlines = dtext.match(/FBZS1:\d+:\d+:[A-Za-z0-9+/=]+:[0-9a-f]{8}#/g);
  expect(dlines.length).toBeGreaterThan(0);
  // eine App hat den Datenanhang entfernt → der Stand kommt aus den Sicherungszeilen (gleiche Antworten, Prüfungen bleiben)
  const strip = Buffer.from(dpdf); strip.fill(0x20, d0, d1); strip.write("/FbXxxx 1", i0, "latin1");
  const restoreCheck = async (buf, name) => {
    const g = await openPage(browser);
    await g.page.setInputFiles("#start-pdf-file", { name, mimeType: "application/pdf", buffer: buf });
    await expect(g.page.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
    await expect(g.page.locator("#save-state")).toContainText("Zwischenstand aus der PDF-Datei übernommen – aus den Sicherungsdaten, weil der Datenanhang der Datei fehlte");
    await expect(g.page.locator("#a-1")).toHaveValue(ANS.a1 + ANS.rev1);
    await expect(g.page.locator("#a-5")).toHaveValue(ANS.a5);
    await expectBox(g.page, 1, 2, ANS.a1 + ANS.rev1);
    await expectBox(g.page, 2, 1, A2T);
    await expectBtn(g.page, 1, 2, true);
    for (const n of [3, 4]) await expectBtn(g.page, n, 0, true);
    await closePage(g);
  };
  await restoreCheck(strip, "ohne-anhang.pdf");
  // „als PDF gedruckt“: nur die Sicherungszeilen, von Chromium neu gesetzt (eigene Schrift, komprimiert, ToUnicode)
  const printer = await browser.newPage();
  await printer.setContent(`<pre style="font: 7px monospace">${dlines.join("\n")}</pre>`);
  const printed = await printer.pdf({ format: "A4" });
  await printer.close();
  expect(printed.includes("FBZS1")).toBe(false);   // kein lesbarer Text im Rohformat – nur über die Schrift-Tabelle
  await restoreCheck(printed, "gedruckt.pdf");

  // Button unten: nur nicht leere, seit der letzten Prüfung geänderte Antworten – erst nur Aufgabe 3 (1 und 2 unverändert, 4 leer)
  await page.click("#fb-btn");
  expect(await confirmDialog(page, "KI-Feedback zu Aufgabe 3 anfordern?", false)).toBe(ckDlg([3], [1, 2, 4]));
  expect((await fbPosts(s)).length).toBe(4);   // abgebrochen: nichts gesendet
  await typeAt(page, "#a-4", ANS.a4);
  await page.click("#fb-btn");
  expect(await confirmDialog(page, "KI-Feedback anfordern?")).toBe(ckDlg([3, 4], [1, 2]));
  await expect(page.locator("#t-3 .fbbox")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#t-4 .fbbox")).toBeVisible();
  await expect(page.locator("#fb-3")).toBeFocused();   // Fokus in die Box der ersten geprüften Aufgabe
  await expectBox(page, 3, 1, ANS.a3);
  await expectBox(page, 4, 1, ANS.a4);
  await expectBox(page, 1, 2, ANS.a1 + ANS.rev1);
  // Aufgabe 5 (Checkliste geleert) und das Foto: keine Box
  await expect(page.locator("#t-5 .fbbox")).toBeHidden();
  await expect(page.locator("#t-6 .fbbox")).toBeHidden();
  await expect(page.locator("#fb-btn")).toHaveText(CK_ALL_AGAIN);
  await expect(page.locator("#fb-btn")).toBeEnabled();
  for (const n of [3, 4]) await expectBtn(page, n, 1, true);
  await expect(page.locator("#fbt-st-3")).toHaveText("");   // die ältere Meldung („Du wartest nicht länger …“) gilt nicht mehr
  await expect(page.locator("#fin-text")).toHaveText(FIN_TEXT_AGAIN);
  await expect(page.locator("#submit-hint")).toHaveText(SUBMIT_HINT_FB);
  expect(await curStep(page)).toBe(3);
  posts = await fbPosts(s);
  expect(posts.map((p) => p.status)).toEqual([429, 200, 200, 200, 200]);
  expect(posts[4].body).toMatchObject({ code, answers: ["", "", ANS.a3, ANS.a4, "", ""], only: [3, 4], tries: [0, 0, 1, 1, 0, 0] });   // ohne Aufgabe 5 (keine Checkliste) und das Foto
  expect(await checkNrs()).toEqual([[1], [1], [2], [3, 4]]);
  await expect.poll(async () => (await firstOk(s)).length, { timeout: 30_000 }).toBe(3);
  rows = await rowsOf();
  expect(rows.map((r) => [r.id, r.stage, r.attempt])).toEqual([[row1.id, "first", attempt]]);
  fp = await openEnvelope(priv, JSON.parse(rows[0].envelope));
  expect(fp.answers.map((a) => a.first)).toEqual([ANS.a1, A2T, ANS.a3, ANS.a4, null, null]);
  expect(fp.feedback.map((f) => (f ? oksOf(f).length : f))).toEqual([2, 1, 1, 1, null, null]);

  // überarbeiten und abgeben – nach der Abgabe geht nichts mehr an die KI
  await typeAt(page, "#a-3", ANS.rev3);
  const finals = [ANS.a1 + ANS.rev1, A2T, ANS.a3 + ANS.rev3, ANS.a4, ANS.a5, "[Foto]"];
  await page.click("#submit-btn");
  await expect(page.locator("#dlg.open")).toBeVisible();
  await expectOnlyTtShort(page, "Abgabe-Dialog");
  expect(await confirmDialog(page, "Jetzt abgeben?")).toBe(SUBMIT_DLG_FB);
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(page.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  expect((await fbPosts(s)).length).toBe(5);
  const solReq = await s.calls((e) => e.path === "/api/solution");
  expect(solReq.map((e) => e.status)).toEqual([200]);
  expect(Object.keys(JSON.parse(solReq[0].reqBody)).sort()).toEqual(["attempt", "code", "receivedAt"]);
  // Abgabe in D1 (dieselbe Zeile): Aufgaben ohne Feedback mit erster Fassung = abgegebener, feedback null; kein Vermerk noAi
  rows = await rowsOf();
  expect(rows.map((r) => [r.id, r.stage, r.attempt, r.final_env, r.final_at > 0])).toEqual([[row1.id, "final", attempt, null, true]]);
  const fin = await openEnvelope(priv, JSON.parse(rows[0].envelope));
  expect(fin.answers.map((a) => [a.first, a.final])).toEqual([[ANS.a1, finals[0]], [A2T, A2T], [ANS.a3, finals[2]], [ANS.a4, ANS.a4], [ANS.a5, ANS.a5], ["[Foto]", "[Foto]"]]);
  expect(fin.answers[5].photo).toMatch(/^data:image\/jpeg;base64,\/9j\//);
  expect(fin.feedback.slice(4)).toEqual([null, null]);
  expect(fin.feedback.slice(0, 4).map((f) => oksOf(f).length)).toEqual([2, 1, 1, 1]);
  expect(fin.stage).toBe("final");
  expect(fin.noAi).toBeUndefined();
  expect(fin.feedbackAts.slice(4)).toEqual([null, null]);
  expect(fin.feedbackAts[2]).toBe(fin.feedbackAts[3]);   // mit einem Klick angefordert
  expect(fin.feedbackAt).toBe(fin.feedbackAts[0]);
  expect(fin.typing.answers[4].first).toBe("=");   // ohne eigenes KI-Feedback: erste Fassung = abgegebene
  expect(typeof fin.typing.answers[4].final).toBe("string");
  expect(fin.typing.answers[5]).toEqual({ first: null, final: null });   // Foto: keine Tippzeiten
  // Lösungs-PDF: je Aufgabe die abgegebene Antwort, Checkliste und Musterlösung – nie die erste Fassung oder die Prüfungen
  const expSol = T7.map((x, i) => ({ answer: i === 5 ? undefined : finals[i].replace(/\n/g, " "), points: P[i], model: "Musterlösung der Mock-KI zu Aufgabe " + (i + 1) + "." }));
  const { buf: solBuf } = await donePdf(page);
  pdfStructure(solBuf);
  const sol = solBuf.toString("latin1");
  expectSolPdf(sol, expSol);
  expectSolRest(sol, [1, 2, 3, 4, 5, 6]);
  for (const x of ["(KI-Feedback zur ersten Fassung", "(Erste Fassung", "Prüfung 1 von 5", "fehlt noch"]) expect(sol, x).not.toContain(x);
  await closePage(s);

  // ein älterer Worker ohne aiTasks: keine Buttons je Aufgabe, nur der Button unten
  const o = await openPage(browser);
  await o.page.route(new RegExp("/api/sheet/" + code + "$"), async (route) => {
    const res = await route.fetch(), j = await res.json();
    delete j.sheet.aiTasks;
    await route.fulfill({ response: res, json: j });
  });
  await enterCode(o.page, shown);
  await fillPerson(o.page, { vorname: "ole", nachname: "al", geb: "--05-05", klasse: "8c" });
  await expect(o.page.locator("#t-1 .ltbtn")).toHaveCount(1);
  await expect(o.page.locator(".fbtbtn")).toHaveCount(0);
  await expect(o.page.locator("#fb-btn")).toHaveText(CK_ALL_FIRST);
  await expect(o.page.locator("#privacy")).toContainText("Das KI-Feedback ist freiwillig: Nur wenn du auf „KI um ein Feedback bitten“ klickst, gehen deine Antworten an eine KI – sie vergleicht sie mit der Checkliste deiner Lehrkraft; vor dem ersten KI-Feedback zu einer Aufgabe fragt diese Seite nach.");
  await closePage(o);

  // Lehrkraft: die Abgabe – Aufgaben mit Feedback zwei Spalten samt Prüfungen, ohne Feedback eine Spalte (abgegebene Fassung), Zeile zum Rot-Anteil ohne „erste Eingabe“
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Abgabe");
  await tp.locator("#t-subs-body tr.main").first().click();
  det = tp.locator("#t-subs-body tr.details:visible");
  await expect(det.locator(".dmeta")).toContainText("KI-Feedback zu den Aufgaben 1, 2, 3 und 4, zuerst am ");
  for (const k of [0, 1, 2, 3]) await expect(heads(k)).toHaveText(["Erste Eingabe (vor dem KI-Feedback)", "Eingabe nach dem KI-Feedback"]);
  await expect(dt(0).locator("table.cmp > tbody > tr > td")).toHaveText([ANS.a1, finals[0]]);
  await expect(dt(3).locator("table.cmp > tbody > tr > td")).toHaveText([ANS.a4, ANS.a4 + "(unverändert)"]);
  await expect(heads(4)).toHaveText(["Abgegebene Fassung (ohne KI-Feedback zum Überarbeiten)"]);
  await expect(dt(4).locator("table.cmp > tbody > tr > td")).toHaveText([ANS.a5]);
  await expect(dt(4).locator(".dfb")).toHaveCount(0);
  await expect(dt(4).locator(".dtt")).toHaveText(/^Tippzeiten – Rot-Anteil: \d+ % \(von \d+ Zeichen/);
  await expect(dt(4).locator(".dtt")).not.toContainText("erste Eingabe");
  await expect(heads(5)).toHaveText(["Abgegebenes Foto"]);
  await expect(dt(0).locator(".dfb .fb-head")).toHaveText(/^KI-Feedback: 2 von 5 Prüfungen \(zuletzt am .+\)$/);
  for (const k of [1, 2, 3]) await expect(dt(k).locator(".dfb .fb-head")).toHaveText(/^KI-Feedback: 1 von 5 Prüfungen \(zuletzt am .+\)$/);
  await expect(det.locator(".dfb2, .dfinal")).toHaveCount(0);   // keine finale KI-Rückmeldung mehr
  const [tdl] = await Promise.all([tp.waitForEvent("download"), det.locator("button.dpdf").click()]);
  const tsol = await readFile(await tdl.path());
  pdfStructure(tsol);
  expectSolPdf(tsol.toString("latin1"), expSol, "Abgegebene Antwort:");

  /* ---------- Schüler:in Lea: schreibt in einer anderen Aufgabe weiter, während das Feedback zu Aufgabe 1 ankommt; danach ist das
     Tageskontingent aufgebraucht → Hinweis, abgeben geht trotzdem ---------- */
  const l = await openPage(browser);
  const lp = l.page;
  await enterCode(lp, shown);
  await fillPerson(lp, { vorname: "lea", nachname: "lo", geb: "--06-06", klasse: "8c" });
  await typeAt(lp, "#a-1", ANS.a1);
  await typeAt(lp, "#a-3", ANS.a3);
  let releaseL; const heldL = new Promise((r) => { releaseL = r; });
  await lp.route("**/api/feedback", async (route) => { await heldL; await route.continue(); });
  await btnOf(lp, 1).click();
  await confirmDialog(lp, "KI-Feedback zu Aufgabe 1 anfordern?");
  await expect(lp.locator("#fbt-st-1")).toHaveText("Die KI prüft deine Antwort … das kann bis zu einer Minute dauern.");
  await typeAt(lp, "#a-3", " Weil");   // Aufgabe 3 ist nicht gesperrt
  releaseL();
  await expect(lp.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  await lp.unroute("**/api/feedback");
  // die Statuszeile sagt es an; Fokus und Ansicht bleiben beim Feld, in dem geschrieben wird (kein Sprung in die Box von Aufgabe 1)
  await lp.waitForTimeout(400);
  await expect(lp.locator("#a-3")).toBeFocused();
  await expect(lp.locator("#a-3")).toBeInViewport();
  await expect(lp.locator("#fbt-st-1")).toHaveText("Dein KI-Feedback zu Aufgabe 1 ist da – es steht unter deiner Antwort.");
  await lp.keyboard.type(" es");
  await expect(lp.locator("#a-3")).toHaveValue(ANS.a3 + " Weil es");
  await expectBtn(lp, 1, 1, true);
  await expect(lp.locator("#submit-hint")).toHaveText(SUBMIT_HINT_FB);
  // Button unten (nur Aufgabe 3 ist geändert und nicht leer): 503 ai_quota
  await lp.route("**/api/feedback", (route) => route.fulfill({ status: 503, contentType: "application/json",
    body: JSON.stringify({ ok: false, error: "Das KI-Kontingent für heute ist aufgebraucht. Morgen geht es wieder.", code: "ai_quota", aiCode: "DAILY_LIMIT" }) }));
  await lp.click("#fb-btn");
  expect(await confirmDialog(lp, "KI-Feedback zu Aufgabe 3 anfordern?")).toBe(ckDlg([3], [1, 2, 4]));
  await expect(lp.locator("#fb-status")).toHaveText("Das KI-Kontingent für heute ist aufgebraucht. Du kannst ohne KI-Feedback abgeben oder es morgen noch einmal versuchen.");
  const fallback = "Ein weiteres KI-Feedback ist gerade nicht möglich (" + QUOTA_REASON + "). Du kannst es morgen noch einmal versuchen oder trotzdem abgeben.";
  await expect(lp.locator("#fb-fallback")).toHaveText(fallback);
  await expect(steps(lp).nth(1)).toHaveText("KI-Feedback anfordern (freiwillig, empfohlen – gerade nicht möglich)");
  await expect(lp.locator("#submit-hint")).toHaveText(SUBMIT_HINT_FB);
  await lp.waitForTimeout(700);
  await lp.reload();   // der Grund steht im Zwischenstand
  await lp.click("#resume-btn");
  await expect(lp.locator("#screen-editor")).toHaveClass(/active/);
  await expect(lp.locator("#fb-fallback")).toHaveText(fallback);
  await lp.click("#submit-btn");
  expect(await confirmDialog(lp, "Jetzt abgeben?")).toBe("Achtung: Die Aufgaben 2, 4, 5 und 6 sind noch leer.\n" + SUBMIT_DLG_FB);
  await expect(lp.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(lp.locator("#done-wait")).toBeHidden({ timeout: 30_000 });
  await expect(lp.locator("#done-pdf")).not.toHaveAttribute("aria-disabled", "true");
  const lPosts = await fbPosts(l);
  expect(lPosts.map((p) => p.status)).toEqual([200, 503]);
  const lAttempt = (await l.calls((e) => e.path === "/api/submit" && e.status === 200)).map((e) => JSON.parse(e.reqBody || "{}")).find((b) => b.stage === "final").attempt;
  const lRow = (await rowsOf()).find((r) => r.attempt === lAttempt);
  const lFin = await openEnvelope(priv, JSON.parse(lRow.envelope));
  expect(lFin.stage).toBe("final");
  expect(lFin.noAi).toBeUndefined();   // mit KI-Feedback zu Aufgabe 1: kein Vermerk „ohne KI-Feedback“
  expect(lFin.feedback.map((f) => !!f)).toEqual([true, false, false, false, false, false]);
  await closePage(l);
  // aufräumen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");

  // Blatt mit nur einer Aufgabe mit Checkliste (die Tabelle ohne): keine Buttons je Aufgabe
  await tp.click("#t-new");
  await tp.fill("#b-title", "Nur eine Aufgabe mit KI");
  await tp.fill("#bq-1", TASKS[0].text);
  await tp.fill("#bs-1", TASKS[0].solution);
  await tp.fill("#bq-2", "Trage zwei Begriffe ein.");
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "table");
  await tp.fill("#bc-2", "Begriff; Erklärung");
  await tp.fill("#br-2", "1");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await confirmChecklist(tp, { solution: false, edit: () => tp.fill("#ck-2", "") });
  const shown1 = (await tp.locator("#b-res-code").textContent()).trim(), code1 = shown1.replace("-", "");
  expect((await (await request.get("/api/sheet/" + code1)).json()).sheet.aiTasks).toEqual([1]);
  const u = await openPage(browser);
  await enterCode(u.page, shown1);
  await fillPerson(u.page, { vorname: "uli", nachname: "ei", geb: "--04-04", klasse: "8c" });
  await expect(u.page.locator("#t-1 .ltbtn")).toHaveCount(1);
  await expect(u.page.locator(".fbtbtn")).toHaveCount(0);
  await expect(u.page.locator("#fb-btn")).toHaveText(CK_ALL_FIRST);
  await expect(u.page.locator("#privacy")).toContainText("Das KI-Feedback ist freiwillig: Nur wenn du auf „KI um ein Feedback bitten“ klickst, gehen deine Antworten an eine KI – sie vergleicht sie mit der Checkliste deiner Lehrkraft; vor dem ersten KI-Feedback zu einer Aufgabe fragt diese Seite nach.");
  await expect(u.page.locator("#privacy")).not.toContainText("bei einer Aufgabe auf");
  await closePage(u);
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown1);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("7u Tabellen-Vorgaben: Lehrkraft trägt Zellen vor → öffentlich als cells, Schüler:innen sehen sie gesperrt (grau, nicht in der Tab-Reihenfolge) und füllen nur die offenen Zellen; Neuladen stellt die Zeilen richtig wieder her; die KI bekommt die Vorgaben markiert; Lehrkraft sieht sie in Blattdetails und Abgabe", async ({ browser, request }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Hauptstädte");
  await tp.fill("#bq-1", "Trage die Hauptstädte ein.");
  await tp.fill("#bs-1", "- Rom\n- Madrid");
  await bEdit(tp, 1, "ans"); await tp.selectOption("#bt-1", "table");
  await tp.fill("#bc-1", "Land; Hauptstadt");
  await tp.fill("#br-1", "3");
  const pre = tp.locator("#b-rows > tr").nth(0).locator("input.bans-pre");
  await expect(pre).toHaveCount(6);
  await expect(tp.locator("#b-rows > tr").nth(0).locator(".bans-pre-hint")).toHaveText("Vorgaben (optional): Was Sie hier in eine Zelle eintragen, steht schon in der Tabelle der Schüler:innen – sie können es nicht ändern und füllen nur die leeren Zellen aus.");
  await expect(pre.nth(0)).toHaveAttribute("aria-label", "Vorgabe für „Land“, Zeile 1 (Aufgabe 1)");
  // alle Zellen vorgegeben → Meldung, nichts angelegt
  for (let k = 0; k < 6; k++) await pre.nth(k).fill("x" + k);
  await clickGen(tp);
  await expect(tp.locator("#b-err")).toHaveText("Zeile 1: In der Tabelle muss mindestens eine Zelle zum Ausfüllen leer bleiben.");
  for (let k = 0; k < 6; k++) await pre.nth(k).fill("");
  await pre.nth(0).fill("Italien"); await pre.nth(2).fill(" Frankreich ");
  const shots = process.env.TABLE_SHOTS_OUT;   // TABLE_SHOTS_OUT=<Ordner>: Bildschirmfotos (Blatt-Editor, Schüler:in, Lehrkraft)
  if (shots) { await mkdir(shots, { recursive: true }); await tp.locator("#b-rows > tr").nth(0).screenshot({ path: join(shots, "7u-editor.png") }); }
  await tp.fill("#bq-2", "Warum liegen Hauptstädte oft an Flüssen?");
  await tp.fill("#bs-2", "- Handel");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.tasks[0].answer).toEqual({ type: "table", columns: ["Land", "Hauptstadt"], rows: 3, cells: [["Italien", ""], ["Frankreich", ""]] });
  await ckFallback(tp);   // Notlösung (Mock) statt Claude
  const ckPrompt = (await mockRequests("checklist")).pop().messages.map((m) => m.content).join("\n");
  expect(ckPrompt).toContain("Diese Zellen der Tabelle hat die Lehrkraft schon ausgefüllt – Punkte nur zu den offenen Zellen:\n<<<\nLand | Hauptstadt\nItalien | (offen)\nFrankreich | (offen)\n>>>");
  await confirmChecklist(tp, { solution: false });   // Checkliste bestätigen – dann gibt es KI-Feedback und das analoge Arbeitsblatt direkt
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator(".ansinfo-pre td.tpre")).toHaveText(["Italien", "Frankreich"]);
  // Analoges Arbeitsblatt: die Vorgaben kursiv (/F3) in ihren Zellen
  const [adl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);
  const pieces = pdfStreams(await readFile(await adl.path())).filter((x) => !/\/Type \/(XObject|Metadata|EmbeddedFile)/.test(x.dict)).flatMap((x) => pdfPieces(x.data.toString("latin1")));
  expect(pieces.filter((p) => p.font === "F3" && p.size === 10).map((p) => p.t)).toEqual(["Italien", "Frankreich"]);

  // Schüler:in
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "Pia", nachname: "Vogt", geb: "--03-04", klasse: "7a" });
  const all = page.locator("#a-1 textarea.tcell:not(.measure)"), open = page.locator("#a-1 textarea.tcell:not(.measure):not(.tpre)");
  await expect(all).toHaveCount(6);
  await expect(page.locator("#a-1 textarea.tcell.tpre:not(.measure)")).toHaveCount(2);
  expect(await page.locator("#a-1 textarea.tcell.tpre:not(.measure)").evaluateAll((l) => l.map((c) => [c.value, c.readOnly, c.tabIndex, c.getAttribute("aria-label")]))).toEqual([
    ["Italien", true, -1, "Land, Zeile 1 (vorgegeben)"], ["Frankreich", true, -1, "Land, Zeile 2 (vorgegeben)"]]);
  await expect(page.locator("#tp-1")).toHaveText("Grau hinterlegte Zellen hat deine Lehrkraft schon ausgefüllt – trage deine Antworten in die leeren Zellen ein.");
  await expect(page.locator("#a-1")).toHaveAttribute("aria-describedby", "q-1 tp-1");
  // Der Schreibbereich setzt den Fokus in die erste offene Zelle (nicht auf eine Vorgabe); Tab springt über die Vorgaben, Enter in die offene Zelle darunter
  await expect(open.nth(0)).toBeFocused();
  await page.keyboard.type("Rom");
  await page.keyboard.press("Tab");
  await expect(open.nth(1)).toBeFocused();   // Zeile 2, „Hauptstadt“ (die Vorgabe „Frankreich“ übersprungen)
  await page.keyboard.press("Shift+Tab");
  await expect(open.nth(0)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(open.nth(1)).toBeFocused();
  await open.nth(2).click(); await page.keyboard.type("Spanien"); await page.keyboard.press("Tab"); await page.keyboard.type("Madrid");
  // die Vorgaben lassen sich nicht ändern
  await all.nth(0).click({ force: true }); await page.keyboard.type("XYZ");
  await expect(all.nth(0)).toHaveValue("Italien");
  const answer = "Land | Hauptstadt\nItalien | Rom\nFrankreich |\nSpanien | Madrid";
  if (shots) await page.locator("#t-1").screenshot({ path: join(shots, "7u-schueler.png") });
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator("#resume-box")).toBeVisible();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  expect(await all.evaluateAll((l) => l.map((c) => c.value))).toEqual(["Italien", "Rom", "Frankreich", "", "Spanien", "Madrid"]);
  await expect(page.locator("#a-1 textarea.tcell.tpre:not(.measure)")).toHaveCount(2);
  // KI-Feedback: die Vorgaben stehen markiert bei der Aufgabe, die Antwort in der gewohnten Textform
  await page.fill("#a-2", "Wegen des Handels.");
  await mockReset();
  await page.click("#fb-btn");
  await confirmDialog(page, "KI-Feedback anfordern?");
  await expect(page.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  const prompt = (await mockRequests("check"))[0].messages.map((m) => m.content).join("\n");
  expect(prompt).toContain("Vorgaben der Lehrkraft in der Tabelle (sie stehen schon in der Antwort und stammen nicht von der Schülerin bzw. dem Schüler – beurteile nur die übrigen Einträge):\n<<<\nLand | Hauptstadt\nItalien | (offen)\nFrankreich | (offen)\n>>>");
  expect(prompt).toContain("### Antwort zu Aufgabe 1\nAntwort als Tabelle mit den Spalten: Land, Hauptstadt\n<<<\n" + answer + "\n>>>");
  // Nur Vorgaben, nichts selbst eingetragen: die Aufgabe gilt als leer
  for (let k = 0; k < 4; k++) await open.nth(k).fill("");
  await page.fill("#a-2", "");
  await page.click("#submit-btn");
  await expect(page.locator("#submit-status")).toHaveText("Bitte beantworte zuerst die Aufgaben – alle Felder sind noch leer.");
  await expect(page.locator("#dlg.open")).toHaveCount(0);
  await open.nth(0).fill("Rom"); await open.nth(2).fill("Spanien"); await open.nth(3).fill("Madrid");
  await page.click("#submit-btn");
  await confirmDialog(page, "Jetzt abgeben?", true, { check: "none" });
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  await closePage(s);

  // Lehrkraft: die Abgabe mit den Vorgaben grau und kursiv
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Abgabe");
  await tp.locator("#t-subs-body tr.main").first().click();
  const det = tp.locator("#t-subs-body tr.details:visible");
  const lastCol = det.locator(".dtask").nth(0).locator("table.cmp > tbody > tr > td").last();
  await expect(lastCol.locator("td.tpre")).toHaveText(["Italien", "Frankreich"]);
  await expect(lastCol.locator("tbody td:not(.tpre)")).toHaveText(["Rom", "", "Spanien", "Madrid"]);
  if (shots) await det.locator(".dtask").nth(0).screenshot({ path: join(shots, "7u-lehrkraft.png") });
  await expect(lastCol.locator(".anspre-note")).toHaveText("Grau und kursiv: Vorgaben aus Ihrer Tabelle – die Schüler:innen konnten sie nicht ändern.");
  // „Als Vorlage verwenden“ übernimmt die Vorgaben
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  expect(await tp.locator("#b-rows > tr").nth(0).locator("input.bans-pre").evaluateAll((l) => l.map((x) => x.value))).toEqual(["Italien", "", "Frankreich", "", "", ""]);
  await tp.click("#b-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  // aufräumen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});
test("7v Lückentext: Lehrkraft wählt die Variante (mit Bausteinen bzw. ohne Vorgaben – ohne Wahl kein Anlegen) und schreibt Lücken in eckigen Klammern → öffentlich nie die Lösungen (mit Bausteinen alphabetisch samt Ablenker) → Schüler:in setzt Bausteine per Antippen und Ziehen ein bzw. schreibt Wörter; Neuladen stellt alles wieder her; die KI bekommt Lösungen, Synonym-Regel und die Einträge („Lücke n: Wort“), die Checkliste nie die Lösungen; Lösungs-PDF und Lehrkraft zeigen den Text mit den Einträgen", async ({ browser, request }) => {
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Frankreich");
  const row = (k) => tp.locator("#b-rows > tr").nth(k);
  await tp.fill("#bq-1", "Setze die passenden Wörter ein.");
  await bEdit(tp, 1, "ans"); await tp.selectOption("#bt-1", "gap");
  await expect(row(0).locator(".nosol")).toContainText("Beim Lückentext gibt es keine Checkliste – geprüft wird jede Lücke mit Ihren Lösungen.");
  await expect(tp.locator("#bs-1")).toBeVisible();
  await tp.fill("#bg-1", "Die Hauptstadt ist [Paris|Lutetia]. Der Fluss heißt [Seine].");
  await clickGen(tp);
  await expect(tp.locator("#b-err")).toHaveText("Zeile 1: Bitte wählen Sie die Variante des Lückentexts: mit Bausteinen oder ohne Vorgaben.");
  await row(0).locator("input.bgap-mode[value=bank]").check();
  await expect(row(0).locator(".bgap-stat")).toHaveText("Lücke 1: Mit Bausteinen gibt es je Lücke genau ein richtiges Wort – weitere Wörter mit „|“ nur ohne Vorgaben.");
  await tp.fill("#bg-1", "Die Hauptstadt ist [Paris]. Der Fluss heißt [Seine].");
  await expect(row(0).locator(".bgap-stat")).toHaveText("2 Lücken erkannt.");
  await tp.fill("#bx-1", "Loire");
  await tp.fill("#bq-2", "Ergänze den Text.");
  await bEdit(tp, 2, "ans"); await tp.selectOption("#bt-2", "gap");
  await row(1).locator("input.bgap-mode[value=free]").check();
  await expect(row(1).locator(".bgap-extrarow")).toBeHidden();
  await tp.fill("#bg-2", "Paris liegt in [Frankreich|Gallien]. Es ist eine [Großstadt].");
  await tp.fill("#bs-2", "Achte auf die Rechtschreibung.");
  const shots = process.env.GAP_SHOTS_OUT;   // GAP_SHOTS_OUT=<Ordner>: Bildschirmfotos (Blatt-Editor, Schüler:in, Lehrkraft)
  if (shots) { await mkdir(shots, { recursive: true }); await row(0).screenshot({ path: join(shots, "7v-editor.png") }); }
  const ck0 = await mockCount("checklist");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.tasks[0].answer).toEqual({ type: "gap", mode: "bank", parts: ["Die Hauptstadt ist ", ". Der Fluss heißt ", "."], bank: ["Loire", "Paris", "Seine"] });
  expect(pub.sheet.tasks[1].answer).toEqual({ type: "gap", mode: "free", parts: ["Paris liegt in ", ". Es ist eine ", "."] });
  expect(pub.sheet.aiTasks).toEqual([1, 2]);
  expect(JSON.stringify(pub)).not.toMatch(/Gallien|Großstadt|Frankreich\]/);
  // Checkliste: ein Blatt nur mit Lückentexten braucht keine (jede Lücke ist ein Punkt) – die KI wird dazu nicht gefragt
  const CK_GAP = "Lückentext: Jede Lücke ist ein Punkt – die KI prüft die Lücken anhand Ihrer Lösungen. Eine Checkliste brauchen Sie hier nicht.";
  await expect(tp.locator("#ck-aiwarn")).toHaveText("Dieses Feibeitsblatt hat keine Text-, Tabellen- oder Foto-Aufgabe – eine Checkliste gibt es dazu nicht.");
  await expect(tp.locator("#ck-list .fhint")).toHaveText([CK_GAP, CK_GAP]);
  await expect(tp.locator("#ck-state")).toHaveText("Noch nicht gespeichert.");
  expect(await mockCount("checklist")).toBe(ck0);
  await confirmChecklist(tp, { solution: false });
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-sel-tasks .gsol")).toHaveText(["[1: Paris]", "[2: Seine]", "[1: Frankreich / Gallien]", "[2: Großstadt]"]);
  await expect(tp.locator("#t-sel-tasks .ansinfo").first()).toContainText("Ablenker: Loire");
  // Analoges Arbeitsblatt: Bausteine alphabetisch, Lücken als nummerierte Schreiblinien – nie die Lösungen ohne Vorgaben
  const [adl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);
  const atext = pdfStreams(await readFile(await adl.path())).filter((x) => !/\/Type \/(XObject|Metadata|EmbeddedFile)/.test(x.dict)).flatMap((x) => pdfPieces(x.data.toString("latin1"))).map((p) => p.t).join(" ");
  expect(atext).toContain("Bausteine:");
  expect(atext).toContain("Bausteine:  Loire · Paris · Seine");
  expect(atext).toContain("Die Hauptstadt ist (1) ________________ . Der Fluss heißt (2) ________________ .");
  expect(atext).not.toMatch(/Gallien|Großstadt/);

  // Schüler:in
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "Ida", nachname: "Roth", geb: "--05-06", klasse: "8a" });
  await expect(page.locator("#sheet-meta")).toContainText("Beim Lückentext füllst du die Lücken direkt im Text.");
  const chips = page.locator("#a-1 .gchip:visible"), slots = page.locator("#a-1 .gslot");
  await expect(chips).toHaveText(["Loire", "Paris", "Seine"]);
  await expect(slots).toHaveText(["1", "2"]);
  await expect(page.locator("#gh-1")).toHaveText(/^Tippe einen Baustein an/);
  // antippen: Baustein, dann Lücke
  await chips.filter({ hasText: "Seine" }).click();
  await expect(page.locator("#a-1 .gchip.sel")).toHaveText("Seine");
  await slots.nth(0).click();
  await expect(slots.nth(0)).toHaveText("Seine");
  await expect(chips).toHaveText(["Loire", "Paris"]);
  // ziehen: „Paris“ in Lücke 1 – „Seine“ kommt zurück
  const from = await chips.filter({ hasText: "Paris" }).boundingBox(), to = await slots.nth(0).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2 - 10, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(slots.nth(0)).toHaveText("Paris");
  await expect(chips).toHaveText(["Loire", "Seine"]);
  // per Tastatur: Baustein wählen (Enter), dann die Lücke
  await chips.filter({ hasText: "Seine" }).focus();
  await page.keyboard.press("Enter");
  await slots.nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(slots.nth(1)).toHaveText("Seine");
  await expect(slots.nth(1)).toHaveAttribute("aria-label", "Lücke 2: „Seine“ – antippen legt den Baustein zurück");
  await expect(page.locator("#a-1 .gap-empty")).toBeHidden();   // „Loire“ bleibt übrig
  if (shots) await page.locator("#t-1").screenshot({ path: join(shots, "7v-bausteine.png") });
  // ohne Vorgaben: Wörter schreiben (Enter springt zur nächsten Lücke)
  const inputs = page.locator("#a-2 input.ginput");
  await expect(inputs).toHaveCount(2);
  await expect(inputs.nth(0)).toHaveAttribute("aria-label", "Lücke 1 (Aufgabe 2)");
  await inputs.nth(0).click();
  await page.keyboard.type("Gallien");
  await page.keyboard.press("Enter");
  await expect(inputs.nth(1)).toBeFocused();
  await page.keyboard.type("Metropole");
  if (shots) await page.locator("#t-2").screenshot({ path: join(shots, "7v-frei.png") });
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")); return JSON.parse(localStorage.getItem(k)).answers; });
  expect(stored).toEqual(["Lücke 1: Paris\nLücke 2: Seine", "Lücke 1: Gallien\nLücke 2: Metropole"]);
  await page.reload();
  await expect(page.locator("#resume-box")).toBeVisible();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(slots).toHaveText(["Paris", "Seine"]);
  await expect(chips).toHaveText(["Loire"]);
  expect(await inputs.evaluateAll((l) => l.map((x) => x.value))).toEqual(["Gallien", "Metropole"]);
  // KI-Feedback: der Server prüft Wörter der Lehrkraft selbst (Bausteine immer, ohne Vorgaben auch die weiteren richtigen Wörter) – nur ein
  // anderes Wort ohne Vorgaben geht an die KI, mit den Lösungen und der Synonym-Regel
  await mockReset();
  await page.click("#fb-btn");
  await confirmDialog(page, "KI-Feedback anfordern?");
  await expect(page.locator("#t-2 .fbbox")).toBeVisible({ timeout: 60_000 });
  expect(JSON.parse((await s.calls((r) => r.path === "/api/feedback"))[0].reqBody)).toMatchObject({ answers: ["Lücke 1: Paris\nLücke 2: Seine", "Lücke 1: Gallien\nLücke 2: Metropole"], only: [1, 2], v: 2, tries: [1, 1] });
  const prompt = (await mockRequests("check"))[0].messages.map((m) => m.content).join("\n");
  expect(prompt).toContain("Wörter mit gleicher Bedeutung zählen, kleine Rechtschreibfehler auch");   // Synonym-Regel (System-Prompt)
  expect(prompt).toContain("Lückentext (ohne Vorgaben):\n<<<\nParis liegt in [Lücke 1]. Es ist eine [Lücke 2].\n>>>");
  expect(prompt).toContain("Lösungen der Lehrkraft:\n<<<\nLücke 1: Frankreich (ebenfalls richtig: Gallien)\nLücke 2: Großstadt\n>>>");
  expect(prompt).toContain("### Antwort zu Aufgabe 2\nZu beurteilende Lücken (je Zeile „Lücke n: eingesetztes Wort“):\n<<<\nLücke 2: Metropole\n>>>");
  expect(prompt).not.toMatch(/### Aufgabe 1|Loire|Seine|Gallien\n/);   // Aufgabe 1 (Bausteine) und „Gallien“ hat der Server allein entschieden
  expect(await checkOf(page, 1)).toMatchObject({ head: "Deine Lücken – Prüfung 1 von 3", items: [[true, "Lücke 1: „Paris“", "Erfüllt: "], [true, "Lücke 2: „Seine“", "Erfüllt: "]],
    note: "Alle Lücken stimmen – prima!" });
  expect(await checkOf(page, 2)).toMatchObject({ head: "Deine Lücken – Prüfung 1 von 3", items: [[true, "Lücke 1: „Gallien“", "Erfüllt: "], [false, "Lücke 2: „Metropole“", "Falsches Wort: "]],
    note: "Ändere die rot markierten Lücken. Du hast noch zwei Versuche." });
  expect(await aiMarks(page.locator("#fb-1"))).toEqual([null, null, null]);   // ohne KI entschieden: nicht als KI-Inhalt gekennzeichnet
  expect(await aiMarks(page.locator("#fb-2"))).toEqual(["true", "feedback", AI_SOURCE]);
  await expect(page.locator("#fbt-btn-2")).toHaveText(ckBtnText(1, 2));   // Lückentext: dreimal
  await inputs.nth(1).fill("Großstadt");
  await submit(page);
  const sol = pdfShownText((await donePdf(page)).buf);
  expect(sol).toContain("Die Hauptstadt ist [Paris]. Der Fluss heißt [Seine].");
  expect(sol).toContain("Paris liegt in [Gallien]. Es ist eine [Großstadt].");
  expect(sol).toContain("Lösung Paris liegt in [Frankreich]. Es ist eine [Großstadt].");   // grüner Kasten: der Text mit den Lösungswörtern
  await closePage(s);

  // Lehrkraft: der Text mit den Einträgen
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Abgabe");
  await tp.locator("#t-subs-body tr.main").first().click();
  const det = tp.locator("#t-subs-body tr.details:visible");
  await expect(det.locator(".dtask").nth(1).locator(".gfill").last()).toHaveText("[Großstadt]");
  await expect(det.locator(".dtask").nth(0).locator(".gfill").first()).toHaveText("[Paris]");
  if (shots) await det.locator(".dtask").nth(1).screenshot({ path: join(shots, "7v-lehrkraft.png") });
  // Sicherung: sichtbar mit Lösungen, Datensatz trägt die Antwortart
  const [sdl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-export")]);
  const sbuf = await readFile(await sdl.path());
  expect(pdfShownText(sbuf)).toContain("Die Hauptstadt ist [Paris]. Der Fluss heißt [Seine].");
  // „Als Vorlage verwenden“: Variante, Text mit Klammern und Ablenker
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#bg-1")).toHaveValue("Die Hauptstadt ist [Paris]. Der Fluss heißt [Seine].");
  await expect(tp.locator("#bx-1")).toHaveValue("Loire");
  await expect(row(1).locator("input.bgap-mode[value=free]")).toBeChecked();
  await expect(tp.locator("#bg-2")).toHaveValue("Paris liegt in [Frankreich|Gallien]. Es ist eine [Großstadt].");
  await tp.click("#b-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

/* ---------- Zeichenfläche der Foto-Aufgabe (Block DRAW) ---------- */
const DRAW_HINT_E2E = "Oder zeichne direkt auf der weißen Fläche – mit dem Finger, einem Stift oder bei gedrückter linker Maustaste. " +
  "Ist deine Zeichnung fertig, klicke auf „Zeichnung speichern“: Dann lässt sie sich nicht mehr versehentlich ändern. Abgegeben wird genau ein Bild – ein Foto oder deine Zeichnung.";
const DRAW_SAVED_E2E = "Zeichnung gespeichert – sie lässt sich jetzt nicht mehr versehentlich ändern. Mit „Zeichnung ändern“ kannst du weiterzeichnen.";
// Farbe eines Punktes der Fläche (Koordinaten der Fläche: 1280 × 960)
const drawPx = (page, n, x, y) => page.evaluate(([n, x, y]) => Array.from(document.getElementById("dc-" + n).getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)), [n, x, y]);
const isWhite = (c) => c.every((v) => v > 235), isDark = (c) => c.every((v) => v < 70);
const isRed = (c) => c[0] > 150 && c[1] < 110 && c[2] < 110, isBlue = (c) => c[2] > 120 && c[0] < 90;
// mit der Maus ziehen (pts in Koordinaten der Fläche); button "right": nicht zeichnen; up: false = Taste gedrückt lassen
async function drawWith(page, n, pts, { button = "left", up = true } = {}) {
  const c = page.locator("#dc-" + n);
  await c.scrollIntoViewIfNeeded();
  const box = await c.boundingBox(), at = ([x, y]) => [box.x + (x / 1280) * box.width, box.y + (y / 960) * box.height];
  await page.mouse.move(...at(pts[0]));
  await page.mouse.down({ button });
  for (const q of pts.slice(1)) await page.mouse.move(...at(q), { steps: 10 });
  if (up) await page.mouse.up({ button });
}
// Stift bzw. Finger (Pointer Events wie auf dem Tablet): [art, Kennung, Punkte] nacheinander
const pointerStrokes = (page, n, strokes) => page.evaluate(([n, strokes]) => {
  const c = document.getElementById("dc-" + n), r = c.getBoundingClientRect();
  const ev = (type, pointerType, pointerId, [x, y]) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, pointerType, isPrimary: true,
    button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1, clientX: r.left + (x * r.width) / 1280, clientY: r.top + (y * r.height) / 960 }));
  for (const [kind, id, pts, step] of strokes) {
    if (step !== "up") { ev("pointerdown", kind, id, pts[0]); for (const q of pts.slice(1)) ev("pointermove", kind, id, q); }
    if (step !== "down") ev("pointerup", kind, id, pts[pts.length - 1]);
  }
}, [n, strokes]);

test("7w Zeichenfläche: bei einer Foto-Aufgabe zeichnen Schüler:innen direkt auf einer weißen Fläche (Maus mit gedrückter linker Taste, Stift, Finger; fünf Farben – Schwarz vorausgewählt –, dünn/dick, Radierer, Rückgängig, Alles löschen) oder laden ein Bild hoch (je ein Bild, Wechsel nur nach Rückfrage); „Zeichnung speichern“ sperrt, „Zeichnung ändern“ gibt frei; jeder Strich steht sofort im Zwischenstand (auch der Zustand), Neuladen stellt die Zeichnung wieder her; der Abgabe-Dialog nennt eine noch offene Zeichnung, sie zählt trotzdem (verschlüsselt mit drawn) → Lösungs-PDF und Lehrkraft („Abgegebene Zeichnung“); Live-Gruppenarbeit: die anderen Geräte sehen die Zeichnung und ihren Zustand, gesperrt, solange gezeichnet wird", async ({ browser, request }) => {
  const shots = process.env.DRAW_SHOTS_OUT;   // DRAW_SHOTS_OUT=<Ordner>: Bildschirmfotos der Zeichenfläche (Schreibbereich, gespeichert, Lehrkraft)
  if (shots) await mkdir(shots, { recursive: true });
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Schaubild Wasserkreislauf");
  await tp.fill("#bq-1", "Zeichne ein Schaubild zum Wasserkreislauf.");
  await bEdit(tp, 1, "ans"); await tp.selectOption("#bt-1", "photo");
  await expect(tp.locator("#b-rows > tr").nth(0).locator(".bans-photo")).toContainText("Sie können auch direkt im Feibeitsblatt auf einer weißen Fläche zeichnen (Finger, Stift oder Maus; fünf Farben, Radierer) – z. B. ein Schaubild. Abgegeben wird genau ein Bild.");
  await tp.fill("#bq-2", "Nenne zwei Stationen des Kreislaufs.");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");

  /* ---- Einzelarbeit: erst ein Foto, dann „Stattdessen zeichnen“ ---- */
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "ze", nachname: "ic", geb: "--03-04", klasse: "9a" });
  await expect(page.locator("#sheet-meta")).toContainText("Bei einer Foto-Aufgabe nimmst du ein Foto auf, wählst ein Bild aus oder zeichnest direkt auf einer weißen Fläche.");
  await expect(page.locator("#privacy-photo")).toContainText("Für eine Zeichnung, die du direkt auf der weißen Fläche zeichnest, gilt dasselbe.");
  const w = page.locator("#a-1");
  await expect(w.locator(".draww")).toBeVisible();
  await expect(w.locator(".draw-hint")).toHaveText(DRAW_HINT_E2E);
  await expect(page.locator("#dc-1")).toHaveAccessibleDescription(DRAW_HINT_E2E);
  await expect(page.locator("#dc-1")).toHaveAttribute("aria-label", "Zeichenfläche zu Aufgabe 1 – noch leer");
  expect(await page.$eval("#dc-1", (c) => [c.width, c.height, getComputedStyle(c).touchAction])).toEqual([1280, 960, "none"]);
  expect(await w.locator(".draw-color").evaluateAll((l) => l.map((b) => [b.title, b.getAttribute("aria-pressed")]))).toEqual([["Schwarz", "true"], ["Rot", "false"], ["Grün", "false"], ["Blau", "false"], ["Gelb", "false"]]);
  await expect(w.getByRole("button", { name: "Farbe Rot – Zeichnung zu Aufgabe 1", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(w.locator(".draw-thin")).toHaveAttribute("aria-pressed", "true");
  await expect(w.locator(".draw-thick")).toHaveAttribute("aria-pressed", "false");
  await expect(w.locator(".draw-erase")).toHaveAttribute("aria-pressed", "false");
  await expect(w.locator(".draw-undo")).toBeDisabled();
  await expect(w.locator(".draw-clear")).toBeDisabled();
  await expect(w.locator(".draw-save")).toHaveText("Zeichnung speichern");
  await expect(w.locator(".draw-save")).toBeDisabled();   // nichts gezeichnet
  await expect(w.locator(".draw-instead")).toBeHidden();
  expect(isWhite(await drawPx(page, 1, 640, 480))).toBe(true);
  await w.locator("input.photo-file").nth(1).setInputFiles({ name: "skizze.png", mimeType: "image/png", buffer: makePng(800, 600, [30, 90, 160]) });
  await expect(w.locator(".photo-stat")).toHaveText("Foto übernommen.");
  await expect(w.locator(".draww")).toBeHidden();   // ein Bild: Foto oder Zeichnung
  await expect(w.locator(".draw-instead")).toBeVisible();
  await w.locator(".draw-instead").click();
  expect(await confirmDialog(page, "Stattdessen zeichnen?", false)).toBe("Dein Foto zu Aufgabe 1 wird entfernt; danach kannst du auf der weißen Fläche zeichnen. Abgegeben wird nur ein Bild.");
  await expect(w.locator(".photo-view")).toBeVisible();
  await w.locator(".draw-instead").click();
  await confirmDialog(page, "Stattdessen zeichnen?");
  await expect(w.locator(".photo-pic")).toBeHidden();
  await expect(w.locator(".draww")).toBeVisible();
  await expect(w.locator(".draw-color").first()).toBeFocused();
  const draftOf = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")); return k ? JSON.parse(localStorage.getItem(k)) : null; });
  await expect.poll(async () => ((await draftOf()) || {}).answers).toEqual(["", ""]);

  /* ---- Maus: nur mit gedrückter linker Taste ---- */
  await drawWith(page, 1, [[200, 300], [600, 300]]);
  expect(isDark(await drawPx(page, 1, 400, 300))).toBe(true);   // Schwarz, dünn
  await page.mouse.move(100, 100); await page.mouse.move(400, 120, { steps: 6 });   // bewegen ohne Taste: kein Strich
  const c1 = page.locator("#dc-1"), b1 = await c1.boundingBox();
  await page.mouse.move(b1.x + b1.width * 0.1, b1.y + b1.height * 0.75);
  await page.mouse.move(b1.x + b1.width * 0.4, b1.y + b1.height * 0.75, { steps: 10 });
  expect(isWhite(await drawPx(page, 1, 320, 720))).toBe(true);
  await drawWith(page, 1, [[100, 820], [500, 820]], { button: "right" });   // rechte Maustaste: kein Strich
  expect(isWhite(await drawPx(page, 1, 300, 820))).toBe(true);
  await expect(page.locator("#dc-1")).toHaveAttribute("aria-label", "Zeichenfläche zu Aufgabe 1 – mit deiner Zeichnung");
  await expect(w.locator(".draw-undo")).toBeEnabled();
  await expect(w.locator(".draw-save")).toBeEnabled();
  // jeder Strich steht gleich im Zwischenstand: Textform „[Foto]“, das Bild als JPEG (1280 × 960), Zustand „open“
  await expect.poll(async () => ((await draftOf()) || {}).drawings).toEqual(["open", null]);
  let d = await draftOf();
  expect(d.answers).toEqual(["[Foto]", ""]);
  expect(d.photos[0]).toMatch(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/);
  expect(d.photos[1]).toBeNull();
  // Rot, dick; Radierer; Rückgängig
  await w.getByRole("button", { name: "Farbe Rot – Zeichnung zu Aufgabe 1", exact: true }).click();
  await w.locator(".draw-thick").click();
  await expect(w.locator(".draw-color").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(w.locator(".draw-color").first()).toHaveAttribute("aria-pressed", "false");
  await drawWith(page, 1, [[200, 500], [900, 500]]);
  expect(isRed(await drawPx(page, 1, 700, 500))).toBe(true);
  expect(isRed(await drawPx(page, 1, 700, 505))).toBe(true);   // dick: 12 Pixel
  await w.locator(".draw-erase").click();
  await expect(w.locator(".draw-erase")).toHaveAttribute("aria-pressed", "true");
  await expect(w.locator(".draw-color[aria-pressed=true]")).toHaveCount(0);
  await drawWith(page, 1, [[700, 440], [700, 560]]);
  expect(isWhite(await drawPx(page, 1, 700, 500))).toBe(true);
  await w.locator(".draw-undo").click();
  expect(isRed(await drawPx(page, 1, 700, 500))).toBe(true);   // radiert – und zurückgenommen
  // Stift (Pointer Events wie auf dem Tablet): zeichnet; eine Berührung kurz danach (Handballen) nicht; liegt die Hand zuerst auf,
  // verwirft der Stift diesen Strich
  await w.getByRole("button", { name: "Farbe Blau – Zeichnung zu Aufgabe 1", exact: true }).click();
  await w.locator(".draw-thin").click();
  await pointerStrokes(page, 1, [["pen", 11, [[200, 120], [500, 120]]], ["touch", 12, [[200, 620], [500, 620]]]]);
  expect(isBlue(await drawPx(page, 1, 350, 120))).toBe(true);
  expect(isWhite(await drawPx(page, 1, 350, 620))).toBe(true);
  await page.waitForTimeout(2700);   // eine Weile kein Stift: der Finger zeichnet
  await pointerStrokes(page, 1, [["touch", 15, [[1000, 200], [1000, 400]]]]);
  expect(isBlue(await drawPx(page, 1, 1000, 300))).toBe(true);
  // die Hand liegt zuerst auf (Berührung, noch kein Stift), dann setzt der Stift auf: der Strich der Hand verschwindet
  await pointerStrokes(page, 1, [["touch", 13, [[600, 700], [900, 700]], "down"]]);
  expect(isBlue(await drawPx(page, 1, 750, 700))).toBe(true);
  await pointerStrokes(page, 1, [["pen", 14, [[600, 760], [900, 760]]], ["touch", 13, [[900, 700]], "up"]]);
  expect(isWhite(await drawPx(page, 1, 750, 700))).toBe(true);
  expect(isBlue(await drawPx(page, 1, 750, 760))).toBe(true);
  if (shots) {
    await page.locator("#t-1").screenshot({ path: join(shots, "7w-zeichnen.png") });
    await page.setViewportSize({ width: 390, height: 844 });   // Handy: Werkzeuge brechen um, die Fläche bleibt 4:3
    await page.locator("#a-1 .draww").screenshot({ path: join(shots, "7w-zeichnen-handy.png") });
    await page.setViewportSize({ width: 1280, height: 800 });
  }

  /* ---- Alles löschen (mit Rückfrage) und Rückgängig; ein Bild ersetzt die Zeichnung nur nach Rückfrage ---- */
  await w.locator(".draw-clear").click();
  expect(await confirmDialog(page, "Zeichnung löschen?")).toBe("Deine Zeichnung zu Aufgabe 1 wird gelöscht. Mit „Rückgängig“ kannst du das danach noch zurücknehmen.");
  expect(isWhite(await drawPx(page, 1, 400, 300))).toBe(true);
  await expect(w.locator(".draw-save")).toBeDisabled();
  await expect(w.locator(".draw-undo")).toBeFocused();
  await expect.poll(async () => ((await draftOf()) || {}).answers).toEqual(["", ""]);   // leer: kein Bild mehr im Zwischenstand
  expect((await draftOf()).photos).toBeUndefined();
  await w.locator(".draw-undo").click();
  expect(isDark(await drawPx(page, 1, 400, 300))).toBe(true);
  await expect.poll(async () => ((await draftOf()) || {}).answers).toEqual(["[Foto]", ""]);
  await w.locator("input.photo-file").nth(1).setInputFiles({ name: "anders.png", mimeType: "image/png", buffer: makePng(400, 300, [200, 60, 30]) });
  expect(await confirmDialog(page, "Zeichnung ersetzen?", false)).toBe("Deine Zeichnung zu Aufgabe 1 wird durch das ausgewählte Bild ersetzt. Abgegeben wird nur ein Bild.");
  await expect(w.locator(".photo-stat")).toHaveText("Deine Zeichnung bleibt.");
  await expect(w.locator(".draww")).toBeVisible();
  expect(isDark(await drawPx(page, 1, 400, 300))).toBe(true);

  /* ---- „Zeichnung speichern“ sperrt, Neuladen stellt alles wieder her, „Zeichnung ändern“ gibt frei ---- */
  await w.locator(".draw-save").click();
  await expect(w.locator(".draw-stat")).toHaveText(DRAW_SAVED_E2E);
  await expect(w.locator(".draw-save")).toHaveText("Zeichnung ändern");
  await expect(w.locator(".draw-save")).toBeFocused();
  await expect(page.locator("#dc-1")).toHaveAttribute("aria-label", "Zeichenfläche zu Aufgabe 1 – Zeichnung gespeichert");
  for (const sel of [".draw-color", ".draw-thin", ".draw-thick", ".draw-erase", ".draw-undo", ".draw-clear"]) await expect(w.locator(sel).first()).toBeDisabled();
  await drawWith(page, 1, [[200, 880], [700, 880]]);   // gesperrt: nichts ändert sich
  expect(isWhite(await drawPx(page, 1, 450, 880))).toBe(true);
  await expect.poll(async () => ((await draftOf()) || {}).drawings).toEqual(["saved", null]);
  const savedPhoto = (await draftOf()).photos[0];
  if (shots) await page.locator("#t-1").screenshot({ path: join(shots, "7w-gespeichert.png") });
  await typeAt(page, "#a-2", "Verdunstung und Niederschlag.");
  await page.waitForTimeout(700);
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(w.locator(".draw-save")).toHaveText("Zeichnung ändern");
  await expect.poll(async () => isDark(await drawPx(page, 1, 400, 300))).toBe(true);   // die Zeichnung als Ausgangsbild
  expect(isRed(await drawPx(page, 1, 300, 500))).toBe(true);
  await expect(w.locator(".draw-undo")).toBeDisabled();   // die einzelnen Striche kennt nur der Arbeitsspeicher
  await w.locator(".draw-save").click();
  await expect(w.locator(".draw-stat")).toHaveText("Du kannst weiterzeichnen. Ist deine Zeichnung fertig, klicke wieder auf „Zeichnung speichern“.");
  await expect(w.locator(".draw-save")).toHaveText("Zeichnung speichern");
  await expect.poll(async () => ((await draftOf()) || {}).drawings).toEqual(["open", null]);
  await drawWith(page, 1, [[200, 880], [700, 880]]);
  expect(isDark(await drawPx(page, 1, 450, 880))).toBe(true);
  expect(isDark(await drawPx(page, 1, 400, 300))).toBe(true);   // weiter auf der bisherigen Zeichnung
  await expect.poll(async () => ((await draftOf()) || {}).photos[0]).not.toBe(savedPhoto);

  /* ---- Abgabe: der Dialog nennt die noch offene Zeichnung – sie zählt trotzdem ---- */
  await page.click("#submit-btn");
  expect(await confirmDialog(page, "Jetzt abgeben?")).toBe("Deine Zeichnung zu Aufgabe 1 hast du noch nicht mit „Zeichnung speichern“ abgeschlossen – sie wird so abgegeben, wie sie jetzt ist.\n" +
    "Nach der Abgabe kannst du deine Antworten nicht mehr ändern. Deine Antworten gehen verschlüsselt an deine Lehrkraft; nur sie kann sie lesen.\n" + SUBMIT_AFTER);
  await expect(page.locator("#screen-done")).toHaveClass(/active/, { timeout: 30_000 });
  const priv = await teacherPriv();
  const row = (await d1Query(`SELECT stage, envelope FROM submissions WHERE sheet_code='${code}'`))[0];
  expect(row.stage).toBe("final");
  const fin = await openEnvelope(priv, JSON.parse(row.envelope));
  expect(Object.keys(fin.answers[0]).sort()).toEqual(["drawn", "final", "first", "photo"]);
  expect(fin.answers[0].drawn).toBe(true);
  expect(fin.answers[0].final).toBe("[Foto]");
  expect(fin.answers[0].photo).toMatch(/^data:image\/jpeg;base64,\/9j\//);
  expect(row.envelope).not.toContain(fin.answers[0].photo.slice(23, 120));
  expect(fin.answers[1]).toEqual({ first: "Verdunstung und Niederschlag.", final: "Verdunstung und Niederschlag." });
  const [sdl] = await Promise.all([page.waitForEvent("download"), page.click("#done-pdf")]);
  const st = pdfStructure(await readFile(await sdl.path()));
  expect(st.s).toMatch(/\/Type \/XObject \/Subtype \/Image \/Width 1280 \/Height 960 \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode/);
  await closePage(s);

  /* ---- Lehrkraft: „Abgegebene Zeichnung“, herunterladen als Zeichnung ---- */
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-sel-tasks .ansinfo").nth(0)).toContainText("Antwortart: Foto oder Zeichnung");
  await expect(tp.locator("#t-sel-tasks .ansinfo").nth(0)).toContainText("oder zeichnen direkt auf einer weißen Fläche (z. B. ein Schaubild)");
  await tp.locator("#t-subs-body tr.main").first().click();
  const det = tp.locator("#t-subs-body tr.details").first();
  await expect(det.locator(".dtask").nth(0).locator("table.cmp th")).toHaveText(["Abgegebene Zeichnung"]);
  await expect(det.locator(".dtask").nth(0).locator(".dphoto img")).toHaveAttribute("src", fin.answers[0].photo);
  await expect(det.locator(".dtask").nth(0).locator(".dphoto .photo-meta")).toHaveText(/^1280 × 960 Pixel · \d+ KB$/);
  await expect(det.locator(".dtask").nth(0).locator(".dphoto-view")).toHaveAccessibleName("Zeichnung zu Aufgabe 1 – vergrößern");
  if (shots) await det.locator(".dtask").nth(0).screenshot({ path: join(shots, "7w-lehrkraft.png") });
  await expect(det.locator(".dphoto-dl")).toHaveText("Zeichnung herunterladen");
  const [pdl] = await Promise.all([tp.waitForEvent("download"), det.locator(".dphoto-dl").click()]);
  expect(pdl.suggestedFilename()).toBe(`Feibeitsblatt-Zeichnung-${shown}-9a-ZeIc-Aufgabe-1.jpg`);
  expect((await readFile(await pdl.path())).toString("base64")).toBe(fin.answers[0].photo.slice(23));

  /* ---- Live-Gruppenarbeit: A zeichnet – B sieht die Aufgabe gesperrt, dann die Zeichnung; der Zustand gilt für alle ---- */
  const a = await openPage(browser), b = await openPage(browser);
  const A = a.page, B = b.page;
  await enterCode(A, shown);
  const { word, num } = await startGroupHost(A, ["MaxMu", "LiMu"], "8b");
  await openGroupSheet(A);
  await enterCode(B, shown);
  await joinGroup(B, word, num);
  await expect(B.locator("#screen-editor")).toHaveClass(/active/, { timeout: 30_000 });
  await expect(B.locator("#live-state")).toHaveText(/^Live verbunden · 2 Geräte/, { timeout: 30_000 });
  await drawWith(A, 1, [[200, 300], [600, 300], [600, 600]], { up: false });   // die Taste noch gedrückt: B sieht die Aufgabe belegt
  await expect(B.locator("#t-1")).toHaveClass(/live-locked/, { timeout: 15_000 });
  await expect(B.locator("#a-1 .draw-color").first()).toBeDisabled();
  await A.mouse.up();
  await expect.poll(async () => isDark(await drawPx(B, 1, 400, 300)), { timeout: 20_000 }).toBe(true);
  await expect(B.locator("#t-1")).not.toHaveClass(/live-locked/, { timeout: 20_000 });
  await expect(B.locator("#a-1 .draw-save")).toBeEnabled();
  await A.locator("#a-1 .draw-save").click();
  await expect(A.locator("#a-1 .draw-save")).toHaveText("Zeichnung ändern");
  await expect(B.locator("#a-1 .draw-save")).toHaveText("Zeichnung ändern", { timeout: 20_000 });
  await B.locator("#a-1 .draw-save").click();   // B gibt frei – auch für A
  await expect(A.locator("#a-1 .draw-save")).toHaveText("Zeichnung speichern", { timeout: 20_000 });
  await drawWith(B, 1, [[800, 200], [1100, 200]]);
  await expect.poll(async () => isDark(await drawPx(A, 1, 950, 200)), { timeout: 20_000 }).toBe(true);
  expect(isDark(await drawPx(A, 1, 400, 300))).toBe(true);   // die Zeichnung von A bleibt
  await closePage(a);
  await closePage(b);

  // aufräumen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

/* ---------- Infokästen vor und hinter Aufgaben (Block BOX) ---------- */
// Fläche einer Farbe als PDF-Operator (wie BOX_PDF_RGB): Infokästen in Lösungs-, Zwischenstand- und Notfall-PDF
const BOX_FILL = { "": "0.965 0.945 0.902", blue: "0.886 0.929 0.973", green: "0.894 0.945 0.875", yellow: "0.984 0.953 0.8" };
const fillOps = (content) => [...content.matchAll(/(?:q )?([\d.]+ [\d.]+ [\d.]+) rg [\d.]+ [\d.]+ [\d.]+ [\d.]+ re f/g)].map((m) => m[1]);
const pdfContents = (buf) => pdfStreams(buf).filter((x) => !/\/Type \/(XObject|Metadata|EmbeddedFile)/.test(x.dict)).map((x) => x.data.toString("latin1")).join("\n");

test("7x Infokästen: Lehrkraft fügt vor und hinter Aufgaben Infokästen ein (Titel groß und fett, Text formatiert, Hintergrund wie die Aufgaben oder rot/orange/gelb/grün/blau, Stelle per Auswahl oder ↑/↓; leere entfallen) → öffentlich als before/after; Schüler:innen sehen sie an ihrer Stelle in ihrer Farbe; die KI bekommt sie als Zusammenhang (Feedback und Checkliste); Lehrkraft-Ansicht, Vorlage, Sicherung → Import; Notfall-, Zwischenstand- und Lösungs-PDF mit farbiger Fläche", async ({ browser, request }) => {
  const shots = process.env.BOX_SHOTS_OUT;   // BOX_SHOTS_OUT=<Ordner>: Bildschirmfotos (Blatt-Editor, Schüler:in, Lehrkraft)
  if (shots) await mkdir(shots, { recursive: true });
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Wetter und Wasser");
  await tp.fill("#bq-1", "Erkläre den Wasserkreislauf.");
  await tp.fill("#bs-1", "Achte auf Verdunstung.");
  await tp.fill("#bq-2", "Nenne zwei Wolkenarten.");
  await tp.fill("#bs-2", "Achte auf Fachbegriffe.");
  await tp.fill("#bq-3", "Beschreibe ein Gewitter.");
  const boxRow = (k) => tp.locator("#b-rows > tr.bbox-row").nth(k);
  const order = () => tp.locator("#b-rows > tr").evaluateAll((l) => l.map((r) => (r.classList.contains("bbox-row") ? r.querySelector(".bbox-lbl").textContent : r.querySelector(".rowlbl").textContent)));
  await expect(tp.locator("#b-add-box")).toHaveAccessibleDescription(/Infokästen stehen zwischen den Aufgaben/);
  // Infokasten 1: kommt ans Ende, „Stelle“ setzt ihn vor Aufgabe 1; Titel, Text (fett per Strg+B), Hintergrund blau
  await tp.click("#b-add-box");
  await expect(tp.locator("#bbt-1")).toBeFocused();
  await expect(tp.locator("#bbp-1")).toHaveValue("end");
  await expect(boxRow(0).locator(".bbox-lbl")).toHaveText("Infokasten 1 · nach der letzten Aufgabe");
  await expect(tp.locator("#bbp-1 option")).toHaveText(["vor Aufgabe 1", "vor Aufgabe 2", "vor Aufgabe 3", "nach der letzten Aufgabe"]);
  await tp.fill("#bbt-1", "Teil A: Wasser");
  await tp.click("#bbx-1");
  await tp.keyboard.type("Lies zuerst ");
  await tp.keyboard.press("Control+b"); await tp.keyboard.type("M1"); await tp.keyboard.press("Control+b");
  await tp.keyboard.type(" genau.");
  await expect(boxRow(0).getByLabel("Wie die Aufgaben (Vorgabe)")).toBeChecked();
  await boxRow(0).getByLabel("Blau").check();
  await expect(boxRow(0).locator(".bbox")).toHaveCSS("background-color", "rgb(226, 237, 248)");
  await tp.selectOption("#bbp-1", "1");
  await expect(tp.locator("#bbp-1")).toBeFocused();
  // Infokasten 2: nur ein Titel, grün, bleibt am Ende; Infokasten 3: nur Text, ohne Farbe, vor Aufgabe 3; Infokasten 4 bleibt leer
  await tp.click("#b-add-box");
  await tp.fill("#bbt-2", "Geschafft!");
  await boxRow(1).getByLabel("Grün").check();
  await tp.click("#b-add-box");
  await tp.click("#bbx-3");
  await tp.keyboard.type("Jetzt kommt Teil B.");
  await tp.selectOption("#bbp-3", "3");
  await tp.click("#b-add-box");
  expect(await order()).toEqual(["Infokasten 1 · vor Aufgabe 1", "Aufgabe 1", "Aufgabe 2", "Infokasten 2 · vor Aufgabe 3", "Aufgabe 3", "Infokasten 3 · nach der letzten Aufgabe", "Infokasten 4 · nach der letzten Aufgabe"]);
  // ↑/↓ verschieben an Aufgaben vorbei – die Nummern folgen der Reihenfolge
  await boxRow(1).locator(".up").click();
  expect(await order()).toEqual(["Infokasten 1 · vor Aufgabe 1", "Aufgabe 1", "Infokasten 2 · vor Aufgabe 2", "Aufgabe 2", "Aufgabe 3", "Infokasten 3 · nach der letzten Aufgabe", "Infokasten 4 · nach der letzten Aufgabe"]);
  await expect(boxRow(1).locator(".up")).toHaveAccessibleName("Infokasten 2 nach oben verschieben");
  await boxRow(1).locator(".down").click();
  await expect(boxRow(1).locator(".down")).toBeFocused();
  await expect(boxRow(1).locator(".bbox-lbl")).toHaveText("Infokasten 2 · vor Aufgabe 3");
  await expect(tp.locator("#bbt-2")).toHaveValue("");
  await expect(tp.locator("#bbt-3")).toHaveValue("Geschafft!");
  // zu langer Text: dieselbe Grenze wie der Server, Meldung mit der Nummer
  await tp.locator("#bbx-2").evaluate((el) => { el.textContent = "x".repeat(4001); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await clickGen(tp);
  await expect(tp.locator("#b-err")).toHaveText("Infokasten 2: Der Text ist zu lang (höchstens 4.000 Zeichen).");
  await expect(tp.locator("#bbx-2")).toBeFocused();
  await tp.locator("#bbx-2").evaluate((el) => { el.textContent = ""; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await tp.click("#bbx-2");
  await tp.keyboard.type("Jetzt kommt Teil B.");
  if (shots) await tp.locator("table.builder").screenshot({ path: join(shots, "7x-editor.png") });
  await mockReset();
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  await expect(tp.locator("#b-res-box")).toBeHidden();
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  const pub = (await (await request.get("/api/sheet/" + code)).json()).sheet;
  expect(pub.tasks[0].before).toEqual([{ title: "Teil A: Wasser", body: [[{ t: "Lies zuerst " }, { t: "M1", f: "b" }, { t: " genau." }]], color: "blue" }]);
  expect("before" in pub.tasks[1] || "after" in pub.tasks[1]).toBe(false);
  expect(pub.tasks[2].before).toEqual([{ body: [[{ t: "Jetzt kommt Teil B." }]] }]);
  expect(pub.tasks[2].after).toEqual([{ title: "Geschafft!", color: "green" }]);   // der leere Infokasten 4 entfällt
  // Checkliste: die KI bekommt die Infokästen als Zusammenhang (Notlösung auf Klick; Claude bekommt sie über Unterricks)
  await ckFallback(tp);
  const ckPrompt = (await mockRequests("checklist")).pop().messages[1].content;
  expect(ckPrompt.startsWith("Infokästen der Lehrkraft auf dem Feibeitsblatt (Hinweise und Texte für die Schüler:innen zwischen den Aufgaben – nur als Zusammenhang):\n\n### Infokasten vor Aufgabe 1\n<<<\nÜberschrift: Teil A: Wasser\nLies zuerst M1 genau.\n>>>")).toBe(true);
  expect(ckPrompt).toContain("### Infokasten nach Aufgabe 3 (am Ende des Blattes)\n<<<\nÜberschrift: Geschafft!\n>>>");
  await confirmChecklist(tp);
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  // Blattdetails: an ihrer Stelle, mit Nummer und Farbe
  await tp.locator("#t-sel-det summary").click();
  await expect(tp.locator("#t-sel-tasks > .si > .task-label:first-child")).toHaveText(["Infokasten 1 · Hintergrund blau", "Aufgabe 1", "Aufgabe 2", "Infokasten 2", "Aufgabe 3", "Infokasten 3 · Hintergrund grün"]);
  await expect(tp.locator("#tdbox-1 .tbox-title")).toHaveText("Teil A: Wasser");
  await expect(tp.locator("#tdbox-1")).toHaveCSS("background-color", "rgb(226, 237, 248)");
  await expect(tp.locator("#tdbox-1 .tbox-text b")).toHaveText("M1");
  if (shots) await tp.locator("#t-sel-tasks").screenshot({ path: join(shots, "7x-lehrkraft.png") });
  // Notfall-Feibeitsblatt: Flächen in den Farben, Titel fett und größer, Text mit Formatierung
  const [adl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);
  const abuf = await readFile(await adl.path()), acont = pdfContents(abuf);
  if (shots) await writeFile(join(shots, "7x-notfall.pdf"), abuf);
  expect(fillOps(acont)).toEqual(expect.arrayContaining([BOX_FILL.blue, BOX_FILL[""], BOX_FILL.green]));
  const apieces = pdfPieces(acont);
  expect(apieces.find((x) => x.t === "Teil A: Wasser")).toMatchObject({ font: "F2", size: 14 });
  expect(apieces.find((x) => x.t === "M1")).toMatchObject({ font: "F2", size: 10.5 });
  const aText = apieces.map((x) => x.t).join("|");
  expect(aText.indexOf("Teil A: Wasser")).toBeLessThan(aText.indexOf("Aufgabe 1"));
  expect(aText.indexOf("Jetzt kommt Teil B.")).toBeGreaterThan(aText.indexOf("Aufgabe 2"));
  expect(aText.indexOf("Jetzt kommt Teil B.")).toBeLessThan(aText.indexOf("Aufgabe 3"));
  expect(aText.indexOf("Geschafft!")).toBeGreaterThan(aText.indexOf("Aufgabe 3"));

  // Schüler:in: an ihrer Stelle in ihrer Farbe – Titel als Überschrift (groß und fett), Text kleiner und nicht fett
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "Ole", nachname: "Wind", geb: "--03-09", klasse: "7c" });
  expect(await page.locator("#tasks > *").evaluateAll((l) => l.map((e) => e.className))).toEqual(["tbox tbox-blue", "task", "task", "tbox", "task", "tbox tbox-green"]);
  await expect(page.locator("#tb-1 h2.tbox-title")).toHaveText("Teil A: Wasser");
  await expect(page.locator("#tb-1")).toHaveCSS("background-color", "rgb(226, 237, 248)");
  await expect(page.locator("#tb-2")).toHaveCSS("background-color", await page.locator("#t-1").evaluate((e) => getComputedStyle(e).backgroundColor));
  await expect(page.locator("#tb-3")).toHaveCSS("background-color", "rgb(228, 241, 223)");
  const st = await page.evaluate(() => { const g = (q) => { const c = getComputedStyle(document.querySelector(q)); return { size: parseFloat(c.fontSize), weight: c.fontWeight }; };
    return { title: g("#tb-1 .tbox-title"), text: g("#tb-1 .tbox-text p"), task: g("#q-1") }; });
  expect(st.title.weight).toBe("700");
  expect(st.text.weight).toBe("400");
  expect(st.title.size).toBeGreaterThan(st.text.size * 1.2);
  expect(st.text.size).toBeLessThanOrEqual(st.task.size);
  await expect(page.locator("#tb-1 .tbox-text b")).toHaveText("M1");
  await expect(page.locator("#tb-2 .tbox-title")).toHaveCount(0);
  await expect(page.locator("#tb-2 .tbox-text")).toHaveText("Jetzt kommt Teil B.");
  await expect(page.locator("#screen-editor").locator("h1, h2").first()).toHaveId("sheet-title");   // die Überschrift des Blattes bleibt die erste
  if (shots) {   // die ganze Liste (der Schreibbereich scrollt): kurz ein hohes Fenster
    await page.setViewportSize({ width: 1280, height: 2600 });
    await page.locator("#tasks").screenshot({ path: join(shots, "7x-schueler.png") });
    await page.setViewportSize({ width: 1280, height: 800 });
  }
  await typeAt(page, "#a-1", "Wasser verdunstet, bildet Wolken und regnet ab.");
  await typeAt(page, "#a-2", "Kumulus und Stratus.");
  await typeAt(page, "#a-3", "Es blitzt und donnert.");
  // KI-Feedback: die Infokästen ganz vorn als Zusammenhang, Aufgaben und Antworten wie bisher
  await mockReset();
  await page.click("#fb-btn");
  await confirmDialog(page, "KI-Feedback anfordern?");
  await expect(page.locator("#t-1 .fbbox")).toBeVisible({ timeout: 60_000 });
  const prompt = (await mockRequests("check"))[0].messages[1].content;
  expect(prompt.startsWith("Infokästen der Lehrkraft auf dem Feibeitsblatt")).toBe(true);
  expect(prompt).toContain("### Infokasten vor Aufgabe 3\n<<<\nJetzt kommt Teil B.\n>>>");
  expect(prompt.indexOf("### Infokasten nach Aufgabe 3")).toBeLessThan(prompt.indexOf("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 1, 2, 3):"));
  expect(parsePrompt(prompt).map((x) => x.nr)).toEqual([1, 2, 3]);
  // Zwischenstand-PDF (Antwortseiten): Flächen an ihrer Stelle
  const [ddl] = await Promise.all([page.waitForEvent("download"), page.click("#ed-pdf")]);
  const dbuf = await readFile(await ddl.path()), dcont = pdfContents(dbuf);
  if (shots) await writeFile(join(shots, "7x-zwischenstand.pdf"), dbuf);
  expect(fillOps(dcont)).toEqual([BOX_FILL.blue, BOX_FILL[""], BOX_FILL.green]);
  const dText = pdfShownText(dbuf);
  expect(dText.indexOf("Teil A: Wasser")).toBeGreaterThan(dText.indexOf("Deine Antworten (Stand beim Sichern)"));
  expect(dText.indexOf("Geschafft!")).toBeGreaterThan(dText.indexOf("Beschreibe ein Gewitter."));
  // Abgabe → Lösungs-PDF mit den Infokästen (die übrigen Flächen: Antworten, Checkliste, Musterlösung, Fachbegriffe)
  await submit(page);
  const sbuf = (await donePdf(page)).buf, stext = pdfShownText(sbuf);
  if (shots) await writeFile(join(shots, "7x-loesungen.pdf"), sbuf);
  const boxFills = (buf) => fillOps(pdfContents(buf)).filter((c) => Object.values(BOX_FILL).includes(c));
  expect(boxFills(sbuf)).toEqual([BOX_FILL.blue, BOX_FILL[""], BOX_FILL.green]);
  expect(pdfTextOps(sbuf.toString("latin1")).find((x) => x.text === "Teil A: Wasser")).toMatchObject({ bold: true, size: 13.5 });
  expect(stext.indexOf("Teil A: Wasser")).toBeLessThan(stext.indexOf("Aufgabe 1"));
  expect(stext).toContain("Lies zuerst M1 genau.");
  await closePage(s);

  // Lösungs-PDF aus der Übersicht der Lehrkraft: dieselben Infokästen
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Abgabe");
  await tp.locator("#t-subs-body tr.main").first().click();
  const [tdl] = await Promise.all([tp.waitForEvent("download"), tp.locator("#t-subs-body tr.details:visible .dpdf").click()]);
  expect(boxFills(await readFile(await tdl.path()))).toEqual([BOX_FILL.blue, BOX_FILL[""], BOX_FILL.green]);
  // Vorlage: Infokästen an ihrer Stelle, mit Farbe und formatiertem Text
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  expect(await order()).toEqual(["Infokasten 1 · vor Aufgabe 1", "Aufgabe 1", "Aufgabe 2", "Infokasten 2 · vor Aufgabe 3", "Aufgabe 3", "Infokasten 3 · nach der letzten Aufgabe"]);
  await expect(tp.locator("#bbt-1")).toHaveValue("Teil A: Wasser");
  await expect(boxRow(0).getByLabel("Blau")).toBeChecked();
  await expect(boxRow(2).getByLabel("Grün")).toBeChecked();
  await expect(tp.locator("#bbx-1 b")).toHaveText("M1");
  await tp.click("#b-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  // Sicherung: sichtbar mit Nummer, Farbe und Titel, im Datensatz before/after → Import öffnet den Blatt-Editor mit den Infokästen
  const [xdl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-export")]);
  const xbuf = await readFile(await xdl.path());
  expect(pdfShownText(xbuf)).toContain("Infokasten 1 (Hintergrund blau): Teil A: Wasser");
  expect(pdfShownText(xbuf)).toContain("Infokasten 3 (Hintergrund grün): Geschafft!");
  const rec = JSON.parse(pdfStreams(xbuf).find((x) => /\/FbSheet 1/.test(x.dict)).data.toString("utf8"));
  expect(rec.tasks[0].before).toEqual(pub.tasks[0].before);
  expect(rec.tasks[2].after).toEqual(pub.tasks[2].after);
  await tp.setInputFiles("#t-import-file", { name: "sicherung.pdf", mimeType: "application/pdf", buffer: xbuf });
  await expect(tp.locator("#tv-builder")).toBeVisible();
  expect(await order()).toEqual(["Infokasten 1 · vor Aufgabe 1", "Aufgabe 1", "Aufgabe 2", "Infokasten 2 · vor Aufgabe 3", "Aufgabe 3", "Infokasten 3 · nach der letzten Aufgabe"]);
  await expect(boxRow(2).getByLabel("Grün")).toBeChecked();
  await tp.click("#b-back");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("7y Blatt-Editor als Schüleransicht: jedes Element steht so da, wie es die Schüler:innen sehen, mit einem Stift zum Bearbeiten (Titel, Aufgabenstellung, Material, Video, Antwortfeld als Textfeld, Tabelle samt Vorgabe, Lückentext, Weltkarte, Foto; Vorschläge für die Checkliste nur für die Lehrkraft; Infokasten); „Fertig“ zeigt die Änderung und gibt den Fokus an den Stift zurück; „Code generieren“ öffnet ein geschlossenes Feld mit Fehler; „Als Vorlage verwenden“ zeigt alles geschlossen", async ({ browser }) => {
  const SHOTS = process.env.BUILDER_SHOTS_OUT;   // BUILDER_SHOTS_OUT=<Ordner>: Bildschirmfotos des Blatt-Editors
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  const rows = tp.locator("#b-rows > tr.btask"), r1 = rows.nth(0);
  const pen = (name) => tp.getByRole("button", { name: name + " bearbeiten", exact: true });
  const done = (name) => tp.getByRole("button", { name: "Fertig – " + name, exact: true });
  // Neues Blatt: Titel, Aufgabenstellung und Vorschläge gleich zum Eintragen offen; das Antwortfeld steht wie bei den Schüler:innen da
  await expect(tp.locator("#b-title")).toBeFocused();
  await expect(tp.locator("#b-title-sec")).toHaveClass(/editing/);
  await expect(r1.locator(".bsec-q")).toHaveClass(/editing/);
  await expect(r1.locator(".bsec-sol")).toHaveClass(/editing/);
  await expect(r1.locator(".bsec-ans")).not.toHaveClass(/editing/);
  await expect(r1.locator(".bsec-ans .bp-answer")).toHaveText("Deine Antwort …");
  await expect(r1.locator(".bsec-ans .bp-btn")).toHaveText(["Rechtschreibung und Grammatik prüfen"]);
  await expect(pen("Antwortfeld zu Aufgabe 1")).toHaveAttribute("title", "Antwortfeld zu Aufgabe 1 bearbeiten");
  await expect(r1.locator(".bmat-add")).toHaveText("+ Material hinzufügen");
  await expect(r1.locator(".bsec-mat .bmat-edit")).toBeHidden();
  // Titel: „Fertig“ → Ansicht, Fokus auf den Stift; mit der Tastatur wieder auf
  await tp.fill("#b-title", "Wasser im Alltag");
  await done("Titel").click();
  await expect(tp.locator("#b-title-sec .bp-title")).toHaveText("Wasser im Alltag");
  await expect(tp.locator("#b-title")).toBeHidden();
  await expect(pen("Titel")).toBeFocused();
  await tp.keyboard.press("Enter");
  await expect(tp.locator("#b-title")).toBeFocused();
  await done("Titel").click();
  // Aufgabenstellung mit einem fetten Wort
  await tp.click("#bq-1");
  await tp.keyboard.type("Beschreibe, wie viel ");
  await tp.keyboard.press("Control+b"); await tp.keyboard.type("Wasser"); await tp.keyboard.press("Control+b");
  await tp.keyboard.type(" du an einem Tag nutzt.");
  await done("Aufgabenstellung 1").click();
  await expect(r1.locator(".bsec-q .bp-text")).toHaveText("Beschreibe, wie viel Wasser du an einem Tag nutzt.");
  await expect(r1.locator(".bsec-q .bp-text b")).toHaveText("Wasser");
  await expect(pen("Aufgabenstellung 1")).toBeFocused();
  // Vorschläge für die Checkliste: nur für die Lehrkraft (gestrichelt), als Liste
  await tp.fill("#bs-1", "nennt Duschen und Trinken\nschätzt die Menge in Litern");
  await done("Vorschläge für die Checkliste 1").click();
  await expect(r1.locator(".bsec-sol .bteach-h")).toHaveText("Vorschläge für die Checkliste – nur für Sie sichtbar");
  await expect(r1.locator(".bsec-sol .bteach-list li")).toHaveText(["nennt Duschen und Trinken", "schätzt die Menge in Litern"]);
  // Material: „+ Material hinzufügen“ öffnet den Editor (der Knopf verschwindet), „Fertig“ zeigt es wie bei den Schüler:innen
  await r1.locator(".bmat-add").click();
  await expect(r1.locator(".bmat-edit")).toBeFocused();
  await expect(r1.locator(".bmat-add")).toBeHidden();
  await tp.keyboard.type("Eine Dusche braucht etwa 60 Liter.");
  await done("Material zu Aufgabe 1").click();
  await expect(r1.locator(".bp-material .sublabel")).toHaveText("Material");
  await expect(r1.locator(".bp-material")).toContainText("Eine Dusche braucht etwa 60 Liter.");
  await expect(r1.locator(".bmat-add")).toBeHidden();
  await expect(pen("Material zu Aufgabe 1")).toBeFocused();
  // Video: nach dem Einbetten die Liste zum Entfernen, nach „Fertig“ der Platzhalter wie bei den Schüler:innen – nie ein Player
  await r1.locator(".badd .bvid-add").click();
  await tp.fill("#yd-url", "https://youtu.be/" + YT_ID1 + "?t=90");
  await tp.fill("#yd-title", "Wasser sparen");
  await tp.click("#yd-ok");
  await expect(r1.locator(".bsec-vid")).toHaveClass(/editing/);
  await expect(r1.locator("li.bvid")).toHaveCount(1);
  await done("Videos zu Aufgabe 1").click();
  await expect(r1.locator(".bp-yt-title")).toHaveText("Wasser sparen (ab 1:30)");
  await expect(r1.locator(".bp-yt-note")).toHaveText(YT_CONSENT);
  await expect(r1.locator(".bp-yt .bp-btn")).toHaveText(YT_LOAD);
  await expect(r1.locator(".bp-yt a")).toHaveAttribute("href", "https://www.youtube.com/watch?v=" + YT_ID1 + "&t=90s");
  // Antwortfeld: Tabelle mit einer Vorgabe
  await pen("Antwortfeld zu Aufgabe 1").click();
  await expect(tp.locator("#bt-1")).toBeFocused();
  await tp.selectOption("#bt-1", "table");
  await tp.fill("#bc-1", "Tätigkeit; Liter");
  await tp.fill("#br-1", "2");
  await r1.locator("input.bans-pre").first().fill("Duschen");
  await done("Antwortfeld zu Aufgabe 1").click();
  await expect(r1.locator(".bp-table th")).toHaveText(["Tätigkeit", "Liter"]);
  await expect(r1.locator(".bp-table tbody tr")).toHaveCount(2);
  await expect(r1.locator(".bp-table td.tpre")).toHaveText(["Duschen"]);
  await expect(r1.locator(".bsec-ans .bp-btn")).toHaveText(["+ Zeile"]);
  await expect(pen("Antwortfeld zu Aufgabe 1")).toBeFocused();
  // Aufgabe 2 (ein neues Blatt beginnt mit drei leeren Aufgaben): Lückentext mit Bausteinen (alphabetisch samt Ablenker, Lücken nummeriert)
  await expect(rows).toHaveCount(3);
  const r2 = rows.nth(1);
  await tp.click("#bq-2");
  await tp.keyboard.type("Setze die richtigen Wörter ein.");
  await done("Aufgabenstellung 2").click();
  await pen("Antwortfeld zu Aufgabe 2").click();
  await tp.selectOption("#bt-2", "gap");
  await r2.locator("input.bgap-mode[value=bank]").check();
  await tp.fill("#bg-2", "Wasser [verdunstet] und bildet [Wolken].");
  await tp.fill("#bx-2", "Steine");
  await done("Antwortfeld zu Aufgabe 2").click();
  await expect(r2.locator(".bp-gaptext")).toHaveText("Wasser 1 und bildet 2.");
  await expect(r2.locator(".bp-gslot")).toHaveText(["1", "2"]);
  await expect(r2.locator(".bp-gchip")).toHaveText(["Steine", "verdunstet", "Wolken"]);
  // Aufgabe 3: Weltkarte mit der ersten, noch leeren Karte (Hinweis statt Vorschlägen für die Checkliste), dann Foto oder Zeichnung
  const r3 = rows.nth(2);
  await tp.click("#bq-3");
  await tp.keyboard.type("Fotografiere deinen Wasserfilter.");
  await done("Aufgabenstellung 3").click();
  await pen("Antwortfeld zu Aufgabe 3").click();
  await tp.selectOption("#bt-3", "map");
  await done("Antwortfeld zu Aufgabe 3").click();
  await expect(r3.locator(".bp-mcard-label")).toHaveText(["(ohne Bezeichnung)"]);
  await expect(r3.locator(".bp-mhelp")).toHaveText(/^Wähle zuerst eine Karte und klicke dann auf das passende Land in der Weltkarte\./);
  await expect(r3.locator("svg.bp-world")).toHaveCount(1);
  await expect(r3.locator(".bsec-sol")).toBeHidden();
  await expect(r3.locator(".nosol")).toHaveText(/^Für die Weltkarten-Zuordnung gibt es keine Checkliste: .* im Antwortfeld \(Stift\)/);
  await pen("Antwortfeld zu Aufgabe 3").click();
  await tp.selectOption("#bt-3", "photo");
  await done("Antwortfeld zu Aufgabe 3").click();
  await expect(r3.locator(".bp-photo-none")).toHaveText("Noch kein Foto.");
  await expect(r3.locator(".bsec-ans .bp-btn")).toHaveText(["Foto aufnehmen", "Bild auswählen"]);
  await expect(r3.locator(".bsec-sol")).toBeVisible();
  // Infokasten: vor Aufgabe 2, grün – Ansicht mit Titel und Text auf der Fläche
  await tp.click("#b-add-box");
  const bx = tp.locator("#b-rows > tr.bbox-row").nth(0);
  await expect(tp.locator("#bbt-1")).toBeFocused();
  await tp.fill("#bbt-1", "Tipp");
  await tp.click("#bbx-1");
  await tp.keyboard.type("Trinke genug Wasser.");
  await bx.getByLabel("Grün").check();
  await tp.selectOption("#bbp-1", "2");
  await done("Infokasten 1").click();
  await expect(bx.locator(".bp-tbox")).toHaveClass(/tbox-green/);
  await expect(bx.locator(".bp-tbox-title")).toHaveText("Tipp");
  await expect(bx.locator(".bp-tbox-text")).toHaveText("Trinke genug Wasser.");
  await expect(pen("Infokasten 1")).toBeFocused();
  // Jeder sichtbare Stift hat einen eigenen Namen; im Blatt-Editor nie die Bausteine des Schreibbereichs (Tests zählen sie seitenweit)
  expect(await tp.locator("#tv-builder .bpen:visible").evaluateAll((l) => l.map((b) => b.getAttribute("aria-label")))).toEqual([
    "Titel bearbeiten", "Aufgabenstellung 1 bearbeiten", "Material zu Aufgabe 1 bearbeiten", "Videos zu Aufgabe 1 bearbeiten", "Antwortfeld zu Aufgabe 1 bearbeiten",
    "Vorschläge für die Checkliste 1 bearbeiten", "Infokasten 1 bearbeiten", "Aufgabenstellung 2 bearbeiten", "Antwortfeld zu Aufgabe 2 bearbeiten",
    "Aufgabenstellung 3 bearbeiten", "Antwortfeld zu Aufgabe 3 bearbeiten"]);
  expect(await tp.locator("#tv-builder").evaluate((el) => el.querySelectorAll(".task, .task-text, .task-material, .yt-load, .filebtn, .tbox, iframe, textarea.answer, .tablew, .mapw, .photow, .gapw").length)).toBe(0);
  // „+ Aufgabe hinzufügen“: die neue Aufgabe steht zum Eintragen offen; ✕ entfernt die leere ohne Rückfrage, der Fokus geht an den Stift der vorigen
  await tp.click("#b-add");
  await expect(tp.locator("#bq-4")).toBeFocused();
  await expect(rows.nth(3).locator(".bsec-q")).toHaveClass(/editing/);
  await rows.nth(3).locator(".acts .x").click();
  await expect(rows).toHaveCount(3);
  await expect(pen("Aufgabenstellung 3")).toBeFocused();
  // Handy: kein waagerechtes Scrollen
  await tp.setViewportSize({ width: 375, height: 800 });
  // (die unsichtbaren Messfelder der wachsenden Textfelder behalten bis zum nächsten Bildaufbau ihre alte Breite)
  await expect.poll(() => tp.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await tp.setViewportSize({ width: 1280, height: 800 });
  await shots(tp, "7y-blatt-editor", [375, 1280], SHOTS);
  // „Code generieren“ öffnet ein geschlossenes Feld mit Fehler und setzt den Fokus hinein
  await pen("Aufgabenstellung 2").click();
  await tp.locator("#bq-2").evaluate((el) => { el.textContent = ""; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await done("Aufgabenstellung 2").click();
  await expect(r2.locator(".bsec-q .bp-empty")).toHaveText("Noch keine Aufgabenstellung – mit dem Stift eintragen.");
  await clickGen(tp);
  await expect(tp.locator("#b-err")).toHaveText("Zeile 2: Bitte eine Aufgabenstellung eintragen.");
  await expect(r2.locator(".bsec-q")).toHaveClass(/editing/);
  await expect(tp.locator("#bq-2")).toBeFocused();
  await tp.keyboard.type("Setze die richtigen Wörter ein.");
  await shots(tp, "7y-blatt-editor-offen", [375, 1280], SHOTS);
  // Gesendet wird, was in den (auch geschlossenen) Feldern steht
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown = (await tp.locator("#b-res-code").textContent()).trim();
  const body = JSON.parse((await t.calls((r) => r.method === "POST" && r.path === "/api/teacher/sheets")).at(-1).reqBody);
  expect(body.title).toBe("Wasser im Alltag");
  expect(body.tasks.map((x) => x.text)).toEqual(["Beschreibe, wie viel Wasser du an einem Tag nutzt.", "Setze die richtigen Wörter ein.", "Fotografiere deinen Wasserfilter."]);
  expect(body.tasks[0].textFmt).toEqual([[{ t: "Beschreibe, wie viel " }, { t: "Wasser", f: "b" }, { t: " du an einem Tag nutzt." }]]);
  expect(body.tasks[0].solution).toBe("nennt Duschen und Trinken\nschätzt die Menge in Litern");
  expect(body.tasks[0].material).toEqual([[{ t: "Eine Dusche braucht etwa 60 Liter." }]]);
  expect(body.tasks[0].videos).toEqual([{ id: YT_ID1, start: 90, title: "Wasser sparen" }]);
  expect(body.tasks[0].answer).toMatchObject({ type: "table", columns: ["Tätigkeit", "Liter"], rows: 2 });
  expect(body.tasks[1].answer).toMatchObject({ type: "gap", mode: "bank" });
  expect(body.tasks[1].before).toEqual([{ title: "Tipp", body: [[{ t: "Trinke genug Wasser." }]], color: "green" }]);
  expect(body.tasks[2].answer).toEqual({ type: "photo" });
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  // „Als Vorlage verwenden“: alles Ausgefüllte geschlossen als Ansicht, der Fokus auf dem Stift des Titels
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(pen("Titel")).toBeFocused();
  await expect(tp.locator("#b-title-sec .bp-title")).toHaveText("Wasser im Alltag");
  for (const part of ["q", "mat", "vid", "ans", "sol"]) await expect(r1.locator(".bsec-" + part), part).not.toHaveClass(/editing/);
  await expect(r1.locator(".bsec-q .bp-text b")).toHaveText("Wasser");
  await expect(r1.locator(".bp-table td.tpre")).toHaveText(["Duschen"]);
  await expect(r1.locator(".bp-yt-title")).toHaveText("Wasser sparen (ab 1:30)");
  await expect(r2.locator(".bp-gchip")).toHaveText(["Steine", "verdunstet", "Wolken"]);
  await expect(tp.locator("#b-rows > tr.bbox-row .bp-tbox-title")).toHaveText("Tipp");
  await expect(r3.locator(".bp-photo-none")).toHaveText("Noch kein Foto.");
  await tp.click("#b-back");   // unverändert: ohne Rückfrage
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("7z Live-Bearbeiten: Lehrkraft ändert ein veröffentlichtes Blatt, während Schüler:innen schreiben – solange sie bearbeitet, sind KI-Feedback und Abgabe gesperrt (die Seiten fragen nach dem Stand); „Änderungen veröffentlichen“ behält Bilder, verschiebt, ändert und ergänzt Aufgaben → die Seiten der Schüler:innen bauen sich mit ihren Antworten an der richtigen Stelle neu auf (Hinweis, Markierungen); ein zweites Fenster übernimmt nach Rückfrage (das erste kann dann nicht veröffentlichen), eine entfernte Aufgabe wird zur „früheren Antwort“; Checkliste und Musterlösung neuer bzw. geänderter Aufgaben sind neu zu bestätigen; Abgaben einer früheren Fassung stehen bei den richtigen Aufgaben", async ({ browser, request }) => {
  const SV_EDITING = "Deine Lehrkraft ändert gerade dieses Feibeitsblatt. KI-Feedback und Abgeben gehen erst wieder, wenn sie damit fertig ist – du kannst so lange weiterschreiben.";
  const poll = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));   // wie das Zurückkehren in den Tab: sofort nachsehen
  const rows = (page) => page.locator("#b-rows > tr.btask");
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Wasserkreislauf");
  await tp.fill("#bq-1", "Wie entstehen Wolken?");
  await tp.fill("#bs-1", "Verdunstung");
  await rows(tp).nth(0).locator("input.bimg-input").setInputFiles([{ name: "wolke.png", mimeType: "image/png", buffer: makePng(40, 30, [90, 140, 200]) }]);
  await expect(rows(tp).nth(0).locator(".bimg")).toHaveCount(1);
  await tp.fill("#bq-2", "Wohin fließt Regenwasser?");
  await tp.fill("#bs-2", "Grundwasser");
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible();
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  await expect(tp.locator("#b-res-img")).toHaveText("Das Bild ist gespeichert.", { timeout: 30_000 });
  await confirmChecklist(tp, { solution: true });
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  const pub1 = await (await request.get("/api/sheet/" + code)).json();
  const imgId = pub1.sheet.tasks[0].images[0].id;
  expect(pub1.sheet.version).toBe(1);
  expect(pub1.sheet.tids).toEqual(["n1", "n2"]);

  // Schüler:in O gibt gleich ab (Fassung 1, ohne KI-Feedback); Schüler:in L holt KI-Feedback und schreibt weiter
  const s0 = await openPage(browser);
  await enterCode(s0.page, shown);
  await fillPerson(s0.page, { vorname: "Ole", nachname: "Berg", geb: "--02-03", klasse: "6a" });
  await s0.page.fill("#a-1", "O: durch Verdunstung");
  await s0.page.fill("#a-2", "O: ins Grundwasser");
  await submit(s0.page, { title: "Ohne KI-Feedback abgeben?" });
  await closePage(s0);
  const s1 = await openPage(browser);
  const p1 = s1.page;
  await enterCode(p1, shown);
  await fillPerson(p1, { vorname: "Lena", nachname: "Wolf", geb: "--05-06", klasse: "6b" });
  await p1.fill("#a-1", "Durch Verdunstung.");
  await p1.fill("#a-2", "Ins Meer.");
  await requestFeedback(p1);
  await expect(p1.locator("#fb-1 li.ck-ok")).toHaveCount(1);
  await expect(p1.locator("#fb-2 li.ck-miss")).toHaveCount(1);

  // Lehrkraft: „Live bearbeiten“ – derselbe Blatt-Editor mit dem veröffentlichten Stand
  await tp.click("#t-live-edit");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#b-h1")).toHaveText("Feibeitsblatt live bearbeiten");
  await expect(tp.locator("#b-gen")).toHaveText("Änderungen veröffentlichen");
  await expect(tp.locator("#b-edit-cancel")).toBeVisible();
  await expect(tp.locator("#b-set")).toBeHidden();
  await expect(tp.locator("#b-edit-note")).toContainText("Sie bearbeiten das veröffentlichte Feibeitsblatt „Wasserkreislauf“ (Code " + shown + ").");
  await expect(rows(tp)).toHaveCount(2);
  await expect(rows(tp).nth(0).locator(".bimg")).toHaveCount(1);
  expect(await (await request.get("/api/sheet/" + code + "/v")).json()).toEqual({ ok: true, v: 1, editing: true });
  // die Seite der Schüler:in sperrt KI-Feedback und Abgabe – weiterschreiben geht
  await poll(p1);
  await expect(p1.locator("#sv-lock")).toHaveText(SV_EDITING);
  await expect(p1.locator("#sv-lock2")).toHaveText(SV_EDITING);
  await expect(p1.locator("#submit-btn")).toBeDisabled();
  await expect(p1.locator("#fb-btn")).toBeDisabled();
  await p1.fill("#a-2", "Ins Meer und ins Grundwasser.");
  // die Lehrkraft verschiebt Aufgabe 2 nach oben, ändert ihre Aufgabenstellung und ergänzt eine Aufgabe
  await rows(tp).nth(1).locator("td.act .iconbtn.up").click();
  await bEdit(tp, 1, "q");
  await rows(tp).nth(0).locator(".bq-edit").fill("Wohin fließt das Regenwasser nach einem Gewitter?");
  await tp.click("#b-add");
  await rows(tp).nth(2).locator(".bq-edit").fill("Warum regnet es im Gebirge häufiger?");
  await bEdit(tp, 3, "sol");
  await tp.fill("#bs-3", "Steigungsregen");
  await tp.click("#b-gen");
  await expect(tp.locator("#tv-overview")).toBeVisible({ timeout: 30_000 });
  await expect(tp.locator("#t-export-status")).toContainText("Änderungen veröffentlicht (Fassung 2).");
  await expect(tp.locator("#t-export-status")).toContainText("Bitte bestätigen Sie Checkliste und Musterlösung der Aufgaben 1 und 3 neu");
  await expect(tp.locator("#t-sel-meta")).toContainText("live geändert (Fassung 2)");
  const pub2 = await (await request.get("/api/sheet/" + code)).json();
  expect(pub2.sheet.version).toBe(2);
  expect(pub2.sheet.tasks.map((x) => x.text)).toEqual(["Wohin fließt das Regenwasser nach einem Gewitter?", "Wie entstehen Wolken?", "Warum regnet es im Gebirge häufiger?"]);
  expect(pub2.sheet.tids.slice(0, 2)).toEqual(["n2", "n1"]);
  expect(pub2.sheet.tasks[1].images.map((m) => m.id)).toEqual([imgId]);   // das Bild bleibt (nicht neu hochgeladen)
  expect(pub2.sheet.aiTasks).toEqual([2]);   // Aufgaben 1 und 3: Checkliste neu zu bestätigen – bis dahin kein KI-Feedback
  expect((await (await request.get("/api/sheet/" + code + "/v")).json()).editing).toBe(false);
  // Abgabe der Fassung 1 in der Lehrkraft-Ansicht: die Antworten stehen bei ihren Aufgaben (über die Kennungen)
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Abgabe · 1 Erstversuch ohne Überarbeitung");
  await tp.locator("#t-subs-body tr.main").first().click();
  const det0 = tp.locator("#t-subs-body tr.details:visible");
  await expect(det0.locator(".dtask").nth(0)).toContainText("O: ins Grundwasser");
  await expect(det0.locator(".dtask").nth(1)).toContainText("O: durch Verdunstung");
  await expect(det0.locator(".dsv")).toHaveText("Dieser Eintrag gehört zu einer früheren Fassung des Feibeitsblattes – die Antworten stehen bei ihren Aufgaben, so wie diese heute lauten. Aufgabe 3 gab es damals noch nicht.");

  // Schüler:in L: die neue Fassung – Antworten an der richtigen Stelle, Hinweis und Markierungen, frei
  await poll(p1);
  await expect(p1.locator("#sv-note")).toHaveText("Deine Lehrkraft hat dieses Feibeitsblatt gerade geändert. Neu ist Aufgabe 3. Geändert wurde Aufgabe 1. Die Nummern der Aufgaben haben sich geändert. Deine Antworten stehen weiter bei ihren Aufgaben.", { timeout: 30_000 });
  await expect(p1.locator("#sv-lock")).toBeHidden();
  await expect(p1.locator("#q-1")).toHaveText("Wohin fließt das Regenwasser nach einem Gewitter?");
  await expect(p1.locator("#a-1")).toHaveValue("Ins Meer und ins Grundwasser.");
  await expect(p1.locator("#a-2")).toHaveValue("Durch Verdunstung.");
  await expect(p1.locator("#a-3")).toHaveValue("");
  await expect(p1.locator("#t-1 .sv-badge")).toHaveText("geändert");
  await expect(p1.locator("#t-3 .sv-badge")).toHaveText("neu");
  await expect(p1.locator("#t-2 .sv-badge")).toHaveCount(0);
  await expect(p1.locator("#fb-2 li.ck-ok")).toHaveCount(1);   // das KI-Feedback bleibt bei seiner Aufgabe
  await expect(p1.locator("#submit-btn")).toBeEnabled();
  await p1.fill("#a-3", "Wegen der Berge.");
  await p1.waitForTimeout(700);
  await p1.reload();   // der Zwischenstand trägt die Kennungen: nach dem Neuladen dieselbe Zuordnung
  await p1.click("#resume-btn");
  await expect(p1.locator("#screen-editor")).toHaveClass(/active/);
  await expect(p1.locator("#a-1")).toHaveValue("Ins Meer und ins Grundwasser.");
  await expect(p1.locator("#a-3")).toHaveValue("Wegen der Berge.");
  await submit(p1);
  await closePage(s1);

  // Schüler:in M schreibt in der Fassung 2 auch zu Aufgabe 3
  const s2 = await openPage(browser);
  const p2 = s2.page;
  await enterCode(p2, shown);
  await fillPerson(p2, { vorname: "Mia", nachname: "Hahn", geb: "--07-08", klasse: "6b" });
  await p2.fill("#a-1", "In den Fluss.");
  await p2.fill("#a-3", "Weil die Luft aufsteigt.");
  await p2.waitForTimeout(700);

  // zweites Fenster der Lehrkraft: die Bearbeitung läuft schon im ersten → Rückfrage, übernehmen, Aufgabe 3 entfernen, veröffentlichen
  await tp.click("#t-live-edit");
  await expect(tp.locator("#b-h1")).toHaveText("Feibeitsblatt live bearbeiten");
  const t2 = await openPage(browser);
  const tq = t2.page;
  await teacherLogin(tq, PW);
  await tq.locator("#t-sheets-body tr", { hasText: "Wasserkreislauf" }).click();
  await expect(tq.locator("#t-sel-code")).toHaveText(shown);
  await expect(tq.locator("#t-sheets-body tr", { hasText: "Wasserkreislauf" }).locator(".editbadge")).toHaveText("wird bearbeitet");
  await tq.click("#t-live-edit");
  await confirmDialog(tq, "Wird gerade bearbeitet");
  await expect(tq.locator("#b-h1")).toHaveText("Feibeitsblatt live bearbeiten");
  await expect(rows(tq)).toHaveCount(3);
  await rows(tq).nth(2).locator("td.act .iconbtn.x").click();
  await confirmDialog(tq, "Zeile entfernen?");
  await expect(rows(tq)).toHaveCount(2);
  await tq.click("#b-gen");
  await expect(tq.locator("#t-export-status")).toContainText("Änderungen veröffentlicht (Fassung 3).", { timeout: 30_000 });
  await expect(tq.locator("#t-export-status")).toContainText("der Aufgabe 1 neu");
  await closePage(t2);
  // das erste Fenster kann nicht mehr veröffentlichen – und nach dem Übernehmen passt seine Fassung nicht mehr
  await tp.click("#b-gen");
  // (je nachdem, ob sein Lebenszeichen den Verlust schon bemerkt hat – es sendet den Stand mit und belegt das Blatt so nie wieder)
  await expect(tp.locator("#b-err")).toHaveText(/^(Nicht veröffentlicht – Die Bearbeitung ist abgelaufen oder wurde in einem anderen Fenster übernommen – Ihre Änderungen sind nicht veröffentlicht\.|Diese Bearbeitung ist nicht mehr gültig – siehe Hinweis oben\.)$/);
  expect((await (await request.get("/api/sheet/" + code + "/v")).json()).editing).toBe(false);
  await expect(tp.locator("#b-edit-note")).toContainText("Die Bearbeitung wurde in einem anderen Fenster oder auf einem anderen Gerät übernommen");
  await tp.getByRole("button", { name: "Bearbeitung hier wieder übernehmen" }).click();
  await expect(tp.locator("#b-edit-note")).toHaveText("Inzwischen wurde eine neue Fassung dieses Feibeitsblattes veröffentlicht. Ihre Änderungen hier passen nicht mehr dazu – bitte brechen Sie ab und öffnen Sie „Live bearbeiten“ erneut.");
  await tp.click("#b-edit-cancel");
  await expect(tp.locator("#tv-overview")).toBeVisible();
  await expect.poll(async () => (await (await request.get("/api/sheet/" + code + "/v")).json()), { timeout: 10_000 }).toEqual({ ok: true, v: 3, editing: false });

  // Schüler:in M: Aufgabe 3 gibt es nicht mehr – ihre Antwort steht oben unter „Frühere Antworten“ (wird nicht abgegeben)
  await poll(p2);
  await expect(p2.locator("#sv-note")).toHaveText("Deine Lehrkraft hat dieses Feibeitsblatt gerade geändert. Eine Aufgabe wurde entfernt. Deine übrigen Antworten stehen bei ihren Aufgaben. Eine Antwort passt zu keiner Aufgabe mehr – du findest sie oben unter „Frühere Antworten“.", { timeout: 30_000 });
  await expect(p2.locator("#tasks .task")).toHaveCount(2);
  await expect(p2.locator("#a-1")).toHaveValue("In den Fluss.");
  await expect(p2.locator("#sv-orphans h2")).toHaveText("Frühere Antworten");
  await expect(p2.locator("label[for=svo-1]")).toHaveText("Deine Antwort zur früheren Aufgabe 3");
  await expect(p2.locator("#svo-1")).toHaveValue("Weil die Luft aufsteigt.");
  await p2.waitForTimeout(700);
  await p2.reload();   // bleibt im Zwischenstand
  await p2.click("#resume-btn");
  await expect(p2.locator("#svo-1")).toHaveValue("Weil die Luft aufsteigt.");
  await p2.click("#sv-orphans-drop");
  await confirmDialog(p2, "Frühere Antworten ausblenden?");
  await expect(p2.locator("#sv-orphans")).toBeHidden();
  await closePage(s2);

  // Lehrkraft: Checkliste – Aufgabe 1 neu zu bestätigen; danach gibt es zu ihr wieder KI-Feedback
  await tp.click("#t-refresh");
  await tp.click("#t-ck-edit");
  await expect(tp.locator("#ck-list .ckstale")).toHaveCount(1);
  await expect(tp.locator("#ck-state")).toContainText("Neu zu bestätigen (nach dem Live-Bearbeiten neu oder inhaltlich geändert): Aufgabe 1");
  await expect(tp.locator("#ck-save")).toBeEnabled();
  await tp.click("#ck-save");
  await expect(tp.locator("#ck-status")).toHaveText("Die Checkliste ist gespeichert.");
  await expect(tp.locator("#ck-list .ckstale")).toHaveCount(0);
  expect((await (await request.get("/api/sheet/" + code)).json()).sheet.aiTasks).toEqual([1, 2]);
  await tp.click("#ck-back");
  // aufräumen
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});
/* ---------- Argumentationswippe mit Bewertungsaufgabe (Block WIPPE) ---------- */
const WQ = "Ist das Bundesverfassungsgericht zu mächtig?";
const W_TASK = "Sammle Argumente zur Urteilsfrage „" + WQ + "“ und lege sie auf deine Argumentationswippe: Pro-Argumente sprechen dafür, " +
  "Contra-Argumente dagegen. Gewichte jedes Argument von 1 (schwach) bis 3 (sehr stark) und lege auf jede Seite mindestens zwei Argumente.";
const W_JUDGE = "Bewerte die Urteilsfrage „" + WQ + "“ in einem zusammenhängenden Text. Stütze dich auf die Argumente deiner " +
  "Argumentationswippe und gehe so vor, wie es im Infokasten „So bewertest du eine Frage“ beschrieben ist.";
test("7wa Argumentationswippe: „+ Argumentationswippe hinzufügen“ legt Wippe, Infokasten „bewerten“ und Bewertungsaufgabe (Vorschläge, Waage als Miniatur) an; die Schüler:in sammelt, gewichtet, ändert Argumente (Grafik neigt sich, Bilddatei); das KI-Feedback zählt je Seite selbst und fragt die KI nur nach der passenden Seite – ohne Gewichte; die Abgabe trägt ein Bild der Wippe (Lehrkraft, Lösungs-PDF mit festen Punkten, ohne Musterlösung); Notfall-PDF, Vorlage", async ({ browser, request }) => {
  const shots = process.env.WIPPE_SHOTS_OUT;   // WIPPE_SHOTS_OUT=<Ordner>: Bildschirmfotos (Blatt-Editor, Schüler:in, Lehrkraft) und die Lösungs-PDF
  if (shots) await mkdir(shots, { recursive: true });
  const t = await openPage(browser);
  const tp = t.page;
  await teacherLogin(tp, PW);
  await tp.click("#t-new");
  await tp.fill("#b-title", "Bundesverfassungsgericht");
  await tp.fill("#bq-1", "Erkläre, was das Bundesverfassungsgericht prüft.");
  await tp.fill("#bs-1", "nennt die Normenkontrolle");
  // die Wippe: Urteilsfrage fehlt → Meldung; dann zwei Aufgaben samt Infokasten am Ende, die leeren Zeilen 2 und 3 verschwinden
  await tp.click("#b-add-wippe");
  await expect(tp.locator("#b-add-wippe")).toHaveAttribute("aria-expanded", "true");
  await expect(tp.locator("#b-wippe-q")).toBeFocused();
  await tp.click("#b-wippe-go");
  await expect(tp.locator("#b-wippe-err")).toHaveText("Bitte tragen Sie die Urteilsfrage ein.");
  await tp.fill("#b-wippe-q", WQ);
  await tp.press("#b-wippe-q", "Enter");
  await expect(tp.locator("#b-pub-status")).toHaveText("Argumentationswippe und Bewertungsaufgabe angelegt – Sie können alles mit den Stiften ändern.");
  await expect(tp.locator("#b-wippe-panel")).toBeHidden();
  await expect(tp.locator("#b-rows > tr.btask")).toHaveCount(3);
  await expect(tp.locator("#b-rows > tr.bbox-row")).toHaveCount(1);
  const rows = tp.locator("#b-rows > tr");
  expect(await rows.evaluateAll((l) => l.map((r) => (r.classList.contains("bbox-row") ? "box" : "task")))).toEqual(["task", "task", "box", "task"]);
  const r2 = tp.locator("#b-rows > tr.btask").nth(1), r3 = tp.locator("#b-rows > tr.btask").nth(2);
  await expect(r2.locator(".bsec-q .bp-text")).toHaveText(W_TASK);
  await expect(r2.locator(".bsec-ans .wippe-q b")).toHaveText(WQ);
  await expect(r2.locator(".bsec-ans .wippe-svg")).toHaveCount(1);
  await expect(r2.locator(".nosol")).toContainText("Argumentationswippe: Die KI prüft immer, ob auf jeder Seite mindestens zwei Argumente liegen");
  await expect(tp.locator("#bt-2")).toHaveValue("wippe");
  await expect(tp.locator("#bw-2")).toHaveValue(WQ);
  await expect(tp.locator("#b-rows > tr.bbox-row .bp-tbox")).toContainText("So bewertest du eine Frage (Operator „bewerten“)");
  await expect(tp.locator("#b-rows > tr.bbox-row .bp-tbox")).toContainText("Hieße der Operator „beurteilen“,");
  await expect(r3.locator(".bsec-q .bp-text")).toHaveText(W_JUDGE);
  await expect(r3.locator(".bp-thumbs img")).toHaveCount(1);   // Waage als Miniatur
  // Video der Lehrkraft zum Operator „bewerten“: vorausgefüllt, als Platzhalter (nie ein Player im Blatt-Editor), entfernbar
  await expect(r3.locator(".bp-yt-title")).toHaveText(["Operatoren in der Sekundarstufe II: Bewerten"]);
  await expect(r3.locator(".bp-yt a")).toHaveAttribute("href", "https://www.youtube.com/watch?v=ET63ODfFmPo");
  await expect(r3.locator("li.bvid")).toHaveCount(1);
  await expect(r3.locator("iframe")).toHaveCount(0);
  await expect(r2.locator(".bp-yt")).toHaveCount(0);   // die Wippe selbst ohne Video
  await expect(tp.locator("#bs-3")).toHaveValue(/^Du nennst in der Einleitung die Urteilsfrage und worum es geht\.\n.*\nDu beantwortest die Urteilsfrage in einem klaren Fazit\.$/s);
  if (shots) await tp.locator("#b-sheet").screenshot({ path: join(shots, "7wa-editor.png") });
  await clickGen(tp);
  await expect(tp.locator("#b-result")).toBeVisible({ timeout: 60_000 });
  const shown = (await tp.locator("#b-res-code").textContent()).trim(), code = shown.replace("-", "");
  let pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.tasks[1].answer).toEqual({ type: "wippe", q: WQ });
  expect(pub.sheet.tasks[2].images).toHaveLength(1);
  expect(pub.sheet.tasks[2].images[0]).toMatchObject({ mode: "thumb", alt: "Waage: Zwei Seiten werden gegeneinander abgewogen – die schwerere Seite sinkt." });
  expect(pub.sheet.tasks[2].before[0].title).toBe("So bewertest du eine Frage (Operator „bewerten“)");
  expect(pub.sheet.tasks[2].videos).toEqual([{ id: "ET63ODfFmPo", title: "Operatoren in der Sekundarstufe II: Bewerten" }]);
  expect(pub.sheet.tasks[1].videos).toEqual([]);
  expect(pub.sheet.aiTasks).toEqual([2]);   // die Wippe hat immer KI-Feedback (feste Punkte); Text erst mit bestätigter Checkliste
  // Checkliste: zur Wippe die festen Punkte (nur Anzeige) und höchstens fünf eigene
  await expect(tp.locator("#ck-fixed-2 li")).toHaveText(WIPPE_FIXED);
  await confirmChecklist(tp);
  pub = await (await request.get("/api/sheet/" + code)).json();
  expect(pub.sheet.aiTasks).toEqual([1, 2, 3]);
  await tp.click("#b-res-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await expect(tp.locator("#t-sel-tasks .ansinfo")).toContainText("Antwortart: Argumentationswippe");
  await expect(tp.locator("#t-sel-tasks .ansinfo b")).toHaveText(WQ);

  // Schüler:in
  const s = await openPage(browser);
  const { page } = s;
  await enterCode(page, shown);
  await fillPerson(page, { vorname: "Mia", nachname: "Ko", geb: "--02-03", klasse: "10c" });
  await expect(page.locator("#sheet-meta")).toContainText("Bei einer Argumentationswippe sammelst du Argumente, legst sie auf die Pro- oder Contra-Seite und gewichtest sie.");
  await expect(page.locator("#tb-1 .tbox-title")).toHaveText("So bewertest du eine Frage (Operator „bewerten“)");
  await expect(page.locator("#t-3 .task-thumbs img")).toHaveCount(1);
  // das Video steht als Platzhalter in der Bewertungsaufgabe – geladen wird es erst nach einem Klick (closePage prüft: keine Anfrage an YouTube)
  await expect(page.locator("#v-3-1 .yt-title")).toHaveText("Operatoren in der Sekundarstufe II: Bewerten");
  await expect(page.locator("#v-3-1 .yt-load")).toHaveText("Video von YouTube laden");
  await expect(page.locator("#t-3 iframe")).toHaveCount(0);
  await expect(page.locator("#privacy-yt")).toBeVisible();
  await expect(page.locator("#a-2 .wippe-q b")).toHaveText(WQ);
  await expect(page.locator("#wt-2")).toHaveText("Noch keine Argumente auf deiner Wippe.");
  await page.click("#a-2 .wippe-add");
  await expect(page.locator("#we-2")).toHaveText("Bitte schreibe zuerst dein Argument.");
  await page.fill("#wa-2", "Es kann Gesetze für nichtig erklären.");
  await page.click("#a-2 .wippe-add");
  await expect(page.locator("#we-2")).toHaveText("Bitte wähle aus, wie stark dein Argument ist (−3 bis +3).");
  const addArg = async (text, w) => { await page.fill("#wa-2", text); await page.selectOption("#ww-2", String(w)); await page.click("#a-2 .wippe-add"); await expect(page.locator("#wa-2")).toHaveValue(""); };
  await page.selectOption("#ww-2", "3");
  await page.click("#a-2 .wippe-add");
  await expect(page.locator("#a-2 .wippe-stat")).toHaveText("Dein Argument liegt jetzt auf der Wippe (+3).");
  await addArg("Seine Richter werden von Bundestag und Bundesrat gewählt.", -2);
  await addArg("Es schützt die Grundrechte.", -1);
  await expect(page.locator("#wt-2")).toHaveText("Die Wippe ist ausgeglichen. Pro: 1 Argument · Contra: 2 Argumente.");
  await expect(page.locator("#a-2 .wippe-svg")).toHaveAttribute("data-tilt", "even");
  await expect(page.locator("#a-2 .wippe-svg .wippe-block")).toHaveCount(3);
  await expect(page.locator("#a-2 .wippe-col.pro .wippe-t")).toHaveText(["Es kann Gesetze für nichtig erklären."]);
  await expect(page.locator("#a-2 .wippe-col.contra .wippe-t")).toHaveText(["Seine Richter werden von Bundestag und Bundesrat gewählt.", "Es schützt die Grundrechte."]);
  // ändern: das Pro-Argument von +3 auf +2 (Formular gefüllt, „Änderung speichern“)
  await page.getByRole("button", { name: "Argument ändern: Es kann Gesetze für nichtig erklären." }).click();
  await expect(page.locator("#wa-2")).toBeFocused();
  await expect(page.locator("#wa-2")).toHaveValue("Es kann Gesetze für nichtig erklären.");
  await expect(page.locator("#a-2 .wippe-add")).toHaveText("Änderung speichern");
  await page.selectOption("#ww-2", "2");
  await page.click("#a-2 .wippe-add");
  await expect(page.locator("#a-2 .wippe-stat")).toHaveText("Das Argument wurde geändert.");
  await expect(page.locator("#wt-2")).toHaveText("Die Wippe neigt sich zur Contra-Seite (Überhang −1). Pro: 1 Argument · Contra: 2 Argumente.");
  await expect(page.locator("#a-2 .wippe-svg")).toHaveAttribute("data-tilt", "contra");
  const W1 = "Pro (+2): Es kann Gesetze für nichtig erklären.\nContra (−2): Seine Richter werden von Bundestag und Bundesrat gewählt.\nContra (−1): Es schützt die Grundrechte.";
  await page.waitForTimeout(700);
  let stored = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith("feibeitsblatt:draft:")); return JSON.parse(localStorage.getItem(k)).answers; });
  expect(stored[1]).toBe(W1);
  // KI-Feedback nur zur Wippe: die Zahl je Seite zählt der Server, die KI sieht nur die Seiten – nie die Gewichte
  await mockReset();
  await page.click("#fbt-btn-2");
  await confirmDialog(page, "KI-Feedback zu Aufgabe 2 anfordern?");
  await expect(page.locator("#fb-2")).toBeVisible({ timeout: 60_000 });
  const prompt = (await mockRequests("check"))[0].messages.map((m) => m.content).join("\n");
  expect(prompt).toContain("Argumentationswippe zur Urteilsfrage:\n<<<\n" + WQ + "\n>>>");
  expect(prompt).toContain("<<<\nPro: Es kann Gesetze für nichtig erklären.\nContra: Seine Richter werden von Bundestag und Bundesrat gewählt.\nContra: Es schützt die Grundrechte.\n>>>");
  expect(prompt).not.toMatch(/\(\+2\)|\(−2\)|\(−1\)/);   // keine Gewichte
  expect(prompt).not.toContain(WIPPE_FIXED[0]); expect(prompt).not.toContain(WIPPE_FIXED[1]);   // die Zahl je Seite zählt der Server selbst
  expect(await checkOf(page, 2)).toMatchObject({ head: "Checkliste deiner Lehrkraft – Prüfung 1 von 5",
    items: [[false, WIPPE_FIXED[0], "Fehlt noch: "], [true, WIPPE_FIXED[1], "Erfüllt: "], [true, WIPPE_FIXED[2], "Erfüllt: "]] });
  await addArg("Es ist an das Grundgesetz gebunden.", 1);
  await expect(page.locator("#wt-2")).toHaveText("Die Wippe ist ausgeglichen. Pro: 2 Argumente · Contra: 2 Argumente.");
  await page.fill("#a-3", "Aus fachlicher Sicht ist das Gericht wirksam kontrolliert. Für mich persönlich wiegt der Schutz der Grundrechte schwerer, weil mir Freiheit wichtig ist. Fazit: Es ist nicht zu mächtig.");
  if (shots) await page.locator("#t-2").screenshot({ path: join(shots, "7wa-schueler.png") });
  // Bilddatei der Wippe
  const [wdl] = await Promise.all([page.waitForEvent("download"), page.click("#a-2 .wippe-dl")]);
  expect(wdl.suggestedFilename()).toBe("Argumentationswippe-Ist-das-Bundesverfassungsgericht-zu-machtig.png");
  expect((await readFile(await wdl.path())).subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  // Neuladen: die Wippe kommt wieder
  await page.waitForTimeout(700);
  await page.reload();
  await page.click("#resume-btn");
  await expect(page.locator("#screen-editor")).toHaveClass(/active/);
  await expect(page.locator("#a-2 .wippe-col.pro .wippe-t")).toHaveText(["Es kann Gesetze für nichtig erklären.", "Es ist an das Grundgesetz gebunden."]);
  await expect(page.locator("#fb-2")).toBeVisible();
  await submit(page);
  const { buf: solBuf } = await donePdf(page);
  if (shots) await writeFile(join(shots, "7wa-loesungen.pdf"), solBuf);
  expect(solBuf.toString("latin1")).toContain("/DCTDecode");
  const solTxt = solBuf.toString("latin1"), w2 = pdfTaskText(solTxt, 2).text;
  expect(w2).toContain(SOL_CK_HEAD + " " + WIPPE_FIXED.map((p) => "• " + p).join(" "));
  expect(w2).toContain("Pro (+2): Es kann Gesetze für nichtig erklären.");
  expect(w2).not.toContain(SOL_MODEL_HEAD);
  expect(pdfTaskText(solTxt, 3).text).toContain(SOL_MODEL_HEAD);
  await closePage(s);

  // Lehrkraft: Bild der Wippe zum Vergrößern und Herunterladen, Argumente als Text
  await tp.click("#t-refresh");
  await expect(tp.locator("#t-subs-sum")).toHaveText("1 Abgabe");
  await tp.locator("#t-subs-body tr.main").first().click();
  const det = tp.locator("#t-subs-body tr.details:visible");
  const d2 = det.locator(".dtask").nth(1);
  await expect(d2.locator(".task-label").first()).toHaveText("Aufgabe 2 · Argumentationswippe");
  await expect(d2.locator(".dphoto img")).toHaveCount(1);
  await expect(d2.locator(".dphoto-dl")).toHaveText("Argumentationswippe herunterladen");
  await expect(d2).toContainText("Pro (+1): Es ist an das Grundgesetz gebunden.");
  if (shots) await d2.screenshot({ path: join(shots, "7wa-lehrkraft.png") });
  const [pdl] = await Promise.all([tp.waitForEvent("download"), d2.locator(".dphoto-dl").click()]);
  expect(pdl.suggestedFilename()).toMatch(/^Feibeitsblatt-Wippe-.*-Aufgabe-2\.jpg$/);
  // Notfall-PDF: statt der Wippe eine Tabelle Pro | Contra
  await tp.locator("#t-subs-body tr.main").first().click();
  const [adl] = await Promise.all([tp.waitForEvent("download"), tp.click("#t-analog")]);
  const atext = pdfStreams(await readFile(await adl.path())).filter((x) => !/\/Type \/(XObject|Metadata|EmbeddedFile)/.test(x.dict)).flatMap((x) => pdfPieces(x.data.toString("latin1"))).map((p) => p.t).join(" ");
  expect(atext).toContain("Urteilsfrage:");
  expect(atext).toContain("Pro-Argumente (Gewicht +1 bis +3)");
  // Vorlage: Antwortart und Urteilsfrage bleiben
  await tp.click("#t-template");
  await expect(tp.locator("#tv-builder")).toBeVisible();
  await expect(tp.locator("#bt-2")).toHaveValue("wippe");
  await expect(tp.locator("#bw-2")).toHaveValue(WQ);
  await tp.click("#b-back");
  await expect(tp.locator("#t-sel-code")).toHaveText(shown);
  await tp.click("#t-del-sheet");
  await confirmDialog(tp, "Feibeitsblatt löschen?");
  await expect(tp.locator("#t-list-status")).toHaveText("Feibeitsblatt gelöscht.");
  await closePage(t);
});

test("8 Passwort ändern: neues Passwort gilt, altes nicht mehr; bisherige Abgaben bleiben lesbar", async ({ browser, request }) => {
  const t = await openPage(browser);
  const { page } = t;
  await teacherLogin(page, PW);

  // neues Blatt (Titel leer → „Feibeitsblatt vom …“) und eine Abgabe vor dem Passwortwechsel
  await page.click("#t-new");
  await page.fill("#bs-2", "Auftrag an die KI ohne Aufgabe");
  await clickGen(page);
  await expect(page.locator("#b-err")).toHaveText("Zeile 2: Bitte eine Aufgabenstellung eintragen.");
  await expect(page.locator("#bq-2")).toHaveClass(/invalid/);
  await page.fill("#bs-2", "");
  await page.fill("#bq-1", "Beschreibe deinen Schulweg.");
  await clickGen(page);
  await expect(page.locator("#b-result")).toBeVisible();
  await expect(page.locator("#b-res-title")).toHaveText(/^Feibeitsblatt vom \d\d\.\d\d\.\d{4}$/);
  const shown2 = (await page.locator("#b-res-code").textContent()).trim();
  expect(shown2).toMatch(CODE_RE);
  const code2 = shown2.replace("-", "");
  const sheet = (await (await request.get("/api/sheet/" + code2)).json()).sheet;
  const payload = { v: 1, sheetCode: code2, sheetTitle: sheet.title, person: { vorname: "Kim", nachname: "Wo", geburtsdatum: "--02-03", klasse: "9c" },
    answers: [{ first: "Ich fahre mit dem Rad.", final: "Ich fahre jeden Tag mit dem Rad zur Schule." }],
    feedback: [{ covered: [], missing: [], note: NO_SOLUTION_NOTE }], feedbackAt: new Date().toISOString(), submittedAt: new Date().toISOString() };
  const sub = await request.post("/api/submit", { data: { code: code2, envelope: await makeEnvelope(sheet.publicKey, payload) } });
  expect(sub.status()).toBe(200);

  // Passwort ändern
  await page.click("#b-res-back");
  await page.click("#t-pw");
  await expect(page.locator("#tv-pw")).toBeVisible();
  await page.fill("#pw-1", NEW_PW); await page.fill("#pw-2", NEW_PW + "!");
  await page.click("#pw-btn");
  await expect(page.locator("#pw-err")).toHaveText("Die beiden Passwörter stimmen nicht überein.");
  await page.fill("#pw-2", NEW_PW);
  await page.click("#pw-btn");
  await expect(page.locator("#pw-status")).toHaveText("Das Passwort wurde geändert. Melden Sie sich künftig mit dem neuen Passwort an.", { timeout: 30_000 });
  await page.click("#pw-back");
  await page.click("#t-logout");
  await expect(page.locator("#screen-start")).toHaveClass(/active/);

  // altes Passwort → abgelehnt
  await enterCode(page, "1104");
  await expect(page.locator("#screen-tlogin")).toHaveClass(/active/);
  await page.fill("#tl-pw", PW);
  await page.click("#tl-btn");
  await expect(page.locator("#tl-err")).toHaveText("Passwort falsch.", { timeout: 30_000 });
  await page.click("#tl-back");
  await expect(page.locator("#screen-start")).toHaveClass(/active/);

  // neues Passwort → angemeldet, die vorher abgegebene Abgabe wird entschlüsselt
  await teacherLogin(page, NEW_PW);
  await page.locator("#t-sheets-body tr", { hasText: shown2 }).click();
  await expect(page.locator("#t-subs-sum")).toHaveText("1 Abgabe");
  await expect(page.locator("#t-subs-body tr.main td:not(.arrowcol)")).toHaveText(["Wo", "Kim", "03.02.", "9c"]);
  await page.locator("#t-subs-body tr.main").click();
  const td = page.locator("#t-subs-body tr.details .dtask table.cmp tbody td");
  expect(await td.nth(0).textContent()).toBe(payload.answers[0].first);
  expect(await td.nth(1).textContent()).toBe(payload.answers[0].final);

  // auch auf API-Ebene: alter Anmeldeschlüssel 401, neuer gilt
  const kdf = (await (await request.post("/api/teacher/door", { data: { doorCode: "1104" } })).json()).kdf;
  const keysNew = await deriveTeacherKeys(NEW_PW, kdf);
  expect((await request.post("/api/teacher/login", { headers: { Authorization: "Bearer " + keysNew.authKey } })).status()).toBe(200);
  await closePage(t);
});

test("9 Sperre nach Fehlversuchen trifft nur falsche Eingaben: richtiges Passwort und 1104 gehen weiter", async ({ browser, request }) => {
  // Passwort: falsche Anmeldeschlüssel, bis der Server sperrt (10 Fehlversuche je Viertelstunde)
  const wrong = Buffer.alloc(32, 7).toString("base64");
  const auth = [];
  for (let i = 0; i < 12 && !auth.includes(429); i++)
    auth.push((await request.post("/api/teacher/login", { headers: { Authorization: "Bearer " + wrong } })).status());
  expect(auth.at(-1)).toBe(429);
  expect(auth.filter((s) => s === 401).length).toBeLessThanOrEqual(10);   // frühere Tests zählten schon Fehlversuche
  const p = await openPage(browser);
  const { page } = p;
  await enterCode(page, "1104");
  await page.fill("#tl-pw", "falsches Passwort 123");
  await page.click("#tl-btn");
  await expect(page.locator("#tl-err")).toHaveText(/^Zu viele falsche Passwörter\. Mit dem richtigen Passwort können Sie sich weiterhin anmelden; weitere Versuche sind in etwa (?:[1-9]|1[0-5]) Minuten möglich\.$/, { timeout: 30_000 });   // festes 15-min-Fenster ab dem ersten Fehlversuch des Laufs (auch aus früheren Tests)
  await page.fill("#tl-pw", NEW_PW);   // das richtige Passwort geht trotz Sperre
  await page.click("#tl-btn");
  await expect(page.locator("#screen-teacher")).toHaveClass(/active/, { timeout: 30_000 });
  await page.click("#t-logout");
  await expect(page.locator("#screen-start")).toHaveClass(/active/);

  // Türcode: falsche Codes, bis gesperrt; 1104 öffnet weiterhin, falsche Zahlen zeigen die allgemeine Meldung
  const door = [];
  for (let i = 0; i < 12 && !door.includes(429); i++)
    door.push((await request.post("/api/teacher/door", { data: { doorCode: "9999" } })).status());
  expect(door.at(-1)).toBe(429);
  expect(door.filter((s) => s === 403).length).toBeLessThanOrEqual(10);
  const r = await request.post("/api/teacher/door", { data: { doorCode: "1104" } });
  expect(r.status()).toBe(200);
  await enterCode(page, "2011");
  await expect(page.locator("#start-err")).toHaveText(/^Zu viele Fehlversuche\. Ein neuer Versuch ist in etwa (?:[1-9]|1[0-5]) Minuten möglich\.$/);
  await enterCode(page, "1104");
  await expect(page.locator("#screen-tlogin")).toHaveClass(/active/);
  await closePage(p);
});
