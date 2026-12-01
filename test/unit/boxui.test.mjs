// boxui.test.mjs – Infokästen vor und hinter Aufgaben im Browser (Wunsch der Lehrkraft vom 01.12.2026): Block BOX in index.html (Grenzen und
// Farben wie der Server, fremde Daten, Lücken ↔ before/after, Zeilen des Blatt-Editors), CSS-Töne = PDF-Töne, die Zwischenstand-PDF mit einer
// farbigen Fläche und die Stellen im Skript (Schreibbereich, Blatt-Editor, Lehrkraft-Ansicht, Vorlage, Sicherung, PDFs, Live-Gruppenarbeit).
// Server und KI prüft test/unit/boxes.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { LIMITS, BOX_COLORS as SERVER_COLORS, validateSheetInput, taskBoxes } from "../../worker/lib.js";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const blk = (n) => { const a = html.indexOf("/* " + n + ":BEGIN"), b = html.indexOf("/* " + n + ":END */", a); assert.ok(a > 0 && b > a, n); return html.slice(a, b); };
const body = (start, end) => { const a = html.indexOf(start), b = html.indexOf(end, a); assert.ok(a > 0 && b > a, start); return html.slice(a, b); };
// eine Deklaration ab ihrer ersten Zeile bis zur nächsten Zeile in Spalte 0 (wie scripts/fbanalog-sync.mjs in Unterricks)
const decl = (start) => {
  const L = html.slice(html.indexOf(start)).split("\n"), out = [L[0]];
  for (const l of L.slice(1)) { if (/^\s/.test(l) || l === "") { out.push(l); continue; } if (/^[}\])]/.test(l)) out.push(l); break; }
  return out.join("\n");
};
const MAT = [decl("const MAT_LIMITS = "), decl("function cleanHref("), decl("function cleanMaterial(")].join("\n");
const B = new Function(MAT + "\n" + blk("BOX") + "\nreturn { cleanMaterial, BOX_LIMITS, BOX_COLORS, BOX_COLOR_IDS, BOX_DEFAULT_COLOR, BOX_PDF_RGB, cleanBox, cleanBoxes, boxGaps, boxGapList, boxCount, boxOut, boxFields, boxWhere, boxRows, boxPlain, boxColorName };")();
const cm = B.cleanMaterial;

