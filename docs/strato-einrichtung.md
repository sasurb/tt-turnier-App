# tt-turnier-App auf Strato

Die neue Zieladresse der tt-turnier-App ist [saschaurban.de/tt-turnier-App/](https://saschaurban.de/tt-turnier-App/) und wird aus [sasurb/tt-turnier-gpt](https://github.com/sasurb/tt-turnier-gpt) veröffentlicht. Das GPT-Paket verwendet die vorhandene MySQL-Datenbank mit dem festen Tabellenpräfix `gpt_`.

## Konfiguration

Die Hauptdomain zeigt auf `saschaurban`. Die Webspace-Konfiguration nutzt PHP ab 8.1 mit `pdo_mysql` und `mbstring`. GitHub Actions prüft PHP 8.1 und 8.3. Prüfe bei einer Störung zuerst die aktive PHP-Umgebung für den GPT-Pfad. Domainweite PHP-Änderungen können beide Anwendungen betreffen.

Die GitHub-Einstellungen gehören ausschließlich zum Repository `sasurb/tt-turnier-gpt` unter **Settings → Secrets and variables → Actions**. Die vorhandenen Werte bleiben hinterlegt, bis eine Diagnose eine konkrete Korrektur erfordert.

| Repository-Secret | Erwarteter Wert |
| --- | --- |
| `SFTP_HOST`, `SFTP_USER`, `SFTP_PASSWORT` | GPT-Veröffentlichungszugang auf Strato |
| `SFTP_ZIEL_WEB` | `saschaurban/tt-turnier-App` |
| `SFTP_ZIEL` | `tt-turnier-gpt-server` außerhalb des Webroots |
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORT` | Server, Datenbankname, Benutzer und Passwort der vorhandenen Strato-Datenbank |
| `SETUP_CODE` | Eigenständiger GPT-Einrichtungscode mit mindestens 12 Zeichen |

Die Variablen `BETREIBER_NAME`, `BETREIBER_ANSCHRIFT`, `BETREIBER_MAIL` und optional `BETREIBER_TELEFON` speisen die Betreiberangaben der App. Der Workflow erzeugt `config.php` für den GPT-Server und setzt `mail` auf ein leeres Array.

## Veröffentlichung und Prüfung

1. Geprüfte Änderungen in GPT-`main` übernehmen oder dort **GPT – Veröffentlichen** manuell auslösen. Der Workflow testet vor dem Upload und prüft Zielpfade sowie Eigentumsmarkierungen.
2. Die [GPT-Startseite](https://saschaurban.de/tt-turnier-App/) und [version.txt](https://saschaurban.de/tt-turnier-App/version.txt) öffnen. `version.txt` enthält die Kurz-SHA des Veröffentlichungscommits.
3. Die [GPT-API](https://saschaurban.de/tt-turnier-App/api/index.php?r=info) öffnen. Erwartet werden HTTP 200, `app: tt-turnier`, `protokoll: 1` und während der Testphase `mail: false`. Die Erstabfrage führt die GPT-Migration bei Bedarf aus.
4. Falls `eingerichtet` den Wert `false` hat, die Ersteinrichtung über die GPT-Startseite mit dem vorhandenen GPT-Einrichtungscode durchführen. Anschließend die erforderlichen Rollen mit eindeutig gekennzeichneten Testkonten und Testturnieren prüfen. Die Konten für die Testphase verwaltet der GPT-Administrator.

Während der Testphase sind E-Mail-gestützte Selbstregistrierung und Passwortwiederherstellung, öffentliche Online-Anmeldung und die Versandfunktionen eingeschränkt. Die automatisierten Tests können diese Abläufe mit dem Test-Mailer prüfen.

## Störung eingrenzen

| Befund | Prüfung |
| --- | --- |
| Zielprüfung oder Eigentumsmarkierung fehlgeschlagen | Beide GPT-Zielpfade und die Markierungen kontrollieren. Die Upload-Schutzprüfung ist verbindlich. |
| SFTP-Authentifizierung fehlgeschlagen | Den GPT-SFTP-Zugang im Strato-Kundenbereich prüfen und ggf. das betroffene GPT-Secret aktualisieren. |
| `version.txt` stimmt, API liefert HTTP 500 | In GitHub Actions den Schritt **GPT-Version überprüfen** öffnen. Eine vorhandene geschützte Diagnose nennt Phase, Fehlertyp und ggf. SQLSTATE und Treibercode. |
| Diagnose meldet `datenbankverbindung` | Strato-Datenbankdetails und GPT-Secrets vergleichen. Das Passwort einer gemeinsam genutzten Datenbank wirkt bei Änderungen auf beide Anwendungen. |
| Diagnose meldet `migration` | Das protokollierte Fehlermerkmal und die `gpt_`-Tabellen prüfen. Eine unterbrochene Migration über den geprüften Anwendungscode fortsetzen. |
| Keine Diagnose verfügbar | Strato-PHP-Fehlerprotokoll zum Zeitpunkt des GPT-Aufrufs prüfen. Relevante PHP-Konfiguration, Treiber und Zugriff auf `tt-turnier-gpt-server/src/bootstrap.php` kontrollieren. |

Konfiguration, Tokens, Einrichtungscode, vollständige PHP-Fehler und personenbezogene Werte bleiben in der geschützten Umgebung. Bei gemeinsamem Webspace und gemeinsamer Datenbank basiert die Trennung auf App-Pfaden, GPT-eigenen Speicher- und Tabellennamen sowie den Workflow-Prüfungen.

## Umstellung des öffentlichen Pfades

`SFTP_ZIEL_WEB` im Repository `sasurb/tt-turnier-gpt` unmittelbar vor der freigegebenen Veröffentlichung auf `saschaurban/tt-turnier-App` ändern (Groß-/Kleinschreibung beachten). Der bisherige Pfad `saschaurban/tt-turnier_gpt` bleibt zunächst erhalten. Der Workflow prüft dessen Eigentumsmarkierung, veröffentlicht ausschließlich im neuen Ziel, prüft Versionsdatei und API und richtet erst danach eine temporäre 307-Weiterleitung des Altpfads ein. Die alte Service-Worker-Registrierung wird beim Update abgemeldet, ohne lokale Turniere oder Caches zu löschen. Alte Test-APKs müssen für die neue API-Adresse aktualisiert werden. Datenbankpräfix `gpt_`, interner Serverordner, Paket-ID und Browser-Speichernamensräume bleiben bestehen. Die Original-App `tt-turnier/` ist kein Ziel. Altbestand nicht löschen, bis die neue Adresse, alte Links, Rollen, Offline-Neustart und Synchronisation tatsächlich geprüft wurden. Falls eine Rückkehr erforderlich ist, vorherige Veröffentlichungskonfiguration, alte öffentliche .htaccess und Service Worker aus dem alten Build wiederherstellen und die private GPT-Serverkonfiguration auf die alte APP_URL zurückstellen.
