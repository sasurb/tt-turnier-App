import { T } from '../texte';
import { vereinsVorgabeLesen, vorgabeErsetzen, type VereinsVorgabe } from './vereinsvorgabe';
import { praemieLesen, type Auszahlung } from './praemie';
import { ermaessigungLesen } from './startgeld';
import { kassenZeile } from './kasse';
import { ALLE_AUFGABEN, ART, hatAufgabe, HELFER_STANDARD, ID_MUSTER, PAUSE_KONTINGENT_STANDARD, PAUSE_KONTINGENT_WAHL, PAUSE_MAX_MINUTEN, PAUSE_MAX_SPIELER, PAUSE_SPERRE_STANDARD, PAUSE_SPERRE_WAHL, UST_SAETZE, type Aufgabe, type Autor, type KasseEinstellungen, type NamenFuerZuschauer } from '@shared/protokoll';
import type { LokalesEreignis } from './typen';
import { abgleichLesen, STANDARD_WERTUNG, wertungLesen, type WertungsEinstellung } from './livepz';
import { eingabeTauschen, ergebnisGleich, ergebnisWerten, gewinnSaetze, satzFehler } from './ergebnis';
import { abhaengigeMitErgebnis, koAktualisieren, koAnlegen, platzSpieleAnlegen } from './ko';
import { rundenplan } from './rundenplan';
import { ersteRundeAnlegen, istRundenModus, letzteRunde, rundeFertig, rundenAktualisieren } from './runden';
import { gruppenTabelle, kampflosErgebnis } from './wertung';
import {
  aufstellungenKomplett,
  begegnungAuswerten,
  begegnungDaten,
  begegnungUebernehmen,
  istMannschaft,
  kampflosBegegnung,
  mannschaftEinstLesen,
  MAX_MANNSCHAFT,
  folgeFuer,
  standardMannschaft,
  systemVon,
  teilAus,
  teileVon,
  type Aufstellung,
  type TeilZustand,
} from './mannschaft';
import {
  ALLE_ANGABEN,
  ALLE_ARTEN,
  ALLES_OEFFENTLICH,
  FEST_NACH_START,
  BESTIMMT_AUSLOSUNG,
  MODI,
  MODI_MANNSCHAFT,
  KUERZEL_MUSTER,
  einstFuer,
  spielerName,
  inEndrunde,
  istPlatzModus,
  type BestOf,
  type KlassenVorgabe,
  type KonkurrenzArt,
  type KonkurrenzAuswahl,
  STANDARD_ANGABEN,
  UHRZEIT_MUSTER,
  festeSaetzeVon,
  gruppenName,
  mitKo,
  standardEinstellungen,
  wertungVorlaeufig,
  type Angabe,
  type Veroeffentlichung,
  type Ergebnis,
  type ErgebnisEingabe,
  type ErgebnisEintrag,
  type KonkurrenzEinstellungen,
  type KonkurrenzZustand,
  type Modus,
  type Schiedsrichter,
  type Seite,
  type Spiel,
  type SpielerDaten,
  type TurnierSpieler,
  type Warnung,
} from './modell';

/**
 * Aktueller Stand eines Turniers, berechnet aus den Ereignissen in ihrer Reihenfolge.
 * Ungültige oder unberechtigte Einträge werden nicht verworfen, sondern übersprungen und
 * als Warnung festgehalten (für die Leitung sichtbar). Alle Geräte rechnen gleich.
 */
export interface GruppenTischBelegung {
  konkurrenz: string;
  gruppe: number;
  tische: number[];
  seit: string;
  /** Ab 0.37: Ergebnis-Einträge der Gruppe beim Aufruf – nach der Reihenfolge der Ereignisse, nicht nach Gerätezeit */
  eintraegeBeiAufruf?: string[];
}

export interface TurnierZustand {
  name: string;
  datum: string | null;
  enddatum: string | null;
  spaeteErgebnisse: LokalesEreignis[];
  ort: string;
  tische: number | null;
  /** Tische, die gerade nicht bespielt werden (defekt, Siegerehrung …) */
  tischeGesperrt: number[];
  tischAutomatikAus: number[];
  tagStart: string | null;
  tagEnde: string | null;
  pauseSeit: Record<string, string>;
  verfuegbarAb: Record<string, string>;
  /** Ab 0.19: Tisch (Nummer als Text) → Konkurrenz-ID, deren Spiele die Automatik dort bevorzugt (tisch.konkurrenz) */
  tischKonkurrenz: Record<string, string>;
  /** Ab 0.34: ausgegebene Gruppenzettel, Schlüssel „Konkurrenz/Gruppe“. */
  gruppenTische: Record<string, GruppenTischBelegung>;
  /** Ab 0.19: Spieler-ID → Pause bis (ISO-Zeit, spieler.pause). Abgelaufene Einträge bleiben stehen, zählen aber nicht. */
  pausen: Record<string, string>;
  /** Angaben neben Name und Verein, die im Turnier geführt werden */
  angaben: Angabe[];
  vereinsvorgaben?: VereinsVorgabe[];
  /** Welche Stände alle sehen dürfen (Konkurrenzen können abweichen) */
  veroeffentlichung: Veroeffentlichung;
  /** Wie Zuschauer (ohne Kennung, Live-Anzeige) Spielernamen sehen: voll oder „Max M.“ */
  namen: NamenFuerZuschauer;
  /** Pausenschutz: so viele Minuten nach dem letzten Spiel gilt ein Spieler noch als „in der Pause“ (0 = aus) */
  pause: number;
  /** Ab 08.12.2026: Pausenkontingent je Turniertag in Minuten für Kiosk-Pausen (0 = ohne Grenze) */
  pauseKontingent: number;
  /** Ab 08.12.2026: Sperrzeit nach einer Kiosk-Pause in Minuten (0 = aus) */
  pauseSperre: number;
  /** Ab 08.12.2026: am Pausenkiosk angemeldete Pausen je Spieler (von/bis in ms; bis = tatsächliches Ende) */
  stationsPausen: Record<string, { von: number; bis: number }[]>;
  /** Geplanter Beginn „HH:MM“ (für den Zeitplan); null = ab jetzt */
  beginn: string | null;
  /** Minuten je Satz für den Zeitplan; null = aus den gespielten Spielen lernen (Standard 4) */
  satzMinuten: number | null;
  /** Rückgängig gemachte Einträge (IDs, siehe eintrag.zurueckgenommen) */
  zurueckgenommen: string[];
  /** Kasse und Quittungen (nur volle Sicht; null = nicht eingerichtet) */
  kasse: KasseEinstellungen | null;
  /** App-Wertung der Hobbyspieler in den Spielerpool übernommen (Zeitpunkt, ab 0.15) – gegen doppeltes Übernehmen */
  wertungUebernommen: string | null;
  /** Ab 0.22: welche Wertung für Klassen und Setzung gilt (LivePZ TTVSH, Q-TTR oder eigene Werte) und welcher Stand */
  wertung: WertungsEinstellung;
  /** Jugendturnier (ab 0.17): Kurzform für Zuschauer, keine Einzel-Online-Anmeldung, App-Wertung standardmäßig aus */
  jugend: boolean;
  /** App-Wertung angeboten (ab 0.17); null = Standard (aus bei Jugendturnieren), siehe appWertungAn() */
  appWertung: boolean | null;
  /** Angebotene Konkurrenzarten und Spielsysteme (ab 0.16, Startassistent/Einstellungen); null = alle */
  konkurrenzarten: KonkurrenzAuswahl | null;
  /** Leistungsklassen laut Startassistent (Vorgabe für den Klassen-Assistenten); null = nicht festgelegt */
  klassenVorgabe: KlassenVorgabe | null;
  /** Ab 0.23: Hallenplan – Anordnung der Tische wie in der Halle (null = der Reihe nach) */
  tischplan: Tischplan | null;
  /** Check-in am Turniertag: Spieler-ID → da (nur volle Sicht) */
  checkin: Record<string, boolean>;
  /** Ab 0.18: Auslosung erst nach „Check-in abschließen“ je Konkurrenz */
  checkinPflicht: boolean;
  /**
   * Ab 0.25 (turnier.daten startgeldKassieren): Startgeld wird an der Kasse kassiert (Kassieren, Kassenübersicht,
   * Quittungen, Siegprämien). Aus = ein Startgeld an den Konkurrenzen ist nur ein Hinweis (Ausschreibung, Anmeldung).
   */
  startgeldKassieren: boolean;
  /** Startgeld-Buchungen in Reihenfolge (Quittungsnummer = nr; nur volle Sicht) */
  buchungen: Buchung[];
  /** Ausgezahlte Siegprämien (ab 0.18, nur volle Sicht) */
  auszahlungen: Auszahlung[];
  abgeschlossen: boolean;
  /** Ab 0.24: Zeit des Abschlusses (Server-Empfang) – ab 7 Tagen danach sehen Zuschauer nur noch einen Hinweis */
  abgeschlossenAm: string | null;
  notizen: {
    id: string;
    text: string;
    von: string;
    zeit: string;
    bestaetigt: boolean;
  }[];
  anzahlEreignisse: number;
  spieler: Record<string, TurnierSpieler>;
  /** Spieler-IDs in Reihenfolge der Anlage */
  spielerReihe: string[];
  konkurrenzen: Record<string, KonkurrenzZustand>;
  konkurrenzReihe: string[];
  warnungen: Warnung[];
}

export interface Buchung {
  id: string;
  /** Laufende Nummer im Turnier (Quittungsnummer) */
  nr: number;
  spieler: string;
  betrag: number;
  art: 'bar' | 'ueberweisung' | 'erlassen';
  zeit: string;
  von: string;
  storniert: { zeit: string; von: string } | null;
}

export function leererZustand(): TurnierZustand {
  return {
    name: '',
    datum: null,
    enddatum: null,
    spaeteErgebnisse: [],
    ort: '',
    tische: null,
    tischeGesperrt: [],
    tischAutomatikAus: [],
    tagStart: null,
    tagEnde: null,
    pauseSeit: leer(),
    verfuegbarAb: leer(),
    tischKonkurrenz: leer(),
    gruppenTische: leer(),
    pausen: leer(),
    angaben: [...STANDARD_ANGABEN],
    vereinsvorgaben: [],
    veroeffentlichung: { ...ALLES_OEFFENTLICH },
    namen: 'voll',
    pause: 0,
    pauseKontingent: PAUSE_KONTINGENT_STANDARD,
    pauseSperre: PAUSE_SPERRE_STANDARD,
    stationsPausen: leer(),
    beginn: null,
    satzMinuten: null,
    zurueckgenommen: [],
    kasse: null,
    wertungUebernommen: null,
    wertung: { ...STANDARD_WERTUNG },
    jugend: false,
    appWertung: null,
    konkurrenzarten: null,
    klassenVorgabe: null,
    tischplan: null,
    checkin: leer(),
    checkinPflicht: false,
    startgeldKassieren: false,
    buchungen: [],
    auszahlungen: [],
    abgeschlossen: false,
    abgeschlossenAm: null,
    notizen: [],
    anzahlEreignisse: 0,
    spieler: leer(),
    spielerReihe: [],
    konkurrenzen: leer(),
    konkurrenzReihe: [],
    warnungen: [],
  };
}

/* ---------------- Hilfen ---------------- */

/**
 * Turnierleitung? Ohne Autor nur bei Einträgen dieses Geräts im Einzelgerät-Betrieb (lokal) – vom Server
 * kommt immer ein Autor, ein fehlender darf dort keine Leitungsrechte geben.
 */
function istLeitung(a: Autor | null, status: LokalesEreignis['status'] | undefined): boolean {
  if (!a) return status === 'lokal';
  return a.rolle === 'leitung' || a.rolle === 'admin' || a.rolle === 'veranstalter';
}

/** Aufgaben eines Autors (Helferkennung bzw. Spielerkennung mit Helfer-Recht); Leitung hat alle */
export function aufgabenVon(a: Autor | null): readonly Aufgabe[] {
  if (!a) return [];
  if (a.rolle === 'leitung' || a.rolle === 'admin' || a.rolle === 'veranstalter') return ALLE_AUFGABEN;
  if (a.rolle === 'helfer') return Array.isArray(a.aufgaben) ? ALLE_AUFGABEN.filter((x) => a.aufgaben!.includes(x)) : HELFER_STANDARD;
  if (a.rolle === 'spieler' && a.helfer === true) return HELFER_STANDARD;
  return [];
}

function kasseLesen(v: unknown, alt: KasseEinstellungen | null): KasseEinstellungen | null {
  if (v === null) return null;
  if (!v || typeof v !== 'object') return alt;
  const x = v as Record<string, unknown>;
  const t = (f: string, max: number) => (typeof x[f] === 'string' ? (x[f] as string).trim().slice(0, max) : '');
  const ust = x.ust === 'befreit' || x.ust === 'enthalten' ? x.ust : 'keiner';
  const satz = (UST_SAETZE as readonly number[]).includes(x.ustSatz as number) ? (x.ustSatz as number) : 19;
  return {
    aussteller: t('aussteller', 160),
    anschrift: t('anschrift', 300),
    ust,
    ustSatz: satz,
    fusstext: t('fusstext', 500),
    empfaenger: t('empfaenger', 70),
    iban: t('iban', 34).replace(/\s+/g, '').toUpperCase(),
    bic: t('bic', 11).replace(/\s+/g, '').toUpperCase(),
  };
}

/** Auswahl der Konkurrenzarten/Spielsysteme: mindestens eine Art und ein System, sonst bleibt die alte */
function auswahlLesen(v: unknown, alt: KonkurrenzAuswahl | null): KonkurrenzAuswahl | null {
  if (v === null) return null;
  if (!v || typeof v !== 'object') return alt;
  const x = v as Record<string, unknown>;
  const arten = Array.isArray(x.arten) ? ALLE_ARTEN.filter((a) => (x.arten as unknown[]).includes(a)) : [];
  const modi = Array.isArray(x.modi) ? MODI.filter((m) => (x.modi as unknown[]).includes(m)) : [];
  return arten.length && modi.length ? { arten: arten as KonkurrenzArt[], modi: modi as Modus[] } : alt;
}

/**
 * Hallenplan (ab 0.23, turnier.daten.tischplan): Felder eines Rasters mit `spalten` Spalten, Zeile für Zeile; jedes
 * Feld eine Tischnummer oder null (Lücke, z. B. Gang oder Säule). Tische, die im Plan fehlen, hängt die Anzeige hinten
 * an; Nummern über der Tischzahl bleiben leer. Reine Anzeige – Aufrufe und Automatik arbeiten weiter mit Nummern.
 */
export interface Tischplan {
  spalten: number;
  felder: (number | null)[];
}
export const TISCHPLAN_MAX_SPALTEN = 20;
export const TISCHPLAN_MAX_FELDER = 400;
export function tischplanLesen(v: unknown): Tischplan | null | undefined {
  if (v === null) return null;
  if (!v || typeof v !== 'object') return undefined;
  const x = v as Record<string, unknown>;
  const spalten = x.spalten;
  if (typeof spalten !== 'number' || !Number.isInteger(spalten) || spalten < 1 || spalten > TISCHPLAN_MAX_SPALTEN) return undefined;
  if (!Array.isArray(x.felder) || x.felder.length > TISCHPLAN_MAX_FELDER) return undefined;
  const gesehen = new Set<number>();
  const felder: (number | null)[] = [];
  for (const f of x.felder) {
    if (f === null) felder.push(null);
    else if (typeof f === 'number' && Number.isInteger(f) && f >= 1 && f <= 200 && !gesehen.has(f)) {
      gesehen.add(f);
      felder.push(f);
    } else return undefined;
  }
  while (felder.length && felder[felder.length - 1] === null) felder.pop();
  return { spalten, felder };
}

function klassenVorgabeLesen(v: unknown, alt: KlassenVorgabe | null): KlassenVorgabe | null {
  if (v === null) return null;
  if (!v || typeof v !== 'object') return alt;
  const x = v as Record<string, unknown>;
  if (x.nach !== 'keine' && x.nach !== 'klasse' && x.nach !== 'ttr') return alt;
  const grenzen = Array.isArray(x.grenzen)
    ? [...new Set(x.grenzen.filter((g): g is number => typeof g === 'number' && Number.isInteger(g) && g > 0 && g <= 4000))].sort((a, b) => a - b).slice(0, 10)
    : [];
  return { nach: x.nach, grenzen: x.nach === 'ttr' ? grenzen : [] };
}

function veroeffentlichungLesen(v: unknown): Veroeffentlichung | null | undefined {
  if (v === null) return null;
  if (!v || typeof v !== 'object') return undefined;
  const x = v as Record<string, unknown>;
  if (typeof x.tabellen !== 'boolean' || typeof x.ko !== 'boolean') return undefined;
  return { tabellen: x.tabellen, ko: x.ko };
}

/** Map ohne Prototyp: Schlüssel aus Ereignisdaten wie „__proto__“ oder „constructor“ finden nichts */
function leer<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

function text(v: unknown, max = 80): string | undefined {
  return typeof v === 'string' ? v.trim().slice(0, max) : undefined;
}

function zahl(v: unknown, min: number, max: number): number | null | undefined {
  if (v === null) return null;
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;
}

function spielerDatenLesen(d: Record<string, unknown>): Partial<SpielerDaten> {
  const r: Partial<SpielerDaten> = {};
  const vn = text(d.vorname);
  const nn = text(d.nachname);
  const ve = text(d.verein, 120);
  if (vn !== undefined) r.vorname = vn;
  if (nn !== undefined) r.nachname = nn;
  if (ve !== undefined) r.verein = ve;
  const ttr = zahl(d.ttr, 0, 4000);
  if (ttr !== undefined) r.ttr = ttr;
  if (typeof d.ttrGeschaetzt === 'boolean') r.ttrGeschaetzt = d.ttrGeschaetzt;
  const jg = zahl(d.jahrgang, 1900, 2100);
  if (jg !== undefined) r.jahrgang = jg;
  if (d.klasse === null) r.klasse = null;
  else if (typeof d.klasse === 'string') r.klasse = d.klasse.trim().slice(0, 40) || null;
  if (d.geschlecht === null || d.geschlecht === 'm' || d.geschlecht === 'w' || d.geschlecht === 'd') r.geschlecht = d.geschlecht;
  if (d.pool === null || typeof d.pool === 'string') r.pool = d.pool === null ? null : String(d.pool).slice(0, 64);
  if (d.lizenz === null) r.lizenz = null;
  else if (typeof d.lizenz === 'string' && /^[A-Za-z0-9-]{1,20}$/.test(d.lizenz.trim())) r.lizenz = d.lizenz.trim();
  if (typeof d.begleitung === 'boolean') r.begleitung = d.begleitung;
  if ('abgleich' in d) {
    const a = abgleichLesen(d.abgleich);
    if (a !== undefined) r.abgleich = a;
  }
  return r;
}

