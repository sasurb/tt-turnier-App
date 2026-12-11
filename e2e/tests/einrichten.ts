import type { FullConfig } from '@playwright/test';
import { execFileSync } from 'node:child_process';

export const ADMIN = { email: 'admin@example.org', passwort: 'admin-passwort-1' };

/** Nur E2E: Unabhängige Fälle teilen keinen kumulierten IP-Zähler; die produktive 30er-Bremse bleibt unverändert. */
export function anmeldeIpZaehlerZuruecksetzen() {
  const ziel = process.env.ZIEL ?? '/tmp/tt-e2e';
  execFileSync('php', [
    '-r',
    '$db = new PDO("sqlite:" . $argv[1]); $db->exec("DELETE FROM gpt_versuche WHERE schluessel LIKE \'anmeldung|%\'");',
    `${ziel}/daten.sqlite`,
  ], { stdio: 'pipe' });
}

export default async function einrichten(_config: FullConfig) {
  const ziel = process.env.ZIEL ?? '/tmp/tt-e2e';
  execFileSync('php', [
    `${ziel}/public/index.php`, 'konto-anlegen',
    ADMIN.email, ADMIN.passwort, 'E2E Administrator',
  ], { stdio: 'pipe' });
}
