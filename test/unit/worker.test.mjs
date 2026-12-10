// Worker-Test ohne wrangler: worker/index.js im Prozess, D1 als node:sqlite-Nachbau, Mock-KI auf freiem Port.
// Prüft API-Vertrag, Verschlüsselung at rest, Schlüsselwechsel, IP-getrennte Sperren und ≤ 50 D1-Abfragen je Request.
// KI-Feedback seit dem 02.12.2026 (Wunsch der Lehrkraft): die KI gleicht die Antwort mit der bestätigten Checkliste ab (je Punkt erfüllt
// oder nicht), dazu „Ausführlichere Hinweise“; nach der Abgabe keine finale KI-Rückmeldung mehr, sondern die Lösungen (POST /api/solution).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../../worker/index.js";
import { startMockAI, expectedCheck, expectedCheckState, expectedChecklist, expectedHint, expectedSolution, mockAIBinding, parsePrompt } from "../mock-ai.mjs";
import { RATE, LIMITS, cleanFileName, sha256Hex, bucketOf, sealSecret, REPLACE_WINDOW_MS } from "../../worker/lib.js";
import { nextUtcMidnight, TTL, CHECK_SYSTEM, HINT_SYSTEM, SOLUTION_SYSTEM, CHECKLIST_SYSTEM, buildCheckMessages, NO_SOLUTION_NOTE, WIPPE_FIXED } from "../../worker/ai.js";
import { makePng } from "../png.mjs";
import { createTeacher, makeEnvelope, openEnvelope, openPrivateKey, deriveTeacherKeys, b64 } from "../smoke.mjs";
import { installWebSocketPair, fakeLiveNamespace } from "../live-fake.mjs";
import { LIVE, CLOSE } from "../../worker/live.js";

/* ---------- D1-Nachbau (gleiche Aufrufform wie die Workers-API) ---------- */
function makeD1() {
  const db = new DatabaseSync(":memory:");
  const d1 = { db, queries: 0, fail: null, failIf: null };   // failIf(sql) → true: nur diese Anweisung scheitert
  const exec = (sql, args) => {
    d1.queries++;
    if (d1.fail) throw new Error(d1.fail);
    if (d1.failIf && d1.failIf(sql)) throw new Error("D1_ERROR: simulierter Fehler");
    const st = db.prepare(sql);
    const isSelect = /^\s*(select|with|pragma)\b/i.test(sql);
    if (isSelect || /\breturning\b/i.test(sql)) {
      const rows = st.all(...args).map((r) => ({ ...r }));
      return { results: rows, success: true, meta: { changes: isSelect ? 0 : rows.length } };
    }
    const i = st.run(...args);
    return { results: [], success: true, meta: { changes: Number(i.changes), last_row_id: Number(i.lastInsertRowid) } };
  };
  const stmt = (sql, args = []) => ({
    sql, args, bind: (...a) => stmt(sql, a),
    first: async (col) => { const r = exec(sql, args).results[0] ?? null; return col ? (r ? r[col] : null) : r; },
    all: async () => exec(sql, args), run: async () => exec(sql, args),
  });
  d1.prepare = (sql) => stmt(sql);
  d1.batch = async (list) => {
    db.exec("BEGIN");
    try { const out = list.map((s) => exec(s.sql, s.args)); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; }
  };
  return d1;
}

const d1 = makeD1();
const SECRET = b64(crypto.getRandomValues(new Uint8Array(32)));
let assetsCalls = 0;
const ASSETS = { fetch: async () => { assetsCalls++; return new Response("<!doctype html><title>Feibeitsblatt</title>", { headers: { "content-type": "text/html" } }); } };
const ENV = { DB: d1, ASSETS, SETTINGS_SECRET: SECRET };
let mock, maxQueries = 0, maxQueriesAt = "";

async function call(method, path, { body, auth, ip = "198.51.100.1", env = ENV, raw, nocount } = {}) {
  const headers = { "CF-Connecting-IP": ip };
  if (body !== undefined || raw !== undefined) headers["content-type"] = "application/json";
  if (auth) headers.authorization = "Bearer " + auth;
  const req = new Request("https://feibeitsblatt.example.workers.dev" + path,
    { method, headers, body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body) });
  d1.queries = 0;
  const waits = [];
  const res = await worker.fetch(req, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  const text = await res.text();
  if (!nocount) {   // nocount: parallele Aufrufe teilen sich den Zähler (nur je Aufruf aussagekräftig)
    if (d1.queries > maxQueries) { maxQueries = d1.queries; maxQueriesAt = method + " " + path.replace(/\?.*/, ""); }
    assert.ok(d1.queries <= 50, path + ": " + d1.queries + " D1-Abfragen");
  }
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, text, json, queries: d1.queries };
}
const settingsRow = (key) => { const r = d1.db.prepare("SELECT value FROM settings WHERE key=?").get(key); return r ? JSON.parse(r.value) : null; };

let T, auth, code;
const PASSWORD = "Unit-Test-Passwort 42";
const tasks = [
  { text: "Erkläre die Photosynthese.", solution: "- Photosynthese braucht Licht\n- Chloroplasten sind beteiligt\n- Sauerstoff entsteht" },
  { text: "Deine Meinung?", solution: "" },
];
// Bestätigte Checkliste des Haupt-Blattes (Aufgabe 2 ohne Punkte, also ohne KI-Feedback). Die Mock-KI hält einen Punkt für erfüllt, wenn die
// Antwort sein letztes bedeutungstragendes Wort enthält – hier Licht, Chloroplasten, Sauerstoff (expectedCheck sagt es voraus)
const CK = [["Du nennst das Licht.", "Du nennst die Chloroplasten.", "Du nennst den Sauerstoff."], []];
const NO_CK_NOTE = "Zu dieser Aufgabe hat deine Lehrkraft (noch) keine Checkliste bestätigt – deshalb gibt es hier kein KI-Feedback.";
const AI_SOURCE = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";
// Erwartete Ergebnisse je Aufgabe: Format v2 ({kind:"list", points, ok, wrong, ai}) bzw. das Altformat {covered, missing} für ältere, noch
// geöffnete Seiten (Anfrage ohne v); ohne bestätigte Punkte der Hinweis
const v2List = (points, answer) => ({ kind: "list", points, ok: expectedCheck(points, answer), wrong: expectedCheckState(points, answer).map((x) => x === "wrong"), ai: true });
const oldList = (points, answer) => { const ok = expectedCheck(points, answer); return { covered: points.filter((_, k) => ok[k]), missing: points.filter((_, k) => !ok[k]) }; };
const OLD_NOTE = { covered: [], missing: [], note: NO_SOLUTION_NOTE };
const oldResults = (cks, answers) => cks.map((p, i) => (p && p.length ? oldList(p, answers[i]) : OLD_NOTE));
const v2Results = (cks, answers) => cks.map((p, i) => (p && p.length ? v2List(p, answers[i]) : { note: NO_CK_NOTE }));
// Checkliste bestätigen (PUT, Lehrkraft): je Aufgabe die Punkte (leer = keine)
async function confirmChecklist(c, points, extra = {}) {
  const r = await call("PUT", "/api/teacher/sheets/" + c + "/checklist", { auth, body: { ai: false, ...extra, tasks: points.map((p, i) => ({ n: i + 1, points: p })) } });
  assert.equal(r.status, 200, r.text);
  return r.json.final;
}
// Vorschlag der Mock-KI für eine Checkliste: je Text-, Tabellen- und Foto-Aufgabe ein Punkt je Zeile der Erwartungen (ohne Erwartungen aus der
// Aufgabenstellung), Weltkarte und Lückentext nie
const ckType = (t) => (t.answer && t.answer.type) || "text";
const mockDraftPoints = (list) => list.map((t) => (["text", "table", "photo"].includes(ckType(t)) ? expectedChecklist((ckType(t) === "photo" ? "" : String(t.solution || "").trim()) || t.text) : []));

before(async () => { mock = await startMockAI({ port: 0 }); T = await createTeacher(PASSWORD, 100000); auth = T.authKey; });
after(async () => { await mock.close(); });

test("static pages go to ASSETS, /api/health works without D1", async () => {
  const res = await worker.fetch(new Request("https://x.workers.dev/"), ENV, { waitUntil() {} });
  assert.equal(res.status, 200); assert.equal(assetsCalls, 1);
  await worker.fetch(new Request("https://x.workers.dev/apifoo"), ENV, { waitUntil() {} });
  assert.equal(assetsCalls, 2);
  const h = await call("GET", "/api/health");
  assert.deepEqual(h.json, { ok: true, service: "feibeitsblatt" }); assert.equal(h.queries, 0);
  const n = await call("GET", "/api");
  assert.equal(n.status, 404); assert.equal(n.json.code, "not_found");
});

test("setup, door, login", async () => {
  let r = await call("POST", "/api/teacher/door", { body: { doorCode: "1104" } });
  assert.deepEqual(r.json, { ok: true, setup: false, kdf: null });
  r = await call("POST", "/api/teacher/setup", { body: { doorCode: 1104, authKey: auth, kdf: T.kdf, publicKey: T.publicKey, encPrivateKey: T.encPrivateKey } });
  assert.deepEqual(r.json, { ok: true });
  const stored = settingsRow("teacher");
  assert.equal(stored.authHash.length, 64); assert.equal(JSON.stringify(stored).includes(auth), false, "authKey nie im Klartext");
  // Neuinstallation (noch keine Blätter): automatische Löschung nach 30 Tagen als Vorgabe (auto); keine Angaben einer Schule
  const pv = settingsRow("privacy");
  assert.deepEqual(Object.keys(pv).sort(), ["auto", "retentionDays", "updatedAt", "v"]);
  assert.deepEqual({ v: pv.v, d: pv.retentionDays, auto: pv.auto }, { v: 1, d: 30, auto: true });
  r = await call("POST", "/api/teacher/door", { body: { doorCode: "1104" } });
  assert.deepEqual(r.json.kdf, T.kdf);
  const k = await deriveTeacherKeys(PASSWORD, r.json.kdf);
  r = await call("POST", "/api/teacher/login", { auth: k.authKey });
  assert.equal(r.status, 200);
  await openPrivateKey(k.encKey, r.json.encPrivateKey);
  r = await call("POST", "/api/teacher/login", { auth: "kein-base64" });
  assert.equal(r.status, 401); assert.equal(r.json.error, "Passwort falsch.");
  r = await call("POST", "/api/teacher/login", { auth: b64(new Uint8Array(32)) });
  assert.equal(r.status, 401);
});

test("custom door code via env.TEACHER_DOOR_CODE", async () => {
  const env = { ...ENV, TEACHER_DOOR_CODE: "7777" };
  assert.equal((await call("POST", "/api/teacher/door", { body: { doorCode: "1104" }, env, ip: "198.51.100.77" })).status, 403);
  assert.equal((await call("POST", "/api/teacher/door", { body: { doorCode: "7777" }, env, ip: "198.51.100.77" })).json.setup, true);
});

test("AI settings: preselected Workers AI is not active until saved; custom key encrypted at rest, key never returned", async () => {
  let r = await call("GET", "/api/teacher/ai", { auth });
  assert.deepEqual({ p: r.json.provider, k: r.json.hasKey, h: r.json.keyHint, l: r.json.label, ready: r.json.ready, saved: r.json.saved, kl: r.json.keyless },
    { p: "cloudflare", k: false, h: "", l: "Cloudflare Workers AI", ready: false, saved: false, kl: true });
  assert.equal(r.json.keyError, "Noch nicht gespeichert – bitte Anbieter wählen und „Speichern“ klicken.");
  assert.equal(r.json.quotaUntil, null); assert.deepEqual(r.json.usage, { day: new Date().toISOString().slice(0, 10), requests: 0, neurons: 0, limit: 10000 });
  r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-SECRET-1234" } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.keyHint, "…1234"); assert.equal(r.text.includes("SECRET"), false);
  const s = settingsRow("ai");
  assert.equal(s.apiKey, undefined); assert.ok(s.apiKeyEnc.iv && s.apiKeyEnc.ct);
  assert.equal(JSON.stringify(s).includes("SECRET"), false);
  assert.deepEqual(s.fallbacks, ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "qwen/qwen3-32b"]);
  r = await call("POST", "/api/teacher/ai/test", { auth });
  assert.equal(r.json.sample, "Verbindung steht.");
});

test("sheets: create, list, public view never contains solutions; KI-Feedback erst mit bestätigter Checkliste (aiTasks, ckOpen)", async () => {
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Bio", tasks } });
  assert.equal(r.status, 200, r.text);
  code = r.json.code;
  const want = (aiTasks) => ({ code, title: "Bio", tasks: tasks.map((t) => ({ text: t.text, textFmt: [], material: [], videos: [], images: [], files: [], answer: { type: "text" } })), publicKey: T.publicKey,
    aiFeedback: aiTasks.length > 0, aiTasks, aiProvider: "127.0.0.1:" + mock.port,
    aiRecipients: [{ id: "custom:127.0.0.1:" + mock.port, label: "127.0.0.1:" + mock.port + " (Betreiber und Sitz: vom Betreiber dieser Seite zu prüfen)", transfer: "vom Betreiber dieser Seite beim Anbieter zu prüfen" }],
    // die Neuinstallation (Setup ohne Blätter) löscht nach 30 Tagen (updatedAt/auto bleiben intern); keine Wartezeit auf eine finale
    // KI-Rückmeldung mehr (finalWaitSec entfällt)
    privacy: { retentionDays: 30 }, escape: null,
    // Live-Bearbeiten: Stand, Kennungen der Aufgaben (ohne gespeicherte die Stelle), nicht gerade in Bearbeitung
    version: 1, tids: ["n1", "n2"], editing: false });
  // frisch angelegt: ohne bestätigte Checkliste kein KI-Feedback – auch nicht zu einer Aufgabe mit Vorschlägen für die Checkliste
  r = await call("GET", "/api/sheet/" + code.slice(0, 3).toLowerCase() + "-" + code.slice(3));
  assert.deepEqual(r.json.sheet, want([]));
  assert.equal(/Chloroplasten|Sauerstoff|solution/.test(r.text), false);
  r = await call("GET", "/api/teacher/sheets", { auth });
  // ckOpen: Text- und Tabellenaufgaben ohne bestätigten Punkt (dazu gibt es kein KI-Feedback); solution: bestätigter Lösungsteil
  assert.deepEqual(r.json.sheets.map((s) => [s.code, s.title, s.taskCount, s.submissionCount, s.ckOpen, s.solution]), [[code, "Bio", 2, 0, 2, false]]);
  // Checkliste bestätigt (Punkte nur zu Aufgabe 1): KI-Feedback zu Aufgabe 1; Aufgabe 2 bleibt offen
  const fin = await confirmChecklist(code, CK);
  assert.deepEqual(fin, { v: 1, ai: false, tasks: [{ n: 1, points: CK[0] }, { n: 2, points: [] }] });
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen zählen
  try { r = await call("GET", "/api/sheet/" + code); } finally { Math.random = rnd; }
  assert.deepEqual(r.json.sheet, want([1]));
  assert.equal(/Chloroplasten|Sauerstoff|Du nennst|solution/.test(r.text), false, "nie die Punkte der Checkliste");
  assert.equal(r.queries, 4, "die bestätigte Checkliste kommt aus derselben Zeile (LEFT JOIN): weiter 4 D1-Abfragen");
  r = await call("GET", "/api/teacher/sheets", { auth });
  assert.deepEqual(r.json.sheets.map((s) => [s.code, s.ckOpen, s.solution]), [[code, 1, false]]);
  r = await call("GET", "/api/teacher/sheets/" + code, { auth });
  assert.deepEqual([r.json.sheet.ckOpen, r.json.sheet.solution], [1, false]);
});

test("Escape-Room-Blatt: escape {id, name} nur beim Anlegen, in Liste, Einzelansicht und öffentlich; normale Blätter null; ungültig → 400; keine zusätzliche D1-Abfrage; Checkliste wie bei jedem Blatt", async () => {
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen zählen
  const restoreRandom = () => { Math.random = rnd; };
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Finale", tasks, escape: { id: " Powi-JG10-fastfashion ", name: "  Fast\u202eFashion ", url: "https://x.example/", extra: 1 } } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, esc = { id: "powi-jg10-fastfashion", name: "FastFashion" };
  try {
    assert.deepEqual(r.json.escape, esc);
    assert.deepEqual({ ...d1.db.prepare("SELECT escape_id, escape_name FROM sheets WHERE code=?").get(c) }, { escape_id: esc.id, escape_name: esc.name });
    r = await call("GET", "/api/teacher/sheets", { auth });
    assert.deepEqual(r.json.sheets.find((s) => s.code === c).escape, esc);
    assert.equal(r.json.sheets.find((s) => s.code === code).escape, null);
    r = await call("GET", "/api/teacher/sheets/" + c, { auth });
    assert.deepEqual(r.json.sheet.escape, esc);
    r = await call("GET", "/api/sheet/" + c);
    assert.deepEqual(r.json.sheet.escape, esc);   // nur Kennung und Name – keine Adresse, nichts Weiteres
    assert.equal(/x\.example|extra|solution|Chloroplasten/.test(r.text), false, r.text);
    const qEsc = r.queries;
    assert.equal((await call("GET", "/api/sheet/" + code)).queries, qEsc);   // dieselbe Zahl D1-Abfragen wie bei einem normalen Blatt
    assert.equal(qEsc, 4);
    // ungültige Angaben → 400 mit deutscher Meldung, nichts angelegt
    const n0 = d1.db.prepare("SELECT COUNT(*) AS n FROM sheets").get().n;
    for (const [escape, msg] of [
      [{ id: "ab", name: "X" }, /^Escape-Room: Die Kennung braucht 3 bis 60 Zeichen/],
      [{ id: "a".repeat(61), name: "X" }, /^Escape-Room: Die Kennung/],
      [{ id: "powi_jg10", name: "X" }, /^Escape-Room: Die Kennung/],
      [{ id: "powi-jg10", name: " \u200b " }, /^Escape-Room: Bitte den Namen/],
      [{ id: "powi-jg10", name: "x".repeat(81) }, /^Escape-Room: Der Name ist zu lang \(höchstens 80 Zeichen\)\.$/],
      ["FastFashion", /^Escape-Room: Die Angaben haben ein ungültiges Format\.$/],
    ]) {
      r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks, escape } });
      assert.equal(r.status, 400, JSON.stringify(escape)); assert.match(r.json.error, msg);
    }
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheets").get().n, n0);
    // Checkliste wie bei jedem Blatt (die Lehrkraft legt sie beim Anlegen jedes Blattes an): Vorschlag der KI, Speichern, öffentlich
    assert.equal((await call("GET", "/api/sheet/" + c + "/checklist")).json.code, "no_checklist");
    mock.reset();
    r = await call("POST", "/api/teacher/sheets/" + c + "/checklist", { auth, body: {} });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.generated, true);
    // Vorschlag für jede Text-Aufgabe – auch ohne Vorschläge für die Checkliste (dann aus der Aufgabenstellung)
    assert.deepEqual(r.json.draft.tasks.map((t) => t.points), [expectedChecklist(tasks[0].solution), expectedChecklist(tasks[1].text)]);
    assert.deepEqual(r.json.draft.tasks.map((t) => t.points), mockDraftPoints(tasks));
    assert.equal(mock.state.requests.length, 1); assert.equal(mock.state.requests[0].kind, "checklist");
    r = await call("PUT", "/api/teacher/sheets/" + c + "/checklist", { auth, body: { ai: true, tasks: [{ n: 1, points: ["Du nennst Licht."] }, { n: 2, points: [] }] } });
    assert.equal(r.status, 200, r.text);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_checklists WHERE sheet_code=?").get(c).n, 1);
    r = await call("GET", "/api/sheet/" + c + "/checklist");
    assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.tasks.map((t) => t.points), [["Du nennst Licht."], []]);
    assert.equal(/escape|powi|FastFashion/i.test(r.text.replace(r.json.title, "")), false, "die Checkliste nennt den Raum nicht");
    // eine von Hand verdorbene Kennung gilt als normales Blatt (nie ungeprüft ausgeliefert)
    d1.db.prepare("UPDATE sheets SET escape_id='<b>' WHERE code=?").run(c);
    assert.equal((await call("GET", "/api/sheet/" + c)).json.sheet.escape, null);
  } finally {
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    restoreRandom();
  }
});

test("sheet material: gespeichert, öffentlich und für die Lehrkraft geliefert, ungültige Links abgelehnt", async () => {
  const material = [[{ t: "Lies den " }, { t: "Auszug", f: "b" }, { t: " aufmerksam." }], [], [{ t: "Quelle", h: "https://beispiel.de/" }]];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Material", tasks: [{ text: "A", solution: "k", material }, { text: "B" }] } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code;
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.tasks.map((t) => t.material), [material, []]);
  assert.equal(/solution|musterl/i.test(r.text), false);
  r = await call("GET", "/api/teacher/sheets/" + c, { auth });
  assert.deepEqual(r.json.sheet.tasks[0], { text: "A", textFmt: [], solution: "k", material, videos: [], images: [], files: [], answer: { type: "text" } });
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks: [{ text: "A", material: [[{ t: "x", h: "javascript:alert(1)" }]] }] } });
  assert.equal(r.status, 400); assert.match(r.json.error, /^Aufgabe 1: Ein Link im Material ist ungültig/);
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks: [{ text: "A", material: "fett" }] } });
  assert.equal(r.status, 400);
  await call("DELETE", "/api/teacher/sheets/" + c, { auth });
});

test("formatierte Aufgabenstellung (textFmt): nur mit Formatierung gespeichert, öffentlich und für die Lehrkraft geliefert, die KI bekommt nur den reinen Text", async () => {
  const textFmt = [[{ t: "Erkläre mit " }, { t: "eigenen Worten", f: "b" }, { t: ", was auf " }, { t: "dieser Seite", h: "https://beispiel.de/fotosynthese" }, { t: " steht." }], [], [{ t: "Nutze das Material.", f: "iu" }]];
  const plain = "Erkläre mit eigenen Worten, was auf dieser Seite steht.\n\nNutze das Material.";
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Formatiert", tasks: [{ text: "veraltet", textFmt, solution: "Achte auf Licht und Wasser." }, { text: "B", textFmt: [[{ t: "Nur " }, { t: "Text" }]] }] } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code;
  const stored = JSON.parse(d1.db.prepare("SELECT tasks FROM sheets WHERE code=?").get(c).tasks);
  assert.deepEqual(stored.map((t) => [t.text, "textFmt" in t]), [[plain, true], ["Nur Text", false]]);   // ohne Formatierung nur der reine Text
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.tasks.map((t) => [t.text, t.textFmt]), [[plain, textFmt], ["Nur Text", []]]);
  assert.equal(/solution|Achte auf Licht/.test(r.text), false);
  r = await call("GET", "/api/teacher/sheets/" + c, { auth });
  assert.deepEqual(r.json.sheet.tasks[0], { text: plain, textFmt, solution: "Achte auf Licht und Wasser.", material: [], videos: [], images: [], files: [], answer: { type: "text" } });
  assert.deepEqual(r.json.sheet.tasks[1].textFmt, []);
  // KI: die Aufgabenstellung nur als reiner Text – ohne Formatierung und ohne Link-Adresse (Prüfung gegen die bestätigte Checkliste)
  await confirmChecklist(c, [["Du nennst das Licht."], []]);
  const before = mock.state.requests.length;
  r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Pflanzen brauchen Licht.", "x"], recipients: ["custom:127.0.0.1:" + mock.port] } });
  assert.equal(r.status, 200, r.text);
  assert.equal(mock.state.requests.length, before + 1);
  const prompt = mock.state.requests.slice(before).map((q) => q.messages.map((m) => m.content).join("\n")).join("\n");
  assert.ok(prompt.includes("### Aufgabe 1\nAufgabenstellung:\n<<<\n" + plain + "\n>>>"), prompt);
  assert.equal(/beispiel\.de|textFmt|"f":/.test(prompt), false);
  // unsichere Links, Grenzen der Aufgabenstellung, falsches Format → 400 mit deutscher Meldung
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks: [{ text: "A" }, { text: "B", textFmt: [[{ t: "B", h: "javascript:alert(1)" }]] }] } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Aufgabe 2: Ein Link in der Aufgabenstellung ist ungültig (erlaubt sind nur Adressen mit http:// oder https://).");
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks: [{ text: "A", textFmt: [[{ t: "x".repeat(LIMITS.taskText + 1), f: "b" }]] }] } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Aufgabe 1: Die Aufgabenstellung ist zu lang (höchstens 4000 Zeichen).");
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks: [{ text: "A", textFmt: "<b>A</b>" }] } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Aufgabe 1: Die Aufgabenstellung hat ein ungültiges Format.");
  await call("DELETE", "/api/teacher/sheets/" + c, { auth });
});

test("YouTube-Videos: nur Kennung, Startzeit und Titel gespeichert (nur wenn vorhanden), öffentlich und für die Lehrkraft geliefert, nie an die KI; ungültig → 400; von Hand Verdorbenes entfällt", async () => {
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen zählen
  const videos = [
    { id: "M7lc1UVf-VE", start: 90, title: " Foto\nsynthese\u202e ", url: "https://youtu.be/M7lc1UVf-VE?si=TRACKING&t=90", thumbnail: "https://i.ytimg.com/vi/M7lc1UVf-VE/0.jpg" },
    { id: "M7lc1UVf-VE", start: 90, title: "doppelt" },   // dasselbe Video mit derselben Startzeit entfällt still
    { id: "aqz-KE-bpKQ", start: 0 },
  ];
  const V = [{ id: "M7lc1UVf-VE", start: 90, title: "Foto synthese" }, { id: "aqz-KE-bpKQ" }];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Videos", tasks: [{ text: "Erkläre die Photosynthese.", solution: "Achte auf Licht.", videos }, { text: "B", videos: [] }] } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code;
  try {
    assert.equal(r.json.videoCount, 2);   // so prüft der Browser, dass der Server die Videos gespeichert hat
    const raw = d1.db.prepare("SELECT tasks FROM sheets WHERE code=?").get(c).tasks, stored = JSON.parse(raw);
    assert.deepEqual(stored[0].videos, V);
    assert.equal("videos" in stored[1], false);   // leer → wie beim Material kein Feld
    assert.equal(/si=|TRACKING|ytimg|"url"|thumbnail|youtu/.test(raw), false, raw);   // nie eine URL oder ein Vorschaubild
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheets WHERE code=?").get(c).n, 1);
    // öffentlich und für die Lehrkraft: immer eine Liste (wie material), nur {id, start?, title?}
    r = await call("GET", "/api/sheet/" + c);
    assert.deepEqual(r.json.sheet.tasks.map((t) => t.videos), [V, []]);
    assert.equal(/solution|Achte auf Licht|youtube|TRACKING|"url"/.test(r.text), false, r.text);
    assert.equal(r.queries, (await call("GET", "/api/sheet/" + code)).queries);   // keine zusätzliche D1-Abfrage
    r = await call("GET", "/api/teacher/sheets/" + c, { auth });
    assert.deepEqual(r.json.sheet.tasks.map((t) => t.videos), [V, []]);
    assert.equal(r.json.sheet.tasks[0].solution, "Achte auf Licht.");
    // ein Blatt ohne Videos meldet videoCount 0 (fehlt das Feld, ist der Worker älter)
    r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Ohne", tasks: [{ text: "A" }] } });
    assert.equal(r.json.videoCount, 0);
    await call("DELETE", "/api/teacher/sheets/" + r.json.code, { auth });
    // KI: weder Kennung noch Titel noch YouTube – weder im Vorschlag der Checkliste noch in der Prüfung gegen die bestätigte Checkliste
    const before = mock.state.requests.length;
    r = await call("POST", "/api/teacher/sheets/" + c + "/checklist", { auth, body: {} });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.generated, true);
    await confirmChecklist(c, [["Du nennst das Licht."], []]);
    r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Pflanzen brauchen Licht.", "x"], recipients: ["custom:127.0.0.1:" + mock.port] } });
    assert.equal(r.status, 200, r.text);
    const sent = mock.state.requests.slice(before);
    assert.deepEqual(sent.map((q) => q.kind), ["checklist", "check"]);
    const prompt = sent.map((q) => q.messages.map((m) => m.content).join("\n")).join("\n");
    assert.ok(prompt.includes("Erkläre die Photosynthese."), prompt);
    assert.equal(/M7lc1UVf-VE|aqz-KE-bpKQ|youtu|Foto synthese|Video/i.test(prompt), false, prompt);
    // ungültig → 400 mit deutscher Meldung, nichts angelegt
    const n0 = d1.db.prepare("SELECT COUNT(*) AS n FROM sheets").get().n;
    const ok = { id: "M7lc1UVf-VE" };
    for (const [list, msg] of [
      ["x", "Aufgabe 2: Die Videos haben ein ungültiges Format."],
      [{ id: "M7lc1UVf-VE" }, "Aufgabe 2: Die Videos haben ein ungültiges Format."],
      [[ok, { id: "aqz-KE-bpKQ" }, { id: "dQw4w9WgXcQ" }, { id: "Zz_9-aB3cD4" }], "Aufgabe 2: Höchstens 3 YouTube-Videos je Aufgabe."],
      [[{ id: "abc" }], "Aufgabe 2: Video 1: Das ist kein gültiger YouTube-Link."],
      [[{ id: "dQw4w9WgXc\"" }], "Aufgabe 2: Video 1: Das ist kein gültiger YouTube-Link."],
      [[ok, { id: "https://www.youtube.com/watch?v=M7lc1UVf-VE" }], "Aufgabe 2: Video 2: Das ist kein gültiger YouTube-Link."],
      [[{ ...ok, start: -1 }], "Aufgabe 2: Video 1: Die Startzeit ist ungültig."],
      [[{ ...ok, start: 1.5 }], "Aufgabe 2: Video 1: Die Startzeit ist ungültig."],
      [[{ ...ok, start: LIMITS.videoStart }], "Aufgabe 2: Video 1: Die Startzeit ist ungültig."],
      [[{ ...ok, title: "x".repeat(121) }], "Aufgabe 2: Video 1: Der Titel ist zu lang (höchstens 120 Zeichen)."],
    ]) {
      r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks: [{ text: "A" }, { text: "B", videos: list }] } });
      assert.equal(r.status, 400, JSON.stringify(list)); assert.equal(r.json.error, msg);
    }
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheets").get().n, n0);
    // eine von Hand geänderte Zeile: Ungültiges entfällt, höchstens 3, nie eine eingeschleuste Adresse
    stored[0].videos = [{ id: "javascript:x" }, { id: "../../x?a=" }, "M7lc1UVf-VE",
      { id: "M7lc1UVf-VE", start: "1;alert(1)", title: "<img src=x onerror=alert(1)>", url: "https://evil.example/" },
      { id: "aqz-KE-bpKQ", start: 90 }, { id: "dQw4w9WgXcQ" }, { id: "Zz_9-aB3cD4" }];
    stored[1].videos = { id: "M7lc1UVf-VE" };
    d1.db.prepare("UPDATE sheets SET tasks=? WHERE code=?").run(JSON.stringify(stored), c);
    const want = [[{ id: "M7lc1UVf-VE", title: "<img src=x onerror=alert(1)>" }, { id: "aqz-KE-bpKQ", start: 90 }, { id: "dQw4w9WgXcQ" }], []];
    r = await call("GET", "/api/sheet/" + c);
    assert.deepEqual(r.json.sheet.tasks.map((t) => t.videos), want);   // der Titel bleibt Text – die Seite setzt ihn per textContent
    assert.equal(/evil\.example|javascript|\.\.\/|1;alert/.test(r.text), false, r.text);
    r = await call("GET", "/api/teacher/sheets/" + c, { auth });
    assert.deepEqual(r.json.sheet.tasks.map((t) => t.videos), want);
    // keine neue Spalte (Videos stehen im tasks-JSON)
    assert.deepEqual(d1.db.prepare("PRAGMA table_info(sheets)").all().map((x) => x.name), ["code", "title", "tasks", "created_at", "escape_id", "escape_name", "version", "edit_until", "edit_token"]);
  } finally {
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    Math.random = rnd;
  }
});

test("Infokästen vor und hinter Aufgaben: gespeichert im tasks-JSON (before, after nur bei der letzten), öffentlich und für die Lehrkraft nur wenn vorhanden, als Zusammenhang an die KI; ungültig → 400", async () => {
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen zählen
  const B1 = { title: "Teil A", body: [[{ t: "Lies den " }, { t: "Text", f: "b", h: "https://example.org/text" }]], color: "blue" };
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Infokästen", tasks: [
    { text: "Erkläre A.", solution: "Achte auf A.", before: [B1] }, { text: "Erkläre B.", solution: "Achte auf B.", after: [{ title: "Geschafft!", color: "green" }] }] } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code;
  try {
    assert.equal(r.json.boxCount, 2);
    const stored = JSON.parse(d1.db.prepare("SELECT tasks FROM sheets WHERE code=?").get(c).tasks);
    assert.deepEqual([stored[0].before, stored[0].after, stored[1].before, stored[1].after], [[B1], undefined, undefined, [{ title: "Geschafft!", color: "green" }]]);
    // öffentlich und für die Lehrkraft: Felder nur, wenn vorhanden (die Schlüssel der übrigen Aufgaben bleiben wie bisher)
    r = await call("GET", "/api/sheet/" + c);
    assert.deepEqual(r.json.sheet.tasks.map((t) => [t.before, t.after]), [[[B1], undefined], [undefined, [{ title: "Geschafft!", color: "green" }]]]);
    assert.equal(/Achte auf/.test(r.text), false);
    assert.equal(r.queries, (await call("GET", "/api/sheet/" + code)).queries);   // keine zusätzliche D1-Abfrage
    r = await call("GET", "/api/teacher/sheets/" + c, { auth });
    assert.deepEqual(r.json.sheet.tasks.map((t) => [t.before, t.after]), [[[B1], undefined], [undefined, [{ title: "Geschafft!", color: "green" }]]]);
    // KI: Titel und Text (ohne Link-Adresse) als Zusammenhang – im Vorschlag der Checkliste, in der Prüfung, in den Hinweisen und im
    // Vorschlag des Lösungsteils
    const n0 = mock.state.requests.length;
    r = await call("POST", "/api/teacher/sheets/" + c + "/checklist", { auth, body: {} });
    assert.equal(r.status, 200, r.text);
    await confirmChecklist(c, [["Du erklärst A."], ["Du erklärst B."]]);
    r = await call("POST", "/api/feedback", { body: { code: c, answers: ["A ist so.", "B ist so."], recipients: ["custom:127.0.0.1:" + mock.port] } });
    assert.equal(r.status, 200, r.text);
    r = await call("POST", "/api/feedback", { body: { code: c, answers: ["A ist so.", ""], v: 2, mode: "hint", only: [1], hint: { ok: [false] }, recipients: ["custom:127.0.0.1:" + mock.port] } });
    assert.equal(r.status, 200, r.text);
    r = await call("POST", "/api/teacher/sheets/" + c + "/solution", { auth, body: {} });
    assert.equal(r.status, 200, r.text);
    const sent = mock.state.requests.slice(n0);
    assert.deepEqual(sent.map((q) => q.kind), ["checklist", "check", "hint", "solution"]);
    for (const q of sent) {
      const user = q.messages[1].content;
      assert.ok(user.startsWith("Infokästen der Lehrkraft auf dem Feibeitsblatt"), user);
      assert.ok(user.includes("### Infokasten vor Aufgabe 1\n<<<\nÜberschrift: Teil A\nLies den Text\n>>>") && user.includes("Überschrift: Geschafft!"), user);
      assert.equal(user.includes("example.org"), false);
    }
    // ungültig → 400, nichts angelegt
    const s0 = d1.db.prepare("SELECT COUNT(*) AS n FROM sheets").get().n;
    for (const [tasks, msg] of [
      [[{ text: "A", before: [{ title: "x", color: "lila" }] }], "Infokasten vor Aufgabe 1: Die Farbe des Infokastens ist ungültig."],
      [[{ text: "A" }, { text: "B", before: Array.from({ length: 21 }, () => ({ title: "x" })) }], "Höchstens 20 Infokästen je Feibeitsblatt."],
    ]) {
      r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks } });
      assert.equal(r.status, 400); assert.equal(r.json.error, msg);
    }
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheets").get().n, s0);
    // ohne Infokästen: boxCount 0
    r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Ohne", tasks: [{ text: "A" }] } });
    assert.equal(r.json.boxCount, 0);
    await call("DELETE", "/api/teacher/sheets/" + r.json.code, { auth });
  } finally {
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    Math.random = rnd;
  }
});