export function einstellungenLesen(d: unknown, basis: KonkurrenzEinstellungen): KonkurrenzEinstellungen {
  const e = { ...basis, zulassung: { ...basis.zulassung } };
  if (!d || typeof d !== 'object') return e;
  const x = d as Record<string, unknown>;
  const n = text(x.name, 80);
  if (n) e.name = n;
  if (typeof x.modus === 'string' && (MODI as readonly string[]).includes(x.modus)) e.modus = x.modus as Modus;
  if (x.runden === null) e.runden = null;
  else if (zahl(x.runden, 1, 30)) e.runden = x.runden as number;
  if (x.vorgabe === null) e.vorgabe = null;
  else if (zahl(x.vorgabe, 10, 500)) e.vorgabe = x.vorgabe as number;
  if (zahl(x.vorgabeMax, 1, 10)) e.vorgabeMax = x.vorgabeMax as number;
  if (x.art === 'einzel' || x.art === 'doppel' || x.art === 'mixed' || x.art === 'mannschaft') e.art = x.art;
  if (x.mannschaft !== undefined) e.mannschaft = mannschaftEinstLesen(x.mannschaft, e.mannschaft);
  if (typeof x.trostrunde === 'boolean') e.trostrunde = x.trostrunde;
  if (typeof x.finaleWiederholung === 'boolean') e.finaleWiederholung = x.finaleWiederholung;
  if (x.bestOf === 1 || x.bestOf === 3 || x.bestOf === 5 || x.bestOf === 7) e.bestOf = x.bestOf;
  if (x.eingabe === 'punkte' || x.eingabe === 'saetze') e.eingabe = x.eingabe;
  if (x.wertung === 'dttb' || x.wertung === 'ittf') e.wertung = x.wertung;
  if (x.rueckzug === 'wo' || x.rueckzug === 'hobby') e.rueckzug = x.rueckzug;
  if (x.setzung === 'ttr' || x.setzung === 'manuell' || x.setzung === 'keine') e.setzung = x.setzung;
  if (x.gesetzte === null) e.gesetzte = null;
  else if (zahl(x.gesetzte, 0, 256) !== undefined) e.gesetzte = x.gesetzte as number;
  if (typeof x.vereinstrennung === 'boolean') e.vereinstrennung = x.vereinstrennung;
  if (zahl(x.gruppenGroesse, 3, 16)) e.gruppenGroesse = x.gruppenGroesse as number;
  if (zahl(x.aufsteiger, 1, 4)) e.aufsteiger = x.aufsteiger as number;
  if (typeof x.platz3 === 'boolean') e.platz3 = x.platz3;
  if (typeof x.vorrundeUebernehmen === 'boolean') e.vorrundeUebernehmen = x.vorrundeUebernehmen;
  if (typeof x.plaetze5bis8 === 'boolean') e.plaetze5bis8 = x.plaetze5bis8;
  if (x.klassenTrennung === 'keine' || x.klassenTrennung === 'klasse' || x.klassenTrennung === 'ttr') e.klassenTrennung = x.klassenTrennung;
  if (Array.isArray(x.ttrGrenzen)) {
    e.ttrGrenzen = [...new Set(x.ttrGrenzen.filter((g): g is number => typeof g === 'number' && Number.isInteger(g) && g > 0 && g <= 4000))]
      .sort((a, b) => a - b)
      .slice(0, 10);
  }
  const vo = veroeffentlichungLesen(x.veroeffentlichung);
  if (vo !== undefined) e.veroeffentlichung = vo;
  if (x.festeSaetze === null || x.festeSaetze === 2 || x.festeSaetze === 4) e.festeSaetze = x.festeSaetze;
  if (typeof x.beschleunigt === 'boolean') e.beschleunigt = x.beschleunigt;
  if (x.tag === null || (typeof x.tag === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.tag) && Number.isFinite(Date.parse(x.tag)) && new Date(x.tag).toISOString().startsWith(x.tag))) e.tag = x.tag;
  if (x.beginn === null || (typeof x.beginn === 'string' && UHRZEIT_MUSTER.test(x.beginn))) e.beginn = x.beginn;
  const sg = zahl(x.startgeld, 0, 100_000);
  if (sg !== undefined) e.startgeld = sg;
  if ('ermaessigung' in x) {
    const er = ermaessigungLesen(x.ermaessigung);
    if (er !== undefined) e.ermaessigung = er;
  }
  const mt = zahl(x.maxTeilnehmer, 2, 1000);
  if (mt !== undefined) e.maxTeilnehmer = mt;
  if ('praemie' in x) {
    const pr = praemieLesen(x.praemie);
    if (pr !== undefined) e.praemie = pr;
  }
  const z = x.zulassung as Record<string, unknown> | undefined;
  if (z && typeof z === 'object') {
    for (const f of ['ttrMin', 'ttrMax'] as const) {
      const v = zahl(z[f], 0, 4000);
      if (v !== undefined) e.zulassung[f] = v;
    }
    for (const f of ['jahrgangVon', 'jahrgangBis'] as const) {
      const v = zahl(z[f], 1900, 2100);
      if (v !== undefined) e.zulassung[f] = v;
    }
    if (Array.isArray(z.klassen))
      e.zulassung.klassen = z.klassen
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 20);
    if (typeof z.nurHobby === 'boolean') e.zulassung.nurHobby = z.nurHobby;
    if (Array.isArray(z.geschlecht)) e.zulassung.geschlecht = z.geschlecht.filter((g): g is 'm' | 'w' | 'd' => g === 'm' || g === 'w' || g === 'd');
  }
  if (typeof x.zweiTische === 'boolean') e.zweiTische = x.zweiTische;
  if (typeof x.kuerzel === 'string') {
    const k = x.kuerzel.trim().normalize('NFC').toUpperCase();
    if (k === '' || KUERZEL_MUSTER.test(k)) e.kuerzel = k;
  }
  if (x.endrunde === null) e.endrunde = null;
  else if (x.endrunde && typeof x.endrunde === 'object') {
    const er = x.endrunde as Record<string, unknown>;
    const bo = er.bestOf === 1 || er.bestOf === 3 || er.bestOf === 5 || er.bestOf === 7 ? (er.bestOf as BestOf) : null;
    const m = er.mannschaft ? mannschaftEinstLesen(er.mannschaft, null) : null;
    e.endrunde = bo !== null || m !== null ? { bestOf: bo, mannschaft: m } : null;
  }
  // Mannschaften: Spielsystem immer vorhanden, nur Gruppen/Jeder gegen jeden/K.-o.
  if (e.art === 'mannschaft') {
    e.mannschaft ??= standardMannschaft();
    if (!MODI_MANNSCHAFT.includes(e.modus)) e.modus = 'gruppen_ko';
  } else {
    e.mannschaft = null;
    e.zweiTische = false;
    if (e.endrunde) e.endrunde = e.endrunde.bestOf !== null ? { bestOf: e.endrunde.bestOf, mannschaft: null } : null;
  }
  // Eine zweite Stufe gibt es nur bei Gruppen + K.-o. und Gruppen + Platzierungsgruppen
  if (e.modus !== 'gruppen_ko' && e.modus !== 'gruppen_platz') e.endrunde = null;
  if (e.modus !== 'gruppen_platz') e.vorrundeUebernehmen = false;
  if (e.modus !== 'gruppen_ko') e.plaetze5bis8 = false;
  return e;
}

function neueKonkurrenz(id: string, einst: KonkurrenzEinstellungen): KonkurrenzZustand {
  return {
    id,
    einst,
    meldungen: [],
    paare: leer(),
    mannschaften: leer(),
    begegnungen: leer(),
    setzliste: null,
    auslosungGruppen: null,
    auslosungKo: null,
    gestartet: { gruppen: false, ko: false },
    status: 'meldung',
    gruppen: [],
    spiele: leer(),
    reihenfolge: [],
    rueckzuege: [],
    checkinFertig: false,
  };
}

/** Hat die Konkurrenz begonnen (erste Phase gestartet)? */
export function begonnen(k: KonkurrenzZustand): boolean {
  return k.gestartet.gruppen || k.gestartet.ko;
}

/** Erste Phase der Konkurrenz */
export function erstePhase(k: KonkurrenzZustand): 'gruppen' | 'ko' {
  return k.einst.modus === 'ko' || k.einst.modus === 'doppel_ko' ? 'ko' : 'gruppen';
}

/** Spieler-IDs eines Teilnehmers (Einzel: er selbst; Doppel: beide) */
export function spielerVon(k: KonkurrenzZustand, teilnehmer: string | null): string[] {
  if (!teilnehmer) return [];
  const p = k.paare[teilnehmer];
  if (p) return [...p.spieler];
  const m = k.mannschaften?.[teilnehmer];
  return m ? [...m.spieler] : [teilnehmer];
}

/** Auf welcher Seite eines Spiels steht dieser Spieler (auch als Teil eines Paares)? */
export function seiteVon(k: KonkurrenzZustand, s: Spiel, spieler: string | null | undefined): Seite | null {
  if (!spieler) return null;
  if (spielerVon(k, s.a).includes(spieler)) return 'a';
  if (spielerVon(k, s.b).includes(spieler)) return 'b';
  return null;
}

/** Seiten einer Mannschaftsbegegnung, deren Führung dieser Spieler ist (z. B. Begleitperson; ab 0.18) */
export function fuehrungVon(k: KonkurrenzZustand, s: Spiel, spieler: string | null | undefined): Seite[] {
  if (!spieler) return [];
  const aus: Seite[] = [];
  if (s.a && k.mannschaften[s.a]?.fuehrer === spieler) aus.push('a');
  if (s.b && k.mannschaften[s.b]?.fuehrer === spieler) aus.push('b');
  return aus;
}

/** Teilnehmer-ID, mit der ein Spieler in dieser Konkurrenz gemeldet ist (null = nicht gemeldet) */
export function teilnehmerVon(k: KonkurrenzZustand, spieler: string): string | null {
  if (k.meldungen.includes(spieler)) return spieler;
  return (
    Object.values(k.paare).find((p) => p.spieler.includes(spieler) && k.meldungen.includes(p.id))?.id ??
    Object.values(k.mannschaften ?? {}).find((m) => m.spieler.includes(spieler) && k.meldungen.includes(m.id))?.id ??
    null
  );
}

/**
 * Teilnehmer, die zurückgezogen haben (ausdrücklich oder – WO D 7.9 – durch kampflos/Aufgabe in der Gruppe), in Reihenfolge.
 * `nurVorrunde` (Gruppen + Platzierungsgruppen): nur, was in der Vorrunde geschah – ein Rückzug in der
 * Platzierungsrunde ändert die Tabellen der Vorrunde nicht (WO D 7.9 gilt je Stufe).
 */
export function zurueckgezogen(k: KonkurrenzZustand, nurVorrunde = false): string[] {
  const liste = [...k.rueckzuege]
    .filter((r) => !nurVorrunde || r.phase !== 'ko')
    .sort((a, b) => a.nr - b.nr)
    .map((r) => ({ id: r.teilnehmer, zeit: r.zeit }));
  if (k.einst.rueckzug === 'wo' && !istRundenModus(k.einst.modus)) {
    for (const id of k.reihenfolge) {
      const s = k.spiele[id]!;
      if (s.phase !== 'gruppen' || !s.eintrag) continue;
      if (nurVorrunde && inEndrunde(k, s)) continue;
      const e = s.eintrag.ergebnis;
      if (e.art === 'normal') continue;
      const verlierer = e.gewinner === 'a' ? s.b : s.a;
      if (verlierer) liste.push({ id: verlierer, zeit: s.eintrag.zeit });
    }
  }
  const gesehen = new Set<string>();
  return liste
    .sort((a, b) => (a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0))
    .filter((x) => (gesehen.has(x.id) ? false : (gesehen.add(x.id), true)))
    .map((x) => x.id);
}

function gruppenAktualisieren(k: KonkurrenzZustand, alleZurueck: Set<string>, zurueckVorrunde?: Set<string>) {
  for (const id of k.reihenfolge) {
    const s = k.spiele[id]!;
    if (s.phase !== 'gruppen') continue;
    const zurueck = zurueckVorrunde && !inEndrunde(k, s) ? zurueckVorrunde : alleZurueck;
    const za = !!s.a && zurueck.has(s.a);
    const zb = !!s.b && zurueck.has(s.b);
    s.kampflosDurchRueckzug = null;
    s.gestrichen = false;
    if (k.einst.rueckzug === 'wo' && (za || zb)) {
      s.gestrichen = true;
      s.status = s.eintrag ? 'gespielt' : 'entfallen';
      s.ergebnis = s.eintrag?.ergebnis ?? null;
    } else if (k.einst.rueckzug === 'hobby' && !s.eintrag && (za || zb)) {
      if (za && zb) {
        s.status = 'entfallen';
        s.ergebnis = null;
      } else {
        const v: Seite = za ? 'a' : 'b';
        s.kampflosDurchRueckzug = v;
        s.ergebnis = kampflosFuer(k, v, s);
        s.status = 'gespielt';
      }
    } else {
      s.status = s.eintrag ? 'gespielt' : 'offen';
      s.ergebnis = s.eintrag?.ergebnis ?? null;
    }
    s.gewinner = s.ergebnis?.gewinner ?? null;
  }
}

/** Kampflos-Ergebnis (Rückzug): Einzel/Doppel nach WO D 7.10, Mannschaft alle nötigen Teilspiele */
export function kampflosFuer(k: KonkurrenzZustand, verlierer: Seite, s?: Pick<Spiel, 'phase' | 'gruppe'>): Ergebnis {
  const einst = einstFuer(k, s);
  return istMannschaft(k) ? kampflosBegegnung(verlierer, einst) : kampflosErgebnis(verlierer, einst);
}

function statusAktualisieren(k: KonkurrenzZustand) {
  const zurueck = new Set(zurueckgezogen(k));
  // Mannschaften: Ergebnis jeder Begegnung aus den Teilspielen (Gruppen sofort, K.-o. nach dem Setzen der Gegner)
  if (istMannschaft(k)) for (const id of k.reihenfolge) if (k.spiele[id]!.phase === 'gruppen') begegnungUebernehmen(k, k.spiele[id]!);
  if (k.gestartet.gruppen && istRundenModus(k.einst.modus)) {
    rundenAktualisieren(k, zurueck);
    k.status = rundeFertig(k, letzteRunde(k)) ? 'beendet' : 'gruppen';
    return;
  }
  if (istPlatzModus(k.einst.modus)) {
    // Gruppen + Platzierungsgruppen: beide Stufen sind Gruppen; „ko“ = Platzierungsrunde läuft
    if (k.gestartet.gruppen) gruppenAktualisieren(k, zurueck, new Set(zurueckgezogen(k, true)));
    const offen = Object.values(k.spiele).some((s) => s.status === 'offen' || s.stand === 'angefochten' || s.stand === 'konflikt');
    k.status = !begonnen(k) ? 'meldung' : !k.gestartet.ko ? 'gruppen' : offen ? 'ko' : 'beendet';
    return;
  }
  if (k.gestartet.gruppen) gruppenAktualisieren(k, zurueck);
  if (k.gestartet.ko)
    koAktualisieren(k, zurueck, {
      vorher: istMannschaft(k) ? (s) => begegnungUebernehmen(k, s) : undefined,
      kampflos: (v) => kampflosFuer(k, v, { phase: 'ko', gruppe: null }),
    });
  if (!begonnen(k)) k.status = 'meldung';
  else if (k.gestartet.ko) {
    const offen = Object.values(k.spiele).some(
      (s) => s.phase === 'ko' && (s.status === 'offen' || s.status === 'wartet' || s.stand === 'angefochten' || s.stand === 'konflikt'),
    );
    k.status = offen ? 'ko' : 'beendet';
  } else {
    const offen = Object.values(k.spiele).some((s) => s.status === 'offen' || s.stand === 'angefochten' || s.stand === 'konflikt');
    k.status = !offen && k.einst.modus === 'jgj' ? 'beendet' : 'gruppen';
  }
}

/* ---------------- Gruppen + Platzierungsgruppen ---------------- */

/** Tabelle einer Gruppe (Vorrunde: nur Rückzüge der Vorrunde) */
export function gruppenTabelleVon(k: KonkurrenzZustand, nr: number) {
  const g = k.gruppen[nr]!;
  const spiele = k.reihenfolge.map((id) => k.spiele[id]!).filter((s) => s.phase === 'gruppen' && s.gruppe === nr);
  const platz = typeof g.platzAb === 'number';
  return gruppenTabelle(g, spiele, platz ? einstFuer(k, { phase: 'gruppen', gruppe: nr }) : k.einst, zurueckgezogen(k, istPlatzModus(k.einst.modus) && !platz));
}

/** Gruppen der Vorrunde (ohne Platzierungsgruppen) */
export function vorrundenGruppen(k: KonkurrenzZustand) {
  return k.gruppen.filter((g) => typeof g.platzAb !== 'number');
}

export type PlatzGruppenPlan = { ok: true; gruppen: { platzAb: number; mitglieder: string[] }[] } | { ok: false; grund: string };

/**
 * Platzierungsgruppen aus den fertigen Tabellen der Vorrunde: Je `aufsteiger` Plätze aller Gruppen bilden eine
 * Platzierungsgruppe (bei 2 Gruppen à 4 und 2: 1.+2. → Plätze 1–4, 3.+4. → Plätze 5–8). Wer zurückgezogen hat, fällt
 * heraus. Reihenfolge in der Gruppe: erst alle Gruppenersten (A, B, …), dann alle Zweiten usw.
 */
export function platzGruppenBilden(k: KonkurrenzZustand, vakanz = false): PlatzGruppenPlan {
  if (!istPlatzModus(k.einst.modus) || !k.gestartet.gruppen) return { ok: false, grund: 'Die Vorrunde hat noch nicht begonnen.' };
  const vakant = new Set(vakanz ? k.vorHauptrunde : []);
  if (vakant.size) {
    k = { ...k, spiele: Object.fromEntries(Object.entries(k.spiele).map(([id, spiel]) => [id, { ...spiel }])) };
    k.rueckzuege = k.rueckzuege.filter((r) => !vakant.has(r.teilnehmer));
    gruppenAktualisieren(k, new Set(zurueckgezogen(k)));
  }
  const reihen: string[][] = [];
  for (const g of vorrundenGruppen(k)) {
    const t = gruppenTabelleVon(k, g.nr);
    if (!t.fertig) return { ok: false, grund: `In Gruppe ${gruppenName(g.nr)} sind noch Spiele offen oder strittig.` };
    if (t.losGruppen.length) return { ok: false, grund: `In Gruppe ${gruppenName(g.nr)} muss ein Los entscheiden.` };
    reihen.push(t.zeilen.filter((r) => !r.zurueckgezogen).map((r) => r.id));
  }
  const je = Math.max(1, k.einst.aufsteiger);
  const tiefe = Math.max(0, ...reihen.map((r) => r.length));
  const gruppen: { platzAb: number; mitglieder: string[] }[] = [];
  let platz = 1;
  for (let ab = 0; ab < tiefe; ab += je) {
    const mitglieder: string[] = [];
    for (let p = ab; p < ab + je; p++) for (const r of reihen) if (r[p] && !vakant.has(r[p]!)) mitglieder.push(r[p]!);
    if (!mitglieder.length) continue;
    gruppen.push({ platzAb: platz, mitglieder });
    platz += mitglieder.length;
  }
  if (gruppen.length < 1 || gruppen.every((g) => g.mitglieder.length < 2)) return { ok: false, grund: 'Für die Platzierungsrunde braucht es mindestens 2 Teilnehmer.' };
  return { ok: true, gruppen };
}

/** Platzierungsgruppen anlegen (Gruppennummern nach denen der Vorrunde, Spiel-IDs „g<nr>-<A>-<B>“) */
function platzGruppenAnlegen(k: KonkurrenzZustand, plan: { platzAb: number; mitglieder: string[] }[]): string[] {
  const neu: string[] = [];
  const basis = k.gruppen.length;
  plan.forEach((p, i) => k.gruppen.push({ nr: basis + i, mitglieder: [...p.mitglieder], los: leer(), platzAb: p.platzAb }));
  const plaene = plan.map((p) => rundenplan(p.mitglieder.length));
  const maxRunden = Math.max(0, ...plaene.map((x) => x.length));
  let index = Math.max(-1, ...Object.values(k.spiele).map((s) => s.index)) + 1;
  const vorher = k.reihenfolge.length;
  for (let r = 0; r < maxRunden; r++) {
    plan.forEach((p, i) => {
      for (const [x, y] of plaene[i]![r] ?? []) {
        const a = p.mitglieder[x]!;
        const b = p.mitglieder[y]!;
        gruppenSpielAnlegen(k, basis + i, a, b, r + 1, index++);
        if (!k.einst.vorrundeUebernehmen) continue;
        const s = k.spiele[k.reihenfolge[k.reihenfolge.length - 1]!]!;
        const alt = k.reihenfolge.slice(0, vorher).map((id) => k.spiele[id]!).find((v) =>
          v.phase === 'gruppen' && v.gruppe !== null && v.gruppe < basis && v.eintrag
          && ((v.a === a && v.b === b) || (v.a === b && v.b === a)));
        if (!alt?.eintrag) continue;
        s.ausVorrunde = alt.id;
        s.eintrag = JSON.parse(JSON.stringify(alt.eintrag)) as ErgebnisEintrag;
        s.stand = 'bestaetigt';
        s.ergebnis = s.eintrag.ergebnis;
        s.gewinner = s.ergebnis.gewinner;
        s.status = 'gespielt';
      }
    });
  }
  neu.push(...k.reihenfolge.slice(vorher));
  return neu;
}

function gleicheMenge(a: string[], b: string[]) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** Passt die gespeicherte Auslosung der ersten Phase noch zu den Meldungen? */
export function auslosungAktuell(k: KonkurrenzZustand): boolean {
  if (erstePhase(k) === 'gruppen') return !!k.auslosungGruppen && gleicheMenge(k.auslosungGruppen.gruppen.flat(), k.meldungen);
  return (
    !!k.auslosungKo &&
    gleicheMenge(
      k.auslosungKo.plaetze.filter((x): x is string => !!x),
      k.meldungen,
    )
  );
}

function gruppenAnlegen(k: KonkurrenzZustand) {
  const gruppen = k.auslosungGruppen!.gruppen;
  k.gruppen = gruppen.map((m, nr) => ({ nr, mitglieder: [...m], los: leer() }));
  const plaene = gruppen.map((m) => rundenplan(m.length));
  const maxRunden = Math.max(0, ...plaene.map((p) => p.length));
  let index = 0;
  for (let r = 0; r < maxRunden; r++) {
    gruppen.forEach((m, nr) => {
      for (const [x, y] of plaene[nr]![r] ?? []) gruppenSpielAnlegen(k, nr, m[x]!, m[y]!, r + 1, index++);
    });
  }
}

/**
 * Vorhandene Gruppenspiele als Schlüssel „<Gruppe>|<A>|<B>“ (beide Richtungen). Nicht über die ID: Nach einer
 * Ersetzung (ab 0.21) behält ein Spiel seine ID „g<Gruppe>-<A>-<B>“, obwohl dort jetzt ein anderer Teilnehmer steht.
 */
function gruppenPaarungen(k: KonkurrenzZustand): Set<string> {
  const aus = new Set<string>();
  for (const s of Object.values(k.spiele)) {
    if (s.phase !== 'gruppen' || s.gruppe === null) continue;
    aus.add(`${s.gruppe}|${s.a}|${s.b}`);
    aus.add(`${s.gruppe}|${s.b}|${s.a}`);
  }
  return aus;
}

/** Gruppenspiel anlegen (ID „g<Gruppe>-<A>-<B>“) und an die Spielfolge hängen. Die Paarung prüft der Aufrufer. */
function gruppenSpielAnlegen(k: KonkurrenzZustand, nr: number, a: string, b: string, runde: number, index: number): boolean {
  // Nach Ersetzungen kann die übliche ID schon an ein anderes Spiel vergeben sein: dann mit Zusatz „-2“, „-3“ …
  let id = `g${nr}-${a}-${b}`;
  for (let n = 2; k.spiele[id]; n++) id = `g${nr}-${a}-${b}-${n}`;
  k.spiele[id] = {
          id,
          konkurrenz: k.id,
          phase: 'gruppen',
          gruppe: nr,
          runde,
          index,
          a,
          b,
          aFrei: false,
          bFrei: false,
          status: 'offen',
          ergebnis: null,
          stand: null,
          eintrag: null,
          alternativen: [],
          angefochtenVon: null,
          kampflosDurchRueckzug: null,
          gestrichen: false,
          gewinner: null,
          weiter: null,
          verliererWeiter: null,
          platz3: false,
          gesperrt: false,
          baum: 'haupt',
          quelleA: null,
          quelleB: null,
          nurWennBGewinnt: false,
          tisch: null,
          aufgerufen: null,
          schiri: null,
          plan: null,
        };
  k.reihenfolge.push(id);
  return true;
}

/* ---------------- Änderungen im laufenden Turnier ---------------- */

