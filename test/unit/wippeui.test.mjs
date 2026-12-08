// wippeui.test.mjs – Argumentationswippe im Browser (Wunsch der Lehrkraft vom 07.12.2026): Block WIPPE in index.html (Grenzen und feste Punkte wie
// der Server, Textform ↔ Argumente, Aufbau der Grafik, Bild ohne DOM, Texte, Infokasten „bewerten“, Bewertungsaufgabe, Waage) und die Stellen im
// Skript (Schreibbereich, Abgabe mit Bild, Lehrkraft, Checkliste, Lösungs-PDF, Notfall-PDF, Blatt-Editor). Server und KI prüft wippe.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIMITS, BOX_COLORS, validateSheetInput, validateChecklist, validateAnswerSpec, videosOut } from "../../worker/lib.js";
import { WIPPE_FIXED as SERVER_FIXED, WIPPE_MIN as SERVER_MIN, wippeArgs, wippeAiText, wippePrecheck } from "../../worker/ai.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const blk = (n) => { const a = html.indexOf("/* " + n + ":BEGIN"), b = html.indexOf("/* " + n + ":END */", a); assert.ok(a > 0 && b > a, n); return html.slice(a, b); };
const body = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); assert.ok(a > 0 && b > a, start); return html.slice(a, b); };
const W = new Function(blk("WIPPE") + "\nreturn { WIPPE_LIMITS, WIPPE_MIN, WIPPE_WEIGHTS, WIPPE_FIXED, wippeQ, wippeArgClean, wippeLine, wippeText, wippeItems, wippeSum, wippeTilt, wippeCounts, " +
  "wippeTiltText, wippeCountText, wippeW, WIPPE_GEO, wippeLayout, wippeImageSize, wippeDraw, WIPPE_TEXT, wippeFileName, WIPPE_TASK_TEXT, WIPPE_JUDGE_TEXT, WIPPE_JUDGE_POINTS, " +
  "WIPPE_JUDGE_SOL, WIPPE_JUDGE_VIDEO, WIPPE_BOX, WIPPE_BOX_TITLE, WAAGE_SVG, WAAGE_ALT, WIPPE_SPEC_TEXT, WIPPE_ANALOG_COLS, WIPPE_ANALOG_ROWS, WIPPE_ANALOG_HINT };")();
const NO_TT = /Tippzeit|misst|Messung|gemessen|Zeitmess|Schreibprozess|widersprech|Widerspruch|Schalter|Haken/i;
const Q = "Ist das Bundesverfassungsgericht zu mächtig?";

