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

/** Legt einmal den Administrator an (frischer Server je Testlauf). */
export default async function einrichten(config: FullConfig) {
  const basis = config.projects[0]!.use.baseURL!;
  const info = await (await fetch(`${basis}api/index.php?r=info`)).json();
  if (!info.eingerichtet) {
    const r = await fetch(`${basis}api/index.php?r=setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'e2e-einrichtung-123', name: 'Sascha Admin', ...ADMIN }),
    });
    if (!r.ok) throw new Error('Einrichtung fehlgeschlagen: ' + (await r.text()));
  }
}
