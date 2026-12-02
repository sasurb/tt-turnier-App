<script lang="ts">
  import { onMount } from 'svelte';
  import type { TurnierInfo } from '@shared/protokoll';
  import { T } from '../texte';
  import { gehe, linkZu } from '../router.svelte';
  import { api } from '../dienste';
  import { app, anmeldungAbgelaufen, fehlerText, kontoTurnierOeffnen } from '../app.svelte';
  import { codeAnzeige } from '../code';
  import { istZentrale } from '../zentrale.svelte';
  import { darfAnlegen, meineSparten, spartenName } from '../sparte.svelte';
  import Symbol from './Symbol.svelte';

  /** Alle Turniere des angemeldeten Kontos (Konto-Menü → „Meine Turniere“). */
  let liste = $state<TurnierInfo[] | null>(null);
  let fehler = $state('');
  let suche = $state('');
  const zentrale = $derived(istZentrale());
  const gefiltert = $derived((liste ?? []).filter((t) => !suche.trim() || t.name.toLowerCase().includes(suche.trim().toLowerCase()) || t.id.includes(suche.replace(/\s/g, '').toUpperCase())));
  /** Mehrere Sparten: Name der Sparte am Turnier */
  const mehrereSparten = $derived(meineSparten().length > 1);
  function sparteVon(t: TurnierInfo) {
    const s = meineSparten().find((x) => x.id === t.sparte);
    return s ? spartenName(s) : '';
  }

  onMount(async () => {
    if (!app.sitzung) {
      gehe('anmelden');
      return;
    }
    try {
      liste = (await api.turniere(app.sitzung.token)).turniere;
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) fehler = fehlerText(x, T.app.fehlerAllgemein);
    }
  });

  function datum(d: string | null) {
    return d ? new Date(d + 'T12:00:00').toLocaleDateString('de-DE') : '';
  }
</script>

<div class="turniere-kopf">
  <h1>{T.start.meineTurniere}</h1>
  {#if darfAnlegen()}
    <a class="knopf ok" href={linkZu('neu')} data-testid="neues-turnier">+ {T.start.neuesTurnier}</a>
  {/if}
</div>

{#if fehler}
  <div class="meldung fehler" role="alert">{fehler}</div>
{:else if !liste}
  <p class="karte leise" role="status">{T.app.laden}</p>
{:else if liste.length === 0}
  <p class="karte leise">{darfAnlegen() ? T.start.keineTurniere : T.start.keineTurniereEingeladen}</p>
{:else}
  {#if liste.length > 1}
    <div class="turnier-suche">
      <label for="turnier-suche">{T.start.turnierSuche}</label>
      <input id="turnier-suche" type="search" bind:value={suche} autocomplete="off" />
    </div>
  {/if}
  {#if gefiltert.length === 0}
    <div class="karte">
      <p class="leise" role="status">{T.start.sucheLeer}</p>
      <button class="zweit" type="button" onclick={() => (suche = '')}>{T.start.sucheLeeren}</button>
    </div>
  {:else}
    <ul class="turnierkarten">
      {#each gefiltert as t (t.id)}
        <li>
          <button type="button" class="karte turnierkarte" onclick={() => kontoTurnierOeffnen(t)}>
            <span class="reihe"><Symbol name="turniere" /><strong>{t.name}</strong></span>
            <span class="leise details">
              <span class="kennung">{codeAnzeige(t.id)}</span>{#if mehrereSparten && sparteVon(t)} · {sparteVon(t)}{/if}
              {#if t.datum || t.enddatum}
                <span>{datum(t.datum)}{#if t.enddatum && t.enddatum !== t.datum}{t.datum ? ' – ' : 'bis '}{datum(t.enddatum)}{/if}</span>
              {/if}
            </span>
            {#if t.zentrale}<span class="marke">{T.zentrale.liegtAndere(t.zentrale)}</span>{:else}<span class="marke online">{zentrale ? T.zentrale.modus : T.start.modusOnline}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{/if}

<style>
  .turniere-kopf { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 20px; }
  .turniere-kopf h1 { margin: 0; font-size: clamp(1.75rem, 3vw, 2.5rem); letter-spacing: -.025em; }
  .turnier-suche { max-width: 34rem; margin-bottom: 18px; }
  .turnier-suche input { background: var(--flaeche); }
  .kennung { font-family: ui-monospace, monospace; letter-spacing: 0.05em; }
  .turnierkarten { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); gap: var(--abstand); margin: 0; padding: 0; list-style: none; }
  .turnierkarte { flex-direction: column; align-items: flex-start; justify-content: start; margin: 0; gap: 12px; width: 100%; height: 100%; text-align: left; background: var(--flaeche); color: var(--text); border-color: var(--linie); }
  .turnierkarte > .reihe { flex-wrap: nowrap; }
  .turnierkarte strong { overflow-wrap: anywhere; }
  .turnierkarte .details { display: grid; gap: 4px; font-weight: 400; }
  .turnierkarte .marke { text-align: left; margin-top: auto; }
  .turnierkarte:hover:not(:disabled) { box-shadow: var(--schatten); border-color: var(--blau); }
</style>
