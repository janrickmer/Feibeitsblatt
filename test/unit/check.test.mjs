// check.test.mjs – KI-Feedback als Abgleich mit der Checkliste der Lehrkraft (Block CHECK:BEGIN … CHECK:END in index.html): Datensatz je
// Aufgabe (Prüfungen, vorgesagte Wörter beim Lückentext, Hinweise), Einarbeiten der Antwort des Servers, Zusammenführen (Live), Texte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIMITS } from "../../worker/lib.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const i = html.indexOf("/* CHECK:BEGIN"), j = html.indexOf("/* CHECK:END */");
const block = html.slice(i, j);
const NAMES = "CHECK_MAX, GAP_CHECK_MAX, CK_POINTS, CK_POINT, CK_HINT, CK_GAPS, CK_WORD, ckIsRec, ckMax, ckUsed, ckLeft, ckLast, ckClean, ckAdd, ckAddHint, ckMerge, ckUnion, ckChecked, " +
  "ckBtnText, ckBtnAria, CK_ALL_FIRST, CK_ALL_AGAIN, CK_ALL_DONE, CK_HINT_BTN, CK_HINT_HEAD, ckHead, ckNote, ckItemText, CK_HOW, ckDialog, ckNothing, CK_SAME_ONE, ckFinText, CK_REVISE, " +
  "CK_ED_HINT, ckArrived, CK_NO_LIST, ckPdfCount, CK_PDF_NOTE, ckSig, ckState, ckSr, ckPdfMark, ckTally, CK_OK_SR, CK_MISS_SR, CK_WRONG_SR, CK_WRONG_GAP_SR";
const C = new Function(block + "\nreturn { " + NAMES + " };")();
const NO_TT = /Tippzeit|misst|Messung|gemessen|Zeitmess|Schreibprozess|widersprech|Widerspruch|Schalter|Haken/i;
const AT = "2026-12-02T10:00:00.000Z", AT2 = "2026-12-02T10:05:00.000Z", AT3 = "2026-12-02T10:09:00.000Z";
const PTS = ["Du nennst die Ursache.", "Du nennst ein Beispiel."];