/** Unabhängige Kopie einer Konkurrenz (zum Durchrechnen einer Änderung, ohne den Stand anzufassen) */
function kopie(k: KonkurrenzZustand): KonkurrenzZustand {
  // Prototypfreie Objekte wie im Zustand (leer()): IDs wie „constructor“ dürfen nichts von Object.prototype finden
  return JSON.parse(JSON.stringify(k), (_s, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.assign(Object.create(null) as object, v) : v,
  ) as KonkurrenzZustand;
}

/** Spiele, die schon ein Ergebnis haben oder an einem Tisch stehen, dürfen sich nicht ändern */
function festgelegt(s: Spiel): boolean {
  return !!s.eintrag || !!s.ende || (s.tisch !== null && s.status === 'offen');
}

/**
 * Prüft einen geänderten K.-o.-Plan (Plätze der ersten Runde) im laufenden Turnier: Kein Spiel mit
 * Ergebnis oder Aufruf darf dadurch eine andere Besetzung bekommen. null = in Ordnung, sonst Grund.
 */
export function koPlaetzePruefen(k: KonkurrenzZustand, neu: (string | null)[]): string | null {
  const alt = k.auslosungKo?.plaetze;
  if (!alt || !k.gestartet.ko) return 'Der K.-o.-Teil hat noch nicht begonnen.';
  if (neu.length !== alt.length) return 'Die Zahl der Plätze passt nicht.';
  const ids = neu.filter((x): x is string => typeof x === 'string');
  if (new Set(ids).size !== ids.length) return 'Ein Teilnehmer steht doppelt im Plan.';
  if (!ids.every((x) => k.meldungen.includes(x))) return 'Unbekannter Teilnehmer im Plan.';
  const k2 = kopie(k);
  k2.auslosungKo!.plaetze = [...neu];
  koAktualisieren(k2, new Set(zurueckgezogen(k2)));
  for (const s of Object.values(k.spiele)) {
    if (s.phase !== 'ko' || !festgelegt(s)) continue;
    const t = k2.spiele[s.id]!;
    if (t.a !== s.a || t.b !== s.b) return 'Ein betroffenes Spiel hat schon ein Ergebnis oder ist aufgerufen.';
  }
  return null;
}

/**
 * Rückzug zurücknehmen (der Teilnehmer spielt wieder mit): nur ein ausdrücklicher Rückzug, und nur, wenn dadurch
 * kein Spiel mit Ergebnis eine andere Besetzung oder einen anderen Sieger bekäme. null = möglich, sonst Grund.
 */
export function rueckzugZuruecknehmenPruefen(k: KonkurrenzZustand, id: string): string | null {
  if (!k.rueckzuege.some((r) => r.teilnehmer === id)) return 'Dieser Teilnehmer hat nicht zurückgezogen.';
  if (k.status === 'beendet') return 'Die Konkurrenz ist schon beendet.';
  // Rückzug aus der Gruppenphase, die zweite Stufe läuft schon: die Tabellen der Vorrunde (und damit, wer weiterkam) stehen fest
  if (k.gestartet.ko && k.rueckzuege.some((r) => r.teilnehmer === id && r.phase === 'gruppen') && (k.einst.modus === 'gruppen_ko' || k.einst.modus === 'gruppen_platz'))
    return 'Der Rückzug war in der Vorrunde, die Endrunde läuft schon – die Vorrundentabellen bleiben, wie sie sind.';
  const k2 = kopie(k);
  k2.rueckzuege = k2.rueckzuege.filter((r) => r.teilnehmer !== id);
  statusAktualisieren(k2);
  if (zurueckgezogen(k2).includes(id)) return 'Der Rückzug ergibt sich aus einem kampflos oder durch Aufgabe gewerteten Spiel – dafür bitte dieses Ergebnis ändern.';
  for (const s of Object.values(k.spiele)) {
    if (!s.eintrag) continue;
    const t = k2.spiele[s.id];
    if (!t || t.a !== s.a || t.b !== s.b || t.gewinner !== s.gewinner || t.status !== s.status) return 'Dadurch würde sich ein Spiel mit Ergebnis ändern (z. B. ein Folgespiel im K.-o.).';
  }
  return null;
}

/** Freie K.-o.-Plätze (Freilose), auf die ein Teilnehmer nachgemeldet werden kann */
export function nachmeldePlaetzeKo(k: KonkurrenzZustand): number[] {
  const p = k.auslosungKo?.plaetze;
  if (!p || !k.gestartet.ko || erstePhase(k) !== 'ko') return [];
  const aus: number[] = [];
  p.forEach((x, i) => {
    if (x !== null) return;
    const neu = [...p];
    neu[i] = '\u0000probe';
    const k2 = kopie(k);
    k2.meldungen.push('\u0000probe');
    if (koPlaetzePruefen(k2, neu) === null) aus.push(i);
  });
  return aus;
}

/** Spiele, die eine neue Gruppeneinteilung wegfallen ließe (Paarung nicht mehr in derselben Gruppe) */
function wegfallendeGruppenspiele(k: KonkurrenzZustand, neu: string[][]): Spiel[] {
  const gruppeVon = new Map<string, number>();
  neu.forEach((g, nr) => g.forEach((id) => gruppeVon.set(id, nr)));
  return Object.values(k.spiele).filter((s) => s.phase === 'gruppen' && (gruppeVon.get(s.a!) !== s.gruppe || gruppeVon.get(s.b!) !== s.gruppe));
}

/**
 * Prüft eine neue Gruppeneinteilung im laufenden Turnier (gleiche Teilnehmer, gleiche Gruppenzahl).
 * Wer schon ein Ergebnis hat oder an einem Tisch steht, kann nur mit Spielen umziehen, die
 * dadurch nicht wegfallen. null = in Ordnung, sonst Grund.
 */
export function gruppenAenderungPruefen(k: KonkurrenzZustand, neu: string[][]): string | null {
  if (!k.gestartet.gruppen || k.gestartet.ko || istRundenModus(k.einst.modus) || erstePhase(k) !== 'gruppen') return 'Die Gruppen lassen sich jetzt nicht ändern.';
  if (!Array.isArray(neu) || neu.length !== k.gruppen.length) return 'Die Zahl der Gruppen muss gleich bleiben.';
  if (!neu.every((g) => Array.isArray(g) && g.length >= 2 && g.length <= 16 && g.every((x) => typeof x === 'string'))) return 'Jede Gruppe braucht mindestens zwei Teilnehmer.';
  const flach = neu.flat();
  const alt = k.gruppen.flatMap((g) => g.mitglieder);
  if (new Set(flach).size !== flach.length || !gleicheMenge(flach, alt)) return 'Die Teilnehmer müssen dieselben bleiben.';
  if (wegfallendeGruppenspiele(k, neu).some(festgelegt)) return 'Wer schon gespielt hat oder gerade an einem Tisch steht, bleibt in seiner Gruppe.';
  return null;
}

function gruppenAendern(k: KonkurrenzZustand, neu: string[][]) {
  for (const s of wegfallendeGruppenspiele(k, neu)) delete k.spiele[s.id];
  k.reihenfolge = k.reihenfolge.filter((id) => k.spiele[id]);
  let index = Math.max(-1, ...Object.values(k.spiele).map((s) => s.index)) + 1;
  const vorhanden = gruppenPaarungen(k);
  neu.forEach((m, nr) => {
    const g = k.gruppen[nr]!;
    if (!gleicheMenge(g.mitglieder, m) || g.mitglieder.some((x, i) => m[i] !== x)) g.los = leer();
    g.mitglieder = [...m];
    // fehlende Paarungen in der Reihenfolge des Rundenplans ergänzen
    rundenplan(m.length).forEach((runde, r) => {
      for (const [x, y] of runde) {
        const a = m[x]!;
        const b = m[y]!;
        if (vorhanden.has(`${nr}|${a}|${b}`)) continue;
        gruppenSpielAnlegen(k, nr, a, b, r + 1, index++);
      }
    });
  });
  if (k.einst.modus === 'gruppen_ko') k.auslosungKo = null; // Endrunde muss neu ausgelost werden
}

/**
 * Nachmeldung nach dem Start: Gruppen – neue Spiele gegen alle der Gruppe; K.-o. – auf einen
 * Freilos-Platz; Schweizer/Cup/Kaiser – spielt ab der nächsten Runde mit. null = in Ordnung.
 */
function nachmelden(k: KonkurrenzZustand, id: string, d: Record<string, unknown>): string | null {
  if (k.status === 'beendet') return `„${k.einst.name}“ ist schon beendet.`;
  if (istRundenModus(k.einst.modus)) {
    k.gruppen[0]!.mitglieder.push(id);
    k.meldungen.push(id);
    return null;
  }
  if (k.gestartet.ko) {
    if (erstePhase(k) !== 'ko') return 'Die Endrunde läuft schon – nachmelden geht nur während der Gruppenspiele.';
    const platz = zahl(d.platz, 0, 1023);
    const p = k.auslosungKo!.plaetze;
    if (platz === undefined || platz === null || platz >= p.length || p[platz] !== null) return 'Bitte einen freien Platz (Freilos) im K.-o.-Plan wählen.';
    const neu = [...p];
    neu[platz] = id;
    k.meldungen.push(id);
    const f = koPlaetzePruefen(k, neu);
    if (f) {
      k.meldungen.pop();
      return f;
    }
    k.auslosungKo!.plaetze = neu;
    return null;
  }
  const nr = zahl(d.gruppe, 0, 255);
  const g = nr === undefined || nr === null ? undefined : k.gruppen[nr];
  if (!g) return 'Bitte eine Gruppe für die Nachmeldung wählen.';
  if (g.mitglieder.length >= 16) return 'Die Gruppe ist voll.';
  let index = Math.max(-1, ...Object.values(k.spiele).map((s) => s.index)) + 1;
  const runden = Math.max(1, ...Object.values(k.spiele).filter((s) => s.gruppe === g.nr).map((s) => s.runde));
  // Nachholspiele früh einplanen (kleine Rundennummern), damit der Nachgemeldete aufholt
  g.mitglieder.forEach((x, i) => gruppenSpielAnlegen(k, g.nr, x, id, Math.min(i + 1, runden), index++));
  g.mitglieder.push(id);
  k.meldungen.push(id);
  if (k.einst.modus === 'gruppen_ko') k.auslosungKo = null;
  return null;
}

/* ---------------- Ergebnisse ---------------- */

type Pruefung = string | null;

function ergebnisAnwenden(k: KonkurrenzZustand, s: Spiel, neu: ErgebnisEintrag): Pruefung {
  if (neu.amtlich) {
    s.eintrag = neu;
    s.stand = 'bestaetigt';
    s.alternativen = [];
    s.angefochtenVon = null;
    return null;
  }
  const alt = s.eintrag;
  if (!alt) {
    s.eintrag = neu;
    s.stand = 'eingetragen';
    return null;
  }
  if (alt.amtlich && s.stand === 'bestaetigt') return T.erg.amtlicherEintrag(alt.von) + ' Bitte wende dich an die Turnierleitung.';
  switch (s.stand) {
    case 'eingetragen':
      if (alt.seite === neu.seite) {
        s.eintrag = neu; // eigene Korrektur
      } else if (ergebnisGleich(alt.ergebnis, neu.ergebnis)) {
        s.stand = 'bestaetigt';
      } else {
        s.stand = 'konflikt';
        s.alternativen = [alt, neu];
      }
      return null;
    case 'bestaetigt':
      if (!ergebnisGleich(alt.ergebnis, neu.ergebnis)) {
        s.stand = 'konflikt';
        s.alternativen = [alt, neu];
      }
      return null;
    case 'angefochten':
      if (neu.seite === alt.seite) {
        s.eintrag = neu;
        s.stand = 'eingetragen';
        s.angefochtenVon = null;
      } else {
        s.stand = 'konflikt';
        s.alternativen = [alt, neu];
      }
      return null;
    case 'konflikt': {
      s.alternativen = [...s.alternativen.filter((x) => x.seite !== neu.seite), neu];
      const erste = s.alternativen[0]!;
      if (s.alternativen.every((x) => ergebnisGleich(x.ergebnis, erste.ergebnis))) {
        s.eintrag = erste;
        s.stand = 'bestaetigt';
        s.alternativen = [];
        s.angefochtenVon = null;
      }
      return null;
    }
    default:
      void k;
      return null;
  }
}

/** Würde sich der Sieger ändern, obwohl ein Folgespiel schon ein Ergebnis hat? */
function folgeBlockiert(k: KonkurrenzZustand, s: Spiel, neuerSieger: Seite | null): Pruefung {
  if (s.phase !== 'ko') return null;
  if (s.gewinner === neuerSieger) return null;
  if (abhaengigeMitErgebnis(k, s).length > 0) return 'Das Folgespiel läuft schon oder hat ein Ergebnis. Bitte zuerst dort das Ergebnis bzw. den Aufruf zurücksetzen.';
  return null;
}

/** Bereits aufgerufene oder gewertete K.-o.-Folgespiele, deren Besetzung sich bei einer Fortsetzung ändert. */
export function fortsetzungFolgen(k: KonkurrenzZustand, spiel: Spiel): Spiel[] {
  const gesehen = new Set<string>();
  const betroffen: Spiel[] = [];
  function nachfolgen(s: Spiel) {
    for (const id of [s.weiter?.spiel, s.verliererWeiter?.spiel]) {
      if (!id || gesehen.has(id)) continue;
      gesehen.add(id);
      const f = k.spiele[id];
      if (!f) continue;
      if (f.eintrag || f.ende || f.tisch !== null || Object.keys(k.begegnungen?.[id]?.teile ?? {}).length) betroffen.push(f);
      nachfolgen(f);
    }
  }
  if (spiel.phase === 'ko') nachfolgen(spiel);
  return betroffen;
}

export function gruppenTischSchluessel(konkurrenz: string, gruppe: number): string {
  return `${konkurrenz}/${gruppe}`;
}

export function gruppeBelegung(z: TurnierZustand, konkurrenz: string, gruppe: number): GruppenTischBelegung | null {
  return z.gruppenTische[gruppenTischSchluessel(konkurrenz, gruppe)] ?? null;
}

/**
 * Ab 0.37: Kann diese Gruppe jetzt an einen Tisch? (gleiche Regeln wie das Ereignis gruppe.tisch, ohne Tischwahl)
 * Nicht schon ausgegeben, noch Spiele ohne Ergebnis, kein Spieler gerade aufgerufen, an einem Gruppenzettel oder in Pause.
 */
export function gruppeZuweisbar(z: TurnierZustand, k: KonkurrenzZustand, nr: number, jetzt: string = new Date().toISOString()): boolean {
  const g = k.gruppen[nr];
  if (!g || !k.gestartet.gruppen || istRundenModus(k.einst.modus) || z.abgeschlossen || z.tagEnde || gruppeBelegung(z, k.id, nr)) return false;
  const spiele = Object.values(k.spiele).filter((s) => s.phase === 'gruppen' && s.gruppe === nr);
  if (!spiele.some((s) => s.status === 'offen' && !s.eintrag && !s.ende && s.tisch === null && !!s.a && !!s.b && !s.gesperrt && !s.gestrichen)) return false;
  const mitglieder = new Set(g.mitglieder.flatMap((id) => spielerVon(k, id)));
  for (const s of alleOffenenAufgerufenen(z)) {
    const ks = z.konkurrenzen[s.konkurrenz]!;
    if ([...spielerVon(ks, s.a), ...spielerVon(ks, s.b)].some((id) => mitglieder.has(id))) return false;
  }
  for (const b of Object.values(z.gruppenTische)) {
    const kb = z.konkurrenzen[b.konkurrenz];
    const gb = kb?.gruppen[b.gruppe];
    if (kb && gb && gb.mitglieder.flatMap((m) => spielerVon(kb, m)).some((id) => mitglieder.has(id))) return false;
  }
  return ![...mitglieder].some((id) => inPause(z, id, jetzt));
}

/** Ab 0.37: Ein Gruppenaufruf lässt sich zurücknehmen, solange seit dem Aufruf kein Ergebnis der Gruppe eingetragen wurde. */
export function gruppeAufrufZuruecknehmbar(z: TurnierZustand, k: KonkurrenzZustand, nr: number): boolean {
  const b = gruppeBelegung(z, k.id, nr);
  if (!b) return false;
  const vorher = new Set(b.eintraegeBeiAufruf ?? []);
  return !Object.values(k.spiele).some((s) => s.phase === 'gruppen' && s.gruppe === nr && !!s.eintrag && !vorher.has(s.eintrag.ereignis));
}

/** Dieses Spiel gehört zu einem ausgegebenen Gruppenzettel und wird nicht einzeln aufgerufen. */
export function gruppenSpielGebunden(z: TurnierZustand, s: Spiel): boolean {
  return s.phase === 'gruppen' && s.gruppe !== null && !!gruppeBelegung(z, s.konkurrenz, s.gruppe);
}

export function gruppenTischeBesetzt(z: TurnierZustand): Set<number> {
  return new Set(Object.values(z.gruppenTische).flatMap((b) => b.tische));
}

/**
 * Hält die aktiven Paarungen eines Gruppenzettels nach. Bei zwei Tischen werden nur Spiele desselben
 * Durchgangs parallel ausgegeben; der nächste Durchgang beginnt, wenn beide vorherigen Ergebnisse vorliegen.
 */
export function gruppenTischeAktualisieren(z: TurnierZustand): void {
  for (const b of Object.values(z.gruppenTische)) {
    const k = z.konkurrenzen[b.konkurrenz];
    const g = k?.gruppen[b.gruppe];
    if (!k || !g) continue;
    const spiele = k.reihenfolge
      .map((id) => k.spiele[id]!)
      .filter((s) => s.phase === 'gruppen' && s.gruppe === b.gruppe)
      .sort((a, c) => a.runde - c.runde || a.index - c.index);
    for (const s of spiele) {
      if (s.tisch === null || (!s.eintrag && s.status === 'offen')) continue;
      s.ende ??= { zeit: s.eintrag?.zeit ?? b.seit, tisch: s.tisch, tisch2: null, gruppe: true };
      s.tisch = null;
      s.tisch2 = null;
    }
    const aktiv = spiele.filter((s) => s.tisch !== null && s.status === 'offen' && !s.eintrag);
    const offen = spiele.filter((s) => s.status === 'offen' && !s.eintrag && !s.ende && s.tisch === null && s.a && s.b && !s.gesperrt && !s.gestrichen);
    const runde = aktiv[0]?.runde ?? offen[0]?.runde ?? null;
    if (runde === null) continue;
    const waehlbar = offen.filter((s) => s.runde === runde);
    for (let i = aktiv.length; i < b.tische.length && waehlbar.length; i++) {
      const s = waehlbar.shift()!;
      s.tisch = b.tische[i]!;
      s.tisch2 = null;
      s.aufgerufen ??= b.seit;
      s.gestartet ??= b.seit;
    }
  }
}

export function freieTischeFuerFortsetzung(z: TurnierZustand): number[] {
  const belegt = gruppenTischeBesetzt(z);
  for (const s of alleOffenenAufgerufenen(z)) {
    if (s.tisch !== null) belegt.add(s.tisch);
    if (s.tisch2 != null) belegt.add(s.tisch2);
  }
  // Ohne explizite Tischzahl zeigt die Tischansicht ebenfalls mindestens Tisch 1 (Schnellspiel).
  const anzahl = z.tische ?? Math.max(1, ...z.tischeGesperrt);
  return Array.from({ length: anzahl }, (_, i) => i + 1).filter(t => !belegt.has(t) && !z.tischeGesperrt.includes(t));
}

const berlinDatum = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });

export function nachTurnierende(enddatum: string | null, zeit: string): boolean {
  const datum = new Date(zeit);
  return enddatum !== null && Number.isFinite(datum.getTime()) && berlinDatum.format(datum) > enddatum;
}

/** Konkurrenztage nur im angegebenen mehrtägigen Zeitraum; sonst gilt das Turnierdatum. */
function konkurrenzTageBegrenzen(z: TurnierZustand): void {
  const mehrtaegig = !!z.datum && !!z.enddatum && z.enddatum > z.datum;
  for (const k of Object.values(z.konkurrenzen)) {
    const tag = k.einst.tag;
    k.einst.tag = mehrtaegig && tag && tag >= z.datum! && tag <= z.enddatum! ? tag : null;
  }
}

export function fristgebundeneAktion(art: string): boolean {
  return art === ART.spielErgebnis || art === ART.spielFortgesetzt || art === ART.spielAbgebrochen || art === ART.stationSatz || art === ART.stationErgebnis || art === ART.stationStart || art === ART.stationPause || art === ART.stationPauseEnde || art === ART.spielAufgerufen || art === ART.phaseGestartet;
}

/* ---------------- Ereignisse anwenden ---------------- */

