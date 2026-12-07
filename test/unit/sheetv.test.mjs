// sheetv.test.mjs – Live-Bearbeiten veröffentlichter Blätter, Seite der Schüler:innen: die reinen Hilfsfunktionen aus index.html
// (Block SHEETV:BEGIN … SHEETV:END) und die Stellen im Skript, die sie nutzen (Abfrage des Standes, Sperre, Umbau nach Kennungen).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TID_RE, tidsOf } from "../../worker/lib.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const i = html.indexOf("/* SHEETV:BEGIN"), j = html.indexOf("/* SHEETV:END */");
const block = html.slice(i, j);
const NAMES = "SV_POLL_MS, SV_TID_RE, SV_ORPHANS_MAX, svTids, svVersion, svSpec, svCleanOrphans, svRemapDraft, svDiff, svList, SV_EDITING, SV_BADGE_NEW, " +
  "SV_BADGE_CHANGED, svNoteText, SV_ORPHANS_H, SV_ORPHANS_INTRO, svOrphanLabel, SV_ORPHANS_DROP, SV_ORPHANS_ASK, SV_UPDATE_FAIL, SV_GONE";
const V = new Function(block + "\nreturn { " + NAMES + " };")();
const body = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); assert.ok(a > 0 && b > a, start); return html.slice(a, b); };
// wie NO_TT in den E2E-Tests: an sichtbaren Stellen nur der eine Satz der Kurzfassung zur Tippzeit-Messung
const NO_TT = /Tippzeit|misst|Messung|gemessen|Zeitmess|Schreibprozess|widersprech|Widerspruch|Schalter|Haken/i;

