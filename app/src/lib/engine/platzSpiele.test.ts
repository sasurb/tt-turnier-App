import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { endrundeErstellen, platzierungen } from './abfragen';
import { Baukasten, saetze } from './test/baukasten';
import { gruppenTabelleVon, vorrundenGruppen } from './zustand';

describe('Zusätzliche Plätze 5–8 bei Gruppen + K.-o.', () => {
  it('spielt A3–B4 und B3–A4, danach Platz 5 und Platz 7 und bildet den Endstand', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) t.spieler(id);
    t.konkurrenz('k', { modus: 'gruppen_ko', aufsteiger: 2, plaetze5bis8: true }, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    t.auslosen('k', 42);
    t.starten('k', 'gruppen');
    for (const id of [...t.z.konkurrenzen.k!.reihenfolge]) t.ergebnis('k', id, saetze(1, 2, 3));
    const auslosung = endrundeErstellen(t.z, t.z.konkurrenzen.k!, 42);
    expect(auslosung).not.toBeNull();
    t.e(ART.auslosung, auslosung!);
    t.starten('k', 'ko');
    const k = t.z.konkurrenzen.k!;
    const rang = vorrundenGruppen(k).map((g) => gruppenTabelleVon(k, g.nr).zeilen.map((r) => r.id));
    expect(k.spiele['pl5-0']?.a).toBe(rang[0]![2]);
    expect(k.spiele['pl5-0']?.b).toBe(rang[1]![3]);
    expect(k.spiele['pl5-1']?.a).toBe(rang[1]![2]);
    expect(k.spiele['pl5-1']?.b).toBe(rang[0]![3]);
    expect(k.spiele['pl5-2']?.status).toBe('wartet');
    t.ergebnis('k', 'pl5-0', saetze(1, 2, 3));
    t.ergebnis('k', 'pl5-1', saetze(-1, -2, -3));
    const nachHalbfinale = t.z.konkurrenzen.k!;
    expect(nachHalbfinale.spiele['pl5-2']?.a).toBe(rang[0]![2]);
    expect(nachHalbfinale.spiele['pl5-2']?.b).toBe(rang[0]![3]);
    expect(nachHalbfinale.spiele['pl5-3']?.a).toBe(rang[1]![3]);
    expect(nachHalbfinale.spiele['pl5-3']?.b).toBe(rang[1]![2]);
    t.ergebnis('k', 'pl5-2', saetze(1, 2, 3));
    t.ergebnis('k', 'pl5-3', saetze(1, 2, 3));
    const p = platzierungen(t.z.konkurrenzen.k!).filter((x) => x.platz >= 5 && x.platz <= 8);
    expect(p.map((x) => [x.platz, x.id])).toEqual([
      [5, rang[0]![2]],
      [6, rang[0]![3]],
      [7, rang[1]![3]],
      [8, rang[1]![2]],
    ]);
  });
});
