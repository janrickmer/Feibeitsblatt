// fbtask.test.mjs – KI-Feedback zu einzelnen Aufgaben: die reinen Hilfsfunktionen aus index.html (Block FBTASK:BEGIN … FBTASK:END) und die
// Stellen im Skript, die sie nutzen. Die Prüfungen gegen die Checkliste (bis zu fünf je Aufgabe, Hinweise) prüft check.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const i = html.indexOf("/* FBTASK:BEGIN"), j = html.indexOf("/* FBTASK:END */");
const block = html.slice(i, j);
const NAMES = "FBT_NO_AI, FBT_LABEL, fbtList, fbtTo, fbtCleanAiTasks, fbtPerTask, fbtNums, fbtSig, fbtPartial, fbtRequest, fbtPairs, fbtAts, fbtAtsOut, " +
  "fbtTeacher, fbtNoFbList, fbtAtsDiffer, fbtEmptyOne, fbtEmptyRest, FBT_NO_AI_MORE, fbtFallback, fbtBusyIn, fbtGot, fbtFirstHint, FBT_FIRST_NONE_AI, FBT_FIRST_NONE, fbtMeta";
const F = new Function(block + "\nreturn { " + NAMES + " };")();
const body = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); assert.ok(a > 0 && b > a, start); return html.slice(a, b); };
const cb = html.slice(html.indexOf("/* CHECK:BEGIN"), html.indexOf("/* CHECK:END */"));
// normFb aus index.html (die Normalisierung einer Rückmeldung; ein neuer Datensatz über ckClean aus dem Block CHECK)
const normFb = new Function(cb + "\n" + body("function normFb(r) {", "\n}\n") + "\n}\nreturn normFb;")();
// wie NO_TT in den E2E-Tests: an sichtbaren Stellen nur der eine Satz der Kurzfassung zur Tippzeit-Messung
const NO_TT = /Tippzeit|misst|Messung|gemessen|Zeitmess|Schreibprozess|widersprech|Widerspruch|Schalter|Haken/i;
const REC = (ok) => ({ v: 2, kind: "list", points: ["Du nennst A.", "Du nennst B."], checks: [{ at: "2026-12-02T10:00:00.000Z", ok }] });

