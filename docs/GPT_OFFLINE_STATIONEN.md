# GPT – Offline-Zentrale und geschützte Eingabestationen

Auftrag vom 02.12.2026. Nur GPT-Repository und GPT-Daten; keine Änderung an Original-App, Originalkonten oder Originaldatenbank. Erweiterungen für Web/PHP und Java-Zentrale gleichwertig umsetzen und testen. Dies ist ein Entwicklungsauftrag, keine Behauptung, dass die neuen Funktionen bereits vorhanden sind.

## A – Downloadbare Offline-Versionen

Vorhanden: Android-Hülle mit Hotspot/LocalOnlyHotspot, Vordergrunddienst und Java-Kern; Java-Kern kann auch am PC als HTTP-Server laufen. Browser-Geräte treten im LAN per Adresse/QR bei. Die GPT-Releases sind derzeit leer. Die Android-CI liefert APK-Artefakte, dauerhaft installierbare Updates setzen einen stabilen GPT-Signaturschlüssel voraus.

- Android: eigenes applicationId (derzeit identisch mit Original), eigene ContentProvider-Authority, eigener Name und Datenspeicher, korrekte GPT-Online-Endpunkte und Links, keine Originaldaten, eigene Signatur/Updatefolge. Hotspot ohne WAN testen, lokale Geräte verbinden, WLAN-/App-QR, Hintergrundbetrieb, Wiederanlauf und Sicherung. iPhone/iPad als Browser-Clients; iOS als Server nicht versprechen.
- Windows-Laptop/PC: portables ZIP mit passender Java-Laufzeit, kern.jar, gebauter GPT-Web-App, Start-/Stop-Anleitung, separatem Datenordner und festen Startskripten; keine Entwicklungswerkzeuge/Internet für Betrieb erforderlich. Reiserouter ohne WAN, Geräte müssen sich gegenseitig erreichen; privates LAN, Firewall-Freigabe nur lokal, kein Internet-Portforwarding. QR/Adresse der Zentrale, Zugriff der Leitung am lokalen Gerät, Ergebnisse von anderen Geräten, Sicherung und Wiederstart testen.
- Online optional: Turnier übernehmen und zurückgeben ausschließlich zum GPT-Server; keine Original-API. Mail deaktiviert belassen. Keine unkontrollierte Synchronisation. Release erst nach Build-, Geräte- und Mehrgeräteprüfungen.

## B – Spielfeld (Ergebniseingabestation)

- Leitung/Helfer können die Station freigeben. Eigene minimierte Vollbildoberfläche ohne normale Navigation und ohne allgemeines Leitungs-/Helfer-Token auf der Station. Aufruf und Verlassen nur mit gültiger Leitungs-/Helferkennung für dieses Turnier; serverseitig getrennte Station-Berechtigung, serverseitige Prüfung bei jeder Aktion, keine Umgehung durch URL, Reload oder manipulierte Requests.
- Ausschließlich aktuell laufende Spiele (mit Tisch, Konkurrenz, Paarung, ggf. Teilspiel) anzeigen, automatisch aktualisieren. Spieler wählen ihr Spiel und erfassen Ergebnis mit bestehender Satzlogik. Vor Abschluss beide beteiligten Spielerkennungen prüfen; keine fremden oder doppelten Kennungen, keine Speicherung/Klartextprotokollierung. Erst nach gültiger Doppelbestätigung und serverseitig atomarem Abschluss gilt das Spiel als beendet; Tisch nach bestehender Tischlogik freigeben und Station zurück zur Liste. Kein paralleles Überschreiben bereits abgeschlossener Ergebnisse; Fehler verständlich melden, Wiederholungen idempotent.
- Mannschaft/Doppel/Mixed: Freigaberegel für die beiden Seiten (alle Spieler vs. je ein berechtigter Vertreter) vor Umsetzung konkretisieren; bestehende Sonderfälle, Aufgabe, Abbruch, feste Satzzahl und Mannschaftsbegegnungen berücksichtigen.
- Beenden-Knopf öffnet Kennungseingabe; nur gültige Leitungs-/Helferkennung beendet Stationsmodus und versucht Browser-Vollbild zu verlassen. Browser/OS können Vollbild extern verlassen (Escape, Gesten, Tab schließen); reine Webseite kann dies nicht technisch verhindern. Stationsmodus bleibt unabhängig vom sichtbaren Vollbild gesperrt; für echte Gerätesperre Android-App-Pinning/verwalteter Kiosk bzw. iOS geführter Zugriff/PC-Kiosk.

