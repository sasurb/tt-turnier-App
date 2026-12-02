# GPT-Übergabe

Stand 02.12.2026 · P0: Strato-Diagnose und technische Stabilität

| Stand | Wert |
| --- | --- |
| Arbeitsbranch | `gpt/uebergabe-2026-12-02` mit dem aktuellen Protokoll |
| Letzter gesicherter Funktionscommit | `7a1c051` auf `gpt/p1-konto-turniere` |
| Letzter vollständig geprüfter Anwendungsstand in CI | `0de9d5c` auf `main` |
| Strato | `0de9d5c`. Startseite und `version.txt` mit HTTP 200 bestätigt. API mit HTTP 500. |
| Pull Requests | Nr. 2 wurde zusammengeführt. [Nr. 3](https://github.com/sasurb/tt-turnier-gpt/pull/3) Erstmigration, [Nr. 4](https://github.com/sasurb/tt-turnier-gpt/pull/4) Serverstatus, [Nr. 5](https://github.com/sasurb/tt-turnier-gpt/pull/5) P1-Teilpaket als Entwurf. |
| Actions | [Veröffentlichung 46831531783](https://github.com/sasurb/tt-turnier-gpt/actions/runs/46831531783) mit erfolgreichem SFTP-Upload und fehlgeschlagener API-Prüfung. [CI 46832393359](https://github.com/sasurb/tt-turnier-gpt/actions/runs/46832393359) für Nr. 3 und [CI 46833141266](https://github.com/sasurb/tt-turnier-gpt/actions/runs/46833141266) für Nr. 4. |

## Abgeschlossen und geprüft

- Beide bisherigen CI-Läufe zu [PR Nr. 2](https://github.com/sasurb/tt-turnier-gpt/pull/2) mit jeweils sechs erfolgreichen Jobs geprüft. Der jüngste Lauf gilt für `da9450e`. Er umfasst die App, PHP 8.1 und 8.3 mit MySQL und SQLite, Zwei-Geräte-Abgleich, die Oberfläche und die Zentrale.
- Lokaler App-Typtest, Produktionsbuild und Vitest erfolgreich. 333 Tests bestanden, zwei Integrationsprüfungen in der lokalen Standardkonfiguration übersprungen.
- Die geänderten Dateien des integrierten Pakets sind im Pull Request dokumentiert. Dieses Arbeitspaket führt zusätzlich `docs/GPT_HANDOVER.md` und `docs/GPT_CHANGELOG.md` ein und pflegt `docs/gpt-entwicklung.md`.
- Der alte SFTP-Lauf hat hochgeladen und scheiterte bei der abschließenden API-Prüfung. Der öffentliche JSON-Fehler belegt, dass die Anfrage den PHP-Startcode erreicht. Die geschützte Diagnose des neuen Deployments liefert `datenbankverbindung`, `PDOException`, SQLSTATE `HY000`, Treibercode `2002`. Der Fehler tritt beim Aufbau der Verbindung auf, vor der Migration. Der konkrete Grund für die fehlgeschlagene Verbindung ist offen.

## Entscheidungen und Grenzen

- Der Merge von Nr. 2 übernimmt das geprüfte Design und ermöglicht den geschützten Strato-Check mit vorhandenem Setup-Secret. Migrations- oder Konfigurationsänderungen sind anhand des Ergebnisses zu begründen.
- SFTP-Zielschutz für die beiden GPT-Verzeichnisse und feste `gpt_`-Tabellennamen bleiben verbindlich. Die Browser-Namensräume `ttgpt-turnier`, `ttgpt:` und `ttgpt-offline-` sind im Code vorhanden. Der Nachweis der parallelen Nutzung auf Strato und der vollständigen Datenbanktrennung steht noch aus. Datenbank und Browser-Origin sind mit dem Original gemeinsam.
- Die Strato-Konfiguration setzt `mail` auf ein leeres Array. Der Code schaltet dadurch E-Mail-gestützte Selbstregistrierung, Passwort-zurücksetzen, öffentliche Online-Anmeldung und den Versand von Einladungen, Bestätigungen, Ergebnisnachrichten, Rundmails und Sicherungsmails ab. Vorhandene Konten und vom Administrator angelegte Testkonten sind für die Erstabnahme vorgesehen. Funktionstests zum Mailversand nutzen den vorhandenen Test-Mailer.
- Der Ausführungsumgebung steht keine verlässliche Anzeige für das verbleibende ChatGPT-Nutzungsguthaben zur Verfügung.

## Nächste Schritte und Mitwirkung

1. Den Strato-Servernamen aus den Details der vorhandenen Datenbank mit `DB_HOST` im GPT-Repository abgleichen lassen. Falls der eingetragene Host stimmt, bei erneutem Fehler das geschützte Strato-Fehlerprotokoll nach DNS-Auflösung, Socket, Verbindungsablehnung oder Zeitüberschreitung auswerten. Nur GPT-Konfiguration verwenden.
2. Strato-Startseite, `version.txt` und öffentliche GPT-API anhand der veröffentlichten Revision praktisch prüfen. Erst nach HTTP 200 prüfen, ob eine Ersteinrichtung erforderlich ist und mit eindeutig gekennzeichneten Testdaten Rollen und Trennung verifizieren.
3. Nach P0 die noch offenen Arbeiten P1 bis P7 nach `docs/gpt-entwicklung.md` umsetzen und anhand der Geräte- und Rollentests abnehmen.

Mitwirkung angefragt. Der Betreiber soll `DB_HOST` bei Bedarf direkt im GPT-Repository mit dem Servernamen aus Strato überschreiben und die Prüfung bestätigen. Werte gehören ausschließlich in die dafür vorgesehene Konfiguration. Kein Passwort-Reset an der gemeinsam genutzten Datenbank.

## Folgepaket auf dem Arbeitsbranch

Die Quellcodeprüfung hat eine Lücke in der Erstmigration festgestellt. Bleibt nach dem Anlegen der ersten Tabellen oder Indizes der Eintrag für die Schema-Version aus, scheiterte die nächste Anfrage an bereits vorhandenen Objekten. Der Folgecommit macht den ersten Schritt wiederholbar und serialisiert parallele Anläufe. Außerdem trennt er die Namen der MySQL-Sperren für die Anfragenbegrenzung. Geändert werden `server-php/src/Datenbank.php`, `server-php/src/Api.php` und `server-php/tests/ApiTest.php` sowie diese Dokumentation. Die aktuelle Strato-Diagnose erreicht die Erstmigration nicht. Das Paket behebt einen separat reproduzierbaren Fehler. PHP 8.1 und 8.3 mit MySQL und SQLite waren in GitHub Actions grün. Lokal bestanden die beiden neuen SQLite-Prüfungen. Der lokale PHP-WASM-Lauf hatte denselben SMTP-Fehler wie die unveränderte Vergleichsversion.

## Lokale Browser-Prüfung

Die Startseite von `0de9d5c` bestand in Chromium die Layoutprüfung bei allen elf vorgegebenen Fenstergrößen. Für den Online-Zustand wurde `GET info` simuliert. Ein zusätzlicher Test unter `/tt-turnier_gpt/` belegte die dortige Service-Worker-Scope, einen eigenen Cache, den Offline-Neustart und den Erhalt lokaler Attrappen der Originalspeicher auf derselben Origin. Die produktive Datenbanktrennung bleibt zu prüfen.

## Folgepaket auf `gpt/p0-serverstatus`

Die Startseite unterschied eine API-Störung bisher nicht vom Demo-Modus. Der Folgecommit zeigt die Störung mit Wiederholaktion und erhält das schnelle Einzelspiel. Er enthält einen Browser-Regressionsfall für HTTP 500, Wiederholung und Demo sowie die GPT-eigene Strato-Anleitung. Geändert werden `app/src/App.svelte`, `app/src/lib/dienste.ts`, `app/src/lib/texte.ts`, `app/src/lib/ui/Start.svelte`, `app/src/lib/ui/VereinslistePflege.svelte`, `e2e/playwright.config.ts`, `e2e/tests/gpt-start.spec.ts` und `docs/strato-einrichtung.md`.

## P1-Teilpaket `gpt/p1-konto-turniere`

Während der Strato-Prüfung wurde ein eigenständiges P1-Teilpaket für Anmeldung, Einrichtung und „Meine Turniere“ vorbereitet. Geändert werden `app/src/App.svelte`, `app/src/app.css`, `app/src/lib/texte.ts` sowie `Anmelden.svelte`, `Einrichtung.svelte` und `MeineTurniere.svelte` unter `app/src/lib/ui/`. Lokaler Svelte-Typtest, Produktionsbuild und 333 App-Tests sind grün. In Chromium wurden Anmeldung, Passwortanzeige, Turnierkarten, Kennungssuche und Rücksetzen der Suche bei 320, 820 und 1440 Pixeln Breite mit simulierten API-Antworten geprüft. P1 bleibt offen, insbesondere die weitere Überarbeitung der Navigation, Dialoge und übergreifenden Komponenten. P2 bis P7 sind noch nicht abgenommen.

## Reihenfolge bei der Wiederaufnahme

Zuerst `main`, die PR-Heads, die Actions und `version.txt` anhand des aktuellen tatsächlichen Stands prüfen. Nr. 4 baut auf Nr. 3 auf und Nr. 5 auf Nr. 4. Nach erfolgreichen Tests und Übernahme des jeweiligen Vorgängers den nächsten PR auf `main` umstellen. Den Stand aus dieser Übergabe in die dann aktuelle zentrale Datei übernehmen. Nach einer Korrektur von `DB_HOST` eine frische Veröffentlichung auf GPT-`main` prüfen. Bei HTTP 200 zuerst die GPT-Ersteinrichtung oder den vorhandenen Adminstatus und die Datenbanktrennung prüfen. Ein späterer Chat kann zwischenzeitlich bereits weitere Commits oder Deployments erstellt haben.
