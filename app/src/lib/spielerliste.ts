/**
 * Spielerliste mit Sortierung und Farbfiltern (ab 0.21 gemeinsam für Leitstand und Reiter „Teilnehmer“):
 * Vereinskürzel mit Farbe, erste Gruppe je Spieler, Kategorien je Sortierung, Namensformen und Zeitangaben.
 * Reine Funktionen ohne Oberfläche, damit beide Listen gleich sortieren und filtern.
 */
import { T } from './texte';
import { VEREINSFARBEN, freiesVereinskuerzel, vereinSchluessel, vorgabeFuer } from './engine/vereinsvorgabe';
import { gruppenName, kuerzelVon, spielerName, type SpielerDaten } from './engine/modell';
import { spielerVon, type TurnierZustand } from './engine/zustand';

export type Sortierung = 'gruppe' | 'klasse' | 'verein' | 'name';
export const SORTIERUNGEN: readonly Sortierung[] = ['gruppe', 'klasse', 'verein', 'name'];

/** Feste Farben mit genug Kontrast zu weißer Schrift (auch im dunklen Modus und bei Sonnenlicht) */
export const FARBEN = VEREINSFARBEN;
export const FARBE_OHNE = '#94a3b8';

export interface VereinInfo {
  kurz: string;
  farbe: string;
}

