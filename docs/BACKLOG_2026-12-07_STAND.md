# TT-Turnier-App – Backlog-Stand 07.12.2026

**Grundlage:** Prüfauftrag vom 05.12.2026 („konsolidiertes Backlog und unabhängiger Prüfauftrag“) und `docs/BACKLOG_2026-12-03_ABNAHME.md`. Beide Dateien bleiben als Historie erhalten. Diese Fassung hält fest, was am 07.12.2026 umgesetzt wurde und was offen bleibt.
**Ausgangsstand:** `main` @ `34e18de` (nach PR #30 „PIN-Bremse“, Bezeichnung „Kennung“).
**Arbeitsbranch:** `app/backlog-07-12`.

## 1. Am 07.12.2026 umgesetzt

| ID | Anforderung | Umsetzung | Tests |
|---|---|---|---|
| N-01 | Leitstand: offene Spiele scrollbar wie die Spielerliste | `Leitstand.svelte`: Bereich `ls-spiele-scroll` (max. 40rem, eigener Scrollbereich) für „Offene Spiele“ und „Ergebnisse“ | Browser: `leitstand.spec.ts`, `desktop.spec.ts` (Gesamtlauf) |
| N-02 | Leitstand feste Aufteilung: Menü (einklappbar), Spieler (einklappbar), Tische, offene Spiele | Ab 1100 px immer nebeneinander; Spielerliste immer links (Option „rechts“ entfernt); Tablet/Handy untereinander, weil sonst waagerechte Scrollbalken entstehen | Gesamtlauf Browser |
| N-03 | Teilnehmer in mehreren Spalten | `SpielerTab.svelte`: Karten mit `column-width: 22rem` | `etappe21.spec.ts` prüft mehrere Spalten am PC, eine Spalte am Handy |
| N-04 | Knopf „Aus Spielerpool hinzufügen“ | `texte.ts` | `etappe12.spec.ts`, `etappe21.spec.ts` |
| N-05 | „Online-Anmeldung einrichten“ und „Online-Anmeldungen“ als Tabs | `AnmeldungTab.svelte`: Tabs „Anmeldungen“ / „Einrichten“ (`anm-tab-liste`, `anm-tab-einrichten`) | `etappe9`, `etappe11`, `backlog-paket2`, `wertung` |
| N-06 | „Teilnehmer je Konkurrenz“ tauscht den Platz mit „Online-Anmeldungen“ | `TurnierAnsicht.svelte` | Gesamtlauf |
| N-07 | Automatische Eingangsbestätigung | Entscheidung 07.12.: im Double-Opt-In integriert. Betreff „Bitte bestätigen: Anmeldung eingegangen – …“, erster Satz „ist bei uns eingegangen“; ohne Mail auf dem Bildschirm | `ApiTest.php`, `backlog-paket2.spec.ts` |
| N-08 | Bestätigungsmail nach Übernahme, Text anpassbar | Route `POST anmeldung.uebernahme_mail`; Text je Gerät/Turnier gemerkt, ohne Links/Adressen; Drosselung 3/Anmeldung/Tag, 300/Turnier, 400/Sparte, 3000/Server | `ApiTest.php` (10 Prüfungen), `etappe18.spec.ts` |
| N-09 | Ohne E-Mail-Adresse: Text für WhatsApp | Entscheidung 07.12.: ohne Telefonnummer. `wa.me/?text=` und „Text kopieren“; auch, wenn der Server keinen Mailversand hat | `anmeldungBestaetigung.test.ts` |
| N-10 | Mannschaften: Übernahme an Mannschaftsleitung, Block in der Liste | Mail an die meldende Person mit Mannschaft und Spielernamen, keine Kennungen (Entscheidung 07.12.); Block `anmeldung-mannschaften` nach Konkurrenz und Name | `etappe18.spec.ts`, `anmeldungBestaetigung.test.ts` |
| P4-PUNKTE | Punkttastatur 0–19, „>19“ → 20–39, „<19“ zurück | `ErgebnisDialog.svelte` (je Satz/Seite eigene Umschaltung, „+1“ ab 39) | `paket26.spec.ts` (neuer Test) |
| P5-TEAM | Spiel fortsetzen bei Mannschaftsbegegnungen | Entscheidung 07.12.: einzelnes Teilspiel. `teilFortsetzen` in `zustand.ts`; Begegnung wird wieder offen; beendete Begegnung an freien Tisch; K.-o. nur ohne laufendes/gewertetes Folgespiel | `spielFortsetzen.test.ts` (2 neue Tests) |
| N-11 | Leitstand-Ansicht (Spielerliste, Tischkacheln, Beleg-Automatik, Kopf, zwei Spalten, Tooltip „Planen“) | `Leitstand.svelte`, `TischFlaeche.svelte` (`kompakt`), `Kopf.svelte` + `kopfAblage.svelte.ts` + `KopfAblegen.svelte` | `leitstand-ansicht.spec.ts` (Handy, Tablet, PC), `leitstand.spec.ts` |
| DOK | Backlog „Pin“ → „Kennung“ | Diese Datei; Code seit PR #30 einheitlich „Kennung“ | – |

## 2. Weiterhin offen (nicht am Code entscheidbar)

- **Echtes iPad/iPadOS:** Offline-Neustart, Offline-Neuanlage, Synchronisation, Touch-Tischzuweisung (Leitstand, „Tische“). Der WebKit-Test der CI läuft nur mit dem Profil „iPhone 13“.
- **WebKit-Druck** von Urkunden und PDFs (Paket 8).
- **Paket 1:** Vereinsvorgaben auf neuem Gerät, Online-Anmeldung nach Konto- bzw. Skalenwechsel praktisch prüfen.
- **Rollen- und Mehrgeräteabnahme** Pakete 3, 5, 6, 7, 9 (dynamische Bestätigungsmatrix Kiosk, Doppel, Mannschaft, parallele Eingaben).
- **Strato-Ende-zu-Ende** mit Testkonten; `version.txt` gegen den Release-Commit prüfen. Mailversand bleibt in der Testphase aus – N-07/N-08 lassen sich dort erst mit SMTP prüfen.
- **Windows mit zwei Monitoren:** Beamer-Vollbild und Klickproblem.
- **Offene PRs** #16–#19, #22, #25, #29 einzeln gegen `main` abgleichen (nicht blind mergen).

## 3. Annahmen 07.12.2026

- „Immer“ dieselbe Aufteilung im Leitstand gilt ab 1100 px; darunter stehen die Bereiche untereinander.
- Der Bestätigungstext wird je Gerät und Turnier gespeichert, nicht auf dem Server.
- Links und Mail-Adressen sind im Bestätigungstext nicht erlaubt (wie bei „Zugang per Mail“).
- Ohne Mailversand auf dem Server wird auch bei vorhandener Adresse der WhatsApp-Text angeboten.
- Fortsetzen eines Teilspiels im K.-o. ist gesperrt, solange das Folgespiel läuft oder ein Ergebnis hat (kein automatisches Zurücksetzen wie beim Einzel).
- Haken „Beleg-Automatik“ je Tisch erscheinen nur bei eingeschalteter Beleg-Automatik. Wer einen Tisch ausnehmen will, schaltet erst ein und nimmt dann den Haken weg (hat die Automatik den Tisch schon belegt, hilft „Zurück“).
- Auf Wunsch kleiner als 44 px: Uhr/„Spieler ersetzen“ (36 px sichtbar, Antippfläche 44 px), Haken je Tisch (ca. 30 px Zeile) und das Konkurrenzfeld am Tisch (22 px, Antippfläche rund 40 px).
