<script lang="ts">
  import { onMount } from 'svelte';
  import { T } from '../texte';
  import { fehlerText } from '../app.svelte';
  import { klassen, klassenLaden, klassenSpeichern } from '../klassen.svelte';
  import { aktiveSparte, spartenName } from '../sparte.svelte';
  import SkalaEinstellung from './SkalaEinstellung.svelte';
  onMount(() => { void klassenLaden(); });
  let neueKlasse = $state('');
  let klassenMeldung = $state('');
  async function klasseHinzu(e: SubmitEvent) {
    e.preventDefault();
    if (!neueKlasse.trim()) return;
    try {
      await klassenSpeichern([...klassen.liste, neueKlasse]);
      neueKlasse = '';
      klassenMeldung = '';
    } catch (x) {
      klassenMeldung = fehlerText(x, T.app.fehlerAllgemein);
    }
  }
  async function klasseWeg(k: string) {
    try {
      await klassenSpeichern(klassen.liste.filter((x) => x !== k));
    } catch (x) {
      klassenMeldung = fehlerText(x, T.app.fehlerAllgemein);
    }
  }

</script>

  <details class="karte">
    <summary>{T.konto.klassenTitel}{#if aktiveSparte()} <span class="leise">· {spartenName(aktiveSparte()!)}</span>{/if}</summary>
    <p class="leise">{T.konto.klassenText}</p>
    {#if klassen.liste.length === 0}
      <p class="leise">{T.konto.klassenLeer}</p>
    {:else}
      <ul class="klassen">
        {#each klassen.liste as k (k)}
          <li><span>{k}</span><button class="klein gefahr" aria-label="{k}: {T.app.entfernen}" onclick={() => klasseWeg(k)}>✕</button></li>
        {/each}
      </ul>
    {/if}
    <form class="reihe" onsubmit={klasseHinzu}>
      <input class="wachsen" bind:value={neueKlasse} placeholder={T.konto.klassenPlatzhalter} aria-label={T.konto.klassenNeu} maxlength="40" autocomplete="off" />
      <button type="submit" class="zweit ok" disabled={!neueKlasse.trim()}>{T.konto.klassenNeu}</button>
    </form>
    {#if klassenMeldung}<div class="meldung fehler" role="alert">{klassenMeldung}</div>{/if}
  </details>

  <SkalaEinstellung />

<style>
  .klassen { list-style: none; padding: 0; margin: 0 0 10px; display: flex; flex-wrap: wrap; gap: 8px; }
  .klassen li { display: inline-flex; align-items: center; gap: 6px; padding: 4px 4px 4px 12px; border: 1px solid var(--linie); border-radius: 999px; max-width: 100%; min-width: 0; }
  .klassen li span { min-width: 0; overflow-wrap: anywhere; }
  summary { flex-wrap: wrap; }
  .reihe { flex-wrap: wrap; }
</style>
