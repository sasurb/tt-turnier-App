# Aktuelle Übergabe – 04.12.2026 (Testbetrieb, verbindlich vor älteren Einträgen)

**Betreiberklärung:** Die Anwendung wird ausschließlich mit Testdaten betrieben. Keine öffentliche Nutzung. Veröffentlichung und Testmigration dürfen bei bestandenen technischen Prüfungen zügiger erfolgen; echte Strato-Deployment-Prüfungen nicht umgehen. Der Betreiber wünscht die Fertigstellung und Veröffentlichung **sämtlicher** Backlogpunkte. Beim Übergang in einen neuen Chat diese Übergabe und `docs/BACKLOG_2026-12-03_ABNAHME.md` zuerst lesen, anschließend GitHub-Zustand aktuell neu prüfen.

**Repository:** `sasurb/tt-turnier-App` (GitHub: https://github.com/sasurb/tt-turnier-App); öffentliche Testadresse https://www.saschaurban.de/tt-turnier-app/.

**Release-Linie PR #27:** `app/backlog-paket-1` @ `9abd688e6d1b07ea3d09e5f4d79911ab7df973fc`. https://github.com/sasurb/tt-turnier-App/pull/27. PR ist seit dem 04.12.2026 **ready for review**, vorher Entwurf. Enthält viele UI-/Kiosk-/PIN-/Offline-/Check-in-Arbeiten, inklusive PHP-Schema-Migration 12 und Java-Zentrale. Die sechs Prüfbereiche des Testlaufs https://github.com/sasurb/tt-turnier-App/actions/runs/47306731756: PHP 8.1/8.3, App-Build und Tests, Java-Zentrale und Zwei-Geräte-Abgleich bisher erfolgreich; der Browserjob war noch in Arbeit. Android und Windows bauten erfolgreich. **Merge-Versuch am 04.12.2026 wurde von GitHub mit HTTP 405 abgewiesen: erforderliche Statusprüfungen fehlten. Kein Merge, kein Upload.** Es gibt ältere, auf derselben SHA abgebrochene Prüfläufe von Branch-Neuanlagen; die Branchschutz-Regeln sehen neuere abgebrochene Checks möglicherweise als fehlend. Nach Abschluss der Browserprüfung benötigte Checks prüfen, ggf. den PR-Testlauf erneut ausführen (keine Schutzregeln abschalten), dann PR 27 mergen. Der Main-Workflow `.github/workflows/veroeffentlichen.yml` lädt erst nach den Main-Tests über die gesicherten GPT-SFTP-Pfade auf Strato und bestätigt `version.txt` und API HTTP 200.

**Folgelinie PR #29:** `app/backlog-paket-2` auf Basis des PR-27-Tips, https://github.com/sasurb/tt-turnier-App/pull/29, Entwurf. Die Änderungen dürfen nicht vor PR #27 auf main integriert werden. Neue eigenständige Funktion „Verfügbarkeit des Spielers“ mit Uhr-Knopf im Leitstand, Datum/Uhrzeit, Konflikthinweis und Auto-Sperre; getrennt von Spielplanung und Pause; eigenes Ereignis `spieler.verfuegbar_ab`, einheitlich in Shared-Contract/PHP-/Java-Zentrale/Engine und Unit-Tests. Der jüngste Stand muss nach allen Commits vollständig CI-geprüft werden. Nach PR-27-Merge PR-29-Base und Diff erneut prüfen, grüne CI, dann veröffentlichen.

**Zuletzt direkt in PR #27 umgesetzt:**
- Persönliche **vierstellige PINs** statt achtstelliger „Kennungen“, inklusive Ausgabe, Texten, Testmigration, Quittungen/Mails/QR, Kiosken und reduzierten Fehlversuchen. Turnierkennung separat.
- Offline-Neuanlage auf einer zuvor bekannten gehosteten Web-App bei fehlender API als **rein lokales Turnier** mit stabiler Moduswahl und eigenem Speicher. **Kein automatischer Upload**. Reales iPadOS-PWA-Offline-Starten noch prüfen.
- Konkurrenz-Neuanlage einklappbar; Übernahme aus Spielerpool mit Mehrfachauswahl; Zusammenlegen trotz eingeklappter Neuanlage zugänglich.
- iPad-Pointer-Fixes bei Tischzuweisungen, automatische Displayauswahl ohne „Darstellung“-Fußleiste.
- Check-in-Regel: tatsächliche Tischautomatik verlangt Anwesenheit, manuelles Zuweisen bleibt möglich, Spielstart ergänzt Check-in, Markierungen in Leitstand/Tische/Spiele. Bei offenem Startgeld vor Start gemeinsamer Dialog mit „Ja, Zahlung buchen“ / „Nein, offen lassen“ / „Abbrechen“, Kassenberechtigung notwendig. **Noch Praxis- und UI-Abnahme nötig.**
- Offener Sicherheits-/Praxisfall: Desktop-Klickblockade nach Beamer-/Vollbildmodus, nicht diagnostiziert.

**Offene Anforderungen:** Siehe `docs/BACKLOG_2026-12-03_ABNAHME.md`: vor allem 10.5 Helfer-Schiedsrichter bei Tischzuweisung in Tische und Leitstand, 10.6 vollständige Verfügbarkeitsabnahme, 10.8 öffentliche Anmeldung, 10.9 Vollbild-Klickblocker, **Zusatzanforderung 11 optionale E-Mail und echte 28-Tage-Löschung/Widerruf**, Zusatzanforderung 12 vollständige PIN-Sicherheits-/Migrationsabnahme und sämtliche früheren Pakete 1–9. Nichts nur wegen eines vorhandenen UI-Elements als abgenommen markieren.

**Nächste Schritte in der korrekten Reihenfolge:**
1. PR #27 Tests und Required Checks prüfen und bei bestehenden Verstößen gezielt reparieren. Nicht die Branch-Regeln deaktivieren. Merge/Upload erst nach erforderlichen Checks; Veröffentlichung per `main`-Workflow einschließlich HTTP/Version bestätigen.
2. PR #29 vollständig testen (Web/Java/Browser), Backend-Parität und Verfügbarkeits-Kollisionen prüfen und später mergen.
3. Issue #28 (optionale E-Mail und Datenspeicherung), Schiedsrichtervorschläge einschließlich Helfer, Startgeld-/Check-in-E2E, Kiosk-Sonderfälle, Mehrmonitor-Fehler, Offline-iPad-Praxisfall iterativ umsetzen.
4. Bei jedem Release-Teilstand neuen GitHub-Branch mit CI / PR statt unprüfbarer lokaler Änderungen. Keine Zugangsdaten veröffentlichen. Nach jedem erfolgreichen Main-Workflow `version.txt`, API und Browser prüfen.

---
## Historischer Verlauf (ältere Stände, bei Widerspruch gilt der aktuelle Block oben)

# GPT-Übergabe

Stand 02.12.2026 · P0: API erstmals nachgewiesen erreichbar; P1–P6 integriert, Veröffentlichung in Prüfung

| Stand | Wert |
| --- | --- |
| Arbeitsbranch | `gpt/p0-mysql-isolation` (PR 14, zusätzliche Tests und Dokumentation) |
| Main | `fac3ace0a23dc0b2cdbe269e6cafcfa67d157aba`, PR 12 integriert |
| Letzter vollständig geprüfter Anwendungsstand | `70b4763`, beide vollständigen CI-Läufe mit je 178/178 Browsertests |
| Letzte bestätigte Strato-Version | `0200dab`, Upload, Version und API HTTP 200 bestätigt in Lauf 46842340920 Versuch 3 |
| Aktuelles Deployment | [46849793260](https://github.com/sasurb/tt-turnier-App/actions/runs/46849793260), `fac3ace0`, läuft |
| Offene PRs | Nr. 14: MySQL-Isolation und Übergabe. Nr. 4–6 und 8–11: durch Nr. 12 integrierte Teilpakete; nicht einzeln mergen. |
| Online-Prüfung | [46850006925](https://github.com/sasurb/tt-turnier-App/actions/runs/46850006925), rein lesende 14 Browserformate auf Diagnosebranch `gpt/p0-hostcheck`, läuft; tatsächliche geprüfte Version im Log prüfen. |

## Aktuell maßgebliche nächste Schritte

1. Main-Deployment 46849793260 für fac3ace0 vollständig auswerten. Nur bei erfolgreichem Upload und API HTTP 200 die Veröffentlichung von 0.29.1-gpt.2 bestätigen.
2. Online-Prüfung 46850006925 auswerten (öffentliche Startseite, Einrichtung/Online-Status, 11 Chromium- und 3 WebKit-Formate, Screenshots). Falls sie noch die vorherige Version 0200dab geprüft hat, nach Veröffentlichung der neuen Version denselben Job erneut ausführen. Kein schreibender HTTP-Zugriff, kein Zugriff auf Originalpfad.
3. Je nach Ergebnis `info.eingerichtet` Ersteinrichtung oder Testkonto klären. Keine unbekannten Administrator-Zugangsdaten setzen oder ausgeben. Rollen, parallele Ergebniseingabe, Offlinebetrieb und tatsächliche GPT-Datenbanktrennung auf Strato mit ausdrücklich gekennzeichneten Testdaten prüfen. Mail bleibt deaktiviert.
4. PR 14 erst nach vollständiger neuer CI und abgeschlossenem laufenden Main-Deployment mergen. Enthält zusätzliche MySQL-Tests, keine Änderungen am produktiven Anwendungscode. Vorherigen Teststand da2a1f3 bestätigen: beide vollständigen CI-Läufe 46844895588 und 46844929051 erfolgreich, je PHP-Version 629 SQLite- und 664 MySQL-Prüfungen ohne Fehler, alle 26 Originalattrappen unverändert. Kein Nachweis realer Strato-Datentrennung.
5. Die überholten Teil-PRs nach Nachweis der Übernahme ihrer Commits über PR 12 als superseded behandeln. P0–P7 vollständig abnehmen und die noch offenen Teilfunktionen aus dem Plan bearbeiten.
6. Nicht den Diagnosebranch mergen. Keine Änderungen am Original. Keine erneute Anforderung von DB_HOST oder DB_NAME ohne neuen konkreten Befund.

## Neuer belegter Verlauf

- MySQL 2002 / hostname_aufloesung: Betreiber korrigierte DB_HOST. Geschützte Formatprüfung bestätigte vollständiges Strato-Hostmuster.
- MySQL 1044: DB_NAME war kein einfacher Bezeichner. Betreiber korrigierte DB_NAME, danach bestätigte Formatprüfung dbs... und DB_USER dbu.... Keine Secret-Werte offengelegt.
- [Main 46842340920](https://github.com/sasurb/tt-turnier-App/actions/runs/46842340920) Versuch 3, Job 143350186090: 02.12.2026 09:18:32 UTC API HTTP 200, Diagnose leer, Webseite/API erreichbar.
- PR 12 mit exakt geprüftem Head 70b4763 und Basis 0200dab regulär gemergt (fac3ace0). Der Main-Workflow prüft das Gesamtpaket erneut vor Upload.
- PR 14 enthält die zusätzliche MySQL-Isolationsregression mit temporären Tabellen ausschließlich im lokalen CI-Schema tt_test. Für die Kombination mit aktuellem main wurde der Test unverändert übernommen. CI wird erneut ausgeführt.
- Der direkte Webseitenabruf aus dem Chat ist nicht möglich; die GitHub-Health-Checks und der separate echte Playwright-Browserlauf liefern die Nachweise. Nutzungsguthaben nicht exakt einsehbar. Automation aktiv, bei Work/Codex-Wechsel pausieren.

## Historische Übergabe (ältere Stände, durch den oben stehenden Stand ersetzt)

## Abgeschlossen und geprüft

- Beide bisherigen CI-Läufe zu [PR Nr. 2](https://github.com/sasurb/tt-turnier-App/pull/2) mit jeweils sechs erfolgreichen Jobs geprüft. Der jüngste Lauf gilt für `da9450e`. Er umfasst die App, PHP 8.1 und 8.3 mit MySQL und SQLite, Zwei-Geräte-Abgleich, die Oberfläche und die Zentrale.
- Lokaler App-Typtest, Produktionsbuild und Vitest erfolgreich. 333 Tests bestanden, zwei Integrationsprüfungen in der lokalen Standardkonfiguration übersprungen.
- Die geänderten Dateien des integrierten Pakets sind im Pull Request dokumentiert. Dieses Arbeitspaket führt zusätzlich `docs/GPT_HANDOVER.md` und `docs/GPT_CHANGELOG.md` ein und pflegt `docs/gpt-entwicklung.md`.
- Der alte SFTP-Lauf hat hochgeladen und scheiterte bei der abschließenden API-Prüfung. Der öffentliche JSON-Fehler belegt, dass die Anfrage den PHP-Startcode erreicht. Der geschützte Check liefert weiterhin `datenbankverbindung`, `PDOException`, `HY000`, Treibercode `2002`. Der Betreiber aktualisierte `DB_HOST`. Ein danach neu gestarteter Workflow bestätigte den Verbindungsfehler vor der Migration. Das Diagnosepaket für DNS, fehlenden Socket, Verbindungsablehnung und Zeitüberschreitung ist in `main` und wird beim nächsten geprüften Upload aktiv.

## Entscheidungen und Grenzen

- Der Merge von Nr. 2 übernimmt das geprüfte Design und ermöglicht den geschützten Strato-Check mit vorhandenem Setup-Secret. Migrations- oder Konfigurationsänderungen sind anhand des Ergebnisses zu begründen.
- SFTP-Zielschutz für die beiden GPT-Verzeichnisse und feste `gpt_`-Tabellennamen bleiben verbindlich. Die Browser-Namensräume `ttgpt-turnier`, `ttgpt:` und `ttgpt-offline-` sind im Code vorhanden. Der Nachweis der parallelen Nutzung auf Strato und der vollständigen Datenbanktrennung steht noch aus. Datenbank und Browser-Origin sind mit dem Original gemeinsam.
- Die Strato-Konfiguration setzt `mail` auf ein leeres Array. Der Code schaltet dadurch E-Mail-gestützte Selbstregistrierung, Passwort-zurücksetzen, öffentliche Online-Anmeldung und den Versand von Einladungen, Bestätigungen, Ergebnisnachrichten, Rundmails und Sicherungsmails ab. Vorhandene Konten und vom Administrator angelegte Testkonten sind für die Erstabnahme vorgesehen. Funktionstests zum Mailversand nutzen den vorhandenen Test-Mailer.
- Der Ausführungsumgebung steht keine verlässliche Anzeige für das verbleibende ChatGPT-Nutzungsguthaben zur Verfügung.

## Nächste Schritte und Mitwirkung

1. Main-Workflow 46842340920 für `0200dab` auswerten. Bei weiterem DNS-Fehler gezielt die GPT-Konfiguration und den Strato-Datenbankserver prüfen; DB_HOST wurde bereits aktualisiert, keine Original-Secrets ändern.
2. Strato-Startseite, `version.txt` und öffentliche GPT-API anhand der veröffentlichten Revision praktisch prüfen. Erst nach HTTP 200 prüfen, ob eine Ersteinrichtung erforderlich ist und mit eindeutig gekennzeichneten Testdaten Rollen und Trennung verifizieren.
3. Nach P0 die noch offenen Arbeiten P1 bis P7 nach `docs/gpt-entwicklung.md` umsetzen und anhand der Geräte- und Rollentests abnehmen.

Der Betreiber hat `DB_HOST` bereits aktualisiert. Die genauere Diagnose ergab `hostname_aufloesung`; PR 13 bindet die installierte API an ihre eigene private Konfiguration. Zugangsdaten gehören ausschließlich in die dafür vorgesehene Konfiguration.

## Folgepaket auf dem Arbeitsbranch

Die Quellcodeprüfung hat eine Lücke in der Erstmigration festgestellt. Bleibt nach dem Anlegen der ersten Tabellen oder Indizes der Eintrag für die Schema-Version aus, scheiterte die nächste Anfrage an bereits vorhandenen Objekten. Der Folgecommit macht den ersten Schritt wiederholbar und serialisiert parallele Anläufe. Außerdem trennt er die Namen der MySQL-Sperren für die Anfragenbegrenzung. Geändert werden `server-php/src/Datenbank.php`, `server-php/src/Api.php` und `server-php/tests/ApiTest.php` sowie diese Dokumentation. Diese CI-geprüfte Korrektur ist auf `main`. Die Strato-Diagnose belegt, dass MySQL-Code `2002` vor der Migration entsteht.

## Lokale Browser-Prüfung

Die Startseite von `0de9d5c` bestand in Chromium die Layoutprüfung bei allen elf vorgegebenen Fenstergrößen. Für den Online-Zustand wurde `GET info` simuliert. Ein zusätzlicher Test unter `/tt-turnier_gpt/` belegte die dortige Service-Worker-Scope, einen eigenen Cache, den Offline-Neustart und den Erhalt lokaler Attrappen der Originalspeicher auf derselben Origin. Die produktive Datenbanktrennung bleibt zu prüfen.

## Folgepaket auf `gpt/p0-serverstatus`

Die Startseite unterschied eine API-Störung bisher nicht vom Demo-Modus. Der Folgecommit zeigt die Störung mit Wiederholaktion und erhält das schnelle Einzelspiel. Er enthält einen Browser-Regressionsfall für HTTP 500, Wiederholung und Demo sowie die GPT-eigene Strato-Anleitung. Geändert werden `app/src/App.svelte`, `app/src/lib/dienste.ts`, `app/src/lib/texte.ts`, `app/src/lib/ui/Start.svelte`, `app/src/lib/ui/VereinslistePflege.svelte`, `e2e/playwright.config.ts`, `e2e/tests/gpt-start.spec.ts` und `docs/strato-einrichtung.md`.

## P1-Teilpaket `gpt/p1-konto-turniere`

Während der Strato-Prüfung wurde ein eigenständiges P1-Teilpaket für Anmeldung, Einrichtung und „Meine Turniere“ vorbereitet. Geändert werden `app/src/App.svelte`, `app/src/app.css`, `app/src/lib/texte.ts` sowie `Anmelden.svelte`, `Einrichtung.svelte` und `MeineTurniere.svelte` unter `app/src/lib/ui/`. Lokaler Svelte-Typtest, Produktionsbuild und 333 App-Tests sind grün. In Chromium wurden Anmeldung, Passwortanzeige, Turnierkarten, Kennungssuche und Rücksetzen der Suche bei 320, 820 und 1440 Pixeln Breite mit simulierten API-Antworten geprüft. P1 bleibt offen, insbesondere die weitere Überarbeitung der Navigation, Dialoge und übergreifenden Komponenten. P2 bis P7 sind noch nicht abgenommen.

## P2-Teilpaket `gpt/p2-leitstand`

Kennzahlen und Fortschrittsanzeige im Leitstand sowie verfügbare Satz-/Teilspielstände, Konflikthinweise und Schiedsrichter an laufenden Tischen. Geändert werden `app/src/lib/texte.ts`, `app/src/lib/ui/turnier/Leitstand.svelte` und `e2e/tests/leitstand.spec.ts`. Der gezielte Chromium-Test mit lokalem Turnier bestand auf Handy, Tablet und PC. Typprüfung, Build und 333 App-Tests sind grün. P2 bleibt für die weitere Überarbeitung der Tischdarstellung und die Online-Abnahme offen.

## P3-Teilpaket `gpt/p3-spiele-ergebnisse`

Spielkarten mit zeilenweisem Spielstand und überarbeitete Satzgewinner-Auswahl. Geändert werden `app/src/lib/ui/turnier/SpielKarte.svelte`, `app/src/lib/ui/turnier/ErgebnisDialog.svelte` und `e2e/tests/paket29.spec.ts`. Neun lokale Chromium-Prüfungen auf Handy, Tablet und PC bestanden, einschließlich Tastatur, Antippen und der F-006-Matrix für Hoch- und Querformat. App-Typprüfung, Build und 333 Tests sind grün. Die Online-Prüfung mit Rollen und gleichzeitiger Ergebniseingabe steht aus.

## P4-Teilpaket `gpt/p4-teilnehmer`

Teilnehmertabelle und mobile Karten aus derselben Liste. Geändert werden `app/src/lib/texte.ts`, `app/src/lib/ui/turnier/SpielerTab.svelte` und `e2e/tests/etappe21.spec.ts`. Der Chromium-Ablauf mit Teilnehmerfilter, Spielerpool, Ersatz und Kasse bestand auf Handy, Tablet und PC. Typprüfung, Build und 333 App-Tests sind grün. Die Phasenübergänge verwenden weiter die vorhandene Komponente in „Spiele“ und im Leitstand. P4 bleibt für die übrigen Organisationsansichten und Online-Abnahme offen.

## P5-Teilpaket `gpt/p5-tabellen-turnierbaum`

Zoom für den Hauptturnierbaum, Top-Ränge und mobile Ballwertung in den Gruppentabellen. Geändert werden `app/src/lib/texte.ts`, `app/src/lib/ui/turnier/Tabellen.svelte`, `app/src/lib/ui/turnier/Turnierbaum.svelte` und `e2e/tests/paket28.spec.ts`. Zwölf Chromium-Prüfungen auf Handy, Tablet und PC bestanden, einschließlich Zoom, Sieger, Vorschau und Start der Platzierungsrunde im Leitstand. Typprüfung, Build und 333 App-Tests sind grün. Weitere Tabellen, Live-Ansichten, Druck und Export bleiben Teil der Gesamtabnahme.

## P6-Teilpaket `gpt/p6-darstellung`

Gerätebezogene Auswahl für Farbschema und Standard-/Kompaktansicht. Geändert werden zentrale CSS-Werte, `main.ts`, `darstellung.svelte.ts`, Texte, Fußzeile, Tische und die Tests für Kontrast und Darstellung. Die lokale Chromium-Prüfung bestand auf Handy, Tablet und PC. Sie kontrolliert Systemvorgabe, manuelle Wahl, Speicherung und Wechsel der Systemvorgabe. Typprüfung, Build und 333 App-Tests sind grün. Die Großanzeige hat einen eigenen Ansichtsweg ohne Eingabeformular. Ihre Strato-Praxisprüfung und die vollständige Barrierefreiheitsprüfung stehen aus.

## Gemeinsame Prüfung P7

Der Integrationsbranch enthält alle gesicherten UI-Teilpakete, den überarbeiteten WebKit-Test aus PR 4 sowie die neue geschützte Datenbankdiagnose. Die App-Version für dieses Paket ist `0.29.1-gpt.2`. [GPT_PRUEFSTAND.md](GPT_PRUEFSTAND.md) enthält die Ergebnisse nach Umgebung sowie die offene Strato-Gesamtabnahme. Der zusätzliche Browser-Test prüft das Cache-Update und den Offline-Neustart mit lokalen Original-Markern.

Bei Wiederaufnahme zuerst `main`, offene PR-Heads, Actions und `version.txt` prüfen. Zwischenzeitliche Änderungen anderer Arbeitsumgebungen berücksichtigen. Nach erfolgreicher CI des gemeinsamen Prüfstands und geklärter P0-Verbindung die GPT-Version zusammenführen, ausliefern und auf Strato mit GPT-Testkonten praktisch abnehmen.

## Wiederaufnahme im normalen Chat am 02.12.2026

- PR 13 nach Prüfung des Diffs und der erfolgreichen Läufe 46838868391 und 46838885196 in main integriert (0200dab). Kein Nachweis, dass dadurch der DNS-Fehler behoben ist. Der neue testgesicherte Main-Workflow 46842340920 läuft.
- PR 12 war auf ec4745d: CI 46838400141: fünf Jobs erfolgreich, Browser 171/178 bestanden. Sieben Fehler in etappe12.spec.ts (vier Geräte) und wertung.spec.ts (drei Geräte), weil die alten Selektoren auf li statt auf die neue responsive Teilnehmerzeile zielten. Die vorhandenen Text-, Wertungs-, Layout- und Ablaufassertionen bleiben erhalten. Nur die beiden Selektoren verwenden nun die bestehende stabile Kennung teilnehmer-eintrag.
- Dieser Integrationscommit übernimmt zusätzlich die drei geprüften PR-13-Dateien aus main. Vor Übernahme wurde bestätigt, dass die drei Dateien im bisherigen Integrationsbranch identisch mit dem alten main waren. Keine Originaldateien oder -daten bearbeitet.
- Aktueller Arbeitsbranch: gpt/p7-pruefstand; aktueller Commit ist der Commit, der diese Dokumentation enthält. Vor weiterer Arbeit Branch-Head und Actions erneut prüfen. Neue CI ist zwingend vor Merge; die alten Läufe gelten nur für ec4745d. Nach P0-Erfolg und grünem PR 12 integrieren; keine parallelen Teil-PRs mergen. P0–P7 weiterhin nicht vollständig abgenommen.
- Die stündliche Automatisierung bleibt pausiert, um konkurrierende Schreibzugriffe zu verhindern. Kein verlässlicher Zugriff auf ein exaktes Nutzungsbudget; Arbeitsstand ist in GitHub gesichert.

## Ergänzung: vollständige Designabnahme (02.12.2026)

Nutzer hat nochmals ausdrücklich alle Bereiche und Abschnitte sowie eine gleichwertige Modernisierung auf Handy und Tablet verlangt. Der Arbeitsbranch gpt/p1-design-durchgaengig baut auf PR 14 aaffc4c auf; gemeinsames UI-Paket 22619c7. [GPT_DESIGNABNAHME.md](GPT_DESIGNABNAHME.md) listet die vorhandenen UI-Komponenten nach Prüf-/Entwicklungspaket. Navigation nun gleicher dunkler Sport-Look für PC, Tablet und Smartphone, angepasste Raster und aktive Kennzeichnung; gemeinsame Karten, Überschriften, Dialograhmen, Meldungen, Fußleiste; neue Navigations- und Kontrasttests. Noch keine CI-Bestätigung dieses Pakets. PR 14 und Main-Deployment zuerst auswerten, danach diesen Branch koordiniert integrieren. Online-Startseite 0200dab hat 14/14 reale Browserprüfungen in 46850006925 bestanden, API eingerichtet=false, mail=false. Ersteinrichtung und praktische Gesamtprüfung noch offen. Keine administrativen Konten angelegt. 

## Aktualisierung: neuer Repository-Name

Betreiber meldet SFTP_ZIEL_WEB auf saschaurban/tt-turnier-app geändert. Neuer Repository-Name sasurb/tt-turnier-App; keine alte URL-Weiterleitung nötig. PR 20 enthält die aktualisierte Deployment-Sperre anhand Repository-ID und Name. Historische Prüfstände beziehen sich auf die damaligen Adressen. Veröffentlichung erst nach CI; keine Originaldaten verändern.

Aktualisierung der Zieladresse: Betreiber hat `SFTP_ZIEL_WEB` auf `saschaurban/tt-turnier-app` geändert. Öffentliche URL lautet `https://www.saschaurban.de/saschaurban/tt-turnier-app/`. Die Zieladresse ist in Workflow und Zentrale angepasst. Neue CI erforderlich; noch keine Veröffentlichung.

## Veröffentlichungsdiagnose – zusätzliche Verzeichnisebene

PR 21 integriert: main 4088a523, vollständige Tests erfolgreich, Stationen weiterhin separat in PR 22. Deployment 46924698305: Dateien per SFTP hochgeladen, aber gewünschte URL HTTP 404. Betreiber bestätigt die kurze URL /tt-turnier-app/ als erreichbar. Domain-Root ist saschaurban; korrigierter physischer Zielpfad `saschaurban/saschaurban/tt-turnier-app`, bisheriges Secret bleibt als fest zugelassener Übergangswert gültig. PHP-Serververknüpfung vier Ebenen und lokaler Strukturtest vor Upload. Keine Änderung an Original, Domainzuordnung oder alten öffentlichen Ordnern. Erneute Veröffentlichung und HTTP-Prüfung ausstehend.

## Verbindlicher Webpfad 03.12.2026

Betreiber stellt klar: Webspace `saschaurban/tt-turnier-app` ist korrekt, die Domain zeigt intern auf `saschaurban`. Öffentliche URL daher `https://www.saschaurban.de/tt-turnier-app/`, API entsprechend darunter. Das am 02.12.2026 um 19:11 erfolgreiche Deployment 46934756664 unter dem doppelten Pfad (Commit 01485284, HTTP 200) ist durch diese Klarstellung überholt. Strikter Secret-/Uploadpfad wieder `saschaurban/tt-turnier-app`, PHP-Verknüpfung drei Ebenen, lokaler Strukturtest bleibt. Kein automatisches Löschen, keine Domainänderung, kein Zugriff auf Original. Neue CI und erneute Veröffentlichung erforderlich. PR22 bleibt separat und muss vor Integration auf die korrigierte Basis gebracht werden.
