# Schnittstelle (Protokoll 1)

Verbindlich für beide Server: den PHP-Server (`server-php/`) und die Android-Zentrale (`zentrale/kern/`).
Die Typen stehen in [`shared/protokoll.ts`](../shared/protokoll.ts).

## Grundsätze

- **Ereignisse statt Zustände.** Die App speichert jede Änderung als Ereignis („Ergebnis eingetragen“).
  Der Server versteht den Inhalt nicht, er ordnet und verteilt nur. Turnierlogik läuft auf den Geräten.
- **Laufnummer (`seq`).** Der Server vergibt sie beim Speichern: streng steigend je Turnier, nicht lückenlos.
  Geräte holen „alles ab Laufnummer N“ ab. Laufnummern werden in der Reihenfolge ihrer Vergabe sichtbar
  (MySQL: Zeilensperre je Turnier beim Schreiben).
- **Doppelsendungen sind harmlos.** Jedes Ereignis trägt eine vom Gerät erzeugte UUID. Wird es erneut
  gesendet (z. B. nach Verbindungsabbruch), antwortet der Server mit der bereits vergebenen Laufnummer.
- **Autor setzt der Server** anhand der Anmeldung (Rolle und Name), nie das Gerät.
- **Offline zuerst.** Geräte speichern Einträge sofort lokal (IndexedDB) und senden sie, sobald eine Verbindung besteht.

## Aufruf

```
<basis>/index.php?r=<route>[&weitere=parameter]
```

- Rumpf bei POST: JSON-Objekt.
- Anmeldung: Kopfzeile `X-TT-Token: <token>` (alternativ `Authorization: Bearer <token>`).
- Fehler: HTTP-Status ≥ 400 und `{ "fehler": "<code>", "meldung": "<Text für Menschen>" }`.
  Codes: `ungueltig` 400, `nicht_angemeldet` / `falsche_zugangsdaten` 401, `gesperrt` / `keine_berechtigung` 403,
  `nicht_gefunden` 404, `konflikt` 409, `zu_viele_versuche` 429, `serverfehler` 500, `nicht_eingerichtet` 503.

## Routen

| Methode | Route | Zugang | Zweck |
|---|---|---|---|
| GET | `info` | offen | App-Kennung, Protokoll, Version, `eingerichtet`, `registrierung`, `mail`, `codes` (ab 0.4) |
| POST | `setup` | Einrichtungscode | Administrator anlegen (nur solange keiner existiert) |
| POST | `login` | offen | `{email, passwort}` → `{token, konto}` |
| POST | `logout` | Token | Token ungültig machen |
| GET | `ich` | Token | Rolle, Name, ggf. Konto bzw. `spieler` (Spieler-ID) |
| POST | `passwort.aendern` | Konto | `{alt, neu}`; beendet andere Sitzungen |
| GET | `registrieraufgabe` | offen | `{aufgabe, bits}` mit an IP-Adresse und Schwierigkeit gebundener Signatur, 10 Minuten gültig |
| POST | `registrierlink` | offen | `{email, aufgabe, nonce, einladung?, website?}` → `{ok}`; sendet einen 24 Stunden gültigen Bestätigungslink |
| POST | `registrieren` | Bestätigungslink | `{name, email, passwort, nachweis, volljaehrig, bedingungen, einladung?, verein?, sparte?, website?}` → `{token, konto}`; `nachweis` ist Pflicht, `website` ist ein Fangfeld und muss leer sein |
| POST | `passwort.vergessen` | offen | `{email}` → immer `{ok}`; bei bekanntem Konto Mail mit Link `…#/zuruecksetzen/<schlüssel>` |
| POST | `passwort.zuruecksetzen` | Schlüssel | `{schluessel, neu}` → `{token, konto}`; Link gilt 1 Stunde, einmalig; beendet alle Sitzungen |
| POST | `konto.loeschen` | Konto | `{passwort}`; löscht Konto, Turniere, Ereignisse, Sitzungen (nicht Admin) |
| POST | `rueckmeldung` | offen | `{art, text, name?, email?, website}` → Mail an den Betreiber; ohne Anmeldung sind `name`/`email` Pflicht |
| GET | `konten` | Admin | alle Konten mit letzter Anmeldung und Turnierzahl |
| POST | `konto.anlegen` | Admin | Turnierleitungs-Konto anlegen `{name, email, passwort}` (Rolle technisch `veranstalter`) |
| POST | `konto.sperren` | Admin | `{id, gesperrt}`; Sperre beendet alle Sitzungen des Kontos |
| POST | `konto.anmeldung` | Admin | `{id, anmeldung: auto\|frei\|gesperrt}` – Online-Anmeldung für das Konto (ab 0.12) |
| GET | `turniere` | Konto | eigene Turniere; Admin mit `&alle=1` alle |
| POST | `turnier.anlegen` | Konto | `{name, datum, sicherungAn?}` → `{turnier, token, leitung}`; `turnier.id` ist die 8-stellige Turnierkennung, `leitung` die erste Leitungskennung (auf den Kontonamen) |
| GET | `turnier&id=…` | offen | Name, Datum, Turnierleitung (`veranstalter`); mit Token zusätzlich `rechte` (`leitung`/`helfer`/`spieler`/null) und `spieler` |
| POST | `turnier.zugang` | offen | `{turnier, code}` → `{token, rolle, name, spieler?, helfer?}`. `code` ist eine Leitungs-, Helfer- oder Spielerkennung (6 Ziffern); der Name steht an der Kennung |
| POST | `code.aendern` | aktuelle persönliche Kennung | `{turnier, alt, neu}` → neue persönliche Sitzung wie `turnier.zugang`; alte Kennung und Sitzungen werden ungültig, höchstens drei Versuche in 24 Stunden je aktueller Kennung, alle Ablehnungen mit neutralem Text |
| GET | `codes&turnier=…` | Leitung | `{codes: [{rolle, bezug, name, code, gesperrt, helfer?}]}` – Rollen `leitung`, `helfer`, `spieler` |
| POST | `codes.anlegen` | Leitung | `{turnier, eintraege: [{rolle, bezug, name}]}` – fehlende Kennungen erzeugen, Namen nachziehen; vorhandene bleiben |
| POST | `code.neu` | Leitung | `{turnier, rolle, bezug}` → neue Kennung; Anmeldungen mit der alten enden |
| POST | `code.sperren` | Leitung | `{turnier, rolle, bezug, gesperrt}`; Sperre beendet Anmeldungen. Die letzte gültige Leitungskennung lässt sich nicht sperren |
| POST | `code.entfernen` | Leitung | `{turnier, rolle, bezug}` (z. B. Helfer streichen; die letzte Leitungskennung bleibt) |
| POST | `code.helfer` | Leitung | `{turnier, bezug, helfer}` – Spielerkennung zusätzlich mit Helferrecht (eine Kennung, beide Rechte) |
| POST | `turnier.loeschen` | Eigentümer-Konto/Admin | `{turnier, passwort}` – löscht Turnier, Ereignisse, Kennungen, Sitzungen endgültig (DSGVO-Speicherbegrenzung) |
| GET | `konto.einstellungen` | Konto | `{klassen}` – Begriffe für Leistungsklassen |
| POST | `konto.einstellungen` | Konto | `{klassen?}` (max. 40 Begriffe) |
| GET | `pool` | Konto | Spielerpool des eigenen Kontos |
| POST | `pool.speichern` | Konto | `{spieler: [...]}` (max. 500 je Aufruf, 3000 je Konto) – anlegen/ändern je `id` |
| POST | `pool.loeschen` | Konto | `{ids: [...]}` |
| POST | `turnier.uebersicht` | Leitung | `{turnier, text}` (max. 60 000 Zeichen) – lesbarer Stand, den die App erzeugt; steht in der Sicherungsmail |
| GET | `turnier.einstellungen&id=…` | Leitung | `{sicherungAn, sicherungTakt, letzteSicherung, mail}` |
| POST | `turnier.einstellungen` | Leitung | `{turnier, sicherungAn?, sicherungTakt?}` – nur übergebene Felder |
| POST | `turnier.sichern` | Leitung | `{turnier}` → Sicherung sofort an alle Empfänger |
| GET | `events&turnier=…&ab=N` | offen (Token optional) | bis zu 200 Ereignisse mit `seq > N`, `mehr` wenn weitere vorliegen; `sicht` (ab 0.9, siehe „Datenschutz beim Abholen“) |
| POST | `events&turnier=…` | Schreibrecht | `{ereignisse: [...]}` (max. 200) → `{angenommen: [{id, seq}], hoechsteSeq}` |

