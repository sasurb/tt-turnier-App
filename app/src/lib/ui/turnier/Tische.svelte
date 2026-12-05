<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { ART } from '@shared/protokoll';
  import { spielNummer } from '../../engine/abfragen';
  import { T } from '../../texte';
  import { anstehendeSpiele, beschaeftigt, fehlendeCheckins, freierTisch, name, rundeVon, tischeNachPlan, tische, verliererAmTisch } from '../../engine/abfragen';
  import { autoNochAmTisch, autoSchreiben, geraetAendern, geraetVon } from '../../automatik.svelte';
  import { spielerName, uhrzeitText, type Spiel } from '../../engine/modell';
  import { gelernteSatzMinuten, zeitplanGedrosselt, zeitplanSofort } from '../../engine/zeitplan';
  import { inPause, spielerVon, type TurnierZustand } from '../../engine/zustand';
  import { Ansager, ansageText, aufrufeVon, neueAufrufe, type AufrufGeraet } from '../../ansage';
  import { tischAnzeigen, type TischAnzeige } from '../../engine/tischanzeige';
  import Hilfe from '../Hilfe.svelte';
  import { mindestpauseWahl } from '../../spielerliste';
  import TischFlaeche from './TischFlaeche.svelte';
  import SpielstartDialog from './SpielstartDialog.svelte';
  import { kassenZeile, startgeldKassiert } from '../../engine/kasse';

  /**
   * Tische und Spielaufruf. Leitung und Helfer rufen Spiele an freie Tische, wählen einen
   * Schiedsrichter und sperren Tische; alle anderen sehen nur, was gerade läuft und was als Nächstes kommt.
   * Auf Wunsch belegt das Gerät freie Tische selbst und sagt Aufrufe an.
   */
  let {
    z,
    turnierId,
    leitung = false,
    kassenRecht = false,
    schiriHelfer = [],
    ich = null,
    darfAufrufen,
    mitSchiri,
    eintragen,
    oeffnen,
  }: {
    z: TurnierZustand;
    turnierId: string;
    leitung?: boolean;
    kassenRecht?: boolean;
    schiriHelfer?: string[];
    /** Spieler mit Helfer-Recht: eigene Spiele werden nicht automatisch aufgerufen */
    ich?: string | null;
    darfAufrufen: boolean;
    /** Schiedsrichter-Namen nur für Angemeldete, nicht für Zuschauer (Datenminimierung) */
    mitSchiri: boolean;
    eintragen: (art: string, d: Record<string, unknown>, opt?: { still?: boolean }) => Promise<unknown>;
    oeffnen: (s: Spiel) => void;
  } = $props();

  let jetzt = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (jetzt = Date.now()), 15_000);
    return () => clearInterval(t);
  });

  // ab 0.23 in der Reihenfolge des Hallenplans (Lücken entfallen hier)
  const liste = $derived(tischeNachPlan(z));
  const naechste = $derived(anstehendeSpiele(z, jetzt));
  const frei = $derived(freierTisch(z));
  const belegt = $derived(beschaeftigt(z));

  let aufruf = $state<{ spiel: Spiel; tisch: number; tisch2: number; schiri: string; schiriName: string } | null>(null);
  /** Mannschaft, die laut Einstellung an zwei Tischen spielt */
  function zweiTische(s: Spiel): boolean {
    const k = z.konkurrenzen[s.konkurrenz];
    return !!k && k.einst.art === 'mannschaft' && k.einst.zweiTische;
  }
  const freieTische = $derived(liste.filter((t) => !t.spiel && !t.gesperrt).map((t) => t.nr));
  let fehler = $state('');

  /* ---------- Grafische Tischübersicht (V-010) ---------- */
  const anzeigen = $derived(tischAnzeigen(z, liste, jetzt));
  /** Tisch, dessen Funktionsauswahl offen ist */
  let auswahl = $state<number | null>(null);
  let auswahlDialog: HTMLDialogElement | undefined = $state();
  const gewaehlt = $derived(auswahl === null ? null : (anzeigen.find((a) => a.nr === auswahl) ?? null));
  $effect(() => {
    if (gewaehlt && auswahlDialog && !auswahlDialog.open) auswahlDialog.showModal();
  });
  function schliessen() {
    auswahlDialog?.close();
    auswahl = null;
  }
  function tischLabel(a: TischAnzeige): string {
    if (a.spiel) return T.tische.tischLabel(a.nr, name(z, a.spiel.a), name(z, a.spiel.b));
    if (a.zustand === 'gesperrt') return T.tische.tischGesperrtLabel(a.nr);
    if (a.zuletzt && !darfAufrufen) return `${T.tische.tischFreiLabel(a.nr)} · ${T.tische.letztesAnsehen}`;
    return T.tische.tischFreiLabel(a.nr);
  }
  /**
   * Was Antippen eines Tisches tut. Leitung/Helfer: Auswahl der Funktionen. Alle anderen: das Spiel öffnen
   * (Spielinformationen; beim eigenen Spiel Ergebnis eintragen oder bestätigen). Rechte prüft weiterhin
   * der Ergebnisdialog bzw. der Server – hier wird nur angeboten, was die Rolle darf.
   */
  function aktionFuer(a: TischAnzeige): (() => void) | null {
    const s = a.spiel ?? a.zuletzt;
    if (darfAufrufen && (a.zustand !== 'gesperrt' || leitung)) return () => (auswahl = a.nr);
    if (s && a.zustand !== 'gesperrt') return () => oeffnen(s);
    return null;
  }
  function leerText(a: TischAnzeige): string | null {
    if (a.zustand === 'gesperrt') return null;
    return darfAufrufen && naechste.length ? T.tische.aufrufTitel : a.zuletzt && !darfAufrufen ? T.tische.letztesAnsehen : '';
  }

  let autoFrage = $state<Spiel[]>([]);
  let autoHinweis = $state('');
  function autoVergessen() {
    autoFrage = [];
    autoSchreiben(turnierId, []);
  }
  async function autoZuruecknehmen() {
    const liste = autoFrage;
    autoFrage = [];
    autoSchreiben(turnierId, []);
    for (const s of liste) await eintragen(ART.spielAufrufZurueck, { konkurrenz: s.konkurrenz, spiel: s.id });
    autoHinweis = T.tische.autoZurueckGemacht(liste.length);
  }

  function ort(s: Spiel) {
    const k = z.konkurrenzen[s.konkurrenz]!;
    return `${k.einst.name} · ${rundeVon(k, s)}`;
  }
  function minuten(t: string | null) {
    return t ? Math.max(0, Math.floor((jetzt - Date.parse(t)) / 60000)) : 0;
  }
  function beteiligte(s: Spiel) {
    const k = z.konkurrenzen[s.konkurrenz]!;
    return [...spielerVon(k, s.a), ...spielerVon(k, s.b)];
  }
  /** Schiedsrichter-Vorschläge: Spieler, die gerade weder spielen noch pfeifen (und nicht im Spiel) */
  function schiriVorschlaege(s: Spiel) {
    const b = beteiligte(s);
    return z.spielerReihe.filter((id) => !belegt.has(id) && !b.includes(id) && !inPause(z, id, Date.now()));
  }
  function schiriVerlierer(s: Spiel, tisch: number) {
    const v = verliererAmTisch(z, tisch, beteiligte(s));
    return v && schiriVorschlaege(s).includes(v) ? v : null;
  }
  function vorbereiten(s: Spiel, tisch?: number) {
    fehler = '';
    const t = tisch ?? frei ?? 0;
    const v = t ? schiriVerlierer(s, t) : null;
    aufruf = { spiel: s, tisch: t, tisch2: zweiTische(s) ? (freieTische.find((x) => x !== t) ?? 0) : 0, schiri: v ?? '', schiriName: '' };
  }
  const verlierer = $derived(aufruf && aufruf.tisch ? schiriVerlierer(aufruf.spiel, aufruf.tisch) : null);
  async function aufrufen(e: SubmitEvent) {
    e.preventDefault();
    if (!aufruf || !aufruf.tisch) return;
    const helfer = aufruf.schiri.startsWith('_helfer:') ? aufruf.schiri.slice('_helfer:'.length) : '';
    const schiri = aufruf.schiri === '_name' ? (aufruf.schiriName.trim() ? { name: aufruf.schiriName.trim() } : null) : helfer ? { name: helfer } : aufruf.schiri ? { spieler: aufruf.schiri } : null;
    if (schiri && 'spieler' in schiri && schiri.spieler && !schiriVorschlaege(aufruf.spiel).includes(schiri.spieler)) {
      fehler = 'Der ausgewählte Schiedsrichter ist inzwischen beschäftigt oder in Pause. Bitte wähle eine andere Person.';
      return;
    }
    try {
      const t2 = zweiTische(aufruf.spiel) && aufruf.tisch2 && aufruf.tisch2 !== aufruf.tisch ? { tisch2: aufruf.tisch2 } : {};
      await eintragen(ART.spielAufgerufen, { konkurrenz: aufruf.spiel.konkurrenz, spiel: aufruf.spiel.id, tisch: aufruf.tisch, ...t2, ...(schiri ? { schiri } : {}) });
      aufruf = null;
    } catch (x) {
      fehler = x instanceof Error ? x.message : String(x);
    }
  }
  async function wechseln(s: Spiel, bisher: number, ziel: number) {
    if (!darfAufrufen || !freieTische.includes(ziel)) return;
    await eintragen(ART.spielAufgerufen, {
      konkurrenz: s.konkurrenz, spiel: s.id, tisch: s.tisch === bisher ? ziel : s.tisch,
      tisch2: s.tisch2 === bisher ? ziel : s.tisch2, schiri: s.schiri,
    });
  }
  async function zurueck(s: Spiel) {
    await eintragen(ART.spielAufrufZurueck, { konkurrenz: s.konkurrenz, spiel: s.id });
  }
  async function sperren(nr: number, gesperrt: boolean) {
    await eintragen(ART.tischGesperrt, { nr, gesperrt });
  }
  async function pauseSetzen(min: number) {
    await eintragen(ART.turnierDaten, { pause: min });
  }
  /** Ab 0.21: Tischzahl auch im laufenden Turnier (wegfallende Tische mit Spiel bleiben bis zum Spielende) */
  const tischZahl = $derived(z.tische ?? liste.length);
  async function tischeSetzen(n: number) {
    if (n >= 1 && n <= 200) await eintragen(ART.turnierDaten, { tische: n });
  }

  /* ---------- Einstellungen am Gerät: Ansage und automatisch belegen ---------- */
  const geraet = $derived(geraetVon(turnierId));
  function geraetSetzen(neu: Partial<AufrufGeraet>) {
    const vorher = geraet.automatisch;
    geraetAendern(turnierId, neu);
    // Automatik aus: Laufende Spiele bleiben, es kommen nur keine neuen. Versehentlich eingeschaltet? Dann
    // lassen sich die automatisch aufgerufenen Spiele ohne Ergebnis hier wieder zurücknehmen.
    if (vorher && neu.automatisch === false) {
      autoHinweis = '';
      autoFrage = autoNochAmTisch(turnierId, z);
      if (!autoFrage.length) autoSchreiben(turnierId, []);
    } else if (!vorher && neu.automatisch === true) {
      autoHinweis = '';
      autoFrage = [];
      autoSchreiben(turnierId, []);
    }
  }

  const ansager = new Ansager();
  let tonBereit = $state(false);
  let keineStimme = $state(false);
  const bekannt = new Set<string>();
  async function ansageEin(an: boolean) {
    geraetSetzen({ ansage: an });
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

  /* ---------- Zeitplan ---------- */
  // Gedrosselt: bei großen Turnieren nicht bei jedem Eintrag neu rechnen (siehe zeitplanGedrosselt)
  // svelte-ignore state_referenced_locally
  let plan = $state.raw(zeitplanSofort(z, jetzt));
  $effect(() => {
    const zz = z;
    const jj = jetzt;
    zeitplanGedrosselt(zz, jj, (p) => (plan = p));
  });
  const gelernt = $derived(gelernteSatzMinuten(z));
  const offeneKonkurrenzen = $derived(z.konkurrenzReihe.filter((id) => plan.konkurrenzEnde.get(id) !== null));
  function planName(e: { spiel: string | null; konkurrenz: string; titel: string }): string {
    const k = z.konkurrenzen[e.konkurrenz]!;
    const s = e.spiel ? k.spiele[e.spiel] : undefined;
    if (!s) return `${k.einst.name} · ${e.titel} (${T.tische.spaeter})`;
    return `${s.a ? name(z, s.a) : '?'} – ${s.b ? name(z, s.b) : '?'}`;
  }
  async function zeitplanSetzen(d: Record<string, unknown>) {
    await eintragen(ART.turnierDaten, d);
  }
  /** Vorgeplantes Spiel für einen Tisch (noch nicht aufgerufen) */
  function geplantFuer(nr: number): Spiel | null {
    return naechste.find((a) => a.spiel.plan?.tisch === nr)?.spiel ?? null;
  }

  /* ---------- Vorplanen (Dialog) ---------- */
  let planen = $state<{ spiel: Spiel; tisch: string; zeit: string } | null>(null);
  function planenOeffnen(s: Spiel) {
    planen = { spiel: s, tisch: s.plan?.tisch ? String(s.plan.tisch) : '', zeit: s.plan?.zeit ?? '' };
  }
  async function planSpeichern(e: SubmitEvent) {
    e.preventDefault();
    if (!planen) return;
    const tisch = planen.tisch ? Number(planen.tisch) : null;
    const zeit = /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(planen.zeit) ? planen.zeit : null;
    await eintragen(ART.spielGeplant, { konkurrenz: planen.spiel.konkurrenz, spiel: planen.spiel.id, tisch, zeit });
    planen = null;
  }
  async function planAufheben() {
    if (!planen) return;
    await eintragen(ART.spielGeplant, { konkurrenz: planen.spiel.konkurrenz, spiel: planen.spiel.id, tisch: null, zeit: null });
    planen = null;
  }

  /* ---------- Ziehen auf einen Tisch (Finger, Maus, Stift) ---------- */
  let ziehen = $state<{ spiel: Spiel; pointerId: number; x: number; y: number; ziel: number | null } | null>(null);
  let ablageHinweis = $state('');
  function zielUnter(x: number, y: number): number | null {
    const el = document.elementFromPoint(x, y)?.closest('[data-tisch]') as HTMLElement | null;
    return el ? Number(el.dataset.tisch) : null;
  }
  function griffRunter(e: PointerEvent, s: Spiel) {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* ohne Capture geht es auch: Bewegungen kommen weiter am Griff an */
    }
    ziehen = { spiel: s, pointerId: e.pointerId, x: e.clientX, y: e.clientY, ziel: null };
  }
  function griffBewegen(e: PointerEvent) {
    if (!ziehen || ziehen.pointerId !== e.pointerId) return;
    ziehen.x = e.clientX;
    ziehen.y = e.clientY;
    ziehen.ziel = zielUnter(e.clientX, e.clientY);
    // am Rand mitscrollen, damit Tische außerhalb des Bildschirms erreichbar sind
    if (e.clientY < 90) scrollBy(0, -14);
    else if (e.clientY > innerHeight - 70) scrollBy(0, 14);
  }
  async function griffHoch(e: PointerEvent) {
    if (!ziehen || ziehen.pointerId !== e.pointerId) return;
    const z0 = ziehen;
    ziehen = null;
    const nr = zielUnter(e.clientX, e.clientY) ?? z0.ziel;
    if (nr !== null) await ablegen(z0.spiel, nr);
  }
  function griffAbbrechen(e: PointerEvent) {
    if (ziehen?.pointerId === e.pointerId) ziehen = null;
  }
  async function ablegen(s: Spiel, nr: number) {
    fehler = '';
    ablageHinweis = '';
    const t = liste.find((x) => x.nr === nr);
    if (!t || t.gesperrt) return;
    if (!t.spiel) {
      // freier Tisch: sofort aufrufen (Schiedsrichter wie beim automatischen Belegen)
      const kandidat = geraet.schiriVerlierer ? verliererAmTisch(z, nr, beteiligte(s)) : null;
      const v = kandidat && schiriVorschlaege(s).includes(kandidat) ? kandidat : null;
      const t2 = zweiTische(s) ? freieTische.find((x) => x !== nr) : undefined;
      await eintragen(ART.spielAufgerufen, { konkurrenz: s.konkurrenz, spiel: s.id, tisch: nr, ...(t2 ? { tisch2: t2 } : {}), ...(v ? { schiri: { spieler: v } } : {}) });
      ablageHinweis = T.tische.abgelegt(nr);
    } else if (leitung) {
      await eintragen(ART.spielGeplant, { konkurrenz: s.konkurrenz, spiel: s.id, tisch: nr, zeit: s.plan?.zeit ?? null });
      ablageHinweis = T.tische.alsNaechstes(nr);
    }
  }

  let startDialogSpiel = $state<Spiel | null>(null);
  async function starten(s: Spiel) {
    if (kassenRecht && startgeldKassiert(z) && fehlendeCheckins(z, s).some((id) => kassenZeile(z, id).offen > 0)) {
      startDialogSpiel = s;
      return;
    }
    await eintragen(ART.spielGestartet, { konkurrenz: s.konkurrenz, spiel: s.id });
  }
  const SATZ_MINUTEN = [2, 3, 4, 5, 6, 7, 8, 10];
  function namen(ids: string[]) {
    return ids.map((id) => spielerName(z.spieler[id])).join(', ');
  }