test("fbtask: Block gefunden, ohne Abhängigkeiten, Weltkarte und Foto nie an die KI", () => {
  assert.ok(i > 0 && j > i);
  assert.doesNotMatch(block, /\bdocument\b|\bwindow\b|[^\w.]S\.|\$\(|\bh\(/);
  assert.deepEqual(F.FBT_NO_AI, ["map", "photo"]);
  assert.ok(html.includes('const NO_AI_KINDS = new Set(["map", "photo"]);'));   // dieselben Antwortarten
  assert.equal(F.fbtList([3]), "3");
  assert.equal(F.fbtList([1, 2, 4]), "1, 2 und 4");
  assert.equal(F.fbtTo([2]), "zu Aufgabe 2");
  assert.equal(F.fbtTo([2, 4]), "zu den Aufgaben 2 und 4");
  assert.ok(html.includes('function listNums(arr) { return arr.length === 1 ? String(arr[0]) : arr.slice(0, -1).join(", ") + " und " + arr[arr.length - 1]; }'));
});

test("fbtask: aiTasks vom Server bereinigen – Ganzzahlen 1…n, sortiert, ohne Doppelte, ohne Weltkarte und Foto; fehlt → null", () => {
  const kinds = ["text", "table", "map", "photo", "gap"];
  assert.deepEqual(F.fbtCleanAiTasks([5, 1, 2, 2, 3, 4, 0, 6, -1, 1.5, "2", null], kinds), [1, 2, 5]);
  assert.deepEqual(F.fbtCleanAiTasks([], kinds), []);
  for (const bad of [undefined, null, "1,2", { 0: 1 }, 3]) assert.equal(F.fbtCleanAiTasks(bad, kinds), null);
  assert.equal(F.fbtCleanAiTasks([1], null), null);
  assert.deepEqual(F.fbtCleanAiTasks(Array.from({ length: 100 }, (_, k) => 1 + (k % 3)), ["text", "text", "text"]), [1, 2, 3]);
  // Buttons je Aufgabe nur bei mindestens zwei Aufgaben mit KI-Feedback und einem Blatt mit KI-Feedback
  assert.equal(F.fbtPerTask([1, 2], true), true);
  assert.equal(F.fbtPerTask([1, 2], undefined), true);
  assert.equal(F.fbtPerTask([1], true), false);
  assert.equal(F.fbtPerTask([1, 2], false), false);
  assert.equal(F.fbtPerTask(null, true), false);
});

test("fbtask: Zustand je Aufgabe – Kennzeichen, teilweise, Anfrage nur mit den geprüften Antworten", () => {
  const fb = [REC([true, false]), null, { covered: [], missing: ["b"] }, null];
  assert.deepEqual(F.fbtNums(fb), [1, 3]);
  assert.deepEqual(F.fbtNums(null), []);
  assert.equal(F.fbtSig(fb), "1,3");
  assert.equal(F.fbtSig(null), "");
  assert.equal(F.fbtPartial(fb), true);
  assert.equal(F.fbtPartial([{}, {}]), false);
  assert.equal(F.fbtPartial(null), false);
  const texts = ["eins", "zwei", "drei"];
  assert.deepEqual(F.fbtRequest(texts, [2]), ["", "zwei", ""]);
  assert.deepEqual(F.fbtRequest(texts, [1, 3]), ["eins", "", "drei"]);
  const all = F.fbtRequest(texts, null);
  assert.deepEqual(all, texts);
  assert.notEqual(all, texts);   // eine Kopie
  // requestFeedback: nur geänderte, nicht leere Antworten der Aufgaben mit Prüfungen übrig; je Aufgabe die wievielte Prüfung (tries)
  const req = body("async function requestFeedback(target) {", "\n}\n");
  assert.ok(req.includes("r = await api(\"POST\", \"/api/feedback\", { body: { code: S.code, answers, recipients, only: targets, v: 2, tries: ckTries(targets), sv: S.sheet.version }"));
  assert.ok(req.includes("const answers = fbtRequest(texts, targets);"));
  assert.ok(html.includes('$("fb-btn").addEventListener("click", () => requestFeedback(null));'));   // nie das Klick-Ereignis als Ziel
  assert.ok(html.includes('btn.addEventListener("click", () => requestFeedback(n - 1));'));
  assert.ok(!html.includes("requestFinalFeedback"));   // eine finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr
});

test("fbtask: Zwischenstand – je Aufgabe beide oder keines; ältere Stände bleiben lesbar", () => {
  const fb = { covered: ["a"], missing: ["b"] }, rec = REC([false, true]);
  assert.deepEqual(F.fbtPairs(["x", ""], [fb, { covered: [], missing: [], note: "n" }], 2, normFb, 100),
    { first: ["x", ""], feedback: [fb, { covered: [], missing: [], note: "n" }] });
  // neuer Datensatz (Abgleich mit der Checkliste) über normFb → ckClean
  assert.deepEqual(F.fbtPairs([null, "y"], [null, rec], 2, normFb, 100), { first: [null, "y"], feedback: [null, rec] });
  // halbe Paare und unbrauchbare Datensätze fallen weg; nichts übrig → beide null
  assert.deepEqual(F.fbtPairs(["x", null], [null, fb], 2, normFb, 100), { first: null, feedback: null });
  assert.deepEqual(F.fbtPairs(["x", "y"], [fb, "kaputt"], 2, normFb, 100), { first: ["x", null], feedback: [fb, null] });
  assert.deepEqual(F.fbtPairs(["x", "y"], [fb, { v: 2, kind: "list", points: [], checks: [] }], 2, normFb, 100), { first: ["x", null], feedback: [fb, null] });
  assert.deepEqual(F.fbtPairs(["x"], [fb], 2, normFb, 100), { first: null, feedback: null });   // falsche Länge
  assert.deepEqual(F.fbtPairs(["abcdef"], [fb], 1, normFb, 3).first, ["abc"]);   // gekappt
  assert.deepEqual(F.fbtAts(["t1", "t2", 5], [fb, null, fb]), ["t1", null, null]);
  assert.deepEqual(F.fbtAts(["x".repeat(50)], [fb]), ["x".repeat(40)]);
  assert.equal(F.fbtAts(["t1"], [fb, fb]), null);
  assert.equal(F.fbtAtsOut([fb, fb], ["t", "t"]), null);
  assert.deepEqual(F.fbtAtsOut([fb, fb], ["t", "u"]), ["t", "u"]);
  assert.deepEqual(F.fbtAtsOut([fb, null], ["t", null]), ["t", null]);
  assert.equal(F.fbtGot([fb, null, fb]), "zu den Aufgaben 1 und 3 erhalten");
  assert.equal(F.fbtGot([fb, fb]), "schon erhalten");
  // openEditor und cleanDraft lesen über fbtPairs (null bleibt null) und den Text bei der letzten Prüfung über ckChecked
  const oe = body("async function openEditor(fromPerson) {", "\n}\n");
  assert.ok(oe.includes("fbtPairs(d.first.map((x) => (x == null ? null : String(x || \"\"))), d.feedback, sh.tasks.length, normFb, Infinity)"));
  assert.ok(oe.includes("S.checked = ckChecked(d.checked, S.feedback, MAX_ANSWER);"));
  const cd = body("function cleanDraft(o) {", "\n}\n");
  assert.ok(cd.includes("fbtPairs(o.first, o.feedback, answers.length, normFb, MAX_ANSWER)"));
  assert.ok(cd.includes("checked: ckChecked(o.checked, feedback, MAX_ANSWER)"));
  assert.ok(body("function draftRecord(", "\n}\n").includes("...(S.feedback && Array.isArray(S.checked) ? { checked: S.checked } : {})"));
});

test("fbtask: Lehrkraft – je Aufgabe normalisiert oder null, Aufgaben ohne Feedback, Zeitpunkte, Texte", () => {
  assert.equal(F.fbtTeacher(null, normFb), null);
  assert.equal(F.fbtTeacher([null, null], normFb), null);
  assert.deepEqual(F.fbtTeacher([{ covered: ["a"], missing: 3 }, null, "x", REC([true, true])], normFb), [{ covered: ["a"], missing: [] }, null, null, REC([true, true])]);
  assert.equal(F.fbtTeacher(Array.from({ length: 40 }, () => ({})), normFb).length, 30);
  assert.equal(F.fbtNoFbList(null, 3), null);
  assert.equal(F.fbtNoFbList([{}, {}], 2), null);
  assert.deepEqual(F.fbtNoFbList([{}, null], 3), [false, true, true]);
  assert.equal(F.fbtAtsDiffer(["t", "t", null]), false);
  assert.equal(F.fbtAtsDiffer(["t", "u"]), true);
  assert.equal(F.fbtMeta([1, 3], "17.11.2026, 10:00", false), "KI-Feedback zu den Aufgaben 1 und 3 am 17.11.2026, 10:00");
  assert.equal(F.fbtMeta([2], "17.11.2026, 10:00", true), "KI-Feedback zu Aufgabe 2, zuerst am 17.11.2026, 10:00");
  assert.match(F.fbtFirstHint(true, [1, 2]), /^Diese Gruppe hat KI-Feedback zu den Aufgaben 1 und 2 angefordert/);
  assert.equal(F.FBT_FIRST_NONE_AI, "(zu dieser Aufgabe noch kein KI-Feedback – noch nicht übermittelt)");
  // Schüler:innen-Texte: du-Form, keine Tippzeit-Wörter
  assert.equal(F.fbtEmptyOne(3), "Schreibe zuerst eine Antwort zu Aufgabe 3.");
  assert.equal(F.fbtEmptyRest([2, 3]), "Bitte beantworte zuerst die Aufgaben 2 und 3 – ihre Felder sind noch leer.");
  assert.equal(F.fbtFallback([2], "KI ausgelastet", "später"), "Ein weiteres KI-Feedback zu Aufgabe 2 ist gerade nicht möglich (KI ausgelastet). Du kannst es später noch einmal versuchen oder trotzdem abgeben.");
  assert.doesNotMatch(F.fbtFallback([2, 3], "x", "später"), /Lehrkraft/);
  for (const x of [F.fbtEmptyOne(1), F.fbtEmptyRest([1, 2]), F.FBT_LABEL, F.FBT_NO_AI_MORE, F.fbtFallback([1], "x", "später"), F.fbtGot([{}, null])]) {
    assert.doesNotMatch(x, NO_TT, x); assert.doesNotMatch(x, /\b(ihr|euer|eure\w*|euch)\b/i, x); assert.doesNotMatch(x, /\b(Sie|Ihre?)\b/, x);
  }
  const subs = body("async function openSubEntry(s)", "\n}\n");   // je Eintrag (loadSubs und subsRefresh)
  assert.ok(subs.includes("if (Array.isArray(p.feedback)) p.feedback = fbtTeacher(p.feedback, normFb);"));
  assert.ok(body("function buildDetail(", "\n}\n").includes("const partNo = fbtNoFbList(p.feedback, n)"));
});

test("fbtask: Bildschirm – Buttons je Aufgabe (auch Lückentext), Ablauf-Kasten, Datenschutzsatz, Fokus beim Ankommen", () => {
  const dom = body("function fbtDom(n) {", "\n}\n");
  assert.ok(dom.includes('class: "btn ghost small fbtbtn", id: "fbt-btn-" + n, text: FBT_LABEL, "aria-label": ckBtnAria(n, 0, 1)'));
  assert.ok(dom.includes('class: "status fbt-stat", id: "fbt-st-" + n, role: "status", "aria-live": "polite"'));
  assert.ok(!dom.includes("ltbtn"));   // eigene Klasse (E2E zählt die Buttons der Rechtschreibprüfung)
  assert.ok(body("function buildTasks() {", "\n}\n").includes("const fbt = perTask && (isText || spec.type === \"table\" || spec.type === \"gap\" || spec.type === \"wippe\") && S.sheet.aiTasks.includes(n) ? fbtDom(n) : null;"));
  assert.ok(body("function renderSteps() {", "\n}\n").includes("const cur = ai ? (S.submitting ? 4 : S.busyFeedback ? 2 : S.feedback ? 3 : 1) : (S.submitting ? 2 : 1);"));
  const rp = body("function renderPrivacy()", 'const full = $("privfull-ed")');
  assert.ok(rp.includes("sie vergleicht sie mit der Checkliste deiner Lehrkraft"));
  assert.ok(rp.includes("Zu jeder Aufgabe geht das bis zu ${CHECK_MAX}-mal (beim Lückentext ${GAP_CHECK_MAX}-mal)"));
  for (const m of rp.match(/`[^`]*`/g)) assert.doesNotMatch(m.replace(/\$\{[^}]*\}/g, ""), NO_TT);
  // Feedback kommt an, während die Schüler:in in einem anderen Feld schreibt → Fokus und Ansicht bleiben, die Statuszeile sagt es an
  for (const tag of ["TEXTAREA", "INPUT", "SELECT"]) assert.equal(F.fbtBusyIn({ tagName: tag }, null), true, tag);
  assert.equal(F.fbtBusyIn({ tagName: "DIV", isContentEditable: true }, null), true);
  assert.equal(F.fbtBusyIn({ tagName: "DIV" }, { tagName: "TEXTAREA" }), true);
  for (const el of [null, undefined, { tagName: "BODY" }, { tagName: "BUTTON" }, { tagName: "DIV", isContentEditable: false }]) assert.equal(F.fbtBusyIn(el, null), false);
  const req = body("async function requestFeedback(target) {", "\n}\n");
  const a = req.indexOf("if (elsewhere()) { arrived(); return; }"), sc = req.indexOf("box.scrollIntoView("), b = req.indexOf("if (elsewhere()) { arrived(); return; }", a + 1), fo = req.indexOf("box.focus(");
  assert.ok(a > 0 && a < sc && sc < b && b < fo, "erst prüfen, dann scrollen; im Zeitgeber erneut prüfen, dann Fokus");
});

test("fbtask: Erstversuch – nach jedem weiteren Feedback ersetzt (Kennzeichen), fbOut verträgt null und neue Datensätze", () => {
  const send = body("async function sendFirstAttempt() {", "\n}\n");
  assert.ok(send.includes("const grown = S.firstSent && fbtSig(S.feedback) !== S.firstSentSig;"));
  assert.ok(send.includes("S.firstSent = true; S.firstSentSig = sig;"));
  const fbOut = new Function(cb + "\nconst fbOut = " + body("const fbOut = ", ";\n").slice("const fbOut = ".length) + ";\nreturn fbOut;")();
  assert.equal(fbOut(null), null);
  assert.deepEqual(fbOut({ covered: ["a"], missing: [], note: "n", x: 1 }), { covered: ["a"], missing: [], note: "n" });
  assert.deepEqual(fbOut(Object.assign(REC([true, false]), { extra: 1 })), REC([true, false]));
  const submit = body("async function submitAll()", "\n}\n");
  assert.ok(submit.includes("first: withFb && S.first[i] != null ? S.first[i] : fin, final: fin"));
});