/** Verein → Kürzel (z. B. „TTC Husum“ → „HUS“), eindeutig je Turnier, mit Farbe */
export function vereinKuerzel(z: TurnierZustand): Map<string, VereinInfo> {
  const namen = [...new Set(z.spielerReihe.map((id) => (z.spieler[id]?.verein ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
  const aus = new Map<string, VereinInfo>();
  const vergeben = new Set<string>();
  const jeVerein = new Map<string, VereinInfo>();
  // Festgelegte Kürzel haben Vorrang. Bei konkurrierenden Vorgaben behält
  // der alphabetisch erste Verein das Kürzel und der andere seine Farbe.
  for (const v of namen) {
    const key = vereinSchluessel(v);
    const vorgabe = vorgabeFuer(z.vereinsvorgaben ?? [], v);
    if (!vorgabe || vergeben.has(vorgabe.kurz) || jeVerein.has(key)) continue;
    jeVerein.set(key, { kurz: vorgabe.kurz, farbe: vorgabe.farbe });
    vergeben.add(vorgabe.kurz);
  }
  namen.forEach((v, i) => {
    const key = vereinSchluessel(v);
    let info = jeVerein.get(key);
    if (!info) {
      const kurz = freiesVereinskuerzel(v, vergeben);
      info = { kurz, farbe: vorgabeFuer(z.vereinsvorgaben ?? [], v)?.farbe ?? FARBEN[i % FARBEN.length]! };
      jeVerein.set(key, info);
      vergeben.add(kurz);
    }
    aus.set(v, info);
  });
  return aus;
}

export interface GruppenEintrag {
  schluessel: string;
  titel: string;
  kurz: string;
  rang: number;
}

/** Erste Gruppe (bzw. Konkurrenz) je Spieler, für die Sortierung „Gruppe“ */
export function gruppenJeSpieler(z: TurnierZustand): Map<string, GruppenEintrag> {
  const m = new Map<string, GruppenEintrag>();
  z.konkurrenzReihe.forEach((kid, ki) => {
    const k = z.konkurrenzen[kid]!;
    const kurz = kuerzelVon(k.einst);
    const eintragen = (tn: string, schluessel: string, titel: string, kurzG: string, rang: number) => {
      for (const id of spielerVon(k, tn)) if (!m.has(id)) m.set(id, { schluessel, titel, kurz: kurzG, rang });
    };
    if (k.gruppen.length) {
      const mehr = k.gruppen.length > 1;
      k.gruppen.forEach((g, gi) => {
        for (const tn of g.mitglieder) eintragen(tn, `${kid}#${gi}`, T.leitstand.gruppeTitel(k.einst.name, mehr ? `Gruppe ${gruppenName(gi)}` : null), mehr ? `${kurz} ${gruppenName(gi)}` : kurz, ki * 1000 + gi);
      });
    }
    for (const tn of k.meldungen) eintragen(tn, kid, k.einst.name, kurz, ki * 1000 + 999);
  });
  return m;
}

export interface Kategorie {
  schluessel: string;
  titel: string;
  kurz: string;
  rang: number | string;
}
export interface KategorieMitFarbe extends Kategorie {
  farbe: string;
  anzahl: number;
}

export interface ListenKontext {
  z: TurnierZustand;
  sort: Sortierung;
  nachVorname: boolean;
  vereine: Map<string, VereinInfo>;
  gruppen: Map<string, GruppenEintrag>;
}

export function kontext(z: TurnierZustand, sort: Sortierung, nachVorname: boolean): ListenKontext {
  return { z, sort, nachVorname, vereine: vereinKuerzel(z), gruppen: gruppenJeSpieler(z) };
}

export function vereinVon(c: Pick<ListenKontext, 'z' | 'vereine'>, id: string | undefined): { name: string; kurz: string; farbe: string } {
  const v = (id ? c.z.spieler[id]?.verein : '')?.trim() ?? '';
  const x = c.vereine.get(v);
  return { name: v, kurz: x?.kurz ?? '', farbe: x?.farbe ?? FARBE_OHNE };
}

const LETZTER = '￿';

export function kategorieVon(c: ListenKontext, id: string): Kategorie {
  const s = c.z.spieler[id]!;
  switch (c.sort) {
    case 'gruppe': {
      const g = c.gruppen.get(id);
      return g ? { schluessel: g.schluessel, titel: g.titel, kurz: g.kurz, rang: g.rang } : { schluessel: '~', titel: T.leitstand.ohneGruppe, kurz: '–', rang: 1e9 };
    }
    case 'klasse': {
      const k = (s.klasse ?? '').trim();
      return k ? { schluessel: k.toLowerCase(), titel: k, kurz: k.slice(0, 4), rang: k.toLowerCase() } : { schluessel: '~', titel: T.leitstand.ohneKlasse, kurz: '–', rang: LETZTER };
    }
    case 'verein': {
      const v = vereinVon(c, id);
      return v.name ? { schluessel: v.name, titel: v.name, kurz: v.kurz, rang: v.name.toLowerCase() } : { schluessel: '~', titel: T.leitstand.ohneVerein, kurz: '–', rang: LETZTER };
    }
    default: {
      const b = ((c.nachVorname ? s.vorname : s.nachname || s.vorname)[0] ?? '?').toUpperCase();
      return { schluessel: b, titel: T.leitstand.anfang(c.nachVorname, b), kurz: b, rang: b };
    }
  }
}

/** Kategorien der gegebenen Spieler, sortiert, mit Farbe (Verein: Vereinsfarbe) und Anzahl */
export function kategorienVon(c: ListenKontext, ids: string[]): KategorieMitFarbe[] {
  const m = new Map<string, Kategorie & { anzahl: number; erster: string }>();
  for (const id of ids) {
    const k = kategorieVon(c, id);
    const x = m.get(k.schluessel);
    if (x) x.anzahl++;
    else m.set(k.schluessel, { ...k, anzahl: 1, erster: id });
  }
  const l = [...m.values()].sort((a, b) => (typeof a.rang === 'number' && typeof b.rang === 'number' ? a.rang - b.rang : String(a.rang).localeCompare(String(b.rang), 'de')));
  return l.map(({ erster, ...k }, i) => ({ ...k, farbe: c.sort === 'verein' ? vereinVon(c, erster).farbe : FARBEN[i % FARBEN.length]! }));
}

/** Name in der Liste: „Vorname Nachname“ oder „Nachname, Vorname“ */
export function anzeigeName(s: Pick<SpielerDaten, 'vorname' | 'nachname'>, nachVorname: boolean): string {
  return nachVorname ? spielerName(s) : s.nachname ? `${s.nachname}, ${s.vorname}` : s.vorname;
}

/** Kurzform „Vorname N.“ (ohne Nachnamen nur der Vorname) – für die Tischkacheln */
export function kurzName(s: Pick<SpielerDaten, 'vorname' | 'nachname'> | undefined): string {
  if (!s) return '?';
  const n = s.nachname.trim();
  return n ? `${s.vorname.trim()} ${[...n][0]!.toUpperCase()}.` : s.vorname.trim();
}

/**
 * Ab 0.27 (Leitstand): Kurzform nach der gewählten Namensform – „Vorname N.“ bzw. „Nachname V.“.
 * Ist nur ein Name eingetragen, steht immer der volle Name.
 */
export function kurzNameNach(s: Pick<SpielerDaten, 'vorname' | 'nachname'> | undefined, nachVorname: boolean): string {
  if (!s) return '?';
  const v = s.vorname.trim();
  const n = s.nachname.trim();
  if (!v || !n) return v || n || '?';
  const anfang = (x: string) => `${[...x][0]!.toUpperCase()}.`;
  return nachVorname ? `${v} ${anfang(n)}` : `${n} ${anfang(v)}`;
}

/**
 * Ab 0.27: Kurzformen aller Spieler eines Turniers für den Leitstand. Ergeben zwei Spieler dieselbe Kurzform
 * (z. B. Jan und Jörg Hansen → „Hansen J.“), steht bei beiden der volle Name in der gewählten Reihenfolge.
 */
export function kurzNamenVon(spieler: Record<string, Pick<SpielerDaten, 'vorname' | 'nachname'> | undefined>, nachVorname: boolean): Map<string, string> {
  const kurz = new Map<string, string>();
  const zahl = new Map<string, number>();
  for (const id of Object.keys(spieler)) {
    const s = spieler[id];
    if (!s) continue;
    const k = kurzNameNach(s, nachVorname);
    kurz.set(id, k);
    zahl.set(k.toLowerCase(), (zahl.get(k.toLowerCase()) ?? 0) + 1);
  }
  for (const [id, k] of kurz) {
    if ((zahl.get(k.toLowerCase()) ?? 0) < 2) continue;
    const s = spieler[id]!;
    kurz.set(id, nachVorname ? spielerName(s) : `${s.nachname.trim()} ${s.vorname.trim()}`.trim());
  }
  return kurz;
}

/** Wählbare Mindestpausen in Minuten (Tische und Leitstand); ein abweichender gespeicherter Wert wird einsortiert */
export const MINDESTPAUSEN: readonly number[] = [0, 2, 3, 5, 8, 10, 15];
export function mindestpauseWahl(aktuell: number): number[] {
  return MINDESTPAUSEN.includes(aktuell) ? [...MINDESTPAUSEN] : [...MINDESTPAUSEN, aktuell].sort((a, b) => a - b);
}

/**
 * Ab 0.27: Wartezeit einer Spielseite in Minuten = die des am längsten wartenden Spielers der Seite
 * (Infinity = mindestens einer hat im Turnier noch nicht gespielt). `warten` aus wartezeiten().
 */
export function seitenWartezeit(ids: string[], warten: Map<string, number>): number {
  if (!ids.length) return -1;
  let w = -1;
  for (const id of ids) w = Math.max(w, warten.get(id) ?? Infinity);
  return w;
}

/**
 * Bei welcher Seite die Wartezeit steht: nur bei der Seite, die länger wartet (bei Gleichstand bei beiden).
 * Haben beide Seiten noch nicht gespielt, steht nichts dabei.
 */
export function wartezeitBei(wa: number, wb: number): { a: boolean; b: boolean } {
  if (wa < 0 || wb < 0) return { a: wa >= 0 && wa !== Infinity, b: wb >= 0 && wb !== Infinity };
  if (wa === Infinity && wb === Infinity) return { a: false, b: false };
  return { a: wa >= wb, b: wb >= wa };
}

/** Gruppierte Zeilen: je Kategorie die passenden Spieler, nach Anzeigename sortiert */
export function zeilenVon(c: ListenKontext, ids: string[]): { k: KategorieMitFarbe; ids: string[] }[] {
  const kat = kategorienVon(c, ids);
  const je = new Map<string, string[]>();
  for (const id of ids) {
    const s = kategorieVon(c, id).schluessel;
    (je.get(s) ?? je.set(s, []).get(s)!).push(id);
  }
  return kat
    .map((k) => ({ k, ids: (je.get(k.schluessel) ?? []).sort((a, b) => anzeigeName(c.z.spieler[a]!, c.nachVorname).localeCompare(anzeigeName(c.z.spieler[b]!, c.nachVorname), 'de')) }))
    .filter((x) => x.ids.length);
}

/** Suche und Farbfilter anwenden */
export function filtern(c: ListenKontext, ids: string[], suche: string, filter: string | null): string[] {
  const q = suche.trim().toLowerCase();
  return ids.filter((id) => (!q || `${spielerName(c.z.spieler[id])} ${c.z.spieler[id]?.verein ?? ''}`.toLowerCase().includes(q)) && (!filter || kategorieVon(c, id).schluessel === filter));
}

/** Dauer in Worten: „gerade eben“, „12 Min.“, „1 Std. 5 Min.“, „über 2 Tage“ */
export function dauerText(min: number): string {
  if (!Number.isFinite(min) || min < 1) return T.leitstand.geradeEben;
  if (min < 60) return `${Math.floor(min)} Min.`;
  if (min < 1440) {
    const h = Math.floor(min / 60);
    const m = Math.floor(min % 60);
    return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
  }
  const t = Math.floor(min / 1440);
  return t === 1 ? 'über 1 Tag' : `über ${t} Tage`;
}

/**
 * Spalten offener Spiele je Konkurrenz (ab 0.21): Bei genug Breite stehen die Konkurrenzen nebeneinander und jede
 * bekommt mehrere Spalten (mehr für die mit mehr Spielen), sonst untereinander mit je allen Spalten.
 */
export function spaltenVerteilen(gesamt: number, anzahlJe: number[]): { je: number[]; nebeneinander: boolean } {
  const g = Math.max(1, Math.floor(gesamt));
  const n = anzahlJe.length;
  if (!n) return { je: [], nebeneinander: false };
  if (n > g) return { je: anzahlJe.map(() => g), nebeneinander: false };
  const je = anzahlJe.map(() => Math.floor(g / n));
  let rest = g - je.reduce((a, b) => a + b, 0);
  // Übrige Spalten an die Konkurrenzen mit den meisten Spielen je Spalte
  while (rest > 0) {
    let best = 0;
    for (let i = 1; i < n; i++) if (anzahlJe[i]! / je[i]! > anzahlJe[best]! / je[best]!) best = i;
    je[best]!++;
    rest--;
  }
  // Nicht mehr Spalten als Spiele (mindestens 1)
  return { je: je.map((s, i) => Math.max(1, Math.min(s, anzahlJe[i]! || 1))), nebeneinander: true };
}

/** Ab 0.33: Sortierung der Meldelisten in Konkurrenzen und im Reiter „Teilnehmer“. */
export type MeldeSortierung = 'nachname' | 'vorname' | 'ttr_ab' | 'ttr_auf' | 'verein' | 'klasse';
export const MELDE_SORTIERUNGEN: readonly MeldeSortierung[] = ['nachname', 'vorname', 'ttr_ab', 'ttr_auf', 'verein', 'klasse'];

export type MeldeSpieler = Pick<SpielerDaten, 'vorname' | 'nachname' | 'verein'> & {
  ttr?: number | null;
  klasse?: string | null;
};

/**
 * Stabile Sortierung für Meldungen und Paar-Auswahllisten. Fehlende TTR-/Klassenwerte stehen
 * unabhängig von der Richtung immer am Ende; Namen sind die letzte gemeinsame Sortierstufe.
 */
export function meldeSortieren(ids: readonly string[], spieler: Record<string, MeldeSpieler | undefined>, sortierung: MeldeSortierung): string[] {
  const text = (id: string, feld: 'nachname' | 'vorname' | 'verein' | 'klasse') => (spieler[id]?.[feld] ?? '').trim();
  const nameVergleich = (a: string, b: string) =>
    text(a, 'nachname').localeCompare(text(b, 'nachname'), 'de') || text(a, 'vorname').localeCompare(text(b, 'vorname'), 'de') || a.localeCompare(b, 'de');
  return [...ids].sort((a, b) => {
    if (sortierung === 'ttr_ab' || sortierung === 'ttr_auf') {
      const ta = spieler[a]?.ttr;
      const tb = spieler[b]?.ttr;
      const va = typeof ta === 'number' && Number.isFinite(ta);
      const vb = typeof tb === 'number' && Number.isFinite(tb);
      if (va !== vb) return va ? -1 : 1;
      if (va && vb && ta !== tb) return sortierung === 'ttr_ab' ? tb! - ta! : ta! - tb!;
    } else if (sortierung !== 'nachname' && sortierung !== 'vorname') {
      const feld = sortierung === 'verein' ? 'verein' : 'klasse';
      const va = text(a, feld);
      const vb = text(b, feld);
      if (!!va !== !!vb) return va ? -1 : 1;
      const vergleich = va.localeCompare(vb, 'de');
      if (vergleich) return vergleich;
    } else if (sortierung === 'vorname') {
      const vergleich = text(a, 'vorname').localeCompare(text(b, 'vorname'), 'de') || text(a, 'nachname').localeCompare(text(b, 'nachname'), 'de');
      if (vergleich) return vergleich;
    }
    return nameVergleich(a, b);
  });
}
