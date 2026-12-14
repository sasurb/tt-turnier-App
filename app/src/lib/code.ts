import { KENNUNG_MUSTER, LOKALE_KENNUNG_MUSTER, TURNIER_KENNUNG_MUSTER } from '@shared/protokoll';

/**
 * Persönliche Kennungen (Leitung, Helfer, Spieler): sechs Ziffern.
 * Gleiche Regel wie auf dem Server: nicht alle gleich, keine Wiederholblöcke oder Ziffernfolgen.
 */
export function codeGueltig(code: string): boolean {
  if (!KENNUNG_MUSTER.test(code)) return false;
  if (new Set(code).size === 1) return false;
  if (code.slice(0, 2) === code.slice(2, 4) && code.slice(0, 2) === code.slice(4, 6)) return false;
  if (code.slice(0, 3) === code.slice(3, 6)) return false;
  let auf = true;
  let ab = true;
  for (let i = 1; i < code.length; i++) {
    const vor = Number(code[i - 1]);
    const jetzt = Number(code[i]);
    auf &&= jetzt === (vor + 1) % 10;
    ab &&= jetzt === (vor + 9) % 10;
  }
  return !auf && !ab;
}

/**
 * Zum Vorlesen und Abschreiben: 8 Zeichen als zwei Viererblöcke („4839 2017“, „K7QM 3XRP“).
 * Wunschkennungen mit anderer Länge oder mit Bindestrich bleiben, wie sie sind.
 */
export function codeAnzeige(code: string): string {
  return code.length === 8 && /^[0-9A-Z]+$/.test(code) ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
}

/** Lesbare persönliche Kennung für Aushänge, Druck und Anzeige. */
export function pinAnzeige(pin: string): string {
  return KENNUNG_MUSTER.test(pin) ? pin.slice(0, 3) + ' ' + pin.slice(3) : pin;
}

/** Persönliche Kennung: nur Ziffern und Trennzeichen, höchstens sechs Ziffern. */
export function codeEingabe(text: string): string {
  const ziffern = text.trim().replace(/[\s-]/g, '');
  // Alte Achtsteller nicht als möglicherweise fremde sechsstellige Kennung übernehmen.
  return /^[0-9]{0,6}$/.test(ziffern) ? ziffern : '';
}

/** Turnierkennung normalisieren: Server-Kennungen ohne Groß/klein (Großbuchstaben); lokale bleiben, wie sie sind */
export function turnierIdNorm(id: string): string {
  const t = id.trim();
  return LOKALE_KENNUNG_MUSTER.test(t) ? t : t.replace(/\s+/g, '').toUpperCase();
}

/** Eingabe einer Turnierkennung säubern: Großbuchstaben, Ziffern, Bindestrich (Leerzeichen raus), höchstens 12 */
export function turnierKennungEingabe(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
}

/** Wunschkennung gültig? (4–12 Zeichen A–Z, 0–9, Bindestrich, nicht am Rand, kein doppelter Bindestrich) */
export function wunschKennungGueltig(text: string): boolean {
  const t = text.replace(/\s+/g, '').toUpperCase();
  return TURNIER_KENNUNG_MUSTER.test(t) && !t.includes('--');
}

/** Turnierkennung aus freier Eingabe (Kennung mit/ohne Leerzeichen, Link …/#/t/<id> oder …/#/c/<id>/<code>) */
export function turnierKennungLesen(text: string): { turnier: string; code: string | null } | null {
  const t = text.trim();
  const mitCode = t.match(/#\/c\/([0-9A-Za-z-]{4,16})\/([0-9]{6})\/?$/);
  if (mitCode) return { turnier: turnierIdNorm(mitCode[1]!), code: mitCode[2]! };
  const ausLink = t.match(/#\/t\/([0-9A-Za-z-]{4,16})/);
  if (ausLink) return { turnier: turnierIdNorm(ausLink[1]!), code: null };
  const roh = t.replace(/\s/g, '');
  if (LOKALE_KENNUNG_MUSTER.test(roh)) return null;
  const id = roh.toUpperCase();
  if (TURNIER_KENNUNG_MUSTER.test(id)) return { turnier: id, code: null };
  return null;
}
