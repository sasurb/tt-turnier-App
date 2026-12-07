import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { Baukasten, saetze } from './test/baukasten';
import { fortsetzungFolgen } from './zustand';
import { standardMannschaft, teileVon, teilId } from './mannschaft';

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

/* ---------- Ab 07.12.2026: Teilspiel einer Mannschaftsbegegnung fortsetzen ---------- */
describe('Teilspiel einer Mannschaftsbegegnung fortsetzen', () => {
  function teamTurnier() {
    const t = new Baukasten();
    t.e(ART.turnierDaten, { tische: 2 });
    for (const x of ['a', 'b']) for (let i = 1; i <= 2; i++) t.spieler(`${x}${i}`);
    t.e(ART.konkurrenzAngelegt, { id: 'm', einst: { name: 'Teams', art: 'mannschaft', modus: 'jgj', bestOf: 5, mannschaft: { ...standardMannschaft(), system: 'corbillon2', durchspielen: false, eigen: null } } });
    for (const x of ['a', 'b']) t.e(ART.mannschaftGemeldet, { konkurrenz: 'm', id: `m-${x}${x}${x}${x}`, name: `Team ${x}`, verein: '', spieler: [`${x}1`, `${x}2`], fuehrer: `${x}1` });
    t.auslosen('m');
    t.starten('m', 'gruppen');
    const s = Object.values(t.z.konkurrenzen.m!.spiele)[0]!;
    const [A, B] = s.a === 'm-aaaa' ? ['a', 'b'] : ['b', 'a'];
    for (const [team, x] of [[s.a!, A], [s.b!, B]] as const)
      t.e(ART.mannschaftAufgestellt, { konkurrenz: 'm', spiel: s.id, mannschaft: team, gegner: team === s.a ? s.b : s.a, einzel: [`${x}1`, `${x}2`], doppel: [[`${x}1`, `${x}2`]] });
    const teil = (nr: number, e: ReturnType<typeof saetze>) => t.e(ART.spielErgebnis, { konkurrenz: 'm', spiel: teilId(s.id, nr), a: s.a, b: s.b, ergebnis: e });
    const begegnung = () => t.z.konkurrenzen.m!.spiele[s.id]!;
    const teile = () => teileVon(t.z.konkurrenzen.m!, begegnung());
    const eintragVon = (nr: number) => teile()[nr - 1]!.eintrag!.ereignis;
    return { t, s, teil, begegnung, teile, eintragVon };
  }

  it('öffnet nur das Teilspiel, Begegnung wieder offen, übrige Ergebnisse bleiben, Vorbefüllung ohne Wertung', () => {
    const { t, s, teil, begegnung, teile, eintragVon } = teamTurnier();
    teil(1, saetze(5, 5, 5));
    teil(2, saetze(6, 6, 6));
    teil(3, saetze(7, 7, 7));
    expect(begegnung().status).toBe('gespielt');
    expect(teile().map((x) => x.status)).toEqual(['gespielt', 'gespielt', 'gespielt', 'entfallen', 'entfallen']);
    t.e(ART.spielFortgesetzt, { konkurrenz: 'm', spiel: teilId(s.id, 3), ergebnisEintrag: eintragVon(3), tisch: null });
    expect(t.z.warnungen.at(-1)?.text ?? '').not.toMatch(/fortgesetzt|geändert/);
    expect(teile().map((x) => x.status)).toEqual(['gespielt', 'gespielt', 'offen', 'offen', 'offen']);
    expect(teile()[2]!.ergebnis).toBeNull();
    expect(teile()[2]!.fortsetzung).toEqual(saetze(7, 7, 7));
    expect(begegnung().status).toBe('offen');
    expect(begegnung().ergebnis).toBeNull();
    // Neues Ergebnis löscht die Vorbefüllung und entscheidet die Begegnung erneut
    teil(3, saetze(-3, -3, -3));
    expect(teile()[2]!.fortsetzung).toBeUndefined();
    expect(begegnung().status).toBe('offen');
    teil(4, saetze(8, 8, 8));
    expect(begegnung().status).toBe('gespielt');
    expect(begegnung().ergebnis!.spiele).toEqual([3, 1]);
  });

  it('beendete Begegnung kommt an einen freien Tisch; falscher Stand, Helfer und laufende Begegnung mit Tisch werden abgelehnt', () => {
    const { t, s, teil, begegnung, teile, eintragVon } = teamTurnier();
    t.e(ART.spielAufgerufen, { konkurrenz: 'm', spiel: s.id, tisch: 1 });
    t.e(ART.spielGestartet, { konkurrenz: 'm', spiel: s.id });
    teil(1, saetze(5, 5, 5));
    // Läuft noch am Tisch: Fortsetzen ohne neuen Tisch
    t.e(ART.spielFortgesetzt, { konkurrenz: 'm', spiel: teilId(s.id, 1), ergebnisEintrag: eintragVon(1), tisch: 2 });
    expect(t.z.warnungen.at(-1)!.text).toMatch(/noch an ihrem Tisch/);
    teil(2, saetze(6, 6, 6));
    t.e(ART.spielZettelZurueck, { konkurrenz: 'm', spiel: s.id });
    teil(3, saetze(7, 7, 7));
    expect(begegnung().status).toBe('gespielt');
    expect(begegnung().ende).toBeTruthy();
    t.e(ART.spielFortgesetzt, { konkurrenz: 'm', spiel: teilId(s.id, 2), ergebnisEintrag: 'falsch', tisch: 1 });
    expect(t.z.warnungen.at(-1)!.text).toMatch(/Spielstand hat sich geändert/);
    t.e(ART.spielFortgesetzt, { konkurrenz: 'm', spiel: teilId(s.id, 2), ergebnisEintrag: eintragVon(2), tisch: 1 }, { rolle: 'helfer', name: 'H' });
    expect(teile()[1]!.status).toBe('gespielt');
    t.e(ART.spielFortgesetzt, { konkurrenz: 'm', spiel: teilId(s.id, 2), ergebnisEintrag: eintragVon(2), tisch: 1 });
    expect(teile()[1]!.status).toBe('offen');
    expect(begegnung()).toMatchObject({ ende: null, tisch: 1 });
    expect(begegnung().gestartet).not.toBeNull();
  });
});

