<script lang="ts">
  import { setzeAktiveSparte } from '../sparte.svelte';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { ALLE_AUFGABEN, ART, hatAufgabe, HELFER_STANDARD, type Aufgabe, type Rolle, type AnmeldungEinstellungen, type TurnierEinstellungen as Einstellungen } from '@shared/protokoll';
  import { T } from '../texte';
  import { ersetze, linkZu, zurueck } from '../router.svelte';
  import { api, serverPruefen, speicher } from '../dienste';
  import { app, fehlerText } from '../app.svelte';
  import { ApiFehler } from '../engine/api';
  import { TurnierSitzung } from '../engine/turnier';
  import { SitzungsSpeicher } from '../engine/speicher';
  import { identitaetsbindung, sitzungsbindung } from '../engine/sitzungsbindung';
  import type { AbgleichStatus } from '../engine/abgleich';
  import type { LokalesEreignis } from '../engine/typen';
  import { berechnen, fristgebundeneAktion, nachTurnierende, type TurnierZustand } from '../engine/zustand';
  import { spielErgebnisText, name as spName } from '../engine/abfragen';
  import type { Spiel } from '../engine/modell';
  import { uebersichtText } from '../engine/uebersicht';
  import { anzeigeName, kontoSitzung, geraetId, gemerktesTurnier, turnierAbmelden, turnierMerken, type GemerktesTurnier } from '../einstellungen';
  import { codeAnzeige } from '../code';
  import { appBasis } from '../zentrale.svelte';
  import { nativ } from '../nativ';
  import { dateiAusgeben, erinnerungFaellig, lokaleSicherung, setzeLokaleSicherung, sicherungAusgeben, sicherungErstellen } from '../sicherung';
  import { etwasVerdeckt } from '../engine/abfragen';
  import { MAX_JE_RUECKNAHME, rueckgaengigBar, rueckgaengigPruefen } from '../engine/verlauf';
  import { aktuelleAktion } from '../aktion';
  import StatusAnzeige from './StatusAnzeige.svelte';
  import KopfAblegen from './KopfAblegen.svelte';
  import Hilfe from './Hilfe.svelte';
  import Symbol from './Symbol.svelte';
  import { leisteLesen, leisteSchreiben, type LeisteWahl } from '../leiste';
  import TurnierEinstellungen from './TurnierEinstellungen.svelte';
  import SpieleListe from './turnier/SpieleListe.svelte';
  import Tabellen from './turnier/Tabellen.svelte';
  import SpielerTab from './turnier/SpielerTab.svelte';
  import TeilnehmerJeKonkurrenz from './turnier/TeilnehmerJeKonkurrenz.svelte';
  import AppWertung from './turnier/AppWertung.svelte';
  import WertungAbgleich from './turnier/WertungAbgleich.svelte';
  import { abzugleichen, geprueft } from '../engine/livepz';
  import PoolVerwaltung from './PoolVerwaltung.svelte';
  import KonkurrenzenTab from './turnier/KonkurrenzenTab.svelte';
  import Zugaenge from './turnier/Zugaenge.svelte';
  import Mitmachen from './turnier/Mitmachen.svelte';
  import KennungAendern from './turnier/KennungAendern.svelte';
  import OeffentlicheAnmeldung from './turnier/OeffentlicheAnmeldung.svelte';
  import Eingabestationen from './turnier/Eingabestationen.svelte';
  import { anmeldeKonkurrenzen } from '../engine/anmeldung';
  import { anmeldungAbgleichen } from '../anmeldungAbgleich';
  import { infomailAnmelden } from '../anmeldeInfo.svelte';
  import ErgebnisDialog from './turnier/ErgebnisDialog.svelte';
  import BegegnungDialog from './turnier/BegegnungDialog.svelte';
  import QrCode from './turnier/QrCode.svelte';
  import Tische from './turnier/Tische.svelte';
  import Leitstand from './turnier/Leitstand.svelte';
  import { automatik, geraetVon, anstossZaehler, rueckfragenVon } from '../automatik.svelte';
  import { spielNummer } from '../engine/abfragen';
  import DruckExport from './turnier/DruckExport.svelte';
  import KasseTab from './turnier/KasseTab.svelte';
  import { startgeldKassiert } from '../engine/kasse';
  import AnmeldungTab from './turnier/AnmeldungTab.svelte';
  import Postfach from './turnier/Postfach.svelte';
  import Nachrichten from './turnier/Nachrichten.svelte';
  import MannschaftsKennungen from './turnier/MannschaftsKennungen.svelte';
  import MitteilungKarte from './turnier/MitteilungKarte.svelte';
  import { meinAufruf, name as tnName } from '../engine/abfragen';
  import { appHinweisAn, neueAnmeldungen } from '../anmeldeHinweis';
  import { benachrichtigen, mitteilungEinstellung, wachHalten, wachHaltenErneuern, type MitteilungEinstellung } from '../mitteilung';
  import { turnierEnde, zuschauerFenster } from '../engine/zuschauer';

  let { id, reiter = null, code = null, weitere = [] }: { id: string; reiter?: string | null; code?: string | null; weitere?: string[] } = $props();

  const lokal = $derived(id.startsWith('l'));
  let eintrag = $state<GemerktesTurnier | null>(null);
  let sitzung: TurnierSitzung | null = null;
  let wechsel = $state(false);
  let fehler = $state('');
  let laedt = $state(true);
  let zustand = $state<TurnierZustand | null>(null);
  let ereignisse = $state<LokalesEreignis[]>([]);
  let status = $state<AbgleichStatus | null>(null);
  let einst = $state<Einstellungen | null>(null);
  let hinweis = $state(app.hinweis);
  app.hinweis = null;

  let zugangFehler = $state('');
  let kopiert = $state<'' | 'link' | 'anmeldung' | 'code'>('');
  let qrOffen = $state(false);
  let jetzt = $state(Date.now());
  let offen = $state<{ k: string; s: string } | null>(null);

  /**
   * Rechte des Kontos für dieses Turnier (Eigentümer oder Administrator → „leitung“). Der Server
   * prüft das beim Öffnen; nach „Abmelden“ fällt es sofort weg, weil das Konto-Token nie am
   * Turnier gespeichert wird.
   */
  let bestaetigteKontoRechte = $state<Rolle | null>(null);
  let kontoIdentitaet = $state<string | null>(null);
  let rechteFuer = $state('');
  let zerstoert = false;
  const kontoRechte = $derived(app.sitzung?.token === rechteFuer ? bestaetigteKontoRechte : null);
  const kontoToken = $derived(kontoRechte && app.sitzung ? app.sitzung.token : null);
  /** Turnierinfo vom Server holen; mit Konto-Token auch die Rechte dieses Kontos */
  async function infoLaden() {
    const s = app.sitzung;
    const kennung = eintrag?.token ?? null;
    let ersteAbfrage = true;
    try {
      // Mit Kennung: prüfen, ob sie noch gilt (gesperrt/neu ausgegeben → Gerät wird Zuschauer)
      const a = await api.turnier(id, kennung ?? s?.token ?? null);
      ersteAbfrage = false;
      if (kennung !== (eintrag?.token ?? null) || zerstoert || wechsel || s !== app.sitzung) return;
      // Name und Datum kennt bei Online-Turnieren der Server (ohne Ereignis turnier.angelegt)
      if (eintrag && (a.turnier.name !== eintrag.name || a.turnier.datum !== eintrag.datum)) {
        turnierMerken({ ...eintrag, name: a.turnier.name, datum: a.turnier.datum });
        eintrag = gemerktesTurnier(id) ?? eintrag;
        if (zustand) zustand = mitKopf(ereignisse);
      }
      sperre = a.turnier.zentrale || a.turnier.abgegeben ? { zentrale: a.turnier.zentrale ?? null, abgegeben: !!a.turnier.abgegeben } : null;
      schiriHelfer = a.turnier.schiriHelfer ?? [];
      // Pool, Klassen und Kasse-Vorgaben gehören der Sparte des Turniers (ab 0.17)
      setzeAktiveSparte(a.turnier.sparte);
      if (kennung) {
        if (a.turnier.rechte === null || a.turnier.rechte === undefined) {
          turnierAbmelden(id);
          eintrag = gemerktesTurnier(id) ?? null;
          zugangFehler = T.zugang.kennungUngueltig;
        } else {
          const aktuell = a.turnier.identitaet
            ? { bezug: a.turnier.identitaet, tokenHash: sitzungsbindung(kennung)! }
            : null;
          if (eintrag && (eintrag.kennungIdentitaet?.bezug !== aktuell?.bezug || eintrag.kennungIdentitaet?.tokenHash !== aktuell?.tokenHash)) {
            turnierMerken({ ...eintrag, kennungIdentitaet: aktuell });
            eintrag = gemerktesTurnier(id) ?? null;
          }
        }
        if (a.turnier.rechte === 'helfer' && a.turnier.aufgaben && eintrag && JSON.stringify(a.turnier.aufgaben) !== JSON.stringify(eintrag.aufgaben)) {
          // Aufgaben hat die Leitung geändert: gelten sofort
          turnierMerken({ ...eintrag, aufgaben: a.turnier.aufgaben });
          eintrag = gemerktesTurnier(id) ?? null;
          const identitaet = a.turnier.identitaet;
          if (identitaet) await new SitzungsSpeicher(speicher, identitaetsbindung(identitaet)).bestaetigteVerwerfen(id);
        }
        if (s) {
          const k = await api.turnier(id, s.token);
          if (zerstoert || wechsel || s !== app.sitzung) return;
          bestaetigteKontoRechte = k.turnier.rechte ?? null;
          kontoIdentitaet = k.turnier.identitaet ?? null;
          schiriHelfer = k.turnier.schiriHelfer ?? schiriHelfer;
        } else {
          bestaetigteKontoRechte = null;
          kontoIdentitaet = null;
        }
      } else {
        bestaetigteKontoRechte = s ? (a.turnier.rechte ?? null) : null;
        kontoIdentitaet = s ? (a.turnier.identitaet ?? null) : null;
      }
      rechteFuer = s?.token ?? '';
      // Für den Offline-Betrieb merken (nur Anzeige – der Server prüft jeden Eintrag beim Nachtragen)
      const g = gemerktesTurnier(id);
      if (g && s && (g.kontoRolle !== bestaetigteKontoRechte || g.kontoId !== s.konto.id || g.kontoIdentitaet !== kontoIdentitaet)) {
        turnierMerken({ ...g, kontoRolle: bestaetigteKontoRechte, kontoId: s.konto.id, kontoIdentitaet });
      }
    } catch (x) {
      if (zerstoert || wechsel || s !== app.sitzung) return;
      if (kennung && kennung !== (gemerktesTurnier(id)?.token ?? null)) return;
      if (ersteAbfrage && kennung && x instanceof ApiFehler && x.code === 'nicht_angemeldet') {
        turnierAbmelden(id);
        eintrag = gemerktesTurnier(id) ?? null;
        zugangFehler = T.zugang.kennungUngueltig;
      }
      // Kein Netz: zuletzt bestätigte Rechte dieses Kontos weiter nutzen (Einträge warten auf das Netz)
      const g = gemerktesTurnier(id);
      bestaetigteKontoRechte = x instanceof ApiFehler && x.istNetzwerk && s && g?.kontoId === s.konto.id ? (g.kontoRolle ?? null) : null;
      kontoIdentitaet = bestaetigteKontoRechte ? (g?.kontoIdentitaet ?? null) : null;
      rechteFuer = s?.token ?? '';
    }
  }
  $effect(() => {
    const s = app.sitzung;
    if (lokal || laedt) return;
    if (!s) {
      bestaetigteKontoRechte = null;
      kontoIdentitaet = null;
      rechteFuer = '';
      return;
    }
    if (s.token !== rechteFuer) void infoLaden();
  });

  const rolle = $derived<Rolle>(lokal ? 'leitung' : eintrag?.token ? eintrag.rolle : (kontoRechte ?? 'zuschauer'));
  const leitung = $derived(lokal || rolle === 'leitung' || rolle === 'admin' || rolle === 'veranstalter');
  const ich = $derived(rolle === 'spieler' ? (eintrag?.spieler ?? null) : null);
  /** Aufgaben dieser Anmeldung: Leitung alle, Helfer laut Kennung, Spieler mit Helfer-Recht Ergebnisse + Aufruf */
  const aufgaben = $derived<readonly Aufgabe[]>(
    leitung ? ALLE_AUFGABEN : rolle === 'helfer' ? (eintrag?.aufgaben ?? HELFER_STANDARD) : rolle === 'spieler' && eintrag?.helfer ? HELFER_STANDARD : [],
  );
  const darfAufgabe = (a: Aufgabe) => hatAufgabe(aufgaben, a);
  /** Fremde Ergebnisse eintragen (amtlich) */
  const helferRecht = $derived(!leitung && (darfAufgabe('ergebnisse') || darfAufgabe('oberschiri')));
  /** Posteingang je Kennung und Rundmail (ab Server 0.18) */
  const nachrichtenMoeglich = $derived(!lokal && app.server.art === 'bereit' && !!app.server.info.nachrichten);
  let postfachHinweis = $state<string | null>(null);
  let postfach: { neuLaden: () => Promise<void> } | undefined = $state();
  const anmeldungMoeglich = $derived(!lokal && app.server.art === 'bereit' && !!app.server.info.anmeldung && !app.server.info.zentrale);
  let onlineFreigaben = $state<AnmeldungEinstellungen | null>(null);
  let freigabeLaden = $state(false);
  let freigabeFehler = $state('');
  let freigabeSpeichern = $state(false);
  $effect(() => {
    const token = schreibToken;
    if (!token || !leitung || !anmeldungMoeglich || (aktiv !== 'konkurrenzen' && aktiv !== 'zugaenge')) return;
    let aktuell = true;
    freigabeLaden = true;
    freigabeFehler = '';
    api.anmeldungen(token, id).then(a => {
      if (aktuell) onlineFreigaben = a.einstellungen;
    }).catch(x => {
      if (aktuell) freigabeFehler = fehlerText(x, T.app.fehlerAllgemein);
    }).finally(() => {
      if (aktuell) freigabeLaden = false;
    });
    return () => { aktuell = false; };
  });

  /**
   * Ab 09.12.2026: Ändert die Leitung eine Konkurrenz (Höchstzahl, Name, Startgeld, Beginn, Zulassung, Meldungen), zieht
   * die App die Online-Anmeldung sofort nach – vorher erst beim Öffnen von „Online-Anmeldungen“. Der Server lässt dabei
   * die Warteliste nachrücken, wenn die Höchstzahl steigt.
   */
  const anmeldeSignatur = $derived(zustand && leitung && anmeldungMoeglich ? JSON.stringify(anmeldeKonkurrenzen(zustand, zustand.konkurrenzReihe).map((k) => [k, zustand!.konkurrenzen[k.id]!.meldungen.length])) : '');
  let letzteSignatur = '';
  let abgleichTakt: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const sig = anmeldeSignatur, token = schreibToken, z = zustand;
    if (!sig || !token || !z || laedt) return;
    if (!letzteSignatur) { letzteSignatur = sig; return; }
    if (sig === letzteSignatur) return;
    letzteSignatur = sig;
    clearTimeout(abgleichTakt);
    abgleichTakt = setTimeout(() => {
      void anmeldungAbgleichen(z, token, id).then((a) => { if (onlineFreigaben) onlineFreigaben = a.einstellungen; }).catch(() => undefined);
    }, 800);
  });

  /** Ab 09.12.2026: Infomail-Vorschläge der Konkurrenz-Bereiche brauchen das Leitungs-Token (nur online, mit Mailversand) */
  $effect(() => {
    infomailAnmelden(id, leitung && anmeldungMoeglich && app.server.art === 'bereit' && app.server.info.mail && schreibToken ? schreibToken : null);
  });

  async function konkurrenzFreigeben(kid: string, offen: boolean) {
    if (!zustand || !schreibToken || freigabeSpeichern) return false;
    const [konkurrenz] = anmeldeKonkurrenzen(zustand, [kid]);
    if (!konkurrenz) return false;
    freigabeSpeichern = true;
    freigabeFehler = '';
    try {
      onlineFreigaben = (await api.anmeldungFreigabe(schreibToken, id, konkurrenz, offen)).einstellungen;
      return true;
    } catch (x) {
      freigabeFehler = fehlerText(x, T.app.fehlerAllgemein);
      return false;
    } finally {
      freigabeSpeichern = false;
    }
  }

  function berlinHeute(): string {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  }
  /** Token, mit dem dieses Gerät sendet: Kennung vor Konto */
  const schreibToken = $derived(eintrag?.token ?? kontoToken);
  function identitaetFuer(token: string): string | null {
    const kennung = eintrag?.kennungIdentitaet;
    if (token === eintrag?.token && kennung?.tokenHash === sitzungsbindung(token)) return kennung.bezug;
    return token === kontoToken ? kontoIdentitaet : null;
  }
  const darfSchreiben = $derived(lokal || !!schreibToken);
  const name = $derived(zustand?.name || eintrag?.name || '');
  const link = $derived(`${appBasis()}#/t/${id}`);
  const anmeldelink = $derived(`${appBasis()}#/meldung/${id}`);
  const teilenNativ = typeof navigator !== 'undefined' && (!!navigator.share || !!nativ());
  const verdeckt = $derived(!!zustand && etwasVerdeckt(zustand));
  /** Ab 0.25: ohne „Startgeld kassieren“ heißt der Bereich nur „Check-in“ */
  const reiterText = (r: keyof typeof T.reiter): string => (r === 'kasse' && zustand && (!darfAufgabe('startgeld') || !startgeldKassiert(zustand)) ? T.reiter.checkin : T.reiter[r]);
  /** Online: Turnier liegt auf einer Zentrale. Zentrale: Turnier wurde zurückgegeben. */
  let sperre = $state<{ zentrale: string | null; abgegeben: boolean } | null>(null);
  let schiriHelfer = $state<string[]>([]);
  const erinnerung = $derived(
    lokal && zustand !== null && eintrag !== null && erinnerungFaellig(lokaleSicherung(id), zustand.anzahlEreignisse, ereignisse[0]?.zeit ?? eintrag.zuletzt, jetzt),
  );

  type Reiter = 'meine' | 'spiele' | 'leitstand' | 'tische' | 'tabellen' | 'teilnehmer' | 'kasse' | 'konkurrenzen' | 'zugaenge' | 'nachrichten' | 'stationen' | 'drucken' | 'pool' | 'einstellungen';
  const spielfeldStation = $derived(!lokal && (leitung || (rolle === 'helfer' && (darfAufgabe('ergebnisse') || darfAufgabe('oberschiri')))));
  const pausenStation = $derived(!lokal && leitung);
  /** „Tische“ erscheint, sobald eine Konkurrenz läuft */
  const mitTischen = $derived(!!zustand && Object.values(zustand.konkurrenzen).some((k) => k.gestartet.gruppen || k.gestartet.ko));
  /** Leitstand (ab 0.19) für Leitung und Helfer mit „Spielaufruf“, sobald eine Konkurrenz läuft */
  const mitLeitstand = $derived((mitTischen && (leitung || darfAufgabe('tischaufruf'))) || (rolle === 'helfer' && darfAufgabe('pause')));
  /**
   * Ab 08.12.2026: Wer den Leitstand hat und Spiele aufrufen darf, findet dort alle Funktionen von „Tische“ – der Bereich
   * steht dann nicht mehr im Menü. Über die Adresse …/tische bleibt er erreichbar (Rückfallebene).
   */
  const tischeVerdeckt = $derived(mitLeitstand && (leitung || darfAufgabe('tischaufruf')));
  const mitTischenImMenue = $derived(mitTischen && !tischeVerdeckt);
  /**
   * Ab 09.12.2026: „Check-in“/„Kasse & Check-in“ steht für die Leitung erst im Turnierbetrieb im Menü (ganz unten im
   * Abschnitt): ab dem Turniertag, sobald eine Konkurrenz läuft oder schon jemand eingecheckt ist. Ohne Datum immer.
   * Über die Adresse …/kasse bleibt der Bereich erreichbar.
   */
  const imBetrieb = $derived(!!zustand && (mitTischen || !zustand.datum || berlinHeute() >= zustand.datum || Object.values(zustand.checkin).some(Boolean)));
  /** Ab 09.12.2026: Bereich „Nachrichten“ (Postfach) für alle mit Kennung oder Konto, wenn der Server Nachrichten kann */
  const mitNachrichten = $derived(nachrichtenMoeglich && !!schreibToken);
  const reiterListe = $derived<Reiter[]>(
    leitung
      ? [
          ...(mitLeitstand ? ['leitstand' as const] : []),
          // ab 0.21: „Tabellen“ direkt unter dem Leitstand, erst wenn das Turnier läuft
          ...(mitTischen ? ['tabellen' as const] : []),
          'spiele',
          ...(mitTischenImMenue ? ['tische' as const] : []),
          ...(spielfeldStation || pausenStation ? ['stationen' as const] : []),
          ...(imBetrieb ? ['kasse' as const] : []),
          'teilnehmer',
          'konkurrenzen',
          'zugaenge',
          ...(mitNachrichten ? ['nachrichten' as const] : []),
          'drucken',
          'pool',
          'einstellungen',
        ]
      : rolle === 'spieler'
        ? ['meine', ...(mitLeitstand ? ['leitstand' as const] : []), ...(mitTischen ? ['tabellen' as const] : []), 'spiele', ...(mitTischenImMenue ? ['tische' as const] : []), ...(mitNachrichten ? ['nachrichten' as const] : []), ...(eintrag?.helfer ? ['drucken' as const] : [])]
        : rolle === 'helfer'
          ? [...(mitLeitstand ? ['leitstand' as const] : []), ...(mitTischen ? ['tabellen' as const] : []), 'spiele', ...(mitTischenImMenue ? ['tische' as const] : []), ...(spielfeldStation ? ['stationen' as const] : []), ...((darfAufgabe('startgeld') || darfAufgabe('checkin')) ? ['kasse' as const] : []), ...(mitNachrichten ? ['nachrichten' as const] : []), 'drucken']
          : ['tabellen', 'spiele', ...(mitTischenImMenue ? ['tische' as const] : [])],
  );
  /** Reiterleiste am Handy: aktiven Reiter in die Mitte rollen (Schatten an den Rändern zeigen „hier geht es weiter“) */
  let mehrOffen = $state(false);
  const hauptReiter = new Set(['meine', 'leitstand', 'spiele', 'tische', 'tabellen']);
  function navGruppe(r: Reiter): string {
    return hauptReiter.has(r) || r === 'stationen' || r === 'kasse' ? 'Turnierbetrieb' : ['teilnehmer', 'konkurrenzen'].includes(r) ? 'Organisation' : 'Verwaltung';
  }
  let reiterNav = $state<HTMLElement | null>(null);
  $effect(() => {
    void aktiv;
    void reiterListe.length;
    const n = reiterNav;
    if (!n) return;
    void tick().then(() => {
      const a = n.querySelector<HTMLElement>('a.aktiv');
      if (a && window.innerWidth > 600 && n.scrollWidth > n.clientWidth) n.scrollTo({ left: a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2 });
    });
  });
  /** Reiter „Spielerpool“: wer aus dem Pool spielt schon mit */
  const poolImTurnier = $derived(new Set(zustand ? zustand.spielerReihe.map((x) => zustand!.spieler[x]!.pool).filter((x): x is string => !!x) : []));
  const aufrufIch = $derived(zustand && ich ? meinAufruf(zustand, ich) : null);
  function gegnerVon(sp: Spiel): string {
    const k = zustand!.konkurrenzen[sp.konkurrenz]!;
    const p = k.paare;
    const meins = (t: string | null) => !!t && (t === ich || !!p[t]?.spieler.includes(ich!));
    return tnName(zustand!, meins(sp.a) ? sp.b : sp.a);
  }
  /** Breiter Bildschirm (PC, Laptop, Tablet quer): dort ist der Leitstand der Einstieg für die Leitung */
  const breit = typeof matchMedia === 'function' && matchMedia('(min-width: 1100px)').matches;
  const standardReiter = $derived<Reiter>(
    leitung
      ? !zustand?.spielerReihe.length
        ? 'teilnehmer'
        : !zustand.konkurrenzReihe.length
          ? 'konkurrenzen'
          : breit && mitLeitstand
            ? 'leitstand'
            : 'spiele'
      : rolle === 'spieler'
        ? 'meine'
        : rolle === 'helfer'
          ? aufgaben.length > 0 && aufgaben.every(a => a === 'startgeld' || a === 'checkin' || a === 'kasse')
            ? 'kasse'
            : aufgaben.length === 1 && (darfAufgabe('tischaufruf') || darfAufgabe('pause')) && mitLeitstand
              ? 'leitstand'
              : 'spiele'
          : 'tabellen',
  );
  /** QR-Code vom Spielzettel: #/t/<id>/spiel/<konkurrenz>/<spiel> öffnet das Spiel zum Eintragen */
  const spielLink = $derived(reiter === 'spiel' && weitere.length === 2 ? { k: weitere[0]!, s: weitere[1]! } : null);
  /** Frühere Adressen …/anmeldung (bis 0.12) und …/spieler (bis 0.13): heute Reiter „Teilnehmer“ */
  const reiterNeu = $derived(reiter === 'anmeldung' || reiter === 'spieler' ? 'teilnehmer' : reiter);
  const aktiv = $derived<Reiter>(spielLink ? (rolle === 'spieler' ? 'meine' : 'spiele') : reiterNeu && (reiterListe.includes(reiterNeu as Reiter) || (reiterNeu === 'tische' && mitTischen) || (reiterNeu === 'kasse' && leitung)) ? (reiterNeu as Reiter) : standardReiter);
  /** Seitenleiste am PC (ab 0.20): eingeklappt nur Symbole; ohne eigene Wahl im Leitstand eingeklappt */
  let leiste = $state<LeisteWahl>(leisteLesen());
  const leisteSchmal = $derived(leiste === 'schmal' || (leiste === 'auto' && aktiv === 'leitstand'));
  function leisteUmschalten() {
    leiste = leisteSchmal ? 'breit' : 'schmal';
    leisteSchreiben(leiste);
  }
  $effect(() => {
    const l = spielLink;
    if (!l || laedt || wechsel || !zustand?.konkurrenzen[l.k]?.spiele[l.s]) return;
    offen = { k: l.k, s: l.s };
    // Erst nach dem Öffnen auf den Reiter wechseln, auch wenn das Spiel erst beim Abgleich kommt.
    ersetze(`t/${id}/${rolle === 'spieler' ? 'meine' : 'spiele'}`);
  });

  /** Online-Turniere ohne „turnier.angelegt“: Server-Kopf vor der Berechnung berücksichtigen. */
  function mitKopf(liste: Parameters<typeof berechnen>[0]): TurnierZustand {
    return berechnen(liste, { name: eintrag?.name, datum: eintrag?.datum });
  }
  async function aktualisieren() {
    if (!sitzung || wechsel) return;
    const liste = await sitzung.ereignisse();
    if (wechsel) return;
    ereignisse = liste;
    zustand = mitKopf(ereignisse);
    status = sitzung.status ? { ...sitzung.status } : null;
  }

  async function einstellungenLaden() {
    const token = schreibToken;
    if (lokal || !token || !leitung) return;
    try {
      einst = await api.einstellungen(token, id);
    } catch (x) {
      if (x instanceof ApiFehler && !x.istNetzwerk) einst = null;
    }
  }

  function beiSichtbarkeit() {
    if (identitaetGewechselt()) return;
    if (document.visibilityState === 'visible') void sitzung?.abgleich?.anstossen();
  }
  function identitaetGewechselt() {
    if (!lokal && !laedt && ((gemerktesTurnier(id)?.token ?? null) !== (eintrag?.token ?? null) ||
        (kontoSitzung()?.token ?? null) !== (app.sitzung?.token ?? null))) {
      wechsel = true;
      sitzung?.stop();
      offen = null;
      zustand = null;
      ereignisse = [];
      fehler = 'Die Anmeldung wurde in einem anderen Fenster geändert. Bitte lade diese Ansicht neu.';
    }
    return wechsel;
  }
  function beiOnline() {
    if (identitaetGewechselt()) return;
    void sitzung?.abgleich?.anstossen();
  }
  const uhr = setInterval(() => (jetzt = Date.now()), 60_000);

  function autor() {
    const g = eintrag;
    if (lokal) return { rolle: 'leitung' as Rolle, name: g?.wer || anzeigeName() || 'Leitung' };
    if (g?.token) {
      return {
        rolle: g.rolle,
        name: g.wer || anzeigeName() || 'Leitung',
        ...(g.spieler ? { spieler: g.spieler } : {}),
        ...(g.helfer ? { helfer: true } : {}),
        ...(g.rolle === 'helfer' ? { aufgaben: [...(g.aufgaben ?? HELFER_STANDARD)] } : {}),
      };
    }
    return { rolle: (kontoRechte ?? 'zuschauer') as Rolle, name: app.sitzung?.konto.name || anzeigeName() || 'Leitung' };
  }

  async function mitCodeAnmelden(c: string) {
    zugangFehler = '';
    try {
      const a = await api.turnierZugang(id, c);
      turnierMerken({ ...eintrag!, rolle: a.rolle, token: a.token, spieler: a.spieler ?? null, helfer: a.helfer ?? false, aufgaben: a.aufgaben ?? null, wer: a.name ?? null,
        kennungIdentitaet: a.identitaet ? { bezug: a.identitaet, tokenHash: sitzungsbindung(a.token)! } : null });
      // Helferrechte können seit dem letzten Login eingeschränkt worden sein.
      if (a.rolle === 'helfer' && a.identitaet) {
        await new SitzungsSpeicher(speicher, identitaetsbindung(a.identitaet)).bestaetigteVerwerfen(id);
      }
      eintrag = gemerktesTurnier(id) ?? null;
      ereignisse = [];
      zustand = null;
      await aktualisieren();
      const n = a.name ?? '';
      hinweis = a.rolle === 'spieler' && !a.helfer ? T.zugang.willkommen(n) : a.rolle === 'leitung' ? T.zugang.willkommenLeitung(n) : T.zugang.willkommenHelfer(n);
      void sitzung?.abgleich?.anstossen();
      void einstellungenLaden();
      ersetze(`t/${id}/${standardReiter}`);
    } catch (x) {
      zugangFehler = fehlerText(x, T.app.fehlerAllgemein);
      throw x;
    }
  }

  async function eigeneKennungAendern(alt: string, neu: string) {
    if (lokal || !eintrag?.token) throw new Error(T.zugang.aendernFehler);
    const a = await api.codeAendern(eintrag.token, id, alt, neu);
    turnierMerken({ ...eintrag, rolle: a.rolle, token: a.token, spieler: a.spieler ?? null, helfer: a.helfer ?? false, aufgaben: a.aufgaben ?? null, wer: a.name ?? null,
      kennungIdentitaet: a.identitaet ? { bezug: a.identitaet, tokenHash: sitzungsbindung(a.token)! } : null });
    eintrag = gemerktesTurnier(id) ?? null;
    ereignisse = [];
    zustand = null;
    await aktualisieren();
    void sitzung?.abgleich?.anstossen();
  }

  /** Persönlicher Link …/#/c/<turnier>/<kennung>: gleich anmelden */
  let verwendet = '';
  async function codeVerwenden(c: string) {
    if (verwendet === c) return;
    verwendet = c;
    try {
      await mitCodeAnmelden(c);
    } catch {
      zugangFehler = T.zugang.linkFehler;
      ersetze(`t/${id}/${standardReiter}`);
    }
  }
  $effect(() => {
    const c = code;
    if (c && !laedt && !lokal && sitzung) void untrack(() => codeVerwenden(c));
  });

  function codeAbmelden() {
    if (!confirm(T.zugang.abmeldenFrage)) return;
    if (identitaetGewechselt()) return;
    const alt = eintrag?.token;
    if (alt) void api.logout(alt).catch(() => undefined); // Sitzung auch auf dem Server beenden
    turnierAbmelden(id);
    eintrag = gemerktesTurnier(id) ?? null;
    ereignisse = [];
    zustand = null;
    void aktualisieren();
    void sitzung?.abgleich?.anstossen();
    ersetze(`t/${id}/${standardReiter}`);
  }

  onMount(async () => {
    try {
      let g = gemerktesTurnier(id) ?? null;
      if (lokal) {
        if (!g) throw new Error(T.turnier.nichtGefunden);
      } else {
        const s = await serverPruefen();
        if (s.art !== 'bereit') throw new Error(T.start.keinServer);
        if (!g) {
          const info = (await api.turnier(id)).turnier;
          turnierMerken({ id, name: info.name, datum: info.datum, modus: 'online', rolle: 'zuschauer', token: null });
          g = gemerktesTurnier(id)!;
        } else {
          turnierMerken({ ...g });
        }
      }
      eintrag = g;
      sitzung = new TurnierSitzung({
        speicher,
        turnier: id,
        modus: lokal ? 'lokal' : 'online',
        geraet: geraetId(),
        autor,
        api,
        token: () => wechsel || zerstoert ? null : schreibToken,
        sichtVersion: () => {
          const g = gemerktesTurnier(id);
          return JSON.stringify([g?.token ?? null, g?.aufgaben ?? null, g?.helfer ?? false, kontoSitzung()?.token ?? null]);
        },
        bindungFuer: (token) => {
          const identitaet = identitaetFuer(token);
          return identitaet ? identitaetsbindung(identitaet) : null;
        },
        alterLesestandErlaubt: (token) => token === kontoToken || (token === eintrag?.token && eintrag.rolle === 'leitung'),
        altbestandPasst: (e, token) => {
          const autor = e.autor;
          return !!autor?.spieler && autor.rolle === 'spieler' &&
            identitaetFuer(token)?.startsWith(`kennung:spieler:${autor.spieler}:`) === true;
        },
        beiAenderung: () => void aktualisieren(),
        // Kennung gesperrt/neu ausgegeben oder Konto ohne Rechte: sofort Zuschauer, Bestand bleibt vollständig
        beiRechteVerlust: () => {
          if (gemerktesTurnier(id)?.token) {
            turnierAbmelden(id);
            eintrag = gemerktesTurnier(id) ?? null;
            zugangFehler = T.zugang.kennungUngueltig;
          } else {
            const g = gemerktesTurnier(id);
            if (g && g.kontoId === app.sitzung?.konto.id) {
              turnierMerken({ ...g, kontoRolle: null, kontoIdentitaet: null });
            }
            kontoIdentitaet = null;
            bestaetigteKontoRechte = null;
          }
        },
      });
      if (!lokal) await infoLaden(); // Der Speicherbereich hängt von den bestätigten Kontorechten ab.
      await aktualisieren();
      sitzung.start();
      if (code && !lokal) await codeVerwenden(code);
      // Reiter festhalten, damit die Seite beim Eintragen nicht springt
      if (!code && !reiter) ersetze(`t/${id}/${standardReiter}`);
      void einstellungenLaden();
      document.addEventListener('visibilitychange', beiSichtbarkeit);
      addEventListener('online', beiOnline);
      addEventListener('storage', identitaetGewechselt);
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laedt = false;
    }
  });

  onDestroy(() => {
    zerstoert = true;
    sitzung?.stop();
    clearInterval(uhr);
    clearTimeout(uebersichtTimer);
    clearTimeout(aktionTimer);
    document.removeEventListener('visibilitychange', beiSichtbarkeit);
    removeEventListener('online', beiOnline);
    removeEventListener('storage', identitaetGewechselt);
  });

  /**
   * Eintragen. Jede Änderung der Leitung ist eine „letzte Aktion“, die der Hinweis unten zum
   * Rückgängigmachen anbietet; mehrere Einträge einer Aktion (siehe alsEineAktion, z. B. „Alle melden“)
   * zusammen. `still`: automatische Einträge (Tische belegen) – ohne Hinweis.
   */
  let aktion = $state<{ ids: string[]; text: string; gruppe: string | null } | null>(null);
  let aktionTimer: ReturnType<typeof setTimeout> | undefined;
  const fristAnzeige = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' });
  function neueZeit(zeit: string | null): string {
    const datum = zeit ? new Date(zeit) : null;
    return datum && Number.isFinite(datum.getTime()) ? fristAnzeige.format(datum) : 'unbekannt';
  }
  function spaeteBallpunkte(wert: unknown): string {
    if (!Array.isArray(wert)) return '';
    return wert.map((zahl) => Number.isSafeInteger(zahl) ? String(zahl) : '?').join(':');
  }
  async function eintragen(art: string, daten: Record<string, unknown>, opt: { still?: boolean; id?: string } = {}) {
    if (identitaetGewechselt()) throw new Error(fehler);
    if (!sitzung) throw new Error(T.app.fehlerAllgemein);
    if (fristgebundeneAktion(art) && nachTurnierende(zustand?.enddatum ?? null, new Date().toISOString())) {
      hinweis = 'Das Turnier ist beendet. Für neue Spiele bitte das Enddatum verlängern.';
      throw new Error(hinweis);
    }
    const e = await sitzung.eintragen(art, daten, opt.id);
    if (leitung && !opt.still && rueckgaengigBar(e)) {
      const gruppe = aktuelleAktion();
      const text = T.verlauf.arten[art] ?? T.protokollArten[art] ?? art;
      hinweis = null; // alter Hinweis („Rückgängig gemacht.“) passt nicht mehr
      if (aktion && gruppe && aktion.gruppe === gruppe) aktion = { ids: [...aktion.ids, e.id], text: T.verlauf.mehrere(aktion.ids.length + 1), gruppe };
      else aktion = { ids: [e.id], text: T.verlauf.gespeichert(text), gruppe };
      verlaufFehler = '';
      clearTimeout(aktionTimer);
      aktionTimer = setTimeout(() => (aktion = null), 12_000);
    }
    return e;
  }

  /**
   * Freie Tische automatisch belegen (ab 0.19 unabhängig vom Reiter): läuft auf diesem Gerät für Leitung und Helfer mit
   * „Spielaufruf“, wenn es in den Tisch-Einstellungen bzw. im Leitstand eingeschaltet ist.
   */
  let automatikTakt = $state(0);
  const automatikUhr = setInterval(() => automatikTakt++, 15_000);
  $effect(() => {
    const z = zustand;
    void automatikTakt;
    void anstossZaehler(id);
    if (!z || laedt || wechsel || !mitTischen || !(leitung || darfAufgabe('tischaufruf')) || sperre?.zentrale || sperre?.abgegeben || !geraetVon(id).automatisch) return;
    const meinSpieler = ich;
    untrack(() => automatik(id).schritt(z, meinSpieler, eintragen));
  });
  onDestroy(() => clearInterval(automatikUhr));

  /** Ab 08.12.2026: Rückfragen der Beleg-Automatik (Aufruf mit nicht eingecheckten Spielern) */
  const rueckfragen = $derived(zustand ? rueckfragenVon(id) : []);
  function rueckfrageText(r: { konkurrenz: string; spiel: string; tisch: number }): string {
    const s = zustand?.konkurrenzen[r.konkurrenz]?.spiele[r.spiel];
    if (!zustand || !s) return '';
    return T.automatik.rueckfrage(spielNummer(s), `${spName(zustand, s.a)} – ${spName(zustand, s.b)}`, r.tisch);
  }
  function rueckfrageAufrufen(schluessel: string) {
    if (!zustand) return;
    if (!automatik(id).bestaetigen(zustand, schluessel, eintragen)) hinweis = T.automatik.rueckfrageVerfallen;
  }

  /** Einträge zurücknehmen (zurueck = true) oder wiederherstellen – vorher prüfen, ob es gefahrlos geht */
  async function rueckgaengig(ids: string[], zurueck = true) {
    const p = rueckgaengigPruefen(ereignisse, ids, zurueck, autor());
    if (!p.ok) {
      verlaufFehler = T.verlauf.nichtMoeglich(p.grund);
      return false;
    }
    verlaufFehler = '';
    // als einfache Liste speichern (Zustands-Proxys lassen sich nicht in IndexedDB ablegen); große
    // Aktionen in Paketen, damit jeder Eintrag klein bleibt (Server nehmen höchstens 16 KB je Eintrag)
    const liste = [...ids];
    for (let i = 0; i < liste.length; i += MAX_JE_RUECKNAHME) await sitzung!.eintragen(ART.eintragZurueck, { ereignisse: liste.slice(i, i + MAX_JE_RUECKNAHME), zurueck });
    hinweis = zurueck ? T.verlauf.erledigt : T.verlauf.wieder;
    if (aktion && aktion.ids.some((x) => ids.includes(x))) aktion = null;
    return true;
  }
  let verlaufFehler = $state('');
  async function aktionZuruecknehmen() {
    if (!aktion) return;
    const ids = aktion.ids;
    if (await rueckgaengig(ids)) {
      aktion = null;
      clearTimeout(aktionTimer);
    }
  }
  const zurueckgenommen = $derived(new Set(zustand?.zurueckgenommen ?? []));

  // Sobald das Konto Rechte hat: Einstellungen laden und ausstehende Einträge senden
  $effect(() => {
    if (kontoRechte && !laedt) {
      void einstellungenLaden();
      void sitzung?.abgleich?.anstossen();
    }
  });

  /* Lesbaren Stand für die Sicherungsmail hochladen (nur Leitung, online, höchstens alle 20 s) */
  let uebersichtTimer: ReturnType<typeof setTimeout> | undefined;
  let letzteUebersicht = '';
  $effect(() => {
    const z = zustand;
    const token = schreibToken;
    if (!z || lokal || !leitung || !token || app.server.art !== 'bereit' || !app.server.info.codes) return;
    void z.anzahlEreignisse;
    clearTimeout(uebersichtTimer);
    uebersichtTimer = setTimeout(() => {
      const text = uebersichtText(z);
      if (text === letzteUebersicht) return;
      api.uebersicht(token, id, text).then(() => (letzteUebersicht = text)).catch(() => undefined);
    }, 20_000);
  });

  /* ---------- Hinweis auf neue Online-Anmeldungen (nur Leitung, online, abschaltbar je Gerät) ---------- */
  let anmeldungNeu = $state(0);
  /** Ab 0.22: noch nicht mit LivePZ/Q-TTR abgeglichene Teilnehmende (Zähler am Karteireiter) */
  const abgleichOffen = $derived(
    !zustand || zustand.wertung.quelle === 'eigen' ? 0 : zustand.spielerReihe.filter((sid) => abzugleichen(zustand!.spieler[sid]!) && !geprueft(zustand!.spieler[sid]!, zustand!.wertung)).length,
  );
  let anmeldungBekannt = -1;
  async function anmeldungenPruefen() {
    const token = schreibToken;
    if (!token || !leitung || !anmeldungMoeglich || !appHinweisAn(id) || document.visibilityState !== 'visible') return;
    try {
      const a = await api.anmeldungen(token, id);
      const z = zustand;
      const neu = neueAnmeldungen(id, a.anmeldungen, (x) => !!z?.spieler[x]).length;
      // Ton/Mitteilung nur, wenn während der Sitzung neue dazukommen (nicht beim Öffnen)
      if (anmeldungBekannt >= 0 && neu > anmeldungBekannt && aktiv !== 'teilnehmer') {
        void benachrichtigen({ ...mitteilung, spieler: null, vibration: false }, name || T.app.titel, T.anm.neuHinweis(neu), `anmeldung-${id}`);
      }
      anmeldungBekannt = neu;
      if (aktiv !== 'teilnehmer') anmeldungNeu = neu;
    } catch {
      /* kein Netz – später erneut */
    }
  }
  $effect(() => {
    if (laedt || !leitung || !anmeldungMoeglich || !schreibToken) return;
    untrack(() => void anmeldungenPruefen());
    const t = setInterval(() => void anmeldungenPruefen(), 120_000);
    return () => clearInterval(t);
  });

  let fremde = $state.raw<LokalesEreignis[]>([]);
  let fremdeLaeuft = false;
  const fremdeAutoren = $derived([...new Set(fremde.map((e) =>
    e.autor ? `${T.rollen[e.autor.rolle]} · ${e.autor.name}` : T.fremdeEintraege.unbekannt
  ))]);
  async function fremdeLaden() {
    if (!sitzung || fremdeLaeuft || wechsel) return;
    fremdeLaeuft = true;
    try {
      fremde = await sitzung.fremdeAusstehende();
    } finally {
      fremdeLaeuft = false;
    }
  }
  $effect(() => {
    void schreibToken;
    if (laedt || lokal || wechsel) return;
    untrack(() => void fremdeLaden().catch(() => undefined));
    const timer = setInterval(() => void fremdeLaden().catch(() => undefined), 15_000);
    return () => clearInterval(timer);
  });
  async function fremdeSichern() {
    const aktuell = await sitzung?.fremdeAusstehende();
    if (!aktuell?.length) return;
    const eintraege = aktuell.map(({ id: eid, turnier, art, daten, zeit, geraet, autor }) =>
      ({ id: turnier === id ? eid : eid.slice(turnier.length + 1), art, daten, zeit, geraet, autor }));
    await dateiAusgeben(`TT-Turnier-${id}-ausstehend.json`, JSON.stringify({ turnier: id, eintraege }, null, 2), 'application/json', false);
  }
  async function fremdeVerwerfen() {
    if (!confirm(T.fremdeEintraege.bestaetigen)) return;
    await sitzung?.fremdeVerwerfen(fremde);
    await fremdeLaden();
  }

  /* ---------- Vom Server abgelehnte Einträge ---------- */
  const abgelehnt = $derived(ereignisse.filter((e) => e.status === 'abgelehnt'));
  async function abgelehnteVerwerfen() {
    await sitzung?.abgelehnteVerwerfen();
  }

  /* ---------- Mitteilung bei Aufruf (nur bei offener App) ---------- */
  // svelte-ignore state_referenced_locally
  let mitteilung = $state<MitteilungEinstellung>(mitteilungEinstellung(id, null));
  $effect(() => {
    // Eigene Spielerkennung: standardmäßig für sich selbst
    const eigen = ich;
    untrack(() => (mitteilung = mitteilungEinstellung(id, eigen)));
  });
  const gefolgt = $derived(mitteilung.spieler && zustand?.spieler[mitteilung.spieler] ? mitteilung.spieler : null);
  const aufrufGefolgt = $derived(zustand && gefolgt ? meinAufruf(zustand, gefolgt) : null);
  let gemeldet = new Set<string>();
  let mitteilungBereit = false;
  let aufrufHinweis = $state<{ schluessel: string; text: string } | null>(null);
  $effect(() => {
    const a = aufrufGefolgt;
    const z = zustand;
    if (!z || !gefolgt) return;
    const jetztSchluessel = new Set<string>();
    const meldungen: { schluessel: string; text: string }[] = [];
    if (a?.spielt) {
      const s = a.spielt;
      const k = `s/${s.konkurrenz}/${s.id}/${s.tisch}`;
      jetztSchluessel.add(k);
      meldungen.push({ schluessel: k, text: gefolgt === ich ? T.mitteilung.spielt(s.tisch!, gegnerVonSpieler(s, gefolgt)) : T.mitteilung.folgtSpielt(tnName(z, gefolgt), s.tisch!) });
    }
    if (a?.pfeift) {
      const s = a.pfeift;
      const k = `p/${s.konkurrenz}/${s.id}/${s.tisch}`;
      jetztSchluessel.add(k);
      meldungen.push({ schluessel: k, text: T.mitteilung.pfeift(s.tisch!) });
    }
    untrack(() => {
      const neu = meldungen.filter((m) => !gemeldet.has(m.schluessel));
      gemeldet = jetztSchluessel;
      // Beim Öffnen nichts auslösen, was schon lief – nur neue Aufrufe melden
      if (!mitteilungBereit) {
        mitteilungBereit = true;
        if (neu.length) aufrufHinweis = neu[0]!;
        return;
      }
      if (!neu.length) {
        if (aufrufHinweis && !jetztSchluessel.has(aufrufHinweis.schluessel)) aufrufHinweis = null;
        return;
      }
      aufrufHinweis = neu[0]!;
      void benachrichtigen(mitteilung, name || T.app.titel, neu.map((m) => m.text).join(' · '), neu[0]!.schluessel);
    });
  });
  function gegnerVonSpieler(sp: Spiel, wer: string): string {
    const k = zustand!.konkurrenzen[sp.konkurrenz]!;
    const meins = (t: string | null) => !!t && (t === wer || !!k.paare[t]?.spieler.includes(wer));
    return tnName(zustand!, meins(sp.a) ? sp.b : sp.a);
  }
  $effect(() => {
    const an = mitteilung.wach && !!gefolgt;
    void wachHalten(an);
    const erneuern = () => document.visibilityState === 'visible' && wachHaltenErneuern(an);
    document.addEventListener('visibilitychange', erneuern);
    return () => {
      document.removeEventListener('visibilitychange', erneuern);
      void wachHalten(false);
    };
  });

  function sichtbarMachen() {
    if (!confirm(T.einstellungen.veroeffentlichenFrage)) return;
    void eintragen(ART.turnierDaten, { veroeffentlichung: { tabellen: true, ko: true }, alleKonkurrenzen: true }).then(() => (hinweis = T.einstellungen.veroeffentlicht));
  }

  async function kopieren(was: 'link' | 'anmeldung' | 'code', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      kopiert = was;
      setTimeout(() => (kopiert = ''), 2000);
    } catch {
      prompt(T.turnier.linkKopieren, text);
    }
  }

  async function linkTeilen(url: string) {
    const n = nativ();
    if (n) {
      n.textTeilen(name, `${T.app.titel}: ${name}\n${url}`);
      return;
    }
    try {
      await navigator.share({ title: name, text: `${T.app.titel}: ${name}`, url });
    } catch {
      /* abgebrochen */
    }
  }

  async function sicherungBauen() {
    // Nur aus dem vollständigen Bestand sichern (nie aus der gefilterten Zuschauer-Sicht)
    const sicht = lokal ? null : await sitzung?.sicht();
    if (!lokal && sicht?.split('|')[0] !== 'voll') throw new Error(T.einstellungen.sicherungUnvollstaendig);
    const liste = sitzung ? await sitzung.ereignisse() : ereignisse;
    return sicherungErstellen({ id, name, datum: zustand?.datum ?? eintrag?.datum ?? null, modus: lokal ? 'lokal' : 'online' }, liste);
  }

  async function erinnerungSichern() {
    const r = await sicherungAusgeben(await sicherungBauen(), true);
    if (r !== 'abgebrochen') {
      setzeLokaleSicherung(id, { ...lokaleSicherung(id), zuletzt: new Date().toISOString(), anzahl: zustand?.anzahlEreignisse ?? 0 });
      jetzt = Date.now();
    }
  }

  function zeit(iso: string) {
    return new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function beschreibung(e: LokalesEreignis): string {
    const d = e.daten as Record<string, unknown>;
    const z = zustand;
    const k = typeof d.konkurrenz === 'string' ? z?.konkurrenzen[d.konkurrenz]?.einst.name : undefined;
    const art = T.protokollArten[e.art];
    switch (e.art) {
      case ART.testNotiz:
        return String(d.text ?? '');
      case ART.turnierAngelegt:
      case ART.turnierUmbenannt:
        return `${art}: ${String(d.name ?? '')}`;
      case ART.turnierAbgeschlossen:
        return 'Turnier abgeschlossen';
      case ART.turnierWiedereroeffnet:
        return 'Turnier wieder geöffnet';
      case ART.turnierWiederhergestellt:
        return `Aus Sicherung wiederhergestellt (${String(d.anzahl ?? 0)} Einträge)`;
      case ART.spielerAngelegt:
      case ART.spielerGeaendert:
        return `${art}: ${String(d.vorname ?? '')} ${String(d.nachname ?? '')}`;
      case ART.konkurrenzAngelegt:
        return `${art}: ${String((d.einst as Record<string, unknown>)?.name ?? '')}`;
      case ART.teilnehmerGemeldet:
      case ART.teilnehmerAbgemeldet:
        return `${z ? spName(z, String(d.id)) : ''} ${art}${k ? ` (${k})` : ''}`;
      case ART.spielerErsetzt:
        return `${art}: ${z ? `${spName(z, String(d.neu ?? ''))} für ${spName(z, String(d.alt ?? ''))}` : ''}${k ? ` (${k})` : ''}`;
      case ART.eintragZurueck: {
        const n = Array.isArray(d.ereignisse) ? d.ereignisse.length : 0;
        return d.zurueck === false ? T.verlauf.wiederText(n) : T.verlauf.zurueckText(n);
      }
      case ART.spielErgebnis: {
        const s = z && typeof d.spiel === 'string' ? z.konkurrenzen[String(d.konkurrenz)]?.spiele[d.spiel] : undefined;
        const namen = z ? `${spName(z, String(d.a ?? ''))} – ${spName(z, String(d.b ?? ''))}` : '';
        const erg = s?.eintrag?.ereignis === e.id && s.ergebnis ? ` ${spielErgebnisText(zustand!, s, s.ergebnis)}` : '';
        return `${art}: ${namen}${erg}${k ? ` (${k})` : ''}`;
      }
      default:
        return art ? `${art}${k ? ` (${k})` : ''}` : e.art;
    }
  }

  const offenesSpiel = $derived<{ k: NonNullable<TurnierZustand['konkurrenzen'][string]>; s: Spiel } | null>(
    offen && zustand?.konkurrenzen[offen.k]?.spiele[offen.s] ? { k: zustand.konkurrenzen[offen.k]!, s: zustand.konkurrenzen[offen.k]!.spiele[offen.s]! } : null,
  );
  function oeffnen(s: Spiel) {
    offen = { k: s.konkurrenz, s: s.id };
  }

  /* Ab 0.33: Turniername, Postfach und Status nur bei tatsächlich ausreichendem Platz in der App-Leiste. */
  let obenElement = $state<HTMLDivElement>();
  let nameOben = $state(false);
  const obenAktiv = $derived(nameOben && !!zustand && !!id);
  const kopfMeta = $derived(!!zustand?.abgeschlossen || (!lokal && !!eintrag?.token));
  let messRahmen = 0;
  let messVersuch = 0;
  let beobachtet: HTMLDivElement | null = null;
  let groessenBeobachter: ResizeObserver | null = null;
  let inhaltsBeobachter: MutationObserver | null = null;

  function beobachtungLoesen() {
    groessenBeobachter?.disconnect();
    inhaltsBeobachter?.disconnect();
    groessenBeobachter = null;
    inhaltsBeobachter = null;
    beobachtet = null;
  }

  function obenPasst(): boolean {
    const el = obenElement;
    const ablage = el?.closest<HTMLElement>('[data-testid="kopf-ablage"]');
    if (!el || !ablage) return false;
    const a = ablage.getBoundingClientRect();
    const konto = document.querySelector('.konto-knopf')?.getBoundingClientRect();
    if (el.scrollWidth > el.clientWidth + 1 || ablage.scrollWidth > ablage.clientWidth + 1) return false;
    const elemente = [el, ...el.querySelectorAll<HTMLElement>('h1, .status, .status > span, a, button')];
    return elemente.every((x) => {
      const r = x.getBoundingClientRect();
      return x.scrollWidth <= x.clientWidth + 1 && r.left >= a.left - 1 && r.right <= a.right + 1 &&
        r.top >= a.top - 1 && r.bottom <= a.bottom + 1 && (!konto || r.right <= konto.left + 1 || r.left >= konto.right);
    });
  }

  function messen() {
    if (!nameOben) return;
    if (!obenElement) {
      // Ohne tatsächlich gezeichnete Ablage bleibt vorsorglich der eigene Turnierkopf sichtbar.
      nameOben = false;
      return;
    }
    if (!obenPasst()) {
      // Nur in eine Richtung wechseln. Erst eine neue Breiten-/Inhaltsangabe darf erneut versuchen.
      nameOben = false;
      beobachtungLoesen();
    }
  }

  function messungPlanen() {
    cancelAnimationFrame(messRahmen);
    const versuch = ++messVersuch;
    void tick().then(() => {
      if (versuch !== messVersuch) return;
      messRahmen = requestAnimationFrame(() => {
        messRahmen = requestAnimationFrame(() => {
          if (versuch === messVersuch) messen();
        });
      });
    });
  }

  function obenBeobachten() {
    const el = obenElement;
    if (!el || beobachtet === el) return;
    beobachtungLoesen();
    beobachtet = el;
    groessenBeobachter = new ResizeObserver(messungPlanen);
    const ablage = el.closest<HTMLElement>('[data-testid="kopf-ablage"]');
    if (ablage) groessenBeobachter.observe(ablage);
    groessenBeobachter.observe(el);
    for (const x of el.querySelectorAll<HTMLElement>('h1, .status, .status > span, a, button')) groessenBeobachter.observe(x);
    inhaltsBeobachter = new MutationObserver(() => {
      // Auch bei gleichbleibender Elementgröße kann ein neuer Text die nötige Breite verändern.
      beobachtet = null;
      messungPlanen();
      void tick().then(obenBeobachten);
    });
    inhaltsBeobachter.observe(el, { subtree: true, childList: true, characterData: true });
  }

  function kopfPlatzPruefen() {
    if (typeof window === 'undefined') return;
    if (window.innerWidth < 1100 || name.length > 80 || !zustand || !id) {
      ++messVersuch;
      cancelAnimationFrame(messRahmen);
      nameOben = false;
      beobachtungLoesen();
      return;
    }
    nameOben = true;
    void tick().then(obenBeobachten);
    messungPlanen();
  }
  onMount(() => {
    kopfPlatzPruefen();
    window.addEventListener('resize', kopfPlatzPruefen);
    return () => {
      window.removeEventListener('resize', kopfPlatzPruefen);
      ++messVersuch;
      cancelAnimationFrame(messRahmen);
      beobachtungLoesen();
    };
  });
  $effect(() => {
    name;
    aktiv;
    zustand;
    status?.verbindung;
    status?.ausstehend;
    nachrichtenMoeglich;
    schreibToken;
    if (!id) return;
    untrack(kopfPlatzPruefen);
  });
</script>

{#snippet freigabe(kid: string)}
  {@const eintrag = onlineFreigaben?.konkurrenzen.find(k => k.id === kid)}
  {@const frei = !!eintrag && eintrag.freigegeben !== false}
  <label class="freigabe">
    <input type="checkbox" checked={frei} disabled={freigabeLaden || freigabeSpeichern || !onlineFreigaben}
      onchange={async (e) => {
        const feld = e.currentTarget;
        if (!(await konkurrenzFreigeben(kid, feld.checked))) feld.checked = frei;
      }}
      data-testid="freigabe-{kid}" />
    <span>Online-Anmeldung für {zustand?.konkurrenzen[kid]?.einst.name}</span>
    <Hilfe text={T.konk.freigabeHilfe} />
  </label>
{/snippet}

{#if laedt}
  <p class="leise">{T.app.laden}</p>
{:else if fehler}
  <div class="meldung fehler" role="alert">{fehler}</div>
  {#if wechsel}<button onclick={() => location.reload()}>Neu laden</button>{/if}
  <a class="knopf zweit" href={linkZu('')} onclick={(ev) => zurueck('', ev)}>{T.app.zurueck}</a>
{:else if rolle === 'zuschauer' && !lokal && zustand}
  <!-- ab 0.24: Zuschauer ohne eigene Kennung sehen nur die Live-Anzeige, solange das Turnier läuft -->
  {@const fenster = zuschauerFenster({ ...zustand, datum: zustand.datum ?? eintrag?.datum ?? null }, jetzt)}
  <section class="karte zuschauer" data-testid="zuschauer-ansicht" data-fenster={fenster}>
    <div class="titelzeile"><h1>{name}</h1><StatusAnzeige {status} {lokal} /></div>
    {#if !darfSchreiben && eintrag?.konto && !app.sitzung}
      <div class="meldung info" role="status">{T.zugang.kontoAbgemeldet} <a href={linkZu('anmelden')}>{T.kopf.anmelden}</a></div>
    {/if}
    {#if fenster === 'vor'}
      <p class="meldung info" data-testid="zuschauer-vor">{T.zuschauer.vor(zustand.datum ?? eintrag?.datum ?? null)}</p>
    {:else if fenster === 'nach'}
      <p class="meldung info" data-testid="zuschauer-nach">{T.zuschauer.nach(turnierEnde(zustand))}</p>
    {:else}
      <p>{T.zuschauer.laeuft}</p>
      <a class="knopf ok breit" href={linkZu(`live/${id}`)} data-testid="zuschauer-live">{T.zuschauer.liveOeffnen}</a>
    {/if}
  </section>
  {#if anmeldungMoeglich}<OeffentlicheAnmeldung {id} />{/if}
  <details class="karte mitmachen" open={!!zugangFehler}>
    <summary>{T.zugang.titel}</summary>
    <p class="leise kennungsrollen">Spieler nutzen ihre persönliche Kennung. Helfer übernehmen je nach Freigabe Check-in, Kasse, Spielaufruf, Ergebnisse oder Pausen. Die Turnierleitung verwaltet das Turnier.</p>
    <Mitmachen anmelden={mitCodeAnmelden} fehler={zugangFehler} />
  </details>
{:else}
{#snippet postfachUndStatus()}
  {#if nachrichtenMoeglich && schreibToken}
    {#key schreibToken}<Postfach bind:this={postfach} turnierId={id} token={schreibToken} onNeu={(n) => (postfachHinweis = T.postfach.neuHinweis(n))} />{/key}
  {/if}
  <StatusAnzeige {status} {lokal} />
{/snippet}
{#snippet turnierOben()}
  {#if id}
    <div class="turnier-oben" bind:this={obenElement} data-testid="turniername-oben">
      <h1>{name}</h1>
      {@render postfachUndStatus()}
    </div>
  {/if}
{/snippet}
{#snippet titelInhalt(imLeitstand: boolean)}
  {#if !obenAktiv}<h1>{name}</h1>{/if}
  <!-- Im Leitstand stehen Postfach und Verbindungsstand ganz oben im App-Balken neben „tt-turnier-App“ -->
  {#if !imLeitstand}{@render postfachUndStatus()}{/if}
  {#if imLeitstand}
    {#if zustand?.abgeschlossen}<span class="marke">{T.turnier.abgeschlossen}</span>{/if}
    {#if !lokal && eintrag?.token}
      <span class="leise" data-testid="angemeldet-als">{T.zugang.angemeldet(eintrag.wer ?? '', rolle === 'spieler' && eintrag.helfer ? T.zugang.spielerHelfer : T.rollen[rolle])}</span>
    {/if}
  {/if}
{/snippet}
{#snippet leitstandTitel()}{@render titelInhalt(true)}{/snippet}
{#if obenAktiv}<KopfAblegen inhalt={turnierOben} />{:else if aktiv === 'leitstand' && zustand}<KopfAblegen inhalt={postfachUndStatus} />{/if}
<div class="turnier" class:schmal={leisteSchmal} class:im-leitstand={aktiv === 'leitstand' && !!zustand} data-bereich={aktiv} data-testid="turnier-raster">
  <!-- ab 0.23: im Leitstand stehen Name, Postfach und Verbindung im dunklen Balken des Leitstands (eine Zeile weniger) -->
  {#if !(aktiv === 'leitstand' && zustand) && (!obenAktiv || kopfMeta)}
  <section class="kopf" class:nur-meta={obenAktiv}>
    {#if !obenAktiv}<div class="titelzeile">
      {@render titelInhalt(false)}
    </div>{/if}
    <div class="reihe">
      {#if zustand?.abgeschlossen}<span class="marke">{T.turnier.abgeschlossen}</span>{/if}
      {#if !lokal && eintrag?.token}
        <span class="leise" data-testid="angemeldet-als">{T.zugang.angemeldet(eintrag.wer ?? '', rolle === 'spieler' && eintrag.helfer ? T.zugang.spielerHelfer : T.rollen[rolle])}</span>
        <button class="zweit klein" onclick={codeAbmelden}>{T.zugang.abmelden}</button>
      {/if}
    </div>
  </section>
  {/if}
  <nav class="reiter" class:mehrOffen aria-label="Bereiche" bind:this={reiterNav}>
    {#if reiterListe.some((r) => !hauptReiter.has(r))}
      <button class="mehr" aria-expanded={mehrOffen} onclick={() => (mehrOffen = !mehrOffen)}>Mehr</button>
    {/if}
    {#each reiterListe as r, i (r)}
      {#if !leisteSchmal && (i === 0 || navGruppe(reiterListe[i - 1]!) !== navGruppe(r))}
        <span class="nav-gruppe nur-pc" aria-hidden="true">{navGruppe(r)}</span>
      {/if}
      <a href={linkZu(`t/${id}/${r}`)} data-bereich={r} class:nebenbereich={!hauptReiter.has(r)} class:aktiv={aktiv === r} onclick={() => (mehrOffen = false)} aria-current={aktiv === r ? 'page' : undefined} title={leisteSchmal ? reiterText(r) : undefined}
        ><span class="sym"><Symbol name={r} /></span><span class="text">{reiterText(r)}{#if r === 'teilnehmer' && leitung && anmeldungMoeglich}<small class="unter" data-testid="reiter-teilnehmer-zusatz" data-zusatz={T.reiter.teilnehmerZusatz}></small>{/if}</span>{#if r === 'teilnehmer' && anmeldungNeu > 0}<span class="zaehler" data-testid="reiter-neu" aria-label={T.anm.neuHinweis(anmeldungNeu)}>{anmeldungNeu}</span>{/if}</a
      >
    {/each}
    {#if rolle === 'zuschauer'}<a href={linkZu(`live/${id}`)} data-bereich="live" title={leisteSchmal ? 'Live' : undefined}><span class="sym"><Symbol name="live" /></span><span class="text">Live</span></a>{/if}
    <button class="einklappen nur-pc" onclick={leisteUmschalten} aria-pressed={leisteSchmal} data-testid="leiste-umschalten" title={leisteSchmal ? T.leiste.ausklappen : T.leiste.einklappen}
      ><Symbol name={leisteSchmal ? 'ausklappen' : 'einklappen'} /><span class="text">{leisteSchmal ? T.leiste.ausklappen : T.leiste.einklappen}</span></button
    >
  </nav>
  <div class="hauptteil">
  {#if !lokal && eintrag?.token && eintrag.kennungIdentitaet}<KennungAendern aendern={eigeneKennungAendern} />{/if}
  {#if rueckfragen.length}
    <section class="rueckfragen" aria-label={T.automatik.rueckfragenTitel} data-testid="auto-rueckfragen">
      {#each rueckfragen as r (r.schluessel)}
        <div class="rueckfrage" role="alert" data-testid="auto-rueckfrage">
          <div class="wachsen">
            <strong>{rueckfrageText(r)}</strong>
            <span>{T.automatik.nichtEingecheckt(r.fehlend.map((x) => spName(zustand!, x)).join(', '))}</span>
          </div>
          <Hilfe text={T.automatik.rueckfrageHilfe} />
          <button class="ok" onclick={() => rueckfrageAufrufen(r.schluessel)} data-testid="auto-rueckfrage-ja">{T.automatik.aufrufen}</button>
          <button class="zweit gefahr" onclick={() => automatik(id).ablehnen(r.schluessel)} data-testid="auto-rueckfrage-nein">{T.automatik.ablehnen}</button>
        </div>
      {/each}
    </section>
  {/if}
  {#if hinweis}<div class="meldung ok" role="status">{hinweis}</div>{/if}
  {#if sperre?.zentrale}<div class="meldung info" role="status" data-testid="sperre">{T.zentrale.gesperrtOnline(sperre.zentrale)}</div>{/if}
  {#if sperre?.abgegeben}<div class="meldung info" role="status" data-testid="sperre">{T.zentrale.abgegebenHinweis}</div>{/if}
  {#if schreibToken && fremde.length}
    <section class="meldung info" role="status" data-testid="fremde-ausstehende">
      <strong>{T.fremdeEintraege.titel(fremde.length)}</strong>
      <Hilfe text={T.fremdeEintraege.hilfe} />
      <p>{fremdeAutoren.join(', ')}</p>
      <div class="reihe">
        <button class="zweit" onclick={fremdeSichern}>{T.fremdeEintraege.sichern}</button>
        <button class="gefahr" onclick={fremdeVerwerfen}>{T.fremdeEintraege.verwerfen}</button>
      </div>
      <details>
        <summary>{T.fremdeEintraege.anmelden}</summary>
        <Mitmachen anmelden={mitCodeAnmelden} fehler={zugangFehler} />
        <a href={linkZu('anmelden')}>{T.kopf.anmelden}</a>
      </details>
    </section>
  {/if}

  {#if abgelehnt.length}
    <div class="meldung fehler abgelehnt" role="alert" data-testid="abgelehnt">
      <div class="wachsen">
        <strong>{T.abgelehnt.titel(abgelehnt.length)}</strong>
        <ul>{#each abgelehnt.slice(0, 3) as e (e.id)}<li>{T.protokollArten[e.art] ?? e.art}: {e.fehler}</li>{/each}</ul>
        <span class="leise">{T.abgelehnt.text}</span>
      </div>
      <button class="klein gefahr" onclick={abgelehnteVerwerfen}>{T.abgelehnt.verwerfen}</button>
    </div>
  {/if}
  {#if anmeldungNeu > 0 && aktiv !== 'teilnehmer'}
    <div class="meldung info reihe" role="status" data-testid="anmeldung-hinweis">
      <span class="wachsen">🔔 {T.anm.neuHinweis(anmeldungNeu)}</span>
      <a class="knopf klein" href={linkZu(`t/${id}/teilnehmer`)}>{T.anm.ansehen}</a>
    </div>
  {/if}
  {#if aufrufHinweis && aktiv !== 'meine'}
    <div class="meldung aufruf reihe" role="alert" data-testid="aufruf-hinweis">
      <span class="wachsen">🔔 {aufrufHinweis.text}</span>
      <button class="zweit klein neutral" onclick={() => (aufrufHinweis = null)}>{T.mitteilung.schliessen}</button>
    </div>
  {/if}

  {#if postfachHinweis}
    <div class="meldung aufruf reihe" role="status" data-testid="postfach-hinweis">
      <span class="wachsen">✉ {postfachHinweis}</span>
      <button class="zweit klein neutral" onclick={() => (postfachHinweis = null)}>{T.mitteilung.schliessen}</button>
    </div>
  {/if}


  {#if !lokal && !darfSchreiben && eintrag?.konto && !app.sitzung}
    <div class="meldung info" role="status">{T.zugang.kontoAbgemeldet} <a href={linkZu('anmelden')}>{T.kopf.anmelden}</a></div>
  {/if}

  {#if erinnerung}
    <div class="meldung info erinnerung" role="status">
      <span>{T.turnier.erinnerung}</span>
      <button class="klein" onclick={erinnerungSichern}>{T.turnier.erinnerungKnopf}</button>
    </div>
  {/if}

  {#if !lokal && !darfSchreiben}
    <details class="karte mitmachen" open={!!zugangFehler}>
      <summary>{T.zugang.titel}</summary>
      <Mitmachen anmelden={mitCodeAnmelden} fehler={zugangFehler} />
    </details>
  {/if}


  {#if zustand}

    {#if aktiv === 'meine'}
      {#if aufrufIch?.spielt}
        <div class="meldung aufruf" role="status" data-testid="mein-aufruf">{T.spiele.duSpielst(aufrufIch.spielt.tisch!, gegnerVon(aufrufIch.spielt))}</div>
      {/if}
      {#if aufrufIch?.pfeift}
        <div class="meldung info" role="status">{T.spiele.duPfeifst(aufrufIch.pfeift.tisch!, `${tnName(zustand, aufrufIch.pfeift.a)} – ${tnName(zustand, aufrufIch.pfeift.b)}`)}</div>
      {/if}
      <MitteilungKarte z={zustand} turnierId={id} {ich} bind:einstellung={mitteilung} />
      {#if !lokal && eintrag?.token && app.server.art === 'bereit' && !app.server.info.zentrale}<MannschaftsKennungen turnierId={id} token={eintrag.token} />{/if}
      <SpieleListe z={zustand} leitung={false} {ich} nurMeine mitSchiri={rolle !== 'zuschauer'} {oeffnen} />
    {:else if aktiv === 'leitstand'}
      <Leitstand z={zustand} turnierId={id} {leitung} {schiriHelfer} darfAufrufen={leitung || darfAufgabe('tischaufruf')} darfSpielVerwalten={leitung || (rolle === 'helfer' && aufgaben.includes('aufruf'))} darfPause={leitung || darfAufgabe('pause')} kassenRecht={leitung || darfAufgabe('startgeld')} {ich} {eintragen} {oeffnen} titel={leitstandTitel} />
    {:else if aktiv === 'tische'}
      <Tische z={zustand} turnierId={id} {leitung} {schiriHelfer} kassenRecht={leitung || darfAufgabe('startgeld')} {ich} darfAufrufen={leitung || darfAufgabe('tischaufruf')} darfSpielVerwalten={leitung || (rolle === 'helfer' && aufgaben.includes('aufruf'))} mitSchiri={rolle !== 'zuschauer'} {eintragen} {oeffnen} />
    {:else if aktiv === 'spiele'}
      {#if !leitung && rolle !== 'spieler' && zustand.spielerReihe.length}
        <MitteilungKarte z={zustand} turnierId={id} ich={null} bind:einstellung={mitteilung} zugeklappt />
      {/if}
      {#if leitung && zustand.spaeteErgebnisse.length}
        <section class="karte" aria-label="Verspätet synchronisierte Ergebnisse">
          <h2>Verspätet synchronisierte Ergebnisse</h2>
          {#each zustand.spaeteErgebnisse as meldung (meldung.id)}
            {@const daten = meldung.daten as { konkurrenz?: string; spiel?: string; a?: string; b?: string; ergebnis?: { saetze?: number[][]; stand?: number[]; aufgabe?: string; laufend?: number[]; kampflos?: string } }}
            {@const eingabe = daten.ergebnis}
            <div class="meldung info">
              <strong>{spName(zustand, daten.a ?? null, zustand.konkurrenzen[daten.konkurrenz ?? ''])} gegen {spName(zustand, daten.b ?? null, zustand.konkurrenzen[daten.konkurrenz ?? ''])}</strong>
              <p>{zustand.konkurrenzen[daten.konkurrenz ?? '']?.einst.name} · {daten.spiel}</p>
              <p>{(Array.isArray(eingabe?.saetze) ? eingabe.saetze.map(spaeteBallpunkte).join(', ') : spaeteBallpunkte(eingabe?.stand))}
                {#if eingabe?.aufgabe} · Aufgabe, Seite {eingabe.aufgabe === 'a' ? 'A' : 'B'} {spaeteBallpunkte(eingabe.laufend)}{/if}
                {#if eingabe?.kampflos} · Kampflos, Seite {eingabe.kampflos === 'a' ? 'A' : 'B'} verliert{/if}
              </p>
              <p>{meldung.autor?.name} · Erfasst {neueZeit(meldung.zeit)} · Eingegangen {neueZeit(meldung.empfangen)}</p>
              {#each zustand.warnungen.filter((warnung) => warnung.ereignis === meldung.id).slice(-1) as warnung}
                <p role="alert">{warnung.text}</p>
              {/each}
              <button class="ok" onclick={() => eintragen(ART.spielSpaetGeprueft, { ereignis: meldung.id, uebernehmen: true })}>Übernehmen</button>
              <button class="gefahr" onclick={() => eintragen(ART.spielSpaetGeprueft, { ereignis: meldung.id, uebernehmen: false })}>Ablehnen</button>
            </div>
          {/each}
        </section>
      {/if}
      <SpieleListe z={zustand} leitung={leitung || helferRecht} auslosungLink={leitung ? `t/${id}/konkurrenzen` : null} stufeEintragen={leitung ? eintragen : undefined} tischLink={mitTischen && (leitung || darfAufgabe('tischaufruf')) ? `t/${id}/tische` : null} {ich} mitSchiri={rolle !== 'zuschauer'} {oeffnen} />
    {:else if aktiv === 'tabellen'}
      {#if leitung && verdeckt}
        <div class="meldung info reihe" role="status">
          <span class="wachsen">{T.tab.verdecktLeitung}</span>
          <button class="klein ok" onclick={sichtbarMachen} data-testid="veroeffentlichen">{T.einstellungen.veroeffentlichen}</button>
        </div>
      {/if}
      <Tabellen z={zustand} {leitung} {eintragen} {oeffnen} />
      <p class="leise live-link"><a href={linkZu(`live/${id}`)} data-testid="live-link">{T.live.linkTabellen}</a></p>
    {:else if aktiv === 'teilnehmer'}
      {@const mitAnmeldungen = anmeldungMoeglich && !!schreibToken && leitung}
      {@const tTab = weitere[0] === 'abgleich' && leitung ? 'abgleich' : (reiter === 'anmeldung' || weitere[0] === 'anmeldungen') && mitAnmeldungen ? 'anmeldungen' : weitere[0] === 'konkurrenzen' || (!!weitere[0] && !!zustand.konkurrenzen[weitere[0]]) ? 'konkurrenzen' : 'alle'}
      <!-- ab 0.21: Karteireiter statt Abschnitten nebeneinander -->
      <nav class="karteireiter" aria-label={T.tspieler.bereiche}>
        <a href={linkZu(`t/${id}/teilnehmer`)} aria-current={tTab === 'alle' ? 'page' : undefined} data-testid="tab-alle">{T.tspieler.titel} <span class="zahl">({zustand.spielerReihe.length})</span></a>
      <!-- 07.12.2026: „Teilnehmer je Konkurrenz“ vor „Online-Anmeldungen“ -->
        <a href={linkZu(`t/${id}/teilnehmer/konkurrenzen`)} aria-current={tTab === 'konkurrenzen' ? 'page' : undefined} data-testid="tab-konkurrenzen">{T.tspieler.jeKonkurrenz}</a>
        <!-- 09.12.2026: „Wertung abgleichen“ vor „Online-Anmeldungen“ (Plätze getauscht) -->
        {#if leitung && zustand.angaben.includes('ttr')}
          <a href={linkZu(`t/${id}/teilnehmer/abgleich`)} aria-current={tTab === 'abgleich' ? 'page' : undefined} data-testid="tab-abgleich">{T.livepz.titel}{#if abgleichOffen > 0}{" "}<span class="zahl neu" aria-label={T.livepz.offen(abgleichOffen)}>({abgleichOffen})</span>{/if}</a>
        {/if}
        {#if mitAnmeldungen}
          <a href={linkZu(`t/${id}/teilnehmer/anmeldungen`)} aria-current={tTab === 'anmeldungen' ? 'page' : undefined} data-testid="tab-anmeldungen">{T.anm.abschnitt}{#if anmeldungNeu > 0} <span class="zahl neu" aria-label={T.anm.neuHinweis(anmeldungNeu)}>({anmeldungNeu})</span>{/if}</a>
        {/if}
      </nav>
      {#if tTab === 'alle'}
        <SpielerTab z={zustand} turnierId={id} {eintragen} />
        <AppWertung z={zustand} {eintragen} />
      {:else if tTab === 'abgleich'}
        <WertungAbgleich z={zustand} turnierId={id} offen={true} {eintragen} />
      {:else if tTab === 'anmeldungen' && schreibToken}
        <AnmeldungTab z={zustand} turnierId={id} token={schreibToken} {eintragen} neuGesehen={() => (anmeldungNeu = 0)} />
      {:else}
        <TeilnehmerJeKonkurrenz z={zustand} turnierId={id} offen={weitere[0] && weitere[0] !== 'konkurrenzen' ? weitere[0] : null} {eintragen} />
      {/if}
    {:else if aktiv === 'nachrichten' && schreibToken}
      <Nachrichten z={zustand} turnierId={id} token={schreibToken} {leitung} ordner={weitere[0] ?? 'eingang'} />
    {:else if aktiv === 'pool'}
      <h2>{T.pool.titel}</h2>
      <p class="leise">{T.pool.textTurnier}</p>
      <PoolVerwaltung imTurnier={poolImTurnier} />
    {:else if aktiv === 'kasse'}
      <KasseTab z={zustand} turnierId={id} {leitung} darfCheckin={leitung || darfAufgabe('checkin')} darfZahlung={leitung || darfAufgabe('startgeld')} pinToken={leitung && !lokal ? schreibToken : null} {eintragen} />
    {:else if aktiv === 'konkurrenzen'}
      {#if anmeldungMoeglich && freigabeFehler}<p role="alert" class="meldung fehler">{freigabeFehler}</p>{/if}
      <KonkurrenzenTab z={zustand} turnierId={id} {eintragen} ziel={weitere[0] ?? null} ersatz={weitere[1] === 'ersetzen' ? weitere[2] ?? null : null} onlineFreigabe={anmeldungMoeglich ? freigabe : undefined} />
    {:else if aktiv === 'drucken'}
      <DruckExport z={zustand} {id} {leitung} {lokal} />
    {:else if aktiv === 'stationen'}
      <Eingabestationen {id} spielfeld={spielfeldStation} pausenraum={pausenStation} />
    {:else if aktiv === 'zugaenge'}
      <details class="karte">
        <summary>Informationen zu Zugängen und Anmeldung</summary>
        {#if lokal}
          <p>Dieses Turnier ist lokal auf diesem Gerät gespeichert. Für öffentliche Ansichts- und Anmeldelinks muss es online geführt werden.</p>
        {:else}
          <p>{T.turnier.teilenHinweis}</p>
          <p>{T.codes.text}</p>
          <p>{app.server.art === 'bereit' && app.server.info.mail && anmeldungMoeglich ? T.codes.mailHinweis : app.server.art === 'bereit' && app.server.info.zentrale ? T.codes.mailZentrale : T.codes.mailAus}</p>
          {#if !anmeldungMoeglich}<p>Öffentliche Anmeldungen stehen nur auf dem Online-Server zur Verfügung.</p>{/if}
        {/if}
      </details>
      {#if !lokal}
        <!-- 09.12.2026: „Turnier teilen“ und „Online-Anmeldung je Konkurrenz“ standardmäßig eingeklappt -->
        <details class="karte abschnitt-zu" data-testid="abschnitt-teilen">
          <summary><h2>{T.turnier.teilen}</h2></summary>
          <div class="code-zeile">
            <span>{T.turnier.kennung}<Hilfe text={T.turnier.kennungHilfe} /></span>
            <strong class="code-gross" data-testid="turnierkennung">{codeAnzeige(id)}</strong>
            <button class="zweit klein" onclick={() => kopieren('code', id)}>{kopiert === 'code' ? T.turnier.kopiert : T.turnier.kennungKopieren}</button>
            <button class="zweit klein" aria-expanded={qrOffen} onclick={() => (qrOffen = !qrOffen)}>{T.turnier.qr}</button>
          </div>
          {#if qrOffen}<div class="qr-gross"><QrCode text={link} groesse={220} label="{name}: {codeAnzeige(id)}" /></div>{/if}
          <p class="leise live-zeile"><a href={linkZu(`live/${id}`)}>{T.live.oeffnen}</a> · <a href={linkZu(`druck/${id}/aushang`)}>{T.druck.arten.aushang}</a></p>
          {#snippet teilziel(titel: string, url: string, ziel: 'link' | 'anmeldung')}
            <div class="teilziel" data-testid="teilen-{ziel}">
              <h3><a href={url}>{titel}</a></h3>
              <div class="reihe">
                <input class="wachsen" readonly value={url} aria-label="{titel} – Link" onfocus={(e) => e.currentTarget.select()} />
                {#if teilenNativ}<button onclick={() => linkTeilen(url)}>{T.turnier.linkTeilen}</button>{/if}
                <button class="zweit" onclick={() => kopieren(ziel, url)}>{kopiert === ziel ? T.turnier.kopiert : T.turnier.linkKopieren}</button>
              </div>
            </div>
          {/snippet}
          {@render teilziel('Turnier ansehen', link, 'link')}
          {#if anmeldungMoeglich}{@render teilziel('Zum Turnier anmelden', anmeldelink, 'anmeldung')}{/if}
        </details>
        {#if schreibToken}
          {#if anmeldungMoeglich && zustand.konkurrenzReihe.length}
            <details class="karte abschnitt-zu" data-testid="anmeldungsfreigaben">
              <summary><h2>Online-Anmeldung je Konkurrenz</h2></summary>
              {#if onlineFreigaben && !onlineFreigaben.offen}
                <p class="leise">Die Online-Anmeldung des Turniers ist geschlossen. <a href={linkZu(`t/${id}/teilnehmer/anmeldungen`)}>Online-Anmeldung einrichten</a></p>
              {/if}
              {#if freigabeFehler}<p role="alert" class="meldung fehler">{freigabeFehler}</p>{/if}
              {#each zustand.konkurrenzReihe as kid (kid)}{@render freigabe(kid)}{/each}
            </details>
          {/if}
          <Zugaenge z={zustand} {id} token={schreibToken} turnierName={name} onAenderung={infoLaden} />
        {/if}
      {/if}
    {:else if aktiv === 'einstellungen'}
      <TurnierEinstellungen
        {id}
        {lokal}
        abschnitt={weitere[0] ?? null}
        token={schreibToken}
        bind:einst
        z={zustand}
        abgeschlossen={zustand.abgeschlossen}
        anzahl={zustand.anzahlEreignisse}
        eintragen={(art, daten) => eintragen(art, daten ?? {})}
        sicherung={sicherungBauen}
      >
        {#snippet protokoll()}
          {#if zustand && zustand.warnungen.length}
            <details class="warnungen">
              <summary>{T.warn.titel} <span class="leise">({zustand.warnungen.length})</span></summary>
              <p class="leise">{T.warn.text}</p>
              <ul class="liste">
                {#each [...zustand.warnungen].reverse() as w (w.ereignis)}
                  <li><div>{w.text}</div><div class="leise">{zeit(w.zeit)} · {T.turnier.von} {w.von || '–'}</div></li>
                {/each}
              </ul>
            </details>
          {/if}
          {#if ereignisse.length === 0}
            <p class="leise">{T.turnier.leer}</p>
          {:else}
            {#if leitung}<p class="leise verlauf-hilfe">{T.verlauf.rueckgaengig} / {T.verlauf.wiederherstellen}<Hilfe text={T.verlauf.hilfe} /></p>{/if}
            {#if verlaufFehler}<div class="meldung fehler" role="alert">{verlaufFehler}</div>{/if}
            <ul class="liste" data-testid="protokoll">
              {#each [...ereignisse].reverse() as e (e.id)}
                {@const weg = zurueckgenommen.has(e.id)}
                <li class="eintrag" class:wartet={e.status === 'ausstehend'} class:weg>
                  <div class="eintrag-zeile">
                    <div class="wachsen">
                      <div class="text">{beschreibung(e)}{#if weg}<span class="marke">{T.verlauf.zurueckgenommen}</span>{/if}</div>
                      <div class="leise">
                        {#if e.seq !== null && e.status === 'bestaetigt'}#{e.seq} · {/if}
                        {zeit(e.zeit)} · {T.turnier.von} {e.autor?.name ?? '–'}{e.autor && e.autor.rolle !== 'leitung' ? ` (${e.autor.rolle === 'spieler' && e.autor.helfer ? T.zugang.spielerHelfer : T.rollen[e.autor.rolle]})` : ''}
                        <span class="marke">{T.abgleichStatus[e.status]}</span>
                      </div>
                    </div>
                    {#if leitung && darfSchreiben && rueckgaengigBar(e)}
                      <button class="zweit klein warn" onclick={() => rueckgaengig([e.id], !weg)} data-testid="verlauf-knopf">{weg ? T.verlauf.wiederherstellen : T.verlauf.rueckgaengig}</button>
                    {/if}
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        {/snippet}
      </TurnierEinstellungen>
    {/if}

    {#if offenesSpiel}
      {#if offenesSpiel.k.einst.art === 'mannschaft'}
        <BegegnungDialog z={zustand} k={offenesSpiel.k} spiel={offenesSpiel.s} turnierId={id} {rolle} {ich} helfer={rolle === 'spieler' && !!eintrag?.helfer} {aufgaben} {eintragen} schliessen={() => (offen = null)} />
      {:else}
        <ErgebnisDialog z={zustand} k={offenesSpiel.k} spiel={offenesSpiel.s} {rolle} {ich} helfer={rolle === 'spieler' && !!eintrag?.helfer} {aufgaben} {eintragen} imLeitstand={aktiv === 'leitstand'} schliessen={() => (offen = null)} />
      {/if}
    {/if}
  {/if}
  </div>
</div>
  {#if aktion || (verlaufFehler && aktiv !== 'einstellungen')}
    <div class="aktion" role="status" aria-live="polite" data-testid="aktion">
      <span class="wachsen">{verlaufFehler && aktiv !== 'einstellungen' ? verlaufFehler : aktion?.text}</span>
      {#if aktion && !verlaufFehler}
        <button class="klein warn" onclick={aktionZuruecknehmen} data-testid="rueckgaengig">↶ {T.verlauf.rueckgaengig}</button>
      {/if}
      <button class="zweit klein neutral" aria-label={T.verlauf.schliessen} onclick={() => ((aktion = null), (verlaufFehler = ''))}>✕</button>
    </div>
  {/if}
{/if}

<style>
  .kopf { margin-bottom: 16px; padding: clamp(14px, 2vw, 22px); background: var(--flaeche); border: 1px solid var(--linie); border-radius: var(--radius); box-shadow: var(--schatten); }
  .kopf h1 { margin: 0; overflow-wrap: anywhere; }
  /* Karteireiter im Reiter „Teilnehmer“ (ab 0.21) */
  .karteireiter { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; padding: 6px; border: 1px solid var(--linie); background: var(--flaeche); border-radius: var(--radius); }
  .karteireiter a { min-height: 44px; display: inline-flex; align-items: center; gap: 4px; padding: 0 16px; border: 1px solid transparent; border-radius: 8px; background: var(--grund); color: var(--text); font-weight: 700; text-decoration: none; }
  .karteireiter a:hover { background: color-mix(in srgb, var(--bereich, var(--blau)) 10%, var(--flaeche)); }
  .karteireiter a[aria-current='page'] { background: var(--bereich, var(--blau)); border-color: var(--bereich, var(--blau)); color: var(--auf-bereich, #fff); }
  .karteireiter .zahl { font-weight: 600; }
  .karteireiter .zahl.neu { font-weight: 800; }
  @media (max-width: 560px) {
    .karteireiter a { flex: 1 1 auto; justify-content: center; padding: 0 10px; font-size: 0.92rem; }
  }
  /* ab 0.21: Briefumschlag (Postfach) und Verbindungsstand direkt neben der Überschrift */
  .titelzeile { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; margin-bottom: 4px; }
  .kopf .reihe:empty { display: none; }
  .eintrag.wartet { opacity: 0.75; }
  .erinnerung { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; color: var(--text); border-color: var(--orange); }
  .zuschauer .titelzeile { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .zuschauer h1 { margin: 0; overflow-wrap: anywhere; }
  .mitmachen > :global(form) { border: 0; box-shadow: none; padding: 0; margin: 8px 0 0; }
  /* GPT-Navigation: dieselbe visuelle Sprache auf allen Geräten. */
  .reiter {
    position: static;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    margin: 0 0 16px;
    padding: 8px;
    background: var(--gpt-nav);
    color: var(--gpt-nav-text);
    border: 1px solid var(--gpt-nav-border);
    border-radius: var(--radius);
  }
  .reiter a {
    position: relative;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 6px 9px;
    border-radius: 9px;
    border: 1px solid transparent;
    background: transparent;
    text-decoration: none;
    font-weight: 600;
    color: var(--gpt-nav-text);
    line-height: 1.25;
  }
  .reiter a .text { min-width: 0; overflow-wrap: anywhere; }
  .abschnitt-zu > summary { display: flex; align-items: center; min-height: 44px; cursor: pointer; }
  .abschnitt-zu > summary h2 { margin: 0; font-size: 1.15rem; }
  .reiter a .text .unter { display: block; font-size: 0.72rem; font-weight: 500; line-height: 1.1; opacity: 0.85; }
  /* Zusatz nur sichtbar (Pseudo-Inhalt mit leerem Alternativtext): Name des Links bleibt „Teilnehmer“ */
  .reiter a .text .unter::after { content: attr(data-zusatz); content: attr(data-zusatz) / ''; }
  .reiter a .sym { color: var(--gpt-nav-icon); display: inline-flex; flex: none; }
  .reiter a:hover { background: var(--gpt-nav-hover); color: #fff; }
  .reiter a.aktiv { background: var(--gpt-nav-active); border-color: var(--gpt-nav-active); color: #fff; font-weight: 700; }
  .reiter a.aktiv .sym { color: #fff; }
  @media (min-width: 601px) and (max-width: 899.98px) {
    .reiter { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (min-width: 900px) and (max-width: 1099.98px) {
    .reiter { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }
  .einklappen { display: none; }
  /* Bereichsfarbe oben an den Karten: zeigt auch beim Rollen, wo man ist */
  .hauptteil :global(.karte) { border-top: 1px solid var(--linie); }

  @media (min-width: 1100px) {
    .turnier {
      display: grid;
      grid-template-columns: 15rem minmax(0, 1fr);
      grid-template-areas: 'leiste kopf' 'leiste haupt';
      grid-template-rows: auto 1fr;
      column-gap: 24px;
      align-items: start;
    }
    .turnier.schmal { grid-template-columns: 4.25rem minmax(0, 1fr); }
    .turnier.im-leitstand { grid-template-areas: 'leiste haupt'; grid-template-rows: 1fr; }
    .kopf { grid-area: kopf; }
    .hauptteil { grid-area: haupt; min-width: 0; }
    .reiter {
      grid-area: leiste;
      position: sticky;
      display: flex;
      top: calc(env(safe-area-inset-top) + 76px);
      flex-direction: column;
      flex-wrap: nowrap;
      overflow: hidden auto;
      max-height: calc(100dvh - 92px);
      margin: 0;
      padding: 8px;
      background: var(--gpt-nav);
      border: 1px solid var(--gpt-nav-border);
      border-radius: var(--radius);
      box-shadow: none;
    }
    .reiter a { border-radius: 10px; border-color: transparent; background: transparent; min-height: 46px; padding: 0 12px; gap: 12px; }
    .reiter a .sym { width: 30px; height: 30px; border-radius: 8px; align-items: center; justify-content: center; background: color-mix(in srgb, var(--bereich) 14%, var(--flaeche)); }
    .reiter a.aktiv .sym { background: transparent; }
    .einklappen {
      display: flex;
      justify-content: flex-start;
      gap: 12px;
      margin-top: 6px;
      padding: 0 12px;
      min-height: 44px;
      background: transparent;
      color: var(--leise);
      border: 0;
      border-top: 1px solid var(--linie);
      border-radius: 0 0 8px 8px;
      font-size: 0.9rem;
    }
    .schmal .reiter { padding: 8px 6px; }
    .schmal .reiter a, .schmal .einklappen { justify-content: center; padding: 0; }
    .schmal .reiter .text, .schmal .einklappen .text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .schmal .zaehler { position: absolute; top: 0; right: 0; margin: 0; }
    .turnier[data-bereich='meine'] .hauptteil { max-width: 52rem; }
    .turnier[data-bereich='pool'] .hauptteil { max-width: 72rem; }
  }
  .zaehler { margin-left: 6px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: var(--k-warn); color: var(--k-warn-text); font-size: 0.85rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
  .freigabe { display: flex; gap: 8px; align-items: center; min-height: 44px; margin: 0; }
  .freigabe input { width: 22px; height: 22px; min-height: 0; }
  .kennungsrollen { margin: 0 0 8px; }
  .teilziel { margin-top: 16px; }
  .teilziel .reihe { flex-wrap: wrap; }
  .teilziel input { min-width: 10rem; }
  .code-zeile {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 16px;
    padding: 12px 14px;
    margin-bottom: 12px;
    border-radius: 10px;
    background: var(--grund);
  }
  .code-gross { font-family: ui-monospace, monospace; font-size: 1.8rem; letter-spacing: 0.12em; color: var(--blau); }
  .qr-gross { margin: 6px 0 12px; }
  .meldung.aufruf { background: color-mix(in srgb, var(--gruen) 14%, var(--flaeche)); border: 2px solid var(--gruen); font-weight: 700; font-size: 1.1rem; }
  .warnungen { margin-bottom: 12px; }
  .abgelehnt { display: flex; gap: 10px; align-items: flex-start; }
  .abgelehnt ul { margin: 4px 0; padding-left: 18px; }
  .abgelehnt button { flex: none; }
  .eintrag-zeile { display: flex; gap: 10px; align-items: center; }
  .eintrag-zeile button { flex: none; min-height: 44px; }
  .eintrag.weg .text { text-decoration: line-through; color: var(--leise); }
  .eintrag.weg .marke { margin-left: 6px; text-decoration: none; display: inline-block; }
  .verlauf-hilfe { display: flex; align-items: center; gap: 4px; }
  /* Ab 08.12.2026: Rückfragen der Beleg-Automatik – auffällig, in jedem Reiter oben */
  .rueckfragen { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; position: sticky; top: 8px; z-index: 25; }
  .rueckfrage { box-shadow: 0 6px 20px rgb(0 0 0 / 18%); }
  .rueckfrage { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 12px; border: 2px solid #c2410c; border-radius: 12px; background: #fff7ed; color: #1f2937; }
  .rueckfrage .wachsen { display: flex; flex-direction: column; gap: 2px; flex: 1 1 16rem; min-width: 0; overflow-wrap: anywhere; }
  .rueckfrage button { min-height: 44px; }
  .aktion {
    position: fixed;
    left: 50%;
    bottom: calc(12px + env(safe-area-inset-bottom));
    transform: translateX(-50%);
    z-index: 30;
    width: min(32rem, calc(100vw - 24px));
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 8px 10px 8px 14px;
    border-radius: 12px;
    background: var(--text);
    color: var(--flaeche);
    box-shadow: 0 6px 24px rgb(0 0 0 / 30%);
    font-weight: 600;
  }
  .aktion button { min-height: 44px; flex: none; }
  .aktion .zweit { background: transparent; color: var(--flaeche); border-color: color-mix(in srgb, var(--flaeche) 50%, transparent); }
  .live-link, .live-zeile { display: flex; gap: 6px; flex-wrap: wrap; }
  .live-link a, .live-zeile a { display: inline-flex; align-items: center; min-height: 44px; }
  .reiter .mehr { display: none; }
  @media (max-width: 600px) {
    .reiter { gap: 4px; padding: 6px; }
    .reiter a { padding-inline: 7px; gap: 6px; font-size: .92rem; }
    /* Mehr bleibt am Anfang, erreichbar und ohne überlagernde Sticky-Leiste. */
    .reiter .mehr {
      display: flex; grid-column: 1 / -1; width: 100%; min-width: 44px;
      min-height: 44px; border-radius: 9px; color: var(--gpt-nav-text);
      background: var(--gpt-nav-hover); border: 1px solid var(--gpt-nav-border);
    }
    .reiter .mehr[aria-expanded='true'] { background: var(--gpt-nav-active); color: #fff; }
    .reiter:not(.mehrOffen) .nebenbereich:not(.aktiv) { display: none; }
  }
  @media (min-width: 1100px) {
    .reiter { padding: 10px 8px; }
    .reiter a { font-weight: 500; border-radius: 8px; }
    .reiter a .sym { background: transparent; }
    .reiter a.aktiv { font-weight: 700; }
    .nav-gruppe { font-size: .68rem; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; color: var(--gpt-nav-icon); padding: 12px 10px 3px; }
    .einklappen { color: var(--gpt-nav-text); border-top-color: var(--gpt-nav-border); }
    .einklappen:hover { background: var(--gpt-nav-hover); }
  }

  .turnier-oben { display: flex; align-items: center; gap: 8px 14px; min-width: 0; }
  .turnier-oben h1 { margin: 0; font-size: 1.05rem; line-height: 1.25; white-space: nowrap; }
  .kopf.nur-meta { padding-block: 4px; }
  .kopf.nur-meta .reihe { margin-top: 0; }
</style>
