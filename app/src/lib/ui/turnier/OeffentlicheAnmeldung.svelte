<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '../../dienste';
  import { linkZu } from '../../router.svelte';
  import type { AnmeldungInfo } from '@shared/protokoll';

  let { id }: { id: string } = $props();
  let info = $state<AnmeldungInfo | null>(null);
  onMount(async () => {
    try {
      info = await api.anmeldungInfo(id);
    } catch {
      // Ein Turnier ohne konfigurierte Anmeldung liefert 404.
    }
  });
</script>

{#if info?.moeglich}
  <section class="karte" data-testid="oeffentliche-anmeldung">
    <h2>Zum Turnier anmelden</h2>
    <div class="reihe">
      {#if info.einzel !== false}<a class="knopf ok" href={linkZu(`meldung/${id}/einzel`)}>Einzelanmeldung</a>{/if}
      {#if info.gruppe}<a class="knopf zweit" href={linkZu(`meldung/${id}/gruppe`)}>Sammelanmeldung durch die Mannschaftsleitung</a>{/if}
    </div>
  </section>
{/if}

<style>
  .reihe { flex-wrap: wrap; }
</style>