test("Block WIPPE: nur reine Funktionen – kein $, S, h, document, window oder api", () => {
  const code = blk("WIPPE").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  for (const re of [/\$\(/, /\bS\./, /\bh\(/, /\bdocument\b/, /\bapi\(/, /\bwindow\b/]) assert.equal(re.test(code), false, String(re));
});

test("Grenzen, Mindestzahl und feste Punkte wie der Server", () => {
  assert.deepEqual(W.WIPPE_LIMITS, { question: LIMITS.wippeQuestion, args: LIMITS.wippeArgs, arg: LIMITS.wippeArg, tasks: LIMITS.wippeTasks, ownPoints: LIMITS.wippeCheckPoints });
  assert.equal(W.WIPPE_MIN, SERVER_MIN);
  assert.deepEqual(W.WIPPE_FIXED, SERVER_FIXED);
  assert.deepEqual(W.WIPPE_WEIGHTS, [3, 2, 1, -1, -2, -3]);
  assert.equal(W.wippeQ("  Ist das\n Bundesverfassungsgericht   zu mächtig? "), Q);
  assert.equal(W.wippeQ("x".repeat(500)).length, LIMITS.wippeQuestion);
  assert.equal(W.wippeQ(5), "");
});

test("Textform: Zeilen „Pro (+2): …“ / „Contra (−1): …“ – hin und zurück, und der Server liest dasselbe (die KI ohne Gewichte)", () => {
  assert.deepEqual(W.wippeArgClean("  Es  kann\nGesetze kippen. "), { t: "Es kann Gesetze kippen." });
  assert.deepEqual(W.wippeArgClean("  "), { error: "empty" });
  assert.deepEqual(W.wippeArgClean("x".repeat(LIMITS.wippeArg + 1)), { error: "too_long" });
  const items = [{ t: "Es kann Gesetze kippen.", w: 3 }, { t: "Es ist legitimiert.", w: -2 }, { t: "Es schützt: die Grundrechte.", w: -1 }, { t: "Es ist gebunden.", w: 1 }];
  const text = W.wippeText(items);
  assert.equal(text, "Pro (+3): Es kann Gesetze kippen.\nContra (−2): Es ist legitimiert.\nContra (−1): Es schützt: die Grundrechte.\nPro (+1): Es ist gebunden.");
  assert.deepEqual(W.wippeItems(text), items);
  assert.deepEqual(wippeArgs(text).map((a) => ({ t: a.t, w: a.w })), items);
  assert.equal(wippeAiText(text), "Pro: Es kann Gesetze kippen.\nContra: Es ist legitimiert.\nContra: Es schützt: die Grundrechte.\nPro: Es ist gebunden.");
  assert.deepEqual(wippePrecheck(text), [true, true]);
  // fremde Zeilen: falsches Vorzeichen, Gewicht 4, kein Argument → weg; „-“ statt „−“ geht
  assert.deepEqual(W.wippeItems("Pro (-1): falsch\nContra (+2): falsch\nPro (+4): zu schwer\nPro (+1):    \nContra (-3): geht\nunsinn"), [{ t: "geht", w: -3 }]);
  assert.equal(W.wippeItems(Array.from({ length: 40 }, (_, k) => "Pro (+1): A" + k).join("\n")).length, LIMITS.wippeArgs);
  assert.equal(W.wippeText([]), "");
  assert.deepEqual(W.wippeItems(""), []);
  // die längste Textform passt in eine Antwort
  const longest = W.wippeText(Array.from({ length: LIMITS.wippeArgs }, () => ({ t: "x".repeat(LIMITS.wippeArg), w: -3 })));
  assert.ok(longest.length <= LIMITS.answer, String(longest.length));
});

test("Summe, Neigung und Sätze dazu", () => {
  const it = [{ t: "a", w: 3 }, { t: "b", w: -2 }];
  assert.equal(W.wippeSum(it), 1);
  assert.equal(W.wippeTilt(it), "pro");
  assert.equal(W.wippeTilt([{ t: "a", w: -1 }]), "contra");
  assert.equal(W.wippeTilt([]), "even");
  assert.equal(W.wippeTiltText("pro", 1), "Die Wippe neigt sich zur Pro-Seite (Überhang +1).");
  assert.equal(W.wippeTiltText("contra", -4), "Die Wippe neigt sich zur Contra-Seite (Überhang −4).");
  assert.equal(W.wippeTiltText("even", 0), "Die Wippe ist ausgeglichen.");
  assert.equal(W.wippeCountText(it), "Pro: 1 Argument · Contra: 1 Argument");
  assert.equal(W.wippeCountText([...it, { t: "c", w: 1 }]), "Pro: 2 Argumente · Contra: 1 Argument");
});

test("Aufbau wie in Unterricks: ±3 außen, ±1 am Drehpunkt, Höhe |w|-mal, Stapel je Zone, Text passt, Neigung", () => {
  const G = W.WIPPE_GEO, items = [{ t: "Ein ziemlich langes Argument mit vielen Wörtern, das trotzdem ganz in seinen Baustein passen muss.", w: 3 },
    { t: "kurz", w: 1 }, { t: "noch eins", w: 1 }, { t: "Contra", w: -2 }, { t: "Donaudampfschifffahrtsgesellschaftskapitän", w: -1 }];
  const L = W.wippeLayout(items);
  assert.equal(L.tilt, "pro"); assert.equal(L.sum, 2); assert.equal(L.angle, -G.TILT_DEG);
  const zw = (G.BEAM_X1 - G.BEAM_X0) / 6;
  const zone = (b) => Math.round((b.x - G.BEAM_X0 - G.GAP / 2) / zw);
  assert.deepEqual(L.blocks.map(zone), [0, 2, 2, 4, 3]);
  assert.deepEqual(L.blocks.map((b) => b.height), [192, 64, 64, 128, 64]);
  assert.ok(L.blocks[2].y < L.blocks[1].y, "zweiter Baustein derselben Zone liegt darüber");
  for (const b of L.blocks) {
    assert.ok(b.size >= G.FONT_MIN && b.size <= G.FONT_MAX);
    assert.ok(b.lines.length * b.size * G.LINE <= b.height - 2 * G.PAD + 1e-9 || b.size === G.FONT_MIN, b.t);
    assert.equal(b.lines.join(" ").replace(/\s+/g, ""), b.t.replace(/\s+/g, ""), "nichts abgeschnitten");
    assert.ok(b.y + b.height <= L.beamY);
  }
  assert.equal(W.wippeLayout([]).tilt, "even");
  assert.equal(W.wippeLayout([]).angle, 0);
});

test("Bild ohne DOM: wippeDraw zeichnet Überschrift, Urteilsfrage, Bausteine und die Neigung auf einen Kontext", () => {
  const calls = [], texts = [];
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => { calls.push(k); if (k === "fillText") texts.push(a[0]); }), set: (o, k, v) => { o[k] = v; return true; } });
  const items = [{ t: "Es kann Gesetze kippen.", w: 2 }, { t: "Legitimiert.", w: -1 }];
  const measure = (t, fs) => String(t).length * fs * 0.55;
  const r = W.wippeDraw(ctx, items, Q, measure);
  const sz = W.wippeImageSize(items, Q, measure);
  assert.deepEqual(r, { width: sz.width, height: sz.height });
  assert.ok(texts.includes("Argumentationswippe"));
  assert.ok(texts.includes(Q));
  assert.ok(texts.includes("Pro-Argumente") && texts.includes("Contra-Argumente"));
  assert.ok(texts.includes("Die Wippe neigt sich zur Pro-Seite (Überhang +1)."));
  assert.ok(calls.includes("rotate"));
});

