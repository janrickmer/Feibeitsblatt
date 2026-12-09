// Argumentationswippe (Wunsch der Lehrkraft vom 07.12.2026) – Server-Seite: Antwortart {type:"wippe", q}, Ausgabe, Grenzen je Blatt, Textform,
// Zählpunkte ohne KI und der Prompt (die KI sieht nie die Gewichte, nur die Punkte, die sie beurteilen soll).
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateAnswerSpec, validateSheetInput, teacherAnswer, publicAnswer, validateChecklist, LIMITS, InputError } from "../../worker/lib.js";
import { checkKind, ckTask, solutionTask, WIPPE_FIXED, WIPPE_MIN, wippeArgs, wippePrecheck, wippeAiText, buildCheckMessages, buildHintMessages,
  buildSolutionMessages, buildChecklistMessages, CHECK_SYSTEM } from "../../worker/ai.js";
import { parsePrompt, mockCheck, expectedCheck, expectedCheckState, WIPPE_SIDE_START } from "../mock-ai.mjs";

const Q = "Ist das Bundesverfassungsgericht zu mächtig?";

test("Antwortart wippe: nur die Urteilsfrage (einzeilig, ≤ wippeQuestion), unbekannte Felder entfallen, Fehler mit Stelle", () => {
  assert.deepEqual(validateAnswerSpec({ type: "wippe", q: "  Ist das\n Bundesverfassungsgericht  zu mächtig? ", items: [1], solution: "x" }, 2),
    { type: "wippe", q: Q });
  assert.throws(() => validateAnswerSpec({ type: "wippe" }, 2), { message: "Aufgabe 2: Bitte die Urteilsfrage der Argumentationswippe eintragen." });
  assert.throws(() => validateAnswerSpec({ type: "wippe", q: "   " }, 2), { message: "Aufgabe 2: Bitte die Urteilsfrage der Argumentationswippe eintragen." });
  assert.throws(() => validateAnswerSpec({ type: "wippe", q: 5 }, 2), InputError);
  assert.throws(() => validateAnswerSpec({ type: "wippe", q: "x".repeat(LIMITS.wippeQuestion + 1) }, 2),
    { message: "Aufgabe 2: Die Urteilsfrage ist zu lang (höchstens " + LIMITS.wippeQuestion + " Zeichen)." });
  assert.deepEqual(validateAnswerSpec({ type: "wippe", q: "x".repeat(LIMITS.wippeQuestion) }, 2), { type: "wippe", q: "x".repeat(LIMITS.wippeQuestion) });
});

test("Blatt mit Wippe: Vorschläge für die Checkliste bleiben (eigene Punkte möglich), höchstens wippeTasks Wippen je Blatt", () => {
  const w = (s) => ({ text: "Sammle Argumente.", solution: s, answer: { type: "wippe", q: Q } });
  const r = validateSheetInput({ title: "Wippe", tasks: [w("Du nennst die Machtfülle."), { text: "Bewerte." }] });
  assert.deepEqual(r.tasks[0], { text: "Sammle Argumente.", solution: "Du nennst die Machtfülle.", answer: { type: "wippe", q: Q } });
  validateSheetInput({ tasks: Array.from({ length: LIMITS.wippeTasks }, () => w("")) });
  assert.throws(() => validateSheetInput({ tasks: Array.from({ length: LIMITS.wippeTasks + 1 }, () => w("")) }),
    { message: "Höchstens " + LIMITS.wippeTasks + " Argumentationswippen je Feibeitsblatt." });
});

test("Ausgabe: Lehrkraft und Schüler:innen bekommen dasselbe ({type, q}); Kaputtes wird ein Textfeld", async () => {
  assert.deepEqual(teacherAnswer({ type: "wippe", q: Q, x: 1 }), { type: "wippe", q: Q });
  assert.deepEqual(await publicAnswer({ type: "wippe", q: Q, x: 1 }, "K7QM4X", new Set()), { type: "wippe", q: Q });
  assert.deepEqual(teacherAnswer({ type: "wippe" }), { type: "text" });
  assert.deepEqual(await publicAnswer({ type: "wippe", q: "" }, "K7QM4X", new Set()), { type: "text" });
});