**Leitung** (Einstellungen, Sicherung) bedeutet: Token mit Rolle `leitung` für dieses Turnier, das
Eigentümer-Konto oder der Administrator.

**Schreibrecht für ein Turnier** haben Tokens mit Rolle `leitung`, `helfer` oder `spieler` für dieses
Turnier sowie das Konto (Turnierleitung), dem das Turnier gehört. Ab Server 0.4 dürfen Spieler nur
`spiel.ergebnis`, `spiel.bestaetigt` und `spiel.angefochten` senden, Helfer `spiel.ergebnis`,
`spiel.aufgerufen` und `spiel.aufruf_zurueck` (ab 0.7); Spieler mit Helferrecht beide Listen
(`ARTEN_SPIELER`/`ARTEN_HELFER` in `shared/protokoll.ts`); alles andere lehnt der Server mit 403 ab.
`tisch.gesperrt` und `paar.gemeldet` darf nur die Leitung senden.
Bei Spielern setzt der Server `autor.spieler` (Spieler-ID aus dem Code). Ob ein Spieler zu einem Spiel
gehört, prüft die Turnier-Logik auf den Geräten – der Server kennt keine Spiele.

## Ereignis

```json
{
  "id": "6f1c…-UUID",
  "art": "test.notiz",
  "daten": { "text": "Tisch 3 frei" },
  "zeit": "2026-11-13T09:24:49.123Z",
  "geraet": "g-1b2c…",
  "seq": 17,
  "empfangen": "2026-11-13T09:24:50Z",
  "autor": { "rolle": "leitung", "name": "Helferin Jana" }
}
```

Grenzen: `id` 8–64 Zeichen `[A-Za-z0-9-]`, `art` `[a-z][a-z0-9_.]{1,63}`, `daten` ein JSON-Objekt bis 16 KB.
Unbekannte Arten werden von Geräten übersprungen (Vorwärtskompatibilität).

Arten: siehe `ART` in `shared/protokoll.ts`. Turnier: `turnier.angelegt`, `turnier.umbenannt`,
`turnier.daten`, `turnier.abgeschlossen`, `turnier.wiedereroeffnet`, `turnier.wiederhergestellt`.
Spieler: `spieler.angelegt|geaendert|entfernt`. Konkurrenzen: `konkurrenz.angelegt|geaendert|entfernt`,
`teilnehmer.gemeldet|abgemeldet`, `paar.gemeldet` (Doppel/Mixed, ab 0.7), `konkurrenz.setzliste`, `auslosung.gesetzt`, `phase.gestartet`,
`phase.zurueckgenommen`, `gruppe.los`. Spiele: `spiel.ergebnis`, `spiel.bestaetigt`, `spiel.angefochten`,
`spiel.entschieden`, `spiel.zurueckgesetzt`, `spiel.aufgerufen` (`{konkurrenz, spiel, tisch, schiri?}`,
`schiri` = `{spieler}` oder `{name}`, höchstens 80 Zeichen), `spiel.aufruf_zurueck`. Tische: `tisch.gesperrt`
(`{tisch, gesperrt}`). K.-o.-Varianten (Trostrunde, Doppel-K.-o., zweites Endspiel) und Doppel/Mixed
stehen in den Konkurrenz-Einstellungen (`art`, `trostrunde`, `finaleWiederholung`, Modus `doppel_ko`). Ab 0.8: Modi `schweizer` und `kaiser` (eine Startliste als einzige „Gruppe“ in `auslosung.gesetzt`, Runden entstehen in der Engine aus den Ergebnissen; Spiel-IDs `sw-<runde>-<nr>` bzw. `ks-<runde>-<nr>`), `runden` (1–30, null = automatisch), Vorgabe `vorgabe` (TTR-Punkte je Vorgabepunkt, 10–500, null = aus) und `vorgabeMax` (1–10), `bestOf` 1 erlaubt. Ab 0.10: Modus `cup` (Cup-System wie MKTT, Spiel-IDs `cp-<runde>-<nr>`), `festeSaetze` (2/4, Schweizer/Cup: Unentschieden möglich), `beschleunigt` (Schweizer), `beginn` je Konkurrenz („HH:MM“); `turnier.daten` mit `beginn` und `satzMinuten` (2–15, null = lernen) für den Zeitplan; `spiel.geplant` (`{konkurrenz, spiel, tisch, zeit}`, nur Leitung); `auslosung.geaendert` (Auslosung im laufenden Turnier ändern, nur Leitung); `eintrag.zurueckgenommen` (`{ereignisse: [IDs], zurueck}` – Rückgängig/Wiederherstellen, nur Leitung; die genannten früheren Einträge zählen nicht mehr bzw. wieder, gelöscht wird nichts). Nachmeldung nach dem Start: `teilnehmer.gemeldet`/`paar.gemeldet` mit `gruppe` (Gruppenphase) oder `platz` (Freilos im K.-o.-Plan); in Schweizer/Cup/Kaiser ohne Zusatz. Alle neuen Arten tragen nur IDs, Zahlen und Uhrzeiten – keine personenbezogenen Daten. Der Server wertet nur `turnier.abgeschlossen` aus (letzte Sicherung).

Die Auslosung wird mit ihrem Ergebnis gespeichert (nicht nur mit dem Zufallswert), damit spätere
App-Versionen mit geänderten Verfahren alte Turniere unverändert anzeigen.

## Turnierkennung und persönliche Kennungen (ab Version 12 des Datenbankschemas)

**Turnierkennung:** `turnier.id` ist die unabhängig von der Anmeldung geltende öffentliche Kennung (acht gut unterscheidbare Zeichen oder 4–12 Zeichen als Wunschkennung).

**Persönliche Kennung:** Jede Leitungsperson, jeder Helfer und jeder Spieler hat innerhalb eines Turniers eine eigene, genau sechsstellige numerische Kennung einschließlich möglicher führender Nullen. Die Felder heißen aus Gründen der Protokollkompatibilität weiterhin `code`/`codes`; in der Oberfläche heißen sie Kennung/Kennungen. Sechs gleiche Ziffern, zwei- oder dreistellige Wiederholblöcke (z. B. `121212`, `123123`) oder vollständig auf-/absteigende Folgen sind nicht zulässig. Die Kennungen werden kryptographisch zufällig und pro Turnier eindeutig vergeben. Die Leitung kann sie einzeln sperren oder erneuern; sie stehen nicht in den öffentlichen Ereignissen. Die erste Leitungskennung entsteht beim Anlegen eines Turniers auf den Kontonamen.

