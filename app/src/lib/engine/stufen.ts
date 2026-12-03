import { SKALA_IDS, SKALA_MAX, SKALA_MIN, SKALA_NAME_MAX, type SkalaStufe } from '@shared/protokoll';

/**
 * Gemeinsame Wertungsskala (ab 0.15): Vereinsspieler nutzen ihren Q-TTR-Wert, Hobbyspieler ohne TTR
 * bekommen über eine Einstufung mit 4 Fragen einen geschätzten Startwert. Beide Werte stehen im Feld
 * `ttr`; `ttrGeschaetzt` unterscheidet sie. Klassen haben nur eine Obergrenze (DTTB-Praxis):
 * Wer darunter liegt, darf auch in höheren Klassen starten.
 */

export interface Stufe {
  id: string;
  name: string;
  /** Obergrenze (einschließlich); null = offen */
  bis: number | null;
  hobby: boolean;
  /** Hobby-Stufen: Startwert aus der Einstufung und Punktebereich der 4 Fragen */
  start?: number;
  punkte?: [number, number];
}

/** Standard der App (0.15); ab 0.23 kann die Sparte Namen, Obergrenzen und Startwerte anpassen (skalaSetzen) */
export const STUFEN: readonly Stufe[] = [
  { id: 'H1', name: 'H1 Einsteiger', bis: 950, hobby: true, start: 900, punkte: [0, 2] },
  { id: 'H2', name: 'H2 Geübt', bis: 1100, hobby: true, start: 1025, punkte: [3, 5] },
  { id: 'H3', name: 'H3 Ambitioniert', bis: 1250, hobby: true, start: 1175, punkte: [6, 9] },
  { id: 'H4', name: 'H4 Hobby-Profi', bis: 1450, hobby: true, start: 1350, punkte: [10, 12] },
  { id: 'E', name: 'E-Klasse', bis: 1250, hobby: false },
  { id: 'D', name: 'D-Klasse', bis: 1450, hobby: false },
  { id: 'C', name: 'C-Klasse', bis: 1650, hobby: false },
  { id: 'B', name: 'B-Klasse', bis: 1850, hobby: false },
  { id: 'A', name: 'A-Klasse', bis: null, hobby: false },
];
/**
 * Aktive Skala dieses Geräts: Standard oder die der Sparte (Konto-Einstellungen bzw. Online-Anmeldung). Wirkt nur auf
 * Vorschläge, Einstufung und Anzeige – die Turnierlogik rechnet mit den Zahlen in den Konkurrenzen, nicht hiermit.
 */
let aktiv: readonly Stufe[] = STUFEN;
export function aktiveStufen(): readonly Stufe[] {
  return aktiv;
}
function stufenFuer(skala: readonly SkalaStufe[] | null): readonly Stufe[] {
  const g = skala ? skalaPruefen(skala) : null;
  return g && g.ok ? STUFEN.map((st, i) => ({ ...st, name: g.skala[i]!.name, bis: g.skala[i]!.bis, ...(st.hobby ? { start: g.skala[i]!.start } : {}) })) : STUFEN;
}
/** Skala übernehmen (null oder ungültig = Standard); gibt zurück, ob eine eigene Skala gilt */
export function skalaSetzen(skala: readonly SkalaStufe[] | null | undefined): boolean {
  aktiv = stufenFuer(skala ?? null);
  return aktiv !== STUFEN;
}
/** Standard als Skala (für Formulare und „Standard wiederherstellen“) */
export function standardSkala(): SkalaStufe[] {
  return STUFEN.map((s) => ({ id: s.id as SkalaStufe['id'], name: s.name, bis: s.bis, ...(s.hobby ? { start: s.start! } : {}) }));
}
export function aktiveSkala(): SkalaStufe[] {
  return aktiv.map((s) => ({ id: s.id as SkalaStufe['id'], name: s.name, bis: s.bis, ...(s.hobby ? { start: s.start! } : {}) }));
}
export function istStandardSkala(skala: readonly SkalaStufe[]): boolean {
  return JSON.stringify(skala) === JSON.stringify(standardSkala());
}

