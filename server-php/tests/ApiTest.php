<?php
declare(strict_types=1);

/**
 * Server-Tests ohne Zusatzpakete. Aufruf: php server-php/tests/ApiTest.php
 * Läuft gegen SQLite im Arbeitsspeicher; optional gegen MySQL mit
 * TT_TEST_DSN, TT_TEST_USER, TT_TEST_PASS (z. B. in GitHub Actions).
 */

require __DIR__ . '/../src/bootstrap.php';

use TtTurnier\{Anfrage, Anmeldung, Api, Datenbank, TestMailer};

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
        foreach (['registrierlinks', 'meta', 'konten', 'turniere', 'sitzungen', 'ereignisse', 'versuche', 'rueckstellungen', 'codes', 'pool', 'anmeldungen', 'vereine', 'sparten', 'mitglieder', 'turnier_zugaenge', 'einladungen', 'ausschuesse', 'ausschuss_mitglieder', 'ausschuss_nachrichten', 'veranstaltungen', 'spieler_pool', 'kennungen_gesperrt', 'sicherung_empfaenger', 'mail_warteschlange', 'nachrichten', 'verteiler', 'umfrage_antworten', 'umfrage_kontakte', 'umfrage_aufgaben'] as $t) {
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

// Reale Datenmigration von persönlichen Alt-Codes auf sechsstellige Kennungen.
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
    // Eine bereits gültige sechsstellige Kennung darf bei Teilmigration nicht wechseln.
    $altDb->ausfuehren(
        'INSERT INTO gpt_codes (turnier_id, rolle, bezug, name, code, angelegt) VALUES (?, ?, ?, ?, ?, ?)',
        ['PINTEST1', 'spieler', 'sp2', 'Ben', '004271', 1]
    );
    $altDb->ausfuehren(
        'INSERT INTO gpt_codes (turnier_id, rolle, bezug, name, code, angelegt) VALUES (?, ?, ?, ?, ?, ?)',
        ['PINTEST1', 'helfer', 'h1', 'Helfer', '0042', 1]
    );
    $altDb->ausfuehren(
        'INSERT INTO gpt_sitzungen (token_hash, konto_id, turnier_id, rolle, name, ablauf, bezug) VALUES (?, NULL, ?, ?, ?, ?, ?)',
        [str_repeat('c', 64), 'PINTEST1', 'spieler', 'Anna', 9000000000, 'sp1']
    );
    // Das gesamte Schema ist identisch zu Version 12; nur die Versionsmarke ist
    // für diesen expliziten Daten-Upgrade-Test auf den alten Stand gesetzt.
    $altDb->ausfuehren("UPDATE gpt_meta SET wert = '12' WHERE schluessel = 'schema'");
    $altDb->migrieren();
    $alteNeu = $altDb->alle("SELECT rolle, code FROM gpt_codes WHERE turnier_id = 'PINTEST1'");
    $pins = array_column($alteNeu, 'code');
    pruefe(count($pins) === 4 && count(array_unique($pins)) === 4
        && preg_match('/^[0-9]{6}$/', $pins[0]) === 1
        && preg_match('/^[0-9]{6}$/', $pins[1]) === 1
        && preg_match('/^[0-9]{6}$/', $pins[2]) === 1 && preg_match('/^[0-9]{6}$/', $pins[3]) === 1
        && in_array('004271', $pins, true) && !in_array('0042', $pins, true)
        && !in_array('58392174', $pins, true) && !in_array('73910482', $pins, true),
        'Kennungs-Migration: vier eindeutige sechsstellige Kennungen, bestehende 004271 bleibt erhalten');
    pruefe(count($altDb->alle("SELECT * FROM gpt_sitzungen WHERE turnier_id = 'PINTEST1'")) === 0,
        'Kennungs-Migration: bisherige persönliche Sitzung abgemeldet');
    $altDb->migrieren();
    pruefe($pins === array_column($altDb->alle("SELECT rolle, code FROM gpt_codes WHERE turnier_id = 'PINTEST1'"), 'code'),
        'Kennungs-Migration: erneuter Start verändert die neuen Kennungen nicht');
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
pruefe(preg_match('/^[0-9]{6}$/', $d['leitung']['code'] ?? '') === 1 && $d['leitung']['rolle'] === 'leitung' && $d['leitung']['name'] === 'TTC Muster', 'Leitungskennung für das Konto angelegt');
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
pruefe($s === 200 && preg_match('/^[0-9]{6}$/', $maxKennung) === 1 && $d['codes'][0]['rolle'] === 'leitung', 'zweite Leitungskennung angelegt');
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

echo "Eigene Kennung ändern (0.35, nur mit eigener Sitzung)\n";
$neutral = 'Diese Kennung ist nicht möglich, bitte eine andere wählen';
[$s, $d] = rufe($api, 'POST', 'code.aendern', ['turnier' => $tid, 'alt' => $maxKennung, 'neu' => '482917']);
pruefe($s === 401, 'Ohne Sitzung keine Kennungsänderung (kein Raten über code.aendern)');
[$s, $d] = rufe($api, 'POST', 'code.aendern', ['turnier' => $tid, 'alt' => $kontoKennung, 'neu' => '593824'], $leitung);
pruefe($s === 400 && $d['meldung'] === $neutral, 'Fremde Kennung lässt sich nicht ändern');
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $kontoKennung]);
pruefe($s === 200, 'Fremde Kennung bleibt gültig');
[$s, $d] = rufe($api, 'POST', 'code.aendern', ['turnier' => $tid, 'alt' => $maxKennung, 'neu' => '121212'], $leitung);
pruefe($s === 400 && $d['meldung'] === $neutral, 'Wiederholblock 121212 mit neutraler Meldung abgelehnt');
$neueKennung = $maxKennung === '482917' ? '593824' : '482917';
$alteKennung = $maxKennung;
$alteSitzung = $leitung;
[$s, $d] = rufe($api, 'POST', 'code.aendern', ['turnier' => $tid, 'alt' => $alteKennung, 'neu' => $neueKennung], $leitung);
pruefe($s === 200 && $d['rolle'] === 'leitung' && $d['name'] === 'Max' && $d['token'] !== $alteSitzung, 'Eigene Kennung geändert und neue Sitzung ausgegeben');
$leitung = $d['token'];
$maxKennung = $neueKennung;
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $alteKennung]);
pruefe($s === 401, 'Alte Kennung nach Änderung ungültig');
[$s, $d] = rufe($api, 'GET', 'turnier', null, $alteSitzung, ['id' => $tid]);
pruefe($d['turnier']['rechte'] === null, 'Alte Sitzung nach Kennungsänderung beendet');
[$s, $d] = rufe($api, 'POST', 'code.aendern', ['turnier' => $tid, 'alt' => $maxKennung, 'neu' => '735194'], $leitung);
pruefe($s === 429 && $d['meldung'] === $neutral, 'Vierter Versuch derselben Person (auch nach Erfolg) innerhalb von 24 Stunden begrenzt');
[$s, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'leitung', 'bezug' => 'l-eva', 'name' => 'Eva']]], $vLeitung);
$evaKennung = null;
foreach ($d['codes'] as $c) if ($c['bezug'] === 'l-eva') $evaKennung = $c['code'];
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $evaKennung]);
$eva = $d['token'];
[$s, $d] = rufe($api, 'POST', 'code.aendern', ['turnier' => $tid, 'alt' => $evaKennung, 'neu' => $alteKennung], $eva);
pruefe($s === 400 && $d['meldung'] === $neutral, 'Alte Kennung ist 180 Tage gesperrt');
[$s, $d] = rufe($api, 'POST', 'code.aendern', ['turnier' => $tid, 'alt' => $evaKennung, 'neu' => $kontoKennung], $eva);
pruefe($s === 400 && $d['meldung'] === $neutral, 'Turnierweit vergebene Kennung neutral abgelehnt');
[$s, $d] = rufe($api, 'POST', 'code.aendern', ['turnier' => $tid, 'alt' => $evaKennung, 'neu' => '735194'], $vLeitung);
pruefe($s === 401, 'Konto-Sitzung ändert keine persönliche Kennung');
[$s, $d] = rufe($api, 'GET', 'codes', null, $vLeitung, ['turnier' => $tid]);
$maxInListe = null;
foreach ($d['codes'] as $c) if ($c['bezug'] === 'l-max') $maxInListe = $c['code'];
pruefe($maxInListe === $maxKennung, 'Leitung sieht geänderte Kennung weiterhin unter Zugänge');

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
// Vierstellige Kennungen durchprobieren: falsche werden ab sechs je Anschluss abgewiesen, richtige kommen immer durch
for ($i = 0; $i < 30; $i++) {
    rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '999999'], null, [], '10.8.8.7');
}
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '999999'], null, [], '10.8.8.7');
pruefe($s === 429, 'falsche sechsstellige Kennungen nach sechs Fehlversuchen je Anschluss gebremst');
// Harte Sperre ab 20 Fehlversuchen je Anschluss: auch die richtige Kennung wird nicht mehr geprüft
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung], null, [], '10.8.8.7');
pruefe($s === 429 && !isset($d['token']), 'richtige Kennung von einem Anschluss mit über 20 Fehlversuchen wird abgewiesen');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung], null, [], '10.8.8.8');
pruefe($s === 200, 'richtige Kennung von einem unauffälligen Anschluss kommt durch (Halle bleibt nutzbar)');
for ($i = 0; $i < 201; $i++) {
    rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '999999'], null, [], '10.8.' . ($i % 20) . '.' . intdiv($i, 20));
}
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '999999'], null, [], '10.8.100.100');
pruefe($s === 429, 'nach 30 Fehlversuchen je Turnier werden falsche Kennungen gebremst');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung], null, [], '10.8.100.100');
pruefe($s === 429 && !isset($d['token']), 'turnierweit gedrosselt: Anschluss mit eigenem Fehlversuch bekommt auch mit richtiger Kennung keinen Zugang');
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung], null, [], '10.8.101.1');
pruefe($s === 200, 'turnierweit gedrosselt: Anschluss ohne Fehlversuch kommt mit richtiger Kennung durch');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '999999'], null, [], '10.8.101.2');
[$s2, $d2] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $maxKennung], null, [], '10.8.101.2');
pruefe($s2 === 429 && ($d2['fehler'] ?? '') === 'zu_viele_versuche', 'nach einem Fehlversuch ist derselbe Anschluss bei turnierweiter Drosselung gesperrt, die Antwort verrät nichts');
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
pruefe($s === 200 && count($d['codes']) === 4 && count($codes) === 3 && count(array_unique($codes)) === 3 && !in_array($leitKennung, $codes, true) && preg_match('/^[0-9]{6}$/', $codes['sp1']) === 1, 'Kennungen angelegt, 6 Ziffern, eindeutig, nicht die Leitungskennung');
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
// Ab 08.12.2026: Pausenkiosk – Kennung einmal, vorzeitiges Ende, Sperrzeit und Tageskontingent auf dem Server
[, $d] = rufe($api, 'POST', 'station.oeffnen', ['turnier' => $tid, 'code' => $leitKennung, 'modus' => 'pausenraum', 'maxPause' => 15]);
$stationPause = $d['token'] ?? '';
$zeitVorPause = $zeit;
$stand = function () use ($api, $stationPause, $tid): int {
    [, $d] = rufe($api, 'GET', 'station.ereignisse', null, $stationPause, ['turnier' => $tid, 'ab' => '0']);
    return (int)($d['hoechsteSeq'] ?? 0);
};
$pauseMelden = function (array $r) use ($api, $stationPause, $stand): array {
    static $n = 0;
    $n++;
    return rufe($api, 'POST', 'station.melden', ['id' => 'st-' . str_pad(dechex($n), 32, 'a', STR_PAD_LEFT), 'seq' => $stand()] + $r, $stationPause);
};
$sp1 = $codes['sp1'];
[$s, $d] = rufe($api, 'POST', 'station.pruefen', ['code' => $sp1], $stationPause);
pruefe($s === 200 && $d['spieler'] === 'sp1' && $d['rest'] === 45 && $d['gesperrtBis'] === null && $d['laeuft'] === false, 'Pausenkiosk: Konto mit Standard 45 Minuten');
[$s] = $pauseMelden(['codeA' => $sp1, 'codeB' => $codes['sp2'] ?? '999999', 'minuten' => 10]);
pruefe($s === 400, 'Pausenkiosk: verschiedene Kennungen abgelehnt');
[$s] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 16]);
pruefe($s === 400, 'Pausenkiosk: Stationsgrenze 15 Minuten');
[$s, $d] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 10]);
pruefe($s === 200 && $d['spieler'] === 'sp1', 'Pausenkiosk: Pause angemeldet');
$zeit += 300;
[$s, $d] = rufe($api, 'POST', 'station.pruefen', ['code' => $sp1], $stationPause);
pruefe($s === 200 && $d['laeuft'] === true && $d['rest'] === 40, 'Pausenkiosk: laufende Pause zählt bis jetzt');
[$s, $d] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 5]);
pruefe($s === 400 && str_contains($d['meldung'] ?? '', 'bereits Pause'), 'Pausenkiosk: keine zweite Pause');
[$s] = $pauseMelden(['ende' => true, 'codeA' => $sp1, 'minuten' => 5]);
pruefe($s === 400, 'Pausenkiosk: Pausenende ohne Minuten');
[$s] = $pauseMelden(['ende' => 'ja', 'codeA' => $sp1]);
pruefe($s === 400, 'Pausenkiosk: Pausenende nur mit true');
[$s, $d] = $pauseMelden(['ende' => true, 'codeA' => $sp1]);
pruefe($s === 200, 'Pausenkiosk: Pause vorzeitig beendet');
[$s, $d] = $pauseMelden(['ende' => true, 'codeA' => $sp1]);
pruefe($s === 400 && str_contains($d['meldung'] ?? '', 'keine hier angemeldete Pause'), 'Pausenkiosk: Pausenende nur bei laufender Pause');
$zeit += 60;
[$s, $d] = rufe($api, 'POST', 'station.pruefen', ['code' => $sp1], $stationPause);
pruefe($s === 200 && $d['laeuft'] === false && $d['rest'] === 40 && $d['gesperrtBis'] === Api::iso($zeit - 60 + 1800), 'Pausenkiosk: nur genommene Zeit, Sperrzeit ab Ende');
[$s, $d] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 5]);
pruefe($s === 400 && str_contains($d['meldung'] ?? '', 'erst ab'), 'Pausenkiosk: Sperrzeit');
foreach ([15, 15] as $i => $m) {
    $zeit += 1800;
    [$s] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => $m]);
    pruefe($s === 200, 'Pausenkiosk: weitere Pause ' . ($i + 1));
    $zeit += $m * 60;
}
$zeit += 1800;
[$s, $d] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 15]);
pruefe($s === 400 && str_contains($d['meldung'] ?? '', 'nur noch 10 Minuten'), 'Pausenkiosk: Restkontingent');
[$s] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 10]);
pruefe($s === 200, 'Pausenkiosk: Rest genutzt');
$zeit += 600 + 1800;
[$s, $d] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 5]);
pruefe($s === 400 && str_contains($d['meldung'] ?? '', 'aufgebraucht'), 'Pausenkiosk: Kontingent aufgebraucht');
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $leitKennung]);
$tokLeitPause = $d['token'] ?? '';
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('pause-grenzen-sp', 'turnier.daten', ['pauseKontingent' => 0, 'pauseSperre' => 0])]], $tokSp, ['turnier' => $tid]);
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('pause-grenzen-h', 'turnier.daten', ['pauseKontingent' => 0, 'pauseSperre' => 0])]], $tokH, ['turnier' => $tid]);
[$s, $d] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 5]);
pruefe($s === 400, 'Pausenkiosk: Grenzen von Spieler/Helfer zählen nicht');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('pause-grenzen-l', 'turnier.daten', ['pauseKontingent' => 0, 'pauseSperre' => 0])]], $tokLeitPause, ['turnier' => $tid]);
pruefe($s === 200, 'Pausenkiosk: Leitung hebt Grenzen auf');
[$s] = $pauseMelden(['codeA' => $sp1, 'codeB' => $sp1, 'minuten' => 5]);
pruefe($s === 200, 'Pausenkiosk: ohne Grenze wieder möglich');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('pause-grenzen-l2', 'turnier.daten', ['pauseKontingent' => 45, 'pauseSperre' => 30])]], $tokLeitPause, ['turnier' => $tid]);
$zeit = $zeitVorPause;
[$s] = rufe($api, 'POST', 'station.beenden', ['turnier' => $tid, 'code' => $leitKennung], $stationPause);
pruefe($s === 200, 'Pausenkiosk: Station beendet');

// Ab 09.12.2026: Spielstart an der Spielfeld-Station
[, $d] = rufe($api, 'POST', 'station.oeffnen', ['turnier' => $tid, 'code' => $codes['h1'], 'modus' => 'spielfeld']);
$stationFeld = $d['token'] ?? '';
$standFeld = function () use ($api, $stationFeld, $tid): int {
    [, $d] = rufe($api, 'GET', 'station.ereignisse', null, $stationFeld, ['turnier' => $tid, 'ab' => '0']);
    return (int)($d['hoechsteSeq'] ?? 0);
};
$startMelden = function (array $r) use ($api, $stationFeld, $standFeld): array {
    static $n = 0;
    $n++;
    return rufe($api, 'POST', 'station.melden', ['id' => 'st-' . str_pad(dechex($n), 32, 'b', STR_PAD_LEFT), 'seq' => $standFeld(),
        'konkurrenz' => 'k1', 'spiel' => 'g1-sp1-sp2', 'a' => 'sp1', 'b' => 'sp2'] + $r, $stationFeld);
};
[$s, $d] = rufe($api, 'POST', 'station.pruefen', ['code' => $sp1, 'zweck' => 'start'], $stationFeld);
pruefe($s === 200 && $d['rolle'] === 'spieler' && $d['spieler'] === 'sp1' && $d['darfErgebnis'] === false, 'Spielstart: Spielerkennung geprüft');
[$s, $d] = rufe($api, 'POST', 'station.pruefen', ['code' => $codes['h1'], 'zweck' => 'start'], $stationFeld);
pruefe($s === 200 && $d['rolle'] === 'helfer' && $d['darfErgebnis'] === true, 'Spielstart: Helferkennung geprüft');
[$s] = $startMelden(['start' => true, 'codeA' => $sp1, 'codeB' => $sp1]);
pruefe($s === 400, 'Spielstart: nur eine Kennung');
[$s] = $startMelden(['start' => 1, 'codeA' => $sp1]);
pruefe($s === 400, 'Spielstart: start nur als true');
[$s] = $startMelden(['start' => true, 'codeA' => '000000']);
pruefe($s === 401, 'Spielstart: falsche Kennung');
[$s, $d] = $startMelden(['start' => true, 'codeA' => $sp1]);
pruefe($s === 200 && $d['spieler'] === 'sp1', 'Spielstart: Spieler startet');
$letzterStart = function () use ($api, $leit, $tid): ?array {
    [, $d] = rufe($api, 'GET', 'events', null, $leit, ['turnier' => $tid, 'ab' => '0']);
    $starts = array_values(array_filter($d['ereignisse'] ?? [], static fn(array $e): bool => $e['art'] === 'station.start'));
    return $starts === [] ? null : json_decode(json_encode(end($starts)), true);
};
$e = $letzterStart();
pruefe(($e['daten']['spieler'] ?? null) === 'sp1' && ($e['autor']['rolle'] ?? null) === 'helfer' && !isset($e['daten']['codeA']), 'Spielstart: Spieler-ID vom Server, keine Kennung gespeichert');
[$s, $d] = $startMelden(['start' => true, 'codeA' => $codes['h1']]);
$e = $letzterStart();
pruefe($s === 200 && is_array($e) && !array_key_exists('spieler', $e['daten']), 'Spielstart: Helfer startet ohne Spieler-ID');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('fremd-start', 'station.start', ['konkurrenz' => 'k1', 'spiel' => 'x', 'a' => 'sp1', 'b' => 'sp2'])]], $tokH, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d) || in_array('fremd-start', array_column($d['abgelehnt'] ?? [], 'id'), true), 'Spielstart: nicht über die normale Schreibroute');
rufe($api, 'POST', 'station.beenden', ['turnier' => $tid, 'code' => $codes['h1']], $stationFeld);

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
[$s, $d] = rufe($api, 'POST', 'pool.speichern', ['spieler' => [
    ['id' => 'h1', 'vorname' => "Han\nna", 'nachname' => 'H', 'verein' => '', 'ttr' => 1025, 'ttrGeschaetzt' => true, 'appSpiele' => 7, 'wertungTurniere' => ['12345678'], 'lizenz' => 'NU-123', 'ttlive' => 12345],
    ['id' => 'h2', 'vorname' => 'Hugo', 'nachname' => 'H', 'verein' => '', 'ttrGeschaetzt' => true, 'appSpiele' => -3, 'lizenz' => '<script>', 'ttlive' => '12345'],
]], $vk);
$h = array_column($d['spieler'], null, 'id');
pruefe($s === 200 && $h['h1']['ttrGeschaetzt'] === true && $h['h1']['appSpiele'] === 7 && $h['h1']['lizenz'] === 'NU-123' && $h['h1']['ttlive'] === 12345 && $h['h1']['vorname'] === 'Hanna' && !isset($h['h1']['wertungTurniere']),
    'Pool: geschätzter Wert, App-Spiele, Lizenz; Steuerzeichen entfernt; keine Turnierliste je Person');
pruefe(!isset($h['h2']['ttrGeschaetzt']) && !isset($h['h2']['appSpiele']) && !isset($h['h2']['lizenz']) && !isset($h['h2']['ttlive']), 'Pool: ungültige Zusatzfelder verworfen (geschätzt nur mit Wert)');
[$s] = rufe($api, 'POST', 'pool.speichern', ['spieler' => [['id' => "h3\n", 'vorname' => 'X', 'nachname' => 'Y', 'verein' => '']]], $vk);
pruefe($s === 400, 'Pool-ID mit Zeilenumbruch abgewiesen');
rufe($api, 'POST', 'pool.loeschen', ['ids' => ['h1', 'h2']], $vk);
[, $d2] = registrierungMitMail($api, ['name' => 'TTC Süd', 'email' => 'sued@example.org', 'passwort' => 'suedsued1', 'volljaehrig' => true, 'bedingungen' => true]);
[, $d] = rufe($api, 'GET', 'pool', null, $d2['token']);
pruefe($d['spieler'] === [], 'Pool ist je Konto getrennt');
[$s] = rufe($api, 'POST', 'pool.speichern', ['spieler' => [['id' => 'p3', 'vorname' => '', 'nachname' => '', 'verein' => '']]], $vk);
pruefe($s === 400, 'Pool: Name ist Pflicht');
rufe($api, 'POST', 'pool.loeschen', ['ids' => ['p2']], $vk);
[, $d] = rufe($api, 'GET', 'pool', null, $vk);
pruefe(count($d['spieler']) === 1, 'Pool löschen');
[$s] = rufe($api, 'POST', 'turnier.uebersicht', ['turnier' => $tid, 'text' => "Gruppe A\n 1 Anna"], $leit);
pruefe($s === 200, 'Übersicht hochladen');
[$s] = rufe($api, 'POST', 'turnier.uebersicht', ['turnier' => $tid, 'text' => 'x'], $tokSp);
pruefe($s === 401 || $s === 403, 'Übersicht nur von der Leitung');
rufe($api, 'POST', 'turnier.sichern', ['turnier' => $tid], $leit);
$m = mailAn($mailer, 'nord@example.org');
pruefe($m !== null && str_contains($m->text, 'Aktueller Stand') && str_contains($m->text, '1 Anna'), 'Sicherungsmail enthält die Übersicht');
rufe($api, 'POST', 'konto.loeschen', ['passwort' => 'nordnord1', 'sparteLoeschen' => true], $vk);
[, $d] = rufe($api, 'POST', 'login', ['email' => 'nord@example.org', 'passwort' => 'nordnord1']);
pruefe(!isset($d['token']), 'Konto mit Pool und Codes gelöscht');

echo "Etappe 4: Android-Zentrale (Übernahme, Rückgabe, Sicherung)\n";
$mailer4 = new TestMailer();
$api = neueApi($mailer4);
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Admin', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = registrierungMitMail($api, ['name' => 'TTC Zentral', 'email' => 'z@example.org', 'passwort' => 'zentral12', 'volljaehrig' => true, 'bedingungen' => true]);
$zk = $d['token'];
[, $d] = registrierungMitMail($api, ['name' => 'Fremd', 'email' => 'f@example.org', 'passwort' => 'fremd1234', 'volljaehrig' => true, 'bedingungen' => true]);
$fk = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Hallenturnier', 'datum' => '2026-12-12'], $zk);
$tid = $d['turnier']['id'];
$zl = $d['token'];
$zKennung = $d['leitung']['code'];
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('z4-000001'), ereignis('z4-000002')]], $zl, ['turnier' => $tid]);
rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'spieler', 'bezug' => 'sp1', 'name' => 'Anna'], ['rolle' => 'spieler', 'bezug' => 'sp2', 'name' => 'Ben']]], $zl);
[, $d] = rufe($api, 'GET', 'codes', null, $zl, ['turnier' => $tid]);
$c4 = [];
foreach ($d['codes'] as $c) {
    $c4[$c['bezug']] = $c['code'];
}
$zug = ['turnier' => $tid, 'zentrale' => 'Zentrale TTC (z-abc)', 'zentraleId' => 'z-abcdefghij'];
[$s] = rufe($api, 'POST', 'zentrale.uebernehmen', $zug, $fk);
pruefe($s === 403, 'Übernahme nur durch das Eigentümer-Konto');
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $zKennung]);
[$s] = rufe($api, 'POST', 'zentrale.uebernehmen', $zug, $d['token']);
pruefe($s === 401, 'Übernahme braucht Konto-Anmeldung (Leitungskennung reicht nicht)');
[$s, $d] = rufe($api, 'POST', 'zentrale.uebernehmen', $zug, $zk);
$rollen4 = array_map(fn($c) => $c['rolle'], $d['codes']);
pruefe($s === 200 && count($d['codes']) === 3 && $rollen4[0] === 'leitung' && $d['turnier']['zentrale'] === 'Zentrale TTC (z-abc)', 'Übernahme liefert Kennungen (inkl. Leitung) und Einstellungen');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('z4-000003')]], $zl, ['turnier' => $tid]);
pruefe($s === 409 && str_contains($d['meldung'], 'Zentrale'), 'gesperrt: online keine neuen Einträge');
[$s] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'helfer', 'bezug' => 'h1', 'name' => 'Hilde']]], $zl);
pruefe($s === 409, 'gesperrt: keine Code-Änderungen');
[$s, $d] = rufe($api, 'GET', 'events', null, $zl, ['turnier' => $tid, 'ab' => '0']);
pruefe($s === 200 && count($d['ereignisse']) === 2, 'gesperrt: Lesen geht weiter');
[$s] = rufe($api, 'POST', 'zentrale.uebernehmen', ['turnier' => $tid, 'zentrale' => 'Andere', 'zentraleId' => 'z-andere123'], $zk);
pruefe($s === 409, 'zweite Zentrale: Konflikt');
[$s] = rufe($api, 'POST', 'zentrale.rueckgabe', ['turnier' => $tid, 'zentraleId' => 'z-andere123', 'ereignisse' => []], $zk);
pruefe($s === 409, 'Rückgabe nur von der übernehmenden Zentrale');
$ru = ['turnier' => $tid, 'zentraleId' => 'z-abcdefghij', 'ereignisse' => [
    ereignis('z4-000002') + ['autor' => ['rolle' => 'leitung', 'name' => 'Max']],
    ereignis('z4-000010', 'spiel.ergebnis') + ['autor' => ['rolle' => 'spieler', 'name' => 'Anna', 'spieler' => 'sp1']],
    ereignis('z4-000011') + ['autor' => ['rolle' => 'admin', 'name' => '']],
]];
[$s, $d] = rufe($api, 'POST', 'zentrale.rueckgabe', $ru, $zk);
pruefe($s === 200 && count($d['angenommen']) === 3, 'Rückgabe: Ereignisse angenommen (bekannte doppelt harmlos)');
[, $d] = rufe($api, 'GET', 'events', null, $zk, ['turnier' => $tid, 'ab' => '0']);
$autoren = array_map(fn($e) => $e['autor']['rolle'] . ':' . $e['autor']['name'] . ':' . ($e['autor']['spieler'] ?? ''), $d['ereignisse']);
pruefe(count($d['ereignisse']) === 4 && $autoren[2] === 'spieler:Anna:sp1' && $autoren[3] === 'leitung:Zentrale:', 'Rückgabe: Autoren wie auf der Zentrale');
[$s, $d] = rufe($api, 'POST', 'zentrale.freigeben', ['turnier' => $tid, 'zentraleId' => 'z-abcdefghij',
    'codes' => [['rolle' => 'spieler', 'bezug' => 'sp1', 'name' => 'Anna', 'code' => $c4['sp1'], 'gesperrt' => false, 'helfer' => true],
                ['rolle' => 'helfer', 'bezug' => 'h9', 'name' => 'Hanna', 'code' => '739142', 'gesperrt' => false],
                ['rolle' => 'leitung', 'bezug' => 'l-z', 'name' => 'Leiter Z', 'code' => '583914', 'gesperrt' => false]],
    'einstellungen' => ['sicherungAn' => ['z@example.org'], 'sicherungTakt' => 60],
    'uebersicht' => ['text' => 'Stand von der Zentrale']], $zk);
