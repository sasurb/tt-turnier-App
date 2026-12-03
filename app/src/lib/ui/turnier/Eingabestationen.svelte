<script lang="ts">
  import type { StationsModus } from '@shared/protokoll';
  import { appBasis } from '../../zentrale.svelte';
  import { nativ } from '../../nativ';
  import QrCode from './QrCode.svelte';

  let { id, spielfeld, pausenraum }: { id: string; spielfeld: boolean; pausenraum: boolean } = $props();
  const stationen: { modus: StationsModus; name: string }[] = [
    { modus: 'spielfeld', name: 'Spielfeld' },
    { modus: 'pausenraum', name: 'Pausenraum' },
  ];
  const teilenMoeglich = typeof navigator !== 'undefined' && (!!navigator.share || !!nativ());
  let qr = $state<StationsModus | null>(null);
  let kopiert = $state<StationsModus | null>(null);

  async function kopieren(modus: StationsModus, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      kopiert = modus;
    } catch {
      prompt('Stationslink kopieren', url);
    }
  }

  async function teilen(name: string, url: string) {
    const geraet = nativ();
    if (geraet) {
      geraet.textTeilen(name, url);
      return;
    }
    try {
      await navigator.share({ title: name, url });
    } catch {
      // Teilen abgebrochen oder vom Browser nicht unterstützt.
    }
  }
</script>

<section data-testid="station-zugaenge">
  <h2>Eingabestationen</h2>
  <p>Öffne den Stationslink auf dem dafür vorgesehenen Gerät. Die Freigabe erfordert eine berechtigte Kennung und meldet das Gerät von der normalen Turnieransicht ab.</p>
  {#each stationen as { modus, name } (modus)}
    {#if modus === 'spielfeld' ? spielfeld : pausenraum}
      {@const url = `${appBasis()}#/station/${id}/${modus}`}
      <section class="karte" data-testid="station-{modus}">
        <h3>{name}</h3>
        <div class="reihe">
          <a class="knopf ok" href={url} target="_blank" rel="noopener">{name} öffnen</a>
          <button type="button" class="zweit" onclick={() => kopieren(modus, url)}>{kopiert === modus ? 'Link kopiert' : 'Link kopieren'}</button>
          {#if teilenMoeglich}<button type="button" class="zweit" onclick={() => teilen(name, url)}>Link teilen</button>{/if}
          <button type="button" class="zweit" aria-expanded={qr === modus} onclick={() => (qr = qr === modus ? null : modus)}>QR-Code</button>
        </div>
        <input aria-label="Stationslink {name}" value={url} readonly onfocus={(e) => e.currentTarget.select()} />
        {#if qr === modus}<QrCode text={url} groesse={220} label="Stationslink {name}" />{/if}
      </section>
    {/if}
  {/each}
</section>

<style>
  .reihe { flex-wrap: wrap; margin-bottom: 8px; }
</style>
