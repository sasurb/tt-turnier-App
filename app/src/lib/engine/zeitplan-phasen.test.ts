import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { endrundeErstellen } from './abfragen';
import { einstFuer, inEndrunde } from './modell';
import { platzGruppenBilden } from './zustand';
import { Baukasten, LEITUNG, saetze } from './test/baukasten';
import { spielDauerMin, zeitplan } from './zeitplan';

const MIN = 60_000;
const START = Date.UTC(2026, 10, 14, 10);
const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
function aufbau(modus: 'gruppen_ko' | 'gruppen_platz', bestOf: 3 | 5, endrunde: 3 | 5 | 7 | null) {
  const t = new Baukasten(START);
  for (const [i, id] of ids.entries()) t.spieler(id, 2000 - i * 50);
  t.e(ART.turnierDaten, { tische: 4, satzMinuten: 4, pause: 0 });
  t.konkurrenz('k', { modus, bestOf, gruppenGroesse: 4, aufsteiger: 2, endrunde: { bestOf: endrunde, mannschaft: null } }, ids);
  return t;
}
const dauer = (e: {start: number; ende: number}) => (e.ende - e.start) / MIN;

describe('GPT: phasenbezogene Prognose der Gewinnsätze', () => {
  for (const modus of ['gruppen_ko', 'gruppen_platz'] as const) {
    for (const [vorrunde, hauptrunde, d1, d2] of [[3,5,12,18],[5,3,18,12],[3,7,12,24],[3,null,12,12]] as const) {
      it(modus + ': vor Auslosung, während Vorrunde und nach Phasenwechsel ' + vorrunde + '/' + hauptrunde, () => {
        const t = aufbau(modus, vorrunde, hauptrunde);
        const planPruefen = (vorhanden: boolean) => {
          const p = zeitplan(t.z, START);
          expect(p.nichtPlanbar).toBe(0);
          const eintraege = [...p.spiele.values()];
          const vor = eintraege.filter(e => vorhanden ? e.spiel !== null : e.titel.startsWith('Gruppe '));
          const nach = eintraege.filter(e => !vor.includes(e));
          expect(vor).toHaveLength(12);
          expect(nach).toHaveLength(modus === 'gruppen_ko' ? 3 : 12);
          expect(vor.every(e => dauer(e) === d1)).toBe(true);
          expect(nach.every(e => dauer(e) === d2)).toBe(true);
          expect(Math.min(...nach.map(e => e.start))).toBeGreaterThanOrEqual(Math.max(...vor.map(e => e.ende)));
          expect(p.konkurrenzEnde.get('k')).toBe(Math.max(...nach.map(e => e.ende)));
        };
        planPruefen(false);
        t.auslosen('k');
        t.starten('k','gruppen');
        planPruefen(true);
        for (const s of Object.values(t.z.konkurrenzen.k!.spiele)) {
          t.ergebnis('k', s.id, saetze(...Array.from({length: (vorrunde+1)/2}, () => 5)));
        }
        if (modus === 'gruppen_ko') {
          t.e(ART.auslosung, endrundeErstellen(t.z,t.z.konkurrenzen.k!,1)!);
          t.starten('k','ko');
        } else {
          const pg = platzGruppenBilden(t.z.konkurrenzen.k!);
          if (!pg.ok) throw new Error(pg.grund);
          t.e(ART.phaseGestartet, { konkurrenz:'k', phase:'ko', gruppen:pg.gruppen.map(g=>g.mitglieder) });
        }
        const k = t.z.konkurrenzen.k!;
        expect(k.gestartet.ko).toBe(true);
        const p = zeitplan(t.z, START + MIN);
        expect(p.nichtPlanbar).toBe(0);
        const eintraege = [...p.spiele.values()];
        expect(eintraege).toHaveLength(modus === 'gruppen_ko' ? 3 : 12);
        for (const e of eintraege) {
          expect(e.spiel).not.toBeNull();
          const s = k.spiele[e.spiel!]!;
          expect(inEndrunde(k,s)).toBe(true);
          expect(einstFuer(k,s).bestOf).toBe(hauptrunde ?? vorrunde);
          expect(dauer(e)).toBe(d2);
        }
        const offen = Object.values(k.spiele).find(s=>s.status==='offen' && inEndrunde(k,s))!;
        expect(offen).toBeDefined();
        t.e(ART.spielAufgerufen,{konkurrenz:'k',spiel:offen.id,tisch:1},LEITUNG,START+2*MIN);
        const laufend = zeitplan(t.z, START+3*MIN).spiele.get('k/'+offen.id)!;
        expect(laufend.laeuft).toBe(true);
        expect(laufend.ende).toBe(START+(2+d2)*MIN);
        t.e(ART.spielGestartet,{konkurrenz:'k',spiel:offen.id},LEITUNG,START+4*MIN);
        const gestartet = zeitplan(t.z, START+5*MIN).spiele.get('k/'+offen.id)!;
        expect(gestartet.ende).toBe(START+(4+d2-2)*MIN);
      });
    }
  }

  it('feste Satzzahl und unterschiedliche Konkurrenzen bleiben getrennt', () => {
    const t = new Baukasten(START);
    for (const id of ids) t.spieler(id);
    t.e(ART.turnierDaten, {tische: 1, satzMinuten:4, pause:0});
    t.konkurrenz('kurz', {modus:'jgj', bestOf:3}, ids.slice(0,2));
    t.konkurrenz('lang', {modus:'jgj', bestOf:7}, ids.slice(2,4));
    t.konkurrenz('fest', {modus:'schweizer', bestOf:5, festeSaetze:2, runden:1}, ids.slice(4,8));
    expect(spielDauerMin(t.z.konkurrenzen.kurz!,4)).toBe(12);
    expect(spielDauerMin(t.z.konkurrenzen.lang!,4)).toBe(24);
    expect(spielDauerMin(t.z.konkurrenzen.fest!,4)).toBe(10);
    const p = zeitplan(t.z, START);
    expect(p.nichtPlanbar).toBe(0);
    expect([...p.spiele.values()].map(e=>[e.konkurrenz,dauer(e)]).sort()).toEqual([['fest',10],['fest',10],['kurz',12],['lang',24]]);
    expect(p.ende).toBe(START+56*MIN);
  });
});
