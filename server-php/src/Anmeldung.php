<?php
declare(strict_types=1);

namespace TtTurnier;

/**
 * Online-Anmeldung mit Warteliste (ab 0.11, Vertrag: shared/protokoll.ts „Online-Anmeldung“).
 *
 * - Die Turnierleitung öffnet die Anmeldung (Konkurrenzen, Höchstzahl, Startgeld, Meldeschluss).
 * - Spieler melden sich über den Link an und bestätigen per Mail (Link 24 Stunden gültig, danach gelöscht).
 * - Mit der Bestätigung bekommen sie je Konkurrenz einen Platz oder einen Wartelistenplatz;
 *   sagt jemand ab, rückt der Erste der Warteliste nach (Mail).
 * - E-Mail-Adressen bleiben hier und stehen nie in den Ereignissen. 30 Tage nach dem Turniertag
 *   werden alle Anmeldungen des Turniers gelöscht (Wartung).
 */
final class Anmeldung
{
    private const BESTAETIGEN_DAUER = 86400;
    /** Ab 09.12.2026: Fassung des Textes zur Aufnahme in den Spielerpool */
    private const POOL_EINWILLIGUNG_FASSUNG = '2026-12-09';
    private const EMAIL_TAGE = 30;   // ab 09.12.2026: 30 Tage nach dem letzten Turniertag (vorher 28)
    private const EMAIL_EINWILLIGUNG_FASSUNG = 'turnierkontakt-1';
    private const LOESCHEN_NACH_TAGEN = 30;          // shared/protokoll.ts ANMELDUNG_LOESCHEN_NACH_TAGEN
    private const MAX_KONKURRENZEN = 30;
    /** Bestätigte Anmeldungen je Turnier */
    private const MAX_JE_TURNIER = 1000;
    /** Unbestätigte je Turnier (gleichzeitig) und neue je Turnier und Stunde bzw. je Konto und Tag (gegen Missbrauch als Mail-Schleuder) */
    private const MAX_UNBESTAETIGT = 200;
    private const MAX_JE_TURNIER_STUNDE = 60;
    private const MAX_JE_KONTO_TAG = 300;
    /** Ersatzfrist: spätestens so viele Tage nach der Anmeldung gelöscht, auch wenn das Turnierdatum verschoben wird */
    private const LOESCHEN_SPAETESTENS_TAGE = 180;
    private const ANGABEN = ['ttr', 'klasse', 'geschlecht', 'jahrgang'];
    private const ID_ZEICHEN = 'abcdefghijkmnpqrstuvwxyz23456789';
    /** Doppel/Mixed mit Partnerin oder Partner je Anmeldung (jede/r bekommt eine Bestätigungsmail) */
    private const MAX_PARTNER = 5;
    /** Spätere Mails enthalten keinen neuen Link (es gibt einen Schlüssel je Anmeldung, gespeichert nur als Hash) */
    private const LINK_HINWEIS = 'Den Stand siehst du jederzeit über den Link aus deiner Bestätigungsmail; dort kannst du dich auch abmelden.';

    public function __construct(private readonly Api $api, private readonly Datenbank $db)
    {
    }

    /* ---------------- Einstellungen ---------------- */

    /** Gespeicherte Einstellungen oder null (keine Online-Anmeldung) */
    private static function einst(array $t): ?array
    {
        $e = json_decode((string)($t['anmeldung'] ?? ''), true);
        return is_array($e) ? $e : null;
    }

    private static function leer(): array
    {
        return ['offen' => false, 'schluss' => null, 'konkurrenzen' => [], 'hinweis' => '', 'angaben' => [], 'bank' => null, 'ort' => '', 'hinweisMail' => true, 'gruppen' => true];
    }

    /** Anmeldeform je Konkurrenz: einzel | gruppe (Paar bzw. Mannschaft) | beides; Einzel-Konkurrenzen immer einzel */
    private static function formLesen(string $art, mixed $form): string
    {
        if ($art === 'einzel') {
            return 'einzel';
        }
        if (in_array($form, ['einzel', 'gruppe', 'beides'], true)) {
            return $form;
        }
        return $art === 'mannschaft' ? 'gruppe' : 'beides';
    }

    private static function staerke(mixed $n, int $ersatz): int
    {
        return is_int($n) && $n >= 1 && $n <= 20 ? $n : max(1, min(20, $ersatz));
    }

    /** Form einer Konkurrenz (ältere Einstellungen ohne Feld: Doppel beides, sonst einzeln) */
    private static function formVon(array $kk): string
    {
        return self::formLesen((string)$kk['art'], $kk['form'] ?? null);
    }

    /** Öffentliche Fassung: ohne „vorab“ (Zählhilfe) und ohne Bankverbindung (die sehen nur bestätigte Anmeldungen) */
    private static function ausgabe(array $e): array
    {
        $e['bank'] = null;
        unset($e['hinweisMail']);
        $e['konkurrenzen'] = array_map(static fn(array $k): array => [
            'id' => $k['id'], 'name' => $k['name'], 'art' => $k['art'], 'max' => $k['max'], 'startgeld' => $k['startgeld'],
            'form' => self::formVon($k), 'min' => $k['min'] ?? null, 'maxSpieler' => $k['maxSpieler'] ?? null,
            'freigegeben' => ($k['freigegeben'] ?? true) !== false,
            // ab 08.12.2026: Angaben für die Konkurrenz-Karten (keine Personendaten)
            'ermaessigung' => $k['ermaessigung'] ?? null, 'tag' => $k['tag'] ?? null,
            'beginn' => $k['beginn'] ?? null, 'modus' => $k['modus'] ?? null, 'zulassung' => $k['zulassung'] ?? null,
        ], $e['konkurrenzen']);
        $e['gruppen'] = ($e['gruppen'] ?? true) !== false;
        return $e;
    }

    /** Heute (UTC) als JJJJ-MM-TT */
    private function heute(): string
    {
        return gmdate('Y-m-d', $this->api->jetzt());
    }

    /** Neue Anmeldungen möglich: offen, Datum gesetzt, vor dem Turniertag und vor dem Meldeschluss */
    private function moeglich(array $t, array $e): bool
    {
        if (!($e['offen'] ?? false) || $t['datum'] === null || $this->heute() >= (string)$t['datum']) {
            return false;
        }
        // Konto gesperrt oder (noch) nicht für die Online-Anmeldung freigegeben (Etappe 10)
        if (!$this->api->anmeldungFreigabe($t)['erlaubt']) {
            return false;
        }
        $schluss = $e['schluss'] ?? null;
        return $schluss === null || $this->api->jetzt() < (int)strtotime((string)$schluss);
    }

    /** Abmelden per Link bis zum Vortag; am Turniertag bitte an die Leitung wenden */
    private function abmeldbar(array $t): bool
    {
        return $t['datum'] === null || $this->heute() < (string)$t['datum'];
    }

    /* ---------------- Daten ---------------- */

    /** @return list<array> Zeilen mit entpackten Daten (Feld „d“) */
    private function zeilen(string $turnierId): array
    {
        $aus = [];
        foreach ($this->db->alle('SELECT * FROM gpt_anmeldungen WHERE turnier_id = ? ORDER BY angelegt, id', [$turnierId]) as $z) {
            $d = json_decode((string)$z['daten'], true);
            $z['d'] = is_array($d) ? $d : ['konkurrenzen' => []];
            $aus[] = $z;
        }
        return $aus;
    }

    private function speichern(array $z): void
    {
        $this->db->ausfuehren(
            'UPDATE gpt_anmeldungen SET daten = ?, bestaetigt = ?, spieler = ? WHERE turnier_id = ? AND id = ?',
            [json_encode($z['d'], JSON_UNESCAPED_UNICODE), $z['bestaetigt'], $z['spieler'], $z['turnier_id'], $z['id']]
        );
    }

    /** Belegung je Konkurrenz: bestätigte Plätze (+ von der Leitung eingetragene „vorab“) und Warteliste */
    private static function belegung(array $e, array $zeilen): array
    {
        $b = [];
        foreach ($e['konkurrenzen'] as $k) {
            $b[$k['id']] = ['plaetze' => (int)($k['vorab'] ?? 0), 'warteliste' => 0];
        }
        foreach ($zeilen as $z) {
            if ($z['bestaetigt'] === null) {
                continue;
            }
            foreach ($z['d']['konkurrenzen'] as $k) {
                if (!isset($b[$k['id']])) {
                    continue;
                }
                if ($k['status'] === 'platz') {
                    $b[$k['id']]['plaetze']++;
                } elseif ($k['status'] === 'warteliste') {
                    $b[$k['id']]['warteliste']++;
                }
            }
        }
        return $b;
    }

    private static function konkurrenzVon(array $e, string $id): ?array
    {
        foreach ($e['konkurrenzen'] as $k) {
            if ($k['id'] === $id) {
                return $k;
            }
        }
        return null;
    }

    /** Position auf der Warteliste (1 = als Nächstes dran) */
    private static function position(array $zeilen, string $konkurrenz, string $id): ?int
    {
        $warte = [];
        foreach ($zeilen as $z) {
            if ($z['bestaetigt'] === null) {
                continue;
            }
            foreach ($z['d']['konkurrenzen'] as $k) {
                if ($k['id'] === $konkurrenz && $k['status'] === 'warteliste') {
                    $warte[] = [(int)($k['seit'] ?? 0), (int)$z['angelegt'], (string)$z['id']];
                }
            }
        }
        usort($warte, static fn(array $x, array $y): int => $x <=> $y);
        foreach ($warte as $i => $w) {
            if ($w[2] === $id) {
                return $i + 1;
            }
        }
        return null;
    }

    private static function name(array $z): string
    {
        return trim(($z['d']['vorname'] ?? '') . ' ' . ($z['d']['nachname'] ?? ''));
    }

    private static function istGruppe(array $z): bool
    {
        return ($z['d']['typ'] ?? '') === 'gruppe';
    }

    /** Namen der Personen eines Eintrags einer Gruppenanmeldung (bzw. die Mannschaft) */
    private static function werText(array $z, array $k): string
    {
        if (!self::istGruppe($z)) {
            return '';
        }
        $namen = [];
        foreach ($z['d']['personen'] ?? [] as $p) {
            $namen[$p['pid']] = trim($p['vorname'] . ' ' . $p['nachname']);
        }
        $wer = implode(' / ', array_map(static fn(string $pid): string => $namen[$pid] ?? '?', $k['wer'] ?? []));
        return isset($k['mannschaft']['name']) ? $k['mannschaft']['name'] . ' (' . implode(', ', array_map(static fn(string $pid): string => $namen[$pid] ?? '?', $k['wer'] ?? [])) . ')' : $wer;
    }

    /**
     * Startgeld eines Eintrags in Cent: je Spieler (auch im Doppel und in der Mannschaft), ab 08.12.2026 mit Ermäßigung
     * nach Jahrgang (gleiche Regel wie engine/startgeld.ts startgeldFuer). Ohne bekannten Jahrgang volles Startgeld.
     */
    private static function startgeldEintrag(array $z, array $k, array $kk): int
    {
        if (!self::istGruppe($z)) {
            return self::startgeldFuer($kk, isset($z['d']['jahrgang']) && is_int($z['d']['jahrgang']) ? $z['d']['jahrgang'] : null);
        }
        $jahrgang = [];
        foreach ($z['d']['personen'] ?? [] as $p) {
            $jahrgang[(string)$p['pid']] = isset($p['jahrgang']) && is_int($p['jahrgang']) ? $p['jahrgang'] : null;
        }
        $wer = $k['wer'] ?? [];
        if ($wer === []) {
            return self::startgeldFuer($kk, null);
        }
        $summe = 0;
        foreach ($wer as $pid) {
            $summe += self::startgeldFuer($kk, $jahrgang[(string)$pid] ?? null);
        }
        return $summe;
    }

    /** Startgeld (Cent) einer Person mit diesem Jahrgang in einer Konkurrenz der Anmeldung */
    public static function startgeldFuer(array $kk, ?int $jahrgang): int
    {
        $voll = is_int($kk['startgeld'] ?? null) ? (int)$kk['startgeld'] : 0;
        $er = $kk['ermaessigung'] ?? null;
        if ($voll <= 0 || !is_array($er) || $jahrgang === null || $jahrgang < (int)$er['abJahrgang']) {
            return max(0, $voll);
        }
        return min((int)$er['betrag'], $voll);
    }

    /** Hat eine Konkurrenz der Anmeldung ein ermäßigtes Startgeld (dann ist der Jahrgang eine freiwillige Angabe)? */
    private static function mitErmaessigung(array $e): bool
    {
        foreach ($e['konkurrenzen'] ?? [] as $kk) {
            if (is_array($kk['ermaessigung'] ?? null) && is_int($kk['startgeld'] ?? null) && $kk['startgeld'] > 0) {
                return true;
            }
        }
        return false;
    }

    /** Sicht der Person auf ihre Anmeldung (AnmeldungStand) */
    private function stand(array $t, array $e, array $z, array $zeilen): array
    {
        $summe = 0;
        $liste = [];
        foreach ($z['d']['konkurrenzen'] as $k) {
            $kk = self::konkurrenzVon($e, $k['id']);
            if ($z['bestaetigt'] === null) {
                $k['status'] = null; // noch keine Vergabe
            }
            if ($k['status'] === 'platz' && $kk !== null) {
                $summe += self::startgeldEintrag($z, $k, $kk);
            }
            $wer = self::werText($z, $k);
            $liste[] = [
                'id' => $k['id'],
                'name' => ($kk['name'] ?? $k['id']) . ($wer !== '' ? ': ' . $wer : ''),
                'status' => $k['status'],
                'position' => ($k['status'] ?? '') === 'warteliste' ? self::position($zeilen, $k['id'], (string)$z['id']) : null,
                'partner' => $k['partner'] ?? null,
                'partnerStatus' => self::partnerStatus($k),
            ];
        }
        return [
            'turnier' => ['id' => (string)$t['id'], 'name' => (string)$t['name'], 'datum' => $t['datum']],
            'vorname' => (string)($z['d']['vorname'] ?? ''),
            'nachname' => (string)($z['d']['nachname'] ?? ''),
            'konkurrenzen' => $liste,
            'startgeld' => $summe,
            'bank' => $z['bestaetigt'] !== null ? ($e['bank'] ?? null) : null,
            'zweck' => self::zweck($t, $z),
            'abmeldbar' => $this->abmeldbar($t),
            'hatMail' => $z['email'] !== '',
            'emailEinwilligung' => $z['email'] !== '' && !empty($z['d']['emailEinwilligung']['bestaetigt']),
            'emailLoeschbar' => $z['email'] !== '' && $z['bestaetigt'] !== null && !self::istGruppe($z),
            'bestaetigt' => $z['bestaetigt'] !== null,
            'gruppe' => self::istGruppe($z),
        ] + (self::istGruppe($z) && $z['bestaetigt'] !== null ? [
            // Ab 0.24: Die Mannschaftsleitung sieht und ändert ihre Meldung über den Link (bis zum Vortag)
            'aenderbar' => $this->abmeldbar($t),
            'gruppeDaten' => [
                'verein' => (string)($z['d']['verein'] ?? ''),
                'personen' => array_values(array_map(static fn(array $p): array => [
                    'pid' => (string)$p['pid'], 'vorname' => (string)$p['vorname'], 'nachname' => (string)$p['nachname'],
                    'ttr' => $p['ttr'] ?? null, 'ttrGeschaetzt' => ($p['ttrGeschaetzt'] ?? false) === true, 'klasse' => $p['klasse'] ?? null,
                    'geschlecht' => $p['geschlecht'] ?? null, 'jahrgang' => $p['jahrgang'] ?? null,
                ], array_filter($z['d']['personen'] ?? [], static fn(array $p): bool => (bool)array_filter(
                    $z['d']['konkurrenzen'],
                    static fn(array $k): bool => ($k['status'] ?? '') !== 'abgemeldet' && in_array($p['pid'], $k['wer'] ?? [], true)
                )))),
                'meldungen' => array_values(array_map(static fn(array $k, int $i): array => [
                    'konkurrenz' => (string)$k['id'], 'nr' => $k['nr'] ?? $i, 'status' => $k['status'] ?? null, 'wer' => $k['wer'] ?? [],
                ] + (isset($k['mannschaft']) ? ['mannschaft' => $k['mannschaft']] : []), $z['d']['konkurrenzen'], array_keys($z['d']['konkurrenzen']))),
            ],
        ] : []);
    }