test("sheet images: Grenzen je Aufgabe und je Blatt (12 MB), wiederholbarer Upload mit id, Bildbeschreibung", async () => {
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Bilder", tasks: [{ text: "A" }, { text: "B" }] } });
  const c = r.json.code, png = makePng(4, 4).toString("base64");
  const up = (body) => call("POST", "/api/teacher/sheets/" + c + "/images", { auth, body });
  r = await up({ task: 1, mode: "thumb", data: png, alt: "  Skizze   einer Zelle " });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.image.pos, r.json.image.alt, r.json.existing], [0, "Skizze einer Zelle", undefined]);
  const id = r.json.image.id;
  // gleicher Upload mit derselben id (Wiederholung nach Timeout) → dieselbe Zeile, kein Duplikat
  r = await up({ id, task: 1, mode: "thumb", data: png });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.existing, r.json.image.id, r.json.image.pos, r.json.image.alt], [true, id, 0, "Skizze einer Zelle"]);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_images WHERE sheet_code=?").get(c).n, 1);
  // eigene id wird übernommen; fremde (vergebene) id eines anderen Blattes → 400
  r = await up({ id: "0123456789abcdef", task: 2, mode: "inline", data: png });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.image.id, "0123456789abcdef");
  r = await call("POST", "/api/teacher/sheets/" + code + "/images", { auth, body: { id: "0123456789abcdef", task: 1, mode: "thumb", data: png } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Diese Bild-Kennung ist schon vergeben.");
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.tasks.map((t) => t.images), [[{ id, mode: "thumb", w: 4, h: 4, alt: "Skizze einer Zelle" }], [{ id: "0123456789abcdef", mode: "inline", w: 4, h: 4, alt: "" }]]);
  assert.equal(r.text.includes('"data"'), false);
  // 12 MB je Blatt: Summe direkt in die Datenbank schreiben, dann ein kleines Bild → 413 mit der Meldung
  d1.db.prepare("INSERT INTO sheet_images(id,sheet_code,task,pos,mode,mime,w,h,bytes,created_at,alt,data) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("ffffffffffffff01", c, 2, 1, "thumb", "image/png", 4, 4, LIMITS.sheetImageBytes - 100, 0, "", "x");
  r = await up({ task: 1, mode: "thumb", data: png });
  assert.equal(r.status, 413, r.text);
  assert.deepEqual([r.json.code, r.json.error], ["too_large", "Die Bilder dieses Feibeitsblattes sind zusammen zu groß (höchstens 12 MB)."]);
  d1.db.prepare("DELETE FROM sheet_images WHERE id='ffffffffffffff01'").run();
  // höchstens 5 je Aufgabe (geht der Gesamtgröße vor), Aufgabe 3 gibt es nicht
  for (let i = 1; i < 5; i++) { r = await up({ task: 1, mode: "inline", data: png }); assert.equal(r.status, 200, r.text); assert.equal(r.json.image.pos, i); }
  r = await up({ task: 1, mode: "thumb", data: png });
  assert.equal(r.status, 400); assert.equal(r.json.code, "too_many_images");
  r = await up({ task: 3, mode: "thumb", data: png });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Aufgabe 3 gibt es in diesem Feibeitsblatt nicht.");
  r = await up({ task: 1, mode: "thumb", data: png, alt: "x".repeat(201) });
  assert.equal(r.status, 400);
  r = await call("GET", "/api/sheet/" + c + "/images/" + id);
  assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(Buffer.from(r.json.data, "base64").equals(makePng(4, 4)), true);
  // Blatt löschen → Bilder weg
  r = await call("DELETE", "/api/teacher/sheets/" + c, { auth });
  assert.equal(r.status, 200);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_images WHERE sheet_code=?").get(c).n, 0);
  r = await call("GET", "/api/sheet/" + c + "/images/" + id);
  assert.equal(r.status, 404);
});

test("answer types: table + map stored, public view has only checks, card images counted separately (≤ 40), table hint for the AI", async () => {
  const answer = { type: "map", map: "world", items: [
    { id: "kaffee", label: "Kaffee", hint: "Bohnen", image: "00000000000000c1", countries: [{ id: "076", name: "Brasilien" }, { id: "704", name: "Vietnam" }] },
    { id: "kakao", label: "Kakao", countries: [{ id: "384", name: "Elfenbeinküste" }] }] };
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Welt", tasks: [{ text: "Ordne zu", solution: "geheime Lösung", answer }, { text: "Fülle aus", solution: "Weizen\nReis", answer: { type: "table", columns: ["Produkt", "Land"], rows: 2 } }] } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, png = makePng(4, 4).toString("base64");
  const up = (body) => call("POST", "/api/teacher/sheets/" + c + "/images", { auth, body });
  r = await up({ id: "00000000000000c1", task: 1, mode: "card", data: png, alt: "Kaffeebohnen" });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.image.mode, "card");
  for (let i = 0; i < 5; i++) { r = await up({ task: 1, mode: "thumb", data: png }); assert.equal(r.status, 200, r.text); }   // 5 Bilder trotz Kartenbild
  r = await up({ task: 1, mode: "inline", data: png });
  assert.equal(r.status, 400); assert.equal(r.json.code, "too_many_images");
  for (let i = 1; i < LIMITS.cardsPerTask; i++) d1.db.prepare("INSERT INTO sheet_images(id,sheet_code,task,pos,mode,mime,w,h,bytes,created_at,alt,data) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("ffffffffffff" + String(i).padStart(4, "0"), c, 1, 10 + i, "card", "image/png", 4, 4, 10, 0, "", "x");
  r = await up({ task: 1, mode: "card", data: png });
  assert.equal(r.status, 400); assert.deepEqual([r.json.code, r.json.error], ["too_many_images", "Höchstens 40 Kartenbilder je Aufgabe."]);
  r = await up({ task: 2, mode: "card", data: png });   // Kartenbilder nur bei der Weltkarte
  assert.equal(r.status, 400); assert.equal(r.json.error, "Kartenbilder gibt es nur bei Aufgaben mit Weltkarten-Zuordnung.");
  r = await call("GET", "/api/sheet/" + c);
  assert.equal(r.status, 200);
  const pub = r.json.sheet.tasks;
  assert.deepEqual(pub[0].answer.items.map((it) => [it.id, it.label, it.hint, it.image, it.checks.length]), [["kaffee", "Kaffee", "Bohnen", "00000000000000c1", 2], ["kakao", "Kakao", undefined, undefined, 1]]);
  assert.equal(pub[0].answer.items[0].checks[1], await sha256Hex(c + "|kaffee|704"));
  assert.deepEqual(pub[1].answer, { type: "table", columns: ["Produkt", "Land"], rows: 2 });
  assert.equal(/Brasilien|Vietnam|Elfenbein|countries|geheime|"076"/.test(r.text), false);
  assert.equal(pub[0].images.filter((m) => m.mode === "card").length, 40);
  r = await call("GET", "/api/teacher/sheets/" + c, { auth });
  assert.deepEqual(r.json.sheet.tasks[0].answer, answer);
  assert.equal(r.json.sheet.tasks[0].solution, "");   // Weltkarte: keine Vorschläge für die Checkliste
  // KI: nur Aufgabe 2 (Tabelle) mit der Zeile zu den Spalten; die Weltkarte geht nie an die KI – auch nicht mit Punkten in der Checkliste
  await confirmChecklist(c, [["Du ordnest Kaffee zu."], ["Du nennst Weizen."]]);
  const before = mock.state.requests.length;
  r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Kaffee → Brasilien\nZugeordnet: 1 von 2", "Produkt | Land\nWeizen | Indien"], recipients: ["custom:127.0.0.1:" + mock.port] } });
  assert.equal(r.status, 200, r.text);
  assert.equal(mock.state.requests.length, before + 1);
  const prompt = mock.state.requests.slice(before).map((q) => JSON.stringify(q.body || q)).join("\n");
  assert.match(prompt, /### Antwort zu Aufgabe 2\\nAntwort als Tabelle mit den Spalten: Produkt, Land\\n<<<\\nProdukt \| Land/);
  assert.equal(/Aufgabe 1|Brasilien|Kaffee/.test(prompt), false);
  assert.deepEqual(r.json.results, [OLD_NOTE, { covered: ["Du nennst Weizen."], missing: [] }]);
  assert.equal(r.json.results[0].note, "Zu dieser Aufgabe gibt es kein KI-Feedback.");
  assert.deepEqual((await call("GET", "/api/sheet/" + c)).json.sheet.aiTasks, [2]);   // die Weltkarte nie
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "x", tasks: [{ text: "A", answer: { type: "table", columns: ["A"], rows: 99 } }] } });
  assert.equal(r.status, 400); assert.match(r.json.error, /^Aufgabe 1: Die Tabelle braucht 1 bis 30 Zeilen/);
  await call("DELETE", "/api/teacher/sheets/" + c, { auth });
});

test("sheet files (PDF): chunked upload, only complete files listed, part-wise download, limits, sanitized names", async () => {
  assert.deepEqual(["Arbeits/blatt Zelle.PDF", "Skript", "", "..\\..\\x.pdf", "a\u0000b\u200b.pdf", "x".repeat(200) + ".pdf",
    "Rechnung\u2067fdp.exe\u2069", "a\u0085b\u061c\u00ad.pdf", "x".repeat(115) + "😀yyy", "\ud83dx.pdf"].map(cleanFileName),
    ["Arbeits-blatt Zelle.PDF", "Skript.pdf", "Datei.pdf", "-..-x.pdf", "ab.pdf", "x".repeat(116) + ".pdf",
      "Rechnungfdp.exe.pdf", "a b.pdf", "x".repeat(115) + ".pdf", "x.pdf"]);   // Bidi-Isolate, C1, Format, kein halbes Emoji
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "PDFs", tasks: [{ text: "A" }, { text: "B" }] } });
  const c = r.json.code;
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(700 * 1024 - 9, 0x41)]);   // 700 KB → 2 Teile
  const CH = LIMITS.fileChunk, chunks = Math.ceil(pdf.length / CH);
  assert.equal(chunks, 2);
  const part = (n) => pdf.subarray(n * CH, Math.min(pdf.length, (n + 1) * CH)).toString("base64");
  const up = (body) => call("POST", "/api/teacher/sheets/" + c + "/files", { auth, body });
  const id = "00000000000000a1";
  const meta = { id, task: 1, name: "Arbeits/blatt Zelle.PDF", bytes: pdf.length, chunks };
  r = await call("POST", "/api/teacher/sheets/" + c + "/files", { body: { ...meta, n: 0, data: part(0) } });
  assert.equal(r.status, 401);
  // Teil 1 vor Teil 0 → 400 (erster Teil fehlt)
  r = await up({ ...meta, n: 1, data: part(1) });
  assert.equal(r.status, 400, r.text); assert.equal(r.json.code, "bad_request");
  // Teil 0 → angelegt, aber unvollständig: nicht gelistet, kein Download
  r = await up({ ...meta, n: 0, data: part(0) });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.file, { id, task: 1, pos: 0, name: "Arbeits-blatt Zelle.PDF", bytes: pdf.length, chunks: 2, n: 0, complete: false });
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.tasks.map((t) => t.files), [[], []]);
  r = await call("GET", "/api/sheet/" + c + "/files/" + id);
  assert.equal(r.status, 404);
  // Teil 1 → vollständig; Wiederholungen (nach Timeout) speichern nichts doppelt
  r = await up({ ...meta, n: 1, data: part(1) });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.existing, r.json.file], [undefined, { id, task: 1, n: 1, chunks: 2, complete: true }]);
  r = await up({ ...meta, n: 1, data: part(1) });
  assert.deepEqual([r.status, r.json.existing, r.json.file.complete], [200, true, true]);
  r = await up({ ...meta, n: 0, data: part(0) });
  assert.deepEqual([r.status, r.json.existing, r.json.file.pos, r.json.file.complete], [200, true, 0, true]);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_files WHERE sheet_code=?").get(c).n, 2);
  // gelistet ohne Dateidaten – öffentlich und für die Lehrkraft
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.tasks.map((t) => t.files), [[{ id, name: "Arbeits-blatt Zelle.PDF", bytes: pdf.length }], []]);
  assert.equal(r.text.includes('"data"'), false);
  r = await call("GET", "/api/teacher/sheets/" + c, { auth });
  assert.deepEqual(r.json.sheet.tasks[0].files, [{ id, name: "Arbeits-blatt Zelle.PDF", bytes: pdf.length }]);
  // Download in Teilen (?part=0 ist die Vorgabe), zusammen ergeben sie die Datei; part=2 oder Unsinn → 404
  r = await call("GET", "/api/sheet/" + c + "/files/" + id);
  assert.equal(r.status, 200, r.text); assert.equal(r.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.deepEqual([r.json.name, r.json.mime, r.json.bytes, r.json.chunks, r.json.n], ["Arbeits-blatt Zelle.PDF", "application/pdf", pdf.length, 2, 0]);
  const r1 = await call("GET", "/api/sheet/" + c + "/files/" + id + "?part=1");
  assert.equal(r1.status, 200, r1.text); assert.equal(r1.json.n, 1);
  assert.equal(Buffer.concat([Buffer.from(r.json.data, "base64"), Buffer.from(r1.json.data, "base64")]).equals(pdf), true);
  for (const q of ["?part=2", "?part=-1", "?part=x"]) { r = await call("GET", "/api/sheet/" + c + "/files/" + id + q); assert.equal(r.status, 404, q); }
  r = await call("GET", "/api/sheet/" + code + "/files/" + id); assert.equal(r.status, 404);   // Datei eines anderen Blattes
  // keine PDF, falsche Teilgröße, falsche Stückelung, über 6 MB, Teil zu einer Datei eines anderen Blattes
  r = await up({ id: "00000000000000a2", task: 1, name: "x.pdf", bytes: 10, chunks: 1, n: 0, data: Buffer.from("kein PDF!!").toString("base64") });
  assert.equal(r.status, 400); assert.equal(r.json.code, "bad_file");
  r = await up({ ...meta, id: "00000000000000a3", n: 0, data: part(1) });
  assert.equal(r.status, 400); assert.equal(r.json.code, "bad_file");
  r = await up({ ...meta, id: "00000000000000a3", chunks: 3, n: 0, data: part(0) });
  assert.equal(r.status, 400); assert.equal(r.json.code, "bad_request");
  r = await up({ ...meta, id: "00000000000000a3", bytes: LIMITS.fileBytes + 1, chunks: Math.ceil((LIMITS.fileBytes + 1) / CH), n: 0, data: part(0) });
  assert.equal(r.status, 413); assert.equal(r.json.code, "too_large");
  r = await call("POST", "/api/teacher/sheets/" + code + "/files", { auth, body: { ...meta, n: 1, data: part(1) } });
  assert.equal(r.status, 400);
  r = await call("POST", "/api/teacher/sheets/" + code + "/files", { auth, body: { ...meta, n: 0, data: part(0) } });   // Kennung eines anderen Blattes
  assert.equal(r.status, 400, r.text); assert.equal(r.json.error, "Diese Datei-Kennung ist schon vergeben.");
  r = await up({ ...meta, task: 2, n: 0, data: part(0) });   // gleiche Kennung, andere Aufgabe → keine Wiederholung derselben Datei
  assert.equal(r.status, 400, r.text); assert.equal(r.json.error, "Diese Datei-Kennung ist schon vergeben.");
  r = await up({ ...meta, task: 2, n: 1, data: part(1) });   // Teil passt nicht zu Teil 0 → nichts gespeichert, kein „existing“
  assert.equal(r.status, 400, r.text); assert.equal(r.json.error, "Dieser Teil passt nicht zur Datei (Aufgabe oder Größe weichen ab).");
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_files").get().n, 2);
  // kleine PDFs: Name ohne Endung bekommt .pdf, leerer Name → Datei.pdf, höchstens 3 je Aufgabe, Aufgabe 3 gibt es nicht
  const small = Buffer.from("%PDF-1.4\n%klein\n");
  const sm = (id, task, name) => up({ id, task, name, bytes: small.length, chunks: 1, n: 0, data: small.toString("base64") });
  r = await sm("00000000000000b1", 1, "Skript"); assert.equal(r.status, 200, r.text); assert.deepEqual([r.json.file.pos, r.json.file.name, r.json.file.complete], [1, "Skript.pdf", true]);
  r = await sm("00000000000000b2", 1, ""); assert.equal(r.status, 200, r.text); assert.deepEqual([r.json.file.pos, r.json.file.name], [2, "Datei.pdf"]);
  r = await sm("00000000000000b3", 1, "vier.pdf"); assert.equal(r.status, 400); assert.equal(r.json.code, "too_many_files");
  r = await sm("00000000000000b3", 3, "drei.pdf"); assert.equal(r.status, 400); assert.equal(r.json.error, "Aufgabe 3 gibt es in diesem Feibeitsblatt nicht.");
  // 20 MB je Blatt, genau an der Grenze: ein Byte darüber → 413 mit Meldung, genau bis zur Grenze → gespeichert
  const sheetSum = () => d1.db.prepare("SELECT SUM(bytes) AS s FROM sheet_files WHERE sheet_code=? AND n=0").get(c).s;
  d1.db.prepare("INSERT INTO sheet_files(id,n,sheet_code,task,pos,name,mime,bytes,chunks,created_at,data) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run("ffffffffffffff02", 0, c, 2, 0, "gross.pdf", "application/pdf", LIMITS.sheetFileBytes - sheetSum() - small.length + 1, 1, 0, "x");
  r = await sm("00000000000000b4", 2, "noch.pdf");
  assert.equal(r.status, 413, r.text); assert.deepEqual([r.json.code, r.json.error], ["too_large", "Die PDF-Dateien dieses Feibeitsblattes sind zusammen zu groß (höchstens 20 MB)."]);
  d1.db.prepare("UPDATE sheet_files SET bytes=bytes-1 WHERE id='ffffffffffffff02'").run();
  r = await sm("00000000000000b4", 2, "passt.pdf");
  assert.equal(r.status, 200, r.text); assert.equal(sheetSum(), LIMITS.sheetFileBytes);
  d1.db.prepare("DELETE FROM sheet_files WHERE id IN ('ffffffffffffff02','00000000000000b4')").run();
  // gemeinsame Grenze für Bilder und PDF-Dateien aller Blätter (200 MB): ein großes Bild eines anderen Blattes direkt in die
  // Datenbank → weitere Dateien und Bilder → 413 storage_full; die Übersicht meldet den belegten Speicher
  const used = () => d1.db.prepare("SELECT (SELECT COALESCE(SUM(bytes),0) FROM sheet_files WHERE n=0)+(SELECT COALESCE(SUM(bytes),0) FROM sheet_images) AS u").get().u;
  d1.db.prepare("INSERT INTO sheet_images(id,sheet_code,task,pos,mode,mime,w,h,bytes,created_at,alt,data) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("ffffffffffffff03", code, 1, 0, "thumb", "image/png", 4, 4, LIMITS.storageBytes - used() - small.length + 1, 0, "", "x");
  r = await sm("00000000000000b5", 2, "voll.pdf");
  assert.equal(r.status, 413, r.text); assert.equal(r.json.code, "storage_full");
  assert.match(r.json.error, /^Der Speicher für Bilder und PDF-Dateien ist voll \(höchstens 200 MB für alle Feibeitsblätter zusammen\)/);
  r = await call("POST", "/api/teacher/sheets/" + c + "/images", { auth, body: { task: 1, mode: "thumb", data: makePng(4, 4).toString("base64") } });
  assert.equal(r.status, 413, r.text); assert.equal(r.json.code, "storage_full");
  r = await call("GET", "/api/teacher/sheets", { auth });
  assert.deepEqual(r.json.storage, { used: LIMITS.storageBytes - small.length + 1, limit: LIMITS.storageBytes });
  d1.db.prepare("UPDATE sheet_images SET bytes=bytes-1 WHERE id='ffffffffffffff03'").run();
  r = await sm("00000000000000b5", 2, "passt.pdf");
  assert.equal(r.status, 200, r.text); assert.equal(used(), LIMITS.storageBytes);
  d1.db.prepare("DELETE FROM sheet_images WHERE id='ffffffffffffff03'").run();
  d1.db.prepare("DELETE FROM sheet_files WHERE id='00000000000000b5'").run();
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.tasks[0].files.map((f) => f.name), ["Arbeits-blatt Zelle.PDF", "Skript.pdf", "Datei.pdf"]);
  // Blatt löschen → Dateien weg
  r = await call("DELETE", "/api/teacher/sheets/" + c, { auth });
  assert.equal(r.status, 200);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_files WHERE sheet_code=?").get(c).n, 0);
  r = await call("GET", "/api/sheet/" + c + "/files/" + id);
  assert.equal(r.status, 404);
});

test("reserve AI: stored separately (encrypted), tested via ?which=reserve, used when the first provider fails", async () => {
  // Reserve speichern, ohne den ersten Anbieter anzufassen
  let r = await call("PUT", "/api/teacher/ai", { auth, body: { reserve: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-reserve-SECRET-9876" } } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual({ p: r.json.provider, k: r.json.hasKey, h: r.json.keyHint }, { p: "custom", k: true, h: "…1234" });   // unverändert
  assert.deepEqual({ p: r.json.reserve.provider, k: r.json.reserve.hasKey, h: r.json.reserve.keyHint, m: r.json.reserve.model }, { p: "custom", k: true, h: "…9876", m: "" });
  assert.equal(r.text.includes("SECRET"), false);
  let s = settingsRow("ai");
  assert.ok(s.apiKeyEnc && s.reserve.apiKeyEnc); assert.equal(s.reserve.apiKey, undefined);
  assert.equal(JSON.stringify(s).includes("SECRET"), false);
  assert.deepEqual(s.reserve.fallbacks, ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "qwen/qwen3-32b"]);
  r = await call("POST", "/api/teacher/ai/test?which=reserve", { auth });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.which, "reserve"); assert.equal(r.json.sample, "Verbindung steht.");
  r = await call("GET", "/api/teacher/ai", { auth });
  assert.equal(r.json.reserve.hasKey, true); assert.equal(r.json.hasKey, true);
  // Schüler:innen erfahren beide Empfänger (Datenschutzhinweis), erster Anbieter zuerst
  r = await call("GET", "/api/sheet/" + code);
  const rcpt = "127.0.0.1:" + mock.port + " (Betreiber und Sitz: vom Betreiber dieser Seite zu prüfen)";
  assert.equal(r.json.sheet.aiProvider, "127.0.0.1:" + mock.port);
  const tr = "vom Betreiber dieser Seite beim Anbieter zu prüfen";   // Grundlage der Übermittlung beim eigenen Dienst: unbekannt
  assert.deepEqual(r.json.sheet.aiRecipients, [{ id: "custom:127.0.0.1:" + mock.port, label: rcpt, transfer: tr }, { id: "custom:127.0.0.1:" + mock.port, label: rcpt, transfer: tr }]);
  // Reserve ohne Schlüssel für einen anderen Dienst → 400, nichts geändert
  r = await call("PUT", "/api/teacher/ai", { auth, body: { reserve: { provider: "groq", model: "" } } });
  assert.equal(r.status, 400); assert.match(r.json.error, /neuen Anbieter/);
  assert.equal(settingsRow("ai").reserve.provider, "custom");
  // Erster Anbieter nicht erreichbar (geschlossener Port) → die Reserve antwortet
  r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "tot", baseUrl: "http://127.0.0.1:9/v1", apiKey: "sk-dead" } });
  assert.equal(r.status, 200, r.text); assert.ok(r.json.warning, "Verbindung nicht prüfbar → Warnung, trotzdem gespeichert");
  assert.equal(r.json.reserve.hasKey, true);   // Reserve blieb erhalten
  r = await call("GET", "/api/sheet/" + code);
  assert.deepEqual(r.json.sheet.aiRecipients.map((x) => x.id), ["custom:127.0.0.1:9", "custom:127.0.0.1:" + mock.port]);
  mock.reset();
  r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] } });
  assert.equal(r.status, 200, r.text);
  assert.equal(mock.state.requests.length, 1, "genau eine Anfrage – bei der Reserve");
  assert.deepEqual(r.json.results, oldResults(CK, ["Licht", ""]));
  assert.equal(mock.state.requests[0].kind, "check");
  // Transparenz: Der Browser nennt die Empfänger, über die informiert wurde – fehlt der erste Anbieter → 409, fehlt die Reserve → sie bleibt außen vor
  r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""], recipients: ["custom:127.0.0.1:" + mock.port] } });
  assert.equal(r.status, 409); assert.equal(r.json.code, "ai_changed"); assert.match(r.json.error, /Datenschutzhinweis/);
  mock.reset();
  r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""], recipients: ["custom:127.0.0.1:9"] } });
  assert.equal(r.status, 502); assert.equal(mock.state.requests.length, 0, "Reserve ohne Information nie");
  r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""], recipients: ["custom:127.0.0.1:9", "custom:127.0.0.1:" + mock.port] } });
  assert.equal(r.status, 200); assert.equal(mock.state.requests.length, 1);
  // Die Reihenfolge zählt: erster Anbieter und Reserve getauscht → 409, nichts gesendet (der Hinweis sagte „nur wenn der erste …“)
  r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-SECRET-1234",
    reserve: { provider: "custom", model: "tot", baseUrl: "http://127.0.0.1:9/v1", apiKey: "sk-dead" } } });
  assert.equal(r.status, 200, r.text);
  r = await call("GET", "/api/sheet/" + code);
  assert.deepEqual(r.json.sheet.aiRecipients.map((x) => x.id), ["custom:127.0.0.1:" + mock.port, "custom:127.0.0.1:9"]);
  const informed = ["custom:127.0.0.1:9", "custom:127.0.0.1:" + mock.port];   // Hinweis von vor dem Tausch
  mock.reset();
  r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""], recipients: informed } });
  assert.equal(r.status, 409); assert.equal(r.json.code, "ai_changed"); assert.equal(mock.state.requests.length, 0);
  // … ebenso, wenn der bisherige erste Anbieter entfernt wurde und die Reserve nachrückt
  r = await call("PUT", "/api/teacher/ai", { auth, body: { reserve: null } });
  assert.equal(r.status, 200, r.text);
  r = await call("GET", "/api/sheet/" + code);
  assert.deepEqual(r.json.sheet.aiRecipients.map((x) => x.id), ["custom:127.0.0.1:" + mock.port]);
  r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""], recipients: informed } });
  assert.equal(r.status, 409); assert.equal(r.json.code, "ai_changed"); assert.equal(mock.state.requests.length, 0);
  // Erster Anbieter wieder der Mock; Reserve entfernen → auch der Hinweis für Schüler:innen verschwindet
  r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-SECRET-1234", reserve: null } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.reserve, null);
  s = settingsRow("ai"); assert.equal(s.reserve, undefined); assert.ok(s.apiKeyEnc);
  r = await call("GET", "/api/sheet/" + code);
  assert.equal(r.json.sheet.aiRecipients.length, 1);
  r = await call("POST", "/api/teacher/ai/test?which=reserve", { auth });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Es ist keine Reserve-KI mit API-Schlüssel gespeichert.");
});

test("reserve only on availability failures: a moderation refusal (403) never reaches the reserve; a server error does", async () => {
  const mock2 = await startMockAI({ port: 0 });
  try {
    let r = await call("PUT", "/api/teacher/ai", { auth, body: { reserve: { provider: "custom", model: "", baseUrl: mock2.url, apiKey: "sk-reserve-two" } } });
    assert.equal(r.status, 200, r.text);
    mock.setMode("403flag"); mock.reset(); mock2.reset();
    r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113.40" });
    assert.equal(r.status, 502); assert.equal(r.json.aiCode, "FILTERED"); assert.equal(r.json.error, "Die KI hat diese Antworten nicht bewertet. Bitte frag deine Lehrkraft.");
    assert.equal(mock2.state.requests.length, 0, "Inhaltsfilter: nichts an die Reserve");
    mock.setMode("500"); mock.reset(); mock2.reset();
    r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113.41" });
    assert.equal(r.status, 200, r.text); assert.equal(mock2.state.requests.length, 1, "Serverfehler: Reserve springt ein");
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM ai_skip WHERE provider='custom'").get().n > 0, true, "Sperren des ersten Anbieters liegen unter seinem Schlüssel");
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM ai_skip WHERE provider='custom#r'").get().n, 0, "Reserve ohne Sperren");
  } finally {
    mock.setMode("ok");
    await call("PUT", "/api/teacher/ai", { auth, body: { reserve: null } });
    d1.db.prepare("DELETE FROM ai_skip").run();
    await mock2.close();
  }
});

test("burst: parallel feedback requests spread over the provider's models (mock: 2 per model, 3 models = 6 slots); locks are written at once", async () => {
  mock.setMode("tpm", null, 2); mock.reset();
  d1.db.prepare("DELETE FROM ai_skip").run(); d1.db.prepare("DELETE FROM ai_gate").run();
  try {
    const t0 = Date.now();
    // 6 gleichzeitige Anfragen (der Mock-Anbieter „custom“ hat ein Gate je Anbieter mit 1 s Abstand – mehr wäre hier nur Wartezeit)
    const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113." + (50 + i), nocount: true })));
    const took = Date.now() - t0;
    assert.deepEqual(rs.map((r) => r.status), Array(6).fill(200), rs.map((r) => r.text).join("\n"));
    const okModels = new Set(mock.state.requests.map((q) => q.model));
    assert.equal(okModels.size, 3, "6 Erfolge bei 2 je Modell → alle drei Modelle genutzt: " + [...okModels].join(", "));
    assert.ok(took < 40000, "6 Anfragen in unter 40 s (" + took + " ms)");   // großzügig: parallele Testprozesse bremsen
    const locks = d1.db.prepare("SELECT model, until, reason FROM ai_skip WHERE provider='custom'").all();
    // Der Mock zählt auch die mit 429 abgelehnten Anfragen. Mehr als 6 → es gab ein Minutenlimit → die Sperre muss sofort
    // geschrieben sein. Genau 6 → die zufälligen Startmodelle lagen genau 2/2/2 (etwa jeder 8. Lauf), kein 429, keine Sperre.
    const rejected = mock.state.requests.length - 6;
    if (rejected > 0) assert.ok(locks.length >= 1, "Minutenlimit-Sperren geschrieben (" + rejected + " × 429)");
    else assert.equal(locks.length, 0, "ohne 429 keine Sperre");
    for (const l of locks) { assert.match(l.reason, /Minutenlimit/); assert.ok(l.until - Date.now() <= 5000 && l.until > Date.now() - 20000, "kurze Sperre (retry-after 2 s → min 5 s)"); }
    // Kontingent aller Modelle erschöpft (1 je Modell, höchstens 7 Modelle) → 429 ai_busy mit kurzem retryAfter (kein Fehlversuch)
    mock.setMode("tpm", null, 1);
    const more = await Promise.all(Array.from({ length: 8 }, (_, i) => call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113." + (70 + i), nocount: true })));
    const busy = more.filter((r) => r.status === 429);
    assert.ok(busy.length >= 1, "mindestens eine Anfrage wartet: " + more.map((r) => r.status).join(","));
    for (const r of busy) { assert.equal(r.json.code, "ai_busy"); assert.ok(r.json.retryAfter >= 5 && r.json.retryAfter <= 60, "retryAfter " + r.json.retryAfter); assert.equal(r.headers.get("retry-after"), String(r.json.retryAfter)); }
    assert.ok(more.every((r) => r.status === 200 || r.status === 429));
    // ein einzelner Aufruf bei erschöpftem Kontingent läuft alle Modelle ab und bleibt unter 50 D1-Abfragen (der Zähler gilt je Aufruf)
    const one = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113.80" });
    assert.ok(one.status === 200 || one.status === 429, one.text);
  } finally { mock.setMode("ok"); d1.db.prepare("DELETE FROM ai_skip").run(); d1.db.prepare("DELETE FROM ai_gate").run(); }
});

test("gemini needs the billing confirmation (EEA terms) before a key is stored", async () => {
  let r = await call("PUT", "/api/teacher/ai", { auth, body: { reserve: { provider: "gemini", model: "", apiKey: "AIza-test" } } });
  assert.equal(r.status, 400); assert.match(r.json.error, /Abrechnungskonto/);
  r = await call("PUT", "/api/teacher/ai", { auth, body: { reserve: { provider: "gemini", model: "", apiKey: "AIza-test", confirmBilling: true } } });
  assert.equal(r.status, 200, r.text); assert.equal(settingsRow("ai").reserve.billingConfirmed, true);
  r = await call("PUT", "/api/teacher/ai", { auth, body: { reserve: null } });
  assert.equal(r.status, 200);
});

test("KI-Feedback: eine KI-Anfrage gleicht die Antwort mit der bestätigten Checkliste ab – je Punkt erfüllt oder nicht (v:2), für ältere Seiten im Altformat covered/missing; Aufgabe ohne Punkte mit Hinweis; ≤ 18 D1-Abfragen", async () => {
  const answers = ["Licht ist wichtig für die photosynthese", ""];
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen (D1-Abfragen genau)
  try {
    // ältere, noch geöffnete Seiten (ohne v): Altformat – erfüllte Punkte unter covered, die übrigen unter missing
    mock.reset();
    let r = await call("POST", "/api/feedback", { body: { code, answers } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, results: oldResults(CK, answers), aiGenerated: true, digitalSourceType: AI_SOURCE });
    assert.deepEqual(r.json.results[0], { covered: ["Du nennst das Licht."], missing: ["Du nennst die Chloroplasten.", "Du nennst den Sauerstoff."] });
    assert.deepEqual(r.json.results[1], { covered: [], missing: [], note: "Zu dieser Aufgabe gibt es kein KI-Feedback." });
    assert.ok(r.queries <= 18, "D1-Abfragen: " + r.queries);
    assert.equal(mock.state.requests.length, 1);
    const q = mock.state.requests[0];
    assert.equal(q.kind, "check"); assert.equal(q.temperature, 0); assert.deepEqual(q.response_format, { type: "json_object" });
    assert.equal(q.messages[0].content, CHECK_SYSTEM);
    // der Server baut die Nachricht selbst: nur Aufgabe 1 (Aufgabe 2 hat keine Punkte) mit den bestätigten Punkten, dann die Antwort
    assert.equal(q.messages[1].content, buildCheckMessages(tasks, answers, [{ nr: 1, kind: "list", points: CK[0] }]).messages[1].content);
    assert.deepEqual(parsePrompt(q.messages[1].content).map((b) => [b.nr, b.points]), [[1, CK[0]]]);
    assert.equal(q.messages[1].content.includes(tasks[1].text), false);
    // v:2: je Punkt erfüllt oder nicht (ai: das Urteil kommt von der KI), maschinenlesbar gekennzeichnet (Art. 50 Abs. 2 KI-VO)
    mock.reset();
    r = await call("POST", "/api/feedback", { body: { code, answers, v: 2 } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, v: 2, results: [{ kind: "list", points: CK[0], ok: [true, false, false], wrong: [false, false, false], ai: true }, { note: NO_CK_NOTE }],
      aiGenerated: true, digitalSourceType: AI_SOURCE });
    assert.deepEqual(r.json.results, v2Results(CK, answers));
    assert.equal(mock.state.requests.length, 1);
    // alle Punkte erfüllt; tries (die wievielte Prüfung) ändert bei Text und Tabelle nichts
    r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht, Chloroplasten und SAUERSTOFF", "egal"], v: 2, tries: [5, 0] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, [{ kind: "list", points: CK[0], ok: [true, true, true], wrong: [false, false, false], ai: true }, { note: NO_CK_NOTE }]);
    // angesprochen, aber falsch (Mock: „falsch <Schlüsselwort>“) → wrong; fehlt → weder ok noch wrong; ältere Seiten bekommen es als „missing“
    r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht und falsch Sauerstoff", "egal"], v: 2 } });
    assert.deepEqual(r.json.results[0], { kind: "list", points: CK[0], ok: [true, false, false], wrong: [false, false, true], ai: true });
    r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht und falsch Sauerstoff", "egal"] } });
    assert.deepEqual(r.json.results[0], { covered: [CK[0][0]], missing: [CK[0][1], CK[0][2]] });
    // unbekannte Art der Anfrage → 400, nichts an die KI
    mock.reset();
    for (const extra of [{ v: 1 }, { v: 2, mode: "final" }, { v: 2, tries: [1] }, { v: 2, tries: [1, 100] }]) {
      r = await call("POST", "/api/feedback", { body: { code, answers, ...extra } });
      assert.equal(r.status, 400, JSON.stringify(extra)); assert.deepEqual([r.json.code, r.json.error], ["bad_request", "Unbekannte Art der Anfrage. Bitte lade die Seite neu."]);
    }
    assert.equal(mock.state.requests.length, 0);
  } finally { Math.random = rnd; }
});

test("KI-Feedback je Aufgabe (only): nur die gewählte Aufgabe geht an die KI (die übrigen Antworten leer) – Ergebnisse null für die übrigen, gezählt nur das Gesendete; der Knopf unten für die übrigen; gewählte Aufgabe ohne bestätigte Punkte ohne KI und ungezählt; ungültige Auswahl → 400", async () => {
  const jTasks = [
    { text: "Erkläre die Photosynthese.", solution: "- Photosynthese braucht Licht\n- Sauerstoff entsteht" },
    { text: "Deine Meinung?", solution: "" },
    { text: "Warum verdunstet Wasser?", solution: "- Wärme" },
    { text: "Ordne die Stoffe zu.", solution: "- Wasser", answer: { type: "table", columns: ["Stoff", "Zustand"], rows: 2 } },
  ];
  const jCk = [["Du nennst das Licht.", "Du nennst den Sauerstoff."], [], ["Du nennst die Wärme."], ["Du nennst das Wasser."]];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Je Aufgabe", tasks: jTasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, ip = "203.0.113.211";
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [false, []]);   // noch keine bestätigte Checkliste
  await confirmChecklist(c, jCk);
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [true, [1, 3, 4]]);   // daran hängt die Seite die Knöpfe je Aufgabe
  const bucket = async (kind, key) => { const row = d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(await bucketOf(kind, key, SECRET)); return row ? row.count : 0; };
  const counts = async () => [await bucket("feedback", ip), await bucket("feedback_chars", ip), await bucket("sheet_feedback", c)];
  const fb = (answers, only, extra = {}) => call("POST", "/api/feedback", { body: { code: c, answers, ...(only === undefined ? {} : { only }), ...extra }, ip });
  const userMsg = (k = 0) => mock.state.requests[k].messages[1].content;
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen (Zähler und D1-Abfragen genau)
  try {
    // „KI-Feedback nur zu Aufgabe 3“: die übrigen Antworten leer – nur Aufgabe 3 (Aufgabe, Checkliste und Antwort) im Prompt
    mock.reset();
    let a = ["", "", "Durch Wärme", ""], c0 = await counts();
    r = await fb(a, [3]);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, [null, null, { covered: ["Du nennst die Wärme."], missing: [] }, null]);
    assert.equal(r.json.aiGenerated, true);
    assert.ok(r.queries <= 18, "D1-Abfragen: " + r.queries);   // only kostet keine Abfrage mehr
    assert.equal(mock.state.requests.length, 1); assert.equal(mock.state.requests[0].kind, "check");
    let u = userMsg();
    assert.ok(u.startsWith("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 3):\n\n### Aufgabe 3\n"), u);
    assert.ok(u.endsWith("\n\nGib für jede der 1 Aufgaben (Nummern: 3) als JSON zurück, welche Punkte erfüllt sind, welche fehlen und welche falsch sind."), u);
    assert.match(u, /^### Antwort zu Aufgabe 3$/m);
    assert.doesNotMatch(u, /Photosynthese|Meinung|Stoffe|^### (Antwort zu )?Aufgabe [124]$/m);   // weder Aufgabe noch Antwort der übrigen
    assert.deepEqual(parsePrompt(u).map((b) => [b.nr, b.points]), [[3, jCk[2]]]);
    // gezählt: eine KI-Anfrage je IP und Blatt, Zeichen nur der gesendeten Antwort
    assert.deepEqual((await counts()).map((n, i) => n - c0[i]), [1, "Durch Wärme".length, 1]);
    // dieselbe Aufgabe bei einer anderen Schülerin: gleicher Teil vor den Antworten (Präfix-Caching je Aufgabe); v:2 je Punkt
    const head = (x) => x.slice(0, x.indexOf("Antworten der Schülerin bzw. des Schülers:"));
    mock.reset();
    r = await fb(["", "", "Weil die Sonne scheint.", ""], [3], { v: 2 });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, [null, null, { kind: "list", points: jCk[2], ok: [false], wrong: [false], ai: true }, null]);
    assert.equal(head(userMsg()), head(u)); assert.notEqual(userMsg(), u);
    // „KI-Feedback nur zu Aufgabe 4“ (Tabelle): mit den Spalten vor der Antwort
    mock.reset();
    a = ["", "", "", "Stoff | Zustand\nWasser | flüssig"];
    r = await fb(a, [4]);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, [null, null, null, { covered: ["Du nennst das Wasser."], missing: [] }]);
    u = userMsg();
    assert.deepEqual(parsePrompt(u).map((b) => b.nr), [4]);
    assert.ok(u.includes("### Antwort zu Aufgabe 4\nAntwort als Tabelle mit den Spalten: Stoff, Zustand\n<<<\nStoff | Zustand\nWasser | flüssig\n>>>"), u);
    // Knopf unten nach Feedback zu Aufgabe 3 und 4: die übrigen (1 und 2 – Aufgabe 2 ohne Punkte); nur Aufgabe 1 geht an die KI,
    // Aufgabe 2 bekommt wie beim Feedback zum ganzen Blatt den Hinweis, 3 und 4 null (die Seite behält ihr Feedback)
    mock.reset();
    a = ["Pflanzen brauchen Licht.", "", "", ""];
    c0 = await counts();
    r = await fb(a, [2, 1]);   // Reihenfolge egal
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, [oldList(jCk[0], a[0]), OLD_NOTE, null, null]);
    assert.deepEqual(r.json.results[0], { covered: ["Du nennst das Licht."], missing: ["Du nennst den Sauerstoff."] });
    assert.equal(mock.state.requests.length, 1);
    u = userMsg();
    assert.ok(u.startsWith("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 1):\n\n### Aufgabe 1\n"), u);
    assert.doesNotMatch(u, /Meinung|verdunstet|Stoffe/);
    assert.deepEqual((await counts()).map((n, i) => n - c0[i]), [1, a[0].length, 1]);
    // nur Aufgaben ohne bestätigte Punkte gewählt: keine KI, nichts gezählt, nur der Hinweis (v:2 nennt die fehlende Checkliste)
    mock.reset(); c0 = await counts();
    r = await fb(["Licht", "Text", "Wärme", ""], [2]);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, results: [null, OLD_NOTE, null, null], aiGenerated: false });
    r = await fb(["Licht", "Text", "Wärme", ""], [2], { v: 2 });
    assert.deepEqual(r.json, { ok: true, v: 2, results: [null, { note: NO_CK_NOTE }, null, null], aiGenerated: false });
    assert.equal(mock.state.requests.length, 0);
    assert.deepEqual(await counts(), c0);
    // ungültige Auswahl: nie stillschweigend „alle“, nichts an die KI, nichts gezählt
    for (const only of [[], [0], [5], [-1], [1, 1], [3, 1, 3], ["1"], [1.5], "1", { 0: 1 }, [1, 2, 3, 4, 4]]) {
      r = await fb(["Licht", "", "Wärme", ""], only);
      assert.equal(r.status, 400, JSON.stringify(only)); assert.equal(r.json.code, "bad_answers");
      assert.equal(r.json.error, "Die Auswahl der Aufgaben passt nicht zu diesem Feibeitsblatt. Bitte lade die Seite neu.");
    }
    // die Antworten müssen weiter vollständig (alle Aufgaben, leer erlaubt) mitkommen
    r = await fb(["Licht"], [1]);
    assert.equal(r.status, 400); assert.equal(r.json.code, "bad_answers");
    assert.equal(mock.state.requests.length, 0); assert.deepEqual(await counts(), c0);
    // ohne only (bzw. null) wie bisher: alle Aufgaben mit Punkten in einer Anfrage
    for (const only of [undefined, null]) {
      mock.reset();
      a = ["Licht", "", "Wärme", "Stoff | Zustand\nWasser | fest"];
      r = await fb(a, only);
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.results, oldResults(jCk, a));
      assert.equal(mock.state.requests.length, 1); assert.match(userMsg(), /\(Nummern: 1, 3, 4\):/);
    }
  } finally { Math.random = rnd; }
  r = await call("DELETE", "/api/teacher/sheets/" + c, { auth });
  assert.equal(r.status, 200);
});

