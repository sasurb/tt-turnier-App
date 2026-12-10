import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import { bereinigen, turnierAnlegen, api, phpAufraeumen, bearer } from './helfer';

// E11: Konkurrenz anlegen (Einzel/Doppel, Altersklassen, Geschlecht, Begrenzungen,
// Klassen-Schnelleingabe, Endrunde-Freilose) und anmelden (lokal wie online).

const NAME = 'E11 Konkurrenzen';
let request: APIRequestContext;
let kopf: string;
let id = '';
let token = '';
let bearerToken = '';

async function obersteKarteAufklappen(page: Page) {
	const erste = page.locator('.inhalt-konkurrenzen > .konkurrenz-karte').first();
	await expect(erste).toBeVisible();
	if ((await erste.getAttribute('open')) === null) {
		await erste.getByTestId('konkurrenz-kopf').click();
	}
	await expect(erste).toHaveAttribute('open', '');
}

test.beforeAll(async ({ playwright }) => {
	request = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:8099' });
	await bereinigen(request);
	await request.post('/api/test/reset');
	await request.post('/api/test/speicher', { data: { aktiv: true } });
	await turnierAnlegen(request, NAME, {
		datum: '2027-01-11',
		konkurrenzen: [{ name: 'HE', art: 'einzel', geschlecht: 'm', runden: [] }],
	});
	kopf = await bearer(request);
	bearerToken = kopf.slice(7);
});

test.afterAll(async () => {
	await phpAufraeumen(request, id);
	await request.dispose();
});

test.beforeEach(async ({ page }) => {
	const res = await api(request, 'POST', '/turniere', kopf, {
		name: NAME, datum: '2027-01-11',
		konkurrenzen: [{ name: 'HE', art: 'einzel', geschlecht: 'm', runden: [] }],
	});
	expect(res.status()).toBe(201);
	const t = await res.json();
	id = t.id;
	token = t.token;
	await page.addInitScript(([w, k]) => localStorage.setItem(w, k), ['tt-konto-token', bearerToken]);
	await page.goto(`#/t/${id}/angaben`);
	await expect(page.getByRole('heading', { name: NAME, exact: true })).toBeVisible();
});

test.afterEach(async () => {
	await phpAufraeumen(request, id);
});

test('Angaben erscheinen als erster Punkt unter Konkurrenzen', async ({ page }) => {
	const erste = page.locator('.inhalt-konkurrenzen > *').first();
	await expect(erste).toHaveAttribute('data-testid', 'turnierangaben-konkurrenzen');
	await expect(erste.getByRole('heading', { name: 'Angaben im Turnier' })).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/e11-konkurrenzen-angaben.png', fullPage: true });
});

test('Kurzformen, Kategorien und Umfang beeinflussen die erzeugte Konkurrenz', async ({ page }) => {
	const anlegen = page.locator('.konkurrenz-anlegen');
	await anlegen.locator('input').first().fill('mU11');
	await anlegen.getByRole('button', { name: 'Prüfen' }).click();
	await expect(anlegen.getByText('mU11 · Herren · Einzel · Durchgehende Liste')).toBeVisible();
	await expect(anlegen.getByText('minimale Spieldaten', { exact: false })).toBeVisible();
	await expect(anlegen.locator('select[name="kategorie"]')).toHaveValue('0');
	await anlegen.locator('select[name="kategorie"]').selectOption('1');
	await anlegen.getByLabel('Spieler begrenzen').check();
	await anlegen.locator('input[type="number"]').fill('12');
	await anlegen.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
	await expect(page.locator('.inhalt-konkurrenzen').getByText('mU11 · Herren · Einzel · Qualifikation')).toBeVisible();
	await expect(page.locator('.inhalt-konkurrenzen').getByText('Begrenzung: 12 Spieler')).toBeVisible();
	await page.screenshot({ path: test.info().project.use.screenshotPath + '/e11-konkurrenz-kurzform.png', fullPage: true });
});

test('Schnellvorlage Bambini legt zwei Altersklassen gleichzeitig an', async ({ page }) => {
	await page.getByRole('button', { name: 'Bambini U9/U11' }).click();
	await expect(page.locator('.inhalt-konkurrenzen').getByText('mU9 · Herren · Einzel · Durchgehende Liste')).toBeVisible();
	await expect(page.locator('.inhalt-konkurrenzen').getByText('mU11 · Herren · Einzel · Durchgehende Liste')).toBeVisible();
});

test('Gruppenrunde mit Endrunde: automatisch erzeugte Freilose werden angezeigt', async ({ page }) => {
	const anlegen = page.locator('.konkurrenz-anlegen');
	await anlegen.locator('input').first().fill('HE Gruppen');
	await anlegen.getByRole('button', { name: 'Prüfen' }).click();
	await anlegen.locator('select[name="kategorie"]').selectOption('3');
	await anlegen.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
	const karte = page.locator('.konkurrenz-karte').filter({ hasText: 'HE Gruppen' });
	await expect(karte.getByText('Gruppenrunde (3er/4er) + Endrunde')).toBeVisible();
	await karte.getByTestId('konkurrenz-kopf').click();
	await expect(karte.getByText(/automatische Freilose/i)).toBeVisible();
});

test('Spieler lokal anmelden und für die Meldeliste zulassen', async ({ page }) => {
	await page.evaluate((t) => {
		localStorage.setItem('tt-turniere', JSON.stringify({
			stand: 1,
			turniere: [{ id: (JSON.parse(localStorage.getItem('tt-test-id') ?? '""') || ''), token: t, name: 'E11', stand: 0, zustand: { spieler: [], spielerReihe: [], paarReihe: [] } }],
		}));
	}, token);
	// Lokale Anmeldung verwendet die bestehende Meldungsschnittstelle mit gültigem Eintragstoken.
	const karte = page.locator('.konkurrenz-karte').filter({ hasText: 'HE' }).first();
	await karte.getByTestId('konkurrenz-kopf').click();
	await expect(karte.getByRole('button', { name: 'Spieler anmelden' })).toBeDisabled();
	await karte.getByRole('button', { name: 'Angaben' }).click();
	await karte.getByLabel('TTR', { exact: true }).check();
	await karte.getByRole('button', { name: 'Angaben speichern' }).click();
	await expect(karte.getByText('Gespeichert.')).toBeVisible();
	const res = await api(request, 'POST', `/turniere/${id}/meldungen`, kopf, {
		action: 'anmelden', konkurrenz: 1,
		spieler: [{ name: 'Lokal E11', geschlecht: 'm', verein: 'TTC Test', geburtsjahr: 2010, angaben: { ttr: 1500 } }],
	});
	expect(res.ok()).toBeTruthy();
	await page.reload();
	await expect(page.getByRole('heading', { name: NAME, exact: true })).toBeVisible();
	const neu = page.locator('.konkurrenz-karte').filter({ hasText: 'HE' }).first();
	await neu.getByTestId('konkurrenz-kopf').click();
	await expect(neu.getByText('Lokal E11')).toBeVisible();
});

test('Meldeliste lässt sich über die obere Karte auf- und zuklappen', async ({ page }) => {
	await obersteKarteAufklappen(page);
	const karte = page.locator('.konkurrenz-karte').filter({ hasText: 'HE' }).first();
	await expect(karte.getByText('Meldeliste')).toBeVisible();
	await karte.getByTestId('konkurrenz-kopf').click();
	await expect(karte.getByText('Meldeliste')).toBeHidden();
});