pruefe($s === 200 && $d['turnier']['zentrale'] === null, 'Freigeben hebt die Sperre auf');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('z4-000003')]], $zl, ['turnier' => $tid]);
pruefe($s === 200, 'nach der Rückgabe: online wieder beschreibbar');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '739142']);
pruefe($s === 200 && $d['rolle'] === 'helfer' && $d['name'] === 'Hanna', 'Kennungen von der Zentrale gelten online');
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $c4['sp2']]);
pruefe($s === 401, 'auf der Zentrale entfernte Kennung gilt nicht mehr');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $c4['sp1']]);
pruefe($s === 200 && $d['helfer'] === true, 'Helfer-Recht von der Zentrale übernommen');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => '583914']);
pruefe($s === 200 && $d['rolle'] === 'leitung' && $d['name'] === 'Leiter Z', 'Leitungskennung von der Zentrale übernommen');
// Auf der Zentrale angelegtes Turnier hochladen
$neuId = '47381920';
[$s] = rufe($api, 'POST', 'zentrale.rueckgabe', ['turnier' => $neuId, 'zentraleId' => 'z-abcdefghij', 'ereignisse' => []], $zk);
pruefe($s === 404, 'unbekanntes Turnier ohne Angaben: nicht gefunden');
[$s, $d] = rufe($api, 'POST', 'zentrale.rueckgabe', ['turnier' => $neuId, 'zentraleId' => 'z-abcdefghij', 'zentrale' => 'Zentrale TTC',
    'neu' => ['name' => 'Offline-Turnier', 'datum' => '2026-12-13'],
    'ereignisse' => [ereignis('z4-000100', 'turnier.angelegt', ['name' => 'Offline-Turnier']) + ['autor' => ['rolle' => 'leitung', 'name' => 'TTC Zentral']]]], $zk);
pruefe($s === 200 && $d['hoechsteSeq'] > 0, 'Turnier von der Zentrale online angelegt');
rufe($api, 'POST', 'zentrale.freigeben', ['turnier' => $neuId, 'zentraleId' => 'z-abcdefghij'], $zk);
[, $d] = rufe($api, 'GET', 'turniere', null, $zk);
pruefe(count(array_filter($d['turniere'], fn($t) => $t['id'] === $neuId && $t['zentrale'] === null)) === 1, 'neues Turnier gehört dem Konto, nicht gesperrt');
[$s] = rufe($api, 'POST', 'zentrale.rueckgabe', ['turnier' => $neuId, 'zentraleId' => 'z-abcdefghij', 'ereignisse' => []], $fk);
pruefe($s === 403 || $s === 409, 'fremdes Konto kann nicht zurückgeben');
// Sicherung über den Online-Server
$sich = ['format' => 'tt-turnier-sicherung', 'version' => 1, 'erstellt' => '2026-12-12T10:00:00Z',
    'turnier' => ['id' => '47381920', 'name' => 'Offline-Turnier', 'datum' => null, 'modus' => 'online'],
    'ereignisse' => [ereignis('z4-000200', 'turnier.abgeschlossen', [])]];
// Etappe 10: neue Konten senden Sicherungen nur an die eigene Adresse, bis sie freigegeben sind
[$s, $d] = rufe($api, 'POST', 'sicherung.senden', ['turnier' => ['id' => '47381920', 'name' => 'Offline-Turnier'], 'empfaenger' => ['sicherung@example.org'], 'sicherung' => $sich], $zk);
pruefe($s === 403, 'Neues Konto: Sicherung von der Zentrale nur an die eigene Adresse');
[$s] = rufe($api, 'POST', 'sicherung.senden', ['turnier' => ['id' => '47381920', 'name' => 'Offline-Turnier'], 'empfaenger' => ['z@example.org'], 'sicherung' => $sich], $zk);
pruefe($s === 200 && mailAn($mailer4, 'z@example.org') !== null, 'Neues Konto: an die eigene Adresse geht es');
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123'], null, [], '10.4.0.9');
$adm4 = $d['token'];
[, $d] = rufe($api, 'GET', 'sparten', null, $adm4);
$zid4 = array_values(array_filter($d['sparten'], fn($k) => $k['verein'] === 'TTC Zentral'))[0]['id'];
rufe($api, 'POST', 'sparte.anmeldung', ['id' => $zid4, 'anmeldung' => 'frei'], $adm4);
// Ab 0.17: fremde Adresse bekommt erst einen Bestätigungslink
[$s, $d] = rufe($api, 'POST', 'sicherung.senden', ['turnier' => ['id' => '47381920', 'name' => 'Offline-Turnier'], 'empfaenger' => ['sicherung@example.org'], 'sicherung' => $sich], $zk);
$bm = mailAn($mailer4, 'sicherung@example.org');
preg_match('~#/sicherung/([A-Z0-9-]+)/([a-f0-9]{64})~', (string)$bm?->text, $bx);
pruefe($s === 200 && $d['gesendetAn'] === [] && ($d['unbestaetigt'] ?? false) === true && $bm !== null && $bm->anhangName === null, 'Zentrale: neuer Empfänger bekommt zuerst nur den Bestätigungslink');
rufe($api, 'POST', 'sicherung.bestaetigen', ['turnier' => $bx[1] ?? '', 'schluessel' => $bx[2] ?? '']);
[$s, $d] = rufe($api, 'POST', 'sicherung.senden', ['turnier' => ['id' => '47381920', 'name' => 'Offline-Turnier', 'datum' => '2026-12-13'],
    'empfaenger' => ['sicherung@example.org'], 'anlass' => 'Turnier abgeschlossen (Zentrale)',
    'uebersicht' => ['text' => "Sieger: Anna", 'zeit' => '2026-12-12T10:00:00Z'], 'sicherung' => $sich], $zk);
$m = mailAn($mailer4, 'sicherung@example.org');
pruefe($s === 200 && $m !== null && str_contains($m->text, 'Sieger: Anna') && str_contains($m->text, 'abgeschlossen') && str_contains($m->text, 'Zentrale')
    && $m->anhangName !== null && str_contains((string)$m->anhangInhalt, 'z4-000200'), 'Sicherungsmail von der Zentrale mit Anhang');
[$s] = rufe($api, 'POST', 'sicherung.senden', ['turnier' => ['id' => 'x'], 'empfaenger' => ['a@example.org'], 'sicherung' => $sich], $zk);
pruefe($s === 400, 'Sicherung von der Zentrale: Angaben werden geprüft');
[$s] = rufe($api, 'POST', 'sicherung.senden', ['turnier' => ['id' => '47381920', 'name' => 'X'], 'empfaenger' => ['a@example.org'], 'sicherung' => $sich], null);
pruefe($s === 401, 'Sicherung von der Zentrale nur mit Konto');

echo "Etappe 7: Datenschutz beim Abholen (Zuschauer)\n";
$api = neueApi(new TestMailer());
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = registrierungMitMail($api, ['name' => 'TTC Süd', 'email' => 'sued@example.org', 'passwort' => 'suedsued1', 'volljaehrig' => true, 'bedingungen' => true]);
$vk = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Jugend', 'datum' => null], $vk);
$tid = $d['turnier']['id'];
$leit = $d['token'];
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'spieler', 'bezug' => 'sp1', 'name' => 'Lea Löwe']]], $leit);
$codeLea = array_values(array_filter($d['codes'], fn($c) => $c['bezug'] === 'sp1'))[0]['code'];
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codeLea]);
$tokLea = $d['token'];
rufe($api, 'POST', 'events', ['ereignisse' => [
    ereignis('d7-000001', 'spieler.angelegt', ['id' => 'sp1', 'vorname' => 'Lea', 'nachname' => 'Löwe', 'verein' => 'TSV', 'ttr' => 1200, 'ttrGeschaetzt' => true, 'jahrgang' => 2012, 'geschlecht' => 'w', 'pool' => 'p-123', 'abgleich' => ['quelle' => 'livepz', 'stand' => 'aktuell', 'am' => '2026-11-30', 'wert' => 1200, 'nr' => 12345]]),
    ereignis('d7-000002', 'spiel.aufgerufen', ['konkurrenz' => 'k1', 'spiel' => 'g0-a-b', 'tisch' => 2, 'schiri' => ['name' => 'Opa Paul']]),
    ereignis('d7-000003', 'spiel.aufgerufen', ['konkurrenz' => 'k1', 'spiel' => 'g0-a-c', 'tisch' => 3, 'schiri' => ['name' => 'Lea Löwe', 'spieler' => 'sp1']]),
]], $leit, ['turnier' => $tid]);
gestartet($api, $tid, $leit);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
$sp = $d['ereignisse'][0]['daten'];
pruefe($d['sicht'] === 'zuschauer' && $sp['nachname'] === 'Löwe' && $sp['ttr'] === 1200 && $sp['verein'] === 'TSV', 'Zuschauer: Name, Verein und TTR bleiben');
pruefe(!isset($sp['jahrgang']) && !isset($sp['geschlecht']) && !isset($sp['pool']) && !isset($sp['ttrGeschaetzt']) && !isset($sp['abgleich']), 'Zuschauer: kein Jahrgang, kein Geschlecht, kein Pool-Bezug, nicht „geschätzt“, kein LivePZ-Abgleich');
pruefe(!isset($d['ereignisse'][1]['daten']['schiri']) && $d['ereignisse'][1]['daten']['tisch'] === 2, 'Zuschauer: frei eingetippter Schiedsrichter fehlt, Aufruf bleibt');
pruefe($d['ereignisse'][2]['daten']['schiri'] === ['spieler' => 'sp1'], 'Zuschauer: Schiedsrichter nur als Spieler-Bezug');
pruefe(array_unique(array_map(fn($e) => $e['autor']['name'], $d['ereignisse'])) === [''], 'Zuschauer: keine Namen der Eintragenden');
[, $d] = rufe($api, 'GET', 'events', null, $tokLea, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'spieler' && !isset($d['ereignisse'][0]['daten']['abgleich']) && !isset($d['ereignisse'][0]['daten']['jahrgang']) && !isset($d['ereignisse'][0]['daten']['geschlecht']) && $d['ereignisse'][1]['daten']['schiri']['name'] === 'Opa Paul' && $d['ereignisse'][0]['autor']['name'] === 'TTC Süd', 'Spielerkennung: Namen und Schiedsrichter, aber kein Jahrgang/Geschlecht');
[, $d] = rufe($api, 'GET', 'events', null, $leit, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'voll' && $d['ereignisse'][0]['daten']['jahrgang'] === 2012 && $d['ereignisse'][0]['daten']['pool'] === 'p-123' && $d['ereignisse'][0]['daten']['abgleich']['wert'] === 1200 && !isset($d['ereignisse'][0]['daten']['abgleich']['nr']), 'Leitung: alles sichtbar, Prüfvermerk ohne Spieler-Nummer (ab 0.38)');
[, $d] = rufe($api, 'GET', 'events', null, str_repeat('ab', 32), ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'zuschauer' && !isset($d['ereignisse'][0]['daten']['jahrgang']), 'ungültiges Token: wie Zuschauer');
// Kurzform: nur die Leitung kann sie einschalten
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('d7-000004', 'spiel.ergebnis', ['namen' => 'kurz'])]], $tokLea, ['turnier' => $tid]);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'zuschauer', 'Kurzform nicht über fremde Ereignisarten');
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('d7-000005', 'turnier.daten', ['namen' => 'kurz'])]], $leit, ['turnier' => $tid]);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'kurz' && $d['ereignisse'][0]['daten']['nachname'] === 'L.' && $d['ereignisse'][0]['daten']['vorname'] === 'Lea', 'Kurzform: „Lea L.“ für Zuschauer');
[, $d] = rufe($api, 'GET', 'events', null, $leit, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'voll' && $d['ereignisse'][0]['daten']['nachname'] === 'Löwe', 'Kurzform: Leitung sieht den vollen Namen');
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('d7-000006', 'turnier.daten', ['ort' => 'Halle']), ereignis('d7-000007', 'turnier.daten', ['namen' => 'voll'])]], $leit, ['turnier' => $tid]);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'zuschauer' && $d['ereignisse'][0]['daten']['nachname'] === 'Löwe', 'Kurzform zurückgenommen: wieder voller Name');
// Ab 0.24: 7 Tage nach dem Abschluss sehen Zuschauer nur noch die Turnier-Angaben
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('d7-ende001', 'turnier.abgeschlossen', [])]], $leit, ['turnier' => $tid]);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['fenster'] === 'offen' && count($d['ereignisse']) > 3, 'Abgeschlossen: Zuschauer sehen die Ergebnisse noch');
$zeit += 8 * 86400;
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
$arten = array_unique(array_map(fn($e) => explode('.', $e['art'])[0], $d['ereignisse']));
pruefe($d['fenster'] === 'nach' && array_values($arten) === ['turnier'] && isset($d['filter']), '8 Tage nach dem Abschluss: Zuschauer nur noch Turnier-Angaben, eigene Filter-Kennung');
[, $d] = rufe($api, 'GET', 'events', null, $leit, ['turnier' => $tid, 'ab' => '0']);
pruefe($d['sicht'] === 'voll' && !isset($d['fenster']) && count($d['ereignisse']) > 5, 'Leitung sieht weiter alles');
$zeit -= 8 * 86400;
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('d7-ende002', 'turnier.wiedereroeffnet', [])]], $leit, ['turnier' => $tid]);
pruefe(Api::kurzname(' élise ') === 'É.' && Api::kurzname('') === '', 'Kurzform mit Umlauten und leerem Namen');

echo "Etappe 9: Aufgaben der Helfer, abgelehnte Einträge, Kasse nur in voller Sicht\n";
$zeit = 1_800_000_000; // 15.01.2027
$mailer = new TestMailer();
$api = neueApi($mailer);
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Admin', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = registrierungMitMail($api, ['name' => 'TTC Süd', 'email' => 'sued@example.org', 'passwort' => 'suedpass1', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.9.0.1');
$konto = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Frühjahrsturnier', 'datum' => '2027-02-20'], $konto);
$tid = $d['turnier']['id'];
$leit = $d['token'];
gestartet($api, $tid, $leit);
[$s, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [
    ['rolle' => 'helfer', 'bezug' => 'h-kasse1', 'name' => 'Kasse Eva', 'aufgaben' => ['kasse']],
    ['rolle' => 'helfer', 'bezug' => 'h-aufruf1', 'name' => 'Sprecher Tom', 'aufgaben' => ['tischaufruf']],
    ['rolle' => 'helfer', 'bezug' => 'h-alt1', 'name' => 'Helfer Ali'],
    ['rolle' => 'spieler', 'bezug' => 'sp1', 'name' => 'Sven Spieler'],
]], $leit);
$codes = [];
foreach ($d['codes'] as $c) {
    $codes[$c['bezug']] = $c;
}
pruefe($s === 200 && $codes['h-kasse1']['aufgaben'] === ['kasse'] && $codes['h-alt1']['aufgaben'] === ['ergebnisse', 'aufruf'], 'Helferkennungen mit Aufgaben (Standard: Ergebnisse + Aufruf)');
[$s, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'helfer', 'bezug' => 'h-leer1', 'name' => 'X', 'aufgaben' => ['nix']]]], $leit);
pruefe($s === 400, 'Helferkennung ohne gültige Aufgabe abgewiesen');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codes['h-kasse1']['code']]);
$kasse = $d['token'];
pruefe($s === 200 && $d['rolle'] === 'helfer' && $d['aufgaben'] === ['kasse'], 'Anmeldung als Kasse: Aufgaben in der Antwort');
[, $d] = rufe($api, 'GET', 'turnier', null, $kasse, ['id' => $tid]);
pruefe($d['turnier']['rechte'] === 'helfer' && $d['turnier']['aufgaben'] === ['kasse'] && !isset($d['turnier']['schiriHelfer']), 'GET turnier: Kasse erhält keine Helferliste');
$sprecherCode = $codes['h-aufruf1']['code'];
[$s, $d] = rufe($api, 'GET', 'turnier', null, $leit, ['id' => $tid]);
pruefe($s === 200 && $d['turnier']['schiriHelfer'] === ['Helfer Ali', 'Kasse Eva', 'Sprecher Tom'], 'Leitung erhält nur die Namen aktiver Helfer');
[$s, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $sprecherCode]);
$sprecher = $d['token'];
[$s, $d] = rufe($api, 'GET', 'turnier', null, $sprecher, ['id' => $tid]);
pruefe($s === 200 && $d['turnier']['aufgaben'] === ['tischaufruf'] && $d['turnier']['schiriHelfer'] === ['Helfer Ali', 'Kasse Eva', 'Sprecher Tom'], 'Helfer mit Tischaufruf sieht die Helferliste');
[$s, $d] = rufe($api, 'GET', 'turnier', null, $spTok, ['id' => $tid]);
pruefe($s === 200 && !isset($d['turnier']['schiriHelfer']), 'Spieler erhält keine Helferliste');
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codes['sp1']['code']]);
$spTok = $d['token'];
$ev9 = fn(string $id, string $art, array $daten = ['spiel' => 'x']) => ['id' => $id, 'art' => $art, 'daten' => $daten, 'zeit' => '2027-01-15T10:00:00Z', 'geraet' => 'geraet-k'];
rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev9('k9-000001', 'spieler.angelegt', ['id' => 'sp1', 'vorname' => 'Sven', 'nachname' => 'Spieler', 'verein' => 'TTC']),
    $ev9('k9-000002', 'turnier.daten', ['ort' => 'Halle', 'kasse' => ['aussteller' => 'TTC Süd e. V.', 'iban' => 'DE89370400440532013000']]),
]], $leit, ['turnier' => $tid]);
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev9('k9-000003', 'startgeld.gebucht', ['id' => 'b0001', 'spieler' => 'sp1', 'betrag' => 800, 'art' => 'bar']),
    $ev9('k9-000004', 'spiel.ergebnis'),
    $ev9('k9-000005', 'teilnehmer.eingecheckt', ['spieler' => 'sp1', 'da' => true]),
]], $kasse, ['turnier' => $tid]);
pruefe($s === 200 && count($d['angenommen']) === 2 && count($d['abgelehnt'] ?? []) === 1 && $d['abgelehnt'][0]['id'] === 'k9-000004' && $d['abgelehnt'][0]['fehler'] === 'keine_berechtigung',
    'Kasse: Startgeld und Check-in angenommen, Ergebnis einzeln abgelehnt (Rest gilt)');
[$s, $d] = rufe($api, 'POST', 'code.aufgaben', ['turnier' => $tid, 'bezug' => 'h-kasse1', 'aufgaben' => ['kasse', 'oberschiri']], $kasse);
pruefe($s === 403, 'Aufgaben ändern nur die Leitung');
[$s, $d] = rufe($api, 'POST', 'code.aufgaben', ['turnier' => $tid, 'bezug' => 'h-kasse1', 'aufgaben' => ['kasse', 'oberschiri']], $leit);
pruefe($s === 200 && $d['code']['aufgaben'] === ['kasse', 'oberschiri'], 'Leitung gibt der Kasse zusätzlich „Oberschiedsrichter“');
[$s, $d] = rufe($api, 'POST', 'code.aufgaben', ['turnier' => $tid, 'bezug' => 'h-kasse1', 'aufgaben' => []], $leit);
pruefe($s === 400, 'mindestens eine Aufgabe');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev9('k9-000006', 'spiel.entschieden'), $ev9('k9-000007', 'spiel.aufgerufen')]], $kasse, ['turnier' => $tid]);
pruefe($s === 200 && count($d['angenommen']) === 1 && ($d['abgelehnt'][0]['id'] ?? '') === 'k9-000007', 'Änderung gilt sofort ohne neue Anmeldung: entscheiden ja, aufrufen nein');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev9('k9-000008', 'startgeld.gebucht', ['id' => 'b0002', 'spieler' => 'sp1', 'betrag' => 1, 'art' => 'bar'])]], $spTok, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Spieler darf kein Startgeld buchen');
[, $d] = rufe($api, 'GET', 'events', null, $leit, ['turnier' => $tid, 'ab' => '0']);
$arten = array_column($d['ereignisse'], 'art');
$autorK = null;
foreach ($d['ereignisse'] as $e) {
    if ($e['art'] === 'startgeld.gebucht') {
        $autorK = $e['autor'];
    }
}
pruefe(in_array('startgeld.gebucht', $arten, true) && in_array('teilnehmer.eingecheckt', $arten, true) && $autorK === ['rolle' => 'helfer', 'name' => 'Kasse Eva', 'aufgaben' => ['kasse']],
    'Leitung sieht Kasse und Check-in; Autor mit Aufgaben');
$letzteSeq = $d['hoechsteSeq'];
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $codes['h-alt1']['code']]);
$aliTok = $d['token'];
[, $d] = rufe($api, 'GET', 'events', null, $aliTok, ['turnier' => $tid, 'ab' => '0']);
$arten = array_column($d['ereignisse'], 'art');
$daten = array_values(array_filter($d['ereignisse'], fn($e) => $e['art'] === 'turnier.daten'))[0]['daten'] ?? [];
pruefe($d['sicht'] === 'helfer' && !in_array('startgeld.gebucht', $arten, true) && !isset($daten['kasse']) && in_array('spieler.angelegt', $arten, true) && $d['bis'] === $letzteSeq,
    'Helfer ohne Aufgabe „Kasse“: Sicht „helfer“ ohne Zahlungen und Bankverbindung');
foreach ([[null, 'Zuschauer'], [$spTok, 'Spieler']] as [$tok, $wer]) {
    [, $d] = rufe($api, 'GET', 'events', null, $tok, ['turnier' => $tid, 'ab' => '0']);
    $arten = array_column($d['ereignisse'], 'art');
    $daten = null;
    foreach ($d['ereignisse'] as $e) {
        if ($e['art'] === 'turnier.daten') {
            $daten = $e['daten'];
        }
    }
    pruefe(!in_array('startgeld.gebucht', $arten, true) && !in_array('teilnehmer.eingecheckt', $arten, true) && $daten !== null && !isset($daten['kasse']) && $daten['ort'] === 'Halle'
        && $d['bis'] === $letzteSeq, "$wer: ohne Zahlungen, Check-in und Bankverbindung; „bis“ zeigt die zuletzt gelesene Laufnummer");
}
[, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev9('k9-000010', 'teilnehmer.eingecheckt', ['spieler' => 'sp1', 'da' => false]), $ev9('k9-000011', 'teilnehmer.eingecheckt', ['spieler' => 'sp1', 'da' => true])]], $leit, ['turnier' => $tid]);
$bisSoll = $d['hoechsteSeq'];
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => (string)$letzteSeq]);
pruefe($d['ereignisse'] === [] && $d['bis'] === $bisSoll && $d['mehr'] === false, 'Nur gefilterte Einträge: leere Liste, aber „bis“ rückt vor');
// 0.19 Leitstand: Start, Spielende und Pause für Helfer mit „Spielaufruf“, Tisch-Konkurrenz nur Leitung
$jetzt19 = gmdate('Y-m-d\\TH:i:s\\Z', $api->jetzt());
$ev19 = fn(string $id, string $art, array $daten, ?string $zeit = null) => ['id' => $id, 'art' => $art, 'daten' => $daten, 'zeit' => $zeit ?? $jetzt19, 'geraet' => 'geraet-k'];
$leitstand = fn(string $p) => [
    $ev19("$p-000001", 'spiel.gestartet', ['konkurrenz' => 'k', 'spiel' => 'x']),
    $ev19("$p-000002", 'spiel.zettel_zurueck', ['konkurrenz' => 'k', 'spiel' => 'x']),
    $ev19("$p-000003", 'spieler.pause', ['spieler' => ['sp1'], 'bis' => gmdate('Y-m-d\\TH:i:s\\Z', $api->jetzt() + 600)]),
    $ev19("$p-000004", 'spieler.pause_ende', ['spieler' => ['sp1']]),
];
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => $leitstand('k19h')], $aliTok, ['turnier' => $tid]);
pruefe($s === 200 && count($d['angenommen']) === 4 && ($d['abgelehnt'] ?? []) === [], 'Leitstand: Helfer mit Aufgabe „Spielaufruf“ trägt Start, Spielende und Pausen ein');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev19('k19-000005', 'tisch.konkurrenz', ['tisch' => 1, 'konkurrenz' => 'k'])]], $aliTok, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Leitstand: Tisch einer Konkurrenz zuordnen darf der Helfer nicht');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => $leitstand('k19k')], $kasse, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Leitstand: Kasse ohne „Spielaufruf“ darf weder Start/Spielende noch Pausen eintragen');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => $leitstand('k19s')], $spTok, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d), 'Leitstand: Spielerkennung ohne Helferrecht darf das nicht');
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'spieler', 'bezug' => 'sp19', 'name' => 'Pia Pause']]], $leit);
$code19 = array_values(array_filter($d['codes'] ?? [], fn($c) => $c['bezug'] === 'sp19'))[0]['code'] ?? '';
rufe($api, 'POST', 'code.helfer', ['turnier' => $tid, 'bezug' => 'sp19', 'helfer' => true], $leit);
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $code19]);
$d19tok = $d['token'] ?? null;
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => $leitstand('k19p')], $d19tok, ['turnier' => $tid]);
pruefe($s === 200 && array_column($d['angenommen'], 'id') === ['k19p-000001', 'k19p-000002'] && array_column($d['abgelehnt'] ?? [], 'id') === ['k19p-000003', 'k19p-000004'],
    'Leitstand: Spieler mit Helferrecht trägt Start/Spielende ein, aber keine Pausen (sonst ließen sich Gegner ausbremsen)');
$zukunft = gmdate('Y-m-d\\TH:i:s\\Z', $api->jetzt() + 3600);
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev19('k19-000006', 'spieler.pause', ['spieler' => ['sp1'], 'bis' => '2099-01-01T01:00:00Z'], $zukunft),
    $ev19('k19-000007', 'spiel.gestartet', ['konkurrenz' => 'k', 'spiel' => 'x'], '2027-01-15 10:00'),
]], $aliTok, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'Leitstand: vordatierte Einträge und Zeiten ohne ISO/UTC abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev19('k19-000009', 'spiel.aufgerufen', ['konkurrenz' => 'k', 'spiel' => 'x', 'tisch' => 1], $zukunft),
    $ev19('k19-000010', 'spieler.pause', ['spieler' => ['sp1'], 'bis' => '2026-12-01T10:00:00Z'], '2026-11-31T10:00:00Z'),
]], $aliTok, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'Leitstand: vordatierter Spielaufruf und ungültiger Kalendertag (31. November) abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ev19('k19-000008', 'tisch.konkurrenz', ['tisch' => 1, 'konkurrenz' => 'k'])]], $leit, ['turnier' => $tid]);
pruefe($s === 200 && count($d['angenommen']) === 1, 'Leitstand: Leitung ordnet einen Tisch einer Konkurrenz zu');
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
$arten = array_column($d['ereignisse'], 'art');
pruefe(in_array('spieler.pause', $arten, true) && in_array('spiel.gestartet', $arten, true) && in_array('tisch.konkurrenz', $arten, true),
    'Leitstand: Start, Pause und Tisch-Zuordnung sehen alle (alle Geräte rechnen gleich)');
