<script lang="ts">
  import { T } from '../../texte';
  import { uhrzeitText } from '../../engine/modell';
  import type { TischAnzeige } from '../../engine/tischanzeige';

  /** Kompakte Tischfläche: ausschließlich aktuelles Spiel, keine Ergebnis-Historie und keine leeren Punktestandfelder. */
  let {
    anzeige: a, label, aktion = null, leerText = null, details = [], ende = null, zeitTestId = undefined, endeTestId = undefined, ohneNummer = false, kompakt = false,
  }: {
    anzeige: TischAnzeige;
    label: string;
    aktion?: (() => void) | null;
    leerText?: string | null;
    details?: { verein: string; farbe: string; titel: string }[];
    ende?: number | null;
    zeitTestId?: string;
    endeTestId?: string;
    ohneNummer?: boolean;
    /** Leitstand: „läuft seit …“ in einer Zeile, darunter das voraussichtliche Ende; Schrift passt sich der Kachel an */
    kompakt?: boolean;
  } = $props();

  const seiten = $derived(a.spiel && a.a && a.b ? [a.a, a.b] : null);
  const zeitText = $derived(!a.spiel || a.minuten === null ? '' : a.aufgerufen ? T.tische.aufgerufenSeit(a.minuten) : T.tische.gestartetSeit(a.minuten));
</script>

{#snippet inhalt()}
  {#if !ohneNummer}<span class="nr">{a.nr}</span>{/if}
  <span class="netz" aria-hidden="true"></span>
  {#if seiten}
    {#each seiten as s, i (i)}
      <span class="seite" class:rechts={i === 1}>
        <span class="nm" title={details[i]?.titel ?? s.name}>{s.name}</span>
        {#if details[i]?.verein}<span class="verein"><i style="background:{details[i]?.farbe}" aria-hidden="true"></i>{details[i]?.verein}</span>{/if}
        {#if a.teilspiel}<span class="teil">{i === 0 ? a.teilspiel.a : a.teilspiel.b}</span>{/if}
      </span>
    {/each}
  {:else}
    <span class="mitte">{a.zustand === 'gesperrt' ? `🔒 ${T.tische.gesperrt}` : (leerText || T.tische.frei)}</span>
  {/if}
  {#if zeitText || (a.spiel && ende !== null)}
    <span class="zeit" class:kompakt>
      {#if zeitText}<span class="beginn" data-testid={zeitTestId}>{zeitText}</span>{/if}
      {#if a.spiel && ende !== null}<span class="ende" data-testid={endeTestId} title={T.leitstand.tischFreiAb(uhrzeitText(ende))}>{T.tische.endeKurz(uhrzeitText(ende))}</span>{/if}
    </span>
  {/if}
{/snippet}

{#if aktion}
  <button type="button" class="tt" class:ohneNummer class:frei={a.zustand === 'frei'} class:gesperrt={a.zustand === 'gesperrt'} class:aufgerufen={a.zustand === 'laeuft' && a.aufgerufen} class:belegt={!!a.spiel} onclick={aktion} aria-label={label} data-testid="tischflaeche">
    {@render inhalt()}
  </button>
{:else}
  <div class="tt" class:ohneNummer class:frei={a.zustand === 'frei'} class:gesperrt={a.zustand === 'gesperrt'} class:aufgerufen={a.zustand === 'laeuft' && a.aufgerufen} class:belegt={!!a.spiel} role="img" aria-label={label} data-testid="tischflaeche">
    {@render inhalt()}
  </div>
{/if}

<style>
  .tt {
    --tt-flaeche: #14577b;
    --tt-linie: #fff;
    --tt-schrift: #fff;
    --tt-schrift-leise: #e2edf6;
    position: relative;
    box-sizing: border-box;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: center;
    width: 100%;
    min-width: 0;
    min-height: 2.3em;
    margin: .15em 0;
    padding: .18em .25em;
    border: 2px solid var(--tt-linie);
    border-radius: .25em;
    background: var(--tt-flaeche);
    color: var(--tt-schrift);
    font: inherit;
    text-align: left;
    gap: 0;
  }
  .tt.belegt:not(.ohneNummer) { padding-top: 1.2em; }
  button.tt { cursor: pointer; min-height: 44px; }
  button.tt:hover { background: var(--tt-flaeche); filter: brightness(1.08); }
  button.tt:focus-visible { outline: 3px solid var(--fokus); outline-offset: 2px; }
  .netz { position: absolute; top: 0; bottom: 0; left: 50%; width: 2px; transform: translateX(-50%); background: var(--tt-linie); pointer-events: none; }
  .nr { position: absolute; top: .15em; left: .3em; z-index: 2; background: var(--tt-linie); color: var(--tt-flaeche); font-weight: 800; border-radius: .2em; padding: 0 .35em; font-size: .75em; line-height: 1.35; }
  .belegt .nr { left: 50%; transform: translateX(-50%); }
  .seite { display: flex; flex-direction: column; align-items: center; gap: .12em; min-width: 0; padding: .15em .35em; text-align: center; }
  .nm { font-weight: 700; font-size: .9em; line-height: 1.2; max-width: 100%; overflow-wrap: anywhere; }
  .verein, .teil { font-size: .7em; line-height: 1.15; color: var(--tt-schrift-leise); max-width: 100%; overflow-wrap: anywhere; }
  .verein { display: flex; align-items: center; gap: .28em; }
  .verein i { width: .68em; height: .68em; border: 1px solid currentColor; border-radius: 2px; flex: none; }
  .zeit { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: .1em .45em; z-index: 2; background: var(--tt-flaeche); font-size: .73em; line-height: 1.3; padding: .25em; font-variant-numeric: tabular-nums; }
  .beginn { min-width: 0; color: var(--tt-schrift); font-weight: 700; text-align: left; overflow-wrap: anywhere; }
  .ende { grid-column: 2; min-width: 0; color: var(--tt-schrift-leise); font-weight: 400; text-align: right; white-space: nowrap; }
  /* Leitstand (kompakt): Beginn und Ende je in einer eigenen Zeile; die Schrift wird mit der Kachelbreite kleiner */
  .zeit.kompakt { display: flex; flex-direction: column; gap: 0; padding: .2em .15em; font-size: clamp(.58rem, 7.4cqi, .73rem); line-height: 1.25; }
  .zeit.kompakt .beginn, .zeit.kompakt .ende { grid-column: auto; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  .mitte { grid-column: 1 / -1; justify-self: center; z-index: 2; background: var(--tt-flaeche); padding: 0 .35em; font-size: .83em; font-weight: 600; text-align: center; overflow-wrap: anywhere; max-width: 80%; }
  .tt.frei { --tt-flaeche: var(--flaeche); --tt-linie: var(--blau); --tt-schrift: var(--text); --tt-schrift-leise: var(--leise); border-style: dashed; }
  .tt.frei .mitte { color: var(--blau); }
  .tt.gesperrt { --tt-flaeche: var(--grund); --tt-linie: var(--linie); --tt-schrift: var(--leise); --tt-schrift-leise: var(--leise); }
  .tt.gesperrt .nr { color: var(--leise); }
  .tt.aufgerufen { --tt-flaeche: #facc15; --tt-linie: #713f12; --tt-schrift: #1c1917; --tt-schrift-leise: #422006; }
  :global(:where(html[data-farbschema='dunkel'])) .tt.belegt:not(.aufgerufen) { --tt-flaeche: #194766; --tt-linie: #e8edf3; --tt-schrift: #f3f6fa; --tt-schrift-leise: #d3e2f0; }
</style>