test("Block BOX: nur reine Funktionen – kein $, S, h, document oder api", () => {
  const code = blk("BOX").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  for (const re of [/\$\(/, /\bS\./, /\bh\(/, /\bdocument\b/, /\bapi\(/, /\bwindow\b/, /\bcleanMaterial\(/]) assert.equal(re.test(code), false, String(re));
});

test("Infokästen: Grenzen und Farben wie der Server; deutsche Namen, Vorgabe „wie die Aufgaben“", () => {
  assert.deepEqual(B.BOX_LIMITS, { perSheet: LIMITS.boxes, title: LIMITS.boxTitle, text: LIMITS.boxText });
  assert.deepEqual(B.BOX_COLOR_IDS, SERVER_COLORS);
  assert.deepEqual(B.BOX_COLORS.map((c) => c[1]), ["Rot", "Orange", "Gelb", "Grün", "Blau"]);
  assert.equal(B.BOX_DEFAULT_COLOR, "Wie die Aufgaben (Vorgabe)");
  assert.equal(B.boxColorName("green"), "Grün");
  assert.equal(B.boxColorName("pink"), "");
});

test("Infokästen: die Töne im CSS (zart, Text darauf gut lesbar) sind dieselben wie in den PDF-Dateien", () => {
  const hex = (name) => { const m = html.match(new RegExp("--" + name + ":#([0-9a-f]{6})")); assert.ok(m, name); return [0, 2, 4].map((k) => parseInt(m[1].slice(k, k + 2), 16) / 255); };
  const lum = (c) => { const l = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const ink = lum(hex("ink"));
  for (const [id, css] of [["", "task-bg"], ...SERVER_COLORS.map((c) => [c, "box-" + c])]) {
    const c = hex(css);
    c.forEach((v, k) => assert.ok(Math.abs(v - B.BOX_PDF_RGB[id][k]) < 0.002, css + " " + k));
    assert.ok(lum(c) > 0.75, css + " ist eine helle, zarte Fläche");
    assert.ok((lum(c) + 0.05) / (ink + 0.05) >= 12, css + ": Text darauf mit hohem Kontrast");
    if (id) assert.match(html, new RegExp("\\.tbox-" + id + "\\{--tbox-bg:var\\(--box-" + id + "\\)\\}"));
  }
  assert.match(html, /\.tbox\{padding:16px 20px; background:var\(--tbox-bg, var\(--task-bg\)\); border-radius:12px\}/, "ohne Farbe dieselbe Fläche wie eine Aufgabe");
  assert.match(html, /\.tbox-title\{[^}]*font-size:1\.32em;[^}]*font-weight:700/, "Titel größer und fett");
  assert.match(html, /\.tbox-text\{[^}]*font-size:16px;[^}]*font-weight:400/, "Text kleiner und nicht fett");
});

test("cleanBox: fremde Daten – Titel einzeilig und gekappt, Text wie das Material (nur http/https), Farbe nur aus der Liste; leer → null", () => {
  assert.equal(B.cleanBox(null, cm), null);
  assert.equal(B.cleanBox("Titel", cm), null);
  assert.equal(B.cleanBox([], cm), null);
  assert.equal(B.cleanBox({ title: "  ", body: [[{ t: "" }]] }, cm), null);
  assert.deepEqual(B.cleanBox({ body: [[], [{ t: "a" }], [], [{ t: "b" }], [], []] }, cm).body, [[{ t: "a", f: "", h: "" }], [], [{ t: "b", f: "", h: "" }]], "leere Absätze nur am Rand weg");
  assert.deepEqual(B.cleanBox({ title: " Teil\nA\u202e\u0007 ", color: "blue", extra: 1 }, cm), { title: "Teil A", body: [], color: "blue" });
  assert.equal(B.cleanBox({ title: "x".repeat(500) }, cm).title.length, 120);
  assert.equal(B.cleanBox({ title: "a" + "😀".repeat(80) }, cm).title.length <= 120, true);
  assert.equal(/[\uD800-\uDBFF]$/.test(B.cleanBox({ title: "a" + "😀".repeat(80) }, cm).title), false, "kein halbes Ersatzzeichen-Paar");
  assert.equal(B.cleanBox({ title: 5, body: [[{ t: "x" }]] }, cm).title, "");
  assert.equal(B.cleanBox({ title: "T", color: "pink" }, cm).color, "");
  assert.deepEqual(B.cleanBox({ body: [[{ t: "Lies ", f: "bx" }, { t: "hier", h: "javascript:alert(1)" }, { t: "dort", h: "https://example.org/a" }]] }, cm).body,
    [[{ t: "Lies ", f: "b", h: "" }, { t: "hier", f: "", h: "" }, { t: "dort", f: "", h: "https://example.org/a" }]]);
  assert.equal(B.cleanBoxes(Array.from({ length: 30 }, () => ({ title: "x" })), cm).length, 20);
  assert.deepEqual(B.cleanBoxes("x", cm), []);
});

test("boxGaps: before je Aufgabe, after der letzten am Ende; ein after davor gehört in die Lücke danach; insgesamt höchstens 20", () => {
  const g = B.boxGaps([{ before: [{ title: "a" }] }, { after: [{ title: "b" }] }, null, { before: [{ title: "c" }, { title: "" }], after: [{ title: "d", color: "red" }] }], cm);
  assert.equal(g.length, 5);
  assert.deepEqual(g.map((x) => x.map((b) => b.title)), [["a"], [], ["b"], ["c"], ["d"]]);
  assert.equal(g[4][0].color, "red");
  assert.equal(B.boxCount(g), 4);
  assert.deepEqual(B.boxGaps(null, cm), [[]]);
  const many = B.boxGaps([{ before: Array.from({ length: 15 }, (_, i) => ({ title: "v" + i })) }, { before: Array.from({ length: 15 }, (_, i) => ({ title: "w" + i })) }], cm);
  assert.equal(B.boxCount(many), 20);
  assert.equal(many[1].length, 5);
  assert.equal(B.boxWhere(0, 3), "vor Aufgabe 1");
  assert.equal(B.boxWhere(3, 3), "nach der letzten Aufgabe");
  assert.equal(B.boxPlain({ title: "T", body: [[{ t: "a" }, { t: "b" }], [], [{ t: "c" }]] }), "T\nab\nc");
});

test("Hin und zurück: Lücken → before/after → Server (validateSheetInput, taskBoxes) → Lücken – unverändert, Läufe in der Form des Servers", () => {
  const gaps = [[{ title: "Einstieg", body: [[{ t: "Lies ", f: "", h: "" }, { t: "M1", f: "b", h: "https://example.org/m1" }]], color: "" }], [],
    [{ title: "", body: [[{ t: "Zwischen B und C", f: "i", h: "" }], [{ t: "zweiter Absatz", f: "", h: "" }]], color: "yellow" }],
    [{ title: "Geschafft!", body: [], color: "green" }, { title: "Noch eins", body: [], color: "blue" }]];
  const n = 3, tasks = Array.from({ length: n }, (_, i) => Object.assign({ text: "Aufgabe " + (i + 1) }, B.boxFields(gaps, i, n)));
  assert.deepEqual(tasks[0].before, [{ title: "Einstieg", body: [[{ t: "Lies " }, { t: "M1", f: "b", h: "https://example.org/m1" }]] }], "nur gefüllte Felder, Läufe ohne leere f/h");
  assert.equal("after" in tasks[0], false);
  assert.equal("before" in tasks[1], false);
  assert.equal(tasks[2].after.length, 2);
  const stored = validateSheetInput({ title: "T", tasks }).tasks;
  const back = B.boxGaps(stored.map((t, i) => taskBoxes(t, i === n - 1)), cm);
  assert.deepEqual(back, gaps.map((g) => g.map((b) => B.cleanBox(b, cm))));
  assert.deepEqual(B.boxOut({ title: "", body: [], color: "" }), {});
});

test("boxRows (Vorlage, Import): Infokästen vor ihrer Aufgaben-Zeile, die letzten am Ende; boxGapList (Live): genau n + 1 Lücken", () => {
  const r = B.boxRows([{ text: "A" }, { text: "B" }], [[{ title: "x" }], [], [{ title: "y" }, { title: "z" }]]);
  assert.deepEqual(r.map((x) => (x.box ? "box:" + x.box.title : x.text)), ["box:x", "A", "B", "box:y", "box:z"]);
  assert.deepEqual(B.boxRows([{ text: "A" }], null).map((x) => x.text), ["A"]);
  const g = B.boxGapList([[{ title: "a" }], "x", [{ title: "b" }, null], [{ title: "zu weit" }]], 2, cm);
  assert.deepEqual(g.map((x) => x.map((b) => b.title)), [["a"], [], ["b"]]);
  assert.equal(B.boxCount(B.boxGapList(Array.from({ length: 3 }, () => Array.from({ length: 9 }, () => ({ title: "t" }))), 2, cm)), 20);
  assert.deepEqual(B.boxGapList(null, 1, cm), [[], []]);
});

/* Zwischenstand-PDF mit Infokästen: makeDraftPdf aus index.html (wie in draftcode.test.mjs) samt Block BOX und materialPlain */
const PDF = new Function(`
const te = new TextEncoder();
const pad2 = (n) => String(n).padStart(2, "0");
${body("function toDate(v) {", "/* ---------- Geburtstag ohne Jahr")}
function fmtCode(c) { c = String(c || ""); return c.length === 6 ? c.slice(0, 3) + "-" + c.slice(3) : c; }
const isGroup = (p) => !!(p && Array.isArray(p.gruppe));
const personLabel = (p) => (isGroup(p) ? p.gruppe.join(", ") + " · Klasse " + p.klasse : p.vorname + " · " + p.nachname + " · Klasse " + p.klasse);
const PUBLIC_URL = "https://feibeitsblatt.janrickmer.de/", FB_NOT_DONE = "Anfrage nicht abgeschlossen";
${MAT}
${decl("const materialPlain = ")}
${blk("DRAFTCODE")}${blk("FBTASK")}${blk("PHOTO")}${blk("GAP")}${blk("BOX")}
${body("function normFb(r) {", "\n}\n")}
}
${body("function pdfPager() {", "\n}\n")}
}
${body("const PDF_W_REG = ", "/* PDF-Leser (Zwischenstand")}
return { makeDraftPdf, pdfPager };`)();

test("Zwischenstand-PDF: Infokästen als Fläche in ihrer Farbe vor den Aufgaben und nach der letzten – Titel fett, Text mit Link-Adresse", () => {
  const gaps = [[{ title: "Einstieg", body: [[{ t: "Lies ", f: "", h: "" }, { t: "M1", f: "b", h: "https://example.org/m1" }]], color: "blue" }], [], [{ title: "Geschafft!", body: [], color: "" }]];
  const d = { kind: "feibeitsblatt-draft", v: 1, t: Date.UTC(2026, 11, 1, 9), code: "ABC234", sheetTitle: "Test", person: { vorname: "Max", nachname: "Mu", geburtsdatum: "--05-03", klasse: "8b" },
    answers: ["eins", "zwei"], first: null, feedback: null };
  const u = PDF.makeDraftPdf(d, false, "", false, null, { tasks: ["Erkläre A.", "Erkläre B."], kinds: ["text", "text"], boxes: gaps });
  const s = Buffer.from(u).toString("latin1");
  const page2 = s.slice(s.indexOf("11 0 obj"), s.indexOf("endstream", s.indexOf("12 0 obj")));
  assert.match(page2, /0\.886 0\.929 0\.973 rg [\d.]+ [\d.]+ [\d.]+ [\d.]+ re f/, "blaue Fläche");
  assert.match(page2, /0\.965 0\.945 0\.902 rg [\d.]+ [\d.]+ [\d.]+ [\d.]+ re f/, "ohne Farbe: die Fläche der Aufgaben");
  const at = (t) => page2.indexOf(t);
  assert.ok(at("/F2 13.5 Tf") > 0 && at("(Einstieg)") > 0 && at("(Einstieg)") < at("(Aufgabe 1)"), "Titel fett vor Aufgabe 1");
  assert.ok(at("(Lies M1 \\(https://example.org/m1\\))") > at("(Einstieg)"), "Text mit Link-Adresse");
  assert.ok(at("(Geschafft!)") > at("(Aufgabe 2)"), "nach der letzten Aufgabe");
  // ohne Infokästen: keine Fläche
  const plain = Buffer.from(PDF.makeDraftPdf(d, false, "", false, null, { tasks: ["Erkläre A.", "Erkläre B."], kinds: ["text", "text"] })).toString("latin1");
  assert.equal(/re f\n/.test(plain.slice(plain.indexOf("11 0 obj"))), false);
});

test("pg.panel: große Infokästen werden an Seitenenden geteilt (je Seite ein Stück Fläche), kleine bleiben zusammen", () => {
  const pg = PDF.pdfPager();
  pg.y = 740;   // fast unten
  pg.panel([{ str: "Kurz", size: 13.5, bold: true }, { str: "Text", size: 10.5 }], { fill: "1 0 0" });
  assert.equal(pg.pages.length, 2, "kleiner Infokasten: ganz auf der nächsten Seite");
  assert.equal(pg.pages[0].filter((o) => / re f$/.test(o)).length, 0);
  const pg2 = PDF.pdfPager();
  pg2.y = 400;
  pg2.panel(Array.from({ length: 80 }, (_, i) => ({ str: "Zeile " + i, size: 10.5 })), { fill: "1 0 0" });
  assert.equal(pg2.pages.length, 3);
  pg2.pages.forEach((p, k) => assert.equal(p.filter((o) => / re f$/.test(o)).length, 1, "Seite " + (k + 1)));
  const pg3 = PDF.pdfPager();
  pg3.y = 300;
  pg3.panel([{ str: "Mittel", size: 13.5, bold: true }, ...Array.from({ length: 8 }, (_, i) => ({ str: "Zeile " + i, size: 10.5 }))], { fill: "0 1 0" });
  assert.equal(pg3.pages.length, 1, "passt: bleibt auf der Seite");
  const lines = pg2.pages.flat().filter((o) => /\(Zeile \d+\) Tj/.test(o));
  assert.equal(lines.length, 80, "keine Zeile geht verloren");
  pg2.pages.forEach((p) => p.filter((o) => / Td /.test(o)).forEach((o) => { const y = Number(o.match(/ ([\d.]+) Td /)[1]); assert.ok(y > 60 && y < 841.89 - 64, "im Satzspiegel"); }));
});

test("Stellen im Skript: Schreibbereich, Blatt-Editor, Lehrkraft-Ansicht, Vorlage, Sicherung, PDFs, Live-Gruppenarbeit", () => {
  // Schüler:innen: fetchSheet → S.sheet.boxes; buildTasks setzt sie vor jede Aufgabe und hinter die letzte (h2, Fläche je Farbe)
  assert.ok(html.includes("boxes: boxGaps(sh.tasks, cleanMaterial),"));
  const bt = body("function buildTasks() {", "\n}\n");
  assert.ok(bt.indexOf("putBoxes(i);") < bt.indexOf('const n = i + 1, spec'));
  assert.ok(bt.trimEnd().endsWith("putBoxes(S.sheet.tasks.length);"));
  const bd = body("function boxDom(", "\n}\n");
  assert.ok(bd.includes('h(tag || "h2", { class: "tbox-title"'));
  assert.ok(bd.includes('materialDom(b.body, { links: true })'));
  assert.ok(bd.includes('"tbox" + (b.color ? " tbox-" + b.color : "")'));
  assert.equal(/innerHTML/.test(bd), false);
  // Blatt-Editor: Zeilen mit tr._box, Nummern nur für Aufgaben, ↑/↓ in der ganzen Liste, höchstens 20, Stelle per Auswahl
  assert.ok(html.includes('<button type="button" class="btn ghost small" id="b-add-box" aria-describedby="b-add-box-hint">+ Infokasten hinzufügen</button>'));
  assert.ok(html.includes("const renumberOf = (tr) => taskRowsOf().indexOf(tr) + 1 || taskRowsOf().length + 1;"));
  assert.ok(html.includes('$("b-add-box").disabled = all.length - rows.length >= BOX_LIMITS.perSheet;'));
  const add = body("function addBoxRow(b) {", "\n}\n");
  for (const x of ['maxlength: String(BOX_LIMITS.title)', 'cls: "bbox-edit"', 'h("legend", { text: "Hintergrund" })', '[["", BOX_DEFAULT_COLOR]].concat(BOX_COLORS)', 'class: "c12", colspan: "2"', "tr._box = "])
    assert.ok(add.includes(x), x);
  const gen = body('$("b-gen").addEventListener("click"', "\n});\n");
  assert.ok(gen.includes("if (tr._box) {"));
  assert.ok(gen.includes("if (pending.length) { task.before = pending; pending = []; }"));
  assert.ok(gen.includes("if (pending.length && tasks.length) tasks[tasks.length - 1].after = pending;"));
  assert.ok(gen.includes('fmtLimitError(body, BOX_LIMITS.text, "Der Text", "im Text")'));
  assert.ok(gen.includes("r.boxCount >= boxCountSent"), "ein älterer Server, der die Infokästen verwirft, wird bemerkt");
  // Lehrkraft-Ansicht, Vorlage, Sicherung (Export und Import)
  assert.ok(body("async function selectSheet(code) {", "\n}\n").includes("boxGaps(r.sheet.tasks, cleanMaterial)"));
  assert.ok(html.includes("openBuilder(T.selSheet.title, boxRows(rows, boxGaps(T.selSheet.tasks, cleanMaterial)), esc);"));
  assert.ok(html.includes("openBuilder(o.title, boxRows(rows, o.boxes), o.escape);"));
  assert.ok(body("async function sheetPdfData(", "\n}\n").includes("...boxFields(gaps, i, list.length)"));
  assert.ok(body("function cleanSheetRecord(o) {", "\n}\n").includes("boxes: boxGaps(raw, cleanMaterial),"));
  assert.ok(body("async function makeSheetPdf(", "\n}\n").includes("boxesAt(tasks.length);"));
  // PDFs: Lösungs-, Zwischenstand-, Live- und Notfall-PDF; die Lösungs-PDF der Lehrkraft und der Live-Gruppe tragen sie mit
  for (const f of ["function makeSolutionsPdf(sub) {", "function makeDraftPdf(", "function makeLivePdf(o) {"]) {
    const b = body(f, "\n}\n");
    assert.equal((b.match(/pg\.boxes\(/g) || []).length, 2, f);
  }
  const an = body("async function makeAnalogPdf(o) {", "\n}\n");
  assert.ok(an.includes("boxGapsA[i].forEach(analogBox);") && an.includes("boxGapsA[tasks.length].forEach(analogBox);"));
  assert.ok(html.includes("boxes: S.sheet.boxes || [], person: payload.person,"));
  assert.ok(body("function teacherSolutionsSub(s, checklist) {", "\n}\n").includes("boxes: boxGaps(tasks, cleanMaterial),"));
  assert.ok(html.includes("cleanGaps: (g, n) => boxGapList(g, n, cleanMaterial)"));
  assert.ok(body("function liveCleanSol(o, d) {", "\n}\n").includes("boxes: d.cleanGaps && Array.isArray(o.boxes) ? d.cleanGaps(o.boxes, n) : []"));
});
