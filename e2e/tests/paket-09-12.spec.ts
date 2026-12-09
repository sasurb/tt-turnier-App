import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ADMIN } from './einrichten';
import { reiterOeffnen, teilnehmerTab } from './hilfen';

/**
 * Paket 09.12.2026: Spielstart an der Spielfeld-Station, Bereich „Nachrichten“, Check-in erst im Turnierbetrieb,
 * Karteireiter je Konkurrenz (Konkurrenzen/Teilnehmer), Knopf „„Name“ bearbeiten“, Zugänge (eingeklappt, an alle),
 * Online-Anmeldung mit Pflicht-Mail, Spielerpool-Häkchen und ohne Sprung – auf Handy, Tablet und PC.
 */

async function bild(page: Page, name: string) {
  const ordner = `bilder/${test.info().project.name}`;
  mkdirSync(ordner, { recursive: true });
  await page.screenshot({ path: `${ordner}/${name}.png`, fullPage: true });
}

async function layoutPruefen(page: Page, bereich?: Locator) {
  const breit = await page.evaluate(() => document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth);
  expect(breit, 'waagerechter Scrollbalken').toBeLessThanOrEqual(1);
  if (!bereich) return;
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, [role=tab]:visible, input:visible:not([type=checkbox]):not([type=radio])').evaluateAll((els) =>
    els.filter((e) => { const h = e.getBoundingClientRect().height; return h > 0 && h < 44; }).map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
}

async function api(page: Page) {
  const post = async (route: string, data: unknown, token?: string, query = '') => {
    const a = await page.request.post('./api/index.php?r=' + route + query, { data, headers: token ? { 'X-TT-Token': token } : {} });
    expect(a.ok(), route + ' HTTP ' + a.status() + ' ' + (await a.text()).slice(0, 200)).toBe(true);
    return a.json();
  };
  const login = await post('login', ADMIN);
  return { post, token: login.token as string };
}

function ereignisse(liste: [string, Record<string, unknown>][], praefix: string) {
  return liste.map(([art, daten], i) => ({ id: `${praefix}-${String(i).padStart(4, '0')}`, art, daten, zeit: new Date(Date.now() - 120000 + i * 1000).toISOString(), geraet: 'e2e-0912' }));
}

