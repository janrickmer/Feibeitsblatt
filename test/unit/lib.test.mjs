// Unit-Tests der reinen Hilfsfunktionen (worker/lib.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CODE_ALPHABET, normalizeCode, isValidCode, formatCode, generateCode, b64Bytes, isB64, b64ToBytes, bytesToB64,
  sha256Hex, timingSafeEqualStr, validateKdf, validateEncPrivateKey, decodeAuthKey, importPublicKey, validateEnvelope,
  validateSheetInput, validateAnswers, validateOnly, normalizeBaseUrl, isAllowedBase, validateAiInput, keyHintOf, defaultTitle,
  bucketOf, ipKey, rateMessage, RATE, sealSecret, openSecret, InputError, LIMITS,
  validateAnswerSpec, withMapChecks, publicAnswer, teacherAnswer, mapCheck,
  validatePrivacyInput, privacyOut, cleanLine, PURGE_SQL, DROP_SCHOOL_SQL, OLDER_THAN_SQL, RETENTION_OPTIONS,
  validateEscapeSpec, escapeOut, ESCAPE_ID_RE, validateFeedbackMeta, validateSolutionMeta, REPLACE_WINDOW_MS, validateSubmitMeta, validateProgressMeta, validateIdList,
  validateSolutionPart, solutionOut, solutionFilled, isGrade, NO_AI_ANSWER_TYPES,
} from "../../worker/lib.js";
import { DatabaseSync } from "node:sqlite";
import { PROVIDERS } from "../../worker/ai.js";

const b64 = (n, fill = 7) => bytesToB64(new Uint8Array(n).fill(fill));
const rejectsWith = (fn, code, status = 400) => assert.throws(fn, (e) => e instanceof InputError && e.code === code && e.status === status);

