Warning: truncated output (original token count: 59195)
Total output lines: 2833

<?php
declare(strict_types=1);

/**
 * Server-Tests ohne Zusatzpakete. Aufruf: php server-php/tests/ApiTest.php
 * Läuft gegen SQLite im Arbeitsspeicher; optional gegen MySQL mit
 * TT_TEST_DSN, TT_TEST_USER, TT_TEST_PASS (z. B. in GitHub Actions).
 */

require __DIR__ . '/../src/bootstrap.php';

use TtTurnier\{Anfrage, Api, Datenbank, TestMailer};

$fehler = 0;
$anzahl = 0;
$zeit = 1_800_000_000;

function pruefe(bool $bedingung, string $text): void
{
    global $fehler, $anzahl;
    $anzahl++;
    if ($bedingung) {
        echo "  ok  $text\n";
    } else {
        $fehler++;
        echo "  FEHLER  $text\n";
    }
}

function neueApi(?TestMailer $mailer = null, array $optionen = []): Api
{
    global $zeit;
    $dsn = getenv('TT_TEST_DSN') ?: 'sqlite::memory:';
    $pdo = new PDO($dsn, getenv('TT_TEST_USER') ?: null, getenv('TT_TEST_PASS') ?: null);
    if (str_starts_with($dsn, 'mysql:')) {
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        foreach (['registrierlinks', 'meta', 'konten', 'turniere', 'sitzungen', 'ereignisse', 'versuche', 'rueckstellungen', 'codes', 'pool', 'anmeldungen', 'vereine', 'sparten', 'mitglieder', 'turnier_zugaenge', 'einladungen', 'ausschuesse', 'ausschuss_mitglieder', 'ausschuss_nachrichten', 'veranstaltungen', 'spieler_pool', 'kennungen_gesperrt', 'sicherung_empfaenger', 'mail_warteschlange', 'nachrichten', 'verteiler'] as $t) {
            $pdo->exec("DROP TABLE IF EXISTS gpt_$t");
        }
    }
    $config = [
        'setup_code' => 'einrichtung-123456',
        'ohne_warten' => true,
        'app_url' => 'https://example.org/tt',
        'mail' => ['absender' => 'tt@example.org', 'admin' => 'betreiber@example.org'],
    ];
    $mailer ??= new TestMailer();
    $api = new Api(new Datenbank($pdo), $optionen + $config, function () use (&$zeit) {
        global $zeit;
        return $zeit;
    }, $mailer);
    $GLOBALS['testMails'] ??= new WeakMap();
    $GLOBALS['testMails'][$api] = $mailer;
    return $api;
}

/** Letzte Mail an eine Adresse */
function mailAn(TestMailer $m, string $an): ?\TtTurnier\Mail
{
    foreach (array_reverse($m->mails) as $x) {
        if ($x->an === $an) {
            return $x;
        }
    }
    return null;
}

function botAufgabe(Api $api, string $ip): array
{
    [, $a] = rufe($api, 'GET', 'registrieraufgabe', null, null, [], $ip);
    for ($n = 0; (hexdec(substr(hash('sha256', $a['aufgabe'] . ':' . $n), 0, 6)) >> (24 - $a['bits'])) !== 0; $n++) {}
    return ['aufgabe' => $a['aufgabe'], 'nonce' => $n];
}

/** @return array{0:int,1:array<string,mixed>} */
function rufe(Api $api, string $methode, string $route, ?array $rumpf = null, ?string $token = null, array $query = [], string $ip = '10.0.0.1'): array
{
    // Rumpf wie über HTTP: JSON hin und zurück, oberste Ebene als Array
    if ($rumpf !== null) {
        $rumpf = get_object_vars(json_decode(json_encode((object)$rumpf), false));
    }
    $a = $api->bearbeiten(new Anfrage($methode, $route, $query, $rumpf, $token, Anfrage::ipNormalisieren($ip)));
    return [$a->status, json_decode(json_encode($a->daten), true)];
}

/** Antwort „angenommen bis auf einzeln abgelehnte“ (ab 0.11): alle gesendeten abgelehnt, keiner angenommen */
function abgelehnt(int $s, ?array $d, string $fehler = 'keine_berechtigung'): bool
{
    return $s === 200 && ($d['angenommen'] ?? null) === [] && count($d['abgelehnt'] ?? []) > 0
        && array_reduce($d['abgelehnt'], fn(bool $ok, array $x): bool => $ok && $x['fehler'] === $fehler, true);
}

function registrierungMitMail(Api $api, array $daten, ?string $token = null, array $query = [], string $ip = '10.0.0.1'): array
{
    $mailer = $GLOBALS['testMails'][$api];
    [$s, $info] = rufe($api, 'POST', 'registrierlink', ['email' => $daten['email'], 'einladung' => $daten['einladung'] ?? ''] + botAufgabe($api, $ip), null, [], $ip);
    foreach (array_reverse($mailer->mails) as $brief) {
        if ($brief->an !== strtolower($daten['email']) || $brief->betreff !== 'E-Mail-Adresse bestätigen') continue;
        preg_match('~#/aktivieren/([a-f0-9]{64})~', $brief->text, $link);
        $daten['nachweis'] = $link[1];
        break;
    }
    return rufe($api, 'POST', 'registrieren', $daten, $token, $query, $ip);
}

/** Ab 0.24: Zuschauer sehen erst nach dem Start einer Konkurrenz etwas – Start-Eintrag der Leitung für Tests */
function gestartet(Api $api, string $tid, string $token): void
{
    [$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('start-' . substr(hash('sha256', $tid), 0, 10), 'phase.gestartet', ['konkurrenz' => 'zz', 'phase' => 'gruppen'])]], $token, ['turnier' => $tid]);
    if ($s !== 200 || ($d['abgelehnt'] ?? []) !== []) {
        throw new RuntimeException('Start-Eintrag abgelehnt: ' . json_encode($d));
    }
}

function ereignis(string $id, string $art = 'test.notiz', array|object $daten = ['text' => 'Hallo']): array
{
    return ['id' => $id, 'art' => $art, 'daten' => (object)$daten, 'zeit' => '2026-11-13T10:00:00.000Z', 'geraet' => 'geraet-a'];
}

// Reale Datenmigration von persönlichen Achtstellern auf vierstellige PINs.
if (!getenv('TT_TEST_DSN')) {
    $altPdo = new PDO('sqlite::memory:');
    $altDb = new Datenbank($altPdo);
    $altDb->migrieren();
    $altDb->ausfuehren(
        'INSERT INTO gpt_codes (turnier_id, rolle, bezug, name, code, angelegt) VALUES (?, ?, ?, ?, ?, ?)',
        ['PINTEST1', 'leitung', 'leiter', 'Leitung', '58392174', 1]
    );
    $altDb->ausfuehren(
        'INSERT INTO gpt_codes (turnier_id, rolle, bezug, name, code, angelegt) VALUES (?, ?, ?, ?, ?, ?)',
        ['PINTEST1', 'spieler', 'sp1', 'Anna', '73910482', 1]
    );
    // Eine bereits gültige vierstellige PIN darf bei Teilmigration nicht wechseln.
    $altDb->ausfuehren(
        'INSERT INTO gpt_codes (turnier_id, rolle, bezug, name, code, angelegt) VALUES (?, ?, ?, ?, ?, ?)',
        ['PINTEST1', 'spieler', 'sp2', 'Ben', '0042', 1]
    );
    $altDb->ausfuehren(
        'INSERT INTO gpt_sitzungen (token_hash, konto_id, turnier_id, rolle, name, ablauf, bezug) VALUES (?, NULL, ?, ?, ?, ?, ?)',
        [str_repeat('c', 64), 'PINTEST1', 'spieler', 'Anna', 9000000000, 'sp1']
    );
    // Das gesamte Schema ist identisch zu Version 11; nur die Versionsmarke ist
    // für diesen expliziten Daten-Upgrade-Test auf den alten Stand gesetzt.
    $altDb->ausfuehren("UPDATE gpt_meta SET wert = '11' WHERE schluessel = 'schema'");
    $altDb->migrieren();
    $alteNeu = $altDb->alle("SELECT rolle, code FROM gpt_codes WHERE turnier_id = 'PINTEST1'");
    $pins = array_column($alteNeu, 'code');
    pruefe(count($pins) === 3 && count(array_unique($pins)) === 3
        && preg_match('/^[0-9]{4}$/', $pins[0]) === 1
        && preg_match('/^[0-9]{4}$/', $pins[1]) === 1
        && preg_match('/^[0-9]{4}$/', $pins[2]) === 1 && in_array('0042', $pins, true)
        && !in_array('58392174', $pins, true) && !in_array('73910482', $pins, true),
        'PIN-Migration: drei eindeutige vierstellige PINs, bestehende 0042 bleibt erhalten');
    pruefe(count($altDb->alle("SELECT * FROM gpt_sitzungen WHERE turnier_id = 'PINTEST1'")) === 0,
        'PIN-Migration: bisherige persönliche Sitzung abgemeldet');
    $altDb->migrieren();
    pruefe($pins === array_column($altDb->alle("SELECT rolle, code FROM gpt_codes WHERE turnier_id = 'PINTEST1'"), 'code'),
        'PIN-Migration: erneuter Start verändert die neuen PINs nicht');
}

echo "GPT-Konfigurationspfad\n";
$konfigVorher = getenv('TT_CONFIG');
$konfigGpt = tempnam(sys_get_temp_dir(), 'ttgpt-cfg-');
$konfigEntwicklung = tempnam(sys_get_temp_dir(), 'ttgpt-test-');
try {
    file_put_contents($konfigGpt, "<?php return ['db' => ['dsn' => 'sqlite:gpt-test']];");
    file_put_contents($konfigEntwicklung, "<?php return ['db' => ['dsn' => 'sqlite:entwicklung-test']];");
    putenv('TT_CONFIG=' . $konfigEntwicklung);
    pruefe(TtTurnier\konfiguration($konfigGpt)['db']['dsn'] === 'sqlite:gpt-test', 'installiertes Paket nutzt seinen privaten GPT-Konfigurationspfad');
    pruefe(TtTurnier\konfiguration()['db']['dsn'] === 'sqlite:entwicklung-test', 'lokale Entwicklung kann TT_CONFIG verwenden');
} finally {
    putenv($konfigVorher === false ? 'TT_CONFIG' : 'TT_CONFIG=' . $konfigVorher);
    unlink($konfigGpt);
    unlink($konfigEntwicklung);
}

echo "Geschützte GPT-Verbindungsdiagnose\n";
$serverVorher = $_SERVER;
$queryVorher = $_GET;
$_SERVER['REQUEST_METHOD'] = 'GET';
$_GET['r'] = 'info';
$cfg = ['setup_code' => 'gpt-test-diagnose-123'];
$dbFehler = new PDOException('php_network_getaddresses: getaddrinfo for nicht-oeffentlicher-host.invalid failed');
$dbFehler->errorInfo = ['HY000', 2002];
$_SERVER['HTTP_X_TTGPT_DIAGNOSE'] = 'falscher-token';
pruefe(TtTurnier\gptDiagnose($cfg, 'datenbankverbindung', $dbFehler) === [], 'Verbindungsdiagnose bleibt ohne Token verborgen');
$_SERVER['HTTP_X_TTGPT_DIAGNOSE'] = hash('sha256', $cfg['setup_code']);
$diagnose = TtTurnier\gptDiagnose($cfg, 'datenbankverbindung', $dbFehler)['gpt_diagnose'];
pruefe($diagnose === ['phase' => 'datenbankverbindung', 'typ' => 'PDOException', 'sqlstate' => 'HY000', 'treibercode' => 2002, 'verbindungsgrund' => 'hostname_aufloesung'],
    'geschützte Verbindungsdiagnose nennt Kategorie ohne Treibermeldung');
$_SERVER = $serverVorher;
$_GET = $queryVorher;

echo "Wiederaufnahme der GPT-Erstmigration\n";
neueApi(); // MySQL-Testtabellen für einen wiederholbaren Lauf zurücksetzen.
$dsn = getenv('TT_TEST_DSN') ?: 'sqlite::memory:';
$teilSchema = Datenbank::verbinden(['dsn' => $dsn, 'user' => getenv('TT_TEST_USER') ?: null, 'pass' => getenv('TT_TEST_PASS') ?: null]);
$v1 = new ReflectionMethod(Datenbank::class, 'schemaV1');
// Abbruch nach den ersten Tabellen und Indizes, aber vor dem Eintrag der Schema-Version.
foreach ($v1->invoke($teilSchema) as $sql) {
    $teilSchema->pdo->exec($sql);
}
$teilSchema->ausfuehren('INSERT INTO gpt_meta (schluessel, wert) VALUES (?, ?)', ['test-eintrag', 'vorhanden']);
$teilSchema->migrieren();
$teilSchema->migrieren();
pruefe((int)$teilSchema->eine('SELECT wert FROM gpt_meta WHERE schluessel = ?', ['schema'])['wert'] === Datenbank::SCHEMA_VERSION,
    'unterbrochene Erstmigration wird wiederaufgenommen');
pruefe($teilSchema->eine('SELECT wert FROM gpt_meta WHERE schluessel = ?', ['test-eintrag'])['wert'] === 'vorhanden',
    'vorhandene GPT-Daten bleiben bei der Wiederaufnahme erhalten');

echo "Einrichtung\n";
$api = neueApi();
[$s, $d] = rufe($api, 'GET', 'info');
pruefe($s === 200 && $d['eingerichtet'] === false && $d['protokoll'] === 1, 'info: noch nicht eingerichtet');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'a@b.de', 'passwort' => 'xxxxxxxx']);
pruefe($s === 503, 'login vor Einrichtung abgewiesen');
[$s, $d] = rufe($api, 'POST', 'setup', ['code' => 'falsch', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
pruefe($s === 401, 'setup mit falschem Code abgewiesen');
[$s, $d] = rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'Admin@Example.org', 'passwort' => 'geheim123']);
pruefe($s === 200, 'setup legt Administrator an');
[$s, $d] = rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'X', 'email' => 'x@example.org', 'passwort' => 'geheim123']);
pruefe($s === 409, 'zweites setup gesperrt');
[$s, $d] = rufe($api, 'GET', 'info');
pruefe($d['eingerichtet'] === true, 'info: eingerichtet');

echo "Anmeldung und Konten\n";
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'falsch']);
pruefe($s === 401 && $d['fehler'] === 'falsche_zugangsdaten', 'falsches Passwort');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'ADMIN@example.org', 'passwort' => 'geheim123']);
pruefe($s === 200 && $d['konto']['rolle'] === 'admin' && strlen($d['token']) === 64, 'Admin-Anmeldung (E-Mail ohne Groß/Klein)');
$admin = $d['token'];
[$s, $d] = rufe($api, 'POST', 'konto.anlegen', ['name' => 'TTC Muster', 'email' => 'v@example.org', 'passwort' => 'kurz'], $admin);
pruefe($s === 400, 'zu kurzes Passwort abgewiesen');
[$s, $d] = rufe($api, 'POST', 'konto.anlegen', ['name' => 'TTC Muster', 'email' => 'v@example.org', 'passwort' => 'veranst123'], $admin);
pruefe($s === 200 && $d['konto']['rolle'] === 'veranstalter', 'Veranstalter angelegt');
$vId = $d['konto']['id'];
[$s, $d] = rufe($api, 'POST', 'konto.anlegen', ['name' => 'Doppelt', 'email' => 'v@example.org', 'passwort' => 'veranst123'], $admin);
pruefe($s === 409, 'doppelte E-Mail abgewiesen');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'v@example.org', 'passwort' => 'veranst123']);
pruefe($s === 200 && $d['konto']['bedingungen'] === false && count($d['konto']['sparten']) === 1, 'Veranstalter-Anmeldung (vom Admin angelegt: eigene Sparte, Bedingungen offen)');
$vTok = $d['token'];
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'X', 'datum' => null], $vTok);
pruefe($s === 403 && $d['fehler'] === 'bedingungen', 'ohne Zustimmung zu den Nutzungsbedingungen kein Turnier');
[$s, $d] = rufe($api, 'POST', 'konto.bedingungen', ['zustimmung' => true], $vTok);
pruefe($s === 400, 'Bedingungen: „mindestens 18“ fehlt');
[$s, $d] = rufe($api, 'POST', 'konto.bedingungen', ['zustimmung' => true, 'volljaehrig' => true], $vTok);
pruefe($s === 200 && $d['bedingungen'] === true, 'Bedingungen angenommen');
[$s, $d] = rufe($api, 'GET', 'konten', null, $vTok);
pruefe($s === 403, 'Veranstalter darf keine Konten sehen');
[$s, $d] = rufe($api, 'GET', 'konten', null, $admin);
pruefe($s === 200 && count($d['konten']) === 2 && $d['konten'][1]['letzteAnmeldung'] !== null, 'Admin sieht Konten mit letzter Anmeldung');
[$s, $d] = rufe($api, 'GET', 'ich', null, $vTok);
pruefe($s === 200 && $d['rolle'] === 'veranstalter', 'ich: Rolle Veranstalter');

