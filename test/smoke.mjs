// smoke.mjs – API-Durchlauf gegen einen echten `wrangler dev --local` (lokale D1) und die Mock-KI.
//
//   node test/smoke.mjs        (SMOKE_PORT=8811, SMOKE_MOCK_PORT=8812, SMOKE_STATE=.wrangler/smoke-state)
//
// Startet selbst: Build (dist/), Mock-KI und wrangler dev mit frischem Zustand; beendet beides am Ende.
// Die Krypto-Helfer (exakt SPEC §2) sind exportiert und auch für andere Tests nutzbar.
import { spawn } from "node:child_process";
import { readFile, rm, readdir, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { makePng } from "./png.mjs";

const subtle = globalThis.crypto.subtle;
const te = new TextEncoder(), td = new TextDecoder();
export const b64 = (u8) => Buffer.from(u8 instanceof ArrayBuffer ? new Uint8Array(u8) : u8).toString("base64");
export const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));

/* ---------- Krypto wie im Browser (SPEC §2) ---------- */
export async function deriveTeacherKeys(password, kdf) {
  const base = await subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const master = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(kdf.salt), iterations: kdf.iterations }, base, 256);
  const hk = await subtle.importKey("raw", master, "HKDF", false, ["deriveBits", "deriveKey"]);
  const encKey = await subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode("feibeitsblatt/enc/v1") },
    hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const authRaw = await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode("feibeitsblatt/auth/v1") }, hk, 256);
  return { encKey, authKey: b64(authRaw) };
}
export async function sealPrivateKey(encKey, pkcs8) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), ct: b64(await subtle.encrypt({ name: "AES-GCM", iv }, encKey, pkcs8)) };
}
export async function openPrivateKey(encKey, encPrivateKey) {
  const pkcs8 = await subtle.decrypt({ name: "AES-GCM", iv: unb64(encPrivateKey.iv) }, encKey, unb64(encPrivateKey.ct));
  return subtle.importKey("pkcs8", pkcs8, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
}
export async function createTeacher(password, iterations = 600000) {
  const kdf = { salt: b64(crypto.getRandomValues(new Uint8Array(16))), iterations };
  const { encKey, authKey } = await deriveTeacherKeys(password, kdf);
  const pair = await subtle.generateKey({ name: "RSA-OAEP", modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
  const publicKey = b64(await subtle.exportKey("spki", pair.publicKey));
  const pkcs8 = new Uint8Array(await subtle.exportKey("pkcs8", pair.privateKey));
  return { kdf, authKey, encKey, publicKey, pkcs8, privateKey: pair.privateKey, encPrivateKey: await sealPrivateKey(encKey, pkcs8) };
}
export async function makeEnvelope(publicKeyB64, payload) {
  const pub = await subtle.importKey("spki", unb64(publicKeyB64), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  const k = await subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: "AES-GCM", iv }, k, te.encode(JSON.stringify(payload)));
  const ek = await subtle.encrypt({ name: "RSA-OAEP" }, pub, await subtle.exportKey("raw", k));
  return { v: 1, ek: b64(ek), iv: b64(iv), ct: b64(ct) };
}
export async function openEnvelope(privateKey, env) {
  const raw = await subtle.decrypt({ name: "RSA-OAEP" }, privateKey, unb64(env.ek));
  const k = await subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  return JSON.parse(td.decode(await subtle.decrypt({ name: "AES-GCM", iv: unb64(env.iv) }, k, unb64(env.ct))));
}

/* Online gesicherter Zwischenstand: Kennung und Schlüssel aus dem Zwischenstand-Code (8 Zeichen), genau wie im Browser –
   PBKDF2-HMAC-SHA256 (600 000 Iterationen, Passwort "feibeitsblatt/draft/v1|" + Code, Salt "feibeitsblatt/draft/v1"), daraus per
   HKDF-SHA256 die Kennung (64 Hex, geht an den Server) und der AES-GCM-Schlüssel (verlässt den Browser nie). */
export async function deriveDraftKeys(code8, iterations = 600000) {
  const base = await subtle.importKey("raw", te.encode("feibeitsblatt/draft/v1|" + code8), "PBKDF2", false, ["deriveBits"]);
  const master = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: te.encode("feibeitsblatt/draft/v1"), iterations }, base, 256);
  const hk = await subtle.importKey("raw", master, "HKDF", false, ["deriveBits", "deriveKey"]);
  const idRaw = await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode("feibeitsblatt/draft/id/v1") }, hk, 256);
  const key = await subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode("feibeitsblatt/draft/enc/v1") },
    hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { id: Buffer.from(idRaw).toString("hex"), key };
}
export async function sealDraft(key, record) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { v: 1, iv: b64(iv), ct: b64(await subtle.encrypt({ name: "AES-GCM", iv }, key, te.encode(JSON.stringify(record)))) };
}
export async function openDraft(key, env) {
  return JSON.parse(td.decode(await subtle.decrypt({ name: "AES-GCM", iv: unb64(env.iv) }, key, unb64(env.ct))));
}

/* Live-Gruppenarbeit: Raum-Kennung und Schlüssel aus Blatt-Code, Zugangswort und Zahlencode, genau wie im Browser –
   PBKDF2-HMAC-SHA256 (600 000 Iterationen, Passwort "feibeitsblatt/live/v1|" + Code + "|" + Zugangswort + "|" + Zahlencode, Salt
   "feibeitsblatt/live/v1"), daraus per HKDF-SHA256 die Raum-Kennung (64 Hex, geht an den Server) und der AES-GCM-Schlüssel (verlässt
   den Browser nie). Jeder Wert im Raum ist Base64(IV 12 Byte ‖ AES-GCM-Chiffrat) über UTF-8-JSON. */
export async function deriveLiveKeys(code6, word, number, iterations = 600000) {
  const base = await subtle.importKey("raw", te.encode("feibeitsblatt/live/v1|" + code6 + "|" + word + "|" + number), "PBKDF2", false, ["deriveBits"]);
  const master = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: te.encode("feibeitsblatt/live/v1"), iterations }, base, 256);
  const hk = await subtle.importKey("raw", master, "HKDF", false, ["deriveBits", "deriveKey"]);
  const idRaw = await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode("feibeitsblatt/live/id/v1") }, hk, 256);
  const key = await subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode("feibeitsblatt/live/enc/v1") },
    hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { room: Buffer.from(idRaw).toString("hex"), key };
}
export async function sealLive(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, te.encode(JSON.stringify(value))));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  return b64(all);
}
export async function openLive(key, text) {
  const all = unb64(text);
  return JSON.parse(td.decode(await subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, key, all.slice(12))));
}
// WebSocket zum Raum (Node ≥ 22 hat WebSocket eingebaut): Nachrichten der Reihe nach, until(pred) überspringt andere
export function liveSocket(url) {
  const ws = new WebSocket(url), q = [], waiters = [];
  const s = { ws, closed: null };
  const push = (m) => { const w = waiters.shift(); if (w) w(m); else q.push(m); };
  ws.addEventListener("message", (e) => push(typeof e.data === "string" && e.data[0] === "{" ? JSON.parse(e.data) : e.data));
  s.closedP = new Promise((res) => ws.addEventListener("close", (e) => { s.closed = { code: e.code, reason: e.reason }; res(s.closed); }));
  s.opened = new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", () => rej(new Error("WebSocket-Fehler: " + url.replace(/\?.*/, "")))); });
  s.next = (ms = 8000) => (q.length ? Promise.resolve(q.shift()) : new Promise((res, rej) => {
    const w = (m) => { clearTimeout(t); res(m); };
    const t = setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) waiters.splice(i, 1); rej(new Error("keine Nachricht vom Raum")); }, ms);
    waiters.push(w);
  }));
  s.until = async (pred) => { for (;;) { const m = await s.next(); if (pred(m)) return m; } };
  s.send = (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m));
  s.close = () => { try { ws.close(); } catch {} };
  return s;
}

/* ---------- Durchlauf ---------- */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UNKNOWN_CODE_MSG = "Zu diesem Code gibt es kein Feibeitsblatt. Bitte prüfe den Code.";

async function filesUnder(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await filesUnder(p))); else out.push(p);
  }
  return out;
}