/**
 * Skala prüfen (gleiche Regeln wie PHP Api::skalaLesen und Kern Zentrale.skalaLesen): genau H1–H4, E, D, C, B, A in
 * dieser Reihenfolge; Namen 1–40 Zeichen; Obergrenzen ganze Zahlen 800–3000, innerhalb der Hobby-Stufen und der
 * Klassen E–B aufsteigend, A ohne; Startwert der Hobby-Stufen über der Obergrenze der vorigen Stufe und höchstens
 * die eigene Obergrenze.
 */
export function skalaPruefen(roh: unknown): { ok: true; skala: SkalaStufe[] } | { ok: false; fehler: string } {
  if (!Array.isArray(roh) || roh.length !== SKALA_IDS.length) return { ok: false, fehler: 'Die Skala braucht genau die Stufen H1–H4 und E–A.' };
  const aus: SkalaStufe[] = [];
  const ganz = (x: unknown) => typeof x === 'number' && Number.isInteger(x) && x >= SKALA_MIN && x <= SKALA_MAX;
  for (let i = 0; i < SKALA_IDS.length; i++) {
    const x = roh[i] as Record<string, unknown> | null;
    const id = SKALA_IDS[i]!;
    if (!x || typeof x !== 'object' || x.id !== id) return { ok: false, fehler: 'Die Skala braucht genau die Stufen H1–H4 und E–A.' };
    const name = typeof x.name === 'string' ? x.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
    // Länge in Zeichen (Codepoints) wie PHP mb_strlen und Java codePointCount
    if (!name || [...name].length > SKALA_NAME_MAX) return { ok: false, fehler: `${id}: Bitte einen Namen mit höchstens ${SKALA_NAME_MAX} Zeichen.` };
    const hobby = i < 4;
    if (id === 'A') {
      if (x.bis !== null && x.bis !== undefined) return { ok: false, fehler: 'A: Die oberste Klasse hat keine Obergrenze.' };
      aus.push({ id, name, bis: null });
      continue;
    }
    if (!ganz(x.bis)) return { ok: false, fehler: `${id}: Obergrenze muss eine ganze Zahl von ${SKALA_MIN} bis ${SKALA_MAX} sein.` };
    const bis = x.bis as number;
    const vorher = i === 0 || i === 4 ? null : aus[i - 1]!.bis;
    if (vorher !== null && bis <= vorher) return { ok: false, fehler: `${id}: Obergrenze muss über der von ${SKALA_IDS[i - 1]} (${vorher}) liegen.` };
    if (hobby) {
      if (!ganz(x.start)) return { ok: false, fehler: `${id}: Startwert muss eine ganze Zahl von ${SKALA_MIN} bis ${SKALA_MAX} sein.` };
      const start = x.start as number;
      if (start > bis) return { ok: false, fehler: `${id}: Startwert darf nicht über der Obergrenze (${bis}) liegen.` };
      if (vorher !== null && start <= vorher) return { ok: false, fehler: `${id}: Startwert muss über der Obergrenze von ${SKALA_IDS[i - 1]} (${vorher}) liegen.` };
      aus.push({ id, name, bis, start });
    } else aus.push({ id, name, bis });
  }
  return { ok: true, skala: aus };
}

const stufe = (id: string) => aktiv.find((s) => s.id === id)!;

/** Wertebereich der geschätzten Werte (Hobbyspieler) */
export const WERTUNG_MIN = 800;
export const WERTUNG_MAX = 3000;

/* ---------- Einstufung mit 4 Fragen (je 0–3 Punkte) ---------- */

export const EINSTUFUNG_FRAGEN = 4;
export const EINSTUFUNG_MAX = 12;

/** Hobby-Stufe zur Punktsumme der Einstufung (0–12) */
export function stufeAusPunkten(summe: number, stufen: readonly Stufe[] = aktiv): Stufe {
  const s = Math.max(0, Math.min(EINSTUFUNG_MAX, Math.round(summe)));
  return stufen.find((x) => x.hobby && s >= x.punkte![0] && s <= x.punkte![1])!;
}

/** Startwert zur Einstufung; `antworten` je Frage 0–3 */
export function einstufen(antworten: readonly number[], skala?: readonly SkalaStufe[] | null): { stufe: Stufe; wert: number } {
  const summe = antworten.reduce((a, b) => a + Math.max(0, Math.min(3, Math.round(b))), 0);
  const st = stufeAusPunkten(summe, skala === undefined ? aktiv : stufenFuer(skala));
  return { stufe: st, wert: st.start! };
}

