<script lang="ts">
  import { app, abmelden } from '../app.svelte';
  import { linkZu, route } from '../router.svelte';
  import { T } from '../texte';
  import { amGeraetDerZentrale, istZentrale } from '../zentrale.svelte';
  import { meineSparten, spartenMoeglich } from '../sparte.svelte';
  import { kopfAblage } from '../kopfAblage.svelte';
  import Symbol from './Symbol.svelte';

  /** Ab 0.23 vorerst ausgeblendet (Wunsch 30.11.); die Seite bleibt über #/sparte und Einladungen erreichbar */
  const SPARTE_IM_MENUE = false;

  let offen = $state(false);
  let wurzel: HTMLDivElement | undefined = $state();

  const name = $derived(app.sitzung?.konto.name ?? '');
  const initial = $derived(name.trim().charAt(0).toUpperCase() || '?');

  function aussen(e: PointerEvent) {
    if (offen && wurzel && !wurzel.contains(e.target as Node)) offen = false;
  }
  $effect(() => {
    void route.seite; // bei Seitenwechsel schließen
    offen = false;
  });
</script>

<svelte:window onpointerdown={aussen} onkeydown={(e) => e.key === 'Escape' && (offen = false)} />

<header>
  <a class="marke-app" href={linkZu('')}>
    <img src="./favicon.svg" alt="" width="28" height="28" />
    <span class="lang">{T.app.titel}</span>
    <span class="kurz">{T.app.kurz}</span>
  </a>
  {#if kopfAblage.inhalt}
    <!-- Postfach und Verbindungsstand des geöffneten Turniers (Leitstand), gleich neben dem Namen der App -->
    <div class="ablage" data-testid="kopf-ablage">{@render kopfAblage.inhalt()}</div>
  {/if}

  {#if app.sitzung}
    <!-- Schnellzugriff am PC (ab 0.20); am Handy stehen dieselben Punkte im Konto-Menü -->
    <nav class="schnell nur-pc" aria-label={T.kopf.schnellzugriff}>
      {#if !spartenMoeglich() || meineSparten().length}
        <a href={linkZu('turniere')} aria-current={route.seite === 'turniere' ? 'page' : undefined}><Symbol name="turniere" />{T.kopf.turniere}</a>
        <a href={linkZu('pool')} aria-current={route.seite === 'pool' ? 'page' : undefined}><Symbol name="pool" />{T.pool.titel}</a>
      {/if}
      {#if SPARTE_IM_MENUE && spartenMoeglich() && meineSparten().length}
        <a href={linkZu('sparte')} aria-current={route.seite === 'sparte' ? 'page' : undefined}><Symbol name="sparte" />{T.sparte.titel}</a>
      {/if}
    </nav>
    <div class="konto" bind:this={wurzel}>
      <button
        class="konto-knopf"
        aria-haspopup="menu"
        aria-expanded={offen}
        aria-label={T.kopf.menue}
        title={`${T.kopf.angemeldetAls} ${name}`}
        onclick={() => (offen = !offen)}
      >
        <span class="kreis" aria-hidden="true">{initial}</span>
        <span class="name">{name}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {#if offen}
        <div class="menue" role="menu">
          <div class="leise wer">{T.kopf.angemeldetAls}<br /><strong>{name}</strong><br />{app.sitzung.konto.email}</div>
          {#if amGeraetDerZentrale()}
            <a role="menuitem" href={linkZu('zentrale')}>{T.zentrale.menue}</a>
          {:else}
            <a role="menuitem" href={linkZu('konto')}>{T.kopf.konto}</a>
          {/if}
          {#if !spartenMoeglich() || meineSparten().length}
            <a role="menuitem" href={linkZu('turniere')}>{T.kopf.turniere}</a>
            <a role="menuitem" href={linkZu('pool')}>{T.pool.titel}</a>
          {/if}
          {#if SPARTE_IM_MENUE && spartenMoeglich() && meineSparten().length}
            <a role="menuitem" href={linkZu('sparte')} data-testid="menue-sparte">{T.sparte.titel}</a>
          {/if}
          {#if spartenMoeglich()}
            {#each app.sitzung.konto.ausschuesse ?? [] as a (a.id)}
              <a role="menuitem" href={linkZu(`ausschuss/${a.id}`)}>{T.ausschuss.titel}: {a.name}</a>
            {/each}
          {/if}
          {#if app.sitzung.konto.rolle === 'admin'}
            <a role="menuitem" href={linkZu('verwaltung')}>{T.kopf.verwaltung}</a>
          {/if}
          {#if !istZentrale()}
            <button role="menuitem" class="abmelden" onclick={abmelden}>{T.kopf.abmelden}</button>
          {/if}
        </div>
      {/if}
    </div>
  {:else if app.server.art === 'bereit' && !app.server.info.zentrale && route.seite !== 'anmelden'}
    <a class="anmelden" href={linkZu('anmelden')}>{T.kopf.anmelden}</a>
  {/if}
</header>

<style>
  header {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    background: var(--kopf);
    color: #fff;
    padding: calc(env(safe-area-inset-top) + 8px) 12px 8px 16px;
  }
  .marke-app {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    color: #fff;
    text-decoration: none;
    font-weight: 700;
    font-size: 1.1rem;
    min-height: 44px;
  }
  .marke-app img { border-radius: 7px; background: #fff2; }
  .ablage { display: flex; align-items: center; gap: 4px 14px; min-width: 0; flex: 1 1 auto; overflow: hidden; margin-right: auto; color: #fff; }
  .ablage :global(.status) { color: #e2e8f0; flex-wrap: nowrap; white-space: nowrap; }
  .ablage :global(.status .marke) { background: #fff; color: #0f172a; }
  .ablage :global(.glocke) { background: #ffffff1a; color: #fff; border-color: #fff6; }
  .ablage :global(.glocke:hover) { background: #ffffff33; }
  .kurz { display: none; }
  @media (max-width: 420px) {
    .lang { display: none; }
    .kurz { display: inline; }
  }
  .konto { position: relative; }
  .schnell { display: flex; gap: 4px; margin-left: auto; }
  .schnell a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 14px;
    border-radius: 999px;
    color: #fff;
    text-decoration: none;
    font-weight: 600;
  }
  .schnell a:hover { background: #ffffff1f; }
  .schnell a[aria-current='page'] { background: #ffffff2e; box-shadow: inset 0 -3px 0 #fff; }
  .konto-knopf, .anmelden {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 4px 12px 4px 4px;
    border-radius: 999px;
    border: 1px solid #fff6;
    background: #ffffff1a;
    color: #fff;
    font-weight: 600;
    text-decoration: none;
  }
  .anmelden { padding: 4px 16px; }
  .konto-knopf:hover, .anmelden:hover { background: #ffffff33; }
  .kreis {
    display: inline-grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: #fff;
    color: var(--kopf);
    font-weight: 700;
  }
  .name { max-width: 12rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 420px) {
    .name { max-width: 6.5rem; }
  }
  .menue {
    position: absolute;
    right: 0;
    top: calc(100% + 8px);
    min-width: 15rem;
    background: var(--flaeche);
    color: var(--text);
    border: 1px solid var(--linie);
    border-radius: var(--radius);
    box-shadow: 0 8px 24px rgb(0 0 0 / 18%);
    padding: 6px;
    display: flex;
    flex-direction: column;
  }
  .wer { padding: 8px 12px 10px; border-bottom: 1px solid var(--linie); margin-bottom: 4px; overflow-wrap: anywhere; }
  .menue a, .menue button {
    display: flex;
    align-items: center;
    min-height: 48px;
    padding: 0 12px;
    border-radius: 8px;
    color: var(--text);
    text-decoration: none;
    font-weight: 600;
    background: transparent;
    border: 0;
    justify-content: flex-start;
    width: 100%;
  }
  .menue a:hover, .menue button:hover { background: var(--grund); }
  .menue .abmelden { color: var(--rot); }
  @media (max-width: 600px) {
    header { position: relative; flex-wrap: wrap; }
    .marke-app { min-width: 0; gap: 8px; }
    .marke-app img { flex: none; }
    .konto { min-width: 0; margin-left: auto; }
    .konto-knopf { max-width: 100%; min-width: 0; }
    .konto-knopf .kreis { flex: 0 0 34px; }
    .konto-knopf .name { display: none; }
    .marke-app .kurz { overflow-wrap: anywhere; }
    /* Status und Postfach bekommen eine eigene Zeile statt hinter dem Kontoknopf zu verschwinden. */
    .ablage { order: 3; flex: 1 0 100%; margin-right: 0; overflow: visible; }
    .ablage :global(.status) { flex-wrap: wrap; white-space: normal; }
  }
  @media (max-width: 360px) {
    header { gap: 8px; padding-inline: 10px; }
    .konto-knopf .name { display: none; }
    .menue { min-width: min(15rem, calc(100vw - 20px)); }
  }
</style>