test("aiFeedback: false ohne bestätigte Checkliste (die Weltkarte zählt nie, auch nicht mit Punkten); das Feedback braucht dann keine KI; ein bestätigter Punkt zur Textaufgabe macht es wahr", async () => {
  const map = { type: "map", map: "world", items: [{ id: "kaffee", label: "Kaffee", countries: [{ id: "076", name: "Brasilien" }] }] };
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Ohne KI", tasks: [{ text: "Ordne zu", solution: "wird verworfen", answer: map }, { text: "Schreibe", solution: "  " }] } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code;
  r = await call("GET", "/api/sheet/" + c);
  assert.equal(r.json.sheet.aiFeedback, false);
  assert.deepEqual(r.json.sheet.aiTasks, []);   // keine Aufgabe mit bestätigten Punkten: auch keine Knöpfe je Aufgabe
  assert.equal(/wird verworfen|solution/.test(r.text), false);
  mock.reset();
  r = await call("POST", "/api/feedback", { body: { code: c, answers: ["", "Text"] } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { ok: true, results: [OLD_NOTE, OLD_NOTE], aiGenerated: false });
  assert.equal(mock.state.requests.length, 0);
  // Punkte nur zur Weltkarte: weiter kein KI-Feedback
  await confirmChecklist(c, [["Du ordnest Kaffee zu."], []]);
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [false, []]);
  // ein bestätigter Punkt zur Textaufgabe (auch ohne Vorschläge für die Checkliste): KI-Feedback zu Aufgabe 2
  await confirmChecklist(c, [[], ["Du schreibst einen Text."]]);
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [true, [2]]);
  r = await call("POST", "/api/feedback", { body: { code: c, answers: ["", "Mein Text"], v: 2 } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.results, [{ note: NO_CK_NOTE }, v2List(["Du schreibst einen Text."], "Mein Text")]);
  assert.deepEqual(mock.state.requests.map((q) => q.kind), ["check"]);
  r = await call("GET", "/api/sheet/" + code);
  assert.equal(r.json.sheet.aiFeedback, true);
  r = await call("DELETE", "/api/teacher/sheets/" + c, { auth });
  assert.equal(r.status, 200, r.text);
});

test("aiTasks: Nummern der Aufgaben mit KI-Feedback (Text und Tabelle mit bestätigten Punkten; nie Weltkarte oder Foto, auch nicht mit Punkten) – nur Ja/Nein, nie Punkte oder Auftrag, keine zusätzliche D1-Abfrage; nur öffentlich", async () => {
  const map = { type: "map", map: "world", items: [{ id: "kaffee", label: "Kaffee", countries: [{ id: "076", name: "Brasilien" }] }] };
  const table = { type: "table", columns: ["Ursache", "Folge"], rows: 3 };
  const mixed = [
    { text: "Erkläre den Treibhauseffekt.", solution: "Auftrag-Eins: CO2 nennen" },        // 1 Text mit Punkten
    { text: "Deine Meinung?", solution: " \n " },                                         // 2 Text ohne Punkte
    { text: "Fülle die Tabelle.", solution: "Auftrag-Drei: zwei Folgen", answer: table },   // 3 Tabelle mit Punkten
    { text: "Ordne zu.", solution: "Auftrag-Vier wird verworfen", answer: map },          // 4 Weltkarte: nie an die KI
    { text: "Fotografiere dein Plakat.", solution: "Vorschlag-Fünf", answer: { type: "photo" } },   // 5 Foto: nie an die KI (die Vorschläge bleiben gespeichert)
    { text: "Tabelle ohne Punkte.", solution: "Auftrag-Sechs", answer: table },             // 6 Tabelle mit Auftrag, aber ohne Punkte
    { text: "Fasse zusammen.", solution: "Auftrag-Sieben: kurz" },                         // 7 Text mit Punkten
  ];
  const ck = [["Punkt-Eins: Du nennst CO2."], [], ["Punkt-Drei: Du nennst zwei Folgen."], ["Punkt-Vier: Du ordnest zu."], ["Punkt-Fünf: Du zeigst dein Plakat."], [], ["Punkt-Sieben: Du fasst kurz zusammen."]];
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen (D1-Abfragen genau vergleichen)
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Gemischt", tasks: mixed } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code;
  try {
    r = await call("GET", "/api/sheet/" + c);
    assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [false, []]);   // ohne bestätigte Checkliste – auch mit Aufträgen
    await confirmChecklist(c, ck, { ai: true });
    r = await call("GET", "/api/sheet/" + c);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.sheet.aiFeedback, true);
    assert.deepEqual(r.json.sheet.aiTasks, [1, 3, 7]);   // aufsteigend, 1-basiert
    assert.deepEqual(r.json.sheet.tasks.map((t) => t.answer.type), ["text", "text", "table", "map", "photo", "table", "text"]);
    assert.ok(r.json.sheet.tasks.every((t) => !("ai" in t) && !("solution" in t)));   // auf Blattebene, nicht je Aufgabe
    assert.equal(/Auftrag-|Punkt-|solution/.test(r.text), false, r.text);   // nie der Auftrag, nie die Punkte
    assert.equal(r.queries, 4);
    assert.equal((await call("GET", "/api/sheet/" + code)).queries, r.queries);   // keine zusätzliche D1-Abfrage
    // dieselbe Auswahl wie beim Feedback zum ganzen Blatt: genau diese Aufgaben gehen an die KI
    mock.reset();
    const answers = ["CO2", "Finde ich gut.", "Ursache | Folge\nCO2 | Wärme", "", "[Foto]", "a | b", "Kurz."];
    r = await call("POST", "/api/feedback", { body: { code: c, answers }, ip: "203.0.113.212" });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(parsePrompt(mock.state.requests[0].messages[1].content).map((b) => b.nr), [1, 3, 7]);
    assert.deepEqual(r.json.results.map((x, i) => (x && !x.note ? i + 1 : null)).filter(Boolean), [1, 3, 7]);
    assert.equal(/Punkt-Vier|Punkt-Fünf|Vorschlag-Fünf|\[Foto\]/.test(mock.state.requests[0].messages[1].content), false);
    // je Aufgabe einzeln: auf jeder Nummer aus aiTasks geht genau diese Aufgabe an die KI
    for (const n of [1, 3, 7]) {
      mock.reset();
      const one = answers.map((x, i) => (i === n - 1 ? x : ""));
      r = await call("POST", "/api/feedback", { body: { code: c, answers: one, only: [n] }, ip: "203.0.113.212" });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(parsePrompt(mock.state.requests[0].messages[1].content).map((b) => b.nr), [n]);
      assert.deepEqual(r.json.results.map((x, i) => (x ? i + 1 : null)).filter(Boolean), [n]);
    }
    // Lehrkraft-Ansicht (sie kennt Aufträge und Punkte ohnehin): kein aiTasks, dafür ckOpen (Aufgaben 2 und 6 ohne Punkte)
    r = await call("GET", "/api/teacher/sheets/" + c, { auth });
    assert.equal("aiTasks" in r.json.sheet, false);
    assert.equal(r.json.sheet.ckOpen, 2);
    // Blatt nur mit Weltkarte und Foto: leer, kein KI-Feedback – auch mit bestätigten Punkten
    r = await call("POST", "/api/teacher/sheets", { auth, body: { tasks: [{ text: "Ordne zu.", solution: "x", answer: map }, { text: "Foto", solution: "y", answer: { type: "photo" } }] } });
    assert.equal(r.status, 200, r.text);
    const c2 = r.json.code;
    await confirmChecklist(c2, [["Du ordnest zu."], ["Du zeigst das Foto."]]);
    r = await call("GET", "/api/sheet/" + c2);
    assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [false, []]);
    r = await call("GET", "/api/teacher/sheets", { auth });
    assert.equal(r.json.sheets.find((x) => x.code === c2).ckOpen, 0);   // ckOpen zählt nur Text- und Tabellenaufgaben
    assert.equal((await call("DELETE", "/api/teacher/sheets/" + c2, { auth })).status, 200);
    // ein Blatt mit genau einer Aufgabe mit Punkten: eine Nummer (die Seite zeigt dann nur den Knopf unten)
    r = await call("GET", "/api/sheet/" + code);
    assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [true, [1]]);
  } finally { Math.random = rnd; }
  assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
});

test("Lückentext: KI-Feedback immer (ohne Checkliste) – Eindeutiges entscheidet der Server (Wort der Lehrkraft, leer, anderer Baustein), andere Wörter ohne Vorgaben die KI; die 3. Prüfung bringt die richtigen Wörter der noch falschen Lücken mit; Altformat „Lücke n stimmt.“; nie die Lösungen öffentlich", async () => {
  const gTasks = [
    { text: "Setze die Hauptstadt ein.", solution: "Achte auf Synonyme.", answer: { type: "gap", mode: "free", parts: ["Die Hauptstadt von Frankreich ist ", ", sie liegt an der ", "."], gaps: [{ a: "Paris", alts: ["Lutetia"] }, { a: "Seine" }] } },
    { text: "Setze die Farben ein.", answer: { type: "gap", mode: "bank", parts: ["Der Himmel ist ", ", das Gras ist ", "."], gaps: [{ a: "blau" }, { a: "grün" }], extra: ["rot"] } },
    { text: "Erkläre die Photosynthese.", solution: "- Licht" },
  ];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Lücken", tasks: gTasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, ip = "203.0.113.214";
  const bucket = async (kind, key) => { const row = d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(await bucketOf(kind, key, SECRET)); return row ? row.count : 0; };
  const counts = async () => [await bucket("feedback", ip), await bucket("feedback_chars", ip), await bucket("sheet_feedback", c)];
  const fb = (answers, extra = {}) => call("POST", "/api/feedback", { body: { code: c, answers, v: 2, ...extra }, ip });
  const rnd = Math.random; Math.random = () => 0.5;
  try {
    // öffentlich: KI-Feedback zu den Lückentexten schon ohne Checkliste; nie die Lösungen (mit Bausteinen nur die Bausteine, alphabetisch)
    r = await call("GET", "/api/sheet/" + c);
    assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [true, [1, 2]]);
    assert.deepEqual(r.json.sheet.tasks.map((t) => t.answer), [
      { type: "gap", mode: "free", parts: gTasks[0].answer.parts },
      { type: "gap", mode: "bank", parts: gTasks[1].answer.parts, bank: ["blau", "grün", "rot"] },
      { type: "text" }]);
    assert.equal(/Paris|Lutetia|Seine|Synonyme/.test(r.text), false, r.text);
    // Checkliste: nur die Textaufgabe kann Punkte haben (ckTasks); KI-Feedback gibt es schon (Lückentext)
    r = await call("GET", "/api/teacher/sheets/" + c + "/checklist", { auth });
    assert.deepEqual(r.json, { ok: true, checklist: null, aiFeedback: true, aiReady: true, ckTasks: [3], version: 1 });
    // eindeutig: Wort der Lehrkraft (ohne Groß-/Kleinschreibung) bzw. ein weiteres richtiges → erfüllt; ein anderer Baustein → nicht
    // erfüllt – keine KI, nichts gezählt, aiGenerated false (auch ohne eingerichteten KI-Dienst)
    const aiRow = d1.db.prepare("SELECT value FROM settings WHERE key='ai'").get().value;
    d1.db.prepare("DELETE FROM settings WHERE key='ai'").run();
    let c0 = await counts();
    try {
      mock.reset();
      r = await fb(["Lücke 1: paris\nLücke 2: Seine", "Lücke 1: blau\nLücke 2: rot", ""]);
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json, { ok: true, v: 2, results: [{ kind: "gap", ok: [true, true], wrong: [false, false], ai: false }, { kind: "gap", ok: [true, false], wrong: [false, true], ai: false }, { note: NO_CK_NOTE }], aiGenerated: false });
      r = await fb(["Lücke 1: Lutetia", "", ""]);   // leere Lücken: fehlen noch (nicht falsch)
      assert.deepEqual(r.json.results, [{ kind: "gap", ok: [true, false], wrong: [false, false], ai: false }, { kind: "gap", ok: [false, false], wrong: [false, false], ai: false }, { note: NO_CK_NOTE }]);
      // Altformat (ältere Seiten): je Lücke ein Satz
      r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Lücke 1: Lutetia", "Lücke 1: blau\nLücke 2: grün", ""] }, ip });
      assert.deepEqual(r.json, { ok: true, aiGenerated: false, results: [
        { covered: ["Lücke 1 stimmt."], missing: ["Lücke 2: prüfe das Wort noch einmal."] }, { covered: ["Lücke 1 stimmt.", "Lücke 2 stimmt."], missing: [] }, OLD_NOTE] });
      // ein anderes Wort ohne Vorgaben braucht die KI – ohne KI-Dienst 503
      r = await fb(["Lücke 1: Pariis", "", ""]);
      assert.equal(r.status, 503, r.text); assert.equal(r.json.code, "ai_not_configured");
    } finally { d1.db.prepare("INSERT INTO settings(key,value) VALUES('ai',?)").run(aiRow); }
    assert.equal(mock.state.requests.length, 0); assert.deepEqual(await counts(), c0);
    // andere Wörter ohne Vorgaben beurteilt die KI (Mock: dieselben vier ersten Buchstaben wie eine Lösung); nur diese Lücken gehen an die KI
    mock.reset(); c0 = await counts();
    const a = ["Lücke 1: Pariis\nLücke 2: Rhein", "Lücke 1: blau", ""];
    r = await fb(a);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, v: 2, results: [{ kind: "gap", ok: [true, false], wrong: [false, true], ai: true }, { kind: "gap", ok: [true, false], wrong: [false, false], ai: false }, { note: NO_CK_NOTE }],
      aiGenerated: true, digitalSourceType: AI_SOURCE });
    assert.equal(mock.state.requests.length, 1);
    const u = mock.state.requests[0].messages[1].content;
    assert.ok(u.startsWith("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 1):\n\n### Aufgabe 1\n"), u);
    assert.ok(u.includes("Lückentext (ohne Vorgaben):\n<<<\nDie Hauptstadt von Frankreich ist [Lücke 1], sie liegt an der [Lücke 2].\n>>>\nLösungen der Lehrkraft:\n<<<\nLücke 1: Paris (ebenfalls richtig: Lutetia)\nLücke 2: Seine\n>>>"), u);
    assert.ok(u.includes("### Antwort zu Aufgabe 1\nZu beurteilende Lücken (je Zeile „Lücke n: eingesetztes Wort“):\n<<<\nLücke 1: Pariis\nLücke 2: Rhein\n>>>"), u);
    assert.equal(/Farben|blau|Photosynthese/.test(u), false, "der Lückentext mit Bausteinen entscheidet der Server allein");
    assert.deepEqual((await counts()).map((n, i) => n - c0[i]), [1, a[0].length, 1]);   // gezählt nur die Antwort, die zur KI ging
    // die 3. Prüfung (tries) bringt die richtigen Wörter der noch falschen Lücken mit – auch beim Lückentext mit Bausteinen; vorher nicht
    r = await fb(a, { tries: [2, 2, 0] });
    assert.deepEqual(r.json.results.slice(0, 2), [{ kind: "gap", ok: [true, false], wrong: [false, true], ai: true }, { kind: "gap", ok: [true, false], wrong: [false, false], ai: false }]);
    r = await fb(a, { tries: [3, 4, 0] });
    assert.deepEqual(r.json.results.slice(0, 2), [{ kind: "gap", ok: [true, false], wrong: [false, true], ai: true, reveal: [null, "Seine"] }, { kind: "gap", ok: [true, false], wrong: [false, false], ai: false, reveal: [null, "grün"] }]);
    r = await fb(a, { tries: [3, 0, 0], only: [2] });   // nur der Lückentext mit Bausteinen: keine KI
    assert.deepEqual(r.json, { ok: true, v: 2, results: [null, { kind: "gap", ok: [true, false], wrong: [false, false], ai: false }, null], aiGenerated: false });
    // Hinweise zu einem Lückentext: die Einfärbung je Lücke; nach der 3. Prüfung stehen die vorgesagten Wörter im Prompt
    mock.reset();
    r = await fb(a, { mode: "hint", only: [1], hint: { ok: [true, false] }, tries: [3, 0, 0] });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, v: 2, hint: expectedHint([true, false]), aiGenerated: true, digitalSourceType: AI_SOURCE });
    const h = mock.state.requests[0].messages[1].content;
    assert.equal(mock.state.requests[0].kind, "hint");
    assert.ok(h.includes("Einfärbung der Checkliste nach der Prüfung:\n<<<\nLücke 1: erfüllt (grün)\nLücke 2: fehlt noch (orange)\n>>>\nBereits vorgesagt:\n<<<\nLücke 2: Seine\n>>>"), h);
    mock.reset();
    r = await fb(a, { mode: "hint", only: [1], hint: { ok: [true, false] }, tries: [2, 0, 0] });
    assert.equal(r.status, 200, r.text);
    assert.equal(mock.state.requests[0].messages[1].content.includes("Bereits vorgesagt"), false);
    r = await fb(a, { mode: "hint", only: [1], hint: { ok: [true, false, true] } });   // drei Lücken? Die Checkliste (der Text) passt nicht mehr
    assert.equal(r.status, 409, r.text); assert.equal(r.json.code, "checklist_changed");
    // eine Textaufgabe bekommt KI-Feedback erst mit bestätigten Punkten
    await confirmChecklist(c, [[], [], ["Du nennst das Licht."]]);
    r = await call("GET", "/api/sheet/" + c);
    assert.deepEqual(r.json.sheet.aiTasks, [1, 2, 3]);
  } finally { Math.random = rnd; }
  assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
});

test("Argumentationswippe: KI-Feedback immer (feste Punkte) – zwei Argumente je Seite zählt der Server, die passende Seite beurteilt die KI ohne die Gewichte; eigene Punkte der Checkliste dahinter (höchstens 5); Hinweise; große Abgaben wie bei Foto-Blättern", async () => {
  const Q = "Ist das Bundesverfassungsgericht zu mächtig?";
  const wTasks = [
    { text: "Sammle Argumente auf deiner Wippe.", solution: "", answer: { type: "wippe", q: Q, extra: 1 } },
    { text: "Bewerte die Urteilsfrage.", solution: "Du fällst ein Werturteil." },
  ];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Wippe", tasks: wTasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, ip = "203.0.113.215";
  const fb = (answers, extra = {}) => call("POST", "/api/feedback", { body: { code: c, answers, v: 2, ...extra }, ip });
  // öffentlich: die Urteilsfrage, KI-Feedback zur Wippe auch ohne Checkliste; die Bewertungsaufgabe erst mit bestätigten Punkten
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.tasks.map((t) => t.answer), [{ type: "wippe", q: Q }, { type: "text" }]);
  assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [true, [1]]);
  r = await call("GET", "/api/teacher/sheets/" + c, { auth });
  assert.deepEqual(r.json.sheet.tasks[0].answer, { type: "wippe", q: Q });
  r = await call("GET", "/api/teacher/sheets/" + c + "/checklist", { auth });
  assert.deepEqual(r.json.ckTasks, [1, 2]);
  // Notlösung (KI des Feibeitsblatts): Punkte nur zur Bewertungsaufgabe
  mock.reset();
  r = await call("POST", "/api/teacher/sheets/" + c + "/checklist", { auth, body: {} });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.draft.tasks.map((t) => t.points.length > 0), [false, true]);
  // eine Seite mit einem, die andere mit zwei Argumenten; die Gewichte gehen nie an die KI
  const a = "Pro (+3): Es kann Gesetze für nichtig erklären.\nContra (−2): Seine Richter werden vom Parlament gewählt.\nContra (−1): Es schützt die Grundrechte.";
  mock.reset();
  r = await fb([a, ""], { only: [1] });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { ok: true, v: 2, results: [{ kind: "list", points: WIPPE_FIXED, ok: [false, true, true], wrong: [false, false, false], ai: true }, null],
    aiGenerated: true, digitalSourceType: AI_SOURCE });
  assert.equal(mock.state.requests.length, 1);
  const u = mock.state.requests[0].messages[1].content;
  assert.ok(u.includes("Argumentationswippe zur Urteilsfrage:\n<<<\n" + Q + "\n>>>"), u);
  assert.ok(u.includes("<<<\nPro: Es kann Gesetze für nichtig erklären.\nContra: Seine Richter werden vom Parlament gewählt.\nContra: Es schützt die Grundrechte.\n>>>"), u);
  assert.equal(/\(\+3\)|\(−2\)|\(−1\)|mindestens zwei Argumente/.test(u), false, "keine Gewichte und keine Zählpunkte an die KI");
  // ein Argument auf der falschen Seite (die Mock-KI erkennt „falsche Seite“): angesprochen, aber falsch (rot)
  r = await fb(["Pro (+1): Eins.\nPro (+2): Liegt auf der falschen Seite.\nContra (−1): Drei.\nContra (−3): Vier.", ""], { only: [1] });
  assert.deepEqual(r.json.results[0], { kind: "list", points: WIPPE_FIXED, ok: [true, true, false], wrong: [false, false, true], ai: true });
  // eigene Punkte der Checkliste: höchstens 5 zur Wippe, sie kommen hinter die festen
  const six = Array.from({ length: 6 }, (_, k) => "Du nennst Punkt " + k + ".");
  r = await call("PUT", "/api/teacher/sheets/" + c + "/checklist", { auth, body: { ai: false, tasks: [{ n: 1, points: six }, { n: 2, points: ["Du nennst die Grundrechte."] }] } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Aufgabe 1: höchstens 5 eigene Punkte.");
  await confirmChecklist(c, [["Du nennst die Grundrechte."], ["Du nennst die Grundrechte."]]);
  r = await fb([a, "Die Grundrechte sind wichtig."]);
  assert.deepEqual(r.json.results, [{ kind: "list", points: WIPPE_FIXED.concat("Du nennst die Grundrechte."), ok: [false, true, true, true], wrong: [false, false, false, false], ai: true },
    { kind: "list", points: ["Du nennst die Grundrechte."], ok: [true], wrong: [false], ai: true }]);
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.aiTasks, [1, 2]);
  // Hinweise: alle Punkte samt der festen; die Zahl muss stimmen
  mock.reset();
  r = await fb([a, ""], { mode: "hint", only: [1], hint: { ok: [false, true, true, true] } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { ok: true, v: 2, hint: expectedHint([false, true, true, true]), aiGenerated: true, digitalSourceType: AI_SOURCE });
  const h = mock.state.requests[0].messages[1].content;
  assert.ok(h.includes("1. fehlt noch (orange)\n2. erfüllt (grün)\n3. erfüllt (grün)\n4. erfüllt (grün)"), h);
  assert.equal(/\(\+3\)|\(−2\)/.test(h), false);
  r = await fb([a, ""], { mode: "hint", only: [1], hint: { ok: [false, true, true] } });
  assert.equal(r.status, 409); assert.equal(r.json.code, "checklist_changed");
  // höchstens 3 Wippen je Blatt
  r = await call("POST", "/api/teacher/sheets", { auth, body: { tasks: Array.from({ length: 4 }, () => ({ text: "Wippe", answer: { type: "wippe", q: Q } })) } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Höchstens 3 Argumentationswippen je Feibeitsblatt.");
  // Abgabe mit Bild der Wippe: wie bei Foto-Blättern bis LIMITS.photoEnvelopeBytes
  const img = "data:image/jpeg;base64,/9j/" + "A".repeat(4 * 110000);
  const envelope = await makeEnvelope(T.publicKey, { v: 1, stage: "final", sheetCode: c, person: { vorname: "Ida", nachname: "Wi", geburtsdatum: "--03-04", klasse: "9a" },
    answers: [{ first: a, final: a, photo: img, wippe: true }, { first: "", final: "" }] });
  assert.ok(JSON.stringify(envelope).length > LIMITS.envelopeBytes);
  r = await call("POST", "/api/submit", { body: { code: c, envelope }, ip });
  assert.equal(r.status, 200, r.text);
  assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
});

test("Ausführlichere Hinweise (mode hint, nur mit v:2): genau eine Aufgabe, ihre geprüfte Antwort und die Einfärbung je Punkt (Lerngruppe aus der Checkliste) → höchstens fünf Sätze; Checkliste inzwischen geändert → 409; leere Antwort → 400; gezählt wie eine Prüfung", async () => {
  const hTasks = [{ text: "Erkläre die Photosynthese.", solution: "Verrate die Lösung nicht." }, { text: "Deine Meinung?" }];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Hinweise", tasks: hTasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, ip = "203.0.113.215", answers = ["Pflanzen brauchen Licht.", ""];
  await confirmChecklist(c, [CK[0], []], { grade: 8 });
  const bucket = async (kind, key) => { const row = d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(await bucketOf(kind, key, SECRET)); return row ? row.count : 0; };
  const counts = async () => [await bucket("feedback", ip), await bucket("feedback_chars", ip), await bucket("sheet_feedback", c)];
  const hint = (extra = {}) => call("POST", "/api/feedback", { body: { code: c, answers, v: 2, mode: "hint", only: [1], hint: { ok: [true, false, false] }, ...extra }, ip });
  const rnd = Math.random; Math.random = () => 0.5;
  try {
    mock.reset();
    let c0 = await counts();
    r = await hint();
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, v: 2, hint: expectedHint([true, false, false]), aiGenerated: true, digitalSourceType: AI_SOURCE });
    assert.ok(r.queries <= 18, "D1-Abfragen: " + r.queries);
    assert.equal(mock.state.requests.length, 1);
    const q = mock.state.requests[0], u = q.messages[1].content;
    assert.equal(q.kind, "hint"); assert.equal(q.temperature, 0.3); assert.equal(q.messages[0].content, HINT_SYSTEM);
    assert.ok(u.startsWith("Aufgabe, Material und Checkliste der Lehrkraft:\n\n### Aufgabe 1\nAufgabenstellung:\n<<<\nErkläre die Photosynthese.\n>>>\n" +
      "Erwartungen der Lehrkraft (nur zur Beurteilung):\n<<<\nVerrate die Lösung nicht.\n>>>\nCheckliste der Lehrkraft:\n<<<\n1. Du nennst das Licht.\n2. Du nennst die Chloroplasten.\n3. Du nennst den Sauerstoff.\n>>>\n" +
      "Lerngruppe: Klasse 8 (Sekundarstufe I)\n\nEinfärbung der Checkliste nach der Prüfung:\n<<<\n1. erfüllt (grün)\n2. fehlt noch (orange)\n3. fehlt noch (orange)\n>>>\n"), u);
    assert.ok(u.endsWith("Antwort der Schülerin bzw. des Schülers (so wurde sie geprüft):\n<<<\nPflanzen brauchen Licht.\n>>>\n\nSchreibe deine Erklärung (höchstens fünf Sätze) als JSON."), u);
    assert.equal(u.includes("Deine Meinung"), false);
    assert.deepEqual((await counts()).map((n, i) => n - c0[i]), [1, answers[0].length, 1], "gezählt wie eine Prüfung");
    // angesprochen, aber falsch (wrong je Punkt) → „(rot)“; ein falsches wrong (andere Länge) → 400
    mock.reset();
    r = await hint({ hint: { ok: [true, false, false], wrong: [false, false, true] } });
    assert.equal(r.status, 200, r.text);
    assert.ok(mock.state.requests[0].messages[1].content.includes("\n<<<\n1. erfüllt (grün)\n2. fehlt noch (orange)\n3. angesprochen, aber falsch (rot)\n>>>\n"));
    r = await hint({ hint: { ok: [true, false, false], wrong: [true] } });
    assert.equal(r.status, 400, r.text);
    // alles erfüllt → kurzes Lob
    r = await hint({ hint: { ok: [true, true, true] } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.hint, expectedHint([true, true, true]));
    // nichts an die KI, nichts gezählt: Checkliste inzwischen geändert (andere Zahl Punkte), Aufgabe ohne Punkte, leere Antwort, keine
    // oder mehrere Aufgaben, ältere Seite (ohne v:2), fehlende Einfärbung
    mock.reset(); c0 = await counts();
    for (const ok of [[true, false], [true, false, false, true]]) {
      r = await hint({ hint: { ok } });
      assert.equal(r.status, 409, r.text); assert.deepEqual([r.json.code, r.json.error], ["checklist_changed", "Deine Lehrkraft hat die Checkliste zu dieser Aufgabe geändert. Lass deine Antwort bitte noch einmal von der KI prüfen."]);
    }
    r = await hint({ only: [2], hint: { ok: [true] } });
    assert.equal(r.status, 409); assert.equal(r.json.code, "checklist_changed");
    r = await hint({ answers: [" \n ", ""] });
    assert.equal(r.status, 400); assert.deepEqual([r.json.code, r.json.error], ["bad_answers", "Ohne Antwort gibt es keine Hinweise."]);
    for (const only of [null, [1, 2]]) {
      r = await hint({ only });
      assert.equal(r.status, 400, JSON.stringify(only)); assert.deepEqual([r.json.code, r.json.error], ["bad_request", "Die ausführlicheren Hinweise gibt es nur zu einer Aufgabe."]);
    }
    for (const extra of [{ v: undefined }, { hint: undefined }, { hint: { ok: [] } }, { hint: { ok: [1, 0, 0] } }]) {
      r = await hint(extra);
      assert.equal(r.status, 400, JSON.stringify(extra)); assert.equal(r.json.code, "bad_request");
    }
    // der KI-Dienst wurde geändert (anderer Hinweis zum Datenschutz) → 409 ai_changed, nichts gesendet
    r = await hint({ recipients: ["groq"] });
    assert.equal(r.status, 409); assert.equal(r.json.code, "ai_changed");
    assert.equal(mock.state.requests.length, 0); assert.deepEqual(await counts(), c0);
    // KI-Fehler wie bei der Prüfung: kein brauchbares JSON → 502 ai_error (gezählt), ausgelastet → 429 ai_busy (erstattet)
    mock.setMode("badjson");
    r = await hint();
    assert.equal(r.status, 502, r.text); assert.deepEqual([r.json.code, r.json.aiCode], ["ai_error", "BAD_JSON"]);
    assert.deepEqual((await counts()).map((n, i) => n - c0[i]), [1, answers[0].length, 1]);
    mock.setMode("429soft"); d1.db.prepare("DELETE FROM ai_skip").run();
    r = await hint();
    assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "ai_busy"); assert.ok(r.json.retryAfter >= 5 && r.json.retryAfter <= 60);
    assert.deepEqual((await counts()).map((n, i) => n - c0[i]), [1, answers[0].length, 1], "Wartefehler: erstattet");
  } finally {
    Math.random = rnd; mock.setMode("ok"); d1.db.prepare("DELETE FROM ai_skip").run();
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
  }
});

test("finale KI-Rückmeldung gibt es nicht mehr: final (ältere, noch geöffnete Seiten nach der Abgabe) → 409 final_gone – sofort, ohne D1, ohne KI und ohne Zählung; final:false bzw. null ist eine normale Prüfung", async () => {
  const ip = "203.0.113.169";
  const counted = async () => Promise.all(["feedback", "feedback_chars", "sheet_feedback", "lookup_miss"].map(async (kind) => {
    const row = d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(await bucketOf(kind, kind === "sheet_feedback" ? code : ip, SECRET));
    return row ? row.count : 0;
  }));
  const rnd = Math.random; Math.random = () => 0.5;
  try {
    mock.reset();
    const c0 = await counted();
    for (const extra of [{ final: true, attempt: "0f1e2d3c4b5a6978", receivedAt: Date.now() }, { final: true }, { final: "ja" }, { final: 1, only: [1] }, { final: true, v: 2 }]) {
      const r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""], ...extra }, ip });
      assert.equal(r.status, 409, JSON.stringify(extra)); assert.deepEqual([r.json.code, r.json.error], ["final_gone", "Eine finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr."]);
      assert.equal(r.queries, 0, "nichts gelesen");
    }
    // auch zu einem Blatt, das es nicht (mehr) gibt
    let r = await call("POST", "/api/feedback", { body: { code: "K7QM4X", answers: [], final: true }, ip });
    assert.equal(r.status, 409); assert.equal(r.json.code, "final_gone");
    assert.equal(mock.state.requests.length, 0);
    assert.deepEqual(await counted(), c0, "nichts gezählt");
    for (const final of [false, null]) {
      r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""], final }, ip });
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.results, oldResults(CK, ["Licht", ""]));
    }
  } finally { Math.random = rnd; }
});

test("AI gate spaces parallel requests (custom: 1 s)", async () => {
  mock.reset();
  const t0 = Date.now();
  const [a, b] = await Promise.all([1, 2].map(() => call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "198.51.100.9" })));
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  const at = mock.state.requests.map((x) => x.at).sort();
  assert.ok(at[1] - at[0] >= 900, "Abstand " + (at[1] - at[0]) + " ms");
  assert.ok(Date.now() - t0 < 10000);
});

