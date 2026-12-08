import { gptLocalStorage } from './gptSpeicher';
import { ART } from '@shared/protokoll';
import { aufrufGeraet, setzeAufrufGeraet, type AufrufGeraet } from './ansage';
import { automatischeAufrufe, beschaeftigt, fehlendeCheckins, tische } from './engine/abfragen';
import type { Spiel } from './engine/modell';
import { spielerVon, type TurnierZustand } from './engine/zustand';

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

/**
 * Ab 08.12.2026 (Wunsch Sascha): Die Automatik arbeitet unabhängig vom Check-in – die Turnierleitung darf ja auch nicht
 * eingecheckte Spieler aufrufen. Betrifft ein automatischer Aufruf nicht eingecheckte Spieler, wird er nicht gesendet,
 * sondern als Rückfrage vorgemerkt; der Tisch bleibt so lange frei gehalten. „Aufrufen“ sendet ihn, „Ablehnen“ stellt
 * das Spiel 5 Minuten zurück (danach fragt die Automatik ggf. erneut).
 */
export interface Rueckfrage {
  schluessel: string;
  konkurrenz: string;
  spiel: string;
  tisch: number;
  tisch2: number | null;
  schiri: string | null;
  /** nicht eingecheckte Beteiligte */
  fehlend: string[];
}
const rueckfragen = $state<Record<string, Rueckfrage[]>>({});
export function rueckfragenVon(turnier: string): Rueckfrage[] {
  return rueckfragen[turnier] ?? [];
}
function rueckfragenSetzen(turnier: string, liste: Rueckfrage[]) {
  const alt = rueckfragen[turnier] ?? [];
  if (alt.length === liste.length && alt.every((r, i) => r.schluessel === liste[i]!.schluessel && r.tisch === liste[i]!.tisch && r.fehlend.join() === liste[i]!.fehlend.join())) return;
  rueckfragen[turnier] = liste;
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
    if (!g.automatisch || z.abgeschlossen || z.tagEnde) {
      rueckfragenSetzen(this.turnier, []);
      return;
    }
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
    // Offene Rückfragen prüfen: Spiel noch offen, Tisch noch frei und automatisch, Spieler frei, noch jemand ohne Check-in?
    const offen = this.gueltigeRueckfragen(z);
    const sperre = new Set([...this.zurueckgestellt.keys(), ...this.unterwegs.keys(), ...offen.map((r) => r.schluessel)]);
    const tischeUnterwegs = new Set([...this.unterwegs.values()].map((u) => u.tisch));
    const gemerkt = new Set<string>();
    for (const r of offen) {
      tischeUnterwegs.add(r.tisch);
      if (r.tisch2 !== null) tischeUnterwegs.add(r.tisch2);
      for (const id of this.beteiligte(z, r)) gemerkt.add(id);
    }
    const neu = [...offen];
    for (const p of automatischeAufrufe(z, t, g.schiriVerlierer, ich, sperre, false)) {
      if (tischeUnterwegs.has(p.tisch) || (p.tisch2 !== null && tischeUnterwegs.has(p.tisch2))) continue;
      const schl = `${p.spiel.konkurrenz}/${p.spiel.id}`;
      const k = z.konkurrenzen[p.spiel.konkurrenz]!;
      const beteiligt = [...spielerVon(k, p.spiel.a), ...spielerVon(k, p.spiel.b)];
      if (beteiligt.some((id) => gemerkt.has(id))) continue; // Spieler steckt schon in einer offenen Rückfrage
      tischeUnterwegs.add(p.tisch);
      if (p.tisch2 !== null) tischeUnterwegs.add(p.tisch2);
      const fehlend = fehlendeCheckins(z, p.spiel);
      if (fehlend.length) {
        neu.push({ schluessel: schl, konkurrenz: p.spiel.konkurrenz, spiel: p.spiel.id, tisch: p.tisch, tisch2: p.tisch2, schiri: p.schiri, fehlend });
        for (const id of beteiligt) gemerkt.add(id);
        continue;
      }
      this.senden(schl, p.spiel.konkurrenz, p.spiel.id, p.tisch, p.tisch2, p.schiri, eintragen, t);
    }
    rueckfragenSetzen(this.turnier, neu);
  }

  private beteiligte(z: TurnierZustand, r: Pick<Rueckfrage, 'konkurrenz' | 'spiel'>): string[] {
    const k = z.konkurrenzen[r.konkurrenz];
    const s = k?.spiele[r.spiel];
    if (!k || !s) return [];
    return [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
  }

  /** Rückfragen, die noch gelten (sonst verfallen sie still; die Automatik rechnet beim nächsten Durchgang neu) */
  private gueltigeRueckfragen(z: TurnierZustand): Rueckfrage[] {
    const frei = new Set(tische(z).filter((x) => !x.gesperrt && !x.spiel && !z.tischAutomatikAus.includes(x.nr)).map((x) => x.nr));
    const busy = beschaeftigt(z);
    const aus: Rueckfrage[] = [];
    for (const r of rueckfragenVon(this.turnier)) {
      const s = z.konkurrenzen[r.konkurrenz]?.spiele[r.spiel];
      if (!s || s.status !== 'offen' || s.eintrag || s.tisch !== null || s.ende || this.istZurueckgestellt(s)) continue;
      if (!frei.has(r.tisch) || (r.tisch2 !== null && !frei.has(r.tisch2))) continue;
      if (this.beteiligte(z, r).some((id) => busy.has(id))) continue;
      const fehlend = fehlendeCheckins(z, s);
      if (!fehlend.length) continue; // inzwischen eingecheckt → normaler Aufruf im selben Durchgang
      aus.push({ ...r, fehlend });
    }
    return aus;
  }

  private senden(schl: string, konkurrenz: string, spiel: string, tisch: number, tisch2: number | null, schiri: string | null, eintragen: Eintragen, t = Date.now()) {
    this.unterwegs.set(schl, { tisch, seit: t });
    autoMerken(this.turnier, schl);
    void eintragen(
      ART.spielAufgerufen,
      { konkurrenz, spiel, tisch, auto: true, ...(tisch2 !== null ? { tisch2 } : {}), ...(schiri ? { schiri: { spieler: schiri } } : {}) },
      { still: true },
    ).catch(() => undefined);
  }

  /** Rückfrage bestätigt: nur, wenn sie noch gilt (Tisch frei, Spieler frei) – sonst false */
  bestaetigen(z: TurnierZustand, schluessel: string, eintragen: Eintragen): boolean {
    const r = this.gueltigeRueckfragen(z).find((x) => x.schluessel === schluessel);
    rueckfragenSetzen(this.turnier, rueckfragenVon(this.turnier).filter((x) => x.schluessel !== schluessel));
    if (!r) return false;
    this.senden(r.schluessel, r.konkurrenz, r.spiel, r.tisch, r.tisch2, r.schiri, eintragen);
    return true;
  }

  /** Rückfrage abgelehnt: Spiel 5 Minuten zurückstellen, der Tisch wird beim nächsten Durchgang anders belegt */
  ablehnen(schluessel: string) {
    const r = rueckfragenVon(this.turnier).find((x) => x.schluessel === schluessel);
    rueckfragenSetzen(this.turnier, rueckfragenVon(this.turnier).filter((x) => x.schluessel !== schluessel));
    if (r) this.zurueckstellen({ konkurrenz: r.konkurrenz, id: r.spiel });
    anstossen(this.turnier);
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
