// mock-ai.mjs – OpenAI-kompatibler Test-Server für das KI-Feedback (nur lokal, deterministisch, ohne Abhängigkeiten): Abgleich mit der
// Checkliste, ausführlichere Hinweise, Vorschläge für Checkliste und Lösungsteil.
//
// CLI:    node test/mock-ai.mjs --port 8812 [--mode ok]      (oder MOCK_AI_PORT / MOCK_AI_MODE / MOCK_AI_DELAY_MS)
// Modul:  const mock = await startMockAI({ port: 8812 }); … mock.setMode("429"); … await mock.close();
// Worker: KI-Anbieter „custom“, baseUrl http://127.0.0.1:<port>/v1, beliebiger API-Schlüssel („bad“ → HTTP 401).
//
// Prüf-Regel (KI-Feedback = Abgleich mit der Checkliste, erkannt an CHECK_MARK im System-Prompt): Ein Punkt gilt als erfüllt, wenn die
// Antwort sein letztes bedeutungstragendes Wort (≥ 4 Buchstaben, kein Füllwort) enthält (ohne Groß-/Kleinschreibung) – keyWord sagt es
// voraus (expectedCheck); steht davor das Wort „falsch“ („… falsch Treibhauseffekt …“), ist er angesprochen, aber falsch (expectedCheckState).
// Eine Lücke, die die KI beurteilen soll (der Server entscheidet Eindeutiges selbst), gilt als erfüllt, wenn das Wort mit denselben vier
// Buchstaben beginnt wie eine Lösung (kleine Tippfehler), sonst als falsch.
// Hinweise (HINT_MARK): ein Satz je nach Einfärbung (expectedHint). Lösungsteil (SOLUTION_MARK): je Aufgabe „Musterlösung der Mock-KI zu
// Aufgabe n.“, Sachlage und ein Fachbegriff (expectedSolution).
// Checklisten-Regel (CHECKLIST_MARK): je Zeile der Erwartungen (einzeilig: je Satz, ≤ 8; ohne Erwartungen die Aufgabenstellung) ein Punkt
// „Du beachtest: <Zeile>“ – einzeilig, auf 160 Zeichen gekürzt, Doppelte entfallen (expectedChecklist sagt sie voraus).
// Jede aufgezeichnete Anfrage trägt kind: "check" | "hint" | "solution" | "checklist" | "test" (so prüfen Tests, welcher Auftrag ankam).
//
// Modi (MOCK_AI_MODE, POST /__mock/mode {"mode","delayMs"}):
//   ok (Vorgabe) · fenced (<think> + ```json-Zaun) · badjson · 429 (Tageslimit, hart) · 429soft (RPM, Retry-After 1 s)
//   500 · 401 · slow (Verzögerung delayMs, Vorgabe 5000) · reasoning400 (400, wenn reasoning_effort/reasoning gesendet)
// Hilfsrouten: GET /__mock/state → {mode, delayMs, count, requests:[{model, kind, messages, …}]}, POST /__mock/reset
// Workers AI: mockAIBinding(mock) ist ein gefälschtes Binding env.AI für Unit-Tests (lokal ist Workers AI nie erreichbar).
import http from "node:http";
import { pathToFileURL } from "node:url";

export const MOCK_MODELS = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "qwen/qwen3-32b", "whisper-large-v3"];
export const MODES = ["ok", "fenced", "badjson", "429", "429soft", "500", "401", "slow", "reasoning400"];

const STOP = new Set(("aber alle allem allen aller alles also auch auf aus bei beim bzw dabei damit dann dass dein deine dem den denn der " +
  "des dessen die dies diese diesem diesen dieser dieses doch dort durch ein eine einem einen einer eines etwa euer für gegen hat " +
  "hatte hier ihre ihren immer indem ist jede jedem jeden jeder jedes kann kein keine können mehr mit muss nach nicht noch nur " +
  "oder ohne sehr sein seine sich sie sind soll sollte über und uns unter viel vom von vor wann war waren warum was weil welche " +
  "wenn wer werden wie wird wurde wurden zum zur zwischen the and with from that this").split(" "));

