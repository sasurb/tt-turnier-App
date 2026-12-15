import { describe, expect, it } from 'vitest';
import { ART, type Autor } from '@shared/protokoll';
import { anstehendeSpiele, beschaeftigt, ergebnisFehlt, tische } from './abfragen';
import { Baukasten, saetze } from './test/baukasten';
import { gruppeAufrufZuruecknehmbar, gruppeZuweisbar, platzGruppenBilden } from './zustand';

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

  it('Spielzettel zurück: alle noch offenen Spiele der Gruppe warten auf ihr Ergebnis, Tische werden frei (0.37)', () => {
    const t = vierer();
    const aktiv = spiele(t).filter((x) => x.tisch !== null);
    t.ergebnis('k', aktiv[0]!.id, saetze(1, 2, 3));
    t.e(ART.gruppeZettelZurueck, { konkurrenz: 'k', gruppe: 0 }, AUFRUF);
    expect(t.z.gruppenTische).toEqual({});
    // 6 Spiele, eines eingetragen → 5 warten auf ihr Ergebnis, auch die nie einzeln ausgegebenen
    expect(ergebnisFehlt(t.z).filter((s) => s.konkurrenz === 'k')).toHaveLength(5);
    expect(tische(t.z).filter((x) => x.nr <= 2).every((x) => !x.gruppe && !x.spiel)).toBe(true);
    expect(anstehendeSpiele(t.z).filter((x) => x.spiel.konkurrenz === 'k')).toEqual([]);
    for (const s of ergebnisFehlt(t.z)) t.ergebnis('k', s.id, saetze(1, 2, 3));
    expect(spiele(t).every((s) => !!s.ergebnis)).toBe(true);
  });

  it('Ergebnisse aller Gruppenspiele lassen sich schon während die Gruppe am Tisch spielt eintragen (0.37)', () => {
    const t = vierer(false);
    for (const s of spiele(t)) t.ergebnis('k', s.id, saetze(1, 2, 3));
    expect(spiele(t).every((s) => !!s.ergebnis)).toBe(true);
    t.e(ART.gruppeZettelZurueck, { konkurrenz: 'k', gruppe: 0 }, AUFRUF);
    expect(ergebnisFehlt(t.z)).toEqual([]);
  });

  it('versehentlicher Gruppenaufruf lässt sich zurücknehmen, solange kein Ergebnis eingetragen ist (0.37)', () => {
    const t = vierer();
    const k = () => t.z.konkurrenzen.k!;
    expect(gruppeAufrufZuruecknehmbar(t.z, k(), 0)).toBe(true);
    expect(gruppeZuweisbar(t.z, k(), 0)).toBe(false);
    t.e(ART.gruppeAufrufZurueck, { konkurrenz: 'k', gruppe: 0 }, ERGEBNISSE);
    expect(t.z.gruppenTische['k/0']).toBeTruthy();
    t.e(ART.gruppeAufrufZurueck, { konkurrenz: 'k', gruppe: 0 }, AUFRUF);
    expect(t.z.gruppenTische).toEqual({});
    expect(spiele(t).every((s) => s.tisch === null && s.aufgerufen == null && s.gestartet == null && !s.ende)).toBe(true);
    expect(beschaeftigt(t.z).size).toBe(0);
    expect(gruppeZuweisbar(t.z, k(), 0)).toBe(true);
    // Nach einem Ergebnis geht nur noch „Spielzettel zurück“
    t.e(ART.gruppeTisch, { konkurrenz: 'k', gruppe: 0, tische: [1] }, AUFRUF);
    t.ergebnis('k', spiele(t).find((s) => s.tisch !== null)!.id, saetze(1, 2, 3));
    expect(gruppeAufrufZuruecknehmbar(t.z, k(), 0)).toBe(false);
    t.e(ART.gruppeAufrufZurueck, { konkurrenz: 'k', gruppe: 0 }, AUFRUF);
    expect(t.z.gruppenTische['k/0']).toBeTruthy();
    expect(t.z.warnungen.at(-1)?.text).toContain('Spielzettel zurück');
  });

  it('Rücknahme-Sperre nach Ereignisreihenfolge, nicht nach Gerätezeit; Rückgabe nie vor dem Aufruf (0.37)', () => {
    const t = vierer(false);
    const k = () => t.z.konkurrenzen.k!;
    const s0 = spiele(t).find((s) => s.tisch !== null)!;
    // Ergebnis mit alter Gerätezeit nach dem Aufruf sperrt trotzdem die Rücknahme
    t.e(ART.spielErgebnis, { konkurrenz: 'k', spiel: s0.id, a: s0.a, b: s0.b, ergebnis: { saetze: [[11, 5], [11, 6], [11, 7]] } }, undefined, Date.parse('2000-01-01T00:00:00.000Z'));
    expect(spiele(t).find((s) => s.id === s0.id)!.eintrag).toBeTruthy();
    expect(gruppeAufrufZuruecknehmbar(t.z, k(), 0)).toBe(false);
    // rückdatierte Rückgabe: Spielende frühestens beim Aufruf
    const seit = t.z.gruppenTische['k/0']!.seit;
    t.e(ART.gruppeZettelZurueck, { konkurrenz: 'k', gruppe: 0 }, AUFRUF, Date.parse('2000-01-01T00:00:00.000Z'));
    const offen = spiele(t).filter((s) => !s.eintrag);
    expect(offen.every((s) => s.ende?.zeit === seit && s.ende?.gruppe === true)).toBe(true);
  });

  it('Gruppe ist nicht zuweisbar, wenn ein Spieler beschäftigt oder alles gespielt ist (0.37)', () => {
    const t = new Baukasten();
    for (const id of ['a', 'b', 'c', 'd']) t.spieler(id);
    t.e(ART.turnierDaten, { tische: 4 });
    t.konkurrenz('k', { modus: 'jgj' }, ['a', 'b', 'c', 'd']);
    t.auslosen('k');
    t.starten('k', 'gruppen');
    const k = () => t.z.konkurrenzen.k!;
    expect(gruppeZuweisbar(t.z, k(), 0)).toBe(true);
    const erstes = spiele(t)[0]!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: erstes.id, tisch: 3 });
    expect(gruppeZuweisbar(t.z, k(), 0)).toBe(false);
    t.ergebnis('k', erstes.id, saetze(1, 2, 3));
    expect(gruppeZuweisbar(t.z, k(), 0)).toBe(true);
    for (const s of spiele(t)) if (!s.ergebnis) t.ergebnis('k', s.id, saetze(1, 2, 3));
    expect(gruppeZuweisbar(t.z, k(), 0)).toBe(false);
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