test("sheetv: Block gefunden, ohne Abhängigkeiten; Takt 30 s; Kennungen wie der Server", () => {
  assert.ok(i > 0 && j > i);
  assert.doesNotMatch(block, /\bdocument\b|\bwindow\b|[^\w.]S\.|\$\(|\bh\(|\bapi\(/);
  assert.equal(V.SV_POLL_MS, 30000);   // Entscheidung der Lehrkraft: alle 30 Sekunden
  assert.equal(String(V.SV_TID_RE), String(TID_RE));
  // nach der Stelle wie tidsOf (ältere Blätter ohne Kennungen)
  assert.deepEqual(V.svTids(null, 3), tidsOf([{}, {}, {}]));
  assert.deepEqual(V.svTids(["a1", "tdeadbeef"], 2), ["a1", "tdeadbeef"]);
  for (const bad of [["a1"], ["a1", "a1"], ["a1", "A1"], ["a1", ""], ["a1", 5], "a1,b2", ["a1", "x".repeat(17)]]) assert.deepEqual(V.svTids(bad, 2), ["n1", "n2"], JSON.stringify(bad));
  assert.deepEqual(V.svTids([], 0), []);
  const l = ["a", "b"]; const out = V.svTids(l, 2); out.push("c"); assert.deepEqual(l, ["a", "b"]);   // eine Kopie
  for (const [v, w] of [[1, 1], [7, 7], [0, 1], [-3, 1], [1.5, 1], ["2", 1], [null, 1], [undefined, 1]]) assert.equal(V.svVersion(v), w, String(v));
});

test("sheetv: Vergleichswert der Antwortart – Textfeld und Foto immer gleich, Tabelle nach Spalten, Lückentext nach Text und Art, Weltkarte nach Karten", () => {
  assert.equal(V.svSpec(null), "text");
  assert.equal(V.svSpec({ type: "text" }), "text");
  assert.equal(V.svSpec({ type: "photo" }), "photo");
  assert.equal(V.svSpec({ type: "table", columns: ["A", "B"], rows: 3 }), V.svSpec({ type: "table", columns: ["A", "B"], rows: 9, cells: [["x", ""]] }));
  assert.notEqual(V.svSpec({ type: "table", columns: ["A", "B"] }), V.svSpec({ type: "table", columns: ["A", "C"] }));
  const g = { type: "gap", mode: "bank", parts: ["Der ", " ist ", "."], gaps: [{ a: "Hund" }, { a: "laut" }] };
  assert.equal(V.svSpec(g), V.svSpec({ ...g, gaps: [{ a: "Katze" }, { a: "leise" }] }));   // die Lösungen kennt die Seite nicht – es zählt der Text
  assert.notEqual(V.svSpec(g), V.svSpec({ ...g, mode: "free" }));
  assert.notEqual(V.svSpec(g), V.svSpec({ ...g, parts: ["Ein ", " ist ", "."] }));
  const m = { type: "map", items: [{ id: "a", label: "Kaffee", checks: ["x"] }] };
  assert.equal(V.svSpec(m), V.svSpec({ ...m, items: [{ id: "a", label: "Kaffee", checks: ["y"] }] }));
  assert.notEqual(V.svSpec(m), V.svSpec({ ...m, items: [{ id: "a", label: "Tee" }] }));
  assert.notEqual(V.svSpec({ type: "text" }), V.svSpec({ type: "photo" }));
});

const DRAFT = () => ({
  v: 1, code: "K7QM4X", answers: ["eins", "zwei", "", "[Foto]"], photos: [null, null, null, "data:image/jpeg;base64,/9j/AAAA"],
  drawings: [null, null, null, "saved"], first: ["ein", "zw", null, null], feedback: [{ v: 2, kind: "list" }, { v: 2, kind: "list", n: 2 }, null, null],
  feedbackAts: ["2026-12-07T08:00:00.000Z", "2026-12-07T08:05:00.000Z", null, null], checked: ["eins", "zwei", null, null],
  typing: { v: 1, answers: ["AAA", "BBB", null, null], first: ["AA", "BB", null, null] }, firstSent: true, firstSentSig: "1,2",
});

test("sheetv: Zwischenstand neu zuordnen – unverändert; umsortiert; neue, entfernte und geänderte Aufgaben", () => {
  const specs = ["text", "text", "text", "photo"];
  // ältere Stände ohne Kennungen gelten als Stand nach der Stelle; unverändert → nichts verschoben, Kennungen ergänzt
  let r = V.svRemapDraft(DRAFT(), ["n1", "n2", "n3", "n4"], specs, 8000, "[Foto]");
  assert.equal(r.moved, false);
  assert.deepEqual(r.orphans, []);
  assert.deepEqual(r.d.answers, DRAFT().answers);
  assert.deepEqual(r.d.tids, ["n1", "n2", "n3", "n4"]);
  assert.deepEqual(r.d.specs, specs);
  assert.equal(r.d.firstSentSig, "1,2");
  // umsortiert (2 ↔ 1), Aufgabe 3 entfernt, eine neue am Ende
  const d = { ...DRAFT(), tids: ["n1", "n2", "n3", "n4"], specs };
  r = V.svRemapDraft(d, ["n2", "n1", "n4", "t00000001"], ["text", "text", "photo", "text"], 8000, "[Foto]");
  assert.equal(r.moved, true);
  assert.deepEqual(r.d.answers, ["zwei", "eins", "[Foto]", ""]);
  assert.deepEqual(r.d.photos, [null, null, "data:image/jpeg;base64,/9j/AAAA", null]);
  assert.deepEqual(r.d.drawings, [null, null, "saved", null]);
  assert.deepEqual(r.d.first, ["zw", "ein", null, null]);
  assert.deepEqual(r.d.feedback, [{ v: 2, kind: "list", n: 2 }, { v: 2, kind: "list" }, null, null]);
  assert.deepEqual(r.d.feedbackAts, ["2026-12-07T08:05:00.000Z", "2026-12-07T08:00:00.000Z", null, null]);
  assert.deepEqual(r.d.checked, ["zwei", "eins", null, null]);
  assert.deepEqual(r.d.typing, { v: 1, answers: ["BBB", "AAA", null, null], first: ["BB", "AA", null, null] });
  assert.equal(r.d.firstSentSig, "1,2");   // dieselben Aufgaben, neue Nummern
  assert.deepEqual(r.orphans, []);          // die entfernte Aufgabe 3 war leer
  assert.deepEqual(r.d.tids, ["n2", "n1", "n4", "t00000001"]);
  assert.equal(d.answers[0], "eins");       // das Original bleibt unverändert
  // Antwortart einer Aufgabe geändert (Tabelle mit anderen Spalten) und eine Aufgabe mit Text entfernt → frühere Antworten
  const t = { ...DRAFT(), tids: ["a", "b", "c", "d"], specs: ['table|["A","B"]', "text", "text", "photo"], answers: ["A | B\nx | y", "zwei", "drei", "[Foto]"] };
  r = V.svRemapDraft(t, ["a", "c", "d"], ['table|["A","C"]', "text", "photo"], 8000, "[Foto]");
  assert.equal(r.moved, true);
  assert.deepEqual(r.d.answers, ["", "drei", "[Foto]"]);
  assert.deepEqual(r.d.first, [null, null, null]);
  assert.deepEqual(r.d.feedback, [null, null, null]);
  assert.equal(r.d.firstSentSig, "");       // Aufgaben 1 und 2 des Erstversuchs gibt es so nicht mehr
  assert.deepEqual(r.orphans, [{ n: 1, t: "A | B\nx | y" }, { n: 2, t: "zwei" }]);
  assert.deepEqual(r.d.orphans, r.orphans);
  // ein Foto ohne Aufgabe wird nicht zur früheren Antwort (die Textform „[Foto]“ sagt nichts)
  r = V.svRemapDraft({ ...DRAFT(), tids: ["a", "b", "c", "d"] }, ["a", "b", "c"], null, 8000, "[Foto]");
  assert.deepEqual(r.orphans, []);
  // ohne gespeicherte Vergleichswerte zählt nur die Kennung
  r = V.svRemapDraft({ ...DRAFT(), tids: ["a", "b", "c", "d"] }, ["b"], ["table|[]"], 8000, "[Foto]");
  assert.deepEqual(r.d.answers, ["zwei"]);
  assert.deepEqual(r.orphans, [{ n: 1, t: "eins" }]);
});

test("sheetv: frühere Antworten – bleiben über mehrere Änderungen, gekappt, höchstens 10, fremde Daten bereinigt", () => {
  const d = { answers: ["neu"], tids: ["a"], orphans: [{ n: 2, t: "alt" }, { n: 0, t: "x" }, { t: "  " }, null, "nein", { n: 500, t: "y" }, { n: 3, t: 5 }] };
  let r = V.svRemapDraft(d, ["b"], null, 8000, "[Foto]");
  assert.deepEqual(r.orphans, [{ n: 2, t: "alt" }, { n: 0, t: "x" }, { n: 0, t: "y" }, { n: 1, t: "neu" }]);
  // bleibt beim nächsten Öffnen ohne Änderung erhalten
  r = V.svRemapDraft(r.d, ["b"], null, 8000, "[Foto]");
  assert.equal(r.moved, false);
  assert.equal(r.orphans.length, 4);
  assert.deepEqual(V.svCleanOrphans([{ n: 1, t: "abcdef" }], 3), [{ n: 1, t: "abc" }]);
  assert.equal(V.svCleanOrphans(Array.from({ length: 30 }, (_, k) => ({ n: k + 1, t: "a" })), 10).length, V.SV_ORPHANS_MAX);
  for (const bad of [null, "x", {}, 5]) assert.deepEqual(V.svCleanOrphans(bad, 10), []);
  // nicht mehr als 10 – auch wenn viele Aufgaben auf einmal wegfallen
  const many = { answers: Array.from({ length: 14 }, (_, k) => "a" + k) };
  assert.equal(V.svRemapDraft(many, [], null, 8000, "[Foto]").orphans.length, 10);
  // Unbrauchbares bleibt, wie es ist
  for (const bad of [null, {}, { answers: "x" }]) assert.equal(V.svRemapDraft(bad, ["a"], null, 10, "").d, bad);
});

test("sheetv: was sich geändert hat – neu, geändert, entfernt", () => {
  assert.deepEqual(V.svDiff(["a", "b", "c"], ["1", "2", "3"], ["c", "a", "x"], ["3", "1*", "9"]), { added: ["x"], changed: ["a"], removed: 1 });
  assert.deepEqual(V.svDiff(["a"], ["1"], ["a"], ["1"]), { added: [], changed: [], removed: 0 });
});

test("sheetv: Texte – du-Form, ohne Wörter zur Tippzeit-Messung, Hinweis nach dem Aktualisieren", () => {
  assert.equal(V.svNoteText({ added: [3], changed: [], removed: 0, renumbered: false, lost: 0 }),
    "Deine Lehrkraft hat dieses Feibeitsblatt gerade geändert. Neu ist Aufgabe 3. Deine Antworten stehen weiter bei ihren Aufgaben.");
  assert.equal(V.svNoteText({ added: [1, 4], changed: [2, 3, 5], removed: 2, renumbered: true, lost: 1 }),
    "Deine Lehrkraft hat dieses Feibeitsblatt gerade geändert. Neu sind die Aufgaben 1 und 4. Geändert wurden die Aufgaben 2, 3 und 5. " +
    "2 Aufgaben wurden entfernt. Die Nummern der Aufgaben haben sich geändert. Deine übrigen Antworten stehen bei ihren Aufgaben. " +
    "Eine Antwort passt zu keiner Aufgabe mehr – du findest sie oben unter „Frühere Antworten“.");
  assert.match(V.svNoteText({ added: [], changed: [2], removed: 1, lost: 3 }), /Geändert wurde Aufgabe 2\. Eine Aufgabe wurde entfernt\. .*3 Antworten passen zu keiner/);
  assert.equal(V.svOrphanLabel({ n: 2, t: "x" }), "Deine Antwort zur früheren Aufgabe 2");
  assert.equal(V.svOrphanLabel({ n: 0, t: "x" }), "Deine frühere Antwort");
  const texts = [V.SV_EDITING, V.SV_BADGE_NEW, V.SV_BADGE_CHANGED, V.SV_ORPHANS_H, V.SV_ORPHANS_INTRO, V.SV_ORPHANS_DROP, V.SV_UPDATE_FAIL, V.SV_GONE,
    V.SV_ORPHANS_ASK.title, V.SV_ORPHANS_ASK.text, V.SV_ORPHANS_ASK.ok, V.svNoteText({ added: [1], changed: [2], removed: 1, renumbered: true, lost: 2 })];
  for (const x of texts) {
    assert.doesNotMatch(x, NO_TT, x);
    assert.doesNotMatch(x, /\bSie\b|\bIhre?\b/, x);   // Schüler:innen werden geduzt
    assert.doesNotMatch(x, /"/, x);                    // typografische Anführungszeichen
  }
  assert.match(V.SV_EDITING, /KI-Feedback und Abgeben gehen erst wieder/);
  assert.equal(V.SV_ORPHANS_ASK.safeFirst, true);
});

test("sheetv: im Skript – Abfrage nur sichtbar, im Schreibbereich und vor der Abgabe; Sperre; Stand und Kennungen in Anfragen und Nutzlast", () => {
  // die winzige Anfrage ohne Inhalte
  assert.ok(html.includes('api("GET", "/api/sheet/" + encodeURIComponent(code) + "/v", { timeout: 15000 })'));
  const wanted = body("const svWanted = () =>", "\n");
  for (const x of ['document.visibilityState !== "hidden"', "!S.submitted", '"screen-editor"']) assert.ok(wanted.includes(x), x);
  assert.ok(html.includes('document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && svWanted() && !SV.busy) svTick(); });'));
  // nach einem 404 (Blatt gelöscht) fragt die Seite nicht weiter – jede Anfrage zählte als unbekannter Code
  assert.ok(body("async function svTick() {", "\n}\n").includes("e.status === 404) svGoneUi();"));
  // jede Anfrage an KI und Abgabe nennt den Stand des Blattes
  for (const f of ["async function requestFeedback(", "async function requestHint(", "async function submitAll("]) assert.ok(body(f, "\n}\n").includes("sv: S.sheet.version"), f);
  assert.ok(body("function sendFirstAttempt(", "\n}\n").includes("tids: S.sheet.tids"));
  // gesperrt, solange die Lehrkraft bearbeitet
  assert.ok(html.includes('<p class="svlock hidden" id="sv-lock" role="status"></p>'));
  for (const f of ["function syncFbButtons(", "function renderFeedbackState("]) assert.ok(body(f, "\n}\n").includes("S.sheetEditing"), f);
  // nach dem Ablehnen durch den Server (Lehrkraft bearbeitet oder hat veröffentlicht): Sperre bzw. sofort aktualisieren
  assert.ok(html.includes('const svBlockedErr = (e) => e.code === "sheet_editing" || e.code === "sheet_changed";'));
  // der Zwischenstand trägt Kennungen, Vergleichswerte und Stand
  assert.ok(body("function draftRecord(keepTyping) {", "\n}\n").includes("tids: S.sheet.tids, specs: S.sheet.answers.map(svSpec), sv: S.sheet.version"));
  // Zurücksetzen und Verlassen beenden die Abfrage
  assert.ok(body("function clearEditor(", "\n}\n").includes("svStop();"));
  // eine andere Aufgabenzahl lehnt die Startseite nicht mehr ab
  assert.ok(!html.includes("(andere Anzahl Aufgaben)"));
});