test('Station: aufgerufenes Spiel mit der Kennung eines Beteiligten starten', async ({ page }) => {
  const { post, token } = await api(page);
  const t = await post('turnier.anlegen', { name: 'Startcup ' + test.info().project.name, datum: null }, token);
  const tid = t.turnier.id, lead = t.leitung.code;
  const seed: [string, Record<string, unknown>][] = [['turnier.daten', { tische: 2 }]];
  for (const [id, vorname, nachname] of [['a', 'Anna', 'Alpha'], ['b', 'Ben', 'Beta'], ['c', 'Cem', 'Gamma']]) seed.push(['spieler.angelegt', { id, vorname, nachname, verein: 'TTC' }]);
  seed.push(['konkurrenz.angelegt', { id: 'k', einst: { name: 'Einzel', modus: 'jgj', bestOf: 3, eingabe: 'punkte' } }]);
  for (const id of ['a', 'b', 'c']) seed.push(['teilnehmer.gemeldet', { konkurrenz: 'k', id }]);
  seed.push(['auslosung.gesetzt', { konkurrenz: 'k', phase: 'gruppen', zufall: 42, gruppen: [['a', 'b', 'c']] }], ['phase.gestartet', { konkurrenz: 'k', phase: 'gruppen' }],
    ['spiel.aufgerufen', { konkurrenz: 'k', spiel: 'g0-a-b', tisch: 1 }]);
  const gesendet = await post('events', { ereignisse: ereignisse(seed, 'start-seed') }, t.token, '&turnier=' + tid);
  expect(gesendet.abgelehnt ?? []).toEqual([]);
  const codes = await post('codes.anlegen', { turnier: tid, eintraege: ['a', 'b', 'c'].map((bezug) => ({ rolle: 'spieler', bezug, name: bezug })) }, t.token);
  const code = (id: string) => codes.codes.find((x: { bezug: string }) => x.bezug === id).code as string;

  const kiosk = page.getByTestId('kiosk');
  await page.goto('./#/station/' + tid + '/spielfeld');
  await kiosk.getByLabel('Leitungs-/Helferkennung').fill(lead);
  await kiosk.getByRole('button', { name: 'Station freigeben', exact: true }).click();
  const aufgerufen = kiosk.getByTestId('station-aufgerufen');
  await expect(aufgerufen.getByTestId('station-start-g0-a-b')).toBeVisible();
  await expect(aufgerufen).toContainText('Anna Alpha');
  await layoutPruefen(page, kiosk);
  await bild(page, '0912-station-aufgerufen');
  await aufgerufen.getByTestId('station-start-g0-a-b').click();
  const form = kiosk.getByTestId('station-start-form');
  await expect(form).toBeVisible();
  // Kennung eines Unbeteiligten wird abgewiesen
  await form.getByLabel(/Kennung eines Spielers/).fill(code('c'));
  await form.getByTestId('station-start-senden').click();
  await expect(kiosk.getByRole('alert')).toContainText('gehört nicht zu diesem Spiel');
  await expect(form).toBeVisible();
  await layoutPruefen(page, form);
  await bild(page, '0912-station-start');
  await form.getByLabel(/Kennung eines Spielers/).fill(code('b'));
  await form.getByTestId('station-start-senden').click();
  await expect(kiosk.getByRole('status').filter({ hasText: 'gestartet' })).toBeVisible();
  await expect(kiosk.getByTestId('station-aufgerufen').getByTestId('station-start-g0-a-b')).toHaveCount(0);
  await expect(kiosk.locator('.spiele').last()).toContainText('Tisch 1');
});

