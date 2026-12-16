/**
 * Vereinsnamen aus Schleswig-Holstein (TTVSH) als Vorschläge beim Eintippen des Vereins.
 * Nur Vereinsnamen, keine Personendaten. Die Liste liegt in app/src/lib/daten/ttvsh-vereine.json und
 * wird bei Bedarf von Hand gepflegt.
 */
import DATEI from '../daten/ttvsh-vereine.json';

export const TTVSH_VEREINE: readonly string[] = (DATEI as { vereine: string[] }).vereine;

/** Für Vergleiche: klein, ohne Umlaute/Akzente/Satzzeichen, „e.V.“ entfernt */
export function vereinNormal(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\be\.?\s?v\.?(?=\s|$)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
