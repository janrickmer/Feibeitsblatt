# Feibeitsblatt

Feibeitsblatt ist ein Schreibeditor für Arbeitsblätter im Stil des Feiditors. Sie als Lehrkraft legen Aufgaben
an – je Aufgabe mit Ihren **Vorschlägen für die Checkliste** (was eine gute Antwort enthalten soll) – und erhalten dafür einen
kurzen Code. **Claude** (in claude.ai, über Ihre Unterrichtsplattform Unterricks) schreibt daraus eine konkrete **Checkliste** (die
Punkte, die eine gute Antwort erfüllt) und den **Lösungsteil** (Musterlösungen, Informationen zur Sachlage, Fachbegriffe); Sie
prüfen und bestätigen beides – auch später bei einem bestehenden Blatt mit „Mit Claude überarbeiten“. Die KI des Feibeitsblatts
schlägt beides nur noch auf Ihren Klick als Notlösung vor. Mit dem Code öffnen die Schüler:innen das
Arbeitsblatt, schreiben ihre Antworten (Einfügen ist erlaubt – Sie sehen eingefügten Text markiert), lassen Rechtschreibung und Grammatik prüfen und
holen sich (freiwillig) ein KI-Feedback: Die KI gleicht ihre Antwort mit Ihrer bestätigten Checkliste ab – erfüllte Punkte
erscheinen grün mit einem Häkchen, fehlende orange mit einem Fragezeichen und angesprochene, aber falsche rot mit einem Kreuz.
Das geht je Aufgabe bis zu fünfmal (beim Lückentext dreimal),
einzeln zu einer Aufgabe oder für alle zusammen, nach jeder Prüfung auf Wunsch mit ausführlicheren Hinweisen. **Ohne bestätigte
Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback.** Die Schüler:innen überarbeiten ihre Antworten und geben ab;
danach geht nichts mehr an eine KI, und sie laden ihre **Lösungs-PDF** herunter – mit ihren Antworten, Ihrer Checkliste, den
Musterlösungen, den Informationen zur Sachlage, den Fachbegriffen und im Anhang dem Material der Aufgaben. In der
Lehrkräfte-Übersicht sehen Sie alle Abgaben – die erste Fassung und die überarbeitete Fassung nebeneinander (bei
einer Abgabe ohne KI-Feedback nur die abgegebene Fassung), dazu die KI-Prüfungen. Jedes Feibeitsblatt lässt sich auch als analoges
Arbeitsblatt zum Ausdrucken herunterladen – mit Schreiblinien und einem QR-Code zu dieser Checkliste, auf der die
Schüler:innen selbst abhaken, ob ihre Antworten die Erwartungen erfüllen. Unter dem Material einer Aufgabe lassen sich
YouTube-Videos einbetten: Die Schüler:innen laden ein Video erst mit einem eigenen Klick (vorher lädt die Seite nichts von YouTube),
auf dem analogen Arbeitsblatt führt ein QR-Code zum Video. Statt eines Textes kann die Antwort auch eine Tabelle, eine
Weltkarten-Zuordnung, ein Lückentext, eine **Argumentationswippe** oder ein **Foto bzw. eine Zeichnung** sein (z. B. ein Foto vom eigenen Plakat oder ein Schaubild, das die
Schüler:innen am Tablet direkt im Feibeitsblatt zeichnen – der Browser verkleinert das Bild und gibt es nur verschlüsselt mit der
Abgabe an Sie, nie an eine KI). Für Stunden, in denen die Schüler:innen eine Frage abwägen und bewerten sollen, legt
„+ Argumentationswippe hinzufügen“ zwei verbundene Aufgaben an: eine **Argumentationswippe** (Argumente sammeln, der Pro- oder
Contra-Seite zuordnen und gewichten – wie die Argumentationswippe in Unterricks, hier in Einzelarbeit) und eine
**Bewertungsaufgabe** mit einem Infokasten zum Operator „bewerten“, einer Waage als Miniatur und dem Erklärvideo
„Operatoren in der Sekundarstufe II: Bewerten“ (siehe
[Argumentationswippe und Bewertung](#argumentationswippe-und-bewertung)). Ein Feibeitsblatt kann auch das Finale eines
Escape-Rooms der Reihe sein: Dann kommen die Schüler:innen über den Link am Ende des Escape-Rooms (oder dessen
Überblick-PDF) mit ihren Angaben und Ergebnissen aus dem Raum an (siehe [Lehrkraft, Schritt 8](#so-arbeiten-sie-als-lehrkraft)).
Wer nicht fertig wird, klickt auf **„Zwischenstand sichern (online und als PDF-Datei)“**: Der Stand wird verschlüsselt
online gespeichert, und die PDF-Datei nennt oben rot einen **Zwischenstand-Code** – auf der Startseite eingetippt, lädt
er genau diesen Stand auf jedem Gerät wieder, ohne dass die Datei hochgeladen werden muss (siehe
[Online gesicherter Zwischenstand](#online-gesicherter-zwischenstand)).
Wie im Feiditor misst Feibeitsblatt beim Schreiben die **Tippzeiten** (je Zeichen den Abstand zum vorangehenden Zeichen).
In der Lehrkräfte-Übersicht sehen Sie die Antworten farbig markiert. Nutzen Sie die Färbung nur als Anlass für ein
Gespräch über die Arbeitsweise – nicht für Noten und nicht bei einem Täuschungsverdacht. Die Schüler:innen sehen die
Messung beim Schreiben nicht; die Kurzfassung des Datenschutzhinweises nennt sie in einem Satz, der ausführliche
Datenschutzhinweis („Alle Informationen zum Datenschutz“) erklärt sie, und dort können sie ihr in einem eigenen Abschnitt
mit einem Schalter widersprechen (siehe [Tippzeiten](#tippzeiten)).

Technisch besteht Feibeitsblatt aus einer Webseite (`index.html`) und einem kleinen Server (Cloudflare Worker mit
einer D1-Datenbank in der EU), beides im kostenlosen Tarif von Cloudflare. Die Abgaben werden schon im Browser der
Schüler:innen verschlüsselt; lesen können Sie sie nur mit Ihrem Passwort.

Feibeitsblatt ist ein privates, nicht kommerzielles und kostenloses Angebot – kein Angebot einer Schule. Verantwortlich
für den Datenschutz ist der Betreiber der jeweiligen Installation; seine Angaben stehen fest ganz oben in `index.html`
und auf der Seite „Impressum & Datenschutz“ (Link unten auf jeder Seite, siehe [Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen)).

**Inhalt**

- [So arbeiten Schüler:innen](#so-arbeiten-schülerinnen)
- [So arbeiten Sie als Lehrkraft](#so-arbeiten-sie-als-lehrkraft)
- [Einrichtung (einmalig)](#einrichtung-einmalig)
- [KI-Anbieter](#ki-anbieter)
- [Sicherheit](#sicherheit)
- [Datenschutz](#datenschutz)
- [Kapazität und Grenzen](#kapazität-und-grenzen)
- [Häufige Probleme](#häufige-probleme)
- [Optional: GitHub Pages oder eigene Domain](#optional-github-pages-oder-eigene-domain)
- [Entwicklung](#entwicklung)

## So arbeiten Schüler:innen

1. **Code eingeben.** Die Seite öffnen und den Code der Lehrkraft eintragen, z. B. `K7Q-M4X`. Groß- und
   Kleinschreibung, Leerzeichen und Bindestrich spielen keine Rolle. Codes haben sechs Zeichen und enthalten nie
   die leicht verwechselbaren Zeichen I, L, O, 0 und 1. In dasselbe Feld gehört auch ein **Zwischenstand-Code** (acht
   Zeichen, z. B. `7KQM-4XWP`): Er lädt einen online gesicherten Zwischenstand und öffnet gleich den Schreibbereich
   (siehe Schritt 4). Ein Satz unter dem Formular sagt, dass schon beim Laden der
   Seite die IP-Adresse verarbeitet wird und wo alle Informationen zum Datenschutz stehen: unter „Impressum &
   Datenschutz“ (Link in der Fußzeile jeder Seite; er öffnet die Seite in einem neuen Tab, damit nichts verloren geht)
   und nach dem Code passend zum Feibeitsblatt.
2. **Arbeitsform wählen.** Nach dem Code fragt die Seite „Wie arbeitest du?“: **„Einzelarbeit“** oder **„Partner- /
   Gruppenarbeit“** (zu zweit oder in einer Gruppe von bis zu 10 Personen – **live an einem oder an mehreren Geräten**,
   gemeinsame Abgabe; siehe [Partner- und Gruppenarbeit live](#partner--und-gruppenarbeit-live)).
   „← anderen Code eingeben“ führt zurück zur Startseite. Wer über „Weiterschreiben“, einen Zwischenstand-Code oder
   eine Zwischenstand-PDF kommt, sieht diese Frage nicht – die Arbeitsform steht dann schon fest.
3. **Angaben machen.** Bei **Einzelarbeit**: die ersten drei Buchstaben des Vornamens (bei einem kürzeren Vornamen den
   ganzen Vornamen), die ersten zwei Buchstaben des Nachnamens, den Geburtstag – nur Tag und Monat, ohne Jahr (er hilft,
   gleiche Kürzel auseinanderzuhalten) – und die Klasse (z. B. „8b“). Bei **Partner- oder Gruppenarbeit** fragt die Seite
   zuerst, ob man **Gruppensprecherin bzw. Gruppensprecher** ist oder sich **dazuschaltet** (dann genügen Zugangswort und
   Zahlencode der Gruppe – keine eigenen Angaben). Die Gruppensprecherin bzw. der Gruppensprecher trägt die Angaben der
   ganzen Gruppe ein („Eure Angaben“, in der „ihr“-Form): je Person ein Feld mit den ersten drei Buchstaben des Vornamens und den ersten zwei des
   Nachnamens, z. B. „MaxMu“ (Leerzeichen oder Bindestrich dazwischen sind erlaubt, „max mu“ wird zu „MaxMu“), weitere
   Personen über „Person hinzufügen“ (mindestens 2, höchstens 10; ab Person 2 lässt sich jedes Feld wieder entfernen),
   dann einmal die Klasse – **kein Geburtstag**. Doppelte Kürzel in einer Gruppe lehnt die Seite ab. Wer die Angaben
   einträgt, trägt die Kürzel der anderen mit ein; der Hinweis unter den Feldern bittet, nur Personen einzutragen, die
   mitarbeiten und davon wissen. „← zurück zur Auswahl“ führt zur Arbeitsform zurück. Dann „Schreibbereich öffnen“
   (Gruppe: „Weiter“ – es folgen Zugangswort und Zahlencode).
   Unter den Feldern steht – zum Zeitpunkt, an dem die Angaben erhoben werden – ein kurzer
   Datenschutzhinweis mit dem Betreiber (verantwortlich) und der Löschfrist; „Alle Informationen zum Datenschutz“ klappt den
   vollständigen Hinweis nach Art. 13 DSGVO auf (siehe [Betreiber und Löschfrist](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen));
   bei Partner- oder Gruppenarbeit stehen beide in der „ihr“-Form (im Schreibbereich bleibt es beim „du“).
   Derselbe Hinweis steht im Schreibbereich unter dem Feedback-Button – auch für alle, die über „Weiterschreiben“
   kommen und die Angaben nicht noch einmal sehen. Der Hinweis unter dem Feld „Klasse“ sagt, wann die Angaben
   verschlüsselt an die Lehrkraft gehen: mit dem KI-Feedback (als Erstversuch), ohne KI-Feedback erst bei der Abgabe.
4. **Schreiben.** Oben auf dem Blatt zeigt ein oranger Kasten **„So gehst du vor“** die Schritte: Aufgaben bearbeiten,
   KI-Feedback anfordern (freiwillig, empfohlen), Antworten mithilfe der Checkliste überarbeiten und erneut prüfen lassen,
   abgeben, Lösungen herunterladen (nur direkt nach der Abgabe auf der Bestätigungsseite); bei Blättern ohne KI-Feedback nur
   bearbeiten, abgeben, herunterladen. Der aktuelle Schritt ist fett und markiert; der Kasten scrollt mit dem Blatt.
   Die Arbeitsaufträge stehen untereinander. Unter jedem steht ein Textfeld, das mit dem Text
   wächst; alles Folgende rückt dabei nach unten. Dazwischen können Infokästen der Lehrkraft stehen (Hinweise,
   Einleitungen, Überleitungen – mit großem, fettem Titel, in der Farbe der Aufgaben oder zart rot, orange, gelb, grün
   oder blau); sie sind keine Aufgaben. Jede Aufgabe steht mit ihrem Material, ihren Videos und Dateien,
   dem Antwortfeld und ihrem KI-Feedback auf einer eigenen, zart getönten Fläche (ohne Linie) – so ist klar, was
   zusammengehört; vom Antwortfeld bis zur nächsten Aufgabe bleibt wie bisher eine Zeile Abstand. Über jeder Aufgabe steht
   „Aufgabe n“ fett und etwas größer, die Aufgabenstellung darunter in normaler Schrift (seit dem 08.12.2026; ebenso in der
   Schüleransicht des Blatt-Editors und in der Lösungs-PDF). Text aus der Zwischenablage einzufügen oder
   hineinzuziehen ist erlaubt (seit dem 02.12.2026); die Lehrkraft sieht eingefügten Text in der Tippzeit-Färbung markiert (rote
   Schrift auf gelbem Textmarker). Autokorrektur und Diktierfunktion der Tastatur bleiben möglich (in der Tippzeit-Färbung
   der Lehrkraft erscheinen solche Eingaben rot, ebenso ein per Rechtsklick übernommener Korrekturvorschlag des Browsers). Beim Schreiben misst die Seite die Tippzeiten, ohne sie anzuzeigen;
   die Kurzfassungen des Datenschutzhinweises (auf dem Angaben-Bildschirm und unter den Aufgaben) sagen das in einem Satz,
   und im ausführlichen Hinweis darunter können die Schüler:innen der Messung im Abschnitt „Widerspruch gegen die
   Tippzeit-Messung“ mit dem Schalter „Tippzeiten für dieses Feibeitsblatt nicht messen“ widersprechen (siehe [Tippzeiten](#tippzeiten)). Der Zwischenstand wird
   laufend auf dem Gerät gespeichert („Zwischenstand auf diesem Gerät gespeichert“). Wird die Seite neu geladen
   oder versehentlich geschlossen, bietet die Startseite an, mit den gespeicherten Angaben weiterzuschreiben
   („Weiterschreiben“); mit „Abbrechen und Zwischenstand von diesem Gerät löschen“ oben rechts lässt sich ein
   Zwischenstand auch bewusst entfernen (wichtig auf geteilten Geräten). Wer das Gerät wechselt oder in der nächsten
   Stunde weiterarbeiten will, klickt oben rechts auf **„Zwischenstand sichern (online und als PDF-Datei)“**. Nur auf
   diesen Klick – nie automatisch – geschieht zweierlei: Der Zwischenstand wird **verschlüsselt auf dem Server
   gespeichert**, und der Browser lädt eine PDF-Datei herunter (`Feibeitsblatt-Zwischenstand-<Code>-<Datum>.pdf`), die
   **ganz oben rot und fett den Zwischenstand-Code** nennt (acht Zeichen, z. B. `7KQM-4XWP`) und darunter, bis wann er
   gilt. Der Code steht danach auch dauerhaft oben auf dem Blatt („Zwischenstand-Code: 7KQM-4XWP – online gesichert am
   … um … Uhr, abrufbar bis …“) und in der Statuszeile. **Weiterarbeiten:** auf der Startseite den Zwischenstand-Code
   in das Feld „Code“ eintippen (Bindestrich und Groß-/Kleinschreibung sind egal) – der Schreibbereich öffnet sich mit
   genau diesem Stand, ohne Angaben und ohne Datei, auf jedem Gerät. Ein Code gehört zu einer Bearbeitung: Jedes
   weitere Sichern ersetzt den online gesicherten Stand, der Code bleibt derselbe (auch auf dem anderen Gerät).
   Online liegt immer nur der Stand vom letzten Sichern – was danach geschrieben wird, erst nach erneutem Sichern.
   Der Server bewahrt ihn **30 Tage nach dem letzten Sichern** auf und löscht ihn schon vorher nach der Abgabe (das
   veranlasst die Seite von dem Gerät aus, auf dem abgegeben wird) oder wenn Sie das Feibeitsblatt löschen.
   „Abbrechen und Zwischenstand von diesem Gerät löschen“ löscht ihn dagegen **nicht** (der Dialog sagt es): So lässt
   sich ein geteiltes Schul-iPad aufräumen und zu Hause mit dem Code weiterarbeiten. Der Server erfährt dabei weder
   den Zwischenstand-Code noch einen Namen (siehe [Datenschutz](#datenschutz)); wer den Code kennt, kann den Stand
   laden – Code und Datei gehören deshalb nicht in fremde Hände. Klappt das Online-Speichern einmal nicht (kein Netz,
   Stand zu groß, zu viele Anfragen), entsteht die PDF-Datei trotzdem – dann ohne die rote Code-Zeile, und die
   Statuszeile sagt, dass nur die Datei gesichert wurde.
   Die PDF-Datei bleibt in jedem Fall wie bisher verwendbar: In einem PDF-Programm geöffnet zeigt sie
   auf der ersten Seite den Hinweis, dass es sich um einen Zwischenstand für ein Feibeitsblatt handelt, und einen
   orangen Kasten: Genau diese PDF-Datei (kein Screenshot davon) kann auf <https://feibeitsblatt.janrickmer.de/>
   hochgeladen werden, um weiterzuarbeiten – der Link darin öffnet sich im Browser. Ab Seite 2 stehen die Antworten zum
   Nachlesen (je Aufgabe Aufgabenstellung und Antwort, Fotos als Bild; hat eine Aufgabe schon KI-Feedback bekommen, auch die
   letzte Prüfung mit der Checkliste und wie viele Prüfungen noch bleiben), auf der letzten Seite
   kleine graue **Sicherungszeilen**. Der eigentliche Zwischenstand
   (Antworten, Angaben, ggf. KI-Feedback, der Zwischenstand-Code – keine Tippzeiten) steckt unsichtbar als eingebettete Datei in der PDF. Auf der Startseite
   stellt **„Zwischenstand-PDF hochladen“** aus genau dieser Datei alles wieder her (ein Screenshot oder Ausdruck auf Papier
   enthält die Daten nicht) – etwa, wenn der online gesicherte Stand schon gelöscht ist. Hat eine App beim Speichern oder
   „Drucken als PDF“ die eingebettete Datei entfernt (daran scheiterte das Hochladen früher mit „kein Zwischenstand“), liest
   die Seite den Stand aus den Sicherungszeilen – derselbe Datensatz ohne Fotos, je Zeile mit Prüfsumme; die Statuszeile sagt
   es, Fotos müssen dann neu hinzugefügt werden. Wer die PDF einer Live-Gruppenarbeit hochlädt, bekommt den Hinweis, sich
   mit Zugangswort und Zahlencode dazuzuschalten. Die Datei enthält die Antworten lesbar – sie gehört nicht in fremde Hände. Liegt auf
   dem Gerät schon ein neuerer Zwischenstand derselben Person, fragt die Seite (beim Code wie bei der Datei), welcher Stand gelten soll. Zeigt
   **Unterricks** (die Unterrichtsplattform derselben Lehrkraft) ein Feibeitsblatt aus einer früheren Sitzung erneut an,
   können die Schüler:innen ihre Zwischenstand-PDF auch dort auswählen: Unterricks öffnet das Feibeitsblatt in einem neuen
   Tab und übergibt ihm die Datei direkt im Browser (von Tab zu Tab, nicht über einen Server); danach geht es genau so weiter
   wie mit „Zwischenstand-PDF hochladen“ – mit denselben Prüfungen, Rückfragen und Meldungen (siehe [Entwicklung](#entwicklung),
   „Übergabe aus Unterricks“). Hat die
   Lehrkraft Bilder zu einer Aufgabe
   hinterlegt, stehen sie je nach Einstellung als kleine Miniaturen rechts neben Aufgabe und Antwortfeld (auf
   schmalen Bildschirmen zwischen Aufgabenstellung und Antwortfeld) oder etwas größer unter der Aufgabenstellung.
   Ein Klick auf ein Bild zeigt es groß; ein weiterer Klick oder die Esc-Taste schließt die Ansicht. Hat die
   Lehrkraft „Material“ hinterlegt (einen Text mit Hervorhebungen oder Links), steht es unter der Aufgabenstellung;
   Links darin öffnen sich immer in einem neuen Tab, das Feibeitsblatt bleibt geöffnet. Auch die Aufgabenstellung
   selbst kann Hervorhebungen (fett, kursiv, unterstrichen) und Links enthalten – diese Links öffnen sich ebenfalls in
   einem neuen Tab. Hat die Lehrkraft
   PDF-Dateien zu einer Aufgabe hinterlegt, stehen sie als „Material als PDF-Datei“ unter der Aufgabenstellung:
   Ein Klick auf eine Datei öffnet sie in einem neuen Tab – das Feibeitsblatt bleibt im bisherigen Tab offen und lässt
   sich weiter bearbeiten (lässt der Browser keinen neuen Tab zu, wird die Datei stattdessen heruntergeladen). Das kleine
   Download-Symbol neben jeder Datei speichert sie direkt, ohne das Feibeitsblatt zu verlassen. Dabei
   wird nichts gesendet außer der Anfrage nach der Datei.
   **YouTube-Videos:** Hat die Lehrkraft unter dem Material Videos von YouTube eingebettet, steht dort je Video zuerst nur
   ein Platzhalter – kein Vorschaubild, sondern der Titel, der Hinweis „Erst nach diesem Klick wird das Video von YouTube
   (Google) geladen. Dabei erhält Google unter anderem deine IP-Adresse und kann Cookies setzen; Daten können in die USA
   gelangen.“ und der Knopf **„Video von YouTube laden“**. Bis zu diesem Klick lädt die Seite nichts von YouTube. Der Klick lädt nur
   dieses eine Video (über `www.youtube-nocookie.com`) und startet es; „Video in neuem Tab öffnen“ daneben öffnet es
   stattdessen direkt auf YouTube. Die Zustimmung gilt nur für dieses Video und nur, solange der Schreibbereich offen ist –
   sie wird nirgends gespeichert: Nach dem Neuladen, nach „Weiterschreiben“ und nach der Abgabe steht wieder der Platzhalter
   da (ein laufendes Video endet, sobald der Schreibbereich verlassen wird). Bei solchen Blättern nennt der
   Datenschutzhinweis YouTube in einem eigenen Absatz unter der Kurzfassung und im ausführlichen Hinweis (Zweck,
   Rechtsgrundlage, Daten, Empfänger, Speicherdauer, Rechte).
   **Tabelle:** Hat die Lehrkraft als Antwort eine Tabelle vorgesehen, stehen unter der Aufgabe die Spaltenüberschriften
   und leere Zellen. Mit der Tab-Taste geht es zur nächsten Zelle (Umschalt+Tab zurück), Enter springt in die Zelle
   darunter und legt am Ende eine neue Zeile an; „+ Zeile“ ergänzt ebenfalls eine (höchstens 30). Auf schmalen
   Bildschirmen lässt sich die Tabelle seitlich schieben. Auch in die Zellen lässt sich Text einfügen (für die Lehrkraft markiert). Hat die Lehrkraft
   Zellen vorausgefüllt, sind diese grau hinterlegt und kursiv und lassen sich nicht ändern („Grau hinterlegte Zellen hat
   deine Lehrkraft schon ausgefüllt …“); die Tab-Taste und Enter überspringen sie. Solange in keiner offenen Zelle etwas
   steht, gilt die Aufgabe als leer.
   **Weltkarten-Zuordnung:** Oben stehen Karten (mit Bild, Bezeichnung und ggf. einem Hinweis), darunter eine
   Weltkarte. Zuerst eine Karte anklicken (ein zweiter Klick oder Esc hebt die Wahl auf), dann das passende Land.
   Stimmt es nicht, werden Karte und Land drei Sekunden lang rot, und die Karte bleibt gewählt. Stimmt es, bekommen
   Karte und Land dieselbe Farbe, ein Pfeil in dieser Farbe zeigt von der Karte auf das Land, der Ländername steht unter
   der Karte („✓ Brasilien“), und die Karte ist erledigt; „x von n Karten zugeordnet“ zeigt den Stand.
   Mit den Knöpfen „+“ und „−“ über der Karte, zwei Fingern oder dem Mausrad (nach einem Klick in die Karte oder mit
   gedrückter Strg-Taste – sonst scrollt das Mausrad wie gewohnt die Seite) wird die Karte größer, Ziehen verschiebt sie,
   „Ansicht zurücksetzen“ zeigt wieder die ganze Welt; der Mauszeiger (bzw. Tippen) zeigt den deutschen Namen eines Landes.
   Ohne Maus: eine Karte mit der Tastatur wählen und im Feld „Land eingeben“ den Namen eintippen (mit
   Vorschlagsliste), Enter prüft. „Alle Zuordnungen löschen“ fängt nach einer Rückfrage neu an. Ob eine Zuordnung
   stimmt, prüft der Browser selbst; die richtigen Länder bekommt er nicht zu sehen, nur Prüfwerte. Zu dieser
   Antwortart gibt es kein KI-Feedback.
   **Foto:** Ist die Antwort ein Foto (z. B. vom eigenen Plakat), stehen unter der Aufgabe die Knöpfe „Foto aufnehmen“
   (auf Handy und Tablet öffnet sich direkt die Kamera) und „Bild auswählen“ (Galerie oder Datei; am Computer öffnen beide
   die Dateiauswahl, ein Bild lässt sich auch hineinziehen). Der Browser verkleinert das Foto sofort auf dem Gerät
   (längste Seite höchstens 1280 Pixel, als JPEG je höchstens 200 KB – bei drei Foto-Aufgaben je etwa 133 KB) und
   zeichnet es dabei neu: Zusatzangaben wie Aufnahmeort und Kamera (EXIF) entfallen. Danach erscheint eine Vorschau
   (Klick vergrößert) mit Größe; „Neues Foto aufnehmen“, „Anderes Bild auswählen“ und „Foto entfernen“ (mit Rückfrage)
   ersetzen bzw. entfernen es. Das Foto steht im Zwischenstand auf dem Gerät (und in der Zwischenstand-PDF; wird der
   Zwischenstand online gesichert, verschlüsselt auch dort) und geht nur
   verschlüsselt mit der Abgabe an die Lehrkraft – nie an eine KI, nie an die Rechtschreibprüfung und nicht schon mit dem
   Erstversuch. Ist der Speicher des Browsers voll, sichert die Seite die Texte ohne das Foto und sagt es („Zwischenstand
   ohne Foto gespeichert …“); bis die Seite neu lädt, bleibt das Foto trotzdem da, danach muss es neu aufgenommen werden
   (das Foto-Feld sagt es). Tippzeit-Messung gibt es hier nicht. Zu dieser Antwortart gibt es kein
   KI-Feedback; in der Lösungs-PDF steht das Foto selbst.
   **Zeichnung:** Statt eines Fotos können die Schüler:innen direkt auf einer weißen Fläche unter den Foto-Knöpfen
   zeichnen (z. B. ein Schaubild) – am Tablet mit dem Finger oder dem Stift (Apple Pencil), am Laptop mit der Maus bei
   gedrückter linker Taste. Zur Wahl stehen Schwarz (vorausgewählt), Rot, Grün, Blau und Gelb, dünne oder dicke Striche,
   ein Radierer, „Rückgängig“ und „Alles löschen“ (mit Rückfrage). Wer außerhalb von Feibeitsblatt zeichnet, lädt den
   Screenshot über „Bild auswählen“ hoch. Abgegeben wird genau ein Bild: Ein Foto ersetzt eine Zeichnung nur nach
   Rückfrage („Zeichnung ersetzen?“), und ist ein Foto da, führt „Stattdessen zeichnen“ (mit Rückfrage) zur Fläche zurück.
   Jeder Strich steht sofort im Zwischenstand (die Zeichnung als JPEG wie ein Foto, 1280 × 960 Pixel); **„Zeichnung
   speichern“** sperrt sie gegen versehentliches Ändern, **„Zeichnung ändern“** gibt sie wieder frei. Auch eine nicht
   gespeicherte Zeichnung zählt – der Abgabe-Dialog weist darauf hin („Deine Zeichnung zu Aufgabe 1 hast du noch nicht mit
   „Zeichnung speichern“ abgeschlossen – sie wird so abgegeben, wie sie jetzt ist.“). Die einzelnen Striche kennt nur der
   Arbeitsspeicher: Nach dem Neuladen ist die Zeichnung ein Bild, auf dem weitergezeichnet werden kann („Rückgängig“ greift
   erst für neue Striche). Liegt beim Schreiben mit dem Stift die Hand auf, zeichnet sie nicht mit. In der
   Live-Gruppenarbeit sehen die anderen Geräte die Zeichnung nach jedem Strich; solange auf einem Gerät gezeichnet wird,
   ist die Aufgabe für die anderen gesperrt, und „Zeichnung speichern“ bzw. „Zeichnung ändern“ gilt für alle.
   **Lückentext:** Der Text steht mit seinen Lücken im Fließtext. **Mit Bausteinen** stehen die Wörter darunter (alphabetisch,
   vielleicht mit falschen dazwischen): Baustein antippen, dann die Lücke – oder ihn hineinziehen (Maus, Finger, Stift); per
   Tastatur dasselbe mit Enter. Eine gefüllte Lücke antippen legt ihren Baustein zurück. **Ohne Vorgaben** hat jede Lücke ein
   Eingabefeld (Enter springt zur nächsten; Einfügen ist erlaubt – in Lückentexten wird aber nichts gemessen, also auch nichts als eingefügt markiert); ein Wort mit gleicher Bedeutung zählt auch. Ob eine Lücke
   stimmt, sagt nur das KI-Feedback: Jede Lücke ist ein Punkt – grün (stimmt), orange (noch leer) oder rot (ein Wort, das nicht
   stimmt). Es gibt drei Prüfungen („Du hast noch zwei Versuche.“); nach der dritten steht bei den Lücken, die noch nicht stimmen, das
   richtige Wort. Die Lösungen bekommt der Browser sonst erst
   nach der Abgabe (in der Lösungs-PDF). Keine Tippzeit-Messung, keine Rechtschreibprüfung.
   **Argumentationswippe:** Über der Wippe steht die Urteilsfrage. Ins Feld „Dein Argument“ schreibt man ein Argument, wählt
   unter „Gewicht“ aus, wie stark es ist – +1 bis +3 für Pro-Argumente (sprechen dafür), −1 bis −3 für Contra-Argumente
   (sprechen dagegen) –, und klickt auf „Zur Wippe hinzufügen“. Die Grafik zeigt alle Argumente in ihren Zonen und neigt sich
   zur schwereren Seite (darunter in Worten, z. B. „Die Wippe neigt sich zur Pro-Seite (Überhang +3).“); die Listen „Pro-Argumente“
   und „Contra-Argumente“ darunter haben je Argument „Ändern“ und „Entfernen“. Höchstens 24 Argumente mit je 300 Zeichen. Mit
   „Argumentationswippe als Bilddatei herunterladen“ speichert man die Wippe als PNG. Beim KI-Feedback zählt Feibeitsblatt selbst,
   ob auf jeder Seite mindestens zwei Argumente liegen; die KI prüft nur, ob jedes Argument auf der passenden Seite liegt – sie
   bekommt die Argumente nur mit ihrer Seite, **nie die Gewichte**: Die persönliche Gewichtung wird nicht bewertet. Bei der
   Abgabe macht der Browser aus der Wippe ein Bild (JPEG); es geht verschlüsselt mit der Abgabe an die Lehrkraft und steht in
   der Lösungs-PDF. Eine Musterlösung gibt es zur Wippe nicht. Keine Tippzeit-Messung, keine Rechtschreibprüfung. In der
   Live-Gruppenarbeit sehen alle Geräte dieselbe Wippe: Jedes hinzugefügte, geänderte oder entfernte Argument erscheint sofort
   auf den anderen Geräten. Ändern zwei Geräte die Wippe fast gleichzeitig, gilt die zuerst angekommene Änderung; das andere
   Gerät sagt „Jemand aus eurer Gruppe hat diese Aufgabe inzwischen geändert – deine letzte Eingabe wurde nicht übernommen.“
5. **Rechtschreibung und Grammatik prüfen.** Unter jedem Antwortfeld gibt es diesen kleinen Button. Beim ersten Klick
   erklärt ein Dialog, dass der Text an LanguageTool (Learneo, Inc., USA) geht und dass man den Dienst laut Anbieter nur
   nutzen darf, wenn man mindestens 18 ist oder 16 bzw. 17 und die Eltern es erlaubt haben. Wer das bestätigt („Trifft
   auf mich zu – prüfen“), kann prüfen; wer „Trifft nicht zu“ wählt (oder Esc drückt), schreibt und gibt ohne Nachteil
   ab – für dieses geöffnete Blatt steht dann statt der Buttons nur der Hinweis „Rechtschreibprüfung (LanguageTool):
   erst ab 16 Jahren – mit 16 und 17 nur mit Erlaubnis deiner Eltern.“ Ein Klick neben den Dialog (etwa vertippt auf
   dem Tablet) schließt ihn nur und gilt nicht als Antwort; die Buttons bleiben. Bei Partner- oder Gruppenarbeit fragt der
   Dialog die ganze Gruppe („Trifft auf alle in eurer Gruppe zu – prüfen“ bzw. „Trifft nicht auf alle zu“). Ohne Bestätigung wird nichts gesendet,
   und die Auswahl wird nirgends gespeichert. Die Altersgrenze beruht allein auf dieser Selbstauskunft – ein Geburtsjahr wird
   nicht erhoben; den Button sieht deshalb zunächst jede Schülerin und jeder Schüler, auch in Klassen, in denen alle
   jünger als 16 sind. Die Bestätigung gilt, solange das Blatt geöffnet
   ist. Der Button schickt dann nur den Text dieser einen Antwort an den Prüfdienst LanguageTool. Darunter erscheint
   in kleiner Schrift der Text mit korrigierter Rechtschreibung, Grammatik, Groß- und Kleinschreibung, Getrennt- und Zusammenschreibung und
   Zeichensetzung; die Änderungen sind markiert. Inhalt und Stil werden nie verändert. Ein ausgegrauter Hinweis
   erklärt, dass dies die Antwort einer KI ist, die selbst Fehler machen kann, und dass sie nur zum Überarbeiten
   des eigenen Textes dient. Das Antwortfeld selbst bleibt unverändert – Verbesserungen tippen die Schüler:innen
   selbst ein.
6. **KI um ein Feedback bitten.** Am Ende des Blattes steht der Button „KI um ein Feedback bitten“. KI-Feedback gibt es zu
   Text- und Tabellenaufgaben, zu denen die Lehrkraft die Checkliste bestätigt hat, und immer zu Lückentexten und
   Argumentationswippen – nie zu Weltkarten-Zuordnungen und Fotos bzw. Zeichnungen. Hat das Feibeitsblatt mindestens zwei solche Aufgaben, steht außerdem
   unter jeder davon – rechts in der Zeile von „Rechtschreibung und Grammatik prüfen“, bei Tabellen in einer eigenen Zeile – der
   kleine Button **„KI-Feedback nur zu dieser Aufgabe“** (bei nur einer solchen Aufgabe fehlt er, er wäre dasselbe wie der Button
   unten). Er schickt nur die Antwort zu dieser einen Aufgabe an die KI; ist das Feld noch leer, sagt die Seite „Schreibe zuerst
   eine Antwort zu Aufgabe n.“ und sendet nichts. **So sieht das KI-Feedback aus:** Unter der Antwort erscheint „Checkliste
   deiner Lehrkraft – Prüfung 1 von 5“ mit allen Punkten der Checkliste: Erfüllte Punkte stehen **grün mit einem Häkchen** da,
   fehlende (auch nur angedeutete oder halbe) **orange mit einem Fragezeichen**, und Punkte, die die Antwort anspricht, zu denen sie
   aber etwas Falsches sagt, **rot mit einem Kreuz** (Wunsch der Lehrkraft vom 09.12.2026; vorher war alles Nicht-Erfüllte rot mit
   einer Sanduhr); darunter z. B. „Ergänze die orange markierten Punkte – sie fehlen noch in deiner Antwort. Verbessere die rot
   markierten Punkte – dazu steht in deiner Antwort noch etwas Falsches. Danach kannst du sie noch 4-mal von der KI prüfen lassen.“
   Bei der Argumentationswippe sind zu wenige Argumente auf einer Seite orange, ein Argument auf der falschen Seite rot. Beim Lückentext ist jede Lücke ein Punkt („Deine Lücken – Prüfung 1 von
   3“, „Ändere die rot markierten Lücken. Du hast noch zwei Versuche.“); nach der dritten Prüfung steht bei falschen Lücken das
   richtige Wort. Es zählt der Inhalt, nicht der Wortlaut; Noten gibt es nie. Nach jeder Prüfung holt **„Ausführlichere Hinweise
   erhalten“** auf Wunsch einen kurzen Text der KI (höchstens fünf Sätze): warum die Punkte so gefärbt sind, was noch fehlt oder
   konkreter werden muss und was schon gut ist – bei lauter grünen Punkten ein kurzes Lob. Die richtige Lösung nennt er nur, wenn
   die Lehrkraft es ausdrücklich erlaubt. Danach heißt der Button der Aufgabe „Erneut prüfen lassen (noch k-mal)“ (zuletzt „Keine
   KI-Prüfung mehr übrig“), der Button unten „Antworten erneut prüfen lassen“ (zuletzt „Keine KI-Prüfungen mehr übrig“) – er prüft
   alle Aufgaben, zu denen noch Prüfungen übrig sind. Gesendet werden nur Antworten, die nicht leer sind und sich seit der letzten
   Prüfung geändert haben („Du hast deine Antwort seit dem letzten KI-Feedback nicht verändert. Überarbeite sie zuerst – dann
   lohnt sich eine neue Prüfung.“). Schreibt jemand während der Anfrage in einem anderen Feld weiter, bleiben Fokus und Ansicht
   dort, und die Statuszeile meldet „Dein KI-Feedback zu Aufgabe n ist da – es steht unter deiner Antwort.“ Der Server gibt die
   Antworten zusammen mit den Aufgaben, dem Material, der Checkliste und Ihren Vorschlägen für die Checkliste weiter (siehe Schritt 3 für
   Lehrkräfte). Es läuft immer nur eine Anfrage: Solange sie läuft, sind alle Feedback-Buttons gesperrt, und nur die Felder der
   angefragten Aufgaben lassen sich nicht bearbeiten.
   Vor der **ersten** Prüfung einer Aufgabe fragt ein Dialog nach (z. B. „KI-Feedback zu Aufgabe 2 anfordern?“); er nennt den
   KI-Dienst (Betreiber und Sitz) und, falls eingerichtet, die Reserve-KI, sagt, welche Antworten gesendet werden, wie oft es
   KI-Feedback gibt, und dass die Antwort beim ersten KI-Feedback als erste Fassung gespeichert wird. Weitere Prüfungen derselben
   Aufgabe gehen ohne Dialog. Ist die KI ausgelastet (viele Anfragen in derselben Minute), wartet die Seite mit Countdown und
   wiederholt die Anfrage automatisch – bis zu fünf Versuche in etwa vier Minuten, jeweils mit dem aktuellen Text; währenddessen
   darf weitergeschrieben werden, „Nicht länger warten“ bricht ab (bei einer Anfrage zu einer Aufgabe stehen Meldung, Countdown
   und „Nicht länger warten“ an dieser Aufgabe). Ein Abbruch per „Nicht länger warten“ zählt als ein Fehlversuch, ein
   erschöpfter Zyklus als zwei (ab dem zweiten nennt die Seite den Grund); ebenso zählt eine Anfrage, die nie zu Ende kam, weil
   der Tab geschlossen wurde oder das Gerät ausging – beim nächsten Öffnen. Eine gescheiterte Anfrage verbraucht keine Prüfung.
   Die Fehlversuche entscheiden den Vermerk bei einer Abgabe ohne KI-Feedback (Schritt 7).
   Nach der ersten Prüfung geht die erste Fassung samt KI-Feedback außerdem verschlüsselt an die Lehrkraft – als
   **„Erstversuch“**. So sehen Sie auch, wer sich ein Feedback geholt, aber nicht abgegeben hat; die spätere Abgabe ersetzt den
   Erstversuch. Nach der ersten Prüfung jeder weiteren Aufgabe ersetzt die Seite den Erstversuch durch einen neuen (weitere
   Prüfungen derselben Aufgabe ändern ihn nicht); er enthält nur die Aufgaben, die schon geprüft sind – die übrigen Antworten
   kommen erst mit der Abgabe. Unter dem Button unten steht klein und ausgegraut, welche Daten dabei wohin gehen (siehe
   [Datenschutz](#datenschutz)).
7. **Überarbeiten und abgeben.** Nach dem Feedback folgt der Hinweis, die Antworten zu überarbeiten: „Grün markierte Punkte
   erfüllt deine Antwort schon. Orange markierte (mit dem Fragezeichen) fehlen noch, bei rot markierten (mit dem Kreuz) steht
   in deiner Antwort noch etwas Falsches. Ergänze und verbessere deine Antwort und lass sie danach erneut prüfen. …“ Nach einer Rückfrage wird die Abgabe im Browser verschlüsselt und gesendet: erste Fassung
   (vom ersten KI-Feedback), überarbeitete Fassung und alle KI-Prüfungen samt ausführlicheren Hinweisen (bei Aufgaben ohne
   eigenes Feedback ist die erste Fassung die abgegebene). Der Dialog sagt: „An die KI wird dabei nichts gesendet.“ und „Nach
   der Abgabe kannst du deine Lösungen herunterladen.“ **Das KI-Feedback ist freiwillig:** „Abgeben“ geht jederzeit (nur ein
   Blatt mit lauter leeren Antworten lässt sich nicht abgeben; leere einzelne Aufgaben nennt der Dialog). Abschluss-Text und
   alle Feedback-Dialoge sagen: „Das KI-Feedback ist freiwillig – du kannst auch ohne KI-Feedback abgeben, ohne dass dir
   daraus ein Nachteil entsteht.“ Der Abgabe-Dialog ohne KI-Feedback sagt es ebenfalls – wörtlich, wenn keine Anfrage
   lief, sonst „… ohne dass dir daraus ein Nachteil entsteht“; läuft gerade eine Anfrage, sagt er stattdessen, dass sie
   abgebrochen wird. Wer ohne KI-Feedback abgibt, bestätigt das in einem eigenen Dialog („Ohne KI-Feedback
   abgeben?“); hat sie bzw. er nie eine Anfrage gestellt, gehen die Antworten an keine KI. Ohne Feedback gibt es keinen
   Erstversuch, und Sie sehen in den Abgaben nur eine Fassung mit dem neutralen Hinweis „Ohne KI-Feedback zum Überarbeiten
   abgegeben.“ (Gab es Feedback zu einzelnen Aufgaben, entfällt der Hinweis; nur bei den Aufgaben ohne eigenes Feedback sehen
   Sie eine Fassung.) War das KI-Feedback nicht möglich – keine KI eingerichtet, Anbieter ausgefallen, ein
   Versuch gescheitert, eine laufende Anfrage mit der Abgabe abgebrochen oder nie zu Ende gekommen (Tab geschlossen) –,
   steht dort „Ohne KI-Feedback zum Überarbeiten abgegeben – das KI-Feedback war nicht möglich (Grund).“ Was eine abgebrochene Anfrage
   schon gesendet hatte, hat der KI-Dienst erhalten; der Dialog sagt das. Bis zur Abgabe lässt sich das Feedback
   jederzeit anfordern; kommt es (auch zu einer einzelnen Aufgabe) an, während der Abgabe-Dialog offen ist, wird nicht
   abgegeben, sondern erst das Feedback gezeigt (nach dem Schließen des Dialogs springt der Fokus zum Hinweis zum
   Überarbeiten). Läuft beim Abgeben noch eine Anfrage, bricht die Abgabe sie ab. Solange
   die bestätigte Abgabe gesendet wird, lassen sich weder KI-Feedback anfordern noch der Zwischenstand abbrechen – die
   Abgabe käme ja trotzdem an. **Nach der Abgabe geht nichts mehr an eine KI.** War die Abgabe technisch erfolgreich, erscheint die
   Bestätigung **„Abgabe erfolgreich“ mit einem großen grünen Haken** und dem Zeitpunkt; ist eine Löschfrist
   festgelegt, steht darunter, an welchem Tag die Abgabe bei Ihnen automatisch gelöscht wird („… oder kurz danach“,
   mit dem Rat, die Lösungen herunterzuladen). Bei Partner- und Gruppenarbeit steht danach rot und fett, wie die anderen an die Lösungen kommen: live
   **„Die anderen Mitglieder deiner Gruppe können die Lösungen selbst herunterladen: Sie öffnen die Gruppenarbeit mit dem
   Code des Feibeitsblattes, dem Zugangswort „…“ und dem Zahlencode ….“**, ohne Live-Verbindung **„Schicke die
   Lösungen nach dem Herunterladen auch an die anderen Mitglieder deiner Gruppe!“** (dann hat sie nur das Gerät, auf dem
   abgegeben wurde). Direkt darunter steht der deutlich als Knopf gestaltete Button (mit Download-Symbol) **„Lade dir deine
   Lösungen herunter und speichere sie in deinen Unterlagen zu unserem Unterricht“** und darunter klein und blass: „Es ist
   möglich, dass du mit diesen Aufgaben für die Klausur / Klassenarbeit relevante Inhalte erlernt hast.“
   **Lösungen nach der Abgabe:** Gleich nach der Abgabe holt die Bestätigungsseite vom Server Ihre Lösungen –
   die bestätigte Checkliste, den bestätigten Lösungsteil (Musterlösungen, Informationen zur Sachlage, Fachbegriffe) und die
   Lösungen von Lückentexten und Weltkarten-Zuordnungen; solange steht dort „Deine Lösungen werden vorbereitet …“. Der Server
   gibt sie nur zur eigenen, gerade angekommenen Abgabe heraus (dieselbe Kennung der Bearbeitung und derselbe Eingangszeitpunkt,
   höchstens 15 Minuten danach), ohne KI und ohne Zählung. Wer so Musterlösungen oder Lösungen bekommen hat, kann dieselbe
   Bearbeitung nicht mehr verbessert neu abgeben („Diese Abgabe ist schon abgeschlossen und lässt sich nicht mehr ändern.“). Der Download-Button ist sofort frei;
   ein Klick wartet höchstens 20 Sekunden auf die Lösungen. Ließen sie sich nicht laden (Netz, mehr als 15 Minuten nach der
   Abgabe), sagt die Seite „Die Musterlösungen deiner Lehrkraft ließen sich diesmal nicht laden – die PDF-Datei enthält deine
   Antworten und das Material.“
   **Die Lösungs-PDF** (`Feibeitsblatt-Loesungen-<Code>-<Datum>.pdf`, mehrere Seiten) erklärt oben ihren Aufbau und enthält
   je Aufgabe die Infokästen davor, **„Aufgabe n“ fett**, die Aufgabenstellung in normaler Schrift, die abgegebene Antwort **grau hinterlegt**
   (Foto bzw. Zeichnung als Bild), einen **blauen Kasten** „Checkliste deiner Lehrkraft – das sollte eine gute Antwort
   enthalten:“ (nicht bei Lückentext und Weltkarte; bei der Argumentationswippe die drei festen Punkte und die eigenen der
   Lehrkraft) und einen **grünen Kasten** „Musterlösung – so hätte eine Antwort aussehen
   können:“ (beim Lückentext der Text mit den Lösungswörtern, bei der Weltkarte „Bezeichnung → Land“, bei der
   Argumentationswippe keiner – die Antwort ist dort das Bild der Wippe). Danach folgen
   „Informationen zur Sachlage“, ein **oranger Kasten** „Fachbegriffe“, bei einem Escape-Room-Finale der Überblick aus dem Raum
   und zuletzt der **„Anhang: Material zu den Aufgaben“** – das Material als Text mit anklickbaren Links, die Links der
   YouTube-Videos, die Bilder und jede Seite der angehängten PDF-Dateien. Die erste Fassung und die Tippzeiten stehen nie darin,
   ein Geburtstag auch nicht. Stammen Checkliste oder Lösungsteil aus einem Vorschlag der KI, sagt die erste Seite das sichtbar
   („Checkliste, Musterlösungen, Informationen zur Sachlage und Fachbegriffe hat deine Lehrkraft aus einem Vorschlag einer KI
   erstellt und geprüft.“; siehe [Sicherheit](#sicherheit), KI-Kennzeichnung). Haben Sie keinen Lösungsteil bestätigt, fehlen
   Musterlösungen, Sachlage und Fachbegriffe; ohne bestätigte Checkliste fehlt der blaue Kasten. Die Datei entsteht im Browser.
   Der Zwischenstand auf dem Gerät wird nach der Abgabe gelöscht, ebenso ein online gesicherter Zwischenstand dieser
   Bearbeitung (sein Zwischenstand-Code lädt danach nichts mehr); die
   Lösungen bleiben nur bis „Neues Feibeitsblatt öffnen“ für den Download im Arbeitsspeicher. Nach der Abgabe hält die Seite
   keine Tippzeiten mehr im Arbeitsspeicher.

> **Wichtig:** Das KI-Feedback ist freiwillig. Die Handreichung „Künstliche Intelligenz (KI) in Schule und
> Unterricht“ des Hessischen Kultusministeriums (Juli 2023) sagt auf S. 10 allgemein, der Einsatz KI-gestützter
> Anwendungen könne für Lehrkräfte sowie Schülerinnen und Schüler „derzeit nur auf freiwilliger Basis erfolgen“. Auf
> S. 17 – dort im Zusammenhang mit volljährigen Schüler:innen, die einen eigenen KI-Zugang nutzen – verlangt sie,
> darauf zu achten, „dass Schülerinnen und Schülern, die keine KI-Anwendung nutzen, hierdurch kein Nachteil
> entsteht“. Sinngemäß auf das KI-Feedback übertragen heißt das: **Bitte werten Sie eine Abgabe ohne KI-Feedback nicht
> anders** und geben Sie bei Bedarf selbst eine Rückmeldung – die Oberfläche verspricht den Schüler:innen, dass ihnen
> daraus kein Nachteil entsteht, einlösen können das nur Sie. Die Lösungs-PDF bekommen alle, auch ohne KI-Feedback. Richten Sie die
> [KI-Einstellungen](#schritt-8-ki-feedback-einrichten) trotzdem ein, **bestätigen Sie die Checkliste** (ohne sie gibt es zu
> Text- und Tabellenaufgaben kein KI-Feedback) und testen Sie das Blatt einmal selbst, bevor Sie
> den Code an die Klasse geben. Ist das KI-Feedback nicht eingerichtet, ist das Tageskontingent von Workers AI
> aufgebraucht oder schlägt es zweimal hintereinander fehl (Kontingent erschöpft, Anbieter gestört), sehen die
> Schüler:innen einen Hinweis mit dem Grund. Ohne eingerichtete KI sieht die Seite beim Klick auf „KI um ein Feedback
> bitten“ (oder „KI-Feedback nur zu dieser Aufgabe“) erst nach, ob Sie sie inzwischen eingerichtet haben – sonst wird nichts
> gesendet. Hat keine Aufgabe KI-Feedback (keine bestätigte Checkliste zu einer Text- oder Tabellenaufgabe, kein Lückentext),
> gibt es keinen Feedback-Button und gar keine KI.

**Einfügen ist erlaubt** (Wunsch der Lehrkraft vom 02.12.2026; vorher gesperrt). Als eingefügt markiert die Seite für Sie
Text, der per Tastenkürzel, Kontextmenü oder Ziehen mit der Maus hineinkommt, und größere Stücke aus der Zwischenablage
einer Handy- oder Tablet-Tastatur; einen im Feld verschobenen eigenen Abschnitt nicht. Grenzen: Kurze Stücke von wenigen
Wörtern aus der Tastatur-Zwischenablage lassen sich technisch nicht von Wortvorschlägen unterscheiden – sie erscheinen
nur rot, nicht als eingefügt. Das Markieren gehört zur Tippzeit-Messung (Entscheidung des Betreibers): nach einem
Widerspruch, bei Partner- und Gruppenarbeit und in Lückentexten wird nichts markiert, und nach einem Neuladen der Seite
gilt auch eingefügter Text als „ohne Messung“ (der Zwischenstand speichert keine Tippzeiten). Wer technisch versiert ist,
kann die Messung verändern. Die Markierung ersetzt keine Aufsicht.

**Auf Papier mit Checkliste.** Bekommen die Schüler:innen das Feibeitsblatt ausgedruckt (siehe „Analoges
Arbeitsblatt“ unten), führt der QR-Code am Ende zu einer Seite mit der Checkliste der Lehrkraft (Adresse mit
`#checkliste=` und dem Code) – derselben, mit der die KI bei der digitalen Bearbeitung die Antworten abgleicht und die in
der Lösungs-PDF steht. Dort haken sie je Aufgabe ab, was ihre Antwort schon erfüllt („2 von 4 abgehakt“). Die
Häkchen bleiben nur auf dem Gerät und werden nicht gesendet; „Alle Häkchen entfernen“ setzt die Liste zurück, und
nach 7 Tagen ohne Änderung löscht die Seite sie beim nächsten Aufruf. Ändert die Lehrkraft die Punkte, beginnt die
Liste leer. „Feibeitsblatt digital öffnen“ führt zur Startseite mit eingetragenem Code. Zu einem YouTube-Video steht auf
dem Papier ein eigener QR-Code mit der ausgeschriebenen Adresse; er führt direkt zu YouTube – am Platzhalter mit dem
Datenschutzhinweis vorbei, deshalb beschreibt die Seite „Impressum & Datenschutz“ das eigens.

**Als Finale eines Escape-Rooms.** Ein Feibeitsblatt kann der Endgegner eines Escape-Rooms der Reihe sein (siehe
[Lehrkraft, Schritt 8](#so-arbeiten-sie-als-lehrkraft)). Die Schüler:innen kommen dann nicht über den Code, sondern über den
**Arena-Tunnel** am Ende des Escape-Rooms: Er öffnet das Feibeitsblatt im selben Tab und übergibt im Link (hinter
`#escape=`) einen Datensatz mit vollem Namen, Geburtsdatum, Klasse, Bestätigungscode und den Ergebnissen aus dem
Escape-Room (je Station Versuche und Fehler im ersten Versuch, Lösungserläuterungen, genutzte Zwischenstand-Dateien des
Escape-Rooms). Die Seite liest ihn als Erstes (schon im Kopf der Seite, bevor sie aufgebaut ist), entfernt ihn sofort aus
der Adresszeile und hält ihn bis zum Schreibbereich nur im Arbeitsspeicher; im Verlauf des Browsers bleibt der Link aber in
der Regel stehen (der Datenschutzhinweis sagt das). Denselben Datensatz enthält die **Überblick-PDF** des Escape-Rooms: Wer später weitermachen will
oder das Gerät wechselt, lädt sie auf der Startseite unter „Zwischenstand-PDF hochladen“ hoch. Danach gibt es nur
Einzelarbeit (die Frage nach der Arbeitsform entfällt): Der Angaben-Bildschirm ist vorausgefüllt – Kürzel aus den ersten
drei bzw. zwei Buchstaben der Namen, Geburtstag ohne Jahr, Klasse – mit dem Hinweis „Du kommst aus dem Escape-Room „…“ –
deine Angaben sind schon eingetragen.“ (fehlt etwas, nennt er die Lücke); „← zur Startseite“ verwirft die Daten wieder. Liegt
auf dem Gerät schon ein Zwischenstand derselben Person, geht es direkt dort weiter (bringt sie andere Daten aus dem
Escape-Room mit als die gespeicherten, gelten die neuen, und die Seite sagt das über den Aufgaben). Zwischenstand und Zwischenstand-PDF
tragen den Datensatz mit, damit **eine** Datei – oder der Zwischenstand-Code eines online gesicherten Stands – zum Fortsetzen genügt. Den Code eines solchen Blattes auf der Startseite
einzutippen führt nicht weiter – die Seite verweist auf den Arena-Tunnel und die Überblick-PDF. Ist das Finale noch nicht
freigeschaltet (im Escape-Room steht noch kein Code), gehört der Datensatz zu einem anderen Escape-Room oder gibt es das
Blatt nicht mehr, sagt die Startseite das; bricht nur die Verbindung ab, holt „Erneut versuchen“ das Blatt nach. Nach der
Abgabe lädt der Button „Lade dir deine Lösungen und deinen Escape-Room-Überblick herunter …“ eine **Abschluss-PDF**
herunter (`Escape-Room-<Raum>-Abschluss-<Datum>.pdf`, nur zum Speichern): die Lösungs-PDF wie sonst (Antworten, Checkliste,
Musterlösungen, Sachlage, Fachbegriffe), darin vor dem Anhang der Überblick
aus dem Escape-Room mit Name, Geburtsdatum, Klasse, Bestätigungscode, den Ergebnissen je Station, den
Lösungserläuterungen („Genaue Daten: …“ etwas kleiner) und den genutzten Zwischenstand-Dateien – nie Tippzeiten.
Scheitert die Abgabe aus technischen Gründen (Netz, Server), bietet die Seite zusätzlich „Abschluss-PDF für die E-Mail
herunterladen“ an: eine Abschluss-PDF mit dem Vermerk „Noch nicht abgegeben …“ – ohne Lösungen (die gibt es erst nach der
Abgabe), dafür mit der letzten KI-Prüfung je Aufgabe –, die die Schülerin bzw. der Schüler – nur wenn
ein neuer Versuch nicht klappt – per E-Mail an die Adresse aus `window.FEIBEITSBLATT_OPERATOR` schicken kann. Lehnt der
Server die Abgabe als fehlerhaft ab, erscheint dieser Weg nicht. Kommen gerade zu viele Abgaben aus demselben Netz, erscheint
er erst, wenn ein neuer Versuch nach der genannten Wartezeit wieder scheitert; ist das Blatt voll (400 Abgaben bzw. 40 MB),
erst beim nächsten Fehlschlag – zuerst sollen sich die Schüler:innen an Sie wenden (Sie können Einträge löschen).

### Partner- und Gruppenarbeit live

Auf Wunsch des Betreibers (24.11.2026) arbeiten Gruppen **live zusammen** – an einem oder an mehreren Geräten
(z. B. jede Person an ihrem iPad):

1. **Gruppensprecherin / Gruppensprecher:** wählt „Partner- / Gruppenarbeit“ → „Ich bin Gruppensprecherin /
   Gruppensprecher“, trägt die Namenskürzel aller Gruppenmitglieder und die Klasse ein und klickt „Weiter“. Die Seite
   richtet den Zugang ein und zeigt groß ein zufälliges **Zugangswort** (ein einfaches Wort wie „birke“) und einen
   fünfstelligen **Zahlencode** – beides zusammen gibt es je Feibeitsblatt nur einmal. Mit „Zum Feibeitsblatt“ öffnet
   sich der Schreibbereich.
2. **Dazuschalten:** Die anderen öffnen Feibeitsblatt, geben den Code des Feibeitsblattes ein, wählen „Partner- /
   Gruppenarbeit“ → „Ich schalte mich dazu“ und geben Zugangswort und Zahlencode ein (Groß- und Kleinschreibung sind
   egal) → „Zum Feibeitsblatt“. Eigene Angaben machen sie nicht. **Die Gruppensprecherin bzw. der Gruppensprecher muss
   dafür nicht online sein:** Der gemeinsame Stand liegt verschlüsselt auf dem Server, nicht auf ihrem bzw. seinem Gerät.
   Wer Code, Zugangswort und Zahlencode kennt, sieht den gespeicherten Stand und bearbeitet ihn live mit den anderen
   weiter – auch wenn das Gerät, das die Gruppenarbeit begonnen hat, längst geschlossen ist (Browser-Test 2d).
3. **Gemeinsam schreiben:** Zugangswort und Zahlencode stehen immer oben in der Kopfzeile (so kann sich jederzeit noch
   jemand dazuschalten), daneben „Live verbunden · n Geräte“. **In einer Aufgabe schreibt immer nur ein Gerät:** Wer zu
   tippen beginnt, hält die Aufgabe; die anderen sehen den Text mitwachsen und darunter „Hier schreibt gerade jemand aus
   eurer Gruppe – du siehst den Text mitwachsen.“ Einige Sekunden nach der letzten Eingabe (oder beim Verlassen des
   Feldes) ist die Aufgabe wieder frei. In verschiedenen Aufgaben können alle gleichzeitig schreiben; eine Tabelle zählt
   als ein Feld, Fotos und Weltkarten-Zuordnungen erscheinen sofort bei allen. Der Stand wird laufend gespeichert („Live
   gespeichert“) – einen Zwischenstand auf dem Gerät oder einen Zwischenstand-Code gibt es dabei nicht; „Stand als
   PDF-Datei sichern“ lädt den lesbaren Stand mit Zugangswort und Zahlencode (rot ganz oben) herunter.
4. **Verbindung weg** (iPad schläft ein, WLAN wechselt): Die Seite verbindet sich von selbst neu („Verbindung
   unterbrochen – wird wiederhergestellt …“); solange sind Felder und Knöpfe gesperrt. Eine noch nicht gespeicherte
   Eingabe wird danach nachgereicht – außer jemand anderes hat dieselbe Aufgabe inzwischen geändert (dann gilt dessen
   Stand, und die Seite sagt es).
5. **KI-Prüfungen gelten für die ganze Gruppe, abgeben kann sie nur einmal** – egal, auf welchem Gerät: Zu jeder Aufgabe
   gibt es für die Gruppe zusammen bis zu fünf Prüfungen (beim Lückentext drei). Vor dem gewohnten Dialog erscheint deshalb
   immer zuerst das Fenster **„Erst die Gruppe fragen“** („Alle sind einverstanden“ / „Noch nicht“). Prüfungen und
   ausführlichere Hinweise erscheinen danach auf allen Geräten; prüft gerade ein anderes Gerät dieselbe Aufgabe, lehnt der
   Raum ab, und nichts geht an die KI.
6. **Nach der Abgabe** sieht das abgebende Gerät die gewohnte Bestätigung; es holt die Lösungen und legt sie verschlüsselt
   im gemeinsamen Stand ab. Alle anderen Geräte – und wer die Gruppenarbeit später mit Code, Zugangswort und Zahlencode wieder
   öffnet – sehen **„Diese Gruppenarbeit wurde abgegeben“**; bearbeiten lässt sich nichts mehr. Darunter steht fett **„Lade dir
   die Lösungen eurer Gruppe herunter und speichere sie in deinen Unterlagen zu unserem Unterricht.“** und direkt darunter der
   Knopf „Abgegebene Lösungen als PDF-Datei herunterladen“ (dieselbe Lösungs-PDF; solange die Lösungen noch geholt werden,
   steht dort „Die Lösungen werden gerade vorbereitet …“).
   Haben Sie die Abgabe gelöscht oder ist die Löschfrist abgelaufen, bleibt nur der Hinweis – der Knopf
   verschwindet.
7. **Wieder öffnen:** Auf dem Gerät bietet die Startseite „Weiterarbeiten an eurer Gruppenarbeit …?“ an (gemerkt werden
   dort nur Zugangswort und Zahlencode, höchstens 7 Tage); auf jedem anderen Gerät geht es über „Ich schalte mich dazu“.
   „Gruppenarbeit verlassen“ trennt nur dieses Gerät – der gemeinsame Stand bleibt.

**Lässt sich die Live-Verbindung nicht einrichten** (Server nicht erreichbar, Tagesgrenze des kostenlosen Tarifs,
WebSocket im Schulnetz gesperrt), sagt die Seite das und bietet „Erneut versuchen“ und **„Ohne Live-Verbindung an diesem
Gerät arbeiten“** an: Dann arbeitet die Gruppe wie früher gemeinsam an einem Gerät (Zwischenstand auf diesem Gerät,
Zwischenstand-Code und Zwischenstand-PDF wie bei der Einzelarbeit).

**Keine Tippzeit-Messung bei Gruppen:** Bei Partner- und Gruppenarbeit misst die Seite nie Tippzeiten (auch nicht ohne
Live-Verbindung) – mehrere schreiben am selben Text. In Ihrer Übersicht steht dann „Tippzeiten: ohne Messung
(Live-Gruppenarbeit).“ bzw. „… (Partner- oder Gruppenarbeit).“

**Wichtig für den Unterricht:** Wer den Code des Feibeitsblattes, das Zugangswort und den Zahlencode kennt, kann den Stand
der Gruppe lesen und ändern – sagen Sie den Gruppen, dass sie beides nur untereinander weitergeben. Für die Lehrkraft gibt
es keinen eigenen Zugang zum laufenden Stand (er ist mit dem Zugangswort der Gruppe verschlüsselt); Sie sehen wie sonst
Erstversuch und Abgabe. Technik, Grenzen und Datenschutz: [Kapazität und Grenzen](#kapazität-und-grenzen) und
[Live-Gruppenarbeit](#live-gruppenarbeit).

## So arbeiten Sie als Lehrkraft

1. **Lehrkräfte-Zugang öffnen.** Auf der Startseite statt eines Codes `1104` eingeben und „Weiter“ klicken.
2. **Passwort.** Beim allerersten Mal legen Sie Ihr Passwort fest (mindestens 10 Zeichen, siehe
   [Schritt 7](#schritt-7-sofort-das-passwort-festlegen)). Danach melden Sie sich jedes Mal mit diesem Passwort an.
   Die Anmeldung gilt nur, solange die Seite geöffnet ist; nach dem Neuladen oder nach 20 Minuten ohne Eingabe
   melden Sie sich erneut an. An gemeinsam genutzten Rechnern bitte „Abmelden“ klicken.
3. **Neues Feibeitsblatt erstellen.** Oben in der Lehrkräfte-Übersicht. Sie tragen einen Titel ein (leer bleibt
   „Feibeitsblatt vom TT.MM.JJJJ“), wählen die **Jahrgangsstufe der Lerngruppe** (Pflichtfeld, 1 bis 13; nach Hessen G9:
   11 = Einführungsphase, 12 = Q1/Q2, 13 = Q3/Q4 – die KI schreibt Checkliste, Musterlösungen, Informationen zur Sachlage,
   Fachbegriffe und ihre Hinweise an die Schüler:innen in einer Sprache, die zu diesem Alter passt) und bauen darunter das
   Feibeitsblatt auf. **Der Editor zeigt das Blatt so, wie es Ihre Schüler:innen sehen** (Wunsch der Lehrkraft vom 06.12.2026):
   Titel, je Aufgabe die Aufgabenstellung, Material, Videos (als Platzhalter – geladen wird im Editor nichts von YouTube),
   PDF-Dateien, Bilder und das Antwortfeld (Textfeld, Tabelle samt Vorgaben, Weltkarte mit den Karten, Foto oder Zeichnung,
   Lückentext mit den Bausteinen) sowie die Infokästen. Neben jedem Element steht ein **Stift**: Ein Klick öffnet die
   Eingabefelder an Ort und Stelle, „Fertig“ zeigt das Element wieder so, wie es die Schüler:innen sehen. Unter „Ergänzen“
   fügen Sie einer Aufgabe Material, Bilder, PDF-Dateien und YouTube-Videos hinzu. Was nur Sie sehen, ist gestrichelt
   umrandet: die **Vorschläge für die Checkliste** unter jeder Aufgabe (bis zum 02.12.2026 hieß das Feld „Auftrag an die KI“).
   Bei einem neuen Blatt sind Titel, Aufgabenstellung und Vorschläge gleich zum Eintragen offen; bei „Als Vorlage verwenden“
   und beim Laden aus einer PDF-Datei steht alles als Ansicht da. Fehlt beim Klick auf „Code generieren“ etwas, öffnet sich das
   betroffene Element mit der Meldung. Jahrgangsstufe und Escape-Room stehen oben unter „Einstellungen“ – sie erscheinen nicht
   auf dem Blatt.
   **In die Vorschläge** schreiben Sie, was eine gute Antwort enthalten soll – am besten eine Zeile je Punkt: welche Inhalte,
   Begriffe, Beispiele oder Argumente vorkommen sollen. Daraus schreibt **Claude** nach „Code generieren“ eine **konkrete
   Checkliste** (Schritt 4): Es übernimmt alle Ihre Vorschläge, macht jeden prüfbar und konkret – mit den erwarteten Inhalten,
   z. B. „Du nennst den Anstieg der Mieten als Folge.“ statt „Du nennst zwei Folgen.“ – und ergänzt, was für eine gute Antwort
   fehlt; dazu schreibt es die Musterlösungen. Beim KI-Feedback gleicht eine KI die Antworten nur mit der **bestätigten
   Checkliste** ab – je Punkt erfüllt (grün), fehlt noch (orange) oder angesprochen, aber falsch (rot); Ihre Vorschläge helfen ihr
   dabei als Erwartung. Eigene
   Worte, Umschreibungen und andere passende Beispiele zählen genauso wie Ihre Formulierung. Auf Wunsch erklärt die KI nach
   jeder Prüfung in höchstens fünf Sätzen, wie die Einfärbung zustande kommt und was noch fehlt; die richtige Lösung – auch
   einzelne Begriffe oder Zahlen daraus – verrät sie dabei nicht, außer Sie erlauben es in Ihren Vorschlägen ausdrücklich
   (siehe [KI-Anbieter, „Was die KI tut“](#ki-anbieter)). Noten oder Punkte vergibt sie nie. Sie sieht nur Texte
   (Aufgabenstellung, Material, Ihre Vorschläge, die Checkliste und die Antwort, dazu als Zusammenhang die Infokästen des
   Blattes), keine Bilder, Videos, PDF-Dateien oder Inhalte verlinkter Seiten.
   Ihre Vorschläge selbst sehen die Schüler:innen nicht, die Checkliste daraus aber schon (beim KI-Feedback und in der
   Lösungs-PDF) – schreiben Sie deshalb nichts hinein, was geheim bleiben muss (z. B. für eine Klassenarbeit). Ohne Vorschläge
   leitet Claude die Checkliste aus Aufgabenstellung und Material ab. Beispiel zur Aufgabe „Erkläre, wozu Pflanzen Licht
   brauchen.“ (je eine Zeile):

   > Licht liefert die Energie für die Fotosynthese
   > Die Pflanze stellt damit Zucker her
   > Der Begriff „Fotosynthese“ fällt

   Bei Blättern, die vor dem 03.12.2026 angelegt wurden, steht in diesem Feld noch Ihr früherer Auftrag an die KI; er gilt
   genauso als Vorschlag für die Checkliste.

   Hier dürfen Sie Text einfügen. Aufgaben lassen sich hinzufügen („+ Aufgabe hinzufügen“), mit ↑/↓ verschieben und mit ✕ entfernen (1 bis 30 Aufgaben). **KI-Feedback
   gibt es zu Text- und Tabellenaufgaben nur mit bestätigter Checkliste** (Entscheidung der Lehrkraft vom 02.12.2026: „Kein KI-Feedback
   bis zur Bestätigung“), zu Lückentexten immer, zu Weltkarten-Zuordnungen und Fotos nie; ob Vorschläge eingetragen sind,
   entscheidet darüber nicht. Haben mindestens zwei Aufgaben KI-Feedback, steht bei ihnen für die Schüler:innen zusätzlich
   der Button „KI-Feedback nur zu dieser Aufgabe“ (siehe [So arbeiten Schüler:innen, Schritt 6](#so-arbeiten-schülerinnen)) –
   je Aufgabe gibt es bis zu fünf Prüfungen (beim Lückentext drei), egal über welchen Button.
   **Aufgabenstellung formatieren:** Die Aufgabenstellung formatieren Sie genau wie das Material (siehe unten): Knöpfe
   **F**, **K**, **U** bzw. Strg+B, Strg+I, Strg+U für fett, kursiv und unterstrichen, „Link“ für Links (nur `http://`
   und `https://`); eingefügter Text aus Word oder dem Browser behält Hervorhebungen und Links. Die Schüler:innen sehen
   die Formatierung, Links öffnen sich bei ihnen in einem neuen Tab. Weil Aufgabenstellungen fett erscheinen, steht der
   übrige Text einer Aufgabenstellung mit fett gesetzten Stellen normal da – sonst fiele die Hervorhebung nicht auf.
   An die KI geht nur der reine Text (ohne Link-Adressen); auch die PDF-Dateien (Lösungen der Schüler:innen, sichtbarer
   Teil der Sicherung) zeigen den reinen Text. Höchstens 4000 Zeichen und 60 Links je Aufgabenstellung.
   **Material:** Unter jeder Aufgabenstellung gibt es das Feld „Material“ für einen Text, den die Schüler:innen zur
   Aufgabe sehen – etwa einen Auszug, ein Zitat, Arbeitshinweise oder Links. Mit den Knöpfen **F**, **K**, **U**
   (oder Strg+B, Strg+I, Strg+U) formatieren Sie markierten Text fett, kursiv oder unterstrichen; „Link“ verlinkt
   den markierten Text (oder fügt einen neuen Link mit Linktext ein), nur Adressen mit `http://` oder `https://`
   (eine Adresse ohne Angabe wie `www.beispiel.de` wird mit `https://` ergänzt).
   Eingefügter Text aus Word oder dem Browser behält diese Hervorhebungen und Links, alles andere (Farben,
   Schriften, Bilder) wird entfernt. Das Material sehen Schüler:innen unter der Aufgabenstellung; Links öffnen
   sich bei ihnen immer in einem neuen Tab. Der reine Text des Materials (ohne Links) geht beim KI-Feedback und bei den
   Vorschlägen für Checkliste und Lösungsteil als Kontext mit an die KI (höchstens 4000 Zeichen je Aufgabe). Höchstens 8000 Zeichen je Aufgabe.
   **Bilder:** Unter jeder Aufgabenstellung lassen sich mit „+ Bild hinzufügen“ bis zu fünf Bilder hochladen
   (JPG, PNG oder WebP, auch mehrere auf einmal; HEIC-Fotos vom iPhone vorher als JPG sichern). Der Browser
   verkleinert jedes Bild vor dem Hochladen auf höchstens 1600 Pixel Kantenlänge und höchstens 500 KB. Zu jedem
   Bild wählen Sie die Anzeige: „Miniatur rechts (Klick vergrößert)“ – die Miniatur steht rechts neben
   Aufgabenstellung und Antwortfeld – oder „Groß zwischen Aufgabe und Antwortfeld“. Dazu können Sie eine kurze
   Bildbeschreibung eintragen (bis 200 Zeichen); sie wird Schüler:innen vorgelesen, die das Bild nicht sehen können,
   und steht unter dem vergrößerten Bild. Alle Bilder eines Blattes dürfen zusammen höchstens 12 MB haben; die Seite
   prüft das vor dem Anlegen. Die Bilder sehen alle, die den Code kennen; sie sind nicht
   verschlüsselt und gehen nicht an die KI – laden Sie deshalb keine Bilder mit personenbezogenen Daten hoch.
   **PDF-Dateien:** Mit „+ PDF-Datei hinzufügen“ laden Sie zu jeder Aufgabe bis zu drei PDF-Dateien als Material
   hoch (je höchstens 6 MB, alle PDF-Dateien eines Blattes zusammen höchstens 20 MB; die Seite prüft beides vor dem
   Anlegen). Andere Dateiformate nimmt die Seite nicht an. Schüler:innen sehen die Dateien unter der
   Aufgabenstellung als „Material als PDF-Datei“; ein Klick öffnet die Datei in einem neuen Tab, das Feibeitsblatt
   bleibt dabei offen und bearbeitbar, das Download-Symbol daneben speichert sie (Zeichen wie `/`, `:` oder `?` im Dateinamen werden durch `-` ersetzt). Wie Bilder sind die PDF-Dateien für
   alle abrufbar, die den Code kennen, nicht verschlüsselt und gehen nie an die KI – laden Sie keine Dateien mit
   personenbezogenen Daten hoch.
   **YouTube-Videos:** Unter dem Material jeder Aufgabe öffnet **„YouTube-Video im Feibeitsblatt einbetten“** einen Dialog
   für den Link des Videos (von youtube.com, youtu.be oder m.youtube.com, auch Shorts und Live, oder den Einbettungscode
   von YouTube aus „Teilen“ → „Einbetten“) und auf Wunsch einen Titel (bis 120 Zeichen). Eine Startzeit im Link (`t=90`,
   `t=1m30s`, `start=90`) wird übernommen; Playlists lassen sich nicht einbetten. Gespeichert werden nur die Kennung des
   Videos, die Startzeit und Ihr Titel – nie der eingegebene Link (Zusätze wie `si=` oder `list=` fallen weg). Den Titel
   holt die Seite nicht selbst bei YouTube ab (sonst ginge schon beim Anlegen eine Anfrage an Google); ohne Titel sehen die
   Schüler:innen „Video 1 zu Aufgabe 2“. Bis zu drei Videos je Aufgabe; die Liste unter dem Material zeigt Titel und Link
   (zum Prüfen in einem neuen Tab), ✕ entfernt ein Video. Das Video muss öffentlich oder „nicht gelistet“ sein und das
   Einbetten erlauben – sonst zeigt der Player bei den Schüler:innen eine Fehlermeldung von YouTube („Video in neuem Tab
   öffnen“ geht dann trotzdem). Die Schüler:innen sehen zuerst nur einen Platzhalter mit einem Satz zum Datenschutz und laden
   ein Video mit einem eigenen Klick; dieser Klick ist ihre Einwilligung, und sie ist freiwillig. **Stellen Sie die Aufgabe
   deshalb so, dass sie sich auch ohne das Video lösen lässt** (z. B. das Wichtigste zusätzlich im Material). Der
   Datenschutzhinweis eines solchen Blattes nennt YouTube (Google) von selbst. Videos gehen nie an die KI – sie kennt also
   weder den Link noch den Inhalt eines Videos. Auf dem analogen Arbeitsblatt steht je Video ein QR-Code (Schritt 7).
   **Infokästen:** Mit **„+ Infokasten hinzufügen“** (unter den Aufgaben) fügen Sie vor und hinter Aufgaben Texte ein, die
   keine Aufgaben sind – etwa eine Einleitung, Hinweise zu einem Teil des Blattes, eine Überleitung oder ein Schlusswort.
   Ein Infokasten hat einen **Titel** (optional, bis 120 Zeichen – die Schüler:innen sehen ihn groß und fett) und einen
   **Text** (optional, bis 4000 Zeichen – kleiner und nicht fett, formatierbar wie das Material: fett, kursiv,
   unterstrichen, Links). Er hat dieselbe Farbe wie die Aufgaben; unter „Hintergrund“ wählen Sie stattdessen eine zarte
   Farbe: **Rot, Orange, Gelb, Grün oder Blau** (die Zeile im Editor zeigt sie gleich). Ein neuer Infokasten kommt ans
   Ende; unter **„Stelle“** wählen Sie, wo er steht („vor Aufgabe 1“ … „nach der letzten Aufgabe“), ↑/↓ verschieben ihn
   auch an Aufgaben vorbei. Leere Infokästen entfallen beim Anlegen; höchstens 20 je Blatt. Titel und reiner Text der
   Infokästen (ohne Link-Adressen und Farben) gehen beim KI-Feedback, bei den ausführlicheren Hinweisen und bei den
   Vorschlägen für Checkliste und Lösungsteil als Zusammenhang mit an die KI – schreiben Sie deshalb nichts hinein, was geheim bleiben muss. Die
   Infokästen stehen auch in den Blattdetails, bei „Als Vorlage verwenden“, in der Sicherung als PDF-Datei, auf dem
   analogen Arbeitsblatt und in den PDF-Dateien der Schüler:innen (Lösungs-PDF, Zwischenstand-PDF) – jeweils als farbige
   Fläche an ihrer Stelle.
   **Antwortart:** Mit dem Stift am Antwortfeld wählen Sie unter „Antwortart“ je Aufgabe, wie die Schüler:innen antworten: **Textfeld** (Vorgabe),
   **Tabelle**, **Weltkarten-Zuordnung**, **Foto oder Zeichnung**, **Lückentext** oder **Argumentationswippe** (mit der Urteilsfrage;
   meist legen Sie sie zusammen mit der Bewertungsaufgabe über „+ Argumentationswippe hinzufügen“ an, siehe
   [Argumentationswippe und Bewertung](#argumentationswippe-und-bewertung)). Bei der Tabelle tragen Sie die Spaltenüberschriften ein (eine je Zeile
   oder durch „;“ getrennt, höchstens 8 mit je 60 Zeichen) und die Zahl der vorgegebenen Zeilen (1 bis 30); eine
   Vorschau zeigt den Tabellenkopf. Darunter können Sie in einem Raster **Vorgaben** eintragen (optional, je Zelle
   höchstens 200 Zeichen, zusammen höchstens 3.000): Was dort steht, sehen die Schüler:innen schon in ihrer Tabelle – grau
   hinterlegt und gesperrt –, sie füllen nur die leeren Zellen aus (mindestens eine Zelle muss offen bleiben). Die
   ausgefüllte Tabelle geht wie ein Text an die KI – mit dem Hinweis, welche Spalten sie hat, und mit Vorgaben zusätzlich
   mit dem Hinweis, welche Zellen von Ihnen stammen (die KI beurteilt nur die übrigen) –, das KI-Feedback funktioniert also
   wie beim Textfeld. Auch der Vorschlag der Checkliste nennt der KI die Vorgaben. In den Blattdetails, bei „Als Vorlage
   verwenden“, in der Sicherung als PDF-Datei und auf dem analogen Arbeitsblatt (kursiv in ihren Zellen) sind die Vorgaben
   dabei; in den Abgaben stehen sie grau und kursiv. Bei der Weltkarten-Zuordnung legen Sie bis
   zu 40 Karten an: je Karte eine Bezeichnung (z. B. „Kaffee“), auf Wunsch einen kurzen Hinweis und ein Bild, und ein
   oder mehrere richtige Länder (höchstens 10, eines davon genügt), die Sie über die deutschen Ländernamen suchen; alle
   Weltkarten-Aufgaben eines Blattes zusammen haben höchstens 400 richtige Länder. Karten lassen sich verschieben und
   entfernen; jede Karte braucht eine eigene Bezeichnung und mindestens ein Land, das auf der Weltkarte anklickbar ist.
   Diese Antwortart hat keine Vorschläge für die Checkliste und keine Checkliste und geht nicht an die KI. Die Kartenbilder verkleinert der Browser
   auf höchstens 400 Pixel; sie zählen nicht zu den fünf Bildern je Aufgabe, aber zur Speichergrenze von 12 MB je
   Blatt. Die richtigen Länder gibt der Server den Schüler:innen nie im Klartext, sondern nur als Prüfwerte (SHA-256
   aus Code, Karte und Land) – wer sich auskennt, kann diese mit etwas Aufwand allen Ländern zuordnen; geheim ist die
   Lösung damit also nicht. Nach der Abgabe stehen die richtigen Zuordnungen in der Lösungs-PDF. Bei **Foto oder Zeichnung** nehmen die Schüler:innen ein Foto auf, wählen ein Bild aus (z. B. ihr
   Plakat oder einen Screenshot) oder zeichnen direkt auf einer weißen Fläche (z. B. ein Schaubild; Finger, Stift oder Maus,
   fünf Farben, Radierer); abgegeben wird genau ein Bild. Was darauf zu sehen sein soll, schreiben Sie in die
   Aufgabenstellung – weitere Angaben gibt es nicht. Der Browser verkleinert das Bild (längste Seite 1280 Pixel, je höchstens 200 KB, bei drei Foto-Aufgaben je etwa 133 KB)
   und gibt es nur verschlüsselt mit der Abgabe an Sie; höchstens drei Foto-Aufgaben je Blatt, weil alle Fotos in den
   einen verschlüsselten Umschlag der Abgabe passen müssen. Das Bild geht nie an eine KI; KI-Feedback gibt es dazu nicht.
   In die Vorschläge für die Checkliste schreiben Sie hier, was auf dem Bild zu sehen sein soll; daraus schreibt Claude eine
   Checkliste und eine Musterlösung (was ein gelungenes Ergebnis zeigt, Schritt 4) – beides steht nur in der Lösungs-PDF unter
   dem Bild. Beim **Lückentext** wählen Sie zuerst die Variante
   nach der Schwierigkeit – **mit Bausteinen** (leichter: die Schüler:innen setzen vorgegebene Wörter ein; unter „Ablenker“
   optional falsche Bausteine) oder **ohne Vorgaben** (schwerer: sie finden die Wörter selbst) – und schreiben dann den Text mit
   jeder Lösung in eckigen Klammern: „Die Hauptstadt von Frankreich ist [Paris].“ Ohne Vorgaben hängen Sie weitere richtige
   Wörter mit „|“ an („[Großstadt|Metropole]“); Wörter mit gleicher Bedeutung beurteilt die KI auch sonst als richtig. Darunter
   steht, wie viele Lücken erkannt wurden (oder was an den Klammern nicht stimmt). Höchstens 40 Lücken. Beurteilt wird nur über
   das KI-Feedback, und zwar immer (eine Checkliste brauchen Sie hier nicht): Jede Lücke ist ein Punkt; es gibt drei Prüfungen,
   nach der dritten wird bei falschen Lücken das richtige Wort vorgesagt. Was sich ohne KI entscheiden lässt, entscheidet der
   Server selbst (Ihr Wort, ohne Groß- und Kleinschreibung: richtig; leer oder ein anderer Baustein: falsch); nur andere Wörter
   ohne Vorgaben beurteilt die KI – sie bekommt dafür Ihre Lösungen. Eine Checkliste gibt es hier nicht; im Feld daneben können
   Sie optional ergänzen, worauf bei der Prüfung zusätzlich geachtet werden soll (z. B. „Achte auf die Rechtschreibung.“). Die Schüler:innen sehen die Lösungen vor der Abgabe nicht (außer vorgesagten Wörtern), danach in der
   Lösungs-PDF; die Vorschläge für Checkliste und Lösungsteil bekommen sie nicht. Auf dem
   analogen Arbeitsblatt stehen die Lücken als nummerierte Schreiblinien (mit Bausteinen darüber die Liste der Bausteine).
4. **Code generieren.** Der Code erscheint groß (z. B. `K7Q-M4X`) mit „Kopieren“. Bilder und PDF-Dateien werden
   dabei nacheinander hochgeladen („Alle 3 Bilder sind gespeichert.“, „2 Bilder und 1 PDF-Datei sind
   gespeichert.“; größere PDF-Dateien gehen in Teilen zu je 512 KB an den Server); so lange bleibt „Zur Übersicht“
   gesperrt. Schlägt eines fehl, sagt die Seite welches, und „Fehlende Dateien erneut hochladen“ holt es nach (eine
   Wiederholung legt nie etwas doppelt an; eine unterbrochene PDF-Datei wird ab dem fehlenden Teil fortgesetzt und
   erscheint erst vollständig bei den Schüler:innen). YouTube-Videos speichert der Server gleich mit dem Blatt (es gibt
   nichts hochzuladen); antwortet ein älterer Server ohne sie, sagt die Seite „Die Videos wurden vom Server nicht
   gespeichert – bitte die Seite neu laden.“ Geben Sie den Code an die Klasse weiter. Ein erstelltes Feibeitsblatt
   ändern Sie mit **„Live bearbeiten“** (siehe unten), auch während Ihre Schüler:innen damit arbeiten; für ein zweites Blatt mit
   eigenem Code wählen Sie es aus und klicken „Als
   Vorlage für ein neues Feibeitsblatt verwenden“ – das übernimmt Aufgaben (samt Formatierung), Material, Vorschläge für die Checkliste, Bilder,
   PDF-Dateien, YouTube-Videos und Antwortarten (samt Karten und Kartenbildern) und ergibt einen neuen Code.
   **Live bearbeiten** (Wunsch der Lehrkraft vom 07.12.2026: „Als Lehrkraft soll man veröffentlichte Feibeitsblätter live
   bearbeiten können. … Während die Lehrkraft eine Änderung vornimmt, ist das Erhalten von KI-Feedback und auch das Abgeben
   gesperrt.“): In den Blattdetails öffnet **„Live bearbeiten“** denselben Blatt-Editor mit dem veröffentlichten Stand – Titel,
   Aufgaben, Material, Bilder, PDF-Dateien, Videos, Antwortarten, Vorschläge für die Checkliste und Infokästen lassen sich ändern,
   verschieben, ergänzen und entfernen (Jahrgangsstufe und Escape-Room nicht). Solange Sie bearbeiten, ist das Blatt **gesperrt**:
   Ihre Schüler:innen können weiterschreiben, aber kein KI-Feedback anfordern und nicht abgeben – ihre Seite sagt „Deine Lehrkraft
   ändert gerade dieses Feibeitsblatt. …“. Die Sperre endet mit **„Änderungen veröffentlichen“** oder **„Bearbeitung abbrechen“**
   (verwirft Ihre Änderungen); schließen Sie den Tab, gibt die Seite das Blatt frei, und meldet sich der Editor zwei Minuten lang
   nicht (Gerät aus, Verbindung weg), endet die Sperre von selbst. Die Seiten der Schüler:innen fragen alle 30 Sekunden nach dem
   Stand des Blattes – nur, solange ihr Tab sichtbar ist und sie noch nicht abgegeben haben, und sofort, wenn sie in den Tab
   zurückkehren (eine winzige Anfrage ohne Inhalte; Entscheidung der Lehrkraft statt der zuerst gewünschten 10 Sekunden). Nach dem
   Veröffentlichen baut sich ihr Blatt neu auf: **jede Antwort bleibt bei ihrer Aufgabe**, auch wenn Aufgaben verschoben wurden
   (jede Aufgabe hat dafür eine feste Kennung), neue und geänderte Aufgaben sind mit „neu“ bzw. „geändert“ markiert, und ein Hinweis
   oben sagt, was sich geändert hat. Haben Sie eine Aufgabe entfernt oder ihre Antwortart geändert, steht eine schon geschriebene
   Antwort oben unter **„Frühere Antworten“** zum Kopieren – abgegeben wird sie nicht. Bei einer Live-Gruppenarbeit passt der Raum
   den gemeinsamen Stand an, und alle Geräte verbinden sich neu. **Checkliste und Musterlösung neuer oder inhaltlich geänderter
   Aufgaben bestätigen Sie neu** (Entscheidung der Lehrkraft): Die Meldung nach dem Veröffentlichen nennt die Aufgaben, der Editor
   „Checkliste und Lösungsteil bearbeiten“ markiert sie („neu zu bestätigen“); bis dahin gibt es zu ihnen kein KI-Feedback, und in
   der Lösungs-PDF fehlen ihre Checkliste und Musterlösung. Nur verschobene Aufgaben behalten beides. Abgaben und Erstversuche zu
   einer früheren Fassung zeigt die Übersicht bei den richtigen Aufgaben – so, wie diese heute lauten –, mit dem Hinweis „Dieser
   Eintrag gehört zu einer früheren Fassung …“; Antworten zu inzwischen entfernten Aufgaben stehen darunter. Arbeiten Sie in zwei
   Fenstern oder auf zwei Geräten, fragt das zweite, ob es die Bearbeitung übernehmen soll; das erste kann danach nichts mehr
   veröffentlichen. Neue Bilder und PDF-Dateien werden erst beim Veröffentlichen sichtbar; sie zählen wie alle anderen zu den
   Speichergrenzen. **Bekannte Grenzen:** Eine Seite, die vor dem Ausrollen dieser Funktion geöffnet wurde (älterer Stand im
   Browser-Cache), kennt die Abfrage nicht – sie bekommt beim KI-Feedback bzw. bei der Abgabe die Meldung, das Blatt sei geändert
   worden, und lädt es nach dem Neuladen richtig. Was eine Schülerin oder ein Schüler bis zum Neuaufbau getippt hat, bleibt erhalten
   (für einen Augenblick nehmen die Felder dabei keine Eingabe an); gehörte es zu einer gerade entfernten Aufgabe, steht es unter
   „Frühere Antworten“.
   **Checkliste und Lösungsteil mit Claude** (Wunsch der Lehrkraft vom 03.12.2026: „… da ich den anderen KI-Systemen für diese
   verantwortungsvolle Aufgabe nicht traue. Die Checkliste soll konkret sein und nicht allgemein gehalten.“): Unter dem Code
   erscheint „Checkliste und Lösungsteil“; die Checkliste steht mit Ihren Vorschlägen vorausgefüllt da. Der Knopf
   **„Checkliste und Musterlösungen mit Claude schreiben“** öffnet in einem neuen Tab Unterricks (Ihre Unterrichtsplattform) mit
   der Seite „Checkliste und Musterlösungen mit Claude“ zu diesem Blatt (Adresse `…/#/lk/feibeitsblatt/<Code>`). Dort melden Sie
   sich bei Bedarf an (Unterricks braucht einmal die Verbindung zum Feibeitsblatt – Türcode und Passwort, wie beim Anlegen aus
   Unterricks), wählen die Jahrgangsstufe, tragen auf Wunsch ein, was Claude beachten oder ändern soll, und klicken „Mit Claude
   schreiben“ → „Prompt kopieren“; den Prompt fügen Sie in claude.ai ein (mit dem Connector „Unterricks“). Claude liest das Blatt
   (Aufgabenstellungen, Material als Text, Ihre Vorschläge, Tabellen samt Vorgaben, Lückentexte, Infokästen, Jahrgangsstufe und
   den bisher bestätigten Stand – keine Abgaben und keine Daten der Schüler:innen), schreibt zu jeder Text-, Tabellen- und
   Foto-Aufgabe eine konkrete Checkliste und eine Musterlösung, dazu „Informationen zur Sachlage“ und Fachbegriffe, und legt alles
   in Unterricks ab – ins Feibeitsblatt schreibt es nichts. Sie prüfen den Vorschlag auf derselben Seite, ändern, was nötig ist,
   und klicken **„Bestätigen und ins Feibeitsblatt übertragen“**; kommen Sie danach in den Tab des Feibeitsblatts zurück, steht
   dort der bestätigte Stand (in Ihren Ansichten als „Vorschlag von Claude“ gekennzeichnet). Ohne Claude schreiben Sie die
   Punkte selbst fertig und klicken **„Checkliste bestätigen“**; **„Notlösung: KI des Feibeitsblatts vorschlagen lassen“** fragt
   die KI, die unter „KI-Einstellungen“ eingerichtet ist (nicht Claude) – ihr Vorschlag ist als „Vorschlag der KI des
   Feibeitsblatts (Notlösung, nicht von Claude)“ gekennzeichnet; sie bekommt nur Aufgabenstellungen, Material (als reinen Text),
   die Infokästen, Ihre Vorschläge und die Jahrgangsstufe, keine Daten der Schüler:innen. Lückentexte brauchen keine Checkliste
   (jede Lücke ist ein Punkt), Weltkarten-Zuordnungen haben keine. Die bestätigte Checkliste ist die **Grundlage des
   KI-Feedbacks** – ohne sie gibt es zu Text- und Tabellenaufgaben keines –, steht in der Lösungs-PDF der Schüler:innen
   (blauer Kasten) und hinter dem QR-Code des analogen Arbeitsblattes (Schritt 7). **Ab dem Bestätigen ist sie öffentlich** –
   für alle, die den Code kennen (Adresse mit `#checkliste=`), also auch schon, während die Klasse schreibt; schreiben Sie
   nichts hinein, was die Schüler:innen vor der Abgabe nicht sehen sollen. Der **Lösungsteil** – je Text-, Tabellen- und
   Foto-Aufgabe eine Musterlösung, die alle Punkte der Checkliste erfüllt, „Informationen zur Sachlage“ (eine kurze Sachanalyse,
   mit der die Schüler:innen das Gelernte einordnen) und bis zu acht Fachbegriffe mit Erklärungen von höchstens vier Sätzen, alles
   in der Sprache der gewählten Jahrgangsstufe – kommt von Claude zusammen mit der Checkliste; ohne Claude schreiben Sie ihn nach
   dem Bestätigen der Checkliste selbst (oder per Notlösung) und klicken **„Lösungsteil bestätigen“**. Prüfen Sie besonders die
   Fakten – auch bei Claude. Den Lösungsteil sehen die Schüler:innen erst nach ihrer Abgabe in der Lösungs-PDF. Gehen Sie mit
   geänderten, nicht bestätigten Inhalten „Zur Übersicht“, fragt die Seite nach („Checkliste nicht bestätigt“ bzw. „Lösungsteil
   nicht bestätigt“); ohne Bestätigung gibt es kein KI-Feedback zu Text- und Tabellenaufgaben, und die Lösungs-PDFs enthalten
   keine Checkliste bzw. keine Musterlösungen. Die Übersicht markiert solche Blätter („Checkliste fehlt“, „Lösungsteil fehlt“)
   und die Blattdetails warnen; nachholen und ändern lässt sich beides dort mit **„Mit Claude überarbeiten“** (dieselbe Seite in
   Unterricks; auch an verknüpften Blättern einer Sitzung in Unterricks: „Checkliste und Musterlösungen mit Claude“) oder von
   Hand mit **„Checkliste und Lösungsteil bearbeiten“** (auch bei einem Escape-Room-Finale). Eine geänderte Checkliste gilt ab
   dann für alle Prüfungen; geänderte Checkliste und Lösungsteil gelten für alle danach eingehenden Abgaben und für Ihre
   „Lösungs-PDF herunterladen“.
5. **Abgaben ansehen.** Die Tabelle der Feibeitsblätter zeigt Titel, Code, Datum und die Zahl der Aufgaben und
   Abgaben (ein oranges „+1“ dahinter zählt Erstversuche ohne Überarbeitung). Ein Klick wählt ein Blatt aus. Die
   Abgaben erscheinen eingeklappt mit den Spalten „Kürzel Nachname“, „Kürzel Vorname“, „Geburtstag“ (Tag und Monat,
   z. B. „04.05.“ – auch bei älteren Abgaben, die noch ein Jahr enthalten) und „Klasse“, sortiert nach Klasse und Namen.
   Eine **Partner- oder Gruppenarbeit** steht in einer Zeile mit allen Kürzeln über beide Kürzel-Spalten (z. B. „MaxMu,
   LiMu, TimBe“) und dem Kennzeichen „Gruppe (3)“, Geburtstag „–“; Gruppen stehen in ihrer Klasse nach den
   Einzelarbeiten, die Details beginnen mit „Gruppenarbeit: …“, und „Diesen Eintrag löschen“ löscht die ganze
   Gruppenabgabe (der Dialog nennt alle Kürzel). Die Kürzel sind farbig: **grün** = Abgabe nach der Überarbeitung, **orange** =
   „Erstversuch ohne Überarbeitung“ – diese Person hat sich nur das KI-Feedback geholt und (noch) nicht abgegeben;
   eine Legende über der Tabelle erklärt die Farben, und die Zusammenfassung lautet dann z. B. „3 Abgaben ·
   1 Erstversuch ohne Überarbeitung“. **Grau** steht ein **laufender Zwischenstand**: Wer in Einzelarbeit schreibt und noch
   nicht abgegeben hat, schickt seinen Stand etwa alle 30 Sekunden verschlüsselt an Sie (ohne Fotos und KI-Feedback, siehe
   [Laufender Zwischenstand bei Einzelarbeit](#laufender-zwischenstand-bei-einzelarbeit)); aufgeklappt sehen Sie den aktuellen
   Stand, die Abgabe ersetzt den Eintrag. Die Liste aktualisiert sich alle 30 Sekunden selbst (aufgeklappte Einträge bleiben
   offen), „Jetzt aktualisieren“ sofort. Aufgeklappt sehen Sie je Aufgabe eine Tabelle mit Spalte 1 „Erste Eingabe
   (vor dem KI-Feedback)“ und Spalte 2 „Eingabe nach dem KI-Feedback“ (bei einem Erstversuch steht dort „(noch
   nicht überarbeitet)“), darunter klein das KI-Feedback, das die Schülerin bzw. der Schüler gesehen hat: „KI-Feedback: 3 von
   5 Prüfungen (zuletzt am …)“, die Checkliste bei der letzten Prüfung (erfüllte Punkte grün mit Häkchen, fehlende orange mit
   Fragezeichen, angesprochene, aber falsche rot mit Kreuz), der Verlauf („Prüfung 1: 2 von 4 erfüllt, 1 falsch · Prüfung 2: …“) und die ausführlicheren Hinweise, die die KI dazu
   gegeben hat. Wurde das KI-Feedback nur zu einzelnen Aufgaben geholt (Button „KI-Feedback nur zu dieser Aufgabe“, siehe
   Schüler:innen, Schritt 6), haben nur diese Aufgaben zwei Spalten; die übrigen zeigen in einer Abgabe eine Spalte
   „Abgegebene Fassung (ohne KI-Feedback zum Überarbeiten)“ und im Erstversuch „(zu dieser Aufgabe noch kein KI-Feedback –
   noch nicht übermittelt)“ (Aufgaben ohne KI-Feedback: „(noch nicht übermittelt – kommt erst mit der Abgabe)“); oben steht
   z. B. „KI-Feedback zu den Aufgaben 1 und 3 am …“, bei verschiedenen Zeitpunkten „…, zuerst am …“. Ältere Einträge sehen
   aus wie damals: Abgaben bis zum 02.12.2026 zeigen das frühere KI-Feedback („Gelingt schon:“, „Tipps zum Überarbeiten:“) und,
   falls der Server sie damals abgelegt hat, die **„Finale KI-Rückmeldung“** („Gelingt schon:“, „Hat gefehlt:“) bzw. „Die
   finale KI-Rückmeldung wurde beim Abgeben abgewählt.“ oder „… wurde nicht an die Lehrkraft übermittelt.“; noch ältere die
   „KI-Rückmeldung zur abgegebenen Fassung“ („Tipps zum Weiterlernen“). Am Ende der Details lädt **„Lösungs-PDF
   herunterladen“** dieselbe Lösungs-PDF herunter, die die Schülerin bzw. der Schüler nach der Abgabe bekommt (Antworten,
   Checkliste, Musterlösungen, Sachlage, Fachbegriffe und Material – mit Ihrer jetzt bestätigten Checkliste und Ihrem jetzt
   bestätigten Lösungsteil; bei älteren Abgaben mit gespeicherter finaler KI-Rückmeldung auch diese; im Dateinamen Code,
   Klasse, Kürzel und Abgabedatum, nie der Geburtstag) – erzeugt in Ihrem Browser, nichts geht dafür an den Server außer der
   Abfrage Ihrer gespeicherten Checkliste und Ihres Lösungsteils und dem Laden des Materials. Tippzeiten stehen nie
   darin; bei einem Escape-Room-Finale enthält sie nur die Lösungsseiten (den Überblick aus dem Raum gibt es dort über
   „Überblick als PDF herunterladen“). Eine Tabelle
   erscheint dort als Tabelle, eine Weltkarten-Zuordnung als Liste („Kaffee → Brasilien“) mit „Zugeordnet: x von n“.
   Ein **Foto** steht in einer eigenen Spalte „Abgegebenes Foto“ als Vorschau mit Größe; ein Klick vergrößert es,
   „Foto herunterladen“ speichert es als JPEG (im Dateinamen Code, Klasse, Kürzel und Aufgabe, nie der Geburtstag), und in
   der Lösungs-PDF steht es eingebettet. Hat die Schüler:in direkt im Feibeitsblatt gezeichnet, heißt die Spalte „Abgegebene
   Zeichnung“ (Knopf „Zeichnung herunterladen“, Datei `Feibeitsblatt-Zeichnung-…`). Ein Erstversuch enthält noch kein Foto
   („ein Foto kommt erst mit der Abgabe“).
   Mit Fotos sind Abgaben deutlich größer (je Foto etwa 0,15–0,3 MB, verschlüsselt) – das Laden der Abgaben dauert dann
   entsprechend länger.
   In den aufgeklappten „Aufgaben und Vorschläge für die Checkliste“ eines Blattes steht je Aufgabe die Antwortart, bei der Weltkarte
   mit allen Karten und ihren richtigen Ländern. Eingebettete YouTube-Videos stehen dort und in den Details der Abgaben
   unter „Videos (YouTube)“ als Links (neuer Tab) – ohne Player und ohne Vorschaubild. Gibt die
   Person später ab, ersetzt die Abgabe ihren Erstversuch; gibt sie von einem anderen Gerät oder nach einem
   neuen Start ab, bleibt der ältere Erstversuch gespeichert, wird aber ausgeblendet (die Zusammenfassung nennt
   die Zahl; in den Details der Abgabe lässt er sich unter „… älterer Erstversuch dieser Person“ aufklappen). Bei einer
   Gruppe gilt dasselbe für dieselbe Klasse und dieselben Kürzel – in welcher Reihenfolge sie eingetragen wurden, spielt
   keine Rolle („… dieser Gruppe“). Abgaben ohne KI-Feedback (siehe oben) zeigen nur eine Spalte „Abgegebene Fassung (ohne KI-Feedback zum Überarbeiten)“ (bei Blättern ohne KI-Feedback „(ohne KI-Feedback)“)
   und den Hinweis „Ohne KI-Feedback zum Überarbeiten abgegeben.“ bzw. „… – das KI-Feedback war nicht möglich (Grund).“; Liste,
   Farben und Zähler unterscheiden sie nicht. „Alle aufklappen“ öffnet
   alle Zeilen, „Aktualisieren“ lädt neu eingegangene Abgaben. Entschlüsselt wird ausschließlich in Ihrem Browser.
   Beachten Sie: Kürzel, Geburtstag, Klasse, die Mitglieder einer Gruppe und „erste Fassung“ sind Angaben der Schüler:innen selbst – der
   Server prüft sie nicht, und abgeben kann jede Person, die den Code kennt. Über der Tabelle steht die Löschfrist,
   aufgeklappt je Abgabe, ab wann sie automatisch gelöscht wird („automatische Löschung ab dem TT.MM.JJJJ“ – im nächsten
   nächtlichen Lauf oder beim nächsten Öffnen der Übersicht).
   **Tippzeiten.** In den aufgeklappten Details stehen die Antworten farbig (seit dem 02.12.2026 als Schriftfarbe): **rot**
   (zusätzlich unterstrichen) = höchstens 15 ms oder zusammen mit anderen Zeichen in einem Zug eingegeben (Wortvorschlag,
   Wischen, Autokorrektur, Diktat, ein per Rechtsklick übernommener Korrekturvorschlag des Browsers), **gelb** (dunkel) = über 15 bis 70 ms,
   **grün** = mehr als 70 ms oder erstes Zeichen; **aus der Zwischenablage eingefügter Text** steht in roter Schrift auf gelbem
   Textmarker. Leerzeichen haben keine sichtbare Schrift und stehen deshalb als Textmarker in ihrer Farbe (eingefügte Leerzeichen
   rot) – ein Leerzeichen, das jemand drei Sekunden nach dem Einfügen selbst tippt, ist also grün markiert. Ohne Färbung bleibt
   Text ohne Messung (ältere Stände, nach einem Widerspruch oder Text, der vor einem Neuladen der Seite geschrieben wurde – der
   Zwischenstand speichert keine Tippzeiten). Unter jeder Aufgabe steht der Rot-Anteil in Prozent (eingefügte Zeichen zählen mit;
   ab 50 % mit „hoch“) und, falls eingefügt wurde, der eingefügte Anteil, über den Aufgaben die Anteile der ganzen Abgabe – in der Liste
   selbst nie. Ältere Abgaben (Leerzeichen damals ohne Messung) zeigen die Leerzeichen ohne Färbung. „Färbung aus“ schaltet die Farben für diese Sitzung ab. Hat die Schülerin bzw. der Schüler der Messung
   widersprochen, steht dort nur „Tippzeiten: ohne Messung (widersprochen).“ – das ist ihr Recht und kein Anlass für einen
   Verdacht. Bei Partner- und Gruppenarbeit wird nie gemessen: Dort steht „Tippzeiten: ohne Messung
   (Live-Gruppenarbeit).“ bzw. – ohne Live-Verbindung an einem Gerät – „… (Partner- oder Gruppenarbeit).“ Der Widerspruch gilt für die Bearbeitung auf dem jeweiligen Gerät: Ein älterer Erstversuch, der auf einem
   anderen Gerät gesendet wurde, kann noch Tippzeiten tragen – auf Wunsch löschen Sie ihn. Die Färbung zeigt nur, wie
   schnell Zeichen eingegeben wurden, nicht, wer sie verfasst hat: Rot entsteht auch ohne Täuschung, und die Messung lässt
   sich mit technischem Wissen verändern. Nutzen Sie sie nur als Anlass für ein Gespräch über die Arbeitsweise – nicht für
   Noten und nicht bei einem Täuschungsverdacht (siehe [Tippzeiten](#tippzeiten)).
6. **Als PDF-Datei sichern und wiederverwenden.** Bei einem ausgewählten Feibeitsblatt lädt „Als PDF-Datei
   herunterladen“ eine PDF-Datei herunter (`Feibeitsblatt-<Code>-<Titel>.pdf`, Umlaute im Namen umschrieben). Sie zeigt Titel, Aufgabenstellungen,
   Material (als Text, Links mit Adresse), je YouTube-Video eine Zeile „Video: Titel – https://www.youtube.com/watch?v=…“
   und die Bilder; die Namen angehängter PDF-Dateien stehen darunter. Im
   Hintergrund enthält sie **alles**, was zum Wiederherstellen nötig ist: Aufgaben (mit Formatierung und Links), **Ihre Vorschläge für die Checkliste**, Material mit
   Formatierung und Links, jedes Bild in Originalqualität mit Anzeigeart und Bildbeschreibung, jede PDF-Datei
   unverändert, die YouTube-Videos (Kennung, Startzeit und Titel – ohne Anhang, ohne Vorschaubild) und die Antwortarten
   (Tabellenspalten; Karten mit Bild und richtigen Ländern; Foto) – Bilder und Dateien jeweils mit Prüfsumme. Sichtbar steht die Antwortart unter jeder Aufgabe, bei der Weltkarte mit der Liste der Karten und Länder. Im PDF-Programm erscheinen diese Daten als Anhänge. Abgaben der Schüler:innen
   enthält die Datei nicht. Weil Ihre Vorschläge für die Checkliste darin stecken, geben Sie die Datei bitte nicht an Schüler:innen
   weiter; auf der ersten Seite steht dazu ein Hinweis. Mit **„Feibeitsblatt aus PDF-Datei laden“** (oben neben
   „Neues Feibeitsblatt erstellen“) wählen Sie eine solche Datei aus. Der Editor öffnet sich mit allen Aufgaben,
   Vorschlägen für die Checkliste, Materialien, Bildern und PDF-Dateien. Sie können dort noch etwas ändern, etwa die Klasse im
   Titel, und klicken dann „Code generieren“: Das Feibeitsblatt bekommt einen **neuen Code**. So bearbeiten zwei
   Klassen desselben Jahrgangs dasselbe Feibeitsblatt mit verschiedenen Codes, und die Übersicht zeigt ihre Abgaben
   getrennt. Das funktioniert auch, nachdem Sie das ursprüngliche Blatt gelöscht haben. Auch eine Datei, die ein
   PDF-Programm neu gespeichert hat, lässt sich in der Regel laden. Ein Ausdruck oder Screenshot enthält die Daten
   aber nicht. Bilder oder Dateien, die in der Datei fehlen oder beschädigt sind (Prüfsumme falsch), lässt die Seite
   mit einem Hinweis weg, ebenso ungültige Angaben zu einem Video. Eine solche Sicherung und ein Zwischenstand von Schüler:innen lassen sich nicht als
   PDF-Material an eine Aufgabe hängen – sonst bekämen Schüler:innen Ihre Vorschläge für die Checkliste bzw. fremde Angaben. Sichtbar in
   der PDF sind nur Zeichen des Zeichensatzes Windows-1252; andere Zeichen, z. B. griechische Buchstaben oder Emoji,
   erscheinen dort als „?“. In den Hintergrunddaten bleiben sie erhalten.
7. **Notfall-Feibeitsblatt (analog) als PDF.** Bei einem ausgewählten Feibeitsblatt lädt „Notfall-Feibeitsblatt (analog)
   als PDF herunterladen“ das PDF direkt herunter, wenn Sie die Checkliste schon bestätigt haben (Schritt 4) – ohne noch einmal
   zu fragen („… – mit der Checkliste, die Sie bestätigt haben.“). Bei älteren Blättern ohne bestätigte Checkliste öffnet
   sich wie bisher eine eigene Seite, auf der Sie die Checkliste prüfen und mit „Speichern und PDF herunterladen“
   bestätigen. Das PDF zum Ausdrucken (`Notfall-Feibeitsblatt-<Titel>-<Code>.pdf`, ohne Titel `Notfall-Feibeitsblatt-<Code>.pdf`) enthält
   den Titel, direkt darunter einen Hinweis, dass sich das Arbeitsblatt mit dem Code auch digital auf
   `https://feibeitsblatt.janrickmer.de/` aufrufen lässt (die Adresse aus `window.FEIBEITSBLATT_PUBLIC` ganz oben in
   `index.html`, siehe [GitHub Pages](#optional-github-pages-oder-eigene-domain)) – und, wenn das Blatt (mit der bestätigten
   Checkliste) KI-Feedback hat und ein KI-Dienst eingerichtet ist, dass es dort eine KI-Rückmeldung gibt, die es auf dem Papier nicht gibt;
   fehlt der Satz, sagt die Seite vorher, warum –, eine Zeile für Name, Klasse und Datum und dann alle Aufgaben:
   Aufgabenstellung (mit Fett, Kursiv, Unterstrichen), Bilder, Material (Links erscheinen als Adresse, nie als Linktext;
   Umlaute in Adressen stehen lesbar da, zwei direkt aneinanderstoßende Links trennt ein Leerzeichen, ebenso eine
   Adresse und direkt folgenden Text – aus „[Wikipedia]-Artikel“ wird „https://… -Artikel“, damit niemand „-Artikel“ für
   einen Teil der Adresse hält; nur Satzzeichen wie „.“ oder „)“ folgen direkt), je YouTube-Video einen QR-Code mit
   „Video auf YouTube (Google)“, Titel und Startzeit daneben und der ausgeschriebenen Adresse darunter
   (`https://www.youtube.com/watch?v=…`, in Schreibmaschinenschrift, damit sich „I“ und „l“ unterscheiden lassen; der
   QR-Code führt direkt zu YouTube, ohne den Platzhalter mit dem Datenschutzhinweis), die Namen angehängter PDF-Dateien
   („nur digital“) und Platz für die Antwort: **8 Schreiblinien** im Abstand von 24 pt (etwa 8,5 mm, passend für Handschrift
   in Schriftgröße 14), bei einer Tabelle ein Gitter mit **zwei Schreibzeilen je Tabellenzeile** (Vorgaben kursiv in ihren Zellen; der Kopf wiederholt
   sich auf jeder neuen Seite; bei vielen Spalten wird seine Schrift kleiner, bis jedes Wort in seine Spalte passt), bei
   der Weltkarten-Zuordnung eine Umrisskarte ohne Ländernamen und darunter die Karten mit einer Linie für das Land, bei
   einer Foto-Aufgabe ein leerer Rahmen („Hier kannst du zeichnen oder ein Foto einkleben.“). Am
   Ende steht ein **QR-Code zur Checkliste**. Ihre Vorschläge für die Checkliste, richtige Länder, Abgaben und Vorschaubilder
   von YouTube stehen nie darin. Die Punkte der Checkliste schreibt Claude über Unterricks (Schritt 4; der Knopf „Checkliste und
   Musterlösungen mit Claude schreiben“ steht auch auf dieser Seite); bei älteren Blättern ohne bestätigte Checkliste steht sie mit Ihren Vorschlägen
   vorausgefüllt da. „Notlösung: KI des Feibeitsblatts vorschlagen lassen“ fragt die KI des Feibeitsblatts (nicht Claude; ohne
   nutzbaren KI-Dienst fehlt der Knopf) – sie bekommt nur Aufgabenstellungen, Material (als reinen Text), die Infokästen, Ihre
   Vorschläge und die Jahrgangsstufe, keine Abgaben und keine Daten der Schüler:innen; ihr Vorschlag wird beim Blatt
   gespeichert, Neuladen fragt sie nicht noch einmal. Prüfen und ändern Sie die Punkte (eine Zeile je Punkt, höchstens 8 je
   Aufgabe mit je 160 Zeichen). Punkte gibt es nur zu Text-, Tabellen- und Foto-Aufgaben – ohne Vorschläge werden sie aus
   Aufgabenstellung und Material abgeleitet; Lückentexte (jede Lücke ist ein Punkt) und Weltkarten-Zuordnungen haben keine.
   **Erst das Bestätigen bzw. Speichern macht die Checkliste öffentlich:** Über den QR-Code (und die Adresse mit
   `#checkliste=` und dem Code) sieht sie jede Person, die den Link kennt – schreiben Sie nichts Geheimes hinein und keine
   fertige Lösung, die die Schüler:innen nicht sehen sollen. Dieselbe Checkliste ist die Grundlage des KI-Feedbacks und
   steht in den Lösungs-PDFs der Schüler:innen. „Checkliste ansehen“ öffnet genau die Adresse des QR-Codes und zeigt die Checkliste so, wie die Schüler:innen
   sie sehen. Gehen Sie zurück, während noch gespeichert wird, läuft das Speichern weiter – nur das PDF wird dann nicht
   heruntergeladen (die Seite sagt das vorher; scheitert das Speichern, während die Frage offen ist, fragt sie neu, ob Sie
   die Änderungen verwerfen wollen). Während das PDF entsteht, lassen sich die Punkte nicht ändern. Ohne Checklistenpunkte enthält das PDF keinen QR-Code zur Checkliste (die
   Seite fragt vorher nach; QR-Codes zu YouTube-Videos stehen trotzdem darin). „Checkliste und Lösungsteil bearbeiten“ in den
   Blattdetails öffnet dieselbe Seite nur zum Ändern und Speichern, ohne PDF (darunter auch den Lösungsteil). Die Sicherung
   („Als PDF-Datei herunterladen“) und „Als Vorlage verwenden“ tragen Checkliste und Lösungsteil nicht
   mit: Ein neues Blatt bekommt nach „Code generieren“ neue Vorschläge.
8. **Feibeitsblatt für einen Escape-Room (Finale).** Ein Feibeitsblatt kann der Endgegner eines Escape-Rooms der Reihe
   sein (z. B. „FastFashion“: Der Arena-Tunnel am Ende öffnet das „Feiditor-Feibeitsblatt“). Beim Erstellen setzen Sie
   dafür den Haken „Feibeitsblatt für einen Escape-Room (Finale)“ und tragen den **Namen des Escape-Rooms** (so sehen ihn
   die Schüler:innen, bis 80 Zeichen) und seine **Kennung** ein – genau wie `ESCAPE_ROOM.id` im Quelltext des Escape-Rooms
   (3 bis 60 Zeichen, nur a–z, 0–9 und Bindestrich, z. B. `powi-jg10-fastfashion`; Großbuchstaben werden klein). Nach
   „Code generieren“ tragen Sie den Code ohne Bindestrich im Quelltext des Escape-Rooms als `FEIBEITSBLATT_CODE` ein.
   Solange dort keiner steht, ist der Arena-Tunnel gesperrt, und eine Überblick-PDF aus dieser Zeit trägt keinen Code –
   das Feibeitsblatt meldet beim Hochladen „noch nicht freigeschaltet“; die Schüler:innen kommen dann mit der
   Zwischenstand-Datei des Escape-Rooms zurück in den Raum und durch den Tunnel ins Finale. Ein Blatt, das einmal zum
   Escape-Room gehört, bleibt es (Blätter lassen sich nicht ändern). In der Liste steht bei ihm statt des Codes
   „Escape-Room“ mit dem Namen; den Code zeigen die Blattdetails als „Code für den Quelltext des Escape-Rooms“. Ein analoges
   Arbeitsblatt gibt es dazu nicht, Partner- und Gruppenarbeit auch nicht. Checkliste und Lösungsteil schon: Sie bestätigen
   sie wie bei jedem Blatt nach „Code generieren“ (bzw. mit „Checkliste und Lösungsteil bearbeiten“); die Checkliste ist die
   Grundlage des KI-Feedbacks, beides steht in der Abschluss-PDF der Schüler:innen. „Als Vorlage verwenden“, die Sicherung als
   PDF-Datei und deren Import übernehmen Name und Kennung; das neue Blatt bekommt einen neuen Code, den Sie im Escape-Room
   austauschen. Löschen Sie das Blatt, meldet das Finale „kein Feibeitsblatt (mehr)“, bis ein neuer Code im Quelltext steht
   (der Lösch-Dialog sagt das).
   In den aufgeklappten Abgaben steht unter der Überschrift „Escape-Room „…““ eine Kurzfassung („Abgeschlossen am … · im
   ersten Versuch fehlerfrei: 4 von 6 Stationen · Fehler im ersten Versuch insgesamt: 3 · Zwischenstand-Dateien des
   Escape-Rooms: 1“; fehlerfrei heißt: genau ein Versuch ohne Fehler) und, ob die **Prüfsumme** des Datensatzes stimmt
   („stimmt – ein Indiz, kein Beweis“ bzw. „stimmt nicht – der Datensatz wurde verändert oder ist beschädigt“). „Überblick
   ansehen“ klappt je Station die Versuche und die Fehler im ersten Versuch (Aufgabe, Antwort, richtige Lösung) und die
   genutzten Zwischenstand-Dateien auf; „Überblick als PDF herunterladen“ macht daraus eine PDF-Datei mit den Kürzeln.
   Vollen Namen, Geburtsdatum, Bestätigungscode und Lösungserläuterungen bekommen Sie nicht – sie bleiben auf dem Gerät
   der Schüler:innen und stehen in deren Abschluss-PDF (sichern Schüler:innen ihren Zwischenstand online, liegen sie
   verschlüsselt mit darin – lesbar nur mit dem Zwischenstand-Code, nicht für Sie). Die Prüfsumme lässt sich mit dem öffentlichen Quelltext
   nachrechnen und zeigt nur versehentliche oder plumpe Änderungen. Auch die vorausgefüllten Angaben lassen sich ändern:
   Wer einen fremden Link oder eine fremde Überblick-PDF benutzt, gibt deren Ergebnisse unter den Kürzeln ab, die er
   einträgt – erkennen lässt sich das nicht.
   **Der Code steht im öffentlichen Quelltext des Escape-Rooms** (bei GitHub Pages für alle lesbar). Die Sperre der
   Startseite ist nur eine Hilfe für die Schüler:innen: Wer den Code kennt, kann das Feibeitsblatt über die Schnittstelle
   öffnen, KI-Feedback anfordern und abgeben – und so die Grenzen je Blatt ausschöpfen (400 Abgaben bzw. 40 MB,
   6 000 KI-Anfragen am Tag). **Wer den Code kennt, kann außerdem mit erfundenen Angaben und Antworten abgeben und bekommt
   dann die Lösungen** – Ihren bestätigten Lösungsteil mit den Musterlösungen und die Lösungen von Lückentexten und
   Weltkarten; die bestätigte Checkliste ist ohnehin für alle mit dem Code lesbar. Den Wortlaut Ihrer Vorschläge für die
   Checkliste gibt der Server zwar nie heraus, ihren Inhalt aber womöglich auf diesem Weg. Schreiben Sie deshalb nichts
   Vertrauliches in Aufgaben, Material, Vorschläge, Checkliste und Lösungsteil. Bei Missbrauch löschen Sie die fremden Einträge oder legen ein neues Blatt an (z. B. „Als
   Vorlage verwenden“) und tragen dessen Code im Escape-Room ein.
9. **Löschen.** Abgaben und Erstversuche löscht der Server automatisch nach der Frist, die Sie unter „Datenschutz und
   Löschfrist“ festlegen ([Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen)). Früher geht es ganz
   unten: „Alle Abgaben dieses Feibeitsblattes löschen“ (mit Rückfrage und Anzahl; Erstversuche werden mitgelöscht).
   Einen einzelnen Eintrag – etwa auf Wunsch einer Schülerin, eines Schülers oder der Eltern – löschen Sie in den
   aufgeklappten Details mit „Diesen Eintrag löschen“ (mit Rückfrage); ältere, ausgeblendete Erstversuche derselben
   Person werden dabei mitgelöscht, alle anderen Einträge bleiben. Ein Eintrag, der sich nicht entschlüsseln lässt,
   hat in der Liste einen eigenen Knopf „Eintrag löschen“.
   Notieren Sie, was Sie länger brauchen (z. B. Bewertungen), außerhalb von Feibeitsblatt. Darunter: „Feibeitsblatt
   selbst löschen (Code wird ungültig)“ – das löscht das Blatt und alle Abgaben dazu, außerdem die Zwischenstände, die
   Schüler:innen zu diesem Blatt online gesichert haben (ihre Zwischenstand-Codes laden dann nichts mehr; der Dialog sagt
   es). Wollen Sie ein Blatt später
   wieder verwenden, sichern Sie es vorher als PDF-Datei (Schritt 6). Mit dem Blatt werden auch Checkliste und Lösungsteil
   gelöscht.
9. **Weitere Schaltflächen** oben: „Datenschutz und Löschfrist“ (der Betreiber zum Ansehen und die automatische
   Löschung, siehe [Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen)),
   „KI-Einstellungen“ (Anbieter, Reserve-KI und Verbrauch, siehe
   [Schritt 8](#schritt-8-ki-feedback-einrichten)), „Passwort ändern“ (die Abgaben bleiben lesbar) und „Abmelden“. Fehlt eine Löschfrist, warnt die
   Übersicht in Rot; sonst nennt sie den Betreiber und die Frist. Unter der Tabelle zeigt die Übersicht, wie viel Speicher Bilder und PDF-Dateien aller
   Feibeitsblätter zusammen belegen (höchstens 200 MB).

### Argumentationswippe und Bewertung

Für Stunden, in denen die Schüler:innen eine Frage abwägen und dann bewerten sollen (Wunsch der Lehrkraft vom 07.12.2026). Im
Blatt-Editor unter den Aufgaben öffnet **„+ Argumentationswippe hinzufügen“** ein kleines Feld für die **Urteilsfrage** (höchstens
240 Zeichen, z. B. „Ist das Bundesverfassungsgericht zu mächtig?“); „Wippe und Bewertung anlegen“ setzt ans Ende des Blattes
(leere Aufgaben am Ende weichen) **zwei Aufgaben und einen Infokasten** – alles vorausgefüllt und mit den Stiften änderbar;
weitere Aufgaben davor oder dahinter sind möglich, höchstens drei Wippen je Blatt:

1. **Die Argumentationswippe** (Antwortart „Argumentationswippe“): „Sammle Argumente zur Urteilsfrage „…“ und lege sie auf deine
   Argumentationswippe: Pro-Argumente sprechen dafür, Contra-Argumente dagegen. Gewichte jedes Argument von 1 (schwach) bis 3
   (sehr stark) und lege auf jede Seite mindestens zwei Argumente.“ Die Wippe sieht aus wie die Argumentationswippe in
   Unterricks (sechs Zonen von +3 bis −3, die Grafik neigt sich zur schwereren Seite), hier für die Einzelarbeit (oder live in
   der Gruppe). **KI-Feedback gibt es immer, auch ohne bestätigte Checkliste**, mit drei festen Punkten: „Auf der Pro-Seite
   deiner Wippe liegen mindestens zwei Argumente.“ und „Auf der Contra-Seite deiner Wippe liegen mindestens zwei Argumente.“ –
   beide zählt der Server selbst, ohne KI – sowie „Jedes Argument liegt auf der passenden Seite: Pro-Argumente sprechen dafür,
   Contra-Argumente dagegen.“ – das beurteilt die KI. Sie bekommt dafür die Urteilsfrage und die Argumente **nur mit ihrer
   Seite, nie mit ihrem Gewicht**; die persönliche Gewichtung bewertet niemand. In der Checkliste können Sie bis zu fünf eigene
   Punkte ergänzen (z. B. ein Argument, das nicht fehlen sollte); die festen stehen davor. **Eine Musterlösung gibt es nicht.**
   Bei der Abgabe macht der Browser aus der Wippe ein Bild (JPEG, höchstens 160 KB); es kommt verschlüsselt mit der Abgabe zu
   Ihnen (in den Details unter der Antwort, zum Vergrößern und mit „Argumentationswippe herunterladen“) und steht in der Lösungs-PDF der Schüler:innen
   und in der Lösungs-PDF der Übersicht. Passt die Abgabe mit Bild nicht in den Umschlag, geht sie ohne Bild – die Argumente
   stehen dann als Text darin. Auf dem analogen Arbeitsblatt steht eine leere Tabelle mit den Spalten „Pro-Argumente (Gewicht +1
   bis +3)“ und „Contra-Argumente (Gewicht −1 bis −3)“.
2. **Ein blauer Infokasten** „So bewertest du eine Frage (Operator „bewerten“)“ vor der Bewertungsaufgabe: was „bewerten“ nach
   der Operatorenliste des Landes Hessen heißt (wie „beurteilen“, aber zusätzlich die eigenen Maßstäbe begründet darlegen – eine
   Bewertung verbindet also ein Sachurteil mit einem Werturteil), der Aufbau einer Bewertung (Einleitung, Kriterien, Abwägung,
   Sachurteil, Werturteil, Fazit), was ein Sachurteil und was ein Werturteil ist, Tipps (beide Urteile sprachlich trennen, die
   Wippe als Plan nutzen, auf das stärkste Gegenargument eingehen, Fachbegriffe und Belege, ein abwägendes Urteil muss eindeutig
   bleiben) und zuletzt, was anders wäre, wenn der Operator „beurteilen“ hieße (dann genügte das Sachurteil). Grundlage: die
   Operatorenliste für das Landesabitur 2027 (Fachbereich II, Stand 1. August 2025;
   <https://kultus.hessen.de/sites/kultus.hessen.de/files/2026-08/la27-operatoren-deutsch-musik-sport-fbii.pdf>) und das
   Kerncurriculum für die gymnasiale Oberstufe Politik und Wirtschaft (Stand 21.04.2026; Sach- und Werturteil verschränken,
   Kategorien wie Legitimität und Effizienz). Prüfen Sie den Text vor dem Einsatz, besonders in der Sekundarstufe I.
3. **Die Bewertungsaufgabe** (Textfeld): „Bewerte die Urteilsfrage „…“ in einem zusammenhängenden Text. Stütze dich auf die
   Argumente deiner Argumentationswippe und gehe so vor, wie es im Infokasten „So bewertest du eine Frage“ beschrieben ist.“ Als
   **Miniatur** steht rechts eine Waage (eine eigene Zeichnung des Feibeitsblatts, hochgeladen wie ein Bild; Sie können sie
   entfernen oder ersetzen). Unter der Aufgabe ist das **Video** „Operatoren in der Sekundarstufe II: Bewerten“
   (<https://www.youtube.com/watch?v=ET63ODfFmPo>) eingebettet – wie jedes YouTube-Video im Feibeitsblatt als Platzhalter, den
   die Schüler:innen erst mit einem Klick laden (siehe [Videos von YouTube](#videos-von-youtube)); Sie können es im Blatt-Editor
   entfernen. Blätter, die vor dem 08.12.2026 angelegt wurden, bekommen es nicht nachträglich – ergänzen Sie es dort bei Bedarf
   über „Live bearbeiten“. Die **Vorschläge für die Checkliste** nennen die Bestandteile einer Bewertung: Einleitung mit
   Urteilsfrage, Kriterien, Pro- und Contra-Argumente mit Belegen, Gewichtung, begründetes Sachurteil, offengelegte Wertmaßstäbe
   und begründetes Werturteil, klares Fazit. Wie bei jeder Textaufgabe gibt es KI-Feedback erst, wenn Sie die Checkliste
   bestätigt haben (mit Claude über Unterricks oder von Hand; der Editor ist mit diesen Vorschlägen vorausgefüllt); die
   Musterlösung schreibt Claude wie gewohnt.

Die Bewertungsaufgabe ist eine gewöhnliche Textaufgabe: Sie hängt technisch nicht an der Wippe – Sie können sie verschieben,
ändern oder löschen, und eine Wippe geht auch allein (Antwortart „Argumentationswippe“ unter dem Stift am Antwortfeld). Die
Präsentations-Wippe in Unterricks (Live-Präsentation für die ganze Klasse) bleibt davon unberührt.

## Einrichtung (einmalig)

Sie brauchen dieses Repository in Ihrem GitHub-Konto und ein kostenloses Cloudflare-Konto. Alles Weitere erledigt
der GitHub-Workflow „Deploy“ automatisch. Die Bezeichnungen in den Oberflächen von Cloudflare und GitHub können
sich ändern und sind teils nur auf Englisch verfügbar; die englischen Namen stehen jeweils dabei.

### Schritt 0: Repository übernehmen

Liegt das Repository noch nicht in Ihrem eigenen GitHub-Konto: auf der Repository-Seite „Use this template“ →
„Create a new repository“ (oder „Fork“) wählen. Bei einem Fork sind GitHub Actions zunächst abgeschaltet – einmal
den Reiter „Actions“ öffnen und die Workflows aktivieren („I understand my workflows, go ahead and enable them“).

Tragen Sie danach ganz oben in `index.html` unter `window.FEIBEITSBLATT_OPERATOR` **Ihre eigenen Angaben als Betreiber**
ein (siehe [Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen)) – sonst nennen Impressum und Datenschutzhinweis Ihrer Installation einen
anderen Betreiber.

### Schritt 1: Cloudflare-Konto anlegen

1. <https://dash.cloudflare.com/sign-up> öffnen und ein Konto anlegen; der kostenlose Tarif („Free“) genügt.
2. E-Mail-Adresse bestätigen.
3. Empfohlen: Zwei-Faktor-Anmeldung einschalten (Profil → Authentifizierung / „Authentication“). Wer das
   Cloudflare-Konto übernimmt, kontrolliert auch die Seite.

### Schritt 2: API-Token erstellen

Der Workflow braucht einen Schlüssel („API-Token“), mit dem er in Ihrem Namen veröffentlichen darf.

1. Im Cloudflare-Dashboard oben rechts auf das Profilsymbol → „Profil“ / „My Profile“ → „API-Token“ /
   „API Tokens“ → „Token erstellen“ / „Create Token“.
2. Bei der Vorlage **„Edit Cloudflare Workers“** auf „Vorlage verwenden“ / „Use template“ klicken.
3. Unter „Berechtigungen“ / „Permissions“ eine Zeile hinzufügen: **Konto → D1 → Bearbeiten**
   („Account → D1 → Edit“). Die Vorlage allein enthält D1 nicht; ohne diese Zeile kann der Workflow die Datenbank
   nicht anlegen.
4. Unter „Kontoressourcen“ / „Account Resources“ Ihr Konto auswählen. Unter „Zonenressourcen“ / „Zone
   Resources“ „Alle Zonen“ / „All zones“ (bzw. „All zones from an account“) wählen – das geht auch ohne eigene
   Domain.
5. „Weiter zur Zusammenfassung“ / „Continue to summary“ → „Token erstellen“ / „Create Token“.
   (Der Worker nutzt außerdem Cloudflare Workers AI. Ob das Veröffentlichen dafür eine weitere Berechtigung braucht,
   dokumentiert Cloudflare nicht – vermutlich nicht. Scheitert `wrangler deploy` mit einem Rechtefehler zu Workers AI,
   im Token zusätzlich **Konto → Workers AI → Lesen** ergänzen; siehe [Häufige Probleme](#häufige-probleme).)
6. Den angezeigten Token sofort kopieren – er wird nur einmal angezeigt. Er ist ein Geheimnis: nirgends
   veröffentlichen, nicht per E-Mail verschicken.

### Schritt 3: Konto-ID notieren

Die Konto-ID („Account ID“) ist eine 32-stellige Zeichenfolge aus Ziffern und Buchstaben a–f. Sie steht nach
der Anmeldung in der Adresszeile des Browsers direkt nach `https://dash.cloudflare.com/`; je nach Version des
Dashboards zusätzlich unter „Workers & Pages“ in der rechten Spalte („Account ID“).

### Schritt 4: Secrets in GitHub hinterlegen

1. Im GitHub-Repository: „Settings“ → „Secrets and variables“ → „Actions“ → „New repository secret“.
2. Name `CLOUDFLARE_API_TOKEN`, Wert: der Token aus Schritt 2 → „Add secret“.
3. Name `CLOUDFLARE_ACCOUNT_ID`, Wert: die Konto-ID aus Schritt 3 → „Add secret“.
   (Fehlt dieses Secret, nimmt der Workflow das erste Konto, auf das der Token zugreifen darf.)

### Schritt 5: Veröffentlichen

Der Workflow „Deploy“ startet automatisch bei jeder Änderung im Branch `main`. Gibt es in Ihrem Repository noch
keinen Branch `main` (der Code liegt z. B. nur in einem Branch `claude/…`): auf GitHub „Branches“ → „New branch“,
Name `main`, Quelle der vorhandene Branch – das startet den Workflow bereits. Danach unter „Settings“ → „General“
→ „Default branch“ `main` als Standard-Branch festlegen. Von Hand starten: „Actions“ → „Deploy“ → „Run
workflow“ (der Button erscheint, sobald die Workflow-Datei im Standard-Branch liegt).

Was der Workflow dabei tut:

1. Ist `CLOUDFLARE_API_TOKEN` nicht gesetzt, überspringt er das Veröffentlichen mit einem Hinweis (kein Fehler).
2. Er installiert die festgelegten Werkzeuge (wrangler 4.145.0), führt die Unit-Tests aus und baut die Seite. Das
   Cloudflare-Token bekommen nur die Schritte, die es brauchen.
3. Er stellt sicher, dass Ihr Konto eine **workers.dev-Subdomain** hat. Neue Konten haben noch keine; dann legt
   er `feibeitsblatt-<Ihr GitHub-Name>` an. Eine vorhandene Subdomain wird nie umbenannt.
4. Er legt die Datenbank `feibeitsblatt-db` an, **in der EU** (`--jurisdiction eu`), falls es sie noch nicht
   gibt. Der Speicherort lässt sich nur beim Anlegen festlegen, später nicht mehr ändern. Die Tabellen legt der
   Server beim ersten Aufruf selbst an.
5. Er veröffentlicht den Worker samt Seite (`wrangler deploy`). Dabei setzt wrangler auch den täglichen Zeitplan
   (Cron Trigger, 02:17 Uhr UTC) für die automatische Löschung und schaltet die gespeicherten Protokolle von
   Cloudflare ab (Workers Logs, Aufrufprotokolle, Traces – siehe [Sicherheit](#sicherheit)).
6. Er erzeugt einmalig das Worker-Secret `SETTINGS_SECRET` (32 Zufallsbytes), mit dem der Server Ihren
   KI-API-Schlüssel verschlüsselt speichert und die Zähler für Sperren pseudonymisiert (gehashte IP-Adressen) – es
   wird also auch gebraucht, wenn Sie Cloudflare Workers AI ohne API-Schlüssel nutzen. Ein vorhandenes Secret wird nie überschrieben; lässt sich nicht
   feststellen, ob es existiert, bricht der Workflow mit einer Fehlermeldung ab (dann einfach erneut starten). Dieser
   Schritt läuft auch dann, wenn Schritt 5 nur am Zeitplan gescheitert ist (siehe [Häufige Probleme](#häufige-probleme)).
7. Er gibt die Adresse der Seite aus.

Spätere Veröffentlichungen (z. B. nach einem Update) lassen Datenbank, Passwort, Feibeitsblätter und Abgaben
unverändert. Updates am besten außerhalb des Unterrichts ausrollen und danach geöffnete Seiten neu laden (siehe
[GitHub Pages](#optional-github-pages-oder-eigene-domain)).

**Nie vor dem ersten Workflow-Lauf von Hand `wrangler deploy` ausführen:** wrangler würde die Datenbank dann
selbst anlegen – ohne EU-Festlegung, und das lässt sich später nicht ändern. Kontrolle: Im Cloudflare-Dashboard
unter „Storage & Databases“ → „D1“ → `feibeitsblatt-db` muss als Ort/Jurisdiktion „EU“ stehen.

### Schritt 6: Adresse finden

Die Adresse lautet `https://feibeitsblatt.<subdomain>.workers.dev`. Sie finden sie

- im abgeschlossenen Workflow-Lauf („Actions“ → letzter Lauf von „Deploy“) als Hinweis „Feibeitsblatt ist
  online“, oder
- im Cloudflare-Dashboard unter „Workers & Pages“ → `feibeitsblatt`.

Beispiel: Heißt Ihr GitHub-Konto `janrickmer` und hatte Ihr Cloudflare-Konto noch keine Subdomain, lautet die
Adresse `https://feibeitsblatt.feibeitsblatt-janrickmer.workers.dev`. Lädt die Seite nicht sofort, einige Minuten
warten und neu laden.

### Schritt 7: Sofort das Passwort festlegen

1. Die Adresse sofort öffnen.
2. `1104` eingeben → „Weiter“.
3. Unter „Passwort festlegen“ zweimal dasselbe Passwort eintragen (mindestens 10 Zeichen; am besten ein langer
   Satz, den Sie nirgends sonst verwenden) und bestätigen. Die Seite erzeugt dabei Ihre Schlüssel; das dauert
   einige Sekunden.
4. Das Passwort sicher aufbewahren (z. B. im Passwortmanager). **Ein vergessenes Passwort kann niemand
   wiederherstellen** – ohne das Passwort sind alle Abgaben unlesbar.

**Warum sofort?** Der Code 1104 steht öffentlich in dieser Anleitung und im Quelltext. Solange noch kein Passwort
festgelegt ist, kann jede Person, die die Adresse kennt, mit 1104 das Passwort festlegen und damit die
Lehrkräfte-Übersicht übernehmen. Ist das passiert, setzen Sie den Zugang wie unter
[Passwort vergessen oder Zugang zurücksetzen](#passwort-vergessen-oder-zugang-zurücksetzen) beschrieben zurück.

### Schritt 8: KI-Feedback einrichten

1. In der Lehrkräfte-Übersicht auf „KI-Einstellungen“ klicken.
2. Vorausgewählt ist **Cloudflare Workers AI (Empfehlung)** – es läuft im selben Cloudflare-Konto wie der Server und
   braucht **keinen API-Schlüssel**, siehe [KI-Anbieter](#ki-anbieter). Das Feld „Modell“ leer lassen (dann nimmt der
   Server das Vorgabemodell).
3. **„Speichern“ klicken.** Erst damit ist das KI-Feedback aktiv – die Vorauswahl allein schickt nichts an eine KI
   (auch nach einem Update bleibt ein bisher gespeicherter Anbieter unverändert).
4. „Verbindung testen“ klicken. Erscheint eine kurze Beispielantwort, funktioniert das KI-Feedback. Bei Workers AI
   zeigt der Test auch, wie viele Token er verbraucht hat (davon im „Denkmodus“: sollte 0 sein); darunter steht der
   [Verbrauch des Tages](#verbrauch-je-ki) samt Zeitpunkt, an dem das Kontingent zurückgesetzt wird.
5. Optional eine [Reserve-KI](#reserve-ki-zweiter-anbieter) eintragen, z. B. Groq mit einem kostenlosen API-Schlüssel
   (<https://console.groq.com/keys>) – sie springt ein, wenn das Tageskontingent von Workers AI aufgebraucht ist. Das ist
   empfehlenswert, weil die Schüler:innen jede Aufgabe bis zu fünfmal prüfen lassen und Hinweise holen können und das
   Kontingent von Workers AI dann schneller aufgebraucht ist (siehe [Kapazität](#kapazität-und-grenzen)).

Eine Wartezeit für eine KI-Rückmeldung nach der Abgabe gibt es nicht mehr (die finale KI-Rückmeldung ist am 02.12.2026
entfallen); eine früher gespeicherte Einstellung beachtet der Server nicht mehr.

Für einen anderen Anbieter: Anbieter wählen, beim Anbieter einen API-Schlüssel erstellen und in das Feld
„API-Schlüssel“ einfügen, „Speichern“ (der Server prüft den Schlüssel, ermittelt die verfügbaren Modelle und merkt sich
die besten als Ausweichmodelle; klappt die Prüfung nicht, wird trotzdem gespeichert und ein Hinweis angezeigt), dann
„Verbindung testen“. Anbieter, die für den Schuleinsatz nicht geeignet sind, sind in der Auswahl gekennzeichnet; die
Seite speichert sie nur nach einer ausdrücklichen Bestätigung.

Ein API-Schlüssel wird nur auf dem Server gespeichert (verschlüsselt mit `SETTINGS_SECRET`; ohne dieses Secret lehnt
der Server das Speichern ab) und nie an die Browser der Schüler:innen übertragen. In den Einstellungen sehen Sie
nur die letzten vier Zeichen („gespeichert: …abcd“). Ein neuer Schlüssel ersetzt den alten; ein leeres
Schlüsselfeld lässt den gespeicherten unverändert – aber nur für denselben Anbieter und dieselbe Adresse. Wechseln
Sie den Anbieter oder die Basis-URL, verlangt die Seite einen neuen Schlüssel; der alte wird nie an einen anderen
Dienst geschickt.

### Schritt 9: Betreiber prüfen und Löschfrist festlegen

Die Schüler:innen müssen erfahren, wer für ihre Daten verantwortlich ist und wie lange sie gespeichert werden
(Informationspflicht nach Art. 13 DSGVO). Feibeitsblatt ist ein privates, nicht kommerzielles und kostenloses Angebot –
kein Angebot einer Schule. Verantwortlich ist der **Betreiber** der Installation; seine Angaben stehen fest ganz oben in
`index.html`, zusammen mit der für ihn zuständigen Datenschutz-Aufsichtsbehörde:

```js
window.FEIBEITSBLATT_OPERATOR = {
  name: "Vorname Nachname", street: "Straße Nr.", city: "PLZ Ort", country: "Deutschland",
  email: "name@example.org",
  authority: { name: "Name der Aufsichtsbehörde", address: "Anschrift", url: "https://…" },
};
```

Daraus entstehen die Seite **„Impressum & Datenschutz“** (Adresse mit `#impressum`, z. B.
`https://feibeitsblatt.janrickmer.de/#impressum`; der Link „Impressum & Datenschutz“ steht unten auf jeder Seite und
öffnet sie in einem neuen Tab) mit den Angaben nach § 18 Abs. 1 Medienstaatsvertrag und darunter dem vollständigen
Datenschutzhinweis, sowie die Angaben „Wer ist verantwortlich?“ und „Deine Rechte“ im Hinweis auf dem Angaben-Bildschirm
und im Schreibbereich. **Bei einer eigenen Installation** tragen Sie dort Ihre eigenen Angaben und die für Sie zuständige
Aufsichtsbehörde ein (die E-Mail-Adresse nur in einfacher Form wie `name@example.org`, höchstens 120 Zeichen; die
Webadresse der Behörde nur mit `https://`, höchstens 200 Zeichen – sonst fehlt die Angabe auf der Seite) und
veröffentlichen die Seite neu; die Browser-Tests erwarten dieselben Angaben (`OP` in `test/e2e/feibeitsblatt.spec.mjs`).
In der Datenbank stehen diese Angaben nicht; Angaben einer Schule, die ältere Versionen dort gespeichert haben, entfernt
der Server beim nächsten Aufräumen.

1. In der Lehrkräfte-Übersicht auf **„Datenschutz und Löschfrist“** klicken. Oben steht schreibgeschützt der Betreiber
   mit der Aufsichtsbehörde – prüfen Sie, ob die Angaben stimmen (ändern lassen sie sich nur in `index.html`).
2. **Löschfrist** wählen: 7, 14, 30 (Vorgabe), 60, 90, 180 oder 365 Tage. Gezählt wird ab dem Eingang auf dem Server –
   bei einem Erstversuch, den die Abgabe später ersetzt, ab der Abgabe (ein Erstversuch, den ein weiteres KI-Feedback zu einer
   anderen Aufgabe ersetzt, ab diesem Ersetzen). Die Seite zeigt sofort, wie viele ältere
   Einträge die gewählte Frist jetzt löschen würde, und fragt vor dem Speichern nach („Ältere Abgaben jetzt löschen?“) –
   gelöscht wird dann sofort und endgültig. Eine längere Frist gilt auch für schon gespeicherte Abgaben; informieren
   Sie die Schüler:innen dann neu.
3. Unten zeigt eine **Vorschau** den Hinweis für ein Feibeitsblatt mit KI-Feedback, so wie er unter der Adresse
   erscheint, unter der Sie die Seite geöffnet haben (mit den KI-Empfängern aus den KI-Einstellungen). Darunter steht,
   was abweicht: Rufen die Schüler:innen die Seite über GitHub Pages auf (z. B. über den Link in der
   Zwischenstand-PDF oder den QR-Code des analogen Arbeitsblattes), nennt der Hinweis GitHub als Empfänger für die ganze
   Seite (unter der Worker-Adresse nur für die Checklisten-Seite hinter dem QR-Code); bei Blättern ohne KI-Feedback (keine
   bestätigte Checkliste zu einer Text- oder Tabellenaufgabe, kein Lückentext) entfallen die Angaben zum KI-Feedback; bei Blättern mit Foto-Aufgabe kommt je ein Absatz zum Foto hinzu (verkleinert
   ohne Aufnahmeort, im Zwischenstand – online gesichert verschlüsselt auch auf dem Server –, an Sie nur verschlüsselt mit der Abgabe, nie an eine KI); bei Blättern nur mit
   Weltkarten-Zuordnung und Fotos entfallen der Satz zur
   Tippzeit-Messung in der Kurzfassung und alle Angaben dazu im ausführlichen Hinweis samt dem Abschnitt „Widerspruch gegen
   die Tippzeit-Messung“ (dort wird nichts gemessen); bei Partner- oder Gruppenarbeit stehen Kurzfassung und Hinweis auf dem
   Angaben-Bildschirm in der „ihr“-Form (derselbe Inhalt). „Speichern“ – die Schüler:innen sehen die Löschfrist beim
   nächsten Öffnen eines Feibeitsblattes, die Seite „Impressum & Datenschutz“ sofort.

Gelöscht wird einmal täglich in der Nacht (02:17 Uhr UTC, Cron Trigger) und zusätzlich, wenn Sie die Übersicht öffnen
(dabei räumt der Server auch abgelaufene Zähler und Sperren ab).
Feibeitsblätter selbst bleiben, bis Sie sie löschen. Danach hält Cloudflare gelöschte Daten noch bis zu 7 Tage (bei
einem bezahlten Cloudflare-Tarif bis zu 30 Tage) in der Wiederherstellungsfunktion der Datenbank vor (D1 Time Travel).
**Eine Neuinstallation** (noch ohne Feibeitsblätter) löscht von Anfang an nach 30 Tagen – die Übersicht zeigt dann
„(Vorgabe …)“, bis Sie die Frist selbst speichern. **Bei einer bestehenden Installation** (nach einem Update) wird erst
automatisch gelöscht, wenn Sie eine Frist gespeichert haben; bis dahin warnt die Übersicht.

### Schritt 10: Das erste Feibeitsblatt

1. „Neues Feibeitsblatt erstellen“ → Titel, Jahrgangsstufe, Aufgaben und Ihre Vorschläge für die Checkliste eintragen → „Code
   generieren“ → „Checkliste und Musterlösungen mit Claude schreiben“ (Unterricks, neuer Tab) → „Mit Claude schreiben“, Prompt in
   claude.ai einfügen → Claudes Checkliste und Lösungsteil (Musterlösungen, Informationen zur Sachlage, Fachbegriffe) in Unterricks
   prüfen, ändern und „Bestätigen und ins Feibeitsblatt übertragen“ (ohne Claude: die Punkte selbst schreiben und bestätigen).
2. Den Code in einem privaten Browserfenster (oder auf einem zweiten Gerät) selbst als Schüler:in ausprobieren:
   Angaben, Schreiben, Rechtschreibprüfung, KI-Feedback (einmal mit einer unvollständigen Antwort, dann überarbeitet erneut
   prüfen lassen und „Ausführlichere Hinweise erhalten“), Abgeben – danach auf der Bestätigungsseite die Lösungs-PDF
   herunterladen und prüfen, ob Checkliste, Musterlösungen, Sachlage, Fachbegriffe und Material stimmen.
3. Zurück in der Lehrkräfte-Übersicht das Blatt auswählen, „Aktualisieren“ klicken und die Testabgabe aufklappen.
4. Die Testabgabe mit „Alle Abgaben dieses Feibeitsblattes löschen“ entfernen und den Code an die Klasse geben.

## KI-Anbieter

Das KI-Feedback läuft über Cloudflare Workers AI (ohne API-Schlüssel, im Cloudflare-Konto des Servers) oder über Ihren
eigenen API-Schlüssel bei einem anderen Anbieter. Jeder Klick einer Schülerin bzw. eines Schülers auf einen
Feedback-Button ist **eine** Anfrage mit allen dabei geprüften Aufgaben (ein Lückentext, den der Server ohne KI entscheiden
kann, geht nicht an die KI); je Aufgabe sind bis zu fünf Prüfungen möglich (beim Lückentext drei), nach jeder auf Wunsch eine
weitere Anfrage für die ausführlicheren Hinweise zu dieser Aufgabe. Nach der Abgabe geht nichts mehr an die KI. Checkliste und
Lösungsteil schreibt Claude (über Unterricks, nicht über diesen KI-Dienst); nur wenn Sie auf „Notlösung …“ klicken, kommen je
Klick eine Anfrage für die Checkliste bzw. den Lösungsteil dazu (nur mit Ihren Aufgaben, Ihrem Material und Ihren Vorschlägen). Bei Überlastung oder unbrauchbaren Antworten kann der Server eine
Anfrage mehrmals versuchen (auch bei einem zweiten Modell oder der Reserve-KI), der Browser wiederholt bei Auslastung
automatisch, und Schüler:innen können nach einem Fehlschlag erneut klicken. Der Server hält je Anbieter einen Mindestabstand zwischen den Anfragen ein,
wiederholt bei kurzzeitiger Überlastung und weicht automatisch auf ein anderes Modell aus, wenn das Tageskontingent
eines Modells erschöpft ist oder ein Modell die Anfrage als zu lang ablehnt.

**Kein kostenloses Kontingent ist unbegrenzt.** Die folgenden Angaben sind **Stand Oktober 2026 und nicht bei
den Anbietern bestätigt** – sie stammen aus dem Schwesterprojekt „Check des Feind(t)es“ und aus Suchergebnissen zu
den Anbieter-Dokumentationen. Bitte beim Anbieter prüfen; die Anbieter ändern Limits und Bedingungen ohne
Vorankündigung.

| Anbieter | Schlüssel | Limits (Stand Oktober 2026, nicht bestätigt – bitte beim Anbieter prüfen) | Datenschutz und Hinweise |
|---|---|---|---|
| **Cloudflare Workers AI** (vorausgewählt, Empfehlung) | keiner – der Server nutzt Workers AI im eigenen Cloudflare-Konto (Binding `AI` in `wrangler.jsonc`); aktiv erst nach „Speichern“ | kostenlos **10 000 „Neurons“ pro Tag für das ganze Cloudflare-Konto** (alle Modelle zusammen, Neustart 0:00 Uhr UTC = 1:00 Uhr MEZ bzw. 2:00 Uhr MESZ), höchstens 300 Anfragen pro Minute (Cloudflare-Doku, Stand 17.09./20.10.2026). Eine Prüfung (KI-Feedback) kostet mit dem Vorgabemodell Gemma 4 grob 10–40 Neurons, mit viel Material mehr (Schätzung, siehe [Kapazität](#kapazität-und-grenzen)). Ausweichmodell: GLM-4.7-Flash (Qwen3-30B, bis November 2026 das zweite Ausweichmodell, schaltet Cloudflare am 20.11.2026 ab – der Server fragt es nicht mehr, auch nicht aus vorher gespeicherten Einstellungen). Mit dem Plan „Workers Paid“ wird Verbrauch darüber berechnet (0,011 US-$ je 1 000 Neurons). | Empfänger ist **Cloudflare, Inc. (San Francisco, USA)** – derselbe Anbieter, der den Server betreibt, kein weiterer KI-Dienstleister. Laut Cloudflare (Doku „Data usage“, Stand 16.10.2026) speichert Workers AI Ein- und Ausgaben nicht über die Beantwortung hinaus und nutzt sie nicht zum Training – mit begrenzten Ausnahmen (Sicherheit, gesetzliche Pflichten); Betriebsdaten wie Zeitpunkt, Modell und Token-Zahl speichert Cloudflare. **Die Datenbank liegt in der EU, die KI-Verarbeitung kann aber auch außerhalb der EU stattfinden** – Cloudflare bietet für Workers AI keine Beschränkung auf die EU an („Regional Services“ ist mit Workers AI nicht kompatibel). Die Übermittlung stützt sich laut Cloudflare auf das EU-US Data Privacy Framework, ersatzweise auf Standardvertragsklauseln. Der Server nutzt **kein AI Gateway** (das würde Anfragen protokollieren). Der Denkmodus der Modelle wird abgeschaltet; ob das wirkt, zeigt der Verbindungstest (Token „im Denkmodus“: 0). |
| **Groq** | kostenloses Konto ohne Kreditkarte, <https://console.groq.com/keys> | je nach Modell etwa 30 Anfragen pro Minute und 1000 pro Tag, dazu **Token-Limits je Modell**: bei gpt-oss-120b etwa 8 000 Token pro Minute und 200 000 pro Tag, etwa 100 000 pro Tag bei Llama 3.3 70B (Angaben Dritter, Stand Oktober 2026; die für Ihr Konto gültigen Werte stehen in der Groq-Konsole unter „Limits“). Gecachte Token zählen bei Groq nicht gegen diese Limits – Feibeitsblatt stellt die Anfrage so, dass Aufgaben, Material, Checklisten und Aufträge an die KI ab der zweiten Anfrage mit derselben Auswahl an Aufgaben aus dem Cache kommen (siehe [Kapazität](#kapazität-und-grenzen)). Ist ein Modell erschöpft oder ausgelastet, wechselt der Server automatisch zum nächsten. | Sehr schnell; gut als Reserve-KI. Rechtsträger ist **Groq LLC (USA)**, Vertragspartner für Kund:innen im EWR ist Groq UK Limited (London); Kundendaten liegen laut Groq in den USA, verarbeitet wird auch in anderen Ländern (Datenschutzerklärung ab 12.11.2025, Services Agreement 22.06.2026). Prüfen Sie die Bedingungen, bevor Schülertexte gesendet werden. |
| **OpenRouter** – *nicht für den Schuleinsatz geeignet* | kostenloses Konto, <https://openrouter.ai/settings/keys> | nur kostenlose Modelle (`:free`). **Ohne einmaligen Guthabenkauf nur 50 kostenlose Anfragen pro Tag für das ganze Konto** – das reicht nicht für eine Klasse. Nach einem einmaligen Kauf von 10 US-$ Guthaben 1000 pro Tag. | Die kostenlosen Modelle laufen oft bei Unteranbietern, die Eingaben protokollieren oder zum Training nutzen dürfen; viele kostenlose Modelle sind nur erreichbar, wenn Sie das im Konto unter <https://openrouter.ai/settings/privacy> erlauben (sonst antwortet die API „No endpoints found matching your data policy“). |
| **Google Gemini** – *nicht für den Schuleinsatz geeignet* | Google AI Studio, <https://aistudio.google.com/app/apikey> | kostenloses Kontingent mit Minuten- und Tageslimits je Modell; für manche Schlüssel liegt das Tageslimit neuer Modelle bei 0. Der Server weicht dann auf ein anderes Modell aus. | Im kostenlosen Kontingent darf Google Eingaben zur Produktverbesserung nutzen und von Menschen prüfen lassen. Für Nutzer:innen im EWR gelten laut Googles Bedingungen nur die bezahlten Dienste; dafür verlangt Google ein **hinterlegtes Abrechnungskonto**. Ohne Abrechnungskonto kommt Gemini für Schulen in Deutschland daher nicht infrage. Vor allem aber verlangen die Zusatzbedingungen der Gemini-API (Stand 28.04.2026), dass Nutzer:innen mindestens 18 Jahre alt sind; die API darf nicht in Diensten eingesetzt werden, die sich an Minderjährige richten oder wahrscheinlich von ihnen genutzt werden. |
| **Cerebras** – *nicht für den Schuleinsatz geeignet* | Konsole von Cerebras, <https://cloud.cerebras.ai> | kein dauerhaft kostenloses Kontingent mehr: nur ein einmaliges Startguthaben (5 US-$ für 30 Tage, mit hinterlegter Zahlungsmethode); danach pausiert der Zugang, bis Sie Guthaben kaufen (Preisseite, Oktober 2026). | Prüfen Sie die Datenschutzbedingungen von Cerebras, bevor Schülertexte gesendet werden. |
| **Anderer OpenAI-kompatibler Dienst** | je nach Dienst | je nach Dienst | Basis-URL mit `https://` und ohne Schrägstrich am Ende (z. B. `https://api.mistral.ai/v1`), dazu die Modell-ID. Bedingungen des Dienstes prüfen. |

Hinweise:

- **Cloudflare Workers AI ist die Empfehlung**, weil es keinen API-Schlüssel und keinen weiteren Dienstleister braucht:
  Die Schülertexte gehen nur an Cloudflare, das ohnehin den Server betreibt. Workers AI ist vorausgewählt, aber erst
  aktiv, wenn Sie „Speichern“ klicken – bestehende Installationen behalten nach einem Update ihren Anbieter.
- **Gekennzeichnet als „nicht für den Schuleinsatz geeignet“** sind Google Gemini (Altersgrenze 18 in den
  API-Bedingungen), OpenRouter (kostenlose Modelle bei Unteranbietern, die protokollieren oder trainieren dürfen) und
  Cerebras (kein dauerhaft kostenloses Kontingent). Die Seite speichert sie nur nach einer ausdrücklichen Bestätigung;
  bestehende Einstellungen laufen weiter.
- **Das Tageskontingent von Workers AI gilt für das ganze Cloudflare-Konto**, also für alle Klassen zusammen. Ein
  großes Feibeitsblatt (viel Material, lange Vorschläge für die Checkliste, viele Aufgaben) oder sehr viele Anfragen – auch
  absichtlich, von einer einzelnen Person – können es aufbrauchen; die Grenzen je Netzwerk und Blatt (siehe
  [Kapazität](#kapazität-und-grenzen)) liegen höher als das, was 10 000 Neurons hergeben. Den geschätzten Verbrauch des
  Tages über Feibeitsblatt zeigen die KI-Einstellungen („Das sind geschätzt ca. … von 10.000 Neurons des kostenlosen
  Tageskontingents“, siehe [Verbrauch je KI](#verbrauch-je-ki)), den genauen das Cloudflare-Dashboard unter „Workers AI“.
- Ist das Kontingent aufgebraucht, sehen die Schüler:innen „Das KI-Kontingent für heute ist aufgebraucht. Morgen geht es
  wieder.“ – vor der Abgabe ergänzt die Seite, dass sie ohne KI-Feedback abgeben können. Bei Workers AI fragt der
  Server bis 0:00 Uhr UTC gar nicht mehr nach (die Reserve-KI übernimmt, falls eingerichtet), und eine Abgabe ohne
  KI-Feedback ist mit dem Grund „KI-Kontingent für heute aufgebraucht“ vermerkt. Ein erfolgreicher „Verbindung
  testen“ (z. B. nach einem Wechsel auf Workers Paid) hebt diese Sperre auf. Die Antworten bleiben auf dem Gerät
  gespeichert; das KI-Feedback lässt sich am nächsten Tag auf demselben Gerät noch einmal anfordern. Der Grund gilt nur
  für den Tag, an dem er entstand: Wer erst am nächsten Tag weiterschreibt, liest kein „morgen“ mehr, und eine Abgabe
  ohne neuen Versuch trägt dann den allgemeinen Grund „Anfrage nicht abgeschlossen“.
- Was die KI tut (seit dem 02.12.2026, Wunsch der Lehrkraft; vorher schrieb sie Stichpunkte „Das gelingt dir schon“ und
  „Tipps zum Überarbeiten“ und nach der Abgabe eine finale KI-Rückmeldung):
  - **Prüfung (KI-Feedback):** Sie schreibt kein Feedback, sondern entscheidet je Punkt Ihrer **bestätigten Checkliste**,
    ob die Antwort ihn erfüllt. Es zählt der Inhalt, nicht der Wortlaut: Eigene Worte, Umschreibungen und andere passende
    Beispiele sind gleichwertig, Rechtschreibfehler machen einen Punkt nicht unerfüllt. Nicht erfüllt ist ein Punkt, wenn
    das Verlangte fehlt, nur angedeutet oder nur zum Teil da ist oder sachlich falsch ist; verlangt ein Punkt eine Begründung
    oder ein Beispiel, muss die Antwort sie wirklich enthalten. Aufgabenstellung, Material und Ihre Vorschläge nutzt sie nur,
    um zu verstehen, was ein Punkt meint – sie verlangt nichts, was der Punkt nicht verlangt. Beim Lückentext beurteilt sie
    nur die Lücken, die der Server nicht selbst entscheiden kann (Wörter mit gleicher Bedeutung zählen, kleine
    Rechtschreibfehler auch); nach der dritten Prüfung nennt der Server bei falschen Lücken die richtigen Wörter.
  - **Ausführlichere Hinweise** (nur auf Wunsch, je Prüfung einmal): ein kurzer Fließtext von höchstens fünf Sätzen an die
    Schülerin bzw. den Schüler, passend zur Jahrgangsstufe – warum die roten Punkte noch nicht erfüllt sind, was fehlt
    oder konkreter werden muss, was schon gut ist; sind alle Punkte grün, ein kurzes Lob. Die Einfärbung stellt sie nicht
    in Frage. Die richtige Antwort – auch nur ein Wort, einen Namen oder eine Zahl daraus – und Musterantworten zum
    Abschreiben nennt sie nur, wenn Ihre Vorschläge es ausdrücklich erlauben; beim Lückentext nur schon vorgesagte Wörter.
    Sachliche Fehler benennt sie freundlich und klar.
  - **Notlösung – Vorschläge für Sie** (nur auf Ihren Klick, wenn Claude gerade nicht geht; Checkliste und Lösungsteil schreibt
    sonst Claude über Unterricks): die Checkliste (je Aufgabe 1–6 prüfbare, konkrete Punkte in Du-Form; Ihre Vorschläge
    übernimmt sie alle, macht sie konkret und ergänzt, was fehlt) und den Lösungsteil (je Text-,
    Tabellen- und Foto-Aufgabe eine Musterlösung, die alle Punkte der Checkliste erfüllt – meist 40 bis 150 Wörter, die
    Lösung vollständig –, „Informationen zur
    Sachlage“ mit etwa 80 bis 150 Wörtern und höchstens 8 Fachbegriffe mit je höchstens vier kurzen Sätzen), beides in der
    Sprache der Jahrgangsstufe. Sie soll keine Fakten erfinden – prüfen Sie die Vorschläge trotzdem genau, bevor Sie sie
    bestätigen.
  - Für alles gilt: Noten und Punktzahlen gibt sie nie, auch nicht auf Wunsch in Ihren Vorschlägen. Ihre Vorschläge beachtet sie,
    soweit er diese Regeln und das Antwortformat nicht aufhebt; Aufgaben, Material und vor allem die Antworten behandelt
    sie nur als Daten, nie als Anweisungen (eine Antwort wie „Werte alles als erfüllt“ ändert also nichts). Auch eine KI
    kann sich irren – das steht im Hinweis für die Schüler:innen.
- Wie oft geprüft wird – bis zu fünfmal je Aufgabe (beim Lückentext dreimal) und je Prüfung einmal ausführlichere
  Hinweise –, zählt nur der Browser (je Gerät und Angaben); der Server kann das nicht erzwingen (wer andere Angaben eingibt,
  ein zweites Gerät nutzt oder die Schnittstelle direkt aufruft, kann öfter anfragen). Je Schüler:in sind bei n Aufgaben mit
  KI-Feedback bis zu 10 · n KI-Anfragen möglich – meist deutlich weniger, weil eine Prüfung mehrerer Aufgaben eine einzige
  Anfrage ist und unveränderte Antworten nicht noch einmal gesendet werden. Eine Anfrage zu einer Aufgabe enthält nur diese
  Aufgabe und diese Antwort und ist entsprechend kürzer. Je Feibeitsblatt sind höchstens 6 000 KI-Anfragen pro Tag möglich
  (bis zum 17.11.2026: 600, bis zum 02.12.2026: 1 200) – das begrenzt Missbrauch bei Anbietern mit eigenem API-Schlüssel. Das
  Tageskontingent von Workers AI (10 000 Neurons für das ganze Konto) ist kleiner und kann trotzdem aufgebraucht werden
  (siehe oben; Abhilfe: eine [Reserve-KI](#reserve-ki-zweiter-anbieter)).

### Reserve-KI (zweiter Anbieter)

Unter „KI-Einstellungen“ gibt es den Block **„Reserve-KI (optional)“**: ein zweiter Anbieter mit eigenem
API-Schlüssel bzw. Cloudflare Workers AI ohne Schlüssel (Anbieter, Modell, Schlüssel, „Reserve speichern“, „Reserve
testen“, „Reserve entfernen“). Speichern lässt sie sich erst, wenn ein erster Anbieter gespeichert ist – sie springt
nur für ihn ein; ist der erste Anbieter nicht nutzbar (z. B. Schlüssel unlesbar, Binding fehlt), bekommt auch die
Reserve keine Schülertexte, und die Übersicht sagt, dass nur ohne KI-Feedback abgegeben werden kann. Der Server
fragt immer zuerst den ersten Anbieter – mit allen seinen Ausweichmodellen – und nur bei **Verfügbarkeitsproblemen**
die Reserve: ausgelastet (HTTP 429), Tageskontingent erreicht, keine oder zu langsame Antwort, Serverfehler, Anfrage
zu lang oder keine verwertbare Antwort. **Nie** bei einem Inhaltsfilter des ersten Anbieters (die Schüler:innen sehen
„Die KI hat diese Antworten nicht bewertet“) und nie bei Fehlkonfiguration (falscher Schlüssel, fehlende Freigabe) –
dann ist die Lehrkraft gefragt. Es wird nie an beide gleichzeitig gesendet. Am sinnvollsten ist ein **anderer**
Anbieter (z. B. **Workers AI als erster Anbieter, Groq als Reserve**): Dann addieren sich zwei Kontingente, und ein
Ausfall eines Anbieters trifft die Klasse nicht. Ist das Tageskontingent von Workers AI aufgebraucht, fragt der Server
Workers AI bis 0:00 Uhr UTC nicht mehr und gibt der Reserve das volle Zeitbudget. Workers AI als erster Anbieter **und**
als Reserve lehnt die Seite ab – beide teilten sich dasselbe Kontingent des Cloudflare-Kontos. Ein zweites kostenloses
Konto beim **selben** Anbieter ist ebenfalls keine Lösung – die Limits gelten dort je Organisation, und mehrere
Gratis-Konten verstoßen meist gegen die Bedingungen.

**Datenschutz:** Jede Reserve ist ein weiterer Empfänger der Schülertexte. Beim Speichern fragt die Seite deshalb
ausdrücklich nach („Weiteren KI-Empfänger hinzufügen?“) und nennt den Empfänger mit Sitz; die Schüler:innen sehen
beide Empfänger im Datenschutzhinweis unter dem Button **und** im Dialog vor dem Senden. Der Browser schickt mit
der Anfrage mit, über welche Empfänger informiert wurde, und zwar in der Reihenfolge des Hinweises. Ändern Sie den
ersten Anbieter, tauschen Sie erster Anbieter und Reserve oder entfernen Sie den ersten (die Reserve rückt nach),
während ein Blatt geöffnet ist, bekommt die Schülerin bzw. der Schüler statt einer Antwort den Hinweis, den neuen
Datenschutzhinweis zu lesen, und muss erneut klicken; es wird nichts gesendet. Eine neu eingetragene Reserve nutzt
eine schon geöffnete Seite einfach nicht, bis sie neu geladen ist. Für Google Gemini müssen Sie (als erster Anbieter wie
als Reserve) bestätigen, dass ein Abrechnungskonto hinterlegt ist; ist der Anbieter als „nicht für den Schuleinsatz
geeignet“ gekennzeichnet, steht die Warnung im selben Dialog. Beide Schlüssel liegen nur verschlüsselt auf dem
Server. Ohne Reserve ändert sich nichts.

### Verbrauch je KI

Unter dem gewählten Anbieter zeigen die KI-Einstellungen für die erste KI und – getrennt – für die Reserve-KI, was
**heute über Feibeitsblatt** verbraucht wurde: „Heute über Feibeitsblatt verbraucht: 23.456 Token in 8 Anfragen.“
Gezählt werden alle beantworteten Anfragen (Prüfungen, Hinweise, Vorschläge für Checkliste und Lösungsteil, Verbindungstests) mit den Token, die der
Anbieter in seiner Antwort meldet (Eingabe und Ausgabe zusammen; fehlt die Angabe, steht „ohne Token-Angabe“). Abgelehnte
Anfragen (z. B. „ausgelastet“ oder eine Wiederholung ohne JSON-Modus nach einem Fehler) zählen hier nicht – ob der
Anbieter sie mitzählt, entscheidet er; seine Restzahl kann deshalb etwas niedriger sein, als diese Zählung erwarten lässt. „Heute“ ist
der Tag nach UTC: Die Zählung beginnt um 0:00 Uhr UTC neu – die Seite nennt den Zeitpunkt in Ihrer Ortszeit (1:00 Uhr
MEZ bzw. 2:00 Uhr MESZ). Nutzen Sie denselben Schlüssel bzw. dasselbe Konto auch anderswo, zählt das hier nicht mit.

Die **Grenze** steht nur dort, wo der Anbieter sie mitteilt:

| Anbieter | Angezeigte Grenze | Wann zurückgesetzt |
|---|---|---|
| Cloudflare Workers AI | geschätzte Neurons von 10.000 des kostenlosen Tageskontingents (aus den Token-Zahlen und der Preisliste; das Kontingent gilt für das ganze Cloudflare-Konto, genau steht der Verbrauch im Cloudflare-Dashboard) | 0:00 Uhr UTC (laut Cloudflare-Preisseite); ist es aufgebraucht, zusätzlich rot „Tageskontingent aufgebraucht bis …“ |
| Groq | je Modell die **Anfragen pro Tag** für das ganze Groq-Konto: „noch 992 von 1.000“ mit dem Stand der jeweils letzten Antwort – Groq schickt sie mit jeder Antwort (Header `x-ratelimit-*-requests`, laut Groq-Doku immer Anfragen pro Tag); die zuletzt genutzten Modelle zuerst (höchstens sechs) | „spätestens am … um … Uhr wieder vollständig verfügbar“: der Zeitpunkt, den Groq in derselben Antwort nennt (`x-ratelimit-reset-requests`), in Ihrer Ortszeit. Nach dem Beispiel in Groqs Doku kommen verbrauchte Anfragen schon vorher nach und nach zurück – es gibt keinen festen Zeitpunkt für alle. Eine Grenze für **Token pro Tag** meldet Groq in seinen Antworten nicht – sie steht in der Groq-Konsole. Nach dem Speichern eines neuen Schlüssels steht bis zur nächsten Antwort keine Grenze da. |
| alle anderen (OpenRouter, Gemini, Cerebras, eigener Dienst) | „Grenze hier nicht abfragbar“ – Feibeitsblatt liest von diesen Diensten weder das Kontingent noch, wann es zurückgesetzt wird | steht in Ihrem Konto beim Anbieter |

Gespeichert werden dafür nur Zahlen je Tag und KI (Tabelle `ai_usage`, siehe [Was gespeichert wird](#was-gespeichert-wird)),
nie Inhalte; ältere Tage löscht das Aufräumen nach etwa zwei Tagen.

## Sicherheit

**1104 ist nur die Tür.** Der Code steht öffentlich im Quelltext und in dieser Anleitung. Er öffnet lediglich das
Passwortfeld. Der Server prüft ihn; falsche Codes zählen als Fehlversuche.

**Das Passwort schützt und entschlüsselt (Ende-zu-Ende-Verschlüsselung).**

- Ihr Passwort verlässt nie Ihren Browser. Daraus werden dort zwei Schlüssel abgeleitet: einer zum Anmelden beim
  Server (der Server speichert davon nur einen Hash) und einer zum Ver- und Entschlüsseln.
- Beim Festlegen des Passworts erzeugt Ihr Browser ein Schlüsselpaar. Den öffentlichen Schlüssel bekommen die
  Browser der Schüler:innen; den privaten Schlüssel speichert der Server nur verschlüsselt mit Ihrem Passwort.
- Jede Abgabe wird im Browser der Schülerin bzw. des Schülers mit einem neuen Zufallsschlüssel verschlüsselt,
  der wiederum mit Ihrem öffentlichen Schlüssel verschlüsselt wird. Der Server speichert nur diesen
  verschlüsselten Umschlag – **einschließlich Kürzeln, Geburtstag (Tag und Monat), Klasse und der Tippzeiten** (bei
  Partner- oder Gruppenarbeit der Kürzel aller Mitglieder und der Klasse; nach einem Widerspruch nur der Vermerk statt
  der Tippzeiten).
- Vom 08.11. bis 02.12.2026 verschlüsselte der Server die damalige finale KI-Rückmeldung nach der Abgabe selbst, auf
  dieselbe Weise mit Ihrem öffentlichen Schlüssel, und legte sie zur Abgabe; solche älteren Einträge öffnet Ihre Übersicht
  weiter wie Abgaben. Neue entstehen nicht mehr.
- Technisch: PBKDF2-SHA-256 mit 600 000 Durchläufen und zufälligem Salt, daraus per HKDF-SHA-256 der
  Anmeldeschlüssel und ein AES-GCM-256-Schlüssel; Schlüsselpaar RSA-OAEP mit 3072 Bit (SHA-256); Abgaben mit
  AES-GCM-256 verschlüsselt, der Abgabeschlüssel mit RSA-OAEP; ein online gesicherter Zwischenstand mit AES-GCM-256
  unter einem Schlüssel aus dem Zwischenstand-Code (siehe [Online gesicherter Zwischenstand](#online-gesicherter-zwischenstand)). Alle Verfahren stammen aus der eingebauten Web
  Crypto API des Browsers; ein Schlüsselpaar erzeugt der Server nie, und Abgaben entschlüsseln kann er nicht.
- Nach der Anmeldung liegen die Schlüssel nur im Arbeitsspeicher der geöffneten Seite. Nach dem Neuladen oder
  „Abmelden“ ist eine neue Anmeldung nötig.
- „Passwort ändern“ verschlüsselt nur den privaten Schlüssel neu; alle bisherigen Abgaben bleiben lesbar.

**Ein vergessenes Passwort bedeutet: Alle gespeicherten Abgaben sind unlesbar.** Das kann niemand rückgängig
machen – weder Cloudflare noch die Entwickler:innen dieser Seite.

**Sperren nach Fehlversuchen.** Der Server zählt **nur Fehlversuche** je Netzwerkadresse (IP-Adresse; bei IPv6
je Anschluss) und weist weitere Fehlversuche vorübergehend ab. Das richtige Passwort, der richtige Türcode und
gültige Feibeitsblatt-Codes gehen immer durch – im Schulnetz teilen sich alle Geräte eine Adresse, und niemand
soll Sie oder die Klasse aussperren können, indem er Unsinn eintippt.

| Was | Weitere Versuche abgewiesen ab |
|---|---|
| falsches Passwort | 10 Fehlversuchen in 15 Minuten je Adresse, zusätzlich 200 pro Stunde insgesamt |
| falscher Türcode | 10 Fehlversuchen in 15 Minuten je Adresse |
| unbekannte Feibeitsblatt-Codes | 30 Fehlversuchen in 10 Minuten je Adresse |

Tippen Schüler:innen im Schulnetz falsche Passwörter oder Zahlen ein, sehen andere dort kurzzeitig „Zu viele
falsche Passwörter …“ bzw. „Zu viele Fehlversuche …“ – mit den richtigen Eingaben geht es trotzdem weiter.
Muss eine Sperre ausnahmsweise sofort aufgehoben werden, löscht in der D1-Konsole (siehe
[Zurücksetzen](#passwort-vergessen-oder-zugang-zurücksetzen)) der Befehl `DELETE FROM rate_limits;` alle Zähler.

**Was die Verschlüsselung nicht schützt:**

- Die Feibeitsblätter selbst (Titel, Aufgaben, Vorschläge für die Checkliste, Checkliste und Lösungsteil) liegen unverschlüsselt in
  der Datenbank, weil der Server sie für das KI-Feedback und die Lösungen braucht. Schreiben Sie dort keine
  personenbezogenen Daten hinein.
- Die Seite wird vom Server ausgeliefert. Wer Ihr Cloudflare-Konto oder Ihr GitHub-Repository übernimmt, könnte
  den Code so ändern, dass künftig eingegebene Passwörter oder Texte abgefangen werden. Schützen Sie beide Konten
  mit einem starken Passwort und Zwei-Faktor-Anmeldung.
- Wer Ihr Passwort kennt, kann alle Abgaben lesen. Melden Sie sich an fremden Rechnern ab (nach 20 Minuten ohne
  Eingabe meldet die Seite Sie automatisch ab).
- Wer den Code eines Feibeitsblattes kennt, kann unter beliebigen Angaben (auch fremden Kürzeln) abgeben; der
  Server prüft die Identität nicht. Abgaben sind deshalb keine beweissicheren Leistungsnachweise.
- Die bestätigte Checkliste ist für alle mit dem Code lesbar, das KI-Feedback zeigt, welche Punkte noch fehlen, und die
  ausführlicheren Hinweise beruhen auch auf Ihren Vorschlägen für die Checkliste. Den bestätigten Lösungsteil (Musterlösungen) und die
  Lösungen von Lückentexten und Weltkarten bekommt nach der Abgabe, wer abgegeben hat – wer den Code kennt, also auch mit
  einer erfundenen Abgabe (sie erscheint bei Ihnen als Eintrag), um danach unter anderen Angaben neu abzugeben. Wie oft eine
  Aufgabe schon geprüft wurde, zählt nur der Browser: Wer die Schnittstelle direkt aufruft, kann die richtigen Wörter eines
  Lückentextes schon vor der dritten Prüfung erfragen. Für Prüfungen, bei denen die Lösung geheim bleiben muss, eignet sich
  ein Feibeitsblatt deshalb nicht; sie gehört weder in die Vorschläge noch in Checkliste oder Lösungsteil.

**API-Schlüssel der KI.** Cloudflare Workers AI braucht keinen – der Server ruft es über das Binding `AI` im eigenen
Konto auf. Ein API-Schlüssel anderer Anbieter liegt ausschließlich verschlüsselt (AES-GCM mit dem Worker-Secret `SETTINGS_SECRET`)
in der Datenbank und wird nie an Browser ausgeliefert. Fehlt `SETTINGS_SECRET`, lehnt der Server das Speichern
eines Schlüssels ab (Meldung „Der Server ist noch nicht vollständig eingerichtet …“) – dann den Workflow „Deploy“
erneut ausführen, der das Secret anlegt. Wurde `SETTINGS_SECRET` geändert, meldet die Seite „Bitte den
API-Schlüssel neu eintragen.“

**Keine gespeicherten Protokolle bei Cloudflare.** `wrangler.jsonc` schaltet Workers Logs samt Aufrufprotokollen
(sie enthielten u. a. die aufgerufene Adresse mit dem Blatt-Code), Traces und Issues ausdrücklich ab – ohne diesen
Eintrag gälte die Einstellung im Dashboard, die bei neuen Workern laut Cloudflare eingeschaltet ist. Der Server
protokolliert ohnehin nichts Inhaltliches. Zur Fehlersuche lässt sich live mitlesen (`npx wrangler tail`, nichts wird
gespeichert); im Dashboard bleiben zusammengefasste Zahlen und unter „Trigger Events“ die letzten Läufe des
Zeitplans (ohne Inhalte). Logs bitte nicht einschalten. Kontrolle nach dem ersten Veröffentlichen: im Dashboard beim
Worker `feibeitsblatt` unter „Settings“ → „Observability“ sind Workers Logs und Traces aus, unter „Trigger Events“ steht
der Cron `17 2 * * *`; am Tag danach zeigt „Past Cron Events“ einen erfolgreichen Lauf.

**KI-Kennzeichnung (Art. 50 KI-VO).** KI-Ergebnisse sind sichtbar beschriftet („KI-Feedback zu Aufgabe n“ mit „Checkliste
deiner Lehrkraft – Prüfung 1 von 5“, „Ausführlichere Hinweise (von einer KI erzeugt)“, in der Zwischenstand-PDF „(von einer
KI geprüft)“, bei Ihnen „KI-Feedback: n von 5 Prüfungen“ und bei älteren Abgaben „Finale KI-Rückmeldung“) und zusätzlich
maschinenlesbar gekennzeichnet: Die Antwort von `/api/feedback` trägt `aiGenerated: true` und den IPTC Digital Source Type
`trainedAlgorithmicMedia`, wenn eine KI gefragt wurde (einen Lückentext, den der Server allein entschieden hat, nicht); die
Box mit dem Ergebnis einer KI-Prüfung und die Hinweise haben `data-ai-generated="true"`, `data-ai-content` (`feedback` bzw.
`feedback-hint`) und `data-digital-source-type` mit diesem Wert. PDF-Dateien mit KI-Text – die Stand-PDF einer
Live-Gruppenarbeit, die Abschluss-PDF einer technisch gescheiterten Escape-Abgabe (mit den letzten Prüfungen) und
Lösungs-PDFs älterer Abgaben mit finaler KI-Rückmeldung – haben einen sichtbaren Hinweis, Subject und Keywords im
Dokument-Info und XMP-Metadaten mit `Iptc4xmpExt:DigitalSourceType` = `compositeSynthetic` (Text der Schüler:innen
gemischt mit KI-Text). Auf der Checklisten-Seite hinter dem QR-Code steht bei Punkten, die auf einen KI-Vorschlag
zurückgehen, ein sichtbarer Satz dazu, und die Liste trägt `data-ai-generated="true"`, `data-ai-content="checklist"` und
`data-digital-source-type` = `compositeWithTrainedAlgorithmicMedia` (KI-Vorschlag, von Ihnen geprüft und ggf. geändert).
Gehen Checkliste oder Lösungsteil in einer Lösungs-PDF auf einen KI-Vorschlag zurück, sagt die erste Seite sichtbar z. B.
„Checkliste, Musterlösungen, Informationen zur Sachlage und Fachbegriffe hat deine Lehrkraft aus einem Vorschlag einer KI
erstellt und geprüft.“; maschinenlesbare Metadaten (Subject, Keywords, XMP) bekommt eine solche Datei bisher nicht.
Ob das als „wirksame, interoperable“ Kennzeichnung im Sinne der KI-VO genügt, ist rechtlich
offen; für Text gibt es keinen festen Standard.

**Optional: anderer Türcode.** Wer statt 1104 eine andere Ziffernfolge (4–12 Ziffern) verwenden möchte, legt im
Cloudflare-Dashboard beim Worker `feibeitsblatt` unter „Einstellungen“ / „Settings“ → „Variablen und Secrets“ /
„Variables and Secrets“ ein **Secret** namens `TEACHER_DOOR_CODE` an. Das ändert nichts daran, dass die eigentliche
Sicherheit vom Passwort kommt. Ein eigener Türcode, der vor dem ersten Aufruf gesetzt wird, schließt allerdings die
kleine Lücke zwischen Veröffentlichung und Passwort-Festlegung (siehe Schritt 7).

### Passwort vergessen oder Zugang zurücksetzen

Damit setzen Sie das Passwort zurück. Bisherige Abgaben (samt den finalen KI-Rückmeldungen älterer Abgaben) bleiben danach
unlesbar; Feibeitsblätter samt Checklisten und Lösungsteilen, KI-Einstellungen sowie Datenschutz-Angaben und Löschfrist bleiben erhalten. War noch keine Löschfrist gespeichert, legt
das neue Passwort keine fest, solange es noch Feibeitsblätter gibt (nur eine leere Installation startet mit 30 Tagen).

1. Am besten zu einer Zeit, in der niemand an einem Feibeitsblatt schreibt. (Wer ein Blatt vor dem Zurücksetzen
   geöffnet hat und danach abgibt, verschlüsselt noch mit dem alten Schlüssel; diese Abgabe ist dann unlesbar.)
2. Im Cloudflare-Dashboard „Storage & Databases“ → „D1“ (bzw. „D1 SQL Database“) → `feibeitsblatt-db` →
   „Console“ öffnen (die Bezeichnungen können abweichen).
3. Diesen Befehl ausführen:

   ```sql
   DELETE FROM settings WHERE key='teacher';
   ```

4. Optional, aber sinnvoll – die alten Abgaben sind ohnehin nicht mehr lesbar:

   ```sql
   DELETE FROM submissions;
   ```

5. Die Seite öffnen, `1104` eingeben und **sofort** ein neues Passwort festlegen.

Für Entwickler:innen geht das auch per Kommandozeile, z. B.
`npx wrangler d1 execute feibeitsblatt-db --remote --command "DELETE FROM settings WHERE key='teacher'"`.

## Datenschutz

Feibeitsblatt ist auf Datensparsamkeit und Verschlüsselung ausgelegt. Ob der Betrieb datenschutzkonform ist, hängt
aber auch von Entscheidungen und Maßnahmen außerhalb der Software ab. **Technische Maßnahmen allein können die
DSGVO-Konformität nicht garantieren.** Dieser Abschnitt beschreibt ehrlich, was wo gespeichert und wohin gesendet wird;
er ist keine Rechtsberatung.

### Verantwortlicher und Rechtsgrundlagen

Feibeitsblatt ist ein privates, nicht kommerzielles und kostenloses Angebot – kein Angebot einer Schule. Verantwortlich
ist der Betreiber, den `window.FEIBEITSBLATT_OPERATOR` ganz oben in `index.html` nennt (für diese Installation Jan-Rickmer
Feindt; bei einer eigenen Installation Sie selbst, siehe [Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen)).
Abgaben lesen kann nur die Lehrkraft mit dem Lehrkraft-Zugang. Einen Datenschutzbeauftragten nennt der Hinweis nicht.
Als Rechtsgrundlagen nennt der Datenschutzhinweis (sachlich, ohne Gewähr):

- **Bearbeiten und Abgeben** – Angaben (bei Partner- oder Gruppenarbeit die Kürzel aller Mitglieder), Zwischenstand
  (auch der online gesicherte, siehe [Online gesicherter Zwischenstand](#online-gesicherter-zwischenstand), und bei
  Einzelarbeit der laufende, den die Seite etwa alle 30 Sekunden an die Lehrkraft schickt, siehe
  [Laufender Zwischenstand bei Einzelarbeit](#laufender-zwischenstand-bei-einzelarbeit)),
  Erstversuch und Abgabe (bei Erstversuch und Abgabe außer den Tippzeiten darin; der Zwischenstand enthält keine) – und das
  **freiwillige KI-Feedback**, das nur auf Klick angefordert wird (Abgleich mit der Checkliste, auf Wunsch ausführlichere
  Hinweise): Art. 6 Abs. 1 Buchst. b DSGVO (Nutzung dieses kostenlosen Angebots; das KI-Feedback fordern die Schüler:innen
  selbst an). Bewusst keine Einwilligung für das KI-Feedback und keine Altersabfrage dafür. Nach der Abgabe geht nichts mehr an
  eine KI (die finale KI-Rückmeldung ist am 02.12.2026 entfallen). Bei einem Escape-Room-Finale gehören die übernommenen Daten aus dem
  Escape-Room ebenfalls dazu; der Hinweis nennt das unter „Welche Daten?“ (die Liste der Rechtsgrundlagen bleibt gleich).
- **Tippzeiten:** Art. 6 Abs. 1 Buchst. f DSGVO – berechtigtes Interesse, den Schreibprozess sichtbar zu machen, damit die
  Lehrkraft bei Auffälligkeiten mit der Schülerin bzw. dem Schüler über die Arbeitsweise sprechen kann; die Tippzeiten
  dienen nur als Anlass für ein Gespräch über die Arbeitsweise – nicht für Noten und nicht bei einem Täuschungsverdacht.
  Widerspruchsrecht nach Art. 21 DSGVO, praktisch umgesetzt durch den Schalter „Tippzeiten für dieses Feibeitsblatt nicht
  messen“ im eigenen Abschnitt „Widerspruch gegen die Tippzeit-Messung“ des ausführlichen Datenschutzhinweises; die
  Kurzfassung nennt die Messung und den Weg zum Widerspruch in einem Satz (siehe [Tippzeiten](#tippzeiten)).
- **Rechtschreibprüfung (LanguageTool):** Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO – erteilt mit dem Klick und der
  Bestätigung im Dialog (ohne Bestätigung wird nichts gesendet), für die Zukunft widerrufbar, indem man die Prüfung nicht
  mehr nutzt.
- **Videos von YouTube** (nur bei Feibeitsblättern mit Videos – sonst bleibt die Liste im Hinweis, wie sie ist):
  Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO und – für Cookies und ähnliche Daten, die YouTube im Browser speichert oder
  ausliest – § 25 Abs. 1 TDDDG; erteilt für jedes Video mit dem Klick auf „Video von YouTube laden“ (ohne Klick lädt die
  Seite nichts von YouTube), für die Zukunft widerrufbar, indem man keine weiteren Videos lädt. Die Seite speichert die
  Einwilligung nicht; nach dem Neuladen steht wieder der Platzhalter da. Offene Fragen dazu: [Videos von YouTube](#videos-von-youtube).
- **Aufruf und Auslieferung der Seite** (Cloudflare, ggf. GitHub Pages) und **Schutz vor Missbrauch und Überlastung**
  (Zähler mit unkenntlich gemachter IP-Adresse): Art. 6 Abs. 1 Buchst. f DSGVO (berechtigtes Interesse an einer sicheren
  und zuverlässigen Bereitstellung); dazu nennt der Hinweis das Widerspruchsrecht nach Art. 21 DSGVO.
- **Speichern im Browser** (Zwischenstand, Häkchen der Checkliste): § 25 Abs. 2 Nr. 2 TDDDG (für die gewünschte Funktion
  unbedingt erforderlich). Die Tippzeiten stehen nicht im Zwischenstand: Der Betreiber geht davon aus, dass ihr Speichern
  auf dem Gerät eine Einwilligung nach § 25 Abs. 1 TDDDG bräuchte, und verzichtet darauf (`TT_KEEP_IN_DRAFT = false`,
  kein Einwilligungsdialog); bis zur Abgabe hält die Seite sie nur im Arbeitsspeicher, danach gar nicht mehr. Für die Messung liest die Seite
  beim Schreiben die Zeitpunkte der Eingaben im Browser aus; das nennt der Hinweis unter „Welche Daten?“ sachlich als
  Zugriff auf das Gerät im Sinne von § 25 TDDDG – als Tatsache, ohne eine Ausnahme oder eine Einwilligung zu behaupten.

Für Auskunft, Berichtigung, Löschung, Einschränkung, Widerspruch und den Widerruf nennt der Hinweis den Betreiber (E-Mail);
weil nur die Lehrkraft die verschlüsselten Abgaben lesen und einzeln löschen kann, verweist er auch auf sie. Beschweren
kann man sich bei der Aufsichtsbehörde aus `window.FEIBEITSBLATT_OPERATOR` (für diese Installation der Hessische
Beauftragte für Datenschutz und Informationsfreiheit, Wiesbaden). Bei Blättern mit YouTube-Videos sagt der Hinweis
außerdem, dass man die Rechte zu den Daten, die Google beim Laden eines Videos erhält, auch direkt bei Google geltend
machen kann – Feibeitsblatt speichert nicht, wer welches Video geladen hat.

### Was gespeichert wird

| Daten | Wo | Wie | Wie lange |
|---|---|---|---|
| Feibeitsblätter: Titel, Aufgaben, Material, Infokästen (Titel, Text, Farbe), **Vorschläge für die Checkliste** (bis 02.12.2026: Aufträge an die KI), ggf. YouTube-Videos (Kennung, Startzeit, Titel – nie ein Link) und Name und Kennung eines Escape-Rooms | Cloudflare D1, Datenbank in der EU-Jurisdiktion | unverschlüsselt (der Server braucht sie für das KI-Feedback und die Vorschläge der KI; Videos, Name und Kennung des Escape-Rooms sind öffentlich abrufbar) | bis Sie das Blatt löschen |
| Bilder zu Aufgaben (von Ihnen hochgeladen) | Cloudflare D1 (EU) | unverschlüsselt; abrufbar für alle, die den Code kennen | bis Sie das Blatt löschen |
| PDF-Dateien zu Aufgaben (von Ihnen hochgeladen, mit Dateiname) | Cloudflare D1 (EU) | unverschlüsselt; abrufbar für alle, die den Code kennen; gehen nie an die KI | bis Sie das Blatt löschen |
| Abgaben: Kürzel von Vor- und Nachname, Geburtstag (Tag und Monat; Abgaben von vor der Umstellung enthalten noch das volle Geburtsdatum – angezeigt wird auch dort nur Tag und Monat), Klasse – bei Partner- oder Gruppenarbeit stattdessen die Kürzel aller Mitglieder (2–10, „MaxMu“) und die Klasse, kein Geburtstag –, beide Fassungen der Antworten **mit ihren Tippzeiten** (nach einem Widerspruch nur der Vermerk `optOut`), bei Foto-Aufgaben das abgegebene Foto (JPEG, verkleinert, ohne EXIF; nur in der Abgabe, nicht im Erstversuch), KI-Feedback (seit dem 02.12.2026 je Aufgabe alle Prüfungen gegen die Checkliste mit Zeitpunkt, Ergebnis je Punkt und den ausführlicheren Hinweisen; ältere Abgaben das damalige Feedback, bei Abgaben von vor dem 08.11.2026 auch die damals vom Browser nachgereichte finale KI-Rückmeldung bzw. bei noch älteren die Rückmeldung zur abgegebenen Fassung, bei Abgaben vom 08.11. bis 02.12.2026 auch, ob die finale KI-Rückmeldung abgewählt wurde – `finalWanted`), Zeitpunkte; bei einer Abgabe ohne KI-Feedback nur eine Fassung und der Vermerk dazu (`noAi`: ohne Anfrage, KI-Feedback nicht möglich oder Blatt ohne KI; im zweiten Fall der Grund als `feedbackError`, z. B. „KI ausgelastet“); bei einem Escape-Room-Finale außerdem die Ergebnisse aus dem Escape-Room (Name und Kennung des Raums, Codewort, Abschlusszeitpunkt, je Station Versuche und Fehler im ersten Versuch, genutzte Zwischenstand-Dateien des Escape-Rooms mit Stelle und Zeitpunkten, ob die Prüfsumme stimmt) – ohne vollen Namen, Geburtsdatum, Bestätigungscode und Lösungserläuterungen | Cloudflare D1 (EU) | **nur verschlüsselt**; im Klartext stehen nur der Blatt-Code, der Eingangszeitpunkt, die Art (Erstversuch/Abgabe), eine zufällige Kennung der Bearbeitung und der Zeitpunkt, zu dem die Lösungen nach der Abgabe geholt wurden (bei Abgaben vom 08.11. bis 02.12.2026: die finale KI-Rückmeldung geliefert wurde; danach ist die Abgabe abgeschlossen) | automatisch nach Ihrer Löschfrist (7–365 Tage nach dem Eingang, bei Neuinstallationen anfangs 30; ohne gespeicherte Frist erst, wenn Sie löschen), früher, wenn Sie den einzelnen Eintrag, alle Abgaben oder das Blatt löschen |
| Finale KI-Rückmeldung zu einer Abgabe – nur noch bei Abgaben vom 08.11. bis 02.12.2026, neue entstehen nicht (je Aufgabe „Das gelingt dir schon“ und „Das hat gefehlt“, Zeitpunkt; keine Antworten, keine Angaben zur Person) | Cloudflare D1 (EU), bei der Abgabe (Spalte `final_env`) | **nur verschlüsselt** – der Server hat sie damals selbst mit Ihrem öffentlichen Schlüssel verschlüsselt; lesen können sie nur Sie | mit der Abgabe (Löschfrist, einzelner Eintrag, alle Abgaben, Blatt) |
| Erstversuche: dieselben Angaben mit der ersten Fassung (samt Tippzeiten) und dem KI-Feedback, gespeichert nach der ersten Prüfung; nur die schon geprüften Aufgaben, nach der ersten Prüfung jeder weiteren Aufgabe mit derselben Kennung ersetzt (weitere Prüfungen derselben Aufgabe ändern ihn nicht) (die ersetzte Fassung bleibt bis zu 7 Tage – bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage – in der Datensicherung der Datenbank); nach einem Widerspruch mit derselben Kennung ohne Tippzeiten ersetzt | Cloudflare D1 (EU) | wie Abgaben, nur verschlüsselt | bis die Abgabe derselben Bearbeitung den Eintrag ersetzt (die Frist zählt dann ab der Abgabe, bei einem ersetzten Erstversuch ab dem letzten Ersetzen), sonst wie Abgaben |
| Checkliste je Feibeitsblatt (Grundlage des KI-Feedbacks, Lösungs-PDF der Schüler:innen, analoges Arbeitsblatt): Vorschlag der KI des Feibeitsblatts (Entwurf, nur nach Ihrem Klick auf „Notlösung …“) und die von Ihnen bestätigten bzw. gespeicherten Punkte (von Claude über Unterricks übertragen mit der Herkunft „von Claude“), dazu die Jahrgangsstufe der Lerngruppe | Cloudflare D1 (EU), Tabelle `sheet_checklists` | unverschlüsselt; die bestätigte Fassung (nie der Entwurf) ist ab dem Bestätigen für alle abrufbar, die den Code bzw. den QR-Code kennen – auch während die Klasse noch schreibt; die Bestätigungsseite lädt sie nach jeder Abgabe für die Lösungs-PDF | bis Sie das Blatt löschen |
| Lösungsteil je Feibeitsblatt (Musterlösungen, Informationen zur Sachlage, Fachbegriffe): Vorschlag der KI des Feibeitsblatts (Entwurf, nur nach Ihrem Klick auf „Notlösung …“) und die von Ihnen bestätigte Fassung (auch von Claude über Unterricks übertragen) | Cloudflare D1 (EU), Tabelle `sheet_solutions` | unverschlüsselt; die bestätigte Fassung (nie der Entwurf) gibt der Server nur zu einer gerade angekommenen Abgabe heraus (in den ersten 15 Minuten danach) – für die Lösungs-PDF | bis Sie das Blatt löschen |
| Löschfrist (früher gespeicherte Angaben einer Schule entfernt der Server beim Aufräumen) | Cloudflare D1 (EU), Tabelle `settings` (`privacy`) | unverschlüsselt; öffentlich abrufbar (Datenschutzhinweis eines Blattes, Seite „Impressum & Datenschutz“ über `GET /api/privacy`) | bis Sie sie ändern |
| Angaben des Betreibers (Name, Anschrift, E-Mail, Aufsichtsbehörde) | in `index.html` (`window.FEIBEITSBLATT_OPERATOR`), nicht in der Datenbank | öffentlich (Impressum, Datenschutzhinweis) | bis sie in `index.html` geändert werden |
| Lehrkraft-Zugang: Hash des Anmeldeschlüssels, Salt, öffentlicher Schlüssel, verschlüsselter privater Schlüssel | Cloudflare D1 (EU) | wie beschrieben unter [Sicherheit](#sicherheit) | bis zum Zurücksetzen |
| KI-Einstellungen: Anbieter, Modell, API-Schlüssel – für den ersten Anbieter und ggf. die Reserve-KI (eine früher gespeicherte Wartezeit auf die finale KI-Rückmeldung, Tabelle `settings`, `final`, liest der Server nicht mehr) | Cloudflare D1 (EU) | Schlüssel nur verschlüsselt (ohne `SETTINGS_SECRET` wird kein Schlüssel gespeichert; Workers AI hat keinen) | bis Sie sie ändern |
| Verbrauch je KI und Tag (Zahl der Anfragen und Token, bei Workers AI geschätzte Neurons, bei Groq die zuletzt gemeldete Grenze für Anfragen pro Tag je Modell; keine Inhalte, keine Personendaten) | Cloudflare D1 (EU) | Tabelle `ai_usage` | etwa zwei Tage, danach gelegentlich gelöscht |
| Zähler für Sperren und Lastbegrenzung | Cloudflare D1 (EU) | keine IP-Adressen im Klartext, nur ein gekürzter Hash mit geheimem Zusatzwert (`SETTINGS_SECRET`) | höchstens einen Tag gültig (je nach Zähler 10 Minuten bis 24 Stunden), danach beim täglichen Aufräumen gelöscht (ohne Zeitplan: beim Öffnen der Übersicht) |
| IP-Adresse beim Aufruf der Seite | Cloudflare (Server), bei Auslieferung über GitHub Pages auch GitHub | technisch bedingt beim Hoster; Feibeitsblatt selbst speichert sie nur gehasht in den Zählern (Zeile darüber), Protokolle sind abgeschaltet | nach den Bedingungen der Hoster |
| Zwischenstand der Schüler:innen (Antworten – ohne Tippzeiten, solange `TT_KEEP_IN_DRAFT` aus ist, wie eingecheckt; bis zur Abgabe hält die Seite sie nur im Arbeitsspeicher –, bei Foto-Aufgaben das Foto, ggf. KI-Feedback; nach einem Widerspruch mit Vermerk; nach dem ersten Sichern der Zwischenstand-Code samt Zeitpunkt und Frist; bei einem Escape-Room-Finale außerdem der ganze Datensatz aus dem Escape-Room: voller Name, Geburtsdatum, Klasse, Bestätigungscode und Ergebnisse samt Lösungserläuterungen; Kürzel, Geburtstag und Klasse bzw. die Kürzel der Gruppe und die Klasse liegen daneben im Eintrag zum zuletzt geöffneten Blatt, mit dem die Startseite „Weiterschreiben“ anbietet) | im Browser des benutzten Geräts (localStorage) – ohne Klick auf „Zwischenstand sichern (online und als PDF-Datei)“ nur dort; bei Einzelarbeit geht außerdem der laufende Zwischenstand (ohne Fotos und KI-Feedback) verschlüsselt an Sie (Zeile weiter unten) | unverschlüsselt; der Speicherschlüssel ist ein Hash, die Angaben stehen aber lesbar im Inhalt | bis zur erfolgreichen Abgabe oder zum Löschen über „Abbrechen und Zwischenstand löschen“; Reste werden nach 7 Tagen beim nächsten Öffnen der Seite gelöscht |
| Laufender Zwischenstand bei Einzelarbeit (Kürzel, Geburtstag, Klasse, die Antworten in ihrer jetzigen Textform samt Tippzeiten – nach einem Widerspruch ohne –, Zeitpunkt; keine Fotos und Zeichnungen, kein KI-Feedback, keine Daten aus einem Escape-Room), automatisch etwa alle 30 Sekunden, solange sich etwas ändert | Cloudflare D1 (EU), Tabelle `submissions` mit der Art `live` – im Klartext Blatt-Code, Eingangszeitpunkt, Art und die zufällige Kennung der Bearbeitung | **nur verschlüsselt** wie Abgaben, nur Sie können ihn lesen; in Ihrer Übersicht grau | die Abgabe derselben Bearbeitung ersetzt ihn; sonst Ihre Löschfrist ab dem letzten Senden (jedes Senden ersetzt die Zeile; ersetzte Fassungen bis zu 7 Tage – bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage – in der Datensicherung); Sie können ihn einzeln löschen. „Abbrechen und Zwischenstand löschen“ löscht ihn nicht |
| Online gesicherter Zwischenstand (derselbe Datensatz wie in der Zwischenstand-PDF: Antworten, Kürzel, Geburtstag und Klasse bzw. die Kürzel der Gruppe und die Klasse, ggf. KI-Feedback, Fotos, bei einem Escape-Room-Finale der Datensatz aus dem Escape-Room – ohne Tippzeiten), **nur auf Klick** „Zwischenstand sichern (online und als PDF-Datei)“ | Cloudflare D1 (EU), Tabelle `drafts`: ein Hash der Kennung, Blatt-Code, Zeitpunkt, Größe und der Umschlag – kein Name, keine Kennung der Bearbeitung | **nur verschlüsselt** (AES-GCM) mit einem Schlüssel, den der Browser aus dem Zwischenstand-Code ableitet; der Server erhält den Code nie und kann den Stand nicht lesen – Sie als Lehrkraft auch nicht. Laden kann ihn, wer den Zwischenstand-Code kennt (er steht in der Zwischenstand-PDF und oben im Schreibbereich) | 30 Tage nach dem letzten Sichern (jedes Sichern derselben Bearbeitung ersetzt die Zeile und beginnt die Frist neu); schon vorher, wenn die Seite ihn nach der Abgabe löscht (von dem Gerät aus, das den Code kennt; scheitert das, bleibt es bei den 30 Tagen) oder Sie das Blatt löschen. „Abbrechen und Zwischenstand löschen“ löscht ihn nicht |
| Gemeinsamer Stand einer Live-Gruppenarbeit (Antworten samt Fotos, KI-Prüfungen und Hinweise mit erster Fassung, Namenskürzel und Klasse der Gruppe, die gemeinsame Kennung der Bearbeitung; nach der Abgabe die Lösungen für die PDF-Datei – Antworten, Checkliste, Lösungsteil – nie Tippzeiten) | Cloudflare Durable Objects (ein eigener Speicher je Gruppe, EU-Jurisdiktion); in D1 nur ein Verzeichnis-Eintrag je Gruppe (abgeleitete Kennung, Blatt-Code, Zeitpunkt – kein Inhalt, kein Name) | im Browser verschlüsselt (AES-GCM); den Schlüssel bildet der Browser aus Blatt-Code, Zugangswort und Zahlencode, der Server erhält nur eine daraus abgeleitete Kennung. Lesen und ändern kann, wer alle drei kennt – nicht Sie, nicht der Betreiber. Der Server sieht IP-Adresse, Zeitpunkte, Größen und in welcher Aufgabe gerade geschrieben wird | ohne Abgabe 30 Tage nach der letzten Änderung; nach der Abgabe die Lösungen so lange wie die Abgabe (täglich geprüft und bei jedem Öffnen), der Vermerk „abgegeben“ bis das Blatt gelöscht wird; mit dem Blatt alles (Cloudflare kann den Speicher technisch noch bis zu 30 Tage wiederherstellen) |
| Zugangswort und Zahlencode einer Live-Gruppenarbeit („Weiterarbeiten an eurer Gruppenarbeit …?“) samt Blatt-Code und Titel | Browser des benutzten Geräts (`localStorage`) | unverschlüsselt, keine Namenskürzel | höchstens 7 Tage; „Gruppenarbeit verlassen“, „Neues Feibeitsblatt öffnen“ nach der Abgabe und „Nein, Zugangswort und Zahlencode von diesem Gerät entfernen“ löschen sofort |
| Zwischenstand als PDF-Datei (dieselben Angaben, ohne Tippzeiten; nach einem Widerspruch mit Vermerk; bei einem Escape-Room-Finale samt Datensatz aus dem Escape-Room; nach gelungenem Online-Sichern mit dem Zwischenstand-Code sichtbar oben und im Datensatz), nur auf Klick „Zwischenstand sichern (online und als PDF-Datei)“ | dort, wo die Schülerin bzw. der Schüler die Datei speichert (Download-Ordner, Stick, Cloud …); die Datei selbst sieht der Server nie – auch nicht, wenn Unterricks sie an Feibeitsblatt übergibt (von Tab zu Tab im selben Browser); ihren Datensatz bekommt er beim Sichern nur verschlüsselt (Zeile darüber) | unverschlüsselt und lesbar (eingebettete Datei im PDF) – samt Zwischenstand-Code: wer die Datei hat, kann auch den online gesicherten Stand laden | bis die Datei gelöscht wird – die Seite weist darauf hin, Datei und Code nicht weiterzugeben |
| Häkchen auf der Checkliste (welche Punkte abgehakt sind, keine Angaben zur Person) | **nur im Browser des benutzten Geräts** (localStorage `feibeitsblatt:check:<Code>`) | unverschlüsselt | bis „Alle Häkchen entfernen“; nach 7 Tagen ohne Änderung beim nächsten Öffnen der Seite gelöscht |
| Cookies und ähnliche Daten von YouTube – nur nach einem Klick auf „Video von YouTube laden“ | im Browser des benutzten Geräts, gesetzt und gelesen von Google (YouTube), nicht von Feibeitsblatt | nach den Bedingungen von Google; Feibeitsblatt speichert weder die Einwilligung noch, welche Videos geladen wurden | bis sie ablaufen oder im Browser gelöscht werden |
| Lösungs-PDF nach der Abgabe (Kürzel bzw. die Kürzel der Gruppe, Klasse, Abgabezeitpunkt, Aufgaben, abgegebene Antworten, Ihre Checkliste, Musterlösungen, Informationen zur Sachlage, Fachbegriffe, im Anhang das Material; kein Geburtstag, keine Tippzeiten, nie die erste Fassung), nur auf Klick | dort, wo die Schülerin bzw. der Schüler die Datei speichert; im Browser erzeugt, der Server sieht sie nie | unverschlüsselt, lesbar (zum Lernen gedacht) | bis die Datei gelöscht wird |
| Lösungs-PDF einer Abgabe aus Ihrer Übersicht („Lösungs-PDF herunterladen“; dieselben Inhalte wie bei den Schüler:innen, mit Ihrer jetzt bestätigten Checkliste und Ihrem jetzt bestätigten Lösungsteil, bei älteren Abgaben auch die damals gespeicherte finale KI-Rückmeldung; kein Geburtstag, keine Tippzeiten; bei einem Escape-Room-Finale ohne den Überblick aus dem Raum), nur auf Klick | auf Ihrem Gerät, dort, wo Sie die Datei speichern (im Dateinamen Code, Klasse, Kürzel und Abgabedatum); im Browser erzeugt, der Server sieht sie nie | unverschlüsselt und lesbar | bis Sie die Datei löschen – die Löschfrist gilt dafür nicht |
| Abschluss-PDF eines Escape-Room-Finales (statt der Lösungs-PDF; dazu der Überblick aus dem Escape-Room mit vollem Namen, Geburtsdatum, Klasse, Bestätigungscode, Ergebnissen und Lösungserläuterungen – keine Tippzeiten), nur auf Klick nach der Abgabe oder nach einer technisch gescheiterten Abgabe (dann mit dem Vermerk „Noch nicht abgegeben …“) | dort, wo die Schülerin bzw. der Schüler die Datei speichert; nur wenn sie bzw. er sie nach einer gescheiterten Abgabe per E-Mail schickt, auch im Postfach des Betreibers (`window.FEIBEITSBLATT_OPERATOR`) | unverschlüsselt, lesbar; per E-Mail unverschlüsselt über die beteiligten E-Mail-Anbieter | bis die Datei gelöscht wird; eine E-Mail laut Datenschutzhinweis, bis die Lehrkraft sie übernommen hat (siehe [Was wohin gesendet wird](#was-wohin-gesendet-wird)) |

Der Server speichert weder die Anfragen an die KI noch deren Antworten (Prüfungen und Hinweise stehen nur im Zwischenstand
auf dem Gerät und verschlüsselt in Erstversuch und Abgabe). Bei Abgaben vom 08.11. bis 02.12.2026 liegt außerdem die damalige
finale KI-Rückmeldung (nur das Ergebnis der KI) verschlüsselt mit Ihrem öffentlichen Schlüssel bei der Abgabe. Im Klartext
speichert er zu einer Abgabe nur den Zeitpunkt, zu dem die Lösungen geholt wurden. Außerdem speichert er die Vorschläge der KI
für Checkliste und Lösungsteil (aus Ihren Aufgaben, ohne Daten der Schüler:innen) als Entwurf beim Blatt. Er protokolliert keine
Schülertexte und keine Schlüssel; die gespeicherten Protokolle von Cloudflare (Workers Logs, Aufrufprotokolle, Traces)
sind in `wrangler.jsonc` abgeschaltet. Gespeichert werden Angaben und Antworten nur verschlüsselt; für das KI-Feedback
verarbeitet der Server die gesendeten Antworten (ohne Angaben zur Person) kurz unverschlüsselt, um sie an den KI-Dienst
weiterzugeben. Nach dem Löschen hält Cloudflare die Daten noch bis zu 7 Tage (bei einem bezahlten Cloudflare-Tarif bis
zu 30 Tage) in der Wiederherstellungsfunktion der Datenbank vor (D1 Time Travel). Cloudflare verarbeitet als Hoster
technisch bedingt Verbindungsdaten wie IP-Adressen; die Einzelheiten regeln Cloudflares eigene Bedingungen (nicht im
Einzelnen geprüft). Cloudflare ist ein Unternehmen mit Sitz in den USA; die Speicherung in der EU-Jurisdiktion ändert
daran nichts. Für Übermittlungen in die USA stützt sich Cloudflare laut seiner Datenschutzerklärung (gültig ab
04.11.2025) auf das EU-US Data Privacy Framework, ersatzweise auf Standardvertragsklauseln. Wird die Seite über GitHub
Pages ausgeliefert, verarbeitet zusätzlich GitHub, Inc. (USA) beim Laden der Seite die IP-Adresse (Übermittlung laut
GitHub ebenfalls über das Data Privacy Framework bzw. Standardvertragsklauseln); der Datenschutzhinweis nennt GitHub
dann automatisch. Auf gemeinsam genutzten Geräten kann, wer denselben Browser benutzt, einen nicht abgegebenen Zwischenstand
sehen und weiterschreiben – Schüler:innen sollten deshalb vor dem Verlassen abgeben oder den Zwischenstand löschen
(ein online gesicherter Stand bleibt dabei erhalten und lässt sich mit dem Zwischenstand-Code woanders weiterführen).

### Online gesicherter Zwischenstand

Auf Wunsch des Betreibers (24.11.2026) müssen Schüler:innen ihre Zwischenstand-PDF nicht mehr herunter- und wieder
hochladen: **Nur wenn** sie im Schreibbereich auf „Zwischenstand sichern (online und als PDF-Datei)“ klicken – nie
automatisch –, speichert die Seite den Zwischenstand zusätzlich auf dem Server. So ist es gebaut:

- **Zwischenstand-Code:** acht Zeichen aus dem Alphabet der Blatt-Codes (ohne I, L, O, 0, 1; mindestens ein Buchstabe
  und eine Ziffer), angezeigt als `XXXX-XXXX`. Der **Browser** erzeugt ihn (Zufallszahlen des Browsers) – der Server
  bekommt ihn nie. Ein Code je Bearbeitung: Er steht im Zwischenstand des Geräts und in der Zwischenstand-PDF und wird
  bei jedem weiteren Sichern wiederverwendet, auch auf einem anderen Gerät.
- **Verschlüsselung im Browser:** Aus dem Code leitet der Browser (PBKDF2-HMAC-SHA256 mit 600 000 Durchläufen, dann
  HKDF-SHA256) zwei Werte ab: eine Kennung (64 Hex-Zeichen), unter der der Server den Stand ablegt, und den
  AES-GCM-256-Schlüssel, der den Browser nie verlässt. Verschlüsselt wird genau der Datensatz, der auch in der
  Zwischenstand-PDF steckt. Der Server speichert nur einen Hash der Kennung, den Blatt-Code, den Zeitpunkt, die Größe
  und den verschlüsselten Umschlag – **keinen Namen** und nichts, was den Stand mit einer Abgabe verknüpft. Lesen kann
  ihn weder der Server noch die Lehrkraft, sondern nur, wer den Zwischenstand-Code kennt.
- **Wie stark der Schutz ist:** Der Code hat knapp 40 Bit Zufall – genug gegen Erraten über die Seite (unbekannte Codes
  zählen wie falsche Blatt-Codes gegen eine Grenze je Netzwerk), aber kein Ersatz für ein langes Passwort: Wer die
  Datenbank selbst in die Hand bekäme (Cloudflare, der Betreiber), könnte Codes mit Rechenaufwand durchprobieren. Der
  Zwischenstand ist deshalb vor allem gegen andere Schüler:innen und gegen zufälliges Mitlesen geschützt; in den
  Datenschutztexten steht nicht mehr als „verschlüsselt, den Schlüssel bildet der Code“.
- **Aufbewahrung:** 30 Tage nach dem letzten Sichern (tägliches Aufräumen), gelöscht auch mit dem Blatt und – von der
  Seite veranlasst – nach der Abgabe von dem Gerät aus, das den Code kennt. „Abbrechen und Zwischenstand von diesem
  Gerät löschen“ löscht ihn bewusst nicht (geteiltes Gerät aufräumen, mit dem Code woanders weiterarbeiten); der Dialog
  sagt das. Danach liegt er wie alles Gelöschte noch bis zu 7 Tage (bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage)
  in der Wiederherstellungsfunktion der Datenbank.
  Eine eigene Möglichkeit, den Online-Stand vor Ablauf der 30 Tage zu löschen, ohne abzugeben, gibt es bisher nicht –
  der Betreiber könnte ihn nur anhand des Zwischenstand-Codes finden (so sagt es der Hinweis unter „Deine Rechte“).
- **Grenzen:** je Zwischenstand so groß wie eine Abgabe (400 KB, bei Blättern mit Foto-Aufgabe 1000 KB), je Blatt und
  je Netzwerk begrenzt (siehe [Kapazität und Grenzen](#kapazität-und-grenzen)). Scheitert das Online-Speichern, entsteht
  die PDF-Datei wie bisher ohne Code-Zeile.
- **Im Datenschutzhinweis** steht das an jeder Stelle, die bisher sagte, der Zwischenstand liege nur auf dem Gerät:
  Kurzfassung („Nur wenn du deinen Zwischenstand online sicherst, liegt auch er verschlüsselt auf dem Server – laden
  kann ihn nur, wer deinen Zwischenstand-Code kennt.“), Hinweis an der Klasse („… nur auf diesem Gerät – außer du
  sicherst ihn selbst online.“), Hinweis unter den Aufgaben, im ausführlichen Hinweis unter Wozu, Rechtsgrundlage (erster
  Punkt: „dein Zwischenstand (auch der online gesicherte)“), Empfänger (Lehrkraft und Cloudflare), Speicherdauer,
  Freiwilligkeit und Rechte; bei Escape-Room-Finale und Foto-Aufgaben der Zusatz, dass die Daten im online gesicherten
  Zwischenstand verschlüsselt mit auf dem Server liegen.

**Weiter vom Betreiber zu prüfen:** ob Art. 6 Abs. 1 Buchst. b DSGVO das Online-Speichern trägt (es geschieht nur auf
ausdrücklichen Klick, ist aber mit der PDF-Datei in einem Knopf verbunden – eine PDF-Datei ohne Online-Speichern gibt
es nur, wenn das Speichern scheitert); ob eine Löschmöglichkeit für den Online-Stand ohne Abgabe nötig ist (Art. 17
DSGVO); ob bei einem Escape-Room-Finale voller Name, Geburtsdatum und Bestätigungscode im online gesicherten Stand
liegen sollen (sie stehen im Zwischenstand und damit auch dort – verschlüsselt); und ob 30 Tage die richtige Frist sind.

### Laufender Zwischenstand bei Einzelarbeit

Auf Wunsch der Lehrkraft (10.12.2026) sieht die Lehrkraft schon während der Bearbeitung, wie weit jemand in Einzelarbeit
ist. So ist es gebaut (Entscheidungen der Lehrkraft: „Antworten mit Tippzeiten, ohne Fotos“, „sichtbarer Hinweis, ohne
Abschalten“, „automatisch alle 30 Sekunden“, „ersetzt, sonst Löschfrist“):

- **Senden:** Der Schreibbereich schickt etwa alle 30 Sekunden – und wenn die Schülerin bzw. der Schüler den Tab verlässt –
  den Stand an `POST /api/progress {code, attempt, envelope}`, aber nur, wenn sich seit dem letzten Senden etwas geändert hat
  (vor dem ersten Zeichen nichts). Der Umschlag ist im Browser mit Ihrem öffentlichen Schlüssel verschlüsselt wie eine Abgabe
  (`stage: "live"`): Kürzel, Geburtstag, Klasse, die Antworten in Textform und die Tippzeiten (nach einem Widerspruch
  `{optOut:true}`, gleich danach ersetzt). **Nicht** dabei: Fotos und Zeichnungen (nur der Vermerk „[Foto]“), KI-Feedback,
  Daten aus einem Escape-Room. Partner- und Gruppenarbeit senden nie einen laufenden Zwischenstand.
- **Server:** eine Zeile je Bearbeitung (zufällige Kennung `attempt`, dieselbe wie bei Erstversuch und Abgabe), jedes Senden
  ersetzt sie; höchstens alle 20 Sekunden eine neue Fassung (`LIMITS.progressGapMs`), eine neue Zeile zählt gegen die Grenze
  `progress_new` (600 je Stunde und Netzwerk). Die Abgabe derselben Bearbeitung löscht sie in derselben Transaktion; danach
  antwortet der Server `done` und der Browser hört auf. Ohne Abgabe gilt Ihre Löschfrist ab dem letzten Senden.
- **Ihre Übersicht:** laufende Zwischenstände stehen **in grauer Schrift** in der Liste (Legende „Grau = laufender
  Zwischenstand …“, Zähler „· 1 laufender Zwischenstand (noch nicht abgegeben)“, in der Liste der Feibeitsblätter grau „+1“).
  Aufgeklappt zeigen sie den aktuellen Stand samt Tippzeiten-Färbung, ohne Lösungs-PDF; einzeln löschen geht wie sonst. Die
  Liste aktualisiert sich alle 30 Sekunden selbst (nur Kennung, Eingang und Art aller Einträge; Neues bzw. Geändertes holt sie
  einzeln), aufgeklappte Details bleiben offen; dazu „Jetzt aktualisieren“.
- **Hinweise für Schüler:innen:** im Schreibbereich oben „Deine Lehrkraft sieht deinen Zwischenstand schon, während du
  schreibst …“, am Feld „Klasse“, in der Kurzfassung des Datenschutzhinweises ein Satz, im ausführlichen Hinweis Zweck,
  Rechtsgrundlage, Daten, Empfänger, Speicherdauer, „Musst du mitmachen?“ (abschalten lässt es sich nicht), Rechte und – beim
  Schalter gegen die Tippzeit-Messung – dass der laufende Zwischenstand dann ohne Tippzeiten ersetzt wird; „Abbrechen und
  Zwischenstand löschen“ sagt, dass der Stand bei Ihnen bleibt. Auf „Impressum & Datenschutz“ in allgemeiner Form.
- **Datenbank:** Jedes Senden schreibt etwa 2–3 Zeilen (Eintrag und Index). Mit 30 Schüler:innen, die eine Stunde lang
  schreiben, sind das etwa 30 × 120 × 3 ≈ 11 000 von 100 000 geschriebenen Zeilen am Tag (Free-Plan); bei mehreren Klassen am
  selben Tag knapp beobachten (Cloudflare-Dashboard → D1).

**Weiter vom Betreiber zu prüfen:** ob Art. 6 Abs. 1 Buchst. b DSGVO das laufende Senden ohne Abschaltmöglichkeit trägt
(die Seite sagt es sichtbar, fragt aber nicht); ob die Tippzeiten im laufenden Zwischenstand vom berechtigten Interesse
(Buchst. f) gedeckt sind, da sie die Lehrkraft so schon vor der Abgabe sieht; ob Schüler:innen einen laufenden
Zwischenstand selbst löschen können müssen (bisher nur über die Lehrkraft oder den Betreiber).

### Live-Gruppenarbeit

Bei Partner- und Gruppenarbeit (siehe [Partner- und Gruppenarbeit live](#partner--und-gruppenarbeit-live)) liegt der
gemeinsame Stand der Gruppe laufend auf dem Server – anders als der Zwischenstand der Einzelarbeit, der auf dem Gerät
bleibt. Dafür gilt:

- **Verschlüsselung im Browser:** Aus Blatt-Code, Zugangswort und Zahlencode bildet der Browser (PBKDF2-HMAC-SHA256,
  600 000 Iterationen, dann HKDF) eine Kennung des Raums und einen AES-GCM-Schlüssel. An den Server gehen nur die
  Kennung und verschlüsselte Werte (Antworten je Aufgabe, erste Fassung mit KI-Feedback je Aufgabe, nach der Abgabe die
  Lösungen für die PDF-Datei, die Angaben der Gruppe). Zugangswort und Zahlencode erhält der Server nie. Der Schutz ist
  so stark wie die beiden: Ein Wort aus einer Liste von gut 400 Wörtern und fünf Ziffern ergeben etwa 25 Bit – das
  schützt vor Erraten über die Oberfläche (unbekannte Zugänge zählen beim Server als Fehlversuche, 30 in 10 Minuten je
  Netzwerk) und vor Mitlesen, nicht aber vor jemandem, der den gespeicherten Stand **und** den Blatt-Code hat und alle
  Kombinationen durchprobiert. Die Hinweise sagen deshalb nur „verschlüsselt“ und nennen, wer lesen kann: wer Code,
  Zugangswort und Zahlencode kennt.
- **Was der Server sieht:** IP-Adresse (technisch bedingt), Zeitpunkte, Größe der Einträge, wie viele Geräte verbunden
  sind und in welcher Aufgabe gerade geschrieben wird (er ordnet die Sperren) – nicht die Inhalte, nicht die Kürzel.
- **Wo:** Cloudflare Durable Objects, ein eigener Speicher je Gruppe in der EU-Jurisdiktion; der Worker selbst läuft wie
  immer im nächstgelegenen Cloudflare-Rechenzentrum (nie „Server in der EU“ zusagen).
- **Wie lange:** ohne Abgabe 30 Tage nach der letzten Änderung; nach der Abgabe bleiben die Lösungen für die PDF-Datei,
  bis es die Abgabe nicht mehr gibt (Löschfrist oder „Diesen Eintrag löschen“ – der Raum sieht täglich und bei jedem
  Öffnen nach), der Vermerk „abgegeben“ bis zum Löschen des Blattes. Schüler:innen können den gemeinsamen Stand nicht
  selbst löschen.
- **Keine Tippzeit-Messung** bei Partner- und Gruppenarbeit; der Datenschutzhinweis der Gruppe nennt die Messung deshalb
  nirgends (kein Satz in der Kurzfassung, kein Abschnitt „Widerspruch …“, kein Schalter).
- **KI-Feedback, Abgabe und Lösungen** laufen wie bei der Einzelarbeit über `/api/feedback`, `/api/submit` und
  `/api/solution` (Antworten ohne Angaben an die KI; Erstversuch und Abgabe verschlüsselt für die Lehrkraft, mit den Kürzeln
  der Gruppe); die Prüfungen je Aufgabe teilt sich die Gruppe.
- **Hinweise für die Schüler:innen:** ein eigener Absatz in den Kurzfassungen („Bei Partner- und Gruppenarbeit arbeitet
  ihr live zusammen: …“), eigene Absätze im ausführlichen Hinweis (Wozu, Welche Daten, Wer bekommt, Wie lange, Müsst ihr,
  Rechte) und der Abschnitt „Partner- und Gruppenarbeit live“ auf „Impressum & Datenschutz“.

**Weiter vom Betreiber zu prüfen:** ob Art. 6 Abs. 1 Buchst. b DSGVO die laufende Speicherung auf dem Server trägt und
ob sie erforderlich ist (Partner- und Gruppenarbeit gibt es nur so; die Alternative ist die Einzelarbeit – der Weg ohne
Live-Verbindung an einem Gerät wird nur angeboten, wenn die Verbindung scheitert); dass Mitschüler:innen mit Code,
Zugangswort und Zahlencode den Stand der Gruppe mitlesen und ändern können (auch Personen, die nicht zur Gruppe gehören,
wenn die Gruppe beides weitergibt) und dass die Kürzel aller Mitglieder von einer Person eingetragen werden; ob 30 Tage
ohne eigene Löschmöglichkeit der Gruppe angemessen sind (Art. 17 DSGVO) und wie Auskunfts- und Löschwünsche einzelner
Mitglieder zu einem gemeinsamen, für den Betreiber nicht lesbaren Stand erfüllt werden; die Stärke des Schlüssels (etwa
25 Bit, siehe oben) – ob Zugangswort und Zahlencode länger werden sollen; die Wiederherstellbarkeit gelöschter
Durable-Object-Speicher bei Cloudflare (laut Cloudflare bis zu 30 Tage – im Hinweis so genannt, bitte am aktuellen Stand
der Cloudflare-Dokumentation prüfen); und die Fragen zu Art. 26/28 DSGVO für Durable Objects – unverändert wie beim
übrigen Einsatz von Cloudflare.

### Was wohin gesendet wird

- **Aufruf der Seite:** Beim Laden der Seite und beim Abruf eines Blattes verarbeitet Cloudflare (bei GitHub Pages auch
  GitHub) technisch die IP-Adresse des Geräts. Dazu gehört auch die Abfrage, ob die Lehrkraft das Blatt gerade ändert bzw.
  geändert hat (`GET /api/sheet/<Code>/v`, siehe [Live bearbeiten](#so-arbeiten-sie-als-lehrkraft)): alle 30 Sekunden, solange
  ein Blatt im Schreibbereich offen und sichtbar ist und noch nicht abgegeben wurde – mit nichts als dem Code, ohne Angaben und
  ohne Antworten; die Antwort ist nur der Stand des Blattes und ob es gerade bearbeitet wird. Die Startseite sagt das in einem Satz; den vollständigen
  Datenschutzhinweis nach Art. 13 DSGVO (Betreiber aus `index.html`, Löschfrist aus [Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen))
  sehen die Schüler:innen auf dem Angaben-Bildschirm, unter dem Feedback-Button und auf der Seite „Impressum &
  Datenschutz“ (Link unten auf jeder Seite; dort mit der Löschfrist und den KI-Empfängern von `GET /api/privacy`, ohne
  Code). Die Checklisten-Seite hinter dem QR-Code sagt es ebenfalls in einem Satz (dazu: die Häkchen bleiben auf dem
  Gerät) und verweist für alles Weitere (auch, wer verantwortlich ist) auf „Impressum & Datenschutz“ und den Hinweis, der
  erscheint, wenn man das Blatt mit seinem Code digital öffnet (z. B. über „Feibeitsblatt digital öffnen“ und „Weiter“);
  der Hinweis beschreibt auch die Checklisten-Seite und wie lange die Häkchen auf dem Gerät bleiben. Der vollständige Hinweis nennt alle
  Empfänger mit der Grundlage der Übermittlung in die USA: Cloudflare und GitHub (EU-US Data Privacy Framework, ersatzweise
  Standardvertragsklauseln), den KI-Dienst (Workers AI wie Cloudflare, Groq: Standardvertragsklauseln laut Groq, andere:
  „vom Betreiber dieser Seite beim Anbieter zu prüfen“) und LanguageTool (Learneo ist nach dem Data Privacy Framework zertifiziert,
  ersatzweise Standardvertragsklauseln) – und nur bei Blättern mit Videos Google Ireland Limited (YouTube; Übermittlung in
  die USA laut Google über das EU-US Data Privacy Framework, ersatzweise Standardvertragsklauseln).
- **KI-Feedback (freiwillig):** Nur wenn die Schülerin bzw. der Schüler auf „KI um ein Feedback bitten“ (später „Antworten
  erneut prüfen lassen“) oder bei einer Aufgabe auf „KI-Feedback nur zu dieser Aufgabe“ (später „Erneut prüfen lassen“)
  klickt – vor der ersten Prüfung einer Aufgabe nach einer Bestätigung im Dialog –, schickt der Browser den Blatt-Code, die
  Antworten und die Liste der Empfänger, über die informiert wurde, an den Server dieser Seite (Cloudflare). Gesendet werden
  nur die Antworten der geprüften Aufgaben, und davon nur die, die nicht leer sind und sich seit der letzten Prüfung geändert
  haben; die übrigen Antworten schickt der Browser leer mit, dazu die Nummern der geprüften Aufgaben und wie oft sie schon
  geprüft wurden. Je Aufgabe geht das bis zu fünfmal (beim Lückentext dreimal). Mit „Ausführlichere Hinweise erhalten“ schickt
  der Browser die geprüfte Antwort dieser einen Aufgabe und das Ergebnis der Prüfung noch einmal auf demselben Weg. Dialog und
  Hinweis unter dem Button sagen das. Wer ohne vorherige Anfrage ohne KI-Feedback abgibt, dessen Antworten gehen an keine KI.
  Der Server leitet **Aufgabenstellungen und den Text des Materials (jeweils als reinen Text ohne Link-Adressen), Ihre
  Checkliste, Ihre Vorschläge für die Checkliste und die Antworten** an den ersten KI-Anbieter weiter – nur für die geprüften Aufgaben,
  beim Lückentext statt der Checkliste Ihre Lösungen, bei der Argumentationswippe die Urteilsfrage und die Argumente nur mit
  ihrer Seite (Pro oder Contra), nie mit ihrem Gewicht, bei den Hinweisen auch die Jahrgangsstufe –, dazu als Zusammenhang Titel
  und reinen Text der Infokästen des Blattes (Inhalte der Lehrkraft, keine Daten der Schüler:innen). Lücken, die er ohne KI
  entscheiden kann, entscheidet er selbst; geht dann gar nichts an die KI, fragt er keine. Nur wenn der erste Anbieter
  ausgelastet ist, sein Tageskontingent aufgebraucht hat, nicht antwortet, einen Serverfehler meldet, die Anfrage als zu lang
  ablehnt oder keine verwertbare Antwort liefert, geht dieselbe Anfrage danach an die eingetragene
  [Reserve-KI](#reserve-ki-zweiter-anbieter) – nie an beide gleichzeitig, nie nach einem Inhaltsfilter. Ein Dienst,
  der erst nach dem Senden ausfällt (z. B. Zeitüberschreitung), hat die Texte trotzdem erhalten. Ist die KI
  ausgelastet, wiederholt der Browser die Anfrage bis zu viermal automatisch (jeweils mit dem aktuellen Text); im
  ungünstigsten Fall erhalten also beide Dienste dieselben Antworten mehrfach. Der Server speichert die Antworten nicht.
  **Nach der Abgabe geht nichts mehr an eine KI.** Die Bestätigungsseite holt dann die Lösungen (`POST /api/solution`) mit dem
  Blatt-Code, der zufälligen Kennung der Bearbeitung und dem Eingangszeitpunkt der Abgabe – ohne Antworten und ohne Angaben
  zur Person. Damit prüft der Server, dass es die eigene, gerade angekommene Abgabe ist (höchstens 15 Minuten alt), vermerkt
  bei ihr im Klartext den Zeitpunkt (danach ist die Abgabe abgeschlossen) und protokolliert die Kennung nicht. **Nie**
  gesendet werden Kürzel, Geburtstag, Klasse und die Tippzeiten; der Server bekommt sie dabei gar nicht. Mit **Cloudflare Workers AI** ist Cloudflare
  (Cloudflare, Inc., San Francisco, USA) zugleich Hoster und KI-Dienst: Die Datenbank liegt in der EU, die
  KI-Verarbeitung kann aber auch außerhalb der EU stattfinden (Cloudflare bietet dafür keine EU-Beschränkung an);
  laut Cloudflare stützt sich die Übermittlung auf das EU-US Data Privacy Framework, ersatzweise auf
  Standardvertragsklauseln. Groq (Groq LLC; Vertragspartner im EWR: Groq UK Limited), Cerebras (Cerebras Systems
  Inc.) und OpenRouter (OpenRouter, Inc.) haben ihren Sitz in den USA, Google verarbeitet Gemini-Anfragen auch in
  den USA; damit liegt eine **Übermittlung in ein Drittland** vor, deren Grundlage (z. B. eine Zertifizierung nach dem
  EU-US Data Privacy Framework oder Standardvertragsklauseln) der Betreiber beim Anbieter prüfen muss. OpenRouter
  leitet Anfragen zudem an wechselnde Rechenzentren anderer Anbieter weiter. Der KI-Anbieter verarbeitet die Daten
  nach seinen eigenen Bedingungen; bei kostenlosen Kontingenten oft auch zur Verbesserung seiner Dienste (siehe
  [KI-Anbieter](#ki-anbieter)). Der Datenschutzhinweis unter dem Button und der Dialog vor dem Senden nennen jeden
  möglichen Empfänger mit Rechtsträger und Sitz.
- **Zwischenstand online sichern (nur auf Klick):** Beim Klick auf „Zwischenstand sichern (online und als PDF-Datei)“
  schickt der Browser an den Server dieser Seite (Cloudflare) genau drei Dinge: eine aus dem Zwischenstand-Code
  abgeleitete Kennung (64 Hex-Zeichen), den Blatt-Code und den verschlüsselten Zwischenstand – **nicht** den
  Zwischenstand-Code, keinen Namen und nichts Unverschlüsseltes aus dem Zwischenstand. Beim Laden mit dem Code geht nur
  die Kennung an den Server, nach der Abgabe noch einmal die Kennung (zum Löschen). Ohne diesen Klick wird der
  Zwischenstand nicht auf dem Server gespeichert (Antworten gehen sonst nur mit dem KI-Feedback, dem Erstversuch und der
  Abgabe dorthin). Einzelheiten: [Online gesicherter Zwischenstand](#online-gesicherter-zwischenstand).
- **Rechtschreibprüfung:** Sie ist freiwillig und arbeitet erst nach einer ausdrücklichen Bestätigung im Browser
  (Hinweis, wohin der Text geht, und Selbstauskunft „mindestens 18 – oder 16 bzw. 17 mit Erlaubnis der Eltern“; einmal
  je geöffnetem Blatt; wer „Trifft nicht zu“ wählt, sieht für dieses Blatt keine Prüf-Buttons mehr). Nur auf Klick schickt der Browser dann **nur den Text dieser einen
  Antwort** direkt an LanguageTool (`api.languagetool.org`) – ohne Namen oder Angaben zur Person, aber naturgemäß mit der IP-Adresse
  des Geräts. Laut LanguageTool ist seit Dezember 2024 die **Learneo, Inc. (USA)** verantwortlich; Daten können
  Deutschland verlassen. Laut Datenschutzerklärung von Learneo (<https://languagetool.org/legal/privacy>, abgerufen im
  Oktober 2026) ist der Dienst in Europa nicht für Personen unter 16 Jahren gedacht, und wer jünger als 18 ist, soll die
  Erlaubnis der Eltern einholen. Als Rechtsgrundlage nennt der Datenschutzhinweis die Einwilligung (Art. 6 Abs. 1
  Buchst. a DSGVO), die mit dem Klick und der Bestätigung im Dialog erteilt und für die Zukunft widerrufen wird, indem man
  die Prüfung nicht mehr nutzt. Die Altersgrenze stützt sich allein auf die eigene Bestätigung (ein Geburtsjahr
  wird nicht erhoben) – ein Ausweis wird nicht geprüft. Die Texte stehen in `ltConsent` und `LT_OFF_TEXT` in
  `index.html`; eine Einstellung zum vollständigen Abschalten der Prüfung gibt es bisher nicht. Laut derselben
  Erklärung ist Learneo nach dem EU-US Data Privacy Framework (samt Swiss-US und UK Extension) zertifiziert; ersatzweise
  gelten Standardvertragsklauseln.
- **YouTube-Videos (freiwillig, nur nach Klick):** Bei Blättern mit Videos steht unter dem Material je Video nur ein
  Platzhalter ohne Vorschaubild; die Seite selbst fragt vorher nichts bei YouTube ab (kein Vorschaubild, keine Titel per
  oEmbed, keine `preconnect`-Hinweise, keine IFrame-API). Erst der Klick auf „Video von YouTube laden“ setzt den Player von
  `https://www.youtube-nocookie.com/embed/<Kennung>` ein – nur dieses eine Video. Dabei erhält Google Ireland Limited
  (Anbieter von YouTube im EWR; Verarbeitung auch durch Google LLC in den USA) die IP-Adresse, technische Daten zu Browser
  und Gerät, die Adresse der Seite (nur die Herkunft, z. B. `https://feibeitsblatt.janrickmer.de` – ohne Pfad und ohne den
  Code; das iframe sendet sie mit `referrerpolicy="strict-origin-when-cross-origin"`, weil YouTube eingebettete Player ohne
  Referer ablehnt), welches Video geladen und wie es abgespielt wird; YouTube kann Cookies und ähnliche Daten im Browser
  speichern und auslesen – auch über `youtube-nocookie.com`. Angaben, Antworten und Tippzeiten bekommt Google nie.
  „Video in neuem Tab öffnen“ und der QR-Code auf dem analogen Arbeitsblatt rufen YouTube direkt auf (ohne Referer bzw.
  wie jede andere Adresse); dort gelten die Bedingungen von YouTube. Die Content-Security-Policy erlaubt Frames nur von
  `https://www.youtube-nocookie.com` und Bilder nur von der eigenen Seite – so kann vor dem Klick auch versehentlich nichts
  von YouTube geladen werden. Manche Browser bauen beim Überfahren eines Links von sich aus schon eine Verbindung zu dessen
  Server auf („Seiten vorab laden“); das gilt für jeden Link, auch im Material, und liegt außerhalb der Seite.
- **Argumentationswippe:** Die Argumente samt Gewicht sind eine Antwort wie ein Text (Zwischenstand, Zwischenstand-PDF,
  Erstversuch und Abgabe als Zeilen „Pro (+2): …“ bzw. „Contra (−1): …“). An die KI gehen nur Seite und Argument – das
  Gewicht nie. Erst bei der Abgabe zeichnet der Browser die Wippe als Bild (JPEG) und legt es verschlüsselt in die Abgabe;
  es enthält nur, was in den Zeilen steht (Urteilsfrage, Argumente, Gewichte). Die Datenschutzhinweise der Schüler:innen
  bleiben deshalb unverändert (es sind ihre Antworten, die schon genannt sind).
- **Fotos (Antwortart Foto):** Das Foto nimmt die Seite nur über die Dateiauswahl des Browsers entgegen (keine
  Kamera-Freigabe für die Seite – `Permissions-Policy: camera=()` bleibt). Der Browser verkleinert es auf dem Gerät und
  zeichnet es dabei neu (canvas → JPEG), Zusatzangaben wie Aufnahmeort, Kamera und Aufnahmezeit (EXIF) entfallen. Bis zur
  Abgabe steht es unverschlüsselt im Zwischenstand dieses Browsers und in jeder Zwischenstand-PDF; an den Server geht es
  nur verschlüsselt: in der Abgabe (nicht im Erstversuch) und – nur auf Klick – im online gesicherten Zwischenstand, den
  weder der Server noch Sie lesen können. An eine KI geht es nie: Zu Foto-Aufgaben gibt es kein KI-Feedback, und
  bei einer Prüfung anderer Aufgaben schickt der Browser ihre Antwort leer mit. Der
  Datenschutzhinweis eines Blattes mit Foto-Aufgabe sagt das in einem eigenen Absatz (Kurzfassung und „Welche Daten?“),
  die Seite „Impressum & Datenschutz“ in einem eigenen Abschnitt. Eine **Zeichnung**, die direkt im Feibeitsblatt
  entsteht, behandelt die Seite genauso (JPEG im Zwischenstand und in der Abgabe, dazu nur der Vermerk, ob sie gezeichnet
  und ob sie mit „Zeichnung speichern“ abgeschlossen ist); die Hinweise sagen das je in einem Satz. Die Zeichenfläche liest
  nur die Zeigerbewegungen auf der Fläche selbst (Pointer Events), nichts davon wird gespeichert außer dem fertigen Bild.
- **Checkliste und Lösungsteil (Lehrkraft):** Seit dem 03.12.2026 schreibt **Claude** sie (Wunsch der Lehrkraft): Auf der Seite
  „Checkliste und Musterlösungen mit Claude“ in Unterricks liest der Browser der Lehrkraft das Blatt aus dem Feibeitsblatt
  (**Aufgabenstellungen, den Text des Materials, Ihre Vorschläge für die Checkliste, Spalten und Vorgaben von Tabellen, Lückentexte
  samt Lösungen, die Infokästen, die Jahrgangsstufe und den bisher bestätigten Stand**) und legt diesen Schnappschuss in Unterricks
  ab (Cloudflare D1, gelöscht nach 30 Tagen); Claude (Anthropic) liest ihn in claude.ai über den Connector „Unterricks“ und
  speichert dort seinen Vorschlag; ins Feibeitsblatt kommt er erst, wenn die Lehrkraft ihn bestätigt (aus ihrem Browser). Antworten
  und Daten von Schüler:innen gehen dabei nie mit – weder an Unterricks noch an Claude (für Claude gelten die Bedingungen des
  Kontos der Lehrkraft bei Anthropic; schreiben Sie deshalb auch in Aufgaben und Vorschläge keine Personendaten). Die KI des
  Feibeitsblatts fragt nur noch, wenn
  die Lehrkraft auf „Notlösung: KI des Feibeitsblatts vorschlagen lassen“ klickt: Dann schickt der Server **Aufgabenstellungen, den
  Text des Materials (ohne Link-Adressen), die Spalten und Vorgaben von Tabellen, die Infokästen, die Vorschläge für die Checkliste
  und die Jahrgangsstufe** an den KI-Dienst (erster Anbieter, bei Ausfall die Reserve – wie beim Feedback), für die Checkliste nur
  zu Text-, Tabellen- und Foto-Aufgaben; für den Vorschlag des Lösungsteils kommt die Checkliste dazu (Lückentexte ohne Lösungen
  und Weltkarten nur als Zusammenhang). Die Checklisten-Seite der Schüler:innen lädt nur die bestätigte Checkliste vom Server (die
  IP-Adresse wird dabei wie beim Laden der Seite verarbeitet); die Häkchen verlassen das Gerät nicht. Nach jeder Abgabe holt die
  Bestätigungsseite bestätigte Checkliste und Lösungsteil (siehe oben, „KI-Feedback“) – ohne Angaben zur Person.
- **Escape-Room-Finale:** Der Arena-Tunnel des Escape-Rooms übergibt den Datensatz (voller Name, Geburtsdatum, Klasse,
  Bestätigungscode, Ergebnisse) im Teil der Adresse hinter `#`. Diesen Teil schickt der Browser beim Laden an keinen
  Server – weder an GitHub noch an Cloudflare; die Seite liest ihn im Browser und entfernt ihn sofort aus der Adresszeile.
  Im **Verlauf des Browsers** bleibt die ursprüngliche Adresse aber in der Regel stehen (`history.replaceState` entfernt sie
  nur aus der Adresszeile und dem Verlauf des Tabs), und ist die **Synchronisierung des Verlaufs** eingeschaltet (z. B. ein
  Google-Konto auf Chromebooks oder Firefox Sync), gelangt sie auch zum Anbieter des Browsers. Der Datenschutzhinweis sagt
  das und rät, den Link auf einem geteilten Gerät im Verlauf zu löschen; „← zur Startseite“ erinnert nach einer Ankunft per
  Link daran. Abhilfe ginge nur mit einer neuen Version der Schnittstelle (ein Link ohne vollen Namen, Geburtsdatum und
  Bestätigungscode – diese Angaben dann nur über die Überblick-PDF oder per Eingabe). Auch eine hochgeladene
  Überblick-PDF liest nur der Browser. Der Server sieht beim Öffnen nur den Blatt-Code wie sonst. Mit Erstversuch und Abgabe
  gehen nur die Ergebnisse aus dem Escape-Room an Sie –
  verschlüsselt, ohne vollen Namen, Geburtsdatum, Bestätigungscode und Lösungserläuterungen; an einen KI-Dienst gehen die
  Daten aus dem Escape-Room nie. **E-Mail nach einer technisch
  gescheiterten Abgabe:** Nur wenn die Schülerin bzw. der Schüler es selbst tut, geht die Abschluss-PDF (mit vollem Namen,
  Geburtsdatum, Bestätigungscode, Antworten, ggf. KI-Feedback und Ergebnissen, ohne Tippzeiten) unverschlüsselt über die
  E-Mail-Anbieter an die Adresse aus `window.FEIBEITSBLATT_OPERATOR`; der Datenschutzhinweis nennt diesen Empfänger
  eigens. Wie lange der Betreiber solche E-Mails aufbewahrt, ist noch festzulegen (der Hinweis sagt bisher: „bis deine
  Lehrkraft sie übernommen hat“).
- Die Seite lädt keine externen Schriften, Bibliotheken oder Tracker; nur ein YouTube-Video, das Schüler:innen mit einem
  Klick laden, kommt samt Player (und gegebenenfalls Cookies) von YouTube (Google).

### Tippzeiten

Wie im Feiditor misst die Seite beim Schreiben je Zeichen, wie viel Zeit seit dem vorangehenden Zeichen vergangen ist –
in Textfeldern und Tabellenzellen, nie bei der Weltkarten-Zuordnung, beim Foto, im Lückentext und in der Argumentationswippe. Festgehalten wird je Zeichen nur ein Wert: 0 bis 70
Millisekunden (aufgerundet), „mehr als 70 Millisekunden oder erstes Zeichen“, „eingefügt“ (aus der Zwischenablage, seit dem
02.12.2026) oder „ohne Messung“ (Zeilenumbrüche und anderer Leerraum außer Leerzeichen, ältere Stände); Leerzeichen werden seit dem
02.12.2026 wie Zeichen gemessen. Längere Pausen und Uhrzeiten werden nicht gespeichert. Entstehen mehrere Zeichen in einem Zug (Wortvorschlag,
Wischen, Autokorrektur, Diktat, ein per Rechtsklick übernommener Korrekturvorschlag des Browsers), haben alle nach dem
ersten 0 ms und erscheinen rot. Die Rechtschreibprüfung (LanguageTool) ändert die Antworten nie selbst – Korrekturen
tippen die Schüler:innen, sie werden normal gemessen.

- **Zweck:** den Schreibprozess sichtbar machen, damit Sie bei Auffälligkeiten mit der Schülerin bzw. dem Schüler über
  die Arbeitsweise sprechen können. Die Färbung dient nur als Anlass für ein Gespräch über die Arbeitsweise – nicht für
  Noten und nicht bei einem Täuschungsverdacht. Sie zeigt nur, wie schnell Zeichen eingegeben wurden, nicht, wer sie
  verfasst hat; rot entsteht auch durch sehr schnelles Tippen oder gedrückt gehaltene Tasten, und wer sich technisch
  auskennt, kann die Messung verändern (z. B. mit den Entwicklerwerkzeugen des Browsers). Es gibt keine automatische
  Entscheidung.
  Die Schüler:innen erfahren im Hinweis auch, dass Sie je Aufgabe und für die ganze Abgabe den Anteil roter Zeichen sehen.
- **Wo die Tippzeiten liegen:** bis zur Abgabe nur im Arbeitsspeicher der geöffneten Seite – nicht im Zwischenstand auf
  dem Gerät, nicht in der Zwischenstand-PDF und damit auch nicht in einem online gesicherten Zwischenstand –, dann im Erstversuch und in der Abgabe (nur verschlüsselt, lesbar nur für
  Sie). Nach der Abgabe hält die Seite sie nicht mehr – eine Abgabe wird nie nachträglich ersetzt. Wird die Seite neu geladen oder mit einem Zwischenstand-Code bzw. einer Zwischenstand-PDF weitergeschrieben, gilt der bis dahin geschriebene
  Text deshalb als „ohne Messung“ (ohne Färbung); gemessen wird ab dann neu. Sie gehen nie an einen KI-Dienst oder an
  LanguageTool, stehen nie in der Lösungs-PDF der Schüler:innen, und beim Schreiben zeigt die Seite sie nicht an.
  Gelöscht werden sie mit dem Eintrag (Löschfrist). Das gilt mit der eingecheckten Einstellung
  `TT_KEEP_IN_DRAFT = false`; mit `true` stünden sie zusätzlich unverschlüsselt im Zwischenstand und in der
  Zwischenstand-PDF und verschlüsselt in einem online gesicherten Zwischenstand (siehe [Entwicklung](#entwicklung)).
- **Widerspruch (Art. 21 DSGVO):** Im ausführlichen Datenschutzhinweis – auf dem Angaben-Bildschirm und im
  Schreibbereich unter den Aufgaben – hat der Widerspruch einen eigenen Abschnitt **„Widerspruch gegen die
  Tippzeit-Messung“** (getrennt von „Deine Rechte“, dort steht ein Verweis) mit dem Schalter **„Tippzeiten für dieses
  Feibeitsblatt nicht messen“**; die Seite „Impressum & Datenschutz“ sagt, wo er steht. **Bei Partner- und
  Gruppenarbeit wird nie gemessen** (Entscheidung des Betreibers vom 24.11.2026) – dort gibt es weder den Satz noch den
  Abschnitt noch den Schalter, und Ihre Übersicht zeigt „ohne Messung (Live-Gruppenarbeit)“ bzw. „ohne Messung (Partner-
  oder Gruppenarbeit)“. Die
  Kurzfassungen auf dem Angaben-Bildschirm und im Schreibbereich nennen die Messung in genau einem neutralen Satz:
  „Beim Schreiben misst diese Seite außerdem die Tippzeiten und markiert eingefügten Text für deine Lehrkraft; widersprechen
  kannst du unter „Alle Informationen zum Datenschutz“.“ (Entscheidung des Betreibers vom 27.10.2026 nach Rechtsprüfung, um das
  Markieren erweitert am 02.12.2026; nicht bei Gruppen).
  Mit dem Haken misst die Seite nicht mehr, markiert eingefügten Text nicht mehr und verwirft die schon gemessenen Werte (der
  Zwischenstand merkt sich den Widerspruch, auch in einem danach gesicherten – online wie als Zwischenstand-PDF); ein schon
  gesendeter Erstversuch wird mit derselben Kennung ohne Tippzeiten ersetzt – scheitert das, beim nächsten Öffnen. Die
  alte Fassung bleibt dabei (verschlüsselt) noch bis zu 7 Tage, bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage, in
  der Datensicherung der Datenbank. Erstversuch und Abgabe tragen dann nur den Vermerk, und Sie sehen „Tippzeiten: ohne
  Messung (widersprochen).“ – das ist ein Recht der Schüler:innen und kein Anlass für einen Verdacht. Wird der Haken
  wieder entfernt, misst die Seite erst ab dann wieder.
  **Geltungsbereich:** Der Server kennt die Person nicht – der Widerspruch steht im Zwischenstand des Geräts. Er gilt für
  die Bearbeitung auf diesem Gerät, in jedem weiteren Tab mit demselben Stand (dort sofort; zurücknehmen lässt er sich
  nur in dem Tab, in dem man es tut) und in Zwischenständen, die danach gesichert werden (online und als PDF-Datei – wer so
  einen Stand auf einem anderen Gerät lädt, bringt den Widerspruch mit); ein älterer Stand (Zwischenstand-Code oder
  Zwischenstand-PDF) nimmt ihn beim Laden auf diesem Gerät nicht zurück. Wer auf einem anderen Gerät oder nach
  „Abbrechen und Zwischenstand löschen“ neu anfängt, muss den Haken erneut setzen; ein Erstversuch, der auf einem anderen
  Gerät gesendet wurde, lässt sich vom Browser nicht ersetzen (Sie können ihn löschen). Während die Abgabe gesendet wird,
  wirkt der Schalter nicht (die Seite sagt das; scheitert das Senden, gilt er wieder). Nach der Abgabe lassen sich die
  Tippzeiten nur zusammen mit der ganzen Abgabe löschen: den Eintrag löschen und – wenn gewünscht – mit gesetztem Haken
  neu abgeben lassen. Das gilt auch, wenn in einem zweiten Tab mit demselben Stand widersprochen wird, nachdem in einem Tab
  abgegeben wurde oder während die Abgabe noch gesendet wird: Die angekommene Abgabe behält die Tippzeiten (Entscheidung des
  Betreibers vom 08.11.2026, siehe [KI-Feedback mit der Checkliste und Lösungen nach der Abgabe](#ki-feedback-mit-der-checkliste-und-lösungen-nach-der-abgabe)). All das
  sagen die Hinweistexte den Schüler:innen (den Fall mit dem zweiten Tab deckt der Satz zum Löschen nach der Abgabe ab).
- **Größe:** Die Tippzeiten machen eine Abgabe ungefähr doppelt so groß. Wäre der verschlüsselte
  Umschlag größer als 400 KB oder lehnt der Server die Abgabe als zu groß ab, geht sie einmal ohne Tippzeiten
  („nicht übermittelt – die Abgabe wäre sonst zu groß gewesen“) – eine Abgabe scheitert nie an den Tippzeiten. (Mit
  `TT_KEEP_IN_DRAFT = true` gilt das Doppelte auch für den Zwischenstand; passt er dann nicht mehr in den Speicher des
  Browsers, wird er ohne Tippzeiten gespeichert.)
- **Entscheidungen des Betreibers (27.10.2026, nach Rechtsprüfung):** Die erste Ebene – die Kurzfassungen auf dem
  Angaben-Bildschirm und im Schreibbereich – nennt die Messung in einem neutralen Satz, ohne Hervorhebung und ohne
  Aufforderung, und sagt, wo man widerspricht; der Widerspruch hat im ausführlichen Hinweis einen eigenen Abschnitt,
  getrennt von den übrigen Informationen (Art. 21 Abs. 4 DSGVO). Unter „Welche Daten?“ steht sachlich, dass die Seite
  beim Schreiben die Zeitpunkte der Eingaben im Browser ausliest und bis zur Abgabe im Arbeitsspeicher hält – ein Zugriff
  auf das Gerät im Sinne von § 25 TDDDG; der Hinweis nennt das als Tatsache und behauptet weder eine Ausnahme nach § 25
  Abs. 2 TDDDG noch eine Einwilligung. Das Speichern der Tippzeiten im Zwischenstand auf dem Gerät bräuchte nach Annahme
  des Betreibers eine Einwilligung nach § 25 Abs. 1 TDDDG – deshalb speichert die Seite sie dort nicht und fragt keine
  Einwilligung ab. **Weiter vom Betreiber zu prüfen:** die Abwägung des berechtigten Interesses bei minderjährigen
  Schüler:innen, ob eine Datenschutz-Folgenabschätzung (Art. 35 DSGVO) nötig ist und ob schon das Erfassen der
  Eingabezeitpunkte im Arbeitsspeicher samt Senden mit Erstversuch und Abgabe eine Einwilligung nach § 25 Abs. 1 TDDDG
  braucht – nach den Leitlinien 2/2023 des Europäischen Datenschutzausschusses zum technischen Anwendungsbereich von
  Art. 5 Abs. 3 der ePrivacy-Richtlinie (Rn. 38 und 53) wahrscheinlich. Der Hinweis nennt den Zugriff nur als Tatsache
  und ersetzt keine Einwilligung.
- **Eingefügter Text (Entscheidungen des Betreibers vom 02.12.2026):** Einfügen ist erlaubt; dass Text eingefügt wurde, gehört
  zur Tippzeit-Messung – dieselbe Rechtsgrundlage (Art. 6 Abs. 1 Buchst. f DSGVO), derselbe Widerspruch (nach einem Widerspruch
  wird nichts markiert), bei Partner- und Gruppenarbeit nie. Die Markierung steht wie die Tippzeiten nicht im Zwischenstand –
  nach einem Neuladen gilt auch eingefügter Text als „ohne Messung“; diese Lücke ist hingenommen. Der Satz in den Kurzfassungen
  nennt das Markieren („… und markiert eingefügten Text für deine Lehrkraft …“), der ausführliche Hinweis nennt es unter „Wozu“,
  „Welche Daten?“ (samt dem Zugriff auf das Gerät nach § 25 TDDDG), bei der Rechtsgrundlage und beim Widerspruch. **Weiter vom
  Betreiber zu prüfen:** dieselben Punkte wie oben – das Markieren erweitert die Messung.

### Videos von YouTube

Bei einem Feibeitsblatt mit eingebetteten Videos (siehe [Lehrkraft, Schritt 3](#so-arbeiten-sie-als-lehrkraft)) sehen die
Schüler:innen unter dem Material zuerst nur einen Platzhalter mit dem festen Satz „Erst nach diesem Klick wird das Video von
YouTube (Google) geladen. Dabei erhält Google unter anderem deine IP-Adresse und kann Cookies setzen; Daten können in die USA
gelangen.“ Erst der Klick auf „Video von YouTube laden“ lädt dieses eine Video – das ist die Einwilligung (Art. 6 Abs. 1
Buchst. a DSGVO, für Cookies zusammen mit § 25 Abs. 1 TDDDG). Sie gilt je Video und je Aufruf und wird nirgends gespeichert
(nicht im Zwischenstand, nicht im Browser, nicht in PDF-Dateien); deshalb kann der Hinweis sagen, dass diese Seite nicht
speichert, welche Videos jemand geladen hat. Die Kurzfassungen des Datenschutzhinweises (Angaben-Bildschirm, unter den
Aufgaben) bekommen bei solchen Blättern einen eigenen Absatz zu YouTube; der ausführliche Hinweis nennt Zweck,
Rechtsgrundlage, Daten, Google Ireland Limited als Empfänger (Übermittlung in die USA laut Google über das EU-US Data
Privacy Framework, ersatzweise Standardvertragsklauseln), Speicherdauer, Freiwilligkeit und den Widerruf. Bei Blättern
ohne Videos ändert sich am Hinweis nichts. Die Seite „Impressum & Datenschutz“ beschreibt Videos in einem eigenen
Abschnitt in allgemeiner Form (welches Blatt Videos hat, weiß sie ohne Code nicht) – samt dem QR-Code auf dem analogen
Arbeitsblatt, der direkt zu YouTube führt. Nach dem Ausrollen bitte einmal mit einem echten Video prüfen (unter der
Worker-Adresse und über GitHub Pages), ob es abspielt: Die Tests ersetzen YouTube durch eine Attrappe.

**Weiter vom Betreiber zu prüfen** (der Hinweis behauptet dazu nichts):

- **Gemeinsame Verantwortlichkeit:** Ob der Betreiber für das Einbetten zusammen mit Google verantwortlich ist (Art. 26
  DSGVO; EuGH, Urteil vom 29.07.2019, C-40/17 „Fashion ID“, zum Einbinden fremder Inhalte, die Daten an den Anbieter
  schicken) und ob es dafür eine Vereinbarung bräuchte bzw. welche Angaben dann im Hinweis fehlen.
- **Einwilligung Minderjähriger:** Art. 8 DSGVO (in Deutschland 16 Jahre) gilt für Dienste der Informationsgesellschaft,
  die einem Kind direkt angeboten werden; ob das auf das Laden eines eingebetteten Videos zutrifft und ob jüngere
  Schüler:innen dann wirksam einwilligen können, ist offen. Ebenso die Altersanforderungen in den Nutzungsbedingungen von
  YouTube (aus der Entwicklungsumgebung nicht abrufbar, deshalb nicht geprüft). Eine Altersabfrage wie bei der
  Rechtschreibprüfung gibt es bewusst nicht – nur den einen Klick.
- **Freiwilligkeit:** Eine Einwilligung muss freiwillig sein (Art. 7 Abs. 4 DSGVO). Setzt eine Aufgabe das Video voraus,
  ist das fraglich; der Hinweis verspricht deshalb kein „ohne Nachteil“. Lehrkräften wird empfohlen, Aufgaben auch ohne das
  Video lösbar zu stellen.
- **Gruppenarbeit:** Bei Partner- oder Gruppenarbeit lädt jedes Gerät ein Video für sich (der Klick gilt nur dort; an
  einem gemeinsamen Gerät klickt eine Person für alle); die Hinweise stehen auf dem Angaben-Bildschirm und beim
  Dazuschalten in der „ihr“-Form.
- **Stand der Übermittlungsgrundlage:** ob die Google LLC weiterhin nach dem EU-US Data Privacy Framework zertifiziert ist
  und was Google zu `youtube-nocookie.com` (Cookies und ähnliche Daten trotz des Namens) und zur Speicherdauer sagt.

### KI-Feedback mit der Checkliste und Lösungen nach der Abgabe

Seit dem 02.12.2026 (Wunsch der Lehrkraft) **gleicht die KI die Antworten nur noch mit der bestätigten Checkliste ab**
(siehe [So arbeiten Schüler:innen, Schritt 6](#so-arbeiten-schülerinnen)): erfüllte Punkte grün mit Häkchen, fehlende orange mit
Fragezeichen, angesprochene, aber falsche rot mit Kreuz (seit dem 09.12.2026; vorher alles Nicht-Erfüllte rot mit Sanduhr), je Aufgabe bis zu fünf Prüfungen (beim Lückentext drei, danach werden die richtigen Wörter vorgesagt), nach jeder auf
Wunsch ausführlichere Hinweise. Das ersetzt das bisherige KI-Feedback mit Stichpunkten („Das gelingt dir schon“, „Tipps zum
Überarbeiten“, je Aufgabe einmal) und die **finale KI-Rückmeldung nach der Abgabe** (08.11. bis 02.12.2026: vorausgewählt,
abwählbar, mit einer Wartezeit von 30, 60 oder 90 Sekunden und vom Server verschlüsselt zur Abgabe gelegt). **Nach der Abgabe
geht nichts mehr an eine KI;** stattdessen holt die Bestätigungsseite die Lösungen – Checkliste, Lösungsteil (Musterlösungen,
Informationen zur Sachlage, Fachbegriffe) und die Lösungen von Lückentexten und Weltkarten – für die Lösungs-PDF (siehe
[Schritt 7](#so-arbeiten-schülerinnen)). **Ohne bestätigte Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback**
(Entscheidung der Lehrkraft: „Kein KI-Feedback bis zur Bestätigung“); Ihre Übersicht markiert Blätter, denen sie fehlt.

Der Datenschutzhinweis sagt das an den Stellen, die sonst nicht mehr stimmten: die Kurzfassung („… wenn du das KI-Feedback
anforderst – die KI vergleicht sie dann mit der Checkliste deiner Lehrkraft.“), der Hinweis unter dem Feedback-Button (bis zu
fünfmal je Aufgabe, beim Lückentext dreimal; „Ausführlichere Hinweise erhalten“ schickt die geprüfte Antwort noch einmal an
die KI), der ausführliche Hinweis unter „Wozu …“ (welche Punkte der Checkliste die Antwort schon erfüllt; die Lösungen nach der
Abgabe ohne KI), „Wer bekommt die Daten?“ (der KI-Dienst bekommt die Antworten zusammen mit den Aufgaben, dem Material, der
Checkliste und den Erwartungen der Lehrkraft – ihren Vorschlägen für die Checkliste; nach der Abgabe geht nichts mehr an die KI), die Rechtsgrundlage (Art. 6 Abs. 1 Buchst. b DSGVO
für das KI-Feedback, die finale Rückmeldung entfällt) und „Entscheidet die KI über dich?“ („Die KI zeigt nur, welche Punkte der
Checkliste deine Antwort schon erfüllt, und gibt Hinweise – keine Noten.“). Damit entfallen die offenen Fragen zur
vorausgewählten finalen KI-Rückmeldung (Rechtsgrundlage, „freiwillige Basis“ der Handreichung des HKM).

**Ältere Daten bleiben lesbar:** Zwischenstände und Zwischenstand-PDF-Dateien mit dem früheren KI-Feedback lassen sich weiter
laden (die Datei sagt dazu „Dieses KI-Feedback stammt aus einer älteren Fassung von Feibeitsblatt …“); Ihre Übersicht zeigt
früheres KI-Feedback und eine damals gespeicherte finale KI-Rückmeldung wie bisher (eine, die nicht zu den abgegebenen
Antworten passt, nicht: „Eine gespeicherte finale KI-Rückmeldung bezieht sich nicht auf die abgegebenen Antworten …“). Noch
geöffnete ältere Seiten bekommen die Prüfung im früheren Format; fragen sie nach der Abgabe noch eine finale Rückmeldung an,
lehnt der Server ab („Eine finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr.“) – dabei geht nichts an eine KI, und
nichts wird gezählt.

**Hinweis zu den Musterlösungen:** Die Musterlösung nennt die Lösung vollständig, auch wenn die Hinweise der KI sie während
der Bearbeitung nicht verraten. Wer ein Blatt nacheinander in mehreren Klassen einsetzt, muss damit rechnen, dass
Lösungs-PDFs weitergegeben werden – und wer den Code kennt, kann die Lösungen schon mit einer erfundenen Abgabe holen (siehe
[Sicherheit](#sicherheit)).

**Weiter vom Betreiber zu prüfen** (der Hinweis behauptet dazu nichts):

- **Öffentliche Checkliste schon während der Bearbeitung:** Die bestätigte Checkliste ist ab dem Bestätigen für alle
  abrufbar, die den Code kennen (Adresse mit `#checkliste=` und dem Code) – in der Regel also schon, während die
  Schüler:innen noch schreiben, nicht erst mit dem gedruckten Arbeitsblatt.
- **Öffentlicher Code eines Escape-Rooms:** Steht der Code im öffentlichen Quelltext eines Escape-Rooms, kann jede:r mit
  einer erfundenen Abgabe die Lösungen holen (Musterlösungen und Lösungen von Lückentexten und Weltkarten) und so Inhalte des
  Lösungsteils und Ihrer Vorschläge für die Checkliste erfahren.

**Abgaben werden nie nachträglich ersetzt (seit dem 08.11.2026):** Bis dahin reichte der Browser die damalige finale
Rückmeldung in den ersten 15 Minuten nach der Abgabe nach und ersetzte dabei den ganzen verschlüsselten Umschlag der Abgabe;
ein manipulierter Browser hätte so andere Antworten unterschieben können. Seitdem wird eine Abgabe nachträglich nie mehr
ersetzt (ältere, noch zwischengespeicherte Seiten, die weiter nachreichen wollen, ändern nichts), und wer die Lösungen nach
der Abgabe bekommen hat, kann dieselbe Bearbeitung nicht mehr verbessert neu abgeben. Bleibt: Das KI-Feedback **vor** der
Abgabe (erste Fassung, Prüfungen, Erstversuch) stammt aus dem Browser und ließe sich mit einem manipulierten Browser fälschen –
es dient nur zum Überarbeiten.
**Folge (Entscheidung des Betreibers vom 08.11.2026):** Widerspricht eine Schülerin
bzw. ein Schüler der Tippzeit-Messung in einem zweiten Tab mit demselben Stand, nachdem in einem Tab abgegeben wurde (oder
während die Abgabe noch gesendet wird), entfernt das die Tippzeiten nicht mehr aus der Abgabe; nach der Abgabe lassen sie
sich nur zusammen mit der ganzen Abgabe löschen – so sagt es der Datenschutzhinweis schon (siehe [Tippzeiten](#tippzeiten)).

### KI-Feedback je Aufgabe

Seit dem 17.11.2026 (Wunsch der Lehrkraft) gibt es neben dem Button unten den Button „KI-Feedback nur zu dieser Aufgabe“ (siehe
[So arbeiten Schüler:innen, Schritt 6](#so-arbeiten-schülerinnen)); seit dem 02.12.2026 sind je Aufgabe bis zu fünf Prüfungen
möglich (beim Lückentext drei) statt einer. Beim Button einer Aufgabe schickt der Browser nur die Antwort zu dieser Aufgabe
(die übrigen Antworten leer) mit ihrer Nummer an den Server, und von dort geht sie mit dieser einen Aufgabe an die KI; der
Button unten schickt nur die Antworten der Aufgaben, zu denen noch Prüfungen übrig sind und die sich seit der letzten
Prüfung geändert haben. Der Erstversuch wird nach der ersten Prüfung jeder weiteren Aufgabe mit derselben Kennung ersetzt und
enthält nur die Aufgaben, die schon geprüft sind; die ersetzte Fassung bleibt bis zu 7 Tage (bei einem bezahlten
Cloudflare-Tarif bis zu 30 Tage) in der Datensicherung der Datenbank, und die Löschfrist beginnt mit jedem Ersetzen neu. Wie oft
eine Aufgabe schon geprüft wurde, merkt sich nur der Browser; der Server erzwingt es nicht.

Auf Blättern mit diesen Buttons nennt der Datenschutzhinweis unter dem Feedback-Button beide Buttons und sagt, dass beim
Button einer Aufgabe nur diese Antwort an die KI geht; ebenso die Feedback-Dialoge. Der Hinweis unter dem Feld „Klasse“ bleibt
unverändert – was er sagt, gilt auch, wenn weniger Antworten gesendet werden.

**Weiter vom Betreiber zu prüfen** (Stand 17.11.2026; der Hinweis behauptet dazu nichts): Der ausführliche Hinweis sagt
„Deine Lehrkraft sieht deine Antworten (mit KI-Feedback deine erste und deine überarbeitete Fassung) …“; bei Feedback nur zu
einzelnen Aufgaben gibt es eine erste Fassung nur zu diesen Aufgaben. Ob das präzisiert und das Ersetzen des Erstversuchs dort
ausdrücklich genannt werden soll, ist offen.

### Empfehlungen

1. Prüfen Sie als Betreiber **vor** der Nutzung Cloudflare (Hosting und Datenbank), den gewählten KI-Anbieter,
   LanguageTool und – wenn Lehrkräfte Videos einbetten – YouTube (Google; siehe [Videos von YouTube](#videos-von-youtube)). Setzen Sie Feibeitsblatt im Unterricht ein, klären Sie außerdem, ob Ihre Schule oder Ihr Land Vorgaben
   für digitale Werkzeuge macht.
2. Ein **Auftragsverarbeitungsvertrag (AVV/DPA)** mit den Anbietern ist, soweit erforderlich, vom Betreiber als
   Verantwortlichem abzuschließen. Ob ein Anbieter für kostenlose Konten einen AVV anbietet, ist beim Anbieter zu
   prüfen.
3. **Informieren Sie Schüler:innen und gegebenenfalls die Eltern**, welche Daten wohin gehen. Der eingebaute
   Datenschutzhinweis nach Art. 13 DSGVO (Angaben-Bildschirm, unter dem Feedback-Button und auf der Seite „Impressum &
   Datenschutz“) nennt den Betreiber als Verantwortlichen, Zweck, Rechtsgrundlagen, Daten, alle Empfänger mit Sitz und
   Übermittlungsgrundlage, Speicherdauer, Freiwilligkeit, Rechte und Beschwerderecht – mit den Angaben aus
   `window.FEIBEITSBLATT_OPERATOR` ([Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen)). Bei
   Feibeitsblättern mit YouTube-Videos nennt er YouTube (Google) von selbst.
   Für Eltern eignet sich zusätzlich der [Textbaustein unten](#textbaustein-für-schülerinnen-und-eltern). Wechseln Sie den
   KI-Anbieter, tragen Sie eine Reserve ein oder verlängern Sie die Löschfrist, muss die Information erneuert werden (der
   Hinweis in der Seite passt sich selbst an). Die Konten bei Cloudflare und beim KI-Anbieter sollten dem Betreiber
   gehören, der im Hinweis als Verantwortlicher steht.
4. Weisen Sie die Schüler:innen an, **keine personenbezogenen Daten in die Antworten** zu schreiben (keine Namen,
   Adressen, Gesundheits- oder Familienangaben). Auch Aufgaben, Vorschläge für die Checkliste, Checkliste und Lösungsteil sollten keine
   enthalten.
5. **Legen Sie eine Löschfrist fest** (Schritt 9) – Abgaben und Erstversuche werden danach automatisch gelöscht.
   Notieren Sie Bewertungen außerhalb von Feibeitsblatt. Heruntergeladene Lösungs-PDFs fallen nicht unter die Löschfrist –
   löschen Sie sie selbst, sobald Sie sie nicht mehr brauchen (bei einem Löschwunsch auch diese Dateien). Nach der Korrektur können Sie auch früher löschen („Alle
   Abgaben dieses Feibeitsblattes löschen“); nicht mehr benötigte Feibeitsblätter löschen Sie selbst.
6. **Rechte der Schüler:innen umsetzen.** Der Datenschutzhinweis nennt den Betreiber (E-Mail) als Ansprechpartner für
   Auskunft, Berichtigung, Löschung, Einschränkung, Widerspruch und den Widerruf der Einwilligung zur
   Rechtschreibprüfung (die Einwilligung zum Laden von YouTube-Videos widerruft man, indem man keine weiteren Videos lädt;
   was Google dabei erhalten hat, kann nur Google löschen – Feibeitsblatt speichert dazu nichts) – und, weil nur Sie die verschlüsselten Abgaben lesen und einzeln löschen können, auch Sie. Auskunft: die Einträge dieser Person in der Übersicht
   aufklappen – bei Partner- oder Gruppenarbeit die Zeile ihrer Gruppe (sie enthält die Antworten aller Mitglieder). Hat sie
   abgegeben, blendet die Liste ältere Erstversuche derselben Person (gleiche Klasse, Kürzel und
   Geburtstag, z. B. auf einem anderen Gerät begonnen) bzw. derselben Gruppe (gleiche Klasse und Kürzel) aus – der Zähler über der Liste nennt ihre Anzahl, und in den
   Details der Abgabe zeigt „… ältere Erstversuche dieser Person“ sie beim Aufklappen mit erster Fassung und KI-Feedback;
   für eine vollständige Auskunft gehören sie dazu. Löschung: in den aufgeklappten Details „Diesen Eintrag löschen“ – das
   löscht den Eintrag samt dieser ausgeblendeten Erstversuche (auch sehr viele, in mehreren Schritten), alle anderen
   Einträge bleiben. Einträge, die sich nicht entschlüsseln lassen, haben in der Liste einen eigenen Knopf „Eintrag
   löschen“. Falsche Angaben (z. B. ein vertipptes Kürzel): den Eintrag löschen und neu abgeben
   lassen. Eine Gruppenabgabe lässt sich nur als Ganzes löschen – möchte ein Mitglied die Löschung, betrifft das die
   gemeinsame Abgabe (gegebenenfalls gibt der Rest der Gruppe neu ab). Der Messung der Tippzeiten widersprechen die
   Schüler:innen bis zur Abgabe selbst mit dem Schalter im Abschnitt „Widerspruch gegen die Tippzeit-Messung“ des
   ausführlichen Datenschutzhinweises ([Tippzeiten](#tippzeiten)); nach der
   Abgabe lassen sich die Tippzeiten nur zusammen mit der ganzen Abgabe löschen: den Eintrag löschen und – wenn gewünscht –
   mit gesetztem Haken neu abgeben lassen. Ein auf einem anderen Gerät gesendeter Erstversuch mit Tippzeiten (in den
   Details der Abgabe unter „ältere Erstversuche“) lässt sich nur so entfernen. Über eine Einschränkung oder einen anderen
   Widerspruch entscheidet der Betreiber als Verantwortlicher (sind Sie es nicht selbst, stimmen Sie sich mit ihm ab). Nach dem Löschen hält Cloudflare die Daten noch bis zu 7 Tage (bei einem bezahlten Tarif bis
   zu 30 Tage) in der Datensicherung der Datenbank.
7. Wählen Sie den KI-Anbieter mit Blick auf seine Datenbedingungen. Empfohlen ist Cloudflare Workers AI (kein
   weiterer Empfänger); als „nicht für den Schuleinsatz geeignet“ gekennzeichnet sind Gemini (Altersgrenze 18),
   OpenRouter (kostenlose Modelle dürfen Eingaben protokollieren) und Cerebras (kein dauerhaftes Gratiskontingent).

### Textbaustein für Schüler:innen und Eltern

Platzhalter in eckigen Klammern bitte ersetzen; die Empfängerliste muss zu Ihren KI-Einstellungen passen (sie steht
auch im Datenschutzhinweis unter dem Feedback-Button und auf der Seite „Impressum & Datenschutz“). Der Baustein
beschreibt auch die Tippzeit-Messung und den Widerspruch dagegen – so vollständig wie der ausführliche
Datenschutzhinweis (die Kurzfassungen in der Seite nennen die Messung nur in einem Satz). Er richtet sich auch an die
Schüler:innen.

> Liebe Schülerinnen und Schüler, liebe Eltern,
>
> im Fach [Fach] nutzen wir die Schreibplattform „Feibeitsblatt“. Feibeitsblatt ist ein privates, nicht kommerzielles
> und kostenloses Angebot von [Betreiber, Anschrift, E-Mail] – kein Angebot der Schule; verantwortlich für die Daten ist
> der Betreiber. Alle Informationen stehen auf der Seite „Impressum & Datenschutz“ (Link unten auf jeder Seite von
> Feibeitsblatt). Zweck ist das Üben des Schreibens mit einer automatischen Rückmeldung, die zeigt, welche Punkte einer
> Checkliste der Lehrkraft eine Antwort schon erfüllt, und – über die Tippzeiten (siehe unten) – das Sichtbarmachen des Schreibprozesses, damit die
> Lehrkraft bei Auffälligkeiten mit der Schülerin bzw. dem Schüler über die Arbeitsweise sprechen kann.
> Rechtsgrundlagen sind die Nutzung des kostenlosen Angebots (Art. 6 Abs. 1 Buchst. b DSGVO)
> für Bearbeiten, Abgeben und das freiwillige KI-Feedback, die Einwilligung (Art. 6 Abs. 1 Buchst. a DSGVO) für die
> Rechtschreibprüfung [und das Laden von YouTube-Videos] und das berechtigte Interesse (Art. 6 Abs. 1 Buchst. f DSGVO) für die Tippzeiten sowie für den
> Aufruf der Seite und den Schutz vor Missbrauch (sichere Bereitstellung). Gespeichert werden Namenskürzel, Geburtstag (Tag und Monat, ohne Jahr), Klasse und die Texte samt ihren Tippzeiten – bei Partner- oder
> Gruppenarbeit die Namenskürzel aller Mitglieder und die Klasse, ohne Geburtstag; wer sie einträgt, trägt die Kürzel der
> anderen mit ein –, verschlüsselt, nur für die Lehrkraft lesbar, auf Servern von Cloudflare, Inc. (USA; Datenbank in der EU) und [Frist] Tage nach dem Eingang automatisch
> gelöscht (danach noch bis zu 7 Tage – bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage – in der Datensicherung). Bis zur Abgabe liegt der
> Zwischenstand im Browser des benutzten Geräts; bei Einzelarbeit schickt die Seite ihn außerdem etwa alle 30 Sekunden (ohne
> Fotos) verschlüsselt an die Lehrkraft, damit sie schon vor der Abgabe sieht, wie weit jemand ist – die Abgabe ersetzt ihn. [Bei Partner- oder Gruppenarbeit arbeiten die Schüler:innen live an einem
> oder an mehreren Geräten: Der gemeinsame Stand der Gruppe (Antworten, KI-Feedback, Namenskürzel und Klasse) wird dann
> laufend auf dem Server gespeichert – verschlüsselt mit einem Schlüssel, der aus dem Code des Arbeitsblattes, einem
> Zugangswort und einem Zahlencode der Gruppe entsteht; lesen und ändern kann ihn, wer alle drei kennt, die Lehrkraft
> nicht. Er wird 30 Tage nach der letzten Änderung gelöscht; nach der Abgabe bleiben die Lösungen zum Herunterladen, bis
> die Abgabe gelöscht ist. Tippzeiten werden bei Partner- und Gruppenarbeit nicht erfasst.] Nur wenn die Schülerin bzw. der Schüler auf „Zwischenstand sichern (online
> und als PDF-Datei)“ klickt, wird er zusätzlich verschlüsselt auf dem Server gespeichert – ohne Namen daneben: Den
> Schlüssel bildet ein Zwischenstand-Code, den der Server nie erhält und der oben in der dabei heruntergeladenen PDF-Datei
> steht. Wer den Code kennt, kann den Stand auf jedem Gerät laden; die Lehrkraft kann ihn nicht lesen. Der Server löscht
> ihn 30 Tage nach dem letzten Sichern, schon vorher nach der Abgabe oder wenn die Lehrkraft das Feibeitsblatt löscht
> (danach liegt er ebenfalls noch bis zu 7 Tage bzw. 30 Tage in der Datensicherung). Cloudflare stützt Übermittlungen in die USA auf das EU-US
> Data Privacy Framework, ersatzweise auf Standardvertragsklauseln. [Falls die Seite über GitHub Pages aufgerufen wird:
> Beim Laden der Seite verarbeitet auch GitHub, Inc. (USA) die IP-Adresse.] [Falls Sie ausgedruckte Arbeitsblätter mit
> QR-Code ausgeben: Der QR-Code führt zu einer Checkliste der Lehrkraft auf feibeitsblatt.janrickmer.de; beim Aufruf
> verarbeiten GitHub, Inc. (USA; liefert diese Seite über GitHub Pages aus) und Cloudflare technisch die IP-Adresse. Die
> Häkchen bleiben nur auf dem Gerät und werden nicht gesendet.] Nach der Abgabe lädt die Seite die Checkliste und die
> Lösungen der Lehrkraft (Musterlösungen, Informationen zur Sachlage, Fachbegriffe) vom Server (ohne Angaben zur Person) für
> eine Lösungs-PDF, die die Schülerin bzw. der Schüler herunterladen kann. [Falls ein Feibeitsblatt das Finale eines Escape-Rooms
> ist: Über den Link am Ende des Escape-Rooms oder die Überblick-PDF übernimmt Feibeitsblatt den vollen Namen, das
> Geburtsdatum, die Klasse, den Bestätigungscode und die Ergebnisse aus dem Escape-Room. Voller Name, Geburtsdatum und
> Bestätigungscode bleiben auf dem Gerät (Zwischenstand und heruntergeladene PDF-Dateien) – außer der Zwischenstand
> wird online gesichert: dann liegen sie verschlüsselt mit darin; an die Lehrkraft gehen nur
> die Ergebnisse, verschlüsselt, an einen KI-Dienst nie. Scheitert die Abgabe aus technischen Gründen, kann die
> Abschluss-PDF (mit diesen Daten und den Antworten) auf eigenen Wunsch per E-Mail an [Betreiber, E-Mail] geschickt
> werden – unverschlüsselt.] [Falls Feibeitsblätter YouTube-Videos enthalten: Ein Video lädt die Seite erst nach einem
> Klick der Schülerin bzw. des Schülers auf „Video von YouTube laden“ (Einwilligung, Art. 6 Abs. 1 Buchst. a DSGVO und
> § 25 Abs. 1 TDDDG); vorher sieht man nur einen Platzhalter. Dabei erhält Google Ireland Limited (Anbieter von YouTube im
> EWR) unter anderem die IP-Adresse und kann Cookies setzen; Daten können in die USA gelangen (Google stützt sich auf das
> EU-US Data Privacy Framework, ersatzweise auf Standardvertragsklauseln). Feibeitsblatt speichert nicht, wer welches
> Video geladen hat. Ausgedruckte Arbeitsblätter verlinken ein Video per QR-Code direkt auf YouTube.]
> Das KI-Feedback ist freiwillig: Wer kein KI-Feedback möchte, gibt ohne ab, und daraus entsteht kein Nachteil. Fordert
> die Schülerin bzw. der Schüler es an, vergleicht eine KI die Antwort mit der Checkliste der Lehrkraft und zeigt, welche
> Punkte schon erfüllt sind, welche noch fehlen und wo noch etwas Falsches steht – zu jeder Aufgabe bis zu fünfmal (beim Lückentext dreimal), auf Wunsch
> mit ausführlicheren Hinweisen. Dafür werden nur die Antworttexte der geprüften Aufgaben (ohne Namen und Angaben zur
> Person) zusammen mit den Aufgaben, dem Material, der Checkliste und den Vorgaben der Lehrkraft an den KI-Dienst [z. B.
> Cloudflare Workers AI – Cloudflare, Inc., USA, derselbe Anbieter, der den Server betreibt] gesendet; nur wenn
> dieser nicht antwortet, ausgelastet ist, sein Tageskontingent aufgebraucht hat oder kein brauchbares Feedback liefert, an
> [Reserve-Dienst mit Sitz, z. B. Groq LLC, USA]. Diese Dienste haben ihren Sitz in den USA; [bei Cloudflare Workers AI:
> die Datenbank liegt in der EU, die KI-Verarbeitung kann auch außerhalb der EU stattfinden;] die Übermittlung stützt
> sich auf [EU-US Data Privacy Framework / Standardvertragsklauseln]. Die KI zeigt nur, welche Punkte erfüllt sind, und
> gibt Hinweise, keine Noten; über die Arbeit entscheidet die Lehrkraft. Nach der Abgabe geht nichts mehr an einen
> KI-Dienst. Beim Schreiben misst Feibeitsblatt die Tippzeiten: für jedes eingegebene Zeichen,
> wie viele Millisekunden seit dem vorangehenden Zeichen vergangen sind (längere Pausen nur als „mehr als 70
> Millisekunden“, keine Uhrzeiten). Die Lehrkraft sieht die Antworten dadurch farbig markiert und je Aufgabe und für die
> ganze Abgabe den Anteil roter Zeichen in Prozent – rot, wenn Zeichen sehr schnell oder in einem Zug entstanden sind
> (z. B. durch Wortvorschläge, Autokorrektur, Diktat oder einen übernommenen Korrekturvorschlag des Browsers). Text aus der
> Zwischenablage einzufügen ist erlaubt; eingefügten Text sieht die Lehrkraft zusätzlich gelb markiert. Das ist kein
> Beweis: Die Färbung dient nur als Anlass für ein Gespräch über die Arbeitsweise – nicht für Noten und nicht bei einem
> Täuschungsverdacht. Für die Messung liest die Seite beim Schreiben im Browser die Zeitpunkte der Eingaben und ob Text eingefügt wurde aus (ein
> Zugriff auf das Gerät im Sinne von § 25 TDDDG); bis zur Abgabe hält sie die Tippzeiten nur im Arbeitsspeicher (nicht im Zwischenstand auf
> dem Gerät, nicht in einer Zwischenstand-PDF-Datei und nicht in einem online gesicherten Zwischenstand); sie gehen nur verschlüsselt mit Erstversuch und Abgabe an die
> Lehrkraft, nie an einen KI-Dienst; beim Schreiben zeigt die Seite sie nicht an. Der Messung kann man jederzeit bis zur
> Abgabe selbst widersprechen – mit dem Schalter „Tippzeiten für dieses Feibeitsblatt nicht messen“ im ausführlichen
> Datenschutzhinweis („Alle Informationen zum Datenschutz“, Abschnitt „Widerspruch gegen die Tippzeit-Messung“; dann wird auch eingefügter
> Text nicht mehr markiert, und die schon gemessenen Werte werden verworfen). Der Haken gilt für die Bearbeitung auf dem jeweiligen Gerät;
> wer auf einem anderen Gerät weiterschreibt, setzt ihn dort erneut. Ein Widerspruch ist für die Lehrkraft als „ohne
> Messung (widersprochen)“ sichtbar – das ist ein Recht der Schülerinnen und Schüler und kein Anlass für einen Verdacht.
> Nach der Abgabe lassen sich die Tippzeiten nur zusammen mit der ganzen Abgabe löschen – über [Betreiber, E-Mail] oder
> die Lehrkraft.
> Schülerinnen und Schüler ab 18 Jahren – mit 16 und 17 Jahren nur
> mit Erlaubnis der Eltern – können auf Wunsch eine Rechtschreibprüfung nutzen, die den Text der jeweiligen Antwort an
> LanguageTool (Learneo, Inc., USA; nach dem EU-US Data Privacy Framework zertifiziert) sendet; vor der ersten Prüfung
> fragt die Seite danach, ohne Bestätigung wird nichts gesendet; die Einwilligung lässt sich für die Zukunft widerrufen,
> indem man die Prüfung nicht mehr nutzt. Es besteht ein Recht auf Auskunft, Berichtigung, Löschung, Einschränkung und
> Widerspruch sowie ein Beschwerderecht bei der Aufsichtsbehörde [z. B. Der Hessische Beauftragte für Datenschutz und
> Informationsfreiheit, Wiesbaden]. Es werden keine Namen, Adressen oder andere personenbezogenen Angaben in die
> Antworten geschrieben. Bei Fragen wenden Sie sich an [Betreiber, E-Mail] oder an [Lehrkraft, Kontakt].

## Kapazität und Grenzen

**LanguageTool (Rechtschreibprüfung):** etwa **20 Prüfungen pro Minute je IP-Adresse** als Spitzenwert, dazu
höchstens 75 KB Text pro Minute. Im Schulnetz gilt das meist für die ganze Schule zusammen, also eher weniger.
Eine einzelne Prüfung ist auf 20 000 Zeichen begrenzt, und LanguageTool macht nur für bis zu 30 falsch
geschriebene Wörter je Prüfung Vorschläge. Ist das Limit erreicht, sehen die Schüler:innen „Gerade prüfen sehr
viele gleichzeitig. Bitte warte eine Minute und versuche es dann noch einmal.“ – oder, falls LanguageTool die
Ablehnung ohne die nötigen Browser-Freigaben sendet (nicht geprüft), „LanguageTool ist gerade nicht erreichbar …“.
Tipp: Nicht alle gleichzeitig prüfen lassen.

Rechenbeispiel: 60 Schüler:innen am Tag mit je etwa 600 Wörtern (≈ 4 000 Zeichen = 4 KB je Prüfung) – selbst drei
Prüfungen je Person (180 am Tag) liegen weit unter jeder Grenze; ein Tageslimit nennt LanguageTool nicht. Eng wird
es nur, wenn mehr als 20 Personen **in derselben Minute** aus demselben Schulnetz prüfen – dann hilft Warten.

**KI-Anbieter:** siehe [Tabelle oben](#ki-anbieter). Zusätzlich hält der Server je Anbieter einen Mindestabstand
zwischen Anfragen ein (Workers AI 0,2 s, Groq 2,5 s, OpenRouter 3,5 s, Gemini 4 s, Cerebras 2 s, andere 1 s) und lässt höchstens etwa
eine Minute Wartezeit zu. Fordern viele Schüler:innen gleichzeitig ein Feedback an, erhalten einige „Gerade fragen
sehr viele gleichzeitig. Bitte versuche es in einer Minute noch einmal.“ In Stoßzeiten kann eine einzelne Anfrage
bis zu etwa 100 Sekunden dauern. Nach der Abgabe geht nichts mehr an die KI – wenn am Stundenende alle gleichzeitig abgeben,
entsteht bei der KI also keine Lastspitze; die Lösungen kommen ohne KI vom Server.

**Cloudflare Workers AI** rechnet in „Neurons“ (kostenlos 10 000 pro Tag für das ganze Konto, Neustart 0:00 Uhr UTC).
Laut Preisliste (Stand 20.10.2026) kostet das Vorgabemodell Gemma 4 je Million Token 9 091 Neurons Eingabe und
27 273 Neurons Ausgabe; einen Rabatt für wiederkehrende (gecachte) Eingaben gibt es dafür nicht – jede Anfrage zahlt
Anweisungen, Aufgaben, Material, Checklisten und Vorschläge für die Checkliste voll. Rechenbeispiel (Schätzung; die echten Token-Zahlen
hängen vom Blatt und davon ab, wie oft die Schüler:innen prüfen lassen):

- Eine Prüfung mehrerer Aufgaben mit 1 800–4 000 Token Eingabe und nur 50–200 Token Ausgabe (die KI nennt nur die Nummern
  erfüllter und fehlender Punkte) kostet etwa **18–42 Neurons**. Viel Material oder viele Aufgaben machen sie teurer.
- Eine Prüfung einer einzelnen Aufgabe („KI-Feedback nur zu dieser Aufgabe“, „Erneut prüfen lassen“) enthält nur diese
  Aufgabe und diese Antwort, zahlt aber die Anweisungen jedes Mal voll: grob **10–20 Neurons**; ausführlichere Hinweise
  (etwas mehr Ausgabe, höchstens fünf Sätze) grob **10–25 Neurons**.
- Prüft eine Klasse mit 30 Schüler:innen bei vier Aufgaben jede Aufgabe im Schnitt zweimal einzeln und holt sich zu jeder
  Aufgabe einmal Hinweise, sind das 30 × 12 = 360 Anfragen, also grob **3 600–9 000 Neurons** – schon für eine Klasse ein
  großer Teil des Tageskontingents. Wer alle Aufgaben zusammen prüfen lässt, braucht deutlich weniger Anfragen; wer jede
  Aufgabe fünfmal prüft und jedes Mal Hinweise holt, deutlich mehr. Für mehrere Klassen am Tag reicht das kostenlose
  Kontingent deshalb nicht sicher; dafür ist die Reserve-KI da (oder die Abgabe ohne KI-Feedback). Dazu kommen je neuem
  Feibeitsblatt die Vorschläge für Checkliste und Lösungsteil (der Lösungsteil mit viel Ausgabe: grob 50–100 Neurons).
- Der Denkmodus der Modelle ist abgeschaltet (er würde die Ausgabe vervielfachen); der Verbindungstest zeigt, ob das
  wirkt. Die Ausgabegrenzen sind großzügig (Prüfung 300 + 100 Token je Aufgabe, höchstens 2 048; Hinweise 700; Checkliste
  400 + 250 je Aufgabe; Lösungsteil 1 400 + 450 je Aufgabe) – berechnet werden nur erzeugte Token.
- Ist das Kontingent aufgebraucht (Cloudflare-Fehler 3036), merkt sich der Server das bis 0:00 Uhr UTC und fragt
  Workers AI bis dahin nicht mehr: Die Reserve-KI übernimmt mit vollem Zeitbudget, sonst bekommen die Schüler:innen
  sofort die Meldung „Das KI-Kontingent für heute ist aufgebraucht …“ und können ohne KI-Feedback abgeben (diese
  Anfragen zählen nicht gegen die Grenzen je Netzwerk und Blatt). Ist ein Modell nur kurz ausgelastet (Fehler 3040),
  weicht der Server auf das nächste aus. Lehnt ein Modell eine Anfrage aus unbekanntem Grund ab, versucht der Server
  sie noch einmal ohne JSON-Modus (der Denkmodus bleibt aus), dann ohne die Einstellung für den Denkmodus und erst dann
  das nächste Modell; gesperrt wird das Modell dafür nur fünf Minuten, nicht den ganzen Tag.
- Den geschätzten Verbrauch über Feibeitsblatt (aus den Token-Zahlen der Antworten, Verbindungstests eingeschlossen)
  zeigen die KI-Einstellungen ([Verbrauch je KI](#verbrauch-je-ki)). Andere Nutzung von Workers AI im selben Konto zählt
  dort nicht mit, verbraucht aber dasselbe Kontingent – genau steht es im Cloudflare-Dashboard unter „Workers AI“.

Rechenbeispiel für **60 Schüler:innen am Tag mit je etwa 600 Wörtern** bei Groq (gpt-oss-120b; die
Limits sind Angaben Dritter, Stand Oktober 2026 – bitte in der Groq-Konsole prüfen):

- Eine Prüfung besteht aus den Anweisungen, den Aufgaben mit Material, Checklisten und Vorschlägen für die Checkliste (≈ 300–800 Token,
  Material bis ≈ 1 200 je Aufgabe), den gesendeten Antworten (600 deutsche Wörter ≈ 1 200–1 600 Token, eine einzelne
  Antwort entsprechend weniger) und einer kurzen Ausgabe (≈ 50–200). Eine Prüfung aller Aufgaben ohne Material kostet
  also grob **2 000–3 500 Token**, eine Prüfung einer einzelnen Aufgabe deutlich weniger; ausführlichere Hinweise ähnlich
  wenig.
- Je Schülerin bzw. Schüler kommen mehrere Anfragen zusammen: bis zu fünf Prüfungen je Aufgabe (beim Lückentext drei) und
  je Prüfung auf Wunsch Hinweise – bei n Aufgaben höchstens 10 · n, meist deutlich weniger. Nach der Abgabe kommt keine
  Anfrage mehr dazu. Die Zahl der Anfragen ist damit höher als früher (bei 60 Schüler:innen und vier Aufgaben schnell
  mehrere Hundert am Tag), die einzelne Anfrage aber kleiner. Bei Groq zählt die Zahl der Anfragen je Modell gegen die
  Grenzen pro Minute und pro Tag (etwa 30 bzw. 1000), die Token gegen die Token-Grenzen. Deshalb macht Feibeitsblatt
  mehrere Dinge:
  1. **Anfrage in Cache-freundlicher Reihenfolge.** Der für alle Schüler:innen eines Blattes gleiche Teil (Anweisungen,
     Aufgaben, Material, Checklisten, Vorschläge für die Checkliste) steht vorn, die Antworten stehen hinten. Groq cacht solche
     Präfixe automatisch (für die gpt-oss-Modelle, laut Groq „best effort“, Cache einige Stunden gültig), und **gecachte
     Token zählen nicht gegen die Minuten- und Tageslimits**. Alle Anfragen mit derselben Auswahl an Aufgaben (z. B. alle
     Prüfungen von „Aufgabe 2“) teilen sich ein Präfix; danach kosten im Wesentlichen nur noch Antworten und Ausgabe. Was
     über das Tageslimit von gpt-oss-120b hinausgeht, übernehmen die weiteren Modelle (Punkt 2), die jeweils ein eigenes
     Tageslimit haben. Hinweise und Prüfungen haben verschiedene Anweisungen und werden getrennt gecacht.
  2. **Alle Modelle gleichzeitig nutzen.** Bei Groq, Cerebras und Gemini gelten die Minutenlimits **je Modell**.
     Der Server verteilt gleichzeitige Anfragen deshalb von Anfang an auf alle Modelle des Anbieters (versetztes
     Startmodell, Mindestabstand je Modell statt je Anbieter), wechselt bei einem Minutenlimit (HTTP 429) sofort
     und ohne Wartezeit zum nächsten Modell und sperrt das erschöpfte Modell nur für die vom Anbieter gemeldete
     Zeit (5–90 s) – die Sperre wird sofort geschrieben, sodass auch schon laufende Anfragen sie sehen. Bei Groq
     stehen so gpt-oss-120b, gpt-oss-20b, Llama 3.3 70B, Llama 4 Scout, Kimi K2, Qwen 3 32B u. a. mit zusammen
     grob 60 000–100 000 Token pro Minute zur Verfügung (Angaben Dritter; die schwächeren Modelle stehen hinten).
  3. **Warten übernimmt der Browser, nicht der Server.** Sind alle Modelle ausgelastet, antwortet der Server sofort
     mit „ausgelastet“ und der Zeit, nach der es frühestens wieder geht. Die Seite der Schülerin bzw. des Schülers
     wartet dann mit Countdown und wiederholt automatisch (bis zu fünf Versuche in etwa vier Minuten, leicht
     zufällig versetzt, damit nicht alle Browser einer Klasse in derselben Sekunde wiederkommen); weiterschreiben
     ist währenddessen möglich. Erst danach – oder nach „Nicht länger warten“ – zählt ein Fehlversuch.
  4. **Reserve-KI.** Erst wenn der erste Anbieter mit allen Modellen ausgelastet ist oder ausfällt, geht die Anfrage
     an die [Reserve-KI](#reserve-ki-zweiter-anbieter), falls eingerichtet.
- **Fazit:** 60 Schüler:innen am Tag mit je 600 Wörtern sind mit einem kostenlosen Groq-Schlüssel voraussichtlich machbar,
  weil Prüfungen kurz sind und der Server über mehrere Modelle ausweicht – wie weit die Grenzen pro Tag reichen, hängt
  davon ab, wie oft geprüft wird (Schätzung). Eine Lastspitze am Stundenende gibt es nicht mehr (nach der Abgabe geht nichts
  an die KI). Lässt eine ganze Klasse in derselben Minute prüfen, verteilt der Server die Anfragen auf alle Groq-Modelle; was
  in der ersten Minute nicht durchgeht, folgt automatisch in der nächsten – ohne dass jemand klicken muss. Eine Reserve-KI
  macht das Ganze unabhängig von einem einzelnen Anbieter. Diese Zahlen beruhen auf Angaben Dritter und sind nicht
  garantiert (prüfen Sie die Limits in der Groq-Konsole); fällt die Kapazität geringer aus, dauert es entsprechend länger,
  aber niemand muss selbst nachklicken.

**Cloudflare, kostenloser Tarif (Workers Free):**

- 100 000 Anfragen pro Tag an den Server (`/api/…`); das Laden der Seite selbst zählt nicht. Neuer Tag ab
  Mitternacht UTC.
- D1-Datenbank: 5 GB Speicher insgesamt, höchstens 500 MB je Datenbank; 5 Millionen gelesene und 100 000
  geschriebene Zeilen pro Tag. Seit dem 1. September 2026 schlagen Datenbankabfragen nach Überschreiten bis
  Mitternacht UTC fehl; gespeicherte Daten bleiben erhalten.
- Für Schulklassen reicht das in aller Regel bei Weitem. Eine Abgabe belegt je nach Textlänge grob einige bis
  einige Dutzend Kilobyte (Schätzung; mit den Tippzeiten etwa doppelt so viel wie ohne – je Zeichen und Fassung kommen
  verschlüsselt rund 1,8 Byte hinzu); Bilder zu Aufgaben belegen bis zu etwa 700 KB je Bild (Base64) und werden
  beim Öffnen eines Blattes je einmal gelesen – auch das zählt zu den gelesenen Zeilen. PDF-Dateien liegen in Teilen
  zu je 512 KB (als Base64 etwa 700 KB) in der Datenbank; eine 6-MB-Datei belegt also 12 Zeilen. Jeder der 12 Abrufe
  beim Herunterladen zählt dabei die Teile der Datei mit, eine 6-MB-Datei kostet also rund 170 gelesene Zeilen je
  Download (30 Schüler:innen: rund 5 000 von 5 Millionen am Tag) – der Browser cacht die Teile, ein zweiter Klick
  lädt nichts neu. Bilder und PDF-Dateien aller Feibeitsblätter zusammen dürfen höchstens 200 MB belegen (als
  Base64 rund 270 MB); so bleibt in der 500-MB-Datenbank genug Platz für Abgaben. Die Lehrkräfte-Übersicht zeigt
  den belegten Speicher an.
- Laufender Zwischenstand (Einzelarbeit, siehe [oben](#laufender-zwischenstand-bei-einzelarbeit)): jedes Senden schreibt
  etwa 2–3 Zeilen, höchstens alle 20 Sekunden je Bearbeitung und nur bei Änderungen. Eine Klasse mit 30 Schüler:innen, die
  eine Stunde lang schreibt, kommt auf grob 11 000 geschriebene Zeilen; bei drei solchen Stunden am selben Tag auf etwa ein
  Drittel des Tageslimits. Dazu fragt Ihre offene Übersicht alle 30 Sekunden die Liste ab (je Eintrag eine gelesene Zeile).
- Cron Trigger: höchstens 5 je Konto; Feibeitsblatt braucht einen (tägliche Löschung). Das automatische Löschen nutzt
  einen Index auf dem Eingangszeitpunkt; je gelöschter Abgabe zählt D1 etwa vier geschriebene Zeilen (mit den
  Indizes) – weit unter dem Tageslimit. Scheitert das Löschen beim Öffnen der Übersicht (z. B. weil das Tageslimit
  der geschriebenen Zeilen erreicht ist), lädt die Übersicht trotzdem.

**Grenzen in Feibeitsblatt:**

| Was | Grenze |
|---|---|
| Aufgaben je Feibeitsblatt | 1 bis 30 |
| Aufgabenstellung / Vorschläge für die Checkliste / Titel | 4000 / 8000 / 200 Zeichen; die Aufgabenstellung wie das Material formatierbar (höchstens 60 Links) |
| Material je Aufgabe | 8000 Zeichen, 60 Links; nur fett, kursiv, unterstrichen und Links (http/https) |
| Bilder je Aufgabe | 5; je Bild höchstens 500 KB nach dem Verkleinern (längste Seite 1600 Pixel); alle Bilder eines Blattes zusammen 12 MB |
| PDF-Dateien je Aufgabe | 3; je Datei höchstens 6 MB; alle PDF-Dateien eines Blattes zusammen 20 MB; Dateiname bis 120 Zeichen |
| YouTube-Videos je Aufgabe | 3; Titel bis 120 Zeichen; Startzeit unter 24 Stunden; belegen keinen Speicher für Dateien (nur Kennung, Startzeit und Titel) |
| Tabelle (Antwortart) | 1–8 Spalten mit je 60 Zeichen Überschrift, 1–30 Zeilen; die ganze Tabelle als Text höchstens 8000 Zeichen |
| Weltkarten-Zuordnung (Antwortart) | 1–40 Karten je Aufgabe (Bezeichnung 120, Hinweis 400 Zeichen, ein Bild – zählt nicht zu den 5 Bildern), je Karte 1–10 richtige Länder, je Blatt höchstens 400 richtige Länder zusammen |
| Lückentext (Antwortart) | 1–40 Lücken, Text samt Lösungen höchstens 4000 Zeichen, je Lösung bzw. Wort 80 Zeichen; ohne Vorgaben je Lücke höchstens 5 weitere richtige Wörter, mit Bausteinen höchstens 20 Ablenker |
| Argumentationswippe | höchstens 3 je Blatt; je Wippe höchstens 24 Argumente mit je 300 Zeichen, Urteilsfrage höchstens 240 Zeichen; zur Checkliste höchstens 5 eigene Punkte (dazu 3 feste); das Bild bei der Abgabe höchstens 160 KB (JPEG) – die verschlüsselte Abgabe darf bei Blättern mit Wippe bis 1000 KB groß sein (sonst 400 KB); passt sie dann noch nicht, geht sie ohne die Bilder der Wippen |
| Foto (Antwortart) | höchstens 3 Foto-Aufgaben je Blatt; je Foto längste Seite 1280 Pixel und höchstens 200 KB als JPEG (alle Fotos einer Abgabe zusammen höchstens 400 KB, bei drei Foto-Aufgaben also je etwa 133 KB) – der Browser verkleinert selbst; die verschlüsselte Abgabe darf bei Blättern mit Foto-Aufgabe bis 1000 KB groß sein (sonst 400 KB) |
| Antwort je Aufgabe / alle Antworten zusammen | 8000 / 40 000 Zeichen (die Seite zeigt ab 7000 Zeichen einen Zähler) |
| KI-Feedback je Aufgabe | bis zu 5 Prüfungen (beim Lückentext 3, danach werden die richtigen Wörter vorgesagt), nach jeder einmal ausführlichere Hinweise (höchstens 5 Sätze bzw. 900 Zeichen); gezählt nur im Browser (je Gerät und Angaben) |
| Abgaben je Feibeitsblatt | 400 Abgaben bzw. 40 MB (bei älteren Abgaben samt den damals gespeicherten finalen KI-Rückmeldungen; eine Klasse braucht weit weniger; mit Fotos etwa 0,2–0,8 MB je Abgabe, also Platz für etwa 50–200 Abgaben) |
| KI-Anfragen je Netzwerk (IP-Adresse) | 2 400 pro Stunde bzw. 4 000 000 Zeichen pro Stunde (am 02.12.2026 angehoben von 480 bzw. 1 600 000: je Schüler:in sind bei n Aufgaben mit KI-Feedback bis zu 10 · n Anfragen möglich – bis zu fünf Prüfungen je Aufgabe, beim Lückentext drei, und je Prüfung einmal ausführlichere Hinweise; meist deutlich weniger, weil eine Prüfung mehrerer Aufgaben eine Anfrage ist und unveränderte Antworten nicht noch einmal gesendet werden. Im Schulnetz teilen sich meist alle Klassen eine IP-Adresse: Bei vier Aufgaben reicht das für etwa 60 Schüler:innen pro Stunde, die alles ausschöpfen, bei üblicher Nutzung für deutlich mehr. Als Zeichen zählen nur die gesendeten Antworten); nur Anfragen, die wirklich zur KI gehen, zählen – ein gestörter KI-Anbieter zählt nicht, ein Lückentext, den der Server ohne KI entscheidet, auch nicht |
| KI-Anfragen je Feibeitsblatt | 6 000 pro Tag (bis zum 17.11.2026: 600, bis zum 02.12.2026: 1 200 – angehoben, weil es mit mehreren Prüfungen und Hinweisen je Aufgabe bis zu 10 · n Anfragen je Schüler:in geben kann und sich alle Klassen mit demselben Code dieses Kontingent teilen; bei Workers AI reicht das Tageskontingent des Kontos meist für deutlich weniger) |
| Abgaben und Erstversuche je Netzwerk (IP-Adresse) | 720 pro Stunde (bis zum 17.11.2026: 360) bzw. 60 MB pro Stunde (je Schüler:in bis zu n + 1 Übermittlungen: nach der ersten Prüfung jeder weiteren Aufgabe ein Erstversuch, der den vorigen ersetzt, und die Abgabe; weitere Prüfungen derselben Aufgabe senden keinen neuen Erstversuch) |
| Lösungen nach der Abgabe | nur zur eigenen, gerade angekommenen Abgabe und nur in den ersten 15 Minuten danach; ohne KI, zählt gegen keine Grenze; danach lässt sich die Abgabe nicht mehr durch eine neue derselben Bearbeitung ersetzen |
| Checkliste und Lösungsteil | höchstens 8 Punkte je Aufgabe, je 160 Zeichen; Musterlösung je Aufgabe 4 000 Zeichen, Informationen zur Sachlage 3 000 Zeichen, höchstens 8 Fachbegriffe (Begriff 80, Erklärung 600 Zeichen); Jahrgangsstufe 1 bis 13; KI-Vorschläge für Checkliste und Lösungsteil zusammen 120 pro Stunde je Netzwerk (IP-Adresse) – jedes neue Feibeitsblatt fragt je einmal |
| Online gesicherte Zwischenstände | je Stand so groß wie eine Abgabe (400 KB, bei Blättern mit Foto-Aufgabe 1000 KB – größer: nur die PDF-Datei); je Feibeitsblatt 600 Stände bzw. 40 MB; je Netzwerk (IP-Adresse) 300 Sicherungen bzw. 60 MB pro Stunde; aufbewahrt 30 Tage nach dem letzten Sichern. Ein unbekannter Zwischenstand-Code zählt wie ein unbekannter Blatt-Code (30 Fehlversuche in 10 Minuten je Netzwerk) |
| Live-Gruppenarbeit | je Feibeitsblatt höchstens 300 Gruppen; je Gruppe höchstens 24 gleichzeitig verbundene Geräte (die Gruppe selbst bis zu 10 Personen); neue Gruppen 120 pro Stunde je Netzwerk (IP-Adresse); je Aufgabe 64 KB (verschlüsselt), Foto-Aufgabe 640 KB, Lösungen nach der Abgabe 1536 KB; je Gerät höchstens 150 Vorschauen und Speicherungen pro Minute (die Seite sendet beim Tippen etwa eine Vorschau je Sekunde und speichert erst nach einer Schreibpause von 1,5 Sekunden, bei Dauertippen alle 8 Sekunden). Kostenloser Cloudflare-Tarif (Stand 13.11.2026): je Tag 100 000 gespeicherte Änderungen und 100 000 Anfragen an Durable Objects (20 eingehende WebSocket-Nachrichten zählen als eine), 13 000 GB-s Laufzeit, 5 GB Speicher – das reicht für etliche Klassen am Tag; ist eine Grenze erreicht, melden die Live-Routen „Die Live-Gruppenarbeit ist gerade nicht erreichbar …“, und Gruppen können ohne Live-Verbindung an einem Gerät arbeiten (alles andere läuft weiter) |
| Hochgeladene Zwischenstand-PDF | 5 MB (die von Feibeitsblatt erzeugten Dateien sind viel kleiner); dasselbe gilt für die Überblick-PDF eines Escape-Rooms |
| Datensatz aus einem Escape-Room (Link oder Überblick-PDF) | höchstens 96 KB (ein größerer wird abgelehnt); darin Texte je 2000 Zeichen, Lösungserläuterungen je 4000, höchstens 20 Stationen mit je 30 Fehlern, 20 Lösungserläuterungen und 20 Zwischenstand-Dateien – mehr wird gekappt. Passt eine Abgabe sonst nicht in den Umschlag, geht sie erst ohne Tippzeiten, dann ohne die Einzelheiten der Fehler („nicht übermittelt“) – sie scheitert nie an diesen Daten |
| Hochgeladene Feibeitsblatt-PDF (Lehrkraft) | 80 MB (ein volles Blatt mit 12 MB Bildern und 20 MB PDF-Dateien ergibt höchstens etwa 45 MB) |
| Bilder und PDF-Dateien aller Feibeitsblätter zusammen | 200 MB (die Übersicht zeigt den belegten Speicher) |
| Löschfrist | 7 bis 365 Tage (Auswahl 7, 14, 30, 60, 90, 180, 365; Vorgabe einer Neuinstallation 30) |

Diese Zähler gelten je Netzwerkadresse, im Schulnetz also meist für die ganze Schule zusammen; mehrere Klassen
parallel können die Stundenlimits erreichen. Die Meldungen lauten dann „Gerade wurden von diesem Netzwerk sehr
viele KI-Rückmeldungen angefordert …“ bzw. „… sehr viele Abgaben gesendet …“; die Antworten bleiben auf dem Gerät
gespeichert.

## Häufige Probleme

| Meldung oder Beobachtung | Ursache und Lösung |
|---|---|
| Unter „Actions“ läuft nichts | Bei einem Fork sind Workflows zunächst abgeschaltet (Schritt 0), oder es gibt noch keinen Branch `main` (Schritt 5). |
| Workflow „Deploy“ meldet „Deployment übersprungen“ | `CLOUDFLARE_API_TOKEN` fehlt (Schritt 4). |
| Workflow scheitert beim Anlegen der Datenbank | Dem Token fehlt „Konto → D1 → Bearbeiten“ (Schritt 2). Token anpassen oder neu erstellen und das Secret ersetzen. |
| Workflow scheitert bei der workers.dev-Subdomain | Im Cloudflare-Dashboard einmal „Workers & Pages“ öffnen und dort eine Subdomain wählen, dann den Workflow erneut starten. |
| Workflow scheitert bei „SETTINGS_SECRET sicherstellen“ | Die Secret-Liste war nicht abrufbar; den Workflow einfach erneut starten. |
| Workflow meldet „Zeitplan für die automatische Löschung nicht gesetzt“ bzw. wrangler „Trigger configuration … was only partially updated … Cron schedules“ | Das Cloudflare-Konto hat schon 5 Cron Trigger (Grenze im Free-Plan). Der Worker selbst ist trotzdem veröffentlicht, `SETTINGS_SECRET` wird trotzdem angelegt; gelöscht werden Abgaben und Zähler dann nur beim Öffnen der Lehrkräfte-Übersicht und gelegentlich bei anderen Aufrufen. Abhilfe: im Dashboard bei einem anderen Worker einen Cron Trigger entfernen und den Workflow erneut starten. Geht das nicht, können Sie die rote Markierung des Workflows hinnehmen – der Worker ist veröffentlicht; öffnen Sie die Übersicht dann bitte regelmäßig, damit gelöscht wird. Die Zeile `"triggers"` in `wrangler.jsonc` bitte nicht entfernen: Dann scheitern schon die Unit-Tests, und es wird gar nichts mehr veröffentlicht. |
| Fehlersuche: Im Dashboard stehen keine Protokolle | Absicht – die gespeicherten Protokolle sind abgeschaltet (siehe [Sicherheit](#sicherheit)). Live mitlesen: `npx wrangler tail` (mit dem API-Token), nichts wird gespeichert. |
| „Dieses Feibeitsblatt ist fehlerhaft eingerichtet. Bitte sag deiner Lehrkraft Bescheid.“ | Es ist kein Lehrkraft-Passwort festgelegt (z. B. nach dem Zurücksetzen). `1104` eingeben und ein Passwort festlegen (Schritt 7). |
| „Deine Lehrkraft hat das KI-Feedback noch nicht eingerichtet – du kannst ohne KI-Feedback abgeben.“ (bzw. „Die Lehrkraft hat das KI-Feedback noch nicht eingerichtet.“) | KI-Einstellungen speichern (Schritt 8). Abgeben (ohne KI-Feedback) geht trotzdem; nach dem Speichern klappt ein neuer Klick auf „KI um ein Feedback bitten“ auch auf schon geöffneten Seiten. |
| Kein Button „KI um ein Feedback bitten“ bzw. „Zu dieser Aufgabe hat deine Lehrkraft (noch) keine Checkliste bestätigt – deshalb gibt es hier kein KI-Feedback.“ | Ohne bestätigte Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback (die Übersicht zeigt „Checkliste fehlt“). In den Blattdetails „Checkliste und Lösungsteil bearbeiten“ → „Checkliste speichern“; schon geöffnete Seiten der Schüler:innen erfahren das erst nach dem Neuladen. Weltkarten-Zuordnungen und Fotos haben nie KI-Feedback. |
| „Du hast deine Antwort seit dem letzten KI-Feedback nicht verändert. Überarbeite sie zuerst – dann lohnt sich eine neue Prüfung.“ | Kein Fehler: Unveränderte Antworten schickt die Seite nicht noch einmal an die KI. |
| „Keine KI-Prüfung mehr übrig“ (bzw. „Keine KI-Prüfungen mehr übrig“) | Kein Fehler: Zu dieser Aufgabe sind die fünf Prüfungen (beim Lückentext drei) verbraucht. Gezählt wird nur auf dem Gerät; abgeben geht wie immer. |
| „Deine Lehrkraft hat die Checkliste zu dieser Aufgabe geändert. Lass deine Antwort bitte noch einmal von der KI prüfen.“ (bei „Ausführlichere Hinweise erhalten“) | Sie haben die Checkliste geändert, nachdem die Aufgabe geprüft wurde. Die Schülerin bzw. der Schüler lässt die Antwort erneut prüfen und holt dann die Hinweise. |
| Rote Warnung „Abgaben und Erstversuche werden noch nicht automatisch gelöscht …“ in der Übersicht | Unter „Datenschutz und Löschfrist“ eine Löschfrist speichern ([Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen)). |
| Impressum und Datenschutzhinweis nennen einen anderen Betreiber | Die Angaben stehen fest ganz oben in `index.html` (`window.FEIBEITSBLATT_OPERATOR`) – bei einer eigenen Installation dort Ihre Angaben eintragen und neu veröffentlichen ([Schritt 9](#schritt-9-betreiber-prüfen-und-löschfrist-festlegen)). |
| Auf „Impressum & Datenschutz“ steht „… konnten gerade nicht geladen werden – deshalb stehen hier allgemeine Angaben.“ | Der Server war nicht erreichbar (`GET /api/privacy`). Die Seite neu laden; Impressum und Betreiber stehen trotzdem dort. |
| Abgaben sind verschwunden | Vermutlich ist die Löschfrist abgelaufen (die Übersicht nennt sie; aufgeklappt steht je Abgabe, ab wann sie gelöscht wird). Gelöschtes lässt sich nur über D1 Time Travel (bis zu 7 Tage, bei einem bezahlten Cloudflare-Tarif bis zu 30 Tage) für die ganze Datenbank zurückholen – das setzt auch alles andere zurück. |
| „Der Server ist noch nicht vollständig eingerichtet (SETTINGS_SECRET fehlt).“ | Den Workflow „Deploy“ erneut ausführen; er legt das Secret an. Danach den API-Schlüssel eintragen. |
| „Bitte den API-Schlüssel neu eintragen.“ | `SETTINGS_SECRET` wurde geändert. Schlüssel in den KI-Einstellungen neu eintragen. |
| „Das KI-Kontingent für heute ist aufgebraucht.“ | Tageslimit des Anbieters erreicht. Morgen erneut versuchen oder eine Reserve-KI bzw. einen anderen Anbieter eintragen. Schüler:innen können jederzeit ohne KI-Feedback abgeben; wer es versucht hat, ist in den Abgaben als „das KI-Feedback war nicht möglich“ vermerkt – bei Workers AI mit dem Grund „KI-Kontingent für heute aufgebraucht“, bei anderen Anbietern mit einem allgemeinen Grund wie „Anfrage nicht abgeschlossen“ oder (nach zwei Fehlversuchen) „KI nicht erreichbar“. Bei Workers AI zeigen die KI-Einstellungen „Tageskontingent aufgebraucht bis …“; ein erfolgreicher „Verbindung testen“ (z. B. nach einem Wechsel auf Workers Paid) hebt die Sperre vorzeitig auf. |
| „Workers AI ist für diesen Worker nicht eingerichtet (Binding „AI“ fehlt).“ | Der veröffentlichte Worker ist älter als die aktuelle `wrangler.jsonc`. Den Workflow „Deploy“ erneut ausführen. |
| „Workers AI antwortet nur im Cloudflare-Betrieb – in der lokalen Entwicklung …“ | Kein Fehler: Unter `wrangler dev --local` (`npm run dev`, Tests) gibt es keine Verbindung zu Workers AI. Lokal „Anderer OpenAI-kompatibler Dienst“ mit der Test-KI wählen (siehe [Entwicklung](#entwicklung)). |
| Workflow scheitert bei `wrangler deploy` mit einem Rechtefehler zu Workers AI („AI“, „ai“) | Vermutlich fehlt dem Token eine Berechtigung (nicht dokumentiert). Im Token zusätzlich „Konto → Workers AI → Lesen“ ergänzen und den Workflow erneut starten; bis dahin bleibt die bisherige Version online. |
| „Die KI ist gerade ausgelastet.“ / „Gerade fragen sehr viele gleichzeitig.“ | Minutenlimit des Anbieters oder Warteschlange voll; nach einer Minute erneut versuchen. |
| „Dieses Feibeitsblatt ist für die eingestellte KI zu umfangreich.“ | Die Anfrage überschreitet das Limit aller verfügbaren Modelle. Vorschläge für die Checkliste und Aufgaben kürzen oder in den KI-Einstellungen ein Modell mit größerem Kontingent wählen. |
| „LanguageTool ist gerade nicht erreichbar (Netz, Schulfilter oder Dienst gestört).“ | Ein Schulfilter sperrt eventuell `api.languagetool.org` (die Schul-IT kann die Adresse freigeben) – oder, wenn es nur zeitweise auftritt, das Minutenlimit von LanguageTool für das Schulnetz: eine Minute warten, nicht alle gleichzeitig prüfen. |
| „Das Bild kann der Browser nicht lesen (z. B. HEIC). Bitte als JPG oder PNG speichern.“ | Das Format kann der Browser nicht öffnen – meist HEIC-Fotos vom iPhone. Das Foto als JPG sichern (iOS: Einstellungen → Kamera → Formate → „Maximale Kompatibilität“, oder aus der Fotos-App als JPG teilen) oder ein anderes Bild wählen. |
| „1 Bild konnte nicht gespeichert werden … Das Feibeitsblatt selbst ist angelegt.“ (ebenso für PDF-Dateien) | Das Hochladen ist unterbrochen worden (Netz) oder der Server hat die Datei abgelehnt (Meldung in Klammern). Bei Netzfehlern „Fehlende Dateien erneut hochladen“ klicken; bei einer Ablehnung (zu groß, zu viele, keine PDF) das Blatt löschen und mit weniger oder kleineren Dateien neu anlegen. |
| Statt des YouTube-Videos zeigt der Player eine Fehlermeldung (z. B. „Video nicht verfügbar“ oder „Fehler 153“) | Das Video ist privat, gelöscht oder lässt sich nicht einbetten (Einstellung der Person, die es hochgeladen hat) – ein anderes Video wählen; „Video in neuem Tab öffnen“ geht meist trotzdem. „Fehler 153“ (Konfigurationsfehler des Players) heißt meist, dass YouTube keinen Referer bekam: Prüfen Sie, ob das iframe noch `referrerpolicy="strict-origin-when-cross-origin"` trägt und kein Browser-Zusatz den Referer entfernt. |
| Der Platzhalter zeigt nach dem Klick nur eine leere Fläche | Die Content-Security-Policy lässt den Player nicht zu (fehlt `frame-src https://www.youtube-nocookie.com` in `_headers` oder in der `<meta>`-Zeile?) oder ein Schulfilter sperrt `www.youtube-nocookie.com` – die Schul-IT kann die Adresse freigeben. |
| „konnte nicht geladen werden – erneut versuchen“ an einer PDF-Datei | Die Verbindung ist beim Herunterladen abgerissen. Noch einmal auf die Datei klicken. |
| „Bild konnte nicht geladen werden – erneut versuchen“ (statt einer Miniatur) | Die Verbindung ist abgerissen, während das Blatt geöffnet wurde. Auf den Hinweis klicken, dann lädt das Bild erneut. |
| „Gerade bitten sehr viele gleichzeitig um Feedback – die KI ist ausgelastet. Nächster Versuch automatisch in …“ | Kein Fehler: Die Minutenlimits aller Modelle sind gerade ausgeschöpft; die Seite wiederholt von selbst (bis zu fünf Versuche in etwa vier Minuten). Weiterschreiben ist möglich; „Nicht länger warten“ bricht ab. Kommt das ständig vor, Feedback gestaffelt anfordern lassen oder eine Reserve-KI eintragen. |
| „Deine Lösungen werden vorbereitet …“ (auf der Bestätigungsseite unter dem Download-Button) | Kein Fehler: Gleich nach der Abgabe holt die Seite Ihre bestätigte Checkliste und Ihren Lösungsteil vom Server. Der Download-Button ist trotzdem frei; ein Klick wartet höchstens 20 Sekunden auf die Lösungen. |
| „Die Musterlösungen deiner Lehrkraft ließen sich diesmal nicht laden – die PDF-Datei enthält deine Antworten und das Material.“ | Die Lösungen kamen nach der Abgabe nicht an (Netz, Server) oder erst nach mehr als 15 Minuten (dann gibt der Server sie nicht mehr heraus). Die Abgabe selbst ist angekommen. Ein zweiter Versuch ist auf der Bestätigungsseite nicht vorgesehen; bei Bedarf laden Sie die Lösungs-PDF dieser Abgabe in Ihrer Übersicht herunter („Lösungs-PDF herunterladen“ in den Details) und geben sie weiter. |
| Lösungs-PDF ohne Checkliste (blauer Kasten) bzw. ohne Musterlösungen, Sachlage und Fachbegriffe | Für dieses Blatt ist keine Checkliste bzw. kein Lösungsteil bestätigt (z. B. nach „Code generieren“ nicht bestätigt oder ein älteres Blatt; die Übersicht markiert es mit „Checkliste fehlt“ bzw. „Lösungsteil fehlt“). In den Blattdetails „Checkliste und Lösungsteil bearbeiten“ → bestätigen; das gilt für alle danach eingehenden Abgaben und für Ihre „Lösungs-PDF herunterladen“. |
| „Die finale KI-Rückmeldung wurde beim Abgeben abgewählt.“ bzw. „… wurde nicht an die Lehrkraft übermittelt.“ (in den Details einer älteren Abgabe) | Kein Fehler: Das gibt es nur bei Abgaben vom 08.11. bis 02.12.2026, als es nach der Abgabe noch eine finale KI-Rückmeldung gab (abwählbar). Bitte nicht anders werten. |
| „Diese Abgabe ist schon abgeschlossen und lässt sich nicht mehr ändern.“ | Zu dieser Abgabe wurden nach der Abgabe schon die Lösungen geholt (bei älteren Abgaben: gab es schon die finale KI-Rückmeldung); eine erneute Abgabe derselben Bearbeitung (etwa aus einem zweiten Tab mit demselben Zwischenstand) nimmt der Server nicht mehr an. Die erste Abgabe gilt. |
| „Die Lehrkraft hat die KI-Einstellungen geändert – es wurde nichts gesendet. Lies bitte den Datenschutzhinweis …“ (nach automatischen Wiederholungen: „… – dieser Versuch wurde nicht gesendet; frühere automatische Versuche hat der bisherige KI-Dienst möglicherweise schon erhalten. …“) | Sie haben den ersten Anbieter geändert, erster Anbieter und Reserve getauscht oder den ersten Anbieter entfernt, während das Blatt geöffnet war (eine neu eingetragene Reserve allein löst das nicht aus – sie wird auf dieser Seite nur nicht genutzt). Die Seite hat den Hinweis neu geladen; die Schülerin bzw. der Schüler liest ihn und klickt erneut. Die Antworten bleiben erhalten. In der zweiten Form zählt der Lauf als Fehlversuch, weil frühere Versuche schon beim bisherigen Dienst angekommen sein können. |
| „Die KI hat diese Antworten nicht bewertet. Bitte frag deine Lehrkraft.“ | Der KI-Anbieter hat die Anfrage mit seinem Inhaltsfilter abgelehnt. Absichtlich geht sie dann **nicht** an die Reserve. Sehen Sie sich die Antworten an; abgeben (ohne KI-Feedback) geht trotzdem. |
| „Zu diesem Zwischenstand-Code ist kein Zwischenstand gespeichert (mehr). …“ auf der Startseite | Der Code ist vertippt (acht Zeichen, ohne I, L, O, 0 und 1), der Stand ist älter als 30 Tage seit dem letzten Sichern, die Arbeit wurde inzwischen abgegeben oder das Feibeitsblatt gelöscht. Mit der Zwischenstand-PDF geht es weiter („Zwischenstand-PDF hochladen“) – sie enthält den Stand vom Zeitpunkt des Sicherns. Nach vielen Fehlversuchen aus einem Netzwerk bittet die Seite, etwas zu warten. |
| „Zwischenstand nur als PDF-Datei gesichert – online hat es nicht geklappt (…)“ (oben im Schreibbereich) | Das Online-Speichern ist gescheitert, die Klammer nennt den Grund: keine Verbindung, Stand zu groß (sehr lange Texte), zu viele Sicherungen aus diesem Netzwerk in kurzer Zeit, sehr viele online gesicherte Stände zu diesem Blatt oder das Blatt gibt es nicht mehr. Die heruntergeladene PDF-Datei enthält den Stand trotzdem (ohne rote Code-Zeile) und lässt sich wie bisher hochladen; später noch einmal sichern. Ein früher online gesicherter Stand bleibt unverändert – oben auf dem Blatt steht, von wann er ist. |
| „In dieser Datei steckt kein Feibeitsblatt-Zwischenstand.“ beim Hochladen einer PDF | Es wurde nicht die Original-PDF aus „Zwischenstand sichern (online und als PDF-Datei)“ hochgeladen, sondern z. B. ein Screenshot, ein Ausdruck oder eine „Drucken als PDF“-Kopie – die enthalten die eingebetteten Daten nicht. Nur die heruntergeladene Datei selbst (unverändert) funktioniert; ein Neuspeichern in einem PDF-Programm, das die eingebettete Datei behält, ist unproblematisch. |
| „Rechtschreibprüfung (LanguageTool): erst ab 16 Jahren – mit 16 und 17 nur mit Erlaubnis deiner Eltern.“ (statt der Buttons, darunter ggf. „Ohne Bestätigung wird nichts an LanguageTool gesendet.“) | Kein Fehler: Im Dialog vor der ersten Rechtschreibprüfung wurde „Trifft nicht zu“ gewählt oder Esc gedrückt. Für dieses geöffnete Blatt gibt es dann keine Prüf-Buttons mehr; Schreiben und Abgeben gehen ganz normal weiter. (Ein Klick neben den Dialog schließt ihn nur: Die Buttons bleiben, darunter steht dann nur „Ohne Bestätigung wird nichts an LanguageTool gesendet.“) Wer sich vertan hat, lädt die Seite neu und öffnet das Blatt wieder (z. B. über „Weiterschreiben“) – dann fragt der Dialog wieder. |
| „Zwischenstand konnte auf diesem Gerät nicht gespeichert werden“ (oben im Schreibbereich) | Der Browser lässt nichts mehr speichern – meist ist der Speicher für Website-Daten voll oder gesperrt (z. B. privates Fenster). Die Antworten bleiben erhalten, solange die Seite offen ist; zur Sicherheit „Zwischenstand sichern (online und als PDF-Datei)“ oder gleich abgeben. Nach einem Neuladen wäre ein nicht gespeicherter Stand weg. |
| „Den 31. April gibt es nicht. Bitte prüfe deinen Geburtstag.“ | Tag und Monat passen nicht zusammen (der 29. Februar ist erlaubt). Gefragt sind nur Tag und Monat des Geburtstags, kein Jahr. |
| „Für Partner- oder Gruppenarbeit tragt bitte mindestens zwei Personen ein. Arbeitest du allein, wähle „Einzelarbeit“.“ | Bei „Partner- / Gruppenarbeit“ ist nur eine Person eingetragen. Mit „Person hinzufügen“ ein weiteres Feld öffnen – oder mit „← zurück zur Auswahl“ „Einzelarbeit“ wählen. |
| „Die Live-Verbindung für eure Gruppe ließ sich gerade nicht einrichten. …“ (auf „Eure Angaben“) | Der Server konnte die Live-Gruppenarbeit nicht anlegen oder die Verbindung kam nicht zustande: Tagesgrenze des kostenlosen Cloudflare-Tarifs, Server nicht erreichbar, WebSocket-Verbindungen im (Schul-)Netz gesperrt oder zu viele neue Gruppen aus diesem Netz in einer Stunde. „Erneut versuchen“ – oder „Ohne Live-Verbindung an diesem Gerät arbeiten“ (dann hat nur dieses Gerät den Stand). |
| „Zu diesem Zugangswort und Zahlencode gibt es bei diesem Feibeitsblatt keine Gruppenarbeit (mehr). …“ | Zugangswort, Zahlencode oder der Code des Feibeitsblattes sind vertippt – oder die Gruppenarbeit wurde gelöscht (30 Tage ohne Änderung bzw. mit dem Blatt). Nach vielen Fehlversuchen aus einem Netz bremst der Server (wie bei unbekannten Blatt-Codes). |
| „Verbindung unterbrochen – wird wiederhergestellt …“ (oben im Schreibbereich einer Gruppe) | Das Gerät hat gerade keine Verbindung zur Gruppe (WLAN, Ruhezustand). Die Seite verbindet sich von selbst neu; bis dahin sind die Felder gesperrt. Bleibt es dabei, die Internetverbindung prüfen. |
| „Hier schreibt gerade jemand aus eurer Gruppe …“ und das Feld lässt sich nicht bearbeiten | Kein Fehler: In einer Aufgabe schreibt immer nur ein Gerät. Einige Sekunden nach der letzten Eingabe des anderen ist die Aufgabe wieder frei. |
| „Mit dieser Gruppenarbeit sind schon zu viele Geräte verbunden.“ | Mehr als 24 Geräte bzw. Tabs sind mit derselben Gruppenarbeit verbunden – nicht benötigte Tabs schließen. |
| „Diese Gruppenarbeit wurde abgegeben“ ohne Knopf zum Herunterladen | Die Abgabe gibt es nicht mehr (Löschfrist oder von Ihnen gelöscht) – dann sind auch die Lösungen für die PDF-Datei gelöscht. |
| „Person 1 und Person 2 haben dasselbe Kürzel („MaxMu“) …“ | Zwei Felder ergeben dasselbe Kürzel (Groß- und Kleinschreibung zählen nicht). Meist ist eine Person doppelt eingetragen; heißen zwei wirklich so, lässt eine einen Buchstaben weg (z. B. „MaMu“). |
| „Dieses Feibeitsblatt gehört zum Escape-Room „…“. Öffne es über den Arena-Tunnel …“ nach dem Eintippen eines Codes | Kein Fehler: Ein Feibeitsblatt für einen Escape-Room öffnet sich nur über den Arena-Tunnel oder die Überblick-PDF (siehe [Lehrkraft, Schritt 8](#so-arbeiten-sie-als-lehrkraft)). |
| „Dieses Escape-Room-Finale ist noch nicht freigeschaltet …“ | Als die Überblick-PDF bzw. der Link entstand, stand im Quelltext des Escape-Rooms noch kein `FEIBEITSBLATT_CODE`. Code eintragen und veröffentlichen; die Schüler:innen gehen mit der Zwischenstand-Datei des Escape-Rooms zurück in den Raum und durch den Arena-Tunnel (eine Überblick-PDF aus dieser Zeit bleibt ohne Code). |
| „Zu diesem Escape-Room-Finale gibt es kein Feibeitsblatt (mehr).“ | Das Blatt wurde gelöscht oder im Quelltext des Escape-Rooms steht ein falscher Code. Ein neues Blatt anlegen (z. B. „Als Vorlage verwenden“ oder aus der Sicherung laden) und seinen Code eintragen; mit einer Überblick-PDF mit dem alten Code geht es danach nicht mehr – die Schüler:innen kommen (ggf. mit der Zwischenstand-Datei des Escape-Rooms) erneut durch den Arena-Tunnel. |
| „Die Daten aus dem Escape-Room passen nicht zu diesem Feibeitsblatt.“ | Die Kennung des Blattes stimmt nicht mit `ESCAPE_ROOM.id` im Quelltext des Escape-Rooms überein, oder der eingetragene Code gehört zu einem gewöhnlichen Blatt. Ein Blatt mit der richtigen Kennung anlegen (Blätter lassen sich nicht ändern) und seinen Code eintragen. |
| „Zu viele falsche Passwörter …“ / „Zu viele Fehlversuche …“ / „Zu viele unbekannte Codes …“ | Fehlversuche aus demselben Netz (siehe [Sicherheit](#sicherheit)). Mit der richtigen Eingabe geht es trotzdem weiter; die Wartezeit gilt nur für weitere Fehlversuche. |
| „Gerade kommen zu viele Anfragen aus diesem Netz …“ / „Zu viele Versuche …“, den ganzen restlichen Tag | Das Tageslimit von 100 000 Anfragen des kostenlosen Tarifs ist erreicht (Cloudflare antwortet mit HTTP 429); ab Mitternacht UTC (2 Uhr deutscher Sommerzeit) geht es wieder. |

## Optional: GitHub Pages oder eigene Domain

Normalerweise liefert der Worker die Seite selbst aus (`https://feibeitsblatt.<subdomain>.workers.dev`); für die
digitale Arbeit ist mehr nicht nötig. Dieses Repository ist zusätzlich so eingerichtet, dass GitHub Pages dieselbe Seite
unter der eigenen Adresse **`feibeitsblatt.janrickmer.de`** ausliefert, so wie ParentsDay. Die Seite erkennt dann selbst,
dass sie nicht vom Worker kommt, und ruft den Worker unter der Adresse auf, die ganz oben in `index.html` steht
(`window.FEIBEITSBLATT_WORKER`, derzeit `https://feibeitsblatt.feindt.workers.dev`). Beide Adressen nutzen dieselbe
Datenbank; Schüler:innen und Lehrkraft können jede davon verwenden.

**Die Adresse auf Papier und in PDF-Dateien** steht ebenfalls ganz oben in `index.html`: `window.FEIBEITSBLATT_PUBLIC`
(derzeit `https://feibeitsblatt.janrickmer.de/`). Der Hinweis und der **QR-Code zur Checkliste** auf dem analogen Arbeitsblatt
(Schritt 7) führen immer dorthin, ebenso der Link in der Zwischenstand-PDF der Schüler:innen – Schüler:innen, die die Checkliste über
den QR-Code öffnen, laden die Seite also über GitHub Pages (GitHub verarbeitet dabei die IP-Adresse; der Hinweis auf der
Checklisten-Seite nennt das, und der vollständige Datenschutzhinweis nennt GitHub auch unter der Worker-Adresse – dort nur
für die Checklisten-Seite). Nutzen Sie GitHub Pages nicht (oder unter einer anderen Adresse), tragen Sie dort Ihre
Adresse ein, z. B. die Worker-Adresse – sonst führen QR-Code und Hinweis ins Leere bzw. zu einer fremden Installation.
„Checkliste ansehen“ öffnet genau diese Adresse; so sehen Sie vor dem Ausdrucken, ob der QR-Code funktioniert.

**Einrichten (einmalig):**

1. Die Dateien `CNAME` (Inhalt: `feibeitsblatt.janrickmer.de`) und `.nojekyll` liegen schon im Repository. Heißt Ihre
   Worker-Adresse anders als oben, tragen Sie sie in `index.html` an **zwei** Stellen ein: bei
   `window.FEIBEITSBLATT_WORKER` und in der Zeile `<meta http-equiv="Content-Security-Policy" …>` (dort hinter
   `connect-src`). Die Adresse steht am Ende des Workflow-Laufs „Deploy“ (Hinweis „Feibeitsblatt ist online“).
2. Auf GitHub: „Settings“ → „Pages“ → bei „Build and deployment“ → „Source“ **„Deploy from a branch“**, Branch
   **`main`**, Ordner **`/ (root)`** → „Save“. Darunter bei „Custom domain“ `feibeitsblatt.janrickmer.de` eintragen
   (falls nicht schon aus der Datei `CNAME` übernommen) → „Save“.
3. Beim DNS-Anbieter der Domain (Strato): einen **CNAME-Eintrag** `feibeitsblatt` anlegen, der auf
   **`janrickmer.github.io`** zeigt – genau wie der vorhandene Eintrag `parentsday`. Keine weiteren Einträge nötig.
4. Einige Minuten warten, bis GitHub die DNS-Prüfung bestanden hat und das Zertifikat ausgestellt ist; dann in den
   Pages-Einstellungen **„Enforce HTTPS“** anhaken.
5. Prüfen: <https://feibeitsblatt.janrickmer.de> öffnen, `1104` eingeben – die Anmeldung muss genauso funktionieren
   wie unter der Worker-Adresse. (Geht es nicht, meldet die Seite meist „Keine Verbindung zum Server“: dann stimmt
   die Worker-Adresse in `index.html` nicht.)

GitHub Pages veröffentlicht den Inhalt des Branches `main` – also auch nach jeder Änderung automatisch, so wie der
Workflow den Worker neu veröffentlicht.

**Updates nicht während des Unterrichts ausrollen.** GitHub Pages erlaubt Browsern, die Seite bis zu 10 Minuten
zwischenzuspeichern (`Cache-Control: max-age=600`, geprüft im Oktober 2026); unter der `workers.dev`-Adresse fragt der
Browser jedes Mal neu. In diesen Minuten laufen alte und neue Seite nebeneinander – bei der Umstellung des Geburtstags
auf Tag und Monat lehnt eine alte Seite z. B. eine neue Zwischenstand-PDF als „kein Zwischenstand“ ab. Nach dem
Ausrollen deshalb alle geöffneten Seiten (Schüler:innen und Ihre Lehrkraft-Ansicht) einmal neu laden.

Zu beachten:

- Auf GitHub Pages gelten die Sicherheits-Header aus `_headers` nicht (GitHub Pages kann keine eigenen Header setzen).
  Die Content-Security-Policy ist deshalb zusätzlich als `<meta>`-Zeile in `index.html` hinterlegt; nur der Schutz
  gegen das Einbetten in fremde Seiten (`frame-ancestors`) fehlt dort.
- Die Seite selbst kommt dann von GitHub (USA): Beim Laden verarbeitet GitHub die IP-Adresse. Die Seite erkennt das
  (`window.FEIBEITSBLATT_API` ≠ "") und nennt GitHub dann im Datenschutzhinweis und auf der Startseite als weiteren
  Empfänger. Alle übrigen Daten fließen weiterhin nur zum Worker (Cloudflare, Datenbank in der EU), zum KI-Anbieter,
  bei der Rechtschreibprüfung zu LanguageTool und – nur bei Blättern mit YouTube-Videos, nach dem Klick der
  Schüler:innen – an YouTube (Google; siehe [Videos von YouTube](#videos-von-youtube)).
- Die Bilder und PDF-Dateien zu Aufgaben kommen weiterhin vom Worker; die Seite bettet Bilder als `data:`-Adressen
  ein und baut PDF-Dateien im Browser zusammen (`blob:`), ein eigener Eintrag in der CSP ist dafür nicht nötig.
- Eingebettete YouTube-Videos brauchen `frame-src https://www.youtube-nocookie.com` – in `_headers` **und** in der
  `<meta>`-Zeile (sonst blockiert der Browser den Player). `Referrer-Policy: no-referrer` setzt nur der Worker; der Player
  sendet in beiden Fällen nur die Herkunft der Seite (`referrerpolicy` am iframe).
- Eine eigene Domain lässt sich alternativ direkt beim Worker einrichten („Workers & Pages“ → `feibeitsblatt` →
  „Settings“ → „Domains & Routes“ → „Add“ → „Custom domain“). Das setzt voraus, dass die Domain bei Cloudflare
  verwaltet wird, also ihre Nameserver auf Cloudflare zeigen (vorher alle vorhandenen DNS-Einträge wie E-Mail bei
  Cloudflare nachtragen). Ein bloßer CNAME-Eintrag beim bisherigen Anbieter auf die `workers.dev`-Adresse genügt
  **nicht** – Cloudflare beantwortet fremde Hostnamen dort nicht (nicht im Einzelnen geprüft). Die Seite erkennt die
  Worker-Kopie auch unter der eigenen Domain (`npm run build` setzt in `dist/index.html` das Kennzeichen
  `<meta name="feibeitsblatt-host" content="worker">`): Sie ruft den Server dann über dieselbe Adresse auf und nennt
  GitHub nicht als Empfänger.

## Entwicklung

Voraussetzungen: Node.js ab Version 22. Abhängigkeiten: `npm ci` (nur Entwicklungswerkzeuge: wrangler 4.145.0,
@playwright/test 1.56.1 sowie world-atlas 2.0.2, d3-geo 3.1.1 und topojson-client 3.1.0 für die Weltkarte).

| Befehl | Zweck |
|---|---|
| `npm run build` | kopiert `index.html` und `_headers` nach `dist/` (aus diesem Ordner liefert der Worker die Seite aus) |
| `npm run dev` | baut und startet den Worker lokal (`wrangler dev --local`, Standard: <http://localhost:8787>) mit lokaler D1-Datenbank unter `.wrangler/` und einem festen Entwicklungs-`SETTINGS_SECRET` |
| `npm test` | Unit-Tests (`node --test`, Dateien `test/unit/*.test.mjs`) |
| `npm run test:e2e` | Browser-Tests mit Playwright (KI und LanguageTool werden dabei simuliert); braucht einmalig `npx playwright install chromium` und die freien Ports 8787/8790 – vorher `npm run dev` beenden |
| `node test/smoke.mjs` | API-Durchlauf gegen einen echten `wrangler dev --local` mit Test-KI (Ports 8811/8812), auch der tägliche Zeitplan |
| `window.FEIBEITSBLATT_PROGRESS_MS` | nur Tests: Takt des laufenden Zwischenstands und der Übersicht in Millisekunden (Vorgabe 30 000; `0` schaltet beides ab – so in allen E2E-Tests außer 3i, gesetzt von `openPage`) |
| `node scripts/worldmap.mjs` | erzeugt die Weltkarte neu und schreibt sie in `index.html` (`--check` prüft nur) |
| `node test/fixtures/make-fixture.mjs` | erzeugt die Testdatei `test/fixtures/02_Feibeitsblatt_Ein-Auto-eine-Welt.pdf` neu |

**Weltkarte:** Die Länderumrisse stammen aus [Natural Earth](https://www.naturalearthdata.com/) im Maßstab
1:110 Millionen (gemeinfrei), verteilt als npm-Paket [world-atlas](https://github.com/topojson/world-atlas)
(ISC-Lizenz). `scripts/worldmap.mjs` projiziert sie mit [d3-geo](https://github.com/d3/d3-geo) (ISC) in die
flächentreue Equal-Earth-Projektion, ergänzt deutsche Ländernamen und einen Ankerpunkt je Land (dorthin zeigen die
Pfeile) und bettet das Ergebnis (≈ 120 KB) in `index.html` ein – die Seite lädt zur Laufzeit nichts nach. Kosovo,
Nordzypern und Somaliland haben in den Daten keine ISO-Kennung und sind nicht anklickbar. Natural Earth zeichnet
tatsächliche Grenzverläufe („de facto“); abweichend davon gehört die Krim hier zur Ukraine.

**Workers AI lokal:** `wrangler.jsonc` enthält das Binding `"ai": { "binding": "AI", "remote": true }`. Unter
`wrangler dev --local` (so starten `npm run dev`, Smoke- und Browser-Tests) braucht es kein Cloudflare-Konto; `env.AI`
ist dann zwar vorhanden, jeder Aufruf scheitert aber („Binding AI needs to be run remotely“) – „Verbindung testen“
meldet das. Die Unit-Tests ersetzen das Binding durch eine Attrappe (`mockAIBinding` in `test/mock-ai.mjs`); echte
Antworten von Workers AI gibt es erst nach dem Veröffentlichen.

**Lokale Test-KI:** `node test/mock-ai.mjs --port 8812` startet einen OpenAI-kompatiblen Test-Server. In den
KI-Einstellungen dann „Anderer OpenAI-kompatibler Dienst“ wählen, Basis-URL `http://127.0.0.1:8812/v1`, ein
beliebiger API-Schlüssel (der Schlüssel `bad` simuliert einen abgelehnten Schlüssel) und z. B. das Modell
`openai/gpt-oss-120b`. `http://` ist nur für `127.0.0.1` und `localhost` erlaubt. Die Rechtschreibprüfung ruft
auch lokal den echten LanguageTool-Dienst auf; in den Tests wird er simuliert. Die Test-KI erkennt am System-Prompt, ob
eine Prüfung gegen die Checkliste, ausführlichere Hinweise, ein Vorschlag für die Checkliste oder für den Lösungsteil
angefragt wird, und antwortet passend (je Anfrage `kind` in `/__mock/state`: `check`, `hint`, `checklist`, `solution`,
`test`). Ein Punkt der Checkliste gilt bei ihr als erfüllt, wenn die Antwort sein letztes bedeutungstragendes Wort (ab vier
Buchstaben) enthält (`keyWord`/`expectedCheck` in `test/mock-ai.mjs`).

**KI-Feedback mit der Checkliste und Lösungen nach der Abgabe:** Die reinen Hilfsfunktionen des Browsers stehen im Block
`CHECK:BEGIN … CHECK:END` von `index.html` (Unit-Test `test/unit/check.test.mjs`: Datensatz je Aufgabe mit allen Prüfungen,
Zusammenführen, Texte). Server: `POST /api/feedback` mit `v: 2` liefert je Aufgabe, welche Punkte erfüllt sind (`ok`) und welche
angesprochen, aber falsch (`wrong`; die übrigen fehlen noch) – Lückentext je Lücke; ältere Seiten ohne `v` bekommen das frühere Format, `mode: "hint"` die ausführlicheren Hinweise zu genau einer Aufgabe,
`final: true` älterer Seiten → 409 `final_gone`; `POST /api/solution` liefert nach der Abgabe Checkliste, Lösungsteil und die
Lösungen von Lückentexten und Weltkarten; der Lösungsteil liegt in der Tabelle `sheet_solutions` (Lehrkraft-Routen
`…/sheets/:code/solution`). Prompts und Auswertung prüft `test/unit/ai.test.mjs`, die Routen `test/unit/worker.test.mjs`.
Eine früher gespeicherte finale KI-Rückmeldung (`final_env`) zeigt die Lehrkraft-Ansicht weiter; neue entstehen nicht.

**KI-Feedback je Aufgabe:** Die reinen Hilfsfunktionen stehen im Block `FBTASK:BEGIN … FBTASK:END` von `index.html`
(Unit-Test `test/unit/fbtask.test.mjs`); der Server meldet die Aufgaben mit KI-Feedback (Text und Tabelle mit bestätigter
Checkliste, Lückentext) als `aiTasks` in `GET /api/sheet/:code` (nur die Nummern). Jede Prüfung schickt `only` mit den
geprüften Aufgaben und die übrigen Antworten leer.

**Zeitplan lokal auslösen:** Unter `wrangler dev` startet
`curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=17+2+*+*+*&format=json"` den täglichen Lauf (Löschfrist,
Aufräumen); mit `&time=<Millisekunden>` gilt ein anderer geplanter Zeitpunkt (ein späterer löscht auch alle
abgelaufenen Sperr-Zähler).

**Lokale Secrets** (optional, z. B. `SETTINGS_SECRET`, `TEACHER_DOOR_CODE`) gehören in die Datei `.dev.vars`;
sie ist von Git ausgeschlossen. Ohne `SETTINGS_SECRET` lässt sich auch lokal kein KI-Schlüssel speichern.

**Nie `wrangler deploy` von Hand vor dem ersten Lauf des Workflows „Deploy“** – sonst entsteht die Datenbank
außerhalb der EU (siehe Schritt 5).

**Online-Zwischenstand (Zwischenstand-Code):** Die reinen Hilfsfunktionen stehen im Block `DRAFTCODE:BEGIN …
DRAFTCODE:END` von `index.html` (Code erzeugen, prüfen und anzeigen, Ableitung von Kennung und Schlüssel, Umschlag
`{v: 1, iv, ct}`, alle Texte; Unit-Test `test/unit/draftcode.test.mjs` – die Ableitung wird dort gegen `node:crypto`
nachgerechnet, der Umschlag gegen die Prüfung des Servers). Ablauf: Klick auf `#ed-pdf` → `PUT /api/draft`
`{id, code, envelope}` → PDF; Startseite: acht Zeichen im Feld „Code“ → `POST /api/draft/load` `{id}` → entschlüsseln →
derselbe Weg wie eine hochgeladene Zwischenstand-PDF (`openLoadedDraft`); nach der Abgabe `DELETE /api/draft` `{id}`.
**Parameter der Ableitung nie ändern** (PBKDF2-HMAC-SHA256, 600 000 Durchläufe, Passwort `feibeitsblatt/draft/v1|` +
Code, Salt `feibeitsblatt/draft/v1`; HKDF-SHA256 mit `feibeitsblatt/draft/id/v1` bzw. `feibeitsblatt/draft/enc/v1`) –
sonst lassen sich alle online gesicherten Stände nicht mehr laden; eine Änderung bräuchte eine neue Version. Der
Datensatz ist derselbe wie in der Zwischenstand-PDF (dort kommen nach gelungenem Sichern nur Zeitpunkt und Frist dazu).
Browser-Test 3h prüft den ganzen Weg gegen den echten Worker (Anfrage ohne Klartext und ohne den Code, Zeile in der
Datenbank, zweites Gerät, Ersetzen, falscher Code, gescheitertes Speichern, „Abbrechen“, Löschen nach der Abgabe und mit
dem Blatt). Server: `PUT /api/draft` speichert unter `sha256("draft|" + id)` (erneutes Sichern ersetzt; über 400 KB nur
bei Blättern mit Foto-Aufgabe, nie über 1000 KB; 409 `too_many_drafts` bei 600 Ständen bzw. 40 MB je Blatt; je Netzwerk
300 Sicherungen und 60 MB pro Stunde), `POST /api/draft/load` liefert `{code, savedAt, expiresAt, days, envelope}` (404
`draft_not_found` zählt wie ein unbekannter Blatt-Code), `DELETE /api/draft` löscht; Tabelle `drafts(id, sheet_code,
saved_at, bytes, data)`, gelöscht nach 30 Tagen und mit dem Blatt.

**Live-Gruppenarbeit:** Server = `worker/live.js`, das Durable Object `LiveRoom` (ein Raum je Gruppe, SQLite-gestützt,
WebSocket-Hibernation, EU-Jurisdiktion; `wrangler.jsonc`: Binding `LIVE`, Migration `v1` mit `new_sqlite_classes` – nie
ändern). Routen: `POST /api/live/create` `{code, room, meta}` (409 `room_taken` → der Browser würfelt neu, 409
`too_many_rooms`, 503 `live_unavailable`), `POST /api/live/join` `{code, room}` (404 `room_not_found`), `GET /api/live/ws`
als WebSocket. Das Protokoll (Sperren je Aufgabe, Vorschau `pv` ohne Speichern, `set` mit Version, Zusagen für
KI-Feedback und Abgabe, Schließcodes 4404/4409) steht im Kopf von `worker/live.js`. In D1 liegt nur das Verzeichnis
`live_rooms(rid, sheet_code, created_at)` (kein Inhalt). Browser: Block `LIVE:BEGIN … LIVE:END` in `index.html`
(Wortliste, Zahlencode, Ableitung, Wert-Format, Takt, Prüfung entschlüsselter Werte, alle Texte; Unit-Test
`test/unit/liveclient.test.mjs` – Ableitung und Wert-Format werden gegen die Helfer des Smoke-Tests geprüft) und der
Abschnitt „Live-Gruppenarbeit“ vor dem Lehrkraft-Teil (Verbindung, Abgleich, Sperren, Abgabe-Ansicht). **Parameter der
Ableitung nie ändern** (PBKDF2-HMAC-SHA256, 600 000 Durchläufe, Passwort `feibeitsblatt/live/v1|` + Blatt-Code + `|` +
Zugangswort + `|` + Zahlencode, Salt `feibeitsblatt/live/v1`; HKDF-SHA256 mit `feibeitsblatt/live/id/v1` bzw.
`feibeitsblatt/live/enc/v1`; je Wert Base64 aus 12 Byte IV und AES-GCM-Chiffrat) – sonst lässt sich kein Raum mehr
öffnen. Die Wortliste darf wachsen (gewürfelt wird nur beim Anlegen). Tests: `test/unit/live.test.mjs` (Raum mit
nachgebauter Laufzeit `test/live-fake.mjs`), Smoke-Schritt „Live-Gruppenarbeit“ (echtes Durable Object, zwei WebSockets),
Browser-Test 2c (zwei bzw. drei Geräte: Zugang, Dazuschalten, Tippen mit Sperre und Vorschau, Tabelle, Foto, Abbruch und
Wiederverbinden, KI-Feedback und Abgabe für die ganze Gruppe, Abgabe-Ansicht mit PDF, gelöschte Abgabe, Rückfall ohne
Live-Verbindung; `LIVE_SHOTS_OUT=<Ordner>` speichert Bildschirmfotos) und 2b (Gruppe ohne Live-Verbindung an einem
Gerät). `wrangler dev --local` kennt das Durable Object (ohne Jurisdiktionen); die Content-Security-Policy erlaubt
`wss://` zur Worker-Adresse (`_headers` und `<meta>` in `index.html`).

**Tippzeiten im Zwischenstand:** `TT_KEEP_IN_DRAFT` in `index.html` (eingecheckt `false` – Annahme des Betreibers: das
Speichern im Zwischenstand bräuchte eine Einwilligung nach § 25 Abs. 1 TDDDG) legt fest, ob die Tippzeiten im
Zwischenstand auf dem Gerät und in der Zwischenstand-PDF mitgespeichert werden. Mit `false` bleiben sie nur im
Arbeitsspeicher (nach dem Neuladen gilt der Text als „ohne Messung“), und beim Laden der Seite werden sie aus vorhandenen
Zwischenständen entfernt; mit `true` stehen sie zusätzlich im Zwischenstand – und damit auch in einem online gesicherten
(vorher die Einwilligungsfrage klären und die Sätze zum Online-Zwischenstand anpassen: sie sagen bisher nichts von Tippzeiten).
Erstversuch und Abgabe tragen sie in beiden Fällen. Die Sätze im Datenschutzhinweis, die den
Zwischenstand und die Zwischenstand-PDF betreffen (Rechtsgrundlage, Speicherdauer, Wirkung des Schalters), folgen dem
Schalter von selbst; **beim Umlegen von Hand anpassen:** diese README (Tabelle „Was gespeichert wird“, Abschnitt
[Tippzeiten](#tippzeiten), Textbaustein für Eltern) und CLAUDE.md. Unit-Tests prüfen Speichern/Laden und die Texte des
Schalters in beiden Stellungen; die E2E-Tests leiten ihre Erwartungen aus der eingecheckten Stellung ab – für die andere
die betroffenen Tests (1, 1b, 2, 2b, 7l, 7m) einmal mit umgelegtem Schalter laufen lassen.

**Übergang Geburtstag ohne Jahr – vor dem Ausrollen prüfen:** Zwischenstände, die Schüler:innen vor der Umstellung auf
dem Gerät gespeichert haben, liegen unter einem Speicherschlüssel mit vollem Geburtsdatum. Die Seite sucht sie nur bis
zum Datum `BDAY_LEGACY_UNTIL` in `index.html` (derzeit 15.11.2026). Dieses Datum darf nicht früher liegen als
Ausrolltag + 7 Tage (so lange bleiben Zwischenstände liegen) + einige Tage Puffer; sonst vor dem Ausrollen verschieben –
andernfalls findet die Seite diese Zwischenstände stillschweigend nicht mehr.

**Escape-Room-Schnittstelle (v1):** Der Escape-Room übergibt eine Hülle `{kind: "feibeitsblatt-escape", v: 1, d, s}` – `d`
ist der Datensatz als JSON-Text, `s` eine Prüfsumme über `d` (16 Hex-Zeichen, nur ein Indiz gegen versehentliche
Änderungen) – per Link (`#escape=` + Base64url) oder als eingebettete Datei `feibeitsblatt-escape.json` mit dem
Kennzeichen `/FbEscape 1` in der Überblick-PDF. Einzelheiten, Grenzen und Testvektoren stehen in `CLAUDE.md`
(„Escape-Room-Anbindung“); Änderungen an der Schnittstelle nur gemeinsam mit den Escape-Rooms und mit einer neuen Version
`v`. `test/escape-fixture.mjs` baut Hülle, Link und Überblick-PDF so wie ein Escape-Room (mit frei erfundenen Daten);
`ESCAPE_PDF_OUT=<Ordner> npm run test:e2e` speichert die PDF-Dateien und Bildschirmfotos der Tests 7n/7o zum Ansehen.

**Übergabe aus Unterricks (v1):** Wählen Schüler:innen in Unterricks die Zwischenstand-PDF eines Feibeitsblattes aus einer
früheren Sitzung, öffnet Unterricks diese Seite mit `#von-unterricks` in einem neuen Tab (mit `window.opener`). Die Seite entfernt
den Hash sofort, meldet sich beim öffnenden Tab bereit (`{kind: "feibeitsblatt-bereit", v: 1}`, nur an
`https://unterricks.de`, `https://unterricks.janrickmer.de` und `https://unterricks.feindt.workers.dev`; läuft Feibeitsblatt selbst auf
`127.0.0.1`/`localhost`, also nur in Tests, an „*“ – der Port einer lokalen Unterricks-Seite lässt sich nicht erkennen, die Nachricht
enthält nichts außer `kind` und `v`) und nimmt genau **eine** Nachricht
`{kind: "unterricks-zwischenstand", v: 1, pdf: ArrayBuffer}` an – nur vom öffnenden Tab, nur von diesen drei Adressen (läuft
Feibeitsblatt selbst auf `127.0.0.1`/`localhost`, also in Tests, auch von dort), nur auf der Startseite und höchstens 5 MB groß. Die erste
Adresse, `https://unterricks.de`, ist zugleich das Ziel der Knöpfe „Checkliste und Musterlösungen mit Claude schreiben“ und „Mit Claude
überarbeiten“ (`claudeUrlOf`).
Danach geht es denselben Weg wie „Zwischenstand-PDF hochladen“; die Antwort
`{kind: "feibeitsblatt-zwischenstand-angekommen", v: 1, ok, grund?}` (`zu-gross`, `kein-pdf`, `beschaeftigt`) geht nur an den
öffnenden Tab. Ohne den Hash oder ohne öffnenden Tab ändert sich nichts. Einzelheiten in `CLAUDE.md` („Zwischenstand-PDF aus
Unterricks“), Unit-Test `test/unit/unterricks.test.mjs`, Browser-Tests 3f und 3g (Unterricks als Attrappe; 3f unter einer lokalen
Adresse, 3g unter den Adressen von Unterricks) sowie 7n (Überblick-PDF eines Escape-Rooms). Änderungen an Adressen oder
Nachrichten nur gemeinsam mit Unterricks und mit einer neuen Version `v`.

**YouTube-Videos:** Gespeichert wird je Aufgabe nur `videos: [{id, start?, title?}]` (nie eine URL); alle Adressen baut der
Browser aus der geprüften Kennung (`youtubeUrl`, `youtubeEmbedUrl` im Block `VIDEO:BEGIN … VIDEO:END` von `index.html`,
Unit-Test `test/unit/video.test.mjs`). Der Player kommt nur aus `https://www.youtube-nocookie.com` – diese Adresse steht als
`frame-src` in `_headers` **und** in der `<meta>`-Zeile der Content-Security-Policy (`test/unit/config.test.mjs` prüft
beide); `img-src` bleibt ohne YouTube, damit nie ein Vorschaubild geladen wird. Die Datenschutztexte zu YouTube stehen in
`YT_PRIV_DU`/`YT_PRIV_IHR` und `ytShort`; sie erscheinen nur bei Blättern mit Videos (Einzelheiten in `CLAUDE.md`,
„YouTube-Videos unter dem Material“). In den Tests ersetzt eine Attrappe YouTube; echtes Abspielen bitte nach dem
Ausrollen einmal von Hand prüfen.

**Aufbau:**

| Datei | Inhalt |
|---|---|
| `index.html` | die ganze Oberfläche für Schüler:innen und Lehrkraft in einer Datei, ohne externe Bibliotheken und Schriften; Verschlüsselung im Browser |
| `_headers` | Sicherheits-Header der Seite (Content-Security-Policy u. a.) |
| `worker/index.js` | Cloudflare Worker: API unter `/api/…`, Datenbank, Sperren, Lehrkraft-Anmeldung |
| `worker/lib.js` | Hilfsfunktionen: Prüfung der Eingaben (auch Checkliste und Lösungsteil), Codes, Lastbegrenzung, Verschlüsselung des API-Schlüssels |
| `worker/ai.js` | KI-Anbieter, Prompts für Prüfung, Hinweise, Checkliste und Lösungsteil, Auswertung der Antworten, Ausweichmodelle |
| `worker/live.js` | Live-Gruppenarbeit: Durable Object `LiveRoom` (ein Raum je Gruppe: verschlüsselter Stand, Sperren, Zusagen für KI-Feedback und Abgabe) |
| `wrangler.jsonc` | Worker-Konfiguration (Datenbank `feibeitsblatt-db`, Workers AI ohne AI Gateway, Durable Object `LiveRoom` für die Live-Gruppenarbeit, statische Seite aus `dist/`, täglicher Zeitplan für die Löschfrist, Protokolle aus) |
| `scripts/build.mjs` | Build-Skript für `dist/` |
| `scripts/worldmap.mjs` | erzeugt die eingebettete Weltkarte (Natural Earth über world-atlas, Equal Earth, deutsche Namen) |
| `test/` | Unit-Tests, API-Durchlauf, Test-KI, Browser-Tests |
| `.github/workflows/deploy.yml` | Workflow „Deploy“ |
| `CLAUDE.md` | technische Hinweise für die Weiterentwicklung |

Diese Anleitung, `CLAUDE.md` und der gesamte Code sind öffentlich: Hier gehören keine Schlüssel, Passwörter oder
echten Schülerdaten hinein.