    private static function zweck(array $t, array $z): string
    {
        return mb_substr('Startgeld ' . $t['name'] . ' ' . self::name($z), 0, 140);
    }

    private static function euro(int $cent): string
    {
        return number_format($cent / 100, 2, ',', '.') . ' €';
    }

    /** Antworten auf Anmelde-Mails gehen an die Turnierleitung (Eigentümer-Konto), nicht an den Betreiber */
    private function leitungMail(array $t): ?string
    {
        $k = $this->db->eine('SELECT email FROM gpt_konten WHERE id = ?', [(int)$t['konto_id']]);
        return $k === null ? null : (string)$k['email'];
    }

    private function mailen(array $t, string $an, string $betreff, string $text): void
    {
        // Ab 07.12.2026 (B2): keine Mails mit Link im Turniernamen unter unserem Absender
        if (Api::wieLink((string)$t['name'])) {
            error_log('tt-turnier: Anmelde-Mail unterdrückt – Turniername sieht wie ein Link aus (Turnier ' . $t['id'] . ')');
            return;
        }
        if ($an !== '' && $this->api->mailBereit()) {
            $this->api->mail($an, $betreff, $text, null, null, $this->leitungMail($t), (string)$t['id']);
        }
    }

    /** Höchstens so viele Hinweis-Mails „Neue Anmeldung“ je Turnier und Tag */
    private const HINWEISE_JE_TAG = 50;

    /**
     * Hinweis an die Turnierleitung (abschaltbar unter „Online-Anmeldung“): ohne Namen und Mail-Adressen der
     * Angemeldeten – nur Konkurrenzen und Zahlen. Die Namen stehen in der App.
     */
    private function leitungHinweisen(array $t, array $e, array $z, array $zeilen, bool $geaendert = false): void
    {
        $schluessel = 'anmeldung-hinweis|' . $t['id'];
        if ($this->api->anzahlVersuche($schluessel, 86400) >= self::HINWEISE_JE_TAG) {
            return;
        }
        $this->api->fehlversuch($schluessel);
        $an = $this->api->mailBereit() && ($e['hinweisMail'] ?? true) !== false ? $this->leitungMail($t) : null;
        $teile = [];
        foreach ($z['d']['konkurrenzen'] as $k) {
            $kk = self::konkurrenzVon($e, (string)$k['id']);
            $teile[] = '• ' . ($kk['name'] ?? $k['id']) . (isset($k['mannschaft']) ? ' (Mannschaft)' : '') . (($k['status'] ?? '') === 'warteliste' ? ' (Warteliste)' : (($k['status'] ?? '') === 'abgemeldet' ? ' (abgemeldet)' : ''));
        }
        $bestaetigt = count(array_filter($zeilen, static fn(array $x): bool => $x['bestaetigt'] !== null));
        // Ab 09.12.2026: immer auch in den Eingang der Turnierleitung (Bereich „Nachrichten“), mit Namen – die Leitung sieht sie ohnehin
        $this->api->nachrichten->anLeitung((string)$t['id'], 'anmeldung', ($geaendert ? 'Anmeldung geändert: ' : 'Neue Anmeldung: ') . self::name($z),
            implode("\n", $teile) . "\n\nBestätigte Anmeldungen insgesamt: {$bestaetigt}");
        if ($an === null) {
            return;
        }
        $this->api->mail($an, ($geaendert ? 'Anmeldung geändert: ' : 'Neue Anmeldung: ') . $t['name'], "Hallo,\n\n"
            . "für „{$t['name']}“ (" . self::datumText($t) . ") ist " . ($geaendert ? 'eine Gruppenanmeldung geändert worden. Neuer Stand' : 'eine neue Anmeldung bestätigt worden') . ":\n"
            . implode("\n", $teile) . "\n\n"
            . "Bestätigte Anmeldungen insgesamt: {$bestaetigt}\n\n"
            . "Namen und Angaben siehst du in der App unter „Spieler“ → „Online-Anmeldungen“: " . $this->api->appUrl() . '#/t/' . $t['id'] . "/spieler\n\n"
            . "Diese Hinweise lassen sich dort unter „Hinweis bei neuen Anmeldungen“ abschalten.");
    }

    private function link(array $t, string $schluessel): string
    {
        return $this->api->appUrl() . '#/meldung/' . $t['id'] . '/' . $schluessel;
    }

    /** Übersicht für Mails: Platz/Warteliste je Konkurrenz, Startgeld, Bank */
    private function standText(array $t, array $e, array $z, array $zeilen): string
    {
        $s = $this->stand($t, $e, $z, $zeilen);
        $zeilenText = '';
        foreach ($s['konkurrenzen'] as $k) {
            $zeilenText .= '  - ' . $k['name'] . ': ' . match ($k['status']) {
                'platz' => 'Platz sicher',
                'warteliste' => 'Warteliste, Platz ' . ($k['position'] ?? '?'),
                default => 'abgemeldet',
            } . "\n";
        }
        $text = "Deine Meldungen:\n{$zeilenText}";
        if ($s['startgeld'] > 0) {
            $text .= "\nStartgeld (für die Konkurrenzen mit sicherem Platz): " . self::euro($s['startgeld']) . "\n";
            $b = $s['bank'];
            if (is_array($b) && ($b['iban'] ?? '') !== '') {
                $text .= "Überweisung an: {$b['empfaenger']}\nIBAN: " . trim(chunk_split((string)$b['iban'], 4, ' '))
                    . (($b['bic'] ?? '') !== '' ? "\nBIC: {$b['bic']}" : '') . "\nVerwendungszweck: {$s['zweck']}\n"
                    . "(Auf der Seite zum Link unten gibt es dafür auch einen QR-Code für die Banking-App.)\n";
            } else {
                $text .= "Bezahlt wird am Turniertag an der Kasse.\n";
            }
        }
        return $text;
    }

    /* ---------------- Öffentliche Routen ---------------- */

    public function info(Anfrage $a): array
    {
        $t = $this->api->turnierLaden((string)($a->query['turnier'] ?? ''));
        $e = self::einst($t);
        if ($e === null) {
            throw new ApiFehler('nicht_gefunden', 'Für dieses Turnier gibt es keine Online-Anmeldung.');
        }
        return [
            'turnier' => ['id' => (string)$t['id'], 'name' => (string)$t['name'], 'datum' => $t['datum'], 'veranstalter' => (string)($t['veranstalter'] ?? '')],
            'einstellungen' => self::ausgabe($e),
            'moeglich' => $this->moeglich($t, $e) && count(array_filter($e['konkurrenzen'], self::freigegeben(...))) > 0 && (!$this->api->jugendturnier((string)$t['id']) || ($e['gruppen'] ?? true) !== false),
            // ab 0.17: Jugendturnier – keine Einzelanmeldung online (Frage 8C), ab 0.18 aber Gruppenanmeldung
            'jugend' => $this->api->jugendturnier((string)$t['id']),
            'einzel' => !$this->api->jugendturnier((string)$t['id']),
            'gruppe' => ($e['gruppen'] ?? true) !== false,
            'mail' => $this->api->mailBereit(),
            'belegung' => self::belegung($e, $this->zeilen((string)$t['id'])),
            // Persönliche Skala des anlegenden Kontos, ersatzweise die Skala der Sparte.
            'skala' => $this->api->skalaDesTurniers($t),
        ];
    }

    private function optionaleAdresse(Anfrage $a): string
    {
        $roh = $a->rumpf['email'] ?? '';
        if (is_string($roh) && trim($roh) === '') {
            // Ab 09.12.2026: Mit Mailversand ist die Adresse Pflicht – sie wird für Bestätigung und Nachrichten
            // (z. B. Turnierabsage) gebraucht. Ohne Mailversand (lokale Tests) bleibt die Anmeldung ohne Adresse möglich.
            if ($this->api->mailBereit()) {
                throw new ApiFehler('ungueltig', 'Bitte eine E-Mail-Adresse angeben – darüber bestätigst du die Anmeldung und bekommst Nachrichten zum Turnier (z. B. bei einer Absage).');
            }
            return '';
        }
        if (!$this->api->mailBereit()) {
            throw new ApiFehler('nicht_eingerichtet', 'Hier ist nur die Anmeldung ohne E-Mail möglich.');
        }
        return $this->api->email($a);
    }

    public function senden(Anfrage $a): array
    {
        $this->api->begrenzen('anmeldung|' . $a->ip, 30, 3600, 'Von diesem Anschluss kamen gerade viele Anmeldungen. Bitte später erneut versuchen.');
        $this->api->fangfeld($a);
        $t = $this->api->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $e = self::einst($t);
        if ($e === null || !$this->moeglich($t, $e)) {
            throw new ApiFehler('abgelaufen', 'Die Anmeldung für dieses Turnier ist geschlossen.');
        }
        if (($a->rumpf['typ'] ?? null) === 'gruppe') {
            return $this->gruppeSenden($a, $t, $e);
        }
        if ($this->api->jugendturnier((string)$t['id'])) {
            throw new ApiFehler('abgelaufen', 'Bei Jugendturnieren gibt es keine Einzelanmeldung online. Bitte meldet euch über euren Verein bzw. die Mannschaftsleitung bei der Turnierleitung.');
        }
        $this->unbestaetigteLoeschen();
        $r = $a->rumpf ?? [];
        $d = [
            'vorname' => $this->api->text($a, 'vorname', 1, 80),
            'nachname' => $this->api->text($a, 'nachname', 1, 80),
            'verein' => is_string($r['verein'] ?? null) ? mb_substr(trim($r['verein']), 0, 120) : '',
            'ttr' => null, 'klasse' => null, 'geschlecht' => null, 'jahrgang' => null,
        ];
        $email = $this->optionaleAdresse($a);
        $pflicht = $e['angaben'] ?? [];
        // Datensparsamkeit: nur die Angaben speichern, die die Leitung verlangt (sonst verwerfen). Ab 08.12.2026 darf
        // der Jahrgang freiwillig mitkommen, wenn eine Konkurrenz ein ermäßigtes Startgeld nach Jahrgang hat.
        foreach (['ttr', 'klasse', 'geschlecht', 'jahrgang'] as $f) {
            if (!in_array($f, $pflicht, true) && !($f === 'jahrgang' && self::mitErmaessigung($e))) {
                unset($r[$f]);
            }
        }
        $ttr = $r['ttr'] ?? null;
        if (is_int($ttr) && $ttr >= 0 && $ttr <= 4000) {
            $d['ttr'] = $ttr;
            // ab 0.15: Wert aus der Einstufung (Hobbyspieler) statt Q-TTR
            if (($r['ttrGeschaetzt'] ?? null) === true) {
                $d['ttrGeschaetzt'] = true;
            }
        } elseif (in_array('ttr', $pflicht, true)) {
            throw new ApiFehler('ungueltig', 'Bitte deinen TTR-Wert angeben (0–4000).');
        }
        $klasse = is_string($r['klasse'] ?? null) ? mb_substr(trim($r['klasse']), 0, 40) : '';
        if ($klasse !== '') {
            $d['klasse'] = $klasse;
        } elseif (in_array('klasse', $pflicht, true)) {
            throw new ApiFehler('ungueltig', 'Bitte deine Leistungsklasse angeben.');
        }
        $g = $r['geschlecht'] ?? null;
        if (in_array($g, ['m', 'w', 'd'], true)) {
            $d['geschlecht'] = $g;
        } elseif (in_array('geschlecht', $pflicht, true)) {
            throw new ApiFehler('ungueltig', 'Bitte das Geschlecht angeben.');
        }
        $jg = $r['jahrgang'] ?? null;
        $jahr = (int)gmdate('Y', $this->api->jetzt());
        if (is_int($jg) && $jg >= 1900 && $jg <= $jahr) {
            $d['jahrgang'] = $jg;
        } elseif (in_array('jahrgang', $pflicht, true)) {
            throw new ApiFehler('ungueltig', 'Bitte deinen Jahrgang angeben.');
        }
        if (($r['datenschutz'] ?? false) !== true) {
            throw new ApiFehler('ungueltig', 'Bitte den Datenschutzhinweis bestätigen.');
        }
        // Ab 0.17 (Frage 8C): online nur Volljährige; Minderjährige meldet der Verein bzw. eine Mannschaftsleitung
        if (($r['volljaehrig'] ?? false) !== true || ($d['jahrgang'] !== null && $jahr - $d['jahrgang'] < 18)) {
            throw new ApiFehler('ungueltig', 'Online anmelden können sich nur Volljährige. Unter 18 meldet euch bitte über euren Verein bzw. eine Mannschaftsleitung bei der Turnierleitung.');
        }
        $d['volljaehrig'] = true;
        if ($email !== '' && ($r['emailEinwilligung'] ?? false) === true) {
            $d['emailEinwilligung'] = ['fassung' => self::EMAIL_EINWILLIGUNG_FASSUNG, 'beantragt' => $this->api->jetzt(), 'herkunft' => 'einzelanmeldung'];
        }

        // Ab 0.18: Einwilligung in Ankündigungen der Sparte (Verteiler); bestätigt mit dem Link der Anmeldung
        if ($email !== '' && ($r['verteiler'] ?? false) === true) {
            $d['verteiler'] = true;
        }
        // Ab 09.12.2026: Einwilligung „in den Spielerpool des Veranstalters“ – Zweck sind Einladungen per Mail (Verteiler der Sparte); der Text nennt das ausdrücklich
        if ($email !== '' && ($r['pool'] ?? false) === true) {
            $d['pool'] = ['fassung' => self::POOL_EINWILLIGUNG_FASSUNG, 'beantragt' => $this->api->jetzt()];
            $d['verteiler'] = true;
        }
        $wahl = $r['konkurrenzen'] ?? null;
        if (!is_array($wahl) || !array_is_list($wahl) || $wahl === [] || count($wahl) > self::MAX_KONKURRENZEN) {
            throw new ApiFehler('ungueltig', 'Bitte mindestens eine Konkurrenz wählen.');
        }
        $d['konkurrenzen'] = [];
        $gesehen = [];
        foreach ($wahl as $w) {
            $w = $w instanceof \stdClass ? get_object_vars($w) : $w;
            $kid = is_array($w) && is_string($w['id'] ?? null) ? $w['id'] : '';
            $kk = self::konkurrenzVon($e, $kid);
            if ($kk === null || !self::freigegeben($kk) || isset($gesehen[$kid])) {
                throw new ApiFehler('ungueltig', 'Unbekannte Konkurrenz gewählt.');
            }
            $gesehen[$kid] = true;
            // ab 0.18: Anmeldeform der Konkurrenz
            if (self::formVon($kk) === 'gruppe' && $kk['art'] === 'mannschaft') {
                throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“: Hier melden sich nur ganze Mannschaften an (Gruppenanmeldung durch die Mannschaftsleitung).');
            }
            if (self::formVon($kk) === 'gruppe' && $kk['art'] !== 'einzel' && trim((string)($w['partner'] ?? '')) === '') {
                throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“: Bitte die Partnerin bzw. den Partner angeben – hier melden sich nur Paare an.');
            }
            if (self::formVon($kk) === 'einzel') {
                unset($w['partner'], $w['partnerEmail']); // Paare bildet die Leitung
            }
            $partner = in_array($kk['art'], ['doppel', 'mixed'], true) && is_string($w['partner'] ?? null) ? mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F]/u', '', $w['partner'])), 0, 80) : '';
            $eintrag = ['id' => $kid, 'status' => null, 'partner' => $partner === '' ? null : $partner, 'seit' => null];
            // Ab 0.17 (Frage 11B): Partner/in bestätigt selbst per Mail – Adresse nur dafür, nie in der Liste der Leitung
            if ($partner !== '') {
                if ($email === '') {
                    throw new ApiFehler('ungueltig', 'Für eine Einladung an deine Doppelpartnerin oder deinen Doppelpartner brauchen wir auch deine bestätigte E-Mail-Adresse. Eine Paarmeldung ohne E-Mail ist über die Gruppenanmeldung möglich.');
                }
                $pm = is_string($w['partnerEmail'] ?? null) ? mb_strtolower(trim($w['partnerEmail'])) : '';
                if (!filter_var($pm, FILTER_VALIDATE_EMAIL) || mb_strlen($pm) > 190) {
                    throw new ApiFehler('ungueltig', 'Bitte die E-Mail-Adresse von ' . $partner . ' angeben – die Partnerin bzw. der Partner bestätigt die Meldung selbst.');
                }
                if ($pm === $email) {
                    throw new ApiFehler('ungueltig', 'Die Partnerin bzw. der Partner braucht eine eigene E-Mail-Adresse.');
                }
                $eintrag['partnerEmail'] = $pm;
                $eintrag['partnerOk'] = null;
                $mitPartner = ($mitPartner ?? 0) + 1;
                if ($mitPartner > self::MAX_PARTNER) {
                    throw new ApiFehler('ungueltig', 'Höchstens ' . self::MAX_PARTNER . ' Doppel bzw. Mixed mit Partnerin oder Partner je Anmeldung.');
                }
            }
            $d['konkurrenzen'][] = $eintrag;
        }
        // Datensparsamkeit (ab 08.12.2026): freiwilliger Jahrgang nur, wenn er für eine gewählte Konkurrenz ermäßigt
        if ($d['jahrgang'] !== null && !in_array('jahrgang', $pflicht, true)) {
            $nutzt = false;
            foreach ($d['konkurrenzen'] as $k) {
                $kk = self::konkurrenzVon($e, $k['id']);
                $nutzt = $nutzt || ($kk !== null && self::startgeldFuer($kk, $d['jahrgang']) < (int)($kk['startgeld'] ?? 0));
            }
            if (!$nutzt) {
                $d['jahrgang'] = null;
            }
        }

