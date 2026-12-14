# Änderungen der GPT-Version

## 0.36.0 · Gruppen am Tisch, Kennungen, Kleinigkeiten – Teil C (14.12.2026)

- Spielstart mit Sicherheitsabfrage abbrechen; beendete Spiele ohne Ergebnis am freien ursprünglichen Tisch mit unverändertem Aufruf und Start fortsetzen. Rechte in Engine, PHP und Kern: Leitung oder Helfer mit `aufruf`; Protokoll und Rückgängigfunktion.
- Ein Konkurrenztag zwischen Start- und Enddatum bei mehrtägigen Turnieren, dargestellt in Konkurrenz, Anmeldung, Zeitplan und Druck. Der öffentliche Anmeldestand enthält Tag und Beginn.
- Jahrgangsabhängige Ermäßigung als Selbstauskunft mit Jahrgang in Kassenzeile und Kassenliste; ausschließlich für Leitung und Kasse.
- Haupt-Turnierbaum im Tabellen-Druckstil, DIN A4 quer, mehrseitig bei großen Bäumen; Trost- und Verliererbäume unverändert.
- Startseitenlogo auf höchstens 96 Pixel verkleinert; die mobile Ausblendung des bestehenden Stils bleibt erhalten.
- Zusätzliche Regressionen: Online-Server-Kopf vor der Reducer-Berechnung, Fortsetzen ohne explizite Tischzahl am sichtbaren Standard-Tisch 1.

## 0.29.1-gpt.10 · Beleg-Automatik unabhängig vom Check-in (08.12.2026)

- Die Beleg-Automatik wählt Spiele jetzt ohne Rücksicht auf den Check-in (die Turnierleitung darf ja auch nicht eingecheckte Spieler aufrufen). Ersetzt die Regel aus Backlog 10.4, Punkt 1.
- Sind Beteiligte noch nicht eingecheckt, ruft sie nicht selbst auf, sondern zeigt oben in jedem Reiter eine Rückfrage („Spiel … an Tisch … aufrufen? Noch nicht eingecheckt: …“) mit „Aufrufen“ und „Ablehnen“. Der Tisch bleibt so lange frei, die Spieler werden nicht anderswo eingeplant. „Ablehnen“ stellt das Spiel 5 Minuten zurück; der Tisch bekommt dann das nächste Spiel. Wird der Tisch inzwischen anders belegt, verfällt die Rückfrage.
- Der Check-in-Hinweis im Leitstand aus gpt.9 entfällt (durch die Rückfrage ersetzt).

## 0.29.1-gpt.9 · Leitstand: Wünsche 08.12. vormittags (08.12.2026)

- Pauseneinstellungen in der Spielerliste (Mindestpause, Pausenkontingent, Sperrzeit) einklappbar unter „Einstellungen Pausenzeiten“, standardmäßig zu; Zustand je Gerät gemerkt.
- ⓘ zur Mindestpause verweist nicht mehr auf „Tische“.
- „Tag beenden“ erscheint nur bei Turnieren über mehrere Tage (Enddatum nach dem Startdatum) – oder solange ein Tag beendet ist („Tag starten“).
- Weitere Konkurrenzen: Sobald es eine Konkurrenz gibt, bieten neue Konkurrenzen und das Bearbeiten wieder alle Spielsysteme an; ein neu benutztes System wird in der Auswahl unter „Einstellungen“ mit angehakt. Die erste Konkurrenz nach dem Startassistenten folgt weiter dessen Auswahl.
- Beleg-Automatik startet sofort: beim Einschalten („alle Tische“) und beim Setzen des Hakens an einem Tisch, ohne auf den 15-Sekunden-Takt zu warten. Wartet sie nur auf den Check-in (Regel aus Backlog 10.4), steht das jetzt als Hinweis mit Namen im Leitstand.
- Ergebnisdialog im Leitstand: „Antippen“ ist Standard (eigene Geräte-Einstellung, unabhängig von „Spiele“).
- „Ergebnisse eintragen“: Kacheln mit fester Aufteilung – Spiel/Spieler, Satzverhältnis (groß), Satzpunkte (klein, ohne Umbruch), kleinerer Knopf „Ergebnis ändern“; in schmalen Spalten Knopf oben neben dem Spiel, Sätze und Punkte darunter. Gleich bei 2, 3, 4 oder 5 Sätzen.