echo "Turnier\n";
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Vereinsmeisterschaft', 'datum' => '2027-01-15'], $vTok);
pruefe($s === 200 && preg_match('/^[A-HJKMNP-Z2-9]{8}$/', $d['turnier']['id']) === 1 && $d['turnier']['veranstalter'] === 'TTC Muster', 'Turnier angelegt, Kennung 8 Zeichen ohne Verwechsler');
pruefe(preg_match('/^[0-9]{4}$/', $d['leitung']['code'] ?? '') === 1 && $d['leitung']['rolle'] === 'leitung' && $d['leitung']['name'] === 'TTC Muster', 'Leitungskennung für das Konto angelegt');
$tid = $d['turnier']['id'];
$vLeitung = $d['token'];
$kontoKennung = $d['leitung']['code'];
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'X', 'datum' => null]);
pruefe($s === 401, 'Turnier anlegen ohne Anmeldung abgewiesen');
[$s, $d] = rufe($api, 'GET', 'turnier', null, null, ['id' => $tid]);
pruefe($s === 200 && $d['turnier']['name'] === 'Vereinsmeisterschaft' && !array_key_exists('rechte', $d['turnier']), 'Turnier öffentlich abrufbar, ohne Rechte-Angabe');
[$s, $d] = rufe($api, 'GET', 'turnier', null, $vTok, ['id' => $tid]);
pruefe($s === 200 && $d['turnier']['rechte'] === 'leitung', 'Eigentümer-Konto: Rechte = leitung');
[$s, $d] = rufe($api, 'GET', 'turnier', null, $admin, ['id' => $tid]);
pruefe($s === 200 && $d['turnier']['rechte'] === 'leitung', 'Administrator: Rechte = leitung');
[$s, $d] = rufe($api, 'GET', 'turnier', null, null, ['id' => 'gibtsnicht']);
pruefe($s === 404, 'unbekanntes Turnier: 404');
[$s, $d] = rufe($api, 'GET', 'turniere', null, $vTok);
pruefe(count($d['turniere']) === 1, 'Konto sieht eigenes Turnier');
[$s, $d] = rufe($api, 'GET', 'turniere', null, $admin, ['alle' => '1']);
pruefe(count($d['turniere']) === 1, 'Admin sieht alle Turniere');
// Weitere Leitungskennung mit Namen
[$s, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'leitung', 'bezug' => 'l-max', 'name' => 'Max']]], $vLeitung);
$maxKennung = '';
foreach ($d['codes'] ?? [] as $c) {
    if ($c['bezug'] === 'l-max') {
        $maxKennung = $c['code'];
    }
}
pruefe($s === 200 && preg_match('/^[0-9]{4}$/', $maxKennung) === 1 && $d['codes'][0]['rolle'] === 'leitung', 'zweite Leitungskennung angelegt');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '00000000']);
pruefe($s === 401, 'falsche Kennung');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => substr($maxKennung, 0, 4) . ' ' . substr($maxKennung, 4)]);
pruefe($s === 200 && $d['rolle'] === 'leitung' && $d['name'] === 'Max', 'Leitungszugang mit Kennung (Leerzeichen erlaubt), Name von der Kennung');
$leitung = $d['token'];
[$s, $d] = rufe($api, 'GET', 'turnier', null, $leitung, ['id' => $tid]);
pruefe($d['turnier']['rechte'] === 'leitung', 'Leitungskennung: Rechte = leitung');
[$s, $d] = rufe($api, 'POST', 'code.entfernen', ['turnier' => $tid, 'rolle' => 'leitung', 'bezug' => 'l-max'], $leitung);
pruefe($s === 200, 'Leitungskennung entfernt');
[$s, $d] = rufe($api, 'GET', 'turnier', null, $leitung, ['id' => $tid]);
pruefe($d['turnier']['rechte'] === null, 'Anmeldung mit entfernter Kennung hat keine Rechte mehr');
[$s, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'leitung', 'bezug' => 'l-max', 'name' => 'Max']]], $vLeitung);
foreach ($d['codes'] as $c) {
    if ($c['bezug'] === 'l-max') {
        $maxKennung = $c['code'];
    }
}
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung]);
$leitung = $d['token'];
[$s, $d] = rufe($api, 'POST', 'code.sperren', ['turnier' => $tid, 'rolle' => 'leitung', 'bezug' => 'l-max', 'gesperrt' => true], $leitung);
pruefe($s === 200 && $d['code']['gesperrt'] === true, 'Leitungskennung gesperrt');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung]);
pruefe($s === 401, 'gesperrte Leitungskennung gilt nicht');
rufe($api, 'POST', 'code.sperren', ['turnier' => $tid, 'rolle' => 'leitung', 'bezug' => 'l-max', 'gesperrt' => false], $vLeitung);
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung]);
$leitung = $d['token'];
pruefe($s === 200, 'entsperrt: Zugang wieder möglich');

echo "Ereignisse\n";
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('e-0000001')]], null, ['turnier' => $tid]);
pruefe($s === 401, 'Senden ohne Anmeldung abgewiesen');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('e-0000001')]], $admin, ['turnier' => $tid]);
pruefe($s === 403, 'Admin ohne Turnierzugang darf nicht schreiben');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('e-0000001'), ereignis('e-0000002', 'test.notiz', ['leer' => new stdClass(), 'liste' => []])]], $leitung, ['turnier' => $tid]);
pruefe($s === 200 && count($d['angenommen']) === 2 && $d['angenommen'][1]['seq'] > $d['angenommen'][0]['seq'], 'zwei Ereignisse angenommen, Laufnummer steigt');
$seq1 = $d['angenommen'][0]['seq'];
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('e-0000001'), ereignis('e-0000003')]], $vLeitung, ['turnier' => $tid]);
pruefe($s === 200 && $d['angenommen'][0]['seq'] === $seq1, 'erneutes Senden: gleiche Laufnummer (keine Doppelung)');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [['id' => 'kurz', 'art' => 'x', 'daten' => [], 'zeit' => 'nie', 'geraet' => 'g']]], $leitung, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'ungültiges Ereignis einzeln abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('e-0000009', 'test.notiz', ['text' => str_repeat('x', 20000)])]], $leitung, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'zu großes Ereignis einzeln abgelehnt');
[$s, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe($s === 200 && $d['ereignisse'] === [] && $d['fenster'] === 'vor' && isset($d['filter']), 'Zuschauer vor dem Start: keine Einträge (0.24)');
gestartet($api, $tid, $leitung);
[$s, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe($s === 200 && count($d['ereignisse']) === 4 && $d['mehr'] === false && $d['sicht'] === 'zuschauer' && $d['fenster'] === 'offen' && !isset($d['filter']), 'Abholen öffentlich, 4 Ereignisse');
pruefe($d['ereignisse'][0]['autor'] === ['rolle' => 'leitung', 'name' => ''], 'Zuschauer sehen keine Namen der Eintragenden');
[$s, $d] = rufe($api, 'GET', 'events', null, $leitung, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'voll' && $d['ereignisse'][0]['autor'] === ['rolle' => 'leitung', 'name' => 'Max'], 'Autor vom Server gesetzt');
pruefe($d['ereignisse'][2]['autor']['name'] === 'TTC Muster', 'Veranstalter schreibt als Leitung mit eigenem Namen');
$roh = json_encode($api->bearbeiten(new Anfrage('GET', 'events', ['turnier' => $tid, 'ab' => '0']))->daten);
pruefe(str_contains($roh, '"leer":{}') && str_contains($roh, '"liste":[]'), 'leere Objekte und Listen bleiben erhalten');
[$s, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => (string)$seq1]);
pruefe(count($d['ereignisse']) === 3, 'Abholen ab Laufnummer');

$viele = [];
for ($i = 0; $i < 200; $i++) {
    $viele[] = ereignis(sprintf('m-%08d', $i));
}
rufe($api, 'POST', 'events', ['ereignisse' => $viele], $leitung, ['turnier' => $tid]);
[$s, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe(count($d['ereignisse']) === 200 && $d['mehr'] === true, 'Abholen begrenzt auf 200, „mehr“ gesetzt');
$viele[] = ereignis('m-zuviel01');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => $viele], $leitung, ['turnier' => $tid]);
pruefe($s === 400, 'mehr als 200 Ereignisse je Aufruf abgewiesen');

echo "Sicherheit\n";
for ($i = 0; $i < 30; $i++) {
    rufe($api, 'GET', 'turnier', null, null, ['id' => sprintf('%08d', 20000000 + $i)], '10.8.8.8');
}
[$s, $d] = rufe($api, 'GET', 'turnier', null, null, ['id' => '20000099'], '10.8.8.8');
pruefe($s === 429, 'Durchprobieren von Turnierkennungen wird gebremst');
[$s, $d] = rufe($api, 'GET', 'turnier', null, null, ['id' => $tid], '10.8.8.8');
pruefe($s === 200, 'bekannte Turniere bleiben trotz Bremse erreichbar (Hallen-WLAN)');
[$s, $d] = rufe($api, 'GET', 'turnier', null, null, ['id' => '20000098'], '10.8.8.9');
pruefe($s === 404, 'andere Anschlüsse sind nicht betroffen');
// IPv6: alle Adressen eines /64 zählen zusammen
for ($i = 0; $i < 30; $i++) {
    rufe($api, 'GET', 'turnier', null, null, ['id' => sprintf('%08d', 21000000 + $i)], '2001:db8:1:2::' . dechex($i + 1));
}
[$s] = rufe($api, 'GET', 'turnier', null, null, ['id' => '21000099'], '2001:db8:1:2:ffff::1');
pruefe($s === 429, 'IPv6-Adressen desselben /64 zählen zusammen');
[$s] = rufe($api, 'GET', 'turnier', null, null, ['id' => '21000099'], '2001:db8:1:3::1');
pruefe($s === 404, 'anderes /64 ist nicht betroffen');
// Vierstellige PINs durchprobieren: falsche werden ab sechs je Anschluss abgewiesen, richtige kommen immer durch
for ($i = 0; $i < 30; $i++) {
    rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '9999'], null, [], '10.8.8.7');
}
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '9999'], null, [], '10.8.8.7');
pruefe($s === 429, 'falsche vierstellige PINs nach sechs Fehlversuchen je Anschluss gebremst');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung], null, [], '10.8.8.7');
pruefe($s === 200, 'richtige PIN trotz Bremse angenommen (kein Aussperren der Halle)');
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '9999'], null, [], '10.8.8.7');
pruefe($s === 429, 'richtige PIN setzt Fehlversuchslimit nicht zurück');
for ($i = 0; $i < 201; $i++) {
    rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '9999'], null, [], '10.8.' . ($i % 20) . '.' . intdiv($i, 20));
}
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '9999'], null, [], '10.8.100.100');
pruefe($s === 429, 'nach 30 Fehlversuchen je Turnier sind nur noch richtige PINs möglich');
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung], null, [], '10.8.100.100');
pruefe($s === 200, 'richtige PIN auch nach turnierweiter Drosselung');
for ($i = 0; $i < 10; $i++) {
    rufe($api, 'POST', 'login', ['email' => 'v@example.org', 'passwort' => 'falsch'], null, [], '10.9.9.9');
}
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'v@example.org', 'passwort' => 'veranst123'], null, [], '10.9.9.9');
pruefe($s === 429, 'nach 10 Fehlversuchen gebremst');
$zeit += 16 * 60;
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'v@example.org', 'passwort' => 'veranst123'], null, [], '10.9.9.9');
pruefe($s === 200, 'nach 15 Minuten wieder möglich');
[$s, $d] = rufe($api, 'POST', 'konto.sperren', ['id' => $vId, 'gesperrt' => true], $admin);
pruefe($s === 200 && $d['konto']['gesperrt'] === true, 'Veranstalter gesperrt');
[$s, $d] = rufe($api, 'GET', 'turniere', null, $vTok);
pruefe($s === 401 || $s === 403, 'gesperrtes Konto: Sitzung ungültig');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'v@example.org', 'passwort' => 'veranst123']);
pruefe($s === 403 && $d['fehler'] === 'gesperrt', 'gesperrtes Konto kann sich nicht anmelden');
[$s, $d] = rufe($api, 'POST', 'konto.sperren', ['id' => $vId, 'gesperrt' => false], $admin);
pruefe($s === 200, 'Sperre aufgehoben');
[$s, $d] = rufe($api, 'POST', 'passwort.aendern', ['alt' => 'geheim123', 'neu' => 'neuesPasswort1'], $admin);
pruefe($s === 200, 'Passwort geändert');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'neuesPasswort1']);
pruefe($s === 200, 'Anmeldung mit neuem Passwort');
$zeit += 31 * 24 * 3600;
[$s, $d] = rufe($api, 'GET', 'ich', null, $leitung);
pruefe($s === 401, 'Sitzung läuft nach 30 Tagen ab');
[$s, $d] = rufe($api, 'GET', 'unbekannt');
pruefe($s === 404, 'unbekannte Route: 404');
$a = $api->bearbeiten(new Anfrage('POST', 'login', [], ['__ungueltig' => true]));
pruefe($a->status === 400, 'kaputtes JSON: 400');


