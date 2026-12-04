Warning: truncated output (original token count: 57663)
Total output lines: 4186

<?php
declare(strict_types=1);

namespace TtTurnier;

/**
 * Der schlanke Turnier-Server: nimmt Ereignisse an, vergibt die Reihenfolge,
 * prüft Zugänge und liefert aus. Fachlogik (Auslosung, Tabellen) liegt in der App.
 * Vertrag: shared/protokoll.ts und docs/schnittstelle.md.
 */
final class Api
{
    public const VERSION = '0.25.0';
    public const PROTOKOLL = 1;
    private const MAX_EREIGNISSE = 200;
    private const PAUSE_MAX_SPIELER = 200;
    private const MAX_JE_TURNIER = 50000;
    private const MAX_DATEN_BYTES = 16384;
    private const SITZUNG_DAUER = 60 * 60 * 24 * 30;      // 30 Tage
    private const VERSUCHE_FENSTER = 15 * 60;             // 15 Minuten
    private const VERSUCHE_MAX = 10;
    /**
     * Turnierkennung (ab 0.17): Zufall aus 8 Zeichen ohne Verwechsler (KENNUNG_ZEICHEN) oder Wunschkennung
     * 4–12 Zeichen A–Z, 0–9, Bindestrich (nicht am Rand). Groß/klein egal (gespeichert in Großbuchstaben).
     * Ältere Kennungen aus 8 Ziffern passen ebenfalls.
     */
    public const TURNIER_ID_MUSTER = '/^[A-Z0-9][A-Z0-9-]{2,10}[A-Z0-9]$/D';
    private const KENNUNG_ZEICHEN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    /** Gelöschte Turnierkennungen werden erst nach so vielen Tagen wieder vergeben (Links in Umlauf) */
    private const KENNUNG_SPERRE_TAGE = 180;
    /** Automatische Löschung eines Turniers: Monate nach dem Turniertag (ohne Datum: nach der letzten Änderung) */
    public const LOESCHFRISTEN = [12, 24];
    private const TURNIER_ERINNERUNG_VORHER = 30 * 86400;
    /** Fassung der Nutzungsbedingungen mit Auftragsverarbeitungsvereinbarung (shared/protokoll.ts BEDINGUNGEN_FASSUNG) */
    public const BEDINGUNGEN_FASSUNG = '2026-11-24';
    /** Unbekannte Turnierkennungen je Anschluss und Viertelstunde, bevor gebremst wird (gegen Durchprobieren) */
    private const SUCHE_MAX = 30;
    /** Fehlversuche je Turnier (über alle Anschlüsse) in 15 Minuten, danach werden nur noch richtige Kennungen angenommen */
    private const ZUGANG_TURNIER_MAX = 30;
    /** Vierstellige PINs: höchstens sechs Fehlversuche je Anschluss und Viertelstunde. */
    private const ZUGANG_IP_MAX = 6;
    /** Ab so vielen Fehlversuchen je Anschluss und Turnier wird jede weitere Anmeldung verzögert (statt alle auszusperren) */
    private const ZUGANG_VERZOEGERN_AB = 2;
    private const CODE_ROLLEN = ['leitung', 'helfer', 'spieler'];
    private const MAX_KLASSEN = 40;
    private const TAG = 86400;
    /** Missbrauchsschutz (Etappe 10): Turniere je Konto (Admin ausgenommen) und Sicherungsmails je Konto und Tag */
    private const TURNIERE_JE_TAG = 20;
    private const TURNIERE_JE_KONTO = 300;
    private const SICHERUNGEN_JE_TAG = 150;
    /** Online-Anmeldung steht neuen Konten nach so vielen Tagen offen (der Admin kann früher freischalten oder sperren) */
    public const ANMELDUNG_NACH_TAGEN = 7;
    /** Platzhalter für Begleitpersonen in der Sicht der Zuschauer (shared/protokoll.ts BEGLEITUNG_NAME) */
    public const BEGLEITUNG_NAME = 'Begleitperson';

    /** Platzhalter für Namen entfernter Spieler in der Sicht von Spielern und Zuschauern (shared/protokoll.ts ENTFERNT_NAME) */
    public const ENTFERNT_NAME = 'Entfernt';
    private const KONTO_LOESCHEN_NACH = 365 * self::TAG;   // shared/protokoll.ts KONTO_LOESCHEN_NACH_TAGEN
    private const KONTO_ERINNERUNG_VORHER = 30 * self::TAG;
    private const RUECKSTELLUNG_DAUER = 3600;              // Link „Passwort zurücksetzen“: 1 Stunde
    private const SICHERUNG_TAKTE = [0, 15, 30, 60, -1];   // Minuten; 0 = aus, -1 = nur beim Abschluss
    private const SICHERUNG_MAX_EMPFAENGER = 3;
    private const ART_ABGESCHLOSSEN = 'turnier.abgeschlossen';
    /** shared/protokoll.ts ARTEN_SPIELER / ARTEN_HELFER */
    private const ARTEN_SPIELER = ['spiel.ergebnis', 'spiel.bestaetigt', 'spiel.angefochten', 'mannschaft.aufgestellt'];
    /** shared/protokoll.ts ARTEN_NICHT_FUER_SPIELER, ARTEN_MIT_ZEITPRUEFUNG (ab 0.19) */
    private const ARTEN_NICHT_FUER_SPIELER = ['spieler.pause', 'spieler.pause_ende'];
    private const ARTEN_MIT_ZEITPRUEFUNG = ['spiel.aufgerufen', 'spiel.aufruf_zurueck', 'spiel.gestartet', 'spiel.zettel_zurueck', 'spiel.fortgesetzt', 'spieler.pause', 'spieler.pause_ende', 'tisch.konkurrenz'];
    private const ZEIT_TOLERANZ_SEKUNDEN = 600;
    private const ARTEN_HELFER = ['spiel.ergebnis', 'spiel.aufgerufen', 'spiel.aufruf_zurueck', 'spiel.gestartet', 'spiel.zettel_zurueck', 'spieler.pause', 'spieler.pause_ende', 'mannschaft.aufgestellt'];
    private const MAX_CODES = 400;
    /** shared/protokoll.ts ALLE_AUFGABEN, HELFER_STANDARD, ARTEN_JE_AUFGABE, NUR_VOLLE_SICHT */
    private const AUFGABEN = ['ergebnisse', 'aufruf', 'kasse', 'oberschiri', 'tischaufruf', 'startgeld', 'checkin', 'pause'];
    private const HELFER_STANDARD = ['ergebnisse', 'aufruf'];
    private const ARTEN_JE_AUFGABE = [
        'ergebnisse' => ['spiel.ergebnis', 'mannschaft.aufgestellt'],
        'tischaufruf' => ['spiel.aufgerufen', 'spiel.aufruf_zurueck', 'spiel.gestartet', 'spiel.zettel_zurueck'],
        'startgeld' => ['startgeld.gebucht', 'startgeld.storniert', 'praemie.ausgezahlt'],
        'checkin' => ['teilnehmer.eingecheckt', 'konkurrenz.checkin'],
        'pause' => ['spieler.pause', 'spieler.pause_ende'],
        'aufruf' => ['spiel.aufgerufen', 'spiel.aufruf_zurueck', 'spiel.gestartet', 'spiel.zettel_zurueck', 'spieler.pause', 'spieler.pause_ende'],
        'kasse' => ['startgeld.gebucht', 'startgeld.storniert', 'teilnehmer.eingecheckt', 'konkurrenz.checkin', 'praemie.ausgezahlt'],
        'oberschiri' => ['spiel.ergebnis', 'spiel.entschieden', 'spiel.zurueckgesetzt', 'mannschaft.aufgestellt'],
    ];
    /** Spiel-IDs, für die es Aufstellungen gibt: Gruppen „g<nr>-<A>-<B>“, K.-o. „ko|tr|vl|fi-<runde>-<nr>“, „ko-p3“ */
    private const SPIEL_ID_MANNSCHAFT = '/^(g\d{1,3}-m-[A-Za-z0-9-]{4,38}-m-[A-Za-z0-9-]{4,38}|(ko|tr|vl|fi)-\d{1,2}-\d{1,3}|ko-p3)$/';
    /** @var array<string,array<string,array{spieler:list<string>,fuehrer:?string}>> je Anfrage */
    private array $mannschaftenCache = [];
    private const NUR_VOLLE_SICHT = ['startgeld.gebucht', 'startgeld.storniert', 'teilnehmer.eingecheckt', 'praemie.ausgezahlt'];
    /** Ab 0.24: Zuschauer vor dem Start bzw. ab 7 Tagen nach dem Ende bekommen nur diese Einträge (ohne Namen und Ergebnisse) */
    private const FENSTER_ARTEN = ['turnier.angelegt', 'turnier.umbenannt', 'turnier.daten', 'turnier.abgeschlossen', 'turnier.wiedereroeffnet'];
    public const ZUSCHAUER_TAGE_NACH_ENDE = 7;
    private const MAX_POOL = 3000;
    private const MAX_UEBERSICHT = 60000;
    private const MAX_SICHERUNG_BYTES = 6 * 1024 * 1024;

    /** @var callable():int */
    private $uhr;
    /** Anschluss der laufenden Anfrage (für Bremsen) */
    private string $ip = '';
    private readonly Mailer $mailer;
    private readonly Anmeldung $anmeldung;
    public readonly Sparten $sparten;
    public readonly Nachrichten $nachrichten;

    /**
     * @param array{setup_code?:string,app_url?:string,mail?:array{absender?:string,admin?:string},ohne_warten?:bool} $config
     * @param callable():int|null $uhr
     */
    public function __construct(
        private readonly Datenbank $db,
        private readonly array $config,
        ?callable $uhr = null,
        ?Mailer $mailer = null,
    ) {
        $this->uhr = $uhr ?? static fn(): int => time();
        $this->mailer = $mailer ?? new KeinMailer();
        $this->anmeldung = new Anmeldung($this, $db);
        $this->sparten = new Sparten($this, $db);
        $this->nachrichten = new Nachrichten($this, $db, $this->mailer, $config);
    }

    /** Adresse der App mit abschließendem „/“, z. B. https://saschaurban.de/tt-turnier/ */
    public function appUrl(): string
    {
        $u = trim((string)($this->config['app_url'] ?? ''));
        return $u === '' ? '' : rtrim($u, '/') . '/';
    }

    private function adminMail(): string
    {
        return trim((string)($this->config['mail']['admin'] ?? ''));
    }

    /** Mails mit Links sind nur sinnvoll, wenn Versand und Adresse der App eingerichtet sind. */
    public function mailBereit(): bool
    {
        return $this->mailer->bereit() && $this->appUrl() !== '';
    }

    /** System-Mail an eine Person. Antworten gehen an den Administrator. Scheitert still (protokolliert). */
    /** @param string|null $antwortAn Antworten an diese Adresse (z. B. Turnierleitung) statt an den Betreiber */
    public function mail(string $an, string $betreff, string $text, ?string $anhangName = null, ?string $anhang = null, ?string $antwortAn = null, ?string $turnier = null): bool
    {
        $antwort = $antwortAn ?? ($this->adminMail() ?: null);
        $ok = $this->mailer->senden(new Mail($an, $betreff, $text . $this->mailFuss($antwortAn !== null), $antwort, $anhangName, $anhang));
        if (!$ok) {
            error_log('tt-turnier: Mail ' . $this->logKennung($an) . ' konnte nicht sofort gesendet werden');
            // Ab 0.18: ohne Anhang später erneut versuchen (Warteschlange, bis zu sechs Versuche)
            // Mails mit geheimen Links (Passwort, Bestätigung) nicht speichern – die DB kennt sonst nur deren Hashes
            if ($anhang === null && $this->mailer->bereit() && !preg_match('/[a-f0-9]{48,}/', $text)) {
                try {
                    $this->nachrichten->vormerken($an, $betreff, $text . $this->mailFuss($antwortAn !== null), $antwort, 'system', $turnier, null, [], 1);
                    return true;
                } catch (\Throwable $t) {
                    error_log('tt-turnier: Warteschlange: ' . $t->getMessage());
                }
            }
        }
        return $ok;
    }

    /** Pseudonym einer Adresse fürs Server-Protokoll (HMAC mit dem Server-Geheimnis, nicht zurückrechenbar) */
    public function logKennung(string $adresse): string
    {
        return substr(hash_hmac('sha256', strtolower($adresse), $this->geheimnis()), 0, 12);
    }

    /** Fußzeile aller Mails; $leitung: Antworten erreichen die Turnierleitung statt den Betreiber */
    public function mailFuss(bool $leitung): string
    {
        return "\n\n-- \nTischtennis-Turnier · " . $this->appUrl()
            . "\nDiese Mail wurde automatisch versendet. Antworten erreichen " . ($leitung ? 'die Turnierleitung.' : 'den Betreiber.');
    }

    /** Geheimnis des Servers (für Prüfsummen in Links, z. B. Abmelden vom Verteiler); beim ersten Bedarf erzeugt */
    public function geheimnis(): string
    {
        $z = $this->db->eine("SELECT wert FROM gpt_meta WHERE schluessel = 'geheimnis'");
        if ($z !== null && strlen((string)$z['wert']) === 64) {
            return (string)$z['wert'];
        }
        try {
            $this->db->ausfuehren("INSERT INTO gpt_meta (schluessel, wert) VALUES ('geheimnis', ?)", [bin2hex(random_bytes(32))]);
        } catch (\PDOException) {
            // gleichzeitig angelegt
        }
        return (string)($this->db->eine("SELECT wert FROM gpt_meta WHERE schluessel = 'geheimnis'")['wert'] ?? '');
    }

    public function jetzt(): int
    {
        return ($this->uhr)();
    }

    public static function iso(?int $ts): ?string
    {
        return $ts === null ? null : gmdate('Y-m-d\TH:i:s\Z', $ts);
    }