## 0.29.1-gpt.8 · Leitstand: Konkurrenzfarben und Hilfe-ⓘ (08.12.2026)

- Mehrere Konkurrenzen: Auswahl „Bevorzugt: …“ steht zwischen Tischgrafik und den Knöpfen Start/Zurück/Spielende; die Konkurrenz des laufenden Spiels steht farbig über dem Status. Jede Konkurrenz hat eine Farbe – Rahmen um Tischkachel und offene Spiele, Punkt im Spaltenkopf, Erklärung im ⓘ der Tische.
- ⓘ neben „Spielerliste“ sitzt mit dem Knopf in einem Rahmen. Beide ⓘ im Kopf (Spielerliste, Beleg-Automatik) zeigen ihre Blase wieder – sie wurde am PC vom Kopf abgeschnitten.

## 0.29.1-gpt.7 · Leitstand und Pausenkiosk (08.12.2026)

- Tischkachel: oben im Band die Konkurrenz des Spiels am Tisch (Kürzel, Gruppe), unten „Bevorzugt: …“ für die Beleg-Automatik; bei nur einer Konkurrenz entfällt beides (nur die Gruppe bleibt).
- Beleg-Automatik: Beim Einschalten Rückfrage „an allen Tischen?“ – „Nein“ schaltet sie an keinem Tisch ein, die Haken erscheinen an allen Tischen (`turnier.daten.autoAlle`). Beim Ausschalten Angebot, automatische Aufrufe zurückzunehmen.
- Funktionen aus „Tische“ im Leitstand: Tischmenü ⋯ (Ergebnis, verlegen, zweiter Tisch, Ansage wiederholen, letztes Spiel, sperren/freigeben), im Zahnrad Ansage, „Verlierer pfeift“, „Schiedsrichter beim Aufruf wählen“, Zeitplan unter den Tischen. „Tische“ steht für Leitung und Helfer mit Spielaufruf nicht mehr im Menü (Adresse …/tische bleibt).
- Pausenkiosk: zeigt immer aufgerufene und nächste Spiele (bis 40), großer Knopf „Pause anmelden“ → Dauer → Kennung einmal → Bestätigung; „Pause beenden“ mit Kennung (`station.pause_ende`). Eingaben verfallen nach 90 s.
- Pausengrenzen für Kiosk-Pausen: Sperrzeit nach einer Pause (Standard 30 Min.) und Kontingent je Kalendertag (Standard 45 Min.), einstellbar im Pausenbereich des Leitstands (`turnier.daten.pauseKontingent`, `pauseSperre`, nur Leitung); geprüft in Engine, PHP und Zentrale. Pausen von Leitung/Helfern zählen nicht.

## 0.29.1-gpt.6 · Abgelaufene Eingabestation sperrt nicht mehr (07.12.2026)

- Ein im Browser gespeicherter, auf dem Server aber abgelaufener oder beendeter Stationszugang sperrte jede Seite (auch Fragebogen und Auswertung); „Station beenden“ scheiterte ebenfalls. Meldet der Server den Zugang als ungültig, gibt die App das Gerät jetzt frei. Bei Netzwerkfehlern bleibt die Sperre bestehen.

## 0.29.1-gpt.5 · Antworten löschen (07.12.2026)

- Auswertung: Unter „Einzelne Antworten ansehen und löschen“ lassen sich einzelne Antworten (z. B. aus Spaß abgeschickt) oder alle Antworten löschen. Kontaktwünsche bleiben davon unberührt. Neue Route `umfrage.antwort.loeschen` (nur Administrator); die Auswertung liefert dafür eine Zufalls-ID je Antwort ohne Personenbezug.

## 0.29.1-gpt.4 · Keine Sackgasse ohne Mailversand (07.12.2026)