describe('Teilspiel im K.-o. fortsetzen (Sicherheitsprüfung B5)', () => {
  it('ist gesperrt, sobald das Folgespiel aufgerufen ist', () => {
    const t = new Baukasten();
    t.e(ART.turnierDaten, { tische: 3 });
    const teams = ['a', 'b', 'c', 'd'];
    for (const x of teams) for (let i = 1; i <= 2; i++) t.spieler(`${x}${i}`);
    t.e(ART.konkurrenzAngelegt, { id: 'm', einst: { name: 'Teams', art: 'mannschaft', modus: 'ko', bestOf: 5, mannschaft: { ...standardMannschaft(), system: 'corbillon2', durchspielen: false, eigen: null } } });
    for (const x of teams) t.e(ART.mannschaftGemeldet, { konkurrenz: 'm', id: `m-${x}${x}${x}${x}`, name: `Team ${x}`, verein: '', spieler: [`${x}1`, `${x}2`], fuehrer: `${x}1` });
    t.auslosen('m');
    t.starten('m', 'ko');
    const k = () => t.z.konkurrenzen.m!;
    const halbe = Object.values(k().spiele).filter((s) => s.runde === 1 && s.a && s.b);
    expect(halbe).toHaveLength(2);
    for (const s of halbe) {
      for (const team of [s.a!, s.b!]) {
        const x = team.slice(2, 3);
        t.e(ART.mannschaftAufgestellt, { konkurrenz: 'm', spiel: s.id, mannschaft: team, gegner: team === s.a ? s.b : s.a, einzel: [`${x}1`, `${x}2`], doppel: [[`${x}1`, `${x}2`]] });
      }
      for (const nr of [1, 2, 3]) t.e(ART.spielErgebnis, { konkurrenz: 'm', spiel: teilId(s.id, nr), a: s.a, b: s.b, ergebnis: saetze(5, 5, 5) });
    }
    const finale = Object.values(k().spiele).find((s) => s.runde === 2 && s.a && s.b)!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'm', spiel: finale.id, tisch: 2 });
    expect(k().spiele[finale.id]!.tisch).toBe(2);
    const s = halbe[0]!;
    const eintrag = teileVon(k(), k().spiele[s.id]!)[2]!.eintrag!.ereignis;
    t.e(ART.spielFortgesetzt, { konkurrenz: 'm', spiel: teilId(s.id, 3), ergebnisEintrag: eintrag, tisch: null });
    expect(t.z.warnungen.at(-1)!.text).toMatch(/schon aufgerufen/);
    expect(teileVon(k(), k().spiele[s.id]!)[2]!.status).toBe('gespielt');
  });
});
