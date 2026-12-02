<?php
declare(strict_types=1);

// Einziger öffentlicher Einstiegspunkt der Schnittstelle: index.php?r=<route>
// Der Programmcode liegt außerhalb des Webroots. Wo genau, steht in server.php
// (beim Deploy erzeugt, z. B. wenn die App in einem Unterordner der Hauptdomain liegt);
// ohne server.php gilt die Standardstruktur <ordner>/public/api → <ordner>/src.
// Keine PHP-Fehler, Pfade oder Konfigurationswerte im öffentlichen HTTP-Body.
ini_set('display_errors', '0');
try {
    $serverDatei = __DIR__ . '/server.php';
    $installiert = is_file($serverDatei);
    $server = $installiert ? require $serverDatei : dirname(__DIR__, 2);
    if (!is_string($server) || !is_file($server . '/src/bootstrap.php')) {
        throw new RuntimeException('GPT-Serverpaket nicht erreichbar.');
    }
    require $server . '/src/bootstrap.php';
    \TtTurnier\ausfuehren($installiert ? $server . '/config.php' : null);
} catch (\Throwable $t) {
    error_log('ttgpt: Startfehler ' . $t);
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['fehler' => 'serverfehler', 'meldung' => 'GPT-Serverpaket konnte nicht gestartet werden.']);
}
