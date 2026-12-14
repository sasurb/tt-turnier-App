import { name, runden } from './abfragen';
import { PLATZ3_ID, koRunden, rundenName } from './ko';
import type { KonkurrenzZustand, Spiel } from './modell';
import type { TurnierZustand } from './zustand';

/**
 * Ab 0.28: Berechnung für die Turnierbaum-Ansicht (Vorlage wie auf dem Papier: Setzplätze 1…P,
 * Verbindungslinien, Kopf, Sieger-Zeile). Reine Datenaufbereitung – die Darstellung macht
 * `Turnierbaum.svelte`. Gilt für die Hauptrunde; Trost-/Verliererbaum und Endspiele des Doppel-K.-o.
 * bleiben in der Kästchen-Ansicht (`KoBaum.svelte`), weil sie kein sauber halbierender Baum sind.
 */

export interface BaumSeite {
  /** Platz in der Auslosung (1…P), nur in der ersten Runde */
  nr: number | null;
  /** Gesetzt (Platz 1 und P bei eingeschalteter Setzung) – wird rot hervorgehoben */
  gesetzt: boolean;
  /** Name; leer = steht noch nicht fest */
  text: string;
  frei: boolean;
  sieger: boolean;
  /** Gewonnene Sätze („3“), leer ohne Ergebnis */
  satz: string;
}

export interface BaumSpiel {
  spiel: Spiel | null;
  a: BaumSeite;
  b: BaumSeite;
}

export interface BaumRunde {
  name: string;
  spiele: BaumSpiel[];
}

export interface BaumModell {
  /** Plätze im Baum (Zweierpotenz) */
  plaetze: number;
  runden: BaumRunde[];
  /** Name des Siegers, sobald das Endspiel entschieden ist; sonst leer */
  sieger: string;
  platz3: BaumSpiel | null;
  /** true = Vorlage vor der Auslosung/vor dem Start (nichts anklickbar) */
  vorlage: boolean;
  /** Optionaler Seitentitel beim mehrseitigen Druck großer Bäume */
  druckTeil?: string;
}

const leereSeite = (nr: number | null, gesetzt: boolean): BaumSeite => ({ nr, gesetzt, text: '', frei: false, sieger: false, satz: '' });

/** Plätze 1 und P sind die Gesetzten 1 und 2 (siehe setzplaetze in auslosung.ts) */
function gesetztAn(nr: number, P: number, mitSetzung: boolean): boolean {
  return mitSetzung && P >= 4 && (nr === 1 || nr === P);
}

function seiteVon(z: TurnierZustand, k: KonkurrenzZustand, s: Spiel, seite: 'a' | 'b', P: number): BaumSeite {
  const frei = seite === 'a' ? s.aFrei : s.bFrei;
  const id = seite === 'a' ? s.a : s.b;
  const nr = s.runde === 1 ? 2 * s.index + (seite === 'a' ? 1 : 2) : null;
  return {
    nr,
    gesetzt: nr !== null && gesetztAn(nr, P, k.einst.setzung !== 'keine'),
    text: frei ? '' : id ? name(z, id, k) : '',
    frei,
    sieger: s.gewinner === seite,
    satz: s.ergebnis ? String(seite === 'a' ? s.ergebnis.satzA : s.ergebnis.satzB) : '',
  };
}

/** Baum der laufenden Hauptrunde aus den Spielen; null, wenn es (noch) keinen K.-o.-Teil gibt */
export function baumModell(z: TurnierZustand, k: KonkurrenzZustand): BaumModell | null {
  const R = runden(k);
  if (!k.auslosungKo || R < 1) return null;
  const P = k.auslosungKo.plaetze.length;
  const liste = Array.from({ length: R }, (_, r) =>
    k.reihenfolge
      .map((id) => k.spiele[id]!)
      .filter((s) => s.phase === 'ko' && s.baum === 'haupt' && s.runde === r + 1 && !s.platz3 && !s.platzAb)
      .sort((x, y) => x.index - y.index),
  );
  if (!liste[0]?.length) return null;
  const endspiel = liste[R - 1]?.[0];
  return {
    plaetze: P,
    runden: liste.map((spiele, r) => ({ name: rundenName(r + 1, R), spiele: spiele.map((s) => ({ spiel: s, a: seiteVon(z, k, s, 'a', P), b: seiteVon(z, k, s, 'b', P) })) })),
    sieger: endspiel?.status === 'gespielt' && endspiel.gewinner ? name(z, endspiel.gewinner === 'a' ? endspiel.a : endspiel.b, k) : '',
    platz3: k.spiele[PLATZ3_ID] ? { spiel: k.spiele[PLATZ3_ID]!, a: seiteVon(z, k, k.spiele[PLATZ3_ID]!, 'a', P), b: seiteVon(z, k, k.spiele[PLATZ3_ID]!, 'b', P) } : null,
    vorlage: false,
  };
}

/**
 * Druckseiten für große Bäume: zunächst Viertel/Hälften der ersten Runde samt zugehöriger Folgerunden,
 * danach eine eigene Endrundenseite. Kleine Bäume bleiben unverändert auf einer Seite.
 */
export function baumDruckModelle(
  m: BaumModell | null,
  teilText: (teil: number, gesamt: number) => string,
  endeText: string,
): BaumModell[] {
  if (!m) return [];
  const n = m.runden[0]?.spiele.length ?? 0;
  const teile = n > 32 ? 4 : n > 16 ? 2 : 1;
  if (teile === 1) return [m];
  const aus: BaumModell[] = [];
  for (let p = 0; p < teile; p++) {
    const runden: BaumRunde[] = [];
    for (const r of m.runden) {
      if (r.spiele.length < teile) break;
      const je = r.spiele.length / teile;
      runden.push({ ...r, spiele: r.spiele.slice(p * je, (p + 1) * je) });
    }
    aus.push({ ...m, runden, sieger: '', platz3: null, druckTeil: teilText(p + 1, teile) });
  }
  aus.push({
    ...m,
    runden: m.runden.filter((r) => r.spiele.length < teile),
    druckTeil: endeText,
  });
  return aus;
}

/**
 * Leere (oder mit dem Stand der Qualifizierten gefüllte) Vorlage für P Plätze – vor der Auslosung bzw.
 * vor dem Start der Endrunde. `belegung[i]` ist der Text für Platz i+1 (leer = offen).
 */
export function baumVorlage(P: number, belegung: string[] = [], mitSetzung = true): BaumModell | null {
  if (P < 2 || (P & (P - 1)) !== 0) return null;
  const R = koRunden(P);
  const seite = (nr: number): BaumSeite => ({ ...leereSeite(nr, gesetztAn(nr, P, mitSetzung)), text: belegung[nr - 1] ?? '' });
  const rs: BaumRunde[] = [];
  for (let r = 1; r <= R; r++) {
    const n = P / 2 ** r;
    rs.push({
      name: rundenName(r, R),
      spiele: Array.from({ length: n }, (_, i) => ({ spiel: null, a: r === 1 ? seite(2 * i + 1) : leereSeite(null, false), b: r === 1 ? seite(2 * i + 2) : leereSeite(null, false) })),
    });
  }
  return { plaetze: P, runden: rs, sieger: '', platz3: null, vorlage: true };
}
