<?php
declare(strict_types=1);

namespace TtTurnier;

require_once __DIR__ . '/Http.php';
require_once __DIR__ . '/Datenbank.php';
require_once __DIR__ . '/Mailer.php';
require_once __DIR__ . '/Api.php';
require_once __DIR__ . '/Anmeldung.php';
require_once __DIR__ . '/Sparten.php';
require_once __DIR__ . '/Nachrichten.php';
require_once __DIR__ . '/Umfrage.php';

/**
 * Lädt die Konfiguration. Reihenfolge:
 *  1. Bei installiertem GPT-Paket der explizite Pfad aus dem privaten GPT-Serververzeichnis
 *  2. TT_CONFIG für lokale Entwicklung und Tests ohne server.php
 *  3. config.php eine Ebene über dem öffentlichen Ordner (außerhalb des Webroots)
 *
 * @return array{db:array{dsn:string,user?:string,pass?:string},setup_code?:string,app_url?:string,mail?:array{absender?:string,admin?:string,datei?:string}}
 */
function konfiguration(?string $installierterPfad = null): array
{
    $pfad = $installierterPfad ?? (getenv('TT_CONFIG') ?: dirname(__DIR__) . '/config.php');
    if (!is_file($pfad)) {
        throw new ApiFehler('nicht_eingerichtet', 'config.php fehlt auf dem Server. Siehe docs/strato-einrichtung.md.');
    }
    $cfg = require $pfad;
    if (!is_array($cfg) || !isset($cfg['db']['dsn'])) {
        throw new ApiFehler('nicht_eingerichtet', 'config.php ist unvollständig.');
    }
    return $cfg;
}

/** Mailversand laut config.php: Dateiablage (Entwicklung), PHP-mail() (Webspace) oder keiner. */
function mailer(array $cfg): Mailer
{
    $m = $cfg['mail'] ?? [];
    if (!empty($m['datei'])) {
        return new DateiMailer((string)$m['datei'], (string)($m['absender'] ?? 'test@example.org'));
    }
    $smtp = $m['smtp'] ?? [];
    if (!empty($m['absender']) && is_array($smtp) && !empty($smtp['host'])) {
        $port = (int)($smtp['port'] ?? 465) ?: 465;
        $sicherheit = in_array($smtp['sicherheit'] ?? '', ['ssl', 'starttls', 'keine'], true) ? $smtp['sicherheit'] : ($port === 587 ? 'starttls' : 'ssl');
        return new SmtpMailer((string)$smtp['host'], $port, (string)($smtp['user'] ?? ''), (string)($smtp['pass'] ?? ''), (string)$m['absender'], $sicherheit);
    }
    if (!empty($m['absender'])) {
        return new PhpMailer((string)$m['absender']);
    }
    return new KeinMailer();
}

/** Nur für authentifizierte Health-Checks: keine Pfade, SQL-Texte, Zugangsdaten oder personenbezogenen Werte. */
function gptDiagnose(array $cfg, string $phase, \Throwable $t): array
{
    $code = (string)($cfg['setup_code'] ?? '');
    $token = (string)($_SERVER['HTTP_X_TTGPT_DIAGNOSE'] ?? '');
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET' || ($_GET['r'] ?? '') !== 'info'
        || strlen($code) < 12 || !hash_equals(hash('sha256', $code), $token)) {
        return [];
    }
    $daten = ['phase' => $phase, 'typ' => $t instanceof \PDOException ? 'PDOException' : 'PHP'];
    if ($t instanceof \PDOException) {
        $state = (string)($t->errorInfo[0] ?? $t->getCode());
        $driver = $t->errorInfo[1] ?? null;
        if (preg_match('/^[A-Z0-9]{5}$/D', $state)) $daten['sqlstate'] = $state;
        if (is_int($driver)) $daten['treibercode'] = $driver;
        if ($phase === 'datenbankverbindung' && $driver === 2002) {
            // Nur feste Kategorien ausgeben. Treibermeldungen können Zugangsdaten oder interne Pfade enthalten.
            $meldung = strtolower($t->getMessage());
            $daten['verbindungsgrund'] = match (true) {
                str_contains($meldung, 'getaddrinfo'), str_contains($meldung, 'name resolution') => 'hostname_aufloesung',
                str_contains($meldung, 'no such file or directory') => 'socket_fehlt',
                str_contains($meldung, 'connection refused') => 'verbindung_abgelehnt',
                str_contains($meldung, 'timed out') => 'zeitueberschreitung',
                default => 'nicht_klassifiziert',
            };
        }
    }
    return ['gpt_diagnose' => $daten];
}

function ausfuehren(?string $installierterPfad = null): void
{
    $api = null;
    $cfg = [];
    $phase = 'konfiguration';
    try {
        $cfg = konfiguration($installierterPfad);
        $phase = 'datenbankverbindung';
        $db = Datenbank::verbinden($cfg['db']);
        $phase = 'initialisierung';
        // Der Fragebogen hat eigene Mail-Zugangsdaten, damit die übrige App ohne Mailversand laufen kann
        $api = new Api($db, $cfg, null, mailer($cfg), isset($cfg['umfrage_mail']) ? mailer(['mail' => $cfg['umfrage_mail']]) : null);
        $phase = 'anfrage';
        $antwort = $api->bearbeiten(Anfrage::ausGlobals());
    } catch (ApiFehler $f) {
        $antwort = new Antwort($f->status(), ['fehler' => $f->code_, 'meldung' => $f->getMessage()]);
    } catch (\Throwable $t) {
        error_log('tt-turnier: ' . $t);
        // Die Meldung nennt nur dann die Datenbank, wenn der Fehler wirklich beim Verbinden auftrat.
        $meldung = $phase === 'datenbankverbindung'
            ? 'Keine Verbindung zur Datenbank.'
            : 'Interner Fehler auf dem Server.';
        $antwort = new Antwort(500, ['fehler' => 'serverfehler', 'meldung' => $meldung] + gptDiagnose($cfg, $phase, $t));
    }
    $fpm = function_exists('fastcgi_finish_request');
    if ($api !== null && !$fpm) {
        ignore_user_abort(true); // Warteschlange auch dann fertig abarbeiten, wenn der Browser schon weg ist
    }
    $antwort->senden($api !== null && !$fpm);
    // Ab 0.18: gedrosselte Mail-Warteschlange nach der Antwort abarbeiten (ohne Cronjob). Mit FastCGI wartet der
    // Browser nicht darauf; sonst nur wenige Mails, damit die Anfrage nicht spürbar länger dauert.
    if ($api !== null) {
        $frei = $fpm && @fastcgi_finish_request();
        try {
            $api->nachrichten->abarbeiten($frei ? 25 : 3, $frei ? 20.0 : 4.0);
        } catch (\Throwable $t) {
            error_log('tt-turnier Warteschlange: ' . $t);
        }
    }
}
