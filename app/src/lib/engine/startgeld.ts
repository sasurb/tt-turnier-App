import { ERMAESSIGUNG_TEXT_MAX, type StartgeldErmaessigung } from '@shared/protokoll';

/**
 * Startgeld mit Ermäßigung nach Jahrgang (ab 08.12.2026), z. B. „5 € Erwachsene / Jugend frei“.
 * Dieselbe Rechnung macht der PHP-Server (Anmeldung::startgeldFuer) für die Summe auf der Anmeldeseite.
 */

export interface MitStartgeld {
  startgeld: number | null;
  ermaessigung?: StartgeldErmaessigung | null;
}

/** Gilt die Ermäßigung für diesen Jahrgang? Ohne bekannten Jahrgang nie (dann volles Startgeld). */
export function ermaessigt(k: MitStartgeld, jahrgang: number | null | undefined): boolean {
  const e = k.ermaessigung;
  return !!k.startgeld && !!e && typeof jahrgang === 'number' && Number.isInteger(jahrgang) && jahrgang >= e.abJahrgang;
}

/** Startgeld in Cent für eine Person mit diesem Jahrgang; 0 = nichts zu zahlen */
export function startgeldFuer(k: MitStartgeld, jahrgang: number | null | undefined): number {
  if (!k.startgeld) return 0;
  return ermaessigt(k, jahrgang) ? Math.min(k.ermaessigung!.betrag, k.startgeld) : k.startgeld;
}

/** Hat irgendeine der Konkurrenzen eine Ermäßigung (dann fragt die Anmeldung freiwillig nach dem Jahrgang)? */
export function mitErmaessigung(liste: readonly MitStartgeld[]): boolean {
  return liste.some((k) => !!k.startgeld && !!k.ermaessigung);
}

const geld = (cent: number) => (cent === 0 ? 'frei' : `${(cent / 100).toLocaleString('de-DE', { minimumFractionDigits: cent % 100 ? 2 : 0, maximumFractionDigits: 2 })} €`);

/**
 * Anzeige, z. B. „5 € · Jugend (Jg. 2008 und jünger) frei“ bzw. „8 €“; leer ohne Startgeld.
 * Volle Beträge ohne Nachkommastellen, sonst mit zwei.
 */
export function startgeldText(k: MitStartgeld): string {
  if (!k.startgeld) return '';
  const e = k.ermaessigung;
  if (!e) return geld(k.startgeld);
  return `${geld(k.startgeld)} · ${e.text || 'ermäßigt'} (Jg. ${e.abJahrgang} und jünger) ${geld(Math.min(e.betrag, k.startgeld))}`;
}

/**
 * Vorschlag „Jahrgang ab“ für die Jugend nach DTTB-WO (Altersklasse U19 in der Saison, die das Turnier enthält; Saison
 * beginnt am 1. Juli): Turnier im Dezember 2026 → Saison 2026/27 → Jahrgang 2008 und jünger.
 */
export function jugendAbJahrgang(datum: string | null | undefined, heute = new Date()): number {
  const d = datum && /^\d{4}-\d{2}-\d{2}$/.test(datum) ? new Date(`${datum}T12:00:00`) : heute;
  const saison = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
  return saison - 18;
}

/** Ermäßigung aus Ereignisdaten bzw. Eingaben lesen; undefined = ungültig (Einstellung bleibt), null = keine */
export function ermaessigungLesen(x: unknown): StartgeldErmaessigung | null | undefined {
  if (x === null) return null;
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const r = x as Record<string, unknown>;
  const betrag = r.betrag;
  const ab = r.abJahrgang;
  if (typeof betrag !== 'number' || !Number.isInteger(betrag) || betrag < 0 || betrag > 100_000) return undefined;
  if (typeof ab !== 'number' || !Number.isInteger(ab) || ab < 1900 || ab > 2100) return undefined;
  const text = typeof r.text === 'string' ? r.text.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, ERMAESSIGUNG_TEXT_MAX) : '';
  return { betrag, abJahrgang: ab, text };
}