export function anwenden(z: TurnierZustand, e: LokalesEreignis): TurnierZustand {
  z.anzahlEreignisse++;
  const d = (e.daten ?? {}) as Record<string, unknown>;
  const warnen = (t: string) =>
    z.warnungen.push({
      ereignis: e.id,
      text: t,
      zeit: e.zeit,
      von: e.autor?.name ?? '',
    });
  const leitung = istLeitung(e.autor, e.status);
  const aufgaben = leitung ? ALLE_AUFGABEN : aufgabenVon(e.autor);
  const nurLeitung = (): boolean => {
    if (leitung) return true;
    warnen(`Nur die Turnierleitung darf das (${e.art}).`);
    return false;
  };
  const konkurrenz = (): KonkurrenzZustand | null => {
    const k = typeof d.konkurrenz === 'string' ? z.konkurrenzen[d.konkurrenz] : undefined;
    if (!k) warnen('Konkurrenz nicht gefunden.');
    return k ?? null;
  };

  if (fristgebundeneAktion(e.art) && nachTurnierende(z.enddatum, e.empfangen ?? e.zeit)) {
    warnen('Das Turnier ist beendet. Für neue Spiele bitte das Enddatum verlängern.');
    return z;
  }

  switch (e.art) {
    case ART.turnierAngelegt:
    case ART.turnierUmbenannt: {
      if (e.art === ART.turnierUmbenannt && !nurLeitung()) break;
      if (e.art === ART.turnierUmbenannt && typeof d.datum === 'string' && z.enddatum && d.datum > z.enddatum) {
        warnen('Das Startdatum darf nicht nach dem Enddatum liegen.');
        break;
      }
      if (typeof d.name === 'string') z.name = d.name;
      if (typeof d.datum === 'string' || d.datum === null) z.datum = d.datum as string | null;
      konkurrenzTageBegrenzen(z);
      break;
    }
    case ART.turnierAbgeschlossen:
      if (!nurLeitung()) break;
      if (Object.values(z.konkurrenzen).some(wertungVorlaeufig)) {
        warnen('Vor dem Abschluss alle strittigen Spiele entscheiden.');
        break;
      }
      z.abgeschlossen = true;
      z.abgeschlossenAm = e.empfangen ?? e.zeit;
      break;
    case ART.turnierWiedereroeffnet:
      z.abgeschlossen = false;
      z.abgeschlossenAm = null;
      break;
    case ART.testNotiz: {
      if (typeof d.text === 'string') {
        z.notizen.push({
          id: e.id,
          text: d.text,
          von: e.autor?.name ?? '',
          zeit: e.zeit,
          bestaetigt: e.status !== 'ausstehend',
        });
      }
      break;
    }

    case ART.turnierDaten: {
      if (!nurLeitung()) break;
      if ('vereinsvorgabe' in d) {
        const v = vereinsVorgabeLesen(d.vereinsvorgabe);
        if (v) z.vereinsvorgaben = vorgabeErsetzen(z.vereinsvorgaben ?? [], v);
      }
      if (d.enddatum === null || (typeof d.enddatum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.enddatum) && Number.isFinite(Date.parse(d.enddatum)) && new Date(d.enddatum).toISOString().startsWith(d.enddatum) && (!z.datum || d.enddatum >= z.datum))) z.enddatum = d.enddatum;
      const ort = text(d.ort, 120);
      if (ort !== undefined) z.ort = ort;
      const t = zahl(d.tische, 1, 200);
      if (t !== undefined) z.tische = t;
      // Ab 08.12.2026: Beleg-Automatik an allen Tischen ein- (true) oder ausschalten (false)
      if (typeof d.autoAlle === 'boolean') {
        // ohne festgelegte Tischzahl alle möglichen Tische (höchstens 200)
        const n = Math.min(200, z.tische ?? 200);
        z.tischAutomatikAus = d.autoAlle ? [] : Array.from({ length: n }, (_, i) => i + 1);
      }
      const autoTisch = zahl(d.autoTisch, 1, 200);
      if (autoTisch && typeof d.autoAktiv === 'boolean') {
        z.tischAutomatikAus = z.tischAutomatikAus.filter(n => n !== autoTisch);
        if (!d.autoAktiv) z.tischAutomatikAus.push(autoTisch);
      }
      if ((d.turniertag === 'beenden' || d.turniertag === 'starten') && ISO_UTC.test(e.zeit) && !zukunftsZeit(e)) {
        if (d.turniertag === 'beenden' && !z.tagEnde) {
          if (alleOffenenAufgerufenen(z).length) warnen('Vor dem Tagesende alle laufenden Spiele beenden und Aufrufe zurücknehmen.');
          else z.tagEnde = e.zeit;
        } else if (d.turniertag === 'starten' && z.tagEnde && e.zeit >= z.tagEnde) {
          z.tagStart = e.zeit;
          z.tagEnde = null;
          for (const id of Object.keys(z.stationsPausen)) stationsPauseBeenden(z, id, Date.parse(e.zeit));
          z.pausen = leer();
          z.pauseSeit = leer();
        }
      }

      if (typeof d.verfuegbarSpieler === 'string' && z.spieler[d.verfuegbarSpieler] && !z.spieler[d.verfuegbarSpieler]!.begleitung) {
        const id = d.verfuegbarSpieler;
        const ab = d.verfuegbarAb;
        if (ab === null) delete z.verfuegbarAb[id];
        else if (typeof ab === 'string' && ISO_UTC.test(ab) && Number.isFinite(Date.parse(ab)) && ab > e.zeit) z.verfuegbarAb[id] = ab;
        else warnen('Bitte eine gültige Verfügbarkeit in der Zukunft angeben.');
      }

      if (Array.isArray(d.angaben)) z.angaben = ALLE_ANGABEN.filter((a) => (d.angaben as unknown[]).includes(a));
      const vo = veroeffentlichungLesen(d.veroeffentlichung);
      if (vo) z.veroeffentlichung = vo;
      if (d.namen === 'voll' || d.namen === 'kurz') z.namen = d.namen;
      if (typeof d.jugend === 'boolean') z.jugend = d.jugend;
      if (typeof d.checkinPflicht === 'boolean') z.checkinPflicht = d.checkinPflicht;
      if (typeof d.startgeldKassieren === 'boolean') z.startgeldKassieren = d.startgeldKassieren;
      if ('tischplan' in d) {
        const plan = tischplanLesen(d.tischplan);
        if (plan !== undefined) z.tischplan = plan;
      }
      if (typeof d.appWertung === 'boolean' || d.appWertung === null) z.appWertung = d.appWertung as boolean | null;
      const pause = zahl(d.pause, 0, 60);
      if (pause !== undefined && pause !== null) z.pause = pause;
      // nur ganze Zahlen aus der Liste (wie PHP in_array strikt / Java alsGanzzahl)
      if (Number.isInteger(d.pauseKontingent) && (PAUSE_KONTINGENT_WAHL as readonly unknown[]).includes(d.pauseKontingent)) z.pauseKontingent = d.pauseKontingent as number;
      if (Number.isInteger(d.pauseSperre) && (PAUSE_SPERRE_WAHL as readonly unknown[]).includes(d.pauseSperre)) z.pauseSperre = d.pauseSperre as number;
      if (d.beginn === null || (typeof d.beginn === 'string' && UHRZEIT_MUSTER.test(d.beginn))) z.beginn = d.beginn;
      const sm = zahl(d.satzMinuten, 2, 15);
      if (sm !== undefined) z.satzMinuten = sm;
      if ('kasse' in d) z.kasse = kasseLesen(d.kasse, z.kasse);
      if ('konkurrenzarten' in d) z.konkurrenzarten = auswahlLesen(d.konkurrenzarten, z.konkurrenzarten);
      if ('wertung' in d) z.wertung = wertungLesen(d.wertung, z.wertung);
      if ('klassenVorgabe' in d) z.klassenVorgabe = klassenVorgabeLesen(d.klassenVorgabe, z.klassenVorgabe);
      // Einmalig: lässt sich nicht zurücksetzen (auch nicht per Rückgängig), damit kein Turnier doppelt zählt
      if (typeof d.wertungUebernommen === 'string' && d.wertungUebernommen.length <= 40 && !z.wertungUebernommen) z.wertungUebernommen = d.wertungUebernommen;
      // „Ergebnisse veröffentlichen“: Abweichungen der Konkurrenzen zurücknehmen
      if (d.alleKonkurrenzen === true) for (const k of Object.values(z.konkurrenzen)) k.einst.veroeffentlichung = null;
      konkurrenzTageBegrenzen(z);
      break;
    }

    case ART.spielerAngelegt: {
      if (!nurLeitung()) break;
      const id = typeof d.id === 'string' && ID_MUSTER.test(d.id) ? d.id : undefined;
      const daten = spielerDatenLesen(d);
      if (!id || z.spieler[id] || (!daten.vorname && !daten.nachname)) {
        warnen('Spieler konnte nicht angelegt werden.');
        break;
      }
      z.spieler[id] = { id, vorname: '', nachname: '', verein: '', ...daten };
      z.spielerReihe.push(id);
      break;
    }
    case ART.spielerGeaendert: {
      if (!nurLeitung()) break;
      const sp = typeof d.id === 'string' ? z.spieler[d.id] : undefined;
      if (!sp) {
        warnen('Spieler nicht gefunden.');
        break;
      }
      Object.assign(sp, spielerDatenLesen(d));
      break;
    }
    case ART.spielerEntfernt: {
      if (!nurLeitung()) break;
      const id = typeof d.id === 'string' ? d.id : '';
      if (!z.spieler[id]) break;
      const inBetrieb = Object.values(z.konkurrenzen).find((k) => begonnen(k) && teilnehmerVon(k, id));
      if (inBetrieb) {
        warnen(`Spieler spielt schon in „${inBetrieb.einst.name}“ und kann nicht entfernt werden.`);
        break;
      }
      for (const k of Object.values(z.konkurrenzen)) {
        const paare = Object.values(k.paare).filter((p) => p.spieler.includes(id)).map((p) => p.id);
        for (const pid of paare) delete k.paare[pid];
        for (const m of Object.values(k.mannschaften)) {
          m.spieler = m.spieler.filter((x) => x !== id);
          if (m.fuehrer === id) m.fuehrer = null;
          if (!m.spieler.length) paare.push(m.id);
        }
        for (const mid of paare) delete k.mannschaften[mid];
        k.meldungen = k.meldungen.filter((x) => x !== id && !paare.includes(x));
        if (k.setzliste) k.setzliste = k.setzliste.filter((x) => x !== id && !paare.includes(x));
      }
      delete z.spieler[id];
      z.spielerReihe = z.spielerReihe.filter((x) => x !== id);
      break;
    }

    case ART.konkurrenzAngelegt: {
      if (!nurLeitung()) break;
      const id = typeof d.id === 'string' && ID_MUSTER.test(d.id) ? d.id : undefined;
      if (!id || z.konkurrenzen[id]) {
        warnen('Konkurrenz konnte nicht angelegt werden.');
        break;
      }
      const einst = einstellungenLesen(d.einst, standardEinstellungen('Konkurrenz'));
      z.konkurrenzen[id] = neueKonkurrenz(id, einst);
      z.konkurrenzReihe.push(id);
      konkurrenzTageBegrenzen(z);
      break;
    }
    case ART.konkurrenzGeaendert: {
      if (!nurLeitung()) break;
      const k = typeof d.id === 'string' ? z.konkurrenzen[d.id] : undefined;
      if (!k) {
        warnen('Konkurrenz nicht gefunden.');
        break;
      }
      const neu = einstellungenLesen(d.einst, k.einst);
      if (begonnen(k)) {
        const fest = FEST_NACH_START.filter((f) => JSON.stringify(neu[f]) !== JSON.stringify(k.einst[f]));
        if (fest.length) warnen('Nach dem Start lassen sich Spielsystem, Sätze, Eingabe und Setzung nicht mehr ändern.');
        for (const f of fest) (neu as unknown as Record<string, unknown>)[f] = k.einst[f];
        if (k.gestartet.ko) {
          neu.platz3 = k.einst.platz3;
          neu.trostrunde = k.einst.trostrunde;
          neu.finaleWiederholung = k.einst.finaleWiederholung;
          neu.endrunde = k.einst.endrunde;
          neu.aufsteiger = k.einst.aufsteiger;
          neu.vorrundeUebernehmen = k.einst.vorrundeUebernehmen;
          neu.plaetze5bis8 = k.einst.plaetze5bis8;
        }
      }
      if (neu.art !== k.einst.art && (k.meldungen.length || Object.keys(k.paare).length)) {
        warnen('Einzel/Doppel lässt sich nur ohne Meldungen umstellen.');
        neu.art = k.einst.art;
      }
      // Ab 0.24: Ändert sich vor dem Start, was die Auslosung bestimmt, gilt sie nicht mehr – neu auslosen
      if (!begonnen(k) && (k.auslosungGruppen || k.auslosungKo) && BESTIMMT_AUSLOSUNG.some((f) => JSON.stringify(neu[f]) !== JSON.stringify(k.einst[f]))) {
        k.auslosungGruppen = null;
        k.auslosungKo = null;
        k.auslosungVerworfen = true;
      }
      k.einst = neu;
      konkurrenzTageBegrenzen(z);
      statusAktualisieren(k);
      break;
    }
    case ART.konkurrenzEntfernt: {
      if (!nurLeitung()) break;
      const k = typeof d.id === 'string' ? z.konkurrenzen[d.id] : undefined;
      if (!k) break;
      if (Object.values(k.spiele).some((s) => s.eintrag)) {
        warnen('Die Konkurrenz hat schon Ergebnisse und kann nicht gelöscht werden.');
        break;
      }
      delete z.konkurrenzen[k.id];
      z.konkurrenzReihe = z.konkurrenzReihe.filter((x) => x !== k.id);
      break;
    }

    case ART.teilnehmerGemeldet: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      const id = typeof d.id === 'string' ? d.id : '';
      if (!k) break;
      if (k.einst.art !== 'einzel') {
        warnen(k.einst.art === 'mannschaft' ? 'Hier werden Mannschaften gemeldet.' : 'Im Doppel werden Paare gemeldet.');
        break;
      }
      if (!z.spieler[id]) {
        warnen('Spieler nicht gefunden.');
        break;
      }
      if (k.meldungen.includes(id)) break;
      if (begonnen(k)) {
        const f = nachmelden(k, id, d);
        if (f) warnen(f);
        statusAktualisieren(k);
        break;
      }
      k.meldungen.push(id);
      break;
    }
    case ART.paarGemeldet: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      const id = typeof d.id === 'string' && /^p-[A-Za-z0-9-]{4,38}$/.test(d.id) ? d.id : undefined;
      const sp = Array.isArray(d.spieler) ? d.spieler.filter((x): x is string => typeof x === 'string') : [];
      if (k.einst.art === 'einzel' || k.einst.art === 'mannschaft') {
        warnen(k.einst.art === 'einzel' ? 'Diese Konkurrenz ist ein Einzel.' : 'In dieser Konkurrenz werden Mannschaften gemeldet.');
        break;
      }
      if (!id || k.paare[id] || sp.length !== 2 || sp[0] === sp[1] || !z.spieler[sp[0]!] || !z.spieler[sp[1]!]) {
        warnen('Paar konnte nicht gemeldet werden.');
        break;
      }
      const belegt = sp.find((x) => teilnehmerVon(k, x));
      if (belegt) {
        warnen(`${z.spieler[belegt]!.vorname} ${z.spieler[belegt]!.nachname} ist in „${k.einst.name}“ schon gemeldet.`);
        break;
      }
      if (begonnen(k)) {
        k.paare[id] = { id, spieler: [sp[0]!, sp[1]!] };
        const f = nachmelden(k, id, d);
        if (f) {
          delete k.paare[id];
          warnen(f);
        }
        statusAktualisieren(k);
        break;
      }
      // Mixed (Frau + Mann) prüft die Oberfläche vor dem Senden: Die Berechnung darf keine Angaben
      // benutzen, die Zuschauer und Spieler aus Datenschutzgründen nicht bekommen (Geschlecht, Jahrgang),
      // sonst käme auf ihren Geräten ein anderer Stand heraus.
      k.paare[id] = { id, spieler: [sp[0]!, sp[1]!] };
      k.meldungen.push(id);
      break;
    }
    case ART.mannschaftGemeldet: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      const f = mannschaftMelden(z, k, d);
      if (f) warnen(f);
      statusAktualisieren(k);
      break;
    }
    case ART.mannschaftAufgestellt: {
      const k = konkurrenz();
      if (!k) break;
      const f = aufstellen(z, k, e, d, leitung, aufgaben);
      if (f) warnen(f);
      statusAktualisieren(k);
      break;
    }
    case ART.mannschaftLos: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      const s = typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      if (!istMannschaft(k) || !s || s.phase !== 'ko' || (d.sieger !== s.a && d.sieger !== s.b) || !begegnungAuswerten(k, s).losNoetig) {
        warnen('Losentscheid nicht möglich.');
        break;
      }
      begegnungDaten(k, s.id).los = d.sieger as string;
      statusAktualisieren(k);
      break;
    }
    case ART.teilnehmerAbgemeldet: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      const id = typeof d.id === 'string' ? d.id : '';
      if (!k || !k.meldungen.includes(id)) break;
      if (!begonnen(k)) {
        k.meldungen = k.meldungen.filter((x) => x !== id);
        if (k.setzliste) k.setzliste = k.setzliste.filter((x) => x !== id);
        delete k.paare[id];
        delete k.mannschaften[id];
        break;
      }
      if (!k.rueckzuege.some((r) => r.teilnehmer === id)) {
        if (istPlatzModus(k.einst.modus) && k.gestartet.gruppen && !k.gestartet.ko &&
            vorrundenGruppen(k).every((g) => gruppenTabelleVon(k, g.nr).fertig)) {
          (k.vorHauptrunde ??= []).push(id);
        }
        k.rueckzuege.push({
          teilnehmer: id,
          phase: k.gestartet.ko ? 'ko' : 'gruppen',
          zeit: e.zeit,
          nr: k.rueckzuege.length,
        });
      }
      statusAktualisieren(k);
      break;
    }
    case ART.teilnehmerZurueck: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      const id = typeof d.id === 'string' ? d.id : '';
      if (!k) break;
      const f = rueckzugZuruecknehmenPruefen(k, id);
      if (f) {
        warnen(f);
        break;
      }
      k.vorHauptrunde = k.vorHauptrunde?.filter((x) => x !== id);
      k.rueckzuege = k.rueckzuege.filter((r) => r.teilnehmer !== id);
      statusAktualisieren(k);
      break;
    }
    case ART.spielerErsetzt: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      const f = ersetzen(z, k, d, e.zeit);
      if (f) warnen(f);
      statusAktualisieren(k);
      break;
    }
    case ART.setzliste: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      if (begonnen(k)) {
        warnen('Nach dem Start lässt sich die Setzliste nicht mehr ändern.');
        break;
      }
      if (Array.isArray(d.liste)) {
        const neu = d.liste.filter((x): x is string => typeof x === 'string' && k.meldungen.includes(x));
        // Ab 0.24: Neue Setzliste nach der Auslosung (manuelle Setzung) → Auslosung neu
        if (k.einst.setzung === 'manuell' && (k.auslosungGruppen || k.auslosungKo) && JSON.stringify(neu) !== JSON.stringify(k.setzliste ?? [])) {
          k.auslosungGruppen = null;
          k.auslosungKo = null;
          k.auslosungVerworfen = true;
        }
        k.setzliste = neu;
      }
      break;
    }

    case ART.auslosung: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      const zufall = typeof d.zufall === 'number' ? d.zufall : 0;
      if (d.phase === 'gruppen') {
        if (erstePhase(k) === 'ko' || k.gestartet.gruppen) {
          warnen('Die Gruppen lassen sich jetzt nicht mehr auslosen.');
          break;
        }
        const g = Array.isArray(d.gruppen) ? d.gruppen : null;
        const flach = g?.flat() ?? [];
        if (
          !g ||
          !g.every((x) => Array.isArray(x) && x.length >= 1 && x.every((y) => typeof y === 'string')) ||
          new Set(flach).size !== flach.length ||
          !flach.every((x) => k.meldungen.includes(x as string))
        ) {
          warnen('Ungültige Gruppenauslosung.');
          break;
        }
        if (istRundenModus(k.einst.modus) && g.length !== 1) {
          warnen('Beim Schweizer System und Kaiserturnier gibt es nur eine Startliste.');
          break;
        }
        k.auslosungGruppen = { zufall, gruppen: g as string[][] };
        delete k.auslosungVerworfen;
      } else if (d.phase === 'ko') {
        if (k.gestartet.ko || (k.einst.modus === 'gruppen_ko' && !k.gestartet.gruppen) || !mitKo(k.einst.modus)) {
          warnen('Der K.-o.-Baum lässt sich jetzt nicht auslosen.');
          break;
        }
        const p = Array.isArray(d.plaetze) ? d.plaetze : null;
        const ids = (p ?? []).filter((x): x is string => typeof x === 'string');
        const groesse = p?.length ?? 0;
        if (
          !p ||
          groesse < 2 ||
          (groesse & (groesse - 1)) !== 0 ||
          !p.every((x) => x === null || typeof x === 'string') ||
          new Set(ids).size !== ids.length ||
          !ids.every((x) => k.meldungen.includes(x))
        ) {
          warnen('Ungültige K.-o.-Auslosung.');
          break;
        }
        k.auslosungKo = { zufall, plaetze: p as (string | null)[] };
        delete k.auslosungVerworfen;
      }
      break;
    }
    case ART.phaseGestartet: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      if (d.phase === 'gruppen') {
        if (k.gestartet.gruppen || erstePhase(k) === 'ko') break;
        if (!auslosungAktuell(k)) {
          warnen('Die Auslosung passt nicht zu den Meldungen – bitte neu auslosen.');
          break;
        }
        if (istRundenModus(k.einst.modus)) {
          k.gruppen = [{ nr: 0, mitglieder: [...k.auslosungGruppen!.gruppen[0]!], los: leer() }];
          k.reihenfolge.push(...ersteRundeAnlegen(k));
        } else gruppenAnlegen(k);
        k.gestartet.gruppen = true;
      } else if (d.phase === 'ko' && istPlatzModus(k.einst.modus)) {
        if (k.gestartet.ko || !k.gestartet.gruppen) break;
        const plan = platzGruppenBilden(k, d.rueckzugUebergang === 'vakanz');
        if (!plan.ok) {
          warnen(plan.grund);
          break;
        }
        // Das Gerät schickt die Einteilung mit; sie muss zu den Tabellen passen (alle Geräte rechnen gleich)
        const gesendet = Array.isArray(d.gruppen) ? (d.gruppen as unknown[]) : null;
        const passt =
          !!gesendet &&
          gesendet.length === plan.gruppen.length &&
          plan.gruppen.every((g, i) => {
            const x = gesendet[i];
            return Array.isArray(x) && x.length === g.mitglieder.length && x.every((y, j) => y === g.mitglieder[j]);
          });
        if (!passt) {
          warnen('Die Platzierungsgruppen passen nicht mehr zu den Tabellen der Vorrunde – bitte neu starten.');
          break;
        }
        if (d.rueckzugUebergang === 'vakanz') {
          for (const r of k.rueckzuege) if (k.vorHauptrunde?.includes(r.teilnehmer)) r.phase = 'ko';
        }
        platzGruppenAnlegen(k, plan.gruppen);
        k.gestartet.ko = true;
      } else if (d.phase === 'ko') {
        if (k.gestartet.ko || !mitKo(k.einst.modus) || !k.auslosungKo) break;
        if (erstePhase(k) === 'ko' && !auslosungAktuell(k)) {
          warnen('Die Auslosung passt nicht zu den Meldungen – bitte neu auslosen.');
          break;
        }
        k.reihenfolge.push(...koAnlegen(k));
        if (k.einst.plaetze5bis8 && k.gestartet.gruppen && k.einst.modus === 'gruppen_ko') {
          const ranglisten = vorrundenGruppen(k).map((g) => gruppenTabelleVon(k, g.nr).zeilen.filter((r) => !r.zurueckgezogen).map((r) => r.id));
          k.reihenfolge.push(...platzSpieleAnlegen(k, ranglisten));
        }
        k.gestartet.ko = true;
      }
      statusAktualisieren(k);
      break;
    }
    case ART.phaseZurueck: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      const phase = d.phase === 'ko' ? 'ko' : 'gruppen';
      if (phase === 'gruppen' && k.gestartet.ko) {
        warnen('Bitte zuerst die Endrunde zurücknehmen.');
        break;
      }
      const platzRunde = istPlatzModus(k.einst.modus) && phase === 'ko';
      const spiele = Object.values(k.spiele).filter((s) => (platzRunde ? inEndrunde(k, s) : s.phase === phase && !(istPlatzModus(k.einst.modus) && inEndrunde(k, s))));
      if (spiele.some((s) => s.eintrag || (istMannschaft(k) && Object.keys(k.begegnungen[s.id]?.teile ?? {}).length))) {
        warnen('Es gibt schon Ergebnisse – der Start lässt sich nicht mehr zurücknehmen.');
        break;
      }
      for (const s of spiele) {
        delete k.spiele[s.id];
        delete k.begegnungen[s.id];
      }
      k.reihenfolge = k.reihenfolge.filter((id) => k.spiele[id]);
      k.gestartet[phase] = false;
      if (phase === 'gruppen') k.gruppen = [];
      if (platzRunde) k.gruppen = k.gruppen.filter((g) => typeof g.platzAb !== 'number');
      if (phase === 'ko' && k.einst.modus === 'gruppen_ko') k.auslosungKo = null;
      if (platzRunde) for (const r of k.rueckzuege) {
        if (k.vorHauptrunde?.includes(r.teilnehmer)) r.phase = 'gruppen';
      }
      if (phase === 'gruppen') delete k.vorHauptrunde;
      k.rueckzuege = k.rueckzuege.filter((r) => r.phase !== phase);
      statusAktualisieren(k);
      break;
    }
    case ART.gruppeLos: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      const g = k && typeof d.gruppe === 'number' ? k.gruppen[d.gruppe] : undefined;
      const reihe = Array.isArray(d.reihenfolge) ? d.reihenfolge.filter((x): x is string => typeof x === 'string') : [];
      if (!g || reihe.length < 2 || !reihe.every((x) => g.mitglieder.includes(x))) {
        if (k) warnen('Ungültiger Losentscheid.');
        break;
      }
      g.los[[...reihe].sort().join('|')] = reihe;
      break;
    }

    case ART.auslosungGeaendert: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      if (!k) break;
      if (d.phase === 'ko') {
        const p = Array.isArray(d.plaetze) && d.plaetze.every((x) => x === null || typeof x === 'string') ? (d.plaetze as (string | null)[]) : null;
        const alt = k.auslosungKo?.plaetze ?? [];
        const f = !p
          ? 'Ungültiger K.-o.-Plan.'
          : p.filter((x) => x === null).length !== alt.filter((x) => x === null).length || !gleicheMenge(p.filter((x): x is string => !!x), alt.filter((x): x is string => !!x))
            ? 'Beim Ändern des K.-o.-Plans bleiben die Teilnehmer dieselben.'
            : koPlaetzePruefen(k, p);
        if (f) {
          warnen(f);
          break;
        }
        k.auslosungKo!.plaetze = [...p!];
      } else {
        const g = Array.isArray(d.gruppen) ? (d.gruppen as string[][]) : [];
        const f = gruppenAenderungPruefen(k, g);
        if (f) {
          warnen(f);
          break;
        }
        gruppenAendern(k, g);
      }
      statusAktualisieren(k);
      break;
    }
    case ART.spielGeplant: {
      if (!nurLeitung()) break;
      const k = konkurrenz();
      const s = k && typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      if (!k) break;
      if (!s) {
        warnen('Spiel nicht gefunden.');
        break;
      }
      if (s.status !== 'offen' && s.status !== 'wartet') {
        warnen('Nur offene Spiele lassen sich planen.');
        break;
      }
      const tisch = zahl(d.tisch, 1, 200) ?? null;
      const zeit = typeof d.zeit === 'string' && UHRZEIT_MUSTER.test(d.zeit) ? d.zeit : null;
      s.plan = tisch !== null || zeit !== null ? { tisch, zeit } : null;
      break;
    }

    case ART.tischGesperrt: {
      if (!nurLeitung()) break;
      const nr = zahl(d.nr, 1, 200);
      if (!nr) break;
      z.tischeGesperrt = d.gesperrt === true ? [...new Set([...z.tischeGesperrt, nr])].sort((a, b) => a - b) : z.tischeGesperrt.filter((x) => x !== nr);
      break;
    }
    case ART.tischKonkurrenz: {
      if (!nurLeitung()) break;
      const nr = zahl(d.tisch, 1, 200);
      if (!nr) break;
      if (d.konkurrenz === null) {
        delete z.tischKonkurrenz[String(nr)];
        break;
      }
      if (typeof d.konkurrenz !== 'string' || !z.konkurrenzen[d.konkurrenz]) {
        warnen('Konkurrenz nicht gefunden.');
        break;
      }
      z.tischKonkurrenz[String(nr)] = d.konkurrenz;
      break;
    }
    case ART.stationPause: {
      if (e.autor?.rolle !== 'helfer' || !hatAufgabe(aufgaben, 'pause') || z.abgeschlossen) { warnen('Pause nicht zulässig.'); break; }
      const id = Array.isArray(d.spieler) && d.spieler.length === 1 && typeof d.spieler[0] === 'string' ? d.spieler[0] : null;
      const von = Date.parse(e.zeit);
      const bis = typeof d.bis === 'string' ? Date.parse(d.bis) : NaN;
      if (!id || !z.spieler[id] || z.spieler[id].begleitung || !Number.isFinite(von) || !Number.isFinite(bis)
          || bis <= von || bis - von > PAUSE_MAX_MINUTEN * 60_000 || zukunftsZeit(e)) { warnen('Pausenmeldung ungültig.'); break; }
      if (inPause(z, id, von)) { warnen('Es läuft bereits eine Pause.'); break; }
      if (alleOffenenAufgerufenen(z).some(s => { const k = z.konkurrenzen[s.konkurrenz]; return !!k && (spielerVon(k,s.a).includes(id) || spielerVon(k,s.b).includes(id)); })) {
        warnen('Du bist bereits aufgerufen. Bitte wende dich an die Turnierleitung.'); break;
      }
      // Ab 08.12.2026: Sperrzeit und Tageskontingent (gleiche Regeln wie auf den Servern)
      const konto = pausenKonto(z, id, von);
      if (konto.gesperrtBis) { warnen(`Eine neue Pause ist erst ab ${uhrzeitBerlin(konto.gesperrtBis)} Uhr möglich.`); break; }
      if (konto.rest !== null && bis - von > konto.rest * 60_000) {
        warnen(konto.rest ? `Heute sind nur noch ${konto.rest} Minuten Pause möglich.` : 'Die Pausenzeit für heute ist aufgebraucht. Bitte wende dich an die Turnierleitung.'); break;
      }
      z.pauseSeit[id] = e.zeit;
      z.pausen[id] = new Date(bis).toISOString();
      (z.stationsPausen[id] ??= []).push({ von: Math.floor(von / 1000) * 1000, bis: Math.floor(bis / 1000) * 1000 });
      break;
    }
    case ART.stationPauseEnde: {
      if (e.autor?.rolle !== 'helfer' || !hatAufgabe(aufgaben, 'pause') || z.abgeschlossen) { warnen('Pausenende nicht zulässig.'); break; }
      const id = Array.isArray(d.spieler) && d.spieler.length === 1 && typeof d.spieler[0] === 'string' ? d.spieler[0] : null;
      const t = Date.parse(e.zeit);
      if (!id || !z.spieler[id] || !Number.isFinite(t) || zukunftsZeit(e)) { warnen('Pausenende ungültig.'); break; }
      if (!inPause(z, id, t)) { warnen('Es läuft keine Pause.'); break; }
      delete z.pausen[id];
      stationsPauseBeenden(z, id, t);
      break;
    }
    case ART.spielerPause:
    case ART.spielerPauseEnde: {
      const spielerId = e.autor?.rolle === 'spieler' ? e.autor.spieler ?? null : null;
      const idsRoh = Array.isArray(d.spieler) ? d.spieler : [];
      const eigeneMannschaft = !!spielerId && idsRoh.length > 0 && idsRoh.every((id) => typeof id === 'string'
        && Object.values(z.konkurrenzen).some((k) => istMannschaft(k)
          && Object.values(k.mannschaften).some((m) => m.fuehrer === spielerId && m.spieler.includes(id))));
      if (e.autor?.rolle === 'spieler' && !eigeneMannschaft) {
        warnen('Pausen trägt die Turnierleitung oder ein Helfer ein.');
        break;
      }
      if (!hatAufgabe(aufgaben, 'pause') && !eigeneMannschaft) {
        warnen('Pausen vergeben die Turnierleitung und Helfer mit der Aufgabe „Spielaufruf“.');
        break;
      }
      const ids = Array.isArray(d.spieler) ? [...new Set(d.spieler.filter((x): x is string => typeof x === 'string' && !!z.spieler[x]))] : [];
      if (!ids.length || !Array.isArray(d.spieler) || d.spieler.length > PAUSE_MAX_SPIELER) {
        warnen('Keine gültigen Spieler für die Pause.');
        break;
      }
      // Mannschaftsführungen dürfen mit der eigenen Kennung ausschließlich die Spieler
      // ihrer aktuell gemeldeten Mannschaften in Pause schicken oder daraus lösen.
      if (zukunftsZeit(e)) {
        warnen('Die Zeit des Eintrags liegt in der Zukunft.');
        break;
      }
      if (e.art === ART.spielerPauseEnde) {
        const t = Date.parse(e.zeit);
        // Kiosk-Pausen kürzt nur die Leitung oder ein Helfer (Zeit vom Gerät; wie Api::pausenKonto)
        const kuerzen = e.autor?.rolle === 'leitung' || e.autor?.rolle === 'helfer';
        for (const id of ids) {
          delete z.pausen[id];
          if (Number.isFinite(t) && kuerzen) stationsPauseBeenden(z, id, t);
        }
        break;
      }
      const von = ISO_UTC.test(e.zeit) ? Date.parse(e.zeit) : NaN;
      const bis = typeof d.bis === 'string' && ISO_UTC.test(d.bis) ? Date.parse(d.bis) : NaN;
      if (!Number.isFinite(von) || !Number.isFinite(bis) || bis <= von || bis - von > PAUSE_MAX_MINUTEN * 60_000) {
        warnen(`Eine Pause dauert höchstens ${PAUSE_MAX_MINUTEN} Minuten.`);
        break;
      }
      const iso = new Date(bis).toISOString();
      for (const id of ids) {
        if (!inPause(z, id, von)) z.pauseSeit[id] = e.zeit;
        z.pausen[id] = iso;
      }
      break;
    }
    case ART.gruppeTisch:
    case ART.gruppeZettelZurueck:
    case ART.gruppeAufrufZurueck: {
      if (!aufgaben.includes('aufruf') || e.autor?.rolle === 'spieler') {
        warnen('Gruppenzettel dürfen nur die Turnierleitung und Helfer mit der Aufgabe „Aufruf“ verwalten.');
        break;
      }
      const k = konkurrenz();
      const nr = zahl(d.gruppe, 0, 255);
      const g = k && nr !== undefined && nr !== null ? k.gruppen[nr] : undefined;
      if (!k || !g || !k.gestartet.gruppen || istRundenModus(k.einst.modus) || z.abgeschlossen || z.tagEnde || zukunftsZeit(e) || !ISO_UTC.test(e.zeit)) {
        warnen('Diese Gruppe kann gerade nicht an einen Tisch gegeben werden.');
        break;
      }
      const key = gruppenTischSchluessel(k.id, g.nr);
      if (e.art === ART.gruppeAufrufZurueck) {
        const b = z.gruppenTische[key];
        if (!b) {
          warnen('Für diese Gruppe ist kein Zettel ausgegeben.');
          break;
        }
        if (!gruppeAufrufZuruecknehmbar(z, k, g.nr)) {
          warnen('Seit dem Gruppenaufruf wurden schon Ergebnisse eingetragen. Bitte stattdessen „Spielzettel zurück“ verwenden.');
          break;
        }
        // Alles, was der Aufruf gesetzt hat, wieder entfernen: Die Gruppe steht wieder zur Wahl.
        for (const s of Object.values(k.spiele)) {
          if (s.phase !== 'gruppen' || s.gruppe !== g.nr || s.eintrag) continue;
          if (s.tisch !== null && b.tische.includes(s.tisch)) {
            s.tisch = null;
            s.tisch2 = null;
          }
          if (s.aufgerufen === b.seit) s.aufgerufen = null;
          if (s.gestartet === b.seit) s.gestartet = null;
        }
        delete z.gruppenTische[key];
        break;
      }
      if (e.art === ART.gruppeZettelZurueck) {
        const b = z.gruppenTische[key];
        if (!b) {
          warnen('Für diese Gruppe ist kein Zettel ausgegeben.');
          break;
        }
        // Ab 0.37: Der Spielzettel kommt erst nach allen Spielen zurück. Alle noch offenen Spiele der Gruppe gelten
        // damit als gespielt und erscheinen bei „Ergebnisse eintragen“ – auch die, die nie einzeln am Tisch standen.
        for (const s of Object.values(k.spiele)) {
          if (s.phase !== 'gruppen' || s.gruppe !== g.nr || s.eintrag || s.status !== 'offen' || s.ende) continue;
          if (!s.a || !s.b || s.gesperrt || s.gestrichen || s.ausVorrunde) continue;
          s.aufgerufen ??= b.seit;
          s.gestartet ??= s.aufgerufen;
          // nie vor dem Aufruf (rückdatierte Rückgabe würde Wartezeiten verfälschen); Gruppenspiel für die Lernstatistik kennzeichnen
          s.ende = { zeit: Date.parse(e.zeit) < Date.parse(b.seit) ? b.seit : e.zeit, tisch: s.tisch ?? b.tische[0]!, tisch2: null, gruppe: true };
          s.tisch = null;
          s.tisch2 = null;
        }
        delete z.gruppenTische[key];
        break;
      }
      const tische = Array.isArray(d.tische) ? d.tische.map((t) => zahl(t, 1, 200)) : [];
      if (z.gruppenTische[key] || (tische.length !== 1 && tische.length !== 2) || tische.some((t) => t === undefined || t === null)
          || new Set(tische).size !== tische.length) {
        warnen('Bitte einen oder zwei freie Tische wählen.');
        break;
      }
      const gewaehlt = tische as number[];
      const belegt = gruppenTischeBesetzt(z);
      for (const s of alleOffenenAufgerufenen(z)) {
        if (s.tisch !== null) belegt.add(s.tisch);
        if (s.tisch2 != null) belegt.add(s.tisch2);
      }
      if (gewaehlt.some((t) => belegt.has(t) || z.tischeGesperrt.includes(t) || (z.tische !== null && t > z.tische))) {
        warnen('Mindestens einer der gewählten Tische ist nicht frei.');
        break;
      }
      const mitglieder = new Set(g.mitglieder.flatMap((id) => spielerVon(k, id)));
      const beschaeftigt = new Set<string>();
      for (const s of alleOffenenAufgerufenen(z)) {
        const ks = z.konkurrenzen[s.konkurrenz]!;
        for (const id of [...spielerVon(ks, s.a), ...spielerVon(ks, s.b)]) beschaeftigt.add(id);
      }
      for (const b of Object.values(z.gruppenTische)) {
        const kb = z.konkurrenzen[b.konkurrenz];
        const gb = kb?.gruppen[b.gruppe];
        if (kb && gb) for (const id of gb.mitglieder.flatMap((m) => spielerVon(kb, m))) beschaeftigt.add(id);
      }
      if ([...mitglieder].some((id) => beschaeftigt.has(id) || inPause(z, id, e.zeit))) {
        warnen('Ein Spieler dieser Gruppe ist noch beschäftigt oder in Pause.');
        break;
      }
      const eintraegeBeiAufruf = Object.values(k.spiele).filter((s) => s.phase === 'gruppen' && s.gruppe === g.nr && !!s.eintrag).map((s) => s.eintrag!.ereignis);
      z.gruppenTische[key] = { konkurrenz: k.id, gruppe: g.nr, tische: gewaehlt, seit: e.zeit, eintraegeBeiAufruf };
      break;
    }

    case ART.spielFortgesetzt: {
      if (!aufgaben.includes('aufruf') || e.autor?.rolle === 'spieler') {
        warnen('Spiele fortsetzen dürfen nur die Turnierleitung und Helfer mit der Aufgabe „Aufruf“.');
        break;
      }
      const k = konkurrenz();
      // Ab 07.12.2026: einzelnes Teilspiel einer Mannschaftsbegegnung fortsetzen (weiterhin nur Leitung)
      const teil = k && typeof d.spiel === 'string' && istMannschaft(k) ? teilAus(d.spiel) : null;
      if (k && teil) {
        if (!nurLeitung()) break;
        const f = teilFortsetzen(z, k, teil.spiel, teil.nr, e, d);
        if (f) warnen(f);
        statusAktualisieren(k);
        break;
      }
      const s = k && typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      // Ab 0.36: nur versehentlich beendet, noch ohne Ergebnis. Start und ursprünglicher Tisch bleiben erhalten.
      if (k && s && !istMannschaft(k) && s.status === 'offen' && s.ende && !s.eintrag) {
        const ende = s.ende;
        const tisch = ende.tisch;
        const tisch2 = ende.tisch2 ?? null;
        const freie = freieTischeFuerFortsetzung(z);
        if (z.abgeschlossen || z.tagEnde || !s.a || !s.b || s.gestrichen || s.gesperrt || !s.gestartet
            || !ISO_UTC.test(e.zeit) || zukunftsZeit(e) || d.tisch !== tisch || d.ergebnisEintrag !== null
            || !Array.isArray(d.folgen) || d.folgen.length > 0) {
          warnen('Dieses Spiel kann nicht fortgesetzt werden.');
          break;
        }
        if (tisch === null || !freie.includes(tisch) || (tisch2 !== null && !freie.includes(tisch2))) {
          warnen('Der ursprüngliche Tisch ist inzwischen anderweitig belegt.');
          break;
        }
        const beteiligt = [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
        // Wie beim Aufruf: Spieler eines ausgegebenen Gruppenzettels sind beschäftigt; Spiele eines Zettels laufen nur über ihn
        const inGruppe = gruppenSpielGebunden(z, s) || Object.values(z.gruppenTische).some((b) => {
          const kb = z.konkurrenzen[b.konkurrenz];
          const gb = kb?.gruppen[b.gruppe];
          return !!kb && !!gb && gb.mitglieder.some((m) => spielerVon(kb, m).some((id) => beteiligt.includes(id)));
        });
        if (inGruppe || beteiligt.some(id => inPause(z, id, Date.parse(e.zeit))) || alleOffenenAufgerufenen(z).some(x => {
          const andere = z.konkurrenzen[x.konkurrenz]!;
          return [...spielerVon(andere, x.a), ...spielerVon(andere, x.b)].some(id => beteiligt.includes(id));
        })) {
          warnen('Teilnehmer sind noch an einem anderen Tisch oder in Pause.');
          break;
        }
        s.ende = null;
        s.tisch = tisch;
        s.tisch2 = tisch2;
        statusAktualisieren(k);
        break;
      }
      if (!nurLeitung()) break;
      if (!k || !s || z.abgeschlossen || z.tagEnde || istMannschaft(k) || !s.a || !s.b || s.gestrichen || s.gesperrt
          || !(s.ende || (s.status === 'gespielt' && s.eintrag)) || (s.eintrag && s.stand !== 'bestaetigt')) {
        warnen('Dieses Spiel kann nicht fortgesetzt werden.'); break;
      }
      if (!ISO_UTC.test(e.zeit) || zukunftsZeit(e) || (s.eintrag?.ereignis ?? null) !== d.ergebnisEintrag) {
        warnen('Der Spielstand hat sich geändert. Bitte neu prüfen.'); break;
      }
      const folgen = fortsetzungFolgen(k, s);
      const erwartet = folgen.map(f => f.id).sort();
      const bestaetigt = Array.isArray(d.folgen) ? [...d.folgen].sort() : [];
      if (JSON.stringify(erwartet) !== JSON.stringify(bestaetigt)) {
        warnen('Die betroffenen Folgespiele müssen erneut bestätigt werden.'); break;
      }
      const tisch = d.tisch === null ? null : zahl(d.tisch, 1, 200);
      if (tisch === undefined || (tisch !== null && !freieTischeFuerFortsetzung(z).includes(tisch))) {
        warnen('Der Tisch steht nicht mehr zur Verfügung.'); break;
      }
      const beteiligt = [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
      if (tisch !== null && (beteiligt.some(id => inPause(z, id, Date.parse(e.zeit)))
          || alleOffenenAufgerufenen(z).some(x => {
            const andere = z.konkurrenzen[x.konkurrenz]!;
            return [...spielerVon(andere, x.a), ...spielerVon(andere, x.b)].some(id => beteiligt.includes(id));
          }))) {
        warnen('Teilnehmer sind noch an einem anderen Tisch oder in Pause.'); break;
      }
      for (const f of folgen) {
        f.eintrag = null;
        f.stand = null;
        f.alternativen = [];
        f.angefochtenVon = null;
        f.ende = null;
        f.aufgerufen = null;
        f.gestartet = null;
        f.tisch = null;
        f.tisch2 = null;
        delete f.stationsSaetze;
        delete f.fortsetzung;
      }
      s.fortsetzung = s.eintrag?.eingabe ?? s.fortsetzung;
      s.eintrag = null;
      s.stand = null;
      s.alternativen = [];
      s.angefochtenVon = null;
      s.ende = null;
      s.aufgerufen = tisch === null ? null : e.zeit;
      s.gestartet = tisch === null ? null : e.zeit;
      s.tisch = tisch;
      s.tisch2 = null;
      statusAktualisieren(k);
      break;
    }
    case ART.stationStart: {
      // Ab 09.12.2026: Start an der Spielfeld-Station. Der Server hat die Kennung geprüft; d.spieler ist gesetzt,
      // wenn eine Spielerkennung (ohne Helferrecht) startete – sie muss zu diesem Spiel gehören.
      const k = konkurrenz();
      if (!k) break;
      const s = typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      if (e.autor?.rolle !== 'helfer' || !aufgaben.includes('ergebnisse') || z.abgeschlossen || !s
          || s.status !== 'offen' || s.tisch === null || s.gestartet || s.eintrag || s.a !== d.a || s.b !== d.b) {
        warnen('Das Spiel ist nicht mehr aufgerufen oder läuft schon.'); break;
      }
      if (typeof d.spieler === 'string' && !seiteVon(k, s, d.spieler) && fuehrungVon(k, s, d.spieler).length === 0) {
        warnen('Diese Spielerkennung gehört nicht zu diesem Spiel.'); break;
      }
      if (zukunftsZeit(e) || !ISO_UTC.test(e.zeit)) { warnen('Die Zeit des Eintrags ist ungültig oder liegt in der Zukunft.'); break; }
      s.gestartet = e.zeit;
      for (const id of [...spielerVon(k, s.a), ...spielerVon(k, s.b)]) {
        if (z.spieler[id] && z.checkin[id] !== true) z.checkin[id] = true;
      }
      break;
    }
    case ART.spielAbgebrochen: {
      if (!aufgaben.includes('aufruf') || e.autor?.rolle === 'spieler') {
        warnen('Spiele abbrechen dürfen nur die Turnierleitung und Helfer mit der Aufgabe „Aufruf“.');
        break;
      }
      const k = konkurrenz();
      const s = k && typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      if (!k || !s || z.abgeschlossen || z.tagEnde || s.status !== 'offen' || s.tisch === null || !s.gestartet
          || s.eintrag || s.ende || s.gestrichen || s.gesperrt || !ISO_UTC.test(e.zeit) || zukunftsZeit(e)) {
        warnen('Nur ein laufendes Spiel ohne Ergebnis kann abgebrochen werden.');
        break;
      }
      if (gruppenSpielGebunden(z, s)) {
        warnen('Dieses Spiel gehört zu einem Gruppenzettel. Bitte den Gruppenzettel zurücknehmen.');
        break;
      }
      s.tisch = null;
      s.tisch2 = null;
      s.aufgerufen = null;
      s.gestartet = null;
      s.schiri = null;
      s.ende = null;
      delete s.stationsSaetze;
      delete s.fortsetzung;
      break;
    }
    case ART.spielGestartet:
    case ART.spielZettelZurueck: {
      const k = konkurrenz();
      if (!k) break;
      const s = typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      if (!s) {
        warnen('Spiel nicht gefunden.');
        break;
      }
      if (!hatAufgabe(aufgaben, 'tischaufruf')) {
        warnen('Start und Spielende tragen die Turnierleitung und Helfer mit der Aufgabe „Spielaufruf“ ein.');
        break;
      }
      if (e.autor?.rolle === 'spieler' && !leitung && (seiteVon(k, s, e.autor.spieler) || fuehrungVon(k, s, e.autor.spieler).length > 0)) {
        warnen('Start und Ende eigener Spiele trägt die Turnierleitung oder ein Helfer ein.');
        break;
      }
      if (s.status !== 'offen' || s.tisch === null) {
        warnen('Das Spiel steht an keinem Tisch.');
        break;
      }
      if (zukunftsZeit(e) || !ISO_UTC.test(e.zeit)) {
        warnen('Die Zeit des Eintrags ist ungültig oder liegt in der Zukunft.');
        break;
      }
      if (e.art === ART.spielGestartet) {
        s.gestartet ??= e.zeit; // zwei Geräte gleichzeitig: der erste Start zählt
        // Erst der tatsächliche Start bestätigt die Anwesenheit. Dieser Zustand wird
        // aus dem Start-Ereignis auf allen Geräten identisch rekonstruiert.
        for (const id of [...spielerVon(k, s.a), ...spielerVon(k, s.b)]) {
          if (z.spieler[id] && z.checkin[id] !== true) z.checkin[id] = true;
        }
        break;
      }
      s.gestartet ??= s.aufgerufen ?? e.zeit;
      // Ab 0.37: Spielende nie vor dem Start (rückdatiert würde die Mindestpause umgangen)
      s.ende = { zeit: Date.parse(e.zeit) < Date.parse(s.gestartet) ? s.gestartet : e.zeit, tisch: s.tisch, tisch2: s.tisch2 ?? null };
      s.tisch = null;
      s.tisch2 = null;
      break;
    }
    case ART.spielAufgerufen:
    case ART.spielAufrufZurueck: {
      const k = konkurrenz();
      if (!k) break;
      const s = typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      if (!s) {
        warnen('Spiel nicht gefunden.');
        break;
      }
      const rolle = e.autor?.rolle ?? (leitung ? 'leitung' : 'zuschauer');
      if (!hatAufgabe(aufgaben, 'tischaufruf')) {
        warnen('Spiele aufrufen dürfen die Turnierleitung und Helfer mit der Aufgabe „Spielaufruf“.');
        break;
      }
      if (rolle === 'spieler' && (seiteVon(k, s, e.autor?.spieler) || fuehrungVon(k, s, e.autor?.spieler).length > 0)) {
        warnen('Eigene Spiele ruft die Turnierleitung oder ein Helfer auf.');
        break;
      }
      if (s.status !== 'offen') {
        warnen('Das Spiel ist schon beendet.');
        break;
      }
      if (gruppenSpielGebunden(z, s)) {
        warnen('Dieses Spiel gehört zu einem Gruppenzettel. Bitte den Gruppenzettel zurücknehmen.');
        break;
      }
      if (e.art === ART.spielAufrufZurueck && s.gestartet) {
        warnen('Ein gestartetes Spiel bitte über „Spiel abbrechen“ zurücknehmen.');
        break;
      }
      if (e.art === ART.spielAufrufZurueck) {
        s.tisch = null;
        s.tisch2 = null;
        s.aufgerufen = null;
        s.schiri = null;
        s.gestartet = null;
        delete s.stationsSaetze;
        s.ende = null;
        break;
      }
      if (s.status !== 'offen' || s.eintrag) {
        warnen('Nur offene Spiele lassen sich aufrufen.');
        break;
      }
      if (s.ende) {
        warnen('Das Spiel ist schon gespielt, es fehlt nur das Ergebnis.');
        break;
      }
      // Automatischer Aufruf (ab 0.19): steht das Spiel schon an einem Tisch (anderes Gerät war schneller), nicht verschieben
      if (d.auto === true && s.tisch !== null) {
        warnen(`Das Spiel steht schon an Tisch ${s.tisch}.`);
        break;
      }
      if (z.tagEnde) {
        warnen('Der Turniertag ist beendet. Bitte zuerst den nächsten Turniertag starten.');
        break;
      }
      const tisch = zahl(d.tisch, 1, 200);
      if (tisch === undefined || tisch === null) {
        warnen('Tisch fehlt.');
        break;
      }
      if (d.auto === true && z.tischAutomatikAus.includes(tisch)) { warnen('Die Automatik ist für diesen Tisch ausgeschaltet.'); break; }
      if (z.tischeGesperrt.includes(tisch)) {
        warnen(`Tisch ${tisch} ist gesperrt.`);
        break;
      }
      // Ab 0.21: Tische über der eingestellten Zahl (auch nach dem Verringern) werden nicht neu belegt
      const ausserhalb = (nr: number) => z.tische !== null && nr > z.tische && s.tisch !== nr && s.tisch2 !== nr;
      if (ausserhalb(tisch)) {
        warnen(`Tisch ${tisch} gibt es nicht (${z.tische} Tische).`);
        break;
      }
      const laufend = alleOffenenAufgerufenen(z).filter((x) => !(x.id === s.id && x.konkurrenz === s.konkurrenz));
      const belegt = laufend.find((x) => x.tisch === tisch || x.tisch2 === tisch);
      if (belegt || gruppenTischeBesetzt(z).has(tisch)) {
        warnen(`Tisch ${tisch} ist belegt.`);
        break;
      }
      // Mannschaften mit zwei Tischen je Begegnung: zweiter Tisch (frei, nicht gesperrt, nicht derselbe)
      const t2 = istMannschaft(k) && k.einst.zweiTische ? zahl(d.tisch2, 1, 200) : null;
      if (t2 !== undefined && t2 !== null) {
        if (t2 === tisch || (d.auto === true && z.tischAutomatikAus.includes(t2)) || z.tischeGesperrt.includes(t2) || ausserhalb(t2) || gruppenTischeBesetzt(z).has(t2) || laufend.some((x) => x.tisch === t2 || x.tisch2 === t2)) {
          warnen(`Tisch ${t2} ist nicht frei.`);
          break;
        }
      }
      // Niemand spielt an zwei Tischen zugleich (z. B. zwei Geräte rufen gleichzeitig auf)
      const beteiligt = [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
      if (new Set(beteiligt).size !== beteiligt.length) {
        warnen('Ein Spieler gehört beiden Doppeln an. Bitte zuerst die Paarung ändern.');
        break;
      }
      const doppelt = laufend.find((x) => {
        const kx = z.konkurrenzen[x.konkurrenz]!;
        return [...spielerVon(kx, x.a), ...spielerVon(kx, x.b)].some((id) => beteiligt.includes(id));
      });
      const inGruppe = Object.values(z.gruppenTische).some((b) => {
        const kb = z.konkurrenzen[b.konkurrenz];
        const gb = kb?.gruppen[b.gruppe];
        return !!kb && !!gb && gb.mitglieder.some((m) => spielerVon(kb, m).some((id) => beteiligt.includes(id)));
      });
      if (doppelt || inGruppe) {
        warnen(doppelt ? `Ein Spieler dieses Spiels steht schon an Tisch ${doppelt.tisch}.` : 'Ein Spieler dieses Spiels gehört zu einem ausgegebenen Gruppenzettel.');
        break;
      }
      // Pause (ab 0.19): Spieler in Pause werden nicht aufgerufen; maßgeblich ist die Zeit des Eintrags. Vordatierte
      // Aufrufe zählen nicht; ohne gültige ISO-Zeit gilt jede vergebene Pause (alle Geräte entscheiden gleich).
      if (zukunftsZeit(e)) {
        warnen('Die Zeit des Eintrags liegt in der Zukunft.');
        break;
      }
      const isoZeit = ISO_UTC.test(e.zeit);
      if (d.auto === true && beteiligt.some(id => (z.verfuegbarAb[id] ?? '') > e.zeit)) {
        warnen('Ein Spieler ist für den automatischen Aufruf noch nicht verfügbar.');
        break;
      }
      const pausiert = beteiligt.find((id) => (isoZeit ? inPause(z, id, e.zeit) : !!z.pausen[id]));
      if (pausiert && s.tisch === null) {
        warnen(`${spielerName(z.spieler[pausiert])} macht gerade Pause.`);
        break;
      }
      s.tisch = tisch;
      s.tisch2 = t2 ?? null;
      s.aufgerufen ??= e.zeit;
      s.schiri = schiriLesen(z, d.schiri);
      break;
    }

    case ART.spielErgebnisSpaet:
      z.spaeteErgebnisse.push(e);
      break;
    case ART.spielSpaetGeprueft: {
      if (!nurLeitung()) break;
      const meldung = z.spaeteErgebnisse.find((eintrag) => eintrag.id === d.ereignis);
      if (!meldung || typeof d.uebernehmen !== 'boolean') break;
      if (d.uebernehmen) {
        const warnungen = z.warnungen.length;
        anwenden(z, { ...meldung, art: ART.spielErgebnis, empfangen: null });
        z.anzahlEreignisse--;
        if (z.warnungen.length > warnungen) break;
      }
      z.spaeteErgebnisse = z.spaeteErgebnisse.filter((eintrag) => eintrag.id !== d.ereignis);
      break;
    }

    case ART.stationSatz:
    case ART.stationErgebnis: {
      const k = konkurrenz();
      if (!k) break;
      const s = typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      if (e.autor?.rolle !== 'helfer' || !aufgaben.includes('ergebnisse') || z.abgeschlossen || !s || istMannschaft(k)
          || s.status !== 'offen' || s.tisch === null || !s.gestartet || s.eintrag || s.a !== d.a || s.b !== d.b
          || (e.art === ART.stationErgebnis && (typeof d.spielerA !== 'string' || typeof d.spielerB !== 'string' || d.spielerA === d.spielerB
          || !spielerVon(k, s.a).includes(d.spielerA) || !spielerVon(k, s.b).includes(d.spielerB)
          || (typeof d.alleinBestaetigtVonSpieler === 'string'
            && [...spielerVon(k, s.a), ...spielerVon(k, s.b)].includes(d.alleinBestaetigtVonSpieler))))) {
        warnen('Das Spiel ist nicht mehr offen oder die Kennungs-Freigabe passt nicht zu den Spielseiten.'); break;
      }
      if (e.art === ART.stationSatz) {
        const bisher = s.stationsSaetze ?? [];
        const paar = d.satz;
        if (d.nummer !== bisher.length + 1 || !Array.isArray(paar) || paar.length !== 2 || s.gesperrt || s.gestrichen) {
          warnen('Der Zwischenstand hat sich geändert oder das Spiel ist gesperrt.'); break;
        }
        const [a,b] = paar;
        const nurSaetze = k.einst.eingabe === 'saetze';
        if (nurSaetze ? !((a === 1 && b === 0) || (a === 0 && b === 1)) : satzFehler(a,b) !== null) {
          warnen('Ungültiger Satzstand.'); break;
        }
        const saetze: [number,number][] = [...bisher,[a,b]];
        const feste = festeSaetzeVon(k.einst);
        const siegeA = saetze.filter(([links,rechts]) => links > rechts).length;
        if (feste ? saetze.length >= feste : Math.max(siegeA, saetze.length - siegeA) >= gewinnSaetze(einstFuer(k,s).bestOf)) {
          warnen('Mit diesem Satz endet das Spiel. Bitte das Ergebnis bestätigen.'); break;
        }
        s.stationsSaetze = saetze;
        break;
      }
      const f = spielEreignis(z,k,s,{ ...e, art: ART.spielErgebnis },d,false,aufgaben);
      if (f) { warnen(f); break; }
      delete s.stationsSaetze;
      // Erst nach gültiger Doppelbestätigung gilt der Spielzettel als zurückgegeben.
      s.ende = { zeit: e.zeit, tisch: s.tisch, tisch2: s.tisch2 ?? null };
      s.tisch = null;
      s.tisch2 = null;
      statusAktualisieren(k);
      break;
    }
    case ART.spielErgebnis:
    case ART.spielBestaetigt:
    case ART.spielAngefochten:
    case ART.spielEntschieden:
    case ART.spielZurueckgesetzt: {
      const k = konkurrenz();
      if (!k) break;
      const teil = typeof d.spiel === 'string' && istMannschaft(k) ? teilAus(d.spiel) : null;
      if (teil) {
        const b = k.spiele[teil.spiel];
        const f = b ? teilEreignis(z, k, b, teil.nr, e, d, leitung, aufgaben) : 'Begegnung nicht gefunden.';
        if (f) warnen(f);
        statusAktualisieren(k);
        break;
      }
      const s = typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
      if (!s) {
        warnen('Spiel nicht gefunden.');
        break;
      }
      if (istMannschaft(k) && e.art !== ART.spielZurueckgesetzt) {
        warnen('Bei Mannschaften werden die einzelnen Spiele der Begegnung eingetragen.');
        break;
      }
      const f = istMannschaft(k) ? begegnungZuruecksetzen(k, s, leitung || aufgaben.includes('oberschiri')) : spielEreignis(z, k, s, e, d, leitung, aufgaben);
      if (f) warnen(f);
      statusAktualisieren(k);
      break;
    }

    case ART.teilnehmerEingecheckt: {
      if (!hatAufgabe(aufgaben, 'checkin')) {
        warnen('Check-in dürfen die Turnierleitung und die Kasse.');
        break;
      }
      const sp = typeof d.spieler === 'string' ? z.spieler[d.spieler] : undefined;
      if (!sp) {
        warnen('Spieler nicht gefunden.');
        break;
      }
      z.checkin[sp.id] = d.da !== false;
      break;
    }
    case ART.praemieAusgezahlt: {
      if (!hatAufgabe(aufgaben, 'startgeld')) {
        warnen('Prämien zahlen die Turnierleitung und die Kasse aus.');
        break;
      }
      if (typeof d.storno === 'string') {
        const a = z.auszahlungen.find((x) => x.id === d.storno);
        if (a) a.storniert = true;
        break;
      }
      const k = konkurrenz();
      if (!k) break;
      if (typeof d.id !== 'string' || !ID_MUSTER.test(d.id) || z.auszahlungen.some((x) => x.id === d.id)) {
        warnen('Auszahlung ohne gültige Nummer.');
        break;
      }
      const betrag = typeof d.betrag === 'number' && Number.isInteger(d.betrag) && d.betrag > 0 && d.betrag <= 10_000_000 ? d.betrag : 0;
      if (!betrag || typeof d.teilnehmer !== 'string' || !k.meldungen.includes(d.teilnehmer)) {
        warnen('Auszahlung ungültig.');
        break;
      }
      z.auszahlungen.push({ id: d.id, konkurrenz: k.id, teilnehmer: d.teilnehmer, platz: text(d.platz, 20) ?? '', betrag, zeit: e.zeit, von: e.autor?.name ?? '', storniert: false });
      break;
    }
    case ART.konkurrenzCheckin: {
      if (!hatAufgabe(aufgaben, 'checkin')) {
        warnen('Den Check-in abschließen dürfen die Turnierleitung und die Kasse.');
        break;
      }
      const k = konkurrenz();
      if (!k) break;
      k.checkinFertig = d.fertig !== false;
      break;
    }
    case ART.startgeldGebucht: {
      if (!hatAufgabe(aufgaben, 'startgeld')) {
        warnen('Startgeld buchen dürfen die Turnierleitung und die Kasse.');
        break;
      }
      const id = typeof d.id === 'string' && /^[a-z0-9]{4,16}$/.test(d.id) ? d.id : null;
      const sp = typeof d.spieler === 'string' ? z.spieler[d.spieler] : undefined;
      const betrag = zahl(d.betrag, 0, 100_000);
      const art = d.art === 'bar' || d.art === 'ueberweisung' || d.art === 'erlassen' ? d.art : null;
      if (!id || z.buchungen.some((b) => b.id === id) || !sp || betrag === undefined || betrag === null || !art) {
        warnen('Buchung ungültig.');
        break;
      }
      // Zwei Geräte können denselben Zahlungseingang beim Start bestätigen. Beim Nachspielen
      // zählt für den Startdialog nur der Betrag, der nach den bereits verbuchten Zahlungen offen ist.
      const buchungsbetrag = d.beimSpielstart === true ? Math.min(betrag, kassenZeile(z, sp.id).offen) : betrag;
      if (d.beimSpielstart === true && buchungsbetrag <= 0) break;
      z.buchungen.push({ id, nr: z.buchungen.length + 1, spieler: sp.id, betrag: buchungsbetrag, art, zeit: e.zeit, von: e.autor?.name ?? '', storniert: null });
      break;
    }
    case ART.startgeldStorniert: {
      if (!hatAufgabe(aufgaben, 'startgeld')) {
        warnen('Stornieren dürfen die Turnierleitung und die Kasse.');
        break;
      }
      const b = z.buchungen.find((x) => x.id === d.buchung);
      if (!b || b.storniert) {
        warnen('Buchung nicht gefunden oder schon storniert.');
        break;
      }
      b.storniert = { zeit: e.zeit, von: e.autor?.name ?? '' };
      break;
    }

    default:
      // Unbekannte Arten (z. B. von einer neueren App-Version) werden übersprungen, nicht verworfen.
      break;
  }
  gruppenTischeAktualisieren(z);
  return z;
}

/* ---------------- Mannschaften ---------------- */

const MANNSCHAFT_ID = /^m-[A-Za-z0-9-]{4,38}$/;

/** Mannschaft melden oder ändern (gleiche ID): Name, Verein, Spieler, Mannschaftsführung */
function mannschaftMelden(z: TurnierZustand, k: KonkurrenzZustand, d: Record<string, unknown>): Pruefung {
  if (!istMannschaft(k)) return 'Diese Konkurrenz ist keine Mannschafts-Konkurrenz.';
  const id = typeof d.id === 'string' && MANNSCHAFT_ID.test(d.id) ? d.id : null;
  const name = text(d.name, 60);
  const sp = Array.isArray(d.spieler) ? [...new Set(d.spieler.filter((x): x is string => typeof x === 'string'))] : [];
  if (!id || !name) return 'Mannschaft braucht einen Namen.';
  if (!sp.length || sp.length > MAX_MANNSCHAFT || sp.some((x) => !z.spieler[x])) return `Eine Mannschaft hat 1 bis ${MAX_MANNSCHAFT} Spieler aus dem Turnier.`;
  const belegt = sp.find((x) => Object.values(k.mannschaften).some((m) => m.id !== id && m.spieler.includes(x)));
  if (belegt) return `${z.spieler[belegt]!.vorname} ${z.spieler[belegt]!.nachname} spielt in „${k.einst.name}“ schon in einer anderen Mannschaft.`;
  // Führung: Spieler der Mannschaft oder (ab 0.18) eine Begleitperson ohne eigene Meldung
  const fuehrer = typeof d.fuehrer === 'string' && (sp.includes(d.fuehrer) || z.spieler[d.fuehrer]?.begleitung === true) ? d.fuehrer : null;
  const wechsler = Array.isArray(d.wechsler) ? [...new Set(d.wechsler.filter((x): x is string => typeof x === 'string' && sp.includes(x)))] : [];
  const verein = text(d.verein, 80) ?? '';
  const alt = k.mannschaften[id];
  if (alt) {
    // Spieler, die schon aufgestellt sind und gespielt haben, bleiben in der Mannschaft
    for (const [spiel, b] of Object.entries(k.begegnungen)) {
      const auf = b.aufstellung[id];
      const s = k.spiele[spiel];
      if (!auf || !s || !Object.keys(b.teile).length) continue;
      const weg = [...auf.einzel, ...auf.doppel.flat()].find((x) => x && !sp.includes(x));
      if (weg) return `${z.spieler[weg]?.vorname ?? ''} ${z.spieler[weg]?.nachname ?? ''} hat für die Mannschaft schon gespielt und bleibt gemeldet.`.trim();
    }
    Object.assign(alt, { name, verein, spieler: sp, fuehrer, wechsler });
    return null;
  }
  k.mannschaften[id] = { id, name, verein, spieler: sp, fuehrer, wechsler };
  if (begonnen(k)) {
    const f = nachmelden(k, id, d);
    if (f) {
      delete k.mannschaften[id];
      return f;
    }
    return null;
  }
  k.meldungen.push(id);
  return null;
}

/**
 * Ab 0.21: Kann `neu` den Spieler `alt` in der laufenden Konkurrenz ersetzen? Ergebnis: Fehlertext oder der
 * Teilnehmer (Startplatz). Einzel, Doppel und Mixed; Mannschaften ändert die Leitung über die Mannschaftsmeldung.
 * Gesperrt, solange ein Spiel des Startplatzes am Tisch steht, ohne Ergebnis beendet oder strittig ist – sonst
 * wäre unklar, wer es gespielt hat.
 */
export function ersetzenPruefen(z: TurnierZustand, k: KonkurrenzZustand, d: Record<string, unknown>): string | { alt: string; neu: string; teilnehmer: string } {
  const alt = typeof d.alt === 'string' ? d.alt : '';
  const neu = typeof d.neu === 'string' ? d.neu : '';
  const sa = z.spieler[alt];
  const sn = z.spieler[neu];
  if (!sa || !sn || alt === neu) return 'Spieler für die Ersetzung nicht gefunden.';
  if (k.einst.art === 'mannschaft') return 'In Mannschaften die Mannschaft bearbeiten und den Spieler dort austauschen.';
  if (!begonnen(k)) return 'Vor dem Start einfach die Meldung ändern.';
  if (k.status === 'beendet') return `„${k.einst.name}“ ist schon beendet.`;
  // Begleitpersonen filtert die Oberfläche; die Engine darf das Merkmal nicht nutzen (Zuschauer-Sichten sehen es anders)
  const teilnehmer = teilnehmerVon(k, alt);
  if (!teilnehmer) return `${spielerName(sa)} spielt in „${k.einst.name}“ nicht (mehr) mit.`;
  const spiele = Object.values(k.spiele);
  const andereMeldung = teilnehmerVon(k, neu);
  const paar = k.paare[teilnehmer];
  if (!paar && (andereMeldung || spiele.some(s => spielerVon(k, s.a).includes(neu) || spielerVon(k, s.b).includes(neu))))
    return `${spielerName(sn)} ist in „${k.einst.name}“ schon gemeldet.`;
  if (paar?.spieler.includes(neu)) return `${spielerName(sn)} spielt schon in diesem Doppel.`;
  if (paar && spiele.some(s => s.status !== 'gespielt' && s.status !== 'entfallen' && (
    (s.a === teilnehmer && spielerVon(k, s.b).includes(neu)) || (s.b === teilnehmer && spielerVon(k, s.a).includes(neu))
  ))) return `${spielerName(sn)} müsste in einem offenen Spiel gegen das eigene Doppel antreten.`;
  // Wer schon Spiele für einen anderen Startplatz gespielt hat, übernimmt keinen zweiten (zurück auf den eigenen geht)
  if (!paar && spiele.some((s) => (s.a !== teilnehmer && !!s.vorher?.a?.includes(neu)) || (s.b !== teilnehmer && !!s.vorher?.b?.includes(neu))))
    return `${spielerName(sn)} hat in „${k.einst.name}“ schon für einen Startplatz gespielt.`;
  if (zurueckgezogen(k).includes(teilnehmer)) return 'Wer zurückgezogen hat, lässt sich nicht mehr ersetzen.';
  const eigene = spiele.filter((s) => s.a === teilnehmer || s.b === teilnehmer);
  if (eigene.some((s) => s.status === 'offen' && s.tisch !== null)) return `${spielerName(sa)} steht gerade an einem Tisch. Erst den Aufruf zurücknehmen bzw. das Spiel beenden.`;
  if (eigene.some((s) => s.status === 'offen' && !!s.ende)) return 'Erst das Ergebnis des beendeten Spiels eintragen.';
  if (eigene.some((s) => s.stand === 'angefochten' || s.stand === 'konflikt')) return 'Erst die strittigen Spiele entscheiden.';
  if (eigene.some((s) => s.stand === 'eingetragen' && s.eintrag && !s.eintrag.amtlich)) return 'Erst die noch nicht bestätigten Spieler-Ergebnisse bestätigen lassen (oder von der Leitung eintragen).';
  return { alt, neu, teilnehmer };
}

function ersetzen(z: TurnierZustand, k: KonkurrenzZustand, d: Record<string, unknown>, zeit: string): Pruefung {
  const p = ersetzenPruefen(z, k, d);
  if (typeof p === 'string') return p;
  const { alt, neu, teilnehmer } = p;
  // Gespielte Spiele merken sich, wer sie gespielt hat (nur die erste Ersetzung zählt)
  for (const s of Object.values(k.spiele)) {
    for (const seite of ['a', 'b'] as const) {
      if (s[seite] !== teilnehmer || s.status !== 'gespielt' || s[seite === 'a' ? 'aFrei' : 'bFrei']) continue;
      if (!s.vorher?.[seite]) s.vorher = { ...(s.vorher ?? {}), [seite]: spielerVon(k, teilnehmer) };
    }
  }
  const paar = k.paare[teilnehmer];
  if (paar) {
    paar.spieler = paar.spieler.map((x) => (x === alt ? neu : x)) as [string, string];
  } else {
    teilnehmerUmbenennen(k, alt, neu);
  }
  (k.ersetzungen ??= []).push({ alt, neu, teilnehmer: paar ? teilnehmer : neu, zeit });
  return null;
}

/** Einzel: Startplatz `alt` heißt jetzt `neu` – überall außer in den Spiel-IDs (die bleiben, siehe gruppenPaarungen) */
function teilnehmerUmbenennen(k: KonkurrenzZustand, alt: string, neu: string) {
  const m = (x: string) => (x === alt ? neu : x);
  k.meldungen = k.meldungen.map(m);
  if (k.setzliste) k.setzliste = k.setzliste.map(m);
  if (k.auslosungGruppen) k.auslosungGruppen = { ...k.auslosungGruppen, gruppen: k.auslosungGruppen.gruppen.map((g) => g.map(m)) };
  if (k.auslosungKo) k.auslosungKo = { ...k.auslosungKo, plaetze: k.auslosungKo.plaetze.map((x) => (x === null ? null : m(x))) };
  for (const g of k.gruppen) {
    g.mitglieder = g.mitglieder.map(m);
    const los = leer<string[]>();
    for (const reihe of Object.values(g.los)) {
      const neuReihe = reihe.map(m);
      los[[...neuReihe].sort().join('|')] = neuReihe;
    }
    g.los = los;
  }
  for (const s of Object.values(k.spiele)) {
    if (s.a === alt) s.a = neu;
    if (s.b === alt) s.b = neu;
  }
  k.rueckzuege = k.rueckzuege.map((r) => ({ ...r, teilnehmer: m(r.teilnehmer) }));
  if (k.vorHauptrunde) k.vorHauptrunde = k.vorHauptrunde.map(m);
}

/** Aufstellung abgeben: Leitung, Helfer (Ergebnisse/Oberschiedsrichter) oder die Mannschaftsführung der eigenen Mannschaft */
function aufstellen(z: TurnierZustand, k: KonkurrenzZustand, e: LokalesEreignis, d: Record<string, unknown>, leitung: boolean, aufgaben: readonly Aufgabe[]): Pruefung {
  if (!istMannschaft(k)) return 'Diese Konkurrenz ist keine Mannschafts-Konkurrenz.';
  const s = typeof d.spiel === 'string' ? k.spiele[d.spiel] : undefined;
  if (!s) return 'Begegnung nicht gefunden.';
  const mid = typeof d.mannschaft === 'string' ? d.mannschaft : '';
  const m = k.mannschaften[mid];
  if (!m || (s.a !== mid && s.b !== mid)) return 'Diese Mannschaft spielt nicht in dieser Begegnung.';
  if (s.status === 'wartet' || s.status === 'freilos' || s.status === 'entfallen' || s.gestrichen) return 'Für diese Begegnung lässt sich keine Aufstellung abgeben.';
  const gegner = s.a === mid ? s.b : s.a;
  if (d.gegner !== gegner) return 'Die Aufstellung nennt den falschen Gegner.';
  // Spieler mit Helferrecht tragen nur amtlich ein, wenn die eigene Mannschaft nicht in der Begegnung spielt
  const ichSpieler = e.autor?.spieler ?? '';
  // ab 0.18 gehört auch die Führung (z. B. Begleitperson) zur Begegnung
  const inBegegnung = [s.a, s.b].some((x) => !!x && (!!k.mannschaften[x]?.spieler.includes(ichSpieler) || (!!ichSpieler && k.mannschaften[x]?.fuehrer === ichSpieler)));
  const amtlich = leitung || (e.autor?.rolle === 'helfer' && (aufgaben.includes('ergebnisse') || aufgaben.includes('oberschiri'))) || (e.autor?.rolle === 'spieler' && e.autor.helfer === true && !inBegegnung);
  const fuehrung = e.autor?.rolle === 'spieler' && !!e.autor.spieler && e.autor.spieler === m.fuehrer;
  if (!amtlich && !fuehrung) return 'Die Aufstellung geben die Mannschaftsführung, Helfer oder die Turnierleitung ab.';
  // Sperre gegen Nachbessern: Haben beide Mannschaften schon etwas eingereicht (auch Ungültiges; die Rechte prüfen
  // Server und Engine gleich), ändert nur noch die Leitung. So bringt es nichts, die
  // gegnerische Aufstellung mit einer ungültigen eigenen aufzudecken.
  const b0 = begegnungDaten(k, s.id);
  const schonEingereicht = !!b0.versuche[mid];
  b0.versuche[mid] = true;
  if (!leitung && schonEingereicht && gegner && b0.versuche[gegner]) return 'Beide Aufstellungen stehen – ändern kann sie jetzt nur die Turnierleitung.';
  const sys = systemVon(einstFuer(k, s));
  const roh = (v: unknown) => (typeof v === 'string' && m.spieler.includes(v) ? v : null);
  const einzel = Array.from({ length: sys.einzel }, (_, i) => roh(Array.isArray(d.einzel) ? d.einzel[i] : null));
  const doppel = Array.from({ length: sys.doppel }, (_, i): [string, string] | null => {
    const p = Array.isArray(d.doppel) ? d.doppel[i] : null;
    if (!Array.isArray(p)) return null;
    const x = roh(p[0]);
    const y = roh(p[1]);
    return x && y && x !== y ? [x, y] : null;
  });
  const imEinzel = einzel.filter(Boolean) as string[];
  // Ersatzregel (ab 0.18): Anwesende übernehmen bis zu „ersatz“ weitere Positionen, jeder höchstens zwei
  const ersatz = einstFuer(k, s).mannschaft?.ersatz ?? 0;
  const doppelt = imEinzel.length - new Set(imEinzel).size;
  if (doppelt > ersatz || imEinzel.some((x) => imEinzel.filter((y) => y === x).length > 2))
    return ersatz ? `Höchstens ${ersatz} Position(en) dürfen doppelt besetzt sein, jeder Spieler höchstens zwei.` : 'Jeder Spieler steht im Einzel nur auf einer Position.';
  // Wechsel in der Begegnung (ab 0.18): je Einzel-Teilspiel ein anderer Spieler der Mannschaft
  let wechsel: Record<string, string> | undefined;
  if (d.wechsel && typeof d.wechsel === 'object' && !Array.isArray(d.wechsel)) {
    if (!einstFuer(k, s).mannschaft?.wechsel) return 'Wechsel in der Begegnung sind in dieser Konkurrenz nicht vorgesehen.';
    const roh2 = Object.entries(d.wechsel as Record<string, unknown>);
    if (roh2.length > 30) return 'Zu viele Wechsel.';
    const seite = s.a === mid ? 'a' : 'b';
    const folge = folgeFuer(sys, seite === 'a' ? { einzel } : undefined, seite === 'b' ? { einzel } : undefined);
    wechsel = {};
    for (const [nr, sp] of roh2) {
      const f = folge[Number(nr) - 1];
      if (!/^[0-9]{1,2}$/.test(nr) || !f || f.art !== 'einzel' || typeof sp !== 'string' || !m.spieler.includes(sp)) return 'Wechsel ungültig.';
      wechsel[nr] = sp;
    }
    if (!Object.keys(wechsel).length) wechsel = undefined;
  }
  if (wechsel) {
    // Tatsächliche Besetzung je Einzel (Wechsel vor Position) zählen: niemand spielt mehr Einzel, als die Ersatzregel erlaubt
    const seite = s.a === mid ? 'a' : 'b';
    const folge = folgeFuer(sys, seite === 'a' ? { einzel } : undefined, seite === 'b' ? { einzel } : undefined);
    const jePos = new Map<number, number>();
    const jeSpieler = new Map<string, number>();
    folge.forEach((f, i) => {
      if (f.art !== 'einzel') return;
      const pos = seite === 'a' ? f.a : f.b;
      jePos.set(pos, (jePos.get(pos) ?? 0) + 1);
      const wer = wechsel![String(i + 1)] ?? einzel[pos - 1];
      if (wer) jeSpieler.set(wer, (jeSpieler.get(wer) ?? 0) + 1);
    });
    const proPos = Math.max(1, ...jePos.values());
    const extra = [...jeSpieler.values()].reduce((sum, n) => sum + Math.max(0, n - proPos), 0);
    if (extra > ersatz * proPos || [...jeSpieler.values()].some((n) => n > proPos * (ersatz ? 2 : 1)))
      return 'Mit den Wechseln spielt jemand mehr Einzel, als die Ersatzregel erlaubt.';
  }
  const imDoppel = doppel.flat().filter(Boolean) as string[];
  if (new Set(imDoppel).size !== imDoppel.length) return 'Jeder Spieler spielt nur in einem Doppel.';
  if (!imEinzel.length && !imDoppel.length) return 'Die Aufstellung ist leer.';
  const b = b0;
  const alt = b.aufstellung[mid];
  if (alt && !leitung && aufstellungenKomplett(k, s)) return 'Beide Aufstellungen stehen – ändern kann sie jetzt nur die Turnierleitung.';
  if (alt) {
    // Braunschweiger System: Ob 3er oder 4er, steht mit dem ersten gespielten Teilspiel fest (die Spielfolge hängt davon ab)
    if (sys.id === 'braunschweig' && Object.values(b.teile).some((t) => t.eintrag) && !!alt.einzel[3] !== !!einzel[3])
      return 'Ob Dreier- oder Vierermannschaft, lässt sich nach dem ersten gespielten Spiel nicht mehr ändern.';
    // Positionen gespielter Teilspiele bleiben, wie sie waren
    const teile = teileVon(k, s);
    for (const t of teile) {
      if (!t.eintrag) continue;
      const pos = s.a === mid ? t.posA : t.posB;
      const vorher = t.art === 'einzel' ? alt.einzel[pos - 1] : alt.doppel[pos - 1]?.join('+');
      const jetzt = t.art === 'einzel' ? einzel[pos - 1] : doppel[pos - 1]?.join('+');
      if ((vorher ?? null) !== (jetzt ?? null)) return `Spiel ${t.nr} ist schon gespielt – die Aufstellung dafür lässt sich nicht mehr ändern.`;
    }
  }
  if (alt) {
    // Wechsel für schon gespielte Teilspiele bleiben, wie sie waren (auch wenn die neue Aufstellung keine nennt)
    for (const t of teileVon(k, s)) {
      if (t.eintrag && (alt.wechsel?.[String(t.nr)] ?? null) !== (wechsel?.[String(t.nr)] ?? null)) return `Spiel ${t.nr} ist schon gespielt – der Wechsel dafür lässt sich nicht mehr ändern.`;
    }
  }
  const auf: Aufstellung = { einzel, doppel, ...(wechsel ? { wechsel } : {}), ereignis: e.id, von: e.autor?.name ?? '', zeit: e.zeit };
  b.aufstellung[mid] = auf;
  void z;
  return null;
}

/** Alle Teilspiele einer Begegnung zurücksetzen (Leitung/Oberschiedsrichter) */
function begegnungZuruecksetzen(k: KonkurrenzZustand, s: Spiel, darf: boolean): Pruefung {
  if (!darf) return 'Ergebnisse löschen können die Turnierleitung und der Oberschiedsrichter.';
  if (s.phase === 'ko' && abhaengigeMitErgebnis(k, s).length > 0) return 'Das Folgespiel läuft schon oder hat ein Ergebnis. Bitte zuerst dort zurücksetzen.';
  const b = k.begegnungen[s.id];
  if (b) {
    b.teile = leer();
    b.los = null;
  }
  return null;
}

/**
 * Ergebnis eines Teilspiels. Spieler dürfen Teilspiele eintragen, in denen sie selbst spielen; die
 * Mannschaftsführung alle Teilspiele der eigenen Begegnung. Bestätigen/Anfechten durch die Gegenseite wie bei
 * normalen Spielen. Im K.-o. darf sich der Sieger der Begegnung nicht ändern, wenn das Folgespiel schon läuft.
 */
function teilEreignis(z: TurnierZustand, k: KonkurrenzZustand, s: Spiel, nr: number, e: LokalesEreignis, d: Record<string, unknown>, leitung: boolean, aufgaben: readonly Aufgabe[]): Pruefung {
  const teile = teileVon(k, s);
  const t = teile[nr - 1];
  if (!t) return 'Teilspiel nicht gefunden.';
  if (e.autor?.rolle === 'spieler' && !leitung) {
    const ich = e.autor.spieler ?? '';
    const team = [s.a, s.b].map((x) => (x ? k.mannschaften[x] : undefined)).find((m) => m?.spieler.includes(ich) || (!!ich && m?.fuehrer === ich));
    const amtlichAlsHelfer = e.autor.helfer === true && !team;
    if (!amtlichAlsHelfer && !(t.a.includes(ich) || t.b.includes(ich) || (!!team && team.fuehrer === ich)))
      return 'Spieler tragen nur eigene Spiele ein; die Mannschaftsführung alle Spiele ihrer Begegnung.';
  }
  const b = begegnungDaten(k, s.id);
  const alt = b.teile[String(nr)];
  const ziel: TeilZustand = alt && (alt.aTeam === s.a || alt.aTeam === s.b) ? alt : { eintrag: null, stand: null, alternativen: [], angefochtenVon: null, aTeam: s.a ?? '' };
  // Vorhandene Einträge in die Sicht der aktuellen Seite A bringen
  if (ziel.aTeam !== s.a && ziel.eintrag) {
    const um = (x: ErgebnisEintrag): ErgebnisEintrag => ({ ...x, eingabe: eingabeTauschen(x.eingabe), ergebnis: tauschen(x.ergebnis), seite: x.seite === 'a' ? 'b' : x.seite === 'b' ? 'a' : null });
    ziel.eintrag = um(ziel.eintrag);
    ziel.alternativen = ziel.alternativen.map(um);
    ziel.aTeam = s.a ?? '';
  }
  // Pseudo-Spiel: gleiche Regeln wie ein Einzel (Seite = Mannschaft des Eintragenden)
  const pseudo: Spiel = {
    ...s,
    phase: 'gruppen',
    status: t.status === 'offen' || t.status === 'gespielt' || (t.status === 'entfallen' && t.a.length > 0 && t.b.length > 0) ? 'offen' : 'wartet',
    gesperrt: false,
    gestrichen: false,
    kampflosDurchRueckzug: null,
    eintrag: ziel.eintrag,
    stand: ziel.stand,
    alternativen: ziel.alternativen,
    angefochtenVon: ziel.angefochtenVon,
  };
  const einst = einstFuer(k, s);
  const vorher = s.gewinner;
  const f = spielEreignis(z, { ...k, einst: { ...einst, festeSaetze: null, endrunde: null } }, pseudo, e, d, leitung, aufgaben);
  if (f)
    return f.replace(
      'Dieses Spiel kann noch nicht eingetragen werden.',
      t.stufeWartet ? 'Dieses Spiel ist erst dran, wenn die Spiele davor unentschieden stehen.' : 'Dieses Spiel kann erst eingetragen werden, wenn beide Aufstellungen stehen.',
    );
  const sicherung = b.teile[String(nr)];
  b.teile[String(nr)] = { eintrag: pseudo.eintrag, stand: pseudo.stand, alternativen: pseudo.alternativen, angefochtenVon: pseudo.angefochtenVon, aTeam: s.a ?? '' };
  if (s.phase === 'ko') {
    const neu = begegnungAuswerten(k, s).eintrag?.ergebnis.gewinner ?? null;
    if (neu !== vorher && abhaengigeMitErgebnis(k, s).length > 0) {
      if (sicherung) b.teile[String(nr)] = sicherung;
      else delete b.teile[String(nr)];
      return 'Das Folgespiel läuft schon oder hat ein Ergebnis. Bitte zuerst dort das Ergebnis bzw. den Aufruf zurücksetzen.';
    }
  }
  return null;
}

/**
 * Ab 07.12.2026: ein versehentlich beendetes Teilspiel einer Mannschaftsbegegnung wieder öffnen. Die übrigen
 * Teilspiele bleiben stehen; ist die Begegnung dadurch nicht mehr entschieden, ist sie automatisch wieder offen.
 * War die Begegnung schon vom Tisch, kommt sie an einen freien Tisch (oder später). K.-o.: nur, solange das
 * Folgespiel weder läuft noch ein Ergebnis hat.
 */
function teilFortsetzen(z: TurnierZustand, k: KonkurrenzZustand, spielId: string, nr: number, e: LokalesEreignis, d: Record<string, unknown>): Pruefung {
  const s = k.spiele[spielId];
  if (!s || z.abgeschlossen || z.tagEnde || !s.a || !s.b || s.gestrichen || s.gesperrt) return 'Dieses Spiel kann nicht fortgesetzt werden.';
  const t = teileVon(k, s)[nr - 1];
  const b = k.begegnungen[s.id];
  const tz = b?.teile[String(nr)];
  if (!t || !b || !tz?.eintrag || !t.eintrag || t.status !== 'gespielt' || t.stand !== 'bestaetigt') return 'Dieses Spiel kann nicht fortgesetzt werden.';
  if (!ISO_UTC.test(e.zeit) || zukunftsZeit(e) || t.eintrag.ereignis !== d.ergebnisEintrag) return 'Der Spielstand hat sich geändert. Bitte neu prüfen.';
  // Sicherheitsprüfung B5: auch ein nur aufgerufenes Folgespiel (Tisch belegt) sperrt
  if (s.phase === 'ko' && (abhaengigeMitErgebnis(k, s).length > 0 || fortsetzungFolgen(k, s).length > 0)) return 'Das Folgespiel ist schon aufgerufen, läuft oder hat ein Ergebnis. Bitte zuerst dort das Ergebnis bzw. den Aufruf zurücksetzen.';
  let tisch: number | null = null;
  if (s.ende) {
    const roh = d.tisch === null || d.tisch === undefined ? null : zahl(d.tisch, 1, 200);
    if (roh === undefined || (roh !== null && !freieTischeFuerFortsetzung(z).includes(roh))) return 'Der Tisch steht nicht mehr zur Verfügung.';
    const beteiligt = [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
    if (roh !== null && (beteiligt.some((id) => inPause(z, id, Date.parse(e.zeit)))
        || alleOffenenAufgerufenen(z).some((x) => {
          const andere = z.konkurrenzen[x.konkurrenz]!;
          return [...spielerVon(andere, x.a), ...spielerVon(andere, x.b)].some((id) => beteiligt.includes(id));
        }))) return 'Teilnehmer sind noch an einem anderen Tisch oder in Pause.';
    tisch = roh;
  } else if (d.tisch !== null && d.tisch !== undefined) {
    return 'Die Begegnung steht noch an ihrem Tisch.';
  }
  b.teile[String(nr)] = { eintrag: null, stand: null, alternativen: [], angefochtenVon: null, aTeam: tz.aTeam, fortsetzung: tz.eintrag.eingabe };
  if (s.ende) {
    s.ende = null;
    s.aufgerufen = tisch === null ? null : e.zeit;
    s.gestartet = tisch === null ? null : e.zeit;
    s.tisch = tisch;
    s.tisch2 = null;
  }
  return null;
}

function tauschen(x: Ergebnis): Ergebnis {
  return {
    ...x,
    saetze: x.saetze ? x.saetze.map(([a, b]) => [b, a] as [number, number]) : null,
    satzA: x.satzB,
    satzB: x.satzA,
    ballA: x.ballB,
    ballB: x.ballA,
    gewinner: x.gewinner === 'a' ? 'b' : x.gewinner === 'b' ? 'a' : null,
  };
}

function schiriLesen(z: TurnierZustand, v: unknown): Schiedsrichter | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  const spieler = typeof x.spieler === 'string' && z.spieler[x.spieler] ? x.spieler : null;
  const name = text(x.name, 80) || (spieler ? `${z.spieler[spieler]!.vorname} ${z.spieler[spieler]!.nachname}`.trim() : '');
  return name ? { name, spieler } : null;
}

/** Spiele, die aufgerufen und noch nicht beendet sind (belegen einen Tisch) */
/** Zeitangaben der Geräte: ISO in UTC (wie toISOString), damit alle Geräte gleich rechnen (ab 0.19 für neue Arten Pflicht) */
const ISO_UTC_MUSTER = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
/**
 * Gültige ISO-Zeit in UTC, auch kalendarisch (kein 31. November): Browser-Engines rechnen ungültige Tage sonst
 * unterschiedlich (weiterrollen bzw. NaN) – dann liefen die Stände der Geräte auseinander.
 */
export const ISO_UTC = {
  test(s: string): boolean {
    if (!ISO_UTC_MUSTER.test(s)) return false;
    const t = Date.parse(s);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 19) === s.slice(0, 19);
  },
};
/** So weit darf die Gerätezeit eines Eintrags vor dem Eingang beim Server liegen (Uhren gehen leicht unterschiedlich) */
export const ZEIT_TOLERANZ_MS = 10 * 60_000;
/** Eintrag mit Zeit deutlich nach dem Eingang beim Server (vordatiert) – nur prüfbar, wenn der Eingang bekannt ist */
function zukunftsZeit(e: LokalesEreignis): boolean {
  if (!e.empfangen) return false;
  // Ohne gültige ISO-Zeit nicht nach Zeitzone des Geräts raten, sondern wie vordatiert behandeln (alle gleich)
  if (!ISO_UTC.test(e.zeit)) return true;
  const t = Date.parse(e.zeit);
  const ein = Date.parse(e.empfangen);
  return Number.isFinite(t) && Number.isFinite(ein) && t - ein > ZEIT_TOLERANZ_MS;
}

