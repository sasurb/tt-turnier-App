# Backlog 03.12.2026 – Umsetzung und Abnahme

Basis: main f186119493454f5e0bbb6f08e432946df3eba8c3. Veröffentlichung erst nach erfolgreicher Abnahme; dieser Entwicklungsbranch löst keinen Webspace-Upload aus.

## Paket 1 – begonnen, nicht abgeschlossen
- Spielerpool: Serienanlage schließt nach Erfolg nur ohne aktivierte Vereinsserie; persönliche Felder leeren, Verein und Fokus erhalten.
- Gemeinsames Spielerformular: Leistungsklasse optional direkt neben TTR. Geschlecht in den Standardangaben neuer Turniere; vorhandene Turniere können es über die Angaben aktivieren. Jahrgang bleibt eine wählbare Angabe (im Pool immer verfügbar), um vorhandene Datenschutz-/Turniereinstellungen nicht zu übergehen.
- Leistungsklassen und Wertungsskala aus Mein Konto in Turnier → Einstellungen verschoben; vorhandene Spartenwerte und bisherige Berechtigungen bleiben in diesem Teilstand erhalten. Eingabe von TTR zeigt automatisch die ermittelte Vereinsklasse bzw. geschätzte Hobbystufe, ohne dass ein eigener Klassenbegriff nötig ist.
- Vereinsvorgaben: Kürzel (1–5 Buchstaben/Ziffern), acht kontrastreiche Farben, Vorschlag beim Anlegen und Wiederverwendung auf dem Gerät; im Turnier durch Leitung als Ereignis gespeichert und für gemeinsame Teilnehmer-/Leitstandansichten geräteübergreifend verwendet. Bestehende automatische Kürzel bleiben als Rückfall. Unit- und Browserabnahme erweitert, noch nicht bestätigt.
- Individuelle Vorgaben: PHP-Kontospeicher mit Übernahme der bisherigen Spartenvorgaben, getrennt von Kasse und gemeinsamer Alt-Skala; zwei Leitungskonten im API-Test prüfen. Lokale Zentrale behält ihren Ein-Konto-Speicher. Cache pro Konto; Änderungen am Online-Konto benötigen Verbindung. UI und Test noch nicht abgenommen.
- Offen: Vereinsvorgaben auf neuen Geräten außerhalb des bereits synchronisierten Turniers; persönliche Skala auch verbindlich für die öffentliche Online-Anmeldung des jeweiligen Turniers festlegen; praktischer Test mit zwei Leitungskonten.
- Abnahme: e2e/tests/backlog-paket1.spec.ts prüft Serienanlage im Testturnier, Vereinswechsel, Fokus, Reload und gespeicherte TTR-Werte. Erster CI-Lauf 47107817645: Smartphone bestanden, Tablet/PC an mehrdeutigem Dora-Testselektor bei gemeinsamem Pool gescheitert; Selektor auf jeweiligen Verein eingegrenzt (4b28e70). App-Typprüfung/Build, PHP 8.1/8.3, Zwei-Geräte-Test und Java-Zentrale bestanden. Neuer Lauf und Abnahme der verschobenen Einstellungen noch ausstehend; zwei Leitungskonten erst nach Umsetzung der individuellen Speicherung.

### Weiterentwicklung und Prüfung

