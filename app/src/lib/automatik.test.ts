import { describe, expect, it } from 'vitest';
import { ART } from '@shared/protokoll';
import { Baukasten, LEITUNG } from './engine/test/baukasten';
import { automatik, geraetAendern, rueckfragenVon } from './automatik.svelte';

/** Ab 08.12.2026: Beleg-Automatik unabhängig vom Check-in, mit Rückfrage bei nicht eingecheckten Spielern */

const START = Date.now() - 60 * 60_000;

function turnier(id: string, n = 4, tischZahl = 2) {
  const t = new Baukasten(START);
  t.e(ART.turnierDaten, { tische: tischZahl }, LEITUNG, START);
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));
  for (const s of ids) t.spieler(s);
  t.konkurrenz('k', { modus: 'jgj', name: 'Herren' }, ids);
  t.auslosen('k');
  t.starten('k', 'gruppen');
  geraetAendern(id, { automatisch: true, schiriVerlierer: false });
  return t;
}

function mitschreiben() {
  const gesendet: Record<string, unknown>[] = [];
  const eintragen = async (art: string, d: Record<string, unknown>) => {
    if (art === ART.spielAufgerufen) gesendet.push(d);
    return null;
  };
  return { gesendet, eintragen };
}

describe('Beleg-Automatik und Check-in', () => {
  it('ohne Check-in: kein Aufruf, sondern je Tisch eine Rückfrage mit den fehlenden Spielern', () => {
    const t = turnier('auto-t1');
    const { gesendet, eintragen } = mitschreiben();
    automatik('auto-t1').schritt(t.z, null, eintragen);
    expect(gesendet).toEqual([]);
    const r = rueckfragenVon('auto-t1');
    expect(r).toHaveLength(2);
    expect(new Set(r.map((x) => x.tisch))).toEqual(new Set([1, 2]));
    for (const x of r) expect(x.fehlend).toHaveLength(2);
    // keine Spielerin steckt in zwei Rückfragen
    const alle = r.flatMap((x) => x.fehlend);
    expect(new Set(alle).size).toBe(alle.length);
    // ein zweiter Durchgang erzeugt keine doppelten Rückfragen
    automatik('auto-t1').schritt(t.z, null, eintragen);
    expect(rueckfragenVon('auto-t1')).toHaveLength(2);
  });

  it('eingecheckte Spieler werden wie bisher sofort aufgerufen', () => {
    const t = turnier('auto-t2');
    for (const s of ['a', 'b', 'c', 'd']) t.e(ART.teilnehmerEingecheckt, { spieler: s, da: true }, LEITUNG, START + 60_000);
    const { gesendet, eintragen } = mitschreiben();
    automatik('auto-t2').schritt(t.z, null, eintragen);
    expect(gesendet).toHaveLength(2);
    expect(gesendet.every((d) => d.auto === true)).toBe(true);
    expect(rueckfragenVon('auto-t2')).toEqual([]);
  });

  it('„Aufrufen“ sendet den Aufruf an den vorgemerkten Tisch, „Ablehnen“ stellt das Spiel zurück', () => {
    const t = turnier('auto-t3');
    const { gesendet, eintragen } = mitschreiben();
    const lauf = automatik('auto-t3');
    lauf.schritt(t.z, null, eintragen);
    const [r1, r2] = rueckfragenVon('auto-t3');
    expect(lauf.bestaetigen(t.z, r1!.schluessel, eintragen)).toBe(true);
    expect(gesendet).toHaveLength(1);
    expect(gesendet[0]).toMatchObject({ konkurrenz: r1!.konkurrenz, spiel: r1!.spiel, tisch: r1!.tisch, auto: true });
    lauf.ablehnen(r2!.schluessel);
    expect(lauf.istZurueckgestellt({ konkurrenz: r2!.konkurrenz, id: r2!.spiel })).toBe(true);
    expect(rueckfragenVon('auto-t3')).toEqual([]);
  });

  it('Rückfrage verfällt, wenn der Tisch inzwischen von Hand belegt wurde', () => {
    const t = turnier('auto-t4', 4, 1);
    const { gesendet, eintragen } = mitschreiben();
    const lauf = automatik('auto-t4');
    lauf.schritt(t.z, null, eintragen);
    const [r] = rueckfragenVon('auto-t4');
    // Leitung ruft ein anderes Spiel von Hand an Tisch 1 auf
    const anderes = Object.values(t.z.konkurrenzen.k!.spiele).find((s) => s.id !== r!.spiel && ![s.a, s.b].some((x) => r!.fehlend.includes(x!)))!;
    t.e(ART.spielAufgerufen, { konkurrenz: 'k', spiel: anderes.id, tisch: 1 }, LEITUNG, Date.now());
    expect(lauf.bestaetigen(t.z, r!.schluessel, eintragen)).toBe(false);
    expect(gesendet).toEqual([]);
    lauf.schritt(t.z, null, eintragen);
    expect(rueckfragenVon('auto-t4')).toEqual([]);
  });
});