/** Ab 0.19: Spieler ist zu diesem Zeitpunkt (ISO bzw. ms) in einer vergebenen Pause */
/** Kalendertag in Europe/Berlin („2026-12-08“) – Grundlage des Pausenkontingents je Turniertag */
const BERLIN_TAG = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
const BERLIN_UHR = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
export function berlinTag(ms: number): string {
  return BERLIN_TAG.format(new Date(ms));
}
export function uhrzeitBerlin(ms: number): string {
  return BERLIN_UHR.format(new Date(ms));
}
function stationsPauseBeenden(z: TurnierZustand, id: string, ms: number) {
  // in ganzen Sekunden wie die Server (strtotime / Instant.getEpochSecond)
  const t = Math.floor(ms / 1000) * 1000;
  const l = z.stationsPausen[id];
  const p = l?.[l.length - 1];
  if (p && p.von <= t && t < p.bis) p.bis = t;
}
export interface PausenKonto {
  /** Restminuten heute (null = ohne Tagesgrenze) */
  rest: number | null;
  /** Neue Pause erst ab (ms), sonst null */
  gesperrtBis: number | null;
  /** Kiosk-Pause läuft gerade */
  laeuft: boolean;
  /** Heute schon genutzte Minuten (abgerundet) */
  genutzt: number;
}
/**
 * Ab 08.12.2026: Pausenkonto eines Spielers für Pausen vom Kiosk. Genutzt zählt nur die tatsächlich genommene Zeit
 * (vorzeitiges Ende kürzt), je Kalendertag in Europe/Berlin. Sperrzeit läuft ab dem Ende der letzten Kiosk-Pause.
 * Server: Api::pausenKonto (PHP), Zentrale.pausenKonto (Java).
 */