test('Leitung: Nachrichten, Menü, Karteireiter je Konkurrenz, Zugänge', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  const { post, token } = await api(page);
  const t = await post('turnier.anlegen', { name: 'Reitercup ' + test.info().project.name, datum: '2027-06-20' }, token);
  const tid = t.turnier.id;
  const seed: [string, Record<string, unknown>][] = [['turnier.daten', { tische: 2 }]];
  for (let i = 1; i <= 5; i++) seed.push(['spieler.angelegt', { id: 's' + i, vorname: 'Vor' + i, nachname: 'Nach' + i, verein: 'TTC' }]);
  seed.push(['konkurrenz.angelegt', { id: 'k1', einst: { name: 'Herren A', modus: 'jgj', bestOf: 3, maxTeilnehmer: 4 } }],
    ['konkurrenz.angelegt', { id: 'k2', einst: { name: 'Herren B', modus: 'ko', bestOf: 3 } }]);
  for (const id of ['s1', 's2', 's3']) seed.push(['teilnehmer.gemeldet', { konkurrenz: 'k1', id }]);
  const gesendet = await post('events', { ereignisse: ereignisse(seed, 'reiter-seed') }, t.token, '&turnier=' + tid);
  expect(gesendet.abgelehnt ?? []).toEqual([]);

  await page.goto('./#/anmelden');
  await page.getByLabel('E-Mail').fill(ADMIN.email);
  await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.getByTestId('neues-turnier')).toBeVisible();
  await page.goto(`./#/t/${tid}/konkurrenzen`);
  const nav = page.getByRole('navigation', { name: 'Bereiche' });
  // Check-in erst im Turnierbetrieb; „Nachrichten“ im Menü; Teilnehmer mit Zusatz
  await expect(nav.locator('a[data-bereich="kasse"]')).toHaveCount(0);
  await expect(nav.locator('a[data-bereich="nachrichten"]')).toHaveCount(1);
  await expect(nav.getByTestId('reiter-teilnehmer-zusatz')).toHaveAttribute('data-zusatz', 'Online-Anmeldungen');

  // Konkurrenzen als Karteireiter mit Status
  const reiter = page.getByTestId('konk-reiter');
  await expect(reiter.getByRole('tab')).toHaveCount(2);
  await expect(reiter.getByTestId('konk-reiter-k1')).toContainText('Meldung');
  await reiter.getByTestId('konk-reiter-k2').click();
  await expect(reiter.getByTestId('konk-reiter-k2')).toHaveAttribute('aria-selected', 'true');
  const karte = page.getByTestId('konkurrenz-liste').getByTestId('konkurrenz');
  await expect(karte).toHaveCount(1);
  await expect(karte.getByTestId('konkurrenz-bearbeiten')).toHaveText('„Herren B“ bearbeiten');
  // Knopf steht über „Online-Anmeldung für …“
  const freigabe = karte.getByTestId('freigabe-k2');
  if (await freigabe.count()) {
    const knopfY = (await karte.getByTestId('konkurrenz-bearbeiten').boundingBox())!.y;
    expect(knopfY).toBeLessThan((await freigabe.boundingBox())!.y);
  }
  await layoutPruefen(page, reiter);
  await bild(page, '0912-konkurrenzen-reiter');

  // Teilnehmer je Konkurrenz: „x von y“
  await page.goto(`./#/t/${tid}/teilnehmer`);
  await teilnehmerTab(page, /je Konkurrenz/);
  const tn = page.getByTestId('tn-reiter');
  await expect(tn.getByTestId('tn-reiter-k1')).toContainText('3 von 4');
  await expect(tn.getByTestId('tn-reiter-k2')).toContainText('0 gemeldet');
  await tn.getByTestId('tn-reiter-k2').click();
  await expect(page.getByTestId('abschnitt-konkurrenz')).toHaveAttribute('data-konkurrenz', 'k2');
  await layoutPruefen(page, tn);
  await bild(page, '0912-teilnehmer-reiter');

  // Briefumschlag öffnet den Bereich „Nachrichten“
  await page.getByTestId('postfach-knopf').first().click();
  await expect(page).toHaveURL(new RegExp(`#/t/${tid}/nachrichten`));
  const n = page.getByTestId('nachrichten');
  await expect(n.getByTestId('nachrichten-eingang')).toHaveAttribute('aria-current', 'page');
  await n.getByTestId('nachrichten-gesendet').click();
  await expect(n.getByTestId('nachrichten-gesendet')).toHaveAttribute('aria-current', 'page');
  await n.getByTestId('nachrichten-neu-schreiben').click();
  await expect(n.getByTestId('abschnitt-rundmail')).toBeVisible();
  await layoutPruefen(page, n);
  await bild(page, '0912-nachrichten');

  // Zugänge: Teilen und Online-Anmeldung eingeklappt, „an alle“ mit bearbeitbarem Text
  await page.goto(`./#/t/${tid}/zugaenge`);
  await expect(page.getByTestId('abschnitt-teilen')).not.toHaveAttribute('open', '');
  const alle = page.getByTestId('zugaenge-an-alle-leitung');
  await expect(alle).toBeVisible();
  await expect(alle.getByTestId('zugaenge-alle-text-leitung')).toHaveValue(/persönliche Kennung/);
  await alle.getByTestId('zugaenge-alle-text-leitung').fill('Hallo Team, hier der Zugang. Bitte nicht weitergeben.');
  page.once('dialog', (d) => void d.accept());
  await alle.getByTestId('zugaenge-alle-senden-leitung').click();
  await expect(alle.getByTestId('zugaenge-alle-stand-leitung')).toBeVisible();
  await layoutPruefen(page, page.getByTestId('zugaenge-leitung'));
  await bild(page, '0912-zugaenge');
  expect(fehler).toEqual([]);
});

