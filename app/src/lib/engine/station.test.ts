import {describe,expect,it} from 'vitest';
import {ART,type Autor} from '@shared/protokoll';
import {Baukasten,LEITUNG,saetze} from './test/baukasten';
import {inPause,pausenKonto} from './zustand';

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

describe('Pausenkiosk: Sperrzeit und Tageskontingent (ab 08.12.2026)', () => {
  const iso = (ms: number) => new Date(ms).toISOString();
  const pause = (t: Baukasten, id: string, von: number, min: number) => t.e(ART.stationPause, { spieler: [id], bis: iso(von + min * 60000) }, PA, von);
  const ende = (t: Baukasten, id: string, zeit: number) => t.e(ART.stationPauseEnde, { spieler: [id] }, PA, zeit);
  const warnung = (t: Baukasten, id: string) => t.z.warnungen.find((w) => w.ereignis === id)?.text ?? '';

  it('Standard 45 Minuten je Tag und 30 Minuten Sperrzeit; vorzeitiges Ende zählt nur die genommene Zeit', () => {
    const { t } = vorbereitung();
    const m = START + 60_000;
    expect(t.z.pauseKontingent).toBe(45);
    expect(t.z.pauseSperre).toBe(30);
    pause(t, 'c', m, 30);
    expect(inPause(t.z, 'c', m + 1000)).toBe(true);
    ende(t, 'c', m + 10 * 60000); // nach 10 Minuten beendet
    expect(inPause(t.z, 'c', m + 11 * 60000)).toBe(false);
    expect(pausenKonto(t.z, 'c', m + 11 * 60000)).toMatchObject({ genutzt: 10, rest: 35, laeuft: false, gesperrtBis: m + 40 * 60000 });
    const zuFrueh = pause(t, 'c', m + 20 * 60000, 10);
    expect(warnung(t, zuFrueh)).toMatch(/erst ab \d\d:\d\d Uhr/);
    const zuLang = pause(t, 'c', m + 41 * 60000, 40);
    expect(warnung(t, zuLang)).toContain('nur noch 35 Minuten');
    pause(t, 'c', m + 41 * 60000, 35);
    expect(inPause(t.z, 'c', m + 50 * 60000)).toBe(true);
    expect(pausenKonto(t.z, 'c', m + 80 * 60000).rest).toBe(0);
    const aufgebraucht = pause(t, 'c', m + 120 * 60000, 5);
    expect(warnung(t, aufgebraucht)).toContain('aufgebraucht');
  });

  it('Pausen von Leitung zählen nicht, beenden aber eine Kiosk-Pause; neuer Kalendertag beginnt von vorn', () => {
    const { t } = vorbereitung();
    const m = START + 60_000;
    t.e(ART.spielerPause, { spieler: ['c'], bis: iso(m + 30 * 60000) }, LEITUNG, m);
    t.e(ART.spielerPauseEnde, { spieler: ['c'] }, LEITUNG, m + 30 * 60000);
    expect(pausenKonto(t.z, 'c', m + 31 * 60000)).toMatchObject({ genutzt: 0, rest: 45, gesperrtBis: null });
    pause(t, 'c', m + 31 * 60000, 45);
    t.e(ART.spielerPauseEnde, { spieler: ['c'] }, LEITUNG, m + 36 * 60000);
    expect(pausenKonto(t.z, 'c', m + 37 * 60000).genutzt).toBe(5);
    // nächster Tag (Europe/Berlin): Kontingent wieder voll, Sperrzeit längst abgelaufen
    const morgen = START + 24 * 3600_000;
    expect(pausenKonto(t.z, 'c', morgen)).toMatchObject({ genutzt: 0, rest: 45, gesperrtBis: null });
  });

  it('Grenzen stellt nur die Leitung ein; 0 = ohne Grenze', () => {
    const { t } = vorbereitung();
    t.e(ART.turnierDaten, { pauseKontingent: 0, pauseSperre: 0 }, PA);
    expect(t.z.pauseKontingent).toBe(45);
    t.e(ART.turnierDaten, { pauseKontingent: 7, pauseSperre: 9 });
    expect([t.z.pauseKontingent, t.z.pauseSperre]).toEqual([45, 30]);
    t.e(ART.turnierDaten, { pauseKontingent: 0, pauseSperre: 0 });
    const m = START + 60_000;
    pause(t, 'c', m, 120);
    ende(t, 'c', m + 60000);
    expect(pausenKonto(t.z, 'c', m + 2 * 60000)).toMatchObject({ rest: null, gesperrtBis: null });
    pause(t, 'c', m + 2 * 60000, 120);
    expect(inPause(t.z, 'c', m + 3 * 60000)).toBe(true);
  });

  it('Pausenende ohne laufende Pause wird abgelehnt; nur Pausenraum-Helfer', () => {
    const { t } = vorbereitung();
    const m = START + 60_000;
    expect(warnung(t, ende(t, 'c', m))).toContain('keine Pause');
    pause(t, 'c', m, 10);
    const fremd = t.e(ART.stationPauseEnde, { spieler: ['c'] }, ST, m + 60000);
    expect(warnung(t, fremd)).toContain('nicht zulässig');
    expect(inPause(t.z, 'c', m + 2 * 60000)).toBe(true);
  });
});

describe('Beleg-Automatik an allen Tischen (ab 08.12.2026)', () => {
  it('autoAlle false schaltet alle Tische aus, true alle an', () => {
    const t = new Baukasten(START);
    t.e(ART.turnierDaten, { tische: 4 });
    t.e(ART.turnierDaten, { autoTisch: 2, autoAktiv: false });
    t.e(ART.turnierDaten, { autoAlle: false });
    expect(t.z.tischAutomatikAus).toEqual([1, 2, 3, 4]);
    t.e(ART.turnierDaten, { autoAlle: true });
    expect(t.z.tischAutomatikAus).toEqual([]);
  });
});

describe('Spielstart an der Spielfeld-Station (ab 09.12.2026)', () => {
  it('startet nur aufgerufene Spiele, Spielerkennung muss zum Spiel gehören, nur einmal', () => {
    const {t,s} = vorbereitung();
    const spiel = () => t.z.konkurrenzen.k!.spiele[s.id]!;
    const basis = {konkurrenz:'k',spiel:s.id,a:s.a,b:s.b};
    t.e(ART.stationStart,{...basis,spieler:'c'},ST);
    expect(spiel().gestartet ?? null).toBeNull();
    t.e(ART.stationStart,{...basis,spieler:s.a},PA);
    expect(spiel().gestartet ?? null).toBeNull();
    t.e(ART.stationStart,{...basis,a:s.b,b:s.a},ST);
    expect(spiel().gestartet ?? null).toBeNull();
    t.e(ART.stationStart,{...basis,spieler:s.b},ST);
    const erster = spiel().gestartet;
    expect(erster).not.toBeNull();
    expect(t.z.checkin[s.a!]).toBe(true);
    t.e(ART.stationStart,basis,ST);
    expect(spiel().gestartet).toBe(erster);
    expect(t.z.warnungen.at(-1)?.text).toContain('läuft schon');
  });
  it('Helfer-/Leitungsstart ohne Spieler-ID', () => {
    const {t,s} = vorbereitung();
    t.e(ART.stationStart,{konkurrenz:'k',spiel:s.id,a:s.a,b:s.b},ST);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.gestartet).not.toBeNull();
  });
});