echo "Etappe 2b: Registrierung\n";
$mailer = new TestMailer();
$api = neueApi($mailer);
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[$s, $d] = rufe($api, 'GET', 'info');
pruefe($d['registrierung'] === true && $d['mail'] === true && $d['version'] === '0.25.0' && $d['nachrichten'] === true && $d['sparten'] === true && $d['aufgaben'] === true && $d['anmeldung'] === true && $d['codes'] === true && $d['kennungen'] === true, 'info: Registrierung, Mail, Codes und Kennungen bereit');
$probe = ['name' => 'Probe', 'email' => 'probe@example.org', 'passwort' => 'probepass1', 'volljaehrig' => true, 'bedingungen' => true];
[, $aufgabe] = rufe($api, 'GET', 'registrieraufgabe');
pruefe($aufgabe['bits'] === 17, 'K6: 17 führende Nullbits sind der Standard');
for ($schwacherNonce = 0; ; $schwacherNonce++) {
    $p = hexdec(substr(hash('sha256', $aufgabe['aufgabe'] . ':' . $schwacherNonce), 0, 6));
    if (($p >> 12) === 0 && ($p >> 7) !== 0) break;
}
[$s] = rufe($api, 'POST', 'registrierlink', ['email' => $probe['email'], 'aufgabe' => $aufgabe['aufgabe'], 'nonce' => $schwacherNonce]);
pruefe($s === 400, 'K6: zwölf Nullbits genügen bei Schwierigkeit 17 nicht');
[$s] = rufe($api, 'POST', 'registrieren', $probe, null, [], '10.11.0.1');
pruefe($s === 400, 'F-019: ohne bestätigte Adresse kein Konto und keine Sitzung');
for ($n = 0; $n < 16; $n++) {
    [$s] = rufe($api, 'POST', 'registrierlink', ['email' => $probe['email'], 'aufgabe' => 'ungültig', 'nonce' => 0], null, [], '10.11.0.1');
    pruefe($s === 400, 'Ungültige Rechenaufgabe verbraucht das Kontingent des Anschlusses nicht');
}
[$s] = rufe($api, 'POST', 'registrierlink', ['email' => $probe['email']] + botAufgabe($api, '10.11.0.1'), null, [], '10.11.0.1');
pruefe($s === 200, 'Gültiger Nachweis funktioniert im selben Netz nach ungültigen Anfragen');
preg_match('~#/aktivieren/([a-f0-9]{64})~', mailAn($mailer, $probe['email'])->text, $treffer);
[$s, $d] = rufe($api, 'POST', 'registrieren', $probe + ['nachweis' => $treffer[1], 'einladung' => ['ungueltig']], null, [], '10.11.0.1');
pruefe($s === 400 && $d['fehler'] === 'ungueltig', 'Einladung muss eine Zeichenkette sein');
[$s] = rufe($api, 'POST', 'registrierlink', ['email' => $probe['email']] + botAufgabe($api, '10.11.0.1'), null, [], '10.11.0.1');
pruefe($s === 429, 'F-023: Neuversand innerhalb von 15 Minuten begrenzt');
[$s] = rufe($api, 'POST', 'registrieren', array_merge($probe, ['email' => 'andere@example.org', 'nachweis' => $treffer[1]]), null, [], '10.11.0.1');
pruefe($s === 400, 'F-018: Bestätigung ist an die Empfängeradresse gebunden');
[$s, $d] = registrierungMitMail($api, ['name' => 'TSV Nord', 'email' => 'Nord@Example.org', 'passwort' => 'nordpass1', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.1.0.1');
pruefe($s === 200 && strlen($d['token']) === 64 && $d['konto']['rolle'] === 'veranstalter' && $d['konto']['email'] === 'nord@example.org', 'Registrierung legt Veranstalter an und meldet an');
$nordTok = $d['token'];
$w = mailAn($mailer, 'nord@example.org');
pruefe($w !== null && str_contains($w->text, 'https://example.org/tt/') && $w->antwortAn === 'betreiber@example.org', 'Willkommensmail mit Link, Antwort an Betreiber');
$i = mailAn($mailer, 'betreiber@example.org');
pruefe($i !== null && str_contains($i->betreff, 'TSV Nord') && str_contains($i->text, 'nord@example.org'), 'Info-Mail an den Administrator');
[$s, $d] = registrierungMitMail($api, ['name' => 'Doppelt', 'email' => 'nord@example.org', 'passwort' => 'nordpass1', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.1.0.2');
pruefe($s === 400 && $d['fehler'] === 'ungueltig', 'Verbrauchter Nachweis kann kein zweites Konto für dieselbe Adresse anlegen');
$zeit += 901;
$vorher = count($mailer->mails);
[$s, $d] = registrierungMitMail($api, ['name' => 'Doppelt', 'email' => 'nord@example.org', 'passwort' => 'nordpass1', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.1.0.2');
pruefe(count($mailer->mails) === $vorher + 1 && $s === 409 && $d['fehler'] === 'konflikt',
    'Ein frischer Nachweis wird verschickt, die doppelte Registrierung anschließend abgewiesen');
[$s, $d] = registrierungMitMail($api, ['name' => 'Bot', 'email' => 'bot@example.org', 'passwort' => 'botpass12', 'website' => 'http://spam', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.1.0.3');
pruefe($s === 400, 'Fangfeld ausgefüllt: abgewiesen');
[$s, $d] = registrierungMitMail($api, ['name' => 'Kurz', 'email' => 'kurz@example.org', 'passwort' => 'kurz', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.1.0.4');
pruefe($s === 400, 'zu kurzes Passwort bei Registrierung');
for ($n = 1; $n <= 5; $n++) {
    [$s, $d] = registrierungMitMail($api, ['name' => "Massen {$n}", 'email' => "m{$n}@example.org", 'passwort' => 'massen123', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.1.9.9');
}
[$s, $d] = registrierungMitMail($api, ['name' => 'Massen 6', 'email' => 'm6@example.org', 'passwort' => 'massen123', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.1.9.9');
pruefe($s === 429, 'höchstens 5 neue Konten je Stunde und Anschluss');
$zeit += 3601;
[$s, $d] = registrierungMitMail($api, ['name' => 'Massen 6', 'email' => 'm6@example.org', 'passwort' => 'massen123', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.1.9.9');
pruefe($s === 200, 'nach einer Stunde wieder möglich');

echo "Etappe 2b: Passwort vergessen\n";
$vorher = count($mailer->mails);
[$s, $d] = rufe($api, 'POST', 'passwort.vergessen', ['email' => 'niemand@example.org'], null, [], '10.2.0.1');
pruefe($s === 200 && count($mailer->mails) === $vorher, 'unbekannte Adresse: gleiche Antwort, keine Mail');
[$s, $d] = rufe($api, 'POST', 'passwort.vergessen', ['email' => 'NORD@example.org'], null, [], '10.2.0.1');
$r = mailAn($mailer, 'nord@example.org');
preg_match('~#/zuruecksetzen/([a-f0-9]{64})~', $r->text, $treffer);
pruefe($s === 200 && isset($treffer[1]), 'Mail mit Link zum Zurücksetzen');
$schl = $treffer[1] ?? '';
[$s, $d] = rufe($api, 'POST', 'passwort.zuruecksetzen', ['schluessel' => str_repeat('a', 64), 'neu' => 'neuNord123'], null, [], '10.2.0.1');
pruefe($s === 401, 'falscher Schlüssel abgewiesen');
[$s, $d] = rufe($api, 'POST', 'passwort.zuruecksetzen', ['schluessel' => $schl, 'neu' => 'neuNord123'], null, [], '10.2.0.1');
pruefe($s === 200 && strlen($d['token']) === 64, 'Passwort zurückgesetzt, neu angemeldet');
$nordTok2 = $d['token'];
[$s, $d] = rufe($api, 'GET', 'ich', null, $nordTok);
pruefe($s === 401, 'alte Sitzungen nach dem Zurücksetzen beendet');
[$s, $d] = rufe($api, 'POST', 'passwort.zuruecksetzen', ['schluessel' => $schl, 'neu' => 'nochmal123'], null, [], '10.2.0.1');
pruefe($s === 401, 'Link nur einmal nutzbar');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'nord@example.org', 'passwort' => 'neuNord123']);
pruefe($s === 200, 'Anmeldung mit neuem Passwort');
rufe($api, 'POST', 'passwort.vergessen', ['email' => 'nord@example.org'], null, [], '10.2.0.2');
preg_match('~#/zuruecksetzen/([a-f0-9]{64})~', mailAn($mailer, 'nord@example.org')->text, $treffer);
$zeit += 3601;
[$s, $d] = rufe($api, 'POST', 'passwort.zuruecksetzen', ['schluessel' => $treffer[1], 'neu' => 'spaeter123'], null, [], '10.2.0.2');
pruefe($s === 401, 'Link nach einer Stunde abgelaufen');

echo "Etappe 2b/4b: Leitungskennungen und Einstellungen\n";
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Herbstturnier', 'datum' => '2026-11-20'], $nordTok2);
pruefe($s === 200, 'Turnier angelegt');
$hid = $d['turnier']['id'];
$hLeitung = $d['token'];
$hKennung = $d['leitung']['code'];
[$s, $d] = rufe($api, 'GET', 'codes', null, $hLeitung, ['turnier' => $hid]);
pruefe($s === 200 && count($d['codes']) === 1 && $d['codes'][0]['rolle'] === 'leitung' && $d['codes'][0]['name'] === 'TSV Nord', 'Leitungskennung des Kontos in der Liste');
[$s, $d] = rufe($api, 'POST', 'code.entfernen', ['turnier' => $hid, 'rolle' => 'leitung', 'bezug' => $d['codes'][0]['bezug']], $hLeitung);
pruefe($s === 409, 'letzte Leitungskennung lässt sich nicht entfernen');
[$s, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $hid, 'eintraege' => [['rolle' => 'leitung', 'bezug' => 'l-jana', 'name' => 'Jana']]], $hLeitung);
$janaKennung = '';
foreach ($d['codes'] as $c) {
    if ($c['bezug'] === 'l-jana') {
        $janaKennung = $c['code'];
    }
}
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $hid, 'code' => $janaKennung]);
pruefe($s === 200 && $d['rolle'] === 'leitung' && $d['name'] === 'Jana', 'Zugang mit Leitungskennung');
$jana = $d['token'];
[$s, $d] = rufe($api, 'GET', 'turnier.einstellungen', null, $jana, ['id' => $hid]);
pruefe($s === 200 && !isset($d['leitungsCode']) && $d['sicherungAn'] === ['nord@example.org'] && $d['sicherungTakt'] === 30, 'Leitung sieht Einstellungen, Empfänger = Konto-Mail, Takt 30');
[$s, $d] = rufe($api, 'GET', 'turnier.einstellungen', null, null, ['id' => $hid]);
pruefe($s === 401, 'Zuschauer sieht die Einstellungen nicht');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'm1@example.org', 'passwort' => 'massen123']);
$fremd = $d['token'];
[$s, $d] = rufe($api, 'GET', 'turnier.einstellungen', null, $fremd, ['id' => $hid]);
pruefe($s === 403, 'fremdes Konto sieht die Einstellungen nicht');
[$s, $d] = rufe($api, 'GET', 'codes', null, $fremd, ['turnier' => $hid]);
pruefe($s === 403, 'fremdes Konto sieht die Kennungen nicht');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123']);
$admin2 = $d['token'];
[$s, $d] = rufe($api, 'GET', 'codes', null, $admin2, ['turnier' => $hid]);
pruefe($s === 200 && count($d['codes']) === 2, 'Administrator sieht die Kennungen');
[$s, $d] = rufe($api, 'POST', 'code.neu', ['turnier' => $hid, 'rolle' => 'leitung', 'bezug' => 'l-jana'], $hLeitung);
pruefe($s === 200 && $d['code']['code'] !== $janaKennung, 'neue Leitungskennung ausgegeben');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $hid, 'code' => $janaKennung]);
pruefe($s === 401, 'alte Kennung gilt nicht mehr');
[$s, $d] = rufe($api, 'GET', 'turnier.einstellungen', null, $jana, ['id' => $hid]);
pruefe($s === 401, 'Anmeldung mit der alten Kennung ist beendet');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $hid, 'code' => $hKennung]);
$jana = $d['token'];
pruefe($s === 200, 'Zugang mit der Kennung des Kontos');
[$s, $d] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $hid, 'sicherungAn' => ['a@example.org', 'b@example.org', 'c@example.org', 'd@example.org']], $jana);
pruefe($s === 400, 'höchstens 3 Empfänger');
[$s, $d] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $hid, 'sicherungTakt' => 20], $jana);
pruefe($s === 400, 'ungültiger Takt abgewiesen');

echo "Etappe 2b: Sicherung per Mail\n";
[$s, $d] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $hid, 'sicherungAn' => ['Leitung@Example.org', 'nord@example.org'], 'sicherungTakt' => 15], $jana);
pruefe($s === 403, 'Ab 0.17: fremde Empfänger nur mit Konto (nicht mit Leitungskennung)');
[$s, $d] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $hid, 'sicherungAn' => ['Leitung@Example.org', 'nord@example.org'], 'sicherungTakt' => 15], $hLeitung);
pruefe($s === 403, 'Ab 0.17: neue Sparte (unter 7 Tagen) nur an die eigenen Adressen');
[, $d] = rufe($api, 'GET', 'sparten', null, $admin2);
rufe($api, 'POST', 'sparte.anmeldung', ['id' => array_values(array_filter($d['sparten'], fn($x) => $x['verein'] === 'TSV Nord'))[0]['id'], 'anmeldung' => 'frei'], $admin2);
[$s, $d] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $hid, 'sicherungAn' => ['Leitung@Example.org', 'nord@example.org'], 'sicherungTakt' => 15], $hLeitung);
pruefe($s === 200 && $d['sicherungAn'] === ['leitung@example.org', 'nord@example.org'] && $d['sicherungTakt'] === 15, 'Empfänger und Takt gespeichert');
pruefe($d['unbestaetigt'] === ['leitung@example.org'], 'Ab 0.17: fremde Adresse wartet auf Bestätigung, Konto-Adresse nicht');
$bm = mailAn($mailer, 'leitung@example.org');
preg_match('~#/sicherung/([A-Z0-9-]+)/([a-f0-9]{64})~', (string)$bm?->text, $treffer);
pruefe(($treffer[1] ?? '') === $hid, 'Bestätigungsmail mit Link an den neuen Empfänger');
[$s, $d] = rufe($api, 'POST', 'sicherung.bestaetigen', ['turnier' => $hid, 'schluessel' => str_repeat('a', 64)]);
pruefe($s === 410, 'falscher Bestätigungslink abgewiesen');
[$s, $d] = rufe($api, 'POST', 'sicherung.bestaetigen', ['turnier' => strtolower($hid), 'schluessel' => $treffer[2] ?? '']);
pruefe($s === 200 && $d['email'] === 'leitung@example.org', 'Empfänger bestätigt (Kennung ohne Groß/klein)');
[$s, $d] = rufe($api, 'GET', 'turnier.einstellungen', null, $jana, ['id' => $hid]);
pruefe($d['unbestaetigt'] === [] && $d['loeschenNach'] === 12 && $d['loeschungAm'] !== null, 'nach Bestätigung alle Empfänger aktiv; Löschfrist 12 Monate');
$vorher = count($mailer->mails);
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('s-0000001')]], $jana, ['turnier' => $hid]);
rufe($api, 'GET', 'events', null, null, ['turnier' => $hid, 'ab' => '0']);
pruefe(count($mailer->mails) === $vorher, 'vor Ablauf des Abstands keine Sicherung');
$zeit += 16 * 60;
rufe($api, 'GET', 'events', null, null, ['turnier' => $hid, 'ab' => '0']);
$sm = mailAn($mailer, 'leitung@example.org');
pruefe(count($mailer->mails) === $vorher + 2 && $sm !== null && $sm->anhangName !== null, 'nach 15 Minuten Sicherung an beide Empfänger, mit Anhang');
$inhalt = json_decode((string)$sm->anhangInhalt, true);
pruefe($inhalt['format'] === 'tt-turnier-sicherung' && count($inhalt['ereignisse']) === 1 && $inhalt['turnier']['id'] === $hid, 'Anhang ist eine gültige Sicherungsdatei');
pruefe(str_contains($sm->text, 'Herbstturnier') && str_contains($sm->text, 'Warum diese Mail'), 'Mailtext mit Übersicht und Erklärung');
$zeit += 16 * 60;
rufe($api, 'GET', 'events', null, null, ['turnier' => $hid, 'ab' => '0']);
pruefe(count($mailer->mails) === $vorher + 2, 'ohne Änderung keine weitere Sicherung');
rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $hid, 'sicherungTakt' => -1], $jana);
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('s-0000002')]], $jana, ['turnier' => $hid]);
$zeit += 61 * 60;
rufe($api, 'GET', 'events', null, null, ['turnier' => $hid, 'ab' => '0']);
pruefe(count($mailer->mails) === $vorher + 2, 'Takt „nur beim Abschluss“: keine Zwischensicherung');
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('s-0000003', 'turnier.abgeschlossen', [])]], $jana, ['turnier' => $hid]);
$sm = mailAn($mailer, 'leitung@example.org');
pruefe(count($mailer->mails) === $vorher + 4 && str_contains($sm->text, 'abgeschlossen'), 'Abschluss löst sofort eine Sicherung aus');
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('s-0000003', 'turnier.abgeschlossen', [])]], $jana, ['turnier' => $hid]);
pruefe(count($mailer->mails) === $vorher + 4, 'erneutes Senden des Abschlusses: keine doppelte Mail');
[$s, $d] = rufe($api, 'POST', 'turnier.sichern', ['turnier' => $hid], $jana);
pruefe($s === 200 && $d['gesendetAn'] === ['leitung@example.org', 'nord@example.org'] && count($mailer->mails) === $vorher + 6, '„Jetzt sichern“ sendet sofort');
[$s, $d] = rufe($api, 'POST', 'turnier.sichern', ['turnier' => $hid], null);
pruefe($s === 401, '„Jetzt sichern“ nur für die Leitung');
rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $hid, 'sicherungTakt' => 0], $jana);
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('s-0000004')]], $jana, ['turnier' => $hid]);
$zeit += 120 * 60;
rufe($api, 'GET', 'events', null, null, ['turnier' => $hid, 'ab' => '0']);
pruefe(count($mailer->mails) === $vorher + 6, 'Sicherung ausgeschaltet: keine Mail');

echo "Etappe 2b: Rückmeldung\n";
[$s, $d] = rufe($api, 'POST', 'rueckmeldung', ['art' => 'kontakt', 'text' => 'Hallo, eine Frage zum Turnier.'], null, [], '10.3.0.1');
pruefe($s === 400, 'ohne Anmeldung: Name und E-Mail nötig');
[$s, $d] = rufe($api, 'POST', 'rueckmeldung', ['art' => 'kontakt', 'text' => 'Hallo, eine Frage zum Turnier.', 'name' => 'Gast', 'email' => 'gast@example.org'], null, [], '10.3.0.1');
$rm = mailAn($mailer, 'betreiber@example.org');
pruefe($s === 200 && $rm->antwortAn === 'gast@example.org' && str_contains($rm->betreff, 'Kontakt'), 'Kontaktformular: Mail an Betreiber, Antwort an Absender');
[$s, $d] = rufe($api, 'POST', 'rueckmeldung', ['art' => 'fehler', 'text' => 'Knopf reagiert nicht'], $nordTok2, [], '10.3.0.2');
$rm = mailAn($mailer, 'betreiber@example.org');
pruefe($s === 200 && $rm->antwortAn === 'nord@example.org' && str_contains($rm->text, 'TSV Nord'), 'Fehlermeldung aus dem Konto');
[$s, $d] = rufe($api, 'POST', 'rueckmeldung', ['art' => 'egal', 'text' => 'xxxxxxxx'], $nordTok2, [], '10.3.0.2');
pruefe($s === 400, 'unbekannte Art abgewiesen');

echo "Etappe 2b: Konto löschen\n";
[$s, $d] = rufe($api, 'POST', 'konto.loeschen', ['passwort' => 'geheim123'], $admin2);
pruefe($s === 400, 'Administrator kann sich nicht löschen');
[$s, $d] = rufe($api, 'POST', 'konto.loeschen', ['passwort' => 'falsch'], $nordTok2);
pruefe($s === 401, 'Löschen mit falschem Passwort abgewiesen');
[$s, $d] = rufe($api, 'POST', 'konto.loeschen', ['passwort' => 'neuNord123'], $nordTok2);
pruefe($s === 409 && str_contains($d['meldung'], 'einzige Spartenleitung'), 'einzige Spartenleitung: Löschen nur mit Bestätigung');
[$s, $d] = rufe($api, 'POST', 'konto.loeschen', ['passwort' => 'neuNord123', 'sparteLoeschen' => true], $nordTok2);
pruefe($s === 200, 'eigenes Konto gelöscht');
[$s, $d] = rufe($api, 'GET', 'turnier', null, null, ['id' => $hid]);
pruefe($s === 404, 'Turniere des Kontos mitgelöscht');
[$s, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $hid, 'ab' => '0']);
pruefe($s === 404, 'Ereignisse mitgelöscht');
[$s, $d] = rufe($api, 'GET', 'turnier.einstellungen', null, $jana, ['id' => $hid]);
pruefe($s === 404, 'Leitungs-Sitzungen des Turniers ungültig');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'nord@example.org', 'passwort' => 'neuNord123']);
pruefe($s === 401, 'Anmeldung nach Löschung nicht mehr möglich');

echo "Etappe 2b: Löschung inaktiver Konten\n";
[$s, $d] = rufe($api, 'GET', 'konten', null, $admin2);
$vorherKonten = count($d['konten']);
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'm2@example.org', 'passwort' => 'massen123']);
rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Altes Turnier', 'datum' => null], $d['token']);
$vorher = count($mailer->mails);
$zeit += 336 * 86400;
rufe($api, 'GET', 'info');
$e = mailAn($mailer, 'm2@example.org');
pruefe($e !== null && str_contains($e->betreff, 'gelöscht') && count($mailer->mails) > $vorher, 'Erinnerung 30 Tage vor der Löschung');
pruefe(mailAn($mailer, 'admin@example.org') === null, 'Administrator bekommt keine Erinnerung');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'm3@example.org', 'passwort' => 'massen123']);
pruefe($s === 200, 'm3 meldet sich nach der Erinnerung an');
$zeit += 31 * 86400;
rufe($api, 'GET', 'info');
[$s, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123']);
$admin3 = $d['token'];
[$s, $d] = rufe($api, 'GET', 'konten', null, $admin3);
$mails = array_column($d['konten'], 'email');
pruefe(!in_array('m2@example.org', $mails, true) && in_array('m3@example.org', $mails, true) && in_array('admin@example.org', $mails, true), 'inaktive Konten gelöscht, angemeldete und Admin bleiben');
[$s, $d] = rufe($api, 'GET', 'turniere', null, $admin3, ['alle' => '1']);
pruefe(!in_array('Altes Turnier', array_column($d['turniere'], 'name'), true), 'Turniere gelöschter Konten entfernt');


echo "Etappe 3: Spieler- und Helfer-Codes\n";
$mailer = new TestMailer();
$api = neueApi($mailer);
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = registrierungMitMail($api, ['name' => 'TTC Nord', 'email' => 'nord@example.org', 'passwort' => 'nordnord1', 'volljaehrig' => true, 'bedingungen' => true]);
$vk = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Pokal', 'datum' => null], $vk);
$tid = $d['turnier']['id'];
$leit = $d['token'];
$leitKennung = $d['leitung']['code'];
[$s, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [
    ['rolle' => 'spieler', 'bezug' => 'sp1', 'name' => 'Anna A'],
    ['rolle' => 'spieler', 'bezug' => 'sp2', 'name' => 'Ben B'],
    ['rolle' => 'helfer', 'bezug' => 'h1', 'name' => 'Hilde'],
]], $leit);
$codes = [];
foreach ($d['codes'] ?? [] as $c) {
    if ($c['rolle'] !== 'leitung') {
        $codes[$c['bezug']] = $c['code'];
    }
}
pruefe($s === 200 && count($d['codes']) === 4 && count($codes) === 3 && count(array_unique($codes)) === 3 && !in_array($leitKennung, $codes, true) && preg_match('/^[0-9]{4}$/', $codes['sp1']) === 1, 'PINs angelegt, 4 Ziffern, eindeutig, nicht die Leitungskennung');
[$s, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'spieler', 'bezug' => 'sp1', 'name' => 'Anna Neu']]], $leit);
$sp1 = array_values(array_filter($d['codes'], fn($c) => $c['bezug'] === 'sp1'))[0];
pruefe($sp1['code'] === $codes['sp1'] && $sp1['name'] === 'Anna Neu', 'erneutes Anlegen: Code bleibt, Name aktualisiert');
[$s] = rufe($api, 'GET', 'codes', null, null, ['turnier' => $tid]);
pruefe($s === 401, 'Codes nur für die Leitung');

