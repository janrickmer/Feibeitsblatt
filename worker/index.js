// index.js – Cloudflare Worker für Feibeitsblatt (ES-Modul): API unter /api/*, sonst statische Seite aus ./dist.
// Der Server sieht nie Klartext-Abgaben oder das Lehrkraft-Passwort (Ende-zu-Ende, siehe SPEC §2). Free-Plan:
// nur SHA-256/AES-GCM im Worker – kein PBKDF2, keine RSA-Erzeugung; D1-Abfragen gebündelt (batch).
import {
  normalizeCode, isValidCode, generateCode, sha256Hex, timingSafeEqualStr, decodeAuthKey, importPublicKey,
  validateKdf, validateEncPrivateKey, validateEnvelope, validateSheetInput, validateAnswers, validateOnly, validateAiInput,
  keyHintOf, sealSecret, openSecret, bucketOf, ipKey, rateMessage, RATE, LIMITS, InputError,
  validateImageUpload, imagesForTask, generateImageId, IMAGE_ID_RE, validateSubmitMeta, validateProgressMeta, validateIdList, validateDeleteIds, validateFileUpload, filesForTask, cleanFileName, FILE_ID_RE, FILE_MIME,
  withMapChecks, teacherAnswer, publicAnswer, videosOut, taskBoxes,
  validatePrivacyInput, privacyOut, PURGE_SQL, DROP_SCHOOL_SQL, OLDER_THAN_SQL, RETENTION_OPTIONS, COUNT_OLDER_SQL, SAVE_PRIVACY_SQL, DELETE_OLDER_SQL,
  validateChecklist, checklistOut, escapeOut, REPLACE_WINDOW_MS, validateFeedbackMeta, validateSolutionMeta, validateSolutionPart, solutionOut,
  solutionFilled, isGrade, validateDraftId, validateDraftEnvelope,
  tidsOf, EDIT_TOKEN_RE, validateSheetEdit, remapTaskRecord, taskFingerprint,
} from "./lib.js";
import {
  PROVIDERS, DEFAULT_PROVIDER, AIError, PUBLIC_MSG, callAI, testKey, pickFallbacks, providerLabel,
  buildCheckMessages, normalizeCheck, checkAcceptor, CHECK_SCHEMA_GEMINI, buildHintMessages, normalizeHint, hintAcceptor, HINT_SCHEMA_GEMINI,
  buildSolutionMessages, normalizeSolution, solutionAcceptor, SOLUTION_SCHEMA_GEMINI, checkKind, ckTask, gapPrecheck, gapSolutionWords, NO_SOLUTION_NOTE,
  WIPPE_FIXED, wippePrecheck, gapFilledList,
  TEST_MESSAGES, reserveSlot, skipQuery, skipStatements, gateKey, recipientLabel,
  CF_NO_BINDING, CF_DAILY_NEURONS, utcDay, nextUtcMidnight, recipientTransfer,
  buildChecklistMessages, normalizeChecklist, checklistAcceptor, CHECKLIST_SCHEMA_GEMINI,
} from "./ai.js";
import { LiveRoom, LIVE, ROOM_RE, isLiveValue } from "./live.js";
export { LiveRoom };   // Durable Object der Live-Gruppenarbeit (wrangler.jsonc: durable_objects, migrations)

const MSG = {
  unknownCode: "Zu diesem Code gibt es kein Feibeitsblatt. Bitte prüfe den Code.",
  notFound: "Diese Adresse gibt es nicht.",
  method: "Diese Methode ist hier nicht erlaubt.",
  badJson: "Die Anfrage konnte nicht gelesen werden (ungültiges JSON).",
  tooLarge: "Die Anfrage ist zu groß.",
  imagesFull: "Die Bilder dieses Feibeitsblattes sind zusammen zu groß (höchstens " + Math.round(LIMITS.sheetImageBytes / 1024 / 1024) + " MB).",
  filesFull: "Die PDF-Dateien dieses Feibeitsblattes sind zusammen zu groß (höchstens " + Math.round(LIMITS.sheetFileBytes / 1024 / 1024) + " MB).",
  storageFull: "Der Speicher für Bilder und PDF-Dateien ist voll (höchstens " + Math.round(LIMITS.storageBytes / 1024 / 1024) + " MB für alle Feibeitsblätter zusammen). Bitte löschen Sie Feibeitsblätter, die Sie nicht mehr brauchen – vorher können Sie sie mit „Als PDF-Datei herunterladen“ sichern.",
  dbFull: "Der Speicher der Datenbank ist voll. Die Lehrkraft muss alte Feibeitsblätter löschen, bevor wieder etwas gespeichert werden kann.",
  server: "Auf dem Server ist ein Fehler aufgetreten. Bitte später erneut versuchen.",
  dbLimit: "Die Datenbank hat ihr kostenloses Tageskontingent erreicht. Bitte morgen erneut versuchen.",
  sheetGone: "Dieses Feibeitsblatt gibt es nicht mehr. Bitte laden Sie die Übersicht neu.",
  unauthorized: "Passwort falsch.",
  notSetup: "Es ist noch kein Lehrkraft-Passwort festgelegt.",
  alreadySetup: "Für diese Seite ist bereits ein Lehrkraft-Passwort festgelegt.",
  aiNotConfigured: "Die Lehrkraft hat das KI-Feedback noch nicht eingerichtet.",
  aiNoKey: "Bitte zuerst einen API-Schlüssel speichern.",
  aiNoReserve: "Es ist keine Reserve-KI mit API-Schlüssel gespeichert.",
  aiChanged: "Die Lehrkraft hat die KI-Einstellungen geändert. Die Seite lädt das Feibeitsblatt neu – lies dann bitte den Datenschutzhinweis noch einmal.",
  geminiBilling: "Für Google Gemini bitte bestätigen, dass für diesen Schlüssel ein Abrechnungskonto hinterlegt ist – nur dann gelten im EWR die Bedingungen der bezahlten Dienste (keine Nutzung der Eingaben zur Produktverbesserung).",
  aiKeyLost: "Bitte den API-Schlüssel neu eintragen.",
  aiKeyForNew: "Bitte für den neuen Anbieter bzw. die neue Adresse einen API-Schlüssel eintragen – der gespeicherte Schlüssel wird nie an einen anderen Dienst gesendet.",
  noSecret: "Der Server ist noch nicht vollständig eingerichtet (Secret SETTINGS_SECRET fehlt). Bitte den Workflow „Deploy“ erneut ausführen; erst danach lässt sich ein API-Schlüssel speichern.",
  tooMany: "Für dieses Feibeitsblatt sind bereits sehr viele Abgaben gespeichert. Bitte wende dich an deine Lehrkraft.",
  aiNotSaved: "Noch nicht gespeichert – bitte Anbieter wählen und „Speichern“ klicken.",
  aiKeyless: "Für Cloudflare Workers AI ist kein API-Schlüssel nötig – bitte das Feld leer lassen.",
  aiSameAccount: "Cloudflare Workers AI ist schon der erste Anbieter. Eine Reserve im selben Cloudflare-Konto bringt kein zusätzliches Kontingent – bitte einen anderen Anbieter wählen.",
  aiCfModel: "Bitte eine Modell-ID von Workers AI angeben (beginnt mit „@cf/“) oder das Feld leer lassen.",
  aiMainFirst: "Bitte zuerst den ersten Anbieter speichern – die Reserve-KI springt nur für ihn ein.",
  noChecklist: "Zu diesem Feibeitsblatt gibt es noch keine Checkliste.",
  ckNoAi: "Es ist kein KI-Dienst eingerichtet, der gerade genutzt werden kann. Bitte prüfen Sie die KI-Einstellungen – die Punkte der Checkliste können Sie auch selbst eintragen.",
  solNoAi: "Es ist kein KI-Dienst eingerichtet, der gerade genutzt werden kann. Bitte prüfen Sie die KI-Einstellungen – den Lösungsteil können Sie auch selbst schreiben.",
  // KI-Feedback: die Checkliste wurde zwischen Prüfung und Hinweisen geändert
  checklistChanged: "Deine Lehrkraft hat die Checkliste zu dieser Aufgabe geändert. Lass deine Antwort bitte noch einmal von der KI prüfen.",
  // Lösungen nach der Abgabe (POST /api/solution)
  solutionGone: "Zu deiner Abgabe gibt es keine Lösungen (mehr).",
  solutionExpired: "Die Lösungen gibt es nur in den ersten " + Math.round(REPLACE_WINDOW_MS / 60000) + " Minuten nach der Abgabe.",
  ckQuota: "Das kostenlose Tageskontingent von Cloudflare Workers AI ist aufgebraucht (es gilt für das ganze Cloudflare-Konto). Ab 0:00 Uhr UTC (1:00 Uhr MEZ bzw. 2:00 Uhr MESZ) geht es wieder.",
  // Live-Gruppenarbeit (/api/live/*)
  liveGone: "Zu diesem Zugangswort und Zahlencode gibt es bei diesem Feibeitsblatt keine Gruppenarbeit (mehr). Prüft beides und den Code des Feibeitsblattes.",
  liveTaken: "Dieses Zugangswort mit diesem Zahlencode ist schon vergeben.",
  liveFull: "Zu diesem Feibeitsblatt laufen schon sehr viele Gruppenarbeiten. Bitte sagt eurer Lehrkraft Bescheid.",
  liveOff: "Die Live-Gruppenarbeit ist gerade nicht erreichbar. Bitte versucht es später erneut.",
  liveNoGroup: "Bei diesem Feibeitsblatt gibt es keine Partner- oder Gruppenarbeit.",
  // Online gesicherter Zwischenstand (PUT/POST/DELETE /api/draft)
  draftGone: "Zu diesem Zwischenstand-Code ist kein Zwischenstand gespeichert (mehr). Online gesicherte Zwischenstände werden " + LIMITS.draftDays + " Tage nach dem letzten Sichern gelöscht.",
  draftsFull: "Zu diesem Feibeitsblatt sind schon sehr viele Zwischenstände online gesichert. Deine PDF-Datei enthält deinen Zwischenstand trotzdem – bitte sag deiner Lehrkraft Bescheid.",
  // Eine finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr (ältere, noch geöffnete Seiten fragen sie an); eine Abgabe, zu der die
  // Lösungen schon geholt wurden, ist abgeschlossen
  finalGone: "Eine finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr.",
  finalLocked: "Diese Abgabe ist schon abgeschlossen und lässt sich nicht mehr ändern.",
  // Live-Bearbeiten (Wunsch der Lehrkraft vom 07.12.2026)
  sheetEditing: "Deine Lehrkraft ändert gerade dieses Feibeitsblatt. KI-Feedback und Abgeben gehen erst wieder, wenn sie damit fertig ist – du kannst so lange weiterschreiben.",
  sheetChanged: "Deine Lehrkraft hat dieses Feibeitsblatt geändert. Lade die Seite neu, damit du die neue Fassung siehst – dein Zwischenstand bleibt erhalten.",
  editBusy: "Dieses Feibeitsblatt wird gerade in einem anderen Fenster oder auf einem anderen Gerät bearbeitet.",
  editLost: "Die Bearbeitung ist abgelaufen oder wurde in einem anderen Fenster übernommen – Ihre Änderungen sind nicht veröffentlicht.",
  editChanged: "Das Feibeitsblatt wurde inzwischen in einem anderen Fenster geändert. Bitte laden Sie es neu.",
  mediaMissing: "Ein Bild oder eine PDF-Datei fehlt auf dem Server (vielleicht war die Bearbeitung zu lange unterbrochen). Bitte fügen Sie sie erneut hinzu.",
};

/* ---------- Antworten ---------- */
const API_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Expose-Headers": "Retry-After",
};
const respond = (body, status = 200, extra = {}) => new Response(body, { status, headers: { ...API_HEADERS, ...extra } });
const json = (data, status = 200, extra = {}) => respond(JSON.stringify(data), status, extra);

class HttpError extends Error {
  constructor(status, code, message, extra = {}) { super(message); this.status = status; this.code = code; this.extra = extra; }
}
function fail(status, code, error, extra = {}) {
  const headers = extra.retryAfter ? { "Retry-After": String(extra.retryAfter) } : {};
  return json({ ok: false, error, code, ...extra }, status, headers);
}

/* ---------- Schema (einmal je Isolate, idempotent) ---------- */
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sheets (code TEXT PRIMARY KEY, title TEXT NOT NULL, tasks TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, sheet_code TEXT NOT NULL, received_at INTEGER NOT NULL, envelope TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_submissions_sheet ON submissions(sheet_code)",
  "CREATE TABLE IF NOT EXISTS rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS ai_gate (provider TEXT PRIMARY KEY, next_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS ai_skip (provider TEXT NOT NULL, model TEXT NOT NULL, until INTEGER NOT NULL, reason TEXT, PRIMARY KEY(provider, model))",
  // Bilder zu Aufgaben (Lehrkraft lädt sie beim Anlegen hoch; Schüler:innen holen sie per Code). pos = Reihenfolge je
  // Aufgabe, data = Base64 (Strings statt BLOB: D1 gäbe BLOBs als Zahlen-Array zurück – zu teuer für 10 ms CPU).
  // Spalten vor `data` halten, was Listen brauchen: SQLite liest sonst für jede Zeile den ~700 KB langen Datenteil mit.
  "CREATE TABLE IF NOT EXISTS sheet_images (id TEXT PRIMARY KEY, sheet_code TEXT NOT NULL, task INTEGER NOT NULL, pos INTEGER NOT NULL, mode TEXT NOT NULL, mime TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, bytes INTEGER NOT NULL, created_at INTEGER NOT NULL, alt TEXT NOT NULL DEFAULT '', data TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_sheet_images_sheet ON sheet_images(sheet_code, task, pos)",
  // PDF-Dateien zu Aufgaben: je Teil (n) eine Zeile mit Base64; Teil 0 trägt die Metadaten, `data` ist die letzte Spalte
  "CREATE TABLE IF NOT EXISTS sheet_files (id TEXT NOT NULL, n INTEGER NOT NULL, sheet_code TEXT NOT NULL, task INTEGER NOT NULL, pos INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL, chunks INTEGER NOT NULL, created_at INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(id, n))",
  "CREATE INDEX IF NOT EXISTS idx_sheet_files_sheet ON sheet_files(sheet_code, n, task, pos)",
  // Summen für die gemeinsame Speichergrenze (LIMITS.storageBytes) nur aus dem Index lesen
  "CREATE INDEX IF NOT EXISTS idx_sheet_files_bytes ON sheet_files(n, bytes)",
  "CREATE INDEX IF NOT EXISTS idx_sheet_images_bytes ON sheet_images(bytes)",
  // Verbrauch über Feibeitsblatt je Tag (UTC) und Eintrag (provider = Schlüssel des Eintrags: erster Anbieter bzw. provider#r für die
  // Reserve, Workers AI immer "cloudflare" – das Gratiskontingent (Neurons) gilt für das ganze Cloudflare-Konto): beantwortete
  // Anfragen, Token, geschätzte Neurons (nur Workers AI) und req_limits = JSON je Modell mit der zuletzt gemeldeten Grenze für
  // Anfragen pro Tag (nur Groq). tokens und req_limits kamen später (LATER_COLUMNS) – auch für neue Datenbanken erst dort.
  "CREATE TABLE IF NOT EXISTS ai_usage (day TEXT NOT NULL, provider TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, neurons REAL NOT NULL DEFAULT 0, PRIMARY KEY(day, provider))",
  // Automatische Löschung nach der Frist der Lehrkraft (PURGE_SQL in lib.js) sucht über den Eingangszeitpunkt
  "CREATE INDEX IF NOT EXISTS idx_submissions_received ON submissions(received_at)",
  // Checkliste je Blatt: draft = Vorschlag der KI (noch nicht bestätigt, nie öffentlich), final = von der Lehrkraft bestätigt (Grundlage des
  // KI-Feedbacks, in der Lösungs-PDF, über den QR-Code öffentlich) – beides JSON {v:1, ai, grade?, tasks:[{n, points}]}
  "CREATE TABLE IF NOT EXISTS sheet_checklists (sheet_code TEXT PRIMARY KEY, draft TEXT, final TEXT, updated_at INTEGER NOT NULL)",
  // Lösungsteil der Lösungs-PDF je Blatt (Musterlösungen, Informationen zur Sachlage, Fachbegriffe): draft = Vorschlag der KI, final = von der
  // Lehrkraft bestätigt (Schüler:innen bekommen ihn erst nach ihrer Abgabe, POST /api/solution) – JSON {v:1, ai, tasks:[{n, text}], sachlage, terms}
  "CREATE TABLE IF NOT EXISTS sheet_solutions (sheet_code TEXT PRIMARY KEY, draft TEXT, final TEXT, updated_at INTEGER NOT NULL)",
  // Online gesicherte Zwischenstände (nur auf Klick der Schüler:innen): id = sha256 der vom Browser aus dem Zwischenstand-Code
  // abgeleiteten Kennung (der Code selbst kommt nie an), data = {v:1, iv, ct} – mit einem Schlüssel aus dem Code verschlüsselt, für den
  // Server nicht lesbar. Kein Name, keine Kennung der Bearbeitung. `data` als letzte Spalte (Summen und Aufräumen lesen sie nicht).
  "CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, sheet_code TEXT NOT NULL, saved_at INTEGER NOT NULL, bytes INTEGER NOT NULL, data TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_drafts_sheet ON drafts(sheet_code, bytes)",
  "CREATE INDEX IF NOT EXISTS idx_drafts_saved ON drafts(saved_at)",
  // Live-Gruppenarbeit: Verzeichnis der Räume (Durable Objects) je Blatt – rid = sha256 aus Blatt-Code und der vom Browser aus
  // Zugangswort und Zahlencode abgeleiteten Raum-Kennung. Kein Inhalt, keine Namen: nur damit Zugangswort + Zahlencode je Blatt
  // einmalig sind, die Zahl der Räume begrenzt bleibt und sie mit dem Blatt gelöscht werden können.
  "CREATE TABLE IF NOT EXISTS live_rooms (rid TEXT PRIMARY KEY, sheet_code TEXT NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_live_rooms_sheet ON live_rooms(sheet_code)",
  // Live-Bearbeiten: Bilder und PDF-Dateien, die die Lehrkraft während einer Bearbeitung hochlädt, liegen bis zum Veröffentlichen unter
  // task=0 (für Schüler:innen unsichtbar) – Teil-Indizes zum Aufräumen nie veröffentlichter
  "CREATE INDEX IF NOT EXISTS idx_sheet_images_staged ON sheet_images(created_at) WHERE task=0",
  "CREATE INDEX IF NOT EXISTS idx_sheet_files_staged ON sheet_files(created_at) WHERE task=0",
];
// Belegter Speicher für Bilder und PDF-Dateien aller Blätter (roh, Bytes) – als SQL-Ausdruck für Bedingungen und Listen
const STORAGE_SQL = "((SELECT COALESCE(SUM(bytes),0) FROM sheet_files WHERE n=0)+(SELECT COALESCE(SUM(bytes),0) FROM sheet_images))";
let schemaReady = false;   // kein geteiltes Promise: workerd erlaubt kein I/O über Request-Grenzen hinweg
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  await ensureColumns(db);
  schemaReady = true;
}
// Nachträgliche Spalten: Erstversuche (submissions.stage, .attempt), abgeschlossene Abgaben (submissions.final_at: wann zu dieser Abgabe
// die Lösungen geholt wurden – bis zum 02.12.2026: die finale KI-Rückmeldung geliefert; NULL = noch nicht – danach ersetzt keine neue Abgabe
// derselben Bearbeitung sie mehr; submissions.final_env: die finale KI-Rückmeldung älterer Abgaben, verschlüsselt für die Lehrkraft – NULL =
// keine; neue gibt es nicht mehr), Escape-Room-Blätter (sheets.escape_id,
// .escape_name; NULL = normales Blatt) und der Verbrauch je KI (ai_usage.tokens, .req_limits). ALTER TABLE ist nicht idempotent,
// deshalb vorher nachsehen (alle drei Tabellen in einem Batch). Kommt ein paralleler Isolate zuvor, schlägt das ALTER fehl – dann genügt es, dass die Spalten
// jetzt da sind.
const LATER_COLUMNS = [
  ["submissions", "stage", "ALTER TABLE submissions ADD COLUMN stage TEXT NOT NULL DEFAULT 'final'"],
  ["submissions", "attempt", "ALTER TABLE submissions ADD COLUMN attempt TEXT"],
  ["submissions", "final_at", "ALTER TABLE submissions ADD COLUMN final_at INTEGER"],
  ["submissions", "final_env", "ALTER TABLE submissions ADD COLUMN final_env TEXT"],
  ["sheets", "escape_id", "ALTER TABLE sheets ADD COLUMN escape_id TEXT"],
  ["sheets", "escape_name", "ALTER TABLE sheets ADD COLUMN escape_name TEXT"],
  ["ai_usage", "tokens", "ALTER TABLE ai_usage ADD COLUMN tokens INTEGER NOT NULL DEFAULT 0"],
  ["ai_usage", "req_limits", "ALTER TABLE ai_usage ADD COLUMN req_limits TEXT"],
  // Live-Bearbeiten veröffentlichter Blätter: Stand (jede veröffentlichte Änderung zählt hoch) und die Sperre „wird gerade bearbeitet“
  // (bis wann, von welcher Bearbeitung – eine zufällige Kennung des Blatt-Editors)
  ["sheets", "version", "ALTER TABLE sheets ADD COLUMN version INTEGER NOT NULL DEFAULT 1"],
  ["sheets", "edit_until", "ALTER TABLE sheets ADD COLUMN edit_until INTEGER"],
  ["sheets", "edit_token", "ALTER TABLE sheets ADD COLUMN edit_token TEXT"],
];
export async function ensureColumns(db) {
  const have = async () => {
    const [sub, sh, us] = await db.batch([db.prepare("PRAGMA table_info(submissions)"), db.prepare("PRAGMA table_info(sheets)"),
      db.prepare("PRAGMA table_info(ai_usage)")]);
    const names = (r) => new Set(((r || {}).results || []).map((x) => String(x.name)));
    return { submissions: names(sub), sheets: names(sh), ai_usage: names(us) };
  };
  const missing = (cols) => LATER_COLUMNS.filter(([t, c]) => !cols[t].has(c));
  let todo = missing(await have());
  if (todo.length) {
    try { await db.batch(todo.map(([, , sql]) => db.prepare(sql))); }
    catch (e) { todo = missing(await have()); if (todo.length) throw e; }
  }
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_submissions_attempt ON submissions(sheet_code, attempt)").run();
}

const DRAFT_KEEP_MS = LIMITS.draftDays * 86400e3;
/* Aufräumen: Abgaben und Erstversuche nach der Löschfrist (PURGE_SQL; ohne gespeicherte Frist nichts), früher gespeicherte Angaben
   einer Schule (DROP_SCHOOL_SQL – verantwortlich ist der Betreiber, siehe index.html), abgelaufene Zähler und Sperren,
   Verbrauchszeilen von Workers AI älter als zwei Tage, online gesicherte Zwischenstände 30 Tage nach dem letzten Sichern.
   Täglich per Cron Trigger (scheduled), beim Öffnen der Lehrkräfte-Übersicht
   (routeSheetsList) und gelegentlich bei anderen API-Aufrufen. */