// 0.34 Gruppenzettel: ausschließlich Leitung und Helfer mit Aufgabe „Spielaufruf“
$gruppen19 = fn(string $p) => [
    $ev19("$p-000001", 'gruppe.tisch', ['konkurrenz' => 'k', 'gruppe' => 1, 'tische' => [1, 2]]),
    $ev19("$p-000002", 'gruppe.zettel_zurueck', ['konkurrenz' => 'k', 'gruppe' => 1]),
    $ev19("$p-000003", 'gruppe.aufruf_zurueck', ['konkurrenz' => 'k', 'gruppe' => 1]),
];
foreach ([[$aliTok, 'Helfer mit Spielaufruf', true], [$leit, 'Leitung', true], [$kasse, 'Kasse', false], [$spTok, 'Spieler', false], [$d19tok, 'Spieler mit Helferrecht', false]] as $nr => [$tok, $wer, $erlaubt]) {
    [$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => $gruppen19("k34-$nr")], $tok, ['turnier' => $tid]);
    pruefe($s === 200 && count($d['angenommen']) === ($erlaubt ? 3 : 0) && count($d['abgelehnt'] ?? []) === ($erlaubt ? 0 : 3),
        "Gruppenzettel: $wer" . ($erlaubt ? ' darf zuweisen, zurückgeben und den Aufruf zurücknehmen' : ' wird bei allen drei Arten abgelehnt'));
}
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => $gruppen19('k34-zeit')], $aliTok, ['turnier' => $tid]);
pruefe($s === 200 && count($d['angenommen']) === 3, 'Gruppenzettel: ISO-Zeitprüfung akzeptiert gültige Einträge');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev19('k37-zukunft', 'gruppe.aufruf_zurueck', ['konkurrenz' => 'k', 'gruppe' => 1], $zukunft),
]], $aliTok, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'Gruppenaufruf zurücknehmen: vordatierter Eintrag wird abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev19('k34-zukunft', 'gruppe.tisch', ['konkurrenz' => 'k', 'gruppe' => 1, 'tische' => [1]], $zukunft),
]], $aliTok, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'Gruppenzettel: vordatierter Eintrag wird abgelehnt');
// 0.36 Spiel abbrechen/fortsetzen: nur Leitung und Helfer mit genau „aufruf“
$spiel36 = fn(string $p) => [
    $ev19("$p-000001", 'spiel.abgebrochen', ['konkurrenz' => 'k', 'spiel' => 'x']),
    $ev19("$p-000002", 'spiel.fortgesetzt', ['konkurrenz' => 'k', 'spiel' => 'x', 'tisch' => 1, 'ergebnisEintrag' => null, 'folgen' => []]),
];
foreach ([[$aliTok, 'Helfer mit Aufruf', true], [$leit, 'Leitung', true], [$sprecher, 'Helfer nur mit Tischaufruf', false], [$kasse, 'Kasse', false], [$spTok, 'Spieler', false], [$d19tok, 'Spieler mit Helferrecht', false]] as $nr => [$tok, $wer, $erlaubt]) {
    [$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => $spiel36("k36-$nr")], $tok, ['turnier' => $tid]);
    pruefe($s === 200 && count($d['angenommen']) === ($erlaubt ? 2 : 0) && count($d['abgelehnt'] ?? []) === ($erlaubt ? 0 : 2),
        "Spiel abbrechen/fortsetzen: $wer" . ($erlaubt ? ' darf beide Aktionen' : ' wird auf beiden Routen abgelehnt'));
}
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev19('k36-zukunft', 'spiel.abgebrochen', ['konkurrenz' => 'k', 'spiel' => 'x'], $zukunft),
]], $aliTok, ['turnier' => $tid]);
pruefe(abgelehnt($s, $d, 'ungueltig'), 'Spiel abbrechen: vordatierter Eintrag wird abgelehnt');
// 0.21 Spieler ersetzen: nur Leitung, Daten genau { konkurrenz, alt, neu }, kein Freitext (Gesundheitsdaten)
$ers = fn(string $id, array $daten) => $ev19($id, 'spieler.ersetzt', $daten);
foreach ([[$aliTok, 'Helfer mit Spielaufruf'], [$kasse, 'Kasse'], [$spTok, 'Spieler'], [$d19tok, 'Spieler mit Helferrecht']] as [$tok, $wer]) {
    [$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [$ers('k21-' . substr(md5($wer), 0, 6), ['konkurrenz' => 'k', 'alt' => 'sp1', 'neu' => 'sp2'])]], $tok, ['turnier' => $tid]);
    pruefe(abgelehnt($s, $d), "Ersetzen: $wer darf das nicht");
}
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [
    $ers('k21-000001', ['konkurrenz' => 'k', 'alt' => 'sp1', 'neu' => 'sp2', 'grund' => 'krank']),
    $ers('k21-000002', ['konkurrenz' => 'k', 'alt' => 'sp1', 'neu' => 'sp1']),
    $ers('k21-000003', ['konkurrenz' => 'k', 'alt' => 'SP1', 'neu' => 'sp2']),
    $ers('k21-000004', ['konkurrenz' => 'k', 'alt' => 'sp1']),
    $ers('k21-000005', ['konkurrenz' => 'k', 'alt' => ['sp1'], 'neu' => 'sp2']),
    $ers('k21-000006', ['konkurrenz' => 'k', 'alt' => 'sp1', 'neu' => 'sp2']),
]], $leit, ['turnier' => $tid]);
pruefe($s === 200 && array_column($d['angenommen'], 'id') === ['k21-000006']
    && array_column($d['abgelehnt'] ?? [], 'id') === ['k21-000001', 'k21-000002', 'k21-000003', 'k21-000004', 'k21-000005'],
    'Ersetzen: Leitung – nur genau Konkurrenz, alter und neuer Spieler (kein Grund-Text, gültige IDs, verschieden)');
pruefe(Api::ersetzungPruefen((object)['neu' => 'b', 'alt' => 'a', 'konkurrenz' => 'k']) === null && Api::ersetzungPruefen([]) !== null && Api::ersetzungPruefen('x') !== null,
    'Ersetzen: Prüfung unabhängig von der Reihenfolge der Felder, leere Angaben abgelehnt');
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['kasse' => ['aussteller' => 'TTC Süd e. V.', 'iban' => 'DE00 1234', 'ust' => 'befreit']], $konto);
pruefe($s === 400, 'Konto-Vorgabe Kasse: falsche IBAN abgewiesen');
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['kasse' => ['aussteller' => 'TTC Süd e. V.', 'iban' => 'de89 3704 0044 0532 0130 00', 'ust' => 'befreit', 'ustSatz' => 7]], $konto);
pruefe($s === 200 && $d['kasse']['iban'] === 'DE89370400440532013000' && $d['kasse']['ust'] === 'befreit' && $d['klassen'] === [], 'Konto-Vorgabe Kasse gespeichert (Klassen bleiben)');

// Neue Rechte-Profile dürfen jeweils nur die zugehörigen Ereignisse schreiben.
foreach (['checkin' => 'teilnehmer.eingecheckt', 'startgeld' => 'startgeld.gebucht',
    'tischaufruf' => 'spiel.gestartet', 'ergebnisse' => 'spiel.ergebnis', 'pause' => 'spieler.pause'] as $aufgabe => $erlaubt) {
    $bezug = 'h-einzeln-' . $aufgabe;
    [, $antwort] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [
        ['rolle' => 'helfer', 'bezug' => $bezug, 'name' => ucfirst($aufgabe), 'aufgaben' => [$aufgabe]],
    ]], $leit);
    $code = array_values(array_filter($antwort['codes'], fn($c) => $c['bezug'] === $bezug))[0]['code'];
    [, $anmeldung] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $code], null, [], '10.91.21.8');
    $profil = [
        $ev19($bezug . '-ci', 'teilnehmer.eingecheckt', ['spieler' => 'sp1', 'da' => true]),
        $ev19($bezug . '-zahl', 'startgeld.gebucht', ['id' => 'b1000', 'spieler' => 'sp1', 'betrag' => 100, 'art' => 'bar']),
        $ev19($bezug . '-start', 'spiel.gestartet', ['konkurrenz' => 'k', 'spiel' => 'x']),
        $ev19($bezug . '-erg', 'spiel.ergebnis', ['konkurrenz' => 'k', 'spiel' => 'x']),
        $ev19($bezug . '-pause', 'spieler.pause', ['spieler' => ['sp1'], 'bis' => Api::iso($api->jetzt() + 600)]),
    ];
    [$s, $antwort] = rufe($api, 'POST', 'events', ['ereignisse' => $profil], $anmeldung['token'], ['turnier' => $tid]);
    $passend = array_values(array_filter($profil, fn($e) => $e['art'] === $erlaubt))[0]['id'];
    pruefe($s === 200 && count($antwort['angenommen']) === 1 && count($antwort['abgelehnt']) === 4
        && !in_array($passend, array_column($antwort['abgelehnt'], 'id'), true), 'Helferrecht einzeln durchgesetzt: ' . $aufgabe);
    if ($aufgabe === 'checkin') {
        [, $antwort] = rufe($api, 'GET', 'events', null, $anmeldung['token'], ['turnier' => $tid]);
        $sichtbareArten = array_column($antwort['ereignisse'], 'art');
        pruefe(in_array('teilnehmer.eingecheckt', $sichtbareArten, true) && !in_array('startgeld.gebucht', $sichtbareArten, true)
            && !str_contains(json_encode($antwort), 'DE89370400440532013000'), 'Check-in-Kennung sieht Anwesenheit ohne Buchungen oder Bankdaten');
    }
}

echo "Etappe 9: Online-Anmeldung mit Warteliste\n";
[$s] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $tid]);
pruefe($s === 404, 'ohne Einstellungen keine Anmeldeseite');
$einst = [
    'turnier' => $tid, 'offen' => true, 'schluss' => null, 'hinweis' => 'Bitte pünktlich', 'angaben' => ['ttr'], 'ort' => 'Halle Süd',
    'konkurrenzen' => [['id' => 'herren', 'name' => 'Herren', 'art' => 'einzel', 'max' => 2, 'startgeld' => 800], ['id' => 'doppel', 'name' => 'Doppel', 'art' => 'doppel', 'max' => null, 'startgeld' => null]],
    'bank' => ['empfaenger' => 'TTC Süd e. V.', 'iban' => 'DE89370400440532013000', 'bic' => ''],
];
[$s] = rufe($api, 'POST', 'anmeldung.einstellungen', $einst, $spTok);
pruefe($s === 403, 'Anmeldung einrichten nur Leitung');
[$s] = rufe($api, 'POST', 'anmeldung.einstellungen', ['bank' => ['empfaenger' => 'X', 'iban' => 'DE89370400440532013001']] + $einst, $leit);
pruefe($s === 400, 'falsche IBAN abgewiesen');
[, $d2] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Ohne Datum', 'datum' => null], $konto);
[$s] = rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $d2['turnier']['id']] + $einst, $konto);
pruefe($s === 400, 'Anmeldung öffnen braucht ein Turnierdatum (Löschfrist)');
// Etappe 10: neue Konten bieten die Online-Anmeldung erst nach 7 Tagen an (oder nach Freigabe durch den Admin)
[$s, $d] = rufe($api, 'POST', 'anmeldung.einstellungen', $einst, $leit);
pruefe($s === 403 && str_contains($d['meldung'] ?? '', 'Administrator'), 'Neues Konto: Online-Anmeldung erst nach 7 Tagen');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
pruefe($d['freigabe']['erlaubt'] === false && $d['freigabe']['ab'] === Api::iso($zeit + 7 * 86400), 'Liste der Leitung nennt den Tag der Freigabe');
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123'], null, [], '10.9.0.9');
$admin9 = $d['token'];
[, $d] = rufe($api, 'GET', 'sparten', null, $admin9);
$sued = array_values(array_filter($d['sparten'], fn($k) => $k['verein'] === 'TTC Süd'))[0];
pruefe($sued['anmeldung'] === 'auto' && $sued['leitung'] === ['TTC Süd'], 'Sparte: Online-Anmeldung automatisch');
[$s] = rufe($api, 'POST', 'sparte.anmeldung', ['id' => $sued['id'], 'anmeldung' => 'frei'], $konto);
pruefe($s === 403, 'Freigabe nur durch den Admin');
[$s, $d] = rufe($api, 'POST', 'sparte.anmeldung', ['id' => $sued['id'], 'anmeldung' => 'frei'], $admin9);
pruefe($s === 200 && $d['sparte']['anmeldung'] === 'frei', 'Admin schaltet die Online-Anmeldung frei');
[$s, $d] = rufe($api, 'POST', 'anmeldung.einstellungen', $einst, $leit);
pruefe($s === 200 && $d['einstellungen']['offen'] === true && $d['einstellungen']['konkurrenzen'][0]['vorab'] === 0, 'Anmeldung geöffnet (Leitung sieht „vorab“)');
[$s, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $tid]);
pruefe($s === 200 && $d['moeglich'] === true && $d['belegung']['herren'] === ['plaetze' => 0, 'warteliste' => 0] && $d['einstellungen']['bank'] === null && !isset($d['anmeldungen']) && !isset($d['einstellungen']['konkurrenzen'][0]['vorab']),
    'Anmeldeseite öffentlich: Belegung ohne Namen, ohne Bankverbindung');
$person = fn(string $vn, string $mail, array $extra = []) => $extra + [
    'turnier' => $tid, 'vorname' => $vn, 'nachname' => 'Muster', 'verein' => 'TV', 'email' => $mail, 'ttr' => 1400,
    'konkurrenzen' => [['id' => 'herren']], 'volljaehrig' => true, 'datenschutz' => true,
];
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person('Ada', 'ada@example.org', ['ttr' => null]), null, [], '10.9.1.1');
pruefe($s === 400, 'Pflichtangabe TTR fehlt');
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person('Ada', 'ada@example.org', ['volljaehrig' => false]), null, [], '10.9.1.1');
pruefe($s === 400, 'Ab 0.17: ohne „mindestens 18“ keine Online-Anmeldung');
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person('Ada', 'ada@example.org', ['konkurrenzen' => [['id' => 'doppel', 'partner' => 'Doris D']]]), null, [], '10.9.1.1');
pruefe($s === 400, 'Doppelpartner ohne E-Mail abgewiesen (bestätigt selbst)');
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person('Ada', 'ada@example.org', ['datenschutz' => false]), null, [], '10.9.1.1');
pruefe($s === 400, 'ohne Datenschutzhinweis abgewiesen');
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person('Bot', 'bot@example.org', ['website' => 'x']), null, [], '10.9.1.1');
pruefe($s === 400, 'Fangfeld');
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person('Ada', 'ada@example.org', ['konkurrenzen' => [['id' => 'gibtsnicht']]]), null, [], '10.9.1.1');
pruefe($s === 400, 'unbekannte Konkurrenz abgewiesen');
$tf = ['turnier' => $tid, 'konkurrenz' => $einst['konkurrenzen'][0], 'freigegeben' => false];
[$s] = rufe($api, 'POST', 'anmeldung.freigabe', $tf, $spTok);
pruefe($s === 403, 'Konkurrenzfreigabe nur durch die Turnierleitung');
[$s, $d] = rufe($api, 'POST', 'anmeldung.freigabe', $tf, $leit);
pruefe($s === 200 && $d['einstellungen']['konkurrenzen'][0]['freigegeben'] === false && $d['einstellungen']['offen'], 'Schließen einer Konkurrenz lässt Turnier und andere Konkurrenzen offen');
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person('Ada', 'ada@example.org'), null, [], '10.9.1.1');
pruefe($s === 400, 'Altes Einzelformular kann in geschlossener Konkurrenz nicht melden');
[$s] = rufe($api, 'POST', 'anmeldung.senden', [
    'turnier' => $tid, 'typ' => 'gruppe', 'vorname' => 'Test', 'nachname' => 'Leitung', 'email' => 'gruppe@example.org',
    'volljaehrig' => true, 'datenschutz' => true, 'einverstaendnis' => true,
    'personen' => [['vorname' => 'Ada', 'nachname' => 'Muster', 'ttr' => 1300]],
    'meldungen' => [['konkurrenz' => 'herren', 'personen' => [0]]],
], null, [], '10.9.1.1');
pruefe($s === 400, 'Altes Gruppenformular kann in geschlossener Konkurrenz nicht melden');
[$s] = rufe($api, 'POST', 'anmeldung.freigabe', ['freigegeben' => true] + $tf, $leit);
pruefe($s === 200, 'Turnierleitung kann die Konkurrenz wieder freigeben');

$schluessel = function (string $an) use ($mailer, $tid): string {
    $m = mailAn($mailer, $an);
    preg_match('~#/meldung/' . $tid . '/([a-f0-9]{64})~', $m?->text ?? '', $x);
    return $x[1] ?? '';
};
$keys = [];
foreach (['ada', 'ben', 'cem'] as $i => $n) {
    [$s, $d] = rufe($api, 'POST', 'anmeldung.senden', $person(ucfirst($n), "$n@example.org", ['ttrGeschaetzt' => $n === 'ben' ? true : 'ja', 'konkurrenzen' => [['id' => 'herren'], ['id' => 'doppel', 'partner' => 'Doris D', 'partnerEmail' => "doris-$n@example.org"]]]), null, [], '10.9.1.' . ($i + 2));
    $keys[$n] = $schluessel("$n@example.org");
}
pruefe($s === 200 && strlen($keys['ada']) === 64 && str_contains(mailAn($mailer, 'ada@example.org')->betreff, 'Bitte bestätigen'), 'Bestätigungsmail mit Link');
[$s, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $tid]);
pruefe($d['belegung']['herren']['plaetze'] === 0, 'Unbestätigte belegen keinen Platz');
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => $keys['ada']]);
pruefe($s === 200 && $d['konkurrenzen'][0]['status'] === 'platz' && $d['startgeld'] === 800 && $d['zweck'] === 'Startgeld Frühjahrsturnier Ada Muster' && $d['abmeldbar'] === true,
    'Bestätigt: Platz, Startgeld, Verwendungszweck');
pruefe(str_contains(mailAn($mailer, 'ada@example.org')->text, 'Platz sicher') && str_contains(mailAn($mailer, 'ada@example.org')->text, 'DE89 3704'), 'Mail nach Bestätigung mit Stand und Bankverbindung');
$pm = mailAn($mailer, 'doris-ada@example.org');
preg_match('~#/partner/' . $tid . '/([a-f0-9]{64})~', (string)$pm?->text, $px);
pruefe($pm !== null && str_contains($pm->text, 'Ada Muster') && isset($px[1]), 'Ab 0.17: Partnerin bekommt nach der Bestätigung eine Mail mit Link');
[$s, $d] = rufe($api, 'POST', 'anmeldung.partner', ['turnier' => $tid, 'schluessel' => $px[1] ?? '']);
pruefe($s === 200 && $d['status'] === 'offen' && $d['von'] === 'Ada Muster' && $d['konkurrenz'] !== '', 'Partner-Link zeigt, was zu bestätigen ist');
[$s] = rufe($api, 'POST', 'anmeldung.partner', ['turnier' => $tid, 'schluessel' => $px[1] ?? '', 'antwort' => 'ja']);
pruefe($s === 400, 'Partner-Bestätigung nur mit „mindestens 18“');
[$s, $d] = rufe($api, 'POST', 'anmeldung.partner', ['turnier' => $tid, 'schluessel' => $px[1] ?? '', 'antwort' => 'ja', 'volljaehrig' => true]);
pruefe($s === 200 && $d['status'] === 'bestaetigt' && str_contains((string)mailAn($mailer, 'ada@example.org')?->betreff, 'bestätigt'), 'Partnerin bestätigt, Meldende bekommt Bescheid');
[$s] = rufe($api, 'POST', 'anmeldung.partner', ['turnier' => $tid, 'schluessel' => str_repeat('b', 64)]);
pruefe($s === 410, 'falscher Partner-Link abgewiesen');
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => $keys['ada']]);
pruefe($s === 200 && $d['konkurrenzen'][0]['status'] === 'platz', 'Link erneut öffnen: nur Stand');
$anzahlMails = count($mailer->mails);
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => $keys['ada']]);
pruefe(count($mailer->mails) === $anzahlMails && $d['bestaetigt'] === true, 'Erneutes Bestätigen: keine zweite Mail');
[$s, $d] = rufe($api, 'POST', 'anmeldung.stand', ['turnier' => $tid, 'schluessel' => $keys['ben']]);
pruefe($s === 200 && $d['bestaetigt'] === false && $d['konkurrenzen'][0]['status'] === null, 'Stand ohne Bestätigung (Mail-Scanner bestätigen nichts)');
$erste = mailAn($mailer, 'ben@example.org');
pruefe(str_starts_with($erste->text, "Hallo,\n") && !str_contains($erste->text, 'Ben'), 'Erste Mail ohne frei eingegebenen Namen');
$antwortAn = $erste->antwortAn;
pruefe($antwortAn === 'sued@example.org', 'Antworten auf Anmelde-Mails gehen an die Turnierleitung');
rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => $keys['ben']]);
// Etappe 11: Hinweis-Mail an die Leitung je bestätigter Anmeldung – ohne Namen und Mail-Adressen
$hinweis = mailAn($mailer, 'sued@example.org');
pruefe($hinweis !== null && str_starts_with($hinweis->betreff, 'Neue Anmeldung: Frühjahrsturnier') && str_contains($hinweis->text, 'Bestätigte Anmeldungen insgesamt: 2')
    && !str_contains($hinweis->text, 'Ben') && !str_contains($hinweis->text, 'Muster') && !str_contains($hinweis->text, '@example.org'),
    'Hinweis-Mail an die Leitung ohne Namen');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
$nachName = array_column($d['anmeldungen'], null, 'vorname');
pruefe($nachName['Ben']['ttrGeschaetzt'] === true && $nachName['Ada']['ttrGeschaetzt'] === false, 'Anmeldung: geschätzter Wert (Einstufung) nur bei true übernommen');
pruefe(($d['einstellungen']['hinweisMail'] ?? null) === true, 'Leitung sieht die Einstellung Hinweis-Mail (Standard an)');
[, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $tid]);
pruefe(!array_key_exists('hinweisMail', $d['einstellungen']), 'Einstellung Hinweis-Mail nicht öffentlich');
[$s] = rufe($api, 'POST', 'anmeldung.einstellungen', ['hinweisMail' => false] + $einst, $leit);
pruefe($s === 200, 'Hinweis-Mail abgeschaltet');
[, $d] = rufe($api, 'POST', 'anmeldung.einstellungen', $einst, $leit);
pruefe(($d['einstellungen']['hinweisMail'] ?? null) === false, 'Ohne Feld (ältere App) bleibt die Hinweis-Mail aus');
$vorher = count(array_filter($mailer->mails, fn($m) => $m->an === 'sued@example.org'));
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => $keys['cem']]);
pruefe(count(array_filter($mailer->mails, fn($m) => $m->an === 'sued@example.org')) === $vorher, 'Abgeschaltet: keine Hinweis-Mail');
pruefe($s === 200 && $d['konkurrenzen'][0]['status'] === 'warteliste' && $d['konkurrenzen'][0]['position'] === 1 && $d['konkurrenzen'][1]['status'] === 'platz' && $d['startgeld'] === 0,
    'Herren voll: Warteliste Platz 1; Doppel unbegrenzt');
[$s, $d] = rufe($api, 'GET', 'anmeldungen', null, null, ['turnier' => $tid]);
pruefe($s === 401, 'Liste der Anmeldungen nicht öffentlich');
[$s, $d] = rufe($api, 'GET', 'anmeldungen', null, $kasse, ['turnier' => $tid]);
pruefe($s === 403, 'Liste der Anmeldungen nicht für Helfer');
[$s, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
$liste = [];
foreach ($d['anmeldungen'] as $x) {
    $liste[$x['vorname']] = $x;
}
pruefe($s === 200 && count($d['anmeldungen']) === 3 && !isset($liste['Cem']['minderjaehrig']) && $liste['Cem']['email'] === 'cem@example.org' && $liste['Cem']['konkurrenzen'][1]['partner'] === 'Doris D'
    && $liste['Ada']['konkurrenzen'][1]['partnerStatus'] === 'bestaetigt' && $liste['Cem']['konkurrenzen'][1]['partnerStatus'] === 'offen'
    && !str_contains((string)json_encode($d), 'doris-')
    && preg_match('/^[a-z0-9]{10}$/', $liste['Ada']['id']) === 1, 'Leitung sieht alle Angaben (mit E-Mail, Partnerwunsch)');
[$s, $d] = rufe($api, 'POST', 'anmeldung.abmelden', ['turnier' => $tid, 'schluessel' => $keys['ada'], 'konkurrenz' => 'herren']);
pruefe($s === 200 && $d['konkurrenzen'][0]['status'] === 'abgemeldet', 'Abmelden per Link');
$cem = mailAn($mailer, 'cem@example.org');
pruefe(str_contains($cem->betreff, 'Nachgerückt') && str_contains($cem->text, 'Platz sicher'), 'Warteliste rückt nach (Mail)');
[, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $tid]);
pruefe($d['belegung']['herren'] === ['plaetze' => 2, 'warteliste' => 0], 'Belegung nach dem Nachrücken');
[$s, $d] = rufe($api, 'POST', 'anmeldung.aendern', ['turnier' => $tid, 'id' => $liste['Ben']['id'], 'konkurrenz' => 'herren', 'status' => 'abgemeldet'], $leit);
pruefe($s === 200 && str_contains(mailAn($mailer, 'ben@example.org')->text, 'gestrichen'), 'Leitung streicht eine Meldung (Mail an die Person)');
// Doppelte Anmeldung: kein zweiter Eintrag, Mail mit Link
[$s, $d] = rufe($api, 'POST', 'anmeldung.senden', $person('Ada', 'ada@example.org'), null, [], '10.9.1.9');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
pruefe($s === 200 && count($d['anmeldungen']) === 3 && str_contains(mailAn($mailer, 'ada@example.org')->text, 'schon eine Anmeldung'), 'Gleiche Person nochmals: keine Doppelung, Mail mit Link');
$keys['ada'] = $schluessel('ada@example.org');
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => $keys['ada']]);
pruefe($s === 200 && $d['vorname'] === 'Ada', 'neuer Link gilt');
// Bestätigung nach 24 Stunden abgelaufen
rufe($api, 'POST', 'anmeldung.senden', $person('Dora', 'dora@example.org'), null, [], '10.9.1.10');
$k = $schluessel('dora@example.org');
$zeit += 86400 + 60;
[$s] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => $k]);
pruefe($s === 410 || $s === 401, 'Bestätigungslink nach 24 Stunden abgelaufen (und Anmeldung gelöscht)');
[$s, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
pruefe(count($d['anmeldungen']) === 3, 'abgelaufene unbestätigte Anmeldung gelöscht');
// Falsche Schlüssel: gebremst
$n = 0;
for ($i = 0; $i < 12; $i++) {
    [$s] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => str_repeat('a', 64)], null, [], '10.9.2.1');
    $n += $s === 429 ? 1 : 0;
}
pruefe($n >= 2, 'Durchprobieren von Links gebremst (429)');
[$s] = rufe($api, 'POST', 'anmeldung.uebernommen', ['turnier' => $tid, 'ids' => [$liste['Cem']['id']]], $leit);
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
$cemNeu = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Cem'))[0];
pruefe($s === 200 && $cemNeu['spieler'] === $cemNeu['id'], 'Übernahme ins Turnier vermerkt');
// Ab 07.12.2026: Bestätigung nach der Übernahme (nur Leitung, nur Übernommene mit Adresse, ohne Links, gedrosselt)
$um = ['turnier' => $tid, 'ids' => [$cemNeu['id']], 'text' => 'Bitte 30 Minuten vorher da sein.'];
[$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', $um, $spTok);
pruefe($s === 403, 'Übernahme-Bestätigung: nur die Turnierleitung');
[$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', $um);
pruefe($s === 401 || $s === 403, 'Übernahme-Bestätigung: ohne Anmeldung abgewiesen');
[$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['text' => 'Infos unter www.verein.de'] + $um, $leit);
pruefe($s === 400, 'Übernahme-Bestätigung: Link im Text abgewiesen');
[$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['text' => 'Antwort an info@verein.de'] + $um, $leit);
pruefe($s === 400, 'Übernahme-Bestätigung: Mail-Adresse im Text abgewiesen');
[$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['text' => str_repeat('x', 1501)] + $um, $leit);
pruefe($s === 400, 'Übernahme-Bestätigung: Text höchstens 1500 Zeichen');
[$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['ids' => []] + $um, $leit);
pruefe($s === 400, 'Übernahme-Bestätigung: leere Liste abgewiesen');
$vorher = count($mailer->mails);
$adaId = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Ada'))[0]['id'];
[$s, $d] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['ids' => [$cemNeu['id'], $adaId, 'gibtsnicht'], 'text' => "Bitte 30 Minuten\x07 vorher da sein.\n\n\n\n\nBis dann!"] + $um, $leit);
$cm = mailAn($mailer, 'cem@example.org');
$cemD = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Cem'))[0];
pruefe($s === 200 && $d['gesendet'] === 1 && $d['uebersprungen'] === [$adaId, 'gibtsnicht'] && count($mailer->mails) - $vorher === 1,
    'Übernahme-Bestätigung: nur an Übernommene, Nicht-Übernommene und Unbekannte übersprungen');
pruefe($cm !== null && str_contains($cm->betreff, 'Im Turnier eingetragen') && str_contains($cm->text, "Hallo Cem,\n\nBitte 30 Minuten vorher da sein.\n\n\nBis dann!")
    && str_contains($cm->text, 'Deine Meldungen:') && !str_contains($cm->text, "\x07") && !preg_match('~#/meldung/[^ ]*/[a-f0-9]{64}~', $cm->text),
    'Übernahme-Bestätigung: Anrede, Text ohne Steuerzeichen, Meldungen, kein geheimer Link');
pruefe(is_string($cemD['uebernahmeMail']) && $cemD['uebernahmeMail'] !== '', 'Übernahme-Bestätigung: Zeitpunkt für die Leitung vermerkt');
$n = 0;
for ($i = 0; $i < 3; $i++) {
    [, $d] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['text' => ''] + $um, $leit);
    $n += $d['gesendet'];
}
pruefe($n === 2 && $d['grenze'] === 'anmeldung' && str_contains(mailAn($mailer, 'cem@example.org')->text, 'wurde von der Turnierleitung übernommen'),
    'Übernahme-Bestätigung: höchstens 3 je Anmeldung und Tag, leerer Text = Standardtext');