[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codes['sp1']]);
pruefe($s === 200 && $d['rolle'] === 'spieler' && $d['spieler'] === 'sp1' && $d['name'] === 'Anna Neu', 'Zugang mit Spieler-Code');
$tokSp = $d['token'];
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codes['h1']]);
pruefe($s === 200 && $d['rolle'] === 'helfer', 'Zugang mit Helfer-Code');
$tokH = $d['token'];

// Separater Stationszugang – keinerlei normales Leitungs-/Spieler-Token.
[$s, $d] = rufe($api, 'POST', 'station.oeffnen', ['turnier' => $tid, 'code' => $codes['sp1'], 'modus' => 'spielfeld']);
pruefe($s === 403 && !isset($d['token']), 'Station: Spieler darf nicht freigeben');
[$s, $d] = rufe($api, 'POST', 'station.oeffnen', ['turnier' => $tid, 'code' => $codes['h1'], 'modus' => 'spielfeld']);
$station = $d['token'] ?? '';
pruefe($s === 200 && preg_match('/^st-[a-f0-9]{64}$/D', $station) === 1 && !isset($d['rolle']) && !isset($d['name']), 'Station: Helfer erhält nur Stationstoken');
[$s, $d] = rufe($api, 'GET', 'station.status', null, $station);
pruefe($s === 200 && $d['turnier'] === $tid && $d['modus'] === 'spielfeld' && $d['maxPause'] === null, 'Station: gebundener Modus und Turnier');
[$s] = rufe($api, 'GET', 'station.status', null, $tokH);
pruefe($s === 401, 'Station: gewöhnliches Helfertoken ist kein Stationstoken');
foreach (['codes', 'turnier', 'ich', 'events'] as $route) {
    [$s] = rufe($api, 'GET', $route, null, $station, ['turnier' => $tid, 'id' => $tid]);
    pruefe($s === 403, 'Station: allgemeine Route ' . $route . ' gesperrt');
}
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => []], $station, ['turnier' => $tid]);
pruefe($s === 403, 'Station: allgemeine Schreibroute gesperrt');
[$s] = rufe($api, 'POST', 'logout', [], $station);
pruefe($s === 403, 'Station: Abmeldung ohne Kennung gesperrt');
[$s] = rufe($api, 'POST', 'station.beenden', ['turnier' => $tid, 'code' => '00000000'], $station);
pruefe($s === 401, 'Station: falsche Kennung beendet nicht');
[$s] = rufe($api, 'POST', 'station.beenden', ['turnier' => $tid, 'code' => $codes['sp1']], $station);
pruefe($s === 403, 'Station: Spieler beendet nicht');
[$s] = rufe($api, 'GET', 'station.status', null, $station);
pruefe($s === 200, 'Station bleibt nach verweigertem Beenden aktiv');
[$s, $d] = rufe($api, 'POST', 'station.beenden', ['turnier' => $tid, 'code' => $codes['h1']], $station);
pruefe($s === 200 && ($d['ok'] ?? false) && !isset($d['token']), 'Station: Helfer beendet, kein normales Token');
[$s] = rufe($api, 'GET', 'station.status', null, $station);
pruefe($s === 401, 'Stationstoken widerrufen');
[$s] = rufe($api, 'POST', 'station.oeffnen', ['turnier' => $tid, 'code' => $codes['h1'], 'modus' => 'pausenraum', 'maxPause' => 15]);
pruefe($s === 403, 'Pausenstation: maximale Pause zunächst nur Leitung');
[$s] = rufe($api, 'POST', 'station.oeffnen', ['turnier' => $tid, 'code' => $leitKennung, 'modus' => 'pausenraum', 'maxPause' => 0]);
pruefe($s === 400, 'Pausenstation: ungültige Maximaldauer');
[$s, $d] = rufe($api, 'POST', 'station.oeffnen', ['turnier' => $tid, 'code' => $leitKennung, 'modus' => 'pausenraum', 'maxPause' => 15]);
$stationPause = $d['token'] ?? '';
pruefe($s === 200 && $d['maxPause'] === 15, 'Pausenstation: Leitung setzt Maximaldauer');
[$s, $d] = rufe($api, 'GET', 'station.status', null, $stationPause);
pruefe($s === 200 && $d['modus'] === 'pausenraum' && $d['maxPause'] === 15, 'Pausenstation: Maximaldauer serverseitig gespeichert');
[$s] = rufe($api, 'POST', 'station.beenden', ['turnier' => $tid, 'code' => $codes['h1']], $stationPause);
pruefe($s === 200, 'Pausenstation: Helfer kann beenden');

[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $leitKennung]);
pruefe($s === 200 && $d['rolle'] === 'leitung' && $d['name'] === 'TTC Nord', 'Leitungskennung: Name vom Konto');
[$s, $d] = rufe($api, 'GET', 'turnier', null, $tokSp, ['id' => $tid]);
pruefe($d['turnier']['rechte'] === 'spieler', 'Spielerkennung: Rechte = spieler');
[$s, $d] = rufe($api, 'GET', 'ich', null, $tokSp);
pruefe($d['spieler'] === 'sp1', 'ich: Spieler-ID');

$ev = fn(string $id, string $art) => ['id' => $id, 'art' => $art, 'daten' => ['spiel' => 'x'], 'zeit' => '2026-11-14T10:00:00Z', 'geraet' => 'geraet-1'];
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000001', 'spieler.angelegt')]], $tokSp, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Spieler darf keine Spieler anlegen');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000002', 'spiel.ergebnis'), $ev('e3-000003', 'spiel.angefochten')]], $tokSp, ['turnier' => $tid]);
pruefe($s === 200, 'Spieler darf Ergebnisse und Anfechtungen senden');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000004', 'spiel.bestaetigt')]], $tokH, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Helfer darf nur Ergebnisse senden');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000014', 'spiel.aufgerufen'), $ev('e3-000015', 'spiel.aufruf_zurueck')]], $tokH, ['turnier' => $tid]);
pruefe($s === 200, 'Helfer darf Spiele aufrufen');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000016', 'spiel.aufgerufen')]], $tokSp, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Spieler darf keine Spiele aufrufen');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000017', 'tisch.gesperrt')]], $tokH, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Helfer darf keine Tische sperren');
// Etappe 8: Vorplanen, Auslosung ändern, Rückgängig – nur Leitung
foreach (['spiel.geplant', 'auslosung.geaendert', 'eintrag.zurueckgenommen'] as $i => $art) {
    [$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e8-00000' . $i, $art)]], $tokH, ['turnier' => $tid]);
    pruefe(abgelehnt($s, $d), "Helfer darf kein $art senden");
    [$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e8-00001' . $i, $art)]], $tokSp, ['turnier' => $tid]);
    pruefe(abgelehnt($s, $d), "Spieler darf kein $art senden");
}
[$s, $d] = rufe($api, 'GET', 'events', null, $tokH, ['turnier' => $tid, 'ab' => '0']);
$autor = $d['ereignisse'][0]['autor'] ?? [];
pruefe($autor === ['rolle' => 'spieler', 'name' => 'Anna Neu', 'spieler' => 'sp1'], 'Autor mit Spieler-ID, gesetzt vom Server');

[$s, $d] = rufe($api, 'POST', 'code.neu', ['turnier' => $tid, 'rolle' => 'spieler', 'bezug' => 'sp1'], $leit);
pruefe($s === 200 && $d['code']['code'] !== $codes['sp1'], 'neuer Code ausgegeben');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000005', 'spiel.ergebnis')]], $tokSp, ['turnier' => $tid]);
pruefe($s === 401, 'alte Anmeldung endet mit neuem Code');
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codes['sp1']]);
pruefe($s === 401, 'alter Code gilt nicht mehr');
rufe($api, 'POST', 'code.sperren', ['turnier' => $tid, 'rolle' => 'spieler', 'bezug' => 'sp2', 'gesperrt' => true], $leit);
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codes['sp2']]);
pruefe($s === 401, 'gesperrter Code gilt nicht');
rufe($api, 'POST', 'code.entfernen', ['turnier' => $tid, 'rolle' => 'helfer', 'bezug' => 'h1'], $leit);
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000006', 'spiel.ergebnis')]], $tokH, ['turnier' => $tid]);
pruefe($s === 401, 'Helfer entfernt: Anmeldung endet');

echo "Paket 4b: Spieler mit Helfer-Recht, Konto-Einstellungen\n";
[$s, $d] = rufe($api, 'POST', 'code.helfer', ['turnier' => $tid, 'bezug' => 'sp2', 'helfer' => true], $leit);
pruefe($s === 200 && $d['code']['helfer'] === true && $d['code']['rolle'] === 'spieler', 'Spielerkennung bekommt Helfer-Recht');
[$s, $d] = rufe($api, 'POST', 'code.helfer', ['turnier' => $tid, 'bezug' => 'h-gibtsnicht', 'helfer' => true], $leit);
pruefe($s === 404, 'Helfer-Recht nur für vorhandene Spielerkennungen');
rufe($api, 'POST', 'code.sperren', ['turnier' => $tid, 'rolle' => 'spieler', 'bezug' => 'sp2', 'gesperrt' => false], $leit);
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codes['sp2']]);
pruefe($s === 200 && $d['rolle'] === 'spieler' && $d['helfer'] === true && $d['spieler'] === 'sp2', 'Zugang: Spieler mit Helfer-Recht');
$tokSH = $d['token'];
[$s, $d] = rufe($api, 'GET', 'ich', null, $tokSH);
pruefe($d['helfer'] === true, 'ich: Helfer-Recht');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000007', 'spiel.ergebnis')]], $tokSH, ['turnier' => $tid]);
[, $d] = rufe($api, 'GET', 'events', null, $tokSH, ['turnier' => $tid, 'ab' => '0']);
$letzt = $d['ereignisse'][count($d['ereignisse']) - 1]['autor'];
pruefe($s === 200 && $letzt === ['rolle' => 'spieler', 'name' => 'Ben B', 'spieler' => 'sp2', 'helfer' => true], 'Autor mit Helfer-Recht');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000018', 'spiel.aufgerufen'), $ev('e3-000019', 'spiel.bestaetigt')]], $tokSH, ['turnier' => $tid]);
pruefe($s === 200, 'Spieler mit Helfer-Recht: aufrufen und bestätigen');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000020', 'spieler.angelegt')]], $tokSH, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Spieler mit Helfer-Recht: keine Leitungsarten');
// Sende-Bremse: höchstens 60 Sendungen pro Minute je Kennung
$n429 = 0;
for ($i = 0; $i < 62; $i++) {
    [$s] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev(sprintf('e9-%06d', $i), 'spiel.aufruf_zurueck')]], $tokSH, ['turnier' => $tid]);
    if ($s === 429) $n429++;
}
pruefe($n429 > 0, 'Sende-Bremse für Helfer und Spieler greift');
$zeit += 61;
[$s, $d] = rufe($api, 'POST', 'code.helfer', ['turnier' => $tid, 'bezug' => 'sp2', 'helfer' => false], $leit);
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev('e3-000008', 'spiel.ergebnis')]], $tokSH, ['turnier' => $tid]);
pruefe($s === 401, 'Helfer-Recht entzogen: Anmeldung endet');
[$s, $d] = rufe($api, 'GET', 'konto.einstellungen', null, $vk);
pruefe($s === 200 && $d['klassen'] === [], 'Konto-Einstellungen: noch keine Klassen');
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['klassen' => ['Anfänger', ' Fortgeschritten ', 'Anfänger', '', 7]], $vk);
pruefe($s === 200 && $d['klassen'] === ['Anfänger', 'Fortgeschritten'], 'Klassen gespeichert, bereinigt');
[$s, $d] = rufe($api, 'GET', 'konto.einstellungen', null, $vk);
pruefe($d['klassen'] === ['Anfänger', 'Fortgeschritten'], 'Klassen abrufbar');
[$s] = rufe($api, 'GET', 'konto.einstellungen', null, $tokSp);
pruefe($s === 401, 'Konto-Einstellungen nur für Konten');
// Turnier löschen (DSGVO): nur Eigentümer/Admin mit Passwort, alles weg
[, $dl] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Löschtest', 'datum' => null], $vk);
$lid = $dl['turnier']['id'];
[$s] = rufe($api, 'POST', 'turnier.loeschen', ['turnier' => $lid, 'passwort' => 'veranst123'], $tokSp);
pruefe($s === 401, 'Turnier löschen: nicht mit Spielerkennung');
[$sr, $fremd] = registrierungMitMail($api, ['name' => 'Fremd', 'email' => 'fremd@example.org', 'passwort' => 'fremdfremd1', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.77.0.1');
[$s, $dd] = rufe($api, 'POST', 'turnier.loeschen', ['turnier' => $lid, 'passwort' => 'fremdfremd1'], $fremd['token'] ?? null);
pruefe($s === 403, 'Turnier löschen: nicht mit fremdem Konto');
[$s] = rufe($api, 'POST', 'turnier.loeschen', ['turnier' => $lid, 'passwort' => 'falsch'], $vk);
pruefe($s === 401, 'Turnier löschen: Passwort nötig');
[$s, $dd] = rufe($api, 'POST', 'turnier.loeschen', ['turnier' => $lid, 'passwort' => 'nordnord1'], $vk);
pruefe($s === 200, 'Turnier gelöscht');
[$s] = rufe($api, 'GET', 'turnier', null, null, ['id' => $lid]);
pruefe($s === 404, 'gelöschtes Turnier ist weg');
[$s] = rufe($api, 'GET', 'codes', null, $admin, ['turnier' => $lid]);
pruefe($s === 404, 'Kennungen des gelöschten Turniers sind weg');

echo "Etappe 3: Spielerpool und Übersicht\n";
[$s, $d] = rufe($api, 'POST', 'pool.speichern', ['spieler' => [
    ['id' => 'p1', 'vorname' => 'Anna', 'nachname' => 'A', 'verein' => 'TTC', 'ttr' => 1500, 'geschlecht' => 'w', 'jahrgang' => 1990, 'klasse' => 'B', 'fremd' => 'x'],
    ['id' => 'p2', 'vorname' => 'Ben', 'nachname' => 'B', 'verein' => 'TSV', 'ttr' => 99999],
]], $vk);
pruefe($s === 200 && count($d['spieler']) === 2 && $d['spieler'][1]['ttr'] === null && !isset($d['spieler'][0]['fremd']), 'Pool speichern, Felder geprüft');
rufe($api, 'POST', 'pool.speichern', ['spieler' => [['id' => 'p1', 'vorname' => 'Anna', 'nachname' => 'A', 'verein' => 'TTC Neu']]], $vk);
[, $d] = rufe($api, 'GET', 'pool', null, $vk);
pruefe(count($d['spieler']) === 2 && $d['spieler'][0]['verein'] === 'TTC Neu', 'Pool ändern');
[$s, $d] = rufe($api, 'POST', '…29195 tokens truncated…neu7@example.org']]], $lea);
pruefe($s === 200 && $s2 === 200 && mailAn($mailerS, 'neu7@example.org') !== null, 'Rückgabe von der Zentrale: Bestätigungsmail an neuen Empfänger');

echo "Paket 0.18a: SMTP, Warteschlange, Posteingang, Rundmail, Ergebnis-Mail, Verteiler\n";
// SMTP gegen einen kleinen Test-Server (eigener Prozess, ohne TLS)
$protokoll = tempnam(sys_get_temp_dir(), 'smtp');
$skript = '$s = stream_socket_server("tcp://127.0.0.1:0", $e, $t); echo stream_socket_get_name($s, false), "\n"; flush();'
    . '$c = stream_socket_accept($s, 10); $log = ""; $w = function($x) use ($c) { fwrite($c, $x . "\r\n"); };'
    . '$w("220 test ESMTP"); $daten = false;'
    . 'while (($z = fgets($c)) !== false) { $log .= $z;'
    . ' if ($daten) { if ($z === ".\r\n") { $daten = false; $w("250 angenommen"); } continue; }'
    . ' $b = strtoupper(substr(trim($z), 0, 4));'
    . ' if ($b === "EHLO") { fwrite($c, "250-test\r\n250 AUTH LOGIN\r\n"); }'
    . ' elseif ($b === "AUTH") { $w("334 VXNlcm5hbWU6"); $u = fgets($c); $log .= $u; $w("334 UGFzc3dvcmQ6"); $p = fgets($c); $log .= $p; $w(trim($p) === base64_encode("geheim") ? "235 ok" : "535 falsch"); }'
    . ' elseif ($b === "MAIL" || $b === "RCPT") { $w("250 ok"); }'
    . ' elseif ($b === "DATA") { $daten = true; $w("354 los"); }'
    . ' elseif ($b === "QUIT") { $w("221 tschuess"); break; } }'
    . 'file_put_contents(' . var_export($protokoll, true) . ', $log);';
