import { describe, expect, it } from 'vitest';
import { ART, type Autor } from '@shared/protokoll';
import { anstehendeSpiele, beschaeftigt, ergebnisFehlt, tische } from './abfragen';
import { Baukasten, saetze } from './test/baukasten';
import { platzGruppenBilden } from './zustand';

const AUFRUF: Autor = { rolle: 'helfer', name: 'Aufruf', aufgaben: ['aufruf'] };
const ERGEBNISSE: Autor = { rolle: 'helfer', name: 'Ergebnisse', aufgaben: ['ergebnisse'] };

function vierer(zweiTische = true) {
  const t = new Baukasten();
  for (const id of ['a', 'b', 'c', 'd']) t.spieler(id);
  t.e(ART.turnierDaten, { tische: 4 });
  t.konkurrenz('k', { modus: 'jgj' }, ['a', 'b', 'c', 'd']);
  t.auslosen('k');
  t.starten('k', 'gruppen');
  t.e(ART.gruppeTisch, { konkurrenz: 'k', gruppe: 0, tische: zweiTische ? [1, 2] : [1] }, AUFRUF);
  return t;
}

function spiele(t: Baukasten) {
  const k = t.z.konkurrenzen.k!;
  return k.reihenfolge.map((id) => k.spiele[id]!);
}

describe('Gruppenzettel an einem oder zwei Tischen', () => {
  it('vergibt die festen Vierer-Durchgänge parallel und sperrt die ganze Gruppe', () => {
    const t = vierer();
    const s = spiele(t);
    expect(s.filter((x) => x.tisch !== null).map((x) => [x.a, x.b, x.tisch])).toEqual([
      ['a', 'd', 1],
      ['b', 'c', 2],
    ]);
    expect(beschaeftigt(t.z)).toEqual(new Set(['a', 'b', 'c', 'd']));
    expect(anstehendeSpiele(t.z).filter((x) => x.spiel.konkurrenz === 'k')).toEqual([]);
    expect(tische(t.z).filter((x) => x.nr <= 2).every((x) => x.gruppe?.gruppe === 0)).toBe(true);

    t.ergebnis('k', s[0]!.id, saetze(1, 2, 3));
    t.ergebnis('k', s[1]!.id, saetze(1, 2, 3));
    expect(spiele(t).filter((x) => x.tisch !== null).map((x) => [x.a, x.b, x.tisch])).toEqual([
      ['a', 'c', 1],
      ['b', 'd', 2],
    ]);
  });

  it('gibt bei einem Tisch nacheinander alle sechs Spiele aus', () => {
    const t = vierer(false);
    const erste = spiele(t).filter((x) => x.tisch !== null);
    expect(erste).toHaveLength(1);
    t.ergebnis('k', erste[0]!.id, saetze(1, 2, 3));
    const naechste = spiele(t).filter((x) => x.tisch !== null);
    expect(naechste).toHaveLength(1);
    expect(naechste[0]!.runde).toBe(1);
  });

  it('lässt fehlende Ergebnisse nach der Rückgabe sichtbar und gibt beide Tische frei', () => {
    const t = vierer();
    const aktiv = spiele(t).filter((x) => x.tisch !== null);
    t.ergebnis('k', aktiv[0]!.id, saetze(1, 2, 3));
    t.e(ART.gruppeZettelZurueck, { konkurrenz: 'k', gruppe: 0 }, AUFRUF);
    expect(t.z.gruppenTische).toEqual({});
    expect(ergebnisFehlt(t.z).map((s) => s.id)).toEqual([aktiv[1]!.id]);
    expect(tische(t.z).filter((x) => x.nr <= 2).every((x) => !x.gruppe)).toBe(true);
    expect(anstehendeSpiele(t.z).some((x) => x.spiel.id === aktiv[1]!.id)).toBe(false);
    expect(anstehendeSpiele(t.z).filter((x) => x.spiel.konkurrenz === 'k').length).toBeGreaterThan(0);
  });

  it('prüft das Aufruf-Recht und verweigert belegte Tische', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b', 'c', 'd']) t.spieler(id);
    t.e(ART.turnierDaten, { tische: 2 });
    t.konkurrenz('k', { modus: 'jgj' }, ['a', 'b', 'c', 'd']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    t.e(ART.gruppeTisch, { konkurrenz: 'k', gruppe: 0, tische: [1] }, ERGEBNISSE);
    expect(t.z.gruppenTische).toEqual({});
    expect(t.z.warnungen.at(-1)?.text).toContain('Aufruf');
    t.e(ART.gruppeTisch, { konkurrenz: 'k', gruppe: 0, tische: [1, 1] }, AUFRUF);
    expect(t.z.gruppenTische).toEqual({});
    t.e(ART.gruppeTisch, { konkurrenz: 'k', gruppe: 0, tische: [1, 2] }, AUFRUF);
    expect(t.z.gruppenTische['k/0']?.tische).toEqual([1, 2]);
  });

  it('vergibt Gruppenzettel auch in der Platzierungsrunde', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) t.spieler(id);
    t.e(ART.turnierDaten, { tische: 2 });
    t.konkurrenz('k', { modus: 'gruppen_platz', aufsteiger: 2 }, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    for (const id of [...t.z.konkurrenzen.k!.reihenfolge]) t.ergebnis('k', id, saetze(1, 2, 3));
    const plan = platzGruppenBilden(t.z.konkurrenzen.k!);
    if (!plan.ok) throw new Error('Platzierungsplan fehlt');
    t.e(ART.phaseGestartet, { konkurrenz: 'k', phase: 'ko', gruppen: plan.gruppen.map((g) => g.mitglieder) });
    t.e(ART.gruppeTisch, { konkurrenz: 'k', gruppe: 2, tische: [1, 2] }, AUFRUF);
    expect(t.z.gruppenTische['k/2']?.tische).toEqual([1, 2]);
    expect(spiele(t).filter((s) => s.gruppe === 2 && s.tisch !== null)).toHaveLength(2);
    expect(t.z.warnungen).toEqual([]);
  });
});
