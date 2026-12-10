import { test, expect } from '@playwright/test';
import { bereinigen, turnierAnlegen, api, phpAufraeumen, bearer } from './helfer';

// Sichtprüfung Leitstand: 3 Konkurrenzen (Liste laufend, Gruppen mit Endrunde,
// K.o.) mit Ergebnissen, anstehenden Spielen und Hinweisen.

const NAME = 'Sicht Leitstand';
let request: import('@playwright/test').APIRequestContext;
let kopf: string;
let bearerToken: string;
let id = '';

async function melden(k: number, namen: string[], geschlecht: string) {
	await api(request, 'POST', `/turniere/${id}/meldungen`, kopf, {
		action: 'anmelden', konkurrenz: k,
		spieler: namen.map((name, i) => ({
			name, geschlecht, verein: `TTC ${String.fromCharCode(65 + i)}`, geburtsjahr: 1990,
		})),
	});
	const z = await (await api(request, 'GET', `/turniere/${id}/zustand`)).json();
	const ids = z.konkurrenzen.find((x: { id: number }) => x.id === k).spielerReihe;
	await api(request, 'POST', `/turniere/${id}/meldungen`, kopf, {
		action: 'zulassen', konkurrenz: k, spieler: ids,
	});
}

async function starten(k: number) {
	const z = await (await api(request, 'GET', `/turniere/${id}/zustand`)).json();
	await api(request, 'POST', `/turniere/${id}/spiele`, kopf, {
		action: 'runde_starten', konkurrenz: k, runde: 0, stand: z.stand,
	});
}

test('Leitstand mit laufenden Konkurrenzen', async ({ page }) => {
	test.setTimeout(120000);
	request = await test.info().playwright.request.newContext({ baseURL: 'http://127.0.0.1:8099' });
	await bereinigen(request);
	await request.post('/api/test/reset');
	await request.post('/api/test/speicher', { data: { aktiv: true } });
	kopf = await bearer(request);
	bearerToken = kopf.slice(7);
	await turnierAnlegen(request, NAME, { datum: '2027-02-01', tische: 6 });
	const res = await api(request, 'POST', '/turniere', kopf, {
		name: NAME, datum: '2027-02-01', tische: 6,
		startzeit: '2027-02-01T09:00:00', spielminuten: 12, wechselminuten: 3,
		konkurrenzen: [
			{ name: 'Herren A', art: 'einzel', geschlecht: 'm', kategorie: 0, runden: [{ typ: 'liste' }] },
			{ name: 'Damen', art: 'einzel', geschlecht: 'w', kategorie: 0, runden: [{ typ: 'liste' }] },
			{ name: 'Herren B', art: 'einzel', geschlecht: 'm', kategorie: 0, runden: [{ typ: 'liste' }] },
		],
	});
	expect(res.status()).toBe(201);
	id = (await res.json()).id;
	await melden(1, ['Aal, Anton', 'Berg, Ben', 'Dahl, Dirk', 'Ebert, Erik', 'Falk, Finn', 'Graf, Tim'], 'm');
	await melden(2, ['Aal, Anna', 'Berg, Bente', 'Dahl, Dora', 'Ebert, Elin', 'Falk, Freya', 'Graf, Gesa'], 'w');
	await melden(3, ['Hahn, Hauke', 'Ihm, Ingo', 'Jost, Jan', 'Kahl, Kai', 'Lang, Lars', 'Mahrt, Mats'], 'm');
	await starten(1);
	await starten(2);
	await starten(3);
	// Einige Ergebnisse eintragen, damit Listenstände und Uhrzeiten sichtbar werden.
	const z = await (await api(request, 'GET', `/turniere/${id}/zustand`)).json();
	for (const s of z.spiele.filter((x: { satz1: unknown }) => x.satz1 === null).slice(0, 8)) {
		await api(request, 'POST', `/turniere/${id}/spiele`, kopf, {
			action: 'ergebnis', spiel: s.id, saetze: [{ a: 11, b: 7 }, { a: 9, b: 11 }, { a: 11, b: 5 }],
		});
	}
	await api(request, 'POST', `/turniere/${id}/tische`, kopf, { action: 'auto' });
	await page.addInitScript(([w, k]) => localStorage.setItem(w, k), ['tt-konto-token', bearerToken]);
	await page.goto(`#/t/${id}/leitstand`);
	await expect(page.getByRole('heading', { name: NAME, exact: true })).toBeVisible();
	const breit = (page.viewportSize()?.width ?? 0) >= 1100;
	const schmal = (page.viewportSize()?.width ?? 0) <= 600;
	const ablage = page.getByTestId('kopf-ablage');
	const marke = page.locator('header .marke');
	const ablageRechtsVonMarke = async () => {
		const a = await ablage.boundingBox();
		const m = await marke.boundingBox();
		expect(a && m && a.x >= m.x + m.width - 1 && Math.abs(a.y - m.y) < 44).toBeTruthy();
	};
	await expect(ablage.getByText('Verbunden', { exact: true })).toBeVisible();
	if (breit) {
		await expect(page.getByTestId('turniername-oben')).toHaveText(NAME);
		await expect(page.locator('main h1')).toHaveCount(0);
	} else {
		await expect(page.locator('main h1')).toHaveText(NAME);
		await expect(page.getByTestId('turniername-oben')).toHaveCount(0);
	}
	if (schmal) {
		const a = await ablage.boundingBox();
		const m = await marke.boundingBox();
		expect(a && m && a.y >= m.y + m.height - 1).toBeTruthy();
	} else {
		await ablageRechtsVonMarke();
	}
	await expect(page.locator('.ls-karte')).toHaveCount(3);
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/76-leitstand-ansicht.png', fullPage: true });
	await page.locator('.ls-karte').first().click();
	await expect(page.locator('.ls-gruppen .gruppe').first()).toBeVisible();
	await expect(page.locator('.ls-tabelle-gruppe').first()).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/76-leitstand-gruppe.png', fullPage: true });
	const spielerliste = page.getByRole('button', { name: 'Spielerliste', exact: true }).first();
	await expect(spielerliste).toBeVisible();
	if (breit) {
		const s = await spielerliste.boundingBox();
		const t = await page.locator('.ls-titel').first().boundingBox();
		expect(s && t && s.y < t.y).toBeTruthy();
	}
	await spielerliste.click();
	await expect(page.getByText('Meldeliste', { exact: true })).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/76-leitstand-spielerliste.png', fullPage: true });
	await page.getByRole('tab', { name: 'Zeitplan' }).click();
	await expect(page.locator('.zeitplan')).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/76-leitstand-zeitplan.png', fullPage: true });
	await page.getByRole('tab', { name: 'Zusammenfassung' }).click();
	await expect(page.locator('.zusammenfassung')).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/76-leitstand-zusammenfassung.png', fullPage: true });
	await phpAufraeumen(request, id);
	await request.dispose();
});
