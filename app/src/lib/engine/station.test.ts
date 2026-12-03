import {describe,expect,it} from 'vitest';
import {ART,type Autor} from '@shared/protokoll';
import {Baukasten,LEITUNG,saetze} from './test/baukasten';
import {inPause} from './zustand';

const START=Date.UTC(2026,10,20,9);
const ST:Autor={rolle:'helfer',name:'Spielfeld',aufgaben:['ergebnisse']};
const PA:Autor={rolle:'helfer',name:'Pausenraum',aufgaben:['aufruf']};
function vorbereitung(eingabe: 'punkte' | 'saetze' = 'punkte'){
  const t=new Baukasten(START);
  t.e(ART.turnierDaten,{tische:2});
  for(const s of ['a','b','c'])t.spieler(s);
  t.konkurrenz('k',{modus:'jgj',bestOf:3,eingabe},['a','b','c']);t.auslosen('k');t.starten('k','gruppen');
  const s=Object.values(t.z.konkurrenzen.k!.spiele).find(x=>[x.a,x.b].sort().join(',')==='a,b')!;
  t.e(ART.spielAufgerufen,{konkurrenz:'k',spiel:s.id,tisch:1});
  const daten={konkurrenz:'k',spiel:s.id,a:s.a,b:s.b,spielerA:s.a,spielerB:s.b,ergebnis:saetze(7,8)};
  return {t,s,daten};
}
describe('Kiosk-Fachregeln',()=>{
  it('nur gestartet, zwei richtige Seiten, amtlich bestätigt, Tisch frei, nicht überschreibbar',()=>{
    const {t,s,daten}=vorbereitung();
    t.e(ART.stationErgebnis,daten,ST);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.eintrag).toBeNull();
    t.e(ART.spielGestartet,{konkurrenz:'k',spiel:s.id},LEITUNG);
    t.e(ART.stationErgebnis,{...daten,spielerB:'c'},ST);
    t.e(ART.stationErgebnis,{...daten,spielerB:daten.spielerA},ST);
    t.e(ART.stationErgebnis,{...daten,ergebnis:saetze(7)},ST);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.tisch).toBe(1);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.eintrag).toBeNull();
    const id=t.e(ART.stationErgebnis,daten,ST);
    expect(t.z.konkurrenzen.k!.spiele[s.id]).toMatchObject({stand:'bestaetigt',status:'gespielt',tisch:null,ende:{tisch:1},eintrag:{ereignis:id,amtlich:true}});
    t.e(ART.stationErgebnis,{...daten,ergebnis:saetze(-7,-8)},ST);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.eintrag?.ereignis).toBe(id);
  });
  it.each(['punkte','saetze'] as const)('Zwischensatz bleibt offen und ist nur einmal speicherbar (%s)', eingabe => {
    const {t,s,daten} = vorbereitung(eingabe);
    const spiel = () => t.z.konkurrenzen.k!.spiele[s.id]!;
    t.e(ART.spielGestartet,{konkurrenz:'k',spiel:s.id},LEITUNG);
    const satz = eingabe === 'punkte' ? [11,7] : [1,0];
    const erster = {...daten, nummer:1, satz};
    t.e(ART.stationSatz, erster, ST);
    t.e(ART.stationSatz, erster, ST);
    t.e(ART.stationSatz, {...erster,nummer:2}, ST);
    expect(spiel()).toMatchObject({stationsSaetze:[satz], status:'offen', tisch:1, eintrag:null});
    t.e(ART.stationErgebnis,{...daten,ergebnis:eingabe === 'punkte' ? saetze(-7,-8) : {stand:[0,2]}},ST);
    expect(spiel().eintrag).toBeNull();
    t.e(ART.stationErgebnis,{...daten,ergebnis:eingabe === 'punkte' ? saetze(7,8) : {stand:[2,0]}},ST);
    expect(spiel()).toMatchObject({stand:'bestaetigt',tisch:null,ergebnis:{satzA:2,satzB:0}});
  });
  it('keine Pause bei Aufruf, maximal 120 Minuten, laufende Pause nicht verlängerbar',()=>{
    const {t,s}=vorbereitung();
    const jetzt=START+60000;
    const bis=new Date(jetzt+10*60000).toISOString();
    t.e(ART.stationPause,{spieler:[s.a],bis},PA,jetzt);
    expect(inPause(t.z,s.a!,jetzt)).toBe(false);
    t.e(ART.stationPause,{spieler:['c'],bis:new Date(jetzt+121*60000).toISOString()},PA,jetzt);
    expect(inPause(t.z,'c',jetzt)).toBe(false);
    t.e(ART.stationPause,{spieler:['c'],bis},PA,jetzt);
    expect(inPause(t.z,'c',jetzt)).toBe(true);
    t.e(ART.stationPause,{spieler:['c'],bis:new Date(jetzt+20*60000).toISOString()},PA,jetzt+1000);
    expect(t.z.pausen.c).toBe(bis);
    expect(inPause(t.z,'c',jetzt+10*60000)).toBe(false);
  });
});
