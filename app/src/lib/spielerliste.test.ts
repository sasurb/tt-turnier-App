import { describe, expect, it } from 'vitest';
import { vereinsVorgabeLesen, vorgabeErsetzen } from './engine/vereinsvorgabe';
import { leererZustand } from './engine/zustand';
import { meldeSortieren, vereinKuerzel } from './spielerliste';
import { kurzNameNach, kurzNamenVon, mindestpauseWahl, seitenWartezeit, wartezeitBei } from './spielerliste';

const p = (vorname: string, nachname: string) => ({ vorname, nachname });

describe('Leitstand-Namen nach Namensform (0.27)', () => {
  it('Vorname gewählt: Vorname und Anfangsbuchstabe des Nachnamens', () => {
    expect(kurzNameNach(p('Jörg', 'Hansen'), true)).toBe('Jörg H.');
  });
  it('Nachname gewählt: Nachname und Anfangsbuchstabe des Vornamens', () => {
    expect(kurzNameNach(p('Jörg', 'Hansen'), false)).toBe('Hansen J.');
    expect(kurzNameNach(p('ömer', 'özdemir'), false)).toBe('özdemir Ö.');
  });
  it('nur ein Name eingetragen: immer der volle Name', () => {
    expect(kurzNameNach(p('Ruth', ''), true)).toBe('Ruth');
    expect(kurzNameNach(p('Ruth', ''), false)).toBe('Ruth');
    expect(kurzNameNach(p('', 'Hansen'), true)).toBe('Hansen');
    expect(kurzNameNach(p('  ', '  '), true)).toBe('?');
    expect(kurzNameNach(undefined, true)).toBe('?');
  });
  it('gleiche Kurzform bei zwei Spielern: beide mit vollem Namen', () => {
    const sp = { a: p('Jan', 'Hansen'), b: p('Jörg', 'Hansen'), c: p('Ruth', ''), d: p('Dirk', 'Meyer') };
    const n = kurzNamenVon(sp, false);
    expect(n.get('a')).toBe('Hansen Jan');
    expect(n.get('b')).toBe('Hansen Jörg');
    expect(n.get('c')).toBe('Ruth');
    expect(n.get('d')).toBe('Meyer D.');
    const v = kurzNamenVon(sp, true);
    expect(v.get('a')).toBe('Jan H.');
    expect(v.get('b')).toBe('Jörg H.');
  });
});

describe('Wartezeit je Seite (0.27)', () => {
  const warten = new Map([['a1', 5], ['a2', 40], ['b1', 12]]);
  it('Seite wartet so lange wie ihr am längsten wartender Spieler; ohne Spiel = unendlich', () => {
    expect(seitenWartezeit(['a1', 'a2'], warten)).toBe(40);
    expect(seitenWartezeit(['b1'], warten)).toBe(12);
    expect(seitenWartezeit(['neu'], warten)).toBe(Infinity);
    expect(seitenWartezeit([], warten)).toBe(-1);
  });
  it('Zeit steht nur bei der Seite, die länger wartet', () => {
    expect(wartezeitBei(40, 12)).toEqual({ a: true, b: false });
    expect(wartezeitBei(3, 12)).toEqual({ a: false, b: true });
    expect(wartezeitBei(7, 7)).toEqual({ a: true, b: true });
    expect(wartezeitBei(Infinity, 12)).toEqual({ a: true, b: false });
    expect(wartezeitBei(Infinity, Infinity)).toEqual({ a: false, b: false });
    expect(wartezeitBei(-1, 12)).toEqual({ a: false, b: true });
  });
});

describe('Mindestpause-Auswahl (0.27)', () => {
  it('Standardwerte, abweichender Wert wird einsortiert', () => {
    expect(mindestpauseWahl(5)).toEqual([0, 2, 3, 5, 8, 10, 15]);
    expect(mindestpauseWahl(7)).toEqual([0, 2, 3, 5, 7, 8, 10, 15]);
  });
});

