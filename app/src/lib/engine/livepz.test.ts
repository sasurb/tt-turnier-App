import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import {
  abgleichLesen,
  abgleichVermerk,
  geprueft,
  livePzFormular,
  livePzSpielerLink,
  spielerNrLesen,
  standText,
  STANDARD_WERTUNG,
  stichtage,
  vereinsNrLesen,
  wertLesen,
  wertungLesen,
} from './livepz';
import { TTVSH_VEREINE, vereinNormal } from './vereinsliste';
import { ungeprueftIn } from './abfragen';
import { Baukasten, HELFER } from './test/baukasten';
import { vereinsVorschlaege } from '../vereine';
import { HANDBUCH } from '../handbuch';
import { T } from '../texte';
import DATEI from '../daten/ttvsh-vereine.json';

/**
 * Ab 0.38: Wertung nur noch von Hand prüfen – die App liest aus rechtlichen Gründen keine Daten aus
 * TischtennisLive, myTischtennis oder click-TT aus.
 */
describe('Handeingabe', () => {
  it('liest geprüfte Werte, Spieler- und Vereinsnummern streng', () => {
    expect(wertLesen('1543')).toBe(1543);
    expect(wertLesen(' 0 ')).toBe(0);
    expect(wertLesen('4001')).toBeUndefined();
    expect(wertLesen('[1543]')).toBeUndefined();
    expect(wertLesen('15a')).toBeUndefined();
    expect(wertLesen('')).toBeUndefined();
    expect(spielerNrLesen('12345')).toBe(12345);
    expect(spielerNrLesen('https://ttvsh.tischtennislive.de/default.aspx?L1=Public&L2=Kontakt&L2P=54321&Page1=Bilanz')).toBe(54321);
    expect(spielerNrLesen('0')).toBeNull();
    expect(spielerNrLesen('<script>')).toBeNull();
    expect(vereinsNrLesen('368')).toBe(368);
    expect(vereinsNrLesen('1234567')).toBeNull();
    expect(vereinsNrLesen('abc')).toBeNull();
  });
  it('baut Formular der Vereins-Rangliste und den Verlaufslink aus eingetragenen Nummern', () => {
    expect(livePzSpielerLink(54321)).toBe('https://ttvsh.tischtennislive.de/default.aspx?L1=Public&L2=Kontakt&L2P=54321&Page1=Bilanz&SA=96&Page=EntwicklungTTR');
    expect(livePzSpielerLink(0)).toBeNull();
    expect(livePzSpielerLink(1.5)).toBeNull();
    expect(livePzSpielerLink(Number('1e12'))).toBeNull();
    expect(livePzFormular(368, 'aktuell')).toEqual({
      action: 'https://ttvsh.tischtennislive.de/default.aspx?L1=Ergebnisse&L2=LivePZ&Action=Filter',
      felder: { Typ: '1', Verein: '368', Geschlecht: '0', Alter: '0', Datum: '0', SpielBer: '1' },
    });
    expect(livePzFormular(368, '20260811').felder.Datum).toBe('20260811');
  });
  it('kein Einfügen oder Auslesen mehr: Modul bietet keine Listen-Leser an', async () => {
    const m = (await import('./livepz')) as Record<string, unknown>;
    for (const name of ['listeLesen', 'zuordnen', 'abgleichAusZeile', 'MYTT_SEITE']) expect(m[name]).toBeUndefined();
  });
  it('Hinweis nennt die rechtlichen Gründe, keine Anleitung zum Kopieren', () => {
    expect(T.livepz.rechtHinweis).toMatch(/rechtlichen Gründen/);
    const alle = JSON.stringify(T.livepz) + JSON.stringify(HANDBUCH.find((x) => x.id === 'abgleich'));
    expect(alle).not.toMatch(/Strg\+V|Strg\+C|Seitenquelltext|einfügen/i);
  });
});

