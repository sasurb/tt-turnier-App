import { describe, expect, it } from 'vitest';
import { ART, type Autor } from '@shared/protokoll';
import { Baukasten, HELFER, LEITUNG, saetze } from './test/baukasten';
import { anstehendeSpiele, automatischeAufrufe, beendeteSpiele, ergebnisFehlt, letztesSpielEnde, tische, wartezeiten } from './abfragen';
import { kuerzelVon, kuerzelVorschlag, type Spiel } from './modell';
import { tischAnzeige } from './tischanzeige';
import { kassenZeile } from './kasse';
import { zeitplan } from './zeitplan';
import { berechnen, inPause, spielerVon } from './zustand';
import { rueckgaengigPruefen } from './verlauf';

const START = Date.UTC(2026, 10, 28, 9, 0, 0);
const MIN = 60_000;
const spielerHelfer = (id: string): Autor => ({ rolle: 'spieler', name: id, spieler: id, helfer: true });
const KASSE: Autor = { rolle: 'helfer', name: 'Kasse', aufgaben: ['kasse'] };

/** Jeder gegen jeden mit n Spielern (a, b, c, …) an `tische` Tischen, gestartet */
function jgj(n: number, tischZahl = 4, id = 'k', name = 'Herren A') {
  const t = new Baukasten(START);
  t.e(ART.turnierDaten, { tische: tischZahl }, LEITUNG, START);
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
  for (const s of ids) t.spieler(s);
  t.konkurrenz(id, { modus: 'jgj', name }, ids);
  t.auslosen(id);
  t.starten(id, 'gruppen');
  return { t, ids };
}
const spielVon = (t: Baukasten, k: string, a: string, b: string): Spiel =>
  Object.values(t.z.konkurrenzen[k]!.spiele).find((s) => [s.a, s.b].sort().join() === [a, b].sort().join())!;
const warnungen = (t: Baukasten) => t.z.warnungen.map((w) => w.text);

describe('Check-in und automatische Tischvergabe (Backlog 10.4)', () => {
  it('nur eingecheckte Beteiligte dürfen automatisch an Tische, manuelle Aufrufe bleiben erlaubt', () => {
    const { t } = jgj(4, 2);
    const ab = spielVon(t, 'k', 'a', 'b');
    const jetzt = START + 2 * MIN;
    expect(automatischeAufrufe(t.z, jetzt, false, null, new Set(), true)).toEqual([]);
    t.e(ART.teilnehmerEingecheckt, { spieler: 'a', da: true }, LEITUNG, START + MIN);
    expect(automatischeAufrufe(t.z, jetzt, false, null, new Set(), true)).toEqual([]);
    t.e(ART.teilnehmerEingecheckt, { spieler: 'b', da: true }, LEITUNG, START + MIN);
    const auf = automatischeAufrufe(t.z, jetzt, false, null, new Set(), true);
    expect(auf).toHaveLength(1);
    expect(auf[0]!.spiel.id).toBe(ab.id);
    // Ein manuell zugewiesenes Spiel ist trotz fehlendem Check-in sichtbar.
    const cd = spielVon(t, 'k', 'c', 'd');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: cd.id, tisch: 2 }, LEITUNG, START + 3 * MIN);
    expect(t.z.konkurrenzen.k!.spiele[cd.id]!.tisch).toBe(2);
    expect(t.z.checkin.c).toBeUndefined();
    expect(t.z.checkin.d).toBeUndefined();
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: cd.id }, LEITUNG, START + 4 * MIN);
    expect(t.z.checkin.c).toBe(true);
    expect(t.z.checkin.d).toBe(true);
    expect(t.z.checkin.a).toBe(true);
  });

  it('ein zurückgenommener Aufruf trägt keinen Check-in ein', () => {
    const { t } = jgj(4);
    const ab = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: ab.id, tisch: 1 }, LEITUNG, START + MIN);
    t.e(ART.spielAufrufZurueck, { konkurrenz: 'k', spiel: ab.id }, LEITUNG, START + 2 * MIN);
    expect(t.z.checkin.a).toBeUndefined();
    expect(t.z.checkin.b).toBeUndefined();
  });
});