$proz = proc_open([PHP_BINARY, '-r', $skript], [1 => ['pipe', 'w']], $rohre);
$adresse = trim((string)fgets($rohre[1]));
$port = (int)substr($adresse, strrpos($adresse, ':') + 1);
$smtp = new \TtTurnier\SmtpMailer('127.0.0.1', $port, 'tt@example.org', 'geheim', 'tt@example.org', 'keine');
$ok = $smtp->senden(new \TtTurnier\Mail('ziel@example.org', 'Grüße', "Zeile 1\n.Punkt am Anfang\nÄ"));
proc_close($proz);
$log = (string)file_get_contents($protokoll);
@unlink($protokoll);
pruefe($ok && str_contains($log, 'MAIL FROM:<tt@example.org>') && str_contains($log, 'RCPT TO:<ziel@example.org>') && str_contains($log, "Subject: =?UTF-8?Q?Gr=C3=BC=C3=9Fe?=")
    && str_contains($log, 'Content-Transfer-Encoding: base64') && !str_contains($log, 'geheim'), 'SMTP: Anmeldung, Umschlag, Betreff kodiert, Passwort nur Base64');
$kaputt = new \TtTurnier\SmtpMailer('127.0.0.1', 1, '', '', 'tt@example.org', 'keine', 'X', 1.0);
pruefe($kaputt->senden(new \TtTurnier\Mail('ziel@example.org', 'x', 'y')) === false && $kaputt->fehler() !== '', 'SMTP: nicht erreichbarer Server → false mit Fehlertext');
pruefe((new \TtTurnier\SmtpMailer('h', 465, 'u', 'p', 'tt@example.org'))->senden(new \TtTurnier\Mail("a@b.de\r\nRCPT TO:<x@y.de>", 'x', 'y')) === false, 'SMTP: Adresse mit Zeilenumbruch abgewiesen');

$mailer18 = new TestMailer();
$api = neueApi($mailer18);
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123']);
$adm = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Nikolaus-Cup', 'datum' => gmdate('Y-m-d', $zeit + 20 * 86400)], $adm);
$nt = $d['turnier']['id'];
rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $nt, 'offen' => true, 'schluss' => null, 'hinweis' => '', 'angaben' => [], 'ort' => '',
    'konkurrenzen' => [['id' => 'herren', 'name' => 'Herren', 'art' => 'einzel', 'max' => 1, 'startgeld' => null]], 'bank' => null], $adm);
$melden = function (string $vn, string $mail, bool $verteiler) use ($api, $nt, $mailer18): string {
    rufe($api, 'POST', 'anmeldung.senden', ['turnier' => $nt, 'vorname' => $vn, 'nachname' => 'Test', 'verein' => 'TV', 'email' => $mail,
        'konkurrenzen' => [['id' => 'herren']], 'volljaehrig' => true, 'datenschutz' => true, 'verteiler' => $verteiler], null, [], '10.18.0.' . strlen($vn));
    preg_match('~#/meldung/' . $nt . '/([a-f0-9]{64})~', mailAn($mailer18, $mail)?->text ?? '', $x);
    rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $nt, 'schluessel' => $x[1] ?? '']);
    return $x[1] ?? '';
};
$melden('Ole', 'ole@example.org', true);
$melden('Pia', 'pia@example.org', false);
$bestaetigt = mailAn($mailer18, 'ole@example.org');
pruefe(str_contains($bestaetigt->text, 'Ankündigungen künftiger Turniere: eingetragen') && str_contains($bestaetigt->text, '#/verteiler/ab/'), 'Anmeldung mit Häkchen „Verteiler“: Eintrag mit Abmeldelink');
pruefe(!str_contains(mailAn($mailer18, 'pia@example.org')->text, 'verteiler/ab'), 'ohne Häkchen kein Verteiler-Eintrag');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $adm, ['turnier' => $nt]);
$oleId = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Ole'))[0]['id'];
$piaId = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Pia'))[0]['id'];
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $nt, 'eintraege' => [
    ['rolle' => 'spieler', 'bezug' => $oleId, 'name' => 'Ole Test'], ['rolle' => 'spieler', 'bezug' => 'spx', 'name' => 'Xaver'],
    ['rolle' => 'helfer', 'bezug' => 'h-eva', 'name' => 'Eva'], ['rolle' => 'leitung', 'bezug' => 'l-lea', 'name' => 'Lea']]], $adm);
$kennung = [];
foreach ($d['codes'] as $c) {
    $kennung[$c['bezug']] = $c['code'];
}
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $nt, 'code' => $kennung[$oleId]]);
$oleTok = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $nt, 'code' => $kennung['spx']]);
$xTok = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $nt, 'code' => $kennung['h-eva']]);
$evaTok = $d['token'];
[$s, $d] = rufe($api, 'GET', 'nachrichten', null, $oleTok, ['turnier' => $nt]);
pruefe($s === 200 && $d['nachrichten'] === [] && $d['ungelesen'] === 0, 'Posteingang zuerst leer');
[$s] = rufe($api, 'GET', 'nachrichten', null, null, ['turnier' => $nt]);
pruefe($s === 401, 'Posteingang ohne Kennung: nicht angemeldet');
[$s] = rufe($api, 'POST', 'rundmail', ['turnier' => $nt, 'betreff' => 'Hallo', 'text' => 'Test', 'spieler' => [$oleId]], $oleTok);
pruefe($s === 403, 'Rundmail nur Turnierleitung');
[$s] = rufe($api, 'POST', 'rundmail', ['turnier' => $nt, 'betreff' => 'Hallo', 'text' => 'Test', 'spieler' => ['<script>']], $adm);
pruefe($s === 400, 'Rundmail: ungültige Spieler-ID abgewiesen');
[$s] = rufe($api, 'POST', 'rundmail', ['turnier' => $nt, 'betreff' => 'Hallo', 'text' => 'Test'], $adm);
pruefe($s === 400, 'Rundmail ohne Empfänger abgewiesen');
$vorher = count($mailer18->mails);
[$s, $d] = rufe($api, 'POST', 'rundmail', ['turnier' => $nt, 'betreff' => 'Beginn 10 Uhr', 'text' => "Bitte <b>pünktlich</b>.\nHalle 2", 'gruppe' => 'Herren',
    'spieler' => [$oleId, $piaId, 'spx'], 'helfer' => true, 'warteliste' => ['herren'], 'mail' => true], $adm);
pruefe($s === 200 && $d['postfach'] === 3 && $d['mails'] === 2 && count($mailer18->mails) === $vorher && $api->nachrichten->wartend($nt) === 2,
    'Rundmail: Posteingang für Kennungen (Ole, Xaver, Helferin), Mails an Online-Angemeldete in die Warteschlange');
[, $d] = rufe($api, 'GET', 'nachrichten', null, $oleTok, ['turnier' => $nt]);
pruefe($d['ungelesen'] === 1 && $d['nachrichten'][0]['titel'] === 'Beginn 10 Uhr' && $d['nachrichten'][0]['text'] === "Bitte <b>pünktlich</b>.\nHalle 2" && $d['nachrichten'][0]['von'] === 'Turnierleitung', 'Posteingang zeigt die Nachricht (Text unverändert, die App zeigt ihn als Text)');
[, $d] = rufe($api, 'GET', 'nachrichten', null, $evaTok, ['turnier' => $nt]);
pruefe($d['ungelesen'] === 1, 'Helferin bekommt die Nachricht');
[, $d2] = rufe($api, 'GET', 'nachrichten', null, $xTok, ['turnier' => $nt]);
[$s] = rufe($api, 'POST', 'nachrichten.gelesen', ['turnier' => $nt, 'bis' => $d2['nachrichten'][0]['id']], $oleTok);
[, $d] = rufe($api, 'GET', 'nachrichten', null, $oleTok, ['turnier' => $nt]);
pruefe($s === 200 && $d['ungelesen'] === 0, 'gelesen markieren (nur eigene)');
[, $d2] = rufe($api, 'GET', 'nachrichten', null, $xTok, ['turnier' => $nt]);
pruefe($d2['ungelesen'] === 1, 'andere Kennung bleibt ungelesen');
// 0.23: Zugang per Mail (Adresse nur für den Versand, nicht gespeichert)
$vorherMails = count($mailer18->mails);
$wartendVorher = $api->nachrichten->wartend(null);
[$s, $d] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => $oleId, 'email' => 'ole.eltern@example.org'], $adm);
$zm = mailAn($mailer18, 'ole.eltern@example.org');
pruefe($s === 200 && $zm !== null && count($mailer18->mails) === $vorherMails + 1 && str_contains($zm->text, 'https://example.org/tt/#/c/' . $nt . '/' . $kennung[$oleId])
    && str_contains($zm->text, $kennung[$oleId]) && str_contains($zm->text, 'Ole Test') && str_contains($zm->text, 'nicht gespeichert')
    && str_contains($zm->betreff, 'Dein Zugang'), 'Zugang per Mail: Link, Turnierkennung und vierstellige PIN');
pruefe($api->nachrichten->wartend(null) === $wartendVorher, 'Zugangsmail geht direkt, nichts in der Warteschlange');
$dbX = (fn() => $this->db)->call($api);
$gespeichert = 0;
foreach (['versuche' => 'schluessel', 'mail_warteschlange' => 'an', 'nachrichten' => 'text', 'codes' => 'name', 'ereignisse' => 'daten'] as $tab => $sp) {
    $gespeichert += (int)($dbX->eine("SELECT COUNT(*) AS n FROM gpt_$tab WHERE $sp LIKE ?", ['%ole.eltern%'])['n'] ?? 0);
}
pruefe($gespeichert === 0, 'Zugang per Mail: Adresse nirgends gespeichert (auch nicht in der Drosselung)');
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => $oleId, 'email' => 'x@example.org'], $oleTok);
pruefe($s === 403, 'Zugang per Mail nur Turnierleitung');
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => $oleId, 'email' => 'x@example.org'], $evaTok);
pruefe($s === 403, 'Zugang per Mail: Helfer dürfen es nicht');
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => $oleId, 'email' => 'x@example.org']);
pruefe($s === 401, 'Zugang per Mail: ohne Anmeldung abgewiesen');
foreach (['kein-mail', "a@example.org\r\nBcc: b@example.org", str_repeat('a', 250) . '@example.org', ''] as $falsch) {
    [$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => $oleId, 'email' => $falsch], $adm);
    pruefe($s === 400, 'Zugang per Mail: ungültige Adresse abgewiesen (' . substr(json_encode($falsch), 0, 24) . ')');
}
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => 'gibtsnicht', 'email' => 'x@example.org'], $adm);
pruefe($s === 404, 'Zugang per Mail: unbekannte Kennung');
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'kaiser', 'bezug' => $oleId, 'email' => 'x@example.org'], $adm);
pruefe($s === 400, 'Zugang per Mail: ungültige Rolle');
rufe($api, 'POST', 'code.sperren', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => 'spx', 'gesperrt' => true], $adm);
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => 'spx', 'email' => 'x@example.org'], $adm);
pruefe($s === 409, 'Zugang per Mail: gesperrte Kennung nicht');
rufe($api, 'POST', 'code.sperren', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => 'spx', 'gesperrt' => false], $adm);
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'helfer', 'bezug' => 'h-eva', 'email' => 'eva@example.org'], $adm);
pruefe($s === 200 && str_contains((string)mailAn($mailer18, 'eva@example.org')?->text, '(Helfer)'), 'Zugang per Mail für Helfer');
$n = 0;
for ($i = 0; $i < 4; $i++) {
    [$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => 'spx', 'email' => 'Viel@Example.org'], $adm);
    $n += $s === 200 ? 1 : ($s === 429 ? 100 : 1000);
}
pruefe($n === 103, 'Zugang per Mail: höchstens 3 je Kennung und Tag');
$n = 0;
foreach ([['helfer', 'h-eva', 'viel@example.org'], ['helfer', 'h-eva', 'viel+a@example.org'], ['leitung', 'l-lea', 'VIEL+b@example.org']] as [$r, $b, $an]) {
    [$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => $r, 'bezug' => $b, 'email' => $an], $adm);
    $n += $s === 200 ? 1 : ($s === 429 ? 100 : 1000);
}
pruefe($n === 102, 'Zugang per Mail: höchstens 5 je Adresse und Tag (auch mit „+Zusatz“ und Großschreibung)');
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => $oleId, 'email' => '"a,b@evil.org"@example.org'], $adm);
pruefe($s === 400, 'Zugang per Mail: Adressen mit Anführungszeichen abgewiesen');
rufe($api, 'POST', 'codes.anlegen', ['turnier' => $nt, 'eintraege' => [['rolle' => 'helfer', 'bezug' => 'h-link', 'name' => 'Konto gesperrt – www.evil.example']]], $adm);
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'helfer', 'bezug' => 'h-link', 'email' => 'opfer@example.org'], $adm);
pruefe($s === 400 && mailAn($mailer18, 'opfer@example.org') === null, 'Zugang per Mail: Name mit Link wird nicht verschickt');
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $nt, 'code' => $kennung['l-lea']]);
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => $oleId, 'email' => 'kennung-leitung@example.org'], $d['token']);
$zm = mailAn($mailer18, 'kennung-leitung@example.org');
pruefe($s === 200 && $zm !== null && $zm->antwortAn === null && str_contains($zm->text, 'Antworten erreichen den Betreiber') && str_contains($zm->text, '#/datenschutz'),
    'Zugang per Mail mit Leitungskennung: keine Antwortadresse der Leitung, Hinweis auf den Datenschutz');
[, $d] = rufe($api, 'GET', 'nachrichten', null, $adm, ['turnier' => $nt]);
pruefe($d['gesendet'] === true && str_contains($d['nachrichten'][0]['text'], 'Posteingang: 3 · E-Mails: 2') && $d['wartend'] === 2, 'Leitung mit Konto sieht „Gesendet“ und wartende Mails');
$n = $api->nachrichten->abarbeiten(25, 5.0);
$m = mailAn($mailer18, 'pia@example.org');
pruefe($n === 2 && $api->nachrichten->wartend($nt) === 0 && $m !== null && str_contains($m->betreff, 'Beginn 10 Uhr') && $m->antwortAn === 'admin@example.org', 'Warteschlange: Mails gesendet, Antwort an die Leitung');
// Drosselung: höchstens je_minute (Test: Standard 20)
for ($i = 0; $i < 25; $i++) {
    $api->nachrichten->vormerken("massen$i@example.org", 'x', 'y', null, 'test', $nt);
}
$n = $api->nachrichten->abarbeiten(100, 5.0);
pruefe($n === 18 && $api->nachrichten->wartend($nt) === 7, 'Drosselung: höchstens 20 Mails je Minute (2 schon gesendet)');
$zeit += 61;
pruefe($api->nachrichten->abarbeiten(100, 5.0) === 7, 'nach einer Minute geht der Rest raus');
// Wiederholung bei Fehlern
$wackel = new class implements \TtTurnier\Mailer {
    public int $n = 0;
    public function bereit(): bool { return true; }
    public function senden(\TtTurnier\Mail $m): bool { $this->n++; return false; }
};
$apiW = new Api((fn() => $this->db)->call($api), ['app_url' => 'https://example.org/tt', 'mail' => ['absender' => 'tt@example.org']], function () use (&$zeit) { global $zeit; return $zeit; }, $wackel);
$apiW->nachrichten->vormerken('fehl@example.org', 'x', 'y', null, 'test', $nt);
$apiW->nachrichten->abarbeiten(5, 2.0);
$apiW->nachrichten->abarbeiten(5, 2.0);
pruefe($wackel->n === 1 && $apiW->nachrichten->wartend($nt) === 1, 'Fehlschlag: erneuter Versuch erst nach Wartezeit');
for ($i = 0; $i < 8; $i++) {
    $zeit += 7 * 3600;
    $apiW->nachrichten->abarbeiten(5, 2.0);
}
pruefe($wackel->n === 6 && $apiW->nachrichten->wartend($nt) === 0, 'nach sechs Versuchen verworfen');
// Prüfung 0.18: Mails mit geheimen Links (Passwort, Bestätigung) kommen nicht in die Warteschlange
$apiW->mail('geheim@example.org', 'Passwort', 'Link: #/passwort/' . str_repeat('ab', 32));
$apiW->mail('offen@example.org', 'Info', 'Ohne Link');
pruefe($apiW->nachrichten->wartend(null) === 1, 'Mail mit geheimem Link wird nicht gespeichert, andere schon');
$zeit += 3600;
foreach (['zwei', 'drei', 'vier'] as $x) {
    $apiW->nachrichten->vormerken("$x@example.org", 'x', 'y', null, 'test', $nt);
}
$n0 = $wackel->n;
$apiW->nachrichten->abarbeiten(5, 2.0);
pruefe($wackel->n === $n0 + 1, 'nach einem Fehlschlag in dieser Anfrage kein weiterer Versuch');
for ($i = 0; $i < 3; $i++) {
    $apiW->nachrichten->abarbeiten(5, 2.0);
}
pruefe($wackel->n === $n0 + 3, 'nach drei Fehlschlägen in 10 Minuten fünf Minuten Pause für den ganzen Versand');
$zeit += 7 * 3600;
$apiW->nachrichten->abarbeiten(5, 2.0);
pruefe($wackel->n === $n0 + 4, 'nach der Pause geht es weiter');
$zeit += 301; // Pause für die folgenden Prüfungen ablaufen lassen
(fn() => $this->db->ausfuehren('DELETE FROM gpt_mail_warteschlange'))->call($api);
// Ergebnis-Mail
[$s] = rufe($api, 'POST', 'turnier.ergebnis', ['turnier' => $nt, 'liste' => 'Herren: 1. Ole', 'plaetze' => []], $adm);
pruefe($s === 409, 'Ergebnis-Mail erst nach dem Abschluss');
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('ab-000001', 'turnier.abgeschlossen', [])]], $adm, ['turnier' => $nt]);
[$s] = rufe($api, 'POST', 'turnier.ergebnis', ['turnier' => $nt, 'liste' => 'x', 'plaetze' => [['spieler' => $oleId, 'text' => str_repeat('a', 700)]]], $adm);
pruefe($s === 400, 'Ergebnis: zu langer Platzierungstext abgewiesen');
[$s] = rufe($api, 'POST', 'turnier.ergebnis', ['turnier' => $nt, 'liste' => 'x', 'plaetze' => []], $evaTok);
pruefe($s === 403, 'Ergebnis-Mail nur Leitung');
[$s, $d] = rufe($api, 'POST', 'turnier.ergebnis', ['turnier' => $nt, 'liste' => "Herren\n1. Ole Test\n2. Pia Test", 'plaetze' => [['spieler' => $oleId, 'text' => 'Herren: Platz 1'], ['spieler' => $piaId, 'text' => 'Herren: Platz 2']]], $adm);
$api->nachrichten->abarbeiten(25, 5.0);
$m = mailAn($mailer18, 'ole@example.org');
pruefe($s === 200 && $d['postfach'] === 1 && $d['mails'] === 2 && $d['verbleibend'] === 2 && str_contains($m->text, 'Herren: Platz 1') && !str_contains($m->text, 'Platz 2' . "\n\nHerren")
    && str_contains($m->text, '#/verteiler/' . $nt), 'Ergebnis-Mail: eigene Platzierung, Liste, Link zum Verteiler');