test("submit and list submissions (decryptable), counts", async () => {
  const payload = { v: 1, sheetCode: code, person: { vorname: "Max", nachname: "Mu", geburtsdatum: "2011-05-04", klasse: "8b" }, answers: [{ first: "a", final: "b" }] };
  const envelope = await makeEnvelope(T.publicKey, payload);
  let r = await call("POST", "/api/submit", { body: { code, envelope } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.retentionDays, settingsRow("privacy").retentionDays);   // die Bestätigungsseite nennt das Löschdatum (Frist jetzt)
  r = await call("GET", "/api/teacher/sheets/" + code + "/submissions", { auth });
  assert.equal(r.json.submissions.length, 1); assert.equal(r.json.next, null);
  assert.deepEqual(await openEnvelope(T.privateKey, r.json.submissions[0].envelope), payload);
  assert.equal(typeof r.json.submissions[0].receivedAt, "number");
  assert.equal(r.json.submissions[0].finalEnv, null);   // finale KI-Rückmeldung nur bei älteren Abgaben (bis zum 02.12.2026), neue gibt es nicht
  const rows = d1.db.prepare("SELECT * FROM submissions").all();
  assert.deepEqual(Object.keys(rows[0]).sort(), ["attempt", "envelope", "final_at", "final_env", "id", "received_at", "sheet_code", "stage"]);
  assert.equal(rows[0].final_at, null);   // erst das Holen der Lösungen (POST /api/solution) schließt eine Abgabe ab
  assert.equal(rows[0].final_env, null);
  assert.equal(rows[0].stage, "final"); assert.equal(rows[0].attempt, null);   // ohne Angabe: Abgabe ohne Kennung
  assert.equal(rows[0].envelope.includes("Max"), false);
  // Seitenweise: 52 weitere Abgaben → Seite 1 hat 50 + next, Seite 2 den Rest; Kappung je Blatt (Anzahl und Bytes)
  for (let i = 0; i < 52; i++) await call("POST", "/api/submit", { body: { code, envelope }, ip: "198.51.100." + (2 + (i % 100)) });
  r = await call("GET", "/api/teacher/sheets/" + code + "/submissions", { auth });
  assert.equal(r.json.submissions.length, 50); assert.equal(r.json.next, r.json.submissions[49].id);
  const r2 = await call("GET", "/api/teacher/sheets/" + code + "/submissions?after=" + r.json.next, { auth });
  assert.equal(r2.json.submissions.length, 3); assert.equal(r2.json.next, null);
  assert.ok(r2.json.submissions.every((s) => s.id > r.json.next));
  const { LIMITS } = await import("../../worker/lib.js");
  const savedMax = LIMITS.submissionsPerSheet; LIMITS.submissionsPerSheet = 53;
  try {
    const full = await call("POST", "/api/submit", { body: { code, envelope } });
    assert.equal(full.status, 409); assert.equal(full.json.code, "too_many_submissions");
  } finally { LIMITS.submissionsPerSheet = savedMax; }
  d1.db.prepare("DELETE FROM submissions WHERE id > ?").run(rows[0].id);
});

test("Antwortart Foto: mit Vorschlägen für die Checkliste gespeichert (höchstens 3 je Blatt), nie im Prüf-Prompt; große Umschläge nur bei Blättern mit Foto-Aufgabe; Liste seitenweise nach Bytes", async () => {
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Plakat", tasks: [
    { text: "Fotografiere dein Kunstwerk.", solution: "Vorschlag-Marker", answer: { type: "photo", hint: "weg", maxBytes: 9 } },
    { text: "Erkläre die Photosynthese.", solution: "- Licht" }] } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code;
  const stored = JSON.parse(d1.db.prepare("SELECT tasks FROM sheets WHERE code=?").get(c).tasks);
  assert.deepEqual(stored[0], { text: "Fotografiere dein Kunstwerk.", solution: "Vorschlag-Marker", answer: { type: "photo" } });   // seit 03.12.2026: Vorschläge für die Checkliste
  r = await call("GET", "/api/teacher/sheets/" + c, { auth });
  assert.deepEqual(r.json.sheet.tasks.map((t) => [t.answer, t.solution]), [[{ type: "photo" }, "Vorschlag-Marker"], [{ type: "text" }, "- Licht"]]);
  // die Checkliste kann auch zur Foto-Aufgabe Punkte haben (für die Lösungs-PDF) – KI-Feedback gibt es dazu nie
  r = await call("GET", "/api/teacher/sheets/" + c + "/checklist", { auth });
  assert.deepEqual(r.json.ckTasks, [1, 2]);
  await confirmChecklist(c, [["Du zeigst dein Kunstwerk."], ["Du nennst das Licht."]]);
  r = await call("GET", "/api/sheet/" + c);
  assert.deepEqual(r.json.sheet.tasks.map((t) => t.answer), [{ type: "photo" }, { type: "text" }]);
  assert.equal(r.json.sheet.aiFeedback, true);   // Aufgabe 2 hat bestätigte Punkte
  assert.deepEqual(r.json.sheet.aiTasks, [2]);   // die Foto-Aufgabe nie (auch nicht mit Auftrag beim Anlegen oder Punkten in der Checkliste)
  assert.equal(/Vorschlag-Marker|maxBytes|"hint"/.test(r.text), false);
  // KI: die Foto-Aufgabe geht nie an die KI (der Browser schickt nur die Textform „[Foto]“, auch die steht nicht im Prompt)
  const before = mock.state.requests.length;
  r = await call("POST", "/api/feedback", { body: { code: c, answers: ["[Foto]", "Licht"], recipients: ["custom:127.0.0.1:" + mock.port] } });
  assert.equal(r.status, 200, r.text);
  assert.equal(mock.state.requests.length, before + 1);
  const prompt = mock.state.requests.slice(before).map((q) => JSON.stringify(q.body || q)).join("\n");
  assert.equal(/Kunstwerk|Vorschlag-Marker|\[Foto\]|### Aufgabe 1/.test(prompt), false);
  assert.equal(r.json.results[0].note, "Zu dieser Aufgabe gibt es kein KI-Feedback.");
  assert.deepEqual(r.json.results[1], { covered: ["Du nennst das Licht."], missing: [] });
  // Blatt nur mit Foto-Aufgaben: kein KI-Feedback; mehr als 3 Foto-Aufgaben → 400
  r = await call("POST", "/api/teacher/sheets", { auth, body: { tasks: [{ text: "Nur ein Foto", solution: "x", answer: { type: "photo" } }] } });
  assert.equal(r.status, 200, r.text);
  const onlyPhoto = r.json.code;
  r = await call("GET", "/api/sheet/" + onlyPhoto);
  assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [false, []]);
  r = await call("POST", "/api/teacher/sheets", { auth, body: { tasks: Array.from({ length: 4 }, (_, i) => ({ text: "Foto " + i, answer: { type: "photo" } })) } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Höchstens 3 Aufgaben mit der Antwortart Foto je Feibeitsblatt.");
  // Abgabe mit Foto: Umschlag größer als LIMITS.envelopeBytes – angenommen nur beim Blatt mit Foto-Aufgabe, entschlüsselt unverändert
  const photo = "data:image/jpeg;base64,/9j/" + "A".repeat(4 * 100000);   // ≈ 300 KB Foto als data:-URL
  const payload = { v: 1, stage: "final", sheetCode: c, person: { vorname: "Ida", nachname: "Fo", geburtsdatum: "--03-04", klasse: "7a" },
    answers: [{ first: "[Foto]", final: "[Foto]", photo }, { first: "Licht", final: "Licht" }] };
  const envelope = await makeEnvelope(T.publicKey, payload), size = JSON.stringify(envelope).length;
  assert.ok(size > LIMITS.envelopeBytes && size <= LIMITS.photoEnvelopeBytes, "Umschlag " + size);
  const ip = "198.51.100.77", rows = (k) => d1.db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE sheet_code=?").get(k).n;
  const n0 = rows(code);
  r = await call("POST", "/api/submit", { body: { code, envelope }, ip });   // Blatt ohne Foto-Aufgabe → 413, nichts gespeichert
  assert.equal(r.status, 413); assert.deepEqual([r.json.code, r.json.error], ["too_large", "Die Abgabe ist zu groß."]);
  assert.equal(rows(code), n0);
  r = await call("POST", "/api/submit", { body: { code: c, envelope }, ip });
  assert.equal(r.status, 200, r.text);
  const tooBig = { ...envelope, ct: "A".repeat(4 * Math.ceil((LIMITS.photoEnvelopeBytes - 500) / 4)) };   // gültiges Base64, Umschlag knapp über der Grenze
  assert.ok(JSON.stringify(tooBig).length > LIMITS.photoEnvelopeBytes && JSON.stringify({ code: c, envelope: tooBig }).length < LIMITS.bodyBytes);
  r = await call("POST", "/api/submit", { body: { code: c, envelope: tooBig }, ip });
  assert.equal(r.status, 413); assert.equal(r.json.code, "too_large");   // auch beim Foto-Blatt höchstens LIMITS.photoEnvelopeBytes
  r = await call("GET", "/api/teacher/sheets/" + c + "/submissions", { auth });
  assert.equal(r.json.submissions.length, 1);
  const got = await openEnvelope(T.privateKey, r.json.submissions[0].envelope);
  assert.deepEqual(got.answers[0], { first: "[Foto]", final: "[Foto]", photo });
  // Liste seitenweise nach Bytes: D1 liefert nur die Zeilen, die die Seite braucht (die ersten beiden und jede, vor der ≤ pageBytes liegen)
  const big = JSON.stringify(envelope), ins = d1.db.prepare("INSERT INTO submissions(sheet_code,received_at,envelope,stage) VALUES(?,?,?,'final')");
  for (let i = 0; i < 6; i++) ins.run(c, Date.now(), big);   // zusammen 7 große Abgaben
  const seen = [], prep = d1.db.prepare.bind(d1.db), savedPage = LIMITS.pageBytes;
  d1.db.prepare = (sql) => {
    const st = prep(sql);
    if (sql.includes("FROM submissions s JOIN")) { const all = st.all.bind(st); st.all = (...a) => { const out = all(...a); seen.push(out.length); return out; }; }
    return st;
  };
  try {
    for (const [page, sizes, fetched] of [[Math.round(2.5 * (size + 4)), [2, 2, 2, 1], [3, 3, 3, 1]], [Math.round(0.5 * size), [1, 1, 1, 1, 1, 1, 1], [2, 2, 2, 2, 2, 2, 1]]]) {
      LIMITS.pageBytes = page; seen.length = 0;
      const ids = [], counts = [];
      let after = 0;
      for (let k = 0; k < 10; k++) {
        r = await call("GET", "/api/teacher/sheets/" + c + "/submissions" + (after ? "?after=" + after : ""), { auth });
        assert.equal(r.status, 200, r.text);
        counts.push(r.json.submissions.length); ids.push(...r.json.submissions.map((x) => x.id));
        if (r.json.next == null) break;
        assert.equal(r.json.next, ids[ids.length - 1]);
        after = r.json.next;
      }
      assert.deepEqual(counts, sizes);
      assert.deepEqual(seen, fetched);   // nie alle 51 großen Zeilen auf einmal in den Worker
      assert.equal(new Set(ids).size, 7);
    }
  } finally { d1.db.prepare = prep; LIMITS.pageBytes = savedPage; }
  for (const k of [c, onlyPhoto]) await call("DELETE", "/api/teacher/sheets/" + k, { auth });
});

test("laufender Zwischenstand (POST /api/progress, Einzelarbeit): eine Zeile je Bearbeitung, gedrosselt, ein Erstversuch daneben, die Abgabe ersetzt ihn; Liste mit stage live, ?list=1 und ?ids=; Zählung nur beim Anlegen", async () => {
  const mk = (stage, t) => makeEnvelope(T.publicKey, { v: 1, stage, sheetCode: code, person: { vorname: "Lia", nachname: "Pa", geburtsdatum: "--03-04", klasse: "7b" }, answers: [{ first: null, final: t }] });
  const attempt = "aaaabbbbccccdddd", rowsOf = () => d1.db.prepare("SELECT id, stage, received_at FROM submissions WHERE attempt=? ORDER BY id").all(attempt);
  const before = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets[0];
  // ungültig → 400 (ohne Kennung, zu groß), unbekanntes Blatt → 404
  let r = await call("POST", "/api/progress", { body: { code, envelope: await mk("live", "x") } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Ungültige Kennung der Bearbeitung.");
  r = await call("POST", "/api/progress", { body: { code: "ZZZZ22", envelope: await mk("live", "x"), attempt } });
  assert.equal(r.status, 404);
  // anlegen: stage live, gezählt unter progress_new
  const rl0 = d1.db.prepare("SELECT COALESCE(SUM(count),0) AS n FROM rate_limits WHERE bucket LIKE 'progress_new:%'").get().n;
  r = await call("POST", "/api/progress", { body: { code, envelope: await mk("live", "Anfang"), attempt } });
  assert.equal(r.status, 200, r.text); assert.equal(typeof r.json.receivedAt, "number");
  assert.deepEqual(rowsOf().map((x) => x.stage), ["live"]);
  assert.equal(d1.db.prepare("SELECT COALESCE(SUM(count),0) AS n FROM rate_limits WHERE bucket LIKE 'progress_new:%'").get().n, rl0 + 1);
  let sheets = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets[0];
  assert.deepEqual([sheets.submissionCount, sheets.firstCount, sheets.liveCount], [before.submissionCount, before.firstCount, 1]);
  // gleich danach noch einmal: gedrosselt, nichts geschrieben, nichts gezählt
  r = await call("POST", "/api/progress", { body: { code, envelope: await mk("live", "Anfang und mehr"), attempt } });
  assert.equal(r.status, 200); assert.equal(r.json.skipped, true);
  const live = rowsOf()[0];
  let list = (await call("GET", "/api/teacher/sheets/" + code + "/submissions", { auth })).json.submissions;
  assert.deepEqual((await openEnvelope(T.privateKey, list.find((x) => x.id === live.id).envelope)).answers, [{ first: null, final: "Anfang" }]);
  assert.equal(list.find((x) => x.id === live.id).stage, "live");
  // nach der Drosselzeit: dieselbe Zeile, neuer Inhalt und Eingang; nicht gezählt
  d1.db.prepare("UPDATE submissions SET received_at=received_at-? WHERE id=?").run(LIMITS.progressGapMs + 1, live.id);
  r = await call("POST", "/api/progress", { body: { code, envelope: await mk("live", "Anfang und mehr"), attempt } });
  assert.equal(r.status, 200); assert.equal(r.json.skipped, undefined);
  assert.deepEqual(rowsOf().map((x) => [x.id, x.stage]), [[live.id, "live"]]);
  assert.equal(d1.db.prepare("SELECT COALESCE(SUM(count),0) AS n FROM rate_limits WHERE bucket LIKE 'progress_new:%'").get().n, rl0 + 1);
  // ?list=1: nur Kennung, Eingang, Art – ohne Umschläge; ?ids=: genau diese Einträge
  r = await call("GET", "/api/teacher/sheets/" + code + "/submissions?list=1", { auth });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.list.find((x) => x.id === live.id), { id: live.id, receivedAt: rowsOf()[0].received_at, stage: "live" });
  assert.equal(/envelope/.test(r.text), false);
  r = await call("GET", "/api/teacher/sheets/" + code + "/submissions?ids=" + live.id, { auth });
  assert.deepEqual(r.json.submissions.map((x) => [x.id, x.stage]), [[live.id, "live"]]); assert.deepEqual(r.json.rest, []);
  assert.deepEqual((await openEnvelope(T.privateKey, r.json.submissions[0].envelope)).answers, [{ first: null, final: "Anfang und mehr" }]);
  for (const bad of ["", "0", "a", "1,2,3,4,5,6,7,8,9"]) assert.equal((await call("GET", "/api/teacher/sheets/" + code + "/submissions?ids=" + bad, { auth })).status, 400, bad);
  assert.equal((await call("GET", "/api/teacher/sheets/" + code + "/submissions?list=1")).status, 401);
  // ein Erstversuch derselben Bearbeitung: eigene Zeile, der laufende Zwischenstand bleibt
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("first", "Anfang"), stage: "first", attempt } });
  assert.equal(r.status, 200, r.text); const firstId = r.json.id;
  assert.deepEqual(rowsOf().map((x) => x.stage), ["live", "first"]);
  // ein weiterer Erstversuch ersetzt den Erstversuch, nie den laufenden Zwischenstand
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("first", "Anfang"), stage: "first", attempt } });
  assert.equal(r.json.id, firstId); assert.deepEqual(rowsOf().map((x) => x.stage), ["live", "first"]);
  // die Abgabe ersetzt Erstversuch und laufenden Zwischenstand
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("final", "Fertig"), stage: "final", attempt } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.id, firstId);
  assert.deepEqual(rowsOf().map((x) => [x.id, x.stage]), [[firstId, "final"]]);
  // danach: kein laufender Zwischenstand mehr (done, nichts angelegt)
  r = await call("POST", "/api/progress", { body: { code, envelope: await mk("live", "später"), attempt } });
  assert.deepEqual(r.json, { ok: true, done: true }); assert.deepEqual(rowsOf().map((x) => x.stage), ["final"]);
  // die Lösungen nach der Abgabe finden die Abgabe, nie den laufenden Zwischenstand
  r = await call("POST", "/api/solution", { body: { code, attempt, receivedAt: rowsOf()[0].received_at } });
  assert.equal(r.status, 200, r.text);
  // Abgabe ohne vorherigen Erstversuch (INSERT) ersetzt den laufenden Zwischenstand ebenso
  const a2 = "1111222233334444";
  r = await call("POST", "/api/progress", { body: { code, envelope: await mk("live", "x"), attempt: a2 } });
  assert.equal(r.status, 200);
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("final", "y"), stage: "final", attempt: a2 } });
  assert.equal(r.status, 200);
  assert.deepEqual(d1.db.prepare("SELECT stage FROM submissions WHERE attempt=?").all(a2).map((x) => x.stage), ["final"]);
  // Grenze je Blatt wie bei Abgaben
  d1.db.prepare("DELETE FROM submissions WHERE attempt IN (?, ?)").run(attempt, a2);
  sheets = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets[0];
  assert.deepEqual([sheets.submissionCount, sheets.firstCount, sheets.liveCount], [before.submissionCount, before.firstCount, 0]);
});

test("first attempt (stage first) is replaced by the final submission of the same attempt; never the other way round", async () => {
  const mk = (stage) => makeEnvelope(T.publicKey, { v: 1, stage, sheetCode: code, person: { vorname: "Tom", nachname: "Ze", geburtsdatum: "2010-02-02", klasse: "9c" }, answers: [{ first: "a", final: stage === "first" ? null : "b" }] });
  const attempt = "0123456789ABCDEF";   // wird klein geschrieben gespeichert
  const before = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets[0];
  // ungültige Angaben → 400, nichts gespeichert
  let r = await call("POST", "/api/submit", { body: { code, envelope: await mk("first"), stage: "first" } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Ein Erstversuch braucht eine Kennung der Bearbeitung.");
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("first"), stage: "draft", attempt } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Unbekannte Art der Abgabe.");
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("final"), attempt: "zz" } });
  assert.equal(r.status, 400); assert.equal(r.json.error, "Ungültige Kennung der Bearbeitung.");
  // Erstversuch → zählt als firstCount, Liste liefert stage "first"
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("first"), stage: "first", attempt } });
  assert.equal(r.status, 200, r.text); const id = r.json.id;
  let sheets = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets[0];
  assert.deepEqual([sheets.submissionCount, sheets.firstCount], [before.submissionCount, 1]);
  let list = (await call("GET", "/api/teacher/sheets/" + code + "/submissions", { auth })).json.submissions;
  assert.deepEqual(list.filter((s) => s.id === id).map((s) => s.stage), ["first"]);
  assert.ok(list.every((s) => s.stage === "first" || s.stage === "final"));
  assert.equal(d1.db.prepare("SELECT attempt FROM submissions WHERE id=?").get(id).attempt, attempt.toLowerCase());
  // zweiter Erstversuch derselben Bearbeitung ersetzt den ersten (gleiche id, keine zweite Zeile)
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("first"), stage: "first", attempt } });
  assert.equal(r.status, 200); assert.equal(r.json.id, id); assert.equal(r.json.replaced, "first");
  // Abgabe derselben Bearbeitung ersetzt den Erstversuch in derselben Zeile
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("final"), stage: "final", attempt: attempt.toLowerCase() } });
  assert.equal(r.status, 200); assert.equal(r.json.id, id); assert.equal(r.json.replaced, "first");
  sheets = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets[0];
  assert.deepEqual([sheets.submissionCount, sheets.firstCount], [before.submissionCount + 1, 0]);
  list = (await call("GET", "/api/teacher/sheets/" + code + "/submissions", { auth })).json.submissions;
  assert.deepEqual(list.filter((s) => s.id === id).map((s) => s.stage), ["final"]);
  assert.deepEqual((await openEnvelope(T.privateKey, list.find((s) => s.id === id).envelope)).answers, [{ first: "a", final: "b" }]);
  // ein später eintreffender Erstversuch überschreibt die Abgabe nicht
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("first"), stage: "first", attempt } });
  assert.equal(r.status, 200); assert.equal(r.json.id, id); assert.equal(r.json.kept, true);
  list = (await call("GET", "/api/teacher/sheets/" + code + "/submissions", { auth })).json.submissions;
  assert.deepEqual(list.filter((s) => s.id === id).map((s) => s.stage), ["final"]);
  assert.deepEqual((await openEnvelope(T.privateKey, list.find((s) => s.id === id).envelope)).answers, [{ first: "a", final: "b" }]);
  // andere Kennung → eigene Zeile; Abgabe ohne Kennung ebenfalls
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("first"), stage: "first", attempt: "fedcba9876543210" } });
  assert.equal(r.status, 200); assert.notEqual(r.json.id, id);
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk("final"), stage: "final" } });
  assert.equal(r.status, 200);
  sheets = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets[0];
  assert.deepEqual([sheets.submissionCount, sheets.firstCount], [before.submissionCount + 2, 1]);
  d1.db.prepare("DELETE FROM submissions WHERE id >= ?").run(id);
});

const ckCountSubmit = (b) => { const row = d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(b); return row ? row.count : null; };
test("Erstversuch wächst mit jedem KI-Feedback je Aufgabe: dieselbe Kennung ersetzt dieselbe Zeile (neuer Umschlag, neuer Eingang), jeder Aufruf zählt submit; die Abgabe ersetzt ihn wie bisher", async () => {
  const ip = "203.0.113.213", attempt = "a1b2c3d4e5f60718";
  const person = { vorname: "Jo", nachname: "Ei", geburtsdatum: "--05-06", klasse: "8a" };
  const fb1 = { covered: ["Licht"], missing: ["Nenne den Sauerstoff."] };
  // nach dem Feedback zu Aufgabe 1: nur Aufgabe 1 mit erster Fassung und Feedback, Aufgabe 2 leer (null)
  const p1 = { v: 1, stage: "first", sheetCode: code, person, answers: [{ first: "Licht", final: null }, { first: null, final: null }], feedback: [fb1, null] };
  // nach dem Feedback zu Aufgabe 2 (bzw. zu den übrigen): beide
  const p2 = { ...p1, answers: [{ first: "Licht", final: null }, { first: "Meinung", final: null }], feedback: [fb1, { covered: [], missing: [], note: "Zu dieser Aufgabe gibt es kein KI-Feedback." }] };
  const rowsOf = () => d1.db.prepare("SELECT id, stage, received_at, envelope FROM submissions WHERE sheet_code=? AND attempt=?").all(code, attempt);
  const submits = async () => ckCountSubmit(await bucketOf("submit", ip, SECRET)) || 0;
  const n0 = await submits(), before = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets.find((x) => x.code === code);
  let r = await call("POST", "/api/submit", { body: { code, envelope: await makeEnvelope(T.publicKey, p1), stage: "first", attempt }, ip });
  assert.equal(r.status, 200, r.text);
  const id = r.json.id, at1 = r.json.receivedAt;
  assert.equal(r.json.replaced, undefined);
  await new Promise((res) => setTimeout(res, 5));
  r = await call("POST", "/api/submit", { body: { code, envelope: await makeEnvelope(T.publicKey, p2), stage: "first", attempt }, ip });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.id, r.json.replaced], [id, "first"]);
  assert.ok(r.json.receivedAt > at1);   // die Löschfrist zählt ab dem letzten Ersetzen
  let rows = rowsOf();
  assert.equal(rows.length, 1); assert.equal(rows[0].stage, "first"); assert.equal(rows[0].received_at, r.json.receivedAt);
  assert.deepEqual(await openEnvelope(T.privateKey, JSON.parse(rows[0].envelope)), p2);
  assert.equal(await submits(), n0 + 2);
  let sheets = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets.find((x) => x.code === code);
  assert.deepEqual([sheets.submissionCount, sheets.firstCount], [before.submissionCount, before.firstCount + 1]);
  // die Abgabe derselben Bearbeitung ersetzt den Erstversuch in derselben Zeile (Aufgaben ohne Feedback: erste Fassung = abgegebene)
  const fin = { ...p2, stage: "final", answers: [{ first: "Licht", final: "Licht und Sauerstoff" }, { first: "Meinung", final: "Meinung" }] };
  r = await call("POST", "/api/submit", { body: { code, envelope: await makeEnvelope(T.publicKey, fin), stage: "final", attempt }, ip });
  assert.equal(r.status, 200, r.text); assert.deepEqual([r.json.id, r.json.replaced], [id, "first"]);
  rows = rowsOf();
  assert.equal(rows.length, 1); assert.equal(rows[0].stage, "final");
  assert.deepEqual(await openEnvelope(T.privateKey, JSON.parse(rows[0].envelope)), fin);
  sheets = (await call("GET", "/api/teacher/sheets", { auth })).json.sheets.find((x) => x.code === code);
  assert.deepEqual([sheets.submissionCount, sheets.firstCount], [before.submissionCount + 1, before.firstCount]);
  d1.db.prepare("DELETE FROM submissions WHERE id=?").run(id);
});

test("stage feedback2 (nur noch ältere, gecachte Seiten): ersetzt nie eine Abgabe, legt nie eine an, zählt nicht – kept, wenn zu genau dieser Abgabe die finale Rückmeldung schon beim Server liegt, sonst gone", async () => {
  const mk = (extra) => makeEnvelope(T.publicKey, { v: 1, stage: "final", sheetCode: code, person: { vorname: "Ida", nachname: "Re", geburtsdatum: "--03-03", klasse: "7a" }, answers: [{ first: "a", final: "b" }], ...extra });
  const attempt = "00112233445566aa", ip = "203.0.113.90";
  const count = () => d1.db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE sheet_code=?").get(code).n;
  const envOf = (id) => d1.db.prepare("SELECT envelope FROM submissions WHERE id=?").get(id).envelope;
  const fb2 = { at: "2026-10-27T10:00:00.000Z", final: true, results: [{ covered: ["x"], missing: [] }] };
  const send = async (receivedAt, extra = {}) => (await call("POST", "/api/submit", { body: { code, envelope: await mk({ feedback2: fb2, ...extra }), stage: "feedback2", attempt, receivedAt }, ip }));
  const n0 = count();
  // ungültig: nur mit Kennung und Eingangszeitpunkt (die Prüfung bleibt)
  for (const body of [{}, { attempt }, { attempt, receivedAt: "1" }, { attempt, receivedAt: 0 }, { receivedAt: 1 }]) {
    const r = await call("POST", "/api/submit", { body: { code, envelope: await mk({}), stage: "feedback2", ...body }, ip });
    assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.json.code, "bad_request");
  }
  // ohne vorhandene Abgabe: nichts angelegt
  let r = await send(Date.now());
  assert.equal(r.status, 200, r.text); assert.deepEqual(r.json, { ok: true, gone: true });
  assert.equal(count(), n0);
  // ein Erstversuch wird nicht ersetzt
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk({ stage: "first" }), stage: "first", attempt } });
  assert.equal(r.status, 200); const id = r.json.id;
  const firstEnv = envOf(id);
  r = await send(r.json.receivedAt);
  assert.deepEqual(r.json, { ok: true, gone: true });
  assert.deepEqual([d1.db.prepare("SELECT stage FROM submissions WHERE id=?").get(id).stage, envOf(id)], ["first", firstEnv]);
  // Abgabe ohne finale Rückmeldung beim Server → gone, der Umschlag bleibt, wie er angekommen ist
  r = await call("POST", "/api/submit", { body: { code, envelope: await mk({}), stage: "final", attempt } });
  assert.equal(r.json.id, id); assert.equal(r.json.replaced, "first");
  const got = r.json.receivedAt, env0 = envOf(id);
  r = await send(got, { answers: [{ first: "a", final: "ganz anders" }] });
  assert.deepEqual(r.json, { ok: true, gone: true });
  assert.equal(envOf(id), env0);
  // liegt die finale Rückmeldung schon beim Server (final_env), sagt der Server „kept“ – ersetzt wird trotzdem nichts
  d1.db.prepare("UPDATE submissions SET final_at=?, final_env=? WHERE id=?").run(got + 1, '{"v":1,"ek":"x","iv":"y","ct":"z"}', id);
  r = await send(got, { answers: [{ first: "a", final: "ganz anders" }] });
  assert.equal(r.status, 200, r.text); assert.deepEqual(r.json, { ok: true, kept: true });
  assert.deepEqual({ ...d1.db.prepare("SELECT envelope, received_at, stage, final_env FROM submissions WHERE id=?").get(id) },
    { envelope: env0, received_at: got, stage: "final", final_env: '{"v":1,"ek":"x","iv":"y","ct":"z"}' });
  r = await send(got - 1);   // ein anderer Eingang (eine andere Fassung derselben Bearbeitung)
  assert.deepEqual(r.json, { ok: true, gone: true });
  // auch nach 15 Minuten nie ersetzt
  d1.db.prepare("UPDATE submissions SET received_at=? WHERE id=?").run(got - 16 * 60e3, id);
  r = await send(got - 16 * 60e3);
  assert.deepEqual(r.json, { ok: true, kept: true }); assert.equal(envOf(id), env0);
  // von der Lehrkraft gelöscht → nichts wieder angelegt
  r = await call("DELETE", "/api/teacher/sheets/" + code + "/submissions", { auth, body: { ids: [id] } });
  assert.equal(r.json.deleted, 1);
  r = await send(got);
  assert.deepEqual(r.json, { ok: true, gone: true });
  assert.equal(count(), n0);
  assert.equal(ckCountSubmit(await bucketOf("submit", ip, SECRET)), null, "feedback2 zählt nie");
  assert.equal(ckCountSubmit(await bucketOf("submit_bytes", ip, SECRET)), null);
});

/* ---------- Lösungen nach der Abgabe (Wunsch der Lehrkraft vom 02.12.2026; ersetzt die finale KI-Rückmeldung) ---------- */
const sMap = { type: "map", map: "world", items: [{ id: "kaffee", label: "Kaffee", countries: [{ id: "076", name: "Brasilien" }, { id: "704", name: "Vietnam" }] },
  { id: "tee", label: "Tee", countries: [{ id: "356", name: "Indien" }] }] };
test("Lösungen nach der Abgabe (POST /api/solution): nur zur eigenen, gerade angekommenen Abgabe (Kennung, stage final, Eingang) in den ersten 15 Minuten – bestätigte Checkliste, bestätigter Lösungsteil, Lösungen von Lückentext und Weltkarte, nie gecacht; danach ist die Abgabe abgeschlossen (neue Abgabe → 409 final_locked); ohne KI und ohne Zählung", async () => {
  const sTasks = [
    { text: "Erkläre die Photosynthese.", solution: "- Licht" },
    { text: "Setze ein.", answer: { type: "gap", mode: "free", parts: ["Die Hauptstadt ist ", "."], gaps: [{ a: "Paris", alts: ["Lutetia"] }] } },
    { text: "Ordne zu.", answer: sMap },
    { text: "Deine Meinung?" },
  ];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Lösungen", tasks: sTasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, attempt = "0f1e2d3c4b5a6978", ip = "203.0.113.170", sip = "203.0.113.171";
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Lösungen ohne Neues", tasks: [{ text: "Schreibe frei." }] } });
  assert.equal(r.status, 200, r.text);
  const c2 = r.json.code;
  const mk = (sheet, extra) => makeEnvelope(T.publicKey, { v: 1, stage: "final", sheetCode: sheet, person: { vorname: "Lö", nachname: "Su", geburtsdatum: "--04-04", klasse: "6a" }, answers: [{ first: "a", final: "b" }], ...extra });
  const submit = async (sheet, extra = {}, stage = "final", a = attempt) => {
    const x = await call("POST", "/api/submit", { body: { code: sheet, envelope: await mk(sheet, extra), stage, attempt: a }, ip: sip });
    return x;
  };
  const sol = (body, opts = {}) => call("POST", "/api/solution", { body: { code: c, attempt, ...body }, ip, ...opts });
  const row = (sheet = c, a = attempt) => ({ ...d1.db.prepare("SELECT id, stage, received_at, final_at, envelope FROM submissions WHERE sheet_code=? AND attempt=?").get(sheet, a) });
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen (D1-Abfragen genau)
  try {
    // ungültige Angaben → 400; unbekanntes Blatt → 404
    for (const body of [{ attempt: null, receivedAt: 1 }, { receivedAt: "1" }, {}, { attempt: "zz", receivedAt: 1 }, { receivedAt: 0 }]) {
      r = await sol(body);
      assert.equal(r.status, 400, JSON.stringify(body)); assert.deepEqual([r.json.code, r.json.error], ["bad_request", "Die Lösungen gibt es nur zur eigenen Abgabe."]);
    }
    r = await sol({ code: "K7QM4X", receivedAt: Date.now() });
    assert.equal(r.status, 404); assert.equal(r.json.code, "not_found");
    r = await sol({ code: "x", receivedAt: Date.now() });
    assert.equal(r.status, 404);
    // keine Abgabe zu dieser Kennung → 409 solution_gone
    const gone = async (body, what) => {
      r = await sol(body);
      assert.equal(r.status, 409, what + ": " + r.text);
      assert.deepEqual([r.json.code, r.json.error], ["solution_gone", "Zu deiner Abgabe gibt es keine Lösungen (mehr)."]);
    };
    await gone({ receivedAt: Date.now() }, "keine Abgabe");
    // nur ein Erstversuch derselben Bearbeitung → gone
    r = await submit(c, { stage: "first" }, "first");
    assert.equal(r.status, 200, r.text);
    await gone({ receivedAt: r.json.receivedAt }, "nur Erstversuch");
    // die Abgabe ersetzt den Erstversuch; ein anderer Eingang (eine andere Fassung) oder eine andere Kennung → gone
    r = await submit(c);
    assert.equal(r.status, 200, r.text); assert.equal(r.json.replaced, "first");
    const at = r.json.receivedAt, id = r.json.id;
    await gone({ receivedAt: at - 1 }, "anderer Eingang");
    await gone({ receivedAt: at, attempt: "fedcba9876543210" }, "andere Kennung");
    // älter als 15 Minuten → 409 solution_expired
    const old = at - REPLACE_WINDOW_MS - 60e3;
    d1.db.prepare("UPDATE submissions SET received_at=? WHERE id=?").run(old, id);
    r = await sol({ receivedAt: old });
    assert.equal(r.status, 409, r.text);
    assert.deepEqual([r.json.code, r.json.error], ["solution_expired", "Die Lösungen gibt es nur in den ersten 15 Minuten nach der Abgabe."]);
    d1.db.prepare("UPDATE submissions SET received_at=? WHERE id=?").run(at, id);
    assert.equal(row().final_at, null, "nichts ausgeliefert – nicht abgeschlossen");
    // bestätigte Checkliste und Lösungsteil der Lehrkraft
    await confirmChecklist(c, [["Du nennst das Licht."], [], [], ["Du begründest deine Meinung."]], { ai: true, grade: 7 });
    const solPart = { ai: true, tasks: [{ n: 1, text: "Pflanzen brauchen Licht.\nSie bilden Sauerstoff." }, { n: 4, text: "Eine begründete Meinung." }], sachlage: "Die Lage.",
      terms: [{ t: "Photosynthese", d: "Aufbau von Zucker mit Licht." }] };
    r = await call("PUT", "/api/teacher/sheets/" + c + "/solution", { auth, body: solPart });
    assert.equal(r.status, 200, r.text);
    // Erfolg: alles für die Lösungs-PDF, nie gecacht; ohne Personendaten, ohne Abgabe
    const t0 = Date.now();
    r = await sol({ receivedAt: at, attempt: attempt.toUpperCase() });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.headers.get("cache-control"), "no-store");
    const want = { ok: true,
      checklist: { ai: true, tasks: [{ n: 1, points: ["Du nennst das Licht."] }, { n: 2, points: [] }, { n: 3, points: [] }, { n: 4, points: ["Du begründest deine Meinung."] }] },
      solution: { ai: true, tasks: [{ n: 1, text: "Pflanzen brauchen Licht.\nSie bilden Sauerstoff." }, { n: 2, text: "" }, { n: 3, text: "" }, { n: 4, text: "Eine begründete Meinung." }],
        sachlage: "Die Lage.", terms: [{ t: "Photosynthese", d: "Aufbau von Zucker mit Licht." }] },
      gaps: [null, ["Paris"], null, null],
      maps: [null, null, [{ label: "Kaffee", countries: ["Brasilien", "Vietnam"] }, { label: "Tee", countries: ["Indien"] }], null], tids: ["n1", "n2", "n3", "n4"] };
    assert.deepEqual(r.json, want);
    assert.equal(r.queries, 3, "ein Batch (Blatt mit Checkliste und Lösungsteil, eigene Abgabe) und das Abschließen");
    const fin = row().final_at;
    assert.ok(fin >= t0 && fin <= Date.now(), "abgeschlossen: " + fin);
    // noch einmal (z. B. erneut herunterladen): dieselben Lösungen, der Zeitpunkt bleibt
    r = await sol({ receivedAt: at });
    assert.deepEqual(r.json, want); assert.equal(row().final_at, fin); assert.equal(r.queries, 2);
    // abgeschlossen: eine neue Abgabe derselben Bearbeitung ersetzt sie nicht (409 final_locked, nicht gezählt) …
    const sipCount = async () => { const x = d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(await bucketOf("submit", sip, SECRET)); return x ? x.count : 0; };
    const n0 = await sipCount(), env0 = row().envelope;
    r = await submit(c, { answers: [{ first: "a", final: "mit den Lösungen verbessert" }] });
    assert.equal(r.status, 409, r.text);
    assert.deepEqual([r.json.code, r.json.error], ["final_locked", "Diese Abgabe ist schon abgeschlossen und lässt sich nicht mehr ändern."]);
    assert.deepEqual([row().envelope, row().received_at, row().final_at], [env0, at, fin]);
    assert.equal(await sipCount(), n0, "nicht gezählt");
    // … ein verspäteter Erstversuch bleibt wirkungslos (kept), ein „Nachreichen“ einer älteren Seite findet keine Rückmeldung (gone)
    r = await submit(c, { stage: "first" }, "first");
    assert.equal(r.status, 200, r.text); assert.equal(r.json.kept, true); assert.equal(row().envelope, env0);
    r = await call("POST", "/api/submit", { body: { code: c, envelope: await mk(c, {}), stage: "feedback2", attempt, receivedAt: at }, ip: sip });
    assert.deepEqual(r.json, { ok: true, gone: true });
    // eine andere Bearbeitung (neue Kennung) ist davon nicht betroffen
    r = await submit(c, {}, "final", "1111222233334444");
    assert.equal(r.status, 200, r.text); assert.equal(r.json.replaced, undefined);
    // nichts gezählt, keine KI: weder unter feedback noch unter lookup_miss (auch nicht für das unbekannte Blatt oben)
    for (const kind of ["feedback", "sheet_feedback", "lookup_miss", "submit"])
      assert.equal(d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(await bucketOf(kind, kind === "sheet_feedback" ? c : ip, SECRET)), undefined, kind);
    // Blatt ohne Lückentext, Weltkarte und bestätigten Lösungsteil: nichts, was vorher nicht zu sehen war (die Checkliste ist ohnehin
    // öffentlich) – nicht abgeschlossen, eine neue Abgabe derselben Bearbeitung ersetzt die alte wie bisher
    await confirmChecklist(c2, [["Du schreibst frei."]]);
    r = await call("POST", "/api/teacher/sheets/" + c2 + "/solution", { auth, body: {} });   // nur ein Vorschlag (Entwurf) – zählt nicht
    assert.equal(r.status, 200, r.text); assert.equal(r.json.generated, true);
    r = await submit(c2, {}, "final", "2222333344445555");
    assert.equal(r.status, 200, r.text);
    const at2 = r.json.receivedAt;
    r = await sol({ code: c2, attempt: "2222333344445555", receivedAt: at2 });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, checklist: { ai: false, tasks: [{ n: 1, points: ["Du schreibst frei."] }] }, solution: null, gaps: [null], maps: [null], tids: ["n1"] });
    assert.equal(row(c2, "2222333344445555").final_at, null);
    r = await submit(c2, {}, "final", "2222333344445555");
    assert.equal(r.status, 200, r.text); assert.equal(r.json.replaced, "final");
    const at3 = r.json.receivedAt;
    // ein bestätigter, aber leerer Lösungsteil gilt als keiner
    r = await call("PUT", "/api/teacher/sheets/" + c2 + "/solution", { auth, body: { ai: false, tasks: [{ n: 1, text: "  " }], sachlage: "", terms: [] } });
    assert.equal(r.status, 200, r.text);
    r = await sol({ code: c2, attempt: "2222333344445555", receivedAt: at3 });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.solution, null); assert.equal(row(c2, "2222333344445555").final_at, null);
  } finally {
    Math.random = rnd;
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    await call("DELETE", "/api/teacher/sheets/" + c2, { auth });
  }
});

