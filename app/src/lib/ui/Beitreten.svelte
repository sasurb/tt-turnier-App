<script lang="ts">
  import type { TurnierInfo } from '@shared/protokoll';
  import { T } from '../texte';
  import { gehe, linkZu } from '../router.svelte';
  import { api } from '../dienste';
  import { app, fehlerText } from '../app.svelte';
  import { ApiFehler } from '../engine/api';
  import { codeAnzeige, codeEingabe, turnierKennungEingabe, turnierKennungLesen } from '../code';
  import Hilfe from './Hilfe.svelte';
  import KennungFeld from './KennungFeld.svelte';

  /**
   * Schritt 1: Turnierkennung (ab 0.17 Buchstaben und Ziffern, z. B. „K7QM 3XRP“, oder Wunschkennung) oder Link → Turnier wird gesucht und angezeigt.
   * Schritt 2: eigene Kennung (Leitung, Helfer, Spieler) oder „Nur zuschauen“.
   */
  let kennung = $state('');
  let link = $state('');
  let linkOffen = $state(false);
  let turnier = $state<TurnierInfo | null>(null);
  let eigene = $state('');
  let fehler = $state('');
  let sucht = $state(false);

  function datum(d: string | null) {
    return d ? new Date(d + 'T12:00:00').toLocaleDateString('de-DE') : '';
  }

  async function suchen(e?: SubmitEvent) {
    e?.preventDefault();
    fehler = '';
    const ziel = linkOffen && link.trim() ? turnierKennungLesen(link) : turnierKennungLesen(kennung);
    if (!ziel) {
      fehler = T.beitreten.kennungHinweis;
      return;
    }
    if (ziel.code) {
      gehe(`c/${ziel.turnier}/${ziel.code}`);
      return;
    }
    sucht = true;
    try {
      turnier = (await api.turnier(ziel.turnier)).turnier;
      kennung = turnier.id;
    } catch (x) {
      fehler = x instanceof ApiFehler && x.code === 'nicht_gefunden' ? T.beitreten.nichtGefunden : fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sucht = false;
    }
  }

  function mitKennung(e: Event) {
    e.preventDefault();
    // Read the live field value at submit time as well as its bound state. This
    // keeps Kennung entry reliable in browsers that defer child-component bindings.
    const pin = codeEingabe((document.getElementById('ek') as HTMLInputElement | null)?.value ?? eigene);
    if (!turnier || !/^\d{6}$/.test(pin)) return;
    gehe(`c/${turnier.id}/${pin}`);
  }
  function zuschauen() {
    if (turnier) gehe('t/' + turnier.id);
  }
</script>

<h1>{T.beitreten.titel}</h1>

{#if app.server.art !== 'bereit'}
  <div class="meldung info">{T.app.keinServer}</div>
{/if}

<div class="beitritt-layout" class:gefunden-layout={!!turnier}>
<form class="karte beitritt-karte" onsubmit={suchen}>
  <h2>{T.beitreten.schritt1}</h2>
  {#if turnier}
    <p class="gefunden">
      <strong>{turnier.name}</strong><br />
      <span class="leise">{datum(turnier.datum)}{turnier.datum ? ' · ' : ''}{turnier.veranstalter} · <span class="kennung">{codeAnzeige(turnier.id)}</span></span>
    </p>
    <button type="button" class="zweit klein neutral" onclick={() => (turnier = null)}>{T.beitreten.zurueck}</button>
  {:else}
    <div class="label-zeile"><label for="tk">{T.beitreten.kennung}</label><Hilfe text={T.beitreten.kennungHilfe} /></div>
    <input
      id="tk"
      class="turnierkennung"
      value={kennung}
      oninput={(e) => {
        kennung = turnierKennungEingabe(e.currentTarget.value);
        e.currentTarget.value = kennung;
      }}
      autocomplete="off"
      autocapitalize="characters"
      spellcheck="false"
      maxlength="14"
      placeholder="K7QM3XRP"
      aria-describedby="tk-hinweis"
    />
    <p class="leise" id="tk-hinweis">{T.beitreten.kennungFormat}</p>
    <details class="link" bind:open={linkOffen}>
      <summary>{T.beitreten.linkEinfuegen}</summary>
      <input bind:value={link} autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://…/#/t/…" aria-label={T.beitreten.linkEinfuegen} />
    </details>
    {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
    <div class="reihe" style="margin-top:12px">
      <button type="submit" disabled={sucht || (!(linkOffen && link.trim()) && kennung.length < 4)}>{T.beitreten.weiter}</button>
      <a class="knopf zweit" href={linkZu('')}>{T.app.abbrechen}</a>
    </div>
  {/if}
</form>

{#if turnier}
  <form class="karte beitritt-karte" onsubmit={mitKennung}>
    <h2>{T.beitreten.schritt2}</h2>
    <p class="leise">{T.beitreten.eigeneHilfe}</p>
    <label for="ek">{T.beitreten.eigene}</label>
    <KennungFeld id="ek" bind:wert={eigene} label={T.beitreten.eigene} autofocus />
    <div class="reihe" style="margin-top:12px">
      <button type="button" onclick={mitKennung} disabled={eigene.length !== 6} data-testid="mit-kennung">{T.beitreten.mitKennung}</button>
      <button type="button" class="zweit" onclick={zuschauen} data-testid="zuschauen">{T.beitreten.zuschauen}</button>
    </div>
  </form>
{/if}
</div>

<style>
  .beitritt-layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--abstand); align-items: start; }
  .beitritt-karte { min-width: 0; margin-bottom: 0; overflow-wrap: anywhere; }
  .beitritt-karte h2 { border-left: 4px solid var(--blau); padding-left: 12px; margin-bottom: 18px; }
  @media (min-width: 760px) {
    .gefunden-layout { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 600px) {
    .beitritt-karte .reihe { display: grid; grid-template-columns: minmax(0, 1fr); }
    .beitritt-karte .reihe > :is(button, a) { width: 100%; }
  }
  .turnierkennung {
    font-family: ui-monospace, monospace;
    font-size: 1.5rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    max-width: 16ch;
  }
  .gefunden { margin: 6px 0 16px; padding: 14px; border: 1px solid var(--linie); border-radius: var(--radius); background: var(--grund); }
  .gefunden strong { display: inline-block; font-size: 1.15rem; margin-bottom: 4px; }
  .kennung { font-family: ui-monospace, monospace; letter-spacing: 0.05em; }
  .link { margin-top: 10px; }
  .link summary { font-size: 0.95rem; color: var(--blau); }
  .link input { margin-top: 6px; }
</style>
