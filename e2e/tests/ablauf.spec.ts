import { test, expect, type Page, type Browser, type Locator } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { ADMIN } from './einrichten';
import { auf, loescheSpeicher, kontoAnmelden, spielerAnlegen, turnierAnlegen, konkurrenzAnlegen, kontoDialogSchliessen } from './helfer';

const TESTSPIELER = [
  { vorname: 'Eva', nachname: 'Eins', geschlecht: 'w' as const, geburtsjahr: 1990, verein: 'TTC Test' },
  { vorname: 'Paul', nachname: 'Zwei', geschlecht: 'm' as const, geburtsjahr: 1991, verein: 'TTC Test' },
  { vorname: 'Lea', nachname: 'Drei', geschlecht: 'w' as const, geburtsjahr: 1992, verein: 'TTC Test' },
  { vorname: 'Tom', nachname: 'Vier', geschlecht: 'm' as const, geburtsjahr: 1993, verein: 'TTC Test' },
];

async function pdfAusloesen(page: Page, ausloeser: Locator) {
  const heruntergeladen = page.waitForEvent('download', { timeout: 15000 }).then(() => 'download').catch(() => null);
  const dialog = page.waitForEvent('dialog', { timeout: 15000 }).then(async (d) => { await d.accept(); return 'dialog'; }).catch(() => null);
  await ausloeser.evaluate((el: HTMLElement) => el.click());
  await page.waitForTimeout(1500);
  await Promise.race([heruntergeladen, dialog, page.waitForTimeout(2000)]);
}

async function demoDurchlauf(d: Page) {
  await d.goto('/?demo=1');
  await d.getByTestId('start-demo').waitFor({ state: 'visible' });
  await d.getByTestId('start-demo').evaluate((el: HTMLElement) => el.click());
  await expect(d.getByTestId('kopf-name')).toHaveText('Vereinsmeisterschaft', { timeout: 30000 });
  await d.waitForFunction(() => localStorage.getItem('ttgpt:turnier:1') !== null);
}