test("Lösungsteil (Lehrkraft): nur mit Anmeldung; die KI schlägt einmal vor – mit der bestätigten, sonst der vorgeschlagenen Checkliste und der Lerngruppe, nur Inhalte der Lehrkraft; Bestätigen mit Grenzen; force fragt neu und lässt den bestätigten stehen; Übersicht (solution); mit dem Blatt gelöscht", async () => {
  const lTasks = [
    { text: "Erkläre die Photosynthese.", solution: "- Licht\n- Chloroplasten" },
    { text: "Setze ein.", answer: { type: "gap", mode: "free", parts: ["Die Hauptstadt ist ", "."], gaps: [{ a: "Paris" }] } },
    { text: "Ordne zu.", answer: sMap },
    { text: "Fotografiere dein Plakat.", answer: { type: "photo" } },
  ];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Lösungsteil", tasks: lTasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, path = "/api/teacher/sheets/" + c + "/solution", ckPath = "/api/teacher/sheets/" + c + "/checklist";
  const listed = async () => (await call("GET", "/api/teacher/sheets", { auth })).json.sheets.find((x) => x.code === c);
  try {
    for (const m of ["GET", "POST", "PUT"]) assert.equal((await call(m, path, { body: m === "PUT" ? { tasks: [] } : undefined })).status, 401, m);
    r = await call("GET", "/api/teacher/sheets/K7QM4X/solution", { auth });
    assert.equal(r.status, 404); assert.equal(r.json.code, "not_found");
    r = await call("GET", path, { auth });
    assert.deepEqual(r.json, { ok: true, solution: null, aiReady: true, checklist: { final: false, grade: null } });
    // vorgeschlagene Checkliste (Entwurf) mit Jahrgangsstufe
    r = await call("POST", ckPath, { auth, body: { grade: 9 } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.draft.grade, 9);
    r = await call("GET", path, { auth });
    assert.deepEqual(r.json.checklist, { final: false, grade: 9 });
    // Vorschlag der KI: Musterlösungen zu Text und Foto (nicht zu Lückentext und Weltkarte), Sachlage, Fachbegriffe
    mock.reset();
    r = await call("POST", path, { auth });   // ohne Body
    assert.equal(r.status, 200, r.text);
    const e = expectedSolution([1, 4]);
    const draft = { v: 1, ai: true, tasks: lTasks.map((_, i) => ({ n: i + 1, text: (e.tasks.find((t) => t.n === i + 1) || { text: "" }).text })), sachlage: e.sachlage, terms: e.terms };
    assert.deepEqual(r.json, { ok: true, draft, final: null, generated: true });
    assert.equal(mock.state.requests.length, 1);
    const q = mock.state.requests[0], u = q.messages[1].content;
    assert.equal(q.kind, "solution"); assert.equal(q.messages[0].content, SOLUTION_SYSTEM); assert.equal(q.temperature, 0.3);
    assert.ok(u.startsWith("Lerngruppe: Klasse 9 (Sekundarstufe I)\n\nAufgaben, Material, Erwartungen und Checklisten der Lehrkraft:\n\n### Aufgabe 1\n"), u);
    assert.ok(u.includes("Checkliste der Lehrkraft (die Musterlösung erfüllt alle Punkte):\n<<<\n1. Du beachtest: Licht\n2. Du beachtest: Chloroplasten\n>>>"), u);   // der Entwurf
    assert.ok(u.includes("Lückentext (nur als Zusammenhang – dazu keine Musterlösung):\n<<<\nDie Hauptstadt ist [Lücke 1].\n>>>"), u);
    assert.ok(u.endsWith("Schreibe den Lösungsteil als JSON: Musterlösungen zu den Aufgaben 1, 4, die Informationen zur Sachlage und höchstens 8 Fachbegriffe."), u);
    assert.equal(/Paris|Brasilien|Antwort zu Aufgabe|Antworten der Schülerin/.test(u), false, "keine Lösungen von Lückentext und Weltkarte, keine Antworten");
    // „einmal“: ohne force fragt der Server die KI nicht noch einmal; der Entwurf ist nicht öffentlich und zählt in der Übersicht nicht
    r = await call("POST", path, { auth, body: {} });
    assert.deepEqual(r.json, { ok: true, draft, final: null, generated: false });
    assert.equal(mock.state.requests.length, 1);
    r = await call("GET", path, { auth });
    assert.deepEqual(r.json.solution.draft, draft); assert.equal(r.json.solution.final, null); assert.equal(typeof r.json.solution.updatedAt, "number");
    assert.equal((await listed()).solution, false);
    assert.equal(/Musterlösung der Mock-KI|Sachlage/.test((await call("GET", "/api/sheet/" + c)).text), false);
    // Bestätigen: ungültig → 400, nichts gespeichert
    for (const [body, msg] of [
      [{ tasks: [{ n: 1, text: "x".repeat(4001) }] }, "Aufgabe 1: Die Musterlösung ist zu lang (höchstens 4000 Zeichen)."],
      [{ sachlage: "x".repeat(3001) }, "Die Informationen zur Sachlage sind zu lang (höchstens 3000 Zeichen)."],
      [{ terms: Array.from({ length: 9 }, (_, i) => ({ t: "Begriff " + i, d: "E" })) }, "Höchstens 8 Fachbegriffe."],
      [{ terms: [{ t: "", d: "ohne Begriff" }] }, "Zu jeder Erklärung gehört ein Fachbegriff."],
      [{ tasks: [{ n: 5, text: "x" }] }, "Der Lösungsteil hat ein ungültiges Format."],
      [{ ai: "ja" }, "Der Lösungsteil hat ein ungültiges Format."],
    ]) {
      r = await call("PUT", path, { auth, body });
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80)); assert.equal(r.json.error, msg);
    }
    r = await call("PUT", path, { auth, raw: "[]" }); assert.equal(r.status, 400);
    assert.equal(d1.db.prepare("SELECT final FROM sheet_solutions WHERE sheet_code=?").get(c).final, null);
    // gültig: bereinigt (Zeilen bleiben, höchstens eine Leerzeile), doppelte Fachbegriffe entfallen; der Entwurf ist danach weg
    const final = { v: 1, ai: true, tasks: [{ n: 1, text: "Pflanzen brauchen Licht.\n\nSie haben Chloroplasten." }, { n: 2, text: "" }, { n: 3, text: "" }, { n: 4, text: "Das Plakat zeigt die Zelle." }],
      sachlage: "Die Lage.", terms: [{ t: "Photosynthese", d: "Aufbau von Zucker." }] };
    r = await call("PUT", path, { auth, body: { ai: true, tasks: [{ n: 4, text: "Das Plakat zeigt die Zelle." }, { n: 1, text: "  Pflanzen brauchen Licht.\r\n\n\n\nSie haben Chloroplasten.  " }],
      sachlage: " Die Lage. ", terms: [{ t: "Photosynthese", d: "Aufbau von Zucker." }, { t: "photosynthese", d: "doppelt" }, { t: "", d: "" }] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.final, final); assert.equal(typeof r.json.updatedAt, "number");
    r = await call("GET", path, { auth });
    assert.deepEqual(r.json.solution, { draft: null, final, updatedAt: r.json.solution.updatedAt });
    assert.equal((await listed()).solution, true);
    assert.equal((await call("GET", "/api/teacher/sheets/" + c, { auth })).json.sheet.solution, true);
    // force: die KI schlägt neu vor – jetzt mit der bestätigten Checkliste und ihrer Jahrgangsstufe; der bestätigte Lösungsteil bleibt
    await confirmChecklist(c, [["Du nennst das Licht."], [], [], ["Du zeigst die Zelle."]], { ai: true, grade: 7 });
    r = await call("GET", path, { auth });
    assert.deepEqual(r.json.checklist, { final: true, grade: 7 });
    mock.reset();
    r = await call("POST", path, { auth, body: { force: true } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, draft, final, generated: true });
    const u2 = mock.state.requests[0].messages[1].content;
    assert.ok(u2.startsWith("Lerngruppe: Klasse 7 (Sekundarstufe I)\n\n"), u2);
    assert.ok(u2.includes("<<<\n1. Du nennst das Licht.\n>>>") && u2.includes("<<<\n1. Du zeigst die Zelle.\n>>>") && !u2.includes("Du beachtest"), u2);
    r = await call("GET", path, { auth });
    assert.deepEqual([r.json.solution.draft, r.json.solution.final], [draft, final]);
    // eine Jahrgangsstufe im Aufruf gilt vor der gespeicherten; ungültig → 400 (vor jeder KI-Anfrage)
    mock.reset();
    r = await call("POST", path, { auth, body: { force: true, grade: 12 } });
    assert.equal(r.status, 200, r.text);
    assert.ok(mock.state.requests[0].messages[1].content.startsWith("Lerngruppe: Qualifikationsphase der gymnasialen Oberstufe (Jahrgangsstufe 12)\n\n"));
    for (const body of [{ force: true, grade: 14 }, { force: true, grade: "8" }, { force: true, grade: 0 }]) {
      r = await call("POST", path, { auth, body });
      assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.json.error, "Bitte wählen Sie eine Jahrgangsstufe zwischen 1 und 13.");
    }
    assert.equal((await call("POST", path, { auth, body: { force: "ja" } })).status, 400);
    assert.equal(mock.state.requests.length, 1);
    // ohne nutzbaren KI-Dienst: aiReady false, Vorschlag 503 (Meldung für die Lehrkraft); der bestätigte Lösungsteil bleibt
    const aiRow = d1.db.prepare("SELECT value FROM settings WHERE key='ai'").get().value;
    d1.db.prepare("DELETE FROM settings WHERE key='ai'").run();
    try {
      r = await call("GET", path, { auth });
      assert.equal(r.json.aiReady, false);
      r = await call("POST", path, { auth, body: { force: true } });
      assert.equal(r.status, 503); assert.equal(r.json.code, "ai_not_configured"); assert.match(r.json.error, /^Es ist kein KI-Dienst eingerichtet.*den Lösungsteil können Sie auch selbst schreiben\.$/);
    } finally { d1.db.prepare("INSERT INTO settings(key,value) VALUES('ai',?)").run(aiRow); }
    // Blatt löschen → Lösungsteil weg (derselbe Batch); danach nichts mehr speicherbar (keine verwaiste Zeile)
    assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_solutions WHERE sheet_code=?").get(c).n, 0);
    assert.equal((await call("GET", path, { auth })).status, 404);
    assert.equal((await call("PUT", path, { auth, body: { tasks: [] } })).status, 404);
    assert.equal((await call("POST", path, { auth })).status, 404);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_solutions WHERE sheet_code=?").get(c).n, 0, "keine verwaiste Zeile");
  } finally { await call("DELETE", "/api/teacher/sheets/" + c, { auth }); }
});

test("Wartezeit auf die finale KI-Rückmeldung entfällt: PUT /api/teacher/final-wait gibt es nicht mehr (404); GET/PUT /api/teacher/ai und GET /api/sheet ohne finalWaitSec, eine alte Einstellung wird nicht gelesen; D1-Abfragen wie bisher", async () => {
  const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen (D1-Abfragen genau vergleichen)
  d1.db.prepare("INSERT INTO settings(key,value) VALUES('final',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify({ v: 1, waitSec: 60 }));
  try {
    for (const opts of [{ auth }, {}]) {
      const r = await call("PUT", "/api/teacher/final-wait", { ...opts, body: { waitSec: 60 } });
      assert.equal(r.status, 404); assert.equal(r.json.code, "not_found");
    }
    let r = await call("GET", "/api/teacher/ai", { auth });
    assert.equal(r.status, 200, r.text); assert.equal("finalWaitSec" in r.json, false);
    assert.equal(r.queries, 4, "Anmeldung, dann ein Batch: Einstellung ai, Sperre und Verbrauch von Workers AI");
    r = await call("GET", "/api/sheet/" + code);
    assert.equal("finalWaitSec" in r.json.sheet, false); assert.equal("finalWaitSec" in r.json, false);
    assert.equal(r.queries, 4, "Blatt (mit Checkliste), Einstellungen (eine Abfrage), Bilder, Dateien");
    r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url } });
    assert.equal(r.status, 200, r.text); assert.equal("finalWaitSec" in r.json, false);
  } finally {
    Math.random = rnd;
    d1.db.prepare("DELETE FROM settings WHERE key='final'").run();
  }
});

test("Online-Zwischenstand (PUT/POST load/DELETE /api/draft): nur verschlüsselt unter sha256(Kennung), ohne Namen; erneutes Sichern ersetzt; 30 Tage; Grenzen je Blatt und IP; gelöscht mit dem Blatt", async (t) => {
  // ohne das gelegentliche 2-%-Aufräumen zählen (sonst ab und zu mehr D1-Abfragen als erwartet)
  const realRandom = Math.random; Math.random = () => 0.5;
  t.after(() => { Math.random = realRandom; });
  const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
  const rnd = (n) => { const u = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(u.subarray(i, Math.min(n, i + 65536))); return u; };
  const env = (bytes) => ({ v: 1, iv: b64(rnd(12)), ct: b64(rnd(bytes)) });
  const rows = (c) => d1.db.prepare("SELECT id, sheet_code, saved_at, bytes, data FROM drafts WHERE sheet_code=? ORDER BY saved_at, id").all(c).map((r) => ({ ...r }));
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Online-Zwischenstand", tasks } });
  assert.equal(r.status, 200, r.text); const c = r.json.code;
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Mit Foto", tasks: [{ text: "Foto vom Plakat", answer: { type: "photo" } }] } });
  assert.equal(r.status, 200, r.text); const cPhoto = r.json.code;
  const id = hex(32), e1 = env(900), ip = "203.0.113.150";
  // Eingaben: Kennung 64 Hex, Blatt muss existieren, Umschlag {v:1, iv (12 Byte), ct} – unbekannte Felder werden nicht gespeichert
  for (const [body, status, codeWant] of [
    [{ id: "abc", code: c, envelope: e1 }, 400, "bad_request"], [{ id: id.toUpperCase(), code: c, envelope: e1 }, 400, "bad_request"],
    [{ id, code: "ZZZ999", envelope: e1 }, 404, "not_found"], [{ id, code: c }, 400, "bad_envelope"],
    [{ id, code: c, envelope: { v: 2, iv: e1.iv, ct: e1.ct } }, 400, "bad_envelope"], [{ id, code: c, envelope: { v: 1, iv: "AAAA", ct: e1.ct } }, 400, "bad_envelope"],
    [{ id, code: c, envelope: { v: 1, iv: e1.iv, ct: "kein base64!" } }, 400, "bad_envelope"],
  ]) {
    r = await call("PUT", "/api/draft", { body, ip });
    assert.equal(r.status, status, r.text); assert.equal(r.json.code, codeWant);
  }
  assert.deepEqual(rows(c), []);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM rate_limits WHERE bucket LIKE 'draft%'").get().n, 0, "ungültige Anfragen zählen nicht");
  // Sichern: Antwort mit Zeitpunkt und Ablauf (30 Tage); gespeichert nur sha256("draft|" + Kennung), Blatt, Zeit, Größe, Umschlag
  r = await call("PUT", "/api/draft", { body: { id, code: c.slice(0, 3) + "-" + c.slice(3).toLowerCase(), envelope: { ...e1, ek: "x", name: "MaxMu" } }, ip });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.json).sort(), ["days", "expiresAt", "ok", "savedAt"]);
  assert.equal(r.json.days, 30); assert.equal(r.json.expiresAt - r.json.savedAt, 30 * 86400e3); assert.ok(r.queries <= 8, "D1-Abfragen: " + r.queries);
  let all = rows(c);
  assert.equal(all.length, 1);
  assert.equal(all[0].id, await sha256Hex("draft|" + id)); assert.notEqual(all[0].id, id);
  assert.deepEqual(JSON.parse(all[0].data), e1, "nur v, iv, ct"); assert.equal(all[0].bytes, all[0].data.length);
  assert.equal(JSON.stringify(all[0]).includes("MaxMu"), false);
  assert.deepEqual(d1.db.prepare("PRAGMA table_info(drafts)").all().map((x) => x.name), ["id", "sheet_code", "saved_at", "bytes", "data"]);
  // Laden: Blatt-Code, Zeiten und genau der Umschlag; eine Abfrage
  r = await call("POST", "/api/draft/load", { body: { id }, ip });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { ok: true, code: c, savedAt: all[0].saved_at, expiresAt: all[0].saved_at + 30 * 86400e3, days: 30, envelope: e1 });
  assert.equal(r.queries, 1);
  // Erneutes Sichern mit demselben Code ersetzt dieselbe Zeile; dieselbe Kennung für ein anderes Blatt wird abgelehnt
  const e2 = env(1200);
  d1.db.prepare("UPDATE drafts SET saved_at=saved_at-5000 WHERE id=?").run(all[0].id);
  r = await call("PUT", "/api/draft", { body: { id, code: c, envelope: e2 }, ip });
  assert.equal(r.status, 200, r.text);
  all = rows(c); assert.equal(all.length, 1); assert.deepEqual(JSON.parse(all[0].data), e2); assert.equal(all[0].saved_at, r.json.savedAt);
  r = await call("PUT", "/api/draft", { body: { id, code: cPhoto, envelope: e2 }, ip });
  assert.equal(r.status, 400); assert.equal(r.json.code, "bad_request"); assert.deepEqual(rows(cPhoto), []);
  // Größe wie bei Abgaben: über 400 KB nur bei Blättern mit Foto-Aufgabe, nie über 1000 KB (vor dem Zählen, nichts gespeichert)
  const big = env(360 * 1024);   // als Base64 ≈ 480 KB
  r = await call("PUT", "/api/draft", { body: { id: hex(32), code: c, envelope: big }, ip });
  assert.equal(r.status, 413); assert.equal(r.json.code, "too_large"); assert.equal(rows(c).length, 1);
  const idPhoto = hex(32);
  r = await call("PUT", "/api/draft", { body: { id: idPhoto, code: cPhoto, envelope: big }, ip });
  assert.equal(r.status, 200, r.text); assert.equal(rows(cPhoto).length, 1);
  r = await call("POST", "/api/draft/load", { body: { id: idPhoto }, ip });
  assert.equal(r.status, 200); assert.equal(r.json.code, cPhoto); assert.equal(r.json.envelope.ct, big.ct);
  r = await call("PUT", "/api/draft", { body: { id: hex(32), code: cPhoto, envelope: { v: 1, iv: e1.iv, ct: "A".repeat(LIMITS.photoEnvelopeBytes + 4) } }, ip });
  assert.equal(r.status, 413); assert.equal(r.json.code, "too_large");
  // gezählt je IP: Anzahl und Bytes (nur gültige)
  const bDraft = await bucketOf("draft", ip, SECRET), bBytes = await bucketOf("draft_bytes", ip, SECRET);
  assert.equal(d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(bDraft).count, 3);
  assert.equal(d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(bBytes).count,
    JSON.stringify(e1).length + JSON.stringify(e2).length + JSON.stringify(big).length);
  d1.db.prepare("UPDATE rate_limits SET count=? WHERE bucket=?").run(RATE.draft.max, bDraft);
  r = await call("PUT", "/api/draft", { body: { id, code: c, envelope: e1 }, ip });
  assert.equal(r.status, 429); assert.equal(r.json.code, "rate_limited"); assert.match(r.json.error, /Zwischenstände online gesichert/); assert.ok(r.json.retryAfter > 0);
  assert.deepEqual(JSON.parse(rows(c)[0].data), e2, "nichts ersetzt");
  // Grenze je Blatt: Anzahl (neue Kennungen) – ein vorhandener Stand lässt sich weiter ersetzen; Bytes
  const ip2 = "203.0.113.151";
  const ins = d1.db.prepare("INSERT INTO drafts(id,sheet_code,saved_at,bytes,data) VALUES(?,?,?,?,?)");
  for (let i = 1; i < LIMITS.draftsPerSheet; i++) ins.run("fill-" + i, c, Date.now(), 10, "{}");
  r = await call("PUT", "/api/draft", { body: { id: hex(32), code: c, envelope: e1 }, ip: ip2 });
  assert.equal(r.status, 409); assert.equal(r.json.code, "too_many_drafts"); assert.match(r.json.error, /PDF-Datei enthält deinen Zwischenstand trotzdem/);
  r = await call("PUT", "/api/draft", { body: { id, code: c, envelope: e1 }, ip: ip2 });
  assert.equal(r.status, 200, r.text);
  d1.db.prepare("DELETE FROM drafts WHERE id LIKE 'fill-%'").run();
  ins.run("fill-big", c, Date.now(), LIMITS.draftSheetBytes - 100, "{}");
  r = await call("PUT", "/api/draft", { body: { id: hex(32), code: c, envelope: e1 }, ip: ip2 });
  assert.equal(r.status, 409); assert.equal(r.json.code, "too_many_drafts");
  d1.db.prepare("DELETE FROM drafts WHERE id='fill-big'").run();
  // Unbekannte Kennungen: 404 draft_not_found, gezählt wie unbekannte Codes – ein richtiger Code lädt weiter
  const ip3 = "203.0.113.152";
  for (let i = 0; i < RATE.lookup_miss.max; i++) {
    r = await call("POST", "/api/draft/load", { body: { id: hex(32) }, ip: ip3 });
    assert.equal(r.status, 404); assert.equal(r.json.code, "draft_not_found"); assert.match(r.json.error, /30 Tage nach dem letzten Sichern gelöscht/);
  }
  r = await call("POST", "/api/draft/load", { body: { id: hex(32) }, ip: ip3 });
  assert.equal(r.status, 429); assert.equal(r.json.code, "rate_limited");
  r = await call("POST", "/api/draft/load", { body: { id }, ip: ip3 });
  assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.envelope, e1);
  r = await call("POST", "/api/draft/load", { body: { id: "x" }, ip: ip2 });
  assert.equal(r.status, 400); assert.equal(r.json.code, "bad_request");
  // Nach 30 Tagen: nicht mehr ladbar, das Aufräumen (hier: Öffnen der Übersicht) löscht die Zeile; ein jüngerer Stand bleibt
  const key = await sha256Hex("draft|" + id);
  d1.db.prepare("UPDATE drafts SET saved_at=? WHERE id=?").run(Date.now() - 30 * 86400e3 - 60e3, key);
  r = await call("POST", "/api/draft/load", { body: { id }, ip: ip2 });
  assert.equal(r.status, 404); assert.equal(r.json.code, "draft_not_found");
  r = await call("GET", "/api/teacher/sheets", { auth });
  assert.equal(r.status, 200); assert.deepEqual(rows(c), []); assert.equal(rows(cPhoto).length, 1);
  // Löschen auf Wunsch des Browsers (nach der Abgabe): nur diese Kennung; unbekannt → deleted 0
  const id2 = hex(32);
  r = await call("PUT", "/api/draft", { body: { id: id2, code: c, envelope: e1 }, ip: ip2 });
  assert.equal(r.status, 200, r.text);
  r = await call("DELETE", "/api/draft", { body: { id: hex(32) }, ip: ip2 });
  assert.deepEqual(r.json, { ok: true, deleted: 0 }); assert.equal(rows(c).length, 1);
  r = await call("DELETE", "/api/draft", { body: { id: id2 }, ip: ip2 });
  assert.deepEqual(r.json, { ok: true, deleted: 1 }); assert.deepEqual(rows(c), []);
  r = await call("DELETE", "/api/draft", { body: { id: "nix" }, ip: ip2 });
  assert.equal(r.status, 400);
  // Mit dem Blatt gelöscht; für ein gelöschtes Blatt wird nichts mehr gespeichert oder geladen
  r = await call("PUT", "/api/draft", { body: { id: id2, code: c, envelope: e1 }, ip: ip2 });
  assert.equal(r.status, 200, r.text); assert.equal(rows(c).length, 1);
  r = await call("DELETE", "/api/teacher/sheets/" + c, { auth });
  assert.equal(r.status, 200, r.text); assert.deepEqual(rows(c), []);
  r = await call("PUT", "/api/draft", { body: { id: id2, code: c, envelope: e1 }, ip: ip2 });
  assert.equal(r.status, 404); assert.deepEqual(rows(c), []);
  d1.db.prepare("DELETE FROM sheets WHERE code=?").run(cPhoto);   // Blatt weg, Zeile noch da (z. B. Wettlauf): nicht ladbar
  r = await call("POST", "/api/draft/load", { body: { id: idPhoto }, ip: ip2 });
  assert.equal(r.status, 404); assert.equal(r.json.code, "draft_not_found");
  d1.db.prepare("DELETE FROM drafts").run();
});

test("Live-Gruppenarbeit (/api/live/*): Raum je Zugangswort + Zahlencode einmalig je Blatt, nur verschlüsselte Werte, WebSocket ohne D1-Abfrage; Grenzen; gelöscht mit dem Blatt", async (t) => {
  // ohne das gelegentliche 2-%-Aufräumen zählen (sonst ab und zu mehr D1-Abfragen als erwartet – so am 01.12.2026 im Deploy-Lauf: 10 statt ≤ 8)
  const rnd = Math.random; Math.random = () => 0.5;
  t.after(() => { Math.random = rnd; });
  installWebSocketPair();
  const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
  const val = (s) => b64(new TextEncoder().encode(s.padEnd(40, ".")));
  const ns = fakeLiveNamespace(() => ENV);
  const env = { ...ENV, LIVE: ns };
  const reg = (c) => d1.db.prepare("SELECT rid, sheet_code, created_at FROM live_rooms WHERE sheet_code=? ORDER BY created_at, rid").all(c).map((r) => ({ ...r }));
  // WebSocket-Aufruf wie vom Browser: GET mit Upgrade; die Antwort des Raums wird unverändert durchgereicht
  const ws = async (c, room, e = env) => {
    d1.queries = 0;
    const res = await worker.fetch(new Request("https://feibeitsblatt.example.workers.dev/api/live/ws?code=" + c + "&room=" + room, { headers: { Upgrade: "websocket", "CF-Connecting-IP": "203.0.113.160" } }), e, { waitUntil() {} });
    return { res, queries: d1.queries, client: res.webSocket };
  };
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Live-Gruppe", tasks: [...tasks, { text: "Plakat", answer: { type: "photo" } }, { text: "Noch ein Text", solution: "" }] } });
  assert.equal(r.status, 200, r.text); const c = r.json.code;
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Anderes Blatt", tasks } });
  assert.equal(r.status, 200, r.text); const c2 = r.json.code;
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Finale", tasks, escape: { id: "raum-live", name: "Raum" } } });
  assert.equal(r.status, 200, r.text); const cEsc = r.json.code;
  const room = hex(32), meta = val("Gruppe"), ip = "203.0.113.160";
  // Ohne den Baustein (Binding fehlt): 503, nichts gezählt, nichts eingetragen
  r = await call("POST", "/api/live/create", { body: { code: c, room, meta }, ip });
  assert.equal(r.status, 503); assert.equal(r.json.code, "live_unavailable"); assert.match(r.json.error, /Live-Gruppenarbeit ist gerade nicht erreichbar/);
  r = await call("POST", "/api/live/join", { body: { code: c, room }, ip });
  assert.equal(r.status, 404, "ohne Raum im Verzeichnis: unbekannt");
  let w = await ws(c, room, ENV);
  assert.equal(w.res.status, 503); assert.equal((await w.res.json()).code, "live_unavailable");
  d1.db.prepare("DELETE FROM rate_limits").run();
  // Eingaben
  for (const [body, status, codeWant] of [
    [{ code: "ZZZ999", room, meta }, 404, "not_found"], [{ code: c, room: "abc", meta }, 400, "bad_request"], [{ code: c, room: room.toUpperCase(), meta }, 400, "bad_request"],
    [{ code: c, room }, 400, "bad_request"], [{ code: c, room, meta: "kein base64!".repeat(3) }, 400, "bad_request"], [{ code: c, room, meta: "A".repeat(LIVE.metaValue + 4) }, 400, "bad_request"],
    [{ code: cEsc, room, meta }, 400, "bad_request"],
  ]) {
    r = await call("POST", "/api/live/create", { body, ip, env });
    assert.equal(r.status, status, r.text); assert.equal(r.json.code, codeWant);
  }
  assert.match(r.json.error, /keine Partner- oder Gruppenarbeit/);
  assert.deepEqual(reg(c), []); assert.equal(ns.rooms.size, 0);
  assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM rate_limits WHERE bucket LIKE 'live%'").get().n, 0, "ungültige Anfragen zählen nicht");
  // Anlegen: Verzeichnis-Zeile nur mit sha256("live|Code|Kennung"); der Raum kennt Aufgabenzahl und Foto-Aufgaben; EU-Jurisdiktion
  r = await call("POST", "/api/live/create", { body: { code: c.slice(0, 3) + "-" + c.slice(3).toLowerCase(), room, meta, name: "MaxMu" }, ip, env });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.json).sort(), ["createdAt", "idleDays", "ok"]); assert.equal(r.json.idleDays, 30); assert.ok(r.queries <= 8, "D1-Abfragen: " + r.queries);
  const rid = await sha256Hex("live|" + c + "|" + room);
  assert.deepEqual(reg(c).map((x) => x.rid), [rid]); assert.notEqual(rid, room);
  assert.deepEqual(d1.db.prepare("PRAGMA table_info(live_rooms)").all().map((x) => x.name), ["rid", "sheet_code", "created_at"]);
  assert.deepEqual([...ns.rooms.keys()], [rid]); assert.ok(ns.jurisdictions.length > 0 && ns.jurisdictions.every((j) => j === "eu"));
  const head = ns.rooms.get(rid).ctx.data.get("m");
  assert.deepEqual({ code: head.code, rid: head.rid, n: head.n, photo: head.photo, meta: head.meta, sub: head.sub }, { code: c, rid, n: 4, photo: [2], meta, sub: null });
  assert.equal(JSON.stringify([...ns.rooms.get(rid).ctx.data]).includes("MaxMu"), false);
  // Dasselbe Zugangswort + Zahlencode noch einmal: vergeben (der Browser würfelt neu); bei einem anderen Blatt frei
  r = await call("POST", "/api/live/create", { body: { code: c, room, meta }, ip, env });
  assert.equal(r.status, 409); assert.equal(r.json.code, "room_taken"); assert.equal(reg(c).length, 1);
  r = await call("POST", "/api/live/create", { body: { code: c2, room, meta }, ip, env });
  assert.equal(r.status, 200, r.text); assert.equal(reg(c2).length, 1); assert.equal(ns.rooms.size, 2);
  assert.equal(d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(await bucketOf("live_create", ip, SECRET)).count, 3, "auch „vergeben“ zählt");
  // Dazuschalten: Vorab-Frage; unbekannt wie ein unbekannter Code (gezählt), richtige Angaben gehen immer
  r = await call("POST", "/api/live/join", { body: { code: c, room }, ip, env });
  assert.equal(r.status, 200, r.text); assert.deepEqual(r.json, { ok: true, createdAt: head.createdAt, submitted: false, idleDays: 30 }); assert.equal(r.queries, 1);
  const ip2 = "203.0.113.161";
  for (let i = 0; i < RATE.lookup_miss.max; i++) {
    r = await call("POST", "/api/live/join", { body: i % 2 ? { code: c, room: hex(32) } : { code: "ZZZ999", room }, ip: ip2, env });
    assert.equal(r.status, 404);
    if (i % 2) { assert.equal(r.json.code, "room_not_found"); assert.match(r.json.error, /Zugangswort und Zahlencode/); }
  }
  r = await call("POST", "/api/live/join", { body: { code: c, room: hex(32) }, ip: ip2, env });
  assert.equal(r.status, 429); assert.equal(r.json.code, "rate_limited");
  r = await call("POST", "/api/live/join", { body: { code: c, room }, ip: ip2, env });
  assert.equal(r.status, 200, r.text);
  r = await call("POST", "/api/live/join", { body: { code: c, room: "x" }, ip, env });
  assert.equal(r.status, 400);
  // WebSocket: ohne Upgrade 426; sonst die Antwort des Raums, ohne eine einzige D1-Abfrage (Neuverbinden kostet nichts)
  r = await call("GET", "/api/live/ws?code=" + c + "&room=" + room, { ip, env });
  assert.equal(r.status, 426); assert.equal(r.json.code, "upgrade_required"); assert.equal(r.queries, 0);
  w = await ws(c, room);
  assert.equal(w.res.status, 101); assert.equal(w.queries, 0);
  const init = w.client.got[0];
  assert.equal(init.t, "init"); assert.equal(init.m.meta, meta); assert.equal(init.m.tasks, 4); assert.equal(init.m.sub, null);
  w = await ws("ZZ", room); assert.equal(w.res.status, 404);                 // kein gültiger Code
  w = await ws(c, "kurz"); assert.equal(w.res.status, 400);
  w = await ws("ZZZ999", room);   // unbekanntes Blatt: wie ein unbekannter Raum (keine D1-Abfrage) – angenommen und mit 4404 geschlossen
  assert.equal(w.res.status, 101); assert.equal(w.client.closed.code, CLOSE.gone); assert.equal(w.queries, 0);
  const other = await ws(c, hex(32));   // unbekannter Raum: Verbindung wird angenommen und sofort mit 4404 geschlossen, nichts gespeichert
  assert.equal(other.res.status, 101); assert.equal(other.client.closed.code, CLOSE.gone); assert.equal(other.queries, 0);
  assert.equal([...ns.rooms.values()].filter((x) => x.ctx.data.size === 0).length, 2, "für unbekannte Räume wird nichts gespeichert");
  // Zwei Geräte arbeiten live: der Server reicht nur undurchsichtige Werte weiter; Foto-Aufgabe darf größer sein
  const A = ns.rooms.get(rid), dev1 = (await ws(c, room)).client, dev2 = (await ws(c, room)).client;
  const say = async (dev, msg) => { await A.room.webSocketMessage(dev.peer, JSON.stringify(msg)); };
  dev1.got.length = 0; dev2.got.length = 0;
  await say(dev1, { t: "set", k: "a0", v: val("Antwort von Gerät 1") });
  assert.deepEqual(dev1.got, [{ t: "ack", k: "a0", ver: 1 }]); assert.equal(dev2.got[0].v, val("Antwort von Gerät 1"));
  await say(dev2, { t: "set", k: "a2", v: "A".repeat(LIVE.textValue + 400) });
  assert.equal(dev2.got.at(-1).t, "ack", "Foto-Aufgabe: größerer Wert");
  await say(dev2, { t: "set", k: "a1", v: "A".repeat(LIVE.textValue + 400) });
  assert.deepEqual(dev2.got.at(-1), { t: "deny", k: "a1", why: "big" });
  // Abgabe: der Raum glaubt „abgegeben“ nur, wenn es die Abgabe in D1 gibt (dieselbe Kennung, derselbe Eingang)
  const attempt = hex(8);
  await say(dev1, { t: "unlock", k: "a0" }); await say(dev2, { t: "unlock", k: "a2" });
  await say(dev1, { t: "claimsub" });
  await say(dev1, { t: "sub", attempt });
  assert.deepEqual(dev1.got.at(-1), { t: "deny", sub: true, why: "nosub" });
  const sub = await call("POST", "/api/submit", { body: { code: c, envelope: await makeEnvelope(T.publicKey, { v: 1, answers: [] }), stage: "final", attempt }, ip });
  assert.equal(sub.status, 200, sub.text);
  await say(dev1, { t: "sub", attempt, sol: val("Lösungen der Gruppe") });
  assert.equal(dev1.got.at(-1).t, "sub"); assert.equal(dev2.got.at(-1).t, "sub"); assert.equal(dev2.got.at(-1).sol.v, val("Lösungen der Gruppe"));
  assert.equal(dev2.got.at(-1).sub.receivedAt, sub.json.receivedAt, "Eingang aus der Datenbank");
  r = await call("POST", "/api/live/join", { body: { code: c, room }, ip, env });
  assert.equal(r.json.submitted, true);
  // Löschfrist bzw. Eintrag von der Lehrkraft gelöscht: beim nächsten Verbinden sind die Lösungen weg, der Vermerk bleibt
  let again = (await ws(c, room)).client;
  assert.equal(again.got[0].m.sub.gone, false); assert.ok(again.got[0].st.sol);
  d1.db.prepare("DELETE FROM submissions WHERE sheet_code=? AND attempt=?").run(c, attempt);
  again = (await ws(c, room)).client;
  assert.equal(again.got[0].m.sub.gone, true); assert.equal("sol" in again.got[0].st, false); assert.equal(A.ctx.data.has("k:sol"), false);
  // Grenze je Blatt und je IP
  const ins = d1.db.prepare("INSERT INTO live_rooms(rid,sheet_code,created_at) VALUES(?,?,?)");
  for (let i = 1; i < LIMITS.liveRoomsPerSheet; i++) ins.run("fill-" + i, c, Date.now());
  r = await call("POST", "/api/live/create", { body: { code: c, room: hex(32), meta }, ip, env });
  assert.equal(r.status, 409); assert.equal(r.json.code, "too_many_rooms"); assert.match(r.json.error, /sehr viele Gruppenarbeiten/);
  d1.db.prepare("DELETE FROM live_rooms WHERE rid LIKE 'fill-%'").run();
  d1.db.prepare("UPDATE rate_limits SET count=? WHERE bucket=?").run(RATE.live_create.max, await bucketOf("live_create", ip, SECRET));
  r = await call("POST", "/api/live/create", { body: { code: c, room: hex(32), meta }, ip, env });
  assert.equal(r.status, 429); assert.equal(r.json.code, "rate_limited"); assert.match(r.json.error, /sehr viele Gruppenarbeiten gestartet/); assert.equal(reg(c).length, 1);
  // Baustein fällt aus (z. B. Tagesgrenze): 503, die Verzeichnis-Zeile wird wieder entfernt – das Zugangswort bleibt frei
  const ip3 = "203.0.113.162", room3 = hex(32);
  ns.fail = "Exceeded allowed duration in Durable Objects free tier.";
  r = await call("POST", "/api/live/create", { body: { code: c, room: room3, meta }, ip: ip3, env });
  assert.equal(r.status, 503); assert.equal(r.json.code, "live_unavailable"); assert.equal(reg(c).length, 1);
  r = await call("POST", "/api/live/join", { body: { code: c, room }, ip: ip3, env });
  assert.equal(r.status, 503); assert.equal(r.json.code, "live_unavailable");
  w = await ws(c, room); assert.equal(w.res.status, 503);
  ns.fail = null;
  r = await call("POST", "/api/live/create", { body: { code: c, room: room3, meta }, ip: ip3, env });
  assert.equal(r.status, 200, r.text); assert.equal(reg(c).length, 2);
  // Raum hat sich selbst gelöscht (30 Tage ohne Änderung), die Zeile im Verzeichnis noch da: Dazuschalten → 404 und Zeile weg;
  // ein Raum, den es schon gibt, obwohl die Zeile fehlt: „vergeben“
  const rid3 = await sha256Hex("live|" + c + "|" + room3);
  await ns.rooms.get(rid3).room.wipe(false);
  r = await call("POST", "/api/live/join", { body: { code: c, room: room3 }, ip: ip3, env });
  assert.equal(r.status, 404); assert.equal(r.json.code, "room_not_found"); assert.equal(reg(c).length, 1);
  d1.db.prepare("DELETE FROM live_rooms WHERE rid=?").run(rid);
  r = await call("POST", "/api/live/create", { body: { code: c, room, meta }, ip: ip3, env });
  assert.equal(r.status, 409); assert.equal(r.json.code, "room_taken");
  assert.equal(A.ctx.data.get("m").meta, meta, "der vorhandene Raum bleibt unberührt");
  assert.deepEqual(reg(c).map((x) => x.rid), [rid], "die fehlende Verzeichnis-Zeile ist dabei wieder entstanden");
  // Mit dem Blatt gelöscht: Verzeichnis leer, Räume geleert, Geräte mit 4404 getrennt; danach nichts mehr anlegbar
  const live = (await ws(c, room)).client;
  assert.equal(live.closed, null);
  r = await call("DELETE", "/api/teacher/sheets/" + c, { auth, env });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(reg(c), []); assert.equal(A.ctx.data.size, 0); assert.equal(live.closed.code, CLOSE.gone);
  assert.equal(reg(c2).length, 1, "andere Blätter unberührt");
  r = await call("POST", "/api/live/create", { body: { code: c, room: hex(32), meta }, ip: ip3, env });
  assert.equal(r.status, 404);
  w = await ws(c, room); assert.equal(w.client.closed.code, CLOSE.gone);
  // Löschen eines Blattes geht auch ohne den Baustein (Verzeichnis-Zeilen weg, die Räume räumen sich selbst auf)
  r = await call("DELETE", "/api/teacher/sheets/" + c2, { auth });
  assert.equal(r.status, 200, r.text); assert.deepEqual(reg(c2), []);
  await call("DELETE", "/api/teacher/sheets/" + cEsc, { auth });
  d1.db.prepare("DELETE FROM rate_limits").run();
});

