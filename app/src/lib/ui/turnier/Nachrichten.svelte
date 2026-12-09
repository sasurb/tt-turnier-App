<script lang="ts">
  /**
   * Bereich „Nachrichten“ (ab 09.12.2026) – aufgebaut wie ein Postfach: Eingang (neue zuerst markiert), Gesendet
   * (nur Turnierleitung) und „Neue Nachricht“ (Nachricht an Teilnehmer, nur Turnierleitung). Texte werden nur als
   * Text angezeigt (kein HTML). Ohne Server (lokal) gibt es diesen Bereich nicht.
   */
  import type { Nachricht, PostfachAntwort } from '@shared/protokoll';
  import { api } from '../../dienste';
  import { fehlerText } from '../../app.svelte';
  import { linkZu } from '../../router.svelte';
  import { T } from '../../texte';
  import type { TurnierZustand } from '../../engine/zustand';
  import Hilfe from '../Hilfe.svelte';
  import Rundmail from './Rundmail.svelte';

  let { z, turnierId, token, leitung, ordner = 'eingang' }: {
    z: TurnierZustand; turnierId: string; token: string; leitung: boolean; ordner?: string;
  } = $props();

  type Ordner = 'eingang' | 'gesendet' | 'neu';
  const aktiv = $derived<Ordner>(ordner === 'gesendet' && leitung ? 'gesendet' : ordner === 'neu' && leitung ? 'neu' : 'eingang');
  let eingang = $state<PostfachAntwort | null>(null);
  let gesendet = $state<PostfachAntwort | null>(null);
  let fehler = $state('');
  let laden = $state(false);
  /** IDs, die beim Öffnen noch ungelesen waren – bleiben in dieser Ansicht als „neu“ markiert */
  let neuMarkiert = $state<Set<number>>(new Set());
  let offenId = $state<number | null>(null);

  async function eingangLaden(markieren: boolean) {
    const s = await api.postfach(token, turnierId, 'eingang');
    if (markieren) {
      neuMarkiert = new Set(s.nachrichten.filter((n) => !n.gelesen).map((n) => n.id));
      const bis = s.nachrichten[0]?.id;
      if (bis && s.ungelesen > 0) {
        try {
          await api.postfachGelesen(token, turnierId, bis, 'eingang');
          window.dispatchEvent(new Event('tt-postfach-neu'));
        } catch {
          /* beim nächsten Öffnen erneut */
        }
      }
    }
    eingang = s;
  }
  async function neuLaden() {
    laden = true;
    fehler = '';
    try {
      if (aktiv === 'eingang') await eingangLaden(true);
      else if (aktiv === 'gesendet') gesendet = await api.postfach(token, turnierId, 'gesendet');
      else if (!eingang) await eingangLaden(false);
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laden = false;
    }
  }
  $effect(() => {
    void aktiv;
    void token;
    void neuLaden();
  });

  function zeit(iso: string) {
    return new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
  }
  const anzahlNeu = $derived(eingang ? Math.max(eingang.ungelesen, aktiv === 'eingang' ? neuMarkiert.size : 0) : 0);
  const liste = $derived(aktiv === 'gesendet' ? gesendet : eingang);
</script>

