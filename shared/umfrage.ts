/**
 * Fragebogen für interessierte Turnierleitungen: Typen und reine Logik (Sichtbarkeit, Antworten aufbereiten,
 * Auswertung zählen). Die Fragen selbst stehen in umfrage.json; der Server (server-php/src/Umfrage.php) prüft
 * gegen dieselbe Datei und wendet dieselbe Sichtbarkeitsregel an.
 */
import definitionRoh from './umfrage.json';

export interface UmfrageOption {
  id: string;
  text: string;
  /** Zusätzliches Textfeld, wenn gewählt (z. B. „Sonstiges“) */
  frei?: boolean;
  /** Schließt alle anderen Antworten aus (z. B. „Nichts davon“) */
  exklusiv?: boolean;
}

export interface UmfrageBedingung {
  frage: string;
  in: string[];
}

export interface UmfrageFrage {
  id: string;
  text: string;
  typ: 'eine' | 'mehrere' | 'text';
  max?: number;
  wenn?: UmfrageBedingung;
  optionen?: UmfrageOption[];
}

export interface UmfrageAbschnitt {
  id: string;
  titel: string;
  hinweis?: string;
  wenn?: UmfrageBedingung;
  fragen: UmfrageFrage[];
}

export interface UmfrageDefinition {
  fassung: string;
  abschnitte: UmfrageAbschnitt[];
}

export const UMFRAGE = definitionRoh as UmfrageDefinition;

/** Gewählte Optionen je Frage */
export type UmfrageWahl = Record<string, string[]>;
/** Freitexte: „frage.option“ (Sonstiges) bzw. „frage“ (Textfrage) */
export type UmfrageTexte = Record<string, string>;

export type UmfrageTeil = 'kern' | 'voll';

export interface UmfrageAntwort {
  /** Zufalls-ID ohne Personenbezug (nur in der Auswertung, zum Löschen einzelner Antworten) */
  id?: string;
  fassung: string;
  tag: string;
  teil: UmfrageTeil;
  wahl: UmfrageWahl;
  texte: UmfrageTexte;
}

export interface UmfrageInfo {
  fassung: string;
  kontakt: boolean;
  beginn: string;
}

export interface UmfrageAuswertungAntwort {
  fassung: string;
  antworten: UmfrageAntwort[];
  loeschenAm: string;
  kontakt: boolean;
}

export interface UmfrageKontakt {
  id: string;
  email: string;
  name: string | null;
  verein: string | null;
  test: boolean;
  info: boolean;
  rueckfragen: boolean;
  eingeladen: boolean;
  /** Monat der Anfrage (JJJJ-MM) */
  tag: string;
  /** Link zum Widerrufen, z. B. für Info-Mails */
  abmelden: string;
}

export interface UmfrageKontaktAnfrage {
  email: string;
  name: string;
  verein: string;
  test: boolean;
  info: boolean;
  rueckfragen: boolean;
  datenschutz: boolean;
  /** mindestens 16 Jahre (Art. 8 DSGVO) */
  alter: boolean;
  website: string;
}

export const MAX_FREI = 300;
export const MAX_TEXT = 2000;
export const KERN = 'kern';

/** Bedingung erfüllt? Unbeantwortete Bezugsfragen zeigen die Frage (gleiche Regel wie der Server). */
export function bedingungErfuellt(wenn: UmfrageBedingung | undefined, wahl: UmfrageWahl): boolean {
  if (!wenn) return true;
  const bezug = wahl[wenn.frage];
  if (!bezug || bezug.length === 0) return true;
  return bezug.some((w) => wenn.in.includes(w));
}

/**
 * Frage sichtbar? Bedingungen von Abschnitt und Frage müssen erfüllt sein; ist die Bezugsfrage selbst ausgeblendet,
 * ist es auch diese Frage (gleiche Regel wie Umfrage::sichtbar auf dem Server).
 */