// Sicherheitsprüfung 07.12. (B3/B7): verschleierte Links, Format-Zeichen; (B2): Link im Turniernamen
foreach (['mailto:x', 'bit.ly/abc', 'Zahlen auf evil.shop', '192.168.1.1', "evil\u{3002}de", "evil\u{200B}.de", 'evil[.]de', 'hxxps//x'] as $x) {
    [$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['text' => $x] + $um, $leit);
    pruefe($s === 400, 'Übernahme-Bestätigung: verschleierter Link abgewiesen: ' . $x);
}
[$s] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'name' => 'Startgeld auf zahl-hier.shop'], $leit);
pruefe($s === 400, 'Runde 2 (N1): Umbenennen in einen Link bei offener Online-Anmeldung abgewiesen');
[$s] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'name' => 'Pokal des 1.FC Kiel'], $leit);
pruefe($s === 200, 'Runde 2 (N1): „1.FC Kiel“ ist kein Link');
[$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['text' => 'Halle im 2.OG, z.B.Schläger mitbringen.Danke!'] + $um, $leit);
pruefe($s === 200, 'Runde 2 (N1): normale Abkürzungen im Text kein Link');
// Link im Namen bei geschlossener Anmeldung möglich – dann keine Bestätigung, kein Öffnen, keine Anmelde-Mails
rufe($api, 'POST', 'anmeldung.einstellungen', ['offen' => false] + $einst, $leit);
rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'name' => 'Startgeld auf zahl-hier.shop'], $leit);
[$s] = rufe($api, 'POST', 'anmeldung.uebernahme_mail', ['text' => 'Bis bald!'] + $um, $leit);
pruefe($s === 400, 'Übernahme-Bestätigung: Link im Turniernamen abgewiesen');
[$s] = rufe($api, 'POST', 'anmeldung.einstellungen', ['offen' => true] + $einst, $leit);
pruefe($s === 400, 'Online-Anmeldung öffnet nicht mit Link im Turniernamen');
$vorher = count($mailer->mails);
rufe($api, 'POST', 'anmeldung.senden', $person('Link', 'link@example.org'), null, [], '10.9.6.1');
pruefe(count($mailer->mails) === $vorher, 'Keine Anmelde-Mail unter unserem Absender mit Link im Turniernamen');
rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'name' => 'Frühjahrsturnier'], $leit);
rufe($api, 'POST', 'anmeldung.einstellungen', $einst, $leit);
// Meldeschluss
[$s] = rufe($api, 'POST', 'anmeldung.einstellungen', ['schluss' => '2027-01-10T00:00:00Z'] + $einst, $leit);
[$s, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $tid]);
[$s2] = rufe($api, 'POST', 'anmeldung.senden', $person('Emil', 'emil@example.org'), null, [], '10.9.1.11');
pruefe($d['moeglich'] === false && $s2 === 410, 'nach Meldeschluss keine neuen Anmeldungen');
// Angaben, die die Leitung nicht verlangt, werden verworfen (Datensparsamkeit, ab 0.15)
rufe($api, 'POST', 'anmeldung.einstellungen', $einst, $leit);
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person('Nina', 'nina@example.org', ['jahrgang' => 1990, 'klasse' => 'B', 'geschlecht' => 'w']), null, [], '10.9.1.13');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
$nina = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Nina'))[0] ?? null;
pruefe($s === 200 && $nina !== null && $nina['jahrgang'] === null && $nina['klasse'] === null && $nina['geschlecht'] === null && $nina['ttr'] === 1400, 'Anmeldung: nicht verlangte Angaben verworfen');
rufe($api, 'POST', 'anmeldung.einstellungen', ['angaben' => ['ttr', 'jahrgang']] + $einst, $leit);
// Zeilenumbrüche im Namen werden entfernt; Jahrgang unter 18 verlangt das Einverständnis
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person("Eve\n\nIhr Konto ist gesperrt: https://x", 'eve@example.org', ['jahrgang' => (int)gmdate('Y', $zeit) - 12]), null, [], '10.9.1.12');
pruefe($s === 400, 'Jahrgang unter 18 ohne Einverständnis abgewiesen');
rufe($api, 'POST', 'anmeldung.einstellungen', $einst, $leit);
[$s] = rufe($api, 'POST', 'anmeldung.senden', $person("Eve\n\nIhr Konto ist gesperrt: https://x", 'eve@example.org'), null, [], '10.9.1.12');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
$eve = array_values(array_filter($d['anmeldungen'], fn($x) => str_starts_with($x['vorname'], 'Eve')))[0] ?? null;
pruefe($s === 200 && $eve !== null && !str_contains($eve['vorname'], "\n") && !str_contains(mailAn($mailer, 'eve@example.org')->text, 'gesperrt'), 'Steuerzeichen entfernt, kein Fremdtext in der Mail');
// Je Adresse 5 Mails pro Stunde; danach immer dieselbe Antwort ohne Mail (keine Auskunft, wer angemeldet ist)
$vorher = count($mailer->mails);
$stati = [];
for ($i = 0; $i < 7; $i++) {
    [$st] = rufe($api, 'POST', 'anmeldung.senden', $person('Fremd' . $i, 'opfer@example.org'), null, [], '10.9.4.' . $i);
    $stati[] = $st;
}
pruefe(array_unique($stati) === [200] && count($mailer->mails) - $vorher === 5, 'Je Adresse höchstens 5 Mails, Antwort immer 200');
// Abmelden ohne Änderung: keine weitere Mail
$vorher = count($mailer->mails);
rufe($api, 'POST', 'anmeldung.abmelden', ['turnier' => $tid, 'schluessel' => $keys['ada'], 'konkurrenz' => 'gibtsnicht']);
rufe($api, 'POST', 'anmeldung.abmelden', ['turnier' => $tid, 'schluessel' => $keys['ada'], 'konkurrenz' => 'gibtsnicht']);
pruefe(count($mailer->mails) === $vorher, 'Abmelden ohne Änderung schickt keine Mail');
// Datum bleibt gesetzt, solange es Anmeldungen gibt
[$s] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'datum' => null], $leit);
pruefe($s === 409, 'Datum lässt sich nicht entfernen, solange es Anmeldungen gibt');
// Bankverbindung über eine Leitungskennung geändert → Mail an das Konto
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'leitung', 'bezug' => 'l-zweit', 'name' => 'Zweitleitung']]], $leit);
$zweit = array_values(array_filter($d['codes'], fn($c) => $c['bezug'] === 'l-zweit'))[0]['code'];
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $zweit]);
$zweitTok = $d['token'];
rufe($api, 'POST', 'anmeldung.einstellungen', ['bank' => ['empfaenger' => 'Fremd', 'iban' => 'GB82WEST12345698765432', 'bic' => '']] + $einst, $zweitTok);
pruefe(str_contains(mailAn($mailer, 'sued@example.org')?->text ?? '', 'GB82 WEST'), 'IBAN-Änderung in der Anmeldung: Mail an das Konto');
rufe($api, 'POST', 'events', ['ereignisse' => [$ev9('k9-000020', 'turnier.daten', ['kasse' => ['aussteller' => 'X', 'iban' => 'DE89370400440532013000']])]], $zweitTok, ['turnier' => $tid]);
pruefe(str_contains(mailAn($mailer, 'sued@example.org')?->text ?? '', 'DE89 3704') && str_contains(mailAn($mailer, 'sued@example.org')->text, 'Zweitleitung'), 'IBAN-Änderung in der Kasse: Mail an das Konto');
// Löschfrist: 30 Tage nach dem Turniertag
$zeit = (int)strtotime('2027-03-22T12:00:00Z');
rufe($api, 'GET', 'info');
[, $d] = rufe($api, 'POST', 'login', ['email' => 'sued@example.org', 'passwort' => 'suedpass1'], null, [], '10.9.3.1');
$leit = $d['token'];
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
pruefe(count($d['anmeldungen']) === 3, 'vor Ablauf der Frist noch vorhanden');
$zeit = (int)strtotime('2027-03-23T12:00:00Z');
rufe($api, 'GET', 'info');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
pruefe($d['anmeldungen'] === [], '30 Tage nach dem Turniertag gelöscht');
// Ersatzfrist: Turnier weit in der Zukunft – nach 180 Tagen trotzdem gelöscht
rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'datum' => '2030-01-01'], $leit);
rufe($api, 'POST', 'anmeldung.einstellungen', ['schluss' => null] + $einst, $leit);
rufe($api, 'POST', 'anmeldung.senden', $person('Fritz', 'fritz@example.org'), null, [], '10.9.5.1');
rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $tid, 'schluessel' => $schluessel('fritz@example.org')]);
$zeit += 179 * 86400;
rufe($api, 'GET', 'info');
[, $d] = rufe($api, 'POST', 'login', ['email' => 'sued@example.org', 'passwort' => 'suedpass1'], null, [], '10.9.3.2');
$leit = $d['token'];
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
$n179 = count($d['anmeldungen']);
$zeit += 2 * 86400;
rufe($api, 'GET', 'info');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $leit, ['turnier' => $tid]);
pruefe($n179 === 1 && $d['anmeldungen'] === [], 'Ersatzfrist: spätestens 180 Tage nach der Anmeldung gelöscht');

echo "Etappe 10: entfernte Spieler, Grenzen, Freigaben\n";
$zeit = 1_800_000_000;
$mailer = new TestMailer();
$api = neueApi($mailer);
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Admin', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = registrierungMitMail($api, ['name' => 'TTC Nord', 'email' => 'nord@example.org', 'passwort' => 'nordnord1', 'volljaehrig' => true, 'bedingungen' => true], null, [], '10.10.0.1');
$konto = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Herbstturnier', 'datum' => '2027-03-01'], $konto);
$tid = $d['turnier']['id'];
$leit = $d['token'];
gestartet($api, $tid, $leit);
$ev10 = fn(string $id, string $art, array $daten) => ['id' => $id, 'art' => $art, 'daten' => $daten, 'zeit' => '2026-11-13T10:00:00Z', 'geraet' => 'geraet-n'];
rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev10('e10-0001', 'spieler.angelegt', ['id' => 'anna', 'vorname' => 'Anna', 'nachname' => 'Arm', 'verein' => 'TTC', 'jahrgang' => 2010, 'lizenz' => 'NU-12345', 'abgleich' => ['quelle' => 'livepz', 'stand' => 'aktuell', 'am' => '2026-11-30', 'wert' => null, 'nr' => 5]]),
    $ev10('e10-0002', 'spieler.angelegt', ['id' => 'bert', 'vorname' => 'Bert', 'nachname' => 'Bein', 'verein' => 'TTC']),
    $ev10('e10-0003', 'spieler.geaendert', ['id' => 'bert', 'verein' => 'SV Bein']),
    $ev10('e10-0004', 'spieler.angelegt', ['id' => 'cora', 'vorname' => 'Cora', 'nachname' => 'Copf', 'verein' => 'TTC']),
]], $leit, ['turnier' => $tid]);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe(!isset($d['filter']) && !isset($d['ereignisse'][0]['daten']['lizenz']) && !isset($d['ereignisse'][0]['daten']['jahrgang']), 'Ohne entfernte Spieler kein Filter; Lizenz und Jahrgang nicht für Zuschauer');
rufe($api, 'POST', 'events', ['ereignisse' => [
    $ev10('e10-0005', 'spieler.entfernt', ['id' => 'bert']),
    $ev10('e10-0006', 'eintrag.zurueckgenommen', ['ereignisse' => ['e10-0004'], 'zurueck' => true]),
]], $leit, ['turnier' => $tid]);
$namen = function (array $d): array {
    $aus = [];
    foreach ($d['ereignisse'] as $e) {
        if (in_array($e['art'], ['spieler.angelegt', 'spieler.geaendert'], true)) {
            $aus[] = $e['daten']['id'] . ':' . ($e['daten']['vorname'] ?? '') . '/' . ($e['daten']['nachname'] ?? '') . '/' . ($e['daten']['verein'] ?? '');
        }
    }
    return $aus;
};
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
$f1 = $d['filter'] ?? null;
pruefe($namen($d) === ['anna:Anna/Arm/TTC', 'bert:Entfernt//', 'bert://', 'cora:Entfernt//'] && is_string($f1) && strlen($f1) === 16,
    'Zuschauer: Namen entfernter und zurückgenommener Spieler ersetzt, Filter-Kennung gesetzt');
rufe($api, 'POST', 'events', ['ereignisse' => [$ev10('e10-0050', 'spiel.aufgerufen', ['konkurrenz' => 'k', 'spiel' => 's', 'tisch' => 1, 'schiri' => ['spieler' => 'bert', 'name' => 'Bert Bein']])]], $leit, ['turnier' => $tid]);
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'spieler', 'bezug' => 'anna', 'name' => 'Anna Arm']]], $leit);
$ac = array_values(array_filter($d['codes'], fn($c) => $c['bezug'] === 'anna'))[0]['code'];
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $ac]);
[, $d] = rufe($api, 'GET', 'events', null, $d['token'], ['turnier' => $tid, 'ab' => '0']);
$auf = array_values(array_filter($d['ereignisse'], fn($e) => $e['art'] === 'spiel.aufgerufen'))[0] ?? null;
pruefe($d['sicht'] === 'spieler' && $auf !== null && $auf['daten']['schiri'] === ['spieler' => 'bert'], 'Spieler-Sicht: Schiedsrichter-Name einer entfernten Person entfernt');
[, $d] = rufe($api, 'GET', 'events', null, $leit, ['turnier' => $tid, 'ab' => '0']);
pruefe(in_array('bert:Bert/Bein/TTC', $namen($d), true) && !isset($d['filter']), 'Leitung sieht alles, ohne Filter');
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'helfer', 'bezug' => 'h-auf', 'name' => 'Aufruf Ali', 'aufgaben' => ['aufruf']]]], $leit);
$hc = array_values(array_filter($d['codes'], fn($c) => $c['bezug'] === 'h-auf'))[0]['code'];
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $hc]);
[, $d] = rufe($api, 'GET', 'events', null, $d['token'], ['turnier' => $tid, 'ab' => '0']);
$h0 = array_values(array_filter($d['ereignisse'], fn($e) => $e['art'] === 'spieler.angelegt'))[0]['daten'];
pruefe($d['sicht'] === 'helfer' && !isset($h0['jahrgang']) && !isset($h0['lizenz']) && !isset($h0['abgleich']) && $h0['vorname'] === 'Anna',
    'Helfer ohne Kasse: kein Jahrgang, keine Lizenz, kein LivePZ-Abgleich (Datensparsamkeit)');
rufe($api, 'POST', 'events', ['ereignisse' => [$ev10('e10-0007', 'eintrag.zurueckgenommen', ['ereignisse' => ['e10-0005'], 'zurueck' => true])]], $leit, ['turnier' => $tid]);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $tid, 'ab' => '0']);
pruefe(in_array('bert:Bert/Bein/TTC', $namen($d), true) && ($d['filter'] ?? null) !== $f1 && isset($d['filter']), 'Entfernen rückgängig: Name wieder da, Filter-Kennung ändert sich');
pruefe(Api::entfernteAus([
    ['id' => 'x1', 'art' => 'spieler.angelegt', 'daten' => ['id' => 'p'], 'leitung' => true],
    ['id' => 'x2', 'art' => 'spieler.entfernt', 'daten' => ['id' => 'p'], 'leitung' => false],
    ['id' => 'x3', 'art' => 'eintrag.zurueckgenommen', 'daten' => ['ereignisse' => ['x1']], 'leitung' => false],
]) === [], 'Entfernen/Zurücknehmen zählt nur von der Leitung');
// Turniere anlegen: höchstens 20 am Tag (Admin ausgenommen)
$stati = [];
for ($i = 0; $i < 20; $i++) {
    [$st] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Test ' . $i], $konto);
    $stati[] = $st;
}
pruefe(array_count_values($stati) === [200 => 19, 429 => 1], 'Höchstens 20 neue Turniere je Konto und Tag');
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123'], null, [], '10.10.0.9');
$admin10 = $d['token'];
[$st] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Admin-Test'], $admin10);
pruefe($st === 200, 'Admin ist von der Tagesgrenze ausgenommen');
// Neue Sicherungsempfänger über eine Leitungskennung → Mail an das Konto
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $tid, 'eintraege' => [['rolle' => 'leitung', 'bezug' => 'l-zwei', 'name' => 'Zweite Leitung']]], $leit);
$zw = array_values(array_filter($d['codes'], fn($c) => $c['bezug'] === 'l-zwei'))[0]['code'];
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $tid, 'code' => $zw]);
$zwTok = $d['token'];
$vorher = count($mailer->mails);
[$st] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'sicherungAn' => ['nord@example.org', 'fremd@example.org']], $zwTok);
pruefe($st === 403 && count($mailer->mails) === $vorher, 'Ab 0.17: Leitungskennung ohne Konto trägt keine fremden Sicherungsempfänger ein (keine Mail)');
$vorher = count($mailer->mails);
rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'sicherungAn' => ['nord@example.org']], $leit);
rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $tid, 'sicherungAn' => ['nord@example.org', 'zweit@example.org']], $leit);
pruefe(count(array_filter(array_slice($mailer->mails, $vorher), fn($m) => $m->an === 'nord@example.org')) === 0, 'Änderung durch das Konto selbst: keine Mail an das Konto');

echo "Migration von Version 1\n";
// Isolation: vorhandene Originaltabellen dürfen weder migriert noch gelöscht werden.
$gemeinsam = new PDO('sqlite::memory:');
$gemeinsam->exec("CREATE TABLE meta (schluessel TEXT PRIMARY KEY, wert TEXT)");
$gemeinsam->exec("INSERT INTO meta VALUES ('schema','99')");
$gemeinsam->exec("CREATE TABLE pool (id TEXT PRIMARY KEY)");
$gemeinsam->exec("INSERT INTO pool VALUES ('original')");
$gemeinsam->exec("CREATE TABLE turniere (id TEXT PRIMARY KEY)");
$gemeinsam->exec("INSERT INTO turniere VALUES ('original')");
$gptDb = new Datenbank($gemeinsam);
$gptDb->migrieren();
pruefe((int)$gemeinsam->query("SELECT wert FROM gpt_meta WHERE schluessel='schema'")->fetchColumn() === Datenbank::SCHEMA_VERSION, 'GPT: eigenes Schema');
pruefe($gemeinsam->query("SELECT wert FROM meta WHERE schluessel='schema'")->fetchColumn() === '99', 'GPT: Original-Schema bleibt unverändert');
pruefe($gemeinsam->query("SELECT id FROM pool")->fetchColumn() === 'original' && $gemeinsam->query("SELECT id FROM turniere")->fetchColumn() === 'original', 'GPT: Originaldaten bleiben unverändert');
$gptDb->migrieren();

$pdo = new PDO('sqlite::memory:');
$alt = new Datenbank($pdo);
$pdo->exec("CREATE TABLE gpt_meta (schluessel VARCHAR(64) NOT NULL PRIMARY KEY, wert VARCHAR(255) NOT NULL)");
$m = new ReflectionMethod(Datenbank::class, 'schemaV1');
foreach (array_slice($m->invoke($alt), 1) as $sql) {
    $pdo->exec($sql);
}
$pdo->exec("INSERT INTO gpt_meta VALUES ('schema', '1')");
$pdo->exec("INSERT INTO gpt_konten (name, email, passwort_hash, rolle, gesperrt, angelegt, letzte_anmeldung) VALUES ('Alt', 'alt@example.org', '" . password_hash('altpass12', PASSWORD_DEFAULT) . "', 'admin', 0, 1000, 2000)");
$pdo->exec("INSERT INTO gpt_turniere (id, konto_id, name, datum, leitung_hash, angelegt) VALUES ('altturnier', 1, 'Alt', NULL, '" . password_hash('altesPasswort', PASSWORD_DEFAULT) . "', 1000)");
$apiAlt = new Api($alt, ['setup_code' => 'einrichtung-123456']);
[$s, $d] = rufe($apiAlt, 'POST', 'login', ['email' => 'alt@example.org', 'passwort' => 'altpass12']);
pruefe($s === 200 && $pdo->query("SELECT wert FROM gpt_meta WHERE schluessel = 'schema'")->fetchColumn() === (string)Datenbank::SCHEMA_VERSION, 'Schema 1 → aktuell angehoben, Anmeldung geht');
$altTok = $d['token'];
[$s, $d] = rufe($apiAlt, 'GET', 'turnier', null, $altTok, ['id' => 'altturnier']);
pruefe($s === 200 && $d['turnier']['rechte'] === 'leitung' && $d['turnier']['id'] === 'ALTTURNIER', 'alte Turnierkennung (10 Zeichen) bleibt erreichbar (ab 0.17 ohne Groß/klein)');
[$s, $d] = rufe($apiAlt, 'POST', 'turnier.zugang', ['turnier' => 'altturnier', 'passwort' => 'altesPasswort', 'name' => 'X']);
pruefe($s === 401, 'altes Leitungspasswort gilt nicht mehr (Kennungen neu ausgeben)');
[$s, $d] = rufe($apiAlt, 'GET', 'turnier.einstellungen', null, $altTok, ['id' => 'altturnier']);
pruefe($s === 200 && !isset($d['leitungsCode']) && $d['mail'] === false, 'alte Turniere: Einstellungen über das Konto; ohne Mailer kein Versand');

