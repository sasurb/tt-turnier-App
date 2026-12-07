<script lang="ts">
  import type { Snippet } from 'svelte';
  import { kopfAblage } from '../kopfAblage.svelte';

  /** Zeigt `inhalt` im App-Balken, solange diese Komponente existiert (siehe kopfAblage.svelte.ts) */
  let { inhalt }: { inhalt: Snippet } = $props();

  $effect(() => {
    const mein = inhalt;
    kopfAblage.inhalt = mein;
    return () => {
      if (kopfAblage.inhalt === mein) kopfAblage.inhalt = null;
    };
  });
</script>