- Ohne eingerichteten Mailversand bietet die App keine Formulare mehr an, die beim Absenden scheitern: Die Kontaktseite zeigt stattdessen die Mailadresse des Betreibers (oder den Verweis auf das Impressum). Der Server meldet dafür neu `kontaktformular` in `info` (Mailversand und Empfängeradresse vorhanden).
- Fragebogen: Der Hinweis auf den Kontaktwunsch, der Link „Direkt zum Kontaktformular“ und der Kontaktbereich nach dem Absenden erscheinen nur, wenn Kontaktwünsche möglich sind. Ein alter Link zeigt den Ersatzweg per Mail statt eines Verweises auf eine nicht funktionierende Seite.

## 0.29.1-gpt.3 · Fragebogen für Turnierleitungen (07.12.2026)

- Öffentlicher Fragebogen unter `#/umfrage` (Link in der Fußzeile): überarbeitete Fassung mit Kernteil (4 Fragen, sofort absendbar) und ausführlichem Teil in 10 Abschnitten, Sprunglogik (Rolle, Helfer, Doppel, Jugend), „Nichts davon“ schließt andere Antworten aus, „bis zu 3“ begrenzt, Zwischenstand im Browser.
- Antworten anonym (zufällige ID, nur Tag, keine IP), getrennt davon Kontaktwunsch (Testzugang, Infos, Rückfragen) mit Double-Opt-In und Widerruf.
- Bot-Schutz ohne Fremddienst: Fangfeld, Mindestzeit (signierter Beginn), Rechenaufgabe (einmalig, an den Anschluss gebunden), Begrenzung je Anschluss, je Adresse und insgesamt.
- Auswertung für den Administrator unter `#/auswertung` (aus der Verwaltung): Balken je Frage, Freitexte, Filter nach einer Antwort, CSV-Export, Kontaktwünsche verwalten.
- Eigener Mailzugang `umfrage_mail` (Secrets `SMTP_*`, Variable `UMFRAGE_ADMIN_MAIL`); die übrige App bleibt ohne Mailversand. Schema 14 (`gpt_umfrage_antworten`, `gpt_umfrage_kontakte`, `gpt_umfrage_aufgaben`). Löschung der Antworten am 31.12.2027.

## 0.29.1-gpt.1 · Strato und responsive Startseite

- `195baea` enthält den getrennten GPT-Webspace-Deploy und die GPT-Namensräume. Die bereitgestellte Startseite und `version.txt` waren erreichbar. Der API-Check endete mit HTTP 500.
- `0de9d5c` übernimmt PR Nr. 2 mit eigenständiger Startseite, responsiven Einstiegskarten, GPT-Kennzeichnung und geschützter Diagnose für die Strato-API. App, PHP 8.1/8.3 (MySQL und SQLite), Browser-Oberfläche, Zwei-Geräte-Abgleich und Zentrale waren in der PR-CI grün. Lokal bestanden 333 App-Tests, Typprüfung und Produktionsbuild.

## In Prüfung · Wiederaufnahme der GPT-Erstmigration

- Eine unterbrochene Erstmigration kann Tabellen und Indizes wiederverwenden. Gleichzeitige Migrationen werden serialisiert. Der SQL-Fehler beim Lesen der Schema-Version bleibt bei Verbindungs- oder Berechtigungsproblemen sichtbar.
- Beide MySQL-Sperren für die Anfragenbegrenzung verwenden einen GPT-eigenen Namen. Ein Regressionstest prüft die Wiederaufnahme einschließlich Erhalt vorhandener GPT-Daten unter SQLite und MySQL.

## Backlog 07.12.2026 · Branch `app/backlog-07-12`

- Leitstand am PC mit fester Aufteilung (Menü, Spielerliste, Tische, offene Spiele); offene Spiele und Ergebnisse scrollen in einem eigenen Bereich.
- Teilnehmer als Karten in mehreren Spalten. Knopf „Aus Spielerpool hinzufügen“. „Teilnehmer je Konkurrenz“ steht vor „Online-Anmeldungen“.
- Online-Anmeldungen mit Tabs „Anmeldungen“ und „Einrichten“, Mannschaften als eigener Block. Bestätigung nach der Übernahme per Mail (`POST anmeldung.uebernahme_mail`) oder als Text für WhatsApp. Double-Opt-In-Mails und Statusseite nennen den Eingang der Anmeldung.
- Punkttastatur im Ergebnisdialog: „>19“ zeigt 20–39, „<19“ zurück, „+1“ ab 39.
- Einzelnes Teilspiel einer Mannschaftsbegegnung fortsetzen.
- Details und offene Punkte: [BACKLOG_2026-12-07_STAND.md](BACKLOG_2026-12-07_STAND.md).

