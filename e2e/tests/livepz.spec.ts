import { test, expect, type Page, type Locator } from '@playwright/test';
import { bereinigen, turnierAnlegen, api, phpAufraeumen, bearer } from './helfer';

// Live-PZ auf Spielerliste und Leitstand: gleiche Daten, keine Simulation.

const NAME = 'Sicht Live-PZ';
let request: import('@playwright/test').APIRequestContext;
let kopf: string;
let bearerToken: string;
let id = '';

async function pzKarte(scope: Page | Locator) {
	const karte = scope.locator('.pz-live-karte').filter({ hasText: 'Live-PZ' }).first();
	await expect(karte).toBeVisible();
	return karte;
}

async function aufklappen(karte: Locator) {
	const d = karte.locator('xpath=ancestor::details[1]');
	if (await d.count()) {
		if ((await d.getAttribute('open')) === null) {
			const kopf = d.getByTestId('konkurrenz-kopf');
			const ziel = (await kopf.count()) ? kopf : d;
			await ziel.click();
		}
		await expect(d).toHaveAttribute('open', '');
	}
	return karte;
}

async function turnierStarten() {
	for (const [k, geschlecht, namen] of [
		[1, 'm', ['Adam', 'Bernd', 'Chris', 'David', 'Emil', 'Frank']],
		[2, 'w', ['Anna', 'Berta', 'Clara', 'Dora', 'Emma', 'Frieda']],
	] as const) {
		await api(request, 'POST', `/turniere/${id}/meldungen`, kopf, {
			action: 'anmelden', konkurrenz: k,
			spieler: namen.map((name, i) => ({
				name: `${name} Live`, geschlecht, verein: `TTC ${i + 1}`, geburtsjahr: 1990,
				angaben: { ttr: 1500 + i * 20 },
			})),
		});
		const z = await (await api(request, 'GET', `/turniere/${id}/zustand`)).json();
		const ids = z.konkurrenzen.find((x: { id: number }) => x.id === k).spielerReihe;
		await api(request, 'POST', `/turniere/${id}/meldungen`, kopf, {
			action: 'zulassen', konkurrenz: k, spieler: ids,
		});
		const frisch = await (await api(request, 'GET', `/turniere/${id}/zustand`)).json();
		await api(request, 'POST', `/turniere/${id}/spiele`, kopf, {
			action: 'runde_starten', konkurrenz: k, runde: 0, stand: frisch.stand,
		});
	}
	const z = await (await api(request, 'GET', `/turniere/${id}/zustand`)).json();
	for (const s of z.spiele.filter((x: { satz1: unknown }) => x.satz1 === null).slice(0, 6)) {
		await api(request, 'POST', `/turniere/${id}/spiele`, kopf, {
			action: 'ergebnis', spiel: s.id, saetze: [{ a: 11, b: 7 }, { a: 9, b: 11 }, { a: 11, b: 5 }],
		});
	}
	await api(request, 'POST', `/turniere/${id}/tische`, kopf, { action: 'auto' });
}