describe('0.19 Leitstand: Start und Spielende (Spielzettel)', () => {
  it('Aufruf → Start → Spielende: Tisch frei, Spiel unter „Ergebnis fehlt“, wird nicht neu aufgerufen', () => {
    const { t } = jgj(4);
    const s = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1 }, LEITUNG, START + 5 * MIN);
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: s.id }, HELFER, START + 6 * MIN);
    let x = t.z.konkurrenzen.k!.spiele[s.id]!;
    expect(x.gestartet).toBe(new Date(START + 6 * MIN).toISOString());
    expect(tische(t.z)[0]!.spiel?.id).toBe(s.id);
    // Zweiter Start (anderes Gerät): der erste zählt
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: s.id }, LEITUNG, START + 7 * MIN);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.gestartet).toBe(new Date(START + 6 * MIN).toISOString());
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: s.id }, HELFER, START + 25 * MIN);
    x = t.z.konkurrenzen.k!.spiele[s.id]!;
    expect(x).toMatchObject({ tisch: null, status: 'offen', ende: { tisch: 1, tisch2: null } });
    expect(tische(t.z)[0]!.spiel).toBeNull();
    expect(ergebnisFehlt(t.z).map((y) => y.id)).toEqual([s.id]);
    expect(anstehendeSpiele(t.z, START + 26 * MIN).some((a) => a.spiel.id === s.id)).toBe(false);
    expect(automatischeAufrufe(t.z, START + 26 * MIN, false).some((a) => a.spiel.id === s.id)).toBe(false);
    // Nicht noch einmal aufrufbar
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 2 }, LEITUNG, START + 27 * MIN);
    expect(warnungen(t).at(-1)).toMatch(/fehlt nur das Ergebnis/);
    // Spielende zählt für die Pause, nicht der spätere Ergebniseintrag
    t.ergebnis('k', s.id, saetze(5, 5, 5), LEITUNG, START + 50 * MIN);
    expect(letztesSpielEnde(t.z).get('a')).toBe(new Date(START + 25 * MIN).toISOString());
    expect(ergebnisFehlt(t.z)).toEqual([]);
    expect(beendeteSpiele(t.z).map((y) => y.id)).toEqual([s.id]);
    expect(wartezeiten(t.z, START + 35 * MIN).get('a')).toBe(10);
    // Die Tischanzeige kennt das Spiel als zuletzt dort gespielt
    const a = tischAnzeige(t.z, tische(t.z)[0]!, START + 51 * MIN);
    expect(a.zuletzt?.id).toBe(s.id);
  });

  it('Spielende ohne Start setzt den Start auf den Aufruf; Aufruf zurück ist danach gesperrt', () => {
    const { t } = jgj(4);
    const s = spielVon(t, 'k', 'c', 'd');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 3 }, LEITUNG, START + 5 * MIN);
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: s.id }, LEITUNG, START + 20 * MIN);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.gestartet).toBe(new Date(START + 5 * MIN).toISOString());
    t.e(ART.spielAufrufZurueck, { konkurrenz: 'k', spiel: s.id }, LEITUNG, START + 21 * MIN);
    expect(warnungen(t).at(-1)).toMatch(/gestartet/);
    expect(t.z.konkurrenzen.k!.spiele[s.id]).toMatchObject({ tisch: null, gestartet: new Date(START + 5 * MIN).toISOString(), aufgerufen: new Date(START + 5 * MIN).toISOString() });
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.ende).toMatchObject({ tisch: 3 });
    expect(anstehendeSpiele(t.z, START + 22 * MIN).some((a) => a.spiel.id === s.id)).toBe(false);
  });

  it('Rechte: Kasse-Helfer nicht, Spieler mit Helferrecht nicht für eigene Spiele, nicht ohne Tisch', () => {
    const { t } = jgj(4);
    const s = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: s.id }, LEITUNG);
    expect(warnungen(t).at(-1)).toMatch(/an keinem Tisch/);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1 }, LEITUNG);
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: s.id }, KASSE);
    expect(warnungen(t).at(-1)).toMatch(/Aufgabe „Spielaufruf“/);
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: s.id }, spielerHelfer('a'));
    expect(warnungen(t).at(-1)).toMatch(/eigener Spiele/);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.gestartet ?? null).toBeNull();
    t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: s.id }, spielerHelfer('c'));
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.gestartet).toBeTruthy();
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: s.id }, { rolle: 'spieler', name: 'c', spieler: 'c' });
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.tisch).toBe(1);
  });
});

it('Zwei Geräte bestätigen das Startgeld beim Spielstart, der offene Betrag wird nur einmal gebucht', () => {
  const t = new Baukasten(START);
  t.e(ART.turnierDaten, { tische: 1, startgeldKassieren: true }, LEITUNG);
  for (const id of ['a', 'b']) t.spieler(id);
  t.konkurrenz('k', { modus: 'jgj', startgeld: 800 }, ['a', 'b']);
  t.auslosen('k');
  t.starten('k', 'gruppen');
  expect(kassenZeile(t.z, 'a').offen).toBe(800);
  const spiel = spielVon(t, 'k', 'a', 'b');
  t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: spiel.id, tisch: 1 }, LEITUNG);
  t.e(ART.startgeldGebucht, { id: 'geb1', spieler: 'a', betrag: 800, art: 'bar', beimSpielstart: true }, LEITUNG);
  t.e(ART.spielGestartet, { konkurrenz: 'k', spiel: spiel.id }, LEITUNG);
  t.e(ART.startgeldGebucht, { id: 'geb2', spieler: 'a', betrag: 800, art: 'bar', beimSpielstart: true }, LEITUNG);
  expect(kassenZeile(t.z, 'a')).toMatchObject({ da: true, offen: 0, bezahlt: 800 });
  expect(t.z.buchungen.map(b => b.id)).toEqual(['geb1']);
});