export function pausenKonto(z: TurnierZustand, id: string, jetzt: number): PausenKonto {
  const tag = berlinTag(jetzt);
  let ms = 0;
  let laeuft = false;
  let sperre = 0;
  for (const p of z.stationsPausen[id] ?? []) {
    if (p.von > jetzt) continue;
    if (berlinTag(p.von) === tag) ms += Math.min(p.bis, jetzt) - p.von;
    if (p.bis > jetzt) laeuft = true;
    else if (z.pauseSperre) sperre = Math.max(sperre, p.bis + z.pauseSperre * 60_000);
  }
  return {
    rest: z.pauseKontingent ? Math.max(0, Math.floor((z.pauseKontingent * 60_000 - ms) / 60_000)) : null,
    gesperrtBis: !laeuft && sperre > jetzt ? sperre : null,
    laeuft,
    genutzt: Math.floor(ms / 60_000),
  };
}

export function inPause(z: TurnierZustand, spieler: string, zeit: string | number): boolean {
  const bis = z.pausen[spieler];
  if (!bis) return false;
  const t = typeof zeit === 'number' ? zeit : Date.parse(zeit);
  return Number.isFinite(t) && Date.parse(bis) > t;
}

export function alleOffenenAufgerufenen(z: TurnierZustand): Spiel[] {
  const aus: Spiel[] = [];
  for (const k of Object.values(z.konkurrenzen)) for (const s of Object.values(k.spiele)) if (s.tisch !== null && s.status === 'offen') aus.push(s);
  return aus;
}

