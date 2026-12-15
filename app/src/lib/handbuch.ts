/**
 * Handbuch (Seite #/hilfe[/<kapitel>]): kurze Anleitungen je Aufgabe, nach Rollen filterbar und durchsuchbar.
 * Reiner Text (keine HTML-Auszeichnung) – die Seite stellt ihn als Absätze und Listen dar.
 */

export type HandbuchRolle = 'leitung' | 'helfer' | 'spieler' | 'zuschauer';

export interface HandbuchAbschnitt {
  titel: string;
  /** Absätze; ein Eintrag, der mit „• “ beginnt, wird als Listenpunkt dargestellt */
  text: string[];
}

export interface HandbuchKapitel {
  id: string;
  titel: string;
  /** Für wen das Kapitel gedacht ist */
  fuer: HandbuchRolle[];
  einleitung: string;
  abschnitte: HandbuchAbschnitt[];
}

export const ROLLEN_NAMEN: Record<HandbuchRolle, string> = {
  leitung: 'Turnierleitung',
  helfer: 'Helfer',
  spieler: 'Spieler',
  zuschauer: 'Zuschauer',
};

export const HANDBUCH: HandbuchKapitel[] = [
  {
    id: 'start',
    titel: 'Erste Schritte',
    fuer: ['leitung', 'helfer', 'spieler', 'zuschauer'],
    einleitung: 'Die App läuft im Browser auf Handy, Tablet und PC – ohne Installation. Mit der Turnierkennung öffnest du ein Turnier; die persönliche Kennung bestimmt, ob du als Spieler, Helfer oder Leitung mitarbeiten darfst.',
    abschnitte: [
      {
        titel: 'Rollen',
        text: [
          '• Turnierleitung: legt Turniere, Spieler und Konkurrenzen an, lost aus, trägt alles ein und verteilt Kennungen. Dafür braucht es ein Konto („Turnierleitung“) oder eine Leitungskennung.',
          '• Helfer: tragen je nach Aufgabe Ergebnisse ein, rufen Spiele auf, kassieren das Startgeld oder entscheiden als Oberschiedsrichter.',
          '• Spieler: sehen ihre Spiele unter „Meine Spiele“ und tragen ihre eigenen Ergebnisse ein.',
          '• Zuschauer: öffnen das Turnier nur mit der Turnierkennung und sehen Spiele, Tabellen und Ergebnisse – ohne etwas zu ändern.',
        ],
      },
      {
        titel: 'Einem Turnier beitreten',
        text: [
          'Auf der Startseite „Turnier beitreten“ wählen, die Turnierkennung eingeben und danach die eigene Kennung (Spieler-, Helfer- oder Leitungskennung). Ohne eigene Kennung bist du Zuschauer.',
          'Schneller geht es mit dem persönlichen Link oder QR-Code, den die Turnierleitung verteilt: einmal öffnen, fertig. Das Gerät merkt sich den Zugang.',
        ],
      },
      {
        titel: 'Kennung eingeben und selbst ändern',
        text: [
          'Die sechs Ziffern kannst du mit der PC-Tastatur oder dem großen Ziffernblock unter dem Eingabefeld eingeben. Die Rücktaste löscht die letzte Ziffer; die Anzeige gruppiert die Kennung in zwei Dreierblöcken, z. B. 004 271. Derselbe Ziffernblock steht bei der Anmeldung, an den Eingabestationen, im Pausenkiosk und bei der Ergebniseingabe zur Verfügung.',
          'Wenn du mit deiner persönlichen Kennung angemeldet bist, findest du im Turnier die Karte „Eigene Kennung ändern“. Gib dort die aktuelle und eine neue sechsstellige Kennung ein (höchstens drei Versuche am Tag). Verwende kein Geburtsdatum und keine einfachen Wiederholungen oder Reihen. Die neue Kennung muss im Turnier eindeutig sein; die alte wird sofort ungültig und kann 180 Tage lang nicht neu vergeben werden. Andere Geräte mit der alten Anmeldung werden abgemeldet, dein aktuelles Gerät bleibt mit der neuen Kennung angemeldet.',
          'Pro Tag sind höchstens drei Änderungsversuche je aktueller Kennung möglich. Bei einer ungültigen, bereits vergebenen oder gesperrten Kennung – und auch bei zu vielen Versuchen – lautet die Meldung immer gleich: „Diese Kennung ist nicht möglich, bitte eine andere wählen“. So verrät die Antwort nicht, welche anderen Kennungen existieren. Die Leitung sieht die neue Kennung weiterhin unter „Zugänge“; Mannschaftsführer sehen weiterhin die Kennungen ihrer eigenen Spieler.',
        ],
      },
      {
        titel: 'Ohne Internet',
        text: [
          'Eingetragenes gilt sofort auf dem Gerät und wird gesendet, sobald wieder Verbindung besteht. Oben steht, ob das Gerät verbunden ist und wie viele Einträge noch warten.',
          'In Hallen ohne Netz übernimmt ein Android-Handy oder -Tablet als „Zentrale“ die Rolle des Servers (Kapitel „Zentrale ohne Internet“).',
        ],
      },
      {
        titel: 'Bedienung am PC und Laptop',
        text: [
          'Ab einer Fensterbreite von etwa 1100 Pixeln stehen die Bereiche eines Turniers in einer Leiste links; die Inhalte nutzen die ganze Breite und stehen nebeneinander (z. B. Spiele, Teilnehmer, Meldungen der Kasse und nächste Spiele in mehreren Spalten – je nach Bildschirmbreite). Bei ausreichender Breite stehen Turniername, Briefumschlag (Postfach) und Verbindungsstand rechts neben „tt-turnier-App“ in der oberen App-Leiste. Reicht der Platz nicht, bleiben sie im eigenen Turnierkopf. „Tabellen“ steht im Menü direkt unter dem Leitstand, sobald eine Konkurrenz läuft. Bei „Gruppen, dann K.-o.“ wählst du dort je Konkurrenz Gruppentabellen, Turnierbaum oder beides; vor der Endrunde zeigt der Turnierbaum eine leere Vorlage mit den Plätzen 1 bis … und darunter die Qualifizierten nach aktuellem Stand. Der Turnierbaum sieht aus wie auf dem Papier: oben Veranstaltung, Datum und Konkurrenz, links die Plätze der Auslosung (die gesetzten Plätze in Rot), in jeder Spalte eine Runde, ganz rechts der Sieger. Ein Tipp auf ein Spiel öffnet es. Zuschauer sehen denselben Baum – mit Namen so, wie sie unter „Namen für Zuschauer“ eingestellt sind.',
          'Unten in der Leiste klappt „Leiste einklappen“ sie auf Symbole zusammen – im Leitstand passiert das von selbst. Die Wahl merkt sich das Gerät. Oben in der Kopfzeile führen „Meine Turniere“, „Spielerpool“ und „Sparte“ direkt zu den Übersichten.',
        ],
      },
      {
        titel: 'Farben helfen beim Finden',
        text: [
          'Jeder Bereich hat eine eigene Farbe und ein Symbol – in der Leiste und als farbiger Streifen oben an den Karten. So sieht man auch beim Rollen, wo man gerade ist.',
          '• Grün: speichern, anlegen, bestätigen, aufrufen.',
          '• Blau: weiter, öffnen, ansehen.',
          '• Gelb: Pause, zurücknehmen, rückgängig, sperren.',
          '• Rot: löschen, entfernen, zurückziehen. Endgültiges Löschen ist voll rot.',
          '• Grau umrandet: abbrechen und schließen.',
        ],
      },
    ],
  },
  {
    id: 'konto',
    titel: 'Konto, Verein und Sparte',
    fuer: ['leitung'],
    einleitung:
      'Turniere, Spielerpool, Leistungsklassen und Kasse-Vorgaben gehören eurer Sparte (z. B. „TTC Musterstadt – Tischtennis“). Mit einem Konto gehörst du zur Sparte – als Spartenleitung oder als Turnierleitung.',
    abschnitte: [
      {
        titel: 'Konto anlegen',
        text: [
          '„Anmelden“ → „Konto anlegen“: dein Name, E-Mail, Passwort, Verein und Sparte. Konten gibt es ab 18; du stimmst den Nutzungsbedingungen mit der Vereinbarung zur Auftragsverarbeitung für deinen Verein zu. Damit bist du Spartenleitung.',
          'Wurdest du eingeladen, öffne den Link aus der Mail und lege dort ein Konto mit genau dieser Adresse an – oder melde dich an, wenn du schon eines hast.',
        ],
      },
      {
        titel: 'Rollen in der Sparte',
        text: [
          '• Spartenleitung: leitet alle Turniere der Sparte, lädt Personen ein (Spartenleitung oder Turnierleitung), gibt Turnierleitungen das Recht „Turniere anlegen“, verwaltet Ausschüsse und Veranstaltungen. Es kann mehrere Spartenleitungen geben.',
          '• Turnierleitung: leitet die Turniere, zu denen sie eingeladen wurde (unter „Zugänge“ → „Turnierleitung mit Konto“); mit dem Recht „Turniere anlegen“ legt sie selbst welche an. Sie arbeitet mit dem Spielerpool der Sparte.',
          '• Ohne Konto geht es weiter mit Kennungen: Leitungs-, Helfer- und Spielerkennungen gelten nur für ein Turnier.',
          'Mehrere Sparten (z. B. eigene Jugendabteilung): unter „Sparte“ → „Weitere Sparte anlegen“. Welche Sparte gerade gilt, wählst du dort; öffnest du ein Turnier, gilt seine Sparte.',
        ],
      },
      {
        titel: 'Ausschüsse und Veranstaltungen',
        text: [
          'Für Aufgaben außerhalb der Turniere (Sommerfest, Weihnachtsfeier, Fahrradtour) legt die Spartenleitung Ausschüsse an. Mitglieder laden weitere ein, können Mitglieder sperren und schreiben sich Nachrichten (werden nach 12 Monaten gelöscht). Ausschussmitglieder sehen keine Turniere und keinen Pool.',
          'Veranstaltungen sind vorerst nur eine Liste (Name, Datum, zuständiger Ausschuss); Planung und Anmeldung folgen später.',
        ],
      },
      {
        titel: 'Löschen',
        text: [
          'Ein Konto, das 12 Monate nicht genutzt wird, wird gelöscht – 30 Tage vorher kommt eine Erinnerung. Ist es die einzige Spartenleitung, wird die Sparte mit allen Turnieren mitgelöscht; alle Mitglieder bekommen 30 Tage vorher eine Mail. Ladet deshalb besser zwei Spartenleitungen ein.',
          'Selbst löschen: Konto unter „Konto“, Sparte unter „Sparte“ → „Sparte löschen“ (beides mit Passwort).',
        ],
      },
      {
        titel: 'Grenzen zum Schutz vor Missbrauch',
        text: [
          '• Höchstens 20 neue Turniere am Tag je Konto und 300 Turniere je Sparte – lösche alte Testturniere unter „Meine Turniere“ → Turnier → „Einstellungen“.',
          '• Die Online-Anmeldung steht neuen Sparten nach 7 Tagen zur Verfügung. Der Administrator kann sie früher freischalten – schreib ihm über das Kontaktformular.',
          '• Höchstens 150 Sicherungsmails am Tag; die Sicherungsdatei kannst du jederzeit herunterladen.',
        ],
      },
    ],
  },
  {
    id: 'turnier',
    titel: 'Turnier anlegen',
    fuer: ['leitung'],
    einleitung: 'Ein Turnier hat einen Namen, ein Datum und beliebig viele Konkurrenzen (z. B. „Herren A“, „Damen“, „Doppel“).',
    abschnitte: [
      {
        titel: 'Schnelles Spiel und Favoriten',
        text: [
          'Schnelles Spiel (Startseite): ohne Anmeldung Spielsystem wählen, Namen eintippen, los – nur auf diesem Gerät. Mit Konto lässt es sich später unter „Einstellungen“ in ein Turnier deiner Sparte übernehmen.',
          'Favoriten: Beim Anlegen einer Konkurrenz speichert „☆ Als Favorit speichern“ alle Vorgaben (Spielsystem, Gewinnsätze, Startgeld, Mannschaft …). Beim nächsten Turnier wählst du den Favoriten oben aus. Mit Konto gehören Favoriten der Sparte, ohne Konto dem Gerät.',
        ],
      },
      {
        titel: 'Schritt für Schritt',
        text: [
          '1. Angemeldet „Neues Turnier“ wählen, Name und Datum eintragen. „Weiter: Turnier einrichten“ führt in 8 Schritten durch alles Wesentliche (siehe unten); „Turnier anlegen“ legt sofort an und lässt alles offen.',
          '2. Unter „Konkurrenzen“ ganz oben festlegen, welche Angaben du führst (TTR, Klasse, Geschlecht, Jahrgang) und wie viele Tische es gibt; darunter die Konkurrenzen mit Modus, Gewinnsätzen und Wertung anlegen.',
          'Der gemeinsame Block „Turnierangaben und Konkurrenzen“ enthält oben die einklappbaren Angaben und darunter „Neue Konkurrenz“ sowie „Konkurrenzen zusammenlegen“. Die Konkurrenzen folgen als Karteireiter und Karten über die volle Breite. Der Pfeil an einer Konkurrenz klappt nur ihren Kopf mit Bearbeiten und Online-Anmeldung ein; Meldungen und Hinweise bleiben sichtbar.',
          'In der Meldeliste sortierst du nach Nachname, Vorname, Verein und – wenn im Turnier geführt – TTR oder Klasse. Suche, Vereinsfilter, „Nur Gemeldete“ und „Nur Zugelassene“ lassen sich kombinieren. „Angezeigte melden“ meldet nur die sichtbaren Spieler. Bei aktiven Filtern zeigt die Zeile „x von y angezeigt“. Die Sortierung bleibt auf dem Gerät gespeichert, Filter nicht. Doppel- und Mixed-Auswahllisten nutzen dieselbe Sortierung.',
          '3. Unter „Teilnehmer“ im Karteireiter „Alle Teilnehmer“ alle Teilnehmenden anlegen – aus dem Spielerpool oder von Hand; Online-Anmeldungen stehen im eigenen Karteireiter (neue Anmeldungen als Zahl in Klammern). Mit „Gleich melden für“ landen sie direkt in den angehakten Konkurrenzen. Die Liste lässt sich wie die Spielerliste im Leitstand sortieren und nach Verein, Gruppe, Klasse oder Anfangsbuchstabe filtern.',
          '4. Im Karteireiter „Teilnehmer je Konkurrenz“ für jede Konkurrenz festlegen, wer mitspielt – nicht jeder spielt überall mit. Im Doppel bildest du dort die Paare, bei Mannschaften die Teams.',
          'Das Startdatum und ein optionales Enddatum lassen sich unter „Einstellungen“ ändern. Das Enddatum gilt bis zum Tagesende in Europe/Berlin. Zum Verlängern speichert die Leitung ein späteres Datum. Bei einem mehrtägigen Turnier wählst du in jeder Konkurrenz zusätzlich ihren Tag zwischen Start- und Enddatum. Konkurrenzübersicht, Anmeldekarten, Anmeldeseite, Zeitplan und Druck zeigen diesen Tag zusammen mit dem Beginn.',
          'Wer ein Konto erstellt, erhält zuerst einen Bestätigungslink per E-Mail. Über diesen Link lässt sich die Registrierung innerhalb von 24 Stunden abschließen.',
          '5. Unter „Konkurrenzen“ auslosen, Vorschau prüfen, starten. Was Spieler und Zuschauer sehen, stellst du unter „Einstellungen“ ein.',
          '6. Deinen Spielerpool für alle Turniere pflegst du im Reiter „Spielerpool“ (auch CSV-Import und -Export).',
        ],
      },
      {
        titel: 'Startassistent',
        text: [
          'Der Assistent fragt nacheinander: Angaben (Name, Datum, Ort, Tische, Betriebsart), Konkurrenzarten (Einzel, Doppel, Mixed, Mannschaft), Spielsysteme, Leistungsklassen (keine, eigene Begriffe, TTR mit Vorlage), Online-Anmeldung und Kasse, was Spieler und Zuschauer sehen (Tabellen, K.-o.-Baum, Namen voll oder „Max M.“) und wer mit einträgt. Zum Schluss steht alles in einer Zusammenfassung. Jeder Schritt hat ein ⓘ mit Erklärung.',
          'Unter „Konkurrenzen“ stehen danach nur die gewählten Arten und Spielsysteme zur Wahl. Das hält die Formulare kurz.',
        ],
      },
      {
        titel: 'Konkurrenzarten und Spielsysteme ändern',
        text: [
          'Unter „Einstellungen“ → „Konkurrenzarten und Spielsysteme“ stehen alle Arten und Systeme zum Anhaken; die gewählten sind angehakt. Bevor etwas übernommen wird, zeigt die App, was passiert:',
          '• Eine abgewählte Art löscht ihre Konkurrenzen mit Meldungen und Auslosung – nur solange es dort keine Ergebnisse gibt. „Rückgängig“ holt sie zurück.',
          '• Ein abgewähltes Spielsystem stellt noch nicht gestartete Konkurrenzen auf ein gewähltes um. Laufende Konkurrenzen behalten ihr System; dann lässt es sich nicht abwählen.',
          '• Die Spieler bleiben im Turnier. Wer danach in keiner Konkurrenz mehr steht, ist unter „Teilnehmer“ markiert und lässt sich dort gesammelt in eine Einzel-Konkurrenz melden.',
        ],
      },
      {
        titel: 'Leistungsklassen',
        text: [
          'Spielen nur Gleichstarke gegeneinander, legt der Klassen-Assistent je Klasse oder TTR-Bereich eine eigene Konkurrenz an. Alternativ bildet die Auslosung Gruppen innerhalb einer Konkurrenz nur aus gleicher Klasse.',
          'Für TTR-Bereiche gibt es Vorlagen: DTTB-Klassen E–A, Hobby-Stufen H1–H4 oder beides auf einer Skala (H3 entspricht der E-Klasse bis 1250, H4 der D-Klasse bis 1450). Klassen haben nur eine Obergrenze – wer darunter liegt, darf auch höher starten. Für Damen-Konkurrenzen lassen sich die Grenzen der Klassen D bis B um 150 oder 200 Punkte senken.',
          'Namen und Obergrenzen der Hobby-Stufen und Klassen sowie die Startwerte der Einstufung passt die Spartenleitung unter „Konto“ → „Leistungsklassen und Hobby-Stufen“ an. Das gilt für alle neuen Vorschläge und die Einstufung (auch in der Online-Anmeldung); bestehende Konkurrenzen behalten ihre Grenzen.',
        ],
      },
      {
        titel: 'Hobbyspieler ohne TTR',
        text: [
          'Wer keinen Q-TTR-Wert hat, wird mit 4 Fragen eingestuft („Kein TTR? Einstufen“ beim Anlegen, in der Online-Anmeldung automatisch). Gefragt wird nach Spielpraxis, Aufschlag und Rückschlag, Schlagtechnik und Taktik; jede Antwort zählt 0 bis 3 Punkte. Daraus ergibt sich ein geschätzter Startwert: H1 900 (0–2 Punkte), H2 1025 (3–5), H3 1175 (6–9), H4 1350 (10–12), dazu ein kurzer Text, was die Stufe bedeutet. Gespeichert wird nur der Wert.',
          'Geschätzte Werte passen sich nach jedem gespielten Einzel an (auch nach den Einzeln einer Mannschaftsbegegnung, nicht nach Doppeln), wie beim TTR (in den ersten 5 App-Spielen doppelt so schnell). Im laufenden Turnier zählen weiter die Startwerte. Unter „Teilnehmer“ → „App-Wertung der Hobbyspieler“ übernimmst du die neuen Werte nach dem Turnier in deinen Spielerpool. Amtliche TTR-Werte ändert die App nie.',
          'Ein reines Hobby-Turnier stellst du je Konkurrenz unter „Weitere Einstellungen“ → „Nur Hobbyspieler“ ein. Ohne dieses Häkchen spielen Hobby- und Vereinsspieler gemischt, getrennt nur über die Obergrenze „TTR bis“.',
        ],
      },
      {
        titel: 'Zugänge verteilen',
        text: [
          'Unter „Zugänge“ gibt es drei Bereiche: weitere Turnierleiter, Helfer und Spieler. Jede Person bekommt eine eigene Kennung aus sechs Ziffern, angezeigt in zwei Dreierblöcken (z. B. 004 271). Du kannst sie per Link, QR-Code oder Druckbogen verteilen. Kennungen lassen sich einzeln sperren und neu ausgeben.',
          'Einem Spieler kannst du zusätzlich Helfer-Rechte geben; er braucht dann nur eine Kennung.',
          'Online mit eingerichtetem Mailversand steht neben jedem Namen ein E-Mail-Feld: Adresse eintippen und „Zugang per Mail versenden“ – die Mail enthält Link, Turnierkennung und persönliche Kennung. Die Adresse wird nur für den Versand benutzt und nicht gespeichert. Bei Jugendturnieren bitte die Adresse der Erziehungsberechtigten nehmen. Auf der Zentrale gibt es das nicht (QR-Code oder Zettel).',
        ],
      },
    ],
  },
  {
    id: 'modi',
    titel: 'Turniermodi',
    fuer: ['leitung', 'helfer', 'spieler', 'zuschauer'],
    einleitung: 'Die üblichen Tischtennis-Turnierarten sind eingebaut. Gewertet wird nach der Wettspielordnung des DTTB (D 7.5), wahlweise nach ITTF.',
    abschnitte: [
      {
        titel: 'Übersicht',
        text: [
          '• Jeder gegen jeden: eine Gruppe, alle spielen gegeneinander.',
          '• Gruppen und K.-o.: Gruppenphase, die Besten jeder Gruppe kommen ins K.-o.; Gruppensieger sind gesetzt, Spieler aus derselben Gruppe treffen erst spät aufeinander.',
          '• Gruppen + Platzierungsgruppen: Vorrunde in Gruppen, danach spielen die Gleichplatzierten aller Gruppen neu jeder gegen jeden (bei 2 Gruppen à 4: Erste und Zweite um Platz 1–4, Dritte und Vierte um Platz 5–8). Optional übernimmt die App bestätigte direkte Begegnungen aus der Vorrunde; sie werden nicht erneut gespielt und stehen mit „aus Vorrunde“ in Tabelle und Spielliste. Ohne diese Option zählen Vorrunden-Ergebnisse nicht mit. Nach dem Start der Platzierungsrunde ist die Option gesperrt. Das ergibt eine vollständige Gesamtplatzierung für Ergebnisliste, Urkunden und Siegerehrung. Gestartet wird die Platzierungsrunde unter „Konkurrenzen“, unter „Spiele“ oder im Leitstand direkt unter dem Namen der Konkurrenz, sobald alle Vorrundentabellen fertig sind.',
          '• Plätze 5–8 bei Gruppen und K.-o.: Optional spielen bei zwei Vierergruppen zunächst A3 gegen B4 und B3 gegen A4, danach die Sieger um Platz 5 und die Verlierer um Platz 7. Bei weiteren Gruppen bildet die App entsprechende Platzierungsblöcke aus benachbarten Gruppen und aufeinanderfolgenden Rängen; eine ungerade letzte Gruppe spielt zwei Plätze direkt aus. Die entschiedenen Plätze fließen in den Endstand ein. Unter „Tabellen“ erscheint dazu ein eigener kleiner Turnierbaum je Block (z. B. „Plätze 5–8“), auch im Druck.',
          '• Turnierbaum wahlweise: Bei „Gruppen + K.-o.“ und „Gruppen + Platzierungsgruppen“ wählst du unter „Tabellen“ je Konkurrenz „Gruppentabellen“, „Turnierbaum“ oder „Beides“. Bei Platzierungsgruppen zeigt der Turnierbaum den Ablauf: aus welchen Gruppenplätzen (A1, B2 …) welche Platzierungsgruppe entsteht und welche Endplätze herauskommen.',
          '• Zweite Stufe: Bei „Gruppen und K.-o.“ und „Gruppen + Platzierungsgruppen“ lassen sich für die Endrunde eigene Gewinnsätze (und bei Mannschaften ein eigenes Spielsystem) einstellen.',
          '• K.-o.: einfaches Ausscheiden, wahlweise mit Spiel um Platz 3 und Trostrunde für die Verlierer der ersten Runde.',
          '• Doppel-K.-o.: wer zweimal verliert, scheidet aus (Gewinner- und Verliererrunde, Finale ggf. mit Wiederholung).',
          '• Schweizer System: feste Rundenzahl, Gegner mit gleicher Punktzahl, niemand spielt zweimal gegen denselben.',
          '• Kaiserturnier: Sieger steigen einen Tisch auf, Verlierer ab; am Ende zählt der Tisch.',
          '• Cup-System: Runden mit wechselnden Gegnern nach festem Plan.',
          '• Vorgabe: Schwächere bekommen Punkte vor, berechnet aus dem TTR-Unterschied.',
        ],
      },
      {
        titel: 'Gleichstand in der Tabelle (DTTB D 7.5)',
        text: [
          'Bei Gleichstand entscheiden der Reihe nach: mehr Pluspunkte, weniger Minuspunkte, Satzdifferenz und Balldifferenz aller Gruppenspiele, dann die Spiele der Gleichstehenden untereinander, zuletzt das Los. Nach ITTF zählt der direkte Vergleich zuerst.',
          'Zieht jemand zurück, werden nach der Wettspielordnung seine Spiele gestrichen (umschaltbar: gespielte bleiben, der Rest gilt als kampflos verloren). Bei Gruppen + Platzierungsgruppen gilt das je Stufe: Ein Rückzug in der Platzierungsrunde ändert die Vorrundentabellen nicht.',
          'War der Rückzug ein Versehen, nimmt „Spielt wieder mit“ ihn zurück – solange dadurch kein Spiel mit Ergebnis anders ausginge (im K.-o. also nicht mehr, wenn der Gegner schon weitergespielt hat).',
          'Fällt jemand im laufenden Turnier aus (z. B. Krankheit) und sind die Gegner einverstanden, kann die Turnierleitung unter „Teilnehmer“ → „Teilnehmer je Konkurrenz“ → „Spieler ersetzen“ einen anderen Spieler einsetzen (Einzel, Doppel, Mixed). Er übernimmt den Startplatz mit den bisherigen Ergebnissen; gespielte Spiele zeigen „gespielt von …“. Das geht nur, solange kein Spiel des Startplatzes am Tisch steht, ohne Ergebnis beendet oder strittig ist. Einen Grund speichert die App bewusst nicht. In Mannschaften tauscht die Leitung den Spieler über „Mannschaften bearbeiten“ aus.',
        ],
      },
    ],
  },
  {
    id: 'auslosung',
    titel: 'Auslosung und Änderungen',
    fuer: ['leitung'],
    einleitung: 'Gelost wird per Zufall oder von Hand. Die Auslosung wird mit dem Ergebnis gespeichert, damit alle Geräte genau dasselbe sehen.',
    abschnitte: [
      {
        titel: 'Auslosen',
        text: [
          'Nach Abschluss der Vorrunde kann die Leitung die nächste Stufe auch im Reiter „Spiele“ starten.',
          'Rechtzeitig offline erfasste Ergebnisse, die erst nach dem Enddatum eintreffen, prüft die Turnierleitung unter „Spiele“. Offene Streitfälle machen die Wertung vorläufig.',
          'Unter „Konkurrenzen“ → Konkurrenz → „Auslosen“: Die App schlägt Gruppengröße und Setzung (nach TTR) vor. In der Vorschau kannst du Spieler tauschen, bevor du startest.',
          'Freilose gehen zuerst an Gesetzte, Setzpositionen 1 oben, 2 unten, 3 und 4 gelost.',
          'Im Reiter „Spiele“ führt „Zur Auslosung“ direkt zu jeder Konkurrenz, die noch nicht begonnen hat.',
        ],
      },
      {
        titel: 'Änderungen vor dem Start',
        text: [
          'Ändern sich nach der Auslosung Modus, Setzung, Gruppengröße oder Klassen, verwirft die App die Auslosung – bitte neu auslosen.',
          'Haben sich nur die Meldungen geändert (z. B. nach dem Check-in), gibt es zwei Wege: „Nur anpassen“ nimmt Fehlende heraus und lost Nachgemeldete ein, alle anderen bleiben, wo sie sind. „Neu auslosen“ lost alles neu.',
        ],
      },
      {
        titel: 'Nach dem Start',
        text: [
          '• Nachmelden: Wer zu spät kommt, kommt in eine Gruppe oder auf ein Freilos im K.-o.',
          '• Auslosung ändern: Spieler tauschen, die noch nicht gespielt haben (Gespieltes ist mit 🔒 markiert).',
          '• Rückgängig: Fast jeder Eintrag lässt sich im Hinweis unten oder im Protokoll zurücknehmen und wiederherstellen. Die App prüft vorher, dass dabei keine Ergebnisse verloren gehen.',
          '• Konkurrenzen zusammenlegen, wenn zu wenige gemeldet haben.',
        ],
      },
    ],
  },
  {
    id: 'abgleich',
    titel: 'LivePZ-Abgleich und Vereinsliste',
    fuer: ['leitung'],
    einleitung:
      'Vor der Auslosung prüft die Turnierleitung die angegebenen TTR-Werte gegen die offizielle Zahl – spätestens am Abend vor dem Turnier. In Schleswig-Holstein gilt die LivePZ auf TischtennisLive (TTVSH). Die App liest dort nichts automatisch aus; ihr kopiert die Vereinsliste und fügt sie ein.',
    abschnitte: [
      {
        titel: 'Welche Wertung gilt?',
        text: [
          'Unter „Einstellungen“ → „Wertung für Klassen und Setzung“: LivePZ (TTVSH), Q-TTR (myTischtennis) oder eigene Werte. Dazu der Stand: „aktuell“ oder ein Stichtag laut Ausschreibung (11.02., 11.05., 11.08., 11.12.).',
          'Bei „eigene Werte“ gibt es keinen Abgleich und keinen Hinweis vor der Auslosung.',
        ],
      },
      {
        titel: 'So gleicht ihr ab (am besten am PC)',
        text: [
          '• Reiter „Teilnehmer“ → Karteireiter „Wertung abgleichen“ (die Zahl in Klammern zeigt, wie viele noch offen sind). Oben steht die Anleitung (einklappbar), darunter je Verein die Zahl der noch offenen Spieler. Verein antippen oder im Auswahlfeld wählen: Die App zeigt seine Turnierspieler und sucht den passenden Verein auf TischtennisLive aus (sonst von Hand wählen). Übernommene verschwinden aus der Liste („Abgeglichene zeigen“ holt sie zurück).',
          '• „Vereinsliste öffnen“: Es öffnet sich ein neues Fenster mit der Vereins-Rangliste. Dort ggf. bestätigen, dass ihr ein Mensch seid.',
          '• Die Tabelle markieren (vom ersten Namen bis zum letzten Wert), kopieren (Strg+C), zurück in der App in „Liste hier einfügen“ des Vereins klicken und einfügen (Strg+V).',
          '• Die App ordnet Namen und Verein zu und zeigt je Person angegeben, gefunden und die Abweichung. Bei mehreren Treffern wählt ihr aus, ohne Treffer tragt ihr den Wert von Hand ein (auch ein Spielerlink von TischtennisLive lässt sich dort einfügen).',
          '• „Übernehmen“ bzw. „Alle übernehmen“ schreibt den Wert ins Turnier und vermerkt Quelle, Stand und Prüftag. Hat die Person einen Eintrag im Spielerpool, merkt sich der Pool Wert und Spieler-Nummer – beim nächsten Turnier gibt es dann den Direktlink „LivePZ-Verlauf“.',
          '• ★ = weniger als 10 Spielwertungen, [Wert] = seit 24 Monaten keine Spiele. Würde der neue Wert nicht mehr zur Zulassung einer Konkurrenz passen, steht das direkt dabei.',
          '„Wertung neu starten“ setzt alle Prüfvermerke wieder auf offen – etwa nach einem neuen Stichtag. Die bisherigen Werte bleiben stehen und werden als Vorschlag angeboten; eine neu eingefügte Liste geht vor.',
          'Solange Teilnehmende ungeprüft sind, zeigt die Auslosung einen Hinweis (sie sperrt nicht). Hobbyspieler mit geschätztem Wert und Begleitpersonen zählen nicht – tauchen sie aber in einer eingefügten Liste auf, schlägt die App den amtlichen Wert vor.',
          'Datenschutz: Die eingefügte Liste enthält auch andere Vereinsmitglieder. Sie wird nur im Browser ausgewertet und nicht gespeichert; gespeichert werden nur die übernommenen Werte eurer Teilnehmenden.',
        ],
      },
      {
        titel: 'Vereinsliste aktualisieren (einmal im Jahr)',
        text: [
          'Die Vereine des TTVSH stecken mit ihrer Nummer in der App (Vorschläge beim Eintippen des Vereins und für den Abgleich). Nach Saisonbeginn – am besten im August – aktualisiert der Administrator die Liste. GitHub erinnert jedes Jahr am 15. August mit einem Eintrag unter „Issues“; die App zeigt in der Verwaltung einen Hinweis, wenn die Liste älter als ein Jahr ist.',
          '• Verwaltung → „Vereinsliste TTVSH“ → „LivePZ-Seite öffnen“, Seitenquelltext anzeigen (Strg+U), alles markieren und kopieren.',
          '• In der Verwaltung einfügen, „Prüfen“, Unterschiede ansehen, „Datei herunterladen“.',
          '• Die Datei ttvsh-vereine.json auf GitHub unter app/src/lib/daten/ hochladen (genaue Schritte: docs/vereinsliste.md im Repository). Danach veröffentlicht GitHub die App neu; die Zentrale-App bekommt die Liste mit der nächsten APK.',
        ],
      },
    ],
  },
  {
    id: 'ergebnisse',
    titel: 'Ergebnisse eintragen',
    fuer: ['leitung', 'helfer', 'spieler'],
    einleitung: 'Ergebnisse gelten sofort. Eingetragen werden die Satzgewinner und die Punkte des Verlierers – „11:7“ ist mit zwei Tipps erledigt.',
    abschnitte: [
      {
        titel: 'So geht es',
        text: [
          'Spiel antippen, je Satz den Gewinner wählen und die Punkte des Verlierers eintragen. Bei Verlängerung (z. B. 13:11) die höheren Punkte eingeben. Je Konkurrenz kann die Leitung „nur Satzstand“ einstellen.',
          'Die Ballpunkte lassen sich auf zwei Arten erfassen: „Tastatur“ (Zahl eintippen) oder „Antippen“ (Punktwert aus Knöpfen 0–19 wählen; „>19“ zeigt 20–39, „<19“ wieder 0–19, ab 39 zählt „+1“ weiter). Der Knopf neben „Beide Ballpunktzahlen eingeben“ schaltet um; dieses Gerät merkt sich die Wahl. Mit „Beide Ballpunktzahlen eingeben“ werden statt der Verliererpunkte beide Seiten erfasst. Beim Antippen wird ein fertiger Satz zu einer Zeile mit Namen und Satzstand eingeklappt; „Berichtigen“ öffnet ihn wieder, „Fertig“ klappt ihn zu.',
          'Auf dem Spielzettel steht ein QR-Code: scannen, und das Spiel öffnet sich zum Eintragen.',
          'Versehentlich beendet? Die Turnierleitung öffnet das Ergebnis und wählt „Spiel fortsetzen“. Die bisherigen Sätze stehen vorbefüllt, zählen aber erst wieder nach dem Speichern. Bei Mannschaften wird nur das gewählte Teilspiel wieder geöffnet; ist die Begegnung dadurch nicht mehr entschieden, ist sie wieder offen. Im K.-o. geht das nur, solange das Folgespiel weder läuft noch ein Ergebnis hat.',
          'Ist ein Spiel nach dem Spielende noch ohne Ergebnis, können auch Helfer mit der Aufgabe „Spielaufruf“ es unter „Ergebnisse eintragen“ fortsetzen. Der ursprüngliche Aufruf und Start bleiben erhalten, nur die Endzeit wird verworfen. Das geht nur, wenn der ursprüngliche Tisch frei und kein Beteiligter anderweitig beschäftigt oder in Pause ist.',
        ],
      },
      {
        titel: 'Spieler tragen selbst ein',
        text: [
          'Spieler tragen nur ihre eigenen Spiele ein. Der Gegner kann bestätigen oder anfechten. Bei einer Anfechtung entscheidet die Turnierleitung bzw. der Oberschiedsrichter; das nächste K.-o.-Spiel bleibt so lange gesperrt.',
          'Im Protokoll steht, wer was wann eingetragen hat.',
        ],
      },
      {
        titel: 'Aufgabe, Nichtantreten',
        text: [
          'Bei Aufgabe wird der laufende Satz mit X:11 gewertet und die restlichen Sätze mit 0:11; ein kampfloses Spiel zählt 0:11 je Satz (DTTB D 7.10).',
        ],
      },
    ],
  },
  {
    id: 'tische',
    titel: 'Tische, Spielaufruf und Zeitplan',
    fuer: ['leitung', 'helfer', 'spieler'],
    einleitung: 'Im Reiter „Tische“ siehst du, was wo gespielt wird und welche Spiele als Nächstes dran sind. Turnierleitung und Helfer mit „Spielaufruf“ finden alle Funktionen im Leitstand; für sie steht „Tische“ ab Dezember 2026 nicht mehr im Menü.',
    abschnitte: [
      {
        titel: 'Aufrufen',
        text: [
          'Ein Spiel auf einen freien Tisch ziehen (Griff ⠿) oder unter „Nächste Spiele“ antippen. Auf Wunsch belegt das Gerät freie Tische automatisch („Beleg-Automatik“; die kleinen Haken je Tisch erscheinen nur, wenn sie an ist), berücksichtigt die Mindestpause und sagt den Aufruf an. Ausschalten stoppt nur neue Aufrufe; laufende Spiele bleiben. War die Automatik versehentlich an, bietet die App an, die automatisch aufgerufenen Spiele ohne Ergebnis wieder zurückzunehmen.',
          'Jeder Tisch erscheint als Tischtennistisch mit Netz: links und rechts die beiden Seiten mit gewonnenen Sätzen (bei Mannschaften Teilspielen) und Satzergebnissen, am Netz Tischnummer und Spielzeit, darüber Konkurrenz, Runde und Zustand (läuft, frei, gesperrt, zu bestätigen, strittig). Bei Mannschaften steht darunter das laufende Teilspiel. Nach dem Ergebnis zeigt der freie Tisch noch 30 Minuten das letzte Spiel.',
          'Tisch antippen: Turnierleitung und Helfer bekommen die Funktionen dieses Tisches – Spiel aufrufen, Ergebnis eintragen, Tisch wechseln, Ansage wiederholen, Aufruf zurücknehmen und (nur Leitung) Tisch sperren oder freigeben. Spieler und Zuschauer öffnen damit das Spiel: Spielinformationen, beim eigenen Spiel auch Ergebnis eintragen oder bestätigen. Die Live-Anzeige zeigt dieselben Tische ohne Funktionen.',
          'Wer gerade an einem Tisch spielt, wird nicht ein zweites Mal aufgerufen. Gesperrte Tische (nur Leitung) bleiben frei.',
        ],
      },
      {
        titel: 'Aufruf aufs Handy',
        text: [
          'Spieler mit geöffneter App (Reiter „Meine Spiele“) bekommen beim Aufruf Ton, Vibration und einen Hinweis. Zuschauer können unter „Spiele“ einem Spieler folgen. Das klappt nur, solange die App geöffnet ist – ein Dienst von Google oder Apple wird bewusst nicht benutzt.',
        ],
      },
      {
        titel: 'Zeitplan',
        text: [
          'Die App schätzt das Turnierende aus der Zahl der Tische und der Spieldauer (2 Minuten Einspielen plus erwartete Sätze) und lernt aus den bisherigen Spielen. Die Leitung kann Spiele fest für Tisch und Uhrzeit planen. Bei mehrtägigen Turnieren nennt die Terminliste zusätzlich den gewählten Tag und Beginn jeder offenen Konkurrenz.',
        ],
      },
    ],
  },
  {
    id: 'leitstand',
    titel: 'Leitstand am PC',
    fuer: ['leitung', 'helfer'],
    einleitung:
      'Der Leitstand zeigt der Turnierleitung und Helfern mit der Aufgabe „Spielaufruf“ das ganze Spielgeschehen auf einer Seite – gedacht für PC, Laptop oder Tablet. Am PC öffnet er sich für die Leitung automatisch, sobald eine Konkurrenz läuft.',
    abschnitte: [
      {
        titel: 'Aufbau',
        text: [
          'Im dunklen Balken oben: Turniername mit „Spielerliste“ (ein-/ausblenden) direkt rechts daneben, die „Beleg-Automatik“ (Schalter mit ⓘ im gemeinsamen Rahmen), das Zahnrad und die Uhr. Der Briefumschlag (Bereich „Nachrichten“) und der Verbindungsstand stehen ganz oben im App-Balken neben „tt-turnier-App“. Die Farben der Tische (grün = frei, gelb = aufgerufen, rot = Spiel läuft, grau = gesperrt, rot gestrichelt = Spieler in Pause) erklärt das ⓘ neben „Tische“. Über das Zahnrad stellst du die Tischreihen (1–4), die Namensform der Spielerliste (Vor- oder Nachname zuerst), die Seite der Spielerliste und – als Turnierleitung – die Anzahl der Tische und den Hallenplan ein.',
          'Hallenplan (Turnierleitung): Zahnrad → „Tische anordnen …“. Einen Tisch antippen, dann den Platz, an den er soll – die beiden tauschen. Leere Felder sind Lücken (z. B. Gang oder Säule), „Lücke davor“ schiebt den gewählten Tisch eins weiter. „Tische je Reihe“ legt die Breite fest. Der Plan gilt auf allen Geräten, auch im Reiter „Tische“ und in der Live-Anzeige; „Ohne Plan“ stellt die Reihenfolge 1, 2, 3 … wieder her.',
          'Jede Tischkachel zeigt oben die Konkurrenz des Spiels, das dort gerade läuft (Kürzel und Gruppe), und direkt darunter den Status (Frei, Aufgerufen, Läuft). Läuft im Turnier nur eine Konkurrenz, steht oben nur die Gruppe. Bei mehreren Konkurrenzen hat jede eine eigene Farbe: Sie rahmt die Tischkachel und die offenen Spiele dieser Konkurrenz ein (Erklärung im ⓘ neben „Tische“). Die Kachel zeigt, seit wann aufgerufen ist bzw. gespielt wird, wann das Spiel voraussichtlich endet („Ende ca. 14:35“) und die Namen kurz als „Vorname N.“. „Start“, „Zurück“ und „Spielende“ stehen auf breiten Kacheln neben den Namen, auf schmalen darunter.',
          'Der Knopf ⋯ rechts im Band öffnet die Funktionen des Tisches: Ergebnis eintragen, Spiel auf einen anderen Tisch verlegen, bei Mannschaften den zweiten Tisch ändern, Ansage wiederholen, das letzte Spiel ansehen und (nur Turnierleitung) den Tisch sperren oder freigeben. Unter den Tischen steht der Zeitplan (aufklappen): voraussichtliches Ende, Belegung je Tisch, Beginn und Minuten je Satz.',
          'Im Zahnrad stellt jedes Gerät außerdem ein, ob Aufrufe angesagt werden, ob der Verlierer des vorigen Spiels am Tisch pfeift und ob bei jedem Aufruf nach dem Schiedsrichter gefragt wird.',
          'Darunter die offenen Spiele je Konkurrenz – je nach Bildschirmbreite in mehreren Spalten – mit voraussichtlichem Beginn („ca. 14:35“) und dem Knopf „Planen“ (Tisch und/oder Uhrzeit vorab festlegen, nur Leitung), daneben der Bereich „Ergebnisse eintragen“. Am Handy und Tablet steht die Spielerliste oben und wird bei Bedarf eingeblendet.',
          'Die Anzahl der Tische lässt sich auch im laufenden Turnier ändern (Zahnrad oder Reiter „Tische“ → „Aufruf auf diesem Gerät“). Wird ein Tisch weggenommen, auf dem gerade gespielt wird, bleibt er gestrichelt sichtbar, bis das Spiel beendet ist, und wird danach nicht mehr belegt.',
          'Jede Konkurrenz hat ein Kürzel (z. B. „HA“ für „Herren A“). Die App schlägt es aus dem Namen vor; ändern lässt es sich in den Einstellungen der Konkurrenz.',
        ],
      },
      {
        titel: 'Spielzettel: Aufruf, Start, Spielende',
        text: [
          'Ein Spiel am Griff ⠿ auf einen Tisch ziehen oder unter „Auf Tisch …“ einen Tisch wählen. Der Tisch wird gelb und zeigt, wer aufgerufen ist. Auf einen gelben Tisch gezogen, ersetzt das neue Spiel den Aufruf; das vorige geht zurück in die Liste und wird 5 Minuten nicht automatisch aufgerufen.',
          '„Start“ drücken, sobald der Spielzettel ausgegeben ist – der Tisch wird rot. „Spielende“ drücken, wenn der Zettel zurück ist: Der Tisch ist sofort frei, das Spiel steht unter „Ergebnisse eintragen“ mit „Ergebnis fehlt“. Das Ergebnis lässt sich später in Ruhe nachtragen; für Pausen und Wartezeiten zählt das Spielende, nicht der Zeitpunkt des Eintragens.',
          'Start und Spielende gibt es auch im Reiter „Tische“ beim Antippen eines Tisches. Wer ohne Spielzettel arbeitet, trägt wie bisher einfach das Ergebnis ein.',
          'Wurde ein Spiel irrtümlich gestartet, wählen Turnierleitung oder Helfer mit „Spielaufruf“ am Tisch „Spiel abbrechen“ und bestätigen die Sicherheitsabfrage. Tisch, Aufruf, Start und Ende werden zurückgesetzt; der Tisch ist wieder „Zuweisen“. Nach dem Start steht dafür nicht mehr „Aufruf zurücknehmen“ zur Verfügung. Ausgegebene Gruppenzettel müssen weiterhin als ganzer Zettel zurückgenommen werden. Abbruch und Fortsetzen stehen im Protokoll und lassen sich über die Rückgängigfunktion umkehren.',
        ],
      },
      {
        titel: 'Gruppenzettel an einen oder zwei Tische',
        text: [
          'Eine Gruppe spielt alle Spiele am selben Tisch. Aufrufen lässt sie sich im Leitstand über den Block „Gruppe an Tisch“ (ein oder zwei Tische) oder über die Auswahl auf einem freien Tisch („Ganze Gruppe an diesen Tisch“). Das geht in der Vorrunde und in Platzierungsgruppen. Alle Spieler der Gruppe gelten bis zur Rückgabe als beschäftigt; Automatik und andere Konkurrenzen rufen sie nicht anderweitig auf. Gibt es keine Gruppe mehr, die aufgerufen werden kann, ist der Block ausgeblendet.',
          'Bei zwei Tischen laufen die Spiele paarweise: 1–4/2–3, dann 1–3/2–4, dann 1–2/3–4. Die Tischkachel zeigt die Gruppe statt eines Einzelspiels. „Gruppenzettel drucken“ druckt ein Blatt mit allen Spielen zum Ausfüllen (Sätze, Sieger, Endstand), den Tischnummern und einem QR-Code zur Ergebniseingabe. „Alle Gruppenzettel drucken“ bzw. „Drucken → Gruppenspielzettel“ druckt alle Gruppen mit offenen Spielen auf einmal, je Gruppe ein Blatt.',
          'Ergebnisse vom Zettel trägt man über „Ergebnisse eintragen“ auf der Tischkachel ein – jederzeit, auch bevor der Zettel zurück ist. „Spielzettel zurück“ gibt die Tische frei, wenn die Gruppe fertig ist; alle Spiele ohne Ergebnis stehen danach unter „Ergebnisse eintragen“. Ein versehentlicher Aufruf lässt sich mit „Aufruf zurücknehmen“ rückgängig machen, solange noch kein Ergebnis der Gruppe eingetragen ist. Nur die Turnierleitung und Helfer mit der Aufgabe „Spielaufruf“ können Gruppenzettel ausgeben und zurücknehmen.',
        ],
      },
      {
        titel: 'Konkurrenz je Tisch',
        text: [
          'Die Turnierleitung kann jedem Tisch über das Feld „Bevorzugt: …“ zwischen Tischgrafik und den Knöpfen Start/Zurück/Spielende eine Konkurrenz zuordnen („Alle“ = jede); läuft nur eine Konkurrenz, entfällt das Feld. Die automatische Belegung nimmt an diesem Tisch dann nur Spiele dieser Konkurrenz, solange sie noch Spiele hat, die auf einen Aufruf warten. Ist sie fertig oder wartet sie nur noch auf Ergebnisse, hilft der Tisch bei den anderen Konkurrenzen aus. Von Hand lässt sich jedes Spiel an jeden Tisch rufen.',
        ],
      },
      {
        titel: 'Pause',
        text: [
          'In der Spielerliste Dauer wählen (10, 15 oder 30 Minuten), Spieler anhaken und „In Pause“. Ihre Spiele werden rot gestrichelt markiert und weder von Hand noch automatisch aufgerufen. Wer gerade am Tisch steht, wird übersprungen. Die Pause endet von selbst oder vorher über das × am Spieler bzw. „Pause beenden“.',
          'Darunter stehen unter „Einstellungen Pausenzeiten“ (zum Aufklappen) drei Werte: „Mindestpause zwischen Spielen“ (Ruhezeit nach jedem Spiel), „Pausenkontingent je Tag“ (Standard 45 Minuten) und „Sperrzeit nach einer Pause“ (Standard 30 Minuten). Kontingent und Sperrzeit gelten nur für Pausen, die Spieler selbst am Pausenkiosk anmelden – Wartezeiten zwischen den Spielen zählen nicht dazu. Pausen, die Turnierleitung oder Helfer hier vergeben, sind ausgenommen; so lässt sich auch nach Erreichen der Grenze noch eine Pause eintragen.',
          'Pausenkiosk (Eingabestation „Pausenraum“): Er zeigt immer die aufgerufenen und die nächsten Spiele. Spieler tippen „Pause anmelden“, wählen die Dauer und geben einmal ihre Kennung ein; angeboten werden nur Zeiten, die noch ins Tageskontingent passen. Mit „Pause beenden“ und Kennung endet die Pause vorzeitig – gezählt wird nur die genommene Zeit, die Sperrzeit beginnt ab dem Ende. Eine angefangene Eingabe verfällt nach 90 Sekunden.',
          'Pausenprognose: Liegt die voraussichtliche Spielzeit in der gewählten Pause, erscheint am Kiosk nach der Kennung bzw. im Leitstand vor dem Eintragen ein Hinweis. Er nennt den frühesten voraussichtlichen Beginn und warnt, wenn dadurch wahrscheinlich Tische leer stehen oder sich das Turnierende verschiebt. Möglich ist auch ein Vorschlag für eine kürzere Pause ohne Kollision. Die Prognose blockiert die Pause nie; sie kann sich durch den tatsächlichen Turnierverlauf ändern.',
        ],
      },
      {
        titel: 'Automatik und Wartezeit',
        text: [
          'Beim Einschalten der Beleg-Automatik fragt der Leitstand, ob sie an allen Tischen belegen soll. „Nein“ schaltet sie an, aber an keinem Tisch – die Haken erscheinen an allen Tischen, und du setzt sie dort, wo die Automatik belegen soll. Beim Ausschalten bietet er an, automatisch aufgerufene Spiele ohne Ergebnis zurückzunehmen.',
          '„Freie Tische automatisch belegen“ (nur Turnierleitung im Leitstand) ruft für jeden frei werdenden Tisch das nächste spielbare Spiel auf – sofort beim Einschalten bzw. sobald der Haken an einem Tisch gesetzt ist. Der Check-in ist dafür keine Voraussetzung: Sind Spieler noch nicht eingecheckt, erscheint oben eine Rückfrage mit ihren Namen – „Aufrufen“ ruft das Spiel auf (beim Spielstart wird eingecheckt), „Ablehnen“ stellt es 5 Minuten zurück und der Tisch bekommt das nächste Spiel. Vorrang hat das Spiel, in dem jemand am längsten wartet – gerechnet ab dem Ende seines letzten Spiels; wer noch gar nicht gespielt hat, kommt zuerst. Wer gerade gespielt hat, kommt erst danach dran, außer niemand sonst kann spielen. Die Mindestpause aus den Pauseneinstellungen der Spielerliste gilt weiter.',
          'Die Liste der offenen Spiele steht in derselben Reihenfolge. Die Wartezeit steht hinter dem Spieler bzw. Paar, das länger wartet (bei Gleichstand bei beiden); hat noch keiner gespielt, steht nichts dabei. Namen erscheinen nach der Namensform im Zahnrad als „Vorname N.“ oder „Nachname V.“ – ist nur ein Name eingetragen oder gäbe es dieselbe Kurzform zweimal, steht der volle Name. Die Mindestpause lässt sich auch im Pausenbereich der Spielerliste einstellen. Die Automatik läuft auf dem Gerät, auf dem sie eingeschaltet ist, solange das Turnier dort geöffnet ist – egal welcher Reiter gerade zu sehen ist.',
        ],
      },
      {
        titel: 'Spielerliste',
        text: [
          'Sortieren nach Gruppe, Klasse, Verein oder A–Z: einfach auf das Wort tippen, die Wahl ist unterstrichen. Ob Vor- oder Nachname zuerst steht, stellst du im Zahnrad ein. Dieselbe Sortierung und dieselben Farbfilter gibt es im Reiter „Teilnehmer“. Die farbigen Knöpfe neben der Liste zeigen nur die Spieler eines Vereins, einer Gruppe, einer Klasse bzw. eines Anfangsbuchstabens. An jedem Spieler steht, ob er spielt, aufgerufen ist, Pause macht oder wie lange er schon wartet.',
        ],
      },
    ],
  },
  {
    id: 'helfer',
    titel: 'Helfer und ihre Aufgaben',
    fuer: ['leitung', 'helfer'],
    einleitung: 'Jede Helferkennung hat eine oder mehrere Aufgaben. Die Turnierleitung stellt sie unter „Zugänge“ ein; Änderungen gelten sofort.',
    abschnitte: [
      {
        titel: 'Aufgaben',
        text: [
          '• Ergebnisse: alle Ergebnisse eintragen (gelten amtlich, ohne Bestätigung).',
          '• Spielaufruf (Sprecher): Spiele an Tische aufrufen und Aufrufe zurücknehmen.',
          '• Kasse: Check-in und Startgeld; nur die Kasse sieht Zahlungen und die Bankverbindung.',
          '• Oberschiedsrichter: Ergebnisse eintragen, Anfechtungen entscheiden und Ergebnisse löschen.',
        ],
      },
    ],
  },
  {
    id: 'mannschaft',
    titel: 'Mannschaftsturniere',
    fuer: ['leitung', 'helfer', 'spieler'],
    einleitung: 'Mannschaften aus den Spielern des Turniers, Begegnungen mit Einzeln und Doppeln nach einem Spielsystem der Wettspielordnung.',
    abschnitte: [
      {
        titel: 'Sollstärke, Ersatzregel, Wechsel',
        text: [
          'Sollstärke: wie viele Spieler eine Mannschaft melden muss bzw. darf (leer = aus dem Spielsystem). Gilt für Meldung, Online-Anmeldung und Check-in.',
          'Ersatzregel bei Unterbesetzung: Statt fehlende Positionen kampflos abzugeben (Wettspielordnung), dürfen Anwesende bis zu der eingestellten Zahl von Positionen zusätzlich übernehmen – in der Aufstellung steht ein Spieler dann auf zwei Positionen.',
          'Wechsel in der Begegnung: In der Aufstellung kann die Mannschaftsführung für einzelne Einzel einen anderen Spieler der Mannschaft einsetzen. Wechselspieler zählen nicht für die Setzung (TTR-Durchschnitt der Stammspieler).',
        ],
      },
      {
        titel: 'Klassen nach Team-Wertung (z. B. 2er-Teams)',
        text: [
          'Alle Teams zuerst in eine Mannschafts-Konkurrenz melden. Dort „Nach Team-Wertung in Klassen aufteilen“: Die Summe der LivePZ bzw. TTR der Stammspieler entscheidet (Vorschlag: D bis 2100, C bis 2400, B bis 2700, A bis 3100). Teams mit Hobbyspielern kommen wahlweise in die unterste Klasse.',
          'Für einen Stichtag laut Ausschreibung (z. B. 31.03.) unter „Einstellungen“ → „Wertung“ einen eigenen Stichtag wählen und die Werte abgleichen. Nicht abgeglichene Spieler zeigt die Aufteilung als Hinweis an.',
          'Gruppenanmeldungen kann die Mannschaftsleitung bis zum Vortag über ihren Link ändern (Spieler ersetzen oder streichen). Unter „Teilnehmer“ → „Anmeldungen“ übernimmt die Leitung die Änderung ins Turnier.',
        ],
      },
      {
        titel: 'Anlegen',
        text: [
          '1. Unter „Konkurrenzen“ eine neue Konkurrenz mit „Mannschaft“ anlegen und das Spielsystem wählen: Bundessystem, Werner-Scheffler-System, Sechser-Paarkreuz-System, Braunschweiger System, Corbillon-Cup, Zweier-System (2 Einzel + Doppel), Zweier-System mit gekreuzten Einzeln (bei 1:1 erst A1–B2 und A2–B1, bei 2:2 das Doppel), Olympisches System, Swaythling-Cup oder eine eigene Spielfolge. Möglich sind Gruppen + K.-o., Gruppen + Platzierungsgruppen, Jeder gegen jeden und K.-o.',
          '2. Bei der Konkurrenz „Mannschaft melden“: Name, Verein, Spieler (mehr als nötig ist erlaubt) und die Mannschaftsführung wählen.',
          '3. Auslosen und starten wie bei Einzeln. Eine Begegnung belegt einen Tisch – mit „Eine Begegnung spielt an zwei Tischen“ zwei; beim Aufruf (auch automatisch) kommt der zweite Tisch dazu.',
          'Braunschweiger System: Jede Mannschaft tritt als Dreier- oder Vierermannschaft an (Einzelposition 4 leer = Dreier). Die Spielfolge richtet sich danach, zwei Doppel gibt es nur bei Vierer gegen Vierer. Es werden immer alle 10 Spiele gespielt, 5:5 ist ein Unentschieden.',
        ],
      },
      {
        titel: 'Aufstellung und Ergebnisse',
        text: [
          'Ein Tipp auf die Begegnung öffnet die Aufstellungen und die Spiele. Die Mannschaftsführung gibt mit ihrer Spielerkennung die Aufstellung ab – die des Gegners sieht sie erst, wenn beide abgegeben haben. Leere Positionen gehen kampflos an den Gegner.',
          'Spieler tragen ihre eigenen Spiele ein, die Mannschaftsführung alle Spiele ihrer Begegnung; der Gegner bestätigt wie gewohnt. Leitung und Helfer tragen amtlich ein.',
          'Ist die Begegnung entschieden, entfallen die übrigen Spiele (außer bei „Alle Spiele austragen“). Sieg 2:0, Unentschieden 1:1 Punkte. Tabelle nach Punkten, Spiel-, Satz- und Balldifferenz, dann direkter Vergleich. Im K.-o. entscheiden bei Gleichstand Sätze, dann Bälle, dann das Los der Turnierleitung.',
          'Unter „Drucken“ gibt es den Spielbericht je Begegnung mit Aufstellungen, Satzergebnissen und Unterschriftenfeldern.',
        ],
      },
      {
        titel: 'Startgeld',
        text: ['Das Startgeld einer Mannschafts-Konkurrenz gilt je Spieler der Mannschaft. Mannschaften meldet die Turnierleitung von Hand oder eine Mannschaftsführung über die Online-Anmeldung (Meldeweg „Mannschaft“).'],
      },
    ],
  },
  {
    id: 'anmeldung',
    titel: 'Online-Anmeldung',
    fuer: ['leitung', 'spieler'],
    einleitung: 'Spieler melden sich über einen Link selbst an. Ist eine Konkurrenz voll, kommen sie auf die Warteliste und rücken automatisch nach.',
    abschnitte: [
      {
        titel: 'Anmeldeseite: Karten und drei Meldewege',
        text: [
          'Die Anmeldeseite zeigt jede Konkurrenz als Karte: Termin und Beginn, Spielsystem, wer mitspielen darf (Q-TTR, Jahrgänge, Geschlecht), Startgeld und freie Plätze. Namen von Gemeldeten stehen dort nie.',
          'Oben wählst du, wie du meldest: „Allein“ (nur dich), „Als Doppel“ (du und deine Partnerin bzw. dein Partner – sie bzw. er bestätigt per Mail; erscheint nur, wenn es ein Doppel gibt) oder „Mannschaft“ (als Mannschaftsführer/in mehrere Spieler auf einmal). Die Knöpfe auf einer Karte wählen den Weg und die Konkurrenz zugleich.',
          'Bei „Mannschaft“ wählst du für jeden Spieler einzeln, wofür er gemeldet wird: Einzel ankreuzen, im Doppel die Partnerin bzw. den Partner aus deiner Liste wählen (bei ihr bzw. ihm erscheint die Auswahl von selbst), in Mannschafts-Konkurrenzen die Mannschaft wählen oder eine neue anlegen.',
          'Ermäßigtes Startgeld: In der Konkurrenz unter „Startgeld“ kannst du z. B. „5 € Erwachsene / Jugend frei“ einstellen – ermäßigter Betrag (0 = frei), ältester Jahrgang, der ermäßigt zahlt, und eine Bezeichnung. Die Anmeldung fragt dann freiwillig nach dem Jahrgang; ohne Angabe gilt das volle Startgeld. Kasse und Siegprämien rechnen mit dem tatsächlichen Betrag.',
        ],
      },
      {
        titel: 'Gruppen- und Mannschaftsanmeldung',
        text: [
          'Neben der Einzelanmeldung kann eine volljährige Mannschaftsleitung (z. B. Jugendwart) mehrere Personen gesammelt melden – auch Minderjährige, ohne deren E-Mail-Adressen. Sie bestätigt, dass die Erziehungsberechtigten einverstanden sind; alle Mails (Bestätigung, Nachrichten, Ergebnisse) gehen an sie. Bei Jugendturnieren ist das der einzige Weg online.',
          'Je Doppel- bzw. Mannschafts-Konkurrenz legst du die Anmeldeform fest: nur Paare bzw. ganze Mannschaften, nur Einzelne (du bildest Paare und Mannschaften selbst) oder beides.',
          'Eine Mannschaft braucht Namen und Verein, Spieler innerhalb der Sollstärke und eine Mannschaftsführung – eine Spielerin bzw. ein Spieler oder die Mannschaftsleitung selbst als Begleitperson. Wechselspieler werden gekennzeichnet.',
          '„Übernehmen“ legt die Personen als Spieler an (die Begleitperson ohne Meldung und Startgeld), meldet Einzel und bildet Paare und Mannschaften.',
        ],
      },
      {
        titel: 'Für die Turnierleitung',
        text: [
          'Unter „Teilnehmer“ → „Online-Anmeldungen“ (nur online) gibt es zwei Tabs: In „Einrichten“ wählst du Konkurrenzen aus, trägst Meldeschluss und Hinweis ein und öffnest die Anmeldung. Höchstzahl und Startgeld stellst du je Konkurrenz ein. Den Link bzw. QR-Code gibst du weiter, etwa in der Turnierausschreibung. „Anmeldungen“ zeigt die Liste.',
          'Mit „Übernehmen“ kommen bestätigte Anmeldungen ins Turnier. Doppel bildest du selbst, der Partnerwunsch steht in der Liste – mit dem Hinweis, ob die Partnerin bzw. der Partner per Mail bestätigt hat.',
          'Mannschaften stehen als eigener Block oben, sortiert nach Konkurrenz und Mannschaftsname – so bearbeitest du sie zügig hintereinander.',
          'Nach der Übernahme schickst du mit „Bestätigung senden“ eine Mail an die angemeldete Person bzw. bei Mannschaften an die Mannschaftsleitung. Den Text passt du unter „Bestätigung nach der Übernahme“ an (gemerkt je Gerät und Turnier, ohne Links); die übernommenen Meldungen hängt die App selbst an. Ohne E-Mail-Adresse bietet sie „Text für WhatsApp“ und „Text kopieren“ an.',
          'Wer sich anmeldet, bekommt sofort eine Eingangsbestätigung: mit E-Mail-Adresse in der Bestätigungsmail, sonst direkt auf dem Bildschirm.',
          'Neue Sparten können die Anmeldung erst nach 7 Tagen öffnen (Schutz vor Missbrauch), außer der Administrator schaltet sie früher frei.',
          'Online anmelden können sich nur Volljährige. Bei Jugendturnieren (Schalter unter „Einstellungen“) gibt es keine Einzelanmeldung online – Minderjährige meldet der Verein bzw. eine Mannschaftsleitung.',
          'Für eure Ausschreibung gibt es unter „Online-Anmeldungen“ und „Einstellungen“ einen Textbaustein zum Datenschutz.',
        ],
      },
      {
        titel: 'Für Spieler',
        text: [
          'Formular ausfüllen, dann den Link in der Mail öffnen und „Anmeldung jetzt bestätigen“ tippen – erst dann gibt es einen Platz. Über denselben Link siehst du deinen Stand (Platz oder Warteliste), das Startgeld mit GiroCode für die Banking-App und kannst dich bis zum Vortag abmelden.',
          'Online anmelden kannst du dich ab 18. Bist du jünger, meldet dich dein Verein bzw. deine Mannschaftsleitung an.',
          'Meldest du dich mit Partner/in für ein Doppel, gib auch deren E-Mail an: Sie bekommt nach deiner Bestätigung eine Mail und bestätigt selbst.',
          'Anmeldungen werden 30 Tage nach dem Turniertag gelöscht, unbestätigte nach 24 Stunden.',
        ],
      },
    ],
  },
  {
    id: 'nachrichten',
    titel: 'Nachrichten, Posteingang und Verteiler',
    fuer: ['leitung', 'helfer', 'spieler'],
    einleitung:
      'Die Turnierleitung erreicht alle Beteiligten direkt in der App: Jede Kennung hat einen Eingang im Bereich „Nachrichten“ (Briefumschlag oben im Turnier). Wer sich online angemeldet hat, bekommt Nachrichten zusätzlich per E-Mail.',
    abschnitte: [
      {
        titel: 'Posteingang',
        text: [
          'Mit deiner Kennung angemeldet, zeigt der Briefumschlag ✉ neben dem Turniernamen, wie viele Nachrichten neu sind. Antippen öffnet den Bereich „Nachrichten“ (auch im Menü unter „Verwaltung“) mit den Ordnern „Eingang“, „Gesendet“ und „Neue Nachricht“ (die beiden letzten nur für die Turnierleitung); neue Nachrichten sind markiert und gelten danach als gelesen.',
          'Kommt eine neue Nachricht, während das Turnier offen ist, erscheint oben ein Hinweis. Die App fragt alle zwei Minuten nach.',
          'Mit einem Konto (ohne Kennung) siehst du statt des Posteingangs ✉ die gesendeten Nachrichten des Turniers und wie viele E-Mails noch in der Warteschlange sind.',
        ],
      },
      {
        titel: 'Nachricht an Teilnehmer (Turnierleitung)',
        text: [
          'Unter „Teilnehmer“ → „Nachricht an Teilnehmer“ wählst du die Empfänger – auch mehrere Gruppen zugleich:',
          '• alle Teilnehmer oder die einer Konkurrenz',
          '• eingecheckt bzw. noch nicht eingecheckt (z. B. „Bitte bis 9:45 an der Kasse melden“)',
          '• Mannschaftsführung, Helfer, weitere Turnierleitungen',
          '• Warteliste der Online-Anmeldung (nur per E-Mail, weil sie noch keine Kennung haben)',
          'Mit dem Häkchen „zusätzlich per E-Mail“ bekommen Online-Angemeldete die Nachricht auch als Mail, bei Gruppenanmeldungen die Mannschaftsleitung. Die Mails gehen gedrosselt raus; bei vielen Empfängern dauert es einige Minuten. Auf der Zentrale gibt es nur den Posteingang.',
          'Höchstens 10 Nachrichten je Turnier und Tag.',
        ],
      },
      {
        titel: 'Ergebnisse verschicken',
        text: [
          'Nach „Turnier abschließen“ (Einstellungen) erscheint „Ergebnisse verschicken“. Jede Person mit Kennung bekommt ihre Platzierung und die Ergebnisliste in den Posteingang, Online-Angemeldete zusätzlich per E-Mail.',
          'Die Liste folgt euren Einstellungen: Namen in Kurzform, wenn so eingestellt (bei Jugendturnieren immer), verdeckte Konkurrenzen ohne Stand. Vorher unter „Sichtbarkeit“ veröffentlichen.',
          'Das geht höchstens dreimal je Turnier – z. B. nach einer Korrektur und erneutem Abschluss.',
        ],
      },
      {
        titel: 'Verteiler für künftige Turniere',
        text: [
          'Wer Einladungen zu euren nächsten Turnieren möchte, setzt bei der Online-Anmeldung ein Häkchen oder trägt sich über den Link aus den Einstellungen des Turniers ein. Jede Person bestätigt per Mail (Double-Opt-In); unter 18 nur mit Einverständnis der Erziehungsberechtigten.',
          'Die Spartenleitung sieht den Verteiler unter „Sparte“ und schickt dort Ankündigungen (höchstens drei am Tag). In jeder Mail steht ein Link zum Abbestellen; dann ist der Eintrag sofort gelöscht.',
        ],
      },
    ],
  },
  {
    id: 'kasse',
    titel: 'Kasse, Check-in und Quittungen',
    fuer: ['leitung', 'helfer'],
    einleitung: 'Im Reiter „Kasse & Check-in“ checkst du Spieler am Turniertag ein und buchst das Startgeld. Oben stehen groß, wie viele noch fehlen, daneben „Kassenliste drucken“ und (Turnierleitung) ganz rechts „Nicht Eingecheckte streichen“. Darunter die Meldungen alphabetisch nach Nachnamen – erst von oben nach unten, dann in der nächsten Spalte. Beträge und Siegprämien klappst du ganz unten unter „Beträge und Siegprämien“ auf; die Siegprämien sieht nur die Turnierleitung.',
    abschnitte: [
      {
        titel: 'Startgeld kassieren oder nur Check-in',
        text: [
          'Ob Startgeld kassiert wird, legst du beim Anlegen im Startassistenten („Startgeld kassieren“) oder später unter „Einstellungen“ → „Kasse und Quittung“ → „Startgeld an der Kasse kassieren“ fest.',
          'Ist der Haken aus – oder hat keine Konkurrenz ein Startgeld –, heißt der Bereich nur „Check-in“: Es gibt keinen €-Knopf, keine Beträge, keine Quittungen, keine Siegprämien und statt der Kassenliste eine Check-in-Liste. Ein Startgeld an den Konkurrenzen ist dann nur ein Hinweis für Ausschreibung und Online-Anmeldung (ohne Bankverbindung).',
          'Bei einer jahrgangsabhängigen Ermäßigung steht in der Kassenzeile und in der gedruckten Kassenliste „ermäßigt laut Selbstauskunft (Jahrgang XXXX)“ – auch bei einer kostenlosen Ermäßigung. Diese Angabe sehen ausschließlich Turnierleitung und Helfer mit der Aufgabe „Kasse“, niemals Zuschauer.',
        ],
      },
      {
        titel: 'Siegprämien',
        text: [
          'Unter „Kasse & Check-in“ → „Beträge und Siegprämien“ richtet die Turnierleitung je Konkurrenz mit Startgeld eine Prämie ein: Einbehalt des Vereins (Prozent oder fester Betrag) und Verteilung (Prozent-Vorlage wie 50/30/20 oder feste Beträge je Platz).',
          'Grundlage ist nur das tatsächlich bezahlte Startgeld (Erlassenes zählt nicht). Beträge werden auf volle Euro abgerundet, der Rest bleibt beim Verein. Geteilte Plätze teilen sich die Prämien, je Paar bzw. Mannschaft gibt es eine. Bis zum Ende der Konkurrenz steht „voraussichtlich“.',
          'Ausgezahlt wird an der Kasse mit Beleg (Unterschrift der Empfängerin bzw. des Empfängers); eine falsche Auszahlung storniert die Turnierleitung. Bitte vor dem ersten Einsatz den Hinweis zur Gemeinnützigkeit (§ 67a AO) mit eurer Steuerberatung klären.',
        ],
      },
      {
        titel: 'Check-in vor der Auslosung, Mannschaften',
        text: [
          'Mit „Auslosung erst nach abgeschlossenem Check-in“ (Kasse & Check-in) lässt sich jede Konkurrenz erst auslosen, wenn ihr Check-in abgeschlossen ist. „Alle anwesend“ checkt den Rest ein; bei „Check-in abschließen“ kann die Turnierleitung Fehlende streichen.',
          'Mannschaften checkt die Mannschaftsführung auf einmal ein: „Mannschaft da“ vermerkt alle Spieler und kassiert ihr Startgeld bar. Wer fehlt, wird danach einzeln auf „Nicht da“ gesetzt; unter der Sollstärke erscheint ein Hinweis (Nachbesetzen unter „Teilnehmer“ bis zur Höchstzahl).',
        ],
      },
      {
        titel: 'Ablauf',
        text: [
          '1. Unter „Einstellungen“ → „Kasse und Quittung“ „Startgeld an der Kasse kassieren“ einschalten, Verein, Anschrift und – für Überweisungen – die IBAN eintragen. Vorgaben fürs nächste Turnier stehen im Konto.',
          '2. Je Konkurrenz das Startgeld festlegen.',
          '3. Am Turniertag: Spieler suchen, „Da“ tippen, über den €-Knopf rechts den Betrag als bar, Überweisung oder erlassen buchen. Die Quittung lässt sich sofort drucken oder als PDF speichern.',
          '4. Vor der Auslosung räumt „Nicht Eingecheckte streichen“ die Meldelisten auf.',
        ],
      },
      {
        titel: 'Wichtig',
        text: [
          'Buchungen lassen sich nur stornieren, nicht rückgängig machen – so bleiben ausgegebene Quittungen gültig. Ob ein Umsatzsteuer-Hinweis auf die Quittung gehört, entscheidet ihr als Verein (im Zweifel steuerlich beraten lassen).',
          'Ändert jemand anderes als dein Konto die IBAN, bekommst du eine Mail.',
        ],
      },
      {
        titel: 'Ohne Netz kassieren',
        text: [
          'Jemand zahlt vorab, z. B. beim Training in der Halle ohne Netz? Kein Problem: Öffne das Turnier einmal mit Netz auf deinem Handy (als Leitung oder mit einer Helferkennung mit Aufgabe Kasse). Danach öffnen sich App und Turnier auch offline. Buchungen und Check-ins werden auf dem Handy gespeichert und automatisch nachgetragen, sobald wieder Netz da ist. Oben steht so lange „Kein Netz“ und die Zahl der wartenden Einträge.',
        ],
      },
    ],
  },
  {
    id: 'anzeige',
    titel: 'Live-Anzeige, Druck und Export',
    fuer: ['leitung', 'helfer', 'zuschauer'],
    einleitung: 'Für Beamer, Aushang und Siegerehrung.',
    abschnitte: [
      {
        titel: 'Live-Anzeige',
        text: [
          'Unter „Drucken“ → „Live-Anzeige“ (oder #/live/<Turnierkennung>) am Laptop mit Beamer oder Fernseher öffnen und auf Vollbild stellen. Die Seiten wechseln von selbst, neue Aufrufe erscheinen groß, auf Wunsch mit Ansage.',
        ],
      },
      {
        titel: 'Drucken und Export',
        text: [
          'Spielzettel mit QR-Code, Gruppenübersichten und ausgegebene Gruppenzettel mit Spielfolge, Kreuztabelle, Tischnummern und QR-Code zur Ergebniseingabe, K.-o.-Baum, Ergebnisliste, Teilnehmerliste, Aushang, Urkunden, Kassenliste und Quittungen. Am Handy und in der Zentrale öffnet sich der Druckdialog – dort gibt es auch „Als PDF speichern“.',
          'Der Haupt-Turnierbaum nutzt dasselbe Blatt wie die Tabellen: Veranstaltung, Datum und Konkurrenz stehen oben; Setzplätze sowie die Plätze 1 und P sind rot. Er enthält Linien und eine Sieger-Zeile und lässt sich auch als leere Vorlage drucken. Der Druck ist für DIN A4 quer und Schwarz-Weiß-Druck geeignet; große Bäume werden auf Teilbäume und eine Endrundenseite verteilt. Bedienelemente erscheinen nicht im Druck. Trost- und Verliererbäume behalten ihre bisherige Kästchen-Ansicht.',
          'CSV-Export für Excel: Spieler, Ergebnisse und Endstand.',
        ],
      },
    ],
  },
  {
    id: 'sichtbarkeit',
    titel: 'Was sehen Spieler und Zuschauer?',
    fuer: ['leitung', 'spieler', 'zuschauer'],
    einleitung: 'Zuschauer brauchen nur die Turnierkennung. Sie sehen nur die Live-Anzeige – und nur, solange das Turnier läuft: von der ersten gestarteten Konkurrenz bis 7 Tage nach dem Ende. Davor und danach steht dort nur ein Hinweis auf Beginn bzw. Ende.',
    abschnitte: [
      {
        titel: 'Datenschutz',
        text: [
          '• Jahrgang, Geschlecht, Startgeld, Check-in und Bankverbindung sehen nur Turnierleitung und Kasse.',
          '• Zuschauer sehen nicht, wer etwas eingetragen hat, und keine frei eingetippten Schiedsrichter-Namen.',
          '• Die Leitung kann Nachnamen für Zuschauer abkürzen („Max M.“) – bei Jugendturnieren empfohlen.',
          '• Entfernte Spieler erscheinen für Spieler und Zuschauer nur noch als „Entfernt“, auch im Protokoll.',
        ],
      },
      {
        titel: 'Verdeckte Stände',
        text: [
          'Tabellen, Platzierungen und den K.-o.-Baum kann die Leitung bis zur Siegerehrung verdecken und dann mit „Ergebnisse veröffentlichen“ aufdecken. Einzelne Ergebnisse bleiben sichtbar, damit jeder weiß, wann er spielt – wer alle mitschreibt, könnte den Stand also selbst ausrechnen. Verdecken sorgt für Spannung, ist aber kein Geheimnis.',
        ],
      },
    ],
  },
  {
    id: 'datenschutz',
    titel: 'Jugendturnier, Löschfristen, Kennungen',
    fuer: ['leitung'],
    einleitung: 'Was die App für den Datenschutz tut – und was ihr als Verein dazu einstellt.',
    abschnitte: [
      {
        titel: 'Jugendturnier',
        text: [
          'Schalter beim Anlegen bzw. unter „Einstellungen“: Zuschauer sehen Namen nur in Kurzform („Max M.“), die Online-Einzelanmeldung ist zu, die App-Wertung ist aus (lässt sich einschalten). Spielen laut Jahrgang Minderjährige mit und der Schalter ist aus, weist die App darauf hin.',
        ],
      },
      {
        titel: 'Automatische Löschung',
        text: [
          'Jedes Online-Turnier wird 12 oder 24 Monate (wählbar) nach dem Turniertag automatisch gelöscht, ohne Datum nach der letzten Änderung. 30 Tage vorher bekommt die Turnierleitung eine Mail mit einer Sicherungsdatei.',
          'Sicherungen per Mail enthalten keine E-Mail-Adressen und keine Bankverbindung. Neue Empfänger außerhalb der Turnierleitung bekommen sie erst, nachdem sie ihre Adresse über einen Link bestätigt haben.',
        ],
      },
      {
        titel: 'Turnierkennung',
        text: [
          'Die App vergibt eine zufällige Turnierkennung aus 8 Zeichen ohne verwechselbare Zeichen (z. B. „K7QM 3XRP“). Du kannst auch eine Wunschkennung wählen (4–12 Zeichen, z. B. „VM-2027“) – leichter anzusagen, aber auch leichter zu erraten; bei Jugendturnieren besser die Zufallskennung. Groß/klein ist egal. Gelöschte Turnierkennungen sind 180 Tage gesperrt.',
        ],
      },
    ],
  },
  {
    id: 'sicherung',
    titel: 'Sicherung und Abschluss',
    fuer: ['leitung'],
    einleitung: 'Online-Turniere werden regelmäßig per Mail gesichert, Turniere auf einem einzelnen Gerät als Datei.',
    abschnitte: [
      {
        titel: 'Sicherung',
        text: [
          'Unter „Einstellungen“ stellst du bis zu 3 Empfänger und den Takt ein (Standard: alle 30 Minuten, nur bei Änderungen). Die Mail enthält eine lesbare Übersicht und die Sicherungsdatei. Fügt jemand mit einer Leitungskennung Empfänger hinzu, bekommt dein Konto eine Mail.',
          '„Wiederherstellen“ (Startseite) legt aus einer Sicherungsdatei ein neues Turnier an.',
        ],
      },
      {
        titel: 'Abschließen und löschen',
        text: [
          '„Turnier abschließen“ verschickt eine letzte Sicherung. Danach bleibt das Turnier lesbar, bis du es unter „Einstellungen“ löschst oder das Konto gelöscht wird.',
        ],
      },
    ],
  },
  {
    id: 'zentrale',
    titel: 'Zentrale ohne Internet',
    fuer: ['leitung'],
    einleitung: 'In Hallen ohne Netz wird ein Android-Gerät zur Zentrale: Es spannt ein WLAN auf, alle anderen Geräte (auch iPads) treten per QR-Code bei.',
    abschnitte: [
      {
        titel: 'So geht es',
        text: [
          '1. Die App „TT-Zentrale“ (APK aus dem GitHub-Release „zentrale“) auf dem Android-Gerät installieren.',
          '2. Handy-Hotspot einschalten (oder Hallen-WLAN nutzen), Name und Passwort in der App eintragen – daraus entsteht ein QR-Code zum Verbinden.',
          '3. Ein Online-Turnier mit „Übernehmen“ auf die Zentrale holen (online ist es dann gesperrt) und nach dem Turnier zurückgeben – oder direkt auf der Zentrale ein Turnier anlegen.',
          '4. Gerät am Strom lassen; die Zentrale hält den Bildschirm-Schlaf vom Server fern.',
        ],
      },
      {
        titel: 'Einzelgerät',
        text: [
          'Ganz ohne Server läuft ein Turnier auf einem einzigen Gerät (Demo oder Zentrale). Denk an die Sicherungsdatei – die App erinnert dich daran.',
        ],
      },
    ],
  },
  {
    id: 'probleme',
    titel: 'Wenn etwas nicht klappt',
    fuer: ['leitung', 'helfer', 'spieler', 'zuschauer'],
    einleitung: 'Die häufigsten Fragen.',
    abschnitte: [
      {
        titel: 'Häufige Fragen',
        text: [
          '• „Nicht angemeldet – Einträge werden nicht gesendet“: Die Kennung wurde gesperrt oder neu ausgegeben. Neuen Link von der Turnierleitung holen.',
          '• „Eintrag abgelehnt“: Der Server hat einen Eintrag nicht angenommen, etwa weil deine Kennung diese Aufgabe nicht hat. Mit „Verwerfen“ entfernen.',
          '• Einträge warten: Das Gerät ist offline. Einfach weitermachen – gesendet wird automatisch.',
          '• Zu viele Versuche: Nach mehreren falschen Kennungen bremst der Server. Ein paar Minuten warten.',
          '• Fehler gefunden oder Wunsch? Über „Kontakt“ unten auf jeder Seite.',
        ],
      },
    ],
  },
];

/** Suchtext eines Kapitels (klein geschrieben) */
function suchtext(k: HandbuchKapitel): string {
  return [k.titel, k.einleitung, ...k.abschnitte.flatMap((a) => [a.titel, ...a.text])].join(' ').toLocaleLowerCase('de');
}

/** Kapitel für Rolle (null = alle) und Suchbegriffe (alle Wörter müssen vorkommen) */
export function handbuchFiltern(rolle: HandbuchRolle | null, suche: string): HandbuchKapitel[] {
  const woerter = suche.toLocaleLowerCase('de').split(/\s+/).filter(Boolean);
  return HANDBUCH.filter((k) => (rolle === null || k.fuer.includes(rolle)) && woerter.every((w) => suchtext(k).includes(w)));
}