/* ---------- Prompt lesen (Formate aus worker/ai.js: buildCheckMessages, buildHintMessages, buildSolutionMessages, buildChecklistMessages) ---------- */
// Markierungen der System-Prompts (= CHECK_MARK, HINT_MARK, SOLUTION_MARK, CHECKLIST_MARK in worker/ai.js – ai.test.mjs vergleicht)
export const CHECK_MARK = "Du entscheidest nur für jeden Punkt der Checkliste";
export const HINT_MARK = "wie die Einfärbung der Checkliste zustande kommt";
export const SOLUTION_MARK = "den Lösungsteil zu einem Arbeitsblatt";
export const CHECKLIST_MARK = "eine Checkliste für ihre Schülerinnen und Schüler zu erstellen";
const grab = (seg, label) => { const m = new RegExp(label + "[^\\n]*\\n<<<\\n([\\s\\S]*?)\\n?>>>").exec(seg); return m ? m[1] : ""; };
// Aufgabenblöcke („### Aufgabe n“) und Antworten („### Antwort zu Aufgabe n“, am Ende gesammelt – Präfix-Caching)
export function parsePrompt(text) {
  const s = String(text || "");
  const ap = s.split(/^### Antwort zu Aufgabe (\d+)[ \t]*$/m), answers = new Map(), asked = new Map();
  for (let i = 1; i < ap.length; i += 2) {
    const seg = ap[i + 1], m = /^<<<\n([\s\S]*?)\n?>>>/m.exec(seg);
    answers.set(Number(ap[i]), m ? m[1] : "");
    if (/^Zu beurteilende Lücken/m.test(seg)) asked.set(Number(ap[i]), gapAnswers(m ? m[1] : ""));
  }
  const parts = ap[0].split(/^### Aufgabe (\d+)[ \t]*$/m), out = [];
  for (let i = 1; i < parts.length; i += 2) {
    const seg = parts[i + 1], nr = Number(parts[i]);
    const lines = grab(seg, "Checkliste \\(Punkte").split("\n").map((l) => l.trim()).filter(Boolean);
    const points = lines.map((l) => l.replace(/^\d+\.\s*/, "").trim());
    // Nummern der Punkte, wie sie im Prompt stehen (Argumentationswippe: nur die Punkte ab 3 – die Zählpunkte prüft der Server)
    const pointNrs = lines.map((l, k) => { const m = /^(\d+)\./.exec(l); return m ? Number(m[1]) : k + 1; });
    out.push({ nr, task: grab(seg, "Aufgabenstellung:"), material: grab(seg, "Material zur Aufgabe"), solution: grab(seg, "Erwartungen der Lehrkraft") || grab(seg, "Vorschläge der Lehrkraft für die Checkliste"),
      points, pointNrs, answer: answers.has(nr) ? answers.get(nr) : "", gaps: gapSolutions(grab(seg, "Lösungen der Lehrkraft:")), asked: asked.get(nr) || null,
      wippe: /^Argumentationswippe zur Urteilsfrage:/m.test(seg) });
  }
  return out;
}
// Zeilen eines Textes (einzeilig: seine Sätze) ohne Aufzählungszeichen, höchstens 8
export function pointsOf(solution) {
  let lines = String(solution).split(/\n+/).map((l) => l.replace(/^\s*(?:[-–•*·]+|\d{1,2}[.)])\s*/, "").trim()).filter(Boolean);
  if (lines.length === 1) lines = lines[0].split(/(?<=[.!?;])\s+/).map((s) => s.trim()).filter(Boolean);
  return lines.map((l) => l.replace(/[.;]+$/, "")).slice(0, 8);
}
const words = (s) => String(s).match(/[\p{L}\p{N}]+/gu) || [];
export function firstSignificantWord(point) {
  const w = words(point);
  return w.find((x) => x.length >= 4 && !STOP.has(x.toLowerCase())) || w[0] || "";
}
// Schlüsselwort eines Punkts der Checkliste: sein letztes bedeutungstragendes Wort („Du nennst den Treibhauseffekt.“ → „Treibhauseffekt“)
export function keyWord(point) {
  const w = words(point).filter((x) => x.length >= 4 && !STOP.has(x.toLowerCase()));
  return w.length ? w[w.length - 1] : words(point).pop() || "";
}
/* erwartetes Ergebnis einer Prüfung je Punkt: "ok" (erfüllt), wenn die Antwort das Schlüsselwort enthält (ohne Groß-/Kleinschreibung), "wrong"
   (angesprochen, aber falsch), wenn direkt davor „falsch“ steht, sonst "miss" (fehlt noch). Argumentationswippe: der Punkt zur passenden Seite
   (WIPPE_SIDE_START) ist falsch, sobald ein Argument „falsche Seite“ enthält (so markieren Tests ein falsch gelegtes), ohne Argument fehlt er.
   expectedCheck = nur erfüllt ja/nein. */
export const WIPPE_SIDE_START = "Jedes Argument liegt auf der passenden Seite";
export const mockWippeSideOk = (answer) => !/falschen? seite/i.test(String(answer || ""));
export const expectedCheckState = (points, answer) => points.map((p) => {
  const a = String(answer || "").toLowerCase();
  if (String(p).startsWith(WIPPE_SIDE_START)) return !a.trim() ? "miss" : mockWippeSideOk(answer) ? "ok" : "wrong";
  const k = keyWord(p).toLowerCase();
  if (!k || !a.includes(k)) return "miss";
  return a.includes("falsch " + k) ? "wrong" : "ok";
});
export const expectedCheck = (points, answer) => expectedCheckState(points, answer).map((x) => x === "ok");
// Lückentext: „Lücke n: Lösung (ebenfalls richtig: a, b)“ je Zeile → [{n, ok: [richtige Wörter, klein]}]; ohne Block null
function gapSolutions(text) {
  if (!text) return null;
  return text.split("\n").map((l) => /^Lücke (\d+): (.*?)(?: \(ebenfalls richtig: (.*)\))?$/.exec(l)).filter(Boolean)
    .map((m) => ({ n: Number(m[1]), ok: [m[2], ...(m[3] ? m[3].split(", ") : [])].map((w) => w.trim().toLowerCase()) }));
}
// Antwort als Lückentext („Lücke n: Wort“ je Zeile) → Map n → Wort (klein)
const gapAnswers = (text) => new Map(String(text).split("\n").map((l) => /^Lücke (\d+): (.*)$/.exec(l)).filter(Boolean).map((m) => [Number(m[1]), m[2].trim().toLowerCase()]));
// Urteil der Mock-KI zu einer Lücke, die sie beurteilen soll: dieselben ersten vier Buchstaben wie eine Lösung (kleine Tippfehler)
export const mockGapOk = (word, solutions) => solutions.some((w) => w.slice(0, 4) === String(word || "").toLowerCase().slice(0, 4));
export function mockCheck(blocks) {
  return {
    aufgaben: blocks.map((b) => {
      const erfuellt = [], fehlt = [], falsch = [];
      if (b.asked && b.gaps) {
        for (const [n, w] of b.asked) { const g = b.gaps.find((x) => x.n === n); (g && mockGapOk(w, g.ok) ? erfuellt : falsch).push(n); }
      } else expectedCheckState(b.points, b.answer).forEach((st, k) => (st === "ok" ? erfuellt : st === "wrong" ? falsch : fehlt).push(b.pointNrs[k] || k + 1));
      return { nr: b.nr, erfuellt, fehlt, falsch };
    }),
  };
}
// Hinweise: ein Satz je nach Einfärbung (Zeilen „n. erfüllt (grün)“, „… fehlt noch (orange)“ bzw. „Lücke n: angesprochen, aber falsch (rot)“)
export const expectedHint = (ok) => (ok.every(Boolean) ? "Super – alles passt: Du hast alle Punkte der Checkliste erfüllt."
  : "Hinweis der Mock-KI: " + ok.filter(Boolean).length + " von " + ok.length + " Punkten sind erfüllt. Ergänze die orangen und korrigiere die roten Punkte in deiner Antwort.");
export function mockHint(user) {
  const state = grab(String(user), "Einfärbung der Checkliste nach der Prüfung:").split("\n").filter((l) => /\((grün|orange|rot)\)$/.test(l.trim()));
  return { hinweis: expectedHint(state.map((l) => /\(grün\)$/.test(l.trim()))) };
}
// Lösungsteil: Aufgaben aus dem Schlusssatz („Musterlösungen zu den Aufgaben 1, 3, …“)
export const expectedSolution = (nrs) => ({ tasks: nrs.map((n) => ({ n, text: "Musterlösung der Mock-KI zu Aufgabe " + n + "." })),
  sachlage: "Informationen der Mock-KI zur Sachlage.", terms: [{ t: "Fachbegriff der Mock-KI", d: "Erklärung der Mock-KI." }] });
export function mockSolution(user) {
  const m = /Musterlösungen zu den Aufgaben ([\d, ]+),/.exec(String(user)), nrs = m ? m[1].split(",").map((x) => Number(x.trim())).filter(Boolean) : [];
  const e = expectedSolution(nrs);
  return { aufgaben: e.tasks.map((t) => ({ nr: t.n, musterloesung: t.text })), sachlage: e.sachlage, fachbegriffe: e.terms.map((x) => ({ begriff: x.t, erklaerung: x.d })) };
}
// Checkliste: Punkte je Zeile der Vorschläge der Lehrkraft für die Checkliste (sonst je Aufgabenstellung) → [Punkt], so wie der Worker sie als Entwurf speichert
// (normalizeChecklist: einzeilig wie cleanLine, ≤ 160 Zeichen, ohne Doppelte – Groß-/Kleinschreibung zählt nicht)
const oneLine = (v) => String(v).normalize("NFC").replace(/[\t\n\r\v\f\u0085\u2028\u2029]/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
export function expectedChecklist(solution) {
  const seen = new Set(), out = [];
  for (const p of pointsOf(String(solution || "").trim())) {
    let s = oneLine("Du beachtest: " + p);
    if (s.length > 160) s = s.slice(0, 160).trimEnd();
    if (seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase()); out.push(s);
  }
  return out;
}
export const mockChecklist = (blocks) => ({ aufgaben: blocks.map((b) => ({ nr: b.nr, punkte: expectedChecklist(b.solution || b.task) })) });
// Art einer Anfrage nach System-Prompt und Nachricht (Verbindungstest: keine Aufgabenblöcke)
export function requestKind(system, blocks) {
  const sys = String(system || "");
  if (sys.includes(HINT_MARK)) return "hint";
  if (sys.includes(SOLUTION_MARK)) return "solution";
  if (sys.includes(CHECKLIST_MARK)) return "checklist";
  if (sys.includes(CHECK_MARK)) return "check";
  return blocks.length ? "check" : "test";
}

/* ---------- Server ---------- */
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
};
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8"))); req.on("error", reject);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createMockAI({ mode = process.env.MOCK_AI_MODE || "ok", delayMs = Number(process.env.MOCK_AI_DELAY_MS) || 0 } = {}) {
  const state = { mode, delayMs, requests: [], tpm: {}, tpmLimit: 2 };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      const path = url.pathname.replace(/\/+$/, "");
      if (path === "/__mock/state" && req.method === "GET") return send(res, 200, { mode: state.mode, delayMs: state.delayMs, count: state.requests.length, requests: state.requests });
      if (path === "/__mock/reset" && req.method === "POST") { state.requests = []; return send(res, 200, { ok: true }); }
      if (path === "/__mock/mode" && req.method === "POST") {
        const b = JSON.parse((await readBody(req)) || "{}");
        if (b.mode) { state.mode = String(b.mode); state.tpm = {}; }
        if (b.delayMs != null) state.delayMs = Number(b.delayMs) || 0;
        if (b.tpmLimit != null) state.tpmLimit = Math.max(1, Number(b.tpmLimit) || 2);
        return send(res, 200, { ok: true, mode: state.mode, delayMs: state.delayMs });
      }
      const key = (/^Bearer\s+(.+)$/i.exec(req.headers.authorization || "") || [])[1] || "";
      if (!key || key === "bad" || state.mode === "401") return send(res, 401, { error: { message: "Invalid API Key", type: "invalid_request_error", code: "invalid_api_key" } });

      if (path === "/v1/models" && req.method === "GET")
        return send(res, 200, { object: "list", data: MOCK_MODELS.map((id) => ({ id, object: "model", owned_by: "mock" })) });

      if (path === "/v1/chat/completions" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)) || "{}");
        const messages = Array.isArray(body.messages) ? body.messages : [];
        const user = messages.filter((m) => m && m.role === "user").map((m) => String(m.content || "")).join("\n");
        const system = messages.filter((m) => m && m.role === "system").map((m) => String(m.content || "")).join("\n");
        const blocks = parsePrompt(user), kind = requestKind(system, blocks);
        state.requests.push({ model: body.model, kind, messages, response_format: body.response_format, temperature: body.temperature,
          reasoning_effort: body.reasoning_effort, reasoning: body.reasoning, chat_template_kwargs: body.chat_template_kwargs,
          max_tokens: body.max_tokens, max_completion_tokens: body.max_completion_tokens, at: Date.now() });
        if (state.mode === "slow") await sleep(state.delayMs || 5000);
        else if (state.delayMs) await sleep(state.delayMs);
        if (state.mode === "429") return send(res, 429, { error: { message: "Rate limit reached for model `" + body.model + "` on tokens per day (TPD): Limit 200000, Used 200000. Please try again in 7m12s.", type: "tokens", code: "rate_limit_exceeded" } });
        if (state.mode === "429soft") return send(res, 429, { error: { message: "Rate limit reached on requests per minute (RPM): Limit 30. Please try again in 1s.", type: "requests" } }, { "retry-after": "1" });
        if (state.mode === "tpm") {   // Minutenlimit je Modell wie bei Groq: ab der (tpmLimit+1). Anfrage je Modell und Minute 429
          const k = String(body.model || "?") + "@" + Math.floor(Date.now() / 300000);   // Fenster 5 min (Tests: kein Minutenwechsel mittendrin)
          state.tpm[k] = (state.tpm[k] || 0) + 1;
          if (state.tpm[k] > state.tpmLimit) return send(res, 429, { error: { message: "Rate limit reached for model `" + body.model + "` on tokens per minute (TPM): Limit 8000, Used 8000, Requested 3000. Please try again in 2s.", type: "tokens", code: "rate_limit_exceeded" } }, { "retry-after": "2" });
        }
        if (state.mode === "403flag") return send(res, 403, { error: { message: "Request flagged by moderation", type: "invalid_request_error", code: "content_moderation" } });
        if (state.mode === "500") return send(res, 500, { error: { message: "Internal server error" } });
        if (state.mode === "reasoning400" && (body.reasoning_effort != null || body.reasoning != null))
          return send(res, 400, { error: { message: "property 'reasoning_effort' is unsupported for this model", type: "invalid_request_error" } });
        let content = JSON.stringify(kind === "test" ? { ok: true, antwort: "Verbindung steht." }
          : kind === "checklist" ? mockChecklist(blocks) : kind === "hint" ? mockHint(user) : kind === "solution" ? mockSolution(user) : mockCheck(blocks));
        if (state.mode === "fenced") content = "<think>Ich lese den Auftrag der Lehrkraft.</think>\n```json\n" + content + "\n```";
        if (state.mode === "badjson") content = "Das ist leider kein JSON.";
        // Token grob wie echte Dienste (etwa 4 Zeichen je Token) – für die Verbrauchsschätzung von Workers AI in Tests
        const pt = Math.ceil(messages.reduce((n, m) => n + String((m && m.content) || "").length, 0) / 4), ct = Math.ceil(content.length / 4);
        return send(res, 200, { id: "mock-" + state.requests.length, object: "chat.completion", created: Math.floor(Date.now() / 1000), model: body.model || "mock",
          choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
          usage: { prompt_tokens: pt, completion_tokens: ct, total_tokens: pt + ct, completion_tokens_details: { reasoning_tokens: 0 } } });
      }
      return send(res, 404, { error: { message: "Not found: " + path, code: 404 } });
    } catch (e) {
      return send(res, 500, { error: { message: "Mock-Fehler: " + (e && e.message) } });
    }
  });
  return { server, state };
}

