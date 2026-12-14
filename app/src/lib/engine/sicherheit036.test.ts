import { describe, expect, it } from 'vitest';
import { ART, type Autor } from '@shared/protokoll';
import { Baukasten } from './test/baukasten';

const AUFRUF: Autor = { rolle: 'helfer', name: 'Aufruf', aufgaben: ['aufruf'] };

describe('Sicherheitsprüfung 0.34–0.36', () => {
  it('ein versehentlich beendetes Spiel lässt sich nicht fortsetzen, wenn Beteiligte auf einem Gruppenzettel stehen', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b', 'c', 'd']) t.spieler(id);
    t.e(ART.turnierDaten, { tische: 4 });
    t.konkurrenz('x', { modus: 'ko' }, ['b', 'c']);
    t.auslosen('x');
    t.starten('x', 'ko');
    const kx = t.z.konkurrenzen.x!;
    const sx = kx.spiele[kx.reihenfolge[0]!]!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'x', spiel: sx.id, tisch: 3 });
    t.e(ART.spielGestartet, { konkurrenz: 'x', spiel: sx.id });
    t.e(ART.spielZettelZurueck, { konkurrenz: 'x', spiel: sx.id });
    t.konkurrenz('k', { modus: 'jgj' }, ['a', 'b', 'c', 'd']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    t.e(ART.gruppeTisch, { konkurrenz: 'k', gruppe: 0, tische: [1] }, AUFRUF);
    expect(t.z.gruppenTische['k/0']).toBeTruthy();
    const vorher = t.z.warnungen.length;
    t.e(ART.spielFortgesetzt, { konkurrenz: 'x', spiel: sx.id, tisch: 3, folgen: [], ergebnisEintrag: null }, AUFRUF);
    expect(t.z.warnungen.length).toBe(vorher + 1);
    expect(t.z.konkurrenzen.x!.spiele[sx.id]!.ende).not.toBeNull();
  });
});