test("code alphabet: 31 characters without I, L, O, 0, 1", () => {
  assert.equal(CODE_ALPHABET.length, 31);
  assert.equal(new Set(CODE_ALPHABET).size, 31);
  for (const ch of "ILO01") assert.equal(CODE_ALPHABET.includes(ch), false);
});
test("normalizeCode / isValidCode / formatCode", () => {
  assert.equal(normalizeCode(" k7q-m4x "), "K7QM4X");
  assert.equal(normalizeCode("k7q m4x\n"), "K7QM4X");
  assert.equal(normalizeCode(null), "");
  assert.ok(isValidCode("K7QM4X"));
  assert.equal(isValidCode("AAAAAA"), false, "mindestens eine Ziffer");
  assert.equal(isValidCode("234567"), false, "mindestens ein Buchstabe");
  assert.equal(isValidCode("K7QM4O"), false, "O ist nicht im Alphabet");
  assert.equal(isValidCode("K7QM41"), false, "1 ist nicht im Alphabet");
  assert.equal(isValidCode("K7QM4"), false);
  assert.equal(isValidCode("K7QM4XX"), false);
  assert.equal(isValidCode("1104"), false);
  assert.equal(formatCode("K7QM4X"), "K7Q-M4X");
});
test("generateCode: valid, unique, rejection sampling without modulo bias", () => {
  const seen = new Set();
  for (let i = 0; i < 3000; i++) { const c = generateCode(); assert.ok(isValidCode(c), c); seen.add(c); }
  assert.ok(seen.size > 2990);
  // Bytes ≥ 248 werden verworfen: 248 → verworfen, 0 → „A“, 30 → „9“
  let calls = 0;
  const rand = () => { calls++; return calls === 1 ? new Uint8Array([248, 255, 0, 0, 0, 0, 0, 30]) : new Uint8Array(16); };
  assert.equal(generateCode(rand), "AAAAA9");
  // ohne Ziffer → neu würfeln
  let n = 0;
  const rand2 = () => (++n === 1 ? new Uint8Array(16) : new Uint8Array([0, 1, 2, 3, 4, 23]));
  assert.equal(generateCode(rand2), "ABCDE2");
  // Gleichverteilung grob prüfen (jedes Zeichen kommt vor)
  const counts = {};
  for (let i = 0; i < 2000; i++) for (const ch of generateCode()) counts[ch] = (counts[ch] || 0) + 1;
  assert.equal(Object.keys(counts).length, 31);
});
test("base64 helpers", () => {
  assert.equal(b64Bytes("QUJD"), 3); assert.equal(b64Bytes("QUI="), 2); assert.equal(b64Bytes("QQ=="), 1);
  assert.equal(b64Bytes("QUJ"), -1); assert.equal(b64Bytes("QU!D"), -1); assert.equal(b64Bytes(12), -1);
  assert.ok(isB64(b64(12), 12, 12)); assert.equal(isB64(b64(11), 12, 12), false);
  const u = new Uint8Array(70000).map((_, i) => (i * 7919) & 255);
  assert.deepEqual(b64ToBytes(bytesToB64(u)), u);
});
test("sha256Hex and timingSafeEqualStr", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.ok(timingSafeEqualStr("abc", "abc"));
  assert.equal(timingSafeEqualStr("abc", "abd"), false);
  assert.equal(timingSafeEqualStr("abc", "abcd"), false);
  assert.equal(timingSafeEqualStr("", "a"), false);
  assert.ok(timingSafeEqualStr("", ""));
});
test("teacher key material validation", async () => {
  assert.deepEqual(validateKdf({ salt: b64(16), iterations: 600000, extra: 1 }), { salt: b64(16), iterations: 600000 });
  rejectsWith(() => validateKdf({ salt: b64(16), iterations: 99999 }), "bad_request");
  rejectsWith(() => validateKdf({ salt: b64(8), iterations: 600000 }), "bad_request");
  rejectsWith(() => validateKdf(null), "bad_request");
  assert.deepEqual(validateEncPrivateKey({ iv: b64(12), ct: b64(1900) }), { iv: b64(12), ct: b64(1900) });
  rejectsWith(() => validateEncPrivateKey({ iv: b64(16), ct: b64(1900) }), "bad_request");
  assert.equal(decodeAuthKey(b64(32)).length, 32);
  assert.equal(decodeAuthKey(b64(31)), null);
  assert.equal(decodeAuthKey("x"), null);
  const pair = await crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
  const spki = bytesToB64(new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey)));
  const key = await importPublicKey(spki);
  assert.equal(key.algorithm.modulusLength, 2048);
  await assert.rejects(importPublicKey(b64(300)), InputError);
  await assert.rejects(importPublicKey("QUJD"), InputError);
});
test("validateEnvelope: shape, base64, size cap, unknown fields dropped", () => {
  const env = { v: 1, ek: b64(384), iv: b64(12), ct: b64(1000), extra: "weg" };
  assert.deepEqual(JSON.parse(validateEnvelope(env)), { v: 1, ek: env.ek, iv: env.iv, ct: env.ct });
  rejectsWith(() => validateEnvelope({ ...env, v: 2 }), "bad_envelope");
  rejectsWith(() => validateEnvelope({ ...env, v: "1" }), "bad_envelope");
  rejectsWith(() => validateEnvelope({ ...env, iv: b64(16) }), "bad_envelope");
  rejectsWith(() => validateEnvelope({ ...env, ek: "nicht base64!" }), "bad_envelope");
  rejectsWith(() => validateEnvelope({ ...env, ct: "" }), "bad_envelope");
  rejectsWith(() => validateEnvelope(null), "bad_envelope");
  rejectsWith(() => validateEnvelope([]), "bad_envelope");
  rejectsWith(() => validateEnvelope({ ...env, ct: b64(310 * 1024) }), "too_large", 413);
  assert.ok(validateEnvelope({ ...env, ct: b64(290 * 1024) }).length <= LIMITS.envelopeBytes);
});
test("validateSheetInput: trimming, defaults, limits", () => {
  const now = Date.UTC(2026, 9, 14, 23, 30);   // 15.10. in Berlin
  const r = validateSheetInput({ title: "  Mein\n Blatt ", tasks: [{ text: "  Aufgabe\r\n eins  ", solution: " Lösung " }, { text: "Zwei" }] }, now);
  assert.deepEqual(r, { title: "Mein Blatt", tasks: [{ text: "Aufgabe\n eins", solution: "Lösung" }, { text: "Zwei", solution: "" }], escape: null });
  assert.equal(validateSheetInput({ tasks: [{ text: "x" }] }, now).title, "Feibeitsblatt vom 15.10.2026");
  assert.equal(defaultTitle(Date.UTC(2026, 0, 2, 12)), "Feibeitsblatt vom 02.01.2026");
  rejectsWith(() => validateSheetInput({ title: "x", tasks: [] }), "bad_request");
  rejectsWith(() => validateSheetInput({ title: "x", tasks: Array.from({ length: 31 }, () => ({ text: "a" })) }), "bad_request");
  assert.equal(validateSheetInput({ tasks: Array.from({ length: 30 }, () => ({ text: "a" })) }).tasks.length, 30);
  rejectsWith(() => validateSheetInput({ tasks: [{ text: " \n " }] }), "bad_request");
  rejectsWith(() => validateSheetInput({ tasks: [{ text: "a".repeat(4001) }] }), "bad_request");
  assert.equal(validateSheetInput({ tasks: [{ text: "a".repeat(4000), solution: "b".repeat(8000) }] }).tasks[0].solution.length, 8000);
  rejectsWith(() => validateSheetInput({ tasks: [{ text: "a", solution: "b".repeat(8001) }] }), "bad_request");
  assert.throws(() => validateSheetInput({ tasks: [{ text: "a", solution: "b".repeat(8001) }] }), { message: "Aufgabe 1: Die Vorschläge für die Checkliste sind zu lang (höchstens 8000 Zeichen)." });
  rejectsWith(() => validateSheetInput({ title: "t".repeat(201), tasks: [{ text: "a" }] }), "bad_request");
  rejectsWith(() => validateSheetInput({ tasks: [{ text: "a", solution: 5 }] }), "bad_request");
  assert.throws(() => validateSheetInput({ tasks: [{ text: "a", solution: 5 }] }), { message: "Aufgabe 1: Die Vorschläge für die Checkliste müssen ein Text sein." });
  rejectsWith(() => validateSheetInput({ tasks: "a" }), "bad_request");
  assert.equal(validateSheetInput({ tasks: [{ text: "a\u0000b\u0007" }] }).tasks[0].text, "ab");
});
test("validateOnly: null = all tasks; otherwise unique 1-based task numbers, sorted; anything else → bad_answers", () => {
  assert.equal(validateOnly(undefined, 3), null); assert.equal(validateOnly(null, 3), null);
  assert.deepEqual(validateOnly([3, 1], 3), [1, 3]);
  assert.deepEqual(validateOnly([2], 3), [2]);   // „KI-Feedback nur zu dieser Aufgabe“
  assert.deepEqual(validateOnly([1, 2, 3], 3), [1, 2, 3]);   // alle gewählt ist erlaubt (Knopf unten ohne Feedback je Aufgabe schickt kein only)
  for (const bad of [[], [0], [4], [-1], [1, 1], [3, 1, 3], ["1"], [1.5], [NaN], [null], "1", 1, {}, [1, 2, 3, 4]]) rejectsWith(() => validateOnly(bad, 3), "bad_answers");
  // die Seite schickt bei einer Auswahl die übrigen Antworten leer – die Liste bleibt vollständig (eine Antwort je Aufgabe)
  assert.deepEqual(validateAnswers(["", "", "Durch Wärme"], 3), ["", "", "Durch Wärme"]);
  assert.deepEqual(validateAnswers([null, "x", null], 3), ["", "x", ""]);
  rejectsWith(() => validateAnswers(["Durch Wärme"], 3), "bad_answers");
});
test("validateFeedbackMeta: v:2 = Abgleich mit der Checkliste (ohne v ältere Seiten), mode check/hint (Hinweise nur mit v:2 und ok je Punkt), tries je Aufgabe", () => {
  assert.deepEqual(validateFeedbackMeta({}, 3), { v2: false, mode: "check", tries: null, hint: null });
  assert.deepEqual(validateFeedbackMeta({ v: 2, tries: [1, 0, 3] }, 3), { v2: true, mode: "check", tries: [1, 0, 3], hint: null });
  assert.deepEqual(validateFeedbackMeta({ v: 2, mode: "hint", hint: { ok: [true, false], extra: 1 } }, 3), { v2: true, mode: "hint", tries: null, hint: { ok: [true, false], wrong: null } });
  // wrong (angesprochen, aber falsch) je Punkt – nur bei nicht erfüllten; falsche Länge oder Art → 400
  assert.deepEqual(validateFeedbackMeta({ v: 2, mode: "hint", hint: { ok: [true, false, false], wrong: [true, true, false] } }, 3).hint, { ok: [true, false, false], wrong: [false, true, false] });
  for (const wrong of [[true], [1, 0], "ja"]) assert.throws(() => validateFeedbackMeta({ v: 2, mode: "hint", hint: { ok: [true, false], wrong } }, 3), /Unbekannte Art/);
  for (const body of [{ v: 1 }, { v: "2" }, { v: 2, mode: "final" }, { mode: "hint", hint: { ok: [true] } }, { v: 2, mode: "hint" }, { v: 2, mode: "hint", hint: { ok: [] } },
    { v: 2, mode: "hint", hint: { ok: [1] } }, { v: 2, mode: "hint", hint: { ok: Array(41).fill(true) } }, { v: 2, tries: [1, 2] }, { v: 2, tries: [1, 2, -1] }, { v: 2, tries: [1, 2, 1.5] },
    { v: 2, tries: "1" }]) rejectsWith(() => validateFeedbackMeta(body, 3), "bad_request");
  assert.deepEqual([LIMITS.checkMax, LIMITS.gapCheckMax, LIMITS.hintSentences, LIMITS.hintChars], [5, 3, 5, 900]);
});
test("validateSolutionMeta: Lösungen nur zur eigenen Abgabe – Kennung (16 Hex, klein) und Eingang (Ganzzahl > 0)", () => {
  assert.deepEqual(validateSolutionMeta({ attempt: "0123456789ABCDEF", receivedAt: 1730000000000 }), { attempt: "0123456789abcdef", receivedAt: 1730000000000 });
  for (const extra of [{}, { attempt: "0123456789abcdef" }, { receivedAt: 1 }, { attempt: "0123456789abcde", receivedAt: 1 }, { attempt: 1234567890123456, receivedAt: 1 },
    { attempt: "0123456789abcdef", receivedAt: 0 }, { attempt: "0123456789abcdef", receivedAt: 1.5 }, { attempt: "0123456789abcdef", receivedAt: "1" }])
    assert.throws(() => validateSolutionMeta(extra), (e) => e instanceof InputError && e.code === "bad_request" && e.message === "Die Lösungen gibt es nur zur eigenen Abgabe.", JSON.stringify(extra));
  assert.equal(REPLACE_WINDOW_MS, 15 * 60e3);   // so lange nach der Abgabe gibt es die Lösungen
});
test("laufender Zwischenstand: validateProgressMeta (Kennung Pflicht, klein), validateIdList (1–8 positive Ganzzahlen, ohne Doppelte); progress_new je IP", () => {
  assert.deepEqual(validateProgressMeta({ attempt: "AAAABBBBCCCCDDDD" }), { attempt: "aaaabbbbccccdddd" });
  for (const attempt of [undefined, null, "", "zz", "aaaabbbbccccddd", 12]) assert.throws(() => validateProgressMeta({ attempt }), /Ungültige Kennung der Bearbeitung/);
  assert.deepEqual(validateIdList("3,1,3"), [3, 1]);
  for (const raw of ["", null, "0", "-1", "1.5", "a", "1,2,3,4,5,6,7,8,9", "1".repeat(16)]) assert.throws(() => validateIdList(raw), /1 bis 8 Einträge/, String(raw));
  assert.equal(LIMITS.progressIds, 8); assert.equal(LIMITS.progressGapMs, 20000);
  assert.deepEqual(RATE.progress_new, { max: 600, windowMs: 3600e3 });
  assert.match(rateMessage("progress_new", 120), /deine Lehrkraft sieht ihn in etwa 2 Minuten\.$/);
});
test("validateSubmitMeta: „feedback2“ (ältere Seiten) wird weiter geprüft – nur mit Kennung und Eingang", () => {
  assert.deepEqual(validateSubmitMeta({}), { stage: "final", attempt: null, replace: false, receivedAt: null });
  assert.deepEqual(validateSubmitMeta({ stage: "feedback2", attempt: "0123456789ABCDEF", receivedAt: 5 }), { stage: "final", attempt: "0123456789abcdef", replace: true, receivedAt: 5 });
  for (const body of [{ stage: "feedback2" }, { stage: "feedback2", attempt: "0123456789abcdef" }, { stage: "feedback2", attempt: "0123456789abcdef", receivedAt: "5" }])
    rejectsWith(() => validateSubmitMeta(body), "bad_request");
});
test("validateAnswers: count, per-answer and total limits", () => {
  assert.deepEqual(validateAnswers(["a", null, "c\r\nd"], 3), ["a", "", "c\nd"]);
  rejectsWith(() => validateAnswers(["a"], 2), "bad_answers");
  rejectsWith(() => validateAnswers("a", 1), "bad_answers");
  rejectsWith(() => validateAnswers([5], 1), "bad_answers");
  rejectsWith(() => validateAnswers(["a".repeat(8001)], 1), "too_long");
  assert.equal(validateAnswers(Array(5).fill("a".repeat(8000)), 5).length, 5);   // genau 40 000
  rejectsWith(() => validateAnswers(Array(6).fill("a".repeat(7000)), 6), "too_long");
});
test("custom base URL: https required, http only for 127.0.0.1/localhost", () => {
  assert.equal(normalizeBaseUrl("https://api.cerebras.ai/v1/"), "https://api.cerebras.ai/v1");
  assert.equal(normalizeBaseUrl("http://127.0.0.1:8812/v1"), "http://127.0.0.1:8812/v1");
  assert.equal(normalizeBaseUrl("http://localhost:1234/v1"), "http://localhost:1234/v1");
  assert.equal(normalizeBaseUrl("http://example.com/v1"), null);
  assert.equal(normalizeBaseUrl("http://127.0.0.1.evil.com/v1"), null);
  assert.equal(normalizeBaseUrl("https://user:pw@example.com/v1"), null);
  assert.equal(normalizeBaseUrl("https://example.com/v1?x=1"), null);
  assert.equal(normalizeBaseUrl("javascript:alert(1)"), null);
  assert.equal(normalizeBaseUrl("kein url"), null);
  assert.equal(normalizeBaseUrl(""), "");
  assert.ok(isAllowedBase("https://a.b/v1")); assert.equal(isAllowedBase(""), false); assert.equal(isAllowedBase("http://a.b"), false);
});
test("validateAiInput", () => {
  assert.deepEqual(validateAiInput({ provider: "groq", model: " openai/gpt-oss-120b ", apiKey: " gsk_abc " }, PROVIDERS),
    { provider: "groq", model: "openai/gpt-oss-120b", baseUrl: "", apiKey: "gsk_abc" });
  assert.equal(validateAiInput({ provider: "gemini", model: "models/gemini-3.6-flash" }, PROVIDERS).model, "gemini-3.6-flash");
  assert.equal(validateAiInput({ provider: "groq", baseUrl: "https://x.y" }, PROVIDERS).baseUrl, "", "baseUrl nur bei custom");
  assert.equal(validateAiInput({ provider: "custom", baseUrl: "https://x.y/v1/" }, PROVIDERS).baseUrl, "https://x.y/v1");
  rejectsWith(() => validateAiInput({ provider: "custom", baseUrl: "http://x.y/v1" }, PROVIDERS), "bad_request");
  rejectsWith(() => validateAiInput({ provider: "custom" }, PROVIDERS), "bad_request");
  rejectsWith(() => validateAiInput({ provider: "toString" }, PROVIDERS), "bad_request");
  rejectsWith(() => validateAiInput({ provider: "groq", model: "a b" }, PROVIDERS), "bad_request");
  rejectsWith(() => validateAiInput({ provider: "groq", apiKey: "a b" }, PROVIDERS), "bad_request");
  rejectsWith(() => validateAiInput({ provider: "groq", apiKey: 5 }, PROVIDERS), "bad_request");
  assert.equal(keyHintOf("gsk_1234abcd"), "…abcd"); assert.equal(keyHintOf(""), "");
});
test("rate-limit buckets never contain the IP; messages in German", async () => {
  const b = await bucketOf("door", "203.0.113.7");
  assert.match(b, /^door:[0-9a-f]{32}$/);
  assert.equal(b.includes("203"), false);
  assert.notEqual(await bucketOf("door", "203.0.113.7", "pfeffer"), b);
  assert.notEqual(await bucketOf("auth", "203.0.113.7"), b.replace("door", "auth"));
  assert.deepEqual(Object.fromEntries(Object.entries(RATE).map(([k, v]) => [k, [v.max, v.windowMs / 60000]])),
    // feedback, feedback_chars und sheet_feedback am 02.12.2026 angehoben (bis zu 5 Prüfungen und 5 Hinweise je Aufgabe); submit am 17.11.2026 verdoppelt
    { door: [10, 15], auth: [10, 15], auth_all: [200, 60], lookup_miss: [30, 10], feedback: [2400, 60], feedback_chars: [4000000, 60],
      sheet_feedback: [6000, 1440], submit: [720, 60], submit_bytes: [60 * 1024 * 1024, 60], progress_new: [600, 60], checklist: [120, 60],
      draft: [300, 60], live_create: [120, 60], draft_bytes: [60 * 1024 * 1024, 60] });   // online gesicherte Zwischenstände (24.11.2026)
  assert.match(rateMessage("draft", 120), /Zwischenstände online gesichert.*2 Minuten.*bleibt auf diesem Gerät gespeichert/);
  assert.equal(rateMessage("live_create", 120), "Gerade wurden von diesem Netzwerk sehr viele Gruppenarbeiten gestartet. Bitte versucht es in etwa 2 Minuten erneut.");
  assert.match(rateMessage("auth", 61), /^Zu viele falsche Passwörter\. Mit dem richtigen Passwort .* in etwa 2 Minuten möglich\.$/);
  assert.equal(rateMessage("door", 30), "Zu viele Fehlversuche. Ein neuer Versuch ist in etwa 1 Minute möglich.");
  assert.match(rateMessage("lookup_miss", 120), /richtigen Code geht es weiter/);
  assert.match(rateMessage("submit", 600), /10 Minuten/);
  assert.equal(rateMessage("checklist", 90), "Gerade wurden sehr viele Vorschläge (Checkliste, Lösungsteil) bei der KI angefragt. Bitte versuchen Sie es in etwa 2 Minuten erneut – Sie können alles auch selbst eintragen.");
});
test("ipKey: IPv4 unchanged, IPv6 reduced to its /64 prefix, mapped IPv4 unwrapped", () => {
  assert.equal(ipKey("203.0.113.7"), "203.0.113.7");
  assert.equal(ipKey("local"), "local");
  assert.equal(ipKey("2001:db8:1:2::1"), "2001:0db8:0001:0002::/64");
  assert.equal(ipKey("2001:DB8:1:2:ffff:ffff:ffff:ffff"), "2001:0db8:0001:0002::/64");
  assert.equal(ipKey("2001:db8:1:2::1"), ipKey("2001:db8:1:2:abcd::9"));
  assert.notEqual(ipKey("2001:db8:1:2::1"), ipKey("2001:db8:1:3::1"));
  assert.equal(ipKey("::1"), "0000:0000:0000:0000::/64");
  assert.equal(ipKey("::ffff:198.51.100.3"), "198.51.100.3");
  assert.equal(ipKey("[2001:db8::5]"), "2001:0db8:0000:0000::/64");
  assert.equal(ipKey("fe80::1%eth0"), "fe80:0000:0000:0000::/64");
  assert.equal(ipKey("1:2:3"), "1:2:3");   // ungültig: unverändert (eigener Bucket)
});
test("sealSecret/openSecret: AES-GCM at rest, wrong/missing secret → null", async () => {
  const secret = b64(32, 9);
  const sealed = await sealSecret("gsk_geheim", secret);
  assert.equal(JSON.stringify(sealed).includes("geheim"), false);
  assert.equal(await openSecret(sealed, secret), "gsk_geheim");
  assert.equal(await openSecret(sealed, b64(32, 8)), null);
  assert.equal(await openSecret(sealed, ""), null);
  assert.equal(await openSecret({ iv: "x", ct: "y" }, secret), null);
  const sealed2 = await sealSecret("k", "kein base64 – wird gehasht");
  assert.equal(await openSecret(sealed2, "kein base64 – wird gehasht"), "k");
});

