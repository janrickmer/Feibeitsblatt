// draw.test.mjs – Zeichenfläche der Antwortart Foto (Wunsch der Lehrkraft vom 29.11.2026): die reinen Hilfsfunktionen aus index.html
// (Block DRAW:BEGIN … DRAW:END) und die Stellen im Skript, an denen die Zeichnung wie ein Foto gespeichert, abgegeben und geteilt wird.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const i = html.indexOf("/* DRAW:BEGIN"), j = html.indexOf("/* DRAW:END */");
const block = html.slice(i, j);
const NAMES = "DRAW_W, DRAW_H, DRAW_COLORS, DRAW_SIZES, DRAW_ERASER, DRAW_MAX_ACTIONS, DRAW_MAX_POINTS, cleanDrawState, cleanDrawings, drawPoint, " +
  "drawVisible, drawBlank, DRAW_HINT, DRAW_SAVED, DRAW_REOPENED, drawUnsavedLine";
const D = new Function(block + "\nreturn { " + NAMES + " };")();
const pi = html.indexOf("/* PHOTO:BEGIN"), pj = html.indexOf("/* PHOTO:END */");
const P = new Function(html.slice(pi, pj) + "\nreturn { PHOTO_MAX_SIDE, PHOTO_TEXT };")();
// keine Tippzeit-Wörter in Texten der Schüler:innen (wie NO_TT der E2E-Tests)
const NO_TT = /tipp|zeitpunkt|messung|misst|gemessen|widersprech|widerspruch|schalter|haken|eingabezeit|tempo/i;
// Text einer Funktion bzw. eines Abschnitts im Skript
const body = (start, end) => { const a = html.indexOf(start); assert.ok(a > 0, start); const b = html.indexOf(end, a + start.length); assert.ok(b > a, end); return html.slice(a, b); };