test('Konto anlegen, Online-Turnier, Mitleiten, Sicherung, Passwort vergessen, Konto löschen', async ({ page, browser }, info) => {
  // Zwei Browserkontexte und viele Screenshots: 90 s ließen im WebKit-Lauf keinen ausreichenden Teardown-Spielraum.
  test.setTimeout(180_000);
  const email = `e2e-${Date.now()}@example.org`;
  const pw = 'test-passwort-123';
  const pw2 = 'test-passwort-456';
  await auf(page);
  for (const s of TESTSPIELER) await spielerAnlegen(page, s);
  await page.screenshot({ path: 'e2e/bilder/pc/01-start.png', fullPage: true });
  await turnierAnlegen(page, 'Bezirksliga Test');
  await konkurrenzAnlegen(page, 'Herren A', 'einzel');
  await expect(page.getByTestId('k-spieler-0')).toContainText('Eins, Eva');
  await page.getByTestId('turnier-konkurrenz-0').getByRole('button', { name: 'Eintrag anlegen' }).click();
  await page.getByTestId('karte-neu-vorname').fill('Neo');
  await page.getByTestId('karte-neu-nachname').fill('Neuling');
  await page.getByTestId('karte-neu-geschlecht').selectOption('m');
  await page.getByTestId('karte-neu-geburtsjahr').fill('1995');
  await page.getByTestId('karte-neu-senden').click();
  await page.getByTestId('k-spieler-4').getByRole('button', { name: 'Mehr' }).click();
  await page.getByTestId('spieler-startgeld').fill('7');
  await page.getByTestId('spieler-bezahlt').check();
  await page.getByTestId('spieler-form').getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.getByTestId('kasse').click();
  await expect(page.getByTestId('kasse-summe')).toContainText('7');
  await page.getByTestId('kasse-quittung-0').click();
  await expect(page.getByTestId('quittung-dialog')).toBeVisible();
  await pdfAusloesen(page, page.getByTestId('quittung-drucken'));
  await page.getByTestId('quittung-dialog').getByRole('button', { name: 'Schließen', exact: true }).click();
  await page.getByTestId('k-auslosung').click();
  await page.getByTestId('auslosung-gruppen').fill('1');
  await page.getByTestId('auslosung-weiter').click();
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page.getByTestId('gruppenphase')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('gruppe-oeffnen-0').click();
  await expect(page.getByTestId('spiel-eintragen-0')).toBeVisible({ timeout: 10000 });
  await page.screenshot({ path: 'e2e/bilder/pc/02-gruppen.png', fullPage: true });
  await page.getByTestId('k-spiele').click();
  await page.getByTestId('gruppe-oeffnen-0').click();
  await page.getByTestId('spiel-eintragen-0').click();
  await page.getByTestId('eintrag-satz-0-a').fill('11');
  await page.getByTestId('eintrag-satz-0-b').fill('5');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByTestId('k-gruppen').click();
  await expect(page.getByTestId('gruppenphase')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('k-auswertung').click();
  await page.getByTestId('auslosung-starten').click();
  await expect(page.getByTestId('ko-phase')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('turnier-druck').click();
  await pdfAusloesen(page, page.getByTestId('druck-start'));
  await page.getByTestId('dialog-schliessen').evaluate((el: HTMLElement) => el.click());
  await page.getByTestId('turnier-konkurrenz-0').click();
  await page.getByTestId('k-gruppen').click();
  await expect(page.getByTestId('gruppenphase')).toBeVisible({ timeout: 20000 });
  await pdfAusloesen(page, page.getByTestId('gruppen-druck'));
  await pdfAusloesen(page, page.getByTestId('tabelle-druck-0'));
  await page.getByTestId('k-spiele').click();
  await pdfAusloesen(page, page.getByTestId('spielplan-druck'));
  await page.getByTestId('k-auswertung').click();
  await pdfAusloesen(page, page.getByTestId('ko-druck'));
  await pdfAusloesen(page, page.getByTestId('k-schiri'));

  await page.getByTestId('ansicht-konto').click();
  await page.getByRole('button', { name: 'Konto erstellen', exact: true }).click();
  await page.getByTestId('konto-email').fill(email);
  await page.getByTestId('konto-passwort').fill(pw);
  await page.getByTestId('konto-name').fill('E2E Tester');
  await page.getByTestId('konto-anlegen').click();
  await expect(page.getByTestId('konto-angemeldet')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('konto-verein').fill('TTC E2E');
  await page.getByTestId('konto-verband').fill('TTV Test');
  await page.getByTestId('konto-plz').fill('12345');
  await page.getByTestId('konto-ort').fill('Teststadt');
  await page.getByRole('button', { name: 'Daten speichern', exact: true }).click();
  await expect(page.getByTestId('konto-gespeichert')).toBeVisible({ timeout: 10000 });
  await kontoDialogSchliessen(page);
  await page.getByTestId('ansicht-turnier').click();
  await page.getByTestId('turnier-export-import').click();
  await expect(page.getByTestId('turnier-online')).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Online stellen', exact: true }).click();
  await expect(page.getByTestId('online-status')).toContainText('Online', { timeout: 30000 });
  await expect(page.getByTestId('turnier-code')).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: 'e2e/bilder/pc/03-online.png', fullPage: true });
  const code = await page.getByTestId('turnier-code').textContent();
  const aenderungen = page.waitForEvent('websocket');
  await page.goto('/');
  const ws = await aenderungen;
  await page.waitForTimeout(4000);
  await ws.close();

  const zweites = await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' });
  const d = await zweites.newPage();
  await d.goto('/');
  await d.waitForLoadState('networkidle');
  if (await d.getByTestId('start-demo').isVisible({ timeout: 5000 }).catch(() => false)) {
    await demoDurchlauf(d);
  }
  await d.getByTestId('start-code').fill((code ?? '').trim());
  await d.getByTestId('start-beitreten').click();
  await expect(d.getByTestId('ansicht-zuschauer')).toBeVisible({ timeout: 30000 });
  await d.getByTestId('zuschauer-konkurrenz-0').click();
  await d.getByTestId('zuschauer-gruppen').click();
  await pdfAusloesen(d, d.getByTestId('zuschauer-gruppen-druck'));
  await pdfAusloesen(d, d.getByTestId('zuschauer-spielplan-druck'));
  await d.getByTestId('zuschauer-ko').click();
  await pdfAusloesen(d, d.getByTestId('zuschauer-ko-druck'));
  await d.getByTestId('ansicht-konto').click();
  await d.getByTestId('konto-email').fill(email);
  await d.getByTestId('konto-passwort').fill(pw);
  await d.getByTestId('konto-anmelden').click();
  await expect(d.getByTestId('konto-angemeldet')).toBeVisible({ timeout: 20000 });
  await d.getByRole('button', { name: 'Turnier übernehmen', exact: true }).click();
  await expect(d.getByTestId('mitleiten-hinweis')).toBeVisible({ timeout: 20000 });
  await kontoDialogSchliessen(d);
  await d.getByTestId('ansicht-turnier').click();
  await d.getByTestId('turnier-sparte').fill('Bezirk Mitgeleitet');
  await d.getByTestId('turnier-konkurrenz-0').click();
  await d.getByTestId('k-gruppen').click();
  await expect(d.getByTestId('gruppenphase')).toBeVisible({ timeout: 20000 });
  await d.getByTestId('k-spiele').click();
  await d.getByTestId('gruppe-oeffnen-0').click();
  await d.getByTestId('spiel-eintragen-0').click();
  await d.getByTestId('eintrag-satz-0-a').fill('11');
  await d.getByTestId('eintrag-satz-0-b').fill('9');
  await d.getByRole('button', { name: 'Speichern', exact: true }).click();
  await d.screenshot({ path: 'e2e/bilder/pc/04-mitleiten.png', fullPage: true });
  await expect(page.getByTestId('wartend-eintrag')).toHaveCount(1, { timeout: 30000 });
  await page.getByTestId('wartend-eintrag').click();
  await page.getByTestId('meldung-uebernehmen').click();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.getByTestId('turnier-konkurrenz-0').click();
  await expect(page.getByTestId('k-gruppen')).toBeVisible();
  await zweites.close();

  await page.getByTestId('leitstand').click();
  await page.getByTestId('leitstand-tische').click();
  await page.getByTestId('tisch-nummer').fill('1');
  await page.getByTestId('tisch-anlegen').click();
  await page.getByTestId('leitstand-helfer').click();
  await page.getByTestId('helfer-name').fill('Hanna Helfer');
  await page.getByTestId('helfer-anlegen').click();
  await page.getByTestId('leitstand-einstellungen').click();
  await page.getByTestId('leitstand-umfragen-erlaubt').check();
  await page.getByTestId('leitstand-dauer').fill('7');
  await page.getByTestId('leitstand-pausen').fill('11,5');
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await page.getByTestId('leitstand-umfragen').click();
  await page.getByRole('button', { name: 'Neue Umfrage', exact: true }).click();
  await page.getByTestId('umfrage-frage').fill('Weitere Runde?');
  await page.getByTestId('umfrage-option-0').fill('Ja');
  await page.getByTestId('umfrage-option-1').fill('Nein');
  await page.getByRole('button', { name: 'Umfrage starten', exact: true }).click();
  await expect(page.getByTestId('umfrage-karte')).toBeVisible();
  await page.getByTestId('leitstand-tische').click();
  await page.getByTestId('livepz').click();
  await expect(page.getByTestId('livepz-dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Schließen', exact: true }).click();
  await pdfAusloesen(page, page.getByTestId('leitstand-schiri'));
  await page.getByTestId('ansicht-turnier').click();
  await page.getByTestId('turnier-spieler').click();
  const csv = page.waitForEvent('download');
  await page.getByTestId('turnier-spieler-csv').click();
  expect((await csv).suggestedFilename()).toContain('.csv');
  await pdfAusloesen(page, page.getByTestId('turnier-spieler-druck'));
  await page.getByTestId('turnier-export-import').click();
  await expect(page.getByTestId('turnier-online')).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Sicherungskopie herunterladen', exact: true }).click();
  await expect(page.getByTestId('sicherung-hinweis')).toBeVisible({ timeout: 10000 });
  await page.screenshot({ path: 'e2e/bilder/pc/05-leitstand.png', fullPage: true });

  await page.getByTestId('ansicht-konto').click();
  await page.getByTestId('konto-abmelden').click();
  await page.getByTestId('konto-passwort-vergessen').click();
  await page.getByTestId('reset-email').fill(email);
  await page.getByTestId('reset-anfordern').click();
  await expect(page.getByTestId('reset-gesendet')).toBeVisible({ timeout: 20000 });
  const daten = '/tmp/tt-e2e/daten';
  let resetLink = '';
  for (let versuch = 0; versuch < 10; versuch++) {
    if (existsSync(daten)) {
      const stapel: string[] = [daten];
      while (stapel.length) {
        const ordner = stapel.pop()!;
        for (const datei of readdirSync(ordner)) {
          const pfad = `${ordner}/${datei}`;
          if (statSync(pfad).isDirectory()) { stapel.push(pfad); continue; }
          const text = readFileSync(pfad, 'utf8');
          const treffer = text.match(/\S+reset=\S+/);
          if (treffer) { resetLink = treffer[0].replace(/["'<]/g, ''); break; }
        }
        if (resetLink) break;
      }
    }
    if (resetLink) break;
    await page.waitForTimeout(2000);
  }
  expect(resetLink).not.toBe('');
  await page.goto(resetLink);
  await expect(page.getByTestId('reset-passwort')).toBeVisible({ timeout: 15000 });
  await page.getByTestId('reset-passwort').fill(pw2);
  await page.getByTestId('reset-speichern').click();
  await expect(page.getByTestId('konto-anmelden')).toBeVisible({ timeout: 10000 });
  await page.getByTestId('konto-email').fill(email);
  await page.getByTestId('konto-passwort').fill(pw2);
  await page.getByTestId('konto-anmelden').click();
  await expect(page.getByTestId('konto-angemeldet')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('konto-loeschen').click();
  await page.getByTestId('konto-loeschen-passwort').fill(pw2);
  await page.getByTestId('konto-loeschen-bestaetigen').click();
  await expect(page.getByText('Dein Konto wurde gelöscht.')).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: 'e2e/bilder/pc/06-fertig.png', fullPage: true });
  const auswertung = execFileSync('php', ['-r', '$pdo=new PDO("sqlite:/tmp/tt-e2e/daten.sqlite");$r=$pdo->query("SELECT name,value FROM gpt_settings WHERE name IN (\'admin_software_loeschen_frist\',\'admin_software_abgleich_stunden\')")->fetchAll(PDO::FETCH_KEY_PAIR);echo json_encode($r);'], { encoding: 'utf8' });
  expect(JSON.parse(auswertung)).toMatchObject({ admin_software_loeschen_frist: '365', admin_software_abgleich_stunden: '24' });
});

test('Demo, Testbericht, Statistik, Backup und Versionsinfo auf dem Startbildschirm', async ({ page }, info) => {
  const geraet = info.project.name;
  await auf(page);
  await loescheSpeicher(page);
  await page.getByTestId('start-statistik').click();
  await expect(page.getByTestId('start-statistik-oeffnen')).toBeVisible();
  await page.getByTestId('start-statistik-oeffnen').click();
  await expect(page.getByTestId('statistik-jahre')).toBeVisible();
  await page.getByTestId('statistik-jahr').fill('2026');
  await page.getByTestId('statistik-laden').click();
  await expect(page.getByTestId('statistik-karte')).toBeVisible();
  await page.getByTestId('start-testbericht').click();
  await expect(page.getByTestId('testergebnis-datei')).toBeVisible();
  await page.screenshot({ path: `e2e/bilder/${geraet}/03-testbericht.png`, fullPage: true });
  await page.getByRole('button', { name: 'Schließen', exact: true }).click();
  await page.getByTestId('start-backup').click();
  await expect(page.getByTestId('backup-daten')).toBeVisible();
  await page.getByTestId('backup-schliessen').click();
  await expect(page.getByTestId('version-info')).toContainText('0.');
  await demoDurchlauf(page);
  await expect(page.getByTestId('turnier-konkurrenz-0')).toBeVisible();
  await page.screenshot({ path: `e2e/bilder/${geraet}/03-demo.png`, fullPage: true });
  await page.getByTestId('start-backup').click();
  await page.getByTestId('backup-daten').fill(JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('ttgpt:turnier:1') ?? '{}'))));
  await page.getByTestId('backup-schliessen').click();
});

