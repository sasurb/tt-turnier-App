<script lang="ts">
  /**
   * Ab 09.12.2026: Die Mannschaftsleitung einer Gruppen-/Mannschaftsanmeldung sieht mit ihrer eigenen Kennung die
   * Kennungen ihrer Spieler (Spieler ohne eigene Mail-Adresse). Der Server liefert nur die eigene Gruppe und nur,
   * wenn diese Kennung als Mannschaftsführung gemeldet ist; sonst bleibt die Karte unsichtbar.
   */
  import type { CodesGruppeAntwort } from '@shared/protokoll';
  import { api } from '../../dienste';
  import { pinAnzeige } from '../../code';
  import { appBasis } from '../../zentrale.svelte';
  import { T } from '../../texte';
  import Hilfe from '../Hilfe.svelte';

  let { turnierId, token }: { turnierId: string; token: string } = $props();
  let liste = $state<CodesGruppeAntwort['spieler']>([]);
  let offen = $state(false);
  $effect(() => {
    let aktuell = true;
    api.codesGruppe(token, turnierId).then((a) => { if (aktuell) liste = a.spieler; }).catch(() => { if (aktuell) liste = []; });
    return () => { aktuell = false; };
  });
  const link = (c: string) => `${appBasis()}#/c/${turnierId}/${c}`;
</script>

{#if liste.length}
  <details class="karte" bind:open={offen} data-testid="mannschaft-kennungen">
    <summary><strong>{T.mannschaftKennungen.titel}</strong> <span class="leise">({liste.length})</span></summary>
    <p class="leise">{T.mannschaftKennungen.text}<Hilfe text={T.mannschaftKennungen.hilfe} /></p>
    <ul class="liste">
      {#each liste as s (s.bezug)}
        <li class="zeile">
          <span class="wachsen">{s.name}</span>
          <strong class="code">{pinAnzeige(s.code)}</strong>
          <a class="knopf zweit klein" href={link(s.code)} target="_blank" rel="noopener" aria-label="{T.mannschaftKennungen.link}: {s.name}">{T.mannschaftKennungen.link}</a>
        </li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  details > summary { min-height: 44px; display: flex; align-items: center; gap: 6px; cursor: pointer; }
  .zeile { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .code { font-family: ui-monospace, monospace; font-size: 1.2rem; letter-spacing: 0.1em; color: var(--blau); }
</style>