[, $d] = rufe($api, 'GET', 'nachrichten', null, $oleTok, ['turnier' => $nt]);
pruefe($d['nachrichten'][0]['art'] === 'ergebnis' && str_starts_with($d['nachrichten'][0]['text'], 'Herren: Platz 1'), 'Ergebnis im Posteingang');
rufe($api, 'POST', 'turnier.ergebnis', ['turnier' => $nt, 'liste' => 'x', 'plaetze' => []], $adm);
rufe($api, 'POST', 'turnier.ergebnis', ['turnier' => $nt, 'liste' => 'x', 'plaetze' => []], $adm);
[$s] = rufe($api, 'POST', 'turnier.ergebnis', ['turnier' => $nt, 'liste' => 'x', 'plaetze' => []], $adm);
pruefe($s === 429, 'Ergebnis-Mail höchstens dreimal je Turnier');
// Verteiler
[$s] = rufe($api, 'POST', 'verteiler.eintragen', ['turnier' => $nt, 'name' => 'Kai', 'email' => 'kai@example.org', 'datenschutz' => true], null, [], '10.18.1.1');
pruefe($s === 400, 'Verteiler: ohne „mindestens 18“ bzw. Einverständnis der Erziehungsberechtigten abgewiesen');
[$s] = rufe($api, 'POST', 'verteiler.eintragen', ['turnier' => $nt, 'name' => 'Kai', 'email' => 'kai@example.org', 'erziehungsberechtigte' => true, 'datenschutz' => true], null, [], '10.18.1.1');
$km = mailAn($mailer18, 'kai@example.org');
preg_match('~#/verteiler/b/([a-f0-9]{64})~', $km?->text ?? '', $vx);
pruefe($s === 200 && isset($vx[1]) && !str_contains($km->text, 'Kai'), 'Verteiler: Bestätigungsmail (ohne eingegebenen Namen)');
[, $d] = rufe($api, 'GET', 'sparten', null, $adm);
$sid = $d['sparten'][0]['id'];
[$s, $d] = rufe($api, 'GET', 'verteiler', null, $adm, ['sparte' => (string)$sid]);
$kai = array_values(array_filter($d['eintraege'], fn($x) => $x['email'] === 'kai@example.org'))[0];
pruefe($s === 200 && count($d['eintraege']) === 2 && $kai['bestaetigt'] === null && $kai['jugend'] === true, 'Liste der Spartenleitung: Ole bestätigt, Kai offen (unter 18)');
[$s] = rufe($api, 'GET', 'verteiler', null, $oleTok, ['sparte' => (string)$sid]);
pruefe($s === 401, 'Verteiler-Liste nur mit Konto der Spartenleitung');
[$s, $d] = rufe($api, 'POST', 'verteiler.bestaetigen', ['schluessel' => $vx[1]]);
pruefe($s === 200 && preg_match('/^[a-z2-9]{12}-[a-f0-9]{24}$/', $d['abmelden']), 'Verteiler bestätigt');
[$s] = rufe($api, 'POST', 'verteiler.bestaetigen', ['schluessel' => $vx[1]], null, [], '10.18.1.9');
pruefe($s === 410, 'Bestätigungslink gilt nur einmal');
[$s, $d] = rufe($api, 'POST', 'verteiler.senden', ['sparte' => $sid, 'betreff' => 'Neues Turnier', 'text' => 'Am 1. März'], $adm);
$api->nachrichten->abarbeiten(25, 5.0);
$km = mailAn($mailer18, 'kai@example.org');
preg_match('~#/verteiler/ab/([a-z0-9-]+)~', $km?->text ?? '', $ab);
pruefe($s === 200 && $d['mails'] === 2 && ($km->zusatz['List-Unsubscribe'] ?? '') !== '' && isset($ab[1]), 'Ankündigung an alle Bestätigten mit Abmeldelink');
[$s] = rufe($api, 'POST', 'verteiler.abmelden', ['kennung' => substr($ab[1], 0, -1) . 'x']);
pruefe($s === 410, 'gefälschter Abmeldelink abgewiesen');
[$s] = rufe($api, 'POST', 'verteiler.abmelden', ['kennung' => $ab[1]]);
[, $d] = rufe($api, 'GET', 'verteiler', null, $adm, ['sparte' => (string)$sid]);
pruefe($s === 200 && count($d['eintraege']) === 1, 'Abmelden löscht den Eintrag');
rufe($api, 'POST', 'verteiler.senden', ['sparte' => $sid, 'betreff' => 'Zwei', 'text' => 'zwei'], $adm);
rufe($api, 'POST', 'verteiler.senden', ['sparte' => $sid, 'betreff' => 'Drei', 'text' => 'drei'], $adm);
[$s] = rufe($api, 'POST', 'verteiler.senden', ['sparte' => $sid, 'betreff' => 'Vier', 'text' => 'vier'], $adm);
pruefe($s === 429, 'höchstens drei Ankündigungen je Tag');
// Kennung entfernen löscht ihren Posteingang, Turnier löschen alles
rufe($api, 'POST', 'code.entfernen', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => 'spx'], $adm);
$pdo18 = (fn() => $this->db)->call($api);
pruefe((int)$pdo18->eine("SELECT COUNT(*) AS n FROM gpt_nachrichten WHERE bezug = 'spx'")['n'] === 0, 'Kennung entfernt: Posteingang gelöscht');
$api->turnierEntfernen($nt);
pruefe((int)$pdo18->eine('SELECT COUNT(*) AS n FROM gpt_nachrichten WHERE turnier_id = ?', [$nt])['n'] === 0, 'Turnier gelöscht: Nachrichten gelöscht');

echo "Anmeldungen ohne E-Mail\n";
$mailfrei = new TestMailer();
$freieApi = neueApi($mailfrei, ['app_url' => '']);
[, $d] = rufe($freieApi, 'GET', 'info');
pruefe($d['anmeldung'] === true && $d['mail'] === false, 'Online-Anmeldung bleibt ohne Maildienst verfügbar');
rufe($freieApi, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = rufe($freieApi, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123']);
$freierAdmin = $d['token'];
[, $d] = rufe($freieApi, 'POST', 'turnier.anlegen', ['name' => 'Ohne E-Mail', 'datum' => gmdate('Y-m-d', $zeit + 30 * 86400)], $freierAdmin);
$freieId = $d['turnier']['id'];
[$s] = rufe($freieApi, 'POST', 'anmeldung.einstellungen', ['turnier' => $freieId, 'offen' => true, 'angaben' => [], 'konkurrenzen' => [
    ['id' => 'einzel', 'name' => 'Einzel', 'art' => 'einzel', 'max' => 3],
]], $freierAdmin);
pruefe($s === 200, 'Mailfreie Testanmeldung geöffnet');
[, $d] = rufe($freieApi, 'GET', 'anmeldung', null, null, ['turnier' => $freieId]);
pruefe($d['moeglich'] === true && $d['mail'] === false, 'Anmeldeformular kennt fehlenden Maildienst');
$basis = ['turnier' => $freieId, 'vorname' => 'Marie', 'nachname' => 'C', 'verein' => 'TTC Muster', 'volljaehrig' => true, 'datenschutz' => true];
[$s] = rufe($freieApi, 'POST', 'anmeldung.senden', $basis + ['email' => 'test@example.org', 'konkurrenzen' => [['id' => 'einzel']]], null, [], '10.91.2.1');
pruefe($s === 503, 'Ohne Maildienst kein scheinbar versendeter Bestätigungslink');
[$s, $antwort] = rufe($freieApi, 'POST', 'anmeldung.senden', $basis + ['konkurrenzen' => [['id' => 'einzel']]], null, [], '10.91.2.1');
pruefe($s === 200 && $antwort['mail'] === false && preg_match('/^[a-f0-9]{64}$/D', $antwort['schluessel']), 'Einzel ohne E-Mail erhält individuellen Stand-Link');
$zugang = ['turnier' => $freieId, 'schluessel' => $antwort['schluessel']];
[, $stand] = rufe($freieApi, 'POST', 'anmeldung.stand', $zugang);
pruefe($stand['bestaetigt'] === false && $stand['hatMail'] === false, 'Stand abrufen bestätigt nicht');
[$s, $stand] = rufe($freieApi, 'POST', 'anmeldung.bestaetigen', $zugang);
pruefe($s === 200 && $stand['bestaetigt'] && $stand['konkurrenzen'][0]['status'] === 'platz', 'Explizite Einzelbestätigung ohne E-Mail');
[$s, $antwort] = rufe($freieApi, 'POST', 'anmeldung.senden', ['vorname' => 'Nora', 'typ' => 'gruppe', 'erziehungsberechtigte' => true,
    'personen' => [['vorname' => 'Lou', 'nachname' => 'A'], ['vorname' => 'Tam', 'nachname' => 'B']],
    'meldungen' => [['konkurrenz' => 'einzel', 'personen' => [0]], ['konkurrenz' => 'einzel', 'personen' => [1]]],
] + $basis, null, [], '10.91.2.2');
pruefe($s === 200 && $antwort['mail'] === false, 'Mannschaftsleitung kann mehrere Spieler ohne E-Mail anmelden');
[$s, $stand] = rufe($freieApi, 'POST', 'anmeldung.bestaetigen', ['turnier' => $freieId, 'schluessel' => $antwort['schluessel']]);
pruefe($s === 200 && $stand['gruppe'] && $stand['hatMail'] === false && count($stand['gruppeDaten']['personen']) === 2, 'Gruppenbestätigung ohne E-Mail liefert den eigenen Meldestand');

echo "Turnierkontakt: Einwilligung, Frist und Widerruf\n";
$zeitVorKontakt = $zeit;
$zeit = strtotime('2027-01-05T12:00:00Z');
$kontaktMailer = new TestMailer();
$kontaktApi = neueApi($kontaktMailer);
rufe($kontaktApi, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Kontakt-Test', 'email' => 'leitung@example.org', 'passwort' => 'geheim123']);
[, $d] = rufe($kontaktApi, 'POST', 'login', ['email' => 'leitung@example.org', 'passwort' => 'geheim123']);
$kontaktAdmin = $d['token'];
[, $d] = rufe($kontaktApi, 'POST', 'turnier.anlegen', ['name' => 'Offener Testpokal', 'datum' => '2027-01-09'], $kontaktAdmin);
$kontaktTid = $d['turnier']['id'];
[$s] = rufe($kontaktApi, 'POST', 'anmeldung.einstellungen', ['turnier' => $kontaktTid, 'offen' => true, 'angaben' => [], 'konkurrenzen' => [
    ['id' => 'e', 'name' => 'Einzel', 'art' => 'einzel', 'max' => 10],
]], $kontaktAdmin);
pruefe($s === 200, 'E-Mail-Testturnier eingerichtet');
$standSchluessel = [];
foreach (['bea' => false, 'eva' => true, 'lea' => true] as $name => $einwilligung) {
    $adresse = $name . '@example.org';
    rufe($kontaktApi, 'POST', 'anmeldung.senden', ['turnier' => $kontaktTid, 'vorname' => $name, 'nachname' => 'Test',
        'email' => $adresse, 'emailEinwilligung' => $einwilligung, 'volljaehrig' => true, 'datenschutz' => true,
        'konkurrenzen' => [['id' => 'e']]], null, [], '10.91.3.1');
    preg_match('~#/meldung/' . $kontaktTid . '/([a-f0-9]{64})~', mailAn($kontaktMailer, $adresse)?->text ?? '', $keys);
    $link = ['turnier' => $kontaktTid, 'schluessel' => $keys[1]];
    $standSchluessel[$name] = $link;
    [, $stand] = rufe($kontaktApi, 'POST', 'anmeldung.stand', $link);
    pruefe($stand['emailEinwilligung'] === false && !$stand['emailLoeschbar'], 'E-Mail-Opt-in vor Linkbestätigung inaktiv');
    [, $stand] = rufe($kontaktApi, 'POST', 'anmeldung.bestaetigen', $link);
    pruefe($stand['emailEinwilligung'] === $einwilligung && $stand['emailLoeschbar'], 'Opt-in nur nach ausdrücklicher Auswahl und Bestätigung aktiv');
}
$kontaktApi->nachrichten->vormerken('lea@example.org', 'Test', 'Nachricht', null, 'rundmail', $kontaktTid, null, [], 1);
[$s, $stand] = rufe($kontaktApi, 'POST', 'anmeldung.email_loeschen', $standSchluessel['lea']);
pruefe($s === 200 && !$stand['hatMail'] && !$stand['emailEinwilligung'] && $stand['konkurrenzen'][0]['status'] === 'platz'
    && $kontaktApi->nachrichten->wartend($kontaktTid) === 0, 'Widerruf löscht E-Mail und Versandauftrag, Startplatz bleibt');
[$s] = rufe($kontaktApi, 'POST', 'anmeldung.email_loeschen_leitung', ['turnier' => $kontaktTid, 'id' => 'fremd']);
pruefe($s === 401, 'E-Mail-Löschung durch Leitung verlangt eine berechtigte Sitzung');
[$s] = rufe($kontaktApi, 'POST', 'events', ['ereignisse' => [ereignis('kontakt-ende-1', 'turnier.daten', ['enddatum' => '2027-01-13'])]], $kontaktAdmin, ['turnier' => $kontaktTid]);
pruefe($s === 200, 'Neues Ende des Testturniers gespeichert');
$zeit = strtotime('2027-02-07T12:00:00Z');
rufe($kontaktApi, 'GET', 'info');
[, $stand] = rufe($kontaktApi, 'POST', 'anmeldung.stand', $standSchluessel['bea']);
pruefe($stand['hatMail'], 'Verlängertes Ende verschiebt die 28-Tage-Frist');
$zeit = strtotime('2027-02-11T12:00:00Z');
rufe($kontaktApi, 'GET', 'info');
[, $stand] = rufe($kontaktApi, 'POST', 'anmeldung.stand', $standSchluessel['bea']);
pruefe(!$stand['hatMail'] && $stand['konkurrenzen'][0]['status'] === 'platz', 'Nach 28 Tagen nur E-Mail ohne Einwilligung entfernt');
$zeit = strtotime('2027-02-14T12:00:00Z');
rufe($kontaktApi, 'GET', 'info');
[, $stand] = rufe($kontaktApi, 'POST', 'anmeldung.stand', $standSchluessel['eva']);
pruefe($stand['hatMail'] && $stand['emailEinwilligung'], 'Bestätigtes Opt-in bleibt nach Ablauf der Anmeldefrist widerrufbar');
$zeit = $zeitVorKontakt;

echo "Paket 0.18b: Anmeldeform, Gruppen- und Mannschaftsanmeldung, Ersatzregel und Wechsel\n";
$mailerB = new TestMailer();
$api = neueApi($mailerB);
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123']);
$adm = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Jugend-Mannschaftscup', 'datum' => gmdate('Y-m-d', $zeit + 30 * 86400)], $adm);
$jt = $d['turnier']['id'];
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('jg-000001', 'turnier.daten', ['jugend' => true])]], $adm, ['turnier' => $jt]);
[$s, $d] = rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $jt, 'offen' => true, 'schluss' => null, 'hinweis' => '', 'angaben' => ['jahrgang'], 'ort' => '', 'bank' => null,
    'konkurrenzen' => [
        ['id' => 'je', 'name' => 'Jungen Einzel', 'art' => 'einzel', 'max' => null, 'startgeld' => 500],
        ['id' => 'jd', 'name' => 'Jungen Doppel', 'art' => 'doppel', 'max' => null, 'startgeld' => 300, 'form' => 'gruppe'],
        ['id' => 'jm', 'name' => 'Mannschaft', 'art' => 'mannschaft', 'max' => 1, 'startgeld' => 400, 'form' => 'gruppe', 'min' => 2, 'maxSpieler' => 3],
    ]], $adm);
pruefe($s === 200 && $d['einstellungen']['konkurrenzen'][2]['art'] === 'mannschaft' && $d['einstellungen']['konkurrenzen'][2]['maxSpieler'] === 3 && $d['einstellungen']['konkurrenzen'][1]['form'] === 'gruppe',
    'Einstellungen: Mannschafts-Konkurrenz mit Sollstärke, Anmeldeform je Konkurrenz');
[, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $jt]);
pruefe($d['moeglich'] === true && $d['einzel'] === false && $d['gruppe'] === true && $d['einstellungen']['konkurrenzen'][2]['min'] === 2, 'Jugendturnier: keine Einzelanmeldung, aber Gruppenanmeldung möglich');
$gruppe = fn(array $extra = []) => $extra + [
    'turnier' => $jt, 'typ' => 'gruppe', 'vorname' => 'Mona', 'nachname' => 'Leiterin', 'verein' => 'TSV Jugend', 'email' => 'mona@example.org',
    'volljaehrig' => true, 'erziehungsberechtigte' => true, 'datenschutz' => true,
    'personen' => [['vorname' => 'Tim', 'nachname' => 'A', 'jahrgang' => 2013], ['vorname' => 'Tom', 'nachname' => 'B', 'jahrgang' => 2012], ['vorname' => 'Ali', 'nachname' => 'C', 'jahrgang' => 2014]],
    'meldungen' => [
        ['konkurrenz' => 'je', 'personen' => [0]], ['konkurrenz' => 'je', 'personen' => [1]],
        ['konkurrenz' => 'jd', 'personen' => [0, 1]],
        ['konkurrenz' => 'jm', 'personen' => [0, 1, 2], 'name' => 'TSV Jugend I', 'fuehrer' => -1, 'wechsler' => [2]],
    ],
];
[$s] = rufe($api, 'POST', 'anmeldung.senden', $gruppe(['erziehungsberechtigte' => false]), null, [], '10.18.2.1');
pruefe($s === 400, 'Gruppenanmeldung nur mit „Erziehungsberechtigte einverstanden“');
[$s] = rufe($api, 'POST', 'anmeldung.senden', $gruppe(['personen' => [['vorname' => 'Tim', 'nachname' => 'A']]]), null, [], '10.18.2.1');
pruefe($s === 400, 'Pflichtangabe Jahrgang je Person');
$g = $gruppe();
$g['meldungen'][2] = ['konkurrenz' => 'jd', 'personen' => [0]];
[$s, $d] = rufe($api, 'POST', 'anmeldung.senden', $g, null, [], '10.18.2.1');
pruefe($s === 400 && str_contains($d['meldung'], 'nur Paare'), 'Anmeldeform „nur Paare“ wird geprüft');
$g = $gruppe();
$g['meldungen'][3]['personen'] = [0];
[$s, $d] = rufe($api, 'POST', 'anmeldung.senden', $g, null, [], '10.18.2.1');
pruefe($s === 400, 'Mannschaft unter der Sollstärke abgewiesen');
$g = $gruppe();
$g['meldungen'][1] = ['konkurrenz' => 'je', 'personen' => [0]];
[$s] = rufe($api, 'POST', 'anmeldung.senden', $g, null, [], '10.18.2.1');
pruefe($s === 400, 'eine Person je Konkurrenz nur einmal');
[$s] = rufe($api, 'POST', 'anmeldung.senden', ['turnier' => $jt, 'vorname' => 'Ein', 'nachname' => 'Zeln', 'verein' => '', 'email' => 'ein@example.org', 'jahrgang' => 1990,
    'konkurrenzen' => [['id' => 'je']], 'volljaehrig' => true, 'datenschutz' => true], null, [], '10.18.2.2');
pruefe($s === 410, 'Jugendturnier: Einzelanmeldung weiter gesperrt');
[$s] = rufe($api, 'POST', 'anmeldung.senden', $gruppe(['verteiler' => true]), null, [], '10.18.2.1');
$m = mailAn($mailerB, 'mona@example.org');
preg_match('~#/meldung/' . $jt . '/([a-f0-9]{64})~', $m?->text ?? '', $gk);
pruefe($s === 200 && str_contains($m->betreff, 'Gruppenanmeldung') && !str_contains($m->text, 'Tim'), 'Gruppenanmeldung: Bestätigungsmail an die Leitung, ohne Namen');
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $jt, 'schluessel' => $gk[1]]);
pruefe($s === 200 && $d['gruppe'] === true && count($d['konkurrenzen']) === 4 && $d['startgeld'] === 500 * 2 + 300 * 2 + 400 * 3
    && str_contains($d['konkurrenzen'][3]['name'], 'TSV Jugend I'), 'Bestätigt: Plätze je Meldung, Startgeld je Spieler (Doppel und Mannschaft)');
pruefe(str_contains(mailAn($mailerB, 'mona@example.org')->text, 'Jungen Doppel: Tim A / Tom B'), 'Mail nennt die gemeldeten Personen je Konkurrenz');
// Zweite Mannschaft: Höchstzahl 1 → Warteliste
$g2 = $gruppe(['email' => 'nora@example.org', 'vorname' => 'Nora', 'verein' => 'SV Nord']);
$g2['meldungen'] = [['konkurrenz' => 'jm', 'personen' => [0, 1], 'name' => 'SV Nord I', 'fuehrer' => 0]];
rufe($api, 'POST', 'anmeldung.senden', $g2, null, [], '10.18.2.3');
preg_match('~#/meldung/' . $jt . '/([a-f0-9]{64})~', mailAn($mailerB, 'nora@example.org')?->text ?? '', $nk);
[, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $jt, 'schluessel' => $nk[1]]);
pruefe($d['konkurrenzen'][0]['status'] === 'warteliste', 'Mannschaften zählen für die Höchstzahl je Mannschaft');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $adm, ['turnier' => $jt]);
$mona = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Mona'))[0];
pruefe($mona['typ'] === 'gruppe' && count($mona['personen']) === 3 && $mona['personen'][0]['jahrgang'] === 2013 && $mona['konkurrenzen'][3]['mannschaft']['fuehrer'] === 'leitung'
    && $mona['konkurrenzen'][3]['mannschaft']['wechsler'] === ['p3'] && $mona['konkurrenzen'][2]['wer'] === ['p1', 'p2'], 'Liste der Leitung: Personen, Paare, Mannschaft mit Führung und Wechselspielern');
[$s, $d] = rufe($api, 'POST', 'anmeldung.aendern', ['turnier' => $jt, 'id' => $mona['id'], 'konkurrenz' => 'je', 'eintrag' => 1, 'status' => 'abgemeldet'], $adm);
$monaNeu = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Mona'))[0];
pruefe($monaNeu['konkurrenzen'][0]['status'] === 'platz' && $monaNeu['konkurrenzen'][1]['status'] === 'abgemeldet', 'Leitung ändert einen einzelnen Eintrag der Gruppe');
// Ab 0.24: Mannschaftsleitung ändert die Gruppenanmeldung über ihren Link
[$s, $d] = rufe($api, 'POST', 'anmeldung.stand', ['turnier' => $jt, 'schluessel' => $gk[1]]);
pruefe($s === 200 && $d['aenderbar'] === true && count($d['gruppeDaten']['personen']) === 3 && array_column($d['gruppeDaten']['meldungen'], 'nr') === [0, 1, 2, 3], 'Stand: Mannschaftsleitung sieht Personen und Meldungen mit fester Nummer');
$aend = ['turnier' => $jt, 'schluessel' => $gk[1],
    'personen' => [['pid' => 'p1', 'vorname' => 'Tim', 'nachname' => 'A', 'jahrgang' => 2013], ['pid' => 'p2', 'vorname' => 'Tom', 'nachname' => 'B', 'jahrgang' => 2012], ['pid' => 'p3', 'vorname' => 'Max', 'nachname' => 'D', 'jahrgang' => 2013]],
    'meldungen' => [
        ['konkurrenz' => 'je', 'personen' => [0], 'nr' => 0],
        ['konkurrenz' => 'jd', 'personen' => [0, 1], 'nr' => 2],
        ['konkurrenz' => 'jm', 'personen' => [0, 1, 2], 'nr' => 3, 'name' => 'TSV Jugend I', 'fuehrer' => -1, 'wechsler' => [2]],
    ]];
$aend['personen'][2]['pid'] = 'p9'; // fremde Kennung wird nicht übernommen
[$s, $d] = rufe($api, 'POST', 'anmeldung.gruppe_aendern', $aend);
$gd = $d['gruppeDaten'] ?? [];
$jm = array_values(array_filter($gd['meldungen'] ?? [], fn($m) => $m['konkurrenz'] === 'jm'))[0] ?? null;
pruefe($s === 200 && array_column($gd['personen'], 'pid') === ['p1', 'p2', 'p4'] && $jm['status'] === 'platz' && $jm['wer'] === ['p1', 'p2', 'p4'] && $jm['mannschaft']['wechsler'] === ['p4'],
    'Ändern: Ersatz bekommt neue Kennung, Mannschaft behält ihren Platz, Gestrichene sind gelöscht');
pruefe(str_contains(mailAn($mailerB, 'mona@example.org')->betreff, 'Änderung gespeichert'), 'Ändern: Bestätigung per Mail');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $adm, ['turnier' => $jt]);
$monaNeu = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Mona'))[0];
pruefe(array_column($monaNeu['konkurrenzen'], 'eintrag') === [0, 2, 3] && count($monaNeu['personen']) === 3, 'Liste der Leitung: Nummern bleiben; vor der Übernahme fällt Gestrichenes ganz weg');
// Einzel: wer die Person austauscht, meldet neu (kein Weiterreichen eines Platzes an der Warteliste vorbei)
$aend3 = $aend;
$aend3['personen'][2]['pid'] = 'p4';
$aend3['meldungen'][0]['personen'] = [2];
[$s, $d] = rufe($api, 'POST', 'anmeldung.gruppe_aendern', $aend3);
$je = array_values(array_filter($d['gruppeDaten']['meldungen'] ?? [], fn($m) => $m['konkurrenz'] === 'je'));
pruefe($s === 200 && count($je) === 1 && $je[0]['wer'] === ['p4'] && $je[0]['nr'] === 4, 'Ändern: neue Person im Einzel bekommt eine neue Meldung');
// Geschlossene Anmeldung: Ändern und Streichen ja, neue Meldungen nein
rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $jt, 'offen' => false, 'schluss' => null, 'hinweis' => '', 'angaben' => ['jahrgang'], 'ort' => '', 'bank' => null,
    'konkurrenzen' => [
        ['id' => 'je', 'name' => 'Jungen Einzel', 'art' => 'einzel', 'max' => null, 'startgeld' => 500],
        ['id' => 'jd', 'name' => 'Jungen Doppel', 'art' => 'doppel', 'max' => null, 'startgeld' => 300, 'form' => 'gruppe'],
        ['id' => 'jm', 'name' => 'Mannschaft', 'art' => 'mannschaft', 'max' => 1, 'startgeld' => 400, 'form' => 'gruppe', 'min' => 2, 'maxSpieler' => 3],
    ]], $adm);
$aend4 = $aend3;
$aend4['meldungen'][0]['nr'] = 4;
$aend4['meldungen'][] = ['konkurrenz' => 'je', 'personen' => [1]];
[$s, $d] = rufe($api, 'POST', 'anmeldung.gruppe_aendern', $aend4);
pruefe($s === 410, 'Geschlossene Anmeldung: keine neuen Meldungen über den Link');
array_pop($aend4['meldungen']);
$aend4['meldungen'][2]['name'] = 'TSV Jugend Eins';
[$s, $d] = rufe($api, 'POST', 'anmeldung.gruppe_aendern', $aend4);
pruefe($s === 200, 'Geschlossene Anmeldung: Bestehendes ändern geht weiter');
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('jg-000010', 'phase.gestartet', ['konkurrenz' => 'jd', 'phase' => 'gruppen'])]], $adm, ['turnier' => $jt]);
$aend2 = $aend4;
$aend2['meldungen'][1]['personen'] = [0, 2];
[$s, $d] = rufe($api, 'POST', 'anmeldung.gruppe_aendern', $aend2);
pruefe($s === 409 && str_contains($d['meldung'], 'läuft schon'), 'Ändern: laufende Konkurrenz nur über die Turnierleitung');
[$s] = rufe($api, 'POST', 'anmeldung.gruppe_aendern', ['turnier' => $jt, 'schluessel' => str_repeat('a', 64)] + $aend);
pruefe($s === 404 || $s === 401 || $s === 403, 'Ändern nur mit gültigem Link');
// Ergebnis-Mail an die Mannschaftsleitung für alle ihre Personen
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('jg-000002', 'turnier.abgeschlossen', [])]], $adm, ['turnier' => $jt]);
rufe($api, 'POST', 'turnier.ergebnis', ['turnier' => $jt, 'liste' => 'Liste', 'plaetze' => [['spieler' => $mona['id'] . 'p1', 'text' => 'Jungen Einzel: Platz 1'], ['spieler' => $mona['id'] . 'p2', 'text' => 'Jungen Einzel: Platz 2']]], $adm);
$api->nachrichten->abarbeiten(25, 5.0);
$em = mailAn($mailerB, 'mona@example.org');
pruefe(str_contains($em->text, 'Platz 1') && str_contains($em->text, 'Platz 2'), 'Ergebnis-Mail: Mannschaftsleitung bekommt die Platzierungen ihrer Gruppe');

// Ersatzregel und Wechsel: Server prüft wie die Engine
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Ersatz-Cup', 'datum' => null], $adm);
$et = $d['turnier']['id'];
gestartet($api, $et, $adm);
$einst = ['name' => 'M', 'modus' => 'jgj', 'art' => 'mannschaft', 'mannschaft' => ['system' => 'corbillon2', 'ersatz' => 1, 'wechsel' => true]];
rufe($api, 'POST', 'events', ['ereignisse' => [
    ereignis('es-000001', 'konkurrenz.angelegt', ['id' => 'm', 'einst' => $einst]),
    ereignis('es-000002', 'spieler.angelegt', ['id' => 'a1', 'vorname' => 'A', 'nachname' => '1', 'verein' => '']),
    ereignis('es-000003', 'spieler.angelegt', ['id' => 'a2', 'vorname' => 'A', 'nachname' => '2', 'verein' => '']),
    ereignis('es-000004', 'spieler.angelegt', ['id' => 'a3', 'vorname' => 'A', 'nachname' => '3', 'verein' => '']),
    ereignis('es-000005', 'spieler.angelegt', ['id' => 'b1', 'vorname' => 'B', 'nachname' => '1', 'verein' => '']),
    ereignis('es-000006', 'spieler.angelegt', ['id' => 'bl', 'vorname' => 'Be', 'nachname' => 'Gleitung', 'verein' => '', 'begleitung' => true]),
    ereignis('es-000007', 'mannschaft.gemeldet', ['konkurrenz' => 'm', 'id' => 'm-aaaa', 'name' => 'A', 'spieler' => ['a1', 'a2', 'a3'], 'fuehrer' => 'bl', 'wechsler' => ['a3']]),
    ereignis('es-000008', 'mannschaft.gemeldet', ['konkurrenz' => 'm', 'id' => 'm-bbbb', 'name' => 'B', 'spieler' => ['b1'], 'fuehrer' => 'b1']),
]], $adm, ['turnier' => $et]);
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $et, 'eintraege' => [['rolle' => 'spieler', 'bezug' => 'bl', 'name' => 'Be Gleitung'], ['rolle' => 'spieler', 'bezug' => 'b1', 'name' => 'B 1']]], $adm);
$kc = [];
foreach ($d['codes'] as $c) {
    $kc[$c['bezug']] = $c['code'];
}
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $et, 'code' => $kc['bl']]);
$blTok = $d['token'];
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('es-pause-eigen', 'spieler.pause', ['spieler' => ['a1'], 'bis' => Api::iso($api->jetzt() + 600)])]], $blTok, ['turnier' => $et]);
pruefe($s === 200 && count($d['angenommen']) === 1, 'Mannschaftsführung mit eigener PIN pausiert einen Spieler des eigenen Teams');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('es-pause-fremd', 'spieler.pause', ['spieler' => ['b1'], 'bis' => Api::iso($api->jetzt() + 600)])]], $blTok, ['turnier' => $et]);
pruefe($s === 200 && $d['angenommen'] === [] && count($d['abgelehnt']) === 1, 'Mannschaftsführung kann Spieler eines fremden Teams nicht pausieren');
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $et, 'code' => $kc['b1']]);
$b1Tok = $d['token'];
$auf = fn(string $id, string $m, string $g, array $einzel, array $extra = []) => ereignis($id, 'mannschaft.aufgestellt', $extra + ['konkurrenz' => 'm', 'spiel' => 'g1-m-aaaa-m-bbbb', 'mannschaft' => $m, 'gegner' => $g, 'einzel' => $einzel, 'doppel' => []]);
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$auf('es-000010', 'm-aaaa', 'm-bbbb', ['a1', 'a2'], ['wechsel' => ['3' => 'a3']])]], $blTok, ['turnier' => $et]);
pruefe($s === 200 && count($d['angenommen']) === 1, 'Begleitperson als Mannschaftsführung gibt die Aufstellung ab (mit Wechsel)');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$auf('es-000011', 'm-bbbb', 'm-aaaa', ['b1', 'b1'])]], $b1Tok, ['turnier' => $et]);
pruefe($s === 200 && count($d['angenommen']) === 1, 'Ersatzregel: eine Position doppelt besetzt erlaubt (ersatz = 1)');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$auf('es-000012', 'm-bbbb', 'm-aaaa', ['b1', 'b1'], ['wechsel' => ['2' => 'a1']])]], $b1Tok, ['turnier' => $et]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'Wechsel mit fremdem Spieler abgewiesen');
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('es-000013', 'konkurrenz.geaendert', ['id' => 'm', 'einst' => ['mannschaft' => ['system' => 'corbillon2', 'ersatz' => 0, 'wechsel' => false]]])]], $adm, ['turnier' => $et]);
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$auf('es-000014', 'm-aaaa', 'm-bbbb', ['a1', 'a1'])]], $blTok, ['turnier' => $et]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'Ohne Ersatzregel: doppelt besetzte Position abgewiesen');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$auf('es-000015', 'm-aaaa', 'm-bbbb', ['a1', 'a2'], ['wechsel' => ['3' => 'a3']])]], $blTok, ['turnier' => $et]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'Ohne Einstellung „Wechsel“ kein Wechsel');
[, $d] = rufe($api, 'GET', 'events', null, $blTok, ['turnier' => $et, 'ab' => '0']);
pruefe(in_array('es-000010', array_column($d['ereignisse'], 'id'), true), 'Begleitperson sieht die eigene (noch verdeckte) Aufstellung');
// Prüfung 0.18 (M1): Begleitperson mit Helferrecht darf nicht für den Gegner aufstellen
rufe($api, 'POST', 'code.helfer', ['turnier' => $et, 'bezug' => 'bl', 'helfer' => true], $adm);
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $et, 'code' => $kc['bl']]);
$blTok = $d['token'];
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('es-000016', 'konkurrenz.geaendert', ['id' => 'm', 'einst' => ['mannschaft' => ['system' => 'corbillon2', 'ersatz' => 1, 'wechsel' => true]]])]], $adm, ['turnier' => $et]);
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$auf('es-000017', 'm-bbbb', 'm-aaaa', ['b1', 'b1'])]], $blTok, ['turnier' => $et]);
pruefe($s === 200 && $d['angenommen'] === [], 'Begleitperson mit Helferrecht: keine Aufstellung für die gegnerische Mannschaft');
// N2: Endrunde mit eigener Ersatzregel; leere Wechsel-Angabe ist immer erlaubt
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('es-000018', 'konkurrenz.geaendert', ['id' => 'm', 'einst' => ['mannschaft' => ['system' => 'corbillon2', 'ersatz' => 0, 'wechsel' => false],
    'endrunde' => ['mannschaft' => ['system' => 'corbillon2', 'ersatz' => 1, 'wechsel' => false]]]])]], $adm, ['turnier' => $et]);
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$auf('es-000019', 'm-aaaa', 'm-bbbb', ['a1', 'a1'], ['wechsel' => []])]], $blTok, ['turnier' => $et]);
pruefe($s === 200 && count($d['angenommen']) === 1, 'Ersatzregel der Endrunde zählt, leere Wechsel-Angabe erlaubt');
// N4: Zuschauer sehen die Begleitperson ohne Namen
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $et, 'ab' => '0']);
$blz = array_values(array_filter($d['ereignisse'], fn($x) => $x['id'] === 'es-000006'))[0]['daten'];
pruefe($blz['vorname'] === 'Begleitperson' && $blz['nachname'] === '' && $blz['begleitung'] === true, 'Zuschauer: Begleitperson ohne Namen');
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('es-000020', 'spieler.geaendert', ['id' => 'bl', 'vorname' => 'Bea', 'nachname' => 'Neu'])]], $adm, ['turnier' => $et]);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $et, 'ab' => '0']);
$blg = array_values(array_filter($d['ereignisse'], fn($x) => $x['id'] === 'es-000020'))[0]['daten'];
pruefe($blg['vorname'] === 'Begleitperson' && !str_contains(json_encode($d['ereignisse']), 'Bea') && isset($d['filter']), 'Zuschauer: auch Namensänderung der Begleitperson ohne Namen');
[, $d] = rufe($api, 'GET', 'events', null, $b1Tok, ['turnier' => $et, 'ab' => '0']);
pruefe(str_contains(json_encode($d['ereignisse']), 'Bea'), 'Spieler sehen den Namen der Begleitperson');
// N2: Endrunden-Regel nach dem Start der Vorrunde (bis zum K.-o.-Start) zählt auf dem Server
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('es-000021', 'phase.gestartet', ['konkurrenz' => 'm', 'phase' => 'gruppen']),
    ereignis('es-000022', 'konkurrenz.geaendert', ['id' => 'm', 'einst' => ['mannschaft' => ['system' => 'corbillon2', 'ersatz' => 0, 'wechsel' => false], 'endrunde' => ['mannschaft' => ['system' => 'corbillon2', 'ersatz' => 0, 'wechsel' => true]]]])]], $adm, ['turnier' => $et]);
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$auf('es-000023', 'm-aaaa', 'm-bbbb', ['a1', 'a2'], ['wechsel' => ['4' => 'a3']])]], $blTok, ['turnier' => $et]);
pruefe($s === 200 && count($d['angenommen']) === 1, 'Wechsel der Endrunde nach Start der Vorrunde eingestellt: Server lässt ihn zu');