        $zeilen = $this->zeilen((string)$t['id']);
        // Je Adresse höchstens 5 Mails pro Stunde. Die Antwort ist immer gleich – sie verrät nicht, ob und wer
        // angemeldet ist; über der Grenze geht nur keine Mail mehr raus.
        if ($email !== '') {
            $mailSchluessel = 'anmeldung-mail|' . hash('sha256', $email);
            if ($this->api->anzahlVersuche($mailSchluessel, 3600) >= 5) {
                return ['ok' => true, 'mail' => true];
            }
            $this->api->fehlversuch($mailSchluessel);
        }
        // Gleiche Person nochmals: keine zweite Anmeldung, sondern eine Mail mit neuem Link
        foreach ($zeilen as $z) {
            if ($email !== '' && $z['email'] === $email && mb_strtolower(self::name($z)) === mb_strtolower(trim($d['vorname'] . ' ' . $d['nachname']))) {
                $schluessel = $this->neuerSchluessel($z);
                $this->mailen($t, $email, "Anmeldung: {$t['name']}", "Hallo,\n\n"
                    . "für diese E-Mail-Adresse gibt es bei „{$t['name']}“ schon eine Anmeldung. Über diesen Link siehst du den Stand"
                    . ($z['bestaetigt'] === null ? ' und bestätigst sie' : '') . ":\n\n" . $this->link($t, $schluessel) . "\n\n"
                    . "Ältere Links aus früheren Mails gelten nicht mehr. Hast du dich nicht angemeldet? Dann ignoriere diese Mail.");
                return ['ok' => true, 'mail' => true];
            }
        }
        $bestaetigt = count(array_filter($zeilen, static fn(array $z): bool => $z['bestaetigt'] !== null));
        if ($bestaetigt >= self::MAX_JE_TURNIER || count($zeilen) - $bestaetigt >= self::MAX_UNBESTAETIGT) {
            throw new ApiFehler('zu_viele_versuche', 'Für dieses Turnier sind gerade keine weiteren Anmeldungen möglich. Bitte später erneut versuchen.');
        }
        $this->api->begrenzen('anmeldung-turnier|' . $t['id'], self::MAX_JE_TURNIER_STUNDE, 3600, 'Für dieses Turnier kamen gerade sehr viele Anmeldungen. Bitte später erneut versuchen.');
        $this->api->begrenzen('anmeldung-sparte|' . (int)$t['sparte_id'], self::MAX_JE_KONTO_TAG, 86400, 'Gerade sind keine weiteren Anmeldungen möglich. Bitte später erneut versuchen.');
        $id = $this->neueId((string)$t['id']);
        $schluessel = bin2hex(random_bytes(32));
        $this->db->ausfuehren(
            'INSERT INTO gpt_anmeldungen (turnier_id, id, email, daten, schluessel_hash, angelegt, bestaetigt, spieler) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)',
            [$t['id'], $id, $email, json_encode($d, JSON_UNESCAPED_UNICODE), hash('sha256', $schluessel), $this->api->jetzt()]
        );
        if ($email === '') {
            // Der individuelle Stand-Link wird ausschließlich an die neu anmeldende Sitzung zurückgegeben.
            return ['ok' => true, 'mail' => false, 'schluessel' => $schluessel];
        }
        // Erste Mail ohne frei eingegebenen Text (Namen) – sie geht an eine noch unbestätigte Adresse
        $this->mailen($t, $email, "Bitte bestätigen: Anmeldung eingegangen – {$t['name']}", "Hallo,\n\n"
            . "deine Anmeldung zu „{$t['name']}“ ist bei uns eingegangen.\n\n"
            . "Bitte bestätige die Anmeldung zu „{$t['name']}“ (" . self::datumText($t) . ") über diesen Link:\n\n"
            . $this->link($t, $schluessel) . "\n\n"
            . "Der Link gilt 24 Stunden. Erst mit der Bestätigung bekommst du einen Platz bzw. einen Platz auf der Warteliste.\n"
            . (($d['verteiler'] ?? false) ? "Mit der Bestätigung trägst du dich außerdem für Ankündigungen künftiger Turniere des Vereins ein (jederzeit abbestellbar).\n" : '')
            . "Hast du dich nicht angemeldet? Dann ignoriere diese Mail – die Angaben werden nach 24 Stunden gelöscht.\n\n"
            . "Datenschutzhinweis: " . $this->api->appUrl() . "#/datenschutz");
        return ['ok' => true, 'mail' => true];
    }

    private const MAX_PERSONEN = 40;
    private const MAX_MELDUNGEN = 60;

    /**
     * Angaben einer Person (Name und die verlangten Angaben); Fehlermeldungen mit dem Präfix $wer.
     * @return array{vorname:string,nachname:string,ttr:?int,klasse:?string,geschlecht:?string,jahrgang:?int}
     */
    private function personLesen(mixed $roh, array $pflicht, string $wer, bool $jahrgangFreiwillig = false): array
    {
        $r = $roh instanceof \stdClass ? get_object_vars($roh) : $roh;
        if (!is_array($r)) {
            throw new ApiFehler('ungueltig', "{$wer}: Angaben fehlen.");
        }
        $txt = static fn(mixed $v, int $max): string => is_string($v) ? mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F]/u', '', $v)), 0, $max) : '';
        $p = ['vorname' => $txt($r['vorname'] ?? null, 80), 'nachname' => $txt($r['nachname'] ?? null, 80), 'ttr' => null, 'klasse' => null, 'geschlecht' => null, 'jahrgang' => null];
        if ($p['vorname'] === '' || $p['nachname'] === '') {
            throw new ApiFehler('ungueltig', "{$wer}: Bitte Vor- und Nachnamen angeben.");
        }
        $ttr = $r['ttr'] ?? null;
        if (in_array('ttr', $pflicht, true)) {
            if (!is_int($ttr) || $ttr < 0 || $ttr > 4000) {
                throw new ApiFehler('ungueltig', "{$wer}: Bitte den TTR-Wert angeben (0–4000).");
            }
            $p['ttr'] = $ttr;
            if (($r['ttrGeschaetzt'] ?? null) === true) {
                $p['ttrGeschaetzt'] = true;
            }
        }
        if (in_array('klasse', $pflicht, true)) {
            $p['klasse'] = $txt($r['klasse'] ?? null, 40);
            if ($p['klasse'] === '') {
                throw new ApiFehler('ungueltig', "{$wer}: Bitte die Leistungsklasse angeben.");
            }
        }
        if (in_array('geschlecht', $pflicht, true)) {
            if (!in_array($r['geschlecht'] ?? null, ['m', 'w', 'd'], true)) {
                throw new ApiFehler('ungueltig', "{$wer}: Bitte das Geschlecht angeben.");
            }
            $p['geschlecht'] = $r['geschlecht'];
        }
        $jg = $r['jahrgang'] ?? null;
        $jgGut = is_int($jg) && $jg >= 1900 && $jg <= (int)gmdate('Y', $this->api->jetzt());
        if (in_array('jahrgang', $pflicht, true)) {
            if (!$jgGut) {
                throw new ApiFehler('ungueltig', "{$wer}: Bitte den Jahrgang angeben.");
            }
            $p['jahrgang'] = $jg;
        } elseif ($jahrgangFreiwillig && $jgGut) {
            // ab 08.12.2026: freiwillig für das ermäßigte Startgeld (z. B. Jugend frei)
            $p['jahrgang'] = $jg;
        }
        return $p;
    }

    /**
     * Gruppenanmeldung (ab 0.18, Frage 8C): Eine volljährige Mannschaftsleitung meldet gesammelt Spielerinnen und Spieler
     * (auch Minderjährige, ohne deren Mail-Adressen) für Einzel, Doppel und Mannschaften. Sie bestätigt „mindestens 18“
     * und „Erziehungsberechtigte einverstanden“; Mails (Bestätigung, Ergebnisse) gehen nur an sie.
     *   { typ: "gruppe", turnier, vorname, nachname, verein, email, volljaehrig, erziehungsberechtigte, datenschutz, verteiler?,
     *     personen: [{ vorname, nachname, ttr?, klasse?, geschlecht?, jahrgang? }],
     *     meldungen: [{ konkurrenz, personen: [Index], name?, fuehrer?: Index | -1 (Mannschaftsleitung), wechsler?: [Index] }] }
     */
    private function gruppeSenden(Anfrage $a, array $t, array $e): array
    {
        if (($e['gruppen'] ?? true) === false) {
            throw new ApiFehler('abgelaufen', 'Für dieses Turnier gibt es keine Gruppenanmeldung.');
        }
        $r = $a->rumpf ?? [];
        $email = $this->optionaleAdresse($a);
        $d = [
            'typ' => 'gruppe',
            'vorname' => $this->api->text($a, 'vorname', 1, 80),
            'nachname' => $this->api->text($a, 'nachname', 1, 80),
            'verein' => $this->api->text($a, 'verein', 2, 120),
        ];
        if (($r['datenschutz'] ?? false) !== true) {
            throw new ApiFehler('ungueltig', 'Bitte den Datenschutzhinweis bestätigen.');
        }
        if (($r['volljaehrig'] ?? false) !== true || ($r['erziehungsberechtigte'] ?? false) !== true) {
            throw new ApiFehler('ungueltig', 'Bitte bestätigen, dass du mindestens 18 Jahre alt bist und die Erziehungsberechtigten der gemeldeten Minderjährigen einverstanden sind.');
        }
        $d['volljaehrig'] = true;
        $d['eltern'] = true;
        if ($email !== '' && ($r['verteiler'] ?? false) === true) {
            $d['verteiler'] = true;
        }
        $d += $this->gruppeLesen($r, $e, $d['verein']);
        foreach (array_keys($d['konkurrenzen']) as $i) {
            $d['konkurrenzen'][$i]['nr'] = $i; // feste Nummer je Meldung (IDs im Turnier „m-<Anmeldung><nr>“)
        }
        $zeilen = $this->zeilen((string)$t['id']);
        if ($email !== '') {
            $mailSchluessel = 'anmeldung-mail|' . hash('sha256', $email);
            if ($this->api->anzahlVersuche($mailSchluessel, 3600) >= 5) {
                return ['ok' => true, 'mail' => true];
            }
            $this->api->fehlversuch($mailSchluessel);
        }
        $bestaetigt = count(array_filter($zeilen, static fn(array $z): bool => $z['bestaetigt'] !== null));
        if ($bestaetigt >= self::MAX_JE_TURNIER || count($zeilen) - $bestaetigt >= self::MAX_UNBESTAETIGT) {
            throw new ApiFehler('zu_viele_versuche', 'Für dieses Turnier sind gerade keine weiteren Anmeldungen möglich. Bitte später erneut versuchen.');
        }
        $this->api->begrenzen('anmeldung-turnier|' . $t['id'], self::MAX_JE_TURNIER_STUNDE, 3600, 'Für dieses Turnier kamen gerade sehr viele Anmeldungen. Bitte später erneut versuchen.');
        $this->api->begrenzen('anmeldung-sparte|' . (int)$t['sparte_id'], self::MAX_JE_KONTO_TAG, 86400, 'Gerade sind keine weiteren Anmeldungen möglich. Bitte später erneut versuchen.');
        $id = $this->neueId((string)$t['id']);
        $schluessel = bin2hex(random_bytes(32));
        $this->db->ausfuehren(
            'INSERT INTO gpt_anmeldungen (turnier_id, id, email, daten, schluessel_hash, angelegt, bestaetigt, spieler) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)',
            [$t['id'], $id, $email, json_encode($d, JSON_UNESCAPED_UNICODE), hash('sha256', $schluessel), $this->api->jetzt()]
        );
        if ($email === '') {
            return ['ok' => true, 'mail' => false, 'schluessel' => $schluessel];
        }
        $this->mailen($t, $email, "Bitte bestätigen: Gruppenanmeldung eingegangen – {$t['name']}", "Hallo,\n\n"
            . "deine Gruppenanmeldung zu „{$t['name']}“ ist bei uns eingegangen.\n\n"
            . "Bitte bestätige die Gruppenanmeldung zu „{$t['name']}“ (" . self::datumText($t) . ") über diesen Link:\n\n"
            . $this->link($t, $schluessel) . "\n\n"
            . "Der Link gilt 24 Stunden. Erst mit der Bestätigung bekommen die Meldungen einen Platz bzw. einen Platz auf der Warteliste.\n"
            . (($d['verteiler'] ?? false) ? "Mit der Bestätigung trägst du dich außerdem für Ankündigungen künftiger Turniere des Vereins ein (jederzeit abbestellbar).\n" : '')
            . "Hast du nichts angemeldet? Dann ignoriere diese Mail – die Angaben werden nach 24 Stunden gelöscht.\n\n"
            . 'Datenschutzhinweis: ' . $this->api->appUrl() . '#/datenschutz');
        return ['ok' => true, 'mail' => true];
    }

    /**
     * Personen und Meldungen einer Gruppenanmeldung lesen und prüfen (neu und ab 0.24 beim Ändern über den Link).
     * $pidVon: vorhandene Personen-Kennungen je Index (Änderung) – neue Personen bekommen „p<n>“.
     * @return array{personen: array, konkurrenzen: array}
     */
    private function gruppeLesen(array $r, array $e, string $verein, array $pidVon = []): array
    {
        $aus = ['personen' => [], 'konkurrenzen' => []];
        $pflicht = $e['angaben'] ?? [];
        $roh = $r['personen'] ?? null;
        if (!is_array($roh) || !array_is_list($roh) || $roh === [] || count($roh) > self::MAX_PERSONEN) {
            throw new ApiFehler('ungueltig', 'Bitte 1 bis ' . self::MAX_PERSONEN . ' Personen angeben.');
        }
        $aus['personen'] = [];
        foreach ($roh as $i => $p) {
            $aus['personen'][] = ['pid' => $pidVon[$i] ?? 'p' . ($i + 1)] + $this->personLesen($p, $pflicht, 'Person ' . ($i + 1), self::mitErmaessigung($e));
        }
        $n = count($aus['personen']);
        $meld = $r['meldungen'] ?? null;
        if (!is_array($meld) || !array_is_list($meld) || $meld === [] || count($meld) > self::MAX_MELDUNGEN) {
            throw new ApiFehler('ungueltig', 'Bitte mindestens eine Meldung angeben.');
        }
        $aus['konkurrenzen'] = [];
        $belegt = []; // Konkurrenz → Person → true
        foreach ($meld as $m) {
            $m = $m instanceof \stdClass ? get_object_vars($m) : $m;
            $kk = is_array($m) && is_string($m['konkurrenz'] ?? null) ? self::konkurrenzVon($e, $m['konkurrenz']) : null;
            $idx = is_array($m) ? ($m['personen'] ?? null) : null;
            if ($kk === null || ($pidVon === [] && !self::freigegeben($kk)) || !is_array($idx) || !array_is_list($idx) || $idx === []) {
                throw new ApiFehler('ungueltig', 'Unbekannte Konkurrenz oder Meldung ohne Personen.');
            }
            $wer = [];
            foreach ($idx as $x) {
                if (!is_int($x) || $x < 0 || $x >= $n || isset($wer[$x])) {
                    throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“: ungültige Person in der Meldung.');
                }
                if (isset($belegt[$kk['id']][$x])) {
                    throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“: ' . $aus['personen'][$x]['vorname'] . ' ' . $aus['personen'][$x]['nachname'] . ' ist dort schon gemeldet.');
                }
                $wer[$x] = true;
            }
            $form = self::formVon($kk);
            $anzahl = count($wer);
            $eintrag = ['id' => $kk['id'], 'status' => null, 'seit' => null, 'nr' => is_int($m['nr'] ?? null) && $m['nr'] >= 0 && $m['nr'] < 1000 ? $m['nr'] : null, 'wer' => array_map(static fn(int $x): string => $aus['personen'][$x]['pid'], array_keys($wer))];
            if ($kk['art'] === 'einzel' && $anzahl !== 1) {
                throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“ ist ein Einzel – je Meldung eine Person.');
            }
            if (in_array($kk['art'], ['doppel', 'mixed'], true) && !(($anzahl === 2 && $form !== 'einzel') || ($anzahl === 1 && $form !== 'gruppe'))) {
                throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“: ' . ($form === 'gruppe' ? 'nur Paare (zwei Personen).' : ($form === 'einzel' ? 'nur einzeln – die Paare bildet die Turnierleitung.' : 'ein Paar oder eine Person.')));
            }
            if ($kk['art'] === 'mannschaft') {
                if ($anzahl === 1 && $form !== 'gruppe' && !isset($m['name'])) {
                    // einzeln für eine Mannschaft – die Turnierleitung ordnet zu
                } elseif ($form === 'einzel') {
                    throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“: Hier melden sich nur Einzelne; die Mannschaften stellt die Turnierleitung zusammen.');
                } else {
                    $name = is_string($m['name'] ?? null) ? mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F]/u', '', $m['name'])), 0, 60) : '';
                    $min = (int)($kk['min'] ?? 1);
                    $max = (int)($kk['maxSpieler'] ?? 20);
                    if ($name === '') {
                        throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“: Bitte einen Namen für die Mannschaft angeben (z. B. „' . $verein . ' I“).');
                    }
                    if ($anzahl < $min || $anzahl > $max) {
                        throw new ApiFehler('ungueltig', '„' . $kk['name'] . "“: Eine Mannschaft hat {$min} bis {$max} Spieler.");
                    }
                    $f = $m['fuehrer'] ?? -1;
                    if (!is_int($f) || ($f !== -1 && !isset($wer[$f]))) {
                        throw new ApiFehler('ungueltig', '„' . $kk['name'] . '“: Die Mannschaftsführung ist eine Spielerin bzw. ein Spieler der Mannschaft oder die Mannschaftsleitung.');
                    }
                    $wl = is_array($m['wechsler'] ?? null) ? array_values(array_unique(array_filter($m['wechsler'], static fn($x): bool => is_int($x) && isset($wer[$x])))) : [];
                    $eintrag['mannschaft'] = ['name' => $name, 'fuehrer' => $f === -1 ? 'leitung' : $aus['personen'][$f]['pid'], 'wechsler' => array_map(static fn(int $x): string => $aus['personen'][$x]['pid'], $wl)];
                }
            }
            foreach (array_keys($wer) as $x) {
                $belegt[$kk['id']][$x] = true;
            }
            $aus['konkurrenzen'][] = $eintrag;
        }
        // Datensparsamkeit (ab 08.12.2026): freiwilliger Jahrgang nur, wenn er für eine gewählte Konkurrenz ermäßigt
        if (!in_array('jahrgang', $pflicht, true)) {
            foreach ($aus['personen'] as $i => $p) {
                if ($p['jahrgang'] === null) {
                    continue;
                }
                $nutzt = false;
                foreach ($aus['konkurrenzen'] as $k) {
                    $kk = self::konkurrenzVon($e, $k['id']);
                    if ($kk !== null && in_array($p['pid'], $k['wer'] ?? [], true) && self::startgeldFuer($kk, $p['jahrgang']) < (int)($kk['startgeld'] ?? 0)) {
                        $nutzt = true;
                        break;
                    }
                }
                if (!$nutzt) {
                    $aus['personen'][$i]['jahrgang'] = null;
                }
            }
        }
        return $aus;
    }

    private static function datumText(array $t): string
    {
        return $t['datum'] ? date('d.m.Y', (int)strtotime((string)$t['datum'])) : 'ohne Datum';
    }

    /** Neuer Schlüssel für eine vorhandene Anmeldung (alter Link gilt nicht mehr; die 24-Stunden-Frist läuft weiter) */
    private function neuerSchluessel(array $z): string
    {
        $s = bin2hex(random_bytes(32));
        $this->db->ausfuehren('UPDATE gpt_anmeldungen SET schluessel_hash = ? WHERE turnier_id = ? AND id = ?', [hash('sha256', $s), $z['turnier_id'], $z['id']]);
        return $s;
    }

    private function neueId(string $turnierId): string
    {
        for ($i = 0; $i < 100; $i++) {
            $id = '';
            for ($j = 0; $j < 10; $j++) {
                $id .= self::ID_ZEICHEN[random_int(0, strlen(self::ID_ZEICHEN) - 1)];
            }
            if ($this->db->eine('SELECT id FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$turnierId, $id]) === null) {
                return $id;
            }
        }
        throw new ApiFehler('serverfehler', 'Es konnte keine Anmelde-ID erzeugt werden.');
    }

    /** Anmeldung zum Schlüssel aus dem Link (gebremst gegen Durchprobieren) */
    private function zumSchluessel(Anfrage $a): array
    {
        $bremse = 'anmeldung-link|' . $a->ip;
        $this->api->bremse($bremse);
        $t = $this->api->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $s = $a->rumpf['schluessel'] ?? '';
        $z = is_string($s) && preg_match('/^[a-f0-9]{64}$/', $s)
            ? $this->db->eine('SELECT * FROM gpt_anmeldungen WHERE turnier_id = ? AND schluessel_hash = ?', [$t['id'], hash('sha256', $s)])
            : null;
        if ($z === null) {
            $this->api->fehlversuch($bremse);
            throw new ApiFehler('falsche_zugangsdaten', 'Dieser Link ist ungültig oder abgelaufen (eine Anmeldung muss innerhalb von 24 Stunden bestätigt werden). Bitte melde dich neu an.');
        }
        if ($z['bestaetigt'] === null && (int)$z['angelegt'] < $this->api->jetzt() - self::BESTAETIGEN_DAUER) {
            $this->db->ausfuehren('DELETE FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$t['id'], $z['id']]);
            throw new ApiFehler('abgelaufen', 'Der Bestätigungslink ist abgelaufen. Bitte melde dich neu an.');
        }
        $d = json_decode((string)$z['daten'], true);
        $z['d'] = is_array($d) ? $d : ['konkurrenzen' => []];
        return [$t, $z];
    }

    /** Transaktion mit Sperre des Turniers (gleichzeitige Bestätigungen vergeben Plätze nacheinander) */
    private function gesperrt(string $turnierId, callable $f): mixed
    {
        $this->db->anfangen();
        try {
            if ($this->db->treiber === 'mysql') {
                $this->db->eine('SELECT id FROM gpt_turniere WHERE id = ? FOR UPDATE', [$turnierId]);
            }
            $r = $f();
            $this->db->festschreiben();
            return $r;
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
    }

    /** Stand ansehen, ohne zu bestätigen (Mail-Scanner öffnen Links – bestätigt wird erst per Knopf) */
    public function standAbrufen(Anfrage $a): array
    {
        [$t, $z] = $this->zumSchluessel($a);
        return $this->stand2($t, $z);
    }

    public function emailLoeschen(Anfrage $a): array
    {
        [$t] = $this->zumSchluessel($a);
        return $this->gesperrt((string)$t['id'], function () use ($a): array {
            [$t, $z] = $this->zumSchluessel($a);
            $z = $this->emailEntfernen($z, 'anmeldelink');
            return $this->stand2($t, $z);
        });
    }

    /** Die Turnierleitung bearbeitet hier einen verifizierten Löschantrag, etwa aus ihrem Postfach. */
    public function emailLoeschenLeitung(Anfrage $a): array
    {
        $t = $this->leitung($a, true);
        return $this->gesperrt((string)$t['id'], function () use ($a, $t): array {
            $z = $this->zeile($t, (string)($a->rumpf['id'] ?? ''));
            $this->emailEntfernen($z, 'turnierleitung');
            return $this->listeAusgabe($t);
        });
    }

    private function emailEntfernen(array $z, string $herkunft): array
    {
        if ($z['bestaetigt'] === null || self::istGruppe($z)) {
            throw new ApiFehler('keine_berechtigung', 'Die E-Mail einer bestätigten Einzelanmeldung kann hier entfernt werden.');
        }
        if ($z['email'] === '') {
            return $z;
        }
        $z['d']['emailLoeschung'] = ['zeit' => $this->api->jetzt(), 'herkunft' => $herkunft];
        $this->db->ausfuehren(
            'UPDATE gpt_anmeldungen SET email = ?, daten = ? WHERE turnier_id = ? AND id = ?',
            ['', json_encode($z['d'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $z['turnier_id'], $z['id']]
        );
        // Eine Adresse kann mit getrennten Meldungen zum gleichen Turnier gehören.
        if ($this->db->eine('SELECT id FROM gpt_anmeldungen WHERE turnier_id = ? AND email = ? AND bestaetigt IS NOT NULL LIMIT 1', [$z['turnier_id'], $z['email']]) === null) {
            $this->db->ausfuehren('DELETE FROM gpt_mail_warteschlange WHERE turnier_id = ? AND an = ?', [$z['turnier_id'], $z['email']]);
        }
        $z['email'] = '';
        return $z;
    }

    private function stand2(array $t, array $z): array
    {
        return $this->stand($t, self::einst($t) ?? self::leer(), $z, $this->zeilen((string)$t['id']));
    }

    public function bestaetigen(Anfrage $a): array
    {
        [$t, $z] = $this->zumSchluessel($a);
        $e = self::einst($t) ?? self::leer();
        $neu = false;
        if ($z['bestaetigt'] === null) {
            $this->gesperrt((string)$t['id'], function () use ($t, &$e, &$z, &$neu): void {
                $e = self::einst($this->api->turnierLaden((string)$t['id'])) ?? self::leer();
                // in der Sperre neu lesen: Doppelklick/zwei Tabs bestätigen nur einmal
                $frisch = $this->db->eine('SELECT bestaetigt, schluessel_hash, angelegt FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$t['id'], $z['id']]);
                if ($frisch === null || !hash_equals((string)$frisch['schluessel_hash'], (string)$z['schluessel_hash'])) {
                    throw new ApiFehler('falsche_zugangsdaten', 'Dieser Bestätigungslink ist nicht mehr gültig.');
                }
                if ($frisch['bestaetigt'] !== null) return;
                if ((int)$frisch['angelegt'] < $this->api->jetzt() - self::BESTAETIGEN_DAUER) {
                    throw new ApiFehler('abgelaufen', 'Der Bestätigungslink ist abgelaufen. Bitte melde dich neu an.');
                }
                $neu = true;
                $zeilen = $this->zeilen((string)$t['id']);
                $b = self::belegung($e, $zeilen);
                $jetzt = $this->api->jetzt();
                foreach ($z['d']['konkurrenzen'] as $i => $k) {
                    $kk = self::konkurrenzVon($e, $k['id']);
                    if ($kk !== null && !self::freigegeben($kk)) {
                        $z['d']['konkurrenzen'][$i]['status'] = 'abgemeldet';
                        $z['d']['konkurrenzen'][$i]['seit'] = $jetzt;
                        continue;
                    }
                    $frei = $kk === null || $kk['max'] === null || $b[$k['id']]['plaetze'] < (int)$kk['max'];
                    // Wer schon wartet, bleibt hinten: keine Plätze vorbei an der Warteliste
                    if ($frei && $kk !== null && $b[$k['id']]['warteliste'] > 0) {
                        $frei = false;
                    }
                    $z['d']['konkurrenzen'][$i]['status'] = $frei ? 'platz' : 'warteliste';
                    $z['d']['konkurrenzen'][$i]['seit'] = $jetzt;
                    if (isset($b[$k['id']])) {
                        $b[$k['id']][$frei ? 'plaetze' : 'warteliste']++;
                    }
                }
                $z['bestaetigt'] = $jetzt;
                if ($z['email'] !== '' && isset($z['d']['emailEinwilligung'])) {
                    $z['d']['emailEinwilligung']['bestaetigt'] = $jetzt;
                }
                if ($z['email'] !== '' && isset($z['d']['pool'])) {
                    $z['d']['pool']['bestaetigt'] = $jetzt;
                }
                $this->speichern($z);
            });
        }
        if (!$neu) {
            return $this->stand2($t, $this->zeile($t, (string)$z['id']));
        }
        $zeilen = $this->zeilen((string)$t['id']);
        $verteiler = '';
        if ($neu && ($z['d']['verteiler'] ?? false) === true) {
            $this->api->nachrichten->ausAnmeldung($t, (string)$z['email'], self::name($z));
            $ab = $this->api->nachrichten->abmeldeLinkFuer($t, (string)$z['email']);
            $verteiler = $ab === null ? '' : "\nAnkündigungen künftiger Turniere: eingetragen. Abbestellen: {$ab}\n";
        }
        $poolText = '';
        if ($neu && isset($z['d']['pool']) && (string)$z['email'] !== '') {
            $this->poolAufnehmen($t, $z);
            $poolText = "\nSpielerpool des Veranstalters: aufgenommen (für Einladungen zu weiteren Turnieren). Widerruf jederzeit über den Abbestell-Link oder per Mail an die Turnierleitung.\n";
        }
        if ($neu) {
            $this->mailen($t, (string)$z['email'], "Anmeldung bestätigt: {$t['name']}", "Hallo {$z['d']['vorname']},\n\n"
                . "deine Anmeldung zu „{$t['name']}“ (" . self::datumText($t) . ") ist bestätigt.\n\n"
                . $this->standText($t, $e, $z, $zeilen)
                . "\nStand ansehen oder abmelden: " . $this->link($t, (string)$a->rumpf['schluessel']) . "\n"
                . "Bitte hebe diese Mail auf. Rückst du von der Warteliste nach, bekommst du eine Mail.\n" . $verteiler . $poolText);
            $this->leitungHinweisen($t, $e, $z, $zeilen);
            $this->partnerEinladen($t, $e, $z);
        }
        return $this->stand($t, $e, $z, $zeilen);
    }

    /**
     * Nach der Bestätigung der eigenen Adresse: Partner/innen per Mail um Bestätigung bitten (Frage 11B).
     * Erst danach, damit über unbestätigte Anmeldungen keine Mails an Dritte gehen.
     */
    private function partnerEinladen(array $t, array $e, array $z): void
    {
        $geaendert = false;
        foreach ($z['d']['konkurrenzen'] as $i => $k) {
            $pm = $k['partnerEmail'] ?? null;
            if (!is_string($pm) || ($k['partnerOk'] ?? null) !== null || isset($k['partnerHash'])) {
                continue;
            }
            $schluessel = bin2hex(random_bytes(32));
            $z['d']['konkurrenzen'][$i]['partnerHash'] = hash('sha256', $schluessel);
            $geaendert = true;
            $mk = 'anmeldung-mail|' . hash('sha256', $pm);
            if ($this->api->anzahlVersuche($mk, 3600) >= 5) {
                continue;
            }
            $this->api->fehlversuch($mk);
            $kk = self::konkurrenzVon($e, (string)$k['id']);
            $this->mailen($t, $pm, "Bitte bestätigen: Doppelmeldung {$t['name']}", "Hallo {$k['partner']},\n\n"
                . self::name($z) . ' hat dich bei „' . $t['name'] . '“ (' . self::datumText($t) . ') als Partner/in für „'
                . ($kk['name'] ?? $k['id']) . "“ gemeldet.\n\n"
                . "Bitte bestätige oder lehne ab:\n\n" . $this->api->appUrl() . '#/partner/' . $t['id'] . '/' . $schluessel . "\n\n"
                . "Deine E-Mail-Adresse wird nur dafür verwendet und mit der Anmeldung gelöscht.\n"
                . 'Datenschutzhinweis: ' . $this->api->appUrl() . '#/datenschutz');
        }
        if ($geaendert) {
            $this->gesperrt((string)$t['id'], function () use ($t, $z): void {
                $frisch = $this->zeile($t, (string)$z['id']);
                foreach ($frisch['d']['konkurrenzen'] as $i => $k) {
                    foreach ($z['d']['konkurrenzen'] as $n) {
                        if ($n['id'] === $k['id'] && isset($n['partnerHash']) && !isset($k['partnerHash'])) {
                            $frisch['d']['konkurrenzen'][$i]['partnerHash'] = $n['partnerHash'];
                        }
                    }
                }
                $this->speichern($frisch);
            });
        }
    }

    /**
     * POST anmeldung.partner { turnier, schluessel, antwort?: ja|nein, volljaehrig? } – öffentlich, gebremst.
     * Ohne Antwort: was bestätigt werden soll. „ja“ braucht die Bestätigung „mindestens 18“.
     */
    public function partner(Anfrage $a): array
    {
        $bremse = 'anmeldung-link|' . $a->ip;
        $this->api->bremse($bremse);
        $t = $this->api->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $schluessel = $a->rumpf['schluessel'] ?? '';
        $hash = is_string($schluessel) && preg_match('/^[a-f0-9]{64}$/', $schluessel) ? hash('sha256', $schluessel) : null;
        $treffer = null;
        foreach ($hash === null ? [] : $this->zeilen((string)$t['id']) as $z) {
            foreach ($z['d']['konkurrenzen'] as $i => $k) {
                if (isset($k['partnerHash']) && hash_equals((string)$k['partnerHash'], $hash)) {
                    $treffer = [$z, $i];
                }
            }
        }
        if ($treffer === null) {
            $this->api->fehlversuch($bremse);
            throw new ApiFehler('abgelaufen', 'Der Link ist ungültig oder die Anmeldung wurde gelöscht.');
        }
        [$z, $i] = $treffer;
        $e = self::einst($t) ?? self::leer();
        $antwort = $a->rumpf['antwort'] ?? null;
        if ($antwort === 'ja' || $antwort === 'nein') {
            if ($antwort === 'ja' && ($a->rumpf['volljaehrig'] ?? false) !== true) {
                throw new ApiFehler('ungueltig', 'Online bestätigen können nur Volljährige. Unter 18 meldet euch bitte über euren Verein bei der Turnierleitung.');
            }
            $frei = null;
            $geaendert = false;
            $this->gesperrt((string)$t['id'], function () use ($t, &$z, $i, $antwort, &$frei, &$geaendert): void {
                $z = $this->zeile($t, (string)$z['id']);
                $k = $z['d']['konkurrenzen'][$i];
                if (($k['partnerOk'] ?? null) === ($antwort === 'ja')) {
                    return; // schon so beantwortet: keine weitere Mail
                }
                $geaendert = true;
                $z['d']['konkurrenzen'][$i]['partnerOk'] = $antwort === 'ja';
                if ($antwort === 'nein' && $k['status'] !== 'abgemeldet') {
                    $frei = $k['status'] === 'platz' ? (string)$k['id'] : null;
                    $z['d']['konkurrenzen'][$i]['status'] = 'abgemeldet';
                }
                $this->speichern($z);
            });
            if ($frei !== null) {
                $this->nachruecken($t, $e, $frei);
            }
            $kk = self::konkurrenzVon($e, (string)$z['d']['konkurrenzen'][$i]['id']);
            if ($geaendert) $this->mailen($t, (string)$z['email'], ($antwort === 'ja' ? 'Partner/in hat bestätigt: ' : 'Partner/in hat abgelehnt: ') . $t['name'],
                "Hallo {$z['d']['vorname']},\n\n" . (string)$z['d']['konkurrenzen'][$i]['partner']
                . ($antwort === 'ja' ? ' hat die Meldung für „' . ($kk['name'] ?? '') . '“ bestätigt.'
                    : ' hat die Meldung für „' . ($kk['name'] ?? '') . '“ abgelehnt. Diese Meldung ist damit zurückgezogen.')
                . "\n\n" . self::LINK_HINWEIS);
        }
        $k = $z['d']['konkurrenzen'][$i];
        $kk = self::konkurrenzVon($e, (string)$k['id']);
        return [
            'turnier' => ['id' => (string)$t['id'], 'name' => (string)$t['name'], 'datum' => $t['datum']],
            'von' => self::name($z),
            'partner' => (string)($k['partner'] ?? ''),
            'konkurrenz' => (string)($kk['name'] ?? $k['id']),
            'status' => ($k['partnerOk'] ?? null) === null ? 'offen' : (($k['partnerOk'] === true) ? 'bestaetigt' : 'abgelehnt'),
        ];
    }

    private static function partnerStatus(array $k): ?string
    {
        if (!isset($k['partnerEmail'])) {
            return null;
        }
        return ($k['partnerOk'] ?? null) === null ? 'offen' : ($k['partnerOk'] === true ? 'bestaetigt' : 'abgelehnt');
    }

    public function abmelden(Anfrage $a): array
    {
        [$t, $z] = $this->zumSchluessel($a);
        if ($z['bestaetigt'] === null) {
            $this->db->ausfuehren('DELETE FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$t['id'], $z['id']]);
            throw new ApiFehler('nicht_gefunden', 'Die Anmeldung war noch nicht bestätigt und ist jetzt gelöscht.');
        }
        if (!$this->abmeldbar($t)) {
            throw new ApiFehler('abgelaufen', 'Abmelden über den Link geht bis zum Vortag. Bitte wende dich an die Turnierleitung.');
        }
        $e = self::einst($t) ?? self::leer();
        $nur = is_string($a->rumpf['konkurrenz'] ?? null) ? $a->rumpf['konkurrenz'] : null;
        $geaendert = false;
        $frei = $this->gesperrt((string)$t['id'], function () use (&$z, $nur, &$geaendert): array {
            $frei = [];
            foreach ($z['d']['konkurrenzen'] as $i => $k) {
                if (($nur === null || $k['id'] === $nur) && $k['status'] !== 'abgemeldet') {
                    if ($k['status'] === 'platz') {
                        $frei[] = $k['id'];
                    }
                    $z['d']['konkurrenzen'][$i]['status'] = 'abgemeldet';
                    $geaendert = true;
                }
            }
            if ($geaendert) {
                $this->speichern($z);
            }
            return $frei;
        });
        foreach ($frei as $k) {
            $this->nachruecken($t, $e, $k);
        }
        $zeilen = $this->zeilen((string)$t['id']);
        if ($geaendert) {
            $this->mailen($t, (string)$z['email'], "Abmeldung: {$t['name']}", "Hallo {$z['d']['vorname']},\n\n"
                . "deine Abmeldung ist eingegangen.\n\n" . $this->standText($t, $e, $z, $zeilen));
        }
        return $this->stand($t, $e, $z, $zeilen);
    }

    /** Höchstens so viele Änderungen je Gruppenanmeldung und Tag */
    private const AENDERUNGEN_JE_TAG = 20;

    /** Hat die Konkurrenz im Turnier schon begonnen? (Start-Eintrag der Leitung) */
    private function konkurrenzGestartet(string $turnierId, string $konkurrenz): bool
    {
        $an = false;
        foreach ($this->db->alle(
            "SELECT art, daten FROM gpt_ereignisse WHERE turnier_id = ? AND art IN ('phase.gestartet', 'phase.zurueckgenommen') AND autor_rolle IN ('leitung', 'admin', 'veranstalter') ORDER BY seq",
            [$turnierId]
        ) as $z) {
            $d = json_decode((string)$z['daten'], true);
            if (!is_array($d) || ($d['konkurrenz'] ?? null) !== $konkurrenz) {
                continue;
            }
            $an = $z['art'] === 'phase.gestartet' ? true : (($d['phase'] ?? 'gruppen') === 'gruppen' ? false : $an);
        }
        return $an;
    }

    /**
     * Ab 0.24 (Wunsch 25.11.): Gruppenanmeldung über den Link ändern – Personen ergänzen, streichen, ersetzen,
     * Mannschaften neu zusammenstellen. Gleiche Prüfungen wie beim Anmelden. Bestehende Meldungen (gleiche Nummer und
     * Konkurrenz) behalten Platz bzw. Wartelistenplatz; neue werden wie beim Bestätigen vergeben; weggefallene gelten als
     * abgemeldet (Nachrücken). Konkurrenzen, die schon laufen, ändert nur die Turnierleitung.
     *   { turnier, schluessel, personen: [{ pid?, vorname, nachname, … }], meldungen: [{ konkurrenz, personen, nr?, name?, fuehrer?, wechsler? }] }
     */
    public function gruppeAendern(Anfrage $a): array
    {
        [$t, $z] = $this->zumSchluessel($a);
        if (!self::istGruppe($z) || $z['bestaetigt'] === null) {
            throw new ApiFehler('konflikt', 'Ändern geht nur bei einer bestätigten Gruppenanmeldung.');
        }
        if (!$this->abmeldbar($t)) {
            throw new ApiFehler('abgelaufen', 'Ändern über den Link geht bis zum Vortag. Bitte wende dich an die Turnierleitung.');
        }
        $this->api->begrenzen('anmeldung-aendern|' . $t['id'] . '|' . $z['id'], self::AENDERUNGEN_JE_TAG, 86400, 'Heute sind keine weiteren Änderungen möglich. Bitte wende dich an die Turnierleitung.');
        $e = self::einst($t) ?? self::leer();
        $r = $a->rumpf ?? [];
        // Neue Meldungen nur, solange die (Gruppen-)Anmeldung offen ist; sonst nur Ändern und Streichen (Befund M1)
        $tid = (string)$t['id'];
        $frei = $this->gesperrt($tid, function () use ($t, &$e, &$z, $r, $tid): array {
            $frisch = $this->api->turnierLaden($tid);
            $e = self::einst($frisch) ?? self::leer();
            $neueErlaubt = $this->moeglich($frisch, $e) && ($e['gruppen'] ?? true) !== false;
            // in der Sperre frisch lesen – auch die Vergabe neuer Personen-Kennungen (Befund N2)
            $z = $this->zeile($t, (string)$z['id']);
            $alt = [];
            $hoechste = (int)($z['d']['pidHoechste'] ?? 0);
            foreach ($z['d']['personen'] ?? [] as $p) {
                $alt[(string)$p['pid']] = true;
                $hoechste = max($hoechste, (int)substr((string)$p['pid'], 1));
            }
            $pidVon = [];
            $gesehen = [];
            foreach (array_values(is_array($r['personen'] ?? null) ? $r['personen'] : []) as $i => $p) {
                $p = $p instanceof \stdClass ? get_object_vars($p) : $p;
                $pid = is_array($p) && is_string($p['pid'] ?? null) && isset($alt[$p['pid']]) && !isset($gesehen[$p['pid']]) ? $p['pid'] : 'p' . (++$hoechste);
                $gesehen[$pid] = true;
                $pidVon[$i] = $pid;
            }
            $neu = $this->gruppeLesen($r, $e, (string)$z['d']['verein'], $pidVon);
            $uebernommen = $z['spieler'] !== null;
            $vorher = [];
            foreach ($z['d']['konkurrenzen'] as $i => $k) {
                $vorher[(int)($k['nr'] ?? $i)] = $k;
            }
            $naechsteNr = $vorher === [] ? 0 : max(array_keys($vorher)) + 1;
            $b = self::belegung($e, $this->zeilen($tid));
            $jetzt = $this->api->jetzt();
            $liste = [];
            $genutzt = [];
            $name = fn(string $kid): string => (string)(self::konkurrenzVon($e, $kid)['name'] ?? $kid);
            $gleich = static fn(array $x, array $y): bool => ($x['wer'] ?? []) == ($y['wer'] ?? []) && ($x['mannschaft'] ?? null) == ($y['mannschaft'] ?? null);
            foreach ($neu['konkurrenzen'] as $k) {
                $nr = $k['nr'];
                $alt = $nr !== null && isset($vorher[$nr]) && $vorher[$nr]['id'] === $k['id'] && !isset($genutzt[$nr]) && ($vorher[$nr]['status'] ?? '') !== 'abgemeldet' ? $vorher[$nr] : null;
                // Einzel/Doppel: ein Platz gehört den gemeldeten Personen – wer sie ersetzt, meldet neu (Befund M4).
                // Mannschaften behalten ihren Platz auch mit anderer Besetzung.
                if ($alt !== null && !isset($k['mannschaft'])) {
                    $sa = $alt['wer'] ?? [];
                    $sn = $k['wer'] ?? [];
                    sort($sa);
                    sort($sn);
                    if ($sa !== $sn) {
                        $alt = null;
                    }
                }
                if ($alt !== null) {
                    $genutzt[$nr] = true;
                    if (!$gleich($alt, $k) && $this->konkurrenzGestartet($tid, (string)$k['id'])) {
                        throw new ApiFehler('konflikt', '„' . $name((string)$k['id']) . '“ läuft schon – Änderungen bitte über die Turnierleitung.');
                    }
                    $liste[] = ['status' => $alt['status'], 'seit' => $alt['seit'] ?? $jetzt, 'nr' => $nr] + $k + $alt;
                    continue;
                }
                if ($this->konkurrenzGestartet($tid, (string)$k['id'])) {
                    throw new ApiFehler('konflikt', '„' . $name((string)$k['id']) . '“ läuft schon – nachmelden bitte über die Turnierleitung.');
                }
                if (!$neueErlaubt || !self::freigegeben(self::konkurrenzVon($e, (string)$k['id']) ?? [])) {
                    throw new ApiFehler('abgelaufen', 'Die Anmeldung ist geschlossen – neue Meldungen („' . $name((string)$k['id']) . '“) nur über die Turnierleitung.');
                }
                $kk = self::konkurrenzVon($e, (string)$k['id']);
                $platz = $kk === null || $kk['max'] === null || ($b[$k['id']]['plaetze'] ?? 0) < (int)$kk['max'];
                if ($platz && $kk !== null && ($b[$k['id']]['warteliste'] ?? 0) > 0) {
                    $platz = false;
                }
                if (isset($b[$k['id']])) {
                    $b[$k['id']][$platz ? 'plaetze' : 'warteliste']++;
                }
                $liste[] = ['status' => $platz ? 'platz' : 'warteliste', 'seit' => $jetzt, 'nr' => $naechsteNr++] + $k;
            }
            $frei = [];
            foreach ($vorher as $nr => $k) {
                if (isset($genutzt[$nr])) {
                    continue;
                }
                if (($k['status'] ?? '') !== 'abgemeldet') {
                    if ($this->konkurrenzGestartet($tid, (string)$k['id'])) {
                        throw new ApiFehler('konflikt', '„' . $name((string)$k['id']) . '“ läuft schon – abmelden bitte über die Turnierleitung.');
                    }
                    if (($k['status'] ?? '') === 'platz') {
                        $frei[] = (string)$k['id'];
                    }
                    $k['status'] = 'abgemeldet';
                    $k['seit'] = $jetzt;
                }
                // Noch nicht ins Turnier übernommen: Gestrichenes fällt ganz weg (Datensparsamkeit, Befund M2/N5)
                if (!$uebernommen) {
                    continue;
                }
                $liste[] = $k + ['nr' => $nr];
            }
            // Personen: nur, wer noch aktiv gemeldet ist. Nach der Übernahme bleiben Gestrichene mit Kennung und Namen
            // (ohne Jahrgang, Geschlecht, Wertung), damit die Leitung sie im Turnier streichen kann.
            $aktiv = [];
            $benutzt = [];
            foreach ($liste as $k) {
                foreach ($k['wer'] ?? [] as $pid) {
                    $benutzt[$pid] = true;
                    if (($k['status'] ?? '') !== 'abgemeldet') {
                        $aktiv[$pid] = true;
                    }
                }
            }
            $personen = array_values(array_filter($neu['personen'], static fn(array $p): bool => isset($aktiv[$p['pid']])));
            $da = array_flip(array_column($personen, 'pid'));
            foreach (array_merge($neu['personen'], $z['d']['personen'] ?? []) as $p) {
                if (!isset($da[$p['pid']]) && isset($benutzt[$p['pid']])) {
                    $personen[] = ['pid' => (string)$p['pid'], 'vorname' => (string)$p['vorname'], 'nachname' => (string)$p['nachname'], 'ttr' => null, 'klasse' => null, 'geschlecht' => null, 'jahrgang' => null];
                    $da[$p['pid']] = true;
                }
            }
            if ($personen === [] || !array_filter($liste, static fn(array $k): bool => ($k['status'] ?? '') !== 'abgemeldet')) {
                throw new ApiFehler('ungueltig', 'Bitte mindestens eine Meldung behalten – zum vollständigen Abmelden gibt es „Ganz abmelden“.');
            }
            if (count($personen) > self::MAX_PERSONEN * 2 || count($liste) > self::MAX_MELDUNGEN * 2) {
                throw new ApiFehler('ungueltig', 'Zu viele Änderungen – bitte wende dich an die Turnierleitung.');
            }
            $z['d']['personen'] = $personen;
            $z['d']['konkurrenzen'] = $liste;
            $z['d']['pidHoechste'] = $hoechste;
            $z['d']['geaendert'] = $jetzt;
            $this->speichern($z);
            return $frei;
        });
        foreach ($frei as $k) {
            $this->nachruecken($t, $e, $k);
        }
        $z = $this->zeile($t, (string)$z['id']); // nach dem Nachrücken neu lesen (Befund N3)
        $zeilen = $this->zeilen($tid);
        $this->mailen($t, (string)$z['email'], "Änderung gespeichert: {$t['name']}", "Hallo {$z['d']['vorname']},\n\n"
            . "deine Änderung der Gruppenanmeldung ist gespeichert.\n\n" . $this->standText($t, $e, $z, $zeilen));
        $this->leitungHinweisen($t, $e, $z, $zeilen, true);
        return $this->stand($t, $e, $z, $zeilen);
    }

    /** Freie Plätze an die Warteliste vergeben (Reihenfolge der Warteliste), mit Mail */
    private function nachruecken(array $t, array $e, string $konkurrenz): void
    {
        $kk = self::konkurrenzVon($e, $konkurrenz);
        if ($kk === null) {
            return;
        }
        $gerueckt = $this->gesperrt((string)$t['id'], function () use ($t, $e, $kk, $konkurrenz): array {
            $zeilen = $this->zeilen((string)$t['id']);
            $b = self::belegung($e, $zeilen)[$konkurrenz] ?? ['plaetze' => 0, 'warteliste' => 0];
            $frei = $kk['max'] === null ? PHP_INT_MAX : (int)$kk['max'] - $b['plaetze'];
            $warte = [];
            foreach ($zeilen as $z) {
                if ($z['bestaetigt'] === null) {
                    continue;
                }
                foreach ($z['d']['konkurrenzen'] as $i => $k) {
                    if ($k['id'] === $konkurrenz && $k['status'] === 'warteliste') {
                        $warte[] = [(int)($k['seit'] ?? 0), (int)$z['angelegt'], (string)$z['id'], $i, $z];
                    }
                }
            }
            usort($warte, static fn(array $x, array $y): int => [$x[0], $x[1], $x[2]] <=> [$y[0], $y[1], $y[2]]);
            $gerueckt = [];
            foreach ($warte as [, , , $i, $z]) {
                if ($frei <= 0) {
                    break;
                }
                $z['d']['konkurrenzen'][$i]['status'] = 'platz';
                $z['d']['konkurrenzen'][$i]['seit'] = $this->api->jetzt();
                $this->speichern($z);
                $gerueckt[] = $z;
                $frei--;
            }
            return $gerueckt;
        });
        if ($gerueckt === []) {
            return;
        }
        $zeilen = $this->zeilen((string)$t['id']);
        foreach ($gerueckt as $z) {
            $this->mailen($t, (string)$z['email'], "Nachgerückt: {$t['name']}", "Hallo {$z['d']['vorname']},\n\n"
                . "gute Nachricht: In „{$kk['name']}“ ist ein Platz frei geworden – du bist von der Warteliste nachgerückt.\n\n"
                . $this->standText($t, $e, $z, $zeilen)
                . "\n" . self::LINK_HINWEIS);
        }
    }

    /* ---------------- Routen der Turnierleitung ---------------- */

    private function leitung(Anfrage $a, bool $ausRumpf): array
    {
        $id = $ausRumpf ? (string)($a->rumpf['turnier'] ?? '') : (string)($a->query['turnier'] ?? '');
        $t = $this->api->turnierLaden($id);
        $this->api->leitungPruefen($a, $t);
        return $t;
    }

    private function listeAusgabe(array $t): array
    {
        $e = self::einst($t) ?? self::leer();
        $zeilen = $this->zeilen((string)$t['id']);
        $aus = [];
        foreach ($zeilen as $z) {
            $d = $z['d'];
            $aus[] = [
                'id' => (string)$z['id'],
                'vorname' => (string)($d['vorname'] ?? ''),
                'nachname' => (string)($d['nachname'] ?? ''),
                'verein' => (string)($d['verein'] ?? ''),
                'email' => (string)$z['email'],
                'ttr' => $d['ttr'] ?? null,
                'ttrGeschaetzt' => ($d['ttrGeschaetzt'] ?? false) === true,
                'klasse' => $d['klasse'] ?? null,
                'geschlecht' => $d['geschlecht'] ?? null,
                'jahrgang' => $d['jahrgang'] ?? null,
                'angelegt' => Api::iso((int)$z['angelegt']),
                'bestaetigt' => $z['bestaetigt'] === null ? null : Api::iso((int)$z['bestaetigt']),
                'konkurrenzen' => array_map(fn(array $k, int $i): array => [
                    'id' => $k['id'],
                    'status' => $k['status'] ?? 'warteliste',
                    'position' => ($k['status'] ?? '') === 'warteliste' ? self::position($zeilen, $k['id'], (string)$z['id']) : null,
                    'partner' => $k['partner'] ?? null,
                    'partnerStatus' => self::partnerStatus($k),
                    // ab 0.18: Gruppenanmeldung – Nummer des Eintrags, Personen, Mannschaft
                    'eintrag' => $k['nr'] ?? $i,
                    'wer' => $k['wer'] ?? null,
                    'mannschaft' => $k['mannschaft'] ?? null,
                ], $d['konkurrenzen'] ?? [], array_keys($d['konkurrenzen'] ?? [])),
                'spieler' => $z['spieler'] === null ? null : (string)$z['spieler'],
                // ab 07.12.2026: Zeitpunkt der letzten Bestätigungsmail nach der Übernahme (nur Leitung)
                'uebernahmeMail' => isset($d['uebernahmeMail']) && is_int($d['uebernahmeMail']) ? Api::iso($d['uebernahmeMail']) : null,
                'typ' => self::istGruppe($z) ? 'gruppe' : 'einzel',
                'personen' => self::istGruppe($z) ? array_map(static fn(array $p): array => [
                    'pid' => (string)$p['pid'], 'vorname' => (string)$p['vorname'], 'nachname' => (string)$p['nachname'],
                    'ttr' => $p['ttr'] ?? null, 'ttrGeschaetzt' => ($p['ttrGeschaetzt'] ?? false) === true, 'klasse' => $p['klasse'] ?? null,
                    'geschlecht' => $p['geschlecht'] ?? null, 'jahrgang' => $p['jahrgang'] ?? null,
                ], $d['personen'] ?? []) : null,
            ];
        }
        // Für die Leitung mit „vorab“ (von Hand Gemeldete), damit die App Änderungen erkennt
        return ['einstellungen' => $e, 'anmeldungen' => $aus, 'freigabe' => $this->api->anmeldungFreigabe($t)];
    }

    public function liste(Anfrage $a): array
    {
        return $this->listeAusgabe($this->leitung($a, false));
    }

    private static function konkurrenzLesen(mixed $k): array
    {
        $k = $k instanceof \stdClass ? get_object_vars($k) : $k;
        if (!is_array($k) || !is_string($k['id'] ?? null) || !preg_match('/^[a-z0-9]{1,16}$/', $k['id'])) {
            throw new ApiFehler('ungueltig', 'Ungültige Konkurrenz.');
        }
        $max = $k['max'] ?? null;
        $geld = $k['startgeld'] ?? null;
        $vorab = $k['vorab'] ?? 0;
        $tag = $k['tag'] ?? null;
        $tagOk = is_string($tag) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $tag)
            && checkdate((int)substr($tag, 5, 2), (int)substr($tag, 8, 2), (int)substr($tag, 0, 4));
        return [
            ...(($k['freigegeben'] ?? true) === false ? ['freigegeben' => false] : []),
            'id' => $k['id'],
            'name' => is_string($k['name'] ?? null) && trim($k['name']) !== '' ? mb_substr(trim($k['name']), 0, 80) : $k['id'],
            'art' => $art = in_array($k['art'] ?? null, ['einzel', 'doppel', 'mixed', 'mannschaft'], true) ? $k['art'] : 'einzel',
            'max' => is_int($max) && $max >= 1 && $max <= 1000 ? $max : null,
            'startgeld' => is_int($geld) && $geld > 0 && $geld <= 100000 ? $geld : null,
            'vorab' => is_int($vorab) && $vorab >= 0 && $vorab <= 1000 ? $vorab : 0,
            // ab 0.18: Anmeldeform (einzeln, als Paar/Mannschaft oder beides) und Sollstärke der Mannschaften
            'form' => self::formLesen($art, $k['form'] ?? null),
            'min' => $art === 'mannschaft' ? self::staerke($k['min'] ?? null, 1) : null,
            'maxSpieler' => $art === 'mannschaft' ? max(self::staerke($k['min'] ?? null, 1), self::staerke($k['maxSpieler'] ?? null, self::staerke($k['min'] ?? null, 1) + 2)) : null,
            // ab 08.12.2026: ermäßigtes Startgeld nach Jahrgang und Angaben für die Konkurrenz-Karten
            'ermaessigung' => is_int($geld) && $geld > 0 && $geld <= 100000 ? self::ermaessigungLesen($k['ermaessigung'] ?? null) : null,
            'tag' => $tagOk ? $tag : null,
            'beginn' => is_string($k['beginn'] ?? null) && preg_match('/^([01][0-9]|2[0-3]):[0-5][0-9]$/', $k['beginn']) ? $k['beginn'] : null,
            'modus' => in_array($k['modus'] ?? null, ['jgj', 'gruppen_ko', 'gruppen_platz', 'ko', 'doppel_ko', 'schweizer', 'cup', 'kaiser'], true) ? $k['modus'] : null,
            'zulassung' => self::zulassungLesen($k['zulassung'] ?? null),
        ];
    }

    /** Ermäßigung {betrag (Cent, 0 = frei), abJahrgang, text} – ungültig = keine */
    private static function ermaessigungLesen(mixed $x): ?array
    {
        $x = $x instanceof \stdClass ? get_object_vars($x) : $x;
        if (!is_array($x)) {
            return null;
        }
        $b = $x['betrag'] ?? null;
        $ab = $x['abJahrgang'] ?? null;
        if (!is_int($b) || $b < 0 || $b > 100000 || !is_int($ab) || $ab < 1900 || $ab > 2100) {
            return null;
        }
        $text = is_string($x['text'] ?? null) ? mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F<>]/u', '', $x['text'])), 0, 20) : '';
        return ['betrag' => $b, 'abJahrgang' => $ab, 'text' => $text];
    }

    /** Zulassung für die Anzeige (Q-TTR, Jahrgänge, Geschlecht) – ungültige Werte entfallen */
    private static function zulassungLesen(mixed $x): ?array
    {
        $x = $x instanceof \stdClass ? get_object_vars($x) : $x;
        if (!is_array($x)) {
            return null;
        }
        $zahl = static fn(mixed $v, int $lo, int $hi): ?int => is_int($v) && $v >= $lo && $v <= $hi ? $v : null;
        $g = is_array($x['geschlecht'] ?? null) ? array_values(array_unique(array_filter($x['geschlecht'], static fn($v): bool => in_array($v, ['m', 'w', 'd'], true)))) : [];
        $aus = [
            'ttrMin' => $zahl($x['ttrMin'] ?? null, 0, 4000), 'ttrMax' => $zahl($x['ttrMax'] ?? null, 0, 4000),
            'jahrgangVon' => $zahl($x['jahrgangVon'] ?? null, 1900, 2100), 'jahrgangBis' => $zahl($x['jahrgangBis'] ?? null, 1900, 2100),
            'geschlecht' => $g,
        ];
        if (($x['nurHobby'] ?? false) === true) {
            $aus['nurHobby'] = true;
        }
        return $aus['ttrMin'] === null && $aus['ttrMax'] === null && $aus['jahrgangVon'] === null && $aus['jahrgangBis'] === null && $g === [] && !isset($aus['nurHobby']) ? null : $aus;
    }

    private static function freigegeben(array $konkurrenz): bool
    {
        return ($konkurrenz['freigegeben'] ?? true) !== false;
    }

    public function freigabeSetzen(Anfrage $a): array
    {
        $t = $this->leitung($a, true);
        $id = (string)$t['id'];
        $neu = self::konkurrenzLesen($a->rumpf['konkurrenz'] ?? null);
        $offen = $a->rumpf['freigegeben'] ?? null;
        if (!is_bool($offen)) throw new ApiFehler('ungueltig', 'Bitte angeben, ob die Konkurrenz freigegeben ist.');
        return $this->gesperrt($id, function () use ($id, $neu, $offen) {
            $t = $this->api->turnierLaden($id);
            $e = self::einst($t) ?? self::leer();
            $kid = $neu['id'];
            $liste = array_column($e['konkurrenzen'], null, 'id');
            $liste[$kid] = $liste[$kid] ?? $neu;
            if (count($liste) > self::MAX_KONKURRENZEN) throw new ApiFehler('ungueltig', 'Zu viele Konkurrenzen für die Online-Anmeldung.');
            if ($offen) unset($liste[$kid]['freigegeben']);
            else $liste[$kid]['freigegeben'] = false;
            $e['konkurrenzen'] = array_values($liste);
            $t['anmeldung'] = json_encode($e, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
            $this->db->ausfuehren('UPDATE gpt_turniere SET anmeldung = ? WHERE id = ?', [$t['anmeldung'], $id]);
            return $this->listeAusgabe($t);
        });
    }

    public function einstellungenSetzen(Anfrage $a): array
    {
        $t = $this->leitung($a, true);
        $r = $a->rumpf ?? [];
        $offen = ($r['offen'] ?? false) === true;
        if ($offen && $t['datum'] === null) {
            throw new ApiFehler('ungueltig', 'Bitte zuerst ein Turnierdatum eintragen – Anmeldungen werden 30 Tage danach gelöscht.');
        }
        $schluss = $r['schluss'] ?? null;
        if ($schluss !== null && (!is_string($schluss) || strlen($schluss) > 40 || strtotime($schluss) === false)) {
            throw new ApiFehler('ungueltig', 'Meldeschluss ungültig.');
        }
        $liste = $r['konkurrenzen'] ?? [];
        if (!is_array($liste) || !array_is_list($liste) || count($liste) > self::MAX_KONKURRENZEN) {
            throw new ApiFehler('ungueltig', 'Höchstens ' . self::MAX_KONKURRENZEN . ' Konkurrenzen.');
        }
        $konk = [];
        foreach ($liste as $k) $konk[] = self::konkurrenzLesen($k);
        // Ab 07.12.2026 (B2): Turnier- und Konkurrenznamen stehen in den Mails – keine Links darin
        if ($offen && (Api::wieLink((string)$t['name']) || array_filter($konk, static fn(array $k): bool => Api::wieLink((string)($k['name'] ?? ''))))) {
            throw new ApiFehler('ungueltig', 'Turnier- oder Konkurrenzname sieht wie ein Link oder eine Adresse aus. Bitte umbenennen, bevor die Online-Anmeldung geöffnet wird.');
        }
        $angaben = is_array($r['angaben'] ?? null) ? array_values(array_intersect(self::ANGABEN, $r['angaben'])) : [];
        $bank = $r['bank'] ?? null;
        $bank = $bank instanceof \stdClass ? get_object_vars($bank) : $bank;
        if (is_array($bank) && trim((string)($bank['iban'] ?? '')) !== '') {
            $k = Api::kasseLesen(['empfaenger' => $bank['empfaenger'] ?? '', 'iban' => $bank['iban'] ?? '', 'bic' => $bank['bic'] ?? '']);
            if ($k['empfaenger'] === '') {
                throw new ApiFehler('ungueltig', 'Bitte den Kontoinhaber für die Überweisung angeben.');
            }
            $bank = ['empfaenger' => $k['empfaenger'], 'iban' => $k['iban'], 'bic' => $k['bic']];
        } else {
            $bank = null;
        }
        $e = [
            'offen' => $offen,
            'schluss' => $schluss,
            'konkurrenzen' => $konk,
            'hinweis' => is_string($r['hinweis'] ?? null) ? mb_substr(trim($r['hinweis']), 0, 1000) : '',
            'angaben' => $angaben,
            'bank' => $bank,
            'ort' => is_string($r['ort'] ?? null) ? mb_substr(trim($r['ort']), 0, 120) : '',
            // ab 0.18: Gruppenanmeldung durch eine Mannschaftsleitung (Standard an; bei Jugendturnieren der einzige Weg)
            'gruppen' => ($r['gruppen'] ?? true) !== false,
            // Fehlt das Feld (ältere App), bleibt die bisherige Einstellung
            'hinweisMail' => array_key_exists('hinweisMail', $r) ? $r['hinweisMail'] !== false : ((self::einst($t)['hinweisMail'] ?? true) !== false),
        ];
        // Freigabe zuletzt prüfen (erst die Eingaben, damit Fehler darin sofort auffallen)
        $frei = $this->api->anmeldungFreigabe($t);
        if ($offen && !$frei['erlaubt']) {
            throw new ApiFehler('keine_berechtigung', $frei['ab'] !== null
                ? 'Die Online-Anmeldung steht neuen Konten ab ' . gmdate('d.m.Y', (int)strtotime($frei['ab'])) . ' zur Verfügung (Schutz vor Missbrauch). Der Administrator kann sie früher freischalten.'
                : 'Die Online-Anmeldung ist für dieses Konto nicht freigegeben. Bitte wende dich an den Administrator.');
        }
        $alt = self::einst($t);
        $this->db->ausfuehren('UPDATE gpt_turniere SET anmeldung = ? WHERE id = ?', [json_encode($e, JSON_UNESCAPED_UNICODE), $t['id']]);
        $s = $this->api->sitzung($a);
        if ($bank !== null && ($alt['bank']['iban'] ?? null) !== $bank['iban'] && ($s['konto_id'] ?? null) !== (int)$t['konto_id'] && $this->api->mailBereit()) {
            $this->api->bankAenderungMailen($t, $bank['iban'], (string)($s['name'] ?? ''));
        }
        $t['anmeldung'] = json_encode($e);
        // Höchstzahl erhöht oder Platz frei geworden: Warteliste nachrücken lassen
        foreach ($konk as $k) {
            $this->nachruecken($t, $e, $k['id']);
        }
        return $this->listeAusgabe($t);
    }

    private function zeile(array $t, string $id): array
    {
        $z = $this->db->eine('SELECT * FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$t['id'], $id]);
        if ($z === null) {
            throw new ApiFehler('nicht_gefunden', 'Anmeldung nicht gefunden.');
        }
        $d = json_decode((string)$z['daten'], true);
        $z['d'] = is_array($d) ? $d : ['konkurrenzen' => []];
        return $z;
    }

    public function aendern(Anfrage $a): array
    {
        $t = $this->leitung($a, true);
        $e = self::einst($t) ?? self::leer();
        $kid = (string)($a->rumpf['konkurrenz'] ?? '');
        $status = $a->rumpf['status'] ?? null;
        if (!in_array($status, ['platz', 'warteliste', 'abgemeldet'], true)) {
            throw new ApiFehler('ungueltig', 'Status ungültig.');
        }
        $nur = $a->rumpf['eintrag'] ?? null;
        $alt = null;
        $z = null;
        // Sicherheitsprüfung Runde 2 (N3): Zeile unter Sperre frisch lesen, damit gleichzeitige Abmeldungen,
        // Partnerbestätigungen oder Löschvermerke nicht überschrieben werden
        $this->gesperrt((string)$t['id'], function () use ($a, $t, $kid, $status, $nur, &$alt, &$z): void {
            $z = $this->zeile($t, (string)($a->rumpf['id'] ?? ''));
            if ($z['bestaetigt'] === null) {
                throw new ApiFehler('konflikt', 'Die Anmeldung ist noch nicht per Mail bestätigt.');
            }
            foreach ($z['d']['konkurrenzen'] as $i => $k) {
                if ($k['id'] === $kid && (!is_int($nur) || $nur === ($k['nr'] ?? $i))) {
                    $alt = $k['status'];
                    $z['d']['konkurrenzen'][$i]['status'] = $status;
                    $z['d']['konkurrenzen'][$i]['seit'] = $this->api->jetzt();
                }
            }
            if ($alt === null) {
                throw new ApiFehler('nicht_gefunden', 'Für diese Konkurrenz liegt keine Meldung vor.');
            }
            if ($alt !== $status) {
                $this->speichern($z);
            }
        });
        if ($alt === $status) {
            return $this->listeAusgabe($t);
        }
        $kk = self::konkurrenzVon($e, $kid);
        $name = $kk['name'] ?? $kid;
        $text = match ($status) {
            'platz' => "die Turnierleitung hat dir in „{$name}“ einen Platz gegeben.",
            'warteliste' => "die Turnierleitung hat dich in „{$name}“ auf die Warteliste gesetzt.",
            default => "die Turnierleitung hat deine Meldung für „{$name}“ gestrichen. Bei Fragen wende dich bitte an sie.",
        };
        $zeilen = $this->zeilen((string)$t['id']);
        $this->mailen($t, (string)$z['email'], "Änderung deiner Anmeldung: {$t['name']}", "Hallo {$z['d']['vorname']},\n\n{$text}\n\n"
            . $this->standText($t, $e, $z, $zeilen)
            . ($this->abmeldbar($t) ? "\n" . self::LINK_HINWEIS : ''));
        if ($alt === 'platz') {
            $this->nachruecken($t, $e, $kid);
        }
        return $this->listeAusgabe($t);
    }

    /**
     * Ab 09.12.2026: Bestätigte Einwilligung → Eintrag im Spielerpool der Sparte des Turniers, mit Mail-Adresse und
     * Einwilligungsvermerk (Name, Verein, freiwillig angegebene Wertung). Ein vorhandener Eintrag mit gleichem Namen und
     * Verein wird ergänzt statt doppelt angelegt.
     */
    private function poolAufnehmen(array $t, array $z): void
    {
        $sparte = (int)$t['sparte_id'];
        $vn = (string)$z['d']['vorname'];
        $nn = (string)$z['d']['nachname'];
        $verein = (string)($z['d']['verein'] ?? '');
        $einw = ['fassung' => self::POOL_EINWILLIGUNG_FASSUNG, 'zeit' => $this->api->jetzt(), 'turnier' => (string)$t['id']];
        foreach ($this->db->alle('SELECT id, daten FROM gpt_spieler_pool WHERE sparte_id = ?', [$sparte]) as $p) {
            $d = json_decode((string)$p['daten'], true);
            // Sicherheitsprüfung 09.12. (N3): einen Eintrag mit fremder Adresse nicht überschreiben (sonst kaperbar)
            if (is_array($d) && mb_strtolower(($d['vorname'] ?? '') . '|' . ($d['nachname'] ?? '') . '|' . ($d['verein'] ?? '')) === mb_strtolower("$vn|$nn|$verein")
                && (!isset($d['email']) || mb_strtolower((string)$d['email']) === mb_strtolower((string)$z['email']))) {
                $d['email'] = (string)$z['email'];
                $d['einwilligung'] = $einw;
                $this->db->ausfuehren('UPDATE gpt_spieler_pool SET daten = ?, geaendert = ? WHERE sparte_id = ? AND id = ?', [json_encode($d, JSON_UNESCAPED_UNICODE), $this->api->jetzt(), $sparte, $p['id']]);
                return;
            }
        }
        if ((int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_spieler_pool WHERE sparte_id = ?', [$sparte])['n'] ?? 0) >= 3000) {
            error_log('tt-turnier: Spielerpool voll – Aufnahme aus Anmeldung übersprungen (Sparte ' . $sparte . ')');
            return;
        }
        $d = ['vorname' => $vn, 'nachname' => $nn, 'verein' => $verein,
            'ttr' => $z['d']['ttr'] ?? null, 'klasse' => $z['d']['klasse'] ?? null, 'geschlecht' => $z['d']['geschlecht'] ?? null, 'jahrgang' => $z['d']['jahrgang'] ?? null,
            'email' => (string)$z['email'], 'einwilligung' => $einw];
        if (!empty($z['d']['ttrGeschaetzt'])) $d['ttrGeschaetzt'] = true;
        $this->db->ausfuehren('INSERT INTO gpt_spieler_pool (sparte_id, id, daten, geaendert) VALUES (?, ?, ?, ?)',
            [$sparte, 'anm-' . bin2hex(random_bytes(8)), json_encode($d, JSON_UNESCAPED_UNICODE), $this->api->jetzt()]);
    }

    /** Ab 09.12.2026: Höchstzahlen für Infomails (Zuteilung / nicht berücksichtigt) */
    private const INFOMAIL_JE_TURNIER = 300;
    private const INFOMAIL_JE_ANMELDUNG = 5;

    /**
     * Ab 09.12.2026: POST anmeldung.infomail { turnier, konkurrenz, art: 'zugeteilt'|'nicht_beruecksichtigt', ids }
     * – die App schlägt die Mail vor, die Leitung bestätigt. ids sind Spieler-IDs im Turnier: eigene Anmeldung
     * (ID = Anmelde-ID) oder Gruppenspieler „<Anmeldung>p<n>“ (Mail an die Mannschaftsleitung, eine je Anmeldung).
     * „zugeteilt“ vergibt in der Online-Anmeldung zugleich den Platz; „nicht berücksichtigt“ nur an Wartende.
     */
    public function infomail(Anfrage $a): array
    {
        $t = $this->leitung($a, true);
        if (!$this->api->mailBereit()) {
            throw new ApiFehler('nicht_eingerichtet', 'Auf diesem Server ist der Mailversand nicht eingerichtet.');
        }
        if (!$this->api->anmeldungFreigabe($t)['erlaubt']) {
            throw new ApiFehler('keine_berechtigung', 'Mails an Angemeldete sind erst möglich, wenn eure Sparte freigegeben ist.');
        }
        $art = $a->rumpf['art'] ?? null;
        if (!in_array($art, ['zugeteilt', 'nicht_beruecksichtigt'], true)) {
            throw new ApiFehler('ungueltig', 'Art ungültig.');
        }
        $kid = (string)($a->rumpf['konkurrenz'] ?? '');
        $e = self::einst($t) ?? self::leer();
        $kk = self::konkurrenzVon($e, $kid);
        if ($kk === null) {
            throw new ApiFehler('nicht_gefunden', 'Diese Konkurrenz hat keine Online-Anmeldung.');
        }
        $ids = $a->rumpf['ids'] ?? null;
        if (!is_array($ids) || !array_is_list($ids) || $ids === [] || count($ids) > self::UEBERNAHME_MAX_IDS) {
            throw new ApiFehler('ungueltig', 'Feld „ids“ muss eine Liste mit 1 bis ' . self::UEBERNAHME_MAX_IDS . ' Einträgen sein.');
        }
        $tname = trim(Api::mailText((string)$t['name'], false));
        if (Api::wieLink($tname) || Api::wieLink((string)$kk['name'])) {
            throw new ApiFehler('ungueltig', 'Turnier- oder Konkurrenzname sieht wie ein Link oder eine Adresse aus – so verschickt die App keine Mail.');
        }
        // Spieler-IDs → Anmeldungen (je Anmeldung höchstens eine Mail)
        $anm = [];
        foreach (array_unique(array_filter($ids, 'is_string')) as $id) {
            if (preg_match('/^([a-z0-9]{10})(p\d+)?$/D', $id, $m)) $anm[$m[1]][] = $id;
        }
        $gesendet = 0;
        $uebersprungen = [];
        foreach ($anm as $aid => $spielerIds) {
            $neu = null;
            // Sicherheitsprüfung 09.12. (M2): Grenzen vor jeder Änderung prüfen
            try {
                $this->api->begrenzen('infomail|' . $t['id'], self::INFOMAIL_JE_TURNIER, 86400, 'tag');
                $this->api->begrenzen('infomail-anm|' . $t['id'] . '|' . $aid, self::INFOMAIL_JE_ANMELDUNG, 86400, 'tag');
            } catch (\Throwable) {
                array_push($uebersprungen, ...$spielerIds);
                continue;
            }
            $this->gesperrt((string)$t['id'], function () use ($t, $aid, $kid, $art, $spielerIds, &$neu): void {
                $z = $this->db->eine('SELECT * FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$t['id'], $aid]);
                if ($z === null || $z['bestaetigt'] === null || (string)$z['email'] === '') return;
                $d = json_decode((string)$z['daten'], true);
                if (!is_array($d)) return;
                $z['d'] = $d;
                $gruppe = self::istGruppe($z);
                // Einzelanmeldung nur mit der eigenen ID, Gruppen nur mit „…p<n>“ ihrer Personen
                if ($gruppe ? array_filter($spielerIds, static fn(string $x): bool => $x === $aid) : array_filter($spielerIds, static fn(string $x): bool => $x !== $aid)) return;
                $treffer = false;
                foreach ($z['d']['konkurrenzen'] as $i => $k) {
                    if (($k['id'] ?? '') !== $kid) continue;
                    if ($art === 'nicht_beruecksichtigt' && ($k['status'] ?? '') !== 'warteliste') continue;
                    // Sicherheitsprüfung 09.12. (M1): Abgemeldete nicht zurückholen
                    if ($art === 'zugeteilt' && ($k['status'] ?? '') === 'abgemeldet') continue;
                    $treffer = true;
                    if ($art === 'zugeteilt' && ($k['status'] ?? '') !== 'platz') {
                        $z['d']['konkurrenzen'][$i]['status'] = 'platz';
                        $z['d']['konkurrenzen'][$i]['seit'] = $this->api->jetzt();
                    }
                }
                // Sicherheitsprüfung 09.12. (M2): ohne passende Meldung in dieser Konkurrenz keine Mail
                if (!$treffer) return;
                $this->speichern($z);
                $neu = $z;
            });
            if ($neu === null) {
                array_push($uebersprungen, ...$spielerIds);
                continue;
            }
            $kname = trim(Api::mailText((string)$kk['name'], false));
            $vorname = trim(Api::mailText((string)($neu['d']['vorname'] ?? ''), false));
            $einleitung = $art === 'zugeteilt'
                ? (self::istGruppe($neu) ? "die Turnierleitung hat für eure Gruppenanmeldung in „{$kname}“ einen Platz vergeben – die Meldung ist im Turnier eingeteilt." : "die Turnierleitung hat dich in „{$kname}“ eingeteilt – du spielst dort mit.")
                : (self::istGruppe($neu) ? "die Auslosung für „{$kname}“ ist erfolgt. Leider konnten die Meldungen eurer Gruppe auf der Warteliste dort nicht mehr berücksichtigt werden." : "die Auslosung für „{$kname}“ ist erfolgt. Leider konntest du von der Warteliste aus dort nicht mehr berücksichtigt werden.");
            $andere = '';
            if ($art === 'nicht_beruecksichtigt') {
                $zeilenText = [];
                foreach ($neu['d']['konkurrenzen'] as $k) {
                    if (($k['id'] ?? '') === $kid || ($k['status'] ?? '') === 'abgemeldet') continue;
                    $k2 = self::konkurrenzVon($e, (string)$k['id']);
                    $zeilenText[] = '• ' . trim(Api::mailText((string)($k2['name'] ?? $k['id']), false)) . ': ' . (($k['status'] ?? '') === 'platz' ? 'Platz sicher' : 'Warteliste');
                }
                if ($zeilenText) $andere = "Deine weiteren Meldungen bleiben bestehen:\n" . implode("\n", $zeilenText) . "\n\n";
            }
            $this->mailen($t, (string)$neu['email'], mb_substr(($art === 'zugeteilt' ? 'Eingeteilt: ' : 'Nicht berücksichtigt: ') . "{$kname} – {$tname}", 0, 200),
                "Hallo {$vorname},\n\n{$einleitung}\n\n{$andere}Turnier: „{$tname}“ (" . self::datumText($t) . ")\n"
                . ($this->abmeldbar($t) ? self::LINK_HINWEIS . "\n\n" : "\n") . 'Datenschutzhinweis: ' . $this->api->appUrl() . '#/datenschutz');
            $gesendet++;
        }
        foreach (array_filter($ids, static fn($x): bool => !is_string($x) || !preg_match('/^[a-z0-9]{10}(p\d+)?$/D', $x)) as $x) {
            if (is_string($x)) $uebersprungen[] = $x;
        }
        return $this->listeAusgabe($t) + ['gesendet' => $gesendet, 'uebersprungen' => array_values(array_unique($uebersprungen))];
    }

    public function uebernommen(Anfrage $a): array
    {
        $t = $this->leitung($a, true);
        $ids = $a->rumpf['ids'] ?? null;
        if (!is_array($ids) || !array_is_list($ids) || count($ids) > self::MAX_JE_TURNIER) {
            throw new ApiFehler('ungueltig', 'Feld „ids“ muss eine Liste sein.');
        }
        foreach ($ids as $id) {
            if (is_string($id) && preg_match('/^[a-z0-9]{1,16}$/', $id)) {
                $this->db->ausfuehren('UPDATE gpt_anmeldungen SET spieler = ? WHERE turnier_id = ? AND id = ? AND bestaetigt IS NOT NULL', [$id, $t['id'], $id]);
            }
        }
        return ['ok' => true];
    }

    /** Bestätigungsmails nach der Übernahme: je Aufruf, je Anmeldung und Tag, je Turnier/Sparte/Server und Tag */
    private const UEBERNAHME_MAX_IDS = 100;
    private const UEBERNAHME_TEXT_MAX = 1500;
    private const UEBERNAHME_JE_ANMELDUNG = 3;
    private const UEBERNAHME_JE_TURNIER = 300;
    private const UEBERNAHME_JE_SPARTE = 400;
    private const UEBERNAHME_JE_SERVER = 3000;

    /**
     * POST anmeldung.uebernahme_mail { turnier, ids, text } (ab 07.12.2026, nur Turnierleitung): schickt Personen, deren
     * Anmeldung ins Turnier übernommen wurde, eine Bestätigung. Bei Gruppenanmeldungen (z. B. Mannschaften) geht die Mail
     * an die anmeldende Person (Mannschaftsleitung) und nennt alle übernommenen Meldungen. Nur bestätigte (Double-Opt-In)
     * Adressen, nur freigegebene Sparten, gedrosselt. Keine Zugangsdaten in der Mail.
     */
    public function uebernahmeMail(Anfrage $a): array
    {
        $t = $this->leitung($a, true);
        if (!$this->api->mailBereit()) {
            throw new ApiFehler('nicht_eingerichtet', 'Auf diesem Server ist der Mailversand nicht eingerichtet.');
        }
        if (!$this->api->anmeldungFreigabe($t)['erlaubt']) {
            throw new ApiFehler('keine_berechtigung', 'Mails an Angemeldete sind erst möglich, wenn eure Sparte freigegeben ist.');
        }
        $ids = $a->rumpf['ids'] ?? null;
        if (!is_array($ids) || !array_is_list($ids) || $ids === [] || count($ids) > self::UEBERNAHME_MAX_IDS) {
            throw new ApiFehler('ungueltig', 'Feld „ids“ muss eine Liste mit 1 bis ' . self::UEBERNAHME_MAX_IDS . ' Einträgen sein.');
        }
        $roh = $a->rumpf['text'] ?? '';
        if (!is_string($roh)) {
            throw new ApiFehler('ungueltig', 'Feld „text“ muss Text sein.');
        }
        // Steuer- und Format-Zeichen (B7) außer Zeilenumbruch entfernen, höchstens drei Leerzeilen am Stück
        $text = trim((string)preg_replace("/\n{4,}/", "\n\n\n", Api::mailText($roh, true)));
        if (mb_strlen($text) > self::UEBERNAHME_TEXT_MAX) {
            throw new ApiFehler('ungueltig', 'Der Text darf höchstens ' . self::UEBERNAHME_TEXT_MAX . ' Zeichen lang sein.');
        }
        if (Api::wieLink($text)) {
            throw new ApiFehler('ungueltig', 'Der Text enthält einen Link oder eine Adresse – so verschickt die App keine Mail.');
        }
        $tname = trim(Api::mailText((string)$t['name'], false));
        if ($text === '') {
            $text = "deine Anmeldung zu „{$tname}“ wurde von der Turnierleitung übernommen – du bist im Turnier eingetragen.";
        }
        $e = self::einst($t) ?? self::leer();
        // B2: Turnier- und Konkurrenznamen stehen ebenfalls in der Mail
        if (Api::wieLink($tname) || array_filter($e['konkurrenzen'], static fn(array $k): bool => Api::wieLink((string)($k['name'] ?? '')))) {
            throw new ApiFehler('ungueltig', 'Turnier- oder Konkurrenzname sieht wie ein Link oder eine Adresse aus – so verschickt die App keine Mail.');
        }
        $zeilen = [];
        foreach ($this->zeilen((string)$t['id']) as $z) {
            $zeilen[(string)$z['id']] = $z;
        }
        $gesendet = 0;
        $uebersprungen = [];
        $grenze = null;
        foreach (array_values(array_unique(array_filter($ids, 'is_string'))) as $id) {
            // N2: frisch lesen (Adresse kann gerade gelöscht, eine Konkurrenz abgemeldet worden sein)
            $z = isset($zeilen[$id]) ? $this->db->eine('SELECT * FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$t['id'], $id]) : null;
            if ($z !== null) {
                $dd = json_decode((string)$z['daten'], true);
                $z['d'] = is_array($dd) ? $dd : ['konkurrenzen' => []];
            }
            if ($z === null || $z['bestaetigt'] === null || $z['spieler'] === null || (string)$z['email'] === '') {
                $uebersprungen[] = $id;
                continue;
            }
            // B4/N5: zählen unter Sperre (Api::begrenzen) – erst die Tagesgrenzen, dann je Anmeldung;
            // über einer Grenze oder bei einem Datenbankfehler überspringen statt abbrechen
            $art = 'tag';
            try {
                $this->api->begrenzen('uebernahme-mail-server', self::UEBERNAHME_JE_SERVER, 86400, 'tag');
                $this->api->begrenzen('uebernahme-mail-sparte|' . (int)$t['sparte_id'], self::UEBERNAHME_JE_SPARTE, 86400, 'tag');
                $this->api->begrenzen('uebernahme-mail|' . $t['id'], self::UEBERNAHME_JE_TURNIER, 86400, 'tag');
                $art = 'anmeldung';
                $this->api->begrenzen('uebernahme-mail-anm|' . $t['id'] . '|' . $id, self::UEBERNAHME_JE_ANMELDUNG, 86400, 'anmeldung');
            } catch (\Throwable $x) {
                if (!$x instanceof ApiFehler) error_log('tt-turnier: Drosselung Übernahme-Mail: ' . $x->getMessage());
                $uebersprungen[] = $id;
                $grenze ??= $art;
                continue;
            }
            $zeilenText = [];
            foreach ($z['d']['konkurrenzen'] as $k) {
                if (($k['status'] ?? '') === 'abgemeldet') {
                    continue;
                }
                $kk = self::konkurrenzVon($e, (string)$k['id']);
                $wer = self::werText($z, $k);
                $status = match ($k['status'] ?? '') {
                    'platz' => 'Platz sicher',
                    'warteliste' => 'Warteliste',
                    default => '',
                };
                $zeilenText[] = '• ' . ($kk['name'] ?? $k['id']) . ($wer !== '' ? ': ' . $wer : '') . ($status !== '' ? " – {$status}" : '');
            }
            $vorname = trim(Api::mailText((string)($z['d']['vorname'] ?? ''), false));
            $this->mailen($t, (string)$z['email'], mb_substr("Im Turnier eingetragen: {$tname}", 0, 200), "Hallo {$vorname},\n\n"
                . $text . "\n\n"
                . ($zeilenText ? (self::istGruppe($z) ? "Übernommene Meldungen:\n" : "Deine Meldungen:\n") . implode("\n", $zeilenText) . "\n\n" : '')
                . "Turnier: „{$tname}“ (" . self::datumText($t) . ")\n"
                . self::LINK_HINWEIS . "\n\n"
                . 'Datenschutzhinweis: ' . $this->api->appUrl() . '#/datenschutz');
            // B1: Zeile frisch und unter Sperre lesen, nur den Zeitstempel setzen (keine veralteten Daten zurückschreiben)
            $this->gesperrt((string)$t['id'], function () use ($t, $id): void {
                $frisch = $this->db->eine('SELECT * FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$t['id'], $id]);
                if ($frisch === null) return;
                $d = json_decode((string)$frisch['daten'], true);
                if (!is_array($d)) return;
                $d['uebernahmeMail'] = $this->api->jetzt();
                $this->db->ausfuehren('UPDATE gpt_anmeldungen SET daten = ? WHERE turnier_id = ? AND id = ?', [json_encode($d, JSON_UNESCAPED_UNICODE), $t['id'], $id]);
            });
            $gesendet++;
        }
        return $this->listeAusgabe($t) + ['gesendet' => $gesendet, 'uebersprungen' => $uebersprungen, 'grenze' => $grenze];
    }

    public function loeschen(Anfrage $a): array
    {
        $t = $this->leitung($a, true);
        $e = self::einst($t) ?? self::leer();
        $z = $this->zeile($t, (string)($a->rumpf['id'] ?? ''));
        $this->db->ausfuehren('DELETE FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$t['id'], $z['id']]);
        foreach ($z['d']['konkurrenzen'] as $k) {
            if (($k['status'] ?? null) === 'platz') {
                $this->nachruecken($t, $e, $k['id']);
            }
        }
        return $this->listeAusgabe($t);
    }

    /* ---------------- Löschfristen ---------------- */

    private function unbestaetigteLoeschen(): void
    {
        $this->db->ausfuehren('DELETE FROM gpt_anmeldungen WHERE bestaetigt IS NULL AND angelegt < ?', [$this->api->jetzt() - self::BESTAETIGEN_DAUER]);
    }

    /** Wartung: E-Mail endet nach 28 Tagen; die Anmeldedaten regulär nach 30 Tagen. */
    public function aufraeumen(): void
    {
        $this->unbestaetigteLoeschen();
        $jetzt = $this->api->jetzt();
        $zone = new \DateTimeZone('Europe/Berlin');
        $heute = (new \DateTimeImmutable('@' . $jetzt))->setTimezone($zone);
        $grenze = $heute->modify('-' . self::EMAIL_TAGE . ' days')->format('Y-m-d');
        $ersatz = $jetzt - self::LOESCHEN_SPAETESTENS_TAGE * 86400;
        $turniere = $this->db->alle(
            "SELECT t.id, t.datum FROM gpt_turniere t WHERE EXISTS (
                SELECT 1 FROM gpt_anmeldungen a WHERE a.turnier_id = t.id AND a.bestaetigt IS NOT NULL
                AND (t.datum <= ? OR a.angelegt < ? OR EXISTS (
                    SELECT 1 FROM gpt_ereignisse e WHERE e.turnier_id = t.id AND e.art = 'turnier.abgeschlossen' AND e.empfangen <= ?
                ))
            )",
            [$grenze, $ersatz, $heute->modify('-' . self::EMAIL_TAGE . ' days')->getTimestamp()]
        );
        foreach ($turniere as $t) {
            $this->gesperrt((string)$t['id'], function () use ($t, $jetzt, $zone, $ersatz): void {
                $frisch = $this->db->eine('SELECT id, datum FROM gpt_turniere WHERE id = ?', [$t['id']]);
                if ($frisch === null) return;
                $ende = $this->api->turnierEndeFuerAnmeldung($frisch);
                $endZeit = $ende === null ? null : (new \DateTimeImmutable('@' . $ende))->setTimezone($zone);
                $emailFaellig = $endZeit !== null && $endZeit->modify('+' . self::EMAIL_TAGE . ' days')->getTimestamp() <= $jetzt;
                $anmeldungFaellig = $endZeit !== null && $endZeit->modify('+' . self::LOESCHEN_NACH_TAGEN . ' days')->getTimestamp() <= $jetzt;
                foreach ($this->zeilen((string)$t['id']) as $z) {
                    if ($z['bestaetigt'] === null) continue;
                    $gruppe = self::istGruppe($z);
                    $einwilligung = $z['email'] !== '' && !empty($z['d']['emailEinwilligung']['bestaetigt']);
                    if ($einwilligung) {
                        if ($anmeldungFaellig && !isset($z['d']['nurTurnierkontakt'])) {
                            unset($z['d']['ttr'], $z['d']['ttrGeschaetzt'], $z['d']['klasse'], $z['d']['jahrgang'], $z['d']['geschlecht']);
                            foreach ($z['d']['konkurrenzen'] as &$k) {
                                unset($k['partnerEmail'], $k['partnerHash']);
                            }
                            unset($k);
                            $z['d']['nurTurnierkontakt'] = true;
                            $this->speichern($z);
                        }
                        continue;
                    }
                    if (!$gruppe && ($emailFaellig || $anmeldungFaellig || (int)$z['angelegt'] < $ersatz)) {
                        $z = $this->emailEntfernen($z, 'frist');
                    }
                    if ($anmeldungFaellig || (int)$z['angelegt'] < $ersatz) {
                        $this->db->ausfuehren('DELETE FROM gpt_anmeldungen WHERE turnier_id = ? AND id = ?', [$z['turnier_id'], $z['id']]);
                    }
                }
                // Ab 09.12.2026: Hinweise auf Anmeldungen im Eingang der Leitung nicht länger als die Anmeldungen
                if ($anmeldungFaellig) {
                    $this->db->ausfuehren("DELETE FROM gpt_nachrichten WHERE turnier_id = ? AND rolle = 'eingang' AND art = 'anmeldung'", [$t['id']]);
                }
            });
        }
    }
}