test("check: Block ohne Abhängigkeiten, Grenzen wie im Worker", () => {
  assert.ok(i > 0 && j > i);
  assert.doesNotMatch(block, /\bdocument\b|\bwindow\b|[^\w.]S\.|\$\(|\bh\(/);
  assert.equal(C.CHECK_MAX, LIMITS.checkMax);
  assert.equal(C.GAP_CHECK_MAX, LIMITS.gapCheckMax);
  assert.equal(C.CK_POINTS, LIMITS.checkPoints);
  assert.equal(C.CK_POINT, LIMITS.checkPoint);
  assert.equal(C.CK_HINT, LIMITS.hintChars);
  assert.equal(C.CK_GAPS, LIMITS.gapCount);
  assert.equal(C.CK_WORD, LIMITS.gapWord);
  assert.equal(C.CHECK_MAX, 5);
  assert.equal(C.GAP_CHECK_MAX, 3);
});

test("check: Antwort des Servers anhängen – Liste, Lückentext mit vorgesagten Wörtern, unbrauchbar → null", () => {
  const r1 = C.ckAdd(null, { kind: "list", points: PTS, ok: [true, false] }, AT);
  assert.deepEqual(r1, { v: 2, kind: "list", points: PTS, checks: [{ at: AT, ok: [true, false] }] });
  assert.equal(C.ckUsed(r1), 1); assert.equal(C.ckLeft(r1), 4); assert.equal(C.ckMax("list"), 5);
  // die Lehrkraft hat die Checkliste inzwischen neu bestätigt: die frühere Prüfung behält ihre Punkte (p)
  const r2 = C.ckAdd(r1, { kind: "list", points: ["Neu A.", "Neu B.", "Neu C."], ok: [true, true, false] }, AT2);
  assert.deepEqual(r2.points, ["Neu A.", "Neu B.", "Neu C."]);
  assert.deepEqual(r2.checks[0], { at: AT, ok: [true, false], p: PTS });
  assert.deepEqual(C.ckLast(r2), { at: AT2, ok: [true, true, false] });
  // ein älterer Datensatz (Altformat) wird ersetzt
  assert.equal(C.ckUsed(C.ckAdd({ covered: ["x"], missing: [] }, { kind: "list", points: PTS, ok: [true, true] }, AT)), 1);
  // Lückentext: vorgesagte Wörter nur bei falschen Lücken; „ai:false“, wenn der Server allein entschieden hat
  const g = C.ckAdd(null, { kind: "gap", ok: [true, false, false], reveal: ["x", "Fotosynthese", " "], ai: false }, AT);
  assert.deepEqual(g, { v: 2, kind: "gap", n: 3, checks: [{ at: AT, ok: [true, false, false], reveal: [null, "Fotosynthese", null], ai: false }] });
  assert.equal(C.ckMax("gap"), 3); assert.equal(C.ckLeft(g), 2);
  for (const bad of [null, "x", { kind: "list", points: [], ok: [] }, { kind: "list", points: PTS, ok: [true] }, { kind: "list", points: PTS, ok: [1, 0] },
    { kind: "gap", ok: [] }, { kind: "gap", ok: Array(41).fill(true) }, { kind: "x", ok: [true] }]) assert.equal(C.ckAdd(null, bad, AT), null, JSON.stringify(bad));
});

test("check: fremde Daten bereinigen (ckClean) – höchstens so viele Prüfungen wie erlaubt, Längen gekappt, Unbrauchbares weg", () => {
  assert.equal(C.ckClean(null), null);
  assert.equal(C.ckClean({ covered: [], missing: [] }), null);
  assert.equal(C.ckClean({ v: 2, kind: "list", points: PTS, checks: [] }), null);
  const long = "x".repeat(400);
  const c = C.ckClean({ v: 2, kind: "list", points: [long, "B", 3], checks: Array.from({ length: 9 }, (_, k) => ({ at: "t" + k, ok: [true, k % 2 === 0], hint: k === 0 ? { text: "H".repeat(2000), at: "a" } : undefined, x: 1 })) });
  assert.equal(c.points[0].length, C.CK_POINT);
  assert.deepEqual(c.points.slice(1), ["B"]);
  assert.equal(c.checks.length, C.CHECK_MAX);
  assert.equal(c.checks[0].hint.text.length, C.CK_HINT);
  assert.ok(!("x" in c.checks[0]));
  // eine Prüfung mit falscher Zahl Ergebnisse fällt weg
  assert.equal(C.ckClean({ v: 2, kind: "list", points: PTS, checks: [{ at: AT, ok: [true] }, { at: AT2, ok: [true, true] }] }).checks.length, 1);
  const g = C.ckClean({ v: 2, kind: "gap", n: 2, checks: [{ at: AT, ok: [false, true], reveal: ["Wort", "nicht vorsagen"], ai: false }, { at: AT2, ok: [true, true] }, { at: AT3, ok: [true, true] }, { at: "4", ok: [true, true] }] });
  assert.equal(g.checks.length, C.GAP_CHECK_MAX);
  assert.deepEqual(g.checks[0], { at: AT, ok: [false, true], reveal: ["Wort", null], ai: false });
  assert.equal(C.ckClean({ v: 2, kind: "gap", n: 0, checks: [{ at: AT, ok: [] }] }), null);
});

test("check: Prüfung einarbeiten (ckMerge) – erste Fassung bei der ersten Prüfung, Text bei der letzten, Hinweis statt Ergebnis", () => {
  const sent = ["eins", "", "drei"];
  const m1 = C.ckMerge({}, [1], sent, ["T1", null, null], [{ kind: "list", points: PTS, ok: [false, false] }, null, null], AT);
  assert.deepEqual(m1.first, ["eins", null, null]);
  assert.deepEqual(m1.typing, ["T1", null, null]);
  assert.deepEqual(m1.ats, [AT, null, null]);
  assert.deepEqual(m1.checked, ["eins", null, null]);
  assert.equal(m1.at, AT);
  assert.deepEqual(m1.notes, []);
  // zweite Prüfung derselben Aufgabe: die erste Fassung bleibt, der Text bei der letzten Prüfung wechselt
  const m2 = C.ckMerge(m1, [1, 3], ["eins, zwei", "", "drei"], null, [{ kind: "list", points: PTS, ok: [true, false] }, null, { kind: "gap", ok: [true] }], AT2);
  assert.deepEqual(m2.first, ["eins", null, "drei"]);
  assert.deepEqual(m2.checked, ["eins, zwei", null, "drei"]);
  assert.equal(C.ckUsed(m2.feedback[0]), 2);
  assert.equal(m2.feedback[2].kind, "gap");
  assert.deepEqual(m2.ats, [AT, null, AT2]);
  assert.equal(m2.at, AT);
  // keine bestätigte Checkliste mehr: statt eines Ergebnisses ein Hinweis – keine Prüfung gezählt
  const m3 = C.ckMerge(m2, [1], ["neu", "", "drei"], null, [{ note: "Zu dieser Aufgabe gibt es kein KI-Feedback." }, null, null], AT3);
  assert.deepEqual(m3.notes, [1]);
  assert.equal(C.ckUsed(m3.feedback[0]), 2);
  // unbrauchbar: falsche Länge, ungültiges Ziel, kaputtes Ergebnis
  assert.equal(C.ckMerge(m1, [1], sent, null, [null], AT), null);
  assert.equal(C.ckMerge(m1, [4], sent, null, [null, null, null], AT), null);
  assert.equal(C.ckMerge(m1, [1], sent, null, ["x", null, null], AT), null);
  assert.equal(C.ckMerge(m1, [], sent, null, [null, null, null], AT), null);
});

test("check: Hinweise einmal je Prüfung; Zusammenführen zweier Stände (Live-Gruppenarbeit)", () => {
  const r1 = C.ckAdd(null, { kind: "list", points: PTS, ok: [true, false] }, AT);
  const h1 = C.ckAddHint(r1, "Ergänze ein Beispiel.", AT2);
  assert.deepEqual(C.ckLast(h1).hint, { text: "Ergänze ein Beispiel.", at: AT2 });
  assert.equal(C.ckAddHint(h1, "Zweiter Hinweis", AT3), h1);   // nur einmal je Prüfung
  assert.equal(C.ckAddHint(r1, "   ", AT2), r1);
  // Gerät A hat eine zweite Prüfung, Gerät B die Hinweise zur ersten: beides bleibt, jede Prüfung einmal
  const a = C.ckAdd(r1, { kind: "list", points: PTS, ok: [true, true] }, AT3);
  const u = C.ckUnion(a, h1);
  assert.equal(u.checks.length, 2);
  assert.deepEqual(u.checks[0].hint, { text: "Ergänze ein Beispiel.", at: AT2 });
  assert.deepEqual(C.ckLast(u).ok, [true, true]);
  assert.deepEqual(C.ckUnion(h1, a), u);
  assert.equal(C.ckUnion(null, a).checks.length, 2);
  // nie mehr Prüfungen als erlaubt (die neuesten bleiben)
  let big = r1;
  for (let k = 1; k < 5; k++) big = C.ckAdd(big, { kind: "list", points: PTS, ok: [true, k % 2 === 0] }, "2026-12-02T11:0" + k + ":00.000Z");
  const other = C.ckAdd(r1, { kind: "list", points: PTS, ok: [false, false] }, "2026-12-02T12:00:00.000Z");
  assert.equal(C.ckUnion(big, other).checks.length, C.CHECK_MAX);
  assert.equal(C.ckLast(C.ckUnion(big, other)).at, "2026-12-02T12:00:00.000Z");
  // Text bei der letzten Prüfung aus fremden Daten: nur bei Aufgaben mit Feedback, gekappt
  assert.deepEqual(C.ckChecked(["abcdef", "x", 3], [r1, null, r1], 3), ["abc", null, null]);
  assert.deepEqual(C.ckChecked(null, [r1], 10), [null]);
  assert.equal(C.ckChecked(["a"], null, 10), null);
  // Kennzeichen des Stands (kam während eines Dialogs Neues?)
  assert.equal(C.ckSig([r1, null, h1]), "1:1,3:1h");
  assert.equal(C.ckSig(null), "");
});

test("check: Texte – Knöpfe, Hinweis unter der Checkliste (Lückentext: noch zwei Versuche, dann vorgesagt), keine Tippzeit-Wörter, du-Form", () => {
  assert.equal(C.ckBtnText(0, 5), "KI-Feedback nur zu dieser Aufgabe");
  assert.equal(C.ckBtnText(1, 4), "Erneut prüfen lassen (noch 4-mal)");
  assert.equal(C.ckBtnText(5, 0), "Keine KI-Prüfung mehr übrig");
  assert.equal(C.ckBtnAria(2, 0, 5), "KI-Feedback nur zu dieser Aufgabe – Aufgabe 2");
  const g1 = C.ckAdd(null, { kind: "gap", ok: [true, false] }, AT);
  assert.equal(C.ckNote(g1), "Fülle die orange markierten Lücken noch aus. Du hast noch zwei Versuche.");   // ohne wrong: die Lücke fehlt noch
  const g2 = C.ckAdd(g1, { kind: "gap", ok: [true, false], wrong: [false, true] }, AT2);
  assert.equal(C.ckNote(g2), "Ändere die rot markierten Lücken. Du hast noch einen Versuch – danach wird dir das richtige Wort vorgesagt.");
  assert.equal(C.ckNote(C.ckAdd(null, { kind: "gap", ok: [false, false, true], wrong: [true, false, false] }, AT)),
    "Fülle die orange markierten Lücken noch aus. Ändere die rot markierten Lücken. Du hast noch zwei Versuche.");
  const g3 = C.ckAdd(g2, { kind: "gap", ok: [true, false], reveal: [null, "Licht"] }, AT3);
  assert.equal(C.ckNote(g3), "Bei den Lücken, die noch nicht stimmen, steht jetzt das richtige Wort. Setze es ein, bevor du abgibst.");
  assert.equal(C.ckItemText(g3, C.ckLast(g3), 1, "Lampe"), "Lücke 2: „Lampe“ – richtig ist: „Licht“");
  assert.equal(C.ckNote(C.ckAdd(null, { kind: "gap", ok: [true, true] }, AT)), "Alle Lücken stimmen – prima!");
  const l1 = C.ckAdd(null, { kind: "list", points: PTS, ok: [true, false] }, AT);
  assert.equal(C.ckNote(l1), "Ergänze die orange markierten Punkte – sie fehlen noch in deiner Antwort. Danach kannst du sie noch 4-mal von der KI prüfen lassen.");
  const lw = C.ckAdd(null, { kind: "list", points: PTS.concat("Du nennst die Folge."), ok: [false, false, true], wrong: [true, false, false] }, AT);
  assert.equal(C.ckNote(lw), "Ergänze die orange markierten Punkte – sie fehlen noch in deiner Antwort. Verbessere die rot markierten Punkte – dazu steht in deiner Antwort " +
    "noch etwas Falsches. Danach kannst du sie noch 4-mal von der KI prüfen lassen.");
  assert.equal(C.ckNote(C.ckAdd(null, { kind: "list", points: PTS, ok: [true, false], wrong: [false, true] }, AT)),
    "Verbessere die rot markierten Punkte – dazu steht in deiner Antwort noch etwas Falsches. Danach kannst du sie noch 4-mal von der KI prüfen lassen.");
  assert.match(C.ckNote(C.ckAdd(null, { kind: "list", points: PTS, ok: [true, true] }, AT)), /^Deine Antwort erfüllt alle Punkte der Checkliste – prima!/);
  assert.equal(C.ckHead(l1), "Checkliste deiner Lehrkraft – Prüfung 1 von 5");
  assert.equal(C.ckHead(g1), "Deine Lücken – Prüfung 1 von 3");
  assert.equal(C.ckPdfCount(l1), "KI-Prüfungen zu dieser Aufgabe: 1 von 5 – es bleiben noch 4.");
  assert.equal(C.ckPdfCount(g2), "KI-Prüfungen zu dieser Aufgabe: 2 von 3 – es bleibt noch eine.");
  assert.equal(C.ckPdfCount(g3), "KI-Prüfungen zu dieser Aufgabe: 3 von 3 – es bleibt keine mehr.");
  const to = (n) => (n.length === 1 ? "zu Aufgabe " + n[0] : "zu den Aufgaben " + n.join(" und "));
  const d = C.ckDialog([2], [3], "FREIWILLIG", "WER", to);
  assert.equal(d.title, "KI-Feedback zu Aufgabe 2 anfordern?");
  assert.equal(d.safeFirst, true);
  assert.ok(d.text.startsWith("Aufgabe 3 geht diesmal nicht mit (noch leer oder seit dem letzten KI-Feedback unverändert).\nFREIWILLIG\nWER\n"));
  const all = [C.ckBtnText(0, 5), C.ckBtnText(2, 3), C.ckBtnText(5, 0), C.CK_ALL_FIRST, C.CK_ALL_AGAIN, C.CK_ALL_DONE, C.CK_HINT_BTN, C.CK_HINT_HEAD, C.ckHead(l1), C.ckNote(l1), C.ckNote(g1),
    C.ckNote(g2), C.ckNote(g3), C.CK_HOW, d.text, d.title, C.ckNothing([1], [2]), C.ckNothing([1], []), C.CK_SAME_ONE, C.ckFinText(true, ""), C.ckFinText(false, ""), C.CK_REVISE, C.CK_ED_HINT,
    C.ckArrived([2], to), C.CK_NO_LIST, C.ckPdfCount(l1), C.CK_PDF_NOTE, C.ckNote(lw), C.CK_OK_SR, C.CK_MISS_SR, C.CK_WRONG_SR, C.CK_WRONG_GAP_SR];
  assert.ok(C.CK_HOW.startsWith("Die KI vergleicht deine Antwort mit der Checkliste deiner Lehrkraft und zeigt dir, was schon passt (grün), was noch fehlt (orange) und wo noch etwas Falsches steht (rot)."));
  assert.ok(C.CK_REVISE.startsWith("Grün markierte Punkte erfüllt deine Antwort schon. Orange markierte (mit dem Fragezeichen) fehlen noch, bei rot markierten (mit dem Kreuz) steht in deiner Antwort noch etwas Falsches."));
  for (const x of all) {
    assert.doesNotMatch(x, NO_TT, x);
    assert.doesNotMatch(x, /\b(ihr|euer|eure\w*|euch)\b/i, x);
    assert.doesNotMatch(x, /\b(Sie|Ihre?)\b/, x);
  }
});

test("check: drei Stufen je Punkt bzw. Lücke – erfüllt (grün), fehlt noch (orange), angesprochen, aber falsch (rot); w nur bei nicht erfüllten, ältere Prüfungen ohne w = fehlt", () => {
  const r = C.ckAdd(null, { kind: "list", points: PTS.concat("C."), ok: [true, false, false], wrong: [true, true, false] }, AT);
  assert.deepEqual(r.checks[0], { at: AT, ok: [true, false, false], w: [false, true, false] });   // ein erfüllter Punkt ist nie falsch
  const c = C.ckLast(r);
  assert.deepEqual([0, 1, 2].map((k) => C.ckState(c, k)), ["ok", "wrong", "miss"]);
  assert.deepEqual(C.ckAdd(null, { kind: "list", points: PTS, ok: [true, false], wrong: [false, false] }, AT).checks[0], { at: AT, ok: [true, false] });   // keiner falsch → kein w
  assert.deepEqual(C.ckAdd(null, { kind: "list", points: PTS, ok: [true, false], wrong: [true] }, AT).checks[0], { at: AT, ok: [true, false] });   // unbrauchbar → kein w
  assert.deepEqual(C.ckAdd(null, { kind: "gap", ok: [false, false], wrong: [true, false] }, AT).checks[0], { at: AT, ok: [false, false], w: [true, false] });
  // fremde Daten: w passend zu ok, sonst weg
  assert.deepEqual(C.ckClean({ v: 2, kind: "list", points: PTS, checks: [{ at: AT, ok: [true, false], w: [true, true] }] }).checks[0], { at: AT, ok: [true, false], w: [false, true] });
  assert.deepEqual(C.ckClean({ v: 2, kind: "list", points: PTS, checks: [{ at: AT, ok: [true, false], w: ["x", 1] }] }).checks[0], { at: AT, ok: [true, false] });
  // ältere Prüfung ohne w: nicht erfüllt = fehlt noch
  assert.equal(C.ckState({ ok: [false] }, 0), "miss");
  // Zusammenführen (Live): w bleibt erhalten
  const u = C.ckUnion(r, { v: 2, kind: "list", points: PTS.concat("C."), checks: [{ at: AT2, ok: [true, true, false] }] });
  assert.deepEqual(u.checks.map((x) => x.w || null), [[false, true, false], null]);
  // Screenreader, PDF-Zeilen, Verlauf der Lehrkraft
  assert.deepEqual(["ok", "miss", "wrong"].map((st) => C.ckSr(st, false)), ["Erfüllt: ", "Fehlt noch: ", "Angesprochen, aber falsch: "]);
  assert.equal(C.ckSr("wrong", true), "Falsches Wort: ");
  assert.deepEqual(["ok", "miss", "wrong"].map((st) => C.ckPdfMark(st, false)), ["• erfüllt: ", "• fehlt noch: ", "• angesprochen, aber falsch: "]);
  assert.equal(C.ckPdfMark("wrong", true), "• falsches Wort: ");
  assert.equal(C.ckTally(c), "1 von 3 erfüllt, 1 falsch");
  assert.equal(C.ckTally({ ok: [true, false] }), "1 von 2 erfüllt");
});

test("check: Stellen im Skript – Box mit Häkchen, Fragezeichen bzw. Kreuz, Hinweise-Knopf, Zählung, Lösungs-PDF ohne finale KI-Rückmeldung", () => {
  const body = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); assert.ok(a > 0 && b > a, start); return html.slice(a, b); };
  const box = body("function renderCheckBox(box, i) {", "\n}\n");
  assert.ok(box.includes("c0.appendChild(ckListDom(f, c, words));"));
  const list = body("const ckListDom = ", "; }));\n");
  assert.ok(list.includes('h("li", { class: "ck-" + st }') && list.includes("ckIcon(st)") && list.includes('text: ckSr(st, f.kind === "gap")'), list);
  assert.ok(html.includes("fbEl.appendChild(ckListDom(f, c, null));"), "Lehrkraft-Ansicht mit derselben Liste");
  assert.ok(html.includes(".ck-list li.ck-ok{color:var(--green)}") && html.includes(".ck-list li.ck-miss{color:var(--ck-miss)}") && html.includes(".ck-list li.ck-wrong{color:var(--red)}"));
  assert.ok(html.includes("--ck-miss:#a65300;"));
  assert.ok(box.includes('class: "btn ghost small ck-hint-btn", id: "ckb-" + n, text: CK_HINT_BTN'));
  assert.ok(box.includes('markAi(box, "feedback", c.ai !== false);'));
  // Hinweise: nur die geprüfte Fassung und die Einfärbung gehen an den Server
  const hint = body("async function requestHint(i) {", "\n}\n");
  assert.ok(hint.includes('mode: "hint"'));
  assert.ok(hint.includes("hint: last.w ? { ok: last.ok.slice(), wrong: last.w.slice() } : { ok: last.ok.slice() }"));
  // nach der Abgabe: keine finale KI-Rückmeldung mehr, stattdessen die Lösungen der Lehrkraft (POST /api/solution)
  assert.ok(!html.includes('id="done-fb"'));
  assert.ok(body("function loadSolution(sub) {", "\n}\n").includes('api("POST", "/api/solution", { body: { code: sub.code, attempt: sub.attempt, receivedAt: sub.serverAt }'));
  assert.ok(html.includes("const SOL_WINDOW_MS = 15 * 60e3;"));
});

test("check: CHECK_MAX und GAP_CHECK_MAX stehen vor ihrer ersten Verwendung im Skript (sonst bricht die Seite beim Laden mit einem ReferenceError ab)", () => {
  // const im selben Skript: eine Verwendung auf oberster Ebene vor der Definition (z. B. in CK_SEND) wirft „Cannot access … before initialization“
  const script = html.slice(html.indexOf("<script>", html.indexOf("FEIBEITSBLATT_ESCAPE_LINK")));
  for (const name of ["CHECK_MAX", "GAP_CHECK_MAX"]) {
    const def = script.search(new RegExp("\\b(const|let) [^;]*\\b" + name + " = "));
    const re = new RegExp("\\b" + name + "\\b", "g"); let m, first = -1;
    while ((m = re.exec(script))) { const line = script.slice(script.lastIndexOf("\n", m.index) + 1, m.index); if (!/^\s*(\/\/|\*)/.test(line)) { first = m.index; break; } }
    assert.ok(def >= 0, name + " definiert");
    assert.ok(first >= def, name + " wird vor seiner Definition benutzt");
  }
});