/* ---------- Bilder zu Aufgaben: Kopfdaten lesen ---------- */
import { imageInfo, validateImageUpload, imagesForTask, generateImageId, strictB64, IMAGE_ID_RE, IMAGE_MODES } from "../../worker/lib.js";
import { makePng, jpegHeader, webpHeader } from "../png.mjs";

test("imageInfo: PNG, JPEG (SOF0/SOF2, mit Füll- und Kommentarsegmenten), WebP (VP8X/VP8L/VP8)", () => {
  assert.deepEqual(imageInfo(makePng(3, 2)), { mime: "image/png", w: 3, h: 2 });
  assert.deepEqual(imageInfo(new Uint8Array(makePng(1600, 900))), { mime: "image/png", w: 1600, h: 900 });
  assert.deepEqual(imageInfo(jpegHeader(640, 480)), { mime: "image/jpeg", w: 640, h: 480 });
  assert.deepEqual(imageInfo(jpegHeader(1234, 77, { padding: 60000, sofMarker: 0xc2 })), { mime: "image/jpeg", w: 1234, h: 77 });
  const padded = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xff]), jpegHeader(20, 10).subarray(2)]);   // Füllbytes vor dem ersten Marker
  assert.deepEqual(imageInfo(padded), { mime: "image/jpeg", w: 20, h: 10 });
  assert.deepEqual(imageInfo(webpHeader("VP8X", 800, 600)), { mime: "image/webp", w: 800, h: 600 });
  assert.deepEqual(imageInfo(webpHeader("VP8L", 1024, 1)), { mime: "image/webp", w: 1024, h: 1 });
  assert.deepEqual(imageInfo(webpHeader("VP8 ", 320, 240)), { mime: "image/webp", w: 320, h: 240 });
});

test("imageInfo: alles andere → null (kein Bild, zu groß, kaputte Köpfe, GIF/SVG/HTML)", () => {
  assert.equal(imageInfo(new Uint8Array(0)), null);
  assert.equal(imageInfo(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>")), null);
  assert.equal(imageInfo(Buffer.from("GIF89a\x01\x00\x01\x00", "latin1")), null);
  assert.equal(imageInfo(Buffer.from("<html><script>alert(1)</script>")), null);
  assert.equal(imageInfo(makePng(LIMITS.imageSide + 1, 10)), null);
  assert.equal(imageInfo(makePng(10, 10).subarray(0, 20)), null);                       // abgeschnitten vor IHDR-Maßen
  assert.equal(imageInfo(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9])), null);   // Bilddaten ohne Frame-Kopf
  assert.equal(imageInfo(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01])), null);     // Segmentlänge < 2
  assert.equal(imageInfo(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x00, 0x00, 0x05])), null);   // Höhe 0
  const badSig = webpHeader("VP8 ", 5, 5); badSig[23] = 0x00;
  assert.equal(imageInfo(badSig), null);
  assert.equal(imageInfo(Buffer.from("RIFF\0\0\0\0WEBPXXXX" + "\0".repeat(20), "latin1")), null);
});

test("validateImageUpload: Aufgabennummer 1..LIMITS.tasks, Anzeigeart thumb|inline, Base64-Bild mit lesbaren Kopfdaten", () => {
  const png = makePng(40, 30), b64 = png.toString("base64");
  const v = validateImageUpload({ task: 1, mode: "thumb", data: b64 });
  assert.deepEqual([v.task, v.mode, v.bytes, v.info, v.data === b64, v.id, v.alt], [1, "thumb", png.length, { mime: "image/png", w: 40, h: 30 }, true, null, ""]);
  const w = validateImageUpload({ task: 1, mode: "thumb", data: b64, id: "0123456789ABCDEF", alt: "  Skizze \n einer   Zelle\u0007 " });
  assert.deepEqual([w.id, w.alt], ["0123456789abcdef", "Skizze einer Zelle"]);
  rejectsWith(() => validateImageUpload({ task: 1, mode: "thumb", data: b64, id: "nope" }), "bad_request");
  rejectsWith(() => validateImageUpload({ task: 1, mode: "thumb", data: b64, id: 5 }), "bad_request");
  rejectsWith(() => validateImageUpload({ task: 1, mode: "thumb", data: b64, alt: "x".repeat(LIMITS.imageAlt + 1) }), "bad_request");
  rejectsWith(() => validateImageUpload({ task: 1, mode: "thumb", data: b64, alt: ["a"] }), "bad_request");
  // Leerraum im Base64 (atob würde ihn überlesen) → abgelehnt, es wird nur echtes Base64 gespeichert
  rejectsWith(() => validateImageUpload({ task: 1, mode: "thumb", data: b64.slice(0, 8) + " \n  " + b64.slice(8) }), "bad_image");
  assert.equal(validateImageUpload({ task: 30, mode: "INLINE", data: b64 }).mode, "inline");
  for (const t of [0, 31, 1.5, "1", "a", "", null, undefined]) rejectsWith(() => validateImageUpload({ task: t, mode: "thumb", data: b64 }), "bad_request");
  for (const m of ["", "big", "thumbs", null]) rejectsWith(() => validateImageUpload({ task: 1, mode: m, data: b64 }), "bad_request");
  for (const d of ["", "kein base64!", "abc", null, 5, b64.slice(0, 20)]) rejectsWith(() => validateImageUpload({ task: 1, mode: "thumb", data: d }), "bad_image");
  rejectsWith(() => validateImageUpload({ task: 1, mode: "thumb", data: Buffer.from("<svg/>").toString("base64") }), "bad_image");
  rejectsWith(() => validateImageUpload({ task: 1, mode: "thumb", data: Buffer.alloc(LIMITS.imageBytes + 1).toString("base64") }), "too_large", 413);
  rejectsWith(() => validateImageUpload(null), "bad_request");
  // JPEG mit großem Kommentarsegment: Frame-Kopf liegt jenseits der ersten Bytes, aber innerhalb der dekodierten 144 KB
  const jpg = jpegHeader(800, 600, { padding: 60000 });
  assert.deepEqual(validateImageUpload({ task: 2, mode: "inline", data: jpg.toString("base64") }).info, { mime: "image/jpeg", w: 800, h: 600 });
  assert.deepEqual(IMAGE_MODES, ["thumb", "inline", "card"]);
});

test("strictB64: nur echtes Base64 mit passender Länge", () => {
  assert.equal(strictB64("aGFsbG8="), "hallo");
  assert.equal(strictB64("aGFsbG8"), null);        // Länge kein Vielfaches von 4
  assert.equal(strictB64("aGFs bG8="), null);      // Leerraum
  assert.equal(strictB64("aGFs=bG8="), null);      // Padding in der Mitte
  assert.equal(strictB64("aGFsbG8-"), null);       // url-safe-Zeichen
  assert.equal(strictB64(""), null); assert.equal(strictB64(null), null); assert.equal(strictB64(12), null);
  assert.equal(strictB64("YQ=="), "a"); assert.equal(strictB64("YWI="), "ab"); assert.equal(strictB64("YWJj"), "abc");
});

test("imagesForTask + generateImageId", () => {
  const rows = [{ id: "a", task: 2, mode: "inline", w: 10, h: 5, alt: "Zelle" }, { id: "b", task: "1", mode: "weird", w: "3", h: null }, { id: "c", task: 2, mode: "thumb", w: 1, h: 1, alt: null }];
  assert.deepEqual(imagesForTask(rows, 2), [{ id: "a", mode: "inline", w: 10, h: 5, alt: "Zelle" }, { id: "c", mode: "thumb", w: 1, h: 1, alt: "" }]);
  assert.deepEqual(imagesForTask(rows, 1), [{ id: "b", mode: "thumb", w: 3, h: 0, alt: "" }]);
  assert.deepEqual(imagesForTask(undefined, 1), []);
  for (let i = 0; i < 20; i++) assert.match(generateImageId(), IMAGE_ID_RE);
  assert.equal(generateImageId((n) => new Uint8Array(n).fill(255)), "ffffffffffffffff");
});

/* ---------- Material zu Aufgaben ---------- */
import { validateMaterial, materialText, cleanHref } from "../../worker/lib.js";

test("cleanHref: nur http(s), normalisiert; alles andere leer", () => {
  assert.equal(cleanHref(" https://Beispiel.de/Weg?x=1#a "), "https://beispiel.de/Weg?x=1#a");
  assert.equal(cleanHref("http://127.0.0.1:8787/api/health"), "http://127.0.0.1:8787/api/health");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "mailto:a@b.de", "ftp://x.de", "beispiel.de", "", null, undefined, "https://a b.de", "https://x.de/\u0007", "x".repeat(LIMITS.href + 1),
    "https://example.com/" + "ä".repeat(900)])   // nach der Prozent-Kodierung zu lang
    assert.equal(cleanHref(bad), "", String(bad).slice(0, 30));
  assert.equal(cleanHref("https://example.com/" + "ä".repeat(100)), "https://example.com/" + "%C3%A4".repeat(100));
});

test("validateMaterial: normalisiert Läufe, verbindet gleiche Formate, prüft Links und Grenzen", () => {
  assert.deepEqual(validateMaterial(undefined), []); assert.deepEqual(validateMaterial(null), []); assert.deepEqual(validateMaterial([]), []);
  const m = validateMaterial([
    [], [{ t: "Lies " }, { t: "den", f: "ub" }, { t: " Text", f: "" }, { t: "", f: "b" }, { t: "\tjetzt\n" }],
    [{ t: "Quelle", h: "HTTPS://Beispiel.de/x", f: "iii" }, { t: "  " }],
    [], [],
  ], 2);
  assert.deepEqual(m, [[{ t: "Lies " }, { t: "den", f: "bu" }, { t: " Text jetzt " }], [{ t: "Quelle", f: "i", h: "https://beispiel.de/x" }, { t: "  " }]]);
  rejectsWith(() => validateMaterial("x"), "bad_request"); rejectsWith(() => validateMaterial([{}]), "bad_request"); rejectsWith(() => validateMaterial([[5]]), "bad_request");
  rejectsWith(() => validateMaterial([[{ t: 5 }]]), "bad_request"); rejectsWith(() => validateMaterial([[{ t: "a", f: 1 }]]), "bad_request");
  assert.throws(() => validateMaterial([[{ t: "x", h: "javascript:alert(1)" }]], 3), (e) => e instanceof InputError && /Aufgabe 3: Ein Link im Material ist ungültig/.test(e.message));
  rejectsWith(() => validateMaterial([[{ t: "x".repeat(LIMITS.material + 1) }]]), "bad_request");
  rejectsWith(() => validateMaterial(Array.from({ length: LIMITS.materialParagraphs + 1 }, () => [])), "bad_request");
  rejectsWith(() => validateMaterial([Array.from({ length: LIMITS.materialRuns + 1 }, (_, i) => ({ t: "a", f: i % 2 ? "b" : "" }))]), "bad_request");
  rejectsWith(() => validateMaterial([Array.from({ length: LIMITS.materialRuns + 1 }, () => ({ t: "" }))]), "bad_request");   // leere Läufe zählen mit
  rejectsWith(() => validateMaterial([Array.from({ length: LIMITS.materialLinks + 1 }, (_, i) => ({ t: "a", h: "https://x.de/" + i }))]), "bad_request");
  // Steuerzeichen raus, NBSP → Leerzeichen
  assert.deepEqual(validateMaterial([[{ t: "a\u0000b\u00a0c" }]]), [[{ t: "ab c" }]]);
});