describe('0.19 Leitstand: Pause', () => {
  it('Spieler in Pause werden nicht aufgerufen (Engine und Automatik), ihre Spiele sind markiert', () => {
    const { t } = jgj(4);
    const s = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielerPause, { spieler: ['a'], bis: new Date(START + 15 * MIN).toISOString() }, HELFER, START + 5 * MIN);
    expect(inPause(t.z, 'a', START + 10 * MIN)).toBe(true);
    expect(inPause(t.z, 'a', START + 16 * MIN)).toBe(false);
    const an = anstehendeSpiele(t.z, START + 6 * MIN).find((x) => x.spiel.id === s.id)!;
    expect(an).toMatchObject({ bereit: false, pausiert: ['a'] });
    expect(automatischeAufrufe(t.z, START + 6 * MIN, false).some((x) => [x.spiel.a, x.spiel.b].includes('a'))).toBe(false);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1 }, LEITUNG, START + 7 * MIN);
    expect(warnungen(t).at(-1)).toMatch(/macht gerade Pause/);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.tisch).toBeNull();
    // Nach Ablauf der Pause geht es wieder
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1 }, LEITUNG, START + 16 * MIN);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.tisch).toBe(1);
  });

  it('Pause beenden, Grenzen (Dauer, Anzahl), nicht für sich selbst, Zeitplan wartet die Pause ab', () => {
    const { t } = jgj(4);
    const bis = (min: number) => new Date(START + min * MIN).toISOString();
    t.e(ART.spielerPause, { spieler: ['a', 'b'], bis: bis(30) }, LEITUNG, START);
    expect(Object.keys(t.z.pausen).sort()).toEqual(['a', 'b']);
    t.e(ART.spielerPauseEnde, { spieler: ['b'] }, LEITUNG);
    expect(Object.keys(t.z.pausen)).toEqual(['a']);
    t.e(ART.spielerPause, { spieler: ['c'], bis: bis(500) }, LEITUNG, START);
    expect(warnungen(t).at(-1)).toMatch(/höchstens 120 Minuten/);
    t.e(ART.spielerPause, { spieler: ['c'], bis: bis(-1) }, LEITUNG, START);
    expect(warnungen(t).at(-1)).toMatch(/höchstens 120 Minuten/);
    t.e(ART.spielerPause, { spieler: Array.from({ length: 201 }, () => 'c'), bis: bis(10) }, LEITUNG, START);
    expect(warnungen(t).at(-1)).toMatch(/Keine gültigen Spieler/);
    t.e(ART.spielerPause, { spieler: ['zz'], bis: bis(10) }, LEITUNG, START);
    expect(warnungen(t).at(-1)).toMatch(/Keine gültigen Spieler/);
    t.e(ART.spielerPause, { spieler: ['c'], bis: bis(10) }, spielerHelfer('c'), START);
    expect(warnungen(t).at(-1)).toMatch(/Pausen trägt die Turnierleitung/);
    // Spieler mit Helferrecht dürfen auch andere nicht in Pause schicken (Gegner ausbremsen)
    t.e(ART.spielerPause, { spieler: ['d'], bis: bis(10) }, spielerHelfer('c'), START);
    expect(warnungen(t).at(-1)).toMatch(/Pausen trägt die Turnierleitung/);
    // Zeiten nur ISO in UTC (sonst rechnen Geräte in verschiedenen Zeitzonen verschieden)
    t.e(ART.spielerPause, { spieler: ['d'], bis: '2026-11-28 09:10' }, LEITUNG, START);
    expect(warnungen(t).at(-1)).toMatch(/höchstens 120 Minuten/);
    t.e(ART.spielerPause, { spieler: ['d'], bis: bis(10) }, KASSE, START);
    expect(warnungen(t).at(-1)).toMatch(/Aufgabe „Spielaufruf“/);
    expect(t.z.pausen.c).toBeUndefined();
    // Zeitplan: Spiele von a frühestens nach der Pause
    const plan = zeitplan(t.z, START + MIN);
    const s = spielVon(t, 'k', 'a', 'b');
    expect(plan.spiele.get(`k/${s.id}`)!.start).toBeGreaterThanOrEqual(START + 30 * MIN);
  });
});

