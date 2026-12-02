# Änderungen der GPT-Version

## 0.29.1-gpt.1 · Strato und responsive Startseite

- `195baea` enthält den getrennten GPT-Webspace-Deploy und die GPT-Namensräume. Die bereitgestellte Startseite und `version.txt` waren erreichbar. Der API-Check endete mit HTTP 500.
- `0de9d5c` übernimmt PR Nr. 2 mit eigenständiger Startseite, responsiven Einstiegskarten, GPT-Kennzeichnung und geschützter Diagnose für die Strato-API. App, PHP 8.1/8.3 (MySQL und SQLite), Browser-Oberfläche, Zwei-Geräte-Abgleich und Zentrale waren in der PR-CI grün. Lokal bestanden 333 App-Tests, Typprüfung und Produktionsbuild.

## In Prüfung · Wiederaufnahme der GPT-Erstmigration

- Eine unterbrochene Erstmigration kann Tabellen und Indizes wiederverwenden. Gleichzeitige Migrationen werden serialisiert. Der SQL-Fehler beim Lesen der Schema-Version bleibt bei Verbindungs- oder Berechtigungsproblemen sichtbar.
- Beide MySQL-Sperren für die Anfragenbegrenzung verwenden einen GPT-eigenen Namen. Ein Regressionstest prüft die Wiederaufnahme einschließlich Erhalt vorhandener GPT-Daten unter SQLite und MySQL.

## In Prüfung · Geschützte MySQL-Diagnose

- Bei MySQL-Code `2002` unterscheidet der geschützte Health-Check zwischen Hostnamen-Auflösung, fehlendem Socket, abgelehnter Verbindung und Zeitüberschreitung. Die Antwort verwendet feste Kategorien. Der öffentliche Fehlertext bleibt allgemein.
