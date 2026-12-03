# Backlog 03.12.2026 – Umsetzung und Abnahme

Basis: main f186119493454f5e0bbb6f08e432946df3eba8c3. Veröffentlichung erst nach erfolgreicher Abnahme; dieser Entwicklungsbranch löst keinen Webspace-Upload aus.

## Paket 1 – begonnen, nicht abgeschlossen
- Spielerpool: Serienanlage schließt nach Erfolg nur ohne aktivierte Vereinsserie; persönliche Felder leeren, Verein und Fokus erhalten.
- Gemeinsames Spielerformular: Leistungsklasse optional direkt neben TTR. Geschlecht in den Standardangaben neuer Turniere; vorhandene Turniere können es über die Angaben aktivieren. Jahrgang bleibt eine wählbare Angabe (im Pool immer verfügbar), um vorhandene Datenschutz-/Turniereinstellungen nicht zu übergehen.
- Leistungsklassen und Wertungsskala aus Mein Konto in Turnier → Einstellungen verschoben; vorhandene Spartenwerte und bisherige Berechtigungen bleiben in diesem Teilstand erhalten. Eingabe von TTR zeigt automatisch die ermittelte Vereinsklasse bzw. geschätzte Hobbystufe, ohne dass ein eigener Klassenbegriff nötig ist.
- Offen: Vereinsvorgaben für Kürzel/Farbe (dauerhaft und turnierweit konsistent), individuelle Kontospeicherung inkl. Migration bestehender Spartenwerte.
- Abnahme: e2e/tests/backlog-paket1.spec.ts prüft Serienanlage im Testturnier, Vereinswechsel, Fokus, Reload und gespeicherte TTR-Werte. Erster CI-Lauf 47107817645: Smartphone bestanden, Tablet/PC an mehrdeutigem Dora-Testselektor bei gemeinsamem Pool gescheitert; Selektor auf jeweiligen Verein eingegrenzt (4b28e70). App-Typprüfung/Build, PHP 8.1/8.3, Zwei-Geräte-Test und Java-Zentrale bestanden. Neuer Lauf und Abnahme der verschobenen Einstellungen noch ausstehend; zwei Leitungskonten erst nach Umsetzung der individuellen Speicherung.

## Pakete 2–8
Noch nicht begonnen; gemäß Backlog nacheinander umsetzen und die jeweiligen Abnahmefälle prüfen.

## Zusatzpaket geschützte Eingabestationen
- Eigener Menüpunkt unter Turnierbetrieb, bisherigen Block oben im Leitstand entfernen; bestehende Rechte für Spielfeld/Pausenraum beibehalten.
- Kennungsfeld mit Augen-Schaltfläche und ohne Passwortgenerator; keine Kennung in URL oder QR-Code aufnehmen.
- Link/QR-Code kopieren/teilen für die gewählte Station.
- Gilt ausdrücklich für beide Kioskvarianten (Spielfeld und Pausenraum): „Station beenden“ öffnet ein Popup mit Kennung eines berechtigten Helfers oder der Turnierleitung und „Abbrechen“. Bei Abbruch, falscher oder unberechtigter Kennung bleibt die Station unverändert geöffnet. Erst nach serverseitiger Autorisierung Sitzung sicher schließen und selbst geöffnetes Fenster schließen; bei vom Browser nicht schließbaren Tabs sichere neutrale Abschlussansicht.
- Abnahme: Testturnier, Rollen-/Rechteprüfung, QR/Link in separatem Browserkontext, richtige/falsche Kennung, Ein-/Ausblenden, Beenden und keine verbleibenden Stationsrechte.

### Ergänzungen Spielfeld-Kiosk (03.12., 14 Uhr)
- Kompaktes responsives Formular: übermäßige vertikale Abstände abbauen, bedienbare Touch-Ziele beibehalten.
- Verliererpunkte ausschließlich antippen: 0–29 in drei Reihen zu je zehn Zahlen, zusätzlicher Schalter „>29“ wechselt auf 30–59 und wird zu „<29“ (Beschriftung nach Nutzerwunsch); zurück auf 0–29. Keine Texteingabe oder Bildschirmtastatur. Beide Punktzahlen bei Sonderfällen ebenfalls per Antippen eingeben. Satzvalidierung beibehalten; keine stillschweigende Änderung der normalen Ergebnisdialoge in Paket 4.
- Kennungsfeld 1 zunächst „Kennung Spieler/Helfer/Turnierleitung“, unabhängig von linker/rechter Spielseite. Info-i erklärt die Regeln. Zweites Feld erst nach erfolgreicher Prüfung der ersten Kennung und nur bei notwendiger Zweitbestätigung anzeigen; Beschriftungen dynamisch an tatsächliche Rolle und benötigten Bestätiger anpassen.
- Berechtigter, nicht am Spiel beteiligter Helfer bzw. Turnierleitung darf allein bestätigen. Spieler ohne entsprechende Rechte benötigt einen gegnerischen Teilnehmer (Einzel: Gegner, Doppel: ein Spieler der jeweils anderen Mannschaft). Ein am Spiel beteiligter Spieler mit Helfer-/Leitungsrechten darf das eigene Ergebnis nicht allein freigeben; zweiter Bestätiger muss gegnerischer Teilnehmer oder ein anderer berechtigter Helfer/Turnierleiter sein. Identität, Teilnahme, Mannschaftszugehörigkeit, unterschiedliche Bestätiger und Rechte serverseitig kontrollieren; keine bloße UI-Sperre.
- Einzelne Sätze ohne persönliche Kennungen speichern; danach zur Spielauswahl zurückkehren können, damit andere Partien zwischenzeitlich bearbeitet werden können. Persönliche Bestätigung erst zur endgültigen Beendigung nach letztem Satz verlangen. Fortsetzen auf anderem Gerät durch berechtigte Helfer/Leitung ermöglichen, bereits gespeicherte Sätze erhalten; konkurrierende Eingaben absichern.
- „Station beenden“ öffnet verpflichtend ein Popup mit Kennung eines berechtigten Helfers oder der Turnierleitung und „Abbrechen“. Nur nach erfolgreicher Autorisierung Sitzung beenden und Fenster schließen (Browser-Fallback wie oben). Bei Abbruch, falscher oder unberechtigter Kennung bleibt Kiosk offen. Bestehende Stationsrechte serverseitig prüfen.

**Zusätzliche Abnahmefälle:** Smartphone, Tablet, Desktop: Abstände, 30 Tasten, Umschalten 0/29/30/59, keine numerische Tastatur, gültige und ungültige Satzstände; Satz 1 speichern ohne Kennung, anderes Spiel bearbeiten, zurückkehren und auf zweitem Gerät fortsetzen; endgültige Beendigung erst mit gültiger Freigabe. Einzel und Doppel mit beiden Seiten als erster Bestätiger; fremder Spieler, zwei Spieler desselben Doppels, identische Kennung zweimal und eigener Helfer allein ablehnen; berechtigter außenstehender Helfer/Leitung allein sowie beteiligter Helfer mit Gegner oder anderem berechtigten Helfer/Leitung akzeptieren; zweiten Eingabebereich und Beschriftungen kontrollieren. Station beenden (jeweils Spielfeld UND Pausenraum): Abbrechen, falsche Kennung, Spieler ohne Rechte, berechtigter Helfer/Leitung, kein verbleibender Stationszugriff. Testturnier und Ergebnisse dokumentieren.