describe('0.19 Leitstand: Tische einer Konkurrenz', () => {
  function zwei() {
    const t = new Baukasten(START);
    t.e(ART.turnierDaten, { tische: 4 }, LEITUNG, START);
    const h = ['a', 'b', 'c', 'd', 'e', 'f'];
    const d = ['p', 'q', 'r', 's'];
    for (const s of [...h, ...d]) t.spieler(s);
    t.konkurrenz('h', { modus: 'jgj', name: 'Herren A' }, h);
    t.konkurrenz('d', { modus: 'jgj', name: 'Damen' }, d);
    for (const k of ['h', 'd']) {
      t.auslosen(k);
      t.starten(k, 'gruppen');
    }
    return t;
  }

  it('Automatik nimmt am zugeordneten Tisch nur Spiele dieser Konkurrenz, nur die Leitung ordnet zu', () => {
    const t = zwei();
    t.e(ART.tischKonkurrenz, { tisch: 1, konkurrenz: 'd' }, LEITUNG);
    t.e(ART.tischKonkurrenz, { tisch: 2, konkurrenz: 'd' }, LEITUNG);
    t.e(ART.tischKonkurrenz, { tisch: 3, konkurrenz: 'h' }, HELFER);
    expect(warnungen(t).at(-1)).toMatch(/Nur die Turnierleitung/);
    t.e(ART.tischKonkurrenz, { tisch: 4, konkurrenz: 'gibtsnicht' }, LEITUNG);
    expect(warnungen(t).at(-1)).toMatch(/Konkurrenz nicht gefunden/);
    expect(t.z.tischKonkurrenz).toEqual({ 1: 'd', 2: 'd' });
    const auf = automatischeAufrufe(t.z, START + MIN, false);
    const an = new Map(auf.map((a) => [a.tisch, a.spiel.konkurrenz]));
    expect(an.get(1)).toBe('d');
    expect(an.get(2)).toBe('d');
    expect(an.get(3)).toBe('h');
    expect(an.get(4)).toBe('h');
    // Zuordnung aufheben
    t.e(ART.tischKonkurrenz, { tisch: 2, konkurrenz: null }, LEITUNG);
    expect(t.z.tischKonkurrenz).toEqual({ 1: 'd' });
  });

  it('Tisch wartet auf seine Konkurrenz, solange sie Spiele hat – ist sie fertig, hilft er bei den anderen aus', () => {
    const t = zwei();
    t.e(ART.tischKonkurrenz, { tisch: 1, konkurrenz: 'd' }, LEITUNG);
    // Alle Damen-Spiele bis auf eines gespielt; das letzte läuft an Tisch 2 → Damen haben nichts mehr anstehend
    const damen = Object.values(t.z.konkurrenzen.d!.spiele);
    for (const s of damen.slice(0, -1)) t.ergebnis('d', s.id, saetze(5, 5, 5), LEITUNG, START + 2 * MIN);
    const letztes = damen.at(-1)!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'd', spiel: letztes.id, tisch: 2 }, LEITUNG, START + 3 * MIN);
    const auf = automatischeAufrufe(t.z, START + 4 * MIN, false);
    expect(auf.find((a) => a.tisch === 1)?.spiel.konkurrenz).toBe('h');
  });

  it('Tisch mit Konkurrenz, deren Spieler gerade alle spielen: bleibt frei (wartet auf sie)', () => {
    const t = new Baukasten(START);
    t.e(ART.turnierDaten, { tische: 3 }, LEITUNG, START);
    for (const s of ['a', 'b', 'c', 'x', 'y']) t.spieler(s);
    t.konkurrenz('h', { modus: 'jgj', name: 'Herren' }, ['x', 'y']);
    t.konkurrenz('d', { modus: 'jgj', name: 'Damen' }, ['a', 'b', 'c']);
    for (const k of ['h', 'd']) {
      t.auslosen(k);
      t.starten(k, 'gruppen');
    }
    t.e(ART.tischKonkurrenz, { tisch: 1, konkurrenz: 'd' }, LEITUNG);
    const ab = spielVon(t, 'd', 'a', 'b');
    t.e(ART.spielAufgerufen, { konkurrenz: 'd', spiel: ab.id, tisch: 2 }, LEITUNG, START + MIN);
    // Damen: a–c und b–c warten auf a bzw. b; Tisch 1 nimmt nicht das Herren-Spiel
    const auf = automatischeAufrufe(t.z, START + 2 * MIN, false);
    expect(auf.find((a) => a.tisch === 1)).toBeUndefined();
    expect(auf.find((a) => a.tisch === 3)?.spiel.konkurrenz).toBe('h');
  });

  it('Zeitplan hält sich an die Zuordnung', () => {
    const t = zwei();
    t.e(ART.tischKonkurrenz, { tisch: 1, konkurrenz: 'd' }, LEITUNG);
    const p = zeitplan(t.z, START + MIN);
    const t1 = p.tische.find((x) => x.nr === 1)!;
    expect(t1.eintraege.length).toBeGreaterThan(0);
    const damenZahl = Object.keys(t.z.konkurrenzen.d!.spiele).length;
    // Die ersten Einträge an Tisch 1 sind Damen-Spiele (bis die Damen verteilt sind)
    const ersteN = t1.eintraege.slice(0, Math.min(2, damenZahl));
    expect(ersteN.every((e) => e.konkurrenz === 'd')).toBe(true);
  });
});

