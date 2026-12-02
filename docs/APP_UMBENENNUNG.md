# Umbenennung – tt-turnier-App

Auftrag vom 02.12.2026: sichtbarer Name `tt-turnier-App`, öffentliche Adresse `https://www.saschaurban.de/saschaurban/tt-turnier-app/`, Repository `sasurb/tt-turnier-App`.

- Betreiber hat SFTP_ZIEL_WEB bereits geändert. Repository über Settings → General → Repository name umbenennen, nicht neu anlegen. Deployment prüft Repository-ID 1479525671 und neuen Namen; nur main, vollständige Tests, exakte Web-/Server-Zielpfade und Eigentumsmarkierungen.
- Reiner Testbetrieb: keine alten Spiele oder QR-Codes zu erhalten. Keine Weiterleitung, keine Altpfadprüfung, keine automatische Löschung. Nach erfolgreicher Veröffentlichung kann ausschließlich der alte öffentliche Ordner `saschaurban/tt-turnier_gpt` entfernt werden.
- Original-App `saschaurban/tt-turnier/` und Original-Repository `sasurb/tt-turnier` unangetastet lassen.
- Private Serveridentität `tt-turnier-gpt-server`, Tabellenpräfix `gpt_`, Browser-Namensräume und Android-Paketkennung unverändert, damit die technische Abgrenzung erhalten bleibt. Keine automatische Löschung vorhandener Konten oder Daten.
- Neue Adresse, API, Rollen, Offline-Builds und Gerätebetrieb prüfen. Alte Test-APKs durch neue Builds ersetzen.

Status: Quellcode vorbereitet. Repository-Umbenennung durch Betreiber und geprüfte Veröffentlichung noch ausstehend.

## Verifizierter Stand nach Repository-Umbenennung

Repository-ID 1479525671 und Name sasurb/tt-turnier-App per GitHub bestätigt. PR 20 auf main umgestellt, enthält PRs 15–19. Build Android/Windows erfolgreich; Lauf 46890447102: 191/194 Browsertests bestanden, drei Fehler ausschließlich am veralteten erwarteten Quellcode-Link in etappe17.spec.ts. Erwartung auf tatsächlichen neuen Repository-Pfad korrigiert, keine Prüfung entfernt. Erneute CI erforderlich. Veröffentlichung und Löschung des Altordners noch nicht erfolgt.

## Verbindliche Pfadkorrektur (Betreiber, 02.12.2026)

Öffentliche Basis-URL exakt `https://www.saschaurban.de/saschaurban/tt-turnier-app/`; SFTP-Ziel `saschaurban/tt-turnier-app` (klein geschrieben), vom Betreiber als angepasst gemeldet. Die zuvor genannte URL ohne zusätzliches Verzeichnis ist überholt. Repository- und sichtbarer App-Name `tt-turnier-App` bleiben unverändert. Deploy-Sicherheitsprüfung, Upload-Ziel, PHP-APP_URL, Kontaktlink und Java-/Android-Online-API gemeinsam angepasst. Interner Serverpfad, Präfix, Original-App und Markierungsdateien bleiben unverändert. Ein öffentlicher Test der neuen URL ist erst nach Upload möglich. Kein Merge/Upload in diesem Schritt. Wechsel zu www kann eine andere Browser-Origin bedeuten; lokale Daten werden nicht migriert (Testphase, laut Betreiber keine alten Spiele zu erhalten).
