# GPT-Designabnahme – alle Bereiche, alle Geräte

Verbindliche Ergänzung zum Master-Entwicklungsauftrag vom 02.12.2026: Die GPT-Version erhält in **allen** vorhandenen Ansichten und Unterabschnitten eine zusammengehörige visuelle Sprache. Handy, Tablet und PC sind gleichwertige Ziele. Ein globaler Farbwechsel oder die Übernahme der bisherigen Desktop-Anordnung genügt nicht. Je Ansicht: tatsächlichen Bildschirm prüfen, Bedienabläufe erhalten, sinnvoll adaptieren, auf hellem und dunklem Schema prüfen. Keine künstlichen Kennzahlen und keine Veränderungen des Originals.

Legende: Teilpaket = bereits integrierte Einzelverbesserungen, noch keine vollständige Abnahme. Prüfauftrag = visuell/funktional pro Unteransicht zu prüfen und erforderlichenfalls weiter zu gestalten. Die folgende Übersicht ist anhand der vorhandenen Svelte-Komponenten erstellt; versteckte, bedingte und rollenabhängige Ansichten sind ebenfalls einzubeziehen.

| Paket | Ansichten / Unterbereiche | Stand / nächster Prüfauftrag |
| --- | --- | --- |
| P1 | Start, Kopf, Fuß, Login, Einrichtung, Meine Turniere | Teilpaket; gemeinsame Navigation und Designsystem in PR dieses Branches erweitert |
| P1 | Neues Turnier, Beitreten, Registrieren, Aktivieren, Passwort vergessen/zurücksetzen, Einladung, Partner, BedingungenDialog, KennungFeld, PasswortFeld | Formulare, Zustände, Touch, Fokus, Dialoge |
| P1 | Konto, Verwaltung, Sparte, Ausschuss, SparteVerteiler, Verteiler, VereinslistePflege, Pool, PoolVerwaltung | Übersicht, Tabellen/Karten, Filter, Aktionen, Rollen, Dialoge |
| P1 | Hilfe, Handbuch, Kontakt, Impressum, Datenschutz, Bedingungen, Über, Spenden | Einheitliche Überschriften, Lesebreite, mobile Navigation, Urheberhinweise unverändert |
| P1 | TurnierAnsicht, StatusAnzeige, Symbol, Hilfe, Meldung, GruppenMeldung, Mitmachen | Teilpaket für gemeinsame Navigation; sämtliche Meldungs- und Rollenvarianten prüfen |
| P2 | Leitstand, Tische, TischFlaeche, PlanenDialog, Postfach, MitteilungKarte | Teilpaket; vollständige mobile/Tablet-Hallenübersicht, reale Daten, Bedienung und sämtliche Status prüfen |
| P3 | SpieleListe, SpielKarte, ErgebnisDialog, BegegnungDialog, SchnellesSpiel | Teilpaket; alle Modi, Mannschaft, Sonderfälle, mobile Ergebnisdialoge und Fehlerzustände |
| P4 | SpielerTab, SpielerForm, SpielerFilter, TeilnehmerJeKonkurrenz, AnmeldungTab, CheckinKonkurrenz, KasseTab, PraemieKarte | Teilpaket; vollständige Teilnehmer- und Kassenabläufe, Filter, kompakte Listen, mobile Formulare |
| P4 | KonkurrenzenTab, KonkurrenzDetail, KonkurrenzForm, KonkurrenzMeldungen, KonkurrenzAuswahlWahl, MannschaftenMeldung, TeamKlassen, TtrGrenzenWahl, AuslosungVorschau, Stufenwechsel | Alle Konkurrenzformen, Phasenfortschritt, Start-/Übergangsaktionen, Optionen und Dialoge |
| P4 | Zugaenge, KontoZugaenge, QrCode, TurnierEinstellungen, TurnierAngaben, Rundmail, Textbaustein | Verwaltung, Zugangsrechte, QR, Optionen, E-Mail deaktiviert belassen |
| P5 | Tabellen, RundenTabelle, Turnierbaum, KoBaum, AppWertung, WertungAbgleich, WertungInfo, Einstufung, SkalaEinstellung | Teilpaket; komplette Tabellen-/Wertungsansichten und mobile Scrollbereiche |
| P5 | LiveAnsicht, DruckAnsicht, DruckExport, ErgebnisVersand, SicherungLink, Wiederherstellen | Live groß/klein, Druckformat unverändert funktionsfähig, Export/Sicherung |
| P6 | Zentrale, Geräteeinstellungen, Offline-/Synchronisationszustände | Teilpaket; alle Designvarianten, Verbindung, lokaler Betrieb, echte Mehrgeräteprüfung |

