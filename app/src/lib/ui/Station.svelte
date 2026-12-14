<script lang="ts">
  import { onMount, tick } from 'svelte';
  import PasswortFeld from './PasswortFeld.svelte';
  import StationPunkte from './turnier/StationPunkte.svelte';
  import { api } from '../dienste';
  import { station, stationAktivieren, stationFreigeben } from '../station.svelte';
  import { ersetze, linkZu, route } from '../router.svelte';
  import { ApiFehler } from '../engine/api';
  import { serverLaden } from '../app.svelte';
  import { zentraleGeheimnisVergessen } from '../geheimnis';
  import { berechnen, alleOffenenAufgerufenen, spielerVon, inPause, seiteVon, fuehrungVon } from '../engine/zustand';
  import { ausServer, type LokalesEreignis } from '../engine/typen';
  import { anstehendeSpiele, nameLang, rundeVon, spielNummer } from '../engine/abfragen';
  import { kurzName } from '../spielerliste';
  import { pausenKonto, uhrzeitBerlin } from '../engine/zustand';
  import { einstFuer, festeSaetzeVon, spielerName, type Seite } from '../engine/modell';
  import { istMannschaft } from '../engine/mannschaft';
  import { ergebnisWerten, satzAusVerliererpunkten, satzFehler } from '../engine/ergebnis';
  import type { StationsModus, StationMeldung, StationPruefenAntwort, StationPausenAntwort } from '@shared/protokoll';
  import type { KonkurrenzZustand, Spiel } from '../engine/modell';
  import { pausePruefen, type PausenPruefung } from '../engine/pausenpruefung';
  import { T } from '../texte';
  import Hilfe from './Hilfe.svelte';

  let { id, modus, gruppe = null }: {id:string; modus:StationsModus; gruppe?:string|null} = $props();
  const gruppenFilter = $derived.by(() => {
    if (!gruppe) return null;
    const [kid, nr] = decodeURIComponent(gruppe).split('~');
    return kid && /^\d+$/.test(nr ?? '') ? { kid, nr: Number(nr) } : null;
  });
  function inGruppe(x: Spiel): boolean {
    return !gruppenFilter || (x.konkurrenz === gruppenFilter.kid && x.phase === 'gruppen' && x.gruppe === gruppenFilter.nr);
  }
  let code = $state(''), code2 = $state(''), freigabe = $state(''), max = $state(30);
  let ergebnisFreigabe = $state<StationPruefenAntwort|null>(null), zweitePINNoetig = $state(false);
  let fehler = $state(''), meldung = $state(''), bereit = $state(false), beschaeftigt = $state(false);
  let ende = $state<HTMLDialogElement>();
  let endeOffen = $state(false), endeFehler = $state('');
  let aktiv = $derived(station.aktiv);
  let typ = $derived(aktiv?.modus ?? modus);
  let ereignisse = $state<LokalesEreignis[]>([]);
  let z = $derived(berechnen(ereignisse));
  let seq = $state(0), filter = '', ladevorgang: Promise<void> | null = null;
  let auswahl = $state<{k:string;s:string}|null>(null);
  /* ---------- Spielfeld (ab 09.12.2026): aufgerufene Spiele mit einer Kennung starten ---------- */
  let startWahl = $state<{k:string;s:string}|null>(null), startCode = $state('');
  let k = $derived(auswahl ? z.konkurrenzen[auswahl.k] : undefined);
  let s = $derived(k && auswahl ? k.spiele[auswahl.s] : undefined);
  let spiele = $derived(alleOffenenAufgerufenen(z).filter(x=>inGruppe(x) && !!x.gestartet && !x.eintrag && !!x.a && !!x.b && !istMannschaft(z.konkurrenzen[x.konkurrenz]!)).sort((a,b)=>(a.tisch??0)-(b.tisch??0)));
  let begrenzung = $derived(Math.min(aktiv?.maxPause ?? 120,120));
  let jetzt = $state(Date.now());
  /* ---------- Pausenraum (ab 08.12.2026): nächste Spiele, großer Knopf, Kennung nur einmal ---------- */
  type PausenSchritt = 'start' | 'zeit' | 'kennung' | 'bestaetigen' | 'ende-kennung' | 'ende-bestaetigen';
  let schritt = $state<PausenSchritt>('start');
  let spieler = $state<string|null>(null), minuten = $state<number|undefined>(undefined);
  let konto = $state<StationPausenAntwort|null>(null);
  let pruefung = $state<PausenPruefung|null>(null);
  let letzteEingabe = Date.now();
  const PAUSEN_ZEITEN = [5, 10, 15, 20, 30, 45, 60, 90, 120];
  /** Höchstens wählbar: Stationsgrenze und (nach der Kennung) das Restkontingent von heute */
  let hoechstens = $derived(konto?.rest != null ? Math.min(begrenzung, konto.rest) : begrenzung);
  let zeitWahl = $derived(PAUSEN_ZEITEN.filter(m => m <= hoechstens).concat(PAUSEN_ZEITEN.includes(hoechstens) || hoechstens < 5 ? [] : [hoechstens]).sort((a,b)=>a-b));
  /** Kiosk-Anzeige: Namen wie für Zuschauer; bei Jugendturnieren immer Kurzform */
  function seite(k: KonkurrenzZustand, tn: string | null): string {
    if (!tn) return '–';
    if (!z.jugend || k.mannschaften?.[tn]) return nameLang(z, tn, k);
    return spielerVon(k, tn).map(id => kurzName(z.spieler[id])).join(' / ') || nameLang(z, tn, k);
  }
  const MAX_NAECHSTE = 40;
  let aufgerufen = $derived(alleOffenenAufgerufenen(z).filter(x => inGruppe(x) && !x.gestartet).sort((a,b)=>(a.tisch??0)-(b.tisch??0)));
  let naechste = $derived(typ === 'pausenraum' ? anstehendeSpiele(z, jetzt).slice(0, MAX_NAECHSTE) : []);
  function ortText(sp: Spiel): string {
    const kk = z.konkurrenzen[sp.konkurrenz]!;
    return z.konkurrenzReihe.length > 1 ? `${kk.einst.name} · ${rundeVon(kk, sp)}` : rundeVon(kk, sp);
  }
  function eingabe_(){ letzteEingabe = Date.now(); }
  function seiteSpieler(id: string): string {
    const p = z.spieler[id];
    return z.jugend ? kurzName(p) : spielerName(p);
  }
  let aufgabe = $state(false), aufgebendeSeite = $state<Seite | null>(null);
  let laufendA = $state<number | undefined>(0), laufendB = $state<number | undefined>(0);
  let manuell = $state(false);
  type Satz = { gewinner:Seite|null; verlierer:number|undefined; a:number|undefined; b:number|undefined };
  const leer = ():Satz => ({gewinner:null,verlierer:undefined,a:undefined,b:undefined});
  let gespeichert = $state<[number,number][]>([]);
  let bisherA = $derived(gespeichert.filter(([a,b]) => a > b).length);
  let bisherB = $derived(gespeichert.length - bisherA);
  let zeilen = $state<Satz[]>([leer()]);
  let standA = $state<number|undefined>(undefined), standB = $state<number|undefined>(undefined);
  let feste = $derived(k ? festeSaetzeVon(k.einst) : null);
  let bestOf = $derived(k && s ? einstFuer(k,s).bestOf : 3);
  let nurSaetze = $derived(k?.einst.eingabe === 'saetze');
  function punkte(satz: Satz, beide: boolean): [number, number] | null {
    if (beide) {
      return satz.a !== undefined && satz.b !== undefined ? [satz.a, satz.b] : null;
    }
    if (!satz.gewinner || satz.verlierer === undefined || !Number.isInteger(satz.verlierer) || satz.verlierer < 0) return null;
    return satzAusVerliererpunkten(satz.gewinner, satz.verlierer);
  }

  function eingabeartWechseln(beide: boolean) {
    for (const satz of zeilen) {
      const paar = punkte(satz, manuell);
      if (beide) {
        if (paar) {
          [satz.a, satz.b] = paar;
        } else if (satz.gewinner) {
          satz.a = satz.gewinner === 'b' ? satz.verlierer : undefined;
          satz.b = satz.gewinner === 'a' ? satz.verlierer : undefined;
        }
      } else if (paar && !satzFehler(...paar)) {
        satz.gewinner = paar[0] > paar[1] ? 'a' : 'b';
        satz.verlierer = Math.min(...paar);
      } else {
        satz.gewinner = null;
        satz.verlierer = undefined;
      }
    }
    manuell = beide;
  }

  let zwischenstand = $derived.by(() => {
    const stand: [number, number] = [bisherA, bisherB];
    for (const satz of zeilen) {
      const paar = punkte(satz, manuell);
      if (paar && !satzFehler(...paar)) stand[paar[0] > paar[1] ? 0 : 1]++;
    }
    return stand;
  });
  let rueckkehr = $derived(minuten !== undefined && Number.isInteger(minuten) && minuten >= 1 && minuten <= hoechstens
    ? uhrzeitBerlin(jetzt + minuten * 60000) : null);
  let eingabe = $derived.by(() => {
    if (aufgabe && !aufgebendeSeite) return null;
    const zusatz = aufgabe && aufgebendeSeite ? { aufgabe: aufgebendeSeite } : {};
    if (nurSaetze) return standA !== undefined && standB !== undefined && standA >= bisherA && standB >= bisherB ? {...zusatz, stand:[standA,standB] as [number,number]} : null;
    const saetze:[number,number][] = [...gespeichert];
    for (const x of zeilen) {
      if (aufgabe && x === zeilen.at(-1) && (manuell ? x.a === undefined && x.b === undefined : !x.gewinner && x.verlierer === undefined)) continue;
      const paar = punkte(x, manuell);
      if (!paar) return null;
      saetze.push(paar);
    }
    if (aufgabe) {
      if (laufendA === undefined || laufendB === undefined) return null;
      return {...zusatz, saetze, laufend: [laufendA, laufendB] as [number,number]};
    }
    return {saetze};
  });
  let wertung = $derived(k && eingabe ? ergebnisWerten(eingabe,bestOf,k.einst.eingabe,feste) : null);
  let einzelSatz = $derived.by((): [number,number] | null => {
    if (aufgabe || wertung?.ok) return null;
    if (nurSaetze) {
      if (standA === bisherA + 1 && standB === bisherB) return [1,0];
      if (standB === bisherB + 1 && standA === bisherA) return [0,1];
      return null;
    }
    const paar = zeilen.length === 1 ? punkte(zeilen[0]!, manuell) : null;
    return paar && !satzFehler(...paar) ? paar : null;
  });
  let vollbild = $state(false);

  const text = (e:unknown) => e instanceof Error ? e.message : 'Unbekannter Fehler.';
  function neueId() { return 'st-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join(''); }
  async function vollbildAn() {
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); } catch { /* Browser erlaubt ggf. kein Vollbild */ }
    vollbild = !!document.fullscreenElement;
  }
  function neuLaden(voll=false):Promise<void> {
    if(ladevorgang) return voll ? ladevorgang.then(()=>neuLaden(true)) : ladevorgang;
    const akt=station.aktiv;
    if(!akt) return Promise.resolve();
    ladevorgang=(async()=>{
      let cursor=voll?0:seq;
      let liste=voll?[]:[...ereignisse];
      for(let i=0;i<200;i++){
        const a=await api.stationEreignisse(akt.token,akt.turnier,cursor);
        const f=(a.sicht??'')+'|'+(a.filter??'')+'|'+(a.fenster??'');
        if(cursor>0 && filter!==f){cursor=0;liste=[];filter=f;continue;}
        filter=f;
        liste.push(...a.ereignisse.map(e=>ausServer(akt.turnier,e)));
        const bis=a.bis??a.ereignisse.at(-1)?.seq??cursor;
        if(!a.mehr){
          if(station.aktiv?.token===akt.token){ereignisse=liste;seq=bis;bereit=true;}
          return;
        }
        if(bis<=cursor) throw new Error('Turnierstand konnte nicht vollständig geladen werden.');
        cursor=bis;
      }
      throw new Error('Zu viele Einträge. Bitte Turnierleitung informieren.');
    })().catch(e=>{bereit=false;throw e;}).finally(()=>{ladevorgang=null;});
    return ladevorgang;
  }
  /**
   * Der Server kennt den Stationszugang nicht mehr (abgelaufen oder beendet): Die Sperre schützt dann nichts mehr,
   * würde das Gerät aber dauerhaft festhalten – auch für Fragebogen, Auswertung und jede andere Seite.
   * Nur bei dieser ausdrücklichen Antwort des Servers freigeben, nie bei Netzwerkfehlern.
   */
  function zugangUngueltig(e: unknown): boolean {
    if (!(e instanceof ApiFehler) || e.code !== 'nicht_angemeldet' || !station.aktiv) return false;
    // Ohne berechtigte Person beendet: keine automatische Anmeldung des Zentrale-Kontos (auch nicht nach Neuladen)
    zentraleGeheimnisVergessen();
    stationFreigeben();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    if (route.seite === 'station') ersetze('station-beendet');
    void serverLaden(true);
    return true;
  }
  async function aktualisieren() {
    try { await neuLaden(); } catch(e) { if (!zugangUngueltig(e)) fehler=text(e); }
  }
  async function oeffnen(e:SubmitEvent) {
    e.preventDefault(); if(beschaeftigt)return; beschaeftigt=true;fehler='';
    try {
      // Vollbild beim Benutzergesten-Aufruf versuchen, unabhängig von Netzwerkantwort.
      void vollbildAn();
      const a=await api.stationOeffnen(typ==='spielfeld'?{turnier:id,modus:typ,code:freigabe}:{turnier:id,modus:typ,code:freigabe,maxPause:max});
      stationAktivieren(a);freigabe='';ersetze('station/'+id+'/'+typ);
      await neuLaden(true);
    } catch(e) { fehler=text(e); }
    finally{freigabe='';beschaeftigt=false;}
  }
  function zurListe() { aufgabe=false;aufgebendeSeite=null;laufendA=0;laufendB=0;auswahl=null;gespeichert=[];zeilen=[leer()];standA=undefined;standB=undefined;code='';code2='';manuell=false;ergebnisFreigabe=null;zweitePINNoetig=false; }
  function pauseReset(){spieler=null;code='';code2='';minuten=undefined;konto=null;pruefung=null;schritt='start';}
  function pausePrognose(m: number | undefined = minuten) {
    if (!spieler || m === undefined) { pruefung = null; return; }
    const nun = Date.now();
    // Nur beim Wechsel in einen Eingabeschritt rechnen, nicht bei jedem Neuzeichnen.
    pruefung = pausePruefen(z, [spieler], new Date(nun).toISOString(), new Date(nun + m * 60000).toISOString(), new Date(nun).toISOString(), zeitWahl);
  }
  function spielWaehlen(kk:string,ss:string){
    zurListe();fehler='';meldung='';auswahl={k:kk,s:ss};
    gespeichert = [...(z.konkurrenzen[kk]?.spiele[ss]?.stationsSaetze ?? [])];
    if (gespeichert.length) {
      standA = gespeichert.filter(([a,b]) => a > b).length;
      standB = gespeichert.length - standA;
    }
  }
  async function ergebnisPINPruefen(){
    if(!aktiv||!k||!s||!code||beschaeftigt)return;beschaeftigt=true;fehler='';meldung='';ergebnisFreigabe=null;zweitePINNoetig=false;
    try{
      await neuLaden();
      const auth=await api.stationPruefen(aktiv.token,code,'ergebnis');
      if(auth.rolle==='spieler'){
        const seiteA=spielerVon(k,s.a).includes(auth.spieler ?? '');
        const seiteB=spielerVon(k,s.b).includes(auth.spieler ?? '');
        if(!seiteA&&!seiteB&&!auth.darfErgebnis)throw new Error('Diese Spielerkennung gehört nicht zu dieser Partie und hat kein Ergebnisrecht.');
        zweitePINNoetig=seiteA||seiteB;
      }
      ergebnisFreigabe=auth;
    }catch(e){fehler=text(e);ergebnisFreigabe=null;}
    finally{beschaeftigt=false;}
  }
  function spielSeite(person:string, konk:typeof k, spiel:typeof s): 'a'|'b'|null {
    if(!konk||!spiel)return null;
    if(spielerVon(konk,spiel.a).includes(person))return 'a';
    if(spielerVon(konk,spiel.b).includes(person))return 'b';
    return null;
  }
  function zeitWaehlen(m:number){
    eingabe_();fehler='';meldung='';minuten=m;
    // Nach der Kennung (zu lange Pause gewählt) direkt zur Bestätigung
    schritt = spieler ? 'bestaetigen' : 'kennung';
    if (spieler) pausePrognose(m);
  }
  async function pauseKennung(e:SubmitEvent){
    e.preventDefault();if(!aktiv||beschaeftigt)return;beschaeftigt=true;fehler='';meldung='';eingabe_();
    const ende = schritt==='ende-kennung';
    try{
      await neuLaden();
      const a=await api.stationPruefen(aktiv.token,code);
      if(!a.spieler)throw new Error('Für die Pause ist eine Spielerkennung erforderlich.');
      const person=z.spieler[a.spieler];
      if(!person||person.begleitung)throw new Error('Diese Kennung kann hier keine Pause anmelden.');
      const k:StationPausenAntwort={spieler:a.spieler,rest:a.rest??null,gesperrtBis:a.gesperrtBis??null,laeuft:a.laeuft??false};
      if(ende){
        if(!k.laeuft)throw new Error(inPause(z,a.spieler,Date.now())?'Diese Pause hat die Turnierleitung eingetragen. Bitte wende dich dort.':'Für dich läuft gerade keine Pause.');
        spieler=a.spieler;konto=k;schritt='ende-bestaetigen';
        return;
      }
      if(k.laeuft||inPause(z,a.spieler,Date.now()))throw new Error('Du machst bereits Pause. Zum vorzeitigen Ende „Pause beenden“ wählen.');
      if(alleOffenenAufgerufenen(z).some(x=>{const kk=z.konkurrenzen[x.konkurrenz];return !!kk&&(spielerVon(kk,x.a).includes(a.spieler!)||spielerVon(kk,x.b).includes(a.spieler!));}))throw new Error('Du bist bereits aufgerufen. Bitte wende dich an die Turnierleitung.');
      if(k.gesperrtBis)throw new Error('Eine neue Pause ist erst ab '+uhrzeitBerlin(Date.parse(k.gesperrtBis))+' Uhr möglich.');
      if(k.rest!==null&&k.rest<1)throw new Error('Die Pausenzeit für heute ist aufgebraucht. Bitte wende dich an die Turnierleitung.');
      spieler=a.spieler;konto=k;
      if(minuten===undefined||minuten>hoechstens){
        meldung='Heute sind noch '+k.rest+' Minuten Pause möglich. Bitte eine kürzere Pause wählen.';
        minuten=undefined;schritt='zeit';
      }else { schritt='bestaetigen'; pausePrognose(); }
    }catch(e){fehler=text(e);const behalten=minuten;pauseReset();if(!ende&&behalten!==undefined)minuten=behalten;}
    finally{beschaeftigt=false;}
  }
  async function pauseSenden(ende:boolean){
    if(!aktiv||beschaeftigt||!bereit||!spieler)return;beschaeftigt=true;fehler='';meldung='';eingabe_();
    const akt=aktiv, wer=spieler;
    try{
      await neuLaden();
      const nr=neueId();
      let r:StationMeldung;
      if(ende) r={id:nr,seq,ende:true,codeA:code};
      else{
        if(minuten===undefined||!Number.isInteger(minuten)||minuten<1||minuten>hoechstens)throw new Error('Bitte gültige Pausendauer auswählen.');
        r={id:nr,seq,codeA:code,codeB:code,minuten};
      }
      const antwort=await api.stationMelden(akt.token,r);
      await neuLaden(true);
      const warnung=z.warnungen.find(w=>w.ereignis===antwort.id);
      if(warnung)throw new Error(warnung.text);
      if(ende){
        if(inPause(z,wer,Date.now()))throw new Error('Pausenende noch nicht bestätigt. Bitte Turnierleitung informieren.');
        pauseReset();meldung='Pause beendet. Du kannst wieder aufgerufen werden.';
      }else{
        const pause=z.pausen[antwort.spieler];
        if(!pause||!inPause(z,antwort.spieler,Date.now()))throw new Error('Pause noch nicht bestätigt. Bitte Turnierleitung informieren.');
        const rest=pausenKonto(z,antwort.spieler,Date.now()).rest;
        pauseReset();meldung='Pause bestätigt bis '+uhrzeitBerlin(Date.parse(pause))+' Uhr.'+(rest!==null?' Heute noch '+rest+' Minuten Pause möglich.':'');
      }
    }catch(e){fehler=text(e);pauseReset();}
    finally{code='';beschaeftigt=false;}
  }
  async function melden(e:SubmitEvent){
    e.preventDefault();if(!aktiv||beschaeftigt||!bereit)return;beschaeftigt=true;fehler='';meldung='';
    const akt=aktiv;
    const nurEinSatz = (e.submitter as HTMLButtonElement | null)?.value === 'satz';
    try{
      await neuLaden();
      const nr=neueId();
      let r:StationMeldung;
      const ziel=auswahl;
      {
        if(!ziel||!k||!s||!spiele.some(x=>x.konkurrenz===ziel.k&&x.id===ziel.s)||!s.a||!s.b||!eingabe||(nurEinSatz ? !einzelSatz : !wertung?.ok))throw new Error('Spielstand oder Satzpunkte ungültig. Bitte neu auswählen.');
        if ((s.stationsSaetze?.length ?? 0) !== gespeichert.length)
          throw new Error('Ein weiterer Satz wurde gespeichert. Bitte die Partie erneut auswählen.');
        const partie = {id:nr,seq,konkurrenz:ziel.k,spiel:ziel.s,a:s.a,b:s.b};
        if (nurEinSatz && einzelSatz) {
          r = {...partie, nummer:gespeichert.length+1, satz:einzelSatz};
        } else {
          if(!ergebnisFreigabe||!code)throw new Error('Bitte zuerst eine berechtigte Kennung prüfen.');
          const authA=await api.stationPruefen(akt.token,code,'ergebnis');
          if(authA.rolle!==ergebnisFreigabe.rolle)throw new Error('Die erste Kennung hat sich geändert. Bitte erneut prüfen.');
          const seiteA=authA.spieler?spielSeite(authA.spieler,k,s):null;
          if(authA.rolle==='spieler'&&!seiteA&&!authA.darfErgebnis)throw new Error('Diese Spielerkennung darf diese Partie nicht freigeben.');
          let authB:StationPruefenAntwort|null=null, seiteB:'a'|'b'|null=null;
          if(zweitePINNoetig){
            if(!code2)throw new Error('Für eine beteiligte Spielerkennung wird eine zweite berechtigte Kennung benötigt.');
            authB=await api.stationPruefen(akt.token,code2,'ergebnis');
            seiteB=authB.spieler?spielSeite(authB.spieler,k,s):null;
            if(authB.rolle==='spieler'&&((!seiteB&&!authB.darfErgebnis)||(seiteB===seiteA)))throw new Error('Die zweite Spielerkennung muss von der Gegenseite oder von einem Spieler mit Ergebnisrecht stammen.');
            if(authB.rolle==='spieler'&&authA.spieler===authB.spieler)throw new Error('Zwei verschiedene Kennungen sind erforderlich.');
          }else if(authA.rolle==='spieler'&&!authA.darfErgebnis){
            throw new Error('Diese Kennung darf das Ergebnis nicht allein bestätigen.');
          }
          const seiteASpieler=spielerVon(k,s.a), seiteBSpieler=spielerVon(k,s.b);
          let bestaetigtA=seiteASpieler[0], bestaetigtB=seiteBSpieler[0];
          for(const [auth,seite] of [[authA,seiteA],[authB,seiteB]] as const){
            if(auth?.spieler&&seite==='a')bestaetigtA=auth.spieler;
            if(auth?.spieler&&seite==='b')bestaetigtB=auth.spieler;
          }
          if(!bestaetigtA||!bestaetigtB)throw new Error('Die beteiligten Spieler konnten nicht bestimmt werden.');
          r = {...partie, codeA:code, ...(zweitePINNoetig?{codeB:code2}:{}), spielerA:bestaetigtA, spielerB:bestaetigtB, ergebnis:eingabe};
        }
      }
      const antwort=await api.stationMelden(akt.token,r);
      await neuLaden(true);
      const warnung=z.warnungen.find(w=>w.ereignis===antwort.id);
      if(warnung)throw new Error(warnung.text);
      if(typ==='spielfeld'){
        const gespielt=ziel?z.konkurrenzen[ziel.k]?.spiele[ziel.s]:undefined;
        if ('satz' in r) {
          const satz = gespielt?.stationsSaetze?.[r.nummer-1];
          if (!satz || satz[0] !== r.satz[0] || satz[1] !== r.satz[1]) throw new Error('Satz noch nicht bestätigt. Bitte Turnierleitung informieren.');
          zurListe();meldung='Satz '+r.nummer+' gespeichert. Der Tisch bleibt belegt.';
          return;
        }
        if(gespielt?.eintrag?.ereignis!==antwort.id || gespielt.stand!=='bestaetigt')throw new Error('Ergebnis noch nicht bestätigt. Bitte Turnierleitung informieren.');
        zurListe();meldung='Ergebnis bestätigt. Der Tisch ist wieder frei.';
      }
    }catch(e){fehler=text(e);}
    finally{code='';code2='';beschaeftigt=false;}
  }
  function startWaehlen(kk:string, ss:string) { fehler=''; meldung=''; startCode=''; startWahl={k:kk,s:ss}; }
  function startAbbrechen() { startWahl=null; startCode=''; }
  async function starten(e:SubmitEvent){
    e.preventDefault(); if(!aktiv||beschaeftigt||!bereit||!startWahl)return; beschaeftigt=true; fehler=''; meldung='';
    const akt=aktiv, ziel=startWahl;
    try{
      await neuLaden();
      const kk=z.konkurrenzen[ziel.k], sp=kk?.spiele[ziel.s];
      if(!kk||!sp||!sp.a||!sp.b||sp.gestartet||sp.tisch===null) throw new Error('Dieses Spiel ist nicht mehr aufgerufen.');
      const auth=await api.stationPruefen(akt.token,startCode,'start');
      if(auth.rolle==='spieler'&&!auth.darfErgebnis&&!seiteVon(kk,sp,auth.spieler)&&fuehrungVon(kk,sp,auth.spieler).length===0)
        throw new Error('Diese Spielerkennung gehört nicht zu diesem Spiel.');
      const antwort=await api.stationMelden(akt.token,{id:neueId(),seq,konkurrenz:ziel.k,spiel:ziel.s,a:sp.a,b:sp.b,start:true,codeA:startCode});
      await neuLaden(true);
      const warnung=z.warnungen.find(w=>w.ereignis===antwort.id);
      if(warnung) throw new Error(warnung.text);
      if(!z.konkurrenzen[ziel.k]?.spiele[ziel.s]?.gestartet) throw new Error('Start noch nicht bestätigt. Bitte Turnierleitung informieren.');
      meldung=`Spiel an Tisch ${sp.tisch} gestartet. Viel Erfolg!`;
      startAbbrechen();
    }catch(x){fehler=text(x);}
    finally{startCode='';beschaeftigt=false;}
  }
  async function endeAnzeigen() {
    freigabe = '';
    endeFehler = '';
    endeOffen = true;
    await tick();
    ende?.showModal();
  }
  function endeAbbrechen() {
    if (beschaeftigt) return;
    ende?.close();
    endeOffen = false;
    freigabe = '';
    endeFehler = '';
  }
  async function beenden(e: SubmitEvent) {
    e.preventDefault();
    if (!aktiv || beschaeftigt) return;
    beschaeftigt = true;
    endeFehler = '';
    try {
      await api.stationBeenden(aktiv.token, { turnier: aktiv.turnier, code: freigabe });
      ersetze('station-beendet');
      stationFreigeben();
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      window.close();
    } catch (x) {
      if (zugangUngueltig(x)) { ende?.close(); endeOffen = false; return; }
      endeFehler = text(x);
    } finally {
      freigabe = '';
      beschaeftigt = false;
    }
  }
  onMount(()=>{
    const f=()=>vollbild=!!document.fullscreenElement;
    document.addEventListener('fullscreenchange',f);f();
    if(station.aktiv){void aktualisieren();}
    const timer=setInterval(()=>{
      jetzt=Date.now();
      // Kiosk: angefangene Pausen-Eingaben nach 90 Sekunden ohne Bedienung verwerfen (Kennung nicht stehen lassen)
      if(schritt!=='start'&&!beschaeftigt&&jetzt-letzteEingabe>90_000){pauseReset();fehler='';}
      if(station.aktiv&&!beschaeftigt)void aktualisieren();
    },4000);
    return()=>{clearInterval(timer);document.removeEventListener('fullscreenchange',f);code='';};
  });