const cleanupStatements = (db, now) => [
  db.prepare(PURGE_SQL).bind(now),
  db.prepare(DROP_SCHOOL_SQL),
  db.prepare("DELETE FROM rate_limits WHERE reset_at<?1").bind(now),
  db.prepare("DELETE FROM ai_skip WHERE until<?1").bind(now),
  db.prepare("DELETE FROM ai_usage WHERE day<?1").bind(utcDay(now - 2 * 86400e3)),
  db.prepare("DELETE FROM drafts WHERE saved_at<?1").bind(now - DRAFT_KEEP_MS),   // online gesicherte Zwischenstände nach 30 Tagen
];
// Bilder und PDF-Dateien einer Bearbeitung, die nie veröffentlicht wurde (task=0, älter als ein Tag, das Blatt wird gerade nicht bearbeitet) –
// im täglichen Zeitplan und beim Öffnen der Übersicht (nicht im gelegentlichen Aufräumen anderer Aufrufe)
const stagedCleanup = (db, now) => ["sheet_images", "sheet_files"].map((tb) =>
  db.prepare("DELETE FROM " + tb + " WHERE task=0 AND created_at<?1 AND sheet_code NOT IN (SELECT code FROM sheets WHERE edit_until>?2)").bind(now - 86400e3, now));

/* ---------- Body lesen (≤ 1 MB) ---------- */
// optional: ein leerer Body ist erlaubt → null (DELETE …/submissions ohne Body = alle Einträge)
async function readJson(request, optional = false) {
  const cl = Number(request.headers.get("content-length"));
  if (cl > LIMITS.bodyBytes) throw new HttpError(413, "too_large", MSG.tooLarge);
  let text = "";
  if (request.body) {
    const reader = request.body.getReader(), chunks = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.byteLength;
      if (n <= LIMITS.bodyBytes) chunks.push(value);
      else if (n > 8 * LIMITS.bodyBytes) { try { await reader.cancel(); } catch {} break; }   // Rest verwerfen, sehr große Bodies abbrechen
    }
    if (n > LIMITS.bodyBytes) throw new HttpError(413, "too_large", MSG.tooLarge);
    const all = new Uint8Array(n); let o = 0;
    for (const c of chunks) { all.set(c, o); o += c.byteLength; }
    text = new TextDecoder().decode(all);
  }
  if (optional && !text.trim()) return null;
  let data;
  try { data = JSON.parse(text); } catch { throw new HttpError(400, "bad_json", MSG.badJson); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "bad_json", MSG.badJson);
  return data;
}

/* ---------- Einstellungen ---------- */
const settingStmt = (db, key) => db.prepare("SELECT value FROM settings WHERE key=?1").bind(key);
function parseSetting(row) {
  if (!row || typeof row.value !== "string") return null;
  try { const v = JSON.parse(row.value); return v && typeof v === "object" ? v : null; } catch { return null; }
}
const firstRow = (res) => (res && res.results && res.results[0]) || null;

// Ein Anbieter-Eintrag aus settings.ai (erster Anbieter oder `reserve`) → nutzbare Konfiguration
// (API-Schlüssel entschlüsselt; nicht entschlüsselbar → „kein Schlüssel“). explicit = von der Lehrkraft gespeichert (sonst
// nur die Vorauswahl DEFAULT_PROVIDER der Oberfläche). Workers AI (keyless): nie ein Schlüssel, dafür das Binding env.AI.
async function aiEntry(env, s) {
  const explicit = !!PROVIDERS[s.provider];
  const provider = explicit ? s.provider : DEFAULT_PROVIDER, keyless = !!PROVIDERS[provider].keyless;
  let apiKey = "", keyError = "";
  if (s.apiKeyEnc && !keyless) { apiKey = (await openSecret(s.apiKeyEnc, env.SETTINGS_SECRET)) || ""; if (!apiKey) keyError = env.SETTINGS_SECRET ? MSG.aiKeyLost : MSG.noSecret; }
  const ai = keyless && env.AI && typeof env.AI.run === "function" ? env.AI : null;
  if (keyless) keyError = !explicit ? MSG.aiNotSaved : ai ? "" : CF_NO_BINDING;
  const fallbacks = Array.isArray(s.fallbacks) ? s.fallbacks.filter((x) => typeof x === "string").slice(0, 10) : [];
  return { provider, model: typeof s.model === "string" ? s.model : "", baseUrl: provider === "custom" && typeof s.baseUrl === "string" ? s.baseUrl : "",
    fallbacks, apiKey, keyError, stored: s, explicit, keyless, ai };
}
// Nutzbar = bekommt Schülertexte: mit entschlüsselbarem Schlüssel bzw. (Workers AI) ausdrücklich gespeichert und Binding da
const usable = (e) => !!e && (e.keyless ? !!(e.explicit && e.ai) : !!e.apiKey);
// Empfänger der Schülertexte in dieser Reihenfolge: erster Anbieter, dann die Reserve – die Reserve nur, wenn der erste nutzbar
// ist (sie springt für ihn ein). Sonst sagt die Lehrkräfte-Übersicht zu Recht „nur ohne KI-Feedback“ (auch bei älteren
// Einstellungen, in denen nur eine Reserve gespeichert ist; neue lehnt routeAiPut ab).
const activeEntries = (ai) => (usable(ai) ? [ai, ai.reserve].filter(usable) : []);
// Schlüssel für ai_gate/ai_skip: die Reserve hat eigene Kontingente → eigener Schlüssel (provider#r); Anbieter mit einem
// Kontingent je Konto (Workers AI) behalten ihren Namen – die Sperre „Tageskontingent aufgebraucht“ gilt für beide Rollen
const entryKey = (provider, reserve) => (reserve && !(PROVIDERS[provider] || {}).accountDaily ? provider + "#r" : provider);
// settings.ai → erster Anbieter (+ `reserve`: zweiter Anbieter, der einspringt, wenn der erste ausgelastet ist, sein
// Tageskontingent erreicht hat oder nicht antwortet – so addieren sich zwei Kontingente)
async function aiConfig(env, row) {
  const s = parseSetting(row) || {};
  const ai = await aiEntry(env, s);
  ai.key = entryKey(ai.provider, false);
  ai.reserve = s.reserve && typeof s.reserve === "object" && PROVIDERS[s.reserve.provider] ? await aiEntry(env, s.reserve) : null;
  if (ai.reserve) ai.reserve.key = entryKey(ai.reserve.provider, true);
  ai.raw = row ? row.value : null;
  return ai;
}
// Kennung eines Eintrags für die Empfängerliste der Schüler:innen (beim eigenen Dienst zählt der Host)
function entryId(e) {
  if (e.provider !== "custom") return e.provider;
  try { return "custom:" + new URL(e.baseUrl).host; } catch { return "custom:" + String(e.baseUrl || ""); }
}
const hasStoredKey = (s) => !!(s && s.apiKeyEnc);
// hasKey = nutzbar (so verstehen es auch ältere, noch gecachte Seiten), ready = dasselbe, saved = von der Lehrkraft gespeichert
function entryView(e) {
  const p = PROVIDERS[e.provider];
  const out = { provider: e.provider, label: p.label, model: e.model, defaultModel: p.defaultModel, baseUrl: e.baseUrl,
    hasKey: usable(e), keyHint: e.apiKey ? keyHintOf(e.apiKey) : "", fallbacks: e.fallbacks, keyless: !!p.keyless, ready: usable(e), saved: !!e.explicit };
  if (e.keyError) out.keyError = e.keyError;
  return out;
}
const aiPublicView = (ai) => ({ ...entryView(ai), reserve: ai.reserve ? entryView(ai.reserve) : null });
const cfgOf = (e, skip = []) => ({ provider: e.provider, apiKey: e.apiKey, ai: e.ai, model: e.model, fallbacks: e.fallbacks, skip, base: e.baseUrl, key: e.key || e.provider });
// Verbrauch über Feibeitsblatt je Tag (UTC) und Eintrag (key = e.key) – ein Upsert je Eintrag und Aufruf, der etwas verbraucht oder eine
// Grenze gemeldet hat (bei KI-Anfragen per waitUntil im selben Batch wie die Sperren). req_limits: json_patch ersetzt je Modell den
// ganzen Eintrag durch den neuesten dieses Aufrufs (die Anzeige nennt den Stand)
const usageStmt = (db, key, cost, now) => {
  const lim = cost.limits && typeof cost.limits === "object" && Object.keys(cost.limits).length ? JSON.stringify(cost.limits) : null;
  return db.prepare(
    "INSERT INTO ai_usage(day,provider,requests,neurons,tokens,req_limits) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(day,provider) DO UPDATE SET " +
    "requests=requests+excluded.requests, neurons=neurons+excluded.neurons, tokens=tokens+excluded.tokens, req_limits=CASE " +
    "WHEN excluded.req_limits IS NULL THEN req_limits WHEN req_limits IS NULL OR NOT json_valid(req_limits) THEN excluded.req_limits " +
    "ELSE json_patch(req_limits, excluded.req_limits) END")
    .bind(utcDay(now), key, cost.requests || 0, Math.round((cost.neurons || 0) * 1000) / 1000, Math.round(cost.tokens || 0), lim);
};
const spent = (cost) => !!cost && (cost.requests > 0 || (!!cost.limits && Object.keys(cost.limits).length > 0));
// Konto-Tageskontingent aufgebraucht: bis 0:00 UTC keine Anfrage mehr an diesen Anbieter (Sperre mit model "*")
const quotaLock = (db, key, until) => skipStatements(db, key, [{ model: "*", reason: "Tageskontingent aufgebraucht", until }], Date.now());

/* ---------- Rate-Limits (festes Zeitfenster, IP nur gehasht) ----------
 * rlHit zählt atomar (Upsert … RETURNING): auch parallele Anfragen kommen nicht am Zähler vorbei. */
const rlHit = (db, bucket, kind, now, weight = 1) => db.prepare(
  "INSERT INTO rate_limits(bucket,count,reset_at) VALUES(?1,?4,?2+?3) ON CONFLICT(bucket) DO UPDATE SET " +
  "count=CASE WHEN reset_at<=?2 THEN ?4 ELSE count+?4 END, reset_at=CASE WHEN reset_at<=?2 THEN ?2+?3 ELSE reset_at END " +
  "RETURNING count, reset_at").bind(bucket, now, RATE[kind].windowMs, weight);
const rlRefund = (db, bucket, now, weight = 1) =>   // Zählung zurücknehmen (z. B. KI nicht erreichbar: nicht die Schuld der Schüler:innen)
  db.prepare("UPDATE rate_limits SET count=MAX(0,count-?3) WHERE bucket=?1 AND reset_at>?2").bind(bucket, now, weight);
function retryAfterOf(row, kind, now) {   // > 0 → über dem Limit (Sekunden bis zum Ende des Fensters)
  if (!row || row.reset_at <= now || row.count <= RATE[kind].max) return 0;
  return Math.max(1, Math.ceil((row.reset_at - now) / 1000));
}
const limited = (kind, retryAfter) => new HttpError(429, "rate_limited", rateMessage(kind, retryAfter), { retryAfter });
const bucket = (c, kind, key = c.ip) => bucketOf(kind, key, c.env.SETTINGS_SECRET || "");
// Fehlversuch zählen; über dem Limit → 429 statt der eigentlichen Fehlermeldung
async function countFailure(c, kind, key) {
  const row = await rlHit(c.db, await bucket(c, kind, key), kind, c.now).first();
  const ra = retryAfterOf(row, kind, c.now);
  if (ra) throw limited(kind, ra);
}
// Mehrere Zähler auf einmal (feedback, submit): alle werden erhöht, der erste über dem Limit sperrt
async function countAll(c, items) {   // items: [{kind, key?, weight?}]
  const buckets = await Promise.all(items.map((it) => bucket(c, it.kind, it.key)));
  const rows = await c.db.batch(items.map((it, i) => rlHit(c.db, buckets[i], it.kind, c.now, it.weight || 1)));
  items.forEach((it, i) => { const ra = retryAfterOf(firstRow(rows[i]), it.kind, c.now); if (ra) throw limited(it.kind, ra); });
  return () => c.waitUntil(c.db.batch(items.map((it, i) => rlRefund(c.db, buckets[i], c.now, it.weight || 1))).catch(() => {}));
}

/* ---------- Lehrkraft-Zugang ---------- */
const doorCodeOf = (env) => String(env.TEACHER_DOOR_CODE || "1104");
// Der richtige Türcode geht immer durch (er ist absichtlich öffentlich); nur falsche Codes zählen und werden gesperrt
async function checkDoor(c, doorCode) {
  const given = typeof doorCode === "string" ? doorCode.trim() : typeof doorCode === "number" ? String(doorCode) : "";
  if (timingSafeEqualStr(given, doorCodeOf(c.env))) return;
  await countFailure(c, "door");
  throw new HttpError(403, "wrong_code", MSG.unknownCode);
}
// Das richtige Passwort geht immer durch (sonst könnte jede:r im Schulnetz die Lehrkraft aussperren);
// falsche Passwörter zählen je IP und insgesamt
async function requireTeacher(c) {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(c.request.headers.get("authorization") || "");
  if (!m) throw new HttpError(401, "unauthorized", MSG.unauthorized);
  const row = await settingStmt(c.db, "teacher").first(), teacher = parseSetting(row);
  if (!teacher || typeof teacher.authHash !== "string") throw new HttpError(409, "not_setup", MSG.notSetup);
  const raw = decodeAuthKey(m[1]);
  const hash = await sha256Hex(raw || new Uint8Array(32));
  if (!raw || !timingSafeEqualStr(hash, teacher.authHash)) {
    const [perIp, all] = await c.db.batch([
      rlHit(c.db, await bucket(c, "auth"), "auth", c.now),
      rlHit(c.db, await bucket(c, "auth_all", "global"), "auth_all", c.now),
    ]);
    const ra = retryAfterOf(firstRow(perIp), "auth", c.now) || retryAfterOf(firstRow(all), "auth_all", c.now);
    if (ra) { await new Promise((r) => setTimeout(r, 2000)); throw limited("auth", ra); }   // Raten bremsen (Wartezeit kostet keine CPU)
    throw new HttpError(401, "unauthorized", MSG.unauthorized);
  }
  return { teacher, raw: row.value };
}

async function routeDoor(c) {
  const body = await readJson(c.request);
  await checkDoor(c, body.doorCode);
  const t = parseSetting(await settingStmt(c.db, "teacher").first());
  return json({ ok: true, setup: !!t, kdf: t ? t.kdf : null });
}

async function routeSetup(c) {
  const body = await readJson(c.request);
  await checkDoor(c, body.doorCode);
  if (await settingStmt(c.db, "teacher").first()) throw new HttpError(409, "already_setup", MSG.alreadySetup);
  const raw = decodeAuthKey(body.authKey);
  if (!raw) throw new InputError("Ungültiger Anmeldeschlüssel.");
  const kdf = validateKdf(body.kdf);
  await importPublicKey(body.publicKey);
  const encPrivateKey = validateEncPrivateKey(body.encPrivateKey);
  const value = JSON.stringify({ authHash: await sha256Hex(raw), kdf, publicKey: body.publicKey, encPrivateKey, createdAt: c.now });
  // Eine Neuinstallation (noch ohne Feibeitsblätter) löscht von Anfang an automatisch nach 30 Tagen (auto = Vorgabe, die Lehrkraft
  // kann sie ändern). Nur wenn dieser Aufruf die Lehrkraft angelegt hat und noch keine Frist gespeichert ist: Beim Zurücksetzen
  // des Zugangs („Passwort vergessen“) bleibt eine gespeicherte Frist, und ohne gespeicherte Frist wird weiter nichts gelöscht.
  const privacy = JSON.stringify({ v: 1, retentionDays: LIMITS.retentionDefault, auto: true, updatedAt: c.now });
  const [r] = await c.db.batch([
    c.db.prepare("INSERT INTO settings(key,value) VALUES('teacher',?1) ON CONFLICT(key) DO NOTHING").bind(value),
    c.db.prepare("INSERT INTO settings(key,value) SELECT 'privacy',?1 WHERE (SELECT value FROM settings WHERE key='teacher')=?2 " +
      "AND NOT EXISTS(SELECT 1 FROM sheets) ON CONFLICT(key) DO NOTHING").bind(privacy, value),
  ]);
  if (!r.meta || !r.meta.changes) throw new HttpError(409, "already_setup", MSG.alreadySetup);
  return json({ ok: true });
}

async function routeLogin(c) {
  const { teacher } = await requireTeacher(c);
  return json({ ok: true, publicKey: teacher.publicKey, encPrivateKey: teacher.encPrivateKey, kdf: teacher.kdf });
}

async function routePassword(c) {
  const { teacher, raw } = await requireTeacher(c);
  const body = await readJson(c.request);
  const key = decodeAuthKey(body.newAuthKey);
  if (!key) throw new InputError("Ungültiger neuer Anmeldeschlüssel.");
  const kdf = validateKdf(body.kdf), encPrivateKey = validateEncPrivateKey(body.encPrivateKey);
  const value = JSON.stringify({ ...teacher, authHash: await sha256Hex(key), kdf, encPrivateKey, updatedAt: c.now });
  const r = await c.db.prepare("UPDATE settings SET value=?1 WHERE key='teacher' AND value=?2").bind(value, raw).run();
  if (!r.meta || !r.meta.changes) throw new HttpError(409, "conflict", "Das Passwort wurde inzwischen geändert. Bitte melden Sie sich neu an.");
  return json({ ok: true });
}

/* ---------- Feibeitsblätter (Lehrkraft) ---------- */
function codeParam(s) {
  let v = s; try { v = decodeURIComponent(s); } catch {}
  return normalizeCode(v);
}
const sheetNotFound = () => new HttpError(404, "not_found", MSG.unknownCode);   // Schüler:innen
const sheetGone = () => new HttpError(404, "not_found", MSG.sheetGone);          // Lehrkraft
function parseTasks(text) {
  try { const t = JSON.parse(text); return Array.isArray(t) ? t : []; } catch { return []; }
}

// Text- und Tabellenaufgaben eines Blattes (s.tasks) ohne Punkt in der bestätigten Checkliste (c.final) bzw. seit dem Bestätigen geändert
// (stale, Live-Bearbeiten) – als SQL-Ausdruck
const CK_OPEN_SQL = "(SELECT COUNT(*) FROM json_each(s.tasks) t WHERE COALESCE(json_extract(t.value,'$.answer.type'),'text') IN ('text','table') " +
  "AND (COALESCE(CASE WHEN json_valid(c.final) THEN json_array_length(c.final,'$.tasks[' || t.key || '].points') END,0)=0 " +
  "OR CASE WHEN json_valid(c.final) THEN EXISTS(SELECT 1 FROM json_each(c.final,'$.stale') x WHERE x.value=t.key+1) ELSE 0 END))";
async function routeSheetsList(c) {
  await requireTeacher(c);
  // Beim Öffnen der Übersicht ganz aufräumen wie der tägliche Zeitplan (falls er fehlt oder scheiterte): Löschfrist, damit die Zahlen
  // stimmen, und abgelaufene Zähler/Sperren (gehashte IP-Adressen nur etwa einen Tag) – getrennt vom Lese-Batch und fehlertolerant:
  // scheitert das Löschen (z. B. Tageslimit geschriebener Zeilen), lädt die Übersicht trotzdem
  await c.db.batch([...cleanupStatements(c.db, c.now), ...stagedCleanup(c.db, c.now)]).catch(() => {});
  // ckOpen: Text- und Tabellenaufgaben ohne bestätigten Punkt der Checkliste – zu ihnen gibt es kein KI-Feedback, bis die Lehrkraft die
  // Checkliste bestätigt (die Übersicht weist darauf hin); solution: ein bestätigter Lösungsteil liegt vor. Beides rechnet D1 (json_each).
  const [list, st] = await c.db.batch([
    c.db.prepare(
      "SELECT s.code, s.title, s.created_at, s.escape_id, s.escape_name, s.edit_until, json_array_length(s.tasks) AS task_count, " +
      "(SELECT COUNT(*) FROM submissions WHERE sheet_code=s.code AND stage='final') AS submission_count, " +
      "(SELECT COUNT(*) FROM submissions WHERE sheet_code=s.code AND stage='first') AS first_count, " +
      "(SELECT COUNT(*) FROM submissions WHERE sheet_code=s.code AND stage='live') AS live_count, " + CK_OPEN_SQL + " AS ck_open, " +
      "(so.final IS NOT NULL) AS has_solution " +
      "FROM sheets s LEFT JOIN sheet_checklists c ON c.sheet_code=s.code LEFT JOIN sheet_solutions so ON so.sheet_code=s.code " +
      "ORDER BY s.created_at DESC, s.code LIMIT 1000"),
    c.db.prepare("SELECT " + STORAGE_SQL + " AS used"),
  ]);
  return json({ ok: true, sheets: (list.results || []).map((r) => ({ code: r.code, title: r.title, createdAt: r.created_at,
    taskCount: r.task_count || 0, submissionCount: r.submission_count || 0, firstCount: r.first_count || 0, liveCount: r.live_count || 0, escape: escapeOut(r.escape_id, r.escape_name),
    ckOpen: Number(r.ck_open) || 0, solution: !!Number(r.has_solution), editing: Number(r.edit_until) > c.now })),
    storage: { used: Number((firstRow(st) || {}).used) || 0, limit: LIMITS.storageBytes } });
}

async function routeSheetCreate(c) {
  await requireTeacher(c);
  const { title, tasks, escape } = validateSheetInput(await readJson(c.request), c.now);
  const hasMap = tasks.some((t) => t.answer && t.answer.type === "map");
  for (let i = 0; i < 8; i++) {   // bei Kollision neu würfeln
    const code = generateCode();
    const tasksJson = JSON.stringify(hasMap ? await withMapChecks(tasks, code) : tasks);   // Prüfwerte hängen vom Code ab
    const r = await c.db.prepare("INSERT INTO sheets(code,title,tasks,created_at,escape_id,escape_name) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(code) DO NOTHING")
      .bind(code, title, tasksJson, c.now, escape ? escape.id : null, escape ? escape.name : null).run();
    // videoCount bzw. boxCount: so viele Videos bzw. Infokästen sind gespeichert – der Browser warnt, wenn er welche geschickt hat und die
    // Zahl fehlt (älterer Worker)
    if (r.meta && r.meta.changes) return json({ ok: true, code, title, createdAt: c.now, taskCount: tasks.length, escape, videoCount: tasks.reduce((k, t) => k + (t.videos ? t.videos.length : 0), 0),
      boxCount: tasks.reduce((k, t) => k + (t.before ? t.before.length : 0) + (t.after ? t.after.length : 0), 0) });
  }
  throw new Error("Kein freier Code gefunden");
}