- Persönlicher Link: `…/#/c/<turnier>/<pin>`; Zugang durch `POST turnier.zugang {turnier, code}`. Persönliche Links verwenden genau sechs Ziffern am Stück.
- Rate-Limit bei falschen Kennungen: Verzögerung ab dem zweiten Fehlversuch je Anschluss/Turnier (bis 1 Sekunde), 429 für falsche Kennungen ab sechs Fehlversuchen. Ab 20 Fehlversuchen je Anschluss und Turnier in 15 Minuten wird auch eine richtige Kennung abgewiesen (gleiche 429-Antwort). Bei mehr als 30 Fehlversuchen je Turnier gilt das für jeden Anschluss mit mindestens einem eigenen Fehlversuch; Anschlüsse ohne Fehlversuch (z. B. das Hallen-WLAN im Normalbetrieb) kommen mit richtiger Kennung weiter durch. Gesperrte Aufrufe zählen nicht mit.
- **Bestandsmigration:** Beim Upgrade des PHP-Datenbankschemas auf Version 13 werden bisherige vier- und achtstellige persönliche Codes transaktional auf sechsstellige Kennungen erneuert; vorhandene persönliche Sitzungen und Stationssitzungen enden, Kontoanmeldungen bleiben. Die Leitung muss neue Kennungen und QR-Zettel aushändigen; Turnierkennungen, Spieler und Ergebnisse bleiben unverändert. Die Java-Zentrale führt bei ihrem Start eine entsprechende persistente, idempotente Umstellung durch.
- **Kennungs-Format:** Anzeige und E-Mail verwenden zwei Dreierblöcke. Der Abgleich mit der Zentrale verwendet die von `info.pinLaenge` gemeldete Version. Die gemeinsame Eingabekomponente bietet Ziffern 0–9, Rücktaste und PC-Tastatur.
- **Selbständerung (ab 0.35):** `POST code.aendern` nimmt ohne Sitzungstoken die aktuelle und neue Kennung entgegen. Nach Erfolg ist nur die neue Kennung gültig; bisherige persönliche Sitzungen enden und die Antwort enthält eine neue Sitzung. Höchstens drei Versuche in 24 Stunden je eingegebener aktueller Kennung. Ungültige Muster, falsche oder gesperrte aktuelle Kennung, bereits vergebene oder zurückgehaltene neue Kennung und das Ratenlimit verwenden denselben neutralen Text „Diese Kennung ist nicht möglich, bitte eine andere wählen“. Alte Kennungen werden 180 Tage zurückgehalten: PHP speichert dafür eine von Turnier und Kennung abgeleitete Hash-ID in `gpt_kennungen_gesperrt`, der Kern einen SHA-256-Prüfwert unter `kopf.kennungenGesperrt`; keine Klartext-Altsperrliste. Zufallsvergabe, `code.neu`, `code.entfernen` und Selbständerung berücksichtigen diese Sperren. `codes` und `codes.gruppe` bleiben unverändert. Das Datenbankschema bleibt 15.

## Veröffentlichung und Leistungsklassen (App-Ereignisse)

- `turnier.daten` kann `veroeffentlichung: {tabellen, ko}` tragen (Standard beides `true`) und mit
  `alleKonkurrenzen: true` abweichende Einstellungen der Konkurrenzen aufheben. Je Konkurrenz steht in
  `einst.veroeffentlichung` `null` (wie Turnier) oder ein eigenes Paar. Verdeckt wird nur die Anzeige für
  Zuschauer, Spieler und Helfer; die Ereignisse selbst bleiben lesbar.
- `einst.klassenTrennung`: `keine` | `klasse` | `ttr` (mit `einst.ttrGrenzen`): Gruppen werden je
  Leistungsklasse getrennt ausgelost, die Endrunde ist gemischt. Getrennte Konkurrenzen je Klasse legt die
  App mit dem Assistenten an (normale `konkurrenz.angelegt`-Ereignisse mit passender Zulassung).

## Datenschutz beim Abholen (ab 0.9)

`GET events` liefert je nach Anmeldung eine von vier Sichten (`sicht` in der Antwort):

- `voll`: Leitung, Eigentümer, Admin, Helfer und Spieler mit Helfer-Recht
- `spieler`: Spielerkennung – ohne `jahrgang`, `geschlecht`, `pool` (Datenminimierung)
- `zuschauer`: ohne Token, mit ungültigem Token oder ohne Rechte im Turnier, gefiltert wie folgt:
- `spieler.angelegt` / `spieler.geaendert`: ohne `jahrgang`, `geschlecht`, `pool`
- `spiel.aufgerufen`: `schiri` nur noch als `{spieler}`; frei eingetippte Namen fallen weg
- `autor.name` ist leer (Rolle, `spieler`, `helfer` bleiben – die App braucht sie für die Rechteprüfung)

Ab 0.24 gilt für `zuschauer` und `kurz` ein Zeitfenster (Feld `fenster` in der Antwort): `vor` (noch kein
`phase.gestartet` der Leitung) und `nach` (mehr als 7 Tage nach dem letzten `turnier.abgeschlossen` ohne spätere
Wiedereröffnung bzw. nach dem End-/Turniertag, 23:59 Uhr) liefern nur `turnier.angelegt`, `turnier.umbenannt`,
`turnier.daten`, `turnier.abgeschlossen` und `turnier.wiedereroeffnet`; dazu enthält die Filter-Kennung
`fenster:vor` bzw. `fenster:nach`, damit Geräte beim Wechsel alles neu abholen. `offen` liefert wie bisher.
PHP-Server und Zentrale rechnen gleich (`Api::zuschauerFenster`, `Zentrale.zuschauerFenster`, App: `engine/zuschauer.ts`).

Steht im letzten `turnier.daten` der Leitung `namen: "kurz"`, ist die Sicht `kurz`: zusätzlich wird der
Nachname zu „M.“ gekürzt. `namen: "voll"` (Standard) hebt das auf. Der Filter lässt alle Ereignisse
gültig – die Berechnung auf dem Gerät kommt mit fehlenden Feldern aus. Ändert sich die Sicht eines
Geräts (Anmeldung, Abmeldung, Umstellung), verwirft es die bestätigten Ereignisse und holt alles neu ab;
noch nicht gesendete Einträge bleiben. Sendet ein Gerät ein Token und bekommt trotzdem nur die
Zuschauer-Sicht (Kennung gesperrt, Konto ohne Rechte), übernimmt es nichts und meldet „nicht angemeldet“;
die Oberfläche nimmt die Anmeldung zurück. Die Berechnung (zustand.ts) benutzt keine gefilterten Felder,
damit alle Sichten denselben Stand ergeben (Test „gleicher Stand aus voller und gefilterter Sicht“).
Die Zentrale holt bei der Übernahme mit dem Konto-Token ab und bricht ab, wenn die Sicht nicht `voll` ist.

Weitere App-Felder in `turnier.daten` (nur Leitung): `pause` (Mindestpause in Minuten, 0–60, für den
Pausenschutz beim Spielaufruf).

## Sicherung per Mail

- `sicherungTakt` in Minuten: `0` aus, `15`, `30` (Standard), `60`, `-1` nur beim Abschluss.
- Kein Cronjob: Bei jedem `GET/POST events` eines Turniers prüft der Server, ob eine Sicherung fällig ist –
  also solange das Turnier auf mindestens einem Gerät geöffnet ist. Gesendet wird nur bei Änderungen seit
  der letzten Sicherung (`sicherung_seq`). Ein bedingtes UPDATE sorgt dafür, dass bei vielen gleichzeitigen
  Abrufen nur einer sendet.
- `turnier.abgeschlossen` löst sofort eine Sicherung aus (außer bei Takt `0`).
- Anhang: Sicherungsdatei nach `Sicherung` in `shared/protokoll.ts` – dasselbe Format, das die App zum
  Herunterladen erzeugt. Wiederherstellen legt immer ein neues Turnier an.

## Konten und Wartung

- Selbst-Registrierung ist offen. Schutz: Fangfeld, höchstens 5 neue Konten je IP und Stunde.
- Mails (reiner Text, `Reply-To` an den Betreiber): Willkommen, Info an den Betreiber bei jedem neuen Konto,
  Passwort zurücksetzen, Sicherungen, Erinnerung vor der Löschung.
