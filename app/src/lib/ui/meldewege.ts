import type { AnmeldungInfo, AnmeldungKonkurrenz } from '@shared/protokoll';

/**
 * Ab 08.12.2026: die drei Meldewege der Anmeldeseite.
 * - allein: Einzelanmeldung (nur sich selbst; im Doppel ohne Partner – die Leitung lost zu)
 * - doppel: man selbst + Partner/in (die bzw. der per Mail bestätigt)
 * - mannschaft: Sammelmeldung durch eine volljährige Mannschaftsführung (Gruppenanmeldung)
 */
export type Meldeweg = 'allein' | 'doppel' | 'mannschaft';

export function formVon(k: AnmeldungKonkurrenz): 'einzel' | 'gruppe' | 'beides' {
  return k.form ?? (k.art === 'einzel' ? 'einzel' : k.art === 'mannschaft' ? 'gruppe' : 'beides');
}

/** Für welche Wege steht eine Konkurrenz offen? */
export function meldewege(info: Pick<AnmeldungInfo, 'einzel' | 'gruppe' | 'mail'>, k: AnmeldungKonkurrenz): Record<Meldeweg, boolean> {
  const einzelOk = info.einzel !== false;
  const f = formVon(k);
  return {
    allein: einzelOk && (k.art === 'einzel' || f !== 'gruppe'),
    // Ohne Mailversand bestätigt die Partnerin bzw. der Partner nicht selbst – dann läuft das Doppel über die Sammelmeldung
    doppel: (k.art === 'doppel' || k.art === 'mixed') && f !== 'einzel' && (info.mail !== false ? einzelOk : info.gruppe === true),
    mannschaft: info.gruppe === true,
  };
}

/** Konkurrenzen, die auf einem Weg angeboten werden */
export function konkurrenzenFuerWeg(info: Pick<AnmeldungInfo, 'einzel' | 'gruppe' | 'mail' | 'einstellungen'>, weg: Meldeweg): AnmeldungKonkurrenz[] {
  return info.einstellungen.konkurrenzen.filter((k) => meldewege(info, k)[weg]);
}

/** Welche Wege bietet das Turnier überhaupt an (mindestens eine Konkurrenz)? */
export function wegeDesTurniers(info: Pick<AnmeldungInfo, 'einzel' | 'gruppe' | 'mail' | 'einstellungen'>): Record<Meldeweg, boolean> {
  return {
    allein: konkurrenzenFuerWeg(info, 'allein').length > 0,
    doppel: konkurrenzenFuerWeg(info, 'doppel').length > 0,
    mannschaft: info.gruppe === true && info.einstellungen.konkurrenzen.length > 0,
  };
}
