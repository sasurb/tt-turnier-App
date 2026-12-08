import { expect, test } from '@playwright/test';
import { ADMIN } from './einrichten';
import { reiterOeffnen } from './hilfen';
import { mkdirSync } from 'node:fs';

for (const satzweise of [false,true]) {
test('Kiosk: '+(satzweise?'Sätze einzeln':'Alle Sätze am Spielende')+', Kennungen und Pausenlimit', async ({page}) => {
  const post=async(route:string,data:unknown,token?:string,query='')=>{
    const a=await page.request.post('./api/index.php?r='+route+query,{data,headers:token?{'X-TT-Token':token}:{}});
    expect(a.ok(),route+' HTTP '+a.status()).toBe(true);
    return a.json();
  };
  const login=await post('login',ADMIN);
  const t=await post('turnier.anlegen',{name:'Kiosk '+test.info().project.name,datum:null},login.token);
  const tid=t.turnier.id, lead=t.leitung.code;
  const seed:[string,Record<string,unknown>][]=[['turnier.daten',{tische:2}]];
  for(const [id,vorname,nachname] of [['a','Anna','Alpha'],['b','Ben','Beta'],['c','Cem','Gamma']]){
    seed.push(['spieler.angelegt',{id,vorname,nachname,verein:'TTC'}]);
  }
  seed.push(['konkurrenz.angelegt',{id:'k',einst:{name:'Einzel',modus:'jgj',bestOf:3,eingabe:'punkte'}}]);
  for(const id of ['a','b','c'])seed.push(['teilnehmer.gemeldet',{konkurrenz:'k',id}]);
  seed.push(['auslosung.gesetzt',{konkurrenz:'k',phase:'gruppen',zufall:42,gruppen:[['a','b','c']]}],
    ['phase.gestartet',{konkurrenz:'k',phase:'gruppen'}],
    ['spiel.aufgerufen',{konkurrenz:'k',spiel:'g0-a-b',tisch:1}],
    ['spiel.gestartet',{konkurrenz:'k',spiel:'g0-a-b'}]);
  const sent=await post('events',{ereignisse:seed.map(([art,daten],i)=>({id:'kiosk-seed-'+String(i).padStart(4,'0'),art,daten,zeit:new Date(Date.now()-60000+i*1000).toISOString(),geraet:'kiosk-test'}))},t.token,'&turnier='+tid);
  expect(sent.abgelehnt??[]).toEqual([]);
  const codes=await post('codes.anlegen',{turnier:tid,eintraege:[
    ...['a','b','c'].map(bezug=>({rolle:'spieler',bezug,name:bezug})),
    { rolle: 'helfer', bezug: 'hilfe', name: 'Hilfe', aufgaben: ['ergebnisse', 'aufruf'] },
    { rolle: 'helfer', bezug: 'kasse', name: 'Kasse', aufgaben: ['kasse'] },
  ]},t.token);
  const code=(id:string)=>codes.codes.find((x:{bezug:string})=>x.bezug===id).code;
  const kiosk=page.getByTestId('kiosk');
  let stationToken = '';
  async function start(typ:string,max?:number){
    await page.goto('./#/station/'+tid+'/'+typ);
    await expect(kiosk).toBeVisible();
    if(max!==undefined)await kiosk.getByLabel('Maximale Pause in Minuten').fill(String(max));
    await kiosk.getByLabel('Leitungs-/Helferkennung').fill(lead);
    const startAntwort = page.waitForResponse(r => r.url().includes('r=station.oeffnen') && r.ok());
    await kiosk.getByRole('button',{name:'Station freigeben',exact:true}).click();
    stationToken = (await (await startAntwort).json()).token;
  }
  async function ende() {
    const beenden = kiosk.getByRole('button', { name: 'Station beenden', exact: true });
    const dialog = kiosk.getByRole('dialog');
    await beenden.click();
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(kiosk).toBeVisible();
    await beenden.click();
    const kennung = dialog.getByLabel('Leitungs- oder Helferkennung');
    const bestaetigen = dialog.getByRole('button', { name: 'Station beenden', exact: true });
    await kennung.fill(code('a'));
    await bestaetigen.click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await kennung.fill('0000');
    await bestaetigen.click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await kennung.fill(code('kasse'));
    await bestaetigen.click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await kennung.fill(satzweise ? code('hilfe') : lead);
    await dialog.getByRole('button', { name: /Passwort anzeigen/ }).click();
    await expect(kennung).toHaveAttribute('type', 'text');
    await dialog.getByRole('button', { name: /Passwort verbergen/ }).click();
    await expect(kennung).toHaveAttribute('type', 'password');
    await bestaetigen.click();
    await expect(page.getByTestId('station-beendet')).toBeVisible();
    await expect(kiosk).toHaveCount(0);
    const status = await page.request.get('./api/index.php?r=station.status', { headers: { 'X-TT-Token': stationToken } });
    expect(status.ok()).toBe(false);
  }
  const verlierer = kiosk.getByRole('group', { name: 'Verliererpunkte', exact: true });
  const zahl = (n: number) => verlierer.last().getByRole('button', { name: String(n), exact: true });
  if (!satzweise) {
    await page.goto('./#/anmelden');
    await page.getByLabel('E-Mail').fill(ADMIN.email);
    await page.getByLabel('Passwort', { exact: true }).fill(ADMIN.passwort);
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(page.getByTestId('neues-turnier')).toBeVisible();
    await page.goto(`./#/t/${tid}/leitstand`);
    await expect(page.getByTestId('station-zugaenge')).toHaveCount(0);
    await reiterOeffnen(page, 'Eingabestationen');
    for (const [name, modus] of [['Spielfeld', 'spielfeld'], ['Pausenraum', 'pausenraum']] as const) {
      const karte = page.getByTestId('station-' + modus);
      const url = await karte.getByRole('textbox').inputValue();
      expect(url.split('#')[1]).toEqual(`/station/${tid}/${modus}`);
      await karte.getByRole('button', { name: 'QR-Code', exact: true }).click();
      await expect(karte.getByRole('img', { name: 'Stationslink ' + name })).toBeVisible();
    }
  }
  await start('spielfeld');
  await kiosk.getByRole('button',{name:/Tisch 1/}).click();
  await kiosk.getByRole('button',{name:/Anna.*gewinnt/}).click();
  await expect(verlierer.locator('input')).toHaveCount(0);
  await expect(verlierer.getByRole('button')).toHaveCount(31);
  await expect(zahl(0)).toBeVisible();
  await expect(zahl(29)).toBeVisible();
  if (!satzweise) await kiosk.screenshot({ path: `bilder/${test.info().project.name}/backlog9-punkte.png` });
  await verlierer.getByRole('button', { name: '>29', exact: true }).click();
  await expect(zahl(30)).toBeVisible();
  await zahl(59).click();
  await expect(verlierer.getByTestId('stations-punktwert')).toHaveText('59');
  await verlierer.getByRole('button', { name: '<29', exact: true }).click();
  await zahl(7).click();
  const anzeige = kiosk.getByRole('group', { name: 'Satzstand', exact: true });
  await expect(anzeige).toContainText('1 : 0');
  await kiosk.getByLabel('Beide Punktzahlen eingeben').check();
  const beide = kiosk.getByRole('group', { name: 'Beide Punktzahlen', exact: true });
  await expect(beide.getByRole('button', { name: /Anna.*11/ })).toBeVisible();
  await beide.getByRole('button', { name: /Ben/ }).click();
  await beide.getByRole('button', { name: '8', exact: true }).click();
  await kiosk.getByLabel('Beide Punktzahlen eingeben').uncheck();
  await expect(verlierer.getByTestId('stations-punktwert')).toHaveText('8');
  await kiosk.getByLabel('Aufgabe während des Spiels').check();
  await kiosk.getByRole('button',{name:/Anna.*gibt auf/}).click();
  const laufend = kiosk.getByRole('group',{name:'Punkte im laufenden Satz'});
  await laufend.getByRole('button', { name: /Anna/ }).click();
  await laufend.getByRole('button', { name: '11', exact: true }).click();
  await laufend.getByRole('button', { name: /Ben/ }).click();
  await laufend.getByRole('button', { name: '7', exact: true }).click();
  await expect(kiosk.getByRole('button',{name:'Ergebnis verbindlich bestätigen'})).toBeDisabled();
  await laufend.getByRole('button', { name: /Anna/ }).click();
  await laufend.getByRole('button', { name: '8', exact: true }).click();
  await expect(kiosk.getByText('Wertung nach Aufgabe: 1 : 2')).toBeVisible();
  await kiosk.getByLabel('Aufgabe während des Spiels').uncheck();
  if (satzweise) {
    await expect(kiosk.getByLabel('Spielerkennung 1 (Reihenfolge beliebig)')).toHaveCount(0);
    await kiosk.getByRole('button',{name:'Satz 1 speichern'}).click();
    await expect(kiosk.getByRole('status')).toContainText('Der Tisch bleibt belegt');
    await page.reload();
    await kiosk.getByRole('button',{name:/Tisch 1.*1 Satz gespeichert/}).click();
    await expect(kiosk.getByText('Gespeicherte Sätze: 11 : 8')).toBeVisible();
  } else {
    await kiosk.getByRole('button',{name:'Weiterer Satz'}).click();
  }
  await kiosk.getByRole('button',{name:/Anna.*gewinnt/}).last().click();
  await zahl(10).click();
  await expect(kiosk.getByText('12 : 10',{exact:true})).toBeVisible();
  const erstePIN = kiosk.getByLabel('Kennung Spieler/Helfer/Turnierleitung');
  await erstePIN.fill(code('hilfe'));
  await kiosk.getByRole('button', { name: 'Kennung prüfen', exact: true }).click();
  await expect(kiosk.getByText('Kennung berechtigt zur alleinigen Ergebnisfreigabe.')).toBeVisible();
  await expect(kiosk.getByLabel('Kennung zweite Spielseite oder anderer berechtigter Helfer / Turnierleitung')).toHaveCount(0);
  await erstePIN.fill(code('a'));
  await kiosk.getByRole('button', { name: 'Kennung prüfen', exact: true }).click();
  await kiosk.getByLabel('Kennung zweite Spielseite oder anderer berechtigter Helfer / Turnierleitung').fill(code('c'));
  await kiosk.getByRole('button',{name:'Ergebnis verbindlich bestätigen'}).click();
  await expect(kiosk.getByRole('alert')).toContainText('Die zweite Spielerkennung muss von der Gegenseite oder von einem Spieler mit Ergebnisrecht stammen.');
  const zweiteAnsicht = await page.context().newPage();
  await zweiteAnsicht.goto('./#/station/'+tid+'/spielfeld');
  await zweiteAnsicht.getByRole('button',{name:/Tisch 1/}).click();
  // Die zweite Person darf ihre Kennung zuerst eingeben; beide Seiten werden sicher zugeordnet.
  await erstePIN.fill(code('b'));
  await kiosk.getByRole('button', { name: 'Kennung prüfen', exact: true }).click();
  await kiosk.getByLabel('Kennung zweite Spielseite oder anderer berechtigter Helfer / Turnierleitung').fill(code('a'));
  await kiosk.getByRole('button',{name:'Ergebnis verbindlich bestätigen'}).click();
  await expect(kiosk.getByRole('status')).toContainText('Der Tisch ist wieder frei');
  await expect(kiosk.getByText('Derzeit keine laufenden Einzel- oder Doppelspiele.')).toBeVisible();
  await expect(zweiteAnsicht.getByText('Dieses Spiel ist nicht mehr verfügbar.')).toBeVisible();
  await expect(zweiteAnsicht.getByRole('button',{name:'Ergebnis verbindlich bestätigen'})).toHaveCount(0);
  await zweiteAnsicht.close();
  await page.evaluate(()=>location.hash='#/konto');
  await expect(kiosk).toBeVisible();
  await page.reload();
  await expect(kiosk.getByRole('heading',{name:'Spielfeld',exact:true})).toBeVisible();
  await ende();
  await start('pausenraum',15);
  // Ab 08.12.2026: nächste Spiele immer sichtbar, großer Knopf, Kennung nur einmal
  const naechste = kiosk.getByTestId('kiosk-naechste');
  await expect(naechste.getByRole('heading', { name: 'Als Nächstes' })).toBeVisible();
  await expect(naechste.locator('li')).not.toHaveCount(0);
  const bilder = `bilder/${test.info().project.name}`;
  mkdirSync(bilder, { recursive: true });
  if (!satzweise) await page.screenshot({ path: `${bilder}/p0812-kiosk-start.png`, fullPage: true });
  await kiosk.getByTestId('kiosk-pause-anmelden').click();
  await expect(kiosk.getByTestId('kiosk-zeit-30')).toHaveCount(0);
  await kiosk.getByTestId('kiosk-zeit-10').click();
  await kiosk.getByTestId('kiosk-kennung').fill(code('c'));
  await kiosk.getByTestId('kiosk-weiter').click();
  await expect(kiosk.getByText(/zurück um/)).toBeVisible();
  await expect(kiosk.getByText(/Heute danach noch 35 Minuten/)).toBeVisible();
  if (!satzweise) await page.screenshot({ path: `${bilder}/p0812-kiosk-bestaetigen.png`, fullPage: true });
  await kiosk.getByTestId('kiosk-bestaetigen').click();
  await expect(kiosk.getByRole('status')).toContainText('Pause bestätigt bis');
  await kiosk.getByTestId('kiosk-pause-anmelden').click();
  await kiosk.getByTestId('kiosk-zeit-5').click();
  await kiosk.getByTestId('kiosk-kennung').fill(code('c'));
  await kiosk.getByTestId('kiosk-weiter').click();
  await expect(kiosk.getByRole('alert')).toContainText('bereits Pause');
  await kiosk.getByTestId('kiosk-pause-beenden').click();
  await kiosk.getByTestId('kiosk-kennung').fill(code('c'));
  await kiosk.getByTestId('kiosk-weiter').click();
  await kiosk.getByTestId('kiosk-ende-bestaetigen').click();
  await expect(kiosk.getByRole('status')).toContainText('Pause beendet');
  await kiosk.getByTestId('kiosk-pause-anmelden').click();
  await kiosk.getByTestId('kiosk-zeit-5').click();
  await kiosk.getByTestId('kiosk-kennung').fill(code('c'));
  await kiosk.getByTestId('kiosk-weiter').click();
  await expect(kiosk.getByRole('alert')).toContainText('erst ab');
  await ende();
});
}
