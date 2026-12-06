import { expect } from 'vitest';
import { ART } from '@shared/protokoll';
import type { Api } from '../api';
import { Baukasten, LEITUNG } from './baukasten';
import { ausServer } from '../typen';
import { berechnen, inPause } from '../zustand';

/** Derselbe fachliche Kiosk-Test gegen den echten PHP- und den Java-Server. */
export async function stationIntegration(api:Api, konto:string) {
  const turnier=await api.turnierAnlegen(konto,{name:'Kiosk Integration',datum:null});
  const tid=turnier.turnier.id;
  const b=new Baukasten(Date.now()-120_000);
  b.e(ART.turnierDaten,{tische:2});
  for(const id of ['a','b','c'])b.spieler(id);
  b.konkurrenz('k',{modus:'jgj',bestOf:3, eingabe:'punkte'},['a','b','c']);
  b.auslosen('k');b.starten('k','gruppen');
  const spiel=Object.values(b.z.konkurrenzen.k!.spiele).find(s=>[s.a,s.b].sort().join(',')==='a,b')!;
  b.e(ART.spielAufgerufen,{konkurrenz:'k',spiel:spiel.id,tisch:1},LEITUNG);
  b.e(ART.spielGestartet,{konkurrenz:'k',spiel:spiel.id},LEITUNG);
  const gesendet=await api.senden(tid,turnier.token,b.liste.map((e,i)=>({id:'kiosk-seed-'+String(i).padStart(4,'0'),art:e.art,daten:e.daten,zeit:e.zeit,geraet:'kiosk-test'})));
  expect(gesendet.abgelehnt??[]).toEqual([]);
  const codes=await api.codesAnlegen(turnier.token,tid,[
    ...['a','b','c'].map(id=>({rolle:'spieler' as const,bezug:id,name:id})),
    {rolle:'helfer' as const,bezug:'ergebnis',name:'Ergebnishelfer',aufgaben:['ergebnisse']},
    {rolle:'helfer' as const,bezug:'kasse',name:'Kassenhelfer',aufgaben:['kasse']},
  ]);
  const code=(id:string)=>codes.codes.find(x=>x.bezug===id)!.code;
  const spielfeld=await api.stationOeffnen({turnier:tid,modus:'spielfeld',code:turnier.leitung.code});
  const pause=await api.stationOeffnen({turnier:tid,modus:'pausenraum',maxPause:15,code:turnier.leitung.code});
  expect(spielfeld.token).toMatch(/^st-/);
  const lesen=async(token:string)=>{
    const a=await api.stationEreignisse(token,tid,0);
    expect(a.mehr).toBe(false);
    return {seq:a.hoechsteSeq,z:berechnen(a.ereignisse.map(e=>ausServer(tid,e))),raw:a.ereignisse};
  };
  let stand=await lesen(spielfeld.token);
  const base={konkurrenz:'k',spiel:spiel.id,a:spiel.a!,b:spiel.b!,ergebnis:{saetze:[[11,8],[11,7]] as [number,number][]}};
  const codeA=code(spiel.a!),codeB=code(spiel.b!);
  const helferPIN=code('ergebnis'), helferKasse=code('kasse');
  const id=(n:number)=>'st-'+String(n).padStart(32,'0');
  await expect(api.abholen(tid,0,spielfeld.token)).rejects.toMatchObject({status:403});
  await expect(api.stationEreignisse(spielfeld.token,'FREMD123',0)).rejects.toMatchObject({status:403});
  await expect(api.stationPruefen(spielfeld.token,turnier.leitung.code)).rejects.toMatchObject({status:403});
  await expect(api.stationPruefen(spielfeld.token,turnier.leitung.code,'ergebnis')).resolves.toMatchObject({rolle:'leitung',darfErgebnis:true});
  await expect(api.stationPruefen(spielfeld.token,helferPIN,'ergebnis')).resolves.toMatchObject({rolle:'helfer',darfErgebnis:true});
  await expect(api.stationPruefen(spielfeld.token,helferKasse,'ergebnis')).rejects.toMatchObject({status:403});
  await expect(api.stationMelden(spielfeld.token,{...base,id:id(1),seq:stand.seq,codeA,codeB:codeA})).rejects.toMatchObject({status:400});
  await expect(api.stationMelden(spielfeld.token,{...base,id:id(2),seq:stand.seq,codeA,codeB:'00000000'})).rejects.toMatchObject({status:401});
  await expect(api.stationMelden(pause.token,{id:id(3),seq:stand.seq,codeA:code('c'),codeB:code('c'),minuten:16})).rejects.toMatchObject({status:400});
  await expect(api.stationMelden(pause.token,{id:id(4),seq:stand.seq,codeA:code('c'),codeB:codeA,minuten:5})).rejects.toMatchObject({status:400});
  const p=await api.stationMelden(pause.token,{id:id(5),seq:stand.seq,codeA:code('c'),codeB:code('c'),minuten:10});
  stand=await lesen(pause.token);
  expect(inPause(stand.z,'c',Date.now())).toBe(true);
  expect(stand.z.warnungen.some(w=>w.ereignis===p.id)).toBe(false);
  await expect(api.stationMelden(spielfeld.token,{...base,id:id(6),seq:stand.seq-1,codeA,codeB,spielerA:spiel.a!,spielerB:spiel.b!})).rejects.toMatchObject({status:409});
  // Eine Spielerkennung außerhalb der beiden gemeldeten Spielseiten wird bereits vom Server abgewiesen.
  await expect(api.stationMelden(spielfeld.token,{...base,id:id(7),seq:stand.seq,codeA,codeB:code('c'),spielerA:spiel.a!,spielerB:spiel.b!})).rejects.toMatchObject({status:403});
  stand=await lesen(spielfeld.token);
  expect(stand.z.konkurrenzen.k!.spiele[spiel.id]!.tisch).toBe(1);
  expect(stand.z.konkurrenzen.k!.spiele[spiel.id]!.eintrag).toBeNull();
  const einzelSatz = {id:id(9),seq:stand.seq,codeA,codeB,konkurrenz:'k',spiel:spiel.id,a:spiel.a!,b:spiel.b!,nummer:1,satz:[11,8] as [number,number]};
  await api.stationMelden(spielfeld.token,einzelSatz);
  stand=await lesen(spielfeld.token);
  expect(stand.z.konkurrenzen.k!.spiele[spiel.id]).toMatchObject({stationsSaetze:[[11,8]],status:'offen',tisch:1,eintrag:null});
  const aufgabe = {aufgabe:'a' as const, saetze:[[11,8]] as [number,number][], laufend:[7,3] as [number,number]};
  const anfrage={...base,ergebnis:aufgabe,id:id(8),seq:stand.seq,codeA,codeB,spielerA:spiel.a!,spielerB:spiel.b!};
  const erg=await api.stationMelden(spielfeld.token,anfrage);
  const wieder=await api.stationMelden(spielfeld.token,anfrage);
  expect(wieder.seq).toBe(erg.seq);
  stand=await lesen(spielfeld.token);
  expect(stand.z.konkurrenzen.k!.spiele[spiel.id]).toMatchObject({stand:'bestaetigt',status:'gespielt',tisch:null,ende:{tisch:1}});
  expect(stand.z.konkurrenzen.k!.spiele[spiel.id]!.eintrag?.ereignis).toBe(erg.id);
  expect(stand.z.konkurrenzen.k!.spiele[spiel.id]!.eintrag?.ergebnis).toMatchObject({
    art:'aufgabe', gewinner:'b', saetze:[[11,8],[7,11],[0,11]], satzA:1, satzB:2
  });
  const zweitesSpiel=Object.values(stand.z.konkurrenzen.k!.spiele).find(x=>x.id!==spiel.id&&x.a&&x.b&&!x.eintrag)!;
  const aufruf=await api.senden(tid,turnier.token,[
    {id:'kiosk-helper-pause-ende',art:ART.spielerPauseEnde,daten:{spieler:['c']},zeit:new Date().toISOString(),geraet:'kiosk-helper-test'},
    {id:'kiosk-helper-call',art:ART.spielAufgerufen,daten:{konkurrenz:'k',spiel:zweitesSpiel.id,tisch:2},zeit:new Date().toISOString(),geraet:'kiosk-helper-test'},
    {id:'kiosk-helper-start',art:ART.spielGestartet,daten:{konkurrenz:'k',spiel:zweitesSpiel.id},zeit:new Date().toISOString(),geraet:'kiosk-helper-test'},
  ]);
  expect(aufruf.abgelehnt??[]).toEqual([]);
  stand=await lesen(spielfeld.token);
  expect(stand.z.konkurrenzen.k!.spiele[zweitesSpiel.id]).toMatchObject({tisch:2,gestartet:expect.anything()});
  const helferErgebnisMeldung=await api.stationMelden(spielfeld.token,{
    id:id(10),seq:stand.seq,konkurrenz:'k',spiel:zweitesSpiel.id,a:zweitesSpiel.a!,b:zweitesSpiel.b!,
    codeA:helferPIN,spielerA:zweitesSpiel.a!,spielerB:zweitesSpiel.b!,ergebnis:{saetze:[[11,8],[11,7]]},
  });
  stand=await lesen(spielfeld.token);
  expect(stand.z.warnungen.some(w=>w.ereignis===helferErgebnisMeldung.id)).toBe(false);
  expect(stand.z.konkurrenzen.k!.spiele[zweitesSpiel.id]!.stand).toBe('bestaetigt');
  for(const c of [codeA,codeB,code('c'),helferPIN,helferKasse])expect(JSON.stringify(stand.raw)).not.toContain(c);
  const normal=await api.senden(tid,turnier.token,[{id:'forged-station-01',art:ART.stationErgebnis,daten:{},geraet:'kiosk-test',zeit:new Date().toISOString()}]);
  expect(normal.abgelehnt?.[0]?.fehler).toBe('keine_berechtigung');
  await expect(api.stationBeenden(spielfeld.token,{turnier:tid,code:codeA})).rejects.toMatchObject({status:403});
  await api.stationBeenden(spielfeld.token,{turnier:tid,code:turnier.leitung.code});
  await expect(api.stationStatus(spielfeld.token)).rejects.toMatchObject({status:401});
  await api.stationBeenden(pause.token,{turnier:tid,code:turnier.leitung.code});
}
