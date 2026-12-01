import { gptLocalStorage } from './gptSpeicher';
/** Seitenleiste der Turnieransicht am PC (ab 0.20): Wahl je Gerät */
export type LeisteWahl = 'auto' | 'breit' | 'schmal';
const SCHLUESSEL = 'tt-leiste';

export function leisteLesen(): LeisteWahl {
  try {
    const w = gptLocalStorage.getItem(SCHLUESSEL);
    return w === 'breit' || w === 'schmal' ? w : 'auto';
  } catch {
    return 'auto';
  }
}

export function leisteSchreiben(w: LeisteWahl): void {
  try {
    if (w === 'auto') gptLocalStorage.removeItem(SCHLUESSEL);
    else gptLocalStorage.setItem(SCHLUESSEL, w);
  } catch {
    /* privates Fenster: Wahl gilt nur bis zum Neuladen */
  }
}
