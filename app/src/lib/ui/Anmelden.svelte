<script lang="ts">
  import { T } from '../texte';
  import { linkZu } from '../router.svelte';
  import { api } from '../dienste';
  import { angemeldet, app, fehlerText } from '../app.svelte';
  import PasswortFeld from './PasswortFeld.svelte';

  /** Ziel nach der Anmeldung (z. B. zurück zur Einladung) */
  let { zurueck = null }: { zurueck?: string | null } = $props();
  let email = $state('');
  let passwort = $state('');
  let fehler = $state('');
  let laeuft = $state(false);
  const mailAus = $derived(app.server.art === 'bereit' && app.server.info.mail === false);

  async function anmelden(e: SubmitEvent) {
    e.preventDefault();
    fehler = '';
    laeuft = true;
    try {
      angemeldet(await api.login(email.trim(), passwort), null, zurueck ?? '');
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laeuft = false;
    }
  }
</script>

<div class="konto-kopf"><h1>{T.anmelden.titel}</h1>
<p class="leise">{T.anmelden.einleitung}</p></div>
{#if app.server.art === 'keiner'}
  <div class="meldung info">{T.app.keinServer}</div>
{/if}
<div class="konto-layout">
<form class="karte konto-formular" onsubmit={anmelden}>
  <label for="e">{T.anmelden.email}</label>
  <input id="e" type="email" bind:value={email} autocomplete="username" inputmode="email" autocapitalize="off" required />
  <label for="p">{T.anmelden.passwort}</label>
  <PasswortFeld id="p" bind:wert={passwort} />
  {#if !mailAus}<p class="vergessen"><a href={linkZu('vergessen')}>{T.anmelden.vergessen}</a></p>{/if}
  {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
  <button type="submit" class="breit" disabled={laeuft}>{laeuft ? T.app.laden : T.anmelden.knopf}</button>
  <p class="leise unten">{T.anmelden.hinweisGeraet}</p>
</form>

<div class="konto-einstiege">
  <section class="karte">
    <h2>{T.anmelden.beitretenLink}</h2>
    <p class="leise">{T.anmelden.beitreten}</p>
    <a class="knopf zweit" href={linkZu('beitreten')}>{T.anmelden.beitretenLink}</a>
  </section>
  {#if mailAus}
    <p class="leise">{T.anmelden.mailAus}</p>
  {:else}
    <section class="karte">
      <h2>{T.anmelden.keinKonto}</h2>
      <a class="knopf zweit" href={linkZu('registrieren')}>{T.anmelden.kontoAnlegen}</a>
    </section>
  {/if}
</div>
</div>

<style>
  .konto-formular .breit { margin-top: 16px; }
  .vergessen { margin: 8px 0 0; text-align: right; }
  .vergessen a { display: inline-flex; min-height: 44px; align-items: center; }
  .unten { margin: 12px 0 0; }
</style>