test("schema upgrade: old submissions/sheets tables without the later columns get them added (idempotent)", async (t) => {
  // ohne das gelegentliche 2-%-Aufräumen zählen (sonst ab und zu mehr D1-Abfragen als erwartet)
  const realRandom = Math.random; Math.random = () => 0.5;
  t.after(() => { Math.random = realRandom; });
  const { ensureColumns } = await import("../../worker/index.js");
  d1.db.exec("CREATE TABLE old_submissions(id INTEGER PRIMARY KEY AUTOINCREMENT, sheet_code TEXT NOT NULL, received_at INTEGER NOT NULL, envelope TEXT NOT NULL)");
  d1.db.exec("ALTER TABLE submissions RENAME TO submissions_new; ALTER TABLE old_submissions RENAME TO submissions");
  d1.db.exec("CREATE TABLE old_sheets (code TEXT PRIMARY KEY, title TEXT NOT NULL, tasks TEXT NOT NULL, created_at INTEGER NOT NULL)");
  d1.db.exec("ALTER TABLE sheets RENAME TO sheets_new; ALTER TABLE old_sheets RENAME TO sheets");
  d1.db.exec("CREATE TABLE old_ai_usage (day TEXT NOT NULL, provider TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, neurons REAL NOT NULL DEFAULT 0, PRIMARY KEY(day, provider))");
  d1.db.exec("ALTER TABLE ai_usage RENAME TO ai_usage_new; ALTER TABLE old_ai_usage RENAME TO ai_usage");
  try {
    d1.db.prepare("INSERT INTO ai_usage(day, provider, requests, neurons) VALUES ('2026-01-01', 'cloudflare', 3, 12.5)").run();
    d1.db.prepare("INSERT INTO submissions(sheet_code, received_at, envelope) VALUES (?, ?, ?)").run(code, 1, "{}");
    d1.db.prepare("INSERT INTO sheets(code, title, tasks, created_at) VALUES (?, ?, ?, ?)").run("AXT2KM", "Altes Blatt", JSON.stringify(tasks), 1);
    d1.queries = 0;
    await ensureColumns(d1);
    assert.ok(d1.queries <= 15, "D1-Abfragen: " + d1.queries);   // drei PRAGMAs (ein Batch), elf ALTERs (ein Batch), Index
    await ensureColumns(d1);   // zweimal: nichts doppelt
    const cols = d1.db.prepare("PRAGMA table_info(submissions)").all().map((c) => c.name);
    assert.deepEqual(cols, ["id", "sheet_code", "received_at", "envelope", "stage", "attempt", "final_at", "final_env"]);
    const row = d1.db.prepare("SELECT stage, attempt, final_at, final_env FROM submissions").get();
    assert.deepEqual({ ...row }, { stage: "final", attempt: null, final_at: null, final_env: null });   // alte Zeilen gelten als Abgaben, nicht abgeschlossen
    assert.ok(d1.db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_submissions_attempt'").get());
    assert.deepEqual(d1.db.prepare("PRAGMA table_info(sheets)").all().map((c) => c.name), ["code", "title", "tasks", "created_at", "escape_id", "escape_name", "version", "edit_until", "edit_token"]);
    assert.deepEqual({ ...d1.db.prepare("SELECT escape_id, escape_name, version, edit_until, edit_token FROM sheets").get() },
      { escape_id: null, escape_name: null, version: 1, edit_until: null, edit_token: null });   // alte Blätter: normale Blätter, Stand 1, nicht gesperrt
    assert.deepEqual(d1.db.prepare("PRAGMA table_info(ai_usage)").all().map((c) => c.name), ["day", "provider", "requests", "neurons", "tokens", "req_limits"]);
    assert.deepEqual({ ...d1.db.prepare("SELECT requests, neurons, tokens, req_limits FROM ai_usage").get() }, { requests: 3, neurons: 12.5, tokens: 0, req_limits: null });
    const r = await call("GET", "/api/teacher/sheets/AXT2KM", { auth });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.sheet.escape, null);
    // Wettlauf: ein anderer Isolate hat die Spalten gerade angelegt – das ALTER scheitert, erneutes Nachsehen genügt
    d1.db.exec("ALTER TABLE sheets DROP COLUMN escape_name");
    const realBatch = d1.batch;
    d1.batch = async (list) => {
      if (list.some((x) => /^ALTER/.test(x.sql))) { d1.db.exec("ALTER TABLE sheets ADD COLUMN escape_name TEXT"); throw new Error("D1_ERROR: duplicate column name: escape_name"); }
      return realBatch(list);
    };
    try { await ensureColumns(d1); } finally { d1.batch = realBatch; }
    assert.deepEqual(d1.db.prepare("PRAGMA table_info(sheets)").all().map((c) => c.name).slice(-2), ["edit_token", "escape_name"]);
  } finally {
    d1.db.exec("DROP TABLE submissions; ALTER TABLE submissions_new RENAME TO submissions");
    d1.db.exec("DROP TABLE sheets; ALTER TABLE sheets_new RENAME TO sheets");
    d1.db.exec("DROP TABLE ai_usage; ALTER TABLE ai_usage_new RENAME TO ai_usage");
  }
});

test("key at rest: changed secret → hasKey false + hint, feedback 503; no secret → never plaintext (503)", async () => {
  const other = { ...ENV, SETTINGS_SECRET: b64(new Uint8Array(32).fill(1)) };
  let r = await call("GET", "/api/teacher/ai", { auth, env: other });
  assert.equal(r.json.hasKey, false); assert.equal(r.json.keyError, "Bitte den API-Schlüssel neu eintragen.");
  r = await call("POST", "/api/feedback", { body: { code, answers: ["x", ""] }, env: other });
  assert.equal(r.status, 503); assert.equal(r.json.code, "ai_not_configured");
  assert.equal(r.json.error, "Die Lehrkraft hat das KI-Feedback noch nicht eingerichtet.");
  const noSecret = { DB: d1, ASSETS };
  r = await call("GET", "/api/teacher/ai", { auth, env: noSecret });
  assert.equal(r.json.hasKey, false); assert.match(r.json.keyError, /SETTINGS_SECRET fehlt/);
  r = await call("PUT", "/api/teacher/ai", { auth, env: noSecret, body: { provider: "custom", model: "mock-x", baseUrl: mock.url, apiKey: "sk-dev" } });
  assert.equal(r.status, 503); assert.equal(r.json.code, "server_not_configured");
  assert.equal(JSON.stringify(settingsRow("ai")).includes("sk-dev"), false, "nie im Klartext gespeichert");
  r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "mock-x", baseUrl: mock.url, apiKey: "sk-dev" } });
  assert.equal(r.status, 200);
  r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url } });   // ohne apiKey, gleicher Dienst: bleibt
  assert.equal(r.json.hasKey, true); assert.equal(settingsRow("ai").apiKey, undefined); assert.ok(settingsRow("ai").apiKeyEnc);
});

test("stored key is never sent to another provider/host: new provider or base URL needs a new key", async () => {
  let r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "groq", model: "" } });
  assert.equal(r.status, 400); assert.match(r.json.error, /neuen Anbieter/);
  r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "m", baseUrl: "https://example.org/v1" } });
  assert.equal(r.status, 400);
  assert.equal(mock.state.requests.length, mock.state.requests.length);   // kein Aufruf nach außen
  r = await call("GET", "/api/teacher/ai", { auth });
  assert.equal(r.json.hasKey, true); assert.equal(r.json.provider, "custom");   // unverändert
});

test("feedback without configured AI → 503 (Prüfung und Hinweise); sheet without a confirmed checklist needs no AI", async () => {
  d1.db.prepare("DELETE FROM settings WHERE key='ai'").run();
  let r = await call("GET", "/api/sheet/" + code);
  assert.equal(r.json.sheet.aiProvider, null);
  for (const body of [{ code, answers: ["x", ""] }, { code, answers: ["x", ""], v: 2, mode: "hint", only: [1], hint: { ok: [true, false, false] } }]) {
    r = await call("POST", "/api/feedback", { body });
    assert.equal(r.status, 503); assert.equal(r.json.code, "ai_not_configured");
    assert.equal(r.json.error, "Die Lehrkraft hat das KI-Feedback noch nicht eingerichtet.");
  }
  const c2 = (await call("POST", "/api/teacher/sheets", { auth, body: { title: "", tasks: [{ text: "Frei" }] } })).json.code;
  r = await call("POST", "/api/feedback", { body: { code: c2, answers: ["egal"] } });
  assert.deepEqual(r.json, { ok: true, results: [{ covered: [], missing: [], note: "Zu dieser Aufgabe gibt es kein KI-Feedback." }], aiGenerated: false });
  r = await call("POST", "/api/feedback", { body: { code: c2, answers: ["egal"], v: 2 } });
  assert.deepEqual(r.json, { ok: true, v: 2, results: [{ note: NO_CK_NOTE }], aiGenerated: false });
});

test("lockouts count only failures per (hashed) IP; correct door code and password always pass; IPv6 by /64", async () => {
  for (let i = 0; i < 10; i++) assert.equal((await call("POST", "/api/teacher/door", { body: { doorCode: "0" }, ip: "203.0.113.1" })).status, 403);
  let r = await call("POST", "/api/teacher/door", { body: { doorCode: "0" }, ip: "203.0.113.1" });
  assert.equal(r.status, 429); assert.ok(r.json.retryAfter > 600 && r.json.retryAfter <= 900); assert.equal(r.headers.get("retry-after"), String(r.json.retryAfter));
  assert.equal((await call("POST", "/api/teacher/door", { body: { doorCode: "1104" }, ip: "203.0.113.1" })).status, 200, "richtiger Code trotz Sperre");
  assert.equal((await call("POST", "/api/teacher/door", { body: { doorCode: "0" }, ip: "203.0.113.2" })).status, 403, "andere IP: eigener Zähler");
  // Passwort: 10 falsche → 401, danach 429 (mit Bremse), das richtige geht weiter
  const wrong = b64(new Uint8Array(32).fill(9));
  for (let i = 0; i < 10; i++) assert.equal((await call("POST", "/api/teacher/login", { auth: wrong, ip: "203.0.113.3" })).status, 401);
  const t0 = Date.now();
  r = await call("POST", "/api/teacher/login", { auth: wrong, ip: "203.0.113.3" });
  assert.equal(r.status, 429); assert.ok(Date.now() - t0 >= 1900, "Bremse");
  assert.equal((await call("POST", "/api/teacher/login", { auth, ip: "203.0.113.3" })).status, 200, "richtiges Passwort trotz Sperre");
  assert.equal((await call("GET", "/api/teacher/sheets", { auth, ip: "203.0.113.3" })).status, 200, "laufende Sitzung trotz Sperre");
  // IPv6: zwei Adressen im selben /64 teilen sich den Zähler
  for (let i = 0; i < 10; i++) await call("POST", "/api/teacher/door", { body: { doorCode: "0" }, ip: "2001:db8:1:2::" + (i + 1).toString(16) });
  assert.equal((await call("POST", "/api/teacher/door", { body: { doorCode: "0" }, ip: "2001:db8:1:2:ffff::1" })).status, 429);
  assert.equal((await call("POST", "/api/teacher/door", { body: { doorCode: "0" }, ip: "2001:db8:1:3::1" })).status, 403);
  const buckets = d1.db.prepare("SELECT bucket FROM rate_limits").all().map((x) => x.bucket);
  assert.ok(buckets.every((b) => /^[a-z_]+:[0-9a-f]{32}$/.test(b)));
  assert.equal(JSON.stringify(buckets).includes("203.0.113"), false);
});

test("unknown sheet codes lock only unknown codes; valid codes still open", async () => {
  for (let i = 0; i < 30; i++) assert.equal((await call("GET", "/api/sheet/QQQQQ" + "23456789"[i % 8], { ip: "203.0.113.4" })).status, 404);
  assert.equal((await call("GET", "/api/sheet/QQQQQ2", { ip: "203.0.113.4" })).status, 429);
  assert.equal((await call("GET", "/api/sheet/" + code, { ip: "203.0.113.4" })).status, 200);
});

test("feedback counts only valid AI calls (per IP, chars, per sheet/day); BUSY/RATE_LIMIT → 429 ai_busy", async () => {
  const saved = { f: RATE.feedback.max, s: RATE.sheet_feedback.max };
  assert.equal((await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-again" } })).status, 200);
  try {
    RATE.feedback.max = 2;
    assert.equal((await call("POST", "/api/feedback", { body: { code: "AAAAA2", answers: [] }, ip: "203.0.113.5" })).status, 404);   // zählt nicht
    assert.equal((await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113.5" })).status, 200);
    assert.equal((await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113.5" })).status, 200);
    let r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113.5" });
    assert.equal(r.status, 429); assert.equal(r.json.code, "rate_limited");
    RATE.feedback.max = saved.f; RATE.sheet_feedback.max = 1;
    r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113.6" });
    assert.equal(r.status, 429); assert.match(r.json.error, /dieses Feibeitsblatt/);
    RATE.sheet_feedback.max = saved.s;
    mock.setMode("429soft");   // kurzzeitiges Limit → nach Wartezeit wieder ok; ein Modell, Mock antwortet weiter 429 → BUSY/RATE_LIMIT
    r = await call("POST", "/api/feedback", { body: { code, answers: ["Licht", ""] }, ip: "203.0.113.7" });
    assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "ai_busy"); assert.ok(r.json.retryAfter >= 5 && r.json.retryAfter <= 60, "retryAfter " + r.json.retryAfter);
    assert.equal(r.headers.get("retry-after"), String(r.json.retryAfter));
  } finally { RATE.feedback.max = saved.f; RATE.sheet_feedback.max = saved.s; mock.setMode("ok"); }
});

test("Workers AI (Binding): nur nach „Speichern“ aktiv, ohne Schlüssel; Empfänger; Feedback und Test über env.AI; lokal CONFIG; Tageskontingent mit Sperre bis 0:00 UTC, Reserve mit vollem Budget, sonst 503 ai_quota ohne Zählung", async () => {
  const cf = mockAIBinding(mock), CFENV = { ...ENV, AI: cf };
  const CF_LABEL = "Cloudflare, Inc. (San Francisco, USA) – betreibt auch den Server, der die Abgaben speichert";
  const mockId = "custom:127.0.0.1:" + mock.port, GEMMA = "@cf/google/gemma-4-26b-a4b-it";
  const lockRow = () => d1.db.prepare("SELECT until FROM ai_skip WHERE provider='cloudflare' AND model='*'").get();
  const usageRow = () => d1.db.prepare("SELECT requests, neurons FROM ai_usage WHERE provider='cloudflare' AND day=?").get(new Date().toISOString().slice(0, 10));
  d1.db.prepare("DELETE FROM settings WHERE key='ai'").run(); d1.db.prepare("DELETE FROM ai_skip").run(); d1.db.prepare("DELETE FROM ai_usage").run();
  try {
    // Frisch: Vorauswahl cloudflare, aber nicht gespeichert → nicht nutzbar, keine Empfänger, kein Feedback
    let r = await call("GET", "/api/teacher/ai", { auth, env: CFENV });
    assert.deepEqual({ p: r.json.provider, k: r.json.hasKey, ready: r.json.ready, kl: r.json.keyless, saved: r.json.saved }, { p: "cloudflare", k: false, ready: false, kl: true, saved: false });
    r = await call("POST", "/api/teacher/sheets", { auth, env: CFENV, body: { title: "CF", tasks } });
    assert.equal(r.status, 200, r.text); const c = r.json.code;
    await confirmChecklist(c, CK);   // KI-Feedback nur mit bestätigter Checkliste
    r = await call("GET", "/api/sheet/" + c, { env: CFENV });
    assert.equal(r.json.sheet.aiRecipients, undefined); assert.equal(r.json.sheet.aiProvider, null);
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""] } });
    assert.equal(r.status, 503); assert.equal(r.json.code, "ai_not_configured"); assert.equal(cf.calls.length, 0);
    r = await call("POST", "/api/teacher/ai/test", { auth, env: CFENV });
    assert.equal(r.status, 400); assert.match(r.json.error, /Noch nicht gespeichert/);
    // Eine Reserve ohne gespeicherten ersten Anbieter wäre der einzige Empfänger, während die Übersicht „nicht eingerichtet“ zeigt:
    // abgelehnt; ältere Einstellungen dieser Art geben der Reserve keine Schülertexte
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { reserve: { provider: "cloudflare", model: "" } } });
    assert.equal(r.status, 400); assert.equal(r.json.error, "Bitte zuerst den ersten Anbieter speichern – die Reserve-KI springt nur für ihn ein.");
    assert.equal(settingsRow("ai"), null);
    d1.db.prepare("INSERT INTO settings(key,value) VALUES('ai',?)").run(JSON.stringify({ reserve: { provider: "cloudflare", model: "" } }));
    r = await call("GET", "/api/sheet/" + c, { env: CFENV });
    assert.equal(r.json.sheet.aiRecipients, undefined);
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""] } });
    assert.equal(r.status, 503); assert.equal(r.json.code, "ai_not_configured"); assert.equal(cf.calls.length, 0);
    r = await call("GET", "/api/teacher/ai", { auth, env: CFENV });
    assert.equal(r.json.saved, false); assert.equal(r.json.reserve.provider, "cloudflare");   // sichtbar (und entfernbar) bleibt sie
    d1.db.prepare("DELETE FROM settings WHERE key='ai'").run();
    // Erst custom mit Schlüssel, dann Wechsel auf cloudflare ohne Schlüssel → erlaubt, der Schlüssel verschwindet
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-x-1234" } });
    assert.equal(r.status, 200, r.text);
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "cloudflare", model: "", apiKey: "geheim" } });
    assert.equal(r.status, 400); assert.match(r.json.error, /kein API-Schlüssel nötig/);
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "cloudflare", model: "openai/gpt-oss-120b" } });
    assert.equal(r.status, 400); assert.match(r.json.error, /„@cf\/“/);
    r = await call("PUT", "/api/teacher/ai", { auth, env: { ...CFENV, SETTINGS_SECRET: undefined }, body: { provider: "cloudflare", model: "" } });
    assert.equal(r.status, 200, r.text);   // ohne SETTINGS_SECRET speicherbar (kein Schlüssel)
    assert.deepEqual({ ready: r.json.ready, k: r.json.hasKey, h: r.json.keyHint, saved: r.json.saved, w: r.json.warning, err: r.json.keyError }, { ready: true, k: true, h: "", saved: true, w: undefined, err: undefined });
    assert.match(r.json.tierNote, /10\.000 Neurons/); assert.equal(r.json.modelCount, undefined);
    let s = settingsRow("ai"); assert.equal(s.apiKeyEnc, undefined); assert.equal(s.provider, "cloudflare"); assert.equal(JSON.stringify(s).includes("sk-x"), false);
    assert.deepEqual(s.fallbacks, [GEMMA, "@cf/zai-org/glm-4.7-flash"]);   // Qwen3-30B schaltet Cloudflare am 20.11.2026 ab
    // Empfänger: Rechtsträger und Sitz
    r = await call("GET", "/api/sheet/" + c, { env: CFENV });
    assert.deepEqual(r.json.sheet.aiRecipients, [{ id: "cloudflare", label: CF_LABEL, transfer: "EU-US Data Privacy Framework, ersatzweise Standardvertragsklauseln" }]); assert.equal(r.json.sheet.aiProvider, "Cloudflare Workers AI");
    // Ohne Binding (älterer Deploy): kein Empfänger, die Lehrkraft sieht den Grund; Speichern geht mit Warnung
    r = await call("GET", "/api/sheet/" + c, { env: ENV });
    assert.equal(r.json.sheet.aiRecipients, undefined);
    r = await call("GET", "/api/teacher/ai", { auth, env: ENV });
    assert.equal(r.json.ready, false); assert.equal(r.json.saved, true); assert.match(r.json.keyError, /Binding „AI“ fehlt/);
    r = await call("PUT", "/api/teacher/ai", { auth, env: ENV, body: { provider: "cloudflare", model: "" } });
    assert.equal(r.status, 200); assert.match(r.json.warning, /^Gespeichert, aber: Workers AI ist für diesen Worker nicht eingerichtet/);
    // Verbindungstest über das Binding: kurze Ausgabegrenze, Token-Zahlen (ohne Inhalt) für die Lehrkraft, Verbrauch gezählt
    r = await call("POST", "/api/teacher/ai/test", { auth, env: CFENV });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.sample, "Verbindung steht."); assert.equal(r.json.modelCount, 2);
    assert.equal(cf.calls.at(-1).inputs.max_completion_tokens, 200);
    assert.ok(r.json.usage.prompt_tokens > 0 && r.json.usage.completion_tokens > 0); assert.equal(r.json.usage.reasoning_tokens, 0);
    assert.equal(usageRow().requests, 1);
    // Prüfung über das Binding: Gemma mit Denkmodus aus und Ausgabegrenze 300 + 100 je geprüfter Aufgabe, ≤ 18 D1-Abfragen
    cf.calls = []; mock.reset();
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Pflanzen brauchen Licht.", "x"], recipients: ["cloudflare"] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, oldResults(CK, ["Pflanzen brauchen Licht.", "x"]));
    assert.equal(cf.calls.length, 1); assert.equal(cf.calls[0].model, GEMMA); assert.equal(mock.state.requests[0].kind, "check");
    assert.deepEqual(mock.state.requests[0].chat_template_kwargs, { enable_thinking: false }); assert.equal(mock.state.requests[0].max_completion_tokens, 400);
    assert.deepEqual(Object.keys(cf.calls[0].opts).sort(), ["returnRawResponse", "signal"]);
    assert.ok(r.queries <= 18, "D1-Abfragen: " + r.queries);
    const qFb = r.queries;
    assert.equal(usageRow().requests, 2); assert.ok(usageRow().neurons > 0);
    r = await call("GET", "/api/teacher/ai", { auth, env: CFENV });
    assert.equal(r.json.usage.requests, 2); assert.equal(r.json.usage.limit, 10000); assert.equal(r.json.quotaUntil, null);
    // je Eintrag: Anfragen, Token und geschätzte Neurons des Kontos, zurückgesetzt um 0:00 UTC; keine Reserve
    const cu = r.json.consumption.main, nextMid = (() => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); })();
    assert.deepEqual({ p: cu.provider, req: cu.requests, lim: cu.limits, nl: cu.neuronLimit, n: cu.neurons, reset: cu.resetAt, day: cu.day },
      { p: "cloudflare", req: 2, lim: "neurons", nl: 10000, n: r.json.usage.neurons, reset: nextMid, day: new Date().toISOString().slice(0, 10) });
    assert.ok(cu.tokens > 0); assert.equal(cu.rate, undefined); assert.equal(r.json.consumption.reserve, null);
    assert.deepEqual(r.json.consumption.cloudflare, cu);   // Workers AI auch unter seinem festen Schlüssel (Kontingent des Kontos)
    // Ausführlichere Hinweise über das Binding: eigener System-Prompt, Ausgabegrenze 700, D1-Abfragen wie bei der Prüfung
    cf.calls = []; mock.reset();
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Pflanzen brauchen Licht.", "x"], recipients: ["cloudflare"], v: 2, mode: "hint", only: [1], hint: { ok: [true, false, false] } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.hint, expectedHint([true, false, false]));
    assert.equal(cf.calls.length, 1); assert.equal(mock.state.requests[0].kind, "hint"); assert.equal(mock.state.requests[0].max_completion_tokens, 700);
    assert.ok(r.queries <= 18, "D1-Abfragen: " + r.queries);
    console.log("# D1-Abfragen bei Erfolg im ersten Versuch (Workers AI): Prüfung " + qFb + ", Hinweise " + r.queries);
    assert.equal(usageRow().requests, 3);
    // Vor dem 20.11.2026 gespeicherte Einstellungen nennen noch Qwen3-30B (abgeschaltet) – in den Ausweichmodellen und, falls dort
    // eingetragen, als Modell: nie gefragt, die Vorgabe antwortet
    const savedAi = settingsRow("ai"), QWEN = "@cf/qwen/qwen3-30b-a3b-fp8";
    d1.db.prepare("UPDATE settings SET value=? WHERE key='ai'").run(JSON.stringify({ ...savedAi, model: QWEN, fallbacks: [GEMMA, "@cf/zai-org/glm-4.7-flash", QWEN] }));
    cf.calls = []; mock.reset();
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Pflanzen brauchen Licht.", "x"], recipients: ["cloudflare"] }, ip: "203.0.113.95" });
    assert.equal(r.status, 200, r.text); assert.deepEqual(cf.calls.map((x) => x.model), [GEMMA]);
    d1.db.prepare("UPDATE settings SET value=? WHERE key='ai'").run(JSON.stringify(savedAi));
    // Lokal (wrangler dev --local): Binding da, Aufruf scheitert → Feedback 503 ai_not_configured, Test 502 mit Hinweis
    cf.mode = "local";
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""] } });
    assert.equal(r.status, 503); assert.equal(r.json.code, "ai_not_configured");
    r = await call("POST", "/api/teacher/ai/test", { auth, env: CFENV });
    assert.equal(r.status, 502); assert.equal(r.json.aiCode, "CONFIG"); assert.match(r.json.error, /lokalen Entwicklung/);
    cf.mode = "ok";
    // Eine Reserve im selben Cloudflare-Konto bringt nichts: abgelehnt – in beiden Reihenfolgen
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { reserve: { provider: "cloudflare", model: "" } } });
    assert.equal(r.status, 400); assert.match(r.json.error, /selben Cloudflare-Konto/);
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-y-5678", reserve: { provider: "cloudflare", model: "" } } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.reserve.ready, true);
    r = await call("GET", "/api/sheet/" + c, { env: CFENV });
    assert.deepEqual(r.json.sheet.aiRecipients.map((x) => x.id), [mockId, "cloudflare"]);
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "cloudflare", model: "" } });
    assert.equal(r.status, 400); assert.match(r.json.error, /selben Cloudflare-Konto/);
    assert.equal(settingsRow("ai").provider, "custom");   // unverändert
    // Workers AI zuerst, Reserve custom mit vier Modellen: Tageskontingent (3036) → die Reserve antwortet; danach fragt der
    // Server Workers AI bis 0:00 UTC nicht mehr, und die Reserve bekommt das volle Budget (6 statt 3 Versuche)
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "cloudflare", model: "", reserve: { provider: "custom", model: "mock-extra", baseUrl: mock.url, apiKey: "sk-r-5555" } } });
    assert.equal(r.status, 200, r.text);
    cf.mode = "cf3036"; cf.calls = []; mock.reset();
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""], recipients: ["cloudflare", mockId] }, ip: "203.0.113.90" });
    assert.equal(r.status, 200, r.text); assert.equal(cf.calls.length, 1); assert.equal(mock.state.requests.length, 1);
    assert.equal(lockRow().until, nextUtcMidnight());
    r = await call("GET", "/api/teacher/ai", { auth, env: CFENV });
    assert.equal(r.json.quotaUntil, nextUtcMidnight());
    cf.calls = []; mock.reset(); mock.setMode("badjson");
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""], recipients: ["cloudflare", mockId] }, ip: "203.0.113.91" });
    assert.equal(r.status, 502); assert.equal(r.json.aiCode, "BAD_JSON");
    assert.equal(cf.calls.length, 0, "keine Anfrage an Workers AI bis 0:00 UTC");
    assert.deepEqual(mock.state.requests.map((q) => q.model).sort(), ["llama-3.3-70b-versatile", "mock-extra", "openai/gpt-oss-120b", "qwen/qwen3-32b"], "volles Budget: alle vier Modelle (Startmodell zufällig versetzt)");
    mock.setMode("ok"); d1.db.prepare("DELETE FROM ai_skip WHERE provider='custom'").run();
    // Erneutes Speichern hebt die Sperre nicht auf (sie gilt für das Konto); ohne Reserve: 503 ai_quota ohne Retry-After und ohne Zählung
    r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "cloudflare", model: "", reserve: null } });
    assert.equal(r.status, 200); assert.equal(r.json.quotaUntil, nextUtcMidnight()); assert.ok(lockRow());
    const saved = RATE.feedback.max;
    RATE.feedback.max = 1;
    try {
      for (let k = 0; k < 2; k++) {
        r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""] }, ip: "203.0.113.92" });
        assert.equal(r.status, 503); assert.equal(r.json.code, "ai_quota"); assert.equal(r.json.error, "Das KI-Kontingent für heute ist aufgebraucht. Morgen geht es wieder.");
        assert.equal(r.headers.get("retry-after"), null); assert.equal(r.json.retryAfter, undefined);
      }
      assert.equal(cf.calls.length, 0);
      // Ohne Sperre trifft der Aufruf selbst auf 3036: gezählt wird erst, dann erstattet; die Sperre entsteht sofort
      d1.db.prepare("DELETE FROM ai_skip").run();
      r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""] }, ip: "203.0.113.93" });
      assert.equal(r.status, 503); assert.equal(r.json.code, "ai_quota"); assert.equal(cf.calls.length, 1); assert.ok(lockRow());
      const b = await bucketOf("feedback", "203.0.113.93", SECRET);
      assert.equal(d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(b).count, 0, "Zählung erstattet");
    } finally { RATE.feedback.max = saved; }
    // Ein erfolgreicher Verbindungstest (z. B. nach einem Wechsel auf Workers Paid) hebt die Sperre auf
    cf.mode = "ok";
    r = await call("POST", "/api/teacher/ai/test", { auth, env: CFENV });
    assert.equal(r.status, 200, r.text); assert.equal(lockRow(), undefined);
    r = await call("GET", "/api/teacher/ai", { auth, env: CFENV });
    assert.equal(r.json.quotaUntil, null);
    // Der Verbindungstest selbst auf 3036: Sperre sofort (Schüler:innen bekommen dann gleich ai_quota)
    cf.mode = "cf3036";
    r = await call("POST", "/api/teacher/ai/test", { auth, env: CFENV });
    assert.equal(r.status, 502); assert.equal(r.json.aiCode, "DAILY_LIMIT"); assert.match(r.json.error, /Tageskontingent von Workers AI/); assert.ok(lockRow());
    // Unbekannte Ablehnung (400) bei allen Modellen → kein HTTP-Abbruch nach dem ersten Modell, sondern alle Modelle versucht;
    // gesperrt werden sie nur kurz (TTL.soft) – eine einzelne seltsame Anfrage ändert die Modellfolge nicht für einen ganzen Tag
    d1.db.prepare("DELETE FROM ai_skip").run(); cf.mode = "cf400"; cf.calls = [];
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""] }, ip: "203.0.113.94" });
    assert.equal(r.status, 502); assert.equal(r.json.code, "ai_error");
    assert.deepEqual([...new Set(cf.calls.map((x) => x.model))], [GEMMA, "@cf/zai-org/glm-4.7-flash"], "6 Versuche: Gemma dreimal, GLM dreimal");
    assert.equal(cf.calls.length, 6);
    assert.deepEqual(cf.calls.slice(0, 3).map((x) => [!!x.inputs.chat_template_kwargs, !!x.inputs.response_format]), [[true, true], [true, false], [false, false]], "erst ohne JSON-Modus, Denkmodus bleibt aus");
    const locks = d1.db.prepare("SELECT model, until FROM ai_skip WHERE provider='cloudflare' AND model<>'*'").all();
    assert.equal(locks.length, 2); assert.ok(locks.every((x) => x.until - Date.now() <= TTL.soft), JSON.stringify(locks));
    // Aufräumen: alte Verbrauchszeilen (älter als zwei Tage) verschwinden beim gelegentlichen Aufräumen
    d1.db.prepare("INSERT INTO ai_usage(day, provider, requests, neurons) VALUES('2000-01-01','cloudflare',5,10)").run();
    const rnd = Math.random; Math.random = () => 0;
    try { await call("GET", "/api/sheet/" + c, { env: CFENV }); } finally { Math.random = rnd; }
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM ai_usage WHERE day='2000-01-01'").get().n, 0);
    assert.ok(usageRow(), "heutige Zeile bleibt");
    assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
  } finally {
    cf.mode = "ok"; mock.setMode("ok");
    d1.db.prepare("DELETE FROM ai_skip").run();
    await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-again", reserve: null } });
  }
});