    public function bearbeiten(Anfrage $a): Antwort
    {
        try {
            $this->ip = $a->ip;
            $this->sparten->cacheLeeren();
            $phase = 'migration';
            $this->db->migrieren();
            $phase = 'wartung';
            $this->wartung();
            $phase = 'anfrage';
            if (is_array($a->rumpf) && isset($a->rumpf['__ungueltig'])) {
                throw new ApiFehler('ungueltig', 'Der Inhalt der Anfrage ist kein gültiges JSON.');
            }
            $schluessel = $a->methode . ' ' . $a->route;
            // Stationstokens sind absichtlich keine normalen Sitzungen. Auch künftig hinzugefügte
            // Routen sind standardmäßig gesperrt; nur ausdrücklich freigegebene Stationsrouten.
            if (str_starts_with($a->token ?? '', 'st-') && !in_array($schluessel, ['GET station.status', 'GET station.ereignisse', 'POST station.pruefen', 'POST station.melden', 'POST station.beenden'], true)) {
                throw new ApiFehler('keine_berechtigung', 'Im Stationsmodus ist diese Funktion gesperrt.');
            }
            $daten = match ($schluessel) {
                'GET info' => $this->info(),
                'POST setup' => $this->setup($a),
                'POST login' => $this->login($a),
                'POST logout' => $this->logout($a),
                'GET ich' => $this->ich($a),
                'POST passwort.aendern' => $this->passwortAendern($a),
                'GET registrieraufgabe' => $this->registrieraufgabe($a),
                'POST registrierlink' => $this->registrierlink($a),
                'POST registrieren' => $this->registrieren($a),
                'POST passwort.vergessen' => $this->passwortVergessen($a),
                'POST passwort.zuruecksetzen' => $this->passwortZuruecksetzen($a),
                'POST konto.loeschen' => $this->kontoLoeschen($a),
                'POST turnier.loeschen' => $this->turnierLoeschen($a),
                'POST rueckmeldung' => $this->rueckmeldung($a),
                'GET konten' => $this->konten($a),
                'POST konto.anlegen' => $this->kontoAnlegen($a),
                'POST konto.sperren' => $this->kontoSperren($a),
                'POST konto.bedingungen' => $this->bedingungenAnnehmen($a),
                'GET sparte' => $this->sparten->sparte($a),
                'GET sparte.favoriten' => $this->sparten->favoriten($a),
                'POST sparte.favoriten' => $this->sparten->favoritenSpeichern($a),
                'GET sparten' => $this->sparten->sparten($a),
                'POST sparte.anlegen' => $this->sparten->anlegen($a),
                'POST sparte.aendern' => $this->sparten->aendern($a),
                'POST sparte.anmeldung' => $this->sparten->anmeldungFreigeben($a),
                'POST sparte.loeschen' => $this->sparten->loeschen($a),
                'POST sparte.einladen' => $this->sparten->einladenSparte($a),
                'POST einladung.info' => $this->sparten->einladungInfo($a),
                'POST einladung.annehmen' => $this->sparten->einladungAnnehmen($a),
                'POST einladung.zurueckziehen' => $this->sparten->einladungZurueckziehen($a),
                'POST mitglied.aendern' => $this->sparten->mitgliedAendern($a),
                'POST mitglied.entfernen' => $this->sparten->mitgliedEntfernen($a),
                'GET turnier.konten' => $this->sparten->turnierKonten($a),
                'POST turnier.konto.entfernen' => $this->sparten->turnierKontoEntfernen($a),
                'GET ausschuss' => $this->sparten->ausschuss($a),
                'POST ausschuss.anlegen' => $this->sparten->ausschussAnlegen($a),
                'POST ausschuss.einladen' => $this->sparten->ausschussEinladen($a),
                'POST ausschuss.sperren' => $this->sparten->ausschussSperren($a),
                'POST ausschuss.verlassen' => $this->sparten->ausschussVerlassen($a),
                'POST ausschuss.nachricht' => $this->sparten->ausschussNachricht($a),
                'POST ausschuss.loeschen' => $this->sparten->ausschussLoeschen($a),
                'POST veranstaltung.anlegen' => $this->sparten->veranstaltungAnlegen($a),
                'POST veranstaltung.loeschen' => $this->sparten->veranstaltungLoeschen($a),
                'POST sicherung.bestaetigen' => $this->sicherungBestaetigen($a),
                'GET turniere' => $this->turniere($a),
                'POST turnier.anlegen' => $this->turnierAnlegen($a),
                'GET turnier' => $this->turnier($a),
                'POST turnier.zugang' => $this->turnierZugang($a),
                'POST station.oeffnen' => $this->turnierZugang($a, 'oeffnen'),
                'GET station.status' => $this->stationStatus($a),
                'GET station.ereignisse' => $this->stationEreignisse($a),
                'POST station.pruefen' => $this->stationSpieler($a, (string)($a->rumpf['code'] ?? '')),
                'POST station.melden' => $this->stationMelden($a),
                'POST station.beenden' => $this->turnierZugang($a, 'beenden'),
                'GET turnier.einstellungen' => $this->einstellungen($this->turnierLaden((string)($a->query['id'] ?? '')), $a),
                'POST turnier.einstellungen' => $this->einstellungenSetzen($a),
                'POST turnier.sichern' => $this->sichernJetzt($a),
                'GET codes' => $this->codes($a),
                'POST codes.anlegen' => $this->codesAnlegen($a),
                'POST code.neu' => $this->codeNeu($a),
                'POST code.sperren' => $this->codeSperren($a),
                'POST code.entfernen' => $this->codeEntfernen($a),
                'POST code.helfer' => $this->codeHelfer($a),
                'POST code.aufgaben' => $this->codeAufgaben($a),
                'POST code.mail' => $this->codeMail($a),
                'GET anmeldung' => $this->anmeldung->info($a),
                'POST anmeldung.senden' => $this->anmeldung->senden($a),
                'POST anmeldung.bestaetigen' => $this->anmeldung->bestaetigen($a),
                'POST anmeldung.partner' => $this->anmeldung->partner($a),
                'POST anmeldung.stand' => $this->anmeldung->standAbrufen($a),
                'POST anmeldung.email_loeschen' => $this->anmeldung->emailLoeschen($a),
                'POST anmeldung.email_loeschen_leitung' => $this->anmeldung->emailLoeschenLeitung($a),
                'POST anmeldung.abmelden' => $this->anmeldung->abmelden($a),
                'POST anmeldung.gruppe_aendern' => $this->anmeldung->gruppeAendern($a),
                'GET anmeldungen' => $this->anmeldung->liste($a),
                'POST anmeldung.einstellungen' => $this->anmeldung->einstellungenSetzen($a),
                'POST anmeldung.freigabe' => $this->anmeldung->freigabeSetzen($a),
                'POST anmeldung.aendern' => $this->anmeldung->aendern($a),
                'POST anmeldung.uebernommen' => $this->anmeldung->uebernommen($a),
                'POST anmeldung.loeschen' => $this->anmeldung->loeschen($a),
                'GET konto.einstellungen' => $this->kontoEinstellungen($a),
                'POST konto.einstellungen' => $this->kontoEinstellungenSetzen($a),
                'GET pool' => $this->pool($a),
                'POST pool.speichern' => $this->poolSpeichern($a),
                'POST pool.loeschen' => $this->poolLoeschen($a),
                'POST turnier.uebersicht' => $this->uebersichtSetzen($a),
                'GET events' => $this->abholen($a),
                'POST events' => $this->senden($a),
                'POST zentrale.uebernehmen' => $this->zentraleUebernehmen($a),
                'POST zentrale.rueckgabe' => $this->zentraleRueckgabe($a),
                'POST zentrale.freigeben' => $this->zentraleFreigeben($a),
                'POST sicherung.senden' => $this->sicherungVonZentrale($a),
                'GET nachrichten' => $this->nachrichten->postfach($a),
                'POST nachrichten.gelesen' => $this->nachrichten->gelesen($a),
                'POST rundmail' => $this->nachrichten->rundmail($a),
                'POST turnier.ergebnis' => $this->nachrichten->ergebnis($a),
                'POST verteiler.eintragen' => $this->nachrichten->eintragen($a),
                'POST verteiler.bestaetigen' => $this->nachrichten->bestaetigen($a),
                'POST verteiler.abmelden' => $this->nachrichten->abmelden($a),
                'GET verteiler' => $this->nachrichten->liste($a),
                'POST verteiler.entfernen' => $this->nachrichten->entfernen($a),
                'POST verteiler.senden' => $this->nachrichten->senden($a),
                default => throw new ApiFehler('nicht_gefunden', 'Unbekannte Route: ' . $schluessel),
            };
            return new Antwort(200, $daten);
        } catch (ApiFehler $f) {
            return new Antwort($f->status(), ['fehler' => $f->code_, 'meldung' => $f->getMessage()]);
        } catch (\Throwable $t) {
            error_log('tt-turnier: ' . $t);
            return new Antwort(500, ['fehler' => 'serverfehler', 'meldung' => 'Interner Fehler auf dem Server.'] + (function_exists(__NAMESPACE__ . '\\gptDiagnose') ? gptDiagnose($this->config, $phase ?? 'anfrage', $t) : []));
        }
    }

    /* ---------------- Hilfen ---------------- */

    /** @param bool $einzeilig Steuerzeichen/Zeilenumbrüche entfernen (Standard; nur Nachrichtentexte sind mehrzeilig) */
    public function text(Anfrage $a, string $feld, int $min = 1, int $max = 190, bool $einzeilig = true): string
    {
        $wert = $a->rumpf[$feld] ?? null;
        if (!is_string($wert)) {
            throw new ApiFehler('ungueltig', "Feld „{$feld}“ fehlt.");
        }
        // Steuerzeichen und Zeilenumbrüche entfernen (Namen landen in Mails – kein frei gestalteter Mailtext)
        $wert = $einzeilig ? trim(preg_replace('/[\p{Cc}\p{Cf}\x{2028}\x{2029}]+/u', ' ', $wert) ?? '') : trim($wert);
        $laenge = mb_strlen($wert);
        if ($laenge < $min || $laenge > $max) {
            throw new ApiFehler('ungueltig', "Feld „{$feld}“ muss {$min} bis {$max} Zeichen lang sein.");
        }
        return $wert;
    }