test("validateSheetInput nimmt Material je Aufgabe mit (nur wenn vorhanden) und materialText macht reinen Text", () => {
  const r = validateSheetInput({ title: "x", tasks: [{ text: "A", material: [[{ t: "Hallo " }, { t: "Welt", f: "b" }], [], [{ t: "Link", h: "https://x.de" }]] }, { text: "B", material: [] }, { text: "C" }] });
  assert.deepEqual(r.tasks[0].material, [[{ t: "Hallo " }, { t: "Welt", f: "b" }], [], [{ t: "Link", h: "https://x.de/" }]]);
  assert.equal("material" in r.tasks[1], false); assert.equal("material" in r.tasks[2], false);
  assert.equal(materialText(r.tasks[0].material), "Hallo Welt\n\nLink");
  assert.equal(materialText(undefined), ""); assert.equal(materialText([[{ t: "  x " }]]), "x");
});

test("validateSheetInput: formatierte Aufgabenstellung (textFmt) wie Material – text abgeleitet, nur Formatiertes gespeichert, Grenzen der Aufgabenstellung", () => {
  const fmt = [[{ t: "Lies den " }, { t: "Text", f: "b" }, { t: " auf " }, { t: "dieser Seite", h: "HTTPS://Beispiel.de/x" }, { t: "." }], [], [{ t: "Antworte\tdann.", f: "ib" }], []];
  const r = validateSheetInput({ tasks: [{ text: "veraltet", textFmt: fmt, solution: "k" }, { text: "egal", textFmt: [[{ t: " Nur " }, { t: "Text " }]] }, { text: " Drei " }, { textFmt: [[{ t: "Ohne text-Feld", f: "u" }]] }] });
  assert.deepEqual(r.tasks[0], { text: "Lies den Text auf dieser Seite.\n\nAntworte dann.", solution: "k",
    textFmt: [[{ t: "Lies den " }, { t: "Text", f: "b" }, { t: " auf " }, { t: "dieser Seite", h: "https://beispiel.de/x" }, { t: "." }], [], [{ t: "Antworte dann.", f: "bi" }]] });
  assert.deepEqual(r.tasks[1], { text: "Nur Text", solution: "" });   // nichts formatiert oder verlinkt → nur der reine Text
  assert.deepEqual(r.tasks[2], { text: "Drei", solution: "" });
  assert.deepEqual(r.tasks[3], { text: "Ohne text-Feld", solution: "", textFmt: [[{ t: "Ohne text-Feld", f: "u" }]] });
  assert.deepEqual(validateSheetInput({ tasks: [{ text: "A", textFmt: [] }] }).tasks[0], { text: "A", solution: "" });   // leeres textFmt → text gilt
  assert.equal(validateSheetInput({ tasks: [{ text: "a", textFmt: [[{ t: "x".repeat(LIMITS.taskText), f: "b" }]] }] }).tasks[0].text.length, LIMITS.taskText);
  const msg = (tasks, message) => assert.throws(() => validateSheetInput({ tasks }), (e) => e instanceof InputError && e.status === 400 && e.message === message);
  msg([{ text: "A" }, { text: "B", textFmt: [[{ t: "B", h: "javascript:alert(1)" }]] }], "Aufgabe 2: Ein Link in der Aufgabenstellung ist ungültig (erlaubt sind nur Adressen mit http:// oder https://).");
  msg([{ text: "B", textFmt: [[{ t: "B", h: "data:text/html,x" }]] }], "Aufgabe 1: Ein Link in der Aufgabenstellung ist ungültig (erlaubt sind nur Adressen mit http:// oder https://).");
  msg([{ text: "A", textFmt: [[{ t: "x".repeat(LIMITS.taskText + 1), f: "b" }]] }], "Aufgabe 1: Die Aufgabenstellung ist zu lang (höchstens 4000 Zeichen).");
  msg([{ text: "A", textFmt: [[{ t: "x".repeat(2000), f: "b" }], [{ t: "y".repeat(2000) }]] }], "Aufgabe 1: Die Aufgabenstellung ist zu lang (höchstens 4000 Zeichen).");   // mit Zeilenumbruch 4001
  msg([{ text: "A", textFmt: "<b>A</b>" }], "Aufgabe 1: Die Aufgabenstellung hat ein ungültiges Format.");
  msg([{ text: "A", textFmt: [[{ t: 5 }]] }], "Aufgabe 1: Die Aufgabenstellung hat ein ungültiges Format.");
  msg([{ text: "A", textFmt: Array.from({ length: LIMITS.materialParagraphs + 1 }, () => [{ t: "a" }]) }], "Aufgabe 1: Die Aufgabenstellung hat zu viele Absätze (höchstens 200).");
  msg([{ text: "A", textFmt: [Array.from({ length: LIMITS.materialRuns + 1 }, (_, i) => ({ t: "a", f: i % 2 ? "b" : "" }))] }], "Aufgabe 1: Die Aufgabenstellung ist zu kleinteilig formatiert (höchstens 600 Abschnitte).");
  msg([{ text: "A", textFmt: [Array.from({ length: LIMITS.materialLinks + 1 }, (_, i) => ({ t: "a", h: "https://x.de/" + i }))] }], "Aufgabe 1: Zu viele Links in der Aufgabenstellung (höchstens 60).");
  msg([{ text: "A", textFmt: [[{ t: " \n ", f: "b" }]] }], "Aufgabe 1: Bitte eine Aufgabenstellung eintragen.");
  msg([{ solution: "x" }], "Aufgabe 1: Aufgabenstellung fehlt.");
  msg([{ text: 5, textFmt: [] }], "Aufgabe 1: Bitte eine Aufgabenstellung eintragen.");
  // das Material behält seine eigene Grenze und seinen Wortlaut
  assert.throws(() => validateMaterial([[{ t: "x".repeat(LIMITS.material + 1) }]], 1), { message: "Aufgabe 1: Das Material ist zu lang (höchstens 8000 Zeichen)." });
  assert.throws(() => validateMaterial([[{ t: "x", h: "ftp://x.de" }]], 2), { message: "Aufgabe 2: Ein Link im Material ist ungültig (erlaubt sind nur Adressen mit http:// oder https://)." });
});

/* ---------- YouTube-Videos unter dem Material: nur {id, start?, title?}, nie eine URL ---------- */
import { validateVideos, videosOut, VIDEO_ID_RE } from "../../worker/lib.js";
const MAP_V = { type: "map", items: [{ id: "kaffee", label: "Kaffee", countries: [{ id: "076", name: "Brasilien" }] }] };
test("validateVideos: Kennung mit Groß-/Kleinschreibung, Startzeit 1…86399, Titel einzeilig; Doppelte und unbekannte Felder entfallen", () => {
  assert.deepEqual([LIMITS.videosPerTask, LIMITS.videoTitle, LIMITS.videoStart], [3, 120, 86400]);
  for (const id of ["M7lc1UVf-VE", "aqz-KE-bpKQ", "dQw4w9WgXcQ", "Zz_9-aB3cD4", "___________", "-----------"]) assert.ok(VIDEO_ID_RE.test(id), id);
  for (const id of ["M7lc1UVf-V", "M7lc1UVf-VEx", "M7lc1UVf VE", "M7lc1UVf+VE", "M7lc1UVf-VÉ", "M7lc1UVf-VE\n", " M7lc1UVf-VE", "../../x?a=b", ""]) assert.equal(VIDEO_ID_RE.test(id), false, id);
  assert.deepEqual(validateVideos(undefined, 1), []); assert.deepEqual(validateVideos(null, 1), []); assert.deepEqual(validateVideos([], 1), []);
  assert.deepEqual(validateVideos([
    { id: "M7lc1UVf-VE", start: 90, title: "  Foto\nsynthese\u202e\u00a0 ", url: "https://youtu.be/M7lc1UVf-VE?si=TRACKING", html: "<iframe>", thumbnail: "https://i.ytimg.com/x.jpg" },
    { id: "M7lc1UVf-VE", start: 90, title: "doppelt" },   // gleiche Kennung und Startzeit → still weg (das erste bleibt)
    { id: "M7lc1UVf-VE", start: 0, title: "   " },        // andere Startzeit: ein eigenes Video; 0 und leerer Titel → kein Feld
  ], 1), [{ id: "M7lc1UVf-VE", start: 90, title: "Foto synthese" }, { id: "M7lc1UVf-VE" }]);
  assert.deepEqual(validateVideos([{ id: "Zz_9-aB3cD4", start: LIMITS.videoStart - 1, title: "x".repeat(120) }], 1), [{ id: "Zz_9-aB3cD4", start: 86399, title: "x".repeat(120) }]);
  assert.deepEqual(validateVideos([{ id: "dQw4w9WgXcQ", title: "  " + "y".repeat(120) + "\u200b\t " }], 1), [{ id: "dQw4w9WgXcQ", title: "y".repeat(120) }]);   // erst bereinigt, dann gezählt
  const msg = (list, message, n = 2) => assert.throws(() => validateVideos(list, n), (e) => e instanceof InputError && e.status === 400 && e.message === message);
  for (const raw of ["https://youtu.be/M7lc1UVf-VE", 5, true, { id: "M7lc1UVf-VE" }]) msg(raw, "Aufgabe 2: Die Videos haben ein ungültiges Format.");
  msg(Array.from({ length: 4 }, (_, k) => ({ id: "M7lc1UVf-V" + "ABCD"[k] })), "Aufgabe 2: Höchstens 3 YouTube-Videos je Aufgabe.");
  for (const v of [{ id: "abc" }, { id: "M7lc1UVf-v" }, { id: "M7lc1UVf-VE1" }, { id: "dQw4w9WgXc\"" }, { id: "javascript:x" }, { id: "../../x?a=b" },
    { id: "https://www.youtube.com/watch?v=M7lc1UVf-VE" }, { id: 12345678901 }, { id: null }, {}, "M7lc1UVf-VE", null, ["M7lc1UVf-VE"]])
    msg([v], "Aufgabe 2: Video 1: Das ist kein gültiger YouTube-Link.");
  msg([{ id: "M7lc1UVf-VE" }, { id: "nope" }], "Aufgabe 2: Video 2: Das ist kein gültiger YouTube-Link.");
  for (const start of [-1, 1.5, "90", LIMITS.videoStart, NaN, Infinity, true, [90]]) msg([{ id: "M7lc1UVf-VE", start }], "Aufgabe 2: Video 1: Die Startzeit ist ungültig.");
  msg([{ id: "M7lc1UVf-VE", title: "x".repeat(121) }], "Aufgabe 2: Video 1: Der Titel ist zu lang (höchstens 120 Zeichen).");
  msg([{ id: "M7lc1UVf-VE", title: "x".repeat(1e6) }], "Aufgabe 2: Video 1: Der Titel ist zu lang (höchstens 120 Zeichen).");   // vor dem Bereinigen abgelehnt
  msg([{ id: "M7lc1UVf-VE", title: 5 }], "Aufgabe 2: Video 1: Der Titel muss ein Text sein.");
  assert.throws(() => validateVideos("x"), { message: "Die Videos haben ein ungültiges Format." });   // ohne Aufgabennummer
});
test("validateSheetInput nimmt Videos je Aufgabe mit (nur wenn vorhanden, auch bei Tabelle und Weltkarte); Fehler mit Aufgabennummer", async () => {
  const v = [{ id: "aqz-KE-bpKQ", start: 30, title: "Kaffee" }];
  const r = validateSheetInput({ tasks: [{ text: "A", solution: "k", videos: v }, { text: "B", videos: [] }, { text: "C" }, { text: "D", videos: null },
    { text: "Ordne zu", answer: MAP_V, videos: v }, { text: "Tabelle", answer: { type: "table", columns: ["A"], rows: 2 }, videos: v }] });
  assert.deepEqual(r.tasks[0], { text: "A", solution: "k", videos: v });
  for (const k of [1, 2, 3]) assert.equal("videos" in r.tasks[k], false, "Aufgabe " + (k + 1));
  assert.deepEqual([r.tasks[4].videos, r.tasks[5].videos], [v, v]);
  const [t] = await withMapChecks([r.tasks[4]], "K7QM4X");   // die Prüfwerte lassen die Videos stehen
  assert.deepEqual(t.videos, v);
  assert.throws(() => validateSheetInput({ tasks: [{ text: "A" }, { text: "B" }, { text: "C", videos: [{ id: "abc" }] }] }), { message: "Aufgabe 3: Video 1: Das ist kein gültiger YouTube-Link." });
  assert.throws(() => validateSheetInput({ tasks: [{ text: "A", videos: Array(4).fill({ id: "M7lc1UVf-VE" }) }] }), { message: "Aufgabe 1: Höchstens 3 YouTube-Videos je Aufgabe." });
});
test("videosOut: gespeicherte Videos erneut geprüft – wirft nie, Ungültiges entfällt, höchstens 3, ungültige Startzeit = von vorn", () => {
  for (const raw of [undefined, null, "M7lc1UVf-VE", 5, {}, { id: "M7lc1UVf-VE" }, [], [null, 5, "M7lc1UVf-VE", [], { id: "javascript:x" }, { id: "M7lc1UVf-VEx" }]])
    assert.deepEqual(videosOut(raw), [], JSON.stringify(raw));
  assert.deepEqual(videosOut([
    { id: "../../x?a=" }, { id: "m7lc1uvf-ve", start: 5 },   // gültig, aber ein anderes Video (Groß-/Kleinschreibung zählt)
    { id: "M7lc1UVf-VE", start: "1;alert(1)", title: 7, url: "https://evil.example/" },
    { id: "M7lc1UVf-VE", start: 0, title: "doppelt" },
    { id: "aqz-KE-bpKQ", start: LIMITS.videoStart, title: " <img src=x onerror=alert(1)>\u202e " },
    { id: "dQw4w9WgXcQ" },
  ]), [{ id: "m7lc1uvf-ve", start: 5 }, { id: "M7lc1UVf-VE" }, { id: "aqz-KE-bpKQ", title: "<img src=x onerror=alert(1)>" }]);
  assert.deepEqual(videosOut([{ id: "Zz_9-aB3cD4", start: 86399, title: "x".repeat(500) }]), [{ id: "Zz_9-aB3cD4", start: 86399, title: "x".repeat(120) }]);
  assert.deepEqual(videosOut([{ id: "Zz_9-aB3cD4", title: "x".repeat(119) + "\u{1F600}" }]), [{ id: "Zz_9-aB3cD4", title: "x".repeat(119) }]);   // kein halbes Ersatzzeichen-Paar
  // Was validateVideos speichert, liefert videosOut unverändert aus
  const v = validateVideos([{ id: "M7lc1UVf-VE", start: 90, title: "Foto synthese" }, { id: "aqz-KE-bpKQ" }, { id: "Zz_9-aB3cD4", title: "x".repeat(120) }], 1);
  assert.deepEqual(videosOut(JSON.parse(JSON.stringify(v))), v);
});

