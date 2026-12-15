<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { route, linkZu } from './lib/router.svelte';
  import { T } from './lib/texte';
  import { app, serverLaden } from './lib/app.svelte';
  import Kopf from './lib/ui/Kopf.svelte';
  import Fuss from './lib/ui/Fuss.svelte';
  import Start from './lib/ui/Start.svelte';
  import NeuesTurnier from './lib/ui/NeuesTurnier.svelte';
  import Anmelden from './lib/ui/Anmelden.svelte';
  import Registrieren from './lib/ui/Registrieren.svelte';
  import Vergessen from './lib/ui/Vergessen.svelte';
  import Zuruecksetzen from './lib/ui/Zuruecksetzen.svelte';
  import Konto from './lib/ui/Konto.svelte';
  import Verwaltung from './lib/ui/Verwaltung.svelte';
  import Einrichtung from './lib/ui/Einrichtung.svelte';
  import Beitreten from './lib/ui/Beitreten.svelte';
  import Kontakt from './lib/ui/Kontakt.svelte';
  import Impressum from './lib/ui/Impressum.svelte';
  import Datenschutz from './lib/ui/Datenschutz.svelte';
  import Wiederherstellen from './lib/ui/Wiederherstellen.svelte';
  import TurnierAnsicht from './lib/ui/TurnierAnsicht.svelte';
  import Pool from './lib/ui/Pool.svelte';
  import MeineTurniere from './lib/ui/MeineTurniere.svelte';
  import Zentrale from './lib/ui/Zentrale.svelte';
  import LiveAnsicht from './lib/ui/LiveAnsicht.svelte';
  import DruckAnsicht from './lib/ui/DruckAnsicht.svelte';
  import Meldung from './lib/ui/Meldung.svelte';
  import Handbuch from './lib/ui/Handbuch.svelte';
  import Spenden from './lib/ui/Spenden.svelte';
  import Sparte from './lib/ui/Sparte.svelte';
  import Ausschuss from './lib/ui/Ausschuss.svelte';
  import Einladung from './lib/ui/Einladung.svelte';
  import Partner from './lib/ui/Partner.svelte';
  import SicherungLink from './lib/ui/SicherungLink.svelte';
  import Bedingungen from './lib/ui/Bedingungen.svelte';
  import Ueber from './lib/ui/Ueber.svelte';
  import BedingungenDialog from './lib/ui/BedingungenDialog.svelte';
  import Verteiler from './lib/ui/Verteiler.svelte';
  import SchnellesSpiel from './lib/ui/SchnellesSpiel.svelte';
  import Umfrage from './lib/ui/Umfrage.svelte';
  import UmfrageLink from './lib/ui/UmfrageLink.svelte';
  import Auswertung from './lib/ui/Auswertung.svelte';
  import { turnierIdNorm } from './lib/code';
  import Station from './lib/ui/Station.svelte';
  import { station } from './lib/station.svelte';
  import { klassenLaden } from './lib/klassen.svelte';

  /** Seiten mit Listen und Übersichten: am PC breiter (ab 0.20); Formulare bleiben schmal und gut lesbar */
  const WEITE_SEITEN = new Set(['', 'turniere', 'pool', 'sparte', 'ausschuss', 'verwaltung', 'konto', 'hilfe', 'zentrale', 'auswertung', 'meldung']);

  /** Turnierkennungen aus Links ohne Groß/klein (ab 0.17) */
  const tid = $derived(route.param ? turnierIdNorm(route.param) : null);

  let serverWirdGeprueft = $state(false);

  async function serverErneutPruefen() {
    serverWirdGeprueft = true;
    try {
      await serverLaden(true);
    } finally {
      serverWirdGeprueft = false;
    }
  }

  $effect(() => {
    // Beim Ein-/Ausloggen und nach Wiederverbindung wechseln auch die Vorgaben.
    app.sitzung?.token;
    (app.server.art === 'bereit' && app.server.offline);
    if (!station.aktiv) untrack(() => { void klassenLaden(); });
  });

  onMount(() => {
    if (!station.aktiv) void serverLaden();
    // Wieder Netz: Server neu prüfen (Offline-Hinweis verschwindet, Einträge werden nachgetragen)
    const online = () => { if (!station.aktiv) void serverLaden(true); };
    addEventListener('online', online);
    return () => removeEventListener('online', online);
  });
</script>

