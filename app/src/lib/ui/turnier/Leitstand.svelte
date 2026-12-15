<script lang="ts">
  import { farbeVonKonkurrenz } from '../../engine/konkurrenzfarbe';
  import { gptLocalStorage } from '../../gptSpeicher';
  import type { Snippet } from 'svelte';
  import { ART, PAUSE_KONTINGENT_WAHL, PAUSE_MAX_SPIELER, PAUSE_SPERRE_WAHL, PAUSE_WAHL } from '@shared/protokoll';
  import { onDestroy, untrack } from 'svelte';
  import { Ansager, ansageText, aufrufeVon, neueAufrufe } from '../../ansage';
  import ZeitplanKarte from './ZeitplanKarte.svelte';
  import { ergebnisHerkunft, spielNummer } from '../../engine/abfragen';
  import { linkZu } from '../../router.svelte';
  import { T } from '../../texte';
  import {
    alleSpiele,
    anstehendeSpiele,
    beendeteSpiele,
    ergebnisFehlt,
    fehlendeCheckins,
    name,
    nameLang,
    rundeVon,
    tischKonkurrenzVon,
    tischAnordnung,
    tische,
    tischVon,
    verliererAmTisch,
    wartezeiten,
    type Anstehend,
  } from '../../engine/abfragen';
  import { ergebnisTeile } from '../../engine/ergebnis';
  import { gruppenName, gruppeTitel, kuerzelVon, spielerName, uhrzeitText, type KonkurrenzZustand, type Spiel } from '../../engine/modell';
  import { alleOffenenAufgerufenen, gruppeAufrufZuruecknehmbar, gruppeZuweisbar, inPause, spielerVon, TISCHPLAN_MAX_FELDER, TISCHPLAN_MAX_SPALTEN, tischplanLesen, type TurnierZustand } from '../../engine/zustand';
  import { zeitplanGedrosselt, zeitplanSofort } from '../../engine/zeitplan';
  import { pausePruefen, type PausenPruefung } from '../../engine/pausenpruefung';
  import { tischAnzeige, zuletztAmTisch, type TischAnzeige } from '../../engine/tischanzeige';
  import TischFlaeche from './TischFlaeche.svelte';
  import SpielstartDialog from './SpielstartDialog.svelte';
  import { kassenZeile, startgeldKassiert } from '../../engine/kasse';
  import { automatik, autoNochAmTisch, autoSchreiben, geraetAendern, geraetVon, anstossen } from '../../automatik.svelte';
  import { alsEineAktion } from '../../aktion';
  import { dauerText, filtern, kategorienVon, kontext, kurzNamenVon, mindestpauseWahl, seitenWartezeit, spaltenVerteilen, vereinVon, zeilenVon, type Sortierung } from '../../spielerliste';
  import Hilfe from '../Hilfe.svelte';
  import SpielerFilter from '../SpielerFilter.svelte';
  import PlanenDialog from './PlanenDialog.svelte';
  import Stufenwechsel from './Stufenwechsel.svelte';
  import GruppenAufruf from './GruppenAufruf.svelte';

  /**
   * Leitstand (ab 0.19) für Turnierleitung und Helfer mit „Spielaufruf“, vor allem am PC: Tische in Hallenanordnung,
   * offene Spiele je Konkurrenz (Ziehen auf einen Tisch oder Auswahl „Auf Tisch …“, Vorplanen), Spielerliste mit
   * Sortierung, Farbfiltern und Pausen, Spielzettel-Ablauf (Start, Spielende) und fehlende Ergebnisse. Ab 0.21: alle
   * Schalter im dunklen Kopf (Spielerliste, Zahnrad für Reihen, Seite und Tischzahl). Ab 0.23: Turniername, Postfach
   * und Verbindung stehen im selben Balken (Snippet `titel`), die Farberklärung im ⓘ der Tische, die Namensform im
   * Zahnrad; die Tische lassen sich wie in der Halle anordnen (Hallenplan, turnier.daten.tischplan). Am Handy und
   * Tablet stehen die Bereiche untereinander.
   */
  let {
    z,
    turnierId,
    leitung = false,
    kassenRecht = false,
    schiriHelfer = [],
    darfAufrufen = true,
    darfSpielVerwalten = false,
    darfPause = true,
    ich = null,
    eintragen,
    oeffnen,
    titel,
  }: {
    z: TurnierZustand;
    turnierId: string;
    leitung?: boolean;
    kassenRecht?: boolean;
    schiriHelfer?: string[];
    darfAufrufen?: boolean;
    /** Ab 0.36: Spielabbruch nur Leitung/Helfer mit ausdrücklich „aufruf“ */
    darfSpielVerwalten?: boolean;
    darfPause?: boolean;
    /** Spieler mit Helfer-Recht: eigene Spiele ruft die Leitung auf */
    ich?: string | null;
    eintragen: (art: string, d: Record<string, unknown>, opt?: { still?: boolean }) => Promise<unknown>;
    oeffnen: (s: Spiel) => void;
    /** Turniername, Postfach und Verbindung (ab 0.23 im dunklen Balken statt einer eigenen Zeile darüber) */
    titel?: Snippet;
  } = $props();

  let ersatzSpieler = $state<string | null>(null);
  let schiriDialog = $state<HTMLDialogElement>();
  let schiriZuweisung = $state<{ spiel: Spiel; tisch: number } | null>(null);
  let schiriAuswahl = $state('');
  let schiriName = $state('');
  $effect(() => {
    if (schiriDialog && !schiriDialog.open) schiriDialog.showModal();
  });
  let verfuegbarSpieler = $state<string | null>(null);
  let verfuegbarEingabe = $state('');
  let verfuegbarDialog = $state<HTMLDialogElement>();
  $effect(() => {
    if (verfuegbarDialog && !verfuegbarDialog.open) verfuegbarDialog.showModal();
  });
  const verfuegbarTermin = $derived(Date.parse(verfuegbarEingabe));
  function verfuegbarkeitOeffnen(id: string) {
    verfuegbarSpieler = id;
    const zeit = new Date(z.verfuegbarAb[id] ?? Date.now() + 60 * 60_000);
    verfuegbarEingabe = new Date(zeit.getTime() - zeit.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  }
  async function verfuegbarkeitSpeichern(loeschen = false) {
    if (!verfuegbarSpieler || (!loeschen && !(verfuegbarTermin > Date.now()))) return;
    if (await senden(ART.turnierDaten, {
      verfuegbarSpieler, verfuegbarAb: loeschen ? null : new Date(verfuegbarTermin).toISOString(),
    })) verfuegbarSpieler = null;
  }
  const ersatzKonkurrenzen = $derived(ersatzSpieler ? ersetzbareKonkurrenzen(ersatzSpieler) : []);
  function ersetzbareKonkurrenzen(id: string) {
    return z.konkurrenzReihe.map(kid => z.konkurrenzen[kid]!).filter(k =>
      k.einst.art !== 'mannschaft' && k.status !== 'beendet' && (k.gestartet.gruppen || k.gestartet.ko)
      && k.meldungen.some(tn => spielerVon(k, tn).includes(id)));
  }
  let jetzt = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (jetzt = Date.now()), 15_000);
    return () => clearInterval(t);
  });

  /* ---------- Ansicht (je Gerät gemerkt) ---------- */
  interface Ansicht {
    seite: 'links' | 'rechts';
    liste: boolean;
    reihen: number;
    sort: Sortierung;
    nachVorname: boolean;
    pauseMin: number;
    tab: 'offen' | 'ergebnisse';
    /** Ab 08.12.2026: Pauseneinstellungen in der Spielerliste aufgeklappt */
    pausenOffen: boolean;
  }
  const ANSICHT_SCHLUESSEL = 'tt-leitstand';
  const breitAnfang = typeof matchMedia === 'function' ? matchMedia('(min-width: 1100px)').matches : true;
  function ansichtLesen(): Ansicht {
    const std: Ansicht = { seite: 'links', liste: breitAnfang, reihen: 2, sort: 'verein', nachVorname: true, pauseMin: 15, tab: 'offen', pausenOffen: false };
    try {
      const x = JSON.parse(gptLocalStorage.getItem(ANSICHT_SCHLUESSEL) ?? 'null') as Partial<Ansicht> | null;
      if (!x || typeof x !== 'object') return std;
      return {
        // ab 07.12.2026 feste Aufteilung: Menü, Spieler, Tische, offene Spiele – die Liste steht immer links
        seite: 'links',
        liste: breitAnfang ? x.liste !== false : false,
        reihen: [1, 2, 3, 4].includes(x.reihen as number) ? (x.reihen as number) : 2,
        sort: (['gruppe', 'klasse', 'verein', 'name'] as const).includes(x.sort as Sortierung) ? (x.sort as Sortierung) : 'verein',
        nachVorname: x.nachVorname !== false,
        pauseMin: (PAUSE_WAHL as readonly number[]).includes(x.pauseMin as number) ? (x.pauseMin as number) : 15,
        tab: x.tab === 'ergebnisse' ? 'ergebnisse' : 'offen',
        pausenOffen: x.pausenOffen === true,
      };
    } catch {
      return std;
    }
  }
  let ansicht = $state<Ansicht>(ansichtLesen());
  function ansichtSetzen(neu: Partial<Ansicht>) {
    ansicht = { ...ansicht, ...neu };
    try {
      gptLocalStorage.setItem(ANSICHT_SCHLUESSEL, JSON.stringify(ansicht));
    } catch {
      /* ohne Speicher gilt die Ansicht nur bis zum Neuladen */
    }
  }

  /* ---------- Zahnrad: Tischreihen, Seite der Spielerliste, Tischzahl ---------- */
  let menue = $state(false);
  let menueOrt: HTMLElement | undefined = $state();
  function menueAussen(e: MouseEvent) {
    if (menue && menueOrt && !menueOrt.contains(e.target as Node)) menue = false;
  }
  function menueTaste(e: KeyboardEvent) {
    if (menue && e.key === 'Escape') menue = false;
  }
  const tischZahl = $derived(z.tische ?? tische(z).length);
  async function tischeSetzen(n: number) {
    if (!leitung || n < 1 || n > 200) return;
    const nochBelegt = n < tischZahl && tischListe.some(t => t.nr > n && t.spiel);
    if (await senden(ART.turnierDaten, { tische: n })) melden(nochBelegt ? T.leitstand.tischeWeniger(n) : '');
  }

  /* ---------- Meldungen ---------- */
  let meldung = $state('');
  let meldungTimer: ReturnType<typeof setTimeout> | undefined;
  function melden(text: string) {
    meldung = text;
    clearTimeout(meldungTimer);
    if (text) meldungTimer = setTimeout(() => (meldung = ''), 15_000);
  }
  async function senden(art: string, d: Record<string, unknown>): Promise<boolean> {
    try {
      await eintragen(art, d);
      return true;
    } catch (x) {
      melden(x instanceof Error ? x.message : String(x));
      return false;
    }
  }

  /* ---------- Automatik (nur Leitung schaltet hier) ---------- */
  const geraet = $derived(geraetVon(turnierId));
  /** Ab 08.12.2026: Beim Einschalten fragen, ob alle Tische belegt werden; beim Ausschalten automatische Aufrufe zurücknehmen */
  let autoFrage = $state(false);
  let autoFrageDialog = $state<HTMLDialogElement>();
  $effect(() => {
    if (autoFrageDialog && !autoFrageDialog.open) autoFrageDialog.showModal();
  });
  let autoZurueck = $state<Spiel[]>([]);
  function automatikUmschalten() {
    if (!geraet.automatisch) {
      autoZurueck = [];
      autoFrage = true;
      return;
    }
    geraetAendern(turnierId, { automatisch: false });
    autoZurueck = autoNochAmTisch(turnierId, z);
    if (!autoZurueck.length) autoSchreiben(turnierId, []);
    melden(T.leitstand.automatikAusgeschaltet);
  }
  async function automatikEinschalten(alle: boolean) {
    autoFrage = false;
    autoSchreiben(turnierId, []);
    // erst die Tische festlegen, dann einschalten – sonst belegt die Automatik schon vorher
    if (!(await senden(ART.turnierDaten, { autoAlle: alle }))) return;
    geraetAendern(turnierId, { automatisch: true });
    anstossen(turnierId);
    melden(alle ? T.leitstand.autoAlleHinweis : T.leitstand.autoNeinHinweis);
  }
  /** Ab 08.12.2026: Haken an einem Tisch setzt die Automatik dort sofort in Gang */
  async function autoTischSetzen(nr: number, an: boolean) {
    if ((await senden(ART.turnierDaten, { autoTisch: nr, autoAktiv: an })) && an) anstossen(turnierId);
  }
  async function autoZuruecknehmen() {
    const liste = autoZurueck;
    autoZurueck = [];
    autoSchreiben(turnierId, []);
    await alsEineAktion(async () => {
      for (const s of liste) await senden(ART.spielAufrufZurueck, { konkurrenz: s.konkurrenz, spiel: s.id });
    });
    melden(T.tische.autoZurueckGemacht(liste.length));
  }
  function autoBehalten() {
    autoZurueck = [];
    autoSchreiben(turnierId, []);
  }

  /* ---------- Ansage am Gerät (ab 08.12.2026 auch im Leitstand) ---------- */
  const ansager = new Ansager();
  let tonBereit = $state(false);
  let keineStimme = $state(false);
  const bekannt = new Set<string>();
  async function ansageEin(an: boolean) {
    geraetAendern(turnierId, { ansage: an });
    if (!an) {
      ansager.stoppen();
      return;
    }
    keineStimme = false;
    tonBereit = await ansager.freischalten();
    keineStimme = !tonBereit;
    for (const a of aufrufeVon(z)) bekannt.add(a.schluessel); // nur künftige Aufrufe ansagen
  }
  $effect(() => {
    const neu = neueAufrufe(bekannt, aufrufeVon(z));
    if (!tonBereit || !geraet.ansage) return;
    for (const a of neu) untrack(() => ansager.sagen(ansageText(z, a)));
  });
  function wiederholen(s: Spiel) {
    const a = aufrufeVon(z).find((x) => x.spiel.id === s.id && x.spiel.konkurrenz === s.konkurrenz);
    if (a) ansager.sagen(ansageText(z, a));
  }
  onDestroy(() => ansager.stoppen());

  /* ---------- Hilfsdaten ---------- */
  const laufend = $derived(alleOffenenAufgerufenen(z));
  /** Ab 08.12.2026: „Tag beenden“ nur bei Turnieren über mehrere Tage */
  const mehrtaegig = $derived(!!z.datum && !!z.enddatum && z.enddatum > z.datum);
  /** Spieler → Spiel am Tisch (aufgerufen oder laufend) */
  const amTisch = $derived.by(() => {
    const m = new Map<string, Spiel>();
    for (const s of laufend) {
      const k = z.konkurrenzen[s.konkurrenz]!;
      for (const id of [...spielerVon(k, s.a), ...spielerVon(k, s.b)]) m.set(id, s);
    }
    return m;
  });
  const warten = $derived(wartezeiten(z, jetzt));
  const lk = $derived(kontext(z, ansicht.sort, ansicht.nachVorname));
  /** Ab 0.27: Namen im Leitstand nach der Namensform im Zahnrad („Vorname N.“ bzw. „Nachname V.“, ein Name = voll) */
  const kn = $derived(kurzNamenVon(z.spieler, ansicht.nachVorname));
  function kurz(id: string): string {
    return kn.get(id) ?? spielerName(z.spieler[id]);
  }

  /* ---------- Spielerliste ---------- */
  let suche = $state('');
  let filter = $state<string | null>(null);
  let auswahl = $state<Record<string, boolean>>({});
  const listeSpieler = $derived(z.spielerReihe.filter((id) => z.spieler[id] && !z.spieler[id]!.begleitung));
  const kategorien = $derived(kategorienVon(lk, listeSpieler));
  const aktiverFilter = $derived(filter && kategorien.some((k) => k.schluessel === filter) ? filter : null);
  const gezeigt = $derived(filtern(lk, listeSpieler, suche, aktiverFilter));
  const zeilen = $derived(zeilenVon(lk, gezeigt));
  const ausgewaehlt = $derived(Object.keys(auswahl).filter((id) => auswahl[id] && z.spieler[id]));
  function waehlen(id: string) {
    auswahl = { ...auswahl, [id]: !auswahl[id] };
  }
  function alleGezeigten() {
    const neu = { ...auswahl };
    for (const id of gezeigt) neu[id] = true;
    auswahl = neu;
  }

  /* ---------- Pause ---------- */
  /** Ab 0.27: Mindestpause zwischen zwei Spielen (wie im Reiter „Tische“, nur Turnierleitung) */
  async function mindestpauseSetzen(min: number) {
    if (!leitung || !Number.isInteger(min) || min < 0) return;
    if (await senden(ART.turnierDaten, { pause: min })) melden(T.leitstand.mindestpauseNur(min === 0 ? T.tische.pauseAus : T.tische.pauseMin(min)));
  }
  /** Ab 08.12.2026: Grenzen für Pausen vom Pausenkiosk (nur Turnierleitung) */
  async function pausenGrenzeSetzen(feld: 'pauseKontingent' | 'pauseSperre', min: number) {
    if (!leitung || !Number.isInteger(min) || min < 0) return;
    if (!(await senden(ART.turnierDaten, { [feld]: min }))) return;
    melden(feld === 'pauseKontingent'
      ? T.leitstand.pauseKontingentNur(min ? T.tische.pauseMin(min) : T.leitstand.ohneGrenze)
      : T.leitstand.pauseSperreNur(min ? T.tische.pauseMin(min) : T.leitstand.keineSperre));
  }
  let pauseDialog = $state<{ ids: string[]; uebersprungen: number; pruefung: PausenPruefung } | null>(null);
  let pauseDialogElement = $state<HTMLDialogElement>();
  let pauseTrotzdemKnopf = $state<HTMLButtonElement>();
  let pauseAbbrechenKnopf = $state<HTMLButtonElement>();
  $effect(() => {
    const dialog = pauseDialogElement;
    const pruefung = pauseDialog?.pruefung;
    if (!dialog || !pruefung) return;
    if (!dialog.open) dialog.showModal();
    (pruefung.stocken ? pauseAbbrechenKnopf : pauseTrotzdemKnopf)?.focus();
  });
  function pausePrognose(ids: string[], minuten: number): PausenPruefung {
    const nun = Date.now();
    return pausePruefen(z, ids, new Date(nun).toISOString(), new Date(nun + minuten * 60_000).toISOString(), new Date(nun).toISOString(), PAUSE_WAHL);
  }
  async function pauseEintragen(ids: string[], uebersprungen: number) {
    const bis = Date.now() + ansicht.pauseMin * 60_000;
    let ok = true;
    await alsEineAktion(async () => {
      for (let i = 0; i < ids.length; i += PAUSE_MAX_SPIELER) ok = (await senden(ART.spielerPause, { spieler: ids.slice(i, i + PAUSE_MAX_SPIELER), bis: new Date(bis).toISOString() })) && ok;
    });
    if (!ok) return;
    auswahl = {};
    melden(T.leitstand.pauseVergeben(ids.length, uhrzeitText(bis), uebersprungen));
  }
  async function pauseVergeben() {
    const ids = ausgewaehlt;
    if (!ids.length) return melden(T.leitstand.pauseNiemand);
    const frei = ids.filter((id) => !amTisch.has(id) && id !== ich);
    if (!frei.length) return melden(T.leitstand.pauseAlleAmTisch);
    const pruefung = pausePrognose(frei, ansicht.pauseMin);
    if (pruefung.betroffen) {
      pauseDialog = { ids: frei, uebersprungen: ids.length - frei.length, pruefung };
      return;
    }
    await pauseEintragen(frei, ids.length - frei.length);
  }
  /** Ab 10.12.2026: Dialog kann lange offen stehen – direkt vor dem Eintragen erneut gegen den Tischstand prüfen. */
  function pauseDialogFiltern(aktuell: { ids: string[]; uebersprungen: number }) {
    const ids = aktuell.ids.filter((id) => !amTisch.has(id) && id !== ich);
    return { ids, uebersprungen: aktuell.uebersprungen + aktuell.ids.length - ids.length };
  }
  function pauseDialogSchliessen() {
    pauseDialogElement?.close();
    pauseDialog = null;
  }
  async function pauseTrotzdem() {
    const aktuell = pauseDialog;
    pauseDialogSchliessen();
    if (!aktuell) return;
    const { ids, uebersprungen } = pauseDialogFiltern(aktuell);
    if (!ids.length) return melden(T.leitstand.pauseAlleAmTisch);
    await pauseEintragen(ids, uebersprungen);
  }
  async function pauseKuerzerLeitung() {
    const aktuell = pauseDialog;
    const minuten = aktuell?.pruefung.laengsteOhneKollision;
    if (!aktuell || minuten === undefined) return;
    const { ids, uebersprungen } = pauseDialogFiltern(aktuell);
    if (!ids.length) {
      pauseDialogSchliessen();
      return melden(T.leitstand.pauseAlleAmTisch);
    }
    ansichtSetzen({ pauseMin: minuten });
    const pruefung = pausePrognose(ids, minuten);
    if (pruefung.betroffen) pauseDialog = { ...aktuell, ids, uebersprungen, pruefung };
    else {
      pauseDialogSchliessen();
      await pauseEintragen(ids, uebersprungen);
    }
  }
  async function pauseBeenden(ids: string[], einzeln: string | null = null) {
    const betroffen = ids.filter((id) => inPause(z, id, Date.now()) && id !== ich);
    if (!betroffen.length) return melden(einzeln ? '' : T.leitstand.pauseEndeNiemand);
    if (!(await senden(ART.spielerPauseEnde, { spieler: betroffen.slice(0, PAUSE_MAX_SPIELER) }))) return;
    if (!einzeln) auswahl = {};
    melden(einzeln ? T.leitstand.pauseEndeVonFertig(einzeln) : T.leitstand.pauseEndeFertig);
  }

  /* ---------- Tische ---------- */
  const tischListe = $derived(tische(z));
  const tischBilder = $derived(new Map(tischListe.map(t => [t.nr, tischAnzeige(z, t, jetzt, null)])));
  function grafik(a: TischAnzeige): TischAnzeige {
    // Die gewählte Namensform des Leitstands bleibt auch auf der Spielfläche erhalten.
    const s = a.spiel;
    if (!s || !a.a || !a.b) return a;
    return { ...a, a: { ...a.a, name: seiteText(s, 'a').name }, b: { ...a.b, name: seiteText(s, 'b').name } };
  }
  /** Ab 0.23: Anordnung wie in der Halle (Hallenplan der Leitung) oder der Reihe nach in `reihen` Reihen */
  const anordnung = $derived(tischAnordnung(z.tischplan, tischListe, Math.ceil(tischListe.length / ansicht.reihen)));
  const spalten = $derived(anordnung.spalten);
  const mitVerein = $derived(spalten <= 4);
  const freieTische = $derived(tischListe.filter(t => !t.spiel && !t.gruppe && !t.gesperrt).length);
  function minutenSeit(iso: string | null | undefined): number {
    const t = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(t) ? Math.max(0, Math.floor((jetzt - t) / 60_000)) : 0;
  }
  /** Seite eines Spiels: Name (Kurzform nach der Namensform, Mannschaften voll), Vereinskürzel und -farbe */
  function seiteText(s: Spiel, seite: 'a' | 'b'): { name: string; verein: string; farbe: string; titel: string } {
    const k = z.konkurrenzen[s.konkurrenz]!;
    const tn = seite === 'a' ? s.a : s.b;
    const ids = spielerVon(k, tn);
    const v = vereinVon(lk, ids[0]);
    const einzel = ids.length === 1 && tn === ids[0];
    const voll = name(z, tn, k);
    const m = tn ? k.mannschaften?.[tn] : undefined;
    return {
      name: !m ? ids.map((id) => kurz(id)).join(' / ') || voll : voll,
      verein: einzel ? v.kurz : '',
      farbe: v.farbe,
      titel: einzel && v.name ? `${spielerName(z.spieler[ids[0]!])} · ${v.name}` : voll,
    };
  }
  function paarText(s: Spiel): string {
    return `${seiteText(s, 'a').name} – ${seiteText(s, 'b').name}`;
  }
  function warteKennung(s: Spiel, seite: 'a' | 'b') {
    return `${s.konkurrenz}/${s.id}/${seite}`;
  }
  const wartendeSeiten = $derived.by(() => {
    if (!warten.size) return new Map<string, number>();
    const seiten = new Map<string, { zeile: string; minuten: number }>();
    for (const { spiel } of anstehend) {
      const k = z.konkurrenzen[spiel.konkurrenz]!;
      for (const seite of SEITEN) {
        const ids = spielerVon(k, spiel[seite]);
        if (!ids.length || ids.some(id => amTisch.has(id))) continue;
        const key = ids.slice().sort().join('/');
        if (!seiten.has(key)) seiten.set(key, { zeile: warteKennung(spiel, seite), minuten: seitenWartezeit(ids, warten) });
      }
    }
    const werte = [...seiten.values()].sort((a, b) => b.minuten - a.minuten);
    return new Map(werte.slice(0, Math.ceil(werte.length / 4)).map(x => [x.zeile, x.minuten]));
  });
  const laengsteWartezeiten = $derived(new Set(listeSpieler.filter(id => !amTisch.has(id) && warten.has(id))
    .sort((a, b) => warten.get(b)! - warten.get(a)!).slice(0, 5)));
  function wartezeitText(w: number): string {
    return w === Infinity ? T.leitstand.wartezeitNie : dauerText(w);
  }
  /** Konkurrenz und Gruppe eines Spiels in Worten, z. B. „Herren A · Gruppe B“ */
  function ortLang(s: Spiel): string {
    const k = z.konkurrenzen[s.konkurrenz]!;
    const g = s.phase === 'gruppen' && s.gruppe !== null && k.gruppen.length > 1 ? ` · Gruppe ${gruppenName(s.gruppe)}` : '';
    return `${k.einst.name}${g}`;
  }
  /** Ab 08.12.2026: Läuft nur eine Konkurrenz, entfallen Konkurrenzwahl und -anzeige am Tisch */
  const mehrereKonkurrenzen = $derived(z.konkurrenzReihe.length > 1);
  /** Ab 08.12.2026: Farbe je Konkurrenz (Rahmen um Tischkachel und offene Spiele, nur bei mehreren Konkurrenzen) */
  function konkurrenzFarbe(kid: string): string {
    return farbeVonKonkurrenz(z.konkurrenzReihe, kid);
  }
  /** Kurzangabe der am Tisch gespielten Konkurrenz (Kürzel, Gruppe) – oben im Band */
  function ortKurz(s: Spiel): string {
    const k = z.konkurrenzen[s.konkurrenz]!;
    const g = s.phase === 'gruppen' && s.gruppe !== null && k.gruppen.length > 1 ? `Gruppe ${gruppenName(s.gruppe)}` : '';
    return [mehrereKonkurrenzen ? kuerzelVon(k.einst) : '', g].filter(Boolean).join(' · ');
  }
  async function tischKonkurrenzSetzen(nr: number, kid: string) {
    await senden(ART.tischKonkurrenz, { tisch: nr, konkurrenz: kid || null });
  }
  let startDialogSpiel = $state<Spiel | null>(null);
  async function starten(s: Spiel) {
    if (kassenRecht && startgeldKassiert(z) && fehlendeCheckins(z, s).some((id) => kassenZeile(z, id).offen > 0)) {
      startDialogSpiel = s;
      return;
    }
    await senden(ART.spielGestartet, { konkurrenz: s.konkurrenz, spiel: s.id });
    melden('');
  }
  async function spielende(s: Spiel) {
    const nr = s.tisch;
    if (await senden(ART.spielZettelZurueck, { konkurrenz: s.konkurrenz, spiel: s.id })) melden(T.leitstand.endeMeldung(nr ?? 0));
  }
  async function spielAbbrechen(s: Spiel) {
    if (!confirm(T.tische.spielAbbrechenFrage)) return;
    const nr = s.tisch;
    menueZu();
    if (await senden(ART.spielAbgebrochen, { konkurrenz: s.konkurrenz, spiel: s.id })) melden(T.tische.abgebrochenMeldung(nr ?? 0));
  }
  async function aufrufZurueck(s: Spiel) {
    const nr = s.tisch;
    automatik(turnierId).zurueckstellen(s);
    if (await senden(ART.spielAufrufZurueck, { konkurrenz: s.konkurrenz, spiel: s.id })) melden(T.leitstand.zurueckMeldung(nr ?? 0));
  }
  async function freigeben(nr: number) {
    await senden(ART.tischGesperrt, { nr, gesperrt: false });
  }

  function mitSchiriName(s: Spiel): boolean {
    return !!s.schiri?.name;
  }
  /* ---------- Ab 0.37: Gruppen am Tisch – Auswahl, Ergebnisse, Rückgabe, Aufruf zurücknehmen ---------- */
  /** Gruppen, die jetzt an einen Tisch können (auch in der Auswahl freier Tische) */
  const zuweisbareGruppen = $derived.by(() => {
    jetzt;
    const aus: { k: KonkurrenzZustand; nr: number; offen: number }[] = [];
    for (const kid of z.konkurrenzReihe) {
      const k = z.konkurrenzen[kid]!;
      for (const g of k.gruppen) {
        if (!gruppeZuweisbar(z, k, g.nr)) continue;
        aus.push({ k, nr: g.nr, offen: gruppenSpiele(k, g.nr).filter((x) => x.status === 'offen' && !x.eintrag && !x.ende).length });
      }
    }
    return aus;
  });
  function gruppenSpiele(k: KonkurrenzZustand, nr: number): Spiel[] {
    return k.reihenfolge.map((id) => k.spiele[id]!).filter((x) => x.phase === 'gruppen' && x.gruppe === nr && x.status !== 'entfallen' && !x.gestrichen && !!x.a && !!x.b);
  }
  async function gruppeAnTisch(kid: string, nr: number, tisch: number) {
    const ok = await senden(ART.gruppeTisch, { konkurrenz: kid, gruppe: nr, tische: [tisch] });
    if (!ok) melden(T.gruppenAufruf.fehler);
  }
  async function gruppenZettelZurueck(kid: string, nr: number) {
    const k = z.konkurrenzen[kid];
    if (!k || !confirm(T.gruppenAufruf.zurueckFrage(gruppeTitel(k, nr)))) return;
    await senden(ART.gruppeZettelZurueck, { konkurrenz: kid, gruppe: nr });
  }
  async function gruppenAufrufZurueck(kid: string, nr: number) {
    const k = z.konkurrenzen[kid];
    if (!k || !confirm(T.gruppenAufruf.aufrufZurueckFrage(gruppeTitel(k, nr)))) return;
    await senden(ART.gruppeAufrufZurueck, { konkurrenz: kid, gruppe: nr });
  }
  let gruppenErgebnis = $state<{ konkurrenz: string; gruppe: number } | null>(null);
  let gruppenErgebnisDialog = $state<HTMLDialogElement>();
  $effect(() => {
    if (gruppenErgebnisDialog && !gruppenErgebnisDialog.open) gruppenErgebnisDialog.showModal();
  });
  function gruppenErgebnisZu() {
    gruppenErgebnisDialog?.close();
    gruppenErgebnis = null;
  }

  /* ---------- Funktionen eines Tisches (ab 08.12.2026, wie früher im Reiter „Tische“) ---------- */
  let tischMenue = $state<number | null>(null);
  let tischMenueDialog = $state<HTMLDialogElement>();
  $effect(() => {
    if (tischMenueDialog && !tischMenueDialog.open) tischMenueDialog.showModal();
  });
  const menueTisch = $derived(tischMenue === null ? null : (tischListe.find((t) => t.nr === tischMenue) ?? null));
  const menueZuletzt = $derived(menueTisch && !menueTisch.spiel && !menueTisch.gesperrt ? zuletztAmTisch(z, menueTisch.nr, jetzt) : null);
  const freieNummern = $derived(tischListe.filter((t) => !t.spiel && !t.gesperrt && !t.entfaellt).map((t) => t.nr));
  function menueZu() {
    tischMenueDialog?.close();
    tischMenue = null;
  }
  async function verlegen(s: Spiel, bisher: number, ziel: number) {
    if (!freieNummern.includes(ziel)) return;
    const ok = await senden(ART.spielAufgerufen, {
      konkurrenz: s.konkurrenz, spiel: s.id,
      tisch: s.tisch === bisher ? ziel : s.tisch,
      ...(s.tisch2 ? { tisch2: s.tisch2 === bisher ? ziel : s.tisch2 } : {}),
      ...(s.schiri ? { schiri: s.schiri } : {}),
    });
    if (ok) melden(T.leitstand.verlegtMeldung(bisher, ziel));
  }
  async function zweiterTischSetzen(s: Spiel, nr: number) {
    await senden(ART.spielAufgerufen, { konkurrenz: s.konkurrenz, spiel: s.id, tisch: s.tisch, ...(nr ? { tisch2: nr } : {}), ...(s.schiri ? { schiri: s.schiri } : {}) });
  }
  async function sperren(nr: number) {
    await senden(ART.tischGesperrt, { nr, gesperrt: true });
  }

  /* ---------- Hallenplan bearbeiten (ab 0.23, nur Leitung): Tisch antippen, dann Ziel antippen = tauschen ---------- */
  let entwurf = $state<{ spalten: number; felder: (number | null)[] } | null>(null);
  let planWahl = $state<number | null>(null);
  function planBeginnen() {
    menue = false;
    entwurf = { spalten: anordnung.spalten, felder: anordnung.zellen.map((t) => t?.nr ?? null) };
    planWahl = null;
  }
  /** Bearbeitungsraster: alle Felder plus eine leere Reihe, damit Tische auch in neue Plätze rücken können */
  const planFelder = $derived.by(() => {
    if (!entwurf) return [];
    const n = Math.min(TISCHPLAN_MAX_FELDER, Math.ceil(entwurf.felder.length / entwurf.spalten) * entwurf.spalten + entwurf.spalten);
    return Array.from({ length: n }, (_, i) => entwurf!.felder[i] ?? null);
  });
  /** Lücken am Ende weglassen (sonst wüchse das Raster bei jedem Schritt um eine Reihe) */
  function ohneEnde(f: (number | null)[]): (number | null)[] {
    const x = [...f];
    while (x.length && x[x.length - 1] === null) x.pop();
    return x;
  }
  function planTippen(i: number) {
    if (!entwurf) return;
    if (planWahl === null) {
      if (planFelder[i] !== null) planWahl = i;
      return;
    }
    if (planWahl === i) {
      planWahl = null;
      return;
    }
    const felder = [...planFelder];
    [felder[planWahl], felder[i]] = [felder[i]!, felder[planWahl]!];
    entwurf = { ...entwurf, felder: ohneEnde(felder) };
    planWahl = null;
  }
  function planSpalten(n: number) {
    if (!entwurf || n < 1 || n > TISCHPLAN_MAX_SPALTEN) return;
    entwurf = { ...entwurf, spalten: n };
  }
  function planLueckeEntfernen() {
    if (!entwurf || planWahl === null) return;
    const felder = [...planFelder];
    // Lücke vor dem gewählten Tisch entfernen, sonst die nächste Lücke dahinter
    const vor = felder.lastIndexOf(null, planWahl);
    const nach = felder.indexOf(null, planWahl);
    const weg = vor >= 0 ? vor : nach;
    if (weg < 0) return;
    felder.splice(weg, 1);
    entwurf = { ...entwurf, felder: ohneEnde(felder) };
    planWahl = weg < planWahl ? planWahl - 1 : planWahl;
  }
  function planLueckeEinfuegen() {
    if (!entwurf || planWahl === null) return;
    const felder = ohneEnde([...planFelder]);
    if (felder.length >= TISCHPLAN_MAX_FELDER) return melden(T.leitstand.planZuGross);
    felder.splice(planWahl, 0, null);
    entwurf = { ...entwurf, felder: ohneEnde(felder) };
    planWahl = planWahl + 1;
  }
  async function planSpeichern(ohne = false) {
    if (!entwurf) return;
    const felder = [...entwurf.felder];
    while (felder.length && felder[felder.length - 1] === null) felder.pop();
    const neu = ohne ? null : { spalten: entwurf.spalten, felder };
    // vorher prüfen wie die Engine – ein ungültiger Plan würde sonst still verworfen
    if (neu && !tischplanLesen(neu)) return melden(T.leitstand.planZuGross);
    if (await senden(ART.turnierDaten, { tischplan: neu })) {
      entwurf = null;
      planWahl = null;
      melden(ohne ? T.leitstand.planEntfernt : T.leitstand.planGespeichert);
    }
  }

  /* ---------- Zeitplan (voraussichtlicher Beginn) und Vorplanen ---------- */
  // svelte-ignore state_referenced_locally
  let plan = $state.raw(zeitplanSofort(z, jetzt));
  $effect(() => {
    const zz = z;
    const jj = jetzt;
    zeitplanGedrosselt(zz, jj, (p) => (plan = p));
  });
  let planen = $state<Spiel | null>(null);
  function planZeile(s: Spiel): string {
    const g = plan.spiele.get(`${s.konkurrenz}/${s.id}`);
    return [
      g && !g.laeuft ? T.spiele.ca(uhrzeitText(g.start)) : '',
      s.plan?.tisch ? T.leitstand.geplantTisch(s.plan.tisch) : '',
      s.plan?.zeit ? T.spiele.ab(s.plan.zeit) : '',
    ].filter(Boolean).join(' · ');
  }

  /* ---------- Offene Spiele ---------- */
  const anstehend = $derived(anstehendeSpiele(z, jetzt));
  const konkurrenzSpalten = $derived(
    z.konkurrenzReihe
      .map((kid) => z.konkurrenzen[kid]!)
      .filter((k) => k.gestartet.gruppen || k.gestartet.ko || Object.keys(k.spiele).length > 0)
      .map((k) => {
        const spiele = Object.values(k.spiele);
        return {
          k,
          liste: anstehend.filter((a) => a.spiel.konkurrenz === k.id),
          amTisch: spiele.filter((s) => s.status === 'offen' && s.tisch !== null).length,
          fertig: spiele.filter((s) => s.status === 'gespielt' || (s.status === 'offen' && !!s.ende)).length,
        };
      }),
  );
  /** Breite des Bereichs „Offene Spiele“: daraus die Zahl der Spalten (mindestens 13,5 rem je Spalte, ab 07.12.2026 früher zweispaltig) */
  const MIN_SPALTE_REM = 13.5;
  let spaltenBreite = $state(0);
  const verteilung = $derived(spaltenVerteilen(Math.floor((spaltenBreite + 14) / (MIN_SPALTE_REM * 16 + 14)), konkurrenzSpalten.map((sp) => sp.liste.length)));
  const gesamtSpalten = $derived(verteilung.nebeneinander ? verteilung.je.reduce((a, b) => a + b, 0) : 1);
  function namen(ids: string[]): string {
    return ids.map((id) => kurz(id)).join(', ');
  }
  type Grund = { text: string; art: 'pause' | 'tisch' | 'zurueck' | 'hinweis' } | null;
  function grundVon(a: Anstehend): Grund {
    if (a.pausiert.length) {
      const id = a.pausiert[0]!;
      return { text: T.leitstand.grundPause(kurz(id), uhrzeitText(Date.parse(z.pausen[id]!))), art: 'pause' };
    }
    if (a.wartetAuf.length) {
      const id = a.wartetAuf[0]!;
      const s = amTisch.get(id);
      if (s) return { text: s.gestartet ? T.leitstand.grundSpielt(kurz(id), s.tisch!) : T.leitstand.grundAufgerufen(kurz(id), s.tisch!), art: 'tisch' };
      return { text: T.tische.wartetAuf(namen(a.wartetAuf)), art: 'tisch' };
    }
    if (automatik(turnierId).istZurueckgestellt(a.spiel)) return { text: T.leitstand.grundZurueck, art: 'zurueck' };
    if (a.inPause.length) return { text: T.leitstand.grundMindestpause(namen(a.inPause)), art: 'hinweis' };
    if (a.ab) return { text: T.leitstand.grundAb(a.ab), art: 'hinweis' };
    return null;
  }
  const gesperrtFuerAufruf = (a: Anstehend) => !!z.tagEnde || a.pausiert.length > 0 || a.wartetAuf.length > 0 || (!!ich && [...spielerVon(z.konkurrenzen[a.spiel.konkurrenz]!, a.spiel.a), ...spielerVon(z.konkurrenzen[a.spiel.konkurrenz]!, a.spiel.b)].includes(ich));
  const manuelleAuswahl = $derived(anstehend.filter(a => a.bereit && !gesperrtFuerAufruf(a)));
  function spieleFuerTisch(nr: number): Anstehend[] {
    return manuelleAuswahl.filter(a => !a.spiel.plan?.tisch || a.spiel.plan.tisch === nr);
  }
  /** Ab 09.12.2026: Auswahl am freien Tisch – zuerst die Spiele der bevorzugten Konkurrenz des Tisches */
  function spielwahlGruppen(nr: number, liste: Anstehend[]): { titel: string | null; spiele: Anstehend[] }[] {
    const eigen = tischKonkurrenzVon(z, nr);
    if (!eigen || !z.konkurrenzen[eigen]) return [{ titel: null, spiele: liste }];
    const passend = liste.filter(a => a.spiel.konkurrenz === eigen), andere = liste.filter(a => a.spiel.konkurrenz !== eigen);
    return [
      { titel: T.leitstand.bevorzugtGruppe(z.konkurrenzen[eigen]!.einst.name), spiele: passend },
      { titel: T.leitstand.weitereSpiele, spiele: andere },
    ].filter(g => g.spiele.length);
  }
  function spielwahlText(s: Spiel): string {
    const k = z.konkurrenzen[s.konkurrenz]!;
    const seiten = SEITEN.map(seite => spielerVon(k, s[seite]).map(id => {
      const p = z.spieler[id];
      return p ? [spielerName(p), p.verein].filter(Boolean).join(' · ') : '';
    }).filter(Boolean).join(' / '));
    return `${kuerzelVon(k.einst)} · ${seiten.join(' – ')}`;
  }
  async function turniertagUmschalten() {
    const starten = !!z.tagEnde;
    if (!starten && !confirm('Turniertag beenden? Neue Spiele können erst am nächsten Turniertag wieder aufgerufen werden.')) return;
    if (await senden(ART.turnierDaten, { turniertag: starten ? 'starten' : 'beenden' })) {
      melden(starten ? 'Der nächste Turniertag läuft.' : 'Der Turniertag ist beendet.');
    }
  }

  function tischOptionen(k: KonkurrenzZustand): { wert: number; text: string }[] {
    const aus: { wert: number; text: string }[] = [];
    for (const t of tischListe) {
      if (t.gesperrt) continue;
      const eigen = tischKonkurrenzVon(z, t.nr);
      if (!t.spiel) aus.push({ wert: t.nr, text: eigen && eigen !== k.id ? T.leitstand.tischOptionFremd(t.nr, z.konkurrenzen[eigen]!.einst.name) : T.leitstand.tischOption(t.nr) });
    }
    for (const t of tischListe) if (t.spiel && !t.spiel.gestartet && !t.gesperrt && !t.entfaellt) aus.push({ wert: t.nr, text: T.leitstand.tischOptionErsetzen(t.nr) });
    return aus;
  }

  /** Spiel an einen Tisch: frei → aufrufen; aufgerufen (nicht gestartet) → Aufruf ersetzen; läuft → Hinweis */
  function schiriSpielerAuswahl(s: Spiel) {
    const k = z.konkurrenzen[s.konkurrenz]!;
    const beteiligt = [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
    return z.spielerReihe.filter(id => !amTisch.has(id) && !beteiligt.includes(id) && !inPause(z, id, Date.now()));
  }

  async function zuweisen(s: Spiel, nr: number, schiriUeberschrieben?: { spieler: string } | { name: string } | null) {
    if (z.tagEnde) return melden('Der Turniertag ist beendet.');
    const t = tischListe.find((x) => x.nr === nr);
    if (!t) return;
    if (t.gesperrt) return melden(T.leitstand.tischGesperrt(nr));
    if (t.entfaellt) return melden(T.leitstand.tischEntfaellt(nr));
    const alt = t.spiel;
    if (alt && alt.id === s.id && alt.konkurrenz === s.konkurrenz) return;
    if (alt?.gestartet) return melden(T.leitstand.laeuftSchon(nr));
    const k = z.konkurrenzen[s.konkurrenz]!;
    const beteiligt = [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
    if (beteiligt.some((id) => inPause(z, id, Date.now()))) return melden(T.leitstand.spielerInPause);
    const altBeteiligt = alt ? [...spielerVon(z.konkurrenzen[alt.konkurrenz]!, alt.a), ...spielerVon(z.konkurrenzen[alt.konkurrenz]!, alt.b)] : [];
    if (beteiligt.some((id) => amTisch.has(id) && !altBeteiligt.includes(id))) return melden(T.leitstand.spielerAmTisch);
    if (schiriUeberschrieben && 'spieler' in schiriUeberschrieben
      && (beteiligt.includes(schiriUeberschrieben.spieler) || amTisch.has(schiriUeberschrieben.spieler) || inPause(z, schiriUeberschrieben.spieler, Date.now()))) {
      return melden('Der ausgewählte Schiedsrichter ist inzwischen beschäftigt. Bitte wähle eine andere Person.');
    }
    const kandidat = geraet.schiriVerlierer ? verliererAmTisch(z, nr, beteiligt) : null;
    const v = kandidat && schiriSpielerAuswahl(s).includes(kandidat) ? kandidat : null;
    if (schiriUeberschrieben === undefined && (schiriHelfer.length || geraet.schiriFragen)) {
      schiriZuweisung = { spiel: s, tisch: nr };
      schiriAuswahl = v ? `spieler:${v}` : '';
      schiriName = '';
      return;
    }
    const zweiter = k.einst.art === 'mannschaft' && k.einst.zweiTische ? tischListe.find((x) => x.nr !== nr && !x.spiel && !x.gesperrt)?.nr : undefined;
    const schiri = schiriUeberschrieben === undefined ? (v ? { spieler: v } : null) : schiriUeberschrieben;
    let ok = true;
    await alsEineAktion(async () => {
      if (alt) {
        automatik(turnierId).zurueckstellen(alt);
        ok = await senden(ART.spielAufrufZurueck, { konkurrenz: alt.konkurrenz, spiel: alt.id });
      }
      if (ok) ok = await senden(ART.spielAufgerufen, { konkurrenz: s.konkurrenz, spiel: s.id, tisch: nr, ...(zweiter ? { tisch2: zweiter } : {}), ...(schiri ? { schiri } : {}) });
    });
    if (!ok) return;
    const eigen = tischKonkurrenzVon(z, nr);
    melden(T.leitstand.aufgerufenMeldung(nr, paarText(s)) + (alt ? T.leitstand.ersetztMeldung : '') + (eigen && eigen !== s.konkurrenz ? T.leitstand.fremdeKonkurrenz(z.konkurrenzen[eigen]!.einst.name) : ''));
  }

  async function schiriZuweisungBestaetigen() {
    const aufruf = schiriZuweisung;
    if (!aufruf) return;
    const auswahl = schiriAuswahl;
    let schiri: { spieler: string } | { name: string } | null = null;
    if (auswahl.startsWith('spieler:')) schiri = { spieler: auswahl.slice('spieler:'.length) };
    else if (auswahl.startsWith('helfer:')) schiri = { name: auswahl.slice('helfer:'.length) };
    else if (auswahl === 'name' && schiriName.trim()) schiri = { name: schiriName.trim() };
    schiriZuweisung = null;
    await zuweisen(aufruf.spiel, aufruf.tisch, schiri);
  }

  /* ---------- Ziehen (Finger, Maus, Stift) wie im Reiter „Tische“ ---------- */
  let ziehen = $state<{ spiel: Spiel; pointerId: number; x: number; y: number; ziel: number | null } | null>(null);
  function zielUnter(x: number, y: number): number | null {
    const el = document.elementFromPoint(x, y)?.closest('[data-ls-tisch]') as HTMLElement | null;
    return el ? Number(el.dataset.lsTisch) : null;
  }
  function griffRunter(e: PointerEvent, s: Spiel) {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* ohne Capture geht es auch */
    }
    ziehen = { spiel: s, pointerId: e.pointerId, x: e.clientX, y: e.clientY, ziel: null };
  }
  function griffBewegen(e: PointerEvent) {
    if (!ziehen || ziehen.pointerId !== e.pointerId) return;
    ziehen.x = e.clientX;
    ziehen.y = e.clientY;
    ziehen.ziel = zielUnter(e.clientX, e.clientY);
    if (e.clientY < 90) scrollBy(0, -14);
    else if (e.clientY > innerHeight - 70) scrollBy(0, 14);
  }
  async function griffHoch(e: PointerEvent) {
    if (!ziehen || ziehen.pointerId !== e.pointerId) return;
    const z0 = ziehen;
    ziehen = null;
    const nr = zielUnter(e.clientX, e.clientY) ?? z0.ziel;
    if (nr !== null) await zuweisen(z0.spiel, nr);
  }
  function griffAbbrechen(e: PointerEvent) {
    if (ziehen?.pointerId === e.pointerId) ziehen = null;
  }

  const SEITEN = ['a', 'b'] as const;

  /* ---------- Ergebnisse ---------- */
  const fehlt = $derived(ergebnisFehlt(z));
  const beendet = $derived(beendeteSpiele(z));
  const fortschritt = $derived.by(() => {
    let gesamt = 0;
    let abgeschlossen = 0;
    let konflikte = 0;
    for (const spiel of alleSpiele(z)) {
      if (spiel.gestrichen || spiel.status === 'entfallen' || spiel.status === 'freilos') continue;
      gesamt++;
      if (spiel.stand === 'konflikt' || spiel.stand === 'angefochten') konflikte++;
      else if (spiel.status === 'gespielt') abgeschlossen++;
    }
    return { gesamt, abgeschlossen, konflikte };
  });
  const kennzahlen = $derived([
    { label: T.leitstand.teilnehmerZahl, wert: listeSpieler.length },
    { label: T.leitstand.spieleAufgerufen, wert: laufend.filter((s) => !s.gestartet).length },
    { label: T.leitstand.spieleLaufend, wert: laufend.filter((s) => !!s.gestartet).length },
    { label: T.leitstand.tischeFrei, wert: freieTische },
    { label: T.leitstand.spieleOffen, wert: fortschritt.gesamt - fortschritt.abgeschlossen },
    { label: T.leitstand.ergebnisseFehlen, wert: fehlt.length },
    ...(fortschritt.konflikte ? [{ label: T.leitstand.ergebnisKonflikte, wert: fortschritt.konflikte }] : []),
  ]);
  const MAX_BEENDETE = 40;
  function beendetKopf(s: Spiel): string {
    const k = z.konkurrenzen[s.konkurrenz]!;
    return T.leitstand.beendetKopf(k.einst.name, rundeVon(k, s), tischVon(s), uhrzeitText(Date.parse(s.ende?.zeit ?? s.eintrag?.zeit ?? '')));
  }
</script>

<svelte:window onclick={menueAussen} onkeydown={menueTaste} onpointermove={griffBewegen} onpointerup={griffHoch} onpointercancel={griffAbbrechen} />

<section class="ls" data-testid="leitstand" aria-label={T.leitstand.titel}>
  <header class="kopf">
    <div class="ls-titel">
      <h2 class="unsichtbar">{T.leitstand.titel}</h2>
      {#if titel}{@render titel()}{:else}<span class="titel" aria-hidden="true">{T.leitstand.titel}</span>{/if}
      <!-- Ab 08.12.2026: Knopf und ⓘ in einem gemeinsamen Rahmen -->
      <div class="knopf-gruppe">
      {#if darfAufrufen}<button class="kopf-knopf in-gruppe" aria-expanded={ansicht.liste} aria-controls="ls-liste" aria-label={ansicht.liste ? T.leitstand.listeAusblenden : T.leitstand.listeEinblenden} title={ansicht.liste ? T.leitstand.listeAusblenden : T.leitstand.listeEinblenden} onclick={() => ansichtSetzen({ liste: !ansicht.liste })} data-testid="ls-liste-umschalten">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"></path><circle cx="4.5" cy="6" r="1.4"></circle><circle cx="4.5" cy="12" r="1.4"></circle><circle cx="4.5" cy="18" r="1.4"></circle></svg>
        <!-- seit 07.12.2026 direkt rechts neben dem Turniernamen -->
        {T.leitstand.spielerliste}
      </button>{/if}
      <Hilfe text={T.leitstand.hilfe} label={T.leitstand.hilfeLabel} />
      </div>
    </div>
    <div class="kopf-rechts">
      {#if leitung}
        <!-- Schalter und ⓘ stehen in einem gemeinsamen Rahmen, damit klar ist, dass sie zusammengehören -->
        <div class="auto" class:an={geraet.automatisch}>
          <button class="schalter" aria-pressed={geraet.automatisch} aria-label="{T.leitstand.automatik}: {geraet.automatisch ? T.leitstand.automatikAn : T.leitstand.automatikAus}" title={T.leitstand.automatik} onclick={automatikUmschalten} data-testid="ls-automatik">
            <span class="spur" aria-hidden="true"><span class="knopf-rund"></span></span>
            <span class="schalter-text"><span>{T.leitstand.automatikKurz}</span><span class="schalter-zustand">{geraet.automatisch ? T.leitstand.automatikAn : T.leitstand.automatikAus}</span></span>
          </button>
          <Hilfe text={T.leitstand.automatikHilfe} />
        </div>
      {/if}
      {#if leitung && (mehrtaegig || z.tagEnde)}
        <!-- Ab 08.12.2026 nur bei Turnieren über mehrere Tage (oder wenn ein Tag schon beendet ist) -->
        <button type="button" class="kopf-knopf" aria-label={z.tagEnde ? 'Nächsten Turniertag starten' : 'Turniertag beenden'} title={z.tagEnde ? 'Nächsten Turniertag starten' : 'Turniertag beenden'} onclick={turniertagUmschalten} disabled={!z.tagEnde && laufend.length > 0}>
          {z.tagEnde ? 'Tag starten' : 'Tag beenden'}
        </button>
      {:else if !leitung && darfAufrufen && geraet.automatisch}
        <span class="marke-auto">{T.leitstand.automatik}: {T.leitstand.automatikAn}</span>
      {/if}
      <div class="zahnrad-ort" bind:this={menueOrt}>
        <button class="kopf-knopf rund" aria-label={T.leitstand.zahnrad} title={T.leitstand.zahnrad} aria-expanded={menue} aria-controls="ls-menue" onclick={() => (menue = !menue)} data-testid="ls-zahnrad">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"></path></svg>
        </button>
        {#if menue}
          <div class="menue" id="ls-menue" role="group" aria-label={T.leitstand.zahnrad} data-testid="ls-menue">
            <div class="menue-zeile">
              <span class="fett">{T.leitstand.reihen}<Hilfe text={T.leitstand.reihenHilfe} /></span>
              {#if z.tischplan}
                <span class="leise">{T.leitstand.reihenPlan}</span>
              {:else}
              <div class="seg-reihe" role="group" aria-label={T.leitstand.reihen}>
                {#each [1, 2, 3, 4] as n (n)}
                  <button class="seg" aria-pressed={ansicht.reihen === n} aria-label={T.leitstand.reihenLabel(n)} onclick={() => ansichtSetzen({ reihen: n })}>{n}</button>
                {/each}
              </div>
              {/if}
            </div>
            <div class="menue-zeile">
              <span class="fett">{T.leitstand.nameNach}<Hilfe text={T.leitstand.nameNachHilfe} /></span>
              <div class="seg-reihe" role="group" aria-label={T.leitstand.nameNach} data-testid="ls-namensform">
                <button class="seg" aria-pressed={ansicht.nachVorname} onclick={() => { ansichtSetzen({ nachVorname: true }); filter = null; }}>{T.leitstand.vorname}</button>
                <button class="seg" aria-pressed={!ansicht.nachVorname} onclick={() => { ansichtSetzen({ nachVorname: false }); filter = null; }}>{T.leitstand.nachname}</button>
              </div>
            </div>
            {#if darfAufrufen}
              <!-- Ab 08.12.2026: Geräte-Einstellungen wie früher unter „Tische“ -->
              <label class="haken menue-haken"><input type="checkbox" checked={geraet.ansage} onchange={(e) => ansageEin(e.currentTarget.checked)} data-testid="ls-ansage" /> <span>{T.tische.ansage}<Hilfe text={T.tische.ansageHilfe} /></span></label>
              {#if geraet.ansage && !tonBereit && !keineStimme}<button class="zweit" onclick={() => ansageEin(true)}>{T.tische.tonAn}</button>{/if}
              {#if keineStimme}<p class="meldung info">{T.tische.keineStimme}</p>{/if}
              <label class="haken menue-haken"><input type="checkbox" checked={geraet.schiriVerlierer} onchange={(e) => geraetAendern(turnierId, { schiriVerlierer: e.currentTarget.checked })} data-testid="ls-schiri-verlierer" /> <span>{T.tische.schiriVerlierer}</span></label>
              <label class="haken menue-haken"><input type="checkbox" checked={!!geraet.schiriFragen} onchange={(e) => geraetAendern(turnierId, { schiriFragen: e.currentTarget.checked })} data-testid="ls-schiri-fragen" /> <span>{T.leitstand.schiriFragen}<Hilfe text={T.leitstand.schiriFragenHilfe} /></span></label>
            {/if}
            {#if leitung}
              <div class="menue-zeile">
                <span class="fett">{T.leitstand.hallenplan}<Hilfe text={T.leitstand.hallenplanHilfe} /></span>
                <button class="zweit" onclick={planBeginnen} data-testid="ls-plan-bearbeiten">{z.tischplan ? T.leitstand.planBearbeiten : T.leitstand.planAnlegen}</button>
              </div>
              <div class="menue-zeile">
                <span class="fett">{T.leitstand.tischAnzahl}<Hilfe text={T.leitstand.tischAnzahlHilfe} /></span>
                <div class="zaehler">
                  <button class="seg" aria-label={T.leitstand.tischWeniger} disabled={tischZahl <= 1} onclick={() => tischeSetzen(tischZahl - 1)} data-testid="ls-tische-weniger">−</button>
                  <span class="zahl" aria-live="polite" data-testid="ls-tischanzahl">{tischZahl}</span>
                  <button class="seg" aria-label={T.leitstand.tischMehr} disabled={tischZahl >= 200} onclick={() => tischeSetzen(tischZahl + 1)} data-testid="ls-tische-mehr">+</button>
                </div>
              </div>
            {/if}
            <button class="zweit fertig" onclick={() => (menue = false)}>{T.leitstand.menueFertig}</button>
          </div>
        {/if}
      </div>
      <span class="uhr" aria-label={T.leitstand.uhr}>{uhrzeitText(jetzt)}</span>
    </div>
  </header>

  {#if meldung}
    <div class="meldungsband" role="status" data-testid="ls-meldung">
      <span>{meldung}</span>
      <button class="zu" aria-label={T.leitstand.meldungSchliessen} onclick={() => melden('')}>×</button>
    </div>
  {/if}

  {#if autoZurueck.length}
    <div class="meldungsband" role="status" data-testid="auto-zurueck">
      <span>{T.tische.autoAusFrage(autoZurueck.length)}</span>
      <button class="warn" onclick={autoZuruecknehmen}>{T.tische.autoZurueck(autoZurueck.length)}</button>
      <button class="zweit" onclick={autoBehalten}>{T.tische.autoBehalten}</button>
    </div>
  {/if}

  <section class="fortschritt" aria-label={T.leitstand.fortschritt} data-testid="ls-kennzahlen">
    <div class="fortschrittsbalken">
      <span>{T.leitstand.fortschritt}</span>
      <progress value={fortschritt.abgeschlossen} max={fortschritt.gesamt || 1} aria-label={T.leitstand.fortschritt}></progress>
      <strong>{fortschritt.abgeschlossen} / {fortschritt.gesamt}</strong>
    </div>
    <details class="turnieruebersicht" open>
      <summary>Turnierübersicht</summary>
      <dl class="kennzahlen">
        {#each kennzahlen as k (k.label)}
          <div><dt>{k.label}</dt><dd>{k.wert}</dd></div>
        {/each}
      </dl>
    </details>
  </section>

  <div class="flaeche">
    {#if ansicht.liste || !darfAufrufen}
      <aside class="liste" id="ls-liste" aria-label={T.leitstand.spielerliste} data-testid="ls-spielerliste">
        <div class="liste-inhalt">
          {#if darfPause && !ich}
            <div class="pause-kopf">
              <div class="pause-zeile">
                <h3>{T.leitstand.pause}<Hilfe text={T.leitstand.pauseHilfe} /></h3>
                <div class="seg-reihe klein-seg" role="group" aria-label={T.leitstand.pauseDauer}>
                  {#each PAUSE_WAHL as m (m)}
                    <button class="seg" aria-pressed={ansicht.pauseMin === m} aria-label={T.leitstand.pauseMinLang(m)} onclick={() => ansichtSetzen({ pauseMin: m })}>{m}</button>
                  {/each}
                </div>
                <span class="leise einheit">{T.leitstand.minuten}</span>
              </div>
              <!-- Ab 08.12.2026 einklappbar; Aufklapp-Zustand selbst gemerkt (nie direkt an den Turnierzustand binden) -->
              <details class="pausen-einst" open={ansicht.pausenOffen} ontoggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== ansicht.pausenOffen) ansichtSetzen({ pausenOffen: o }); }} data-testid="ls-pausen-einstellungen">
                <summary data-testid="ls-pausen-einstellungen-kopf">{T.leitstand.pausenEinstellungen}</summary>
              <div class="pause-zeile mindestpause" data-testid="ls-mindestpause">
                {#if leitung}
                  <label for="ls-mindestpause-wahl" class="fett">{T.leitstand.mindestpause}</label><Hilfe text={T.leitstand.mindestpauseHilfe} />
                  <select id="ls-mindestpause-wahl" value={z.pause} onchange={(e) => mindestpauseSetzen(Number(e.currentTarget.value))} data-testid="ls-mindestpause-wahl">
                    {#each mindestpauseWahl(z.pause) as p (p)}<option value={p}>{p === 0 ? T.tische.pauseAus : T.tische.pauseMin(p)}</option>{/each}
                  </select>
                {:else}
                  <span class="fett">{T.leitstand.mindestpauseNur(z.pause === 0 ? T.tische.pauseAus : T.tische.pauseMin(z.pause))}</span><Hilfe text={T.leitstand.mindestpauseHilfe} />
                {/if}
              </div>
              <!-- Ab 08.12.2026: Grenzen für Pausen vom Pausenkiosk -->
              <div class="pause-zeile mindestpause" data-testid="ls-pause-kontingent">
                {#if leitung}
                  <label for="ls-pause-kontingent-wahl" class="fett">{T.leitstand.pauseKontingent}</label><Hilfe text={T.leitstand.pausenGrenzenHilfe} />
                  <select id="ls-pause-kontingent-wahl" value={z.pauseKontingent} onchange={(e) => pausenGrenzeSetzen('pauseKontingent', Number(e.currentTarget.value))} data-testid="ls-pause-kontingent-wahl">
                    {#each PAUSE_KONTINGENT_WAHL as p (p)}<option value={p}>{p === 0 ? T.leitstand.ohneGrenze : T.tische.pauseMin(p)}</option>{/each}
                  </select>
                {:else}
                  <span class="fett">{T.leitstand.pauseKontingentNur(z.pauseKontingent ? T.tische.pauseMin(z.pauseKontingent) : T.leitstand.ohneGrenze)}</span><Hilfe text={T.leitstand.pausenGrenzenHilfe} />
                {/if}
              </div>
              <div class="pause-zeile mindestpause" data-testid="ls-pause-sperre">
                {#if leitung}
                  <label for="ls-pause-sperre-wahl" class="fett">{T.leitstand.pauseSperre}</label><Hilfe text={T.leitstand.pausenGrenzenHilfe} />
                  <select id="ls-pause-sperre-wahl" value={z.pauseSperre} onchange={(e) => pausenGrenzeSetzen('pauseSperre', Number(e.currentTarget.value))} data-testid="ls-pause-sperre-wahl">
                    {#each PAUSE_SPERRE_WAHL as p (p)}<option value={p}>{p === 0 ? T.leitstand.keineSperre : T.tische.pauseMin(p)}</option>{/each}
                  </select>
                {:else}
                  <span class="fett">{T.leitstand.pauseSperreNur(z.pauseSperre ? T.tische.pauseMin(z.pauseSperre) : T.leitstand.keineSperre)}</span><Hilfe text={T.leitstand.pausenGrenzenHilfe} />
                {/if}
              </div>
              </details>
              <div class="pause-knoepfe">
                <button class="warn" onclick={pauseVergeben} data-testid="ls-pause">{T.leitstand.inPauseSchicken(ausgewaehlt.length)}</button>
                <button class="zweit warn" onclick={() => pauseBeenden(ausgewaehlt)}>{T.leitstand.pauseBeenden}</button>
              </div>
            </div>
          {/if}
          <div class="sortierung">
            <SpielerFilter
              id="ls"
              sort={ansicht.sort}
              nachVorname={ansicht.nachVorname}
              bind:suche
              mitNamensform={false}
              sortSetzen={(w) => { ansichtSetzen({ sort: w }); filter = null; }}
              nameSetzen={(v) => { ansichtSetzen({ nachVorname: v }); filter = null; }}
            />
            <div class="wahl-zeile">
              {#if ausgewaehlt.length}<span class="fett" aria-live="polite" data-testid="ls-ausgewaehlt">{T.leitstand.ausgewaehlt(ausgewaehlt.length)}</span>{/if}
              <button class="textwahl" onclick={alleGezeigten}>{T.leitstand.alleGezeigten}</button>
              <button class="textwahl" onclick={() => (auswahl = {})}>{T.leitstand.keine}</button>
            </div>
          </div>
          <ul class="spieler" data-testid="ls-spieler">
            {#each zeilen as zeile (zeile.k.schluessel)}
              <li class="kopfzeile"><i style="background:{zeile.k.farbe}"></i>{zeile.k.titel} <span class="leise">({zeile.ids.length})</span></li>
              {#each zeile.ids as id (id)}
                {@const sp = amTisch.get(id)}
                {@const pause = !sp && inPause(z, id, jetzt)}
                {@const w = warten.get(id)}
                {@const verein = vereinVon(lk, id)}
                {@const verfAb = Date.parse(z.verfuegbarAb[id] ?? '')}
                {@const hinweis = sp ? (sp.gestartet ? 'lauf' : 'auf') : verfAb > jetzt ? 'verfuegbar' : pause ? 'pause' : w !== undefined && laengsteWartezeiten.has(id) ? 'wartet' : null}
                <li class="sp" class:gewaehlt={auswahl[id]} style="border-left-color:{zeile.k.farbe}">
                  <label>
                    <input type="checkbox" checked={!!auswahl[id]} onchange={() => waehlen(id)} />
                    <span class="sp-text">
                      <span class="sp-name">{kurz(id)}</span>
                      <span class="sp-meta">{#if verein.kurz}<span class="sp-verein" style:--vereinsfarbe={verein.farbe} title={verein.name}>{verein.kurz}</span>{/if}{[lk.gruppen.get(id)?.kurz, z.spieler[id]!.klasse].filter(Boolean).join(' · ')}</span>
                    </span>
                  </label>
                  {#if darfPause && pause && !ich}
                    <button class="x" aria-label={T.leitstand.pauseEndeVon(spielerName(z.spieler[id]))} title={T.leitstand.pauseEndeVon(spielerName(z.spieler[id]))} onclick={() => pauseBeenden([id], spielerName(z.spieler[id]))}>×</button>
                  {/if}
                  <!-- Hinweis (Spielt an Tisch …, Pause, Wartet …) als Einzeiler, darunter die kleinen Knöpfe -->
                  {#if hinweis}
                    <span class="sp-hinweis"><span class="chip" class:lauf={hinweis === 'lauf'} class:auf={hinweis === 'auf'} class:pause={hinweis === 'pause'} class:leise-chip={hinweis === 'verfuegbar' || hinweis === 'wartet'}>{#if sp}{sp.gestartet ? T.leitstand.chipSpielt(sp.tisch!) : T.leitstand.chipAufgerufen(sp.tisch!)}{:else if hinweis === 'verfuegbar'}Verfügbar ab {uhrzeitText(verfAb)}{:else if hinweis === 'pause'}{T.leitstand.chipPause(uhrzeitText(Date.parse(z.pausen[id]!)), Math.max(1, Math.ceil((Date.parse(z.pausen[id]!) - jetzt) / 60_000)))}{:else}{T.leitstand.chipWartet(dauerText(w!))}{/if}</span></span>
                  {/if}
                  {#if leitung}
                    <div class="sp-knoepfe">
                      <button class="zweit klein verfuegbar-knopf" type="button" aria-label="Verfügbarkeit planen: {kurz(id)}" title="Verfügbarkeit planen" onclick={() => verfuegbarkeitOeffnen(id)}>◷</button>
                      {#if ersetzbareKonkurrenzen(id).length}
                        <button class="zweit klein" type="button" aria-label="Spieler ersetzen: {kurz(id)}" onclick={() => (ersatzSpieler = ersatzSpieler === id ? null : id)}>Spieler ersetzen</button>
                      {/if}
                    </div>
                    {#if ersatzSpieler === id && ersetzbareKonkurrenzen(id).length}
                      <ul class="liste sp-ersatz" data-testid="ersatz-konkurrenzen">
                        {#each ersatzKonkurrenzen as k (k.id)}
                          <li><a href={linkZu(`t/${turnierId}/konkurrenzen/${k.id}/ersetzen/${id}`)}>{k.einst.name}</a></li>
                        {/each}
                      </ul>
                    {/if}
                  {/if}
                </li>
              {/each}
            {:else}
              <li class="leer">{T.leitstand.keineSpieler}</li>
            {/each}
          </ul>
        </div>
        <nav class="schiene" aria-label={T.leitstand.schnellfilter}>
          <button class="alle" aria-pressed={!aktiverFilter} onclick={() => (filter = null)}>{T.leitstand.filterAlle}</button>
          {#each kategorien as k (k.schluessel)}
            <button class="farbe" style="background:{k.farbe}" aria-pressed={aktiverFilter === k.schluessel} title={T.leitstand.filterNur(k.titel)} aria-label={T.leitstand.filterNur(k.titel)} onclick={() => (filter = aktiverFilter === k.schluessel ? null : k.schluessel)}>
              <span>{k.kurz}</span><small>{k.anzahl}</small>
            </button>
          {/each}
        </nav>
      </aside>
    {/if}

    {#if darfAufrufen}<div class="mitte">
      <div class="betrieb-raster" data-testid="ls-betrieb">
      <section class="tische-karte" aria-label={T.leitstand.tische}>
        <div class="reihe">
          <h3>{T.leitstand.tische}</h3>
          <Hilfe text={T.leitstand.tischeHilfe} label={T.leitstand.tischeHilfeLabel}>
            {#snippet inhalt()}
              <span class="legende" data-testid="ls-legende">
                <span class="legende-titel">{T.leitstand.legendeTitel}</span>
                <span class="lg-zeile"><i class="lg frei"></i>{T.leitstand.legende.frei}</span>
                <span class="lg-zeile"><i class="lg auf"></i>{T.leitstand.legende.aufgerufen}</span>
                <span class="lg-zeile"><i class="lg lauf"></i>{T.leitstand.legende.laeuft}</span>
                <span class="lg-zeile"><i class="lg gesp"></i>{T.leitstand.legende.gesperrt}</span>
                <span class="lg-zeile"><i class="lg pause"></i>{T.leitstand.legende.pause}</span>
                {#if mehrereKonkurrenzen}
                  <span class="legende-titel">{T.leitstand.legendeKonkurrenzen}</span>
                  {#each z.konkurrenzReihe as kid (kid)}<span class="lg-zeile"><i class="lg" style:border="3px solid {konkurrenzFarbe(kid)}"></i>{z.konkurrenzen[kid]!.einst.name}</span>{/each}
                {/if}
                <span class="lg-text">{T.leitstand.wartezeitHilfe}</span>
              </span>
            {/snippet}
          </Hilfe>
        </div>
        <GruppenAufruf {z} {turnierId} frei={tischListe.filter(t => !t.spiel && !t.gruppe && !t.gesperrt && !t.entfaellt).map(t => t.nr)} {senden} />
        {#if entwurf}
          <div class="plan-werkzeug" role="group" aria-label={T.leitstand.hallenplan} data-testid="ls-hallenplan">
            <p class="plan-text">{planWahl === null ? T.leitstand.planTippen : T.leitstand.planZiel(planFelder[planWahl] ?? 0)}</p>
            <div class="plan-reihe">
              <span class="fett">{T.leitstand.planSpalten}</span>
              <div class="zaehler">
                <button class="seg" aria-label={T.leitstand.planSpalteWeniger} disabled={entwurf.spalten <= 1} onclick={() => planSpalten(entwurf!.spalten - 1)}>−</button>
                <span class="zahl" data-testid="ls-plan-spalten">{entwurf.spalten}</span>
                <button class="seg" aria-label={T.leitstand.planSpalteMehr} disabled={entwurf.spalten >= TISCHPLAN_MAX_SPALTEN} onclick={() => planSpalten(entwurf!.spalten + 1)}>+</button>
              </div>
              <button class="zweit" disabled={planWahl === null} onclick={planLueckeEinfuegen}>{T.leitstand.planLueckeDavor}</button>
              <button class="zweit" disabled={planWahl === null} onclick={planLueckeEntfernen}>{T.leitstand.planLueckeWeg}</button>
            </div>
            <div class="plan-reihe">
              <button class="ok" onclick={() => planSpeichern()} data-testid="ls-plan-speichern">{T.leitstand.planSpeichern}</button>
              <button class="zweit" onclick={() => ((entwurf = null), (planWahl = null))}>{T.leitstand.planAbbrechen}</button>
              {#if z.tischplan}<button class="zweit warn" onclick={() => planSpeichern(true)} data-testid="ls-plan-entfernen">{T.leitstand.planOhne}</button>{/if}
            </div>
          </div>
          <ul class="kacheln plan-raster" style="--spalten:{entwurf.spalten}" data-testid="ls-plan-raster">
            {#each planFelder as nr, i (i)}
              <li>
                <button
                  class="plan-feld"
                  class:leer={nr === null}
                  class:gewaehlt={planWahl === i}
                  aria-pressed={planWahl === i}
                  aria-label={nr === null ? T.leitstand.planLeer(Math.floor(i / entwurf.spalten) + 1, (i % entwurf.spalten) + 1) : T.leitstand.planTisch(nr)}
                  onclick={() => planTippen(i)}
                  data-testid="ls-plan-feld-{i}"
                >{nr ?? ''}</button>
              </li>
            {/each}
          </ul>
        {:else}
        <ul class="kacheln" style="--spalten:{spalten}" data-testid="ls-tische">
          {#each anordnung.zellen as t, zi (t ? `t${t.nr}` : `l${zi}`)}
            {#if !t}
              <li class="luecke" aria-hidden="true"></li>
            {:else}
            {@const s = t.spiel}
            {@const zurWahl = !s && !t.gesperrt ? spieleFuerTisch(t.nr) : []}
            {@const zst = t.gesperrt ? 'gesperrt' : t.gruppe ? 'lauf' : !s ? 'frei' : s.gestartet ? 'lauf' : 'auf'}
            {@const eigen = tischKonkurrenzVon(z, t.nr)}
            {@const eigenK = eigen ? z.konkurrenzen[eigen]! : null}
            {@const seit = s ? minutenSeit(s.gestartet ?? s.aufgerufen) : 0}
            {@const anzeige = tischBilder.get(t.nr)!}
            {@const bild = grafik(anzeige)}
            {@const details = s ? SEITEN.map(seite => { const x = seiteText(s, seite); return { ...x, verein: mitVerein ? x.verein : '' }; }) : []}
            {@const prognose = s ? plan.spiele.get(`${s.konkurrenz}/${s.id}`) : null}
            <li
              class="kachel {zst}"
              class:gruppen-zettel={!!t.gruppe}
              class:ziel={ziehen?.ziel === t.nr && zst !== 'lauf' && zst !== 'gesperrt'}
              class:entfaellt={t.entfaellt}
              class:strittig={anzeige.hinweis === 'strittig'}
              class:mit-kfarbe={mehrereKonkurrenzen && !!(s?.konkurrenz ?? eigen)}
              style:--kfarbe={mehrereKonkurrenzen && (s?.konkurrenz ?? eigen) ? konkurrenzFarbe((s?.konkurrenz ?? eigen)!) : null}
              data-ls-tisch={t.nr}
              data-testid="ls-tisch-{t.nr}"
              aria-label={T.leitstand.tischAria(t.nr, zst === 'frei' ? T.leitstand.zustandFrei : zst === 'auf' ? T.leitstand.zustandAufgerufen(dauerText(seit)) : zst === 'lauf' ? T.leitstand.zustandLaeuft(dauerText(seit)) : T.leitstand.zustandGesperrt, s ? paarText(s) : '', eigenK?.einst.name ?? null)}
            >
              <div class="band">
                <span class="nr">{t.nr}</span>
                <!-- Ab 08.12.2026: oben die am Tisch gespielte Konkurrenz (bei nur einer Konkurrenz nur die Gruppe), darunter der Status -->
                <div class="band-mitte">
                  {#if s && ortKurz(s)}<span class="kkurz" class:farbig={mehrereKonkurrenzen} style:--kfarbe={mehrereKonkurrenzen ? konkurrenzFarbe(s.konkurrenz) : null} title={ortLang(s)} data-testid="ls-tisch-ort-{t.nr}">{ortKurz(s)}</span>{/if}
                  <div class="status">
                    {#if zst === 'frei'}<span aria-hidden="true">○</span>{:else if zst === 'auf'}<span aria-hidden="true">🔔</span>{:else if zst === 'lauf'}<span aria-hidden="true">▶</span>{:else}<span aria-hidden="true">🔒</span>{/if}
                    <span>{zst === 'frei' ? T.leitstand.frei : zst === 'auf' ? T.leitstand.aufgerufen : zst === 'lauf' ? T.leitstand.laeuft : T.leitstand.gesperrt}</span>
                  </div>
                </div>
                <button class="tisch-menue-knopf" aria-label={T.leitstand.tischMenue(t.nr)} title={T.leitstand.tischMenue(t.nr)} onclick={() => (tischMenue = t.nr)} data-testid="ls-tisch-menue-{t.nr}">⋯</button>
              </div>
              <div class="koerper">
                {#if t.gruppe}
                  {@const g = t.gruppe}
                  {@const gk = z.konkurrenzen[g.konkurrenz]!}
                  {@const offen = Object.values(gk.spiele).filter(x => x.phase === 'gruppen' && x.gruppe === g.gruppe && x.status === 'offen' && !x.eintrag).length}
                  {@const fehlen = gruppenSpiele(gk, g.gruppe).filter(x => !x.eintrag).length}
                  <div class="gruppen-kachel" data-testid={`ls-gruppe-${t.nr}`}>
                    <strong>{gruppeTitel(gk, g.gruppe)}</strong>
                    <span>{gk.einst.name}</span>
                    <span>{T.gruppenAufruf.tische(g.tische)}</span>
                    <span>{T.gruppenAufruf.offen(offen)}</span>
                    <button class="ok" onclick={() => (gruppenErgebnis = { konkurrenz: g.konkurrenz, gruppe: g.gruppe })} data-testid={`ls-gruppe-ergebnisse-${t.nr}`}>{T.gruppenAufruf.ergebnisse(fehlen)}</button>
                    <a class="knopf zweit" href={linkZu(`druck/${turnierId}/gruppenzettel/${encodeURIComponent(`${g.konkurrenz}~${g.gruppe}`)}`)} data-testid={`ls-gruppe-drucken-${t.nr}`}>{T.gruppenAufruf.drucken}</a>
                    <button class="zweit warn" onclick={() => gruppenZettelZurueck(g.konkurrenz, g.gruppe)} data-testid={`ls-gruppe-zurueck-${t.nr}`}>{T.gruppenAufruf.zurueck}</button>
                    {#if gruppeAufrufZuruecknehmbar(z, gk, g.gruppe)}
                      <button class="zweit neutral" onclick={() => gruppenAufrufZurueck(g.konkurrenz, g.gruppe)} data-testid={`ls-gruppe-aufruf-zurueck-${t.nr}`}>{T.gruppenAufruf.aufrufZurueck}</button>
                    {/if}
                  </div>
                {/if}
                <TischFlaeche ohneNummer kompakt anzeige={bild} {details} zeitTestId={`ls-seit-${t.nr}`} endeTestId={`ls-tisch-prognose-${t.nr}`} ende={prognose?.laeuft ? prognose.ende : null} label={s ? `${T.tische.tisch(t.nr)}: ${paarText(s)}` : T.tische.tisch(t.nr)} />
                {#if anzeige.hinweis === 'strittig'}
                  <span class="konflikt">{T.leitstand.ergebnisStrittig}</span>
                {:else if anzeige.hinweis === 'zu_bestaetigen'}
                  <span class="satzstand">{T.tische.zuBestaetigen}</span>
                {/if}
                {#if leitung && mehrereKonkurrenzen}
                  <!-- Ab 08.12.2026: Wahl der bevorzugten Konkurrenz zwischen Tischgrafik und den Knöpfen (Start/Zurück/Spielende) -->
                  <label class="kwahl unten" style:--kwahl-farbe={eigen ? konkurrenzFarbe(eigen) : null} title={T.leitstand.konkurrenzAnTisch(t.nr, eigenK?.einst.name ?? null)}>
                    <span aria-hidden="true">{#if eigen}<i class="kpunkt" style:background={konkurrenzFarbe(eigen)}></i>{/if}{T.leitstand.bevorzugt(eigenK ? kuerzelVon(eigenK.einst) : T.leitstand.alle)}</span>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>
                    <select value={eigen ?? ''} onchange={(e) => tischKonkurrenzSetzen(t.nr, e.currentTarget.value)} aria-label={T.leitstand.konkurrenzAnTisch(t.nr, eigenK?.einst.name ?? null)} data-testid="ls-tisch-konkurrenz-{t.nr}">
                      <option value="">{T.leitstand.alleKonkurrenzen}</option>
                      {#each z.konkurrenzReihe as kid (kid)}<option value={kid}>{z.konkurrenzen[kid]!.einst.name}</option>{/each}
                    </select>
                  </label>
                {:else if mehrereKonkurrenzen && eigenK}
                  <span class="klein-hinweis" title={T.leitstand.konkurrenzAnTisch(t.nr, eigenK.einst.name)}>{T.leitstand.bevorzugt(kuerzelVon(eigenK.einst))}</span>
                {/if}
                {#if s}
                  <div class="k-inhalt">
                    <div class="namen">
                      {#if s.schiri}<span class="klein-hinweis">{T.spiele.schiri(s.schiri.name)}</span>{/if}
                      {#if s.tisch2}<span class="klein-hinweis">{T.tische.mitTisch(s.tisch === t.nr ? s.tisch2 : s.tisch!)}</span>{/if}
                    </div>
                    {#if s.tisch === t.nr}
                      <div class="knoepfe">
                        {#if !s.gestartet}
                          <button class="start" aria-label={T.leitstand.startLabel(t.nr)} onclick={() => starten(s)} data-testid="ls-start-{t.nr}">{T.leitstand.start}</button>
                          <button class="zweit warn" aria-label={T.leitstand.zurueckLabel(t.nr)} title={T.leitstand.zurueckLabel(t.nr)} onclick={() => aufrufZurueck(s)} data-testid="ls-zurueck-{t.nr}">{T.leitstand.zurueck}</button>
                        {:else}
                          <button class="ende" aria-label={T.leitstand.endeLabel(t.nr)} onclick={() => spielende(s)} data-testid="ls-ende-{t.nr}">{T.leitstand.spielende}</button>
                        {/if}
                      </div>
                    {/if}
                  </div>
                  {#if t.entfaellt}<span class="klein-hinweis fett">{T.leitstand.entfaelltNachSpiel}</span>{/if}
                {:else if zst === 'frei'}
                  <span class="frei-text">{T.leitstand.wartetAuf(eigenK?.einst.name ?? null)}</span>
                  <span class="klein-hinweis">{T.leitstand.hierherZiehen}</span>
                  <select class="frei-auswahl" value="" disabled={!zurWahl.length && !zuweisbareGruppen.length} aria-label="{zuweisbareGruppen.length ? T.gruppenAufruf.wahlPlatzhalter : 'Spiel wählen'} für Tisch {t.nr}"
                    data-testid="ls-tisch-spielwahl-{t.nr}"
                    onchange={(e) => {
                      const wert = e.currentTarget.value;
                      e.currentTarget.value = '';
                      if (wert.startsWith('gruppe:')) {
                        const [kid, nr] = wert.slice(7).split('|');
                        if (kid && nr !== undefined) void gruppeAnTisch(kid, Number(nr), t.nr);
                        return;
                      }
                      const a = zurWahl.find(a => `${a.spiel.konkurrenz}/${a.spiel.id}` === wert);
                      if (a) void zuweisen(a.spiel, t.nr);
                    }}>
                    <option value="">{zuweisbareGruppen.length ? T.gruppenAufruf.wahlPlatzhalter : 'Spiel wählen'}</option>
                    {#if zuweisbareGruppen.length}
                      <optgroup label={T.gruppenAufruf.wahlGruppen}>
                        {#each zuweisbareGruppen as gw (gw.k.id + '/' + gw.nr)}<option value={`gruppe:${gw.k.id}|${gw.nr}`}>{T.gruppenAufruf.wahlGruppe(kuerzelVon(gw.k.einst), gruppeTitel(gw.k, gw.nr), gw.offen)}</option>{/each}
                      </optgroup>
                    {/if}
                    {#each spielwahlGruppen(t.nr, zurWahl) as g, gi (gi)}
                      {#if g.titel}
                        <optgroup label={g.titel}>
                          {#each g.spiele as a (a.spiel.konkurrenz + '/' + a.spiel.id)}<option value={a.spiel.konkurrenz + '/' + a.spiel.id}>{spielwahlText(a.spiel)}</option>{/each}
                        </optgroup>
                      {:else}
                        {#each g.spiele as a (a.spiel.konkurrenz + '/' + a.spiel.id)}<option value={a.spiel.konkurrenz + '/' + a.spiel.id}>{spielwahlText(a.spiel)}</option>{/each}
                      {/if}
                    {/each}
                  </select>
                {:else if leitung}
                  <button class="zweit" onclick={() => freigeben(t.nr)}>{T.leitstand.freigeben}</button>
                {/if}
                {#if leitung && geraet.automatisch}
                  <label class="tisch-auto" title={T.leitstand.automatikTischHinweis(t.nr)}>
                    <input type="checkbox" checked={!z.tischAutomatikAus.includes(t.nr)} aria-label={T.leitstand.automatikTischLabel(t.nr)}
                      onchange={(e) => void autoTischSetzen(t.nr, e.currentTarget.checked)} data-testid="ls-auto-tisch-{t.nr}" />
                    <span>{T.leitstand.automatikTisch}</span>
                  </label>
                {/if}
              </div>
            </li>
            {/if}
          {/each}
        </ul>
        {/if}
      </section>

      <section class="spiele-karte" aria-label={T.leitstand.offeneSpiele}>
        <div class="reihe zwischen">
          <div class="seg-reihe tabs" role="group" aria-label={T.leitstand.offeneSpiele}>
            <button class="seg" aria-pressed={ansicht.tab === 'offen'} onclick={() => ansichtSetzen({ tab: 'offen' })} data-testid="ls-tab-offen">{T.leitstand.offeneSpiele}</button>
            <button class="seg" aria-pressed={ansicht.tab === 'ergebnisse'} onclick={() => ansichtSetzen({ tab: 'ergebnisse' })} data-testid="ls-tab-ergebnisse">{T.leitstand.ergebnisseTab(fehlt.length)}</button>
          </div>
          <span class="reihe hinweis-zeile"><span class="leise">{ansicht.tab === 'offen' ? T.leitstand.offenHinweis : T.leitstand.ergebnisHinweis}</span><Hilfe text={T.leitstand.spieleHilfe} /></span>
        </div>

        <div class="spiele-scroll" data-testid="ls-spiele-scroll">
        {#if ansicht.tab === 'offen'}
          {#if !konkurrenzSpalten.length}
            <p class="leise">{T.leitstand.keineKonkurrenz}</p>
          {/if}
          <div class="spalten" bind:clientWidth={spaltenBreite} style="--gesamt:{gesamtSpalten}" data-spalten={verteilung.nebeneinander ? gesamtSpalten : (verteilung.je[0] ?? 1)}>
            {#each konkurrenzSpalten as sp, i (sp.k.id)}
              {@const optionen = tischOptionen(sp.k)}
              <details class="spalte" open style="--span:{verteilung.nebeneinander ? (verteilung.je[i] ?? 1) : 1}; --innen:{verteilung.je[i] ?? 1}" data-testid="ls-spalte-{sp.k.id}">
                <summary class="spalte-kopf">
                  <h4>{#if mehrereKonkurrenzen}<i class="kpunkt gross" style:background={konkurrenzFarbe(sp.k.id)} aria-hidden="true"></i>{/if}{sp.k.einst.name} <span class="leise">({kuerzelVon(sp.k.einst)})</span></h4>
                  <span class="leise fett">{T.leitstand.spaltenZahlen(sp.liste.length, sp.amTisch, sp.fertig)}</span>
                </summary>
                {#if leitung}
                  <div class="stufe" data-testid="ls-stufenwechsel-{sp.k.id}"><Stufenwechsel {z} k={sp.k} {eintragen} nurBereit ohneName /></div>
                {/if}
                <ul>
                  {#each sp.liste as a (a.spiel.id)}
                    {@const grund = grundVon(a)}
                    {@const gesperrt = gesperrtFuerAufruf(a)}
                    {@const xa = seiteText(a.spiel, 'a')}
                    {@const xb = seiteText(a.spiel, 'b')}
                    {@const wa = wartendeSeiten.get(warteKennung(a.spiel, 'a'))}
                    {@const wb = wartendeSeiten.get(warteKennung(a.spiel, 'b'))}
                    {@const pz = planZeile(a.spiel)}
                    <li class="spiel" class:mit-kfarbe={mehrereKonkurrenzen} style:--kfarbe={mehrereKonkurrenzen ? konkurrenzFarbe(sp.k.id) : null} class:pause={grund?.art === 'pause'} class:belegt={grund?.art === 'tisch'} class:gezogen={ziehen?.spiel === a.spiel} data-testid="ls-spiel">
                      <div class="spiel-oben">
                        {#if !gesperrt}
                          <button
                            class="griff zweit"
                            aria-label={T.leitstand.griff(paarText(a.spiel))}
                            onpointerdown={(e) => griffRunter(e, a.spiel)}

                            data-testid="ls-griff">⠿</button
                          >
                        {/if}
                        <div class="spiel-text">
                          <span class="klein-titel">{rundeVon(sp.k, a.spiel)}</span>
                          <span class="seite"><i style="background:{xa.farbe}"></i><span class="nm">{xa.name}</span>{#if xa.verein}<small>{xa.verein}</small>{/if}{#if wa !== undefined}<span class="wz" title={T.leitstand.wartezeitAria(xa.name, wartezeitText(wa))} aria-label={T.leitstand.wartezeitAria(xa.name, wartezeitText(wa))} data-testid="ls-wartezeit">{wartezeitText(wa)}</span>{/if}</span>
                          <span class="seite"><i style="background:{xb.farbe}"></i><span class="nm">{xb.name}</span>{#if xb.verein}<small>{xb.verein}</small>{/if}{#if wb !== undefined}<span class="wz" title={T.leitstand.wartezeitAria(xb.name, wartezeitText(wb))} aria-label={T.leitstand.wartezeitAria(xb.name, wartezeitText(wb))} data-testid="ls-wartezeit">{wartezeitText(wb)}</span>{/if}</span>
                          {#if pz}<span class="plan-zeile" data-testid="ls-plan">{pz}</span>{/if}
                        </div>
                      </div>
                      {#if grund}<span class="grund {grund.art}">{grund.text}</span>{/if}
                      {#if a.nichtVerfuegbar.length}
                        <span class="marke warn">Geplant ab: {a.nichtVerfuegbar.map(id => `${kurz(id)} ${uhrzeitText(Date.parse(z.verfuegbarAb[id]!))}`).join(', ')}</span>
                      {/if}
                      {#if fehlendeCheckins(z, a.spiel).length && leitung}<span class="marke warn" data-testid="ls-ohne-checkin" title="Manueller Aufruf möglich. Erst der tatsächliche Spielstart bestätigt die Anwesenheit.">Ohne Check-in: {namen(fehlendeCheckins(z, a.spiel))}</span>{/if}
                      <div class="spiel-unten">
                        <select
                          value=""
                          disabled={gesperrt || !optionen.length}
                          aria-label={T.leitstand.tischWahl(paarText(a.spiel))}
                          onchange={(e) => { const v = Number(e.currentTarget.value); e.currentTarget.value = ''; if (v) void zuweisen(a.spiel, v); }}
                          data-testid="ls-auf-tisch"
                        >
                          <option value="">{gesperrt ? T.leitstand.nichtSpielbar : optionen.length ? T.leitstand.aufTisch : T.leitstand.keinTischFrei}</option>
                          {#each optionen as o (o.wert)}<option value={o.wert}>{o.text}</option>{/each}
                        </select>
                        {#if leitung}<button class="zweit planen" aria-label={T.leitstand.planenLabel(paarText(a.spiel))} title={T.tische.planenTooltip} onclick={() => (planen = a.spiel)} data-testid="ls-planen">{T.tische.planen}</button>{/if}
                      </div>
                    </li>
                  {:else}
                    <li class="leer">{T.leitstand.keineOffenen}</li>
                  {/each}
                </ul>
              </details>
            {/each}
          </div>
        {:else}
          <ul class="ergebnisse" data-testid="ls-ergebnisse">
            {#each fehlt as s (s.konkurrenz + s.id)}
              <li class="erg offen" data-testid="ls-fehlt">
                <div class="erg-info">
                  <span class="klein-titel">{beendetKopf(s)}</span>
                  <strong>Spiel {spielNummer(s)} · {paarText(s)}</strong>
                </div>
                <span class="erg-stand"><span class="chip fehlt">{T.leitstand.ergebnisFehlt}</span></span>
                <span class="erg-punkte"></span>
                <button class="erg-knopf" onclick={() => oeffnen(s)}>{T.leitstand.eintragen}</button>
              </li>
            {/each}
            {#each beendet.slice(0, MAX_BEENDETE) as s (s.konkurrenz + s.id)}
              {@const teile = s.ergebnis ? ergebnisTeile(s.ergebnis, s.ergebnis.gewinner ? nameLang(z, s[s.ergebnis.gewinner]) : undefined) : null}
              <!-- Ab 08.12.2026 feste Spalten: Spiel/Spieler · Sätze (groß) · Satzpunkte (klein) · Knopf – unabhängig von der Satzzahl -->
              <li class="erg" data-testid="ls-beendet">
                <div class="erg-info">
                  <span class="klein-titel">{beendetKopf(s)}</span>
                  <strong>Spiel {spielNummer(s)} · {paarText(s)}</strong>
                  {#if ergebnisHerkunft(s)}<span class="leise">{ergebnisHerkunft(s)}</span>{/if}
                </div>
                <span class="erg-stand erg-text" data-testid="ls-erg-stand">{teile?.stand ?? ''}</span>
                <span class="erg-punkte" data-testid="ls-erg-punkte">{teile?.punkte ?? ''}</span>
                <button class="zweit ok erg-knopf" onclick={() => oeffnen(s)}>{T.leitstand.ergebnisAendern}</button>
              </li>
            {/each}
            {#if !fehlt.length && !beendet.length}<li class="leer">{T.leitstand.keineBeendeten}</li>{/if}
          </ul>
          {#if beendet.length > MAX_BEENDETE}<p class="leise">{T.leitstand.mehrBeendete(beendet.length - MAX_BEENDETE)}</p>{/if}
        {/if}
        </div>
      </section>
      </div>
      <ZeitplanKarte {z} {leitung} {eintragen} zielTisch={ziehen?.ziel ?? null} offen={false} />
    </div>{/if}
  </div>
</section>

{#if gruppenErgebnis}
  {@const gek = z.konkurrenzen[gruppenErgebnis.konkurrenz]}
  {#if gek}
    {@const titelG = gruppeTitel(gek, gruppenErgebnis.gruppe)}
    <dialog class="karte verfuegbar-dialog" bind:this={gruppenErgebnisDialog} onclose={() => (gruppenErgebnis = null)} aria-labelledby="gruppen-erg-titel" data-testid="ls-gruppe-ergebnis-dialog">
      <div class="dkopf">
        <h2 id="gruppen-erg-titel">{T.gruppenAufruf.ergebnisseTitel(`${gek.einst.name} · ${titelG}`)}</h2>
        <button class="zweit neutral zu-knopf" onclick={gruppenErgebnisZu} aria-label={T.app.schliessen}>✕</button>
      </div>
      <p class="leise">{T.gruppenAufruf.ergebnisseText}</p>
      <ul class="gruppen-erg-liste">
        {#each gruppenSpiele(gek, gruppenErgebnis.gruppe) as gs (gs.id)}
          {@const teile = gs.ergebnis ? ergebnisTeile(gs.ergebnis) : null}
          <li data-testid="ls-gruppe-erg-spiel">
            <span class="ge-info"><span class="klein-titel">Spiel {spielNummer(gs)}</span><strong>{paarText(gs)}</strong></span>
            <span class="ge-stand">{teile?.stand ?? ''}</span>
            <button class={gs.eintrag ? 'zweit ok' : 'ok'} onclick={() => { const sp = gs; gruppenErgebnisZu(); oeffnen(sp); }} data-testid={`ls-gruppe-erg-${gs.id}`}>{gs.eintrag ? T.gruppenAufruf.aendern : T.gruppenAufruf.eintragen}</button>
          </li>
        {/each}
      </ul>
    </dialog>
  {/if}
{/if}

{#if autoFrage}
  <dialog class="karte verfuegbar-dialog" bind:this={autoFrageDialog} onclose={() => (autoFrage = false)} aria-labelledby="auto-frage-titel" data-testid="ls-auto-frage">
    <h2 id="auto-frage-titel">{T.leitstand.autoFrageTitel}</h2>
    <p>{T.leitstand.autoFrageText}</p>
    <div class="dknoepfe">
      <button class="ok" onclick={() => { autoFrageDialog?.close(); void automatikEinschalten(true); }} data-testid="ls-auto-alle">{T.leitstand.autoAlleJa}</button>
      <button class="zweit" onclick={() => { autoFrageDialog?.close(); void automatikEinschalten(false); }} data-testid="ls-auto-einzeln">{T.leitstand.autoAlleNein}</button>
      <button class="zweit neutral" onclick={() => autoFrageDialog?.close()}>{T.app.abbrechen}</button>
    </div>
  </dialog>
{/if}

{#if pauseDialog}
  {@const p = pauseDialog.pruefung}
  {@const n = p.naechstesSpiel}
  <dialog class="karte verfuegbar-dialog pause-dialog" bind:this={pauseDialogElement} onclose={() => (pauseDialog = null)} aria-labelledby="pause-pruefung-titel" data-testid="pause-dialog">
    <div class="dkopf">
      <h2 id="pause-pruefung-titel">{T.pausePruefung.titel}</h2>
      <Hilfe text={T.pausePruefung.hilfe} label={T.pausePruefung.hilfeLabel} />
    </div>
    {#if n}
      {@const uhr = uhrzeitText(Date.parse(n.startVoraussichtlich))}
      {@const namen = pauseDialog.ids.map(kurz).join(', ')}
      <div class="pause-prognose {p.stocken ? 'warn' : 'neutral'}" role={p.stocken ? 'alert' : 'status'} data-testid={p.stocken ? 'pause-hinweis-stocken' : 'pause-hinweis'}>
        <div class="pause-prognose-text">
          {#if p.stocken}<span class="warn-symbol" aria-hidden="true">!</span>{/if}
          <p>{p.stocken ? T.pausePruefung.stockenLeitung(namen, uhr, p.verzoegerungMin ?? 0) : T.pausePruefung.infoLeitung(namen, uhr, n.konkurrenz)}</p>
        </div>
      </div>
    {/if}
    <div class="dknoepfe">
      <button bind:this={pauseTrotzdemKnopf} class={p.stocken ? 'warn' : 'ok'} onclick={pauseTrotzdem} data-testid="pause-trotzdem">{T.pausePruefung.trotzdem}</button>
      {#if p.laengsteOhneKollision !== undefined}<button class="zweit" onclick={pauseKuerzerLeitung} data-testid="pause-kuerzer">{T.pausePruefung.kuerzerLeitung(p.laengsteOhneKollision)}</button>{/if}
      <button bind:this={pauseAbbrechenKnopf} class="zweit neutral" onclick={() => pauseDialogElement?.close()} data-testid="pause-abbrechen">{T.pausePruefung.abbrechen}</button>
    </div>
  </dialog>
{/if}

{#if menueTisch}
  {@const mt = menueTisch}
  {@const ms = mt.spiel}
  <dialog class="karte verfuegbar-dialog" bind:this={tischMenueDialog} onclose={() => (tischMenue = null)} aria-labelledby="tisch-menue-titel" data-testid="ls-tisch-funktionen">
    <div class="dkopf">
      <h2 id="tisch-menue-titel">{T.tische.tisch(mt.nr)}{#if ms}: {paarText(ms)}{/if}</h2>
      <button class="zweit neutral zu-knopf" onclick={menueZu} aria-label={T.app.schliessen}>✕</button>
    </div>
    {#if ms && mitSchiriName(ms)}<p class="leise">{T.spiele.schiri(ms.schiri!.name)}</p>{/if}
    <div class="dknoepfe">
      {#if ms}
        <button class="ok" onclick={() => { const sp = ms; menueZu(); oeffnen(sp); }} data-testid="ls-menue-ergebnis">{T.tische.ergebnis}</button>
        {#if darfAufrufen && freieNummern.length}
          <label for="ls-verlegen">{T.leitstand.verlegen}</label>
          <select id="ls-verlegen" onchange={(e) => { const nr = Number(e.currentTarget.value); const sp = ms, bisher = mt.nr; if (nr) { menueZu(); void verlegen(sp, bisher, nr); } }} data-testid="ls-menue-verlegen">
            <option value="">{T.tische.wechselnAuf}</option>
            {#each freieNummern as nr (nr)}<option value={nr}>{T.tische.tisch(nr)}</option>{/each}
          </select>
        {/if}
        {#if darfAufrufen && z.konkurrenzen[ms.konkurrenz]?.einst.art === 'mannschaft' && z.konkurrenzen[ms.konkurrenz]?.einst.zweiTische && ms.tisch === mt.nr}
          <label for="ls-tisch2">{T.leitstand.zweiterTischAendern}</label>
          <select id="ls-tisch2" value={ms.tisch2 ?? 0} onchange={(e) => { const nr = Number(e.currentTarget.value); const sp = ms; menueZu(); void zweiterTischSetzen(sp, nr); }} data-testid="ls-menue-tisch2">
            <option value={0}>{T.tische.keinZweiter}</option>
            {#if ms.tisch2}<option value={ms.tisch2}>{T.tische.tisch(ms.tisch2)}</option>{/if}
            {#each freieNummern as nr (nr)}<option value={nr}>{T.tische.tisch(nr)}</option>{/each}
          </select>
        {/if}
        {#if tonBereit && geraet.ansage}<button class="zweit" onclick={() => wiederholen(ms)}>🔊 {T.tische.wiederholen}</button>{/if}
        {#if darfSpielVerwalten && ms.gestartet && !ms.eintrag}
          <button class="gefahr" onclick={() => spielAbbrechen(ms)} data-testid="ls-spiel-abbrechen">{T.tische.spielAbbrechen}</button>
        {/if}
      {:else}
        {#if menueZuletzt}
          {@const l = menueZuletzt}
          <button class="zweit" onclick={() => { menueZu(); oeffnen(l); }} data-testid="ls-menue-letztes">{T.leitstand.letztesSpiel}</button>
        {/if}
        {#if leitung}
          {#if mt.gesperrt}
            <button class="zweit ok" onclick={() => { const nr = mt.nr; menueZu(); void freigeben(nr); }} data-testid="ls-menue-freigeben">{T.tische.freigeben}</button>
          {:else}
            <button class="zweit warn" title={T.tische.sperrenHilfe} onclick={() => { const nr = mt.nr; menueZu(); void sperren(nr); }} data-testid="ls-menue-sperren">{T.tische.sperren}</button>
          {/if}
        {/if}
        {#if !menueZuletzt && !leitung}<p class="leise">{T.tische.keineFunktion}</p>{/if}
      {/if}
    </div>
  </dialog>
{/if}

{#if planen}
  <PlanenDialog {z} spiel={planen} {tischListe} {eintragen} schliessen={() => (planen = null)} />
{/if}

{#if schiriZuweisung}
  {@const spielKonkurrenz = z.konkurrenzen[schiriZuweisung.spiel.konkurrenz]!}
  {@const beteiligt = [...spielerVon(spielKonkurrenz, schiriZuweisung.spiel.a), ...spielerVon(spielKonkurrenz, schiriZuweisung.spiel.b)]}
  {@const letzterVerlierer = verliererAmTisch(z, schiriZuweisung.tisch, beteiligt)}
  {@const verlierer = letzterVerlierer && schiriSpielerAuswahl(schiriZuweisung.spiel).includes(letzterVerlierer) ? letzterVerlierer : null}
  <dialog class="karte verfuegbar-dialog" bind:this={schiriDialog} onclose={() => (schiriZuweisung = null)} aria-labelledby="schiri-zuweisung-titel" data-testid="ls-schiri-auswahl">
    <h2 id="schiri-zuweisung-titel">Schiedsrichter für Tisch {schiriZuweisung.tisch}</h2>
    <p><strong>{paarText(schiriZuweisung.spiel)}</strong></p>
    <label for="ls-schiri">Schiedsrichter</label>
    <select id="ls-schiri" bind:value={schiriAuswahl}>
      <option value="">Ohne Schiedsrichter</option>
      {#if verlierer}<option value={'spieler:' + verlierer}>{spielerName(z.spieler[verlierer])} ({T.tische.verliererVorher})</option>{/if}
      {#if schiriSpielerAuswahl(schiriZuweisung.spiel).length}
        <optgroup label={T.tische.schiriFrei}>
          {#each schiriSpielerAuswahl(schiriZuweisung.spiel) as id (id)}<option value={'spieler:' + id}>{spielerName(z.spieler[id])}</option>{/each}
        </optgroup>
      {/if}
      {#if schiriHelfer.length}
        <optgroup label={T.tische.schiriHelfer}>
          {#each schiriHelfer as name (name)}<option value={'helfer:' + name}>{name}</option>{/each}
        </optgroup>
      {/if}
      <option value="name">{T.tische.schiriName}</option>
    </select>
    {#if schiriAuswahl === 'name'}
      <label for="ls-schiri-name">Name des Schiedsrichters</label>
      <input id="ls-schiri-name" bind:value={schiriName} maxlength="80" autocomplete="off" />
    {/if}
    <div class="reihe">
      <button type="button" onclick={async () => { await schiriZuweisungBestaetigen(); schiriDialog?.close(); }}>Aufrufen</button>
      <button type="button" class="zweit" onclick={() => schiriDialog?.close()}>Abbrechen</button>
    </div>
  </dialog>
{/if}

{#if ziehen}
  <div class="geist" style="left:{ziehen.x}px; top:{ziehen.y}px" aria-hidden="true">{paarText(ziehen.spiel)}</div>
{/if}

{#if verfuegbarSpieler}
  {@const betroffen = alleSpiele(z).filter(s => {
    const k = z.konkurrenzen[s.konkurrenz]!;
    return s.status === 'offen' && (s.tisch !== null || !!s.plan?.zeit) &&
      [...spielerVon(k, s.a), ...spielerVon(k, s.b)].includes(verfuegbarSpieler!);
  })}
  <dialog class="karte verfuegbar-dialog" bind:this={verfuegbarDialog} onclose={() => (verfuegbarSpieler = null)} aria-labelledby="verfuegbar-titel">
      <h2 id="verfuegbar-titel">Verfügbarkeit: {spielerName(z.spieler[verfuegbarSpieler]!)}</h2>
      <label for="verfuegbar-eingabe">Automatisch aufrufbar ab</label>
      <input id="verfuegbar-eingabe" type="datetime-local" bind:value={verfuegbarEingabe} />
      {#if betroffen.length}
        <p>Geplante oder bereits aufgerufene Spiele bleiben bestehen. Prüfe diese Begegnungen:</p>
        <ul>{#each betroffen as s (s.konkurrenz + '/' + s.id)}<li>{paarText(s)}{s.tisch !== null ? ` · Tisch ${s.tisch}` : ` · ${s.plan?.zeit}`}</li>{/each}</ul>
      {/if}
      <p class="leise">Die Turnierleitung kann weiterhin manuell aufrufen.</p>
      <div class="reihe">
        <button type="button" disabled={!(verfuegbarTermin > jetzt)} onclick={() => verfuegbarkeitSpeichern()}>Speichern</button>
        {#if z.verfuegbarAb[verfuegbarSpieler]}<button type="button" class="zweit" onclick={() => verfuegbarkeitSpeichern(true)}>Planung entfernen</button>{/if}
        <button type="button" class="zweit" onclick={() => (verfuegbarSpieler = null)}>Abbrechen</button>
      </div>
  </dialog>
{/if}

{#if startDialogSpiel}
  <SpielstartDialog {z} spiel={startDialogSpiel} {kassenRecht} eintragen={senden} schliessen={() => (startDialogSpiel = null)} />
{/if}

<style>
  .verfuegbar-knopf { min-width: 36px; min-height: 36px; }
  .verfuegbar-dialog::backdrop { background: #0f172a8c; }
  .verfuegbar-dialog { position: fixed; inset: 0; margin: auto; width: min(calc(100% - 2rem), 30rem); max-height: 90dvh; overflow-y: auto; }
  .pause-dialog .dknoepfe button { min-height: 48px; }
  .pause-prognose { padding: 12px; border: 2px solid var(--linie, #94a3b8); border-radius: 10px; background: var(--flaeche, #fff); color: var(--text, #0f172a); }
  .pause-prognose.warn { border-color: var(--orange-text, #9a3412); background: color-mix(in srgb, var(--orange-text, #9a3412) 8%, transparent); color: var(--orange-text, #9a3412); }
  .pause-prognose p { margin: 0; overflow-wrap: anywhere; }
  .pause-prognose-text { display: flex; align-items: flex-start; gap: 9px; min-width: 0; }
  .warn-symbol { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 26px; height: 26px; border: 2px solid currentColor; border-radius: 50%; font-weight: 900; }
  .sp-verein { margin-inline-end: .4em; border-bottom: 2px solid var(--vereinsfarbe); }
  .fortschritt { padding: clamp(12px, 2vw, 22px); background: var(--grund); border-bottom: 1px solid var(--linie); }
  .fortschrittsbalken { display: grid; grid-template-columns: auto minmax(2rem, 1fr) auto; gap: 6px 12px; margin-bottom: 6px; align-items: center; }
  .fortschrittsbalken progress { width: 100%; height: 9px; accent-color: var(--k-ok); }
  .fortschrittsbalken strong { font-variant-numeric: tabular-nums; }
  .turnieruebersicht summary { cursor: pointer; font-weight: 700; padding-block: 8px; min-height: 36px; }
  .kennzahlen { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); gap: 8px; margin: 0; }
  .kennzahlen > div { min-width: 0; display: flex; flex-direction: column-reverse; gap: 4px; background: var(--flaeche); border: 1px solid var(--linie); border-radius: 10px; padding: 10px; }
  .kennzahlen dt { color: var(--leise); font-size: .79rem; overflow-wrap: anywhere; }
  .kennzahlen dd { margin: 0; font-size: 1.4rem; line-height: 1; font-weight: 750; font-variant-numeric: tabular-nums; }
  .kachel.strittig { outline: 2px solid var(--rot); outline-offset: -2px; }
  .konflikt { color: var(--t-gefahr); font-size: .76rem; font-weight: 700; }
  .satzstand { font-size: .78rem; font-variant-numeric: tabular-nums; }

  /* Feste Farben (auch im dunklen Modus): Status muss auf jedem Bildschirm und bei Sonnenlicht eindeutig sein */
  .ls { --ls-text: #0f172a; --ls-leise: #334155; --ls-linie: #cbd5e1; --ls-akzent: #1d4ed8; color: var(--ls-text); background: #f1f5f9; border-radius: var(--radius); margin-bottom: var(--abstand); }
  .ls :global(.hilfe-knopf) { color: inherit; }
  .fett { font-weight: 700; }
  .leise { color: var(--ls-leise); font-size: 0.9rem; }
  .klein-titel { font-size: 0.78rem; font-weight: 800; color: #475569; letter-spacing: 0.02em; }
  .reihe { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .reihe.zwischen { justify-content: space-between; }
  .wachsen { flex: 1 1 auto; min-width: 0; }
  h3 { margin: 0; font-size: 1.05rem; display: flex; align-items: center; gap: 4px; }
  h4 { margin: 0; font-size: 1rem; }

  /* Kopf: Titel, Spielerliste, Farberklärung, Automatik, Zahnrad, Uhr */
  .kopf { position: relative; z-index: 36; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 8px 14px; background: #14243a; color: #fff; border-radius: var(--radius) var(--radius) 0 0; }
  .unsichtbar { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; margin: 0; }
  .ls-titel { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; min-width: 0; }
  .titel { font-size: 1.45rem; font-weight: 800; color: #fff; }
  /* Turniername (h1 aus TurnierAnsicht), Postfach und Verbindung auf dunklem Grund */
  .ls-titel :global(h1) { margin: 0; font-size: 1.45rem; line-height: 1.2; color: #fff; overflow-wrap: anywhere; }
  .ls-titel :global(.status) { color: #e2e8f0; }
  .ls-titel :global(.marke) { background: #fff; color: #0f172a; }
  .ls-titel :global(.leise) { color: #cbd5e1; }
  .ls-titel :global(.hilfe-zeile) { display: contents; }
  .kopf > .ls-titel :global(.knopf-hilfe), .kopf .auto :global(.knopf-hilfe) { color: #fff; }
  .kopf-knopf { min-height: 44px; display: inline-flex; align-items: center; gap: 8px; padding: 0 14px; border-radius: 10px; border: 2px solid #94a3b8; background: #1e293b; color: #fff; font-size: 0.9rem; font-weight: 700; }
  .kopf-knopf:hover { background: #334155; }
  .kopf-knopf[aria-expanded='true'] { border-color: #fff; background: #334155; }
  .kopf-knopf.rund { width: 44px; padding: 0; justify-content: center; border-radius: 50%; }
  /* Farberklärung im ⓘ der Tische (ab 0.23) */
  .legende { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; padding-top: 8px; border-top: 1px solid rgb(255 255 255 / 30%); font-weight: 700; }
  .legende-titel { font-size: 0.85rem; }
  .lg-zeile { display: flex; align-items: center; gap: 8px; }
  .lg { width: 18px; height: 18px; border-radius: 5px; box-sizing: border-box; display: inline-block; flex: none; }
  .lg.frei { border: 4px solid #22c55e; background: #f0fdf4; }
  .lg.auf { border: 4px solid #ca8a04; background: #facc15; }
  .lg.lauf { border: 4px solid #ef4444; background: #fef2f2; }
  .lg.gesp { border: 4px solid #94a3b8; background: #f1f5f9; }
  .lg.pause { border: 2px dashed #f87171; background: #fef2f2; }
  .kopf-rechts { display: flex; align-items: center; gap: 10px 14px; flex-wrap: wrap; margin-left: auto; }
  /* Beleg-Automatik: Schalter und ⓘ in einem gemeinsamen Rahmen (Beschriftung zweizeilig, spart Breite) */
  .auto { display: flex; align-items: center; gap: 0; min-height: 44px; border-radius: 999px; border: 2px solid #cbd5e1; background: #334155; color: #fff; }
  .auto.an { background: #15803d; }
  .auto :global(.knopf-hilfe) { color: #fff; }
  .schalter { min-height: 40px; display: flex; align-items: center; gap: 8px; padding: 0 4px 0 6px; border: 0; border-radius: 999px 0 0 999px; background: transparent; color: #fff; font-size: 0.82rem; text-align: left; }
  .schalter-text { display: flex; flex-direction: column; line-height: 1.15; font-weight: 700; white-space: nowrap; }
  .schalter-zustand { font-weight: 600; font-size: 0.78rem; opacity: .95; }
  .spur { width: 40px; height: 24px; border-radius: 999px; background: #fff; display: flex; align-items: center; padding: 0 3px; box-sizing: border-box; justify-content: flex-start; }
  .auto.an .spur { justify-content: flex-end; }
  .knopf-rund { width: 18px; height: 18px; border-radius: 50%; background: #0f172a; }
  .marke-auto { font-size: 0.85rem; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: #15803d; }
  .uhr { font-size: 1.5rem; font-weight: 800; font-variant-numeric: tabular-nums; }
  .zahnrad-ort { position: relative; }
  .menue { position: absolute; right: 0; top: calc(100% + 8px); z-index: 32; width: min(22rem, calc(100vw - 32px)); box-sizing: border-box; padding: 12px; border-radius: 12px; background: #fff; color: #0f172a; box-shadow: 0 12px 32px rgb(0 0 0 / 35%); display: flex; flex-direction: column; gap: 12px; }
  .menue-zeile { display: flex; flex-direction: column; gap: 6px; }
  .menue-zeile .fett { display: flex; align-items: center; }
  .zaehler { display: flex; align-items: center; gap: 0; }
  .zaehler .seg { font-size: 1.3rem; width: 52px; }
  .zaehler .seg:first-child { border-radius: 10px 0 0 10px; }
  .zaehler .zahl { min-width: 56px; min-height: 44px; display: flex; align-items: center; justify-content: center; border-top: 2px solid #94a3b8; border-bottom: 2px solid #94a3b8; font-size: 1.2rem; font-weight: 800; font-variant-numeric: tabular-nums; box-sizing: border-box; }
  .zaehler .seg:last-child { border-radius: 0 10px 10px 0; margin-left: 0; }
  .menue .fertig { align-self: flex-end; background: #fff; color: #0f172a; border: 2px solid #94a3b8; }

  .seg-reihe { display: inline-flex; flex-wrap: wrap; padding-left: 2px; }
  .seg { min-height: 44px; min-width: 44px; padding: 0 12px; margin-left: -2px; border: 2px solid #94a3b8; border-radius: 0; background: #fff; color: #0f172a; font-size: 0.88rem; font-weight: 700; }
  .seg:first-child { border-radius: 10px 0 0 10px; }
  .seg:last-child { border-radius: 0 10px 10px 0; }
  .seg:hover { background: #f1f5f9; }
  .seg:disabled { opacity: 0.45; }
  .seg[aria-pressed='true'] { background: #0f172a; color: #fff; border-color: #0f172a; position: relative; }

  .meldungsband { display: flex; align-items: center; gap: 12px; padding: 4px 16px; background: #1e3a8a; color: #fff; font-weight: 600; }
  .meldungsband span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  /* Rückfrage beim Ausschalten der Automatik: Knöpfe umbrechen am Handy */
  .meldungsband[data-testid='auto-zurueck'] { flex-wrap: wrap; padding: 8px 16px; }
  .meldungsband[data-testid='auto-zurueck'] span { flex: 1 1 100%; }
  .meldungsband[data-testid='auto-zurueck'] button { flex: 1 1 12rem; min-height: 44px; }
  .zu { width: 44px; height: 44px; min-height: 44px; padding: 0; background: transparent; color: #fff; font-size: 1.5rem; }

  .flaeche { display: flex; flex-wrap: wrap; gap: 14px; padding: 14px; align-items: flex-start; }
  .mitte { order: 1; flex: 999 1 36rem; min-width: 0; container: leitstand-mitte / inline-size; }
  .betrieb-raster { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; align-items: start; }
  /* Ab 07.12.2026 am PC immer nebeneinander: Spielerliste | Tische | offene Spiele (Menü links davor) */
  @media (min-width: 1100px) {
    .flaeche { flex-wrap: nowrap; }
    .betrieb-raster { grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); }
  }
  /* Offene Spiele und Ergebnisse scrollen wie die Spielerliste in ihrem eigenen Bereich */
  .spiele-scroll { max-height: 40rem; overflow-y: auto; overscroll-behavior: contain; min-width: 0; }

  /* Spielerliste */
  .liste { flex: 1 1 24rem; max-width: 27rem; min-width: 0; display: flex; background: #fff; border: 1px solid var(--ls-linie); border-radius: 12px; overflow: hidden; }
  .liste-inhalt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .schiene { order: 2; width: 76px; flex: none; background: #f1f5f9; border-left: 2px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px; padding: 10px 8px; overflow-y: auto; max-height: 64rem; box-sizing: border-box; }
  .schiene button { min-height: 48px; min-width: 0; padding: 4px 2px; border-radius: 10px; font-size: 0.85rem; font-weight: 800; display: flex; flex-direction: column; line-height: 1.15; gap: 0; }
  .schiene .alle { border: 2px solid #0f172a; background: #fff; color: #0f172a; }
  .schiene .alle[aria-pressed='true'] { background: #0f172a; color: #fff; }
  .schiene .farbe { border: 0; color: #fff; outline: 3px solid transparent; outline-offset: 2px; overflow-wrap: anywhere; }
  .schiene .farbe[aria-pressed='true'] { outline-color: #0f172a; }
  .schiene small { font-size: 0.7rem; font-weight: 600; }
  .pause-kopf { padding: 10px 12px; border-bottom: 2px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px; background: #f8fafc; }
  .pause-zeile { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .pausen-einst { display: flex; flex-direction: column; gap: 8px; }
  .pausen-einst > summary { min-height: 44px; display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 700; }
  .pausen-einst[open] > .pause-zeile { margin-top: 6px; }
  .klein-seg .seg { min-width: 44px; padding: 0 8px; font-size: 0.82rem; }
  .einheit { font-size: 0.82rem; }
  .pause-knoepfe { display: flex; gap: 6px; }
  /* ab 08.12.2026: Beschriftung mit ⓘ in einer Zeile, Auswahl darunter über die ganze Breite */
  .mindestpause { gap: 2px 6px; margin-top: 4px; }
  .mindestpause > label, .mindestpause > .fett { flex: 0 1 auto; min-width: 0; font-size: 0.92rem; }
  .mindestpause select { min-height: 44px; flex: 1 1 100%; min-width: 0; }
  .pause-knoepfe button { flex: 1 1 0; min-width: 0; min-height: 44px; padding: 0 8px; font-size: 0.88rem; white-space: nowrap; }
  .sortierung { padding: 6px 12px 2px; display: flex; flex-direction: column; gap: 0; }
  .wahl-zeile { display: flex; align-items: center; gap: 2px 4px; flex-wrap: wrap; }
  .wahl-zeile .fett { margin-right: 6px; font-size: 0.9rem; }
  .textwahl { min-height: 44px; padding: 0 7px; border: 0; border-radius: 6px; background: transparent; color: var(--ls-akzent); font-size: 0.85rem; font-weight: 700; }
  .textwahl:hover { background: #f1f5f9; text-decoration: underline; }
  .spieler { list-style: none; margin: 0; padding: 0 0 12px; overflow-y: auto; max-height: 40rem; }
  .kopfzeile { position: sticky; top: 0; z-index: 1; padding: 10px 12px 6px; display: flex; align-items: center; gap: 8px; font-size: 0.82rem; font-weight: 800; background: #fff; }
  .kopfzeile i, .seite i { width: 12px; height: 12px; border-radius: 3px; flex: none; display: inline-block; }
  .sp { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 0 4px; margin: 3px 8px; border-left: 6px solid; border-radius: 8px; background: #fff; }
  .sp.gewaehlt { background: #dbeafe; }
  .sp label { display: flex; align-items: center; gap: 10px; grid-column: 1; min-width: 0; min-height: 48px; margin: 0; padding: 4px 0 4px 8px; font-weight: 400; cursor: pointer; }
  .sp > .x { grid-column: 2; grid-row: 1; }
  .sp input { width: 22px; height: 22px; min-height: 0; flex: none; accent-color: #0f172a; }
  /* Hinweis (Spielt an Tisch …) als Einzeiler unter dem Namen, bündig mit dem Namen; Schrift wie zuvor */
  .sp-hinweis { grid-column: 1 / -1; min-width: 0; padding: 0 8px 4px 40px; display: flex; }
  .sp-hinweis .chip { min-height: 0; line-height: 1.35; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* kleine Knöpfe (Uhr, Spieler ersetzen): sichtbar 36 px hoch, die Fläche zum Antippen reicht 4 px darüber hinaus */
  .sp-knoepfe { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 2px 8px 8px 40px; }
  .sp-knoepfe button { position: relative; min-height: 36px; padding: 0 10px; font-size: 0.8rem; }
  .sp-knoepfe .verfuegbar-knopf { min-width: 36px; padding: 0; }
  .sp-knoepfe button::after { content: ''; position: absolute; inset: -4px; }
  .sp > .sp-ersatz { grid-column: 1 / -1; margin: 0 8px 8px 40px; }
  .sp-text { display: flex; flex-direction: column; min-width: 0; gap: 2px; }
  .sp-name { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sp-meta { font-size: 0.76rem; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .chip { align-self: flex-start; font-size: 0.76rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #334155; color: #fff; }
  .chip.lauf { background: #b91c1c; }
  .chip.auf { background: #facc15; color: #1c1917; }
  .chip.pause { background: #334155; }
  .chip.leise-chip { background: #e2e8f0; color: #334155; }
  .chip.fehlt { background: #c2410c; }
  .chip.ok { background: #475569; }
  .x { width: 44px; height: 44px; min-height: 44px; padding: 0; flex: none; background: transparent; color: #0f172a; font-size: 1.4rem; border-radius: 50%; }
  .x:hover { background: #e2e8f0; }
  .leer { padding: 12px; color: #475569; font-size: 0.9rem; list-style: none; }

  /* Tische */
  .tische-karte, .spiele-karte { background: #fff; border: 2px solid var(--ls-linie); border-radius: 14px; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .kacheln { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(var(--spalten), minmax(0, 1fr)); gap: 10px; }
  .kachel { min-width: 0; align-self: start; border: 2px solid; border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; outline: 4px solid transparent; outline-offset: 3px; }
  .kachel.ziel { outline: 4px dashed #1d4ed8; }
  .luecke { min-height: 2rem; border: 2px dashed #e2e8f0; border-radius: 12px; }
  /* Hallenplan bearbeiten */
  .plan-werkzeug { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 10px; background: #eff6ff; border: 2px solid #1d4ed8; }
  .plan-text { margin: 0; font-weight: 700; }
  .plan-reihe { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .plan-reihe button { min-height: 44px; }
  .plan-raster li { list-style: none; min-width: 0; }
  .plan-feld { width: 100%; min-height: 64px; border-radius: 12px; border: 3px solid #15803d; background: #f0fdf4; color: #0f172a; font-size: 1.8rem; font-weight: 800; }
  .plan-feld.leer { border: 2px dashed #94a3b8; background: #fff; font-size: 1rem; }
  .plan-feld.gewaehlt { border-color: #1d4ed8; background: #dbeafe; outline: 4px solid #1d4ed8; outline-offset: 2px; }
  .kachel.entfaellt { border-style: dashed; }
  .kachel.frei { border-color: #15803d; background: #f0fdf4; --band: #15803d; --band-text: #fff; --status: #166534; }
  .kachel.auf { border-color: #ca8a04; background: #fefce8; --band: #facc15; --band-text: #1c1917; --status: #713f12; }
  .kachel.lauf { border-color: #b91c1c; background: #fef2f2; --band: #b91c1c; --band-text: #fff; --status: #991b1b; }
  .kachel.gesperrt { border-color: #64748b; background: #f1f5f9; --band: #64748b; --band-text: #fff; --status: #334155; }
  .band { flex: none; box-sizing: border-box; min-height: 44px; background: var(--band); color: var(--band-text); display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 0 0 6px; }
  /* Konkurrenz des Tisches oben, Status (Frei / Aufgerufen / Läuft) direkt darunter – beides in der Höhe des Bandes */
  .band-mitte { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: 1px; }
  .band .kwahl { width: 100%; min-width: 0; min-height: 22px; height: 22px; padding: 0 6px; font-size: 0.78rem; overflow: visible; }
  .band .kkurz { min-height: 22px; padding: 0 6px; justify-content: center; }
  .band .kwahl span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nr { font-size: 1.4rem; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; padding-top: 2px; }
  .kwahl { position: relative; display: flex; align-items: center; justify-content: center; gap: 3px; width: 100%; min-height: 44px; margin: 0; border-radius: 8px; background: #fff; color: #0f172a; font-weight: 800; font-size: 0.82rem; cursor: pointer; overflow: hidden; }
  .kwahl:focus-within { outline: 3px solid #1d4ed8; outline-offset: 2px; }
  /* die unsichtbare Auswahl ragt 9 px über das Feld hinaus, damit es sich gut antippen lässt */
  .kwahl select { position: absolute; inset: -9px 0; width: 100%; height: calc(100% + 18px); min-height: 0; padding: 0; opacity: 0; cursor: pointer; }
  .kkurz { min-height: 28px; display: flex; align-items: center; font-size: 0.8rem; font-weight: 800; padding: 0 6px; border-radius: 6px; border: 2px solid currentColor; }
  .frei-auswahl { margin: auto 0 0 auto; max-width: 100%; padding: 4px; min-height: 44px; }
  /* Haken je Tisch: klein, nur sichtbar (und nur dann Platz verbrauchend), wenn die Beleg-Automatik an ist */
  .tisch-menue-knopf { flex: none; align-self: stretch; min-width: 44px; min-height: 44px; border-radius: 0; padding: 0; font-size: 1.3rem; font-weight: 800; line-height: 1; background: transparent; color: inherit; border: 0; border-left: 1px solid currentColor; }
  .kwahl.unten { min-height: 30px; margin: 4px 0; border: 2px solid var(--kwahl-farbe, var(--linie)); font-size: 0.78rem; overflow: visible; }
  .kpunkt { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 4px; vertical-align: middle; flex: none; }
  .kpunkt.gross { width: 14px; height: 14px; margin-right: 6px; }
  /* Ab 08.12.2026: farbiger Rahmen je Konkurrenz (außen, damit Zustandsfarbe und Ziel-/Strittig-Rahmen bleiben) */
  .kachel.mit-kfarbe { box-shadow: 0 0 0 4px var(--kfarbe); }
  .band .kkurz.farbig { background: var(--kfarbe); color: #fff; border-color: #fff; }
  .spiel.mit-kfarbe { box-shadow: inset 6px 0 0 var(--kfarbe); padding-left: 14px; }
  .spiel.mit-kfarbe:not(.pause) { border-color: var(--kfarbe); }
  .knopf-gruppe { display: inline-flex; align-items: center; gap: 0; min-height: 44px; padding-right: 10px; border: 2px solid #94a3b8; border-radius: 10px; background: #1e293b; }
  .knopf-gruppe:has(.kopf-knopf[aria-expanded='true']) { border-color: #fff; }
  .knopf-gruppe .kopf-knopf.in-gruppe { border: 0; background: transparent; }
  .knopf-gruppe :global(.hilfe) { margin-left: 0; }
  .knopf-gruppe :global(.knopf-hilfe) { color: #fff; }
  .kwahl.unten span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kwahl.unten select { inset: -7px 0; height: calc(100% + 14px); }
  .menue-haken { display: flex; gap: 10px; align-items: center; min-height: 44px; margin: 4px 0; font-weight: 400; }
  .menue-haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .menue-haken span { display: inline-flex; align-items: center; }
  .dkopf { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .dkopf h2 { margin: 0; overflow-wrap: anywhere; }
  .zu-knopf { min-width: 44px; }
  .dknoepfe { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
  .dknoepfe button { width: 100%; }
  .dknoepfe select { min-height: 48px; }
  .dknoepfe label { margin: 4px 0 -4px; }
  .tisch-auto { display: flex; gap: .3rem; align-items: center; margin: 0; min-height: 30px; font-size: .7rem; font-weight: 600; white-space: nowrap; overflow: hidden; }
  .tisch-auto span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .tisch-auto input { width: 16px; height: 16px; min-height: 0; flex: none; margin: 0; }
  .koerper { flex: 1; min-width: 0; padding: 4px 6px 6px; display: flex; flex-direction: column; gap: 3px; container-type: inline-size; }
  .kachel.gruppen-zettel .koerper > :not(.gruppen-kachel) { display: none; }
  .gruppen-kachel { display: grid; gap: 7px; text-align: center; padding: 10px 4px; overflow-wrap: anywhere; }
  .gruppen-kachel strong { font-size: 1.25rem; }
  .gruppen-kachel :global(a), .gruppen-kachel button { min-height: 44px; margin: 0; }
  .band .status { display: flex; align-items: center; justify-content: center; flex-wrap: nowrap; gap: 0 3px; min-height: 18px; font-size: 0.78rem; line-height: 1.1; font-weight: 800; color: inherit; white-space: nowrap; overflow: hidden; }
  .k-inhalt { display: flex; flex-direction: column; gap: 6px; flex: 1; }
  .namen { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
  .seite { display: flex; align-items: center; gap: 5px; min-width: 0; font-weight: 700; font-size: 0.92rem; line-height: 1.3; }
  .seite .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seite small { flex: none; font-size: 0.68rem; font-weight: 700; color: #475569; }
  .seite .wz { flex: none; margin-left: auto; padding-left: 6px; font-size: 0.78rem; font-weight: 700; color: #1d4ed8; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .lg-text { display: block; margin-top: 6px; font-size: 0.85rem; line-height: 1.35; }
  .konk { font-size: 0.76rem; font-weight: 700; color: #475569; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .frei-text { font-size: 0.8rem; font-weight: 700; color: #166534; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .klein-hinweis { font-size: 0.75rem; color: #334155; }
  .knoepfe { display: flex; gap: 6px; }
  .knoepfe button, .koerper > button { flex: 1; min-width: 0; min-height: 44px; padding: 0 6px; font-size: 0.88rem; }
  .koerper > button { margin-top: auto; }
  @container (max-width: 9.9rem) {
    .seite small { display: none; }
    .knoepfe button { padding-inline: 3px; font-size: .73rem; overflow-wrap: anywhere; }
  }
  button.start { background: #b91c1c; border-color: #b91c1c; }
  button.start:hover { background: #991b1b; }
  button.ende { background: #15803d; border-color: #15803d; }
  button.ende:hover { background: #166534; }
  .kachel button.zweit { background: #fff; color: #0f172a; border: 2px solid #94a3b8; }
  @container (min-width: 17rem) {
    .k-inhalt { flex-direction: row; align-items: center; gap: 8px; }
    .namen { flex: 1 1 58%; }
    .knoepfe { flex: 0 1 42%; }
    .knoepfe button { padding-inline: 4px; font-size: .78rem; }
  }

  /* Offene Spiele: mehrere Spalten je Konkurrenz, je nach Breite */
  .hinweis-zeile { gap: 2px; }
  .spalten { display: grid; grid-template-columns: repeat(var(--gesamt), minmax(0, 1fr)); gap: 14px; align-items: start; }
  .spalte { grid-column: span var(--span); min-width: 0; border: 2px solid #e2e8f0; border-radius: 12px; background: #f8fafc; display: flex; flex-direction: column; }
  summary.spalte-kopf { position: relative; padding-right: 28px; align-items: flex-start; }
  summary.spalte-kopf::after { position: absolute; top: 15px; right: 9px; }
  .spalte-kopf { padding: 10px 12px; border-bottom: 2px solid #e2e8f0; display: flex; flex-direction: column; gap: 2px; }
  .stufe:empty { display: none; }
  .stufe { display: flex; flex-direction: column; gap: 6px; margin: 4px 0; }
  .spalte ul { list-style: none; margin: 0; padding: 8px; display: grid; grid-template-columns: repeat(var(--innen), minmax(0, 1fr)); gap: 8px; align-items: start; }
  .spalte ul .leer { grid-column: 1 / -1; }
  .spiel { background: #fff; border: 2px solid var(--ls-linie); border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 6px; min-width: 0; container-type: inline-size; }
  .spiel.pause { background: #fef2f2; border: 2px dashed #b91c1c; }
  .spiel.belegt { background: #f1f5f9; }
  /* lange Hinweise („Ohne Check-in: …“) umbrechen, statt am Kartenrand abgeschnitten zu werden (wichtig bei zwei Spalten) */
  .spiel :global(.marke) { white-space: normal; overflow-wrap: anywhere; border-radius: 10px; max-width: 100%; box-sizing: border-box; }
  .spiel.gezogen { opacity: 0.5; }
  .spiel-oben { display: flex; align-items: flex-start; gap: 8px; }
  .spiel-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .plan-zeile { font-size: 0.8rem; font-weight: 800; color: #1d4ed8; }
  .griff { min-width: 44px; min-height: 44px; padding: 0; font-size: 1.3rem; touch-action: none; cursor: grab; flex: none; background: #fff; color: #475569; border: 2px solid #94a3b8; }
  .grund { align-self: flex-start; font-size: 0.76rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; color: #fff; background: #475569; }
  .grund.pause { background: #b91c1c; }
  .grund.zurueck { background: #92400e; }
  .grund.hinweis { background: #e2e8f0; color: #334155; }
  .spiel-unten { display: flex; gap: 6px; align-items: center; }
  .spiel select { flex: 1 1 auto; min-width: 0; min-height: 44px; padding: 0 8px; border: 2px solid #94a3b8; background: #fff; color: #0f172a; font-size: 0.9rem; font-weight: 600; }
  .spiel .planen { flex: none; min-height: 44px; padding: 0 10px; background: #fff; color: #1d4ed8; border: 2px solid #94a3b8; font-size: 0.88rem; }
  /* schmale Karten (zwei Spalten): Auswahl über die volle Breite, „Planen“ darunter, damit nichts abgeschnitten wird */
  @container (max-width: 15rem) {
    .spiel-unten { flex-wrap: wrap; }
    .spiel select { flex: 1 1 100%; }
    .spiel .planen { flex: 1 1 100%; }
  }

  /* Ab 0.37: Ergebnisse einer Gruppe am Tisch */
  .gruppen-erg-liste { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; }
  .gruppen-erg-liste li { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 10px; border-top: 1px solid var(--linie); padding-top: 6px; }
  .gruppen-erg-liste .ge-info { display: grid; min-width: 0; overflow-wrap: anywhere; }
  .gruppen-erg-liste .ge-stand { font-weight: 800; font-variant-numeric: tabular-nums; }
  .gruppen-erg-liste button { min-height: 44px; margin: 0; }
  /* Ergebnisse */
  .ergebnisse { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  /* Ab 08.12.2026: festes Raster, damit jede Kachel gleich aussieht (vorher brach das Ergebnis je nach Satzzahl um) */
  .ergebnisse { container-type: inline-size; }
  .erg { display: grid; grid-template-columns: minmax(0, 1fr) 3.5rem 13rem auto; grid-template-areas: 'info stand punkte knopf'; align-items: center; gap: 6px 14px; padding: 10px 12px; border: 2px solid #475569; border-radius: 12px; background: #fff; }
  .erg.offen { border-color: #c2410c; background: #fff7ed; }
  .erg-info { grid-area: info; display: flex; flex-direction: column; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
  .erg-stand { grid-area: stand; text-align: center; white-space: nowrap; }
  .erg-text { font-size: 1.2rem; font-weight: 800; font-variant-numeric: tabular-nums; }
  /* Satzpunkte in fester Spalte (bis 5 Sätze einzeilig) – die Satzzahl verschiebt nichts mehr */
  .erg-punkte { grid-area: punkte; font-size: 0.85rem; font-weight: 600; color: #334155; font-variant-numeric: tabular-nums; }
  .erg.offen .erg-stand { grid-area: auto; grid-column: 2 / 4; grid-row: 1; text-align: left; }
  .erg-knopf { grid-area: knopf; min-height: 44px; padding: 6px 10px; font-size: 0.85rem; }
  /* Schmale Spalte (Handy, PC mit Spielerliste): Spiel und Knopf oben, Sätze und Punkte darunter – bei jeder Satzzahl gleich */
  @container (max-width: 36rem) {
    .erg { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'info info knopf' 'stand punkte punkte'; }
    .erg-punkte { white-space: nowrap; }
    .erg-stand { text-align: left; }
    .erg.offen .erg-stand { grid-column: 1 / 4; grid-row: 2; }
    .erg.offen .erg-knopf { grid-column: 3; grid-row: 1; }
  }

  .geist { position: fixed; z-index: 40; transform: translate(-50%, -130%); pointer-events: none; padding: 8px 12px; border-radius: 10px; background: #1d4ed8; color: #fff; font-weight: 700; box-shadow: 0 6px 20px rgb(0 0 0 / 30%); max-width: 80vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* Auf breiten Bildschirmen soll die Steuerleiste trotz neuer Tagessteuerung einzeilig bleiben.
     Lange Turniernamen kürzen sich visuell, bleiben aber als Überschrift vollständig im DOM. */
  @media (min-width: 1100px) {
    .kopf { flex-wrap: nowrap; column-gap: 6px; }
    /* kein overflow: hidden – sonst schneidet es die Hilfe-Blase ab (08.12.2026); der Name kürzt sich selbst */
    .ls-titel { flex: 1 1 auto; flex-wrap: nowrap; gap: 6px; }
    .ls-titel .knopf-gruppe { flex: none; }
    .ls-titel :global(h1) { min-width: 4rem; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; }
    .ls-titel .kopf-knopf { flex: none; }
    .ls-titel :global([data-testid='angemeldet-als']) { flex: 0 1 8rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .kopf-rechts { flex-wrap: nowrap; flex: 0 0 auto; gap: 6px; margin-left: 0; }
    .kopf-knopf { padding-inline: 8px; gap: 5px; }
    .kopf-knopf.rund { padding: 0; }
    .schalter { padding-inline: 4px 2px; gap: 6px; }
    .uhr { font-size: 1.2rem; white-space: nowrap; }
  }

  /* Tablet und Handy: Bereiche untereinander, Liste über die volle Breite, Kacheln 3 bzw. 2 Spalten */
  @media (max-width: 1099px) {
    .nur-breit { display: none; }
    .liste { max-width: none; flex-basis: 100%; order: 0 !important; }
    .schiene { max-height: 40rem; }
    .kacheln { grid-template-columns: repeat(min(var(--spalten), 3), minmax(0, 1fr)); }
  }
  @media (max-width: 699px) {
    .flaeche { padding: 8px; gap: 10px; }
    .kopf { padding-left: 10px; padding-right: 10px; }
    .titel { font-size: 1.35rem; }
    .kopf-rechts { margin-left: 0; width: 100%; justify-content: space-between; }
    /* Menü am Kopf ausrichten, damit es nicht über den Rand ragt */
    .kopf { position: relative; }
    .zahnrad-ort { position: static; }
    .menue { left: 10px; right: 10px; width: auto; top: calc(100% - 4px); }
    .kacheln { grid-template-columns: repeat(min(var(--spalten), 2), minmax(0, 1fr)); gap: 8px; }
    .nr { font-size: 1.25rem; }
    .liste { flex-direction: column; }
    .schiene { order: -1; width: auto; max-height: none; flex-direction: row; flex-wrap: wrap; border-left: 0; border-bottom: 2px solid #e2e8f0; }
    .seg-reihe.tabs { display: grid; grid-template-columns: 1fr; width: 100%; padding-left: 0; }
    .seg-reihe.tabs .seg { margin: -2px 0 0; border-radius: 0; }
    .seg-reihe.tabs .seg:first-child { border-radius: 10px 10px 0 0; margin-top: 0; }
    .seg-reihe.tabs .seg:last-child { border-radius: 0 0 10px 10px; }
    .schiene button { min-width: 48px; flex: 0 0 auto; padding: 4px 8px; }
  }
  @media (max-width: 360px) {
    .kacheln:not(.plan-raster) { grid-template-columns: minmax(0, 1fr); }
  }
</style>