echo "Etappe 11: Mannschaften – Aufstellung nur durch die Führung, verdeckt bis beide abgegeben haben\n";
$api = neueApi();
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Mannschafts-Cup', 'datum' => '2027-01-15'], $d['token']);
$mtid = $d['turnier']['id'];
$mLeit = $d['token'];
gestartet($api, $mtid, $mLeit);
rufe($api, 'POST', 'events', ['ereignisse' => [
    ereignis('m-0000001', 'spieler.angelegt', ['id' => 'a1', 'vorname' => 'A', 'nachname' => 'Eins', 'verein' => '']),
    ereignis('m-0000002', 'spieler.angelegt', ['id' => 'a2', 'vorname' => 'A', 'nachname' => 'Zwei', 'verein' => '']),
    ereignis('m-0000003', 'spieler.angelegt', ['id' => 'b1', 'vorname' => 'B', 'nachname' => 'Eins', 'verein' => '']),
    ereignis('m-0000004', 'mannschaft.gemeldet', ['konkurrenz' => 'm', 'id' => 'm-aaaa', 'name' => 'A', 'spieler' => ['a1', 'a2'], 'fuehrer' => 'a1']),
    ereignis('m-0000005', 'mannschaft.gemeldet', ['konkurrenz' => 'm', 'id' => 'm-bbbb', 'name' => 'B', 'spieler' => ['b1'], 'fuehrer' => 'b1']),
]], $mLeit, ['turnier' => $mtid]);
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $mtid, 'eintraege' => [['rolle' => 'spieler', 'bezug' => 'a1', 'name' => 'A1'], ['rolle' => 'spieler', 'bezug' => 'a2', 'name' => 'A2'], ['rolle' => 'spieler', 'bezug' => 'b1', 'name' => 'B1']]], $mLeit);
$mTok = [];
foreach ($d['codes'] as $c) {
    if ($c['rolle'] === 'spieler') {
        [, $z] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $mtid, 'code' => $c['code']], null, [], '10.11.0.' . count($mTok));
        $mTok[$c['bezug']] = $z['token'];
    }
}
$aufst = fn(string $id, string $m, string $g, array $einzel, string $spiel = 'g0-m-aaaa-m-bbbb') => ['ereignisse' => [ereignis($id, 'mannschaft.aufgestellt', ['konkurrenz' => 'm', 'spiel' => $spiel, 'mannschaft' => $m, 'gegner' => $g, 'einzel' => $einzel])]];
$anzahlAuf = fn(array $d) => count(array_filter($d['ereignisse'], fn($e) => $e['art'] === 'mannschaft.aufgestellt'));
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000006', 'm-aaaa', 'm-bbbb', ['a1', 'a2']), $mTok['a2'], ['turnier' => $mtid]);
pruefe($s === 200 && $d['angenommen'] === [] && str_contains($d['abgelehnt'][0]['meldung'] ?? '', 'Mannschaftsführung'), 'Spieler ohne Führung: Aufstellung abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000007', 'm-aaaa', 'm-bbbb', ['a1'], 'g0-m-cccc-m-bbbb'), $mTok['a1'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [], 'Gruppenspiel einer fremden Begegnung: abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000017', 'm-aaaa', 'm-bbbb', ['b1']), $mTok['a1'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [], 'Fremder Spieler in der Aufstellung: abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000018', 'm-aaaa', 'm-bbbb', []), $mTok['a1'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [], 'Leere Aufstellung abgelehnt (kein Aufdecken mit ungültiger Abgabe)');
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000019', 'm-aaaa', 'm-bbbb', ['a1', 'a1']), $mTok['a1'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [], 'Doppelt besetzte Position abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000008', 'm-aaaa', 'm-bbbb', ['a1', 'a2']), $mTok['a1'], ['turnier' => $mtid]);
pruefe(count($d['angenommen']) === 1, 'Mannschaftsführung gibt die Aufstellung ab');
[, $gegner] = rufe($api, 'GET', 'events', null, $mTok['b1'], ['turnier' => $mtid, 'ab' => 0]);
[, $selbst] = rufe($api, 'GET', 'events', null, $mTok['a2'], ['turnier' => $mtid, 'ab' => 0]);
[, $zusch] = rufe($api, 'GET', 'events', null, null, ['turnier' => $mtid, 'ab' => 0]);
[, $leit] = rufe($api, 'GET', 'events', null, $mLeit, ['turnier' => $mtid, 'ab' => 0]);
pruefe($anzahlAuf($gegner) === 0 && $anzahlAuf($zusch) === 0 && !isset($zusch['filter']), 'Gegner und Zuschauer sehen die Aufstellung noch nicht (verdeckte ändern die Filter-Kennung nicht)');
pruefe($anzahlAuf($selbst) === 1 && $anzahlAuf($leit) === 1, 'Eigene Mannschaft und Leitung sehen sie');
// Ab 0.16: Kasse-Helfer haben die volle Sicht (Zahlungen), sehen Aufstellungen aber erst nach dem Aufdecken
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $mtid, 'eintraege' => [['rolle' => 'helfer', 'bezug' => 'hk', 'name' => 'Kasse', 'aufgaben' => ['kasse']]]], $mLeit);
$kasseCode = array_values(array_filter($d['codes'], fn($c) => $c['bezug'] === 'hk'))[0]['code'] ?? '';
[, $z] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $mtid, 'code' => $kasseCode], null, [], '10.11.0.8');
$kasseTok = $z['token'] ?? '';
[, $kas] = rufe($api, 'GET', 'events', null, $kasseTok, ['turnier' => $mtid, 'ab' => 0]);
pruefe(($kas['sicht'] ?? '') === 'voll' && $anzahlAuf($kas) === 0 && isset($kas['filter']) && !isset($leit['filter']), 'Kasse-Helfer (volle Sicht) sieht die Aufstellung vor dem Aufdecken nicht; eigene Filter-Kennung, Leitung ohne');
// Eine Aufstellung, die den Gegner nicht nennt (oder einen anderen), deckt nichts auf
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('m-0000020', 'mannschaft.aufgestellt', ['konkurrenz' => 'm', 'spiel' => 'ko-1-0', 'mannschaft' => 'm-bbbb', 'gegner' => 'm-aaaa', 'einzel' => ['b1']])]], $mTok['b1'], ['turnier' => $mtid]);
[, $zusch] = rufe($api, 'GET', 'events', null, null, ['turnier' => $mtid, 'ab' => 0]);
pruefe(count($d['angenommen']) === 1 && $anzahlAuf($zusch) === 0, 'Andere Begegnung: nichts aufgedeckt');
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000009', 'm-bbbb', 'm-aaaa', ['b1']), $mTok['b1'], ['turnier' => $mtid]);
pruefe(count($d['angenommen']) === 1, 'Gegner gibt ab');
[, $gegner] = rufe($api, 'GET', 'events', null, $mTok['b1'], ['turnier' => $mtid, 'ab' => 0]);
[, $zusch] = rufe($api, 'GET', 'events', null, null, ['turnier' => $mtid, 'ab' => 0]);
pruefe($anzahlAuf($gegner) === 3 && $anzahlAuf($zusch) === 2 && isset($zusch['filter']), 'Beide nennen sich gegenseitig: aufgedeckt, Filter-Kennung geändert');
[, $kas] = rufe($api, 'GET', 'events', null, $kasseTok, ['turnier' => $mtid, 'ab' => 0]);
[, $leit] = rufe($api, 'GET', 'events', null, $mLeit, ['turnier' => $mtid, 'ab' => 0]);
pruefe($anzahlAuf($kas) === 2 && isset($kas['filter']) && $anzahlAuf($leit) === 3 && !isset($leit['filter']), 'Kasse-Helfer: nach dem Aufdecken sichtbar (Filter-Kennung), Leitung sieht alles ohne Filter');
for ($i = 0; $i < 4; $i++) {
    rufe($api, 'POST', 'events', $aufst('m-00001' . $i . '0', 'm-bbbb', 'm-aaaa', ['b1']), $mTok['b1'], ['turnier' => $mtid]);
}
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000199', 'm-bbbb', 'm-aaaa', ['b1']), $mTok['b1'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [] && str_contains($d['abgelehnt'][0]['meldung'] ?? '', 'zu oft'), 'Höchstens 5 Abgaben je Mannschaft und Begegnung');
// Spieler mit Helferrecht aus einer der beiden Mannschaften: nur als Führung (sonst Aufdecken ohne Sperre)
[, $d] = rufe($api, 'POST', 'code.helfer', ['turnier' => $mtid, 'bezug' => 'a2', 'helfer' => true], $mLeit);
[, $z] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $mtid, 'code' => $d['code']['code']], null, [], '10.11.0.9');
$mTok['a2'] = $z['token'];
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000201', 'm-aaaa', 'm-bbbb', ['a1', 'a2'], 'ko-1-0'), $mTok['a2'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [] && str_contains($d['abgelehnt'][0]['meldung'] ?? '', 'Mannschaftsführung'), 'Spieler mit Helferrecht der eigenen Mannschaft: nur als Führung');
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000202', 'm-bbbb', 'm-aaaa', ['b1'], 'ko-2-0'), $mTok['a2'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [], 'Spieler mit Helferrecht: keine Aufstellung für den Gegner');
[$s, $d] = rufe($api, 'POST', 'events', $aufst('m-0000203', 'm-aaaa', 'm-bbbb', ['a1'], 'frei-1'), $mTok['a1'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [], 'Erfundene Spiel-ID abgelehnt');
[$s, $d] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('m-0000204', 'mannschaft.aufgestellt', ['konkurrenz' => 'm', 'spiel' => 'ko-3-0', 'mannschaft' => 'm-aaaa', 'gegner' => 'm-bbbb', 'einzel' => ['a1'], 'fuell' => str_repeat('x', 100)])]], $mTok['a1'], ['turnier' => $mtid]);
pruefe($d['angenommen'] === [], 'Unbekannte Felder in der Aufstellung abgelehnt');
pruefe(Api::filterKennung(['aufgedeckt:m|g0' => true]) === substr(hash('sha256', 'aufgedeckt:m|g0'), 0, 16), 'Filter-Kennung wie im Kern der Zentrale');

echo "Paket 0.17: Sparten, Rollen, Einladungen, Ausschüsse\n";
$mailer17 = new TestMailer();
$api = neueApi($mailer17);
$zeit = 1_800_000_000;
// Link der zuletzt verschickten Einladung (ab 0.17 nur in der Mail, nicht in der Antwort)
$einlLink = function () use ($mailer17): array {
    foreach (array_reverse($mailer17->mails) as $m) {
        if (preg_match('~#/einladung/([a-f0-9]{64})~', $m->text, $x)) {
            return $x;
        }
    }
    return [];
};
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Admin', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[$s, $d] = registrierungMitMail($api, ['name' => 'Sara Sparte', 'email' => 'sara@example.org', 'passwort' => 'sarasara1', 'bedingungen' => true], null, [], '10.17.0.1');
pruefe($s === 400 && str_contains($d['meldung'], '18'), 'Registrieren ohne „mindestens 18“ abgewiesen');
[$s, $d] = registrierungMitMail($api, ['name' => 'Sara Sparte', 'email' => 'sara@example.org', 'passwort' => 'sarasara1', 'volljaehrig' => true], null, [], '10.17.0.1');
pruefe($s === 400 && str_contains($d['meldung'], 'Nutzungsbedingungen'), 'Registrieren ohne Zustimmung abgewiesen');
[$s, $d] = registrierungMitMail($api, ['name' => 'Sara Sparte', 'email' => 'sara@example.org', 'passwort' => 'sarasara1', 'volljaehrig' => true, 'bedingungen' => true, 'verein' => 'TSV Musterdorf', 'sparte' => 'Tischtennis'], null, [], '10.17.0.1');
pruefe($s === 200 && $d['konto']['sparten'][0]['verein'] === 'TSV Musterdorf' && $d['konto']['sparten'][0]['rolle'] === 'spartenleitung' && $d['konto']['bedingungen'] === true, 'Registrieren legt Verein und Sparte an (Spartenleitung)');
$sara = $d['token'];
$sid = $d['konto']['sparten'][0]['id'];
[$s, $d] = rufe($api, 'GET', 'sparte', null, $sara, ['id' => (string)$sid]);
pruefe($s === 200 && $d['sparte']['avv'] !== null && count($d['mitglieder']) === 1, 'Sparte mit AVV-Zeitpunkt, ein Mitglied');

// Turnierkennungen
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Vereinsmeisterschaft', 'datum' => '2027-03-01', 'kennung' => 'vm 2027'], $sara);
pruefe($s === 200 && $d['turnier']['id'] === 'VM2027', 'Wunschkennung (Leerzeichen raus, Großbuchstaben)');
$vm = $d['turnier']['id'];
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Doppelt', 'datum' => null, 'kennung' => 'VM2027'], $sara);
pruefe($s === 409, 'vergebene Wunschkennung abgewiesen');
foreach (['AB', '-ABCD', 'ABCD-', 'A--B', 'SEHR-LANGE-KENNUNG', 'ÄÖÜ1'] as $falsch) {
    [$s] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'X', 'datum' => null, 'kennung' => $falsch], $sara);
    pruefe($s === 400, "ungültige Wunschkennung „{$falsch}“ abgewiesen");
}
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Kreisrangliste', 'datum' => '2027-02-01', 'loeschenNach' => 24], $sara);
pruefe($s === 200 && preg_match('/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/', $d['turnier']['id']) === 1 && preg_match('/[A-Z]/', $d['turnier']['id']) && preg_match('/[0-9]/', $d['turnier']['id']), 'Zufallskennung: 8 Zeichen ohne Verwechsler, Buchstaben und Ziffern');
$kr = $d['turnier']['id'];
$krLeit = $d['token'];
[$s, $d] = rufe($api, 'GET', 'turnier', null, null, ['id' => strtolower($kr)]);
pruefe($s === 200 && $d['turnier']['id'] === $kr && $d['turnier']['veranstalter'] === 'TSV Musterdorf', 'Kennung ohne Groß/klein; Veranstalter = Verein');
[$s, $d] = rufe($api, 'GET', 'turnier.einstellungen', null, $sara, ['id' => $kr]);
pruefe($d['loeschenNach'] === 24 && str_starts_with((string)$d['loeschungAm'], '2029-02-01'), 'Löschfrist 24 Monate nach dem Turniertag');
[$s] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'X', 'datum' => null, 'loeschenNach' => 6], $sara);
pruefe($s === 400, 'nur 12 oder 24 Monate');

// Turnierleitung per Einladung (ganze Sparte, ohne Recht „anlegen“)
[$s, $d] = rufe($api, 'POST', 'sparte.einladen', ['sparte' => $sid, 'email' => 'Tom@Example.org', 'name' => 'Tom Turnier', 'rolle' => 'turnierleitung'], $sara);
pruefe($s === 200 && $d['link'] === '' && $d['gesendet'] === true && $d['einladung']['email'] === 'tom@example.org', 'Einladung per Mail (Link nicht in der Antwort)');
preg_match('~#/einladung/([a-f0-9]{64})~', (string)mailAn($mailer17, 'tom@example.org')?->text, $ex);
$tomKey = $ex[1];
pruefe(str_contains((string)mailAn($mailer17, 'tom@example.org')?->text, $tomKey), 'Einladungsmail enthält den Link');
[$s, $d] = rufe($api, 'POST', 'einladung.info', ['schluessel' => $tomKey]);
pruefe($s === 200 && $d['einladung']['verein'] === 'TSV Musterdorf' && $d['einladung']['rolle'] === 'turnierleitung' && $d['einladung']['email'] === 'to…@example.org', 'Einladung lesbar, Adresse gekürzt');
[$s] = rufe($api, 'POST', 'einladung.info', ['schluessel' => str_repeat('c', 64)]);
pruefe($s === 410, 'unbekannte Einladung');
[$s, $d] = registrierungMitMail($api, ['name' => 'Tom', 'email' => 'anders@example.org', 'passwort' => 'tomtom123', 'volljaehrig' => true, 'bedingungen' => true, 'einladung' => $tomKey], null, [], '10.17.0.2');
pruefe($s === 400, 'Registrieren mit Einladung nur mit der eingeladenen Adresse');
[$s, $d] = registrierungMitMail($api, ['name' => 'Tom Turnier', 'email' => 'tom@example.org', 'passwort' => 'tomtom123', 'volljaehrig' => true, 'bedingungen' => true, 'einladung' => $tomKey], null, [], '10.17.0.2');
pruefe($s === 200 && count($d['konto']['sparten']) === 1 && $d['konto']['sparten'][0]['id'] === $sid && $d['konto']['sparten'][0]['rolle'] === 'turnierleitung' && $d['konto']['sparten'][0]['anlegen'] === false, 'Mit Einladung: Konto gehört zur Sparte (Turnierleitung), keine eigene Sparte');
$tom = $d['token'];
$tomId = $d['konto']['id'];
[$s] = rufe($api, 'POST', 'einladung.info', ['schluessel' => $tomKey]);
pruefe($s === 410, 'Einladung nur einmal');
[$s, $d] = rufe($api, 'GET', 'turniere', null, $tom);
pruefe($s === 200 && $d['turniere'] === [], 'Turnierleitung ohne Zugang sieht keine Turniere der Sparte');
[$s, $d] = rufe($api, 'GET', 'turnier', null, $tom, ['id' => $kr]);
pruefe($d['turnier']['rechte'] === null, 'und hat dort keine Rechte');
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Toms Turnier', 'datum' => null], $tom);
pruefe($s === 403, 'ohne Recht „Turniere anlegen“ kein neues Turnier');
[$s] = rufe($api, 'GET', 'sparte', null, $tom, ['id' => (string)$sid]);
pruefe($s === 403, 'Mitgliederliste nur für die Spartenleitung');
[$s] = rufe($api, 'POST', 'sparte.einladen', ['sparte' => $sid, 'email' => 'x@example.org', 'name' => 'Xaver', 'rolle' => 'spartenleitung'], $tom);
pruefe($s === 403, 'Turnierleitung kann niemanden in die Sparte einladen');
[$s, $d] = rufe($api, 'POST', 'mitglied.aendern', ['sparte' => $sid, 'konto' => $tomId, 'anlegen' => true], $sara);
pruefe($s === 200 && array_values(array_filter($d['mitglieder'], fn($m) => $m['konto'] === $tomId))[0]['anlegen'] === true, 'Spartenleitung gibt das Recht „Turniere anlegen“');
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Toms Turnier', 'datum' => null], $tom);
pruefe($s === 200, 'Turnierleitung legt mit Recht ein Turnier an');
$toms = $d['turnier']['id'];
[, $d] = rufe($api, 'GET', 'turniere', null, $tom);
pruefe(array_column($d['turniere'], 'id') === [$toms], 'Turnierleitung sieht nur ihr eigenes Turnier');
[, $d] = rufe($api, 'GET', 'turniere', null, $sara);
pruefe(count($d['turniere']) === 3 && in_array($toms, array_column($d['turniere'], 'id'), true), 'Spartenleitung sieht alle Turniere der Sparte');
[, $d] = rufe($api, 'GET', 'turnier', null, $sara, ['id' => $toms]);
pruefe($d['turnier']['rechte'] === 'leitung', 'Spartenleitung leitet auch Turniere der Turnierleitungen');

// Turnier-Einladung: Konto-Zugang zu genau einem Turnier
[$s, $d] = registrierungMitMail($api, ['name' => 'Fremd', 'email' => 'fremd17@example.org', 'passwort' => 'fremdfremd', 'volljaehrig' => true, 'bedingungen' => true, 'verein' => 'Anderer Verein'], null, [], '10.17.0.3');
$fremd = $d['token'];
$fremdSparte = $d['konto']['sparten'][0]['id'];
[$s, $d] = rufe($api, 'POST', 'sparte.einladen', ['turnier' => $kr, 'email' => 'fremd17@example.org', 'name' => 'Fremd'], $fremd);
pruefe($s === 403, 'Ohne Leitung des Turniers keine Einladung dazu');
[, $z] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $kr, 'code' => rufe($api, 'GET', 'codes', null, $sara, ['turnier' => $kr])[1]['codes'][0]['code']]);
[$s] = rufe($api, 'POST', 'sparte.einladen', ['turnier' => $kr, 'email' => 'fremd17@example.org', 'name' => 'Fremd'], $z['token']);
pruefe($s === 401, 'Leitung nur per Kennung (ohne Konto) kann keine Konten einladen');
[$s, $d] = rufe($api, 'POST', 'sparte.einladen', ['turnier' => $kr, 'email' => 'fremd17@example.org', 'name' => 'Fremd'], $sara);
pruefe($s === 200 && count($d['einladungen']) === 1, 'Spartenleitung lädt ein Konto zur Turnierleitung von „Kreisrangliste“ ein');
preg_match('~#/einladung/([a-f0-9]{64})~', (string)mailAn($mailer17, 'fremd17@example.org')?->text, $ex);
[$s] = rufe($api, 'POST', 'einladung.annehmen', ['schluessel' => $ex[1]], $tom);
pruefe($s === 403, 'Einladung gilt nur für die eingeladene Adresse');
[$s, $d] = rufe($api, 'POST', 'einladung.annehmen', ['schluessel' => $ex[1]], $fremd);
pruefe($s === 200 && $d['turnier'] === $kr && count($d['sparten']) === 2, 'Einladung angenommen: zweite Sparte, Ziel Turnier');
[, $d] = rufe($api, 'GET', 'turnier', null, $fremd, ['id' => $kr]);
pruefe($d['turnier']['rechte'] === 'leitung', 'Konto-Zugang: leitet das Turnier');
[$s, $beleg] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('rechte-paritaet-01')]], $fremd, ['turnier' => $kr]);
pruefe($s === 200 && count($beleg['angenommen']) === 1, 'F-013: eingeladene Turnierleitung kann mit eigenem Konto schreiben');
[, $d] = rufe($api, 'GET', 'turnier', null, $fremd, ['id' => $vm]);
pruefe($d['turnier']['rechte'] === null, 'aber keine anderen Turniere der Sparte');
[$s, $d] = rufe($api, 'GET', 'turnier.konten', null, $sara, ['id' => $kr]);
pruefe($s === 200 && count($d['konten']) === 1 && $d['konten'][0]['name'] === 'Fremd', 'Konto-Zugänge des Turniers');
[$s] = rufe($api, 'GET', 'pool', null, $fremd, ['sparte' => (string)$sid]);
pruefe($s === 200, 'Turnierleitung arbeitet mit dem Pool der Sparte');
[$s] = rufe($api, 'GET', 'pool', null, $tom, ['sparte' => (string)$fremdSparte]);
pruefe($s === 403, 'fremder Pool gesperrt');
rufe($api, 'POST', 'pool.speichern', ['spieler' => [['id' => 'p1', 'vorname' => 'Pia', 'nachname' => 'Pool', 'verein' => 'TSV']]], $sara);
[, $d] = rufe($api, 'GET', 'pool', null, $tom);
pruefe(count($d['spieler']) === 1 && $d['spieler'][0]['vorname'] === 'Pia', 'Pool gehört der Sparte (Spartenleitung speichert, Turnierleitung sieht)');
[$s, $d] = rufe($api, 'POST', 'turnier.konto.entfernen', ['turnier' => $kr, 'konto' => array_values(array_filter(rufe($api, 'GET', 'sparte', null, $sara, ['id' => (string)$sid])[1]['mitglieder'], fn($m) => $m['name'] === 'Fremd'))[0]['konto']], $sara);
[, $d2] = rufe($api, 'GET', 'turnier', null, $fremd, ['id' => $kr]);
pruefe($s === 200 && $d['konten'] === [] && $d2['turnier']['rechte'] === null, 'Konto-Zugang entfernt');
[$s] = rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('rechte-paritaet-02')]], $fremd, ['turnier' => $kr]);
pruefe($s === 403, 'F-013: nach Entzug kein Schreiben mehr mit derselben Sitzung');

// Mitglieder: letzte Spartenleitung bleibt
$saraId = rufe($api, 'GET', 'ich', null, $sara)[1]['konto']['id'];
[$s] = rufe($api, 'POST', 'mitglied.aendern', ['sparte' => $sid, 'konto' => $saraId, 'rolle' => 'turnierleitung'], $sara);
pruefe($s === 409, 'letzte Spartenleitung kann sich nicht herabstufen');
[$s] = rufe($api, 'POST', 'mitglied.entfernen', ['sparte' => $sid, 'konto' => $saraId], $sara);
pruefe($s === 409, 'letzte Spartenleitung kann nicht austreten');

// Ausschüsse
[$s, $d] = rufe($api, 'POST', 'ausschuss.anlegen', ['sparte' => $sid, 'name' => 'Sommerfest'], $tom);
pruefe($s === 403, 'Ausschuss anlegen nur Spartenleitung');
[$s, $d] = rufe($api, 'POST', 'ausschuss.anlegen', ['sparte' => $sid, 'name' => 'Sommerfest'], $sara);
pruefe($s === 200 && $d['ausschuss']['name'] === 'Sommerfest' && count($d['mitglieder']) === 1, 'Ausschuss angelegt, Spartenleitung ist Mitglied');
$aid = $d['ausschuss']['id'];
[$s, $d] = rufe($api, 'POST', 'ausschuss.einladen', ['ausschuss' => $aid, 'email' => 'mia@example.org', 'name' => 'Mia'], $sara);
$ex = $einlLink();
[$s, $d] = registrierungMitMail($api, ['name' => 'Mia', 'email' => 'mia@example.org', 'passwort' => 'miamia123', 'volljaehrig' => true, 'bedingungen' => true, 'einladung' => $ex[1]], null, [], '10.17.0.4');
pruefe($s === 200 && $d['konto']['sparten'] === [] && $d['konto']['ausschuesse'][0]['id'] === $aid, 'Ausschussmitglied ohne Sparten-Rolle');
$mia = $d['token'];
[$s] = rufe($api, 'GET', 'pool', null, $mia);
pruefe($s === 403, 'Ausschussmitglied hat keinen Zugriff auf den Pool');
[$s, $d] = rufe($api, 'POST', 'ausschuss.nachricht', ['ausschuss' => $aid, 'text' => "Wer bringt Grill mit?\nIch Salat."], $mia);
pruefe($s === 200 && $d['nachrichten'][0]['von'] === 'Mia' && $d['nachrichten'][0]['ich'] === true && str_contains($d['nachrichten'][0]['text'], "\n"), 'Nachricht im Ausschuss (mehrzeilig)');
[$s, $d] = rufe($api, 'POST', 'ausschuss.einladen', ['ausschuss' => $aid, 'email' => 'nils@example.org', 'name' => 'Nils'], $mia);
pruefe($s === 200, 'Mitglied lädt weiteres Mitglied ein');
$ex = $einlLink();
[, $d] = registrierungMitMail($api, ['name' => 'Nils', 'email' => 'nils@example.org', 'passwort' => 'nilsnils1', 'volljaehrig' => true, 'bedingungen' => true, 'einladung' => $ex[1]], null, [], '10.17.0.5');
$nils = $d['token'];
$nilsId = $d['konto']['id'];
[$s, $d] = rufe($api, 'GET', 'ausschuss', null, $nils, ['id' => (string)$aid]);
pruefe($s === 200 && count($d['mitglieder']) === 3 && count($d['nachrichten']) === 1 && !isset($d['mitglieder'][0]['email']), 'Mitglieder sehen Namen (ohne E-Mail) und Nachrichten');
[$s] = rufe($api, 'GET', 'ausschuss', null, $tom, ['id' => (string)$aid]);
pruefe($s === 403, 'Nicht-Mitglieder sehen den Ausschuss nicht');
[$s] = rufe($api, 'POST', 'ausschuss.sperren', ['ausschuss' => $aid, 'konto' => $nilsId, 'gesperrt' => true], $nils);
pruefe($s === 400, 'sich selbst sperren geht nicht');
[$s, $d] = rufe($api, 'POST', 'ausschuss.sperren', ['ausschuss' => $aid, 'konto' => $nilsId, 'gesperrt' => true], $mia);
pruefe($s === 200, 'Mitglied sperrt ein anderes Mitglied');
[$s] = rufe($api, 'GET', 'ausschuss', null, $nils, ['id' => (string)$aid]);
[$s2] = rufe($api, 'POST', 'ausschuss.nachricht', ['ausschuss' => $aid, 'text' => 'Hallo?'], $nils);
pruefe($s === 403 && $s2 === 403, 'Gesperrte lesen und schreiben nicht mehr');
[, $d] = rufe($api, 'POST', 'ausschuss.einladen', ['ausschuss' => $aid, 'email' => 'nils@example.org', 'name' => 'Nils'], $mia);
$ex = $einlLink();
[$s] = rufe($api, 'POST', 'einladung.annehmen', ['schluessel' => $ex[1]], $nils);
pruefe($s === 403, 'Gesperrte heben die Sperre nicht mit einer neuen Einladung auf');
[$s] = rufe($api, 'POST', 'veranstaltung.anlegen', ['sparte' => $sid, 'name' => 'Sommerfest 2027', 'datum' => '2027-07-10', 'ausschuss' => $aid], $sara);
[$s2, $d] = rufe($api, 'GET', 'sparte', null, $sara, ['id' => (string)$sid]);
pruefe($s === 200 && $d['veranstaltungen'][0]['name'] === 'Sommerfest 2027' && $d['veranstaltungen'][0]['ausschuss'] === $aid && $d['ausschuesse'][0]['mitglieder'] === 2, 'Veranstaltung (Platzhalter) mit Ausschuss');
[$s] = rufe($api, 'POST', 'veranstaltung.anlegen', ['sparte' => $fremdSparte, 'name' => 'Fremdfest', 'datum' => null, 'ausschuss' => $aid], $fremd);
pruefe($s === 400, 'Ausschuss einer fremden Sparte nicht verknüpfbar');

echo "Paket 0.17: Jugendturnier, Mail-Sicherung, Löschfristen\n";
rufe($api, 'POST', 'events', ['ereignisse' => [
    ereignis('j-0000001', 'turnier.daten', ['jugend' => true, 'namen' => 'kurz', 'kasse' => ['aussteller' => 'TSV', 'anschrift' => 'Weg 1', 'ust' => 'keiner', 'ustSatz' => 19, 'fusstext' => '', 'empfaenger' => 'TSV Musterdorf', 'iban' => 'DE89370400440532013000', 'bic' => '']]),
]], $krLeit, ['turnier' => $kr]);
// Sparte ist neu: Freigabe durch den Admin nötig
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123'], null, [], '10.17.0.9');
rufe($api, 'POST', 'sparte.anmeldung', ['id' => $sid, 'anmeldung' => 'frei'], $d['token']);
[$s] = rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $kr, 'offen' => true, 'schluss' => null, 'hinweis' => '', 'angaben' => [], 'ort' => '',
    'konkurrenzen' => [['id' => 'e', 'name' => 'Einzel', 'art' => 'einzel', 'max' => null, 'startgeld' => null]], 'bank' => null], $sara);
pruefe($s === 200, 'Online-Anmeldung eingerichtet');
[$s, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $kr]);
pruefe($s === 200 && $d['jugend'] === true && $d['einzel'] === false && $d['gruppe'] === true, 'Jugendturnier: Online-Einzelanmeldung geschlossen (ab 0.18 Gruppenanmeldung möglich)');
[$s] = rufe($api, 'POST', 'anmeldung.senden', ['turnier' => $kr, 'vorname' => 'Kai', 'nachname' => 'K', 'email' => 'kai@example.org', 'volljaehrig' => true, 'datenschutz' => true, 'konkurrenzen' => [['id' => 'e']]], null, [], '10.17.1.1');
pruefe($s === 410, 'Jugendturnier: Anmeldung abgewiesen');
rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $kr, 'sicherungAn' => ['sara@example.org'], 'sicherungTakt' => 15], $krLeit);
$zeit += 120;
[$s] = rufe($api, 'POST', 'turnier.sichern', ['turnier' => $kr], $krLeit);
$sm = mailAn($mailer17, 'sara@example.org');
pruefe($s === 200 && $sm !== null && $sm->anhangName !== null && !str_contains((string)$sm->anhangInhalt, 'DE8937') && str_contains((string)$sm->anhangInhalt, 'ohneKontaktdaten')
    && str_contains((string)$sm->anhangInhalt, 'Weg 1'), 'Mail-Sicherung ohne Bankverbindung (Rest bleibt)');