## C – Pausenraum (Pausenstation)

- Freigabe und Beenden nur Leitung/Helfer mit turnierbezogener Kennung. Leitung legt vor Freigabe maximale Pausendauer fest. Stationsoberfläche wie B, ohne normale Navigation.
- Spieler identifiziert sich mit Kennung, wählt 5/10/15/30 Minuten oder freie Dauer im erlaubten Bereich; Bestätigung durch erneute Kennungseingabe. Nicht erlaubte Schnellwahl deaktivieren, Maximaldauer zusätzlich serverseitig erzwingen. Pause in bestehende Spielaufruf-/Verfügbarkeitslogik integrieren, Ablauf automatisch, Ende sichtbar. Bei laufendem Spiel keine automatische Tischfreigabe durch Pause.
- Mannschaftsführer kann mit eigener Kennung mehrere zu seiner Mannschaft berechtigte Spieler gleichzeitig auswählen und melden. Begleitpersonen für sich ohne Pausengrenze, für betreute Spieler gilt deren Maximaldauer; Zuordnung und Berechtigung zwingend serverseitig nachweisen, keine pauschale Berechtigung für fremde Spieler. Prüfen, ob bestehendes Rollenmodell diese Zuordnungen bereits vollständig abbildet.
- Offen: Umgang mit Verlängerung/erneuter Pause, Pause während laufendem Spiel oder bereits erfolgtem Aufruf, vorzeitige Rückkehr und Leitungsübersteuerung. Vorschlag: vorzeitige Rückkehr jederzeit, Verlängerung nur innerhalb der ursprünglich freigegebenen Maximalzeit, laufende Spiele beenden/Leitung entscheidet. Keine stillschweigende fachliche Festlegung.

## D – Abnahmekriterien

PHP- und Java-API-Tests, parallele Eingaben und atomare Bestätigung, falsche/fremde Kennungen, Rechteumgehung, Reload/Navigation, Verbindungsabbruch und Wiederanlauf, Dauergrenzen, Ablauf/Spielaufruf, Mannschaftsführer/Begleiter-Zuordnung, keine Geheimnisse in URLs/Logs/Screenshots. Geräte 320px, Smartphone/Tablet Hoch-/Querformat, PC, hell/dunkel; realer Android-Hotspot und Reiserouter ohne Internet mit mindestens zwei Clientgeräten. Stationen erst nach vollständiger fachlicher und technischer Abnahme freigeben.

## Erstes technisches Offline-Teilpaket

Eigene Android-Paketkennung, Teilen-Provider, Name und Beenden-Aktion; Java-Kern standardmäßig ausschließlich GPT-API, Original-/Fremd-URL und HTTP-Weiterleitungen werden abgelehnt. Nur der explizite lokale PHP-Kerntest darf seine Loopback-Testadresse verwenden. Windows-CI baut ein portables ZIP mit Java-Laufzeit (Windows x64), lokalem Server, Web-App und Startskript; Smoke-Test mit lokalem HTTP. Noch kein veröffentlichtes Release, kein realer Hotspot-/Reiserouter-Test. Signatur und Mehrgeräteabnahme bleiben offen.

## Build-Nachweis 02.12.2026

Commit 24d1ccd: Windows-x64-Paket [46879452776](https://github.com/sasurb/tt-turnier-App/actions/runs/46879452776) einschließlich lokalem HTTP-Smoke-Test erfolgreich; Android-APK [46879452656](https://github.com/sasurb/tt-turnier-App/actions/runs/46879452656) erfolgreich. Java-Kern/Integration in 46879452576 erfolgreich. Browser 193/194, verbleibende Kontoseite 320px. Keine Veröffentlichung, kein realer Netzwerktest. Eingabestationen weiterhin spezifiziert, nicht implementiert.