test("Textform: je Zeile Seite, Gewicht und Argument; Vorzeichen muss zur Seite passen; höchstens wippeArgs; die KI bekommt nie die Gewichte", () => {
  const text = "Pro (+3): Es kann Gesetze kippen.\nContra (−2): Es ist demokratisch legitimiert.\nPro (-1): falsches Vorzeichen\nContra (+1): auch falsch\n" +
    "Contra (-1):   Richter   werden gewählt  \nunsinn\nPro (+4): zu schwer";
  assert.deepEqual(wippeArgs(text), [
    { side: "pro", w: 3, t: "Es kann Gesetze kippen." }, { side: "contra", w: -2, t: "Es ist demokratisch legitimiert." }, { side: "contra", w: -1, t: "Richter werden gewählt" }]);
  assert.equal(wippeAiText(text), "Pro: Es kann Gesetze kippen.\nContra: Es ist demokratisch legitimiert.\nContra: Richter werden gewählt");
  assert.deepEqual(wippePrecheck(text), [false, true]);
  assert.deepEqual(wippePrecheck(""), [false, false]);
  assert.equal(WIPPE_MIN, 2);
  const many = Array.from({ length: LIMITS.wippeArgs + 5 }, (_, k) => "Pro (+1): Argument " + k).join("\n");
  assert.equal(wippeArgs(many).length, LIMITS.wippeArgs);
  // die längste Textform passt in eine Antwort
  const longest = Array.from({ length: LIMITS.wippeArgs }, () => "Contra (−3): " + "x".repeat(LIMITS.wippeArg)).join("\n");
  assert.ok(longest.length <= LIMITS.answer, String(longest.length));
});

test("KI-Feedback: Wippe immer (feste Punkte), Checkliste nur mit eigenen Punkten (höchstens wippeCheckPoints), keine Musterlösung, kein Vorschlag der Notlösung", () => {
  const t = { text: "Sammle Argumente.", solution: "", answer: { type: "wippe", q: Q } };
  assert.equal(checkKind(t, []), "wippe");
  assert.equal(checkKind(t, ["Du nennst die Machtfülle."]), "wippe");
  assert.equal(ckTask(t), false);
  assert.equal(solutionTask(t), false);
  assert.deepEqual(WIPPE_FIXED.length, 3);
  assert.ok(WIPPE_FIXED[2].startsWith(WIPPE_SIDE_START), "die Mock-KI erkennt den Punkt zur passenden Seite");
  assert.equal(LIMITS.wippeCheckPoints + WIPPE_FIXED.length, LIMITS.checkPoints);
  assert.equal(WIPPE_FIXED.every((p) => p.length <= LIMITS.checkPoint), true);
  // Checkliste: bei Wippen höchstens wippeCheckPoints eigene Punkte, sonst checkPoints
  const five = Array.from({ length: LIMITS.wippeCheckPoints }, (_, k) => "Punkt " + k);
  assert.deepEqual(validateChecklist({ tasks: [{ n: 1, points: five }] }, 2, new Set([1])).tasks[0].points, five);
  assert.throws(() => validateChecklist({ tasks: [{ n: 1, points: five.concat("noch einer") }] }, 2, new Set([1])),
    { message: "Aufgabe 1: höchstens " + LIMITS.wippeCheckPoints + " eigene Punkte." });
  assert.equal(validateChecklist({ tasks: [{ n: 2, points: five.concat("noch einer") }] }, 2, new Set([1])).tasks[1].points.length, 6);
  // Notlösung und Lösungsteil: keine Punkte bzw. keine Musterlösung zur Wippe, nur als Zusammenhang
  const tasks = [t, { text: "Bewerte die Frage.", solution: "Du fällst ein Sachurteil." }];
  assert.deepEqual(buildChecklistMessages(tasks).nrs, [2]);
  const sol = buildSolutionMessages(tasks, null, 9);
  assert.deepEqual(sol.nrs, [2]);
  assert.ok(sol.messages[1].content.includes("Argumentationswippe zur Urteilsfrage (nur als Zusammenhang – dazu keine Musterlösung):\n<<<\n" + Q + "\n>>>"));
});