// Turnier ohne Datum, 12 Monate: Erinnerung 30 Tage vorher (mit Sicherung), dann Löschung; Kennung 180 Tage gesperrt
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Testturnier', 'datum' => null, 'kennung' => 'TEST-1'], $sara);
$test1 = $d['turnier']['id'];
$saraAnmelden = function () use ($api, &$sara): void {
    [, $d] = rufe($api, 'POST', 'login', ['email' => 'sara@example.org', 'passwort' => 'sarasara1'], null, [], '10.17.0.1');
    $sara = $d['token'] ?? null;
    // Mitglieder bleiben aktiv (sonst würden ihre Konten nach 12 Monaten gelöscht)
    rufe($api, 'POST', 'login', ['email' => 'tom@example.org', 'passwort' => 'tomtom123'], null, [], '10.17.0.2');
    rufe($api, 'POST', 'login', ['email' => 'mia@example.org', 'passwort' => 'miamia123'], null, [], '10.17.0.4');
};
$zeit += 336 * 86400;
$saraAnmelden();
$em = array_values(array_filter($mailer17->mails, fn($m) => $m->an === 'sara@example.org' && str_starts_with($m->betreff, 'Turnier wird gelöscht: Testturnier')))[0] ?? null;
pruefe($em !== null && str_starts_with($em->betreff, 'Turnier wird gelöscht: Testturnier') && $em->anhangName !== null, '30 Tage vorher: Mail an die Leitung mit Sicherung');
[$s] = rufe($api, 'GET', 'turnier', null, null, ['id' => $test1]);
pruefe($s === 200, 'noch nicht gelöscht');
$zeit += 31 * 86400;
$saraAnmelden();
[$s] = rufe($api, 'GET', 'turnier', null, null, ['id' => $test1]);
pruefe($s === 404, 'nach Ablauf automatisch gelöscht');
[$s] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Neu', 'datum' => null, 'kennung' => 'test-1'], $sara);
pruefe($s === 409, 'gelöschte Kennung bleibt gesperrt');
$zeit += 181 * 86400;
$saraAnmelden();
[$s, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Neu', 'datum' => null, 'kennung' => 'test-1'], $sara);
pruefe($s === 200 && $d['turnier']['id'] === 'TEST-1', 'nach 180 Tagen wieder frei');

echo "Paket 0.17: Löschung der Sparte mit dem letzten Spartenleitungs-Konto\n";
$vorher = count($mailer17->mails);
$zeit += 340 * 86400; // Sara lange inaktiv, Tom und Mia melden sich zwischendurch an
rufe($api, 'POST', 'login', ['email' => 'tom@example.org', 'passwort' => 'tomtom123'], null, [], '10.17.0.2');
rufe($api, 'POST', 'login', ['email' => 'mia@example.org', 'passwort' => 'miamia123'], null, [], '10.17.0.4');
$an = array_map(fn($m) => $m->an, array_slice($mailer17->mails, $vorher));
pruefe(in_array('sara@example.org', $an, true) && in_array('tom@example.org', $an, true) && in_array('mia@example.org', $an, true)
    && str_contains((string)array_values(array_filter(array_slice($mailer17->mails, $vorher), fn($m) => $m->an === 'mia@example.org' && str_starts_with($m->betreff, 'Sparte wird gelöscht')))[0]?->text, 'TSV Musterdorf'),
    'Erinnerung an die einzige Spartenleitung und Ankündigung an alle Mitglieder (auch Ausschüsse)');
$zeit += 31 * 86400;
rufe($api, 'GET', 'info');
[$s] = rufe($api, 'GET', 'turnier', null, null, ['id' => $vm]);
pruefe($s === 404, 'Sparte mit Turnieren gelöscht');
[$s] = rufe($api, 'POST', 'login', ['email' => 'sara@example.org', 'passwort' => 'sarasara1']);
pruefe($s === 401, 'Konto der Spartenleitung gelöscht');

echo "Paket 0.17: Sparte löschen, weitere Sparte anlegen\n";
$api = neueApi();
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Admin', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = registrierungMitMail($api, ['name' => 'Olaf', 'email' => 'olaf@example.org', 'passwort' => 'olafolaf1', 'volljaehrig' => true, 'bedingungen' => true, 'verein' => 'SV Ost'], null, [], '10.17.2.1');
$olaf = $d['token'];
[$s] = rufe($api, 'POST', 'sparte.anlegen', ['verein' => 'SV Ost', 'name' => 'Badminton'], $olaf);
pruefe($s === 400, 'weitere Sparte nur mit Zustimmung zur AVV');
[$s, $d] = rufe($api, 'POST', 'sparte.anlegen', ['verein' => 'SV Ost', 'name' => 'Jugend', 'avv' => true], $olaf);
pruefe($s === 200 && count($d['sparten']) === 2, 'zweite Sparte angelegt');
$zweite = $d['sparte']['id'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Jugendcup', 'datum' => null, 'sparte' => $zweite], $olaf);
$jc = $d['turnier']['id'];
pruefe($d['turnier']['sparte'] === $zweite, 'Turnier in der gewählten Sparte');
[$s] = rufe($api, 'POST', 'sparte.loeschen', ['sparte' => $zweite, 'passwort' => 'falsch'], $olaf);
pruefe($s === 401, 'Sparte löschen nur mit Passwort');
[$s, $d] = rufe($api, 'POST', 'sparte.loeschen', ['sparte' => $zweite, 'passwort' => 'olafolaf1'], $olaf);
[$s2] = rufe($api, 'GET', 'turnier', null, null, ['id' => $jc]);
pruefe($s === 200 && count($d['sparten']) === 1 && $s2 === 404, 'Sparte mit Turnieren gelöscht, erste bleibt');

echo "Paket 0.17: Befunde der Sicherheitsprüfung\n";
$mailerS = new TestMailer();
$api = neueApi($mailerS);
$zeit = 1_800_000_000;
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Admin', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = registrierungMitMail($api, ['name' => 'Lea', 'email' => 'lea@example.org', 'passwort' => 'lealea123', 'volljaehrig' => true, 'bedingungen' => true, 'verein' => 'TV Süd'], null, [], '10.18.0.1');
$lea = $d['token'];
$lsp = $d['konto']['sparten'][0]['id'];
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123'], null, [], '10.18.0.9');
$adm = $d['token'];
// Neue Sparte: Einladungen nur wenige am Tag
$n = 0;
for ($i = 0; $i < 12; $i++) {
    [$s] = rufe($api, 'POST', 'sparte.einladen', ['sparte' => $lsp, 'email' => "x{$i}@example.org", 'name' => 'Xaver', 'rolle' => 'turnierleitung'], $lea);
    $n += $s === 200 ? 1 : 0;
}
pruefe($n === 10, 'Neue Sparte: höchstens 10 Einladungen am Tag');
pruefe(str_starts_with((string)mailAn($mailerS, 'x0@example.org')?->text, "Hallo,\n"), 'Einladungsmail ohne frei eingegebenen Namen');
rufe($api, 'POST', 'sparte.anmeldung', ['id' => $lsp, 'anmeldung' => 'frei'], $adm);
[, $d] = rufe($api, 'POST', 'sparte.einladen', ['sparte' => $lsp, 'email' => 'ole@example.org', 'name' => 'Ole', 'rolle' => 'turnierleitung'], $lea);
$ex = [];
preg_match('~#/einladung/([a-f0-9]{64})~', (string)mailAn($mailerS, 'ole@example.org')?->text, $ex);
[, $d] = registrierungMitMail($api, ['name' => 'Ole', 'email' => 'ole@example.org', 'passwort' => 'oleole123', 'volljaehrig' => true, 'bedingungen' => true, 'einladung' => $ex[1] ?? ''], null, [], '10.18.0.2');
$ole = $d['token'];
$oleId = $d['konto']['id'];
[$s] = rufe($api, 'POST', 'konto.einstellungen', ['kasse' => ['aussteller' => 'X', 'anschrift' => '', 'ust' => 'keiner', 'ustSatz' => 19, 'fusstext' => '', 'empfaenger' => 'Ole', 'iban' => 'DE02120300000000202051', 'bic' => '']], $ole);
pruefe($s === 403, 'Turnierleitung ändert die Kasse-Vorgabe (IBAN) der Sparte nicht');
[$s] = rufe($api, 'POST', 'konto.einstellungen', ['klassen' => ['Hobby']], $ole);
pruefe($s === 200, 'Klassen-Begriffe darf die Turnierleitung pflegen');
// 0.23: Wertungsskala der Sparte – nur Spartenleitung, geprüft
$skala = [
    ['id' => 'H1', 'name' => 'Anfänger', 'bis' => 1000, 'start' => 950], ['id' => 'H2', 'name' => 'H2 Geübt', 'bis' => 1100, 'start' => 1025],
    ['id' => 'H3', 'name' => 'H3', 'bis' => 1250, 'start' => 1175], ['id' => 'H4', 'name' => 'H4', 'bis' => 1450, 'start' => 1350],
    ['id' => 'E', 'name' => 'Kreisliga', 'bis' => 1300], ['id' => 'D', 'name' => 'D', 'bis' => 1450], ['id' => 'C', 'name' => 'C', 'bis' => 1650],
    ['id' => 'B', 'name' => 'B', 'bis' => 1850], ['id' => 'A', 'name' => 'A', 'bis' => null],
];
[$s] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'skala' => $skala], $ole);
pruefe($s === 403, 'Wertungsskala ändert nur die Spartenleitung');
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'skala' => $skala], $lea);
pruefe($s === 200 && $d['skala'][0]['name'] === 'Anfänger' && $d['skala'][4]['bis'] === 1300 && $d['skala'][8]['bis'] === null && $d['klassen'] !== null, 'Spartenleitung speichert eine eigene Wertungsskala');
[, $d] = rufe($api, 'GET', 'konto.einstellungen', null, $ole, ['sparte' => $lsp]);
pruefe(($d['skala'][0]['start'] ?? null) === 950, 'Mitglieder der Sparte bekommen die Skala');
pruefe(($api->skalaDerSparte($lsp)[0]['name'] ?? null) === 'Anfänger', 'Skala für die Online-Anmeldung abrufbar');
// Backlog 1: zwei Leitungskonten derselben Sparte, persönliche Werte statt gemeinsamer Änderungen.
[, $d] = rufe($api, 'GET', 'konto.einstellungen', null, $ole, ['sparte' => $lsp, 'persoenlich' => '1']);
pruefe(($d['skala'][0]['name'] ?? null) === 'Anfänger', 'Persönliche Vorgaben übernehmen bestehende Spartenwerte');
$oleSkala = $skala;
$oleSkala[0]['name'] = 'Ole Einstufung';
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'persoenlich' => true, 'skala' => $oleSkala, 'klassen' => ['Ole Klasse']], $ole);
pruefe($s === 200 && $d['klassen'] === ['Ole Klasse'] && $d['skala'][0]['name'] === 'Ole Einstufung', 'Turnierleitung darf persönliche Werte speichern');
$leaSkala = $skala;
$leaSkala[0]['name'] = 'Lea Einstufung';
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'persoenlich' => true, 'skala' => $leaSkala, 'klassen' => ['Lea Klasse']], $lea);
pruefe($s === 200 && $d['klassen'] === ['Lea Klasse'], 'Zweites Leitungskonto speichert eigene Vorgaben');
[, $d] = rufe($api, 'GET', 'konto.einstellungen', null, $ole, ['sparte' => $lsp, 'persoenlich' => '1']);
pruefe($d['klassen'] === ['Ole Klasse'] && $d['skala'][0]['name'] === 'Ole Einstufung', 'Andere Leitung überschreibt persönliche Vorgaben nicht');
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'persoenlich' => true, 'skala' => null], $ole);
pruefe($s === 200 && $d['skala'] === null && $d['klassen'] === ['Ole Klasse'], 'Persönlicher Standard setzt nur Skala zurück');
pruefe(($api->skalaDerSparte($lsp)[0]['name'] ?? null) === 'Anfänger', 'Persönliche Änderung lässt bisherige Spartenwerte unberührt');
$vorgabe = ['verein' => 'TTC Backlog', 'kurz' => 'tbc', 'farbe' => '#be185d'];
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'persoenlich' => true, 'vereinsvorgabe' => $vorgabe], $ole);
pruefe($s === 200 && ($d['vereinsvorgaben'][0]['kurz'] ?? null) === 'TBC' && $d['skala'] === null, 'Vereinsvorgabe wird im Konto gespeichert und ändert die Skala nicht');
[$s, $d] = rufe($api, 'GET', 'konto.einstellungen', null, $lea, ['sparte' => $lsp, 'persoenlich' => '1']);
pruefe($s === 200 && $d['vereinsvorgaben'] === [], 'Anderes Leitungskonto derselben Sparte sieht keine fremden Vereinsvorgaben');

foreach ([
    'H2 unter H1' => fn($x) => array_replace($x, [1 => ['id' => 'H2', 'name' => 'x', 'bis' => 900, 'start' => 900]]),
    'Start über Obergrenze' => fn($x) => array_replace($x, [0 => ['id' => 'H1', 'name' => 'x', 'bis' => 1000, 'start' => 1001]]),
    'A mit Grenze' => fn($x) => array_replace($x, [8 => ['id' => 'A', 'name' => 'A', 'bis' => 2500]]),
    'zu wenig Stufen' => fn($x) => array_slice($x, 0, 8),
    'falsche Reihenfolge' => fn($x) => array_reverse($x),
    'Name leer' => fn($x) => array_replace($x, [5 => ['id' => 'D', 'name' => "\n", 'bis' => 1450]]),
    'Zahl als Text' => fn($x) => array_replace($x, [6 => ['id' => 'C', 'name' => 'C', 'bis' => '1650']]),
    'über 3000' => fn($x) => array_replace($x, [7 => ['id' => 'B', 'name' => 'B', 'bis' => 3001]]),
] as $was => $f) {
    [$s] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'skala' => $f($skala)], $lea);
    pruefe($s === 400, "Wertungsskala abgewiesen: $was");
}
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'skala' => null], $lea);
pruefe($s === 200 && $d['skala'] === null && $api->skalaDerSparte($lsp) === null, 'Wertungsskala zurück auf Standard');
[$s] = rufe($api, 'POST', 'sparte.favoriten', ['sparte' => $lsp, 'favoriten' => [['name' => 'Herren A', 'einst' => ['modus' => 'jgj']]]], $lea);
rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'klassen' => ['Hobby', 'Profi']], $lea);
rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'skala' => $skala], $lea);
[, $d] = rufe($api, 'GET', 'sparte.favoriten', null, $lea, ['sparte' => $lsp]);
pruefe($s === 200 && count($d['favoriten'] ?? []) === 1, 'Favoriten der Sparte bleiben beim Speichern von Klassen und Skala erhalten');
$skalaF = $skala;
$skalaF[0]['bis'] = 1000.0;
[$s, $d] = rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'skala' => $skalaF], $lea);
pruefe($s === 200 && $d['skala'][0]['bis'] === 1000, 'Wertungsskala: 1000.0 zählt als ganze Zahl');
rufe($api, 'POST', 'konto.einstellungen', ['sparte' => $lsp, 'skala' => null], $lea);
[$s] = rufe($api, 'POST', 'pool.loeschen', ['ids' => ['a']], $ole);
pruefe($s === 403, 'Turnierleitung ohne Recht löscht nicht im Spielerpool');
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Südcup', 'datum' => '2027-03-01'], $lea);
$sc = $d['turnier']['id'];
[$s] = rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $sc, 'offen' => false], $lea);
pruefe($s === 200, 'Anmeldung für die Prüfung der persönlichen Skala konfigurieren');
[$s, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $sc]);
pruefe($s === 200 && ($d['skala'][0]['name'] ?? null) === 'Lea Einstufung', 'Öffentliche Anmeldung verwendet die persönliche Skala des anlegenden Kontos');

// 0.23: Zugang per Mail nur bei freigegebener Sparte
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $sc, 'eintraege' => [['rolle' => 'helfer', 'bezug' => 'h-tim', 'name' => 'Tim']]], $lea);
rufe($api, 'POST', 'sparte.anmeldung', ['id' => $lsp, 'anmeldung' => 'gesperrt'], $adm);
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $sc, 'rolle' => 'helfer', 'bezug' => 'h-tim', 'email' => 'tim@example.org'], $lea);
pruefe($s === 403 && mailAn($mailerS, 'tim@example.org') === null, 'Zugang per Mail: gesperrte Sparte verschickt nichts');
rufe($api, 'POST', 'sparte.anmeldung', ['id' => $lsp, 'anmeldung' => 'frei'], $adm);
[$s] = rufe($api, 'POST', 'code.mail', ['turnier' => $sc, 'rolle' => 'helfer', 'bezug' => 'h-tim', 'email' => 'tim@example.org'], $lea);
pruefe($s === 200 && mailAn($mailerS, 'tim@example.org') !== null && mailAn($mailerS, 'tim@example.org')->antwortAn === 'lea@example.org', 'Zugang per Mail mit freigegebener Sparte, Antwort an die sendende Leitung');
rufe($api, 'POST', 'sparte.einladen', ['turnier' => $sc, 'email' => 'ole@example.org', 'name' => 'Ole'], $lea);
preg_match('~#/einladung/([a-f0-9]{64})~', (string)mailAn($mailerS, 'ole@example.org')?->text, $ex);
rufe($api, 'POST', 'einladung.annehmen', ['schluessel' => $ex[1] ?? ''], $ole);
[$s] = rufe($api, 'POST', 'sparte.einladen', ['turnier' => $sc, 'email' => 'eve@example.org', 'name' => 'Eve'], $ole);
pruefe($s === 403, 'Turnierleitung ohne Recht „anlegen“ lädt keine Konten ins Turnier (und damit in die Sparte) ein');
rufe($api, 'POST', 'mitglied.aendern', ['sparte' => $lsp, 'konto' => $oleId, 'anlegen' => true], $lea);
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Oles Cup', 'datum' => null], $ole);
$oc = $d['turnier']['id'];
$oleKennung = $d['leitung']['code'];
gestartet($api, $oc, $ole);
[$s] = rufe($api, 'POST', 'sparte.einladen', ['turnier' => $oc, 'email' => 'eve@example.org', 'name' => 'Eve'], $ole);
pruefe($s === 200, 'mit Recht „anlegen“: Einladung ins eigene Turnier');
preg_match('~#/einladung/([a-f0-9]{64})~', (string)mailAn($mailerS, 'eve@example.org')?->text, $evx);
// Kennung ohne Konto: keine fremden Empfänger, kein Datum weit in der Vergangenheit
[, $z] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $oc, 'code' => $oleKennung]);
[$s] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $oc, 'sicherungAn' => ['fremd@example.org']], $z['token']);
pruefe($s === 403, 'Leitungskennung trägt keine fremden Sicherungsempfänger ein');
[$s] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $oc, 'datum' => '2000-01-01'], $z['token']);
pruefe($s === 403, 'Leitungskennung setzt keinen Turniertag weit in der Vergangenheit');
// Bestätigungsmails begrenzt (auch beim Wechsel leer/voll)
$mails = count($mailerS->mails);
$fehler429 = false;
for ($i = 0; $i < 20; $i++) {
    [$s] = rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $sc, 'sicherungAn' => [$i % 2 ? 'opfer@example.org' : "n{$i}@example.org"]], $lea);
    rufe($api, 'POST', 'turnier.einstellungen', ['turnier' => $sc, 'sicherungAn' => []], $lea);
    $fehler429 = $fehler429 || $s === 429;
}
$anOpfer = count(array_filter($mailerS->mails, fn($m) => $m->an === 'opfer@example.org'));
pruefe(!$fehler429 && count($mailerS->mails) - $mails <= 10 && $anOpfer <= 3, 'Bestätigungsmails je Turnier (10) und Adresse (3) am Tag begrenzt (ohne Abbruch)');
// Entfernen: Kennung gesperrt, Einladungen verfallen
rufe($api, 'POST', 'mitglied.entfernen', ['sparte' => $lsp, 'konto' => $oleId], $lea);
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $oc, 'code' => $oleKennung]);
[$s2] = rufe($api, 'GET', 'turnier.einstellungen', null, $z['token'], ['id' => $oc]);
pruefe($s === 401 && $s2 === 401, 'Entferntes Mitglied: eigene Leitungskennung gesperrt, Sitzung beendet');
[$s] = rufe($api, 'POST', 'einladung.info', ['schluessel' => $evx[1] ?? '']);
pruefe($s === 410, 'Einladungen eines entfernten Mitglieds verfallen');
// Zentrale: fremde Turnierkennung nicht nutzbar
[, $d] = registrierungMitMail($api, ['name' => 'Max', 'email' => 'max@example.org', 'passwort' => 'maxmax123', 'volljaehrig' => true, 'bedingungen' => true, 'verein' => 'Max e. V.'], null, [], '10.18.0.3');
$max = $d['token'];
rufe($api, 'POST', 'sparte.anmeldung', ['id' => $d['konto']['sparten'][0]['id'], 'anmeldung' => 'frei'], $adm);
[$s] = rufe($api, 'POST', 'sicherung.senden', ['turnier' => ['id' => $sc, 'name' => 'Falsch'], 'empfaenger' => ['lea@example.org'],
    'sicherung' => ['format' => 'tt-turnier-sicherung', 'version' => 1, 'ereignisse' => []]], $max);
pruefe($s === 403, 'sicherung.senden: Kennung eines fremden Online-Turniers abgewiesen');
// Jugendturnier ohne Namens-Einstellung: Zuschauer sehen die Kurzform
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Jugend', 'datum' => null], $lea);
$jt = $d['turnier']['id'];
rufe($api, 'POST', 'events', ['ereignisse' => [ereignis('jj-0000001', 'turnier.daten', ['jugend' => true]),
    ereignis('jj-0000002', 'spieler.angelegt', ['id' => 'a', 'vorname' => 'Anna', 'nachname' => 'Muster', 'verein' => '']),
    ereignis('jj-0000003', 'phase.gestartet', ['konkurrenz' => 'zz', 'phase' => 'gruppen'])]], $d['token'], ['turnier' => $jt]);
[, $d] = rufe($api, 'GET', 'events', null, null, ['turnier' => $jt, 'ab' => 0]);
$sp = array_values(array_filter($d['ereignisse'], fn($e) => $e['art'] === 'spieler.angelegt'))[0] ?? null;
pruefe(($sp['daten']['nachname'] ?? '') === 'M.', 'Jugendturnier: Zuschauer sehen ohne Einstellung die Kurzform');

echo "Paket 0.17: zweite Sicherheitsprüfung\n";
// Kennungen eines Kontos bleiben nach der Rückgabe von der Zentrale am Konto
rufe($api, 'POST', 'sparte.einladen', ['sparte' => $lsp, 'email' => 'pia@example.org', 'name' => 'Pia', 'rolle' => 'turnierleitung'], $lea);
preg_match('~#/einladung/([a-f0-9]{64})~', (string)mailAn($mailerS, 'pia@example.org')?->text, $px);
[, $d] = registrierungMitMail($api, ['name' => 'Pia', 'email' => 'pia@example.org', 'passwort' => 'piapia123', 'volljaehrig' => true, 'bedingungen' => true, 'einladung' => $px[1] ?? ''], null, [], '10.18.0.4');
$pia = $d['token'];
$piaId = $d['konto']['id'];
rufe($api, 'POST', 'mitglied.aendern', ['sparte' => $lsp, 'konto' => $piaId, 'anlegen' => true], $lea);
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Pias Cup', 'datum' => null], $pia);
$pc = $d['turnier']['id'];
$piaKennung = $d['leitung']['code'];
$piaBezug = $d['leitung']['bezug'];
[$s] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $pc, 'eintraege' => [['rolle' => 'leitung', 'bezug' => 'l-extra', 'name' => 'Pia 2']]], $pia);
[, $d] = rufe($api, 'GET', 'codes', null, $pia, ['turnier' => $pc]);
$piaExtra = '';
foreach ($d['codes'] as $c) {
    $piaExtra = $c['bezug'] === 'l-extra' ? $c['code'] : $piaExtra;
}
pruefe($s === 200 && $piaExtra !== '', 'Konto legt Leitungskennung für eine andere Person an');
[$s] = rufe($api, 'POST', 'zentrale.uebernehmen', ['turnier' => $pc, 'zentrale' => 'Zentrale Pia', 'zentraleId' => 'z-pia0000001'], $pia);
[$s2] = rufe($api, 'POST', 'zentrale.freigeben', ['turnier' => $pc, 'zentraleId' => 'z-pia0000001',
    'codes' => [['rolle' => 'leitung', 'bezug' => $piaBezug, 'name' => 'Pia', 'code' => $piaKennung, 'gesperrt' => false],
                ['rolle' => 'leitung', 'bezug' => 'l-extra', 'name' => 'Pia 2', 'code' => $piaExtra, 'gesperrt' => false],
                ['rolle' => 'leitung', 'bezug' => 'l-z', 'name' => 'Zentrale', 'code' => '583914', 'gesperrt' => false]]], $pia);
pruefe($s === 200 && $s2 === 200, 'Pias Turnier: Übernahme und Rückgabe');
rufe($api, 'POST', 'mitglied.entfernen', ['sparte' => $lsp, 'konto' => $piaId], $lea);
[$s] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $pc, 'code' => $piaKennung]);
[$s2] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $pc, 'code' => $piaExtra]);
[$s3] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $pc, 'code' => '583914']);
pruefe($s === 401 && $s2 === 200 && $s3 === 200, 'Nach Rückgabe von der Zentrale: eigene Kennung des entfernten Kontos gesperrt, für andere angelegte gelten weiter');
// Neue Sparte: fremde Sicherungsempfänger weder beim Anlegen noch über die Zentrale
[, $d] = registrierungMitMail($api, ['name' => 'Nina', 'email' => 'nina@example.org', 'passwort' => 'ninanina123', 'volljaehrig' => true, 'bedingungen' => true, 'verein' => 'Nina e. V.'], null, [], '10.18.0.5');
$nina = $d['token'];
$vorher = count($mailerS->mails);
[$s] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Fremdcup', 'datum' => null, 'sicherungAn' => ['fremd9@example.org']], $nina);
[, $d] = rufe($api, 'GET', 'turniere', null, $nina);
pruefe($s === 403 && count($d['turniere']) === 0 && mailAn($mailerS, 'fremd9@example.org') === null, 'Neue Sparte: fremde Empfänger beim Anlegen abgewiesen, kein Turnier halb angelegt');
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Ninas Cup', 'datum' => null], $nina);
$nc = $d['turnier']['id'];
rufe($api, 'POST', 'zentrale.uebernehmen', ['turnier' => $nc, 'zentrale' => 'Zentrale Nina', 'zentraleId' => 'z-nina000001'], $nina);
[$s] = rufe($api, 'POST', 'zentrale.freigeben', ['turnier' => $nc, 'zentraleId' => 'z-nina000001',
    'einstellungen' => ['sicherungAn' => ['nina@example.org', 'fremd8@example.org']]], $nina);
[, $d] = rufe($api, 'GET', 'turnier.einstellungen', null, $nina, ['id' => $nc]);
pruefe($s === 200 && !str_contains(json_encode($d), 'fremd8') && mailAn($mailerS, 'fremd8@example.org') === null, 'Neue Sparte: Rückgabe von der Zentrale trägt keine fremden Empfänger ein');
// Freigegebene Sparte: Rückgabe mit fremdem Empfänger verschickt die Bestätigung (nach dem Festschreiben)
$zeit += 86_400 * 2;
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Leas Cup', 'datum' => null], $lea);
$lc = $d['turnier']['id'];
[$s] = rufe($api, 'POST', 'zentrale.uebernehmen', ['turnier' => $lc, 'zentrale' => 'Zentrale Lea', 'zentraleId' => 'z-lea0000001'], $lea);
[$s2] = rufe($api, 'POST', 'zentrale.freigeben', ['turnier' => $lc, 'zentraleId' => 'z-lea0000001',
    'einstellungen' => ['sicherungAn' => ['neu7@example.org']]], $lea);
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
// Ab 09.12.2026: Aufnahme in den Spielerpool des Veranstalters mit der Bestätigung (eigenes Turnier, damit die Zählungen unten stimmen)
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Pool-Cup', 'datum' => gmdate('Y-m-d', $zeit + 20 * 86400)], $adm);
$poolT = $d['turnier']['id'];
rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $poolT, 'offen' => true, 'schluss' => null, 'hinweis' => '', 'angaben' => [], 'ort' => '',
    'konkurrenzen' => [['id' => 'herren', 'name' => 'Herren', 'art' => 'einzel', 'max' => null, 'startgeld' => null]], 'bank' => null], $adm);