test("Texte für Schüler:innen: du-Form, keine Wörter zur Tippzeit-Messung; Dateiname nur ASCII", () => {
  for (const [k, v] of Object.entries(W.WIPPE_TEXT)) {
    const s = typeof v === "function" ? v({ t: "Argument", w: 2 }) : v;
    assert.equal(NO_TT.test(String(s)), false, k);
  }
  assert.equal(W.WIPPE_TEXT.weightOpt(3), "+3 (Pro, sehr stark)");
  assert.equal(W.WIPPE_TEXT.weightOpt(-1), "−1 (Contra, schwach)");
  assert.equal(W.wippeFileName(Q), "Argumentationswippe-Ist-das-Bundesverfassungsgericht-zu-machtig.png");
  assert.equal(W.wippeFileName(""), "Argumentationswippe.png");
  assert.equal(NO_TT.test(W.WIPPE_TASK_TEXT(Q) + W.WIPPE_JUDGE_TEXT(Q) + W.WIPPE_ANALOG_HINT + W.WIPPE_ANALOG_COLS.join(" ")), false);
});

test("Wippe und Bewertung, wie der Blatt-Editor sie anlegt: der Server nimmt sie an (Infokasten blau, Vorschläge, Grenzen)", () => {
  const q = "x".repeat(LIMITS.wippeQuestion);
  assert.ok(W.WIPPE_TASK_TEXT(q).length <= LIMITS.taskText);
  assert.ok(W.WIPPE_JUDGE_TEXT(q).length <= LIMITS.taskText);
  assert.ok(W.WIPPE_JUDGE_POINTS.length <= 8);
  assert.ok(W.WIPPE_JUDGE_POINTS.every((p) => p.length <= LIMITS.checkPoint));
  assert.ok(BOX_COLORS.includes(W.WIPPE_BOX.color));
  assert.ok(W.WIPPE_BOX_TITLE.length <= LIMITS.boxTitle);
  const r = validateSheetInput({ title: "Wippe", tasks: [
    { text: W.WIPPE_TASK_TEXT(Q), solution: "", answer: { type: "wippe", q: Q } },
    { text: W.WIPPE_JUDGE_TEXT(Q), solution: W.WIPPE_JUDGE_SOL, before: [W.WIPPE_BOX], videos: [{ ...W.WIPPE_JUDGE_VIDEO }] }] });
  assert.deepEqual(r.tasks[0].answer, { type: "wippe", q: Q });
  assert.equal(r.tasks[1].before.length, 1);
  assert.equal(r.tasks[1].before[0].title, W.WIPPE_BOX_TITLE);
  assert.equal(r.tasks[1].before[0].color, "blue");
  assert.deepEqual(r.tasks[1].before[0].body, W.WIPPE_BOX.body, "der Infokasten bleibt, wie er ist");
  assert.equal(r.tasks[1].solution, W.WIPPE_JUDGE_SOL);
  // Video der Lehrkraft zum Operator „bewerten“ (08.12.2026): Kennung und Titel wie auf YouTube, der Server nimmt es unverändert an
  assert.deepEqual(W.WIPPE_JUDGE_VIDEO, { id: "ET63ODfFmPo", title: "Operatoren in der Sekundarstufe II: Bewerten" });
  assert.ok(Object.isFrozen(W.WIPPE_JUDGE_VIDEO));
  assert.deepEqual(r.tasks[1].videos, [{ id: "ET63ODfFmPo", title: "Operatoren in der Sekundarstufe II: Bewerten" }]);
  assert.deepEqual(videosOut(r.tasks[1].videos), r.tasks[1].videos);
  assert.equal(r.tasks[0].videos, undefined, "die Wippe selbst bekommt kein Video");
  assert.equal(NO_TT.test(W.WIPPE_JUDGE_VIDEO.title), false);
  // Inhalt des Infokastens: Operator „bewerten“ nach Hessen, Aufbau, Sach- und Werturteil, Unterschied zu „beurteilen“
  const boxText = W.WIPPE_BOX.body.map((p) => p.map((r) => r.t).join("")).join("\n");
  for (const s of ["Operatorenliste des Landes Hessen", "zusätzlich deine eigenen Maßstäbe begründet darlegen", "1. Einleitung", "4. Sachurteil", "5. Werturteil", "6. Fazit",
    "Ein Sachurteil stützt sich", "Ein Werturteil stützt sich", "Hieße der Operator „beurteilen“"]) assert.ok(boxText.includes(s), s);
  assert.equal(NO_TT.test(boxText), false);
  // Checkliste der Bewertung: die Vorschläge sind gültige Punkte
  assert.deepEqual(validateChecklist({ tasks: [{ n: 1, points: [] }, { n: 2, points: W.WIPPE_JUDGE_POINTS }] }, 2, new Set([1])).tasks[1].points, W.WIPPE_JUDGE_POINTS);
  assert.deepEqual(validateAnswerSpec({ type: "wippe", q: W.wippeQ(Q) }, 1), { type: "wippe", q: Q });
});