/** Hobby-Stufe eines (geschätzten) Werts: die niedrigste, deren Obergrenze er nicht übersteigt; null = über H4 */
export function hobbyStufe(wert: number): Stufe | null {
  return aktiv.find((s) => s.hobby && wert <= s.bis!) ?? null;
}
/** Vereins-Klasse eines Werts (E–A) */
export function vereinsKlasse(wert: number): Stufe {
  return aktiv.find((s) => !s.hobby && (s.bis === null || wert <= s.bis))!;
}

/* ---------- Vorlagen für TTR-Bereiche (Leistungsklassen) ---------- */

export type KlassenVorlage = 'dttb' | 'hobby' | 'gemischt';
export const KLASSEN_VORLAGEN: readonly KlassenVorlage[] = ['gemischt', 'dttb', 'hobby'];
/** Abzug für Damen-Konkurrenzen auf die Obergrenzen der Klassen A–D */
export const DAMEN_ABZUEGE = [0, 150, 200] as const;

interface Bereich {
  name: string;
  bis: number | null;
  /** Obergrenze einer Vereinsklasse D, C oder B (für den Damen-Abzug) */
  verein: boolean;
}

function bereiche(v: KlassenVorlage): Bereich[] {
  const b = (id: string, name = stufe(id).name, verein = !stufe(id).hobby): Bereich => ({ name, bis: stufe(id).bis, verein });
  if (v === 'dttb') return ['E', 'D', 'C', 'B', 'A'].map((id) => b(id, undefined, id !== 'E'));
  if (v === 'hobby') return [...['H1', 'H2', 'H3', 'H4'].map((id) => b(id)), { name: 'Vereinsniveau', bis: null, verein: false }];
  // „Hobby + Verein“: H3 entspricht E, H4 entspricht D (Obergrenzen der Hobby-Stufen gelten)
  // Mit Standardnamen kurz „H3 / E-Klasse“, mit eigenen Namen die eigenen
  const kurz = (id: string) => (stufe(id).name === STUFEN.find((x) => x.id === id)!.name ? id : stufe(id).name);
  return [b('H1'), b('H2'), b('H3', `${kurz('H3')} / ${stufe('E').name}`, false), b('H4', `${kurz('H4')} / ${stufe('D').name}`, true), b('C'), b('B'), b('A')];
}

/**
 * TTR-Grenzen und Namen der Bereiche einer Vorlage. Grenzen wie in `ttrGrenzen` (Beginn des nächsten
 * Bereichs, also Obergrenze + 1). Der Damen-Abzug senkt die Obergrenzen der Klassen D, C und B;
 * fällt dabei eine Klasse mit der darunterliegenden zusammen, entfällt sie.
 */
export function vorlageGrenzen(v: KlassenVorlage, damenAbzug = 0): { grenzen: number[]; namen: string[] } {
  const liste = bereiche(v).map((x) => ({ ...x, bis: x.bis !== null && x.verein ? x.bis - damenAbzug : x.bis }));
  const grenzen: number[] = [];
  const namen: string[] = [];
  let letzte = -Infinity;
  for (const x of liste) {
    if (x.bis !== null && x.bis <= letzte) continue;
    namen.push(x.name);
    if (x.bis !== null) {
      grenzen.push(x.bis + 1);
      letzte = x.bis;
    }
  }
  return { grenzen, namen };
}

/** Passen Grenzen genau zu einer Vorlage (mit einem der Damen-Abzüge)? Dann deren Namen, sonst null. */
export function vorlageErkennen(grenzen: readonly number[]): { vorlage: KlassenVorlage; damenAbzug: number; namen: string[] } | null {
  const g = [...grenzen].sort((a, b) => a - b).join(',');
  for (const v of KLASSEN_VORLAGEN)
    for (const abzug of DAMEN_ABZUEGE) {
      const x = vorlageGrenzen(v, abzug);
      if (x.grenzen.join(',') === g) return { vorlage: v, damenAbzug: abzug, namen: x.namen };
    }
  return null;
}