export function frageSichtbar(id: string, wahl: UmfrageWahl, d: UmfrageDefinition = UMFRAGE, tiefe = 0): boolean {
  const x = alleFragen(d).find((f) => f.frage.id === id);
  if (!x || tiefe > 10) return false;
  for (const w of [x.abschnitt.wenn, x.frage.wenn]) {
    if (!w) continue;
    if (!frageSichtbar(w.frage, wahl, d, tiefe + 1) || !bedingungErfuellt(w, wahl)) return false;
  }
  return true;
}

export function abschnittSichtbar(a: UmfrageAbschnitt, wahl: UmfrageWahl): boolean {
  return a.fragen.some((f) => frageSichtbar(f.id, wahl));
}

export function fragenSichtbar(a: UmfrageAbschnitt, wahl: UmfrageWahl): UmfrageFrage[] {
  return a.fragen.filter((f) => frageSichtbar(f.id, wahl));
}

/** Text auf höchstens n Zeichen kürzen, ohne ein Emoji o. Ä. zu zerteilen */
function kuerzen(text: string, n: number): string {
  const zeichen = Array.from(text);
  return zeichen.length > n ? zeichen.slice(0, n).join('') : text;
}

/** Alle Fragen mit ihrem Abschnitt */
export function alleFragen(d: UmfrageDefinition = UMFRAGE): { abschnitt: UmfrageAbschnitt; frage: UmfrageFrage }[] {
  return d.abschnitte.flatMap((abschnitt) => abschnitt.fragen.map((frage) => ({ abschnitt, frage })));
}

/**
 * Eine Option an- oder abwählen: „eine“ ersetzt, „mehrere“ schaltet um, exklusive Optionen räumen den Rest ab,
 * bei erreichtem Höchstwert bleibt die Auswahl unverändert.
 */
export function waehlen(f: UmfrageFrage, bisher: string[], option: string): string[] {
  const opt = f.optionen?.find((o) => o.id === option);
  if (!opt) return bisher;
  if (f.typ === 'eine') return bisher[0] === option ? [] : [option];
  if (bisher.includes(option)) return bisher.filter((x) => x !== option);
  if (opt.exklusiv) return [option];
  const ohneExklusiv = bisher.filter((x) => !f.optionen?.find((o) => o.id === x)?.exklusiv);
  const max = f.max ?? f.optionen?.length ?? Infinity;
  if (ohneExklusiv.length >= max) return bisher;
  return [...ohneExklusiv, option];
}

/**
 * Antworten für den Versand aufbereiten: nur sichtbare Fragen, beim Kernteil nur Kernfragen, Freitexte nur zu
 * gewählten Optionen, leere Texte weg, Längen gekürzt. Wiederholt bis stabil (wie der Server).
 */
export function aufbereiten(wahlRoh: UmfrageWahl, texteRoh: UmfrageTexte, teil: UmfrageTeil, d: UmfrageDefinition = UMFRAGE): { wahl: UmfrageWahl; texte: UmfrageTexte } {
  const fragen = new Map(alleFragen(d).map((x) => [x.frage.id, x]));
  let wahl: UmfrageWahl = {};
  for (const [id, werte] of Object.entries(wahlRoh)) {
    const x = fragen.get(id);
    if (!x || x.frage.typ === 'text' || werte.length === 0) continue;
    wahl[id] = [...werte];
  }
  for (;;) {
    const neu: UmfrageWahl = {};
    for (const [id, werte] of Object.entries(wahl)) {
      const x = fragen.get(id)!;
      if (teil === 'kern' && x.abschnitt.id !== KERN) continue;
      if (!frageSichtbar(id, wahl, d)) continue;
      neu[id] = werte;
    }
    if (Object.keys(neu).length === Object.keys(wahl).length) break;
    wahl = neu;
  }
  const texte: UmfrageTexte = {};
  for (const [schluessel, roh] of Object.entries(texteRoh)) {
    const [id, opt] = schluessel.split('.');
    const x = id ? fragen.get(id) : undefined;
    if (!x || !id) continue;
    if (teil === 'kern' && x.abschnitt.id !== KERN) continue;
    if (!frageSichtbar(id, wahl, d)) continue;
    const text = roh.trim();
    if (!text) continue;
    if (opt === undefined) {
      if (x.frage.typ === 'text') texte[id] = kuerzen(text, MAX_TEXT);
    } else if (wahl[id]?.includes(opt) && x.frage.optionen?.find((o) => o.id === opt)?.frei) {
      texte[schluessel] = kuerzen(text.replace(/\s+/g, ' '), MAX_FREI);
    }
  }
  return { wahl, texte };
}

