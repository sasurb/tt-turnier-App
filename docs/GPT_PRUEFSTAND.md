# GPT-Prüfstand

Stand 02.12.2026 · Prüfungen je Code-Stand und Umgebung

| Bereich | Geprüft | Nachweis |
| --- | --- | --- |
| App und API | Typprüfung, Build, App-Tests, PHP 8.1 und 8.3 mit SQLite und MySQL, Zwei-Geräte-Abgleich und Java-Zentrale | [Vollständiger Prüf- und Veröffentlichungslauf für `7b70202`](https://github.com/sasurb/tt-turnier-gpt/actions/runs/46834914319) |
| Startseite | Elf vorgegebene Fenstergrößen in Chromium. Kein horizontaler Seitenüberlauf und bedienbare Hauptaktionen. Online-Status über simuliertes `GET info`. | [PR 2](https://github.com/sasurb/tt-turnier-gpt/pull/2) |
| Serverstatus | HTTP 500, Wiederholaktion und Demo-Fallback. Der erste WebKit-Lauf scheiterte beim Demo-Wechsel nach einem Reload. Der zweite Testaufbau verwendet getrennte Sitzungen. | [PR 4](https://github.com/sasurb/tt-turnier-gpt/pull/4) |
| Anmeldung und Rollen | Administrator, Turnierleitung, Helfer, Spieler und Zuschauer in Chromium gegen die lokal laufende PHP-API mit SQLite. Test-Mails wurden in Dateien abgelegt. Konto, Sicherung und Wiederanmeldung waren Bestandteil des Ablaufs. | `e2e/tests/ablauf.spec.ts`, [PR 5](https://github.com/sasurb/tt-turnier-gpt/pull/5) |
| Leitstand | Aufruf, Start, Ende, fehlendes Ergebnis und aktualisierter Fortschritt in lokalen Testturnieren. Drei Chromium-Projekte. | `e2e/tests/leitstand.spec.ts`, [PR 6](https://github.com/sasurb/tt-turnier-gpt/pull/6) |
| Spiele und Ergebniseingabe | Neun Chromium-Prüfungen mit Antippen, Tastatur sowie Hoch- und Querformat. | `e2e/tests/paket29.spec.ts`, `e2e/tests/e01-e07.spec.ts`, [PR 8](https://github.com/sasurb/tt-turnier-gpt/pull/8) |
| Teilnehmer | Filter, Tabelle und Karten, Spielerpool, Ersatz und Kasse. Drei Chromium-Projekte. | `e2e/tests/etappe21.spec.ts`, [PR 9](https://github.com/sasurb/tt-turnier-gpt/pull/9) |
| Tabellen und Turnierbaum | Zwölf Chromium-Prüfungen für Baumgröße, Sieger, Vorschau und Start der Platzierungsrunde im Leitstand. | `e2e/tests/paket28.spec.ts`, [PR 10](https://github.com/sasurb/tt-turnier-gpt/pull/10) |
| Geräteeinstellungen | Systemfarben, manuelles Farbschema und Kompaktansicht nach erneutem Laden. Drei Chromium-Projekte und die App-Kontrastprüfung. | `e2e/tests/darstellung.spec.ts`, `app/src/lib/farben.test.ts`, [PR 11](https://github.com/sasurb/tt-turnier-gpt/pull/11) |
| Browser-Isolation | Eigener GPT-Service-Worker-Pfad und Cache sowie Offline-Neustart mit lokalen Original-Attrappen auf derselben Origin. Die Original-Attrappen blieben im Speicher erhalten. | `app/src/lib/gptSpeicher.test.ts`, lokaler Chromium-Test unter beiden App-Pfaden |
| Datenbank-Isolation | 26 SQL-Tabellennamen im PHP-Quellcode mit GPT-Präfix geprüft. Migrationsprüfung mit vorhandenen Original-Attrappentabellen in SQLite. MySQL- und SQLite-CI für die wiederaufnehmbare GPT-Erstmigration. | `server-php/tests/ApiTest.php`, [PR 3](https://github.com/sasurb/tt-turnier-gpt/pull/3) |

## Abnahme auf Strato

Die Serverprüfung umfasst `/tt-turnier_gpt/`, `version.txt` und `api/index.php?r=info`. `info` muss mit HTTP 200 antworten und während der Testphase `mail: false` melden. Je nach `eingerichtet` ist die Ersteinrichtung oder die Anmeldung mit einem vorhandenen GPT-Testkonto zu prüfen.

Die abschließende Abnahme bleibt offen. Sie umfasst den jüngsten gemeinsamen Code-Stand, reale GPT-Testrollen auf Strato, Konkurrenzformen, Mehrgeräte- und Offline-Fälle, größere Testturniere, gleichzeitige Ergebniseingabe und Konfliktauflösung, Sicherung und Wiederherstellung, Druck und Export sowie die vollständige Strato-Datentrennung. P1 bis P6 enthalten jeweils die im Changelog beschriebenen geprüften Teilpakete.

Beim Original wurde nur die statische Startseite zum optischen Vergleich gerendert. Serverseitige Praxistests gehören auf die GPT-Version. Für den Paralleltest im Browser wird eine frische Testsitzung verwendet.

## Weitere lokale Chromium-Prüfungen

| Szenario | Ergebnis |
| --- | --- |
| Einzelgerät und Sicherung | Export und Wiederherstellung bestanden |
| Doppel | Trostrunde, Tischaufruf und Schiedsrichter bestanden |
| Schweizer System und Kaiserturnier | Testablauf bestanden |
| Mannschaft | Gruppenanmeldung, Übernahme, Check-in und Freigabe zur Auslosung bestanden |
| Online im lokalen Netz | Automatik, Zuschaueransicht, Druck, CSV und Spiel-Link bestanden |
| Offline und Wiederanmeldung | Ergebnis bleibt bei erneuter Anmeldung mit derselben Kennung erhalten |
| Darstellung | Farbwahl und Kompaktansicht bestanden |

Die sieben Prüfungen liefen mit Chromium gegen eine lokale PHP-Instanz mit SQLite oder im lokalen Spielmodus. Der Versand in diesen Tests schrieb ausschließlich in einen lokalen Ordner. Der Browser-Test `gpt-isolation.spec.ts` ergänzt die Wiederholbarkeit der Cache- und Offline-Prüfung.

Am gemeinsamen Stand `0.29.1-gpt.2` bestanden der App-Build und 333 lokale App-Tests. Die zwölf gezielten Chromium-Prüfungen auf Handy, Tablet und PC bestanden ebenfalls. Sie decken getrennte Serverstörungs- und Demo-Sitzungen, Darstellung sowie das Cache-Update mit Original-Markern und den Offline-Neustart ab.

## Fortschreibung 02.12.2026

- Integration 70b4763: beide vollständigen CI-Läufe 46842536035 und 46842546609 jeweils 178/178 Browsertests, App, PHP, Java, Mehrgeräte grün. Merge fac3ace0, Main-Veröffentlichung 46849793260 läuft.
- Strato 0200dab: Health-Check 46842340920 Versuch 3 erfolgreich, API HTTP 200; nach DB_HOST-/DB_NAME-Korrektur. Keine vollständige Rollen-/Isolationsabnahme auf Strato erfolgt.
- PR 14: MySQL-Regressionsprüfung mit 26 temporären Originalattrappen im lokalen CI-Schema; 664 Prüfungen ohne Fehler je PHP-Version. Zusätzlich 629 SQLite-Prüfungen. Die Kombination mit neuem main ist erneut zu prüfen.
- Online-Startseitenprüfung 46850006925 auf Diagnosebranch: 11 Chromium- und 3 WebKit-Formate, Screenshots, GET/HEAD ausschließlich im GPT-Pfad, keine Schreibaktionen. Ergebnis offen, tatsächlich geprüfte Version anhand Log feststellen.
