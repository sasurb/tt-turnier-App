import { expect, test, type Locator, type Page } from '@playwright/test';
import { angabenSetzen, reiterOeffnen, namensform, kassierenEinschalten, tischeOeffnen, tastaturEingabe, turnierDatumSetzen } from './hilfen';
import { mkdirSync } from 'node:fs';

/**
 * 0.19 Leitstand: Tische in Reihen, Konkurrenz je Tisch, Aufruf per „Auf Tisch …“ und Ziehen, Spielzettel-Ablauf
 * (Start, Spielende, Ergebnis später), Pause, Spielerliste mit Sortierung und Farbfilter, Automatik.
 * Einzelgerät-Betrieb (ohne Server), auf Handy, Tablet und PC.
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
  const zuKlein = await bereich.locator('button:visible:not(.knopf-hilfe), select:visible, a.knopf:visible, input[type=search]:visible').evaluateAll((els) =>
    els
      .filter((e) => {
        const r = e.getBoundingClientRect();
        // unsichtbare Auswahl über dem Kürzel: Ziel ist das umgebende Feld (44 px)
        if ((e as HTMLElement).closest('.kwahl')) return false;
        // Beleg-Automatik: der Rahmen (.auto) mit Schalter und ⓘ ist 44 px hoch (unten geprüft)
        if ((e as HTMLElement).closest('.auto')) return false;
        // Auf Wunsch (07.12.2026) kleinere Knöpfe in der Spielerliste: sichtbar mind. 36 px, Antippfläche 44 px (unten geprüft)
        if ((e as HTMLElement).closest('.sp-knoepfe')) return false;
        return r.height > 0 && r.height < 44;
      })
      .map((e) => `${e.tagName} ${(e.textContent ?? '').trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(zuKlein, 'Touch-Ziele unter 44 px').toEqual([]);
  const sonder = await bereich.locator('.auto:visible, .sp-knoepfe button:visible').evaluateAll((els) =>
    els
      .filter((e) => {
        const r = e.getBoundingClientRect();
        const mind = e.classList.contains('auto') ? 44 : 36;
        return r.height > 0 && r.height < mind - 0.5;
      })
      .map((e) => `${e.className} ${Math.round(e.getBoundingClientRect().height)}px`),
  );
  expect(sonder, 'Beleg-Automatik 44 px, kleine Knöpfe der Spielerliste mind. 36 px').toEqual([]);
  // Die Fläche zum Antippen der kleinen Knöpfe reicht 4 px über den sichtbaren Knopf hinaus
  const kleine = bereich.locator('.sp-knoepfe button:visible');
  if ((await kleine.count()) > 0) {
    const ueberstand = await kleine.first().evaluate((e) => {
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = e.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top - 3) === e;
    });
    expect(ueberstand, 'Antippfläche der kleinen Knöpfe reicht über den Rand hinaus').toBe(true);
  }
}

async function turnierAnlegen(page: Page, mitStartgeld = false) {
  await page.route(/api\/index\.php/, (r) => r.abort());
  await page.goto('./');
  await page.getByTestId('neues-turnier').click();
  await page.getByLabel('Name des Turniers').fill('Hallencup');
  await page.getByLabel(/^Dein Name/).fill('Sascha');
  await page.getByRole('button', { name: 'Turnier anlegen' }).click();
  await angabenSetzen(page, { tische: '4' });
  if (mitStartgeld) {
    await kassierenEinschalten(page);
    await reiterOeffnen(page, /^Teilnehmer/);
  }
  await page.getByRole('button', { name: '+ Neuer Teilnehmer' }).click();
  const spieler: [string, string, string][] = [
    ['Arne', 'Asmussen', 'TTC Husum'],
    ['Bernd', 'Brandt', 'TSV Flensburg'],
    ['Carl', 'Clausen', 'TTC Husum'],
    ['Dirk', 'Dahl', 'SV Schleswig'],
    ['Eva', 'Ehlers', 'TSV Flensburg'],
    ['Frida', 'Friis', 'SV Schleswig'],
    ['Gesa', 'Groth', 'TTC Husum'],
  ];
  for (const [v, n, ve] of spieler) {
    await page.getByLabel('Vorname').fill(v);
    await page.getByLabel('Nachname').fill(n);
    await page.getByLabel('Verein', { exact: true }).fill(ve);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(page.getByText(`${v} ${n} ✓`)).toBeVisible();
  }
  await reiterOeffnen(page, 'Konkurrenzen');
  for (const [name, kuerzel, wer] of [
    ['Herren A', '', ['Arne Asmussen', 'Bernd Brandt', 'Carl Clausen', 'Dirk Dahl']],
    ['Damen', 'D', ['Eva Ehlers', 'Frida Friis', 'Gesa Groth']],
  ] as const) {
    const neu = page.getByRole('button', { name: '+ Neue Konkurrenz' });
    if (await neu.isVisible()) await neu.click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    if (kuerzel) await page.getByTestId('kuerzel').fill(kuerzel);
    await page.getByLabel(/Jeder gegen jeden/).check();
    if (mitStartgeld) await page.getByTestId('startgeld').fill('8');
    await page.getByRole('button', { name: 'Konkurrenz anlegen' }).click();
    const konk = page.getByTestId('konkurrenz').filter({ hasText: name }).last();
    for (const n of wer) await konk.getByRole('checkbox', { name: n }).check();
    await konk.getByRole('button', { name: 'Auslosen' }).click();
    page.once('dialog', (d) => void d.accept());
    await konk.getByTestId('starten').click();
    await expect(konk.getByText('Gruppenphase')).toBeVisible();
    await page.goto(page.url().replace(/#\/t\/([^/]+)\/.*/, '#/t/$1/konkurrenzen'));
  }
}

