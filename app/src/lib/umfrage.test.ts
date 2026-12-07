import { describe, expect, it } from 'vitest';
import { UMFRAGE, alleFragen, aufbereiten, auszaehlen, filtern, frageSichtbar, fragenSichtbar, tabelle, waehlen, abschnittSichtbar, type UmfrageAntwort, type UmfrageDefinition } from '@shared/umfrage';
import { csv } from './export';

const frage = (id: string) => alleFragen().find((x) => x.frage.id === id)!.frage;

describe('Fragebogen-Definition', () => {
  it('hat eindeutige IDs, gültige Bedingungen und den Kernteil zuerst', () => {
    const fragen = alleFragen();
    const ids = fragen.map((x) => x.frage.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(UMFRAGE.abschnitte[0]!.id).toBe('kern');
    expect(UMFRAGE.abschnitte[0]!.fragen[0]!.id).toBe('rolle');
    for (const { abschnitt, frage: f } of fragen) {
      if (f.typ !== 'text') {
        expect(f.optionen!.length, f.id).toBeGreaterThan(1);
        const o = f.optionen!.map((x) => x.id);
        expect(new Set(o).size, f.id).toBe(o.length);
        if (f.max) expect(f.max).toBeLessThan(o.length);
      }
      for (const w of [abschnitt.wenn, f.wenn].filter(Boolean)) {
        // Bezug auf eine vorher gestellte Frage mit vorhandenen Optionen
        const bezugIndex = ids.indexOf(w!.frage);
        expect(bezugIndex, `${f.id} → ${w!.frage}`).toBeGreaterThanOrEqual(0);
        expect(bezugIndex).toBeLessThan(ids.indexOf(f.id));
        const bezug = fragen[bezugIndex]!.frage.optionen!.map((x) => x.id);
        for (const x of w!.in) expect(bezug, `${f.id}: ${x}`).toContain(x);
      }
    }
  });

  it('enthält alle Themen der ursprünglichen Fassung und die Ergänzungen', () => {
    const ids = new Set(alleFragen().map((x) => x.frage.id));
    for (const id of ['anzahl', 'arten', 'teilnehmer', 'tische', 'systeme', 'werkzeuge', 'helfer', 'kanaele', 'muehe', 'qr', 'wege', 'daten', 'pruefung',
      'aufwand', 'startgeld', 'jugend', 'klassen', 'setzen', 'oeffentlich', 'vorbereitungszeit', 'fehler', 'einlass', 'aufruf', 'leerlauf', 'wuensche', 'parallel',
      'ausfaelle', 'wer', 'erfassung', 'streit', 'selbst', 'anzeige', 'namensform', 'sichtbar', 'zeitkosten', 'wartezeit', 'urkunden', 'besonderheiten', 'danach',
      'verband', 'aufbewahrung', 'papier', 'internet', 'offline', 'geraete', 'handys', 'datenschutz', 'zeitfresser', 'muss', 'hindernis', 'software', 'testturnier', 'sonstiges',
      // neu in der überarbeiteten Fassung
      'rolle', 'gewinnsaetze', 'dauer', 'helferaufgaben', 'doppelpartner', 'pausen']) {
      expect(ids.has(id), id).toBe(true);
    }
    // Kontaktdaten gehören nicht in die anonymen Antworten
    expect([...ids].some((id) => /mail|telefon|kontakt|name$/.test(id))).toBe(false);
  });
});

describe('Auswahl', () => {
  it('eine Antwort ersetzt, erneutes Tippen hebt auf', () => {
    const f = frage('rolle');
    expect(waehlen(f, [], 'a')).toEqual(['a']);
    expect(waehlen(f, ['a'], 'b')).toEqual(['b']);
    expect(waehlen(f, ['b'], 'b')).toEqual([]);
  });
  it('„Nichts davon“ schließt den Rest aus', () => {
    const f = frage('hindernis');
    expect(waehlen(f, ['a', 'b'], 'g')).toEqual(['g']);
    expect(waehlen(f, ['g'], 'a')).toEqual(['a']);
  });
  it('höchstens 3 bei „bis zu 3“', () => {
    const f = frage('muss');
    expect(waehlen(f, ['a', 'b', 'c'], 'd')).toEqual(['a', 'b', 'c']);
    expect(waehlen(f, ['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
    expect(waehlen(f, ['a'], 'zz')).toEqual(['a']);
  });
});

describe('Sichtbarkeit', () => {
  it('Spieler überspringen die Abschnitte für Turnierleitungen', () => {
    const wahl = { rolle: ['c'] };
    const sichtbar = UMFRAGE.abschnitte.filter((a) => a.id === 'kern' || abschnittSichtbar(a, wahl)).map((a) => a.id);
    expect(sichtbar).toEqual(['kern', 'turniertag', 'ergebnisse', 'technik', 'abschluss']);
    expect(fragenSichtbar(UMFRAGE.abschnitte[0]!, wahl).map((f) => f.id)).toEqual(['rolle', 'muss', 'hindernis']);
  });
  it('unbeantwortete Bezugsfrage zeigt die Frage', () => {
    const ab = UMFRAGE.abschnitte.find((a) => a.id === 'anmeldung')!;
    expect(fragenSichtbar(ab, {}).map((f) => f.id)).toContain('jugend');
    expect(fragenSichtbar(ab, { arten: ['a'] }).map((f) => f.id)).not.toContain('jugend');
    expect(fragenSichtbar(ab, { arten: ['a', 'c'] }).map((f) => f.id)).toContain('jugend');
  });
});

describe('Sichtbarkeit über mehrere Stufen', () => {
  // Kette a → b → c: wird b ausgeblendet, verschwindet auch c, obwohl dessen Bedingung unbeantwortet wäre
  const d: UmfrageDefinition = {
    fassung: 'x',
    abschnitte: [{ id: 'kern', titel: 'K', fragen: [
      { id: 'a', text: 'A', typ: 'eine', optionen: [{ id: 'j', text: 'ja' }, { id: 'n', text: 'nein' }] },
      { id: 'b', text: 'B', typ: 'eine', wenn: { frage: 'a', in: ['j'] }, optionen: [{ id: 'j', text: 'ja' }, { id: 'n', text: 'nein' }] },
      { id: 'c', text: 'C', typ: 'text', wenn: { frage: 'b', in: ['j'] } },
    ] }],
  };
  it('ausgeblendete Bezugsfrage blendet abhängige Fragen aus', () => {
    expect(frageSichtbar('c', { a: ['n'] }, d)).toBe(false);
    expect(frageSichtbar('c', { a: ['j'] }, d)).toBe(true);
    expect(aufbereiten({ a: ['n'], b: ['j'] }, { c: 'Text' }, 'voll', d)).toEqual({ wahl: { a: ['n'] }, texte: {} });
  });
  it('kürzt, ohne Emojis zu zerteilen', () => {
    const r = aufbereiten({ a: ['j'], b: ['j'] }, { c: 'x'.repeat(1999) + '😀😀' }, 'voll', d);
    expect(Array.from(r.texte['c']!)).toHaveLength(2000);
    expect(r.texte['c']!.endsWith('😀')).toBe(true);
  });
});

describe('aufbereiten (gleiche Regeln wie der Server)', () => {
  it('Kernteil sendet nur Kernfragen, Freitexte nur zu gewählten Optionen', () => {
    const r = aufbereiten({ rolle: ['a'], zeitfresser: ['j'], leerlauf: ['b'] }, { 'zeitfresser.j': '  Urkunden  ', 'muss.l': 'nicht gewählt', sonstiges: 'x' }, 'kern');
    expect(r).toEqual({ wahl: { rolle: ['a'], zeitfresser: ['j'] }, texte: { 'zeitfresser.j': 'Urkunden' } });
  });
  it('verwirft ausgeblendete Fragen, auch in Folge', () => {
    const r = aufbereiten(
      { rolle: ['c'], zeitfresser: ['a'], anzahl: ['a'], leerlauf: ['b'], jugend: ['a'], arten: ['c'] },
      { 'zeitfresser.j': 'x', sonstiges: 'Zeile 1\nZeile 2', 'selbst.d': 'nicht gewählt' },
      'voll',
    );
    expect(Object.keys(r.wahl)).toEqual(['rolle', 'leerlauf']);
    expect(r.texte).toEqual({ sonstiges: 'Zeile 1\nZeile 2' });
  });
  it('kürzt zu lange Texte', () => {
    const r = aufbereiten({ rolle: ['a'], selbst: ['d'] }, { 'selbst.d': 'x'.repeat(500), sonstiges: 'y'.repeat(3000) }, 'voll');
    expect(r.texte['selbst.d']!.length).toBe(300);
    expect(r.texte['sonstiges']!.length).toBe(2000);
  });
});

describe('Auswertung', () => {
  const a = (teil: 'kern' | 'voll', wahl: Record<string, string[]>, texte: Record<string, string> = {}): UmfrageAntwort => ({ fassung: UMFRAGE.fassung, tag: '2026-12-07', teil, wahl, texte });
  const antworten = [
    a('kern', { rolle: ['a'], muss: ['a', 'c'] }),
    a('voll', { rolle: ['a'], muss: ['c'], teilnehmer: ['d'] }, { sonstiges: 'Super Idee' }),
    a('voll', { rolle: ['c'], muss: ['l'] }, { 'muss.l': 'Dunkelmodus' }),
  ];
  it('zählt je Option bezogen auf die Antwortenden', () => {
    const muss = auszaehlen(antworten).find((z) => z.frage.id === 'muss')!;
    expect(muss.beantwortet).toBe(3);
    expect(muss.optionen.find((o) => o.id === 'c')).toMatchObject({ anzahl: 2, anteil: 2 / 3 });
    expect(muss.optionen.find((o) => o.id === 'l')!.freitexte).toEqual(['Dunkelmodus']);
    expect(auszaehlen(antworten).find((z) => z.frage.id === 'sonstiges')!.texte).toEqual(['Super Idee']);
  });
  it('filtert nach einer Antwort', () => {
    expect(filtern(antworten, { frage: 'rolle', option: 'a' })).toHaveLength(2);
    expect(filtern(antworten, null)).toHaveLength(3);
  });
  it('CSV mit einer Spalte je Option und geschützten Texten', () => {
    const t = tabelle([a('voll', { rolle: ['a'] }, { sonstiges: '=HYPERLINK("x")' })]);
    expect(t).toHaveLength(2);
    expect(t[0]!.length).toBe(t[1]!.length);
    const text = csv(t);
    expect(text).toContain("'=HYPERLINK");
    expect(t[1]![t[0]!.indexOf('Wie bist du hauptsächlich an Turnieren beteiligt? – Ich leite Turniere')]).toBe(1);
  });
});
