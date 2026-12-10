// Laufender Zwischenstand bei der Lehrkraft (Wunsch der Lehrkraft vom 10.12.2026): Texte, Takt und Stellen im Skript von index.html.
// Der Server-Teil (POST /api/progress, stage "live", ?list=1, ?ids=) steht in worker.test.mjs und lib.test.mjs, der Ablauf im Browser in E2E 3i.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIMITS } from "../../worker/lib.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const body = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); assert.ok(a > 0 && b > a, start); return html.slice(a, b); };
const NO_TT = /Tippzeit|misst|Messung|gemessen|Zeitmess|Schreibprozess|widersprech|Widerspruch|Schalter|Haken/i;
const BACKUP = "bis zu 7 Tage (bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage)";
const DC_BTN = "Zwischenstand sichern (online und als PDF-Datei)";

// die Konstanten des Abschnitts (ab „const PROGRESS_MS“ bis vor PRIV_IHR) mit nachgebautem window und DRAFT_STAY
function texts(win = {}) {
  const src = body("const PROGRESS_MS = ", "const PRIV_IHR = {");
  const DRAFT_STAY = `Dein Zwischenstand … Nur wenn du auf „${DC_BTN}“ klickst, wird er zusätzlich verschlüsselt auf dem Server gespeichert. Dort …`;
  return new Function("window", "DRAFT_DAYS", "BACKUP_DAYS", "DRAFT_STAY", src +
    "\nreturn { PROGRESS_MS, PROG_ON, PROG_NOTE, PROG_SHORT, KLASSE_HINT_PROG, PROG_ED, PROG_PRIV, DRAFT_STAY_PROG };")(win, 7, BACKUP, DRAFT_STAY);
}

test("progress: Takt 30 s, in Tests abschaltbar (window.FEIBEITSBLATT_PROGRESS_MS), nur Ganzzahlen ≥ 0", () => {
  assert.equal(texts().PROGRESS_MS, 30000);
  assert.equal(texts().PROG_ON, true);
  assert.equal(texts({ FEIBEITSBLATT_PROGRESS_MS: 0 }).PROG_ON, false);
  assert.equal(texts({ FEIBEITSBLATT_PROGRESS_MS: 2000 }).PROGRESS_MS, 2000);
  for (const bad of [-1, 1.5, "1000", null]) assert.equal(texts({ FEIBEITSBLATT_PROGRESS_MS: bad }).PROGRESS_MS, 30000, String(bad));
  // die Lehrkraft-Liste fragt im selben Takt und holt höchstens so viele Einträge auf einmal, wie der Server annimmt
  assert.ok(html.includes("const SUBS_REFRESH_MS = PROGRESS_MS, SUBS_IDS_MAX = 8;"));
  assert.equal(LIMITS.progressIds, 8);
  assert.ok(LIMITS.progressGapMs < 30000);   // die Drossel des Servers lässt jeden regulären Takt durch
});

test("progress: Texte für Schüler:innen – ohne Wörter zur Tippzeit-Messung, du-Form, nie „Server in der EU“; DRAFT_STAY_PROG ersetzt wirklich", () => {
  const P = texts();
  const plain = [P.PROG_NOTE, P.PROG_SHORT, P.KLASSE_HINT_PROG, P.PROG_ED, P.PROG_PRIV.purpose, P.PROG_PRIV.teacher, P.PROG_PRIV.basis,
    P.PROG_PRIV.stay(30), P.PROG_PRIV.stay(null), P.PROG_PRIV.stay(null, true), P.PROG_PRIV.choice, P.PROG_PRIV.rights, P.PROG_PRIV.cancel, P.PROG_PRIV.data(false)];
  for (const x of plain) {
    assert.doesNotMatch(x, NO_TT, x);
    assert.doesNotMatch(x, /\b(ihr|euer|eure\w*|euch)\b/i, x);
    assert.doesNotMatch(x, /Server in der EU|Schule\b|Datenschutzbeauftragte/, x);
  }
  // nur mit Messung nennt der Absatz die Tippzeiten (im ausführlichen Hinweis)
  assert.match(P.PROG_PRIV.data(true), /samt Tippzeiten \(nach einem Widerspruch ohne\)/);
  assert.match(P.PROG_PRIV.ttEffect, /^Deinen laufenden Zwischenstand bei deiner Lehrkraft ersetzt sie beim nächsten Senden durch einen ohne Tippzeiten; /);
  assert.ok(P.PROG_PRIV.ttEffect.includes(BACKUP));
  assert.equal(P.PROG_PRIV.stay(30), "Den laufenden Zwischenstand ersetzt jedes neue Senden; deine Abgabe ersetzt ihn ganz. Gibst du nicht ab, wird er 30 Tage nach dem letzten Senden " +
    "automatisch gelöscht (oder kurz danach); deine Lehrkraft kann ihn auch früher löschen. „Abbrechen und Zwischenstand löschen“ löscht ihn dort nicht. " +
    "Ersetzte Fassungen liegen noch " + BACKUP + " in der Datensicherung der Datenbank.");
  assert.ok(P.PROG_PRIV.data(false).includes("keine Fotos und Zeichnungen") && P.PROG_PRIV.data(false).includes("kein KI-Feedback"));
  assert.notEqual(P.DRAFT_STAY_PROG, `Dein Zwischenstand … Nur wenn du auf „${DC_BTN}“ klickst, wird er zusätzlich verschlüsselt auf dem Server gespeichert. Dort …`);
  assert.ok(P.DRAFT_STAY_PROG.includes("wird er zusätzlich – mit einem Schlüssel aus deinem Zwischenstand-Code – verschlüsselt auf dem Server gespeichert."));
  // die Ersetzung trifft den echten DRAFT_STAY (genau einmal)
  const real = body("const DRAFT_STAY = ", "// Zweck, Empfänger");
  assert.equal(real.split("wird er zusätzlich verschlüsselt auf dem Server gespeichert.").length - 1, 1);
});