describe('Vermerk, Einstellung und Stichtage', () => {
  it('liest Einstellung und Vermerk streng', () => {
    expect(wertungLesen({ quelle: 'qttr', stand: '20260811' }, STANDARD_WERTUNG)).toEqual({ quelle: 'qttr', stand: '20260811' });
    expect(wertungLesen({ quelle: 'x', stand: '2026' }, STANDARD_WERTUNG)).toEqual(STANDARD_WERTUNG);
    expect(wertungLesen(null, { quelle: 'eigen', stand: 'aktuell' })).toEqual(STANDARD_WERTUNG);
    expect(abgleichLesen({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1500, stern: true, nr: 5 })).toEqual({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1500 });
    expect(abgleichLesen({ quelle: 'livepz', stand: 'aktuell', am: '30.11.2026', wert: 1500 })).toBeUndefined();
    expect(abgleichLesen({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 99999 })).toBeUndefined();
    expect(abgleichLesen({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1, nr: -1, klammer: 'ja', x: '<script>' })).toEqual({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1 });
    expect(abgleichLesen(null)).toBeNull();
  });
  it('geprüft nur bei gleicher Quelle, passendem Stand und unverändertem Wert', () => {
    const a = abgleichVermerk(STANDARD_WERTUNG, new Date(2026, 10, 30), 1500);
    expect(a).toEqual({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1500 });
    expect(abgleichVermerk({ quelle: 'qttr', stand: '20260811' }, new Date(2026, 10, 30), null)).toEqual({ quelle: 'qttr', stand: '20260811', am: '2026-11-30', wert: null });
    expect(geprueft({ ttr: 1500, abgleich: a }, STANDARD_WERTUNG)).toBe(true);
    expect(geprueft({ ttr: 1520, abgleich: a }, STANDARD_WERTUNG)).toBe(false);
    expect(geprueft({ ttr: 1500, abgleich: a }, { quelle: 'qttr', stand: 'aktuell' })).toBe(false);
    expect(geprueft({ ttr: 1500, abgleich: a }, { quelle: 'livepz', stand: '20260811' })).toBe(false);
    expect(geprueft({ ttr: 1500, abgleich: a }, { quelle: 'eigen', stand: 'aktuell' })).toBe(false);
  });
  it('Stichtage 11.02./05./08./12., neuester zuerst', () => {
    expect(stichtage(new Date(2026, 10, 30))).toEqual(['20260811', '20260511', '20260211', '20251211']);
    expect(stichtage(new Date(2026, 11, 11))[0]).toBe('20261211');
    expect(stichtage(new Date(2027, 0, 5), 2)).toEqual(['20261211', '20260811']);
    expect(standText('20260811')).toBe('11.08.2026');
    expect(standText('aktuell')).toBe('aktuell');
  });
});

