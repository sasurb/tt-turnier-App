import { chromium, webkit } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const base = new URL('https://saschaurban.de/tt-turnier_gpt/');
const erlaubt = (url) => {
  const u = new URL(url);
  return u.origin === base.origin && u.pathname.startsWith(base.pathname);
};
async function lesen(pfad) {
  const r = await fetch(new URL(pfad, base), { redirect: 'error' });
  assert.equal(r.status, 200, 'GPT-HTTP-Status');
  assert.ok(erlaubt(r.url));
  return r;
}
const version = (await (await lesen('version.txt')).text()).trim();
assert.match(version, /^[a-f0-9]{7,40}$/);
const info = await (await lesen('api/index.php?r=info')).json();
assert.equal(info.app, 'tt-turnier');
assert.equal(typeof info.eingerichtet, 'boolean');
assert.equal(info.mail, false);
console.log(JSON.stringify({version, protokoll: info.protokoll, eingerichtet: info.eingerichtet, mail: info.mail}));
const groessen = [[320,800],[360,800],[390,844],[412,915],[800,360],[768,1024],[820,1180],[1180,820],[1280,800],[1440,900],[1920,1080]];
await mkdir('gpt-online-bilder', { recursive: true });
for (const [name, engine, formate] of [['chromium', chromium, groessen], ['webkit', webkit, [[390,844],[820,1180],[1440,900]]]]) {
  const browser = await engine.launch();
  try {
    for (const [width,height] of formate) {
      const context = await browser.newContext({ viewport: {width,height}, locale: 'de-DE', timezoneId:'Europe/Berlin', serviceWorkers:'block', hasTouch: width < 1000 });
      try {
        const unerlaubt = [];
        await context.route('**/*', route => {
          const req = route.request();
          if (!erlaubt(req.url()) || !['GET','HEAD'].includes(req.method())) {
            unerlaubt.push(req.method() + ' außerhalb der erlaubten GPT-Leseprüfung');
            return route.abort();
          }
          return route.continue();
        });
        const page = await context.newPage();
        const antwort = await page.goto(base.href, { waitUntil: 'domcontentloaded' });
        assert.equal(antwort.status(), 200);
        await page.locator('.gpt-hero').waitFor({state:'visible'});
        await page.getByTestId('schnelles-spiel').waitFor({state:'visible'});
        await page.getByText(info.eingerichtet ? 'Online-Betrieb' : 'Einrichtung erforderlich', {exact:true}).waitFor({state:'visible', timeout:20000});
        if (info.eingerichtet) {
          await page.getByTestId('anmelden').waitFor({state:'visible'});
          await page.getByTestId('beitreten').waitFor({state:'visible'});
        } else {
          await page.locator('a[href*="einrichtung"]').first().waitFor({state:'visible'});
        }
        const layout = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
        assert.ok(layout.scroll <= layout.client + 1, 'horizontaler Seitenüberlauf');
        assert.equal(await page.getByTestId('server-gestoert').count(), 0);
        assert.equal(unerlaubt.length, 0, 'Anfrage außerhalb des GPT-Leseumfangs');
        await page.screenshot({path: 'gpt-online-bilder/'+name+'-'+width+'x'+height+'.png', fullPage:true});
        console.log('OK '+name+' '+width+'x'+height);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
assert.equal((await (await lesen('version.txt')).text()).trim(), version, 'Version änderte sich während der Prüfung');
console.log('GPT Online-Startseite erfolgreich geprüft; keine schreibenden HTTP-Anfragen erlaubt.');
