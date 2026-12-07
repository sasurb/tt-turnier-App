# tt-turnier-App auf Strato

Die neue Zieladresse der tt-turnier-App ist [www.saschaurban.de/tt-turnier-app/](https://www.saschaurban.de/tt-turnier-app/) und wird aus [sasurb/tt-turnier-App](https://github.com/sasurb/tt-turnier-App) veröffentlicht. Das GPT-Paket verwendet die vorhandene MySQL-Datenbank mit dem festen Tabellenpräfix `gpt_`.

## Konfiguration

Die Hauptdomain zeigt auf `saschaurban`. Die Webspace-Konfiguration nutzt PHP ab 8.1 mit `pdo_mysql` und `mbstring`. GitHub Actions prüft PHP 8.1 und 8.3. Prüfe bei einer Störung zuerst die aktive PHP-Umgebung für den GPT-Pfad. Domainweite PHP-Änderungen können beide Anwendungen betreffen.

Die GitHub-Einstellungen gehören ausschließlich zum Repository `sasurb/tt-turnier-App` unter **Settings → Secrets and variables → Actions**. Die vorhandenen Werte bleiben hinterlegt, bis eine Diagnose eine konkrete Korrektur erfordert.

| Repository-Secret | Erwarteter Wert |
| --- | --- |
| `SFTP_HOST`, `SFTP_USER`, `SFTP_PASSWORT` | GPT-Veröffentlichungszugang auf Strato |
| `SFTP_ZIEL_WEB` | `saschaurban/tt-turnier-app` |
| `SFTP_ZIEL` | `tt-turnier-gpt-server` außerhalb des Webroots |
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORT` | Server, Datenbankname, Benutzer und Passwort der vorhandenen Strato-Datenbank |
| `SETUP_CODE` | Eigenständiger GPT-Einrichtungscode mit mindestens 12 Zeichen |

Die Variablen `BETREIBER_NAME`, `BETREIBER_ANSCHRIFT`, `BETREIBER_MAIL` und optional `BETREIBER_TELEFON` speisen die Betreiberangaben der App. Der Workflow erzeugt `config.php` für den GPT-Server und setzt `mail` auf ein leeres Array.

### Mailversand für den Fragebogen

Der Fragebogen (`#/umfrage`) braucht einen eigenen Mailzugang, damit du bei jeder Antwort benachrichtigt wirst und Interessierte ihre Adresse bestätigen können. Die übrige App bleibt ohne Mailversand (`mail` bleibt leer). Der Workflow schreibt dafür einen eigenen Block `umfrage_mail` in `config.php`.

| Repository-Secret / Variable | Erwarteter Wert |
| --- | --- |
| `SMTP_HOST` (Secret) | `smtp.strato.de` |
| `SMTP_PORT` (Secret, optional) | `465` (SSL, Standard) oder `587` (STARTTLS) |
| `SMTP_USER` (Secret) | vollständige Adresse eines Strato-Postfachs; gleichzeitig Absender |
| `SMTP_PASSWORT` (Secret) | Passwort dieses Postfachs |
| `UMFRAGE_ADMIN_MAIL` (Variable, optional) | Empfänger der Benachrichtigungen; ohne Angabe die Adresse des Administratorkontos |

Ohne diese Secrets läuft der Fragebogen trotzdem: Antworten werden gespeichert, aber es gibt keine Benachrichtigungen und das Kontaktformular ist ausgeblendet. `GET info` meldet dann `umfrage.kontakt: false`.

## Veröffentlichung und Prüfung

1. Geprüfte Änderungen in GPT-`main` übernehmen oder dort **GPT – Veröffentlichen** manuell auslösen. Der Workflow testet vor dem Upload und prüft Zielpfade sowie Eigentumsmarkierungen.
2. Die [GPT-Startseite](https://www.saschaurban.de/tt-turnier-app/) und [version.txt](https://www.saschaurban.de/tt-turnier-app/version.txt) öffnen. `version.txt` enthält die Kurz-SHA des Veröffentlichungscommits.
3. Die [GPT-API](https://www.saschaurban.de/tt-turnier-app/api/index.php?r=info) öffnen. Erwartet werden HTTP 200, `app: tt-turnier`, `protokoll: 1` und während der Testphase `mail: false`. Die Erstabfrage führt die GPT-Migration bei Bedarf aus.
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

## Verbindliche Pfadzuordnung (03.12.2026)

Die Domain zeigt intern auf das Verzeichnis `saschaurban`. Der Betreiber hat ausdrücklich bestätigt, dass die App physisch in `saschaurban/tt-turnier-app` liegen soll. Öffentliche Adresse: `https://www.saschaurban.de/tt-turnier-app/`. Das Secret muss genau dem physischen Ziel entsprechen. Die PHP-Verknüpfung steigt aus api/server.php drei Ebenen zum privaten Serverordner auf; der Strukturtest prüft dies vor Upload.

Das vorherige Deployment 46934756664 in das verschachtelte Verzeichnis war technisch erfolgreich, entspricht aber nicht mehr der gewünschten Zuordnung. Beide älteren GPT-Webordner bleiben bis zur Bestätigung des korrigierten Deployments unverändert. Kein Eingriff in die Domainumleitung, Original-App, Originaldaten oder Datenbankpräfix. Keine automatische Löschung. Nach erfolgreicher Versions- und API-Prüfung kann der Betreiber die überholten GPT-Webordner gezielt entfernen, nicht das aktuelle Ziel.