/* ---------- Antwortarten (Tabelle, Weltkarten-Zuordnung) ---------- */
const MAP = { type: "map", map: "world", items: [
  { id: "kaffee", label: " Kaffee  ", hint: "Bohnen\naus Übersee", image: "0123456789ABCDEF", countries: [{ id: "076", name: "Brasilien" }, { id: "704", name: "Vietnam" }, { id: "076", name: "Brasilien" }], extra: 1 },
  { id: "kakao", label: "Kakao", countries: [{ id: "384", name: "Elfenbeinküste" }] },
] };
test("validateAnswerSpec: text, table and map are normalized; unknown fields dropped", () => {
  assert.equal(validateAnswerSpec(undefined, 1), null);
  assert.equal(validateAnswerSpec({ type: "text", columns: ["x"] }, 1), null);
  assert.deepEqual(validateAnswerSpec({ type: "table", columns: [" Land ", "Grund | Beleg"], rows: 3, foo: 1 }, 2), { type: "table", columns: ["Land", "Grund / Beleg"], rows: 3 });
  assert.deepEqual(validateAnswerSpec(MAP, 1), { type: "map", map: "world", items: [
    { id: "kaffee", label: "Kaffee", hint: "Bohnen aus Übersee", image: "0123456789abcdef", countries: [{ id: "076", name: "Brasilien" }, { id: "704", name: "Vietnam" }] },
    { id: "kakao", label: "Kakao", countries: [{ id: "384", name: "Elfenbeinküste" }] },
  ] });
});
test("validateAnswerSpec: broken specs → 400 with task number", () => {
  const bad = (a, re) => assert.throws(() => validateAnswerSpec(a, 3), (e) => e instanceof InputError && e.status === 400 && /^Aufgabe 3: /.test(e.message) && (!re || re.test(e.message)));
  bad("table"); bad({ type: "essay" }, /Unbekannte Antwortart/);
  bad({ type: "table", columns: [], rows: 1 }); bad({ type: "table", columns: ["a"], rows: 0 }); bad({ type: "table", columns: ["a"], rows: 31 });
  bad({ type: "table", columns: Array(9).fill("a"), rows: 1 }); bad({ type: "table", columns: ["x".repeat(61)], rows: 1 }); bad({ type: "table", columns: ["  "], rows: 1 }, /Spalte 1/);
  bad({ type: "table", columns: ["a"], rows: 1.5 }); bad({ type: "table", columns: [1], rows: 1 });
  const item = { id: "a", label: "A", countries: [{ id: "276", name: "Deutschland" }] };
  bad({ type: "map", map: "europe", items: [item] }); bad({ type: "map", items: [] }); bad({ type: "map", items: Array(41).fill(0).map((_, k) => ({ ...item, id: "a" + k })) });
  bad({ type: "map", items: [item, item] }, /doppelt/); bad({ type: "map", items: [item, { ...item, id: "b" }] }, /Bezeichnung „A“ kommt doppelt vor/); bad({ type: "map", items: [{ ...item, id: "a b" }] }); bad({ type: "map", items: [{ ...item, id: "x".repeat(41) }] });
  bad({ type: "map", items: [{ ...item, label: " " }] }); bad({ type: "map", items: [{ ...item, label: "x".repeat(121) }] }); bad({ type: "map", items: [{ ...item, hint: "x".repeat(401) }] });
  bad({ type: "map", items: [{ ...item, image: "nope" }] }); bad({ type: "map", items: [{ ...item, countries: [] }] });
  bad({ type: "map", items: [{ ...item, countries: Array(11).fill(0).map((_, k) => ({ id: String(100 + k), name: "x" })) }] });
  bad({ type: "map", items: [{ ...item, countries: [{ id: "76", name: "Brasilien" }] }] }); bad({ type: "map", items: [{ ...item, countries: [{ id: "076", name: "" }] }] });
});
test("validateSheetInput: answer stored, map without solution, at most 400 checks per sheet", () => {
  const r = validateSheetInput({ tasks: [{ text: "Ordne zu", solution: "geheim", answer: MAP }, { text: "Tabelle", solution: "k", answer: { type: "table", columns: ["A"], rows: 2 } }, { text: "Text", answer: { type: "text" } }] });
  assert.equal(r.tasks[0].solution, "");
  assert.deepEqual(r.tasks[1], { text: "Tabelle", solution: "k", answer: { type: "table", columns: ["A"], rows: 2 } });
  assert.deepEqual(r.tasks[2], { text: "Text", solution: "" });
  const items = (p) => Array(40).fill(0).map((_, k) => ({ id: p + k, label: "L" + k, countries: Array(10).fill(0).map((_, j) => ({ id: String(100 + j), name: "N" })) }));
  assert.doesNotThrow(() => validateSheetInput({ tasks: [{ text: "a", answer: { type: "map", items: items("a") } }] }));   // 400 genau
  assert.throws(() => validateSheetInput({ tasks: [{ text: "a", answer: { type: "map", items: items("a") } }, { text: "b", answer: { type: "map", items: items("b").slice(0, 1) } }] }), /höchstens 400/);
  assert.throws(() => validateSheetInput({ tasks: [{ text: "a", answer: { type: "table", columns: ["A"] } }] }), /Aufgabe 1: Die Tabelle braucht/);
});
test("map checks: SHA-256 of code|item|country, never countries in public answer, card image only when stored", async () => {
  const a = validateAnswerSpec(MAP, 1);
  const [t] = await withMapChecks([{ text: "x", solution: "", answer: a }], "K7QM4X");
  assert.deepEqual(t.answer.items[0].checks, [await sha256Hex("K7QM4X|kaffee|076"), await sha256Hex("K7QM4X|kaffee|704")]);
  assert.equal(await mapCheck("K7QM4X", "kakao", "384"), t.answer.items[1].checks[0]);
  const pub = await publicAnswer(t.answer, "K7QM4X", new Set());
  assert.deepEqual(pub.items[0], { id: "kaffee", label: "Kaffee", hint: "Bohnen aus Übersee", checks: t.answer.items[0].checks });
  assert.equal(/Brasilien|Vietnam|"076"|countries/.test(JSON.stringify(pub)), false);
  assert.equal((await publicAnswer(t.answer, "K7QM4X", new Set(["0123456789abcdef"]))).items[0].image, "0123456789abcdef");
  // ohne gespeicherte Prüfwerte (oder kaputte) werden sie berechnet
  assert.deepEqual((await publicAnswer(a, "K7QM4X", null)).items[1].checks, [await sha256Hex("K7QM4X|kakao|384")]);
  assert.deepEqual(teacherAnswer(t.answer).items[0], { id: "kaffee", label: "Kaffee", hint: "Bohnen aus Übersee", image: "0123456789abcdef", countries: [{ id: "076", name: "Brasilien" }, { id: "704", name: "Vietnam" }] });
  assert.deepEqual([teacherAnswer(undefined), await publicAnswer({ type: "evil" }, "K7QM4X")], [{ type: "text" }, { type: "text" }]);
});

