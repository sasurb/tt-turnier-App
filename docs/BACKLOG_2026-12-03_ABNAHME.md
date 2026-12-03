# Backlog 03.12.2026 – Umsetzung und Abnahme

Basis: main f186119493454f5e0bbb6f08e432946df3eba8c3. Veröffentlichung erst nach erfolgreicher Abnahme; dieser Entwicklungsbranch löst keinen Webspace-Upload aus.

## Paket 1 – begonnen, nicht abgeschlossen
- Spielerpool: Serienanlage schließt nach Erfolg nur ohne aktivierte Vereinsserie; persönliche Felder leeren, Verein und Fokus erhalten.
- Gemeinsames Spielerformular: Leistungsklasse optional direkt neben TTR. Geschlecht in den Standardangaben neuer Turniere; vorhandene Turniere können es über die Angaben aktivieren. Jahrgang bleibt eine wählbare Angabe (im Pool immer verfügbar), um vorhandene Datenschutz-/Turniereinstellungen nicht zu übergehen.
- Offen: Vereinsvorgaben für Kürzel/Farbe (dauerhaft und turnierweit konsistent), Einstufungsvorgaben in Einstellungen mit individueller Kontospeicherung inkl. Migration bestehender Spartenwerte.
- Abnahme: e2e/tests/backlog-paket1.spec.ts prüft Serienanlage im Testturnier, Vereinswechsel, Fokus, Reload und gespeicherte TTR-Werte. Lauf noch nicht bestätigt; zwei Leitungskonten erst nach Umsetzung der Einstellungen.

## Pakete 2–8
Noch nicht begonnen; gemäß Backlog nacheinander umsetzen und die jeweiligen Abnahmefälle prüfen.

## Zusatzpaket geschützte Eingabestationen
- Eigener Menüpunkt unter Turnierbetrieb, bisherigen Block oben im Leitstand entfernen; bestehende Rechte für Spielfeld/Pausenraum beibehalten.
- Kennungsfeld mit Augen-Schaltfläche und ohne Passwortgenerator; keine Kennung in URL oder QR-Code aufnehmen.
- Link/QR-Code kopieren/teilen für die gewählte Station.
- Beim Beenden Sitzung sicher schließen und selbst geöffnetes Fenster schließen; bei vom Browser nicht schließbaren Tabs sichere neutrale Abschlussansicht.
- Abnahme: Testturnier, Rollen-/Rechteprüfung, QR/Link in separatem Browserkontext, richtige/falsche Kennung, Ein-/Ausblenden, Beenden und keine verbleibenden Stationsrechte.