</script>

<!-- Auf dem iPad erfolgt das Loslassen oft außerhalb des Griff-Elements. -->
<svelte:window onpointermove={griffBewegen} onpointerup={griffHoch} onpointercancel={griffAbbrechen} />



<div class="tische-raster">
<div class="o2">
<section class="karte">
  <h2>{T.tische.titel}<Hilfe text={T.tische.tischHilfe} /></h2>
  <p class="leise">{darfAufrufen ? T.tische.text : T.tische.tippenSpieler}</p>
  <ul class="tische" data-testid="tische">
    {#each anzeigen as a (a.nr)}
      {@const s = a.spiel}
      {@const g = geplantFuer(a.nr)}
      {@const prognose = s ? plan.spiele.get(`${s.konkurrenz}/${s.id}`) : null}
      <li class="tisch" class:frei={a.zustand === 'frei'} class:gesperrt={a.zustand === 'gesperrt'} class:ziel={ziehen?.ziel === a.nr && a.zustand !== 'gesperrt'} data-tisch={a.nr} data-testid="tisch-{a.nr}">
        <div class="kopf">
          <span class="ort">{a.ort ?? T.tische.tisch(a.nr)}</span>
          <span class="zustaende">
            {#if s && a.hinweis === 'strittig'}<span class="marke strittig">{T.tische.strittig}</span>
            {:else if s && a.hinweis === 'zu_bestaetigen'}<span class="marke offen">{T.tische.zuBestaetigen}</span>{/if}
            {#if s && darfAufrufen && fehlendeCheckins(z, s).length}<span class="marke warn" data-testid="tisch-ohne-checkin" title="Anwesenheit wird erst beim Spielstart bestätigt.">Ohne Check-in: {namen(fehlendeCheckins(z, s))}</span>{/if}
            {#if a.zustand === 'gesperrt'}<span class="marke">{T.tische.gesperrt}</span>
            {:else if a.zustand === 'frei'}<span class="marke frei">{T.tische.frei}</span>
            {:else if a.aufgerufen}<span class="marke aufgerufen">{T.tische.aufgerufen}</span>
            {:else}<span class="marke laeuft">{T.tische.laeuft}</span>{/if}
          </span>
        </div>
        <TischFlaeche anzeige={a} label={tischLabel(a)} aktion={aktionFuer(a)} leerText={leerText(a)} ende={prognose?.laeuft ? prognose.ende : null} />
        {#if s && a.teilspiel}<div class="klein">{T.tische.teilspiel(a.teilspiel.nr, a.teilspiel.art === 'doppel')}</div>{/if}
        {#if a.andererTisch}<div class="leise klein">{T.tische.mitTisch(a.andererTisch)}</div>{/if}
        {#if s && mitSchiri && s.schiri}<div class="leise klein">{T.spiele.schiri(s.schiri.name)}</div>{/if}
        {#if g}<div class="leise klein geplant">{T.tische.alsNaechstes(a.nr)}: {name(z, g.a)} – {name(z, g.b)}</div>{/if}
        {#if darfAufrufen && ziehen && a.zustand !== 'gesperrt'}<div class="ablage">{T.tische.hierAblegen}</div>{/if}
      </li>
    {/each}
  </ul>
  {#if autoFrage.length}
    <div class="meldung info" role="status" data-testid="auto-zurueck">
      <p>{T.tische.autoAusFrage(autoFrage.length)}</p>
      <div class="reihe">
        <button class="klein warn" onclick={autoZuruecknehmen}>{T.tische.autoZurueck(autoFrage.length)}</button>
        <button class="zweit klein" onclick={() => autoVergessen()}>{T.tische.autoBehalten}</button>
      </div>
    </div>
  {/if}
  {#if autoHinweis}<p class="meldung ok" role="status">{autoHinweis}</p>{/if}
</section>
</div>
<div class="links">
<div class="o3">
{#if aufruf}
  <form class="karte aufruf" onsubmit={aufrufen} data-testid="aufruf">
    <h2>{T.tische.aufrufTitel}</h2>
    <p><strong>{name(z, aufruf.spiel.a)} – {name(z, aufruf.spiel.b)}</strong><br /><span class="leise">{ort(aufruf.spiel)}</span></p>
    <label for="at">{T.tische.tischWahl}</label>
    <select id="at" bind:value={aufruf.tisch}>
      {#each liste.filter((t) => !t.spiel && !t.gesperrt) as t (t.nr)}<option value={t.nr}>{T.tische.tisch(t.nr)}</option>{/each}
    </select>
    {#if !liste.some((t) => !t.spiel && !t.gesperrt)}<p class="meldung info">{T.tische.keinTisch}</p>{/if}
    {#if zweiTische(aufruf.spiel)}
      <div class="label-zeile"><label for="at2">{T.tische.zweiterTisch}</label><Hilfe text={T.konk.zweiTischeHilfe} /></div>
      <select id="at2" bind:value={aufruf.tisch2} data-testid="tisch2">
        <option value={0}>{T.tische.keinZweiter}</option>
        {#each freieTische.filter((t) => t !== aufruf!.tisch) as t (t)}<option value={t}>{T.tische.tisch(t)}</option>{/each}
      </select>
    {/if}
    <div class="label-zeile"><label for="as">{T.tische.schiri}</label><Hilfe text={T.tische.schiriHilfe} /></div>
    <select id="as" bind:value={aufruf.schiri}>
      <option value="">{T.tische.schiriKeiner}</option>
      {#if verlierer}<option value={verlierer}>{spielerName(z.spieler[verlierer])} ({T.tische.verliererVorher})</option>{/if}
      <optgroup label={T.tische.schiriFrei}>
        {#each schiriVorschlaege(aufruf.spiel).filter((id) => id !== verlierer) as id (id)}
          <option value={id}>{spielerName(z.spieler[id])}</option>
        {/each}
      </optgroup>
      {#if schiriHelfer.length}
        <optgroup label={T.tische.schiriHelfer}>
          {#each schiriHelfer as name (name)}<option value={'_helfer:' + name}>{name}</option>{/each}
        </optgroup>
      {/if}
      <option value="_name">{T.tische.schiriName}</option>
    </select>
    {#if aufruf.schiri === '_name'}
      <input bind:value={aufruf.schiriName} maxlength="80" aria-label={T.tische.schiri} autocomplete="off" />
    {/if}
    {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
    <div class="reihe" style="margin-top:12px">
      <button class="ok" type="submit" disabled={!aufruf.tisch} data-testid="aufrufen">{T.tische.aufrufen}</button>
      <button type="button" class="zweit neutral" onclick={() => (aufruf = null)}>{T.app.abbrechen}</button>
    </div>
  </form>
{/if}
</div>
<div class="o5">
{#if planen}
  <form class="karte aufruf" onsubmit={planSpeichern} data-testid="planen-form">
    <h2>{T.tische.planenTitel}</h2>
    <p><strong>{name(z, planen.spiel.a)} – {name(z, planen.spiel.b)}</strong><br /><span class="leise">{ort(planen.spiel)}</span></p>
    <p class="leise">{T.tische.planenText}</p>
    <div class="raster">
      <div>
        <label for="pt">{T.tische.planenTisch}</label>
        <select id="pt" bind:value={planen.tisch}>
          <option value="">{T.tische.planenTischEgal}</option>
          {#each liste.filter((t) => !t.gesperrt) as t (t.nr)}<option value={String(t.nr)}>{T.tische.tisch(t.nr)}</option>{/each}
        </select>
      </div>
      <div>
        <label for="pz">{T.tische.planenZeit}</label>
        <input id="pz" type="time" bind:value={planen.zeit} />
      </div>
    </div>
    <div class="reihe" style="margin-top:12px">
      <button class="ok" type="submit" data-testid="planen-speichern">{T.tische.planenSpeichern}</button>
      {#if planen.spiel.plan}<button type="button" class="zweit" onclick={planAufheben}>{T.tische.planenAufheben}</button>{/if}
      <button type="button" class="zweit neutral" onclick={() => (planen = null)}>{T.app.abbrechen}</button>
    </div>
  </form>
{/if}
</div>
<div class="o4">
<section class="karte">
  <h2>{T.tische.naechste}<Hilfe text={T.tische.naechsteText} /></h2>
  {#if naechste.length === 0}
    <p class="leise">{T.tische.keineNaechsten}</p>
  {:else}
    <ul class="liste naechste-liste" data-testid="naechste">
      {#each naechste.slice(0, 20) as a (a.spiel.konkurrenz + a.spiel.id)}
        {@const geschaetzt = plan.spiele.get(`${a.spiel.konkurrenz}/${a.spiel.id}`)}
        <li class="naechstes" class:wartet={!a.bereit} class:gezogen={ziehen?.spiel === a.spiel}>
          {#if darfAufrufen}
            <button
              class="griff zweit"
              aria-label={T.tische.griff(`${name(z, a.spiel.a)} – ${name(z, a.spiel.b)}`)}
              title={T.tische.ziehenHilfe}
              onpointerdown={(e) => griffRunter(e, a.spiel)}

              data-testid="griff">⠿</button
            >
          {/if}
          <div class="wachsen">
            <strong>{name(z, a.spiel.a)} – {name(z, a.spiel.b)}</strong>
            <div class="leise klein">
              {ort(a.spiel)}{darfAufrufen && fehlendeCheckins(z, a.spiel).length ? ` · Ohne Check-in: ${namen(fehlendeCheckins(z, a.spiel))}` : ''}{a.wartetAuf.length ? ` · ${T.tische.wartetAuf(namen(a.wartetAuf))}` : ''}{a.inPause.length ? ` · ${T.tische.inPause(namen(a.inPause))}` : ''}{a.ab ? ` · ${T.tische.ab(a.ab)}` : ''}
              {#if a.spiel.plan?.tisch} · <span class="geplant">{T.spiele.tisch(a.spiel.plan.tisch)}</span>{/if}
              {#if geschaetzt && !geschaetzt.laeuft} · <span class="geplant">{T.spiele.ca(uhrzeitText(geschaetzt.start))}</span>{/if}
            </div>
          </div>
          {#if darfAufrufen}
            <div class="aktionen">
              {#if leitung}<button class="zweit klein" onclick={() => planenOeffnen(a.spiel)} data-testid="planen">{T.tische.planen}</button>{/if}
              <button class="klein ok" class:zweit={!a.bereit || !frei} onclick={() => vorbereiten(a.spiel)} disabled={!frei}>{frei ? T.tische.aufrufenAn(frei) : T.tische.aufrufen}</button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if darfAufrufen}<p class="leise klein">{T.tische.ziehenHilfe}</p>{/if}
    {#if ablageHinweis}<p class="meldung ok" role="status">{ablageHinweis}</p>{/if}
  {/if}
</section>
</div>
</div>
<div class="rechts">
<div class="o1">
{#if darfAufrufen}
  <details class="karte geraet" data-testid="aufruf-einstellungen">
    <summary>{T.tische.einstellungen}{#if geraet.automatisch}<span class="marke an">{T.tische.automatischAn}</span>{/if}{#if geraet.ansage && tonBereit}<span class="marke an">🔊</span>{/if}</summary>
    <label class="haken"><input type="checkbox" checked={geraet.automatisch} onchange={(e) => geraetSetzen({ automatisch: e.currentTarget.checked })} data-testid="automatisch" /> <span>{T.tische.automatisch}<Hilfe text={T.tische.automatischHilfe} /></span></label>
    {#if geraet.automatisch}
      <label class="haken eingerueckt"><input type="checkbox" checked={geraet.schiriVerlierer} onchange={(e) => geraetSetzen({ schiriVerlierer: e.currentTarget.checked })} /> {T.tische.schiriVerlierer}</label>
    {/if}
    <label class="haken"><input type="checkbox" checked={geraet.ansage} onchange={(e) => ansageEin(e.currentTarget.checked)} data-testid="ansage" /> <span>{T.tische.ansage}<Hilfe text={T.tische.ansageHilfe} /></span></label>
    {#if geraet.ansage && !tonBereit && !keineStimme}
      <button class="zweit klein eingerueckt" onclick={() => ansageEin(true)}>{T.tische.tonAn}</button>
    {/if}
    {#if keineStimme}<p class="meldung info">{T.tische.keineStimme}</p>{/if}
    {#if leitung}
      <div class="label-zeile"><label for="pause">{T.tische.pause}</label><Hilfe text={T.tische.pauseHilfe} /></div>
      <select id="pause" value={z.pause} onchange={(e) => pauseSetzen(Number(e.currentTarget.value))} data-testid="pause">
        {#each mindestpauseWahl(z.pause) as p (p)}<option value={p}>{p === 0 ? T.tische.pauseAus : T.tische.pauseMin(p)}</option>{/each}
      </select>
      <div class="label-zeile"><span class="fett">{T.leitstand.tischAnzahl}</span><Hilfe text={T.leitstand.tischAnzahlHilfe} /></div>
      <div class="reihe zaehler">
        <button class="zweit" aria-label={T.leitstand.tischWeniger} disabled={tischZahl <= 1} onclick={() => tischeSetzen(tischZahl - 1)} data-testid="tische-weniger">−</button>
        <strong class="zahl" data-testid="tischanzahl">{tischZahl}</strong>
        <button class="zweit" aria-label={T.leitstand.tischMehr} disabled={tischZahl >= 200} onclick={() => tischeSetzen(tischZahl + 1)} data-testid="tische-mehr">+</button>
      </div>
    {/if}
  </details>
{/if}
</div>
<div class="o6">
<details class="karte zeitplan" data-testid="zeitplan" open>
  <summary>{T.tische.zeitplan}<Hilfe text={T.tische.zeitplanHilfe} /></summary>
  {#if plan.ende === null}
    <p class="leise">{T.tische.zeitplanLeer}</p>
  {:else}
    <p class="ende" data-testid="zeitplan-ende"><strong>{T.tische.ende(uhrzeitText(plan.ende))}</strong></p>
    {#if offeneKonkurrenzen.length > 1}
      <ul class="enden">
        {#each offeneKonkurrenzen as kid (kid)}<li>{T.tische.endeKonkurrenz(z.konkurrenzen[kid]!.einst.name, uhrzeitText(plan.konkurrenzEnde.get(kid)!))}</li>{/each}
      </ul>
    {/if}
    <p class="leise klein">{T.tische.satzMinuten(plan.satzMinuten, plan.gelernt)}</p>
    {#if plan.nichtPlanbar}<p class="meldung info">{T.tische.nichtPlanbar(plan.nichtPlanbar)}</p>{/if}
    <ol class="bahnen">
      {#each plan.tische as b (b.nr)}
        <li class="bahn" data-tisch={b.nr} class:ziel={ziehen?.ziel === b.nr}>
          <strong>{T.tische.zeitplanTisch(b.nr)}</strong>
          <ul>
            {#each b.eintraege.slice(0, 6) as e (e.schluessel)}
              <li class:laeuft={e.laeuft} class:spaeter={!e.spiel}><span class="uhr">{uhrzeitText(e.start)}</span> <span class="wer">{planName(e)}</span></li>
            {/each}
            {#if b.eintraege.length > 6}<li class="leise">{T.tische.zeitplanMehr(b.eintraege.length - 6)}</li>{/if}
          </ul>
        </li>
      {/each}
    </ol>
  {/if}
  {#if leitung}
    <details class="anpassen">
      <summary>{T.tische.anpassen}</summary>
      <div class="raster">
        <div>
          <div class="label-zeile"><label for="zb">{T.tische.beginn}</label><Hilfe text={T.tische.beginnHilfe} /></div>
          <input id="zb" type="time" value={z.beginn ?? ''} onchange={(e) => zeitplanSetzen({ beginn: e.currentTarget.value || null })} />
        </div>
        <div>
          <label for="zs">{T.tische.satzMin}</label>
          <select id="zs" value={z.satzMinuten === null ? '' : String(z.satzMinuten)} onchange={(e) => zeitplanSetzen({ satzMinuten: e.currentTarget.value ? Number(e.currentTarget.value) : null })} data-testid="satz-minuten">
            <option value="">{T.tische.satzMinAuto(gelernt)}</option>
            {#each SATZ_MINUTEN as m (m)}<option value={String(m)}>{T.tische.satzMinWahl(m)}</option>{/each}
          </select>
        </div>
      </div>
    </details>
  {/if}
</details>
</div>
</div>
</div>

{#if gewaehlt}
  {@const a = gewaehlt}
  {@const s = a.spiel}
  <dialog bind:this={auswahlDialog} onclose={() => (auswahl = null)} aria-labelledby="tisch-auswahl-titel" data-testid="tisch-auswahl">
    <div class="dkopf">
      <div>
        <div class="leise klein">{a.ort ?? T.tische.funktionen}</div>
        <h2 id="tisch-auswahl-titel">{T.tische.tisch(a.nr)}{#if s}: {name(z, s.a)} – {name(z, s.b)}{#if s.nummer} · Spiel {spielNummer(s)}{/if}{/if}</h2>
        {#if s && mitSchiri && s.schiri}<div class="leise klein">{T.spiele.schiri(s.schiri.name)}</div>{/if}
      </div>
      <button class="zweit klein neutral" onclick={schliessen} aria-label={T.app.schliessen}>✕</button>
    </div>
    <div class="dknoepfe">
      {#if s}
        {#if !s.gestartet}
          <button class="zweit ok" onclick={() => { const sp = s; schliessen(); void starten(sp); }} data-testid="tisch-start">▶ {T.tische.starten}</button>
        {:else}
          <button class="zweit ok" onclick={() => { const sp = s; schliessen(); void eintragen(ART.spielZettelZurueck, { konkurrenz: sp.konkurrenz, spiel: sp.id }); }} data-testid="tisch-ende">■ {T.tische.spielende}</button>
        {/if}
        <button class="ok" onclick={() => { const sp = s; schliessen(); oeffnen(sp); }}>{T.tische.ergebnis}</button>
        {#if freieTische.length}
          <label class="leise klein" for="tisch-wechsel">{T.tische.wechseln}</label>
          <select id="tisch-wechsel" aria-label={T.tische.wechselnLabel(a.nr)} onchange={(e) => { const nr = Number(e.currentTarget.value); const sp = s, bisher = a.nr; if (nr) { schliessen(); void wechseln(sp, bisher, nr); } }}>
            <option value="">{T.tische.wechselnAuf}</option>
            {#each freieTische as nr (nr)}<option value={nr}>{T.tische.tisch(nr)}</option>{/each}
          </select>
        {/if}
        {#if tonBereit && geraet.ansage}<button class="zweit" onclick={() => wiederholen(s)}>🔊 {T.tische.wiederholen}</button>{/if}
        <button class="gefahr" onclick={() => { const sp = s; schliessen(); void zurueck(sp); }}>{T.tische.zurueck}</button>
      {:else}
        {#if a.zustand === 'frei' && naechste.length}
          {@const n = naechste[0]!.spiel}
          <button onclick={() => { const sp = n, nr = a.nr; schliessen(); vorbereiten(sp, nr); }} data-testid="tisch-belegen">{T.tische.naechstesAufrufen(`${name(z, n.a)} – ${name(z, n.b)}`)}</button>
        {/if}
        {#if a.zuletzt}
          {@const l = a.zuletzt}
          <button class="zweit" onclick={() => { const sp = l; schliessen(); oeffnen(sp); }}>{T.tische.letztesAnsehen}</button>
        {/if}
        {#if leitung}
          <button class="zweit warn" onclick={() => { const nr = a.nr, sperre = a.zustand !== 'gesperrt'; schliessen(); void sperren(nr, sperre); }} title={T.tische.sperrenHilfe}>{a.zustand === 'gesperrt' ? T.tische.freigeben : T.tische.sperren}</button>
        {/if}
        {#if a.zustand !== 'frei' ? !leitung : !naechste.length && !a.zuletzt && !leitung}<p class="leise">{T.tische.keineFunktion}</p>{/if}
      {/if}
    </div>
  </dialog>
{/if}





{#if ziehen}
  <div class="geist" style="left:{ziehen.x}px; top:{ziehen.y}px" aria-hidden="true">{name(z, ziehen.spiel.a)} – {name(z, ziehen.spiel.b)}</div>
{/if}

{#if startDialogSpiel}
  <SpielstartDialog {z} spiel={startDialogSpiel} {kassenRecht} {eintragen} schliessen={() => (startDialogSpiel = null)} />
{/if}

<style>
  /* Handy/Tablet: Reihenfolge wie bisher untereinander; PC: Tische oben über die ganze Breite, darunter nächste Spiele links, Gerät und Zeitplan rechts */
  .tische-raster { display: flex; flex-direction: column; }
  .links, .rechts { display: contents; }
  .o1 { order: 1; } .o2 { order: 2; } .o3 { order: 3; } .o4 { order: 4; } .o5 { order: 5; } .o6 { order: 6; }
  .o1:empty, .o3:empty, .o5:empty { display: none; }
  /* ab 0.21: nächste Spiele über die ganze Breite in mehreren Spalten, Gerät und Zeitplan darunter nebeneinander */
  @media (min-width: 1100px) {
    .tische-raster { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0 var(--abstand); align-items: start; }
    .o2 { grid-row: 1; }
    .links { grid-row: 2; display: block; min-width: 0; }
    .rechts { grid-row: 3; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 0 var(--abstand); align-items: start; }
    .rechts > .o1:empty + .o6 { grid-column: 1 / -1; }
  }
  .naechste-liste { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: 8px 14px; }
  .naechste-liste > li { border: 1px solid var(--linie); border-radius: 10px; padding: 6px 8px; min-width: 0; }
  h2 { display: flex; align-items: center; }
  .geraet summary .marke { margin-left: 8px; }
  .marke.an { color: var(--gruen); border-color: var(--gruen); }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; margin: 10px 0; min-height: 44px; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .haken span { display: inline-flex; align-items: center; }
  .eingerueckt { margin-left: 32px; }
  .tische { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr)); gap: 10px; }
  .tisch { border: 1px solid var(--linie); border-radius: 10px; padding: 6px 8px; background: var(--flaeche); min-width: 0; align-self: start; }
  .kopf { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .marke.frei { color: var(--blau); border-color: var(--blau); }
  .ort { min-width: 0; font-size: 0.85rem; color: var(--leise); overflow-wrap: anywhere; }
  .zustaende { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; min-width: 0; }
  .zustaende .marke.warn { white-space: normal; overflow-wrap: anywhere; }
  .marke.laeuft { color: var(--gruen); border-color: var(--gruen); }
  .marke.aufgerufen { color: #1c1917; background: #facc15; border-color: #ca8a04; }
  .marke.offen { color: var(--orange-text); border-color: var(--orange); }
  .marke.strittig { color: var(--rot); border-color: var(--rot); }
  dialog { width: min(30rem, calc(100vw - 24px)); max-height: 100dvh; border: 0; border-radius: var(--radius); padding: var(--abstand); background: var(--flaeche); color: var(--text); box-shadow: 0 10px 40px rgb(0 0 0 / 30%); }
  dialog::backdrop { background: rgb(0 0 0 / 45%); }
  @media (max-width: 600px) {
    dialog { margin: auto 0 0; width: 100vw; max-width: 100vw; border-radius: var(--radius) var(--radius) 0 0; padding-bottom: calc(var(--abstand) + env(safe-area-inset-bottom)); }
  }
  .dkopf { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; }
  .dkopf h2 { margin: 0; overflow-wrap: anywhere; }
  .dknoepfe { display: flex; flex-direction: column; gap: 8px; }
  .dknoepfe button { width: 100%; justify-content: flex-start; }
  .dknoepfe select { min-height: 48px; }
  .dknoepfe label { margin: 4px 0 -4px; }
  .klein { font-size: 0.9rem; }
  .naechstes { display: flex; gap: 10px; align-items: center; }
  .naechstes button { min-height: 44px; }
  .naechstes.gezogen { opacity: 0.5; }
  .aktionen { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; flex: none; }
  .aktionen button { white-space: nowrap; }
  @media (max-width: 560px) {
    /* Handy: Knöpfe in eine eigene Zeile unter den Namen, damit nichts umbricht */
    .naechstes { flex-wrap: wrap; }
    .naechstes .wachsen { flex: 1 1 calc(100% - 60px); min-width: 0; }
    .aktionen { flex: 1 1 100%; justify-content: flex-start; padding-left: 54px; }
  }
  .griff { min-width: 44px; padding: 0; font-size: 1.3rem; touch-action: none; cursor: grab; flex: none; }
  .tisch.ziel, .bahn.ziel { outline: 3px solid var(--orange); outline-offset: 2px; }
  .ablage { margin-top: 6px; border: 2px dashed var(--blau); border-radius: 8px; padding: 6px; text-align: center; color: var(--blau); font-weight: 600; }
  .geplant { color: var(--blau); font-weight: 600; }
  .zaehler button { min-width: 48px; font-size: 1.2rem; }
  .zaehler .zahl { min-width: 2.5rem; text-align: center; font-size: 1.2rem; font-variant-numeric: tabular-nums; }
  .fett { font-weight: 700; }
  .geist {
    position: fixed;
    z-index: 40;
    transform: translate(-50%, -130%);
    pointer-events: none;
    padding: 8px 12px;
    border-radius: 10px;
    background: var(--blau);
    color: #fff;
    font-weight: 700;
    box-shadow: 0 6px 20px rgb(0 0 0 / 30%);
    max-width: 80vw;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .zeitplan summary { display: flex; align-items: center; font-size: 1.1rem; font-weight: 700; }
  .ende { font-size: 1.1rem; margin: 8px 0 4px; }
  .enden { margin: 0 0 6px; padding-left: 1.2rem; }
  .bahnen { list-style: none; padding: 0; margin: 10px 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: 10px; }
  .bahn { border: 1px solid var(--linie); border-radius: 10px; padding: 8px 10px; min-width: 0; }
  .bahn ul { list-style: none; margin: 4px 0 0; padding: 0; }
  .bahn li { display: flex; gap: 8px; padding: 3px 0; border-top: 1px solid var(--linie); font-size: 0.92rem; }
  .bahn li:first-child { border-top: 0; }
  .bahn .uhr { font-variant-numeric: tabular-nums; font-weight: 700; flex: none; }
  .bahn .wer { overflow-wrap: anywhere; min-width: 0; }
  .bahn .laeuft .uhr { color: var(--gruen); }
  .bahn .spaeter { color: var(--leise); font-style: italic; }
  .anpassen { margin-top: 12px; }
  .anpassen summary { font-size: 0.95rem; color: var(--blau); }
  .raster { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
  @media (max-width: 480px) {
    .raster { grid-template-columns: 1fr; }
  }
  .naechstes.wartet strong { color: var(--leise); }
  .aufruf { border: 2px solid var(--blau); }
</style>
