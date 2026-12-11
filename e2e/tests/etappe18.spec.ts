import { expect, test, type Browser, type Locator, type Page, type TestInfo } from '@playwright/test';
import { reiterOeffnen, teilnehmerTab, kassierenEinschalten, konkurrenzKarte } from './hilfen';
import { mkdirSync } from 'node:fs';
import { ADMIN, anmeldeIpZaehlerZuruecksetzen } from './einrichten';
import { letzteMail } from './mails';

/**
 * Paket 0.18: Posteingang je Kennung mit Glocke, Nachricht an Teilnehmer, Ergebnisse nach dem Abschluss,
 * Verteiler (Eintragen, Bestätigen, Abbestellen, Ankündigung der Sparte). Online gegen den PHP-Server.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function layoutPruefen(page: Page, bereich?: Locator) {
  const breit = await page.evaluate(() => {
    const el = document.scrollingElement!;
    return el.scrollWidth - el.clientWidth;
  });
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  if (!bereich) return;
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, input:visible:not([type=checkbox]):not([type=radio])').evaluateAll((els) =>
    els.filter((e) => { const h = e.getBoundingClientRect().height; return h > 0 && h < 44; }).map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

async function neuerKontext(browser: Browser, info: TestInfo) {
  const u = info.project.use;
  const ctx = await browser.newContext({ viewport: u.viewport, isMobile: u.isMobile, hasTouch: u.hasTouch, deviceScaleFactor: u.deviceScaleFactor, userAgent: u.userAgent, locale: 'de-DE', baseURL: u.baseURL });
  return ctx.newPage();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Bereiche' });

async function alsAdmin(page: Page) {
  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden' }).click();
}

async function spielerAnlegen(page: Page, namen: [string, string][]) {
  await reiterOeffnen(page, /^Teilnehmer/);
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  for (const [v, n] of namen) {
    await page.getByLabel('Vorname').fill(v);
    await page.getByLabel('Nachname').fill(n);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${v} ${n} ✓`)).toBeVisible();
  }
}

test('Posteingang, Nachricht an Teilnehmer, Ergebnisse verschicken, Verteiler', async ({ page, browser }, info) => {
  const geraet = info.project.name;
  await alsAdmin(page);
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Nachrichtencup ${geraet}`);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  const tid = page.url().match(/#\/t\/([A-Z0-9-]+)/)![1]!;
  await spielerAnlegen(page, [['Ida', 'Inbox'], ['Jan', 'Jaeger']]);

  // Konkurrenz „jeder gegen jeden“ mit beiden
  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('Offen');
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();

  // Kennungen entstehen unter „Zugänge“; Idas Kennung merken
  await reiterOeffnen(page, 'Zugänge');
  const sp = page.getByTestId('zugaenge-spieler');
  await sp.locator('summary').click();
  await expect(sp.getByTestId('code')).toHaveCount(2);
  const idaCode = (await sp.locator('li', { hasText: 'Ida Inbox' }).getByTestId('code').innerText()).replace(/\s/g, '');

  // Ida öffnet das Turnier mit ihrer Kennung: Glocke ohne Zahl
  const ida = await neuerKontext(browser, info);
  await ida.goto(`./#/c/${tid}/${idaCode}`);
  await expect(ida.getByTestId('angemeldet-als')).toContainText('Ida Inbox');
  await expect(ida.getByTestId('postfach-knopf')).toBeVisible();
  await expect(ida.getByTestId('postfach-zahl')).toHaveCount(0);

  // Leitung schickt eine Nachricht an alle Teilnehmer
  // ab 09.12.2026: „Nachricht an Teilnehmer“ im Bereich „Nachrichten“ → „Neue Nachricht“
  await reiterOeffnen(page, 'Nachrichten');
  await page.getByTestId('nachrichten-neu-schreiben').click();
  const rm = page.getByTestId('abschnitt-rundmail');
  await rm.getByTestId('rm-alle').check();
  await expect(rm.getByTestId('rm-anzahl')).toHaveText('2 Personen gewählt');
  await rm.getByLabel('Betreff').fill('Beginn 10 Uhr');
  await rm.getByLabel('Nachricht').fill('Bitte <b>pünktlich</b> sein.\nTische 1–4.');
  await layoutPruefen(page, rm);
  await bild(page, '18-01-rundmail');
  page.once('dialog', (d) => void d.accept());
  await rm.getByTestId('rm-senden').click();
  await expect(rm.getByText(/Verschickt: 2 in den Posteingang/)).toBeVisible();
  // Leitung mit Konto: ✉ „Gesendet“
  // ab 09.12.2026: Briefumschlag öffnet den Bereich „Nachrichten“ – Ordner „Gesendet“
  await page.getByTestId('postfach-knopf').click();
  await page.getByTestId('nachrichten-gesendet').click();
  const gesendet = page.getByTestId('nachrichten');
  await expect(gesendet.getByTestId('nachricht').first()).toContainText('Beginn 10 Uhr');
  await gesendet.getByTestId('nachricht').first().locator('button').first().click();
  await expect(gesendet).toContainText('Posteingang: 2');

  // Ida: nach dem Neuladen zeigt die Glocke 1; Text bleibt Text (kein HTML)
  await ida.reload();
  await expect(ida.getByTestId('postfach-zahl')).toHaveText('1');
  await layoutPruefen(ida, ida.locator('.kopf'));
  await bild(ida, '18-02-glocke');
  await ida.getByTestId('postfach-knopf').click();
  const pf = ida.getByTestId('nachrichten');
  await expect(pf).toContainText('Beginn 10 Uhr');
  await expect(pf).toContainText('Bitte <b>pünktlich</b> sein.');
  await expect(pf.locator('b')).toHaveCount(0);
  await layoutPruefen(ida, pf);
  await bild(ida, '18-03-posteingang');
  await expect(ida.getByTestId('postfach-zahl')).toHaveCount(0);

  // Ergebnisse eintragen (ein Spiel), abschließen, verschicken
  await reiterOeffnen(page, 'Konkurrenzen');
  const karte = page.getByTestId('konkurrenz');
  await karte.getByRole('button', { name: /Angezeigte melden/ }).click();
  await karte.getByRole('button', { name: 'Auslosen' }).click();
  page.once('dialog', (d) => void d.accept());
  await karte.getByTestId('starten').click();
  await nav(page).getByRole('link', { name: 'Spiele', exact: true }).click();
  await page.locator('[data-testid=spiel]:not(.fertig)').first().click();
  const dlg = page.getByRole('dialog');
  for (let sz = 1; sz <= 3; sz++) {
    await dlg.getByTestId(`satz-${sz}`).getByRole('radio').nth(0).click();
    await dlg.getByLabel(`Punkte des Verlierers Satz ${sz}`).fill('6');
  }
  await dlg.getByRole('button', { name: 'Ergebnis speichern' }).click();
  await expect(dlg).toBeHidden();
  await reiterOeffnen(page, 'Einstellungen');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Turnier abschließen' }).click();
  const ev = page.getByTestId('ergebnis-versand');
  await expect(ev).toBeVisible();
  await ev.getByText('Vorschau der Ergebnisliste').click();
  await expect(ev.locator('pre')).toContainText('Offen');
  await layoutPruefen(page, ev);
  await bild(page, '18-04-ergebnis-versand');
  page.once('dialog', (d) => void d.accept());
  await ev.getByTestId('ergebnis-senden').click();
  await expect(ev.getByText(/Verschickt: 2 in den Posteingang/)).toBeVisible();
  // ab 09.12.2026: Ida steht noch im Bereich „Nachrichten“ (der markiert beim Laden als gelesen) – erst zurück zu „Meine Spiele“
  await ida.goto(ida.url().replace(/\/nachrichten.*$/, '/meine'));
  await ida.reload();
  await expect(ida.getByTestId('postfach-zahl')).toHaveText('1');
  await ida.getByTestId('postfach-knopf').click();
  await expect(ida.getByTestId('nachrichten')).toContainText(/Offen: \d\. Platz/);
  await ida.context().close();

  // Verteiler: Link aus den Einstellungen, eintragen, bestätigen, Spartenleitung sieht den Eintrag, abbestellen
  const link = await page.getByTestId('verteiler-link').getAttribute('href');
  expect(link).toBe(`#/verteiler/${tid}`);
  const v = await neuerKontext(browser, info);
  const adresse = `vt-${geraet}-${Date.now()}@example.org`;
  await v.goto(`./${link}`);
  await v.getByLabel('Name', { exact: true }).fill('Vera Verteiler');
  await v.getByLabel('E-Mail', { exact: true }).fill(adresse);
  await v.getByLabel('Ich bin mindestens 18 Jahre alt.').check();
  await v.getByRole('checkbox', { name: /Datenschutzhinweis/ }).check();
  await layoutPruefen(v, v.locator('main'));
  await bild(v, '18-05-verteiler');
  await v.getByTestId('verteiler-eintragen').click();
  await expect(v.getByTestId('verteiler-fertig')).toContainText('bestätige den Link');
  const bestaetigen = /#\/verteiler\/b\/[a-f0-9]{64}/.exec(letzteMail(adresse, /Bitte bestätigen/)?.text ?? '')?.[0];
  expect(bestaetigen).toBeTruthy();
  await v.goto(`./${bestaetigen}`);
  await expect(v.getByTestId('verteiler-fertig')).toContainText('Danke!');

  await page.goto('./#/sparte');
  const vt = page.getByTestId('sparte-verteiler');
  await vt.locator('summary').click();
  await expect(vt).toContainText('Vera Verteiler');
  await expect(vt).toContainText(/\d+ Person(en)? bestätigt/); // ab 09.12.2026 auch Einträge aus der Pool-Einwilligung anderer Tests
  await vt.getByLabel('Betreff').fill('Nikolausturnier');
  await vt.getByLabel('Text').fill('Am 6. Dezember in der Halle Nord.');
  await layoutPruefen(page, vt);
  await bild(page, '18-06-sparte-verteiler');
  await vt.getByRole('button', { name: 'Ankündigung senden' }).click();
  await expect(vt.getByText(/Ankündigung an \d+ Personen/)).toBeVisible();

  // Die Warteschlange läuft nach den Antworten des Servers; spätestens nach einigen Aufrufen ist die Mail da
  let ab: string | undefined;
  for (let i = 0; i < 20 && !ab; i++) {
    await page.evaluate(() => fetch('api/index.php?r=info'));
    ab = /#\/verteiler\/ab\/[a-z0-9-]+/.exec(letzteMail(adresse, /Nikolausturnier/)?.text ?? '')?.[0];
  }
  expect(ab).toBeTruthy();
  await v.goto(`./${ab}`);
  await v.getByTestId('verteiler-abmelden').click();
  await expect(v.getByTestId('verteiler-fertig')).toContainText('ausgetragen');
  await v.context().close();
});

test('Gruppenanmeldung mit Mannschaft, Übernahme, Mannschafts-Check-in, Auslosung erst nach Check-in', async ({ page, browser }, info) => {
  anmeldeIpZaehlerZuruecksetzen();
  const geraet = info.project.name;
  const leiterin = `mona-${geraet}-${Date.now()}@example.org`;
  await alsAdmin(page);
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Gruppencup ${geraet}`);
  await page.getByLabel('Startdatum', { exact: true }).fill('2027-03-20');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  const tid = page.url().match(/#\/t\/([A-Z0-9-]+)/)![1]!;

  // Einzel und Mannschaft (Corbillon, Sollstärke 2–3, Ersatzregel 1)
  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByLabel('Name', { exact: true }).fill('Einzel');
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
  await expect(page.getByTestId('konkurrenz')).toHaveCount(1);
  await page.getByRole('button', { name: '+ Neue Konkurrenz' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Teams');
  await page.getByRole('radio', { name: 'Mannschaft', exact: true }).check();
  await page.getByLabel('Spielsystem der Mannschaften').selectOption('corbillon2');
  await page.getByLabel(/Jeder gegen jeden/).check();
  await page.getByTestId('staerke-min').fill('2');
  await page.getByTestId('staerke-max').fill('3');
  await page.getByTestId('ersatz').selectOption('1');
  await page.getByTestId('wechsel').check();
  await layoutPruefen(page, page.getByTestId('mannschaft-system'));
  await bild(page, '18-10-sollstaerke');
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();

  // Online-Anmeldung mit Gruppenanmeldung öffnen
  await reiterOeffnen(page, /^Teilnehmer/);
  await teilnehmerTab(page, /Online-Anmeldungen/);
  await expect(page.getByTestId('anmeldeform')).toHaveValue('gruppe');
  await expect(page.getByTestId('gruppen-an')).toBeChecked();
  await page.getByTestId('anmeldung-oeffnen').click();
  await expect(page.getByTestId('anmeldung-status')).toHaveText('Anmeldung geöffnet');

  // Mannschaftsleitung meldet zwei Personen für das Einzel und als Mannschaft (sie selbst führt, spielt nicht)
  const p = await neuerKontext(browser, info);
  await p.goto(`./#/meldung/${tid}`);
  await p.getByTestId('meldung-art-gruppe').check();
  const g = p.getByTestId('gruppen-meldung');
  await g.getByLabel('Vorname').first().fill('Mona');
  await g.getByLabel('Nachname').first().fill('Leiterin');
  await g.getByLabel('Verein', { exact: true }).fill('TSV Jugend');
  await g.locator('#g-email').fill(leiterin);
  const vn = g.getByTestId('g-vorname');
  const nn = g.getByTestId('g-nachname');
  await vn.nth(0).fill('Tim');
  await nn.nth(0).fill('Aufschlag');
  await vn.nth(1).fill('Tom');
  await nn.nth(1).fill('Block');
  // ab 08.12.2026: Konkurrenzen je Spieler wählen
  const pers = g.getByTestId('g-person');
  await pers.nth(0).getByTestId('g-k-einzel').check();
  await pers.nth(1).getByTestId('g-k-einzel').check();
  await pers.nth(0).getByTestId('g-k-mannschaft').selectOption('neu');
  await pers.nth(1).getByTestId('g-k-mannschaft').selectOption({ label: 'Mannschaft 1' });
  const teams = g.getByTestId('g-mannschaften');
  await teams.getByTestId('g-team-name').fill('TSV Jugend I');
  await expect(teams.getByTestId('g-team-spieler')).toContainText('Tim Aufschlag, Tom Block');
  await expect(g.getByTestId('g-zusammenfassung')).toHaveText('2 Personen, 3 Meldungen');
  await g.getByTestId('g-volljaehrig').check();
  await g.getByTestId('g-eltern').check();
  await g.getByTestId('g-datenschutz').check();
  await layoutPruefen(p, g);
  await bild(p, '18-11-gruppenanmeldung');
  await g.getByTestId('g-senden').click();
  await expect(p.getByTestId('meldung-gesendet')).toBeVisible();
  const link = /#\/meldung\/[A-Z0-9-]+\/[a-f0-9]{64}/.exec(letzteMail(leiterin, /Gruppenanmeldung/)?.text ?? '')?.[0];
  expect(link).toBeTruthy();
  await p.goto(`./${link}`);
  await p.getByTestId('meldung-jetzt-bestaetigen').click();
  await expect(p.getByTestId('meldung-stand')).toContainText('Teams: TSV Jugend I');
  await bild(p, '18-12-gruppe-stand');
  await p.context().close();

  // Leitung übernimmt: Spieler, Mannschaft mit Begleitperson als Führung
  await page.reload();
  // ab 07.12.2026: Mannschaften stehen als eigener Block über den übrigen Anmeldungen
  const liste = page.getByTestId('anmeldung-mannschaften');
  await expect(liste.getByTestId('gruppe-marke')).toHaveText('Gruppe · 2 Personen');
  await expect(liste.getByTestId('anmeldung-team')).toContainText('TSV Jugend I');
  await expect(liste).toContainText('Mannschaftsleitung: Mona Leiterin');
  await page.getByTestId('anmeldung-uebernehmen').click();
  await expect(page.getByText(/Änderung\(en\) übernommen/)).toBeVisible();
  // Bestätigung nach der Übernahme an die Mannschaftsleitung, mit angepasstem Text
  const best = page.getByTestId('uebernahme-bestaetigung');
  await best.locator('summary').click();
  await best.getByTestId('uebernahme-text').fill('Infos unter www.example.org');
  await expect(best.getByText('Bitte entferne Links')).toBeVisible();
  await expect(liste.getByTestId('uebernahme-mail')).toBeDisabled();
  await best.getByTestId('uebernahme-text').fill('Bitte 30 Minuten vor Beginn da sein.');
  await liste.getByTestId('uebernahme-mail').click();
  await expect(page.getByText('1 Bestätigung gesendet.')).toBeVisible();
  await expect(liste.getByTestId('uebernahme-gesendet')).toBeVisible();
  await expect(liste.getByTestId('uebernahme-mail')).toHaveText('Erneut senden');
  await expect.poll(() => letzteMail(leiterin, /Im Turnier eingetragen/)?.text ?? '').toContain('Bitte 30 Minuten vor Beginn da sein.');
  const bestMail = letzteMail(leiterin, /Im Turnier eingetragen/)!.text;
  expect(bestMail).toContain('Hallo Mona,');
  expect(bestMail).toContain('TSV Jugend I (Tim Aufschlag, Tom Block)');
  expect(bestMail).not.toMatch(/[0-9]{3} [0-9]{3}/); // keine Kennungen in der Mail
  await layoutPruefen(page, page.locator('main'));
  await bild(page, '18-13-gruppe-leitung');
  await teilnehmerTab(page, /Alle Teilnehmer/);
  await expect(page.getByTestId('abschnitt-spieler')).toContainText('Begleitperson');

  // Kasse: Auslosung erst nach Check-in; Mannschaft auf einmal einchecken
  await reiterOeffnen(page, /Check-in/);
  await page.getByTestId('checkin-pflicht').check();
  const ck = page.getByTestId('checkin-konkurrenzen');
  await expect(ck.getByTestId('checkin-konkurrenz')).toHaveCount(2);
  const checkinTeams = page.getByTestId('kasse-mannschaften');
  const vorschlag = checkinTeams.getByTestId('mannschaft-checkin-vorschlag');
  const spielerwahl = vorschlag.getByRole('checkbox');
  await checkinTeams.getByTestId('mannschaft-da').click();
  await expect(spielerwahl).toHaveCount(2);
  await expect(spielerwahl.first()).toBeChecked();
  await expect(spielerwahl.last()).toBeChecked();
  await spielerwahl.last().uncheck();
  await vorschlag.getByRole('button', { name: 'Check-in übernehmen' }).click();
  await expect(checkinTeams).toContainText('1 von 2 Spielern da');
  await checkinTeams.getByTestId('mannschaft-da').click();
  await vorschlag.getByRole('button', { name: 'Check-in übernehmen' }).click();
  await expect(checkinTeams).toContainText('2 von 2 Spielern da');
  await expect(page.getByTestId('kasse-liste')).not.toContainText('Leiterin, Mona'); // Begleitperson zahlt nicht
  await layoutPruefen(page, page.locator('main'));
  await bild(page, '18-14-kasse-checkin');
  await reiterOeffnen(page, 'Konkurrenzen');
  // Einzel: beide sind über die Mannschaft eingecheckt
  const karte = (await konkurrenzKarte(page, 'Einzel')).first();
  await expect(karte.getByTestId('auslosen')).toBeDisabled();
  await expect(karte.getByTestId('checkin-konkurrenz')).toContainText('2 von 2 da');
  await layoutPruefen(page, karte);
  await bild(page, '18-15-checkin-konkurrenz');
  await karte.getByTestId('checkin-abschliessen').click();
  await expect(karte.getByTestId('checkin-konkurrenz')).toContainText('Check-in abgeschlossen');
  await expect(karte.getByTestId('auslosen')).toBeEnabled();

  // 0.24: Mannschaftsleitung ändert ihre Meldung über den Link – Max ersetzt Tom in der Mannschaft
  const p2 = await neuerKontext(browser, info);
  await p2.goto(`./${link}`);
  await p2.getByTestId('meldung-aendern').click();
  const g2 = p2.getByTestId('gruppen-meldung');
  await expect(g2.getByTestId('g-aendern-text')).toContainText('Mona Leiterin');
  await expect(g2.getByTestId('g-vorname')).toHaveCount(2);
  await g2.getByTestId('g-person-neu').click();
  await g2.getByTestId('g-vorname').nth(2).fill('Max');
  await g2.getByTestId('g-nachname').nth(2).fill('Mittel');
  const pers2 = g2.getByTestId('g-person');
  await pers2.nth(1).getByTestId('g-k-mannschaft').selectOption('');
  await pers2.nth(2).getByTestId('g-k-mannschaft').selectOption({ label: 'TSV Jugend I' });
  await expect(g2.getByTestId('g-team-spieler')).toContainText('Tim Aufschlag, Max Mittel');
  await layoutPruefen(p2, g2);
  await bild(p2, '24-gruppe-aendern');
  await g2.getByTestId('g-senden').click();
  await expect(p2.getByTestId('meldung-geaendert')).toBeVisible();
  await expect(p2.getByTestId('meldung-stand')).toContainText('Teams: TSV Jugend I');
  await expect(p2.getByTestId('meldung-stand')).toContainText('Max Mittel');
  expect(letzteMail(leiterin, /Änderung gespeichert/)).toBeTruthy();
  await p2.context().close();
  await reiterOeffnen(page, /^Teilnehmer/);
  await teilnehmerTab(page, /Online-Anmeldungen/);
  await page.reload();
  await page.getByTestId('anmeldung-uebernehmen').click();
  await expect(page.getByText(/Änderung\(en\) übernommen/)).toBeVisible();
  await reiterOeffnen(page, 'Konkurrenzen');
  const teamsKarte = await konkurrenzKarte(page, 'Teams');
  await expect(teamsKarte.getByTestId('mannschaften')).toContainText('Max Mittel');
  await expect(teamsKarte.getByTestId('mannschaften')).not.toContainText('Tom Block');
});

test('Schnelles Spiel, Übernahme in die Sparte, Favorit, Siegprämie', async ({ page }, info) => {
  const geraet = info.project.name;
  await alsAdmin(page);
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  await page.getByTestId('schnelles-spiel').click();
  await page.getByTestId('schnell-namen').fill('Anna\nBen Berg\nCem\nBen Berg');
  await expect(page.getByTestId('schnell-anzahl')).toHaveText('3 Spieler');
  await layoutPruefen(page, page.getByTestId('schnell'));
  await bild(page, '18-20-schnelles-spiel');
  await page.getByTestId('schnell-los').click();
  await expect(page).toHaveURL(/#\/t\/L[^/]+\/spiele|#\/t\/[^/]+\/spiele/);
  await expect(page.locator('[data-testid=spiel]')).toHaveCount(3);
  await bild(page, '18-21-schnell-spiele');

  // Übernahme in ein Online-Turnier der Sparte
  await reiterOeffnen(page, 'Einstellungen');
  await page.getByTestId('in-sparte-knopf').click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  await expect(page.locator('h1')).toContainText('Schnelles Spiel');
  await expect(page.locator('[data-testid=spiel]')).toHaveCount(3);

  // Favorit speichern und wieder übernehmen
  await reiterOeffnen(page, 'Konkurrenzen');
  await page.getByRole('button', { name: '+ Neue Konkurrenz' }).click();
  await page.getByLabel('Name', { exact: true }).fill(`Preis ${geraet}`);
  await page.getByLabel(/K\.-o\.-System/).check();
  await page.getByTestId('startgeld').fill('10');
  page.once('dialog', (d) => void d.accept(`Mein KO ${geraet}`));
  await page.getByTestId('als-favorit').click();
  await expect(page.getByText(`„Mein KO ${geraet}“ als Favorit gespeichert.`)).toBeVisible();
  await page.getByTestId('favorit-wahl').selectOption(`Mein KO ${geraet}`);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(`Preis ${geraet}`);
  await expect(page.getByTestId('startgeld')).toHaveValue('10,00');
  await layoutPruefen(page, page.locator('main'));
  await bild(page, '18-22-favorit');
  await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();

  // Siegprämie einrichten (voraussichtlich, Steuerhinweis) – ab 0.25 nur mit „Startgeld kassieren“
  await kassierenEinschalten(page);
  await reiterOeffnen(page, 'Kasse & Check-in');
  // ab 0.21 unter „Beträge und Siegprämien“ (aufklappbar)
  await page.getByTestId('kasse-betraege').locator('summary').click();
  const pr = page.getByTestId('kasse-praemien');
  await expect(pr).toContainText('Gemeinnützigkeit');
  await pr.getByTestId('praemie-einrichten').click();
  await pr.getByTestId('praemie-einbehalt').fill('10');
  await pr.getByTestId('praemie-vorlage').selectOption({ label: '50 / 30 / 20' });
  await pr.getByTestId('praemie-speichern').click();
  await expect(pr).toContainText('Bezahltes Startgeld');
  await layoutPruefen(page, pr);
  await bild(page, '18-23-praemie');
});

test('Check-in: Leitung gibt die persönliche Kennung direkt aus', async ({ page, browser }, info) => {
  await alsAdmin(page);
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill(`Check-in Kennung ${info.project.name}`);
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await expect(page.getByText('Verbunden')).toBeVisible();
  const id = page.url().match(/#\/t\/([A-Z0-9-]+)/)![1]!;
  await spielerAnlegen(page, [['Mara', 'Empfang']]);
  await reiterOeffnen(page, /Check-in|Kasse/);
  const zeile = page.getByTestId('kasse-liste').locator('li.zeile').filter({ hasText: 'Empfang' });
  await expect(zeile.getByRole('button', { name: 'Kennung ausgeben' })).toHaveCount(0);
  await zeile.getByTestId('checkin').click();
  await zeile.getByRole('button', { name: 'Kennung ausgeben' }).click();
  const pin = zeile.getByTestId('checkin-pin');
  await expect(pin).toHaveText(/^\d{3} \d{3}$/);
  if (info.project.name !== 'webkit') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await zeile.getByRole('button', { name: 'Kennung kopieren' }).click();
    await expect(page.getByText('Kennung kopiert.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await pin.textContent());
  }
  const teilnehmer = await neuerKontext(browser, info);
  try {
    await teilnehmer.goto(`./#/c/${id}/${(await pin.textContent())?.replace(' ', '')}`);
    await expect(teilnehmer.getByTestId('angemeldet-als')).toContainText('Mara Empfang');
  } finally {
    await teilnehmer.context().close();
  }
  await zeile.getByRole('button', { name: 'Kennung ausblenden' }).click();
  await expect(pin).toHaveCount(0);
});
