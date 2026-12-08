import { describe, expect, it } from 'vitest';
import { ergebnisTeile } from './ergebnis';
import { auswahlErgaenzen, mitAllenModi, STANDARD_AUSWAHL } from './auswahl';
import { MODI, type Ergebnis } from './modell';

/** Wünsche 08.12.2026 vormittags (zu PR #38) */

const erg = (x: Partial<Ergebnis>): Ergebnis => ({ satzA: 0, satzB: 0, gewinner: 'a', art: 'normal', ...x }) as Ergebnis;

describe('Ergebnis-Kacheln: Satzverhältnis und Satzpunkte getrennt', () => {
  it('zwei und drei Sätze liefern dieselbe Aufteilung', () => {
    expect(ergebnisTeile(erg({ satzA: 2, satzB: 0, saetze: [[11, 9], [11, 8]] }))).toEqual({ stand: '2:0', punkte: '11:9, 11:8' });
    expect(ergebnisTeile(erg({ satzA: 2, satzB: 1, saetze: [[9, 11], [11, 7], [12, 10]] }))).toEqual({ stand: '2:1', punkte: '9:11, 11:7, 12:10' });
  });
  it('ohne Satzpunkte nur das Satzverhältnis', () => {
    expect(ergebnisTeile(erg({ satzA: 3, satzB: 1 }))).toEqual({ stand: '3:1', punkte: '' });
  });
  it('kampflos und Aufgabe stehen klein bei den Punkten', () => {
    expect(ergebnisTeile(erg({ satzA: 3, satzB: 0, art: 'kampflos', saetze: [[11, 0]] }))).toEqual({ stand: '3:0', punkte: 'kampflos' });
    expect(ergebnisTeile(erg({ satzA: 1, satzB: 0, art: 'aufgabe', gewinner: 'b', saetze: [[11, 5]] }), 'Anke')).toEqual({ stand: '1:0', punkte: '11:5 · Aufgabe, Anke gewinnt' });
  });
  it('Mannschaft: Spiele groß, Sätze klein', () => {
    expect(ergebnisTeile(erg({ satzA: 7, satzB: 4, spiele: [3, 1] } as Partial<Ergebnis>))).toEqual({ stand: '3:1', punkte: '7:4 Sätze' });
  });
});

describe('Weitere Konkurrenzen: alle Spielsysteme wählbar', () => {
  it('mitAllenModi behält die Arten und bietet jedes System an', () => {
    expect(mitAllenModi(STANDARD_AUSWAHL)).toEqual({ arten: ['einzel'], modi: [...MODI] });
  });
  it('ein neues System wird in die Auswahl des Turniers übernommen', () => {
    const neu = auswahlErgaenzen({ konkurrenzarten: STANDARD_AUSWAHL }, 'einzel', 'schweizer');
    expect(neu?.modi).toContain('schweizer');
    expect(neu?.modi).toEqual(MODI.filter((m) => [...STANDARD_AUSWAHL.modi, 'schweizer'].includes(m)));
  });
  it('schon enthalten oder Turnier ohne Festlegung: nichts zu tun', () => {
    expect(auswahlErgaenzen({ konkurrenzarten: STANDARD_AUSWAHL }, 'einzel', 'jgj')).toBeNull();
    expect(auswahlErgaenzen({ konkurrenzarten: null }, 'doppel', 'ko')).toBeNull();
  });
});