## Vorgehen

1. Gemeinsame Gestaltung (Navigation, Karten, Typografie, Dialograhmen, Meldungen, Touch) auf allen drei Geräteklassen. Nicht einheitlich vergrößern oder verkleinern, sondern Layout gezielt anpassen. Neue gemeinsame Navigation: PC Seitenleiste, Tablet adaptives 3-/4-Spalten-Raster, Smartphone 2-Spalten-Raster mit weiterhin erreichbarem Mehr-Menü; keine überlappende Sticky-Navigation.
2. Pro Paket fehlende Unteransichten anhand dieser Matrix bearbeiten. Unnötige Umbauten vermeiden, wenn eine Komponente bereits dem Design entspricht, aber Abnahme anhand Screenshots und realer Bedienung dokumentieren.
3. Je relevanter Ansicht alle berechtigten Rollen, schmale 320px-Ansicht, gängige Handy-/Tablet-Hoch- und Querformate, Desktop, hell/dunkel, Touch-Ziele, Tastatur/Fokus, Formularfehler, leere und gefüllte Zustände prüfen. Sonderregeln für Druck und Live erhalten.
4. Bestehende Tests und Rechte nicht abschwächen. Screenshots in CI-Artefakten dokumentieren; tatsächlichen getesteten Commit, Gerät und Datenzustand nennen. Ein grüner Funktionscheck ist nicht automatisch eine visuelle Abnahme.
5. Erst nach bestandener CI und veröffentlichter praktischer Gesamtprüfung pro Zeile den Abnahmestand ändern. Kein Meilenstein vollständig erledigt, solange Unteransichten fehlen.

## Online-Stand