describe('Vereinsvorgaben', () => {
  it('validiert Kürzel und Farben und ersetzt einen Verein unabhängig von Großschreibung', () => {
    expect(vereinsVorgabeLesen({verein:'TTC Husum',kurz:'abcdef',farbe:'#1d4ed8'})).toBeNull();
    expect(vereinsVorgabeLesen({verein:'TTC Husum',kurz:'HUS',farbe:'red'})).toBeNull();
    const v = vereinsVorgabeLesen({verein:' TTC Husum ',kurz:'hus',farbe:'#1d4ed8'})!;
    expect(v.kurz).toBe('HUS');
    expect(vorgabeErsetzen([v], {...v,verein:'ttc husum',kurz:'TH'})).toHaveLength(1);
  });
  it('benutzt die Turniervorgabe auf allen Geräten und reserviert ihr Kürzel', () => {
    const z = leererZustand();
    z.spieler = { a: {id:'a',vorname:'A',nachname:'A',verein:'TTC Husum'}, b:{id:'b',vorname:'B',nachname:'B',verein:'TTC Husum II'} };
    z.spielerReihe = ['a','b'];
    z.vereinsvorgaben = [{verein:'ttc husum',kurz:'HUS',farbe:'#be185d'}];
    const m = vereinKuerzel(z);
    expect(m.get('TTC Husum')).toEqual({kurz:'HUS',farbe:'#be185d'});
    expect(m.get('TTC Husum II')?.kurz).not.toBe('HUS');
    z.vereinsvorgaben.push({ verein: 'TTC Husum II', kurz: 'HUS', farbe: '#0f766e' });
    z.spieler.c = { id: 'c', vorname: 'C', nachname: 'C', verein: 'TTC HUSUM' };
    z.spielerReihe.push('c');
    const kollidiert = vereinKuerzel(z);
    expect(kollidiert.get('TTC HUSUM')).toEqual(kollidiert.get('TTC Husum'));
    expect(kollidiert.get('TTC Husum II')).toEqual({ kurz: 'HUS2', farbe: '#0f766e' });
  });
});

describe('meldeSortieren (ab 0.33)', () => {
  const spieler = {
    a: { vorname: 'Zoe', nachname: 'Alpha', verein: 'TTC B', ttr: 1400, klasse: 'B' },
    b: { vorname: 'Adam', nachname: 'Zulu', verein: 'TTC A', ttr: 1600, klasse: 'A' },
    c: { vorname: 'Ben', nachname: 'Beta', verein: '', ttr: null, klasse: null },
    d: { vorname: 'Adam', nachname: 'Beta', verein: 'TTC A', ttr: 1200, klasse: '' },
  };

  it('sortiert standardmäßig nach Nachname und dann Vorname', () => {
    expect(meldeSortieren(['b', 'd', 'c', 'a'], spieler, 'nachname')).toEqual(['a', 'd', 'c', 'b']);
  });

  it('sortiert nach Vorname und danach Nachname', () => {
    expect(meldeSortieren(['a', 'c', 'b', 'd'], spieler, 'vorname')).toEqual(['d', 'b', 'c', 'a']);
  });

  it.each(['ttr_ab', 'ttr_auf'] as const)('lässt fehlende TTR-Werte bei %s am Ende', (richtung) => {
    const ids = meldeSortieren(['c', 'a', 'd', 'b'], spieler, richtung);
    expect(ids.at(-1)).toBe('c');
    expect(ids.slice(0, 3)).toEqual(richtung === 'ttr_ab' ? ['b', 'a', 'd'] : ['d', 'a', 'b']);
  });

  it('sortiert Vereine und Klassen, leere Angaben zuletzt', () => {
    expect(meldeSortieren(['a', 'c', 'b', 'd'], spieler, 'verein')).toEqual(['d', 'b', 'a', 'c']);
    expect(meldeSortieren(['a', 'c', 'b', 'd'], spieler, 'klasse')).toEqual(['b', 'a', 'd', 'c']);
  });
});