async function routeSheetGet(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const [sh, cnt, im, fi] = await c.db.batch([
    c.db.prepare("SELECT s.code, s.title, s.tasks, s.created_at, s.escape_id, s.escape_name, s.version, s.edit_until, " + CK_OPEN_SQL + " AS ck_open, (so.final IS NOT NULL) AS has_solution " +
      "FROM sheets s LEFT JOIN sheet_checklists c ON c.sheet_code=s.code LEFT JOIN sheet_solutions so ON so.sheet_code=s.code WHERE s.code=?1").bind(code),
    c.db.prepare("SELECT COUNT(*) AS n FROM submissions WHERE sheet_code=?1").bind(code),
    imagesStmt(c.db, code),
    filesStmt(c.db, code),
  ]);
  const s = firstRow(sh);
  if (!s) throw sheetGone();
  const list = parseTasks(s.tasks), tids = tidsOf(list);
  // Infokästen vor bzw. – bei der letzten Aufgabe – hinter der Aufgabe nur, wenn vorhanden (taskBoxes)
  const tasks = list.map((t, i) => ({ text: String(t.text || ""), textFmt: Array.isArray(t.textFmt) ? t.textFmt : [], solution: String(t.solution || ""), material: Array.isArray(t.material) ? t.material : [], videos: videosOut(t.videos), images: imagesForTask(im.results, i + 1), files: filesForTask(fi.results, i + 1), answer: teacherAnswer(t.answer), ...taskBoxes(t, i === list.length - 1) }));
  return json({ ok: true, sheet: { code: s.code, title: s.title, createdAt: s.created_at, tasks, submissionCount: (firstRow(cnt) || {}).n || 0, escape: escapeOut(s.escape_id, s.escape_name),
    ckOpen: Number(s.ck_open) || 0, solution: !!Number(s.has_solution),
    // Live-Bearbeiten: Stand des Blattes und – während es bearbeitet wird – bis wann die Sperre ohne Lebenszeichen gilt
    // tids = feste Kennungen der Aufgaben (Antworten, Bilder, Checkliste … bleiben bei ihrer Aufgabe), wie öffentlich auf Blattebene
    version: Number(s.version) || 1, tids, editUntil: Number(s.edit_until) > c.now ? Number(s.edit_until) : null } });
}

async function routeSheetDelete(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  // Live-Gruppenarbeiten dieses Blattes: Räume (Durable Objects) gleich leeren – höchstens 30 je Aufruf (Subrequests), weitere
  // löschen sich selbst, sobald sie das nächste Mal nachsehen (alarm bzw. nächste Verbindung: Blatt fehlt)
  const rooms = c.env.LIVE ? ((await c.db.prepare("SELECT rid FROM live_rooms WHERE sheet_code=?1 LIMIT 30").bind(code).all()).results || []) : [];
  const [subs, , sh] = await c.db.batch([
    c.db.prepare("DELETE FROM submissions WHERE sheet_code=?1").bind(code),
    c.db.prepare("DELETE FROM sheet_images WHERE sheet_code=?1").bind(code),
    c.db.prepare("DELETE FROM sheets WHERE code=?1").bind(code),
    c.db.prepare("DELETE FROM sheet_files WHERE sheet_code=?1").bind(code),
    c.db.prepare("DELETE FROM sheet_checklists WHERE sheet_code=?1").bind(code),
    c.db.prepare("DELETE FROM sheet_solutions WHERE sheet_code=?1").bind(code),
    c.db.prepare("DELETE FROM drafts WHERE sheet_code=?1").bind(code),   // online gesicherte Zwischenstände dieses Blattes
    c.db.prepare("DELETE FROM live_rooms WHERE sheet_code=?1").bind(code),
  ]);
  if (!sh.meta || !sh.meta.changes) throw sheetGone();
  if (rooms.length) c.waitUntil(Promise.all(rooms.map((x) => liveFetch(c.env, x.rid, "/wipe", { method: "POST" }).catch(() => {}))));
  return json({ ok: true, deletedSubmissions: (subs.meta && subs.meta.changes) || 0 });
}

/* ---------- Live-Bearbeiten veröffentlichter Blätter (Wunsch der Lehrkraft vom 07.12.2026) ----------
 * „Live bearbeiten“ belegt das Blatt (POST …/edit mit einer zufälligen Kennung des Blatt-Editors; er meldet sich alle 30 s, sonst endet die
 * Sperre nach LIMITS.editLockMs). Solange es belegt ist, gibt es zu ihm kein KI-Feedback und keine Abgabe (409 sheet_editing) – die Seiten
 * der Schüler:innen fragen alle 30 Sekunden nach (GET /api/sheet/:code/v) und sperren die Knöpfe. „Änderungen veröffentlichen“ (PUT
 * …/sheets/:code) schreibt die neue Fassung samt neuem Stand, ordnet Bilder, PDF-Dateien, Checkliste und Lösungsteil den Aufgaben über
 * ihre festen Kennungen (tid) neu zu, markiert Checkliste und Musterlösung neuer und inhaltlich geänderter Aufgaben als „neu zu bestätigen“ (stale)
 * und gibt das Blatt frei; „Abbrechen“ (DELETE …/edit) gibt es frei, ohne etwas zu ändern. Bilder und PDF-Dateien, die während der
 * Bearbeitung dazukommen, liegen bis zum Veröffentlichen unter task=0. Live-Gruppenarbeiten passen ihren Stand selbst an (live.js). */
const editToken = (body) => {
  const t = body && typeof body.token === "string" ? body.token.toLowerCase() : "";
  if (!EDIT_TOKEN_RE.test(t)) throw new InputError("Ungültige Kennung der Bearbeitung.", "bad_request");
  return t;
};
// POST …/sheets/:code/edit {token, force?, version?} – Bearbeitung beginnen bzw. Lebenszeichen (dieselbe Kennung verlängert); force = eine
// andere, noch laufende Bearbeitung übernehmen (Rückfrage im Browser). version (Lebenszeichen, wieder übernehmen): nur, solange das Blatt
// noch diese Fassung hat – sonst 409 edit_changed und nichts geändert (ein altes Fenster belegt das Blatt nie wieder, nachdem ein anderes
// veröffentlicht hat). Beginnt eine neue Bearbeitung, verschwinden nie veröffentlichte Uploads.
async function routeEditStart(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const body = await readJson(c.request), token = editToken(body), force = body.force === true ? 1 : 0, until = c.now + LIMITS.editLockMs;
  if (body.version != null && !(Number.isSafeInteger(body.version) && body.version >= 1)) throw new InputError("Ungültiger Stand des Feibeitsblattes.", "bad_request");
  const ver = body.version == null ? 0 : body.version;
  const free = "(edit_token IS NULL OR edit_token=?2 OR edit_until IS NULL OR edit_until<?3 OR ?4) AND (?6=0 OR version=?6)";
  const fresh = "EXISTS(SELECT 1 FROM sheets WHERE code=?1 AND " + free + " AND edit_token IS NOT ?2)";
  const [, , u, row] = await c.db.batch([
    c.db.prepare("DELETE FROM sheet_images WHERE sheet_code=?1 AND task=0 AND " + fresh).bind(code, token, c.now, force, null, ver),
    c.db.prepare("DELETE FROM sheet_files WHERE sheet_code=?1 AND task=0 AND " + fresh).bind(code, token, c.now, force, null, ver),
    c.db.prepare("UPDATE sheets SET edit_until=?5, edit_token=?2 WHERE code=?1 AND " + free).bind(code, token, c.now, force, until, ver),
    c.db.prepare("SELECT version, edit_until FROM sheets WHERE code=?1").bind(code),
  ]);
  const s = firstRow(row);
  if (!s) throw sheetGone();
  if (!u.meta || !u.meta.changes) {
    if (ver && (Number(s.version) || 1) !== ver) throw new HttpError(409, "edit_changed", MSG.editChanged, { v: Number(s.version) || 1 });
    throw new HttpError(409, "edit_busy", MSG.editBusy, { until: Number(s.edit_until) || null });
  }
  return json({ ok: true, version: Number(s.version) || 1, until });
}
// DELETE …/sheets/:code/edit {token} – Bearbeitung abbrechen: Sperre weg, ungenutzte Uploads dieser Bearbeitung weg (nur mit der eigenen Kennung)
async function routeEditCancel(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const token = editToken(await readJson(c.request));
  const mine = "EXISTS(SELECT 1 FROM sheets WHERE code=?1 AND edit_token=?2)";
  const [, , u] = await c.db.batch([
    c.db.prepare("DELETE FROM sheet_images WHERE sheet_code=?1 AND task=0 AND " + mine).bind(code, token),
    c.db.prepare("DELETE FROM sheet_files WHERE sheet_code=?1 AND task=0 AND " + mine).bind(code, token),
    c.db.prepare("UPDATE sheets SET edit_until=NULL, edit_token=NULL WHERE code=?1 AND edit_token=?2").bind(code, token),
  ]);
  return json({ ok: true, released: !!(u.meta && u.meta.changes) });
}
// GET /api/sheet/:code/v – öffentlich, winzig: Stand des Blattes und ob es gerade bearbeitet wird (die Seiten der Schüler:innen fragen alle
// 30 Sekunden, solange der Tab sichtbar und noch nicht abgegeben ist). Keine Inhalte. Unbekannte Codes zählen wie beim Blatt.
async function routeSheetVersion(c, codeRaw) {
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  const s = await c.db.prepare("SELECT version, edit_until FROM sheets WHERE code=?1").bind(code).first();
  if (!s) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  return json({ ok: true, v: Number(s.version) || 1, editing: Number(s.edit_until) > c.now });
}
// Sperre und Stand für Schüler:innen: während der Bearbeitung kein KI-Feedback und keine Abgabe; eine Seite mit einem älteren Stand
// (sv) lädt erst die neue Fassung (ältere, noch geöffnete Seiten ohne sv nur, solange das Blatt nie geändert wurde)
function sheetGate(s, body, now) {
  if (Number(s.edit_until) > now) throw new HttpError(409, "sheet_editing", MSG.sheetEditing);
  const ver = Number(s.version) || 1;
  if (body.sv != null ? body.sv !== ver : ver > 1) throw new HttpError(409, "sheet_changed", MSG.sheetChanged, { v: ver });
}
// PUT …/sheets/:code {token, version, title, tasks} – Änderungen veröffentlichen (siehe oben). Antwort: neuer Stand, welche Aufgaben neu,
// geändert bzw. entfernt sind und wo Checkliste bzw. Musterlösung neu zu bestätigen sind.
async function routeSheetPublish(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const body = await readJson(c.request);
  const [sh, im, fi, ck, so, rooms] = await c.db.batch([
    c.db.prepare("SELECT tasks, version, edit_until, edit_token FROM sheets WHERE code=?1").bind(code),
    c.db.prepare("SELECT id, mode FROM sheet_images WHERE sheet_code=?1").bind(code),
    c.db.prepare("SELECT f.id, f.chunks, (SELECT COUNT(*) FROM sheet_files c WHERE c.id=f.id) AS have FROM sheet_files f WHERE f.sheet_code=?1 AND f.n=0").bind(code),
    checklistStmt(c.db, code),
    solutionStmt(c.db, code),
    c.db.prepare("SELECT rid FROM live_rooms WHERE sheet_code=?1 LIMIT 30").bind(code),
  ]);
  const s = firstRow(sh);
  if (!s) throw sheetGone();
  const oldTasks = parseTasks(s.tasks), oldTids = tidsOf(oldTasks);
  const e = validateSheetEdit(body, oldTids, c.now);
  if (s.edit_token !== e.token) throw new HttpError(409, "edit_lost", MSG.editLost);
  if ((Number(s.version) || 1) !== e.version) throw new HttpError(409, "edit_changed", MSG.editChanged);
  // Bilder und PDF-Dateien: nur solche dieses Blattes (schon veröffentlicht oder in dieser Bearbeitung hochgeladen), vollständig, in den Grenzen je Aufgabe
  const imgs = new Map((im.results || []).map((r) => [String(r.id), String(r.mode)]));
  const fls = new Map((fi.results || []).map((r) => [String(r.id), Number(r.have) >= Number(r.chunks)]));
  const place = {}, fplace = {};
  e.media.forEach((m, i) => {
    const n = i + 1, isMap = !!e.tasks[i].answer && e.tasks[i].answer.type === "map";
    let plain = 0, card = 0;
    m.images.forEach((id, k) => {
      const mode = imgs.get(id);
      if (!mode) throw new InputError("Aufgabe " + n + ": " + MSG.mediaMissing, "media_missing");
      if (mode === "card") { if (!isMap) throw new InputError("Aufgabe " + n + ": Kartenbilder gibt es nur bei Aufgaben mit Weltkarten-Zuordnung."); card++; } else plain++;
      place[id] = [n, k];
    });
    if (plain > LIMITS.imagesPerTask) throw new InputError("Aufgabe " + n + ": Höchstens " + LIMITS.imagesPerTask + " Bilder je Aufgabe.", "too_many_images");
    if (card > LIMITS.cardsPerTask) throw new InputError("Aufgabe " + n + ": Höchstens " + LIMITS.cardsPerTask + " Kartenbilder je Aufgabe.", "too_many_images");
    m.files.forEach((id, k) => {
      if (!fls.get(id)) throw new InputError("Aufgabe " + n + ": " + MSG.mediaMissing, "media_missing");
      fplace[id] = [n, k];
    });
  });
  // bisherige Stelle je Aufgabe (über tid), neu/geändert/entfernt; inhaltlich geänderte Aufgaben brauchen eine neu bestätigte Checkliste
  const oldIdx = new Map(oldTids.map((t, i) => [t, i]));
  const from = e.tasks.map((t) => (oldIdx.has(t.tid) ? oldIdx.get(t.tid) : -1));
  const added = [], changed = [];
  e.tasks.forEach((t, j) => { if (from[j] < 0) added.push(j + 1); else if (taskFingerprint(oldTasks[from[j]]) !== taskFingerprint(t)) changed.push(j + 1); });
  const kept = new Set(e.tasks.map((t) => t.tid)), removed = oldTids.flatMap((t, i) => (kept.has(t) ? [] : [i + 1]));
  const cr = firstRow(ck), sr = firstRow(so);
  const redo = [...changed, ...added];   // neu bzw. inhaltlich geändert: Checkliste und Musterlösung neu bestätigen
  const ckFinal = remapTaskRecord(cr && cr.final, from, redo, { points: [] }), ckDraft = remapTaskRecord(cr && cr.draft, from, [], { points: [] });
  const soFinal = remapTaskRecord(sr && sr.final, from, redo, { text: "" }), soDraft = remapTaskRecord(sr && sr.draft, from, [], { text: "" });
  const staleIn = (t) => { try { const o = JSON.parse(t); return Array.isArray(o.stale) ? o.stale : []; } catch { return []; } };
  const hasMap = e.tasks.some((t) => t.answer && t.answer.type === "map");
  const tasksJson = JSON.stringify(hasMap ? await withMapChecks(e.tasks, code) : e.tasks);
  const newV = e.version + 1;
  // alles in einer Transaktion; was nach dem Blatt kommt, nur, wenn das Blatt wirklich diesen neuen Stand bekommen hat
  const done = "EXISTS(SELECT 1 FROM sheets WHERE code=?1 AND version=?3 AND edit_token IS NULL)";
  const [u] = await c.db.batch([
    c.db.prepare("UPDATE sheets SET title=?2, tasks=?3, version=?4, edit_until=NULL, edit_token=NULL WHERE code=?1 AND version=?5 AND edit_token=?6")
      .bind(code, e.title, tasksJson, newV, e.version, e.token),
    c.db.prepare("UPDATE sheet_images SET task=json_extract(?2,'$.\"'||id||'\"[0]'), pos=json_extract(?2,'$.\"'||id||'\"[1]') WHERE sheet_code=?1 AND id IN (SELECT key FROM json_each(?2)) AND " + done)
      .bind(code, JSON.stringify(place), newV),
    c.db.prepare("DELETE FROM sheet_images WHERE sheet_code=?1 AND id NOT IN (SELECT key FROM json_each(?2)) AND " + done).bind(code, JSON.stringify(place), newV),
    c.db.prepare("UPDATE sheet_files SET task=json_extract(?2,'$.\"'||id||'\"[0]'), pos=json_extract(?2,'$.\"'||id||'\"[1]') WHERE sheet_code=?1 AND id IN (SELECT key FROM json_each(?2)) AND " + done)
      .bind(code, JSON.stringify(fplace), newV),
    c.db.prepare("DELETE FROM sheet_files WHERE sheet_code=?1 AND id NOT IN (SELECT key FROM json_each(?2)) AND " + done).bind(code, JSON.stringify(fplace), newV),
    c.db.prepare("UPDATE sheet_checklists SET draft=?2, final=?4, updated_at=?5 WHERE sheet_code=?1 AND " + done).bind(code, ckDraft, newV, ckFinal, c.now),
    c.db.prepare("UPDATE sheet_solutions SET draft=?2, final=?4, updated_at=?5 WHERE sheet_code=?1 AND " + done).bind(code, soDraft, newV, soFinal, c.now),
  ]);
  if (!u.meta || !u.meta.changes) throw new HttpError(409, "edit_lost", MSG.editLost);   // dazwischen übernommen oder anders veröffentlicht
  // Live-Gruppenarbeiten dieses Blattes gleich anpassen (höchstens 30 je Aufruf – Subrequests; weitere beim nächsten Verbinden)
  const rs = (rooms && rooms.results) || [];
  if (rs.length && c.env.LIVE) c.waitUntil(Promise.all(rs.map((x) => liveFetch(c.env, x.rid, "/sync", { method: "POST" }).catch(() => {}))));
  return json({ ok: true, version: newV, title: e.title, taskCount: e.tasks.length, tids: e.tasks.map((t) => t.tid), added, changed, removed,
    ckStale: staleIn(ckFinal), solStale: staleIn(soFinal),
    videoCount: e.tasks.reduce((k, t) => k + (t.videos ? t.videos.length : 0), 0),
    boxCount: e.tasks.reduce((k, t) => k + (t.before ? t.before.length : 0) + (t.after ? t.after.length : 0), 0) });
}

/* ---------- Bilder zu Aufgaben ---------- */
// Nur Spalten vor `data` und eine Sortierung, die der Index abdeckt (pos ist je Blatt und Aufgabe eindeutig)
const imagesStmt = (db, code) => db.prepare("SELECT id, task, pos, mode, w, h, alt FROM sheet_images WHERE sheet_code=?1 ORDER BY task, pos").bind(code);

// POST …/sheets/:code/images – JSON {task (1-basiert), mode (thumb|inline|card), data (Base64 von JPEG/PNG/WebP), id?, alt?}.
// Kartenbilder (card, Weltkarten-Zuordnung) zählen getrennt: je Aufgabe ≤ cardsPerTask, die übrigen ≤ imagesPerTask.
// Ein einziger bedingter INSERT prüft Blatt, Aufgabennummer, Anzahl je Aufgabe und Gesamtgröße atomar. Mit einer vom
// Browser erzeugten id ist der Upload wiederholbar (Timeout nach erfolgreichem Speichern → kein Duplikat).
async function routeImageUpload(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const v = validateImageUpload(await readJson(c.request));
  const { task, mode, data, bytes, info, alt, edit } = v, id = v.id || generateImageId();
  const card = mode === "card", perTask = card ? LIMITS.cardsPerTask : LIMITS.imagesPerTask;   // Kartenbilder zählen getrennt
  const row = await c.db.prepare(
    "INSERT INTO sheet_images(id,sheet_code,task,pos,mode,mime,w,h,bytes,created_at,alt,data) " +
    "SELECT ?1,?2,?3,(SELECT COUNT(*) FROM sheet_images WHERE sheet_code=?2 AND task=?3),?4,?5,?6,?7,?8,?10,?13,?9 " +
    "WHERE NOT EXISTS(SELECT 1 FROM sheet_images WHERE id=?1) " +
    // task 0 (Live-Bearbeiten): nur während der eigenen Bearbeitung, Aufgabe und Anzahl prüft erst das Veröffentlichen
    "AND EXISTS(SELECT 1 FROM sheets WHERE code=?2 AND (CASE WHEN ?3>=1 THEN json_array_length(tasks)>=?3 AND (?4<>'card' OR json_extract(tasks,'$['||CAST(?3-1 AS INTEGER)||'].answer.type')='map') " +
    "ELSE edit_token=?15 AND edit_until>?10 END)) " +
    "AND (?3=0 OR (SELECT COUNT(*) FROM sheet_images WHERE sheet_code=?2 AND task=?3 AND (mode='card')=(?4='card'))<?11) " +
    "AND (SELECT COALESCE(SUM(bytes),0) FROM sheet_images WHERE sheet_code=?2)+?8<=?12 " +
    "AND " + STORAGE_SQL + "+?8<=?14 RETURNING pos")
    .bind(id, code, task, mode, info.mime, info.w, info.h, bytes, data, c.now, perTask, LIMITS.sheetImageBytes, alt, LIMITS.storageBytes, edit).first();
  if (!row) {   // Grund ermitteln (nur im Fehlerfall ein zweiter Lesezugriff)
    const [ex, sh, cnt, sum] = await c.db.batch([
      c.db.prepare("SELECT task, pos, mode, mime, w, h, bytes, alt FROM sheet_images WHERE id=?1 AND sheet_code=?2").bind(id, code),
      c.db.prepare("SELECT json_array_length(tasks) AS n, CASE WHEN ?2>=1 THEN json_extract(tasks,'$['||CAST(?2-1 AS INTEGER)||'].answer.type') END AS t, " +
        "(edit_token=?3 AND edit_until>?4) AS mine FROM sheets WHERE code=?1").bind(code, task, edit, c.now),
      c.db.prepare("SELECT COUNT(*) AS n FROM sheet_images WHERE sheet_code=?1 AND task=?2 AND (mode='card')=?3").bind(code, task, card ? 1 : 0),
      c.db.prepare("SELECT (SELECT COALESCE(SUM(bytes),0) FROM sheet_images WHERE sheet_code=?1) AS sheet, " + STORAGE_SQL + " AS used").bind(code),
    ]);
    const e = firstRow(ex);
    if (e) return json({ ok: true, existing: true, image: { id, task: Number(e.task), pos: Number(e.pos), mode: e.mode, mime: e.mime, w: Number(e.w), h: Number(e.h), bytes: Number(e.bytes), alt: String(e.alt || "") } });
    const s = firstRow(sh);
    if (task === 0 && s && !Number(s.mine)) throw new HttpError(409, "edit_lost", MSG.editLost);
    if (v.id) throw new InputError("Diese Bild-Kennung ist schon vergeben.");
    if (!s) throw sheetGone();
    if (task > Number(s.n)) throw new InputError("Aufgabe " + task + " gibt es in diesem Feibeitsblatt nicht.");
    if (card && task > 0 && s.t !== "map") throw new InputError("Kartenbilder gibt es nur bei Aufgaben mit Weltkarten-Zuordnung.");
    if (Number((firstRow(cnt) || {}).n) >= perTask) throw new InputError(card ? "Höchstens " + perTask + " Kartenbilder je Aufgabe." : "Höchstens " + perTask + " Bilder je Aufgabe.", "too_many_images");
    const u = firstRow(sum) || {};
    if (Number(u.sheet) + bytes <= LIMITS.sheetImageBytes && Number(u.used) + bytes > LIMITS.storageBytes) throw new HttpError(413, "storage_full", MSG.storageFull);
    throw new HttpError(413, "too_large", MSG.imagesFull);
  }
  return json({ ok: true, image: { id, task, pos: Number(row.pos), mode, mime: info.mime, w: info.w, h: info.h, bytes, alt } });
}

