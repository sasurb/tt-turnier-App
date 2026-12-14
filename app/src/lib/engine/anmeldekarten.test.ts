import { describe, expect, it } from 'vitest';
import { ART, type AnmeldungInfo, type AnmeldungKonkurrenz } from '@shared/protokoll';
import { Baukasten } from './test/baukasten';
import { kassenZeile } from './kasse';
import { ermaessigt, ermaessigungLesen, jugendAbJahrgang, mitErmaessigung, startgeldFuer, startgeldText } from './startgeld';
import { anmeldeKonkurrenzen, jahrgangUebernehmen } from './anmeldung';
import { konkurrenzenFuerWeg, meldewege, wegeDesTurniers } from '../ui/meldewege';

/**
 * Paket 08.12.2026 „Anmeldung mit Konkurrenz-Karten“: ermäßigtes Startgeld nach Jahrgang (5 € Erwachsene / Jugend frei),
 * Kartendaten für die Anmeldeseite und die drei Meldewege allein / als Doppel / Mannschaft.
 */
describe('Startgeld mit Ermäßigung nach Jahrgang', () => {
  const k = { startgeld: 500, ermaessigung: { betrag: 0, abJahrgang: 2008, text: 'Jugend' } };

  it('rechnet je Jahrgang; ohne Jahrgang volles Startgeld', () => {
    expect(startgeldFuer(k, 2008)).toBe(0);
    expect(startgeldFuer(k, 2012)).toBe(0);
    expect(startgeldFuer(k, 2007)).toBe(500);
    expect(startgeldFuer(k, null)).toBe(500);
    expect(startgeldFuer(k, undefined)).toBe(500);
    expect(ermaessigt(k, 2010)).toBe(true);
    expect(startgeldFuer({ startgeld: null, ermaessigung: k.ermaessigung }, 2010)).toBe(0);
    // Ermäßigung höher als das volle Startgeld zählt höchstens als volles Startgeld
    expect(startgeldFuer({ startgeld: 300, ermaessigung: { betrag: 400, abJahrgang: 2008, text: '' } }, 2010)).toBe(300);
  });

  it('Anzeige', () => {
    expect(startgeldText(k)).toBe('5 € · Jugend (Jg. 2008 und jünger) frei');
    expect(startgeldText({ startgeld: 750, ermaessigung: { betrag: 250, abJahrgang: 2009, text: '' } })).toBe('7,50 € · ermäßigt (Jg. 2009 und jünger) 2,50 €');
    expect(startgeldText({ startgeld: 1200 })).toBe('12 €');
    expect(startgeldText({ startgeld: null })).toBe('');
    expect(mitErmaessigung([{ startgeld: 500 }, k])).toBe(true);
    expect(mitErmaessigung([{ startgeld: null, ermaessigung: k.ermaessigung }])).toBe(false);
  });

  it('Vorschlag Jugend U19 nach Saison (1. Juli)', () => {
    expect(jugendAbJahrgang('2026-12-29')).toBe(2008);
    expect(jugendAbJahrgang('2027-03-14')).toBe(2008);
    expect(jugendAbJahrgang('2027-08-01')).toBe(2009);
  });

  it('liest nur gültige Werte', () => {
    expect(ermaessigungLesen(null)).toBeNull();
    expect(ermaessigungLesen({ betrag: 0, abJahrgang: 2008, text: ' Jugend<script> ' })).toEqual({ betrag: 0, abJahrgang: 2008, text: 'Jugendscript' });
    expect(ermaessigungLesen({ betrag: -1, abJahrgang: 2008 })).toBeUndefined();
    expect(ermaessigungLesen({ betrag: 1.5, abJahrgang: 2008 })).toBeUndefined();
    expect(ermaessigungLesen({ betrag: 0, abJahrgang: 1800 })).toBeUndefined();
    expect(ermaessigungLesen('x')).toBeUndefined();
    expect(ermaessigungLesen({ betrag: 0, abJahrgang: 2008, text: 'x'.repeat(40) })!.text).toHaveLength(20);
  });

  it('Kasse: Jugend zahlt nichts, ohne Jahrgang volles Startgeld; Konkurrenz-Einstellung über Ereignis', () => {
    const t = new Baukasten();
    t.e(ART.spielerAngelegt, { id: 'jung', vorname: 'Jana', nachname: 'Jung', jahrgang: 2010 });
    t.e(ART.spielerAngelegt, { id: 'alt', vorname: 'Arne', nachname: 'Alt', jahrgang: 1980 });
    t.spieler('ohne');
    t.konkurrenz('h', { modus: 'jgj', startgeld: 500, ermaessigung: { betrag: 0, abJahrgang: 2008, text: 'Jugend' } }, ['jung', 'alt', 'ohne']);
    t.e(ART.turnierDaten, { startgeldKassieren: true });
    expect(t.z.konkurrenzen.h!.einst.ermaessigung).toEqual({ betrag: 0, abJahrgang: 2008, text: 'Jugend' });
    expect(kassenZeile(t.z, 'jung')).toMatchObject({ soll: 0, posten: [{ konkurrenz: 'h', betrag: 0, ermaessigtJahrgang: 2010 }] });
    expect(kassenZeile(t.z, 'alt')).toMatchObject({ soll: 500 });
    expect(kassenZeile(t.z, 'ohne')).toMatchObject({ soll: 500 });
    // Ermäßigt 2 € statt frei
    t.e(ART.konkurrenzGeaendert, { id: 'h', einst: { ermaessigung: { betrag: 200, abJahrgang: 2008, text: 'Jugend' } } });
    expect(kassenZeile(t.z, 'jung').soll).toBe(200);
    // Ungültige Ermäßigung lässt die bisherige stehen, null entfernt sie
    t.e(ART.konkurrenzGeaendert, { id: 'h', einst: { ermaessigung: { betrag: 'frei' } } });
    expect(t.z.konkurrenzen.h!.einst.ermaessigung?.betrag).toBe(200);
    t.e(ART.konkurrenzGeaendert, { id: 'h', einst: { ermaessigung: null } });
    expect(kassenZeile(t.z, 'jung').soll).toBe(500);
  });

  it('Anmeldeseite bekommt Ermäßigung, Beginn, Spielsystem und Zulassung; Jahrgang wird dann übernommen', () => {
    const t = new Baukasten();
    t.konkurrenz('h', { modus: 'gruppen_ko', startgeld: 500, beginn: '09:30', ermaessigung: { betrag: 0, abJahrgang: 2008, text: 'Jugend' }, zulassung: { ttrMin: null, ttrMax: 1450, klassen: [], geschlecht: [], jahrgangVon: null, jahrgangBis: null } }, []);
    t.konkurrenz('d', { modus: 'ko', art: 'doppel' }, []);
    const [h, d] = anmeldeKonkurrenzen(t.z, ['h', 'd']);
    expect(h).toMatchObject({ beginn: '09:30', modus: 'gruppen_ko', ermaessigung: { betrag: 0, abJahrgang: 2008 }, zulassung: { ttrMax: 1450, ttrMin: null } });
    expect(d!.zulassung).toBeUndefined();
    expect(d!.ermaessigung).toBeUndefined();
    expect(jahrgangUebernehmen(t.z)).toBe(true);
    const t2 = new Baukasten();
    t2.konkurrenz('h', { startgeld: 500 }, []);
    expect(jahrgangUebernehmen(t2.z)).toBe(false);
  });
});