test("KI-Einstellungen: Verbrauch heute je KI – erste KI und Reserve getrennt gezählt (Anfragen, Token), Groq mit gemeldeter Tagesgrenze je Modell, sonst nicht abfragbar", async () => {
  const day = new Date().toISOString().slice(0, 10), mockId = "custom:127.0.0.1:" + mock.port;
  const nextMid = (() => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); })();
  d1.db.prepare("DELETE FROM ai_usage").run(); d1.db.prepare("DELETE FROM ai_skip").run();
  try {
    let r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-use-main", reserve: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-use-res" } } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.consumption.main, { provider: "custom", day, requests: 0, tokens: 0, resetAt: nextMid, limits: null });
    assert.deepEqual(r.json.consumption.reserve, { provider: "custom", day, requests: 0, tokens: 0, resetAt: nextMid, limits: null });
    r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Verbrauch", tasks } });
    assert.equal(r.status, 200, r.text); const c = r.json.code;
    await confirmChecklist(c, CK);
    mock.reset();
    r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Pflanzen brauchen Licht.", "x"], recipients: [mockId] }, ip: "203.0.113.97" });
    assert.equal(r.status, 200, r.text); assert.equal(mock.state.requests.length, 1);
    r = await call("POST", "/api/teacher/ai/test?which=reserve", { auth });
    assert.equal(r.status, 200, r.text);
    const rows = Object.fromEntries(d1.db.prepare("SELECT provider, requests, tokens, neurons, req_limits FROM ai_usage WHERE day=?").all(day).map((x) => [x.provider, { ...x }]));
    assert.deepEqual(Object.keys(rows).sort(), ["custom", "custom#r"]);   // die Reserve unter ihrem eigenen Schlüssel
    assert.equal(rows.custom.requests, 1); assert.ok(rows.custom.tokens > 100); assert.equal(rows.custom.neurons, 0); assert.equal(rows.custom.req_limits, null);
    assert.equal(rows["custom#r"].requests, 1); assert.ok(rows["custom#r"].tokens > 0);
    const rnd = Math.random; Math.random = () => 0.5;   // kein 2-%-Aufräumen beim Zählen (sonst gelegentlich 9 statt 4 Abfragen)
    try { r = await call("GET", "/api/teacher/ai", { auth }); } finally { Math.random = rnd; }
    assert.ok(r.queries <= 4, "D1-Abfragen: " + r.queries);   // Anmeldung + ein Batch (Einstellungen, Sperre, Verbrauch)
    assert.deepEqual(r.json.consumption.main, { provider: "custom", day, requests: 1, tokens: rows.custom.tokens, resetAt: nextMid, limits: null });
    assert.deepEqual(r.json.consumption.reserve, { provider: "custom", day, requests: 1, tokens: rows["custom#r"].tokens, resetAt: nextMid, limits: null });
    assert.deepEqual(r.json.usage, { day, requests: 0, neurons: 0, limit: 10000 });   // Workers AI (Form wie bisher) unberührt
    assert.deepEqual(r.json.consumption.cloudflare, { provider: "cloudflare", day, requests: 0, tokens: 0, resetAt: nextMid, limits: "neurons", neurons: 0, neuronLimit: 10000 });
    // Ein zweiter Aufruf addiert; eine von Groq gemeldete Grenze wird je Modell ersetzt (json_patch), Fremdes und Unsinn fallen weg
    const now = Date.now(), lim = (left, at) => ({ limit: 1000, left, resetAt: at + 3600e3, at });
    d1.db.prepare("INSERT INTO ai_usage(day, provider, requests, neurons, tokens, req_limits) VALUES(?, 'groq', 4, 0, 900, ?)")
      .run(day, JSON.stringify({ a: lim(996, now - 5000), b: lim(500, now - 9000), c: lim(10, now - 1000), d: lim(7, now - 20000), kaputt: { limit: "x" } }));
    d1.db.prepare("UPDATE settings SET value=? WHERE key='ai'").run(JSON.stringify({ provider: "groq", model: "", fallbacks: [] }));
    r = await call("GET", "/api/teacher/ai", { auth });
    const g = r.json.consumption.main;
    assert.deepEqual({ p: g.provider, req: g.requests, tok: g.tokens, lim: g.limits }, { p: "groq", req: 4, tok: 900, lim: "requests" });
    assert.deepEqual(g.rate.map((x) => [x.model, x.left]), [["c", 10], ["a", 996], ["b", 500], ["d", 7]]);   // die zuletzt gemeldeten zuerst, Kaputtes weg
    assert.equal(g.neurons, undefined); assert.equal(r.json.consumption.reserve, null);
    // Echte Groq-Antwort (fetch an api.groq.com, Inhalt von der Mock-KI) mit den Headern der Tagesgrenze: der Verbrauch kommt dazu,
    // die Grenze des Modells wird ersetzt (json_patch), die übrigen bleiben
    d1.db.prepare("UPDATE settings SET value=? WHERE key='ai'").run(JSON.stringify({ provider: "groq", model: "", fallbacks: [], apiKeyEnc: await sealSecret("gsk-unit-nur-test", SECRET) }));
    const realFetch = globalThis.fetch, seen = [];
    globalThis.fetch = async (url, init) => {
      if (!String(url).startsWith("https://api.groq.com/")) return realFetch(url, init);
      seen.push(String(url));
      const res = await realFetch(mock.url + "/chat/completions", init);
      return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json",
        "x-ratelimit-limit-requests": "1000", "x-ratelimit-remaining-requests": "499", "x-ratelimit-reset-requests": "12m0s",
        "x-ratelimit-limit-tokens": "8000", "x-ratelimit-remaining-tokens": "5000", "x-ratelimit-reset-tokens": "22.5s" } });
    };
    let t1;
    try {
      t1 = Date.now();
      r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Pflanzen brauchen Licht.", "x"], recipients: ["groq"] }, ip: "203.0.113.98" });
    } finally { globalThis.fetch = realFetch; }
    assert.equal(r.status, 200, r.text); assert.deepEqual(seen, ["https://api.groq.com/openai/v1/chat/completions"]);
    r = await call("GET", "/api/teacher/ai", { auth });
    const g2 = r.json.consumption.main;
    assert.equal(g2.requests, 5); assert.ok(g2.tokens > 1000, String(g2.tokens));
    const used = mock.state.requests.at(-1).model;   // das Startmodell ist absichtlich versetzt (startAt)
    assert.deepEqual(g2.rate.map((x) => [x.model, x.limit, x.left]), [[used, 1000, 499], ["c", 1000, 10], ["a", 1000, 996], ["b", 1000, 500], ["d", 1000, 7]]);
    assert.ok(g2.rate[0].at >= t1 && g2.rate[0].resetAt - g2.rate[0].at === 720000);
    // Höchstens sechs Modelle (so viele fragt ein Aufruf höchstens)
    d1.db.prepare("UPDATE ai_usage SET req_limits=json_patch(req_limits, ?) WHERE provider='groq' AND day=?")
      .run(JSON.stringify({ e: lim(1, now - 30000), f: lim(2, now - 40000), g: lim(3, now - 50000) }), day);
    r = await call("GET", "/api/teacher/ai", { auth });
    assert.deepEqual(r.json.consumption.main.rate.map((x) => x.model), [used, "c", "a", "b", "d", "e"]);
    // Neu gespeichert (anderer Schlüssel, ggf. anderes Konto): die gemeldete Grenze gilt nicht mehr, die eigene Zählung bleibt;
    // eine andere Rolle (Reserve groq#r) wird nicht angefasst
    d1.db.prepare("INSERT INTO ai_usage(day, provider, requests, neurons, tokens, req_limits) VALUES(?, 'groq#r', 1, 0, 50, ?)").run(day, JSON.stringify({ r1: lim(5, now) }));
    globalThis.fetch = async (url, init) => realFetch(String(url).replace("https://api.groq.com/openai/v1", mock.url), init);
    try { r = await call("PUT", "/api/teacher/ai", { auth, body: { provider: "groq", model: "", apiKey: "gsk-unit-neu" } }); }
    finally { globalThis.fetch = realFetch; }
    assert.equal(r.status, 200, r.text);
    assert.deepEqual({ p: r.json.consumption.main.provider, req: r.json.consumption.main.requests, rate: r.json.consumption.main.rate }, { p: "groq", req: 5, rate: [] });
    assert.equal(d1.db.prepare("SELECT req_limits FROM ai_usage WHERE provider='groq#r'").get().req_limits, JSON.stringify({ r1: lim(5, now) }));
    // Ein anderer Tag zählt nicht mit
    d1.db.prepare("UPDATE ai_usage SET day='2000-01-01'").run();
    r = await call("GET", "/api/teacher/ai", { auth });
    assert.deepEqual({ req: r.json.consumption.main.requests, rate: r.json.consumption.main.rate }, { req: 0, rate: [] });
    assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
  } finally {
    d1.db.prepare("DELETE FROM ai_usage").run();
    await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-again", reserve: null } });
  }
});

// D1-Abfragen je KI-Anfrage von Schüler:innen (Prüfung bzw. Hinweise; Anweisungen eines Batches einzeln gezählt, Schema schon angelegt):
// Aufräumen 6 + Blatt (mit Checkliste) und Einstellung ai 2 + Sperren je Eintrag 1 + Zählung 3 + je Versuch ≤ 3 (Warteschlange voll:
// Reservierung + Nachfrage 2; sonst Reservierung + Sperre) + Verbrauch je Eintrag/Sperre 2 (mit Reserve 3) + Erstattung 3 → ohne Reserve
// (6 Versuche) ≤ 35, mit Reserve (6 + 3 Versuche) ≤ 46 – unter der Grenze 50 (hier gehen keine Anfragen raus: kein Verbrauch, ≤ 42).
// Die finale KI-Rückmeldung (bis zum 02.12.2026 zwei Abfragen mehr) gibt es nicht mehr; Hinweise brauchen genauso viele wie eine Prüfung.
test("KI-Feedback: ungünstiger Fall mit Reserve (alle Warteschlangen voll, Aufräumen, Erstattung) bleibt unter der Grenze von 42 D1-Abfragen – Prüfung und Hinweise gleich viele", async () => {
  const cf = mockAIBinding(mock), CFENV = { ...ENV, AI: cf };
  let r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-again", reserve: { provider: "cloudflare", model: "" } } });
  assert.equal(r.status, 200, r.text);
  r = await call("POST", "/api/teacher/sheets", { auth, env: CFENV, body: { title: "D1", tasks } });
  assert.equal(r.status, 200, r.text); const c = r.json.code;
  await confirmChecklist(c, CK);
  const full = d1.db.prepare("INSERT INTO ai_gate(provider,next_at) VALUES(?,?) ON CONFLICT(provider) DO UPDATE SET next_at=excluded.next_at");
  for (const k of ["custom", "cloudflare"]) full.run(k, Date.now() + 120000);   // beide Warteschlangen 2 Minuten voll
  let rh;
  const rnd = Math.random; Math.random = () => 0;   // das gelegentliche Aufräumen läuft mit
  try {
    cf.calls = []; mock.reset();
    r = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""], recipients: ["custom:127.0.0.1:" + mock.port, "cloudflare"] }, ip: "203.0.113.226" });
    rh = await call("POST", "/api/feedback", { env: CFENV, body: { code: c, answers: ["Licht", ""], recipients: ["custom:127.0.0.1:" + mock.port, "cloudflare"],
      v: 2, mode: "hint", only: [1], hint: { ok: [true, false, false] } }, ip: "203.0.113.227" });
  } finally { Math.random = rnd; d1.db.prepare("DELETE FROM ai_gate").run(); }
  assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "ai_busy");
  assert.equal(rh.status, 429, rh.text); assert.equal(rh.json.code, "ai_busy");   // Fehler wie bei der Prüfung
  assert.equal(cf.calls.length, 0); assert.equal(mock.state.requests.length, 0);   // nichts ging an eine KI
  console.log("# D1-Abfragen im ungünstigen Fall mit Reserve: Prüfung " + r.queries + ", Hinweise " + rh.queries);
  assert.ok(r.queries >= 30 && r.queries <= 42, "D1-Abfragen: " + r.queries);
  assert.equal(rh.queries, r.queries, "Hinweise: dieselben Abfragen wie eine Prüfung");
  // gezählt und wieder erstattet (Wartefehler)
  for (const ip of ["203.0.113.226", "203.0.113.227"]) assert.equal(d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(await bucketOf("feedback", ip, SECRET)).count, 0);
  assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
  assert.equal((await call("PUT", "/api/teacher/ai", { auth, body: { reserve: null } })).status, 200);
});

/* ---------- Checkliste (beim Anlegen bestätigt: Grundlage des KI-Feedbacks, in der Lösungs-PDF, über den QR-Code öffentlich) ---------- */
const ckMap = { type: "map", map: "world", items: [{ id: "kaffee", label: "Kaffee", countries: [{ id: "076", name: "Brasilien" }] }] };
const ckCount = (bucketName) => { const row = d1.db.prepare("SELECT count FROM rate_limits WHERE bucket=?").get(bucketName); return row ? row.count : null; };

test("Checkliste: nur mit Anmeldung; die KI schlägt einmal vor (Text-, Tabellen- und Foto-Aufgaben – auch ohne Auftrag; nur Aufgaben, Material, Aufträge, keine Antworten); Bestätigen macht sie öffentlich und zur Grundlage des KI-Feedbacks, nie Entwurf oder Auftrag; force fragt neu und lässt final stehen; Blatt löschen löscht sie", async () => {
  const material = [[{ t: "Lies " }, { t: "hier klicken", h: "https://example.org/quelle" }]];
  const ckTasks = [
    { text: "Erkläre die Photosynthese.", solution: "- Photosynthese braucht Licht\n- Chloroplasten sind beteiligt", material },
    { text: "Deine Meinung?", solution: "" },
    { text: "Fülle aus.", solution: "Weizen. Reis.", answer: { type: "table", columns: ["Produkt", "Land"], rows: 3 } },
    { text: "Ordne zu.", answer: ckMap },
  ];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Analog", tasks: ckTasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, path = "/api/teacher/sheets/" + c + "/checklist";
  const pub = () => call("GET", "/api/sheet/" + c.slice(0, 3).toLowerCase() + "-" + c.slice(3) + "/checklist", { ip: "203.0.113.120" });
  const missBucket = await bucketOf("lookup_miss", "203.0.113.120", SECRET);
  try {
    for (const m of ["GET", "POST", "PUT"]) assert.equal((await call(m, path, { body: m === "PUT" ? { tasks: [] } : undefined })).status, 401, m);
    r = await call("GET", "/api/teacher/sheets/K7QM4X/checklist", { auth });
    assert.equal(r.status, 404); assert.equal(r.json.code, "not_found");
    r = await call("GET", path, { auth });
    // aiFeedback: mit der bestätigten Checkliste (noch keine); ckTasks: Aufgaben, die Punkte haben können (nie die Weltkarte)
    assert.deepEqual(r.json, { ok: true, checklist: null, aiFeedback: false, aiReady: true, ckTasks: [1, 2, 3], version: 1 });
    // öffentlich vor dem Speichern: 404 no_checklist – zählt nicht als unbekannter Code (das Blatt gibt es)
    r = await pub();
    assert.equal(r.status, 404); assert.deepEqual([r.json.code, r.json.error], ["no_checklist", "Zu diesem Feibeitsblatt gibt es noch keine Checkliste."]);
    assert.equal(ckCount(missBucket), null);
    // Vorschlag der KI: eine Anfrage zu den Text- und Tabellenaufgaben (1, 2 – ohne Auftrag aus der Aufgabenstellung – und 3), ohne
    // Link-Adresse, mit den Tabellenspalten; nie die Weltkarte
    mock.reset();
    r = await call("POST", path, { auth });   // ohne Body
    assert.equal(r.status, 200, r.text);
    const draft = { v: 1, ai: true, tasks: [{ n: 1, points: expectedChecklist(ckTasks[0].solution) }, { n: 2, points: expectedChecklist(ckTasks[1].text) }, { n: 3, points: expectedChecklist(ckTasks[2].solution) }, { n: 4, points: [] }] };
    assert.deepEqual(draft.tasks.map((t) => t.points), mockDraftPoints(ckTasks));
    assert.deepEqual(r.json, { ok: true, draft, final: null, generated: true });
    assert.deepEqual(draft.tasks[0].points, ["Du beachtest: Photosynthese braucht Licht", "Du beachtest: Chloroplasten sind beteiligt"]);
    assert.deepEqual(draft.tasks[1].points, ["Du beachtest: Deine Meinung?"]);
    assert.deepEqual(draft.tasks[2].points, ["Du beachtest: Weizen", "Du beachtest: Reis"]);
    assert.equal(mock.state.requests.length, 1);
    const q = mock.state.requests[0], prompt = q.messages.map((m) => m.content).join("\n");
    assert.equal(q.kind, "checklist"); assert.equal(q.messages[0].content, CHECKLIST_SYSTEM); assert.equal(q.temperature, 0.2); assert.deepEqual(q.response_format, { type: "json_object" });
    assert.ok(prompt.includes("(Nummern: 1, 2, 3):\n\n### Aufgabe 1\n"), prompt);
    assert.ok(prompt.includes("### Aufgabe 2\nAufgabenstellung:\n<<<\nDeine Meinung?\n>>>\nVorschläge der Lehrkraft für die Checkliste: keine – leite die Punkte aus Aufgabenstellung und Material ab."), prompt);
    assert.ok(prompt.includes("Die Antwort ist eine Tabelle mit den Spalten:\n<<<\nProdukt | Land\n>>>"), prompt);
    assert.equal(/Ordne zu|Brasilien|example\.org|Antwort zu Aufgabe|Antworten der Schülerin/.test(prompt), false);
    assert.equal(q.messages[1].content.includes("Lerngruppe"), false, "ohne Jahrgangsstufe keine Zeile zur Lerngruppe");
    // „einmal“: ein zweiter Aufruf ohne force (z. B. nach Neuladen der Seite) fragt die KI nicht noch einmal
    r = await call("POST", path, { auth, body: {} });
    assert.deepEqual(r.json, { ok: true, draft, final: null, generated: false });
    assert.equal(mock.state.requests.length, 1);
    r = await call("GET", path, { auth });
    assert.deepEqual(r.json.checklist.draft, draft); assert.equal(r.json.checklist.final, null); assert.equal(typeof r.json.checklist.updatedAt, "number");
    assert.equal((await pub()).json.code, "no_checklist", "der Entwurf ist nicht öffentlich");
    // Speichern: ungültig → 400, nichts gespeichert
    r = await call("PUT", path, { auth, body: { ai: true, tasks: [{ n: 1, points: Array.from({ length: 9 }, (_, i) => "Punkt " + i) }] } });
    assert.equal(r.status, 400); assert.equal(r.json.error, "Aufgabe 1: höchstens 8 Punkte.");
    r = await call("PUT", path, { auth, body: { ai: true, tasks: [{ n: 3, points: ["x".repeat(161)] }] } });
    assert.equal(r.status, 400); assert.equal(r.json.error, "Aufgabe 3: Ein Punkt ist zu lang (höchstens 160 Zeichen).");
    r = await call("PUT", path, { auth, body: { ai: true, tasks: [{ n: 5, points: ["x"] }] } });
    assert.equal(r.status, 400); assert.equal(r.json.error, "Die Checkliste hat ein ungültiges Format.");
    r = await call("PUT", path, { auth, raw: "[]" }); assert.equal(r.status, 400);
    assert.equal(d1.db.prepare("SELECT final FROM sheet_checklists WHERE sheet_code=?").get(c).final, null);
    // gültig: einen Punkt geändert, einen ergänzt (Doppelte entfallen), zur Weltkarte selbst einen eingetragen; Reihenfolge egal
    const final = { v: 1, ai: true, tasks: [
      { n: 1, points: ["Du nennst Licht als Energiequelle.", "Du beachtest: Chloroplasten sind beteiligt", "Du nennst Sauerstoff."] },
      { n: 2, points: [] }, { n: 3, points: draft.tasks[2].points }, { n: 4, points: ["Du ordnest Kaffee zu."] }] };
    r = await call("PUT", path, { auth, body: { ai: true, tasks: [final.tasks[3], { n: 1, points: [...final.tasks[0].points, " du nennst  sauerstoff. "] }, final.tasks[2]] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.final, final); assert.equal(typeof r.json.updatedAt, "number");
    r = await call("GET", path, { auth });
    assert.deepEqual(r.json.checklist, { draft: null, final, updatedAt: r.json.checklist.updatedAt });
    assert.equal(r.json.aiFeedback, true);   // jetzt mit Punkten zu Text und Tabelle
    assert.deepEqual((await call("GET", "/api/sheet/" + c)).json.sheet.aiTasks, [1, 3]);   // Aufgabe 2 ohne Punkte, die Weltkarte nie
    // öffentlich: nur die gespeicherte Checkliste mit Titel und reinem Aufgabentext – nie Vorschläge für die Checkliste oder Entwurf
    r = await pub();
    assert.equal(r.status, 200, r.text); assert.equal(r.headers.get("cache-control"), "no-store");
    assert.deepEqual(r.json, { ok: true, code: c, title: "Analog", ai: true, tasks: ckTasks.map((t, i) => ({ n: i + 1, text: t.text, points: final.tasks[i].points })) });
    assert.equal(/solution|draft|Photosynthese braucht Licht|Brasilien|example\.org/.test(r.text), false);
    // force: die KI schlägt neu vor (neuer Entwurf), die gespeicherte Checkliste bleibt öffentlich, bis wieder gespeichert wird
    mock.reset();
    r = await call("POST", path, { auth, body: { force: true } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, draft, final, generated: true });
    assert.equal(mock.state.requests.length, 1);
    r = await call("GET", path, { auth });
    assert.deepEqual([r.json.checklist.draft, r.json.checklist.final], [draft, final]);
    assert.deepEqual((await pub()).json.tasks[0].points, final.tasks[0].points);
    assert.equal((await call("POST", path, { auth, body: { force: "ja" } })).status, 400);
    // Blatt löschen → Checkliste weg (derselbe Batch); öffentlich danach wie ein unbekannter Code
    assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_checklists WHERE sheet_code=?").get(c).n, 0);
    r = await pub();
    assert.equal(r.status, 404); assert.equal(r.json.code, "not_found"); assert.equal(ckCount(missBucket), 1);
    assert.equal((await call("PUT", path, { auth, body: { tasks: [] } })).status, 404);
    assert.equal((await call("POST", path, { auth })).status, 404);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_checklists WHERE sheet_code=?").get(c).n, 0, "keine verwaiste Zeile");
  } finally { await call("DELETE", "/api/teacher/sheets/" + c, { auth }); }
});

test("Checkliste mit Jahrgangsstufe (grade 1–13, Wunsch der Lehrkraft vom 02.12.2026): im Vorschlag (Lerngruppe im Prompt), im Entwurf und beim Bestätigen gespeichert, force behält sie; ungültig → 400; öffentlich nie", async () => {
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Jahrgang", tasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, path = "/api/teacher/sheets/" + c + "/checklist";
  const userOf = () => mock.state.requests.at(-1).messages[1].content;
  try {
    mock.reset();
    for (const grade of [0, 14, "8", 7.5, -1]) {
      r = await call("POST", path, { auth, body: { grade } });
      assert.equal(r.status, 400, String(grade)); assert.equal(r.json.error, "Bitte wählen Sie eine Jahrgangsstufe zwischen 1 und 13.");
      r = await call("PUT", path, { auth, body: { grade, tasks: [] } });
      assert.equal(r.status, 400, String(grade)); assert.equal(r.json.error, "Bitte wählen Sie eine Jahrgangsstufe zwischen 1 und 13.");
    }
    assert.equal(mock.state.requests.length, 0);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_checklists WHERE sheet_code=?").get(c).n, 0);
    // Vorschlag mit Jahrgangsstufe: Lerngruppe vorn im Prompt, im Entwurf gespeichert
    r = await call("POST", path, { auth, body: { grade: 6 } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.generated, true);
    assert.deepEqual(r.json.draft, { v: 1, ai: true, grade: 6, tasks: mockDraftPoints(tasks).map((points, i) => ({ n: i + 1, points })) });
    assert.ok(userOf().startsWith("Lerngruppe: Klasse 6 (Sekundarstufe I)\n\nAufgaben, Material und Vorschläge der Lehrkraft (Nummern: 1, 2):"), userOf());
    // force ohne Angabe: die gespeicherte Jahrgangsstufe bleibt
    r = await call("POST", path, { auth, body: { force: true } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.draft.grade, 6);
    assert.ok(userOf().startsWith("Lerngruppe: Klasse 6 (Sekundarstufe I)\n\n"));
    // Bestätigen mit einer anderen Jahrgangsstufe: gespeichert, der Entwurf ist weg; danach gilt sie für neue Vorschläge
    r = await call("PUT", path, { auth, body: { ai: true, grade: 11, tasks: [{ n: 1, points: ["Du nennst das Licht."] }] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.final, { v: 1, ai: true, grade: 11, tasks: [{ n: 1, points: ["Du nennst das Licht."] }, { n: 2, points: [] }] });
    r = await call("GET", path, { auth });
    assert.deepEqual([r.json.checklist.draft, r.json.checklist.final.grade], [null, 11]);
    r = await call("POST", path, { auth, body: { force: true } });
    assert.equal(r.json.draft.grade, 11);
    assert.ok(userOf().startsWith("Lerngruppe: Einführungsphase der gymnasialen Oberstufe (Jahrgangsstufe 11)\n\n"), userOf());
    // öffentlich nur die Punkte (keine Jahrgangsstufe); ohne Angabe beim Bestätigen keine
    r = await call("GET", "/api/sheet/" + c + "/checklist");
    assert.equal(r.status, 200, r.text); assert.equal("grade" in r.json, false); assert.equal(/"grade"|Jahrgang/.test(r.text.replace(r.json.title, "")), false);
    r = await call("PUT", path, { auth, body: { ai: false, tasks: [] } });
    assert.equal("grade" in r.json.final, false);
  } finally { await call("DELETE", "/api/teacher/sheets/" + c, { auth }); }
});

test("Checkliste: ohne Text-, Tabellen- oder Foto-Aufgabe leerer Entwurf ohne KI (noAi, mit Jahrgangsstufe); 120 je Stunde und IP – gemeinsam mit dem Lösungsteil –, Erstattung bei Wartefehlern (ai_busy mit retryAfter); kein JSON → 502; ohne KI-Dienst 503", async () => {
  const gap = { type: "gap", mode: "bank", parts: ["Der Himmel ist ", "."], gaps: [{ a: "blau" }], extra: ["rot"] };
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Ohne KI", tasks: [{ text: "Ordne zu.", solution: "verworfen", answer: ckMap }, { text: "Setze ein.", answer: gap }] } });
  const c0 = r.json.code;
  r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Mit KI", tasks } });
  const c1 = r.json.code, p1 = "/api/teacher/sheets/" + c1 + "/checklist";
  const saved = RATE.checklist.max;
  try {
    mock.reset();
    r = await call("GET", "/api/teacher/sheets/" + c0 + "/checklist", { auth });
    assert.deepEqual(r.json, { ok: true, checklist: null, aiFeedback: true, aiReady: true, ckTasks: [], version: 1 });   // KI-Feedback gibt es (Lückentext), Punkte nicht
    const empty = { v: 1, ai: false, tasks: [{ n: 1, points: [] }, { n: 2, points: [] }] };
    r = await call("POST", "/api/teacher/sheets/" + c0 + "/checklist", { auth });
    assert.deepEqual(r.json, { ok: true, draft: empty, final: null, generated: false, noAi: true });
    r = await call("POST", "/api/teacher/sheets/" + c0 + "/checklist", { auth, body: { force: true } });
    assert.deepEqual(r.json, { ok: true, draft: empty, final: null, generated: false, noAi: true });
    r = await call("POST", "/api/teacher/sheets/" + c0 + "/checklist", { auth });
    assert.deepEqual(r.json, { ok: true, draft: empty, final: null, generated: false, noAi: true });
    r = await call("POST", "/api/teacher/sheets/" + c0 + "/checklist", { auth, body: { force: true, grade: 5 } });   // die Jahrgangsstufe wird trotzdem gespeichert
    assert.deepEqual(r.json, { ok: true, draft: { ...empty, grade: 5 }, final: null, generated: false, noAi: true });
    assert.deepEqual((await call("GET", "/api/teacher/sheets/" + c0 + "/checklist", { auth })).json.checklist.draft, { ...empty, grade: 5 });
    assert.equal(mock.state.requests.length, 0, "ohne Text-, Tabellen- oder Foto-Aufgabe keine KI");
    // Rate-Limit je IP: nur Aufrufe, die wirklich zur KI gehen, zählen; Wartefehler werden erstattet
    RATE.checklist.max = 1;
    const ip = "203.0.113.130", b = await bucketOf("checklist", ip, SECRET);
    mock.setMode("429soft");
    r = await call("POST", p1, { auth, ip });
    assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "ai_busy"); assert.ok(r.json.retryAfter >= 5 && r.json.retryAfter <= 60, "retryAfter " + r.json.retryAfter);
    assert.equal(r.headers.get("retry-after"), String(r.json.retryAfter)); assert.equal(r.json.aiCode, "RATE_LIMIT");
    assert.match(r.json.error, /Rate-Limit/);   // ausführliche Meldung für die Lehrkraft (wie beim Verbindungstest)
    assert.equal(ckCount(b), 0, "Wartefehler: Zählung erstattet");
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_checklists WHERE sheet_code=?").get(c1).n, 0, "ohne Vorschlag kein Entwurf");
    mock.setMode("ok"); d1.db.prepare("DELETE FROM ai_skip").run();
    r = await call("POST", p1, { auth, ip });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.generated, true); assert.equal(ckCount(b), 1);
    const limitMsg = /^Gerade wurden sehr viele Vorschläge \(Checkliste, Lösungsteil\) bei der KI angefragt\. Bitte versuchen Sie es in etwa \d+ Minuten erneut – Sie können alles auch selbst eintragen\.$/;
    r = await call("POST", p1, { auth, ip, body: { force: true } });
    assert.equal(r.status, 429); assert.equal(r.json.code, "rate_limited"); assert.match(r.json.error, limitMsg);
    r = await call("POST", "/api/teacher/sheets/" + c1 + "/solution", { auth, ip });   // der Vorschlag des Lösungsteils zählt mit
    assert.equal(r.status, 429); assert.equal(r.json.code, "rate_limited"); assert.match(r.json.error, limitMsg);
    assert.equal(mock.state.requests.filter((x) => x.kind === "solution").length, 0);
    r = await call("POST", p1, { auth, ip });   // ohne force: keine KI, kein Zählen
    assert.equal(r.status, 200); assert.equal(r.json.generated, false);
    RATE.checklist.max = saved;
    // kein brauchbares JSON → 502 ai_error; der bisherige Entwurf bleibt
    mock.setMode("badjson");
    r = await call("POST", p1, { auth, body: { force: true } });
    assert.equal(r.status, 502); assert.equal(r.json.code, "ai_error"); assert.equal(r.json.aiCode, "BAD_JSON");
    mock.setMode("ok"); d1.db.prepare("DELETE FROM ai_skip").run();
    assert.deepEqual((await call("GET", p1, { auth })).json.checklist.draft.tasks[0].points, expectedChecklist(tasks[0].solution));
    // ohne nutzbaren KI-Dienst: aiReady false, Vorschlag 503 ai_not_configured (Meldung für die Lehrkraft)
    const aiRow = d1.db.prepare("SELECT value FROM settings WHERE key='ai'").get().value;
    d1.db.prepare("DELETE FROM settings WHERE key='ai'").run();
    try {
      r = await call("GET", p1, { auth });
      assert.deepEqual([r.json.aiReady, r.json.aiFeedback], [false, false]);   // aiFeedback: erst mit bestätigter Checkliste
      r = await call("POST", p1, { auth, body: { force: true } });
      assert.equal(r.status, 503); assert.equal(r.json.code, "ai_not_configured"); assert.match(r.json.error, /^Es ist kein KI-Dienst eingerichtet.*KI-Einstellungen/);
    } finally { d1.db.prepare("INSERT INTO settings(key,value) VALUES('ai',?)").run(aiRow); }
  } finally {
    RATE.checklist.max = saved; mock.setMode("ok"); d1.db.prepare("DELETE FROM ai_skip").run();
    await call("DELETE", "/api/teacher/sheets/" + c0, { auth }); await call("DELETE", "/api/teacher/sheets/" + c1, { auth });
  }
});

test("Checkliste über Workers AI: Ausgabegrenze 400 + 250 je Aufgabe, Verbrauch gezählt; lokal → 503 ai_not_configured mit Hinweis; unbekannte Ablehnung → 502; Tageskontingent → 503 ai_quota mit Sperre bis 0:00 UTC, danach ohne Anfrage und ohne Zählung", async () => {
  const cf = mockAIBinding(mock), CFENV = { ...ENV, AI: cf };
  let r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "cloudflare", model: "", reserve: null } });
  assert.equal(r.status, 200, r.text);
  r = await call("POST", "/api/teacher/sheets", { auth, env: CFENV, body: { title: "CF-Checkliste", tasks } });
  const c = r.json.code, path = "/api/teacher/sheets/" + c + "/checklist";
  const lockRow = () => d1.db.prepare("SELECT until FROM ai_skip WHERE provider='cloudflare' AND model='*'").get();
  d1.db.prepare("DELETE FROM ai_skip").run(); d1.db.prepare("DELETE FROM ai_usage").run();
  try {
    assert.equal((await call("GET", path, { auth, env: CFENV })).json.aiReady, true);
    assert.equal((await call("GET", path, { auth, env: ENV })).json.aiReady, false);   // ohne Binding nicht nutzbar
    cf.calls = []; mock.reset();
    r = await call("POST", path, { auth, env: CFENV });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.generated, true);
    assert.deepEqual(r.json.draft.tasks.map((t) => t.points), mockDraftPoints(tasks));
    assert.equal(cf.calls.length, 1); assert.equal(mock.state.requests[0].max_completion_tokens, 900);   // zwei Textaufgaben (auch ohne Auftrag): 400 + 2 · 250
    assert.deepEqual(mock.state.requests[0].chat_template_kwargs, { enable_thinking: false });
    assert.deepEqual(Object.keys(cf.calls[0].opts).sort(), ["returnRawResponse", "signal"]);
    assert.equal(d1.db.prepare("SELECT requests FROM ai_usage WHERE provider='cloudflare'").get().requests, 1);
    cf.mode = "local";
    r = await call("POST", path, { auth, env: CFENV, body: { force: true } });
    assert.equal(r.status, 503); assert.equal(r.json.code, "ai_not_configured"); assert.equal(r.json.aiCode, "CONFIG"); assert.match(r.json.error, /lokalen Entwicklung/);
    cf.mode = "cf400"; cf.calls = [];
    r = await call("POST", path, { auth, env: CFENV, body: { force: true } });
    assert.equal(r.status, 502); assert.equal(r.json.code, "ai_error"); assert.equal(cf.calls.length, 6);
    d1.db.prepare("DELETE FROM ai_skip").run();
    cf.mode = "cf3036"; cf.calls = [];
    const b = await bucketOf("checklist", "203.0.113.140", SECRET), b2 = await bucketOf("checklist", "203.0.113.141", SECRET);
    r = await call("POST", path, { auth, env: CFENV, body: { force: true }, ip: "203.0.113.140" });
    assert.equal(r.status, 503); assert.equal(r.json.code, "ai_quota"); assert.equal(r.json.aiCode, "DAILY_LIMIT"); assert.equal(r.headers.get("retry-after"), null);
    assert.match(r.json.error, /^Das kostenlose Tageskontingent von Cloudflare Workers AI ist aufgebraucht/);
    assert.equal(cf.calls.length, 1); assert.equal(lockRow().until, nextUtcMidnight()); assert.equal(ckCount(b), 0, "Zählung erstattet");
    r = await call("POST", path, { auth, env: CFENV, body: { force: true }, ip: "203.0.113.141" });
    assert.equal(r.status, 503); assert.equal(r.json.code, "ai_quota"); assert.equal(cf.calls.length, 1, "Sperre: keine Anfrage an Workers AI");
    assert.equal(ckCount(b2), null, "nicht gezählt");
    assert.deepEqual((await call("GET", path, { auth, env: CFENV })).json.checklist.draft.tasks[0].points, expectedChecklist(tasks[0].solution), "der Entwurf bleibt");
  } finally {
    cf.mode = "ok"; d1.db.prepare("DELETE FROM ai_skip").run();
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    await call("PUT", "/api/teacher/ai", { auth, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-again", reserve: null } });
  }
});

test("Checkliste und Lösungsteil: ungünstiger Fall mit Reserve (alle Warteschlangen voll, Aufräumen, Erstattung) bleibt unter der Grenze von 42 D1-Abfragen", async () => {
  const cf = mockAIBinding(mock), CFENV = { ...ENV, AI: cf };
  let r = await call("PUT", "/api/teacher/ai", { auth, env: CFENV, body: { provider: "custom", model: "", baseUrl: mock.url, apiKey: "sk-unit-again", reserve: { provider: "cloudflare", model: "" } } });
  assert.equal(r.status, 200, r.text);
  r = await call("POST", "/api/teacher/sheets", { auth, env: CFENV, body: { title: "D1-Checkliste", tasks } });
  const c = r.json.code;
  const full = d1.db.prepare("INSERT INTO ai_gate(provider,next_at) VALUES(?,?) ON CONFLICT(provider) DO UPDATE SET next_at=excluded.next_at");
  for (const k of ["custom", "cloudflare"]) full.run(k, Date.now() + 120000);
  let rs;
  const rnd = Math.random; Math.random = () => 0;   // das gelegentliche Aufräumen läuft mit
  try {
    cf.calls = []; mock.reset();
    r = await call("POST", "/api/teacher/sheets/" + c + "/checklist", { auth, env: CFENV, ip: "203.0.113.150" });
    rs = await call("POST", "/api/teacher/sheets/" + c + "/solution", { auth, env: CFENV, ip: "203.0.113.151" });
  } finally { Math.random = rnd; d1.db.prepare("DELETE FROM ai_gate").run(); }
  assert.equal(r.status, 429, r.text); assert.equal(r.json.code, "ai_busy");
  assert.equal(rs.status, 429, rs.text); assert.equal(rs.json.code, "ai_busy");
  assert.equal(cf.calls.length, 0); assert.equal(mock.state.requests.length, 0);
  console.log("# D1-Abfragen im ungünstigen Fall mit Reserve: Vorschlag der Checkliste " + r.queries + ", des Lösungsteils " + rs.queries);
  assert.ok(r.queries >= 25 && r.queries <= 42, "D1-Abfragen: " + r.queries);
  assert.ok(rs.queries >= 25 && rs.queries <= 42, "D1-Abfragen: " + rs.queries);
  assert.equal((await call("DELETE", "/api/teacher/sheets/" + c, { auth })).status, 200);
  assert.equal((await call("PUT", "/api/teacher/ai", { auth, body: { reserve: null } })).status, 200);
});

/* ---------- Löschfrist und Angaben für den Datenschutzhinweis (verantwortlich ist der Betreiber, keine Schulangaben mehr) ---------- */
const DAY = 864e5;
// so hat eine ältere Seite Angaben einer Schule mitgeschickt bzw. eine ältere Version sie gespeichert (frei erfunden)
const OLD_SCHOOL = { name: "Musterschule Wiesbaden", address: "Musterstraße 1, 65185 Wiesbaden", dpo: "Datenschutz am Schulamt, ds@example.org",
  url: "https://example.org/datenschutz", legalBasis: "Art. 6 Abs. 1 Buchst. e DSGVO", authority: "HBDI, Postfach 3163, 65021 Wiesbaden" };
async function submitAt(c, ago, stage = "final") {   // Abgabe bzw. Erstversuch, danach per D1 zurückdatiert
  const envelope = await makeEnvelope(T.publicKey, { v: 1, sheetCode: c, person: { vorname: "Ann", nachname: "Al", geburtsdatum: "--03-03", klasse: "5a" }, answers: [{ first: "a", final: "b" }] });
  const r = await call("POST", "/api/submit", { body: stage === "first" ? { code: c, envelope, stage, attempt: crypto.getRandomValues(new Uint8Array(8)).reduce((s, b) => s + b.toString(16).padStart(2, "0"), "") } : { code: c, envelope }, ip: "198.51.100.230" });
  assert.equal(r.status, 200, r.text);
  d1.db.prepare("UPDATE submissions SET received_at=? WHERE id=?").run(Date.now() - ago, r.json.id);
  return r.json.id;
}
const idsOf = (c) => d1.db.prepare("SELECT id FROM submissions WHERE sheet_code=? ORDER BY id").all(c).map((x) => x.id);

// Das gelegentliche Aufräumen (2 % der Anfragen) löschte sonst zurückdatierte Einträge nach der gespeicherten Frist, bevor der Test sie zählt
const noRandomCleanup = () => { const rnd = Math.random; Math.random = () => 0.5; return () => { Math.random = rnd; }; };

test("privacy: GET/PUT nur mit Anmeldung; olderThan je Frist; Kürzen löscht sofort (Batch); school wird ignoriert; öffentlich nur die Frist, ohne zusätzliche D1-Abfrage", async () => {
  const restoreRandom = noRandomCleanup();
  const saved = d1.db.prepare("SELECT value FROM settings WHERE key='privacy'").get();
  const c = (await call("POST", "/api/teacher/sheets", { auth, body: { title: "DS", tasks } })).json.code;
  try {
    for (const m of ["GET", "PUT"]) assert.equal((await call(m, "/api/teacher/privacy", { body: m === "PUT" ? { retentionDays: 7 } : undefined })).status, 401);
    const recent = await submitAt(c, 2 * DAY), mid = await submitAt(c, 20 * DAY, "first"), old = await submitAt(c, 100 * DAY);
    let r = await call("GET", "/api/teacher/privacy", { auth });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.defaults, { retentionDays: 30, options: [7, 14, 30, 60, 90, 180, 365], min: 7, max: 365 });
    assert.deepEqual(Object.keys(r.json.olderThan), ["7", "14", "30", "60", "90", "180", "365"]);
    assert.equal(r.json.olderThan["14"] - r.json.olderThan["30"], 1);   // der Erstversuch von vor 20 Tagen
    assert.ok(r.json.olderThan["90"] >= 1 && r.json.olderThan["180"] === 0);
    assert.ok(Array.isArray(r.json.aiRecipients));
    assert.equal("complete" in r.json, false);   // keine Schulangaben mehr, die fehlen könnten
    // ungültig → 400, nichts gespeichert, nichts gelöscht
    r = await call("PUT", "/api/teacher/privacy", { auth, body: { retentionDays: 3 } });
    assert.equal(r.status, 400); assert.equal(r.json.error, "Bitte wählen Sie eine Löschfrist zwischen 7 und 365 Tagen.");
    assert.deepEqual(idsOf(c), [recent, mid, old]);
    // ohne Bestätigung (confirmDelete fehlt bzw. zu klein): 409 mit der aktuellen Zahl, nichts gespeichert, nichts gelöscht
    const before = d1.db.prepare("SELECT value FROM settings WHERE key='privacy'").get();
    r = await call("PUT", "/api/teacher/privacy", { auth, body: { retentionDays: 14 } });
    assert.equal(r.status, 409, r.text); assert.equal(r.json.code, "confirm_delete");
    const would = r.json.wouldDelete;
    assert.ok(would >= 2); assert.equal(r.json.olderThan["14"], would);
    assert.match(r.json.error, /mehr, als Sie bestätigt haben\. Es wurde nichts gespeichert und nichts gelöscht\./);
    r = await call("PUT", "/api/teacher/privacy", { auth, body: { retentionDays: 14, confirmDelete: would - 1 } });
    assert.equal(r.status, 409);
    assert.deepEqual(d1.db.prepare("SELECT value FROM settings WHERE key='privacy'").get(), before);
    assert.deepEqual(idsOf(c), [recent, mid, old]);
    // bestätigt: gespeichert und im selben Batch gelöscht – Erstversuch (20 Tage) und Abgabe (100 Tage), die von vor 2 Tagen bleibt.
    // Eine ältere, noch gecachte Seite schickt Schulangaben mit: kein Fehler, aber nichts davon gespeichert
    r = await call("PUT", "/api/teacher/privacy", { auth, body: { school: OLD_SCHOOL, retentionDays: 14, confirmDelete: would, extra: "weg" } });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.json.deleted >= 2); assert.equal(r.json.olderThan["14"], 0);
    assert.deepEqual(r.json.privacy, { retentionDays: 14, auto: false }); assert.equal("complete" in r.json, false);
    assert.deepEqual(idsOf(c), [recent]);
    const st = settingsRow("privacy");
    assert.deepEqual(Object.keys(st).sort(), ["retentionDays", "updatedAt", "v"]);   // kein auto mehr, keine Schule, kein fremdes Feld
    assert.equal(st.retentionDays, 14);
    r = await call("GET", "/api/teacher/privacy", { auth });
    assert.deepEqual(r.json.privacy, { retentionDays: 14, auto: false });
    // öffentlich: nur die Frist, nichts Internes; dieselbe Zahl D1-Abfragen wie vorher (ein IN statt zwei Zeilen)
    const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen zählen
    try { r = await call("GET", "/api/sheet/" + c); } finally { Math.random = rnd; }
    assert.deepEqual(r.json.sheet.privacy, { retentionDays: 14 });
    assert.equal(r.queries, 4);   // Blatt, Einstellungen (teacher, ai, privacy), Bilder, Dateien
    assert.equal(/solution|Chloroplasten/.test(r.text), false);
    // eine von Hand verdorbene Zeile: keine Frist, kein Fehler
    d1.db.prepare("UPDATE settings SET value='kaputt{' WHERE key='privacy'").run();
    r = await call("GET", "/api/sheet/" + c);
    assert.equal(r.status, 200); assert.equal(r.json.sheet.privacy, null);
    assert.equal((await call("GET", "/api/teacher/sheets", { auth })).status, 200);
  } finally {
    d1.db.prepare("UPDATE settings SET value=? WHERE key='privacy'").run(saved.value);
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    restoreRandom();
  }
});

