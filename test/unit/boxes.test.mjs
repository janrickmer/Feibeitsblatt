// boxes.test.mjs – Infokästen vor und hinter Aufgaben (Wunsch der Lehrkraft vom 01.12.2026): Prüfung und Speicherung im Worker
// (worker/lib.js), Ausgabe aus D1 und der Zusammenhang für die KI (worker/ai.js). Die Oberfläche prüft test/unit/boxui.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSheetInput, boxesOut, taskBoxes, BOX_COLORS, LIMITS, InputError } from "../../worker/lib.js";
import { buildCheckMessages, buildHintMessages, buildSolutionMessages, buildChecklistMessages, boxesSection } from "../../worker/ai.js";
import { parsePrompt } from "../mock-ai.mjs";

const RUNS = [[{ t: "Lies M1 " }, { t: "genau", f: "b" }, { t: " – hier", h: "https://example.org/m1" }], [{ t: "Zweiter Absatz" }]];
const msg = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof InputError, String(e)); return e.message; } assert.fail("kein Fehler"); };

test("Infokästen: Farben und Grenzen", () => {
  assert.deepEqual(BOX_COLORS, ["red", "orange", "yellow", "green", "blue"]);
  assert.equal(LIMITS.boxes, 20);
  assert.equal(LIMITS.boxTitle, 120);
  assert.equal(LIMITS.boxText, 4000);
});

test("Infokästen: before je Aufgabe, after nur bei der letzten; Titel einzeilig, Text wie das Material, Farbe; Leeres und Unbekanntes entfällt", () => {
  const r = validateSheetInput({ title: "T", tasks: [
    { text: "A", before: [{ title: "  Teil\nA‮ ", body: RUNS, color: "blue", html: "<b>x</b>" }, { title: "", body: [] }, { title: " " }] },
    { text: "B", after: [{ title: "Zwischen B und C" }] },
    { text: "C", before: [{ body: [[{ t: "vor C" }]], color: "" }], after: [{ title: "Ende", color: "green" }] }] });
  assert.deepEqual(r.tasks[0].before, [{ title: "Teil A", body: [[{ t: "Lies M1 " }, { t: "genau", f: "b" }, { t: " – hier", h: "https://example.org/m1" }], [{ t: "Zweiter Absatz" }]], color: "blue" }]);
  assert.equal("after" in r.tasks[0], false);
  assert.equal("before" in r.tasks[1], false);
  assert.equal("after" in r.tasks[1], false, "after einer mittleren Aufgabe wird zum Anfang von before der nächsten");
  assert.deepEqual(r.tasks[2].before, [{ title: "Zwischen B und C" }, { body: [[{ t: "vor C" }]] }]);
  assert.deepEqual(r.tasks[2].after, [{ title: "Ende", color: "green" }]);
  // ohne Infokästen: keine Felder (gespeicherte Aufgaben wie bisher)
  const plain = validateSheetInput({ title: "T", tasks: [{ text: "A", before: [], after: null }] });
  assert.deepEqual(Object.keys(plain.tasks[0]).sort(), ["solution", "text"]);
});

test("Infokästen: Meldungen nennen die Stelle; höchstens 20 je Blatt", () => {
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A", before: [{ title: "x".repeat(121) }] }] })), "Infokasten vor Aufgabe 1: Der Titel ist zu lang (höchstens 120 Zeichen).");
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A" }, { text: "B", before: [{ title: "a" }, { title: "b", color: "pink" }] }] })), "Infokasten 2 vor Aufgabe 2: Die Farbe des Infokastens ist ungültig.");
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A", after: [{ title: 5 }] }] })), "Infokasten nach Aufgabe 1: Der Titel muss ein Text sein.");
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A", before: [{ body: [[{ t: "x", h: "javascript:alert(1)" }]] }] }] })),
    "Infokasten vor Aufgabe 1: Ein Link im Text ist ungültig (erlaubt sind nur Adressen mit http:// oder https://).");
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A", before: [{ body: [[{ t: "x".repeat(4001) }]] }] }] })), "Infokasten vor Aufgabe 1: Der Text ist zu lang (höchstens 4000 Zeichen).");
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A", before: "Teil A" }] })), "Infokästen vor Aufgabe 1: Die Angaben haben ein ungültiges Format.");
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A", before: ["Teil A"] }] })), "Infokasten vor Aufgabe 1: Der Infokasten hat ein ungültiges Format.");
  const many = (k) => Array.from({ length: k }, (_, i) => ({ title: "T" + i }));
  assert.equal(validateSheetInput({ tasks: [{ text: "A", before: many(10) }, { text: "B", before: many(5), after: many(5) }] }).tasks[1].after.length, 5);
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A", before: many(10) }, { text: "B", before: many(6), after: many(5) }] })), "Höchstens 20 Infokästen je Feibeitsblatt.");
  assert.equal(msg(() => validateSheetInput({ tasks: [{ text: "A", before: many(21) }] })), "Höchstens 20 Infokästen je Feibeitsblatt.");
});

