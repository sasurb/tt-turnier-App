import { gptLocalStorage } from './gptSpeicher';
/** Druckvorlagen und ihre Einstellungen – je Gerät und Turnier (Logo bleibt nur auf diesem Gerät) */
export const DRUCK_ARTEN = ['spielzettel', 'gruppenzettel', 'gruppen', 'baum', 'ergebnisse', 'teilnehmer', 'aushang', 'urkunden'] as const;
export type DruckArt = (typeof DRUCK_ARTEN)[number];

export const URKUNDENVORLAGEN = {
  klassisch: 'Klassischer Vereinsrahmen',
  schlaeger: 'Schläger und Ball',
  tisch: 'Tisch in Draufsicht',
  ballwechsel: 'Ballwechsel',
  podium: 'Siegerpodest',
} as const;
export type UrkundenVorlage = keyof typeof URKUNDENVORLAGEN;

export interface DruckEinstellungen {
  /** '' = alle Konkurrenzen */
  konkurrenz: string;
  zettel: 'aufgerufen' | 'naechste' | 'offen';
  zettelAnzahl: number;
  sortierung: 'name' | 'verein';
  urkundePlaetze: number;
  urkundeVorlage: UrkundenVorlage;
  urkundeTrost: boolean;
  unterschrift: string;
  /** Logo als data:-URL (höchstens 400 kB), nur auf diesem Gerät gespeichert */
  logo: string;
  /** Ab 0.37: Gruppenspielzettel – nur Gruppen mit offenen Spielen oder alle */
  gruppenAuswahl?: 'offen' | 'alle';
}

export const DRUCK_STANDARD: DruckEinstellungen = {
  konkurrenz: '',
  zettel: 'aufgerufen',
  zettelAnzahl: 12,
  sortierung: 'name',
  urkundePlaetze: 3,
  urkundeVorlage: 'klassisch',
  urkundeTrost: false,
  unterschrift: '',
  logo: '',
};

export function druckEinstellungen(turnier: string): DruckEinstellungen {
  try {
    const t = gptLocalStorage.getItem(`tt-druck-${turnier}`);
    const e = t ? { ...DRUCK_STANDARD, ...(JSON.parse(t) as Partial<DruckEinstellungen>) } : { ...DRUCK_STANDARD };
    if (!Object.hasOwn(URKUNDENVORLAGEN, e.urkundeVorlage)) e.urkundeVorlage = 'klassisch';
    // nur Bilder als data:-URL zulassen
    if (e.logo && !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(e.logo)) e.logo = '';
    return e;
  } catch {
    return { ...DRUCK_STANDARD };
  }
}

export function setzeDruckEinstellungen(turnier: string, e: DruckEinstellungen) {
  try {
    gptLocalStorage.setItem(`tt-druck-${turnier}`, JSON.stringify(e));
  } catch {
    // Speicher voll (großes Logo): ohne Logo speichern
    try {
      gptLocalStorage.setItem(`tt-druck-${turnier}`, JSON.stringify({ ...e, logo: '' }));
    } catch {
      /* privater Modus */
    }
  }
}
