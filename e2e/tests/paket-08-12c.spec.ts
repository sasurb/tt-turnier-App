import { test, expect, type Page } from '@playwright/test';
import { spielerAnlegen, turnierAnlegen, konkurrenzAnlegen } from './helfer';
import { anmeldeIpZaehlerZuruecksetzen } from './einrichten';

async function dreiSpieler(page: Page) {
  await spielerAnlegen(page, { vorname: 'Mia', nachname: 'Doppel', geschlecht: 'w', geburtsjahr: 2013, ttr: 1400, verein: 'TTC Test' });
  await spielerAnlegen(page, { vorname: 'Mara', nachname: 'Doppel', geschlecht: 'w', geburtsjahr: 2013, ttr: 1410, verein: 'TTC Test' });
  await spielerAnlegen(page, { vorname: 'Mila', nachname: 'Einzel', geschlecht: 'w', geburtsjahr: 2013, ttr: 1420, verein: 'TTC Test' });
}

test('Konkurrenz-Karten, Doppel über die Karte, Mannschaft mit Auswahl je Spieler, Jugend frei', async ({ page }, info) => {
  anmeldeIpZaehlerZuruecksetzen();
  const geraet = info.project.name;
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dreiSpieler(page);
  await turnierAnlegen(page, 'Karten und Doppel');
  await konkurrenzAnlegen(page, 'Damen Doppel', 'doppel');
  await expect(page.getByTestId('k-neu-mannschaft')).toBeVisible();
  await page.getByTestId('turnier-konkurrenz-0').getByRole('button', { name: 'Eintrag anlegen' }).click();
  await page.getByTestId('karte-paar-spieler1').selectOption({ label: 'Doppel, Mia' });
  await page.getByTestId('karte-paar-spieler2').selectOption({ label: 'Doppel, Mara' });
  await page.getByTestId('karte-paar-senden').click();
  await expect(page.getByTestId('k-spieler-0')).toContainText('Doppel, Mia / Doppel, Mara');
  await page.getByTestId('k-spieler-0').getByRole('button', { name: 'Mehr' }).click();
  await expect(page.getByTestId('spieler-ttr')).toHaveCount(0);
  await expect(page.getByTestId('spieler-verein')).toHaveCount(0);
  await page.getByTestId('spieler-nachname').fill('Doppel umbenannt');
  await page.getByTestId('spieler-form').getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByTestId('k-spieler-0')).toContainText('Doppel umbenannt');
  await page.getByTestId('k-spieler-0').getByRole('button', { name: 'Mehr' }).click();
  await page.getByRole('button', { name: 'Eintrag entfernen', exact: true }).click();
  await expect(page.getByTestId('k-spieler-0')).toHaveCount(0);
  await page.getByTestId('k-neu-mannschaft').click();
  await page.getByTestId('meldung-paar-spieler1').selectOption({ label: 'Doppel, Mia' });
  await page.getByTestId('meldung-paar-spieler2').selectOption({ label: 'Doppel, Mara' });
  await page.getByTestId('meldung-paar-senden').click();
  await expect(page.getByTestId('k-spieler-0')).toContainText('Doppel, Mia / Doppel, Mara');
  await page.screenshot({ path: `e2e/bilder/${geraet}/0812c-doppel.png`, fullPage: true });

  await page.getByTestId('leitstand').click();
  await page.getByTestId('leitstand-einstellungen').click();
  await page.getByTestId('leitstand-umfragen-erlaubt').check();
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await page.getByTestId('leitstand-umfragen').click();
  await page.getByRole('button', { name: 'Neue Umfrage', exact: true }).click();
  await page.getByTestId('umfrage-frage').fill('Doppel gut?');
  await page.getByTestId('umfrage-option-0').fill('Ja');
  await page.getByTestId('umfrage-option-1').fill('Nein');
  await page.getByRole('button', { name: 'Umfrage starten', exact: true }).click();
  await expect(page.getByTestId('umfrage-karte')).toContainText('Doppel gut?');

  await page.getByTestId('ansicht-zuschauer').click();
  await expect(page.getByTestId('zuschauer-umfrage')).toContainText('Doppel gut?');
  await page.getByTestId('umfrage-option-waehlen-0').click();
  await expect(page.getByTestId('umfrage-ergebnis-0')).toContainText('1');
  await page.reload();
  await expect(page.getByTestId('umfrage-ergebnis-0')).toContainText('1');
  await expect(page.getByTestId('umfrage-option-waehlen-0')).toHaveCount(0);

  await page.getByTestId('ansicht-konto').click();
  await page.getByRole('button', { name: 'Konto erstellen', exact: true }).click();
  await page.getByTestId('konto-email').fill(`karte-${Date.now()}@example.org`);
  await page.getByTestId('konto-passwort').fill('karte-passwort-1');
  await page.getByTestId('konto-name').fill('Kartenkonto');
  await page.getByTestId('konto-anlegen').click();
  await expect(page.getByTestId('konto-angemeldet')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('ansicht-turnier').click();
  await page.getByTestId('turnier-einstellungen').click();
  await page.getByRole('button', { name: 'Anmeldelink öffnen' }).first().click();
  const a = page.context().pages().at(-1)!;
  await expect(a.getByRole('heading', { name: 'Damen Doppel', exact: true })).toBeVisible();
  await a.getByTestId('anmelden-konkurrenz').first().selectOption({ label: 'Damen Doppel' });
  await a.getByTestId('anmelden-vorname').fill('Mia');
  await a.getByTestId('anmelden-nachname').fill('Doppel');
  await a.getByTestId('anmelden-geschlecht').selectOption('w');
  await a.getByTestId('anmelden-geburtsjahr').fill('2013');
  await a.getByTestId('anmelden-partner-vorname').fill('Mara');
  await a.getByTestId('anmelden-partner-nachname').fill('Doppel');
  await a.getByTestId('anmelden-absenden').click();
  await expect(a.getByTestId('meldung-gesendet')).toBeVisible();
});

