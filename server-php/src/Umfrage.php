<?php
declare(strict_types=1);

namespace TtTurnier;

/**
 * Fragebogen für interessierte Turnierleitungen (öffentlich, ohne Anmeldung).
 *
 * Datenschutz: Antworten und Kontaktwünsche sind getrennt gespeichert und nicht verknüpfbar
 * (zufällige IDs, nur Tagesdatum, keine IP-Adresse, getrennte Anfragen, Benachrichtigung über
 * Kontaktwünsche erst nach der Bestätigung). Kontaktwünsche brauchen Double-Opt-In.
 *
 * Bot-Schutz ohne Fremddienste: Fangfeld, Mindestbearbeitungszeit (signierter Startzeitpunkt),
 * Rechenaufgabe (Proof of Work, einmalig verwendbar, an den Anschluss gebunden), Begrenzung je
 * Anschluss und insgesamt.
 *
 * Mailversand: eigene Konfiguration „umfrage_mail“ (gleicher Aufbau wie „mail“), damit die übrige
 * App ohne Mailversand laufen kann. Fehlt sie, gilt „mail“.
 */
final class Umfrage
{
    private const TAG = 86400;
    private const MAX_RUMPF_BYTES = 40000;
    private const MAX_FREI = 300;
    private const MAX_TEXT = 2000;
    private const BEGINN_MAX_ALTER = 30 * self::TAG;
    private const AUFGABE_GUELTIG = 600;
    private const BESTAETIGEN_GUELTIG = 2 * self::TAG;
    /** Löschtermin für Antworten und zweckgebundene Kontaktangaben (Testzugang, Rückfragen); steht so im Datenschutzhinweis */
    public const LOESCHEN_AM = '2027-12-31';
    /** Fassung des Einwilligungstextes beim Kontaktwunsch (Nachweis nach Art. 7 Abs. 1 DSGVO) */
    public const EINWILLIGUNG = '2026-12-07';
    /** Obergrenzen gegen das Volllaufen der Datenbank */
    private const MAX_ANTWORTEN = 5000;
    private const MAX_KONTAKTE = 2000;
    /** Benachrichtigungen des Betreibers höchstens so oft (Sammelmail; weniger Mails, keine Zuordnung über den Zeitpunkt) */
    private const SAMMEL_ABSTAND = 3600;
    /** Zeitpunkte in den Zählern gegen Missbrauch nur auf die Viertelstunde */
    private const RASTER = 900;
    /** Große Mail-Anbieter: keine gemeinsame Grenze je Domain (sonst ließen sie sich für alle sperren) */
    private const FREEMAIL = ['gmail.com', 'googlemail.com', 'web.de', 'gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch', 't-online.de', 'outlook.com', 'outlook.de',
        'hotmail.com', 'hotmail.de', 'live.de', 'live.com', 'yahoo.com', 'yahoo.de', 'icloud.com', 'me.com', 'freenet.de', 'posteo.de', 'mailbox.org',
        'aol.com', 'arcor.de', 'online.de', 'email.de', 'vodafone.de', 'protonmail.com', 'proton.me'];

    /** @var array<string,mixed>|null */
    private static ?array $definition = null;

    public function __construct(
        private readonly Api $api,
        private readonly Datenbank $db,
        private readonly Mailer $mailer,
        private readonly array $config,
    ) {
    }

    /* ---------------- Fragebogen-Definition (shared/umfrage.json) ---------------- */

    /** @return array{fassung:string,abschnitte:list<array<string,mixed>>} */
    public static function definition(): array
    {
        if (self::$definition === null) {
            // Im Serverpaket liegt die Datei neben dem Code, im Repository unter shared/
            $pfad = is_file(__DIR__ . '/umfrage.json') ? __DIR__ . '/umfrage.json' : dirname(__DIR__, 2) . '/shared/umfrage.json';
            $d = json_decode((string)file_get_contents($pfad), true);
            if (!is_array($d) || !is_string($d['fassung'] ?? null) || !is_array($d['abschnitte'] ?? null)) {
                throw new \RuntimeException('Fragebogen-Definition fehlt oder ist ungültig.');
            }
            self::$definition = $d;
        }
        return self::$definition;
    }

    /** @return array<string,array{abschnitt:string,frage:array<string,mixed>,wenn:list<array{frage:string,in:list<string>}>}> */
    private static function fragen(): array
    {
        $aus = [];
        foreach (self::definition()['abschnitte'] as $ab) {
            foreach ($ab['fragen'] as $f) {
                $wenn = [];
                if (isset($ab['wenn'])) $wenn[] = $ab['wenn'];
                if (isset($f['wenn'])) $wenn[] = $f['wenn'];
                $aus[(string)$f['id']] = ['abschnitt' => (string)$ab['id'], 'frage' => $f, 'wenn' => $wenn];
            }
        }
        return $aus;
    }

    /**
     * Frage sichtbar? Wie in der App (shared/umfrage.ts frageSichtbar): Ist die Bezugsfrage selbst ausgeblendet,
     * ist es auch diese Frage; ist sie sichtbar, aber unbeantwortet, wird diese Frage gezeigt.
     * @param array<string,list<string>> $wahl
     */
    private static function sichtbar(string $id, array $wahl, array $fragen, int $tiefe = 0): bool
    {
        foreach ($fragen[$id]['wenn'] as $w) {
            $bezugId = (string)$w['frage'];
            if (!isset($fragen[$bezugId]) || $tiefe > 10 || !self::sichtbar($bezugId, $wahl, $fragen, $tiefe + 1)) return false;
            $bezug = $wahl[$bezugId] ?? null;
            if ($bezug !== null && array_intersect($bezug, $w['in']) === []) return false;
        }
        return true;
    }

    /* ---------------- Mail ---------------- */

    public function mailBereit(): bool
    {
        return $this->mailer->bereit() && $this->api->appUrl() !== '';
    }