- Einmal täglich (beim ersten Aufruf nach 24 h): abgelaufene Sitzungen/Links und IP-Einträge älter als
  24 h löschen; Konten ohne Nutzung seit 335 Tagen bekommen eine Erinnerung, nach 365 Tagen (und frühestens
  30 Tage nach der Erinnerung) werden sie samt Turnieren gelöscht. Der Administrator ist ausgenommen.
- Konfiguration (`config.php`): `app_url` (für Links), `mail.absender`, `mail.admin`; für die Entwicklung
  `mail.datei` (Mails als Dateien).

## Sitzungen und Schutz

- Tokens: 64 Hex-Zeichen, Gültigkeit 30 Tage, serverseitig nur als SHA-256 gespeichert.
- Passwörter: `password_hash` (bcrypt/argon2, je nach PHP).
- Bremsen: Anmeldung 10 Fehlversuche je Anschluss in 15 Minuten; Kennungen und Turnierkennungen siehe „Kennungen“ (IPv6 je /64).
- Sicherheits-Header: `scripts/paket-bauen.sh` legt `public/.htaccess` mit Content-Security-Policy (`script-src 'self'`,
  kein Inline-Skript – deshalb liegt die Pfadkorrektur in `pfad.js`), `frame-ancestors 'none'`, `Referrer-Policy`,
  `Permissions-Policy`, HSTS an. Die Zentrale setzt dieselbe CSP auf HTML-Antworten.
- Mengenbegrenzung je IP und Stunde: 5 Registrierungen, 5 × „Passwort vergessen“ (zusätzlich 3 je Adresse),
  5 Rückmeldungen; „Jetzt sichern“ 3 × je 10 Minuten und Turnier.

## Android-Zentrale (ab 0.5)

Geräte-Routen (`zentrale.*`, Konto der Zentrale ohne Passwort) nimmt die Zentrale nur vom Gerät selbst an:
Loopback-Verbindung **und** Kopfzeile `X-TT-Zentrale` mit dem Geheimnis dieses Laufs, das die Hülle beim Öffnen
der App als `?zentrale=<32 Hex>` übergibt (`Zentrale.startAdresse()`; am PC gibt `Start.java` die Adresse aus,
`--geheimnis` setzt es fest für Tests). Ein mitgeschickter `Origin`/`Referer` muss auf 127.0.0.1/localhost mit
dem eigenen Port zeigen – so kann keine fremde Webseite im Browser des Handys die Zentrale fernsteuern.

Die Zentrale (`zentrale/kern/…/Zentrale.java`) beantwortet alle Turnier-Routen oben genauso wie der
PHP-Server. Unterschiede:

- `info` liefert zusätzlich `zentrale: {version, adresse, online}`; `registrierung` ist `false`.
- Konten gibt es nicht (`login`, `registrieren`, `konten` … → 503). Die Zentrale hat genau ein Konto;
  es wird mit `POST zentrale.anmelden` ohne Passwort angemeldet – **nur vom Gerät der Zentrale selbst**
  (Verbindung über 127.0.0.1). Andere Geräte nutzen Leitungs-, Helfer- und Spieler-Codes.
- Speicher: Ordner mit JSON-Dateien und je Turnier einem Ereignis-Journal (`ereignisse.jsonl`, nur
  angehängt, sofort auf den Datenträger geschrieben). Laufnummern sind je Turnier 1, 2, 3 …
- Sicherungsmails sendet die Zentrale über den Online-Server (`sicherung.senden`), sobald ein Online-Konto
  verbunden ist und Internet besteht; bis dahin stehen sie in einer Warteschlange.
- `turnier.einstellungen` meldet `wartend: true`, `turnier.sichern` ggf. `{wartend: true}`.

Nur vom Gerät der Zentrale (sonst 403):

| Methode | Route | Zweck |
|---|---|---|
| POST | `zentrale.anmelden` | Konto der Zentrale → `{token, konto}` |
| GET | `zentrale.status` | Adressen, Geräte, WLAN, Hotspot, Akku, Internet, Online-Konto, Warteschlange |
| POST | `zentrale.wlan` | `{ssid, passwort}` des Handy-Hotspots (für den WLAN-QR-Code) |
| POST | `zentrale.hotspot` | `{an}` – Hotspot durch die App (Android LocalOnlyHotspot) |
| POST | `zentrale.oeffnen` | `{ziel: hotspot|akku|wlan}` – Systemeinstellungen öffnen |
| POST | `zentrale.online.anmelden` / `.abmelden` | Online-Konto verbinden (`{email, passwort, url?}`) / trennen |
| GET | `zentrale.online.turniere` | Turniere des Online-Kontos mit `aufDieserZentrale` |
| POST | `zentrale.uebernehmen` | `{turnier, erzwingen?}` – Online-Turnier mit Ereignissen, Codes, Einstellungen holen |
| POST | `zentrale.rueckgabe` | `{turnier}` – neue Einträge, Codes, Einstellungen hochladen; danach nur lesbar |
| POST | `zentrale.pool.abgleichen` | Spielerpool mit dem Online-Konto abgleichen (neuere Änderung gewinnt) |
| POST | `zentrale.sicherungen.senden` | Warteschlange jetzt senden |
| POST | `zentrale.turnier.loeschen` | `{turnier, trotzdem?}` – nur ohne ungesicherte Einträge (sonst `trotzdem`) |

Dafür kennt der **Online-Server** (Schema 4: `turniere.zentrale`, `zentrale_id`, `zentrale_seit`):

| Methode | Route | Zugang | Zweck |
|---|---|---|---|
| POST | `zentrale.uebernehmen` | Eigentümer-Konto | `{turnier, zentrale, zentraleId, erzwingen?}` → sperrt das Turnier, liefert `{turnier, einstellungen, codes, uebersicht}`. Ohne Leitungscode (alte Turniere) → 400 |
| POST | `zentrale.rueckgabe` | Eigentümer-Konto | `{turnier, zentraleId, ereignisse[≤200] mit autor, neu?: {name, datum, leitungsCode}}` – Ereignisse mit dem Autor von der Zentrale übernehmen; mit `neu` wird ein auf der Zentrale angelegtes Turnier mit derselben Kennung angelegt |
| POST | `zentrale.freigeben` | Eigentümer-Konto | `{turnier, zentraleId, codes?, einstellungen?, uebersicht?}` – Codes ersetzen (Anmeldungen mit geänderten Codes enden), Sperre aufheben |
| POST | `sicherung.senden` | Konto | `{turnier: {id, name, datum}, empfaenger[≤3], anlass, uebersicht?, sicherung}` → Sicherungsmail mit Anhang (40 je Stunde und Konto) |

Solange ein Turnier gesperrt ist, lehnt der Online-Server Änderungen (`events`, Codes, Einstellungen,
Übersicht, Sicherung) mit **409** ab. Die Geräte behalten ihre Einträge als „ausstehend“ und senden sie
nach der Rückgabe; Lesen bleibt möglich. `TurnierInfo.zentrale` nennt die Zentrale.

## Etappe 9 (ab 0.11, Schema 7)

### Aufgaben der Helferkennungen

Helferkennungen haben Aufgaben (`codes.aufgaben`, fehlt = `["ergebnisse","aufruf"]`). Der Server liest sie bei
jedem Senden aus der Kennung – Änderungen über `POST code.aufgaben {turnier, bezug, aufgaben}` (nur Leitung)
gelten sofort, ohne neue Anmeldung. Erlaubte Arten je Aufgabe (`ARTEN_JE_AUFGABE`):