    public function email(Anfrage $a): string
    {
        $email = mb_strtolower($this->text($a, 'email', 3, 190));
        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            throw new ApiFehler('ungueltig', 'Die E-Mail-Adresse ist ungültig.');
        }
        return $email;
    }

    private function passwortFeld(Anfrage $a, string $feld = 'passwort', int $min = 8): string
    {
        $pw = $a->rumpf[$feld] ?? null;
        if (!is_string($pw) || strlen($pw) < $min || strlen($pw) > 200) {
            throw new ApiFehler('ungueltig', "Das Passwort muss mindestens {$min} Zeichen haben.");
        }
        return $pw;
    }

    public function bremse(string $schluessel): void
    {
        if ($this->anzahlVersuche($schluessel, self::VERSUCHE_FENSTER) >= self::VERSUCHE_MAX) {
            throw new ApiFehler('zu_viele_versuche', 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.');
        }
    }

    public function anzahlVersuche(string $schluessel, int $fenster): int
    {
        $grenze = $this->jetzt() - $fenster;
        return (int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_versuche WHERE schluessel = ? AND zeit >= ?', [$schluessel, $grenze])['n'] ?? 0);
    }

    /** Höchstens $max Vorgänge je Fenster (z. B. neue Konten je IP und Stunde); zählt diesen Vorgang mit. */
    public function begrenzen(string $schluessel, int $max, int $fenster, string $meldung): void
    {
        $eigene = !$this->db->inTransaktion();
        // Die Registrierung zählt innerhalb ihrer bereits serialisierten Reservierungstransaktion.
        // Sonst erst den einzelnen Schlüssel sperren und dann die Transaktion beginnen, damit
        // MySQL für die Zählung die letzten bestätigten Versuche sieht.
        $mitSperre = $eigene && $this->db->treiber === 'mysql';
        $name = "SHA2(CONCAT(DATABASE(), '|ttgpt-versuch|', ?), 256)";
        if ($mitSperre && (int)($this->db->eine("SELECT GET_LOCK($name, 5) AS gesperrt", [$schluessel])['gesperrt'] ?? 0) !== 1) {
            throw new ApiFehler('zu_viele_versuche', $meldung);
        }
        try {
            if ($eigene) $this->db->anfangen();
            if ($this->anzahlVersuche($schluessel, $fenster) >= $max) throw new ApiFehler('zu_viele_versuche', $meldung);
            $this->fehlversuch($schluessel);
            if ($eigene) $this->db->festschreiben();
        } catch (\Throwable $e) {
            if ($eigene) $this->db->zurueckrollen();
            throw $e;
        } finally {
            if ($mitSperre) $this->db->eine("SELECT RELEASE_LOCK($name)", [$schluessel]);
        }
    }

    /** Fangfeld für Bots: echte Nutzer sehen das Feld nicht und lassen es leer. */
    public function fangfeld(Anfrage $a): void
    {
        $w = $a->rumpf['website'] ?? '';
        if (!is_string($w) || trim($w) !== '') {
            throw new ApiFehler('ungueltig', 'Die Anfrage wurde abgelehnt.');
        }
    }

    /** Persönliche PIN: vier Ziffern, nicht alle gleich, keine Ziffernfolge (1234, 8765) */
    private static function codeGueltig(string $code): bool
    {
        if (!preg_match('/^[0-9]{4}$/', $code)) {
            return false;
        }
        if (count(array_unique(str_split($code))) === 1) {
            return false; // 00000000, 11111111 …
        }
        $auf = $ab = true;
        for ($i = 1; $i < 4; $i++) {
            $auf = $auf && (int)$code[$i] === ((int)$code[$i - 1] + 1) % 10;
            $ab = $ab && (int)$code[$i] === ((int)$code[$i - 1] + 9) % 10;
        }
        return !$auf && !$ab; // 12345678, 87654321 …
    }

    /** @return list<string> */
    private function empfaengerFeld(mixed $liste): array
    {
        if (!is_array($liste) || !array_is_list($liste) || count($liste) > self::SICHERUNG_MAX_EMPFAENGER) {
            throw new ApiFehler('ungueltig', 'Höchstens ' . self::SICHERUNG_MAX_EMPFAENGER . ' Empfänger für die Sicherung.');
        }
        $aus = [];
        foreach ($liste as $e) {
            $e = is_string($e) ? mb_strtolower(trim($e)) : '';
            if ($e === '') {
                continue;
            }
            if (mb_strlen($e) > 190 || filter_var($e, FILTER_VALIDATE_EMAIL) === false) {
                throw new ApiFehler('ungueltig', "Ungültige E-Mail-Adresse: {$e}");
            }
            $aus[$e] = true;
        }
        return array_keys($aus);
    }

    /** @return list<string> */
    private static function empfaengerAus(array $t): array
    {
        $l = json_decode((string)($t['sicherung_an'] ?? ''), true);
        return is_array($l) ? array_values(array_filter($l, 'is_string')) : [];
    }

    /** Wartezeit in Mikrosekunden (in Tests abschaltbar) */
    private function warten(int $mikros): void
    {
        if (empty($this->config['ohne_warten'])) {
            usleep($mikros);
        }
    }

    public function fehlversuch(string $schluessel): void
    {
        $this->db->ausfuehren('INSERT INTO gpt_versuche (schluessel, zeit) VALUES (?, ?)', [$schluessel, $this->jetzt()]);
    }

    public function versucheLoeschen(string $schluessel): void
    {
        $this->db->ausfuehren('DELETE FROM gpt_versuche WHERE schluessel = ?', [$schluessel]);
    }

    private function neuesToken(?int $kontoId, ?string $turnierId, string $rolle, string $name, ?string $bezug = null, bool $helfer = false): string
    {
        $token = (str_starts_with($rolle, 'station_') ? 'st-' : '') . bin2hex(random_bytes(32));
        $this->db->ausfuehren(
            'INSERT INTO gpt_sitzungen (token_hash, konto_id, turnier_id, rolle, name, ablauf, bezug, helfer) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [hash('sha256', $token), $kontoId, $turnierId, $rolle, $name, $this->jetzt() + self::SITZUNG_DAUER, $bezug, $helfer ? 1 : 0]
        );
        return $token;
    }

    /** @return array{konto_id:?int,turnier_id:?string,rolle:string,name:string,bezug:?string,helfer:bool}|null */
    public function sitzung(Anfrage $a): ?array
    {
        if ($a->token === null || !preg_match('/^[a-f0-9]{64}$/', $a->token)) {
            return null;
        }
        $s = $this->db->eine('SELECT * FROM gpt_sitzungen WHERE token_hash = ?', [hash('sha256', $a->token)]);
        if ($s === null || (int)$s['ablauf'] < $this->jetzt()) {
            return null;
        }
        if ($s['konto_id'] !== null) {
            $k = $this->db->eine('SELECT gesperrt, aktiv FROM gpt_konten WHERE id = ?', [(int)$s['konto_id']]);
            if ($k === null || (int)$k['gesperrt'] === 1) {
                throw new ApiFehler('gesperrt', 'Dieses Konto ist gesperrt.');
            }
            // Nutzung merken (höchstens stündlich): Grundlage für die Löschung inaktiver Konten
            if ((int)($k['aktiv'] ?? 0) < $this->jetzt() - 3600) {
                $this->db->ausfuehren('UPDATE gpt_konten SET aktiv = ?, erinnert = NULL WHERE id = ?', [$this->jetzt(), (int)$s['konto_id']]);
            }
        }
        return [
            'konto_id' => $s['konto_id'] === null ? null : (int)$s['konto_id'],
            'turnier_id' => $s['turnier_id'],
            'rolle' => (string)$s['rolle'],
            'name' => (string)$s['name'],
            'bezug' => $s['bezug'] === null ? null : (string)$s['bezug'],
            'helfer' => (int)($s['helfer'] ?? 0) === 1,
        ];
    }

    /**
     * Angemeldetes Konto. Ab 0.17 müssen die Nutzungsbedingungen (mit AVV) in der aktuellen Fassung
     * angenommen sein (Administrator ausgenommen); sonst Fehler „bedingungen“ – die App fragt dann nach.
     * @return array{konto_id:int,turnier_id:?string,rolle:string,name:string}
     */
    private function konto(Anfrage $a, bool $nurAdmin = false, bool $ohneBedingungen = false): array
    {
        $s = $this->sitzung($a);
        if ($s === null || $s['konto_id'] === null) {
            throw new ApiFehler('nicht_angemeldet', 'Bitte zuerst anmelden.');
        }
        if ($nurAdmin && $s['rolle'] !== 'admin') {
            throw new ApiFehler('keine_berechtigung', 'Nur für den Administrator.');
        }
        if (!$ohneBedingungen && !$this->bedingungenAngenommen((int)$s['konto_id'])) {
            throw new ApiFehler('bedingungen', 'Bitte zuerst den Nutzungsbedingungen (mit Vereinbarung zur Auftragsverarbeitung) zustimmen.');
        }
        return $s;
    }

    /** Für Sparten.php: angemeldetes Konto (mit angenommenen Bedingungen) */
    public function kontoSitzung(Anfrage $a, bool $nurAdmin = false): array
    {
        return $this->konto($a, $nurAdmin);
    }

    public function bedingungenAngenommen(int $konto): bool
    {
        $k = $this->db->eine('SELECT rolle, bedingungen FROM gpt_konten WHERE id = ?', [$konto]);
        return $k !== null && ($k['rolle'] === 'admin' || (string)($k['bedingungen'] ?? '') === self::BEDINGUNGEN_FASSUNG);
    }

    /** POST konto.bedingungen { zustimmung: true } – aktuelle Fassung annehmen (bestehende Konten beim nächsten Anmelden) */
    private function bedingungenAnnehmen(Anfrage $a): array
    {
        $s = $this->konto($a, false, true);
        if (($a->rumpf['zustimmung'] ?? false) !== true || ($a->rumpf['volljaehrig'] ?? false) !== true) {
            throw new ApiFehler('ungueltig', 'Bitte den Nutzungsbedingungen zustimmen und bestätigen, dass du mindestens 18 Jahre alt bist.');
        }
        $this->db->ausfuehren('UPDATE gpt_konten SET bedingungen = ? WHERE id = ?', [self::BEDINGUNGEN_FASSUNG, (int)$s['konto_id']]);
        // Spartenleitung: Zustimmung gilt auch als AVV der Sparte(n), für die sie noch fehlt
        foreach ($this->db->alle("SELECT sparte_id FROM gpt_mitglieder WHERE konto_id = ? AND rolle = 'spartenleitung'", [(int)$s['konto_id']]) as $m) {
            $this->db->ausfuehren('UPDATE gpt_sparten SET avv = ?, avv_konto = ? WHERE id = ? AND avv IS NULL', [$this->jetzt(), (int)$s['konto_id'], (int)$m['sparte_id']]);
        }
        return $this->kontoVoll((int)$s['konto_id']);
    }

    /** Konto mit Sparten, Ausschüssen und Stand der Bedingungen (Anmeldung, ich) */
    private function kontoVoll(int $kontoId): array
    {
        $k = $this->db->eine('SELECT * FROM gpt_konten WHERE id = ?', [$kontoId]);
        return self::kontoAusgabe($k) + $this->sparten->fuerKonto($kontoId)
            + ['bedingungen' => $k['rolle'] === 'admin' || (string)($k['bedingungen'] ?? '') === self::BEDINGUNGEN_FASSUNG];
    }

    /** Passwort des Kontos prüfen (gebremst) – für Löschungen */
    public function passwortPruefen(Anfrage $a, int $kontoId): void
    {
        $bremse = 'loeschen|' . $a->ip;
        $this->bremse($bremse);
        $k = $this->db->eine('SELECT passwort_hash FROM gpt_konten WHERE id = ?', [$kontoId]);
        if ($k === null || !password_verify((string)($a->rumpf['passwort'] ?? ''), (string)$k['passwort_hash'])) {
            $this->fehlversuch($bremse);
            throw new ApiFehler('falsche_zugangsdaten', 'Das Passwort ist falsch.');
        }
    }

    private function eingerichtet(): bool
    {
        return $this->db->eine("SELECT id FROM gpt_konten WHERE rolle = 'admin' LIMIT 1") !== null;
    }

    /** @param array<string,mixed> $z */
    private static function kontoAusgabe(array $z): array
    {
        $k = [
            'id' => (int)$z['id'],
            'name' => (string)$z['name'],
            'email' => (string)$z['email'],
            'rolle' => (string)$z['rolle'],
            'gesperrt' => (int)$z['gesperrt'] === 1,
            'angelegt' => self::iso((int)$z['angelegt']),
            'letzteAnmeldung' => self::iso($z['letzte_anmeldung'] === null ? null : (int)$z['letzte_anmeldung']),
            'zuletztAktiv' => self::iso(($z['aktiv'] ?? null) === null ? null : (int)$z['aktiv']),
        ];
        if (array_key_exists('turniere', $z)) {
            $k['turniere'] = (int)$z['turniere'];
        }
        return $k;
    }

    /** @param array<string,mixed> $z */
    private static function turnierAusgabe(array $z): array
    {
        return [
            'id' => (string)$z['id'],
            'name' => (string)$z['name'],
            'datum' => $z['datum'] === null ? null : (string)$z['datum'],
            'angelegt' => self::iso((int)$z['angelegt']),
            'veranstalter' => (string)($z['veranstalter'] ?? ''),
            'sparte' => ($z['sparte_id'] ?? null) === null ? null : (int)$z['sparte_id'],
            'zentrale' => ($z['zentrale'] ?? null) === null ? null : (string)$z['zentrale'],
            'zentraleId' => ($z['zentrale_id'] ?? null) === null ? null : (string)$z['zentrale_id'],
        ];
    }

    /**
     * Liegt das Turnier gerade auf einer Android-Zentrale, nimmt der Online-Server keine Änderungen an.
     * Geräte behalten ihre Einträge und senden sie nach der Rückgabe.
     */
    private static function nichtAufZentrale(array $t): void
    {
        if (($t['zentrale_id'] ?? null) !== null) {
            throw new ApiFehler('konflikt', 'Dieses Turnier läuft gerade auf der Zentrale „' . (string)$t['zentrale']
                . '“. Einträge bleiben auf diesem Gerät gespeichert und werden nach der Rückgabe übertragen.');
        }
    }

    /**
     * Turnier zur Kennung. Unbekannte Kennungen werden je Anschluss gezählt: Wer viele durchprobiert,
     * wird für eine Viertelstunde gebremst (Kennungen sind 8 Ziffern, Turniere sollen nicht auffindbar sein).
     */
    /** Turnierkennung aus einer Anfrage: Leerzeichen raus, Großbuchstaben (Kennungen sind ohne Groß/klein) */
    public static function turnierId(mixed $id): string
    {
        return is_string($id) ? strtoupper((string)preg_replace('/\s+/', '', $id)) : '';
    }

    public function turnierLaden(string $id): array
    {
        $id = self::turnierId($id);
        $t = preg_match(self::TURNIER_ID_MUSTER, $id)
            ? $this->db->eine(
                'SELECT t.*, v.name AS veranstalter FROM gpt_turniere t LEFT JOIN gpt_sparten sp ON sp.id = t.sparte_id
                 LEFT JOIN gpt_vereine v ON v.id = sp.verein_id WHERE t.id = ?',
                [$id]
            )
            : null;
        if ($t === null) {
            // Bekannte Turniere bleiben immer erreichbar (Hallen-WLAN teilt sich eine Adresse);
            // gebremst wird nur, wer unbekannte Kennungen durchprobiert.
            $schluessel = 'turnier-suche|' . $this->ip;
            if ($this->anzahlVersuche($schluessel, self::VERSUCHE_FENSTER) >= self::SUCHE_MAX) {
                throw new ApiFehler('zu_viele_versuche', 'Zu viele unbekannte Turnierkennungen. Bitte in 15 Minuten erneut versuchen.');
            }
            $this->fehlversuch($schluessel);
            throw new ApiFehler('nicht_gefunden', 'Turnier nicht gefunden.');
        }
        return $t;
    }

    /** Neue Turnierkennung: 8 Zeichen ohne Verwechsler (0/O, 1/I/L), mit Buchstaben und Ziffern, frei */
    private function neueTurnierId(): string
    {
        $n = strlen(self::KENNUNG_ZEICHEN);
        for ($versuch = 0; $versuch < 1000; $versuch++) {
            $id = '';
            for ($i = 0; $i < 8; $i++) {
                $id .= self::KENNUNG_ZEICHEN[random_int(0, $n - 1)];
            }
            if (preg_match('/[A-Z]/', $id) && preg_match('/[0-9]/', $id) && $this->kennungFrei($id)) {
                return $id;
            }
        }
        throw new ApiFehler('serverfehler', 'Es konnte keine Turnierkennung erzeugt werden.');
    }

    /** Kennung weder vergeben noch nach einer Löschung gesperrt */
    private function kennungFrei(string $id): bool
    {
        return $this->db->eine('SELECT id FROM gpt_turniere WHERE id = ?', [$id]) === null
            && $this->db->eine('SELECT id FROM gpt_kennungen_gesperrt WHERE id = ? AND bis >= ?', [$id, $this->jetzt()]) === null;
    }

    /** Wunschkennung prüfen (4–12 Zeichen A–Z, 0–9, Bindestrich, nicht am Rand) */
    private function wunschKennung(mixed $wunsch): string
    {
        $id = self::turnierId($wunsch);
        if (!preg_match(self::TURNIER_ID_MUSTER, $id) || str_contains($id, '--')) {
            throw new ApiFehler('ungueltig', 'Die Wunschkennung braucht 4 bis 12 Zeichen: Buchstaben A–Z, Ziffern und Bindestriche (nicht am Anfang oder Ende).');
        }
        if (!$this->kennungFrei($id)) {
            throw new ApiFehler('konflikt', 'Die Turnierkennung „' . $id . '“ ist schon vergeben. Bitte eine andere wählen.');
        }
        return $id;
    }

    /** Kennung für Leitung/Helfer, die der Server selbst vergibt (Bezug) */
    private static function neuerBezug(string $vorsilbe): string
    {
        return $vorsilbe . '-' . bin2hex(random_bytes(5));
    }

    /** Aufgaben aus der Datenbank (JSON-Liste) bzw. Anfrage; ungültige fallen weg, Reihenfolge fest */
    private static function aufgabenLesen(mixed $roh): array
    {
        if (is_string($roh)) {
            $roh = json_decode($roh, true);
        }
        if (!is_array($roh)) {
            return self::HELFER_STANDARD;
        }
        return array_values(array_filter(self::AUFGABEN, static fn(string $x): bool => in_array($x, $roh, true)));
    }

    /** Aufgaben einer Helfer-Sitzung – live aus der Kennung, damit Änderungen sofort gelten */
    private function aufgabenDerSitzung(array $s): array
    {
        if ($s['rolle'] !== 'helfer' || $s['turnier_id'] === null || $s['bezug'] === null) {
            return [];
        }
        $c = $this->db->eine("SELECT aufgaben FROM gpt_codes WHERE turnier_id = ? AND rolle = 'helfer' AND bezug = ?", [$s['turnier_id'], $s['bezug']]);
        return $c === null ? [] : self::aufgabenLesen($c['aufgaben']);
    }

    /* ---------------- Endpunkte ---------------- */

    private function info(): array
    {
        return [
            'app' => 'tt-turnier',
            'protokoll' => self::PROTOKOLL,
            'version' => self::VERSION,
            'eingerichtet' => $this->eingerichtet(),
            'zeit' => self::iso($this->jetzt()),
            'registrierung' => true,
            'mail' => $this->mailBereit(),
            'codes' => true,
            'kennungen' => true,
            'aufgaben' => true,
            'anmeldung' => true,
            'sparten' => true,
            'bedingungen' => self::BEDINGUNGEN_FASSUNG,
            // ab 0.18: Posteingang je Kennung, Rundmail, Ergebnis-Mail, Verteiler
            'nachrichten' => true,
        ];
    }

    private function setup(Anfrage $a): array
    {
        $schluessel = 'setup|' . $a->ip;
        $this->bremse($schluessel);
        if ($this->eingerichtet()) {
            throw new ApiFehler('konflikt', 'Der Server ist bereits eingerichtet.');
        }
        $soll = (string)($this->config['setup_code'] ?? '');
        if (strlen($soll) < 12) {
            throw new ApiFehler('nicht_eingerichtet', 'Auf dem Server ist kein Einrichtungscode (mind. 12 Zeichen) hinterlegt.');
        }
        $code = $a->rumpf['code'] ?? '';
        if (!is_string($code) || !hash_equals($soll, trim($code))) {
            $this->fehlversuch($schluessel);
            throw new ApiFehler('falsche_zugangsdaten', 'Der Einrichtungscode ist falsch.');
        }
        $name = $this->text($a, 'name', 2, 120);
        $email = $this->email($a);
        $pw = $this->passwortFeld($a);
        $this->db->ausfuehren(
            'INSERT INTO gpt_konten (name, email, passwort_hash, rolle, gesperrt, angelegt, aktiv) VALUES (?, ?, ?, ?, 0, ?, ?)',
            [$name, $email, password_hash($pw, PASSWORD_DEFAULT), 'admin', $this->jetzt(), $this->jetzt()]
        );
        // Eigene Sparte für den Betreiber (Tests, Vorführung); weitere legt er wie jedes Konto an
        $k = $this->db->eine('SELECT id FROM gpt_konten WHERE email = ?', [$email]);
        $this->sparten->neueSparte(is_string($a->rumpf['verein'] ?? null) && trim($a->rumpf['verein']) !== '' ? $this->text($a, 'verein', 2, 160) : $name, 'Tischtennis', (int)$k['id'], true);
        $this->versucheLoeschen($schluessel);
        return ['ok' => true];
    }

    private function login(Anfrage $a): array
    {
        if (!$this->eingerichtet()) {
            throw new ApiFehler('nicht_eingerichtet', 'Der Server ist noch nicht eingerichtet.');
        }
        $email = mb_strtolower(trim((string)($a->rumpf['email'] ?? '')));
        $pw = (string)($a->rumpf['passwort'] ?? '');
        $schluessel = 'login|' . $a->ip;
        $this->bremse($schluessel);
        $k = $this->db->eine('SELECT * FROM gpt_konten WHERE email = ?', [$email]);
        if ($k === null || !password_verify($pw, (string)$k['passwort_hash'])) {
            $this->fehlversuch($schluessel);
            throw new ApiFehler('falsche_zugangsdaten', 'E-Mail oder Passwort ist falsch.');
        }
        if ((int)$k['gesperrt'] === 1) {
            throw new ApiFehler('gesperrt', 'Dieses Konto ist gesperrt. Bitte an den Administrator wenden.');
        }
        $this->versucheLoeschen($schluessel);
        if (password_needs_rehash((string)$k['passwort_hash'], PASSWORD_DEFAULT)) {
            $this->db->ausfuehren('UPDATE gpt_konten SET passwort_hash = ? WHERE id = ?', [password_hash($pw, PASSWORD_DEFAULT), (int)$k['id']]);
        }
        return $this->anmeldungAusgeben((int)$k['id']);
    }

    /** Anmeldung abschließen: Zeitpunkte setzen, Token ausgeben. */
    private function anmeldungAusgeben(int $kontoId): array
    {
        $this->db->ausfuehren('UPDATE gpt_konten SET letzte_anmeldung = ?, aktiv = ?, erinnert = NULL WHERE id = ?', [$this->jetzt(), $this->jetzt(), $kontoId]);
        $k = $this->db->eine('SELECT * FROM gpt_konten WHERE id = ?', [$kontoId]);
        $token = $this->neuesToken($kontoId, null, (string)$k['rolle'], (string)$k['name']);
        return ['token' => $token, 'konto' => $this->kontoVoll($kontoId)];
    }

    private function logout(Anfrage $a): array
    {
        if ($a->token !== null) {
            $this->db->ausfuehren('DELETE FROM gpt_sitzungen WHERE token_hash = ?', [hash('sha256', $a->token)]);
        }
        return ['ok' => true];
    }

    private function ich(Anfrage $a): array
    {
        $s = $this->sitzung($a);
        if ($s === null) {
            throw new ApiFehler('nicht_angemeldet', 'Nicht angemeldet.');
        }
        $antwort = ['rolle' => $s['rolle'], 'name' => $s['name'], 'turnier' => $s['turnier_id']];
        if ($s['rolle'] === 'spieler' && $s['bezug'] !== null) {
            $antwort['spieler'] = $s['bezug'];
            if ($s['helfer']) {
                $antwort['helfer'] = true;
            }
        }
        if ($s['rolle'] === 'helfer') {
            $antwort['aufgaben'] = $this->aufgabenDerSitzung($s);
        }
        if ($s['konto_id'] !== null) {
            $antwort['konto'] = $this->kontoVoll((int)$s['konto_id']);
        }
        return $antwort;
    }

    private function passwortAendern(Anfrage $a): array
    {
        $s = $this->konto($a, false, true);
        $k = $this->db->eine('SELECT * FROM gpt_konten WHERE id = ?', [$s['konto_id']]);
        $alt = (string)($a->rumpf['alt'] ?? '');
        if ($k === null || !password_verify($alt, (string)$k['passwort_hash'])) {
            throw new ApiFehler('falsche_zugangsdaten', 'Das bisherige Passwort ist falsch.');
        }
        $neu = $this->passwortFeld($a, 'neu');
        $this->db->ausfuehren('UPDATE gpt_konten SET passwort_hash = ? WHERE id = ?', [password_hash($neu, PASSWORD_DEFAULT), $s['konto_id']]);
        // Alle anderen Sitzungen dieses Kontos beenden
        $this->db->ausfuehren('DELETE FROM gpt_sitzungen WHERE konto_id = ? AND token_hash <> ?', [$s['konto_id'], hash('sha256', (string)$a->token)]);
        return ['ok' => true];
    }

    private function konten(Anfrage $a): array
    {
        $this->konto($a, true);
        $zeilen = $this->db->alle(
            'SELECT k.*, (SELECT COUNT(*) FROM gpt_turniere t WHERE t.konto_id = k.id) AS turniere
             FROM gpt_konten k ORDER BY k.rolle, k.name'
        );
        return ['konten' => array_map([self::class, 'kontoAusgabe'], $zeilen)];
    }

    private function kontoAnlegen(Anfrage $a): array
    {
        $this->konto($a, true);
        $name = $this->text($a, 'name', 2, 120);
        $email = $this->email($a);
        $pw = $this->passwortFeld($a);
        try {
            $this->db->ausfuehren(
                'INSERT INTO gpt_konten (name, email, passwort_hash, rolle, gesperrt, angelegt, aktiv) VALUES (?, ?, ?, ?, 0, ?, ?)',
                [$name, $email, password_hash($pw, PASSWORD_DEFAULT), 'veranstalter', $this->jetzt(), $this->jetzt()]
            );
        } catch (\PDOException $e) {
            if (Datenbank::istEindeutigkeitsFehler($e)) {
                throw new ApiFehler('konflikt', 'Diese E-Mail-Adresse ist bereits vergeben.');
            }
            throw $e;
        }
        $k = $this->db->eine('SELECT * FROM gpt_konten WHERE email = ?', [$email]);
        // Eigene Sparte; Nutzungsbedingungen und AVV bestätigt die Person beim ersten Anmelden
        $this->sparten->neueSparte(is_string($a->rumpf['verein'] ?? null) && trim($a->rumpf['verein']) !== '' ? $this->text($a, 'verein', 2, 160) : $name, 'Tischtennis', (int)$k['id'], false);
        return ['konto' => self::kontoAusgabe($k)];
    }

    private function kontoSperren(Anfrage $a): array
    {
        $s = $this->konto($a, true);
        $id = $a->rumpf['id'] ?? null;
        $gesperrt = $a->rumpf['gesperrt'] ?? null;
        if (!is_int($id) || !is_bool($gesperrt)) {
            throw new ApiFehler('ungueltig', 'Felder „id“ und „gesperrt“ erforderlich.');
        }
        if ($id === $s['konto_id']) {
            throw new ApiFehler('ungueltig', 'Das eigene Konto kann nicht gesperrt werden.');
        }
        $k = $this->db->eine('SELECT * FROM gpt_konten WHERE id = ?', [$id]);
        if ($k === null) {
            throw new ApiFehler('nicht_gefunden', 'Konto nicht gefunden.');
        }
        $this->db->ausfuehren('UPDATE gpt_konten SET gesperrt = ? WHERE id = ?', [$gesperrt ? 1 : 0, $id]);
        if ($gesperrt) {
            $this->db->ausfuehren('DELETE FROM gpt_sitzungen WHERE konto_id = ?', [$id]);
        }
        $k['gesperrt'] = $gesperrt ? 1 : 0;
        return ['konto' => self::kontoAusgabe($k)];
    }

    /**
     * Darf dieses Konto Online-Anmeldungen anbieten? (Schutz davor, dass ein frisch angelegtes Konto die
     * Anmeldung als Mail-Schleuder nutzt.) Admin immer; sonst Freigabe durch den Admin oder Kontoalter.
     * @return array{erlaubt:bool,ab:?string}
     */
    public function anmeldungFreigabe(array $t): array
    {
        // ab 0.17 je Sparte: Alter der Sparte bzw. Freigabe durch den Administrator; Sparten des Admins immer
        $sp = $t['sparte_id'] === null ? null : $this->db->eine('SELECT angelegt, anmeldung_frei FROM gpt_sparten WHERE id = ?', [(int)$t['sparte_id']]);
        $k = $this->db->eine('SELECT rolle, gesperrt FROM gpt_konten WHERE id = ?', [(int)$t['konto_id']]);
        if ($sp === null || $k === null || (int)$k['gesperrt'] === 1) {
            return ['erlaubt' => false, 'ab' => null];
        }
        $adminSparte = $this->db->eine("SELECT k.id FROM gpt_mitglieder m JOIN gpt_konten k ON k.id = m.konto_id WHERE m.sparte_id = ? AND k.rolle = 'admin' LIMIT 1", [(int)$t['sparte_id']]) !== null;
        if ($adminSparte || ($sp['anmeldung_frei'] !== null && (int)$sp['anmeldung_frei'] === 1)) {
            return ['erlaubt' => true, 'ab' => null];
        }
        if ($sp['anmeldung_frei'] !== null) {
            return ['erlaubt' => false, 'ab' => null];
        }
        $ab = (int)$sp['angelegt'] + self::ANMELDUNG_NACH_TAGEN * self::TAG;
        return ['erlaubt' => $this->jetzt() >= $ab, 'ab' => self::iso($ab)];
    }

    private function turniere(Anfrage $a): array
    {
        $s = $this->konto($a);
        $sel = 'SELECT t.*, v.name AS veranstalter FROM gpt_turniere t LEFT JOIN gpt_sparten sp ON sp.id = t.sparte_id LEFT JOIN gpt_vereine v ON v.id = sp.verein_id';
        if ($s['rolle'] === 'admin' && ($a->query['alle'] ?? '') === '1') {
            $zeilen = $this->db->alle("$sel ORDER BY t.angelegt DESC");
        } else {
            // Turniere der Sparten mit Spartenleitung und die mit eigenem Konto-Zugang
            $zeilen = $this->db->alle(
                "$sel WHERE t.sparte_id IN (SELECT sparte_id FROM gpt_mitglieder WHERE konto_id = ? AND rolle = 'spartenleitung')
                 OR (t.id IN (SELECT turnier_id FROM gpt_turnier_zugaenge WHERE konto_id = ?)
                     AND t.sparte_id IN (SELECT sparte_id FROM gpt_mitglieder WHERE konto_id = ?))
                 ORDER BY t.angelegt DESC",
                [$s['konto_id'], $s['konto_id'], $s['konto_id']]
            );
        }
        return ['turniere' => array_map(fn(array $t): array => self::turnierAusgabe($t) + [
            'enddatum' => $this->turnierEnddatum($t['id'], (string)($t['datum'] ?? '')),
        ], $zeilen)];
    }

    /** Grenzen für neue Turniere (Admin ausgenommen): je Sparte höchstens TURNIERE_JE_KONTO, je Konto und Tag TURNIERE_JE_TAG */
    private function turnierGrenzenPruefen(array $s, int $sparte): void
    {
        if ($s['rolle'] === 'admin') {
            return;
        }
        $anzahl = (int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_turniere WHERE sparte_id = ?', [$sparte])['n'] ?? 0);
        if ($anzahl >= self::TURNIERE_JE_KONTO) {
            throw new ApiFehler('zu_gross', 'Die Sparte hat die Höchstzahl von ' . self::TURNIERE_JE_KONTO . ' Turnieren erreicht. Bitte alte Turniere löschen.');
        }
        if ($this->anzahlVersuche('turnier-anlegen|' . $s['konto_id'], self::TAG) >= self::TURNIERE_JE_TAG) {
            throw new ApiFehler('zu_viele_versuche', 'Heute wurden schon sehr viele Turniere angelegt. Bitte morgen weitermachen oder alte Testturniere verwenden.');
        }
    }

    /** Erst nach erfolgreichem Anlegen zählen (fehlerhafte Versuche verbrauchen nichts) */
    private function turnierGezaehlt(array $s): void
    {
        if ($s['rolle'] !== 'admin') {
            $this->fehlversuch('turnier-anlegen|' . $s['konto_id']);
        }
    }

    private function turnierAnlegen(Anfrage $a): array
    {
        $s = $this->konto($a);
        $sp = $this->sparten->sparteFuer($s, $a->rumpf['sparte'] ?? null, 'anlegen');
        $name = $this->text($a, 'name', 2, 160);
        $datum = $a->rumpf['datum'] ?? null;
        if ($datum !== null && (!is_string($datum) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $datum))) {
            throw new ApiFehler('ungueltig', 'Datum im Format JJJJ-MM-TT angeben.');
        }
        $frist = $a->rumpf['loeschenNach'] ?? 12;
        if (!is_int($frist) || !in_array($frist, self::LOESCHFRISTEN, true)) {
            throw new ApiFehler('ungueltig', 'Löschfrist: 12 oder 24 Monate.');
        }
        $this->turnierGrenzenPruefen($s, (int)$sp['id']);
        $konto = $this->db->eine('SELECT email FROM gpt_konten WHERE id = ?', [$s['konto_id']]);
        $empfaenger = array_key_exists('sicherungAn', $a->rumpf ?? [])
            ? $this->empfaengerFeld($a->rumpf['sicherungAn'])
            : [(string)($konto['email'] ?? '')];
        // Fremde Empfänger nur bei freigegebener Sparte (vor dem Anlegen prüfen, nichts halb anlegen)
        $fremd = array_diff(array_map('mb_strtolower', array_filter($empfaenger)), [mb_strtolower((string)($konto['email'] ?? ''))]);
        if ($fremd !== [] && !$this->anmeldungFreigabe(['sparte_id' => (int)$sp['id'], 'konto_id' => (int)$s['konto_id']])['erlaubt']) {
            throw new ApiFehler('keine_berechtigung', 'Neue Sparten können Sicherungen in den ersten ' . self::ANMELDUNG_NACH_TAGEN . ' Tagen nur an die eigene Adresse senden.');
        }
        $wunsch = $a->rumpf['kennung'] ?? null;
        $id = is_string($wunsch) && trim($wunsch) !== '' ? $this->wunschKennung($wunsch) : $this->neueTurnierId();
        try {
            $this->db->ausfuehren(
                'INSERT INTO gpt_turniere (id, konto_id, name, datum, leitung_hash, leitung_code, sicherung_an, sicherung_takt, angelegt, sparte_id, loeschen_nach)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$id, $s['konto_id'], $name, $datum, password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT), null,
                 json_encode(array_values(array_filter($empfaenger))), 30, $this->jetzt(), (int)$sp['id'], $frist]
            );
        } catch (\PDOException $e) {
            if (Datenbank::istEindeutigkeitsFehler($e)) {
                throw new ApiFehler('konflikt', 'Die Turnierkennung „' . $id . '“ ist schon vergeben. Bitte eine andere wählen.');
            }
            throw $e;
        }
        // Turnierleitung (nicht Spartenleitung): Zugang zum eigenen Turnier
        if (!$sp['_leitung']) {
            $this->db->ausfuehren('INSERT INTO gpt_turnier_zugaenge (turnier_id, konto_id, angelegt) VALUES (?, ?, ?)', [$id, (int)$s['konto_id'], $this->jetzt()]);
        }
        $this->turnierGezaehlt($s);
        $t = $this->turnierLaden($id);
        $this->empfaengerVormerken($t, array_values(array_filter($empfaenger)), $s);
        // Leitungs-PIN für die anlegende Person (weitere legt die Leitung unter „Zugänge“ an)
        $leitung = $this->codeAnlegen($t, 'leitung', self::neuerBezug('l'), $s['name'], null, (int)$s['konto_id']);
        $token = $this->neuesToken($s['konto_id'], $id, 'leitung', $s['name']);
        return ['turnier' => self::turnierAusgabe($t), 'token' => $token, 'leitung' => self::codeAusgabe($leitung)];
    }

    private function kennungsIdentitaet(array $c): string
    {
        $merkmale = json_encode([$c['turnier_id'], $c['rolle'], $c['bezug'], $c['code'], $c['angelegt']], JSON_THROW_ON_ERROR);
        return 'kennung:' . $c['rolle'] . ':' . $c['bezug'] . ':' . hash_hmac('sha256', $merkmale, $this->geheimnis());
    }

    /** Öffentlich. Mit Anmeldung steht in `rechte`, was diese Anmeldung im Turnier darf. */
    private function turnier(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->query['id'] ?? ''));
        $aus = self::turnierAusgabe($t);
        if ($a->token !== null) {
            $s = $this->sitzung($a);
            $aus['rechte'] = $s === null ? null : $this->rechte($s, $t);
            if ($s !== null && $aus['rechte'] !== null) {
                if ($s['konto_id'] !== null) {
                    $aus['identitaet'] = 'konto:' . $aus['rechte'] . ':' . $s['konto_id'];
                } else {
                    $c = $this->db->eine('SELECT c.* FROM gpt_codes c JOIN gpt_sitzungen s ON s.turnier_id = c.turnier_id
                        AND s.rolle = c.rolle AND s.bezug = c.bezug
                        WHERE s.token_hash = ? AND c.gesperrt = 0', [hash('sha256', $a->token)]);
                    if ($c !== null) $aus['identitaet'] = $this->kennungsIdentitaet($c);
                    else $aus['rechte'] = null;
                }
            }
            if ($aus['rechte'] === 'helfer') {
                $aus['aufgaben'] = $this->aufgabenDerSitzung($s);
            }
        }
        return ['turnier' => $aus];
    }

    /** Was darf eine Sitzung in diesem Turnier? */
    private function rechte(array $s, array $t): ?string
    {
        if ($this->leitungsRecht($s, $t)) {
            return 'leitung';
        }
        if ($s['turnier_id'] === $t['id'] && in_array($s['rolle'], ['helfer', 'spieler'], true)) {
            return (string)$s['rolle'];
        }
        return null;
    }

    /** Nur für die getrennte Stations-API; normale sitzung() akzeptiert dieses Token nie. */
    private function stationSitzung(Anfrage $a, bool $sperren = false): array
    {
        if ($a->token === null || !preg_match('/^st-[a-f0-9]{64}$/D', $a->token)) {
            throw new ApiFehler('nicht_angemeldet', 'Stationszugang fehlt.');
        }
        $sperre = $sperren && $this->db->treiber === 'mysql' ? ' FOR UPDATE' : '';
        $s = $this->db->eine('SELECT * FROM gpt_sitzungen WHERE token_hash = ?' . $sperre, [hash('sha256', $a->token)]);
        if ($s === null || (int)$s['ablauf'] < $this->jetzt() || !in_array($s['rolle'], ['station_spielfeld', 'station_pausenraum'], true)) {
            throw new ApiFehler('nicht_angemeldet', 'Stationszugang ist nicht mehr gültig.');
        }
        return $s;
    }

    private function stationStatus(Anfrage $a): array
    {
        $s = $this->stationSitzung($a);
        $t = $this->turnierLaden((string)$s['turnier_id']);
        return ['turnier' => $t['id'], 'modus' => substr($s['rolle'], 8),
            'maxPause' => $s['rolle'] === 'station_pausenraum' ? (int)$s['bezug'] : null];
    }

    private function turnierZugang(Anfrage $a, ?string $station = null): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $modus = $a->rumpf['modus'] ?? null;
        $maxPause = $a->rumpf['maxPause'] ?? null;
        if ($station === 'oeffnen') {
            if (!in_array($modus, ['spielfeld', 'pausenraum'], true)
                || ($modus === 'spielfeld' && $maxPause !== null)
                || ($modus === 'pausenraum' && (!is_int($maxPause) || $maxPause < 1 || $maxPause > 1440))) {
                throw new ApiFehler('ungueltig', 'Stationsmodus oder maximale Pause ungültig.');
            }
        }
        if ($station === 'beenden') {
            $s = $this->stationSitzung($a);
            if ($s['turnier_id'] !== $t['id']) throw new ApiFehler('keine_berechtigung', 'Diese Station gehört zu einem anderen Turnier.');
            $modus = substr($s['rolle'], 8);
        }
        // Zwei Bremsen, ohne richtige Kennungen auszusperren (im Hallen-WLAN teilen sich alle eine Adresse):
        // je Anschluss und Turnier wächst ab dem 5. Fehlversuch eine Wartezeit, ab 30 gibt es für falsche
        // Kennungen 429; je Turnier insgesamt sind nach 30 Fehlversuchen nur noch richtige PINs möglich.
        $schluessel = 'zugang|' . $t['id'] . '|' . $a->ip;
        $schluesselTurnier = 'zugang-turnier|' . $t['id'];
        $fehl = $this->anzahlVersuche($schluessel, self::VERSUCHE_FENSTER);
        if ($fehl >= self::ZUGANG_VERZOEGERN_AB) {
            $this->warten(min(2_000_000, 250_000 * ($fehl - self::ZUGANG_VERZOEGERN_AB + 1)));
        }
        $code = preg_replace('/\s+/', '', (string)($a->rumpf['code'] ?? ''));
        $c = null;
        $token = null;
        if (preg_match('/^[0-9]{4}$/', $code)) {
            $this->db->anfangen();
            try {
            …27663 tokens truncated…) > self::MAX_EREIGNISSE) {
            throw new ApiFehler('ungueltig', 'Feld „ereignisse“ muss eine Liste mit höchstens ' . self::MAX_EREIGNISSE . ' Einträgen sein.');
        }
        $angenommen = [];
        $this->db->anfangen();
        try {
            if ($this->db->treiber === 'mysql') {
                $this->db->eine('SELECT id FROM gpt_turniere WHERE id = ? FOR UPDATE', [$t['id']]);
            }
            foreach ($liste as $e) {
                $e = $e instanceof \stdClass ? get_object_vars($e) : $e;
                if (!is_array($e)) {
                    throw new ApiFehler('ungueltig', 'Ereignis muss ein Objekt sein.');
                }
                // Autor wie auf der Zentrale festgestellt (dort hat die Zentrale die Codes geprüft)
                $au = $e['autor'] ?? null;
                $au = $au instanceof \stdClass ? get_object_vars($au) : (is_array($au) ? $au : []);
                $rolle = in_array($au['rolle'] ?? null, ['leitung', 'helfer', 'spieler'], true) ? (string)$au['rolle'] : 'leitung';
                $name = is_string($au['name'] ?? null) && trim($au['name']) !== '' ? mb_substr(trim($au['name']), 0, 120) : 'Zentrale';
                $bezug = $rolle === 'spieler' && is_string($au['spieler'] ?? null) && preg_match('/^[A-Za-z0-9_-]{1,64}$/', $au['spieler'])
                    ? $au['spieler'] : null;
                $auf = $rolle === 'helfer' && is_array($au['aufgaben'] ?? null) ? self::aufgabenLesen($au['aufgaben']) : null;
                $seq = $this->einEreignis((string)$t['id'], $e, $rolle, $name, $bezug, $rolle === 'spieler' && ($au['helfer'] ?? false) === true, $auf);
                $angenommen[] = ['id' => (string)$e['id'], 'seq' => $seq];
            }
            $this->db->festschreiben();
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
        $hoechste = (int)($this->db->eine('SELECT MAX(seq) AS m FROM gpt_ereignisse WHERE turnier_id = ?', [$t['id']])['m'] ?? 0);
        return ['angenommen' => $angenommen, 'hoechsteSeq' => $hoechste];
    }

    private function zentraleFreigeben(Anfrage $a): array
    {
        $s = $this->konto($a);
        $zid = $this->zentraleIdFeld($a);
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->eigentuemerPruefen($s, $t);
        if ($t['zentrale_id'] !== null && $t['zentrale_id'] !== $zid) {
            throw new ApiFehler('konflikt', 'Das Turnier wurde inzwischen von „' . $t['zentrale'] . '“ übernommen.');
        }
        $r = $a->rumpf ?? [];
        $this->db->anfangen();
        try {
            if (array_key_exists('codes', $r)) {
                $liste = $r['codes'];
                if (!is_array($liste) || !array_is_list($liste) || count($liste) > self::MAX_CODES) {
                    throw new ApiFehler('ungueltig', 'Feld „codes“ muss eine Liste sein.');
                }
                $alt = [];
                foreach ($this->db->alle('SELECT * FROM gpt_codes WHERE turnier_id = ?', [$t['id']]) as $c) {
                    $alt[$c['rolle'] . '|' . $c['bezug']] = $c;
                }
                $neu = [];
                $vergeben = [];
                foreach ($liste as $c) {
                    $c = $c instanceof \stdClass ? get_object_vars($c) : $c;
                    $rolle = $c['rolle'] ?? null;
                    $bezug = $c['bezug'] ?? null;
                    $code = $c['code'] ?? null;
                    $name = is_string($c['name'] ?? null) ? mb_substr(trim($c['name']), 0, 160) : '';
                    if (!in_array($rolle, self::CODE_ROLLEN, true) || !is_string($bezug) || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $bezug)
                        || !is_string($code) || !self::codeGueltig($code) || $code === (string)$t['id'] || $name === '' || isset($vergeben[$code])) {
                        continue;
                    }
                    $vergeben[$code] = true;
                    $helfer = $rolle === 'spieler' && ($c['helfer'] ?? false) === true ? 1 : 0;
                    $auf = $rolle === 'helfer' && is_array($c['aufgaben'] ?? null) ? json_encode(self::aufgabenLesen($c['aufgaben'])) : null;
                    $neu[$rolle . '|' . $bezug] = [$rolle, $bezug, $name, $code, ($c['gesperrt'] ?? false) === true ? 1 : 0, $helfer, $auf];
                }
                foreach ($alt as $k => $c) {
                    if (!isset($neu[$k]) || $neu[$k][3] !== (string)$c['code'] || $neu[$k][4] === 1 || $neu[$k][5] !== (int)$c['helfer']) {
                        $this->codeSitzungenBeenden((string)$t['id'], (string)$c['rolle'], (string)$c['bezug']);
                    }
                }
                $this->db->ausfuehren('DELETE FROM gpt_codes WHERE turnier_id = ?', [$t['id']]);
                foreach ($neu as $k => [$rolle, $bezug, $name, $code, $gesperrt, $helfer, $auf]) {
                    // Konto, für das die Kennung angelegt wurde, bleibt erhalten (Sperre beim Entfernen des Kontos);
                    // online schon gesperrte Kennungen eines Kontos bleiben gesperrt
                    $kontoId = isset($alt[$k]) && $alt[$k]['konto_id'] !== null ? (int)$alt[$k]['konto_id'] : null;
                    if ($kontoId !== null && (int)$alt[$k]['gesperrt'] === 1) {
                        $gesperrt = 1;
                    }
                    $this->db->ausfuehren(
                        'INSERT INTO gpt_codes (turnier_id, rolle, bezug, name, code, gesperrt, angelegt, helfer, aufgaben, konto_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [$t['id'], $rolle, $bezug, $name, $code, $gesperrt, $this->jetzt(), $helfer, $auf, $kontoId]
                    );
                }
            }
            $ein = $r['einstellungen'] ?? null;
            $ein = $ein instanceof \stdClass ? get_object_vars($ein) : $ein;
            if (is_array($ein)) {
                if (array_key_exists('sicherungAn', $ein)) {
                    $liste = $this->erlaubteEmpfaenger($t, $this->empfaengerFeld($ein['sicherungAn']), self::empfaengerAus($t));
                    $this->db->ausfuehren('UPDATE gpt_turniere SET sicherung_an = ? WHERE id = ?', [json_encode($liste), $t['id']]);
                    $vormerken = $liste;
                }
                if (isset($ein['sicherungTakt']) && is_int($ein['sicherungTakt']) && in_array($ein['sicherungTakt'], self::SICHERUNG_TAKTE, true)) {
                    $this->db->ausfuehren('UPDATE gpt_turniere SET sicherung_takt = ? WHERE id = ?', [$ein['sicherungTakt'], $t['id']]);
                }
            }
            $ueb = $r['uebersicht'] ?? null;
            $ueb = $ueb instanceof \stdClass ? get_object_vars($ueb) : $ueb;
            if (is_array($ueb) && is_string($ueb['text'] ?? null) && mb_strlen($ueb['text']) <= self::MAX_UEBERSICHT) {
                $this->db->ausfuehren('UPDATE gpt_turniere SET uebersicht = ?, uebersicht_zeit = ? WHERE id = ?', [$ueb['text'], $this->jetzt(), $t['id']]);
            }
            $this->db->ausfuehren('UPDATE gpt_turniere SET zentrale = NULL, zentrale_id = NULL, zentrale_seit = NULL WHERE id = ?', [$t['id']]);
            $this->db->festschreiben();
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
        if (isset($vormerken)) {
            $this->empfaengerVormerken($t, $vormerken, $s);
        }
        return ['turnier' => self::turnierAusgabe($this->turnierLaden((string)$t['id']))];
    }

    /** Sicherungsmail für ein Turnier, das auf einer Zentrale läuft: die Zentrale liefert Datei und Übersicht. */
    private function sicherungVonZentrale(Anfrage $a): array
    {
        $s = $this->konto($a);
        if (!$this->mailBereit()) {
            throw new ApiFehler('nicht_eingerichtet', 'Auf dem Online-Server ist kein Mailversand eingerichtet.');
        }
        $this->begrenzen('sicherung-zentrale|' . $s['konto_id'], 40, 3600, 'Zu viele Sicherungen in kurzer Zeit. Bitte später erneut versuchen.');
        $tr = $a->rumpf['turnier'] ?? null;
        $tr = $tr instanceof \stdClass ? get_object_vars($tr) : $tr;
        if (is_array($tr)) {
            $tr['id'] = self::turnierId($tr['id'] ?? '');
        }
        if (!is_array($tr) || !is_string($tr['id'] ?? null) || !preg_match(self::TURNIER_ID_MUSTER, $tr['id'])
            || !is_string($tr['name'] ?? null) || trim($tr['name']) === '') {
            throw new ApiFehler('ungueltig', 'Angaben zum Turnier fehlen.');
        }
        $datum = $tr['datum'] ?? null;
        if ($datum !== null && (!is_string($datum) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $datum))) {
            $datum = null;
        }
        $empf = $this->empfaengerFeld($a->rumpf['empfaenger'] ?? null);
        if ($empf === []) {
            throw new ApiFehler('ungueltig', 'Keine Empfänger angegeben.');
        }
        $anlass = mb_substr(trim(is_string($a->rumpf['anlass'] ?? null) ? $a->rumpf['anlass'] : 'Zentrale'), 0, 120);
        $sich = $a->rumpf['sicherung'] ?? null;
        $sich = $sich instanceof \stdClass ? get_object_vars($sich) : $sich;
        if (!is_array($sich) || ($sich['format'] ?? '') !== 'tt-turnier-sicherung' || !is_array($sich['ereignisse'] ?? null)) {
            throw new ApiFehler('ungueltig', 'Die Sicherungsdatei fehlt oder ist ungültig.');
        }
        $sich['ereignisse'] = self::ohneKontaktdaten($sich['ereignisse']);
        $sich['ohneKontaktdaten'] = true;
        $json = json_encode($sich, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        if ($json === false || strlen($json) > self::MAX_SICHERUNG_BYTES) {
            throw new ApiFehler('ungueltig', 'Die Sicherungsdatei ist zu groß.');
        }
        $ueb = $a->rumpf['uebersicht'] ?? null;
        $ueb = $ueb instanceof \stdClass ? get_object_vars($ueb) : $ueb;
        $uebersicht = null;
        if (is_array($ueb) && is_string($ueb['text'] ?? null) && mb_strlen($ueb['text']) <= self::MAX_UEBERSICHT) {
            $zeit = is_string($ueb['zeit'] ?? null) ? strtotime($ueb['zeit']) : false;
            $uebersicht = ['text' => $ueb['text'], 'zeit' => $zeit === false ? $this->jetzt() : $zeit];
        }
        $konto = $this->db->eine('SELECT name, email FROM gpt_konten WHERE id = ?', [$s['konto_id']]);
        $erste = $this->db->eine('SELECT sparte_id FROM gpt_mitglieder WHERE konto_id = ? ORDER BY sparte_id LIMIT 1', [$s['konto_id']]);
        $pseudo = ['id' => $tr['id'], 'name' => mb_substr(trim($tr['name']), 0, 160), 'konto_id' => (int)$s['konto_id'], 'sparte_id' => $erste === null ? null : (int)$erste['sparte_id']];
        // Noch nicht freigegebene Sparten (jünger als 7 Tage): Sicherung nur an die eigene Adresse (gegen Mail-Missbrauch)
        if (!$this->anmeldungFreigabe($pseudo)['erlaubt'] && array_diff($empf, [(string)($konto['email'] ?? '')]) !== []) {
            throw new ApiFehler('keine_berechtigung', 'Neue Sparten können Sicherungen in den ersten ' . self::ANMELDUNG_NACH_TAGEN . ' Tagen nur an die eigene E-Mail-Adresse senden. Der Administrator kann die Sparte früher freischalten.');
        }
        // Gibt es die Kennung online, darf nur deren Leitung (per Konto) senden – sonst ließe sich unter fremdem
        // Turniernamen an dort bestätigte Adressen schreiben
        $online = $this->db->eine('SELECT * FROM gpt_turniere WHERE id = ?', [$tr['id']]);
        if ($online !== null && !$this->sparten->kontoLeitet($s, $online)) {
            throw new ApiFehler('keine_berechtigung', 'Zu dieser Turnierkennung gibt es online ein Turnier einer anderen Turnierleitung.');
        }
        // Ab 0.17: fremde Adressen erst nach Bestätigung; Bestätigungen der Zentrale gelten je Konto und Kennung
        $eigene = [mb_strtolower((string)($konto['email'] ?? ''))];
        $sid = 'Z' . strtoupper(substr(hash('sha256', 'z|' . $s['konto_id'] . '|' . $tr['id']), 0, 11));
        $this->empfaengerVormerken($pseudo, $empf, $s, $eigene, $sid);
        $empf = array_values(array_filter($empf, fn(string $e): bool => in_array(mb_strtolower($e), $eigene, true)
            || $this->db->eine('SELECT email FROM gpt_sicherung_empfaenger WHERE turnier_id = ? AND email = ? AND bestaetigt IS NOT NULL', [$sid, $e]) !== null));
        if ($empf === []) {
            return ['ok' => true, 'gesendetAn' => [], 'zeit' => self::iso($this->jetzt()), 'unbestaetigt' => true];
        }
        if ($this->anzahlVersuche('sicherung-mail|k' . $s['konto_id'], self::TAG) >= self::SICHERUNGEN_JE_TAG) {
            throw new ApiFehler('zu_viele_versuche', 'Heute wurden schon sehr viele Sicherungen gesendet. Bitte die Sicherungsdatei herunterladen.');
        }
        $ok = $this->sicherungMailen(
            ['id' => $tr['id'], 'konto_id' => $s['konto_id'], 'name' => mb_substr(trim($tr['name']), 0, 160), 'datum' => $datum, 'veranstalter' => (string)($konto['name'] ?? '')],
            $empf, $anlass, $uebersicht, $sich['ereignisse'], (string)$json, true
        );
        if (!$ok) {
            throw new ApiFehler('serverfehler', 'Die Sicherung konnte nicht gesendet werden.');
        }
        return ['ok' => true, 'gesendetAn' => $empf, 'zeit' => self::iso($this->jetzt())];
    }

    /* ---------------- Spieler- und Helfer-Codes ---------------- */

    private static function autorAusgabe(array $z): array
    {
        $a = ['rolle' => (string)$z['autor_rolle'], 'name' => (string)$z['autor_name']];
        if ($z['autor_rolle'] === 'spieler' && ($z['autor_bezug'] ?? null) !== null) {
            $a['spieler'] = (string)$z['autor_bezug'];
            if ((int)($z['autor_helfer'] ?? 0) === 1) {
                $a['helfer'] = true;
            }
        }
        if ($z['autor_rolle'] === 'helfer' && ($z['autor_aufgaben'] ?? null) !== null) {
            $a['aufgaben'] = self::aufgabenLesen($z['autor_aufgaben']);
        }
        return $a;
    }

    private static function codeAusgabe(array $z): array
    {
        $aus = [
            'rolle' => (string)$z['rolle'],
            'bezug' => (string)$z['bezug'],
            'name' => (string)$z['name'],
            'code' => (string)$z['code'],
            'gesperrt' => (int)$z['gesperrt'] === 1,
        ];
        if ($z['rolle'] === 'spieler') {
            $aus['helfer'] = (int)($z['helfer'] ?? 0) === 1;
        }
        if ($z['rolle'] === 'helfer') {
            $aus['aufgaben'] = self::aufgabenLesen($z['aufgaben'] ?? null);
        }
        return $aus;
    }

    /** Zufällige gültige PIN (vier Ziffern), im Turnier noch nicht vergeben */
    private function freierCode(array $t): string
    {
        for ($i = 0; $i < 1000; $i++) {
            $code = str_pad((string)random_int(0, 9999), 4, '0', STR_PAD_LEFT);
            if (!self::codeGueltig($code) || $code === (string)$t['id']) {
                continue;
            }
            if ($this->db->eine('SELECT bezug FROM gpt_codes WHERE turnier_id = ? AND code = ?', [$t['id'], $code]) === null) {
                return $code;
            }
        }
        throw new ApiFehler('serverfehler', 'Es konnte keine freie PIN erzeugt werden.');
    }

    /** @return array{0:string,1:string} Rolle und Bezug aus der Anfrage */
    private function codeZiel(Anfrage $a): array
    {
        $rolle = $a->rumpf['rolle'] ?? null;
        $bezug = $a->rumpf['bezug'] ?? null;
        if (!in_array($rolle, self::CODE_ROLLEN, true) || !is_string($bezug) || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $bezug)) {
            throw new ApiFehler('ungueltig', 'Rolle oder Bezug ungültig.');
        }
        return [$rolle, $bezug];
    }

    /** Reihenfolge: Leitung, Helfer, Spieler – je Rolle nach Name */
    private function codesListe(string $turnierId): array
    {
        $zeilen = $this->db->alle(
            "SELECT * FROM gpt_codes WHERE turnier_id = ? ORDER BY CASE rolle WHEN 'leitung' THEN 0 WHEN 'helfer' THEN 1 ELSE 2 END, name",
            [$turnierId]
        );
        return ['codes' => array_map([self::class, 'codeAusgabe'], $zeilen)];
    }

    /** Eine Kennung anlegen (Zeile aus der Datenbank zurück) */
    private function codeAnlegen(array $t, string $rolle, string $bezug, string $name, ?array $aufgaben = null, ?int $kontoId = null): array
    {
        $anzahl = (int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_codes WHERE turnier_id = ?', [$t['id']])['n'] ?? 0);
        if ($anzahl >= self::MAX_CODES) {
            throw new ApiFehler('ungueltig', 'Höchstens ' . self::MAX_CODES . ' PINs je Turnier.');
        }
        $this->db->ausfuehren(
            'INSERT INTO gpt_codes (turnier_id, rolle, bezug, name, code, gesperrt, angelegt, helfer, aufgaben, konto_id) VALUES (?, ?, ?, ?, ?, 0, ?, 0, ?, ?)',
            [$t['id'], $rolle, $bezug, $name, $this->freierCode($t), $this->jetzt(),
             $rolle === 'helfer' && $aufgaben !== null ? json_encode(self::aufgabenLesen($aufgaben)) : null, $kontoId]
        );
        return $this->codeLaden($t, $rolle, $bezug);
    }

    /** Mindestens eine Leitungskennung muss nutzbar bleiben, sonst sperrt sich die Leitung aus */
    private function letzteLeitungPruefen(array $t, string $rolle, string $bezug): void
    {
        if ($rolle !== 'leitung') {
            return;
        }
        $n = (int)($this->db->eine(
            "SELECT COUNT(*) AS n FROM gpt_codes WHERE turnier_id = ? AND rolle = 'leitung' AND gesperrt = 0 AND bezug <> ?",
            [$t['id'], $bezug]
        )['n'] ?? 0);
        if ($n === 0) {
            throw new ApiFehler('konflikt', 'Das ist die letzte gültige Leitungs-PIN. Bitte zuerst eine weitere anlegen.');
        }
    }

    private function codes(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->query['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        return $this->codesListe((string)$t['id']);
    }

    private function codesAnlegen(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        self::nichtAufZentrale($t);
        $liste = $a->rumpf['eintraege'] ?? null;
        if (!is_array($liste) || !array_is_list($liste) || count($liste) > self::MAX_CODES) {
            throw new ApiFehler('ungueltig', 'Feld „eintraege“ muss eine Liste sein.');
        }
        $this->db->anfangen();
        try {
            foreach ($liste as $e) {
                $e = $e instanceof \stdClass ? get_object_vars($e) : $e;
                $rolle = $e['rolle'] ?? null;
                $bezug = $e['bezug'] ?? null;
                $name = is_string($e['name'] ?? null) ? mb_substr(trim($e['name']), 0, 160) : '';
                if (!in_array($rolle, self::CODE_ROLLEN, true) || !is_string($bezug) || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $bezug) || $name === '') {
                    throw new ApiFehler('ungueltig', 'Ungültiger Eintrag für eine PIN.');
                }
                $alt = $this->db->eine('SELECT name FROM gpt_codes WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$t['id'], $rolle, $bezug]);
                if ($alt !== null) {
                    if ($alt['name'] !== $name) {
                        $this->db->ausfuehren('UPDATE gpt_codes SET name = ? WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$name, $t['id'], $rolle, $bezug]);
                        $this->db->ausfuehren('UPDATE gpt_sitzungen SET name = ? WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$name, $t['id'], $rolle, $bezug]);
                    }
                    continue;
                }
                $auf = $e['aufgaben'] ?? null;
                if ($auf !== null && (!is_array($auf) || !array_is_list($auf) || self::aufgabenLesen($auf) === [])) {
                    throw new ApiFehler('ungueltig', 'Bitte mindestens eine Aufgabe wählen.');
                }
                // Kennungen für andere Personen hängen an keinem Konto: sie bleiben gültig, wenn die anlegende Person
                // die Sparte verlässt (nur die eigene Kennung aus turnier.anlegen wird dann gesperrt)
                $this->codeAnlegen($t, $rolle, $bezug, $name, $auf);
            }
            $this->db->festschreiben();
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
        return $this->codesListe((string)$t['id']);
    }

    /** Anmeldungen mit dem bisherigen Code beenden */
    /**
     * Leitungskennungen, die beim Anlegen für ein Konto erzeugt wurden, sperren und ihre Sitzungen beenden –
     * wenn das Konto die Sparte verlässt, den Turnierzugang verliert oder gelöscht wird (sonst bliebe die Leitung).
     * @param list<string>|null $turniere null = alle Turniere
     */
    public function kontoKennungenSperren(int $kontoId, ?array $turniere): void
    {
        foreach ($this->db->alle("SELECT turnier_id, bezug FROM gpt_codes WHERE konto_id = ? AND rolle = 'leitung' AND gesperrt = 0", [$kontoId]) as $c) {
            if ($turniere !== null && !in_array((string)$c['turnier_id'], $turniere, true)) {
                continue;
            }
            $this->db->ausfuehren("UPDATE gpt_codes SET gesperrt = 1 WHERE turnier_id = ? AND rolle = 'leitung' AND bezug = ?", [$c['turnier_id'], $c['bezug']]);
            $this->codeSitzungenBeenden((string)$c['turnier_id'], 'leitung', (string)$c['bezug']);
        }
    }

    private function codeSitzungenBeenden(string $turnierId, string $rolle, string $bezug): void
    {
        $this->db->ausfuehren('DELETE FROM gpt_sitzungen WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$turnierId, $rolle, $bezug]);
    }

    private function codeLaden(array $t, string $rolle, string $bezug): array
    {
        $c = $this->db->eine('SELECT * FROM gpt_codes WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$t['id'], $rolle, $bezug]);
        if ($c === null) {
            throw new ApiFehler('nicht_gefunden', 'PIN nicht gefunden.');
        }
        return $c;
    }

    private function codeNeu(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        self::nichtAufZentrale($t);
        [$rolle, $bezug] = $this->codeZiel($a);
        $this->codeLaden($t, $rolle, $bezug);
        $this->db->anfangen();
        try {
            $this->db->ausfuehren('UPDATE gpt_codes SET code = ?, gesperrt = 0 WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$this->freierCode($t), $t['id'], $rolle, $bezug]);
            $this->codeSitzungenBeenden((string)$t['id'], $rolle, $bezug);
            $this->db->festschreiben();
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
        return ['code' => self::codeAusgabe($this->codeLaden($t, $rolle, $bezug))];
    }

    private function codeSperren(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        self::nichtAufZentrale($t);
        [$rolle, $bezug] = $this->codeZiel($a);
        $this->codeLaden($t, $rolle, $bezug);
        $gesperrt = ($a->rumpf['gesperrt'] ?? false) === true;
        if ($gesperrt) {
            $this->letzteLeitungPruefen($t, $rolle, $bezug);
        }
        $this->db->anfangen();
        try {
            $this->db->ausfuehren('UPDATE gpt_codes SET gesperrt = ? WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$gesperrt ? 1 : 0, $t['id'], $rolle, $bezug]);
            if ($gesperrt) {
                $this->codeSitzungenBeenden((string)$t['id'], $rolle, $bezug);
            }
            $this->db->festschreiben();
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
        return ['code' => self::codeAusgabe($this->codeLaden($t, $rolle, $bezug))];
    }

    private function codeEntfernen(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        self::nichtAufZentrale($t);
        [$rolle, $bezug] = $this->codeZiel($a);
        $this->letzteLeitungPruefen($t, $rolle, $bezug);
        $this->db->anfangen();
        try {
            $this->db->ausfuehren('DELETE FROM gpt_codes WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$t['id'], $rolle, $bezug]);
            $this->codeSitzungenBeenden((string)$t['id'], $rolle, $bezug);
            $this->db->festschreiben();
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
        $this->nachrichten->kennungEntfernt((string)$t['id'], $rolle, $bezug);
        return ['ok' => true];
    }

    /** Zugangsmails (ab 0.23) je Turnier, Sparte und Adresse und Tag */
    private const ZUGANG_MAILS_JE_TURNIER = 300;
    private const ZUGANG_MAILS_JE_SPARTE = 400;
    private const ZUGANG_MAILS_JE_SERVER = 3000;
    private const ZUGANG_MAILS_JE_KENNUNG = 3;
    private const ZUGANG_MAILS_JE_ADRESSE = 5;
    /** Einfache Adressen ohne Anführungszeichen, Kommas, Leerraum (Prüfung 0.23: keine Mehrfachempfänger über MTAs) */
    private const EINFACHE_ADRESSE = '/^[A-Za-z0-9.!#$%&\'*+\/=?^_`{|}~-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/D';

    /**
     * POST code.mail { turnier, rolle, bezug, email } (ab 0.23, nur Turnierleitung): schickt Link und Kennung einer
     * Person per Mail. Die Adresse wird nur für diesen Versand benutzt und nirgends gespeichert – auch nicht in der
     * Mail-Warteschlange (scheitert der Versand, kommt ein Fehler zurück) und nicht im Server-Protokoll. Nur für
     * freigegebene Sparten (wie Online-Anmeldung und Rundmail), gegen Missbrauch als Mail-Schleuder gedrosselt.
     */
    private function codeMail(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        self::nichtAufZentrale($t);
        [$rolle, $bezug] = $this->codeZiel($a);
        $c = $this->codeLaden($t, $rolle, $bezug);
        if ((int)$c['gesperrt'] === 1) {
            throw new ApiFehler('konflikt', 'Diese PIN ist gesperrt. Bitte erst entsperren oder neu ausgeben.');
        }
        $roh = $a->rumpf['email'] ?? null;
        $an = is_string($roh) ? trim($roh) : '';
        if ($an === '' || strlen($an) > 254 || !preg_match(self::EINFACHE_ADRESSE, $an) || filter_var($an, FILTER_VALIDATE_EMAIL) === false) {
            throw new ApiFehler('ungueltig', 'Bitte eine gültige E-Mail-Adresse eingeben.');
        }
        if (!$this->mailBereit()) {
            throw new ApiFehler('nicht_eingerichtet', 'Auf diesem Server ist der Mailversand nicht eingerichtet.');
        }
        if (!$this->anmeldungFreigabe($t)['erlaubt']) {
            throw new ApiFehler('keine_berechtigung', 'Zugänge per Mail sind erst möglich, wenn eure Sparte freigegeben ist (neue Sparten nach 7 Tagen oder durch den Administrator). Bis dahin bitte QR-Code oder Druckbogen nutzen.');
        }
        $einzeilig = static fn(string $x): string => trim((string)preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $x));
        $name = $einzeilig((string)$c['name']);
        $tname = $einzeilig((string)$t['name']);
        // Keine Links im frei gewählten Namen bzw. Turniernamen (sonst taugte die Mail für Phishing mit unserem Absender)
        $link = '~(://|www\.|https?:|@|\b[a-z0-9-]+\.(?:de|com|net|org|info|io|ru|cn|xyz|top|link|app)\b)~iu';
        if (preg_match($link, $name) || preg_match($link, $tname)) {
            throw new ApiFehler('ungueltig', 'Name oder Turniername sieht wie ein Link oder eine Adresse aus – so verschickt die App keine Mail.');
        }
        // Gleiche Adresse auch mit „+Zusatz“ und anderer Schreibweise zählt gemeinsam
        [$lokal, $domain] = explode('@', strtolower($an), 2);
        $adressSchluessel = $this->logKennung(explode('+', $lokal, 2)[0] . '@' . $domain);
        $grenze = 'Heute wurden schon viele Zugänge verschickt. Bitte morgen wieder oder den QR-Code/Druckbogen nutzen.';
        $this->begrenzen('zugang-mail|' . $t['id'], self::ZUGANG_MAILS_JE_TURNIER, self::TAG, $grenze);
        $this->begrenzen('zugang-mail-sparte|' . (int)$t['sparte_id'], self::ZUGANG_MAILS_JE_SPARTE, self::TAG, $grenze);
        $this->begrenzen('zugang-mail-server', self::ZUGANG_MAILS_JE_SERVER, self::TAG, $grenze);
        $this->begrenzen('zugang-mail-code|' . $t['id'] . '|' . $rolle . '|' . $bezug, self::ZUGANG_MAILS_JE_KENNUNG, self::TAG, 'Dieser Zugang wurde heute schon mehrmals verschickt. Bitte morgen wieder oder den QR-Code nutzen.');
        $this->begrenzen('zugang-mail-an|' . $adressSchluessel, self::ZUGANG_MAILS_JE_ADRESSE, self::TAG, $grenze);
        $code = (string)$c['code'];
        $codeText = strlen($code) === 8 ? substr($code, 0, 4) . ' ' . substr($code, 4) : $code;
        $tid = (string)$t['id'];
        $tidText = strlen($tid) === 8 ? substr($tid, 0, 4) . ' ' . substr($tid, 4) : $tid;
        $rollenText = match (true) {
            $rolle === 'leitung' => 'Turnierleitung',
            $rolle === 'helfer' => 'Helfer',
            (int)$c['helfer'] === 1 => 'Spieler mit Helfer-Recht',
            default => 'Spieler',
        };
        $datum = $t['datum'] !== null ? ' am ' . gmdate('d.m.Y', (int)strtotime((string)$t['datum'] . 'T12:00:00Z')) : '';
        $text = "Hallo,\n\nfür „{$name}“ ist ein persönlicher Zugang zum Turnier „{$tname}“{$datum} eingerichtet ({$rollenText}).\n\n"
            . "Direkt öffnen: " . $this->appUrl() . "#/c/{$tid}/{$code}\n\n"
            . "Oder in der App „Turnier beitreten“ wählen und eingeben:\nTurnierkennung: {$tidText}\nPersönliche PIN: {$codeText}\n\n"
            . "Bitte gib Link und PIN nicht weiter – wer sie hat, kann unter diesem Namen eintragen. "
            . "Diese Mail-Adresse hat die App nur für den Versand benutzt und nicht gespeichert. "
            . "Datenschutzhinweis: " . $this->appUrl() . "#/datenschutz";
        $antwort = $this->nachrichten->antwortAdresse($a, $t);
        $ok = $this->mailer->senden(new Mail($an, mb_substr("Dein Zugang: {$tname}", 0, 200), $text . $this->mailFuss($antwort !== null), $antwort));
        if (!$ok) {
            error_log('tt-turnier: Zugangsmail konnte nicht gesendet werden (Turnier ' . $tid . ')');
            throw new ApiFehler('serverfehler', 'Die Mail konnte gerade nicht gesendet werden. Bitte später noch einmal versuchen.');
        }
        return ['ok' => true];
    }

    /** Spielerkennung zusätzlich Helfer-Recht geben oder nehmen. Laufende Anmeldungen enden (neu anmelden). */
    private function codeHelfer(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        self::nichtAufZentrale($t);
        $bezug = $a->rumpf['bezug'] ?? null;
        if (!is_string($bezug) || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $bezug)) {
            throw new ApiFehler('ungueltig', 'Bezug ungültig.');
        }
        $this->codeLaden($t, 'spieler', $bezug);
        $helfer = ($a->rumpf['helfer'] ?? false) === true;
        $this->db->ausfuehren('UPDATE gpt_codes SET helfer = ? WHERE turnier_id = ? AND rolle = ? AND bezug = ?', [$helfer ? 1 : 0, $t['id'], 'spieler', $bezug]);
        $this->codeSitzungenBeenden((string)$t['id'], 'spieler', $bezug);
        return ['code' => self::codeAusgabe($this->codeLaden($t, 'spieler', $bezug))];
    }

    /** Aufgaben einer Helferkennung ändern – gilt ab dem nächsten Eintrag (ohne neue Anmeldung) */
    private function codeAufgaben(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        self::nichtAufZentrale($t);
        $bezug = $a->rumpf['bezug'] ?? null;
        if (!is_string($bezug) || !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $bezug)) {
            throw new ApiFehler('ungueltig', 'Bezug ungültig.');
        }
        $this->codeLaden($t, 'helfer', $bezug);
        $roh = $a->rumpf['aufgaben'] ?? null;
        $aufgaben = is_array($roh) && array_is_list($roh) ? self::aufgabenLesen($roh) : [];
        if ($aufgaben === []) {
            throw new ApiFehler('ungueltig', 'Bitte mindestens eine Aufgabe wählen.');
        }
        $this->db->ausfuehren("UPDATE gpt_codes SET aufgaben = ? WHERE turnier_id = ? AND rolle = 'helfer' AND bezug = ?", [json_encode($aufgaben), $t['id'], $bezug]);
        return ['code' => self::codeAusgabe($this->codeLaden($t, 'helfer', $bezug))];
    }

    /* ---------------- Einstellungen des Kontos ---------------- */

    /** Ab 0.17 je Sparte (Parameter „sparte“; ohne: erste Sparte des Kontos) */
    private function kontoEinstellungen(Anfrage $a): array
    {
        $s = $this->konto($a);
        $sp = $this->sparten->sparteFuer($s, $a->query['sparte'] ?? ($a->rumpf['sparte'] ?? null));
        $k = $this->db->eine('SELECT daten FROM gpt_sparten WHERE id = ?', [(int)$sp['id']]);
        $d = json_decode((string)($k['daten'] ?? ''), true);
        $klassen = is_array($d) && is_array($d['klassen'] ?? null) ? array_values(array_filter($d['klassen'], 'is_string')) : [];
        $kasse = is_array($d) && is_array($d['kasse'] ?? null) ? $d['kasse'] : null;
        $skala = is_array($d) && is_array($d['skala'] ?? null) ? $d['skala'] : null;
        $aus = ['klassen' => $klassen, 'kasse' => $kasse, 'skala' => $skala];
        if (self::persoenlicheVorgaben($a)) {
            $p = $this->persoenlicheTurnierVorgaben((int)$s['konto_id']);
            if (is_array($p['klassen'] ?? null)) $aus['klassen'] = array_values(array_filter($p['klassen'], 'is_string'));
            if (array_key_exists('skala', $p)) $aus['skala'] = is_array($p['skala']) ? $p['skala'] : null;
            $aus['vereinsvorgaben'] = array_values($p['vereinsvorgaben'] ?? []);
        }
        return $aus;
    }

    private function persoenlicheTurnierVorgaben(int $kontoId): array
    {
        $konto = $this->db->eine('SELECT daten FROM gpt_konten WHERE id = ?', [$kontoId]);
        $daten = json_decode((string)($konto['daten'] ?? ''), true);
        return is_array($daten['turnierVorgaben'] ?? null) ? $daten['turnierVorgaben'] : [];
    }

    public function skalaDesTurniers(array $t): ?array
    {
        $p = $this->persoenlicheTurnierVorgaben((int)$t['konto_id']);
        if (array_key_exists('skala', $p)) return is_array($p['skala']) ? $p['skala'] : null;
        return $this->skalaDerSparte($t['sparte_id'] === null ? null : (int)$t['sparte_id']);
    }

    private static function vereinsvorgabeLesen(mixed $roh): array
    {
        $roh = $roh instanceof \stdClass ? get_object_vars($roh) : (is_array($roh) ? $roh : []);
        $verein = is_string($roh['verein'] ?? null) ? mb_substr(trim($roh['verein']), 0, 120) : '';
        $kurz = is_string($roh['kurz'] ?? null) ? mb_strtoupper(trim($roh['kurz'])) : '';
        $farbe = is_string($roh['farbe'] ?? null) ? strtolower($roh['farbe']) : '';
        if ($verein === '' || !preg_match('/^[\p{L}\p{N}]{1,5}$/uD', $kurz)
            || !in_array($farbe, ['#1d4ed8', '#6d28d9', '#0f766e', '#be185d', '#92400e', '#334155', '#0e7490', '#a21caf'], true)) {
            throw new ApiFehler('ungueltig', 'Ungültige Vereinsvorgabe.');
        }
        return ['verein' => $verein, 'kurz' => $kurz, 'farbe' => $farbe];
    }

    private static function persoenlicheVorgaben(Anfrage $a): bool
    {
        return ($a->query['persoenlich'] ?? null) === '1' || ($a->rumpf['persoenlich'] ?? null) === true;
    }

    /** Wertungsskala einer Sparte (ab 0.23; null = Standard), z. B. für die Einstufung in der Online-Anmeldung */
    public function skalaDerSparte(?int $sparte): ?array
    {
        if ($sparte === null) {
            return null;
        }
        $k = $this->db->eine('SELECT daten FROM gpt_sparten WHERE id = ?', [$sparte]);
        $d = json_decode((string)($k['daten'] ?? ''), true);
        return is_array($d) && is_array($d['skala'] ?? null) ? $d['skala'] : null;
    }

    private const SKALA_IDS = ['H1', 'H2', 'H3', 'H4', 'E', 'D', 'C', 'B', 'A'];

    /**
     * Wertungsskala prüfen (ab 0.23, wie engine/stufen.ts skalaPruefen): genau H1–H4, E, D, C, B, A; Namen 1–40
     * Zeichen; Obergrenzen 800–3000, aufsteigend innerhalb der Hobby-Stufen bzw. E–B, A ohne; Startwert der
     * Hobby-Stufen über der vorigen Obergrenze und höchstens die eigene. null = Standard.
     */
    public static function skalaLesen(mixed $roh): ?array
    {
        if ($roh === null) {
            return null;
        }
        $roh = is_array($roh) ? $roh : null;
        if ($roh === null || !array_is_list($roh) || count($roh) !== count(self::SKALA_IDS)) {
            throw new ApiFehler('ungueltig', 'Die Skala braucht genau die Stufen H1–H4 und E–A.');
        }
        // ganze Zahlen; 1000.0 (Gleitkomma aus JSON) zählt wie 1000 – wie in der App und der Zentrale
        $ganz = static fn(mixed $x): bool => (is_int($x) || (is_float($x) && floor($x) === $x)) && $x >= 800 && $x <= 3000;
        $aus = [];
        foreach (self::SKALA_IDS as $i => $id) {
            $x = $roh[$i] instanceof \stdClass ? get_object_vars($roh[$i]) : $roh[$i];
            if (!is_array($x) || ($x['id'] ?? null) !== $id) {
                throw new ApiFehler('ungueltig', 'Die Skala braucht genau die Stufen H1–H4 und E–A.');
            }
            $name = is_string($x['name'] ?? null) ? trim((string)preg_replace('/[\x00-\x1F\x7F]/u', ' ', $x['name'])) : '';
            if ($name === '' || mb_strlen($name) > 40) {
                throw new ApiFehler('ungueltig', "{$id}: Bitte einen Namen mit höchstens 40 Zeichen.");
            }
            if ($id === 'A') {
                if (($x['bis'] ?? null) !== null) {
                    throw new ApiFehler('ungueltig', 'A: Die oberste Klasse hat keine Obergrenze.');
                }
                $aus[] = ['id' => $id, 'name' => $name, 'bis' => null];
                continue;
            }
            $bis = $x['bis'] ?? null;
            if (!$ganz($bis)) {
                throw new ApiFehler('ungueltig', "{$id}: Obergrenze muss eine ganze Zahl von 800 bis 3000 sein.");
            }
            $vorher = $i === 0 || $i === 4 ? null : $aus[$i - 1]['bis'];
            if ($vorher !== null && $bis <= $vorher) {
                throw new ApiFehler('ungueltig', "{$id}: Obergrenze muss über der vorigen Stufe liegen.");
            }
            if ($i < 4) {
                $start = $x['start'] ?? null;
                if (!$ganz($start) || $start > $bis || ($vorher !== null && $start <= $vorher)) {
                    throw new ApiFehler('ungueltig', "{$id}: Startwert muss über der vorigen Stufe und höchstens bei der Obergrenze liegen.");
                }
                $aus[] = ['id' => $id, 'name' => $name, 'bis' => (int)$bis, 'start' => (int)$start];
            } else {
                $aus[] = ['id' => $id, 'name' => $name, 'bis' => (int)$bis];
            }
        }
        return $aus;
    }

    /** Kasse/Quittung (shared/protokoll.ts KasseEinstellungen) – Felder gekürzt, IBAN geprüft */
    public static function kasseLesen(mixed $k): ?array
    {
        $k = $k instanceof \stdClass ? get_object_vars($k) : $k;
        if (!is_array($k)) {
            return null;
        }
        $t = static fn(string $f, int $max): string => is_string($k[$f] ?? null) ? mb_substr(trim($k[$f]), 0, $max) : '';
        $iban = strtoupper(preg_replace('/\s+/', '', $t('iban', 40)) ?? '');
        if ($iban !== '' && !self::ibanGueltig($iban)) {
            throw new ApiFehler('ungueltig', 'Die IBAN ist ungültig.');
        }
        $bic = strtoupper(preg_replace('/\s+/', '', $t('bic', 11)) ?? '');
        if ($bic !== '' && !preg_match('/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/', $bic)) {
            throw new ApiFehler('ungueltig', 'Die BIC ist ungültig.');
        }
        $ust = in_array($k['ust'] ?? null, ['keiner', 'befreit', 'enthalten'], true) ? $k['ust'] : 'keiner';
        $satz = in_array($k['ustSatz'] ?? null, [7, 19], true) ? $k['ustSatz'] : 19;
        return [
            'aussteller' => $t('aussteller', 160), 'anschrift' => $t('anschrift', 300), 'ust' => $ust, 'ustSatz' => $satz,
            'fusstext' => $t('fusstext', 500), 'empfaenger' => $t('empfaenger', 70), 'iban' => $iban, 'bic' => $bic,
        ];
    }

    /** IBAN-Prüfziffer (ISO 13616, mod 97) */
    public static function ibanGueltig(string $iban): bool
    {
        if (!preg_match('/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/', $iban) || (str_starts_with($iban, 'DE') && strlen($iban) !== 22)) {
            return false;
        }
        $u = substr($iban, 4) . substr($iban, 0, 4);
        $rest = 0;
        foreach (str_split($u) as $z) {
            $w = ctype_alpha($z) ? (string)(ord($z) - 55) : $z;
            foreach (str_split($w) as $ziffer) {
                $rest = ($rest * 10 + (int)$ziffer) % 97;
            }
        }
        return $rest === 1;
    }

    private function kontoEinstellungenSetzen(Anfrage $a): array
    {
        $s = $this->konto($a);
        $alt = $this->kontoEinstellungen($a);
        $r = $a->rumpf ?? [];
        $klassen = $alt['klassen'];
        if (array_key_exists('klassen', $r)) {
            $liste = $r['klassen'];
            if (!is_array($liste) || !array_is_list($liste) || count($liste) > self::MAX_KLASSEN) {
                throw new ApiFehler('ungueltig', 'Höchstens ' . self::MAX_KLASSEN . ' Leistungsklassen.');
            }
            $klassen = [];
            foreach ($liste as $k) {
                $k = is_string($k) ? mb_substr(trim($k), 0, 40) : '';
                if ($k !== '' && !in_array($k, $klassen, true)) {
                    $klassen[] = $k;
                }
            }
        }
        if (self::persoenlicheVorgaben($a)) {
            if (array_key_exists('kasse', $r)) {
                throw new ApiFehler('ungueltig', 'Kassenvorgaben werden getrennt für die Sparte gespeichert.');
            }
            $skala = array_key_exists('skala', $r) ? self::skalaLesen($r['skala']) : $alt['skala'];
            $verein = array_key_exists('vereinsvorgabe', $r) ? self::vereinsvorgabeLesen($r['vereinsvorgabe']) : null;
            $this->db->anfangen();
            try {
                $sperre = $this->db->treiber === 'mysql' ? ' FOR UPDATE' : '';
                $konto = $this->db->eine('SELECT daten FROM gpt_konten WHERE id = ?' . $sperre, [(int)$s['konto_id']]);
                $d = json_decode((string)($konto['daten'] ?? ''), true);
                $d = is_array($d) ? $d : [];
                $p = is_array($d['turnierVorgaben'] ?? null) ? $d['turnierVorgaben'] : [];
                // Bei der ersten Änderung beide bisherigen Werte übernehmen. Danach nur gesendete Felder ersetzen.
                if (array_key_exists('klassen', $r) || (array_key_exists('skala', $r) && !array_key_exists('klassen', $p))) $p['klassen'] = $klassen;
                if (array_key_exists('skala', $r) || (array_key_exists('klassen', $r) && !array_key_exists('skala', $p))) $p['skala'] = $skala;
                if ($verein !== null) {
                    $liste = $p['vereinsvorgaben'] ?? [];
                    $key = mb_strtolower($verein['verein']);
                    unset($liste[$key]);
                    $liste[$key] = $verein;
                    $p['vereinsvorgaben'] = $liste;
                }
                $d['turnierVorgaben'] = $p;
                $json = json_encode($d, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
                if (strlen($json) > 65535) throw new ApiFehler('ungueltig', 'Die Kontovorgaben überschreiten die Speichergröße.');
                $this->db->ausfuehren('UPDATE gpt_konten SET daten = ? WHERE id = ?', [$json, (int)$s['konto_id']]);
                $this->db->festschreiben();
            } catch (\Throwable $x) {
                $this->db->zurueckrollen();
                throw $x;
            }
            return $this->kontoEinstellungen($a);
        }
        $sp = $this->sparten->sparteFuer($s, $r['sparte'] ?? null);
        // Kasse-Vorgabe (Bankverbindung für neue Turniere) nur die Spartenleitung; Klassen alle Mitglieder
        if (array_key_exists('kasse', $r) && !$sp['_leitung']) {
            throw new ApiFehler('keine_berechtigung', 'Die Vorgabe für Kasse und Bankverbindung ändert nur die Spartenleitung.');
        }
        $kasse = array_key_exists('kasse', $r) ? self::kasseLesen($r['kasse']) : $alt['kasse'];
        // Ab 0.23: Wertungsskala gilt für die ganze Sparte – nur die Spartenleitung ändert sie
        if (array_key_exists('skala', $r) && !$sp['_leitung']) {
            throw new ApiFehler('keine_berechtigung', 'Die Wertungsskala ändert nur die Spartenleitung.');
        }
        $skala = array_key_exists('skala', $r) ? self::skalaLesen($r['skala']) : $alt['skala'];
        // Ab 0.23 (Prüfung): übrige Felder der Sparte (z. B. Favoriten) bleiben erhalten – nur diese drei ersetzen
        $this->db->anfangen();
        try {
            $roh = $this->db->eine('SELECT daten FROM gpt_sparten WHERE id = ?', [(int)$sp['id']]);
            $d = json_decode((string)($roh['daten'] ?? ''), true);
            $d = is_array($d) ? $d : [];
            $d['klassen'] = $klassen;
            $d['kasse'] = $kasse;
            $d['skala'] = $skala;
            $this->db->ausfuehren('UPDATE gpt_sparten SET daten = ? WHERE id = ?', [json_encode($d, JSON_UNESCAPED_UNICODE), (int)$sp['id']]);
            $this->db->festschreiben();
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
        return ['klassen' => $klassen, 'kasse' => $kasse, 'skala' => $skala];
    }

    /* ---------------- Spielerpool des Kontos ---------------- */

    private static function poolAusgabe(array $z): array
    {
        $d = json_decode((string)$z['daten'], true);
        $d = is_array($d) ? $d : [];
        unset($d['wertungTurniere']); // nur kurz in 0.15-Tests gespeichert, nicht mehr ausgeben
        $d['id'] = (string)$z['id'];
        $d['geaendert'] = self::iso((int)$z['geaendert']);
        return $d;
    }

    /** Ein Pool-Eintrag, auf bekannte Felder beschränkt */
    private static function poolEintrag(mixed $e): array
    {
        $e = $e instanceof \stdClass ? get_object_vars($e) : $e;
        if (!is_array($e)) {
            throw new ApiFehler('ungueltig', 'Spieler muss ein Objekt sein.');
        }
        $id = $e['id'] ?? null;
        if (!is_string($id) || !preg_match('/^[A-Za-z0-9_-]{1,40}$/D', $id)) {
            throw new ApiFehler('ungueltig', 'Spieler-ID ungültig.');
        }
        // Steuerzeichen raus (Zeilenumbrüche würden CSV-Export und Anzeige stören)
        $txt = static fn(mixed $v, int $max): string => is_string($v) ? mb_substr(trim((string)preg_replace('/[\x00-\x1F\x7F]/u', '', $v)), 0, $max) : '';
        $d = [
            'vorname' => $txt($e['vorname'] ?? '', 80),
            'nachname' => $txt($e['nachname'] ?? '', 80),
            'verein' => $txt($e['verein'] ?? '', 120),
        ];
        if ($d['vorname'] === '' && $d['nachname'] === '') {
            throw new ApiFehler('ungueltig', 'Spieler braucht einen Namen.');
        }
        $ttr = $e['ttr'] ?? null;
        $d['ttr'] = is_int($ttr) && $ttr >= 0 && $ttr <= 4000 ? $ttr : null;
        $jg = $e['jahrgang'] ?? null;
        $d['jahrgang'] = is_int($jg) && $jg >= 1900 && $jg <= 2100 ? $jg : null;
        $d['klasse'] = $txt($e['klasse'] ?? '', 40) ?: null;
        $g = $e['geschlecht'] ?? null;
        $d['geschlecht'] = in_array($g, ['m', 'w', 'd'], true) ? $g : null;
        // ab 0.15: geschätzter Wert (Hobby), App-Spiele für den K-Faktor; click-TT-Lizenz
        if (($e['ttrGeschaetzt'] ?? null) === true && $d['ttr'] !== null) {
            $d['ttrGeschaetzt'] = true;
        }
        $n = $e['appSpiele'] ?? null;
        if (is_int($n) && $n > 0 && $n <= 100000) {
            $d['appSpiele'] = $n;
        }
        $li = $e['lizenz'] ?? null;
        if (is_string($li) && preg_match('/^[A-Za-z0-9-]{1,20}$/D', trim($li))) {
            $d['lizenz'] = trim($li);
        }
        // ab 0.22: Spieler-Nummer auf TischtennisLive (Direktlink zum LivePZ-Verlauf)
        $tl = $e['ttlive'] ?? null;
        if (is_int($tl) && $tl > 0 && $tl < 1000000000) {
            $d['ttlive'] = $tl;
        }
        return [$id, $d];
    }

    /** Spielerpool der Sparte (Parameter „sparte“; ohne: erste Sparte des Kontos) – Spartenleitung und Turnierleitungen */
    private function poolSparte(Anfrage $a): int
    {
        $s = $this->konto($a);
        return (int)$this->sparten->sparteFuer($s, $a->query['sparte'] ?? ($a->rumpf['sparte'] ?? null))['id'];
    }

    private function pool(Anfrage $a): array
    {
        $sp = $this->poolSparte($a);
        $zeilen = $this->db->alle('SELECT * FROM gpt_spieler_pool WHERE sparte_id = ? ORDER BY id', [$sp]);
        return ['spieler' => array_map([self::class, 'poolAusgabe'], $zeilen)];
    }

    private function poolSpeichern(Anfrage $a): array
    {
        $sp = $this->poolSparte($a);
        $liste = $a->rumpf['spieler'] ?? null;
        if (!is_array($liste) || !array_is_list($liste) || count($liste) > 500) {
            throw new ApiFehler('ungueltig', 'Feld „spieler“ muss eine Liste mit höchstens 500 Einträgen sein.');
        }
        $eintraege = array_map([self::class, 'poolEintrag'], $liste);
        $this->db->anfangen();
        try {
            foreach ($eintraege as [$id, $d]) {
                $json = json_encode($d, JSON_UNESCAPED_UNICODE);
                $n = $this->db->ausfuehren('UPDATE gpt_spieler_pool SET daten = ?, geaendert = ? WHERE sparte_id = ? AND id = ?', [$json, $this->jetzt(), $sp, $id]);
                if ($n === 0 && $this->db->eine('SELECT id FROM gpt_spieler_pool WHERE sparte_id = ? AND id = ?', [$sp, $id]) === null) {
                    $anzahl = (int)($this->db->eine('SELECT COUNT(*) AS n FROM gpt_spieler_pool WHERE sparte_id = ?', [$sp])['n'] ?? 0);
                    if ($anzahl >= self::MAX_POOL) {
                        throw new ApiFehler('ungueltig', 'Höchstens ' . self::MAX_POOL . ' Spieler im Pool.');
                    }
                    $this->db->ausfuehren('INSERT INTO gpt_spieler_pool (sparte_id, id, daten, geaendert) VALUES (?, ?, ?, ?)', [$sp, $id, $json, $this->jetzt()]);
                }
            }
            $this->db->festschreiben();
        } catch (\Throwable $x) {
            $this->db->zurueckrollen();
            throw $x;
        }
        return $this->pool($a);
    }

    private function poolLoeschen(Anfrage $a): array
    {
        $s = $this->konto($a);
        $sp = (int)$this->sparten->sparteFuer($s, $a->query['sparte'] ?? ($a->rumpf['sparte'] ?? null), 'anlegen')['id'];
        $ids = $a->rumpf['ids'] ?? null;
        if (!is_array($ids) || !array_is_list($ids) || count($ids) > self::MAX_POOL) {
            throw new ApiFehler('ungueltig', 'Feld „ids“ muss eine Liste sein.');
        }
        foreach ($ids as $id) {
            if (is_string($id)) {
                $this->db->ausfuehren('DELETE FROM gpt_spieler_pool WHERE sparte_id = ? AND id = ?', [$sp, $id]);
            }
        }
        return ['ok' => true];
    }

    /* ---------------- Lesbare Übersicht (erzeugt die App) ---------------- */

    private function uebersichtSetzen(Anfrage $a): array
    {
        $t = $this->turnierLaden((string)($a->rumpf['turnier'] ?? ''));
        $this->leitungPruefen($a, $t);
        self::nichtAufZentrale($t);
        $text = $a->rumpf['text'] ?? null;
        if (!is_string($text) || mb_strlen($text) > self::MAX_UEBERSICHT) {
            throw new ApiFehler('ungueltig', 'Übersicht fehlt oder ist zu lang.');
        }
        $this->db->ausfuehren('UPDATE gpt_turniere SET uebersicht = ?, uebersicht_zeit = ? WHERE id = ?', [$text, $this->jetzt(), $t['id']]);
        return ['ok' => true];
    }

    /* ---------------- Wartung (höchstens einmal täglich, bei einem beliebigen Aufruf) ---------------- */

    /**
     * Automatische Löschung (ab 0.17, Frage 5): 12 bzw. 24 Monate nach dem Turniertag (ohne Datum: nach der
     * letzten Änderung). 30 Tage vorher Mail an die Leitung mit der Sicherungsdatei; ändert sich danach etwas
     * an der Frist, beginnt die Erinnerung neu.
     */
    private function turniereAufraeumen(): void
    {
        $jetzt = $this->jetzt();
        $letzte = [];
        foreach ($this->db->alle('SELECT turnier_id, MAX(empfangen) AS m FROM gpt_ereignisse GROUP BY turnier_id') as $z) {
            $letzte[(string)$z['turnier_id']] = (int)$z['m'];
        }
        foreach ($this->db->alle('SELECT * FROM gpt_turniere WHERE zentrale_id IS NULL') as $t) {
            try {
                $this->turnierAufraeumen($t, $letzte[(string)$t['id']] ?? 0, $jetzt);
            } catch (\Throwable $x) {
                error_log('tt-turnier Löschfrist ' . $t['id'] . ': ' . $x);
            }
        }
    }

    private function turnierAufraeumen(array $t, int $letzteAenderung, int $jetzt): void
    {
        {
            $termin = $this->loeschTermin($t, $letzteAenderung);
            $erinnert = $t['loeschung_erinnert'] === null ? null : (int)$t['loeschung_erinnert'];
            if ($jetzt < $termin - self::TURNIER_ERINNERUNG_VORHER) {
                if ($erinnert !== null) {
                    $this->db->ausfuehren('UPDATE gpt_turniere SET loeschung_erinnert = NULL WHERE id = ?', [$t['id']]);
                }
                return;
            }
            if ($erinnert === null) {
                $am = max($termin, $jetzt + self::TURNIER_ERINNERUNG_VORHER);
                if ($this->mailBereit()) {
                    $text = "Hallo,\n\ndas Turnier „{$t['name']}“ wird am " . gmdate('d.m.Y', $am) . " automatisch gelöscht "
                        . '(Löschfrist ' . (int)$t['loeschen_nach'] . " Monate, eingestellt von der Turnierleitung).\n\n"
                        . "Im Anhang liegt eine Sicherung (ohne E-Mail-Adressen und Bankverbindung). Soll das Turnier länger bleiben,\n"
                        . "stelle unter „Einstellungen“ → „Löschfrist“ 24 Monate ein:\n" . $this->appUrl() . '#/t/' . $t['id'];
                    $json = (string)json_encode(['format' => 'tt-turnier-sicherung', 'version' => 1, 'erstellt' => self::iso($jetzt),
                        'turnier' => ['id' => (string)$t['id'], 'name' => (string)$t['name'], 'datum' => $t['datum'], 'modus' => 'online'],
                        'ereignisse' => self::ohneKontaktdaten($this->sicherungsEreignisse((string)$t['id'])), 'ohneKontaktdaten' => true],
                        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    foreach (array_slice($this->leitungsAdressen($t), 0, 10) as $an) {
                        $this->mail($an, "Turnier wird gelöscht: {$t['name']}", $text, 'sicherung-' . $t['id'] . '.json', strlen($json) <= self::MAX_SICHERUNG_BYTES ? $json : null);
                    }
                }
                $this->db->ausfuehren('UPDATE gpt_turniere SET loeschung_erinnert = ? WHERE id = ?', [$jetzt, $t['id']]);
                return;
            }
            if ($jetzt >= $termin && $jetzt >= $erinnert + self::TURNIER_ERINNERUNG_VORHER) {
                $this->db->anfangen();
                try {
                    $this->turnierEntfernen((string)$t['id']);
                    $this->db->festschreiben();
                } catch (\Throwable $x) {
                    $this->db->zurueckrollen();
                    throw $x;
                }
            }
        }
    }

    private function wartung(): void
    {
        try {
            $jetzt = $this->jetzt();
            $z = $this->db->eine("SELECT wert FROM gpt_meta WHERE schluessel = 'wartung'");
            if ($z === null) {
                try {
                    $this->db->ausfuehren("INSERT INTO gpt_meta (schluessel, wert) VALUES ('wartung', '0')");
                } catch (\PDOException) {
                    // gleichzeitig angelegt
                }
                $alt = '0';
            } else {
                $alt = (string)$z['wert'];
            }
            if ((int)$alt > $jetzt - self::TAG) {
                return;
            }
            // Nur ein Aufruf führt die Wartung aus
            if ($this->db->ausfuehren("UPDATE gpt_meta SET wert = ? WHERE schluessel = 'wartung' AND wert = ?", [(string)$jetzt, $alt]) !== 1) {
                return;
            }
            $this->db->ausfuehren('DELETE FROM gpt_sitzungen WHERE ablauf < ?', [$jetzt]);
            $this->db->ausfuehren('DELETE FROM gpt_rueckstellungen WHERE ablauf < ?', [$jetzt]);
            $this->db->ausfuehren('DELETE FROM gpt_registrierlinks WHERE gesendet < ?', [$jetzt - 30 * self::TAG]);
            $this->db->ausfuehren('DELETE FROM gpt_versuche WHERE zeit < ?', [$jetzt - self::TAG]);
            $this->anmeldung->aufraeumen();
            $this->sparten->aufraeumen();
            $this->nachrichten->aufraeumen();
            $this->db->ausfuehren('DELETE FROM gpt_kennungen_gesperrt WHERE bis < ?', [$jetzt]);
            $this->db->ausfuehren('DELETE FROM gpt_sicherung_empfaenger WHERE bestaetigt IS NULL AND angelegt < ?', [$jetzt - 30 * self::TAG]);
            $this->db->ausfuehren('DELETE FROM gpt_sicherung_empfaenger WHERE angelegt < ? AND turnier_id NOT IN (SELECT id FROM gpt_turniere)', [$jetzt - 365 * self::TAG]);
            $this->turniereAufraeumen();

            // Erinnerung 30 Tage vor der Löschung
            $erinnern = $this->db->alle(
                "SELECT * FROM gpt_konten WHERE rolle = 'veranstalter' AND erinnert IS NULL AND aktiv < ?",
                [$jetzt - self::KONTO_LOESCHEN_NACH + self::KONTO_ERINNERUNG_VORHER]
            );
            foreach ($erinnern as $k) {
                $am = max((int)$k['aktiv'] + self::KONTO_LOESCHEN_NACH, $jetzt + self::KONTO_ERINNERUNG_VORHER);
                $letzte = $this->sparten->letzteLeitungIn((int)$k['id']);
                if ($this->mailBereit()) {
                    $this->mail((string)$k['email'], 'Dein Konto wird bald gelöscht', "Hallo {$k['name']},\n\n"
                        . "dein Konto beim Tischtennis-Turnier wurde lange nicht genutzt. Am " . gmdate('d.m.Y', $am)
                        . " wird es deshalb gelöscht"
                        . ($letzte === [] ? '' : ' – und weil du die einzige Spartenleitung bist, auch „'
                            . implode('“, „', array_map(static fn(array $x): string => $x['verein'] . ' – ' . $x['name'], $letzte)) . '“ mit allen Turnieren')
                        . ".\n\n"
                        . "Möchtest du es behalten, melde dich vorher einfach einmal an:\n" . $this->appUrl() . "#/anmelden\n\n"
                        . "Brauchst du es nicht mehr, musst du nichts tun.");
                }
                $this->sparten->loeschungAnkuendigen((int)$k['id'], $am);
                $this->db->ausfuehren('UPDATE gpt_konten SET erinnert = ? WHERE id = ?', [$jetzt, (int)$k['id']]);
            }

            // Löschen: 12 Monate ohne Nutzung und Erinnerung vor mindestens 30 Tagen
            $loeschen = $this->db->alle(
                "SELECT id FROM gpt_konten WHERE rolle = 'veranstalter' AND aktiv < ? AND erinnert IS NOT NULL AND erinnert <= ?",
                [$jetzt - self::KONTO_LOESCHEN_NACH, $jetzt - self::KONTO_ERINNERUNG_VORHER]
            );
            foreach ($loeschen as $k) {
                try {
                    $this->kontoEntfernen((int)$k['id']);
                } catch (\Throwable $x) {
                    error_log('tt-turnier Kontolöschung ' . $k['id'] . ': ' . $x);
                }
            }
        } catch (\Throwable $x) {
            error_log('tt-turnier Wartung: ' . $x);
        }
    }
}
