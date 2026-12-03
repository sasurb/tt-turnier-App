import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { Baukasten, saetze } from './test/baukasten';
import { fortsetzungFolgen } from './zustand';

describe('Spiel fortsetzen', () => {
  it('übernimmt Satzstände am bisherigen Tisch ohne die alte Wertung weiterzuführen', () => {
    const t = new Baukasten();
    for (const id of ['a','b','c']) t.spieler(id);
    t.e(ART.turnierDaten, { tische: 2 });
    t.konkurrenz('k', { modus: 'jgj', bestOf: 3 }, ['a','b','c']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    const id = t.z.konkurrenzen.k!.reihenfolge[0]!;
    const spiel = () => t.z.konkurrenzen.k!.spiele[id]!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: id, tisch: 1 });
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: id });
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: id });
    const nr = spiel().nummer;
    const vorher = saetze(3, 5);
    const eintrag = t.ergebnis('k', id, vorher);
    t.e(ART.spielFortgesetzt, { konkurrenz: 'k', spiel: id, ergebnisEintrag: eintrag, tisch: 1, folgen: [] });
    expect(spiel()).toMatchObject({ nummer: nr, tisch: 1, eintrag: null, ergebnis: null, status: 'offen', fortsetzung: vorher });
    t.ergebnis('k', id, saetze(3, 6));
    expect(spiel()).toMatchObject({ nummer: nr, status: 'gespielt', ergebnis: { saetze: [[11,3],[11,6]] } });
  });

  it('setzt abhängige Spiele erst nach ausdrücklicher Bestätigung zurück', () => {
    const t = new Baukasten();
    for (const id of ['a','b','c','d']) t.spieler(id);
    t.konkurrenz('k', { modus: 'ko', bestOf: 3 }, ['a','b','c','d']);
    t.auslosen('k');
    t.starten('k', 'ko');
    const k = () => t.z.konkurrenzen.k!;
    const vor = Object.values(k().spiele).filter(s => s.runde === 1);
    const erste = t.ergebnis('k', vor[0]!.id, saetze(4, 6));
    t.ergebnis('k', vor[1]!.id, saetze(5, 6));
    const finale = Object.values(k().spiele).find(s => s.runde === 2)!;
    t.ergebnis('k', finale.id, saetze(7, 9));
    const a = () => k().spiele[vor[0]!.id]!;
    expect(fortsetzungFolgen(k(), a()).map(s => s.id)).toEqual([finale.id]);
    const d = { konkurrenz: 'k', spiel: a().id, ergebnisEintrag: erste, tisch: null };
    t.e(ART.spielFortgesetzt, { ...d, folgen: [] });
    expect(k().spiele[finale.id]!.stand).toBe('bestaetigt');
    t.e(ART.spielFortgesetzt, { ...d, folgen: [finale.id] });
    expect(k().spiele[finale.id]!.eintrag).toBeNull();
    expect(a().fortsetzung).toEqual(saetze(4, 6));
  });
});