// GET /api/sheet/:code/images/:id – öffentlich (der Code ist der Zugang): {mime, w, h, data (Base64)}; der Browser baut
// daraus eine data:-URL. Unveränderlich → lange cachebar.
async function routePublicImage(c, codeRaw, idRaw) {
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  const id = String(idRaw || "").toLowerCase();
  if (!IMAGE_ID_RE.test(id)) throw new HttpError(404, "not_found", MSG.notFound);
  const [im, sh] = await c.db.batch([
    c.db.prepare("SELECT mime, w, h, data FROM sheet_images WHERE id=?1 AND sheet_code=?2").bind(id, code),
    c.db.prepare("SELECT 1 AS x FROM sheets WHERE code=?1").bind(code),
  ]);
  const row = firstRow(im);
  if (!row) {
    if (!firstRow(sh)) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }   // Code-Raten zählt wie beim Blatt
    throw new HttpError(404, "not_found", MSG.notFound);                                  // Blatt da, Bild nicht (ids sind nicht ratbar)
  }
  return json({ ok: true, id, mime: String(row.mime), w: Number(row.w), h: Number(row.h), data: String(row.data) },
    200, { "Cache-Control": "public, max-age=31536000, immutable" });
}

/* ---------- PDF-Dateien zu Aufgaben ---------- */
// Nur Teil 0 (Metadaten) und nur Spalten vor `data`; `have` = vorhandene Teile (vollständig, wenn have = chunks)
const filesStmt = (db, code) => db.prepare(
  "SELECT f.id, f.task, f.pos, f.name, f.bytes, f.chunks, (SELECT COUNT(*) FROM sheet_files c WHERE c.id=f.id) AS have " +
  "FROM sheet_files f WHERE f.sheet_code=?1 AND f.n=0 ORDER BY f.task, f.pos").bind(code);

// POST …/sheets/:code/files – JSON {id, task, name, bytes, chunks, n, data}: Teil n einer PDF-Datei (Base64). Teil 0 legt
// die Datei an (ein bedingter INSERT prüft Blatt, Aufgabe, Anzahl je Aufgabe und Gesamtgröße atomar); weitere Teile
// hängen an Teil 0 (gleiches Blatt, gleiche Größe). Wiederholungen speichern nichts doppelt. Vollständig = alle Teile da.
async function routeFileUpload(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const { task, id, name, bytes, chunks, n, data, edit } = validateFileUpload(await readJson(c.request));
  if (n === 0) {
    const row = await c.db.prepare(
      "INSERT INTO sheet_files(id,n,sheet_code,task,pos,name,mime,bytes,chunks,created_at,data) " +
      "SELECT ?1,0,?2,?3,(SELECT COUNT(*) FROM sheet_files WHERE sheet_code=?2 AND task=?3 AND n=0),?4,?5,?6,?7,?8,?9 " +
      "WHERE NOT EXISTS(SELECT 1 FROM sheet_files WHERE id=?1) " +
      "AND EXISTS(SELECT 1 FROM sheets WHERE code=?2 AND (CASE WHEN ?3>=1 THEN json_array_length(tasks)>=?3 ELSE edit_token=?13 AND edit_until>?8 END)) " +   // task 0: Live-Bearbeiten
      "AND (?3=0 OR (SELECT COUNT(*) FROM sheet_files WHERE sheet_code=?2 AND task=?3 AND n=0)<?10) " +
      "AND (SELECT COALESCE(SUM(bytes),0) FROM sheet_files WHERE sheet_code=?2 AND n=0)+?6<=?11 " +
      "AND " + STORAGE_SQL + "+?6<=?12 RETURNING pos")
      .bind(id, code, task, name, FILE_MIME, bytes, chunks, c.now, data, LIMITS.filesPerTask, LIMITS.sheetFileBytes, LIMITS.storageBytes, edit).first();
    if (!row) {   // Grund ermitteln (nur im Fehlerfall ein zweiter Lesezugriff)
      const [ex, sh, cnt, taken, sum] = await c.db.batch([
        c.db.prepare("SELECT task, pos, name, bytes, chunks, (SELECT COUNT(*) FROM sheet_files c WHERE c.id=?1) AS have FROM sheet_files WHERE id=?1 AND n=0 AND sheet_code=?2").bind(id, code),
        c.db.prepare("SELECT json_array_length(tasks) AS n, (edit_token=?2 AND edit_until>?3) AS mine FROM sheets WHERE code=?1").bind(code, edit, c.now),
        c.db.prepare("SELECT COUNT(*) AS n FROM sheet_files WHERE sheet_code=?1 AND task=?2 AND n=0").bind(code, task),
        c.db.prepare("SELECT 1 AS x FROM sheet_files WHERE id=?1 LIMIT 1").bind(id),
        c.db.prepare("SELECT (SELECT COALESCE(SUM(bytes),0) FROM sheet_files WHERE sheet_code=?1 AND n=0) AS sheet, " + STORAGE_SQL + " AS used").bind(code),
      ]);
      const e = firstRow(ex);
      // Wiederholung derselben Datei (gleiche Aufgabe, Größe, Stückelung) → vorhandene Zeile; sonst ist die Kennung vergeben
      if (e && Number(e.task) === task && Number(e.bytes) === bytes && Number(e.chunks) === chunks)
        return json({ ok: true, existing: true, file: { id, task, pos: Number(e.pos), name: String(e.name), bytes, chunks, n: 0, complete: Number(e.have) >= chunks } });
      if (e || firstRow(taken)) throw new InputError("Diese Datei-Kennung ist schon vergeben.");   // andere Datei oder anderes Blatt
      const s = firstRow(sh);
      if (!s) throw sheetGone();
      if (task === 0 && !Number(s.mine)) throw new HttpError(409, "edit_lost", MSG.editLost);
      if (task > Number(s.n)) throw new InputError("Aufgabe " + task + " gibt es in diesem Feibeitsblatt nicht.");
      if (task > 0 && Number((firstRow(cnt) || {}).n) >= LIMITS.filesPerTask) throw new InputError("Höchstens " + LIMITS.filesPerTask + " PDF-Dateien je Aufgabe.", "too_many_files");
      const u = firstRow(sum) || {};
      if (Number(u.sheet) + bytes <= LIMITS.sheetFileBytes && Number(u.used) + bytes > LIMITS.storageBytes) throw new HttpError(413, "storage_full", MSG.storageFull);
      throw new HttpError(413, "too_large", MSG.filesFull);
    }
    return json({ ok: true, file: { id, task, pos: Number(row.pos), name, bytes, chunks, n: 0, complete: chunks === 1 } });
  }
  const [ins, have, mine] = await c.db.batch([
    c.db.prepare("INSERT OR IGNORE INTO sheet_files(id,n,sheet_code,task,pos,name,mime,bytes,chunks,created_at,data) " +
      "SELECT id,?2,sheet_code,task,pos,name,mime,bytes,chunks,?3,?4 FROM sheet_files WHERE id=?1 AND n=0 AND sheet_code=?5 AND task=?6 AND bytes=?7 AND chunks>?2")
      .bind(id, n, c.now, data, code, task, bytes),
    c.db.prepare("SELECT COUNT(*) AS have, MAX(chunks) AS chunks FROM sheet_files WHERE id=?1 AND +sheet_code=?2").bind(id, code),   // nur die Teile dieser Datei (Primärschlüssel)
    c.db.prepare("SELECT 1 AS x FROM sheet_files WHERE id=?1 AND n=?2 AND sheet_code=?3 AND task=?4 AND bytes=?5").bind(id, n, code, task, bytes),
  ]);
  const h = firstRow(have);
  if (!h || !Number(h.have)) throw new InputError("Zu dieser Datei fehlt der erste Teil – bitte den Upload neu beginnen.", "bad_request");
  if (!firstRow(mine)) throw new InputError("Dieser Teil passt nicht zur Datei (Aufgabe oder Größe weichen ab).", "bad_request");   // nichts gespeichert
  const existing = !(ins.meta && ins.meta.changes);
  return json({ ok: true, ...(existing ? { existing: true } : {}), file: { id, task, n, chunks: Number(h.chunks), complete: Number(h.have) >= Number(h.chunks) } });
}

// GET /api/sheet/:code/files/:id?part=n – öffentlich (der Code ist der Zugang): Teil n (0-basiert, Vorgabe 0) einer
// vollständigen PDF-Datei als {name, mime, bytes, chunks, n, data (Base64 des Teils)}. Je Aufruf nur eine D1-Zeile
// (≤ 683 KB Base64) – eine 6-MB-Datei in einem Stück zu lesen und zu serialisieren würde die 10 ms CPU sprengen; der
// Browser holt die Teile nacheinander und baut daraus die Datei. Unveränderlich → lange cachebar. Der Body wird ohne
// JSON.stringify zusammengesetzt (Base64 braucht keine Maskierung). Unvollständige Dateien werden nie ausgeliefert.
async function routePublicFile(c, codeRaw, idRaw) {
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  const id = String(idRaw || "").toLowerCase();
  const part = new URL(c.request.url).searchParams.get("part");
  const n = part == null || part === "" ? 0 : (/^\d{1,3}$/.test(part) ? Number(part) : -1);
  if (!FILE_ID_RE.test(id) || n < 0) throw new HttpError(404, "not_found", MSG.notFound);
  const [fi, have, sh] = await c.db.batch([
    c.db.prepare("SELECT name, bytes, chunks, data FROM sheet_files WHERE id=?1 AND n=?3 AND +sheet_code=?2").bind(id, code, n),
    c.db.prepare("SELECT COUNT(*) AS have FROM sheet_files WHERE id=?1 AND +sheet_code=?2").bind(id, code),   // liest nur die Teile dieser Datei
    c.db.prepare("SELECT 1 AS x FROM sheets WHERE code=?1").bind(code),
  ]);
  const row = firstRow(fi), h = firstRow(have);
  if (!row || !h || Number(h.have) < Number(row.chunks)) {   // nicht da oder noch unvollständig
    if (!firstRow(sh)) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
    throw new HttpError(404, "not_found", MSG.notFound);
  }
  const body = '{"ok":true,"id":"' + id + '","name":' + JSON.stringify(cleanFileName(row.name)) + ',"mime":"' + FILE_MIME + '","bytes":' + Number(row.bytes) +
    ',"chunks":' + Number(row.chunks) + ',"n":' + n + ',"data":"' + String(row.data) + '"}';
  return respond(body, 200, { "Cache-Control": "public, max-age=31536000, immutable" });
}

// Seitenweise (?after=<id>): je Seite höchstens LIMITS.submissionsPage Abgaben bzw. LIMITS.pageBytes – eine Flut von
// Abgaben darf weder den Arbeitsspeicher des Workers sprengen noch die echten Abgaben unlesbar machen. finalEnv = die vom Server
// gespeicherte finale KI-Rückmeldung (Umschlag als JSON-Text, verschlüsselt für die Lehrkraft wie die Abgabe) oder null
// eine Zeile der Liste für den Browser der Lehrkraft (Umschläge liegen als von uns normalisiertes JSON vor → ohne erneutes Parsen einsetzen)
const STAGE_OUT = { first: "first", live: "live" };
const subItem = (r, fin) => '{"id":' + Number(r.id) + ',"receivedAt":' + Number(r.received_at) + ',"stage":"' + (STAGE_OUT[r.stage] || "final") + '","envelope":' + r.envelope + ',"finalEnv":' + fin + "}";
const finOf = (r) => (typeof r.final_env === "string" && r.final_env ? JSON.stringify(r.final_env) : "null");
async function routeSubmissionsList(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const q = new URL(c.request.url).searchParams;
  /* Automatische Aktualisierung der Übersicht (alle 30 s, laufende Zwischenstände): ?list=1 liefert nur Kennung, Eingang und Art aller
     Einträge (ohne Umschläge) – der Browser vergleicht mit dem Geladenen und holt nur Neues bzw. Geändertes über ?ids=1,2,3 (höchstens
     LIMITS.progressIds je Abruf, zusammen höchstens pageBytes: was nicht mehr passt, steht in rest und kommt mit dem nächsten Abruf). */
  if (q.get("list") === "1") {
    const [sh, l] = await c.db.batch([
      c.db.prepare("SELECT 1 AS x FROM sheets WHERE code=?1").bind(code),
      c.db.prepare("SELECT id, received_at, stage FROM submissions WHERE sheet_code=?1 ORDER BY id LIMIT ?2").bind(code, LIMITS.submissionsPerSheet + 100),
    ]);
    if (!firstRow(sh)) throw sheetGone();
    return json({ ok: true, list: (l.results || []).map((r) => ({ id: Number(r.id), receivedAt: Number(r.received_at), stage: STAGE_OUT[r.stage] || "final" })) }, 200, { "Cache-Control": "no-store" });
  }
  if (q.has("ids")) {
    const ids = validateIdList(q.get("ids"));
    const [sh, l] = await c.db.batch([
      c.db.prepare("SELECT 1 AS x FROM sheets WHERE code=?1").bind(code),
      c.db.prepare("SELECT id, received_at, envelope, stage, final_env FROM submissions WHERE sheet_code=?1 AND id IN (" + ids.map((_, i) => "?" + (i + 2)).join(",") + ") ORDER BY id").bind(code, ...ids),
    ]);
    if (!firstRow(sh)) throw sheetGone();
    const items = [], rest = []; let bytes = 0;
    for (const r of l.results || []) {
      const fin = finOf(r), size = r.envelope.length + fin.length;
      if (items.length && bytes + size > LIMITS.pageBytes) { rest.push(Number(r.id)); continue; }
      items.push(subItem(r, fin)); bytes += size;
    }
    return respond('{"ok":true,"submissions":[' + items.join(",") + '],"rest":' + JSON.stringify(rest) + "}");
  }
  const after = Math.max(0, parseInt(q.get("after") || "0", 10) || 0);
  // D1 liefert nur die Zeilen, die die Seite braucht: von den nächsten submissionsPage + 1 Zeilen die ersten beiden und jede weitere, vor
  // der zusammen höchstens pageBytes liegen (before = Summe der Längen davor). Große Umschläge (Fotos, bis zu ~1 MB) kämen sonst alle 51
  // in den Worker (Arbeitsspeicher, CPU-Zeit im Free-Plan). Die Schleife unten entscheidet wie bisher genau (sie zählt finalEnv als
  // JSON-Text, also nie weniger als D1) – so fehlt ihr nie die Zeile, an der sie abbricht und `next` setzt (die zweite, wenn schon die
  // erste allein größer ist als pageBytes, sonst eine mit before ≤ pageBytes).
  const [sh, subs] = await c.db.batch([
    c.db.prepare("SELECT 1 AS x FROM sheets WHERE code=?1").bind(code),
    c.db.prepare("SELECT s.id, s.received_at, s.envelope, s.stage, s.final_env FROM submissions s JOIN (" +
      "SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn, SUM(sz) OVER (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS before FROM (" +
      "SELECT id, length(envelope)+COALESCE(length(final_env),0) AS sz FROM submissions WHERE sheet_code=?1 AND id>?2 ORDER BY id LIMIT ?3)" +
      ") w ON s.id=w.id WHERE w.rn<=2 OR w.before<=?4 ORDER BY s.id")
      .bind(code, after, LIMITS.submissionsPage + 1, LIMITS.pageBytes),
  ]);
  if (!firstRow(sh)) throw sheetGone();
  const rows = subs.results || [];
  // Umschläge liegen als von uns normalisiertes JSON vor → ohne erneutes Parsen einsetzen (spart CPU-Zeit)
  const items = []; let bytes = 0, next = null;
  for (const r of rows) {
    const fin = finOf(r), size = r.envelope.length + fin.length;
    if (items.length >= LIMITS.submissionsPage || (items.length && bytes + size > LIMITS.pageBytes)) { next = items.length ? Number(rows[items.length - 1].id) : after; break; }
    items.push(subItem(r, fin));
    bytes += size;
  }
  return respond('{"ok":true,"submissions":[' + items.join(",") + '],"next":' + (next == null ? "null" : next) + "}");
}

// Ohne Body: alle Abgaben und Erstversuche des Blattes. Mit {ids: […]}: nur diese Einträge dieses Blattes – so setzt die Lehrkraft
// den Lösch- oder Einschränkungswunsch einer Person um (der Browser schickt dazu die ausgeblendeten Erstversuche derselben Person mit).
async function routeSubmissionsDelete(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const ids = validateDeleteIds(await readJson(c.request, true));
  const [sh, del] = await c.db.batch([
    c.db.prepare("SELECT 1 AS x FROM sheets WHERE code=?1").bind(code),
    ids ? c.db.prepare("DELETE FROM submissions WHERE sheet_code=?1 AND id IN (" + ids.map((_, i) => "?" + (i + 2)).join(",") + ")").bind(code, ...ids)
      : c.db.prepare("DELETE FROM submissions WHERE sheet_code=?1").bind(code),
  ]);
  if (!firstRow(sh)) throw sheetGone();
  return json({ ok: true, deleted: (del.meta && del.meta.changes) || 0 });
}

/* ---------- KI-Einstellungen (Lehrkraft) ---------- */
// Mindestabstand je Anbieter-Eintrag und (wo der Anbieter je Modell begrenzt) je Modell: höchstens 10 s warten – längeres
// Warten übernimmt der Browser per automatischer Wiederholung; die Reservierung gilt nur, wenn das Modell nicht gesperrt ist
// (lastResort: ein schon beim Start als gesperrt bekanntes Modell wird als letzte Möglichkeit trotzdem versucht)
const gate = (c) => (provider, gapMs, remainingMs = 100000, model = "", key = provider, opts = {}) =>
  reserveSlot(c.db, gateKey(provider, key, model), gapMs, Math.max(0, Math.min(10000, remainingMs - 20000)), opts && opts.lastResort ? null : key, model || null);
// Sperre eines Modells sofort schreiben (nicht erst nach Ende des Aufrufs), damit parallel laufende Anfragen sie sehen
const onRotate = (c) => (key, model, reason, until) => c.waitUntil(c.db.batch(skipStatements(c.db, key, [{ model, reason, until }], Date.now())).catch(() => {}));

// Für die KI-Einstellungen: Sperre „Tageskontingent aufgebraucht“ (quotaUntil) von Workers AI und der Verbrauch heute (UTC) über
// Feibeitsblatt – alle Zeilen des Tages in einer Abfrage (je Eintrag eine; ältere löscht das Aufräumen). Nur zur Orientierung: genau
// stehen Verbrauch und Grenzen beim Anbieter (Workers AI: Cloudflare-Dashboard).
const cfStatusStmts = (c) => [
  c.db.prepare("SELECT MAX(until) AS until FROM ai_skip WHERE provider='cloudflare' AND model='*' AND until>?1").bind(c.now),
  c.db.prepare("SELECT provider, requests, neurons, tokens, req_limits FROM ai_usage WHERE day=?1").bind(utcDay(c.now)),
];
// req_limits (JSON je Modell, siehe usageStmt) → höchstens sechs Modelle (so viele fragt ein Aufruf höchstens), die zuletzt gemeldeten
// zuerst; nur geprüfte Zahlen
function rateView(raw) {
  let o = null;
  try { o = typeof raw === "string" && raw.length <= 20000 ? JSON.parse(raw) : null; } catch {}
  if (!o || typeof o !== "object" || Array.isArray(o)) return [];
  const int = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
  return Object.keys(o).slice(0, 40).map((model) => {
    const x = o[model];
    if (!x || typeof x !== "object" || !model || model.length > 200) return null;
    const limit = int(x.limit), left = int(x.left), resetAt = int(x.resetAt), at = int(x.at);
    return limit && left != null && resetAt && at ? { model, limit, left: Math.min(left, limit), resetAt, at } : null;
  }).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, 6);
}
// Verbrauch eines Eintrags (erster Anbieter oder Reserve): limits sagt, welche Grenze der Anbieter meldet – "neurons" (Workers AI:
// geschätzt gegen das Gratiskontingent des Kontos), "requests" (Groq: Anfragen pro Tag je Modell aus den Antwort-Headern) oder null
// (nicht abfragbar). resetAt = nächstes 0:00 UTC: dann beginnt die eigene Zählung neu (bei Workers AI auch das Kontingent).
function entryUsage(c, e, rows) {
  if (!e || !PROVIDERS[e.provider]) return null;
  const p = PROVIDERS[e.provider], row = rows.find((r) => r && r.provider === e.key) || {};
  const out = { provider: e.provider, day: utcDay(c.now), requests: Number(row.requests) || 0, tokens: Math.round(Number(row.tokens) || 0),
    resetAt: nextUtcMidnight(c.now), limits: p.accountDaily ? "neurons" : p.rateHeaders ? "requests" : null };
  if (p.accountDaily) { out.neurons = Math.round(Number(row.neurons) || 0); out.neuronLimit = CF_DAILY_NEURONS; }
  if (p.rateHeaders) out.rate = rateView(row.req_limits);
  return out;
}
// usage (nur Workers AI, Form wie bisher – für noch gecachte Seiten) und consumption: {main, reserve} je Eintrag, dazu cloudflare
// (Workers AI unter seinem festen Schlüssel – das Kontingent gilt für das ganze Konto; die Seite zeigt es auch, solange Workers AI
// nur ausgewählt, aber nicht gespeichert ist)
function cfStatusView(c, q, u, ai) {
  const until = Number((firstRow(q) || {}).until) || 0, rows = ((u || {}).results || []);
  const row = rows.find((r) => r && r.provider === "cloudflare") || {};
  return { quotaUntil: until > c.now ? until : null,
    usage: { day: utcDay(c.now), requests: Number(row.requests) || 0, neurons: Math.round(Number(row.neurons) || 0), limit: CF_DAILY_NEURONS },
    consumption: { main: entryUsage(c, ai, rows), reserve: entryUsage(c, ai && ai.reserve, rows),
      cloudflare: entryUsage(c, { provider: "cloudflare", key: "cloudflare" }, rows) } };
}
async function routeAiGet(c) {
  await requireTeacher(c);
  const [st, q, u] = await c.db.batch([settingStmt(c.db, "ai"), ...cfStatusStmts(c)]);
  const ai = await aiConfig(c.env, firstRow(st));
  return json({ ok: true, ...aiPublicView(ai), ...cfStatusView(c, q, u, ai) });
}

