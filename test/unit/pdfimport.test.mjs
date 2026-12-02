// pdfimport.test.mjs – Seiten fremder PDF-Dateien als Form-XObjects (Block PDFIMPORT:BEGIN … PDFIMPORT:END in index.html): Lesen
// (Querverweis-Tabellen, Aktualisierungen, Querverweis- und Objekt-Streams, hybride Dateien, Wiederherstellung, Seitenbaum, Filter)
// und Ausgeben (lückenlos nummerierte Objekte, Verweise, Stream-Längen, Inhalt). Die Test-PDFs entstehen hier im Test; dazu drei
// kleine Dateien aus reportlab/pikepdf/pypdf (test/fixtures/pdfimport, Inhalt frei erfunden). Ende-zu-Ende mit poppler (pdfinfo,
// pdftotext, pdftoppm) nur, wenn die Programme installiert sind – sonst werden diese Tests übersprungen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { inflateSync, inflateRawSync, deflateSync, constants } from "node:zlib";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const i = html.indexOf("/* PDFIMPORT:BEGIN"), j = html.indexOf("/* PDFIMPORT:END */");
const block = html.slice(i, j);
const { pdfImport, pdfImportEmit } = new Function('"use strict";\n' + block + "\nreturn { pdfImport, pdfImportEmit };")();

const lat = (s) => Buffer.from(s, "latin1");
const str = (u) => Buffer.from(u.buffer, u.byteOffset, u.byteLength).toString("latin1");
// Entpacken wie im Browser (zlib), dazu ein nachsichtiger Weg für Streams mit falscher Prüfsumme oder gekürzten Daten
async function inflate(u8, max) {
  const o = { maxOutputLength: Math.min(max || 2 ** 30, 2 ** 30) };
  try { return inflateSync(u8, o); } catch (e) {
    if (e.code === "ERR_BUFFER_TOO_LARGE") throw e;
    return inflateRawSync(u8.subarray(2), { ...o, finishFlush: constants.Z_SYNC_FLUSH });
  }
}
const deflate = async (u8) => deflateSync(u8);
const OPTS = { inflate };

/* ---------- PDF-Dateien bauen ---------- */
class Pdf {
  constructor(head = "%PDF-1.7\n%\xE2\xE3\xCF\xD3\n") { this.parts = []; this.len = 0; this.off = new Map(); this.gens = new Map(); this.raw(head); }
  raw(x) { const b = typeof x === "string" ? lat(x) : Buffer.from(x); this.parts.push(b); this.len += b.length; return this; }
  // Objekt (gen = Generationsnummer); mit stream: /Length wird ans Ende des Wörterbuchs gesetzt
  obj(num, body, stream, gen = 0) {
    this.off.set(num, this.len);
    this.gens.set(num, gen);
    if (stream === undefined) return this.raw(`${num} ${gen} obj\n${body}\nendobj\n`);
    const data = typeof stream === "string" ? lat(stream) : Buffer.from(stream);
    return this.raw(`${num} ${gen} obj\n${body.replace(/>>\s*$/, ` /Length ${data.length} >>`)}\nstream\n`).raw(data).raw("\nendstream\nendobj\n");
  }
  // klassische Tabelle (Einträge 20 Bytes) über nums, Unterabschnitte je zusammenhängender Folge; shift verschiebt alle Offsets
  xref(trailer, { nums = [...this.off.keys()], shift = 0, free = [] } = {}) {
    const at = this.len, list = [...new Set([0, ...nums, ...free])].sort((a, b) => a - b);
    let out = "xref\n";
    for (let k = 0; k < list.length;) {
      let e = k;
      while (e + 1 < list.length && list[e + 1] === list[e] + 1) e++;
      out += `${list[k]} ${e - k + 1}\n`;
      for (let x = k; x <= e; x++) {
        const n = list[x];
        out += n === 0 ? "0000000000 65535 f\r\n" : free.includes(n) ? "0000000000 00001 f\r\n"
          : String(this.off.get(n) + shift).padStart(10, "0") + " " + String(this.gens.get(n) || 0).padStart(5, "0") + " n\r\n";
      }
      k = e + 1;
    }
    this.raw(out + `trailer\n${trailer}\nstartxref\n${at}\n%%EOF\n`);
    return at;
  }
  // Querverweis-Stream: entries = Map Nummer → [Typ, Feld 2, Feld 3]; Zeilen mit PNG-Prädiktor (types = Filtertyp je Zeile) oder TIFF
  xrefStream(num, entries, extra = "", { w = [1, 4, 2], types = [2], tiff = false, index = true } = {}) {
    const at = this.len;
    entries = new Map(entries);
    entries.set(num, [1, at, 0]);
    const nums = [...entries.keys()].sort((a, b) => a - b), rl = w[0] + w[1] + w[2], rows = new Uint8Array(rl * nums.length);
    nums.forEach((n, r) => {
      const e = entries.get(n);
      let p = r * rl;
      for (let f = 0; f < 3; f++) for (let k = w[f] - 1; k >= 0; k--) rows[p++] = Math.floor(e[f] / 256 ** k) % 256;
    });
    const groups = [];
    for (let k = 0; k < nums.length;) { let e = k; while (e + 1 < nums.length && nums[e + 1] === nums[e] + 1) e++; groups.push(nums[k], e - k + 1); k = e + 1; }
    const data = deflateSync(tiff ? tiffEncode(rows, rl, 1) : pngEncode(rows, rl, types));
    const parms = tiff ? `<< /Predictor 2 /Columns ${rl} >>` : `<< /Predictor 12 /Columns ${rl} >>`;
    this.obj(num, `<< /Type /XRef /Size ${nums[nums.length - 1] + 1}${index ? ` /Index [${groups.join(" ")}]` : ""} /W [${w.join(" ")}] /Filter /FlateDecode /DecodeParms ${parms} ${extra} >>`, data);
    this.raw(`startxref\n${at}\n%%EOF\n`);
    return at;
  }
  // Objekt-Stream mit den Objekten members = [[Nummer, Text], …]
  objStm(num, members, extra = "") {
    let head = "", body = "";
    for (const [n, b] of members) { head += `${n} ${body.length} `; body += b + "\n"; }
    this.obj(num, `<< /Type /ObjStm /N ${members.length} /First ${head.length} /Filter /FlateDecode ${extra} >>`, deflateSync(lat(head + body)));
  }
  bytes() { return new Uint8Array(Buffer.concat(this.parts)); }
}
function paeth(a, b, c) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
function pngEncode(rows, rl, types, bpp = 1) {   // je Zeile ein Filtertyp-Byte (0–4) und die Differenzen
  const n = rows.length / rl, out = new Uint8Array(n * (rl + 1));
  for (let r = 0; r < n; r++) {
    const t = types[r % types.length], o = r * (rl + 1);
    out[o] = t;
    for (let i = 0; i < rl; i++) {
      const x = rows[r * rl + i], left = i >= bpp ? rows[r * rl + i - bpp] : 0, up = r ? rows[(r - 1) * rl + i] : 0, ul = r && i >= bpp ? rows[(r - 1) * rl + i - bpp] : 0;
      out[o + 1 + i] = x - [0, left, up, (left + up) >> 1, paeth(left, up, ul)][t];
    }
  }
  return out;
}
function tiffEncode(rows, rl, colors, bpc = 8) {   // TIFF-Prädiktor 2: horizontale Differenzen je Komponente
  const out = Uint8Array.from(rows), n = rows.length / rl;
  for (let r = 0; r < n; r++) {
    const o = r * rl;
    if (bpc === 8) for (let i = rl - 1; i >= colors; i--) out[o + i] = rows[o + i] - rows[o + i - colors];
    else if (bpc === 16) for (let i = rl - 2; i >= 2 * colors; i -= 2) {
      const v = ((rows[o + i] << 8) | rows[o + i + 1]) - ((rows[o + i - 2 * colors] << 8) | rows[o + i - 2 * colors + 1]);
      out[o + i] = (v >> 8) & 255; out[o + i + 1] = v & 255;
    } else {
      const mask = (1 << bpc) - 1, cnt = Math.floor(rl * 8 / bpc);
      const get = (u, k) => (u[o + ((k * bpc) >> 3)] >> (8 - bpc - ((k * bpc) & 7))) & mask;
      const vals = []; for (let k = 0; k < cnt; k++) vals.push(get(rows, k));
      for (let k = cnt - 1; k >= colors; k--) {
        const b = o + ((k * bpc) >> 3), sh = 8 - bpc - ((k * bpc) & 7);
        out[b] = (out[b] & ~(mask << sh)) | (((vals[k] - vals[k - colors]) & mask) << sh);
      }
    }
  }
  return out;
}
function lzwEncode(bytes, early = 1) {   // LZW wie in PDF (Clear am Anfang, Codes 9–12 Bit, EarlyChange)
  const out = [];
  let acc = 0, nb = 0, width = 9, next = 258, dict = new Map(), w = -1;
  const put = (code) => { acc = (acc << width) | code; nb += width; while (nb >= 8) { nb -= 8; out.push((acc >>> nb) & 255); } acc &= (1 << nb) - 1; };
  const grow = () => { next++; if (next - 1 + early >= (1 << width) && width < 12) width++; };
  put(256);
  for (const b of bytes) {
    if (w < 0) { w = b; continue; }
    const key = w * 256 + b;
    if (dict.has(key)) { w = dict.get(key); continue; }
    put(w);
    dict.set(key, next);
    grow();
    if (next >= 4094) { put(256); dict = new Map(); next = 258; width = 9; }
    w = b;
  }
  if (w >= 0) { put(w); grow(); }
  put(257);
  if (nb) out.push((acc << (8 - nb)) & 255);
  return Uint8Array.from(out);
}
function a85Encode(bytes) {   // ASCII85 mit „z“, Zeilenumbrüchen und „~>“
  let out = "";
  for (let i = 0; i < bytes.length; i += 4) {
    const n = Math.min(4, bytes.length - i);
    let v = 0;
    for (let k = 0; k < 4; k++) v = v * 256 + (k < n ? bytes[i + k] : 0);
    if (n === 4 && v === 0) { out += "z"; continue; }
    const cs = [];
    for (let k = 0; k < 5; k++) { cs.unshift(String.fromCharCode(33 + (v % 85))); v = Math.floor(v / 85); }
    out += cs.join("").slice(0, n + 1);
  }
  return out.replace(/.{1,60}/g, "$&\n") + "~>";
}
function rlEncode(bytes) {   // RunLengthDecode: Wiederholungen ab 3 gleichen Bytes, sonst wörtlich
  const out = [];
  for (let i = 0; i < bytes.length;) {
    let r = 1;
    while (i + r < bytes.length && bytes[i + r] === bytes[i] && r < 128) r++;
    if (r >= 3) { out.push(257 - r, bytes[i]); i += r; continue; }
    let l = 1;
    while (i + l < bytes.length && l < 128 && !(i + l + 2 < bytes.length && bytes[i + l] === bytes[i + l + 1] && bytes[i + l] === bytes[i + l + 2])) l++;
    out.push(l - 1, ...bytes.subarray(i, i + l));
    i += l;
  }
  out.push(128);
  return Uint8Array.from(out);
}
const FONT = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
const text = (s, x = 72, y = 700, size = 24) => `BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`;
// Grundform: Katalog 1, Seitenbaum 2, Seite 3, Schrift 4, Inhalt 5
function simplePdf({ content = text("Hallo") } = {}) {
  const w = new Pdf();
  w.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  w.obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  w.obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>");
  w.obj(4, FONT);
  w.obj(5, "<< >>", content);
  return w;
}
const pdf = (w, trailer = "<< /Size 6 /Root 1 0 R >>", o) => { w.xref(trailer, o); return w.bytes(); };