rufe($api, 'POST', 'anmeldung.senden', ['turnier' => $poolT, 'vorname' => 'Paul', 'nachname' => 'Pool', 'verein' => 'TV', 'email' => 'paul@example.org',
    'konkurrenzen' => [['id' => 'herren']], 'volljaehrig' => true, 'datenschutz' => true, 'pool' => true], null, [], '10.18.0.77');
preg_match('~#/meldung/' . $poolT . '/([a-f0-9]{64})~', mailAn($mailer18, 'paul@example.org')?->text ?? '', $px);
[, $d] = rufe($api, 'GET', 'pool', null, $adm);
pruefe(!in_array('paul@example.org', array_column($d['spieler'], 'email'), true), 'Spielerpool: vor der Bestätigung keine Aufnahme');
rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $poolT, 'schluessel' => $px[1] ?? '']);
[, $d] = rufe($api, 'GET', 'pool', null, $adm);
$paul = array_values(array_filter($d['spieler'], fn($x) => ($x['email'] ?? '') === 'paul@example.org'))[0] ?? null;
pruefe($paul !== null && $paul['nachname'] === 'Pool' && isset($paul['einwilligung']['zeit']) && str_contains(mailAn($mailer18, 'paul@example.org')->text, 'Spielerpool des Veranstalters: aufgenommen'),
    'Spielerpool: nach Bestätigung mit Adresse und Einwilligung aufgenommen');
rufe($api, 'POST', 'pool.speichern', ['spieler' => [['id' => $paul['id'], 'vorname' => 'Paul', 'nachname' => 'Pool', 'verein' => 'TV Neu']]], $adm);
[, $d] = rufe($api, 'GET', 'pool', null, $adm);
$paul2 = array_values(array_filter($d['spieler'], fn($x) => $x['id'] === $paul['id']))[0];
pruefe($paul2['verein'] === 'TV Neu' && ($paul2['email'] ?? '') === 'paul@example.org', 'Spielerpool: Bearbeiten in der App behält Adresse und Einwilligung');
preg_match('~#/verteiler/ab/([a-z2-9]{12}-[a-f0-9]{24})~', mailAn($mailer18, 'paul@example.org')->text, $ab);
rufe($api, 'POST', 'verteiler.abmelden', ['kennung' => $ab[1] ?? '']);
[, $d] = rufe($api, 'GET', 'pool', null, $adm);
$paul3 = array_values(array_filter($d['spieler'], fn($x) => $x['id'] === $paul['id']))[0];
pruefe(!isset($paul3['email']) && !isset($paul3['einwilligung']), 'Spielerpool: Abbestellen entfernt Adresse und Einwilligung');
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
// Ab 09.12.2026: Bereich „Nachrichten“ mit Ordnern; Eingang der Leitung bekommt Hinweise auf neue Anmeldungen
[$s, $d] = rufe($api, 'GET', 'nachrichten', null, $adm, ['turnier' => $nt, 'ordner' => 'eingang']);
pruefe($s === 200 && $d['mitGesendet'] === true && $d['ungelesen'] === 2 && $d['nachrichten'][0]['art'] === 'anmeldung' && str_contains($d['nachrichten'][0]['titel'], 'Pia Test'),
    'Nachrichten: Eingang der Leitung mit Hinweisen auf neue Anmeldungen');
$bisLeitung = $d['nachrichten'][0]['id'];
[$s, $d] = rufe($api, 'GET', 'nachrichten', null, $adm, ['turnier' => $nt, 'ordner' => 'gesendet']);
pruefe($s === 200 && $d['gesendet'] === true && $d['nachrichten'][0]['titel'] === 'Beginn 10 Uhr' && $d['ungelesen'] === 0, 'Nachrichten: Ordner „Gesendet“ der Leitung');
[$s] = rufe($api, 'GET', 'nachrichten', null, $oleTok, ['turnier' => $nt, 'ordner' => 'gesendet']);
pruefe($s === 403, 'Nachrichten: Spieler haben keinen Ordner „Gesendet“');
[$s, $d] = rufe($api, 'GET', 'nachrichten', null, $xTok, ['turnier' => $nt, 'ordner' => 'eingang']);
pruefe($s === 200 && $d['mitGesendet'] === false && count($d['nachrichten']) === 1 && $d['nachrichten'][0]['art'] === 'rundmail', 'Nachrichten: Spieler sieht nur eigenen Eingang, nicht den der Leitung');
[$s] = rufe($api, 'POST', 'nachrichten.gelesen', ['turnier' => $nt, 'bis' => $bisLeitung, 'ordner' => 'eingang'], $xTok);
[, $d] = rufe($api, 'GET', 'nachrichten', null, $adm, ['turnier' => $nt, 'ordner' => 'eingang']);
pruefe($s === 200 && $d['ungelesen'] === 2, 'Nachrichten: Spieler kann den Eingang der Leitung nicht als gelesen markieren');
rufe($api, 'POST', 'nachrichten.gelesen', ['turnier' => $nt, 'bis' => $bisLeitung, 'ordner' => 'eingang'], $adm);
[, $d] = rufe($api, 'GET', 'nachrichten', null, $adm, ['turnier' => $nt, 'ordner' => 'eingang']);
pruefe($d['ungelesen'] === 0, 'Nachrichten: Leitung markiert ihren Eingang als gelesen');
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $nt, 'code' => $kennung['l-lea']]);
[$s, $d] = rufe($api, 'GET', 'nachrichten', null, $d['token'], ['turnier' => $nt, 'ordner' => 'eingang']);
pruefe($s === 200 && $d['mitGesendet'] === true && count($d['nachrichten']) === 2, 'Nachrichten: Leitungskennung liest den Eingang der Leitung mit');
// 0.23: Zugang per Mail (Adresse nur für den Versand, nicht gespeichert)
$vorherMails = count($mailer18->mails);
$wartendVorher = $api->nachrichten->wartend(null);
[$s, $d] = rufe($api, 'POST', 'code.mail', ['turnier' => $nt, 'rolle' => 'spieler', 'bezug' => $oleId, 'email' => 'ole.eltern@example.org'], $adm);
$zm = mailAn($mailer18, 'ole.eltern@example.org');
pruefe($s === 200 && $zm !== null && count($mailer18->mails) === $vorherMails + 1 && str_contains($zm->text, 'https://example.org/tt/#/c/' . $nt . '/' . $kennung[$oleId])
    && str_contains($zm->text, substr($kennung[$oleId], 0, 3) . ' ' . substr($kennung[$oleId], 3)) && str_contains($zm->text, 'Ole Test') && str_contains($zm->text, 'persönliche Kennung') && str_contains($zm->text, '30 Tage nach dem letzten Turniertag')
    && str_contains($zm->betreff, 'Dein Zugang'), 'Zugang per Mail: Link, Turnierkennung und sechsstellige Kennung');
pruefe($api->nachrichten->wartend(null) === $wartendVorher, 'Zugangsmail geht direkt, nichts in der Warteschlange');
$dbX = (fn() => $this->db)->call($api);
$gespeichert = 0;
foreach (['versuche' => 'schluessel', 'mail_warteschlange' => 'an', 'nachrichten' => 'text', 'codes' => 'name', 'ereignisse' => 'daten'] as $tab => $sp) {
    $gespeichert += (int)($dbX->eine("SELECT COUNT(*) AS n FROM gpt_$tab WHERE $sp LIKE ?", ['%ole.eltern%'])['n'] ?? 0);
}
pruefe($gespeichert === 0, 'Zugang per Mail: Adresse nicht in Drosselung, Warteschlange, Nachrichten oder Ereignissen');
pruefe(($dbX->eine("SELECT email FROM gpt_codes WHERE turnier_id = ? AND bezug = ?", [$nt, $oleId])['email'] ?? '') === 'ole.eltern@example.org', 'Ab 09.12.2026: Adresse am Zugang gespeichert');
// Ab 09.12.2026: Adresse setzen/löschen, Zugänge an alle, Mannschaftsleitung, Infomails
[$s, $d] = rufe($api, 'POST', 'code.email', ['turnier' => $nt, 'rolle' => 'helfer', 'bezug' => 'h-eva', 'email' => 'kein@'], $adm);
pruefe($s === 400, 'Zugangsadresse: ungültige Adresse abgewiesen');
[$s, $d] = rufe($api, 'POST', 'code.email', ['turnier' => $nt, 'rolle' => 'helfer', 'bezug' => 'h-eva', 'email' => 'eva@example.org'], $adm);
pruefe($s === 200 && $d['code']['email'] === 'eva@example.org', 'Zugangsadresse gespeichert');
[$s] = rufe($api, 'POST', 'code.email', ['turnier' => $nt, 'rolle' => 'helfer', 'bezug' => 'h-eva', 'email' => 'x@example.org'], $evaTok);
pruefe($s === 403, 'Zugangsadresse nur Turnierleitung');
[$s, $d] = rufe($api, 'GET', 'codes', null, $adm, ['turnier' => $nt]);
pruefe($s === 200 && in_array('eva@example.org', array_column($d['codes'], 'email'), true), 'Kennungsliste der Leitung zeigt gespeicherte Adressen');
$vorherMails = count($mailer18->mails);
[$s, $d] = rufe($api, 'POST', 'code.mail_alle', ['turnier' => $nt, 'rolle' => 'helfer', 'text' => 'Bitte um 9 Uhr da sein.'], $adm);
$zm = mailAn($mailer18, 'eva@example.org');
pruefe($s === 200 && $d['gesendet'] === 1 && $d['ohneAdresse'] === [] && count($mailer18->mails) === $vorherMails + 1 && str_contains($zm->text, 'Bitte um 9 Uhr da sein.')
    && str_contains($zm->text, substr($kennung['h-eva'], 0, 3) . ' ' . substr($kennung['h-eva'], 3)) && str_contains($zm->text, 'persönliche Kennung'), 'Zugänge an alle Helfer: Text, Kennung, Hinweis');
[$s, $d] = rufe($api, 'POST', 'code.mail_alle', ['turnier' => $nt, 'rolle' => 'spieler', 'text' => ''], $adm);
pruefe($s === 200 && $d['gesendet'] === 1 && in_array('Xaver', $d['ohneAdresse'], true), 'Zugänge an alle Spieler: ohne Adresse übersprungen und genannt');
[$s] = rufe($api, 'POST', 'code.mail_alle', ['turnier' => $nt, 'rolle' => 'spieler', 'text' => 'Siehe https://boese.example'], $adm);
pruefe($s === 400, 'Zugänge an alle: Link im Text abgewiesen');
[$s] = rufe($api, 'POST', 'code.mail_alle', ['turnier' => $nt, 'rolle' => 'spieler', 'text' => 'x'], $oleTok);
pruefe($s === 403, 'Zugänge an alle: nur Turnierleitung');
[$s, $d] = rufe($api, 'GET', 'codes.gruppe', null, $oleTok, ['turnier' => $nt]);
pruefe($s === 200 && $d['spieler'] === [], 'Mannschaftsleitung: Einzelanmeldung sieht keine fremden Kennungen');
[$s] = rufe($api, 'GET', 'codes.gruppe', null, $adm, ['turnier' => $nt]);
pruefe($s === 403, 'Mannschaftsleitung: nur mit Spielerkennung');
[$s, $d] = rufe($api, 'POST', 'anmeldung.infomail', ['turnier' => $nt, 'konkurrenz' => 'herren', 'art' => 'zugeteilt', 'ids' => [$oleId, 'spx']], $adm);
$im = mailAn($mailer18, 'ole@example.org');
pruefe($s === 200 && $d['gesendet'] === 1 && $d['uebersprungen'] === ['spx'] && str_contains($im->betreff, 'Eingeteilt: Herren') && str_contains($im->text, 'eingeteilt'), 'Infomail Zuteilung an Online-Angemeldete');
[$s] = rufe($api, 'POST', 'anmeldung.infomail', ['turnier' => $nt, 'konkurrenz' => 'herren', 'art' => 'zugeteilt', 'ids' => [$oleId]], $oleTok);
pruefe($s === 403 || $s === 401, 'Infomail nur Turnierleitung');
[$s, $d] = rufe($api, 'POST', 'anmeldung.infomail', ['turnier' => $nt, 'konkurrenz' => 'gibtsnicht', 'art' => 'zugeteilt', 'ids' => [$oleId]], $adm);
pruefe($s === 404, 'Infomail: nur für Konkurrenzen der Online-Anmeldung');
[$s, $d] = rufe($api, 'POST', 'code.mail_alle', ['turnier' => $nt, 'rolle' => 'helfer', 'text' => ''], $adm);
[$s, $d] = rufe($api, 'POST', 'code.mail_alle', ['turnier' => $nt, 'rolle' => 'helfer', 'text' => ''], $adm);
[$s, $d] = rufe($api, 'POST', 'code.mail_alle', ['turnier' => $nt, 'rolle' => 'helfer', 'text' => ''], $adm);
pruefe($s === 429, 'Zugänge an alle: je Rolle höchstens dreimal am Tag');
[$s, $d] = rufe($api, 'POST', 'anmeldung.infomail', ['turnier' => $nt, 'konkurrenz' => 'herren', 'art' => 'nicht_beruecksichtigt', 'ids' => [$oleId]], $adm);
pruefe($s === 200 && $d['gesendet'] === 0, 'Infomail „nicht berücksichtigt“ nur an Wartende');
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
pruefe($stand['hatMail'], 'Ab 09.12.2026: nach 29 Tagen ist die Adresse noch da (Frist 30 Tage)');
$zeit = strtotime('2027-02-13T12:00:00Z');
rufe($kontaktApi, 'GET', 'info');
[$s, $stand] = rufe($kontaktApi, 'POST', 'anmeldung.stand', $standSchluessel['bea']);
pruefe($s >= 400, 'Nach 30 Tagen: Anmeldung samt E-Mail ohne Einwilligung gelöscht');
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
// Ab 09.12.2026: Mannschaftsleitung sieht mit ihrer Kennung die Kennungen ihrer Spieler; ohne Mail keine Anmeldung
[, $d] = rufe($api, 'POST', 'codes.anlegen', ['turnier' => $jt, 'eintraege' => [
    ['rolle' => 'spieler', 'bezug' => $mona['id'] . 'l', 'name' => 'Mona Leiterin'], ['rolle' => 'spieler', 'bezug' => $mona['id'] . 'p1', 'name' => 'Tim A'],
    ['rolle' => 'spieler', 'bezug' => $mona['id'] . 'p2', 'name' => 'Tom B'], ['rolle' => 'spieler', 'bezug' => 'fremd01', 'name' => 'Fremd']]], $adm);
$gk2 = array_column($d['codes'], 'code', 'bezug');
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $jt, 'code' => $gk2[$mona['id'] . 'l']]);
[$s, $d] = rufe($api, 'GET', 'codes.gruppe', null, $d['token'], ['turnier' => $jt]);
pruefe($s === 200 && array_column($d['spieler'], 'bezug') === [$mona['id'] . 'p1', $mona['id'] . 'p2'] && $d['spieler'][0]['code'] === $gk2[$mona['id'] . 'p1'], 'Mannschaftsleitung sieht die Kennungen ihrer Spieler (keine fremden)');
[, $d] = rufe($api, 'POST', 'turnier.zugang', ['turnier' => $jt, 'code' => $gk2[$mona['id'] . 'p1']]);
[$s, $d] = rufe($api, 'GET', 'codes.gruppe', null, $d['token'], ['turnier' => $jt]);
pruefe($s === 200 && $d['spieler'] === [], 'Spieler der Gruppe (nicht Führung) sieht keine fremden Kennungen');
[$s, $d] = rufe($api, 'POST', 'anmeldung.senden', $gruppe(['email' => '']), null, [], '10.18.2.9');
pruefe($s === 400 && str_contains($d['meldung'], 'E-Mail-Adresse'), 'Mit Mailversand ist die E-Mail bei der Anmeldung Pflicht');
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
pruefe($s === 200 && count($d['angenommen']) === 1, 'Mannschaftsführung mit eigener Kennung pausiert einen Spieler des eigenen Teams');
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

/* ---------------- Fragebogen (Umfrage) ---------------- */
echo "Paket 08.12.2026: Konkurrenz-Karten, ermäßigtes Startgeld nach Jahrgang\n";
$mailerK = new TestMailer();
$api = neueApi($mailerK);
rufe($api, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Sascha', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = rufe($api, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123']);
$admK = $d['token'];
[, $d] = rufe($api, 'POST', 'turnier.anlegen', ['name' => 'Wintercup', 'datum' => gmdate('Y-m-d', $zeit + 30 * 86400)], $admK);
$wt = $d['turnier']['id'];
$tagK = gmdate('Y-m-d', $zeit + 30 * 86400);
$jgJetzt = (int)gmdate('Y', $api->jetzt());
[$s, $d] = rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $wt, 'offen' => true, 'schluss' => null, 'hinweis' => '', 'angaben' => [], 'ort' => 'Halle', 'bank' => null,
    'konkurrenzen' => [
        ['id' => 'e', 'name' => 'Einzel', 'art' => 'einzel', 'max' => 16, 'startgeld' => 500, 'ermaessigung' => ['betrag' => 0, 'abJahrgang' => 2008, 'text' => ' Jugend<b> '],
            'tag' => $tagK, 'beginn' => '09:30', 'modus' => 'gruppen_ko', 'zulassung' => ['ttrMin' => null, 'ttrMax' => 1450, 'jahrgangVon' => null, 'jahrgangBis' => null, 'geschlecht' => ['w', 'x'], 'klassen' => ['A']]],
        ['id' => 'd', 'name' => 'Doppel', 'art' => 'doppel', 'max' => null, 'startgeld' => 300, 'ermaessigung' => ['betrag' => 100, 'abJahrgang' => 2008, 'text' => 'Jugend'], 'modus' => 'constructor', 'tag' => '2027-02-30', 'beginn' => '25:00'],
        ['id' => 'x', 'name' => 'Ohne Geld', 'art' => 'einzel', 'max' => null, 'startgeld' => null, 'ermaessigung' => ['betrag' => 0, 'abJahrgang' => 2008, 'text' => 'Jugend'], 'zulassung' => ['ttrMin' => 'viel']],
        ['id' => 'm', 'name' => 'Mannschaft', 'art' => 'mannschaft', 'max' => null, 'startgeld' => 400, 'form' => 'gruppe', 'min' => 2, 'maxSpieler' => 3, 'ermaessigung' => ['betrag' => -5, 'abJahrgang' => 2008]],
    ]], $admK);
$kk = array_column($d['einstellungen']['konkurrenzen'] ?? [], null, 'id');
pruefe($s === 200 && $kk['e']['ermaessigung'] === ['betrag' => 0, 'abJahrgang' => 2008, 'text' => 'Jugendb'] && $kk['e']['tag'] === $tagK && $kk['e']['beginn'] === '09:30' && $kk['e']['modus'] === 'gruppen_ko'
    && $kk['e']['zulassung'] === ['ttrMin' => null, 'ttrMax' => 1450, 'jahrgangVon' => null, 'jahrgangBis' => null, 'geschlecht' => ['w']],
    'Ermäßigung, Beginn, Spielsystem und Zulassung gespeichert (bereinigt, ohne Klassen)');
pruefe($kk['d']['modus'] === null && $kk['d']['tag'] === null && $kk['d']['beginn'] === null && $kk['x']['ermaessigung'] === null && $kk['x']['zulassung'] === null && $kk['m']['ermaessigung'] === null,
    'Ungültige Werte entfallen (Spielsystem mit Sonderzeichen, Kalendertag, Uhrzeit, Ermäßigung ohne Startgeld oder negativ)');
[, $d] = rufe($api, 'GET', 'anmeldung', null, null, ['turnier' => $wt]);
$ok = array_column($d['einstellungen']['konkurrenzen'], null, 'id');
pruefe($ok['e']['ermaessigung']['betrag'] === 0 && $ok['e']['zulassung']['ttrMax'] === 1450 && $ok['e']['tag'] === $tagK && $ok['e']['beginn'] === '09:30' && !isset($ok['e']['vorab']),
    'Anmeldeseite (öffentlich) zeigt Konkurrenztag und übrige Kartendaten');
$einzelK = fn(string $vn, string $mail, array $extra = []) => $extra + [
    'turnier' => $wt, 'vorname' => $vn, 'nachname' => 'Karte', 'verein' => 'TV', 'email' => $mail,
    'konkurrenzen' => [['id' => 'e'], ['id' => 'd']], 'volljaehrig' => true, 'datenschutz' => true,
];
$linkK = function (string $an) use ($mailerK, $wt): string {
    preg_match('~#/meldung/' . $wt . '/([a-f0-9]{64})~', mailAn($mailerK, $an)?->text ?? '', $x);
    return $x[1] ?? '';
};
// 18 Jahre, Jahrgang in der Jugend (z. B. U19): Einzel frei, Doppel ermäßigt
$jgJung = max(2008, $jgJetzt - 18);
rufe($api, 'POST', 'anmeldung.senden', $einzelK('Jule', 'jule@example.org', ['jahrgang' => $jgJung]), null, [], '10.8.12.1');
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $wt, 'schluessel' => $linkK('jule@example.org')]);
pruefe($s === 200 && $d['startgeld'] === ($jgJung >= 2008 ? 100 : 800), 'Jahrgang freiwillig angegeben: ermäßigtes Startgeld (Einzel frei, Doppel 1 €)');
rufe($api, 'POST', 'anmeldung.senden', $einzelK('Olaf', 'olaf@example.org', ['jahrgang' => 1980]), null, [], '10.8.12.2');
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $wt, 'schluessel' => $linkK('olaf@example.org')]);
pruefe($s === 200 && $d['startgeld'] === 800, 'Erwachsener Jahrgang: volles Startgeld');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $admK, ['turnier' => $wt]);
$nachVn = array_column($d['anmeldungen'], null, 'vorname');
pruefe($nachVn['Jule']['jahrgang'] === $jgJung && $nachVn['Olaf']['jahrgang'] === null, 'Leitung sieht den freiwilligen Jahrgang nur, wenn er ermäßigt (Datensparsamkeit)');
// Sammelmeldung: Startgeld je Spieler nach Jahrgang
[$s] = rufe($api, 'POST', 'anmeldung.senden', ['turnier' => $wt, 'typ' => 'gruppe', 'vorname' => 'Mia', 'nachname' => 'Führerin', 'verein' => 'TSV', 'email' => 'mia@example.org',
    'volljaehrig' => true, 'erziehungsberechtigte' => true, 'datenschutz' => true,
    'personen' => [['vorname' => 'Kai', 'nachname' => 'K', 'jahrgang' => 2012], ['vorname' => 'Uwe', 'nachname' => 'U', 'jahrgang' => 1970], ['vorname' => 'Ole', 'nachname' => 'O', 'jahrgang' => 'alt']],
    'meldungen' => [['konkurrenz' => 'e', 'personen' => [0]], ['konkurrenz' => 'e', 'personen' => [1]], ['konkurrenz' => 'd', 'personen' => [0, 1]],
        ['konkurrenz' => 'm', 'personen' => [0, 1, 2], 'name' => 'TSV I', 'fuehrer' => -1, 'wechsler' => []]],
], null, [], '10.8.12.3');
[$s, $d] = rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $wt, 'schluessel' => $linkK('mia@example.org')]);
pruefe($s === 200 && $d['startgeld'] === 0 + 500 + (100 + 300) + 400 * 3, 'Sammelmeldung: Startgeld je Spieler mit Ermäßigung (Mannschaft ohne Ermäßigung, ungültiger Jahrgang = voll)');
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $admK, ['turnier' => $wt]);
$mia = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Mia'))[0];
pruefe($mia['personen'][0]['jahrgang'] === 2012 && $mia['personen'][1]['jahrgang'] === null && $mia['personen'][2]['jahrgang'] === null, 'Sammelmeldung: Jahrgang freiwillig gespeichert, ungültiger verworfen');
// Ohne Ermäßigung bleibt es bei der Datensparsamkeit: Jahrgang wird nicht gespeichert
rufe($api, 'POST', 'anmeldung.einstellungen', ['turnier' => $wt, 'offen' => true, 'schluss' => null, 'hinweis' => '', 'angaben' => [], 'ort' => '', 'bank' => null,
    'konkurrenzen' => [['id' => 'e', 'name' => 'Einzel', 'art' => 'einzel', 'max' => 16, 'startgeld' => 500]]], $admK);
rufe($api, 'POST', 'anmeldung.senden', $einzelK('Pia', 'pia@example.org', ['jahrgang' => 1990, 'konkurrenzen' => [['id' => 'e']]]), null, [], '10.8.12.4');
rufe($api, 'POST', 'anmeldung.bestaetigen', ['turnier' => $wt, 'schluessel' => $linkK('pia@example.org')]);
[, $d] = rufe($api, 'GET', 'anmeldungen', null, $admK, ['turnier' => $wt]);
$pia = array_values(array_filter($d['anmeldungen'], fn($x) => $x['vorname'] === 'Pia'))[0];
pruefe($pia['jahrgang'] === null, 'Ohne Ermäßigung und ohne Pflichtangabe wird kein Jahrgang gespeichert');
pruefe(Anmeldung::startgeldFuer(['startgeld' => 500, 'ermaessigung' => ['betrag' => 700, 'abJahrgang' => 2008, 'text' => '']], 2010) === 500
    && Anmeldung::startgeldFuer(['startgeld' => 500, 'ermaessigung' => ['betrag' => 0, 'abJahrgang' => 2008, 'text' => '']], 2007) === 500, 'Ermäßigung nie über dem vollen Startgeld, gilt erst ab dem Jahrgang');

echo "Fragebogen\n";
$zeit = 1_800_000_000;
$um = new TestMailer();
$uapi = neueApi($um, ['umfrage_mindestzeit' => 15, 'umfrage_je_stunde' => 2]);
rufe($uapi, 'POST', 'setup', ['code' => 'einrichtung-123456', 'name' => 'Admin', 'email' => 'admin@example.org', 'passwort' => 'geheim123']);
[, $d] = rufe($uapi, 'POST', 'login', ['email' => 'admin@example.org', 'passwort' => 'geheim123']);
$uadmin = $d['token'];
[$s, $info] = rufe($uapi, 'GET', 'info');
pruefe($s === 200 && ($info['umfrage']['kontakt'] ?? null) === true, 'Umfrage: info meldet Kontaktwünsche möglich');
[$s, $ui] = rufe($uapi, 'GET', 'umfrage.info');
$fassung = TtTurnier\Umfrage::definition()['fassung'];
pruefe($s === 200 && $ui['fassung'] === $fassung && preg_match('/^\d{10}\.[a-f0-9]{32}$/', $ui['beginn']) === 1, 'Umfrage: Fassung und signierter Beginn');

function umfrageAufgabe(Api $api, string $ip = '10.0.0.1'): array
{
    [, $a] = rufe($api, 'GET', 'umfrage.aufgabe', null, null, [], $ip);
    for ($n = 0; (hexdec(substr(hash('sha256', $a['aufgabe'] . ':' . $n), 0, 6)) >> (24 - $a['bits'])) !== 0; $n++) {}
    return ['aufgabe' => $a['aufgabe'], 'nonce' => $n];
}
$antwort = fn(array $extra = []) => $extra + ['beginn' => $ui['beginn'], 'fassung' => $fassung, 'teil' => 'kern', 'website' => '',
    'wahl' => ['rolle' => ['a'], 'zeitfresser' => ['a', 'b', 'j'], 'muss' => ['c'], 'hindernis' => ['g']],
    'texte' => ['zeitfresser.j' => 'Urkunden schreiben']];

[$s, $d] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi)));
pruefe($s === 400 && str_contains($d['meldung'] ?? '', 'schnell'), 'Umfrage: zu schnell abgesendet wird abgelehnt');
$zeit += 20;
$mailsVorher = count($um->mails);
[$s, $d] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi)));
pruefe($s === 200, 'Umfrage: Kernteil gespeichert');
pruefe(count($um->mails) === $mailsVorher, 'Umfrage: keine Mail in der Anfrage der Antwort selbst');
$zeit += 1801;
rufe($uapi, 'GET', 'info');
$m = $um->mails[count($um->mails) - 1] ?? null;
pruefe(count($um->mails) === $mailsVorher + 1 && $m->an === 'betreiber@example.org' && str_contains($m->text, 'Antworten insgesamt: 1')
    && str_contains($m->betreff, '1 neue Antwort') && !str_contains($m->text, 'Urkunden'), 'Umfrage: Sammelmail frühestens 30 Minuten später, ohne Inhalte');