describe('Turnier: Einstellung, Übernahme, Hinweis vor der Auslosung', () => {
  function turnier() {
    const b = new Baukasten();
    b.e(ART.turnierAngelegt, { name: 'T', angaben: ['ttr'] });
    b.spieler('a', 1500, 'TuS Collegia Jübek');
    b.spieler('b', 1300, 'TuS Collegia Jübek');
    b.e(ART.spielerAngelegt, { id: 'h', vorname: 'H', nachname: 'Hobby', verein: '', ttr: 1025, ttrGeschaetzt: true });
    b.e(ART.spielerAngelegt, { id: 'l', vorname: 'L', nachname: 'Leitung', verein: '', begleitung: true });
    b.konkurrenz('k', {}, ['a', 'b', 'h']);
    return b;
  }
  it('Standard LivePZ aktuell, Leitung kann umstellen, Helfer nicht', () => {
    const b = turnier();
    expect(b.z.wertung).toEqual({ quelle: 'livepz', stand: 'aktuell' });
    b.e(ART.turnierDaten, { wertung: { quelle: 'qttr', stand: '20260811' } }, HELFER);
    expect(b.z.wertung.quelle).toBe('livepz');
    b.e(ART.turnierDaten, { wertung: { quelle: 'qttr', stand: '20260811' } });
    expect(b.z.wertung).toEqual({ quelle: 'qttr', stand: '20260811' });
  });
  it('zählt Ungeprüfte (ohne Hobby und Begleitung) und übernimmt Wert samt Vermerk', () => {
    const b = turnier();
    const k = () => b.z.konkurrenzen.k!;
    expect(ungeprueftIn(b.z, k())).toBe(2);
    b.e(ART.spielerGeaendert, { id: 'a', ttr: 1543, abgleich: { quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1543, nr: 12345 } });
    expect(b.z.spieler.a!.ttr).toBe(1543);
    expect(b.z.spieler.a!.abgleich).toEqual({ quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1543 });
    expect(ungeprueftIn(b.z, k())).toBe(1);
    // Von Hand geändert → wieder ungeprüft
    b.e(ART.spielerGeaendert, { id: 'a', ttr: 1600 });
    expect(ungeprueftIn(b.z, k())).toBe(2);
    // Eigene Werte → kein Hinweis
    b.e(ART.turnierDaten, { wertung: { quelle: 'eigen', stand: 'aktuell' } });
    expect(ungeprueftIn(b.z, k())).toBe(0);
  });
  it('Hobbyspieler mit amtlichem Wert: geschätzt fällt weg', () => {
    const b = turnier();
    b.e(ART.spielerGeaendert, { id: 'h', ttr: 1180, ttrGeschaetzt: false, abgleich: { quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1180 } });
    expect(b.z.spieler.h!.ttrGeschaetzt).toBe(false);
    expect(ungeprueftIn(b.z, b.z.konkurrenzen.k!)).toBe(2);
  });
  it('ungültiger Vermerk wird ignoriert, null entfernt ihn', () => {
    const b = turnier();
    b.e(ART.spielerGeaendert, { id: 'b', abgleich: { quelle: 'livepz', stand: 'x', am: '2026-11-30', wert: 1 } });
    expect(b.z.spieler.b!.abgleich).toBeUndefined();
    b.e(ART.spielerGeaendert, { id: 'b', abgleich: { quelle: 'livepz', stand: 'aktuell', am: '2026-11-30', wert: 1300 } });
    expect(b.z.spieler.b!.abgleich?.wert).toBe(1300);
    b.e(ART.spielerGeaendert, { id: 'b', abgleich: null });
    expect(b.z.spieler.b!.abgleich).toBeNull();
  });
});

describe('Vereinsnamen TTVSH', () => {
  it('nur Namen, ohne Nummern, Quelle oder Stand; eindeutig und ohne Sammelposten', () => {
    expect(Object.keys(DATEI)).toEqual(['vereine']);
    expect(TTVSH_VEREINE.length).toBeGreaterThan(350);
    expect(TTVSH_VEREINE.every((v) => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 60)).toBe(true);
    expect(new Set(TTVSH_VEREINE.map(vereinNormal)).size).toBe(TTVSH_VEREINE.length);
    for (const n of ['Gastverein', 'Gastverein Jugend', 'anderer Verband', 'ATTV/DTTB']) expect(TTVSH_VEREINE).not.toContain(n);
    expect(TTVSH_VEREINE.some((v) => /^KTTV\b/.test(v))).toBe(false);
    expect(JSON.stringify(DATEI)).not.toMatch(/tischtennislive|quelle|"nr"/i);
  });
  it('kommt als Vorschlag beim Eintippen, eigene zuerst, ohne Doppelte', () => {
    const v = vereinsVorschlaege(['TTC Neu', 'ATSV Stockelsdorf']);
    expect(v).toContain('TTC Neu');
    expect(v.filter((x) => x.toLowerCase() === 'atsv stockelsdorf')).toHaveLength(1);
    expect(vereinsVorschlaege([], false)).not.toContain('ATSV Stockelsdorf');
  });
});

describe('Handbuch', () => {
  it('hat das Kapitel „Wertung prüfen“ ohne Aktualisierung der Vereinsliste', () => {
    const k = HANDBUCH.find((x) => x.id === 'abgleich');
    expect(k?.titel).toBe('Wertung prüfen');
    expect(k?.abschnitte.map((a) => a.titel)).not.toContain('Vereinsliste aktualisieren (einmal im Jahr)');
    expect(k?.einleitung).toMatch(/rechtlichen Gründen/);
  });
});
