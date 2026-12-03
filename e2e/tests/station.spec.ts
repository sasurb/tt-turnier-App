import { expect, test } from '@playwright/test';
import { ADMIN } from './einrichten';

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
  const codes=await post('codes.anlegen',{turnier:tid,eintraege:['a','b','c'].map(bezug=>({rolle:'spieler',bezug,name:bezug}))},t.token);
  const code=(id:string)=>codes.codes.find((x:{bezug:string})=>x.bezug===id).code;
  const kiosk=page.getByTestId('kiosk');
  async function start(typ:string,max?:number){
    await page.goto('./#/station/'+tid+'/'+typ);
    await expect(kiosk).toBeVisible();
    if(max!==undefined)await kiosk.getByLabel('Maximale Pause in Minuten').fill(String(max));
    await kiosk.getByLabel('Leitungs-/Helferkennung').fill(lead);
    await kiosk.getByRole('button',{name:'Station freigeben',exact:true}).click();
  }
  async function ende(){
    await kiosk.getByRole('button',{name:'Station beenden',exact:true}).click();
    await kiosk.getByLabel('Leitungs- oder Helferkennung').fill(code('a'));
    await kiosk.getByRole('button',{name:'Beenden bestätigen'}).click();
    await expect(kiosk.getByRole('alert')).toBeVisible();
    await kiosk.getByLabel('Leitungs- oder Helferkennung').fill(lead);
    await kiosk.getByRole('button',{name:'Beenden bestätigen'}).click();
    await expect(kiosk).toHaveCount(0);
  }
  await start('spielfeld');
  await kiosk.getByRole('button',{name:/Tisch 1/}).click();
  await kiosk.getByRole('button',{name:/Anna.*gewinnt/}).click();
  await kiosk.getByLabel('Verliererpunkte').fill('7');
  const anzeige = kiosk.getByRole('group', { name: 'Satzstand', exact: true });
  await expect(anzeige).toContainText('1 : 0');
  await kiosk.getByLabel('Beide Punktzahlen eingeben').check();
  await expect(kiosk.getByLabel(/Punkte Anna/)).toHaveValue('11');
  await kiosk.getByLabel(/Punkte Ben/).fill('8');
  await kiosk.getByLabel('Beide Punktzahlen eingeben').uncheck();
  await expect(kiosk.getByLabel('Verliererpunkte')).toHaveValue('8');
  await kiosk.getByLabel('Aufgabe während des Spiels').check();
  await kiosk.getByRole('button',{name:/Anna.*gibt auf/}).click();
  const laufend = kiosk.getByRole('group',{name:'Punkte im laufenden Satz'});
  await laufend.getByLabel(/Anna/).fill('11');
  await laufend.getByLabel(/Ben/).fill('7');
  await expect(kiosk.getByRole('button',{name:'Ergebnis verbindlich bestätigen'})).toBeDisabled();
  await laufend.getByLabel(/Anna/).fill('8');
  await expect(kiosk.getByText('Wertung nach Aufgabe: 1 : 2')).toBeVisible();
  await kiosk.getByLabel('Aufgabe während des Spiels').uncheck();
  if (satzweise) {
    await kiosk.getByLabel('Kennung linke Spielseite').fill(code('a'));
    await kiosk.getByLabel('Kennung rechte Spielseite').fill(code('b'));
    await kiosk.getByRole('button',{name:'Satz 1 speichern'}).click();
    await expect(kiosk.getByRole('status')).toContainText('Der Tisch bleibt belegt');
    await page.reload();
    await kiosk.getByRole('button',{name:/Tisch 1.*1 Satz gespeichert/}).click();
    await expect(kiosk.getByText('Gespeicherte Sätze: 11 : 8')).toBeVisible();
  } else {
    await kiosk.getByRole('button',{name:'Weiterer Satz'}).click();
  }
  await kiosk.getByRole('button',{name:/Anna.*gewinnt/}).last().click();
  await kiosk.getByLabel('Verliererpunkte').last().fill('10');
  await expect(kiosk.getByText('12 : 10',{exact:true})).toBeVisible();
  await kiosk.getByLabel('Kennung linke Spielseite').fill(code('a'));
  await kiosk.getByLabel('Kennung rechte Spielseite').fill(code('c'));
  await kiosk.getByRole('button',{name:'Ergebnis verbindlich bestätigen'}).click();
  await expect(kiosk.getByRole('alert')).toContainText('Kennungen passen nicht');
  const zweiteAnsicht = await page.context().newPage();
  await zweiteAnsicht.goto('./#/station/'+tid+'/spielfeld');
  await zweiteAnsicht.getByRole('button',{name:/Tisch 1/}).click();
  await kiosk.getByLabel('Kennung linke Spielseite').fill(code('a'));
  await kiosk.getByLabel('Kennung rechte Spielseite').fill(code('b'));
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
  await kiosk.getByLabel('Spielerkennung',{exact:true}).fill(code('c'));
  await kiosk.getByRole('button',{name:'Weiter',exact:true}).click();
  await expect(kiosk.getByRole('button',{name:'30 Min.'})).toBeDisabled();
  await kiosk.getByRole('button',{name:'10 Min.'}).click();
  await expect(kiosk.getByText(/Voraussichtlich zurück um/)).toBeVisible();
  await kiosk.getByLabel('Spielerkennung erneut eingeben').fill(code('b'));
  await kiosk.getByRole('button',{name:'Pause bestätigen'}).click();
  await expect(kiosk.getByRole('alert')).toContainText('Kennungen stimmen nicht überein');
  await kiosk.getByLabel('Spielerkennung',{exact:true}).fill(code('c'));
  await kiosk.getByRole('button',{name:'Weiter',exact:true}).click();
  await kiosk.getByRole('button',{name:'10 Min.'}).click();
  await kiosk.getByLabel('Spielerkennung erneut eingeben').fill(code('c'));
  await kiosk.getByRole('button',{name:'Pause bestätigen'}).click();
  await expect(kiosk.getByRole('status')).toContainText('Pause bestätigt bis');
  await ende();
});
}
