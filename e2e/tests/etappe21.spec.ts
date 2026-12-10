import { test, expect } from '@playwright/test';
import { bereinigen, turnierAnlegen, api, phpAufraeumen, bearer, neuesKonto } from './helfer';

// E21: Vollständiger Leitstand – Konkurrenzübersicht, Zeitplan, Zusammenfassung,
// Schriftgröße, Spalten. Testdaten: 2 Konkurrenzen mit echten Gruppen und Spielen.

const NAME = 'E21 Leitstand';
let request: import('@playwright/test').APIRequestContext;
let kopf: string;
let bearerToken: string;
let id = '';

test.beforeAll(async ({ playwright }) => {
	request = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:8099' });
	await bereinigen(request);
	await neuesKonto(request, { name: 'e21', passwort: 'e21-passwort' });
	await request.post('/api/test/reset');
	await request.post('/api/test/speicher', { data: { aktiv: true } });
	kopf = await bearer(request, 'e21', 'e21-passwort');
	bearerToken = kopf.slice(7);
	await turnierAnlegen(request, NAME, {
		datum: '2027-01-21', tische: 4,
		konkurrenzen: [
			{ name: 'HE', art: 'einzel', geschlecht: 'm' },
			{ name: 'DE', art: 'einzel', geschlecht: 'w' },
		],
	});
});

test.afterAll(async () => {
	await phpAufraeumen(request, id);
	await request.dispose();
});

test.beforeEach(async ({ page }) => {
	const res = await api(request, 'POST', '/turniere', kopf, {
		name: NAME, datum: '2027-01-21', tische: 4,
		konkurrenzen: [
			{ name: 'HE', art: 'einzel', geschlecht: 'm', runden: [{ typ: 'liste' }] },
			{ name: 'DE', art: 'einzel', geschlecht: 'w', runden: [{ typ: 'liste' }] },
		],
	});
	expect(res.status()).toBe(201);
	id = (await res.json()).id;
	for (const k of [1, 2]) {
		const geschlecht = k === 1 ? 'm' : 'w';
		const spieler = ['Anna', 'Bert', 'Clara', 'David', 'Eva', 'Fritz', 'Greta', 'Hans'].map((name, i) => ({
			name: `${name} ${k === 1 ? 'Herren' : 'Damen'}`, geschlecht,
			verein: `TTC ${String.fromCharCode(65 + i)}`, geburtsjahr: 1990,
		}));
		await api(request, 'POST', `/turniere/${id}/meldungen`, kopf, { action: 'anmelden', konkurrenz: k, spieler });
		const z = await (await api(request, 'GET', `/turniere/${id}/zustand`)).json();
		const ids = z.konkurrenzen.find((x: { id: number }) => x.id === k).spielerReihe;
		await api(request, 'POST', `/turniere/${id}/meldungen`, kopf, { action: 'zulassen', konkurrenz: k, spieler: ids });
		const frisch = await (await api(request, 'GET', `/turniere/${id}/zustand`)).json();
		await api(request, 'POST', `/turniere/${id}/spiele`, kopf, { action: 'runde_starten', konkurrenz: k, runde: 0, stand: frisch.stand });
	}
	await api(request, 'POST', `/turniere/${id}/tische`, kopf, { action: 'auto' });
	await page.addInitScript(([w, k]) => localStorage.setItem(w, k), ['tt-konto-token', bearerToken]);
	await page.goto(`#/t/${id}/leitstand`);
	await expect(page.getByRole('heading', { name: NAME, exact: true })).toBeVisible();
});

test.afterEach(async () => {
	await phpAufraeumen(request, id);
});