describe('0.19 Leitstand: Automatik nach Wartezeit (Wunsch 28.11.)', () => {
  it('wer am längsten wartet, kommt zuerst; wer gerade gespielt hat, hinten an', () => {
    // 6 Spieler, 1 Tisch. a–b und c–d sind gespielt (a–b früher), e und f haben noch nicht gespielt.
    const { t } = jgj(6, 1);
    const ab = spielVon(t, 'k', 'a', 'b');
    const cd = spielVon(t, 'k', 'c', 'd');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: ab.id, tisch: 1 }, LEITUNG, START + MIN);
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: ab.id }, LEITUNG, START + 20 * MIN);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: cd.id, tisch: 1 }, LEITUNG, START + 21 * MIN);
    t.ergebnis('k', cd.id, saetze(5, 5, 5), LEITUNG, START + 40 * MIN);
    const jetzt = START + 41 * MIN;
    const reihe = anstehendeSpiele(t.z, jetzt).filter((x) => x.bereit);
    // Zuerst ein Spiel mit e oder f (noch nie gespielt, beide Seiten möglichst lange wartend: e–f)
    expect([reihe[0]!.spiel.a, reihe[0]!.spiel.b].sort()).toEqual(['e', 'f']);
    expect(reihe[0]!.wartet).toBeNull();
    // Danach Spiele mit e/f gegen a/b (a, b warten seit Minute 20) vor solchen gegen c/d (seit Minute 40)
    const zweit = reihe.find((x) => !['e', 'f'].every((p) => [x.spiel.a, x.spiel.b].includes(p)))!;
    const beteiligt = [zweit.spiel.a, zweit.spiel.b];
    expect(beteiligt.some((p) => p === 'e' || p === 'f')).toBe(true);
    expect(beteiligt.some((p) => p === 'a' || p === 'b')).toBe(true);
    // Ganz hinten: c–? gegen d (beide gerade fertig) – c und d unter sich sind schon gespielt, also c/d gegen a/b
    const letzte = reihe.at(-1)!;
    expect([letzte.spiel.a, letzte.spiel.b].some((p) => p === 'c' || p === 'd')).toBe(true);
    expect(automatischeAufrufe(t.z, jetzt, false)[0]!.spiel.id).toBe(reihe[0]!.spiel.id);
  });

  it('Mindestpause bleibt Sperre; wer früher kann, ohne andere warten zu lassen, wird eingesetzt', () => {
    const { t } = jgj(4, 2);
    t.e(ART.turnierDaten, { pause: 10 }, LEITUNG, START);
    const ab = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: ab.id, tisch: 1 }, LEITUNG, START + MIN);
    t.ergebnis('k', ab.id, saetze(5, 5, 5), LEITUNG, START + 20 * MIN);
    const cd = spielVon(t, 'k', 'c', 'd');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: cd.id, tisch: 2 }, LEITUNG, START + 2 * MIN);
    // Minute 25: a, b in Mindestpause, c, d spielen → nichts aufrufbar
    expect(automatischeAufrufe(t.z, START + 25 * MIN, false)).toEqual([]);
    // Minute 31: Pause vorbei, c/d spielen noch → a/b haben untereinander nichts mehr, also auch nichts
    expect(automatischeAufrufe(t.z, START + 31 * MIN, false)).toEqual([]);
    t.ergebnis('k', cd.id, saetze(5, 5, 5), LEITUNG, START + 32 * MIN);
    // Minute 43: alle frei, a/b warten länger (seit 20) als c/d (seit 32) – beide neuen Spiele mischen sie
    const auf = automatischeAufrufe(t.z, START + 43 * MIN, false);
    expect(auf).toHaveLength(2);
    for (const a of auf) expect([a.spiel.a, a.spiel.b].some((p) => p === 'a' || p === 'b')).toBe(true);
  });

  it('Spieler, der früh zwei Spiele hatte, rutscht in der nächsten Runde nicht ans Ende (Leerlauf vermeiden)', () => {
    // 8 Spieler, 4 Tische, Schweizer-ähnlicher Fall mit jgj: niemand bleibt ohne Spiel, wenn ein Tisch frei ist
    const { t, ids } = jgj(5, 2);
    const sim = (bis: number) => {
      let zeit = START + MIN;
      while (zeit < bis) {
        for (const a of automatischeAufrufe(t.z, zeit, false)) t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: a.spiel.id, tisch: a.tisch }, LEITUNG, zeit);
        zeit += 5 * MIN;
        for (const s of Object.values(t.z.konkurrenzen.k!.spiele)) {
          if (s.tisch !== null && s.aufgerufen && Date.parse(s.aufgerufen) + 15 * MIN <= zeit) t.ergebnis('k', s.id, saetze(5, 5, 5), LEITUNG, zeit);
        }
      }
    };
    sim(START + 200 * MIN);
    const z = berechnen(t.liste);
    expect(Object.values(z.konkurrenzen.k!.spiele).every((s) => s.status === 'gespielt')).toBe(true);
    // Wartezeiten zwischen zwei Spielen eines Spielers: niemand wartet mehr als 2 Spielrunden (2 × 15 min + Takt)
    const zeiten = new Map<string, number[]>();
    for (const s of Object.values(z.konkurrenzen.k!.spiele)) {
      for (const id of [...spielerVon(z.konkurrenzen.k!, s.a), ...spielerVon(z.konkurrenzen.k!, s.b)]) zeiten.set(id, [...(zeiten.get(id) ?? []), Date.parse(s.aufgerufen!)]);
    }
    for (const id of ids) {
      const l = zeiten.get(id)!.sort((x, y) => x - y);
      for (let i = 1; i < l.length; i++) expect(l[i]! - l[i - 1]!).toBeLessThanOrEqual(40 * MIN);
    }
  });
});