test('Gespeicherte Sortierung, JSON mit Paaren und CSV-Erweiterung bleiben nach Reload erhalten', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await dreiSpieler(page);
  await turnierAnlegen(page, 'Sortierung und Import');
  await konkurrenzAnlegen(page, 'Damen Einzel', 'einzel');
  await page.getByTestId('k-sortierung').selectOption('ttr_ab');
  await expect(page.getByTestId('k-spieler-0')).toContainText('Einzel, Mila');
  await page.reload();
  await page.getByTestId('turnier-konkurrenz-0').click();
  await expect(page.getByTestId('k-sortierung')).toHaveValue('ttr_ab');
  await expect(page.getByTestId('k-spieler-0')).toContainText('Einzel, Mila');

  await page.getByTestId('turnier-export-import').click();
  const json = await page.evaluate(() => {
    const roh = localStorage.getItem('ttgpt:turnier:1');
    if (!roh) throw new Error('Kein Turnier im Speicher');
    return JSON.parse(roh);
  });
  expect(json.spieler.length).toBeGreaterThanOrEqual(3);

  await page.getByTestId('turnier-loeschen').click();
  await page.getByTestId('dialog-bestaetigen').getByRole('button', { name: 'Löschen', exact: true }).click();
  await page.getByTestId('turnier-neu').click();
  await page.getByTestId('turnier-import-toggle').click();
  await page.getByTestId('turnier-import').fill(JSON.stringify(json));
  await page.getByTestId('turnier-importieren').click();
  await expect(page.getByTestId('turnier-import-fehler')).toHaveCount(0);
  await page.getByTestId('turnier-konkurrenz-0').click();
  await expect(page.getByTestId('k-spieler-0')).toContainText('Einzel, Mila');

  await page.getByTestId('k-import-toggle').click();
  await page.getByTestId('k-import').fill('Doppel, Mia;w;2013;TTC Test;1400\nDoppel, Mara;w;2013;TTC Test;1410');
  await page.getByTestId('k-import-modus').selectOption('erweitern');
  await page.getByTestId('k-import-anwenden').click();
  await expect(page.getByTestId('import-warnung')).toContainText('Bereits vorhanden');
});

test('Ungültige Konkurrenz und Import bleiben verständlich abgefangen', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await turnierAnlegen(page, 'Fehlerfälle');
  await page.getByTestId('turnier-konkurrenz-neu').click();
  await page.getByTestId('konkurrenz-name').fill('Doppel falsch');
  await page.getByTestId('konkurrenz-art').selectOption('mannschaft');
  await page.getByTestId('konkurrenz-mannschaft-groesse').fill('1');
  await page.getByTestId('konkurrenz-anlegen').click();
  await expect(page.getByTestId('konkurrenz-fehler')).toContainText('Mindestens zwei');
  await page.getByTestId('konkurrenz-art').selectOption('doppel');
  await page.getByTestId('konkurrenz-anlegen').click();
  await expect(page.getByTestId('k-neu-mannschaft')).toBeVisible();
  await page.getByTestId('k-neu-mannschaft').click();
  await page.getByTestId('meldung-paar-spieler1').selectOption({ index: 1 });
  await page.getByTestId('meldung-paar-spieler2').selectOption({ index: 1 });
  await page.getByTestId('meldung-paar-senden').click();
  await expect(page.getByTestId('meldung-duplikat')).toContainText('zweimal');

  await page.getByTestId('turnier-export-import').click();
  await page.getByTestId('turnier-loeschen').click();
  await page.getByTestId('dialog-bestaetigen').getByRole('button', { name: 'Löschen', exact: true }).click();
  await page.getByTestId('turnier-neu').click();
  await page.getByTestId('turnier-import-toggle').click();
  await page.getByTestId('turnier-import').fill('{"name":"kaputt"');
  await page.getByTestId('turnier-importieren').click();
  await expect(page.getByTestId('turnier-import-fehler')).toBeVisible();
});
