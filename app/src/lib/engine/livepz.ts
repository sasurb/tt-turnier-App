/**
 * Prüfung der Spielstärke-Werte vor Turnierbeginn (ab 0.22, ab 0.38 nur noch Handeingabe).
 *
 * Die App liest aus rechtlichen Gründen keine Daten aus fremden Portalen aus. Die Turnierleitung trägt den
 * geprüften Wert je Person von Hand ein; die App vermerkt Quelle, Stand und Prüftag.
 */
export const TTLIVE_BASIS = 'https://ttvsh.tischtennislive.de';
/** Seite „LivePZ – Ranglisten“ (ohne Filter) */
export const LIVEPZ_SEITE = `${TTLIVE_BASIS}/default.aspx?L1=Ergebnisse&L2=LivePZ`;
/** Ziel des Filterformulars der Seite */
export const LIVEPZ_FILTER = `${TTLIVE_BASIS}/default.aspx?L1=Ergebnisse&L2=LivePZ&Action=Filter`;

export type WertungsQuelle = 'livepz' | 'qttr' | 'eigen';

/** Turnier-Einstellung „Wertung für Klassen und Setzung“ (turnier.daten wertung) */
export interface WertungsEinstellung {
  quelle: WertungsQuelle;
  /** 'aktuell' oder Stichtag JJJJMMTT */
  stand: string;
}

export const STANDARD_WERTUNG: WertungsEinstellung = { quelle: 'livepz', stand: 'aktuell' };

/** Vermerk am Spieler (SpielerDaten.abgleich): geprüfter Wert mit Quelle und Stand */
export interface WertungsAbgleich {
  quelle: 'livepz' | 'qttr';
  stand: string;
  /** Tag der Prüfung JJJJ-MM-TT */
  am: string;
  /** Übernommener Wert (zur Erkennung späterer Änderungen von Hand) */
  wert: number | null;
}

const STAND_MUSTER = /^(aktuell|\d{8})$/;
const TAG_MUSTER = /^\d{4}-\d{2}-\d{2}$/;

export function wertungLesen(d: unknown, alt: WertungsEinstellung): WertungsEinstellung {
  if (d === null) return { ...STANDARD_WERTUNG };
  if (!d || typeof d !== 'object') return alt;
  const x = d as Record<string, unknown>;
  const quelle = x.quelle === 'livepz' || x.quelle === 'qttr' || x.quelle === 'eigen' ? x.quelle : alt.quelle;
  const stand = typeof x.stand === 'string' && STAND_MUSTER.test(x.stand) ? x.stand : alt.stand;
  return { quelle, stand };
}

/** Vermerk aus einem Eintrag lesen (undefined = Feld fehlt bzw. ungültig, null = Vermerk entfernen) */
export function abgleichLesen(d: unknown): WertungsAbgleich | null | undefined {
  if (d === null) return null;
  if (!d || typeof d !== 'object') return undefined;
  const x = d as Record<string, unknown>;
  if (x.quelle !== 'livepz' && x.quelle !== 'qttr') return undefined;
  if (typeof x.stand !== 'string' || !STAND_MUSTER.test(x.stand)) return undefined;
  if (typeof x.am !== 'string' || !TAG_MUSTER.test(x.am)) return undefined;
  const wert = x.wert === null ? null : typeof x.wert === 'number' && Number.isInteger(x.wert) && x.wert >= 0 && x.wert <= 4000 ? x.wert : undefined;
  if (wert === undefined) return undefined;
  return { quelle: x.quelle, stand: x.stand, am: x.am, wert };
}

/** Stichtage der LivePZ/Q-TTR: 11.02., 11.05., 11.08., 11.12. */
const STICHTAGE = [
  [2, 11],
  [5, 11],
  [8, 11],
  [12, 11],
] as const;