Status: **Teilweise getestet**. Der Pull Request [#27](https://github.com/sasurb/tt-turnier-App/pull/27) bleibt die Grundlage. Die Freigabe zur Veröffentlichung steht aus.

- Vereinsvorgaben werden im jeweiligen Leitungskonto gespeichert. Ein neues Gerät erhält sie beim Laden der Kontovorgaben. Änderungen ohne Netz bleiben dem Konto zugeordnet und gehen bei wiederhergestellter Verbindung an die Zentrale bzw. den PHP-Server. Bisherige lokale Vorgaben bleiben als Vorschlag verfügbar.
- Im Turnier verwenden Teilnehmerliste, kompakte Spielerliste und Tischdarstellung die synchronisierten Vorgaben. Bei gleichzeitig vergebenen gleichen Kürzeln bleibt die Farbe des jeweiligen Vereins erhalten. Die Darstellung vergibt das Kürzel alphabetisch an einen Verein und bildet für den anderen ein eindeutiges Kürzel.
- Feldvergleich: Spielerpool und Turnier verwenden dasselbe Formular für Vorname, Nachname, Verein, Kürzel, Farbe, TTR, geschätzte Einstufung, Leistungsklasse, Geschlecht und Jahrgang. Im Pool stehen alle Datenfelder zur Verfügung. Beim Turnier gelten die gewählten Teilnehmerangaben, damit bereits gespeicherte Turniere ihre bisherige Datenerfassung behalten. Der Jahrgang bleibt dort wählbar. Im Turnier kann der Spieler zusätzlich im Pool gespeichert und für Konkurrenzen gemeldet werden.
- Die öffentliche Einzelanmeldung verwendet die persönliche Skala des anlegenden Leitungskontos. Wenn dieses Konto keine Skala gespeichert hat, greift die bisherige Spartenskala. Bewusst gespeicherte Standardwerte gelten als persönliche Entscheidung. Diese Zuordnung verhindert, dass die öffentliche Einstufung von der jeweils zuletzt beteiligten Leitung abhängt. Bereits gespeicherte Konkurrenzgrenzen bleiben bei Skalenänderungen erhalten.
- Betroffen sind `app/src/lib/klassen.svelte.ts`, die Vereinsdarstellung und Spielerformulare, die öffentliche Einstufung, `shared/protokoll.ts`, PHP `Api.php` und `Anmeldung.php` sowie Java `Zentrale.java`. Die Tests liegen in `e2e/tests/backlog-paket1.spec.ts`, `app/src/lib/spielerliste.test.ts`, `server-php/tests/ApiTest.php` und `KernTest.java`. Die Commits zum Arbeitspaket stehen im Pull Request.
- Lokale Prüfung mit isoliertem PHP/SQLite-Server und Chromium: Serienanlage, Vereinswechsel, Fokus und gespeicherte Werte, anderes Gerät mit neuem Turnier, Offline-Erfassung und Abgleich, persönliche Skala in zwei getrennten Browserkontexten. Alle sechs Fälle (zwei Abläufe je Handy, Tablet und PC) bestanden. Die gezielten Regressionen für Wertung, Mailversand, Leitstand und Kasse bestanden in einem separaten Lauf auf denselben drei Formaten. Ein erster lokaler Maillauf scheiterte am vom Testserver abweichenden Ordner für Testmails. Mit übereinstimmendem Verzeichnis war der Lauf erfolgreich.
- PHP/SQLite: 659 Prüfungen bestanden, einschließlich Kontotrennung und öffentlicher Skala. Java mit PHP-Abgleich: 217 Prüfungen bestanden. Typprüfung ohne Warnungen und 351 App-Tests erfolgreich, zwei reguläre Integrationsprüfungen im Standardlauf übersprungen.
- GitHub-Ausgangsläufe für `15386eb`: [PR](https://github.com/sasurb/tt-turnier-App/actions/runs/47114048708), [Push](https://github.com/sasurb/tt-turnier-App/actions/runs/47114062848). [Windows](https://github.com/sasurb/tt-turnier-App/actions/runs/47114062847) und [Android](https://github.com/sasurb/tt-turnier-App/actions/runs/47114062979) waren für den Ausgangscommit erfolgreich. Für den Folgecommit die [aktuellen Actions](https://github.com/sasurb/tt-turnier-App/actions) prüfen.
- Ausstehend sind ein vollständiger CI-Durchlauf auf dem Folgecommit, WebKit und die Abnahme auf den vorgesehenen Plattformen. Der lokale Playwright-Browserdownload war blockiert, Chromium wurde über ein lokales Paket ausgeführt. Die Testdaten lagen ausschließlich auf dem isolierten Testserver.

## Paket 2 – Zugänge, Teilen und öffentliche Anmeldung

Status: **Teilweise getestet**, keine Freigabe zur Veröffentlichung.

- „Zugänge“ bündelt die Hinweise im aufklappbaren Infoblock. Der Reiter erklärt auch bei rein lokalen Turnieren die Einschränkung für öffentliche Links. Ansichts- und Anmeldelinks werden getrennt angezeigt und kopiert. Geräte mit Teilen-Funktion können das jeweilige Ziel teilen. Die Konto-Einladung zeigt die Voraussetzung eines bestehenden Kontos und ist für die lokale Zentrale ausgeblendet.
- „Zum Turnier anmelden“ steht bei geöffneter Online-Anmeldung oberhalb von „Mitmachen“ in der Zuschaueransicht. Die Links führen im richtigen Turnier direkt zum Einzel- bzw. Gruppenformular. Der Rollenhinweis für Kennungen bleibt bei geschlossenem Abschnitt sichtbar.
- Die Freigabe je Konkurrenz lässt sich in „Zugänge“ und in der Konkurrenz umschalten. Beide Einstiege verwenden denselben PHP-Datenstand. Die übergeordnete Öffnung des Turniers bleibt unter „Teilnehmer → Online-Anmeldungen“. Diese Entscheidung erhält Meldeschluss, Versandvoraussetzungen und Bestandsanmeldungen. Beim Schließen einer Konkurrenz bleiben bereits bestätigte Meldungen bestehen. Eine noch ausstehende Bestätigung weist dort keinen neuen Startplatz zu.
- Betroffen sind `TurnierAnsicht.svelte`, die Komponenten für Konkurrenz, Zugang und Anmeldung, `shared/protokoll.ts` sowie PHP `Api.php` und `Anmeldung.php`. Automatisierte Abnahmefälle stehen in `e2e/tests/backlog-paket2.spec.ts` und `server-php/tests/ApiTest.php`.
- 664 PHP-Prüfungen mit SQLite bestanden. Geprüft sind die Rechte der Leitung, beide Wege zum Speichern der Freigabe auf denselben Datenbestand und die Ablehnung neuer Einzel- und Gruppenmeldungen für eine geschlossene Konkurrenz. Der Browserablauf bestand auf Smartphone, Tablet und PC. Weitere geprüfte Abläufe decken Wertung, Leitstand, Kasse und Mailversand ab. Prüfung ohne Mailversand und WebKit stehen aus.
- [GitHub Actions](https://github.com/sasurb/tt-turnier-App/actions) zeigen die vollständigen Testläufe je Commit.

## Paket 3 – Mannschaftsleitung, Check-in und Helfer

**Ergänzung vom 04.12.:** Einzel- und Gruppenmeldungen können ohne E-Mail im Browser bestätigt werden. In diesem Fall liefert der Server nach der Registrierung ausschließlich an die anmeldende Person einen zufälligen Statuslink. Das bloße Öffnen bestätigt die Anmeldung nicht. Die bisherige Bestätigung per Mail bleibt bei angegebener Adresse bestehen. Das PHP-Formular kann auch ohne eingerichteten Mailversand geöffnet werden. Doppelpartnereinladungen per E-Mail setzen weiterhin die bestätigte Adresse der meldenden Person voraus. Eine Paarmeldung ohne E-Mail ist über die Gruppenanmeldung möglich.

**Ergänzung vom 04.12.:** Berechtigte Turnierleitungen können nach dem Check-in die persönliche PIN direkt ausgeben, kopieren und ausblenden. Die bestehende serverseitige PIN-Verwaltung legt bei Bedarf den Zugang an. Ein gesperrter Zugang wird nicht neu ausgegeben. Der Handytest mit PIN-Ausgabe, Kopieren und Anmeldung in einem separaten Profil war erfolgreich. Weitere Browser und die granularen Helferrechte bleiben gesonderte Abnahmefälle.

Status: **Teilweise getestet**, keine Freigabe zur Veröffentlichung.

- Der Check-in schlägt die Spieler der ausgewählten Mannschaft vor. Hat eine Mannschaft eine Führung, werden die Spieler aller von dieser Person geführten Mannschaften vorgeschlagen. Doppelungen und Begleitpersonen sind bei der Übernahme ausgeschlossen. Die Laufzettelprüfung in `e2e/tests/etappe18.spec.ts` bestätigt auf Handy, Tablet und PC, dass bei zwei vorgeschlagenen Spielern nach Abwahl zunächst genau einer als anwesend erfasst wird. Danach wird der zweite Spieler eingecheckt.
- Betroffen ist `app/src/lib/ui/turnier/KasseTab.svelte`. Zum Abschluss gehören weiterhin optionale Mailadressen, Kennungsausgabe, Pausen für Spieler einer betreuten Gruppe, automatische Anwesenheit und Startgeld beim Spielstart sowie die fünf getrennten Helferrechte.

## Paket 4 – Spielnummern und Ergebnisse

Status: **Teilweise getestet**, keine Freigabe zur Veröffentlichung.

- Spielnummern werden im Turnier in der Reihenfolge des Einspielens der Spielplandaten fortlaufend vergeben. Die Anwendung zeigt sie in der Spiel- und Tischauswahl, am Kiosk, auf Spielzetteln, in Gruppenplänen und im K.-o.-Ausdruck. Tischwechsel und Ergebniskorrekturen verändern die Nummer nicht. Die Darstellung beginnt bei 001. Bei mehr als 9.999 Spielen bleibt die Eindeutigkeit erhalten und die Anzeige wird länger.
- Die Ergebnisdarstellung nennt die eintragende Leitung oder den Helfer mit Namen. Eine einseitige Spielermeldung trägt keine Herkunftskennzeichnung. Nach Bestätigung erscheint „Von beiden Spielseiten bestätigt“. Konflikthinweise behalten ihre Funktion.
- Die normale Punkttastatur hat 20 Tasten für 0–19. Höhere Satzstände bleiben per Tastatureingabe erfassbar. Der getrennte Spielfeld-Kiosk hat seinen eigenen Zahlenbereich.
- Betroffen sind `zustand.ts`, `abfragen.ts`, Ergebnisdialog, Spielkarte, Tischübersicht und Druckansicht. Die neuen Unit-Tests in `spielnummer.test.ts` bestanden. Im Browser wurden Tippen und Antippen auf Handy, Tablet und PC geprüft, darunter 22:20. Die Druckprüfung im Browser zeigt die Spielnummer auf dem Spielzettel. Ein älterer Browser-Selektor für „Eingetragen“ wurde auf die Anzeige der benannten Turnierleitung aktualisiert. Der Wiederholungslauf bestand in 21 Browserprüfungen.
- Die vollständige Abnahme mit realen Rollen und die Prüfung des erneuten Fortsetzens folgen mit Paket 5.

## Paket 5 – Spiel fortsetzen und Spieler ersetzen

Status: **Teilweise getestet**, keine Freigabe zur Veröffentlichung.

- Der Ergebnisdialog bietet der Turnierleitung „Spiel fortsetzen“. Ist der vorige Tisch frei, wird er erneut belegt. Sonst kann ein freier Tisch gewählt oder die Zuordnung verschoben werden. Die bisherige Eingabe steht im Formular bereit und zählt in der laufenden Fortsetzung vorerst nicht als gewertetes Ergebnis. Vor dem Zurücksetzen laufender oder ausgewerteter K.-o.-Folgespiele zeigt der Dialog die betroffenen Begegnungen und verlangt eine eigene Bestätigung.
- „Spieler ersetzen“ steht in der Spielerliste des Leitstands. Der Einstieg führt mit vorausgewähltem Spieler in die Konkurrenz. Spieler, die bereits in derselben Einzelkonkurrenz gemeldet sind, werden als Ersatz abgewiesen. Im Doppel ist eine zweite Meldung als Ersatz zulässig, wenn der Spieler dadurch in keiner offenen Begegnung gegen sein eigenes Doppel antreten muss.
- Betroffen sind `zustand.ts`, das gemeinsame Protokoll, die Ergebnis- und Konkurrenzdialoge, der Leitstand sowie die Zeitprüfung in PHP und Java. Die Unit-Tests in `spielFortsetzen.test.ts` bestanden. Sie prüfen den freien bisherigen Tisch, gespeicherte Satzstände, unveränderte Spielnummer und die Bestätigung abhängiger Partien.
- Die Chromium-Prüfung mit isoliertem PHP/SQLite-Server bestand in sechs Fällen auf Handy, Tablet und PC. Sie deckt die Spielfortsetzung aus dem Ergebnisdialog und den bisherigen Kassen-/Ersatzablauf ab. Praktischer Doppeltest, weitere Rollenfälle und Fortsetzen einer Mannschaftsbegegnung sind offen.

## Paket 6 – Tischautomatik, Wartezeit und Turniertage

Status: **Erfolgreich getestet** in Chromium und der Wertungslogik.

- Die Leitung kann jeden Tisch von der Automatik ausnehmen. Manuelle Aufrufe bleiben möglich, auch über die Spielauswahl direkt am freien Tisch. Der bisherige Schalter am steuernden Gerät bleibt übergeordnet. Die Einstellung je Tisch wird mit dem Turnier synchronisiert.
- In den offenen Spielen markieren Wartezeiten das längste Viertel der wartenden Spielseiten. Jede identische Seite erscheint dafür einmal. Die kompakte Spielerliste markiert bis zu fünf Spieler mit der längsten gemessenen Wartezeit. Eine Pause zählt ab Beginn der Pause.
- Beim Tagesabschluss wird die Wartezeit eingefroren und es werden keine neuen Spiele aufgerufen. Aufgerufene oder laufende Spiele müssen zuerst beendet oder zurückgenommen werden. Der Start des nächsten Tages setzt Pausen und Wartezeiten zurück. Ergebnisse bleiben erhalten.
- Betroffen sind `abfragen.ts`, `zustand.ts`, `automatik.svelte.ts` und `Leitstand.svelte`. 24 Leitstand-Unit-Tests bestanden. Sie prüfen unter anderem zehn Minuten Wartezeit nach Pausenbeginn, ein Doppel mit dem am längsten wartenden einzelnen Spieler, erhaltene Ergebnisse beim Tageswechsel und manuelle Zuweisung bei ausgeschalteter Tischautomatik. Drei neue Browserfälle bestätigen an zwölf Wartenden die drei Zeitangaben neben Partien und fünf in der Spielerliste sowie den Tageswechsel.

## Paket 7 – Leitstand-Layout

Status: **Teilweise getestet**.

- Turnierfortschritt und Kennzahlen stehen gemeinsam oberhalb von Tisch- und Spielbetrieb. Der Fortschrittsbalken bleibt bei geschlossener Übersicht sichtbar. Ergebniskonflikte erscheinen bei mindestens einem Konflikt.
- Tischkopf zeigt Tischnummer, Status und Konkurrenz. Auf der Spielfläche im Leitstand entfällt die wiederholte Tischnummer. Start und Zurück stehen nebeneinander. Konkurrenzen lassen sich einzeln ein- und ausklappen.
- Die verfügbare Breite entscheidet, ob Tisch- und Spielbetrieb nebeneinander stehen. Einblenden der Spielerliste kann den Spielbetrieb unter die Tische verschieben. Getestet wird auf Handy, Tablet und PC in `e2e/tests/leitstand.spec.ts`.
- Die lokale Browserprüfung vor Integration des neuen Check-ins war auf allen drei Formaten erfolgreich (12 Fälle). Danach wurden ältere Automatiktests auf den ausdrücklich verlangten Check-in vor dem Aufruf ausgerichtet. Die Portierungsabnahme auf dem Stand vom 04.12. läuft separat.

## Paket 8 – Urkundendruck

Status: **Teilweise getestet**, keine Freigabe zur Veröffentlichung.

- Fünf Vorlagen stehen in der Druckansicht zur Auswahl: klassischer Vereinsrahmen, Schläger und Ball, Tisch in Draufsicht, Ballwechsel und Siegerpodest. Das ausgewählte Motiv erscheint sofort auf der konkreten Urkunde mit Turnier, Namen, Konkurrenz und Platzierung. Die Auswahl bleibt je Gerät und Turnier gespeichert.
- In der PDF-Prüfung wurde ein vorhandener Fehler gefunden: Die Druckregel für Teilnahme-Kennungen verbarg auch andere Druckansichten. Die Regel gilt nun nur bei einer angezeigten Kennungsliste.
- `druck.ts`, `DruckAnsicht.svelte`, `UrkundenMotiv.svelte` und `Zugaenge.svelte` enthalten die Änderung. `e2e/tests/etappe7.spec.ts` prüft alle Vorlagen mit demselben Endstand in Chromium auf Handy, Tablet und PC. Alle drei Abläufe bestanden. Fünf erzeugte PDFs enthalten je vier A4-Seiten mit Turnier-, Konkurrenz- und Platzierungsdaten. Vorschau und PDF-Ausgaben werden im CI-Artefakt der Oberflächenprüfung gesichert.
- Die fünf Vorlagen wurden zusätzlich mit langen Doppelnamen geprüft. Die Vorschau bestand auf Handy, Tablet und PC. Die fünf Desktop-PDFs haben je zwei A4-Seiten und enthalten nach Textprüfung alle vier Namen, Turniername sowie Platz 1 und 2. WebKit steht als eigenständige Druckprüfung aus.

## Zusatzpaket 9 – Geschützte Eingabestationen

Status: **Teilweise getestet**, keine Freigabe zur Veröffentlichung. Die gemeinsamen Zugangsänderungen aus Paket 2 wurden vorgezogen mit den Stationslinks weitergeführt.

- Der Menüpunkt „Eingabestationen“ ersetzt den bisherigen Stationsblock im Leitstand. Freigegebene Personen sehen je Station einen Link und einen QR-Code. Link und QR enthalten die Turnierkennung und den Modus. Kopieren und die verfügbare native Teilen-Aktion verwenden dieselbe Adresse.
- Spielfeld: kompaktere Ansicht sowie 30 Zahltasten mit Umschalten zwischen 0–29 und 30–59. Für die Eingabe beider Punktzahlen wählt man zuerst die Spielseite. Hohe manuelle Punktwerte lassen sich mit der Plus-Taste ergänzen. Auch Satzstände und der laufende Satz bei Aufgabe lassen sich per Antippen eingeben.
- Noch nicht spielentscheidende Sätze werden mit gültiger Stationssitzung und Versionsprüfung gespeichert. PHP und Java verlangen dafür keine persönlichen Kennungen. Das Ergebnisformular kann auf einem anderen Gerät mit den gespeicherten Sätzen starten. Die gemeinsame Wertungslogik weist widersprechende Ergebnisse zurück, solange gespeicherte Sätze vorliegen.
- „Station beenden“ öffnet in beiden Kioskvarianten einen Dialog mit verdeckter Kennung. Helfer benötigen im Spielfeld Ergebnis- oder Oberschiedsrichterrechte und im Pausenraum Spielaufrufrechte. Dies entspricht den derzeit verfügbaren Rechten für Pausen. Nach der serverseitigen Beendigung erscheint bei einem vom Browser nicht schließbaren Tab eine neutrale Abschlussseite. Andere Tabs desselben Browsers übernehmen diesen Zustand ebenfalls.
- 664 PHP-Prüfungen mit SQLite und 217 Java-Prüfungen mit realem PHP-Abgleich bestanden. Die gezielten Chromium-Prüfungen für den Satz- und Pausenablauf liefen auf Handy, Tablet und PC. Die erweiterte Menü-, QR- und Berechtigungsprüfung in `e2e/tests/station.spec.ts` bestand in sechs Browserfällen auf Handy, Tablet und PC.
- Offen bleiben die vollständige dynamische Bestätigung mit Helfer-, Leitungs- und Spielerrollen, die Reihenfolge der Kennungen, Doppel in allen Rollenfällen sowie die vollständige Abnahme paralleler und nachträglicher Eingaben. Die bisherigen beiden persönlichen Spielerkennungen gelten vorerst für den endgültigen Spielabschluss. Eine Freigabe mit von der Oberfläche vorgegebenen Rollen oder Identitäten aus dem Ergebnisformular wurde bewusst nicht zugelassen.
- Betroffen sind `Station.svelte`, die Komponenten unter `app/src/lib/ui/turnier`, `station.svelte.ts`, das gemeinsame Protokoll und die Wertungslogik sowie PHP `Api.php` und Java `Zentrale.java`.

### Verbindliche Anforderungen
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

## Zusatzpaket 10 – Praxisfeedback iPad, Check-in und Leitstand (03.12.2026)

Status: **Offen – Nutzerfeedback dokumentiert, noch nicht umgesetzt oder abgenommen.** Ergänzt die Pakete 1–3, 6 und 7; bestehende Anforderungen und Tests bleiben gültig.

### 10.1 – Vollständiger Offline-Einzelgerätebetrieb (Ergänzung Offline-Downloads)
**Teilumsetzung im Entwicklungsbranch (noch ohne Freigabe):** Die Web-App bietet bei bereits bekannter Serverinstallation und unterbrochener API-Verbindung „Neues Turnier“ als rein lokale Neuanlage an. Die Auswahl wird beim Verbindungswechsel nicht stillschweigend in ein Online-Turnier umgewandelt; fehlende Online-Verbindung blockiert das Anlegen im Online-Modus mit verständlicher Fehlermeldung. Die lokale Speicherung nutzt das bisherige Ereignis-/IndexedDB-Verfahren; die App weist darauf hin, dass keine automatische Online-Übernahme stattfindet. Browsertest `e2e/tests/gpt-start.spec.ts` simuliert Offline-API, lokale Anlage, Neustart und Wiederverbinden. **Noch offen:** vollständiger PWA-Neustart ohne WLAN auf realem iPadOS/WebKit sowie Auslosung, Ergebnisse, lokale Sicherung und Wiederherstellung; keine Freigabe allein durch den simulierten API-Test.
- Realer Nutzertest am iPad: Offline-Neuanlage nicht möglich. Turnier online angelegt, WLAN abgeschaltet, Auslosung und erste Spiele offline durchgeführt; nach Wiederverbindung wurden Ergebnisse auf den Server übertragen und waren online einsehbar. Das bestätigt diesen konkreten Ablauf, nicht sämtliche Offline-Funktionen.
- Installierte Web-App soll auch ohne Netz ein neues, vollständig lokal gespeichertes Turnier anlegen und durchführen können, ohne Serveranmeldung vorauszusetzen. Eindeutige Auswahl/Status des lokalen Modus, keine stillschweigende Umschaltung eines bestehenden Online-Turniers. Offline-Neuanlage, erneuter App-Start, Auslosung, Ergebnisse, lokale Sicherung und Wiederherstellung auf echtem iPad prüfen. Eine spätere optionale Online-Übernahme muss getrennt und konfliktfrei geprüft werden; lokale Daten nicht verlieren. Bereits funktionierende Online-Turnier-Synchronisation regressionsprüfen.

### 10.2 – Spielerpool und Konkurrenzen (Pakete 1/3/7)
**Teilumsetzung:** Dropdown-Mehrfachauswahl beim Spielerpool und standardmäßig eingeklappte Neuanlage bei vorhandenen Konkurrenzen auf dem Entwicklungsbranch umgesetzt. Die bisherige Funktion „Konkurrenzen zusammenlegen“ wurde unabhängig vom eingeklappten Formular wieder sichtbar gemacht. Browser-Regressionstests ergänzt; Ergebnisse des neuesten CI-Laufs noch abzuwarten.
- Bei der Übernahme aus dem Spielerpool, sofern Konkurrenzen existieren, Dropdown mit Mehrfachauswahl der Konkurrenzen anzeigen. Ausgewählte Spieler direkt in alle ausgewählten, zulässigen Konkurrenzen melden. Ohne Auswahl reine Übernahme weiterhin ermöglichen; bei fehlenden Konkurrenzen kein leeres Dropdown. Bestehende Regeln für Doppel, Mannschaften, Mehrfachmeldungen, Eignung und Dubletten beachten; keine unbemerkten Teilmeldungen.
- Im Abschnitt „Konkurrenzen“ den Bereich zum Anlegen neuer Konkurrenzen einklappbar machen. Standardmäßig geöffnet, solange keine Konkurrenz existiert; standardmäßig geschlossen, sobald Konkurrenzen existieren, damit die Spielermeldung im Vordergrund steht. Manuelles Öffnen/Schließen jederzeit möglich; keine Meldedaten verlieren.

### 10.3 – Touch-Tischzuweisung (Pakete 6/7)
- Nutzerfehler auf echtem iPad: Spiele lassen sich weder im Leitstand noch unter „Tische“ auf Tische ziehen. Beide Ansichten mit Touch/Pointer-Eingabe funktionsfähig machen; bestehende Mausbedienung erhalten. Scrollen und Ziehen dürfen sich nicht gegenseitig blockieren. Zusätzlich vorhandene direkte Tischwahl als zugängliche Alternative erhalten. Reale iPadOS-WebKit-/Touch-Prüfung in Hoch-/Querformat, freie/belegte Tische, Abbruch, Konflikte, keine doppelten Zuweisungen.

### 10.4 – Check-in und Spielaufruf (Pakete 3/6)
- Tischautomatik vergibt nur Spiele, deren beteiligte Spieler sämtlich eingecheckt sind (Einzel, Doppel, Mannschaftsteilspiele nach tatsächlicher Beteiligung). Nicht eingecheckte Spieler in Leitstand, Spielübersicht und Tischansicht sichtbar markieren. Auch bei mehreren Geräten und Offline-Replay dieselbe Regel anwenden.
- Turnierleitung darf auch nicht eingecheckte Spieler manuell aufrufen und einem Tisch zuweisen. Erst beim tatsächlichen Spielstart die beteiligten, bisher nicht eingecheckten Spieler automatisch einchecken; nicht schon beim Planen, Zuweisen oder Aufrufen. Bereits vorhandenen Check-in nicht überschreiben. Nutzerergänzung 04.12.2026: Bei Spielstart mit nicht eingechecktem Spieler nachfragen, ob das Startgeld gezahlt wurde, sofern Startgeld gefordert und noch nicht als bezahlt erfasst ist. Je betroffenen Spieler prüfen; ohne Startgeld oder bei bereits bestätigter Zahlung keine erneute Abfrage. Nur ausdrücklich bestätigte Zahlung nach bestehenden Kassenregeln erfassen; bei Nein bleibt die Forderung offen. Abbruch der Abfrage darf keine Zahlung oder Anwesenheit vortäuschen. Info-i/aufrufbarer Infokasten erklärt Ausnahme und automatische Anwesenheit.
- Abnahme: fehlender Check-in auf einer/beiden Seiten verhindert Automatik; manuelle Zuweisung und Aufruf möglich; Start setzt Check-in einmalig, Abbruch vor Start nicht. Bestehende Pausen-, Verfügbarkeits- und Berechtigungsregeln bleiben gültig.

### 10.5 – Schiedsrichter bei Tischzuweisung (Pakete 6/7)
- Bei Tischzuweisung unter „Tische“ Helfer zusätzlich zu allen vorhandenen Optionen anbieten (z. B. ohne Schiedsrichter, verfügbarer Spieler). Dieselbe Auswahl auch bei Zuweisung im Leitstand bereitstellen; gemeinsame Fachlogik und Auswahlkomponente bevorzugen.
- Wenn ein Spieler als Schiedsrichter gewählt werden soll, den Verlierer der vorherigen Partie am betreffenden Tisch vorrangig vorschlagen, sofern er weder spielt noch aufgerufen ist und sonstige Verfügbarkeitsregeln erfüllt. Bei Doppel/Mannschaft, mehreren geeigneten Verlierern oder keinem geeigneten Kandidaten vorhandene Auswahlregeln erhalten; nicht ungefragt mehrere Personen verpflichten. Vorschlag bleibt änderbar.
- Abnahme: Helfer auswählbar, bestehende Optionen unverändert, Verlierer bei Eignung zuerst, bei laufendem/aufgerufenem Spiel kein Vorschlag, identische Auswahl im Leitstand und unter Tische, keine Doppelbelegung durch Parallelzugriffe.

### 10.6 – Spielerbezogene Planung im Leitstand (Paket 7)
- **Umsetzung vom 04.12.:** Über das Uhrensymbol in der Spielerliste lässt sich je Spieler ein Datum mit Uhrzeit für die nächste automatische Zuteilung speichern und entfernen. Die Zeit bezieht sich bei der Eingabe auf das Gerät und wird als UTC-Zeit im Turnier synchronisiert. Die automatische Tischwahl und das Nachspielen der Ereignisse berücksichtigen sie. Die Planung ändert weder angesetzte Spiele noch bereits laufende Aufrufe. Diese Begegnungen erscheinen zur Prüfung im Dialog. Eine manuelle Tischzuweisung bleibt zulässig.
- Die Unit-Prüfung deckt Ablaufzeit, manuelle Zuweisung und Löschen ab. Die praktische Prüfung von Dialog, Hinweis und Entfernen der Planung erfolgt in `leitstand.spec.ts`.
- Zusätzlich zur bestehenden Spielplanung je Spieler einen Button mit Uhrensymbol und verständlichem Tooltip/Touch-Hinweis anbieten. Spielerbezogenen Planungsablauf mit vorausgewähltem Spieler öffnen. Nutzerentscheidung vom 04.12.2026: Ausschließlich die Verfügbarkeit des Spielers planen, nicht seine einzelnen Spiele. Beispiel: Spieler erst ab 14:30 Uhr wieder aufrufbar. Die geplante Nichtverfügbarkeit bei der automatischen Spiel-/Tischvergabe berücksichtigen; bestehende Spielplanung und Termine nicht unbeabsichtigt ändern. Konflikte mit bereits geplanten oder aufgerufenen Spielen sichtbar machen. Konkrete Eingabefelder und Regeln für manuelle Übersteuerung sind noch nicht ausdrücklich festgelegt.

### 10.7 – Darstellung (Paket 7)
- Ständig sichtbaren Fußbereich „Darstellung“ entfernen; automatische Anpassung an System/Display beibehalten. Bestehende responsive Darstellung, Kontrast, Zugänglichkeit und Systemwechsel prüfen. Keine sonstigen Fußbereichsinhalte entfernen.

### 10.8 – Öffentliche Online-Anmeldung (Paket 2)
- Bereits erfassten Punkt nicht doppelt anlegen: öffentliche Online-Anmeldung mit Freigabe je Konkurrenz und zentral unter „Zugänge“, separatem Anmeldelink und bestehenden Anmelderegeln weiterführen und abnehmen. Noch nicht freigegeben. Nicht mit dem Online-Login eines Leitungskontos oder Offline-Neuanlage verwechseln.

### 10.9 – Bedienungsblocker nach Beamer-/TV-Vollbildanzeige (Priorität hoch)
- Nutzerbericht Desktop: Im Browserfenster auf rechtem Monitor reagieren Automatik-Schalter, Einstellungszahnrad, Spielerpool, „Meine Turniere“ und Einträge des geöffneten Namens-Dropdowns nicht auf Mausklick. Verschieben desselben Tabs in eine andere Browserinstanz auf dem linken Monitor stellt Bedienbarkeit wieder her. Zuvor war im problematischen Browser die Vollbildanzeige für Beamer/TV geöffnet. Zusammenhang vermutet, Ursache unbestätigt; Monitor allein nicht als Ursache festlegen.
- Reproduktion: Chrome/Windows mit zwei Monitoren, Live-/Beameransicht öffnen, Vollbild betreten/verlassen, zur Turnierleitung zurückkehren, Tab/Fenster verschieben; auch Fensterwechsel, unterschiedliche Skalierung, Escape/F11, Popups und Klicks/Touch/Tastatur prüfen. DOM-Overlay, Pointer-Events, Dialog/Backdrop, Fokus-/Fullscreen-Zustand, Listener/Cleanup, Browser-/Fensterzustand und ggf. Hardwarebeschleunigung als Hypothesen untersuchen. Nicht ohne Reproduktion eine Ursache behaupten.
- Abnahme: sämtliche genannten Steuerelemente nach Live-Ansicht und Vollbildwechsel auf beiden Monitoren zuverlässig bedienbar, ohne Browserwechsel; keine Regression der Beameransicht oder normalen Navigation. Reale Mehrmonitorprüfung zusätzlich zu automatisierten Browserprüfungen.

**Abnahme und Veröffentlichung:** Neue Anforderungen in bestehende Entwurfs-PR-Arbeit einordnen; keine Freigabe, kein Merge auf main und kein produktiver Upload allein durch diesen Backlog-Eintrag. iPadOS- und Mehrmonitor-Praxisprüfungen explizit dokumentieren.


## Zusatzanforderung 11 – Nachrichten: optionale E-Mail bei öffentlicher Einzelanmeldung

- Umsetzungsspezifikation und Abnahmekriterien: [GitHub-Issue #28](https://github.com/sasurb/tt-turnier-App/issues/28).
- Die E-Mail ist freiwillig; eine separate, nicht vorangekreuzte Einwilligung regelt die weitere Nutzung für turnierbezogene Spielaufrufe, Turnieraufrufe und Nachrichten.
- Ohne zusätzliche Einwilligung automatische Löschung 28 Tage nach dem tatsächlichen Turnierende. Mit Einwilligung Widerruf und Löschantrag per E-Mail oder App-Nachricht ermöglichen; datenschutzrechtliche Speicherbegrenzung beachten.
- Status: **Teilweise getestet**. Im Einzelanmeldeformular ist die turnierbezogene Einwilligung freiwillig und zunächst abgewählt. Die ausdrückliche Bestätigung über den E-Mail-Link aktiviert sie. Fassung, Auswahl, Bestätigungszeitpunkt und Herkunft werden gespeichert. Die bestehende separate Auswahl für Ankündigungen der Sparte ist davon unabhängig.
- Der persönliche Anmeldelink ermöglicht das Entfernen der E-Mail und den Widerruf in der App, ohne den Startplatz zu streichen. Die Turnierleitung kann einen verifizierten Antrag zusätzlich über die Anmeldeliste bearbeiten. Kontaktmöglichkeiten sind auf der Anmeldeseite verlinkt; bei fehlender Mail bleibt die Anmeldung im Browser möglich. Die Löschung vermerkt Zeitpunkt und Herkunft und räumt nicht mehr benötigte wartende Turniermails auf.
- Die PHP-Wartung entfernt E-Mails ohne bestätigte Einwilligung nach 28 Tagen bezogen auf das gespeicherte Ende bzw. den bestätigten Abschluss. Eine Verlängerung wird berücksichtigt. Die bestehende 180-Tage-Ersatzfrist für Anmeldungen ohne Einwilligung bleibt bestehen. Bestätigte Kontakte bleiben längstens bis zur Löschung des Turniers verwendbar. Nach Ablauf der normalen Anmeldefrist werden zusätzliche Angaben aus diesen Meldungen entfernt.
- 690 PHP-Prüfungen bestanden. Sie decken unter anderem fehlende E-Mail, beide Einwilligungszustände, eine Verlängerung, Löschung nach 28 Tagen, unberechtigten Zugriff und Widerruf bei erhaltenem Startplatz ab. Drei Chromium-Läufe auf Handy, Tablet und PC bestätigen Checkbox-Voreinstellung, Bestätigung und Widerruf. Die Ausführung der zeitgesteuerten Wartung auf dem Zielserver und die dortige Behandlung von Sicherungen sind noch nicht praktisch geprüft.


## Zusatzanforderung 12 – Persönliche Zugangs-PIN statt „Kennung“ (04.12.2026)

**Verbindlicher Nutzerwunsch:** Persönliche Zugangskennungen von Spielern, Helfern und Turnierleitung heißen in der gesamten sichtbaren Anwendung **PIN** (Plural: **PINs**) und bestehen künftig aus **genau vier Ziffern (0000–9999, einschließlich führender Nullen)**. Die Bezeichnung „Kennung“ wird für diese persönlichen Zugänge in UI, Hilfetexten, QR-/Mail-/Druckausgaben, Fehlermeldungen, Dokumentation und Kiosken abgelöst. Die Turnierkennung zur Identifikation eines Turniers bleibt separat (bisher 8 Zeichen bzw. Wunschkennung). Interne API-Feldnamen und Tabellenbezeichner dürfen für Abwärtskompatibilität erhalten bleiben; sie sind nicht die Beschriftung der Oberfläche.

**Funktionale Umsetzung und Migration:**
- Online-PHP-Server und Offline-/Android-/Windows-Zentrale müssen denselben vierstelligen PIN-Algorithmus mit kryptographisch sicherer Zufallsquelle (einschließlich führender Nullen), eindeutiger PIN pro Turnier und Ausschluss trivialer Muster verwenden. Die PIN darf niemals durch einfache IDs oder vorhersehbare laufende Nummern ersetzt werden. Gesperrte/alte Einträge dürfen keine Überschneidungen bei der Neuvergabe verursachen.
- Alle persönlichen Eingabefelder und Prüfungen (Turnierbeitritt, direkte persönliche Links, Ergebnisfreigabe, Schiedsrichter/Spieler, Spielfeld- und Pausenkiosk, Freigabe und geschützt Station beenden) auf vier Ziffern umstellen; keine Eingabe von acht Ziffern mehr vorsehen. Persönliche QR-Codes/Links und gedruckte Zettel mit neuem PIN erstellen.
- Bestehende achtstellige persönliche Kennungen müssen beim Upgrade **kontrolliert** in neue, eindeutige vierstellige PINs überführt werden. Alte PIN-/Codezugänge und gespeicherte Links dürfen nicht unbemerkt weiter gültig sein. Erforderliche erneute Aushändigung neuer PINs und Umgang mit angemeldeten Sitzungen transparent dokumentieren; keine stillschweigende Sperrung aller Leiter ohne Wiederherstellungsweg. Turnierkennung, Ereignisprotokolle, bestehende Turnierdaten und Eigentümerkonten unverändert lassen.
- Wegen nur 10.000 möglicher vierstelliger Kombinationen den Rate-Limit-/Brute-Force-Schutz für PIN-Eingaben deutlich verschärfen, ohne versehentliche Sperrung durch andere Personen im gemeinsamen Hallen-WLAN. Besonders kritisch: bis zu 400 persönliche Zugänge pro Turnier. Keine PIN in Protokoll-/Fehlerausgaben, keine versehentliche Anzeige am Kiosk, keine ungeschützten PINs in URLs ohne Risikobewertung.
- API- und Versionskompatibilität zwischen Browser, Online-PHP-Server und Java-Zentrale prüfen (insbesondere Offline-Abgleich); keine gemischte Produktion mit alten achtstelligen und neuen vierstelligen Login-Anforderungen.
- Abnahme: 0000/führende Null, 4 vs. 3/5/8 Ziffern, einfache Muster, Eindeutigkeit unter Last, Erneuerung/Sperre, Spieler/Helfer/Leitung, QR-/Link-/Mailversand, Kassen- und Kioskabläufe, Zwei-Geräte-Synchronisation, Migration mit vorhandenen Turnieren und zugehörigen aktiven Sessions, Authentifizierungsdrosselung, PHP/Java-Parität, Druck, responsives Layout und Barrierefreiheit.

**Status:** Umsetzung und Regressionen in Arbeit; **nicht veröffentlicht**, kein Merge ohne vollständige Freigabe. Die vierstellige PIN ist weniger widerstandsfähig gegen Erraten als die bisherige achtstellige Kennung; Sicherheitsprüfung ist ein Release-Blocker.

## Integrierter Abnahmestand vom 04.12.2026

- Grundlage ist PR #27 mit dem zwischenzeitlich hinzugekommenen Check-in und den vierstelligen PINs. Im [GitHub-Lauf 47306731756](https://github.com/sasurb/tt-turnier-App/actions/runs/47306731756) bestanden App, PHP 8.1 und 8.3, Java und der Zwei-Geräte-Abgleich. Der Browserjob hatte zunächst 26 fehlgeschlagene Fälle. Im neuen Code wird das PIN-Feld in der Barrierefreiheitsansicht einmal benannt. Automatikabläufe testen zunächst die Anwesenheit.
- Die ausdrückliche Freigabe zur Veröffentlichung der fertigen Anwendung liegt vor. Der Abnahmestatus ist weiterhin offen. Die fehlenden Rollenfälle der Stationsfreigabe, differenzierte Helferrechte und die Zielserverprüfung der Fristwartung für optionale E-Mail-Adressen sind vor Veröffentlichung zu vervollständigen. Reale iPad-PWA- und Mehrmonitor-Tests sind noch nicht belegt.

- Aktueller lokaler Prüfstand: App-Typprüfung und Build sowie 363 Unit-Tests (zwei Integrationsfälle im Standardlauf übersprungen). PHP/SQLite mit und ohne Maildienst: 677 Prüfungen bestanden. Java mit PHP-Abgleich: 221 Prüfungen bestanden.
- Sechs Leitstandfälle auf Handy, Tablet und PC bestanden nach Korrektur der Testreihenfolge. Der frühere Lauf hatte nach einem Seitenwechsel auf dem Handy die ausgeblendete Spielerliste vorausgesetzt. Tische, öffentliche Anmeldung und Einzelmeldung ohne E-Mail: sechs Browserfälle bestanden. Die Dreier-Gruppenmeldung und die Einzelmeldung wurden zusätzlich auf einem PHP-Testserver ohne eingerichteten Mailversand in allen drei Formaten bestätigt.
- Die Tischkarte konnte am Handy durch gleichzeitig angezeigte Check-in- und Aufrufhinweise über die Bildschirmbreite hinausragen. Die Meldungen umbrechen jetzt. Anschließend bestand der V-010-Tischtest auf allen drei Formaten.
- Die iPad-PWA und Mehrmonitor-Vollbildprüfung benötigen die realen Geräte. Der lokale Chromium-Lauf ersetzt diese Tests nicht. Der vollständige GitHub-Lauf des neuen Entwicklungsstands bleibt Teil der weiteren Abnahme.

- Ursache des gescheiterten 128-Spieler-Tests auf dem Smartphone war die Lage des langen Ergebnisdialogs am unteren Rand des mobilen Browserfensters. Der Dialog ist dort jetzt oben verankert und scrollt in sich. Im Wiederholungslauf bestanden die Ergebniseingabe für 128 Spieler in 32 Gruppen und der Urkundentest für lange Doppelnamen auf Handy, Tablet und PC.
- [GitHub-Abnahme 47314945346](https://github.com/sasurb/tt-turnier-App/actions/runs/47314945346) für `8a2d6ba`: App, PHP 8.1 und 8.3, Java und der Zwei-Geräte-Abgleich bestanden. [Windows](https://github.com/sasurb/tt-turnier-App/actions/runs/47314945270) und [Android](https://github.com/sasurb/tt-turnier-App/actions/runs/47314945348) bestanden für diesen Stand. Der Browserjob lief bei der letzten Prüfung noch. Folgecommits haben eigene Läufe.

### Offene Abnahme vor dem Strato-Upload

| Paket | Verbleibende Arbeit |
| --- | --- |
| 1 | Alte Turnierdaten und vollständige Browser-Matrix zum aktuellen Stand erneut prüfen. |
| 2 | WebKit-Durchlauf und lokale Ansicht ohne Online-Berechtigung im aktuellen Stand bestätigen. |
| 3 | Helferrechte in fünf getrennten Aufgaben. Mannschaftsleitung mit eigener PIN darf ausschließlich die eigenen Spieler zur Pause melden. Startgeldprüfung für zwei gleichzeitig arbeitende Geräte. |
| 4 | Alle Rollenfälle zur Herkunft und zu widersprüchlichen Meldungen im aktuellen Stand prüfen. |
| 5 | Mannschaftsfortsetzung und reale Fortsetzungs- und Ersatzfälle bei belegtem Tisch sowie Doppel abnehmen. |
| 6 | Lokale Browser- und Unit-Abnahmen bestanden. WebKit-Abgleich für den Leitstand steht aus. |
| 7 | Separater WebKit-/Laptop-Durchlauf mit Konfliktanzeige. |
| 8 | WebKit-Druck der fünf Vorlagen abnehmen. |
| 9 | Helfer- und Leitungs-PIN zur endgültigen Freigabe mit serverseitiger Prüfung der tatsächlichen Spielbeteiligung. Einzel-/Doppelmatrix und konkurrierende Eingaben vervollständigen. |
| 10 | Gemeinsame Schiedsrichterauswahl, echte iPad-PWA und Mehrmonitor-Vollbildprüfung. |
| 11 | Einwilligung und Widerruf lokal abgenommen. Ausführung der Fristwartung auf Strato, Sicherungen und der aktuelle GitHub-Durchlauf sind offen. |
| 12 | Aktuellen Gesamtstand mit Bestandsmigration, Sitzungsentzug, PIN-Neuausgabe und Offline-Abgleich abnehmen. |

- Nach Umstellung auf vierstellige PINs bestanden sechs reale Chromium-Testläufe am isolierten PHP-Testserver für die Einzel- und Gesamtsatzeingabe, beidseitige PIN-Bestätigung, Pausenlimit und geschütztes Stationsende. Die erwarteten Ablehnungen nach Beenden wurden am Server bestätigt. Die vollständige Kiosk-Rollenmatrix bleibt offen.