test('0.19 Leitstand: Tische, Spielzettel-Ablauf, Pause, Spielerliste, Konkurrenz je Tisch, Automatik', async ({ page }) => {
  const fehler: string[] = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await turnierAnlegen(page);
  await reiterOeffnen(page, /Check-in|Kasse/);
  const checkin = page.getByTestId('kasse-liste');
  for (const name of ['Frida', 'Gesa']) {
    await checkin.locator('li.zeile').filter({ hasText: name }).getByTestId('checkin').click();
  }
  const handy = (page.viewportSize()?.width ?? 0) < 700;
  const breit = (page.viewportSize()?.width ?? 0) >= 1100;

  await reiterOeffnen(page, 'Leitstand');
  const ls = page.getByTestId('leitstand');
  await expect(ls).toBeVisible();
  const kennzahlen = ls.getByTestId('ls-kennzahlen');
  await expect(kennzahlen.locator('progress')).toHaveAttribute('value', '0');
  await expect(kennzahlen.locator('progress')).toHaveAttribute('max', '9');
  await expect(kennzahlen.getByText('Ergebniskonflikte')).toHaveCount(0);
  await expect(ls.getByTestId('ls-tisch-1').getByTestId('tischflaeche').locator('.nr')).toHaveCount(0);
  const betriebsSpalten = () => ls.getByTestId('ls-betrieb').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  if (breit) {
    const viewport = page.viewportSize()!;
    const spielerliste = ls.getByTestId('ls-liste-umschalten');
    // ab 07.12.2026 feste Aufteilung: Spielerliste | Tische | offene Spiele – auch mit sichtbarer Liste nebeneinander
    await page.setViewportSize({ width: 1400, height: viewport.height });
    await expect.poll(betriebsSpalten).toBe(2);
    const liste = await ls.getByTestId('ls-spielerliste').boundingBox();
    const betrieb = await ls.getByTestId('ls-betrieb').boundingBox();
    expect(liste!.x + liste!.width).toBeLessThanOrEqual(betrieb!.x + 1);
    expect(await ls.getByTestId('ls-spiele-scroll').evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
    await spielerliste.click();
    await expect.poll(betriebsSpalten).toBe(2);
    await bild(page, 'backlog7-leitstand-nebeneinander');
    await spielerliste.click();
    await page.setViewportSize(viewport);
  } else {
    await expect.poll(betriebsSpalten).toBe(1);
  }
  await expect(kennzahlen.locator('dl > div').filter({ hasText: 'Freie Tische' }).locator('dd')).toHaveText('4');
  // Spalten je Konkurrenz mit offenen Spielen, Kürzel vorgeschlagen bzw. eingestellt
  const herren = ls.getByTestId(/^ls-spalte-/).filter({ hasText: 'Herren A' });
  const damen = ls.getByTestId(/^ls-spalte-/).filter({ hasText: 'Damen' });
  await expect(herren.getByRole('heading')).toHaveText('Herren A (HA)');
  await expect(damen.getByRole('heading')).toHaveText('Damen (D)');
  await expect(herren.getByTestId('ls-spiel')).toHaveCount(6);
  await expect(damen.getByTestId('ls-spiel')).toHaveCount(3);
  await herren.locator('summary').click();
  await expect(herren.getByTestId('ls-spiel').first()).toBeHidden();
  await expect(damen.getByTestId('ls-spiel').first()).toBeVisible();
  await herren.locator('summary').click();
  await expect(herren.getByTestId('ls-spiel').first()).toBeVisible();
  const uebersicht = kennzahlen.locator('summary');
  await uebersicht.click();
  await expect(kennzahlen.locator('dl')).toBeHidden();
  await expect(kennzahlen.locator('progress')).toBeVisible();
  await uebersicht.click();
  await layoutPruefen(page, ls);
  await bild(page, '70-leitstand-start');
  // Direkt geladen (Neuladen bzw. Turnier ohne Reiter öffnen): am PC ist der Leitstand der Einstieg der Leitung
  await page.reload();
  await expect(page.getByTestId('leitstand')).toBeVisible();
  await page.goto(page.url().replace(/(#\/t\/[^/]+)\/.*/, '$1'));
  if (breit) await expect(page.getByTestId('leitstand')).toBeVisible();
  else await expect(page.getByRole('navigation', { name: 'Bereiche' }).getByRole('link', { name: 'Spiele', exact: true })).toHaveAttribute('aria-current', 'page');
  await reiterOeffnen(page, 'Leitstand');

  // Spielerliste: auf schmalen Geräten erst einblenden; Sortierung nach Verein mit Farbfilter
  const liste = ls.getByTestId('ls-spielerliste');
  if (!breit) await ls.getByTestId('ls-liste-umschalten').click();
  await expect(liste).toBeVisible();
  await expect(liste.getByTestId('ls-spieler')).toContainText('TTC Husum (3)');
  await liste.getByRole('button', { name: 'Verfügbarkeit planen: Gesa G.' }).click();
  const verfuegbar = page.getByRole('dialog', { name: 'Verfügbarkeit: Gesa Groth' });
  await expect(verfuegbar).toBeVisible();
  await verfuegbar.getByRole('button', { name: 'Speichern' }).click();
  await expect(liste.locator('.sp').filter({ hasText: 'Gesa G.' })).toContainText('Verfügbar ab');
  await expect(damen.getByText(/Geplant ab: Gesa G./).first()).toBeVisible();
  await liste.getByRole('button', { name: 'Verfügbarkeit planen: Gesa G.' }).click();
  await verfuegbar.getByRole('button', { name: 'Planung entfernen' }).click();
  await expect(liste.locator('.sp').filter({ hasText: 'Gesa G.' })).not.toContainText('Verfügbar ab');
  await liste.getByRole('button', { name: 'SV Schleswig – nur diese zeigen' }).click();
  await expect(liste.locator('.sp')).toHaveCount(2);
  await liste.getByRole('button', { name: 'Alle', exact: true }).click();
  await expect(liste.locator('.sp')).toHaveCount(7);
  await liste.getByRole('button', { name: 'A–Z' }).click();
  await namensform(page, 'Nachname');
  await expect(liste.locator('.sp-name').first()).toHaveText('Asmussen A.'); // ab 0.27 Kurzform
  await liste.getByRole('button', { name: 'Gruppe', exact: true }).click();
  await expect(liste.getByTestId('ls-spieler')).toContainText('Herren A (4)');

  // Tisch 4 bekommt die Damen (nur Leitung): Kürzel auf der Kachel
  const t4 = ls.getByTestId('ls-tisch-4');
  await t4.getByTestId('ls-tisch-konkurrenz-4').selectOption({ label: 'Damen' });
  await expect(t4.locator('.kwahl')).toContainText('D');
  await expect(t4).toContainText('Wartet auf Damen');

  // Spiel über „Auf Tisch …“ an Tisch 1 → gelb aufgerufen mit Start/Zurück
  const erstes = herren.getByTestId('ls-spiel').first();
  const namen = (await erstes.locator('.nm').allTextContents()).map((x) => x.trim());
  await erstes.getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
  // Ab 08.12.2026 (mehrere Konkurrenzen): Konkurrenz des Spiels oben im Band, farbiger Rahmen an Kachel und offenen Spielen,
  // Auswahl „Bevorzugt“ zwischen Tischgrafik und den Knöpfen Start/Zurück
  {
    const k1 = ls.getByTestId('ls-tisch-1');
    await expect(k1.getByTestId('ls-tisch-ort-1')).toBeVisible();
    await expect(k1.getByTestId('ls-tisch-ort-1')).toHaveAttribute('title', /^Herren A/);
    await expect(k1).toHaveClass(/\bmit-kfarbe\b/);
    await expect(herren.getByTestId('ls-spiel').first()).toHaveClass(/\bmit-kfarbe\b/);
    const lage = await k1.evaluate((el) => {
      const ort = el.querySelector('.band .kkurz')!.getBoundingClientRect();
      const status = el.querySelector('.band .status')!.getBoundingClientRect();
      const grafik = el.querySelector('.koerper > :first-child')!.getBoundingClientRect();
      const wahl = el.querySelector('.koerper .kwahl')!.getBoundingClientRect();
      const knopf = el.querySelector('.knoepfe')!.getBoundingClientRect();
      return { ortUeberStatus: ort.bottom <= status.top + 1, wahlUnterGrafik: wahl.top >= grafik.bottom - 1, wahlUeberKnoepfen: wahl.bottom <= knopf.top + 1 };
    });
    expect(lage).toEqual({ ortUeberStatus: true, wahlUnterGrafik: true, wahlUeberKnoepfen: true });
    const farben = await ls.evaluate((el) => [...el.querySelectorAll('.kachel.mit-kfarbe')].map((k) => getComputedStyle(k).getPropertyValue('--kfarbe')));
    expect(new Set(farben).size, 'Herren A und Damen in verschiedenen Farben').toBeGreaterThanOrEqual(2);
  }
  const t1 = ls.getByTestId('ls-tisch-1');
  await expect(t1).toHaveClass(/\bauf\b/);
  await expect(t1).toContainText('Aufgerufen');
  await expect(t1.getByTestId('tischflaeche')).toHaveClass(/aufgerufen/);
  const beginn = t1.getByTestId('ls-seit-1');
  const ende = t1.getByTestId('ls-tisch-prognose-1');
  await expect(ende).toHaveText(/^Ende ca\. \d{2}:\d{2}$/);
  await expect(ende).toHaveAttribute('title', /^Voraussichtlich frei ab/);
  await expect(beginn).toHaveCSS('font-weight', '700');
  await expect(ende).toHaveCSS('font-weight', '400');
  // Seit 07.12.2026: „aufgerufen seit …“ in einer Zeile, darunter in einer eigenen Zeile das voraussichtliche Ende
  await expect(beginn).toHaveCSS('text-align', 'center');
  await expect(ende).toHaveCSS('text-align', 'center');
  expect(await t1.getByTestId('tischflaeche').locator('.zeit').count()).toBe(1);
  const position = await t1.getByTestId('tischflaeche').locator('.zeit').evaluate(el => {
    const bel = el.querySelector('.beginn') as HTMLElement;
    const b = bel.getBoundingClientRect();
    const e = el.querySelector('.ende')!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const zeile = parseFloat(getComputedStyle(bel).lineHeight);
    return {
      untereinander: b.bottom <= e.top + 1,
      ineinerZeile: b.height <= zeile * 1.2,
      nichtAbgeschnitten: bel.scrollWidth <= bel.clientWidth + 1,
      innen: e.right <= r.right + 1 && b.left >= r.left - 1,
    };
  });
  expect(position).toEqual({ untereinander: true, ineinerZeile: true, nichtAbgeschnitten: true, innen: true });
  // Kacheln zeigen „Vorname N.“ (ab 0.21)
  for (const n of namen) await expect(t1).toContainText(n.replace(/^(\S+) (\S).*$/, '$1 $2.'));
  await expect(page.getByTestId('ls-meldung')).toContainText('Tisch 1:');
  await expect(herren.getByTestId('ls-spiel')).toHaveCount(5);
  // Spiele der aufgerufenen Spieler sind grau und gesperrt
  await expect(herren.getByTestId('ls-spiel').filter({ hasText: 'ist an Tisch 1 aufgerufen' })).toHaveCount(4);
  await layoutPruefen(page, ls);
  await bild(page, '71-leitstand-aufgerufen');

  // Start (Spielzettel ausgegeben) → rot; Spielende → Tisch frei, Ergebnis fehlt
  await t1.getByTestId('ls-start-1').click();
  await expect(t1).toHaveClass(/\blauf\b/);
  await expect(t1.getByTestId('tischflaeche')).toContainText(/läuft/);
  await expect(liste.getByText('Spielt an Tisch 1').first()).toBeVisible();
  await t1.getByTestId('ls-ende-1').click();
  await expect(t1).toHaveClass(/\bfrei\b/);
  await expect(page.getByTestId('ls-tab-ergebnisse')).toHaveText('Ergebnisse eintragen (1 fehlt)');
  await page.getByTestId('ls-tab-ergebnisse').click();
  const fehlt = ls.getByTestId('ls-fehlt');
  await expect(fehlt).toHaveCount(1);
  await expect(fehlt).toContainText('Tisch 1');
  await layoutPruefen(page, ls);
  await bild(page, '72-leitstand-ergebnis-fehlt');
  await fehlt.getByRole('button', { name: 'Ergebnis eintragen' }).click();
  const dlg = page.getByRole('dialog');
  await tastaturEingabe(dlg);
  for (const sz of [1, 2, 3]) {
    await dlg.getByTestId(`satz-${sz}`).getByRole('radio').first().click();
    await dlg.getByLabel(`Punkte des Verlierers Satz ${sz}`).fill('8');
  }
  await dlg.getByRole('button', { name: 'Ergebnis speichern' }).click();
  await expect(page.getByTestId('ls-tab-ergebnisse')).toHaveText('Ergebnisse eintragen (0 fehlen)');
  await expect(ls.getByTestId('ls-ergebnisse')).toContainText('Turnierleitung · Sascha');
  await expect(kennzahlen.locator('progress')).toHaveAttribute('value', '1');
  const freieFlaeche = t1.getByTestId('tischflaeche');
  await expect(freieFlaeche).toHaveClass(/frei/);
  await expect(freieFlaeche.locator('.nm, .zahl, .saetze, .zeit')).toHaveCount(0);
  await expect(t1.getByTestId('ls-tisch-prognose-1')).toHaveCount(0);
  expect((await freieFlaeche.boundingBox())!.height).toBeLessThan(80);
  await layoutPruefen(page,ls);
  await bild(page,'72a-leitstand-freier-tisch');
  await page.getByTestId('ls-tab-offen').click();

  // Pause: Eva für 10 Minuten → ihre Spiele rot, nicht aufrufbar; × beendet die Pause
  await liste.getByRole('button', { name: 'Verein', exact: true }).click();
  await namensform(page, 'Vorname');
  await liste.getByRole('button', { name: '10 Minuten Pause' }).click();
  await liste.locator('.sp').filter({ hasText: 'Eva E.' }).getByRole('checkbox').check();
  await page.getByTestId('ls-pause').click();
  await expect(page.getByTestId('ls-meldung')).toContainText('in Pause bis');
  await expect(liste.locator('.sp').filter({ hasText: 'Eva E.' })).toContainText('Pause bis');
  const evaSpiele = damen.getByTestId('ls-spiel').filter({ hasText: 'Eva E.' });
  await expect(evaSpiele).toHaveCount(2);
  for (const s of await evaSpiele.all()) {
    await expect(s).toContainText('Pause: Eva E.');
    await expect(s.getByTestId('ls-auf-tisch')).toBeDisabled();
  }
  await layoutPruefen(page, ls);
  await bild(page, '73-leitstand-pause');

  // Beleg-Automatik aus: an den Tischen gibt es keine Haken (und sie brauchen keinen Platz)
  await expect(ls.locator('.tisch-auto')).toHaveCount(0);
  await expect(page.getByTestId('ls-automatik')).toContainText('Beleg-Automatik');
  await expect(page.getByTestId('ls-automatik')).toContainText('Aus');
  const auto = ls.locator('.auto');
  await expect(auto.locator('button.knopf-hilfe, .knopf-hilfe').first()).toBeVisible();
  // ⓘ liegt im selben Rahmen wie der Schalter, und die Beschriftung hat zwei Zeilen
  const rahmen = await auto.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const sch = el.querySelector('.schalter')!.getBoundingClientRect();
    const hilfe = el.querySelector('.knopf-hilfe')!.getBoundingClientRect();
    const zeilen = [...el.querySelectorAll('.schalter-text > span')].map((x) => x.getBoundingClientRect());
    return {
      imRahmen: hilfe.left >= r.left - 1 && hilfe.right <= r.right + 1 && sch.left >= r.left - 1,
      zweiZeilen: zeilen.length === 2 && zeilen[0]!.bottom <= zeilen[1]!.top + 1,
    };
  });
  expect(rahmen).toEqual({ imRahmen: true, zweiZeilen: true });

  // Einschalten: Tisch 4 erhält das spielbare Damenspiel automatisch; die Haken je Tisch erscheinen erst jetzt
  await page.getByTestId('ls-automatik').click();
  // Ab 08.12.2026: Rückfrage, ob an allen Tischen
  await expect(page.getByTestId('ls-auto-frage')).toBeVisible();
  await page.getByTestId('ls-auto-alle').click();
  await expect(page.getByTestId('ls-automatik')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ls-automatik')).toContainText('An');
  const tisch1Automatik = ls.getByRole('checkbox', { name: 'Beleg-Automatik für Tisch 1' });
  await expect(tisch1Automatik).toBeVisible();
  await expect(ls.locator('.tisch-auto')).toHaveCount(4);
  await expect(ls.locator('.tisch-auto').first()).toContainText('Beleg-Automatik');
  await expect(t4).toHaveClass(/\bauf\b/);
  await expect(t4).toContainText('Frida F.');
  await expect(t4).toContainText('Gesa G.');
  // Tisch 1 aus der Automatik nehmen: Hat sie ihn schon belegt, wird der Aufruf zurückgenommen, danach bleibt er frei
  await tisch1Automatik.uncheck();
  if (await t1.evaluate((el) => el.classList.contains('auf'))) await t1.getByTestId('ls-zurueck-1').click();
  await expect(t1).toHaveClass(/\bfrei\b/);
  await expect(t1).not.toHaveClass(/\bauf\b/);
  await expect(kennzahlen.locator('dl > div').filter({ hasText: 'Aufgerufene Spiele' }).locator('dd')).not.toHaveText('0');
  await layoutPruefen(page, ls);
  await bild(page, '73a-leitstand-beleg-automatik-an');
  await tisch1Automatik.check();
  await page.getByTestId('ls-automatik').click();
  await expect(page.getByTestId('ls-automatik')).toHaveAttribute('aria-pressed', 'false');
  await expect(ls.locator('.tisch-auto')).toHaveCount(0);

  // Pause per × beenden
  await liste.locator('.sp').filter({ hasText: 'Eva E.' }).getByRole('button', { name: 'Pause von Eva Ehlers beenden' }).click();
  await expect(liste.locator('.sp').filter({ hasText: 'Eva E.' })).not.toContainText('Pause bis');

  // Aufruf ersetzen: Zurück an Tisch 4, dann ein anderes Spiel; am PC per Ziehen auf einen aufgerufenen Tisch
  await t4.getByTestId('ls-zurueck-4').click();
  await expect(t4).toHaveClass(/\bfrei\b/);
  await expect(damen.getByTestId('ls-spiel').filter({ hasText: 'Aufruf zurückgenommen' })).toHaveCount(1);
  if (!handy) {
    const zielNr = await ls.locator('.kachel.frei').first().getAttribute('data-ls-tisch');
    const kandidat = damen.getByTestId('ls-spiel').filter({ has: page.getByTestId('ls-griff') }).first();
    const griff = kandidat.getByTestId('ls-griff');
    // Griff muss tatsächlich sichtbar sein. Während des Ziehens darf zum Ziel gescrollt werden.
    await griff.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    const g = (await griff.boundingBox())!;
    const gx = g.x + g.width / 2, gy = g.y + g.height / 2;
    expect(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('[data-testid="ls-griff"]'),{x:gx,y:gy})).toBe(true);
    if (test.info().project.use.hasTouch) {
      await griff.dispatchEvent('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true, clientX: gx, clientY: gy });
    } else {
      await page.mouse.move(gx, gy);
      await page.mouse.down();
    }
    const ziel = ls.getByTestId(`ls-tisch-${zielNr}`);
    await ziel.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
    const zb = (await ziel.boundingBox())!;
    const zx = zb.x + zb.width / 2, zy = zb.y + zb.height / 2;
    expect(await page.evaluate(({x,y,nr})=>document.elementFromPoint(x,y)?.closest('[data-ls-tisch]')?.getAttribute('data-ls-tisch')===nr,{x:zx,y:zy,nr:zielNr})).toBe(true);
    if (test.info().project.use.hasTouch) {
      const p = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true, clientX: zx, clientY: zy };
      // Loslassen abseits des Griffs prüft das iPad-/Pointer-Capture-Fallback.
      await page.locator('body').dispatchEvent('pointermove', p);
      await page.locator('body').dispatchEvent('pointerup', p);
    } else {
      await page.mouse.move(zx, zy, { steps: 8 });
      await page.mouse.up();
    }
    await expect(ls.getByTestId(`ls-tisch-${zielNr}`)).toHaveClass(/\bauf\b/);
  }

  // Ansicht: Reihen, Liste rechts (PC), kein waagerechtes Scrollen bei 1–4 Reihen
  // (ab 0.21 im Menü hinter dem Zahnrad)
  const menue = ls.getByTestId('ls-menue');
  for (const n of ['1 Reihe', '4 Reihen', '2 Reihen']) {
    if (!(await menue.isVisible())) await ls.getByTestId('ls-zahnrad').click();
    await menue.getByRole('button', { name: n }).click();
    await page.keyboard.press('Escape');
    await layoutPruefen(page, ls);
  }
  if (breit) {
    // ab 07.12.2026 feste Reihenfolge: Spielerliste links, dann Tische, dann offene Spiele – keine Option „Rechts“ mehr
    await ls.getByTestId('ls-zahnrad').click();
    await expect(menue.getByRole('button', { name: 'Rechts', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    const lb = (await liste.boundingBox())!;
    const tb = (await ls.getByTestId('ls-tische').boundingBox())!;
    const sb = (await ls.getByTestId('ls-spiele-scroll').boundingBox())!;
    expect(lb.x).toBeLessThan(tb.x);
    expect(tb.x).toBeLessThan(sb.x);
    await bild(page, '74-leitstand-aufteilung');
  }
  if (handy) {
    for (const breite of [320, 390]) {
      await page.setViewportSize({ width: breite, height: 800 });
      await layoutPruefen(page, ls);
    }
    await bild(page, '75-leitstand-320');
  }
  expect(fehler, 'Fehler auf der Seite').toEqual([]);
});

test('0.19 Reiter „Tische“: Start und Spielende auch im Tischdialog, aufgerufen gelb', async ({ page }) => {
  await turnierAnlegen(page);
  await tischeOeffnen(page);
  const t1 = page.getByTestId('tisch-1');
  await t1.getByRole('button', { name: 'Tisch 1: frei' }).click();
  const auswahl = page.getByTestId('tisch-auswahl');
  await auswahl.getByTestId('tisch-belegen').click();
  await page.getByTestId('aufrufen').click();
  await expect(t1.getByText('aufgerufen', { exact: true })).toBeVisible();
  await expect(t1.getByTestId('tischflaeche')).toHaveClass(/aufgerufen/);
  await t1.getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
  await auswahl.getByTestId('tisch-start').click();
  await expect(t1.getByText('läuft', { exact: true })).toBeVisible();
  await t1.getByRole('button', { name: /^Tisch 1: .+ gegen .+/ }).click();
  await auswahl.getByTestId('tisch-ende').click();
  await expect(t1.getByText('frei', { exact: true })).toBeVisible();
  await layoutPruefen(page, page.getByTestId('tische'));
});

test('Turniertag: drei von zwölf Wartezeiten an Spielen und fünf in der Spielerliste', async ({ page }) => {
  await page.route(/api\/index\.php/, r => r.abort());
  await page.goto('./#/schnell');
  await page.getByTestId('schnell-namen').fill(Array.from({ length: 12 }, (_, i) => `Person ${i + 1}`).join('\n'));
  await page.getByTestId('schnell-los').click();
  // „Tag beenden“ gibt es ab 08.12.2026 nur bei Turnieren über mehrere Tage
  const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const morgen = new Date(Date.now() + 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  await turnierDatumSetzen(page, heute, morgen);
  await reiterOeffnen(page, 'Leitstand');
  const ls = page.getByTestId('leitstand');
  const erste = ls.getByTestId('ls-spiel').first();
  await erste.getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
  await ls.getByTestId('ls-start-1').click();
  await ls.getByTestId('ls-ende-1').click();
  await ls.getByTestId('ls-tab-ergebnisse').click();
  await expect(ls.getByTestId('ls-fehlt')).toHaveCount(1);

  page.once('dialog', d => void d.accept());
  await ls.getByRole('button', { name: /(?:Turnier)?Tag beenden/i }).click();
  await expect(ls.getByTestId('ls-tisch-spielwahl-1')).toBeDisabled();
  await ls.getByRole('button', { name: /Tag starten/i }).click();
  await expect(ls.getByTestId('ls-fehlt')).toHaveCount(1);
  await ls.getByTestId('ls-tab-offen').click();
  await expect(ls.getByTestId('ls-wartezeit')).toHaveCount(3);
  const spielerliste = ls.getByTestId('ls-liste-umschalten');
  if (await spielerliste.getAttribute('aria-expanded') === 'false') await spielerliste.click();
  const liste = ls.getByTestId('ls-spielerliste');
  await expect(liste.locator('.sp')).toHaveCount(12);
  await expect(liste.locator('.leise-chip').filter({ hasText: /wartet/i })).toHaveCount(5);
});


test('Spielstart fragt offenes Startgeld ab und bestätigt die Anwesenheit erst beim Start', async ({ page }) => {
  await turnierAnlegen(page, true);
  await reiterOeffnen(page, 'Leitstand');
  const ls = page.getByTestId('leitstand');
  const tisch = ls.getByTestId('ls-tisch-1');
  await ls.getByTestId('ls-spiel').first().getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
  await tisch.getByTestId('ls-start-1').click();
  const dialog = page.getByTestId('spielstart-checkin');
  await expect(dialog.getByRole('group')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(tisch).toHaveClass(/\bauf\b/);
  await tisch.getByTestId('ls-start-1').click();
  await dialog.getByRole('group').nth(0).getByRole('radio', { name: /Ja/ }).check();
  await dialog.getByRole('group').nth(1).getByRole('radio', { name: /Nein/ }).check();
  await dialog.getByTestId('spielstart-bestaetigen').click();
  await expect(tisch).toHaveClass(/\blauf\b/);
  await reiterOeffnen(page, 'Kasse & Check-in');
  const kasse = page.getByTestId('kasse-liste');
  await expect(kasse.getByRole('button', { name: '✓ Da', exact: true })).toHaveCount(2);
  await expect(kasse.getByText(/Bezahlt 8,00/)).toHaveCount(1);
});

test('zwei gleichzeitig offene Turnieransichten buchen dieselbe Startgeldforderung höchstens einmal', async ({ page }) => {
  await turnierAnlegen(page, true);
  await reiterOeffnen(page, 'Leitstand');

  const zweitseite = await page.context().newPage();
  await zweitseite.setViewportSize({ width: 1024, height: 768 });
  await zweitseite.route(/api\/index\.php/, (r) => r.abort());
  try {
    await zweitseite.goto(page.url());
    await reiterOeffnen(zweitseite, 'Leitstand');

    const ls1 = page.getByTestId('leitstand');
    const ls2 = zweitseite.getByTestId('leitstand');
    const tisch1 = ls1.getByTestId('ls-tisch-1');
    const tisch2 = ls2.getByTestId('ls-tisch-1');
    await ls1.getByTestId('ls-spiel').first().getByTestId('ls-auf-tisch').selectOption({ label: 'Tisch 1' });
    await expect(tisch1.getByTestId('ls-start-1')).toBeVisible();
    await zweitseite.reload();
    await reiterOeffnen(zweitseite, 'Leitstand');
    await expect(tisch2.getByTestId('ls-start-1')).toBeVisible();

    await Promise.all([tisch1.getByTestId('ls-start-1').click(), tisch2.getByTestId('ls-start-1').click()]);
    const dialog1 = page.getByTestId('spielstart-checkin');
    const dialog2 = zweitseite.getByTestId('spielstart-checkin');
    await expect(dialog1.getByRole('group')).toHaveCount(2);
    await expect(dialog2.getByRole('group')).toHaveCount(2);
    for (const dialog of [dialog1, dialog2]) {
      for (let n = 0; n < 2; n++) await dialog.getByRole('group').nth(n).getByRole('radio', { name: /Ja/ }).click();
    }
    await Promise.all([dialog1.getByTestId('spielstart-bestaetigen').click(), dialog2.getByTestId('spielstart-bestaetigen').click()]);

    await expect(tisch1).toHaveClass(/\blauf\b/);
    await reiterOeffnen(page, 'Kasse & Check-in');
    const kasse = page.getByTestId('kasse-liste');
    await expect(kasse.getByText(/Bezahlt 8,00/)).toHaveCount(2);
  } finally {
    await zweitseite.close();
  }
});