/** Die letzten Stichtage bis heute (neuester zuerst) als JJJJMMTT */
export function stichtage(heute: Date = new Date(), anzahl = 4): string[] {
  const aus: string[] = [];
  const tag = heute.getFullYear() * 10000 + (heute.getMonth() + 1) * 100 + heute.getDate();
  for (let j = heute.getFullYear(); aus.length < anzahl && j > heute.getFullYear() - 3; j--) {
    for (let i = STICHTAGE.length - 1; i >= 0 && aus.length < anzahl; i--) {
      const [m, t] = STICHTAGE[i]!;
      const s = j * 10000 + m * 100 + t;
      if (s <= tag) aus.push(String(s));
    }
  }
  return aus;
}

export function standText(stand: string): string {
  return /^\d{8}$/.test(stand) ? `${stand.slice(6, 8)}.${stand.slice(4, 6)}.${stand.slice(0, 4)}` : 'aktuell';
}

/** Felder für das Filterformular „Vereins-Rangliste“ (wie auf der Seite; alle Geschlechter und Altersklassen) */
export function livePzFormular(vereinNr: number, stand: string): { action: string; felder: Record<string, string> } {
  return {
    action: LIVEPZ_FILTER,
    felder: { Typ: '1', Verein: String(vereinNr), Geschlecht: '0', Alter: '0', Datum: /^\d{8}$/.test(stand) ? stand : '0', SpielBer: '1' },
  };
}

/** Fester Link zum LivePZ-Verlauf einer Person */
export function livePzSpielerLink(nr: number): string | null {
  if (!Number.isInteger(nr) || nr <= 0 || nr >= 1e9) return null;
  return `${TTLIVE_BASIS}/default.aspx?L1=Public&L2=Kontakt&L2P=${nr}&Page1=Bilanz&SA=96&Page=EntwicklungTTR`;
}

/** Spieler-Nummer aus einer Eingabe: reine Zahl oder ein von Hand eingefügter Spielerlink (L2P=…) */
export function spielerNrLesen(text: string): number | null {
  const t = text.trim();
  if (/^\d{1,9}$/.test(t)) return Number(t) > 0 ? Number(t) : null;
  const m = /[?&]L2P=(\d{1,9})(?!\d)/i.exec(t);
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

/** Vereinsnummer auf TischtennisLive (von der Turnierleitung eingetragen) */
export function vereinsNrLesen(text: string): number | null {
  const t = text.trim();
  return /^\d{1,6}$/.test(t) && Number(t) > 0 ? Number(t) : null;
}

/** Ist der Vermerk für die aktuelle Turnier-Einstellung gültig (Quelle, Stand, Wert unverändert)? */
export function geprueft(s: { ttr?: number | null; abgleich?: WertungsAbgleich | null }, w: WertungsEinstellung): boolean {
  const a = s.abgleich;
  if (!a || w.quelle === 'eigen' || a.quelle !== w.quelle) return false;
  if (w.stand !== 'aktuell' && a.stand !== w.stand) return false;
  return (a.wert ?? null) === (s.ttr ?? null);
}

/** Muss diese Person abgeglichen werden? Begleitpersonen und Hobbyspieler mit geschätztem Wert nicht. */
export function abzugleichen(s: { begleitung?: boolean; ttrGeschaetzt?: boolean }): boolean {
  return !s.begleitung && !s.ttrGeschaetzt;
}

/** Vermerk für einen von Hand eingetragenen, geprüften Wert */
export function abgleichVermerk(w: WertungsEinstellung, heute: Date, wert: number | null): WertungsAbgleich {
  return { quelle: w.quelle === 'qttr' ? 'qttr' : 'livepz', stand: w.stand, am: tagText(heute), wert };
}

/** Von Hand eingetippter Wert (0–4000); undefined = leer oder ungültig */
export function wertLesen(text: string): number | undefined {
  const t = text.trim();
  if (!/^\d{1,4}$/.test(t)) return undefined;
  const n = Number(t);
  return n <= 4000 ? n : undefined;
}

export function tagText(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
