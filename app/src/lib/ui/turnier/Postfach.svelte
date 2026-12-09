<script lang="ts">
  /**
   * Briefumschlag im Kopf (ab 09.12.2026): öffnet den Bereich „Nachrichten“ und zeigt die Zahl neuer Nachrichten im
   * Eingang. Abfrage alle 2 Minuten, solange die Seite sichtbar ist; neue Nachrichten melden sich zusätzlich mit einem
   * Hinweis (onNeu). Vorher (0.18) öffnete die Glocke einen Dialog.
   */
  import { onDestroy, onMount } from 'svelte';
  import type { PostfachAntwort } from '@shared/protokoll';
  import { api } from '../../dienste';
  import { linkZu } from '../../router.svelte';
  import { T } from '../../texte';

  let { turnierId, token, onNeu }: { turnierId: string; token: string; onNeu?: (n: number) => void } = $props();

  let stand = $state<PostfachAntwort | null>(null);
  let bekannt = -1;

  async function laden() {
    if (document.visibilityState !== 'visible') return;
    try {
      const s = await api.postfach(token, turnierId, 'eingang');
      const neueste = s.nachrichten[0]?.id ?? 0;
      if (bekannt >= 0 && neueste > bekannt && s.ungelesen > 0) onNeu?.(s.ungelesen);
      bekannt = neueste;
      stand = s;
    } catch {
      /* kein Netz oder keine Berechtigung – später erneut */
    }
  }

  let takt: ReturnType<typeof setInterval> | undefined;
  onMount(() => {
    void laden();
    takt = setInterval(() => void laden(), 120_000);
    const f = () => void laden();
    window.addEventListener('tt-postfach-neu', f);
    return () => window.removeEventListener('tt-postfach-neu', f);
  });
  onDestroy(() => clearInterval(takt));

  const ungelesen = $derived(stand?.ungelesen ?? 0);
  /** Für den Abgleich von außen (z. B. nach dem Senden oder Lesen im Bereich „Nachrichten“) */
  export function neuLaden() {
    return laden();
  }
</script>

{#if stand}
  <a
    class="knopf glocke zweit klein"
    class:neu={ungelesen > 0}
    href={linkZu(`t/${turnierId}/nachrichten`)}
    aria-label={ungelesen ? T.postfach.knopfZahl(ungelesen) : T.postfach.knopf}
    title={ungelesen ? T.postfach.knopfZahl(ungelesen) : T.postfach.knopf}
    data-testid="postfach-knopf"
  >
    <span aria-hidden="true">✉</span>{#if ungelesen}<span class="zahl" data-testid="postfach-zahl">{ungelesen}</span>{/if}
  </a>
{/if}

<style>
  .glocke { position: relative; min-width: 44px; min-height: 44px; padding: 6px 10px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; text-decoration: none; }
  .glocke.neu { border-color: var(--orange); }
  .zahl {
    background: var(--orange);
    color: #1a1000;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 700;
    min-width: 1.4rem;
    padding: 0 6px;
    line-height: 1.4rem;
  }
</style>