test("draw: Block in index.html gefunden, ohne Abhängigkeiten; Fläche 4:3 in der Größe eines Fotos", () => {
  assert.ok(i > 0 && j > i && html.indexOf("/* PHOTO:END */") < i, "nach dem Block PHOTO");
  assert.doesNotMatch(block, /\bdocument\b|\bwindow\b|[^\w.]S\.|\$\(|\bh\(/);
  assert.equal(D.DRAW_W, P.PHOTO_MAX_SIDE);
  assert.equal(D.DRAW_W * 3, D.DRAW_H * 4);
  assert.ok(D.DRAW_MAX_ACTIONS >= 50 && D.DRAW_MAX_POINTS >= 1000);
});

test("draw: fünf Farben – Schwarz vorausgewählt, dazu Rot, Grün, Blau und Gelb; dünn/dick; Radierer breiter", () => {
  assert.deepEqual(D.DRAW_COLORS.map((c) => c[1]), ["Schwarz", "Rot", "Grün", "Blau", "Gelb"]);
  assert.equal(D.DRAW_COLORS[0][0], "#000000");
  for (const [hex] of D.DRAW_COLORS) assert.match(hex, /^#[0-9a-f]{6}$/);
  assert.equal(new Set(D.DRAW_COLORS.map((c) => c[0])).size, 5);
  assert.ok(!D.DRAW_COLORS.some((c) => c[0] === "#ffffff"), "Weiß malt nur der Radierer");
  assert.deepEqual(Object.keys(D.DRAW_SIZES), ["thin", "thick"]);
  assert.ok(D.DRAW_SIZES.thin < D.DRAW_SIZES.thick);
  assert.ok(D.DRAW_ERASER.thin > D.DRAW_SIZES.thin && D.DRAW_ERASER.thick > D.DRAW_SIZES.thick);
});

test("draw: Zustand aus fremden Daten – nur „open“ oder „saved“, und nur dort, wo ein Bild steht", () => {
  assert.equal(D.cleanDrawState("open"), "open");
  assert.equal(D.cleanDrawState("saved"), "saved");
  for (const bad of ["", "SAVED", "gespeichert", null, undefined, 1, true, {}, ["saved"]]) assert.equal(D.cleanDrawState(bad), "");
  const ph = ["data:a", null, "data:c", "data:d"];
  assert.deepEqual(D.cleanDrawings(["saved", "open", "x", "open"], ph, 4), ["saved", null, null, "open"]);
  assert.deepEqual(D.cleanDrawings(["saved"], ph, 3), ["saved", null, null], "zu kurz: der Rest ohne Zustand");
  assert.deepEqual(D.cleanDrawings("saved", ph, 2), [null, null]);
  assert.deepEqual(D.cleanDrawings(["saved", "saved"], null, 2), [null, null], "ohne Bilder keine Zeichnung");
  assert.deepEqual(D.cleanDrawings(["saved", "saved", "saved"], ph, 2), ["saved", null], "auf die Zahl der Aufgaben gekappt");
});

test("draw: Zeiger → Punkt der Fläche (skaliert, begrenzt, eine Nachkommastelle)", () => {
  const r = { left: 10, top: 20, width: 640, height: 480 };
  assert.deepEqual(D.drawPoint(r, 10, 20), [0, 0]);
  assert.deepEqual(D.drawPoint(r, 650, 500), [D.DRAW_W, D.DRAW_H]);
  assert.deepEqual(D.drawPoint(r, 330, 260), [640, 480]);
  assert.deepEqual(D.drawPoint(r, -50, 900), [0, D.DRAW_H], "außerhalb: an den Rand");
  assert.deepEqual(D.drawPoint(r, 10.33, 20), [0.7, 0]);
  assert.deepEqual(D.drawPoint({ left: 0, top: 0, width: 0, height: 0 }, 100, 50), [100, 50], "ohne Maße: 1:1");
});

test("draw: sichtbare Schritte – „Alles löschen“ verdeckt Ausgangsbild und frühere Striche, „Rückgängig“ holt sie zurück", () => {
  const a = { c: "#000000", w: 4, pts: [[1, 1], [2, 2]] }, b = { c: "#d32f2f", w: 4, pts: [[5, 5]] }, er = { c: "#ffffff", w: 20, pts: [[3, 3]] };
  assert.deepEqual(D.drawVisible([]), { base: true, list: [] });
  assert.deepEqual(D.drawVisible([a, b]), { base: true, list: [a, b] });
  assert.deepEqual(D.drawVisible([a, { clear: true }, b]), { base: false, list: [b] });
  assert.deepEqual(D.drawVisible([a, { clear: true }]), { base: false, list: [] });
  assert.deepEqual(D.drawVisible([a, { c: "#000000", w: 4, pts: [] }, null]), { base: true, list: [a] }, "leere Striche zählen nicht");
  // leer = weiß: ohne sichtbares Ausgangsbild und ohne Strich in einer Farbe (Radieren allein zählt nicht)
  assert.equal(D.drawBlank(false, []), true);
  assert.equal(D.drawBlank(true, []), false, "eine geladene Zeichnung");
  assert.equal(D.drawBlank(false, [er]), true);
  assert.equal(D.drawBlank(false, [a]), false);
  assert.equal(D.drawBlank(true, [{ clear: true }]), true);
  assert.equal(D.drawBlank(true, [{ clear: true }, b]), false);
  const undo = [a, { clear: true }]; undo.pop();
  assert.equal(D.drawBlank(false, undo), false, "nach „Rückgängig“ ist die Zeichnung wieder da");
});

test("draw: Texte für die Schüler:innen (du-Form, ohne Tippzeit-Wörter) und der Satz im Abgabe-Dialog", () => {
  for (const t of [D.DRAW_HINT, D.DRAW_SAVED, D.DRAW_REOPENED, D.drawUnsavedLine([2]), D.drawUnsavedLine([1, 3])]) {
    assert.doesNotMatch(t, NO_TT, t);
    assert.doesNotMatch(t, /\bSie\b|\bIhr\b|"/, "du-Form, typografische Anführungszeichen");
  }
  assert.match(D.DRAW_HINT, /Finger, einem Stift oder bei gedrückter linker Maustaste/);
  assert.match(D.DRAW_HINT, /„Zeichnung speichern“/);
  assert.match(D.DRAW_HINT, /genau ein Bild/);
  assert.match(D.DRAW_SAVED, /„Zeichnung ändern“/);
  assert.equal(D.drawUnsavedLine([]), "");
  assert.equal(D.drawUnsavedLine([2]), "Deine Zeichnung zu Aufgabe 2 hast du noch nicht mit „Zeichnung speichern“ abgeschlossen – sie wird so abgegeben, wie sie jetzt ist.");
  assert.equal(D.drawUnsavedLine([1, 3, 4]), "Deine Zeichnungen zu den Aufgaben 1, 3 und 4 hast du noch nicht mit „Zeichnung speichern“ abgeschlossen – sie werden so abgegeben, wie sie jetzt sind.");
});

test("draw: Zeichenfläche im Widget der Foto-Aufgabe – Pointer Events (linke Maustaste, Stift, Finger), Speichern/Ändern, ein Bild", () => {
  const w = body("function photoWidget(i, budget) {", "\n}\n");
  assert.match(w, /h\("canvas", \{ class: "draw-canvas", id: "dc-" \+ n, width: String\(DRAW_W\), height: String\(DRAW_H\)/);
  for (const ev of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) assert.ok(w.includes(`cv.addEventListener("${ev}"`), ev);
  assert.match(w, /e\.pointerType === "mouse" && e\.button !== 0\) return;/, "Maus: nur mit gedrückter linker Taste");
  assert.match(w, /setPointerCapture/);
  assert.match(w, /getCoalescedEvents/, "Stift: alle Zwischenpunkte");
  assert.match(w, /e\.pointerType === "touch" && now - penAt < PEN_MS\) return;/, "Handballen beim Schreiben mit dem Stift");
  assert.match(w, /"Zeichnung ändern" : "Zeichnung speichern"/);
  for (const t of ["Dünn", "Dick", "Radierer", "Rückgängig", "Alles löschen", "Stattdessen zeichnen"]) assert.ok(w.includes(`"${t}"`), t);
  assert.match(w, /title: "Zeichnung löschen\?"/);
  assert.match(w, /title: "Zeichnung ersetzen\?"/);
  assert.match(w, /title: "Stattdessen zeichnen\?"/);
  // die Zeichnung ist ein JPEG wie ein Foto (≤ budget), die Textform bleibt PHOTO_TEXT
  assert.match(w, /canvasJpeg\(cv, budget\)/);
  assert.match(w, /value: \{ get: \(\) => \(photo \? PHOTO_TEXT : ""\)/);
  assert.match(w, /drawState: \{ get: \(\) => \(kind === "draw" && photo \? dstate : ""\) \}/);
  assert.doesNotMatch(w, /innerHTML|localStorage/);
  const cj = body("async function canvasJpeg(src, budget) {", "\n}\n");
  assert.match(cj, /toBlob\(res, "image\/jpeg", q\)/);
  assert.match(cj, /cleanPhoto\(data\)/);
  assert.match(html, /\.draw-canvas\{[^}]*touch-action:none/, "Finger und Stift zeichnen, statt die Seite zu verschieben");
});

test("draw: Zustand im Zwischenstand (drawings), in der Abgabe (drawn), in der Live-Gruppenarbeit (d) und im Abgabe-Dialog", () => {
  const rec = body("function draftRecord(keepTyping) {", "\n}\n");
  assert.match(rec, /const drawings = S\.tas\.map\(\(t\) => \(t && t\._kind === "photo" && t\.drawState\) \|\| null\);/);
  assert.match(rec, /\.\.\.\(drawings\.some\(Boolean\) \? \{ drawings \} : \{\}\)/);
  assert.match(body("function saveDraft() {", "\n}\n"), /delete lean\.photos; delete lean\.drawings;/);
  assert.match(body("function cleanDraft(", "\n}\n"), /cleanDrawings\(o\.drawings, photos, answers\.length\)/);
  assert.match(html, /t\._setImage\(ph, ph && Array\.isArray\(d\.drawings\) \? cleanDrawState\(d\.drawings\[i\]\) : ""\);/);
  const sub = body("async function submitAll() {", "\n}\n");
  assert.ok(sub.indexOf("await flushDrawings();") > 0 && sub.indexOf("await flushDrawings();") < sub.indexOf("let finals = "), "erst der letzte Strich ins Bild");
  assert.match(sub, /S\.tas\[i\]\.drawState \? \{ drawn: true \} : null/);
  assert.match(body("function submitDialog(", "\n}\n"), /drawUnsavedLine\(drawOpen\)/);
  // Lehrkraft: drawn nur als true, „Abgegebene Zeichnung“
  assert.match(html, /a\.drawn === true \? \{ drawn: true \} : null/);
  assert.match(html, /"Abgegebene Zeichnung" : "Abgegebenes Foto"/);
  // Live: der Zustand gehört zum Wert, die Signatur ändert sich mit ihm, ein Strich in Arbeit wird nie überschrieben
  assert.match(html, /function liveLocal\(i\) \{[^\n]*d: ph \? t\.drawState \|\| "" : ""/);
  assert.match(body("function liveApply(i, v) {", "\n}\n"), /if \(!t\._busy\(\) && \(\(t\.photo \|\| ""\) !== \(v\.p \|\| ""\) \|\| \(t\.drawState \|\| ""\) !== \(v\.d \|\| ""\)\)\) t\._setImage\(v\.p \|\| "", v\.d \|\| ""\);/);
  assert.match(body("function liveDrawStart(i) {", "\n}\n"), /liveSend\(L, \{ t: "lock", k: "a" \+ i \}\);/);
});

test("draw: Texte für die Lehrkraft und den Datenschutz nennen die Zeichnung", () => {
  assert.match(html, /photo: "Foto oder Zeichnung"/);
  assert.match(html, /h\("option", \{ value: "photo", text: "Foto oder Zeichnung" \}\)/);
  assert.match(html, /"Antwortart: Foto oder Zeichnung"/);
  assert.ok(html.split("Bei einer Foto-Aufgabe nimmst du ein Foto auf, wählst ein Bild aus oder zeichnest direkt auf einer weißen Fläche.").length === 3, "#sheet-meta (Schreibbereich und Live)");
  assert.ok(html.includes("Für eine Zeichnung, die du direkt auf der weißen Fläche zeichnest, gilt dasselbe."));
  assert.ok(html.includes("Für eine Zeichnung, die ihr direkt auf der weißen Fläche zeichnet, gilt dasselbe."));
  assert.ok(html.includes("Zeichnest du stattdessen direkt auf der weißen Fläche, gilt für deine Zeichnung dasselbe wie für ein Foto."));
  assert.ok(html.includes("Zeichnet ihr stattdessen direkt auf der weißen Fläche, gilt für eure Zeichnung dasselbe wie für ein Foto."));
});