test("GET /api/privacy (Seite „Impressum & Datenschutz“): öffentlich, nur Frist und nutzbare KI-Empfänger wie bei /api/sheet, nie Schulangaben oder Geheimnisse", async () => {
  const restoreRandom = noRandomCleanup();
  const saved = d1.db.prepare("SELECT value FROM settings WHERE key='privacy'").get();
  const c = (await call("POST", "/api/teacher/sheets", { auth, body: { title: "Impressum", tasks } })).json.code;
  try {
    d1.db.prepare("UPDATE settings SET value=? WHERE key='privacy'").run(JSON.stringify({ v: 1, school: OLD_SCHOOL, retentionDays: 60, updatedAt: 9, auto: true }));
    const before = d1.db.prepare("SELECT COUNT(*) AS n FROM rate_limits").get().n;
    let r = await call("GET", "/api/privacy", { ip: "198.51.100.240" });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.headers.get("cache-control"), "no-store"); assert.equal(r.headers.get("access-control-allow-origin"), "*");
    const sheet = (await call("GET", "/api/sheet/" + c)).json.sheet;
    assert.deepEqual(r.json, { ok: true, retentionDays: 60, aiRecipients: sheet.aiRecipients || [] });
    assert.ok(r.json.aiRecipients.length >= 1);   // der gespeicherte erste Anbieter (Mock) – dieselben Einträge wie im Hinweis eines Blattes
    assert.equal(r.queries, 1);   // eine Abfrage (Einstellungen ai und privacy), ohne das gelegentliche Aufräumen
    assert.equal(/Musterschule|school|dpo|apiKey|keyHint|SECRET|updatedAt|auto|authHash|publicKey/.test(r.text), false, r.text);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM rate_limits").get().n, before, "kein Rate-Limit, kein lookup_miss");
    // ohne gültige Frist bzw. ohne Zeile: null (keine automatische Löschung)
    d1.db.prepare("UPDATE settings SET value='kaputt{' WHERE key='privacy'").run();
    assert.equal((await call("GET", "/api/privacy")).json.retentionDays, null);
    d1.db.prepare("DELETE FROM settings WHERE key='privacy'").run();
    assert.equal((await call("GET", "/api/privacy")).json.retentionDays, null);
    for (const m of ["POST", "PUT", "DELETE"]) assert.equal((await call(m, "/api/privacy", { body: {} })).status, 405);
  } finally {
    d1.db.prepare("INSERT INTO settings(key,value) VALUES('privacy',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(saved.value);
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    restoreRandom();
  }
});

test("Aufräumen beim Öffnen der Übersicht: abgelaufene Einträge zählen nicht mehr, abgelaufene Zähler und Sperren verschwinden; scheitert das Löschen, lädt die Übersicht trotzdem", async () => {
  const restoreRandom = noRandomCleanup();
  const saved = d1.db.prepare("SELECT value FROM settings WHERE key='privacy'").get();
  const c = (await call("POST", "/api/teacher/sheets", { auth, body: { title: "Übersicht", tasks } })).json.code;
  try {
    await call("PUT", "/api/teacher/privacy", { auth, body: { retentionDays: 7 } });
    await submitAt(c, 1 * DAY); const oldId = await submitAt(c, 9 * DAY); await submitAt(c, 8 * DAY, "first");
    d1.failIf = (sql) => sql.startsWith("DELETE FROM submissions WHERE received_at");
    let r;
    try { r = await call("GET", "/api/teacher/sheets", { auth }); } finally { d1.failIf = null; }
    assert.equal(r.status, 200, r.text);
    let row = r.json.sheets.find((x) => x.code === c);
    assert.deepEqual([row.submissionCount, row.firstCount], [2, 1]);   // nichts gelöscht, Übersicht trotzdem da
    const now = Date.now();
    d1.db.prepare("INSERT OR REPLACE INTO rate_limits(bucket,count,reset_at) VALUES('list:alt',1,?),('list:neu',1,?)").run(now - 1000, now + 600e3);
    d1.db.prepare("INSERT OR REPLACE INTO ai_skip(provider,model,until,reason) VALUES('list','alt',?, 'x'),('list','neu',?, 'x')").run(now - 1000, now + 600e3);
    const rnd = Math.random; Math.random = () => 0.5;   // ohne das gelegentliche Aufräumen: das Öffnen der Übersicht räumt selbst auf
    try { r = await call("GET", "/api/teacher/sheets", { auth }); } finally { Math.random = rnd; }
    row = r.json.sheets.find((x) => x.code === c);
    assert.deepEqual([row.submissionCount, row.firstCount], [1, 0]);
    assert.equal(idsOf(c).includes(oldId), false);
    // früher gespeicherte Schulangaben: das Öffnen der Übersicht entfernt sie, die Frist bleibt
    d1.db.prepare("UPDATE settings SET value=? WHERE key='privacy'").run(JSON.stringify({ v: 1, school: OLD_SCHOOL, retentionDays: 7, updatedAt: 3 }));
    Math.random = () => 0.5;
    try { r = await call("GET", "/api/teacher/sheets", { auth }); } finally { Math.random = rnd; }
    assert.equal(r.status, 200);
    assert.deepEqual(settingsRow("privacy"), { v: 1, retentionDays: 7, updatedAt: 3 });
    assert.deepEqual(d1.db.prepare("SELECT bucket FROM rate_limits WHERE bucket LIKE 'list:%'").all().map((x) => x.bucket), ["list:neu"]);
    assert.deepEqual(d1.db.prepare("SELECT model FROM ai_skip WHERE provider='list'").all().map((x) => x.model), ["neu"]);
    d1.db.prepare("DELETE FROM rate_limits WHERE bucket LIKE 'list:%'").run(); d1.db.prepare("DELETE FROM ai_skip WHERE provider='list'").run();
  } finally {
    d1.db.prepare("UPDATE settings SET value=? WHERE key='privacy'").run(saved.value);
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    restoreRandom();
  }
});

test("scheduled (Cron 17 2 * * *): Löschfrist und Aufräumen in einem Batch auf der gemeinsamen D1; frische Datenbank: Schema, nichts gelöscht", async () => {
  const saved = d1.db.prepare("SELECT value FROM settings WHERE key='privacy'").get();
  const c = (await call("POST", "/api/teacher/sheets", { auth, body: { title: "Cron", tasks } })).json.code;
  try {
    await call("PUT", "/api/teacher/privacy", { auth, body: { retentionDays: 30 } });
    d1.db.prepare("UPDATE settings SET value=json_set(value,'$.school',json(?)) WHERE key='privacy'").run(JSON.stringify(OLD_SCHOOL));   // wie von einer älteren Version gespeichert
    const keep = await submitAt(c, 29 * DAY), gone = await submitAt(c, 31 * DAY);
    const now = Date.now();
    d1.db.prepare("INSERT OR REPLACE INTO rate_limits(bucket,count,reset_at) VALUES('cron:alt',1,?),('cron:neu',1,?)").run(now - 1000, now + 600e3);
    d1.db.prepare("INSERT OR REPLACE INTO ai_skip(provider,model,until,reason) VALUES('cron','alt',?, 'x'),('cron','neu',?, 'x')").run(now - 1000, now + 600e3);
    d1.queries = 0;
    await worker.scheduled({ cron: "17 2 * * *", scheduledTime: now }, ENV, { waitUntil() {} });
    assert.ok(d1.queries <= 8, "D1-Abfragen: " + d1.queries);   // Schema steht schon: ein Batch mit sieben Anweisungen (dazu liegen gebliebene Teile eines Live-Bearbeitens)
    assert.deepEqual(idsOf(c), [keep]); assert.notEqual(keep, gone);
    assert.equal(settingsRow("privacy").school, undefined); assert.equal(settingsRow("privacy").retentionDays, 30);   // Schulangaben weg, Frist bleibt
    assert.deepEqual(d1.db.prepare("SELECT bucket FROM rate_limits WHERE bucket LIKE 'cron:%'").all().map((x) => x.bucket), ["cron:neu"]);
    assert.deepEqual(d1.db.prepare("SELECT model FROM ai_skip WHERE provider='cron'").all().map((x) => x.model), ["neu"]);
    // scheduledTime zählt (lokal: /cdn-cgi/local/scheduled?time=…): zwei Tage später ist auch die 29 Tage alte Abgabe fällig
    await worker.scheduled({ cron: "17 2 * * *", scheduledTime: now + 2 * DAY }, ENV, {});
    assert.deepEqual(idsOf(c), []);
    // frisch importiertes Modul (eigenes schemaReady) auf einer neuen D1: legt das Schema an, ohne Frist wird nichts gelöscht
    const fresh = (await import("../../worker/index.js?scheduled")).default, d2 = makeD1();
    await fresh.scheduled({ scheduledTime: now }, { DB: d2 }, {});
    assert.ok(d2.db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_submissions_received'").get());
    assert.ok(d2.queries <= 50, "D1-Abfragen frisch: " + d2.queries);
  } finally {
    d1.db.prepare("UPDATE settings SET value=? WHERE key='privacy'").run(saved.value);
    d1.db.prepare("DELETE FROM rate_limits WHERE bucket LIKE 'cron:%'").run(); d1.db.prepare("DELETE FROM ai_skip WHERE provider='cron'").run();
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
  }
});

test("Zurücksetzen des Zugangs (Passwort vergessen): eine gespeicherte Frist bleibt; ohne Frist und mit Blättern wird keine Vorgabe angelegt", async () => {
  const teacher = d1.db.prepare("SELECT value FROM settings WHERE key='teacher'").get().value;
  const privacy = d1.db.prepare("SELECT value FROM settings WHERE key='privacy'").get().value;
  const setup = () => call("POST", "/api/teacher/setup", { body: { doorCode: "1104", authKey: auth, kdf: T.kdf, publicKey: T.publicKey, encPrivateKey: T.encPrivateKey } });
  try {
    d1.db.prepare("UPDATE settings SET value=? WHERE key='privacy'").run(JSON.stringify({ v: 1, retentionDays: 90, updatedAt: 1 }));
    d1.db.prepare("DELETE FROM settings WHERE key='teacher'").run();
    assert.equal((await setup()).status, 200);
    assert.equal(settingsRow("privacy").retentionDays, 90); assert.equal(settingsRow("privacy").auto, undefined);
    d1.db.prepare("DELETE FROM settings WHERE key IN ('teacher','privacy')").run();
    assert.ok(d1.db.prepare("SELECT COUNT(*) AS n FROM sheets").get().n > 0);   // bestehende Installation mit Blättern
    assert.equal((await setup()).status, 200);
    assert.equal(settingsRow("privacy"), null, "keine automatische Löschung ohne Entscheidung der Lehrkraft");
    assert.equal((await setup()).status, 409);   // schon eingerichtet: nichts geändert
    assert.equal(settingsRow("privacy"), null);
  } finally {
    d1.db.prepare("INSERT INTO settings(key,value) VALUES('teacher',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(teacher);
    d1.db.prepare("INSERT INTO settings(key,value) VALUES('privacy',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(privacy);
  }
});

test("einzelne Einträge löschen (Löschwunsch einer Person): nur die genannten ids dieses Blattes; Grenzen; ohne Body alle", async () => {
  const c = (await call("POST", "/api/teacher/sheets", { auth, body: { title: "Einzeln", tasks } })).json.code;
  const other = (await call("POST", "/api/teacher/sheets", { auth, body: { title: "Anderes", tasks } })).json.code;
  try {
    const a = await submitAt(c, 0), b = await submitAt(c, 0, "first"), keep = await submitAt(c, 0), foreign = await submitAt(other, 0);
    const del = (code, body, opts = {}) => call("DELETE", "/api/teacher/sheets/" + code + "/submissions", { auth, body, ...opts });
    assert.equal((await call("DELETE", "/api/teacher/sheets/" + c + "/submissions", { body: { ids: [a] } })).status, 401);
    // ungültig → 400, nichts gelöscht (ein Body ohne gültige ids löscht nie alles)
    for (const body of [{}, { ids: [] }, { ids: Array.from({ length: 51 }, (_, i) => i + 1) }, { ids: [0] }, { ids: [-1] }, { ids: [1.5] }, { ids: ["1"] }, { ids: [a, null] }, { ids: a }]) {
      const r = await del(c, body);
      assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.json.code, "bad_request");
      assert.equal(r.json.error, "Bitte geben Sie 1 bis 50 Einträge zum Löschen an.");
    }
    let r = await del(c, undefined, { raw: "[1]" });
    assert.equal(r.status, 400); assert.equal(r.json.code, "bad_json");
    assert.deepEqual(idsOf(c), [a, b, keep]);
    // die Abgabe und der Erstversuch derselben Person (doppelt genannt) – dazu eine id eines anderen Blattes: die bleibt
    r = await del(c, { ids: [a, b, b, foreign] });
    assert.equal(r.status, 200, r.text); assert.deepEqual(r.json, { ok: true, deleted: 2 });
    assert.deepEqual(idsOf(c), [keep]); assert.deepEqual(idsOf(other), [foreign]);
    r = await del(c, { ids: [a] });   // schon gelöscht
    assert.deepEqual(r.json, { ok: true, deleted: 0 });
    r = await del("K7QM4X", { ids: [keep] });   // unbekanntes Blatt
    assert.equal(r.status, 404); assert.deepEqual(idsOf(c), [keep]);
    r = await del(c, { ids: Array.from({ length: 50 }, (_, i) => keep + i) });   // 50 ids gehen (gebunden)
    assert.deepEqual(r.json, { ok: true, deleted: 1 });
    // ohne Body wie bisher: alle Einträge des Blattes
    await submitAt(c, 0); await submitAt(c, 0, "first");
    r = await del(c);
    assert.deepEqual(r.json, { ok: true, deleted: 2 });
    assert.deepEqual(idsOf(c), []); assert.deepEqual(idsOf(other), [foreign]);
  } finally {
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
    await call("DELETE", "/api/teacher/sheets/" + other, { auth });
  }
});

test("Live-Bearbeiten: Sperre mit Lebenszeichen (fremde Bearbeitung 409, abgelaufene oder mit force übernehmbar), winzige öffentliche Abfrage des Stands, KI-Feedback und Abgabe gesperrt bzw. mit altem Stand abgelehnt; Veröffentlichen ordnet Bilder, PDF-Dateien, Checkliste und Lösungsteil nach den Kennungen neu und verlangt bei neuen und geänderten Aufgaben neue Bestätigung", async (t) => {
  const realRandom = Math.random; Math.random = () => 0.5;   // ohne das 2-%-Aufräumen
  t.after(() => { Math.random = realRandom; });
  const eTasks = [{ text: "Erkläre A.", solution: "- Licht" }, { text: "Erkläre B.", solution: "- Wasser" }, { text: "Erkläre C." }];
  let r = await call("POST", "/api/teacher/sheets", { auth, body: { title: "Live ändern", tasks: eTasks } });
  assert.equal(r.status, 200, r.text);
  const c = r.json.code, ip = "203.0.113.190", rec = ["custom:127.0.0.1:" + mock.port];
  const T1 = "a".repeat(32), T2 = "b".repeat(32);
  const edit = (body, method = "POST") => call(method, "/api/teacher/sheets/" + c + "/edit", { auth, body });
  const ver = () => call("GET", "/api/sheet/" + c + "/v", { ip });
  const publish = (body) => call("PUT", "/api/teacher/sheets/" + c, { auth, body });
  const png = makePng(4, 4).toString("base64");
  try {
    await confirmChecklist(c, [["Du nennst das Licht."], ["Du nennst das Wasser."], ["Du nennst die Sonne."]], { ai: false, grade: 8 });
    r = await call("PUT", "/api/teacher/sheets/" + c + "/solution", { auth, body: { ai: false, tasks: [{ n: 1, text: "Licht." }, { n: 2, text: "Wasser." }, { n: 3, text: "Sonne." }], sachlage: "", terms: [] } });
    assert.equal(r.status, 200, r.text);
    r = await call("POST", "/api/teacher/sheets/" + c + "/images", { auth, body: { id: "00000000000000e1", task: 1, mode: "thumb", data: png } });
    assert.equal(r.status, 200, r.text);
    // Stand: öffentlich, winzig, ohne Inhalte; unbekannter Code 404
    r = await ver();
    assert.deepEqual(r.json, { ok: true, v: 1, editing: false }); assert.equal(r.queries, 1);
    assert.equal((await call("GET", "/api/sheet/ZZZ999/v", { ip })).status, 404);
    r = await call("GET", "/api/sheet/" + c, { ip });
    assert.deepEqual([r.json.sheet.version, r.json.sheet.tids, r.json.sheet.editing], [1, ["n1", "n2", "n3"], false]);
    // Bearbeitung beginnen: nur angemeldet, Kennung 32 Hex
    assert.equal((await call("POST", "/api/teacher/sheets/" + c + "/edit", { body: { token: T1 } })).status, 401);
    assert.equal((await edit({ token: "zz" })).status, 400);
    r = await edit({ token: T1 });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.version, 1); assert.ok(r.json.until > Date.now());
    assert.deepEqual((await ver()).json, { ok: true, v: 1, editing: true });
    // während der Bearbeitung: kein KI-Feedback, keine Abgabe (nichts gezählt); ein Erstversuch geht weiter
    r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Licht", "", ""], recipients: rec, only: [1], v: 2, sv: 1 }, ip });
    assert.deepEqual([r.status, r.json.code, r.json.error], [409, "sheet_editing", "Deine Lehrkraft ändert gerade dieses Feibeitsblatt. KI-Feedback und Abgeben gehen erst wieder, wenn sie damit fertig ist – du kannst so lange weiterschreiben."]);
    const env = (stage) => makeEnvelope(T.publicKey, { v: 1, stage, sheetCode: c, person: { vorname: "Le", nachname: "Be", geburtsdatum: "--05-05", klasse: "8a" }, answers: [{ first: "a", final: stage === "first" ? null : "b" }, { first: "", final: "" }, { first: "", final: "" }] });
    r = await call("POST", "/api/submit", { body: { code: c, envelope: await env("final"), attempt: "1111222233334444", sv: 1 }, ip });
    assert.deepEqual([r.status, r.json.code], [409, "sheet_editing"]);
    r = await call("POST", "/api/submit", { body: { code: c, envelope: await env("first"), stage: "first", attempt: "1111222233334444" }, ip });
    assert.equal(r.status, 200, r.text);
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE sheet_code=? AND stage='final'").get(c).n, 0);
    // eine zweite Bearbeitung (anderes Fenster): 409 edit_busy; Lebenszeichen der ersten verlängert; abgelaufen bzw. mit force übernehmbar
    r = await edit({ token: T2 });
    assert.deepEqual([r.status, r.json.code], [409, "edit_busy"]); assert.ok(r.json.until > Date.now());
    assert.equal((await edit({ token: T1 })).status, 200);
    // Bild während der Bearbeitung (task 0): nur mit der eigenen Kennung
    r = await call("POST", "/api/teacher/sheets/" + c + "/images", { auth, body: { id: "00000000000000e2", task: 0, mode: "inline", data: png, edit: T2 } });
    assert.deepEqual([r.status, r.json.code], [409, "edit_lost"]);
    r = await call("POST", "/api/teacher/sheets/" + c + "/images", { auth, body: { id: "00000000000000e2", task: 0, mode: "inline", data: png, edit: T1 } });
    assert.equal(r.status, 200, r.text);
    assert.equal(d1.db.prepare("SELECT task FROM sheet_images WHERE id='00000000000000e2'").get().task, 0);
    r = await call("GET", "/api/sheet/" + c, { ip });   // noch nicht veröffentlicht: unsichtbar
    assert.deepEqual(r.json.sheet.tasks.map((x) => x.images.map((i) => i.id)), [["00000000000000e1"], [], []]);
    // Veröffentlichen: Aufgabe C nach vorn, A geändert (mit dem neuen Bild), B gelöscht, neue Aufgabe D hinten
    const pub = { token: T1, version: 1, title: "Live geändert", tasks: [
      { tid: "n3", text: "Erkläre C." },
      { tid: "n1", text: "Erkläre A genauer.", solution: "- Licht", images: ["00000000000000e2", "00000000000000e1"] },
      { tid: "zzz", text: "Erkläre D." }] };
    assert.equal((await publish({ ...pub, token: T2 })).json.code, "edit_lost");
    assert.equal((await publish({ ...pub, version: 2 })).json.code, "edit_changed");
    r = await publish({ ...pub, tasks: [{ ...pub.tasks[0], images: ["00000000000000ff"] }, pub.tasks[1], pub.tasks[2]] });
    assert.deepEqual([r.status, r.json.code], [400, "media_missing"]);
    r = await publish(pub);
    assert.equal(r.status, 200, r.text);
    const tidD = r.json.tids[2];
    assert.match(tidD, /^t[0-9a-f]{8}$/);
    assert.deepEqual({ ...r.json, tids: null }, { ok: true, version: 2, title: "Live geändert", taskCount: 3, tids: null, added: [3], changed: [2], removed: [2],
      ckStale: [2, 3], solStale: [2, 3], videoCount: 0, boxCount: 0 });
    assert.deepEqual((await ver()).json, { ok: true, v: 2, editing: false });
    // ein altes Fenster (Lebenszeichen bzw. wieder übernehmen mit dem alten Stand) belegt das Blatt nach dem Veröffentlichen nie wieder
    for (const b of [{ token: T2, version: 1 }, { token: T2, version: 1, force: true }]) {
      r = await edit(b);
      assert.deepEqual([r.status, r.json.code, r.json.v], [409, "edit_changed", 2]);
    }
    assert.deepEqual((await ver()).json, { ok: true, v: 2, editing: false });
    assert.equal((await edit({ token: T2, version: 0 })).status, 400);
    assert.equal((await edit({ token: T2, version: "2" })).status, 400);
    r = await call("GET", "/api/sheet/" + c, { ip });
    assert.deepEqual(r.json.sheet.tasks.map((x) => x.text), ["Erkläre C.", "Erkläre A genauer.", "Erkläre D."]);
    assert.deepEqual(r.json.sheet.tasks.map((x) => x.images.map((i) => i.id)), [[], ["00000000000000e2", "00000000000000e1"], []]);
    assert.deepEqual([r.json.sheet.version, r.json.sheet.tids], [2, ["n3", "n1", tidD]]);
    assert.deepEqual(r.json.sheet.aiTasks, [1]);   // nur C hat eine gültige Checkliste: A ist neu zu bestätigen, D hat keine
    // Checkliste und Lösungsteil folgen den Aufgaben; neue und geänderte gelten erst nach dem Bestätigen
    r = await call("GET", "/api/teacher/sheets/" + c + "/checklist", { auth });
    assert.deepEqual(r.json.checklist.final.tasks.map((x) => x.points), [["Du nennst die Sonne."], ["Du nennst das Licht."], []]);
    assert.deepEqual([r.json.checklist.final.stale, r.json.version], [[2, 3], 2]);
    r = await call("GET", "/api/teacher/sheets/" + c + "/solution", { auth });
    assert.deepEqual(r.json.solution.final.tasks.map((x) => x.text), ["Sonne.", "Licht.", ""]);
    assert.deepEqual(r.json.solution.final.stale, [2, 3]);
    r = await call("GET", "/api/teacher/sheets", { auth });
    const li = r.json.sheets.find((x) => x.code === c);
    assert.deepEqual([li.ckOpen, li.editing], [2, false]);
    // Bestätigen mit altem Stand → 409; mit dem neuen gilt alles wieder
    r = await call("PUT", "/api/teacher/sheets/" + c + "/checklist", { auth, body: { ai: false, sheetVersion: 1, tasks: [{ n: 1, points: ["x"] }] } });
    assert.deepEqual([r.status, r.json.code], [409, "edit_changed"]);
    await confirmChecklist(c, [["Du nennst die Sonne."], ["Du nennst das Licht genauer."], ["Du nennst D."]], { sheetVersion: 2 });
    r = await call("GET", "/api/teacher/sheets/" + c + "/checklist", { auth });
    assert.equal(r.json.checklist.final.stale, undefined);
    // KI-Feedback und Abgabe: alter Stand bzw. ältere Seite ohne Stand → 409 sheet_changed (nichts gezählt); mit dem neuen Stand geht es
    for (const sv of [1, undefined]) {
      r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Sonne", "", ""], recipients: rec, only: [1], v: 2, sv }, ip });
      assert.deepEqual([r.status, r.json.code, r.json.v], [409, "sheet_changed", 2]);
    }
    r = await call("POST", "/api/feedback", { body: { code: c, answers: ["Die Sonne", "", ""], recipients: rec, only: [1], v: 2, sv: 2 }, ip });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.results[0].kind, "list");
    r = await call("POST", "/api/submit", { body: { code: c, envelope: await env("final"), attempt: "1111222233334444", sv: 1 }, ip });
    assert.deepEqual([r.status, r.json.code], [409, "sheet_changed"]);
    r = await call("POST", "/api/submit", { body: { code: c, envelope: await env("final"), attempt: "1111222233334444", sv: 2 }, ip });
    assert.equal(r.status, 200, r.text);
    // Abbrechen: gibt frei, löscht nur ungenutzte Uploads der eigenen Bearbeitung
    assert.equal((await edit({ token: T2 })).status, 200);
    r = await call("POST", "/api/teacher/sheets/" + c + "/images", { auth, body: { id: "00000000000000e3", task: 0, mode: "thumb", data: png, edit: T2 } });
    assert.equal(r.status, 200, r.text);
    r = await edit({ token: T1 }, "DELETE"); assert.deepEqual(r.json, { ok: true, released: false });
    r = await edit({ token: T2 }, "DELETE"); assert.deepEqual(r.json, { ok: true, released: true });
    assert.equal(d1.db.prepare("SELECT COUNT(*) AS n FROM sheet_images WHERE id='00000000000000e3'").get().n, 0);
    assert.deepEqual(d1.db.prepare("SELECT id FROM sheet_images WHERE sheet_code=? ORDER BY task, pos").all(c).map((x) => x.id), ["00000000000000e2", "00000000000000e1"]);
    // abgelaufene Sperre: eine neue Bearbeitung übernimmt sie (und räumt nie veröffentlichte Uploads der alten ab); force übernimmt eine laufende
    assert.equal((await edit({ token: T1 })).status, 200);
    d1.db.prepare("UPDATE sheets SET edit_until=? WHERE code=?").run(Date.now() - 1, c);
    assert.deepEqual((await ver()).json.editing, false);
    assert.equal((await edit({ token: T2 })).status, 200);
    assert.equal((await edit({ token: T1 })).json.code, "edit_busy");
    assert.equal((await edit({ token: T1, version: 2 })).json.code, "edit_busy");   // derselbe Stand, aber belegt: kein edit_changed
    assert.equal((await edit({ token: T1, force: true, version: 2 })).status, 200);
    assert.equal((await edit({ token: T1, version: 2 })).status, 200);   // Lebenszeichen mit dem Stand
    assert.equal((await publish({ ...pub, token: T2, version: 2 })).json.code, "edit_lost");
  } finally {
    await call("DELETE", "/api/teacher/sheets/" + c, { auth });
  }
});

test("password change keeps key pair; delete flow", async () => {
  const kdf = { salt: b64(crypto.getRandomValues(new Uint8Array(16))), iterations: 100000 };
  const k2 = await deriveTeacherKeys("Ganz neues Passwort!", kdf);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k2.encKey, T.pkcs8);
  let r = await call("POST", "/api/teacher/password", { auth, body: { newAuthKey: k2.authKey, kdf, encPrivateKey: { iv: b64(iv), ct: b64(ct) } } });
  assert.deepEqual(r.json, { ok: true });
  assert.equal((await call("GET", "/api/teacher/sheets", { auth })).status, 401);
  auth = k2.authKey;
  r = await call("POST", "/api/teacher/login", { auth });
  assert.equal(r.json.publicKey, T.publicKey);
  r = await call("DELETE", "/api/teacher/sheets/" + code + "/submissions", { auth });
  assert.deepEqual(r.json, { ok: true, deleted: 1 });
  r = await call("DELETE", "/api/teacher/sheets/" + code, { auth });
  assert.equal(r.json.ok, true);
  assert.equal((await call("GET", "/api/sheet/" + code)).status, 404);
});

test("unexpected errors → 500 without internals; D1 daily limit → 503", async () => {
  d1.fail = "D1_ERROR: no such table: geheim_intern";
  let r = await call("GET", "/api/sheet/K7QM4X");
  assert.equal(r.status, 500); assert.equal(r.json.code, "server_error"); assert.equal(r.text.includes("geheim"), false);
  d1.fail = "D1_ERROR: Your account has exceeded D1's free tier daily row read limit";
  r = await call("GET", "/api/sheet/K7QM4X");
  assert.equal(r.status, 503); assert.equal(r.json.code, "db_limit");
  d1.fail = "D1_ERROR: Exceeded maximum DB size";   // Datenbank voll → eigene Meldung statt „Fehler auf dem Server“
  r = await call("GET", "/api/sheet/K7QM4X");
  assert.equal(r.status, 503); assert.equal(r.json.code, "db_full");
  d1.fail = null;
  console.log("# höchste Zahl an D1-Abfragen je Request: " + maxQueries + " (" + maxQueriesAt + ")");
});