</script>

<main class="station" data-testid="kiosk">
  <header>
    <div><small>tt-turnier-App · geschützte Eingabestation</small><h1>{typ==='spielfeld'?'Spielfeld':'Pausenraum'}</h1></div>
    {#if aktiv}<button class="zweit" disabled={beschaeftigt} onclick={endeAnzeigen}>Station beenden</button>{/if}
  </header>
  {#if fehler}<p role="alert" class="meldung fehler">{fehler}</p>{/if}
  {#if meldung}<p role="status" class="meldung info">{meldung}</p>{/if}
  {#if !aktiv}
    <form class="karte" onsubmit={oeffnen}>
      <h2>Station freigeben</h2>
      <p>Nur auf einem dafür vorgesehenen Gerät. Die gewöhnlichen Anmeldungen dieses Browsers werden entfernt.</p>
      {#if typ==='pausenraum'}<label>Maximale Pause in Minuten <input type="number" min="1" max="120" required bind:value={max}/></label>{/if}
      <div>
        <label for="station-start-kennung">Leitungs-/Helferkennung</label>
        <PasswortFeld id="station-start-kennung" kennung bind:wert={freigabe} disabled={beschaeftigt} />
      </div>
      <button disabled={beschaeftigt}>Station freigeben</button>
      <a href={linkZu('t/'+id+'/leitstand')}>Zurück zum Turnier</a>
    </form>
  {:else}
    {#if !vollbild}<button class="zweit" onclick={vollbildAn}>Vollbild einschalten</button>{/if}
    {#if endeOffen}
      <dialog bind:this={ende} aria-labelledby="station-ende-titel" oncancel={(e) => { e.preventDefault(); endeAbbrechen(); }}>
        <form onsubmit={beenden}>
          <h2 id="station-ende-titel">Station beenden</h2>
          <p>Nur eine berechtigte Person darf diese Eingabestation beenden.</p>
          <div>
            <label for="station-ende-kennung">Leitungs- oder Helferkennung</label>
            <PasswortFeld id="station-ende-kennung" kennung bind:wert={freigabe} disabled={beschaeftigt} />
          </div>
          {#if endeFehler}<p role="alert" class="meldung fehler">{endeFehler}</p>{/if}
          <div class="paar">
            <button type="submit" class="gefahr" disabled={beschaeftigt}>Station beenden</button>
            <button type="button" class="zweit" onclick={endeAbbrechen} disabled={beschaeftigt}>Abbrechen</button>
          </div>
        </form>
      </dialog>
    {/if}
    {#if !bereit}
      <p role="status">Turnierstand wird geladen. Ohne Serververbindung sind keine Meldungen möglich.</p>
      <button class="zweit" onclick={aktualisieren}>Erneut laden</button>
    {:else if typ==='spielfeld'}
      {#if !auswahl && startWahl}
        {@const sk = z.konkurrenzen[startWahl.k]}
        {@const ss = sk?.spiele[startWahl.s]}
        {#if sk && ss && !ss.gestartet && ss.tisch !== null}
          <form class="karte" onsubmit={starten} data-testid="station-start-form">
            <h2>Tisch {ss.tisch} · Spiel starten</h2>
            <p><strong>{seite(sk, ss.a)}</strong> gegen <strong>{seite(sk, ss.b)}</strong><br><small>{ortText(ss)}</small></p>
            <div>
              <label for="station-start-code">Kennung eines Spielers dieses Spiels, eines Helfers oder der Turnierleitung</label>
              <PasswortFeld id="station-start-code" kennung bind:wert={startCode} disabled={beschaeftigt} />
            </div>
            <div class="paar">
              <button disabled={beschaeftigt||!/^\d{3} ?\d{3}$/.test(startCode)} data-testid="station-start-senden">Spiel starten</button>
              <button type="button" class="zweit" disabled={beschaeftigt} onclick={startAbbrechen}>Abbrechen</button>
            </div>
          </form>
        {:else}<p>Dieses Spiel ist nicht mehr aufgerufen.</p><button onclick={startAbbrechen}>Zur Übersicht</button>{/if}
      {:else if !auswahl}
        <h2>Aufgerufene Spiele</h2>
        {#if !aufgerufen.length}<p>Derzeit sind keine Spiele aufgerufen.</p>{/if}
        <div class="spiele" data-testid="station-aufgerufen">
          {#each aufgerufen as x (x.konkurrenz+'|'+x.id)}
            <button type="button" class="spiel aufruf" onclick={()=>startWaehlen(x.konkurrenz,x.id)} data-testid="station-start-{x.id}">
              <strong>Tisch {x.tisch}</strong>{#if x.nummer}<small>Spiel {spielNummer(x)}</small>{/if}<small>{z.konkurrenzen[x.konkurrenz]?.einst.name}</small>
              <span>{seite(z.konkurrenzen[x.konkurrenz]!, x.a)}</span><span>gegen</span><span>{seite(z.konkurrenzen[x.konkurrenz]!, x.b)}</span>
              <b class="start-knopf">Spiel starten ▶</b>
            </button>
          {/each}
        </div>
        <h2>Laufende Spiele</h2>
        {#if !spiele.length}<p>Derzeit keine laufenden Einzel- oder Doppelspiele.</p>{/if}
        <div class="spiele">
          {#each spiele as x (x.konkurrenz+'|'+x.id)}
            <button type="button" class="spiel" onclick={()=>spielWaehlen(x.konkurrenz,x.id)}>
              <strong>Tisch {x.tisch}</strong>{#if x.nummer}<small>Spiel {spielNummer(x)}</small>{/if}
              {#if x.stationsSaetze?.length}<small>{x.stationsSaetze.length} {x.stationsSaetze.length===1?'Satz gespeichert':'Sätze gespeichert'}</small>{/if}<small>{z.konkurrenzen[x.konkurrenz]?.einst.name}</small>
              <span>{nameLang(z,x.a,z.konkurrenzen[x.konkurrenz])}</span><span>gegen</span><span>{nameLang(z,x.b,z.konkurrenzen[x.konkurrenz])}</span>
            </button>
          {/each}
        </div>
      {:else if k && s && spiele.some(x => x.konkurrenz === k?.id && x.id === s?.id)}
        <form class="karte punkteeingabe" onsubmit={melden}>
          <div class="partie-kopf">
            <h2>Tisch {s.tisch ?? '–'} · {k.einst.name}{#if s.nummer} · Spiel {spielNummer(s)}{/if}</h2>
            <button type="button" class="zweit" disabled={beschaeftigt} onclick={zurListe}>Andere Partie auswählen</button>
          </div>
          <div class="anzeige" role="group" aria-label="Satzstand">
            <strong>{nameLang(z,s.a,k)}</strong>
            <div><small>Satzstand</small><b>{nurSaetze ? standA ?? '–' : zwischenstand[0]} : {nurSaetze ? standB ?? '–' : zwischenstand[1]}</b></div>
            <strong>{nameLang(z,s.b,k)}</strong>
          </div>
          {#if gespeichert.length && !nurSaetze}
            <p>Gespeicherte Sätze: {gespeichert.map(p => p.join(' : ')).join(' · ')}</p>
          {/if}
          <label class="umschalter"><input type="checkbox" disabled={beschaeftigt} bind:checked={aufgabe}/> Aufgabe während des Spiels</label>
          {#if aufgabe}
            <fieldset><legend>Wer gibt auf?</legend><div class="paar">
              {#each (['a', 'b'] as const) as seite}
                <button type="button" class="zweit" class:gewinner={aufgebendeSeite===seite} aria-pressed={aufgebendeSeite===seite} disabled={beschaeftigt} onclick={()=>aufgebendeSeite=seite}>{nameLang(z,s[seite],k)} gibt auf</button>
              {/each}
            </div></fieldset>
          {/if}
          {#if nurSaetze}
            <StationPunkte beschriftung="Satzstand eingeben" werte={[standA, standB]} seiten={[nameLang(z, s.a, k), nameLang(z, s.b, k)]}
              satzstand disabled={beschaeftigt} waehlen={(i, wert) => { if (i === 0) standA = wert; else standB = wert; }} />
          {:else}
            <label class="umschalter"><input type="checkbox" disabled={beschaeftigt} checked={manuell} onchange={(e) => eingabeartWechseln(e.currentTarget.checked)}/> Beide Punktzahlen eingeben</label>
            <p>{aufgabe?'Hier nur beendete Sätze erfassen. Den laufenden Satz unten eintragen.':manuell?'Punkte beider Spieler pro Satz eingeben.':'Pro Satz Gewinner antippen und die Punkte des Verlierers eingeben.'}</p>
            {#each zeilen as x,i}
              <fieldset><legend>Satz {gespeichert.length+i+1}</legend>
                {#if manuell}
                  <StationPunkte beschriftung="Beide Punktzahlen" werte={[x.a, x.b]} seiten={[nameLang(z, s.a, k), nameLang(z, s.b, k)]}
                    disabled={beschaeftigt} waehlen={(seite, wert) => { if (seite === 0) x.a = wert; else x.b = wert; }} />
                {:else}
                  <div class="paar">
                    <button type="button" class="zweit" class:gewinner={x.gewinner==='a'} disabled={beschaeftigt} aria-pressed={x.gewinner==='a'} onclick={()=>x.gewinner='a'}>{nameLang(z,s.a,k)} gewinnt</button>
                    <button type="button" class="zweit" class:gewinner={x.gewinner==='b'} disabled={beschaeftigt} aria-pressed={x.gewinner==='b'} onclick={()=>x.gewinner='b'}>{nameLang(z,s.b,k)} gewinnt</button>
                  </div>
                  <StationPunkte beschriftung="Verliererpunkte" werte={[x.verlierer]} disabled={beschaeftigt} waehlen={(_, wert) => (x.verlierer = wert)} />
                  {#if x.gewinner && x.verlierer!==undefined && x.verlierer>=0}<strong>{satzAusVerliererpunkten(x.gewinner,x.verlierer).join(' : ')}</strong>{/if}
                {/if}
              </fieldset>
            {/each}
            <div class="paar">
              <button type="button" class="zweit" disabled={beschaeftigt||zeilen.length+gespeichert.length>=(feste??bestOf)||(!aufgabe && !!wertung?.ok)} onclick={()=>zeilen.push(leer())}>Weiterer Satz</button>
              <button type="button" class="zweit" disabled={beschaeftigt||zeilen.length===1} onclick={()=>zeilen.pop()}>Letzten Satz entfernen</button>
            </div>
          {/if}
          {#if aufgabe && !nurSaetze}
            <fieldset>
              <legend>Punkte im laufenden Satz</legend>
              <StationPunkte beschriftung="Beide Punktzahlen" werte={[laufendA, laufendB]} seiten={[nameLang(z, s.a, k), nameLang(z, s.b, k)]}
                disabled={beschaeftigt} waehlen={(seite, wert) => { if (seite === 0) laufendA = wert; else laufendB = wert; }} />
            </fieldset>
          {/if}
          {#if wertung?.ok}<p class="meldung info">{aufgabe ? "Wertung nach Aufgabe" : "Satzstand"}: {wertung.ergebnis.satzA} : {wertung.ergebnis.satzB}</p>{:else if wertung}<p class="leise">{wertung.fehler}</p>{/if}
          {#if wertung?.ok}
          <div class="paar">
            <label>Kennung Spieler/Helfer/Turnierleitung <input type="password" inputmode="numeric" pattern={'[0-9]{3} ?[0-9]{3}'} autocomplete="off" required disabled={beschaeftigt} bind:value={code} oninput={()=>{ergebnisFreigabe=null;zweitePINNoetig=false;code2='';}}/></label>
            {#if !ergebnisFreigabe}<button type="button" class="zweit" disabled={beschaeftigt||!/^\d{3} ?\d{3}$/.test(code)} onclick={ergebnisPINPruefen}>Kennung prüfen</button>
            {:else if zweitePINNoetig}<label>Kennung zweite Spielseite oder anderer berechtigter Helfer / Turnierleitung <input type="password" inputmode="numeric" pattern={'[0-9]{3} ?[0-9]{3}'} autocomplete="off" required disabled={beschaeftigt} bind:value={code2}/></label>
            {:else}<p class="meldung info">Kennung berechtigt zur alleinigen Ergebnisfreigabe.</p>{/if}
          </div>
          {/if}
          {#if !aufgabe && !wertung?.ok}
            <button type="submit" value="satz" disabled={beschaeftigt||!einzelSatz||!bereit}>Satz {gespeichert.length+1} speichern</button>
          {/if}
          <button disabled={beschaeftigt||!wertung?.ok||!bereit||!ergebnisFreigabe||(zweitePINNoetig&&!/^\d{3} ?\d{3}$/.test(code2))}>Ergebnis verbindlich bestätigen</button>
        </form>
      {:else}<p>Dieses Spiel ist nicht mehr verfügbar.</p><button onclick={zurListe}>Zur Spieleliste</button>{/if}
    {:else}
      <!-- Pausenraum ab 08.12.2026: großer Knopf, darunter immer die nächsten Spiele -->
      {#if schritt==='start'}
        <section class="pause-start" aria-label="Pause">
          <button type="button" class="gross" disabled={beschaeftigt} onclick={()=>{eingabe_();fehler='';meldung='';minuten=undefined;schritt='zeit';}} data-testid="kiosk-pause-anmelden">Pause anmelden</button>
          <button type="button" class="zweit" disabled={beschaeftigt} onclick={()=>{eingabe_();fehler='';meldung='';schritt='ende-kennung';}} data-testid="kiosk-pause-beenden">Pause beenden</button>
          <p class="leise">Höchstens {begrenzung} Minuten je Pause{#if z.pauseKontingent}, {z.pauseKontingent} Minuten je Tag{/if}{#if z.pauseSperre}, danach {z.pauseSperre} Minuten bis zur nächsten Pause{/if}. Gilt nur für hier angemeldete Pausen – Wartezeit zwischen den Spielen zählt nicht.</p>
        </section>
      {:else if schritt==='zeit'}
        <section class="karte" aria-labelledby="pz-titel">
          <h2 id="pz-titel">{spieler ? seiteSpieler(spieler) + ' – ' : ''}Wie lange?</h2>
          <div class="zeiten">{#each zeitWahl as m (m)}<button type="button" class="zweit" disabled={beschaeftigt} onclick={()=>zeitWaehlen(m)} data-testid="kiosk-zeit-{m}">{m} Min.</button>{/each}</div>
          <button type="button" class="zweit" disabled={beschaeftigt} onclick={pauseReset}>Abbrechen</button>
        </section>
      {:else if schritt==='kennung'||schritt==='ende-kennung'}
        <form class="karte" onsubmit={pauseKennung}>
          <h2>{schritt==='kennung' ? `Pause ${minuten} Minuten` : 'Pause beenden'}</h2>
          <label>Deine Spielerkennung <input type="password" inputmode="numeric" pattern={'[0-9]{3} ?[0-9]{3}'} autocomplete="off" required disabled={beschaeftigt} bind:value={code} oninput={eingabe_} data-testid="kiosk-kennung"/></label>
          <div class="paar">
            <button disabled={beschaeftigt} data-testid="kiosk-weiter">Weiter</button>
            <button type="button" class="zweit" disabled={beschaeftigt} onclick={pauseReset}>Abbrechen</button>
          </div>
        </form>
      {:else if spieler}
        <section class="karte bestaetigung" aria-labelledby="pb-titel">
          <h2 id="pb-titel">{seiteSpieler(spieler)}</h2>
          {#if schritt==='bestaetigen'}
            <p class="rueckkehr">{minuten} Minuten Pause – zurück um <strong>{rueckkehr} Uhr</strong></p>
            {#if konto?.rest != null}<p class="leise">Heute danach noch {Math.max(0, konto.rest - (minuten ?? 0))} Minuten Pause möglich.</p>{/if}
            {#if pruefung?.betroffen && pruefung.naechstesSpiel}
              {@const p = pruefung}
              {@const n = pruefung.naechstesSpiel}
              {@const uhr = uhrzeitBerlin(Date.parse(n.startVoraussichtlich))}
              <div class="pause-prognose {p.stocken ? 'warn' : 'neutral'}" role={p.stocken ? 'alert' : 'status'} data-testid={p.stocken ? 'pause-hinweis-stocken' : 'pause-hinweis'}>
                <div class="pause-prognose-text">
                  {#if p.stocken}<span class="warn-symbol" aria-hidden="true">!</span>{/if}
                  <p>{p.stocken ? T.pausePruefung.stockenDu(uhr, p.verzoegerungMin ?? 0) : T.pausePruefung.infoDu(uhr, n.konkurrenz)}</p>
                </div>
                <Hilfe text={T.pausePruefung.hilfe} label={T.pausePruefung.hilfeLabel} />
              </div>
              {#if p.laengsteOhneKollision !== undefined}<button type="button" class="zweit pause-kuerzer" disabled={beschaeftigt} onclick={()=>zeitWaehlen(p.laengsteOhneKollision!)} data-testid="pause-kuerzer">{T.pausePruefung.kuerzer(p.laengsteOhneKollision)}</button>{/if}
            {/if}
            <div class="paar">
              <button disabled={beschaeftigt||!rueckkehr} onclick={()=>pauseSenden(false)} data-testid="kiosk-bestaetigen">Pause bestätigen</button>
              <button type="button" class="zweit" disabled={beschaeftigt} onclick={()=>{eingabe_();schritt='zeit';}}>Andere Dauer</button>
            </div>
          {:else}
            {@const bis = z.pausen[spieler]}
            <p>Pause bis {bis ? uhrzeitBerlin(Date.parse(bis)) : '–'} Uhr jetzt beenden?</p>
            <div class="paar">
              <button class="ok" disabled={beschaeftigt} onclick={()=>pauseSenden(true)} data-testid="kiosk-ende-bestaetigen">Pause jetzt beenden</button>
            </div>
          {/if}
          <button type="button" class="zweit" disabled={beschaeftigt} onclick={pauseReset}>Abbrechen</button>
        </section>
      {/if}
      <section class="naechste" aria-labelledby="ns-titel" data-testid="kiosk-naechste">
        {#if aufgerufen.length}
          <h2>Jetzt aufgerufen</h2>
          <ul class="spielraster">
            {#each aufgerufen as x (x.konkurrenz+'|'+x.id)}
              {@const kk = z.konkurrenzen[x.konkurrenz]!}
              <li class="aufgerufen"><strong class="tisch">Tisch {x.tisch}</strong><span>{seite(kk,x.a)}</span><span class="gegen">gegen</span><span>{seite(kk,x.b)}</span><small>{ortText(x)}</small></li>
            {/each}
          </ul>
        {/if}
        <h2 id="ns-titel">Als Nächstes</h2>
        {#if !naechste.length}<p>Zurzeit stehen keine weiteren Spiele an.</p>{/if}
        <ol class="spielraster">
          {#each naechste as a, i (a.spiel.konkurrenz+'|'+a.spiel.id)}
            {@const kk = z.konkurrenzen[a.spiel.konkurrenz]!}
            <li class:wartet={!a.bereit}><span class="nr" aria-hidden="true">{i+1}</span><span>{seite(kk,a.spiel.a)}</span><span class="gegen">gegen</span><span>{seite(kk,a.spiel.b)}</span><small>{ortText(a.spiel)}{#if a.spiel.plan?.tisch} · Tisch {a.spiel.plan.tisch}{/if}{#if a.ab} · ab {a.ab} Uhr{/if}</small></li>
          {/each}
        </ol>
      </section>
    {/if}
  {/if}
</main>
<style>
  .station{max-width:1050px;margin:0 auto;padding:clamp(.65rem,2vw,1.5rem);min-height:100dvh;}
  header{display:flex;align-items:center;justify-content:space-between;gap:.8rem;flex-wrap:wrap;padding:1rem;background:#18364f;color:white;border-radius:.65rem;margin-bottom:1rem;}
  header h1{margin:.2rem 0 0;color:inherit;}header small{color:#dbeafe;}
  .station button,.station input{min-height:48px;max-width:100%;font-size:1.05rem;}
  dialog{width:min(28rem, calc(100% - 24px));border:1px solid var(--linie);border-radius:.65rem;background:var(--flaeche);color:var(--text);padding:1rem;}
  dialog::backdrop{background:#0009;}
  dialog form{margin:0;}
  input,form{min-width:0;}
  form{display:grid;gap:1rem;margin-top:1rem;}label{display:grid;gap:.3rem;min-width:0;}
  input{width:100%;min-width:0;}
  fieldset{min-width:0;border:1px solid var(--linie,#b8c2ca);border-radius:.5rem;padding:.7rem;display:grid;gap:.6rem;}
  .paar,.zeiten,.spiele{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.65rem;align-items:start;}
  .spiele{grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));}
  .spiel{display:grid;gap:.35rem;text-align:center;padding:1rem;overflow-wrap:anywhere;min-height:8rem;}
  .anzeige{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:.6rem;text-align:center;padding:1rem .65rem;background:#18364f;color:white;border-radius:.5rem;}
  .anzeige strong{overflow-wrap:anywhere;min-width:0;}
  .anzeige b{display:block;font-variant-numeric:tabular-nums;font-size:clamp(1.6rem,5vw,3rem);line-height:1.2;}
  .punkteeingabe{gap:.45rem;margin-top:.55rem;padding:clamp(.45rem,1.3vw,.9rem);}
  .punkteeingabe p,.punkteeingabe h2{margin:0;}
  .punkteeingabe fieldset{margin:0;padding:.3rem;gap:.3rem;}
  .punkteeingabe .anzeige{padding:.35rem;}
  .partie-kopf{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.35rem;}
  .zeiten button{min-height:60px;font-size:1.25rem;}
  .rueckkehr{margin:0;font-variant-numeric:tabular-nums;}
  .spiel small{font-weight:normal;}
  .spiel.aufruf{border:2px solid #176a45;}
  .start-knopf{display:block;margin-top:.2rem;padding:.55rem;border-radius:.4rem;background:#176a45;color:#fff;min-height:44px;}
  .gewinner{background:#176a45!important;color:#fff!important;border-color:#176a45!important;}
  .pause-start{display:grid;gap:.75rem;margin:1rem 0;}
  .pause-start .gross{min-height:6rem;font-size:clamp(1.6rem,4vw,2.4rem);font-weight:800;}
  .pause-start p{margin:0;}
  .bestaetigung .rueckkehr{font-size:1.3rem;}
  .pause-prognose{display:flex;align-items:flex-start;justify-content:space-between;gap:.65rem;padding:.75rem;margin:0 0 .75rem;border:2px solid var(--linie,#94a3b8);border-radius:.5rem;background:var(--flaeche,#fff);color:var(--text,#0f172a);}
  .pause-prognose.warn{border-color:var(--orange-text,#9a3412);background:color-mix(in srgb,var(--orange-text,#9a3412) 8%,transparent);color:var(--orange-text,#9a3412);}
  .pause-prognose p{margin:0;overflow-wrap:anywhere;}
  .pause-prognose-text{display:flex;align-items:flex-start;gap:.55rem;min-width:0;}
  .warn-symbol{display:inline-flex;align-items:center;justify-content:center;flex:none;width:1.6rem;height:1.6rem;border:2px solid currentColor;border-radius:50%;font-weight:900;}
  .pause-kuerzer{width:100%;margin-top:.5rem;}
  .naechste h2{margin:1.2rem 0 .5rem;}
  .spielraster{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr));gap:.5rem;}
  .spielraster li{display:grid;gap:.1rem;border:1px solid var(--linie,#b8c2ca);border-radius:.5rem;padding:.5rem .65rem;font-size:1.1rem;overflow-wrap:anywhere;min-width:0;position:relative;}
  .spielraster li .gegen,.spielraster small{color:var(--leise);font-size:.9rem;}
  .spielraster li .nr{position:absolute;top:.35rem;right:.5rem;font-weight:800;color:var(--leise);font-variant-numeric:tabular-nums;}
  .spielraster li.aufgerufen{background:#fef3c7;border-color:#ca8a04;color:#1c1917;}
  .spielraster li.aufgerufen .gegen,.spielraster li.aufgerufen small{color:#44403c;}
  .spielraster .tisch{font-size:1.25rem;}
  .spielraster li.wartet{opacity:.75;}
  .umschalter{display:flex;align-items:center;gap:.5rem;}.umschalter input{width:auto;min-height:24px;}
  @media(max-width:380px){.paar{grid-template-columns:1fr;}}
</style>