### Leitstand-Ansicht (Wunsch 07.12.2026, nachmittags)

- Spielerliste: Hinweis („Spielt an Tisch …“, Pause, Wartet …) als Einzeiler in unveränderter Schrift über den Knöpfen; Uhr und „Spieler ersetzen“ sind kleiner (36 px sichtbar, Antippfläche 44 px).
- Tischkacheln: Konkurrenz des Tisches steht direkt über dem Status und teilt sich mit ihm die Höhe des Bandes; „läuft seit …“ in einer Zeile, darunter „Ende ca. …“, Schrift passt sich der Kachelbreite an.
- „Beleg-Automatik“ (vorher „Automatik“): Haken je Tisch klein und nur sichtbar, wenn die Beleg-Automatik an ist. Zentraler Schalter zweizeilig, ⓘ im selben Rahmen.
- Kopf: Knopf „Spielerliste“ rechts neben dem Turniernamen. Postfach und Verbindungsstand stehen im App-Balken neben „tt-turnier-App“ (`kopfAblage.svelte.ts`).
- Offene Spiele: zweispaltig ab ca. 29 rem Breite des Bereichs; schmale Karten stapeln Auswahl und „Planen“. „Planen“ hat einen Tooltip.

## Lokale Korrekturen in PR #27 · Abnahme vom 05.12.2026

- Der PIN-Beitritt navigiert jetzt beim ausdrücklichen Antippen direkt zur Anmeldung. Der Browserlauf hatte den Formular-Submit in einem PIN-Test nicht ausgelöst.
- Im breiten Leitstand stehen Start- und Zurücksteuerung am Tisch neben der Namensanzeige.
- Der Platzrunden-Browsertest sucht Startknopf und Vorschau in der Stufenwechsel-Komponente unterhalb des Konkurrenzkopfs.
- Die Korrekturen bestanden in 39 Chromium-Browserfällen auf Handy, Tablet und PC sowie in Typprüfung und 365 App-Tests. Vollständiger GitHub-Lauf und WebKit-Prüfung stehen aus.

## 0.29.1-gpt.2 · Integrationsprüfung

### Serverstatus auf der Startseite

- Eine HTTP-5xx-Antwort zeigt eine Serverstörung mit Wiederholaktion. Das schnelle Einzelspiel bleibt erreichbar. Der Demo-Modus mit lokalen Turnieren behält seinen eigenen Einstieg.
- Offline-Betrieb und Zentrale werden im Startbildschirm als solche angezeigt. Bei deaktiviertem Mailversand entfällt der Einstieg zur Selbstregistrierung auf der Startseite. Die GPT-Strato-Dokumentation verwendet ausschließlich GPT-Ziele.

### Konto und Turnierübersicht

- Anmeldung mit responsivem Formular, direktem Einstieg für Spieler, Helfer und Zuschauer sowie einem sichtbaren Ladezustand. Die Einrichtung nutzt das gemeinsame Passwortfeld.
- „Meine Turniere“ zeigt adaptive Karten. Die Suche nimmt Turniernamen oder Kennungen an und bietet bei einer leeren Trefferliste einen Rücksetzknopf.

### Leitstand-Kennzahlen

- Der Leitstand zeigt den Fortschritt der angelegten Spiele und zählt Teilnehmer, offene, aufgerufene und laufende Spiele, freie Tische, fehlende Ergebnisse und Konflikte aus dem aktuellen Turnierzustand.
- Die Tischkarten zeigen vorhandene Satz- oder Teilspielstände, Schiedsrichter und einen sichtbaren Konflikthinweis. Ein Regressionstest prüft Fortschritt und freie Tische vor und nach einem Ergebnis.

### Spiele und Ergebniseingabe

- Spielkarten zeigen die Teilnehmer untereinander und die vorhandenen Satz- oder Teilspielstände rechts. Strittige Ergebnisse behalten ihre Kennzeichnung im Ergebnisbereich.
- Der Ergebnisdialog zeigt die Gewinnerauswahl mit Text, Haken und eigener Hervorhebung. Auf schmalen Bildschirmen erhält die Auswahl eine ganze Zeile. Eingabe und Wertungsregeln verwenden weiterhin die bestehenden Abläufe.