// Einen Anbieter-Eintrag (erster Anbieter oder Reserve) aus der Eingabe prüfen, Modell-Rangliste holen und den
// API-Schlüssel verschlüsseln (AES-GCM mit SETTINGS_SECRET – nie im Klartext). cur = bisheriger Eintrag oder null.
// Leerer Schlüssel → der alte bleibt, aber nur für denselben Dienst (ein Schlüssel geht nie an einen anderen Anbieter/Host).
async function prepareAiEntry(c, bodyPart, cur) {
  const input = validateAiInput(bodyPart, PROVIDERS);
  if (PROVIDERS[input.provider].keyless) {   // Workers AI: nie einen Schlüssel speichern (kein SETTINGS_SECRET nötig), feste Modellliste
    if (input.apiKey) throw new InputError(MSG.aiKeyless);
    if (input.model && !/^@(cf|hf)\//.test(input.model)) throw new InputError(MSG.aiCfModel);
    const t = await testKey({ provider: input.provider });
    const stored = { provider: input.provider, model: input.model, baseUrl: "", keyHint: "", fallbacks: pickFallbacks(t.models), updatedAt: c.now };
    const bound = !!(c.env.AI && typeof c.env.AI.run === "function");
    return { stored, warning: bound ? "" : "Gespeichert, aber: " + CF_NO_BINDING, tierNote: t.tierNote, modelCount: null };
  }
  if (input.provider === "gemini" && bodyPart.confirmBilling !== true && !(cur && cur.provider === "gemini" && cur.stored && cur.stored.billingConfirmed))
    throw new InputError(MSG.geminiBilling);
  const sameService = !!cur && cur.provider === input.provider && cur.baseUrl === input.baseUrl;
  if (!input.apiKey && cur && cur.apiKey && !sameService) throw new InputError(MSG.aiKeyForNew);
  const apiKey = input.apiKey || (sameService ? cur.apiKey : "");
  if (apiKey && !c.env.SETTINGS_SECRET) throw new HttpError(503, "server_not_configured", MSG.noSecret);
  let fallbacks = [], warning = "", tierNote = "", modelCount = null;
  if (apiKey) {   // Rangliste der Modelle → Ausweich-Liste
    try {
      const t = await testKey({ provider: input.provider, apiKey, base: input.baseUrl });
      fallbacks = pickFallbacks(t.models); tierNote = t.tierNote; modelCount = t.models.length;
    } catch (e) {
      if (!(e instanceof AIError)) throw e;
      warning = "Gespeichert, aber die Verbindung konnte nicht geprüft werden: " + e.message;
      if (sameService) fallbacks = cur.fallbacks;
    }
  }
  const stored = { provider: input.provider, model: input.model, baseUrl: input.baseUrl, keyHint: keyHintOf(apiKey), fallbacks, updatedAt: c.now };
  if (input.provider === "gemini") stored.billingConfirmed = true;
  if (apiKey) stored.apiKeyEnc = await sealSecret(apiKey, c.env.SETTINGS_SECRET);
  return { stored, warning, tierNote, modelCount };
}

// PUT {provider, model, baseUrl?, apiKey?} ändert den ersten Anbieter; `reserve: {…}` bzw. `reserve: null` setzt oder
// entfernt die Reserve-KI. Was nicht angesprochen wird, bleibt wörtlich erhalten (samt verschlüsseltem Schlüssel).
async function routeAiPut(c) {
  await requireTeacher(c);
  const body = await readJson(c.request);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new InputError("Ungültige Anfrage.");
  const hasMain = body.provider != null, hasReserve = Object.prototype.hasOwnProperty.call(body, "reserve");
  if (!hasMain && !hasReserve) throw new InputError("Ungültige Anfrage.");
  const cur = await aiConfig(c.env, await settingStmt(c.db, "ai").first());
  const clear = [], out = { ok: true };
  let main = { ...cur.stored }; delete main.reserve;
  let reserve = cur.stored.reserve;
  if (hasMain) {
    const r = await prepareAiEntry(c, body, cur);
    main = r.stored; clear.push(entryKey(main.provider, false));
    if (r.modelCount != null) out.modelCount = r.modelCount;
    if (r.tierNote) out.tierNote = r.tierNote;
    if (r.warning) out.warning = r.warning;
  }
  if (hasReserve) {
    if (body.reserve === null) reserve = undefined;
    else {
      if (!body.reserve || typeof body.reserve !== "object") throw new InputError("Ungültige Einstellungen für die Reserve-KI.");
      const r = await prepareAiEntry(c, body.reserve, cur.reserve);
      reserve = r.stored; clear.push(entryKey(reserve.provider, true));   // Sperren der Reserve liegen unter ihrem eigenen Schlüssel
      if (r.modelCount != null) out.reserveModelCount = r.modelCount;
      if (r.tierNote) out.reserveTierNote = r.tierNote;
      if (r.warning) out.reserveWarning = r.warning;
    }
  }
  // Eine Reserve ohne gespeicherten ersten Anbieter wäre der einzige Empfänger, obwohl die Übersicht „nicht eingerichtet“ zeigt
  if (reserve && !PROVIDERS[main.provider]) throw new InputError(MSG.aiMainFirst);
  // Workers AI als erster Anbieter und als Reserve: dasselbe Konto, dasselbe Kontingent – keine Reserve (beide Reihenfolgen)
  if (reserve && main.provider === reserve.provider && PROVIDERS[main.provider] && PROVIDERS[main.provider].accountDaily)
    throw new InputError(MSG.aiSameAccount);
  const value = JSON.stringify(reserve ? { ...main, reserve } : main);
  const [, , , ...rest] = await c.db.batch([
    c.db.prepare("INSERT INTO settings(key,value) VALUES('ai',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(value),
    // neuer Schlüssel/Modell: Sperren aufheben – außer „Tageskontingent aufgebraucht“ (gilt für das Konto, nicht die Einstellung)
    c.db.prepare("DELETE FROM ai_skip WHERE provider IN (SELECT value FROM json_each(?1)) AND model<>'*'").bind(JSON.stringify([...new Set(clear)])),
    // gemeldete Grenzen gehören zum bisherigen Schlüssel bzw. Konto: bis zur nächsten Antwort keine (die eigene Zählung bleibt)
    c.db.prepare("UPDATE ai_usage SET req_limits=NULL WHERE provider IN (SELECT value FROM json_each(?1)) AND req_limits IS NOT NULL").bind(JSON.stringify([...new Set(clear)])),
    ...cfStatusStmts(c),
  ]);
  const saved = await aiConfig(c.env, { value });
  Object.assign(out, aiPublicView(saved), cfStatusView(c, rest[0], rest[1], saved));
  return json(out);
}

// POST …/ai/test testet den ersten Anbieter, …/ai/test?which=reserve die Reserve-KI
async function routeAiTest(c) {
  await requireTeacher(c);
  const ai = await aiConfig(c.env, await settingStmt(c.db, "ai").first());
  const which = new URL(c.request.url).searchParams.get("which") === "reserve" ? "reserve" : "main";
  const e = which === "reserve" ? ai.reserve : ai;
  if (!usable(e)) throw new HttpError(400, "ai_not_configured", (e && e.keyError) || (which === "reserve" ? MSG.aiNoReserve : MSG.aiNoKey));
  let t;
  try { t = await testKey(cfgOf(e)); }
  catch (x) { if (x instanceof AIError) throw new HttpError(502, "ai_error", x.message, { aiCode: x.code }); throw x; }
  e.fallbacks = pickFallbacks(t.models);
  const skip = ((await skipQuery(c.db, e.key, c.now).all()).results || []).map((r) => r.model);   // "*" ist kein Modell: der Test fragt trotzdem
  let out;
  try {
    // outTokens (nur Workers AI): die Testantwort ist kurz – eine kleine Grenze hält auch einen nicht abgeschalteten Denkmodus billig
    out = await callAI(cfgOf(e, skip), TEST_MESSAGES, { temperature: 0.1, maxAttempts: 4, timeoutMs: 30000, deadlineMs: 60000, maxWaitMs: 10000,
      outTokens: 200, beforeAttempt: gate(c), onRotate: onRotate(c) });
  } catch (x) {
    if (!(x instanceof AIError)) throw x;
    const writes = [];
    if (spent(x.cost)) writes.push(usageStmt(c.db, e.key, x.cost, c.now));
    if (x.code === "DAILY_LIMIT" && x.accountWide && x.until > c.now) writes.push(...quotaLock(c.db, e.key, x.until));   // gilt sofort auch für die Schüler:innen
    if (writes.length) await c.db.batch(writes).catch(() => {});
    throw new HttpError(502, "ai_error", x.message, { aiCode: x.code });
  }
  const stored = which === "reserve" ? { ...ai.stored, reserve: { ...ai.stored.reserve, fallbacks: e.fallbacks, testedAt: c.now } }
    : { ...ai.stored, fallbacks: e.fallbacks, testedAt: c.now };
  await c.db.batch([
    c.db.prepare("UPDATE settings SET value=?1 WHERE key='ai' AND value=?2").bind(JSON.stringify(stored), ai.raw),
    // Workers AI antwortet wieder (z. B. nach einem Wechsel auf Workers Paid): die Sperre „Tageskontingent aufgebraucht“ endet
    ...(e.keyless ? [c.db.prepare("DELETE FROM ai_skip WHERE provider=?1 AND model='*'").bind(e.key)] : []),
  ]);
  // Verbrauch für die Anzeige: ein Fehler beim Zählen macht den gelungenen Test nicht zunichte (vor der Antwort, damit die Seite
  // ihn beim Neuladen schon sieht)
  if (spent(out.cost)) await c.db.batch([usageStmt(c.db, e.key, out.cost, c.now)]).catch(() => {});
  const sample = String(out.json && typeof out.json.antwort === "string" ? out.json.antwort : out.text).slice(0, 200);
  const res = { ok: true, which, provider: e.provider, label: PROVIDERS[e.provider].label, model: out.model, sample, fallbacks: e.fallbacks,
    modelCount: t.models.length, rotated: out.rotated.map((r) => ({ model: r.model, reason: r.reason })) };
  if (t.tierNote) res.tierNote = t.tierNote;
  if (e.keyless && out.usage) res.usage = out.usage;   // nur Token-Zahlen: zeigt nach dem Deploy, ob der Denkmodus aus ist
  return json(res);
}

/* ---------- Löschfrist (Lehrkraft) und Angaben für den Datenschutzhinweis ---------- */
const DAY_MS = 86400e3;
const olderThanStmt = (c) => c.db.prepare(OLDER_THAN_SQL).bind(...RETENTION_OPTIONS.map((d) => c.now - d * DAY_MS));
const olderThanView = (row) => Object.fromEntries(RETENTION_OPTIONS.map((d) => [String(d), Number((row || {})["d" + d]) || 0]));
const privacyDefaults = { retentionDays: LIMITS.retentionDefault, options: RETENTION_OPTIONS, min: LIMITS.retentionMin, max: LIMITS.retentionMax };
// GET: gespeicherte Frist (null = nie gespeichert; auto = Vorgabe einer Neuinstallation), wie viele Einträge jede wählbare Frist jetzt
// löschen würde, und die KI-Empfänger wie für die Schüler:innen (für die Vorschau des Hinweises)
async function routePrivacyGet(c) {
  await requireTeacher(c);
  const [st, ai, old] = await c.db.batch([settingStmt(c.db, "privacy"), settingStmt(c.db, "ai"), olderThanStmt(c)]);
  const p = privacyOut(parseSetting(firstRow(st)));
  return json({ ok: true, privacy: p, defaults: privacyDefaults, olderThan: olderThanView(firstRow(old)),
    aiRecipients: recipientsFor(await aiConfig(c.env, firstRow(ai))) });
}
// PUT {retentionDays, confirmDelete}: speichert (ersetzt) und löscht im selben Batch, was nach der neuen Frist zu alt ist –
// eine Transaktion: scheitert sie, ist nichts gespeichert und nichts gelöscht. Die Oberfläche fragt vorher nach und schickt die
// bestätigte Zahl (confirmDelete); würde jetzt mehr gelöscht (die Seite war lange offen, die Zahl beim Öffnen nicht ladbar …),
// bleibt alles, wie es war: 409 confirm_delete mit der aktuellen Zahl (wouldDelete) und olderThan, damit sie neu fragen kann.
async function routePrivacyPut(c) {
  await requireTeacher(c);
  const { retentionDays, confirmDelete } = validatePrivacyInput(await readJson(c.request));   // ein mitgeschicktes school entfällt
  const value = JSON.stringify({ v: 1, retentionDays, updatedAt: c.now }), cutoff = c.now - retentionDays * DAY_MS;
  const [cnt, , del, old] = await c.db.batch([
    c.db.prepare(COUNT_OLDER_SQL).bind(cutoff),
    c.db.prepare(SAVE_PRIVACY_SQL).bind(cutoff, value, confirmDelete),
    c.db.prepare(DELETE_OLDER_SQL).bind(cutoff, value),
    olderThanStmt(c),
  ]);
  const n = Number((firstRow(cnt) || {}).n) || 0;
  if (n > confirmDelete) {
    throw new HttpError(409, "confirm_delete", `Mit dieser Frist ${n === 1 ? "würde jetzt 1 älterer Eintrag" : "würden jetzt " + n + " ältere Einträge"} gelöscht – ` +
      "mehr, als Sie bestätigt haben. Es wurde nichts gespeichert und nichts gelöscht.", { wouldDelete: n, olderThan: olderThanView(firstRow(old)) });
  }
  return json({ ok: true, privacy: privacyOut(JSON.parse(value)), deleted: (del.meta && del.meta.changes) || 0, olderThan: olderThanView(firstRow(old)) });
}
// GET /api/privacy – öffentlich, für die Seite „Impressum & Datenschutz“ (ohne Code): dieselben Angaben wie im Datenschutzhinweis
// eines Blattes (routePublicSheet) – Löschfrist (null = keine automatische Löschung) und nur nutzbare KI-Empfänger; eine Abfrage,
// kein Rate-Limit (keine Codes, nichts zu raten), nicht gecacht (Änderungen der Lehrkraft gelten sofort)
async function routePublicPrivacy(c) {
  const [st] = await c.db.batch([c.db.prepare("SELECT key, value FROM settings WHERE key IN ('ai','privacy')")]);
  const rows = Object.fromEntries((st.results || []).map((r) => [r.key, r]));
  const pv = privacyOut(parseSetting(rows.privacy));
  return json({ ok: true, retentionDays: pv ? pv.retentionDays : null, aiRecipients: recipientsFor(await aiConfig(c.env, rows.ai || null)) });
}

/* ---------- Öffentlich (Schüler:innen) ---------- */
// Empfänger der Schülertexte für den Datenschutzhinweis: erster Anbieter, dann die Reserve – nur nutzbare Einträge (usable: ein nicht
// entschlüsselbarer Schlüssel bzw. ein nicht gespeichertes Workers AI bekommt nie Daten); id = Anbieter bzw. custom:Host, label =
// Rechtsträger und Sitz, transfer = Grundlage der Übermittlung in ein Drittland (Art. 13 Abs. 1 Buchst. f DSGVO)
const recipientsFor = (ai) => activeEntries(ai).map((e) => ({ id: entryId(e), label: recipientLabel(e.provider, e.baseUrl), transfer: recipientTransfer(e.provider) }));
// Gültige Codes gehen immer durch; nur unbekannte Codes zählen (887 Mio. mögliche Codes – Raten lohnt nicht,
// aber Tippfehler einer ganzen Schule dürfen niemanden aussperren)
async function routePublicSheet(c, codeRaw) {
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  const [sh, st, im, fi] = await c.db.batch([
    // mit der bestätigten Checkliste (nur, um zu wissen, zu welchen Aufgaben es KI-Feedback gibt – die Punkte selbst bleiben hier)
    c.db.prepare("SELECT s.code, s.title, s.tasks, s.escape_id, s.escape_name, s.version, s.edit_until, c.final AS ck FROM sheets s LEFT JOIN sheet_checklists c ON c.sheet_code=s.code WHERE s.code=?1").bind(code),
    c.db.prepare("SELECT key, value FROM settings WHERE key IN ('teacher','ai','privacy')"),   // eine Abfrage für alle drei
    imagesStmt(c.db, code),
    filesStmt(c.db, code),
  ]);
  const s = firstRow(sh);
  if (!s) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  const rows = Object.fromEntries((st.results || []).map((r) => [r.key, r]));
  const teacher = parseSetting(rows.teacher);
  // Empfänger für den Datenschutzhinweis (recipientsFor); Löschfrist (privacy, null = nie gespeichert)
  const ai = await aiConfig(c.env, rows.ai || null);
  const list = activeEntries(ai);
  const aiProvider = list.length && list[0] === ai ? providerLabel(ai.provider, ai.baseUrl) : null;
  const aiRecipients = recipientsFor(ai);
  const pv = privacyOut(parseSetting(rows.privacy));
  const aiReserve = list.length > 1 ? providerLabel(list[1].provider, list[1].baseUrl) : null;   // für ältere, noch gecachte Seiten
  // Niemals Aufträge an die KI (solution) ausliefern: nur Aufgabentext (rein und – falls vorhanden – formatiert als textFmt) und
  // Bild-Metadaten verlassen den Server; die Länder einer Weltkarten-Zuordnung nur als Prüfwerte (SHA-256 von Code|Karte|Land),
  // Kartenbilder nur, wenn sie zu dieser Aufgabe gespeichert sind; YouTube-Videos nur als geprüfte Kennung (videosOut, nie eine
  // URL – die Adressen baut der Browser auf festen Hosts), immer als Liste wie material
  // aiTasks: die 1-basierten Nummern der Aufgaben, zu denen es KI-Feedback gibt (checkKind: Text und Tabelle mit mindestens einem Punkt der
  // bestätigten Checkliste, Lückentexte immer – nie Weltkarte oder Foto), aufsteigend; aiFeedback = mindestens eine. Nur Ja/Nein je Aufgabe –
  // nie die Punkte, nie der Auftrag. Aus derselben Zeile (LEFT JOIN), keine zusätzliche D1-Abfrage.
  const parsed = parseTasks(s.tasks), ck = checklistOut(s.ck, parsed.length);
  const aiTasks = parsed.flatMap((t, i) => (checkKind(t, ckPoints(ck, i)) ? [i + 1] : [])), aiFeedback = aiTasks.length > 0;
  const tasks = await Promise.all(parsed.map(async (t, i) => {
    const images = imagesForTask(im.results, i + 1);
    return { text: String(t.text || ""), textFmt: Array.isArray(t.textFmt) ? t.textFmt : [], material: Array.isArray(t.material) ? t.material : [], videos: videosOut(t.videos), images, files: filesForTask(fi.results, i + 1),
      answer: await publicAnswer(t.answer, code, new Set(images.filter((m) => m.mode === "card").map((m) => m.id))),
      ...taskBoxes(t, i === parsed.length - 1) };   // Infokästen vor bzw. hinter der Aufgabe (Hinweise der Lehrkraft) – nur, wenn vorhanden
  }));
  return json({ ok: true, sheet: { code: s.code, title: s.title, tasks, publicKey: teacher ? teacher.publicKey : null, aiFeedback, aiTasks, aiProvider, ...(aiRecipients.length ? { aiRecipients } : {}), ...(aiReserve ? { aiReserve } : {}),
    privacy: pv ? { retentionDays: pv.retentionDays } : null,
    // Finale eines Escape-Rooms: nur Kennung und Name des Raums (die Seite sperrt dann die Code-Eingabe), sonst null
    escape: escapeOut(s.escape_id, s.escape_name),
    // Live-Bearbeiten: Stand des Blattes, feste Kennungen der Aufgaben (Zwischenstände und Abgaben bleiben bei „ihrer“ Aufgabe) und ob die
    // Lehrkraft es gerade bearbeitet (dann kein KI-Feedback und keine Abgabe)
    version: Number(s.version) || 1, tids: tidsOf(parsed), editing: Number(s.edit_until) > c.now } });
}

const AI_SOURCE_TYPE = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";
// KI-Fehler, bei denen Warten hilft → 429 mit Retry-After (der Browser wiederholt automatisch); sonst 502
const AI_WAIT = { BUSY: 30, RATE_LIMIT: 45, TIMEOUT: 30 };
const AI_REFUND = new Set(["BUSY", "RATE_LIMIT", "TIMEOUT", "SERVER", "NETWORK", "DAILY_LIMIT"]);   // nicht die Schuld der Schüler:innen
// Nur bei diesen Fehlern des ersten Anbieters geht dieselbe Anfrage an die Reserve-KI (Verfügbarkeit, zu lang, unbrauchbare
// Antwort). Nie bei Inhaltsfiltern (FILTERED) und nie bei Fehlkonfiguration (AUTH, CONFIG, PRIVACY_POLICY, REGION, PAYMENT):
// Datenminimierung – die Reserve bekommt Schülertexte nur, wenn der erste Anbieter nicht verfügbar ist.
const RESERVE_ON = new Set(["BUSY", "RATE_LIMIT", "DAILY_LIMIT", "TIMEOUT", "SERVER", "NETWORK", "NOT_FOUND", "NO_MODEL", "TOO_LARGE", "EMPTY", "BAD_JSON", "TRUNCATED", "HTTP"]);
const retryAfterOfErr = (e) => { const s = Math.ceil((e.retryAfterMs || 0) / 1000); return s > 0 ? Math.max(5, Math.min(60, s)) : (AI_WAIT[e.code] || 30); };

/* ---------- Eine KI-Anfrage: erster Anbieter, dann die Reserve (Feedback und Checkliste) ---------- */
// Gesperrte Modelle je Eintrag (einmal je Aufruf gelesen). Model "*" = Tageskontingent des ganzen Kontos aufgebraucht (Workers AI):
// bis 0:00 UTC keine Anfrage mehr dorthin.
function skipReader(c) {
  const skips = new Map();
  return async (e) => {
    if (!skips.has(e.key)) skips.set(e.key, ((await skipQuery(c.db, e.key, c.now).all()).results || []).map((r) => r.model));
    return skips.get(e.key);
  };
}
// Nur ein Eintrag, und sein Konto-Tageskontingent ist aufgebraucht: Es steht schon vorher fest, dass nichts zur KI geht – nicht zählen
const quotaBlocked = async (entries, skipOf) => entries.length === 1 && !!PROVIDERS[entries[0].provider].accountDaily && (await skipOf(entries[0])).includes("*");
const quotaErr = () => new AIError("DAILY_LIMIT", "Tageskontingent aufgebraucht.", { accountWide: true });
// Fragt die Einträge in dieser Reihenfolge (erster Anbieter, dann die Reserve) → {out, err}. Verbrauch je Eintrag und die Sperre
// „Tageskontingent aufgebraucht“ gehen per waitUntil in D1. Zeitbudget: insgesamt 100 s (der Browser wartet bis 150 s); mit Reserve
// bekommt der erste Anbieter 45 s, die Reserve den Rest – aber nur, wenn noch ≥ 35 s bleiben (sonst ein nutzloser Abbruch). Langes
// Warten erledigt der Browser (Wiederholung). Wurde der erste Anbieter gar nicht gefragt (nur wegen "*" übersprungen), bekommt die
// Reserve das volle Budget.
async function askAI(c, entries, skipOf, messages, { temperature, geminiSchema, accept, outTokens }) {
  const t0 = Date.now(), BUDGET = 100000, startAt = Math.floor(Math.random() * 64);
  let out = null, err = null, called = false;
  const usage = [];   // Verbrauch je Eintrag und Aufruf (auch gescheiterter), Workers AI mit geschätzten Neurons
  for (let i = 0; i < entries.length && !out; i++) {
    const e = entries[i], left = BUDGET - (Date.now() - t0), lead = !called;   // lead: der erste Eintrag, der wirklich gefragt wird
    if (i > 0 && (!(err && RESERVE_ON.has(err.code)) || (!lead && left < 35000))) break;   // Reserve nur bei Verfügbarkeitsproblemen
    const skip = await skipOf(e);
    if (skip.includes("*")) { if (!err) err = quotaErr(); continue; }
    called = true;
    try {
      out = await callAI(cfgOf(e, skip), messages, {
        temperature, geminiSchema, accept,
        timeoutMs: 45000, deadlineMs: lead ? (i < entries.length - 1 ? 45000 : left) : Math.min(40000, left), maxWaitMs: 15000,
        maxAttempts: lead ? 6 : 3, startAt: startAt + i, outTokens,
        beforeAttempt: gate(c), onRotate: onRotate(c),
      });
      if (spent(out.cost)) usage.push(usageStmt(c.db, e.key, out.cost, c.now));
    } catch (x) {
      if (!(x instanceof AIError)) throw x;
      if (spent(x.cost)) usage.push(usageStmt(c.db, e.key, x.cost, c.now));
      if (x.code === "DAILY_LIMIT" && x.accountWide && x.until > c.now) usage.push(...quotaLock(c.db, e.key, x.until));   // für alle folgenden Anfragen bis 0:00 UTC
      // Es zählt der letzte Fehler – außer die Reserve ist selbst falsch eingerichtet, dann bleibt der des ersten Anbieters
      if (!err || !(x.code === "NO_KEY" || x.code === "CONFIG" || x.code === "NO_MODEL")) err = x;
    }
  }
  if (usage.length) c.waitUntil(c.db.batch(usage).catch(() => {}));
  return { out, err };
}

/* ---------- KI-Feedback: Abgleich mit der Checkliste und ausführlichere Hinweise (Wunsch der Lehrkraft vom 02.12.2026) ----------
 * Die KI gleicht die Antworten der gewählten Aufgaben mit der bestätigten Checkliste ab (je Punkt erfüllt oder nicht) bzw. schreibt zu
 * einer schon geprüften Antwort kurze Hinweise (höchstens fünf Sätze). Lückentext: Eindeutiges (eines der Wörter der Lehrkraft, leer, ein
 * anderer Baustein) entscheidet der Server selbst; nur andere Wörter ohne Vorgaben beurteilt die KI. Die Prüfung, die die Seite als
 * LIMITS.gapCheckMax-te meldet (tries), bringt die richtigen Wörter der noch falschen Lücken mit. Die Seite zählt die Prüfungen und
 * Hinweise; der Server prüft das nicht (wie früher „einmal“). Nie Personendaten: nur Code, Antworten, Empfänger, Auswahl. */
// Punkte der bestätigten Checkliste zu Aufgabe i (0-basiert) – eine seit dem Bestätigen geänderte Aufgabe (stale, Live-Bearbeiten) hat keine,
// bis die Lehrkraft neu bestätigt
const ckPoints = (ck, i) => (ck && ck.tasks[i] && !(ck.stale && ck.stale.includes(i + 1)) ? ck.tasks[i].points : []);
const NO_CHECKLIST_NOTE = "Zu dieser Aufgabe hat deine Lehrkraft (noch) keine Checkliste bestätigt – deshalb gibt es hier kein KI-Feedback.";
// Plan je gewählter Aufgabe: list (Punkte der Checkliste), gap (Vorprüfung je Lücke, ask = Lücken für die KI) oder kind null
function checkPlan(tasks, ck, answers, sel) {
  return sel.map((nr) => {
    const t = tasks[nr - 1], points = ckPoints(ck, nr - 1), kind = checkKind(t, points);
    if (kind === "list") return { nr, kind, points };
    if (kind === "gap") { const pre = gapPrecheck(t, answers[nr - 1]), filled = gapFilledList(t, answers[nr - 1]);
      return { nr, kind, pre, filled, ask: pre.flatMap((v, k) => (v === null ? [k + 1] : [])) }; }
    // Argumentationswippe: feste Punkte + Punkte der Checkliste; die beiden Zählpunkte entscheidet der Server, alle übrigen die KI
    if (kind === "wippe") { const all = WIPPE_FIXED.concat(points.slice(0, LIMITS.wippeCheckPoints)), pre = wippePrecheck(answers[nr - 1]);
      return { nr, kind, points: all, pre, ask: all.flatMap((_, k) => (k < pre.length ? [] : [k + 1])) }; }
    return { nr, kind: null };
  });
}
/* Ergebnis je Aufgabe (Format v2): {kind:"list", points, ok, wrong, ai} | {kind:"gap", ok, wrong, reveal?, ai} | {note} – die Wippe kommt als Liste
   an. ok = erfüllt (grün); wrong = angesprochen, aber falsch (rot; Wunsch der Lehrkraft vom 09.12.2026); weder noch = fehlt noch (orange). Ältere
   Seiten lesen nur ok. Lückentext: eine ausgefüllte Lücke, die nicht stimmt, ist falsch, eine leere fehlt; Argumentationswippe: zu wenige
   Argumente auf einer Seite fehlen (der Server zählt), ob sie auf der passenden Seite liegen, entscheidet die KI. */
function checkResult(p, aiMap, reveal, tasks) {
  const m = aiMap.get(p.nr) || new Map();
  if (p.kind === "list") return { kind: "list", points: p.points, ok: p.points.map((_, k) => m.get(k + 1) === true), wrong: p.points.map((_, k) => m.get(k + 1) === "wrong"), ai: true };
  if (p.kind === "wippe") return { kind: "list", points: p.points, ok: p.points.map((_, k) => (k < p.pre.length ? p.pre[k] : m.get(k + 1) === true)),
    wrong: p.points.map((_, k) => k >= p.pre.length && m.get(k + 1) === "wrong"), ai: true };
  if (p.kind === "gap") {
    const ok = p.pre.map((v, k) => (v === null ? m.get(k + 1) === true : v)), r = { kind: "gap", ok, wrong: ok.map((x, k) => !x && p.filled[k]), ai: p.ask.length > 0 };
    if (reveal) { const words = gapSolutionWords(tasks[p.nr - 1]); r.reveal = ok.map((x, k) => (x ? null : words[k] || null)); }
    return r;
  }
  return { note: NO_CHECKLIST_NOTE };
}
// Altformat für ältere, noch geöffnete Seiten (Anfrage ohne v): {covered, missing} wie das frühere KI-Feedback
function legacyResult(r) {
  if (r.kind === "list") return { covered: r.points.filter((_, k) => r.ok[k]), missing: r.points.filter((_, k) => !r.ok[k]) };
  if (r.kind === "gap") return { covered: r.ok.flatMap((x, k) => (x ? ["Lücke " + (k + 1) + " stimmt."] : [])), missing: r.ok.flatMap((x, k) => (x ? [] : ["Lücke " + (k + 1) + ": prüfe das Wort noch einmal."])) };
  return { covered: [], missing: [], note: NO_SOLUTION_NOTE };
}
// KI-Fehler → Antwort für Schüler:innen (neutral, PUBLIC_MSG); vorübergehende Fehler erstatten die Zählung
function aiFail(err, refund) {
  if (AI_REFUND.has(err.code)) refund();
  if (err.code === "NO_KEY" || err.code === "CONFIG" || err.code === "NO_MODEL") return new HttpError(503, "ai_not_configured", MSG.aiNotConfigured);
  if (AI_WAIT[err.code]) return new HttpError(429, "ai_busy", PUBLIC_MSG[err.code] || PUBLIC_MSG._, { aiCode: err.code, retryAfter: retryAfterOfErr(err) });
  // Konto-Tageskontingent (Workers AI): bis 0:00 UTC hilft keine Wiederholung – eigener Code, der Browser bietet die Abgabe ohne KI an
  if (err.code === "DAILY_LIMIT" && err.accountWide) return new HttpError(503, "ai_quota", PUBLIC_MSG.DAILY_LIMIT, { aiCode: err.code });
  return new HttpError(502, "ai_error", PUBLIC_MSG[err.code] || PUBLIC_MSG._, { aiCode: err.code });
}
/* Einträge für eine Anfrage von Schüler:innen: erster Anbieter, danach die Reserve – nur die, über die der Datenschutzhinweis informiert
   hat (recipients = ids aus GET /api/sheet in seiner Reihenfolge). Steht der jetzige erste Anbieter dort nicht an erster Stelle (geändert,
   mit der Reserve getauscht oder entfernt, sodass die Reserve nachrückt), bekommt der Browser 409 und zeigt den neuen Hinweis, bevor etwas
   gesendet wird; eine neu ergänzte Reserve bleibt außen vor. Ohne Reserve steht bei aufgebrauchtem Konto-Tageskontingent schon vorher fest,
   dass nichts zur KI geht (503 ai_quota, nichts gezählt). */
async function studentEntries(c, body, aiRow) {
  const ai = await aiConfig(c.env, aiRow);
  let entries = activeEntries(ai);
  if (!entries.length) throw new HttpError(503, "ai_not_configured", MSG.aiNotConfigured);
  if (Array.isArray(body.recipients)) {
    const allowed = new Set(body.recipients.filter((x) => typeof x === "string").slice(0, 10));
    if (body.recipients[0] !== entryId(entries[0])) throw new HttpError(409, "ai_changed", MSG.aiChanged);
    entries = entries.filter((e) => allowed.has(entryId(e)));
  }
  const skipOf = skipReader(c);
  if (await quotaBlocked(entries, skipOf)) throw new HttpError(503, "ai_quota", PUBLIC_MSG.DAILY_LIMIT, { aiCode: "DAILY_LIMIT" });
  return { entries, skipOf };
}

async function routeFeedback(c) {
  const body = await readJson(c.request);
  const code = normalizeCode(body.code);
  if (!isValidCode(code)) throw sheetNotFound();
  // Eine finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr – ältere, noch geöffnete Seiten fragen sie nach der Abgabe noch an:
  // nichts geht an eine KI, nichts wird gezählt
  if (body.final != null && body.final !== false) throw new HttpError(409, "final_gone", MSG.finalGone);
  const [sh, st] = await c.db.batch([
    c.db.prepare("SELECT s.tasks, s.version, s.edit_until, c.final AS ck FROM sheets s LEFT JOIN sheet_checklists c ON c.sheet_code=s.code WHERE s.code=?1").bind(code),
    settingStmt(c.db, "ai"),
  ]);
  const s = firstRow(sh);
  if (!s) throw sheetNotFound();
  sheetGate(s, body, c.now);   // Lehrkraft bearbeitet gerade bzw. die Seite kennt eine ältere Fassung: nichts geht an die KI, nichts gezählt
  const tasks = parseTasks(s.tasks), ck = checklistOut(s.ck, tasks.length);
  const answers = validateAnswers(body.answers, tasks.length);
  // only: diese Aufgaben (KI-Feedback zu einer Aufgabe bzw. zum ganzen Blatt – die Seite schickt die übrigen Antworten leer; ältere Seiten
  // ohne only: alle)
  const only = validateOnly(body.only, tasks.length);
  const meta = validateFeedbackMeta(body, tasks.length);
  if (meta.mode === "hint") return routeHint(c, code, body, tasks, ck, answers, only, meta, firstRow(st));
  const plan = checkPlan(tasks, ck, answers, only || tasks.map((_, i) => i + 1));
  const items = plan.filter((p) => p.kind === "list" || p.kind === "wippe" || (p.kind === "gap" && p.ask.length));
  let aiMap = new Map();
  if (items.length) {
    const { entries, skipOf } = await studentEntries(c, body, firstRow(st));
    // Erst zählen, wenn die Anfrage gültig ist und wirklich zur KI geht: je IP (Anzahl und Zeichen) und je Blatt und Tag
    const chars = items.reduce((n, p) => n + answers[p.nr - 1].length, 0);
    const refund = await countAll(c, [{ kind: "feedback" }, { kind: "feedback_chars", weight: Math.max(1, chars) }, { kind: "sheet_feedback", key: code }]);
    const { messages, ids } = buildCheckMessages(tasks, answers, items);
    const { out, err } = await askAI(c, entries, skipOf, messages,
      { temperature: 0, geminiSchema: CHECK_SCHEMA_GEMINI, accept: checkAcceptor(ids), outTokens: Math.min(2048, 300 + 100 * items.length) });
    if (!out) throw aiFail(err, refund);
    aiMap = normalizeCheck(out.json, ids);
  }
  const res = new Map(plan.map((p) => [p.nr, checkResult(p, aiMap, !!meta.tries && p.kind === "gap" && meta.tries[p.nr - 1] >= LIMITS.gapCheckMax, tasks)]));
  const results = tasks.map((_, i) => res.get(i + 1) || null);
  // Maschinenlesbar gekennzeichnet (Art. 50 Abs. 2 KI-VO): das Urteil je Punkt hat eine KI getroffen (je Ergebnis ai; ein Lückentext, den
  // der Server allein entschieden hat, nicht)
  const mark = items.length ? { aiGenerated: true, digitalSourceType: AI_SOURCE_TYPE } : { aiGenerated: false };
  if (!meta.v2) return json({ ok: true, results: results.map((r) => (r ? legacyResult(r) : null)), ...mark });
  return json({ ok: true, v: 2, results, ...mark });
}
// Ausführlichere Hinweise (mode "hint"): genau eine Aufgabe, ihre geprüfte Antwort und das Ergebnis der Prüfung je Punkt bzw. Lücke
async function routeHint(c, code, body, tasks, ck, answers, only, meta, aiRow) {
  if (!only || only.length !== 1) throw new InputError("Die ausführlicheren Hinweise gibt es nur zu einer Aufgabe.", "bad_request");
  const nr = only[0], t = tasks[nr - 1], points = ckPoints(ck, nr - 1), kind = checkKind(t, points);
  const own = kind === "wippe" ? points.slice(0, LIMITS.wippeCheckPoints) : points;
  const n = kind === "list" ? points.length : kind === "gap" ? gapSolutionWords(t).length : kind === "wippe" ? WIPPE_FIXED.length + own.length : 0;
  // zwischen Prüfung und Hinweisen geändert (Checkliste neu bestätigt): erst noch einmal prüfen lassen
  if (!kind || meta.hint.ok.length !== n) throw new HttpError(409, "checklist_changed", MSG.checklistChanged);
  if (!answers[nr - 1].trim()) throw new InputError("Ohne Antwort gibt es keine Hinweise.", "bad_answers");
  const reveal = kind === "gap" && !!meta.tries && meta.tries[nr - 1] >= LIMITS.gapCheckMax ? gapSolutionWords(t).map((w, k) => (meta.hint.ok[k] ? null : w)) : null;
  const { entries, skipOf } = await studentEntries(c, body, aiRow);
  const refund = await countAll(c, [{ kind: "feedback" }, { kind: "feedback_chars", weight: Math.max(1, answers[nr - 1].length) }, { kind: "sheet_feedback", key: code }]);
  const wrong = meta.hint.wrong;
  const info = kind === "list" ? { kind, points, ok: meta.hint.ok, wrong } : kind === "wippe" ? { kind: "list", points: WIPPE_FIXED.concat(own), ok: meta.hint.ok, wrong }
    : { kind, ok: meta.hint.ok, wrong, reveal };
  const messages = buildHintMessages(tasks, nr, answers[nr - 1], info, ck && ck.grade);
  const { out, err } = await askAI(c, entries, skipOf, messages, { temperature: 0.3, geminiSchema: HINT_SCHEMA_GEMINI, accept: hintAcceptor(), outTokens: 700 });
  if (!out) throw aiFail(err, refund);
  return json({ ok: true, v: 2, hint: normalizeHint(out.json), aiGenerated: true, digitalSourceType: AI_SOURCE_TYPE });
}

/* ---------- Lösungen nach der Abgabe (Wunsch der Lehrkraft vom 02.12.2026) ----------
 * POST /api/solution {code, attempt, receivedAt}: nur zur eigenen, gerade angekommenen Abgabe (dieselbe Kennung und derselbe Eingang, stage
 * final) und nur in den ersten REPLACE_WINDOW_MS danach → bestätigte Checkliste, bestätigter Lösungsteil (Musterlösungen, Informationen zur
 * Sachlage, Fachbegriffe) und die Lösungen von Lückentexten und Weltkarten – für die Lösungs-PDF. Wer Lösungen bekommen hat, ersetzt die
 * Abgabe nicht mehr verbessert: final_at schließt sie ab (eine neue Abgabe derselben Bearbeitung → 409 final_locked, wie früher nach der
 * finalen KI-Rückmeldung). Ohne KI, nichts gezählt (die Abgabe zählte schon unter submit). Nie loggen (Kennung, Eingang).
 */
const finalStmt = (db, code, attempt) =>
  db.prepare("SELECT id, stage, received_at, final_at FROM submissions WHERE sheet_code=?1 AND attempt=?2 AND stage<>'live' ORDER BY id DESC LIMIT 1").bind(code, attempt);
// richtige Zuordnung einer Weltkarten-Aufgabe: je Karte die Bezeichnung und die Namen der Länder (sonst null)
function mapSolution(t) {
  const a = t && t.answer;
  if (!a || a.type !== "map" || !Array.isArray(a.items)) return null;
  return a.items.filter((it) => it && typeof it === "object").map((it) => ({ label: String(it.label || ""),
    countries: (Array.isArray(it.countries) ? it.countries : []).map((x) => String((x && x.name) || "")).filter(Boolean) }));
}
async function routeSolution(c) {
  const body = await readJson(c.request);
  const code = normalizeCode(body.code);
  if (!isValidCode(code)) throw sheetNotFound();
  const { attempt, receivedAt } = validateSolutionMeta(body);
  const [sh, sub] = await c.db.batch([
    c.db.prepare("SELECT s.tasks, c.final AS ck, so.final AS sol FROM sheets s LEFT JOIN sheet_checklists c ON c.sheet_code=s.code " +
      "LEFT JOIN sheet_solutions so ON so.sheet_code=s.code WHERE s.code=?1").bind(code),
    finalStmt(c.db, code, attempt),
  ]);
  const s = firstRow(sh);
  if (!s) throw sheetNotFound();
  const row = firstRow(sub);
  if (!row || row.stage !== "final" || Number(row.received_at) !== receivedAt) throw new HttpError(409, "solution_gone", MSG.solutionGone);
  if (receivedAt <= c.now - REPLACE_WINDOW_MS) throw new HttpError(409, "solution_expired", MSG.solutionExpired);
  const tasks = parseTasks(s.tasks), ckAll = checklistOut(s.ck, tasks.length), soAll = solutionOut(s.sol, tasks.length);
  // seit dem Bestätigen geänderte Aufgaben (stale, Live-Bearbeiten): ohne Punkte bzw. Musterlösung, bis die Lehrkraft neu bestätigt
  const ck = ckAll && { ...ckAll, tasks: ckAll.tasks.map((t, i) => ({ ...t, points: ckPoints(ckAll, i) })) };
  const so = soAll && { ...soAll, tasks: soAll.tasks.map((t) => (soAll.stale && soAll.stale.includes(t.n) ? { ...t, text: "" } : t)) };
  const solution = so && solutionFilled(so) ? { ai: so.ai, tasks: so.tasks, sachlage: so.sachlage, terms: so.terms } : null;
  const gaps = tasks.map((t) => (checkKind(t, []) === "gap" ? gapSolutionWords(t) : null)), maps = tasks.map(mapSolution);
  // abschließen, sobald Lösungen ausgeliefert werden, die vorher nicht zu sehen waren (die Checkliste ist ohnehin öffentlich)
  if (row.final_at == null && (solution || gaps.some(Boolean) || maps.some(Boolean)))
    await c.db.prepare("UPDATE submissions SET final_at=?1 WHERE id=?2 AND final_at IS NULL").bind(c.now, row.id).run();
  // tids: Kennungen der Aufgaben – hat die Lehrkraft das Blatt seit der Abgabe geändert, ordnet die Seite die Lösungen darüber zu
  return json({ ok: true, checklist: ck ? { ai: ck.ai, tasks: ck.tasks } : null, solution, gaps, maps, tids: tidsOf(tasks) }, 200, { "Cache-Control": "no-store" });
}

// Abgabe (stage "final") oder Erstversuch (stage "first", sobald eine weitere Aufgabe zum ersten Mal von der KI geprüft ist; ein
// weiterer Erstversuch derselben Bearbeitung ersetzt den vorigen, dieselbe Zeile). Mit derselben attempt-Kennung ersetzt die
// Abgabe den Erstversuch derselben Bearbeitung; ein Erstversuch überschreibt nie eine Abgabe, und nachdem die Lösungen geholt wurden
// (final_at, POST /api/solution; ältere Abgaben: nach der finalen KI-Rückmeldung) ersetzt auch eine neue Abgabe sie nicht mehr. Der Server
// sieht nur den Umschlag. stage „feedback2“ (ältere, noch gecachte Seiten reichten damit die finale Rückmeldung nach) ersetzt nichts.
async function routeSubmit(c) {
  const body = await readJson(c.request);
  const code = normalizeCode(body.code);
  if (!isValidCode(code)) throw sheetNotFound();
  // Umschläge über LIMITS.envelopeBytes (bis LIMITS.photoEnvelopeBytes) nur für Blätter mit Foto-Aufgabe oder Argumentationswippe – Fotos und
  // Bilder der Wippen stecken in der verschlüsselten Abgabe. Ob das Blatt eine hat, sieht D1 nur bei einem so großen Umschlag nach (CASE:
  // sonst kein JSON-Parsen).
  const envelope = validateEnvelope(body.envelope, LIMITS.photoEnvelopeBytes), big = envelope.length > LIMITS.envelopeBytes;
  const { stage, attempt, replace, receivedAt } = validateSubmitMeta(body);
  const [sh, cnt, ex, pv] = await c.db.batch([
    c.db.prepare("SELECT CASE WHEN ?2 AND json_valid(tasks) THEN EXISTS(SELECT 1 FROM json_each(sheets.tasks) WHERE json_extract(value,'$.answer.type') IN ('photo','wippe')) ELSE 0 END AS photo, version, edit_until FROM sheets WHERE code=?1")
      .bind(code, big ? 1 : 0),
    // Umfang je Blatt samt der gespeicherten finalen Rückmeldungen
    c.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(length(envelope)+COALESCE(length(final_env),0)),0) AS bytes FROM submissions WHERE sheet_code=?1").bind(code),
    // die Zeile dieser Bearbeitung (Erstversuch bzw. Abgabe) – nie der laufende Zwischenstand (stage "live", eine eigene Zeile)
    attempt ? c.db.prepare("SELECT id, stage, received_at, final_at, final_env IS NOT NULL AS has_final FROM submissions WHERE sheet_code=?1 AND attempt=?2 AND stage<>'live' ORDER BY id DESC LIMIT 1").bind(code, attempt)
      : c.db.prepare("SELECT 1 AS x WHERE 0"),
    settingStmt(c.db, "privacy"),   // Löschfrist jetzt (nicht beim Öffnen des Blattes): die Bestätigungsseite nennt das Löschdatum
  ]);
  const sheetRow = firstRow(sh);
  if (!sheetRow) throw sheetNotFound();
  if (big && !Number(sheetRow.photo)) throw new InputError("Die Abgabe ist zu groß.", "too_large", 413);   // wie validateEnvelope, nichts gezählt
  // „feedback2“ einer älteren, noch gecachten Seite: nie ersetzen, nie anlegen, nicht zählen. kept = zu genau dieser Abgabe (Kennung,
  // Eingang) liegt die finale Rückmeldung schon beim Server (die ältere Seite sagt dann nichts weiter), sonst gone
  const old = attempt ? firstRow(ex) : null;
  if (replace) return json(old && old.stage === "final" && Number(old.received_at) === receivedAt && Number(old.has_final) ? { ok: true, kept: true } : { ok: true, gone: true });
  // Abgabe (nicht der Erstversuch – er trägt die Kennungen der Aufgaben und wird nach jeder Prüfung ersetzt): nicht, während die Lehrkraft
  // das Blatt bearbeitet, und nur zur jetzigen Fassung (sonst lädt die Seite erst die neue) – nichts gezählt
  if (stage === "final") sheetGate(sheetRow, body, c.now);
  // Zu dieser Abgabe wurden schon die Lösungen geholt (bzw. bei älteren Abgaben die finale KI-Rückmeldung geliefert): abgeschlossen – eine
  // neue Abgabe derselben Bearbeitung ersetzt sie nicht mehr (nichts gezählt). Ein verspäteter Erstversuch bleibt wirkungslos (kept).
  if (stage === "final" && old && old.stage === "final" && old.final_at != null) throw new HttpError(409, "final_locked", MSG.finalLocked);
  await countAll(c, [{ kind: "submit" }, { kind: "submit_bytes", weight: envelope.length }]);   // nur gültige Abgaben zählen
  const retentionDays = (privacyOut(parseSetting(firstRow(pv))) || {}).retentionDays || null;   // null = keine automatische Löschung
  const prev = old;
  if (prev) {
    if (prev.stage === "final" && stage === "first") return json({ ok: true, id: Number(prev.id), receivedAt: c.now, kept: true, retentionDays });   // Abgabe bleibt
    // atomar nur, solange sie nicht abgeschlossen ist: wurden die Lösungen gerade dazwischen geholt, bleibt der angekommene Umschlag. Die
    // Abgabe ersetzt auch den laufenden Zwischenstand derselben Bearbeitung (er verschwindet aus der Liste der Lehrkraft)
    const [u] = await c.db.batch([c.db.prepare("UPDATE submissions SET envelope=?1, received_at=?2, stage=?3 WHERE id=?4 AND final_at IS NULL").bind(envelope, c.now, stage, prev.id),
      ...(stage === "final" ? [dropLiveStmt(c.db, code, attempt, prev.id)] : [])]);
    if (!u.meta || !u.meta.changes) throw new HttpError(409, "final_locked", MSG.finalLocked);
    return json({ ok: true, id: Number(prev.id), receivedAt: c.now, replaced: prev.stage, retentionDays });
  }
  const use = firstRow(cnt) || {};
  if ((use.n || 0) >= LIMITS.submissionsPerSheet || (use.bytes || 0) + envelope.length > LIMITS.sheetBytes)
    throw new HttpError(409, "too_many_submissions", MSG.tooMany);
  const [r] = await c.db.batch([c.db.prepare("INSERT INTO submissions(sheet_code,received_at,envelope,stage,attempt) VALUES(?1,?2,?3,?4,?5)").bind(code, c.now, envelope, stage, attempt),
    ...(stage === "final" && attempt ? [dropLiveStmt(c.db, code, attempt, 0)] : [])]);
  return json({ ok: true, id: r.meta ? r.meta.last_row_id : null, receivedAt: c.now, retentionDays });
}
// Die Abgabe ersetzt den laufenden Zwischenstand derselben Bearbeitung – erst NACH dem Speichern der Abgabe im selben Batch (eine Transaktion);
// nur, wenn die Abgabe wirklich angekommen ist (UPDATE: dieselbe Zeile ist jetzt final; INSERT: es gibt eine finale Zeile)
const dropLiveStmt = (db, code, attempt, id) => db.prepare("DELETE FROM submissions WHERE sheet_code=?1 AND attempt=?2 AND stage='live' AND " +
  "EXISTS(SELECT 1 FROM submissions WHERE sheet_code=?1 AND attempt=?2 AND stage='final'" + (id ? " AND id=?3" : "") + ")").bind(code, attempt, ...(id ? [id] : []));

/* ---------- Laufender Zwischenstand (Einzelarbeit, Wunsch der Lehrkraft vom 10.12.2026) ----------
 * POST /api/progress {code, attempt, envelope}: Der Browser schickt den Stand einer Einzelarbeit alle 30 s, wenn er sich geändert hat –
 * verschlüsselt für die Lehrkraft wie eine Abgabe (Angaben, Antworten, Tippzeiten; ohne Fotos), stage "live", eine Zeile je Bearbeitung
 * (attempt). Die Lehrkraft sieht ihn grau in ihrer Liste. Die Abgabe derselben Bearbeitung ersetzt ihn (dropLiveStmt); ein Erstversuch nicht
 * (eigene Zeile). Gelöscht wird er sonst mit der Löschfrist (received_at = letztes Speichern) oder von der Lehrkraft.
 * Gedrosselt je Zeile (LIMITS.progressGapMs: früher → skipped, nichts geschrieben); gezählt nur das Anlegen (progress_new); Grenzen je Blatt
 * wie bei Abgaben. Nach der Abgabe dieser Bearbeitung → done (nichts gespeichert). Keine Sperre während des Live-Bearbeitens der Lehrkraft. */
async function routeProgress(c) {
  const body = await readJson(c.request);
  const code = normalizeCode(body.code);
  if (!isValidCode(code)) throw sheetNotFound();
  const envelope = validateEnvelope(body.envelope);   // höchstens LIMITS.envelopeBytes – ohne Fotos
  const { attempt } = validateProgressMeta(body);
  const [sh, rows, cnt] = await c.db.batch([
    c.db.prepare("SELECT 1 AS x FROM sheets WHERE code=?1").bind(code),
    c.db.prepare("SELECT id, stage, received_at FROM submissions WHERE sheet_code=?1 AND attempt=?2").bind(code, attempt),
    c.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(length(envelope)+COALESCE(length(final_env),0)),0) AS bytes FROM submissions WHERE sheet_code=?1").bind(code),
  ]);
  if (!firstRow(sh)) throw sheetNotFound();
  const list = rows.results || [];
  if (list.some((r) => r.stage === "final")) return json({ ok: true, done: true });
  const live = list.find((r) => r.stage === "live");
  if (live) {
    if (Number(live.received_at) > c.now - LIMITS.progressGapMs) return json({ ok: true, skipped: true, receivedAt: Number(live.received_at) });
    await c.db.prepare("UPDATE submissions SET envelope=?1, received_at=?2 WHERE id=?3 AND stage='live'").bind(envelope, c.now, live.id).run();
    return json({ ok: true, receivedAt: c.now });
  }
  const use = firstRow(cnt) || {};
  if ((use.n || 0) >= LIMITS.submissionsPerSheet || (use.bytes || 0) + envelope.length > LIMITS.sheetBytes)
    throw new HttpError(409, "too_many_submissions", MSG.tooMany);
  await countAll(c, [{ kind: "progress_new" }]);
  // höchstens eine Zeile je Bearbeitung, nie nach der Abgabe (zwei fast gleichzeitige Anfragen, eine Abgabe dazwischen)
  await c.db.prepare("INSERT INTO submissions(sheet_code,received_at,envelope,stage,attempt) SELECT ?1,?2,?3,'live',?4 " +
    "WHERE NOT EXISTS(SELECT 1 FROM submissions WHERE sheet_code=?1 AND attempt=?4 AND stage IN ('live','final'))").bind(code, c.now, envelope, attempt).run();
  return json({ ok: true, receivedAt: c.now });
}

