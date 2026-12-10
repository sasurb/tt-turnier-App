<script lang="ts">
  import { setzeAktiveSparte } from '../sparte.svelte';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { ALLE_AUFGABEN, ART, hatAufgabe, HELFER_STANDARD, type Aufgabe, type Rolle, type AnmeldungEinstellungen, type TurnierEinstellungen as Einstellungen } from '@shared/protokoll';
  import { T } from '../texte';
  import { ersetze, linkZu } from '../router.svelte';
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
        if (zustand) zustand = mitKopf(berechnen(ereignisse));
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
  const aktiv = $derived<Reiter>(spielLink ? (rolle === 'spieler' ? 'meine' : 'spiele') : reiterNeu && (reiterListe.includes(reiterNeu as Reiter) || (reiterNeu === 'tische' && mitTischen) || reiterNeu === 'kasse') ? reiterNeu as Reiter : standardReiter);
  let reiterVorher = $state('');
  $effect(() => {
    if (reiterVorher && aktiv !== reiterVorher) {
      mehrOffen = false;
      offen = null;
    }
    reiterVorher = aktiv;
  });
  $effect(() => {
    if (aktiv !== 'teilnehmer') {
      anmeldungNeu = 0;
      anmeldungBekannt = 0;
    }
  });

  const leiste = $derived<LeisteWahl>(leisteLesen(id, aktiv));
  function leisteAendern(w: LeisteWahl) {
    leisteSchreiben(id, aktiv, w);
    ersetze(linkZu(id, aktiv, w));
  }
  const reiterLink = (r: Reiter) => `#${linkZu(id, r, leisteLesen(id, r))}`;

  const teilnehmer = $derived(zustand?.spielerReihe ?? []);
  const aufstellung = $derived((zustand && einst?.aufstellung) || []);

  function mitKopf(z: TurnierZustand): TurnierZustand {
    const g = gemerktesTurnier(id);
    return { ...z, name: z.name || g?.name || '', datum: z.datum || g?.datum || null };
  }
  function autor() {
    const s = kontoSitzung();
    return eintrag?.token
      ? { typ: 'kennung' as const, rolle: eintrag.rolle, name: eintrag.name || T.rollen[eintrag.rolle], spieler: eintrag.spieler }
      : s
        ? { typ: 'konto' as const, rolle: leitung ? ('leitung' as const) : ('helfer' as const), name: anzeigeName(s), konto: s.konto.id }
        : null;
  }

  async function aktualisieren() {
    if (!sitzung) return;
    ereignisse = await sitzung.ereignisse();
    zustand = mitKopf(berechnen(ereignisse));
    status = sitzung.abgleich?.status ?? null;
    eintrag = gemerktesTurnier(id) ?? eintrag;
    // Veraltete Formulare beim Wechsel der Identität nicht offen liegen lassen
    if (!darfSchreiben) { offen = null; qrOffen = false; }
  }
  async function einstellungenLaden() {
    if (!schreibToken || lokal) { einst = null; return; }
    try { einst = await api.einstellungen(schreibToken, id); } catch { /* Einstellungen nur für Leitung */ }
  }

  const uhr = setInterval(() => (jetzt = Date.now()), 15_000);
  let uebersichtTimer: ReturnType<typeof setTimeout> | undefined;
  let letzteUebersicht = '';

  function beiSichtbarkeit() {
    if (document.visibilityState === 'visible') {
      jetzt = Date.now();
      void aktualisieren();
      void sitzung?.abgleich?.anstossen();
      void infoLaden();
      void einstellungenLaden();
      if (postfachHinweis) void postfach?.neuLaden();
    }
  }
  function beiOnline() {
    jetzt = Date.now();
    void sitzung?.abgleich?.anstossen();
    void infoLaden();
    void einstellungenLaden();
  }

  async function codeVerwenden(c: string) {
    try {
      const r = await api.code(c);
      const g = gemerktesTurnier(id);
      if (g && r.turnier === id) {
        const alt = eintrag?.token;
        if (alt && alt !== r.kennung.token) await api.logout(alt).catch(() => undefined);
        turnierMerken({ ...g, rolle: r.kennung.rolle, token: r.kennung.token, spieler: r.kennung.spieler, helfer: r.kennung.helfer, aufgaben: r.kennung.aufgaben, kennungIdentitaet: r.kennung.identitaet ? { bezug: r.kennung.identitaet, tokenHash: sitzungsbindung(r.kennung.token)! } : null });
        eintrag = gemerktesTurnier(id);
        await new SitzungsSpeicher(speicher, identitaetsbindung(r.kennung.identitaet ?? `kennung:${r.kennung.token}`)).bestaetigteVerwerfen(id);
        await aktualisieren();
        void sitzung?.abgleich?.anstossen();
      }
    } catch { /* ungültig/abgelaufen: als Zuschauer weiter */ }
    ersetze(`t/${id}/${standardReiter}`);
  }

  async function turnierAbmeldenUndGehen() {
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
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (versuch === messVersuch) messen();
        });
      });
    });
  }

  function obenBeobachten(el: HTMLDivElement) {
    if (beobachtet === el) return;
    beobachtungLoesen();
    beobachtet = el;
    groessenBeobachter = new ResizeObserver(messungPlanen);
    inhaltsBeobachter = new MutationObserver(messungPlanen);
    const ablage = el.closest('[data-testid="kopf-ablage"]');
    groessenBeobachter.observe(el);
    if (ablage) groessenBeobachter.observe(ablage);
    for (const kind of el.querySelectorAll('h1, .status, .status > span, a, button')) groessenBeobachter!.observe(kind);
    inhaltsBeobachter.observe(el, { childList: true, characterData: true, subtree: true });
    messungPlanen();
  }

  $effect(() => {
    name;
    aktiv;
    zustand;
    status?.verbindung;
    status?.ausstehend;
    nachrichtenMoeglich;
    schreibToken;
    nameOben = true;
    obenElement = undefined;
    messungPlanen();
  });
  $effect(() => {
    if (obenAktiv && obenElement) obenBeobachten(obenElement);
  });
  onDestroy(beobachtungLoesen);

  /** Identitätswechsel durch Sperren, erneute Ausgabe oder Abmeldung im anderen Fenster */
  function identitaetGewechselt(): boolean {
    const alt = eintrag?.token ?? null;
    const neu = gemerktesTurnier(id)?.token ?? null;
    if (alt === neu) return false;
    eintrag = gemerktesTurnier(id) ?? null;
    fehler = T.zugang.identitaetGewechselt;
    zugangFehler = '';
    offen = null;
    qrOffen = false;
    void aktualisieren();
    void sitzung?.abgleich?.anstossen();
    return true;
  }

  async function kontoAbmelden() {
    wechsel = true;
    await sitzung?.abgleich?.senden();
    const s = app.sitzung;
    if (s) await api.logout(s.token).catch(() => undefined);
    app.sitzung = null;
    eintrag = gemerktesTurnier(id) ?? null;
    offen = null;
    qrOffen = false;
    await aktualisieren();
    wechsel = false;
    ersetze(`t/${id}/${standardReiter}`);
  }