| Aufgabe | Arten |
|---|---|
| `ergebnisse` | `spiel.ergebnis` |
| `aufruf` (Sprecher) | `spiel.aufgerufen`, `spiel.aufruf_zurueck`, ab 0.19 `spiel.gestartet`, `spiel.zettel_zurueck`, `spieler.pause`, `spieler.pause_ende` |
| `kasse` | `startgeld.gebucht`, `startgeld.storniert`, `teilnehmer.eingecheckt` |
| `oberschiri` | `spiel.ergebnis`, `spiel.entschieden`, `spiel.zurueckgesetzt` |

`codes.anlegen` nimmt je Helfer `aufgaben` an; `turnier.zugang`, `GET turnier` (mit Token) und `GET ich` liefern
sie; der Autor eines Helfer-Eintrags enthält `aufgaben`. Die Engine prüft dieselben Regeln.

### Einzeln abgelehnte Einträge

`POST events` lehnt ungültige oder für die Kennung nicht erlaubte Einträge **einzeln** ab: Antwort 200 mit
`angenommen` (die übrigen) und `abgelehnt: [{id, fehler, meldung}]`. Das Gerät markiert sie als „abgelehnt“,
zählt sie nicht und sendet sie nicht erneut (die Oberfläche bietet „Verwerfen“). Fehler der ganzen Anfrage
(nicht angemeldet, falsches Turnier, Zentrale-Sperre, Bremse, Höchstzahl) bleiben wie bisher.

### Datenschutz-Filter (Ergänzung)

Nur in der vollen Sicht (Leitung und Helfer mit Aufgabe `kasse`): `startgeld.gebucht`, `startgeld.storniert`,
`teilnehmer.eingecheckt` und das Feld `kasse` in `turnier.daten`. Andere Helfer und Spieler mit Helfer-Recht
bekommen die neue Sicht `helfer` (sonst wie `voll`). Ändert jemand anderes als das Eigentümer-Konto die IBAN
(Kasse oder Anmeldung), geht eine Mail an das Konto. Weil dadurch ganze Einträge fehlen können, liefert `GET events` zusätzlich `bis`
(bis zu dieser Laufnummer gelesen); die Geräte holen ab dort weiter ab.

### Online-Anmeldung (nur Online-Server, `info.anmeldung`)

| Methode | Route | Zugang | Zweck |
|---|---|---|---|
| GET | `anmeldung&turnier=` | öffentlich | Turnier, Einstellungen (ohne `vorab`), `moeglich`, Belegung je Konkurrenz (nur Zahlen) |
| POST | `anmeldung.senden` | öffentlich | Anmeldung (Fangfeld `website`; 30/h je Anschluss, 60/h je Turnier, 300/Tag je Konto, höchstens 200 unbestätigte je Turnier; 5 Mails/h je Adresse – darüber gleiche Antwort ohne Mail) → Mail mit Link `#/meldung/<turnier>/<schlüssel>` (24 h); Namen ohne Steuerzeichen, erste Mail ohne frei eingegebenen Text, Antworten an die Turnierleitung |
| POST | `anmeldung.stand` | Schlüssel | Stand ansehen, ohne zu bestätigen (Mail-Scanner öffnen Links) |
| POST | `anmeldung.bestaetigen` | Schlüssel | bestätigt per Knopf (vergibt Platz/Warteliste, einmalig) bzw. liefert den Stand |
| POST | `anmeldung.abmelden` | Schlüssel | `{konkurrenz?}` – abmelden bis zum Vortag; Warteliste rückt nach (Mail) |
| POST | `anmeldung.gruppe_aendern` | Schlüssel | ab 0.24: `{personen: [{pid?, …}], meldungen: [{konkurrenz, personen, nr?, name?, fuehrer?, wechsler?}]}` – Gruppenanmeldung ändern bis zum Vortag; gleiche Prüfungen wie beim Anmelden; Meldungen mit gleicher `nr` und Konkurrenz behalten ihren Platz, neue werden vergeben, weggefallene abgemeldet (Nachrücken); laufende Konkurrenzen nur über die Leitung (409); 20 Änderungen/Tag; Antwort `AnmeldungStand` (mit `aenderbar`, `gruppeDaten`) |
| GET | `anmeldungen&turnier=` | Leitung | Einstellungen mit `vorab` und alle Anmeldungen mit E-Mail |
| POST | `anmeldung.einstellungen` | Leitung | öffnen/schließen, Meldeschluss, Konkurrenzen (`max`, `startgeld`, `vorab`), Pflichtangaben, Bank, Hinweis; öffnen nur mit Turnierdatum |
| POST | `anmeldung.aendern` | Leitung | `{id, konkurrenz, status}` (Mail an die Person, Nachrücken) |
| POST | `anmeldung.uebernommen` | Leitung | `{ids}` – als Spieler im Turnier vermerkt |
| POST | `anmeldung.uebernahme_mail` | Leitung | `{ids (1–100), text (≤ 1500, ohne Links/Adressen)}` – Bestätigung an Übernommene mit Adresse (Gruppen: an die Mannschaftsleitung); je Anmeldung 3/Tag, je Turnier 300, je Sparte 400, je Server 3000/Tag; nur bei Mailversand und freigegebener Sparte. Antwort wie `GET anmeldungen` plus `gesendet`, `uebersprungen`, `grenze`. Ab 07.12.2026 |
| POST | `anmeldung.loeschen` | Leitung | `{id}` – ohne Mail |

Die Schlüssel stehen nur als SHA-256 in der Datenbank; spätere Mails enthalten deshalb keinen neuen Link.
Unbestätigte Anmeldungen werden nach 24 Stunden gelöscht, alle Anmeldungen eines Turniers 30 Tage nach dem
Turniertag, spätestens 180 Tage nach der Anmeldung (tägliche Wartung). Solange es Anmeldungen gibt, lässt sich
das Turnierdatum nicht entfernen. Die Bankverbindung liefert nur der Stand einer bestätigten Anmeldung. Die App übernimmt Anmeldungen als `spieler.angelegt` mit fester Ereignis-ID
`anm-<id>-sp` (Spieler-ID = Anmelde-ID) und `teilnehmer.gemeldet` für Einzel-Konkurrenzen mit Platz.

### Weiteres

- `turnier.einstellungen` (POST) nimmt `name` und `datum` an (dazu trägt die App `turnier.umbenannt` ein).
- `konto.einstellungen` speichert zusätzlich `kasse` (Vorgabe für Quittungen, IBAN wird geprüft).
- Spieler- und Konkurrenz-IDs: `/^[a-z0-9]{1,16}$/` (Engine).
- Neuer Fehlercode `abgelaufen` (410): Bestätigungslink abgelaufen bzw. Anmeldung geschlossen.

## Etappe 10 (ab 0.12, Schema 8)

- **Entfernte Spieler:** In den Sichten `spieler`, `zuschauer` und `kurz` ersetzen die Server bei `spieler.angelegt`
  und `spieler.geaendert` alle Angaben zu Spielern, die per `spieler.entfernt` entfernt wurden (nicht zurückgenommen)
  oder deren Anlegen zurückgenommen wurde: Es bleiben `id` und bei `spieler.angelegt` `vorname: "Entfernt"`, ein
  leerer `nachname` und ein leerer `verein`. Gezählt werden nur Einträge der Leitung. Die Antwort trägt dann `filter`
  (16 Zeichen, sha256 der sortierten IDs). Ändert er sich, holt das Gerät alles neu ab, wie bei einem Wechsel der Sicht.
  Gleiche Regel in `Api::entfernteAus` (PHP) und `Zentrale.entfernteSpieler` (Java).
