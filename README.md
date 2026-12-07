# tt-turnier-App

Eigenständige Weiterentwicklung von [sasurb/tt-turnier](https://github.com/sasurb/tt-turnier), Basis 0.29.1.
Ziel der neuen Veröffentlichung ist https://www.saschaurban.de/tt-turnier-app/.
Die MySQL-Tabellen tragen fest das Präfix `gpt_`. Alle Konten und Turniere starten unabhängig vom Original.
Browser-Speicher und Service-Worker-Cache besitzen einen eigenen Namensraum.
Dies ist eine softwareseitige Isolation, keine separate MySQL-Berechtigung oder Browser-Origin.
Der Upload wird nur für die exakt vorgesehenen GPT-Verzeichnisse freigegeben.
Mailversand ist während der ersten Testphase deaktiviert – ausgenommen der Fragebogen für Interessierte (`#/umfrage`, eigener Mailzugang, siehe docs/strato-einrichtung.md). Die Lizenz und Urheberhinweise bleiben erhalten.


Kostenlose Open-Source-Web-App für Tischtennisturniere auf **Handy und Tablet**: Turniere anlegen,
Spieler auslosen, Ergebnisse eintragen, auf mehreren Geräten gleichzeitig.

**Grundfunktionen seit Etappe 3.** Spielerpool (im Konto oder auf dem Gerät, CSV-Import),
Konkurrenzen mit Leistungsklassen, Setzung nach TTR oder eigener Liste, Auslosung mit Vereinstrennung,
Spielsysteme *Jeder gegen jeden*, *Gruppen + K.-o.* und *K.-o.* (Freilose und Setzplätze nach DTTB-WO),
Tabellen nach DTTB-Wettspielordnung D 7.5 oder ITTF-Regel 3.7.5, Rückzug nach WO D 7.9.
Spieler tragen mit ihrem persönlichen Code (QR-Zettel) ihre Ergebnisse selbst ein; der Gegner kann
bestätigen oder anfechten, die Leitung entscheidet. Helfer-Codes für Schiedsrichter.
Sicherungsmails enthalten die aktuellen Tabellen als Text.

**Etappe 4 – Android-Zentrale:** In Hallen ohne Internet wird das Android-Handy der Leitung zur
Zentrale: eigenes WLAN, Beitritt per QR-Code, alle anderen Geräte (auch iPad) im Browser. Online
vorbereitete Turniere lassen sich auf die Zentrale holen und danach zurückgeben; Sicherungsmails
gehen raus, sobald die Zentrale Internet hat. Anleitung: [docs/zentrale.md](docs/zentrale.md).

**Etappe 7 – Live-Anzeige, Druck, Export:** Vollbild-Anzeige für Beamer und Fernseher (`#/live/<Kennung>`)
mit Tischen, nächsten Spielen, letzten Ergebnissen, Tabellen und Bäumen im Wechsel; neue Aufrufe groß
eingeblendet und auf Wunsch angesagt (nur Gerätestimmen). Spielaufruf mit Automatik (freie Tische
belegen), Pausenschutz und Verlierer als Schiedsrichter. Druckvorlagen (Spielzettel mit QR-Code zur
Ergebniseingabe, Gruppenblätter mit Kreuztabelle, Turnierbaum, Ergebnisliste, Teilnehmerliste,
Aushang, Urkunden) – als PDF über den Druckdialog. CSV-Export für Tabellenkalkulationen.
Datenschutz: Zuschauer bekommen vom Server keine Jahrgänge, kein Geschlecht und keine Namen von
Eintragenden; auf Wunsch nur die Kurzform der Namen.

**Etappe 5–6:** Tische, Spielaufruf, Schiedsrichter, Doppel/Mixed, Trostrunde, Doppel-K.-o.,
*Schweizer System*, *Kaiserturnier*, Vorgabeturnier.

**Etappe 8 – laufendes Turnier im Griff:** Jede Änderung der Leitung lässt sich rückgängig machen
(Hinweis nach dem Speichern oder später im Protokoll; nichts wird gelöscht). Nachmelden nach dem Start
(Gruppe, Freilos im K.-o., nächste Runde), Auslosung tauschen, solange die Betroffenen nicht gespielt
haben, Konkurrenzen zusammenlegen. Zeitplan mit geschätzter Dauer und voraussichtlichem Ende (lernt
die Satzdauer aus den gespielten Spielen, rechnet Folgerunden mit ein), Spiele vorplanen und per Ziehen
auf Tische legen. Neue Spielsysteme: *Cup-System* (wie die Turnierserien mit MKTT), beschleunigtes
Schweizer System, feste Satzzahl mit Unentschieden. Lasttest: 128 Spieler, rund 770 Einträge, Neuberechnung ca. 11 ms.

**0.16 – Startassistent und Platzierungsgruppen:** Ein Assistent führt beim Anlegen durch alles Wesentliche
(Konkurrenzarten, Spielsysteme, Leistungsklassen, Kasse, Sichtbarkeit, Zugänge); unter „Einstellungen“ lassen sich
Arten und Systeme später ändern – mit Vorschau, was mit bestehenden Konkurrenzen und Teilnehmern passiert. Neuer Modus
*Gruppen + Platzierungsgruppen* (Vorrunde, dann die Gleichplatzierten neu jeder gegen jeden, vollständige
Gesamtplatzierung), eigene Gewinnsätze bzw. eigenes Mannschafts-Spielsystem für die zweite Stufe, Braunschweiger
System, Zweier-System, Begegnungen an zwei Tischen, Rückzug zurücknehmen.

- Webanwendung: https://www.saschaurban.de/tt-turnier-app/
- Eigene Installation: [docs/strato-einrichtung.md](docs/strato-einrichtung.md) (funktioniert auf jedem PHP-Webspace)

## Betriebsarten

| Betriebsart | Wofür | Technik |
|---|---|---|
| **Online** | mehrere Geräte, Internet vorhanden | PHP 8.1+ und MySQL/MariaDB auf einem Webspace |
| **Zentrale** | Halle ohne Internet | Android-App der Leitung als lokaler Server mit eigenem WLAN (GPT-Builds: [Actions](https://github.com/sasurb/tt-turnier-App/actions), signiertes Release erst nach Freigabe) |
| **Einzelgerät** | ein Gerät, kein Server | nur der Browser (IndexedDB) |

## Aufbau

```
app/          Svelte + TypeScript (Vite): Oberfläche und Turnier-Engine
  src/lib/engine/   Ereignisspeicher, Abgleich, Zustandsberechnung, Auslosung, Wertung, K.-o.
                    (ohne Oberfläche, mit Vitest getestet: turnierlogik.test.ts)
  src/lib/ui/       Seiten und Bausteine
  src/lib/texte.ts  alle Texte der Oberfläche
  src/lib/daten/    TTVSH-Vereinsliste (ttvsh-vereine.json, jährlich aktualisieren: docs/vereinsliste.md)
server-php/   schlanker Ereignis-Server (PHP 8.1+, PDO MySQL/SQLite)
zentrale/     Android-Zentrale
  kern/             derselbe Server in reinem Java (ohne Bibliotheken), mit JDK getestet: ./pruefen.sh
  android/          Android-Hülle: WebView, Vordergrunddienst, Hotspot (Gradle, gebaut in GitHub Actions)
shared/       Schnittstellen-Vertrag (protokoll.ts), gilt für alle Server
docs/         Schnittstelle, Strato-Einrichtung, Zentrale, Vereinsliste
e2e/          Oberflächentests mit Playwright (Handy, Tablet, PC) gegen den echten PHP-Server
scripts/      Paket für den Webspace bauen
```

Grundprinzip: Jede Änderung ist ein **Ereignis**. Geräte speichern Ereignisse sofort lokal und
gleichen sie mit dem Server ab; der Server vergibt nur die Reihenfolge und prüft Zugänge.
Details: [docs/schnittstelle.md](docs/schnittstelle.md).

## Entwicklung

Voraussetzungen: Node.js 22, PHP 8.1+ mit `pdo_sqlite`.

```bash
# App
cd app
npm install
npm run dev          # http://localhost:5173
npm test             # Engine-Tests
npm run check        # Typprüfung

# Server lokal (zweites Terminal, im Repo-Hauptordner)
cp server-php/config.example.php server-php/config.php
#   in config.php die SQLite-Zeile aktivieren
php -S localhost:8080 -t server-php/public
php server-php/tests/ApiTest.php      # Server-Tests
#   für Mails ohne Versand in config.php: 'mail' => ['datei' => __DIR__ . '/mails'], 'app_url' => 'http://localhost:5173/'

# Oberflächentests (startet App + PHP-Server selbst, Screenshots in e2e/bilder/)
cd e2e && npm install && npx playwright install chromium && npx playwright test
```

Der Vite-Entwicklungsserver leitet `/api` an `localhost:8080` weiter.

Bei jedem Push laufen in GitHub Actions: Typprüfung, Engine-Tests, Server-Tests (SQLite und MySQL,
PHP 8.1 und 8.3), ein Abgleichtest zweier Geräte gegen einen echten Server und die Oberflächentests
auf Handy, Tablet und PC (Screenshots als Artefakt des Laufs).
Pushes auf `main` werden danach automatisch auf den Webspace und auf GitHub Pages veröffentlicht.

## Lizenz

Ab Fassung 0.17: [GNU Affero General Public License 3.0](LICENSE) (AGPL-3.0-only) mit einem Zusatz nach
§ 7 b: Der Urheberhinweis auf Sascha Urban im Fuß der Oberfläche und auf der Seite „Über diese App“ muss in
veränderten Fassungen erhalten bleiben. Wer eine veränderte Fassung über ein Netzwerk anbietet, muss den
Nutzern ihren Quellcode zugänglich machen (§ 13 AGPL) – die Seite „Über diese App“ verlinkt dafür auf das
Repository; bei einem eigenen Fork den Link anpassen.

Fassungen bis einschließlich 0.16 wurden unter der MIT-Lizenz veröffentlicht und bleiben unter MIT.

### Selbst betreiben

Vereine, die die App selbst betreiben, tragen ihre eigenen Angaben für Impressum, Datenschutzhinweis und
Nutzungsbedingungen über die GitHub-Variablen `BETREIBER_NAME`, `BETREIBER_ANSCHRIFT`, `BETREIBER_MAIL`
(optional `BETREIBER_TELEFON`) ein und prüfen die Texte in `app/src/lib/rechtliches.ts`.

## GPT-Offline-Downloads

Android und Windows: [Entwicklungsauftrag und Prüfstand](docs/GPT_OFFLINE_STATIONEN.md). Keine APK aus dem Original-Repository für die GPT-Version verwenden. Der Windows-Paketworkflow erzeugt ein ZIP mit eingebetteter Java-Laufzeit und Web-App als CI-Artefakt, erst nach realer LAN-Prüfung freigeben.