echo "Paket 0.18c: Favoriten der Sparte\n";
[, $d] = rufe($api, 'GET', 'sparten', null, $adm);
$fs = $d['sparten'][0]['id'];
[$s, $d] = rufe($api, 'GET', 'sparte.favoriten', null, $adm, ['sparte' => (string)$fs]);
pruefe($s === 200 && $d['favoriten'] === [], 'Favoriten zuerst leer');
[$s, $d] = rufe($api, 'POST', 'sparte.favoriten', ['sparte' => $fs, 'favoriten' => [['name' => "Herren\nA", 'einst' => ['modus' => 'ko', 'bestOf' => 5]]]], $adm);
pruefe($s === 200 && $d['favoriten'][0]['name'] === 'HerrenA' && $d['favoriten'][0]['einst']['bestOf'] === 5, 'Favorit gespeichert (Steuerzeichen entfernt)');
[$s] = rufe($api, 'POST', 'sparte.favoriten', ['sparte' => $fs, 'favoriten' => [['name' => 'X', 'einst' => ['a' => str_repeat('x', 9000)]]]], $adm);
pruefe($s === 400, 'zu große Vorgabe abgewiesen');
[$s] = rufe($api, 'POST', 'sparte.favoriten', ['sparte' => $fs, 'favoriten' => array_fill(0, 51, ['name' => 'X', 'einst' => ['modus' => 'ko']])], $adm);
pruefe($s === 400, 'höchstens 50 Favoriten');
[$s] = rufe($api, 'GET', 'sparte.favoriten', null, $blTok, ['sparte' => (string)$fs]);
pruefe($s === 401, 'Favoriten nur mit Konto');
registrierungMitMail($api, ['name' => 'Fremd', 'email' => 'fremd18@example.org', 'passwort' => 'geheim123', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.18.3.1');
[, $d] = rufe($api, 'POST', 'login', ['email' => 'fremd18@example.org', 'passwort' => 'geheim123']);
[$s] = rufe($api, 'POST', 'sparte.favoriten', ['sparte' => $fs, 'favoriten' => []], $d['token'] ?? null);
pruefe($s === 403, 'fremde Sparte: keine Favoriten');

echo "V-002: Ergebnisfrist in Europe/Berlin\n";
$zeit = strtotime('2026-12-06T22:55:00Z');
$apiFrist = neueApi();
[, $neu] = rufe($apiFrist, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Frist Test', 'email' => 'frist@example.org', 'passwort' => 'fristpasswort123']);
[, $login] = rufe($apiFrist, 'POST', 'login', ['email' => 'frist@example.org', 'passwort' => 'fristpasswort123']);
[, $turnierFrist] = rufe($apiFrist, 'POST', 'turnier.anlegen', ['name' => 'Adventscup', 'datum' => '2026-12-06'], $login['token']);
$idFrist = $turnierFrist['turnier']['id'];
$tokenFrist = $turnierFrist['token'];
$frageFrist = ['turnier' => $idFrist];
$frist = ereignis('frist-0001', 'turnier.daten', ['enddatum' => '2026-12-06']);
$rechtzeitig = array_replace(ereignis('frist-0002', 'spiel.ergebnis'), ['zeit' => '2026-12-06T22:55:00Z']);
[, $aFrist] = rufe($apiFrist, 'POST', 'events', ['ereignisse' => [$frist, $rechtzeitig]], $tokenFrist, $frageFrist);
pruefe(count($aFrist['angenommen']) === 2, 'V-002: am letzten Tag bis Mitternacht eingeben');
[$s] = rufe($apiFrist, 'POST', 'turnier.einstellungen', ['turnier' => $idFrist, 'datum' => '2026-12-07'], $tokenFrist);
pruefe($s === 400, 'V-002: gespeichertes Enddatum verhindert ein späteres Startdatum');
$zeit = strtotime('2026-12-06T23:10:00Z');
$offline = array_replace($rechtzeitig, ['id' => 'frist-0003']);
$zuSpaet = array_replace($rechtzeitig, ['id' => 'frist-0004', 'zeit' => '2026-12-06T23:05:00Z']);
[, $aFrist] = rufe($apiFrist, 'POST', 'events', ['ereignisse' => [$rechtzeitig, $offline, $zuSpaet]], $tokenFrist, $frageFrist);
pruefe(count($aFrist['angenommen']) === 2 && $aFrist['abgelehnt'][0]['id'] === 'frist-0004', 'V-002: rechtzeitig offline Erfasstes bleibt erhalten, Neueingabe gesperrt');
[, $eFrist] = rufe($apiFrist, 'GET', 'events', null, $tokenFrist, $frageFrist);
$artenFrist = array_column($eFrist['ereignisse'], 'art', 'id');
pruefe($artenFrist['frist-0002'] === 'spiel.ergebnis' && $artenFrist['frist-0003'] === 'spiel.ergebnis_spaet', 'V-002: Nachversand bleibt wartend, Wiederholung ändert vorhandenen Eintrag nicht');
$verlaengern = ereignis('frist-0005', 'turnier.daten', ['enddatum' => '2026-12-07']);
[, $aFrist] = rufe($apiFrist, 'POST', 'events', ['ereignisse' => [$verlaengern, $zuSpaet]], $tokenFrist, $frageFrist);
pruefe(count($aFrist['angenommen']) === 2, 'V-002: nach Verlängerung neue Ergebnisse annehmen');

$apiBits = neueApi(null, ['registrieraufgabe_bits' => 19]);
[, $aufgabe] = rufe($apiBits, 'GET', 'registrieraufgabe');
pruefe($aufgabe['bits'] === 19, 'K6: Schwierigkeit ist in der Server-Konfiguration einstellbar');

if (function_exists('pcntl_fork')) {
    echo "F-028: parallele Begrenzung\n";
    $echtDsn = getenv('TT_TEST_DSN') ?: '';
    $datei = $echtDsn === '' || $echtDsn === 'sqlite::memory:' ? tempnam(sys_get_temp_dir(), 'tt-limit-') : null;
    $limitDsn = $datei ? 'sqlite:' . $datei : $echtDsn;
    $oeffnen = static function () use ($limitDsn, $zeit): Api {
        $pdo = new PDO($limitDsn, getenv('TT_TEST_USER') ?: null, getenv('TT_TEST_PASS') ?: null);
        return new Api(new Datenbank($pdo), [], static fn(): int => $zeit, new TestMailer());
    };
    // Schema vor den parallelen Anfragen bereitstellen.
    $start = $oeffnen();
    rufe($start, 'GET', 'info');
    unset($start);
    $praefix = 'test-parallel-' . bin2hex(random_bytes(8));
    $pids = [];
    try {
        for ($i = 0; $i < 12; $i++) {
            $gruppe = $i % 2;
            $pid = pcntl_fork();
            if ($pid === -1) throw new RuntimeException('Testprozess konnte nicht gestartet werden.');
            if ($pid === 0) {
                try {
                    $parallel = $oeffnen();
                    usleep(30_000);
                    $parallel->begrenzen($praefix . '-' . $gruppe, 3, 60, 'Testlimit');
                    exit(0);
                } catch (\TtTurnier\ApiFehler $e) {
                    exit($e->code_ === 'zu_viele_versuche' ? 29 : 1);
                } catch (Throwable $e) {
                    fwrite(STDERR, $e->getMessage() . "\n");
                    exit(1);
                }
            }
            $pids[$pid] = $gruppe;
        }
        $zaehler = [[0 => 0, 29 => 0], [0 => 0, 29 => 0]];
        foreach ($pids as $pid => $gruppe) {
            pcntl_waitpid($pid, $status);
            $code = pcntl_wifexited($status) ? pcntl_wexitstatus($status) : 1;
            $zaehler[$gruppe][$code] = ($zaehler[$gruppe][$code] ?? 0) + 1;
        }
        pruefe($zaehler === [[0 => 3, 29 => 3], [0 => 3, 29 => 3]],
            'F-028: bei je sechs parallelen Anfragen lassen beide Schlüssel jeweils genau drei zu');
    } finally {
        if ($datei) foreach ([$datei, $datei . '-wal', $datei . '-shm'] as $pfad) {
            if (is_file($pfad)) unlink($pfad);
        }
    }
}


/**
 * MySQL-Isolation: nur die ausdrücklich konfigurierte lokale CI-Testdatenbank.
 * Unpräfixierte Attrappen sind temporär, existieren nur in dieser PDO-Sitzung
 * und können niemals permanente Originaltabellen überschreiben oder löschen.
 */
if (getenv('TT_TEST_DSN') === 'mysql:host=127.0.0.1;port=3306;dbname=tt_test;charset=utf8mb4') {
    echo "GPT-Isolation mit MySQL-Originalattrappen\n";
    neueApi(); // ausschließlich GPT-Testtabellen im lokalen Testschema zurücksetzen
    $isoDb = Datenbank::verbinden([
        'dsn' => getenv('TT_TEST_DSN'),
        'user' => getenv('TT_TEST_USER') ?: null,
        'pass' => getenv('TT_TEST_PASS') ?: null,
    ]);
    if ($isoDb->pdo->query('SELECT DATABASE()')->fetchColumn() !== 'tt_test') {
        throw new RuntimeException('MySQL-Isolationsprüfung ausschließlich in tt_test erlaubt.');
    }
    $originalNamen = ['registrierlinks', 'meta', 'konten', 'turniere', 'sitzungen', 'ereignisse', 'versuche', 'rueckstellungen', 'codes', 'pool', 'anmeldungen', 'vereine', 'sparten', 'mitglieder', 'turnier_zugaenge', 'einladungen', 'ausschuesse', 'ausschuss_mitglieder', 'ausschuss_nachrichten', 'veranstaltungen', 'spieler_pool', 'kennungen_gesperrt', 'sicherung_empfaenger', 'mail_warteschlange', 'nachrichten', 'verteiler'];
    $angelegt = [];
    try {
        foreach ($originalNamen as $t) {
            // Absichtlich keine echten Originaldaten und keine permanenten Tabellen.
            $isoDb->pdo->exec("CREATE TEMPORARY TABLE `$t` (schluessel VARCHAR(64) PRIMARY KEY, wert VARCHAR(255) NOT NULL)");
            $angelegt[] = $t;
            $isoDb->ausfuehren("INSERT INTO `$t` (schluessel, wert) VALUES (?, ?)", ['schema', '99']);
            $isoDb->ausfuehren("INSERT INTO `$t` (schluessel, wert) VALUES (?, ?)", ['original', "marker-$t"]);
        }
        $isoDb->migrieren();
        $isoDb->migrieren();
        pruefe((int)$isoDb->pdo->query("SELECT wert FROM gpt_meta WHERE schluessel='schema'")->fetchColumn() === Datenbank::SCHEMA_VERSION,
            'MySQL: GPT-Migration verwendet eigenes Schema trotz vorhandenem Original-Marker');
        $isoApi = new Api($isoDb, ['setup_code' => 'einrichtung-123456', 'ohne_warten' => true], null, new TestMailer());
        [$s, $d] = rufe($isoApi, 'GET', 'info');
        pruefe($s === 200 && ($d['eingerichtet'] ?? null) === false, 'MySQL: Originalattrappen beeinflussen GPT-Ersteinrichtung nicht');
        [$s] = rufe($isoApi, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'GPT Test', 'email' => 'isolation@example.org', 'passwort' => 'geheim123']);
        pruefe($s === 200, 'MySQL: GPT-Admin in eigener Tabelle angelegt');
        [$s, $d] = rufe($isoApi, 'POST', 'login', ['email' => 'isolation@example.org', 'passwort' => 'geheim123']);
        pruefe($s === 200 && ($d['konto']['rolle'] ?? '') === 'admin', 'MySQL: GPT-Admin-Anmeldung mit Originalattrappen');
        if ($s === 200 && isset($d['token'])) {
            $isoAdmin = $d['token'];
            [$s] = rufe($isoApi, 'POST', 'konto.anlegen', ['name' => 'GPT Verein', 'email' => 'isolation-verein@example.org', 'passwort' => 'veranst123'], $isoAdmin);
            pruefe($s === 200, 'MySQL: GPT-Veranstalter angelegt');
            [$s, $d] = rufe($isoApi, 'POST', 'login', ['email' => 'isolation-verein@example.org', 'passwort' => 'veranst123']);
            pruefe($s === 200 && isset($d['token']), 'MySQL: GPT-Veranstalter angemeldet');
            if ($s === 200 && isset($d['token'])) {
                $isoTok = $d['token'];
                [$s] = rufe($isoApi, 'POST', 'konto.bedingungen', ['zustimmung' => true, 'volljaehrig' => true], $isoTok);
                pruefe($s === 200, 'MySQL: GPT-Bedingungen angenommen');
                [$s, $d] = rufe($isoApi, 'POST', 'turnier.anlegen', ['name' => 'GPT-Isolationstest', 'datum' => null], $isoTok);
                pruefe($s === 200 && isset($d['turnier']['id']), 'MySQL: GPT-Testturnier angelegt');
                if ($s === 200 && isset($d['turnier']['id'])) {
                    [$s] = rufe($isoApi, 'POST', 'turnier.loeschen', ['turnier' => $d['turnier']['id'], 'passwort' => 'veranst123'], $isoTok);
                    pruefe($s === 200, 'MySQL: nur GPT-Testturnier gelöscht');
                }
            }
        }
        foreach ($originalNamen as $t) {
            $marker = $isoDb->pdo->query("SELECT schluessel, wert FROM `$t` ORDER BY schluessel")->fetchAll(PDO::FETCH_KEY_PAIR);
            pruefe($marker === ['original' => "marker-$t", 'schema' => '99'], "MySQL: Originalattrappe $t unverändert");
        }
    } finally {
        foreach ($angelegt as $t) {
            $isoDb->pdo->exec("DROP TEMPORARY TABLE IF EXISTS `$t`");
        }
    }
}

echo "\n$anzahl Prüfungen, $fehler Fehler\n";
exit($fehler === 0 ? 0 : 1);
