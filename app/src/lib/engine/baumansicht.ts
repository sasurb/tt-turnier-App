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
  /** Ab 0.36: Überschrift eines Zusatzbaums (z. B. „Plätze 5–8“) */
  titel?: string;
  /** Ab 0.36: Beschriftung der Sieger-Spalte (Standard „Sieger“) bzw. des Nebenspiels (Standard „Spiel um Platz 3“) */
  siegerTitel?: string;
  nebenTitel?: string;
}

const leereSeite = (nr: number | null, gesetzt: boolean): BaumSeite => ({ nr, gesetzt, text: '', frei: false, sieger: false, satz: '' });

/** Plätze 1 und P sind die Gesetzten 1 und 2 (siehe setzplaetze in auslosung.ts) */
function gesetztAn(nr: number, P: number, mitSetzung: boolean): boolean {
  return mitSetzung && P >= 4 && (nr === 1 || nr === P);
}

function seiteVon(z: TurnierZustand, k: KonkurrenzZustand, s: Spiel, seite: 'a' | 'b', P: number, ohneNr = false): BaumSeite {
  const frei = seite === 'a' ? s.aFrei : s.bFrei;
  const id = seite === 'a' ? s.a : s.b;
  const nr = s.runde === 1 && !ohneNr ? 2 * s.index + (seite === 'a' ? 1 : 2) : null;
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

const siegerName = (z: TurnierZustand, k: KonkurrenzZustand, s: Spiel | undefined): string =>
  s?.status === 'gespielt' && s.gewinner ? name(z, s.gewinner === 'a' ? s.a : s.b, k) : '';

/**
 * Ab 0.36: Zusatzbäume der Platzierungsspiele (Plätze 5–8 usw. bei Gruppen + K.-o.). Aufbau wie der
 * Hauptbaum mit Spiel um Platz 3: Kreuzspiele → „Spiel um Platz X“ (Sieger = Platz X), daneben
 * „Spiel um Platz X+2“ der Verlierer. Ein direkt ausgespielter Zweierblock ist ein einzelnes Spiel.
 */
export function platzBaumModelle(z: TurnierZustand, k: KonkurrenzZustand): BaumModell[] {
  const bloecke = [...new Set(Object.values(k.spiele).map((s) => s.platzAb).filter((x): x is number => typeof x === 'number'))].sort((a, b) => a - b);
  const bs = (s: Spiel): BaumSpiel => ({ spiel: s, a: seiteVon(z, k, s, 'a', 0, true), b: seiteVon(z, k, s, 'b', 0, true) });
  const aus: BaumModell[] = [];
  for (const ab of bloecke) {
    const s0 = k.spiele[`pl${ab}-0`];
    const s1 = k.spiele[`pl${ab}-1`];
    const s2 = k.spiele[`pl${ab}-2`];
    const s3 = k.spiele[`pl${ab}-3`];
    if (!s2) continue;
    const vier = !!(s0 && s1);
    aus.push({
      plaetze: vier ? 4 : 2,
      runden: vier
        ? [{ name: 'Kreuzspiele', spiele: [bs(s0), bs(s1)] }, { name: `Spiel um Platz ${ab}`, spiele: [bs(s2)] }]
        : [{ name: `Spiel um Platz ${ab}`, spiele: [bs(s2)] }],
      sieger: siegerName(z, k, s2),
      platz3: s3 ? bs(s3) : null,
      vorlage: false,
      titel: vier ? `Plätze ${ab}–${ab + 3}` : `Plätze ${ab}–${ab + 1}`,
      siegerTitel: `Platz ${ab}`,
      nebenTitel: `Spiel um Platz ${ab + 2}`,
    });
  }
  return aus;
}

/* ---------- Ab 0.36: Ablaufbaum für Gruppen + Platzierungsgruppen ---------- */

export interface StufenZeile {
  /** Platz in der Gruppe bzw. Endplatz; null = steht noch nicht fest */
  platz: number | null;
  /** Herkunft, z. B. „A1“ */
  herkunft: string;
  text: string;
}
export interface StufenBlock {
  titel: string;
  zeilen: StufenZeile[];
}
export interface StufenModell {
  vorrunde: StufenBlock[];
  platzierung: StufenBlock[];
  /** true = Platzierungsrunde noch nicht gestartet (Plan aus den Vorrundenplätzen) */
  vorlage: boolean;
}

/**
 * Wer aus welcher Vorrundengruppe in welche Platzierungsgruppe kommt (Bildung wie platzGruppenBilden:
 * je „Aufsteiger“-Ränge aller Gruppen bilden eine Platzierungsgruppe). Namen erscheinen, sobald die
 * Vorrundentabelle fertig ist; vorher nur die Herkunft („A1, B1, …“).
 */
export function stufenModell(z: TurnierZustand, k: KonkurrenzZustand, tabelleVon: (nr: number) => { fertig: boolean; zeilen: { id: string; platz: number; zurueckgezogen?: boolean }[] }, gruppenBuchstabe: (nr: number) => string): StufenModell | null {
  if (k.einst.modus !== 'gruppen_platz') return null;
  const vor = k.gruppen.filter((g) => typeof g.platzAb !== 'number');
  if (!vor.length) return null;
  const herkunft = new Map<string, string>();
  const vorrunde: StufenBlock[] = vor.map((g) => {
    const t = tabelleVon(g.nr);
    const zeilen = t.zeilen.filter((r) => !r.zurueckgezogen);
    zeilen.forEach((r, i) => herkunft.set(r.id, `${gruppenBuchstabe(g.nr)}${i + 1}`));
    return { titel: `Gruppe ${gruppenBuchstabe(g.nr)}`, zeilen: zeilen.map((r, i) => ({ platz: t.fertig ? i + 1 : null, herkunft: `${gruppenBuchstabe(g.nr)}${i + 1}`, text: name(z, r.id, k) })) };
  });
  const platzGruppen = k.gruppen.filter((g) => typeof g.platzAb === 'number');
  if (platzGruppen.length) {
    return {
      vorrunde,
      platzierung: platzGruppen.map((g) => {
        const t = tabelleVon(g.nr);
        const bis = g.platzAb! + g.mitglieder.length - 1;
        const zeilen = t.zeilen.filter((r) => !r.zurueckgezogen);
        return {
          titel: bis > g.platzAb! ? `Plätze ${g.platzAb}–${bis}` : `Platz ${g.platzAb}`,
          zeilen: zeilen.map((r) => ({ platz: t.fertig ? g.platzAb! + r.platz - 1 : null, herkunft: herkunft.get(r.id) ?? '', text: name(z, r.id, k) })),
        };
      }),
      vorlage: false,
    };
  }
  const je = Math.max(1, k.einst.aufsteiger);
  const reihen = vor.map((g) => {
    const t = tabelleVon(g.nr);
    const n = t.zeilen.filter((r) => !r.zurueckgezogen).length || g.mitglieder.length;
    return Array.from({ length: n }, (_, i) => ({ herkunft: `${gruppenBuchstabe(g.nr)}${i + 1}`, text: t.fertig ? name(z, t.zeilen.filter((r) => !r.zurueckgezogen)[i]!.id, k) : '' }));
  });
  const tiefe = Math.max(0, ...reihen.map((r) => r.length));
  const platzierung: StufenBlock[] = [];
  let platz = 1;
  for (let ab = 0; ab < tiefe; ab += je) {
    const zeilen: StufenZeile[] = [];
    for (let p = ab; p < ab + je; p++) for (const r of reihen) if (r[p]) zeilen.push({ platz: null, ...r[p]! });
    if (!zeilen.length) continue;
    const bis = platz + zeilen.length - 1;
    platzierung.push({ titel: bis > platz ? `Plätze ${platz}–${bis}` : `Platz ${platz}`, zeilen });
    platz = bis + 1;
  }
  return { vorrunde, platzierung, vorlage: true };
}