test("progress: Stellen im Skript – nur Einzelarbeit, nur Textform und Tippzeiten (keine Fotos, kein KI-Feedback, keine Escape-Daten), Start/Stopp, Hinweise", () => {
  assert.ok(html.includes("const progFor = () => PROG_ON && !S.live && !isGroup(S.person);"));
  assert.ok(html.includes("const progWanted = () => progFor() && screen === \"screen-editor\" && !!S.sheet && !!S.pub && !!S.attempt && !S.submitted && !S.submitting;"));
  const tick = body("async function progTick() {", "\n}\n");
  assert.ok(tick.includes('api("POST", "/api/progress", { body: { code, attempt: att, envelope: env }'));
  assert.ok(tick.includes("answers: now.texts.map((x) => ({ first: null, final: x })), feedback: null"));
  assert.ok(tick.includes("S.ttOptOut ? ttOptOutPayload()"));
  assert.doesNotMatch(tick, /\.photo\b|escape|S\.feedback|S\.first\b|S\.live\b/);   // nie Fotos, KI-Feedback, erste Fassung oder Daten aus einem Escape-Room
  assert.ok(tick.includes("if (sig === PROG.sig) return;"));   // nur bei Änderungen
  assert.ok(tick.includes("if (r && r.done) { progStop(); return; }"));
  // Start im Schreibbereich (nicht in der Live-Gruppenarbeit), Stopp beim Verlassen und bei einer neuen Bearbeitung
  const ed = body("async function openEditor(", "\nfunction svStart()");
  assert.equal(ed.split("progStart();").length - 1, 1);
  assert.ok(body("function clearEditor() {", "\n}\n").includes("progStop();"));
  assert.doesNotMatch(body("async function liveOpenEditor(", "\n}\n"), /progStart/);
  // Widerspruch: gleich ersetzen; Abbrechen: der Dialog nennt den Stand bei der Lehrkraft
  assert.ok(html.includes("setTimeout(progTick, 0);   // laufender Zwischenstand bei der Lehrkraft"));
  assert.ok(html.includes("(progFor() && (PROG.sentAt || S.progSent) ? PROG_PRIV.cancel : \"\") +"));
  // Datenschutz: Schreibbereich, Angaben (nur Einzelarbeit), Vorschau, Impressum
  assert.ok(html.includes("live: !!S.live, progress: progFor() }));"));
  assert.ok(html.includes("live: g, progress: PROG_ON && !g })].filter(Boolean));"));
  assert.ok(html.includes('ttSwitch: "preview", progress: PROG_ON }),'));
  assert.ok(html.includes('summary: "Datenschutzerklärung", progress: PROG_ON }));'));
  assert.ok(html.includes("const pg = o.progress === true && !g;"));
  assert.ok(html.includes('$("p-klasse-hint").textContent = !g && PROG_ON ? KLASSE_HINT_PROG :'));
  // Lehrkraft: grau (Schrift), Abgabe ersetzt, Details ohne Lösungs-PDF, Liste aktualisiert sich
  assert.ok(html.includes(".st-live{color:var(--muted); font-weight:400}"));
  assert.ok(html.includes('stage: s.stage === "first" ? "first" : s.stage === "live" ? "live" : "final", p };'));
  assert.ok(html.includes('const pdf = isFirst || isLive ? null : h("button"'));
  assert.ok(html.includes("if (SUBS_REFRESH_MS) setInterval(() => subsRefresh(false), SUBS_REFRESH_MS);"));
});
