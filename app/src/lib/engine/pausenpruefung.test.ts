import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { pausePruefen, STOCKEN_LEERLAUF_MIN, STOCKEN_VERZOEGERUNG_MIN } from './pausenpruefung';
import { zeitplan } from './zeitplan';
import { Baukasten, LEITUNG } from './test/baukasten';

const MIN = 60_000;
const START = Date.UTC(2026, 10, 14, 10);
const iso = (ms: number) => new Date(ms).toISOString();
const pruefen = (t: Baukasten, ids: string[], minuten: number, auswahl?: number[]) =>
  pausePruefen(t.z, ids, iso(START), iso(START + minuten * MIN), iso(START), auswahl);

function einzel(ids: string[], tische = 1, modus: 'jgj' | 'ko' = 'jgj') {
  const t = new Baukasten(START);
  for (const id of ids) t.spieler(id);
  t.e(ART.turnierDaten, { tische, satzMinuten: 4, pause: 0 });
  t.konkurrenz('k', { name: 'Herren B', modus, bestOf: 3 }, ids);
  t.auslosen('k');
  t.starten('k', modus === 'ko' ? 'ko' : 'gruppen');
  return t;
}

describe('Pausenprüfung auf Basis des Zeitplans', () => {
  it('Spieler ohne offene Spiele erhält keinen Hinweis', () => {
    const t = einzel(['a', 'b']);
    t.spieler('c');
    expect(pruefen(t, ['c'], 15)).toMatchObject({ betroffen: false, grund: 'keine_spiele' });
  });

  it('nächstes Spiel nach Pausenende bleibt ohne Hinweis', () => {
    const t = einzel(['a', 'b', 'c', 'd']);
    const k = t.z.konkurrenzen.k!;
    const zweites = k.reihenfolge.map((id) => k.spiele[id]!).find((s) => [s.a, s.b].includes('c'))!;
    expect(zweites).toBeDefined();
    expect(pruefen(t, ['c'], 5)).toMatchObject({ betroffen: false, stocken: false });
  });

  it('Spiel in der Pause und genügend Ersatzspiele: betroffen, aber kein Stocken', () => {
    const t = einzel(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 2);
    const k = t.z.konkurrenzen.k!;
    const erstes = k.spiele[k.reihenfolge[0]!]!;
    const p = pruefen(t, [erstes.a!], 5);
    expect(p).toMatchObject({ betroffen: true, ersatzReicht: true, stocken: false });
    expect(p.naechstesSpiel).toMatchObject({ spielId: erstes.id, konkurrenz: 'Herren B' });
  });

  it('einziges Spiel an einem Tisch: Leerlauf und Verzögerung werden gemeldet', () => {
    const t = einzel(['a', 'b']);
    const p = pruefen(t, ['a'], 15);
    expect(STOCKEN_VERZOEGERUNG_MIN).toBe(10);
    expect(STOCKEN_LEERLAUF_MIN).toBe(5);
    expect(p).toMatchObject({ betroffen: true, ersatzReicht: false, stocken: true });
    expect(p.verzoegerungMin).toBeGreaterThanOrEqual(5);
  });

  it('Doppel: die Pause eines Partners betrifft das Paarspiel', () => {
    const t = new Baukasten(START);
    for (const id of ['a', 'b', 'c', 'd']) t.spieler(id);
    t.e(ART.turnierDaten, { tische: 1, satzMinuten: 4, pause: 0 });
    t.konkurrenz('d', { name: 'Mixed', art: 'doppel', modus: 'ko' }, []);
    t.e(ART.paarGemeldet, { konkurrenz: 'd', id: 'p-abab', spieler: ['a', 'b'] });
    t.e(ART.paarGemeldet, { konkurrenz: 'd', id: 'p-cdcd', spieler: ['c', 'd'] });
    t.auslosen('d');
    t.starten('d', 'ko');
    expect(pruefen(t, ['b'], 10)).toMatchObject({ betroffen: true, naechstesSpiel: { konkurrenz: 'Mixed' } });
  });

  it('Mannschaft: ein Mitglied betrifft die offene Begegnung', () => {
    const t = new Baukasten(START);
    for (const id of ['a1', 'a2', 'b1', 'b2']) t.spieler(id);
    t.e(ART.turnierDaten, { tische: 1, satzMinuten: 4, pause: 0 });
    t.konkurrenz('m', { name: 'Mannschaft', art: 'mannschaft', modus: 'jgj', bestOf: 3, mannschaft: { system: 'corbillon2', durchspielen: false, eigen: null, min: null, max: null, ersatz: 0, wechsel: false } }, []);
    t.e(ART.mannschaftGemeldet, { konkurrenz: 'm', id: 'm-aaaa', name: 'A', verein: '', spieler: ['a1', 'a2'], fuehrer: 'a1', wechsler: [] });
    t.e(ART.mannschaftGemeldet, { konkurrenz: 'm', id: 'm-bbbb', name: 'B', verein: '', spieler: ['b1', 'b2'], fuehrer: 'b1', wechsler: [] });
    t.auslosen('m');
    t.starten('m', 'gruppen');
    expect(pruefen(t, ['a2'], 10)).toMatchObject({ betroffen: true, naechstesSpiel: { konkurrenz: 'Mannschaft' } });
  });

  it('K.-o.-Folge wird durch die zusätzliche Sperre mitverschoben', () => {
    const t = einzel(['a', 'b', 'c', 'd'], 1, 'ko');
    const k = t.z.konkurrenzen.k!;
    const erstes = k.spiele[k.reihenfolge[0]!]!;
    const ohne = zeitplan(t.z, START);
    const p = pruefen(t, [erstes.a!], 20);
    const mit = zeitplan(t.z, START, { spielerGesperrtBis: { [erstes.a!]: iso(START + 20 * MIN) } });
    const finaleOhne = [...ohne.spiele.values()].filter((e) => e.spiel && k.spiele[e.spiel]!.runde === 2);
    const finaleMit = [...mit.spiele.values()].filter((e) => e.spiel && k.spiele[e.spiel]!.runde === 2);
    expect(p.stocken).toBe(true);
    expect(finaleMit[0]!.start).toBeGreaterThan(finaleOhne[0]!.start);
  });

  it('laufende Pausen anderer Spieler fließen in die Prognose ein', () => {
    const t = einzel(['a', 'b', 'c', 'd']);
    const k = t.z.konkurrenzen.k!;
    const zweites = k.spiele[k.reihenfolge[1]!]!;
    const pausiert = zweites.a!;
    const ohne = zeitplan(t.z, START).spiele.get(`k/${zweites.id}`)!.start;
    t.e(ART.spielerPause, { spieler: [pausiert], bis: iso(START + 15 * MIN) }, LEITUNG, START);
    const mitPause = zeitplan(t.z, START).spiele.get(`k/${zweites.id}`)!.start;
    expect(mitPause).toBeGreaterThanOrEqual(START + 15 * MIN);
    expect(mitPause).toBeGreaterThan(ohne);
    expect(pruefen(t, [pausiert], 10).betroffen).toBe(false);
    expect(pruefen(t, [pausiert], 30).betroffen).toBe(true);
  });

  it('Mindestpause nach laufendem Spiel bleibt in beiden Simulationen wirksam', () => {
    const t = einzel(['a', 'b', 'c', 'd']);
    t.e(ART.turnierDaten, { pause: 10 }, LEITUNG, START);
    const k = t.z.konkurrenzen.k!;
    const erstes = k.spiele[k.reihenfolge[0]!]!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: erstes.id, tisch: 1 }, LEITUNG, START);
    const plan = zeitplan(t.z, START + MIN);
    const folge = k.reihenfolge
      .map((id) => k.spiele[id]!)
      .find((s) => s.id !== erstes.id && [s.a, s.b].some((id) => [erstes.a, erstes.b].includes(id)))!;
    const geplant = plan.spiele.get(`k/${folge.id}`)!;
    expect(geplant.start).toBeGreaterThanOrEqual(plan.spiele.get(`k/${erstes.id}`)!.ende + 10 * MIN);
  });

  it('fehlende Tische und nicht gestartetes Turnier liefern Gründe statt Absturz', () => {
    const nichtGestartet = new Baukasten(START);
    nichtGestartet.spieler('a');
    expect(pruefen(nichtGestartet, ['a'], 10)).toMatchObject({ betroffen: false, grund: 'nicht_gestartet' });
    const t = einzel(['a', 'b']);
    t.e(ART.tischGesperrt, { nr: 1, gesperrt: true }, LEITUNG, START);
    expect(pruefen(t, ['a'], 10)).toMatchObject({ betroffen: false, grund: 'kein_zeitplan' });
    expect(() => pruefen(t, ['a'], 0)).not.toThrow();
  });

  it('längste kollisionsfreie Auswahl aus 10/15/30 wird gefunden', () => {
    const t = einzel(['a', 'b', 'c', 'd']);
    const k = t.z.konkurrenzen.k!;
    const zweites = k.spiele[k.reihenfolge[1]!]!;
    const id = [zweites.a!, zweites.b!].find((x) => ['a', 'b', 'c', 'd'].includes(x))!;
    const p = pruefen(t, [id], 30, [10, 15, 30]);
    expect(p.betroffen).toBe(true);
    expect(p.laengsteOhneKollision).toBe(10);
  });

  it('mehrere Spieler verwenden den frühesten gemeinsamen Konflikt', () => {
    const t = einzel(['a', 'b', 'c', 'd']);
    const k = t.z.konkurrenzen.k!;
    const erstes = k.spiele[k.reihenfolge[0]!]!;
    const p = pruefen(t, ['c', erstes.a!], 15);
    expect(p.naechstesSpiel?.spielId).toBe(erstes.id);
  });

  it('128 Spieler und 20 Tische bleiben unter 250 ms', () => {
    const ids = Array.from({ length: 128 }, (_, i) => `s${i}`);
    const t = einzel(ids, 20);
    pruefen(t, ['s0'], 15); // JIT-Warm-up; gemessen wird die wiederholbare Rechenleistung
    const dauern = Array.from({ length: 3 }, () => {
      const t0 = performance.now();
      const p = pruefen(t, ['s0'], 15);
      expect(p.betroffen).toBe(true);
      return performance.now() - t0;
    }).sort((a, b) => a - b);
    expect(dauern[1]).toBeLessThan(250); // Grenze für langsame CI-Runner (lokal ~80 ms)
  });
});