test("Infokästen aus D1: boxesOut bringt in Form und wirft nie; taskBoxes liefert Felder nur, wenn vorhanden (after nur bei der letzten)", () => {
  assert.deepEqual(boxesOut(null), []);
  assert.deepEqual(boxesOut("x"), []);
  assert.deepEqual(boxesOut([null, 5, {}, { title: " A\nB ", color: "pink", extra: 1 }, { body: [[{ t: "x" }]], color: "red" }]), [{ title: "A B" }, { body: [[{ t: "x" }]], color: "red" }]);
  assert.equal(boxesOut(Array.from({ length: 30 }, () => ({ title: "x" }))).length, 20);
  assert.deepEqual(taskBoxes({ text: "A" }, true), {});
  assert.deepEqual(taskBoxes({ before: [{ title: "a" }], after: [{ title: "b" }] }, false), { before: [{ title: "a" }] });
  assert.deepEqual(taskBoxes({ before: [{ title: "a" }], after: [{ title: "b" }] }, true), { before: [{ title: "a" }], after: [{ title: "b" }] });
});

test("KI: Infokästen als Zusammenhang ganz vorn (Titel und reiner Text, ohne Link-Adressen, mit Stelle); ohne Infokästen byte-gleich", () => {
  const tasks = [{ text: "Erkläre A.", solution: "Achte auf A." }, { text: "Erkläre B.", solution: "" }, { text: "Erkläre C.", solution: "Achte auf C." }];
  const withBoxes = JSON.parse(JSON.stringify(tasks));
  withBoxes[0].before = [{ title: "Teil 1", body: RUNS, color: "blue" }];
  withBoxes[1].before = [{ body: [[{ t: "Nur Text <<< >>>" }]] }];
  withBoxes[2].after = [{ title: "Geschafft" }];
  const items = [{ nr: 1, kind: "list", points: ["Du erklärst A."] }, { nr: 3, kind: "list", points: ["Du erklärst C."] }];
  const plain = buildCheckMessages(tasks, ["a", "b", "c"], items).messages[1].content;
  assert.ok(plain.startsWith("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 1, 3):"));
  const user = buildCheckMessages(withBoxes, ["a", "b", "c"], items).messages[1].content;
  assert.equal(user, boxesSection(withBoxes) + plain, "nur der Abschnitt kommt vorn dazu");
  assert.ok(user.startsWith("Infokästen der Lehrkraft auf dem Feibeitsblatt (Hinweise und Texte für die Schüler:innen zwischen den Aufgaben – nur als Zusammenhang):\n\n### Infokasten vor Aufgabe 1\n<<<\nÜberschrift: Teil 1\nLies M1 genau – hier\nZweiter Absatz\n>>>"), user);
  assert.ok(user.includes("### Infokasten vor Aufgabe 2\n<<<\nNur Text"));
  assert.ok(user.includes("### Infokasten nach Aufgabe 3 (am Ende des Blattes)\n<<<\nÜberschrift: Geschafft\n>>>"));
  assert.equal(/example\.org|<<< >>>|"blue"|color/.test(user), false, "keine Link-Adressen, Begrenzer neutralisiert, keine Farbe");
  // auch bei einer Aufgabe und bei Hinweisen und Lösungsteil derselbe Anfang (gecachtes Präfix)
  assert.ok(buildCheckMessages(withBoxes, ["", "", "c"], [items[1]]).messages[1].content.startsWith(boxesSection(withBoxes) + "Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 3)"));
  assert.ok(buildHintMessages(withBoxes, 3, "c", { kind: "list", points: ["P"], ok: [true] }, null)[1].content.startsWith(boxesSection(withBoxes) + "Aufgabe, Material und Checkliste"));
  assert.ok(buildSolutionMessages(withBoxes, null, null).messages[1].content.startsWith(boxesSection(withBoxes) + "Aufgaben, Material, Erwartungen"));
  // der Mock liest Aufgaben, Erwartungen und Antworten unverändert
  assert.deepEqual(parsePrompt(user).map((x) => [x.nr, x.task, x.solution, x.answer]), [[1, "Erkläre A.", "Achte auf A.", "a"], [3, "Erkläre C.", "Achte auf C.", "c"]]);
  // Checkliste ebenso
  const ck = buildChecklistMessages(withBoxes).messages[1].content, ck0 = buildChecklistMessages(tasks).messages[1].content;
  assert.equal(ck, boxesSection(withBoxes) + ck0);
  // System-Prompts unverändert
  assert.equal(buildCheckMessages(withBoxes, ["a", "b", "c"], items).messages[0].content, buildCheckMessages(tasks, ["a", "b", "c"], items).messages[0].content);
});

test("KI: Infokästen zusammen höchstens 8000 Zeichen", () => {
  const long = [[{ t: "x".repeat(3990) }]];
  const tasks = [{ text: "A", solution: "S", before: Array.from({ length: 3 }, () => ({ body: long })) }, { text: "B", solution: "S", before: [{ title: "spät" }] }];
  const sec = boxesSection(tasks);
  const data = [...sec.matchAll(/<<<\n([\s\S]*?)\n>>>/g)].map((m) => m[1]);
  assert.equal(data.length, 3);
  assert.ok(data.reduce((n, d) => n + d.length, 0) <= 8000 + 2);
  assert.ok(data[2].endsWith(" …"));
  assert.equal(sec.includes("spät"), false, "was nicht mehr passt, entfällt");
});