test("Prompt der Prüfung: Urteilsfrage und Regel im Aufgabenblock, nur die Punkte für die KI (mit ihren Nummern), Antwort ohne Gewichte; der System-Prompt bleibt", () => {
  const tasks = [{ text: "Sammle Argumente zur Urteilsfrage.", solution: "", answer: { type: "wippe", q: Q } }, { text: "Bewerte.", solution: "" }];
  const answer = "Pro (+3): Es kann Gesetze für nichtig erklären.\nContra (−2): Seine Richter werden vom Parlament gewählt.";
  const points = WIPPE_FIXED.concat(["Du nennst die Gewaltenteilung."]);
  const { messages, ids } = buildCheckMessages(tasks, [answer, ""], [{ nr: 1, kind: "wippe", points, ask: [3, 4] }]);
  assert.equal(messages[0].content, CHECK_SYSTEM);
  const u = messages[1].content;
  assert.deepEqual([...ids.entries()], [[1, [3, 4]]]);
  assert.ok(u.includes("Argumentationswippe zur Urteilsfrage:\n<<<\n" + Q + "\n>>>\n"), u);
  assert.ok(u.includes("eine persönliche Gewichtung beurteilst du nie"), u);
  assert.ok(u.includes("Checkliste (Punkte 3, 4 – die Zahl der Argumente je Seite prüft Feibeitsblatt selbst):\n<<<\n3. " + WIPPE_FIXED[2] + "\n4. Du nennst die Gewaltenteilung.\n>>>"), u);
  assert.equal(u.includes(WIPPE_FIXED[0]), false, "Zählpunkte nicht an die KI");
  assert.ok(u.includes("### Antwort zu Aufgabe 1\nAntwort als Argumentationswippe: je Zeile die Seite (Pro oder Contra) und ein Argument\n<<<\n" +
    "Pro: Es kann Gesetze für nichtig erklären.\nContra: Seine Richter werden vom Parlament gewählt.\n>>>"), u);
  assert.equal(/\(\+3\)|\(−2\)|\+3|−2/.test(u), false, "keine Gewichte im Prompt");
  // die Mock-KI antwortet mit den Nummern aus dem Prompt
  const blocks = parsePrompt(u);
  assert.deepEqual(mockCheck(blocks), { aufgaben: [{ nr: 1, erfuellt: [3], fehlt: [4], falsch: [] }] });
  assert.deepEqual(expectedCheck(points.slice(2), wippeAiText(answer)), [true, false]);
  assert.deepEqual(expectedCheck([WIPPE_FIXED[2]], "Pro: das liegt auf der falschen Seite"), [false]);
  assert.deepEqual(expectedCheckState([WIPPE_FIXED[2]], "Pro: das liegt auf der falschen Seite"), ["wrong"]);   // falsche Seite = angesprochen, aber falsch
  assert.deepEqual(expectedCheckState([WIPPE_FIXED[2]], ""), ["miss"]);   // noch kein Argument = fehlt
  assert.ok(u.includes("ist der Punkt zur passenden Seite falsch; gibt es noch gar kein Argument, fehlt er."), u);
  // Hinweise: Einfärbung aller Punkte, Antwort ohne Gewichte
  const hint = buildHintMessages(tasks, 1, answer, { kind: "list", points, ok: [false, true, true, false] }, 9)[1].content;
  assert.ok(hint.includes("Argumentationswippe zur Urteilsfrage:\n<<<\n" + Q), hint);
  assert.ok(hint.includes("1. fehlt noch (orange)\n2. erfüllt (grün)\n3. erfüllt (grün)\n4. fehlt noch (orange)"), hint);
  assert.ok(hint.includes("<<<\nPro: Es kann Gesetze für nichtig erklären.\nContra: Seine Richter werden vom Parlament gewählt.\n>>>"), hint);
  assert.equal(/\(\+3\)|\(−2\)/.test(hint), false);
});