Die öffentliche GPT-Startseite (0200dab, API HTTP 200, eingerichtet=false, mail=false) bestand 14 tatsächliche Browserformate in [46850006925](https://github.com/sasurb/tt-turnier-App/actions/runs/46850006925): 11 Chromium, 3 WebKit, Screenshots. Nur GET/HEAD im GPT-Pfad. Keine vollständige Rollen-/Turnierprüfung, keine Ersteinrichtung vorgenommen. Neues Design gpt.2 separat im Deployment 46849793260 prüfen. Die Ersteinrichtung muss mit dem separaten GPT-Einrichtungscode und einem geeigneten GPT-Administratorkonto erfolgen; keine Original-Zugangsdaten verwenden.


## Folgepaket P1 – Formularaufbereitung (02.12.2026)

- Turnierassistent: dunkler Fortschrittskopf im gemeinsamen Sport-Look, acht sichtbare Fortschrittssegmente, einspaltige Aktionszone auf kleinen Bildschirmen, zweispaltige Konkurrenz- und Spielsystemauswahl ab Tabletbreite. Schritte, Eingaben, Validierung und Weiter-/Zurück-/Schnellanlegen-Funktionen bleiben erhalten.
- Turnierbeitritt: zusammengehörige Karten, hervorgehobene Turnierdaten, bei gefundenem Turnier zweispaltige Ansicht ab Tabletbreite; mobile Aktionen in voller Breite. Kennungsblöcke können innerhalb schmaler Container schrumpfen, unveränderte Eingabelogik.
- Regression: bestehende Assistenten-Ablauftests bleiben erhalten; zusätzlicher Test für Fortschritt, Fehler, Auswahl, Rücknavigation, beide Farbschemata und 320px auf Chromium-Handy, plus Tablet, PC und WebKit. CI und Screenshot-Abnahme noch ausstehend; Beitritts- und übrige Formularvarianten weiterhin praktisch zu prüfen.

## Folgepaket P1 – Konto, Administration, Sparte, Ausschuss und Spielerpool

- Gemeinsamer dunkler Profil-/Verwaltungskopf, adaptives Kartenraster ab 760 px, Administratorkonten als einzeln abgegrenzte Karten mit echten Kontodaten und vorhandenen Aktionen. Lange Namen/E-Mail-Adressen können umbrechen. Löschbereiche bleiben deutlich gekennzeichnet.
- Sparte und Ausschuss: Rolleninformationen und Kopf konsistent; Mitgliederkarten, Nachrichten und Mitglieder ab Tablet nebeneinander, mobile Ansicht gestapelt. Keine Änderung der Rechte, Nachrichtenlogik oder Mailkonfiguration.
- Spielerpool: mobile Aktionszone und umbruchfähige Teilnehmerzeilen, sichtbarer Tastaturfokus für Dateiimport. Keine Änderung von Import, Export oder Spielerdaten.
- Zusätzlicher lokaler PHP-Browsertest für Konto und Admin-Verwaltung (bestehendes CI-Testkonto, keine schreibenden Kontoaktionen), kleine Displays und beide Farbschemata, Screenshots. CI und visuelle Abnahme ausstehend; die vorhandenen Sparten-, Ausschuss- und Pooltests bleiben unverändert.

## Korrektur – ausgerichtete Formularfelder (Nutzerbefund 02.12.2026)

- Screenshot 597 × 672: Start-/Enddatum und Ort/Halle/Tischanzahl versetzt. Ursache: unterschiedliche Beschriftungszeilen (Hilfe, Umbruch) und getrennte Höhen. Gemeinsames Feldraster mit CSS-Subgrid, gleich breiten Spalten und schmaler Einspaltenansicht. Ausdrücklich eingesetzt in NeuesTurnier, SpielerForm, KonkurrenzForm (inkl. Endrunde/Vorgabe), TurnierAngaben und PlanenDialog. Quellcodeprüfung weiterer Formulare (TurnierEinstellungen, SchnellesSpiel, KasseTab, ErgebnisDialog, CheckinKonkurrenz, Einrichtung, Registrieren, Zentrale) ergab keine identische Struktur mit zwei unabhängigen Feldspalten; andere Layoutprobleme sind damit nicht ausgeschlossen. Gesamtprüfung weiterhin offen.
- Browserregression prüft tatsächliche Feldkoordinaten und Höhen bei 320/597/820/1280 px auf allen vier Browserprofilen; 320 px bewusst gestapelt. CI/Screenshot-Abnahme noch ausstehend.
- PR 17: CI 46870515187 meldete 186 bestandene, vier fehlgeschlagene Browsertests; alle vier an veraltetem exaktem Menütext „Konto“ statt „Mein Konto“. Selektor korrigiert, keine fachliche Assertion entfernt.
- Neue Offline- und Stationsanforderungen: [GPT_OFFLINE_STATIONEN.md](GPT_OFFLINE_STATIONEN.md). Keine Freigabe ungeprüfter Builds.

## CI-Folgeprüfung 02.12.2026

PR 18: Windows-Paket 46879452776 und Android 46879452656 erfolgreich; vollständiger Testlauf 46879452576: fünf Fach-/Server-/App-Jobs grün, Browser 193/194. Alle vier Feldkoordinaten-Tests bestanden. Ein verbleibender 320px-Überlauf in Konto (6px). Im Folgepaket Kopf, Kontokarten und mehrteilige Zusammenfassungen flexibler gemacht, Diagnose mit überstehenden Elementen ergänzt; Ursache noch nicht anhand Trace bewiesen, erneute CI erforderlich. Keine Sichtabnahme oder Veröffentlichung.

## Hallenübersicht – gemeinsames Tischmodell (Folgepaket nach Umbenennung)

Leitstand verwendet die bereits vorhandene grafische Tischfläche mit der gewählten Namensform und optionalen Vereinsinformationen, Zeit und Ergebnissen. Freie Tische zeigen das letzte Ergebnis wie in der Tischübersicht (30 Minuten), ohne die Aufrufmöglichkeit zu blockieren; strittige/vorläufige Ergebnisse bleiben gekennzeichnet. Aktive Tische zeigen die voraussichtliche Freigabezeit aus der phasenabhängigen Zeitplanung. Tischkopf oben, schmale Smartphone-Ansicht einspaltig, übrige Hallenplan-Reihenfolge und Bedienaktionen unverändert. Letzte Ergebnisse werden je Zustand in einem Durchgang gesammelt statt je freiem Tisch. Regression vergleicht Einzel-/Sammelabfrage und prüft auf allen Browserprofilen Aufruf, Start, Prognose, Satzpunkte und Spielende. Neue CI und visuelle Abnahme ausstehend; keine Live-Punktestandseingabe, keine Stationsimplementierung.

## Verbindliche Korrektur – kompakte Tischflächen (Nutzerfeedback 02.12.2026)

Ersetzt die vorherige Gestaltung mit 30-minütiger Ergebnisanzeige auf freien Tischen. Keine leeren Punktestandfelder, keine alten Ergebnisse auf Tischflächen in Leitstand, Tische oder Live-Ansicht. Nur aktuelle Paarung, ggf. Verein/Teilspiel, Status, Zeit seit Aufruf/Start, voraussichtliches Ende. Freie und gesperrte Tische sehr kompakt; kein festes Tisch-Seitenverhältnis. Ergebnisse im Ergebnisbereich, letztes Spiel weiterhin über den Tischdialog zugänglich. Zeitplan-Prognose als gemeinsame Funktion wiederverwendet; Live-Ansicht nur mit öffentlich bereinigtem Zustand. Aufruf-, Start-, Ende- und Rechte-Logik unverändert. PR 20 CI vollständig bestanden (46894089885 und 46894075776). PR 21 vorher 192/194 Browsertests; Drag-and-drop auf Tablet und PC fehlgeschlagen. Test prüft nun tatsächlich sichtbaren Griff und Zieltisch und scrollt bei gehaltenem Zeiger. Ursache der vorherigen Fehler nicht abschließend belegt, erneute CI erforderlich. Keine visuelle Abnahme, kein Merge/Deployment.

## Zeitzeile der kompakten Tischflächen – Nutzerfeedback 02.12.2026

In Leitstand, Tische und Live-Ansicht: eine gemeinsame Zeitzeile innerhalb der Tischfläche. Links tatsächlicher Aufruf/Spielbeginn (verstrichene Minuten) fett und linksbündig, rechts prognostiziertes Ende als kurzer Text `Ende ca. HH:MM` in normaler Schriftstärke und rechtsbündig. Der ausführliche Prognosetext bleibt als Tooltip verfügbar. Kein zusätzlicher Prognoseabsatz im Leitstand. Bei sehr schmalen Kacheln darf der linke Text innerhalb seiner Spalte umbrechen, ohne die rechte Uhrzeit zu überdecken; keine kleinere Schrift erzwungen. Keine Änderung des Rechenmodells. Browserregression prüft Schriftstärken, Ausrichtung, Position und die Zeitzeile. Vorheriger CI-Lauf 46901912214: 187/194 Browsertests; alle sieben Fehler durch alte Text-Erwartungen (`frei` als Teilstring der Prognose, alter Aufrufzeit-Text), Drag-and-drop nicht mehr fehlgeschlagen. Erwartungen auf exakte Statusanzeige bzw. tatsächlichen Aufruftext umgestellt. App-/Server-/Java-Prüfungen und Windows-/Android-Builds bestanden. Neue CI ausstehend; keine Veröffentlichung.
