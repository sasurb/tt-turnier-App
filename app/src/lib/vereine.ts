import { gptLocalStorage } from './gptSpeicher';
import { vereinsVorgabeLesen, vorgabeErsetzen, type VereinsVorgabe } from './engine/vereinsvorgabe';
import { ablageLesen, ablageSchreiben } from './einstellungen';
/**
 * Vorschläge für den Vereinsnamen: einmal eingegebene Vereine (auf diesem Gerät gemerkt), die Vereine
 * aus Spielerpool und Turnier und (ab 0.22) alle Vereine des TTVSH (Schleswig-Holstein) in der Schreibweise von
 * TischtennisLive – so passt der Name beim LivePZ-Abgleich. Nur Vereinsnamen, keine Personendaten.
 */
import { istSammelposten, TTVSH } from './engine/vereinsliste';

const SCHLUESSEL = 'tt-vereine';
const MAX = 200;
/** Vorschläge insgesamt (eigene + TTVSH-Liste) */
const MAX_VORSCHLAEGE = 1000;

function gemerkt(): string[] {
  try {
    const v = JSON.parse(gptLocalStorage.getItem(SCHLUESSEL) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** Verein merken (zuletzt benutzte zuerst) */
export function vereinMerken(name: string | null | undefined) {
  const n = (name ?? '').trim().slice(0, 80);
  if (!n) return;
  const liste = [n, ...gemerkt().filter((x) => x.toLowerCase() !== n.toLowerCase())].slice(0, MAX);
  try {
    gptLocalStorage.setItem(SCHLUESSEL, JSON.stringify(liste));
  } catch {
    /* Speicher voll oder gesperrt */
  }
}

/** TTVSH-Vereine (ohne Sammelposten wie „Gastverein“ und Kreisverbände) */
export function ttvshVereinsnamen(): string[] {
  return TTVSH.vereine.filter((v) => !istSammelposten(v)).map((v) => v.name);
}

/**
 * Alle Vorschläge ohne Doppelte (Groß-/Kleinschreibung egal): gemerkte zuerst, dann die aus Pool/Turnier
 * alphabetisch, dann die TTVSH-Vereine (abschaltbar mit mitTtvsh = false)
 */
export function vereinsVorschlaege(weitere: Iterable<string | null | undefined> = [], mitTtvsh = true): string[] {
  const aus: string[] = [];
  const gesehen = new Set<string>();
  const dazu = (v: string | null | undefined) => {
    const n = (v ?? '').trim();
    if (!n || gesehen.has(n.toLowerCase())) return;
    gesehen.add(n.toLowerCase());
    aus.push(n);
  };
  gemerkt().forEach(dazu);
  [...weitere].map((v) => (v ?? '').trim()).filter(Boolean).sort((a, b) => a.localeCompare(b, 'de')).forEach(dazu);
  if (mitTtvsh) ttvshVereinsnamen().forEach(dazu);
  return aus.slice(0, MAX_VORSCHLAEGE);
}

/** Geräteweite Vorgaben, auch für den Spielerpool und neue lokale Turniere. */
export function vereinsVorgaben(): VereinsVorgabe[] {
  const roh = ablageLesen<unknown>('tt.vereinsvorgaben', []);
  return Array.isArray(roh) ? roh.map(vereinsVorgabeLesen).filter((v): v is VereinsVorgabe => v !== null) : [];
}
export function vereinsVorgabeMerken(v: VereinsVorgabe) {
  const sauber=vereinsVorgabeLesen(v);
  if (sauber) ablageSchreiben('tt.vereinsvorgaben', vorgabeErsetzen(vereinsVorgaben(), sauber));
}