describe('0.19 Leitstand: Absicherung (Befunde der Sicherheitsprüfung)', () => {
  it('vordatierte Pause bzw. vordatiertes Spielende (Gerätezeit weit nach dem Eingang) wird nicht übernommen', () => {
    const { t } = jgj(4);
    t.e(ART.spielerPause, { spieler: ['a'], bis: '2099-01-01T01:00:00.000Z' }, HELFER, Date.UTC(2099, 0, 1));
    t.liste.at(-1)!.empfangen = new Date(START + MIN).toISOString();
    const z = berechnen(t.liste);
    expect(z.pausen.a).toBeUndefined();
    expect(z.warnungen.at(-1)?.text).toMatch(/Zukunft/);
    const s = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1 }, LEITUNG, START + 2 * MIN);
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: s.id }, HELFER, START + 600 * MIN);
    t.liste.at(-1)!.empfangen = new Date(START + 3 * MIN).toISOString();
    expect(berechnen(t.liste).konkurrenzen.k!.spiele[s.id]!.ende ?? null).toBeNull();
  });

  it('Pause lässt sich weder mit vordatiertem Aufruf noch mit Zeit ohne ISO/UTC umgehen; ungültiger Kalendertag zählt nicht', () => {
    const { t } = jgj(4);
    const s = spielVon(t, 'k', 'c', 'd');
    t.e(ART.spielerPause, { spieler: ['c'], bis: new Date(START + 30 * MIN).toISOString() }, HELFER, START);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1 }, spielerHelfer('a'), START + 31 * MIN);
    t.liste.at(-1)!.empfangen = new Date(START + 2 * MIN).toISOString();
    let z = berechnen(t.liste);
    expect(z.konkurrenzen.k!.spiele[s.id]!.tisch).toBeNull();
    expect(z.warnungen.at(-1)?.text).toMatch(/Zukunft/);
    t.liste.pop();
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1 }, LEITUNG);
    t.liste.at(-1)!.zeit = '2026-11-28 09:40';
    z = berechnen(t.liste);
    expect(z.konkurrenzen.k!.spiele[s.id]!.tisch).toBeNull();
    expect(z.warnungen.at(-1)?.text).toMatch(/macht gerade Pause/);
    t.e(ART.spielerPause, { spieler: ['d'], bis: '2026-11-31T10:00:00Z' }, HELFER, START);
    expect(t.z.pausen.d).toBeUndefined();
  });

  it('Rückgängig macht keinen früher abgelehnten Aufruf wirksam', () => {
    const { t } = jgj(4);
    const s = spielVon(t, 'k', 'a', 'b');
    const erster = t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1 }, LEITUNG);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 2, auto: true }, HELFER);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.tisch).toBe(1);
    const p = rueckgaengigPruefen(t.liste, [erster], true);
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.grund).toMatch(/früher abgelehnter Spielaufruf/);
  });

  it('automatischer Aufruf verschiebt kein Spiel, das schon an einem Tisch steht (zwei Geräte mit Automatik)', () => {
    const { t } = jgj(4);
    const s = spielVon(t, 'k', 'a', 'b');
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 1, auto: true }, LEITUNG);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 2, auto: true }, HELFER);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.tisch).toBe(1);
    expect(warnungen(t).at(-1)).toMatch(/schon an Tisch 1/);
    // von Hand (ohne auto) lässt es sich weiterhin verlegen
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: s.id, tisch: 2 }, LEITUNG);
    expect(t.z.konkurrenzen.k!.spiele[s.id]!.tisch).toBe(2);
  });

  it('K.-o.: gespieltes Folgespiel (Spielzettel zurück, Ergebnis fehlt) sperrt die Korrektur des Vorgängers', () => {
    const t = new Baukasten(START);
    t.e(ART.turnierDaten, { tische: 4 }, LEITUNG, START);
    for (const s of ['a', 'b', 'c', 'd']) t.spieler(s);
    t.konkurrenz('k', { modus: 'ko', name: 'Pokal', setzung: 'keine' }, ['a', 'b', 'c', 'd']);
    t.auslosen('k');
    t.starten('k', 'ko');
    const r1 = Object.values(t.z.konkurrenzen.k!.spiele).filter((s) => s.runde === 1 && s.a && s.b);
    for (const s of r1) t.ergebnis('k', s.id, saetze(5, 5, 5));
    const fin = Object.values(t.z.konkurrenzen.k!.spiele).find((s) => s.runde === 2 && !s.platz3)!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: fin.id, tisch: 1 }, LEITUNG, START + 30 * MIN);
    t.e(ART.spielZettelZurueck, { konkurrenz: 'k', spiel: fin.id }, LEITUNG, START + 50 * MIN);
    const vorher = [fin.a, fin.b];
    t.ergebnis('k', r1[0]!.id, saetze(-5, -5, -5));
    expect(warnungen(t).at(-1)).toMatch(/Folgespiel läuft schon oder hat ein Ergebnis/);
    const nachher = t.z.konkurrenzen.k!.spiele[fin.id]!;
    expect([nachher.a, nachher.b]).toEqual(vorher);
  });
});

