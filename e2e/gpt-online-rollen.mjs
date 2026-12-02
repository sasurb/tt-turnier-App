import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const base = new URL('https://saschaurban.de/tt-turnier_gpt/');
const api = new URL('api/index.php', base);
const email = process.env.GPT_TEST_EMAIL;
const password = process.env.GPT_TEST_PASSWORD;
const name = 'GPT-PRÜFUNG ' + (process.env.GITHUB_RUN_ID || 'lokal') + '-' + (process.env.GITHUB_RUN_ATTEMPT || '1');
const erlaubt = (raw) => {
  const u = new URL(raw);
  return u.origin === base.origin && u.pathname.startsWith(base.pathname);
};
let stage = 'Konfiguration';
let tid = null;
let token = null;
let erstellt = false;
let browser;
const blockiert = new Set();
const scopes = new Set(['events','codes.anlegen','code.helfer','turnier.zugang','turnier.uebersicht','nachrichten.gelesen']);

async function lesend(route) {
  const u = new URL(api);
  u.searchParams.set('r', route);
  const r = await fetch(u, {redirect:'error'});
  assert.equal(r.status, 200);
  return r.json();
}
async function context(geraet, leitung = false) {
  const vp = geraet === 'PC' ? {width:1440,height:900} : geraet === 'Tablet' ? {width:820,height:1180} : {width:390,height:844};
  const ctx = await browser.newContext({viewport:vp, locale:'de-DE', timezoneId:'Europe/Berlin', serviceWorkers:'block', hasTouch:geraet !== 'PC', isMobile:geraet !== 'PC', acceptDownloads:true});
  await ctx.route('**/*', async route => {
    const req = route.request();
    const u = new URL(req.url());
    if (!erlaubt(req.url())) {
      blockiert.add('Anfrage außerhalb GPT-Pfad');
      return route.abort();
    }
    if (['GET','HEAD'].includes(req.method())) return route.continue();
    if (req.method() !== 'POST' || u.pathname !== api.pathname) {
      blockiert.add('Unzulässige Methode');
      return route.abort();
    }
    const r = u.searchParams.get('r');
    let body;
    try { body = req.postDataJSON() || {}; } catch { body = {}; }
    if (r === 'login' && leitung && body.email === email && body.passwort === password) {
      // Keine Login-Antwort oder Token protokollieren.
      const res = await route.fetch({maxRedirects:0});
      if (res.ok()) {
        const d = await res.json();
        if (d.token) token = d.token;
      }
      return route.fulfill({response:res});
    }
    if (r === 'turnier.anlegen' && leitung && token && !erstellt && body.name === name && req.headers()['x-tt-token'] === token) {
      erstellt = true;
      const res = await route.fetch({maxRedirects:0});
      if (res.ok()) {
        const d = await res.json();
        const id = d.turnier?.id;
        if (typeof id === 'string' && /^[A-Z0-9-]{8,40}$/.test(id)) tid = id;
      }
      return route.fulfill({response:res});
    }
    // Alle weiteren Schreibaktionen sind ausschließlich für das in diesem Lauf neu erzeugte Testturnier zulässig.
    const ziel = u.searchParams.get('turnier') || body.turnier;
    if (tid && ziel === tid && scopes.has(r)) return route.continue();
    if (r === 'logout') return route.continue();
    blockiert.add('Nicht erlaubte Schreibroute: ' + (r && /^[a-z_.]+$/.test(r) ? r : 'unbekannt'));
    return route.abort();
  });
  return ctx;
}
async function nav(page, name) {
  const n = page.getByRole('navigation',{name:'Bereiche'});
  const l = n.getByRole('link',{name,exact:typeof name === 'string'});
  const mehr = n.getByRole('button',{name:'Mehr',exact:true});
  if (!(await l.isVisible()) && await mehr.isVisible()) {
    await mehr.scrollIntoViewIfNeeded();
    await mehr.click();
  }
  await expect(l).toBeVisible();
  await l.click();
  await expect(l).toHaveAttribute('aria-current','page');
}
async function layout(page, label) {
  const delta = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(delta <= 1);
  console.log('OK ' + label);
}
async function ergebnis(page, gewinner, punkte) {
  const dlg = page.getByRole('dialog');
  for (let i=1; i<=3; i++) {
    await dlg.getByTestId('satz-'+i).getByRole('radio',{name:gewinner}).click();
    await dlg.getByLabel('Punkte des Verlierers Satz '+i).fill(String(punkte[i-1]));
  }
  await dlg.getByRole('button',{name:'Ergebnis speichern'}).click();
  await expect(dlg).toHaveCount(0);
}
function nurCode(raw) {
  const code = raw.replace(/\s/g,'');
  assert.match(code,/^\d{8}$/);
  return code;
}
try {
  assert.ok(email && password);
  const info = await lesend('info');
  assert.equal(info.app,'tt-turnier');
  assert.equal(info.eingerichtet,true);
  assert.equal(info.mail,false);
  const v = await fetch(new URL('version.txt',base),{redirect:'error'});
  assert.equal(v.status,200);
  const version = (await v.text()).trim();
  assert.match(version,/^[a-f0-9]{7,40}$/);
  console.log('GPT-Version ' + version + ', Mail deaktiviert.');
  browser = await chromium.launch();
  stage = 'Anmeldung Testkonto';
  const pc = await context('PC',true);
  const p = await pc.newPage();
  await p.goto(new URL('#/anmelden',base).href);
  await p.getByLabel('E-Mail',{exact:true}).fill(email);
  await p.getByLabel('Passwort',{exact:true}).fill(password);
  await p.getByRole('button',{name:'Anmelden',exact:true}).click();
  await expect(p.getByRole('button',{name:'Konto-Menü'})).toBeVisible({timeout:20000});
  if (await p.getByTestId('bedingungen-dialog').isVisible()) {
    stage = 'Nutzungsbedingungen: Testkonto muss durch Betreiber selbst bestätigt werden';
    throw new Error('Bestätigung erforderlich');
  }
  await expect(p.getByTestId('neues-turnier')).toBeVisible();
  console.log('OK Anmeldung als Turnierleitung');
  stage = 'Testturnier anlegen';
  await p.getByTestId('neues-turnier').click();
  await p.getByLabel('Name des Turniers').fill(name);
  await p.getByRole('button',{name:'Turnier anlegen',exact:true}).click();
  await expect(p.getByRole('heading',{name,exact:true})).toBeVisible({timeout:20000});
  await expect(p.getByText('Verbunden',{exact:true})).toBeVisible();
  assert.ok(tid && token);
  console.log('OK eigenes eindeutig markiertes Testturnier angelegt');
  stage = 'Teilnehmer ohne Spielerpool';
  await nav(p,/^Teilnehmer/);
  await p.getByRole('button',{name:'+ Neuer Teilnehmer'}).click();
  for (const [v,n] of [['Anna','Alpha'],['Ben','Beta'],['Cem','Gamma'],['Dora','Delta']]) {
    await p.getByLabel('Vorname').fill(v);
    await p.getByLabel('Nachname').fill(n);
    await p.getByLabel('Verein',{exact:true}).fill('GPT-Testverein');
    const ttr = p.getByRole('textbox',{name:'TTR-Punkte'});
    if (await ttr.isVisible()) await ttr.fill('1500');
    const pool = p.getByLabel('Auch im Spielerpool speichern');
    if (await pool.isVisible()) await pool.uncheck();
    await p.getByRole('button',{name:'Hinzufügen',exact:true}).click();
    await expect(p.getByText(v+' '+n+' ✓')).toBeVisible();
  }
  await expect(p.getByTestId('tab-alle')).toContainText('(4)');
  await layout(p,'PC Teilnehmer');
  stage = 'Konkurrenz und Start';
  await nav(p,'Konkurrenzen');
  const neu = p.getByRole('button',{name:'+ Neue Konkurrenz'});
  if (await neu.isVisible()) await neu.click();
  await p.getByLabel('Name',{exact:true}).fill('GPT Einzel');
  await p.getByLabel(/Jeder gegen jeden/).check();
  await p.getByRole('button',{name:'Konkurrenz anlegen'}).click();
  await p.getByRole('button',{name:'Alle melden'}).click();
  await expect(p.getByText('Meldungen (4)')).toBeVisible();
  await p.getByRole('button',{name:'Auslosen',exact:true}).click();
  p.once('dialog',d=>void d.accept());
  await p.getByTestId('starten').click();
  await expect(p.getByTestId('konkurrenz').getByText('Gruppenphase')).toBeVisible();
  await layout(p,'PC Konkurrenz');
  stage = 'Spieler und Helfer-Zugang';
  await nav(p,'Zugänge');
  const sp = p.getByTestId('zugaenge-spieler');
  if (!(await sp.getAttribute('open') !== null)) await sp.locator('summary').click();
  await expect(sp.getByTestId('code')).toHaveCount(4);
  const anna = nurCode(await sp.locator('li',{hasText:'Anna Alpha'}).getByTestId('code').innerText());
  const helfer = p.getByTestId('zugaenge-helfer');
  if (!(await helfer.getAttribute('open') !== null)) await helfer.locator('summary').click();
  await helfer.getByLabel('Aus Spielern wählen').check();
  await helfer.getByLabel('Spieler, der auch Helfer sein soll').selectOption({label:'Ben Beta'});
  await helfer.getByRole('button',{name:'Helfer hinzufügen'}).click();
  await expect(helfer.locator('li',{hasText:'Ben Beta'})).toContainText('Spieler und Helfer');
  const ben = nurCode(await helfer.locator('li',{hasText:'Ben Beta'}).getByTestId('code').innerText());
  console.log('OK getrennte Spieler- und Helferkennungen');
  stage = 'Spieler am Handy';
  const phone = await context('Handy');
  const a = await phone.newPage();
  await a.goto(new URL('#/c/'+tid+'/'+anna,base).href);
  await expect(a.getByText(/Willkommen, Anna Alpha/)).toBeVisible({timeout:20000});
  await expect(a.getByRole('link',{name:'Meine Spiele',exact:true})).toHaveAttribute('aria-current','page');
  await expect(a.getByTestId('spiel')).toHaveCount(3);
  await expect(a.getByRole('navigation',{name:'Bereiche'}).getByRole('link',{name:'Zugänge'})).toHaveCount(0);
  await a.getByTestId('spiel').first().click();
  await ergebnis(a,/Anna Alpha/,[5,7,9]);
  await expect(a.getByText('vom Spieler eingetragen').first()).toBeVisible();
  await layout(a,'Handy Spieler/Ergebnis');
  stage = 'Helfer am Tablet';
  const tablet = await context('Tablet');
  const b = await tablet.newPage();
  await b.goto(new URL('#/c/'+tid+'/'+ben,base).href);
  await expect(b.getByText(/Willkommen, Ben Beta/)).toBeVisible({timeout:20000});
  await expect(b.getByTestId('angemeldet-als')).toContainText('Spieler und Helfer');
  await nav(b,'Spiele');
  await b.getByTestId('spiel').filter({hasText:'Cem Gamma'}).filter({hasText:'Dora Delta'}).first().click();
  await ergebnis(b,/Cem Gamma/,[4,6,8]);
  await b.getByRole('radio',{name:'Gespielt'}).click();
  await expect(b.getByTestId('spiel').filter({hasText:'Cem Gamma'}).filter({hasText:'Dora Delta'})).toContainText('3:0');
  await layout(b,'Tablet Helfer/Ergebnis');
  stage = 'Mehrgeräteabgleich';
  await nav(p,'Spiele');
  await p.getByRole('radio',{name:'Gespielt'}).click();
  await expect(p.getByText('vom Spieler eingetragen').first()).toBeVisible({timeout:20000});
  await expect(p.getByTestId('spiel').filter({hasText:'Cem Gamma'}).filter({hasText:'Dora Delta'})).toContainText('3:0',{timeout:20000});
  await nav(p,'Tabellen');
  await expect(p.getByTestId('tabelle-A')).toBeVisible();
  console.log('OK geräteübergreifender Ergebnisabgleich und Tabelle');
  stage = 'Zuschauer und Live';
  const view = await context('Handy');
  const z = await view.newPage();
  await z.goto(new URL('#/t/'+tid,base).href);
  await expect(z.getByTestId('zuschauer-ansicht')).toBeVisible();
  await expect(z.getByRole('link',{name:'Zugänge'})).toHaveCount(0);
  await z.getByTestId('zuschauer-live').click();
  await expect(z.getByTestId('live')).toBeVisible();
  await layout(z,'Zuschauer/Live');
  assert.equal(blockiert.size,0);
  console.log('Online-Rollenprüfung erfolgreich. Nur neu erzeugtes GPT-Testturnier verändert; keine Pool-, Konto-, Mail- oder Originaldaten geändert.');
} catch {
  // Keine Fehlermeldungen, Stacktraces, URLs mit Kennungen, HTML oder Screenshots ausgeben.
  console.error('Online-Rollenprüfung nicht abgeschlossen: ' + stage);
  for (const grund of blockiert) console.error(grund);
  if (erstellt) console.error('Das eindeutig bezeichnete GPT-Prüfturnier bleibt zur Kontrolle erhalten.');
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
}