[, $aufg] = rufe($uapi, 'GET', 'umfrage.aufgabe');
pruefe(preg_match('/^\d{10}\.[a-f0-9]{32}\.17\.[a-f0-9]{64}$/', $aufg['aufgabe']) === 1 && $aufg['bits'] === 17, 'Umfrage: Schwierigkeit signiert in der Aufgabe');
$ohneAufgabe = $antwort(['aufgabe' => 'x', 'nonce' => 1]);
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $ohneAufgabe);
pruefe($s !== 200, 'Umfrage: ohne gelöste Rechenaufgabe abgelehnt');
$auf = umfrageAufgabe($uapi);
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort($auf));
[$s2] = rufe($uapi, 'POST', 'umfrage.senden', $antwort($auf));
pruefe($s === 200 && $s2 !== 200, 'Umfrage: Rechenaufgabe nur einmal verwendbar');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi, '10.0.0.9')), null, [], '10.0.0.8');
pruefe($s !== 200, 'Umfrage: Rechenaufgabe an den Anschluss gebunden');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi) + ['website' => 'http://spam']));
pruefe($s !== 200, 'Umfrage: Fangfeld ausgefüllt wird abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi) + ['beginn' => ($zeit - 100) . '.' . str_repeat('0', 32)]));
pruefe($s !== 200, 'Umfrage: gefälschter Beginn abgelehnt');
[$s, $d] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi)));
pruefe($s === 429 || ($d['fehler'] ?? '') === 'zu_viele_versuche', 'Umfrage: Begrenzung je Anschluss');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi, '10.0.1.1') + ['wahl' => ['rolle' => ['z']]]), null, [], '10.0.1.1');
pruefe($s !== 200, 'Umfrage: unbekannte Option abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi, '10.0.1.1') + ['wahl' => ['rolle' => ['a', 'b']]]), null, [], '10.0.1.1');
pruefe($s !== 200, 'Umfrage: zwei Antworten bei „eine“ abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi, '10.0.1.1') + ['wahl' => ['muss' => ['a', 'b', 'c', 'd']]]), null, [], '10.0.1.1');
pruefe($s !== 200, 'Umfrage: mehr als 3 bei „bis zu 3“ abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi, '10.0.1.2') + ['wahl' => ['hindernis' => ['a', 'g']]]), null, [], '10.0.1.2');
pruefe($s !== 200, 'Umfrage: „Nichts davon“ mit anderer Antwort abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi, '10.0.1.2') + ['texte' => ['sonstiges' => str_repeat('x', 2001)]]), null, [], '10.0.1.2');
pruefe($s !== 200, 'Umfrage: zu langer Text abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.senden', $antwort(umfrageAufgabe($uapi, '10.0.1.2') + ['fassung' => '1999-01-01']), null, [], '10.0.1.2');
pruefe($s !== 200, 'Umfrage: alte Fassung abgelehnt');

// Ausführlich, als Spieler: Abschnitte für Turnierleitungen werden verworfen, Freitext ohne gewählte Option ebenso
[$wahlP, $texteP] = TtTurnier\Umfrage::antwortenPruefen(
    ['rolle' => ['c'], 'zeitfresser' => ['a'], 'anzahl' => ['a'], 'leerlauf' => ['b'], 'jugend' => ['a'], 'arten' => ['c']],
    ['zeitfresser.j' => 'x', 'sonstiges' => "Zeile 1\nZeile 2", 'selbst.d' => 'nicht gewählt'], 'voll');
pruefe(array_keys($wahlP) === ['rolle', 'leerlauf'] && $texteP === ['sonstiges' => "Zeile 1\nZeile 2"], 'Umfrage: ausgeblendete Fragen und Freitexte ohne Option verworfen');
[$wahlK] = TtTurnier\Umfrage::antwortenPruefen(['rolle' => ['a'], 'leerlauf' => ['b']], [], 'kern');
pruefe(array_keys($wahlK) === ['rolle'], 'Umfrage: Kernteil speichert nur Kernfragen');
[$wahlJ] = TtTurnier\Umfrage::antwortenPruefen(['rolle' => ['a'], 'arten' => ['a'], 'jugend' => ['a']], [], 'voll');
pruefe(!isset($wahlJ['jugend']), 'Umfrage: Jugendfrage nur bei Jugendturnieren');

// Speicherung anonym
$zeile = $uapi->umfrage === null ? null : (new ReflectionProperty(Api::class, 'db'))->getValue($uapi)->eine('SELECT * FROM gpt_umfrage_antworten LIMIT 1');
pruefe($zeile !== null && strlen($zeile['id']) === 16 && $zeile['tag'] === gmdate('Y-m-d', $zeit) && count($zeile) === 5, 'Umfrage: nur Zufalls-ID, Tag, Teil, Fassung, Antworten gespeichert');

// Auswertung nur für Admin
[$s] = rufe($uapi, 'GET', 'umfrage.auswertung');
pruefe($s === 401 || $s === 403, 'Umfrage: Auswertung ohne Anmeldung gesperrt');
rufe($uapi, 'POST', 'konto.anlegen', ['name' => 'Verein', 'email' => 'v@example.org', 'passwort' => 'verein1234'], $uadmin);
[, $d] = rufe($uapi, 'POST', 'login', ['email' => 'v@example.org', 'passwort' => 'verein1234']);
rufe($uapi, 'POST', 'konto.bedingungen', ['zustimmung' => true, 'volljaehrig' => true], $d['token']);
$vereinToken = $d['token'];
[$s] = rufe($uapi, 'GET', 'umfrage.auswertung', null, $d['token']);
[$s2] = rufe($uapi, 'GET', 'umfrage.kontakte', null, $d['token']);
pruefe($s === 403 && $s2 === 403, 'Umfrage: Auswertung und Kontakte nur für den Administrator');
[$s, $d] = rufe($uapi, 'GET', 'umfrage.auswertung', null, $uadmin);
pruefe($s === 200 && count($d['antworten']) === 2 && $d['antworten'][0]['wahl']['rolle'] === ['a'] && preg_match('/^[a-f0-9]{16}$/D', $d['antworten'][0]['id']) === 1 && !isset($d['antworten'][0]['ip']), 'Umfrage: Auswertung liefert anonyme Antworten mit Zufalls-ID');

// Einzelne Antworten löschen (z. B. aus Spaß abgeschickt)
$udb = (new ReflectionProperty(Api::class, 'db'))->getValue($uapi);
foreach (['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb'] as $x) {
    $udb->ausfuehren('INSERT INTO gpt_umfrage_antworten (id, fassung, tag, teil, daten) VALUES (?, ?, ?, ?, ?)', [$x, '2026-12-07', '2026-12-07', 'kern', '{"wahl":{"rolle":["c"]},"texte":{}}']);
}
[$s] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['id' => 'aaaaaaaaaaaaaaaa']);
pruefe($s === 401 || $s === 403, 'Umfrage: Antwort löschen ohne Anmeldung gesperrt');
[$s] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['id' => 'aaaaaaaaaaaaaaaa'], $vereinToken);
[$s2] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['alle' => true], $vereinToken);
pruefe($s === 403 && $s2 === 403, 'Umfrage: Antworten löschen nur für den Administrator');
pruefe((int)$udb->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_antworten')['n'] === 4, 'Umfrage: abgelehnte Löschversuche ändern nichts');
[$s] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['id' => "x' OR '1'='1"], $uadmin);
[$s2] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', [], $uadmin);
[$s3] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['alle' => 'ja'], $uadmin);
pruefe($s === 400 && $s2 === 400 && $s3 === 400 && (int)$udb->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_antworten')['n'] === 4, 'Umfrage: ungültige Löschanfragen werden abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['id' => 'cccccccccccccccc'], $uadmin);
pruefe($s === 404, 'Umfrage: unbekannte Antwort löschen liefert 404');
[$s, $x] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['id' => 'aaaaaaaaaaaaaaaa'], $uadmin);
[, $d] = rufe($uapi, 'GET', 'umfrage.auswertung', null, $uadmin);
pruefe($s === 200 && $x['geloescht'] === 1 && count($d['antworten']) === 3 && !in_array('aaaaaaaaaaaaaaaa', array_column($d['antworten'], 'id'), true) && in_array('bbbbbbbbbbbbbbbb', array_column($d['antworten'], 'id'), true), 'Umfrage: eine Antwort gezielt gelöscht, die übrigen bleiben');
[$s] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['id' => 'bbbbbbbbbbbbbbbb'], $uadmin);
pruefe($s === 200 && (int)$udb->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_antworten')['n'] === 2, 'Umfrage: zweite Antwort gelöscht');
// Alle Antworten löschen; Kontaktwünsche bleiben. Danach werden die Ausgangsdaten wiederhergestellt, damit die folgenden Prüfungen sie nutzen können.
$gesichert = $udb->alle('SELECT id, fassung, tag, teil, daten FROM gpt_umfrage_antworten');
$udb->ausfuehren("INSERT INTO gpt_umfrage_kontakte (id, email, test, info, rueckfragen, eingeladen, schluessel_hash, angefragt, bestaetigt, tag, einwilligung) VALUES ('dddddddddddddddd', 'k@example.org', 1, 0, 0, 0, 'x', 1, 1, '2026-12', '2026-12-07')");
$kontakteVorher = (int)$udb->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_kontakte')['n'];
[$s, $x] = rufe($uapi, 'POST', 'umfrage.antwort.loeschen', ['alle' => true], $uadmin);
pruefe($s === 200 && (int)($x['geloescht'] ?? -1) === count($gesichert) && count($gesichert) > 0, 'Umfrage: alle Antworten löschen meldet die Anzahl');
pruefe((int)$udb->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_antworten')['n'] === 0, 'Umfrage: nach „alle löschen“ sind keine Antworten mehr gespeichert');
pruefe((int)$udb->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_kontakte')['n'] === $kontakteVorher, 'Umfrage: alle Antworten löschen lässt Kontaktwünsche unberührt');
$udb->ausfuehren("DELETE FROM gpt_umfrage_kontakte WHERE id = 'dddddddddddddddd'");
foreach ($gesichert as $z) {
    $udb->ausfuehren('INSERT INTO gpt_umfrage_antworten (id, fassung, tag, teil, daten) VALUES (?, ?, ?, ?, ?)', [$z['id'], $z['fassung'], $z['tag'], $z['teil'], $z['daten']]);
}

// Kontaktwunsch mit Double-Opt-In
$kontakt = fn(array $x = [], string $ip = '10.0.2.1') => $x + umfrageAufgabe($uapi, $ip) + ['website' => '', 'email' => 'Interessent@example.org', 'name' => 'Max', 'verein' => 'TSV e.V.', 'test' => true, 'info' => true, 'rueckfragen' => false, 'datenschutz' => true, 'alter' => true];
[$s] = rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['alter' => false]), null, [], '10.0.2.1');
pruefe($s !== 200, 'Umfrage: Kontakt ohne Altersbestätigung (16) abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['email' => 'x?bcc=chef%40firma.de&body=hi@example.org']), null, [], '10.0.2.1');
pruefe($s !== 200, 'Umfrage: Adresse mit mailto-Parametern abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['verein' => '<b>Gewinn</b>']), null, [], '10.0.2.1');
pruefe($s !== 200, 'Umfrage: Sonderzeichen im Verein abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['datenschutz' => false]), null, [], '10.0.2.1');
pruefe($s !== 200, 'Umfrage: Kontakt ohne Datenschutz-Bestätigung abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['test' => false, 'info' => false]), null, [], '10.0.2.1');
pruefe($s !== 200, 'Umfrage: Kontakt ohne Zweck abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['name' => 'Klick https://spam.example']), null, [], '10.0.2.1');
pruefe($s !== 200, 'Umfrage: Link im Namen abgelehnt');
$vorher = count($um->mails);
[$s] = rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(), null, [], '10.0.2.1');
$bm = mailAn($um, 'interessent@example.org');
pruefe($s === 200 && $bm !== null && count($um->mails) === $vorher + 1, 'Umfrage: Bestätigungsmail an Interessent, keine Mail an den Betreiber vor Bestätigung');
pruefe(!str_contains($bm->text, 'Max') && str_contains($bm->text, 'widerrufen') && $bm->antwortAn === 'betreiber@example.org', 'Umfrage: Bestätigungsmail ohne eingetippten Namen, mit Widerrufshinweis und Antwort an den Betreiber');
[, $d] = rufe($uapi, 'GET', 'umfrage.kontakte', null, $uadmin);
pruefe($d['kontakte'] === [] && $d['unbestaetigt'] === 1, 'Umfrage: unbestätigter Kontakt nicht in der Liste');
preg_match('~#/umfrage/b/([a-f0-9]{64})~', $bm->text, $mm);
$vorher = count($um->mails);
[$s, $d] = rufe($uapi, 'POST', 'umfrage.bestaetigen', ['schluessel' => $mm[1] ?? '']);
pruefe($s === 200 && preg_match('/^[a-f0-9]{16}\.[a-f0-9]{32}$/', $d['abmelden']) === 1 && count($um->mails) === $vorher, 'Umfrage: Bestätigung; Hinweis an den Betreiber erst gesammelt (höchstens stündlich)');
$zeit += 3601;
$uapi->umfrage->aufraeumen();
$hinweis = $um->mails[count($um->mails) - 1];
pruefe($hinweis->an === 'betreiber@example.org' && str_contains($hinweis->text, '1 neuer bestätigter Kontaktwunsch') && !str_contains($hinweis->text, 'interessent'), 'Umfrage: Sammelmail an den Betreiber ohne Adresse');
$udb0 = (new ReflectionProperty(Api::class, 'db'))->getValue($uapi);
pruefe($udb0->eine("SELECT COUNT(*) AS n FROM gpt_versuche WHERE schluessel LIKE 'umfrage%' AND schluessel LIKE '%10.0.%'")['n'] == 0, 'Umfrage: keine IP-Adressen in den Zählern gegen Missbrauch');
pruefe($udb0->eine("SELECT COUNT(*) AS n FROM gpt_versuche WHERE schluessel LIKE 'umfrage%' AND zeit % 900 <> 0")['n'] == 0, 'Umfrage: Zeiten in den Zählern nur auf die Viertelstunde');
$kz = $udb0->eine("SELECT tag, bestaetigt, einwilligung FROM gpt_umfrage_kontakte LIMIT 1");
pruefe(preg_match('/^\d{4}-\d{2}$/', $kz['tag']) === 1 && (int)$kz['bestaetigt'] % 86400 === 0 && $kz['einwilligung'] === TtTurnier\Umfrage::EINWILLIGUNG, 'Umfrage: Kontakt nur mit Monat, Bestätigungstag und Fassung der Einwilligung');
$abmelden = $d['abmelden'];
[$s, $d] = rufe($uapi, 'GET', 'umfrage.kontakte', null, $uadmin);
pruefe($s === 200 && count($d['kontakte']) === 1 && $d['kontakte'][0]['email'] === 'interessent@example.org' && $d['kontakte'][0]['test'] === true
    && str_ends_with($d['kontakte'][0]['abmelden'], '#/umfrage/ab/' . $abmelden), 'Umfrage: bestätigter Kontakt sichtbar, mit Widerrufslink');
$kid = $d['kontakte'][0]['id'];
[$s] = rufe($uapi, 'POST', 'umfrage.kontakt.aendern', ['id' => $kid, 'rueckfragen' => true], $uadmin);
pruefe($s !== 200, 'Umfrage: Admin kann keine Zwecke hinzufügen');
[$s, $d] = rufe($uapi, 'POST', 'umfrage.kontakt.aendern', ['id' => $kid, 'eingeladen' => true, 'test' => false], $uadmin);
pruefe($s === 200 && $d['geloescht'] === false, 'Umfrage: Testzugang erledigt, Info bleibt');
[$s] = rufe($uapi, 'POST', 'umfrage.abmelden', ['kennung' => substr($abmelden, 0, 17) . str_repeat('0', 32)]);
pruefe($s !== 200, 'Umfrage: gefälschte Abmeldekennung abgelehnt');
[$s] = rufe($uapi, 'POST', 'umfrage.abmelden', ['kennung' => $abmelden]);
[, $d] = rufe($uapi, 'GET', 'umfrage.kontakte', null, $uadmin);
pruefe($s === 200 && $d['kontakte'] === [], 'Umfrage: Abmelden löscht den Kontakt');

// Gmail-Schreibweisen zählen als dieselbe Adresse (höchstens 3 Bestätigungslinks am Tag)
$gmail = [];
foreach (['max.muster@gmail.com', 'maxmuster@gmail.com', 'm.a.x.muster+x@googlemail.com', 'ma.xmuster@gmail.com'] as $i => $adr) {
    [$gmail[]] = rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['email' => $adr], "10.0.3.$i"), null, [], "10.0.3.$i");
}
pruefe($gmail === [200, 200, 200, 429], 'Umfrage: Gmail-Varianten derselben Adresse werden gemeinsam begrenzt');
// Erneute Anfrage mit bestätigter Adresse: Wünsche zusammengeführt, neuester Link bleibt gültig
rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['email' => 'zweimal@example.org', 'test' => false, 'info' => true], '10.0.4.1'), null, [], '10.0.4.1');
preg_match('~#/umfrage/b/([a-f0-9]{64})~', mailAn($um, 'zweimal@example.org')->text, $m1);
rufe($uapi, 'POST', 'umfrage.bestaetigen', ['schluessel' => $m1[1]]);
rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['email' => 'zweimal@example.org', 'test' => true, 'info' => false], '10.0.4.2'), null, [], '10.0.4.2');
preg_match('~#/umfrage/b/([a-f0-9]{64})~', mailAn($um, 'zweimal@example.org')->text, $m2);
rufe($uapi, 'POST', 'umfrage.bestaetigen', ['schluessel' => $m2[1]]);
[$s2, $d2] = rufe($uapi, 'POST', 'umfrage.bestaetigen', ['schluessel' => $m2[1]]);
[, $d] = rufe($uapi, 'GET', 'umfrage.kontakte', null, $uadmin);
$zw = array_values(array_filter($d['kontakte'], fn($k) => $k['email'] === 'zweimal@example.org'));
pruefe(count($zw) === 1 && $zw[0]['test'] && $zw[0]['info'] && $s2 === 200, 'Umfrage: Wünsche zusammengeführt, neuester Link gültig');

// Unbestätigte Kontakte verfallen; Löschtermin
rufe($uapi, 'POST', 'umfrage.kontakt', $kontakt(['email' => 'spaet@example.org'], '10.0.2.2'), null, [], '10.0.2.2');
$bm = mailAn($um, 'spaet@example.org');
preg_match('~#/umfrage/b/([a-f0-9]{64})~', $bm->text, $mm);
$zeit += 3 * 86400;
[$s] = rufe($uapi, 'POST', 'umfrage.bestaetigen', ['schluessel' => $mm[1]]);
pruefe($s === 404, 'Umfrage: Bestätigungslink nach 48 Stunden abgelaufen');
$udb = (new ReflectionProperty(Api::class, 'db'))->getValue($uapi);
$uapi->umfrage->aufraeumen();
pruefe((int)$udb->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_kontakte WHERE bestaetigt IS NULL')['n'] === 0, 'Umfrage: unbestätigte Kontakte gelöscht');
$udb->ausfuehren('DELETE FROM gpt_umfrage_kontakte');
$udb->ausfuehren("INSERT INTO gpt_umfrage_kontakte (id, email, test, info, rueckfragen, schluessel_hash, bestaetigt, tag) VALUES ('aaaaaaaaaaaaaaaa', 'a@example.org', 1, 1, 0, ?, 1, '2026-12'), ('bbbbbbbbbbbbbbbb', 'b@example.org', 1, 0, 1, ?, 1, '2026-12')", [str_repeat('a', 64), str_repeat('b', 64)]);
$zeitVorher = $zeit;
$zeit = gmmktime(12, 0, 0, 1, 2, 2028);
$uapi->umfrage->aufraeumen();
$rest = $udb->alle('SELECT id, test, info FROM gpt_umfrage_kontakte');
pruefe((int)$udb->eine('SELECT COUNT(*) AS n FROM gpt_umfrage_antworten')['n'] === 0 && count($rest) === 1 && $rest[0]['id'] === 'aaaaaaaaaaaaaaaa' && (int)$rest[0]['test'] === 0,
    'Umfrage: nach dem Löschtermin Antworten und Testzugänge gelöscht, Info-Wunsch bleibt');
$zeit = $zeitVorher;

// Viele Antworten am Tag: Rechenaufgabe wird schwerer statt alle auszusperren
$schwer = neueApi(new TestMailer(), ['umfrage_je_tag' => 8, 'registrieraufgabe_bits' => 12]);
$sdb = (new ReflectionProperty(Api::class, 'db'))->getValue($schwer);
[, $a0] = rufe($schwer, 'GET', 'umfrage.aufgabe');
for ($i = 0; $i < 4; $i++) $sdb->ausfuehren("INSERT INTO gpt_versuche (schluessel, zeit) VALUES ('umfrage|alle', ?)", [$zeit]);
[, $a1] = rufe($schwer, 'GET', 'umfrage.aufgabe');
pruefe($a0['bits'] === 12 && $a1['bits'] === 18, 'Umfrage: Schwierigkeit steigt bei vielen Antworten');

// Ohne Mailversand für den Fragebogen: keine Kontaktwünsche
$ohneMail = new Api((new ReflectionProperty(Api::class, 'db'))->getValue(neueApi()), ['setup_code' => 'einrichtung-123456', 'app_url' => 'https://example.org/tt', 'ohne_warten' => true], fn() => $GLOBALS['zeit'], new TtTurnier\KeinMailer());
[$s, $d] = rufe($ohneMail, 'GET', 'umfrage.info');
[$s2] = rufe($ohneMail, 'POST', 'umfrage.kontakt', ['email' => 'x@example.org', 'test' => true, 'datenschutz' => true, 'alter' => true, 'website' => '']);
pruefe($s === 200 && $d['kontakt'] === false && $s2 !== 200, 'Umfrage: ohne Mailversand keine Kontaktwünsche');
// Eigener Mailer für den Fragebogen, App-Mail bleibt aus
$eigen = new TestMailer();
$getrennt = new Api((new ReflectionProperty(Api::class, 'db'))->getValue(neueApi()), ['setup_code' => 'einrichtung-123456', 'app_url' => 'https://example.org/tt', 'ohne_warten' => true, 'umfrage_mail' => ['admin' => 'umfrage@example.org']], fn() => $GLOBALS['zeit'], new TtTurnier\KeinMailer(), $eigen);
[, $d] = rufe($getrennt, 'GET', 'info');
pruefe($d['mail'] === false && $d['umfrage']['kontakt'] === true, 'Umfrage: eigener Mailversand, übrige App ohne Mail');
pruefe($d['kontaktformular'] === false, 'Info: ohne App-Mail kein Kontaktformular (Nachricht käme nicht an)');
// Kontaktformular nur mit Mailversand UND Empfängeradresse
[, $d] = rufe($ohneMail, 'GET', 'info');
pruefe($d['kontaktformular'] === false && $d['mail'] === false, 'Info: ohne Mailversand kein Kontaktformular');
$ohneAdresse = new Api((new ReflectionProperty(Api::class, 'db'))->getValue(neueApi()), ['setup_code' => 'einrichtung-123456', 'app_url' => 'https://example.org/tt', 'ohne_warten' => true, 'mail' => ['absender' => 'tt@example.org']], fn() => $GLOBALS['zeit'], new TestMailer());
[, $d] = rufe($ohneAdresse, 'GET', 'info');
pruefe($d['mail'] === true && $d['kontaktformular'] === false, 'Info: Mailversand ohne Empfängeradresse bietet kein Kontaktformular an');
[$s] = rufe($ohneAdresse, 'POST', 'rueckmeldung', ['art' => 'frage', 'text' => 'Eine Testfrage', 'name' => 'Test', 'email' => 'x@example.org', 'website' => '']);
pruefe($s !== 200, 'Info: Nachricht ohne Empfängeradresse wird abgelehnt');
$mitAdresse = new Api((new ReflectionProperty(Api::class, 'db'))->getValue(neueApi()), ['setup_code' => 'einrichtung-123456', 'app_url' => 'https://example.org/tt', 'ohne_warten' => true, 'mail' => ['absender' => 'tt@example.org', 'admin' => 'betreiber@example.org']], fn() => $GLOBALS['zeit'], new TestMailer());
[, $d] = rufe($mitAdresse, 'GET', 'info');
pruefe($d['kontaktformular'] === true, 'Info: Mailversand mit Empfängeradresse bietet das Kontaktformular an');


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

// ab 0.38: Prüfvermerk nur mit festen Feldern
pruefe(Api::abgleichBereinigen(null) === null, 'abgleich null bleibt null');
$mig = Datenbank::verbinden(['dsn' => 'sqlite::memory:']);
$mig->migrieren();
$einfuegen = 'INSERT INTO gpt_ereignisse (turnier_id, event_id, art, daten, zeit, geraet, autor_rolle, autor_name, empfangen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)';
$mig->ausfuehren($einfuegen, ['MIG1', 'm-0000001', 'spieler.geaendert', '{"id":"a","ttr":1500,"abgleich":{"quelle":"livepz","stand":"aktuell","am":"2026-11-30","wert":1500,"nr":12345,"stern":true}}', '2026-11-30T10:00:00Z', 'geraet-1', 'leitung', 'L', 1]);
$mig->ausfuehren($einfuegen, ['MIG1', 'm-0000002', 'spieler.geaendert', '{"id":"b","abgleich":{"quelle":"x"}}', '2026-11-30T10:00:00Z', 'geraet-1', 'leitung', 'L', 1]);
$mig->ausfuehren($einfuegen, ['MIG1', 'm-0000003', 'turnier.daten', '{"abgleich":{"nr":1}}', '2026-11-30T10:00:00Z', 'geraet-1', 'leitung', 'L', 1]);
$mig->ausfuehren("UPDATE gpt_meta SET wert = '15' WHERE schluessel = 'schema'");
$mig->migrieren();
$m = array_column($mig->alle("SELECT event_id, daten FROM gpt_ereignisse WHERE turnier_id = 'MIG1'"), 'daten', 'event_id');
pruefe($m['m-0000001'] === '{"id":"a","ttr":1500,"abgleich":{"quelle":"livepz","stand":"aktuell","am":"2026-11-30","wert":1500}}'
    && $m['m-0000002'] === '{"id":"b"}' && $m['m-0000003'] === '{"abgleich":{"nr":1}}'
    && (int)$mig->eine("SELECT wert FROM gpt_meta WHERE schluessel = 'schema'")['wert'] === 16, 'Schema 16: gespeicherte Prüfvermerke ohne Spieler-Nummer und Kennzeichen');
pruefe(Api::abgleichBereinigen(['quelle' => 'x', 'stand' => 'aktuell', 'am' => '2026-12-16', 'wert' => 1]) === false, 'abgleich: falsche Quelle verworfen');
pruefe(Api::abgleichBereinigen(['quelle' => 'qttr', 'stand' => 'aktuell', 'am' => '2026-12-16']) === false, 'abgleich: ohne Wert verworfen');
pruefe(Api::abgleichBereinigen(['quelle' => 'qttr', 'stand' => '20260811', 'am' => '2026-12-16', 'wert' => 5000]) === false, 'abgleich: Wert über 4000 verworfen');
pruefe(Api::abgleichBereinigen('<script>') === false, 'abgleich: Text verworfen');
pruefe(get_object_vars(Api::abgleichBereinigen(['quelle' => 'livepz', 'stand' => 'aktuell', 'am' => '2026-12-16', 'wert' => null, 'nr' => 5, 'stern' => true, 'klammer' => true, 'x' => '<b>'])) === ['quelle' => 'livepz', 'stand' => 'aktuell', 'am' => '2026-12-16', 'wert' => null], 'abgleich: nur feste Felder');

echo "\n$anzahl Prüfungen, $fehler Fehler\n";
exit($fehler === 0 ? 0 : 1);
