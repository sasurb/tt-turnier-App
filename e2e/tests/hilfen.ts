import { expect, type Page, type Locator } from '@playwright/test';

export async function reiterSichtbarMachen(page: Page, name: string | RegExp) {
  const navigation = page.getByRole('navigation', { name: 'Bereiche' });
  const link = navigation.getByRole('link', { name, exact: true });
  const mehr = navigation.getByRole('button', { name: 'Mehr', exact: true });
  await expect(navigation).toBeVisible();
  if (!(await link.isVisible()) && await mehr.isVisible() && await mehr.getAttribute('aria-expanded') === 'false') {
    // Der Klick bleibt ein echter Nutzerschritt, ohne erzwungenes Scrollen während der Navigation.
    await mehr.scrollIntoViewIfNeeded();
    await expect(mehr).toBeInViewport();
    await mehr.click();
    await expect(mehr).toHaveAttribute('aria-expanded', 'true');
  }
  return link;
}

/**
 * Reiter „Tische“ öffnen. Ab 08.12.2026 steht er für Leitung und Helfer mit Spielaufruf nicht mehr im Menü (alles im
 * Leitstand), bleibt aber über die Adresse erreichbar – die älteren Tests nutzen ihn weiter so.
 */
export async function tischeOeffnen(page: Page) {
  await page.evaluate(() => { location.hash = location.hash.replace(/^(#\/t\/[^/]+).*$/, '$1/tische'); });
  await expect(page.getByTestId('tische')).toBeVisible();
}

export async function reiterOeffnen(page: Page, name: string | RegExp) {
  // Ab 09.12.2026: „Check-in“ / „Kasse & Check-in“ steht für die Leitung erst im Turnierbetrieb im Menü – vorher über die Adresse
  const navigation = page.getByRole('navigation', { name: 'Bereiche' });
  if (/Check-in|Kasse/.test(typeof name === 'string' ? name : name.source) && !(await navigation.getByRole('link', { name, exact: true }).count())) {
    await page.evaluate(() => { location.hash = location.hash.replace(/^(#\/t\/[^/]+).*$/, '$1/kasse'); });
    await expect(page.getByTestId('turnier-raster')).toHaveAttribute('data-bereich', 'kasse');
    await page.evaluate(() => scrollTo(0, 0));
    // offene ⓘ-Blasen schließen (ein Klick ins Menü hätte sie geschlossen)
    await page.keyboard.press('Escape');
    return;
  }
  const link = await reiterSichtbarMachen(page, name);
  await link.click();
  // Nebenreiter schließen das Menü sofort. Erst nach der Hash-Navigation ist der neue Reiter sichtbar.
  await expect(link).toHaveAttribute('aria-current', 'page');
}

/**
 * Angaben im Turnier, Ort und Tische setzen (seit 0.13 erster Punkt unter „Konkurrenzen“) und danach
 * zurück zu „Spieler“.
 */
export async function angabenSetzen(page: Page, f: { tische?: string; angaben?: string[] }) {
  await reiterOeffnen(page, 'Konkurrenzen');
  const angaben = page.getByTestId('abschnitt-angaben');
  await angaben.locator('summary').click();
  for (const a of f.angaben ?? []) await angaben.getByLabel(a, { exact: true }).check();
  if (f.tische) await angaben.getByLabel('Anzahl Tische').fill(f.tische);
  await angaben.getByRole('button', { name: 'Speichern' }).click();
  await expect(angaben.getByText('Gespeichert.')).toBeVisible();
  await reiterOeffnen(page, /^Teilnehmer/);
}

/** Karteireiter im Reiter „Teilnehmer“ (ab 0.21): „Alle Teilnehmer“, „Online-Anmeldungen“, „Teilnehmer je Konkurrenz“ */
export async function teilnehmerTab(page: Page, name: string | RegExp) {
  const tabs = page.getByRole('navigation', { name: 'Karteireiter Teilnehmer' });
  const link = tabs.getByRole('link', { name });
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
}

/** Ab 0.23: Namensform (Vorname/Nachname) der Leitstand-Spielerliste steht im Zahnrad */
export async function namensform(page: Page, form: 'Vorname' | 'Nachname') {
  await page.getByTestId('ls-zahnrad').click();
  await page.getByTestId('ls-namensform').getByRole('button', { name: form, exact: true }).click();
  await page.getByTestId('ls-menue').getByRole('button', { name: 'Fertig' }).click();
}

/**
 * Ab 0.25: „Startgeld an der Kasse kassieren“ unter „Einstellungen“ → „Kasse und Quittung“ einschalten. Ohne den Haken ist
 * ein Startgeld nur ein Hinweis (kein €-Knopf, keine Beträge, Quittungen und Siegprämien; Bereich heißt „Check-in“).
 */
export async function kassierenEinschalten(page: Page) {
  await reiterOeffnen(page, 'Einstellungen');
  const haken = page.getByTestId('startgeld-kassieren');
  await haken.scrollIntoViewIfNeeded();
  await haken.check();
  await expect(page.getByText('Startgeld wird kassiert.')).toBeVisible();
}

/** Ergebnisdialog auf Tastatur-Eingabe stellen (ab 08.12.2026 ist im Leitstand „Antippen“ Standard) */
export async function tastaturEingabe(dlg: Locator) {
  const m = dlg.getByTestId('eingabe-methode');
  if ((await m.textContent())?.trim() === 'Tastatur') await m.click();
}

/** Turnierdatum über die Einstellungen setzen (Ende optional, z. B. für Turniere über mehrere Tage) */
export async function turnierDatumSetzen(page: Page, start: string, ende: string | null = null) {
  await reiterOeffnen(page, 'Einstellungen');
  const form = page.locator('form.kopf-form');
  await form.getByTestId('turnier-datum').fill(start);
  if (ende) await form.getByTestId('turnier-enddatum').fill(ende);
  await form.getByRole('button', { name: 'Speichern' }).click();
}

/** Ab 09.12.2026: Bei mehreren Konkurrenzen erst den Karteireiter wählen, dann die Karte der Konkurrenz liefern */
export async function konkurrenzKarte(page: Page, name: string) {
  const tab = page.getByTestId('konk-reiter').getByRole('tab').filter({ hasText: name });
  if (await tab.count()) await tab.first().click();
  return page.getByTestId('konkurrenz').filter({ hasText: name });
}

/** Ab 09.12.2026: im Reiter „Teilnehmer je Konkurrenz“ den Karteireiter einer Konkurrenz wählen */
export async function teilnehmerKonkurrenz(page: Page, name: string) {
  const tab = page.getByTestId('tn-reiter').getByRole('tab').filter({ hasText: name });
  if (await tab.count()) await tab.first().click();
  return page.getByTestId('abschnitt-konkurrenz').filter({ hasText: name });
}