/* ---------- Online gesicherter Zwischenstand (Wunsch des Betreibers vom 24.11.2026) ----------
 * Nur wenn Schüler:innen im Schreibbereich auf „Zwischenstand sichern (online und als PDF-Datei)“ klicken, schickt der Browser den
 * Datensatz der Zwischenstand-PDF verschlüsselt hierher; die PDF nennt den Zwischenstand-Code, mit dem er sich auf der Startseite wieder
 * laden lässt (ohne Datei). Schlüssel und Kennung leitet der Browser aus dem Code ab – der Server sieht weder den Code noch den Inhalt,
 * kennt keinen Namen und speichert unter sha256(Kennung): Blatt-Code, Zeitpunkt, Größe, Umschlag. Ein Code je Bearbeitung: erneutes
 * Sichern ersetzt die Zeile. Gelöscht: 30 Tage nach dem letzten Sichern (cleanupStatements), mit dem Blatt, auf Wunsch des Browsers
 * (nach der Abgabe). Grenzen: je IP (draft, draft_bytes), je Blatt (draftsPerSheet, draftSheetBytes); unbekannte Kennungen zählen wie
 * unbekannte Codes (lookup_miss). */
const draftKey = (id) => sha256Hex("draft|" + id);
async function routeDraftPut(c) {
  const body = await readJson(c.request);
  const id = validateDraftId(body.id), code = normalizeCode(body.code);
  if (!isValidCode(code)) throw sheetNotFound();
  const envelope = validateDraftEnvelope(body.envelope, LIMITS.photoEnvelopeBytes), big = envelope.length > LIMITS.envelopeBytes;
  const key = await draftKey(id);
  const [sh, cnt, ex] = await c.db.batch([
    // wie routeSubmit: mehr als envelopeBytes nur bei Blättern mit Foto-Aufgabe (die Fotos stecken im Zwischenstand)
    c.db.prepare("SELECT CASE WHEN ?2 AND json_valid(tasks) THEN EXISTS(SELECT 1 FROM json_each(sheets.tasks) WHERE json_extract(value,'$.answer.type')='photo') ELSE 0 END AS photo FROM sheets WHERE code=?1")
      .bind(code, big ? 1 : 0),
    c.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(bytes),0) AS bytes FROM drafts WHERE sheet_code=?1").bind(code),
    c.db.prepare("SELECT sheet_code, bytes FROM drafts WHERE id=?1").bind(key),
  ]);
  const sheetRow = firstRow(sh);
  if (!sheetRow) throw sheetNotFound();
  if (big && !Number(sheetRow.photo)) throw new InputError("Der Zwischenstand ist zu groß für das Online-Speichern.", "too_large", 413);
  const old = firstRow(ex), use = firstRow(cnt) || {};
  if (old && old.sheet_code !== code) throw new InputError("Der Zwischenstand-Code ist ungültig.", "bad_request");   // Kennung gehört zu einem anderen Blatt
  if (!old && (use.n || 0) >= LIMITS.draftsPerSheet) throw new HttpError(409, "too_many_drafts", MSG.draftsFull);
  if ((use.bytes || 0) - (old ? Number(old.bytes) || 0 : 0) + envelope.length > LIMITS.draftSheetBytes) throw new HttpError(409, "too_many_drafts", MSG.draftsFull);
  await countAll(c, [{ kind: "draft" }, { kind: "draft_bytes", weight: envelope.length }]);
  // nur, solange das Blatt existiert (sonst bliebe eine verwaiste Zeile, wenn es inzwischen gelöscht wurde)
  const r = await c.db.prepare(
    "INSERT INTO drafts(id,sheet_code,saved_at,bytes,data) SELECT ?1,?2,?3,?4,?5 WHERE EXISTS(SELECT 1 FROM sheets WHERE code=?2) " +
    "ON CONFLICT(id) DO UPDATE SET saved_at=excluded.saved_at, bytes=excluded.bytes, data=excluded.data WHERE drafts.sheet_code=excluded.sheet_code")
    .bind(key, code, c.now, envelope.length, envelope).run();
  if (!r.meta || !r.meta.changes) throw sheetNotFound();
  return json({ ok: true, savedAt: c.now, expiresAt: c.now + DRAFT_KEEP_MS, days: LIMITS.draftDays });
}
// POST /api/draft/load {id} → {code, savedAt, expiresAt, envelope}. Der Umschlag wird als Text eingefügt (kein JSON.parse von bis zu 1 MB).
async function routeDraftLoad(c) {
  const body = await readJson(c.request);
  const key = await draftKey(validateDraftId(body.id));
  const row = await c.db.prepare(
    "SELECT d.sheet_code, d.saved_at, d.data FROM drafts d WHERE d.id=?1 AND d.saved_at>=?2 AND EXISTS(SELECT 1 FROM sheets WHERE code=d.sheet_code)")
    .bind(key, c.now - DRAFT_KEEP_MS).first();
  if (!row) { await countFailure(c, "lookup_miss"); throw new HttpError(404, "draft_not_found", MSG.draftGone); }
  const savedAt = Number(row.saved_at);
  return respond('{"ok":true,"code":' + JSON.stringify(row.sheet_code) + ',"savedAt":' + savedAt + ',"expiresAt":' + (savedAt + DRAFT_KEEP_MS) +
    ',"days":' + LIMITS.draftDays + ',"envelope":' + row.data + "}");
}
// DELETE /api/draft {id} – nach der Abgabe räumt der Browser den Online-Stand ab (wer die Kennung hat, darf löschen)
async function routeDraftDelete(c) {
  const body = await readJson(c.request);
  const key = await draftKey(validateDraftId(body.id));
  const r = await c.db.prepare("DELETE FROM drafts WHERE id=?1").bind(key).run();
  return json({ ok: true, deleted: (r.meta && r.meta.changes) || 0 });
}