    /** Empfänger der Benachrichtigungen: umfrage_mail.admin, sonst mail.admin, sonst das Administratorkonto */
    private function adminAdresse(): string
    {
        foreach ([$this->config['umfrage_mail']['admin'] ?? '', $this->config['mail']['admin'] ?? ''] as $a) {
            if (is_string($a) && filter_var(trim($a), FILTER_VALIDATE_EMAIL) !== false) return trim($a);
        }
        $k = $this->db->eine("SELECT email FROM gpt_konten WHERE rolle = 'admin' ORDER BY id LIMIT 1");
        return $k === null ? '' : (string)$k['email'];
    }

    /** Antworten auf Mails gehen an den Betreiber (Widerruf per Antwort möglich) */
    private function senden(string $an, string $betreff, string $text): bool
    {
        if (!$this->mailBereit() || $an === '') return false;
        $fuss = "\n\n-- \nTischtennis-Turnier-App · " . $this->api->appUrl();
        $antwort = $this->adminAdresse();
        return $this->mailer->senden(new Mail($an, $betreff, $text . $fuss, $antwort !== '' && $antwort !== $an ? $antwort : null));
    }

    private function metaLesen(string $schluessel): ?string
    {
        $z = $this->db->eine('SELECT wert FROM gpt_meta WHERE schluessel = ?', [$schluessel]);
        return $z === null ? null : (string)$z['wert'];
    }

    private function metaAnlegen(string $schluessel, string $wert): void
    {
        if ($this->metaLesen($schluessel) !== null) return;
        try {
            $this->db->ausfuehren('INSERT INTO gpt_meta (schluessel, wert) VALUES (?, ?)', [$schluessel, $wert]);
        } catch (\PDOException) {
            // gleichzeitig angelegt
        }
    }

    /**
     * Ereignis für die Sammelmail vormerken (art: antworten | kontakte). Der Betreiber bekommt höchstens stündlich
     * eine Mail mit der Zahl der neuen Antworten und Kontaktwünsche – nie deren Inhalt. So lassen sich Antworten
     * und Kontaktwünsche nicht über den Zeitpunkt der Mails zuordnen, und das Mailkontingent bleibt geschont.
     */
    private function vormerken(string $art): void
    {
        $schluessel = 'umfrage_neu_' . $art;
        $this->metaAnlegen($schluessel, '0');
        $this->metaAnlegen('umfrage_neu_seit', '0');
        $zahl = $this->db->treiber === 'mysql' ? 'CAST(wert AS UNSIGNED)' : 'CAST(wert AS INTEGER)';
        $this->db->ausfuehren("UPDATE gpt_meta SET wert = $zahl + 1 WHERE schluessel = ?", [$schluessel]);
        // Beginn der offenen Ereignisse (nur der erste zählt, auf die Viertelstunde gerundet)
        $jetzt = $this->api->jetzt();
        $this->db->ausfuehren("UPDATE gpt_meta SET wert = ? WHERE schluessel = 'umfrage_neu_seit' AND wert = '0'", [(string)($jetzt - $jetzt % 900)]);
    }

    /**
     * Bei jeder Anfrage aufgerufen (Api::bearbeiten, vor der eigentlichen Route): sendet die Sammelmail frühestens
     * 30 Minuten nach dem ersten offenen Ereignis und höchstens stündlich – nie in der Anfrage des Ereignisses selbst.
     */
    public function sammelmailPruefen(): void
    {
        try {
            $werte = [];
            foreach ($this->db->alle("SELECT schluessel, wert FROM gpt_meta WHERE schluessel IN ('umfrage_neu_seit', 'umfrage_mail_zuletzt')") as $z) {
                $werte[(string)$z['schluessel']] = (int)$z['wert'];
            }
            $seit = $werte['umfrage_neu_seit'] ?? 0;
            if ($seit === 0 || $seit > $this->api->jetzt() - 1800) return;
            $this->sammelmail(false);
        } catch (\Throwable $t) {
            error_log('tt-turnier Umfrage: Sammelmail ' . $t->getMessage());
        }
    }