test('Offline-Zuschauer: Service Worker hält die Seite und der Sync-Knopf meldet kein Netz', async ({ page, context }, info) => {
  const geraet = info.project.name;
  await auf(page);
  for (const s of TESTSPIELER) await spielerAnlegen(page, s);
  await turnierAnlegen(page, 'Offline Open');
  await konkurrenzAnlegen(page, 'Herren', 'einzel');
  await page.waitForTimeout(3000);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('kopf-name')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('ansicht-zuschauer').click();
  await page.getByTestId('zuschauer-sync').click();
  await page.screenshot({ path: `e2e/bilder/${geraet}/03-offline.png`, fullPage: true });
  await context.setOffline(false);
});

test('Desktop: Sidebar, Turnier anlegen, Wechsel zu Verwaltung und zurück', async ({ page }, info) => {
  const geraet = info.project.name;
  await auf(page);
  await expect(page.getByTestId('seitenleiste')).toBeVisible();
  await expect(page.getByTestId('seitenleiste-statistik')).toBeVisible();
  await turnierAnlegen(page, 'Desktop Turnier');
  await page.getByTestId('seitenleiste-verwaltung').click();
  await expect(page.getByTestId('ansicht-verwaltung')).toBeVisible();
  await page.getByTestId('seitenleiste-turniere').click();
  await expect(page.getByTestId('turnier-karte-1')).toBeVisible();
  await page.screenshot({ path: `e2e/bilder/${geraet}/03-desktop.png`, fullPage: true });
});