async function main() {
  const PORT = Number(process.env.SMOKE_PORT || 8811), MOCK_PORT = Number(process.env.SMOKE_MOCK_PORT || 8812);
  const STATE = process.env.SMOKE_STATE || join(ROOT, ".wrangler", "smoke-state");
  const BASE = "http://127.0.0.1:" + PORT;
  const SECRET = b64(crypto.getRandomValues(new Uint8Array(32)));
  let wrangler = null, mock = null, log = "";
  let step = "Start";
  const ok = (name) => console.log("  ✓ " + name);

  const cleanup = async () => {
    if (wrangler && wrangler.exitCode == null) {
      try { process.kill(-wrangler.pid, "SIGTERM"); } catch {}
      for (let i = 0; i < 50 && wrangler.exitCode == null; i++) await sleep(100);
      try { process.kill(-wrangler.pid, "SIGKILL"); } catch {}
      for (let i = 0; i < 50; i++) {   // warten, bis der Port wirklich frei ist
        try { await fetch("http://127.0.0.1:" + (process.env.SMOKE_PORT || 8811) + "/api/health", { signal: AbortSignal.timeout(300) }); } catch { break; }
        await sleep(100);
      }
    }
    if (mock) await mock.close();
  };
  process.on("SIGINT", () => cleanup().then(() => process.exit(130)));

  try {
    step = "Build";
    await new Promise((resolve, reject) => {
      const b = spawn(process.execPath, [join(ROOT, "scripts", "build.mjs")], { stdio: "inherit" });
      b.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("Build fehlgeschlagen"))));
    });
    await rm(STATE, { recursive: true, force: true });
    await mkdir(STATE, { recursive: true });

    step = "Mock-KI";
    const { startMockAI, expectedCheck, expectedChecklist, expectedHint, expectedSolution } = await import(pathToFileURL(join(ROOT, "test", "mock-ai.mjs")).href);
    const { WIPPE_FIXED } = await import(pathToFileURL(join(ROOT, "worker", "ai.js")).href);
    mock = await startMockAI({ port: MOCK_PORT });
    // Erwartete Ergebnisse einer Prüfung gegen die bestätigte Checkliste: Altformat {covered, missing} (ältere Seiten, Anfrage ohne v)
    const NO_CK_NOTE = "Zu dieser Aufgabe hat deine Lehrkraft (noch) keine Checkliste bestätigt – deshalb gibt es hier kein KI-Feedback.";
    const OLD_NOTE = { covered: [], missing: [], note: "Zu dieser Aufgabe gibt es kein KI-Feedback." };
    const oldResults = (cks, answers) => cks.map((p, i) => {
      if (!p || !p.length) return OLD_NOTE;
      const ok = expectedCheck(p, answers[i]);
      return { covered: p.filter((_, k) => ok[k]), missing: p.filter((_, k) => !ok[k]) };
    });

    step = "wrangler dev";
    wrangler = spawn(join(ROOT, "node_modules", ".bin", "wrangler"),
      ["dev", "--local", "--ip", "127.0.0.1", "--port", String(PORT), "--persist-to", STATE, "--show-interactive-dev-session=false",
        // läuft daneben schon ein wrangler dev (z. B. die E2E-Tests), ist dessen Inspektor-Port belegt: SMOKE_INSPECTOR_PORT setzen
        ...(process.env.SMOKE_INSPECTOR_PORT ? ["--inspector-port", process.env.SMOKE_INSPECTOR_PORT] : []),
        "--var", "SETTINGS_SECRET:" + SECRET],
      { cwd: ROOT, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" }, stdio: ["ignore", "pipe", "pipe"] });
    wrangler.stdout.on("data", (d) => { log += d; });
    wrangler.stderr.on("data", (d) => { log += d; });
    const t0 = Date.now();
    for (;;) {
      if (wrangler.exitCode != null) throw new Error("wrangler dev beendet:\n" + log.slice(-3000));
      try { const r = await fetch(BASE + "/api/health"); if (r.ok) break; } catch {}
      if (Date.now() - t0 > 120000) throw new Error("wrangler dev nicht bereit:\n" + log.slice(-3000));
      await sleep(300);
    }
    ok("wrangler dev bereit nach " + Math.round((Date.now() - t0) / 1000) + " s");

    const api = async (method, path, body, { auth, headers = {}, rawBody } = {}) => {
      const h = { ...headers };
      if ((body !== undefined || rawBody !== undefined) && !h["content-type"]) h["content-type"] = "application/json";
      if (auth) h.authorization = "Bearer " + auth;
      const init = { method, headers: h, body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined };
      if (rawBody instanceof ReadableStream) init.duplex = "half";
      const r = await fetch(BASE + path, init);
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch {}
      return { status: r.status, headers: r.headers, text, json };
    };
    const expectErr = (res, status, code, msg) => {
      assert.equal(res.status, status, step + ": HTTP " + res.status + " " + res.text.slice(0, 300));
      assert.equal(res.json && res.json.ok, false);
      assert.equal(res.json.code, code);
      assert.equal(typeof res.json.error, "string");
      if (msg) assert.equal(res.json.error, msg);
    };
    let doorFails = 0, authFails = 0, misses = 0, feedbackCount = 0, submitCount = 0;

    step = "Allgemein";
    let r = await api("GET", "/api/gibtsnicht");
    expectErr(r, 404, "not_found");
    assert.equal(r.headers.get("content-type"), "application/json; charset=utf-8");
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("access-control-allow-origin"), "*");
    ok("unbekannte Route → 404 JSON mit Sicherheits-/CORS-Headern");
    r = await api("OPTIONS", "/api/submit", undefined, { headers: { origin: "https://example.org", "access-control-request-method": "POST", "access-control-request-headers": "content-type, authorization" } });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get("access-control-allow-origin"), "*");
    assert.match(r.headers.get("access-control-allow-headers"), /Authorization/);
    assert.match(r.headers.get("access-control-allow-methods"), /DELETE/);
    ok("OPTIONS → 204 mit CORS-Headern");
    r = await fetch(BASE + "/");
    const html = await r.text();
    assert.equal(r.status, 200);
    assert.equal(html, await readFile(join(ROOT, "dist", "index.html"), "utf8"));
    assert.match(r.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    // eingebettete YouTube-Videos: frame-src nur youtube-nocookie.com – im Header UND im Meta-Tag (am Worker gelten beide)
    assert.match(r.headers.get("content-security-policy") || "", /(^|; )frame-src https:\/\/www\.youtube-nocookie\.com(;|$)/);
    assert.match(html, /<meta http-equiv="Content-Security-Policy" content="[^"]*; frame-src https:\/\/www\.youtube-nocookie\.com;/);
    assert.equal(r.headers.get("referrer-policy"), "no-referrer");
    assert.equal((await fetch(BASE + "/_headers")).status, 404, "_headers darf nicht ausgeliefert werden");
    ok("GET / liefert dist/index.html mit Sicherheits-Headern aus _headers (die selbst nicht abrufbar ist)");
    expectErr(await api("POST", "/api/teacher/door", undefined, { rawBody: "{kaputt" }), 400, "bad_json");
    expectErr(await api("GET", "/api/feedback"), 405, "method_not_allowed");
    ok("ungültiges JSON → 400 bad_json, falsche Methode → 405");
    r = await api("POST", "/api/submit", undefined, { rawBody: JSON.stringify({ code: "ABC234", pad: "x".repeat(1100 * 1024) }) });
    expectErr(r, 413, "too_large");
    const big = new Uint8Array(1100 * 1024).fill(32);
    const stream = new ReadableStream({ start(c) { for (let i = 0; i < big.length; i += 65536) c.enqueue(big.subarray(i, i + 65536)); c.close(); } });
    expectErr(await api("POST", "/api/feedback", undefined, { rawBody: stream }), 413, "too_large");
    ok("Body > 1 MB → 413 (mit und ohne Content-Length)");

    step = "Tür";
    r = await api("POST", "/api/teacher/door", { doorCode: "0000" }); doorFails++;
    expectErr(r, 403, "wrong_code", UNKNOWN_CODE_MSG);
    r = await api("POST", "/api/teacher/door", { doorCode: "1104" });
    assert.deepEqual(r.json, { ok: true, setup: false, kdf: null });
    ok("Türcode falsch → 403 (Meldung wie unbekannter Code), richtig → setup:false");

    step = "Einrichtung";
    const PASSWORD = "Korrektes Pferd Batterie 1104";
    const T = await createTeacher(PASSWORD);
    expectErr(await api("GET", "/api/teacher/ai", undefined, { auth: T.authKey }), 409, "not_setup");
    const setupBody = { doorCode: "1104", authKey: T.authKey, kdf: T.kdf, publicKey: T.publicKey, encPrivateKey: T.encPrivateKey };
    r = await api("POST", "/api/teacher/setup", { ...setupBody, doorCode: "9999" }); doorFails++;
    expectErr(r, 403, "wrong_code");
    expectErr(await api("POST", "/api/teacher/setup", { ...setupBody, publicKey: "QUJD" }), 400, "bad_request");
    expectErr(await api("POST", "/api/teacher/setup", { ...setupBody, kdf: { salt: T.kdf.salt, iterations: 1000 } }), 400, "bad_request");
    r = await api("POST", "/api/teacher/setup", setupBody);
    assert.deepEqual(r.json, { ok: true }, r.text);
    expectErr(await api("POST", "/api/teacher/setup", setupBody), 409, "already_setup");
    r = await api("POST", "/api/teacher/door", { doorCode: " 1104 " });
    assert.deepEqual(r.json, { ok: true, setup: true, kdf: T.kdf });
    ok("Passwort festlegen (PBKDF2 600 000 → HKDF, RSA-OAEP 3072), zweites Setup → 409");

    step = "Anmeldung";
    const again = await deriveTeacherKeys(PASSWORD, r.json.kdf);
    assert.equal(again.authKey, T.authKey);
    r = await api("POST", "/api/teacher/login", undefined, { auth: again.authKey });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.publicKey, T.publicKey);
    assert.deepEqual(r.json.kdf, T.kdf);
    let privateKey = await openPrivateKey(again.encKey, r.json.encPrivateKey);
    const wrong = await deriveTeacherKeys("falsches Passwort", T.kdf);
    r = await api("POST", "/api/teacher/login", undefined, { auth: wrong.authKey }); authFails++;
    expectErr(r, 401, "unauthorized", "Passwort falsch.");
    expectErr(await api("GET", "/api/teacher/sheets"), 401, "unauthorized");
    ok("Anmeldung: privater Schlüssel entschlüsselbar; falsches Passwort → 401");

    step = "KI-Einstellungen";
    let auth = T.authKey;
    r = await api("GET", "/api/teacher/ai", undefined, { auth });
    // Vorauswahl Workers AI, aber erst nach „Speichern“ aktiv
    assert.equal(r.json.provider, "cloudflare"); assert.equal(r.json.hasKey, false); assert.equal(r.json.keyHint, ""); assert.equal(r.json.ready, false); assert.equal(r.json.saved, false);
    // Workers AI lokal: das Binding steht in wrangler.jsonc, gespeichert wird ohne Schlüssel; jeder Aufruf scheitert mit Hinweis (kein Konto nötig)
    r = await api("PUT", "/api/teacher/ai", { provider: "cloudflare", model: "" }, { auth });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.ready, true); assert.equal(r.json.warning, undefined); assert.equal(r.json.keyHint, "");
    r = await api("POST", "/api/teacher/ai/test", undefined, { auth });
    expectErr(r, 502, "ai_error"); assert.match(r.json.error, /lokalen Entwicklung/); assert.equal(r.json.aiCode, "CONFIG");
    {   // Empfänger für den Datenschutzhinweis; Feedback lokal → 503 ai_not_configured
      const t = await api("POST", "/api/teacher/sheets", { title: "Workers AI", tasks: [{ text: "Frage", solution: "- Licht" }] }, { auth });
      assert.equal(t.status, 200, t.text);
      assert.equal((await api("PUT", "/api/teacher/sheets/" + t.json.code + "/checklist", { ai: false, tasks: [{ n: 1, points: ["Du nennst das Licht."] }] }, { auth })).status, 200);
      r = await api("GET", "/api/sheet/" + t.json.code);
      assert.deepEqual(r.json.sheet.aiRecipients, [{ id: "cloudflare", label: "Cloudflare, Inc. (San Francisco, USA) – betreibt auch den Server, der die Abgaben speichert",
        transfer: "EU-US Data Privacy Framework, ersatzweise Standardvertragsklauseln" }]);
      r = await api("POST", "/api/feedback", { code: t.json.code, answers: ["Licht"] }); feedbackCount++;
      expectErr(r, 503, "ai_not_configured");
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + t.json.code, undefined, { auth })).status, 200);
    }
    r = await api("PUT", "/api/teacher/ai", { provider: "groq", model: "" }, { auth });   // zurück: ohne Schlüssel nicht nutzbar
    assert.equal(r.status, 200, r.text); assert.equal(r.json.hasKey, false); assert.equal(r.json.saved, true);
    expectErr(await api("PUT", "/api/teacher/ai", { provider: "custom", model: "", baseUrl: "http://example.com/v1", apiKey: "test" }, { auth }), 400, "bad_request");
    expectErr(await api("PUT", "/api/teacher/ai", { provider: "unbekannt", model: "" }, { auth }), 400, "bad_request");
    expectErr(await api("POST", "/api/teacher/ai/test", undefined, { auth }), 400, "ai_not_configured");
    r = await api("PUT", "/api/teacher/ai", { provider: "custom", model: "", baseUrl: mock.url, apiKey: "test" }, { auth });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.hasKey, true); assert.equal(r.json.keyHint, "…test"); assert.equal(r.json.warning, undefined);
    assert.deepEqual(r.json.fallbacks, ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "qwen/qwen3-32b"]);   // whisper aussortiert
    assert.equal(r.text.includes('"test"'), false, "API-Schlüssel darf die API nie verlassen");
    r = await api("GET", "/api/teacher/ai", undefined, { auth });
    assert.equal(r.json.provider, "custom"); assert.equal(r.json.baseUrl, mock.url); assert.equal(r.json.hasKey, true); assert.equal(r.json.keyHint, "…test");
    r = await api("PUT", "/api/teacher/ai", { provider: "custom", model: "", baseUrl: mock.url }, { auth });   // ohne apiKey: alter bleibt
    assert.equal(r.json.hasKey, true);
    mock.reset();
    r = await api("POST", "/api/teacher/ai/test", undefined, { auth });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.sample, "Verbindung steht."); assert.equal(r.json.model, "openai/gpt-oss-120b"); assert.equal(r.json.provider, "custom");
    assert.equal(mock.state.requests.length, 1);
    ok("KI: Vorauswahl Workers AI nicht aktiv; gespeichert ohne Schlüssel, lokal → CONFIG mit Hinweis, Empfänger Cloudflare; custom + Mock speichern (keyHint …test, Ausweich-Liste), Test → sample");
    // Eine finale KI-Rückmeldung nach der Abgabe (und damit ihre Wartezeit) gibt es seit dem 02.12.2026 nicht mehr
    assert.equal("finalWaitSec" in (await api("GET", "/api/teacher/ai", undefined, { auth })).json, false);
    expectErr(await api("PUT", "/api/teacher/final-wait", { waitSec: 60 }, { auth }), 404, "not_found");
    ok("Wartezeit auf die finale KI-Rückmeldung entfällt: PUT /api/teacher/final-wait → 404, keine finalWaitSec");

    step = "Feibeitsblatt anlegen";
    const tasks = [
      { text: "Erkläre, wie Pflanzen Energie gewinnen.", solution: "- Photosynthese findet in den Chloroplasten statt\n- Licht wird als Energiequelle benötigt\n- Sauerstoff entsteht als Nebenprodukt" },
      { text: "Was hat dir heute am besten gefallen?", solution: "" },
      { text: "Warum trocknet eine Pfütze?", solution: "Achte darauf, ob die Verdunstung durch Wärme erklärt wird. Verrate die Lösung nicht." },   // Vorschläge für die Checkliste
    ];
    // bestätigte Checkliste (Schritt „Öffentlicher Abruf“): die Mock-KI hält einen Punkt für erfüllt, wenn die Antwort sein letztes
    // bedeutungstragendes Wort enthält – Chloroplasten, Licht, Sauerstoff, Wärme
    const CK_MAIN = [["Du nennst die Chloroplasten.", "Du nennst das Licht.", "Du nennst den Sauerstoff."], [], ["Du erklärst die Verdunstung durch Wärme."]];
    expectErr(await api("POST", "/api/teacher/sheets", { title: "x", tasks: [] }, { auth }), 400, "bad_request");
    expectErr(await api("POST", "/api/teacher/sheets", { title: "x", tasks: Array.from({ length: 31 }, () => ({ text: "a" })) }, { auth }), 400, "bad_request");
    expectErr(await api("POST", "/api/teacher/sheets", { title: "x", tasks: [{ text: "   ", solution: "a" }] }, { auth }), 400, "bad_request");
    expectErr(await api("POST", "/api/teacher/sheets", { title: "x", tasks: [{ text: "a".repeat(4001) }] }, { auth }), 400, "bad_request");
    r = await api("POST", "/api/teacher/sheets", { title: "", tasks: [{ text: "Nur eine Aufgabe" }] }, { auth });
    assert.match(r.json.title, /^Feibeitsblatt vom \d{2}\.\d{2}\.\d{4}$/);
    const otherCode = r.json.code;
    r = await api("POST", "/api/teacher/sheets", { title: "  Smoke-Test: Pflanzen  ", tasks }, { auth });
    assert.equal(r.status, 200, r.text);
    const code = r.json.code;
    assert.match(code, /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/); assert.match(code, /[A-Z]/); assert.match(code, /[0-9]/);
    assert.equal(r.json.title, "Smoke-Test: Pflanzen");
    r = await api("GET", "/api/teacher/sheets", undefined, { auth });
    assert.equal(r.json.sheets.length, 2);
    assert.equal(r.json.sheets.find((s) => s.code === code).taskCount, 3);
    assert.equal(r.json.sheets.find((s) => s.code === code).submissionCount, 0);
    // ckOpen: Text- und Tabellenaufgaben ohne bestätigten Punkt der Checkliste (noch alle drei); solution: kein bestätigter Lösungsteil
    assert.deepEqual([r.json.sheets.find((s) => s.code === code).ckOpen, r.json.sheets.find((s) => s.code === code).solution], [3, false]);
    r = await api("GET", "/api/teacher/sheets/" + code.toLowerCase(), undefined, { auth });
    assert.deepEqual(r.json.sheet.tasks, tasks.map((t) => ({ ...t, textFmt: [], material: [], videos: [], images: [], files: [], answer: { type: "text" } })));
    ok("Blatt anlegen (Prüfungen, Titel-Vorgabe, Code-Format), Liste und Einzelansicht mit Aufträgen an die KI");

    step = "Bilder zu Aufgaben";
    const png = makePng(640, 400), pngBig = makePng(1200, 900, (x, y) => [x & 255, (y >> 3) & 255, 90]);
    const up = (sheet, task, mode, body, data) => api("POST", "/api/teacher/sheets/" + sheet + "/images",
      { task, mode, data: data !== undefined ? data : Buffer.isBuffer(body) ? body.toString("base64") : body }, { auth });
    expectErr(await api("POST", "/api/teacher/sheets/" + code + "/images", { task: 1, mode: "thumb", data: png.toString("base64") }), 401, "unauthorized");
    expectErr(await up(code, 4, "thumb", png), 400, "bad_request");                 // Aufgabe 4 gibt es nicht
    expectErr(await up(code, 0, "thumb", png), 400, "bad_request");
    expectErr(await up(code, "1", "thumb", png), 400, "bad_request");
    expectErr(await up(code, 1, "huge", png), 400, "bad_request");
    expectErr(await up(code, 1, "thumb", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")), 400, "bad_image");
    expectErr(await up(code, 1, "thumb", null, "kein base64!"), 400, "bad_image");
    expectErr(await up(code, 1, "thumb", null, ""), 400, "bad_image");
    expectErr(await up(code, 1, "thumb", Buffer.concat([png.subarray(0, 33), Buffer.alloc(520 * 1024)])), 413, "too_large");   // > 500 KB
    expectErr(await up("ZZZZZ9", 1, "thumb", png), 404, "not_found");
    r = await up(code, 1, "thumb", png); assert.equal(r.status, 200, r.text);
    const img1 = r.json.image;
    assert.match(img1.id, /^[0-9a-f]{16}$/);
    assert.deepEqual([img1.task, img1.pos, img1.mode, img1.mime, img1.w, img1.h, img1.bytes, img1.alt], [1, 0, "thumb", "image/png", 640, 400, png.length, ""]);
    r = await api("POST", "/api/teacher/sheets/" + code + "/images", { id: img1.id, task: 1, mode: "thumb", data: png.toString("base64") }, { auth });   // Wiederholung → kein Duplikat
    assert.equal(r.status, 200, r.text); assert.deepEqual([r.json.existing, r.json.image.pos], [true, 0]);
    r = await up(code, 1, "inline", pngBig); assert.equal(r.status, 200, r.text); const img2 = r.json.image; assert.equal(img2.pos, 1);
    r = await up(code, 2, "thumb", png); assert.equal(r.status, 200, r.text); const img3 = r.json.image; assert.equal(img3.pos, 0);
    for (let i = 0; i < 3; i++) { r = await up(code, 1, "thumb", png); assert.equal(r.status, 200, r.text); assert.equal(r.json.image.pos, 2 + i); }
    expectErr(await up(code, 1, "thumb", png), 400, "too_many_images");             // höchstens 5 je Aufgabe
    r = await api("GET", "/api/teacher/sheets/" + code, undefined, { auth });
    assert.equal(r.json.sheet.tasks[0].images.length, 5);
    assert.deepEqual(r.json.sheet.tasks[0].images[0], { id: img1.id, mode: "thumb", w: 640, h: 400, alt: "" });
    assert.deepEqual(r.json.sheet.tasks[0].images[1], { id: img2.id, mode: "inline", w: 1200, h: 900, alt: "" });
    assert.deepEqual(r.json.sheet.tasks[1].images, [{ id: img3.id, mode: "thumb", w: 640, h: 400, alt: "" }]);
    assert.deepEqual(r.json.sheet.tasks[2].images, []);
    assert.equal(r.text.includes('"data"'), false);
    r = await api("GET", "/api/sheet/" + code.toLowerCase() + "/images/" + img2.id);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.headers.get("cache-control"), "public, max-age=31536000, immutable");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual([r.json.id, r.json.mime, r.json.w, r.json.h], [img2.id, "image/png", 1200, 900]);
    assert.equal(Buffer.compare(Buffer.from(r.json.data, "base64"), pngBig), 0);
    r = await api("GET", "/api/sheet/" + otherCode + "/images/" + img2.id); expectErr(r, 404, "not_found", "Diese Adresse gibt es nicht.");   // Bild eines anderen Blattes
    r = await api("GET", "/api/sheet/" + code + "/images/0123456789abcdef"); expectErr(r, 404, "not_found", "Diese Adresse gibt es nicht.");
    r = await api("GET", "/api/sheet/" + code + "/images/nope"); expectErr(r, 404, "not_found", "Diese Adresse gibt es nicht.");
    r = await api("GET", "/api/sheet/ZZZZZ9/images/" + img2.id); misses++; expectErr(r, 404, "not_found", UNKNOWN_CODE_MSG);   // unbekannter Code zählt als Fehlgriff
    ok("Bilder: Upload-Prüfungen (Auth, Aufgabe, Art, Base64, Format, Größe, höchstens 5 je Aufgabe), Reihenfolge, Metadaten ohne Bilddaten, öffentlicher Abruf (Base64, cachebar)");

    step = "PDF-Dateien zu Aufgaben";
    const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(600 * 1024, 0x20), Buffer.from("\n%%EOF\n")]);   // 2 Teile
    const CH = 512 * 1024, pdfChunks = Math.ceil(pdf.length / CH);
    const pdfPart = (n) => pdf.subarray(n * CH, Math.min(pdf.length, (n + 1) * CH)).toString("base64");
    const fileId = "0123456789abcd01";
    const fup = (n, extra) => api("POST", "/api/teacher/sheets/" + code + "/files", { id: fileId, task: 2, name: "Arbeitsblatt: Zelle.pdf", bytes: pdf.length, chunks: pdfChunks, n, data: pdfPart(n), ...(extra || {}) }, { auth });
    expectErr(await api("POST", "/api/teacher/sheets/" + code + "/files", { id: fileId, task: 2, name: "x.pdf", bytes: pdf.length, chunks: pdfChunks, n: 0, data: pdfPart(0) }), 401, "unauthorized");
    expectErr(await fup(1), 400, "bad_request");                                   // Teil 1 vor Teil 0
    expectErr(await fup(0, { task: 4 }), 400, "bad_request");                      // Aufgabe 4 gibt es nicht
    expectErr(await fup(0, { data: Buffer.from("kein PDF" + " ".repeat(CH - 8)).toString("base64") }), 400, "bad_file");
    expectErr(await fup(0, { chunks: 1 }), 400, "bad_request");
    expectErr(await api("POST", "/api/teacher/sheets/" + code + "/files", { id: "0123456789abcd02", task: 1, name: "g.pdf", bytes: 7 * 1024 * 1024, chunks: 14, n: 0, data: pdfPart(0) }, { auth }), 413, "too_large");
    r = await fup(0); assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.file, { id: fileId, task: 2, pos: 0, name: "Arbeitsblatt- Zelle.pdf", bytes: pdf.length, chunks: 2, n: 0, complete: false });
    r = await api("GET", "/api/sheet/" + code + "/files/" + fileId); expectErr(r, 404, "not_found");   // unvollständig: kein Download, nicht gelistet
    r = await api("GET", "/api/sheet/" + code); assert.deepEqual(r.json.sheet.tasks[1].files, []);
    r = await fup(1); assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.file, { id: fileId, task: 2, n: 1, chunks: 2, complete: true });
    r = await fup(1); assert.equal(r.status, 200, r.text); assert.equal(r.json.existing, true);   // Wiederholung → kein Duplikat
    r = await fup(0); assert.equal(r.status, 200, r.text); assert.deepEqual([r.json.existing, r.json.file.complete], [true, true]);
    r = await api("GET", "/api/teacher/sheets/" + code, undefined, { auth });
    assert.deepEqual(r.json.sheet.tasks.map((t) => t.files), [[], [{ id: fileId, name: "Arbeitsblatt- Zelle.pdf", bytes: pdf.length }], []]);
    assert.equal(r.text.includes('"data"'), false);
    r = await api("GET", "/api/sheet/" + code.toLowerCase() + "/files/" + fileId);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.headers.get("cache-control"), "public, max-age=31536000, immutable");
    assert.deepEqual([r.json.id, r.json.name, r.json.mime, r.json.bytes, r.json.chunks, r.json.n], [fileId, "Arbeitsblatt- Zelle.pdf", "application/pdf", pdf.length, 2, 0]);
    const r2 = await api("GET", "/api/sheet/" + code + "/files/" + fileId + "?part=1"); assert.equal(r2.status, 200, r2.text);
    assert.equal(Buffer.compare(Buffer.concat([Buffer.from(r.json.data, "base64"), Buffer.from(r2.json.data, "base64")]), pdf), 0);
    r = await api("GET", "/api/sheet/" + code + "/files/" + fileId + "?part=2"); expectErr(r, 404, "not_found", "Diese Adresse gibt es nicht.");
    r = await api("GET", "/api/sheet/" + otherCode + "/files/" + fileId); expectErr(r, 404, "not_found", "Diese Adresse gibt es nicht.");   // Datei eines anderen Blattes
    r = await api("GET", "/api/sheet/ZZZZZ9/files/" + fileId); misses++; expectErr(r, 404, "not_found", UNKNOWN_CODE_MSG);
    ok("PDF-Dateien: gestückelter Upload (Auth, Reihenfolge, Kennung, Größe, Stückelung), erst vollständig gelistet, Download in Teilen (cachebar)");

    step = "Öffentlicher Abruf";
    const display = code.slice(0, 3) + "-" + code.slice(3);
    r = await api("GET", "/api/sheet/" + encodeURIComponent(" " + display.toLowerCase() + " "));
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.sheet.tasks.map((t) => t.text), tasks.map((t) => t.text));
    assert.deepEqual(r.json.sheet.tasks.map((t) => Object.keys(t).sort().join()), Array(3).fill("answer,files,images,material,text,textFmt,videos"));
    assert.equal(r.json.sheet.tasks[0].images.length, 5); assert.deepEqual(r.json.sheet.tasks[1].images, [{ id: img3.id, mode: "thumb", w: 640, h: 400, alt: "" }]); assert.deepEqual(r.json.sheet.tasks.map((t) => t.files), [[], [{ id: fileId, name: "Arbeitsblatt- Zelle.pdf", bytes: pdf.length }], []]);
    assert.equal(r.json.sheet.publicKey, T.publicKey); assert.equal(r.json.sheet.aiProvider, "127.0.0.1:" + MOCK_PORT);
    // KI-Feedback gibt es erst mit der bestätigten Checkliste (Abgleich je Punkt) – auch zu Aufgaben mit Vorschlägen für die Checkliste
    assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [false, []]);
    r = await api("PUT", "/api/teacher/sheets/" + code + "/checklist", { ai: false, tasks: CK_MAIN.map((points, i) => ({ n: i + 1, points })) }, { auth });
    assert.equal(r.status, 200, r.text);
    r = await api("GET", "/api/sheet/" + encodeURIComponent(" " + display.toLowerCase() + " "));
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.sheet.aiFeedback, true);   // mindestens eine Aufgabe mit bestätigten Punkten
    assert.deepEqual(r.json.sheet.aiTasks, [1, 3]);   // Nummern der Aufgaben mit Punkten (nur Ja/Nein, auf Blattebene) – Knöpfe je Aufgabe
    assert.equal(/Du nennst|Du erklärst/.test(r.text), false, "nie die Punkte der Checkliste");
    assert.deepEqual(r.json.sheet.aiRecipients, [{ id: "custom:127.0.0.1:" + MOCK_PORT, label: "127.0.0.1:" + MOCK_PORT + " (Betreiber und Sitz: vom Betreiber dieser Seite zu prüfen)",
      transfer: "vom Betreiber dieser Seite beim Anbieter zu prüfen" }]);   // Empfänger für den Datenschutzhinweis
    // Neuinstallation: Löschfrist 30 Tage als Vorgabe (öffentlich nur die Frist; verantwortlich ist der Betreiber, siehe index.html)
    assert.deepEqual(r.json.sheet.privacy, { retentionDays: 30 });
    assert.equal("finalWaitSec" in r.json.sheet, false);   // keine Wartezeit auf eine finale KI-Rückmeldung mehr
    assert.equal(r.json.sheet.title, "Smoke-Test: Pflanzen");
    for (const t of tasks) if (t.solution) for (const part of t.solution.split("\n")) assert.equal(r.text.includes(part.replace(/^- /, "")), false, "Vorschläge für die Checkliste im öffentlichen JSON!");
    assert.equal(/solution|musterl/i.test(r.text), false);
    r = await api("GET", "/api/sheet/ZZZZZ9"); misses++;
    expectErr(r, 404, "not_found", UNKNOWN_CODE_MSG);
    r = await api("GET", "/api/sheet/1104"); misses++;
    expectErr(r, 404, "not_found", UNKNOWN_CODE_MSG);
    ok("GET /api/sheet: nur Aufgabentexte (keine Vorschläge für die Checkliste, keine Punkte), Schlüssel, Anbieter, KI-Feedback erst mit bestätigter Checkliste; unbekannt → 404");

    step = "Antwortarten";
    {
      const answer = { type: "map", map: "world", items: [
        { id: "kaffee", label: "Kaffee", image: "00000000000000c1", countries: [{ id: "076", name: "Brasilien" }, { id: "704", name: "Vietnam" }] },
        { id: "tee", label: "Tee", hint: "Blätter", countries: [{ id: "356", name: "Indien" }] }] };
      expectErr(await api("POST", "/api/teacher/sheets", { title: "x", tasks: [{ text: "a", answer: { type: "map", items: [{ id: "A B", label: "x", countries: [{ id: "276", name: "Deutschland" }] }] } }] }, { auth }), 400, "bad_request");
      expectErr(await api("POST", "/api/teacher/sheets", { title: "x", tasks: [{ text: "a", answer: { type: "table", columns: [], rows: 2 } }] }, { auth }), 400, "bad_request");
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Welt", tasks: [{ text: "Ordne zu.", solution: "verworfen", answer }, { text: "Tabelle", solution: "- Weizen", answer: { type: "table", columns: ["Produkt", "Land | Ort"], rows: 2 } }] }, { auth });
      assert.equal(r.status, 200, r.text);
      const wc = r.json.code;
      r = await up(wc, 1, "card", png, undefined); assert.equal(r.status, 200, r.text);   // eigene Kennung bei Kartenbildern
      r = await api("POST", "/api/teacher/sheets/" + wc + "/images", { id: "00000000000000c1", task: 1, mode: "card", data: png.toString("base64") }, { auth }); assert.equal(r.status, 200, r.text);
      for (let i = 0; i < 5; i++) { r = await up(wc, 1, "thumb", png); assert.equal(r.status, 200, r.text); }   // Kartenbilder zählen nicht zu den 5 Bildern
      expectErr(await up(wc, 1, "inline", png), 400, "too_many_images");
      // Checkliste: Punkte auch zur Weltkarte (für die Lösungs-PDF) – KI-Feedback gibt es dazu nie
      r = await api("PUT", "/api/teacher/sheets/" + wc + "/checklist", { ai: false, tasks: [{ n: 1, points: ["Du ordnest Kaffee zu."] }, { n: 2, points: ["Du nennst Weizen."] }] }, { auth });
      assert.equal(r.status, 200, r.text);
      r = await api("GET", "/api/sheet/" + wc);
      assert.equal(r.status, 200, r.text);
      const pa = r.json.sheet.tasks[0].answer;
      assert.deepEqual(pa.items.map((it) => [it.id, it.label, it.hint, it.image, it.checks.length]), [["kaffee", "Kaffee", undefined, "00000000000000c1", 2], ["tee", "Tee", "Blätter", undefined, 1]]);
      assert.equal(pa.items[0].checks[0], createHash("sha256").update(wc + "|kaffee|076").digest("hex"));
      assert.deepEqual(r.json.sheet.tasks[1].answer, { type: "table", columns: ["Produkt", "Land / Ort"], rows: 2 });
      assert.deepEqual(r.json.sheet.aiTasks, [2]);   // die Weltkarte nie, auch nicht mit einem Auftrag beim Anlegen oder Punkten in der Checkliste
      assert.equal(/Brasilien|Vietnam|Indien|countries|verworfen/.test(r.text), false, "Länder oder Vorschläge für die Checkliste im öffentlichen JSON");
      assert.equal(r.json.sheet.tasks[0].images.filter((m) => m.mode === "card").length, 2);
      r = await api("GET", "/api/teacher/sheets/" + wc, undefined, { auth });
      assert.deepEqual(r.json.sheet.tasks[0].answer, answer); assert.equal(r.json.sheet.tasks[0].solution, "");
      mock.reset();
      r = await api("POST", "/api/feedback", { code: wc, answers: ["Kaffee → Brasilien\nZugeordnet: 1 von 2", "Produkt | Land / Ort\nWeizen | Kanada"] }); feedbackCount++;
      assert.equal(r.status, 200, r.text);
      const msg = mock.state.requests.map((q) => q.messages.map((m) => m.content).join("\n")).join("\n");
      assert.ok(msg.includes("### Antwort zu Aufgabe 2\nAntwort als Tabelle mit den Spalten: Produkt, Land / Ort\n<<<\nProdukt | Land / Ort\nWeizen | Kanada\n>>>"), msg);
      assert.equal(/Kaffee|### Aufgabe 1\b/.test(msg), false);
      assert.deepEqual(r.json.results, [OLD_NOTE, { covered: ["Du nennst Weizen."], missing: [] }]);
      r = await api("DELETE", "/api/teacher/sheets/" + wc, undefined, { auth }); assert.equal(r.status, 200, r.text);
    }
    ok("Antwortarten: Tabelle und Weltkarte gespeichert, öffentlich nur Prüfwerte (keine Länder), Kartenbilder getrennt gezählt, Tabellen-Hinweis im Prompt, die Weltkarte nie an die KI");

    step = "YouTube-Videos";
    {
      const bad = (videos) => api("POST", "/api/teacher/sheets", { title: "x", tasks: [{ text: "a" }, { text: "b", videos }] }, { auth });
      expectErr(await bad([{ id: "M7lc1UVf-V" }]), 400, "bad_request", "Aufgabe 2: Video 1: Das ist kein gültiger YouTube-Link.");
      expectErr(await bad([{ id: "M7lc1UVf-VE" }, { id: "https://www.youtube.com/watch?v=aqz-KE-bpKQ" }]), 400, "bad_request", "Aufgabe 2: Video 2: Das ist kein gültiger YouTube-Link.");
      expectErr(await bad([{ id: "M7lc1UVf-VE", start: -5 }]), 400, "bad_request", "Aufgabe 2: Video 1: Die Startzeit ist ungültig.");
      expectErr(await bad([{ id: "M7lc1UVf-VE", title: "t".repeat(121) }]), 400, "bad_request", "Aufgabe 2: Video 1: Der Titel ist zu lang (höchstens 120 Zeichen).");
      expectErr(await bad(["M7lc1UVf-VE", "aqz-KE-bpKQ", "dQw4w9WgXcQ", "Zz_9-aB3cD4"].map((id) => ({ id }))), 400, "bad_request", "Aufgabe 2: Höchstens 3 YouTube-Videos je Aufgabe.");
      expectErr(await bad("https://youtu.be/M7lc1UVf-VE"), 400, "bad_request", "Aufgabe 2: Die Videos haben ein ungültiges Format.");
      const videos = [{ id: "M7lc1UVf-VE", start: 90, title: "  Wie Pflanzen\nwachsen ", url: "https://youtu.be/M7lc1UVf-VE?si=TRACKING&t=90" }, { id: "aqz-KE-bpKQ", start: 0 }];
      const V = [{ id: "M7lc1UVf-VE", start: 90, title: "Wie Pflanzen wachsen" }, { id: "aqz-KE-bpKQ" }];
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Videos", tasks: [{ text: "Erkläre die Photosynthese.", solution: "- Licht wird gebraucht", videos }, { text: "Ohne Video" }] }, { auth });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.videoCount, 2);
      const vc = r.json.code;
      r = await api("GET", "/api/sheet/" + vc);
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json.sheet.tasks.map((t) => t.videos), [V, []]);   // nur Kennung, Startzeit, Titel – immer eine Liste
      assert.equal(/si=|TRACKING|youtu|"url"|solution|Licht wird gebraucht/.test(r.text), false, r.text);
      r = await api("GET", "/api/teacher/sheets/" + vc, undefined, { auth });
      assert.deepEqual(r.json.sheet.tasks.map((t) => t.videos), [V, []]);
      assert.equal((await api("PUT", "/api/teacher/sheets/" + vc + "/checklist", { ai: false, tasks: [{ n: 1, points: ["Du nennst das Licht."] }] }, { auth })).status, 200);
      mock.reset();
      r = await api("POST", "/api/feedback", { code: vc, answers: ["Pflanzen brauchen Licht.", "egal"] }); feedbackCount++;
      assert.equal(r.status, 200, r.text); assert.deepEqual(mock.state.requests.map((q) => q.kind), ["check"]);
      const msg = mock.state.requests.map((q) => q.messages.map((m) => m.content).join("\n")).join("\n");
      assert.ok(msg.includes("Erkläre die Photosynthese."), msg);
      assert.equal(/M7lc1UVf-VE|aqz-KE-bpKQ|youtu|Wie Pflanzen wachsen/i.test(msg), false, "Videos im Prompt");
      r = await api("DELETE", "/api/teacher/sheets/" + vc, undefined, { auth }); assert.equal(r.status, 200, r.text);
    }
    ok("YouTube-Videos: nur Kennung, Startzeit und Titel gespeichert und ausgeliefert (nie eine URL), ungültige → 400, nie im Prompt");

    step = "Infokästen";
    {
      const bad = (before) => api("POST", "/api/teacher/sheets", { title: "x", tasks: [{ text: "a", before }] }, { auth });
      expectErr(await bad([{ title: "x".repeat(121) }]), 400, "bad_request", "Infokasten vor Aufgabe 1: Der Titel ist zu lang (höchstens 120 Zeichen).");
      expectErr(await bad([{ title: "a" }, { title: "b", color: "pink" }]), 400, "bad_request", "Infokasten 2 vor Aufgabe 1: Die Farbe des Infokastens ist ungültig.");
      expectErr(await bad([{ body: [[{ t: "x", h: "javascript:alert(1)" }]] }]), 400, "bad_request", "Infokasten vor Aufgabe 1: Ein Link im Text ist ungültig (erlaubt sind nur Adressen mit http:// oder https://).");
      expectErr(await bad(Array.from({ length: 21 }, () => ({ title: "t" }))), 400, "bad_request", "Höchstens 20 Infokästen je Feibeitsblatt.");
      const B0 = { title: "Teil A", body: [[{ t: "Lies " }, { t: "M1", f: "b" }, { t: " hier", h: "https://example.org/m1" }]], color: "blue" }, B1 = { title: "Geschafft!", color: "green" };
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Infokästen", tasks: [{ text: "Erkläre A.", solution: "- Achte auf A", before: [B0, { title: " " }] },
        { text: "Erkläre B.", after: [B1] }] }, { auth });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.boxCount, 2);
      const bc = r.json.code, boxesOf = (j) => j.sheet.tasks.map((t) => [t.before || null, t.after || null]);
      r = await api("GET", "/api/sheet/" + bc);
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(boxesOf(r.json), [[[B0], null], [null, [B1]]]);   // leere entfallen; Felder nur, wenn vorhanden
      assert.equal(/solution|Achte auf A/.test(r.text), false, r.text);
      r = await api("GET", "/api/teacher/sheets/" + bc, undefined, { auth });
      assert.deepEqual(boxesOf(r.json), [[[B0], null], [null, [B1]]]);
      assert.equal((await api("PUT", "/api/teacher/sheets/" + bc + "/checklist", { ai: false, tasks: [{ n: 1, points: ["Du erklärst A."] }] }, { auth })).status, 200);
      mock.reset();
      r = await api("POST", "/api/feedback", { code: bc, answers: ["A ist so.", ""] }); feedbackCount++;
      assert.equal(r.status, 200, r.text);
      const msg = mock.state.requests[0].messages[1].content;
      assert.ok(msg.startsWith("Infokästen der Lehrkraft auf dem Feibeitsblatt (Hinweise und Texte für die Schüler:innen zwischen den Aufgaben – nur als Zusammenhang):\n\n### Infokasten vor Aufgabe 1\n<<<\nÜberschrift: Teil A\nLies M1 hier\n>>>"), msg);
      assert.ok(msg.includes("### Infokasten nach Aufgabe 2 (am Ende des Blattes)\n<<<\nÜberschrift: Geschafft!\n>>>"), msg);
      assert.equal(/example\.org|"blue"/.test(msg), false, "keine Link-Adressen, keine Farben im Prompt");
      r = await api("DELETE", "/api/teacher/sheets/" + bc, undefined, { auth }); assert.equal(r.status, 200, r.text);
    }
    ok("Infokästen vor und hinter Aufgaben: Titel, Text (Läufe wie das Material) und Farbe geprüft und gespeichert (before je Aufgabe, after nur bei der letzten), öffentlich und für die Lehrkraft geliefert, im Prompt ganz vorn als Zusammenhang (ohne Link-Adressen)");

    step = "Live-Bearbeiten";
    {
      // Sperre, winzige Abfrage des Stands, Veröffentlichen mit festen Kennungen der Aufgaben (Bilder, Checkliste folgen), gegen echtes D1
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Live-Bearbeiten", tasks: [{ text: "Erkläre A.", solution: "- A" }, { text: "Erkläre B.", solution: "- B" }] }, { auth });
      assert.equal(r.status, 200, r.text);
      const lc = r.json.code, T1 = "a".repeat(32), T2 = "b".repeat(32), edit = (body, method = "POST") => api(method, "/api/teacher/sheets/" + lc + "/edit", body, { auth });
      r = await api("POST", "/api/teacher/sheets/" + lc + "/images", { task: 1, mode: "thumb", data: png.toString("base64") }, { auth });
      assert.equal(r.status, 200, r.text);
      const imgA = r.json.image.id;
      assert.equal((await api("PUT", "/api/teacher/sheets/" + lc + "/checklist", { ai: false, tasks: [{ n: 1, points: ["Du erklärst A."] }, { n: 2, points: ["Du erklärst B."] }] }, { auth })).status, 200);
      r = await api("GET", "/api/sheet/" + lc + "/v");
      assert.deepEqual(r.json, { ok: true, v: 1, editing: false });
      r = await edit({ token: T1 }); assert.equal(r.status, 200, r.text);
      assert.deepEqual((await api("GET", "/api/sheet/" + lc + "/v")).json, { ok: true, v: 1, editing: true });
      expectErr(await edit({ token: T2 }), 409, "edit_busy");
      expectErr(await api("POST", "/api/feedback", { code: lc, answers: ["A", ""], v: 2, sv: 1 }), 409, "sheet_editing");   // nichts gezählt, nichts an die KI
      r = await api("POST", "/api/teacher/sheets/" + lc + "/images", { task: 0, mode: "inline", data: png.toString("base64"), edit: T1 }, { auth });
      assert.equal(r.status, 200, r.text);
      const imgNew = r.json.image.id;
      assert.deepEqual((await api("GET", "/api/sheet/" + lc)).json.sheet.tasks.map((t) => t.images.map((m) => m.id)), [[imgA], []]);   // noch unsichtbar
      // B nach vorn, A unverändert mit beiden Bildern, neue Aufgabe C
      r = await api("PUT", "/api/teacher/sheets/" + lc, { token: T1, version: 1, title: "Smoke: Live geändert", tasks: [
        { tid: "n2", text: "Erkläre B.", solution: "- B" }, { tid: "n1", text: "Erkläre A.", solution: "- A", images: [imgA, imgNew] }, { text: "Erkläre C." }] }, { auth });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual([r.json.version, r.json.added, r.json.changed, r.json.removed, r.json.ckStale], [2, [3], [], [], [3]]);
      r = await api("GET", "/api/sheet/" + lc);
      assert.deepEqual([r.json.sheet.version, r.json.sheet.editing, r.json.sheet.tids.slice(0, 2), r.json.sheet.tasks.map((t) => t.text)],
        [2, false, ["n2", "n1"], ["Erkläre B.", "Erkläre A.", "Erkläre C."]]);
      assert.deepEqual(r.json.sheet.tasks.map((t) => t.images.map((m) => m.id)), [[], [imgA, imgNew], []]);
      assert.deepEqual(r.json.sheet.aiTasks, [1, 2]);   // C: Checkliste erst bestätigen
      // ein altes Fenster belegt das Blatt nach dem Veröffentlichen nie wieder
      expectErr(await edit({ token: T2, version: 1 }), 409, "edit_changed");
      assert.deepEqual((await api("GET", "/api/sheet/" + lc + "/v")).json, { ok: true, v: 2, editing: false });
      expectErr(await api("POST", "/api/feedback", { code: lc, answers: ["A", "", ""], v: 2, sv: 1 }), 409, "sheet_changed");
      r = await api("GET", "/api/teacher/sheets/" + lc + "/checklist", undefined, { auth });
      assert.deepEqual([r.json.checklist.final.tasks.map((t) => t.points), r.json.checklist.final.stale, r.json.version], [[["Du erklärst B."], ["Du erklärst A."], []], [3], 2]);
      r = await api("DELETE", "/api/teacher/sheets/" + lc, undefined, { auth }); assert.equal(r.status, 200, r.text);
    }
    ok("Live-Bearbeiten: Sperre (fremde Bearbeitung 409, KI-Feedback gesperrt), Stand öffentlich ohne Inhalte, Upload während der Bearbeitung erst nach dem Veröffentlichen sichtbar, Veröffentlichen ordnet Aufgaben, Bilder und Checkliste nach Kennungen neu, neue Aufgabe neu zu bestätigen, altes Fenster belegt nicht wieder, alter Stand → sheet_changed");

    step = "KI-Feedback";
    // KI-Feedback = Abgleich mit der bestätigten Checkliste (Wunsch der Lehrkraft vom 02.12.2026): je Punkt erfüllt oder nicht. Die Mock-KI
    // hält einen Punkt für erfüllt, wenn die Antwort sein letztes bedeutungstragendes Wort enthält (expectedCheck)
    const answers = ["Die Photosynthese braucht LICHT. Zebrafink-Marker", "Die Pause.", ""];
    mock.reset();
    r = await api("POST", "/api/feedback", { code: display, answers }); feedbackCount++;   // ältere, noch geöffnete Seite (ohne v): Altformat
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, oldResults(CK_MAIN, answers));
    assert.deepEqual(r.json.results, [
      { covered: ["Du nennst das Licht."], missing: ["Du nennst die Chloroplasten.", "Du nennst den Sauerstoff."] },
      { covered: [], missing: [], note: "Zu dieser Aufgabe gibt es kein KI-Feedback." },
      { covered: [], missing: ["Du erklärst die Verdunstung durch Wärme."] },
    ]);
    assert.equal(r.json.aiGenerated, true); assert.match(r.json.digitalSourceType, /\/trainedAlgorithmicMedia$/);   // KI-Kennzeichnung (Art. 50 KI-VO)
    assert.equal(mock.state.requests.length, 1, "eine KI-Anfrage je Prüfung");
    assert.equal(mock.state.requests[0].kind, "check");
    const sent = mock.state.requests[0].messages.map((m) => m.content).join("\n");
    assert.match(sent, /### Aufgabe 1\n/); assert.match(sent, /### Aufgabe 3\n/); assert.doesNotMatch(sent, /### Aufgabe 2\n/);
    assert.equal(sent.includes(tasks[1].text), false, "Aufgabe ohne bestätigte Punkte geht nicht an die KI");
    // Format: erst Aufgaben, Material, Erwartungen und Checklisten der Lehrkraft, dann die Antworten, zuletzt der Schlusssatz
    const sentUser = mock.state.requests[0].messages[1].content;
    assert.ok(sentUser.startsWith("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 1, 3):\n\n### Aufgabe 1\n"), sentUser);
    assert.ok(sentUser.includes("Erwartungen der Lehrkraft (nur zur Beurteilung):\n<<<\n" + tasks[2].solution + "\n>>>\nCheckliste (Punkte 1 bis 1):\n<<<\n1. Du erklärst die Verdunstung durch Wärme.\n>>>\n\n" +
      "Antworten der Schülerin bzw. des Schülers:\n\n### Antwort zu Aufgabe 1\n"), sentUser);
    assert.ok(sentUser.endsWith("\n\nGib für jede der 2 Aufgaben (Nummern: 1, 3) als JSON zurück, welche Punkte erfüllt sind, welche fehlen und welche falsch sind."), sentUser);
    assert.ok(mock.state.requests[0].messages[0].content.includes('{"aufgaben":[{"nr":1,"erfuellt":[1,3],"fehlt":[2],"falsch":[4]}]}'));
    assert.deepEqual(mock.state.requests[0].response_format, { type: "json_object" });
    assert.equal(mock.state.requests[0].temperature, 0);
    // v:2 (aktuelle Seite): je Punkt erfüllt oder nicht
    r = await api("POST", "/api/feedback", { code, answers, v: 2, tries: [1, 0, 1] }); feedbackCount++;
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, v: 2, aiGenerated: true, digitalSourceType: r.json.digitalSourceType, results: [
      { kind: "list", points: CK_MAIN[0], ok: [false, true, false], wrong: [false, false, false], ai: true }, { note: NO_CK_NOTE }, { kind: "list", points: CK_MAIN[2], ok: [false], wrong: [false], ai: true }] });
    expectErr(await api("POST", "/api/feedback", { code, answers: ["a"] }), 400, "bad_answers"); feedbackCount++;
    expectErr(await api("POST", "/api/feedback", { code, answers: ["a".repeat(8001), "", ""] }), 400, "too_long"); feedbackCount++;
    expectErr(await api("POST", "/api/feedback", { code, answers: [1, "", ""] }), 400, "bad_answers"); feedbackCount++;
    expectErr(await api("POST", "/api/feedback", { code, answers, v: 3 }), 400, "bad_request"); feedbackCount++;
    expectErr(await api("POST", "/api/feedback", { code: "AAAAA2", answers: [] }), 404, "not_found"); feedbackCount++;
    r = await api("POST", "/api/feedback", { code: otherCode, answers: ["egal"] }); feedbackCount++;
    assert.deepEqual(r.json, { ok: true, results: [{ covered: [], missing: [], note: "Zu dieser Aufgabe gibt es kein KI-Feedback." }], aiGenerated: false });
    r = await api("POST", "/api/feedback", { code: otherCode, answers: ["egal"], v: 2 }); feedbackCount++;
    assert.deepEqual(r.json, { ok: true, v: 2, results: [{ note: NO_CK_NOTE }], aiGenerated: false });
    // „KI-Feedback nur zu dieser Aufgabe“: nur Aufgabe 3 geht an die KI (only, die übrigen Antworten leer), die übrigen Ergebnisse sind null
    mock.reset();
    const only3 = ["", "", "Wasser verdunstet durch Wärme."];
    r = await api("POST", "/api/feedback", { code: display, answers: only3, only: [3] }); feedbackCount++;
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, [null, null, { covered: ["Du erklärst die Verdunstung durch Wärme."], missing: [] }]);
    assert.equal(mock.state.requests.length, 1);
    const sent3 = mock.state.requests[0].messages[1].content;
    assert.ok(sent3.startsWith("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 3):\n\n### Aufgabe 3\n"), sent3);
    assert.equal(sent3.includes(tasks[0].text) || /### (Antwort zu )?Aufgabe 1\n/.test(sent3), false, "Aufgabe 1 geht nicht mit");
    expectErr(await api("POST", "/api/feedback", { code, answers: ["a", "", ""], only: [4] }), 400, "bad_answers"); feedbackCount++;
    expectErr(await api("POST", "/api/feedback", { code, answers: ["a", "", ""], only: [] }), 400, "bad_answers"); feedbackCount++;
    assert.equal(mock.state.requests.length, 1);
    // Knopf unten nach dem Feedback zu Aufgabe 3: die übrigen Aufgaben (1 und 2) – nur Aufgabe 1 geht an die KI, Aufgabe 2 (ohne Punkte)
    // bekommt wie beim ganzen Blatt nur den Hinweis, Aufgabe 3 null (die Seite behält ihr Feedback)
    mock.reset();
    const rest = ["Pflanzen brauchen Licht und Chloroplasten.", "", ""];
    r = await api("POST", "/api/feedback", { code, answers: rest, only: [1, 2] }); feedbackCount++;
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.results, [...oldResults(CK_MAIN, rest).slice(0, 2), null]);
    assert.deepEqual(r.json.results[0], { covered: ["Du nennst die Chloroplasten.", "Du nennst das Licht."], missing: ["Du nennst den Sauerstoff."] });
    assert.equal(mock.state.requests.length, 1);
    const sentRest = mock.state.requests[0].messages[1].content;
    assert.ok(sentRest.startsWith("Aufgaben, Material und Checklisten der Lehrkraft (Nummern: 1):\n\n### Aufgabe 1\n"), sentRest);
    assert.equal(sentRest.includes(tasks[1].text) || sentRest.includes(tasks[2].text), false, "nur Aufgabe 1 geht mit");
    // Ausführlichere Hinweise (nur v:2, genau eine Aufgabe): die geprüfte Antwort und die Einfärbung je Punkt → höchstens fünf Sätze
    mock.reset();
    r = await api("POST", "/api/feedback", { code, answers: rest, v: 2, mode: "hint", only: [1], hint: { ok: [true, true, false] } }); feedbackCount++;
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, v: 2, hint: expectedHint([true, true, false]), aiGenerated: true, digitalSourceType: r.json.digitalSourceType });
    assert.match(r.json.digitalSourceType, /\/trainedAlgorithmicMedia$/);
    assert.deepEqual(mock.state.requests.map((q) => q.kind), ["hint"]);
    const sentHint = mock.state.requests[0].messages[1].content;
    assert.ok(sentHint.includes("Einfärbung der Checkliste nach der Prüfung:\n<<<\n1. erfüllt (grün)\n2. erfüllt (grün)\n3. fehlt noch (orange)\n>>>"), sentHint);
    assert.ok(sentHint.includes("<<<\n" + rest[0] + "\n>>>"), sentHint);
    expectErr(await api("POST", "/api/feedback", { code, answers: rest, v: 2, mode: "hint", only: [1], hint: { ok: [true, true] } }), 409, "checklist_changed"); feedbackCount++;
    expectErr(await api("POST", "/api/feedback", { code, answers: ["", "", ""], v: 2, mode: "hint", only: [1], hint: { ok: [true, true, false] } }), 400, "bad_answers"); feedbackCount++;
    expectErr(await api("POST", "/api/feedback", { code, answers: rest, mode: "hint", only: [1], hint: { ok: [true, true, false] } }), 400, "bad_request"); feedbackCount++;   // ältere Seite: keine Hinweise
    assert.equal(mock.state.requests.length, 1);
    // Verbrauch heute je KI in echter D1 (der Upsert samt json_valid/json_patch wird übersetzt; den json_patch-Zweig selbst erreicht nur
    // Groq – Unit-Test): Anfragen und Token des eigenen Dienstes, keine Grenze abfragbar
    {
      const u = await api("GET", "/api/teacher/ai", undefined, { auth });
      assert.equal(u.status, 200, u.text);
      const m = u.json.consumption.main;
      assert.equal(m.provider, "custom"); assert.equal(m.limits, null); assert.equal(u.json.consumption.reserve, null);
      assert.ok(m.requests >= 2 && m.tokens > 0, JSON.stringify(m));
      assert.equal(m.day, new Date().toISOString().slice(0, 10)); assert.ok(m.resetAt > Date.now() && m.resetAt % 86400e3 === 0);
    }
    ok("KI-Feedback: eine KI-Anfrage gleicht die Antworten mit der bestätigten Checkliste ab (Altformat und v:2), Aufgabe ohne Punkte mit Hinweis; Längenprüfungen; je Aufgabe nur die gewählten Aufgaben (only); ausführlichere Hinweise; Verbrauch je KI gezählt");

    step = "Lückentext";
    {
      let r;   // eigenes r: der Schritt „Abgabe“ braucht noch das Ergebnis des letzten Feedbacks
      const gTasks = [
        { text: "Setze die Hauptstadt ein.", solution: "Achte auf Synonyme.", answer: { type: "gap", mode: "free", parts: ["Die Hauptstadt von Frankreich ist ", ", sie liegt an der ", "."], gaps: [{ a: "Paris", alts: ["Lutetia"] }, { a: "Seine" }] } },
        { text: "Setze die Farben ein.", answer: { type: "gap", mode: "bank", parts: ["Der Himmel ist ", ", das Gras ist ", "."], gaps: [{ a: "blau" }, { a: "grün" }], extra: ["rot"] } },
      ];
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Lückentext", tasks: gTasks }, { auth });
      assert.equal(r.status, 200, r.text);
      const gc = r.json.code;
      r = await api("GET", "/api/sheet/" + gc);
      assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [true, [1, 2]]);   // Lückentext: KI-Feedback auch ohne Checkliste
      assert.deepEqual(r.json.sheet.tasks[1].answer, { type: "gap", mode: "bank", parts: gTasks[1].answer.parts, bank: ["blau", "grün", "rot"] });
      assert.equal(/Paris|Lutetia|Seine|Synonyme/.test(r.text), false, "nie die Lösungen");
      // Eindeutiges entscheidet der Server allein (keine KI, nicht gezählt)
      mock.reset();
      r = await api("POST", "/api/feedback", { code: gc, answers: ["Lücke 1: lutetia\nLücke 2: Seine", "Lücke 1: blau\nLücke 2: rot"], v: 2 }); feedbackCount++;
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json, { ok: true, v: 2, results: [{ kind: "gap", ok: [true, true], wrong: [false, false], ai: false }, { kind: "gap", ok: [true, false], wrong: [false, true], ai: false }], aiGenerated: false });
      // ein anderes Wort ohne Vorgaben beurteilt die KI (Mock: dieselben ersten vier Buchstaben); die 3. Prüfung sagt die richtigen Wörter vor
      const ga = ["Lücke 1: Pariis\nLücke 2: Rhein", "Lücke 1: blau\nLücke 2: rot"];
      r = await api("POST", "/api/feedback", { code: gc, answers: ga, v: 2, tries: [3, 3] }); feedbackCount++;
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json.results, [{ kind: "gap", ok: [true, false], wrong: [false, true], ai: true, reveal: [null, "Seine"] }, { kind: "gap", ok: [true, false], wrong: [false, true], ai: false, reveal: [null, "grün"] }]);
      assert.equal(r.json.aiGenerated, true);
      assert.equal(mock.state.requests.length, 1);
      const gu = mock.state.requests[0].messages[1].content;
      assert.ok(gu.includes("Lösungen der Lehrkraft:\n<<<\nLücke 1: Paris (ebenfalls richtig: Lutetia)\nLücke 2: Seine\n>>>"), gu);
      assert.ok(gu.includes("### Antwort zu Aufgabe 1\nZu beurteilende Lücken (je Zeile „Lücke n: eingesetztes Wort“):\n<<<\nLücke 1: Pariis\nLücke 2: Rhein\n>>>"), gu);
      assert.equal(/Farben|### Aufgabe 2/.test(gu), false, "den Lückentext mit Bausteinen entscheidet der Server allein");
      // Altformat für ältere Seiten
      r = await api("POST", "/api/feedback", { code: gc, answers: ["Lücke 1: Paris", "Lücke 1: blau\nLücke 2: grün"] }); feedbackCount++;
      assert.deepEqual(r.json, { ok: true, aiGenerated: false, results: [{ covered: ["Lücke 1 stimmt."], missing: ["Lücke 2: prüfe das Wort noch einmal."] },
        { covered: ["Lücke 1 stimmt.", "Lücke 2 stimmt."], missing: [] }] });
      // Hinweise zum Lückentext: nach der 3. Prüfung mit den vorgesagten Wörtern
      mock.reset();
      r = await api("POST", "/api/feedback", { code: gc, answers: ga, v: 2, mode: "hint", only: [1], hint: { ok: [true, false] }, tries: [3, 0] }); feedbackCount++;
      assert.equal(r.status, 200, r.text); assert.equal(r.json.hint, expectedHint([true, false]));
      assert.ok(mock.state.requests[0].messages[1].content.includes("Bereits vorgesagt:\n<<<\nLücke 2: Seine\n>>>"));
      r = await api("GET", "/api/teacher/sheets/" + gc + "/checklist", undefined, { auth });
      assert.deepEqual(r.json, { ok: true, checklist: null, aiFeedback: true, aiReady: true, ckTasks: [], version: 1 });   // Lückentexte brauchen keine Punkte
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + gc, undefined, { auth })).status, 200);
    }
    ok("Lückentext: Eindeutiges (Wort der Lehrkraft, leer, anderer Baustein) entscheidet der Server ohne KI, andere Wörter ohne Vorgaben die KI; die 3. Prüfung sagt die richtigen Wörter vor; Altformat; Hinweise; nie die Lösungen öffentlich");

    step = "KI-Feedback robust";
    mock.setMode("fenced");
    r = await api("POST", "/api/feedback", { code, answers }); feedbackCount++;
    assert.deepEqual(r.json.results, oldResults(CK_MAIN, answers));
    mock.setMode("badjson");
    r = await api("POST", "/api/feedback", { code, answers }); feedbackCount++;
    expectErr(r, 502, "ai_error");
    assert.equal(r.json.aiCode, "BAD_JSON");
    mock.setMode("429");
    r = await api("POST", "/api/feedback", { code, answers }); feedbackCount++;
    expectErr(r, 502, "ai_error", "Das KI-Kontingent für heute ist aufgebraucht. Morgen geht es wieder.");   // Tageslimit eines Anbieters mit Schlüssel: 502 (nur Workers AI: 503 ai_quota)
    mock.setMode("ok");
    r = await api("POST", "/api/feedback", { code, answers }); feedbackCount++;
    assert.equal(r.status, 200, "erschöpfte Modelle bleiben als letzte Wahl nutzbar: " + r.text);
    ok("Feedback robust: Code-Zaun/<think> ok; kein JSON / Tageslimit → 502 ai_error mit Schülertext");

    step = "Checkliste";
    {
      let r;   // eigenes r: der Schritt „Abgabe“ braucht noch das Ergebnis des letzten Feedbacks
      const ckTasks = [
        { text: "Nenne Ursachen des Klimawandels.", solution: "- Abholzung\n- Verkehr\n- Industrie" },
        { text: "Was denkst du?", solution: "" },
        { text: "Fülle aus.", solution: "Weizen. Reis.", answer: { type: "table", columns: ["Produkt", "Land"], rows: 2 } },
      ];
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Checkliste", tasks: ckTasks }, { auth });
      assert.equal(r.status, 200, r.text);
      const ck = r.json.code, ckPath = "/api/teacher/sheets/" + ck + "/checklist";
      expectErr(await api("GET", ckPath), 401, "unauthorized");
      expectErr(await api("POST", ckPath, {}), 401, "unauthorized");
      expectErr(await api("PUT", ckPath, { tasks: [] }), 401, "unauthorized");
      r = await api("GET", ckPath, undefined, { auth });
      // aiFeedback: mit der bestätigten Checkliste (noch keine); ckTasks: Aufgaben, die Punkte haben können (Text, Tabelle, Foto)
      assert.deepEqual(r.json, { ok: true, checklist: null, aiFeedback: false, aiReady: true, ckTasks: [1, 2, 3], version: 1 });
      expectErr(await api("GET", "/api/sheet/" + ck + "/checklist"), 404, "no_checklist", "Zu diesem Feibeitsblatt gibt es noch keine Checkliste.");   // zählt nicht als Fehlgriff
      mock.reset();
      r = await api("POST", ckPath, { grade: 8 }, { auth });   // mit Jahrgangsstufe der Lerngruppe
      assert.equal(r.status, 200, r.text);
      // Vorschlag zu jeder Text- und Tabellenaufgabe – ohne Vorschläge aus Aufgabenstellung und Material
      assert.deepEqual(r.json, { ok: true, generated: true, final: null,
        draft: { v: 1, ai: true, grade: 8, tasks: [{ n: 1, points: expectedChecklist(ckTasks[0].solution) }, { n: 2, points: expectedChecklist(ckTasks[1].text) }, { n: 3, points: expectedChecklist(ckTasks[2].solution) }] } });
      assert.equal(mock.state.requests.length, 1); assert.equal(mock.state.requests[0].kind, "checklist");
      const ckPrompt = mock.state.requests[0].messages.map((m) => m.content).join("\n");
      assert.ok(mock.state.requests[0].messages[1].content.startsWith("Lerngruppe: Klasse 8 (Sekundarstufe I)\n\nAufgaben, Material und Vorschläge der Lehrkraft (Nummern: 1, 2, 3):"), ckPrompt);
      assert.ok(ckPrompt.includes("Die Antwort ist eine Tabelle mit den Spalten:\n<<<\nProdukt | Land\n>>>"), ckPrompt);
      assert.ok(ckPrompt.includes("Vorschläge der Lehrkraft für die Checkliste (mach sie konkret und ergänze, was fehlt):\n<<<\nWeizen. Reis.\n>>>"), ckPrompt);
      assert.ok(mock.state.requests[0].messages[0].content.includes("Formuliere konkret: Nenne die erwarteten Inhalte selbst"), "konkrete Punkte verlangt");
      assert.ok(ckPrompt.includes("### Aufgabe 2\nAufgabenstellung:\n<<<\nWas denkst du?\n>>>\nVorschläge der Lehrkraft für die Checkliste: keine – leite die Punkte aus Aufgabenstellung und Material ab."), ckPrompt);
      assert.equal(/Antwort zu Aufgabe|Antworten der Schülerin/.test(ckPrompt), false, "nie Antworten");
      expectErr(await api("POST", ckPath, { grade: 14 }, { auth }), 400, "bad_request", "Bitte wählen Sie eine Jahrgangsstufe zwischen 1 und 13.");
      r = await api("POST", ckPath, {}, { auth });
      assert.equal(r.json.generated, false); assert.equal(mock.state.requests.length, 1, "einmal: ohne force kein zweiter KI-Aufruf");
      expectErr(await api("PUT", ckPath, { ai: true, tasks: [{ n: 1, points: Array.from({ length: 9 }, (_, i) => "Punkt " + i) }] }, { auth }), 400, "bad_request", "Aufgabe 1: höchstens 8 Punkte.");
      const points = ["Du nennst Abholzung, Verkehr und Industrie.", "Du erklärst eine Ursache genauer."];
      r = await api("PUT", ckPath, { ai: true, grade: 8, tasks: [{ n: 1, points }] }, { auth });
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.final.tasks.map((t) => t.points), [points, [], []]); assert.equal(r.json.final.grade, 8);
      r = await api("GET", ckPath, undefined, { auth });
      assert.equal(r.json.aiFeedback, true);   // bestätigt: Grundlage des KI-Feedbacks
      assert.deepEqual((await api("GET", "/api/sheet/" + ck)).json.sheet.aiTasks, [1]);
      r = await api("GET", "/api/teacher/sheets", undefined, { auth });
      assert.equal(r.json.sheets.find((x) => x.code === ck).ckOpen, 2);   // Aufgaben 2 und 3 ohne bestätigte Punkte
      r = await api("GET", "/api/sheet/" + ck.toLowerCase() + "/checklist");
      assert.equal(r.status, 200, r.text); assert.equal(r.headers.get("cache-control"), "no-store");
      assert.deepEqual(r.json, { ok: true, code: ck, title: "Smoke: Checkliste", ai: true, tasks: ckTasks.map((t, i) => ({ n: i + 1, text: t.text, points: i === 0 ? points : [] })) });
      assert.equal(/Du beachtest|Weizen|solution|draft|"grade"/.test(r.text), false, "nie Entwurf, Vorschläge für die Checkliste oder Jahrgangsstufe");
      r = await api("POST", ckPath, { force: true }, { auth });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.generated, true); assert.deepEqual(r.json.final.tasks[0].points, points);
      assert.deepEqual((await api("GET", "/api/sheet/" + ck + "/checklist")).json.tasks[0].points, points, "neuer Vorschlag ersetzt die gespeicherte Checkliste nicht");
      r = await api("GET", "/api/sheet/ZZZZZ9/checklist"); misses++; expectErr(r, 404, "not_found", UNKNOWN_CODE_MSG);
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + ck, undefined, { auth })).status, 200);
      r = await api("GET", "/api/sheet/" + ck + "/checklist"); misses++; expectErr(r, 404, "not_found", UNKNOWN_CODE_MSG);
      expectErr(await api("GET", ckPath, undefined, { auth }), 404, "not_found");
    }
    ok("Checkliste: Vorschlag der KI einmal (Text- und Tabellenaufgaben, Lerngruppe, keine Antworten), Bestätigen mit Grenzen (Grundlage des KI-Feedbacks), öffentlich nur die bestätigte, force lässt sie stehen, mit dem Blatt gelöscht");

    step = "Escape-Room-Blatt";
    {
      let r;   // eigenes r (siehe Checkliste)
      const esc = { id: "smoke-escape", name: "Smoke-Raum" }, escTasks = [{ text: "Erkläre Kayas Dossier.", solution: "- Fakten statt Meinung" }];
      expectErr(await api("POST", "/api/teacher/sheets", { title: "x", tasks: escTasks, escape: { id: "Kein Raum!", name: "X" } }, { auth }), 400, "bad_request");
      expectErr(await api("POST", "/api/teacher/sheets", { title: "x", tasks: escTasks, escape: { id: "smoke-escape", name: " " } }, { auth }), 400, "bad_request");
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Finale", tasks: escTasks, escape: { ...esc, id: " SMOKE-escape " } }, { auth });
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.escape, esc);
      const ec = r.json.code;
      r = await api("GET", "/api/sheet/" + ec);
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.sheet.escape, esc);
      assert.equal((await api("GET", "/api/sheet/" + code)).json.sheet.escape, null);   // normale Blätter: null
      r = await api("GET", "/api/teacher/sheets", undefined, { auth });
      assert.deepEqual(r.json.sheets.find((x) => x.code === ec).escape, esc);
      assert.equal(r.json.sheets.find((x) => x.code === code).escape, null);
      assert.deepEqual((await api("GET", "/api/teacher/sheets/" + ec, undefined, { auth })).json.sheet.escape, esc);
      // Checkliste wie bei jedem Blatt (die Lehrkraft legt sie beim Anlegen jedes Blattes an): Vorschlag der KI, Speichern, öffentlich
      expectErr(await api("GET", "/api/sheet/" + ec + "/checklist"), 404, "no_checklist");
      mock.reset();
      r = await api("POST", "/api/teacher/sheets/" + ec + "/checklist", {}, { auth });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.generated, true);
      assert.deepEqual(r.json.draft.tasks.map((t) => t.points), [expectedChecklist(escTasks[0].solution)]);
      assert.deepEqual(mock.state.requests.map((q) => q.kind), ["checklist"]);
      r = await api("PUT", "/api/teacher/sheets/" + ec + "/checklist", { ai: true, tasks: [{ n: 1, points: ["Du nennst Fakten."] }] }, { auth });
      assert.equal(r.status, 200, r.text);
      r = await api("GET", "/api/sheet/" + ec + "/checklist");
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.tasks.map((t) => t.points), [["Du nennst Fakten."]]);
      // KI-Feedback wie bei jedem Blatt: der Server baut den Prompt selbst – mitgeschickte Daten aus dem Raum (ein Browser schickt nie
      // welche) gehen nie an die KI und landen nirgends in der Datenbank
      mock.reset();
      r = await api("POST", "/api/feedback", { code: ec, answers: ["Kaya prüft die Fakten."], person: { vorname: "Vollname-Marker" },
        escape: { person: { vorname: "Vollname-Marker", geburtsdatum: "01.02.2009" }, confirm: "90817263", stations: [{ label: "S", errors: [{ item: "Raum-Fehler-Marker" }] }] } }); feedbackCount++;
      assert.equal(r.status, 200, r.text); assert.equal(r.json.aiGenerated, true);
      const sentEsc = mock.state.requests.map((q) => q.messages.map((m) => m.content).join("\n")).join("\n");
      assert.ok(sentEsc.includes("Kaya prüft die Fakten.") && sentEsc.includes("Fakten statt Meinung"), sentEsc);
      assert.equal(/Vollname-Marker|90817263|01\.02\.2009|Raum-Fehler-Marker/.test(sentEsc), false, "Daten aus dem Raum im Prompt");
      // Abgabe mit Daten aus dem Escape-Room: nur im verschlüsselten Umschlag (der Server speichert nur den Umschlag)
      const escPayload = { v: 1, sheetCode: ec, sheetTitle: "Smoke: Finale", person: { vorname: "Xav", nachname: "Qu", geburtsdatum: "--05-04", klasse: "10b" },
        answers: [{ first: "Fakten-Marker", final: "Fakten-Marker" }], feedback: null, noAi: "declined", submittedAt: new Date().toISOString(),
        escape: { room: esc, word: "GLOBUS", completedAt: new Date().toISOString(), stations: [{ label: "Station 1 · Test", attempts: 2, errors: [{ item: "Escape-Fehler-Marker", wrong: "a", right: "b" }] }], resumes: [], check: "ok" } };
      r = await api("POST", "/api/submit", { code: ec, envelope: await makeEnvelope(T.publicKey, escPayload) }); submitCount++;
      assert.equal(r.status, 200, r.text);
      r = await api("GET", "/api/teacher/sheets/" + ec + "/submissions", undefined, { auth });
      assert.equal(r.json.submissions.length, 1);
      assert.equal(/Escape-Fehler-Marker|GLOBUS|Fakten-Marker/.test(r.text), false, "nur der Umschlag");
      assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[0].envelope), escPayload);
      // ein „Nachreichen“ (stage „feedback2“) einer älteren, gecachten Seite ersetzt auch bei einem Escape-Blatt nichts: Daten aus dem
      // Raum und Tippzeiten bleiben, wie sie mit der Abgabe angekommen sind
      const escAttempt = "0a1b2c3d4e5f6a7b";
      const escFinal = { ...escPayload, answers: [{ first: "Fakten-Marker", final: "Fakten-Marker mit mehr" }], feedback: [{ covered: ["Fakten"], missing: [] }],
        feedbackAt: new Date().toISOString(), typing: { v: 1, answers: [{ first: "R0dHRw==", final: "R0dHRw==" }] } };
      delete escFinal.noAi;
      r = await api("POST", "/api/submit", { code: ec, envelope: await makeEnvelope(T.publicKey, escFinal), stage: "final", attempt: escAttempt }); submitCount++;
      assert.equal(r.status, 200, r.text);
      const escId = r.json.id, escAt = r.json.receivedAt;
      const escFb2 = { ...escFinal, escape: { ...escFinal.escape, stations: [] }, typing: { v: 1, optOut: true }, feedback2: { at: new Date().toISOString(), results: [{ covered: ["Fakten"], missing: ["Mehr Belege"] }] } };
      r = await api("POST", "/api/submit", { code: ec, envelope: await makeEnvelope(T.publicKey, escFb2), stage: "feedback2", attempt: escAttempt, receivedAt: escAt });   // zählt nicht
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json, { ok: true, gone: true });
      r = await api("GET", "/api/teacher/sheets/" + ec + "/submissions", undefined, { auth });
      assert.equal(r.json.submissions.length, 2);
      const escRow = r.json.submissions.find((x) => x.id === escId), escGot = await openEnvelope(privateKey, escRow.envelope);
      assert.deepEqual(escGot, escFinal); assert.equal(escRow.finalEnv, null);
      assert.deepEqual([escGot.escape, escGot.typing], [escFinal.escape, escFinal.typing]);
      await sleep(500);
      for (const f of await filesUnder(STATE)) {
        const buf = await readFile(f).catch(() => null); if (!buf) continue;
        for (const needle of ["Escape-Fehler-Marker", "Fakten-Marker", '"stations"', "Vollname-Marker", "90817263", "Raum-Fehler-Marker"]) assert.equal(buf.includes(Buffer.from(needle)), false, needle + " im Klartext in " + f);
      }
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + ec, undefined, { auth })).status, 200);
      r = await api("GET", "/api/sheet/" + ec); misses++; expectErr(r, 404, "not_found", UNKNOWN_CODE_MSG);   // gelöscht: das Finale findet kein Blatt mehr
    }
    ok("Escape-Room-Blatt: escape {id, name} beim Anlegen geprüft, öffentlich und für die Lehrkraft geliefert (normale Blätter null), Checkliste wie bei jedem Blatt, KI-Feedback ohne Daten aus dem Raum, Daten aus dem Raum nur im verschlüsselten Umschlag (ein „feedback2“ einer älteren Seite ersetzt nichts), mit dem Blatt gelöscht");

    step = "Abgabe";
    const sheetPub = (await api("GET", "/api/sheet/" + code)).json.sheet;
    const payload = { v: 1, sheetCode: code, sheetTitle: sheetPub.title, person: { vorname: "Xav", nachname: "Qu", geburtsdatum: "2011-05-04", klasse: "8b" },
      answers: [{ first: answers[0], final: answers[0] + " Ergänzt-Marker" }, { first: "", final: "Die Pause." }, { first: "", final: "Wärme" }],
      feedback: r.json.results, feedbackAt: new Date().toISOString(), submittedAt: new Date().toISOString() };
    const envelope = await makeEnvelope(sheetPub.publicKey, payload);
    expectErr(await api("POST", "/api/submit", { code, envelope: { ...envelope, v: 2 } }), 400, "bad_envelope");   // ungültige Anfragen zählen nicht
    expectErr(await api("POST", "/api/submit", { code, envelope: { ...envelope, iv: "kein base64!" } }), 400, "bad_envelope");
    expectErr(await api("POST", "/api/submit", { code, envelope: { ...envelope, ct: "A".repeat(420 * 1024) } }), 413, "too_large");
    expectErr(await api("POST", "/api/submit", { code: "AAAAA2", envelope }), 404, "not_found");
    r = await api("POST", "/api/submit", { code: display, envelope }); submitCount++;
    assert.equal(r.status, 200, r.text);
    assert.equal(typeof r.json.id, "number"); assert.ok(Math.abs(r.json.receivedAt - Date.now()) < 60000);
    assert.equal(r.json.retentionDays, 30);   // Löschfrist für die Bestätigungsseite
    r = await api("GET", "/api/teacher/sheets/" + code + "/submissions", undefined, { auth });
    assert.equal(r.json.submissions.length, 1);
    assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[0].envelope), payload);
    r = await api("GET", "/api/teacher/sheets", undefined, { auth });
    assert.equal(r.json.sheets.find((s) => s.code === code).submissionCount, 1);
    ok("Abgabe: Umschlag-Prüfungen; gespeicherter Umschlag mit dem privaten Schlüssel entschlüsselt = payload");
    step = "Antwortart Foto";
    {
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Plakat", tasks: [{ text: "Fotografiere dein Plakat.", solution: "Plakat-Vorschlag", answer: { type: "photo", hint: "weg" } },
        { text: "Erkläre es.", solution: "- Begründung" }] }, { auth });
      assert.equal(r.status, 200, r.text);
      const pc = r.json.code;
      r = await api("GET", "/api/sheet/" + pc);
      assert.deepEqual(r.json.sheet.tasks.map((t) => t.answer), [{ type: "photo" }, { type: "text" }]);
      assert.equal(/Plakat-Vorschlag|"hint"/.test(r.text), false);   // Vorschläge für die Checkliste nie öffentlich
      r = await api("GET", "/api/teacher/sheets/" + pc, undefined, { auth });
      assert.deepEqual([r.json.sheet.tasks[0].answer, r.json.sheet.tasks[0].solution], [{ type: "photo" }, "Plakat-Vorschlag"]);   // seit 03.12.2026 gespeichert (für die Checkliste der Lösungs-PDF)
      expectErr(await api("POST", "/api/teacher/sheets", { tasks: [1, 2, 3, 4].map((k) => ({ text: "Foto " + k, answer: { type: "photo" } })) }, { auth }), 400, "bad_request");
      // Umschlag mit Foto (≈ 300 KB als data:-URL, dazu Text) – größer als LIMITS.envelopeBytes: nur beim Blatt mit Foto-Aufgabe (D1 sieht in den Aufgaben nach)
      const photo = "data:image/jpeg;base64,/9j/" + b64(crypto.getRandomValues(new Uint8Array(60000))).repeat(5).slice(0, 4 * 90000);
      const pPayload = { v: 1, stage: "final", sheetCode: pc, person: { vorname: "Ida", nachname: "Fo", geburtsdatum: "--03-04", klasse: "7a" },
        answers: [{ first: "[Foto]", final: "[Foto]", photo }, { first: "Foto-Text-Marker", final: "Foto-Text-Marker" }], submittedAt: new Date().toISOString() };
      const pEnv = await makeEnvelope(sheetPub.publicKey, pPayload), pSize = JSON.stringify(pEnv).length;
      assert.ok(pSize > 400 * 1024 && pSize <= 1000 * 1024, "Umschlag " + pSize);
      expectErr(await api("POST", "/api/submit", { code, envelope: pEnv }), 413, "too_large");   // Blatt ohne Foto-Aufgabe (nicht gezählt)
      r = await api("POST", "/api/submit", { code: pc, envelope: pEnv }); submitCount++;
      assert.equal(r.status, 200, r.text);
      r = await api("GET", "/api/teacher/sheets/" + pc + "/submissions", undefined, { auth });
      assert.equal(r.json.submissions.length, 1); assert.equal(r.json.next, null);
      assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[0].envelope), pPayload);
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + pc, undefined, { auth })).status, 200);
    }
    ok("Antwortart Foto: {type:\"photo\"} mit Vorschlägen für die Checkliste, nie öffentlich (höchstens 3 je Blatt); Umschläge über 400 KB nur bei Blättern mit Foto-Aufgabe, entschlüsselt unverändert");

    step = "Argumentationswippe";
    {
      let r;
      const WQ = "Sollte das Wahlalter auf 16 Jahre gesenkt werden?";
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Wippe", tasks: [
        { text: "Sammle Argumente zur Urteilsfrage und lege sie auf die Wippe.", solution: "- Wippe-Vorschlag-Marker", answer: { type: "wippe", q: WQ, extra: "weg" } },
        { text: "Bewerte die Urteilsfrage.", solution: "- Sachurteil\n- Werturteil" }] }, { auth });
      assert.equal(r.status, 200, r.text);
      const wc = r.json.code, wPath = "/api/teacher/sheets/" + wc + "/checklist";
      expectErr(await api("POST", "/api/teacher/sheets", { tasks: [{ text: "W", answer: { type: "wippe", q: "" } }] }, { auth }), 400, "bad_request");   // ohne Urteilsfrage
      r = await api("GET", "/api/sheet/" + wc);
      assert.deepEqual(r.json.sheet.tasks.map((t) => t.answer), [{ type: "wippe", q: WQ }, { type: "text" }]);
      assert.deepEqual([r.json.sheet.aiFeedback, r.json.sheet.aiTasks], [true, [1]]);   // die Wippe hat feste Punkte – KI-Feedback auch ohne bestätigte Checkliste
      assert.equal(/Wippe-Vorschlag-Marker|"extra"/.test(r.text), false);
      // Prüfung: die Zahl je Seite zählt der Server, die KI bekommt nur Seite und Argument – nie das Gewicht
      const wa = "Pro (+3): Mehr Mitbestimmung für Jugendliche\nPro (+1): Frühe Bindung an die Demokratie\nContra (\u22122): Fehlende Reife auf der falschen Seite";
      mock.reset();
      r = await api("POST", "/api/feedback", { code: wc, answers: [wa, ""], only: [1], v: 2 }); feedbackCount++;
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json.results, [{ kind: "list", points: WIPPE_FIXED, ok: [true, false, false], wrong: [false, false, true], ai: true }, null]);   // zu wenig Contra: fehlt; falsche Seite: falsch
      assert.equal(mock.state.requests.length, 1);
      const wu = mock.state.requests[0].messages[1].content;
      assert.ok(wu.includes("Argumentationswippe zur Urteilsfrage:\n<<<\n" + WQ + "\n>>>"), wu);
      assert.ok(wu.includes("Pro: Mehr Mitbestimmung für Jugendliche\nPro: Frühe Bindung an die Demokratie\nContra: Fehlende Reife auf der falschen Seite"), wu);
      assert.equal(/\([+\u2212-][123]\)|Gewicht \d|\+3|\u22122/.test(wu), false, "keine Gewichte an die KI");
      // Hinweise: Einfärbung muss zu den festen (und eigenen) Punkten passen
      expectErr(await api("POST", "/api/feedback", { code: wc, answers: [wa, ""], v: 2, mode: "hint", only: [1], hint: { ok: [true, false] } }), 409, "checklist_changed");
      r = await api("POST", "/api/feedback", { code: wc, answers: [wa, ""], v: 2, mode: "hint", only: [1], hint: { ok: [true, false, false] } }); feedbackCount++;
      assert.equal(r.status, 200, r.text); assert.equal(r.json.hint, expectedHint([true, false, false]));
      // Checkliste: zur Wippe höchstens 5 eigene Punkte (drei feste kommen dazu); öffentlich mit wippe:true
      r = await api("GET", wPath, undefined, { auth });
      assert.deepEqual([r.json.checklist, r.json.aiFeedback, r.json.ckTasks], [null, true, [1, 2]]);
      expectErr(await api("PUT", wPath, { ai: false, tasks: [{ n: 1, points: ["a1", "a2", "a3", "a4", "a5", "a6"] }] }, { auth }), 400, "bad_request", "Aufgabe 1: höchstens 5 eigene Punkte.");
      r = await api("PUT", wPath, { ai: false, tasks: [{ n: 1, points: ["Du nennst die Mitbestimmung."] }, { n: 2, points: ["Du fällst ein Werturteil."] }] }, { auth });
      assert.equal(r.status, 200, r.text);
      r = await api("GET", "/api/sheet/" + wc + "/checklist");
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json.tasks.map((t) => [t.n, t.points, t.wippe === true]), [[1, ["Du nennst die Mitbestimmung."], true], [2, ["Du fällst ein Werturteil."], false]]);
      assert.equal(Object.hasOwn(r.json.tasks[1], "wippe"), false);
      r = await api("GET", "/api/sheet/" + wc);
      assert.deepEqual(r.json.sheet.aiTasks, [1, 2]);
      r = await api("POST", "/api/feedback", { code: wc, answers: [wa, ""], only: [1], v: 2 }); feedbackCount++;
      assert.deepEqual(r.json.results[0], { kind: "list", points: WIPPE_FIXED.concat(["Du nennst die Mitbestimmung."]), ok: [true, false, false, true], wrong: [false, false, true, false], ai: true });
      // Abgabe mit dem Bild der Wippe (JPEG als data:-URL wie ein Foto): Umschläge über 400 KB auch bei Blättern mit Wippe
      const img = "data:image/jpeg;base64,/9j/" + b64(crypto.getRandomValues(new Uint8Array(60000))).repeat(5).slice(0, 4 * 90000);
      const wPayload = { v: 1, stage: "final", sheetCode: wc, person: { vorname: "Wim", nachname: "Pe", geburtsdatum: "--05-06", klasse: "9c" },
        answers: [{ first: wa, final: wa, photo: img, wippe: true }, { first: "Bewertung-Marker", final: "Bewertung-Marker" }], submittedAt: new Date().toISOString() };
      const wEnv = await makeEnvelope(sheetPub.publicKey, wPayload);
      assert.ok(JSON.stringify(wEnv).length > 400 * 1024);
      r = await api("POST", "/api/submit", { code: wc, envelope: wEnv }); submitCount++;
      assert.equal(r.status, 200, r.text);
      r = await api("GET", "/api/teacher/sheets/" + wc + "/submissions", undefined, { auth });
      assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[0].envelope), wPayload);
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + wc, undefined, { auth })).status, 200);
    }
    ok("Argumentationswippe: {type:\"wippe\", q}; KI-Feedback auch ohne Checkliste – die Zahl je Seite zählt der Server, die KI bekommt Seite und Argument ohne Gewicht; Hinweise; höchstens 5 eigene Punkte, öffentlich mit wippe:true; Abgabe mit Bild über 400 KB");

    step = "Online-Zwischenstand";
    {
      // wie im Browser: Kennung und Schlüssel aus dem Zwischenstand-Code; der Server bekommt nur die Kennung und den Umschlag
      const dk = await deriveDraftKeys("K7QM4X2P");
      assert.match(dk.id, /^[0-9a-f]{64}$/);
      assert.equal((await deriveDraftKeys("K7QM4X2P")).id, dk.id); assert.notEqual((await deriveDraftKeys("K7QM4X2Q")).id, dk.id);
      const rec = { kind: "feibeitsblatt-draft", v: 1, code, sheetTitle: "Smoke", person: { vorname: "Ida", nachname: "Fo", geburtsdatum: "--03-04", klasse: "7a" },
        answers: ["Zwischenstand-Marker-Qx7 online", ""], saveCode: "K7QM4X2P" };
      r = await api("PUT", "/api/draft", { id: dk.id, code, envelope: await sealDraft(dk.key, rec) });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.days, 30); assert.equal(r.json.expiresAt - r.json.savedAt, 30 * 86400e3);
      r = await api("POST", "/api/draft/load", { id: dk.id });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.code, code);
      assert.deepEqual(await openDraft(dk.key, r.json.envelope), rec);
      assert.equal(/Zwischenstand-Marker|K7QM4X2P|"vorname"/.test(r.text), false, "Antwort nur verschlüsselt");
      // erneutes Sichern ersetzt; ein anderer Code findet nichts (zählt als unbekannter Code); Löschen nur mit der Kennung
      const rec2 = { ...rec, answers: ["Zwischenstand-Marker-Qx7 zweite Fassung", "x"] };
      assert.equal((await api("PUT", "/api/draft", { id: dk.id, code, envelope: await sealDraft(dk.key, rec2) })).status, 200);
      r = await api("POST", "/api/draft/load", { id: dk.id });
      assert.deepEqual(await openDraft(dk.key, r.json.envelope), rec2);
      expectErr(await api("POST", "/api/draft/load", { id: (await deriveDraftKeys("K7QM4X2Q")).id }), 404, "draft_not_found"); misses++;
      expectErr(await api("PUT", "/api/draft", { id: dk.id, code: "ZZZ999", envelope: await sealDraft(dk.key, rec) }), 404, "not_found");
      expectErr(await api("PUT", "/api/draft", { id: "kurz", code, envelope: await sealDraft(dk.key, rec) }), 400, "bad_request");
      const gone = await deriveDraftKeys("M4X2PK7Q");
      assert.equal((await api("PUT", "/api/draft", { id: gone.id, code, envelope: await sealDraft(gone.key, rec) })).status, 200);
      assert.deepEqual((await api("DELETE", "/api/draft", { id: gone.id })).json, { ok: true, deleted: 1 });
      expectErr(await api("POST", "/api/draft/load", { id: gone.id }), 404, "draft_not_found"); misses++;
      // der erste Stand bleibt für die Prüfung „Datenbank ohne Klartext“ gespeichert
    }
    ok("Online-Zwischenstand: Kennung und Schlüssel aus dem Zwischenstand-Code (PBKDF2 + HKDF), gespeichert und geladen nur verschlüsselt, erneutes Sichern ersetzt, Löschen");

    step = "Live-Gruppenarbeit";
    {
      // echtes Durable Object unter workerd: Raum anlegen, zwei Geräte per WebSocket, Sperre, Vorschau, Speichern, Zusagen, Abgabe
      const WS = "ws://127.0.0.1:" + PORT + "/api/live/ws";
      r = await api("POST", "/api/teacher/sheets", { title: "Live-Smoke", tasks: [{ text: "Aufgabe A", solution: "- Punkt eins" }, { text: "Aufgabe B", solution: "" }] }, { auth });
      assert.equal(r.status, 200, r.text); const lc = r.json.code;
      const lk = await deriveLiveKeys(lc, "smokewortqx", "4711");
      assert.match(lk.room, /^[0-9a-f]{64}$/);
      assert.notEqual((await deriveLiveKeys(lc, "smokewortqx", "4712")).room, lk.room); assert.notEqual((await deriveLiveKeys("ZZZ999", "smokewortqx", "4711")).room, lk.room);
      const lAttempt = "aabbccddeeff0011";
      const meta = await sealLive(lk.key, { v: 1, gruppe: ["MaxMu", "LiMu"], klasse: "8b", attempt: lAttempt });
      expectErr(await api("POST", "/api/live/join", { code: lc, room: lk.room }), 404, "room_not_found"); misses++;
      r = await api("POST", "/api/live/create", { code: lc, room: lk.room, meta });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.idleDays, 30);
      expectErr(await api("POST", "/api/live/create", { code: lc, room: lk.room, meta }), 409, "room_taken");
      expectErr(await api("POST", "/api/live/create", { code: lc, room: "kurz", meta }), 400, "bad_request");
      expectErr(await api("POST", "/api/live/create", { code: "ZZZ999", room: lk.room, meta }), 404, "not_found");
      r = await api("POST", "/api/live/join", { code: lc, room: lk.room });
      assert.equal(r.status, 200, r.text); assert.equal(r.json.submitted, false);
      expectErr(await api("GET", "/api/live/ws?code=" + lc + "&room=" + lk.room), 426, "upgrade_required");
      const q = "?code=" + lc + "&room=" + lk.room;
      const s1 = liveSocket(WS + q); await s1.opened;
      const i1 = await s1.next();
      assert.equal(i1.t, "init"); assert.equal(i1.n, 1); assert.equal(i1.m.tasks, 2); assert.equal(i1.m.sub, null); assert.deepEqual(i1.st, {});
      assert.deepEqual(await openLive(lk.key, i1.m.meta), { v: 1, gruppe: ["MaxMu", "LiMu"], klasse: "8b", attempt: lAttempt });
      const s2 = liveSocket(WS + q); await s2.opened;
      const i2 = await s2.next();
      assert.equal(i2.n, 2); assert.notEqual(i2.you, i1.you);
      assert.deepEqual(await s1.next(), { t: "peers", n: 2 });
      s1.send("ping"); assert.equal(await s1.next(), "pong");   // beantwortet die Laufzeit selbst (kein Wecken des Raums)
      // Gerät 1 schreibt in Aufgabe 1: Gerät 2 sieht Sperre, Vorschau und den gespeicherten Wert – und kann selbst dort nichts ändern
      s1.send({ t: "lock", k: "a0" });
      assert.deepEqual(await s1.next(), { t: "lock", k: "a0", by: i1.you, ms: 30000 });
      assert.deepEqual(await s2.next(), { t: "lock", k: "a0", by: i1.you, ms: 30000 });
      s1.send({ t: "pv", k: "a0", v: await sealLive(lk.key, "Live-Marker-Zr4 Vor") });
      const pv = await s2.next();
      assert.equal(pv.t, "pv"); assert.equal(await openLive(lk.key, pv.v), "Live-Marker-Zr4 Vor");
      const v1 = await sealLive(lk.key, "Live-Marker-Zr4 Antwort der Gruppe");
      s1.send({ t: "set", k: "a0", v: v1, base: 0 });
      assert.deepEqual(await s1.next(), { t: "ack", k: "a0", ver: 1 });
      const set = await s2.next();
      assert.deepEqual({ ...set, v: 0 }, { t: "set", k: "a0", v: 0, ver: 1, by: i1.you, ms: 30000 }); assert.equal(await openLive(lk.key, set.v), "Live-Marker-Zr4 Antwort der Gruppe");
      s2.send({ t: "set", k: "a0", v: await sealLive(lk.key, "dazwischen"), base: 1 });
      assert.deepEqual(await s2.next(), { t: "deny", k: "a0", why: "locked", by: i1.you, cur: { v: v1, ver: 1 } });
      s2.send({ t: "set", k: "a1", v: await sealLive(lk.key, "zweite Aufgabe") });   // andere Aufgabe: gleichzeitig möglich
      assert.deepEqual(await s2.next(), { t: "ack", k: "a1", ver: 1 });
      await s1.until((m) => m.t === "lock" && m.k === "a1");
      s1.send({ t: "unlock", k: "a0" }); await s2.until((m) => m.t === "lock" && m.k === "a0" && m.by === null); await s1.until((m) => m.t === "lock" && m.k === "a0");
      s2.send({ t: "unlock", k: "a1" }); await s1.until((m) => m.t === "lock" && m.k === "a1" && m.by === null); await s2.until((m) => m.t === "lock" && m.k === "a1");
      // KI zu einer Aufgabe (Prüfung bzw. Hinweise): immer nur ein Gerät gleichzeitig (Zusage); weitere Prüfungen der Gruppe (gezählt im
      // Browser) legt der Raum nur auf dem neuesten Stand ab (base) – sonst „stale“ samt Stand des Raums
      s1.send({ t: "claim", ks: ["f0"] }); assert.equal((await s1.next()).t, "claim"); assert.equal((await s2.next()).t, "claim");
      s2.send({ t: "claim", ks: ["f0"] }); assert.deepEqual(await s2.next(), { t: "deny", claim: true, ks: ["f0"], k: "f0", why: "claimed", by: i1.you });
      const f1 = await sealLive(lk.key, { first: "Live-Marker-Zr4 Antwort der Gruppe", fb: { kind: "list", points: ["Punkt eins"], ok: [true] } });
      s1.send({ t: "set", k: "f0", v: f1, base: 0 });
      assert.deepEqual(await s1.next(), { t: "ack", k: "f0", ver: 1 });
      await s2.until((m) => m.t === "lock" && m.k === "a0" && m.by === null); await s1.until((m) => m.t === "lock" && m.k === "a0");
      s2.send({ t: "claim", ks: ["f0"] });   // eine weitere Prüfung derselben Aufgabe: die Zusage gibt es wieder
      assert.deepEqual(await s2.next(), { t: "claim", ks: ["f0"], by: i2.you, ms: 360000 }); await s1.until((m) => m.t === "claim" && m.by === i2.you);
      s2.send({ t: "set", k: "f0", v: await sealLive(lk.key, "Live-Marker-Zr4 veraltet"), base: 0 });
      assert.deepEqual(await s2.next(), { t: "deny", k: "f0", why: "stale", cur: { v: f1, ver: 1 } });
      s2.send({ t: "set", k: "f0", v: await sealLive(lk.key, "Live-Marker-Zr4 Prüfung 2"), base: 1 });
      assert.deepEqual(await s2.next(), { t: "ack", k: "f0", ver: 2 });
      await s2.until((m) => m.t === "lock" && m.k === "a0" && m.by === null);
      { const d = await s1.until((m) => m.t === "set" && m.k === "f0"); assert.equal(d.ver, 2); assert.equal(await openLive(lk.key, d.v), "Live-Marker-Zr4 Prüfung 2"); }
      await s1.until((m) => m.t === "lock" && m.k === "a0" && m.by === null);
      // unbekannter Raum: Verbindung wird sofort mit 4404 geschlossen
      const s3 = liveSocket(WS + "?code=" + lc + "&room=" + (await deriveLiveKeys(lc, "smokewortqx", "4712")).room);
      assert.equal((await s3.closedP).code, 4404);
      // Abgabe: nur einmal – und nur, wenn es sie in der Datenbank gibt
      s2.send({ t: "claimsub" }); assert.equal((await s2.next()).t, "subclaim"); assert.equal((await s1.next()).t, "subclaim");
      s1.send({ t: "lock", k: "a1" }); assert.deepEqual(await s1.next(), { t: "deny", k: "a1", why: "submitting", by: i2.you });
      s2.send({ t: "sub", attempt: lAttempt, receivedAt: Date.now() }); assert.deepEqual(await s2.next(), { t: "deny", sub: true, why: "nosub" });
      r = await api("POST", "/api/submit", { code: lc, envelope: await makeEnvelope(T.publicKey, { v: 1, stage: "final", answers: [] }), stage: "final", attempt: lAttempt }); submitCount++;
      assert.equal(r.status, 200, r.text);
      const sol = await sealLive(lk.key, { answers: ["Live-Marker-Zr4 Antwort der Gruppe", "zweite Aufgabe"] });
      s2.send({ t: "sub", attempt: lAttempt, receivedAt: r.json.receivedAt, sol });
      const done = await s2.next();
      assert.equal(done.t, "sub"); assert.equal(done.sub.receivedAt, r.json.receivedAt); assert.deepEqual(done.sol, { v: sol, ver: 1 });
      assert.equal((await s1.next()).t, "sub");
      s1.send({ t: "set", k: "a0", v: v1, base: 1 }); assert.equal((await s1.next()).why, "submitted");
      r = await api("POST", "/api/live/join", { code: lc, room: lk.room });
      assert.equal(r.json.submitted, true);
      // wer später wieder öffnet: abgegeben, samt Lösungen für die PDF
      const s4 = liveSocket(WS + q); await s4.opened;
      const i4 = await s4.next();
      assert.equal(i4.m.sub.receivedAt, done.sub.receivedAt); assert.equal(i4.m.sub.gone, false);
      assert.deepEqual(Object.keys(i4.st).sort(), ["a0", "a1", "f0", "sol"]);
      assert.deepEqual(await openLive(lk.key, i4.st.sol.v), { answers: ["Live-Marker-Zr4 Antwort der Gruppe", "zweite Aufgabe"] });
      // gespeichert ist alles nur verschlüsselt (Speicher des Raums und Datenbank); Gegenprobe: der verschlüsselte Wert steht dort
      await sleep(700);
      let seen = 0;
      for (const f of await filesUnder(STATE)) {
        const buf = await readFile(f).catch(() => null); if (!buf) continue;
        // die Kürzel als JSON-Text gesucht (so stünden sie im Klartext): vier oder fünf Buchstaben allein kommen in Base64-Chiffraten auch
        // zufällig vor (so am 02.12.2026: „…RgiLiMuE+o3…“ in einem Umschlag)
        for (const needle of ["Live-Marker-Zr4", "smokewortqx", '"MaxMu"', '"LiMu"']) assert.equal(buf.includes(Buffer.from(needle)), false, needle + " im Klartext in " + f);
        if (buf.includes(Buffer.from(sol.slice(0, 48)))) seen++;
      }
      assert.ok(seen > 0, "Gegenprobe: der Speicher des Raums wurde nicht gefunden");
      // Blatt gelöscht: Raum leer, alle Geräte getrennt (4404), Dazuschalten nicht mehr möglich
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + lc, undefined, { auth })).status, 200);
      for (const s of [s1, s2, s4]) assert.equal((await s.closedP).code, 4404);
      expectErr(await api("POST", "/api/live/join", { code: lc, room: lk.room }), 404, "room_not_found"); misses++;
      const s5 = liveSocket(WS + q); assert.equal((await s5.closedP).code, 4404);
    }
    ok("Live-Gruppenarbeit: Raum (Durable Object) aus Zugangswort + Zahlencode, zwei Geräte per WebSocket – Sperre je Aufgabe, Vorschau, Versionen, KI zu einer Aufgabe nur von einem Gerät (weitere Prüfungen auf dem neuesten Stand), Abgabe nur einmal, alles nur verschlüsselt gespeichert, gelöscht mit dem Blatt");

    step = "Erstversuch";
    const attempt = "0123456789abcdef";
    const firstPayload = { ...payload, stage: "first", answers: payload.answers.map((a) => ({ first: a.final, final: null })), submittedAt: null };
    const envFirst = await makeEnvelope(sheetPub.publicKey, firstPayload);
    expectErr(await api("POST", "/api/submit", { code, envelope: envFirst, stage: "first" }), 400, "bad_request");          // Kennung fehlt
    expectErr(await api("POST", "/api/submit", { code, envelope: envFirst, stage: "first", attempt: "nein" }), 400, "bad_request");
    r = await api("POST", "/api/submit", { code, envelope: envFirst, stage: "first", attempt }); submitCount++;
    assert.equal(r.status, 200, r.text); const firstId = r.json.id;
    r = await api("GET", "/api/teacher/sheets/" + code + "/submissions", undefined, { auth });
    assert.deepEqual(r.json.submissions.map((s) => s.stage), ["final", "first"]);
    r = await api("GET", "/api/teacher/sheets", undefined, { auth });
    assert.deepEqual([r.json.sheets[0].submissionCount, r.json.sheets[0].firstCount], [1, 1]);
    r = await api("POST", "/api/submit", { code, envelope, stage: "final", attempt }); submitCount++;   // Abgabe derselben Bearbeitung
    assert.equal(r.status, 200, r.text); assert.equal(r.json.id, firstId); assert.equal(r.json.replaced, "first");
    const finalAt = r.json.receivedAt;
    r = await api("POST", "/api/submit", { code, envelope: envFirst, stage: "first", attempt }); submitCount++;   // verspäteter Erstversuch
    assert.equal(r.status, 200, r.text); assert.equal(r.json.kept, true);
    r = await api("GET", "/api/teacher/sheets/" + code + "/submissions", undefined, { auth });
    assert.deepEqual(r.json.submissions.map((s) => s.stage), ["final", "final"]);
    assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[1].envelope), payload);
    r = await api("GET", "/api/teacher/sheets", undefined, { auth });
    assert.deepEqual([r.json.sheets[0].submissionCount, r.json.sheets[0].firstCount], [2, 0]);
    // „feedback2“ (nur noch ältere, gecachte Seiten): ersetzt nie eine Abgabe, legt nie eine an, zählt nicht; ohne vom Server abgelegte
    // finale Rückmeldung → gone
    const fb2Payload = { ...payload, answers: payload.answers.map((a) => ({ ...a, final: "unterschoben" })), feedback2: { at: new Date().toISOString(), results: payload.answers.map(() => null) } };
    const envFb2 = await makeEnvelope(sheetPub.publicKey, fb2Payload);
    for (const extra of [{ attempt, receivedAt: finalAt }, { attempt: "fedcba9876543210", receivedAt: finalAt }, { attempt, receivedAt: finalAt - 1 }]) {
      r = await api("POST", "/api/submit", { code, envelope: envFb2, stage: "feedback2", ...extra });   // zählt nicht
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json, { ok: true, gone: true });
    }
    expectErr(await api("POST", "/api/submit", { code, envelope: envFb2, stage: "feedback2", attempt }), 400, "bad_request");
    r = await api("GET", "/api/teacher/sheets/" + code + "/submissions", undefined, { auth });
    assert.deepEqual(r.json.submissions.map((s) => s.stage), ["final", "final"]);
    assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[1].envelope), payload);
    assert.deepEqual(r.json.submissions.map((s) => s.finalEnv), [null, null]);
    ok("Erstversuch: stage first mit Kennung; die Abgabe derselben Bearbeitung ersetzt ihn; ein späterer Erstversuch bleibt wirkungslos; „feedback2“ ersetzt nichts (gone)");

    step = "Laufender Zwischenstand";
    {
      // eigenes Blatt (die Zähler des Haupt-Blattes bleiben unberührt); am Ende gelöscht
      let r = await api("POST", "/api/teacher/sheets", { title: "Smoke: laufend", tasks: [{ text: "Frage eins" }, { text: "Frage zwei" }] }, { auth });
      assert.equal(r.status, 200, r.text);
      const lc = r.json.code, latt = "0123456789abcdef", base = "/api/teacher/sheets/" + lc + "/submissions";
      const lp = { v: 1, stage: "live", sheetCode: lc, person: { vorname: "Ole", nachname: "Ma", geburtsdatum: "--02-03", klasse: "6b" }, answers: [{ first: null, final: "Laufend-Marker" }, { first: null, final: "" }], feedback: null };
      r = await api("POST", "/api/progress", { code: lc, attempt: latt, envelope: await makeEnvelope(sheetPub.publicKey, lp) });
      assert.equal(r.status, 200, r.text); assert.equal(typeof r.json.receivedAt, "number"); assert.ok(!r.json.skipped);
      r = await api("POST", "/api/progress", { code: lc, attempt: latt, envelope: await makeEnvelope(sheetPub.publicKey, lp) });   // innerhalb der Drossel
      assert.equal(r.json.skipped, true);
      expectErr(await api("POST", "/api/progress", { code: lc, envelope: await makeEnvelope(sheetPub.publicKey, lp) }), 400, "bad_request");
      expectErr(await api("POST", "/api/progress", { code: "ZZZ999", attempt: latt, envelope: await makeEnvelope(sheetPub.publicKey, lp) }), 404, "not_found");
      r = await api("GET", base + "?list=1", undefined, { auth });
      assert.equal(r.json.list.length, 1); assert.equal(r.json.list[0].stage, "live"); assert.ok(!("envelope" in r.json.list[0]));
      const lid = r.json.list[0].id;
      r = await api("GET", base + "?ids=" + lid, undefined, { auth });
      assert.deepEqual(r.json.rest, []);
      assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[0].envelope), lp);
      r = await api("GET", "/api/teacher/sheets", undefined, { auth });
      const meta = r.json.sheets.find((x) => x.code === lc);
      assert.deepEqual([meta.submissionCount, meta.firstCount, meta.liveCount], [0, 0, 1]);
      // die Abgabe derselben Bearbeitung ersetzt den laufenden Zwischenstand; danach antwortet /api/progress mit done
      const lf = { ...lp, stage: "final", answers: lp.answers.map((a) => ({ first: a.final, final: a.final })) };
      r = await api("POST", "/api/submit", { code: lc, envelope: await makeEnvelope(sheetPub.publicKey, lf), stage: "final", attempt: latt }); submitCount++;
      assert.equal(r.status, 200, r.text);
      r = await api("GET", base, undefined, { auth });
      assert.deepEqual(r.json.submissions.map((x) => x.stage), ["final"]);
      r = await api("POST", "/api/progress", { code: lc, attempt: latt, envelope: await makeEnvelope(sheetPub.publicKey, lp) });
      assert.equal(r.json.done, true);
      r = await api("GET", base + "?list=1", undefined, { auth });
      assert.deepEqual(r.json.list.map((x) => x.stage), ["final"]);
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + lc, undefined, { auth })).status, 200);
    }
    ok("Laufender Zwischenstand: POST /api/progress legt bei Einzelarbeit eine Zeile stage live an (gedrosselt), die Lehrkraft sieht sie in ?list=1 (ohne Umschläge) und holt sie über ?ids= (verschlüsselt); liveCount; die Abgabe ersetzt sie, danach done");

    step = "Finale KI-Rückmeldung entfällt";
    {
      // ältere, noch geöffnete Seiten fragen nach der Abgabe noch die finale KI-Rückmeldung an: 409 final_gone, nichts an die KI, nicht gezählt
      mock.reset();
      for (const extra of [{ final: true, attempt: "00ff11ee22dd33cc", receivedAt: Date.now() }, { final: true }])
        expectErr(await api("POST", "/api/feedback", { code, answers: ["a", "", ""], ...extra }), 409, "final_gone", "Eine finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr.");
      assert.equal(mock.state.requests.length, 0);
    }
    ok("finale KI-Rückmeldung: gibt es nicht mehr (409 final_gone, nichts an die KI)");

    step = "Lösungsteil (Lehrkraft)";
    const solTasks = [
      { text: "Erkläre die Photosynthese.", solution: "- Licht\n- Chloroplasten" },
      { text: "Setze ein.", answer: { type: "gap", mode: "free", parts: ["Die Hauptstadt ist ", "."], gaps: [{ a: "Paris", alts: ["Lutetia"] }] } },
      { text: "Ordne zu.", answer: { type: "map", map: "world", items: [{ id: "kaffee", label: "Kaffee", countries: [{ id: "076", name: "Brasilien" }] }] } },
    ];
    let solCode;
    {
      let r;   // eigenes r (siehe Checkliste)
      r = await api("POST", "/api/teacher/sheets", { title: "Smoke: Lösungen", tasks: solTasks }, { auth });
      assert.equal(r.status, 200, r.text);
      solCode = r.json.code;
      const sp = "/api/teacher/sheets/" + solCode + "/solution";
      expectErr(await api("GET", sp), 401, "unauthorized");
      expectErr(await api("POST", sp, {}), 401, "unauthorized");
      expectErr(await api("PUT", sp, { tasks: [] }), 401, "unauthorized");
      r = await api("GET", sp, undefined, { auth });
      assert.deepEqual(r.json, { ok: true, solution: null, aiReady: true, checklist: { final: false, grade: null } });
      // erst die Checkliste bestätigen (mit Jahrgangsstufe), dann schlägt die KI den Lösungsteil vor – nur Inhalte der Lehrkraft
      r = await api("PUT", "/api/teacher/sheets/" + solCode + "/checklist", { ai: true, grade: 10, tasks: [{ n: 1, points: ["Du nennst das Licht.", "Du nennst die Chloroplasten."] }] }, { auth });
      assert.equal(r.status, 200, r.text);
      mock.reset();
      r = await api("POST", sp, {}, { auth });
      assert.equal(r.status, 200, r.text);
      const e = expectedSolution([1]);
      const draft = { v: 1, ai: true, tasks: [{ n: 1, text: e.tasks[0].text }, { n: 2, text: "" }, { n: 3, text: "" }], sachlage: e.sachlage, terms: e.terms };
      assert.deepEqual(r.json, { ok: true, draft, final: null, generated: true });
      assert.deepEqual(mock.state.requests.map((q) => q.kind), ["solution"]);
      const su = mock.state.requests[0].messages[1].content;
      assert.ok(su.startsWith("Lerngruppe: Klasse 10 (Sekundarstufe I)\n\nAufgaben, Material, Erwartungen und Checklisten der Lehrkraft:\n\n### Aufgabe 1\n"), su);
      assert.ok(su.includes("Checkliste der Lehrkraft (die Musterlösung erfüllt alle Punkte):\n<<<\n1. Du nennst das Licht.\n2. Du nennst die Chloroplasten.\n>>>"), su);
      assert.equal(/Paris|Lutetia|Brasilien|Antwort zu Aufgabe/.test(su), false, "keine Lösungen von Lückentext und Weltkarte, keine Antworten");
      r = await api("POST", sp, {}, { auth });
      assert.equal(r.json.generated, false); assert.equal(mock.state.requests.length, 1, "einmal: ohne force kein zweiter KI-Aufruf");
      // bestätigen: Grenzen, dann gültig
      expectErr(await api("PUT", sp, { terms: Array.from({ length: 9 }, (_, i) => ({ t: "B" + i, d: "E" })) }, { auth }), 400, "bad_request", "Höchstens 8 Fachbegriffe.");
      expectErr(await api("PUT", sp, { tasks: [{ n: 4, text: "x" }] }, { auth }), 400, "bad_request", "Der Lösungsteil hat ein ungültiges Format.");
      const solFinal = { v: 1, ai: true, tasks: [{ n: 1, text: "Pflanzen brauchen Licht.\nSie haben Chloroplasten." }, { n: 2, text: "" }, { n: 3, text: "" }],
        sachlage: "Lösungsteil-Marker zur Sachlage.", terms: [{ t: "Photosynthese", d: "Aufbau von Zucker mit Licht." }] };
      r = await api("PUT", sp, { ai: true, tasks: [{ n: 1, text: "Pflanzen brauchen Licht.\r\nSie haben Chloroplasten.  " }], sachlage: " Lösungsteil-Marker zur Sachlage. ", terms: solFinal.terms }, { auth });
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.final, solFinal);
      r = await api("GET", sp, undefined, { auth });
      assert.deepEqual([r.json.solution.draft, r.json.solution.final, r.json.checklist], [null, solFinal, { final: true, grade: 10 }]);
      r = await api("GET", "/api/teacher/sheets", undefined, { auth });
      assert.deepEqual([r.json.sheets.find((x) => x.code === solCode).solution, r.json.sheets.find((x) => x.code === solCode).ckOpen], [true, 0]);
      assert.equal((await api("GET", "/api/sheet/" + solCode)).text.includes("Lösungsteil-Marker"), false, "erst nach der Abgabe");
    }
    ok("Lösungsteil: nur mit Anmeldung; Vorschlag der KI einmal (mit der bestätigten Checkliste und der Lerngruppe, ohne Lösungen von Lückentext und Weltkarte), Bestätigen mit Grenzen, in der Übersicht; öffentlich erst nach der Abgabe");

    step = "Lösungen nach der Abgabe";
    {
      let r;   // eigenes r (siehe Checkliste)
      const sAttempt = "00ff11ee22dd33cc";
      const sPayload = { v: 1, stage: "final", sheetCode: solCode, sheetTitle: "Smoke: Lösungen", person: { vorname: "Fin", nachname: "Al", geburtsdatum: "--06-07", klasse: "9a" },
        answers: [{ first: "Licht", final: "Licht" }, { first: "Lücke 1: Paris", final: "Lücke 1: Paris" }, { first: "", final: "Kaffee → Brasilien\nZugeordnet: 1 von 1" }],
        feedback: null, noAi: "declined", submittedAt: new Date().toISOString() };
      const sEnv = await makeEnvelope(T.publicKey, sPayload);
      const sol = (extra) => api("POST", "/api/solution", { code: solCode, attempt: sAttempt, ...extra });
      expectErr(await sol({}), 400, "bad_request", "Die Lösungen gibt es nur zur eigenen Abgabe.");
      expectErr(await sol({ receivedAt: Date.now() }), 409, "solution_gone", "Zu deiner Abgabe gibt es keine Lösungen (mehr).");   // noch keine Abgabe
      r = await api("POST", "/api/submit", { code: solCode, envelope: sEnv, stage: "final", attempt: sAttempt }); submitCount++;
      assert.equal(r.status, 200, r.text);
      const sId = r.json.id, sAt = r.json.receivedAt;
      expectErr(await sol({ receivedAt: sAt - 1 }), 409, "solution_gone");   // eine andere Fassung
      expectErr(await sol({ receivedAt: sAt, attempt: "fedcba9876543210" }), 409, "solution_gone");
      mock.reset();
      r = await sol({ receivedAt: sAt });
      assert.equal(r.status, 200, r.text); assert.equal(r.headers.get("cache-control"), "no-store");
      assert.deepEqual(r.json, { ok: true,
        checklist: { ai: true, tasks: [{ n: 1, points: ["Du nennst das Licht.", "Du nennst die Chloroplasten."] }, { n: 2, points: [] }, { n: 3, points: [] }] },
        solution: { ai: true, tasks: [{ n: 1, text: "Pflanzen brauchen Licht.\nSie haben Chloroplasten." }, { n: 2, text: "" }, { n: 3, text: "" }],
          sachlage: "Lösungsteil-Marker zur Sachlage.", terms: [{ t: "Photosynthese", d: "Aufbau von Zucker mit Licht." }] },
        gaps: [null, ["Paris"], null], maps: [null, null, [{ label: "Kaffee", countries: ["Brasilien"] }]], tids: ["n1", "n2", "n3"] });   // tids: Kennungen der Aufgaben (Live-Bearbeiten)
      assert.equal(mock.state.requests.length, 0, "ohne KI");
      // abgeschlossen: eine neue Abgabe derselben Bearbeitung ersetzt sie nicht mehr (nicht gezählt); ein „Nachreichen“ einer älteren Seite findet nichts
      expectErr(await api("POST", "/api/submit", { code: solCode, envelope: sEnv, stage: "final", attempt: sAttempt }), 409, "final_locked",
        "Diese Abgabe ist schon abgeschlossen und lässt sich nicht mehr ändern.");
      r = await api("POST", "/api/submit", { code: solCode, envelope: sEnv, stage: "feedback2", attempt: sAttempt, receivedAt: sAt });
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json, { ok: true, gone: true });
      r = await sol({ receivedAt: sAt });   // noch einmal herunterladen: dieselben Lösungen
      assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.gaps, [null, ["Paris"], null]);
      r = await api("GET", "/api/teacher/sheets/" + solCode + "/submissions", undefined, { auth });
      assert.equal(r.json.submissions.length, 1); assert.equal(r.json.submissions[0].id, sId); assert.equal(r.json.submissions[0].finalEnv, null);
      assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[0].envelope), sPayload, "der Umschlag der Abgabe bleibt, wie er angekommen ist");
      // mit dem Blatt gelöscht (Checkliste, Lösungsteil, Abgaben)
      assert.equal((await api("DELETE", "/api/teacher/sheets/" + solCode, undefined, { auth })).status, 200);
      expectErr(await api("GET", "/api/teacher/sheets/" + solCode + "/solution", undefined, { auth }), 404, "not_found");
      expectErr(await sol({ receivedAt: sAt }), 404, "not_found");
    }
    ok("Lösungen nach der Abgabe: nur zur eigenen Abgabe (sonst 409 solution_gone), bestätigte Checkliste, Lösungsteil, Lösungen von Lückentext und Weltkarte, nie gecacht, ohne KI; danach abgeschlossen (409 final_locked), „feedback2“ findet nichts (gone)");

    step = "Datenbank ohne Klartext";
    await sleep(500);
    let scanned = 0;
    const control = { "Sauerstoff entsteht als Nebenprodukt": 0, '"apiKeyEnc"': 0, '"ek":"': 0 };   // Gegenprobe: Scan sieht die DB
    for (const f of await filesUnder(STATE)) {
      const buf = await readFile(f).catch(() => null); if (!buf) continue;
      scanned++;
      for (const needle of ["Zebrafink-Marker", "Ergänzt-Marker", "Zwischenstand-Marker-Qx7", "K7QM4X2P", '"geburtsdatum"', '"apiKey":"test"', '"apiKey":']) {
        assert.equal(buf.includes(Buffer.from(needle)), false, needle + " im Klartext in " + f);
      }
      for (const needle of Object.keys(control)) if (buf.includes(Buffer.from(needle))) control[needle]++;
    }
    assert.ok(scanned > 0, "keine D1-Dateien gefunden");
    for (const [needle, n] of Object.entries(control)) assert.ok(n > 0, "Gegenprobe fehlt: " + needle);
    ok("D1-Dateien (" + scanned + ") enthalten weder Antworten, Personendaten noch den API-Schlüssel im Klartext");

    step = "Passwort ändern";
    const kdf2 = { salt: b64(crypto.getRandomValues(new Uint8Array(16))), iterations: 600000 };
    const T2 = await deriveTeacherKeys("Neues Passwort 2026!", kdf2);
    r = await api("POST", "/api/teacher/password", { newAuthKey: T2.authKey, kdf: kdf2, encPrivateKey: await sealPrivateKey(T2.encKey, T.pkcs8) }, { auth });
    assert.deepEqual(r.json, { ok: true }, r.text);
    expectErr(await api("POST", "/api/teacher/login", undefined, { auth }), 401, "unauthorized"); authFails++;
    auth = T2.authKey;
    r = await api("POST", "/api/teacher/login", undefined, { auth });
    assert.equal(r.json.publicKey, T.publicKey);
    privateKey = await openPrivateKey(T2.encKey, r.json.encPrivateKey);
    r = await api("GET", "/api/teacher/sheets/" + code + "/submissions", undefined, { auth });
    assert.deepEqual(await openEnvelope(privateKey, r.json.submissions[0].envelope), payload);
    ok("Passwort ändern: altes ungültig, neues gültig, Abgaben weiter lesbar");

    step = "Löschen";
    // ein einzelner Eintrag (Löschwunsch einer Person): nur diese id; ungültige ids → 400, nichts gelöscht
    const subIds = r.json.submissions.map((x) => x.id);
    assert.equal(subIds.length, 2);
    expectErr(await api("DELETE", "/api/teacher/sheets/" + code + "/submissions", { ids: [] }, { auth }), 400, "bad_request");
    r = await api("DELETE", "/api/teacher/sheets/" + code + "/submissions", { ids: [subIds[0]] }, { auth });
    assert.deepEqual(r.json, { ok: true, deleted: 1 }, r.text);
    r = await api("GET", "/api/teacher/sheets/" + code + "/submissions", undefined, { auth });
    assert.deepEqual(r.json.submissions.map((x) => x.id), [subIds[1]]);
    r = await api("DELETE", "/api/teacher/sheets/" + code + "/submissions", undefined, { auth });
    assert.deepEqual(r.json, { ok: true, deleted: 1 });
    r = await api("GET", "/api/teacher/sheets/" + code + "/submissions", undefined, { auth });
    assert.deepEqual(r.json, { ok: true, submissions: [], next: null });
    r = await api("POST", "/api/submit", { code, envelope }); submitCount++;
    assert.equal(r.status, 200);
    r = await api("DELETE", "/api/teacher/sheets/" + code, undefined, { auth });
    assert.equal(r.json.ok, true); assert.equal(r.json.deletedSubmissions, 1);
    expectErr(await api("GET", "/api/teacher/sheets/" + code, undefined, { auth }), 404, "not_found");
    r = await api("GET", "/api/sheet/" + code + "/images/" + img1.id); misses++; expectErr(r, 404, "not_found");   // Bilder mit dem Blatt gelöscht
    r = await api("GET", "/api/sheet/" + code + "/files/" + fileId); misses++; expectErr(r, 404, "not_found");   // PDF-Dateien mit dem Blatt gelöscht
    expectErr(await api("DELETE", "/api/teacher/sheets/" + code, undefined, { auth }), 404, "not_found");
    r = await api("GET", "/api/sheet/" + code); misses++;
    expectErr(r, 404, "not_found");
    ok("Abgaben löschen (einzeln per ids und alle, {deleted:n}), Blatt samt Abgaben löschen, danach 404");

    step = "Datenschutz und Löschfrist";
    r = await api("GET", "/api/teacher/privacy", undefined, { auth });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.privacy, { retentionDays: 30, auto: true });
    expectErr(await api("PUT", "/api/teacher/privacy", { retentionDays: 3 }, { auth }), 400, "bad_request");
    expectErr(await api("PUT", "/api/teacher/privacy", { retentionDays: 7 }), 401, "unauthorized");   // ohne Anmeldung (zählt nicht als Fehlversuch)
    // eine ältere, noch gecachte Seite schickt Schulangaben mit: gespeichert wird nur die Frist
    r = await api("PUT", "/api/teacher/privacy", { school: { name: "Smoke-Schule" }, retentionDays: 7 }, { auth });
    assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.privacy, { retentionDays: 7, auto: false }); assert.equal(r.json.deleted, 0);
    assert.equal(r.text.includes("Smoke-Schule"), false);
    // öffentlich für die Seite „Impressum & Datenschutz“: Frist und KI-Empfänger wie beim Blatt, nicht gecacht
    r = await api("GET", "/api/privacy");
    assert.equal(r.status, 200, r.text); assert.equal(r.headers.get("cache-control"), "no-store");
    assert.deepEqual(r.json, { ok: true, retentionDays: 7, aiRecipients: [{ id: "custom:127.0.0.1:" + MOCK_PORT, label: "127.0.0.1:" + MOCK_PORT + " (Betreiber und Sitz: vom Betreiber dieser Seite zu prüfen)",
      transfer: "vom Betreiber dieser Seite beim Anbieter zu prüfen" }] });
    // eigenes Blatt: der Zeitplan (scheduled) löscht nach der Frist – lokal ausgelöst über /cdn-cgi/local/scheduled (time = geplanter
    // Zeitpunkt). Ein Lauf in der Zukunft räumt auch alle Sperr-Zähler ab – deshalb erst ganz am Ende (Schritt „Zeitplan“).
    const cronSheet = await api("POST", "/api/teacher/sheets", { title: "Löschfrist", tasks: [{ text: "Frage" }] }, { auth });
    assert.equal(cronSheet.status, 200, cronSheet.text);
    assert.deepEqual((await api("GET", "/api/sheet/" + cronSheet.json.code)).json.sheet.privacy, { retentionDays: 7 });
    const cronEnv = await makeEnvelope(T.publicKey, { v: 1, sheetCode: cronSheet.json.code, person: { vorname: "Lö", nachname: "Fr", geburtsdatum: "--01-01", klasse: "5a" }, answers: [{ first: "x", final: "x" }] });
    r = await api("POST", "/api/submit", { code: cronSheet.json.code, envelope: cronEnv }); submitCount++;
    assert.equal(r.status, 200, r.text); assert.equal(r.json.retentionDays, 7);
    const cron = async (time) => {
      const res = await fetch(BASE + "/cdn-cgi/local/scheduled?cron=" + encodeURIComponent("17 2 * * *") + "&time=" + time + "&format=json");
      const body = await res.text();
      assert.equal(res.status, 200, "scheduled: " + body.slice(0, 300));
      assert.match(body, /"outcome":"ok"/);
    };
    const cronSubs = async () => (await api("GET", "/api/teacher/sheets/" + cronSheet.json.code + "/submissions", undefined, { auth })).json.submissions.length;
    await cron(Date.now());
    assert.equal(await cronSubs(), 1, "noch innerhalb der Frist");
    ok("Löschfrist: GET/PUT (Frist 7–365, Schulangaben ignoriert), öffentlich mit dem Blatt, über /api/privacy und mit der Abgabe; Zeitplan läuft (innerhalb der Frist bleibt alles)");

    step = "KI-Schlüssel abgelehnt";
    r = await api("PUT", "/api/teacher/ai", { provider: "custom", model: "", baseUrl: mock.url, apiKey: "bad" }, { auth });
    assert.equal(r.status, 200); assert.match(r.json.warning, /abgelehnt/);
    r = await api("POST", "/api/teacher/ai/test", undefined, { auth });
    expectErr(r, 502, "ai_error"); assert.match(r.json.error, /abgelehnt \(HTTP 401/);
    ok("abgelehnter Schlüssel: Speichern mit Warnung, Test → 502 mit ausführlicher Meldung für die Lehrkraft");

    step = "Sperren";
    for (; doorFails < 10; doorFails++) expectErr(await api("POST", "/api/teacher/door", { doorCode: "1234" }), 403, "wrong_code");
    r = await api("POST", "/api/teacher/door", { doorCode: "1234" });
    expectErr(r, 429, "rate_limited"); assert.ok(r.json.retryAfter > 600 && r.json.retryAfter <= 900); assert.equal(r.headers.get("retry-after"), String(r.json.retryAfter));
    r = await api("POST", "/api/teacher/door", { doorCode: "1104" });
    assert.equal(r.status, 200, "der richtige Türcode geht trotz Sperre: " + r.text);
    ok("Türcode: nach 10 Fehlversuchen 429 für falsche Codes (Retry-After gesetzt); der richtige Code geht weiter");
    for (; authFails < 10; authFails++) expectErr(await api("POST", "/api/teacher/login", undefined, { auth: wrong.authKey }), 401, "unauthorized");
    expectErr(await api("POST", "/api/teacher/login", undefined, { auth: wrong.authKey }), 429, "rate_limited");
    r = await api("POST", "/api/teacher/login", undefined, { auth });
    assert.equal(r.status, 200, "das richtige Passwort geht trotz Sperre: " + r.text);
    ok("Passwort: nach 10 Fehlversuchen 429 für falsche Passwörter; das richtige geht weiter");
    for (; misses < 30; misses++) expectErr(await api("GET", "/api/sheet/QQQQQ" + "23456789"[misses % 8]), 404, "not_found");
    expectErr(await api("GET", "/api/sheet/QQQQQ2"), 429, "rate_limited");
    r = await api("GET", "/api/sheet/" + otherCode);
    assert.equal(r.status, 200, "gültige Codes öffnen trotz Sperre: " + r.text);
    ok("unbekannte Codes: nach 30 Fehlgriffen 429; gültige Codes öffnen weiter");
    // Abgaben: jede gültige Abgabe und jeder Erstversuch zählt je IP (720/h – seit dem 17.11.2026 ersetzt die Seite den Erstversuch nach
    // jedem KI-Feedback je Aufgabe); unbekannte Codes zählen nicht. Bis 300 neue Abgaben (das Blatt fasst 400), danach ersetzen die Aufrufe
    // einen Erstversuch derselben Bearbeitung (dieselbe Zeile) – gezählt wird jeder; je 8 gleichzeitig (der Zähler ist atomar)
    const SUBMIT_MAX = 720;
    const otherPub = r.json.sheet.publicKey;
    const env2 = await makeEnvelope(otherPub, { v: 1, sheetCode: otherCode, person: { vorname: "Tes", nachname: "Tt", geburtsdatum: "2010-01-01", klasse: "5a" }, answers: [{ first: "", final: "x" }] });
    const envFirst2 = await makeEnvelope(otherPub, { v: 1, stage: "first", sheetCode: otherCode, person: { vorname: "Tes", nachname: "Tt", geburtsdatum: "--01-01", klasse: "5a" }, answers: [{ first: "x", final: null }], feedback: [{ covered: ["x"], missing: [] }] });
    const rlAttempt = "5e5e5e5e5e5e5e5e";
    const submitBatch = async (n, body) => {
      const res = await Promise.all(Array.from({ length: n }, () => api("POST", "/api/submit", body)));
      for (const x of res) assert.equal(x.status, 200, x.text);
      submitCount += n;
      return res;
    };
    while (submitCount < 300) await submitBatch(Math.min(8, 300 - submitCount), { code: otherCode, envelope: env2 });
    const rlRowId = (await submitBatch(1, { code: otherCode, envelope: envFirst2, stage: "first", attempt: rlAttempt }))[0].json.id;   // legt die Zeile an
    while (submitCount < SUBMIT_MAX) {
      const res = await submitBatch(Math.min(8, SUBMIT_MAX - submitCount), { code: otherCode, envelope: envFirst2, stage: "first", attempt: rlAttempt });
      for (const x of res) assert.deepEqual([x.json.id, x.json.replaced], [rlRowId, "first"]);
    }
    expectErr(await api("POST", "/api/submit", { code: otherCode, envelope: env2 }), 429, "rate_limited");
    expectErr(await api("POST", "/api/submit", { code: otherCode, envelope: envFirst2, stage: "first", attempt: rlAttempt }), 429, "rate_limited");   // auch das Ersetzen
    expectErr(await api("POST", "/api/feedback", { code: "AAAAA2", answers: [] }), 404, "not_found");
    ok("Abgabe: die 721. gültige Abgabe bzw. der 721. Erstversuch je IP → 429 (Ersetzen zählt mit, unbekannte Codes zählen nicht)");

    step = "Zeitplan";
    await cron(Date.now() + 8 * 86400e3);   // acht Tage später: nach der Frist von 7 Tagen
    assert.equal(await cronSubs(), 0, "nach der Frist gelöscht");
    assert.equal((await api("GET", "/api/sheet/" + cronSheet.json.code)).status, 200);   // das Blatt selbst bleibt
    assert.equal((await api("POST", "/api/submit", { code: otherCode, envelope: env2 })).status, 200);   // abgelaufene Zähler sind mit aufgeräumt
    assert.equal((await api("DELETE", "/api/teacher/sheets/" + cronSheet.json.code, undefined, { auth })).status, 200);
    ok("Zeitplan (Cron 17 2 * * *, lokal per /cdn-cgi/local/scheduled): Abgaben nach der Frist gelöscht, das Blatt bleibt, abgelaufene Zähler weg");

    console.log("\nSmoke-Test bestanden.");
  } catch (e) {
    console.error("\n✗ Schritt „" + step + "“ fehlgeschlagen:\n", e);
    if (log) console.error("\n--- wrangler (Ende) ---\n" + log.slice(-2500));
    process.exitCode = 1;
  } finally {
    await cleanup();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