describe('0.19 Konkurrenz-Kürzel', () => {
  it('Vorschlag aus dem Namen, eigenes Kürzel aus den Einstellungen (gültige Zeichen, höchstens 5)', () => {
    expect(kuerzelVorschlag('Herren A')).toBe('HA');
    expect(kuerzelVorschlag('Damen')).toBe('DAM');
    expect(kuerzelVorschlag('Jugend U15')).toBe('JU15');
    expect(kuerzelVorschlag('U15')).toBe('U15');
    expect(kuerzelVorschlag('Herren-Doppel')).toBe('HD');
    expect(kuerzelVorschlag('Mixed Hobby Plus Klasse Extra Lang')).toBe('MHPKE');
    expect(kuerzelVorschlag('')).toBe('?');
    const { t } = jgj(2);
    expect(kuerzelVon(t.z.konkurrenzen.k!.einst)).toBe('HA');
    t.e(ART.konkurrenzGeaendert, { id: 'k', einst: { kuerzel: 'ha1' } }, LEITUNG);
    expect(t.z.konkurrenzen.k!.einst.kuerzel).toBe('HA1');
    t.e(ART.konkurrenzGeaendert, { id: 'k', einst: { kuerzel: '<b>x' } }, LEITUNG);
    expect(t.z.konkurrenzen.k!.einst.kuerzel).toBe('HA1');
    t.e(ART.konkurrenzGeaendert, { id: 'k', einst: { kuerzel: 'ZUVIEL' } }, LEITUNG);
    expect(t.z.konkurrenzen.k!.einst.kuerzel).toBe('HA1');
    t.e(ART.konkurrenzGeaendert, { id: 'k', einst: { kuerzel: '' } }, LEITUNG);
    expect(kuerzelVon(t.z.konkurrenzen.k!.einst)).toBe('HA');
  });
});