export interface OptionZaehlung {
  id: string;
  text: string;
  anzahl: number;
  /** Anteil an den Personen, die diese Frage beantwortet haben (0–1) */
  anteil: number;
  freitexte: string[];
}

export interface FrageZaehlung {
  frage: UmfrageFrage;
  abschnitt: UmfrageAbschnitt;
  beantwortet: number;
  optionen: OptionZaehlung[];
  texte: string[];
}

/** Antworten passen zum Filter („frage“ hat mindestens eine der Optionen) */
export function filtern(antworten: UmfrageAntwort[], filter: { frage: string; option: string } | null): UmfrageAntwort[] {
  if (!filter) return antworten;
  return antworten.filter((a) => a.wahl[filter.frage]?.includes(filter.option));
}

/** Auszählung je Frage und Option (Optionen in der Reihenfolge des Fragebogens) */
export function auszaehlen(antworten: UmfrageAntwort[], d: UmfrageDefinition = UMFRAGE): FrageZaehlung[] {
  return alleFragen(d).map(({ abschnitt, frage }) => {
    const mit = antworten.filter((a) => (frage.typ === 'text' ? !!a.texte[frage.id] : (a.wahl[frage.id]?.length ?? 0) > 0));
    const beantwortet = mit.length;
    const optionen = (frage.optionen ?? []).map((o) => {
      const anzahl = mit.filter((a) => a.wahl[frage.id]?.includes(o.id)).length;
      const freitexte = o.frei ? mit.map((a) => a.texte[`${frage.id}.${o.id}`]).filter((t): t is string => !!t) : [];
      return { id: o.id, text: o.text, anzahl, anteil: beantwortet ? anzahl / beantwortet : 0, freitexte };
    });
    const texte = frage.typ === 'text' ? mit.map((a) => a.texte[frage.id]!).filter(Boolean) : [];
    return { frage, abschnitt, beantwortet, optionen, texte };
  });
}

/** Tabelle für CSV: eine Zeile je Antwort, je Option eine Spalte (1/leer), Freitexte als eigene Spalten */
export function tabelle(antworten: UmfrageAntwort[], d: UmfrageDefinition = UMFRAGE): (string | number)[][] {
  const kopf: string[] = ['Tag', 'Teil'];
  const spalten: ((a: UmfrageAntwort) => string | number)[] = [(a) => a.tag, (a) => (a.teil === 'kern' ? 'Kernteil' : 'ausführlich')];
  for (const { frage } of alleFragen(d)) {
    if (frage.typ === 'text') {
      kopf.push(frage.text);
      spalten.push((a) => a.texte[frage.id] ?? '');
      continue;
    }
    for (const o of frage.optionen ?? []) {
      kopf.push(`${frage.text} – ${o.text}`);
      spalten.push((a) => (a.wahl[frage.id]?.includes(o.id) ? 1 : ''));
      if (o.frei) {
        kopf.push(`${frage.text} – ${o.text} (Text)`);
        spalten.push((a) => a.texte[`${frage.id}.${o.id}`] ?? '');
      }
    }
  }
  return [kopf, ...antworten.map((a) => spalten.map((s) => s(a)))];
}
