# GPT-Turnier: eigenständige responsive Neugestaltung

Ausschließlich Repository sasurb/tt-turnier-gpt, Webpfad /tt-turnier_gpt/, private Serverdateien tt-turnier-gpt-server. Original-Repository, Originaldateien und Originaltabellen niemals ändern. Gemeinsame Datenbank nur mit festem gpt_-Namensraum; eigener Browser-Speicher, IndexedDB und Cache. Software-Isolation ersetzt keine eigene Origin oder DB-Berechtigungen.

## Arbeitsweise
Je Paket: isolierter Branch, Codeänderung, Regressionstests und mobile/Tablet/Desktop-Browserprüfungen, Pull Request, testgesicherter Upload und HTTP-/API-Prüfung. Keine Secrets ausgeben, kein Mailversand, keine produktiven Originaldaten übernehmen. Zustände und Entscheidungen hier nachvollziehbar aktualisieren.

## Meilensteine
- [ ] P0: GPT-API auf Strato zuverlässig erreichbar, Diagnose HTTP 500, neue Einrichtung, Isolationsnachweis.
- [ ] P1: eigenständige visuelle Identität, Startseite, responsives Layout und Navigation, Barrierefreiheit, gemeinsamer Farb- und Typografiestandard.
- [ ] P2: Leitstand, Tischflächen (Spieler, echte Ergebnisse und Spielzeit), Kennzahlen und Hallenplan auf allen Geräten; Desktop mehrspaltig, Tablet adaptiv, Handy kompakt.
- [ ] P3: Spielkarten und Ergebnisdialog als sportliche Anzeige; Gewinnerauswahl und Verliererpunkte, alternativ beide Punkte und Sonderfälle beibehalten.
- [ ] P4: Teilnehmer, Check-in, Spielerpool, Konkurrenzen und Phasenfortschritt; Desktop-Tabelle, mobile Karten oder adaptive Listen, gleiche Rechte und Funktionen.
- [ ] P5: Tabellen, Turnierbaum, Live-Anzeige und Druck/Export, sinnvolle Zoom- und Scrollbereiche.
- [ ] P6: Dark Mode, kompakte Darstellung und Großanzeige; konsistente Bedienung, Kontrast, Touch-Ziele, Offline- und Mehrgerätebetrieb.
- [ ] P7: Endabnahme aller Rollen und Formfaktoren, dokumentierte Änderungen, Online-Praxistest mit ausschließlich Testdaten.

Erfolgskriterien: nachvollziehbar vom Original abweichendes Design auf Start- und Turnierseiten, funktionelle Gleichwertigkeit und keine Beeinträchtigung des Originals. Keine Veröffentlichung ungeprüfter Änderungen. Keine künstlich erzeugten Live-Kennzahlen.

## Fortschritt am 02.12.2026

PR Nr. 2 mit der ersten responsiven Startseite und der Strato-Diagnose ist geprüft und integriert. P0 bleibt bis zum Nachweis des Online-Betriebs offen. Die Startseite ist ein Baustein von P1. Der aktuelle Stand und die nächsten konkreten Prüfungen stehen in [GPT_HANDOVER.md](GPT_HANDOVER.md), Versionsänderungen in [GPT_CHANGELOG.md](GPT_CHANGELOG.md).

Ein P1-Teilpaket für Anmeldung, Einrichtung und die adaptive Ansicht „Meine Turniere“ liegt zur Prüfung bereit. Die P1-Gesamtabnahme bleibt offen.

Die P1–P6-Teilpakete wurden im gemeinsamen Prüfstand `gpt/p7-pruefstand` zusammengeführt. [GPT_PRUEFSTAND.md](GPT_PRUEFSTAND.md) dokumentiert die Ergebnisse und die offene Strato-Abnahme. P0 bleibt beim Datenbank-Verbindungsaufbau offen. P7 bleibt bis zur Gesamtprüfung offen.

Wiederaufnahme: PR 13 (privater GPT-Konfigurationspfad) geprüft und in main integriert. Aktuelle Strato-Prüfung 46842340920; zuletzt DNS-/Hostnamenauflösung mit Treibercode 2002. PR 12 bleibt offen; zwei veraltete Teilnehmer-Testselektoren nach dem Umbau zur responsiven Tabelle korrigiert, alle bisherigen fachlichen Prüfungen bleiben bestehen. Keine Meilensteine vor Gesamtprüfung als abgeschlossen markieren.

## Aktueller Fortschritt 02.12.2026

P0: API erstmals auf Strato mit HTTP 200 nachgewiesen (0200dab, 46842340920 Versuch 3); DB_HOST und DB_NAME korrigiert. Ersteinrichtung und reale Rollen-/Isolationsabnahme bleiben offen. P1–P6: gemeinsame Integrationsprüfung zweimal 178/178 Browsertests erfolgreich, PR 12 in main fac3ace0 integriert, Veröffentlichung 46849793260 läuft. PR 14 ergänzt MySQL-Isolation mit 26 temporären Originalattrappen, auf vorherigem Stand vollständig geprüft, neue CI der Kombination erforderlich. P7: Online-Startseitenprüfung mit 14 Browserformaten vorbereitet und ausgelöst, noch nicht ausgewertet. Keine Meilensteine vor vollständiger Abnahme abhaken.

## Ergänzung: durchgängige Modernisierung

[GPT_DESIGNABNAHME.md](GPT_DESIGNABNAHME.md) ist die verbindliche Vollständigkeitsmatrix für alle bestehenden Komponenten und Unterbereiche. Mobile und Tablet gleichwertig gestalten; bereits integrierte Teilpakete nicht als vollständige Designabnahme werten. Gemeinsame responsive Navigation und Grundgestaltung werden auf gpt/p1-design-durchgaengig geprüft. Die Online-Startseitenprüfung für 0200dab war mit 14/14 erfolgreich, die GPT-Ersteinrichtung steht noch aus.

## Nutzerergänzung – phasenabhängige Spielzeitprognose

Je Spiel die tatsächlich für seine Konkurrenz und Phase geltende Gewinnsatzzahl bzw. feste Satzzahl berücksichtigen. Auch noch nicht ausgeloste Endrunden/Platzierungsgruppen müssen von Beginn an mit ihren eigenen Einstellungen prognostiziert werden. Keine Ableitung der Dauer aus Sortierrang/Anzeigetitel. Erwartete Sätze wie bisher (Best-of 3/5/7 = 2,5/4/5,5), Satzminuten gelernt oder manuell, zwei Minuten Einspielzeit nur vor tatsächlichem Start. Neue Tests für beide Phasenformen, höhere/niedrigere/gleiche Gewinnsatzzahl, laufendes Spiel und mehrere Konkurrenzen mit fester Satzzahl. CI und Praxisabnahme ausstehend.