- **Lizenz (reserviert, ohne Oberfläche):** Feld `lizenz` an Spielern, nur in der vollen Sicht (`docs/erweiterungen.md`).
- **Sicht `helfer`** (Helfer ohne Aufgabe Kasse) ab 0.12 zusätzlich ohne `jahrgang`, `geschlecht`, `pool`, `lizenz`.
- **Wertung prüfen (ab 0.22, ab 0.38 nur Handeingabe):** Feld `abgleich` an Spielern (`{ quelle: livepz|qttr, stand: aktuell|JJJJMMTT, am: JJJJ-MM-TT, wert }`; Server und Zentrale speichern nur diese Felder, Ungültiges wird verworfen) nur in der vollen Sicht; alle anderen Sichten entfernen es. `turnier.daten.wertung = { quelle: livepz|qttr|eigen, stand }` (nur Leitung). Spielerpool-Feld `ttlive` (Ganzzahl, von der Turnierleitung eingetragene TischtennisLive-Spieler-Nummer, nur für einen Link). Die App liest aus rechtlichen Gründen keine Daten aus fremden Portalen aus; Server rufen sie nie ab. Mit einer von Hand eingetragenen Vereinsnummer sendet die App das Filterformular der Vereins-Rangliste per POST in einem neuen Fenster (CSP `form-action` auf Strato um `https://ttvsh.tischtennislive.de` erweitert, Zentrale bleibt `'self'` und öffnet nur einen Link).
  In der Sicht `spieler` fehlen bei entfernten Spielern auch `autor.name` und der Name im Schiedsrichter (`schiri` → `{spieler}`).
- **Sicherung von der Zentrale (`sicherung.senden`):** zählt zur Tagesgrenze des Kontos; nicht freigegebene Konten
  (siehe Online-Anmeldung) nur an die eigene Adresse (403).
- **Grenzen:** `turnier.anlegen` höchstens 20 je Konto und Tag und 300 je Konto (Admin ausgenommen; 429 bzw. 413).
  Höchstens 150 Sicherungsmails je Konto und Tag (darüber still übersprungen, die Datei bleibt herunterladbar).
- **Sicherungsempfänger:** Fügt jemand anderes als das Eigentümer-Konto Empfänger hinzu (`turnier.einstellungen`),
  geht eine Mail an das Konto.
- **Online-Anmeldung:** Öffnen nur, wenn das Konto freigegeben ist. Das gilt für den Admin immer, sonst nach Freigabe
  (`konten.anmeldung_frei = 1`) oder nach 7 Tagen Kontoalter, solange nicht gesperrt (`0`). Bei einem gesperrten
  Konto schließt die Anmeldeseite (`moeglich: false`). `GET anmeldungen` liefert `freigabe {erlaubt, ab}`.
  `Konto.anmeldung` = `auto | frei | gesperrt`.


### Ab 0.16

- **Aufstellungen für die Kasse:** Helfer mit Aufgabe `kasse` haben weiter die Sicht `voll`, bekommen aber noch nicht
  aufgedeckte `mannschaft.aufgestellt` erst nach dem Aufdecken (wie Helfer ohne Mannschaft); die Antwort trägt dann
  `filter` mit den aufgedeckten Begegnungen. Nur Leitung (Eigentümer-Konto, Leitungskennung, Admin) sieht alles
  ungefiltert. PHP `Api::leitungsSicht`, Java `Zentrale.leitungsSicht`.
- **Neue Ereignisarten und Felder (nur App, Server unverändert außer obigem Filter):**
  `teilnehmer.zurueck` (`{konkurrenz, id}`, nur Leitung) nimmt einen ausdrücklichen Rückzug zurück, wenn dadurch kein
  Spiel mit Ergebnis anders ausginge. `spiel.aufgerufen` kann `tisch2` tragen (Mannschafts-Konkurrenz mit
  `zweiTische`). `phase.gestartet` mit `phase: "ko"` startet bei Modus `gruppen_platz` die Platzierungsrunde und
  trägt `gruppen` (Teilnehmer je Platzierungsgruppe; muss zu den Vorrundentabellen passen, Spiel-IDs
  `g<nr>-<A>-<B>` mit Gruppennummern nach denen der Vorrunde). Konkurrenz-Einstellungen: Modus `gruppen_platz`,
  `endrunde` (`{bestOf, mannschaft}` für die zweite Stufe, null = wie Vorrunde), `zweiTische`; Mannschafts-Spielsysteme
  `braunschweig` und `zweier3`. `turnier.daten`: `konkurrenzarten` (`{arten, modi}`, angebotene Arten/Systeme, null =
  alle) und `klassenVorgabe` (`{nach: keine|klasse|ttr, grenzen}`). Alles ohne personenbezogene Daten.

## Paket 0.17 (Schema 9): Verein, Sparte, Rollen, Kennungen, Recht

Nur der Online-Server (`info.sparten = true`); die Zentrale kennt keine Sparten. Die App zeigt die Sparten-
Oberfläche nur, wenn `info.sparten` gesetzt ist.

### Datenmodell

- `vereine` → `sparten` (Sportart, Daten = Klassen/Kasse-Vorgaben, AVV-Zeitpunkt, Freigabe der Online-Anmeldung)
- `mitglieder` (Sparte, Konto, Rolle `spartenleitung` | `turnierleitung`, Recht `anlegen`)
- `turnier_zugaenge` (Turnier, Konto): Turnierleitung per Konto für ein einzelnes Turnier
- `einladungen` (Art `sparte` | `turnier` | `ausschuss`, Schlüssel nur als SHA-256, 14 Tage, an die E-Mail gebunden)
- `ausschuesse`, `ausschuss_mitglieder` (gesperrt), `ausschuss_nachrichten` (12 Monate)
- `veranstaltungen` (Platzhalter: Name, Datum, Ausschuss)
- `spieler_pool` (je Sparte; ersetzt `pool` je Konto), `kennungen_gesperrt` (180 Tage), `sicherung_empfaenger`
- `turniere.sparte_id`, `loeschen_nach` (12 | 24), `loeschung_erinnert`; `konten.bedingungen` (angenommene Fassung)

Migration: Jedes bestehende Konto wird zu Verein + Sparte „Tischtennis“ mit ihm als Spartenleitung; Turniere,
Pool und Konto-Einstellungen gehen an die Sparte; Turnierkennungen werden in Großbuchstaben gespeichert.

### Rechte

Leitung eines Turniers: Leitungskennung des Turniers, Administrator, Spartenleitung der Sparte des Turniers oder
Konto mit Zugang (`turnier_zugaenge`) und Mitgliedschaft in der Sparte. Konten müssen die aktuelle Fassung der
Nutzungsbedingungen angenommen haben (`konto.bedingungen`), sonst antworten Konto-Routen mit `bedingungen` (403).

### Routen (alle POST mit JSON, außer GET)

