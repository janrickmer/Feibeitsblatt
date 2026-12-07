// gap.test.mjs – Antwortart Lückentext: die reinen Funktionen aus index.html (Block GAP) und ihr Zusammenspiel mit dem Server
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIMITS, validateAnswerSpec, publicAnswer, teacherAnswer } from "../../worker/lib.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const block = (name) => { const i = html.indexOf("/* " + name + ":BEGIN"), j = html.indexOf("/* " + name + ":END */"); assert.ok(i > 0 && j > i, name); return html.slice(i, j); };
const G = new Function(block("GAP") + "\nreturn { GAP_LIMITS, gapClean, gapParse, gapSource, gapExtras, cleanGap, gapText, gapVals, gapFilled, gapPlace, gapPartsOf, gapReadable, GAP_HINT_FREE, GAP_HINT_BANK, GAP_BUILDER_HINT, GAP_MODE_TEXT };")();

test("gap: Block ohne Abhängigkeiten; Grenzen wie der Server", () => {
  assert.doesNotMatch(block("GAP"), /\$\(|\bS\.|\bh\(|document\.|api\(/);
  assert.deepEqual(G.GAP_LIMITS, { count: LIMITS.gapCount, text: LIMITS.gapText, word: LIMITS.gapWord, alts: LIMITS.gapAlts, extra: LIMITS.gapExtra });
});

test("gap: Schreibweise mit eckigen Klammern → Abschnitte und Lücken (weitere richtige Wörter mit „|“, nur ohne Vorgaben); zurück unverändert", () => {
  const r = G.gapParse("Die Hauptstadt von Frankreich ist [Paris|Lutetia| paris ].\nSie liegt an der [ Seine ].");
  assert.deepEqual(r, { parts: ["Die Hauptstadt von Frankreich ist ", ".\nSie liegt an der ", "."], gaps: [{ a: "Paris", alts: ["Lutetia"] }, { a: "Seine", alts: [] }] });
  assert.equal(G.gapSource(r), "Die Hauptstadt von Frankreich ist [Paris|Lutetia].\nSie liegt an der [Seine].");
  assert.deepEqual(G.gapParse(G.gapSource(r)), r);
  assert.deepEqual(G.gapParse("[a] und [b]"), { parts: ["", " und ", ""], gaps: [{ a: "a", alts: [] }, { a: "b", alts: [] }] });
  const err = (src, bank, re) => assert.match(G.gapParse(src, bank).error || "", re, src);
  err("Kein Wort fehlt.", false, /mindestens eine Lücke/);
  err("Ein [Wort", false, /^Lücke 1 ist nicht geschlossen/);
  err("Ein Wort]", false, /„\]“ steht ohne „\[“/);
  err("[a] und [b [c]]", false, /^In Lücke 2 steht eine weitere „\[“/);
  err("[a] und [ | ]", false, /^Lücke 2 ist leer/);
  err("[rot|blau]", true, /^Lücke 1: Mit Bausteinen gibt es je Lücke genau ein richtiges Wort/);
  err("[a|b|c|d|e|f|g]", false, /^Lücke 1: Höchstens 5 weitere richtige Wörter/);
  err("[" + "x".repeat(81) + "]", false, /^Lücke 1: Ein Wort ist zu lang \(höchstens 80 Zeichen\)/);
  err(Array(41).fill("[x]").join(" "), false, /zu viele Lücken \(41, höchstens 40\)/);
  err("y".repeat(4000) + " [x]", false, /zu lang \(höchstens 4\.000 Zeichen\)/);
  // das Ergebnis besteht die Prüfung des Servers (gleiche Form)
  const spec = { type: "gap", mode: "free", parts: r.parts, gaps: r.gaps.map((g) => (g.alts.length ? g : { a: g.a })) };
  assert.deepEqual(validateAnswerSpec(spec, 1), spec);
});

test("gap: Ablenker, Textform „Lücke n: Wort“ (leere Lücken fehlen), lesbare Form, Bausteine zuordnen", () => {
  assert.deepEqual(G.gapExtras("London, Rom;Rom\n  Berlin "), ["London", "Rom", "Berlin"]);
  assert.match(G.gapExtras(Array(21).fill(0).map((_, k) => "w" + k).join(",")).error, /Höchstens 20 Ablenker/);
  assert.equal(G.gapText(["Paris", "", " Sei|ne "]), "Lücke 1: Paris\nLücke 3: Sei/ne");
  assert.equal(G.gapText(["", ""]), "");
  assert.deepEqual(G.gapVals("Lücke 1: Paris\nLücke 3: Seine\nLücke 9: zu viel\nirgendwas", 3), ["Paris", "", "Seine"]);
  assert.deepEqual(G.gapVals(G.gapText(["a: b", "", "c"]), 3), ["a: b", "", "c"]);
  assert.equal(G.gapFilled(["Die ", " ist ", "."], "Lücke 2: rot"), "Die [___] ist [rot].");
  assert.equal(G.gapReadable(["A ", ""], "Lücke 1: x"), "A [x]");
  assert.equal(G.gapReadable(null, "Text"), "Text");
  assert.equal(G.gapReadable(["A ", ""], ""), "");
  // jeder Baustein höchstens einmal; doppelte Wörter sind zwei Bausteine; unbekannte Wörter bleiben leer
  assert.deepEqual(G.gapPlace(["die", "der", "die"], ["die", "die", "die", "das"]), [0, 2, -1, -1]);
  assert.deepEqual(G.gapPlace(["Rot", "blau"], ["rot", "", "BLAU"]), [0, -1, 1]);
  assert.deepEqual(G.gapPartsOf([{ type: "gap", parts: ["a", "b"] }, { type: "text" }, null]), [["a", "b"], null, null]);
});

test("gap: Daten vom Server bzw. aus der Sicherung (cleanGap) – Schüler:innen ohne Lösungen, Lehrkraft mit; kaputt → null", async () => {
  const stored = validateAnswerSpec({ type: "gap", mode: "bank", parts: ["A ", " B ", ""], gaps: [{ a: "rot" }, { a: "blau" }], extra: ["gelb"] }, 1);
  const pub = G.cleanGap(await publicAnswer(stored, "K7QM4X"), false);
  assert.deepEqual(pub, { type: "gap", mode: "bank", parts: ["A ", " B ", ""], bank: ["blau", "gelb", "rot"] });
  assert.deepEqual(G.cleanGap(teacherAnswer(stored), true), { type: "gap", mode: "bank", parts: ["A ", " B ", ""], gaps: [{ a: "rot", alts: [] }, { a: "blau", alts: [] }], extra: ["gelb"] });
  const free = validateAnswerSpec({ type: "gap", mode: "free", parts: ["x ", ""], gaps: [{ a: "y", alts: ["z"] }] }, 1);
  assert.deepEqual(G.cleanGap(await publicAnswer(free, "K7QM4X"), false), { type: "gap", mode: "free", parts: ["x ", ""] });
  assert.equal(G.cleanGap({ type: "gap", mode: "free", parts: ["nur Text"] }, false), null);
  assert.equal(G.cleanGap({ type: "gap", mode: "free", parts: ["a", "b"], gaps: [{ a: "" }] }, true), null);
  assert.equal(G.cleanGap({ type: "gap", mode: "free", parts: ["a", "b"], gaps: [] }, true), null);
  assert.equal(G.cleanGap(null), null);
});

test("gap: Texte für Schüler:innen und Lehrkraft (du- bzw. Sie-Form, keine Tippzeit-Wörter)", () => {
  for (const t of [G.GAP_HINT_FREE, G.GAP_HINT_BANK]) { assert.match(t, /\b(du|dein|deine|Tippe|Schreibe)\b/i); assert.doesNotMatch(t, /Tippzeit|misst|Messung/); }
  assert.match(G.GAP_BUILDER_HINT, /Schreiben Sie/);
  assert.match(G.GAP_HINT_FREE, /gleicher Bedeutung/);
  assert.match(G.GAP_MODE_TEXT.free, /gleicher Bedeutung/);
});

test("gap: im Skript – Lückentext ohne Tippzeiten, mit Einfügesperre, KI-Feedback auch ohne Auftrag (Checkliste wie der Server), Knopf je Aufgabe", () => {
  assert.match(html, /const NO_TYPING_KINDS = new Set\(\["map", "photo", "gap", "wippe"\]\);/);
  assert.match(html, /const TT_UNTYPED = \["map", "photo", "gap", "wippe"\];/);
  assert.match(html, /const NO_AI_KINDS = new Set\(\["map", "photo"\]\);/);
  assert.match(html, /textarea\.tcell:not\(\.measure\), input\.ginput"\)/);
  assert.match(html, /const ckWants = \(t\) => cleanAnswer\(t && t\.answer\)\.type === "gap" \|\|/);
  assert.match(html, /\(isText \|\| spec\.type === "table" \|\| spec\.type === "gap" \|\| spec\.type === "wippe"\) && S\.sheet\.aiTasks\.includes\(n\)/);
  assert.match(html, /else if \(spec\.type === "gap"\) ta = gapWidget\(i, spec, pe\);/);
  assert.match(html, /else if \(t\._kind === "gap" \|\| t\._kind === "wippe"\) \{ if \(t\.value !== text\) t\._apply\(text\); \}/);   // Live: ohne Neuaufbau
});
