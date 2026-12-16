<?php
declare(strict_types=1);

namespace TtTurnier;

use PDO;

/**
 * Datenbankzugang für MySQL/MariaDB (Webspace) und SQLite (Tests, lokale Entwicklung).
 * Legt die Tabellen beim ersten Zugriff selbst an und hebt das Schema bei
 * neuen Versionen automatisch an.
 */
final class Datenbank
{
    public const SCHEMA_VERSION = 16;

    public readonly PDO $pdo;
    public readonly string $treiber;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
        $this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $this->pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $this->treiber = (string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($this->treiber === 'sqlite') {
            $this->pdo->exec('PRAGMA foreign_keys = ON');
            $this->pdo->exec('PRAGMA journal_mode = WAL');
            $this->pdo->exec('PRAGMA busy_timeout = 5000');
        }
    }

    /**
     * Schreibtransaktion. SQLite: BEGIN IMMEDIATE holt die Schreibsperre sofort; eine
     * aufgeschobene Transaktion, die erst liest und dann schreibt, scheitert bei gleichzeitigen
     * Schreibern sonst sofort mit „database is locked“ (der Busy-Timeout greift dort nicht).
     */
    private int $tiefe = 0;

    public function inTransaktion(): bool
    {
        return $this->tiefe > 0;
    }

    public function anfangen(): void
    {
        $this->tiefe++;
        if ($this->treiber === 'sqlite') {
            $this->pdo->exec('BEGIN IMMEDIATE');
        } else {
            $this->pdo->beginTransaction();
        }
    }

    public function festschreiben(): void
    {
        $this->tiefe = max(0, $this->tiefe - 1);
        if ($this->treiber === 'sqlite') {
            $this->pdo->exec('COMMIT');
        } else {
            $this->pdo->commit();
        }
    }

    public function zurueckrollen(): void
    {
        $this->tiefe = max(0, $this->tiefe - 1);
        if ($this->treiber === 'sqlite') {
            try {
                $this->pdo->exec('ROLLBACK');
            } catch (\PDOException) {
                // keine offene Transaktion
            }
        } else {
            $this->pdo->rollBack();
        }
    }