| Route | Wer | Inhalt |
| --- | --- | --- |
| `POST konto.bedingungen` | Konto | `{ zustimmung: true, volljaehrig: true }` → Konto |
| `GET sparte&id=` | Spartenleitung | Sparte, Mitglieder (mit E-Mail), offene Einladungen, Ausschüsse, Veranstaltungen |
| `GET sparten` | Admin | alle Sparten mit Spartenleitung, Zahlen, Freigabe |
| `POST sparte.anlegen` | Konto | `{ verein, name, avv: true }` – weitere Sparte (max. 5 je Konto) |
| `POST sparte.aendern` | Spartenleitung | `{ sparte, name?, verein?, avv? }` |
| `POST sparte.anmeldung` | Admin | `{ id, anmeldung: auto\|frei\|gesperrt }` (ersetzt `konto.anmeldung`) |
| `POST sparte.loeschen` | Spartenleitung | `{ sparte, passwort }` – mit Turnieren, Pool, Ausschüssen |
| `POST sparte.einladen` | Spartenleitung bzw. Leitung mit Konto | `{ sparte, email, name, rolle, anlegen? }` oder `{ turnier, email, name }` → `{ einladung, link, gesendet }` |
| `POST einladung.info` | öffentlich (gebremst) | `{ schluessel }` → was, von wem, maskierte Adresse |
| `POST einladung.annehmen` | Konto mit der eingeladenen Adresse | `{ schluessel }` |
| `POST einladung.zurueckziehen` | wer eingeladen hat bzw. Spartenleitung | `{ id }` |
| `POST mitglied.aendern` | Spartenleitung | `{ sparte, konto, rolle?, anlegen? }` (letzte Spartenleitung bleibt) |
| `POST mitglied.entfernen` | Spartenleitung oder das Mitglied selbst | `{ sparte, konto }` |
| `GET turnier.konten&id=` | Leitung mit Konto | Konto-Zugänge und offene Einladungen des Turniers |
| `POST turnier.konto.entfernen` | Leitung mit Konto | `{ turnier, konto }` |
| `GET ausschuss&id=[&ab=]` | Mitglied (nicht gesperrt), Spartenleitung | Mitglieder (ohne E-Mail), Nachrichten (max. 200) |
| `POST ausschuss.anlegen` | Spartenleitung | `{ sparte, name }` |
| `POST ausschuss.einladen` | Mitglied, Spartenleitung | `{ ausschuss, email, name }` |
| `POST ausschuss.sperren` | Mitglied, Spartenleitung | `{ ausschuss, konto, gesperrt }` (nicht sich selbst, nicht das letzte) |
| `POST ausschuss.verlassen` / `ausschuss.nachricht` / `ausschuss.loeschen` | Mitglied / Mitglied / Spartenleitung | |
| `POST veranstaltung.anlegen` / `veranstaltung.loeschen` | Spartenleitung | `{ sparte, name, datum?, ausschuss? }` / `{ sparte, id }` |
| `POST sicherung.bestaetigen` | öffentlich (gebremst) | `{ turnier, schluessel }` aus der Bestätigungsmail |
| `POST anmeldung.partner` | öffentlich (gebremst) | `{ turnier, schluessel, antwort?: ja\|nein, volljaehrig? }` |

Geändert: `registrieren` verlangt `volljaehrig` und `bedingungen`; ohne `einladung` mit `verein`/`sparte`.
`turnier.anlegen` nimmt `sparte`, `kennung` (Wunsch) und `loeschenNach`; `turnier.einstellungen` liefert/nimmt
`loeschenNach`, liefert `loeschungAm` und `unbestaetigt`. `pool*` und `konto.einstellungen` nehmen `sparte`.
`konto.loeschen` braucht als einzige Spartenleitung `sparteLoeschen: true`. `anmeldung.senden` verlangt
`volljaehrig` und bei Partner/in deren E-Mail; Jugendturniere (`turnier.daten.jugend`) nehmen keine Einzel-
anmeldungen an. Sicherungsmails enthalten keine Bankverbindung und keine E-Mail-Adressen (`ohneKontaktdaten`).

### Wartung (täglich)

Turniere werden `loeschen_nach` Monate nach dem Turniertag (ohne Datum: nach der letzten Änderung) gelöscht;
30 Tage vorher Mail mit Sicherung an die Leitungsadressen. Konten ohne Nutzung: wie bisher; ist ein Konto die
einzige Spartenleitung, wird die Sparte mitgelöscht und alle Mitglieder bekommen 30 Tage vorher eine Mail.
Abgelaufene Einladungen, alte Ausschuss-Nachrichten, abgelaufene Kennungssperren und unbestätigte
Sicherungsempfänger (30 Tage) werden entfernt.


## Paket 0.18 (Schema 10): Nachrichten, Anmeldung, Mannschaft, Kasse

| Route | Wer | Inhalt |
|---|---|---|
| `GET nachrichten&turnier=` | Kennung (eigener Posteingang) bzw. Leitung mit Konto („Gesendet“) | `{ nachrichten, ungelesen, gesendet, wartend }` |
| `POST nachrichten.gelesen` | wie oben | `{ turnier, bis }` |
| `POST rundmail` | Leitung | `{ turnier, betreff, text, gruppe, spieler[], helfer, leitung, warteliste[], mail }` → Posteingang + Mails (Warteschlange); 10/Tag je Turnier, 30/Tag je Sparte |
| `POST turnier.ergebnis` | Leitung, nur abgeschlossen | `{ turnier, liste, plaetze: [{spieler, text}] }`, höchstens dreimal |
| `POST verteiler.eintragen` | öffentlich | `{ turnier, name, email, volljaehrig \| erziehungsberechtigte, datenschutz }` → Mail mit `#/verteiler/b/<schlüssel>` |
| `POST verteiler.bestaetigen` / `verteiler.abmelden` | öffentlich, gebremst | `{ schluessel }` bzw. `{ kennung }` (ID + HMAC) |
| `GET verteiler`, `POST verteiler.entfernen`, `POST verteiler.senden` | Spartenleitung | Liste, Austragen, Ankündigung (3/Tag, nur freigegebene Sparte) |
| `GET/POST sparte.favoriten` | Mitglieder (Speichern: Recht „anlegen“) | Konkurrenz-Vorgaben, höchstens 50 × 8 KB |
| `POST anmeldung.senden` mit `typ: "gruppe"` | öffentlich | Gruppenanmeldung (Personen, Meldungen mit Paaren/Mannschaften); Spieler-IDs im Turnier `<Anmelde-ID>p<n>`, Leitung als Begleitperson `<Anmelde-ID>l` |

Neue Ereignisse: `konkurrenz.checkin { konkurrenz, fertig }` (Kasse/Leitung), `praemie.ausgezahlt { id, konkurrenz, teilnehmer, platz, betrag }` bzw. `{ storno }` (Kasse/Leitung, nur volle Sicht). `mannschaft.aufgestellt` nimmt `wechsel { Teilspiel-Nr: Spieler }`; doppelt besetzte Einzelpositionen nur bis zur Ersatzregel der Konkurrenz (Server lesen sie aus `konkurrenz.angelegt/geaendert`). `mannschaft.gemeldet` nimmt `wechsler[]`; Führung auch eine Begleitperson (`spieler.angelegt` mit `begleitung: true`). Die Zentrale stellt Rundmails nur in den Posteingang zu.

Sicherheitsprüfung 0.18: Die Führung einer Mannschaft (auch eine Begleitperson) zählt bei Aufstellungen als Mitglied
(kein „amtliches“ Aufstellen in der eigenen Begegnung, nicht für den Gegner). Die Server lesen Ersatzregel und Wechsel
auch aus `einst.endrunde.mannschaft` (das Großzügigere gilt, die Engine entscheidet je Stufe); `wechsel: {}`/`[]` ist
immer erlaubt. Zuschauer bekommen Begleitpersonen als `{ vorname: "Begleitperson", nachname: "", verein: "" }`.
Mails mit geheimen Links landen nie in der Warteschlange; das Server-Protokoll enthält keine Adressen.
Rundmail- und Ergebnis-Mails gehen nur bei freigegebener Sparte raus (sonst nur Posteingang); Antwortadresse ist nur
das sendende Konto. Verteiler-Bestätigungslinks gelten einmal.


## Schema 11

Die Rechenaufgabe verlangt `bits` führende Nullbits in SHA-256 von
`${aufgabe}:${nonce}`. Der Server verwendet standardmäßig 17 Bit und begrenzt
`registrieraufgabe_bits` in der Serverkonfiguration auf 12–20 Bit.

`registrierlinks` speichert Prüfwerte für Bestätigungslinks, ihre einmalige Verwendung
und die Versandbegrenzung. Ungültige, abgelaufene oder bereits verbrauchte Nachweise
ergeben `ungueltig` (400). Doppelte Adressen ergeben erst nach gültigem
Adressnachweis `konflikt` (409). Versandgrenzen ergeben `zu_viele_versuche` (429);
ohne eingerichteten Mailversand liefert `registrierlink` `nicht_eingerichtet` (503).

