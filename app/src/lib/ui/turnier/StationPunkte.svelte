<script lang="ts">
  let { beschriftung, werte, waehlen, seiten = [], disabled = false, satzstand = false }: {
    beschriftung: string;
    werte: (number | undefined)[];
    waehlen: (index: number, wert: number) => void;
    seiten?: string[];
    disabled?: boolean;
    satzstand?: boolean;
  } = $props();

  let feld = $state(0);
  let hoch = $state(false);
  const anzeige = $derived(werte[feld]);
  const zahlen = $derived(Array.from({ length: satzstand ? 10 : 30 }, (_, i) => i + (hoch ? 30 : 0)));

  function feldWaehlen(index: number) {
    feld = index;
    hoch = !satzstand && (werte[index] ?? 0) >= 30;
  }
</script>

<div class="block" role="group" aria-label={beschriftung}>
  {#if seiten.length}
    <div class="seiten">
      {#each seiten as name, index (index)}
        <button type="button" class="zweit" aria-pressed={feld === index} {disabled} onclick={() => feldWaehlen(index)}>
          {name} <strong>{werte[index] ?? '–'}</strong>
        </button>
      {/each}
    </div>
  {:else}
    <p>{beschriftung} <strong data-testid="stations-punktwert">{anzeige ?? '–'}</strong></p>
  {/if}
  <div class="zahlen">
    {#each zahlen as zahl (zahl)}
      <button type="button" class="zweit" aria-pressed={anzeige === zahl} {disabled} onclick={() => waehlen(feld, zahl)}>{zahl}</button>
    {/each}
  </div>
  {#if !satzstand}
    <div class="schalter">
      <button type="button" class="zweit" {disabled} onclick={() => (hoch = !hoch)}>{hoch ? '<29' : '>29'}</button>
      {#if seiten.length && hoch && (anzeige ?? 0) >= 59 && (anzeige ?? 0) < 999}
        <button type="button" class="zweit" {disabled} onclick={() => waehlen(feld, (anzeige ?? 59) + 1)}>+1</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .block { display: grid; gap: .3rem; min-width: 0; }
  p { margin: 0; }
  .zahlen { display: grid; grid-template-columns: repeat(10,minmax(0,1fr)); gap: clamp(2px, .75vw, 6px); }
  button { min-width: 0; min-height: 44px; padding: 5px 2px; font-variant-numeric: tabular-nums; }
  .zahlen button { font-size: clamp(.85rem, 3.2vw, 1.15rem); }
  .seiten { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .35rem; }
  .seiten button { overflow-wrap: anywhere; }
  .schalter { display: flex; justify-content: flex-end; gap: .35rem; }
  .schalter button { min-width: 56px; }
  button[aria-pressed='true'] { background: #176a45; color: white; }
</style>