<section class="nachrichten" data-testid="nachrichten">
  <nav class="karteireiter" aria-label={T.nachrichten.ordner}>
    <a href={linkZu(`t/${turnierId}/nachrichten`)} aria-current={aktiv === 'eingang' ? 'page' : undefined} data-testid="nachrichten-eingang">
      📥 {T.nachrichten.eingang}{#if anzahlNeu}<span class="zahl" data-testid="nachrichten-neu">{anzahlNeu}</span>{/if}
    </a>
    {#if leitung}
      <a href={linkZu(`t/${turnierId}/nachrichten/gesendet`)} aria-current={aktiv === 'gesendet' ? 'page' : undefined} data-testid="nachrichten-gesendet">📤 {T.nachrichten.gesendet}</a>
      <a href={linkZu(`t/${turnierId}/nachrichten/neu`)} aria-current={aktiv === 'neu' ? 'page' : undefined} data-testid="nachrichten-neu-schreiben">✏️ {T.nachrichten.neu}</a>
    {/if}
  </nav>

  {#if fehler}<p class="meldung fehler" role="alert">{fehler}</p>{/if}

  {#if aktiv === 'neu'}
    <Rundmail {z} {turnierId} {token} eingebettet gesendet={() => window.dispatchEvent(new Event('tt-postfach-neu'))} />
  {:else}
    <div class="karte">
      <div class="kopfzeile">
        <h2>{aktiv === 'gesendet' ? T.nachrichten.gesendet : T.nachrichten.eingang}<Hilfe text={aktiv === 'gesendet' ? T.postfach.hilfeGesendet : leitung ? T.nachrichten.hilfeLeitung : T.postfach.hilfe} /></h2>
        <button class="zweit klein neutral" onclick={() => void neuLaden()} disabled={laden} data-testid="nachrichten-aktualisieren">{T.nachrichten.aktualisieren}</button>
      </div>
      {#if aktiv === 'gesendet' && gesendet && gesendet.wartend > 0}<p class="meldung info">{T.postfach.wartend(gesendet.wartend)}</p>{/if}
      {#if !liste}
        <p class="leise">{laden ? T.nachrichten.laedt : ''}</p>
      {:else if !liste.nachrichten.length}
        <p class="leise">{aktiv === 'gesendet' ? T.postfach.leerGesendet : T.postfach.leer}</p>
      {:else}
        <ul class="liste postliste">
          {#each liste.nachrichten as n (n.id)}
            {@render eintrag(n)}
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</section>

{#snippet eintrag(n: Nachricht)}
  {@const neu = aktiv === 'eingang' && (neuMarkiert.has(n.id) || !n.gelesen)}
  <li class:ungelesen={neu} data-testid="nachricht">
    <button class="kopf-knopf" aria-expanded={offenId === n.id} onclick={() => (offenId = offenId === n.id ? null : n.id)}>
      <span class="zeile">
        {#if neu}<span class="marke neu-marke">{T.nachrichten.neuMarke}</span>{/if}
        <span class="marke">{T.postfach.arten[n.art] ?? n.art}</span>
        <span class="leise">{zeit(n.zeit)} · {n.von}</span>
      </span>
      <strong class="betreff">{n.titel}</strong>
    </button>
    {#if offenId === n.id || neu}<p class="text">{n.text}</p>{/if}
  </li>
{/snippet}

<style>
  .karteireiter { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; padding: 6px; border: 1px solid var(--linie); background: var(--flaeche); border-radius: var(--radius); }
  .karteireiter a { min-height: 44px; display: inline-flex; align-items: center; gap: 6px; padding: 0 16px; border-radius: 8px; background: var(--grund); color: var(--text); font-weight: 700; text-decoration: none; }
  .karteireiter a[aria-current='page'] { background: var(--bereich, var(--blau)); color: var(--auf-bereich, #fff); }
  @media (max-width: 600px) { .karteireiter a { flex: 1 1 auto; justify-content: center; padding: 0 8px; font-size: 0.92rem; } }
  .zahl { background: var(--orange); color: #1a1000; border-radius: 999px; font-size: 0.8rem; font-weight: 700; min-width: 1.4rem; padding: 0 6px; line-height: 1.4rem; text-align: center; }
  .kopfzeile { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
  .kopfzeile h2 { margin: 0; }
  .postliste { margin-top: 10px; }
  .postliste li { border-bottom: 1px solid var(--linie); padding: 6px 0; }
  .kopf-knopf { all: unset; box-sizing: border-box; display: grid; gap: 2px; width: 100%; min-height: 44px; cursor: pointer; padding: 4px 2px; }
  .kopf-knopf:focus-visible { outline: 3px solid var(--blau); outline-offset: 2px; }
  .zeile { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .betreff { display: block; overflow-wrap: anywhere; }
  .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 6px 0 4px; }
  li.ungelesen { border-left: 4px solid var(--orange); padding-left: 10px; }
  .neu-marke { background: var(--orange); color: #1a1000; }
</style>