{#if station.aktiv || (route.seite === 'station' && tid)}
  <Station id={station.aktiv?.turnier ?? tid ?? ''} modus={station.aktiv?.modus ?? (route.rest[0] === 'pausenraum' ? 'pausenraum' : 'spielfeld')} gruppe={route.rest[1] ?? null} />
{:else if route.seite === 'station-beendet'}
  <main class="inhalt schmal" data-testid="station-beendet"><section class="karte">
    <h1>Station beendet</h1><p>Du kannst dieses Fenster schließen.</p>
  </section></main>
{:else if route.seite === 'live' && tid}
  {#key tid}<LiveAnsicht id={tid} />{/key}
{:else if route.seite === 'druck' && tid}
  <!-- Ab 0.37: Hauptmenü auch auf der Druckseite (nur am Bildschirm) -->
  <div class="nur-bildschirm druck-kopf"><Kopf /></div>
  {#key tid}<DruckAnsicht id={tid} art={route.rest[0] ?? ''} param={route.rest[1] ?? null} />{/key}
{:else}
<Kopf />

<main class="inhalt" class:startseite={route.seite === ''} class:anmeldeseite={route.seite === 'anmelden'} class:breit={route.seite === 't' && route.rest[0] === 'leitstand'} class:turnierseite={route.seite === 't' || route.seite === 'c'} class:weit={WEITE_SEITEN.has(route.seite)}>
  <BedingungenDialog />
  {#if app.server.art === 'bereit' && app.server.offline}
    <div class="meldung info" role="status" data-testid="offline">{T.app.offline}</div>
  {:else if app.server.art === 'gestoert'}
    <div class="meldung fehler">
      <div role="status" data-testid="server-gestoert">{T.app.serverGestoert}</div>
      <button class="zweit" type="button" disabled={serverWirdGeprueft} onclick={serverErneutPruefen}>
        {serverWirdGeprueft ? T.app.laden : T.app.serverPruefen}
      </button>
    </div>
  {/if}
  {#if route.seite === ''}
    <Start />
  {:else if route.seite === 'neu'}
    <NeuesTurnier />
  {:else if route.seite === 'anmelden'}
    {#key route.param}<Anmelden zurueck={route.param ? [route.param, ...route.rest].join('/') : null} />{/key}
  {:else if route.seite === 'aktivieren' && route.param}
    {#key route.param}<Registrieren nachweis={route.param} einladung={route.rest[0] ?? null} />{/key}
  {:else if route.seite === 'registrieren'}
    {#key route.param}<Registrieren einladung={route.param} />{/key}
  {:else if route.seite === 'sparte'}
    {#key route.param}<Sparte id={route.param ? Number(route.param) : null} />{/key}
  {:else if route.seite === 'ausschuss' && route.param}
    {#key route.param}<Ausschuss id={Number(route.param)} />{/key}
  {:else if route.seite === 'einladung' && route.param}
    {#key route.param}<Einladung schluessel={route.param} />{/key}
  {:else if route.seite === 'partner' && tid && route.rest[0]}
    {#key route.rest[0]}<Partner turnier={tid} schluessel={route.rest[0]} />{/key}
  {:else if route.seite === 'umfrage' && route.param === 'b' && route.rest[0]}
    {#key route.rest[0]}<UmfrageLink art="bestaetigen" wert={route.rest[0]} />{/key}
  {:else if route.seite === 'umfrage' && route.param === 'ab' && route.rest[0]}
    {#key route.rest[0]}<UmfrageLink art="abmelden" wert={route.rest[0]} />{/key}
  {:else if route.seite === 'umfrage'}
    {#key route.param}<Umfrage nurKontakt={route.param === 'kontakt'} />{/key}
  {:else if route.seite === 'auswertung'}
    <Auswertung />
  {:else if route.seite === 'schnell'}
    <SchnellesSpiel />
  {:else if route.seite === 'verteiler' && route.param === 'b' && route.rest[0]}
    {#key route.rest[0]}<Verteiler art="bestaetigen" wert={route.rest[0]} />{/key}
  {:else if route.seite === 'verteiler' && route.param === 'ab' && route.rest[0]}
    {#key route.rest[0]}<Verteiler art="abmelden" wert={route.rest[0]} />{/key}
  {:else if route.seite === 'verteiler' && tid}
    {#key tid}<Verteiler art="eintragen" wert={tid} />{/key}
  {:else if route.seite === 'sicherung' && tid && route.rest[0]}
    {#key route.rest[0]}<SicherungLink turnier={tid} schluessel={route.rest[0]} />{/key}
  {:else if route.seite === 'bedingungen'}
    <Bedingungen />
  {:else if route.seite === 'ueber'}
    <Ueber />
  {:else if route.seite === 'vergessen'}
    <Vergessen />
  {:else if route.seite === 'zuruecksetzen'}
    <Zuruecksetzen schluessel={route.param ?? ''} />
  {:else if route.seite === 'konto'}
    <Konto />
  {:else if route.seite === 'verwaltung'}
    <Verwaltung />
  {:else if route.seite === 'einrichtung'}
    <Einrichtung />
  {:else if route.seite === 'beitreten'}
    <Beitreten />
  {:else if route.seite === 'kontakt'}
    <Kontakt />
  {:else if route.seite === 'impressum'}
    <Impressum />
  {:else if route.seite === 'datenschutz'}
    <Datenschutz />
  {:else if route.seite === 'wiederherstellen'}
    <Wiederherstellen />
  {:else if route.seite === 'turniere'}
    <MeineTurniere />
  {:else if route.seite === 'pool'}
    <Pool />
  {:else if route.seite === 'zentrale'}
    <Zentrale />
  {:else if route.seite === 'spenden'}
    <Spenden />
  {:else if route.seite === 'hilfe'}
    <Handbuch kapitel={route.param} />
  {:else if route.seite === 'meldung' && tid}
    {@const modus = route.rest[0] === 'einzel' || route.rest[0] === 'gruppe' ? route.rest[0] : null}
    {#key `${tid}/${route.rest[0] ?? ''}`}<Meldung turnier={tid} schluessel={modus ? null : route.rest[0] ?? null} {modus} />{/key}
  {:else if (route.seite === 't' || route.seite === 'c') && tid}
    {#key tid}
      <TurnierAnsicht
        id={tid}
        reiter={route.seite === 't' ? (route.rest[0] ?? null) : null}
        code={route.seite === 'c' ? (route.rest[0] ?? null) : null}
        weitere={route.seite === 't' ? route.rest.slice(1) : []}
      />
    {/key}
  {:else}
    <p>{T.turnier.nichtGefunden}</p>
    <a class="knopf zweit" href={linkZu('')}>{T.app.zurueck}</a>
  {/if}
</main>

<Fuss />
{/if}