</script>

{#snippet turnierOben()}
  <div class="turnier-oben" bind:this={obenElement}>
    <h1 data-testid="turniername-oben">{name}</h1>
    {@render postfachUndStatus()}
  </div>
{/snippet}

{#snippet postfachUndStatus()}
  <div class="status">
    {#if nachrichtenMoeglich && schreibToken}<button class="postfach-oben" onclick={() => ersetze(`t/${id}/nachrichten`)}>{T.postfach.titel}{#if postfachHinweis}<span class="postfach-neu">{postfachHinweis}</span>{/if}</button>{/if}
    <StatusAnzeige {status} {lokal} {zuschauerFenster} {turnierEnde} onoffen={() => (qrOffen = true)} />
  </div>
{/snippet}

{#if obenAktiv}
  <KopfAblegen inhalt={turnierOben} />
{:else if aktiv === 'leitstand' && zustand}
  <KopfAblegen inhalt={postfachUndStatus} />
{/if}

<main>
  {#if laedt}
    <section class="karte"><p>Lade Turnier …</p></section>
  {:else if fehler}
    <section class="karte"><p class="fehler">{fehler}</p></section>
  {:else if zugangFehler}
    <section class="karte"><p class="fehler">{zugangFehler}</p></section>
  {:else if zustand}
    {#if !(aktiv === 'leitstand' && zustand) && (!obenAktiv || kopfMeta)}
      <section class="kopf" class:nur-meta={obenAktiv}>
        {#if !obenAktiv}<h1>{name}</h1>{/if}
        {#if zustand.abgeschlossen}<p class="abschluss">Turnier abgeschlossen.</p>{/if}
        {#if !lokal && eintrag?.token}
          <p class="eigene-kennung">{T.zugang.eigeneKennung(eintrag.rolle, eintrag.spieler ? tnName(zustand, eintrag.spieler) : null)}</p>
        {/if}
      </section>
    {/if}

    {#if sperre?.zentrale}
      <section class="karte hinweis-box">
        Dieses Turnier liegt auf der Zentrale <strong>{sperre.zentrale}</strong>. Dieses Gerät kann nur lesen; Einträge erfolgen dort.
      </section>
    {:else if sperre?.abgegeben}
      <section class="karte hinweis-box">
        Dieses Turnier wurde an die Zentrale zurückgegeben. Dieses Gerät kann nur lesen.
      </section>
    {/if}

    {#if eintrag && !eintrag.token && !lokal && rolle === 'zuschauer'}
      <section class="karte zugriff-karte">
        <p>Du siehst dieses Turnier als Zuschauer.</p>
        <div class="zeile">
          {#if einst?.codes}<button class="knopf-klein" onclick={() => (qrOffen = true)}>Code eingeben</button>{/if}
          <button class="knopf-klein" onclick={() => ersetze(`meldung/${id}`)}>Zur Anmeldung</button>
        </div>
      </section>
    {/if}

    <nav class="reiter" bind:this={reiterNav} aria-label="Turnierbereiche">
      {#each reiterListe as r (r)}
        <a class:aktiv={aktiv === r} href={reiterLink(r)} aria-current={aktiv === r ? 'page' : undefined}>
          {reiterText(r)}
          {#if r === 'teilnehmer' && anmeldungNeu > 0}<span class="neu">{anmeldungNeu}</span>{/if}
          {#if r === 'teilnehmer' && abgleichOffen > 0}<span class="abgleich-zaehler">{abgleichOffen}</span>{/if}
        </a>
      {/each}
      {#if mehrOffen}<button class="reiter-mehr" onclick={() => (mehrOffen = false)}>Weniger</button>{/if}
    </nav>
    {#if reiterListe.length > 5}
      <div class="gruppen">
        <span>{navGruppe(aktiv)}</span>
        <button class="knopf-klein" onclick={() => (mehrOffen = !mehrOffen)}>{mehrOffen ? 'Weniger' : 'Alle Bereiche'}</button>
      </div>
    {/if}

    {#if erinnerung}
      <section class="karte sicherung-hinweis">
        <div><strong>Sicherung fällig.</strong> Sichere den Turnierstand regelmäßig als Datei.</div>
        <button class="knopf-klein" onclick={erinnerungSichern}>Jetzt sichern</button>
      </section>
    {/if}

    {#if abgelehnt.length}
      <section class="karte warn-box">
        <strong>{abgelehnt.length} Einträge wurden vom Server abgelehnt.</strong>
        <p>Bitte prüfe die Berechtigung und den aktuellen Turnierstand.</p>
        <button class="knopf-klein" onclick={abgelehnteVerwerfen}>Abgelehnte Einträge verwerfen</button>
      </section>
    {/if}

    {#if fremde.length}
      <section class="karte warn-box">
        <strong>{fremde.length} fremde Einträge warten auf Übernahme.</strong>
        <p>{fremdeAutoren.join(', ')}</p>
        <div class="zeile">
          <button class="knopf-klein" onclick={fremdeSichern}>Als Datei sichern</button>
          <button class="knopf-klein" onclick={fremdeVerwerfen}>Verwerfen</button>
        </div>
      </section>
    {/if}

    {#if aktiv === 'meine' && ich}
      <section class="karte meine-karte">
        <h2>{T.meine.titel}</h2>
        <p>{tnName(zustand, ich)}</p>
        {#if aufrufIch?.spielt}<p class="aufruf">Du spielst jetzt an Tisch {aufrufIch.spielt.tisch}.</p>{/if}
        {#if aufrufIch?.pfeift}<p class="aufruf">Du pfeifst an Tisch {aufrufIch.pfeift.tisch}.</p>{/if}
        {#if aufrufIch?.naechstes}<p>Nächstes Spiel: {gegnerVon(aufrufIch.naechstes)}</p>{/if}
        {#if aufrufHinweis}<p class="hinweis">{aufrufHinweis.text}</p>{/if}
        <label><input type="checkbox" bind:checked={mitteilung.wach} /> Bildschirm wach halten</label>
      </section>
    {:else if aktiv === 'spiele'}
      <SpieleListe {id} {zustand} {darfSchreiben} {helferRecht} {leitung} {eintragen} {offen} {oeffnen} />
    {:else if aktiv === 'leitstand'}
      <Leitstand {id} {zustand} {leitung} {darfSchreiben} {darfAufgabe} {eintragen} {aktualisieren} {einst} {name} />
    {:else if aktiv === 'tische'}
      <Tische {id} {zustand} {darfSchreiben} {leitung} {eintragen} {aktualisieren} />
    {:else if aktiv === 'tabellen'}
      <Tabellen {zustand} {leiste} {leisteAendern} {oeffnen} />
    {:else if aktiv === 'teilnehmer'}
      <SpielerTab {id} {zustand} {eintrag} {lokal} {darfSchreiben} {leitung} {eintragen} {aktualisieren} />
      <TeilnehmerJeKonkurrenz {zustand} />
      {#if zustand.wertung.quelle !== 'eigen'}
        <AppWertung {id} {zustand} {leitung} {eintragen} />
        <WertungAbgleich {id} {zustand} {leitung} {eintragen} />
      {/if}
    {:else if aktiv === 'kasse'}
      <KasseTab {id} {zustand} {eintrag} {lokal} {darfSchreiben} {leitung} {darfAufgabe} {eintragen} {aktualisieren} />
    {:else if aktiv === 'konkurrenzen'}
      <KonkurrenzenTab {id} {zustand} {eintrag} {lokal} {darfSchreiben} {leitung} {eintragen} {aktualisieren} {onlineFreigaben} {freigabeLaden} {freigabeFehler} {konkurrenzFreigeben} />
    {:else if aktiv === 'zugaenge'}
      <Zugaenge {id} {zustand} {eintrag} {lokal} {leitung} {darfSchreiben} {eintragen} {aktualisieren} {link} {anmeldelink} {kopieren} {kopiert} />
      {#if leitung}
        <Eingabestationen {id} {zustand} {eintrag} {lokal} {eintragen} {aktualisieren} />
        <Mitmachen {id} {zustand} {leitung} {eintragen} />
        <OeffentlicheAnmeldung {id} {zustand} {eintrag} {lokal} {leitung} {onlineFreigaben} {freigabeLaden} {freigabeFehler} {konkurrenzFreigeben} />
      {/if}
    {:else if aktiv === 'nachrichten' && schreibToken}
      <Postfach bind:this={postfach} {id} token={schreibToken} {nachrichtenMoeglich} onhinweis={(h) => (postfachHinweis = h)} />
      <Nachrichten {id} {zustand} token={schreibToken} {leitung} />
    {:else if aktiv === 'stationen'}
      <Eingabestationen {id} {zustand} {eintrag} {lokal} {eintragen} {aktualisieren} />
    {:else if aktiv === 'drucken'}
      <DruckExport {id} {zustand} {eintrag} {lokal} {leitung} {link} {kopieren} {kopiert} />
    {:else if aktiv === 'pool'}
      <PoolVerwaltung {id} {zustand} {leitung} {eintragen} />
    {:else if aktiv === 'einstellungen'}
      <TurnierEinstellungen {id} {zustand} {eintrag} {lokal} {leitung} {darfSchreiben} {eintragen} {aktualisieren} {einst} {link} {kopieren} {kopiert} {linkTeilen} {sichtbarMachen} {sicherungBauen} {kontoAbmelden} {turnierAbmeldenUndGehen} />
    {/if}

    {#if rueckfragen.length}
      <section class="karte warn-box">
        <h2>Rückfragen der Beleg-Automatik</h2>
        {#each rueckfragen as r (r.schluessel)}
          <div class="zeile">
            <span>{rueckfrageText(r)}</span>
            <button class="knopf-klein" onclick={() => rueckfrageAufrufen(r.schluessel)}>Trotzdem aufrufen</button>
          </div>
        {/each}
      </section>
    {/if}

    {#if hinweis}
      <section class="karte hinweis-box">
        <span>{hinweis}</span>
        <button class="knopf-klein" onclick={() => (hinweis = null)}>Schließen</button>
      </section>
    {/if}

    {#if aktion}
      <section class="karte aktion-box">
        <span>{aktion.text}</span>
        <button class="knopf-klein" onclick={aktionZuruecknehmen}>Rückgängig</button>
        {#if verlaufFehler}<p class="fehler">{verlaufFehler}</p>{/if}
      </section>
    {/if}
  {:else}
    <section class="karte"><p>Turnier nicht gefunden.</p></section>
  {/if}
</main>

{#if offenesSpiel}
  {#if offenesSpiel.k.einst.art === 'mannschaft'}
    <BegegnungDialog {id} {zustand} k={offenesSpiel.k} s={offenesSpiel.s} {darfSchreiben} {helferRecht} {eintragen} onschliessen={() => (offen = null)} />
  {:else}
    <ErgebnisDialog {id} {zustand} k={offenesSpiel.k} s={offenesSpiel.s} {darfSchreiben} {helferRecht} {eintragen} onschliessen={() => (offen = null)} />
  {/if}
{/if}

{#if qrOffen}
  <QrCode {id} {name} {link} {anmeldelink} {einst} {kopieren} {kopiert} {linkTeilen} onschliessen={() => (qrOffen = false)} />
{/if}

<style>
  main { width: min(1500px, 100%); margin: 0 auto; padding: 16px 20px 50px; }
  .kopf { margin-bottom: 14px; }
  .kopf h1 { margin: 0 0 4px; font-size: clamp(1.35rem, 2.5vw, 2rem); overflow-wrap: anywhere; }
  .kopf .abschluss, .kopf .eigene-kennung { margin: 4px 0; color: var(--text-leise); }
  .turnier-oben { display: flex; align-items: center; justify-content: flex-end; gap: 16px; min-width: 0; max-width: 100%; overflow: hidden; }
  .turnier-oben h1 { margin: 0; font-size: 1.05rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .status { display: inline-flex; align-items: center; gap: 12px; }
  .postfach-oben { border: 0; background: transparent; color: inherit; padding: 6px; cursor: pointer; }
  .postfach-neu { margin-left: 5px; color: var(--akzent); }
  .reiter { display: flex; gap: 4px; overflow-x: auto; margin: 0 0 10px; border-bottom: 1px solid var(--rahmen); }
  .reiter a { flex: none; padding: 10px 12px; color: var(--text-leise); text-decoration: none; border-bottom: 3px solid transparent; }
  .reiter a.aktiv { color: var(--akzent); border-bottom-color: var(--akzent); }
  .neu, .abgleich-zaehler { display: inline-block; min-width: 18px; margin-left: 5px; padding: 1px 5px; border-radius: 10px; background: var(--akzent); color: white; text-align: center; font-size: 0.75rem; }
  .abgleich-zaehler { background: var(--warnung); }
  .gruppen, .zeile { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .gruppen { justify-content: space-between; margin-bottom: 12px; color: var(--text-leise); }
  .hinweis-box, .warn-box, .sicherung-hinweis, .aktion-box { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .warn-box { border-color: var(--warnung); }
  .sicherung-hinweis { justify-content: space-between; }
  .aktion-box { position: sticky; bottom: 10px; z-index: 20; }
  .aufruf { font-weight: 700; color: var(--akzent); }
  .fehler { color: var(--fehler); }
  @media (max-width: 600px) { main { padding: 12px 12px 40px; } }
</style>