function spielEreignis(
  z: TurnierZustand,
  k: KonkurrenzZustand,
  s: Spiel,
  e: LokalesEreignis,
  d: Record<string, unknown>,
  leitung: boolean,
  aufgaben: readonly Aufgabe[],
): Pruefung {
  void z;
  const rolle = e.autor?.rolle ?? (leitung ? 'leitung' : 'zuschauer');
  const ich = e.autor?.spieler;
  // Mannschaft: auch die Führung (z. B. Begleitperson) gehört zu ihrer Seite (Prüfung 0.18). Ist die Seite nicht
  // eindeutig (führt beide oder spielt für die andere Mannschaft), trägt nur die Leitung bzw. ein Helfer ein.
  const alsSpieler = rolle === 'spieler' ? seiteVon(k, s, ich) : null;
  const alsFuehrung = rolle === 'spieler' ? fuehrungVon(k, s, ich) : [];
  if (alsFuehrung.length > 1 || (alsSpieler && alsFuehrung.length === 1 && alsFuehrung[0] !== alsSpieler))
    return 'Bei dieser Begegnung tragen die Turnierleitung oder Helfer ein.';
  const meineSeite: Seite | null = alsSpieler ?? alsFuehrung[0] ?? null;
  // Spieler mit Helfer-Recht: fremde Spiele amtlich wie ein Helfer, eigene wie jeder Spieler (Gegner bestätigt).
  // Helfer brauchen die Aufgabe „Ergebnisse“ oder „Oberschiedsrichter“.
  const traegtEin = aufgaben.includes('ergebnisse') || aufgaben.includes('oberschiri');
  const oberschiri = leitung || aufgaben.includes('oberschiri');
  const amtlich = leitung || (rolle === 'helfer' && traegtEin) || (rolle === 'spieler' && e.autor?.helfer === true && !meineSeite);
  if (!amtlich && !meineSeite) return rolle === 'spieler' ? 'Spieler dürfen nur ihre eigenen Spiele eintragen.' : 'Mit dieser Kennung lassen sich keine Ergebnisse eintragen.';
  // Ab 0.21: Spiele, die vor einer Ersetzung ein anderer gespielt hat, ändert der Ersatz nicht (auch nicht bestätigen/anfechten)
  if (!amtlich && meineSeite && s.vorher?.[meineSeite]) return 'Dieses Spiel hat ein anderer Spieler gespielt – Änderungen trägt die Turnierleitung oder ein Helfer ein.';

  switch (e.art) {
    case ART.spielErgebnis: {
      if (s.status === 'wartet' || s.status === 'freilos' || s.gesperrt) return 'Dieses Spiel kann noch nicht eingetragen werden.';
      if (s.status === 'entfallen' || s.gestrichen) return 'Dieses Spiel zählt nicht (Rückzug).';
      if (s.kampflosDurchRueckzug && !s.eintrag) return 'Ein Teilnehmer hat zurückgezogen – das Spiel ist kampflos entschieden.';
      let eingabe = d.ergebnis as ErgebnisEingabe | undefined;
      if (!eingabe || typeof eingabe !== 'object') return 'Ergebnis fehlt.';
      if (d.a === s.b && d.b === s.a) eingabe = eingabeTauschen(eingabe);
      else if (d.a !== s.a || d.b !== s.b) return 'Die Spieler passen nicht zu diesem Spiel.';
      if (s.stationsSaetze?.length) {
        const gespeichert = s.stationsSaetze;
        const siegeA = gespeichert.filter(([a,b]) => a > b).length;
        const passt = k.einst.eingabe === 'saetze'
          ? Array.isArray(eingabe.stand) && eingabe.stand[0] >= siegeA && eingabe.stand[1] >= gespeichert.length - siegeA
          : Array.isArray(eingabe.saetze) && gespeichert.every(([a,b], i) => eingabe!.saetze?.[i]?.[0] === a && eingabe!.saetze?.[i]?.[1] === b);
        if (!passt) return 'Das Ergebnis widerspricht den gespeicherten Sätzen.';
      }
      const w = ergebnisWerten(eingabe, einstFuer(k, s).bestOf, k.einst.eingabe, festeSaetzeVon(k.einst));
      if (w.ok && w.ergebnis.gewinner === null && s.phase === 'ko') return 'Im K.-o.-System gibt es kein Unentschieden.';
      if (!w.ok) return `Ergebnis ungültig: ${w.fehler}`;
      const blockiert = folgeBlockiert(k, s, w.ergebnis.gewinner);
      if (blockiert) return blockiert;
      const fehler = ergebnisAnwenden(k, s, {
        ereignis: e.id,
        eingabe,
        ergebnis: w.ergebnis,
        von: e.autor,
        seite: amtlich ? null : meineSeite,
        amtlich,
        zeit: e.zeit,
      });
      if (!fehler && s.stand === 'bestaetigt') {
        delete s.stationsSaetze;
        delete s.fortsetzung;
      }
      return fehler;
    }
    case ART.spielBestaetigt: {
      if (amtlich) return null;
      if (s.stand !== 'eingetragen' || !s.eintrag || s.eintrag.ereignis !== d.ereignis) return null;
      if (s.eintrag.seite === meineSeite) return null;
      s.stand = 'bestaetigt';
      delete s.stationsSaetze;
      return null;
    }
    case ART.spielAngefochten: {
      if (!s.eintrag || s.eintrag.ereignis !== d.ereignis) return 'Das angefochtene Ergebnis ist nicht mehr aktuell.';
      if (s.stand !== 'eingetragen') return 'Nur ein noch nicht bestätigtes Spieler-Ergebnis kann angefochten werden.';
      if (!amtlich && s.eintrag.seite === meineSeite) return 'Das eigene Ergebnis kann man korrigieren, nicht anfechten.';
      s.stand = 'angefochten';
      s.angefochtenVon = e.autor;
      return null;
    }
    case ART.spielEntschieden: {
      if (!oberschiri) return 'Anfechtungen entscheiden die Turnierleitung und der Oberschiedsrichter.';
      const wahl = [s.eintrag, ...s.alternativen].find((x) => x && x.ereignis === d.ereignis);
      if (!wahl) return 'Der gewählte Eintrag gehört nicht zu diesem Spiel.';
      const blockiert = folgeBlockiert(k, s, wahl.ergebnis.gewinner);
      if (blockiert) return blockiert;
      s.eintrag = { ...wahl, amtlich: true };
      s.stand = 'bestaetigt';
      s.alternativen = [];
      s.angefochtenVon = null;
      return null;
    }
    case ART.spielZurueckgesetzt: {
      if (!oberschiri) return 'Ergebnisse löschen können die Turnierleitung und der Oberschiedsrichter.';
      if (s.phase === 'ko' && abhaengigeMitErgebnis(k, s).length > 0) return 'Das Folgespiel läuft schon oder hat ein Ergebnis. Bitte zuerst dort zurücksetzen.';
      delete s.stationsSaetze;
      s.eintrag = null;
      s.stand = null;
      s.alternativen = [];
      s.angefochtenVon = null;
      return null;
    }
  }
  return null;
}