describe('Leitstand: turniertagsbezogene Wartezeit und Tischautomatik', () => {
  it('Wartezeit einer Pause läuft ab Pausenbeginn und startet am Folgetag bei null', () => {
    const { t } = jgj(4);
    const spiel = spielVon(t, 'k', 'a', 'b');
    t.ergebnis('k', spiel.id, saetze(5, 5, 5), LEITUNG, START + MIN);
    t.e(ART.spielerPause, { spieler: ['a'], bis: new Date(START + 29 * MIN).toISOString() }, HELFER, START + 19 * MIN);
    expect(wartezeiten(t.z, START + 24 * MIN).get('a')).toBe(5);
    expect(wartezeiten(t.z, START + 29 * MIN).get('a')).toBe(10);
    expect(wartezeiten(t.z, START + 31 * MIN).get('a')).toBe(12);
    t.e(ART.turnierDaten, { turniertag: 'beenden' }, LEITUNG, START + 32 * MIN);
    expect(wartezeiten(t.z, START + 100 * MIN).get('a')).toBe(13);
    expect(automatischeAufrufe(t.z, START + 100 * MIN, false)).toEqual([]);
    t.e(ART.turnierDaten, { turniertag: 'starten' }, LEITUNG, START + 120 * MIN);
    expect(wartezeiten(t.z, START + 120 * MIN).get('a')).toBe(0);
    expect(wartezeiten(t.z, START + 120 * MIN).get('d')).toBe(0);
    expect(t.z.konkurrenzen.k!.spiele[spiel.id]!.status).toBe('gespielt');
  });

  it('Beachtet geplante Verfügbarkeit bei automatischem Aufruf und Replay', () => {
    const { t } = jgj(4);
    const spiel = spielVon(t, 'k', 'a', 'b');
    const ab = new Date(START + 60 * MIN).toISOString();
    t.e(ART.turnierDaten, { verfuegbarSpieler: 'a', verfuegbarAb: ab }, LEITUNG);
    expect(anstehendeSpiele(t.z, START + MIN).find(x => x.spiel.id === spiel.id)?.nichtVerfuegbar).toEqual(['a']);
    expect(automatischeAufrufe(t.z, START + MIN, false).every(x => x.spiel.a !== 'a' && x.spiel.b !== 'a')).toBe(true);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: spiel.id, tisch: 1, auto: true }, LEITUNG, START + MIN);
    expect(t.z.konkurrenzen.k!.spiele[spiel.id]!.tisch).toBeNull();
    expect(anstehendeSpiele(t.z, START + 60 * MIN).find(x => x.spiel.id === spiel.id)?.nichtVerfuegbar).toEqual([]);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: spiel.id, tisch: 1 }, LEITUNG, START + 2 * MIN);
    expect(t.z.konkurrenzen.k!.spiele[spiel.id]!.tisch).toBe(1);
    t.e(ART.turnierDaten, { verfuegbarSpieler: 'a', verfuegbarAb: null }, LEITUNG);
    expect(t.z.verfuegbarAb.a).toBeUndefined();
  });

  it('Gibt dem Doppel mit dem am längsten wartenden Einzelspieler Vorrang', () => {
    const t = new Baukasten(START);
    t.e(ART.turnierDaten, { tische: 1 }, LEITUNG, START);
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) t.spieler(id);
    for (const [k, spieler] of [['frueh', 'abcd'], ['spaet', 'efgh']] as const) {
      t.konkurrenz(k, { art: 'doppel', modus: 'jgj' }, []);
      t.e(ART.paarGemeldet, { konkurrenz: k, id: 'p-0001', spieler: spieler.slice(0, 2).split('') });
      t.e(ART.paarGemeldet, { konkurrenz: k, id: 'p-0002', spieler: spieler.slice(2, 4).split('') });
      t.auslosen(k);
      t.starten(k, 'gruppen');
    }
    t.e(ART.turnierDaten, { turniertag: 'beenden' }, LEITUNG, START);
    t.e(ART.turnierDaten, { turniertag: 'starten' }, LEITUNG, START);
    t.e(ART.spielerPause, { spieler: ['a', 'b', 'c', 'd'], bis: new Date(START + 11 * MIN).toISOString() }, LEITUNG, START + 10 * MIN);
    t.e(ART.spielerPause, { spieler: ['e', 'f', 'h'], bis: new Date(START + 26 * MIN).toISOString() }, LEITUNG, START + 25 * MIN);
    expect(anstehendeSpiele(t.z, START + 30 * MIN).filter(x => x.bereit)).toHaveLength(2);
    expect(automatischeAufrufe(t.z, START + 30 * MIN, false).map(x => x.spiel.konkurrenz)).toEqual(['spaet']);
  });

  it('Überspringt ausgeschaltete Tische bei der Automatik, erlaubt manuelles Aufrufen', () => {
    const { t } = jgj(4, 2);
    const spiel = spielVon(t, 'k', 'a', 'b');
    t.e(ART.turnierDaten, { autoTisch: 1, autoAktiv: false }, LEITUNG, START);
    expect(automatischeAufrufe(t.z, START + MIN, false).map(x => x.tisch)).toEqual([2]);
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: spiel.id, tisch: 1, auto: true }, LEITUNG, START + MIN);
    expect(t.z.konkurrenzen.k!.spiele[spiel.id]!.tisch).toBeNull();
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: spiel.id, tisch: 1 }, LEITUNG, START + MIN);
    expect(t.z.konkurrenzen.k!.spiele[spiel.id]!.tisch).toBe(1);
    t.e(ART.turnierDaten, { turniertag: 'beenden' }, LEITUNG, START + 2 * MIN);
    expect(t.z.tagEnde).toBeNull();
  });
});
