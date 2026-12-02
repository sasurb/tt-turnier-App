# Änderungen der GPT-Version

## 0.29.1-gpt.1 · Strato und responsive Startseite

- `195baea` enthält den getrennten GPT-Webspace-Deploy und die GPT-Namensräume. Die bereitgestellte Startseite und `version.txt` waren erreichbar. Der API-Check endete mit HTTP 500.
- `0de9d5c` übernimmt PR Nr. 2 mit eigenständiger Startseite, responsiven Einstiegskarten, GPT-Kennzeichnung und geschützter Diagnose für die Strato-API. App, PHP 8.1/8.3 (MySQL und SQLite), Browser-Oberfläche, Zwei-Geräte-Abgleich und Zentrale waren in der PR-CI grün. Lokal bestanden 333 App-Tests, Typprüfung und Produktionsbuild.

## In Prüfung · Wiederaufnahme der GPT-Erstmigration

- Eine unterbrochene Erstmigration kann Tabellen und Indizes wiederverwenden. Gleichzeitige Migrationen werden serialisiert. Der SQL-Fehler beim Lesen der Schema-Version bleibt bei Verbindungs- oder Berechtigungsproblemen sichtbar.
- Beide MySQL-Sperren für die Anfragenbegrenzung verwenden einen GPT-eigenen Namen. Ein Regressionstest prüft die Wiederaufnahme einschließlich Erhalt vorhandener GPT-Daten unter SQLite und MySQL.

## In Prüfung · Serverstatus auf der Startseite

- Eine HTTP-5xx-Antwort zeigt eine Serverstörung mit Wiederholaktion. Das schnelle Einzelspiel bleibt erreichbar. Der Demo-Modus mit lokalen Turnieren behält seinen eigenen Einstieg.
- Offline-Betrieb und Zentrale werden im Startbildschirm als solche angezeigt. Bei deaktiviertem Mailversand entfällt der Einstieg zur Selbstregistrierung auf der Startseite. Die GPT-Strato-Dokumentation verwendet ausschließlich GPT-Ziele.

## In Prüfung · Konto und Turnierübersicht

- Anmeldung mit responsivem Formular, direktem Einstieg für Spieler, Helfer und Zuschauer sowie einem sichtbaren Ladezustand. Die Einrichtung nutzt das gemeinsame Passwortfeld.
- „Meine Turniere“ zeigt adaptive Karten. Die Suche nimmt Turniernamen oder Kennungen an und bietet bei einer leeren Trefferliste einen Rücksetzknopf.

## In Prüfung · Leitstand-Kennzahlen

- Der Leitstand zeigt den Fortschritt der angelegten Spiele und zählt Teilnehmer, offene, aufgerufene und laufende Spiele, freie Tische, fehlende Ergebnisse und Konflikte aus dem aktuellen Turnierzustand.
- Die Tischkarten zeigen vorhandene Satz- oder Teilspielstände, Schiedsrichter und einen sichtbaren Konflikthinweis. Ein Regressionstest prüft Fortschritt und freie Tische vor und nach einem Ergebnis.

## In Prüfung · Spiele und Ergebniseingabe

- Spielkarten zeigen die Teilnehmer untereinander und die vorhandenen Satz- oder Teilspielstände rechts. Strittige Ergebnisse behalten ihre Kennzeichnung im Ergebnisbereich.
- Der Ergebnisdialog zeigt die Gewinnerauswahl mit Text, Haken und eigener Hervorhebung. Auf schmalen Bildschirmen erhält die Auswahl eine ganze Zeile. Eingabe und Wertungsregeln verwenden weiterhin die bestehenden Abläufe.

## In Prüfung · Teilnehmeransicht

- „Alle Teilnehmer“ verwendet auf größeren Bildschirmen eine Tabelle und auf schmaleren Geräten kompakte Karten. Name, Vereinsangaben, Konkurrenzmeldungen und Aktionen bleiben in beiden Ansichten zugänglich. Suche, Sortierung und Filter werden gemeinsam verwendet.

## In Prüfung · Turnierbaum und Gruppentabellen

- Der Hauptturnierbaum lässt sich in vier Größen anzeigen. Sein horizontaler Scrollbereich ist per Tastatur fokussierbar.
- Qualifikationsränge sind deutlicher hervorgehoben. Die Ballwertung bleibt auf schmalen Geräten im horizontalen Tabellenbereich erreichbar.

## In Prüfung · Farbschema und Ansichtsgröße

- Gerätespezifische Darstellung mit Systemvorgabe, hellem und dunklem Farbschema sowie Standard- und Kompaktansicht. Die Auswahl wird im GPT-Browserspeicher gespeichert.
- Tischdarstellung und Bedienelemente übernehmen das aktive Farbschema. Die Kontrastprüfung berücksichtigt weiterhin beide Farbschemata.