/* ---------- Ausgabe prüfen ---------- */
// chunks lückenlos ab first, jedes Objekt vollständig, jeder Verweis auf ein ausgegebenes Objekt, /Length = Länge der Daten
function checkEmit(res, first) {
  assert.equal(res.ok, true, "Ausgabe: " + res.error);
  assert.equal(res.next, first + res.chunks.length);
  const nums = new Set(res.chunks.map((_, k) => first + k)), objs = new Map();
  res.chunks.forEach((c, k) => {
    assert.ok(c instanceof Uint8Array);
    const s = str(c), num = first + k;
    assert.ok(s.startsWith(num + " 0 obj\n"), `Objekt ${num}: ${s.slice(0, 20)}`);
    assert.ok(s.endsWith("\nendobj\n"));
    let dict = s.slice(0, -"\nendobj\n".length), data = null;
    const si = s.indexOf("\nstream\n");
    if (si >= 0) {
      dict = s.slice(0, si);
      const m = /\/Length (\d+) >>$/.exec(dict);
      assert.ok(m, `Objekt ${num}: /Length direkt am Ende des Wörterbuchs`);
      const n = +m[1];
      assert.equal(s.length, si + 8 + n + "\nendstream\nendobj\n".length, `Objekt ${num}: /Length passt`);
      assert.equal(s.slice(si + 8 + n), "\nendstream\nendobj\n");
      data = c.subarray(si + 8, si + 8 + n);
    }
    for (const r of dict.slice(String(num).length + 6).matchAll(/(\d+) (\d+) R\b/g)) assert.ok(nums.has(+r[1]) && r[2] === "0", `Objekt ${num}: Verweis ${r[0]}`);
    assert.doesNotMatch(dict, /\/Parent\b|\/Type \/(Page|Pages|Catalog)\b/, `Objekt ${num}: keine Seiten, kein Katalog`);
    objs.set(num, { dict, data, s });
  });
  for (const f of res.forms) {
    const o = objs.get(f.num);
    assert.ok(o, "Form " + f.num);
    assert.match(o.dict, /^\d+ 0 obj\n<< \/Type \/XObject \/Subtype \/Form \/FormType 1 \/BBox \[[-\d. ]+\] \/Resources /);
    assert.deepEqual(/\/BBox \[([^\]]*)\]/.exec(o.dict)[1].split(" ").map(Number), f.box);
    assert.ok([0, 90, 180, 270].includes(f.rotate));
  }
  return objs;
}
const formData = (objs, num) => { const o = objs.get(num); return str(/\/Filter \/FlateDecode/.test(o.dict) ? inflateSync(o.data) : o.data); };
// scan: true = nur über die Wiederherstellung (Datei durchsucht), false = allein über die Querverweise, undefined = egal
async function importEmit(u8, first = 10, pages, opts = OPTS, scan) {
  const imp = await pdfImport(u8, opts);
  assert.equal(imp.ok, true, "Import: " + imp.error);
  if (scan !== undefined) assert.equal(imp.doc.scan !== null, scan, scan ? "Wiederherstellung erwartet" : "Querverweise hätten reichen müssen");
  const res = await pdfImportEmit(imp, first, pages, opts);
  return { imp, res, objs: checkEmit(res, first) };
}