/* ---------- Live-Gruppenarbeit (Wunsch des Betreibers vom 24.11.2026; Durable Object LiveRoom in live.js) ----------
 * Bei Partner- und Gruppenarbeit arbeiten alle Geräte der Gruppe live am selben Stand. Die Gruppensprecherin bzw. der Gruppensprecher
 * bekommt im Browser ein zufälliges Zugangswort und einen Zahlencode; daraus (und dem Blatt-Code) leitet der Browser eine Raum-Kennung
 * (64 Hex, geht an den Server) und einen Schlüssel ab (verlässt ihn nie). Der Server sieht also weder Zugangswort noch Zahlencode und
 * speichert im Raum nur verschlüsselte Werte. Ein Raum = ein Durable Object, benannt nach rid = sha256("live|Code|Kennung"), in der
 * EU (jurisdiction "eu"). Das Verzeichnis live_rooms (D1) sorgt dafür, dass Zugangswort + Zahlencode je Blatt nur einmal vergeben sind
 * (409 room_taken → der Browser würfelt neu), begrenzt die Räume je Blatt und erlaubt das Löschen mit dem Blatt.
 *   POST /api/live/create {code, room, meta} – Raum anlegen (meta = verschlüsselte Angaben der Gruppe)
 *   POST /api/live/join {code, room}         – gibt es den Raum? (unbekannt zählt wie ein unbekannter Code) → {createdAt, submitted}
 *   GET  /api/live/ws?code=…&room=…[&sv=n]   – WebSocket zum Raum (Protokoll siehe live.js); ohne D1-Abfrage, damit das Neuverbinden
 *                                              nichts kostet. Gibt es den Raum nicht (mehr), schließt er mit Code 4404. sv = Stand des
 *                                              Blattes im Gerät – nur wenn er neuer ist als der des Raums, sieht der Raum in D1 nach.
 * Fällt der Baustein aus (Tagesgrenzen des kostenlosen Tarifs), antworten die Routen mit 503 live_unavailable – alles andere läuft weiter. */
