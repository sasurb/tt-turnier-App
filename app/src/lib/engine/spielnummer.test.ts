import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { ergebnisHerkunft, spielNummer } from './abfragen';
import { Baukasten, saetze } from './test/baukasten';

describe('Spielnummern und Ergebnisherkunft', () => {
  it('nummeriert auch mehrere Konkurrenzen und erhält die Nummer bei Tischwechsel und Korrektur', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b', 'c']) t.spieler(id);
    t.e(ART.turnierDaten, { tische: 2 });
    for (const id of ['k', 'm']) {
      t.konkurrenz(id, { modus: 'jgj', bestOf: 3 }, ['a', 'b', 'c']);
      t.auslosen(id);
      t.starten(id, 'gruppen');
    }
    const spiele = Object.values(t.z.konkurrenzen).flatMap(k => Object.values(k.spiele));
    expect(new Set(spiele.map(spielNummer)).size).toBe(spiele.length);
    expect(spiele.every(s => /^\d{3,4}$/.test(spielNummer(s)))).toBe(true);
    const id = t.z.konkurrenzen.k!.reihenfolge[0]!;
    const spiel = () => t.z.konkurrenzen.k!.spiele[id]!;
    const nummer = spielNummer(spiel());
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: id, tisch: 1 });
    t.e(ART.spielAufrufZurueck, { konkurrenz: 'k', spiel: id });
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: id, tisch: 2 });
    t.ergebnis('k', id, saetze(8, 7));
    t.ergebnis('k', id, saetze(9, 6), { rolle: 'helfer', name: 'Tina', aufgaben: ['ergebnisse'] });
    expect(spielNummer(spiel())).toBe(nummer);
    expect(ergebnisHerkunft(spiel())).toBe('Helfer · Tina');
  });

  it('nennt für Spielermeldungen erst nach Bestätigung eine Herkunft', () => {
    const t = new Baukasten();
    t.spieler('a');
    t.spieler('b');
    t.konkurrenz('k', { modus: 'jgj', bestOf: 3 }, ['a', 'b']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    const id = t.z.konkurrenzen.k!.reihenfolge[0]!;
    const spiel = () => t.z.konkurrenzen.k!.spiele[id]!;
    const { a, b } = spiel();
    const meldung = t.ergebnis('k', id, saetze(2, 3), { rolle: 'spieler', name: 'Anna', spieler: a! });
    expect(ergebnisHerkunft(spiel())).toBe('');
    t.e(ART.spielBestaetigt, { konkurrenz: 'k', spiel: id, ereignis: meldung }, { rolle: 'spieler', name: 'Ben', spieler: b! });
    expect(ergebnisHerkunft(spiel())).toBe('Von beiden Spielseiten bestätigt');
  });
});