test('Online-Anmeldung: Pflicht-Mail, Spielerpool-Häkchen, kein Sprung, Beschreibungen bei Mannschaft', async ({ page, browser }) => {
  const { post, token } = await api(page);
  const t = await post('turnier.anlegen', { name: 'Meldecup ' + test.info().project.name, datum: '2027-07-10' }, token);
  const tid = t.turnier.id;
  const seed: [string, Record<string, unknown>][] = [
    ['konkurrenz.angelegt', { id: 'e', einst: { name: 'Offenes Einzel', modus: 'jgj', bestOf: 3, beginn: '10:00' } }],
    ['konkurrenz.angelegt', { id: 'm', einst: { name: 'Teams', art: 'mannschaft', modus: 'jgj', bestOf: 3 } }],
  ];
  const gesendet = await post('events', { ereignisse: ereignisse(seed, 'melde-seed') }, t.token, '&turnier=' + tid);
  expect(gesendet.abgelehnt ?? []).toEqual([]);
  await post('anmeldung.einstellungen', { turnier: tid, offen: true, schluss: null, hinweis: '', angaben: [], ort: '', bank: null,
    konkurrenzen: [
      { id: 'e', name: 'Offenes Einzel', art: 'einzel', max: null, startgeld: null, beginn: '10:00', modus: 'jgj' },
      { id: 'm', name: 'Teams', art: 'mannschaft', max: null, startgeld: null, form: 'gruppe', min: 2, maxSpieler: 3, modus: 'jgj' },
    ] }, token);

  const ctx = await browser.newContext({ ...test.info().project.use, baseURL: test.info().project.use.baseURL });
  const p = await ctx.newPage();
  await p.goto(`./#/meldung/${tid}`);
  await expect(p.getByTestId('meldewege')).toBeVisible();
  await p.mouse.wheel(0, 200);
  await p.waitForTimeout(200);
  const vorher = await p.evaluate(() => scrollY);
  await p.getByTestId('meldung-art-einzel').check();
  await p.waitForTimeout(600);
  expect(Math.abs((await p.evaluate(() => scrollY)) - vorher), 'kein Sprung nach der Wahl').toBeLessThan(5);
  const form = p.getByTestId('meldung-formular');
  await expect(form).toBeVisible();
  await expect(form.getByTestId('meldung-email')).toHaveAttribute('required', '');
  await expect(form.getByTestId('meldung-beschreibung').first()).toContainText('ab 10:00 Uhr');
  await form.getByLabel('Vorname').fill('Maxi');
  await form.getByLabel('Nachname').fill('Muster');
  await form.getByTestId('meldung-konkurrenz').first().check();
  await form.getByTestId('meldung-volljaehrig').check();
  await form.getByTestId('meldung-datenschutz').check();
  await expect(form.getByTestId('meldung-senden')).toBeDisabled();
  await form.getByTestId('meldung-email').fill('maxi@example.org');
  await expect(form.getByTestId('meldung-senden')).toBeEnabled();
  await expect(form.getByTestId('meldung-pool')).toBeVisible();
  await layoutPruefen(p, form);
  await bild(p, '0912-anmeldung-einzel');
  // Mannschaft: Übersicht der Konkurrenzen über dem Formular
  await p.getByTestId('meldung-art-gruppe').check();
  await expect(p.getByTestId('meldung-uebersicht')).toBeVisible();
  await expect(p.getByTestId('meldung-uebersicht').getByTestId('melde-karte')).toHaveCount(2);
  await expect(p.getByTestId('meldung-uebersicht').getByTestId('mk-mannschaft')).toHaveCount(0);
  await expect(p.getByTestId('g-email')).toHaveAttribute('required', '');
  await layoutPruefen(p, p.getByTestId('meldung-uebersicht'));
  await bild(p, '0912-anmeldung-mannschaft');
  await ctx.close();
  void reiterOeffnen;
});
