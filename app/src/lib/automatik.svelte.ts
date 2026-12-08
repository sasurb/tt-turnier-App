import { gptLocalStorage } from './gptSpeicher';
import { ART } from '@shared/protokoll';
import { aufrufGeraet, setzeAufrufGeraet, type AufrufGeraet } from './ansage';
import { automatischeAufrufe } from './engine/abfragen';
import type { Spiel } from './engine/modell';
import type { TurnierZustand } from './engine/zustand';

/**
 * Automatisches Belegen freier Tische (ab 0.19 ausgelagert aus dem Reiter „Tische“): läuft für Leitung und
 * Helfer mit „Spielaufruf“, solange das Turnier offen ist – egal welcher Reiter gerade zu sehen ist (Leitstand,
 * Tische, Spiele …). Die Geräte-Einstellungen (an/aus, Schiedsrichter, Ansage) teilen sich alle Ansichten.
 */

type Eintragen = (art: string, d: Record<string, unknown>, opt?: { still?: boolean }) => Promise<unknown>;

/** Geräte-Einstellung je Turnier, reaktiv für alle Ansichten */
const geraete = $state<Record<string, AufrufGeraet>>({});

/** Liest nur (darf auch in $derived stehen); gespeichert wird erst beim Ändern */
export function geraetVon(turnier: string): AufrufGeraet {
  return geraete[turnier] ?? aufrufGeraet(turnier);
}

export function geraetAendern(turnier: string, neu: Partial<AufrufGeraet>): AufrufGeraet {
  const g = { ...geraetVon(turnier), ...neu };
  geraete[turnier] = g;
  setzeAufrufGeraet(turnier, g);
  return g;
}

/**
 * Ab 08.12.2026: sofortiger Anstoß (Einschalten, Haken an einem Tisch). Die Ansicht, in der die Automatik läuft,
 * liest den Zähler und rechnet dann gleich einen Durchgang statt auf den nächsten Takt zu warten.
 */
const anstoesse = $state<Record<string, number>>({});
export function anstossen(turnier: string) {
  anstoesse[turnier] = (anstoesse[turnier] ?? 0) + 1;
}
export function anstossZaehler(turnier: string): number {
  return anstoesse[turnier] ?? 0;
}

/** So lange stellt die Automatik ein Spiel zurück, dessen Aufruf abgelehnt oder von Hand ersetzt wurde */
export const ZURUECKSTELLEN_MS = 5 * 60_000;

class Lauf {
  /** Gerade gesendete automatische Aufrufe (Spiel → Tisch, Zeit), damit nichts doppelt rausgeht */
  readonly unterwegs = new Map<string, { tisch: number; seit: number }>();
  /** Spiele, die die Automatik eine Weile nicht aufruft (Schlüssel „konkurrenz/spiel“ → bis) */
  readonly zurueckgestellt = new Map<string, number>();
  constructor(readonly turnier: string) {}

  zurueckstellen(s: Pick<Spiel, 'konkurrenz' | 'id'>, ms = ZURUECKSTELLEN_MS) {
    this.zurueckgestellt.set(`${s.konkurrenz}/${s.id}`, Date.now() + ms);
  }
  istZurueckgestellt(s: Pick<Spiel, 'konkurrenz' | 'id'>): boolean {
    return (this.zurueckgestellt.get(`${s.konkurrenz}/${s.id}`) ?? 0) > Date.now();
  }

  /**
   * Ein Durchgang: Zeigt der Stand einen gesendeten Aufruf nach 10 s nicht (abgelehnt, z. B. weil ein anderes Gerät
   * schneller war), wird das Spiel 5 Minuten zurückgestellt – so entsteht keine Schleife aus abgelehnten Einträgen.
   */
  schritt(z: TurnierZustand, ich: string | null, eintragen: Eintragen) {
    const g = geraetVon(this.turnier);
    if (!g.automatisch || z.abgeschlossen || z.tagEnde) return;
    const t = Date.now();
    for (const [k, u] of this.unterwegs) {
      const [kid, sid] = k.split('/');
      const s = z.konkurrenzen[kid!]?.spiele[sid!];
      if (s && s.tisch === u.tisch && s.aufgerufen) this.unterwegs.delete(k);
      else if (t - u.seit > 10_000) {
        this.unterwegs.delete(k);
        this.zurueckgestellt.set(k, t + ZURUECKSTELLEN_MS);
      }
    }
    for (const [k, bis] of this.zurueckgestellt) if (bis < t) this.zurueckgestellt.delete(k);
    const sperre = new Set([...this.zurueckgestellt.keys(), ...this.unterwegs.keys()]);
    const tischeUnterwegs = new Set([...this.unterwegs.values()].map((u) => u.tisch));
    for (const p of automatischeAufrufe(z, t, g.schiriVerlierer, ich, sperre, true)) {
      if (tischeUnterwegs.has(p.tisch)) continue;
      const schl = `${p.spiel.konkurrenz}/${p.spiel.id}`;
      this.unterwegs.set(schl, { tisch: p.tisch, seit: t });
      autoMerken(this.turnier, schl);
      tischeUnterwegs.add(p.tisch);
      if (p.tisch2 !== null) tischeUnterwegs.add(p.tisch2);
      void eintragen(
        ART.spielAufgerufen,
        { konkurrenz: p.spiel.konkurrenz, spiel: p.spiel.id, tisch: p.tisch, auto: true, ...(p.tisch2 !== null ? { tisch2: p.tisch2 } : {}), ...(p.schiri ? { schiri: { spieler: p.schiri } } : {}) },
        { still: true },
      ).catch(() => undefined);
    }
  }
}

const laeufe = new Map<string, Lauf>();
export function automatik(turnier: string): Lauf {
  let l = laeufe.get(turnier);
  if (!l) laeufe.set(turnier, (l = new Lauf(turnier)));
  return l;
}

/* ---------- Automatisch aufgerufene Spiele merken (zum Zurücknehmen nach versehentlichem Einschalten) ---------- */

const autoSchluessel = (turnier: string) => `tt-auto-aufrufe-${turnier}`;
export function autoLesen(turnier: string): string[] {
  try {
    const x = JSON.parse(gptLocalStorage.getItem(autoSchluessel(turnier)) ?? '[]');
    return Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string').slice(-200) : [];
  } catch {
    return [];
  }
}
export function autoSchreiben(turnier: string, liste: string[]) {
  try {
    if (liste.length) gptLocalStorage.setItem(autoSchluessel(turnier), JSON.stringify(liste.slice(-200)));
    else gptLocalStorage.removeItem(autoSchluessel(turnier));
  } catch {
    /* ohne Speicher geht es auch – dann gibt es nach dem Neuladen keine Rückfrage */
  }
}
function autoMerken(turnier: string, schluessel: string) {
  const l = autoLesen(turnier);
  if (!l.includes(schluessel)) autoSchreiben(turnier, [...l, schluessel]);
}
/** Automatisch aufgerufene Spiele, die noch am Tisch stehen, nicht gestartet sind und kein Ergebnis haben */
export function autoNochAmTisch(turnier: string, z: TurnierZustand): Spiel[] {
  const aus: Spiel[] = [];
  for (const k of autoLesen(turnier)) {
    const [kid, sid] = k.split('/');
    const s = z.konkurrenzen[kid!]?.spiele[sid!];
    if (s && s.tisch !== null && s.status === 'offen' && !s.eintrag && !s.stand && !s.gestartet) aus.push(s);
  }
  return aus;
}
