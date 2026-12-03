<script lang="ts">
  import { onMount } from 'svelte';
  import { T } from '../texte';
  import { gehe, linkZu } from '../router.svelte';
  import { api } from '../dienste';
  import { abmelden, anmeldungAbgelaufen, app, fehlerText, setzeSitzung } from '../app.svelte';
  import PasswortFeld from './PasswortFeld.svelte';
  import { ApiFehler } from '../engine/api';
  import { meineSparten, spartenMoeglich, spartenName } from '../sparte.svelte';

  const sitzung = $derived(app.sitzung);

  let pwAlt = $state('');
  let pwNeu = $state('');
  let pwMeldung = $state<{ ok: boolean; text: string } | null>(null);
  let loeschPw = $state('');
  let loeschFehler = $state('');

  onMount(() => {
    if (!app.sitzung) gehe('anmelden');
  });

  async function passwortAendern(e: SubmitEvent) {
    e.preventDefault();
    if (!sitzung) return;
    try {
      await api.passwortAendern(sitzung.token, pwAlt, pwNeu);
      pwMeldung = { ok: true, text: T.konto.passwortGeaendert };
      pwAlt = pwNeu = '';
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) pwMeldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    }
  }

  async function loeschen(e: SubmitEvent) {
    e.preventDefault();
    if (!sitzung || !confirm(T.konto.loeschenFrage)) return;
    loeschFehler = '';
    try {
      try {
        await api.kontoLoeschen(sitzung.token, loeschPw);
      } catch (x) {
        // Einzige Spartenleitung: erst nach ausdrücklicher Bestätigung mit der Sparte löschen
        if (!(x instanceof ApiFehler && x.code === 'konflikt') || !confirm(T.konto.loeschenSparteFrage(x.message))) throw x;
        await api.kontoLoeschen(sitzung.token, loeschPw, true);
      }
      setzeSitzung(null);
      app.hinweis = T.konto.geloescht;
      gehe('');
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) loeschFehler = fehlerText(x, T.app.fehlerAllgemein);
    }
  }
</script>

{#if sitzung}
  <header class="verwaltungs-kopf" data-testid="konto-profil">
    <h1>{T.konto.titel}</h1>
    <p class="profil-name"><strong>{sitzung.konto.name}</strong><br /><span class="leise">{sitzung.konto.email}</span></p>
    <p>
      <span class="marke">{sitzung.konto.rolle === 'admin' ? T.konto.rolleAdmin : T.konto.rolleVeranstalter}</span>
    </p>
    {#if sitzung.konto.rolle === 'admin'}
      <a class="knopf zweit" href={linkZu('verwaltung')}>{T.konto.zurVerwaltung}</a>
    {/if}
  </header>
  <div class="verwaltungs-raster">

  {#if spartenMoeglich()}
    <section class="karte" data-testid="konto-sparten">
      <h2>{T.konto.sparten}</h2>
      {#if !meineSparten().length && !(sitzung.konto.ausschuesse ?? []).length}<p class="leise">{T.konto.keineSparte}</p>{/if}
      <ul class="liste">
        {#each meineSparten() as s (s.id)}
          <li><a href={linkZu(`sparte/${s.id}`)}>{spartenName(s)}</a> <span class="marke">{T.sparte.rolle[s.rolle]}</span></li>
        {/each}
        {#each sitzung.konto.ausschuesse ?? [] as a (a.id)}
          <li><a href={linkZu(`ausschuss/${a.id}`)}>{a.name}</a> <span class="leise">{T.ausschuss.titel} · {a.sparteName}</span></li>
        {/each}
      </ul>
    </section>
  {/if}

  <section class="karte">
    <a class="knopf zweit breit" href={linkZu('turniere')}>{T.konto.turniere}</a>
  </section>



  <section class="karte">
    <button class="zweit breit" onclick={abmelden}>{T.konto.abmelden}</button>
    <p class="leise unten">{T.konto.abmeldenHinweis}</p>
  </section>

  <details class="karte">
    <summary>{T.konto.passwortAendern}</summary>
    <form onsubmit={passwortAendern}>
      <label for="pa">{T.konto.passwortAlt}</label>
      <PasswortFeld id="pa" bind:wert={pwAlt} />
      <label for="pn">{T.konto.passwortNeu}</label>
      <PasswortFeld id="pn" bind:wert={pwNeu} neu min={8} />
      {#if pwMeldung}<div class="meldung" class:ok={pwMeldung.ok} class:fehler={!pwMeldung.ok}>{pwMeldung.text}</div>{/if}
      <button class="ok" type="submit" style="margin-top:12px">{T.app.speichern}</button>
    </form>
  </details>

  <section class="karte">
    <h2>{T.konto.rueckmeldung}</h2>
    <p class="leise">{T.konto.rueckmeldungText}</p>
    <a class="knopf zweit" href={linkZu('kontakt')}>{T.konto.rueckmeldung}</a>
  </section>

  {#if sitzung.konto.rolle !== 'admin'}
    <details class="karte gefahrzone">
      <summary>{T.konto.loeschen}</summary>
      <p class="leise">{T.konto.loeschenText}</p>
      <form onsubmit={loeschen}>
        <label for="lp">{T.konto.loeschenPasswort}</label>
        <PasswortFeld id="lp" bind:wert={loeschPw} />
        {#if loeschFehler}<div class="meldung fehler" role="alert">{loeschFehler}</div>{/if}
        <button type="submit" class="gefahr voll" style="margin-top:12px">{T.konto.loeschenKnopf}</button>
      </form>
    </details>
  {/if}
  </div>
{/if}

<style>
  .verwaltungs-kopf :is(a.knopf) { max-width: 100%; white-space: normal; }
  .verwaltungs-raster summary { flex-wrap: wrap; }
  .verwaltungs-raster summary > .leise { min-width: 0; overflow-wrap: anywhere; }
  .verwaltungs-raster :is(button, a.knopf) { max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
  .profil-name strong { font-size: clamp(1.2rem, 3vw, 1.65rem); }
  .unten { margin: 10px 0 0; }
  .gefahrzone summary { color: var(--rot); }
  .liste { list-style: none; padding: 0; margin: 0; }
  .liste li { padding: 8px 0; border-bottom: 1px solid var(--linie); min-height: 44px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .liste li a { flex: 1 1 12rem; min-width: 0; min-height: 44px; display: flex; align-items: center; }
</style>