test('Leitstand: Namen in globaler Leiste, Status und beide Konkurrenzen sichtbar', async ({ page }) => {
	const breit = (page.viewportSize()?.width ?? 0) >= 1100;
	if (breit) {
		await expect(page.getByTestId('turniername-oben')).toHaveText(NAME);
		await expect(page.locator('main').getByRole('heading', { name: NAME, exact: true })).toHaveCount(0);
	} else {
		await expect(page.locator('main').getByRole('heading', { name: NAME, exact: true })).toBeVisible();
	}
	await expect(page.getByText('Postfach', { exact: true }).first()).toBeVisible();
	await expect(page.locator('main').getByRole('heading', { name: 'Leitstand', exact: true })).toHaveCount(breit ? 0 : 1);
	await expect(page.getByText('HE', { exact: true }).first()).toBeVisible();
	await expect(page.getByText('DE', { exact: true }).first()).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/21-leitstand.png', fullPage: true });
});

test('Konkurrenzen lassen sich aufklappen und zeigen Gruppen und Spiele', async ({ page }) => {
	await page.locator('.ls-karte').first().click();
	await expect(page.locator('.ls-gruppen .gruppe').first()).toBeVisible();
	await expect(page.locator('.ls-spiel').first()).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/21-leitstand-konkurrenz.png', fullPage: true });
});

test('Spielerliste einer Konkurrenz ist vom Leitstand erreichbar', async ({ page }) => {
	await page.locator('.ls-karte').first().click();
	await page.getByRole('button', { name: 'Spielerliste', exact: true }).first().click();
	await expect(page.getByText('Meldeliste', { exact: true })).toBeVisible();
	await expect(page.getByText('Anna Herren', { exact: true })).toBeVisible();
});

test('Zeitplan zeigt Uhrzeiten und Pausen', async ({ page }) => {
	await page.getByRole('tab', { name: /Zeitplan/ }).click();
	await expect(page.getByText('HE', { exact: true }).first()).toBeVisible();
	await expect(page.getByRole('table').first()).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/21-zeitplan.png', fullPage: true });
});

test('Zusammenfassung zeigt Zahlen zum Turnier', async ({ page }) => {
	await page.getByRole('tab', { name: /Zusammenfassung/ }).click();
	await expect(page.getByRole('table').first()).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/21-zusammenfassung.png', fullPage: true });
});

test('Kompakt-Schalter verkleinert die Schrift', async ({ page }) => {
	const knopf = page.getByRole('button', { name: 'Kompakt', exact: true });
	await knopf.click();
	await expect(knopf).toHaveAttribute('aria-pressed', 'true');
	const groesse = await page.locator('.leitstand').evaluate((e) => getComputedStyle(e).fontSize);
	expect(parseFloat(groesse)).toBeLessThan(16);
	await knopf.click();
	await expect(knopf).toHaveAttribute('aria-pressed', 'false');
});

test('Spalten lassen sich ein- und ausblenden', async ({ page }) => {
	const knopf = page.getByRole('button', { name: 'Spalten', exact: true });
	await knopf.click();
	const optionen = page.locator('.ls-spalten');
	await expect(optionen).toBeVisible();
	await optionen.getByLabel('Zuletzt aktiv', { exact: true }).uncheck();
	await expect(page.locator('.ls-spalte-aktiv')).toHaveCount(0);
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/21-spalten.png', fullPage: true });
	await optionen.getByLabel('Zuletzt aktiv', { exact: true }).check();
	await knopf.click();
	await expect(optionen).toBeHidden();
});

test('Nach erneutem Laden sind Leitstand-Darstellung und Filter erhalten', async ({ page }) => {
	await page.getByRole('button', { name: 'Kompakt', exact: true }).click();
	await page.getByRole('button', { name: 'Spalten', exact: true }).click();
	await page.getByLabel('Zuletzt aktiv', { exact: true }).uncheck();
	await page.getByRole('button', { name: 'Spalten', exact: true }).click();
	await page.locator('.ls-filter-name').fill('HE');
	await expect(page.locator('.ls-karte')).toHaveCount(1);
	await page.reload();
	await expect(page.getByRole('heading', { name: NAME, exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Kompakt', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('.ls-filter-name')).toHaveValue('HE');
	await page.getByRole('button', { name: 'Spalten', exact: true }).click();
	await expect(page.getByLabel('Zuletzt aktiv', { exact: true })).not.toBeChecked();
});