const liveRid = (code, room) => sha256Hex("live|" + code + "|" + room);
function liveStub(env, rid) {
  if (!env.LIVE) throw new HttpError(503, "live_unavailable", MSG.liveOff);
  const ns = env.LIVE;
  if (typeof ns.jurisdiction === "function") {
    // Speicherung und Ausführung in der EU. Nur lokal (wrangler dev) gibt es keine Jurisdiktionen („… not implemented in workerd“):
    // dort der einfache Namensraum. Jeder andere Fehler bleibt ein Fehler – sonst läge derselbe Raum plötzlich unter einer anderen Kennung.
    try { const eu = ns.jurisdiction("eu"); return eu.get(eu.idFromName(rid)); }
    catch (e) { if (!/not implemented in workerd/i.test(String((e && e.message) || ""))) throw new HttpError(503, "live_unavailable", MSG.liveOff); }
  }
  return ns.get(ns.idFromName(rid));
}
const liveFetch = (env, rid, path, init) => liveStub(env, rid).fetch(new Request("https://live" + path, init));
async function liveCall(env, rid, path, init) {
  try { return await liveFetch(env, rid, path, init); }
  catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(503, "live_unavailable", MSG.liveOff); }
}
function liveRoomParam(v) {
  if (typeof v !== "string" || !ROOM_RE.test(v)) throw new InputError("Zugangswort oder Zahlencode sind ungültig.", "bad_request");
  return v;
}
async function routeLiveCreate(c) {
  const body = await readJson(c.request);
  const code = normalizeCode(body.code);
  if (!isValidCode(code)) throw sheetNotFound();
  const room = liveRoomParam(body.room);
  if (!isLiveValue(body.meta, LIVE.metaValue)) throw new InputError("Die Angaben der Gruppe fehlen oder sind zu lang.", "bad_request");
  const rid = await liveRid(code, room);
  const [sh, cnt] = await c.db.batch([
    // Aufgabenzahl und Foto-Aufgaben (größere Werte) für den Raum – in SQL, ohne die Aufgaben im Worker zu parsen
    c.db.prepare("SELECT escape_id, version, CASE WHEN json_valid(tasks) THEN json_array_length(tasks) ELSE 0 END AS n, " +
      "CASE WHEN json_valid(tasks) THEN (SELECT json_group_array(key) FROM json_each(sheets.tasks) WHERE json_extract(value,'$.answer.type')='photo') ELSE '[]' END AS photo, " +
      // Kennungen der Aufgaben (Live-Bearbeiten: der Raum ordnet seine Werte nach einer Änderung darüber neu zu)
      "CASE WHEN json_valid(tasks) THEN (SELECT json_group_array(COALESCE(json_extract(value,'$.tid'),'n'||(key+1))) FROM json_each(sheets.tasks)) ELSE '[]' END AS tids " +
      "FROM sheets WHERE code=?1").bind(code),
    c.db.prepare("SELECT COUNT(*) AS n FROM live_rooms WHERE sheet_code=?1").bind(code),
  ]);
  const s = firstRow(sh);
  if (!s) throw sheetNotFound();
  if (s.escape_id) throw new InputError(MSG.liveNoGroup, "bad_request");   // Finale eines Escape-Rooms: nur Einzelarbeit
  if (((firstRow(cnt) || {}).n || 0) >= LIMITS.liveRoomsPerSheet) throw new HttpError(409, "too_many_rooms", MSG.liveFull);
  liveStub(c.env, rid);   // ohne Baustein gleich 503, bevor etwas gezählt oder eingetragen wird
  await countAll(c, [{ kind: "live_create" }]);
  const ins = await c.db.prepare("INSERT INTO live_rooms(rid,sheet_code,created_at) SELECT ?1,?2,?3 WHERE EXISTS(SELECT 1 FROM sheets WHERE code=?2) ON CONFLICT(rid) DO NOTHING")
    .bind(rid, code, c.now).run();
  if (!ins.meta || !ins.meta.changes) throw new HttpError(409, "room_taken", MSG.liveTaken);
  let photo = [], tids = null; try { photo = JSON.parse(s.photo || "[]").map(Number); tids = JSON.parse(s.tids || "[]").map(String); } catch {}
  let r;
  try { r = await liveFetch(c.env, rid, "/init", { method: "POST", body: JSON.stringify({ code, rid, n: Number(s.n), photo, meta: body.meta, sv: Number(s.version) || 1, tids }) }); }
  catch { r = null; }
  if (!r || !r.ok) {
    if (r && r.status === 409) throw new HttpError(409, "room_taken", MSG.liveTaken);   // Raum gibt es schon (Verzeichnis-Zeile fehlte)
    await c.db.prepare("DELETE FROM live_rooms WHERE rid=?1").bind(rid).run().catch(() => {});
    throw new HttpError(503, "live_unavailable", MSG.liveOff);
  }
  const made = await r.json().catch(() => null);
  return json({ ok: true, createdAt: (made && made.createdAt) || c.now, idleDays: LIVE.idleDays });
}
async function routeLiveJoin(c) {
  const body = await readJson(c.request);
  const code = normalizeCode(body.code);
  if (!isValidCode(code)) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  const rid = await liveRid(code, liveRoomParam(body.room));
  const row = await c.db.prepare("SELECT 1 AS x FROM live_rooms r WHERE r.rid=?1 AND r.sheet_code=?2 AND EXISTS(SELECT 1 FROM sheets WHERE code=?2)").bind(rid, code).first();
  const miss = async () => { await countFailure(c, "lookup_miss"); return new HttpError(404, "room_not_found", MSG.liveGone); };
  if (!row) throw await miss();
  const r = await liveCall(c.env, rid, "/info");
  if (r.status === 404) {   // Raum hat sich selbst gelöscht (30 Tage ohne Änderung): Verzeichnis nachziehen
    await c.db.prepare("DELETE FROM live_rooms WHERE rid=?1").bind(rid).run().catch(() => {});
    throw await miss();
  }
  if (!r.ok) throw new HttpError(503, "live_unavailable", MSG.liveOff);
  const info = await r.json();
  return json({ ok: true, createdAt: info.createdAt, submitted: !!info.submitted, idleDays: LIVE.idleDays });
}
async function routeLiveWs(c) {
  if ((c.request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") throw new HttpError(426, "upgrade_required", "Hier wird eine WebSocket-Verbindung erwartet.");
  const url = new URL(c.request.url);
  const code = normalizeCode(url.searchParams.get("code") || "");
  if (!isValidCode(code)) throw sheetNotFound();
  const rid = await liveRid(code, liveRoomParam(url.searchParams.get("room")));
  // sv = Stand des Blattes, den das Gerät geladen hat: nur wenn er neuer ist als der des Raums, sieht der Raum in D1 nach
  const sv = Number(url.searchParams.get("sv"));
  return liveCall(c.env, rid, "/ws" + (Number.isSafeInteger(sv) && sv >= 1 ? "?sv=" + sv : ""), { headers: c.request.headers });
}

/* ---------- Checkliste (zu jedem Feibeitsblatt, auch zum Finale eines Escape-Rooms) ----------
 * Die KI schlägt aus Aufgaben, Material und den Erwartungen der Lehrkraft einmal je Blatt Punkte vor (draft, nur für die Lehrkraft – die
 * Seite fragt beim Anlegen jedes Blattes danach; aus Unterricks kommt die Checkliste gleich bestätigt mit); erst was die Lehrkraft bestätigt
 * (final), gilt: Grundlage des KI-Feedbacks (ohne bestätigte Punkte kein KI-Feedback zu einer Text- oder Tabellenaufgabe), in der
 * Lösungs-PDF und öffentlich (z. B. über den QR-Code des Notfall-Feibeitsblattes). Die KI bekommt nur Inhalte der Lehrkraft – keine
 * Antworten, keine Daten von Schüler:innen (deshalb auch kein Abgleich der Empfänger wie beim Feedback). grade = Jahrgangsstufe der
 * Lerngruppe (für die Sprache der KI). */
const checklistStmt = (db, code) => db.prepare("SELECT draft, final, updated_at FROM sheet_checklists WHERE sheet_code=?1").bind(code);
// Speichern nur, solange das Blatt existiert (sonst bliebe eine verwaiste Zeile, wenn es inzwischen gelöscht wurde)
const saveDraftStmt = (db, code, draft, now, table = "sheet_checklists") => db.prepare(
  "INSERT INTO " + table + "(sheet_code,draft,final,updated_at) SELECT ?1,?2,NULL,?3 WHERE EXISTS(SELECT 1 FROM sheets WHERE code=?1) " +
  "ON CONFLICT(sheet_code) DO UPDATE SET draft=excluded.draft, updated_at=excluded.updated_at").bind(code, JSON.stringify(draft), now);
const saveFinalStmt = (db, code, final, now, table = "sheet_checklists") => db.prepare(
  "INSERT INTO " + table + "(sheet_code,draft,final,updated_at) SELECT ?1,NULL,?2,?3 WHERE EXISTS(SELECT 1 FROM sheets WHERE code=?1) " +
  "ON CONFLICT(sheet_code) DO UPDATE SET draft=NULL, final=excluded.final, updated_at=excluded.updated_at").bind(code, JSON.stringify(final), now);
const emptyChecklist = (n, ai, grade) => ({ v: 1, ai, ...(isGrade(grade) ? { grade } : {}), tasks: Array.from({ length: n }, (_, i) => ({ n: i + 1, points: [] })) });
const aiFeedbackOf = (tasks, ck) => tasks.some((t, i) => !!checkKind(t, ckPoints(ck, i)));   // gibt es (mit dieser Checkliste) KI-Feedback?
// KI-Fehler beim Vorschlag (Checkliste, Lösungsteil) → ausführliche Meldung für die Lehrkraft (wie beim Verbindungstest)
function teacherAiFail(err, refund, noAiMsg) {
  if (AI_REFUND.has(err.code)) refund();
  if (err.code === "NO_KEY" || err.code === "CONFIG" || err.code === "NO_MODEL") return new HttpError(503, "ai_not_configured", err.message || noAiMsg, { aiCode: err.code });
  if (AI_WAIT[err.code]) return new HttpError(429, "ai_busy", err.message, { aiCode: err.code, retryAfter: retryAfterOfErr(err) });
  if (err.code === "DAILY_LIMIT" && err.accountWide) return new HttpError(503, "ai_quota", MSG.ckQuota, { aiCode: err.code });
  return new HttpError(502, "ai_error", err.message, { aiCode: err.code });
}
async function teacherEntries(c, aiRow, noAiMsg) {
  const entries = activeEntries(await aiConfig(c.env, aiRow));   // erster Anbieter, danach die Reserve-KI
  if (!entries.length) throw new HttpError(503, "ai_not_configured", noAiMsg);
  const skipOf = skipReader(c);
  if (await quotaBlocked(entries, skipOf)) throw new HttpError(503, "ai_quota", MSG.ckQuota, { aiCode: "DAILY_LIMIT" });
  return { entries, skipOf };
}
const gradeOfBody = (body) => {
  if (body.grade == null) return null;
  if (!isGrade(body.grade)) throw new InputError("Bitte wählen Sie eine Jahrgangsstufe zwischen " + LIMITS.gradeMin + " und " + LIMITS.gradeMax + ".");
  return body.grade;
};

// GET …/sheets/:code/checklist → {checklist: {draft, final, updatedAt} | null, aiFeedback, aiReady, ckTasks}: aiFeedback = mit der bestätigten
// Checkliste gibt es KI-Feedback (dann sagt das gedruckte Blatt, dass es digital KI-Feedback gibt), aiReady = ein KI-Dienst ist nutzbar,
// ckTasks = Nummern der Aufgaben, die Punkte haben können (Text, Tabelle, Foto, Argumentationswippe – dort nur eigene Punkte zu den festen)
async function routeChecklistGet(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const [sh, ck, st] = await c.db.batch([c.db.prepare("SELECT tasks, version FROM sheets WHERE code=?1").bind(code), checklistStmt(c.db, code), settingStmt(c.db, "ai")]);
  const s = firstRow(sh);
  if (!s) throw sheetGone();
  const tasks = parseTasks(s.tasks), row = firstRow(ck);
  const checklist = row ? { draft: checklistOut(row.draft, tasks.length), final: checklistOut(row.final, tasks.length), updatedAt: Number(row.updated_at) || null } : null;
  return json({ ok: true, checklist, aiFeedback: aiFeedbackOf(tasks, checklist && checklist.final), aiReady: activeEntries(await aiConfig(c.env, firstRow(st))).length > 0,
    ckTasks: tasks.flatMap((t, i) => (ckTask(t) || checkKind(t, []) === "wippe" ? [i + 1] : [])), version: Number(s.version) || 1 });
}

// POST …/sheets/:code/checklist {force?, grade?} – die KI schlägt einmal vor: Gibt es schon einen Entwurf oder eine bestätigte Checkliste,
// fragt der Server ohne force nicht erneut. Ohne Text-, Tabellen- oder Foto-Aufgabe: leerer Entwurf ohne KI (noAi). Das Ergebnis wird als
// Entwurf gespeichert; eine bestätigte Checkliste (final) bleibt unverändert, bis die Lehrkraft neu bestätigt.
async function routeChecklistPost(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const body = (await readJson(c.request, true)) || {};
  if (body.force != null && typeof body.force !== "boolean") throw new InputError("Ungültige Anfrage.");
  const [sh, ck, st] = await c.db.batch([c.db.prepare("SELECT tasks FROM sheets WHERE code=?1").bind(code), checklistStmt(c.db, code), settingStmt(c.db, "ai")]);
  const s = firstRow(sh);
  if (!s) throw sheetGone();
  const tasks = parseTasks(s.tasks), row = firstRow(ck) || {};
  const draft = checklistOut(row.draft, tasks.length), final = checklistOut(row.final, tasks.length);
  const grade = gradeOfBody(body) ?? (final && final.grade) ?? (draft && draft.grade) ?? null;
  const noAi = !tasks.some(ckTask);
  if (!body.force && (draft || final)) return json({ ok: true, draft, final, generated: false, ...(noAi ? { noAi: true } : {}) });
  const save = async (d) => { const r = await saveDraftStmt(c.db, code, d, c.now).run(); if (!r.meta || !r.meta.changes) throw sheetGone(); return d; };
  const { messages, nrs } = buildChecklistMessages(tasks, grade);
  if (!nrs.length) return json({ ok: true, draft: await save(emptyChecklist(tasks.length, false, grade)), final, generated: false, noAi: true });
  const { entries, skipOf } = await teacherEntries(c, firstRow(st), MSG.ckNoAi);
  const refund = await countAll(c, [{ kind: "checklist" }]);   // erst zählen, wenn die Anfrage wirklich zur KI geht
  const { out, err } = await askAI(c, entries, skipOf, messages,
    { temperature: 0.2, geminiSchema: CHECKLIST_SCHEMA_GEMINI, accept: checklistAcceptor(nrs), outTokens: Math.min(4096, 400 + 250 * nrs.length) });
  if (!out) throw teacherAiFail(err, refund, MSG.ckNoAi);
  const map = normalizeChecklist(out.json, nrs), d = emptyChecklist(tasks.length, true, grade);
  for (const t of d.tasks) t.points = map.get(t.n) || [];
  return json({ ok: true, draft: await save(d), final, generated: true });
}

// Bestätigen von Checkliste bzw. Lösungsteil: sheetVersion = Stand des Blattes, zu dem die Nummern gehören (die Seite schickt ihn mit;
// Unterricks bisher nicht) – inzwischen anders veröffentlicht → 409, damit Punkte nicht bei der falschen Aufgabe landen
function sheetVersionGate(sh, body) {
  if (body && body.sheetVersion != null && body.sheetVersion !== (Number(sh.version) || 1)) throw new HttpError(409, "edit_changed", MSG.editChanged);
}
// PUT …/sheets/:code/checklist {ai, grade?, tasks, sheetVersion?} – speichert die geprüfte Checkliste (final, ab jetzt Grundlage des KI-Feedbacks und
// öffentlich) und verwirft den Entwurf; geänderte Aufgaben (stale) gelten damit wieder
async function routeChecklistPut(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const body = await readJson(c.request);
  // Aufgaben mit Argumentationswippe (dort weniger eigene Punkte – drei feste kommen dazu); in SQL, ohne die Aufgaben im Worker zu parsen
  const sh = await c.db.prepare("SELECT json_array_length(tasks) AS n, version, CASE WHEN json_valid(tasks) THEN (SELECT json_group_array(key + 1) " +
    "FROM json_each(sheets.tasks) WHERE json_extract(value,'$.answer.type')='wippe') ELSE '[]' END AS wippe FROM sheets WHERE code=?1").bind(code).first();
  if (!sh) throw sheetGone();
  sheetVersionGate(sh, body);
  let small = [];
  try { small = JSON.parse(sh.wippe || "[]"); } catch {}
  const v = validateChecklist(body, Number(sh.n) || 0, new Set(Array.isArray(small) ? small : [])), final = { v: 1, ...v };
  const r = await saveFinalStmt(c.db, code, final, c.now).run();
  if (!r.meta || !r.meta.changes) throw sheetGone();
  return json({ ok: true, final, updatedAt: c.now });
}

// GET /api/sheet/:code/checklist – öffentlich (Ziel des QR-Codes): nur die bestätigte Checkliste mit Titel und reinem Aufgabentext,
// nie der Entwurf und nie die Aufträge an die KI. Unbekannte Codes zählen wie beim Blatt; ein Blatt ohne Checkliste nicht.
async function routePublicChecklist(c, codeRaw) {
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  const [sh, ck] = await c.db.batch([
    c.db.prepare("SELECT code, title, tasks FROM sheets WHERE code=?1").bind(code),
    c.db.prepare("SELECT final FROM sheet_checklists WHERE sheet_code=?1").bind(code),
  ]);
  const s = firstRow(sh);
  if (!s) { await countFailure(c, "lookup_miss"); throw sheetNotFound(); }
  const tasks = parseTasks(s.tasks), fin = checklistOut((firstRow(ck) || {}).final, tasks.length);
  if (!fin) throw new HttpError(404, "no_checklist", MSG.noChecklist);
  // Argumentationswippe: wippe = true – die Seite zeigt die festen Punkte (WIPPE_FIXED) vor den eigenen der Lehrkraft
  return json({ ok: true, code: s.code, title: s.title, ai: fin.ai, tasks: tasks.map((t, i) => Object.assign({ n: i + 1, text: String(t.text || ""), points: ckPoints(fin, i) },
    checkKind(t, []) === "wippe" ? { wippe: true } : null)) });
}

/* ---------- Lösungsteil der Lösungs-PDF (Wunsch der Lehrkraft vom 02.12.2026) ----------
 * Musterlösung je Aufgabe, „Informationen zur Sachlage“ und Fachbegriffe: die KI schlägt einmal je Blatt vor (nach dem Bestätigen der
 * Checkliste – die Musterlösungen erfüllen ihre Punkte; aus Unterricks kommt der Lösungsteil gleich bestätigt mit), die Lehrkraft prüft,
 * ändert und bestätigt. Schüler:innen bekommen den bestätigten Lösungsteil erst nach ihrer Abgabe (POST /api/solution). */
const solutionStmt = (db, code) => db.prepare("SELECT draft, final, updated_at FROM sheet_solutions WHERE sheet_code=?1").bind(code);
// GET …/sheets/:code/solution → {solution: {draft, final, updatedAt} | null, aiReady, checklist: {final, grade}}
async function routeSolutionGet(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const [sh, so, ck, st] = await c.db.batch([c.db.prepare("SELECT tasks FROM sheets WHERE code=?1").bind(code), solutionStmt(c.db, code), checklistStmt(c.db, code), settingStmt(c.db, "ai")]);
  const s = firstRow(sh);
  if (!s) throw sheetGone();
  const n = parseTasks(s.tasks).length, row = firstRow(so), cr = firstRow(ck) || {};
  const ckFinal = checklistOut(cr.final, n), ckDraft = checklistOut(cr.draft, n);
  return json({ ok: true, solution: row ? { draft: solutionOut(row.draft, n), final: solutionOut(row.final, n), updatedAt: Number(row.updated_at) || null } : null,
    aiReady: activeEntries(await aiConfig(c.env, firstRow(st))).length > 0,
    checklist: { final: !!ckFinal, grade: (ckFinal && ckFinal.grade) || (ckDraft && ckDraft.grade) || null } });
}
// POST …/sheets/:code/solution {force?, grade?} – Vorschlag der KI (mit der bestätigten, sonst der vorgeschlagenen Checkliste) als Entwurf;
// ohne force nicht erneut, wenn es schon einen Entwurf oder einen bestätigten Lösungsteil gibt
async function routeSolutionPost(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const body = (await readJson(c.request, true)) || {};
  if (body.force != null && typeof body.force !== "boolean") throw new InputError("Ungültige Anfrage.");
  const [sh, so, ck, st] = await c.db.batch([c.db.prepare("SELECT tasks FROM sheets WHERE code=?1").bind(code), solutionStmt(c.db, code), checklistStmt(c.db, code), settingStmt(c.db, "ai")]);
  const s = firstRow(sh);
  if (!s) throw sheetGone();
  const tasks = parseTasks(s.tasks), n = tasks.length, row = firstRow(so) || {}, cr = firstRow(ck) || {};
  const draft = solutionOut(row.draft, n), final = solutionOut(row.final, n);
  if (!body.force && (draft || final)) return json({ ok: true, draft, final, generated: false });
  const ckUse = checklistOut(cr.final, n) || checklistOut(cr.draft, n);
  const grade = gradeOfBody(body) ?? (ckUse && ckUse.grade) ?? null;
  const { entries, skipOf } = await teacherEntries(c, firstRow(st), MSG.solNoAi);
  const refund = await countAll(c, [{ kind: "checklist" }]);
  const { messages, nrs } = buildSolutionMessages(tasks, ckUse, grade);
  const { out, err } = await askAI(c, entries, skipOf, messages,
    { temperature: 0.3, geminiSchema: SOLUTION_SCHEMA_GEMINI, accept: solutionAcceptor(nrs), outTokens: Math.min(8192, 1400 + 450 * nrs.length) });
  if (!out) throw teacherAiFail(err, refund, MSG.solNoAi);
  const sol = normalizeSolution(out.json, nrs);
  const d = { v: 1, ai: true, tasks: tasks.map((_, i) => ({ n: i + 1, text: sol.tasks.get(i + 1) || "" })), sachlage: sol.sachlage, terms: sol.terms };
  const r = await saveDraftStmt(c.db, code, d, c.now, "sheet_solutions").run();
  if (!r.meta || !r.meta.changes) throw sheetGone();
  return json({ ok: true, draft: d, final, generated: true });
}
// PUT …/sheets/:code/solution {ai, tasks, sachlage, terms} – speichert den geprüften Lösungsteil (final) und verwirft den Entwurf
async function routeSolutionPut(c, codeRaw) {
  await requireTeacher(c);
  const code = codeParam(codeRaw);
  if (!isValidCode(code)) throw sheetGone();
  const body = await readJson(c.request);
  const sh = await c.db.prepare("SELECT json_array_length(tasks) AS n, version FROM sheets WHERE code=?1").bind(code).first();
  if (!sh) throw sheetGone();
  sheetVersionGate(sh, body);
  const final = { v: 1, ...validateSolutionPart(body, Number(sh.n) || 0) };
  const r = await saveFinalStmt(c.db, code, final, c.now, "sheet_solutions").run();
  if (!r.meta || !r.meta.changes) throw sheetGone();
  return json({ ok: true, final, updatedAt: c.now });
}

/* ---------- Routing ---------- */
const ROUTES = [
  ["/api/health", { GET: async () => json({ ok: true, service: "feibeitsblatt" }) }, { noDb: true }],
  ["/api/privacy", { GET: routePublicPrivacy }],
  [/^\/api\/sheet\/([^/]+)$/, { GET: routePublicSheet }],
  [/^\/api\/sheet\/([^/]+)\/images\/([^/]+)$/, { GET: routePublicImage }],
  [/^\/api\/sheet\/([^/]+)\/files\/([^/]+)$/, { GET: routePublicFile }],
  [/^\/api\/sheet\/([^/]+)\/checklist$/, { GET: routePublicChecklist }],
  [/^\/api\/sheet\/([^/]+)\/v$/, { GET: routeSheetVersion }],
  ["/api/feedback", { POST: routeFeedback }],
  ["/api/solution", { POST: routeSolution }],
  ["/api/submit", { POST: routeSubmit }],
  ["/api/progress", { POST: routeProgress }],
  ["/api/draft", { PUT: routeDraftPut, DELETE: routeDraftDelete }],
  ["/api/draft/load", { POST: routeDraftLoad }],
  ["/api/live/create", { POST: routeLiveCreate }],
  ["/api/live/join", { POST: routeLiveJoin }],
  ["/api/live/ws", { GET: routeLiveWs }, { noDb: true }],
  ["/api/teacher/door", { POST: routeDoor }],
  ["/api/teacher/setup", { POST: routeSetup }],
  ["/api/teacher/login", { POST: routeLogin }],
  ["/api/teacher/password", { POST: routePassword }],
  ["/api/teacher/sheets", { GET: routeSheetsList, POST: routeSheetCreate }],
  [/^\/api\/teacher\/sheets\/([^/]+)$/, { GET: routeSheetGet, DELETE: routeSheetDelete, PUT: routeSheetPublish }],
  [/^\/api\/teacher\/sheets\/([^/]+)\/edit$/, { POST: routeEditStart, DELETE: routeEditCancel }],
  [/^\/api\/teacher\/sheets\/([^/]+)\/submissions$/, { GET: routeSubmissionsList, DELETE: routeSubmissionsDelete }],
  [/^\/api\/teacher\/sheets\/([^/]+)\/images$/, { POST: routeImageUpload }],
  [/^\/api\/teacher\/sheets\/([^/]+)\/files$/, { POST: routeFileUpload }],
  [/^\/api\/teacher\/sheets\/([^/]+)\/checklist$/, { GET: routeChecklistGet, POST: routeChecklistPost, PUT: routeChecklistPut }],
  [/^\/api\/teacher\/sheets\/([^/]+)\/solution$/, { GET: routeSolutionGet, POST: routeSolutionPost, PUT: routeSolutionPut }],
  ["/api/teacher/ai", { GET: routeAiGet, PUT: routeAiPut }],
  ["/api/teacher/ai/test", { POST: routeAiTest }],
  ["/api/teacher/privacy", { GET: routePrivacyGet, PUT: routePrivacyPut }],
];
function match(path) {
  for (const [pat, handlers, opts] of ROUTES) {
    if (typeof pat === "string") { if (pat === path) return { handlers, params: [], opts: opts || {} }; continue; }
    const m = pat.exec(path);
    if (m) return { handlers, params: m.slice(1), opts: opts || {} };
  }
  return null;
}

async function handleApi(request, env, ctx, path) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...API_HEADERS, "Access-Control-Max-Age": "86400" } });
  const route = match(path);
  if (!route) return fail(404, "not_found", MSG.notFound);
  const handler = route.handlers[request.method];
  if (!handler) return fail(405, "method_not_allowed", MSG.method);
  if (Number(request.headers.get("content-length")) > LIMITS.bodyBytes) return fail(413, "too_large", MSG.tooLarge);
  const c = {
    request, env, db: env.DB, now: Date.now(),
    ip: ipKey(request.headers.get("CF-Connecting-IP") || "local"),
    waitUntil: (p) => { if (ctx && ctx.waitUntil) ctx.waitUntil(p); },
  };
  if (!route.opts.noDb) {
    await ensureSchema(c.db);
    // gelegentlich aufräumen – Rückfall, falls der tägliche Zeitplan fehlt (z. B. Cron-Kontingent des Kontos voll)
    if (Math.random() < 0.02) c.waitUntil(c.db.batch(cleanupStatements(c.db, c.now)).catch(() => {}));
  }
  return handler(c, ...route.params);
}

export default {
  // Täglich (Cron Trigger in wrangler.jsonc, 02:17 UTC): Löschfrist anwenden und aufräumen. now = geplanter Zeitpunkt (lokal per
  // /cdn-cgi/local/scheduled?cron=…&time=… testbar). Fehler nicht abfangen: ein gescheiterter Lauf erscheint im Dashboard unter
  // „Past Cron Events“ (ohne Inhalte – Protokolle sind abgeschaltet).
  async scheduled(controller, env) {
    const now = Number(controller && controller.scheduledTime) || Date.now();
    await ensureSchema(env.DB);
    await env.DB.batch([...cleanupStatements(env.DB, now), ...stagedCleanup(env.DB, now)]);
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
    if (path !== "/api" && !path.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      return await handleApi(request, env, ctx, path);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.code, e.message, e.extra);
      if (e instanceof InputError) return fail(e.status, e.code, e.message);
      const m = String((e && e.message) || "");
      if (/free tier|daily row (read|write) limit|exceeded D1/i.test(m)) return fail(503, "db_limit", MSG.dbLimit);
      // Datenbank voll („Exceeded maximum DB size“ laut Cloudflare-Doku; SQLite: „database or disk is full“)
      if (/maximum (db|database) size|database or disk is full|SQLITE_FULL|storage limit/i.test(m)) return fail(503, "db_full", MSG.dbFull);
      console.error("Feibeitsblatt: unerwarteter Fehler", (e && e.name) || "Error", m.slice(0, 200));   // ohne Nutzdaten
      return fail(500, "server_error", MSG.server);
    }
  },
};