    /** @param array{dsn:string,user?:string,pass?:string} $cfg */
    public static function verbinden(array $cfg): self
    {
        $pdo = new PDO($cfg['dsn'], $cfg['user'] ?? null, $cfg['pass'] ?? null, [
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        return new self($pdo);
    }

    private function schemaVersion(): int
    {
        try {
            return (int)$this->pdo->query("SELECT wert FROM gpt_meta WHERE schluessel = 'schema'")->fetchColumn();
        } catch (\PDOException $e) {
            $fehlendeTabelle = ($e->errorInfo[0] ?? '') === '42S02'
                || ($this->treiber === 'sqlite' && ($e->errorInfo[2] ?? '') === 'no such table: gpt_meta');
            if (!$fehlendeTabelle) {
                throw $e;
            }
            return 0;
        }
    }

    public function migrieren(): void
    {
        if ($this->schemaVersion() >= self::SCHEMA_VERSION) {
            return;
        }
        if ($this->treiber === 'mysql') {
            // MySQL-DDL schreibt implizit fest. Eine namensgetrennte Sperre schützt auch über DDL hinweg.
            $sperre = "SHA2(CONCAT(DATABASE(), '|ttgpt-schema'), 256)";
            if ((int)$this->pdo->query("SELECT GET_LOCK($sperre, 5)")->fetchColumn() !== 1) {
                throw new \RuntimeException('GPT-Schemasperre konnte nicht erworben werden.');
            }
            try {
                $this->schemaAktualisieren($this->schemaVersion());
            } finally {
                $this->pdo->query("SELECT RELEASE_LOCK($sperre)");
            }
            return;
        }
        $this->anfangen();
        try {
            $this->schemaAktualisieren($this->schemaVersion());
            $this->festschreiben();
        } catch (\Throwable $e) {
            $this->zurueckrollen();
            throw $e;
        }
    }

    private function schemaAktualisieren(int $version): void
    {
        if ($version < 1) {
            foreach ($this->schemaV1() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    // Ein früherer Anlauf kann die MySQL-Indizes vor dem Schreiben der Version angelegt haben.
                    if (!str_starts_with($sql, 'CREATE INDEX ') || ($e->errorInfo[1] ?? null) !== 1061) {
                        throw $e;
                    }
                }
            }
            $this->pdo->prepare('INSERT INTO gpt_meta (schluessel, wert) VALUES (?, ?)')->execute(['schema', '1']);
        }
        if ($version < 2) {
            foreach ($this->schemaV2() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    // Zwei Aufrufe gleichzeitig direkt nach dem Hochladen: Spalte/Tabelle gibt es schon.
                    if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                        throw $e;
                    }
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['2', 'schema']);
        }
        if ($version < 3) {
            foreach ($this->schemaV3() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                        throw $e;
                    }
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['3', 'schema']);
        }
        if ($version < 4) {
            foreach ($this->schemaV4() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                        throw $e;
                    }
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['4', 'schema']);
        }
        if ($version < 5) {
            foreach ($this->schemaV5() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                        throw $e;
                    }
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['5', 'schema']);
        }
        if ($version < 6) {
            // Version 6 (Etappe 7): Index für die Abfrage „Namen für Zuschauer“ (turnier.daten je Turnier)
            try {
                $this->pdo->exec('CREATE INDEX gpt_idx_ereignisse_art ON gpt_ereignisse (turnier_id, art, seq)');
            } catch (\PDOException $e) {
                if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                    throw $e;
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['6', 'schema']);
        }
        if ($version < 7) {
            foreach ($this->schemaV7() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                        throw $e;
                    }
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['7', 'schema']);
        }
        if ($version < 8) {
            // Etappe 10: Freigabe der Online-Anmeldung je Konto (NULL = automatisch nach 7 Tagen, 1 = frei, 0 = gesperrt)
            try {
                $this->pdo->exec('ALTER TABLE gpt_konten ADD COLUMN anmeldung_frei INTEGER NULL');
            } catch (\PDOException $e) {
                if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                    throw $e;
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['8', 'schema']);
        }
        if ($version < 9) {
            foreach ($this->schemaV9() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                        throw $e;
                    }
                }
            }
            $this->spartenUebernehmen();
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['9', 'schema']);
        }
        if ($version < 10) {
            foreach ($this->schemaV10() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                        throw $e;
                    }
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['10', 'schema']);
        }
        if ($version < 11) {
            $this->pdo->exec('CREATE TABLE IF NOT EXISTS gpt_registrierlinks (
                schluessel_hash VARCHAR(64) PRIMARY KEY, adresse_hash VARCHAR(64) NOT NULL,
                einladung_hash VARCHAR(64) NOT NULL, aufgabe_hash VARCHAR(64) NOT NULL UNIQUE, verbraucht INTEGER NOT NULL DEFAULT 0, gesendet BIGINT NOT NULL
            )');
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['11', 'schema']);
        }
        if ($version < 13) {
            // Der Upgrade findet auf MySQL unter derselben Schemasperre statt; SQLite
            // ist bereits im BEGIN IMMEDIATE. Codes und Metaversion bleiben konsistent.
            $this->persoenlichePinsMigrieren();
        }
        if ($version < 14) {
            foreach ($this->schemaV14() as $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                        throw $e;
                    }
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['14', 'schema']);
        }
        if ($version < 15) {
            // Ab 09.12.2026: gespeicherte Mail-Adresse je Zugang (Versand „an alle“), gelöscht 30 Tage nach dem letzten Turniertag
            try {
                $this->pdo->exec("ALTER TABLE gpt_codes ADD COLUMN email VARCHAR(190) NOT NULL DEFAULT ''");
            } catch (\PDOException $e) {
                if (!preg_match('/duplicate|already exists|exists/i', $e->getMessage())) {
                    throw $e;
                }
            }
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['15', 'schema']);
        }
        if ($version < 16) {
            // Ab 0.38 (16.12.2026): Prüfvermerke der Spielstärke nur noch mit Quelle, Stand, Prüftag und Wert –
            // gespeicherte Spieler-Nummern und Kennzeichen aus dem früheren Einfügen von Ranglisten entfernen
            $this->pruefvermerkeBereinigen();
            $this->pdo->prepare('UPDATE gpt_meta SET wert = ? WHERE schluessel = ?')->execute(['16', 'schema']);
        }
    }

    private function pruefvermerkeBereinigen(): void
    {
        $lesen = $this->pdo->prepare("SELECT turnier_id, event_id, daten FROM gpt_ereignisse WHERE art IN ('spieler.angelegt', 'spieler.geaendert') AND daten LIKE ?");
        $lesen->execute(['%"abgleich"%']);
        $schreiben = $this->pdo->prepare('UPDATE gpt_ereignisse SET daten = ? WHERE turnier_id = ? AND event_id = ?');
        foreach ($lesen->fetchAll(\PDO::FETCH_ASSOC) as $z) {
            $d = json_decode((string)$z['daten']);
            if (!$d instanceof \stdClass || !property_exists($d, 'abgleich')) {
                continue;
            }
            $ab = Api::abgleichBereinigen($d->abgleich);
            if ($ab === false) {
                unset($d->abgleich);
            } else {
                $d->abgleich = $ab;
            }
            $neu = json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($neu !== false && $neu !== $z['daten']) {
                $schreiben->execute([$neu, $z['turnier_id'], $z['event_id']]);
            }
        }
    }

    /**
     * Version 14: Fragebogen für Interessierte. Antworten und Kontaktwünsche getrennt, ohne Verknüpfung
     * (zufällige IDs, nur Tagesdatum, keine IP-Adresse).
     * @return list<string>
     */
    private function schemaV14(): array
    {
        $mysql = $this->treiber === 'mysql';
        $lang = $mysql ? 'MEDIUMTEXT' : 'TEXT';
        $nach = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        return [
            "CREATE TABLE gpt_umfrage_antworten (
                id VARCHAR(16) NOT NULL PRIMARY KEY,
                fassung VARCHAR(20) NOT NULL,
                tag CHAR(10) NOT NULL,
                teil VARCHAR(8) NOT NULL,
                daten $lang NOT NULL
            )$nach",
            "CREATE TABLE gpt_umfrage_kontakte (
                id VARCHAR(16) NOT NULL PRIMARY KEY,
                email VARCHAR(190) NOT NULL,
                name VARCHAR(120) NULL,
                verein VARCHAR(160) NULL,
                test INTEGER NOT NULL DEFAULT 0,
                info INTEGER NOT NULL DEFAULT 0,
                rueckfragen INTEGER NOT NULL DEFAULT 0,
                eingeladen INTEGER NOT NULL DEFAULT 0,
                schluessel_hash CHAR(64) NOT NULL,
                angefragt BIGINT NULL,
                bestaetigt BIGINT NULL,
                tag CHAR(10) NOT NULL,
                einwilligung VARCHAR(20) NOT NULL DEFAULT ''
            )$nach",
            'CREATE INDEX gpt_idx_umfrage_kontakte_schluessel ON gpt_umfrage_kontakte (schluessel_hash)',
            'CREATE INDEX gpt_idx_umfrage_kontakte_email ON gpt_umfrage_kontakte (email)',
            "CREATE TABLE gpt_umfrage_aufgaben (
                aufgabe_hash CHAR(64) NOT NULL PRIMARY KEY,
                zeit BIGINT NOT NULL
            )$nach",
        ];
    }

    /**
     * Bestehende vier- und achtstellige persönliche Codes atomar durch sechsstellige Kennungen ersetzen.
     * Die unabhängige Turnierkennung und das Ereignisprotokoll bleiben unangetastet.
     * Die einmalige Neuvergabe invalidiert persönliche/Stationssitzungen; Kontositzungen
     * bleiben gültig, damit die Leitung neue Kennungen weiterhin aushändigen kann.
     */
    private function persoenlichePinsMigrieren(): void
    {
        $mysql = $this->treiber === 'mysql';
        if ($mysql) $this->anfangen();
        try {
            $zeilen = $this->alle('SELECT turnier_id, rolle, bezug, code FROM gpt_codes ORDER BY turnier_id, rolle, bezug');
            $belegt = [];
            // Auch gesperrte Personen und schon umgestellte sechsstellige Kennungen reservieren.
            foreach ($zeilen as $z) $belegt[(string)$z['turnier_id']][(string)$z['code']] = true;
            foreach ($zeilen as $z) {
                $alt = (string)$z['code'];
                if (self::pinGueltig($alt)) continue;
                $turnier = (string)$z['turnier_id'];
                $neu = null;
                for ($i = 0; $i < 3000; $i++) {
                    $kandidat = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
                    if ($kandidat !== $turnier && self::pinGueltig($kandidat) && !isset($belegt[$turnier][$kandidat])) {
                        $neu = $kandidat;
                        break;
                    }
                }
                if ($neu === null) throw new \RuntimeException('Keine freie persönliche Kennung verfügbar.');
                $belegt[$turnier][$neu] = true;
                $this->ausfuehren(
                    'UPDATE gpt_codes SET code = ? WHERE turnier_id = ? AND rolle = ? AND bezug = ? AND code = ?',
                    [$neu, $turnier, $z['rolle'], $z['bezug'], $alt]
                );
            }
            // Alte persönliche Tokens werden mit dem einmaligen Kennungs-Wechsel ungültig.
            $this->ausfuehren(
                "DELETE FROM gpt_sitzungen WHERE turnier_id IS NOT NULL AND rolle IN ('leitung', 'helfer', 'spieler', 'station_spielfeld', 'station_pausenraum')"
            );
            $this->ausfuehren("UPDATE gpt_meta SET wert = '13' WHERE schluessel = 'schema'");
            if ($mysql) $this->festschreiben();
        } catch (\Throwable $e) {
            if ($mysql) $this->zurueckrollen();
            throw $e;
        }
    }

    public static function pinGueltig(string $pin): bool
    {
        if (preg_match('/^[0-9]{6}$/D', $pin) !== 1 || count(array_unique(str_split($pin))) === 1) return false;
    // Einfache Wiederholblöcke: 121212 und 123123 (111111 ist oben bereits ausgeschlossen).
    if (substr($pin, 0, 2) === substr($pin, 2, 2) && substr($pin, 0, 2) === substr($pin, 4, 2)) return false;
    if (substr($pin, 0, 3) === substr($pin, 3, 3)) return false;
        $auf = $ab = true;
        for ($i = 1; $i < 6; $i++) {
            $auf = $auf && (int)$pin[$i] === ((int)$pin[$i - 1] + 1) % 10;
            $ab = $ab && (int)$pin[$i] === ((int)$pin[$i - 1] + 9) % 10;
        }
        return !$auf && !$ab;
    }

    /**
     * Version 10 (Paket 0.18): Mail-Warteschlange (gedrosselt, mit Wiederholung), Posteingang je Kennung,
     * Verteiler je Sparte mit Double-Opt-In, Zähler für Ergebnis-Mails je Turnier.
     * @return list<string>
     */
    private function schemaV10(): array
    {
        $mysql = $this->treiber === 'mysql';
        $pk = $mysql ? 'BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $lang = $mysql ? 'MEDIUMTEXT' : 'TEXT';
        $nach = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        return [
            "CREATE TABLE gpt_mail_warteschlange (
                id $pk,
                an VARCHAR(190) NOT NULL,
                betreff VARCHAR(250) NOT NULL,
                text $lang NOT NULL,
                antwort VARCHAR(190) NULL,
                zusatz TEXT NULL,
                art VARCHAR(20) NOT NULL,
                turnier_id VARCHAR(16) NULL,
                sparte_id BIGINT NULL,
                angelegt BIGINT NOT NULL,
                naechster BIGINT NOT NULL,
                versuche INTEGER NOT NULL DEFAULT 0,
                fehler VARCHAR(250) NULL
            )$nach",
            'CREATE INDEX gpt_idx_warteschlange_naechster ON gpt_mail_warteschlange (naechster)',
            "CREATE TABLE gpt_nachrichten (
                id $pk,
                turnier_id VARCHAR(16) NOT NULL,
                rolle VARCHAR(10) NOT NULL,
                bezug VARCHAR(40) NOT NULL,
                art VARCHAR(20) NOT NULL,
                titel VARCHAR(160) NOT NULL,
                text $lang NOT NULL,
                von VARCHAR(120) NOT NULL,
                zeit BIGINT NOT NULL,
                gelesen BIGINT NULL
            )$nach",
            'CREATE INDEX gpt_idx_nachrichten_empfaenger ON gpt_nachrichten (turnier_id, rolle, bezug, id)',
            "CREATE TABLE gpt_verteiler (
                id VARCHAR(16) NOT NULL PRIMARY KEY,
                sparte_id BIGINT NOT NULL,
                email VARCHAR(190) NOT NULL,
                name VARCHAR(120) NOT NULL,
                schluessel_hash CHAR(64) NOT NULL,
                angelegt BIGINT NOT NULL,
                bestaetigt BIGINT NULL,
                jugend INTEGER NOT NULL DEFAULT 0,
                quelle VARCHAR(16) NULL
            )$nach",
            'CREATE UNIQUE INDEX gpt_idx_verteiler_adresse ON gpt_verteiler (sparte_id, email)',
            'CREATE INDEX gpt_idx_verteiler_schluessel ON gpt_verteiler (schluessel_hash)',
            'ALTER TABLE gpt_turniere ADD COLUMN ergebnis_mails INTEGER NOT NULL DEFAULT 0',
        ];
    }

    /**
     * Version 9 (Paket 0.17): Verein → Sparte → Mitglieder (Spartenleitung, Turnierleitung), Konto-Zugänge je
     * Turnier, Einladungen, Ausschüsse mit Nachrichten, Veranstaltungen (Platzhalter), Spielerpool je Sparte,
     * gesperrte (gelöschte) Turnierkennungen, bestätigte Sicherungsempfänger, Löschfrist je Turnier,
     * angenommene Nutzungsbedingungen je Konto.
     * @return list<string>
     */
    private function schemaV9(): array
    {
        $mysql = $this->treiber === 'mysql';
        $pk = $mysql ? 'BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $nach = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        return [
            "CREATE TABLE gpt_vereine (
                id $pk,
                name VARCHAR(160) NOT NULL,
                angelegt BIGINT NOT NULL
            )$nach",
            "CREATE TABLE gpt_sparten (
                id $pk,
                verein_id BIGINT NOT NULL,
                name VARCHAR(120) NOT NULL,
                sportart VARCHAR(40) NOT NULL,
                daten TEXT NULL,
                angelegt BIGINT NOT NULL,
                anmeldung_frei INTEGER NULL,
                avv BIGINT NULL,
                avv_konto BIGINT NULL,
                loeschung_erinnert BIGINT NULL
            )$nach",
            "CREATE TABLE gpt_mitglieder (
                sparte_id BIGINT NOT NULL,
                konto_id BIGINT NOT NULL,
                rolle VARCHAR(20) NOT NULL,
                anlegen INTEGER NOT NULL DEFAULT 0,
                angelegt BIGINT NOT NULL,
                PRIMARY KEY (sparte_id, konto_id)
            )$nach",
            'CREATE INDEX gpt_idx_mitglieder_konto ON gpt_mitglieder (konto_id)',
            "CREATE TABLE gpt_turnier_zugaenge (
                turnier_id VARCHAR(16) NOT NULL,
                konto_id BIGINT NOT NULL,
                angelegt BIGINT NOT NULL,
                PRIMARY KEY (turnier_id, konto_id)
            )$nach",
            'CREATE INDEX gpt_idx_zugaenge_konto ON gpt_turnier_zugaenge (konto_id)',
            "CREATE TABLE gpt_einladungen (
                id VARCHAR(16) NOT NULL PRIMARY KEY,
                schluessel_hash CHAR(64) NOT NULL,
                art VARCHAR(20) NOT NULL,
                sparte_id BIGINT NOT NULL,
                ziel VARCHAR(40) NULL,
                rolle VARCHAR(20) NOT NULL,
                anlegen INTEGER NOT NULL DEFAULT 0,
                email VARCHAR(190) NOT NULL,
                name VARCHAR(120) NOT NULL,
                von_konto BIGINT NOT NULL,
                angelegt BIGINT NOT NULL,
                ablauf BIGINT NOT NULL
            )$nach",
            'CREATE UNIQUE INDEX gpt_idx_einladungen_schluessel ON gpt_einladungen (schluessel_hash)',
            "CREATE TABLE gpt_ausschuesse (
                id $pk,
                sparte_id BIGINT NOT NULL,
                name VARCHAR(120) NOT NULL,
                angelegt BIGINT NOT NULL
            )$nach",
            "CREATE TABLE gpt_ausschuss_mitglieder (
                ausschuss_id BIGINT NOT NULL,
                konto_id BIGINT NOT NULL,
                gesperrt INTEGER NOT NULL DEFAULT 0,
                angelegt BIGINT NOT NULL,
                PRIMARY KEY (ausschuss_id, konto_id)
            )$nach",
            "CREATE TABLE gpt_ausschuss_nachrichten (
                id $pk,
                ausschuss_id BIGINT NOT NULL,
                konto_id BIGINT NULL,
                name VARCHAR(120) NOT NULL,
                text TEXT NOT NULL,
                zeit BIGINT NOT NULL
            )$nach",
            'CREATE INDEX gpt_idx_nachrichten_ausschuss ON gpt_ausschuss_nachrichten (ausschuss_id, id)',
            "CREATE TABLE gpt_veranstaltungen (
                id $pk,
                sparte_id BIGINT NOT NULL,
                name VARCHAR(160) NOT NULL,
                datum VARCHAR(10) NULL,
                ausschuss_id BIGINT NULL,
                angelegt BIGINT NOT NULL
            )$nach",
            "CREATE TABLE gpt_spieler_pool (
                sparte_id BIGINT NOT NULL,
                id VARCHAR(40) NOT NULL,
                daten TEXT NOT NULL,
                geaendert BIGINT NOT NULL,
                PRIMARY KEY (sparte_id, id)
            )$nach",
            "CREATE TABLE gpt_kennungen_gesperrt (
                id VARCHAR(16) NOT NULL PRIMARY KEY,
                bis BIGINT NOT NULL
            )$nach",
            "CREATE TABLE gpt_sicherung_empfaenger (
                turnier_id VARCHAR(16) NOT NULL,
                email VARCHAR(190) NOT NULL,
                schluessel_hash CHAR(64) NOT NULL,
                angelegt BIGINT NOT NULL,
                bestaetigt BIGINT NULL,
                name VARCHAR(160) NULL,
                PRIMARY KEY (turnier_id, email)
            )$nach",
            'ALTER TABLE gpt_turniere ADD COLUMN sparte_id BIGINT NULL',
            'ALTER TABLE gpt_turniere ADD COLUMN loeschen_nach INTEGER NOT NULL DEFAULT 12',
            'ALTER TABLE gpt_turniere ADD COLUMN loeschung_erinnert BIGINT NULL',
            'CREATE INDEX gpt_idx_turniere_sparte ON gpt_turniere (sparte_id)',
            'ALTER TABLE gpt_konten ADD COLUMN bedingungen VARCHAR(20) NULL',
            // Konto, für das eine Leitungskennung beim Anlegen erzeugt wurde (wird beim Entfernen gesperrt)
            'ALTER TABLE gpt_codes ADD COLUMN konto_id BIGINT NULL',
            // Turnierkennungen ohne Groß/klein (ab 0.17 in Großbuchstaben gespeichert; ältere waren Ziffern bzw. a–z)
            'UPDATE gpt_turniere SET id = UPPER(id)',
            'UPDATE gpt_ereignisse SET turnier_id = UPPER(turnier_id)',
            'UPDATE gpt_codes SET turnier_id = UPPER(turnier_id)',
            'UPDATE gpt_sitzungen SET turnier_id = UPPER(turnier_id) WHERE turnier_id IS NOT NULL',
            'UPDATE gpt_anmeldungen SET turnier_id = UPPER(turnier_id)',
        ];
    }

    /**
     * Bestehende Konten (bis 0.16) werden je zu Verein + Sparte „Tischtennis“ mit ihnen als Spartenleitung;
     * ihre Turniere, ihr Spielerpool und ihre Einstellungen (Klassen, Kasse) gehen an die Sparte.
     * Die Nutzungsbedingungen bestätigen sie beim nächsten Anmelden.
     */
    private function spartenUebernehmen(): void
    {
        try {
            $this->pdo->query('SELECT COUNT(*) FROM gpt_pool')->fetchColumn();
            $altPool = true;
        } catch (\PDOException) {
            $altPool = false; // keine alte Pool-Tabelle (neue Installation oder schon übernommen)
        }
        $konten = $this->alle('SELECT * FROM gpt_konten WHERE id NOT IN (SELECT konto_id FROM gpt_mitglieder)');
        foreach ($konten as $k) {
            $jetzt = (int)($k['angelegt'] ?? time());
            $this->ausfuehren('INSERT INTO gpt_vereine (name, angelegt) VALUES (?, ?)', [mb_substr((string)$k['name'], 0, 160), $jetzt]);
            $verein = (int)$this->pdo->lastInsertId();
            $this->ausfuehren(
                'INSERT INTO gpt_sparten (verein_id, name, sportart, daten, angelegt, anmeldung_frei) VALUES (?, ?, ?, ?, ?, ?)',
                [$verein, 'Tischtennis', 'tischtennis', $k['daten'] ?? null, $jetzt, $k['anmeldung_frei'] ?? null]
            );
            $sparte = (int)$this->pdo->lastInsertId();
            $this->ausfuehren(
                'INSERT INTO gpt_mitglieder (sparte_id, konto_id, rolle, anlegen, angelegt) VALUES (?, ?, ?, 1, ?)',
                [$sparte, (int)$k['id'], 'spartenleitung', $jetzt]
            );
            $this->ausfuehren('UPDATE gpt_turniere SET sparte_id = ? WHERE konto_id = ?', [$sparte, (int)$k['id']]);
            if ($altPool) {
                $this->ausfuehren(
                    'INSERT INTO gpt_spieler_pool (sparte_id, id, daten, geaendert) SELECT ?, id, daten, geaendert FROM gpt_pool WHERE konto_id = ?',
                    [$sparte, (int)$k['id']]
                );
            }
        }
        // Alte Tabelle erst entfernen, wenn alles übernommen ist (Zahl der Einträge gleich)
        if ($altPool) {
            $alt = (int)$this->pdo->query('SELECT COUNT(*) FROM gpt_pool')->fetchColumn();
            $neu = (int)$this->pdo->query('SELECT COUNT(*) FROM gpt_spieler_pool')->fetchColumn();
            if ($neu >= $alt) {
                $this->pdo->exec('DROP TABLE gpt_pool');
            }
        }
    }

    /**
     * Version 7 (Etappe 9): Aufgaben für Helferkennungen (Sprecher, Kasse, Oberschiedsrichter),
     * Online-Anmeldung mit Warteliste (Einstellungen je Turnier, Tabelle anmeldungen).
     * @return list<string>
     */
    private function schemaV7(): array
    {
        $mysql = $this->treiber === 'mysql';
        $nach = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        return [
            'ALTER TABLE gpt_codes ADD COLUMN aufgaben VARCHAR(80) NULL',
            'ALTER TABLE gpt_ereignisse ADD COLUMN autor_aufgaben VARCHAR(80) NULL',
            'ALTER TABLE gpt_turniere ADD COLUMN anmeldung TEXT NULL',
            "CREATE TABLE gpt_anmeldungen (
                turnier_id VARCHAR(16) NOT NULL,
                id VARCHAR(16) NOT NULL,
                email VARCHAR(190) NOT NULL,
                daten TEXT NOT NULL,
                schluessel_hash CHAR(64) NOT NULL,
                angelegt BIGINT NOT NULL,
                bestaetigt BIGINT NULL,
                spieler VARCHAR(16) NULL,
                PRIMARY KEY (turnier_id, id)
            )$nach",
            'CREATE INDEX gpt_idx_anmeldungen_schluessel ON gpt_anmeldungen (schluessel_hash)',
        ];
    }

    /**
     * Version 5 (Paket 4b): 8-stellige Kennungen, Leitungskennungen je Person (Tabelle codes, Rolle „leitung“),
     * Helfer-Recht an Spielerkennungen, Einstellungen je Konto (Leistungsklassen).
     * Alte 6-stellige Codes und Anmeldungen damit werden gelöscht (Testphase); die App erzeugt neue.
     * @return list<string>
     */
    private function schemaV5(): array
    {
        return [
            'ALTER TABLE gpt_codes ADD COLUMN helfer INTEGER NOT NULL DEFAULT 0',
            'ALTER TABLE gpt_sitzungen ADD COLUMN helfer INTEGER NOT NULL DEFAULT 0',
            'ALTER TABLE gpt_ereignisse ADD COLUMN autor_helfer INTEGER NOT NULL DEFAULT 0',
            'ALTER TABLE gpt_konten ADD COLUMN daten TEXT NULL',
            'DELETE FROM gpt_codes',
            'DELETE FROM gpt_sitzungen WHERE konto_id IS NULL',
            $this->treiber === 'sqlite' ? 'DROP INDEX IF EXISTS gpt_idx_codes_code' : 'DROP INDEX gpt_idx_codes_code ON gpt_codes',
            'CREATE UNIQUE INDEX gpt_idx_codes_code ON gpt_codes (turnier_id, code)',
            'UPDATE gpt_turniere SET leitung_code = NULL',
        ];
    }

    /**
     * Version 4 (Etappe 4): Turnier liegt auf einer Android-Zentrale (gesperrt für Einträge online).
     * @return list<string>
     */
    private function schemaV4(): array
    {
        return [
            'ALTER TABLE gpt_turniere ADD COLUMN zentrale VARCHAR(160) NULL',
            'ALTER TABLE gpt_turniere ADD COLUMN zentrale_id VARCHAR(40) NULL',
            'ALTER TABLE gpt_turniere ADD COLUMN zentrale_seit BIGINT NULL',
        ];
    }

    /** @return list<string> */
    private function schemaV1(): array
    {
        $mysql = $this->treiber === 'mysql';
        $pk = $mysql ? 'BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $langtext = $mysql ? 'MEDIUMTEXT' : 'TEXT';
        $nach = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';

        $index = $mysql ? 'CREATE INDEX' : 'CREATE INDEX IF NOT EXISTS';

        return [
            "CREATE TABLE IF NOT EXISTS gpt_meta (
                schluessel VARCHAR(64) NOT NULL PRIMARY KEY,
                wert VARCHAR(255) NOT NULL
            )$nach",
            "CREATE TABLE IF NOT EXISTS gpt_konten (
                id $pk,
                name VARCHAR(120) NOT NULL,
                email VARCHAR(190) NOT NULL UNIQUE,
                passwort_hash VARCHAR(255) NOT NULL,
                rolle VARCHAR(20) NOT NULL,
                gesperrt INTEGER NOT NULL DEFAULT 0,
                angelegt BIGINT NOT NULL,
                letzte_anmeldung BIGINT NULL
            )$nach",
            "CREATE TABLE IF NOT EXISTS gpt_turniere (
                id VARCHAR(16) NOT NULL PRIMARY KEY,
                konto_id BIGINT NOT NULL,
                name VARCHAR(160) NOT NULL,
                datum VARCHAR(10) NULL,
                leitung_hash VARCHAR(255) NOT NULL,
                angelegt BIGINT NOT NULL
            )$nach",
            "CREATE TABLE IF NOT EXISTS gpt_sitzungen (
                token_hash CHAR(64) NOT NULL PRIMARY KEY,
                konto_id BIGINT NULL,
                turnier_id VARCHAR(16) NULL,
                rolle VARCHAR(20) NOT NULL,
                name VARCHAR(120) NOT NULL,
                ablauf BIGINT NOT NULL
            )$nach",
            "CREATE TABLE IF NOT EXISTS gpt_ereignisse (
                seq $pk,
                turnier_id VARCHAR(16) NOT NULL,
                event_id VARCHAR(64) NOT NULL,
                art VARCHAR(64) NOT NULL,
                daten $langtext NOT NULL,
                zeit VARCHAR(40) NOT NULL,
                geraet VARCHAR(64) NOT NULL,
                autor_rolle VARCHAR(20) NOT NULL,
                autor_name VARCHAR(120) NOT NULL,
                empfangen BIGINT NOT NULL,
                UNIQUE (turnier_id, event_id)
            )$nach",
            "$index gpt_idx_ereignisse_turnier ON gpt_ereignisse (turnier_id, seq)",
            "CREATE TABLE IF NOT EXISTS gpt_versuche (
                id $pk,
                schluessel VARCHAR(190) NOT NULL,
                zeit BIGINT NOT NULL
            )$nach",
            "$index gpt_idx_versuche ON gpt_versuche (schluessel, zeit)",
        ];
    }

    /**
     * Version 2 (Etappe 2b): Selbst-Registrierung, Passwort zurücksetzen, Leitungscode,
     * Sicherung per Mail, Löschung inaktiver Konten.
     * @return list<string>
     */
    private function schemaV2(): array
    {
        $mysql = $this->treiber === 'mysql';
        $nach = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        return [
            'ALTER TABLE gpt_konten ADD COLUMN aktiv BIGINT NULL',
            'ALTER TABLE gpt_konten ADD COLUMN erinnert BIGINT NULL',
            'UPDATE gpt_konten SET aktiv = COALESCE(letzte_anmeldung, angelegt)',
            'ALTER TABLE gpt_turniere ADD COLUMN leitung_code VARCHAR(12) NULL',
            'ALTER TABLE gpt_turniere ADD COLUMN sicherung_an VARCHAR(600) NULL',
            'ALTER TABLE gpt_turniere ADD COLUMN sicherung_takt INTEGER NOT NULL DEFAULT 30',
            'ALTER TABLE gpt_turniere ADD COLUMN sicherung_letzte BIGINT NULL',
            'ALTER TABLE gpt_turniere ADD COLUMN sicherung_seq BIGINT NOT NULL DEFAULT 0',
            'CREATE INDEX gpt_idx_turniere_konto ON gpt_turniere (konto_id)',
            "CREATE TABLE gpt_rueckstellungen (
                schluessel_hash CHAR(64) NOT NULL PRIMARY KEY,
                konto_id BIGINT NOT NULL,
                ablauf BIGINT NOT NULL
            )$nach",
        ];
    }

    /**
     * Version 3 (Etappe 3): Spieler- und Helfer-Codes, Spielerpool je Konto,
     * lesbare Übersicht für die Sicherungsmail.
     * @return list<string>
     */
    private function schemaV3(): array
    {
        $mysql = $this->treiber === 'mysql';
        $langtext = $mysql ? 'MEDIUMTEXT' : 'TEXT';
        $nach = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        return [
            'ALTER TABLE gpt_sitzungen ADD COLUMN bezug VARCHAR(64) NULL',
            'ALTER TABLE gpt_ereignisse ADD COLUMN autor_bezug VARCHAR(64) NULL',
            "ALTER TABLE gpt_turniere ADD COLUMN uebersicht $langtext NULL",
            'ALTER TABLE gpt_turniere ADD COLUMN uebersicht_zeit BIGINT NULL',
            "CREATE TABLE gpt_codes (
                turnier_id VARCHAR(16) NOT NULL,
                rolle VARCHAR(20) NOT NULL,
                bezug VARCHAR(64) NOT NULL,
                name VARCHAR(160) NOT NULL,
                code VARCHAR(12) NOT NULL,
                gesperrt INTEGER NOT NULL DEFAULT 0,
                angelegt BIGINT NOT NULL,
                PRIMARY KEY (turnier_id, rolle, bezug)
            )$nach",
            'CREATE UNIQUE INDEX gpt_idx_codes_code ON gpt_codes (turnier_id, code)',
            "CREATE TABLE gpt_pool (
                konto_id BIGINT NOT NULL,
                id VARCHAR(40) NOT NULL,
                daten TEXT NOT NULL,
                geaendert BIGINT NOT NULL,
                PRIMARY KEY (konto_id, id)
            )$nach",
        ];
    }

    /** @param list<mixed> $params */
    public function eine(string $sql, array $params = []): ?array
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        $zeile = $st->fetch();
        return $zeile === false ? null : $zeile;
    }

    /** @param list<mixed> $params */
    public function alle(string $sql, array $params = []): array
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        return $st->fetchAll();
    }

    /** @param list<mixed> $params */
    public function ausfuehren(string $sql, array $params = []): int
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        return $st->rowCount();
    }

    public static function istEindeutigkeitsFehler(\PDOException $e): bool
    {
        $code = (string)$e->getCode();
        // MySQL: 23000 / 1062, SQLite: 23000 bzw. "UNIQUE constraint failed"
        return $code === '23000' || str_contains($e->getMessage(), 'UNIQUE') || str_contains($e->getMessage(), 'Duplicate');
    }
}