/* ---------- Antwortart Foto ---------- */
test("Antwortart Foto: {type:\"photo\"} ohne weitere Felder, Vorschläge für die Checkliste bleiben, höchstens LIMITS.photoTasks je Blatt", () => {
  assert.deepEqual(validateAnswerSpec({ type: "photo" }, 1), { type: "photo" });
  assert.deepEqual(validateAnswerSpec({ type: "photo", hint: "Plakat", maxBytes: 1, columns: ["x"] }, 2), { type: "photo" });   // unbekannte Felder entfallen
  assert.throws(() => validateAnswerSpec({ type: "foto" }, 3), { message: "Aufgabe 3: Unbekannte Antwortart (möglich: Textfeld, Tabelle, Weltkarten-Zuordnung, Foto, Lückentext, Argumentationswippe)." });
  assert.deepEqual([...NO_AI_ANSWER_TYPES].sort(), ["map", "photo"]);
  const r = validateSheetInput({ tasks: [{ text: "Fotografiere dein Plakat.", solution: "Plakat mit Überschrift", answer: { type: "photo", extra: 1 } }, { text: "Erkläre es.", solution: "Begründung" }] });
  assert.deepEqual(r.tasks[0], { text: "Fotografiere dein Plakat.", solution: "Plakat mit Überschrift", answer: { type: "photo" } });   // Foto: Vorschläge für die Checkliste bleiben (seit 03.12.2026; das Bild geht nie an eine KI)
  assert.deepEqual(r.tasks[1], { text: "Erkläre es.", solution: "Begründung" });
  const photos = (n) => Array.from({ length: n }, (_, k) => ({ text: "Foto " + (k + 1), answer: { type: "photo" } }));
  assert.equal(validateSheetInput({ tasks: [...photos(LIMITS.photoTasks), { text: "Text" }] }).tasks.length, LIMITS.photoTasks + 1);
  assert.throws(() => validateSheetInput({ tasks: photos(LIMITS.photoTasks + 1) }), (e) => e instanceof InputError && e.status === 400 &&
    e.message === "Höchstens " + LIMITS.photoTasks + " Aufgaben mit der Antwortart Foto je Feibeitsblatt.");
  // aus D1 gelesen: für die Lehrkraft und öffentlich genau {type:"photo"}
  assert.deepEqual(teacherAnswer({ type: "photo", x: 1 }), { type: "photo" });
});
test("Antwortart Foto: öffentlich genau {type:\"photo\"}", async () => {
  assert.deepEqual(await publicAnswer({ type: "photo", secret: "x" }, "K7QM4X", new Set()), { type: "photo" });
});
test("Umschlag mit Fotos: validateEnvelope(env, max) – größer als envelopeBytes nur mit der Grenze für Foto-Blätter; Grenzen passen zusammen", () => {
  const env = { v: 1, ek: b64(384), iv: b64(12) };
  const ct = (bytes) => b64(bytes);   // Base64-Länge 4·⌈bytes/3⌉
  const mid = ct(600 * 1024);   // ≈ 800 KB: zu groß für normale Blätter, passt bei Blättern mit Foto-Aufgabe
  rejectsWith(() => validateEnvelope({ ...env, ct: mid }), "too_large", 413);
  const ok = validateEnvelope({ ...env, ct: mid }, LIMITS.photoEnvelopeBytes);
  assert.ok(ok.length > LIMITS.envelopeBytes && ok.length <= LIMITS.photoEnvelopeBytes);
  rejectsWith(() => validateEnvelope({ ...env, ct: ct(770 * 1024) }, LIMITS.photoEnvelopeBytes), "too_large", 413);
  // ein offensichtlich zu langes ct scheitert vor dem Base64-Muster (auch wenn es gar kein Base64 ist)
  rejectsWith(() => validateEnvelope({ ...env, ct: "!".repeat(LIMITS.photoEnvelopeBytes + 1) }, LIMITS.photoEnvelopeBytes), "too_large", 413);
  rejectsWith(() => validateEnvelope({ ...env, ct: "!".repeat(1000) }, LIMITS.photoEnvelopeBytes), "bad_envelope");
  // Request-Body (Code, Kennung, stage) passt auch mit dem größten Umschlag; eine D1-Zeile (≤ 2 MB) auch samt final_env (≤ envelopeBytes)
  const body = JSON.stringify({ code: "K7QM4X", envelope: { v: 1, ek: "x".repeat(512), iv: "x".repeat(16), ct: "x".repeat(LIMITS.photoEnvelopeBytes - 600) }, stage: "final", attempt: "0123456789abcdef" });
  assert.ok(body.length <= LIMITS.bodyBytes, "Body " + body.length);
  assert.ok(LIMITS.photoEnvelopeBytes + LIMITS.envelopeBytes + 1024 < 2000000, "D1-Zeile");
  assert.ok(LIMITS.photoEnvelopeBytes < LIMITS.pageBytes);   // eine Seite der Lehrkraft-Liste hat immer Platz für mindestens eine Abgabe
});

/* ---------- Löschfrist (verantwortlich ist der Betreiber – keine Angaben einer Schule mehr) ---------- */
const OLD_SCHOOL = { name: "Musterschule", address: "Musterstraße 1, 65185 Wiesbaden", dpo: "Datenschutz Schulamt, ds@example.org",
  url: "https://example.org/datenschutz", legalBasis: "Art. 6 Abs. 1 Buchst. e DSGVO", authority: "HBDI, Postfach 3163, 65021 Wiesbaden" };   // frei erfunden, wie früher gespeichert