`turnier.daten` unterstützt `enddatum` als ISO-Kalendertag oder `null`.
Das Ende gilt einschließlich des angegebenen Tages in der Zeitzone Europe/Berlin.
Der Server speichert nach Fristablauf empfangene Ergebnisse, die rechtzeitig erfasst
wurden, als `spiel.ergebnis_spaet`. Der Inhalt entspricht `spiel.ergebnis`.
Die Leitung entscheidet mit `spiel.spaet_geprueft` und
`{ereignis, uebernehmen}`. Ungültige Datumswerte und nach Turnierende erfasste
Ergebnisse, Spielaufrufe und Phasenstarts werden beim Ereignisversand einzeln
als `ungueltig` zurückgemeldet.

## Leitstand (ab 0.19)

Neue Ereignisarten (alle nur IDs, Zahlen und Zeiten, für alle Sichten sichtbar, damit alle Geräte gleich rechnen):

| Art | Daten | Wer |
|---|---|---|
| `spiel.gestartet` | `{konkurrenz, spiel}` – Spielzettel ausgegeben; nur für aufgerufene Spiele, der erste Start zählt | Leitung, Helfer mit `aufruf`, Spieler mit Helferrecht (nicht eigene Spiele) |
| `spiel.zettel_zurueck` | `{konkurrenz, spiel}` – Spielzettel zurück: Tisch frei, Spiel `ende = {zeit, tisch, tisch2}`, Ergebnis folgt später; wird nicht neu aufgerufen | wie `spiel.gestartet` |
| `spieler.pause` | `{spieler: [IDs, ≤ 200], bis: ISO}` – höchstens 120 Minuten nach dem Eintrag; solange ruft die Engine die Spieler nicht auf (Zeit des Aufruf-Eintrags zählt) | wie `spiel.gestartet`, nicht für sich selbst |
| `spieler.pause_ende` | `{spieler: [IDs]}` | wie `spieler.pause` |
| `tisch.konkurrenz` | `{tisch, konkurrenz: ID \| null}` – Automatik und Zeitplan nehmen an diesem Tisch nur Spiele dieser Konkurrenz, solange sie Spiele hat, die auf einen Aufruf warten | nur Leitung |

`spiel.aufruf_zurueck` setzt vor dem Spielstart Aufruf, Start und Spielende zurück; nach dem Start ist es gesperrt
(siehe `spiel.abgebrochen` ab 0.36). Für Pausen und Wartezeiten zählt das Spielende
(`ende.zeit`), sonst die Zeit des gültigen Ergebnisses. Die Server prüfen nur die Art je Rolle (Whitelist); Inhalt,
Pause und eigene Spiele prüft die Engine (wie bei `spiel.aufgerufen`). Konkurrenz-Einstellungen haben `kuerzel`
(höchstens 5 Zeichen, Buchstaben, Ziffern, `+`, `-`; leer = aus dem Namen vorgeschlagen).

## Gruppenzettel und Platzierungen (ab 0.34)

Neue Ereignisarten (IDs, Zahlen und ISO-Zeit, für alle Sichten sichtbar, damit alle Geräte gleich rechnen):

| Art | Daten | Wer |
|---|---|---|
| `gruppe.tisch` | `{konkurrenz, gruppe, tische: [Tisch] \| [Tisch1, Tisch2]}` – gibt den Gruppenzettel aus und reserviert die Tische bis zur Rückgabe; nur offene Gruppenphase bzw. Platzierungsgruppe | Leitung, Helfer mit `aufruf` |
| `gruppe.zettel_zurueck` | `{konkurrenz, gruppe}` – nimmt den Zettel zurück und gibt die Tische frei; fehlende Ergebnisse bleiben offen | Leitung, Helfer mit `aufruf` |

Beide Arten stehen in `ARTEN_HELFER`, `ARTEN_JE_AUFGABE["aufruf"]`, `ARTEN_NICHT_FUER_SPIELER` und
`ARTEN_MIT_ZEITPRUEFUNG`. Spieler mit Helferrecht dürfen sie nicht senden. PHP und Kern prüfen Rolle, Aufgabe
und Zeit wie bei den übrigen Leitstand-Ereignissen; die Engine prüft zusätzlich Gruppe, Phase, Turniertag,
Tischkonflikte, Spielerbeschäftigung und Pausen. Der QR-Code des Gruppenzettels enthält nur den Link zur
geschützten Spielfeld-Station mit `konkurrenz~gruppe`, keine persönliche Kennung.

Konkurrenz-Einstellungen: `vorrundeUebernehmen` (bei `gruppen_platz`, Standard `false`) kopiert bestätigte
direkte Vorrundenbegegnungen in die Platzierungsrunde. Das neue Spiel referenziert das Original als
`ausVorrunde`. `plaetze5bis8` (bei `gruppen_ko`, Standard `false`) ergänzt Platzierungsspiele mit `platzAb`;
direkte Quellen verwenden `{teilnehmer}`. Beide Optionen sind nach Beginn der zweiten Phase gesperrt.

## Spielverwaltung, Konkurrenztage und Kassenjahrgang (ab 0.36)

| Art | Daten | Wer |
|---|---|---|
| `spiel.abgebrochen` | `{konkurrenz, spiel}` – bricht ein gestartetes Spiel ohne Ergebnis ab; Tisch, zweiter Tisch, Aufruf, Start, Schiri und Ende werden zurückgesetzt | Leitung, Helfer mit `aufruf` |
| `spiel.fortgesetzt` | zusätzlich zur bisherigen Ergebniskorrektur: `{konkurrenz, spiel, tisch, ergebnisEintrag: null, folgen: []}` setzt ein beendetes Spiel ohne Ergebnis am freien ursprünglichen Tisch fort; Aufruf und Start bleiben unverändert, nur `ende` wird verworfen | bei `ergebnisEintrag: null` Leitung, Helfer mit `aufruf`; Ergebniskorrektur weiterhin nur Leitung |

Beide Arten stehen in `ARTEN_HELFER`, `ARTEN_JE_AUFGABE["aufruf"]`, `ARTEN_NICHT_FUER_SPIELER` und
`ARTEN_MIT_ZEITPRUEFUNG`. PHP und Kern prüfen Rolle, Aufgabe und Zeit; die Engine prüft zusätzlich Spielzustand,
Ergebnislosigkeit, Tischkonflikte, Spielerbeschäftigung und Pausen. Spieler mit Helferrecht dürfen sie nicht senden.
Nach `spiel.gestartet` ist `spiel.aufruf_zurueck` gesperrt; dafür dient `spiel.abgebrochen`. Einzelspiele eines
ausgegebenen Gruppenzettels können nicht abgebrochen werden. Ohne explizite Tischzahl gilt wie in der Tischansicht
mindestens Tisch 1. Beide Vorgänge bleiben im Protokoll und sind über `eintrag.zurueck` umkehrbar.

Konkurrenz-Einstellungen besitzen `tag: string | null`. Bei mehrtägigen Turnieren muss der Kalendertag zwischen
`datum` und `enddatum` liegen; die PHP-Anmeldeantwort verwirft ungültige Kalendertage zusätzlich mit `checkdate()`.
Bei eintägigen Turnieren bleibt `tag` leer. `GET anmeldung&turnier=` liefert je Konkurrenz `tag` und `beginn`.
Online-Turniere ohne `turnier.angelegt` erhalten Name und Startdatum aus dem Server-Kopf bereits vor der
Reducer-Verarbeitung, damit die Tagesauswahl erhalten bleibt.

Bei jahrgangsabhängiger Ermäßigung zeigen Kassenzeile und Kassenliste den abgeleiteten Text
`ermäßigt laut Selbstauskunft (Jahrgang XXXX)`, auch bei Betrag 0. Dafür wird kein neues öffentliches Datenfeld
eingeführt: Jahrgänge bleiben in den gefilterten Zuschauer-, Spieler- und Helfer-Sichten ohne Kassenrecht entfernt.