describe('Meldewege allein / als Doppel / Mannschaft', () => {
  const k = (id: string, art: AnmeldungKonkurrenz['art'], form?: AnmeldungKonkurrenz['form']): AnmeldungKonkurrenz => ({ id, name: id, art, max: null, startgeld: null, ...(form ? { form } : {}) });
  const info = (teil: Partial<AnmeldungInfo>, konkurrenzen: AnmeldungKonkurrenz[]): AnmeldungInfo => ({
    turnier: { id: 'T', name: 'T', datum: '2026-12-29', veranstalter: '' },
    einstellungen: { offen: true, schluss: null, konkurrenzen, hinweis: '', angaben: [], bank: null, ort: '' },
    moeglich: true,
    einzel: true,
    gruppe: true,
    mail: true,
    belegung: {},
    ...teil,
  });
  const liste = [k('e', 'einzel'), k('d', 'doppel'), k('dp', 'doppel', 'gruppe'), k('de', 'doppel', 'einzel'), k('m', 'mannschaft')];

  it('Einzel allein, Doppel je nach Anmeldeform, Mannschaft immer über die Sammelmeldung', () => {
    const i = info({}, liste);
    expect(meldewege(i, liste[0]!)).toEqual({ allein: true, doppel: false, mannschaft: true });
    expect(meldewege(i, liste[1]!)).toEqual({ allein: true, doppel: true, mannschaft: true });
    expect(meldewege(i, liste[2]!)).toEqual({ allein: false, doppel: true, mannschaft: true });
    expect(meldewege(i, liste[3]!)).toEqual({ allein: true, doppel: false, mannschaft: true });
    expect(meldewege(i, liste[4]!)).toEqual({ allein: false, doppel: false, mannschaft: true });
    expect(konkurrenzenFuerWeg(i, 'doppel').map((x) => x.id)).toEqual(['d', 'dp']);
    expect(wegeDesTurniers(i)).toEqual({ allein: true, doppel: true, mannschaft: true });
  });

  it('Jugendturnier: nur Mannschaft; ohne Mail läuft das Doppel über die Sammelmeldung', () => {
    expect(wegeDesTurniers(info({ einzel: false, jugend: true }, liste))).toEqual({ allein: false, doppel: false, mannschaft: true });
    expect(wegeDesTurniers(info({ mail: false }, liste))).toEqual({ allein: true, doppel: true, mannschaft: true });
    expect(wegeDesTurniers(info({ mail: false, gruppe: false }, liste))).toEqual({ allein: true, doppel: false, mannschaft: false });
    expect(wegeDesTurniers(info({}, [k('e', 'einzel')]))).toEqual({ allein: true, doppel: false, mannschaft: true });
  });
});