export async function startMockAI({ port = 0, host = "127.0.0.1", ...opts } = {}) {
  const { server, state } = createMockAI(opts);
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, host, resolve); });
  const p = server.address().port;
  return {
    server, state, port: p, url: "http://" + host + ":" + p + "/v1",
    setMode(mode, delayMs, tpmLimit) { state.mode = mode; state.tpm = {}; if (delayMs != null) state.delayMs = delayMs; if (tpmLimit != null) state.tpmLimit = tpmLimit; },
    reset() { state.requests = []; },
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}

/* ---------- Gefälschtes Workers-AI-Binding (env.AI) ----------
 * run(model, inputs, {returnRawResponse, signal}) schickt die Eingaben in OpenAI-Form ({model, ...inputs}) an die Mock-KI und
 * gibt deren Response zurück – wie das echte Binding mit returnRawResponse (HTTP-Status wie fetch). binding.mode:
 *   ok (Vorgabe) · cf3036 (Tageskontingent, 429) · cf3040 (Kapazität, 429) · cf400 (5006 „Bad input“, 400)
 *   local (wirft wie unter `wrangler dev --local`: „Binding AI needs to be run remotely“)
 * binding.calls merkt sich {model, inputs, opts} jedes Aufrufs. */
export function mockAIBinding(mock) {
  const cfError = (status, internalCode, description) =>
    new Response(JSON.stringify({ internalCode, description, name: "AiError" }), { status, headers: { "content-type": "application/json" } });
  const b = {
    mode: "ok", calls: [],
    async run(model, inputs, opts = {}) {
      b.calls.push({ model, inputs, opts });
      if (b.mode === "local") throw new Error("Binding AI needs to be run remotely");
      if (b.mode === "cf3036") return cfError(429, 3036, "You have used up your daily free allocation of 10,000 neurons. Please upgrade to Cloudflare's Workers Paid plan if you would like to continue usage.");
      if (b.mode === "cf3040") return cfError(429, 3040, "Capacity temporarily exceeded, please try again.");
      if (b.mode === "cf400") return cfError(400, 5006, "AiError: Bad input: Error: oneOf at '/' not met");
      return fetch(mock.url + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer workers-ai" },
        body: JSON.stringify({ model, ...inputs }), signal: opts.signal });
    },
  };
  return b;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : undefined; };
  const port = Number(arg("port") || process.env.MOCK_AI_PORT || 8812);
  const mock = await startMockAI({ port, mode: arg("mode") || process.env.MOCK_AI_MODE || "ok" });
  console.log("Mock-KI läuft auf " + mock.url + " (Modus " + mock.state.mode + ")");
  const stop = () => mock.close().then(() => process.exit(0));
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}
