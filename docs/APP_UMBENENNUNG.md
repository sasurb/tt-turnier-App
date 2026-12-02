# Umbenennung – tt-turnier-App

Auftrag vom 02.12.2026: sichtbarer Name exakt `tt-turnier-App`; neue öffentliche Adresse `https://saschaurban.de/tt-turnier-App/` (Groß-/Kleinschreibung beachten).

- Keine Änderung am Originalprojekt, an dessen Webpfad, Datenbanktabellen, Browserdaten oder Zugängen.
- Bestehende interne GPT-Identitäten bleiben absichtlich bestehen: Repository `sasurb/tt-turnier-gpt`, privater Serverordner `tt-turnier-gpt-server`, Tabellenpräfix `gpt_`, Browser-Namensräume und GPT-Android-Paketkennung. Keine Datenmigration erforderlich; Browserdaten bleiben auf derselben Origin.
- Der SFTP-Schutz verlangt für das öffentliche Ziel exakt `saschaurban/tt-turnier-App`. Secret `SFTP_ZIEL_WEB` vor der Veröffentlichung entsprechend aktualisieren. Die übrigen Secrets unverändert lassen.
- Den alten öffentlichen Ordner nicht vorab umbenennen oder löschen. Nach erfolgreich geprüftem Upload an die neue Adresse richtet der Workflow im markierten alten Ordner eine 307-Weiterleitung ein, einschließlich Query. Alte Dateien bleiben für die Rückkehr erhalten. Keine Umleitung des Originalpfads. Alte Android-Testbuilds mit alter API-URL müssen aktualisiert werden.
- Web, Android und Windows erhalten den neuen sichtbaren Namen; Android/Java verwenden ausschließlich die neue Online-API. Interne Protokollkennung `tt-turnier` bleibt aus Kompatibilitätsgründen erhalten.
- Vor Freigabe: vollständige CI, neue Adresse, alter Pfad inkl. Query und Hash-Links, Versionsdatei, API HTTP 200, vorhandene GPT-Konten und Turniere, neue und alte QR-Codes, Service Worker und Offline-Daten, Android/Windows-Pakete. Kein Produktivnachweis vor tatsächlichem Deployment.

Status: Quellcode und Workflow vorbereitet; kein Merge und kein SFTP-Upload in diesem Arbeitsschritt.