const privErr = (body, msg) => assert.throws(() => validatePrivacyInput(body), (e) => e instanceof InputError && e.status === 400 && (msg ? (msg instanceof RegExp ? msg.test(e.message) : e.message === msg) : true));
test("validatePrivacyInput: nur Frist 7–365 und confirmDelete; ein mitgeschicktes school (ältere Seite) wird ignoriert", () => {
  const ok = validatePrivacyInput({ school: OLD_SCHOOL, retentionDays: 30, extra: 1 });
  assert.deepEqual(ok, { retentionDays: 30, confirmDelete: 0 });   // fehlt confirmDelete = nichts zum Löschen bestätigt
  assert.deepEqual(validatePrivacyInput({ school: "kaputt", retentionDays: 365 }), { retentionDays: 365, confirmDelete: 0 });   // kein Fehler mehr wegen school
  assert.equal(validatePrivacyInput({ retentionDays: 30, confirmDelete: 3 }).confirmDelete, 3);
  for (const cd of [-1, 1.5, "2", true, 2e9]) privErr({ retentionDays: 30, confirmDelete: cd }, "Ungültige Anfrage.");
  for (const d of [6, 366, 30.5, "30", null, undefined, true, -7]) privErr({ retentionDays: d }, "Bitte wählen Sie eine Löschfrist zwischen 7 und 365 Tagen.");
  privErr(null, "Ungültige Anfrage."); privErr([30], "Ungültige Anfrage.");
  assert.equal(cleanLine("a\u200Bb\u0000c"), "abc");
  for (const k of ["schoolName", "schoolAddress", "dpoContact", "privacyUrl", "legalBasis", "authority"]) assert.equal(LIMITS[k], undefined, k);
});
test("privacyOut prüft die gespeicherte Frist erneut und liefert nie Angaben einer Schule", () => {
  assert.equal(privacyOut(null), null); assert.equal(privacyOut("x"), null);
  assert.deepEqual(privacyOut({ v: 1, school: OLD_SCHOOL, retentionDays: 30, updatedAt: 5, auto: true }), { retentionDays: 30, auto: true });
  assert.deepEqual(privacyOut({ retentionDays: 14, auto: "ja" }), { retentionDays: 14, auto: false });
  // dieselben Grenzen wie PURGE_SQL: nur Ganzzahlen 7–365, sonst keine automatische Löschung
  for (const d of [3, 366, 7.5, "30", true, null]) assert.equal(privacyOut({ retentionDays: d }).retentionDays, null, String(d));
  assert.equal(privacyOut({ retentionDays: 7 }).retentionDays, 7);
});
test("DROP_SCHOOL_SQL: entfernt früher gespeicherte Schulangaben, ändert die Frist nicht, idempotent", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const set = (k, v) => db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(k, v);
  const get = (k) => db.prepare("SELECT value FROM settings WHERE key=?").get(k).value;
  const drop = () => Number(db.prepare(DROP_SCHOOL_SQL).run().changes);
  set("privacy", JSON.stringify({ v: 1, school: OLD_SCHOOL, retentionDays: 90, updatedAt: 7, auto: true }));
  set("ai", JSON.stringify({ provider: "groq", school: { name: "bleibt" } }));   // nur die Zeile privacy
  assert.equal(drop(), 1);
  assert.deepEqual(JSON.parse(get("privacy")), { v: 1, retentionDays: 90, updatedAt: 7, auto: true });
  assert.equal(JSON.parse(get("ai")).school.name, "bleibt");
  assert.equal(drop(), 0, "idempotent");
  for (const v of ['{"v":1,"school":{},"retentionDays":30}', '{"school":null,"retentionDays":30}']) {
    set("privacy", v); assert.equal(drop(), 1, v); assert.deepEqual(JSON.parse(get("privacy")), JSON.parse(v.replace(/"school":(\{\}|null),/, "")));
  }
  set("privacy", "kaputt{"); assert.equal(drop(), 0); assert.equal(get("privacy"), "kaputt{");   // ungültiges JSON bleibt (PURGE_SQL löscht dann nichts)
});
test("PURGE_SQL: nutzt den Index, löscht ohne gültige Frist nichts, sonst genau die älteren Abgaben und Erstversuche", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, sheet_code TEXT NOT NULL, received_at INTEGER NOT NULL, envelope TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'final', attempt TEXT);
    CREATE INDEX idx_submissions_sheet ON submissions(sheet_code); CREATE INDEX idx_submissions_attempt ON submissions(sheet_code, attempt);
    CREATE INDEX idx_submissions_received ON submissions(received_at);`);
  const DAY = 864e5, now = Date.UTC(2026, 9, 22);
  const ins = db.prepare("INSERT INTO submissions(sheet_code,received_at,envelope,stage) VALUES(?,?,?,?)");
  for (let i = 0; i < 200; i++) ins.run("K7QM4X", now - i * DAY - 1000, "{}", i % 3 ? "final" : "first");
  const plan = db.prepare("EXPLAIN QUERY PLAN " + PURGE_SQL).all(now).map((r) => r.detail).join(" | ");
  assert.match(plan, /idx_submissions_received/);
  assert.match(db.prepare("EXPLAIN QUERY PLAN " + OLDER_THAN_SQL).all(...RETENTION_OPTIONS.map((d) => now - d * DAY)).map((r) => r.detail).join(" | "), /COVERING INDEX idx_submissions_received/);
  const purge = () => Number(db.prepare(PURGE_SQL).run(now).changes);
  assert.equal(purge(), 0, "ohne Einstellung");
  const set = (v) => db.prepare("INSERT INTO settings(key,value) VALUES('privacy',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(v);
  for (const v of ['{"retentionDays":9999}', '{"retentionDays":"30"}', '{"retentionDays":7.5}', '{"retentionDays":true}', '{"retentionDays":3}', '{"retentionDays":null}', '{}', "kaputt{"]) { set(v); assert.equal(purge(), 0, v); }
  const older = db.prepare(OLDER_THAN_SQL).get(...RETENTION_OPTIONS.map((d) => now - d * DAY));
  assert.deepEqual({ ...older }, { d7: 193, d14: 186, d30: 170, d60: 140, d90: 110, d180: 20, d365: 0 });
  set('{"v":1,"school":{},"retentionDays":30}');
  assert.equal(purge(), 170);
  const left = db.prepare("SELECT COUNT(*) AS n, MIN(received_at) AS m, SUM(stage='first') AS f FROM submissions").get();
  assert.equal(left.n, 30); assert.ok(left.m >= now - 30 * DAY); assert.ok(left.f > 0);
  set('{"retentionDays":7}');
  assert.equal(purge(), 23);
});

/* ---------- Checkliste zum analogen Arbeitsblatt ---------- */
import { validateChecklist, checklistOut } from "../../worker/lib.js";

test("validateChecklist: bereinigt (einzeilig, leer/doppelt weg), sortiert nach n, ergänzt fehlende Aufgaben; ai nur als Ja/Nein", () => {
  assert.deepEqual([LIMITS.checkPoints, LIMITS.checkPoint], [8, 160]);
  const r = validateChecklist({ ai: true, extra: 1, tasks: [
    { n: 3, points: ["  Du nennst\ndie   Ursache. ", "", "   ", "du nennst die ursache.", "Du begründest\u202E sie.", "Du nennst die Ursache."] },
    { n: 1, points: [], other: "x" },
  ] }, 4);
  assert.deepEqual(r, { ai: true, tasks: [
    { n: 1, points: [] }, { n: 2, points: [] }, { n: 3, points: ["Du nennst die Ursache.", "Du begründest sie."] }, { n: 4, points: [] }] });
  assert.deepEqual(validateChecklist({}, 2), { ai: false, tasks: [{ n: 1, points: [] }, { n: 2, points: [] }] });   // ohne tasks: leere Listen
  assert.deepEqual(validateChecklist({ ai: false, tasks: [{ n: 2 }] }, 2).tasks[1], { n: 2, points: [] });
  assert.equal(validateChecklist({ tasks: [{ n: 1, points: ["\u00e9"] }] }, 1).tasks[0].points[0], "\u00e9".normalize("NFC"));
  const nfc = validateChecklist({ tasks: [{ n: 1, points: ["Cafe\u0301"] }] }, 1).tasks[0].points[0];
  assert.equal(nfc, "Café"); assert.equal(nfc.length, 4);
});
test("validateChecklist: Grenzen (8 Punkte nach dem Bereinigen, 160 Zeichen je Punkt) und ungültige Formen → 400 mit Aufgabennummer", () => {
  const eight = Array.from({ length: 8 }, (_, i) => "Punkt " + i);
  assert.equal(validateChecklist({ tasks: [{ n: 2, points: [...eight, "punkt 0", "", " "] }] }, 2).tasks[1].points.length, 8);   // Doppelte und Leere zählen nicht
  assert.throws(() => validateChecklist({ tasks: [{ n: 2, points: [...eight, "Punkt 8"] }] }, 2), (e) => e instanceof InputError && e.status === 400 && e.message === "Aufgabe 2: höchstens 8 Punkte.");
  assert.equal(validateChecklist({ tasks: [{ n: 1, points: ["x".repeat(160), "  " + "y".repeat(160) + "  "] }] }, 1).tasks[0].points[1].length, 160);
  assert.throws(() => validateChecklist({ tasks: [{ n: 1, points: ["x".repeat(161)] }] }, 1), (e) => e.message === "Aufgabe 1: Ein Punkt ist zu lang (höchstens 160 Zeichen).");
  assert.throws(() => validateChecklist({ tasks: [{ n: 1, points: ["x".repeat(5000)] }] }, 1), (e) => e.message === "Aufgabe 1: Ein Punkt ist zu lang (höchstens 160 Zeichen).");
  assert.throws(() => validateChecklist({ tasks: [{ n: 1, points: Array(100).fill("") }] }, 1), (e) => e.message === "Aufgabe 1: höchstens 8 Punkte.");
  const bad = (raw, n = 2) => assert.throws(() => validateChecklist(raw, n), (e) => e instanceof InputError && e.code === "bad_request" && e.message === "Die Checkliste hat ein ungültiges Format.", JSON.stringify(raw));
  bad(null); bad([]); bad("x"); bad({ ai: "ja" }); bad({ tasks: {} }); bad({ tasks: [{ n: 1 }, { n: 2 }, { n: 1 }] });
  bad({ tasks: [{ n: 0 }] }); bad({ tasks: [{ n: 3 }] }); bad({ tasks: [{ n: "1" }] }); bad({ tasks: [{ n: 1.5 }] }); bad({ tasks: [null] });
  bad({ tasks: [{ n: 1, points: "Du nennst" }] }); bad({ tasks: [{ n: 1, points: [5] }] }); bad({ tasks: [{ n: 1 }, { n: 2 }, {}] });
});
test("checklistOut: gespeichertes JSON erneut geprüft → {v:1, ai, grade?, tasks} mit genau so vielen Aufgaben wie das Blatt, sonst null", () => {
  assert.deepEqual(checklistOut(JSON.stringify({ v: 1, ai: true, tasks: [{ n: 2, points: ["A", "a"] }] }), 2),
    { v: 1, ai: true, tasks: [{ n: 1, points: [] }, { n: 2, points: ["A"] }] });
  assert.deepEqual(checklistOut(JSON.stringify({ v: 1, ai: false, grade: 9, tasks: [] }), 1), { v: 1, ai: false, grade: 9, tasks: [{ n: 1, points: [] }] });
  for (const t of [null, undefined, "", "kaputt{", "[]", JSON.stringify({ tasks: [{ n: 3 }] }), JSON.stringify({ grade: 14 })]) assert.equal(checklistOut(t, 2), null, String(t));
});
test("validateChecklist: Jahrgangsstufe der Lerngruppe 1–13 (nur, wenn angegeben)", () => {
  assert.deepEqual(validateChecklist({ grade: 1 }, 1), { ai: false, grade: 1, tasks: [{ n: 1, points: [] }] });
  assert.deepEqual(validateChecklist({ grade: 13, ai: true }, 0), { ai: true, grade: 13, tasks: [] });
  assert.equal("grade" in validateChecklist({ grade: null }, 1), false);
  for (const grade of [0, 14, 5.5, "8", -1]) assert.throws(() => validateChecklist({ grade }, 1), (e) => e instanceof InputError && e.message === "Bitte wählen Sie eine Jahrgangsstufe zwischen 1 und 13.", String(grade));
  assert.deepEqual([isGrade(1), isGrade(13), isGrade(0), isGrade("5")], [true, true, false, false]);
});
test("validateSolutionPart/solutionOut: Musterlösung je Aufgabe (mehrzeilig), Sachlage, höchstens 8 Fachbegriffe; bereinigt, Grenzen mit Meldung, gespeichertes JSON erneut geprüft", () => {
  assert.deepEqual([LIMITS.solutionText, LIMITS.sachlage, LIMITS.terms, LIMITS.term, LIMITS.termText], [4000, 3000, 8, 80, 600]);
  const r = validateSolutionPart({ ai: true, extra: 1, tasks: [{ n: 2, text: "  Erstens\r\n\n\n\nZweitens  \u202e " }], sachlage: " Die Lage. ",
    terms: [{ t: " Treibhaus\neffekt ", d: "Eins.\nZwei." }, { t: "treibhaus effekt", d: "doppelt" }, { t: "", d: "" }] }, 3);
  assert.deepEqual(r, { ai: true, tasks: [{ n: 1, text: "" }, { n: 2, text: "Erstens\n\nZweitens" }, { n: 3, text: "" }], sachlage: "Die Lage.",
    terms: [{ t: "Treibhaus effekt", d: "Eins. Zwei." }] });
  assert.deepEqual(validateSolutionPart({}, 1), { ai: false, tasks: [{ n: 1, text: "" }], sachlage: "", terms: [] });
  const msg = (raw, n = 2) => { try { validateSolutionPart(raw, n); } catch (e) { assert.ok(e instanceof InputError); return e.message; } assert.fail("keine Ablehnung"); };
  assert.equal(msg({ tasks: [{ n: 1, text: "x".repeat(4001) }] }), "Aufgabe 1: Die Musterlösung ist zu lang (höchstens 4000 Zeichen).");
  assert.equal(msg({ sachlage: "x".repeat(3001) }), "Die Informationen zur Sachlage sind zu lang (höchstens 3000 Zeichen).");
  assert.equal(msg({ terms: Array.from({ length: 9 }, (_, i) => ({ t: "B" + i, d: "E" })) }), "Höchstens 8 Fachbegriffe.");
  assert.equal(msg({ terms: [{ t: "", d: "ohne Begriff" }] }), "Zu jeder Erklärung gehört ein Fachbegriff.");
  assert.equal(msg({ terms: [{ t: "x".repeat(81), d: "" }] }), "Der Fachbegriff „" + "x".repeat(40) + "…“ ist zu lang (höchstens 80 Zeichen).");
  assert.equal(msg({ terms: [{ t: "B", d: "x".repeat(601) }] }), "Die Erklärung zu „B“ ist zu lang (höchstens 600 Zeichen).");
  for (const raw of [null, [], "x", { ai: "ja" }, { tasks: {} }, { tasks: [{ n: 3 }] }, { tasks: [{ n: 1 }, { n: 1 }] }, { tasks: [{ n: 1, text: 5 }] }, { sachlage: 5 }, { terms: {} }, { terms: [null] }, { terms: [{ t: 5 }] }])
    assert.equal(msg(raw), "Der Lösungsteil hat ein ungültiges Format.", JSON.stringify(raw));
  assert.deepEqual(solutionOut(JSON.stringify({ v: 1, ai: false, tasks: [{ n: 1, text: "M" }], sachlage: "S", terms: [{ t: "T", d: "D" }] }), 1),
    { v: 1, ai: false, tasks: [{ n: 1, text: "M" }], sachlage: "S", terms: [{ t: "T", d: "D" }] });
  for (const t of [null, "", "kaputt{", JSON.stringify({ tasks: [{ n: 2 }] })]) assert.equal(solutionOut(t, 1), null, String(t));
  assert.equal(solutionFilled(solutionOut(JSON.stringify({ tasks: [] }), 1)), false);
  assert.equal(solutionFilled(solutionOut(JSON.stringify({ terms: [{ t: "T" }] }), 1)), true);
});

test("validateEscapeSpec: Kennung klein und getrimmt (3–60 Zeichen a–z, 0–9, -), Name einzeilig 1–80 Zeichen; fehlt = normales Blatt", () => {
  assert.equal(validateEscapeSpec(undefined), null);
  assert.equal(validateEscapeSpec(null), null);
  assert.deepEqual(validateEscapeSpec({ id: "  Powi-JG10-FastFashion ", name: "  Fast\nFashion\u202e  ", url: "https://x.example/", extra: 1 }), { id: "powi-jg10-fastfashion", name: "Fast Fashion" });
  assert.deepEqual(validateEscapeSpec({ id: "abc", name: "x".repeat(80) }), { id: "abc", name: "x".repeat(80) });
  assert.deepEqual(validateEscapeSpec({ id: "a".repeat(60), name: "N" }).id, "a".repeat(60));
  const bad = (raw, re) => assert.throws(() => validateEscapeSpec(raw), (e) => e instanceof InputError && e.status === 400 && re.test(e.message));
  bad({ id: "ab", name: "N" }, /^Escape-Room: Die Kennung braucht 3 bis 60 Zeichen \(nur a–z, 0–9 und Bindestrich\)\.$/);
  bad({ id: "a".repeat(61), name: "N" }, /Kennung/);
  for (const id of ["powi_jg10", "powi jg10", "pöwi-jg10", "powi/jg10", 123, null]) bad({ id, name: "N" }, /Kennung/);
  bad({ id: "abc", name: "" }, /^Escape-Room: Bitte den Namen des Escape-Rooms eintragen\.$/);
  bad({ id: "abc", name: "\u200b\u0007 " }, /Bitte den Namen/);   // nur Format-/Steuerzeichen und Leerraum
  bad({ id: "abc", name: 7 }, /Bitte den Namen/);
  bad({ id: "abc", name: "x".repeat(81) }, /^Escape-Room: Der Name ist zu lang \(höchstens 80 Zeichen\)\.$/);
  for (const raw of ["FastFashion", ["abc", "N"], 1, true]) bad(raw, /^Escape-Room: Die Angaben haben ein ungültiges Format\.$/);
  assert.equal(LIMITS.escapeName, 80);
  assert.ok(ESCAPE_ID_RE.test("powi-jg10-fastfashion"));
});

test("escapeOut prüft die gespeicherten Spalten erneut; validateSheetInput liefert escape mit", () => {
  assert.deepEqual(escapeOut("powi-jg10", "FastFashion"), { id: "powi-jg10", name: "FastFashion" });
  assert.equal(escapeOut(null, null), null);
  assert.equal(escapeOut("POWI", "X"), null);
  assert.equal(escapeOut("powi-jg10", ""), null);
  assert.equal(escapeOut("powi-jg10", " \u200b "), null);
  assert.equal(escapeOut("powi-jg10", 5), null);
  assert.equal(escapeOut("powi-jg10", "x".repeat(90)).name.length, 80);
  const tasks = [{ text: "A", solution: "s" }];
  assert.equal(validateSheetInput({ title: "t", tasks }).escape, null);
  assert.deepEqual(validateSheetInput({ title: "t", tasks, escape: { id: "Raum-1", name: "Raum" } }).escape, { id: "raum-1", name: "Raum" });
  assert.throws(() => validateSheetInput({ title: "t", tasks, escape: { id: "r", name: "Raum" } }), InputError);
});
test("validateAnswerSpec: Tabellen-Vorgaben (cells) – bereinigt, gekappt, mindestens eine offene Zelle, teacherAnswer/publicAnswer liefern sie", async () => {
  const t = (cells, rows = 3, columns = ["Land", "Hauptstadt"]) => validateAnswerSpec({ type: "table", columns, rows, cells }, 2);
  assert.deepEqual(t([["  Italien ", null], ["", "a | b"], ["", ""]]), { type: "table", columns: ["Land", "Hauptstadt"], rows: 3, cells: [["Italien", ""], ["", "a / b"]] });
  assert.deepEqual(t([["", ""]]), { type: "table", columns: ["Land", "Hauptstadt"], rows: 3 });   // ganz leer → kein Feld
  assert.deepEqual(t(null), { type: "table", columns: ["Land", "Hauptstadt"], rows: 3 });
  assert.deepEqual(t([["A"], ["B"], ["C"], ["D", ""]], 2), { type: "table", columns: ["Land", "Hauptstadt"], rows: 4, cells: [["A", ""], ["B", ""], ["C", ""], ["D", ""]] });   // rows wächst mit
  const bad = (cells, re, rows = 3, columns = ["Land", "Hauptstadt"]) => assert.throws(() => t(cells, rows, columns), (e) => e instanceof InputError && e.status === 400 && /^Aufgabe 2: /.test(e.message) && (!re || re.test(e.message)));
  bad("x"); bad([["a", "b", "c"]]); bad([[1]]); bad(Array(31).fill(["a"])); bad([["x".repeat(201)]], /Zeile 1 .*höchstens 200/);
  bad(Array(16).fill(0).map(() => ["x".repeat(200)]), /zusammen zu lang/, 30);
  bad([["a", "b"]], /mindestens eine Zelle zum Ausfüllen leer/, 1);
  assert.doesNotThrow(() => t([["a", ""]], 1));
  const v = t([["Italien", ""]]);
  assert.deepEqual(teacherAnswer(v), v);
  assert.deepEqual(await publicAnswer(v, "ABC234", new Set()), v);
  assert.deepEqual(teacherAnswer({ type: "table", columns: ["A", "B"], rows: 2, cells: [["x"]] }), { type: "table", columns: ["A", "B"], rows: 2 });   // falsche Form → ohne
});

/* ---------- Antwortart Lückentext ---------- */
import { gapOut } from "../../worker/lib.js";
test("Lückentext: Varianten, Grenzen, Synonyme nur ohne Vorgaben, Ablenker nur mit Bausteinen; Schüler:innen sehen nie die Lösungen", async () => {
  const free = { type: "gap", mode: "free", parts: ["Die Hauptstadt von Frankreich ist ", ". Sie liegt an der [Seine]", "."], gaps: [{ a: " Paris ", alts: ["Lutetia", "paris", ""] }, { a: "Seine", alts: ["Fluss"] }], extra: ["Berlin"] };
  assert.deepEqual(validateAnswerSpec(free, 2), { type: "gap", mode: "free", parts: ["Die Hauptstadt von Frankreich ist ", ". Sie liegt an der (Seine)", "."],
    gaps: [{ a: "Paris", alts: ["Lutetia"] }, { a: "Seine", alts: ["Fluss"] }] });   // Ablenker nur mit Bausteinen; „[“ wird „(“
  const bank = { type: "gap", mode: "bank", parts: ["A ", " B ", ""], gaps: [{ a: "rot", alts: ["x"] }, { a: "blau|grün" }], extra: ["gelb", ""] };
  assert.deepEqual(validateAnswerSpec(bank, 1), { type: "gap", mode: "bank", parts: ["A ", " B ", ""], gaps: [{ a: "rot" }, { a: "blau/grün" }], extra: ["gelb"] });
  const bad = (spec, msg) => assert.throws(() => validateAnswerSpec(spec, 4), { message: "Aufgabe 4: " + msg });
  bad({ type: "gap", parts: ["a", "b"], gaps: [{ a: "x" }] }, "Beim Lückentext fehlt die Variante (mit Bausteinen oder ohne Vorgaben).");
  bad({ type: "gap", mode: "free", parts: ["a"], gaps: [] }, "Der Lückentext braucht mindestens eine Lücke.");
  bad({ type: "gap", mode: "free", parts: ["a", "b", "c"], gaps: [{ a: "x" }] }, "Der Lückentext hat ein ungültiges Format.");
  bad({ type: "gap", mode: "free", parts: ["a", "b"], gaps: [{ a: "  " }] }, "Lücke 1: Bitte die Lösung eintragen.");
  bad({ type: "gap", mode: "free", parts: ["a", "b"], gaps: [{ a: "x".repeat(LIMITS.gapWord + 1) }] }, "Lücke 1: Die Lösung ist zu lang (höchstens " + LIMITS.gapWord + " Zeichen).");
  bad({ type: "gap", mode: "free", parts: ["a", "b"], gaps: [{ a: "x", alts: ["1", "2", "3", "4", "5", "6"] }] }, "Lücke 1: Höchstens " + LIMITS.gapAlts + " weitere richtige Wörter.");
  bad({ type: "gap", mode: "bank", parts: ["a", "b"], gaps: [{ a: "x" }], extra: Array(LIMITS.gapExtra + 1).fill("y") }, "Höchstens " + LIMITS.gapExtra + " Ablenker.");
  bad({ type: "gap", mode: "free", parts: Array(LIMITS.gapCount + 2).fill(""), gaps: Array(LIMITS.gapCount + 1).fill({ a: "x" }) }, "Der Lückentext hat zu viele Lücken (höchstens " + LIMITS.gapCount + ").");
  bad({ type: "gap", mode: "free", parts: ["x".repeat(LIMITS.gapText), ""], gaps: [{ a: "y" }] }, "Der Lückentext ist zu lang (höchstens " + LIMITS.gapText + " Zeichen).");
  // ein Blatt mit Lückentext behält die Vorschläge für die Checkliste (anders als die Weltkarte)
  const sheet = validateSheetInput({ title: "T", tasks: [{ text: "Fülle aus.", solution: "Achte auf die Rechtschreibung.", answer: free }] });
  assert.equal(sheet.tasks[0].solution, "Achte auf die Rechtschreibung.");
  // Ausgabe: Lehrkraft alles, Schüler:innen nie die Lösungen – mit Bausteinen alphabetisch samt Ablenkern
  const sb = validateAnswerSpec(bank, 1), sf = validateAnswerSpec(free, 1);
  assert.deepEqual(teacherAnswer(sb), sb);
  assert.deepEqual(teacherAnswer(sf), sf);
  assert.deepEqual(await publicAnswer(sb, "K7QM4X"), { type: "gap", mode: "bank", parts: ["A ", " B ", ""], bank: ["blau/grün", "gelb", "rot"] });
  assert.deepEqual(await publicAnswer(sf, "K7QM4X"), { type: "gap", mode: "free", parts: sf.parts });
  assert.ok(!JSON.stringify(await publicAnswer(sf, "K7QM4X")).includes("Paris"));
  assert.deepEqual(gapOut({ type: "gap", mode: "free", parts: ["a"], gaps: [{ a: "x" }] }, false), { type: "text" });   // kaputt gespeichert → Textfeld
});

test("Live-Bearbeiten: Kennungen der Aufgaben (tidsOf), Prüfen einer Änderung (validateSheetEdit), Fingerabdruck und Umordnen von Checkliste/Lösungsteil", async () => {
  const L = await import("../../worker/lib.js");
  assert.deepEqual(L.tidsOf([{}, { tid: "tab12cd34" }, { tid: "BAD!" }, { tid: "tab12cd34" }]), ["n1", "tab12cd34", "n3", "n4"]);
  assert.deepEqual(L.tidsOf(null), []);
  let k = 0;
  const rand = (n) => { const z = k++ === 0 ? 0 : 0xa0 + k; return Uint8Array.from({ length: n }, () => z); };   // erst t00000000 (gibt es schon) → neu würfeln
  const body = { token: "A".repeat(32), version: 3, title: "T", tasks: [
    { tid: "n2", text: "Zwei", images: ["00000000000000E1"], files: [] },
    { tid: "n1", text: "Eins" },
    { tid: "n1", text: "Doppelt" },
    { text: "Neu" }] };
  const e = L.validateSheetEdit(body, ["n1", "n2", "t00000000"], Date.now(), rand);
  assert.equal(e.token, "a".repeat(32)); assert.equal(e.version, 3);
  assert.deepEqual(e.tasks.map((t) => t.tid.slice(0, 2)), ["n2", "n1", "ta", "ta"]);
  assert.equal(new Set(e.tasks.map((t) => t.tid)).size, 4);
  assert.ok(e.tasks.every((t) => /^[a-z0-9]{1,16}$/.test(t.tid)));
  assert.deepEqual(e.media[0], { images: ["00000000000000e1"], files: [] });
  for (const [bad, msg] of [
    [{ ...body, token: "x" }, /Kennung der Bearbeitung/],
    [{ ...body, version: 0 }, /Stand/],
    [{ ...body, tasks: [{ text: "a", images: ["x"] }] }, /Bilder haben ein ungültiges Format/],
    [{ ...body, tasks: [{ text: "a", images: ["00000000000000e1"] }, { text: "b", files: ["00000000000000e1"] }] }, /mehreren Aufgaben/],
    [{ ...body, tasks: [] }, /Aufgabe/],
  ]) assert.throws(() => L.validateSheetEdit(bad, ["n1"]), msg);
  // Fingerabdruck: Text, Material (reiner Text), Vorschläge und Antwortart zählen; Formatierung, Bilder, Videos, Prüfwerte der Weltkarte nicht
  const fp = L.taskFingerprint;
  assert.equal(fp({ text: "A", solution: "x" }), fp({ text: " A ", solution: "x", videos: [{ id: "dQw4w9WgXcQ" }], textFmt: [[{ t: "A", f: "b" }]] }));
  assert.notEqual(fp({ text: "A" }), fp({ text: "B" }));
  assert.notEqual(fp({ text: "A" }), fp({ text: "A", solution: "neu" }));
  assert.notEqual(fp({ text: "A" }), fp({ text: "A", answer: { type: "table", columns: ["x"], rows: 2 } }));
  assert.equal(fp({ text: "A", answer: { type: "map", map: "world", items: [{ id: "a", checks: ["1"] }] } }), fp({ text: "A", answer: { type: "map", map: "world", items: [{ id: "a", checks: ["2"] }] } }));
  // Umordnen: from[j] = bisherige Stelle bzw. -1; geänderte und neue Aufgaben → stale; frühere stale wandern mit
  const ck = JSON.stringify({ v: 1, ai: true, grade: 8, tasks: [{ n: 1, points: ["a"] }, { n: 2, points: ["b"] }, { n: 3, points: ["c"] }], stale: [3] });
  assert.deepEqual(JSON.parse(L.remapTaskRecord(ck, [2, 0, -1], [3], { points: [] })),
    { v: 1, ai: true, grade: 8, tasks: [{ n: 1, points: ["c"] }, { n: 2, points: ["a"] }, { n: 3, points: [] }], stale: [1, 3] });
  assert.equal(JSON.parse(L.remapTaskRecord(ck.replace(',"stale":[3]', ""), [0, 1, 2], [], { points: [] })).stale, undefined);
  for (const bad of [null, "", "kein json", "{}", '{"tasks":5}']) assert.equal(L.remapTaskRecord(bad, [0], [], {}), null);
  // ausgeliefert: stale nur als gültige Nummern
  assert.deepEqual(L.checklistOut(JSON.stringify({ v: 1, ai: false, tasks: [{ n: 1, points: ["a"] }, { n: 2, points: [] }], stale: [2, 2, 9, "x", 0] }), 2).stale, [2]);
  assert.equal(L.checklistOut(JSON.stringify({ v: 1, ai: false, tasks: [{ n: 1, points: ["a"] }] }), 1).stale, undefined);
});