    /** Sammelmail senden, wenn etwas offen ist und die letzte länger als eine Stunde her ist ($immer: Wartung) */
    private function sammelmail(bool $immer): void
    {
        $this->metaAnlegen('umfrage_mail_zuletzt', '0');
        $zuletzt = (string)$this->metaLesen('umfrage_mail_zuletzt');
        $antworten = (int)($this->metaLesen('umfrage_neu_antworten') ?? 0);
        $kontakte = (int)($this->metaLesen('umfrage_neu_kontakte') ?? 0);
        if ($antworten + $kontakte === 0 || (!$immer && (int)$zuletzt > $this->api->jetzt() - self::SAMMEL_ABSTAND)) return;
        // Nur eine Anfrage sendet (bedingtes Update), dann Zähler abziehen
        if ($this->db->ausfuehren("UPDATE gpt_meta SET wert = ? WHERE schluessel = 'umfrage_mail_zuletzt' AND wert = ?", [(string)$this->api->jetzt(), $zuletzt]) !== 1) return;
        $zahl = $this->db->treiber === 'mysql' ? 'CAST(wert AS SIGNED)' : 'CAST(wert AS INTEGER)';
        $this->db->ausfuehren("UPDATE gpt_meta SET wert = $zahl - ? WHERE schluessel = 'umfrage_neu_antworten'", [$antworten]);
        $this->db->ausfuehren("UPDATE gpt_meta SET wert = $zahl - ? WHERE schluessel = 'umfrage_neu_kontakte'", [$kontakte]);
        $this->db->ausfuehren("UPDATE gpt_meta SET wert = '0' WHERE schluessel = 'umfrage_neu_seit'");
        if (!$this->mailBereit()) return;
        $n = (int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_antworten')['n'] ?? 0);
        $k = (int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_kontakte')['n'] ?? 0);
        // Warnung, wenn sich die Obergrenzen füllen (z. B. durch automatisierte Eingaben)
        $warnung = ($n >= 0.8 * self::MAX_ANTWORTEN || $k >= 0.8 * self::MAX_KONTAKTE)
            ? "\n\nAchtung: Die Obergrenze ist fast erreicht (Antworten $n von " . self::MAX_ANTWORTEN . ', Kontakte ' . $k . ' von ' . self::MAX_KONTAKTE . '). Bitte die Auswertung auf auffällige Eingaben prüfen.'
            : '';
        $zeilen = array_filter([
            $antworten > 0 ? ($antworten === 1 ? '1 neue Antwort' : "$antworten neue Antworten") : null,
            $kontakte > 0 ? ($kontakte === 1 ? '1 neuer bestätigter Kontaktwunsch' : "$kontakte neue bestätigte Kontaktwünsche") : null,
        ]);
        $an = $this->adminAdresse();
        if ($an === '' || !$this->senden($an, 'Fragebogen: ' . implode(', ', $zeilen),
            "Seit der letzten Benachrichtigung sind im Fragebogen eingegangen:\n- " . implode("\n- ", $zeilen)
            . "\n\nAntworten insgesamt: $n." . $warnung . "\n\nAuswertung: " . $this->api->appUrl() . '#/auswertung')) {
            error_log('tt-turnier Umfrage: Benachrichtigung konnte nicht gesendet werden');
        }
    }

    /**
     * Pseudonym eines Anschlusses für die Zähler gegen Missbrauch (keine IP-Adresse in der Datenbank).
     * Je Zweck verschieden, damit sich Antwort und Kontaktwunsch desselben Anschlusses nicht zuordnen lassen.
     */
    private function anschluss(string $ip, string $zweck): string
    {
        return substr(hash_hmac('sha256', 'umfrage-ip|' . $zweck . '|' . $ip, $this->api->geheimnis()), 0, 24);
    }

    /** Netz des Anschlusses (IPv4 /24, IPv6 /48), damit viele Adressen eines Netzes gemeinsam zählen */
    private function netz(string $ip, string $zweck): string
    {
        if (str_contains($ip, ':')) {
            $bin = @inet_pton(explode('/', $ip)[0]);
            $netz = $bin === false ? $ip : bin2hex(substr($bin, 0, 6));
        } else {
            $netz = implode('.', array_slice(explode('.', $ip), 0, 3));
        }
        return $this->anschluss('netz|' . $netz, $zweck);
    }

    /* ---------------- Bot-Schutz ---------------- */

    private function signatur(string $zweck, string $wert): string
    {
        return hash_hmac('sha256', 'umfrage|' . $zweck . '|' . $wert, $this->api->geheimnis());
    }

    /** Grundschwierigkeit der Rechenaufgabe */
    private function grundBits(): int
    {
        return max(12, min(20, (int)($this->config['registrieraufgabe_bits'] ?? 17)));
    }

    private function tagesgrenze(): int
    {
        return max(1, (int)($this->config['umfrage_je_tag'] ?? 2000));
    }

    /**
     * Schwierigkeit für neue Aufgaben: steigt bei ungewöhnlich vielen Antworten am Tag (bremst automatisierte
     * Massen-Eingaben, statt alle auszusperren). Ab einem Viertel der Tagesgrenze +3 Bits (8×), ab der Hälfte +6 (64×).
     */
    private function bits(): int
    {
        $heute = $this->api->anzahlVersuche('umfrage|alle', self::TAG);
        $plus = $heute >= $this->tagesgrenze() / 2 ? 6 : ($heute >= $this->tagesgrenze() / 4 ? 3 : 0);
        return min(24, $this->grundBits() + $plus);
    }

    private function mindestzeit(): int
    {
        return max(0, (int)($this->config['umfrage_mindestzeit'] ?? 15));
    }

    /** Signierter Startzeitpunkt; beim Absenden muss die Mindestzeit vergangen sein */
    private function beginn(): string
    {
        $ts = (string)$this->api->jetzt();
        return $ts . '.' . substr($this->signatur('beginn', $ts), 0, 32);
    }

    private function beginnPruefen(mixed $beginn): void
    {
        if (!is_string($beginn) || !preg_match('/^(\d{10})\.([a-f0-9]{32})$/D', $beginn, $m)
            || !hash_equals(substr($this->signatur('beginn', $m[1]), 0, 32), $m[2])) {
            throw new ApiFehler('ungueltig', 'Bitte den Fragebogen neu laden.');
        }
        $alter = $this->api->jetzt() - (int)$m[1];
        if ($alter < 0 || $alter > self::BEGINN_MAX_ALTER) {
            throw new ApiFehler('ungueltig', 'Der Fragebogen ist abgelaufen. Bitte neu laden.');
        }
        if ($alter < $this->mindestzeit()) {
            throw new ApiFehler('ungueltig', 'Das ging sehr schnell. Bitte lies die Fragen in Ruhe und sende dann erneut.');
        }
    }

    /** GET umfrage.aufgabe – Rechenaufgabe, an den Anschluss gebunden, 10 Minuten gültig */
    public function aufgabe(Anfrage $a): array
    {
        $this->api->begrenzen('umfrage-aufgabe|' . $this->anschluss($a->ip, 'aufgabe'), 120, 3600, 'Zu viele Anfragen. Bitte später erneut versuchen.', self::RASTER);
        $bits = $this->bits();
        $wert = $this->api->jetzt() . '.' . bin2hex(random_bytes(16)) . '.' . $bits;
        return ['aufgabe' => $wert . '.' . $this->signatur('aufgabe', $wert . '|' . $a->ip), 'bits' => $bits];
    }

    /** Rechenaufgabe prüfen und verbrauchen (nur einmal verwendbar) */
    private function aufgabePruefen(Anfrage $a): void
    {
        $aufgabe = $a->rumpf['aufgabe'] ?? null;
        $nonce = $a->rumpf['nonce'] ?? null;
        $jetzt = $this->api->jetzt();
        // Die Schwierigkeit steht signiert in der Aufgabe (sie kann sich zwischen Abruf und Absenden ändern)
        if (!is_string($aufgabe) || !preg_match('/^(\d{10})\.([a-f0-9]{32})\.(\d{2})\.([a-f0-9]{64})$/D', $aufgabe, $m)
            || (int)$m[1] < $jetzt - self::AUFGABE_GUELTIG || (int)$m[1] > $jetzt
            || (int)$m[3] < $this->grundBits() || (int)$m[3] > 24
            || !hash_equals($this->signatur('aufgabe', $m[1] . '.' . $m[2] . '.' . $m[3] . '|' . $a->ip), $m[4])
            || !is_int($nonce) || $nonce < 0
            || (hexdec(substr(hash('sha256', $aufgabe . ':' . $nonce), 0, 6)) >> (24 - (int)$m[3])) !== 0) {
            throw new ApiFehler('ungueltig', 'Die Sicherheitsprüfung ist abgelaufen. Bitte erneut senden.');
        }
        try {
            // Zeit nur auf die Stunde (zum Aufräumen genügt das; kein genauer Zeitpunkt der Antwort)
            $this->db->ausfuehren('INSERT INTO gpt_umfrage_aufgaben (aufgabe_hash, zeit) VALUES (?, ?)', [hash('sha256', $aufgabe), $jetzt - $jetzt % 3600]);
        } catch (\PDOException $e) {
            if (Datenbank::istEindeutigkeitsFehler($e)) {
                throw new ApiFehler('ungueltig', 'Die Sicherheitsprüfung wurde schon verwendet. Bitte erneut senden.');
            }
            throw $e;
        }
    }

    private function rumpfGroesse(Anfrage $a): void
    {
        if (strlen((string)json_encode($a->rumpf)) > self::MAX_RUMPF_BYTES) {
            throw new ApiFehler('zu_gross', 'Die Antworten sind zu lang.');
        }
    }

    private static function zufallsId(): string
    {
        return bin2hex(random_bytes(8));
    }

    private function heute(): string
    {
        return gmdate('Y-m-d', $this->api->jetzt());
    }

    /* ---------------- Öffentliche Routen ---------------- */

    /** GET umfrage.info – Fassung, ob Kontaktwünsche möglich sind, Startzeitpunkt */
    public function info(): array
    {
        return ['fassung' => self::definition()['fassung'], 'kontakt' => $this->mailBereit(), 'beginn' => $this->beginn()];
    }

    /**
     * POST umfrage.senden { beginn, aufgabe, nonce, website, fassung, teil: 'kern'|'voll', wahl: {frage: [optionen]}, texte: {"frage.option"|frage: text} }
     * Speichert anonym: zufällige ID, nur Tagesdatum, keine IP-Adresse.
     */
    public function antwortSenden(Anfrage $a): array
    {
        $this->api->fangfeld($a);
        $this->rumpfGroesse($a);
        $this->beginnPruefen($a->rumpf['beginn'] ?? null);
        if (($a->rumpf['fassung'] ?? null) !== self::definition()['fassung']) {
            throw new ApiFehler('ungueltig', 'Der Fragebogen wurde inzwischen geändert. Bitte die Seite neu laden.');
        }
        $teil = $a->rumpf['teil'] ?? null;
        if ($teil !== 'kern' && $teil !== 'voll') throw new ApiFehler('ungueltig', 'Ungültiger Teil.');
        [$wahl, $texte] = self::antwortenPruefen($a->rumpf['wahl'] ?? null, $a->rumpf['texte'] ?? null, $teil);
        if ($wahl === [] && $texte === []) throw new ApiFehler('ungueltig', 'Bitte beantworte mindestens eine Frage.');
        $this->aufgabePruefen($a);
        $je = max(1, (int)($this->config['umfrage_je_stunde'] ?? 10));
        $this->api->begrenzen('umfrage|' . $this->anschluss($a->ip, 'antwort'), $je, 3600, 'Von diesem Anschluss kamen gerade viele Antworten. Bitte später erneut versuchen.', self::RASTER);
        $this->api->begrenzen('umfrage-netz|' . $this->netz($a->ip, 'antwort'), 3 * $je, 3600, 'Aus diesem Netz kamen gerade viele Antworten. Bitte später erneut versuchen.', self::RASTER);
        $this->api->begrenzen('umfrage|alle', $this->tagesgrenze(), self::TAG, 'Heute sind sehr viele Antworten eingegangen. Bitte morgen erneut versuchen.', self::RASTER);
        if ((int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_antworten')['n'] ?? 0) >= self::MAX_ANTWORTEN) {
            throw new ApiFehler('zu_gross', 'Der Fragebogen nimmt keine weiteren Antworten an.');
        }
        $this->db->ausfuehren(
            'INSERT INTO gpt_umfrage_antworten (id, fassung, tag, teil, daten) VALUES (?, ?, ?, ?, ?)',
            [self::zufallsId(), self::definition()['fassung'], $this->heute(), $teil, json_encode(['wahl' => (object)$wahl, 'texte' => (object)$texte], JSON_UNESCAPED_UNICODE)]
        );
        $this->vormerken('antworten');
        return ['ok' => true];
    }

    /**
     * Antworten streng gegen die Definition prüfen. Antworten auf ausgeblendete Fragen werden verworfen,
     * Unbekanntes führt zum Fehler.
     * @return array{0:array<string,list<string>>,1:array<string,string>}
     */
    public static function antwortenPruefen(mixed $wahlRoh, mixed $texteRoh, string $teil): array
    {
        // Über HTTP kommen verschachtelte Objekte als stdClass (Anfrage::ausGlobals), JSON-Listen als Arrays
        if ($wahlRoh instanceof \stdClass) $wahlRoh = get_object_vars($wahlRoh);
        if ($texteRoh instanceof \stdClass) $texteRoh = get_object_vars($texteRoh);
        if (!is_array($wahlRoh) || !is_array($texteRoh) || (array_is_list($wahlRoh) && $wahlRoh !== []) || (array_is_list($texteRoh) && $texteRoh !== [])) {
            throw new ApiFehler('ungueltig', 'Antworten fehlen.');
        }
        $fragen = self::fragen();
        $wahl = [];
        foreach ($wahlRoh as $id => $werte) {
            $id = (string)$id;
            $f = $fragen[$id]['frage'] ?? null;
            if ($f === null || ($f['typ'] ?? '') === 'text' || !is_array($werte) || !array_is_list($werte)) {
                throw new ApiFehler('ungueltig', 'Unbekannte Frage oder ungültige Antwort.');
            }
            if ($werte === []) continue;
            $erlaubt = array_map(static fn(array $o): string => (string)$o['id'], $f['optionen']);
            $exklusiv = array_map(static fn(array $o): string => (string)$o['id'], array_filter($f['optionen'], static fn(array $o): bool => !empty($o['exklusiv'])));
            foreach ($werte as $w) {
                if (!is_string($w) || !in_array($w, $erlaubt, true)) throw new ApiFehler('ungueltig', 'Unbekannte Antwort.');
            }
            if (count(array_unique($werte)) !== count($werte)) throw new ApiFehler('ungueltig', 'Doppelte Antwort.');
            $max = $f['typ'] === 'eine' ? 1 : (int)($f['max'] ?? count($erlaubt));
            if (count($werte) > $max) throw new ApiFehler('ungueltig', 'Zu viele Antworten bei einer Frage.');
            if (count($werte) > 1 && array_intersect($werte, $exklusiv) !== []) throw new ApiFehler('ungueltig', '„Nichts davon“ lässt sich nicht mit anderen Antworten kombinieren.');
            $wahl[$id] = array_values($werte);
        }
        $texte = [];
        foreach ($texteRoh as $schluessel => $text) {
            $schluessel = (string)$schluessel;
            if (!is_string($text)) throw new ApiFehler('ungueltig', 'Ungültiger Text.');
            $teile = explode('.', $schluessel);
            $f = $fragen[$teile[0]]['frage'] ?? null;
            if ($f === null || count($teile) > 2) throw new ApiFehler('ungueltig', 'Unbekanntes Textfeld.');
            if (count($teile) === 1) {
                if (($f['typ'] ?? '') !== 'text') throw new ApiFehler('ungueltig', 'Unbekanntes Textfeld.');
                $max = self::MAX_TEXT;
                $wert = trim(preg_replace('/[^\P{Cc}\n]+|[\p{Cf}\x{2028}\x{2029}]+/u', ' ', str_replace("\r", '', $text)) ?? '');
            } else {
                $opt = null;
                foreach ($f['optionen'] ?? [] as $o) if ((string)$o['id'] === $teile[1]) $opt = $o;
                if ($opt === null || empty($opt['frei'])) throw new ApiFehler('ungueltig', 'Unbekanntes Textfeld.');
                // Freitext nur zur gewählten Option
                if (!in_array($teile[1], $wahl[$teile[0]] ?? [], true)) continue;
                $max = self::MAX_FREI;
                $wert = trim(preg_replace('/[\p{Cc}\p{Cf}\x{2028}\x{2029}]+/u', ' ', $text) ?? '');
            }
            if (mb_strlen($wert) > $max) throw new ApiFehler('ungueltig', "Ein Text ist zu lang (höchstens $max Zeichen).");
            if ($wert !== '') $texte[$schluessel] = $wert;
        }
        // Ausgeblendete Fragen und (beim Kernteil) alles außerhalb des Kernteils verwerfen.
        // Wiederholen, bis stabil: das Verwerfen einer Antwort kann weitere Fragen ausblenden.
        do {
            $vorher = count($wahl) + count($texte);
            $stand = $wahl;
            foreach (array_keys($stand) as $id) {
                if (($teil === 'kern' && $fragen[$id]['abschnitt'] !== 'kern') || !self::sichtbar($id, $stand, $fragen)) unset($wahl[$id]);
            }
            foreach (array_keys($texte) as $s) {
                $id = explode('.', $s)[0];
                if (($teil === 'kern' && $fragen[$id]['abschnitt'] !== 'kern') || !self::sichtbar($id, $wahl, $fragen)
                    || (str_contains($s, '.') && !isset($wahl[$id]))) unset($texte[$s]);
            }
        } while (count($wahl) + count($texte) !== $vorher);
        return [$wahl, $texte];
    }

    /**
     * POST umfrage.kontakt { aufgabe, nonce, website, email, name?, verein?, test, info, rueckfragen, datenschutz: true }
     * Getrennt von den Antworten. Gültig erst nach Bestätigung per Link (Double-Opt-In).
     */
    public function kontaktSenden(Anfrage $a): array
    {
        if (!$this->mailBereit()) {
            throw new ApiFehler('nicht_eingerichtet', 'Kontaktwünsche sind gerade nicht möglich, weil der Mailversand nicht eingerichtet ist.');
        }
        $this->api->fangfeld($a);
        $this->rumpfGroesse($a);
        $test = ($a->rumpf['test'] ?? false) === true;
        $info = ($a->rumpf['info'] ?? false) === true;
        $rueck = ($a->rumpf['rueckfragen'] ?? false) === true;
        if (!$test && !$info && !$rueck) throw new ApiFehler('ungueltig', 'Bitte wähle aus, wofür du kontaktiert werden möchtest.');
        if (($a->rumpf['datenschutz'] ?? false) !== true) throw new ApiFehler('ungueltig', 'Bitte bestätige den Datenschutzhinweis.');
        if (($a->rumpf['alter'] ?? false) !== true) throw new ApiFehler('ungueltig', 'Kontaktwünsche sind ab 16 Jahren möglich. Bitte bestätige dein Alter.');
        $email = $this->api->email($a);
        // Nur einfache Adressen (keine Sonderzeichen, die z. B. in mailto:-Links Parameter einschleusen)
        if (!preg_match('/^[a-z0-9._+-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/D', $email)) {
            throw new ApiFehler('ungueltig', 'Die E-Mail-Adresse ist ungültig.');
        }
        $name = $this->freiwillig($a, 'name', 120);
        $verein = $this->freiwillig($a, 'verein', 160);
        $this->aufgabePruefen($a);
        $je = max(1, (int)($this->config['umfrage_kontakt_je_stunde'] ?? 5));
        $this->api->begrenzen('umfrage-kontakt|' . $this->anschluss($a->ip, 'kontakt'), $je, 3600, 'Bitte später erneut versuchen.', self::RASTER);
        $this->api->begrenzen('umfrage-kontakt-netz|' . $this->netz($a->ip, 'kontakt'), 3 * $je, 3600, 'Bitte später erneut versuchen.', self::RASTER);
        // Postfach normalisieren: „+Zusatz“ weg, bei Gmail auch Punkte (dieselbe Adresse in vielen Schreibweisen)
        [$lokal, $domain] = explode('@', $email, 2);
        $lokal = explode('+', $lokal)[0];
        if (in_array($domain, ['gmail.com', 'googlemail.com'], true)) {
            $lokal = str_replace('.', '', $lokal);
            $domain = 'gmail.com';
        }
        $adresse = hash_hmac('sha256', $lokal . '@' . $domain, $this->api->geheimnis());
        $this->api->begrenzen('umfrage-adresse|' . $adresse, 3, self::TAG, 'Bitte später erneut versuchen. Sieh auch in dein Postfach (Spam-Ordner) nach einem Bestätigungslink.', self::RASTER);
        // Je registrierbarer Domain (letzte zwei Teile, gegen Unterdomains mit Catch-all); große Mail-Anbieter ausgenommen
        $basis = implode('.', array_slice(explode('.', $domain), -2));
        if (!in_array($basis, self::FREEMAIL, true)) {
            $this->api->begrenzen('umfrage-domain|' . hash_hmac('sha256', $basis, $this->api->geheimnis()), 20, self::TAG, 'Bitte später erneut versuchen.', self::RASTER);
        }
        $this->api->begrenzen('umfrage-kontakt|alle', max(1, (int)($this->config['umfrage_kontakt_je_tag'] ?? 1000)), self::TAG, 'Heute sind sehr viele Anfragen eingegangen. Bitte morgen erneut versuchen.', self::RASTER);
        if ((int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_kontakte')['n'] ?? 0) >= self::MAX_KONTAKTE) {
            throw new ApiFehler('zu_gross', 'Gerade sind keine weiteren Kontaktwünsche möglich. Bitte schreib über die Kontaktseite.');
        }
        $id = self::zufallsId();
        $schluessel = bin2hex(random_bytes(32));
        $this->db->ausfuehren(
            'INSERT INTO gpt_umfrage_kontakte (id, email, name, verein, test, info, rueckfragen, eingeladen, schluessel_hash, angefragt, bestaetigt, tag, einwilligung)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, ?, ?)',
            // Zeiten nur grob (Stunde bzw. Monat), damit sie sich nicht mit dem Eingang einer Antwort abgleichen lassen
            [$id, $email, $name, $verein, $test ? 1 : 0, $info ? 1 : 0, $rueck ? 1 : 0, hash('sha256', $schluessel),
             $this->api->jetzt() - $this->api->jetzt() % 3600, gmdate('Y-m', $this->api->jetzt()), self::EINWILLIGUNG]
        );
        $zwecke = array_filter([$test ? '- einen Zugang zum Testsystem' : null, $info ? '- Informationen zum Fortschritt der App' : null, $rueck ? '- Rückfragen zum Fragebogen' : null]);
        $link = $this->api->appUrl() . '#/umfrage/b/' . $schluessel;
        $ok = $this->senden($email, 'Bitte bestätige deine E-Mail-Adresse',
            // Ohne eingetippten Namen: die Mail enthält keinen frei wählbaren Text (kein Spam über fremde Adressen)
            "Hallo,\n\n"
            . "über den Fragebogen zur Tischtennis-Turnier-App wurde für diese Adresse gewünscht:\n" . implode("\n", $zwecke) . "\n\n"
            . "Bitte bestätige über diesen Link (gültig 48 Stunden):\n$link\n\n"
            . "Über denselben Link kannst du deinen Wunsch später jederzeit widerrufen; dann wird deine Adresse gelöscht. "
            . "Ohne Bestätigung wird sie nach 48 Stunden automatisch gelöscht. "
            . "Warst du das nicht, kannst du diese Mail einfach ignorieren.\n\n"
            . "Datenschutzhinweis: " . $this->api->appUrl() . '#/datenschutz');
        if (!$ok) {
            $this->db->ausfuehren('DELETE FROM gpt_umfrage_kontakte WHERE id = ?', [$id]);
            throw new ApiFehler('serverfehler', 'Die Bestätigungsmail konnte nicht versendet werden. Bitte später erneut versuchen.');
        }
        return ['ok' => true];
    }

    private function freiwillig(Anfrage $a, string $feld, int $max): ?string
    {
        $w = $a->rumpf[$feld] ?? null;
        if ($w === null || (is_string($w) && trim($w) === '')) return null;
        $text = $this->api->text($a, $feld, 1, $max);
        // Nur Buchstaben, Ziffern und übliche Satzzeichen von Namen und Vereinen; keine Links
        if (!preg_match("~^[\\p{L}\\p{M}0-9 .,'&()/-]+$~u", $text) || preg_match('~https?|www\.|//~i', $text)) {
            throw new ApiFehler('ungueltig', "Feld „{$feld}“ enthält unzulässige Zeichen.");
        }
        return $text;
    }

    /** POST umfrage.bestaetigen { schluessel } – Double-Opt-In */
    public function bestaetigen(Anfrage $a): array
    {
        $this->api->bremse('umfrage-bestaetigen|' . $a->ip);
        $s = $a->rumpf['schluessel'] ?? null;
        $k = is_string($s) && preg_match('/^[a-f0-9]{64}$/D', $s)
            ? $this->db->eine('SELECT * FROM gpt_umfrage_kontakte WHERE schluessel_hash = ?', [hash('sha256', $s)])
            : null;
        if ($k === null || ($k['bestaetigt'] === null && (int)$k['angefragt'] < $this->api->jetzt() - self::BESTAETIGEN_GUELTIG)) {
            $this->api->fehlversuch('umfrage-bestaetigen|' . $a->ip);
            throw new ApiFehler('nicht_gefunden', 'Der Link ist ungültig oder abgelaufen. Bitte fülle das Kontaktformular erneut aus.');
        }
        $id = (string)$k['id'];
        if ($k['bestaetigt'] === null) {
            $this->db->anfangen();
            try {
                // Gibt es die Adresse schon bestätigt, werden die Wünsche zusammengeführt
                $alt = $this->db->eine('SELECT * FROM gpt_umfrage_kontakte WHERE email = ? AND bestaetigt IS NOT NULL AND id <> ?', [(string)$k['email'], $id]);
                if ($alt !== null) {
                    // Zuerst den neuen Eintrag löschen, dann seinen Link übernehmen (der neueste Link bleibt gültig)
                    $this->db->ausfuehren('DELETE FROM gpt_umfrage_kontakte WHERE id = ?', [$id]);
                    $this->db->ausfuehren(
                        'UPDATE gpt_umfrage_kontakte SET test = ?, info = ?, rueckfragen = ?, name = COALESCE(?, name), verein = COALESCE(?, verein), bestaetigt = ?, schluessel_hash = ?, einwilligung = ? WHERE id = ?',
                        [max((int)$alt['test'], (int)$k['test']), max((int)$alt['info'], (int)$k['info']), max((int)$alt['rueckfragen'], (int)$k['rueckfragen']),
                         $k['name'], $k['verein'], $this->bestaetigtAm(), (string)$k['schluessel_hash'], (string)$k['einwilligung'], (string)$alt['id']]
                    );
                    $id = (string)$alt['id'];
                } else {
                    // Der Link bleibt danach als Nachweis gültig (zeigt nur „bestätigt“), angefragt wird nicht mehr gebraucht
                    $this->db->ausfuehren('UPDATE gpt_umfrage_kontakte SET bestaetigt = ?, angefragt = NULL WHERE id = ?', [$this->bestaetigtAm(), $id]);
                }
                $this->db->festschreiben();
            } catch (\Throwable $e) {
                $this->db->zurueckrollen();
                throw $e;
            }
            $this->vormerken('kontakte');
        }
        return ['ok' => true, 'abmelden' => $this->abmeldeKennung($id)];
    }

    /** Bestätigt am (nur der Tag als Zeitstempel, als Nachweis der Einwilligung) */
    private function bestaetigtAm(): int
    {
        return $this->api->jetzt() - $this->api->jetzt() % self::TAG;
    }

    private function abmeldeKennung(string $id): string
    {
        return $id . '.' . substr($this->signatur('abmelden', $id), 0, 32);
    }

    /** POST umfrage.abmelden { kennung } – Kontaktwunsch widerrufen, löscht den Eintrag sofort */
    public function abmelden(Anfrage $a): array
    {
        $this->api->bremse('umfrage-abmelden|' . $a->ip);
        $k = $a->rumpf['kennung'] ?? null;
        if (!is_string($k) || !preg_match('/^([a-f0-9]{16})\.([a-f0-9]{32})$/D', $k, $m) || !hash_equals(substr($this->signatur('abmelden', $m[1]), 0, 32), $m[2])) {
            $this->api->fehlversuch('umfrage-abmelden|' . $a->ip);
            throw new ApiFehler('ungueltig', 'Der Link ist ungültig.');
        }
        $this->db->ausfuehren('DELETE FROM gpt_umfrage_kontakte WHERE id = ?', [$m[1]]);
        return ['ok' => true];
    }

    /* ---------------- Auswertung (nur Administrator) ---------------- */

    /** GET umfrage.auswertung – alle Antworten (anonym) in zufälliger Reihenfolge; Auswertung rechnet die App */
    public function auswertung(Anfrage $a): array
    {
        $this->api->kontoSitzung($a, true);
        $antworten = [];
        foreach ($this->db->alle('SELECT id, fassung, tag, teil, daten FROM gpt_umfrage_antworten') as $z) {
            $d = json_decode((string)$z['daten'], true);
            $antworten[] = [
                // Zufalls-ID ohne Bezug zur Person; nur nötig, damit der Administrator einzelne Antworten löschen kann
                'id' => (string)$z['id'],
                'fassung' => (string)$z['fassung'],
                'tag' => (string)$z['tag'],
                'teil' => (string)$z['teil'],
                'wahl' => (object)($d['wahl'] ?? []),
                'texte' => (object)($d['texte'] ?? []),
            ];
        }
        shuffle($antworten);
        return ['fassung' => self::definition()['fassung'], 'antworten' => $antworten, 'loeschenAm' => $this->loeschenAm(), 'kontakt' => $this->mailBereit()];
    }

    /**
     * POST umfrage.antwort.loeschen { id } oder { alle: true } – nur Administrator.
     * Für Antworten, die aus Spaß oder zum Testen abgeschickt wurden. Kontaktwünsche bleiben unberührt.
     */
    public function antwortLoeschen(Anfrage $a): array
    {
        $sitzung = $this->api->kontoSitzung($a, true);
        if (($a->rumpf['alle'] ?? false) === true) {
            $n = $this->db->ausfuehren('DELETE FROM gpt_umfrage_antworten');
        } else {
            $id = $a->rumpf['id'] ?? null;
            if (!is_string($id) || !preg_match('/^[a-f0-9]{16}$/D', $id)) throw new ApiFehler('ungueltig', 'Ungültige Antwort.');
            $n = $this->db->ausfuehren('DELETE FROM gpt_umfrage_antworten WHERE id = ?', [$id]);
            if ($n === 0) throw new ApiFehler('nicht_gefunden', 'Antwort nicht gefunden.');
        }
        // Spur im Serverprotokoll (nur Anzahl und Konto, nie Inhalte)
        error_log('tt-turnier Umfrage: ' . $n . ' Antwort(en) gelöscht (Konto #' . ($sitzung['konto_id'] ?? '?') . ')');
        return ['ok' => true, 'geloescht' => $n];
    }

    /** GET umfrage.kontakte – bestätigte Kontaktwünsche (sortiert nach Tag, dann Adresse) */
    public function kontakte(Anfrage $a): array
    {
        $this->api->kontoSitzung($a, true);
        $liste = array_map(fn(array $k): array => [
            'abmelden' => $this->api->appUrl() . '#/umfrage/ab/' . $this->abmeldeKennung((string)$k['id']),
            'id' => (string)$k['id'],
            'email' => (string)$k['email'],
            'name' => $k['name'] === null ? null : (string)$k['name'],
            'verein' => $k['verein'] === null ? null : (string)$k['verein'],
            'test' => (int)$k['test'] === 1,
            'info' => (int)$k['info'] === 1,
            'rueckfragen' => (int)$k['rueckfragen'] === 1,
            'eingeladen' => (int)$k['eingeladen'] === 1,
            'tag' => (string)$k['tag'],
        ], $this->db->alle('SELECT * FROM gpt_umfrage_kontakte WHERE bestaetigt IS NOT NULL ORDER BY tag DESC, email'));
        $offen = (int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_kontakte WHERE bestaetigt IS NULL')['n'] ?? 0);
        return ['kontakte' => $liste, 'unbestaetigt' => $offen];
    }

    /**
     * POST umfrage.kontakt.aendern { id, eingeladen?: bool, test?: false, info?: false, rueckfragen?: false, loeschen?: true }
     * Ohne verbleibenden Zweck wird der Eintrag gelöscht.
     */
    public function kontaktAendern(Anfrage $a): array
    {
        $this->api->kontoSitzung($a, true);
        $id = $a->rumpf['id'] ?? null;
        if (!is_string($id) || !preg_match('/^[a-f0-9]{16}$/D', $id)) throw new ApiFehler('ungueltig', 'Ungültiger Eintrag.');
        $k = $this->db->eine('SELECT * FROM gpt_umfrage_kontakte WHERE id = ? AND bestaetigt IS NOT NULL', [$id]);
        if ($k === null) throw new ApiFehler('nicht_gefunden', 'Eintrag nicht gefunden.');
        if (($a->rumpf['loeschen'] ?? false) === true) {
            $this->db->ausfuehren('DELETE FROM gpt_umfrage_kontakte WHERE id = ?', [$id]);
            return ['ok' => true, 'geloescht' => true];
        }
        $werte = ['test' => (int)$k['test'], 'info' => (int)$k['info'], 'rueckfragen' => (int)$k['rueckfragen'], 'eingeladen' => (int)$k['eingeladen']];
        foreach (['test', 'info', 'rueckfragen'] as $f) {
            if (array_key_exists($f, $a->rumpf)) {
                // Der Administrator kann Zwecke nur beenden, nie neu setzen (Einwilligung gibt nur die Person)
                if ($a->rumpf[$f] !== false) throw new ApiFehler('ungueltig', 'Zwecke kann nur die Person selbst wählen.');
                $werte[$f] = 0;
            }
        }
        if (array_key_exists('eingeladen', $a->rumpf)) {
            if (!is_bool($a->rumpf['eingeladen'])) throw new ApiFehler('ungueltig', 'Ungültiger Wert.');
            $werte['eingeladen'] = $a->rumpf['eingeladen'] ? 1 : 0;
        }
        if ($werte['test'] + $werte['info'] + $werte['rueckfragen'] === 0) {
            $this->db->ausfuehren('DELETE FROM gpt_umfrage_kontakte WHERE id = ?', [$id]);
            return ['ok' => true, 'geloescht' => true];
        }
        $this->db->ausfuehren('UPDATE gpt_umfrage_kontakte SET test = ?, info = ?, rueckfragen = ?, eingeladen = ? WHERE id = ?',
            [$werte['test'], $werte['info'], $werte['rueckfragen'], $werte['eingeladen'], $id]);
        return ['ok' => true, 'geloescht' => false];
    }

    /* ---------------- Wartung ---------------- */

    private function loeschenAm(): string
    {
        return self::LOESCHEN_AM;
    }

    /**
     * Tägliche Wartung: unbestätigte Kontaktwünsche nach 48 Stunden, verbrauchte Rechenaufgaben nach einem Tag.
     * Ab dem Löschtermin: alle Antworten, Testzugang- und Rückfrage-Wünsche; Info-Wünsche bleiben bis zum Widerruf.
     */
    public function aufraeumen(): void
    {
        $jetzt = $this->api->jetzt();
        $this->db->ausfuehren('DELETE FROM gpt_umfrage_kontakte WHERE bestaetigt IS NULL AND angefragt < ?', [$jetzt - self::BESTAETIGEN_GUELTIG]);
        $this->db->ausfuehren('DELETE FROM gpt_umfrage_aufgaben WHERE zeit < ?', [$jetzt - self::TAG - 3600]);
        $this->sammelmail(true);
        if (gmdate('Y-m-d', $jetzt) > $this->loeschenAm()) {
            $this->db->ausfuehren('DELETE FROM gpt_umfrage_antworten');
            $this->db->ausfuehren('UPDATE gpt_umfrage_kontakte SET test = 0, rueckfragen = 0');
            $this->db->ausfuehren('DELETE FROM gpt_umfrage_kontakte WHERE info = 0');
        }
    }
}