/** Ein fehlerhaftes Ereignis darf das Turnier nie unlesbar machen: es wird übersprungen und gemeldet. */
function sicherAnwenden(z: TurnierZustand, e: LokalesEreignis): TurnierZustand {
  try {
    return anwenden(z, e);
  } catch {
    z.warnungen.push({ ereignis: e.id, text: 'Eintrag konnte nicht verarbeitet werden und wurde übersprungen.', zeit: e.zeit, von: e.autor?.name ?? '' });
    return z;
  }
}

/**
 * Rückgängig gemachte Einträge: Die Leitung nimmt mit „eintrag.zurueckgenommen“ frühere Einträge
 * zurück (oder stellt sie wieder her). Der letzte Stand je Eintrag gilt. Zurücknehmen lassen sich
 * nur Einträge, die vorher im Protokoll stehen – nicht das Anlegen des Turniers und nicht das
 * Rückgängigmachen selbst (dafür gibt es „wiederherstellen“).
 */
/** Nicht rücknehmbare Arten (Turnier anlegen, Rückgängig selbst, Wiederherstellen aus Sicherung, Testnotiz) */
export const NICHT_RUECKGAENGIG: readonly string[] = [
  ART.turnierAngelegt,
  ART.eintragZurueck,
  ART.turnierWiederhergestellt,
  ART.testNotiz,
  // Kassenbuch: Buchungen werden storniert, nie zurückgenommen (Quittungen bleiben gültig)
  ART.startgeldGebucht,
  ART.startgeldStorniert,
  // Prämienauszahlung: Beleg bleibt, Korrektur per Storno
  ART.praemieAusgezahlt,
];

/**
 * Darf dieser Eintrag zurückgenommen werden? Zusätzlich gesperrt: Turnierangaben mit „Namen für
 * Zuschauer“ – diese Einstellung werten auch die Server aus (Datenschutz-Filter), die vom Rückgängig
 * nichts wissen. Sie wird stattdessen neu eingestellt.
 */
/** App-Wertung im Turnier angeboten? (Frage 16A: bei Jugendturnieren standardmäßig aus) */
export function appWertungAn(z: Pick<TurnierZustand, 'jugend' | 'appWertung'>): boolean {
  return z.appWertung ?? !z.jugend;
}

/** Spieler, die laut Jahrgang am Turniertag (bzw. heute) noch nicht 18 sind */
export function minderjaehrigeLautJahrgang(z: Pick<TurnierZustand, 'spieler' | 'datum'>): number {
  const jahr = Number((z.datum ?? new Date().toISOString()).slice(0, 4));
  return Object.values(z.spieler).filter((s) => typeof s.jahrgang === 'number' && jahr - s.jahrgang < 18).length;
}

export function rueckgaengigErlaubt(e: Pick<LokalesEreignis, 'art' | 'daten'>): boolean {
  if (NICHT_RUECKGAENGIG.includes(e.art)) return false;
  if (e.art === ART.turnierDaten && e.daten && typeof e.daten === 'object' && ('enddatum' in e.daten || 'namen' in e.daten || 'wertungUebernommen' in e.daten || 'jugend' in e.daten)) return false;
  return true;
}

export function zurueckgenommeneEintraege(ereignisse: (Pick<LokalesEreignis, 'id' | 'art' | 'daten' | 'autor'> & { status?: LokalesEreignis['status'] })[]): Set<string> {
  const pos = new Map<string, number>();
  ereignisse.forEach((e, i) => {
    if (!pos.has(e.id)) pos.set(e.id, i);
  });
  const stand = new Map<string, boolean>();
  ereignisse.forEach((e, i) => {
    if (e.art !== ART.eintragZurueck || !istLeitung(e.autor, e.status)) return;
    const d = (e.daten ?? {}) as Record<string, unknown>;
    if (!Array.isArray(d.ereignisse)) return;
    const zurueck = d.zurueck !== false;
    for (const id of d.ereignisse.slice(0, 200)) {
      if (typeof id !== 'string') continue;
      const p = pos.get(id);
      if (p === undefined || p >= i) continue;
      const ziel = ereignisse[p]!;
      if (!rueckgaengigErlaubt(ziel)) continue;
      stand.set(id, zurueck);
    }
  });
  return new Set([...stand].filter(([, v]) => v).map(([id]) => id));
}

export function berechnen(alle: LokalesEreignis[], kopf?: { name?: string; datum?: string | null }): TurnierZustand {
  // Vom Server abgelehnte Einträge zählen nie (sie bleiben nur sichtbar, bis das Gerät sie verwirft)
  const ereignisse = alle.some((e) => e.status === 'abgelehnt') ? alle.filter((e) => e.status !== 'abgelehnt') : alle;
  const weg = zurueckgenommeneEintraege(ereignisse);
  const z = leererZustand();
  // Online-Turniere besitzen kein Ereignis „turnier.angelegt“. Der Server-Kopf muss bereits
  // vor der Reducer-Berechnung stehen, damit Konkurrenztage nicht ohne Startdatum verworfen werden.
  if (kopf?.name) z.name = kopf.name;
  if (kopf?.datum) z.datum = kopf.datum;
  const nummern = new Map<string, number>();
  const spielReihenfolgen = new Map<string, { reihenfolge: string[]; laenge: number }>();
  function nummernMerken(k: KonkurrenzZustand) {
    const vorher = spielReihenfolgen.get(k.id);
    if (vorher?.reihenfolge === k.reihenfolge && vorher.laenge === k.reihenfolge.length) return;
    spielReihenfolgen.set(k.id, { reihenfolge: k.reihenfolge, laenge: k.reihenfolge.length });
    for (const id of k.reihenfolge) {
      const key = `${k.id}/${id}`;
      if (!nummern.has(key)) nummern.set(key, nummern.size + 1);
    }
  }
  for (const e of ereignisse) {
    if (e.art === ART.eintragZurueck || weg.has(e.id)) {
      z.anzahlEreignisse++;
    } else {
      sicherAnwenden(z, e);
      const kid = e.daten?.konkurrenz;
      if (typeof kid === 'string' && z.konkurrenzen[kid]) nummernMerken(z.konkurrenzen[kid]!);
    }
  }
  for (const k of Object.values(z.konkurrenzen)) {
    nummernMerken(k);
    for (const spiel of Object.values(k.spiele)) spiel.nummer = nummern.get(`${k.id}/${spiel.id}`);
  }
  z.zurueckgenommen = [...weg];
  return z;
}