test("pdfimport: Block in index.html direkt vor pdfPager, ohne Abhängigkeiten von der Seite", () => {
  assert.ok(i > 0 && j > i);
  assert.ok(html.slice(j).startsWith("/* PDFIMPORT:END */\n/* Seiten einer mehrseitigen A4-PDF-Datei"));
  assert.doesNotMatch(block, /\bdocument\b|\bwindow\b|[^\w.]S\.|\$\(|\bh\(|\bfetch\(|DecompressionStream|CompressionStream/);
  assert.equal(typeof pdfImport, "function");
  assert.equal(typeof pdfImportEmit, "function");
  // nur die beiden Funktionen sind für die Seite gedacht; alle Hilfen tragen das Präfix pi/Pi/PI_ (keine Namenskonflikte im Skript)
  const names = [...block.matchAll(/^(?:async function|function|class|const) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  assert.ok(names.includes("pdfImport") && names.includes("pdfImportEmit"));
  for (const n of names) assert.match(n, /^(pdfImport|pdfImportEmit|pi[A-Z]\w*|Pi[A-Z]\w*|PI_[A-Z0-9_]+)$/, n);
  const rest = html.slice(0, i) + html.slice(j);
  for (const n of names) assert.doesNotMatch(rest, new RegExp("(?:function|const|let|class) " + n.replace(/\$/g, "\\$") + "\\b"), "Name schon vergeben: " + n);
});

test("pdfimport: klassische Tabelle – eine Seite als Form-XObject, Schrift mitkopiert, Inhalt entpackt", async () => {
  const u8 = pdf(simplePdf());
  // Inhalt gepackt (FlateDecode), als neuere Fassung desselben Objekts weiter hinten – die Tabelle zeigt auf sie
  const src = simplePdf({ content: text("Alt") });
  src.obj(5, "<< /Filter /FlateDecode >>", deflateSync(lat(text("Hallo"))));
  const u2 = pdf(src);
  for (const file of [u8, u2]) {
    const { imp, res, objs } = await importEmit(file, 10, undefined, OPTS, false);
    assert.equal(imp.n, 1);
    assert.equal(res.forms.length, 1);
    assert.deepEqual(res.forms[0], { num: 10, box: [0, 0, 595, 842], rotate: 0, page: 0, damaged: false });
    assert.match(formData(objs, 10), /\(Hallo\) Tj/);
    const font = [...objs.values()].filter((o) => o.s.includes("/BaseFont /Helvetica"));
    assert.equal(font.length, 1);
    assert.match(objs.get(10).dict, /\/Resources <<\/Font <<\/F1 \d+ 0 R >> >>/);
  }
  // mit deflate: Inhalt gepackt
  const imp = await pdfImport(u8, OPTS), res = await pdfImportEmit(imp, 3, null, { deflate });
  const objs = checkEmit(res, 3);
  assert.match(objs.get(3).dict, /\/Filter \/FlateDecode \/Length \d+ >>$/);
  assert.equal(formData(objs, 3), text("Hallo"));
});

test("pdfimport: Aktualisierung mit /Prev – die neueste Fassung eines Objekts gilt", async () => {
  const w = simplePdf({ content: text("Alt") });
  const x1 = w.xref("<< /Size 6 /Root 1 0 R >>");
  // Nachtrag: Seite gedreht und neuer Inhalt; die Tabelle des Nachtrags nennt nur 3 und 5
  w.obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Rotate 90 /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>");
  w.obj(5, "<< >>", text("Neu"));
  const x2 = w.xref(`<< /Size 6 /Root 1 0 R /Prev ${x1} >>`, { nums: [3, 5] });
  const { imp, res, objs } = await importEmit(w.bytes(), 10, undefined, OPTS, false);
  assert.equal(imp.n, 1);
  assert.equal(res.forms[0].rotate, 90);
  assert.match(formData(objs, 10), /\(Neu\) Tj/);
  assert.doesNotMatch(formData(objs, 10), /Alt/);
  // zweiter Nachtrag mit neuem Seitenbaum (zwei Seiten): /Prev-Kette über drei Abschnitte; der neue Inhalt mit Generationsnummer 1
  // (wiederverwendete Objektnummer) – ausgegeben wird immer Generation 0
  w.obj(6, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 1 R >>");
  w.obj(7, "<< >>", text("Zwei"), 1);
  w.obj(2, "<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>");
  w.xref(`<< /Size 8 /Root 1 0 R /Prev ${x2} >>`, { nums: [2, 6, 7] });
  const b = await importEmit(w.bytes(), 20, undefined, OPTS, false);
  assert.equal(b.imp.n, 2);
  assert.deepEqual(b.res.forms.map((f) => [f.box, f.rotate]), [[[0, 0, 595, 842], 90], [[0, 0, 300, 400], 0]]);
  assert.match(formData(b.objs, b.res.forms[0].num), /\(Neu\) Tj/);
  assert.match(formData(b.objs, b.res.forms[1].num), /\(Zwei\) Tj/);
  assert.equal([...b.objs.values()].filter((o) => o.s.includes("/BaseFont /Helvetica")).length, 1, "gemeinsame Schrift nur einmal");
});

// Katalog, Seitenbaum, Seite und Schrift in einem Objekt-Stream (6), Inhalt 5 als eigener Stream, Querverweis-Stream 7
function objStmPdf({ types = [2], tiff = false, w = [1, 4, 2], content = text("Hallo"), extra = "", index = true } = {}) {
  const f = new Pdf();
  f.obj(5, "<< >>", content);
  f.objStm(6, [[1, "<< /Type /Catalog /Pages 2 0 R >>"], [2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"], [4, FONT]]);
  const e = new Map([[0, [0, 0, 65535]], [1, [2, 6, 0]], [2, [2, 6, 1]], [3, [2, 6, 2]], [4, [2, 6, 3]], [5, [1, f.off.get(5), 0]], [6, [1, f.off.get(6), 0]]]);
  f.xrefStream(7, e, "/Root 1 0 R " + extra, { types, tiff, w, index });
  return f;
}
test("pdfimport: Querverweis-Stream (PNG-Prädiktoren 0–4, TIFF) und Objekt-Streams mit Seite und Schrift", async () => {
  for (const opt of [{}, { types: [0, 1, 2, 3, 4] }, { types: [4, 3, 1] }, { tiff: true }, { w: [1, 3, 1] }, { w: [2, 8, 2], types: [1] }, { index: false }]) {
    const { imp, res, objs } = await importEmit(objStmPdf(opt).bytes(), 1, undefined, OPTS, false);
    assert.equal(imp.n, 1, JSON.stringify(opt));
    assert.deepEqual(res.forms[0].box, [0, 0, 420, 595]);
    assert.match(formData(objs, 1), /\(Hallo\) Tj/);
    assert.ok([...objs.values()].some((o) => o.s.includes("/BaseFont /Helvetica")), "Schrift aus dem Objekt-Stream");
    assert.ok(![...objs.values()].some((o) => /ObjStm|XRef/.test(o.s)), "keine Objekt- oder Querverweis-Streams");
  }
  // ein unbekannter Prädiktor macht den Querverweis-Stream unlesbar – dann trägt die Wiederherstellung (auch die Objekt-Streams)
  const s = str(objStmPdf().bytes()), k = s.indexOf("/Predictor 12");
  const r = await importEmit(lat(s.slice(0, k) + "/Predictor 99" + s.slice(k + 13)), 1, undefined, OPTS, true);
  assert.equal(r.imp.n, 1);
  assert.match(formData(r.objs, 1), /\(Hallo\) Tj/);
});

test("pdfimport: hybride Datei – Tabelle mit /XRefStm (Objekte im Objekt-Stream nur dort)", async () => {
  const f = new Pdf();
  f.obj(5, "<< >>", text("Hybrid"));
  f.objStm(6, [[1, "<< /Type /Catalog /Pages 2 0 R >>"], [2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 500] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"], [4, FONT]]);
  // der Querverweis-Stream für die komprimierten Objekte – ohne eigenes startxref (steht nur im Trailer der Tabelle)
  const at = f.len, e = new Map([[1, [2, 6, 0]], [2, [2, 6, 1]], [3, [2, 6, 2]], [4, [2, 6, 3]]]);
  f.xrefStream(7, e, "");
  f.parts.pop();
  f.len -= `startxref\n${at}\n%%EOF\n`.length;
  // die Tabelle nennt 1–4 als frei (so schreiben es manche Programme), 5–7 als belegt
  f.xref(`<< /Size 8 /Root 1 0 R /XRefStm ${at} >>`, { nums: [5, 6, 7], free: [1, 2, 3, 4] });
  const { imp, objs } = await importEmit(f.bytes(), 30, undefined, OPTS, false);
  assert.equal(imp.n, 1);
  assert.match(formData(objs, 30), /\(Hybrid\) Tj/);
  assert.deepEqual(imp.doc.pages[0].box, [0, 0, 500, 500]);
});

test("pdfimport: Wiederherstellung – falsche Offsets, Müll vor %PDF, kaputtes startxref, gar keine Tabelle", async () => {
  const expect = async (u8, what) => {
    const { imp, res, objs } = await importEmit(u8, 50, undefined, OPTS, true);
    assert.equal(imp.n, 1, what);
    assert.deepEqual(res.forms[0].box, [0, 0, 595, 842], what);
    assert.match(formData(objs, 50), /\(Hallo\) Tj/, what);
    assert.ok([...objs.values()].some((o) => o.s.includes("/BaseFont /Helvetica")), what);
  };
  await expect(pdf(simplePdf(), undefined, { shift: 7 }), "alle Offsets +7");
  await expect(pdf(simplePdf(), undefined, { shift: -3 }), "alle Offsets −3");
  const junk = lat("Von: Lehrkraft\r\nBetreff: Material\r\n\r\n".repeat(3));
  await expect(new Uint8Array(Buffer.concat([junk, pdf(simplePdf())])), "Müll vor %PDF");
  const s = str(pdf(simplePdf()));
  await expect(lat(s.replace(/startxref\n\d+/, "startxref\n99999999")), "startxref ins Leere");
  await expect(lat(s.replace(/startxref\n\d+/, "startxref\n12")), "startxref auf ein Objekt");
  await expect(lat(s.slice(0, s.indexOf("xref\n")) + s.slice(s.indexOf("trailer"))), "nur Trailer, keine Tabelle");
  await expect(lat(s.slice(0, s.indexOf("xref\n"))), "weder Tabelle noch Trailer (Katalog gesucht)");
  // Objekte direkt hintereinander („endobj2 0 obj“) und mit \r als Zeilenende
  await expect(lat(s.slice(0, s.indexOf("xref\n")).replace(/endobj\n/g, "endobj").replace(/\n/g, "\r")), "ohne Zeilenumbrüche");
  // ohne Katalog: Seiten mit /Type /Page in der Reihenfolge der Datei, geerbt über /Parent
  const w = new Pdf();
  w.obj(2, "<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 /MediaBox [0 0 200 300] /Resources << /Font << /F1 4 0 R >> >> >>");
  w.obj(3, "<< /Type /Page /Parent 2 0 R /Contents 5 0 R >>");
  w.obj(4, FONT);
  w.obj(5, "<< >>", text("Erste"));
  w.obj(6, "<< /Type /Page /Parent 2 0 R /Rotate 180 /Contents 7 0 R >>");
  w.obj(7, "<< >>", text("Zweite"));
  const r = await importEmit(w.bytes(), 5, undefined, OPTS, true);
  assert.equal(r.imp.n, 2);
  assert.deepEqual(r.res.forms.map((f) => [f.box, f.rotate]), [[[0, 0, 200, 300], 0], [[0, 0, 200, 300], 180]]);
  assert.match(formData(r.objs, r.res.forms[1].num), /\(Zweite\) Tj/);
});

test("pdfimport: verschlüsselte Dateien werden abgelehnt (Tabelle, Querverweis-Stream, nur gefundener Trailer)", async () => {
  const enc = "<< /Filter /Standard /V 2 /R 3 /O <00> /U <00> /P -3904 >>";
  const w = simplePdf();
  w.obj(9, enc);
  assert.deepEqual(await pdfImport(pdf(w, "<< /Size 10 /Root 1 0 R /Encrypt 9 0 R /ID [<01><01>] >>"), OPTS), { ok: false, error: "encrypted" });
  const f = objStmPdf({ extra: "/Encrypt << /Filter /Standard /V 1 /R 2 >>" });
  assert.deepEqual(await pdfImport(f.bytes(), OPTS), { ok: false, error: "encrypted" });
  const w2 = simplePdf();
  w2.obj(9, enc);
  const s = str(pdf(w2, "<< /Size 10 /Root 1 0 R /Encrypt 9 0 R >>"));
  assert.deepEqual(await pdfImport(lat(s.slice(0, s.indexOf("xref\n")) + s.slice(s.indexOf("trailer"))), OPTS), { ok: false, error: "encrypted" });
});

test("pdfimport: Seitenbaum – geerbte /Resources, /MediaBox, /CropBox und /Rotate; Rahmen und Drehung normalisiert", async () => {
  const w = new Pdf();
  w.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  // Wurzel: Ressourcen als Verweis, MediaBox als Verweis (ein Wert darin ebenfalls), Drehung 450
  w.obj(2, "<< /Type /Pages /Kids [10 0 R 11 0 R] /Count 7 /Resources 20 0 R /MediaBox 21 0 R /Rotate 450 >>");
  w.obj(21, "[0 0 22 0 R 700]");
  w.obj(22, "500");
  w.obj(20, "<< /Font << /F1 4 0 R >> /ProcSet [/PDF /Text] >>");
  w.obj(4, FONT);
  w.obj(10, "<< /Type /Pages /Parent 2 0 R /Kids [30 0 R 31 0 R 32 0 R] /Count 3 /CropBox [10 20 400 600] >>");
  w.obj(30, "<< /Type /Page /Parent 10 0 R /Contents 40 0 R >>");
  w.obj(31, "<< /Type /Page /Parent 10 0 R /MediaBox [300 300 0 0] /Rotate -90 /Contents 40 0 R >>");
  w.obj(32, "<< /Type /Page /Parent 10 0 R /CropBox [600 700 900 900] /Rotate 45 /Contents 40 0 R >>");
  // zweiter Knoten mit eigenen Ressourcen; Kreis (2) und doppelte Seite (30) in /Kids werden übergangen
  w.obj(11, "<< /Type /Pages /Parent 2 0 R /Kids [33 0 R 34 0 R 35 0 R 36 0 R 2 0 R 30 0 R] /Count 4 /Resources << /Font << /F1 5 0 R >> >> >>");
  w.obj(5, "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");
  w.obj(33, "<< /Type /Page /Parent 11 0 R /Rotate 180.0 /Contents 40 0 R >>");
  w.obj(34, "<< /Type /Page /Parent 11 0 R /Rotate -630 /MediaBox [0 0 0 100] /Contents 40 0 R >>");
  w.obj(35, "<< /Type /Page /Parent 11 0 R /Rotate 23 0 R /MediaBox [0 0 595.28 841.89] /CropBox [-50 -50 300.5 400.25] /Contents 40 0 R >>");
  w.obj(23, "270");
  w.obj(36, "<< /Type /Page /Parent 11 0 R /MediaBox [0 0 595.28 841.89] /Contents 40 0 R >>");
  w.obj(40, "<< >>", text("Baum", 20, 40, 12));
  const { imp, res, objs } = await importEmit(pdf(w, "<< /Size 41 /Root 1 0 R >>"), 100, undefined, OPTS, false);
  assert.equal(imp.n, 7);
  assert.deepEqual(res.forms.map((f) => [f.box, f.rotate]), [
    [[10, 20, 400, 600], 90],       // alles geerbt: CropBox ∩ MediaBox
    [[10, 20, 300, 300], 270],      // eigene MediaBox (vertauschte Ecken) ∩ geerbte CropBox, −90 → 270
    [[0, 0, 500, 700], 0],          // CropBox außerhalb → MediaBox; 45° ist keine erlaubte Drehung
    [[0, 0, 500, 700], 180],        // 180.0
    [[0, 0, 612, 792], 90],         // leere MediaBox → Letter; −630 → 90
    [[0, 0, 300.5, 400.25], 270],   // CropBox teils außerhalb; Drehung als Verweis
    [[0, 0, 595.28, 841.89], 90]]);
  const res0 = /\/Resources (\d+) 0 R/.exec(objs.get(res.forms[0].num).dict);
  assert.ok(res0, "geteilte Ressourcen als Verweis");
  assert.match(objs.get(+res0[1]).s, /\/ProcSet \[\/PDF \/Text\]/);
  assert.match(objs.get(res.forms[3].num).dict, /\/Resources <<\/Font <<\/F1 \d+ 0 R >> >>/);
  assert.equal([...objs.values()].filter((o) => /\/BaseFont \/Helvetica/.test(o.s)).length, 1);
  assert.equal([...objs.values()].filter((o) => /\/BaseFont \/Courier/.test(o.s)).length, 1);
  assert.equal([...objs.values()].filter((o) => /\/ProcSet/.test(o.s)).length, 1, "Ressourcen-Wörterbuch nur einmal");
  for (const f of res.forms) assert.match(formData(objs, f.num), /\(Baum\) Tj/);
});

test("pdfimport: /Contents als Array, als Verweis auf ein Array, fehlend und leer – Streams mit \\n verbunden", async () => {
  const w = new Pdf();
  w.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  w.obj(2, "<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R 6 0 R] /Count 4 /MediaBox [0 0 300 300] /Resources << /Font << /F1 9 0 R >> >> >>");
  w.obj(3, "<< /Type /Page /Parent 2 0 R /Contents [7 0 R 8 0 R] >>");
  w.obj(4, "<< /Type /Page /Parent 2 0 R /Contents 10 0 R >>");
  w.obj(10, "[8 0 R 7 0 R 11 0 R]");   // 11 gibt es nicht
  w.obj(5, "<< /Type /Page /Parent 2 0 R >>");
  w.obj(6, "<< /Type /Page /Parent 2 0 R /Contents 12 0 R >>");
  w.obj(12, "<< >>", "");
  w.obj(7, "<< >>", "BT /F1 12 Tf 20 200 Td");
  w.obj(8, "<< /Filter /FlateDecode >>", deflateSync(lat("(Teil) Tj ET")));
  w.obj(9, FONT);
  const { res, objs } = await importEmit(pdf(w, "<< /Size 13 /Root 1 0 R >>"), 7);
  assert.equal(formData(objs, res.forms[0].num), "BT /F1 12 Tf 20 200 Td\n(Teil) Tj ET");
  assert.equal(formData(objs, res.forms[1].num), "(Teil) Tj ET\nBT /F1 12 Tf 20 200 Td");
  assert.deepEqual(res.forms.map((f) => f.damaged), [false, true, false, false]);   // Seite 2: ein Teil fehlt
  assert.equal(formData(objs, res.forms[2].num), "");
  assert.equal(formData(objs, res.forms[3].num), "");
  assert.match(objs.get(res.forms[2].num).dict, /\/Length 0 >>$/);
});

test("pdfimport: /Length als Verweis, zu kurz, zu lang, fehlend, kein Wert, auf sich selbst – Daten bis endstream", async () => {
  const data = text("Laenge");
  const cases = [
    ["<< /Length 9 0 R >>", `9 0 obj\n${data.length}\nendobj\n`],
    ["<< /Length 9 0 R >>", "9 0 obj\n(keine Zahl)\nendobj\n"],
    ["<< /Length 9 0 R >>", ""],
    ["<< /Length 5 >>", ""],
    ["<< /Length 99999 >>", ""],
    ["<< /Length -4 >>", ""],
    ["<< >>", ""],
    ["<< /Length 5 0 R >>", ""],
  ];
  // Zeilenende nach „stream“ und vor „endstream“: LF, CRLF, nur CR davor, Leerzeichen vor dem Zeilenende
  for (const [dict, extra] of cases) {
    for (const [a, b] of [["\n", "\n"], ["\r\n", "\r\n"], ["\r\n", "\r"], [" \r\n", "\n"], ["\t\n", "\n"]]) {
      const w = simplePdf({ content: "x" });
      w.off.set(5, w.len);
      w.raw(`5 0 obj\n${dict}\nstream${a}${data}${b}endstream\nendobj\n`);
      if (extra) { w.off.set(9, w.len); w.raw(extra); }
      const { res, objs } = await importEmit(pdf(w, "<< /Size 10 /Root 1 0 R >>"), 1, undefined, OPTS);
      assert.equal(formData(objs, res.forms[0].num), data, dict + JSON.stringify([a, b]));
    }
  }
  // Leerzeichen am Anfang der Daten (ohne Zeilenende nach „stream“) bleiben Daten
  const w0 = simplePdf({ content: "x" });
  w0.off.set(5, w0.len);
  w0.raw(`5 0 obj\n<< /Length ${data.length + 2} >>\nstream  ${data}\nendstream\nendobj\n`);
  const r0 = await importEmit(pdf(w0), 1);
  assert.equal(formData(r0.objs, 1), "  " + data);
  // Binärdaten mit „endstream“ darin: eine passende Länge gilt
  const bin = Buffer.concat([lat(data + "\n%"), Buffer.from([0, 13, 10, 255, 128]), lat("endstream"), Buffer.from([10, 0])]);
  const w = simplePdf({ content: bin });
  const { res, objs } = await importEmit(pdf(w), 1, undefined, OPTS, false);
  assert.deepEqual(Buffer.from(objs.get(res.forms[0].num).data), bin);
});

test("pdfimport: Zeichenketten, Namen und Zahlen werden sicher neu geschrieben, Stream-Daten bleiben byte-genau", async () => {
  // in der Datei: (a\(b\)c\\d), (x\101\0y\<LF> z) mit Zeilenfortsetzung, <hex> mit ungerader Ziffernzahl, \<CR><LF>, Escapes, Latin-1
  const props = "<< /T1 (a\\(b\\)c\\\\d) /T2 (x\\101\\0y\\\n z) /T3 <48 65 6c 6C 6f 2> /T4 (Zeile\\\r\nweiter (innen) Ende) /T5 (\\n\\t\\b\\f\\r\\q) " +
    "/T6 (\xE4\xF6\xFC) /A#20B#2f /x#41y#3 /N1 -.5 /N2 +3 /N3 4. /N4 0.000001 /N5 -0 /N6 123456789012 /N7 0.0000001 /N8 --5 /N9 595.276 " +
    "/B true /C false /D null /E [1 (2) /3 [<<>>] 77 0 R] /F#23 1 /G 99 0 R >>";
  const img = Buffer.alloc(256);
  for (let k = 0; k < 256; k++) img[k] = k;
  const w = simplePdf({ content: lat(String.raw`/P0 BDC BT /F1 12 Tf 72 700 Td (Gr\366\337e) Tj ET EMC q 16 0 0 16 72 600 cm /Im1 Do Q` + "\n\xFE\xFF\x00") });
  w.obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> /Properties << /P0 13 0 R >> /XObject << /Im1 14 0 R >> >> /Contents 5 0 R >>");
  w.obj(13, props);
  w.obj(14, "<< /Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceGray /BitsPerComponent 8 >>", img);
  const { res, objs } = await importEmit(pdf(w, "<< /Size 15 /Root 1 0 R >>"), 1, undefined, OPTS, false);
  const p = [...objs.values()].find((o) => o.s.includes("/T1"));
  assert.ok(p);
  for (const part of [String.raw`/T1 (a\(b\)c\\d)`, "/T2 <78410079207a>", "/T3 (Hello )", String.raw`/T4 (Zeileweiter \(innen\) Ende)`, "/T5 <0a09080c0d71>",
    "/T6 <e4f6fc>", "/A#20B#2F /xAy#233", "/N1 -0.5", "/N2 3", "/N3 4", "/N4 0.000001", "/N5 0", "/N6 123456789012", "/N7 0.0000001", "/N8 -5",
    "/N9 595.276", "/B true", "/C false", "/D null", "/E [1 (2) /3 [<<>>] null]", "/F#23 1", "/G null"]) assert.ok(p.s.includes(part + " "), part + " in " + p.s);
  const im = [...objs.values()].find((o) => o.s.includes("/Subtype /Image"));
  assert.deepEqual(Buffer.from(im.data), img);
  assert.equal(formData(objs, res.forms[0].num), String.raw`/P0 BDC BT /F1 12 Tf 72 700 Td (Gr\366\337e) Tj ET EMC q 16 0 0 16 72 600 cm /Im1 Do Q` + "\n\xFE\xFF\x00");
});

// drei Seiten: gemeinsame Schrift 4 und gemeinsames Bild 8 (Seiten 1 und 3), Ressourcen-Wörterbuch 9 von Seite 2 und 3 geteilt
function threePages() {
  const w = new Pdf();
  w.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  w.obj(2, "<< /Type /Pages /Kids [3 0 R 5 0 R 6 0 R] /Count 3 /MediaBox [0 0 400 400] >>");
  w.obj(3, "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> /XObject << /Im 8 0 R >> >> /Contents 10 0 R >>");
  w.obj(4, FONT);
  w.obj(5, "<< /Type /Page /Parent 2 0 R /Resources 9 0 R /Contents 11 0 R >>");
  w.obj(6, "<< /Type /Page /Parent 2 0 R /Resources 9 0 R /Contents 12 0 R >>");
  w.obj(7, "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>");
  w.obj(8, "<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 >>", Buffer.from([0, 255, 255, 0]));
  w.obj(9, "<< /Font << /F1 4 0 R /F2 7 0 R >> /XObject << /Im 8 0 R >> >>");
  w.obj(10, "<< >>", text("Eins", 40, 300) + " q 50 0 0 50 100 100 cm /Im Do Q");
  w.obj(11, "<< >>", text("Zwei", 40, 300) + " /F2 12 Tf");
  w.obj(12, "<< >>", text("Drei", 40, 300) + " q 50 0 0 50 100 100 cm /Im Do Q");
  return pdf(w, "<< /Size 13 /Root 1 0 R >>");
}
test("pdfimport: Seitenauswahl in beliebiger Reihenfolge, gemeinsame Objekte nur einmal, jede Ausgabe für sich nummeriert", async () => {
  const u8 = threePages(), imp = await pdfImport(u8, OPTS);
  assert.equal(imp.n, 3);
  const res = await pdfImportEmit(imp, 40, [2, 0], OPTS), objs = checkEmit(res, 40);
  assert.deepEqual(res.forms.map((f) => [f.num, f.page]), [[40, 2], [41, 0]].map(([n, p], k) => [k ? res.forms[1].num : 40, p]));
  assert.match(formData(objs, res.forms[0].num), /\(Drei\) Tj/);
  assert.match(formData(objs, res.forms[1].num), /\(Eins\) Tj/);
  const count = (re) => [...objs.values()].filter((o) => re.test(o.s)).length;
  assert.equal(count(/\/BaseFont \/Helvetica/), 1);
  assert.equal(count(/\/Subtype \/Image/), 1);
  // alle drei Seiten, zweimal hintereinander: dieselbe Zahl Objekte, jeweils ab first
  const a = await pdfImportEmit(imp, 1, null, OPTS), b = await pdfImportEmit(imp, 1000, undefined, OPTS);
  checkEmit(a, 1); checkEmit(b, 1000);
  assert.equal(a.chunks.length, b.chunks.length);
  assert.equal(a.chunks.length, 3 + 1 + 2 + 1);   // drei Formen, Ressourcen 9, zwei Schriften, ein Bild
  assert.deepEqual(a.forms.map((f) => f.page), [0, 1, 2]);
  // dieselbe Seite zweimal: zwei Formen, die Ressourcen nur einmal
  const c = await pdfImportEmit(imp, 1, [1, 1], OPTS);
  checkEmit(c, 1);
  assert.equal(c.forms.length, 2);
  assert.equal(c.chunks.length, 2 + 1 + 2 + 1);
  // gleichzeitige Aufrufe zur selben Datei laufen nacheinander und liefern dasselbe wie einzeln: die Schrift steckt in einem zweiten
  // Objekt-Stream, den erst die Ausgabe (langsam) entpackt – ohne Reihenfolge sähe der zweite Aufruf sie „in Arbeit“ und schriebe null
  const f = new Pdf();
  f.obj(5, "<< >>", text("Hallo"));
  f.objStm(6, [[1, "<< /Type /Catalog /Pages 2 0 R >>"], [2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"]]);
  f.objStm(8, [[4, FONT]]);
  f.xrefStream(7, new Map([[1, [2, 6, 0]], [2, [2, 6, 1]], [3, [2, 6, 2]], [4, [2, 8, 0]], [5, [1, f.off.get(5), 0]], [6, [1, f.off.get(6), 0]], [8, [1, f.off.get(8), 0]]]), "/Root 1 0 R");
  const slow = { inflate: async (u, max) => { await new Promise((r) => setTimeout(r, 5)); return inflate(u, max); } };
  const fresh = await pdfImport(f.bytes(), slow);
  assert.equal(fresh.doc.scan, null);
  const all = await Promise.all([pdfImportEmit(fresh, 1, null, slow), pdfImportEmit(fresh, 1, null, slow), pdfImportEmit(fresh, 50, [0], slow)]);
  checkEmit(all[0], 1); checkEmit(all[1], 1); checkEmit(all[2], 50);
  assert.deepEqual(all[1].chunks.map(str), all[0].chunks.map(str));
  assert.equal(all[0].chunks.length, 2);
  assert.match(str(all[0].chunks[1]), /\/BaseFont \/Helvetica/);
});

test("pdfimport: Rückverweise auf Seiten, Seitenbaum, Katalog und Strukturbaum werden null, /Parent entfällt, Kreise bleiben endlich", async () => {
  const w = new Pdf();
  w.obj(1, "<< /Type /Catalog /Pages 2 0 R /StructTreeRoot 16 0 R >>");
  w.obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  w.obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Group << /Type /Group /S /Transparency /CS /DeviceRGB /I true >> " +
    "/Resources << /Font << /F1 4 0 R >> /XObject << /Fm 8 0 R >> /Properties << /S1 << /Type /StructElem /P 16 0 R /Pg 3 0 R >> /S2 16 0 R /Back 3 0 R >> >> " +
    "/Annots [15 0 R] /PieceInfo << /App << /Private 17 0 R >> >> /Contents 5 0 R >>");
  w.obj(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Parent 2 0 R /Page 3 0 R /Cat 1 0 R /Self 4 0 R >>");
  w.obj(5, "<< >>", text("Kreis") + " /Fm Do");
  // Form verweist in ihren Ressourcen auf sich selbst und zurück auf die Seite; /PieceInfo (Programmdaten) entfällt
  w.obj(8, "<< /Type /XObject /Subtype /Form /BBox [0 0 10 10] /Resources << /XObject << /Me 8 0 R /Back 3 0 R >> /Font << /F1 4 0 R >> >> /PieceInfo 17 0 R >>", "0 0 10 10 re f");
  w.obj(15, "<< /Type /Annot /Subtype /Link /Rect [0 0 10 10] /P 3 0 R >>");
  w.obj(16, "<< /Type /StructTreeRoot /K 3 0 R /ParentTree 1 0 R >>");
  w.obj(17, "<< /Big (sehr viele Daten) >>");
  const { res, objs } = await importEmit(pdf(w, "<< /Size 18 /Root 1 0 R >>"), 1, undefined, OPTS, false);
  assert.equal(objs.size, 3, "Form, Schrift, Form 8 – nichts sonst");
  const form = objs.get(1).dict, font = [...objs.values()].find((o) => o.s.includes("/BaseFont")).s, fm = [...objs.values()].find((o) => o.s.includes("/Me ")).s;
  assert.match(form, /\/Group <<\/Type \/Group \/S \/Transparency \/CS \/DeviceRGB \/I true >>/);
  assert.match(form, /\/Properties <<\/S1 <<\/Type \/StructElem \/P null \/Pg null >> \/S2 null \/Back null >>/);
  assert.match(font, /\/Page null \/Cat null \/Self (\d+) 0 R/);
  assert.equal(+/\/Self (\d+) 0 R/.exec(font)[1], +/^(\d+) 0 obj/.exec(font)[1]);
  assert.equal(+/\/Me (\d+) 0 R/.exec(fm)[1], +/^(\d+) 0 obj/.exec(fm)[1], "Kreis über die eigene Nummer");
  assert.match(fm, /\/Back null/);
  assert.doesNotMatch([...objs.values()].map((o) => o.s).join(""), /Annot|PieceInfo|sehr viele|StructTreeRoot/);
  assert.equal(res.forms[0].damaged, false);
});

test("pdfimport: Filter der Inhalts-Streams – ASCII85+Flate, ASCIIHex, LZW (EarlyChange 1 und 0), RunLength, Prädiktoren, Verweise", async () => {
  let big = "";
  for (let k = 0; big.length < 30000; k++) big += `BT /F1 ${8 + (k % 7)} Tf ${k % 500} ${(k * 37) % 800} Td (Wort ${k} ${(k * 7919) % 104729}) Tj ET\n`;
  const content = lat(text("Filter") + "\n" + big);
  const pad = (b, n) => Buffer.concat([b, Buffer.alloc((n - (b.length % n)) % n, 32)]);
  const hex = content.toString("hex").replace(/.{1,64}/g, "$& \n");
  const cases = [
    ["/Filter [/ASCII85Decode /FlateDecode]", lat(a85Encode(deflateSync(content))), content],
    ["/Filter /A85", lat("<~" + a85Encode(content)), content],
    ["/Filter /ASCIIHexDecode", lat(hex + ">"), content],
    ["/Filter /AHx", lat(content.toString("hex") + "4"), Buffer.concat([content, Buffer.from([0x40])])],   // ungerade: letzte Ziffer mit 0 ergänzt
    ["/Filter /LZWDecode", lzwEncode(content, 1), content],
    ["/Filter /LZW /DecodeParms << /EarlyChange 0 >>", lzwEncode(content, 0), content],
    ["/Filter [/LZWDecode] /DecodeParms [<< /EarlyChange 1 >>]", lzwEncode(lat("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa abab ababab"), 1), lat("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa abab ababab")],
    ["/Filter /RunLengthDecode", rlEncode(lat("    " + text("RL") + "xxxxxxxxxx" + "-".repeat(300))), lat("    " + text("RL") + "xxxxxxxxxx" + "-".repeat(300))],
    ["/Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 16 >>", deflateSync(pngEncode(pad(content, 16), 16, [0, 1, 2, 3, 4])), pad(content, 16)],
    ["/Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /Columns 5 >>", deflateSync(pngEncode(pad(content, 15), 15, [4, 1], 3)), pad(content, 15)],
    ["/Filter /FlateDecode /DecodeParms << /Predictor 2 /Colors 3 /Columns 5 >>", deflateSync(tiffEncode(pad(content, 15), 15, 3)), pad(content, 15)],
    ["/Filter /FlateDecode /DecodeParms << /Predictor 2 /Colors 2 /BitsPerComponent 16 /Columns 3 >>", deflateSync(tiffEncode(pad(content, 12), 12, 2, 16)), pad(content, 12)],
    ["/Filter /FlateDecode /DecodeParms << /Predictor 2 /Colors 1 /BitsPerComponent 4 /Columns 6 >>", deflateSync(tiffEncode(pad(content, 3), 3, 1, 4)), pad(content, 3)],
    ["/Filter /FlateDecode /DecodeParms << /Predictor 2 /Colors 2 /BitsPerComponent 1 /Columns 12 >>", deflateSync(tiffEncode(pad(content, 3), 3, 2, 1)), pad(content, 3)],
    ["/Filter [/FlateDecode /ASCIIHexDecode]", deflateSync(lat(hex)), content],
    ["/Filter 20 0 R /DecodeParms 21 0 R", deflateSync(pngEncode(pad(content, 8), 8, [2])), pad(content, 8)],
    ["/Filter /Crypt /DecodeParms << /Name /Identity >>", content, content],
    ["/Filter [] /DecodeParms []", content, content],
  ];
  for (const [dict, data, want] of cases) {
    const w = simplePdf({ content: "" });
    w.obj(5, `<< ${dict} >>`, data);
    w.obj(20, "/FlateDecode");
    w.obj(21, "<< /Predictor 12 /Columns 8 >>");
    const { res, objs } = await importEmit(pdf(w, "<< /Size 22 /Root 1 0 R >>"), 1, undefined, OPTS, false);
    assert.equal(res.forms[0].damaged, false, dict);
    assert.equal(formData(objs, 1), str(want), dict);
  }
});

test("pdfimport: unbekannter Filter → unsupported; unlesbare Daten → damaged (der Rest der Seite bleibt); ohne inflate kein Flate", async () => {
  const page = (contents, extra = []) => {
    const w = simplePdf({ content: "" });
    w.obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents ${contents} >>`);
    for (const [n, d, s] of extra) w.obj(n, d, s);
    return pdf(w, "<< /Size 30 /Root 1 0 R >>");
  };
  const ok = [6, "<< >>", text("Bleibt")];
  for (const filter of ["/JBIG2Decode", "/DCTDecode", "[/FlateDecode /CCITTFaxDecode]", "/Unbekannt", "/Crypt /DecodeParms << /Name /StdCF >>"]) {
    const u8 = page("[6 0 R 7 0 R]", [ok, [7, `<< /Filter ${filter} >>`, "xyz"]]), imp = await pdfImport(u8, OPTS);
    assert.equal(imp.ok, true, filter);
    assert.deepEqual(await pdfImportEmit(imp, 1, null, OPTS), { ok: false, error: "unsupported" }, filter);
  }
  const zl = deflateSync(lat(text("Gekuerzt") + Array.from({ length: 400 }, (_, k) => ` (${(k * 7919) % 104729}) Tj`).join("")));
  const badSum = Buffer.from(deflateSync(lat(text("Pruefsumme")))); badSum[badSum.length - 1] ^= 0xFF;
  for (const [data, want, damaged] of [
    [Buffer.from("Das ist kein zlib"), null, true],
    [lat(a85Encode(lat("abc")).replace("~>", "v~>")), null, true],   // ASCII85 mit ungültigem Zeichen
    [badSum, "(Pruefsumme) Tj", false],                               // falsche Prüfsumme: das nachsichtige inflate hilft
    [zl.subarray(0, zl.length - 30), "(Gekuerzt) Tj", false],         // gekürzt: was lesbar ist
  ]) {
    const filt = data.toString("latin1").includes("v~>") ? "/ASCII85Decode" : "/FlateDecode";
    const { res, objs } = await importEmit(page("[6 0 R 7 0 R]", [ok, [7, `<< /Filter ${filt} >>`, data]]), 1);
    assert.equal(res.forms[0].damaged, damaged);
    const got = formData(objs, 1);
    assert.match(got, /\(Bleibt\) Tj/);
    if (want) assert.ok(got.includes(want), got.slice(0, 80));
  }
  // ohne inflate: Flate-Inhalt nicht lesbar → unsupported (die Tabelle selbst braucht keines)
  const u8 = page("7 0 R", [[7, "<< /Filter /FlateDecode >>", deflateSync(lat(text("Flate")))]]), imp = await pdfImport(u8, {});
  assert.equal(imp.ok, true);
  assert.deepEqual(await pdfImportEmit(imp, 1), { ok: false, error: "unsupported" });
  assert.equal((await pdfImportEmit(imp, 1, null, OPTS)).ok, true, "inflate beim Ausgeben nachgereicht");
  // Querverweis-Stream ohne inflate: die Datei lässt sich nicht lesen
  assert.deepEqual(await pdfImport(objStmPdf().bytes(), {}), { ok: false, error: "unsupported" });
});

test("pdfimport: Grenzen und Müll – maxPages, maxObjects, maxDecoded, leere und kaputte Dateien, tiefe Schachtelung, Kreise", async () => {
  const many = new Pdf();
  many.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  many.obj(2, `<< /Type /Pages /Kids [${[3, 4, 5, 6, 7].map((n) => n + " 0 R").join(" ")}] /Count 5 >>`);
  for (const n of [3, 4, 5, 6, 7]) many.obj(n, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>");
  const five = pdf(many, "<< /Size 8 /Root 1 0 R >>");
  assert.equal((await pdfImport(five, OPTS)).n, 5);
  assert.deepEqual(await pdfImport(five, { ...OPTS, maxPages: 4 }), { ok: false, error: "too_big" });
  assert.equal((await pdfImport(five, { ...OPTS, maxPages: 5 })).n, 5);
  assert.deepEqual(await pdfImport(five, { ...OPTS, maxObjects: 3 }), { ok: false, error: "too_big" });
  const imp3 = await pdfImport(threePages(), OPTS);
  assert.deepEqual(await pdfImportEmit(imp3, 1, null, { maxObjects: 2 }), { ok: false, error: "too_big" });
  assert.deepEqual(await pdfImportEmit(imp3, 1, [1], { maxDecoded: 10 }), { ok: false, error: "too_big" });
  // Aufrufe mit falschen Angaben
  assert.deepEqual(await pdfImportEmit(imp3, 0), { ok: false, error: "broken" });
  assert.deepEqual(await pdfImportEmit(imp3, 1.5), { ok: false, error: "broken" });
  assert.deepEqual(await pdfImportEmit(imp3, 1, [3]), { ok: false, error: "broken" });
  assert.deepEqual(await pdfImportEmit(imp3, 1, [-1]), { ok: false, error: "broken" });
  assert.deepEqual(await pdfImportEmit(imp3, 1, "0"), { ok: false, error: "broken" });
  assert.deepEqual(await pdfImportEmit({ ok: false, error: "encrypted" }, 1), { ok: false, error: "encrypted" });
  assert.deepEqual(await pdfImportEmit(null, 1), { ok: false, error: "broken" });
  // leere, fremde und kaputte Dateien
  for (const bad of [new Uint8Array(0), lat("%PDF-1.4\n%%EOF\n"), lat("Hallo Welt"), Uint8Array.from({ length: 5000 }, (_, k) => (k * 7919) % 251),
    lat("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\ntrailer << /Root 1 0 R >>\n"), lat("%PDF-1.4\n1 0 obj\n[[[[\n")]) {
    assert.deepEqual(await pdfImport(bad, OPTS), { ok: false, error: "broken" }, str(bad).slice(0, 30));
  }
  for (const v of [undefined, null, "%PDF-1.4", [37, 80], {}]) assert.deepEqual(await pdfImport(v, OPTS), { ok: false, error: "broken" });
  assert.equal((await pdfImport(threePages().buffer, OPTS)).n, 3, "ArrayBuffer geht auch");
  const empty = new Pdf();
  empty.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  empty.obj(2, "<< /Type /Pages /Kids [] /Count 0 >>");
  assert.deepEqual(await pdfImport(pdf(empty, "<< /Size 3 /Root 1 0 R >>"), OPTS), { ok: false, error: "empty" });
  // tiefe Schachtelung in einer Ressource: das Objekt ist unlesbar (→ null), der Rest geht
  const deep = simplePdf();
  deep.obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> /Pattern << /P1 9 0 R >> >> /Contents 5 0 R >>");
  deep.obj(9, "[".repeat(100000) + "]".repeat(100000));
  const d = await importEmit(pdf(deep, "<< /Size 10 /Root 1 0 R >>"), 1);
  assert.match(d.objs.get(1).dict, /\/Pattern <<\/P1 null >>/);
  // Seitenbaum tiefer als 64 Ebenen: die Seite findet die Suche nach /Type /Page trotzdem
  const chain = new Pdf();
  chain.obj(1, "<< /Type /Catalog /Pages 100 0 R >>");
  for (let k = 100; k < 200; k++) chain.obj(k, `<< /Type /Pages /Kids [${k + 1} 0 R] /Count 1 >>`);
  chain.obj(200, "<< /Type /Page /Parent 199 0 R /MediaBox [0 0 50 50] >>");
  const ch = await pdfImport(pdf(chain, "<< /Size 201 /Root 1 0 R >>"), OPTS);
  assert.equal(ch.n, 1);
  // /Prev auf sich selbst, /XRefStm im Kreis, Querverweis-Stream mit /W [0 0 0] und riesigem /Index
  const loop = simplePdf(), at = loop.len;
  loop.xref(`<< /Size 6 /Root 1 0 R /Prev ${at} /XRefStm ${at} >>`);
  assert.equal((await pdfImport(loop.bytes(), OPTS)).n, 1);
  const zw = objStmPdf({ w: [0, 0, 0] });
  assert.equal((await pdfImport(zw.bytes(), OPTS)).n, 1, "Wiederherstellung über die Objekt-Streams");
  const s = str(objStmPdf().bytes());
  const huge = lat(s.replace(/\/Index \[[^\]]*\]/, "/Index [0 999999999 5 999999999]"));
  assert.equal((await pdfImport(huge, OPTS)).n, 1);
});

test("pdfimport: Schutz vor Dateien, die viel Arbeit machen – Streams ohne endstream, offene Zeichenketten, gepackte Bomben", async () => {
  const fast = async (what, fn) => { const t0 = Date.now(), r = await fn(); assert.ok(Date.now() - t0 < 4000, `${what}: ${Date.now() - t0} ms`); return r; };
  // 20 000 Streams ohne „endstream“ (jede Suche liefe sonst bis zum Dateiende) und ohne Tabelle
  let s = "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n" +
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>\nendobj\n";
  for (let k = 10; k < 20010; k++) s += `${k} 0 obj\n<< /Length 999999 >>\nstream\nabc\nendobj\n`;
  const r1 = await fast("ohne endstream", () => pdfImport(lat(s), OPTS));
  assert.equal(r1.n, 1);
  // 20 000 Objekte mit offener Zeichenkette (jedes läse bis zum Dateiende): Budget → too_big statt Minuten
  let t = "%PDF-1.7\n";
  for (let k = 1; k < 20000; k++) t += `${k} 0 obj\n(offen ${k}\nendobj\n`;
  const r2 = await fast("offene Zeichenketten", () => pdfImport(lat(t), OPTS));
  assert.deepEqual(r2, { ok: false, error: "too_big" });
  // 60 Querverweis-Streams in einer /Prev-Kette, jeder entpackt 8 MB: Budget → too_big
  const f = new Pdf(), bomb = deflateSync(Buffer.alloc(8 * 1024 * 1024));
  let prev = null;
  for (let k = 0; k < 60; k++) {
    const at = f.len;
    f.obj(100 + k, `<< /Type /XRef /Size 200 /W [1 4 2] /Index [0 1] /Filter /FlateDecode${prev === null ? "" : ` /Prev ${prev}`} >>`, bomb);
    prev = at;
  }
  f.raw(`startxref\n${prev}\n%%EOF\n`);
  const r3 = await fast("gepackte Querverweis-Streams", () => pdfImport(f.bytes(), OPTS));
  assert.deepEqual(r3, { ok: false, error: "too_big" });
  // 300 Seiten mit demselben Inhalt, der auf 60 MB entpackt: einmal entpackt, nach zwei Seiten zusammen über maxTotal → too_big
  const w = new Pdf();
  w.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  const kids = Array.from({ length: 300 }, (_, k) => 10 + k);
  w.obj(2, `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count 300 /MediaBox [0 0 100 100] >>`);
  for (const k of kids) w.obj(k, "<< /Type /Page /Parent 2 0 R /Contents 3 0 R >>");
  w.obj(3, "<< /Filter /FlateDecode >>", deflateSync(Buffer.alloc(60 * 1024 * 1024, 32)));
  const imp = await pdfImport(pdf(w, "<< /Size 310 /Root 1 0 R >>"), OPTS);
  assert.equal(imp.n, 300);
  const r4 = await fast("Bombe auf allen Seiten", () => pdfImportEmit(imp, 1, null, OPTS));
  assert.deepEqual(r4, { ok: false, error: "too_big" });
  // zwei Seiten passen (gemeinsamer Inhalt nur einmal entpackt), mit kleinerem maxTotal nicht mehr
  assert.equal((await pdfImportEmit(imp, 1, [0, 1], OPTS)).ok, true);
  assert.deepEqual(await pdfImportEmit(imp, 1, [0, 1], { maxTotal: 100 * 1024 * 1024 }), { ok: false, error: "too_big" });
  // Kids mit 300 000 gleichen Verweisen
  const many = new Pdf();
  many.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  many.obj(2, `<< /Type /Pages /Kids [${"3 0 R ".repeat(300000)}] /Count 1 >>`);
  many.obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>");
  const r5 = await fast("Kids mit gleichen Verweisen", () => pdfImport(pdf(many, "<< /Size 4 /Root 1 0 R >>"), OPTS));
  assert.deepEqual(r5, { ok: false, error: "too_big" });
});

// kleiner Zufallsgenerator mit festem Startwert (reproduzierbar)
function rng(seed) { let x = seed >>> 0; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
test("pdfimport: zufällig beschädigte Dateien – nie eine Ausnahme, nie hängen, jede Ausgabe in sich stimmig", async () => {
  const bases = [pdf(simplePdf()), objStmPdf({ types: [0, 1, 2, 3, 4] }).bytes(), threePages()];
  const r = rng(20261202);
  let ok = 0, fail = 0;
  const t0 = Date.now();
  for (let k = 0; k < 450; k++) {
    const b = Buffer.from(bases[k % bases.length]), m = Math.floor(r() * 6);
    let u;
    if (m === 0) { u = Buffer.from(b); for (let x = 0; x < 1 + r() * 8; x++) u[Math.floor(r() * u.length)] = Math.floor(r() * 256); }
    else if (m === 1) u = b.subarray(0, Math.floor(r() * b.length));
    else if (m === 2) { const a = Math.floor(r() * b.length), l = Math.floor(r() * 200); u = Buffer.concat([b.subarray(0, a), b.subarray(a + l)]); }
    else if (m === 3) { const a = Math.floor(r() * b.length), l = Math.floor(r() * 200); u = Buffer.concat([b.subarray(0, a), b.subarray(a - l < 0 ? 0 : a - l, a), b.subarray(a)]); }
    else if (m === 4) { u = Buffer.from(b); const a = Math.floor(r() * u.length); u.fill("0123456789 R<<>>[]()/%"[Math.floor(r() * 22)].charCodeAt(0), a, Math.min(u.length, a + Math.floor(r() * 40))); }
    else u = Buffer.concat([b, b.subarray(Math.floor(r() * b.length))]);
    const imp = await pdfImport(new Uint8Array(u), OPTS);
    assert.equal(typeof imp.ok, "boolean");
    if (!imp.ok) { fail++; assert.ok(["encrypted", "broken", "unsupported", "empty", "too_big"].includes(imp.error), imp.error); continue; }
    const res = await pdfImportEmit(imp, 5, null, { inflate, deflate });
    if (!res.ok) { fail++; assert.ok(["unsupported", "too_big", "broken"].includes(res.error), res.error); continue; }
    checkEmit(res, 5);
    ok++;
  }
  assert.ok(ok > 100 && fail > 10, `${ok} gelesen, ${fail} abgelehnt`);
  assert.ok(Date.now() - t0 < 20000, "zu langsam");
});

/* ---------- Ende zu Ende: die Formen in einer neuen PDF-Datei, gelesen von poppler ---------- */
// je Form eine Seite (MediaBox = Rahmen, /Rotate wie im Original), die sie mit „q 1 0 0 1 0 0 cm /Fx Do Q“ zeichnet; first = 3 + 2·Formen
function outPdf(res, first) {
  const n = res.forms.length, w = new Pdf();
  assert.equal(first, 3 + 2 * n);
  w.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  w.obj(2, `<< /Type /Pages /Kids [${res.forms.map((_, k) => `${3 + 2 * k} 0 R`).join(" ")}] /Count ${n} >>`);
  res.forms.forEach((f, k) => {
    w.obj(3 + 2 * k, `<< /Type /Page /Parent 2 0 R /MediaBox [${f.box.join(" ")}] /Rotate ${f.rotate} /Resources << /XObject << /Fx ${f.num} 0 R >> >> /Contents ${4 + 2 * k} 0 R >>`);
    w.obj(4 + 2 * k, "<< >>", "q 1 0 0 1 0 0 cm /Fx Do Q");
  });
  res.chunks.forEach((c, k) => { w.off.set(first + k, w.len); w.raw(c); });
  w.xref(`<< /Size ${res.next} /Root 1 0 R >>`);
  return w.bytes();
}
async function importOut(u8, pages, opts = { inflate, deflate }) {
  const imp = await pdfImport(u8, opts);
  assert.equal(imp.ok, true, "Import: " + imp.error);
  const n = pages ? pages.length : imp.n, first = 3 + 2 * n, res = await pdfImportEmit(imp, first, pages, opts);
  checkEmit(res, first);
  return { imp, res, out: outPdf(res, first) };
}
const has = (cmd) => !spawnSync(cmd, ["-v"]).error;
const POPPLER = has("pdfinfo") && has("pdftotext") && has("pdftoppm");
const tmp = mkdtempSync(join(tmpdir(), "pdfimport-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
let fileNo = 0;
function tmpPdf(u8) { const f = join(tmp, `f${++fileNo}.pdf`); writeFileSync(f, u8); return f; }
// strict: poppler darf nichts bemängeln (Fehler im Aufbau meldet es auf stderr) – für die neuen Dateien; die Originale sind teils absichtlich kaputt
function run(cmd, args, strict) {
  const r = spawnSync(cmd, args, { maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, cmd + ": " + r.stderr);
  if (strict) assert.doesNotMatch(r.stderr.toString(), /error|warning/i, cmd + ": " + r.stderr);
  return r;
}
const pages = (u8, strict = true) => +/Pages:\s+(\d+)/.exec(run("pdfinfo", [tmpPdf(u8)], strict).stdout.toString())[1];
const textOf = (u8, p, strict = true) => run("pdftotext", ["-cropbox", "-f", String(p), "-l", String(p), "-enc", "UTF-8", tmpPdf(u8), "-"], strict).stdout.toString("utf8").replace(/\s+/g, " ");
function render(u8, p, strict = true, dpi = 36) {   // Seite p (sichtbarer Bereich = CropBox) als Graustufenbild (PGM)
  const out = join(tmp, `r${++fileNo}`);
  run("pdftoppm", ["-cropbox", "-r", String(dpi), "-gray", "-f", String(p), "-l", String(p), "-singlefile", tmpPdf(u8), out], strict);
  const b = readFileSync(out + ".pgm"), m = /^P5\s(\d+)\s(\d+)\s255\s/.exec(b.toString("latin1", 0, 40));
  return { w: +m[1], h: +m[2], data: b.subarray(m[0].length) };
}
// Original und übernommene Seite sehen gleich aus (gleiche Größe, mittlere Abweichung unter 1 von 255) und sind nicht leer
function sameLook(orig, out, what) {
  assert.equal(out.w, orig.w, what + ": Breite");
  assert.equal(out.h, orig.h, what + ": Höhe");
  let sum = 0, dark = 0;
  for (let k = 0; k < orig.data.length; k++) { sum += Math.abs(orig.data[k] - out.data[k]); if (orig.data[k] < 160) dark++; }
  assert.ok(sum / orig.data.length < 1, `${what}: mittlere Abweichung ${(sum / orig.data.length).toFixed(2)}`);
  assert.ok(dark > 20, what + ": Seite nicht leer");
}

test("pdfimport: Ende zu Ende – erzeugte Testdateien als Formen in einer neuen PDF-Datei (pdfinfo, pdftotext, pdftoppm)", async (t) => {
  if (!POPPLER) { t.skip("poppler (pdfinfo, pdftotext, pdftoppm) fehlt"); return; }
  const files = [
    ["einfach", pdf(simplePdf()), [["Hallo"]]],
    ["Objekt-Streams", objStmPdf({ types: [0, 1, 2, 3, 4], content: text("Objektstrom", 40, 300) }).bytes(), [["Objektstrom"]]],
    ["drei Seiten", threePages(), [["Eins"], ["Zwei"], ["Drei"]]],
    ["Wiederherstellung", pdf(simplePdf({ content: text("Gerettet") }), undefined, { shift: 11 }), [["Gerettet"]]],
  ];
  // gedrehte und beschnittene Seiten
  const w = new Pdf();
  w.obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  w.obj(2, "<< /Type /Pages /Kids [3 0 R 6 0 R 7 0 R] /Count 3 /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 595 842] >>");
  w.obj(3, "<< /Type /Page /Parent 2 0 R /Rotate 90 /Contents 5 0 R >>");
  w.obj(4, FONT);
  w.obj(5, "<< >>", text("Gedreht", 100, 500) + " 0 0 1 rg 100 100 200 150 re f");
  w.obj(6, "<< /Type /Page /Parent 2 0 R /Rotate 270 /CropBox [50 60 400 500] /Contents 8 0 R >>");
  w.obj(7, "<< /Type /Page /Parent 2 0 R /Rotate -180 /MediaBox [100 100 400 300] /Contents 9 0 R >>");
  w.obj(8, "<< /Filter /FlateDecode >>", deflateSync(lat(text("Beschnitten", 60, 400) + " 1 0 0 rg 0 0 300 300 re f")));
  w.obj(9, "<< /Filter [/ASCII85Decode /LZWDecode] >>", lat(a85Encode(lzwEncode(lat(text("Kopfstand", 120, 200, 18) + " 0 0 0 RG 4 w 100 100 m 400 300 l S")))));
  files.push(["gedreht", pdf(w, "<< /Size 10 /Root 1 0 R >>"), [["Gedreht"], ["Beschnitten"], ["Kopfstand"]]]);
  for (const [what, u8, words] of files) {
    const { res, out } = await importOut(u8);
    assert.equal(pages(out), words.length, what);
    assert.equal(pages(u8, false), words.length, what);
    for (let p = 1; p <= words.length; p++) {
      const txt = textOf(out, p);
      for (const word of words[p - 1]) assert.ok(txt.includes(word), `${what} S. ${p}: ${txt}`);
      sameLook(render(u8, p, false), render(out, p), `${what} S. ${p}`);
    }
    assert.ok(res.forms.every((f) => !f.damaged));
  }
});

const FIX = (name) => new Uint8Array(readFileSync(new URL("../fixtures/pdfimport/" + name, import.meta.url)));
test("pdfimport: echte Dateien aus reportlab, qpdf (Objekt-Streams, linearisiert) und pypdf (Nachtrag als Querverweis-Stream)", async (t) => {
  const A4 = [0, 0, 595.2756, 841.8898];
  const cases = [
    ["rl-zwei-seiten.pdf", [[A4, 0], [[36, 36, 800, 560], 90]]],
    ["qpdf-objstm-linear.pdf", [[A4, 0], [[36, 36, 800, 560], 90]]],
    ["pypdf-nachtrag.pdf", [[A4, 90], [[100, 100, 700, 500], 90]]],
  ];
  const words = [["Arbeitsblatt Wasserkreislauf", "Größe, Übung, Straße", "Eingebettete Schrift Vera: Wolke Regen Fluss"], ["Seite zwei: Meer See Grundwasser", "Vera auf Seite zwei"]];
  for (const [name, want] of cases) {
    const u8 = FIX(name);
    assert.ok(u8.length < 60 * 1024, name + " klein");
    const imp = await pdfImport(u8, OPTS);
    assert.equal(imp.ok, true, name + ": " + imp.error);
    assert.equal(imp.doc.scan, null, name + ": allein über die Querverweise");
    assert.deepEqual(imp.doc.pages.map((p) => [p.box, p.rotate]), want, name);
    const res = await pdfImportEmit(imp, 7, null, { deflate }), objs = checkEmit(res, 7);
    assert.ok(res.forms.every((f) => !f.damaged), name);
    const all = [...objs.values()].map((o) => o.s).join("\n");
    for (const part of ["/FontFile2", "/ToUnicode", "/Subtype /Image", "/BaseFont /Helvetica"]) assert.ok(all.includes(part), `${name}: ${part}`);
    if (!POPPLER) continue;
    const { out } = await importOut(u8);
    assert.equal(pages(out), 2);
    for (let p = 1; p <= 2; p++) {
      const txt = textOf(out, p);
      for (const word of words[p - 1]) assert.ok(txt.includes(word), `${name} S. ${p}: ${txt}`);
      sameLook(render(u8, p, false), render(out, p), `${name} S. ${p}`);
    }
    // die neue Datei lässt sich selbst wieder übernehmen (Formen in Formen)
    const again = await importOut(out);
    assert.equal(pages(again.out), 2);
    sameLook(render(u8, 2, false), render(again.out, 2), name + " zweimal übernommen");
  }
  if (!POPPLER) t.skip("poppler fehlt – nur ohne Ende-zu-Ende-Vergleich geprüft");
});