### Teilnehmeransicht

- „Alle Teilnehmer“ verwendet auf größeren Bildschirmen eine Tabelle und auf schmaleren Geräten kompakte Karten. Name, Vereinsangaben, Konkurrenzmeldungen und Aktionen bleiben in beiden Ansichten zugänglich. Suche, Sortierung und Filter werden gemeinsam verwendet.

### Turnierbaum und Gruppentabellen

- Der Hauptturnierbaum lässt sich in vier Größen anzeigen. Sein horizontaler Scrollbereich ist per Tastatur fokussierbar.
- Qualifikationsränge sind deutlicher hervorgehoben. Die Ballwertung bleibt auf schmalen Geräten im horizontalen Tabellenbereich erreichbar.

### Farbschema und Ansichtsgröße

- Gerätespezifische Darstellung mit Systemvorgabe, hellem und dunklem Farbschema sowie Standard- und Kompaktansicht. Die Auswahl wird im GPT-Browserspeicher gespeichert.
- Tischdarstellung und Bedienelemente übernehmen das aktive Farbschema. Die Kontrastprüfung berücksichtigt weiterhin beide Farbschemata.

## Geschützte MySQL-Diagnose · PR 7

- Bei MySQL-Code `2002` unterscheidet der geschützte Health-Check zwischen Hostnamen-Auflösung, fehlendem Socket, abgelehnter Verbindung und Zeitüberschreitung. Die Antwort verwendet feste Kategorien. Der öffentliche Fehlertext bleibt allgemein.

## Wiederaufnahme · P0 und P7

- PR 13 bindet installierte GPT-API an ihre private config.php statt einer gegebenenfalls geerbten TT_CONFIG-Variablen. Beide vollständigen PR-Testläufe erfolgreich, in main mit 0200dab übernommen. Strato-Ergebnis noch offen; letzter belegter Fehler: Hostnamenauflösung (2002).
- Integrationsprüfung: zwei alte Listen-Selektoren in etappe12.spec.ts und wertung.spec.ts auf die stabile Kennung der responsiven Teilnehmerzeile umgestellt. Alle Ergebnis-, Text- und Layoutprüfungen bleiben erhalten. Integration übernimmt PR 13; erneute vollständige CI erforderlich.

## 0.29.1-gpt.2 · Integrationsfreigabe und Strato-Zugriff

- 70b4763: beide vollständigen CI-Läufe grün, je 178/178 Browserprüfungen. PR 12 in main fac3ace0 integriert; neuer Main-Workflow läuft, noch kein Nachweis der Veröffentlichung von gpt.2.
- DB_HOST und DB_NAME vom Betreiber korrigiert. Strato-Upload 46842340920 Versuch 3: API HTTP 200, Webseite und Version bestätigt. Letzter bestätigter Online-Code 0200dab.
- PR 14: zusätzlicher MySQL-Isolationstest mit 26 temporären Originalattrappen im lokalen CI-Schema. PHP 8.1 und 8.3 jeweils 629 SQLite- und 664 MySQL-Prüfungen ohne Fehler; keine produktiven Originaldaten verwendet. Kombination mit aktuellem main erneut in CI.

## Nächstes Designpaket · gemeinsame Gestaltung auf allen Geräten (in Prüfung)

- Einheitliche dunkelblaue Navigation mit aktivem blauem Reiter: PC-Seitenleiste, Tablet-3-/4-Spalten-Raster, Smartphone-2-Spalten-Raster mit Mehr-Menü; unveränderte Berechtigungen und Navigationsziele.
- Konsistente Turnierkopf-/Teilnehmerreiter, gemeinsame Überschriften, Karten, Dialograhmen, Meldungen, Tablet-Kacheln und Fußleiste. Neue Kontrast- und Browser-Navigationstests, CI noch nicht bestätigt.
- Vollständigkeitsmatrix für sämtliche UI-Bereiche in GPT_DESIGNABNAHME.md. Öffentliche Startseite 0200dab in 14 realen Browserformaten geprüft, keine Ersteinrichtung.