test("Waage: eine eigene, einfache SVG-Zeichnung ohne Skript und ohne fremde Adressen; Beschreibung für Screenreader", () => {
  assert.ok(W.WAAGE_SVG.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(W.WAAGE_SVG.endsWith("</svg>"));
  assert.equal(/<script|href|url\(|on[a-z]+=|<image|<foreignObject/i.test(W.WAAGE_SVG), false);
  assert.ok(W.WAAGE_ALT.length <= LIMITS.imageAlt);
});

test("Stellen im Skript: Schreibbereich, Abgabe mit Bild, Lehrkraft, Checkliste, Lösungs-PDF, Notfall-PDF, Blatt-Editor, Live", () => {
  assert.ok(/else if \(spec\.type === "wippe"\) ta = wippeWidget\(i, spec, pe\);/.test(body("function buildTasks()", "putBoxes(S.sheet.tasks.length);")));
  assert.ok(/const NO_TYPING_KINDS = new Set\(\["map", "photo", "gap", "wippe"\]\);/.test(html), "keine Tippzeiten");
  assert.ok(/const TT_UNTYPED = \["map", "photo", "gap", "wippe"\];/.test(html));
  assert.equal(/"wippe"/.test(body("const NO_AI_KINDS = ", "\n")), false, "die Wippe hat KI-Feedback");
  // Abgabe: das Bild aus genau den abgegebenen Texten, photo + wippe:true; zu groß → ohne Bilder (Textform bleibt)
  const sub = body("async function submitAll(", "\n}\n");
  assert.ok(sub.includes("const wimg = await wippeImagesOf(now.texts);"));
  assert.ok(sub.includes("wimg[i] ? { photo: wimg[i], wippe: true } : null"));
  const seal = body("async function sealPayload(", "\n}\n");
  assert.ok(seal.includes("sheetPhotoCount(S.sheet) || sheetWippeCount(S.sheet) ? PHOTO_ENV_MAX : TT_ENV_MAX"));
  assert.ok(seal.indexOf("dropWippeImages(payload)") > seal.indexOf("escTrim(payload.escape)"), "erst Tippzeiten und Escape-Einzelheiten, dann die Bilder");
  assert.ok(body("async function sendSealed(", "\n}\n").includes("if (big && dropWippeImages(payload)) continue;"));
  // Lehrkraft und Live
  assert.ok(html.includes('a.wippe === true ? { wippe: true } : null'), "loadSubs übernimmt nur true");
  assert.ok(html.includes('spec.type === "wippe" && a && a.photo && a.wippe ? photoDetailDom(s, a.photo, i + 1, "wippe") : null'));
  assert.ok(html.includes('else if (t._kind === "gap" || t._kind === "wippe") { if (t.value !== text) t._apply(text); }'), "liveApply");
  // Checkliste: eigene Punkte hinter den festen (höchstens fünf), keine Musterlösung
  assert.ok(html.includes('const ckEditable = (t) => ["text", "table", "photo", "wippe"].includes('));
  assert.ok(html.includes('const soEditable = (t) => !["gap", "map", "wippe"].includes('));
  const sol = body("async function makeSolutionsPdf(", "const hasAi =");
  assert.ok(sol.includes('const pts = kind === "wippe" ? (failed ? [] : WIPPE_FIXED.concat(own.slice(0, WIPPE_LIMITS.ownPoints))) : own;'));
  assert.ok(sol.includes('const model = !sol || kind === "wippe" ? ""'));
  assert.ok(html.includes('else if (spec.type === "wippe") analogWippe(spec);'));
  // öffentliche Checkliste (QR-Code): feste Punkte davor
  assert.ok(body("function renderChecklist(", "CHK.sig = checkSig(tasks);").includes("t && t.wippe === true ? WIPPE_FIXED : []"));
  // Blatt-Editor: Antwortart, Urteilsfrage, das Paar
  assert.ok(html.includes('h("option", { value: "wippe", text: "Argumentationswippe" })'));
  assert.ok(html.includes('id="b-add-wippe"'));
  const go = body('$("b-wippe-go").addEventListener("click"', "\n});\n");
  assert.ok(go.includes("addRow(WIPPE_TASK_TEXT(q), \"\", [], [], [], { type: \"wippe\", q });"));
  assert.ok(go.indexOf("addBoxRow(WIPPE_BOX)") < go.indexOf("addRow(WIPPE_JUDGE_TEXT(q), WIPPE_JUDGE_SOL"), "Infokasten vor der Bewertung");
  assert.ok(go.includes("addRow(WIPPE_JUDGE_TEXT(q), WIPPE_JUDGE_SOL, img ? [img] : [], undefined, undefined, undefined, undefined, [{ ...WIPPE_JUDGE_VIDEO }]);"),
    "Bewertungsaufgabe mit dem Video (eine Kopie – entfernbar wie jedes Video)");
});
