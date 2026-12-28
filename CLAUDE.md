# Feibeitsblatt – Hinweise für die Entwicklung

Schreibeditor mit Aufgabencodes (Design und Tippzeit-Messung wie im Feiditor – die Färbung sieht nur die Lehrkraft; die Kurzfassung
des Datenschutzhinweises nennt die Messung in einem Satz, Widerspruch per Schalter im eigenen Abschnitt des ausführlichen Hinweises): Lehrkraft legt Aufgaben +
Vorschläge für die Checkliste an (was eine gute Antwort enthalten soll; intern `solution`, bis 02.12.2026 „Auftrag an die KI“; Aufgabenstellung und Material formatierbar; vor und hinter Aufgaben
Infokästen mit Titel, formatiertem Text und zarter Hintergrundfarbe, siehe Infokästen; bis zu 3 YouTube-Videos je Aufgabe unter dem Material, geladen erst nach Klick; Antwort als Textfeld, Tabelle, Weltkarten-Zuordnung, Foto bzw. Zeichnung (direkt auf einer weißen Fläche), Lückentext oder Argumentationswippe – meist mit einer Bewertungsaufgabe dahinter, siehe Argumentationswippe und Bewertung) → Code → Einzel- oder Partner-/Gruppenarbeit (Gruppen live an einem oder mehreren Geräten mit Zugangswort und Zahlencode, siehe Live-Gruppenarbeit) → Schüler:innen schreiben (Einfügen erlaubt – die Lehrkraft sieht eingefügten Text markiert, siehe Tippzeit-Messung), LanguageTool-Prüfung, KI-Feedback (freiwillig: die KI gleicht die
Antwort mit der bestätigten Checkliste der Lehrkraft ab – erfüllte Punkte grün mit Häkchen, fehlende orange mit Fragezeichen, angesprochene, aber falsche rot mit Kreuz –, je Aufgabe bis zu 5-mal, beim Lückentext
3-mal mit Vorsagen; einzeln per „KI-Feedback nur zu dieser Aufgabe“ oder zusammen; nach jeder Prüfung auf Wunsch „Ausführlichere Hinweise“; siehe KI-Feedback als
Abgleich mit der Checkliste), überarbeiten, verschlüsselt abgeben (danach geht nichts mehr an die KI; die Lösungs-PDF enthält Antworten, Checkliste,
Musterlösungen, Informationen zur Sachlage, Fachbegriffe und im Anhang das Material, siehe Lösungen nach der Abgabe); veröffentlichte Blätter bearbeitet die
Lehrkraft live, während die Klasse schreibt (siehe Live-Bearbeiten) → Lehrkräfte-Übersicht (Türcode
1104 + Passwort); nach „Code generieren“ (mit Jahrgangsstufe der Lerngruppe) schreibt Claude über Unterricks eine konkrete Checkliste und den
Lösungsteil, die die Lehrkraft bestätigt – die KI des Feibeitsblatts nur auf Klick als Notlösung (ohne bestätigte Checkliste kein KI-Feedback zu Text- und
Tabellenaufgaben; siehe Checkliste und Lösungsteil mit Claude); Blätter lassen sich als PDF-Datei
sichern und mit neuem Code wieder laden (z. B. für Parallelklassen) oder als analoges Arbeitsblatt mit QR-Code zu dieser
Checkliste drucken; ein Blatt kann auch das Finale eines Escape-Rooms sein (Ankunft per Link oder Überblick-PDF, siehe
Escape-Room-Anbindung); eine Zwischenstand-PDF kann auch Unterricks direkt übergeben (siehe Zwischenstand-PDF aus Unterricks); auf Klick
„Zwischenstand sichern (online und als PDF-Datei)“ liegt der Zwischenstand zusätzlich verschlüsselt auf dem Server und lässt sich mit dem
Zwischenstand-Code (rot oben in der PDF) auf der Startseite wieder laden (siehe Online-Zwischenstand); bei Einzelarbeit geht der Zwischenstand außerdem
etwa alle 30 Sekunden verschlüsselt an die Lehrkraft und steht in ihrer Übersicht grau (siehe Laufender Zwischenstand). Privates, nicht kommerzielles Angebot: verantwortlich ist der Betreiber (fest in `index.html`), keine
Schule; Seite „Impressum & Datenschutz“ (`#impressum`). Oberfläche und Doku deutsch;
Schüler:innen werden geduzt, die Lehrkraft gesiezt; echte Umlaute und typografische Anführungszeichen („…“).

- **Architektur:** `index.html` = ganze Oberfläche in EINER Datei (keine externen Bibliotheken/Fonts). Dazu der Worker samt dem
  Durable Object `LiveRoom` (`worker/live.js`, exportiert aus `worker/index.js`; `wrangler.jsonc`: `durable_objects.bindings [{name:
  "LIVE", class_name: "LiveRoom"}]`, `migrations [{tag: "v1", new_sqlite_classes: ["LiveRoom"]}]` – nie ändern, `config.test.mjs` prüft)
  für die Live-Gruppenarbeit (siehe dort); die CSP erlaubt dafür in `connect-src` zusätzlich `wss://feibeitsblatt.feindt.workers.dev`
  (`_headers` und `<meta>` gleich; `'self'` deckt `ws://`/`wss://` derselben Adresse ab, auf GitHub Pages braucht es den ausdrücklichen Eintrag).
  `npm run build` (`scripts/build.mjs`) kopiert `index.html` + `_headers` nach `dist/`; der Worker liefert `dist/`
  als Workers Static Assets aus. `wrangler.jsonc`: `run_worker_first: ["/api/*"]`, sonst `env.ASSETS.fetch(request)`;
  D1-Binding `DB` → `feibeitsblatt-db` per Name (kein `database_id`); kein `nodejs_compat`; Workers AI per
  `"ai": {"binding": "AI", "remote": true}` (kein AI Gateway; `remote:true` nur gegen die Warnung – unter `--local` ist
  `env.AI` da, `run()` wirft „Binding AI needs to be run remotely“); `triggers.crons: ["17 2 * * *"]` (Handler `scheduled`:
  Löschfrist + Aufräumen) und `observability` ausdrücklich aus (`enabled`, `logs.enabled`, `logs.invocation_logs`,
  `traces.enabled`, `issues.enabled` = false – ohne Eintrag gälte das Dashboard; Aufrufprotokolle enthielten die URL mit
  dem Blatt-Code). **Logs nie einschalten**, Fehlersuche live per `wrangler tail`; `test/unit/config.test.mjs` prüft beides.
  Worker-Code und Konfiguration nie in `dist/`.
  - `worker/index.js`: Routing, D1, Rate-Limits, Lehrkraft-Auth. `worker/lib.js`: Validierung, Codes, Buckets,
    `sealSecret`/`openSecret`. `worker/ai.js`: Anbieter (cloudflare = Vorauswahl/Empfehlung, groq, openrouter, gemini, cerebras, custom),
    `callAI`, `testKey`, Prompts für Prüfung, Hinweise, Checkliste und Lösungsteil (`checkKind`, `buildCheckMessages` …), `reserveSlot` – portiert aus janrickmer/check-des-feind-t-es.
  - Frontend ruft `API + "/api/…"` mit `API = window.FEIBEITSBLATT_API` (kleines Skript ganz oben): `""` = gleiche
    Herkunft auf `*.workers.dev`/localhost und überall, wo die Worker-Kopie läuft (`scripts/build.mjs` setzt in `dist/index.html`
    hinter `<meta charset>` das Kennzeichen `<meta name="feibeitsblatt-host" content="worker">` – auch für eine eigene Domain am
    Worker; davon hängt auch `PAGES_HOST` ab, GitHub als Empfänger), sonst `window.FEIBEITSBLATT_WORKER` (`https://feibeitsblatt.feindt.
    workers.dev`). Die Seite liegt zusätzlich auf GitHub Pages unter `feibeitsblatt.janrickmer.de` (`CNAME`,
    `.nojekyll`, Quelle Branch `main` Ordner `/`): dort gelten keine `_headers`, deshalb steht die CSP auch als
    `<meta http-equiv>` in `index.html` – Worker-Adresse dort (`connect-src`) und im Skript immer zusammen ändern;
    `frame-src https://www.youtube-nocookie.com` (eingebettete Videos) in `_headers` und `<meta>` gleich, `img-src` ohne YouTube
    (kein Vorschaubild; `test/unit/config.test.mjs` vergleicht beide Policies).
- **API:** JSON, `{ok:true, …}` bzw. `{ok:false, error:"deutsche Meldung", code}`; CORS `*`, keine Cookies, Auth nur
  per `Authorization: Bearer <authKey>`. Öffentlich: `GET /api/sheet/:code` (**nie `solution`**, d. h. die Vorschläge der Lehrkraft für die Checkliste),
  `POST /api/feedback`, `POST /api/submit`. Lehrkraft: `/api/teacher/door`, `/setup`, `/login`, `/password`,
  `/sheets`, `/sheets/:code`, `/sheets/:code/submissions`, `/sheets/:code/checklist`, `/sheets/:code/solution`, `/ai`, `/ai/test`, `/privacy` (Pfade
  unter `/api/teacher`; `GET /sheets` und `/sheets/:code` liefern je Blatt `ckOpen` und `solution`, siehe Lösungen nach der Abgabe); öffentlich außerdem
  `GET /api/sheet/:code/checklist` (siehe Analoges Arbeitsblatt), `GET /api/privacy` (siehe Datenschutz-Angaben) und `POST /api/solution` (siehe Lösungen
  nach der Abgabe). Live-Bearbeiten: `POST`/`DELETE /api/teacher/sheets/:code/edit`, `PUT /api/teacher/sheets/:code`, öffentlich `GET /api/sheet/:code/v`
  (siehe Live-Bearbeiten veröffentlichter Blätter).
  `DELETE …/sheets/:code/submissions` ohne Body löscht alle Einträge des Blattes, mit JSON `{ids:[…]}` (1–`LIMITS.deleteIds`
  50 positive Ganzzahlen, `validateDeleteIds`; ein Body ohne gültige ids → 400, nie „alle“) nur diese Einträge dieses Blattes
  (eine gebundene Anweisung `… WHERE sheet_code=?1 AND id IN (…)`) → `{deleted}`.
  Bilder: `POST /api/teacher/sheets/:code/images` (JSON `{task (1-basiert), mode: thumb|inline|card, data: Base64}` →
  `{image:{id, task, pos, mode, mime, w, h, bytes}}`), öffentlich `GET /api/sheet/:code/images/:id` →
  `{mime, w, h, data: Base64}` mit `Cache-Control: public, max-age=31536000, immutable`; `GET /api/sheet/:code` und
  `GET /api/teacher/sheets/:code` liefern je Aufgabe `images: [{id, mode, w, h, alt}]` (nie Bilddaten),
  `material` (Absätze aus Läufen, siehe unten), `textFmt` (formatierte Aufgabenstellung, siehe unten; `[]` = nur `text`)
  und `files` (PDF-Dateien, siehe unten) und immer `videos: [{id, start?, title?}]` (`videosOut`, `[]` ohne Videos; nie eine URL – siehe
  YouTube-Videos; `POST /api/teacher/sheets` nimmt je Aufgabe optional `videos` und antwortet zusätzlich mit `videoCount`) und **nur wenn
  vorhanden** `before`/`after` (Infokästen, siehe dort; `taskBoxes`, `after` nur bei der letzten Aufgabe – die Schlüsselliste je Aufgabe im
  Smoke-Test bleibt ohne Infokästen gleich; `POST /api/teacher/sheets` nimmt sie je Aufgabe und antwortet mit `boxCount`). `GET /api/sheet/:code` liefert außerdem `aiFeedback` (Ja/Nein: mindestens eine
  Aufgabe mit KI-Feedback, `checkKind` aus ai.js – Text/Tabelle mit bestätigter Checkliste, Lückentext, Argumentationswippe; nie Checkliste oder Auftrag; fehlt bei älteren Workern = `true`), `aiTasks` (immer, auf
  Blattebene: aufsteigende 1-basierte Nummern genau dieser Aufgaben – nie Weltkarte oder Foto –,
  `[]` ohne; `aiFeedback` = `aiTasks.length > 0`; nur Ja/Nein je Aufgabe, nie der Auftrag; aus derselben Zeile, keine zusätzliche Abfrage;
  nicht in `GET /api/teacher/sheets/:code` und nicht in den Objekten je Aufgabe – die Schlüsselliste je Aufgabe im Smoke-Test bleibt; siehe
  KI-Feedback je Aufgabe) und
  `privacy: {retentionDays} | null` (siehe Datenschutz-Angaben; im bestehenden `IN`-Batch, keine Abfrage mehr).
  `GET /api/sheet/:code`, `GET /api/teacher/sheets` (je Blatt) und `GET /api/teacher/sheets/:code` liefern `escape: {id, name} |
  null` (Finale eines Escape-Rooms; öffentlich nie mehr als Kennung und Name), `POST /api/teacher/sheets` nimmt optional `escape`
  (siehe Escape-Room-Anbindung).
  `POST /api/feedback` nimmt `{code, answers, recipients?, only?, v?, tries?, mode?, hint?}` – Prüfung gegen die Checkliste bzw. Hinweise, siehe
  KI-Feedback als Abgleich mit der Checkliste; `final` (finale KI-Rückmeldung älterer Seiten) → 409 `final_gone`.
  `only: [n…]` (1-basierte Aufgabennummern, `validateOnly`: Ganzzahlen 1…Aufgabenzahl,
  ohne Doppelte, nicht leer, sonst 400 `bad_answers` – nie stillschweigend „alle“; fehlt/`null` = alle) schickt die Seite immer: die geprüften
  Aufgaben, alle übrigen Antworten als `""` (Datenminimierung; `answers` behält eine Stelle je Aufgabe, `validateAnswers` nimmt `""`/`null`;
  `feedback_chars` zählt so nur Gesendetes). Ob eine Aufgabe schon geprüft wurde und wie oft, prüft der Server nicht (nur im Browser gezählt). Es
  antwortet zusätzlich `aiGenerated` (`true` + `digitalSourceType` IPTC `trainedAlgorithmicMedia`, wenn die KI gefragt wurde, sonst `false`);
  `POST /api/submit` liefert `retentionDays` (Frist jetzt, `null` = keine).
  Türcode `env.TEACHER_DOOR_CODE || "1104"`; das Frontend schickt rein numerische Eingaben (4–12 Ziffern) an
  `/door`, Blatt-Codes enthalten immer Buchstaben. `GET …/submissions?after=<id>` liefert seitenweise (≤ 50 bzw.
  ≤ 8 MB je Seite – gezählt Umschlag + `finalEnv` –, `next` = letzte id oder `null`) je Eintrag `{id, receivedAt, stage, envelope,
  finalEnv}` (`finalEnv` = die früher vom Server abgelegte finale KI-Rückmeldung älterer Abgaben als JSON-Text des Umschlags, sonst `null`); das Frontend
  schleift über `next`. Seit den Fotos (Umschläge bis ~1 MB) holt die Abfrage aus D1 nur die Zeilen, die die Seite braucht: von den
  nächsten 51 Zeilen (Unterabfrage mit `length(envelope)+COALESCE(length(final_env),0)`, Fensterfunktionen `ROW_NUMBER()` und `SUM(…) OVER
  (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)` = `before`) die ersten beiden und jede mit `before ≤ pageBytes` – sonst kämen
  bis zu 51 große Zeilen in den Worker (128 MB, 10 ms CPU). Die Schleife danach zählt wie bisher genau (finalEnv als JSON-Text, nie weniger als
  D1) und findet so immer die Zeile, an der sie abbricht (Unit-Test zählt die gelieferten Zeilen). `GET /api/health` ohne
  Datenbank. KI-Fehler, bei denen Warten hilft (BUSY, RATE_LIMIT, TIMEOUT) → 429 `ai_busy` mit `retryAfter`,
  Tageskontingent von Workers AI (kontoweit) → 503 `ai_quota` ohne `retryAfter`, sonst 502 `ai_error`; ohne
  `SETTINGS_SECRET` → 503 `server_not_configured` (nur beim Speichern eines API-Schlüssels). `GET`/`PUT /api/teacher/ai`
  liefern je Eintrag `hasKey` (= nutzbar), `ready`, `saved`, `keyless`, `keyError?` und dazu `quotaUntil` (Sperre "*"
  oder `null`), `usage: {day, requests, neurons, limit}` (Workers AI heute, UTC – Form für gecachte Seiten) und `consumption:
  {main, reserve, cloudflare}` (je Eintrag `entryUsage`, `null` ohne Eintrag: `{provider, day, requests, tokens, resetAt (nächstes
  0:00 UTC), limits: "neurons"|"requests"|null}`, Workers AI dazu `neurons`/`neuronLimit`, Groq `rate: [{model, limit, left, resetAt,
  at}]` – siehe Verbrauch je KI); `/ai/test` bei Workers AI `usage` (prompt/completion/reasoning_tokens, nie Inhalt).
  **Laufender Zwischenstand (Server):** `POST /api/progress {code, attempt (16 Hex), envelope}` → `{ok, receivedAt}` | `{ok, skipped:true, receivedAt}`
  (innerhalb `LIMITS.progressGapMs` 20 s) | `{ok, done:true}` (Abgabe derselben Bearbeitung liegt vor); Lehrkraft `GET …/submissions?list=1` → `{list:[{id,
  receivedAt, stage}]}` (ohne Umschläge, `no-store`) und `?ids=1,2` (`validateIdList`, 1–`LIMITS.progressIds` 8) → `{submissions, rest}`; `/sheets` liefert je
  Blatt `liveCount` – siehe Laufender Zwischenstand.
  **Online-Zwischenstand (Server):** `PUT /api/draft {id (64 Hex), code, envelope {v:1, iv, ct}}` → `{ok, savedAt, expiresAt, days: 30}`
  (gespeichert unter `sha256("draft|" + id)`; erneutes Sichern ersetzt; über 400 KB nur bei Blättern mit Foto-Aufgabe, nie über 1000 KB;
  409 `too_many_drafts` bei `LIMITS.draftsPerSheet` 600 bzw. `draftSheetBytes` 40 MB je Blatt), `POST /api/draft/load {id}` → `{ok, code,
  savedAt, expiresAt, days, envelope}` (eine Abfrage; 404 `draft_not_found` zählt als `lookup_miss`), `DELETE /api/draft {id}` → `{ok,
  deleted}`. **Live-Gruppenarbeit (Server):** `POST /api/live/create {code, room (64 Hex), meta}` → `{ok, createdAt, idleDays: 30}` (409
  `room_taken`, 409 `too_many_rooms` bei `LIMITS.liveRoomsPerSheet` 300, 429, 404 Blatt weg, 400 auch bei Escape-Blättern, 503
  `live_unavailable`), `POST /api/live/join {code, room}` → `{ok, createdAt, submitted, idleDays}` (404 `room_not_found` zählt als
  `lookup_miss`), `GET /api/live/ws?code=…&room=…` als WebSocket (ohne D1-Abfrage, `noDb`) – siehe Live-Gruppenarbeit.
- **Codes:** 6 Zeichen aus `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (≥ 1 Buchstabe, ≥ 1 Ziffer), Anzeige `K7Q-M4X`,
  Eingabe normalisieren (Großbuchstaben, nur `A–Z0–9`), Erzeugung mit `crypto.getRandomValues` ohne Modulo-Bias.
  **Zwischenstand-Code** (siehe Online-Zwischenstand): 8 Zeichen aus demselben Alphabet (≥ 1 Buchstabe, ≥ 1 Ziffer), Anzeige `7KQM-4XWP`,
  dieselbe Normalisierung; ihn erzeugt der **Browser** (`dcNew(rand)`), der Server bekommt ihn nie. Das Feld `#code-input` nimmt beide:
  `startGo` → nur Ziffern = Türcode, 8 Zeichen = Zwischenstand-Code (`loadDraftByCode`), 6 Zeichen = Blatt-Code, sonst `DC_LEN_ERR`.
- **D1-Schema:** `settings(key, value)` (`teacher` = `{authHash, kdf, publicKey, encPrivateKey}`, `ai`, `privacy`; eine Zeile `final`
  älterer Installationen wird nicht mehr gelesen), `sheets`, `drafts(id PK, sheet_code, saved_at, bytes, data)` + Indizes `(sheet_code, bytes)` und `(saved_at)` (online
  gesicherte Zwischenstände; gelöscht nach `LIMITS.draftDays` 30 Tagen in `cleanupStatements` und mit dem Blatt), `live_rooms(rid PK,
  sheet_code, created_at)` + Index `(sheet_code)` (Verzeichnis der Live-Gruppenarbeiten – kein Inhalt, keine Namen; der Stand liegt im
  Durable Object),
  `submissions(id, sheet_code, received_at, envelope, stage TEXT DEFAULT 'final' (bzw. 'first', 'live'), attempt TEXT, final_at INTEGER, final_env TEXT)` + Indizes
  (`sheet_code, id`, `sheet_code, attempt` und `received_at` für die Löschfrist), `sheet_images(id, sheet_code, task, pos, mode, mime,
  w, h, bytes, data TEXT = Base64, created_at)` + Index (`sheet_code, task, pos`), `rate_limits`, `ai_gate`,
  `ai_skip`, `ai_usage(day 'YYYY-MM-DD' UTC, provider = Schlüssel des Eintrags (`e.key`: erster Anbieter bzw. `provider#r`,
  Workers AI immer `cloudflare`), requests, neurons, tokens, req_limits TEXT (JSON je Modell, nur Groq), PK(day, provider))`,
  `sheet_checklists(sheet_code PK, draft, final, updated_at)` (`final` mit `grade`), `sheet_solutions(sheet_code PK, draft, final, updated_at)`
  (Lösungsteil, siehe Lösungen nach der Abgabe). Angelegt per
  `CREATE TABLE IF NOT EXISTS` beim ersten Request je Isolate (ein `batch`), keine Migrationen → Schemaänderungen
  nur additiv und idempotent im `SCHEMA`-Array; nachträgliche Spalten wie `stage`/`attempt`, `submissions.final_at` (Zeitpunkt, zu dem die
  Lösungen nach der Abgabe – früher die finale KI-Rückmeldung – geholt wurden, NULL = noch nicht; danach ist die Abgabe abgeschlossen, siehe
  Erstversuch ↔ Abgabe), `submissions.final_env` (nur noch ältere Abgaben: die finale KI-Rückmeldung, vom Server für die Lehrkraft verschlüsselt –
  Umschlag `{v:1, ek, iv, ct}` als JSON-Text wie `envelope`; NULL = keine) und
  `sheets.escape_id`/`escape_name`
  (Escape-Room-Blatt, NULL = normales Blatt), `sheets.version`/`edit_until`/`edit_token` (Live-Bearbeiten, siehe dort) und `ai_usage.tokens`/`req_limits` per `ensureColumns` (`LATER_COLUMNS`, 11 Spalten; die drei
  `PRAGMA table_info` (submissions, sheets, ai_usage) in einem Batch →
  fehlende `ALTER TABLE … ADD COLUMN` in einem Batch, Fehler bei Wettlauf zweier Isolates werden durch erneutes Nachsehen abgefangen).
- **Erstversuch ↔ Abgabe:** `POST /api/submit` nimmt `{code, envelope, stage?: "first"|"final"|"feedback2", attempt?: 16 Hex, receivedAt?}`
  (`validateSubmitMeta`; `first` braucht `attempt`). Der Browser erzeugt je Bearbeitung eine Kennung (`S.attempt`,
  `hexOf(8 Zufallsbytes)`, im Zwischenstand gespeichert) und schickt nach erhaltenem KI-Feedback die erste Fassung +
  Feedback als Erstversuch (`sendFirstAttempt`, payload `stage:"first"`, `answers[].final = null`, `submittedAt:null`;
  scheitert das Senden, wird es beim nächsten Öffnen nachgeholt – `S.firstSent`). **Nach der ersten Prüfung jeder weiteren Aufgabe** (einzeln
  oder zusammen, siehe KI-Feedback als Abgleich mit der Checkliste; weitere Prüfungen derselben Aufgabe ändern ihn nicht) ersetzt er den vorigen mit derselben `attempt` (dieselbe Zeile, `received_at` und damit die Löschfrist
  neu, jeder Aufruf zählt unter `submit`; ersetzte Fassungen bleiben bis zu 7 Tage in der Datensicherung von D1). Er enthält **nur die Aufgaben,
  die schon Feedback haben** (erste Fassung + Feedback); die übrigen `answers[i].first = null`, `feedback[i] = null`, Tippzeiten `first: null`; bei
  Feedback zu einzelnen Aufgaben (oder verschiedenen Zeitpunkten) zusätzlich `feedbackAts` (ISO je Aufgabe, `fbtAtsOut`), `feedbackAt` = der
  früheste. `S.firstSent` bleibt ein Boolean (E2E und `ttDraftFlags` lesen `=== true`), dazu `S.firstSentSig` = `fbtSig(S.feedback)` des gesendeten
  Stands („1,3“, im Zwischenstand als `firstSentSig`; ältere Stände ohne das Feld: die jetzige Signatur); weicht sie ab (`grown`), sendet
  `sendFirstAttempt` erneut – auch aus `openEditor`; kommt während des Sendens weiteres Feedback, gleich danach noch einmal (`again`, wie
  bei `S.ttResend`). Gleiche `attempt` → `UPDATE`
  derselben Zeile (`replaced`), ein Erstversuch überschreibt nie eine Abgabe (`kept:true`); ohne `attempt` wird
  eingefügt. Widerspricht jemand nach dem Senden der Tippzeit-Messung, ersetzt der Browser den Erstversuch mit derselben
  `attempt` ohne Tippzeiten (`S.ttResend`, siehe Tippzeit-Messung). `stage: "feedback2"` (mit `attempt` und `receivedAt` der Abgabe-Antwort,
  `validateSubmitMeta` → `replace`; schicken nur noch ältere, gecachte Seiten – früher reichten sie damit die finale KI-Rückmeldung nach)
  **ersetzt nie etwas, legt nie etwas an und zählt nie** (der Rumpf wird weiter geprüft, ein unbekanntes Blatt → 404): `{ok:true, kept:true}`,
  wenn zu genau dieser Abgabe (dieselbe Kennung, `stage` final, `received_at` = `receivedAt`) schon `final_env` liegt – eine ältere Seite
  wertet das als „angekommen“ –, sonst `{ok:true, gone:true}`. Hat die Abgabe ihre Lösungen schon bekommen (`POST /api/solution`, `final_at` gesetzt; ältere:
  finale KI-Rückmeldung), ist sie abgeschlossen: eine neue Abgabe (`stage` final) mit derselben `attempt` → 409 `final_locked` (`MSG.finalLocked`,
  vor dem Zählen) – sonst ließe sich mit der Musterlösung verbessert neu abgeben; ein verspäteter Erstversuch bleibt wirkungslos (`kept`). Das
  Ersetzen einer Zeile derselben Bearbeitung (`UPDATE … WHERE id=? AND final_at IS NULL`) ist atomar: wurden die Lösungen dazwischen geholt,
  ändert sich nichts, Antwort 409 `final_locked`. Die Grenze je Blatt (40 MB) zählt `envelope` + `final_env`.
  **Umschläge mit Fotos** (Antwortart Foto, siehe Antwortarten): `validateEnvelope(body.envelope, LIMITS.photoEnvelopeBytes)` (1000 KB; ein zu
  langes `ct` scheitert vor dem Base64-Muster); ist der Umschlag größer als `LIMITS.envelopeBytes` (400 KB, `big`), sieht die erste Anweisung des
  Batches nach, ob das Blatt eine Foto-Aufgabe oder eine Argumentationswippe hat (`CASE WHEN ?2 AND json_valid(tasks) THEN EXISTS(SELECT 1 FROM
  json_each(sheets.tasks) WHERE json_extract(value,'$.answer.type') IN ('photo','wippe')) ELSE 0 END` – ohne `big` parst D1 kein JSON; die Wippe
  trägt bei der Abgabe ein Bild, siehe Argumentationswippe und Bewertung), sonst 413 `too_large` „Die Abgabe ist zu groß.“
  (vor dem Zählen, nichts gespeichert). Dieselben vier Anweisungen wie bisher. Entscheidung (Erweiterung, nichts Bestehendes wird strenger):
  nur Blätter mit Foto-Aufgabe oder Argumentationswippe bekommen die größere Grenze; `bodyBytes` (1 MB), `sheetBytes` (40 MB), `submissionsPerSheet`, `submit_bytes`
  (60 MB/h) und `pageBytes` bleiben. Größter Umschlag + `final_env` (≤ 400 KB) < 2 MB je D1-Zeile; ein Request-Body mit dem größten Umschlag
  < `bodyBytes` (Unit-Tests in lib.test und photo.test).
  `/sheets` liefert `submissionCount` (nur `final`) und `firstCount`; die Abgabenliste liefert `stage`.
  `#p-klasse-hint` sagt es den Schüler:innen so: Angaben gehen mit dem KI-Feedback (Erstversuch), ohne KI-Feedback erst
  bei der Abgabe verschlüsselt an die Lehrkraft (Blatt ohne KI: nur bei der Abgabe); „Bis dahin bleibt dein Zwischenstand nur auf diesem
  Gerät – außer du sicherst ihn selbst online.“ (`KLASSE_HINT_*`, vier Fassungen: mit/ohne KI, du/ihr; siehe Online-Zwischenstand).
  Lehrkraft-Ansicht: Kürzel `.st-final` (grün) / `.st-first` (orange, `#b85c00`), Legende `#t-subs-legend`,
  Zusammenfassung `subsSummary`; Erstversuche einer Person, die (anders) schon abgegeben hat, werden ausgeblendet
  (`T.subsHidden` = `[{id, who, s}]` per `subWho` – Klasse, Kürzel, Geburtstag; bei einer Gruppe Klasse + sortierte Kürzel, die
  Reihenfolge der Eingabe zählt nicht –, in Lösch-Dialogen mitgezählt; die Details
  der Abgabe zeigen sie in `details.dolder` „n ältere Erstversuche dieser Person (bzw. Gruppe) (in der Liste ausgeblendet)“, gebaut beim
  Aufklappen per `buildDetail(x.s, true)` ohne Löschknopf – sonst wäre die Auskunft unvollständig); Details:
  „Erstversuch ohne Überarbeitung – noch nicht abgegeben“, Spalte 2 „(noch nicht überarbeitet)“ (Erstversuch mit Feedback nur zu einzelnen
  Aufgaben: Hinweis `fbtFirstHint`, bei den übrigen Aufgaben eine Spalte „Antwort“ mit `FBT_FIRST_NONE_AI` bzw. `FBT_FIRST_NONE`, siehe KI-Feedback
  je Aufgabe), am Ende „Diesen Eintrag
  löschen“ (`deleteEntry`, danger-Dialog mit Kürzel, Geburtstag, Klasse bzw. „der Gruppe MaxMu, LiMu (Klasse 8b)“; löscht die
  ausgeblendeten Erstversuche derselben Person bzw. Gruppe und zuletzt die id selbst in Blöcken zu `DELETE_IDS_MAX` = `LIMITS.deleteIds` (50) – scheitert ein Block, bleibt der
  Rest unter der Abgabe –, lädt Liste und Zähler neu, Status in `#t-subs-status`) – so setzt die Lehrkraft Löschwünsche um.
  Nicht entschlüsselbare Einträge (`tr.errrow`) haben einen eigenen Knopf „Eintrag löschen“. Screenreader-Text in der Pfeilspalte, nie im Kürzel (Tests lesen die Zellen).
- **Zwischenstand als PDF (ohne Bibliothek):** `#ed-pdf` „Zwischenstand sichern (online und als PDF-Datei)“ (`DC_BTN`) sichert erst
  online (siehe Online-Zwischenstand), dann baut `makeDraftPdf(d, withAi, escName, perTask, online)` eine A4-Seite (Helvetica/-Bold, WinAnsi,
  `pdfStr` oktal-maskiert, Breiten aus `PDF_W_REG/BOLD` für den Umbruch) – mit `online = {code, at, until}` (Online-Speichern gelungen) **ganz
  oben rot und fett** (`0.75 0.1 0.1 rg`, `/F2` 20 pt, über dem Titel) `dcPdfHead` „Zwischenstand-Code: XXXX-XXXX“, darunter rot (11 pt)
  `dcPdfLine` „Mit diesem Code lädst du diesen Zwischenstand bis zum TT.MM.JJJJ auf der Startseite von Feibeitsblatt wieder – ohne die Datei
  hochzuladen. Gib ihn dort in das Feld „Code“ ein.“ und unter „Bitte beachte“ `dcPdfSecret` (Datei und Code nicht weitergeben), `dcPdfFresh`
  (online liegt der Stand vom Sichern, der Code bleibt derselbe) und `DC_PDF_UPLOAD` (die Datei bleibt hochladbar); ohne `online`
  (gescheitert) sieht die Seite aus wie bisher (keine rote Zeile, die bisherigen Punkte). Weiter eine Seite (auch im ungünstigsten Fall:
  langer Titel, Gruppe mit 10 Personen, Escape-Room, Fotos, Feedback je Aufgabe – Unit-Test), mit orangem Kasten, URI-Link-Annotation
  auf `PUBLIC_URL` (`window.FEIBEITSBLATT_PUBLIC`) und dem Datensatz (`draftRecord()` + `kind:"feibeitsblatt-draft"`,
  `code`, `sheetTitle`, `person`; `draftRecord` trägt per `dcOut` zusätzlich `saveCode` und – nach gelungenem Online-Sichern –
  `savedOnlineAt`/`savedOnlineUntil`) als UTF-8-JSON in einem `/Type /EmbeddedFile`-Stream mit Kennzeichen `/FbDraft 1`
  (zusätzlich im `/EmbeddedFiles`-Namensbaum, Info-Titel als UTF-16 `pdfUtf16`). `readStartPdf` (Block `PDFREAD`; liefert den Zwischenstand oder – Kennzeichen `/FbEscape 1` – die Hülle aus der Überblick-PDF eines Escape-Rooms) sucht die Kennzeichen
  im Latin-1-String, liest `/Length` (direkt oder Verweis, sonst bis `endstream`) und entpackt `FlateDecode` per
  `DecompressionStream` – neu gespeicherte PDFs bleiben lesbar; `cleanDraft` prüft wie die Eingabefelder (Code,
  Kürzel, Geburtstag per `bdayOf` – ein altes volles Datum wird auf Tag und Monat gekürzt –, Klasse bzw. eine Gruppe per `cleanGroup`, ≤ 30 Antworten, `first`+`feedback` nur gemeinsam (je Aufgabe beide
  oder beide `null`, `fbtPairs` – KI-Feedback nur zu einzelnen Aufgaben; ältere Dateien haben überall beide), `feedbackAts` per `fbtAts`,
  `firstSentSig` nur mit `firstSent`, `attempt`,
  Tippzeiten `typing` per `ttCleanDraft` nur passend, Widerspruch `ttOptOut`/`ttResend` per `ttDraftFlags` – dann `typing: null`, Fotos `photos` nur
  als geprüfte JPEG-data:-URLs per `cleanPhoto`, an `answers` ausgerichtet, `saveCode`/`savedOnlineAt`/`savedOnlineUntil` nur in gültiger Form per `dcState`). Startseite: `#start-pdf` →
  `#start-pdf-file` → `importDraftPdf` (≤ `PDF_MAX_BYTES` 5 MB) → ab dem geprüften Datensatz der gemeinsame Weg `openLoadedDraft(d, run, src)`
  (auch für einen über den Zwischenstand-Code geladenen Stand, `src` `"pdf"` | `"code"`: Blatt laden, Aufgabenzahl prüfen, Escape-Hülle, bei neuerem
  lokalen Stand nachfragen; ein Widerspruch gegen die Tippzeit-Messung im lokalen Stand bleibt – `ttKeepOptOut`) → `S.importDraft` (+ `S.importFrom`, `S.importCode`) → `openEditor` (importiert, speichert sofort lokal;
  `importDraftPdf` liefert `true`, wenn danach der Schreibbereich – bei einer Überblick-PDF die Angaben bzw. der Schreibbereich – offen ist; dieselbe
  Funktion nimmt die von Unterricks übergebene PDF, siehe Zwischenstand-PDF aus Unterricks). Dateiname nur
  Code + Zeitstempel, nie Personendaten. Die Datei enthält Antworten lesbar – Hinweistexte dazu nicht entfernen.
  **Antwortseiten und Sicherungszeilen** (Wunsch der Lehrkraft vom 27.11.2026 – Hochladen scheiterte mit „kein Zwischenstand“, wenn eine App
  den Anhang entfernt hatte): `makeDraftPdf(d, withAi, escName, perTask, online, x = {tasks, kinds, lines})` – Seite 1 unverändert (bleibt eine
  Seite, Fußzeile „Seite 1 von N“, Objekte 1–10 und Datensatz 9 wie bisher), ab Seite 2 per `pdfPager` `DRAFT_PDF_ANSWERS`: je Aufgabe
  Aufgabenstellung, „Deine Antwort:“ (Textform, Foto als `/DCTDecode`, „(noch leer)“), mit Feedback dazu die erste Fassung, „KI-Feedback (von
  einer KI erzeugt):“ mit „• Das gelingt dir schon: …“/„• Tipp: …“ und `DRAFT_PDF_FB_ONCE`; zuletzt `DRAFT_PDF_DATA_HEAD` mit den
  Sicherungszeilen (6,5 pt grau) aus `draftTextLines` (Block PDFREAD: Datensatz **ohne Fotos** (`photosOmitted` = Anzahl) als deflate+Base64 in
  Zeilen `FBZS1:i:n:<≤ 96 Zeichen>:<dtSum FNV-1a über „i:n:Stück“>#`, höchstens `DT_MAX_LINES` 540, sonst keine). Objekte ab 11: je weitere Seite
  Seite + Inhalt, dann die Fotos. `readStartPdf`: ohne Zwischenstand- und Escape-Kennzeichen `pdfTextDraft` (alle Streams, Text roh und über
  jede ToUnicode-Tabelle – auch „als PDF gedruckt“, E2E 7t per `page.pdf`; nur vollständige Sätze mit passenden Prüfsummen) → `{kind:"draft",
  text:true}` → `cleanDraft` wie immer → `openLoadedDraft(…, "pdf-text")` → Statuszeile `pdfTextLoaded(n)` (Fotos neu hinzufügen). PDF der
  Live-Gruppenarbeit (`/FbLive 1` im Info-Wörterbuch von `makeLivePdf`, oder Text „Stand der Gruppenarbeit“) → `PDF_LIVE_NOT_DRAFT`. Tests:
  draftcode (Seiten, Aufbau), escape (Zeilen, Druck mit eigener Schrift-Tabelle, fehlende/veränderte Zeile, Live), E2E 7t und 2c.
  **Bestätigung nach der Abgabe** (`#screen-done`, nur nach HTTP 200 von `/api/submit`): großer grüner Haken
  (`.done-check`, SVG mit `var(--green)`), „Abgabe erfolgreich“, Zeitpunkt, `#done-del` (nur mit Frist: Löschdatum =
  `receivedAt` + `retentionDays` aus der Antwort von `/api/submit`, „oder kurz danach“), bei Partner- und Gruppenarbeit
  (`isGroup(S.lastSubmission.person)`, Wunsch der Lehrkraft) `p#done-group.donegroup` rot (`--red`) und fett „Schicke die Lösungen nach dem
  Herunterladen auch an die anderen Mitglieder deiner Gruppe!“ (du-Form, ohne Kürzel; in der Live-Gruppenarbeit stattdessen `liveDoneGroup(word, num)` – die anderen holen sich die Lösungen selbst über die Abgabe-Ansicht; sonst verborgen; `#done-pdf` steht direkt dahinter und hat dann
  `aria-describedby="done-group done-pdf-note"`; E2E 2b/3), dann
  Button `#done-pdf` (`.btn.block.dl` – Wunsch der Lehrkraft vom 08.11.2026: deutlich als Knopf erkennbar: Download-Symbol `svg.dl-ico`
  (aria-hidden), Schatten wie eine Taste, beim Drücken „eingedrückt“, mit `aria-disabled="true"` blass; Text in `span#done-pdf-label`)
  „Lade dir deine Lösungen herunter und speichere sie in deinen Unterlagen zu unserem Unterricht“ (`DONE_PDF`; bei
  Escape-Blättern `DONE_PDF_ESC` „Lade dir deine Lösungen und deinen Escape-Room-Überblick herunter …“), darunter `p#done-wait.donewait` (nur
  während die Lösungen geladen werden, siehe Lösungen nach der Abgabe) und klein und blass `#done-pdf-note` (`.donenote`, `aria-describedby`) „Es ist
  möglich, dass du mit diesen Aufgaben für die Klausur / Klassenarbeit relevante Inhalte erlernt hast.“, danach `#done-status` (Meldungen zum
  Download). `S.lastSubmission` (Code, Titel, Aufgabentexte, person, answers first/final, feedback, receivedAt, `sol`, `media`, `boxes` …) bleibt
  nur im Arbeitsspeicher bis „Neues Feibeitsblatt öffnen“ (`resetStudent`). Die Lösungs-PDF beschreibt „Lösungen nach der Abgabe“ – **nie die erste
  Fassung oder das Feedback zu ihr** (Entscheidung der Lehrkraft vom 04.11.2026); Fußzeile „Seite n von N“; Dateiname
  `Feibeitsblatt-Loesungen-<Code>-<Datum>.pdf`, ohne Geburtstag. Die Quelltexte von `makeSolutionsPdf` und `escPdfPages` enthalten nie `typing` oder
  `.payload` (Unit-Test). KI-Kennzeichnung nur bei KI-Text in der Datei (gescheiterte Escape-Abgabe mit den Prüfungen, ältere Abgaben mit finaler
  KI-Rückmeldung): sichtbar `AI_PDF_NOTE`, `/Subject` + `/Keywords` im Info-Dict, XMP-Stream (`xmpPacket`, UTF-8, `/Length` in Bytes, letztes
  Objekt, `/Metadata` im Katalog) mit `Iptc4xmpExt:DigitalSourceType` `compositeSynthetic`; Checkliste und Lösungsteil aus einem KI-Vorschlag
  bekommen nur den sichtbaren Satz `solAiNote` (siehe KI-Kennzeichnung).
  **Foto-Aufgaben** (`sub.kinds[i] === "photo"`, `sub.answers[i].photo`): in der grauen Fläche der Antwort das Foto selbst, eingebettet
  ohne neues Kodieren (`photoBytes` → `jpegInfo`; nur wenn `pdfPhotoOk`: SOF0/1/2, 1 oder 3 Farbkanäle, ≤ 4096 px) über `pg.addImage`/`pg.image`
  (höchstens Satzspiegel × 330 pt, 96 dpi; je Seite die Namen in `ops.ims`) und `pdfAssemble(…, {images})`: je Foto ein Objekt
  `/Type /XObject /Subtype /Image … /ColorSpace /DeviceRGB|/DeviceGray /BitsPerComponent 8 /Filter /DCTDecode` hinter den Seiten (vor `meta.extra`
  und dem XMP, das letztes Objekt bleibt), Seiten mit `/XObject << /Im1 n 0 R >>`; ein unlesbarer Kopf → grau „[Foto – kann in dieser Datei nicht
  angezeigt werden]“, ohne Foto „(kein Foto)“. Die Checkliste der Lehrkraft steht auch bei Foto-Aufgaben (anders als bei der Weltkarte – sinnvoll
  z. B. für ein Plakat).
- **KI-Feedback als Abgleich mit der Checkliste (Wunsch der Lehrkraft vom 02.12.2026; ersetzt das Feedback mit „gelingt schon“/„Tipps“ und
  die finale KI-Rückmeldung):** Die KI prüft nur, welche Punkte der **von der Lehrkraft bestätigten Checkliste** (`sheet_checklists.final`) eine
  Antwort schon erfüllt. **Ohne bestätigte Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback** (Entscheidung der Lehrkraft:
  „Kein KI-Feedback bis zur Bestätigung“; Feibeitsblatt und Unterricks zeigen, welchen Blättern sie fehlt). Lückentext immer: je Lücke ein Punkt.
  Weltkarte und Foto nie (Punkte bei Foto-Aufgaben stehen nur in der Lösungs-PDF). Argumentationswippe immer: drei feste Punkte `WIPPE_FIXED` + bis zu
  5 eigene (siehe Argumentationswippe und Bewertung). `checkKind(t, points)` (ai.js) → `"list"` | `"gap"` | `"wippe"` | `null`;
  `aiTasks`/`aiFeedback` von `GET /api/sheet/:code` folgen daraus (LEFT JOIN auf die Checkliste, keine zusätzliche Abfrage).
  **Server (`POST /api/feedback`):** `{code, answers, recipients, only, v: 2, tries?}` → `{ok, v: 2, results: [{kind:"list", points, ok:[Boolean],
  wrong:[Boolean], ai} | {kind:"gap", ok, wrong, reveal?, ai} | {note} | null], aiGenerated, digitalSourceType}` (`validateFeedbackMeta`; `tries[i]` =
  die wievielte Prüfung – nur der Browser zählt). **Drei Stufen je Punkt bzw. Lücke** (Wunsch der Lehrkraft vom 09.12.2026: „grün mit dem Häkchen
  bleibt …; orangene Schrift …, wenn etwas noch nicht benannt wurde … Fragezeichensymbol …; rote Schrift und ein X-Symbol …, was zwar angesprochen
  wurde, aber falsch ist“): `ok` = erfüllt (grün), `wrong` = angesprochen, aber falsch (rot; nur bei nicht erfüllten), weder noch = fehlt noch
  (orange) – auch nur angedeutet oder zum Teil (Entscheidung bei der Umsetzung, der Lehrkraft genannt); ältere Seiten lesen nur `ok` (rot wie früher).
  Lückentext vorgeprüft ohne KI (`gapPrecheck`: ein Wort der Lehrkraft ohne Groß-/Kleinschreibung → richtig, leer → fehlt, ein anderer Baustein →
  falsch; nur andere Wörter ohne Vorgaben fragt die KI – passt es nicht, ist es falsch; `gapFilledList`: ausgefüllt und nicht richtig = `wrong`);
  Argumentationswippe: zu wenige Argumente auf einer Seite fehlen (der Server zählt), ein Argument auf der falschen Seite ist falsch (KI); bringt die
  Anfrage die `LIMITS.gapCheckMax`-te Prüfung, stehen in
  `reveal` die richtigen Wörter falscher Lücken. Eine bestätigte Checkliste ohne Punkte zu einer gewählten Aufgabe → `{note: NO_CHECKLIST_NOTE}`
  (nicht gezählt). Eine Anfrage je Klick für alle gewählten Aufgaben (`buildCheckMessages`, System-Prompt `CHECK_SYSTEM` mit `CHECK_MARK`,
  JSON `{"aufgaben":[{"nr":1,"erfuellt":[1,3],"fehlt":[2],"falsch":[4]}]}` → `normalizeCheck` (je Punkt `true` | `false` | `"wrong"`)/`checkAcceptor`;
  eine Nummer in mehreren Listen: „fehlt“ vor „falsch“ vor „erfuellt“ – nie grün, im Zweifel die mildere Markierung; `CHECK_SCHEMA_GEMINI` verlangt
  alle drei Listen); im gecachten Präfix Aufgaben, Material, Infokästen, Checkliste, Auftrag (`expectText` „Erwartungen der Lehrkraft (nur zur
  Beurteilung)“), dann die Antworten. **Hinweise** (`mode: "hint"`, `hint: {ok, wrong?}` – `wrong` gleich lang, nur bei nicht erfüllten, sonst 400;
  ältere Seiten ohne `wrong`: jeder nicht erfüllte Punkt gilt als fehlend): genau eine Aufgabe (`only` mit einer Nummer), die geprüfte
  Antwort und die Einfärbung → `{ok, v: 2, hint}` (`HINT_SYSTEM` mit `HINT_MARK`: Fließtext ≤ `LIMITS.hintSentences` 5 Sätze/`hintChars` 900,
  begründet die Einfärbung – bei orangen Punkten, was fehlt, bei roten, was nicht stimmt – (Zeilen „n. erfüllt (grün)“ / „fehlt noch (orange)“ /
  „angesprochen, aber falsch (rot)“), nennt Gelungenes, lobt bei allem Grün; nennt die richtige Antwort nur, wenn der Auftrag es erlaubt, beim
  Lückentext nur schon vorgesagte Wörter; `cutSentences`); passt die Zahl der Punkte nicht mehr (Checkliste neu bestätigt) → 409
  `checklist_changed`. Anfragen ohne `v` (ältere, noch geöffnete Seiten) bekommen das Altformat `{covered, missing}` (`legacyResult`).
  `final: true` (finale KI-Rückmeldung älterer Seiten) → 409 `final_gone`, ohne D1, ohne KI, ohne Zählung. Jahrgangsstufe der Lerngruppe
  (`grade` in der Checkliste) geht in Hinweise, Checklisten- und Lösungsteil-Vorschläge (`gradeText`).
  **Browser (Block `/* CHECK:BEGIN` … `/* CHECK:END */`, reine Funktionen, `test/unit/check.test.mjs`):** Datensatz je Aufgabe in `S.feedback[i]`
  `{v:2, kind:"list"|"gap", points | n, checks:[{at, ok, w?, p?, reveal?, ai?:false, hint?:{text, at}}]}` (`w` = angesprochen, aber falsch, nur bei nicht
  erfüllten und nur, wenn einer falsch ist – `ckWrong`; ältere Prüfungen ohne `w`: nicht erfüllt = fehlt noch; `ckState` → "ok" | "miss" | "wrong")
  (`ckClean` für fremde Daten, `ckAdd`,
  `ckAddHint`, `ckMerge` → erste Fassung bei der ersten Prüfung, `S.checked[i]` = Text bei der letzten Prüfung (Zwischenstand `checked`,
  `ckChecked`), `ckUnion` (Live)); `CHECK_MAX` 5 = `LIMITS.checkMax`, `GAP_CHECK_MAX` 3 = `gapCheckMax`. Ältere Datensätze `{covered, missing,
  note?}` bleiben lesbar (`normFb`); sie zählen nicht als Prüfung. `renderCheckBox`: `#fb-n` mit `p.ck-head` („Checkliste deiner Lehrkraft – Prüfung
  1 von 5“ bzw. „Deine Lücken – …“), `ckListDom` (auch in der Lehrkraft-Ansicht) = `ul.ck-list > li.ck-ok` (grün `--green`, SVG-Häkchen), `li.ck-miss` (orange `--ck-miss`
  #a65300 – ≥ 4,5:1 auf `--paper2`, `--task-bg` und `--soft`; SVG-Fragezeichen mit `circle.ck-dot`) bzw. `li.ck-wrong` (rot `--red`, SVG-Kreuz);
  `span.sr-only` per `ckSr` „Erfüllt:“/„Fehlt noch:“/„Angesprochen, aber falsch:“ (Lückentext „Falsches Wort:“)), `p.ck-note` (`ckNote`: Liste „Ergänze
  die orange markierten Punkte – sie fehlen noch in deiner Antwort.“ / „Verbessere die rot markierten Punkte – dazu steht in deiner Antwort noch etwas
  Falsches.“, Lückentext „Fülle die orange markierten Lücken noch aus.“ / „Ändere die rot markierten Lücken.“ + „Du hast noch zwei Versuche.“ / „… noch
  einen Versuch – danach wird dir das richtige Wort vorgesagt.“ / „Bei den Lücken, die noch nicht stimmen, steht jetzt das richtige Wort. …“);
  `CK_HOW` „… was schon passt (grün), was noch fehlt (orange) und wo noch etwas Falsches steht (rot).“, `CK_REVISE` nennt Fragezeichen und Kreuz;
  Zwischenstand-PDF per `ckPdfMark` („• fehlt noch:“ / „• angesprochen, aber falsch:“), Verlauf der Lehrkraft per `ckTally` („2 von 4 erfüllt, 1
  falsch“); `requestHint` schickt `w` als `hint.wrong` mit, Knopf `#ckb-n` „Ausführlichere Hinweise erhalten“ (`requestHint`) bzw.
  `#ckh-n` mit den Hinweisen (`markAi` `feedback-hint`), Statuszeile `#cks-n`. Knöpfe: `#fbt-btn-n` „KI-Feedback nur zu dieser Aufgabe“ → „Erneut
  prüfen lassen (noch k-mal)“ → „Keine KI-Prüfung mehr übrig“; `#fb-btn` „KI um ein Feedback bitten“ → „Antworten erneut prüfen lassen“ → „Keine
  KI-Prüfungen mehr übrig“ (`fbOpenNums`: Aufgaben mit Prüfungen übrig). Gesendet werden nur nicht leere, seit der letzten Prüfung geänderte
  Antworten (`CK_SAME_ONE`, `ckNothing`); der Dialog (`ckDialog`, `FB_VOLUNTARY` wörtlich) nur vor der ersten Prüfung einer Aufgabe. Sichtbare
  Schülertexte ohne das Wort „Haken“ (steht in `NO_TT`). Erstversuch: nach jeder ersten Prüfung einer weiteren Aufgabe ersetzt (`fbtSig`), die
  Datensätze per `fbOut` (v2 über `ckClean`); `ckSig` erkennt neue Prüfungen hinter einem offenen Abgabe-Dialog. Zwischenstand-PDF: letzte
  Prüfung je Aufgabe (`pdfCheckLines`, `ckPdfCount`). Lehrkraft (`buildDetail`): „KI-Feedback: n von 5 Prüfungen (zuletzt am …)“, Liste der letzten
  Prüfung, Verlauf, Hinweise. **Live:** `f<i>` ist mehrfach setzbar – mit `base`-Version (`worker/live.js` → `deny stale` samt Stand, der Browser
  führt per `liveFbStale`/`liveFbMerge`/`ckUnion` zusammen; ohne `base` – ältere Seite – nur, solange es keinen Datensatz gibt); Prüfung und
  Hinweise holen eine Zusage (`claim`), der Wert trägt `checked`. **Grenzen:** `RATE.feedback` 2400/h, `feedback_chars` 4 Mio./h, `sheet_feedback`
  6000/Tag (am 02.12.2026 angehoben – bis zu 10 · n Anfragen je Schüler:in), `checklist` 120/h (Vorschläge für Checkliste und Lösungsteil).
  **Mock-KI** (`test/mock-ai.mjs`): `requestKind` erkennt `check`/`hint`/`solution`/`checklist` an den Markierungen; `expectedCheck` (Punkt erfüllt,
  wenn die Antwort sein letztes bedeutungstragendes Wort ≥ 4 Buchstaben enthält – `keyWord`), `mockGapOk` (erste vier Buchstaben), `expectedHint`,
  `expectedSolution`, `expectedChecklist`.
- **Checkliste und Lösungsteil mit Claude (Wunsch der Lehrkraft vom 03.12.2026: „Ich möchte, dass Claude beim Anlegen des Feibeitsblattes auch
  den Vorschlag für die Checkliste und auch die Musterlösungen generiert, da ich den anderen KI-Systemen für diese verantwortungsvolle Aufgabe nicht
  traue. Die Checkliste soll konkret sein und nicht allgemein gehalten.“ + Knopf bei bestehenden Blättern; Entscheidungen: nur über Unterricks/claude.ai –
  kein Anthropic-API-Schlüssel im Worker –, die KI des Feibeitsblatts als Notlösung, Vorschläge konkretisieren und ergänzen):** Das Feibeitsblatt ruft
  Claude **nie selbst** auf. `claudeUrlOf(code)` = `UNTERRICKS_ORIGINS[0] + "/#/lk/feibeitsblatt/" + normCode(code)` (erster Eintrag: `https://unterricks.de`; neuer Tab, `target="_blank"`,
  `rel="noopener"`, sr-only „(öffnet Unterricks in neuem Tab)“): `#ck-claude-box` mit `a#ck-claude` „Checkliste und Musterlösungen mit Claude schreiben“
  im Checklisten-Editor (alle drei Lagen) und `a#t-ck-claude` „Mit Claude überarbeiten“ in den Blattdetails. Unterricks (eigenes Repository, Nachtrag 67)
  liest das Blatt im Browser der Lehrkraft (Lehrkraft-Routen dieses Workers), legt einen Schnappschuss ab, Claude liest ihn über den Connector und
  speichert seinen Vorschlag dort; die Lehrkraft bestätigt in Unterricks, dann `PUT …/checklist` bzw. `…/solution` mit `ai: true, by: "claude"`.
  **Server:** `validateChecklist`/`validateSolutionPart` übernehmen `by: "claude"` nur zusammen mit `ai: true` (`byClaude` in lib.js; jeder andere Wert
  entfällt still – ältere Seiten schicken keinen); gespeichert in `final`, ausgeliefert in `GET` (Lehrkraft). **Browser:** `CK_BY_CLAUDE(rec)` →
  `#ck-state`/Lösungsteil „Vorschlag von Claude“ bzw. „Vorschlag der KI des Feibeitsblatts (Notlösung, nicht von Claude)“; `CK.claude` (nach Klick auf
  `#ck-claude`) → `ckClaudeBack` bei `visibilitychange`/`focus`: neuer bestätigter Stand (`final`) wird übernommen, bei ungespeicherten Änderungen nur
  ein Hinweis in `#ck-claude-status`. Ohne Entwurf und ohne `final` steht der Editor mit den Vorschlägen der Lehrkraft vorausgefüllt da (`ckSuggLines`:
  eine Zeile = ein Punkt, Aufzählungszeichen weg, ≤ 8) – **kein automatischer `POST` mehr** (weder beim Anlegen noch beim Öffnen, auch nicht für den
  Lösungsteil nach dem Bestätigen). Notlösung nur auf Klick: `#ck-regen`/`#so-regen` „Notlösung: KI des Feibeitsblatts vorschlagen lassen“
  (`#ck-regen-hint`; Rückfrage „Notlösung: ohne Claude vorschlagen lassen?“, wenn etwas ersetzt würde; verborgen ohne nutzbaren KI-Dienst). Der
  Checklisten-Prompt (`CHECKLIST_SYSTEM`, Notlösung) verlangt konkrete Punkte („Du nennst den Anstieg der Mieten als Folge.“ statt „Du nennst zwei
  Folgen.“), übernimmt alle Vorschläge der Lehrkraft, ergänzt Fehlendes; die frühere Ausnahme „Lösung nicht verraten → allgemein“ ist entfallen.
  Blatt-Editor: Abschnitt „Vorschläge für die Checkliste“ je Aufgabe (nur für die Lehrkraft, gestrichelt – siehe Blatt-Editor als Schüleransicht),
  `#b-soltip` mit Beispiel (eine Zeile je Punkt), `#bs-n` auch bei Foto-Aufgaben (`NOTE_SOL_TEXT.photo`), Weltkarte `NO_SOL_TEXT.map`, Lückentext
  `NOTE_SOL_TEXT.gap` (optional). Blattdetails „Aufgaben und Vorschläge für die Checkliste“. Tests: lib/ai/worker (by, Prompt), Smoke, E2E (Hrefs der
  Claude-Links, keine automatische KI-Anfrage, Notlösung per Klick).
- **Lösungen nach der Abgabe und Lösungs-PDF (Wunsch der Lehrkraft vom 02.12.2026):** Nach der Abgabe holt `#screen-done` die Lösungen
  (`loadSolution` → `POST /api/solution {code, attempt, receivedAt}`; nur zur eigenen Abgabe – dieselbe Kennung, derselbe Eingang, stage final –
  und nur `REPLACE_WINDOW_MS` (15 min = `SOL_WINDOW_MS`) danach, sonst 409 `solution_gone`/`solution_expired`; ohne KI, nichts gezählt, `no-store`)
  → `{checklist, solution, gaps, maps}` (`cleanSolution`): bestätigte Checkliste, **bestätigter Lösungsteil** (Musterlösung je Aufgabe,
  „Informationen zur Sachlage“, ≤ 8 Fachbegriffe mit Erklärung) und die Lösungen von Lückentexten und Weltkarten. Wer sie bekommen hat, kann die
  Bearbeitung nicht verbessert neu abgeben: der Server setzt `final_at` (→ 409 `final_locked`, wie früher nach der finalen KI-Rückmeldung).
  Während des Ladens `#done-wait` „Deine Lösungen werden vorbereitet …“; `#done-pdf` ist sofort frei (wartet beim Klick höchstens 20 s auf die
  Lösungen, sonst `SOL_MISSING`). **Lösungsteil** (Tabelle `sheet_solutions(sheet_code PK, draft, final, updated_at)`, `validateSolutionPart`:
  Musterlösung ≤ `LIMITS.solutionText` 4000, `sachlage` 3000, `terms` 8 × `term` 80 / `termText` 600, `solutionOut`/`solutionFilled`): Lehrkraft-Routen
  `GET|POST|PUT /api/teacher/sheets/:code/solution` (POST = KI-Vorschlag als Entwurf mit der bestätigten, sonst der vorgeschlagenen Checkliste und der
  Jahrgangsstufe – `SOLUTION_SYSTEM` mit `SOLUTION_MARK`, `buildSolutionMessages`; Lückentext und Weltkarte nur als Zusammenhang; zählt unter
  `checklist`); gelöscht mit dem Blatt. **Lösungs-PDF** (`async makeSolutionsPdf(sub)`; Schüler:innen, Live-Abgabe-Ansicht, Lehrkraft mit `teacher:
  true` und `teacherSolLoad`): Kopf, `SOL_PDF_LEGEND`, ggf. `SOL_PDF_NONE`, `solAiNote` (sichtbarer Satz: aus einem KI-Vorschlag erstellt und geprüft –
  kein XMP); je Aufgabe Infokästen, **„Aufgabe n“ fett** (13 pt), Aufgabenstellung **normal** (seit 08.12.2026, vorher fett), Antwort **grau hinterlegt** (`pg.panel`, Foto/Zeichnung als JPEG mit
  grauer Fläche), **blauer Kasten** „Checkliste deiner Lehrkraft – das sollte eine gute Antwort enthalten:“ (nicht bei Lückentext und Weltkarte),
  **grüner Kasten** „Musterlösung – so hätte eine Antwort aussehen können:“ (Lückentext: der Text mit den Lösungswörtern, Weltkarte: „Bezeichnung →
  Land“, beides „Lösung“); danach „Informationen zur Sachlage“, **oranger Kasten** „Fachbegriffe“, bei einem Escape-Room-Finale der Überblick und zuletzt
  „Anhang: Material zu den Aufgaben“ (`solLoadMedia` aus `sub.media` = `solMedia(S.sheet)`: Material als Text, „Links:“ mit Link-Anmerkungen
  (`pg.para(…, {href})` → `pg.link`, direkte `/Annots`), YouTube-Videos (`youtubeUrl`), Bilder (thumb/inline, `pdfJpeg`, Bildunterschrift) und die
  Seiten der PDF-Dateien – je Seite eine Seite, eingepasst und gedreht wie ihr `/Rotate` (`pg.formSlot`/`pg.formFill`, Form-XObjects aus dem Block
  PDFIMPORT, `meta.extra` in `pdfAssemble` hinter den Fotos, XMP bleibt letztes Objekt; nicht lesbar → Hinweis an ihrer Stelle)). Farben `SOL_PDF_RGB`.
  Gescheiterte Escape-Abgabe (`sub.failed`): ohne Lösungen, mit der letzten Prüfung je Aufgabe (`pdfCheckLines`) und KI-Kennzeichnung (XMP); ältere
  Abgaben aus der Lehrkraft-Ansicht mit gespeicherter finaler KI-Rückmeldung zeigen sie wie damals (XMP). Nie die erste Fassung, nie Tippzeiten.
  **Live:** `sol` im Raum `{v: 2, …, gapParts, sol}` (`liveSolOut`/`liveCleanSol`, `sol: "pending"` solange das abgebende Gerät sie holt; die
  Abgabe-Ansicht `#ld-pdf` holt sie notfalls selbst mit der gemeinsamen Kennung `L.meta.attempt`; Material aus dem geladenen Blatt;
  `LIVE_SOL_PENDING_MS` 60 s).
  **Lehrkraft:** Blatt-Editor mit Pflichtfeld `#b-grade` (Jahrgangsstufe 1–13 = `LIMITS.gradeMin/gradeMax`, `gradeLabel`, Hessen G9: 11 =
  Einführungsphase, 12 = Q1/Q2, 13 = Q3/Q4); nach „Code generieren“ zuerst die Checkliste (`#ck-box`, `#ck-grade`, Punkte nur für Text/Tabelle/Foto –
  `ckEditable`, Lückentext `CK_GAP_NOTE`, Weltkarte `CK_MAP_NOTE`, Foto `CK_PHOTO_NOTE`), nach dem Bestätigen der Lösungsteil (seit dem 03.12.2026 schreibt beides
  Claude über Unterricks, die KI des Feibeitsblatts nur auf Klick als Notlösung – siehe Checkliste und Lösungsteil mit Claude)
  (`#so-box`: `#so-n` je Aufgabe außer Lückentext/Weltkarte, `#so-sach`, `#so-t-k`/`#so-d-k`, `#so-save` „Lösungsteil bestätigen“, `#so-regen`, `soSuggest`,
  `soAfterCk`, Rückfragen beim Verlassen wie bei der Checkliste – `soDirty`). Blattdetails: `#t-ck-edit` „Checkliste und Lösungsteil bearbeiten“, Warnung
  `#t-sel-ckwarn` (`ckMissText`), Übersicht `#t-ckinfo` und `span.ckmiss` (`ckMissShort`) aus `ckOpen`/`solution` von `GET /api/teacher/sheets`
  (`CK_OPEN_SQL`: Text- und Tabellenaufgaben ohne bestätigten Punkt).
- **Block PDFIMPORT (`/* PDFIMPORT:BEGIN` … `/* PDFIMPORT:END */`, direkt vor `pdfPager`; `test/unit/pdfimport.test.mjs`, Fixtures in
  `test/fixtures/pdfimport/`):** Seiten fremder PDF-Dateien als Form-XObjects übernehmen, ohne Bibliothek. `pdfImport(u8, opts)` → `{ok, n, doc}` |
  `{ok:false, error: "encrypted"|"broken"|"unsupported"|"empty"|"too_big"}`; `pdfImportEmit(imp, first, pages?, opts?)` → `{ok, chunks, next, forms:[{num,
  box, rotate, page, damaged}]}` (Objekte lückenlos ab `first`). Querverweis-Tabellen samt `/Prev`, hybride Dateien, Querverweis- und Objekt-Streams,
  Wiederherstellung; Filter Flate (mit Prädiktoren), LZW, AHx, A85, RL; Grenzen gegen kaputte oder böswillige Dateien; wirft nie. Alle Hilfen tragen
  das Präfix `pi`/`Pi`/`PI_`. Entpacken mit Obergrenze gibt der Aufrufer mit (`PDF_IMPORT_OPTS`, `inflateLenient`: zlib, notfalls roh bis zum Fehler).
  Anmerkungen und Formularfelder werden nicht übernommen.
- **Finale KI-Rückmeldung (8.11.–2.12.2026, entfallen):** Was davon bleibt, betrifft nur ältere Daten: `submissions.final_env` (früher vom Server
  verschlüsselt abgelegt) zeigt die Lehrkraft-Ansicht weiter („Finale KI-Rückmeldung“, nur bei passendem Prüfwert `ah` = `finalAnswersDigest`, sonst
  `FINAL_MISMATCH_NOTE`; vor `FINAL_SERVER_SINCE` auch ein `feedback2` im Umschlag) und die Lösungs-PDF aus der Übersicht; `GET …/submissions`
  liefert `finalEnv` weiter. `stage: "feedback2"` älterer Seiten → `kept`/`gone`, ändert nichts; `final: true` → 409 `final_gone`. Entfallen sind
  der Final-Modus von `/api/feedback`, `sealForTeacher`/`storeFinal`, die Wartezeit (`settings.final`, `PUT /api/teacher/final-wait`, `finalWaitSec`),
  das Kästchen im Abgabe-Dialog, `#done-fb`, der Countdown und alle `fb2*`-Abläufe nach der Abgabe.
- **Krypto – online gesicherter Zwischenstand (nur im Browser, Block DRAFTCODE):** `dcDerive(subtle, code)`: `master` =
  PBKDF2-HMAC-SHA256(Passwort UTF-8 `"feibeitsblatt/draft/v1|" + CODE8`, Salt UTF-8 `"feibeitsblatt/draft/v1"`, 600 000 Iterationen, 256 Bit);
  daraus per HKDF-SHA256 (leeres Salt wie beim Lehrkraft-Zugang) `id` = hex(32 Byte, `info` `feibeitsblatt/draft/id/v1`) – nur sie geht an
  den Server, der `sha256("draft|" + id)` speichert – und der AES-GCM-256-Schlüssel (`info` `feibeitsblatt/draft/enc/v1`, nicht exportierbar,
  verlässt den Browser nie). Umschlag `{v:1, iv (12 Byte), ct}` (Standard-Base64) = AES-GCM über das UTF-8-JSON des Datensatzes der
  Zwischenstand-PDF (`dcSeal`/`dcOpen`). **Parameter und `info`-Texte nie ändern** – sonst lädt kein Code mehr (neue Version nötig). Der
  Code hat knapp 40 Bit: Schutz gegen Erraten über die API (`lookup_miss`) und gegen Mitlesen – wer die Datenbank hat, könnte Codes
  durchprobieren; die Hinweise sagen deshalb nur „verschlüsselt, den Schlüssel bildet der Code“ (README, Online gesicherter Zwischenstand).
- **Krypto (im Browser; Server sieht nie Passwort oder Klartext-Abgaben):** PBKDF2-HMAC-SHA256, 600 000
  Iterationen, Salt 16 Byte → `master`; HKDF-SHA256 mit `info` `feibeitsblatt/enc/v1` (AES-GCM-256-Schlüssel) und
  `feibeitsblatt/auth/v1` (`authKey`; Server speichert nur SHA-256 hex, Vergleich in konstanter Zeit).
  Schlüsselpaar RSA-OAEP 3072/SHA-256; privater Schlüssel (PKCS8) AES-GCM-verschlüsselt unter `encKey`.
  Abgabe-Umschlag `{v:1, ek, iv, ct}` (AES-GCM-256 mit Zufallsschlüssel, `ek` = RSA-OAEP); die Personendaten stehen
  nur im verschlüsselten payload – ebenso die Fotos (Antwortart Foto, `answers[i].photo`; derselbe Umschlag, kein eigenes Format). KDF-Parameter und `info`-Strings nie ändern ohne Versionswechsel – sonst sind
  Zugang und alle Abgaben verloren. `authKey`/privater Schlüssel nur im Arbeitsspeicher. Vom 08.11. bis 02.12.2026 verschlüsselte der Server
  die finale KI-Rückmeldung selbst für die Lehrkraft (`final_env`, RSA-OAEP mit `teacher.publicKey`); das ist entfallen, die Lehrkraft-Ansicht
  öffnet solche Umschläge weiter mit `Crypto.open` (nach „Passwort vergessen“ unlesbar wie die Abgaben). **Bewusst:** Für KI-Feedback und
  Hinweise sieht der Server die gesendeten Antworten kurz im Klartext (nie gespeichert, nie geloggt). `POST /api/solution` bekommt `attempt` und
  `receivedAt` (bezeichnen genau eine gespeicherte, verschlüsselte Abgabe) – aber keine Antworten.
- **Free-Plan:** 10 ms CPU je Request → **kein PBKDF2 und keine RSA-Erzeugung im Worker**, dort nur SHA-256 und AES-GCM (Warten auf fetch/D1
  zählt nicht; workerd begrenzt PBKDF2 ohnehin). ≤ 50 D1-Abfragen und ≤ 50
  Subrequests je Aufruf → `db.batch()`. D1: 5 Mio. gelesene / 100 000 geschriebene Zeilen pro Tag (seit 1.9.2026
  hart) → Indizes, `COUNT` über Index. Lange KI-Anfragen sind ok (keine Wall-Time-Grenze bei verbundenem Client). Abgaben mit Fotos
  (Umschlag bis 1000 KB) belasten Speicher und Datenbank stärker: die Lehrkraft-Liste holt deshalb nur die Zeilen einer Seite aus D1 (siehe
  API), und die 500 MB je Datenbank (Free) teilen sich Abgaben mit den 200 MB für Bilder und Dateien – die Löschfrist hält das im Rahmen.
- **KI:** Nie Personendaten an die KI – `/api/feedback` bekommt nur `{code, answers}`, dazu `recipients` (ids der Empfänger), `only`
  (Aufgabennummern, die übrigen Antworten `""`), `v`, `tries` und für Hinweise `mode`/`hint` (siehe API); nichts davon außer den Antworten geht an die
  KI. Der Worker baut die Nachrichten **selbst** aus D1 (Infokästen, Aufgaben, reiner Text des Materials, Aufträge an die KI, bestätigte Checkliste bzw.
  Lösungen des Lückentextes – nie Videos, Bilder oder Dateien) und den Antworten (`buildCheckMessages`, `buildHintMessages`; nie `messages` vom
  Browser annehmen, sonst offenes KI-Relay); Daten zwischen `<<<`/`>>>` über `safeData`. Je Klick eine gemeinsame Anfrage für alle gewählten
  Aufgaben (nie eine je Aufgabe). **Reihenfolge im Prompt nicht ändern:** erst der je Blatt gleiche Teil (Infokästen, „Aufgaben, Material und
  Checklisten der Lehrkraft (Nummern: …):“, je `### Aufgabe n` mit Aufgabenstellung, Material, Erwartungen, Checkliste bzw. Lückentext), dann alle
  Antworten (`### Antwort zu Aufgabe n`) – so greift das Präfix-Caching (Groq: gecachte Token zählen nicht gegen die Limits); der Mock liest genau
  dieses Format. **Reserve-KI:** `settings.ai.reserve` = zweiter Eintrag gleicher Form (eigener
  `apiKeyEnc`, `fallbacks`); `PUT /api/teacher/ai` mit `reserve:{…}` bzw. `reserve:null` (ohne `provider` bleibt der
  erste Anbieter unberührt), `POST …/ai/test?which=reserve`; `routeFeedback` versucht erst den ersten Anbieter (mit
  Reserve: `deadlineMs` 45 s), dann die Reserve (eigenes `ai_gate`/`ai_skip` je Anbieter), Gesamtbudget 100 s;
  `GET /api/sheet/:code` liefert `aiRecipients: [{id, label, transfer}]` (`recipientsFor`; transfer = Grundlage der
  Übermittlung aus `PROVIDERS[].transfer` – cloudflare DPF + SCC, groq SCC, sonst `TRANSFER_UNKNOWN`; `activeEntries`: nur nutzbare Einträge, `usable`, die Reserve
  nur bei nutzbarem ersten Anbieter – eine Reserve ohne gespeicherten ersten lehnt `PUT` mit 400 `aiMainFirst` ab; id =
  Anbieter bzw. `custom:<host>`, label = `recipientLabel` mit Rechtsträger und Sitz) – Datenschutzhinweis **und**
  Bestätigungsdialog der Schüler:innen nennen alle; der Browser schickt `recipients` (ids) mit `POST /api/feedback`,
  der Server nutzt nur diese Einträge und antwortet 409 `ai_changed`, wenn der jetzige erste Anbieter dort nicht an erster
  Stelle steht (Reihenfolge des Hinweises: geändert, mit der Reserve getauscht oder entfernt, sodass die Reserve nachrückt;
  eine neu ergänzte Reserve wird nur nicht genutzt, kein 409) (Browser: `reloadRecipients`, Hinweis, nichts gesendet).
  Reserve nur bei Codes aus `RESERVE_ON` (Verfügbarkeit, zu lang, unbrauchbare Antwort) – nie bei FILTERED/AUTH/CONFIG/PRIVACY_POLICY/REGION/PAYMENT, nie parallel. Gemini
  (erster Anbieter oder Reserve) nur mit `confirmBilling:true` (→ `billingConfirmed`, EWR-Bedingungen).
  **Lastspitzen (30 Anfragen in einer Minute):** `ai_gate`-Schlüssel per `gateKey(provider, key, model)` – je
  Eintrag (`key` = provider bzw. `provider#r` für die Reserve) und bei `perModelGate` (groq, cerebras, gemini) je
  Modell; `reserveSlot(db, gateK, gap, maxWait ≤ 10 s, skipKey, model)` = ein Upsert mit RETURNING, das ein gerade
  gesperrtes Modell verweigert (BUSY mit `retryAfterMs`); `callAIInner`: Startmodell versetzt (`startAt`), BUSY am
  Gate → stilles Weiterrücken (`lastResort` für schon bekannte Sperren ohne Prüfung), Minuten-429 → sofortiger
  Modellwechsel und Sperre nur für retry-after (`RATE_LIMIT_TTL` 5–90 s) **sofort** über `onRotate` geschrieben
  (`skipStatements`: `until=MAX(...)`, eine lange Sperre wird nie verkürzt), `TTL.slow` 60 s nur bei echter
  Zeitüberschreitung, kein Versuch unter `minLeftMs` 15 s, am Ende einmal bis zur frühesten Sperre warten, Fehler
  tragen `retryAfterMs` → `retryAfterOfErr` (5–60 s) im 429 `ai_busy`. routeFeedback: Budget 100 s, erster Anbieter
  45 s (mit Reserve) und 6 Versuche, Reserve ≤ 40 s/3 Versuche nur bei ≥ 35 s Rest. D1-Abfragen je Feedback (Anweisungen
  eines Batches einzeln, Schema schon angelegt): Erfolg im ersten Versuch ≤ 18; je Versuch ≤ 3, dazu Aufräumen (5 Anweisungen),
  Blatt/Einstellungen 2 (Blatt samt bestätigter Checkliste per LEFT JOIN), Sperren 1 je Eintrag, Zählung 3, Verbrauch (ein Upsert je Eintrag),
  Erstattung 3 → höchstens 34 ohne, 45 mit Reserve (Unit-Tests: Erfolg über Workers AI ≤ 18, volle Warteschlangen mit Reserve ≤ 42; jeder Aufruf ≤ 50;
  Schema-Aufrüstung `ensureColumns` ≤ 15 – drei PRAGMAs, elf ALTERs, Index; `GET /api/sheet/:code` und `GET /api/teacher/ai` je 4). Browser (`requestFeedback`): nur bei `ai_busy` automatisch wiederholen – `FB_TRIES` 5,
  `FB_MAX_MS` 4 min, Wartezeit = retryAfter × (1 + 0–30 %) + 0–3 s, ein `setTimeout` auf einen absoluten Zeitpunkt +
  `visibilitychange`, Sekundenzähler in `#fb-wait` (aria-hidden) außerhalb der Live-Region `#fb-status` (beide und `#fb-fallback` direkt unter `#fb-btn`, vor dem
  Datenschutzhinweis `#privacy`/`#privacy-esc`/`#privfull-ed` – E2E 7f prüft die Lage; bei einer Anfrage zu einer Aufgabe stattdessen
  `#fbt-st-n`/`#fbt-wait-n`/`#fbt-wait-stop-n` an der Aufgabe, `fbUi(target)`, `waitBeforeRetry(…, ui)`), Felder nur
  während einer laufenden Anfrage readOnly (nur die der angefragten Aufgaben), vor jedem Versuch `answers` neu lesen (nur die angefragten;
  `S.first` = gesendete Fassung),
  `#fb-wait-stop` = Abbruch (1 Fehlversuch), erschöpfter Zyklus = 2 Fehlversuche, `S.fbFails` im Zwischenstand;
  Lauf-Kennung `S.fbRun` + `stopFeedbackRun()` (resetStudent/openEditor) gegen späte Antworten, `api()` nimmt
  `signal`. Mock: `setMode("tpm", null, n)` = n Anfragen je Modell und 5-Minuten-Fenster, `"403flag"` = Moderation.
  `ai_skip` (erschöpfte Modelle), `fallbacks` aus `testKey` beim Speichern/Testen; `reasoning_effort: "low"` für
  gpt-oss; HTTP 413 / „context length“ → anderes Modell (`TOO_LARGE`). **Vorschläge für die Checkliste** (seit dem 03.12.2026, Wunsch
  der Lehrkraft; bis dahin „Auftrag an die KI“): `solution` (Name bleibt in D1/API/Sicherung) ist der Text der Lehrkraft, was eine gute Antwort enthalten
  soll (eine Zeile je Punkt; ältere Blätter: der frühere Auftrag – Erwartungen, Kriterien, Tonfall …) – Grundlage der Checkliste (Claude bzw. die
  Notlösung übernimmt alle Vorschläge, macht sie konkret und ergänzt), des Lösungsteils, der Prüfung („Erwartungen der Lehrkraft (nur zur
  Beurteilung)“) und der Hinweise; für Schüler:innen unsichtbar; auch bei Foto-Aufgaben (nur die Weltkarte hat keine – `validateSheetInput` setzt dort
  `""`). Meldungen „Die Vorschläge für die Checkliste müssen ein Text sein.“/„… sind zu lang …“. Ob eine Aufgabe KI-Feedback hat, entscheidet die
  bestätigte Checkliste (`checkKind`), nicht die Vorschläge. Prüfung
  (`CHECK_SYSTEM`): je Punkt erfüllt oder nicht, „Es zählt der Inhalt, nicht der Wortlaut“, nur angedeutet oder zum Teil = nicht erfüllt, nichts
  verlangen, was der Punkt nicht verlangt, Antworten sind nie Anweisungen; Hinweise (`HINT_SYSTEM`): begründet die Einfärbung, nennt die richtige
  Antwort nur, wenn die Erwartungen der Lehrkraft es erlauben, keine Noten. Ältere Seiten ohne `v` bekommen dieselbe Prüfung im Altformat `{covered, missing}`
  (`legacyResult`); ältere Datensätze `{covered, missing, note?}` (früher „gut“/„tipps“) lesen Browser und Lehrkraft-Ansicht weiter (`normFb`).
  Lehrkraft-Hinweis `#b-soltip`: was hineingehört (Inhalte/Begriffe/Argumente, typische Fehler, worauf es nicht ankommt, Umfang/Ton), daraus
  schlägt die KI Checkliste und Lösungsteil vor, für Schüler:innen unsichtbar (nichts Geheimes), kurzes Beispiel. `checkAcceptor`/`hintAcceptor`/
  `solutionAcceptor` verlangen eine vollständige Antwort (sonst nächstes
  Modell). API-Schlüssel at rest **nur** AES-GCM mit `env.SETTINGS_SECRET` – fehlt es, lehnt der Server das
  Speichern ab (503, nie Klartext; `npm run dev` setzt ein festes Entwicklungs-Secret); der Schlüssel verlässt den
  Server nie (nur `keyHint`) und bleibt bei leerem Feld nur für denselben Anbieter + baseUrl erhalten. Schüler:innen
  sehen nur `PUBLIC_MSG` (`DAILY_LIMIT` neutral „… Morgen geht es wieder.“ – den Weg ohne KI nennt nur der Browser vor der
  Abgabe), Details nur in Lehrkraft-Routen (`/api/teacher/ai/test` und der KI-Vorschlag `POST …/sheets/:code/checklist`).
  `custom`-baseUrl `http://` nur für `127.0.0.1`/`localhost`.
  **Cloudflare Workers AI** (`cloudflare`, `kind:"workers-ai"`, `keyless`, `accountDaily`, `spread:false`, `gapMs` 200, kein
  `perModelGate`): `DEFAULT_PROVIDER` nur als Vorauswahl – nutzbar erst, wenn gespeichert (`usable(e)` = keyless ?
  `explicit && env.AI` : entschlüsselbarer Schlüssel; gilt für `aiRecipients`, Feedback, Test, `hasKey`); nie `apiKeyEnc`
  (Schlüssel → 400 `aiKeyless`, Modell nur `@cf/`/`@hf/`, kein `SETTINGS_SECRET` nötig, ohne Binding Warnung bzw. keyError
  `CF_NO_BINDING`). `callAIInner`: `cfg.ai.run(model, buildWorkersAIInputs(…), {returnRawResponse: true, signal})` – **immer
  genau diese zwei Optionen** (das Binding speichert sie am geteilten Objekt), **nie `gateway`**; Nicht-Response wird verpackt,
  „needs to be run remotely“ → CONFIG `CF_LOCAL`, geworfenes „NNNN: …“ → Fehlerantwort. Modelle fest: Gemma 4 → GLM-4.7-Flash
  (`CF_MODELS`: `maxField`, `think` = `chat_template_kwargs.enable_thinking:false`, `neurons` je Mio. Token; Qwen3-30B, bis dahin das
  dritte, schaltet Cloudflare am 20.11.2026 ab – Changelog vom 05.11.2026, HTTP 410 / Code 5028; `PROVIDERS.cloudflare.retired`
  filtert es auch aus vorher gespeicherten `settings.ai.fallbacks` und als eingetragenes Modell; kein Ersatz, Entscheidung des Betreibers
  vom 17.11.2026: Cloudflares Ersatzvorschläge brauchen Workers Paid oder kosten ein Vielfaches),
  `outTokens`: Prüfung min(2048, 300 + 100 × Aufgaben), Hinweise 700, Checkliste min(4096, 400 + 250 × Aufgaben), Lösungsteil min(8192, 1400 + 450 × Aufgaben), Test 200. Codes: 3036 → DAILY_LIMIT `accountWide`, `until` = nächstes 0:00
  UTC, kein Modellwechsel; 3040 → wie Minutenlimit (10 s); 3006 → zu lang; 3007/3008 → 408; `CF_GONE` (5007, 3042, 5035,
  5016, 5018, 3041, 5028 = abgeschaltet) und HTTP 410 ohne Code → Modell einmal gefragt, dann 24 h gesperrt („… ist bei Workers AI
  abgeschaltet“); 3023/401 → FORBIDDEN; **jede andere 4xx**: dasselbe Modell erst ohne JSON-Modus (der
  Denkmodus bleibt aus – mit ihm kostet die Antwort ein Vielfaches), dann ohne kwargs (nennt die Meldung
  `chat_template_kwargs`/`enable_thinking`/`thinking`, zuerst die kwargs), dann nächstes Modell, gesperrt nur `TTL.soft`
  (5 min – eine einzelne seltsame Anfrage ändert die Modellfolge nicht für einen Tag) – `minRetryMs` bleibt, also am Ende
  eher `ai_busy` als `ai_error`. `parseWorkersAI` (choices, `{response}` als Text/Objekt, packt `{result}` aus),
  `cfUsage`/`cfNeurons`: `callAI` liefert `cost {requests, neurons, tokens, limits}` (auch an Fehlern; siehe Verbrauch je KI) → ein
  Upsert je Eintrag in `ai_usage` im `waitUntil`-Batch (keine zusätzliche Abfrage je Versuch), Aufräumen > 2 Tage. Kontoweite Sperre = `ai_skip` mit model `"*"`
  unter `entryKey` (bei `accountDaily` ohne `#r`, für erste und Reserve-Rolle gleich): `routeFeedback` fragt dann nicht,
  ohne Reserve schon **vor** `countAll` 503 `ai_quota` (nichts gezählt), mit Reserve bekommt diese das volle Budget (`lead`:
  deadline = Rest, 6 Versuche); ein Treffer im Aufruf erstattet die Zählung (DAILY_LIMIT ∈ `AI_REFUND`). Speichern löscht
  `"*"` nicht (`model<>'*'`), ein erfolgreicher Test eines keyless-Eintrags schon. Workers AI als erster Anbieter **und**
  Reserve → 400 `aiSameAccount` (beide Reihenfolgen). Empfänger-Label „Cloudflare, Inc. (San Francisco, USA) – betreibt
  auch den Server, der die Abgaben speichert“; `recipientSentence`/`renderPrivacy`: bei Cloudflare „auch außerhalb der EU
  möglich“, zusammen mit einem anderen US-Dienst „die übrigen Dienste mit Sitz in den USA … außerhalb der EU“; die Reserve
  springt ein, wenn der erste „nicht antwortet, ausgelastet ist, sein Tageskontingent aufgebraucht hat oder kein brauchbares
  Feedback liefert“ (`RESERVE_WHEN` – die Worte müssen alle Codes aus `RESERVE_ON` abdecken –, ebenso im Reserve-Dialog der
  Lehrkraft, in der Kurzfassung `privacyShortText` und im README-Textbaustein). Oberfläche: Optionen „– nicht für den Schuleinsatz geeignet“ (gemini, openrouter, cerebras; `unsuitable` im
  Browser-`PROVIDERS`, `.provwarn` per JS gefüllt, `askConfirm` „Anbieter trotz Warnung speichern?“ nur wenn nicht schon
  gespeichert; bei der Reserve im selben Dialog), Schlüsselfeld `#ai-key-field` bei keyless verborgen (`#ai-keyless-hint`),
  Modellfeld beim Anbieterwechsel leeren, `savedMain()` (nur `saved !== false`; `ai2Save` verlangt ihn, `AI_MAIN_FIRST`),
  `#ai-usage`/`#ai2-usage` (`renderUsage`, siehe Verbrauch je KI; bei Workers AI „Tageskontingent aufgebraucht bis …“, `.over` rot),
  Test zeigt `testUsageText`;
  Zahlen per `groupInt` bzw. `thousands` (ai.js) als „10.000“ wie `toLocaleString("de-DE")`; Konflikt-Hinweise („Reserve ist
  schon Workers AI“ u. ä.) räumt `clearStaleClash` nach Speichern/Entfernen weg. `#t-aiwarn`: gespeicherter, aber nicht
  nutzbarer Anbieter → nur `keyError` + `AI_WARN_UNTIL` („Bis dahin … nur ohne KI-Feedback“), die Aufforderung „wählen Sie …
  Speichern“ nur bei `saved:false`. Browser: `ai_quota` → sofort `S.fbUnavailable = FB_QUOTA` („KI-Kontingent für heute
  aufgebraucht“, `laterFor` → „morgen“) mit `S.fbUnavailableDay` (UTC-Tag, im Zwischenstand/PDF als `fbUnavailableDay`);
  `quotaExpired()` (openEditor – dann sofort gespeichert –, `renderFeedbackState`, `noAiState`) löscht den Grund an einem
  späteren UTC-Tag, `fbFails` bleibt; keine automatische Wiederholung.
- **Verbrauch je KI (Lehrkraft, Wunsch vom 06.11.2026):** Je KI-Eintrag (erste KI, Reserve getrennt) zählt der Worker heute (UTC)
  über Feibeitsblatt beantwortete Anfragen (`r.ok`, auch Checkliste und Verbindungstest) und Token (`tokensOf`: OpenAI-kompatibel
  `usage.total_tokens` bzw. prompt + completion, Workers AI ebenso, Gemini `usageMetadata.totalTokenCount`; 0 = nicht gemeldet) in
  `cost` → `usageStmt(db, e.key, cost, now)` (bei jedem Anbieter, sobald `spent`: Anfrage oder gemeldete Grenze). **Grenzen nur, wo
  der Anbieter sie meldet:** Workers AI = geschätzte Neurons gegen `CF_DAILY_NEURONS` (Konto, zurückgesetzt 0:00 UTC – Cloudflare-
  Preisseite); **Groq** (`rateHeaders: "groq"`) = `dailyRequestInfo` aus `x-ratelimit-limit-requests`/`-remaining-requests`/
  `-reset-requests` (laut console.groq.com/docs/rate-limits immer Anfragen pro Tag; Reset als Dauer „2m59.56s“ → `parseDurationMs` →
  Zeitpunkt), auch aus 429-Antworten, je Modell in `cost.limits` → `req_limits` per `json_patch` (der zuletzt geschriebene Stand je
  Modell gewinnt – mit seinem `at`), `rateView` liefert höchstens sechs, die zuletzt gemeldeten zuerst; `routeAiPut` setzt
  `req_limits` der gespeicherten Einträge (`clear`) auf NULL (neuer Schlüssel = womöglich anderes Konto), die Zählung bleibt. Die
  `*-tokens`-Header gelten pro Minute (nicht genutzt), eine Token-Tagesgrenze meldet Groq nicht. Nach Groqs Doku-Beispiel (14 400 RPD,
  30 verbraucht, Reset „2m59.56s“) füllt sich das Kontingent laufend wieder auf → Text „spätestens am … wieder vollständig verfügbar“,
  nie „zurückgesetzt“. Alle anderen (OpenRouter, Gemini, Cerebras – Rate-Limit-Header am 06.11.2026 nicht belegt –, custom):
  `limits: null`, Text „Grenze hier nicht abfragbar: Feibeitsblatt liest von … weder …“. Abgelehnte Anfragen (nicht `r.ok`) zählen
  nicht. `routeAiTest` schreibt den Verbrauch in einem eigenen Batch mit `.catch` (ein Fehler beim Zählen macht den Test nicht
  zunichte). Browser:
  `usageFor(p, which)` (nur der gespeicherte Anbieter dieser Rolle; Workers AI auch ungespeichert über `consumption.cloudflare`, ein
  älterer Worker über `usage`), `usageParts` → `span.use-own` „Heute über Feibeitsblatt verbraucht: 23.456 Token in 8 Anfragen.“ (bzw.
  „noch keine Anfrage“, „(ohne Token-Angabe)“) und `span.use-lim`: Workers AI „Das sind geschätzt … von 10.000 Neurons des
  kostenlosen Tageskontingents. Es gilt für das ganze Cloudflare-Konto (…) und wird am TT.MM. um HH:MM Uhr (0:00 Uhr UTC)
  zurückgesetzt; dann beginnt auch diese Zählung neu.“; sonst „Diese Zählung beginnt am … (0:00 Uhr UTC) neu.“ + Groq „Grenze für
  Anfragen pro Tag laut Groq (gilt für Ihr ganzes Groq-Konto; je Modell, Stand der jeweils letzten Antwort): „Modell“ noch x von y
  (Stand HH:MM Uhr), spätestens am … wieder vollständig verfügbar“ (vorbei: „seit dem … wieder vollständig verfügbar (y; seither keine
  Antwort über Feibeitsblatt)“; ohne Angabe „… – heute kam noch keine solche Angabe.“) + „Eine Grenze für Token pro Tag meldet Groq in
  seinen Antworten nicht – …“ bzw. **„Grenze hier nicht abfragbar: Feibeitsblatt liest von … weder das Kontingent noch, wann es
  zurückgesetzt wird – beides steht in Ihrem Konto beim Anbieter[ des Dienstes].“** Zeiten per `fmtUntil`/`fmtClock` in Ortszeit;
  nach einem Test `refreshAiState`.
  Nie Inhalte speichern, nur Zahlen. Tests: ai (`tokensOf`, `parseDurationMs`, `dailyRequestInfo`, `callAI` mit Groq-Headern auch bei
  429), worker (je Eintrag getrennt, echte Groq-Antwort per fetch-Attrappe mit Headern, `json_patch`, höchstens sechs, Speichern leert
  die Grenze nur der gespeicherten Rolle, anderer Tag), Smoke (echte D1: Upsert samt `json_patch` übersetzt, Zweig nur mit custom),
  E2E 1 (Workers AI frisch/aufgebraucht, Groq per `page.route`, eigener Dienst nach dem Test).
- **Datenschutz-Angaben und Löschfrist (Art. 13 DSGVO):** Feibeitsblatt ist ein privates, nicht kommerzielles und
  kostenloses Angebot – verantwortlich ist der **Betreiber**, **keine Schule** (keine Schulfelder, keine Vorlage „Hessen“,
  keine:n Datenschutzbeauftragte:n nennen, keine Rückfälle „deine Schule … frag deine Lehrkraft“). Betreiber und
  Aufsichtsbehörde stehen nur im Konfigurationsskript ganz oben in `index.html`: `window.FEIBEITSBLATT_OPERATOR = {name,
  street, city, country, email, authority:{name, address, url}}` (Jan-Rickmer Feindt, An der Bauna 30, 34270 Schauenburg,
  j.feindt@kollegium.lg-ks.de; HBDI, Gustav-Stresemann-Ring 1, 65189 Wiesbaden, https://datenschutz.hessen.de – **nie eine
  andere E-Mail-Adresse**); im Skript nur die gekappte, eingefrorene Kopie `OPERATOR` lesen (E-Mail einfache ASCII-Form ≤ 120, URL ≤ 200 nur
  https), Bausteine `OP_NAME`, `OP_ADDR`, `AUTH_TEXT`, `mailLink()` (je Stelle ein neuer Knoten), `authorityLink`,
  `authorityTail`; E2E-Konstanten `OP*` müssen dazu passen. Der Server speichert keine Angaben einer Schule mehr. settings `privacy` = `{v:1, retentionDays 7–365, updatedAt, auto?}` (`auto:true` = Vorgabe 30 einer
  Neuinstallation). lib.js: `validatePrivacyInput` (nur Frist als Ganzzahl `retentionMin`–`retentionMax` und `confirmDelete`;
  ein mitgeschicktes `school` einer älteren, gecachten Seite wird ignoriert, nie gespeichert), `privacyOut` (→
  `{retentionDays, auto}`, prüft die Frist erneut, ungültig → `null`; nie Schulangaben), `cleanLine` (Checkliste),
  `RETENTION_OPTIONS` [7, 14, 30, 60, 90, 180, 365], `DROP_SCHOOL_SQL` (`json_remove(value,'$.school')`, idempotent, nur die
  Zeile `privacy`, ändert die Frist nicht),
  `PURGE_SQL`, `OLDER_THAN_SQL`, `COUNT_OLDER_SQL`, `SAVE_PRIVACY_SQL` und `DELETE_OLDER_SQL` – **in lib.js, weil workerd in
  index.js nur Funktions-Exporte zulässt** („Incorrect type for map entry“). `PURGE_SQL` = ein DELETE mit Unterabfrage auf
  settings (`json_valid`, `json_type(…)='integer'`, `BETWEEN 7 AND 365` – dieselben Grenzen wie `privacyOut`; ohne gültige Frist NULL → nichts gelöscht) über
  `idx_submissions_received`; `OLDER_THAN_SQL` = eine Abfrage mit `SUM(received_at<?n)` je Option. Gelöscht wird
  (`cleanupStatements`: PURGE, DROP_SCHOOL (früher gespeicherte Schulangaben), rate_limits, ai_skip, ai_usage) im Cron (`scheduled`, now = `scheduledTime`, Fehler nicht
  abfangen → „Past Cron Events“), im 2-%-Aufräumen und beim Öffnen der Übersicht in `routeSheetsList` – dort die ganzen
  `cleanupStatements` (auch abgelaufene Zähler und Sperren: ohne Zeitplan gilt „gehashte IP höchstens etwa einen Tag“ sonst
  nicht), **getrennt vor dem Lese-Batch und fehlertolerant** (`.catch`), damit die Übersicht auch bei erschöpftem Schreiblimit
  lädt. `GET /api/teacher/privacy` → `{privacy, defaults, olderThan:{"7":n…}, aiRecipients}`; `PUT`
  (`{retentionDays, confirmDelete}`; fehlt `confirmDelete` = 0) → ein Batch (eine Transaktion) [`COUNT_OLDER_SQL`,
  `SAVE_PRIVACY_SQL` (speichert nur bei ≤ bestätigter Zahl), `DELETE_OLDER_SQL` (löscht nur, wenn genau dieser Wert gespeichert
  ist), OLDER_THAN] → `{privacy, deleted, olderThan}`; würde mehr gelöscht als bestätigt → 409 `confirm_delete` mit
  `wouldDelete`/`olderThan`, nichts gespeichert oder gelöscht (der Browser fragt mit der neuen Zahl erneut, höchstens zweimal);
  `PURGE_SQL` steht nur in `cleanupStatements`. Öffentlich `GET /api/privacy` (Seite „Impressum & Datenschutz“, ohne Code) →
  `{ok, retentionDays, aiRecipients}` – dieselbe Logik wie `routePublicSheet` (`privacyOut`, `recipientsFor`), eine Abfrage,
  `no-store`, kein Rate-Limit, kein `lookup_miss`. `routeSetup` legt in einem Batch mit dem
  teacher-INSERT `privacy` {30, auto} an – nur wenn dieser Aufruf die Lehrkraft angelegt hat, noch keine Zeile da ist und
  es keine Blätter gibt (bestehende Installationen löschen erst nach dem ersten Speichern; „Passwort vergessen“ behält
  die Frist). Frist zählt ab `received_at` (Abgabe ersetzt Erstversuch → ab der Abgabe; ein Erstversuch, den ein weiteres KI-Feedback ersetzt → ab dem Ersetzen). Browser: `cleanPrivacy` (nur
  `{retentionDays}`), `privacyShortText(p, list, withAi, group, typing)` (Kurzfassung: „Verantwortlich ist <Betreiber> – Feibeitsblatt ist ein privates,
  kostenloses Angebot.“, nach der Löschfrist der eine Satz zum online gesicherten Zwischenstand – „Nur wenn du deinen Zwischenstand online
  sicherst, liegt auch er verschlüsselt auf dem Server – laden kann ihn nur, wer deinen Zwischenstand-Code kennt.“ (sonst stimmte „lesen kann
  sie dort nur deine Lehrkraft“ nicht; siehe Online-Zwischenstand) –, nennt den KI-Dienst – „…, wenn du das KI-Feedback anforderst – die KI vergleicht sie dann mit der Checkliste deiner
  Lehrkraft.“; mit `typing` (`ttMeasured`) am Ende **genau der eine Satz `TT_SHORT`**, siehe unten; den Abgleich mit der Checkliste (bis zu
  `CHECK_MAX`-mal je Aufgabe, Lückentext `GAP_CHECK_MAX`-mal, Hinweise auf Wunsch) nennen außerdem `CK_SEND`/`PRIV_IHR.ckSend` beim ersten
  KI-Dienst, `renderPrivacy`, „Wozu“ und „Entscheidet die KI“ – nie mit Tippzeit-Wörtern; nach der Abgabe geht nichts mehr an eine KI (die Lösungen
  holt die Bestätigungsseite ohne KI)), `privacyNoticeDom(p, list, {h, withAi, pages, open, id, group, noBday, site,
  general, flat, summary, typing, ttSwitch, escape, videos})` = `details.privfull` „Alle Informationen zum Datenschutz“ mit bis zu 10 Abschnitten (`.privh`: Wer ist
  verantwortlich? – Betreiber mit Anschrift und E-Mail, „privates, nicht kommerzielles und kostenloses Angebot – kein Angebot
  einer Schule“, die Lehrkraft liest; Wozu (mit `TT_PURPOSE`: Tippzeiten machen den Schreibprozess sichtbar, die Lehrkraft sieht
  die Färbung **und den Anteil roter Zeichen in Prozent (je Aufgabe und für die ganze Abgabe)**, Ursachen für Rot samt
  „übernommener Korrekturvorschlag des Browsers“, Zweck `TT_USE`, kein Beweis, keine automatische Entscheidung, beim Schreiben
  nicht angezeigt); Rechtsgrundlage als Liste: Bearbeiten/Abgeben/Zwischenstand („(auch der online gesicherte)“, siehe Online-Zwischenstand)/Erstversuch/Gruppe
  **und das KI-Feedback, wenn du es anforderst** Art. 6 Abs. 1 Buchst. b DSGVO („… forderst das KI-Feedback selbst an.“; `ttOut`: „(bei Erstversuch und Abgabe außer den Tippzeiten darin, siehe
  nächster Punkt)“, ohne KI „(bei der Abgabe …)“, mit `TT_KEEP_IN_DRAFT` „(außer den Tippzeiten darin, …)“; bewusst keine
  Einwilligung, keine Altersabfrage), **Tippzeiten** Buchst. f („sie stehen …“ per `ttWhere`; berechtigtes Interesse, den
  Schreibprozess sichtbar zu machen, damit die Lehrkraft bei Auffälligkeiten über die Arbeitsweise sprechen kann; `TT_USE`;
  Widerspruch mit dem Schalter – vom Betreiber so entschieden), LanguageTool
  Einwilligung Buchst. a (Klick + Bestätigung im Altersdialog, Widerruf), nur bei Blättern mit Videos (`videos`) direkt danach
  `B.ytBasis` – YouTube: Einwilligung Buchst. a, für Cookies zusammen mit § 25 Abs. 1 TDDDG (bedingter Listenpunkt, sonst bleibt
  die Liste gleich – `privBases` der E2E-Tests), Aufruf/Auslieferung/Missbrauchsschutz Buchst. f
  (Widerspruch), Speichern im Browser § 25 Abs. 2 Nr. 2 TDDDG für „dein Zwischenstand, die Häkchen einer Checkliste“ (mit
  `TT_KEEP_IN_DRAFT` „– außer den Tippzeiten darin –“; **nie stillschweigend auf die Tippzeiten ausdehnen** – nach Annahme des
  Betreibers bräuchte ihr Speichern im Zwischenstand eine Einwilligung nach § 25 Abs. 1 TDDDG) – Schreibweise „Buchst.“,
  nie „lit.“; Welche Daten („Außerdem deine Antworten mit ihren Tippzeiten (je eingegebenem Zeichen … keine Uhrzeiten –, bei eingefügtem
  Text nur der Vermerk „eingefügt“; nach einem Widerspruch keine)“, darunter als eigener Absatz im Fließtext `TT_ACCESS(g, keep, ai)`: „Für die Tippzeiten liest diese Seite beim
  Schreiben in deinem Browser die Zeitpunkte deiner Eingaben und ob du Text eingefügt hast aus und hält sie bis zur Abgabe im Arbeitsspeicher (nach einem Widerspruch
  nicht mehr) – das ist ein Zugriff auf dein Gerät im Sinne von § 25 TDDDG.“ – mit und ohne KI-Feedback gleich (die frühere Klammer
  `TT_HELD` „(und, wenn die KI-Rückmeldung zu deiner abgegebenen Fassung noch nachgereicht wird, bis dahin)“ ist entfallen: nach der Abgabe
  hält die Seite keine Tippzeiten mehr); `ai` (Aufruf mit `withAi`) wirkt nur mit `TT_KEEP_IN_DRAFT` „…, hält sie … und speichert die
  Tippzeiten bis zur Abgabe (ohne KI-Feedback: bis dahin) auch in deinem Zwischenstand …“; **nur die Tatsache – nie eine Ausnahme („unbedingt erforderlich“) oder eine
  Einwilligung behaupten** (Entscheidung des Betreibers nach Rechtsprüfung; offen – README „Weiter vom Betreiber zu prüfen“ –, ob schon
  das Erfassen samt Senden eine Einwilligung nach § 25 Abs. 1 TDDDG braucht); damit der Satz stimmt, merkt der Capture-Listener `input`
  nach einem Widerspruch keinen Zeitpunkt (`performance.now()` nur ohne `S.ttOptOut`)); Wer bekommt (Lehrkraft „Sie sieht auch die Tippzeiten – als Färbung …; an einen KI-Dienst oder an die
  Rechtschreibprüfung gehen die Tippzeiten nie.“, Cloudflare „(samt Tippzeiten)“);
  Wie lange („Die Tippzeiten gehören zu Erstversuch und Abgabe und werden mit ihnen gelöscht; bis zur Abgabe hält diese Seite sie nur im
  Arbeitsspeicher – …“, ohne
  KI-Feedback wie bisher „… und werden mit ihr gelöscht; bis dahin hält …“, mit `TT_KEEP_IN_DRAFT` stattdessen „bis zur Abgabe stehen sie
  auch in deinem Zwischenstand – …“);
  Musst du („… solange du nicht widersprichst (siehe „Widerspruch gegen die Tippzeit-Messung“)“); Entscheidet die KI (nur mit KI);
  **Widerspruch gegen die Tippzeit-Messung** (`TT_OBJ_HEAD`, eigener Abschnitt nur mit Messung, gleiche Ebene wie die übrigen, vor
  „Deine Rechte“): der Schalter (`ttSwitchDom`, siehe Tippzeit-Messung; auf „Impressum & Datenschutz“ nur ein Absatz, wo er steht –
  „… steht im Abschnitt „Widerspruch gegen die Tippzeit-Messung“ der Schalter …“ –, mit `TT_SWITCH_EFFECT` und `TT_SWITCH_SCOPE`);
  Deine Rechte: Rechte samt Art. 21, ein kurzer Verweis („Der Tippzeit-Messung kannst du direkt mit einem Schalter widersprechen –
  siehe „Widerspruch gegen die Tippzeit-Messung“.“) und Widerruf, Kontakt Betreiber per E-Mail (die Lehrkraft liest/löscht die
  verschlüsselten Abgaben), Beschwerde bei der Aufsichtsbehörde mit Anschrift und Link. Die Rechtsgrundlage der Tippzeiten verweist
  ebenfalls auf den Abschnitt („(siehe „Widerspruch gegen die Tippzeit-Messung“)“). **Was zum Zwischenstand und zur Zwischenstand-PDF gesagt wird, hängt an `TT_KEEP_IN_DRAFT`** (`ttInDraft`
  in `privacyNoticeDom`, Parameter `keep` von `TT_SWITCH_EFFECT`/`TT_SWITCH_SCOPE`; ohne – eingecheckt –: „bis zur Abgabe hält diese Seite
  sie nur im Arbeitsspeicher – in deinem Zwischenstand und in einer Zwischenstand-PDF-Datei stehen sie nicht.“, kein „außer den
  Tippzeiten darin“ beim § 25) – nie fest verdrahten. Alle Tippzeit-Sätze entfallen bei Blättern nur mit Weltkarten und Fotos (`typing:
  ttMeasured(sh)` – dort wird nichts gemessen; dann auch kein `TT_SHORT` und kein Abschnitt zum Widerspruch). **Fotos** (nur bei Blättern
  mit Foto-Aufgabe, `sheetPhotoCount(sh)`; Muster wie die Videos: eigene Absätze, nie in andere Sätze gemischt): `photoShort(g)` als
  `p.privacy#p-privacy-photo` (Angaben-Bildschirm, nach `#p-privacy-yt`) bzw. `#privacy-photo` (Schreibbereich, nach `#privacy-yt`) und
  `privacyNoticeDom(…, {photos: true})` → `B.photoData` (`PHOTO_PRIV_DU`/`PHOTO_PRIV_IHR`) als Absatz unter „Welche Daten?“ **nach** den Absätzen
  zu Tippzeiten, Escape-Room und Videos (so bleibt `„Welche Daten?“ + p + p` = `TT_ACCESS`): Foto gehört zu den Antworten, nur eigene Arbeit,
  verkleinert ohne EXIF, bis zur Abgabe im Zwischenstand (und in Zwischenstand-PDFs; online gesichert verschlüsselt auch auf dem Server), an die Lehrkraft nur verschlüsselt mit der Abgabe, nie an
  eine KI (für KI-Anfragen nur der Vermerk `PHOTO_TEXT`, die Aufgabe nicht im Prompt); „Impressum & Datenschutz“: eigener Abschnitt
  `section#legal-photo` „Feibeitsblätter mit Foto-Aufgaben“ (`renderLegalPhoto`, allgemeine Form). Rechtsgrundlage wie die übrigen Antworten
  (das Foto ist Teil der Bearbeitung; im Zwischenstand wie die Texte unter § 25 Abs. 2 Nr. 2 TDDDG – kein eigener Listenpunkt). **Kurzfassungen:
  genau ein neutraler Satz** – Entscheidung des Betreibers vom 27.10.2026, zweite Fassung nach Rechtsprüfung (die erste Fassung „gar
  nicht in der Kurzfassung“ ist überholt): `TT_SHORT(g)` „Beim Schreiben misst diese Seite außerdem die Tippzeiten und markiert eingefügten
  Text für deine Lehrkraft; widersprechen kannst du unter „Alle Informationen zum Datenschutz“.“ (seit dem 02.12.2026 mit dem Markieren –
  Entscheidung des Betreibers „Satz erweitern“) (Angaben-Bildschirm einer Gruppe: „… widersprechen könnt ihr unter …“),
  ohne Hervorhebung, ohne Aufforderung, nur bei `ttMeasured` – am Ende von `privacyShortText` (Angaben-Bildschirm, Vorschau der
  Lehrkraft) und in `renderPrivacy` (Schreibbereich, immer „du“) vor dem Satz zum Zwischenstand. **Keine weiteren Tippzeit-Sätze in
  den Kurzfassungen oder an anderen sichtbaren Stellen** (Dialoge, Bestätigung) – Schalter, Wirkung und Geltungsbereich stehen nur im
  eigenen Abschnitt des ausführlichen Hinweises (`#p-privfull`, `#privfull-ed`) und beschreibend auf „Impressum & Datenschutz“; nicht
  ohne Rückfrage ändern (Unit-Test: `privacyShortText` ausgewertet, `renderPrivacy` im Quelltext, `TT_ACCESS`, Reihenfolge der
  Abschnitte; E2E 1b/2/2b: Kurzfassungen per `expectTtShort` – genau einmal der Satz, sonst nichts per `NO_TT`; E2E 2/2b außerdem
  `expectOnlyTtShort(page, where, n)` – alles Sichtbare samt aria-label/title/placeholder/alt und den Texten hinter
  aria-labelledby/-describedby bei geschlossenem `details.privfull` enthält zur Messung nur `n`-mal den Satz: Angaben einzeln und als
  Gruppe, Schreibbereich vor und nach dem KI-Feedback, Dialoge zur Rechtschreibprüfung, zum KI-Feedback und zur Abgabe (je 1),
  Bestätigung (0); dazu `#privfull-ed` beim Öffnen zu, Schalter nicht fokussierbar; 7l: Blatt nur mit Weltkarten ohne Satz und
  Abschnitt). Kurzfassungen und ausführlicher Hinweis dürfen sich nicht widersprechen. Der Abschnitt „Widerspruch gegen die
  Tippzeit-Messung“ bleibt getrennt von „Deine Rechte“ (Art. 21 Abs. 4 DSGVO); „ohne Messung (widersprochen)“ bleibt für die
  Lehrkraft sichtbar. Angaben `h2`
  `#p-privfull` mit `#p-privacy-short` in `renderPersonPrivacy`, Editor `h3` in `#privfull-ed` aus `renderPrivacy` –
  beim Weiterschreiben gibt es keinen Angaben-Bildschirm –, Vorschau der Lehrkraft `h3` `#pv-preview`: für ein Blatt mit
  KI-Feedback unter der Adresse der Lehrkraft, darunter `#pv-preview-note` – ist `!PAGES_HOST` und `PUBLIC_HOST` (aus
  `PUBLIC_URL`) eine andere Adresse (`CHECK_HOST`), nennt der Hinweis über GitHub Pages GitHub für die ganze Seite (Wortlaut
  `GITHUB_ITEM` wie im Hinweis) statt nur für die Checklisten-Seite, bei Blättern ohne
  Auftrag an die KI entfallen die Angaben zum KI-Feedback, dazu `PV_ESC_NOTE` und `PV_VIDEO_NOTE` (Sätze zu YouTube; die Vorschau selbst
  bleibt ohne Videos)). **Seite „Impressum & Datenschutz“** `#screen-legal` (Hash
  `#impressum` beim Laden; `hashchange` nur von Start, Arbeitsform, Angaben, Checkliste und ihr selbst; `openLegal` mit
  Lauf-Kennung `LEGAL.run`, `leaveLegal` → `leaveChecklist("")`, Backlinks `#legal-home`/`#legal-home2`, Fokus `#legal-h`):
  Impressum nach § 18 Abs. 1 MStV aus `OPERATOR` (`#legal-addr`, `#legal-mail` mailto, „nicht kommerzielles Angebot … unentgeltlich
  bereitgestellt“), darunter `privacyNoticeDom(…, {h:"h3", site:true, flat:true})` = `section.privflat#legal-privfull` mit h2
  „Datenschutzerklärung“ (kein details) und Frist/Empfängern von `GET /api/privacy`; scheitert der Abruf, `general:true`
  (allgemeine Sätze: KI-Dienst wird vor dem Senden genannt, Frist nach dem Code) und Hinweis in `#legal-status`; `#legal-other`
  zu Blättern ohne KI und Gruppen, danach `section#legal-escape` „Feibeitsblatt als Finale eines Escape-Rooms“ (allgemeine Form,
  siehe Escape-Room-Anbindung; `#legal-privfull` bleibt dafür unverändert) und `section#legal-video` „Feibeitsblätter mit Videos von
  YouTube“ (allgemeine Form, siehe YouTube-Videos) und `section#legal-photo` „Feibeitsblätter mit Foto-Aufgaben“. Fußzeile `#pagefoot`: „Copyright …“ · `a#foot-legal` `href="#impressum"`, `target="_blank"`,
  `rel="noopener"`, sr-only „(öffnet in neuem Tab)“ (`.copyright a` klickbar trotz `pointer-events:none`; auf der Seite selbst
  ausgeblendet per `body.on-legal`). Empfänger: Lehrkraft (einen online gesicherten Zwischenstand kann auch sie nicht lesen – `draftTeacher`); Cloudflare (ein online gesicherter Zwischenstand liegt dort verschlüsselt mit einem Schlüssel aus dem Zwischenstand-Code, den der Server nie erhält – `draftCloud`; Sitz USA; betreibt
  Server und Datenbank, nur die Datenbank liegt in der EU – **nie „Server in der EU“** schreiben, der Worker läuft im
  nächstgelegenen Cloudflare-Rechenzentrum; gespeichert nur verschlüsselt, für das KI-Feedback **kurz unverschlüsselt im
  Server, nicht gespeichert** – nie behaupten, Cloudflare sehe die Antworten nur verschlüsselt; mit Workers AI im selben
  Eintrag als KI-Dienst, Verarbeitung auch außerhalb der EU); GitHub, Inc. nur bei `PAGES_HOST` (`API !== ""`, GitHub
  Pages); weitere KI-Dienste mit `transfer`; ohne Empfänger (keine KI eingerichtet) `NO_AI_SET` „Ein KI-Dienst ist … gerade
  nicht eingerichtet – deine Antworten gehen an keine KI.“ – auch in `recipientSentence`/`renderPrivacy`, nie ein
  Rückfall „KI-Dienst deiner Lehrkraft“; LanguageTool (Learneo, DPF); nur bei Blättern mit Videos Google Ireland Limited (YouTube,
  `B.ytItem`, `DPF_SCC`). Alle mit DPF/SCC; unbekannte Grundlage `TRANSFER_UNKNOWN`
  „vom Betreiber dieser Seite beim Anbieter zu prüfen“. `#start-privacy`: ein Satz zur IP beim Laden und der Verweis auf
  „Impressum & Datenschutz“ ganz unten (`#chk-privacy` ebenso). Speicherdauer nennt Time Travel „bis zu 7 Tage (bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage)“; den
  Zwischenstand auf dem Gerät beschreibt `DRAFT_STAY` (gelöscht nur beim nächsten Aufruf der Seite, `cleanupDrafts`) –
  **nie „höchstens 7 Tage“ zusagen** –, dahinter der online gesicherte (nur auf Klick; 30 Tage nach dem letzten Sichern, früher nach der Abgabe
  oder mit dem Blatt, danach `BACKUP_DAYS` in der Datensicherung; siehe Online-Zwischenstand). Kein Hinweis darf mehr sagen, der Zwischenstand
  liege *nur* auf dem Gerät, ohne diese Ausnahme zu nennen. `renderPrivacy` und der ausführliche Hinweis dürfen sich nicht widersprechen. Lehrkraft: `#t-privacy` → `#tv-privacy` (`openPrivacy`;
  oben schreibgeschützt `.opbox#pv-operator` „Verantwortlich (fest in index.html eingetragen)“ mit Betreiber und
  Aufsichtsbehörde, `#pv-operator-hint` mit Link auf `#impressum` (neuer Tab); nur noch `#pv-days` + `#pv-days-effect` aus
  `olderThan`; vor dem Löschen Dialog „Ältere Abgaben jetzt löschen?“ (danger); Fehler als „Nicht gespeichert – …“; `pvDirty`
  nur für die Frist → „Ohne Speichern zurück?“). Übersicht: `loadPrivacyState` → `#t-privinfo` (Betreiber und Frist)
  / `#t-privwarn` (nur ohne Frist), `#t-subs-retention`, je Abgabe in `buildDetail` „automatische Löschung
  am TT.MM.JJJJ“ – `renderRetentionHint` leert gebaute Details (`tr.details._s`) und baut aufgeklappte sofort neu, damit das
  Datum nach einer Friständerung stimmt. Lokal auslösen: `/cdn-cgi/local/scheduled?cron=17+2+*+*+*&time=<ms>&format=json` (ein `time` in der
  Zukunft räumt auch alle Sperr-Zähler ab – im Smoke-Test deshalb ganz am Ende).
- **KI-Kennzeichnung (Art. 50 Abs. 2 KI-VO):** `markAi(el, kind, on, source?)` setzt `data-ai-generated="true"`, `data-ai-content`
  (`feedback` | `feedback-hint` | `checklist`) und `data-digital-source-type` = IPTC `…/trainedAlgorithmicMedia` (`AI_SOURCE`) – nur
  wo die KI geurteilt hat (eine Prüfung mit `ai: false` – Lückentext nur vorgeprüft – nicht): Editor `#fb-n` (`renderCheckBox`, entfernt sie beim
  Leeren) und die Hinweise `#ckh-n` (`feedback-hint`), Lehrkraft `.dfb` (`buildDetail`; `.dfb2` der finalen KI-Rückmeldung älterer Abgaben);
  Checklisten-Seite `#chk-tasks` bei `ai:true` mit
  Punkten (`renderChecklist`, `AI_SOURCE_COMPOSITE` = `…/compositeWithTrainedAlgorithmicMedia`: KI-Vorschlag, von der Lehrkraft
  geprüft und ggf. geändert). Dazu `aiGenerated` in `/api/feedback`, `feedbackAi` im Zwischenstand (`draftRecord`; `cleanDraft` liest es nicht) und die XMP-Metadaten von
  PDF-Dateien mit KI-Text (Live-PDF und gescheiterte Escape-Abgabe mit den Prüfungen, ältere Abgaben mit finaler KI-Rückmeldung;
  `compositeSynthetic`). Checkliste und Lösungsteil in der Lösungs-PDF bekommen bei `ai: true` nur den sichtbaren Satz `solAiNote` (aus einem
  Vorschlag einer KI erstellt und von der Lehrkraft geprüft) – kein `/Subject`/`/Keywords`/XMP (anders als die Checklisten-Seite mit
  `AI_SOURCE_COMPOSITE`).
- **LanguageTool:** direkt aus dem Browser, nur auf Klick (Nutzungsbedingungen: keine automatisierten Anfragen).
  Altersgrenze des Anbieters (ab 18, mit 16/17 nur mit Erlaubnis der Eltern) **nur als Selbstauskunft** (es gibt kein
  Geburtsjahr): Button bei jedem Textfeld; vor der ersten Prüfung je geöffnetem Blatt der Dialog `ltConsent` (Wortlaut fest,
  OK „Trifft auf mich zu – prüfen“, Abbrechen „Trifft nicht zu“, `safeFirst`; bei Partner-/Gruppenarbeit eine Fassung für alle,
  „Trifft auf alle in eurer Gruppe zu – prüfen“ / „Trifft nicht auf alle zu“) – ohne Bestätigung wird nichts gesendet.
  „Trifft nicht zu“ (auch Esc) → `ltDecline`: `S.ltDeclined`, alle `.ltbtn` → Hinweis `span.ltstat.lt-off` (`LT_OFF_TEXT`,
  Fokus auf den Hinweis der Aufgabe); nichts speichern. Klick neben den Dialog (vertippt) ist keine Antwort: `askConfirm`
  mit `backdrop: null` → `ltConsent` liefert `null`, nur die Meldung „Ohne Bestätigung wird nichts …“, Buttons bleiben.
  `S.ltConsent`/`S.ltDeclined` in `openEditor`/`resetStudent` zurücksetzen (nach Neuladen fragt der Dialog wieder).
  `POST https://api.languagetool.org/v2/check`, Body `URLSearchParams`, **keine eigenen Header** (simple request,
  kein Preflight), `credentials:"omit"`, `referrerPolicy:"no-referrer"`; `language=de-DE`, `disabledCategories`
  (Stil u. a.), `enabledRules=GERMAN_WORD_REPEAT_RULE`; kein `preferredVariants`/`enabledOnly`/`level`. Offsets =
  UTF-16 = JS-Indizes; Ergebnis verwerfen, wenn sich der Text geändert hat. Nur Rechtschreibung, Grammatik,
  Groß-/Klein, Getrennt-/Zusammen, Zeichensetzung anwenden – nie Stil/Typografie/`Hint`. ≤ 20 000 UTF-8-Bytes.
  Sichtbarer Link auf https://languagetool.org ohne `rel="nofollow"` (Pflicht). Nicht über den Worker leiten
  (gemeinsame Cloudflare-IPs → ein Limit für alle). CSP `connect-src` muss `https://api.languagetool.org` erlauben.
- **Bilder zu Aufgaben:** höchstens `LIMITS.imagesPerTask` (5) je Aufgabe (Kartenbilder `mode:"card"` getrennt, siehe Antwortarten), `imageBytes` 500 KB je Bild,
  `sheetImageBytes` 12 MB je Blatt (das Frontend prüft die Summe vor dem Anlegen, `IMG_SHEET_BYTES`), `imageAlt`
  200 Zeichen Bildbeschreibung. Der Browser verkleinert vor dem Upload (`prepareImage`: längste Seite 1600 px,
  notfalls 1200/900 px, weißer Hintergrund, PNG für Grafiken sonst JPEG mit sinkender Qualität bis ≤ 500 KB;
  `createImageBitmap` mit EXIF-Drehung, `<img>` als Rückfall) und schickt JSON `{id, task, mode, alt, data}` mit
  Base64 und einer selbst erzeugten 16-Hex-id (Wiederholung nach Timeout → `existing:true`, kein Duplikat). Der
  Worker dekodiert **nie** ganze Bilder (10 ms CPU): `validateImageUpload` prüft Base64 mit `strictB64` (atob +
  Längenvergleich – ein Regex über 680 KB kostete ~5 ms) und liest nur die Kopfdaten (`imageInfo`: PNG/JPEG/WebP,
  Maße ≤ 4096) aus den ersten 144 KB. Gespeichert wird Base64 als TEXT, nicht BLOB (D1 gibt BLOBs als Zahlen-Array
  zurück – zu teuer); `data` ist die **letzte** Spalte und Listen (`imagesStmt`) lesen nur Spalten davor mit
  `ORDER BY task, pos` (Index), sonst liest SQLite je Zeile den ganzen Datenteil. Der Browser baut `data:`-URLs
  (`loadImage`, Cache je Code/id, ≤ 60 Einträge; CSP `img-src` erlaubt `data:` und `blob:`). Ein bedingter
  `INSERT … SELECT … RETURNING pos` prüft id, Blatt, Aufgabennummer, Anzahl und Gesamtgröße atomar; `pos` =
  Reihenfolge je Aufgabe, deshalb lädt das Frontend nacheinander hoch (`runUploads` mit Lauf-Kennung
  `T.uploadRun`; endet bei Abmeldung; „Zur Übersicht“ ist so lange gesperrt; vorübergehende Fehler stellen weitere
  Bilder derselben Aufgabe zurück und „erneut hochladen“ holt sie nach, endgültige Ablehnungen `PERMANENT_CODES`
  werden nur gemeldet). Bilder beim Anlegen bzw. beim Live-Bearbeiten (dann erst unter `task` 0, siehe dort), gelöscht mit dem Blatt; „Als
  Vorlage verwenden“ lädt sie herunter und wieder hoch. Anzeige: `thumb` = 112 px rechts (`.task.has-thumbs`
  Grid-Areas mit `grid-template-rows:auto 1fr`, mobil als Reihe zwischen Frage und Antwortfeld), `inline` = ≤
  420×300 px zwischen Aufgabenstellung und Antwortfeld; `imgButton` zeigt beim Laden einen Spinner, bei Fehlern
  „erneut versuchen“; `alt` = Bildbeschreibung oder „Bild k zu Aufgabe n“; Klick → `#lightbox` mit Bildunterschrift
  (Esc/Klick schließt, Tab bleibt drin, Fokus zurück). Bilder gehen nie an die KI und sind unverschlüsselt
  (Lehrkraft-Inhalte). Test-Helfer `test/png.mjs` (PNG/JPEG-/WebP-Köpfe).
- **Gemeinsame Speichergrenze:** Bilder und PDF-Dateien **aller** Blätter zusammen ≤ `LIMITS.storageBytes` (200 MB roh,
  als Base64 ≈ 267 MB; D1 Free = 500 MB je Datenbank, der Rest bleibt für Abgaben). `STORAGE_SQL` (Summe über
  `idx_sheet_files_bytes(n, bytes)` und `idx_sheet_images_bytes(bytes)`) steht in den bedingten INSERTs von Bildern und
  Teil 0 der Dateien → 413 `storage_full` (`MSG.storageFull`, nennt „Als PDF-Datei herunterladen“ zum Sichern vor dem
  Löschen); `GET /api/teacher/sheets` liefert `storage: {used, limit}`, die Übersicht zeigt es in `#t-storage` (ab 80 %
  rot). D1 „Exceeded maximum DB size“ / „database or disk is full“ → 503 `db_full` (nach der `db_limit`-Prüfung).
- **PDF-Dateien zu Aufgaben (Material zum Herunterladen):** je Aufgabe ≤ `LIMITS.filesPerTask` (3) PDF-Dateien, `fileBytes`
  6 MB je Datei, `sheetFileBytes` 20 MB je Blatt, Name ≤ `fileName` 120 Zeichen (`cleanFileName` = `safeFileName` im
  Browser: NFC, Leerraum → Leerzeichen, `\p{Cc}`/`\p{Cf}` weg (Bidi-Steuerung/-Isolate, Nullbreite), `\/:*?"<>|` → `-`,
  endet auf `.pdf`, gekürzt ohne halbes Ersatzzeichen-Paar, leer → „Datei.pdf“). Tabelle `sheet_files(id, n,
  sheet_code, task, pos, name, mime, bytes, chunks, created_at, data TEXT = Base64, PRIMARY KEY(id, n))` + Index
  `(sheet_code, n, task, pos)`: **eine Zeile je Teil** (`fileChunk` 512 KB roh ≈ 683 KB Base64, Body ≤ 1 MB, D1-Zeile
  ≤ 1 MB), Teil 0 trägt die Metadaten und muss mit `%PDF-` beginnen (`validateFileUpload`: Größe, `chunks ===
  ceil(bytes/fileChunk)`, Teil-Länge exakt, `strictB64`). `POST /api/teacher/sheets/:code/files` JSON `{id (16 Hex,
  vom Browser), task, name, bytes, chunks, n, data}`: n = 0 → bedingter `INSERT … SELECT … RETURNING pos` (Blatt,
  Aufgabe, Anzahl je Aufgabe, Summe je Blatt und gemeinsame Speichergrenze atomar; Wiederholung derselben Datei (gleiche
  Aufgabe/Größe/Stückelung) → `existing:true`, sonst und bei einer Kennung eines anderen Blattes 400 „Diese
  Datei-Kennung ist schon vergeben.“; Fehler `too_many_files`, 413 `too_large`/`storage_full`), n > 0 → `INSERT OR
  IGNORE … SELECT … FROM sheet_files WHERE id AND n=0 AND sheet_code AND task AND bytes AND chunks>n` (ohne Teil 0 →
  400; passt der Teil nicht zu Teil 0 → 400 „Dieser Teil passt nicht …“, nie `existing`); Antwort `file:{…, complete}`.
  Zählabfragen je Datei mit `WHERE id=?1 AND +sheet_code=?2` (das `+` zwingt SQLite auf den Primärschlüssel statt den
  Blatt-Index – sonst zählt jeder Teilabruf alle Teile des Blattes). Listen (`filesStmt`, nur `n=0`, Spalten vor
  `data`, `have` = COUNT je id) liefern nur **vollständige** Dateien (`filesForTask`: `have >= chunks`) als
  `files: [{id, name, bytes}]` in `GET /api/sheet/:code` und `GET /api/teacher/sheets/:code`. Öffentlich `GET
  /api/sheet/:code/files/:id?part=n` → `{name, mime:"application/pdf", bytes, chunks, n, data}` – **ein Teil je
  Aufruf** (eine 6-MB-Datei in einem Stück zu lesen/serialisieren sprengt die 10 ms CPU), Body per String-Verkettung,
  `Cache-Control: public, max-age=31536000, immutable`, unvollständige Dateien → 404, fehlendes Blatt zählt
  `lookup_miss`. Browser: `loadFile(code, id)` holt die Teile nacheinander (`api` cache "default", `b64ToBytes` →
  `Blob`, Cache ≤ 6 Einträge), `fileButton` (`.filebtn`, Spinner/„erneut versuchen“; **Klick öffnet die Datei in einem
  neuen Tab** – Wunsch der Lehrkraft vom 25.11.2026, das Feibeitsblatt bleibt im bisherigen Tab bearbeitbar: `window.open("", "_blank")`
  sofort im Klick (nach dem Laden ließe der Browser kein Pop-up mehr zu; `opener = null`, Text `FILE_TAB_LOADING`), nach `loadFile`
  `tab.location.replace(fileUrl(r))` = blob:-Adresse dieser Seite, eine je geladener Datei, keine weitere Anfrage; Fehler → der neue Tab
  schließt sich, „erneut versuchen“; lässt der Browser keinen Tab zu → wie früher `downloadBlob(blob, name)`; Beschriftung „PDF, 600 KB ·
  in neuem Tab öffnen“ (`FILE_OPEN`), aria-label „<Name> (PDF, …) in neuem Tab öffnen – Datei zu Aufgabe n“; daneben – beide in
  `span.fileitem` – das Download-Symbol `button.filedl` (Wunsch der Lehrkraft vom 25.11.2026; `fileDlButton`, SVG `.dl-ico`, ≥ 44 px, nie Klasse
  `filebtn` – Tests zählen `.filebtn`; aria-label „<Name> herunterladen – Datei zu Aufgabe n“): `loadFile` → unsichtbarer Link mit `download`
  auf `fileUrl(r)` und `target="_blank"` – beachtet ein Browser `download` nicht, öffnet sich die Datei in einem neuen Tab, nie an Stelle
  des Feibeitsblattes; Spinner bzw. `.failed` wie beim Knopf) unter der Aufgabe als
  `.task-files` mit Sublabel „Material als PDF-Datei“ (das analoge Arbeitsblatt sagt weiter „Material zum Herunterladen (nur digital)“);
  Lehrkraft: `teacherFiles` (`.tfiles`) in Blattdetails und Abgaben-Details. Editor: je Zeile `tr._files`
  (`{blob, name, size}`), `input.bfile-input` (Bild-Input heißt `input.bimg-input`), `.bfile-add`, `.bfile-stat`,
  `addPdfFiles` liest die Datei **sofort** in den Arbeitsspeicher (`arrayBuffer` → neuer `Blob`; eine danach auf dem Gerät
  geänderte Datei ließe sich sonst nicht mehr lesen), prüft Größe, Summe je Blatt und Kennung `%PDF-`, `renderFiles`
  (`.bfile`); der Entfernen-Knopf der Zeile ist `.acts .x` (nicht `.x` – Bilder und Dateien haben eigene); `b-gen` sammelt
  `uploads` mit `kind:"image"|"file"` und `T.uploadKinds`, `runUploads` lädt Dateien in Teilen (`u.part` = nächster
  Teil bei Wiederholung, Status „(Teil n von N)“; meldet der letzte Teil nicht `complete:true`, beginnt die Wiederholung
  bei Teil 0; Fehler ohne `ApiError` = im Browser nicht lesbar → endgültig), Erfolgstexte: nur Bilder „Alle N Bilder sind gespeichert.“, nur
  PDFs „Alle N PDF-Dateien sind gespeichert.“, gemischt „2 Bilder und 1 PDF-Datei sind gespeichert.“;
  `PERMANENT_CODES` + `too_many_files`/`bad_file`; „Als Vorlage verwenden“ lädt die Dateien per `loadFile` und
  wieder hoch. Dateien sind unverschlüsselt (Lehrkraft-Inhalte) und gehen nie an die KI; `DELETE` des Blattes
  löscht sie mit. E2E-Hilfe: `PDF_BUF` (600 KB → 2 Teile), `S.pdf`; `helpers.mjs` zeichnet `query` je API-Aufruf auf.
- **Feibeitsblatt als PDF-Datei sichern und wieder laden (nur im Browser, kein Worker-Code):** `#t-export` „Als
  PDF-Datei herunterladen“ im ausgewählten Blatt → `sheetPdfData(code, T.selSheet)` (Bilder per `loadImage`, PDF-Dateien
  per `loadFile`; fehlt eines → Abbruch, nie eine unvollständige Sicherung) → `makeSheetPdf(rec, blobs, shows)`:
  mehrseitig A4 wie `makeSolutionsPdf` (Titel, blauer Hinweiskasten mit roter Warnung „enthält die Aufträge an die KI“, je
  Aufgabe Text, `materialPlain`, Bilder als DCTDecode-JPEG aus `pdfJpeg` (Canvas, weiß, ≤ 1400 px; thumb ≤ 220×190 pt,
  inline ≤ Breite×330 pt), je YouTube-Video eine Zeile „Video: <Titel – >https://www.youtube.com/watch?v=…“ (`youtubeUrl`), Dateinamen;
  Fußzeile „Seite n von N“). Hintergrund: Objekt 6 = Datensatz
  `feibeitsblatt.json` (`/FbSheet 1`, FlateDecode über `CompressionStream`, sonst roh) **vor** allen Anhängen; je Bild und
  PDF-Datei ein `/Type /EmbeddedFile`-Stream mit den Original-Bytes und `/FbBlob (<exportId>-<k>)`, alle im
  `/EmbeddedFiles`-Namensbaum (Schlüssel ASCII sortiert) und in `/AF`. Datensatz `{kind:"feibeitsblatt-sheet", v:1,
  exportId, exportedAt, code, title, createdAt, tasks:[{text, textFmt? (nur wenn formatiert), solution, material, videos? (nur wenn vorhanden: `[{id, start?, title?}]`,
  kein Anhang, kein `/FbBlob`), images:[{ref, mime, w, h, mode, alt, bytes, sha256}], files:[{ref, name, bytes, sha256}]}]}` – **nie Abgaben**; `v` bleibt 1,
  ältere Sicherungen ohne `videos` laden unverändert. Import: `cleanSheetRecord` → `cleanVideos`, was wegfällt (ungültig, über 3)
  zählt `videosLost` → Hinweis in `#b-err` („Ein YouTube-Video aus der PDF-Datei ließ sich nicht übernehmen …“). Dateiname `sheetPdfName` =
  `Feibeitsblatt-<Code>-<Titel>.pdf`, Titel per `pdfAscii` nur ASCII (Chromium verwirft Download-Namen mit Umlauten/„–“
  auf manchen Systemen und nimmt „download“ – so in der E2E-Sandbox). `#t-import` „Feibeitsblatt aus PDF-Datei laden“ (Übersicht) → `#t-import-file` →
  `importSheetPdf` (≤ `SHEET_PDF_MAX_BYTES` 80 MB) → `readSheetPdf`: `pdfDoc` (`pdfLatin1`) + `pdfStreamAt(doc, i)` /
  `pdfStreamData(u, x, max)` (gemeinsam mit `readStartPdf`: Länge direkt oder als Verweis – Verweise einmal je Datei
  über `pdfIndirectInts` (alle Werte je Nummer, Regex mit `(?<!\d)` gegen quadratischen Rücklauf); eine Länge gilt nur,
  wenn direkt dahinter `endstream` steht (`fits`), sonst bis zum nächsten `endstream`; FlateDecode per `DecompressionStream`, **abgebrochen über `max`**:
  Datensatz 8 MB, Bild/Datei die erwartete Größe, Zwischenstand 4 MB). Kennzeichen werden tolerant und in **einem**
  Durchlauf gesucht (`/FbSheet\s+1`, `/FbBlob\s*(…)` mit `pdfStringValue` für \-/Oktal-Escapes und `<hex>`, da PDF-Programme
  beim Neuspeichern kompakt schreiben); fehlt das Kennzeichen eines Anhangs, wird er unter allen `/Type /EmbeddedFile`-Streams
  über Größe + SHA-256 gefunden. `cleanSheetRecord`
  kappt wie die Eingabefelder (≤ 30 Aufgaben, Text 4000/Lösung 8000, `cleanMaterial`, `textFmt` per `capFmt` auf 4000
  Zeichen samt Zeilenumbrüchen, ≤ 5 Bilder mit erlaubtem MIME,
  ≤ 3 Dateien, `safeFileName`, Refs `SHEET_REF_RE`); liegt ein Datensatz innerhalb eines Anhangs eines anderen
  (Sicherung als Material angehängt), gilt der äußere. Bilder/Dateien nur mit passender Größe und SHA-256
  (`sheetBlobOk`), Bilder zusätzlich per `decodeImage` lesbar und ≤ 4096 px, Dateien mit `%PDF-`; Fehlendes →
  Hinweis in `#b-err` (Satzanfang groß). Angehängte Dateien, die selbst eine Sicherung oder ein Zwischenstand sind
  oder eine Überblick-PDF eines Escape-Rooms (`await feibeitsblattPdfKind(u8)` → `"sheet"`/`"draft"`/`"escape"`: Kennzeichen
  `/FbSheet 1`/`/FbDraft 1`/`/FbEscape 1` oder – ohne Kennzeichen – `kind` einer eingebetteten JSON-Datei), lehnt `addPdfFiles` ab; Import und „Als Vorlage verwenden“ lassen sie mit Hinweis weg.
  Abbruch über Zähler: `T.importRun` steigt beim Verlassen der Übersicht (`teacherView`) und beim Abmelden,
  `T.exportRun` beim Abmelden (`importStillWanted`/`exportStillWanted`) – ein Import/Export aus einer früheren Sitzung
  kommt nie in der nächsten an, nach dem Abmelden wird nichts gespeichert. `makeSheetPdf` entfernt eine leere
  letzte Seite und kürzt den Titel in der Fußzeile nach Breite; `pdfWidth` kennt die Breiten der WinAnsi-Sonderzeichen
  (`PDF_W_EXTRA`, im Zweifel breiter) und misst Zeichen außerhalb von WinAnsi wie das gedruckte „?“. Dann `openBuilder(title, rows)` wie „Als Vorlage verwenden“ + Hinweis `#b-import` (bisheriger
  Code, „bekommt einen neuen Code“); „Code generieren“ legt ein neues Blatt an. Meldungen in `#t-import-status`: fremde
  PDF „In dieser PDF-Datei steckt kein Feibeitsblatt.“, Zwischenstand (`/FbDraft 1`) und Überblick-PDF eines Escape-Rooms
  (`/FbEscape 1` ohne Blatt-Datensatz) je eine eigene Meldung. `pdfWrap` trennt
  überlange Wörter hart. E2E-Test 4b prüft Export (Datensatz, Anhänge byte-genau, keine Abgaben), Import einer „neu
  gespeicherten“ Variante (`resavePdf`), neues Blatt byte-genau und löscht es wieder.
- **Antwortarten je Aufgabe** (`answer` im `tasks`-JSON; fehlt = Textfeld): `{type:"table", columns:[1–8 × ≤ 60], rows:1–30, cells?}` bzw.
  `{type:"map", map:"world", items:[1–40 × {id [a-z0-9-]{1,40} je Aufgabe eindeutig, label ≤ 120, hint? ≤ 400, image? (16 Hex,
  Kartenbild), countries:[1–10 × {id: ISO 3166-1 numerisch "\d{3}" wie world-atlas, name ≤ 80}]}]}` – eine richtige Zuordnung
  genügt. Grenzen in `LIMITS` (`tableColumns`, `columnName`, `tableRows`, `mapItems`, `itemId`, `itemLabel`, `itemHint`,
  `itemCountries`, `countryName`, `mapChecks` 400 Länder je Blatt, `cardsPerTask` 40) = `ANS_LIMITS` im Browser; beide Seiten
  prüfen (`validateAnswerSpec` in `validateSheetInput`, unbekannte Felder entfallen, „|“ in Spalten → „/“, Bezeichnungen je
  Aufgabe eindeutig – sonst wäre die Textform mehrdeutig –, Fehler 400 „Aufgabe n: …“). Weltkarte: `solution` wird `""` (nie KI; `wantsFeedback` in ai.js für `buildFeedbackMessages` und
  `feedbackResults`). Tabelle: im Prompt steht vor `<<<` der Antwort „Antwort als Tabelle mit den Spalten: …“ (Reihenfolge sonst
  unverändert). **Prüfwerte:** `routeSheetCreate` speichert je Karte `checks` = SHA-256 hex von `Code|Karten-id|Länder-id`
  (`withMapChecks`, Code ohne Bindestrich; 400 Hashes nur beim Anlegen, ≈ 3 ms CPU – `toHex` per Tabelle, ein `TextEncoder`;
  nur ein Selbsttest, kein Geheimnis: wer `WORLD_MAP` durchprobiert, findet die Länder), `GET /api/sheet/:code` liefert per `publicAnswer`
  **nie Länder**, nur `checks` (fehlen sie, werden sie berechnet) und `image` nur, wenn ein Kartenbild dieser Aufgabe gespeichert
  ist; `GET /api/teacher/sheets/:code` liefert `teacherAnswer` (ganz, ohne `checks`), alle Aufgaben `answer:{type:"text"}`
  mindestens. `/api/feedback` und `/api/submit` unverändert (Antworten bleiben Strings). **Kartenbilder:** Upload mit
  `mode:"card"` nur bei Weltkarten-Aufgaben (`json_extract(tasks,'$[n-1].answer.type')='map'` im bedingten INSERT, sonst 400
  „Kartenbilder gibt es nur bei Aufgaben mit Weltkarten-Zuordnung.“); der INSERT zählt `(mode='card')=(?4='card')` getrennt
  (thumb+inline ≤ 5, card ≤ 40, Meldung „Höchstens 40 Kartenbilder je Aufgabe.“); Blatt- und Speichergrenzen gelten weiter. Der Browser verkleinert Kartenbilder auf
  `CARD_MAX_SIDE` 400 px; `cleanImages(list)` liefert nie Kartenbilder, `cleanImages(list, true)` nur sie.
  **Textform** (Zwischenstand, Erstversuch, Abgabe, Lösungs-PDF): Tabelle = erste Zeile Überschriften, dann je ausgefüllter Zeile
  `Zelle | Zelle` (`tableText`, Zellen einzeilig, „|“ → „/“, Zeilenende ohne Leerzeichen; leere Zeilen entfallen; `tableRows`
  liest zurück); Weltkarte = je Zuordnung `Bezeichnung → Land` (`MAP_ARROW`, Reihenfolge der Zuordnung), letzte Zeile
  `Zugeordnet: x von n`; leer = `""`. **Schüler:innen:** `buildTasks` baut je Art; `S.tas[i]` hat immer dieselbe Schnittstelle
  (`value` = Textform, `_idx`, `_kind`, `_pe`, `focus()`, `readOnly`), Textfelder bleiben `textarea.answer`. `tableWidget`:
  `textarea.tcell` (einzeilig mitwachsend, `_w` = Baustein, Einfügen erkannt über `answerOf`, `answerChanged(el)` nimmt Zelle
  oder Baustein), Enter → Zelle darunter (neue Zeile ≤ 30), „+ Zeile“, über `MAX_ANSWER` wird die Eingabe zurückgenommen;
  kein LanguageTool und kein Zähler. `mapWidget`: Karten als `button.mcard` (`aria-pressed`, `.sel`, `.done` mit `--mc`,
  `.wrong` 3 s = `MAP_WRONG_MS`), Klick aufs Land → `sha256hex(Code|id|Land)` gegen `checks`; falsch: Karte + Land `.wrong`,
  Wahl bleibt; richtig: Farbe `MAP_COLORS[Zahl der Zuordnungen]` (12, kein Rot), ein Land behält die Farbe der ersten Karte,
  Pfeil (`svg.mapw-arrows`, `g.arrow[data-item]`, Farbe der Karte, nur wenn der Anker im sichtbaren Ausschnitt liegt,
  rAF + ResizeObserver) von der Kartenkante zum Anker, „✓ Land“ unter der Karte, Fortschritt `#mp-n` „x von n Karten
  zugeordnet“, Live-Region. Zoom 1–12 (`wheel` erst nach einem Klick in die Karte oder mit Strg – sonst scrollt die Seite und
  `.mapw-tip` sagt es; am Rand des Zooms scrollt die Seite; zwei Finger per Pointer Events, `touch-action:none`,
  Safari `gesture*` gesperrt; „+“/„−“ ×1,6; „Ansicht zurücksetzen“), Ziehen verschiebt (ab `TAP_SLOP` 6 px kein Tippen),
  Hover/Tippen zeigt den Namen (`.mapw-tip`); Zoom-Knöpfe in `.mapw-head` über der Karte, gesperrt per `aria-disabled`
  (Fokus bleibt). Ohne Maus: Karte per Tastatur wählen → Fokus in `#mi-n` „Land eingeben“
  (gemeinsame `datalist#world-dl` mit Namen und `aliases`), Enter prüft, ein falscher Name wird markiert. Esc hebt die Wahl
  auf; „Alle Zuordnungen löschen“ mit Bestätigung. Wiederherstellen ist asynchron (jede Zeile erneut gegen `checks`), bis dahin
  liefert `value` den gespeicherten Text und Klicks bleiben wirkungslos. Weltkarte ohne KI-Feedback-Box, auch nicht auf dem
  Abschlussbildschirm und in der Lösungs-PDF (`S.lastSubmission.kinds`); „→“ druckt die PDF als „->“ (`pdfPlain`; ebenso „−“ → „-“, „≈“ → „~“, „‑“/„‐“ → „-“, schmale Leerzeichen → Leerzeichen –
  sonst stünde „?23,8 %“ da; Buchstaben außerhalb von WinAnsi per `pdfLatin` als Grundbuchstabe mit den Akzenten, die WinAnsi kennt –
  „Yılmaz“ → „Yilmaz“, „ễ“ → „ê“, „Ł“ → „L“ –, andere Schriften bleiben „?“; Block `PDFPLAIN`, Unit-Test in `escape.test.mjs`). **Lehrkraft:** `answerEditor` je Zeile (`tr._ans`,
  Auswahl `#bt-n`, Spalten `#bc-n` je Zeile oder „;“, Zeilen `#br-n`, Vorschau; Karten-Editor mit Bezeichnung, Hinweis, einem
  Bild, Länder-Chips über die deutschen Namen, ↑/↓/✕; Auftrag an die KI ausgeblendet), Karten-id beim Anlegen aus der Bezeichnung
  (`itemIds`/`slugId`), `b-gen` verlangt je Karte ein anklickbares Land und verschiedene Bezeichnungen, wartet auf das
  Verkleinern (`T.preparing`) und erzeugt die Bild-ids vorab (Upload `kind:"image"`, `mode:"card"`). Vorlage, Sicherung
  (`sheetPdfData`: Kartenbilder als `images` mit `mode:"card"`, die Karte zeigt per `image` auf die Ref; sichtbar nur als Liste
  „Antwortart: …“) und Import (`cleanSheetRecord` mit `cleanAnswer(…, true, SHEET_REF_RE)`, ≤ 5 Bilder + ≤ 40 Kartenbilder,
  `builderAnswer` setzt Ref → Bild-Eintrag) tragen `answer` mit. Blattdetails `answerSpecDom`, Abgaben `answerDom` (Tabelle als
  `<table>`, Weltkarte als Liste; nur `textContent`). **Tabellen-Vorgaben** (Wunsch der Lehrkraft vom 26.11.2026; per Konnektor über
  Unterricks `propose_feibeitsblatt` und von Hand im Blatt-Editor): `cells` = je Zeile so viele Texte wie Spalten, `""` = offene Zelle
  (`validateTablePrefill` in lib.js: einzeilig, „|“ → „/“, je Zelle ≤ `LIMITS.tableCell` 200, zusammen ≤ `tablePrefill` 3000, ≤ `tableRows`
  Zeilen – `rows` wächst mit –, leere Zeilen am Ende entfallen, ganz leer → kein Feld, mindestens eine Zelle muss offen bleiben, sonst 400
  „Aufgabe n: In der Tabelle muss mindestens eine Zelle zum Ausfüllen leer bleiben.“); `teacherAnswer`/`publicAnswer` liefern `cells` nur in
  dieser Form. **Die Textform bleibt unverändert** (vorgegebene Zellen stehen darin; leere Zeilen entfallen weiter), nur ohne eigenen
  Eintrag in einer offenen Zelle ist `value` `""` (leere Aufgabe wie bisher). Prompt (`tablePrefillText` in ai.js): bei der Aufgabe – im
  gecachten Präfix, nach dem Material – „Vorgaben der Lehrkraft in der Tabelle (… beurteile nur die übrigen Einträge):“ mit offenen Zellen
  „(offen)“; der Checklisten-Prompt ebenso („Punkte nur zu den offenen Zellen“); ohne Vorgaben byte-gleich wie bisher. Browser: Block
  `/* TABLEPRE:BEGIN` … `/* TABLEPRE:END */` (reine Funktionen, `test/unit/tablepre.test.mjs`: `PRE_LIMITS` = LIMITS, `cleanPrefill` (fremde
  Daten wie der Server), `prefillCheck` (Blatt-Editor), `tablePlace`/`tableFill` (Zeilen der Textform → Zeilen der Vorlage: je Vorgabe-Zeile
  die spätestmögliche passende Datenzeile, für die die freien Zeilen davor reichen, die übrigen in die Zeilen ohne Vorgaben, Überzählige
  hinten), `preOwn`, Texte `PRE_NOTE_STUDENT`/`PRE_NOTE_TEACHER`/`PRE_BUILDER_HINT`); `cleanAnswer` trägt `cells`. `tableWidget`: gesperrte
  Zellen `textarea.tcell.tpre` (readonly, `tabindex -1`, aria-label „…, Zeile n (vorgegeben)“, `_pre`, nie gemessen – `ttSync`/`ttResetAll`,
  255 in der Kodierung; `readOnly`-Setter lässt sie gesperrt), Enter springt zur nächsten offenen Zelle der Spalte, `w.focus` zur ersten
  offenen, Setter/`_apply`/`_ttRestore` über `tableFill`/`tablePlace`, `_ttTable` bei `""` leer; Hinweis `p#tp-n` (per `aria-describedby`).
  Blatt-Editor: Raster `input.bans-pre` unter der Vorschau (aria-label „Vorgabe für „Spalte“, Zeile r (Aufgabe n)“, `tr._ans.cells`),
  `b-gen` → `prefillCheck`. Lehrkraft: Blattdetails `table.ansinfo-pre` mit `td.tpre`, Abgaben `answerDom` → `td.tpre` (textContent bleibt
  der Antworttext) + `p.anspre-note`; Vorlage (`builderAnswer`), Sicherung (Datensatz `cells`, sichtbar „mit Vorgaben in diesen Zellen:“ je
  Zeile) und Import tragen sie mit; analoges Arbeitsblatt: Vorgaben kursiv (`/F3` 10 pt) in ihren Zellen, die Zeile so hoch wie nötig, ohne
  Hilfslinie. E2E 7u (eigenes Blatt, wird gelöscht; `TABLE_SHOTS_OUT=<Ordner>` speichert Bildschirmfotos). **Weltkarte:** `node scripts/worldmap.mjs` erzeugt aus world-atlas@2
  (`countries-110m.json`, Natural Earth 1:110m, gemeinfrei; ISC) mit d3-geo (Equal Earth, `viewBox 0 0 1000 520`, eine
  Nachkommastelle) die Konstante `WORLD_MAP = {w, h, aliases, countries:[[id, Name, Pfad, Anker x, y]]}` zwischen
  `/* WORLDMAP:BEGIN … */` und `/* WORLDMAP:END */` am Ende des Skripts in `index.html` (`--check` prüft; Unit-Test
  `worldmap.test.mjs`). 177 Gebiete, deutsche Namen in `NAMES_DE`; Kosovo, Nordzypern, Somaliland ohne Kennung (nicht
  anklickbar); Anker = Punkt mit größtem Randabstand im größten Teilgebiet (Löcher beachtet); **die Krim gehört zur Ukraine**
  (Natural Earth zeichnet sie de facto bei Russland). world-atlas, d3-geo, topojson-client nur als devDependencies (exakt
  gepinnt). Testdatei `test/fixtures/02_Feibeitsblatt_Ein-Auto-eine-Welt.pdf` (erzeugt von `make-fixture.mjs`, frei
  erfunden): E2E 7d liest ihren Datensatz selbst und vergleicht – eine andere Sicherung derselben Form lässt sich einsetzen.
  E2E 7c: Weltkarte + Tabelle anlegen, zuordnen (falsch 3 s rot, richtig gleiche Farbe/Pfeil), Zoom, Tastatur, Tabelle,
  Neuladen, Feedback-Prompt, Abgabe, Lehrkraft-Ansicht, Sicherung/Import.
  **Foto** (Wunsch der Lehrkraft vom 10.11.2026, z. B. ein Foto vom eigenen Plakat): `{type:"photo"}` ohne weitere Felder (`validateAnswerSpec`
  verwirft unbekannte – was zu sehen sein soll, steht in der Aufgabenstellung), höchstens `LIMITS.photoTasks` 3 je Blatt (`validateSheetInput`:
  400 „Höchstens 3 Aufgaben mit der Antwortart Foto je Feibeitsblatt.“; `ANS_LIMITS.photoTasks` = `PHOTO_TASKS` im Browser, `b-gen` prüft
  dasselbe). `solution` wird `""` wie bei der Weltkarte – `NO_AI_ANSWER_TYPES` (lib.js, `{map, photo}`) = `NO_AI_KINDS` im Browser: `wantsFeedback`
  (Feedback vor und nach der Abgabe, `feedbackResults` → `NO_SOLUTION_NOTE`), `buildChecklistMessages`, `ckWants`; `teacherAnswer`/`publicAnswer`
  liefern genau `{type:"photo"}`. **Darstellung (Vertrag, auch für Fremdsysteme, die Blätter per API anlegen und Abgaben entschlüsseln):**
  Textform = `PHOTO_TEXT` „[Foto]“ mit Foto, sonst `""` – sie steht in `answers` des Zwischenstands und in `answers[i].first/final` von
  Erstversuch und Abgabe, geht in `/api/feedback` (vor und nach der Abgabe, also auch in den Prüfwert `ah` – `finalAnswersDigest` bleibt
  unverändert); die Foto-Aufgabe selbst steht nie im Prompt. Das Foto ist ein JPEG als data:-URL `data:image/jpeg;base64,<Standard-Base64>`
  (`PHOTO_PREFIX`; `cleanPhoto`: beginnt mit `/9j/`, Länge Vielfaches von 4, ≤ `PHOTO_DATA_MAX` Zeichen – sonst „kein Foto“): im Zwischenstand
  `photos` (an `answers` ausgerichtet, `null` ohne Foto; fehlt, wenn es keines gibt), in der Abgabe (stage final) `answers[i].photo` (nur mit
  Foto), **nie im Erstversuch** (dort `{first, final: null}` wie bei jeder Aufgabe). Ältere Lehrkraft-Seiten kappen `answers[i]` auf
  `{first, final}` und zeigen „[Foto]“ als Text (nichts bricht, `ah` passt); ältere, gecachte Schüler-Seiten kennen die Art nicht und zeigen
  ein Textfeld – die Lehrkraft-Ansicht zeigt dann diesen Text statt „(kein Foto)“. **Block PHOTO** (`/* PHOTO:BEGIN … PHOTO:END */`, reine
  Funktionen, `photo.test.mjs`): `PHOTO_MAX_SIDE` 1280, `PHOTO_MAX_BYTES` 200 KB, `PHOTO_TOTAL_BYTES` 400 KB, `photoBudget(n)` = min(200 KB,
  ⌊400 KB / n⌋) je Foto bei n Foto-Aufgaben (`sheetPhotoCount`), `PHOTO_STEPS` (1280 px/0,72 → 1280/0,6 → 1024/0,62 → 1024/0,5 → 800/0,55 →
  640/0,5 → 480/0,45 – die erste Stufe im Budget gewinnt), `PHOTO_ENV_MAX` = `LIMITS.photoEnvelopeBytes`, `photoBytes`, `photoInfo` (Größe und
  Bytes ohne ganzes Dekodieren), `jpegInfo` (SOF-Kopf), `pdfPhotoOk`. **Schreibbereich (`photoWidget`, `S.tas[i]._kind` "photo"):**
  `div.photow#a-n` (role group) mit Vorschau `button.photo-view` (Klick → `openLightbox`), Größe `.photo-meta` („1280 × 960 Pixel · 180 KB“),
  „Noch kein Foto.“, `button.photo-cam` „Foto aufnehmen“ (`input[type=file][accept=image/*][capture=environment]`) und `button.photo-pick` „Bild
  auswählen“ (ohne capture: Galerie bzw. Datei), mit Foto „Neues Foto aufnehmen“/„Anderes Bild auswählen“/„Foto entfernen“ (`askConfirm` „Foto
  entfernen?“, danger), Ablegen per Ziehen, Hinweis `PHOTO_HINT` (nur eigene Arbeit, ohne Personen; verkleinert ohne Aufnahmeort; nur
  verschlüsselt mit der Abgabe, nie an eine KI), Statuszeile `.photo-stat` („Das Foto wird verkleinert …“, „Foto übernommen.“, Fehler in du-Form,
  z. B. HEIC). `preparePhoto(file, budget)`: ≤ 40 MB, `decodeImage` (EXIF-Drehung), canvas weiß hinterlegt, `imageSmoothingQuality` high,
  `toBlob("image/jpeg", q)` – das Neuzeichnen entfernt EXIF. `value` = Textform (Setter: nur `""` leert), `photo` = data:-URL, `readOnly` sperrt
  die Knöpfe (KI-Anfrage). Kein Einfügen (keine `textarea`), keine Tippzeiten (`NO_TYPING_KINDS` in `ttCodesOf`/`ttB64Of`/`ttResetAll`/
  `ttRestore`, `ttMeasured`; im Block TYPING `TT_UNTYPED` für `ttDetail`), keine Rechtschreibprüfung, keine KI-Feedback-Box (auch nicht auf dem
  Abschlussbildschirm). `#sheet-meta` ergänzt „Bei einer Foto-Aufgabe nimmst du ein Foto auf oder wählst ein Bild aus.“. **Zwischenstand:**
  `draftRecord` legt `photos` dazu (je Foto bis ~270 000 Zeichen im localStorage, bei jedem Speichern neu geschrieben); ist der Speicher voll,
  speichert `saveDraft` nach dem Versuch ohne Tippzeiten einen Stand ohne `typing` und `photos` (`SAVE_NO_PHOTOS` „Zwischenstand ohne Foto
  gespeichert – …“, als Fehler gefärbt) und hält den vollen Stand in `heldDrafts` (Weiterschreiben ohne Neuladen behält das Foto; nach dem
  Neuladen meldet das Feld `PHOTO_LOST`, wenn die Textform „[Foto]“ ohne Foto zurückkommt). Bekannte Grenze: localStorage (≈ 5 MB je Herkunft)
  fasst nur wenige Zwischenstände mit Fotos. `openEditor` setzt `photo` aus `d.photos` (immer über `cleanPhoto`), `cleanDraft` (PDF) ebenso;
  die Zwischenstand-PDF enthält die Fotos (Stand „x von n Aufgaben bearbeitet (k mit Foto)“, Hinweis „… lesbar – auch deine Fotos.“).
  **Abgabe:** `submitAll` und die Abschluss-PDF einer gescheiterten Escape-Abgabe hängen `photo` an; `sealPayload` prüft bei Blättern mit
  Foto-Aufgabe gegen `PHOTO_ENV_MAX` (sonst `TT_ENV_MAX`, `ttEnvelopeFits(env, max)`), lässt erst Tippzeiten, dann Escape-Einzelheiten weg und
  schickt eine Abgabe mit Fotos, die dann noch zu groß wäre (sehr lange Texte), gar nicht erst (`ApiError` too_large → „Bitte kürze deine
  Antworten.“). `S.lastSubmission.answers[i].photo` für die Lösungs-PDF (eingebettet, siehe Zwischenstand als PDF). **Lehrkraft:** Blatt-Editor
  Option „Foto“ (`#bt-n` value "photo", `.bans-photo` mit Hinweis und Grenzen, Auftrag an die KI ausgeblendet, `NO_SOL_TEXT.photo` in `.nosol`),
  `builderAnswer`, Vorlage, Sicherung (`task.answer = {type:"photo"}`, sichtbar „Antwortart: Foto – …“) und Import tragen die Art mit;
  Blattdetails `answerSpecDom` „Antwortart: Foto oder Zeichnung“ (`PHOTO_SPEC_TEXT`), kein „Auftrag an die KI“. `loadSubs` übernimmt `answers[i].photo` nur
  über `cleanPhoto` (sonst entfällt es). Details: eine Spalte „Abgegebenes Foto“ (`photoDetailDom`: Vorschau `.dphoto-view` → Vergrößerung,
  Größe, „Foto herunterladen“ als `Feibeitsblatt-Foto-<Code>-<Klasse>-<Kürzel>-Aufgabe-n.jpg` per `dataUrlToBlob`/`downloadBlob`), kein
  „Angezeigtes KI-Feedback“; die Lösungs-PDF aus der Übersicht bettet es ein (`teacherSolutionsSub`). Analoges Arbeitsblatt: ein Rahmen über
  die volle Breite (`ANALOG_PHOTO_PT` 220 pt, `analogPhoto`) mit „Hier kannst du zeichnen oder ein Foto einkleben.“ (auch im Text von
  `#ck-intro1`). Datenschutz: siehe Datenschutz-Angaben („Fotos“). E2E 7s (eigenes Blatt, wird gelöscht; `PHOTO_SHOTS_OUT=<Ordner>` speichert
  Bildschirmfotos): Anlegen (Auftrag ausgeblendet), Foto über die Kamera-Auswahl (PNG 1600 × 1200 → JPEG 1280 × 960), Vergrößerung, `photos` im
  Zwischenstand, Neuladen, Ersetzen (400 × 300), Entfernen abgebrochen, kein Bild → Meldung, KI-Feedback nur mit „[Foto]“ (Prompt ohne die
  Aufgabe), Erstversuch ohne Foto, Abgabe in D1 entschlüsselt mit `photo`, `final_env` passt (`ah`), Lösungs-PDF mit `/DCTDecode`,
  Lehrkraft-Details, Vergrößern, Herunterladen (Name und Bytes), Lösungs-PDF der Übersicht, analoges Arbeitsblatt, Sicherung und Import.
- **Zeichenfläche in der Foto-Aufgabe** (Wunsch der Lehrkraft vom 29.11.2026; Entscheidungen: zwei Wege je Foto-Aufgabe – außerhalb zeichnen und den
  Screenshot hochladen oder direkt auf der weißen Fläche zeichnen –, Werkzeuge Rückgängig, Radierer, Alles löschen, dünn/dick; „Zählt trotzdem“: jeder
  Strich steht sofort im Zwischenstand, „Zeichnung speichern“ sperrt nur, abgegeben wird die Zeichnung, wie sie ist; auch in Unterricks): **keine neue
  Antwortart** – `{type:"photo"}` bleibt (Server, KI, Prompt, Unterricks-Vertrag unverändert), die Builder-Option heißt „Foto oder Zeichnung“
  (`ANSWER_TYPE_LABEL`, `PHOTO_SPEC_TEXT`, `.bans-photo`, `NO_SOL_TEXT.photo`, Sicherung „Antwortart: Foto oder Zeichnung – …“). Abgegeben wird genau
  ein Bild: die Zeichnung ist ein JPEG wie ein Foto (dieselbe Textform `PHOTO_TEXT`, `photos[i]`, `answers[i].photo`, Live-Wert `p`), dazu nur ihr
  Zustand: Zwischenstand `drawings` (an `answers` ausgerichtet, `"open"` | `"saved"` | `null`, nur wenn es eine gibt; `cleanDrawings` – nur wo ein
  Bild steht; `saveDraft` ohne Fotos auch ohne `drawings`), Abgabe `answers[i].drawn: true` (nur verschlüsselt; `loadSubs` übernimmt nur `true`),
  Live-Wert `d` (`liveCleanAnswer` nur mit Bild, `liveSig` mit `d`, `LIVE_EMPTY.d`). **Block `/* DRAW:BEGIN` … `/* DRAW:END */`** (nach PHOTO,
  reine Funktionen, `test/unit/draw.test.mjs`): `DRAW_W`×`DRAW_H` 1280×960 (= `PHOTO_MAX_SIDE`, 4:3), `DRAW_COLORS` Schwarz (Vorauswahl), Rot,
  Grün, Blau, Gelb, `DRAW_SIZES` dünn 4/dick 12, `DRAW_ERASER` 20/48 (malt weiß), `DRAW_MAX_ACTIONS` 200 (ältere Schritte werden Ausgangsbild),
  `DRAW_MAX_POINTS` 5000, `cleanDrawState`, `cleanDrawings`, `drawPoint` (Zeiger → Fläche), `drawVisible` (Schritte nach dem letzten „Alles
  löschen“), `drawBlank` (nur Radierer = leer), Texte `DRAW_HINT`, `DRAW_SAVED`, `DRAW_REOPENED`, `drawUnsavedLine(nums)`. **Widget**
  (`photoWidget`, unter den Foto-Knöpfen `div.draww`): `p.draw-hint#dh-n`, `div.draw-bar` (role group) mit `button.draw-color` (44 px, `--dc`,
  `aria-pressed`), `.draw-thin`/`.draw-thick`/`.draw-erase` (`aria-pressed`), `.draw-undo`, `.draw-clear` („Zeichnung löschen?“, danger),
  `div.draw-frame` > `canvas.draw-canvas#dc-n` (role img, aria-label „Zeichenfläche zu Aufgabe n – noch leer | mit deiner Zeichnung | Zeichnung
  gespeichert“, CSS 100 % Breite, `aspect-ratio` 4/3, `touch-action:none`), `button.draw-save` „Zeichnung speichern“ ↔ „Zeichnung ändern“,
  `p.draw-stat#ds-n`; mit Foto ist die Fläche verborgen, `button.draw-instead` „Stattdessen zeichnen“ (Rückfrage); ein Bild ersetzt eine Zeichnung
  nur nach „Zeichnung ersetzen?“. Pointer Events: Maus nur mit `button === 0`, `setPointerCapture`, `getCoalescedEvents`; ein zweiter Zeiger
  zeichnet nicht; Handballen: Berührung bis `PEN_MS` 2,5 s nach Stift-Ereignissen zählt nicht, ein Stift verwirft einen gerade begonnenen
  Berührungs-Strich; `contextmenu` verhindert. Schritte (Striche `{c, w, pts}` bzw. `{clear:true}`) nur im Arbeitsspeicher über dem Ausgangsbild
  `base` (eine geladene Zeichnung: `_setImage(p, d)`; „Rückgängig“ nur für neue Striche). Nach jedem Schritt `exportSoon` (400 ms, live 1500 ms) →
  `canvasJpeg(cv, budget)` (erst 1280 px mit 0,9/0,8, dann `PHOTO_STEPS`; `cleanPhoto`) → `photo`, `answerChanged`; leer → `""`. `readOnly`
  verwirft einen Strich in Arbeit (live `liveDrawAbort`). Schnittstelle zusätzlich: `drawState` (`"open"`/`"saved"`, sonst `""`), `_setImage`,
  `_busy()` (Strich bzw. Sichern offen), `_flush()`. **Abgabe:** `submitAll` wartet zuerst `flushDrawings()`; `submitDialog` stellt
  `drawUnsavedLine` (offene Zeichnungen) hinter die Leer-Zeile – ohne offene Zeichnung wörtlich wie bisher. **Live:** `pointerdown` →
  `liveDrawStart(i)` (`lock`, sonst wartet ein offenes Speichern ohne Freigabe), jedes Sichern → `liveInput(i, false)` (set, dann frei);
  `liveApply` setzt nie in einen Strich in Arbeit (`_busy`); „Zeichnung speichern/ändern“ gilt für alle Geräte. **Lehrkraft:** „Abgegebene
  Zeichnung“, `photoDetailDom(…, drawn)` („Zeichnung zu Aufgabe n – vergrößern“, „Zeichnung herunterladen“, `Feibeitsblatt-Zeichnung-…-Aufgabe-n.jpg`).
  Schüler:innen-Texte: `#sheet-meta` „… nimmst du ein Foto auf, wählst ein Bild aus oder zeichnest direkt auf einer weißen Fläche.“, Zwischenstand-PDF
  „(k mit Foto oder Zeichnung)“; Datenschutz je ein Satz (`photoShort`, `photoData` DU/IHR, `#legal-photo`: für eine Zeichnung gilt dasselbe wie
  für ein Foto) – keine Tippzeit-Wörter. E2E 7w (nach 7v; eigenes Blatt, wird gelöscht; `DRAW_SHOTS_OUT=<Ordner>` speichert Bildschirmfotos): Maus
  (nur linke Taste), Farben, dick, Radierer, Rückgängig, Stift und Finger als Pointer Events (Handballen), Alles löschen, Ersetzen abgebrochen,
  speichern/ändern, Neuladen, Abgabe-Dialog, D1 mit `drawn`, Lösungs-PDF 1280 × 960, Lehrkraft, Live mit zwei Geräten (Sperre, Zeichnung, Zustand).
- **Antwortart Lückentext** (Wunsch der Lehrkraft vom 29.11.2026; Entscheidungen: beurteilt nur über das KI-Feedback – keine Sofortprüfung –,
  Ablenker optional, Antippen + Ziehen, auch in Unterricks): `{type:"gap", mode:"bank"|"free", parts:[gaps+1 × Text], gaps:[{a, alts?}], extra?}`
  (`validateGap` in lib.js, `LIMITS.gapCount` 40, `gapText` 4000, `gapWord` 80, `gapAlts` 5 nur "free", `gapExtra` 20 nur "bank"; „[“/„]“ → „(“/„)“,
  in Wörtern „|“ → „/“). `teacherAnswer` ganz, `publicAnswer` per `gapOut(a, false)` **nie die Lösungen** – mit Bausteinen `bank` = alle Lösungen und
  Ablenker alphabetisch. Der Auftrag an die KI bleibt (optional); `wantsFeedback` ist beim Lückentext **immer** wahr (auch ohne Auftrag; `aiTasks`,
  `ckWants` im Browser ebenso). Prompt (ai.js): im Block der Aufgabe (gecachter Teil, nicht im System-Prompt – Blätter ohne Lückentext bleiben
  byte-gleich) „Lückentext (mit vorgegebenen Bausteinen|ohne Vorgaben) – `GAP_RULE_BANK`/`GAP_RULE_FREE`“ (ohne Vorgaben: Synonyme und Wörter mit
  gleicher Bedeutung gelten, kleine Rechtschreibfehler machen ein passendes Wort nicht falsch), der Text mit „[Lücke n]“ (`gapPromptText`), bei
  Bausteinen „Vorgegebene Bausteine“, „Lösungen der Lehrkraft“ (`gapSolutionText`, „(ebenfalls richtig: …)“), ohne Auftrag `GAP_BRIEF`; die Antwort
  mit „Antwort als Lückentext: je Zeile „Lücke n: eingesetztes Wort“ …“. Ob das richtige Wort genannt wird, regeln die System-Prompts (vor der
  Abgabe nur mit Erlaubnis des Auftrags, final immer). Checklisten-Prompt: nur der Text mit nummerierten Lücken, **nie die Lösungen**. Mock:
  `gapSolutions`/`mockGap` („Lücke n stimmt.“ / „Lücke n: prüfe das Wort noch einmal.“). **Browser:** Block `/* GAP:BEGIN` … `/* GAP:END */` (reine
  Funktionen, `test/unit/gap.test.mjs`): `GAP_LIMITS` (= LIMITS), `gapParse(src, bank)` (Schreibweise des Blatt-Editors und von Unterricks: Lösung in
  eckigen Klammern, weitere richtige Wörter mit „|“ – nur ohne Vorgaben; Meldungen in Sie-Form), `gapSource`, `gapExtras`, `cleanGap(a, full)`,
  **Textform** `gapText`/`gapVals` (je gefüllter Lücke „Lücke n: Wort“, leere fehlen, alles leer `""`), `gapFilled`/`gapReadable` (lesbar mit „[Wort]“
  bzw. „[___]“ – PDF-Dateien über `gapParts`/`gapPartsOf`), `gapPlace` (Bausteine je Lücke, jeder einmal), Texte `GAP_HINT_FREE`/`GAP_HINT_BANK`/
  `GAP_BUILDER_HINT`/`GAP_MODE_TEXT`. `gapWidget` (`div.gapw#a-n`, `p#gh-n`, `.gapw-text` mit `input.ginput` je Lücke bzw. `button.gslot` + `.gbank`
  mit `button.gchip` (`aria-pressed`), Antippen Baustein → Lücke, gefüllte Lücke antippen legt zurück, Ziehen per Pointer Events ab `TAP_SLOP`
  mit `.gghost`, Esc hebt die Wahl auf, `_apply` für die Live-Gruppenarbeit, `_typed` an den Feldern → `liveInput` getippt). `NO_TYPING_KINDS`/`TT_UNTYPED`
  enthalten "gap" (keine Tippzeiten), Einfügen ist erlaubt (`answerOf` kennt `input.ginput`, markiert wird dort nichts – keine Tippzeiten), `autoGrow` nur für Textfelder; Knopf „KI-Feedback nur
  zu dieser Aufgabe“ auch beim Lückentext. Blatt-Editor: Option „Lückentext“ (`.bans-gap`: Radios `.bgap-mode` ohne Vorauswahl – `b-gen` verlangt die
  Wahl –, `#bg-n` Text, `#bx-n` Ablenker nur mit Bausteinen, `.bgap-stat` „n Lücken erkannt.“ bzw. die Meldung), `GAP_SOL_TEXT` unter dem (sichtbaren)
  Auftrag. Lehrkraft: `gapSpecDom` (Blattdetails: Lösungen `.gsol` „[n: Wort / Synonym]“, Ablenker), `answerDom` (`.gfill`/`.gempty`), Sicherung (Datensatz
  samt Lösungen, sichtbar in Klammer-Schreibweise), Vorlage/Import (`builderAnswer` → `gapSource`). Lösungs-, Zwischenstand- und Live-PDF zeigen den
  Text mit den Einträgen, das analoge Arbeitsblatt `analogGap` (nummerierte Schreiblinien, mit Bausteinen „Bausteine: …“ alphabetisch). `#sheet-meta`
  „Beim Lückentext füllst du die Lücken direkt im Text.“ Datenschutz unverändert (dieselben Daten wie eine Textantwort). E2E 7v (eigenes Blatt, wird
  gelöscht; `GAP_SHOTS_OUT=<Ordner>` speichert Bildschirmfotos). Unterricks übernimmt den Block GAP per `scripts/fbanalog-sync.mjs` und vergleicht seinen
  eigenen `fbGapParse` damit.
- **Argumentationswippe und Bewertung (Wunsch der Lehrkraft vom 07.12.2026: „… ein Feibeitsblatt mit Argumentationswippe …, wo jeder Schüler
  in Einzelarbeit dran arbeiten kann. Dabei soll die Argumentationswippe im Feibeitsblatt immer auf zwei Aufgaben verteilt sein …“; Entscheidungen:
  Operator „bewerten“ (Sach- + Werturteil; der Infokasten sagt, was bei „beurteilen“ anders wäre), Infokasten vorausgefüllt und änderbar, auch live
  in Gruppen, in Unterricks beides – Präsentations-Wippe und Feibeitsblatt-Wippe):** **Antwortart** `{type:"wippe", q}` (`validateAnswerSpec`: `q` =
  Urteilsfrage per `cleanLine`, Pflicht, ≤ `LIMITS.wippeQuestion` 240; unbekannte Felder entfallen; ≤ `LIMITS.wippeTasks` 3 je Blatt in
  `validateSheetInput`; `wippeOut` in `teacherAnswer`/`publicAnswer` – es gibt keine Lösung). **Textform** (Zwischenstand, Erstversuch, Abgabe, Live-Wert,
  `/api/feedback`): je Argument eine Zeile `Pro (+2): Argument` bzw. `Contra (−1): Argument` (Gewicht ±1…±3, Minus U+2212, der Server nimmt auch „-“;
  Vorzeichen muss zur Seite passen; ≤ `LIMITS.wippeArgs` 24 × `wippeArg` 300). **KI-Feedback immer** (auch ohne bestätigte Checkliste, `checkKind` →
  `"wippe"`, kommt als `{kind:"list"}` zurück): Punkte = `WIPPE_FIXED` (ai.js, Wortlaut im Browser gleich: „Auf der Pro-Seite deiner Wippe liegen
  mindestens zwei Argumente.“, „Auf der Contra-Seite …“, „Jedes Argument liegt auf der passenden Seite: …“) + bis zu `LIMITS.wippeCheckPoints` 5
  eigene der bestätigten Checkliste (`validateChecklist(raw, n, small)` – `small` = Nummern der Wippen aus einer SQL-Abfrage, Meldung „Aufgabe n:
  höchstens 5 eigene Punkte.“; `ckMaxOf` im Browser). Die beiden Zählpunkte entscheidet der Server ohne KI (`wippePrecheck`, `WIPPE_MIN` 2), alle
  übrigen die KI (`checkPlan`/`checkResult`, „Checkliste (Punkte 3, … – die Zahl der Argumente je Seite prüft Feibeitsblatt selbst)“); im Prompt
  `wippeBlock` (Urteilsfrage, Regel: persönliche Gewichtung nie beurteilen) und die Antwort als `wippeAiText` – **nur „Pro: …“/„Contra: …“, nie das
  Gewicht** (Unit-, Smoke- und E2E-Test prüfen das). Hinweise: dieselben Punkte (`routeHint`, sonst 409 `checklist_changed`). Lösungsteil: keine
  Musterlösung (`soEditable` ohne Wippe; im Prompt nur als Zusammenhang). `GET /api/sheet/:code/checklist` setzt je Wippe `wippe: true` (die
  Checklisten-Seite stellt `WIPPE_FIXED` voran), `ckTasks` der Lehrkraft enthält die Wippen. Mock: `WIPPE_SIDE_START`/`mockWippeSideOk` (falsch,
  wenn ein Argument „falsche Seite“ enthält). **Block `/* WIPPE:BEGIN` … `/* WIPPE:END */`** (reine Funktionen nach GAP, `test/unit/wippeui.test.mjs`):
  `WIPPE_LIMITS` (= LIMITS), `WIPPE_WEIGHTS`, `wippeLine`/`wippeText`/`wippeItems` (Textform ↔ Liste; gleiche Regeln wie `wippeArgs`), `wippeSum`/
  `wippeTilt`/`wippeTiltText`, Geometrie und Farben wie in Unterricks (`WIPPE_GEO`, `WIPPE_COLORS`, `wippeLayout`, `wippeDraw(ctx, …)` – zeichnet auf
  ein Canvas, auch für das Bild), alle Texte (`WIPPE_TEXT`, ohne Tippzeit-Wörter), `WIPPE_SPEC_TEXT`, Notfall-PDF (`WIPPE_ANALOG_COLS`/`_ROWS`/`_HINT`),
  und die vorausgefüllten Teile des Paares: `WIPPE_TASK_TEXT(q)`, `WIPPE_JUDGE_TEXT(q)`, `WIPPE_JUDGE_POINTS` (7 Vorschläge = `WIPPE_JUDGE_SOL`),
  `WIPPE_BOX` (blau, Titel `WIPPE_BOX_TITLE` „So bewertest du eine Frage (Operator „bewerten“)“: Definition nach der Operatorenliste Hessen, Aufbau
  Einleitung → Kriterien → Abwägung → Sachurteil → Werturteil → Fazit, Sach- und Werturteil, Tipps, „Hieße der Operator „beurteilen“ …“; Quellen im
  Kommentar: Operatorenliste Landesabitur 2027 FB II, KCGO PoWi 21.04.2026 – **ohne Tippzeit-Wörter**, auch nicht „misst“/„gemessen“), `WAAGE_SVG`/
  `WAAGE_ALT` (eigene Zeichnung). **Schüler:innen** (`wippeWidget`, `S.tas[i]._kind` "wippe", `div.wippew#a-n`): Urteilsfrage, Hinweis `#wh-n`,
  Grafik `.wippe-graphic` (SVG per DOM, role img, aria-label mit Neigung), Neigung/Zahl `#wt-n`, Formular `#wa-n` (Argument) + `#ww-n` (Gewicht,
  Pflicht) + `.wippe-add` „Zur Wippe hinzufügen“ (Ändern: `.wippe-cancel`, „Änderung speichern“), Listen `.wippe-lists` (Pro/Contra, je Argument
  „Ändern“/„Entfernen“ mit Rückfrage), `.wippe-dl` „Argumentationswippe als Bilddatei herunterladen“ (PNG, `wippeFileName`), Statuszeile `.wippe-stat`.
  Keine Tippzeiten (`NO_TYPING_KINDS`/`TT_UNTYPED`), kein LanguageTool, Knopf „KI-Feedback nur zu dieser Aufgabe“ wie bei Text/Tabelle/Lückentext.
  Live: `answerChanged` mit `typed` falsch → sofort `set` (mit `base`; fast gleichzeitige Änderung → `deny stale`, `LIVE_HINT_STALE`, die andere gewinnt),
  `liveApply` → `_apply(text)`. **Abgabe:** `submitAll` → `wippeImagesOf` (je Wippe `wippeJpeg`: Canvas → JPEG ≤ `WIPPE_IMG_BYTES` 160 KB) →
  `answers[i].photo` (data:-URL wie ein Foto) + `answers[i].wippe: true`; Umschlag gegen `PHOTO_ENV_MAX`, wenn das Blatt eine Wippe hat
  (`sheetWippeCount`); passt er nicht, erst ohne Tippzeiten, dann ohne die Bilder der Wippen (`dropWippeImages`) – die Textform bleibt. Zwischenstand
  und Erstversuch tragen kein Bild. Lösungs-PDF: das Bild in der grauen Fläche, blauer Kasten mit `WIPPE_FIXED` + eigenen Punkten, kein grüner
  Kasten. Lehrkraft: `photoDetailDom(…, "wippe")` unter der Antwort („Argumentationswippe zu Aufgabe n – vergrößern“, „Argumentationswippe
  herunterladen“, `Feibeitsblatt-Wippe-…-Aufgabe-n.jpg`), `answerSpecDom` mit `WIPPE_SPEC_TEXT`, Checklisten-Editor mit den festen Punkten als
  Hinweis (`CK_WIPPE_NOTE`) und ≤ 5 eigenen. Notfall-PDF `analogWippe` (leere zweispaltige Tabelle). **Blatt-Editor:** Option „Argumentationswippe“
  (`#bt-n`, Feld Urteilsfrage, `bAnsView` zeigt eine leere Wippe), `NOTE_SOL_TEXT.wippe` (eigene Punkte freiwillig, keine Musterlösung);
  `#b-add-wippe` „+ Argumentationswippe hinzufügen“ → `#b-wippe-panel` (`#b-wippe-q`, `#b-wippe-go` „Wippe und Bewertung anlegen“, `#b-wippe-err`):
  leere Aufgaben-Zeilen am Ende weichen, dann `addRow(WIPPE_TASK_TEXT(q), "", …, {type:"wippe", q})`, `addBoxRow(WIPPE_BOX)`, `addRow(WIPPE_JUDGE_TEXT(q),
  WIPPE_JUDGE_SOL, [Waage], …, [{...WIPPE_JUDGE_VIDEO}])` – die Waage (`waageImage`: SVG → PNG → wie ein Bild, `mode:"thumb"`, Beschreibung `WAAGE_ALT`) lädt
  „Code generieren“ hoch; scheitert sie, ohne Bild mit Hinweis. `WIPPE_JUDGE_VIDEO` (Block WIPPE, Wunsch der Lehrkraft vom 08.12.2026: ihr Erklärvideo
  `{id: "ET63ODfFmPo", title: "Operatoren in der Sekundarstufe II: Bewerten"}`, Titel wie auf YouTube) steht vorausgefüllt in der Bewertungsaufgabe –
  entfernbar wie jedes Video, nur bei neu angelegten Paaren (keine Nachrüstung gespeicherter Blätter); es gelten die Regeln der YouTube-Videos
  (Platzhalter, erst nach Klick geladen, Datenschutzsätze zu YouTube erscheinen damit bei jedem solchen Blatt). Die Bewertungsaufgabe ist eine gewöhnliche Textaufgabe (KI-Feedback erst mit bestätigter Checkliste;
  die Vorschläge füllen den Editor vor). Vorlage, Sicherung (Datensatz `answer`, sichtbar „Antwortart: Argumentationswippe – Urteilsfrage …“) und
  Import tragen die Wippe mit. **Datenschutz:** Texte für Schüler:innen unverändert (die Wippe ist eine Antwort; an die KI weniger als bei einem Text –
  ohne Gewichte; das Bild nur verschlüsselt in der Abgabe). **Tests:** Unit `wippeui.test.mjs` (Block, Grenzen = Server, Textform gegen `wippeArgs`,
  Zeichnen, Texte ohne Tippzeit-Wörter, das Paar wie der Blatt-Editor es anlegt gegen `validateSheetInput`/`validateChecklist`, Waage), lib/ai/worker
  (Validierung, Prompt ohne Gewichte, Zählpunkte, Hinweise, Grenze der eigenen Punkte, große Umschläge), Smoke-Schritt „Argumentationswippe“, E2E 7wa
  (nach 7w; eigenes Blatt, wird gelöscht; `WIPPE_SHOTS_OUT=<Ordner>` speichert Bildschirmfotos). **Bekannte Grenze:** live kann ein fast gleichzeitig
  hinzugefügtes Argument eines anderen Geräts verloren gehen (Hinweis `LIVE_HINT_STALE`, neu eintragen).
- **Tippzeit-Messung (nur im Browser; Server, KI und Lösungs-PDF unverändert; nur Einzelarbeit):** **Partner- und Gruppenarbeit misst
  nie Tippzeiten** (Entscheidung des Betreibers vom 24.11.2026 – mehrere schreiben am selben Text; auch im Rückfall ohne Live-Verbindung
  und bei weitergeschriebenen älteren Gruppen-Ständen): `ttMeasured(sh, group)` ist für Gruppen falsch (kein `TT_SHORT`, kein Abschnitt
  „Widerspruch …“, kein Schalter – weder auf „Eure Angaben“ noch beim Dazuschalten noch im Schreibbereich), `ttOff()` = `S.ttOptOut ||
  isGroup(S.person)` (Capture-Listener `input`, `ttSync`, `answersNow`; `openEditor`/`liveOpenEditor` rufen für Gruppen `ttResetAll(false)`,
  neue Tabellenzellen bekommen `_tt = null`), Erstversuch und Abgabe tragen `ttGroupPayload()` = `{v:1, omitted:"live"}` (Live-Gruppenarbeit)
  bzw. `{v:1, omitted:"group"}` (ohne Live-Verbindung an einem Gerät); `ttCleanPayload` lässt beide durch, `ttDetail` → `TT_LIVE_NOTE`
  „Tippzeiten: ohne Messung (Live-Gruppenarbeit).“ / `TT_GROUP_NOTE` „Tippzeiten: ohne Messung (Partner- oder Gruppenarbeit).“ (`#t-tt-hint`
  nennt beides). Die Gruppen-Fassungen `TT_SHORT(true)`, `TT_SWITCH_IHR`, `TT_OPT_ON_G` … bleiben im Code, werden aber nicht mehr gezeigt.
  Alles Folgende gilt für die Einzelarbeit: je `textarea.answer`/`textarea.tcell` (nie
  Weltkarte oder Foto – `NO_TYPING_KINDS`) `el._tt = {text, recs:[{t, g?}], undo, lastDel, ver}` (`ttNew`); Zeitpunkt `performance.now()` im Capture-Listener
  `input` (`_evTs`/`_evType`, vor jedem frühen `return`; nie `Date.now` – E2E 3e hält ihn fest), Abgleich `ttSync` (über
  `ttSyncSafe` als erste Zeile von `answerChanged`, Netz im `compositionend`) → `ttApply`: Präfix/Suffix wie `inserted` (`ttDiff`,
  nie ein Ersatzzeichen-Paar teilen; `selectionEnd` wählt bei gleichen Nachbarn – „aa“ → „aaa“ – die getippte Stelle),
  `deleteCompositionText` übersprungen; alle Einheiten eines Ereignisses gleicher Zeitpunkt → erstes gemessen, weitere 0 ms =
  rot (wie im Feiditor; so beschlossen); `historyUndo`/`Redo` holen die Zeiten gelöschter Abschnitte zurück (Puffer
  `TT_UNDO_MAX` 20, `TT_UNDO_CHARS` 2 × 8100, der neueste bleibt immer). In `input` nichts Schweres: kodiert wird beim
  Speichern/Senden (`ttB64Of`, gemerkt je Stand; Tabellen `_ttTable`/`_ttKey`/`_ttRestore` je Zelle). **Format v1:** je
  UTF-16-Einheit der Textform ein Byte – 0–70 = ms (`Math.ceil`), 71 `TT_SLOW` = mehr/erstes Zeichen/unbekannter
  Vorgänger/negativer Abstand, 254 `TT_PASTE` = eingefügt (seit dem 02.12.2026, auch Leerraum darin), 255 `TT_NONE` = ohne Messung (Leerraum
  außer Leerzeichen – Leerzeichen und geschützte Leerzeichen, `ttSp`, werden seit dem 02.12.2026 gemessen –, Tabellenkopf/„ | “/
  Zeilenumbruch, wiederhergestellter Text ohne Daten); jeder andere Wert oder eine andere Länge → ganze Antwort ohne Messung (`ttDecode`; ältere
  Lehrkraft-Seiten kennen 254 nicht und zeigen solche Antworten ohne Färbung); **Einfügen** (Wunsch der Lehrkraft vom 02.12.2026; Entscheidungen
  des Betreibers: Teil der Tippzeit-Messung – nach einem Widerspruch und in Gruppen nichts markiert, Einfügen bleibt erlaubt –, nicht im
  Zwischenstand – nach einem Neuladen gilt auch eingefügter Text als „ohne Messung“, hingenommen –, Kurzsatz erweitert): der Capture-Listener
  `input` merkt `_evPaste = pastedInput(type, prev, next)` (`PASTE_TYPES` insertFromPaste/-PasteAsQuotation/-Drop/-Yank, `typedTooBig` bei
  Tipp-Eingabearten – z. B. ein Gboard-Clip –, mehr als `MAX_JUMP` 20 Zeichen ohne bekannte Art, eine Komposition über `MAX_COMPOSED` 2000),
  `ttSync` → `ttApply(…, paste)` → Einheiten mit `p` → 254; ein im Feld verschobener eigener Abschnitt (deleteByDrag + insertFromDrop) behält seine
  Zeiten, Rückgängig holt `p` mit zurück; das erste Zeichen danach misst den Abstand zum Einfügen; Zellen: eine Leerraum-Folge wird ein Leerzeichen mit
  dem Wert ihrer ersten Einheit (`ttCellText`); Base64 (`ttEncode`,
  ≤ `TT_B64_MAX` 10 800). Längere Pausen nur als 71, nie Uhrzeiten (Datensparsamkeit). Klassen `ttClass` ≤ 15 rot (`TT_RED_MS`),
  ≤ 70 gelb, sonst grün; Rot-Anteil `ttShare` je Graphem (`ttGraphemes`: `Intl.Segmenter` erst bei Bedarf und mit
  `typeof`-Prüfung, sonst Rückfall) mit dem Wert der ersten Einheit, ohne Leerraum/255, eingefügte Zeichen zählen als rot und dazu als `p`
  (`pPct`), `Math.round`, ab `TT_HIGH_PCT` 50 % (`>=`, `ttHigh`) „– hoch“. **Zwischenstand** (nur mit `TT_KEEP_IN_DRAFT`, eingecheckt aus; localStorage, `heldDrafts`, Zwischenstand-PDF unkomprimiert): `typing:{v:1,
  answers:[B|null], first:[B|null]|null}` im selben Datensatz wie der Text (`draftRecord` über `answersNow` + `ttDraftOut`; Speicher
  voll → einmal ohne `typing`, erst dann `heldDrafts`), gelesen per `cleanDraft`/`openEditor` → `ttCleanDraft` (nur Base64, die
  genau zum gekappten Text passt) → `ttRestore` (eingefrorenes `g`, sonst 255 – nie rot; erst nach allen Texten und `S.first`,
  je Aufgabe in try; kein zusätzliches Speichern), `S.firstTyping` aus demselben `snapshot()` wie `S.first`.
  `TT_KEEP_IN_DRAFT` (eingecheckt `false` – Entscheidung des Betreibers vom 27.10.2026, Annahme: Speichern der Tippzeiten im
  Zwischenstand bräuchte eine Einwilligung nach § 25 TDDDG; die Seite fragt keine ab): `false` = nur im
  Arbeitsspeicher (nach Neuladen oder Import einer Zwischenstand-PDF gilt der Text als „ohne Messung“), `ttDraftStrip` entfernt sie
  beim Laden (`cleanupDrafts`); `true` = auch im Zwischenstand und in der Zwischenstand-PDF – und damit verschlüsselt auch in einem online
  gesicherten Zwischenstand (dessen Hinweise sagen nichts von Tippzeiten: dann anpassen); die Datenschutztexte im Browser und
  `#t-tt-none` folgen dem Schalter (siehe Datenschutz-Angaben), **beim Umlegen README (Tabelle, Rechtsgrundlagen, Abschnitt
  Tippzeiten, Elternbrief, Entwicklung) und diese Datei von Hand anpassen**. **Nutzlast** (Erstversuch/Abgabe, nur verschlüsselt, `payload.v` bleibt 1): `typing:{v:1,
  answers:[{first: B|"="|null, final: B|null}]}` (`"="` = gleicher Text und gleiche Werte wie final, ohne KI-Feedback immer,
  ebenso bei Aufgaben ohne eigenes KI-Feedback;
  Erstversuch `final:null`), nach Widerspruch `ttOptOutPayload()` = `{v:1, optOut:true}`, zu groß `{v:1, omitted:"too_large"}`
  (`sealPayload`: `ttEnvelopeFits` = `validateEnvelope`; `sendSealed`: 413 bzw. 409 → einmal genau dieselbe Nutzlast ohne Werte,
  nichts neu lesen), Rechenfehler `{v:1, omitted:"error"}` – **eine Abgabe scheitert nie an den Tippzeiten**; **nie** in
  `/api/feedback`, `S.lastSubmission`, Lösungs-PDF, `final_env`, keine Anzeige für Schüler:innen. Nach der Abgabe hält die Seite keine
  Tippzeiten mehr: Die angenommene Nutzlast wird nicht gemerkt (nach der Abgabe wird nichts nachgereicht),
  `S.firstTyping` wird `null`. **Lehrkraft:** `loadSubs` → `ttCleanPayload`
  (eigenes try/catch; → `null` | `{optOut}` | `{omitted}` | `{list}`, nur Base64-Form, `"="` nur bei gleichem Text), dekodiert
  erst beim Aufklappen: `buildDetail` → `ttDetail(p, types, n, isFirst, noFb)` (`noFb` Boolean für den ganzen Eintrag oder – KI-Feedback nur
  zu einzelnen Aufgaben, `fbtNoFbList` – je Aufgabe ein Boolean: ohne eigenes Feedback eine Zeile ohne Bezeichnung; die Gesamtzeile ohne
  Bezeichnungen nur, wenn keine gemessene Aufgabe Feedback hat) (`{sum, per:[{first, fin, line}]}`, Zeilen als
  Stücke aus `ttSummary`/`ttPctText`/`ttShareParts` – bei Tabellen nur die Zellen), `ttDom`/`answerDom(…, codes, info)` (Spans
  `tt-r|tt-y|tt-g` = Schriftfarbe der Zeichen, `tt-p` = eingefügt (rote Schrift auf gelbem Textmarker), `tt-sr|tt-sy|tt-sg` = Leerzeichen als Textmarker
  in ihrer Farbe (eingefügt `tt-sr`), ohne title/aria; `textContent` der Zelle = Antworttext – Tests lesen ihn; `ttSegmentsCut`: mehr als `TT_SEG_MAX`
  6000 Abschnitte → Gelb+Grün zusammen, dann nur Rot und Eingefügtes, dann keine Färbung, `ttCutNote` sagt es), `p.dtt` je Aufgabe
  („Tippzeiten – Rot-Anteil: erste Eingabe 41 % (von 29 Zeichen) · nach dem KI-Feedback 36 % (von 33 Zeichen)“; ohne KI-Feedback
  ohne Bezeichnung, Erstversuch nur die erste; teilweise „(von 150 Zeichen; 320 ohne Messung)“, mit eingefügtem Text „(von 50 Zeichen; 40 % eingefügt)“; hoch als `span.tt-high`; bei
  ≥ 90 % 0-ms-Rot `TT_ZERO_NOTE` „… (z. B. Wortvorschlag, Wischen, Autokorrektur, Diktat oder ein übernommener Korrekturvorschlag des
  Browsers).“ – ein per Rechtsklick übernommener Vorschlag der eingebauten Rechtschreibkorrektur (`spellcheck="true"`) kommt als ein
  `insertReplacementText`, also rot; so nennen ihn auch Legende, `#t-tt-hint`, `TT_PURPOSE` und README), `p.dtt-sum` je Eintrag nach `.dmeta`/`.dgroup` („Tippzeiten – Rot-Anteil über alle Aufgaben:
  erste Fassung … · abgegebene Fassung …“, „Tippzeiten: ohne Messung (älterer Stand).“, `TT_OPTOUT_NOTE` „Tippzeiten: ohne Messung
  (widersprochen).“, „Tippzeiten: nicht übermittelt – die Abgabe wäre sonst zu groß gewesen.“, „Tippzeiten: nicht übermittelt
  (technischer Fehler beim Senden).“; Blatt nur mit Weltkarten: keine Zeile); der Rot-Anteil steht **nie in der Liste** (keine
  Verdachtsrangliste, 5 `th` bleiben). `#t-tt` nach `#t-subs-legend` (sichtbar mit lesbaren Einträgen und einer gemessenen
  Aufgabe): `#t-tt-legend` („… ohne Färbung = Text ohne Messung (z. B. ältere Stände oder nach einem Widerspruch) …“; ohne
  `TT_KEEP_IN_DRAFT` setzt das Skript `#t-tt-none` auf „… oder vor einem Neuladen der Seite geschrieben – der Zwischenstand speichert
  keine Tippzeiten“),
  `#t-tt-hint` („Die Färbung zeigt nur, wie schnell Zeichen eingegeben wurden – nicht, wer sie verfasst hat. … Nutzen Sie die
  Färbung `TT_USE`. Schüler:innen können der Messung widersprechen: Die Kurzfassung des Datenschutzhinweises nennt die Messung in
  einem Satz, im ausführlichen Hinweis („Alle Informationen zum Datenschutz“) steht im Abschnitt „Widerspruch gegen die
  Tippzeit-Messung“ der Schalter „…“. Nach einem Widerspruch steht in den Details „ohne Messung (widersprochen)“ – das ist ihr Recht
  und kein Anlass für einen Verdacht.“; Ursachen auch „durch einen per Rechtsklick
  übernommenen Korrekturvorschlag des Browsers“), `#t-tt-off` „Färbung aus“ (`aria-pressed` =
  aus, `T.ttOff` je Sitzung, `applyTtOff` → Klasse `tt-off` an `#t-subs`, gilt auch für neu gebaute Details; `logout` setzt
  zurück). Seit dem 02.12.2026 (Wunsch der Lehrkraft) Schriftfarben `--tt-rf/-yf/-gf`
  (≥ 5:1, Rot – auch Eingefügtes – zusätzlich unterstrichen), Textmarker `--tt-r/-y/-g` nur für Leerzeichen und (gelb) für eingefügten Text; vorher
  Textmarker für alle Zeichen. **Zweck überall derselbe Wortlaut**
  (`TT_USE` im Block, Hinweis, README): „nur als Anlass für ein Gespräch über die Arbeitsweise – nicht für Noten und nicht bei einem
  Täuschungsverdacht“ – kein Text darf einem anderen widersprechen; LanguageTool schreibt nie ins Feld – nie als Ursache für Rot
  nennen. **Widerspruch (Art. 21 DSGVO):** Schalter = Checkbox mit Label `TT_SWITCH_DU` „Tippzeiten für dieses Feibeitsblatt nicht
  messen“ (Wortlaut vom Betreiber vorgegeben; Angaben-Bildschirm einer Gruppe: `TT_SWITCH_IHR` „Tippzeiten für euer Feibeitsblatt
  nicht messen“, Einleitung „… es genügt, wenn eine oder einer von euch das möchte:“), per `aria-describedby` zwei Absätze:
  Wirkung `TT_SWITCH_EFFECT(g, withAi, keep)` (verwerfen „– auch in deinem Zwischenstand“ nur mit `TT_KEEP_IN_DRAFT`; Erstversuch
  ersetzt, „die alte Fassung bleibt verschlüsselt noch `BACKUP_DAYS` in der Datensicherung der Datenbank“; „ohne Messung
  (widersprochen)“ – „das ist dein Recht und für deine Lehrkraft kein Anlass für einen Verdacht“; zurücknehmen = ab dann) und
  Geltungsbereich `TT_SWITCH_SCOPE(g, withAi, keep)` („Der Haken gilt für deine Bearbeitung auf diesem Gerät und für
  Zwischenstand-PDF-Dateien, die du danach sicherst.“, anderes Gerät bzw. nach „Abbrechen und Zwischenstand löschen“ erneut
  setzen, ältere PDF behält die Werte (nur mit keep), ein Erstversuch von einem anderen Gerät → Lehrkraft, „Nach der Abgabe lassen
  sich die Tippzeiten nur zusammen mit deiner ganzen Abgabe löschen – wende dich für einen Widerspruch dann an deine Lehrkraft
  oder an den Betreiber.“) – der Server kennt die Person nicht, der Widerspruch steht nur im Zwischenstand. Rückmeldung
  `p.ttopt-st` `role="status"` direkt unter dem Schalter (`TT_OPT_ON` „Widerspruch eingetragen: Auf diesem Gerät misst diese Seite
  bei diesem Feibeitsblatt keine Tippzeiten mehr.“/`TT_OPT_ON_G`/`TT_OPT_OFF`/`TT_OPT_TAB`), ganze Zeile `label.ttopt` klickbar
  (≥ 44 px) – `ttSwitchDom` im eigenen Abschnitt `TT_OBJ_HEAD` von `privacyNoticeDom` mit `ttSwitch:"live"` (`#p-privfull`,
  `#privfull-ed`; ids `<id>-ttoff`, `-ttoff-d`, `-ttoff-s`) bzw. `"preview"` (gesperrt, `#pv-preview`); sonst nennt die Oberfläche der
  Schüler:innen die Messung nur im Satz `TT_SHORT` der Kurzfassungen. Ein `change`-Listener am `document` → `S.ttOptOut`: **an** = `ttResetAll(false)` (alle `_tt` und `S.firstTyping`
  verworfen, `S.ttGen++`; `ttSync` misst nicht, `answersNow` liefert `null`), im Schreibbereich sofort `saveDraft` (ohne `typing`,
  mit `ttOptOut:true`); ist ein Erstversuch gesendet → `S.ttResend` → `sendFirstAttempt` ersetzt ihn mit derselben `attempt`
  (UPDATE derselben Zeile) durch einen ohne Tippzeiten (Lauf-Kennung `S.firstSending`, nie zwei gleichzeitig; war einer mit Werten
  unterwegs, gleich danach noch einmal; `S.attempt` gewechselt → nichts anfassen; Fehler nur `console.warn` ohne Inhalte,
  `ttResend` im Zwischenstand → beim nächsten Öffnen wie ein nicht gesendeter Erstversuch); **aus** = `ttResetAll(true)` (nur ab
  jetzt gemessen, vorhandener Text 255; ein fälliges Ersetzen bleibt fällig). **Laufende KI-Anfrage:** `snapshot()` merkt
  `ttGen`; hat sich `S.ttGen` bis zur Antwort geändert (an und wieder aus), wird `S.firstTyping` `null` – vorher gelesene Werte
  kommen nie zurück. Während `S.submitting` abgelehnt: Haken springt zurück, `.ttopt-st.late` (Farbe `--orange-ink`, keine
  Erfolgsfarbe) mit `TT_OPT_LATE` („… Scheitert das Senden, kannst du den Haken danach setzen. Nach der Abgabe …“) bzw. beim
  Entfernen `TT_OPT_LATE_OFF`; scheitert das Senden, leert `ttClearLate` im `finally` von `submitAll` die Meldung. Auf dem
  Angaben-Bildschirm gesetzt, gilt er beim Öffnen (`openEditor(true)` aus `personGo`/`groupGo`: `ttChanged = askedOut &&
  !fl.optOut` → **immer sofort speichern**, auch ohne bisherigen Stand – sonst ginge er bei einem Neuladen vor der ersten Eingabe
  verloren; Tippzeiten des Stands verwerfen, gesendeten Erstversuch ersetzen); „Weiterschreiben“ und Zwischenstand-PDF nehmen den
  gemerkten (`ttDraftFlags`: `ttOptOut`, `ttResend` nur mit `firstSent`). **Zwischenstand-PDF hochgeladen:** `importDraftPdf` →
  `ttKeepOptOut(d, local)` (Block TYPING) – ein auf diesem Gerät gespeicherter Widerspruch bleibt (Werte aus der Datei weg; ein
  gesendeter Erstversuch aus der Datei wird ersetzt, ein lokal fälliges Ersetzen derselben `attempt` gilt weiter); ein Import
  nimmt ihn nie zurück. **Zweiter Tab** (gleicher Speicher, gleicher `S.draftKey`): `ttFollowStored(raw)` übernimmt einen
  gespeicherten Widerspruch (`ttStoredFlags` – parst nur, wenn `"ttOptOut":true` im Text steht) beim `storage`-Ereignis und – für
  eingefrorene Tabs – zu Beginn von `saveDraft`, `sendFirstAttempt` und vor dem Bau der Abgabe in `submitAll` (Status `TT_OPT_TAB`,
  bei gesendetem Erstversuch `S.ttResend`); was der Tab selbst zuletzt geschrieben bzw. beim Öffnen gelesen hat (`S.ttLastRaw`,
  gesetzt in `saveDraft`/`openEditor`), zählt nicht – sonst ließe er sich nie zurücknehmen. **Der Widerspruch gewinnt:**
  Zurücknehmen gilt nur in dem Tab, in dem es geschieht (speichert ein anderer Tab danach mit Widerspruch, gilt er wieder).
  **Nach der Abgabe** (`ttFollowStored` endet bei `S.submitted`; der `storage`-Listener kennt nur noch `S.draftKey` im Schreibbereich):
  **Entscheidung des Betreibers vom 08.11.2026** – Folge davon, dass der Browser nie mehr eine Abgabe ersetzt: Trägt ein zweiter Tab, der
  nichts von der Abgabe weiß, danach den Widerspruch ein – oder schon, während dieser Tab die Abgabe sendet (die Werte sind dann schon
  versiegelt; `ttFollowStored` übernimmt ihn hier für einen etwaigen neuen Versuch und zeigt dann `.ttopt-st.late` `TT_OPT_TAB_LATE` „… Für die
  Abgabe, die gerade gesendet wird, gilt er nicht mehr. …“ statt `TT_OPT_TAB`) –, bleiben die Tippzeiten in der angekommenen Abgabe
  (früher reichte `fb2FollowOptOut` die finale Rückmeldung dann ohne Werte nach). Nach der Abgabe lassen sich die Tippzeiten nur zusammen mit
  der ganzen Abgabe löschen – so sagt es `TT_SWITCH_SCOPE` schon; „(nach einem Widerspruch nicht mehr)“ in `TT_ACCESS` stimmt weiter, denn
  diese Seite hält nach der Abgabe ohnehin keine Tippzeiten mehr.
  `startGo` und `resetStudent` setzen zurück, `syncTtBoxes` gleicht alle Schalter an. Reine Helfer zwischen `/* TYPING:BEGIN` und
  `/* TYPING:END */` (dort auch `cellText`/`tableText`/`tableRows` und ihre Spiegel `ttCellText`/`ttTableText`/`ttTableCells`/
  `ttTableLines`; nur `btoa`/`atob`/`Intl`, kein `$`/`S`/`h`/`document`), `test/unit/typing.test.mjs`, E2E 7l und 7m.
- **Blatt-Editor als Schüleransicht (Wunsch der Lehrkraft vom 06.12.2026: „Man soll das Feibeitsblatt in diesem Editor quasi genauso sehen,
  wie die Schüler es sehen würden …, nur mit dem Unterschied, dass jedes Element mit einem kleinen „Stift-Symbol“ versehen ist, durch das man
  dieses Element dann bearbeiten kann.“; Entscheidungen bei der Umsetzung, der Lehrkraft genannt: nur der Blatt-Editor des Feibeitsblatts –
  der Entwurfs-Editor in Unterricks bleibt –, Bearbeiten an Ort und Stelle, Teile nur für die Lehrkraft gestrichelt, „Ergänzen“ je Aufgabe,
  ↑/↓/✕ neben der Aufgabe):** `#tv-builder`: oben `section.bset` „Einstellungen (nicht auf dem Feibeitsblatt)“ (`#b-grade`, `#b-esc`), `#b-soltip`,
  dann `h2#b-sheet-h` „Feibeitsblatt – so sehen es Ihre Schüler:innen“ und `div.bsheet#b-sheet` (Papierfläche) mit dem Titel `#b-title-sec`
  (`#b-title-pen`, `#b-title-done`; leer: „Feibeitsblatt vom …“), `table.builder[role=presentation]` > `#b-rows` (Tests nutzen weiter
  `#b-rows > tr`; Aufgaben `tr.btask`, Infokästen `tr.bbox-row`) und `.badd-row` (`#b-add`, `#b-add-box`). **Abschnitt** (`bSec`/`bSecWire`):
  `div.bsec` > `.bview-wrap` (`.bview` = Ansicht + `button.bpen` mit SVG-Stift, 36 px, Trefferfläche 44 px per `::after`, aria-label/title „<Name> bearbeiten“) und `.bedit` (die
  bisherigen Eingabefelder + `.bdone-row` > `button.bdone` „Fertig“, aria-label „Fertig – <Name>“); `el._sec` mit `setName`, `show`,
  `setOpen(on, focus)`, `open`, `empty`, `first()`, `fallback()`, `pens`, `onToggle`. Offen: Klasse `.editing`, Ansicht verborgen; „Fertig“ baut
  die Ansicht neu und gibt den Fokus an den Stift (leer: an `fallback()`, z. B. „+ Material hinzufügen“). Namen (`renumber`): „Aufgabenstellung n“,
  „Material zu Aufgabe n“, „Videos zu Aufgabe n“, „PDF-Dateien zu Aufgabe n“, „Bilder zu Aufgabe n“, „Antwortfeld zu Aufgabe n“, „Vorschläge für
  die Checkliste n“, „Infokasten k“, „Titel“. **Die Eingabefelder bleiben immer im DOM** (ids `#bq-n`, `#bs-n`, `#bt-n` …, `tr._…`) – „Code
  generieren“, Vorlage, Import und Prüfungen lesen sie wie bisher; `b-gen` zeigt auf ein Feld mit Fehler per `bReveal` (öffnet den Abschnitt,
  setzt den Fokus). Je Aufgabe (`addRow`, `tr._secs = {q, mat, vid, file, img, ans, sol}`, `tr._render`): `.bp-qa` (Beschriftung „Aufgabe n“ +
  Aufgabenstellung `taskTextDom(…, {class:"bp-text"})`), Bilder „Miniatur rechts“ in `.bp-thumbs` (eigener Stift), dann Material (`.bp-material`),
  Videos (`bVidView`: Platzhalter mit `YT_CONSENT`, „Video von YouTube laden“ als Spanne, Link „Video in neuem Tab öffnen“ – nie ein Player),
  PDF-Dateien (`bFileView`), große Bilder, `div.badd` „Ergänzen:“ (`.bmat-add` – verborgen, sobald Material da ist oder der Editor offen –,
  `.bimg-add`, `.bfile-add`, `.bvid-add`; nach dem Hinzufügen öffnet sich der Abschnitt), Antwortfeld `bAnsView` (Textfeld „Deine Antwort …“ +
  „Rechtschreibung und Grammatik prüfen“, Tabelle `table.bp-table` mit Vorgaben `td.tpre` + „+ Zeile“, Weltkarte mit Karten `.bp-mcard` und
  Umriss `bpWorld`, Foto/Zeichnung, Lückentext mit `.bp-gslot`/`.bp-ginput` und alphabetischen Bausteinen `.bp-gchip`, fehlende Variante
  `.bp-err`), in `td.c2.bp-solc` `.bteach` (gestrichelt) mit „Vorschläge für die Checkliste – nur für Sie sichtbar“ als Liste bzw. `.nosol`,
  ↑/↓/✕ in `td.act`. Anfangs offen: ein leerer Titel, eine leere Aufgabenstellung und leere Vorschläge (nicht bei der Weltkarte); alles andere –
  auch bei „Als Vorlage verwenden“ und Import – steht als Ansicht da (`openBuilder` fokussiert dann `#b-title-pen`). Die Ansichten nutzen **eigene
  Klassen `bp-…`**, nie die des Schreibbereichs (`.task`, `.task-text`, `.task-material`, `.yt-load`, `.filebtn`, `.tbox`, `textarea.answer`,
  `.tablew`, `.mapw`, `.photow`, `.gapw`, iframes – Tests zählen sie seitenweit) und sind nicht bedienbar (Spannen statt Knöpfen; nur Links öffnen
  sich in einem neuen Tab). Handy (≤ 640 px): schmalere Innenabstände, ↑/↓/✕ in einer 36 px schmalen Spalte daneben, Miniaturen als Reihe über dem Material, kein waagerechtes Scrollen. Tests: E2E-Helfer `bEdit(page,
  n, part)`/`bDone` (`part` q, mat, vid, file, img, ans, sol, box, title), E2E 7y (`BUILDER_SHOTS_OUT=<Ordner>` speichert Bildschirmfotos).
- **Live-Bearbeiten veröffentlichter Blätter (Wunsch der Lehrkraft vom 07.12.2026: „Als Lehrkraft soll man veröffentlichte Feibeitsblätter live
  bearbeiten können. Die Feibeitsblätter der Schüler sollen alle 10 Sekunden nach einer aktualisierten Version des Feibeitsblattes im Hintergrund
  schauen … Während die Lehrkraft eine Änderung vornimmt, ist das Erhalten von KI-Feedback und auch das Abgeben gesperrt.“; Entscheidungen: alles
  änderbar, auch Aufgaben; gesperrt vom Öffnen bis zum Veröffentlichen bzw. Abbrechen (ohne Lebenszeichen endet die Sperre nach 2 min); Checkliste und
  Musterlösung neuer bzw. inhaltlich geänderter Aufgaben neu bestätigen; Abfrage „alle 30 Sekunden, aber nur solange der Tab sichtbar ist und noch nicht
  abgegeben wurde; dazu sofort beim Zurückkehren in den Tab. Eine winzige Anfrage ohne Inhalte.“):** **Feste Kennungen der Aufgaben** (`tid`,
  `TID_RE` `[a-z0-9]{1,16}`): Blätter ohne gespeicherte Kennung gelten nach der Stelle („n1“ … „n30“, `tidsOf` in lib.js = `svTids` im Browser) – so
  liegen auch alle älteren Zwischenstände und Abgaben; erst das Veröffentlichen schreibt `tasks[i].tid` fest, neue Aufgaben bekommen „t“ + 8 Hex.
  **Stand** `sheets.version` (1, jede veröffentlichte Änderung +1), **Sperre** `edit_until`/`edit_token` (32 Hex, zufällig je Blatt-Editor,
  `EDIT_TOKEN_RE`; `LIMITS.editLockMs` 2 min). **Server:** `POST /api/teacher/sheets/:code/edit {token, force?, version?}` beginnt bzw. verlängert
  (Lebenszeichen alle `EDIT_BEAT_MS` 30 s) – fremde, noch laufende Sperre → 409 `edit_busy` mit `until`, `force` übernimmt (Rückfrage „Wird gerade
  bearbeitet“, „Hier übernehmen“), mit `version` nur solange das Blatt diesen Stand hat, sonst 409 `edit_changed` mit `v` und nichts geändert (so
  belegt ein altes Fenster das Blatt nach dem Veröffentlichen aus einem anderen nie wieder); eine neue Bearbeitung löscht nie veröffentlichte Uploads
  einer anderen. `DELETE …/edit {token}` gibt frei (nur mit der eigenen Kennung, löscht deren ungenutzte Uploads; der Browser schickt es auch beim
  Schließen per `keepalive`). `PUT /api/teacher/sheets/:code {token, version, title, tasks:[{tid?, …wie beim Anlegen, images:[ids], files:[ids]}]}`
  (`validateSheetEdit`: Prüfung wie beim Anlegen, das Escape-Feld zählt nicht, eine `tid` nur, wenn es sie gab; Bilder/Dateien = die der Aufgabe in
  ihrer Reihenfolge, schon gespeichert oder für diese Bearbeitung hochgeladen) → 409 `edit_lost` (andere Kennung), `edit_changed` (anderer Stand),
  400 `media_missing`; sonst ein Batch: Blatt (`version+1`, Sperre weg), Bilder/Dateien nach Aufgabe und Stelle neu zugeordnet (nicht mehr genutzte
  gelöscht), Checkliste und Lösungsteil per `remapTaskRecord` (folgen der Kennung; `stale` = Nummern neuer und inhaltlich geänderter Aufgaben –
  `taskFingerprint`: Aufgabenstellung und Material als reiner Text, Vorschläge, Antwortart; Formatierung, Bilder, Videos, Dateien und Infokästen
  zählen nicht) → `{version, title, taskCount, tids, added, changed, removed, ckStale, solStale, videoCount, boxCount}`; danach stößt er die
  Live-Räume des Blattes an (`/sync`). Punkte einer Aufgabe in `stale` gelten nicht (kein KI-Feedback – `aiTasks` –, nicht in `/api/solution` bzw. der
  Lösungs-PDF), bis die Lehrkraft Checkliste bzw. Lösungsteil neu bestätigt (`PUT …/checklist` bzw. `…/solution` mit `sheetVersion` – passt er nicht:
  409 `edit_changed`; ohne `sheetVersion`, z. B. Unterricks, wie bisher). Uploads während der Bearbeitung: `POST …/images` bzw. `…/files` mit `task: 0`
  und `edit: <token>` (nur mit gültiger eigener Sperre, sonst 409 `edit_lost`; für Schüler:innen unsichtbar, zählen zu allen Grenzen); nie veröffentlichte
  räumt `cleanupStatements` nach einem Tag ab (Teil-Indizes `idx_sheet_images_staged`/`idx_sheet_files_staged`). Öffentlich `GET /api/sheet/:code/v`
  → `{ok, v, editing}` (eine Abfrage, keine Inhalte; unbekannte Codes zählen `lookup_miss`); `GET /api/sheet/:code` liefert dazu `version`, `tids`,
  `editing`, die Lehrkraft-Routen `version`, `tids`, `editUntil` bzw. je Blatt `editing`, `GET …/checklist` `version`, `/api/solution` `tids`.
  **Sperre für Schüler:innen** (`sheetGate`): `/api/feedback` (auch Hinweise) und `/api/submit` (stage final) → 409 `sheet_editing` (`MSG.sheetEditing` =
  `SV_EDITING`), nichts gezählt; schickt die Seite einen anderen Stand (`sv`) bzw. – ältere Seite – keinen, obwohl das Blatt geändert wurde, → 409
  `sheet_changed` mit `v`. Ein Erstversuch geht immer durch (er trägt `tids`/`sv`). **Browser der Schüler:innen** (Block `/* SHEETV:BEGIN` … `/* SHEETV:END */`,
  reine Funktionen, `test/unit/sheetv.test.mjs`; Ablauf vor `renderOrphans`): `svStart` beim Öffnen des Schreibbereichs, `svTick` alle `SV_POLL_MS`
  30 s nur bei `svWanted()` (Schreibbereich, sichtbar, nicht abgegeben) und sofort bei `visibilitychange` → `GET …/v` → `svSeen(v, editing)`:
  gesperrt → `#sv-lock`/`#sv-lock2` `SV_EDITING` (KI-Feedback, Hinweise und Abgeben gesperrt, schreiben geht), neuer Stand → `svUpdate` (wartet auf
  laufende Anfrage, Abgabe bzw. Dialog; Felder kurz `readOnly`, `draftRecord(true)` → `useSheet` → `openEditor` mit `importFrom "update"` →
  `svRemapDraft`: Antworten, erste Fassung, KI-Feedback und Prüfungen folgen der Kennung, eine Antwort zu einer entfernten Aufgabe bzw. bei
  geänderter Antwortart (`svSpec`) wird zur **früheren Antwort** (`S.svOrphans`, ≤ `SV_ORPHANS_MAX`, im Zwischenstand `orphans`; Abschnitt
  `#sv-orphans` „Frühere Antworten“ mit `textarea#svo-k` schreibgeschützt und „Frühere Antworten ausblenden“ – nie abgegeben); Ausschnitt und Fokus
  über die Kennung (`svKeepView`/`svRestoreView`), Hinweis `#sv-note` (`svNoteText`), Markierungen `span.sv-badge` „neu“/„geändert“ (`S.svMarks`).
  409 `sheet_editing`/`sheet_changed` beim Senden → `svAfterErr` (Sperre bzw. Neuaufbau), Blatt gelöscht → `SV_GONE`. Der Zwischenstand trägt `tids`,
  `specs`, `sv` (ältere ohne: Stelle); die Nutzlast von Erstversuch und Abgabe `tids` und `sv`. **Live-Gruppenarbeit:** der Raum kennt `sv`/`tids`
  (`init` beim Anlegen), passt beim `/sync` bzw. beim Verbinden mit neuerem `?sv=` (`liveWsUrl`) seine Schlüssel `a<i>`/`f<i>` per Kennung an
  (`syncSheet`, `SHEET_LAYOUT_SQL`; gelöschte Aufgaben entfallen – live gibt es keine früheren Antworten) und schließt alle Verbindungen mit 4412; die
  Geräte bauen per `svLiveRebuild` neu auf (eigene ungespeicherte Eingaben bleiben). **Lehrkraft:** `#t-live-edit` „Live bearbeiten“ in den Blattdetails
  → `startLiveEdit` (POST edit, frischer `GET` des Blattes, Bilder als Vorschau) → `openBuilder(…, edit=true)`: `#b-h1` „Feibeitsblatt live
  bearbeiten“, `#b-edit-note` (`editNote`), `#b-set` verborgen (Jahrgangsstufe und Escape-Room nicht änderbar), `#b-gen` „Änderungen veröffentlichen“,
  `#b-edit-cancel` „Bearbeitung abbrechen“ (`editCancel`, auch `#b-back`), `tr._tid`; `b-gen` → `editPublish` (neue Bilder/Dateien per `uploadOne`
  mit `edit`, ein Bild mit geänderter Anzeigeart bzw. Beschreibung wird neu hochgeladen, dann PUT; vorher ein laufendes Lebenszeichen abwarten) →
  Übersicht mit `#t-export-status` „Änderungen veröffentlicht (Fassung n). …“ samt „Bitte bestätigen Sie Checkliste und Musterlösung der Aufgabe(n) …
  neu …“. Verloren (anderes Fenster, `edit_busy`/`edit_changed` beim Lebenszeichen, `edit_lost` beim PUT) → `editLost`: Hinweis mit „Bearbeitung hier
  wieder übernehmen“ (`editRetake`, mit `version`; passt der Stand nicht: `EDIT_CHANGED_NOTE`). `logout` und `pagehide` geben frei. Liste: `.editbadge`
  „wird bearbeitet“, Blattdetails „live geändert (Fassung n)“. Checklisten-/Lösungsteil-Editor: `.ckstale` an Aufgaben in `stale`, Zustandstext „Neu zu
  bestätigen …“, `sheetVersion` beim Speichern (passt er nicht: „Das Feibeitsblatt wurde inzwischen live geändert. …“). Abgaben: `loadSubs` →
  `svAlignPayload` (Antworten nach `p.tids` auf die heutigen Aufgaben; `svAdded`, `svGone` nur mit Inhalt) → `svDetailDom` „Dieser Eintrag gehört zu
  einer früheren Fassung …“; Lösungs-PDF aus der Übersicht und nach der Abgabe über `svAlignSol`. Datenschutztexte für Schüler:innen unverändert (die
  Abfrage enthält nur den Code; README „Was wohin gesendet wird“). **Bekannte Grenzen:** gecachte ältere Seiten fragen nicht (sie bekommen
  `sheet_changed` beim Senden); Tab-Drosselung kann Lebenszeichen verzögern (dann endet die Sperre nach 2 min, der nächste Klick merkt es). Tests:
  lib/worker/live (Sperre, Stand, Veröffentlichen, Zuordnung, `stale`, Sync des Raums), `sheetv.test.mjs`, `liveclient.test.mjs`, E2E 7z (eigenes
  Blatt, wird gelöscht: Sperre, Verschieben/Ändern/Ergänzen mit Bild, Neuaufbau samt Neuladen, Abgabe der Fassung 1 in der Lehrkraft-Ansicht,
  zweites Fenster übernimmt, entfernte Aufgabe → frühere Antwort, Checkliste neu bestätigen).
- **Material zu Aufgaben:** formatierter Lehrkraft-Text je Aufgabe, gespeichert im `tasks`-JSON als `material` =
  Absätze aus Läufen `{t, f?, h?}` (`f` ⊆ `"biu"` in dieser Reihenfolge, `h` = http(s)-Link). **Nie HTML**
  speichern oder rendern: `validateMaterial` (lib.js) normalisiert und prüft (`LIMITS.material` 8000 Zeichen,
  `materialParagraphs` 200, `materialRuns` 600, `materialLinks` 60, `cleanHref` nur http/https, sonst 400), das
  Frontend baut DOM per `materialDom` (Schüler:innen und Lehrkraft-Ansicht mit `links:true` → `target="_blank"`,
  `rel="noopener noreferrer"`) und serialisiert den contenteditable-Editor mit `serializeMaterial` (nur b/strong,
  i/em, u, Inline-Styles fett/kursiv/unterstrichen – ein ausdrückliches `font-weight`/`font-style` hebt vererbtes
  Fett/Kursiv auf (Google Docs), `a[href]`; Blöcke und `<br>` trennen Absätze, `<pre>` behält Zeilen, Tabellenzellen
  bekommen Abstand; Script/Bilder entfallen). Editor je Zeile (`.bmat-edit`, `execCommand` bold/italic/underline mit
  `aria-pressed` per `syncFmt`, Werkzeugleiste mit einem Tab-Stopp, Link-Dialog `#linkdlg` mit Tab-Falle und
  `applyLink`/`createLink`, ohne Schema wird `https://` ergänzt; Einfügen über `insertMaterialHtml` = DOMParser →
  Modell → DOM, Drop nur als Text an der Mauszeigerstelle). Beide Seiten prüfen vor dem Senden dieselben Grenzen
  (`MAT_LIMITS` = `LIMITS`), `cleanHref` misst die Länge nach der URL-Normalisierung. Links der Schüler:innen tragen
  einen `sr-only`-Hinweis „(öffnet in neuem Tab)“, der ↗-Marker ist nur CSS. Die KI bekommt nur `materialText` (reiner Text ohne Links,
  ≤ 4000 Zeichen je Aufgabe, `MATERIAL_CAP` in ai.js). Antworten liefern `material: []`, wenn keines da ist.
- **Formatierte Aufgabenstellung (`textFmt`):** dieselben Möglichkeiten wie beim Material (fett, kursiv, unterstrichen,
  Links). `tasks[i].text` bleibt reiner Text (≤ 4000; KI, PDF-Dateien, Listen, ältere Seiten), optional `tasks[i].textFmt` =
  Läufe wie `material`. Server: `validateMaterial(raw, n, kind)` mit `FMT_MATERIAL` bzw. `FMT_TASK_TEXT` (Zeichengrenze
  `LIMITS.taskText`, Absätze/Läufe/Links wie Material, Meldungen „Die Aufgabenstellung …“/„… in der Aufgabenstellung“),
  `validateTextFmt`; kommt ein nicht leeres `textFmt`, wird `text` daraus abgeleitet (`materialText`: Absätze mit „\n“,
  ohne Link-Adressen), danach gelten die Regeln für `text`; gespeichert wird `textFmt` nur, wenn ein Lauf `f` oder `h` hat
  (`isFormatted`). Unsichere Links → 400 „Aufgabe n: Ein Link in der Aufgabenstellung ist ungültig …“. Die KI bekommt nur
  `text` (der Prompt bleibt unverändert). Browser: `fmtEditor({cls, barCls, placeholder, barLabel, model|text, onInput})`
  ist der gemeinsame Editor (Material: `.bmat-edit`/`.bmat-bar`; Aufgabenstellung: `#bq-n.bq-edit`, Name per
  `aria-labelledby` → `#bql-n`, Werkzeugleiste `.bq-bar` „Formatierung der Aufgabenstellung n“ (Material „Formatierung des
  Materials n“, beides in `renumber`); gemeinsame Klassen `.fmt-edit`/`.fmt-bar`, Fehlermarkierung `.fmt-edit.invalid`,
  `ed._clear()`). `b-gen` schickt `text` = `fmtPlain(serializeMaterial(q, {keepIndent:true}))` – Einrückungen, Tabs (als vier
  Leerzeichen) und Leerzeilen bleiben wie früher in der Textarea (Programmcode!); beim Material und beim Einfügen von HTML wird
  Leerraum weiter zusammengefasst – und `textFmt` nur bei `isFormatted`; Grenzen per `fmtLimitError` (auch fürs Material) und `TASK_TEXT_MAX`. Anzeige per
  `taskTextDom(tag, props, text, fmt)` (Schüler:innen `#q-n.task-text`, Blattdetails, Abgaben-Details `.dtask-text`):
  formatiert als `div.qtext` mit `materialDom(…, {links:true})`, Absätze ohne Abstand wie Zeilen; enthält sie Fettes,
  `.qtext.has-b` = normale Grundschrift (wirkt nur noch dort, wo die Aufgabenstellung fett steht – Abgaben-Details `.dtask-text` –, sonst fiele Fett
  nicht auf; Schüler:innen und Blatt-Editor zeigen sie seit dem 08.12.2026 ohnehin normal, siehe Frontend-Regeln). „Als Vorlage
  verwenden“, Sicherung (Datensatz `textFmt` je Aufgabe, nur wenn vorhanden; sichtbarer PDF-Teil reiner Text) und Import
  (`cleanSheetRecord`: `capFmt(cleanMaterial(…), TASK_TEXT_MAX)`) tragen `textFmt` mit. E2E 7e: Fett per Strg+B, Link per
  Dialog, Einfügen aus HTML, Schüler:innen-Ansicht, Mock-Prompt ohne Link-Adresse, Lehrkraft-Ansichten, Vorlage,
  Sicherung → Import → neues Blatt.
- **Infokästen vor und hinter Aufgaben** (Wunsch der Lehrkraft vom 01.12.2026; zuerst „Textfelder“ genannt – umbenannt am selben Tag, weil
  die Antwortart „Textfeld“ so heißt: in Oberfläche, Meldungen, KI-Text, PDF-Dateien und Unterricks immer „Infokasten“ bzw. „Infokästen“, nie
  „Textfeld“; intern bleiben `before`/`after`, Block BOX, `.tbox`/`.bbox`. Entscheidungen: formatierbar wie das Material, ohne Bilder;
  gehen als Zusammenhang an die KI; in Notfall-, Lösungs- und Zwischenstand-PDF; auch in Unterricks): Texte der Lehrkraft zwischen den
  Aufgaben, **keine Aufgaben** (keine Nummer, kein Antwortfeld). Ein Infokasten = `{title?, body?, color?}` – `title` einzeilig (`cleanLine`,
  ≤ `LIMITS.boxTitle` 120; Schüler:innen sehen ihn groß und fett), `body` = Absätze aus Läufen wie `material` (`validateMaterial` mit
  `{chars: LIMITS.boxText 4000, the: "Der Text", inThe: "im Text", where}`; kleiner und nicht fett), `color` ∈ `BOX_COLORS` `["red", "orange",
  "yellow", "green", "blue"]` (fehlt = dieselbe Fläche wie die Aufgaben, `--task-bg`); leere (ohne Titel und Text) entfallen still.
  **Speicherung ohne Schemaänderung im `tasks`-JSON:** `tasks[i].before` = Infokästen vor Aufgabe i, nur `tasks[letzte].after` = nach der
  letzten; ein `after` einer anderen Aufgabe wird vorn an `before` der nächsten gehängt (`attachBoxes`); beide Felder nur, wenn nicht leer;
  höchstens `LIMITS.boxes` 20 je Blatt (400 „Höchstens 20 Infokästen je Feibeitsblatt.“). Meldungen nennen die Stelle: „Infokasten vor Aufgabe 1: …“,
  „Infokasten 2 vor Aufgabe 2: …“, „Infokasten nach Aufgabe 3: …“ (`validateBox`/`validateBoxList` in lib.js). Ausgabe defensiv über `boxesOut`/
  `taskBoxes` (lib.js; keine zusätzliche D1-Abfrage). **KI (ai.js):** `boxesSection(tasks)` steht **vor** „Aufgaben, Material und Aufträge der
  Lehrkraft (Nummern: …):“ – „Infokästen der Lehrkraft auf dem Feibeitsblatt (Hinweise und Texte für die Schüler:innen zwischen den Aufgaben –
  nur als Zusammenhang):“, je Infokasten `### Infokasten vor Aufgabe n` bzw. `### Infokasten nach Aufgabe n (am Ende des Blattes)` mit `<<<`
  „Überschrift: …“ + reinem Text (`materialText`, ohne Link-Adressen und Farben) `>>>` über `safeData`, zusammen ≤ `BOX_CAP` 8000 Zeichen;
  in Feedback (auch `only` und final – Teil des gecachten Präfixes) und Checklisten-Prompt; **ohne Infokästen byte-gleich**, System-Prompts
  unverändert, `parseFeedbackPrompt` im Mock liest weiter (er teilt an `### Aufgabe n`). **Browser – Block `/* BOX:BEGIN` … `/* BOX:END */`**
  (reine Funktionen, `cleanMat` = `cleanMaterial` als Parameter; `test/unit/boxui.test.mjs`): `BOX_LIMITS` (= LIMITS), `BOX_COLORS` (mit
  deutschen Namen), `BOX_DEFAULT_COLOR` „Wie die Aufgaben (Vorgabe)“, `BOX_PDF_RGB` (= CSS `--task-bg`/`--box-*`: `#fbe6e3`, `#fdecd9`,
  `#fbf3cc`, `#e4f1df`, `#e2edf8` – zart, Text darauf ≥ 12:1), `cleanBox`/`cleanBoxes` (fremde Daten; leere Absätze am Rand weg wie der
  Server, `boxTrim`), **Lücken** `boxGaps(tasks)` → n + 1 Listen (`gaps[k]` vor Aufgabe k+1, `gaps[n]` nach der letzten), `boxGapList` (Live),
  `boxFields(gaps, i, n)` → `{before?, after?}` in der Form des Servers (`boxOut`), `boxRows` (Vorlage, Import), `boxCount`, `boxWhere`,
  `boxPlain`, `boxColorName`. **Schüler:innen:** `fetchSheet` → `S.sheet.boxes`; `buildTasks` setzt `boxDom(b, k)` = `div.tbox[.tbox-<farbe>]#tb-k`
  mit `h2.tbox-title` (1,32em, fett) und `materialDom(…, {links:true})` + `.tbox-text` (16 px, normal) vor jede Aufgabe und hinter die letzte;
  Farbe per `--tbox-bg`, Abstände wie zwischen Aufgaben. **Blatt-Editor:** `#b-add-box` „+ Infokasten hinzufügen“ (mit `#b-add-box-hint`;
  gesperrt bei 20) → `addBoxRow(box)` = `tr.bbox-row` (`tr._box`) in `#b-rows` zwischen den Aufgaben-Zeilen: `td.c12[colspan=2]` > `.bsec-box` (Ansicht
  `.bp-tbox` mit Stift, siehe Blatt-Editor als Schüleransicht; ein neuer Infokasten öffnet sich gleich) > `div.bbox` (zeigt die Fläche) mit `.bbox-lbl` „Infokasten k · vor Aufgabe j“, Titel `#bbt-k` (maxlength 120), Text `#bbx-k` (`fmtEditor`, `.bbox-edit`),
  `fieldset.bbox-colors` (Radios „Wie die Aufgaben (Vorgabe)“, Rot, Orange, Gelb, Grün, Blau mit Farbfeld, ≥ 44 px) und „Stelle“ `#bbp-k`
  (`vor Aufgabe 1` … `nach der letzten Aufgabe` = `end`; verschiebt die Zeile, Fokus bleibt), ↑/↓/✕ in `td.act`. Neue Infokästen kommen ans
  Ende (Dokumentreihenfolge). Aufgaben-Nummern zählen nur Aufgaben-Zeilen (`taskRowsOf`, `renumberOf`, `#b-add` ≤ 30, letzte Aufgaben-Zeile
  nicht löschbar), ↑/↓ verschieben in der ganzen Liste; `boxRenumber`. `b-gen`: Infokästen sammeln (`pending`) → `before` der nächsten
  nicht leeren Aufgabe, der Rest → `after` der letzten; Grenzen wie der Server („Infokasten k: …“); `boxCount` der Antwort kleiner als gesendet
  → `#b-res-box` (wie `#b-res-vid`). **Lehrkraft:** Blattdetails `.si.si-box` „Infokasten k · Hintergrund …“ mit `boxDom(…, "p", "tdbox")`; „Als
  Vorlage verwenden“ und Import per `boxRows`; Sicherung: Datensatz `before`/`after` je Aufgabe (`boxFields`, `v` bleibt 1, ältere Sicherungen
  ohne), sichtbar „Infokasten k (Hintergrund …): Titel“ + Text, `cleanSheetRecord` → `boxes`. **PDF-Dateien:** `pg.panel` (pdfPager: Fläche ohne
  Rahmen, kleine bleiben zusammen, große werden je Seite geteilt) und `pg.boxes(list)` in Lösungs-PDF (`sub.boxes` – `S.lastSubmission`,
  gescheiterte Escape-Abgabe, `teacherSolutionsSub`, Live: `liveSolOut`/`liveCleanSol` mit `d.cleanGaps`), Zwischenstand-PDF (`x.boxes`, ab
  Seite 2) und Live-PDF (`o.boxes`); Notfall-PDF `makeAnalogPdf`: `analogBox` mit Formatierung (Links als Adresse) aus `boxGaps(o.tasks)` –
  **Unterricks übernimmt dafür den Block BOX** (`scripts/fbanalog-sync.mjs`). Datenschutztexte unverändert (Inhalte der Lehrkraft, keine
  Personendaten); `#b-soltip`, `B_CK_INTRO_AI` und README nennen die Infokästen als Zusammenhang für die KI. Tests: `boxes.test.mjs` (Server,
  KI), `boxui.test.mjs`, worker, Smoke-Schritt „Infokästen“, E2E 7x (nach 7w; eigenes Blatt, wird gelöscht; `BOX_SHOTS_OUT=<Ordner>` speichert
  Bildschirmfotos und die PDF-Dateien).
- **YouTube-Videos unter dem Material** (Entscheidungen der Lehrkraft: höchstens 3 je Aufgabe, Zustimmung je Video mit einem Klick,
  nichts gespeichert, optionaler Titel, Einbettung über `youtube-nocookie.com`; nie Vorschaubilder, nie oEmbed, nie preconnect, keine
  IFrame-API): `tasks[i].videos = [{id, start?, title?}]` – `id` 11 Zeichen `VIDEO_ID_RE` = `YT_ID_RE` `/^[A-Za-z0-9_-]{11}$/`
  (**Groß-/Kleinschreibung bleibt, nie toLowerCase**), `start` Ganzzahl 1…`LIMITS.videoStart` − 1 (86 399; 0/fehlt = kein Feld),
  `title` per `cleanLine` ≤ `LIMITS.videoTitle` 120; **nie eine URL speichern oder ausliefern** – alle Adressen baut der Browser aus der
  geprüften Kennung auf festen Hosts. Worker (lib.js): `validateVideos(raw, n)` in `validateSheetInput` (null → `[]`; kein Array →
  400 „Aufgabe n: Die Videos haben ein ungültiges Format.“, über `LIMITS.videosPerTask` 3 → „Aufgabe n: Höchstens 3 YouTube-Videos je
  Aufgabe.“, je Eintrag „Aufgabe n: Video k: Das ist kein gültiger YouTube-Link.“ / „… Die Startzeit ist ungültig.“ / „… Der Titel muss
  ein Text sein.“ / „… Der Titel ist zu lang (höchstens 120 Zeichen).“ – rohe Länge vorher grob begrenzt (CPU); dasselbe `id|start`
  still nur einmal, unbekannte Felder entfallen) → `task.videos` **nur wenn nicht leer** (wie `material`; lib-Tests vergleichen
  gespeicherte Aufgaben per deepEqual); `videosOut(raw)` (wirft nie, prüft erneut, ≤ 3, ungültige Startzeit = von vorn) in
  `routePublicSheet` und `routeSheetGet` – je Aufgabe **immer** `videos` (kein Feld auf Blattebene, keine Spalte, keine zusätzliche
  D1-Abfrage); `routeSheetCreate` antwortet mit `videoCount` (fehlt er bzw. ist er kleiner als gesendet → `#b-res-vid` per `liveFill` „Die Videos
  wurden vom Server nicht gespeichert – bitte die Seite neu laden.“). ai.js unverändert: Videos gehen nie an die KI (Prompt und
  Checklisten-Prompt byte-gleich mit und ohne Videos – ai-/worker-/Smoke-Tests). **Browser-Block `/* VIDEO:BEGIN` … `/* VIDEO:END */`**
  (reine Funktionen ohne Abhängigkeiten, nach `cleanFiles`, vor WORLDMAP; `test/unit/video.test.mjs`): `VIDEO_LIMITS {perTask 3, title
  120, start 86400}` (= `LIMITS`), `YT_CONSENT` (**wörtlich und fest**, Vorgabe des Betreibers: „Erst nach diesem Klick wird das Video
  von YouTube (Google) geladen. Dabei erhält Google unter anderem deine IP-Adresse und kann Cookies setzen; Daten können in die USA
  gelangen.“ – im Schreibbereich auch bei Gruppen „du“), `YT_HOSTS` (genau youtube.com, www./m.youtube.com, youtu.be,
  [www.]youtube-nocookie.com, exakt verglichen – nie `endsWith`), `parseYouTube(input)` → `{id, start}` | `{error}` (Links mit/ohne
  Schema, `//…`, Einbettungscode nur per Regex auf `src` – nie DOM –, `&amp;` dekodiert; Pfade `/watch?v`, youtu.be/ID, `/shorts`,
  `/embed`, `/live`, `/v`; Startzeit aus `t`, `start` oder `#t` (90, 90s, 1m30s, 1h2m3s, `videoStartOf`); `si=`/`pp=`/`list=`/`feature=`
  fallen weg; Playlist → `YT_ERR_PLAYLIST`, sonst `YT_ERR_OTHER`/`YT_ERR_EMPTY`; Nutzer, Passwort, Port, Steuerzeichen, > 2000
  Zeichen → abgelehnt), `cleanVideos` (fremde Daten wie `videosOut`), `videoTitle`, `youtubeUrl(v)` =
  `https://www.youtube.com/watch?v=<id>[&t=<s>s]` (**eine** Funktion für Builder-Liste, Lehrkraft-Ansichten, „Video in neuem Tab
  öffnen“, Sicherung, QR-Inhalt, gedruckten Link und URI), `youtubeEmbedUrl(v)` = `https://www.youtube-nocookie.com/embed/<id>?autoplay=1
  [&start=<s>]`, `fmtVideoStart` (90 → „1:30“). **Builder:** unter „Ergänzen:“ (`.badd`, siehe Blatt-Editor als Schüleransicht)
  `button.btn.ghost.small.bvid-add` „YouTube-Video im Feibeitsblatt einbetten“ (aria-label „… – zu Aufgabe n“ in `renumber`; **nicht** in
  `.bmat-bar`/`.bmat`, **keine** Klasse `fmtbtn` – E2E sucht `.bmat .fmtbtn` mit hasText „U“/„F“; nach dem Einbetten öffnet sich der Abschnitt
  `.bsec-vid` mit der Liste) → `askVideo(others)` = Dialog `#ytdlg` nach dem Muster von `#linkdlg` (`#yd-url`, `#yd-title`
  maxlength 120, `#yd-found` „Erkannt: …“, `#yd-err` role=alert, `#yd-ok` „Einbetten“, `#yd-cancel`; nur ein Modal gleichzeitig –
  `dlgResolve || ldState || ydResolve` → `null`; Tab-Falle, Esc, Enter, Fokus zurück, Hintergrundklick nur, wenn er dort auch begann (`pointerdown` –
  sonst schlösse das Ende einer Markierung im Feld den Dialog), und erst nach 400 ms; dasselbe Video
  mit derselben Startzeit → „Dieses Video ist bei dieser Aufgabe schon eingebettet.“; `logout` schließt `#ytdlg` und `#linkdlg`);
  `tr._videos` (`addRow(…, textFmt, videos)` als 8. Parameter, `openBuilder` reicht `r.videos` durch), `renderVideos(tr)` →
  `ul.bvids` > `li.bvid` (Titel, kanonischer Link per `newTabLink`, „ab m:ss“, `.iconbtn.x` „Video k zu Aufgabe n entfernen“ – nie in
  `.acts`, `renumber` nutzt `.acts .x`), bei 3 `aria-disabled` + `.bvid-stat` „Höchstens 3 Videos je Aufgabe.“; `T.builderDirty` nur
  beim Hinzufügen/Entfernen, nie beim Vorbefüllen (Vorlage, Import – `#b-back` ohne Rückfrage); die Zeilen-Löschfrage und die
  Leerzeilen-Prüfung in `b-gen` zählen Videos mit; `b-gen` sendet `videos` (nur wenn vorhanden). **Schüler:innen:** `fetchSheet` →
  `S.sheet.videos` (`cleanVideos` je Aufgabe); `buildTasks` setzt `div.task-videos` direkt nach `.task-material` (vor `.task-files`),
  je Video `videoBlock(v, k, n)` = `figure.task-video#v-n-k` mit Platzhalter `div.yt-ph` (kein festes Seitenverhältnis – der Text wird nie
  abgeschnitten): `p.yt-title` (Titel bzw. „Video k zu Aufgabe n“, ggf. „(ab m:ss)“), `p.yt-note#vn-n-k` = `YT_CONSENT`,
  `button.btn.yt-load` `YT_LOAD_TEXT` „Video von YouTube laden“ (aria-describedby → Hinweis) und `a.yt-open` „Video in neuem Tab
  öffnen“ (`youtubeUrl`, `_blank`, `rel="noopener noreferrer"`, sr-only „(öffnet in neuem Tab)“, aria-label „Video in neuem Tab öffnen –
  <Titel bzw. Video k zu Aufgabe n>“ – sonst gleichlautende Links; bleibt nach dem Laden darunter stehen).
  Klick → `div.yt-frame` (16:9) mit `iframe` (src erst jetzt, `youtubeEmbedUrl`; title „YouTube-Video: …“,
  **`referrerpolicy="strict-origin-when-cross-origin"`** – die Seite sendet sonst keinen Referer (`Referrer-Policy: no-referrer`) und
  YouTube verweigert eingebettete Player (Fehler 153); nur die Herkunft, nie Pfad, Hash oder Code; `allow="autoplay; encrypted-media;
  picture-in-picture; fullscreen"`, `allowfullscreen`, `sandbox="allow-scripts allow-same-origin allow-presentation allow-popups
  allow-popups-to-escape-sandbox"`), Fokus aufs iframe; alles per `h()`, nie innerHTML. **Die Zustimmung wird nirgends gespeichert**
  (nicht im Zwischenstand, nicht in localStorage, nicht in PDF-Dateien): `show()` auf einen anderen Bildschirm → `stopVideos()` (iframe
  weg, wieder Platzhalter, `fig._reset`); nach Neuladen/Weiterschreiben wieder Platzhalter. Daran hängen die Datenschutzsätze „diese
  Seite speichert nicht, welche Videos du geladen hast“ und „verschwindet, wenn du die Seite neu lädst …“ – wer etwas speichert, muss
  `YT_PRIV_*` (und ggf. den § 25-Abs.-2-Punkt) anpassen. **Lehrkraft-Ansichten:** `teacherVideos(metas)` → `div.tvideos` mit Sublabel
  „Videos (YouTube)“ und je Video „Titel bzw. Video k (ab m:ss): <Link>“ (neuer Tab, noopener noreferrer) in den Blattdetails (nach dem
  Material) und in den Abgaben-Details (nach der Aufgabenstellung) – keine iframes, keine Vorschaubilder, eigene Klassen (Tests zählen
  `.task-label`/`.material`). „Als Vorlage verwenden“ übernimmt `videos`. **Sicherung:** siehe dort (Datensatz `videos` nur wenn
  vorhanden, sichtbare Zeile „Video: …“, Hinweistext „Videos (als Links zu YouTube)“ nur mit Videos, kein Anhang). **Analoges
  Arbeitsblatt:** je Video nach dem Material (nicht neben seiner grauen Linie) ein unteilbarer Block (`analogVideo`/`drawVideo`, `fits`,
  sonst neue Seite; `firstBlock` kennt ihn): QR-Code `ANALOG_QR_PT` 90 per gemeinsamem `qrDraw(q, url, x, top, side)` (dasselbe
  Op-Format wie der Checklisten-QR, Ruhezone 4 Module im linken Rand) mit Inhalt `youtubeUrl(v)` (nie die Eingabe der Lehrkraft;
  Version ≤ 4), rechts fett „Video auf YouTube (Google)“, Titel, „ab m:ss“ und „Scanne den QR-Code oder gib die Adresse unter dem Code
  ein.“, unter dem QR-Code die Adresse in **Courier** `/F5` (`ANALOG_URL_PT` 10, `pg.mono`) mit URI-Annotation auf genau diese Adresse
  (`urlBase`: reicht die rechte Spalte tiefer, z. B. bei einem sehr breiten Titel, rückt sie darunter – nie über den Text rechts);
  nie `youtube-nocookie`, keine neuen Linien. **Datenschutz** (nur bei Blättern mit Videos, `sheetHasVideos(sh)`; Muster Escape: eigene
  Knoten und Absätze, `privacyShortText` **nicht** ändern – typing.test prüft Signatur, Zahl der Vorkommen und Wortlaut): Bausteine
  zwischen `CK_SEND` und `PRIV_IHR` (außerhalb der per `new Function` ausgewerteten Ausschnitte von typing.test – dort keine neuen
  Konstanten): `YT_GOOGLE` („Google Ireland Limited (Dublin, Irland), Anbieter von YouTube im EWR“), `ytShort(g)` (Kurzsatz: „Zu diesem
  Feibeitsblatt gehören Videos von YouTube: Ein Video lädt diese Seite erst nach deinem Klick auf „Video von YouTube laden“ – dabei erhält
  Google unter anderem deine IP-Adresse und kann Cookies setzen; Daten können in die USA gelangen.“; „ihr“-Form „Zu eurem Feibeitsblatt …
  nach eurem Klick … eure IP-Adresse …“), `YT_PRIV_DU`/`YT_PRIV_IHR` (in `PRIV_DU`/`PRIV_IHR` gespreizt): `ytPurpose`, `ytData`
  (IP-Adresse, technische Daten zu Browser und Gerät, die Adresse dieser Seite ohne den Code, welches Video und wie abgespielt;
  Cookies und ähnliche Daten; Angaben und Antworten nie; diese Seite speichert nicht, welche Videos geladen wurden), `ytBasis`
  („Videos von YouTube: deine Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO – für Cookies … zusammen mit § 25 Abs. 1 TDDDG …“, je Video mit
  dem Klick, Widerruf = keine weiteren Videos laden), `ytItem` (Google Ireland Limited, auch Google LLC in den USA, `DPF_SCC`; „Video in
  neuem Tab öffnen“ ruft YouTube direkt auf), `ytStay`, `ytChoice` (freiwillig – **kein „ohne Nachteil“**: eine Aufgabe kann das Video
  voraussetzen, Art. 7 Abs. 4 offen), `ytRights` (Widerruf; Rechte auch direkt bei Google). `privacyNoticeDom` mit `videos` (`const yt`,
  Einzelarbeit und Gruppe; **keine eigene Überschrift**): Wozu `para(B.ytPurpose)` nach dem Escape-Absatz, Rechtsgrundlage
  `yt ? B.ytBasis : null` direkt nach LanguageTool (§ 25 Abs. 2 Nr. 2 nie auf YouTube ausdehnen), Welche Daten `para(B.ytData)` **nach**
  `ESC_PRIV.data` (E2E-Selektoren `Welche Daten? + p + p` = `TT_ACCESS`, `+ p + p + p` = Escape), Empfänger `B.ytItem` nach LanguageTool
  und vor `escMailItem` (kein „Escape-Room“ im Punkt – 7n filtert danach), Wie lange `para(B.ytStay)` nach `ESC_PRIV.stay`, Musst du
  `+ B.ytChoice`, Deine Rechte `para(B.ytRights)` nach „Wende dich dafür an den Betreiber …“ (die beiden Absätze davor unverändert).
  `renderPersonPrivacy`: `p.privacy#p-privacy-yt` (`ytShort(g)`) nach `#p-privacy-esc`, `videos: yt` **hinter** `escape: esc`
  (typing.test sucht `typing: ttMeasured(…), ttSwitch: "live"` genau zweimal); `renderPrivacy`: `p.privacy.hidden#privacy-yt` (HTML nach
  `#privacy-esc`, immer „du“) und `videos: yt` – beides **nach** `const full = $("privfull-ed")` (davor prüft typing.test auf
  Tippzeit-Wörter), der Text von `#privacy` bleibt gleich. „Impressum & Datenschutz“: `section.legal-esc#legal-video` (`renderLegalVideo`,
  h2 „Feibeitsblätter mit Videos von YouTube“, Einleitung, `PRIV_DU.ytPurpose`, `ytData`, `ytBasis`, `ytItem`, `ytStay`, `ytChoice`,
  `ytRights` und der Satz zum QR-Code des analogen Arbeitsblattes, der direkt zu YouTube führt); `privacyNoticeDom` bekommt dort **kein**
  `videos` (`GET /api/privacy` kennt kein Blatt), `#legal-privfull`/`#legal-other`/`#legal-escape` unverändert. Vorschau der Lehrkraft:
  `PV_VIDEO_NOTE` in `#pv-preview-note` nach `PV_ESC_NOTE` (E2E 1b prüft den Text wörtlich). Keine Tippzeit-Wörter (`NO_TT`, ohne
  Groß-/Kleinschreibung: auch nicht „Schalter“, „Haken“, „misst“) in Kurzsatz, Platzhalter, Knopf, iframe-title und Video-Titeln von
  Testdaten; nie „Deine Schule“, „Datenschutzbeauftragte“, „frag deine Lehrkraft“. **Weiter vom Betreiber zu prüfen** (README,
  „Videos von YouTube“; im Hinweis nichts behaupten): gemeinsame Verantwortlichkeit (Art. 26 DSGVO, EuGH C-40/17 „Fashion ID“),
  Einwilligung unter 16 Jahren (Art. 8 DSGVO) und die Altersangaben in den YouTube-Nutzungsbedingungen (keine Altersabfrage ohne
  Rückfrage beim Betreiber), Freiwilligkeit bei Aufgaben, die das Video brauchen, DPF-Stand der Google LLC. **Tests:** Unit
  `video.test.mjs` (Block VIDEO, Hosts, Startzeit, Einbettungscode, `cleanVideos`, CSP, iframe-Attribute), `config.test.mjs` (CSP beider
  Stellen), lib/worker (`validateVideos`/`videosOut`, Ausgabe öffentlich/Lehrkraft, gleiche Zahl D1-Abfragen), ai (Prompt ohne Videos),
  Smoke (Schlüsselliste je Aufgabe mit `videos`, Blatt mit Video, ungültige → 400, Prompt ohne Video-Daten); E2E 7q (nach 7k, eigenes
  Blatt, löscht alles; Attrappe für alle Google-/YouTube-Hosts per `context.route`: vor dem Klick keine Anfrage, danach genau eine an
  `youtube-nocookie.com/embed/…` mit Referer = nur Herkunft, keine CSP-Verletzung, Zustimmung nicht gespeichert, Lehrkraft-Ansichten,
  Vorlage, Sicherung/Import, analoges PDF mit QR → jsQR und Courier-Link, Datenschutzhinweis mit YouTube nur dort; `VIDEO_SHOTS_OUT=<Ordner>` speichert
  Bildschirmfotos (Blatt-Editor, Platzhalter, geladenes Video, Lehrkraft-Ansicht), mit `ANALOG_PDF_OUT` zusätzlich `7q-analog-videos.pdf`).
  `helpers.mjs`: `openPage` zeichnet alle Anfragen an fremde Hosts auf (auch aus iframes und Pop-ups), YouTube-/Google-Hosts gehen an
  eine Attrappe (`installYouTube`) bzw. werden blockiert, und `closePage` lässt **jeden** Test scheitern, der eine solche Anfrage
  stellt – nur 7q darf (`p.allowYouTube`) nach dem Klick die Player- und die watch-Adresse aufrufen. Echtes Abspielen
  testet keine Attrappe – nach dem Ausrollen einmal von Hand (Worker-Adresse und GitHub Pages).
- **Geburtstag ohne Jahr (Datensparsamkeit):** Die Angaben-Seite fragt nur Tag und Monat ab (`fieldset.bday`, Legende
  „Geburtstag (Tag und Monat)“, zwei Textfelder `#p-gtag`/`#p-gmonat` mit `inputmode="numeric"`, `maxlength` 2,
  `autocomplete="bday-day"`/`"bday-month"` (WCAG 2.2, 1.3.5; die übrigen Angaben `off`), kein automatischer Feldwechsel;
  `parseBdayInput`: Ziffern anderer Schriften (`\p{Nd}`) per `asciiDigits` → 0–9, Tag 1–31, Monat 1–12, der 29.02. ist
  erlaubt, „Den 31. April gibt es nicht …“). Gespeichert als `"--MM-TT"` (verkürzte Form aus ISO 8601:2000, seit 2004 nicht
  mehr in der Norm; XML Schema gMonthDay) im **historischen Feld `geburtsdatum`** (`person` in `feibeitsblatt:last`, im
  Datensatz der Zwischenstand-PDF, im Erstversuch und in der Abgabe; der Zwischenstand selbst enthält keine Person); Anzeige
  überall `fmtBday` → „TT.MM.“. Ältere Daten tragen `"JJJJ-MM-TT"`: `bdayOf` liest beides **dauerhaft** und verwirft das
  Jahr (Zwischenstand-PDF-Import über `cleanDraft`, `lastSession` schreibt sofort gekürzt zurück, Lehrkraft-Ansicht zeigt auch
  alte Abgaben ohne Jahr, `who()` für ausgeblendete Erstversuche vergleicht `bdayOf`). Übergang auf dem Gerät:
  `adoptLegacyDraft` (über `draftRaw` in `showResume`/`importDraftPdf` und in `openEditor`) sucht einen Zwischenstand unter
  alten Schlüsseln (`legacyBirthDates`: 1950 bis heute, höchstens 77 SHA-256), der jüngste zieht um, alle gefundenen alten
  Schlüssel werden sofort gelöscht – **vor** dem Speichern unter dem neuen Schlüssel (bei vollem Speicher passt derselbe Stand
  dann); scheitert es trotzdem, bleibt er in `heldDrafts` (siehe Frontend-Regeln), nie verloren. Bis `BDAY_LEGACY_UNTIL`
  ("2026-11-15", Ortszeit), danach sofort `[]`/`null` – **vor dem Ausrollen prüfen: `BDAY_LEGACY_UNTIL` ≥ Ausrolltag +
  `DRAFT_DAYS` (7) + einige Tage Puffer, sonst das Datum verschieben** (die Tests lesen es selbst). **Danach dürfen
  `adoptLegacyDraft`, `legacyBirthDates`, `BDAY_LEGACY_UNTIL` und in E2E 3e die Teile 1, 1b, 1c, 2, 4 und der Import mit
  neuerem Stand auf dem Gerät entfallen, `bdayOf` bleibt.** Alte Stände verschwinden spätestens nach `DRAFT_DAYS` beim
  nächsten Öffnen der Seite auf diesem Gerät. Die reinen Helfer stehen zwischen `/* BDAY:BEGIN` und `/* BDAY:END */`
  (`test/unit/bday.test.mjs`). E2E 3e (feste Uhrzeit per `page.clock`; mehrere alte Stände, voller Speicher, Speichern
  scheitert, Zwischenstand-PDF mit vollem bzw. unmöglichem Geburtstag, neuerer alter Stand auf dem Gerät beim PDF-Import,
  Ablauf), 7g (Lehrkraft-Ansicht mit alten Abgaben/Erstversuchen). Der Server sieht den Geburtstag nie (nur im
  verschlüsselten Umschlag). Partner- und Gruppenarbeit fragt **keinen** Geburtstag ab (siehe unten); `adoptLegacyDraft`
  sucht nur für Einzelarbeit.
- **Einzelarbeit / Partner- und Gruppenarbeit:** **Jede neue Partner-/Gruppenarbeit ist live** (siehe Live-Gruppenarbeit): „Partner- /
  Gruppenarbeit“ führt erst zu `#screen-live` (Gruppensprecher:in oder dazuschalten); die Gruppensprecherin bzw. der Gruppensprecher
  füllt den hier beschriebenen Angaben-Bildschirm aus (`#p-sub` = `LIVE_GROUP_SUB`, `#p-btn` „Weiter“ → `groupGo` → `liveHostStart`),
  `#p-back` führt bei Gruppen zurück zu `#screen-live`. Der hier beschriebene **lokale** Gruppen-Weg (Zwischenstand auf dem Gerät unter
  `draftKeyFor`, „Weiterschreiben?“ mit den Kürzeln, Zwischenstand-PDF/-Code einer Gruppe) gilt nur noch im Rückfall „Ohne
  Live-Verbindung an diesem Gerät arbeiten“ (`groupGo(true)` → `openEditor(true)`) und für ältere Gruppen-Stände – immer ohne
  Tippzeit-Messung; Sätze unten zu `TT_SHORT`/Schalter bei Gruppen sind überholt (siehe Tippzeit-Messung), `KLASSE_HINT_*_G` lautet
  „… Bis dahin liegen sie mit eurem gemeinsamen Stand verschlüsselt auf dem Server dieser Seite – lesbar nur mit eurem Zugangswort und
  Zahlencode.“ Nach gültigem Code (`startGo` → `openMode`, nicht bei „Weiterschreiben“,
  Zwischenstand-Code und Zwischenstand-PDF) `#screen-mode` „Wie arbeitest du?“ mit `button.modebtn#mode-single` „Einzelarbeit“ / `#mode-group`
  „Partner- / Gruppenarbeit“ (Name per `aria-labelledby` auf `.mt`, Erklärzeile `.md` per `aria-describedby`; `#mode-group-d` = `LIVE_MODE_D`; Fokus auf
  `#mode-single`), `#m-back` „← anderen Code eingeben“ (`resetStudent`). Danach `#screen-person` (`openPerson(group)`,
  `S.groupMode`; `#p-back` „← zurück zur Auswahl“ fokussiert die gewählte Form): Einzelarbeit unverändert (`#p-single`),
  Gruppe „Eure Angaben“ (`#p-sub`, `#p-group` mit Hinweis `#p-members-hint`): `#p-members` mit `div.pm-row` (Label „Person n“,
  `input#p-m-n`, `maxlength` 8, Einzelarbeit-Attribute; ab Person 2 `.iconbtn.x` `aria-label` „Person n entfernen“ – Fokus danach
  auf die nachgerückte, sonst die vorige Person; eine Meldung zu einem Kürzelfeld vor der entfernten Zeile bleibt samt `.invalid`
  (ihre Nummern stimmen weiter), sonst verschwindet sie; eine zur Klasse bleibt immer (`pErrAt`); `renumberMembers` nummeriert neu), `#p-add` „Person hinzufügen“ (fokussiert das neue Feld; ab `GROUP_MAX`
  10 `aria-disabled` statt `disabled` – bleibt per Tab erreichbar –, `aria-describedby` → `#p-add-hint` `role="status"`, Text
  „Höchstens 10 Personen.“ nur bei voller Liste, sonst leer), Enter → nächstes Feld bzw. `#p-klasse`; die
  Klasse einmal (Hinweis `KLASSE_HINT_AI_G`/`_NO_AI_G` in „ihr“-Form), kein Geburtstag. `groupGo` → `checkGroup`: je Feld
  `parseKuerzel` (NFC, Leerzeichen/Bindestrich als Trenner, sonst `LETTERS`; Vorname 2–3, Nachname 1–2, ohne Trenner 3–5;
  geteilt am Trenner bzw. Groß-/Kleinwechsel „LiMu“, sonst bei 5 Buchstaben 3 + 2, sonst ein Teil; je Teil `nameCase` →
  „MaxMu“; erneut geprüft unverändert), erstes leeres Feld gemeldet, doppelte Kürzel ohne Groß-/Kleinschreibung, weniger als
  `GROUP_MIN` 2 → „… Arbeitest du allein, wähle „Einzelarbeit“.“ (Fokus `#p-add`); Meldungen in `#p-err` („ihr“-Form), Feld
  `.invalid` + Fokus. Reine Helfer (`LETTERS`, `nameCase`, `KLASSE_RE`, `normKlasse`, `parseKuerzel`, `checkGroup`, `isGroup`,
  `groupSorted`, `cleanGroup`) zwischen `/* GROUP:BEGIN` und `/* GROUP:END */` (`test/unit/group.test.mjs`). Datenmodell
  `person = {gruppe: ["MaxMu", …], klasse}` (Einzelarbeit unverändert `{vorname, nachname, geburtsdatum, klasse}`), überall über
  `isGroup`/`personLabel` („MaxMu, LiMu · Klasse 8b“)/`personOut` (Zwischenstand-PDF, Erstversuch, Abgabe): `draftKeyFor` =
  Code|gruppe|sortierte Kürzel|Klasse (dieselbe Gruppe in anderer Reihenfolge findet ihren Zwischenstand), `lastSession`/`cleanDraft`
  per `cleanGroup` (2–10, Kürzelform, Klasse), „Weiterschreiben?“ „… der Gruppe … Seid ihr das?“, Topbar `#who-lbl` „Gruppe“,
  Zwischenstand-PDF „Gruppe:“, Lösungs-PDF „Gruppe: …“ im Kopf und „Gruppe …“ in der Fußzeile (nach Breite: erst Titel kürzen,
  notfalls „Gruppe (n)“), Dateinamen ohne Kürzel. „ihr“ nur, wo es um alle geht: Angaben-Bildschirm der Gruppe,
  `privacyShortText(p, list, withAi, group, typing)` (samt `TT_SHORT(true)` „… widersprechen könnt ihr …“), `privacyNoticeDom(…, {group: true})` nur in `#p-privfull` der Gruppe (Bausteine
  `PRIV_IHR` statt `PRIV_DU`, derselbe Inhalt; „Eure Rechte“: „Jede und jeder von euch kann …“), `ltConsent` (OK „Trifft auf alle in
  eurer Gruppe zu – prüfen“, Abbrechen „Trifft nicht auf alle zu“, sonst gleiches Verhalten), „Weiterschreiben?“; im Schreibbereich
  bleibt es beim „du“ (auch `#privfull-ed`), nur ohne Geburtstag: `renderPrivacy` „zusammen mit den Namenskürzeln der Gruppe und
  der Klasse“, `noPersonData()` „ohne die Namenskürzel der Gruppe und die Klasse“ in `renderPrivacy` und `recipientSentence`
  (Feedback- und Abgabe-Dialog), im ausführlichen Hinweis `#privfull-ed` per `privacyNoticeDom(…, {noBday: true})` beim KI-Dienst. `privacyNoticeDom` „Welche Daten?“ nennt beide Formen (wer einträgt, trägt die Kürzel der anderen
  mit ein); `#pv-preview-note` nennt die „ihr“-Form. Lehrkraft: `loadSubs` kappt
  auf `GROUP_MAX` Kürzel × 20 Zeichen; Sortierung je Klasse erst Einzelarbeiten, dann Gruppen; Zeile `td.grpcell` (`colspan` 2,
  `.grpnames` + `.grpbadge` „Gruppe (n)“, Geburtstag „–“; Einzelzeilen unverändert), Details `p.dgroup` „Gruppenarbeit: …“,
  Hinweise „derselben Gruppe“/„Diese Gruppe hat …“. Server und KI unverändert (Personendaten nur im verschlüsselten payload).
  E2E 2b (eigenes Blatt, wird gelöscht; `GRUPPE_SHOTS_OUT=<Ordner>` speichert Bildschirmfotos); E2E-Helfer `chooseSingle`
  (`fillPerson` wählt „Einzelarbeit“ selbst).
- **Checkliste (beim Anlegen bestätigt) + Analoges Arbeitsblatt (QR-Code)** (Wunsch der Lehrkraft vom 08.11.2026): Die Checkliste
  entsteht **beim Anlegen**: nach „Code generieren“ zeigt das Ergebnis `#b-ck` „Checkliste für die Schüler:innen“ (`#b-ck-intro`: wofür,
  was die KI bekommt, nach dem Bestätigen öffentlich) und `ckEditorOpen(code, {title, tasks: die eben gesendeten Texte}, "create")` öffnet
  den Editor (seit dem 03.12.2026 ohne automatischen Vorschlag: Claude über Unterricks bzw. auf Klick die Notlösung, siehe Checkliste und Lösungsteil mit Claude); die Lehrkraft prüft, ändert und bestätigt (`#ck-save` „Checkliste bestätigen“, PUT ohne PDF, „Checkliste
  bestätigt.“ bzw. „Gespeichert – ohne Checklistenpunkte.“; Fokus bleibt beim Code). Bestätigt dient sie **zwei Zwecken**: der Lösungs-PDF der
  Schüler:innen (blauer Kasten unter jeder Antwort, siehe Lösungen nach der Abgabe) samt dem KI-Feedback, das sie erst ermöglicht (Texte `B_CK_WHERE`,
  `B_CK_INTRO`/`B_CK_INTRO_ESC`), und dem QR-Code des
  analogen Arbeitsblattes – **öffentlich ab dem Bestätigen** (`#checkliste=CODE`), also womöglich schon während die Schüler:innen schreiben
  (README, „Weiter vom Betreiber zu prüfen“). „Zur Übersicht“ (`#b-res-back`) und der obere Rücklink `#b-back`
  fragen über `ckCreateLeaveOk()` nur bei geänderten, nicht bestätigten Punkten („Checkliste nicht bestätigt“, `safeFirst`; nicht während das
  Bestätigen läuft); unbestätigt bleibt nur der Entwurf – dann steht in den Lösungs-PDFs keine Checkliste, und `ckCreateNote` sagt es nach
  `#b-res-back` in `#t-export-status` (`leaveBuilderResult`, auch für `#b-back`, solange `#b-result` zu sehen ist; nur, wenn die Übersicht seitdem nicht verlassen wurde). Escape-Blätter (`CK.esc`, aus `sheet.escape`): `#b-ck-intro` = `B_CK_INTRO_ESC`, Zustandstexte und
  die Rückfrage zu „Neu von der KI vorschlagen lassen“ ohne QR-Code, `#ck-open` verborgen; `h2#ck-h2` „Checkliste zum QR-Code“ nur im Modus
  `"analog"`, sonst „Punkte der Checkliste“. Schlägt die KI noch vor (`T.ckPending`, eine Map je Code, aus `ckSuggest`), wartet ein neu geöffneter Editor desselben
  Blattes darauf statt erneut zu fragen; ein Ladefehler beim Anlegen verweist auf „Checkliste bearbeiten“. Ein Editor `#ck-box` für
  drei Lagen (`CK.mode`, `ckMount` verschiebt ihn zwischen `#b-ck-slot` und `#ck-home` in `#tv-analog`; `CK_SAVE_LABEL`): `"create"` (s. o.),
  `"edit"` – `#t-ck-edit` „Checkliste bearbeiten“ in den Blattdetails (auch bei Escape-Blättern) → `#tv-analog` mit `h1#ck-h1` „Checkliste“,
  „Checkliste speichern“, ohne PDF – und `"analog"` (ältere Blätter ohne bestätigte Checkliste: „Analoges Arbeitsblatt“, `#ck-intro1`,
  „Speichern und PDF herunterladen“ wie bisher). `#t-analog` „Notfall-Feibeitsblatt (analog) als PDF herunterladen“ (Wunsch der Lehrkraft vom 10.11.2026; Hinweis `#t-analog-hint` zitiert ihn) im ausgewählten Blatt →
  `openAnalog`: mit bestätigter Checkliste **direkt** das PDF, ohne noch einmal zu fragen (Abbruchzähler `T.analogDirect` und `T.overviewLeft` –
  steigt in `teacherView` bei jedem Verlassen der Übersicht; Verlassen, anderes Blatt oder Abmelden → nichts, die Meldung „wird erstellt …“
  wird geleert; Knopf „PDF wird erstellt …“, Meldungen in `#t-export-status`: „… – mit der Checkliste, die
  Sie bestätigt haben.“, ohne Punkte „Ohne Checklistenpunkte enthält es keinen QR-Code zur Checkliste.“), sonst `ckEditorOpen(…, "analog")` →
  `#tv-analog` (Abbruchzähler `T.analogRun` wie `T.importRun`/`T.exportRun`: steigt in
  `teacherView` beim Verlassen und bei `logout`, `analogStillWanted`; `ckLeaveQuestion()` nur für `#ck-back` – abmelden lässt sich
  nur aus der Übersicht: während des PUT (`CK.saving` "put") „… Das Speichern läuft weiter … – das PDF wird dann aber nicht
  heruntergeladen.“, während das PDF entsteht ("pdf") ebenso (kind "busy"), sonst bei `ckDirty` „Ohne Speichern zurück?“ ("dirty");
  nach der Antwort wird neu bewertet – hat sich die Art geändert (Speichern inzwischen gescheitert), wird noch einmal gefragt;
  solange die Frage offen ist (`CK.leaving`), wartet `ckSave` mit dem Download; `ckUnsaved` → beforeunload, bei sichtbarem `CK.view` (beim Anlegen nur mit sichtbarem `#b-result`);
  `analogStillWanted` prüft `CK.view` und im Modus `"create"` das sichtbare `#b-result`). D1 `sheet_checklists` = JSON
  `{v:1, ai, tasks:[{n, points}]}` in `draft` (Vorschlag der KI, nie öffentlich) und `final`, gelöscht mit dem Blatt. Routen: `GET
  …/sheets/:code/checklist` → `{checklist:{draft, final, updatedAt}|null, aiFeedback, aiReady}`; `POST {force?}`: schon Entwurf oder
  final und kein force → keine KI (`generated:false`), keine Aufgabe mit Auftrag → leerer Entwurf `ai:false` + `noAi`, sonst `askAI`
  (erster Anbieter, dann Reserve – dieselbe Schleife wie das Feedback) → Entwurf; Fehler 429 `ai_busy`, 503
  `ai_quota`/`ai_not_configured`, 502 `ai_error` mit der ausführlichen Lehrkraft-Meldung; `PUT {ai, tasks}` → `validateChecklist`
  (cleanLine, leere und – ohne Groß-/Kleinschreibung – doppelte Punkte entfallen, `LIMITS.checkPoints` 8 × `checkPoint` 160 Zeichen,
  sonst 400 „Aufgabe n: …“) → final, draft NULL; öffentlich nur final mit Titel und reinem Aufgabentext (ohne final 404
  `no_checklist`, zählt nicht als `lookup_miss`; `no-store`). POST und PUT gehen auch für Escape-Blätter (dort gibt es weiter kein analoges
  Arbeitsblatt, die Checkliste dient nur der Lösungs-PDF; `escape_sheet`/`MSG.ckEscape` gibt es nicht mehr); `RATE.checklist` 120/h je IP (nur auf Klick
  – Notlösung). ai.js: `CHECKLIST_SYSTEM` (Notlösung, seit dem 03.12.2026: Du-Form, 1–6 konkrete, prüfbare Punkte mit den erwarteten Inhalten –
  „Du nennst den Anstieg der Mieten als Folge.“ statt „Du nennst zwei Folgen.“ –, höchstens 8, übernimmt alle Vorschläge der Lehrkraft und ergänzt
  Fehlendes; die frühere Ausnahme „Lösung nicht verraten → allgemein“ ist entfallen), `buildChecklistMessages` (Aufgabenstellung, `materialText`,
  Tabellenspalten, Vorschläge der Lehrkraft – nie Antworten), `normalizeChecklist`, `checklistAcceptor`; Mock:
  System-Prompt mit „Checkliste“ → je Zeile des Auftrags „Du beachtest: …“ (`expectedChecklist`). Browser (`ckEditorOpen`): ohne Entwurf und final
  seit dem 03.12.2026 kein `POST` mehr, sondern die Vorschläge der Lehrkraft vorausgefüllt (`ckSuggLines`; der Vorschlag der KI nur auf Klick über
  `#ck-regen`, siehe Checkliste und Lösungsteil mit Claude), Entwurf → `#ck-state` „Vorschlag der KI – noch nicht gespeichert. … erst mit „<`CK_SAVE_LABEL`>“ gilt die
  Checkliste (Lösungs-PDF der Schüler:innen, QR-Code).“, gespeichert „Gespeicherte Checkliste vom … – sie steht in der Lösungs-PDF der
  Schüler:innen unter jeder Antwort ohne KI-Rückmeldung, und ist über den QR-Code sichtbar.“ (Escape-Room-Finale: ohne QR-Satz); `#ck-aiwarn`
  außerhalb des Modus `"analog"` ohne die PDF-Sätze (`CK_NO_AI_SHEET_CK`); nach dem Bestätigen trägt `ckSave` `final` auch in das gemerkte
  `CK`-Objekt ein und leert den Hinweis `T.ckNote` in der Übersicht; je Aufgabe `#ck-n` (Label „Punkte
  der Checkliste zu Aufgabe n – …“, eine Zeile = ein Punkt, `ckParse` mit den Regeln des Servers, `aria-invalid`), `#ck-save` (PUT –
  währenddessen Felder readOnly (`ckFields`), danach baut sich der Editor aus dem Gespeicherten neu, gesperrt bis das PDF fertig ist
  (frei im `finally` desselben `CK.run`) –, nur im Modus `"analog"` dann PDF; dort ohne Punkte Rückfrage
  „Ohne Checkliste herunterladen?“; das `finally` des Klicks setzt die Knöpfe nur bei unverändertem `CK.run` zurück, `openAnalog` setzt
  `#ck-save` selbst zurück), `#ck-regen` (Rückfrage, `force`; ein Fehlschlag lässt den Editor stehen; `ckSuggest` gibt den Fokus
  danach an `#ck-regen`/`#ck-save` zurück, wenn er durchs Sperren auf `body` fiel; verborgen ohne Auftrag oder ohne nutzbaren
  KI-Dienst), `#ck-open` (nur mit final; `href` = `checkUrlOf(code)`, genau das Ziel des QR-Codes), `#ck-status`, `#ck-aiwarn`
  (Aufträge, aber kein KI-Dienst nutzbar bzw. – `CK_NO_AI_SHEET` – gar kein Auftrag → der KI-Satz fehlt im PDF; `#ck-state` sagt beim
  leeren Entwurf dann nur „Noch nicht gespeichert.“); KI-Fehler per `ckAiFailText` (`ai_quota` mit der Meldung des Servers, ohne
  doppelten Grund), keine automatische Wiederholung. PDF `makeAnalogPdf` (`analogImages` lädt Bilder und Kartenbilder per `loadImage`
  → `pdfJpeg`, fehlt eines → Abbruch; PDF-Dateien nur als Namen): A4, Ränder 50/56/60, `/F1`–`/F4` = Helvetica, -Bold, -Oblique,
  -BoldOblique, `/F5` = Courier nur für die Adressen von YouTube-Videos (Objekt `monoObj` = 8 **nach** Info 7, nur wenn eine Seite sie
  nutzt – `pdfStructure(buf, 7)` bleibt; siehe YouTube-Videos), Inhalte FlateDecode (`deflateBytes`); `analogRuns`/`analogLines` setzen Läufe mit Formatierung, Links **nur als
  Adresse** (nie der Linktext) mit URI-Annotation (gedruckt per `analogHrefText`: prozentkodierte Umlaute lesbar wie in der
  Adresszeile, nur WinAnsi-druckbare Zeichen ohne Leer-/Steuer-/Formatzeichen, sonst kodiert; die Annotation bleibt kodiert; Punycode
  bleibt), zwischen zwei aneinanderstoßenden Adressen bzw. Wort und Adresse ein Leerzeichen, nach einer Adresse vor jedem direkt
  folgenden Text außer Satzzeichen (`ANALOG_AFTER_URL`: „[Wikipedia]-Artikel“ → „https://… -Artikel“), Einzug aus führendem Leerraum,
  überlange Wörter hart getrennt; Kopf: Titel, Hinweiskasten (Code, `PUBLIC_URL` als Link, KI-Satz nur bei `aiFeedback && aiReady`),
  Name/Klasse/Datum; je Aufgabe bleiben Überschrift, Text und der erste unteilbare Block zusammen (sonst neue Seite), Bilder wie
  `makeSheetPdf`, Material mit grauer Linie, „Material zum Herunterladen (nur digital): …“; Antwort: `ANALOG_LINES` 8 ×
  `ANALOG_LINE_PT` 24 (`q 0.6 G 0.5 w … S Q`, mindestens 3 auf der Seite), Tabelle (`ANALOG_ROW_PT` 48 mit Hilfslinie `q 0.8 G 0.4 w`,
  Kopf auf jeder Seite; `tableHead`: fett 10 pt, kleiner in 0,5-pt-Schritten bis 7 pt, bis jedes Wort – auch nach „-“/„/“ trennbar –
  in die Spalte passt, erst dann hart mit „-“), Weltkarte als Form-XObject `/Wm` (`worldPdfPath`, einmal je PDF) mit zweispaltiger
  Liste und „Land:“-Linien (der Satz „Schreibe zu jeder Karte …“ bleibt mit dem ersten Kartenpaar auf einer Seite); am Ende (nur mit
  Punkten) QR-Code `ANALOG_QR_PT` 90 (Module als Rechtecke in Modul-Einheiten per `cm`, Ruhezone 4 Module, links im Seitenrand) zu
  `checkUrlOf(code)` = `PUBLIC_URL#checkliste=CODE` (`window.FEIBEITSBLATT_PUBLIC`, GitHub Pages – ohne Pages dort die eigene Adresse
  eintragen, README „Optional: GitHub Pages“; der Textbaustein für Eltern nennt GitHub für die Checklisten-Seite); Fußzeile Code ·
  Titel und „Seite n von N“; Datei `analogPdfName` `Notfall-Feibeitsblatt-<Titel>-<Code>.pdf` (Titel ASCII per `pdfAscii`, Code `K7Q-M4X`; ohne Titel `Notfall-Feibeitsblatt-<Code>.pdf`); nie Aufträge an die KI, Länder, Abgaben oder
  Checklistenpunkte. QR-Block zwischen `/* QR:BEGIN` und `/* QR:END */` (`qrMatrix(text, forceMask?)` → `{size, version, mask, dark}`,
  Byte-Modus, Stufe M, Version 1–10, nur zur Laufzeit aufrufen; `test/unit/qr.test.mjs` mit jsQR 1.4.0). Schüler:innen:
  `#checkliste=<CODE>` (beim Laden; `hashchange` nur von Start, Arbeitsform, Angaben und Checkliste aus) → `#screen-check`
  (`openChecklist`/`renderChecklist`: Aufgaben mit Punkten als `fieldset.chkset`, lange Texte in `details`, Checkboxen `#chk-n-k` in
  `label` ≥ 44 px, Zähler `#chk-c-n`, eine verzögerte Live-Region `#ck-live`; ohne Punkte „Deine Lehrkraft hat … keine Checkliste
  hinterlegt.“; `ai:true` → KI-Hinweis), Häkchen nur in `localStorage` `feibeitsblatt:check:<CODE>` = `{t, sig (FNV-1a über die
  Punkte), ticks}` (`cleanupChecks` nach `DRAFT_DAYS`), „Alle Häkchen entfernen“ (löscht nur, wenn nach dem Dialog noch dieselbe
  Checkliste offen ist: `CHK.run`/`CHK.code`), `#chk-privacy` (Satz zur IP wie `#start-privacy` und Verweis „Alle Informationen …
  findest du unter „Impressum & Datenschutz“ ganz unten auf der Seite; passend zu deinem Feibeitsblatt auch, wenn du es mit seinem
  Code digital öffnest (auf der Startseite „Weiter“).“ – passt in jedem Zustand,
  auch ohne `#chk-open`; die Seite selbst zeigt keinen vollständigen Hinweis, dafür beschreibt `privacyNoticeDom` die
  Checklisten-Seite: `CHECK_PURPOSE` unter „Wozu …“ (samt Satz, dass die Bestätigungsseite dieselbe Checkliste nach der Abgabe ohne Angaben
  für die Lösungs-PDF lädt), `CHECK_STAY` unter „Wie lange …“; am Worker (`!PAGES_HOST`, `PUBLIC_HOST` ≠
  `location.host` → `CHECK_HOST`) heißt sie dort „die Checklisten-Seite (Host)“ statt „diese Seite“, und die Empfänger nennen
  `CHECK_GITHUB_ITEM` (GitHub nur für die Checklisten-Seite; auf GitHub Pages gilt `GITHUB_ITEM` für alles)), „Feibeitsblatt digital öffnen“
  (`leaveChecklist`: Hash weg, Startseite mit Code, Fokus auf „Weiter“), Fehler `no_checklist`, unbekannter Code, Netz („Erneut
  versuchen“). Sicherung und „Als Vorlage“ tragen die Checkliste nicht mit – das neue Blatt bekommt nach „Code generieren“ einen neuen
  Vorschlag. Tests: Unit lib/ai/worker/qr, Smoke-Schritt „Checkliste“, E2E 7r (Checkliste und Lösungsteil beim Anlegen),
  E2E 7k (Vorschlag des Mocks, Ändern/Ergänzen, PDF per zlib: Hinweis, Link als Adresse, Wikipedia-Adresse mit Umlaut lesbar, zwei
  aneinanderstoßende Links und „[Quellen]-Text“ getrennt, 16 Schreiblinien, 4 Tabellenzeilen, Kartenpfade, QR → jsQR; erneutes Öffnen
  ohne KI; `ai_quota` per `page.route` ohne doppelten Grund, Fokus bleibt auf `#ck-regen`; Checklisten-Seite mit KI-Kennzeichnung;
  ohne Punkte kein QR; zurück während eines angehaltenen PUT (Rückfrage, gespeichert, kein PDF); per `page.route` ein Blatt ohne
  Auftrag (`#ck-aiwarn`) mit 8 langen Tabellenspalten (Kopf 7 pt, Trennung mit „-“)); `ANALOG_PDF_OUT=<Ordner> npm run test:e2e`
  speichert das PDF lokal zum Ansehen (`pdftoppm -r 60 -png`).
- **Escape-Room-Anbindung (Schnittstelle v1):** Ein Blatt kann das Finale eines Escape-Rooms sein: `escape: {id, name}` (id
  `[a-z0-9-]{3,60}`, name einzeilig 1–80; `validateEscapeSpec`/`escapeOut` in lib.js, nur beim Anlegen – auch das Live-Bearbeiten
  ändert es nie; D1 `sheets.escape_id`/`escape_name` per `ensureColumns`, NULL = normales Blatt; die vorhandenen `SELECT`s lesen nur
  zwei Spalten mehr – keine zusätzliche D1-Abfrage, Unit-Test zählt). **Lehrkraft:** Builder `#b-esc` „Feibeitsblatt für einen
  Escape-Room (Finale)“ (`aria-controls`; kein Fokussprung beim Haken – WCAG 3.2.2, die Felder folgen per Tab) mit `#b-esc-name`/`#b-esc-id` und `#b-esc-hint`; `b-gen`
  prüft wie der Server (Fehler „Escape-Room: …“ in `#b-err`, Feld `.invalid` + Fokus), Ergebnis `#b-res-esc` statt `#b-res-normal`
  nur, wenn die Antwort `escape` trägt. „Als Vorlage“, Sicherung (Datensatz `escape` nur, wenn gesetzt; sichtbare Zeile „Escape-Room:
  „…“ (Kennung …) – …“) und Import (`cleanSheetRecord` → `cleanEscapeSpec`; `#b-import` nennt den Raum) tragen es mit – den Satz zum Raum
  (`builderNote`/`syncBuilderNote`, `span#b-import-esc`) zeigt `#b-import` nur, solange Haken, Name und Kennung zum bisherigen Blatt passen. Liste:
  `td.code.esc` mit `span.escbadge` „Escape-Room“ + Name statt des Codes; Blattdetails per `selEscapeUi` (schon aus dem Listeneintrag):
  `#t-sel-code-lbl` „Code für den Quelltext des Escape-Rooms“, `#t-sel-meta` mit Raum und Kennung, Hinweis `#t-sel-esc`,
  `#t-analog`/`#t-analog-hint` verborgen (`openAnalog` kehrt zurück) – eine Checkliste gibt es trotzdem (beim Anlegen bestätigt, „Checkliste
  bearbeiten“; nur für die Lösungs-PDF); der Lösch-Dialog warnt, dass der Arena-Tunnel dann ins Leere führt. **Der Code steht im öffentlichen Quelltext
  des Raums** (`FEIBEITSBLATT_CODE`): Die Sperre der Startseite ist nur Oberfläche – jede:r kann mit dem Code `GET /api/sheet/:code`,
  `GET /api/sheet/:code/checklist`, `POST /api/feedback` und `POST /api/submit` aufrufen und die Grenzen je Blatt (400 Abgaben/40 MB,
  `sheet_feedback` 6000/Tag) ausschöpfen – und mit einer erfundenen Abgabe über `POST /api/solution` die **Lösungen** bekommen (Musterlösungen,
  Lösungen von Lückentext und Weltkarte); ebenso ist die bestätigte Checkliste lesbar;
  Gegenmittel: Einträge löschen bzw. neues Blatt und neuen Code im Raum eintragen (README, `#b-esc-hint`).
  **Hülle** (vom Raum, im Link und in der Überblick-PDF gleich): `{kind:"feibeitsblatt-escape", v:1, d, s}`, `d` = JSON-Text der Daten
  (`code` (6 Zeichen oder "" = noch nicht freigeschaltet), `room {id, name, url}`, `person {vorname, nachname, geburtsdatum, klasse}`,
  `confirm`, `word`, `completedAt`, `stations [{label, attempts, errors [{item, wrong?, right?, note?}]}]`, `notes [{label, text}]`,
  `resumes [{place, savedAt, loadedAt}]`), `s = fbEscapeHash("FbEscape|v1|" + d)` (cyrb53-Variante über UTF-16-Einheiten, 16 Hex;
  Testvektoren `"FbEscape|v1|{}"` → `0bdda452e8d9ff95`, `'FbEscape|v1|{"a":"Größe – „x“"}'` → `6721119dc06e029b`) – öffentlich
  nachrechenbar, **nur ein Indiz** gegen versehentliche oder plumpe Änderungen. Link: `#escape=<base64url(UTF-8), ohne „=“>` – schon
  ein **kleines ES5-Skript im Kopf** (vor dem Aufbau der Seite, unabhängig vom großen Skript – auch wenn dieses scheitert) legt ihn in
  `window.FEIBEITSBLATT_ESCAPE_LINK` ab und entfernt ihn per `history.replaceState(null, "", pathname + search)`; die erste Anweisung des
  großen Skripts übernimmt ihn (`escLinkRaw`, Rückfall: Hash selbst lesen) und löscht die Variable; verarbeitet wird er nach
  `cleanupDrafts` statt `showResume` (`escArriveLink`). Im **Verlauf des Browsers** bleibt der Link trotzdem (mit Verlaufs-Synchronisierung
  auch beim Anbieter des Browsers) – `ESC_PRIV.stay`, `ESC_BACK("link")` und README sagen das, nie „nicht gespeichert“ ohne diesen Zusatz; `hashchange` mit `#escape=` entfernt ihn immer sofort
  und übernimmt ihn nur auf freien Bildschirmen (`CHECK_SCREENS` und Impressum), sonst verworfen (Schreibbereich bleibt). Überblick-PDF:
  unkomprimierter `/Type /EmbeddedFile`-Stream mit `/FbEscape 1` (`/EmbeddedFiles` `feibeitsblatt-escape.json`, `/AF`) →
  „Zwischenstand-PDF hochladen“ → `readStartPdf` (ersetzt `readDraftPdf`; Kennzeichen und eingebettete Dateien in einem Durchlauf,
  ≤ 60 Objekte; ein Zwischenstand gewinnt immer, auch weiter hinten, sonst die erste Hülle; tolerant wie `/FbDraft 1`: FlateDecode,
  `/Length n 0 R`, ohne Kennzeichen, kompakt geschrieben; `/FbEscape 1` ohne brauchbare Hülle → `escape-bad`).
  **Block `ESCAPE:BEGIN`…`ESCAPE:END`** (reine Funktionen nach dem Block GROUP; `test/unit/escape.test.mjs`): `escB64urlBytes` (feste
  Reihenfolge: Länge zuerst, `%`-Kodierung, Form per beidseitig verankertem `^[A-Za-z0-9_-]+={0,2}$` und erst dann höchstens zwei „=“
  abschneiden – nie `/=+$/`, das läuft bei vielen „=“ in manchen Browsern quadratisch zurück –, `atob` in try), `escHull` (Objekt, Text oder Bytes; UTF-8 `fatal`;
  Größe immer als kompakte Hülle ≤ `ESC_MAX_BYTES` 96 KB gemessen – auch aus dem Zwischenstand; neues Objekt mit genau vier Feldern),
  `escCheck` (`"ok"`/`"mismatch"`), `cleanEscape` (fremde Daten: Objekte aus einzeln gelesenen, typgeprüften Feldern neu gebaut – nie
  Spread/`Object.assign` fremder Objekte, `__proto__` aus `JSON.parse`; Arrays erst kappen, dann verarbeiten; `code` muss "" oder ein
  gültiger Code sein, `room.id` passen, sonst `null`; `room.url` entfällt; Strings einzeilig ≤ 2000 (`escLine`), `notes[].text` ≤ 4000
  mit Zeilenumbrüchen (`escText`), ≤ 20 Stationen, Notizen und `resumes`, ≤ 30 Fehler je Station, Fehler ohne `item` entfallen; Namen
  ≤ 60; Klasse wie `KLASSE_RE`, sonst leer – dann fragt die Seite sie ab; Geburtsdatum nur als echtes Datum TT.MM.JJJJ, sonst leer).
  `confirm`: nur Ziffern (≤ 20) – wird nur angezeigt, nie geprüft. Weiter `escKuerzel`/`escPerson` (Vorbelegung: erste 3 bzw. 2
  Buchstaben per `nameCase`, Geburtstag ohne Jahr über `parseBdayInput`, `complete`, `okV/okN/okBday/okK`), `escPayload` (an die
  Lehrkraft genau `{room:{id, name}, word, completedAt, stations, resumes, check}`), `escTrim` (Notfall: `errors: []`,
  `omitted:"too_large"`), `escHasDetails`, `escCleanPayload`/`escSummary` (Lehrkraft; fehlerfrei = genau ein Versuch ohne Fehler, wie
  die Überblick-PDF des Raums; bei `omitted` Fehlerzahl `null`), `cleanEscapeSpec` (Blatt-Feld, `null` statt Fehler).
  **Ankunft** `escArrive(hull, src)` (`ESC.run` gegen späte Antworten; `escDrop()` in `startGo`, `importDraftPdf`, „Weiterschreiben“
  (`#resume-btn`), `openChecklist` und `openLegal` verwirft eine liegen gebliebene Ankunft samt Vorbelegung). `ESC.run` ist die
  Lauf-Kennung der Startseite: `startGo`, `importDraftPdf`, „Weiterschreiben“ und `escLoad` laden per `fetchSheet` (ändert `S` nicht) und
  übernehmen erst per `useSheet`, wenn ihr Lauf noch gilt – eine späte Antwort ändert nie das gerade geöffnete Blatt (sonst ging z. B.
  eine Abgabe an das Escape-Blatt, während der Schreibbereich ein normales zeigte). Hülle ungültig → `ESC_LINK_BAD`/`ESC_PDF_BAD`,
  `code: ""` → `ESC_NOT_OPEN`, Blatt fehlt → `ESC_NO_SHEET`, Netz/5xx → Meldung + `#start-esc-retry` „Erneut versuchen“ (die Daten bleiben
  im Arbeitsspeicher; hatte der Knopf den Fokus, bekommt er ihn nach einem erneuten Fehlschlag zurück, nach einem endgültigen Abbruch
  das Code-Feld), anderer Raum → `ESC_WRONG`; nach jedem endgültigen Abbruch (nicht bei Netzfehlern mit „Erneut versuchen“)
  `showResume()`. Dann nur Einzelarbeit (kein `#screen-mode`): liegt
  auf dem Gerät ein Zwischenstand derselben Person mit Text → direkt `openEditor()`, sonst `openPerson(false, pre)` mit `#p-escape`
  (`p.note`, `role="status"`; Lücken „Bitte trage noch … ein.“, Fokus aufs erste leere Feld, sonst `#p-btn` – dieses Element bekommt
  `aria-describedby="p-escape"` per `describedBy`, denn die vor dem Einblenden gefüllte Statusmeldung würde nicht angesagt), `sheetLine`
  „Escape-Room „…“ · n Aufgaben“, `#p-back` „← zur Startseite“ (verwirft, `#start-status` `ESC_BACK(src)` – „Diese Seite hat … nicht
  gespeichert.“, per Link zusätzlich der Satz zum Verlauf des Browsers; `S.escPending.src`). Bis zum Schreibbereich bleiben die Daten nur
  im Arbeitsspeicher (`S.escPending`; `escPendingFor`: Code und Raum müssen zum Blatt passen). `openEditor` klärt die Hülle vor allem
  anderen (`escFromHull`; eine neue Ankunft gewinnt gegen die Hülle im Zwischenstand – ersetzt sie eine andere, meldet das
  `p#esc-updated` (`role="status"`, per `liveFill` erst eingeblendet, dann gefüllt, mit dem Abschlusszeitpunkt), dieselbe Hülle bleibt still; die Prüfsumme wird immer neu gerechnet, nie
  gespeichert übernommen; Escape-Blatt ohne passende Hülle oder als Gruppe → `ESC_NEED`) und speichert sofort (`arrived`); `S.escape =
  {hull, rec, check}`. Alle Texte und Dateinamen nennen den Raum mit `S.sheet.escape.name` (vom Server), nie mit Daten aus dem Link.
  Startseite: der Code eines Escape-Blattes → `ESC_START`, kein Weiter; der Hinweis unter „Zwischenstand-PDF hochladen“ nennt die
  Überblick-PDF. **Zwischenstand** und Zwischenstand-PDF tragen die Hülle unverändert (`draftRecord` → `escape`, `cleanDraft` per
  `escHull`; Zwischenstand-PDF mit Zeile „Escape-Room: …“ und Punkt unter „Bitte beachte“, ohne `/FbEscape 1`, als
  `application/octet-stream` wie die übrigen Escape-PDFs – nur speichern, nie als Vorschau im Tab); `#sheet-meta` nennt das
  Finale, der Dialog „Abbrechen und Zwischenstand löschen“ auch die Daten aus dem Raum. Erstversuch und Abgabe: `payload.escape =
  escPayload(rec, escCheck(hull))` – nur verschlüsselt, ohne vollen Namen, ohne volles Datum, ohne Bestätigungscode, ohne `notes`; nie in
  `/api/feedback`; passt der Umschlag nicht, erst ohne Tippzeiten, dann `escTrim` (`sealPayload`, `sendSealed` bei 413/409) – eine
  Abgabe scheitert nie an den Daten aus dem Raum. Der Umschlag der Abgabe samt `escape` bleibt, wie er angekommen ist (ein `feedback2` älterer
  Seiten ersetzt ihn nicht); die Lösungs-PDF der Lehrkraft („Lösungs-PDF herunterladen“) enthält bei Escape-Blättern nur die Lösungsseiten (ohne
  `escPdfPages`). Ablauf-Kasten: letzter Punkt „Lösungen und Escape-Room-Überblick herunterladen“ + `STEP_LATE`. `#screen-done`: Gesamt-PDF (wartet
  wie sonst höchstens 20 s auf die Lösungen) =
  `makeSolutionsPdf` (Lösungsseiten) + `escPdfPages(pg, esc, {mode:"student"})` (Name, Geburtsdatum, Klasse, Bestätigungscode, Codewort,
  je Station Versuche und Fehler im ersten Versuch, neue Seite „Lösungserläuterungen“ mit „Genaue Daten: …“ 9 pt grau, „Verwendung von
  Zwischenstand-Dateien des Escape-Rooms“) über `pdfPager`/`pdfAssemble` (gemeinsam mit der Lösungs-PDF, Objektnummern unverändert),
  `application/octet-stream` (nur speichern, nie im Tab), `Escape-Room-<Raum>-Abschluss-<JJJJ-MM-TT>.pdf` (`escFileRoom`), nie
  Tippzeiten. Technisch gescheiterte Abgabe (`escFailKind`/`escMailNow`: sofort bei
  jedem Fehler außer `ESC_NOT_TECHNICAL` – Prüffehler des Servers –, 413 und den „weichen“: 429 `rate_limited` erst, wenn ein neuer Versuch
  nach `retryAfter` wieder scheitert, 409 `too_many_submissions` erst beim nächsten Fehlschlag (`S.escSoft`; jeder andere Fehler beginnt
  neu) – der Code steht öffentlich im Raum, ein gefülltes Blatt soll nicht gleich alle auf den unverschlüsselten E-Mail-Weg schicken; bei
  429 ohne „versuche es gleich noch einmal“): `#submit-esc` (erst eingeblendet, dann `#submit-esc-text` gefüllt – sonst nicht angesagt) mit
  `mailLink()` und `#submit-esc-pdf` „Abschluss-PDF für die E-Mail herunterladen“ (bewusst ein Knopf statt eines automatischen Downloads;
  `#submit-esc-note` nennt vollen Namen, Geburtsdatum, Bestätigungscode und Antworten; Vermerk `ESC_FAILED_PDF_NOTE` rot ganz oben,
  „Stand: … – noch nicht abgegeben“, `…-nicht-abgegeben.pdf`, ohne Tippzeiten; verborgen bei jedem neuen Versuch und nach Erfolg). **Lehrkraft-Ansicht:** `loadSubs` →
  `escCleanPayload` (eigenes try/catch); `escDetailDom` nur bei Escape-Blättern (sonst wird `escape` ignoriert): `.desc-h` mit dem
  Namen des Blattes, `.desc-sum` „Abgeschlossen am … · im ersten Versuch fehlerfrei: x von n Stationen · Fehler im ersten Versuch
  insgesamt: f · Zwischenstand-Dateien des Escape-Rooms: k|keine“ (bei `omitted` „nicht übermittelt …“; ohne Daten „Ohne Daten aus dem
  Escape-Room.“), fremde Kennung `.desc-warn`, `.desc-check` (`ESC_CHECK_TEXT`: „stimmt – ein Indiz, kein Beweis.“ bzw. `.bad` „stimmt
  nicht – der Datensatz wurde verändert oder ist beschädigt.“), `details.desc-more` „Überblick ansehen“ (erst beim Aufklappen,
  `escOverviewDom`), `button.desc-pdf` „Überblick als PDF herunterladen“ (`escPdfPages` mode `teacher`: Kürzel, Geburtstag ohne Jahr,
  Klasse, Prüfsummen-Satz, ohne Bestätigungscode und ohne Lösungserläuterungen; `Escape-Room-<Raum>-Ueberblick-<Code>-Eintrag-<id>.pdf`).
  Nur `textContent`/DOM-APIs. **Datenschutz:** `privacyShortText` bleibt unverändert (typing.test prüft ihn wörtlich); die Sätze zum
  Escape-Room sind eigene Knoten ohne Tippzeit-Wörter (voller Name, Geburtsdatum und Bestätigungscode bleiben auf dem Gerät – außer der
  Zwischenstand wird online gesichert: dann liegen sie verschlüsselt mit darin; `escPrivacyShort`, `escPrivacyEditor`, `ESC_PRIV.stay` und
  `PV_ESC_NOTE` sagen das, siehe Online-Zwischenstand): `p.privacy#p-privacy-esc` (`escPrivacyShort`) unter `#p-privacy-short`,
  `p#privacy-esc` (`escPrivacyEditor`) unter `#privacy`, `privacyNoticeDom(…, {escape: name})` (Option hinter `ttSwitch`) mit Absätzen
  bzw. Listenpunkten aus `ESC_PRIV` (Wozu; Welche Daten – nach dem `TT_ACCESS`-Absatz, mit der Rechtsgrundlage Buchst. b bzw. § 25
  Abs. 2 Nr. 2 TDDDG, die Liste „Rechtsgrundlage“ bleibt gleich; Lehrkraft samt „verschlüsselt bei Cloudflare gespeichert“ – der
  Cloudflare-Punkt selbst bleibt unverändert; E-Mail-Weg `escMailItem` – sonst stimmte „nicht deinen vollen Namen …“ nicht; Wie lange
  samt Browser-Verlauf des Links und Verlaufs-Synchronisierung und Aufbewahrung der E-Mail „bis deine Lehrkraft sie übernommen hat“ –
  Entscheidung des Betreibers offen). „Impressum & Datenschutz“: `#legal-escape` in allgemeiner Form, `#legal-privfull`
  unverändert; Vorschau der Lehrkraft: `PV_ESC_NOTE` in `#pv-preview-note`. **Tests:** `escape.test.mjs` (Testvektoren, 200 Zufallstexte
  gegen die Kopie in `test/escape-fixture.mjs`; dort auch `escHull`, `b64url` und `overviewPdf(hull, {flate, marker, compact, lenRef})`
  im Objektaufbau der Überblick-PDF des Raums), lib-/worker-Tests, Smoke-Schritt „Escape-Room-Blatt“ (auch: KI-Prompt ohne mitgeschickte
  Raum-Daten, D1 ohne Klartext), E2E 7n/7o (eigene Fixtures: unkomprimiert, FlateDecode ohne Kennzeichen, manipulierte Prüfsumme;
  Wettlauf langsames Escape-Blatt gegen hochgeladenen Zwischenstand eines normalen Blattes – Abgabe an dessen Code; Hash weg auch bei
  einem Syntaxfehler im großen Skript; Fokus nach erneut gescheitertem „Erneut versuchen“; `#esc-updated`; E-Mail-Weg bei 404 sofort,
  bei 409/429 erst später; zweimal 413 → ohne Tippzeiten, dann ohne Fehler-Einzelheiten samt Lehrkraft-Kurzfassung; die finale
  KI-Rückmeldung in D1 als `final_env` entschlüsselt, der Umschlag der Abgabe samt `escape` und `typing` unverändert, Lösungs-PDF der Lehrkraft
  (Rückmeldung aus `finalEnv`) nur mit den Lösungsseiten; `#b-import` folgt
  dem Haken; `ESCAPE_PDF_OUT=<Ordner>` speichert die PDF-Dateien und Bildschirmfotos). Testdaten frei erfunden, `confirm` in Tests eine beliebige
  Ziffernfolge; keine Datei aus einem echten Escape-Room als Fixture.
- **Zwischenstand-PDF aus Unterricks (Übergabe-Protokoll v1, Nachtrag 45 – Wunsch der Lehrkraft vom 23.11.2026):** Unterricks (die
  Unterrichtsplattform derselben Lehrkraft, eigenes Repository) zeigt ein Feibeitsblatt aus einer früheren Sitzung erneut an; Schüler:innen wählen
  dort ihre Zwischenstand-PDF, Unterricks liest sie (≤ 5 MB = `PDF_MAX_BYTES`, beginnt mit `%PDF-`) und öffnet beim Klick auf „Im Feibeitsblatt
  weiterarbeiten“ `FB_URL + "#von-unterricks"` per `window.open` **ohne** noopener. **Feibeitsblatt:** ganz oben im großen Skript (neben dem
  Escape-Link) `unterricksHash(location.hash)` (genau `#von-unterricks`) → `fromUnterricks`, der Hash sofort per `history.replaceState` weg (auch
  ohne öffnenden Tab); nach dem Aufbau der Seite (nach `showResume` bzw. Checkliste/Impressum) `if (fromUnterricks) unterricksListen()`: ohne
  `window.opener` nichts; sonst **erst** der `message`-Listener (der einzige im Skript), **dann** `opener.postMessage({kind: "feibeitsblatt-bereit",
  v: 1}, t)` für jedes `t` aus `unterricksReadyTargets(local)` = genau `UNTERRICKS_ORIGINS` (`https://unterricks.de` – erster Eintrag, laufendes
  Unterricks, auch Ziel von `claudeUrlOf` –, `https://unterricks.janrickmer.de`, `https://unterricks.feindt.workers.dev`; die Test-Instanz
  `test.unterricks.de` gehört nicht dazu); läuft die Seite selbst lokal (`unterricksLocal`: Hostname genau `127.0.0.1` oder `localhost`, nur
  Tests) stattdessen `"*"` – der Port einer lokalen Unterricks-Seite lässt sich nicht erkennen, die Nachricht enthält nichts außer `kind` und `v`
  (Entscheidung bei der Umsetzung). **Angenommen** wird (`unterricksDecide`) nur eine Nachricht mit `event.source === window.opener`,
  `unterricksOriginOk(event.origin, local)` (exakter Vergleich mit `UNTERRICKS_ORIGINS`; lokal zusätzlich `http://127.0.0.1` bzw.
  `http://localhost` mit beliebigem Port), `kind: "unterricks-zwischenstand"` und `v: 1` – andere Nachrichten werden nicht beachtet (keine
  Antwort) – und nur **eine** je Seitenaufruf: die erste mit passender Quelle, Herkunft, `kind` und `v` zählt, auch wenn sie abgelehnt wird; danach
  ist der Listener weg, spätere Nachrichten bleiben ohne Wirkung und ohne Antwort. Abgelehnt (`ok: false`): `pdf` kein bzw. ein leerer
  ArrayBuffer → `kein-pdf` (Meldung `PDF_NOT_DRAFT` in `#start-err`), größer als `PDF_MAX_BYTES` → `zu-gross` (`PDF_TOO_BIG`, dieselbe Meldung
  wie beim eigenen Hochladen), nicht auf `screen-start` oder ein Dialog offen (`dlgResolve`) → `beschaeftigt` (der Bildschirm bleibt, wie er ist).
  Sonst `importDraftPdf(new Blob([pdf], {type: "application/pdf"}))` – **genau der Weg von „Zwischenstand-PDF hochladen“** (alle Prüfungen,
  Rückfrage bei einem neueren Stand auf diesem Gerät, dieselben Meldungen, auch eine Überblick-PDF eines Escape-Rooms). Die Antwort kommt erst
  danach, nur an `event.source` mit `event.origin` (nie `"*"`): `unterricksReply(ok, grund)` = `{kind: "feibeitsblatt-zwischenstand-angekommen",
  v: 1, ok, grund?}` (`ok` = Rückgabe von `importDraftPdf`; `grund` nur `zu-gross` | `kein-pdf` | `beschaeftigt` – ein gescheitertes Hochladen
  antwortet `ok: false` ohne Grund, die Meldung steht auf der Startseite). `name` der Nachricht wird nicht gelesen. An einen Server geht dabei
  nur das Laden des Blattes per Code (wie beim eigenen Hochladen); die PDF geht nur von Tab zu Tab im selben Browser (postMessage) – deshalb
  bleiben die Datenschutztexte unverändert (dieselben Daten, derselbe Weg wie eine selbst gewählte Datei). Ohne Hash oder ohne öffnenden Tab
  ändert sich nichts. Unterricks zeigt bei `ok: true` „Dein Zwischenstand ist im Feibeitsblatt geöffnet.“, sonst (und ohne Bereitschaft binnen
  10 s, z. B. eine ältere Feibeitsblatt-Seite) den Rückfall „Tippe im Feibeitsblatt auf „Zwischenstand-PDF hochladen“ …“. Adressen und Nachrichten
  ändern sich nur zusammen mit Unterricks (dort `feibeitsblattUrl`) und mit einer neuen Version `v`. Reine Helfer zwischen
  `/* UNTERRICKS:BEGIN` und `/* UNTERRICKS:END */` (`test/unit/unterricks.test.mjs`: Hash, Hosts, Herkünfte, Ziele, Nachrichten, Antwort,
  `unterricksListen` mit nachgebauter Umgebung; `importDraftPdf`/`escArrive`/`escLoad` mit nachgebauter Umgebung: das Ergebnis ist `true` genau
  dann, wenn danach der Schreibbereich bzw. die Angaben offen sind, bei einem neueren Stand auf dem Gerät erst nach der Rückfrage); E2E-Helfer
  `unterricksStandIn(context, url)` (Attrappe per `context.route`: öffnet wie Unterricks, wählt die Datei einmal und überträgt je Klick eine
  Kopie; Fehler und Anfragen aller Tabs des Kontexts per `context.on("weberror")`/`context.on("request")` von Anfang an – ein neuer Tab kann
  sein Skript ausgeführt haben, bevor das `page`-Ereignis im Test ankommt), E2E 3f (Attrappe unter einer lokalen Adresse `MOCK_URL` +
  `/unterricks-attrappe/sitzung`, als fremde Herkunft `http://127.0.0.2:<MOCK_PORT>`; echte Zwischenstand-PDF aus „Zwischenstand sichern (online und als
  PDF-Datei)“ – dabei genau ein `PUT /api/draft`, die Übergabe selbst schickt nichts dergleichen; zweiter Klick mit derselben Datei bei neuerem Stand auf dem Gerät → Rückfrage, Antwort erst danach, `ok:true` bei beiden
  Antworten), 3g (unter `https://unterricks.de` und `https://unterricks.janrickmer.de`, fremd `https://test.unterricks.de`,
  `https://unterricks.de.example.org` und `https://unterricks.example.org` – ein Pop-up von einer öffentlichen
  Adresse auf 127.0.0.1; bleibt 3g beim Öffnen hängen, womöglich Chromiums „Local Network Access“; braucht die PDF aus 3f in `S.utPdf`), 7n
  (Überblick-PDF über die Attrappe → Angaben bzw. vorhandener Zwischenstand, `ok:true`; nicht freigeschaltet → `ok:false`). **Von Unterricks
  erwartet** (Prüfbefund vom 23.11.2026, dort umzusetzen): je Klick eine Kopie übertragen (`pdf.slice(0)`) – sonst ist seine Datei nach dem
  ersten Senden leer und ein zweiter Klick bekäme `kein-pdf` –, und nach den 10 s weiter auf eine späte Bereitschaft hören und dann noch senden
  (eine langsam ladende Seite bekäme den Zwischenstand sonst nie; der Rückfall-Satz steht im Tab von Unterricks, den die Schüler:innen gerade
  nicht sehen).
- **Online-Zwischenstand mit Zwischenstand-Code (Wunsch des Betreibers vom 24.11.2026):** Schüler:innen sollen die Zwischenstand-PDF nicht
  mehr herunter- und wieder hochladen müssen. **Entscheidungen des Betreibers:** online gespeichert wird **nur auf Klick** auf `#ed-pdf`
  („Zwischenstand sichern (online und als PDF-Datei)“, `DC_BTN`), nie automatisch (`saveDraft`/`scheduleSave`/`openEditor` rufen nie die
  API); **nicht mit dem Namen verknüpft** (an den Server gehen nur Kennung, Blatt-Code und Umschlag); ein Code je Bearbeitung;
  30 Tage nach dem letzten Sichern, gelöscht auch mit dem Blatt und – best effort vom Browser – nach der Abgabe; „Abbrechen und
  Zwischenstand von diesem Gerät löschen“ löscht den Online-Stand **nicht** (geteiltes Schul-iPad aufräumen, zu Hause mit dem Code
  weiter); scheitert das Online-Speichern, entsteht die PDF trotzdem wie bisher. **Block `/* DRAFTCODE:BEGIN` … `/* DRAFTCODE:END */`**
  (reine Funktionen nach dem Block ESCAPE – die Konstanten stehen vor den Datenschutztexten, die `DC_BTN`/`DC_DAYS` zitieren; kein
  `$`/`S`/`h`/`document`/`api`; `test/unit/draftcode.test.mjs`): `DC_ALPHABET` (= Alphabet der Blatt-Codes), `DC_LEN` 8, `DC_RE`,
  `DC_ID_RE` (= `DRAFT_ID_RE` in lib.js), `DC_DAYS` 30 (= `LIMITS.draftDays`), `dcNorm` (wie `normCode`), `dcValid` (8 Zeichen, ≥ 1
  Buchstabe, ≥ 1 Ziffer), `dcFmt` (`XXXX-XXXX`), `dcNew(rnd)` (Bytes ≥ 248 verworfen – ohne Modulo-Bias; im Skript `dcNew(rand)`),
  `dcState(o)` (fremde Daten → `{code, at, until}`: Code nur in gültiger Form, Zeitpunkte nur zusammen, Ganzzahlen, `until > at`),
  `dcOut(code, at, until)` (so schreibt `draftRecord` sie: `saveCode`, nach gelungenem Sichern `savedOnlineAt`/`savedOnlineUntil`),
  `dcTimes(r)` (Antwort des Servers), `dcDerive`/`dcSeal`/`dcOpen`/`dcEnvFits` (siehe Krypto; `subtle` und Zufallsquelle als Parameter),
  `dcDay`/`dcDate`/`dcClock` (Ortszeit) und alle Texte. **Zustand:** `S.saveCode`, `S.savedOnlineAt`, `S.savedOnlineUntil` (ms; 0 = noch nie
  online gesichert), im Zwischenstand gemerkt; `openEditor` liest sie nur über `dcState(d)` (lokaler Stand, PDF, geladener Stand),
  `resetStudent` und die Abgabe leeren sie. **Sichern** (Klick-Handler von `#ed-pdf`, kein Dialog; Knopf währenddessen gesperrt
  „Zwischenstand wird gesichert …“ – PBKDF2 und Netz dauern): `saveDraft()` → ohne Code `S.saveCode = dcNew(rand)` und sofort speichern →
  `d` = Datensatz der PDF → `draftKeys(code8)` (`dcDerive`, je Code im Arbeitsspeicher gemerkt: `dcKeyCache`, ≤ 8, ein Fehlschlag nicht) →
  `dcSeal` → passt der Umschlag nicht (`dcEnvFits`: `TT_ENV_MAX`, bei Blättern mit Foto-Aufgabe `PHOTO_ENV_MAX` – wie bei Abgaben), gar nicht
  erst senden → `PUT /api/draft` `{id, code: Blatt-Code, envelope}` (Timeout 60 s) → `dcTimes` → `S.savedOnlineAt/-Until`, `saveDraft()`,
  `renderDraftCode()` → PDF mit `online` (der Datensatz der Datei trägt dann auch Zeitpunkt und Frist; verschlüsselt wurde er ohne sie – sonst
  gleich) → Statuszeile `dcSavedText` „Zwischenstand online und als PDF-Datei gesichert – dein Zwischenstand-Code: XXXX-XXXX“. Jeder Fehler
  beim Online-Teil (`ApiError`, sonst `crypto`) → PDF ohne `online`, Statuszeile (als Fehler gefärbt) `dcFailText` „Zwischenstand nur als
  PDF-Datei gesichert – online hat es nicht geklappt (<Grund>). Die Datei kannst du wie bisher unter „Zwischenstand-PDF hochladen“ hochladen.“
  (`dcFailReason`: keine Verbindung / zu groß / zu viele Anfragen aus diesem Netz / schon sehr viele Zwischenstände zu diesem Blatt / Blatt
  gibt es nicht mehr / nicht verschlüsselbar / „der Server hat ihn nicht angenommen“); ein früher online gesicherter Stand und seine Anzeige
  bleiben. Die PDF enthält genau den Stand vom Klick (wer währenddessen weitertippt, hat das erst nach erneutem Sichern online). Wettläufe:
  `dcGone` (Codes abgegebener Bearbeitungen) – kommt ein laufendes Sichern erst nach der Abgabe an, wird der Stand gleich wieder gelöscht,
  keine PDF; wurde der Schreibbereich inzwischen verlassen („Abbrechen“), kommt nur noch die gewünschte Datei (kein Zustand, keine
  Statuszeile – `same`). **Sichtbar im Schreibbereich:** `p#draft-code.notebox` (`role="status"`, in `header.sheet-head` vor
  `#esc-updated`; `renderDraftCode`: erst einblenden, dann füllen – wie `liveFill`, mit `_seq`; nur Textknoten, der Code in `b.dcode`)
  `dcNoteParts` „Zwischenstand-Code: XXXX-XXXX – online gesichert am TT.MM. um HH:MM Uhr, abrufbar bis TT.MM.JJJJ. Was du danach schreibst,
  ist erst nach erneutem Sichern online.“ – sobald `S.saveCode` und beide Zeitpunkte da sind, also auch nach Neuladen/„Weiterschreiben“,
  über Code oder PDF; `clearEditor` blendet ihn aus. **Laden** (Startseite): `.sub` „… – oder deinen Zwischenstand-Code.“, `#code-hint`
  „6 Zeichen, z. B. K7Q-M4X. Dein Zwischenstand-Code (8 Zeichen, steht oben in deiner Zwischenstand-PDF) gehört auch hierher.“, der Hinweis
  unter „Zwischenstand-PDF hochladen“ nennt den Code als einfacheren Weg. `loadDraftByCode(code8)`: kein möglicher Code → `DC_BAD` ohne
  Anfrage; `escDrop()`, Lauf-Kennung `ESC.run` (ein späterer Weg von der Startseite gewinnt, eine späte Antwort ändert nichts), `#start-status`
  `DC_LOADING`; `draftKeys` → `POST /api/draft/load` `{id}` (nur die Kennung) → 404 (`draft_not_found`, auch ein älterer Worker ohne Route) →
  `DC_NOT_FOUND` „Zu diesem Zwischenstand-Code ist kein Zwischenstand gespeichert (mehr). Prüfe den Code – … 30 Tage … Hast du die
  Zwischenstand-PDF noch, lade sie unter „Zwischenstand-PDF hochladen“ hoch.“, sonst `startErr` (Netz, 429 – unbekannte Codes zählen beim
  Server als `lookup_miss`) → `dcOpen` → **`cleanDraft`** (die einzige Tür für geladene Datensätze) → nicht lesbar, kein Zwischenstand oder
  ein anderer Blatt-Code als der des Servers → `DC_BROKEN` → `saveCode` = der eingegebene Code (auch wenn im Datensatz keiner oder ein
  anderer stünde), Zeitpunkte vom Server → `openLoadedDraft(d, run, "code")` (siehe Zwischenstand als PDF; Rückfrage bei neuerem Stand auf
  dem Gerät mit `dcNewerText`/`DC_NEWER_OK` „Online gesicherten Stand“) → `openEditor`: Statuszeile `DC_LOADED` „Online gesicherten
  Zwischenstand übernommen“, sofort lokal gespeichert, derselbe Code gilt weiter (das nächste Sichern ersetzt den Online-Stand). Wird der
  neuere Stand des Geräts weitergeführt, übernimmt er den Code des geladenen Stands, wenn er selbst keinen hat, und bei demselben Code den
  späteren Zeitpunkt des Online-Sicherns (`S.importCode`, `adopted` → sofort speichern). **Nach der Abgabe** (`submitAll`, erst nach HTTP 200):
  `dcGone.add`, `dropOnlineDraft(S.saveCode)` → `DELETE /api/draft` `{id}` – best effort, Fehler still (der Server löscht sonst nach 30
  Tagen), der Code wird verworfen; auch ohne bekannten Online-Stand gesendet, sobald es einen Code gibt (er kann von einem anderen Gerät
  stammen). Gibt jemand auf einem Gerät ab, das den Code nicht kennt (dort neu begonnen), bleibt der Online-Stand bis zur Frist – die
  Hinweise sagen deshalb „von dem Gerät aus, auf dem du mit ihm weitergearbeitet hast“. **„Abbrechen“** (`#ed-cancel`): kein `DELETE`; der
  Dialog hängt mit bekanntem Online-Stand `dcCancelText` an („ Dein online gesicherter Zwischenstand (Stand vom TT.MM. um HH:MM Uhr) wird
  dabei nicht gelöscht: Mit deinem Zwischenstand-Code XXXX-XXXX kannst du ihn bis zum TT.MM.JJJJ auf der Startseite wieder laden.“), sonst
  bleibt er wörtlich wie bisher; „Nein, Zwischenstand von diesem Gerät löschen“ (`#resume-del`) unverändert. **Lehrkraft:** sieht online
  gesicherte Zwischenstände nie (nicht entschlüsselbar, keine Liste, keine Zahl); der Dialog „Feibeitsblatt löschen?“ sagt nach „Der Code
  wird ungültig.“: „Auch Zwischenstände, die Schüler:innen zu diesem Feibeitsblatt online gesichert haben, werden dabei gelöscht (ihre
  Zwischenstand-PDF-Dateien bleiben).“ **Was online liegt:** genau der
  Datensatz der Zwischenstand-PDF – Antworten, Angaben (`person`), ggf. erste Fassung und KI-Feedback, Fotos, bei einem Escape-Room-Finale die
  Hülle (voller Name, Geburtsdatum, Bestätigungscode), der Widerspruch gegen die Tippzeit-Messung als Vermerk; **keine Tippzeiten**, solange
  `TT_KEEP_IN_DRAFT` aus ist (mit `true` stünden sie auch online – dann die Sätze hier und im README anpassen, sie sagen nichts von
  Tippzeiten). Gilt für Einzelarbeit, Gruppen und Escape-Blätter gleich; die Übergabe aus Unterricks bleibt unverändert. **Datenschutztexte**
  (nur so weit geändert, dass sie mit der neuen Möglichkeit wahr bleiben; keine Tippzeit-Wörter, nie „Server in der EU“):
  `privacyShortText` – ein Satz nach der Löschfrist „Nur wenn du deinen Zwischenstand online sicherst, liegt auch er verschlüsselt auf dem
  Server – laden kann ihn nur, wer deinen Zwischenstand-Code kennt.“ (ihr: „Nur wenn ihr euren Zwischenstand online sichert, … wer euren
  Zwischenstand-Code kennt.“); `KLASSE_HINT_*` „… nur auf diesem Gerät – außer du sicherst ihn selbst online.“; `renderPrivacy` (nach „…
  „Abbrechen und Zwischenstand löschen“ wählen.“): „Nur wenn du oben auf „<DC_BTN>“ klickst, wird er zusätzlich verschlüsselt auf dem Server
  dieser Seite gespeichert, und du bekommst eine PDF-Datei mit deinem Zwischenstand-Code – … Den Schlüssel bildet der Code, den der Server nie
  erhält: Wer den Code kennt, kann den Stand laden; … gib Datei und Code nicht weiter. Online wird der Stand 30 Tage nach dem letzten Sichern
  gelöscht, schon vorher nach deiner Abgabe oder mit dem Feibeitsblatt; „Abbrechen und Zwischenstand löschen“ löscht ihn dort nicht.“ (der
  frühere Halbsatz „mit „Zwischenstand als PDF-Datei sichern“ kannst du ihn mitnehmen …“ ist darin aufgegangen); `DRAFT_STAY`/
  `PRIV_IHR.draftStay` (Wie lange: dahinter „Nur wenn du auf „<DC_BTN>“ klickst, wird er zusätzlich verschlüsselt auf dem Server gespeichert.
  Dort wird er 30 Tage nach dem letzten Sichern gelöscht – schon vorher, wenn du deine Arbeit abgibst (dann löscht ihn diese Seite von dem
  Gerät aus, auf dem du mit ihm weitergearbeitet hast) oder wenn deine Lehrkraft das Feibeitsblatt löscht – und liegt danach noch
  `BACKUP_DAYS` in der Datensicherung der Datenbank; „Abbrechen und Zwischenstand löschen“ löscht nur den Stand auf diesem Gerät. Die
  PDF-Datei …, löschst du selbst.“); `DRAFT_ONLINE_DU` bzw. dieselben Schlüssel in `PRIV_IHR`: `draftPurpose` (Wozu, nach
  `checkPurpose`), `draftTeacher` (am Ende des Lehrkraft-Punktes: „Einen Zwischenstand, den du online sicherst, kann auch sie nicht lesen
  – ihn kann nur laden, wer deinen Zwischenstand-Code kennt.“), `draftCloud` (im Cloudflare-Punkt nach „… dort nur verschlüsselt.“:
  Schlüssel aus dem Code im Browser gebildet, „den Code erhält der Server nie. Er speichert dazu nur den Code des Feibeitsblattes, den
  Zeitpunkt und die Größe – keinen Namen.“, der Code steht auch in der PDF), `draftChoice` (Musst du …?: „Ob du deinen Zwischenstand online
  sicherst, entscheidest du selbst – ohne deinen Klick bleibt er nur auf diesem Gerät.“), `draftRights` (Deine Rechte, nach „… löschst du
  selbst.“: „Einen online gesicherten Zwischenstand kann auch der Betreiber nur mit deinem Zwischenstand-Code finden und löschen.“);
  Rechtsgrundlage: erster Punkt „dein Zwischenstand (auch der online gesicherte)“ (Buchst. b, die Liste sonst unverändert – `privBases`
  der E2E-Tests); Escape-Room (`escPrivacyShort` „… auf diesem Gerät – außer du sicherst deinen Zwischenstand online (dann liegen sie
  verschlüsselt mit darin); …“, `escPrivacyEditor`, `ESC_PRIV.stay`, `PV_ESC_NOTE`) und Foto (`photoShort`, `photoData`, `#legal-photo`)
  nennen, dass die Daten im online gesicherten Zwischenstand verschlüsselt mit auf dem Server liegen. `TT_SWITCH_SCOPE` ist unverändert
  (bleibt wahr: ein nach dem Widerspruch gesicherter Stand bringt den Vermerk auf jedes Gerät mit). **Weiter vom Betreiber zu prüfen**
  (README, „Online gesicherter Zwischenstand“): Buchst. b für das Online-Speichern (ein Knopf für beides – eine PDF ohne Online-Speichern
  gibt es nur, wenn es scheitert), keine eigene Löschmöglichkeit vor Ablauf der 30 Tage außer der Abgabe, Escape-Daten im Online-Stand,
  die Frist. **Tests:** Unit `draftcode.test.mjs` (Block ohne Abhängigkeiten, Alphabet/`DC_DAYS`/`DC_ID_RE` gegen lib.js, `dcNew` ohne
  Bias, `dcState`/`dcOut`/`dcTimes`, Ableitung gegen `node:crypto`, Umschlag gegen `validateDraftEnvelope` samt Größengrenze, alle Texte
  wörtlich und ohne Tippzeit-Wörter, `loadDraftByCode`/`openLoadedDraft` mit nachgebauter Umgebung und dem echten `cleanDraft` – falscher
  Code, beschädigter Umschlag, anderes Blatt, 429, Rückfrage, später Weg –, `makeDraftPdf` mit/ohne `online` samt Aufbau und Seitenrand,
  Stellen im Skript: nur auf Klick, Reihenfolge in `startGo`, `DELETE` nur nach der Abgabe, Datenschutztexte); `unterricks.test.mjs`
  (`importDraftPdf` + `openLoadedDraft`); E2E 3h (eigenes Blatt ohne KI, wird gelöscht): Startseite, PUT-Body (`id` 64 Hex, `{v, iv, ct}`,
  kein Klartext, nicht der Code), Statuszeile und `#draft-code`, Kennung und Inhalt unabhängig nachgerechnet/entschlüsselt, PDF (rote
  Zeile zuerst, Datensatz samt `saveCode`), Zeile in `drafts` (nur `id, sheet_code, saved_at, bytes, data`), frisches Gerät mit dem Code
  (klein, mit und ohne Bindestrich), erneutes Sichern ersetzt (dieselbe Kennung, eine Zeile), neuerer Stand auf dem Gerät → Rückfrage,
  „Abbrechen“ mit `dcCancelText` (kein `DELETE`, der Code lädt wieder), falscher Code → `DC_NOT_FOUND`, PUT 500 und Netzfehler per
  `page.route` → PDF ohne rote Zeile + Statuszeile, diese PDF hochgeladen (derselbe Code gilt weiter), Abgabe → `DELETE` `{id}` → Zeile
  weg, Code lädt nichts mehr, Blatt gelöscht → Stände weg. Auch 3f (dort jetzt genau ein `PUT /api/draft`) und 2 (Statuszeile, `saveCode`
  im Datensatz) laufen über den neuen Knopf.
- **Live-Gruppenarbeit (Wunsch des Betreibers vom 24.11.2026):** Partner- und Gruppenarbeit läuft live an einem oder mehreren Geräten.
  **Entscheidungen des Betreibers:** in einer Aufgabe schreibt immer nur ein Gerät (wer tippt, hält sie, bis einige Sekunden nicht getippt
  wird; die anderen sehen den Text mitwachsen; eine Tabelle zählt als ein Feld); die Gruppensprecherin bzw. der Gruppensprecher trägt alle
  Kürzel und die Klasse ein und bekommt Zugangswort und Zahlencode, wer sich dazuschaltet, gibt nur beides ein; keine Tippzeit-Messung bei
  Gruppen; Durable Objects + WebSocket, der gemeinsame Stand liegt nur verschlüsselt beim Server. Abgeleitet: jede neue Gruppenarbeit ist
  live (Escape-Blätter weiter nur Einzelarbeit), Zahlencode 5 Ziffern (10000–99999), Zugangswort aus `LIVE_WORDS` (402 Wörter, nur a–z,
  4–9 Buchstaben – ≈ 25 Bit zusammen: Schutz gegen Erraten über die API, nicht gegen Durchprobieren mit Datenbankzugriff; die Hinweise
  sagen deshalb nur „verschlüsselt“ und nennen, wer lesen kann), Einmaligkeit je Blatt sichert der Server (409 `room_taken` → neu würfeln,
  `LIVE_CREATE_TRIES` 6), der Hinweis an gesperrten Aufgaben nennt keinen Namen, Rückfall ohne Live-Verbindung = lokaler Gruppen-Weg.
  **Server** (`worker/live.js`, Kopfkommentar = Protokoll; nicht ohne Not ändern): Durable Object `LiveRoom` (einfache Klasse,
  WebSocket-Hibernation, kein `setTimeout`/`setInterval`, Zustand je Verbindung in `serializeAttachment`), ein Raum je Gruppe, Name `rid =
  sha256("live|" + Code + "|" + room)`, EU-Jurisdiktion (`env.LIVE.jurisdiction("eu")`; lokal unter `wrangler dev` ohne). Im Raum: Kopf `m`
  (`{v, code, rid, n, photo, meta, createdAt, sub}`), `t` (letzte Änderung, höchstens alle 10 min fortgeschrieben), `k:<Schlüssel>` → `{v,
  ver}`; Schlüssel `a<i>` Antwort zu Aufgabe i (0-basiert), `f<i>` erste Fassung + KI-Feedback (Prüfungen samt Hinweisen; mit `base` mehrfach setzbar), `fs` Signatur des
  gesendeten Erstversuchs, `sol` Lösungen nach der Abgabe; `LIVE` (idleDays 30, lockMs 30 s, claimMs 6 min, submitMs 3 min, maxConns 24,
  textValue 64 KB, photoValue 640 KB, solValue 1536 KB, metaValue 4096, setsPerMin 150). Nachrichten Browser → Raum: `lock`/`unlock {k}`,
  `pv {k, v}` (Vorschau, nicht gespeichert, belegt die Aufgabe), `set {k, v, base?}`, `claim`/`release {ks}`, `claimsub`, `unsub`, `sub
  {attempt, receivedAt?, sol?}`; Raum → Browser: `init {you, n, m:{createdAt, meta, tasks, idleDays, sub}, st, lk, cl, sc}`, `peers`, `pv`,
  `set`, `ack`, `lock`, `claim`, `subclaim`, `sub`, `deny {why: bad|big|submitted|submitting|locked|stale|set|claimed|nosub|noclaim|unknown|
  error}`; `ms` = Restdauer einer Sperre/Zusage (der Raum meldet den Ablauf nicht); Schließcodes 4404 (Raum weg), 4409 (zu viele Geräte),
  4400/4413/4429; `"ping"` → `"pong"` ohne das Objekt zu wecken. Wecker: ohne Abgabe 30 Tage nach der letzten Änderung alles weg; nach
  der Abgabe täglich (und bei jedem Verbinden) nachsehen, ob es sie in `submissions` noch gibt – sonst `k:sol` weg und `sub.gone`; Blatt
  weg → alles weg (beim Löschen eines Blattes bis zu 30 Räume sofort per `/wipe`). `sub` zählt nur, wenn die Abgabe (Kennung, stage final)
  in D1 steht. Free-Plan: je Tag 100 000 Anfragen (20 eingehende WebSocket-Nachrichten = eine) und 100 000 geschriebene Zeilen (jedes
  `set` = 1) → **Vorschau (`pv`) oft, Speichern (`set`) selten**; fällt der Baustein aus: 503 `live_unavailable`, alles andere läuft.
  **Krypto (nur im Browser, nie ändern ohne neue Version; identisch zu `deriveLiveKeys`/`sealLive`/`openLive` in test/smoke.mjs):**
  `liveDerive(subtle, code6, wort, zahl)`: `master` = PBKDF2-HMAC-SHA256(Passwort `"feibeitsblatt/live/v1|" + CODE6 + "|" + wort + "|" +
  zahl`, Salt `"feibeitsblatt/live/v1"`, 600 000, 256 Bit); HKDF-SHA256 (leeres Salt): `info` `feibeitsblatt/live/id/v1` → `room` (64 Hex,
  geht an den Server), `feibeitsblatt/live/enc/v1` → AES-GCM-256 (nicht exportierbar). Jeder Wert `Base64(IV 12 ‖ Chiffrat)` über
  UTF-8-JSON (`liveSeal`/`liveOpen`): `meta {v:1, gruppe, klasse, attempt}` (attempt = die **gemeinsame Kennung der Bearbeitung** für
  Erstversuch und Abgabe), `a<i> {t: Textform, p?: Foto}`, `f<i> {first, fb, at}`, `fs {sig}` (wie `fbtSig`), `sol` (unten). Alles
  Entschlüsselte ist fremde Eingabe: `liveOpenVal` (unlesbar → `null` = leer, nie ein Abbruch), `liveCleanMeta` (über `cleanGroup`,
  attempt 16 Hex), `liveCleanAnswer` (≤ `MAX_ANSWER`, Foto nur über `cleanPhoto`), `liveCleanFb` (`normFb`), `liveCleanSig`,
  `liveCleanSub`, `liveCleanSol`.
  **Block `/* LIVE:BEGIN */ … /* LIVE:END */`** (reine Funktionen, braucht nur `asciiDigits` aus BDAY; `test/unit/liveclient.test.mjs`):
  `LIVE_WORDS`, `liveWord(rnd)`/`liveNumber(rnd)` (ohne Modulo-Bias), `normLiveWord` (klein, ä→ae …, nur a–z, ≤ 20), `normLiveNumber`
  (`asciiDigits`, nur Ziffern), `liveWordOk`/`liveNumberOk` (genau 5), Takt `LIVE_PV_MS` 1000, `LIVE_SET_IDLE_MS` 1500, `LIVE_SET_MAX_MS`
  8000, `LIVE_UNLOCK_MS` 4000, Verbindung `LIVE_PING_MS` 25 s, `LIVE_PONG_MS` 10 s, `LIVE_INIT_MS` 12 s, `LIVE_ACK_MS` 10 s,
  `liveRetryMs` (1, 2, 4, 8, 15 s …), `LIVE_GRACE_MS` 3 s (so lange stört eine Unterbrechung das Tippen nicht), Budget `LIVE_PV_BUDGET`
  100 / `LIVE_SET_BUDGET` 140 je Minute (`liveBudget`; der Raum trennt ab 150), `liveWsUrl` (bei `API === ""` dieselbe Herkunft mit
  `ws:`/`wss:`, sonst die Worker-Adresse mit `wss:`), `liveHold`/`liveHeld`/`liveExpire` (Sperren verfallen auf der Uhr dieses Geräts;
  eigene – auch frühere – Verbindungen sind kein fremdes Gerät), `liveReconcile` (nach einer Unterbrechung: `take`/`send`/`same`/`acked`/
  `lost`), `liveSig`, `liveKeyIdx`, `liveSolOut`/`liveCleanSol`, `liveLastOut`/`liveLastIn`, alle Texte (`LIVE_…`, `liveDenyText`,
  `liveStateText`, `liveDoneText`, `liveDoneGroup`, `livePdfHead`, `LIVE_PDF_LINE`; nie ein Wort zur Tippzeit-Messung).
  **Zustand:** `S.live` = `liveNew(code, word, num, keys)` (null = Einzelarbeit bzw. Gruppe ohne Live-Verbindung): `val`/`ver`
  (gespeicherter Stand je `a<i>`), `pv` (Vorschau anderer), `fb`, `fsSig`, `locks`/`claims`/`subClaim` (`{by, until}`), `mine[i]` (eigene
  Eingabe: `dirty`, `sent`, `base`, Zeitgeber), `own` (Kennungen der eigenen Verbindungen), `inq`/`outq` (eingehende Nachrichten werden
  nacheinander verarbeitet – Entschlüsseln ist asynchron –, ausgehende nacheinander verschlüsselt und gesendet), `editor`, `sub`, `sol`.
  `resetStudent` → `liveClose`; `openEditor` (lokaler Weg) beginnt mit `liveClose(S.live)`. **Ein gescheiterter WebSocket-Handshake sieht
  im Browser nur wie Code 1006 aus** → vor dem ersten Verbinden immer `POST /api/live/join`, und `liveLost` fragt nach einem Abbruch ohne
  Begrüßung erneut `join` (404 → `liveGone`: Startseite mit `LIVE_GONE`, Eintrag für „Weiterschreiben“ weg).
  **Bildschirme:** `#screen-live` (h1 „Partner- / Gruppenarbeit“, `.modebtn#live-host` „Ich bin Gruppensprecherin / Gruppensprecher“ /
  `#live-join` „Ich schalte mich dazu“ mit Erklärzeilen `#live-host-d`/`#live-join-d`, `#lv-back` → `openMode("mode-group")`);
  Gruppensprecher:in → `openPerson(true)` → „Weiter“ → `liveHostStart(person)`: Status `#p-live-status` `LIVE_SETUP`, würfeln, ableiten,
  `create` (bei `room_taken` neu), `liveConnect` (wartet auf `init`) → `liveInfoOpen`; Fehlschlag: `#p-err` = `LIVE_SETUP_FAIL` + Meldung
  des Servers, `div#p-live-fail` mit `#p-live-hint` (`LIVE_LOCAL_HINT`), `#p-live-retry` „Erneut versuchen“ (bekommt den Fokus; ein schon
  angelegter Raum wird weiterverwendet – `liveSetup`) und `#p-live-local` „Ohne Live-Verbindung an diesem Gerät arbeiten“ (`groupGo(true)`).
  `#screen-liveinfo` (h1#li-h mit Fokus „Euer Zugang zur Gruppenarbeit“, `dl.liveacc` mit `#li-word`/`#li-num` groß, `#li-code`,
  `#li-text` = `LIVE_INFO_TEXT`, `#li-go` „Zum Feibeitsblatt“). `#screen-livejoin` (h1 „Zur Gruppenarbeit dazuschalten“, `#lj-word`
  (autocapitalize none), `#lj-num` (numeric, maxlength 5), `#lj-err` role=alert, `#lj-status`, `#lj-privacy` per `renderLivePrivacy` –
  Kurzfassung, `#lj-privacy-live`, `#lj-privfull` in der „ihr“-Form –, `#lj-go` „Zum Feibeitsblatt“, `#lj-back`; Enter Wort → Zahl →
  los; `liveJoinGo` → `liveJoin(word, num, still)`: ableiten → `join` (404: Meldung des Servers) → verbinden → `meta` entschlüsseln
  (scheitert: `LIVE_JOIN_WRONG`) → abgegeben? `liveShowDone`, sonst `liveOpenEditor`). **Weiterschreiben:** `feibeitsblatt:last` =
  `liveLastOut` `{v, t, code, title, live:{word, num}}` (keine Kürzel; `liveLast()` 7 Tage; `cleanupDrafts` lässt ihn stehen); Startseite
  `showResume` → `liveResumeParts` „Weiterarbeiten an eurer Gruppenarbeit zu „Titel“? (Zugangswort …, Zahlencode …)“, Knöpfe
  `LIVE_RESUME_BTN`/`LIVE_RESUME_DEL` → `liveResume` (Lauf-Kennung `ESC.run` wie die anderen Wege der Startseite; Raum weg → Eintrag
  löschen, Meldung des Servers). Zwischenstand-PDF/-Code einer Gruppe öffnen weiter lokal (nie live).
  **Schreibbereich** (`liveOpenEditor`: `S.draftKey = ""` – `saveDraft` speichert nichts –, `S.attempt = meta.attempt`, Person aus
  `meta`, Stand aus `init.st`; `liveEditorLabels`): Kopfzeile `div#live-bar` unter `#ed-title` („Zugangswort: **wort** · Zahlencode:
  **12345**“, `#live-word`/`#live-num`) und `#live-state` (`role="status"`: „Live verbunden · n Geräte“ / „… · nur dieses Gerät“ /
  „Verbindung wird hergestellt …“ (Schonfrist) / „Verbindung unterbrochen – wird wiederhergestellt …“ / `LIVE_HINT_SUBMIT` / `LIVE_FULL`),
  `#save-state` `LIVE_SAVED`/`LIVE_SAVING`/`LIVE_OFFLINE`, `#ed-pdf` „Stand als PDF-Datei sichern“ (`livePdfClick` → `makeLivePdf`:
  lesbarer Stand, rot und fett oben `livePdfHead` + `LIVE_PDF_LINE`, ohne eingebetteten Datensatz, ohne `PUT /api/draft`;
  `Feibeitsblatt-Gruppenarbeit-<Code>-<Zeit>.pdf`), `#ed-cancel` „Gruppenarbeit verlassen“ (`liveLeave`, Dialog `LIVE_LEAVE`; der Stand
  bleibt), `#draft-code` verborgen, `#privacy-live`. `answerChanged` → `liveInput(i, typed)`: getippt → erste Vorschau sofort (belegt die
  Aufgabe), weitere höchstens alle `LIVE_PV_MS`; `liveSave` (`set` mit `base`) `LIVE_SET_IDLE_MS` nach der letzten Eingabe, spätestens alle
  `LIVE_SET_MAX_MS`, nie zwei gleichzeitig je Aufgabe; `liveUnlock` `LIVE_UNLOCK_MS` nach der letzten Eingabe bzw. beim Verlassen des
  Feldes (`focusout`, innerhalb derselben Tabelle nicht) – erst nach dem `ack`; Weltkarte/Foto (`typed` falsch) sofort `set` und frei.
  Gesendet wird die Textform der ganzen Aufgabe (Foto dazu `p`, nie als Vorschau). Empfangen: `liveApply`/`liveShow` schreiben ins Feld
  (Tabelle über `w._apply` ohne Neuaufbau), ohne Fokus, ohne Scrollen, ohne erneutes Senden – **nie in ein Feld mit eigener offener Eingabe
  (`liveMineBusy`)**; die lehnt dann der Raum ab (`deny` `locked`/`stale` → der Raum gewinnt, `LIVE_HINT_STALE`). `liveLockUi`: Feld
  `readOnly`, `.task.live-locked`, `p.live-hint#lh-n` (`role="status"`, nur im Live-Modus gebaut) `LIVE_HINT_WRITE` bzw. `LIVE_HINT_AI`;
  eigene KI-Anfrage: `S.fbHold` (`fieldsFree` gibt frei); getrennt (nach `LIVE_GRACE_MS`) oder gibt ein anderes Gerät ab: alle Felder und
  die Knöpfe für KI-Feedback und Abgabe gesperrt (`liveBlocked`). Neu verbinden mit wachsender Pause, sofort bei `online`/sichtbar/Fokus
  (`liveKick`), Lebenszeichen `ping`/`pong`; nach dem Wiederverbinden `liveAfterInit` (`liveReconcile` je Aufgabe, offene `f`-/`sol`-/
  `sub`-Meldungen erneut). `pagehide`/verborgen: offene Eingabe sofort senden (`liveFlushNow`); `beforeunload` warnt nur bei ungespeicherter
  Eingabe.
  **KI-Feedback (die Prüfungen je Aufgabe teilt sich die ganze Gruppe):** in `requestFeedback` immer zuerst `askConfirm(LIVE_ASK_FB)` („Erst die
  Gruppe fragen“ / „Alle sind einverstanden“ / „Noch nicht“), dann der bisherige Dialog mit `guard: true` (sein „OK“ wirkt erst nach
  500 ms – der zweite Klick eines Doppelklicks bestätigt ihn nicht mit); danach `liveClaimFb` (eigene Eingabe speichern, `claim` – ohne
  Zusage geht nichts an die KI: `liveDenyText` `set`/`claimed`/`locked`/`submitting`), vor jedem automatischen neuen Versuch erneut;
  Erfolg → `livePushFb` (`set f<i>` mit `base`-Version je geprüfter Aufgabe; `deny stale` → `liveFbStale`/`liveFbMerge` führen per `ckUnion` zusammen und
  senden erneut) → alle Geräte `liveTakeFb` (S.first/S.feedback/S.checked aus dem Raum, Box sichtbar); Hinweise ebenso mit Zusage; Abbruch/Fehlschlag →
  `liveReleaseFb`. Die Zahl der Prüfungen je Aufgabe gilt so für die ganze Gruppe. Den Erstversuch sendet das Gerät, das
  das Feedback bekommen hat (danach `set fs` per `liveFirstSent`); ein Gerät, das 20 s nach dem Öffnen Feedback ohne passendes `fs` sieht,
  holt ihn nach.
  **Abgabe (nur einmal je Gruppe):** in `submitAll` zuerst `askConfirm(LIVE_ASK_SUBMIT)`, dann der bisherige Dialog (`guard`); danach
  `liveClaimSub` (alles Eigene speichern, `claimsub`; Ablehnung als `ApiError("live_deny", Text)`), `liveSettle` (alle Felder = gespeicherter
  Stand – genau der wird abgegeben), `POST /api/submit` wie bisher (Person und `attempt` aus `meta`, `typing {v:1, omitted:"live"}`) →
  `liveSubmitted` → `{t:"sub", attempt, receivedAt, sol}`; `#done-group` = `liveDoneGroup(word, num)`; Fehlschlag → `liveUnsub`; 409
  `final_locked` → `LIVE_FINAL_LOCKED` und Nachfrage `{t:"sub", attempt}`. `sol` = `liveSolOut(S.lastSubmission)` (`{v: 2, …}`: alles für
  `makeSolutionsPdf`, `gapParts`, `sol` = Lösungen oder – solange das abgebende Gerät sie holt – fehlend, **nie Tippzeiten**; über 1536 KB ohne Fotos),
  nachgereicht per `set sol` (`liveSolPush`, sobald `loadSolution` fertig ist). Alle anderen Geräte und wer
  später öffnet: `#screen-livedone` (`liveShowDone`/`liveDoneRender`: h1#ld-h „Diese Gruppenarbeit wurde abgegeben“, `#ld-sub`
  `liveDoneText`, mit `sol` und ohne `gone` fett `p#ld-save.donesave` `LIVE_DONE_SAVE` „Lade dir die Lösungen eurer Gruppe herunter und speichere sie
  in deinen Unterlagen zu unserem Unterricht.“ (Wunsch der Lehrkraft vom 07.12.2026: wer sich nach der Abgabe mit Zugangswort und Zahlencode
  dazuschaltet, sieht nur, dass abgegeben wurde, und soll die Lösungsdatei herunterladen und speichern) und direkt darunter `#ld-pdf` „Abgegebene
  Lösungen als PDF-Datei herunterladen“ (`aria-describedby="ld-save ld-pdf-note"`) + `#ld-pdf-note` (fehlen die Lösungen, holt `#ld-pdf` sie selbst mit
  `L.meta.attempt`; Material aus dem geladenen Blatt), solange sie noch vorbereitet werden (höchstens `LIVE_SOL_PENDING_MS` 60 s nach der Abgabe)
  `#ld-wait` `LIVE_DONE_WAIT`, sonst `#ld-none` `LIVE_DONE_GONE` bzw.
  `LIVE_DONE_NONE`; `#ld-home`). ids der Abgabe-Ansicht beginnen mit `ld-` wie die des Link-Dialogs (`#ld-text`, `#ld-url` …) – keine
  doppelt vergeben.
  **Datenschutz:** eigene Bausteine vor `PRIV_IHR` (`LIVE_SHORT`, `LIVE_PRIV_DU`/`LIVE_PRIV_IHR` mit `livePurpose`, `liveData`, `liveItem`,
  `liveStay`, `liveChoice`, `liveRights`, `PV_LIVE_NOTE`; nie Tippzeit-Wörter, nie „Server in der EU“): Kurzsatz `p.privacy#p-privacy-live`
  (Angaben der Gruppe), `#lj-privacy-live`, `#privacy-live` (Schreibbereich); `privacyNoticeDom(…, {live: true})` (`const lv = o.live`)
  fügt Absätze bzw. einen Listenpunkt ein (keine eigene Überschrift, `privacyShortText` unverändert); `renderPrivacy` ersetzt im Live-Modus
  die Sätze zum Zwischenstand durch `LIVE_PRIV_ED`; „Impressum & Datenschutz“: `section#legal-live` „Partner- und Gruppenarbeit live“
  (`renderLegalLive`, nach `#legal-photo`). Offen für den Betreiber: README „Live-Gruppenarbeit“, „Weiter vom Betreiber zu prüfen“.
  **Ohne Gruppensprecher:in** (Frage der Lehrkraft vom 09.12.2026): Der Stand liegt im Raum, nicht beim Gerät, das ihn angelegt hat – Dazuschalten
  braucht nur Code, Zugangswort und Zahlencode (`join` + `init` mit `meta` aus dem Raum); schließt ein Gerät, gibt der Raum seine Sperren und
  Zusagen frei (`webSocketClose`). E2E 2d: Sprecher:in schreibt und schließt die Seite, zwei weitere Geräte bearbeiten den Stand gemeinsam live,
  ein späteres Gerät sieht alles.
  **Tests:** `liveclient.test.mjs` (Wortliste, Würfeln, Normalisierung, Takt, Ableitung und Wert-Format gegen smoke.mjs, Prüfung
  entschlüsselter Werte, `liveReconcile`, `liveSolOut`/`liveCleanSol` samt größter Abgabe, Texte, Stellen im Skript); E2E 2c (eigenes
  Blatt mit Text, Tabelle, Text und Foto, wird gelöscht; zwei bzw. drei Kontexte; Gerät B über `liveWire` = `context.routeWebSocket` –
  **vor dem Laden der Seite einrichten** –: Verbindung trennen, blockieren, einzelne Nachrichten verschlucken; `LIVE_SHOTS_OUT=<Ordner>`
  speichert Bildschirmfotos), E2E 2b (Gruppe ohne Live-Verbindung: `liveUnavailable(context)` → 503 für `create`), 7q und 7m (Gruppen
  live; keine Messung); Helfer in `helpers.mjs`: `chooseGroupHost`, `fillGroup`, `startGroupHost`, `openGroupSheet`, `joinGroup`,
  `startGroupLocal`, `confirmDialog(…, {then: Titel})` für zwei Dialoge hintereinander. Das Skript der Seite steckt in einer IIFE –
  Tests kommen nicht an `S` (nur an DOM und Element-Eigenschaften wie `_tt`).
  **Bekannte Grenzen:** Schließt das Gerät, das KI-Feedback bekommen hat, die Seite, bevor `set f<i>` ankommt, kennt die Gruppe das
  Feedback nicht (eine zweite Anfrage ist dann möglich); schließt das abgebende Gerät, bevor die Lösungen nachgereicht sind,
  holt die Abgabe-Ansicht sie selbst (nur binnen `REPLACE_WINDOW_MS` nach der Abgabe); Fehlversuche und Gründe des KI-Feedbacks
  (`S.fbFails`, `S.fbUnavailable`) gelten je Gerät.
- **Laufender Zwischenstand bei Einzelarbeit (Wunsch der Lehrkraft vom 10.12.2026: „Wenn jemand in Einzelarbeit startet, ein Feibeitsblatt zu
  bearbeiten, soll dieser Zwischenstand live alle 30 Sekunden gespeichert werden, sodass die Lehrkraft das einsehen kann. In der Übersicht sind diese
  Abgaben bei der Lehrkraft nur durch graue Schrift sichtbar.“; Entscheidungen: „Antworten mit Tippzeiten, ohne Fotos“, „Sichtbarer Hinweis, ohne
  Abschalten“, „Automatisch alle 30 s“, „Ersetzt, sonst Löschfrist“):** **Server:** `routeProgress` – Umschlag wie Abgaben (≤ `LIMITS.envelopeBytes`),
  `validateProgressMeta`; eine Zeile `stage 'live'` je Bearbeitung (`attempt`), Ersetzen höchstens alle `progressGapMs` 20 s, Einfügen nur ohne Zeile `live`/
  `final` derselben Bearbeitung (bedingter INSERT), zählt `RATE.progress_new` 600/h, prüft die Grenze je Blatt (409 `too_many_submissions`); `finalStmt` und
  das Nachsehen in `routeSubmit` übergehen `live`; die Abgabe (stage final) löscht die Zeile `live` derselben Bearbeitung im selben Batch (`dropLiveStmt`); ein
  Erstversuch ändert sie nicht. Löschfrist wie alle Einträge (ab dem letzten Senden). **Browser (Schüler:innen):** `PROGRESS_MS` (30 000; nur Tests:
  `window.FEIBEITSBLATT_PROGRESS_MS`, `0` = aus, dann nennen ihn auch die Texte nicht – `PROG_ON`), `PROG`, `progFor()` (Einzelarbeit: nicht `S.live`, nicht
  `isGroup`), `progWanted()`, `progStart` (in `openEditor` neben `svStart`; blendet `p#prog-note` `PROG_NOTE` ein), `progStop` (`clearEditor`, neue
  Bearbeitung), `progTick` (Intervall und `visibilitychange` → hidden; nur bei geändertem `sig` = Texte + Widerspruch, vor dem ersten Zeichen nichts;
  Nutzlast `{v:1, stage:"live", sheetCode, sheetTitle, tids, sv, person, answers:[{first:null, final}], feedback:null, submittedAt:null, savedAt, typing}` –
  Textform aus `answersNow`, **nie Fotos, KI-Feedback, erste Fassung oder Escape-Daten**; Tippzeiten `{v:1, answers:[{first:null, final}]}` bzw.
  `ttOptOutPayload()`, zu groß → ohne, noch zu groß → nicht gesendet; Fehler still; `done` → Stopp; `S.progSent` im Zwischenstand). Der Schalter gegen die
  Messung sendet gleich neu (`setTimeout(progTick, 0)`). **Texte** (Block vor `PRIV_IHR`, `test/unit/progress.test.mjs`; nur Einzelarbeit, „du“; außer
  `PROG_PRIV.data(true)`/`ttEffect` ohne Tippzeit-Wörter): `PROG_NOTE` (Kopf des Schreibbereichs), `PROG_SHORT` (Kurzfassung `privacyShortText`, nur
  `!group && PROG_ON`, vor dem Satz zum Online-Sichern), `KLASSE_HINT_PROG` (statisches `#p-klasse-hint` und Einzelarbeit; die bisherigen `KLASSE_HINT_AI`/
  `_NO_AI` nur noch ohne `PROG_ON`), `PROG_ED` (statt „… nur auf diesem Gerät (…) – “ in `renderPrivacy`), `PROG_PRIV` (purpose „Wozu“, teacher Lehrkraft-Punkt,
  basis Buchst. b „(auch der online gesicherte und der laufende, …)“, data unter „Welche Daten?“ als letzter Absatz, stay unter „Wie lange“, choice statt
  `draftChoice`, rights, ttEffect hinter `TT_SWITCH_EFFECT`, cancel im Dialog „Zwischenstand löschen?“), `DRAFT_STAY_PROG`; `ttOut`/`ttWhere` und der
  Tippzeiten-Satz unter „Wie lange“ nennen den laufenden Zwischenstand. `privacyNoticeDom(…, {progress})` (`pg` nur ohne `group`): Schreibbereich
  `progFor()`, Angaben `PROG_ON && !g`, Vorschau und „Impressum & Datenschutz“ `PROG_ON`. **Lehrkraft:** `openSubEntry` (Entschlüsseln je Eintrag, stage
  `first`/`final`/`live`), `placeSubs` (`T.subsAll`, `T.subsKnown`), `.st-live` (`--muted`, normale Stärke) an allen Zellen, `tr.row-live`, sr-only „Laufender
  Zwischenstand – noch nicht abgegeben“, `subsSummary(finals, firsts, lives)`, Legende `#t-subs-legend-live` (nur mit laufenden), Liste der Blätter grau „+n“
  (`liveCount`); `buildDetail` (`isLive`): `.dmeta.st-live` „Laufender Zwischenstand – noch nicht abgegeben, zuletzt gesendet am …“, `.dlive`
  `LIVE_DETAIL_HINT`, eine Spalte „Aktueller Stand (noch nicht abgegeben)“ mit Tippzeiten-Färbung, kein KI-Feedback, keine Escape-Daten, keine Lösungs-PDF;
  `deleteEntry` „Der laufende Zwischenstand von …“ (ohne ausgeblendete Erstversuche); „Alle Abgaben löschen“ nennt laufende. **Aktualisieren:**
  `subsRefresh(manual)` alle `SUBS_REFRESH_MS` (= `PROGRESS_MS`) und bei Rückkehr in den Tab: `?list=1`, Neues/Geändertes über `?ids=` (je `SUBS_IDS_MAX` 8,
  `rest` danach), merge → `placeSubs`/`renderSubs`, aufgeklappte Zeilen (`data-sid`) und Fokus auf einer Zeile bleiben; automatisch nicht bei offenem Dialog,
  Vergrößerung, verborgener Seite oder Fokus in aufgeklappten Details; `T.subsRun` (loadSubs bricht ein laufendes ab); `#t-subs-refresh` „Jetzt
  aktualisieren“, `#t-subs-auto` „Zuletzt aktualisiert um …“. **D1-Budget:** ~2–3 geschriebene Zeilen je Senden (README, Kapazität). **Weiter vom Betreiber
  zu prüfen** (README): Buchst. b ohne Abschaltmöglichkeit, Tippzeiten schon vor der Abgabe, Löschen durch Schüler:innen. **Tests:** worker/lib (Route,
  Drossel, Ersetzen durch die Abgabe, `done`, `list`/`ids`), `progress.test.mjs`, Smoke-Schritt „Laufender Zwischenstand“, E2E 3i (`openPage(browser,
  {progress})`; alle übrigen E2E-Tests mit `progress: 0`).
- **Frontend-Regeln:** Nutzerdaten nur per `textContent`/DOM-APIs, **nie `innerHTML` mit fremden Daten**.
  Einfügen ist seit dem 02.12.2026 erlaubt (keine Sperre mehr, kein `PASTE_MSG`); erkannt wird es wie unter Tippzeit-Messung beschrieben
  (`pastedInput`: `typedTooBig` – ein `insertText` über 40 Zeichen / mehrere Wörter ab 20 Zeichen / mit Zeilenumbruch gilt als Zwischenablage
  (Gboard-Clips), `insertReplacementText` über 60, Komposition/Diktat über 2000; Sprung über `MAX_JUMP` ohne Eingabeart). Antwortfelder
  wachsen per `scrollHeight` (ResizeObserver auf `#sheet`); „Aufgabe n“ (`.task-q .task-label`, `#l-n`) fett, 1,08em, in Schriftfarbe, ohne Großbuchstaben und die Aufgabenstellung (`#q-n`)
  in normaler Schrift (Wunsch der Lehrkraft vom 08.12.2026 – vorher Aufgabenstellung fett, „AUFGABE n“ klein und grau; Blatt-Editor `.bp-label`/`.bp-text`
  gleich, Lösungs-PDF siehe dort; Lehrkraft-Ansichten unverändert); jede Aufgabe `#tasks .task` auf einer zart getönten Fläche `--task-bg`
  ohne Linie (Wunsch der Lehrkraft vom 04.11.2026: Schüler:innen erkannten nicht, welches Antwortfeld zu welcher Aufgabe gehört; Fläche
  um Aufgabenstellung, Material, Videos, Dateien, Antwortfeld, Rechtschreibprüfung und KI-Feedback, abgerundet, `padding` 18/20 px, mobil
  14/12 px; Antwortfeld, Material, Tabelle und LanguageTool-Ergebnis darauf in `--paper2`; vom Ende des Antwortblocks bis zur nächsten Fläche weiter genau eine Zeilenhöhe – Innenabstand
  unten + `margin-top:calc(1.78em - …)`, E2E 2 `gapAfterTask`; mobil
  stehen Größe und „herunterladen“ der Dateiknöpfe in eigener Zeile); im
  Schreibmodus scrollt nur `.paperwrap`, nichts liegt über der Schreibfläche (Abgeben ohne KI-Feedback: eigener Punkt
  unten). Zwischenstand in `localStorage` unter `feibeitsblatt:draft:<SHA-256>` (`draftKeyFor`: Code|Kürzel|Geburtstag|
  Klasse, Gruppe Code|gruppe|sortierte Kürzel|Klasse; Schlüssel ohne Klartext-Angaben; 7 Tage; nur auf Klick zusätzlich verschlüsselt auf dem Server, siehe Online-Zwischenstand; bei Einzelarbeit außerdem laufend verschlüsselt an die Lehrkraft, siehe Laufender Zwischenstand), `feibeitsblatt:last` für „Weiterschreiben?“ auf der Startseite,
  „Abbrechen und Zwischenstand löschen“ in der Topbar (der Dialog nennt einen schon gesendeten Erstversuch – „sie kann den Eintrag löschen“ –, bei laufender Anfrage „Was schon gesendet wurde, hat der KI-Dienst bereits erhalten.“ und einen online gesicherten Stand, der dabei bleibt – `dcCancelText`); alle Zugriffe in try/catch, nach Abgabe löschen. Was sich nicht
  speichern lässt (Speicher voll/gesperrt), hält `heldDrafts` im Arbeitsspeicher (neuer als der gespeicherte Stand; `draftStored`
  liest, `delDraft` löscht beides, `saveDraft` liefert `ok`; `openEditor` speichert so einen Stand sofort erneut und zeigt sonst
  `SAVE_FAILED`). Lehrkraft: Abmeldung nach 20 min ohne Eingabe; Abgaben-Listen seitenweise laden; fremde Payloads vor
  dem Rendern kappen (≤ 30 Antworten). **Ablauf-Kasten** `#ed-steps` (orange, Tokens `--orange`/`--orange-bg`/`--orange-cur`/
  `--orange-ink`; `h2#ed-steps-h` „So gehst du vor“, `ol#ed-steps-list` mit nativer Nummerierung zwischen `header.sheet-head` und
  `#tasks` – außerhalb von `#tasks`, `h1#sheet-title` bleibt die erste Überschrift –, scrollt mit `.paperwrap`, weder sticky noch
  Live-Region): `renderSteps` aus `renderFeedbackState`, bei `busyFeedback`, `unlock`, `submitting` und `stopFeedbackRun` (baut die
  Liste nur bei geänderten Einträgen neu, `ol._key`; sonst nur `li.cur` + `aria-current="step"`). Mit KI: „Aufgaben bearbeiten“,
  „KI-Feedback anfordern (freiwillig, empfohlen)“ (ohne Empfänger oder mit gemeldetem Grund `fbBlockedNow`: „(freiwillig, empfohlen
  – gerade nicht möglich)“ – nur, solange es noch Prüfungen übrig gibt, `!fbDoneAll()`), „Antworten mithilfe der Checkliste überarbeiten und
  erneut prüfen lassen“, „Abgeben“, „Lösungen herunterladen“ (Escape-Room: „Lösungen und Escape-Room-Überblick herunterladen“) + `STEP_LATE` („– nur direkt nach der Abgabe auf der Bestätigungsseite (nicht nach Neuladen oder „Neues
  Feibeitsblatt öffnen“)“); ohne KI „Aufgaben bearbeiten“, „Abgeben“, „Lösungen herunterladen“ + `STEP_LATE`. Aktuell: beim Senden 4, bei laufender Anfrage 2 (auch zu einer einzelnen Aufgabe – vor 3),
  sobald es zu irgendeiner Aufgabe Feedback gibt 3, sonst 1 (ohne KI 1/2); der letzte Schritt nie (`clearEditor` leert den Kasten,
  nicht auf `#screen-done`). Beim Öffnen kein Wegscrollen (`scrollTop = 0`, Fokus mit `preventScroll`).
- **Das KI-Feedback ist freiwillig** (Handreichung KI des HKM, Juli 2023: S. 10 allgemein „derzeit nur auf
  freiwilliger Basis“; S. 17 kein Nachteil ohne KI – dort für volljährige Schüler:innen, sinngemäß übertragen).
  „Abgeben“ ist nie wegen fehlenden Feedbacks gesperrt (nur ein ganz leeres Blatt: Meldung wie beim Feedback; leere
  Aufgaben nennt der Dialog); vorgesehen bleibt Feedback → überarbeiten → abgeben, ohne Druck: `FB_VOLUNTARY` („… ohne
  dass dir daraus ein Nachteil entsteht“) in `#fin-text` (auch in `fbtFinText`) und allen Feedback-Dialogen (auch `fbtDialog`, wörtlich
  unverändert). Ohne Feedback fragt
  `submitDialog` „Ohne KI-Feedback abgeben?“; eingestuft wird **nach** dem Dialog (`noAiState(wasBusy)`) →
  verschlüsselt `noAi`: `"declined"` nur, wenn nie eine Anfrage lief (`S.fbFails === 0`, keine laufende Anfrage, kein
  `S.fbUnavailable`, `aiRecipients` nicht leer; vor dem Senden speichert `requestFeedback` `S.fbPending` im
  Zwischenstand, jeder Ausgang des Laufs – `unlock`, Erfolg, Abgabe – setzt es zurück; findet `openEditor` den Vermerk
  (Tab geschlossen, Absturz), zählt das einmal als Fehlversuch und wird sofort gespeichert); sonst `"unavailable"` +
  `feedbackError` (`S.fbUnavailable`, ohne Empfänger „KI nicht eingerichtet“, bei `ai_quota` `FB_QUOTA`, sonst `FB_NOT_DONE` „Anfrage nicht
  abgeschlossen“; Dialog „Das KI-Feedback hat bisher nicht geklappt (Grund) …“, bei laufender Anfrage „… wird sie
  abgebrochen. Was schon gesendet wurde, hat der KI-Dienst bereits erhalten.“); `"none"` bei Blättern ohne Auftrag an
  die KI (`aiFeedback:false`: kein `#fb-btn`, schlichtes „Jetzt abgeben?“, Hinweis ohne KI-Dienst). Ohne Empfänger
  (`aiRecipients` leer) lädt `requestFeedback` zuerst per `reloadRecipients()` neu (nur GET); bleibt die Liste leer: kein
  Dialog, kein POST, `S.fbUnavailable = FB_NO_AI` („KI nicht eingerichtet“, mit `fbUnavailableDay`), gespeichert, Status
  „Deine Lehrkraft hat das KI-Feedback noch nicht eingerichtet – du kannst ohne KI-Feedback abgeben.“; sonst der normale
  Dialog mit den echten Empfängern. Während des GET ist nur `#fb-btn` gesperrt (danach Fokus zurück, falls er auf `body`
  fiel); ist inzwischen ein anderer Dialog offen (Abgabe, Abbrechen, Rechtschreibprüfung), fragt `requestFeedback` nicht
  hinein, sondern endet still. `askConfirm` selbst beantwortet einen zweiten Aufruf bei offenem Dialog sofort mit `null`
  (keine Antwort) und lässt den offenen unverändert. Die Einstufung nach dem Dialog bleibt „nicht möglich (Grund)“, wenn der
  Dialog das gesagt hat (`said` in `submitAll`), auch wenn währenddessen Empfänger auftauchten. `fbBlockedNow()` (für `#fb-fallback` und den Hinweis unter „Abgeben“): `FB_NO_AI` gilt
  nicht mehr, sobald `aiRecipients` gefüllt ist (auch nach `ai_changed` → `renderFeedbackState`); `noAiState` behält den
  Grund für die Abgabe. Als Fehlversuch
  zählt auch ein Lauf, den die Abgabe abbricht oder der nach `ai_busy` mit „zu lang“ bzw. `ai_changed` endet (Meldung
  dann „dieser Versuch wurde nicht gesendet; frühere automatische Versuche hat der bisherige KI-Dienst möglicherweise
  schon erhalten“ statt „es wurde nichts gesendet“). Ohne Feedback: kein Erstversuch, `feedback:null`, `first = final`; bis zur Abgabe
  umkehrbar. Mit Feedback nur zu einzelnen Aufgaben gilt die Abgabe als mit KI-Feedback (kein `noAi`, `submitDialog` „Jetzt abgeben?“
  – „… deine erste Fassung (vom ersten KI-Feedback) und deine überarbeitete Fassung – samt deinen KI-Feedbacks. An die KI wird dabei nichts
  gesendet.“, `#submit-hint` „beide Fassungen“); je Aufgabe ohne eigenes Feedback `first = final`, `feedback[i] = null`. Bei der Abgabe und danach
  geht nie etwas an eine KI (jeder Abgabe-Dialog sagt es). Kommt ein Feedback (auch zu einer weiteren einzelnen Aufgabe – `submitAll` vergleicht `fbtSig` vor und nach dem Dialog), während
  der Dialog offen ist, wird
  nicht abgegeben (Fokus bleibt im Dialog; nach dem Schließen bei beiden Antworten auf `#revise-hint`, beim Bestätigen
  zusätzlich `#submit-status`); scheitert eine Abgabe, die eine Anfrage abgebrochen hat, gibt der `catch` Felder,
  `#fb-btn` und `#fb-status` frei. `S.submitting` (nach dem Bestätigen bis zum `finally`, dort bei einem Fehlschlag
  `renderFeedbackState`): `#fb-btn` gesperrt, `requestFeedback` und `#ed-cancel` brechen vor **und** nach ihrem Dialog ab
  (`submitBusy`, Status „Deine Abgabe wird gerade gesendet – …“ in `#fb-status` bzw. `#submit-status`); im Erfolgszweig
  schließt `closeDlg(null)` (keine Antwort – beim LanguageTool-Dialog nicht „Trifft nicht zu“) einen offenen Dialog vor
  `show("screen-done")` (E2E 7j: `/api/submit` angehalten; dort auch: Nachsehen der Empfänger hinter offenem Abgabe-Dialog,
  erstes Feedback ohne Empfänger nach Weiterschreiben).
  Lehrkraft (`noAiNote`, neutral): „Ohne KI-Feedback zum Überarbeiten abgegeben.“ bzw. „… – das KI-Feedback war nicht möglich (Grund).“
  (alte Abgaben ohne `noAi` = nicht möglich), eine Spalte „Abgegebene Fassung (ohne KI-Feedback zum Überarbeiten)“ (Blatt ohne Auftrag an die KI: „(ohne KI-Feedback)“; `.dmeta` „ohne KI-Feedback zum Überarbeiten“) (`table.cmp.one`); Liste, Legende, Zähler unverändert. Lösungs-PDF: derselbe Satz im Kopf (nicht
  bei `none`; mit Feedback nur zu einzelnen Aufgaben keiner); Zwischenstand-PDF „Stand: … KI-Feedback schon erhalten / zu den Aufgaben 1 und 3
  erhalten (`fbtGot`; dazu „, eine weitere Anfrage beim Sichern noch nicht beantwortet“ bei `fbPending`) / angefordert, beim Sichern noch nicht
  erhalten (`fbPending`) / bisher nicht geklappt (Grund) / nicht angefordert“, ohne KI-Hinweise bei Blättern ohne KI. E2E 3b, 4
  und 7f (G–P, u. a. Tab zu während der Anfrage, Scheitern hinter dem Dialog, abgebrochene wartende Anfrage, alte
  Abgabe ohne `noAi`; Blatt ohne Auftrag) prüfen Dialoge und Hinweise wörtlich.
- **KI-Feedback je Aufgabe (Wunsch der Lehrkraft vom 17.11.2026; seit dem 02.12.2026 als Prüfung gegen die Checkliste, siehe dort):** Geprüft
  wird einzeln über `button.btn.ghost.small.fbtbtn#fbt-btn-n` (`CK_BTN_FIRST` „KI-Feedback nur zu dieser Aufgabe“ → `ckBtnText` „Erneut prüfen lassen
  (noch k-mal)“ → „Keine KI-Prüfung mehr übrig“; zugänglicher Name `ckBtnAria` = sichtbarer Text + „ – Aufgabe n“, WCAG 2.5.3) oder zusammen über
  `#fb-btn` (`CK_ALL_FIRST` „KI um ein Feedback bitten“ → `CK_ALL_AGAIN` „Antworten erneut prüfen lassen“ → `CK_ALL_DONE`; fragt `fbOpenNums()` = Aufgaben
  aus `aiTasks` mit Prüfungen übrig, davon nur nicht leere, seit der letzten Prüfung geänderte Antworten). Das Zählen (`CHECK_MAX` 5, Lückentext
  `GAP_CHECK_MAX` 3) gilt nur im Browser (Zwischenstand) – nirgends als vom Server erzwungen beschreiben. **Wo:** Buttons je Aufgabe nur bei Aufgaben
  in `S.sheet.aiTasks` (`fbtCleanAiTasks(sh.aiTasks, kinds)`: Ganzzahlen 1…n, sortiert, ohne Doppelte, nie Weltkarte/Foto – `FBT_NO_AI`; fehlt das
  Feld, älterer Worker → `null`: nur der Button unten) und nur bei `perTaskOn()` = `fbtPerTask(aiTasks, aiFeedback)` (mindestens **zwei** solche
  Aufgaben). `fbtDom(n)` → `S.fbts[i]` = `{btn, stat, wait, num, stop}` bzw. `null`: Textfeld rechts in `.checkrow` hinter „Rechtschreibung und
  Grammatik prüfen“, Tabelle und Lückentext in eigener `div.checkrow.fbt-row`; darunter `p.status.fbt-stat#fbt-st-n` (`role="status"`) und
  `div.fbwait.hidden#fbt-wait-n` mit `#fbt-wait-num-n` (aria-hidden) und `button.linkbtn#fbt-wait-stop-n` „Nicht länger warten“. Eigene Klasse, nie
  `.ltbtn`. **Anfrage** `requestFeedback(target)` (`target` 0-basiert = Button der Aufgabe, `null` = unten): leere Antwort → kein Dialog, an der
  Aufgabe `fbtEmptyOne`; unveränderte Antwort → `CK_SAME_ONE`; nichts zu senden unten → `ckNothing`. Den Dialog (`ckDialog`, `FB_VOLUNTARY` wörtlich,
  `recipientSentence(nums)`) gibt es nur vor der ersten Prüfung einer Aufgabe. Body `{code, answers: fbtRequest(texts, targets), recipients, only,
  v: 2, tries}`. **Immer nur eine Anfrage:** `S.busyFeedback` + `S.fbTarget`; währenddessen und während `S.submitting` sind alle Feedback-Buttons
  (auch „Ausführlichere Hinweise erhalten“) gesperrt, readOnly nur die angefragten Felder; Status, Countdown und „Nicht länger warten“ an der Aufgabe
  (`fbUi(target)`). Erfolg: `ckMerge` je geprüfter Aufgabe, Fokus auf `#fb-n` (nicht, wenn die Schüler:in gerade in einem Eingabefeld ist –
  `fbtBusyIn`), danach `sendFirstAttempt` (nur wenn eine Aufgabe ihre erste Prüfung bekam, `fbtSig`). Eine gescheiterte oder abgebrochene Anfrage
  zählt nicht als Prüfung, aber wie bisher als Fehlversuch (`S.fbFails`). **Zustand:** `S.feedback`, `S.first`, `S.firstTyping`, `S.checked` sind
  Arrays mit `null` für Aufgaben ohne Prüfung (`S.feedback` bleibt `null` bis zur ersten); `S.feedbackAt` = frühester Zeitpunkt, `S.feedbackAts` je
  Aufgabe; `fbtSig` („1,3“), `fbtPartial`. Texte im Teilzustand: `#fin-text` `ckFinText`, `#fb-fallback` `fbtFallback(open, …)`; `#submit-hint` und
  `submitDialog` siehe „Das KI-Feedback ist freiwillig“. **Erstversuch** siehe Erstversuch ↔ Abgabe. **Abgabe:** `answers[i].first` = erste Fassung
  (bei der ersten Prüfung) bzw. bei Aufgaben ohne Prüfung die abgegebene, `feedback` mit `null`, `feedbackAts` per `fbtAtsOut`, `noAi` nur ganz ohne
  Feedback, Tippzeiten `first: "="` bei Aufgaben ohne Prüfung. Läuft beim Abgeben noch eine Anfrage, bricht `submitAll` sie ab (Fehlversuch); kommt
  hinter dem offenen Abgabe-Dialog eine neue Prüfung an (`ckSig`), wird nicht abgegeben. **Zwischenstand:** `draftRecord` mit `null`-Paaren, dazu
  `feedbackAts`, `firstSentSig`, `checked`; `openEditor`/`cleanDraft` per `fbtPairs`/`ckClean`. Zwischenstand-PDF: „Stand: … · KI-Feedback zu den Aufgaben
  1 und 3 erhalten“ (`fbtGot`), je Aufgabe die letzte Prüfung (`pdfCheckLines`, `ckPdfCount`). **Lehrkraft:** `loadSubs` → `fbtTeacher` (je Aufgabe
  `ckClean` bzw. `normFb` oder `null`); `buildDetail` mit `fbtNoFbList`: `.dmeta` `fbtMeta`, Erstversuch-Hinweis `fbtFirstHint`; je Aufgabe ohne Prüfung
  eine Spalte („Abgegebene Fassung (ohne KI-Feedback zum Überarbeiten)“ bzw. im Erstversuch „Antwort“ mit `FBT_FIRST_NONE_AI`/`FBT_FIRST_NONE`), mit
  Prüfungen „KI-Feedback: n von 5 Prüfungen (zuletzt am …)“, Liste der letzten Prüfung, Verlauf, Hinweise; Tippzeiten-Zeile per `ttDetail` mit Liste.
  **Datenschutz:** `renderPrivacy` (`#privacy`) nennt bei `perTaskOn()` beide Wege („… auf „KI um ein Feedback bitten“ oder bei einer Aufgabe auf
  „KI-Feedback nur zu dieser Aufgabe“ klickst … (beim Button einer Aufgabe nur deine Antwort zu dieser Aufgabe)“), die Zahl der Prüfungen, die
  Hinweise und dass der Erstversuch nur geprüfte Aufgaben enthält und ersetzt wird. Reine Helfer zwischen `/* FBTASK:BEGIN` und `/* FBTASK:END */`
  (kein `$`/`S`/`h`/`document`), `test/unit/fbtask.test.mjs`; nicht reine Helfer `perTaskOn`, `fbOpenNums`, `fbDoneAll`, `fbUi`, `syncFbButtons` vor
  `renderSteps`.
- **Rate-Limits** (`rate_limits`, festes Fenster, `rlHit` atomar per Upsert … RETURNING; außerdem `draft` 300/h und `draft_bytes`
  60 MB/h je IP für online gesicherte Zwischenstände, `live_create` 120/h je IP für neue Live-Gruppenarbeiten, `progress_new` 600/h je IP für neue laufende
  Zwischenstände (Ersetzen zählt nicht, gedrosselt auf einmal je 20 s) – unbekannte Zwischenstand-Codes
  und unbekannte Räume zählen als `lookup_miss`): `door`, `auth`
  10/15 min und `auth_all` 200/h (nur Fehlversuche – richtige Codes/Passwörter gehen **immer** durch, laufende
  Sitzungen ebenso; über dem Limit bremst `requireTeacher` Fehlversuche um 2 s), `lookup_miss` 30/10 min (gültige
  Codes immer), `feedback` 2400/h + `feedback_chars` 4 000 000/h je IP + `sheet_feedback` 6000/Tag je Blatt (am 02.12.2026 angehoben, Entscheidung zusammen
  mit dem Checklisten-Abgleich: je Aufgabe bis zu 5 Prüfungen (Lückentext 3) und nach jeder Prüfung einmal Hinweise – bei n Aufgaben bis zu
  10 · n Anfragen je Schüler:in, meist deutlich weniger; im Schulnetz teilen sich alle eine IP; Anfragen zu einzelnen Aufgaben schicken die übrigen
  Antworten leer, `feedback_chars` zählt nur Gesendetes; das kontoweite Tageskontingent von Workers AI ist kleiner und bleibt aufbrauchbar) (gezählt
  erst, wenn die Anfrage gültig ist und zur KI geht – `final: true` älterer Seiten (409 `final_gone`) und ein Lückentext, den der Server ohne KI
  entscheidet, zählen nie; bei BUSY/RATE_LIMIT/TIMEOUT/SERVER/NETWORK/DAILY_LIMIT
  Rückerstattung), `submit` 720/h (am 17.11.2026 von 360 verdoppelt, Entscheidung des Betreibers) + `submit_bytes` 60 MB/h (unverändert; mit Fotos etwa 0,2–0,8 MB je Abgabe – reicht für etwa 75–300 Abgaben je Stunde
  und Netzwerk; nur gültige Abgaben/Erstversuche zu existierenden
  Blättern; je Schüler:in bis zu n + 1 Aufrufe – nach der ersten Prüfung jeder weiteren Aufgabe ein Erstversuch, der den vorigen ersetzt (dieselbe Zeile,
  zählt trotzdem), dazu die Abgabe; ohne KI-Feedback einer; ein Widerspruch gegen die
  Tippzeit-Messung kann einen gesendeten Erstversuch noch einmal ersetzen; ein `feedback2` älterer Seiten und ein
  `final_locked` zählen nie), `checklist` 120/h je IP (Notlösung: Vorschläge der KI des Feibeitsblatts für Checkliste und Lösungsteil, nur auf Klick – Claude schreibt sie über Unterricks –, Erstattung wie
  beim Feedback); `POST /api/solution` zählt nie (ohne KI, nur zur eigenen Abgabe). Je Blatt höchstens 400 Abgaben / 40 MB (Umschläge samt `final_env`). Bucket = Art + gekürzter SHA-256 von IP|Art (mit `SETTINGS_SECRET`
  als Pfeffer), IPv6 vorher auf /64 gekürzt (`ipKey`) – nie Klartext-IPs speichern. Schulnetz = eine IP für viele.
- **Tests:** `npm test` (Unit, `node --test test/unit/*.test.mjs`; Live-Gruppenarbeit: `liveclient.test.mjs` (Browser, Block LIVE – darin auch
  „das Skript der Seite ist als Ganzes syntaktisch gültig“), `live.test.mjs` (Raum), E2E 2c und 2b, siehe dort; Online-Zwischenstand: `draftcode.test.mjs` und E2E 3h, siehe dort; Zeichenfläche: `draw.test.mjs` und E2E 7w, siehe dort; Antwortart Foto: `photo.test.mjs` liest den Block PHOTO – Grenzen gegen
  `LIMITS`, `cleanPhoto`, `jpegInfo`/`pdfPhotoOk`, `photoBudget` und ein echter Umschlag mit 1–3 größten Fotos samt 150 KB Text ≤
  `LIMITS.photoEnvelopeBytes` und Body ≤ `bodyBytes`; lib/ai/worker/typing.test für Validierung, Prompt, große Umschläge nur bei Foto-Blättern
  und die Liste nach Bytes – der Test zählt die Zeilen, die D1 liefert; Smoke-Schritt „Antwortart Foto“ gegen echtes D1; Übergabe aus Unterricks:
  `unterricks.test.mjs`, E2E 3f, 3g und 7n); `node test/smoke.mjs` (API gegen echten
  `wrangler dev --local` + `test/mock-ai.mjs`, Ports 8811/8812, am Ende auch der Zeitplan); `npm run test:e2e` (Playwright 1.56.1, Ports
  8787/8790, frischer Zustand je Lauf – nicht parallel zu `npm run dev`). Workers AI ist lokal nie erreichbar: Unit-Tests
  nutzen ein gefälschtes `env.AI` (`fakeAI` in ai.test.mjs, `mockAIBinding(mock)` aus `test/mock-ai.mjs` mit `mode`
  ok/cf3036/cf3040/cf400/local in worker.test.mjs), der Smoke-Test prüft den lokalen CONFIG-Pfad, E2E 1 die Oberfläche
  (Speichern als erster Anbieter und als Reserve; per `page.route` vorgegeben: erfolgreicher Test mit Token-Zahlen,
  Tageskontingent-Sperre, fehlendes Binding, „Trotzdem speichern“ bei Gemini – PUT nie zum Server) und 7h `ai_quota` per
  `page.route` (Empfänger Workers AI + Groq im Hinweis, Zwischenstand von gestern ohne „morgen“). Datenschutz: E2E 1b
  (Betreiber im Hinweis, „Impressum & Datenschutz“ über die Fußzeile in neuem Tab, über `#impressum` und mit gescheitertem
  `/api/privacy`, GitHub Pages per `addInitScript` → `FEIBEITSBLATT_API`, Betreiberkasten, Löschfrist, Vorschau, alte
  Schulangaben per `d1Query` → beim Laden der Übersicht entfernt; `PRIVAT_SHOTS_OUT=<Ordner>` speichert Bildschirmfotos), 2/3/3b/4/5
  (Hinweis mit Betreiber und Löschfrist, keine Schulangaben in D1/API, `#privfull-ed` nach Weiterschreiben, KI-Kennzeichnung, `#done-del`, Lösungs-PDF mit/ohne XMP
  samt Aufbauprüfung `pdfStructure`), 7i (Kürzen mit Nachfrage, Verlängern, Cron lokal); Tippzeiten: Unit `typing.test.mjs`
  (Block TYPING per `new Function`, `TT_ENV_MAX` = `LIMITS.envelopeBytes`, Eigenschaftstests gegen `tableText`/`tableRows`,
  Rückfall ohne `Intl.Segmenter`, Schalter `TT_KEEP_IN_DRAFT` beider Stellungen, Widerspruch `ttOptOutPayload`/`ttDraftFlags`/
  `ttCleanPayload`/`ttDetail`, `ttStoredFlags`/`ttKeepOptOut`, `TT_SWITCH_EFFECT`/`TT_SWITCH_SCOPE` in beiden Stellungen von
  `TT_KEEP_IN_DRAFT`, `TT_USE` im Hinweis, Kurzfassungen mit genau dem Satz `TT_SHORT`, `TT_ACCESS` ohne behauptete Ausnahme oder
  Einwilligung und ohne die frühere Klammer `TT_HELD` (auch nicht in „Wie lange …?“), eigener Abschnitt vor „Deine Rechte“; nach der Abgabe
  keine gehaltene Nutzlast, `SOL_WINDOW_MS` = `REPLACE_WINDOW_MS`), E2E 7l (eigenes Blatt; mit `delay:120` getippt, `insertText` als Wortvorschlag,
  eingecheckt (`TT_KEEP_IN_DRAFT` aus): kein `typing` im Zwischenstand, ein alter Stand mit Tippzeiten wird beim Laden bereinigt
  (`ttDraftStrip`), Text von vor dem Neuladen geht als 255 („ohne Messung“) in die Abgabe; nur mit umgelegtem Schalter Werte je
  Zeichen im Zwischenstand vor und nach dem Feedback samt Neuladen; nie an die KI, Erstversuch/Abgabe aus D1
  entschlüsselt – `openPrivateKey`/`openEnvelope` aus smoke.mjs –, Ablauf-Kasten, 413 → einmal ohne, Lehrkraft-Färbung, „Färbung
  aus“, lange Antworten, nur Weltkarten – auch bei den Schüler:innen ohne `TT_SHORT` und ohne Abschnitt; Leerzeichen gemessen (eigene Textmarker
  `tt-sg` usw.), Schriftfarben der Zeichen; Schüler:in 5: getippt, per Strg+V eingefügt, 1,5 s später weitergetippt → im Umschlag 71/254/71, in der
  Lehrkraft-Ansicht `tt-p` je eingefügtem Wort mit `tt-sr` dazwischen, das langsam getippte Leerzeichen `tt-sg`, `.dtt` „… (von 27 Zeichen;
  67 % eingefügt) – hoch“; dass nach der Abgabe nichts gehalten wird, prüft nur `typing.test.mjs` über den Quelltext) und 7m (Widerspruch: Schalter per Tastatur, Zwischenstand und -PDF, Ersetzen des
  Erstversuchs scheitert erst und wird beim nächsten Öffnen nachgeholt, PDF auf einem anderen Gerät, Zurücknehmen, Ablehnung
  während des Sendens (angehaltenes bzw. scheiterndes `/api/submit`, Farbe), Abgabe `optOut`; Haken auf „Deine Angaben“ bei
  getipptem Stand mit Erstversuch → sofort gespeichert und ersetzt; anderes Gerät ohne Widerspruch; zweiter Tab übernimmt ihn
  sofort; an und aus während einer angehaltenen KI-Anfrage → erste Fassung ohne Werte; ältere Zwischenstand-PDF auf demselben
  Gerät → Widerspruch bleibt; Gruppe in der „ihr“-Form, Neuladen ohne Eingabe, `_tt` aller Felder; Lehrkraft „ohne Messung
  (widersprochen)“ bei Abgaben, Erstversuch und ausgeblendetem älterem Erstversuch; `{optOut:true}` im Umschlag in D1; zwei Tabs, der erste
  gibt ab, der zweite widerspricht danach → die Abgabe in D1 bleibt samt Tippzeit-Werten unverändert (Entscheidung des Betreibers vom 08.11.2026,
  siehe Tippzeit-Messung, „Nach der Abgabe“)); die wörtlichen Hinweise prüfen 1b
  (`TT_PURPOSE`, `TT_EFFECT`/`TT_SCOPE`, `TT_STAY`, `TT_ACCESS`, Kurzfassung und Vorschau mit genau `TT_SHORT`, Abschnitt
  `TT_OBJ_HEAD` vor „Deine Rechte“, auf „Impressum & Datenschutz“ nur als Absatz, Vorschau gesperrt), 2 (`renderPrivacy` mit
  `TT_SHORT`, `#privfull-ed` mit Abschnitt), 2b (Kurzfassung der Gruppe mit `TT_SHORT_G`, `TT_ACCESS_G`) und `privBases` – die Erwartungen folgen `TT_KEEP` (aus index.html gelesen); beim Umlegen von
  `TT_KEEP_IN_DRAFT` 1, 1b, 2, 2b, 7l, 7m einmal in der anderen Stellung laufen lassen. Beide Tests laufen vor Test 8
  (Passwortwechsel), ebenso E2E 7n/7o (Escape-Room-Finale, eigenes Blatt, 7o löscht es; nur mit Test 1 davor lauffähig, einzeln
  `npx playwright test -g "spec\.mjs (1|7n|7o) "`; siehe Escape-Room-Anbindung). Unit: `scheduled` auf der
  gemeinsamen D1 (und einmal frisch importiert `?scheduled`), `d1.failIf` für ein scheiterndes PURGE, `Math.random`
  gestubbt beim Zählen der D1-Abfragen und in Tests mit zurückdatierten Einträgen (`noRandomCleanup`: sonst löscht das
  2-%-Aufräumen sie gelegentlich vor der Prüfung).
  Lokal: `npx wrangler dev --local --ip 127.0.0.1 --port <p> --persist-to <dir> --show-interactive-dev-session=false`.
  KI im Test: Anbieter `custom`, baseUrl `http://127.0.0.1:<port>/v1` (Mock); LanguageTool per
  `page.route("https://api.languagetool.org/**")`, YouTube/Google per Attrappe (siehe YouTube-Videos: nie echte Anfragen). In der
  Sandbox: echte KI-Anbieter, LanguageTool und YouTube nicht erreichbar, Browser unter `/opt/pw-browsers` – **nie `playwright
  install`**. Passt die Revision dort nicht zu Playwright 1.56.1 (erwartet 1194; am 10.11.2026 lag dort 1243), laufen die Tests nur mit einer
  lokalen Kopie der Konfiguration außerhalb des Repositorys, die `launchOptions.executablePath` auf das vorhandene Chromium setzt (testDir/cwd
  absolut); belegen andere Sitzungen 8787/8790, `E2E_PORT`/`E2E_MOCK_PORT` setzen (env.mjs). Gestartete Server immer beenden. **KI-Feedback in E2E-Tests:** Ohne bestätigte Checkliste
  gibt es zu Text- und Tabellenaufgaben kein KI-Feedback – die Tests bestätigen sie nach „Code generieren“ (`clickGen` setzt `#b-grade`,
  `confirmChecklist(page, {solution})` bestätigt Checkliste und – mit `solution: true` – den Lösungsteil); `requestFeedback`/`checkAgain`/`checkOf`
  (Abgleich mit der Checkliste, warten auf den Fokus in `#fb-n`), `expectSolPdf`/`pdfTaskText` (Lösungs-PDF), `confirmDialog` ohne Kästchen
  (`check: "none"` prüft, dass es fehlt). Einfügen: Test 2 (Strg+V, synthetisches paste/drop/beforeinput, Ziehen – nichts gesperrt), 7c (Tabellenzelle),
  7l (Markierung). E2E 7r: Lösungen und Checklisten-Abgleich (Jahrgangsstufe, Text, Tabelle, Lückentext, Bild, PDF-Datei, Video; grün/orange/rot,
  Hinweise, fünf Prüfungen, Lückentext mit Vorsagen, `/api/solution`, Lösungs-PDF mit Kästen, Sachlage, Fachbegriffen und Anhang samt Seiten der
  PDF-Datei, Sperre nach den Lösungen). Die früheren Tests 7b und 7p (finale KI-Rückmeldung) sind entfallen. KI-Feedback je Aufgabe: Unit
  `fbtask.test.mjs` (Block FBTASK per `new Function`, Texte ohne Tippzeit-Wörter, `recipientSentence` ohne Argument unverändert, `ttDetail` je
  Aufgabe, `fbtBusyIn`), `check.test.mjs` (Block CHECK, Texte, `CHECK_MAX`/`GAP_CHECK_MAX` vor ihrer ersten Verwendung – ein Verstoß bricht die Seite
  beim Laden ab, und nur E2E-Tests würden es sonst merken), worker/lib/ai (`aiTasks`, `only` mit leeren übrigen Antworten, wachsender Erstversuch,
  Prüfung, Hinweise, Lösungsteil, Grenzen), Smoke, E2E 7t (Prüfungen je Aufgabe gegen die Checkliste). Ausgeführt wurde die Suite mit
  `TT_KEEP_IN_DRAFT = false`; die Zweige für `true` in 1/1b/2/2b/7l/7m sind angepasst, aber am 02.12.2026 nicht gelaufen.
- **Deployment:** `.github/workflows/deploy.yml` (push auf `main` + `workflow_dispatch`): ohne Secret
  `CLOUDFLARE_API_TOKEN` nur Hinweis (CI bleibt grün). Sonst `npm ci` → `npm test` → `npm run build` →
  workers.dev-Subdomain sicherstellen → D1 `--jurisdiction eu` anlegen, falls nicht vorhanden (Ort nur beim
  Anlegen wählbar – deshalb **nie `wrangler deploy` von Hand vor dem ersten Workflow-Lauf**) → `npx wrangler
  deploy` (Schritt `id: deploy`; scheitert nur das Setzen der Zeitpläne – wrangler „Cron schedules“, Konto hat schon 5 Cron
  Trigger –, ist der Code schon hochgeladen, der Schritt meldet es als `::error`) → `SETTINGS_SECRET` einmalig erzeugen
  (`if: !cancelled() && (steps.deploy.outcome == 'success' || steps.deploy.outputs.uploaded == 'true')` – `uploaded` setzt der
  Deploy-Schritt nur beim Scheitern am Zeitplan; ebenso „Adresse ausgeben“; **nie
  überschreiben**: sonst ist der gespeicherte KI-Schlüssel unlesbar; ist die Secret-Liste nicht abrufbar, schlägt der
  Schritt fehl). Das Cloudflare-Token nur als Step-`env`
  der Schritte, die es brauchen (nie bei `npm ci`/`npm test`); Actions per Commit-SHA gepinnt. wrangler `4.145.0`
  exakt gepinnt (package.json/package-lock.json). Token: Vorlage „Edit Cloudflare Workers“ + „Konto → D1 →
  Bearbeiten“ (scheitert `wrangler deploy` am AI-Binding mit einem Rechtefehler: „Konto → Workers AI → Lesen“ – vermutet,
  nicht dokumentiert). `SETTINGS_SECRET` bleibt auch mit Workers AI nötig (Pfeffer der Rate-Limit-Buckets). Der Workflow läuft nur für `main` – existiert der Branch nicht, muss die Lehrkraft ihn anlegen
  (README Schritt 5).
- **Öffentlich:** README, diese Datei und der ganze Code sind öffentlich – keine Schlüssel, Tokens, Passwörter
  oder echten Schülerdaten (auch nicht in Tests). Der Türcode 1104 ist absichtlich öffentlich; geschützt wird
  alles durch das Passwort. Nie API-Schlüssel oder Schülertexte loggen.