test('Live-PZ auf Spielerliste und Leitstand', async ({ page }) => {
	test.setTimeout(120000);
	request = await test.info().playwright.request.newContext({ baseURL: 'http://127.0.0.1:8099' });
	await bereinigen(request);
	await request.post('/api/test/reset');
	await request.post('/api/test/speicher', { data: { aktiv: true } });
	kopf = await bearer(request);
	bearerToken = kopf.slice(7);
	await turnierAnlegen(request, NAME, { datum: '2027-02-01', tische: 4 });
	const res = await api(request, 'POST', '/turniere', kopf, {
		name: NAME, datum: '2027-02-01', tische: 4,
		konkurrenzen: [
			{ name: 'Herren', art: 'einzel', geschlecht: 'm', kategorie: 0, runden: [{ typ: 'liste' }] },
			{ name: 'Damen', art: 'einzel', geschlecht: 'w', kategorie: 0, runden: [{ typ: 'liste' }] },
		],
	});
	expect(res.status()).toBe(201);
	id = (await res.json()).id;
	await turnierStarten();
	await page.addInitScript(([w, k]) => localStorage.setItem(w, k), ['tt-konto-token', bearerToken]);
	await page.goto(`#/t/${id}/angaben`);
	await expect(page.getByRole('heading', { name: NAME, exact: true })).toBeVisible();
	await page.locator('.konkurrenz-karte').first().getByTestId('konkurrenz-kopf').click();
	const spielerKarte = await pzKarte(page.locator('.konkurrenz-karte').first());
	await expect(spielerKarte).toHaveAttribute('data-live-pz', /\d+:\d+/);
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/77-livepz-spielerliste.png', fullPage: true });
	await page.goto(`#/t/${id}/leitstand`);
	await expect(page.getByRole('heading', { name: NAME, exact: true })).toBeVisible();
	await page.locator('.ls-karte').first().click();
	const leitstandKarte = await aufklappen(await pzKarte(page.locator('.ls-karte').first()));
	await expect(leitstandKarte).toHaveAttribute('data-live-pz', /\d+:\d+/);
	const liveText = await leitstandKarte.innerText();
	expect(liveText).toContain('Live-PZ');
	expect(liveText).toContain('Spieler');
	expect(liveText).toContain('Δ');
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/77-livepz-leitstand.png', fullPage: true });
	await page.getByRole('tab', { name: 'Spieler' }).click();
	const globalKarte = await aufklappen(await pzKarte(page));
	await expect(globalKarte).toHaveAttribute('data-live-pz', /\d+:\d+/);
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/77-livepz-spieler.png', fullPage: true });
	await phpAufraeumen(request, id);
	await request.dispose();
});

test('Leitstand ohne vollständige Durchschnittswerte nutzt verfügbare Differenzen', async ({ page }) => {
	test.setTimeout(120000);
	request = await test.info().playwright.request.newContext({ baseURL: 'http://127.0.0.1:8099' });
	await bereinigen(request);
	await request.post('/api/test/reset');
	await request.post('/api/test/speicher', { data: { aktiv: true } });
	kopf = await bearer(request);
	bearerToken = kopf.slice(7);
	await turnierAnlegen(request, NAME, { datum: '2027-02-01', tische: 2 });
	const res = await api(request, 'POST', '/turniere', kopf, {
		name: NAME, datum: '2027-02-01', tische: 2,
		konkurrenzen: [
			{ name: 'Herren', art: 'einzel', geschlecht: 'm', kategorie: 0, runden: [{ typ: 'liste' }] },
			{ name: 'Damen', art: 'einzel', geschlecht: 'w', kategorie: 0, runden: [{ typ: 'liste' }] },
		],
	});
	expect(res.status()).toBe(201);
	id = (await res.json()).id;
	await turnierStarten();
	await page.route('**/api/turniere/*/zustand**', async (route) => {
		const response = await route.fetch();
		const json = await response.json();
		json.konkurrenzen.find((x: { id: number }) => x.id === 1).durchschnittTTR = null;
		await route.fulfill({ response, json });
	});
	await page.addInitScript(([w, k]) => localStorage.setItem(w, k), ['tt-konto-token', bearerToken]);
	await page.goto(`#/t/${id}/leitstand`);
	await expect(page.getByRole('heading', { name: NAME, exact: true })).toBeVisible();
	await page.locator('.ls-karte').first().click();
	const karte = await aufklappen(await pzKarte(page.locator('.ls-karte').first()));
	await expect(karte).toHaveAttribute('data-live-pz', /\d+:\d+/);
	await expect(karte).toContainText('Konkurrenzschnitt teilweise');
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/77-livepz-teilweise.png', fullPage: true });
	await phpAufraeumen(request, id);
	await request.dispose();
});
