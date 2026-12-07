<script lang="ts">
  /**
   * Links aus Mails zum Fragebogen:
   *   #/umfrage/b/<schlüssel>   Kontaktwunsch bestätigen (Double-Opt-In), danach Widerruf möglich
   *   #/umfrage/ab/<kennung>    Kontaktwunsch widerrufen (löscht die Adresse)
   */
  import { T } from '../texte';
  import { linkZu } from '../router.svelte';
  import { api } from '../dienste';
  import { fehlerText } from '../app.svelte';

  let { art, wert }: { art: 'bestaetigen' | 'abmelden'; wert: string } = $props();

  /** Kennung aus der Bestätigung (nach dem Bestätigen) bzw. aus dem Link (#/umfrage/ab/…); die Seite wird je Link neu erzeugt ({#key}) */
  let bestaetigtKennung = $state<string | null>(null);
  const abmeldeKennung = $derived(art === 'abmelden' ? wert : bestaetigtKennung);
  let bestaetigt = $state(false);
  let fertig = $state(false);
  let fehler = $state('');
  let laeuft = $state(false);

  /** Erst per Knopfdruck bestätigen: Link-Scanner im Mailprogramm sollen nicht stellvertretend zustimmen */
  async function bestaetigen() {
    fehler = '';
    laeuft = true;
    try {
      const r = await api.umfrageBestaetigen(wert);
      bestaetigtKennung = r.abmelden;
      bestaetigt = true;
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laeuft = false;
    }
  }

  async function widerrufen() {
    if (!abmeldeKennung) return;
    fehler = '';
    laeuft = true;
    try {
      await api.umfrageAbmelden(abmeldeKennung);
      fertig = true;
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laeuft = false;
    }
  }
</script>

<div class="schmal">
  <h1>{art === 'bestaetigen' ? T.umfrage.bestaetigenTitel : T.umfrage.kontaktTitel}</h1>
  {#if fertig}
    <div class="meldung ok" role="status" data-testid="umfrage-widerrufen">{T.umfrage.widerrufenFertig}</div>
  {:else if art === 'bestaetigen' && !bestaetigt && !fehler}
    <section class="karte">
      <p>{T.umfrage.bestaetigenText}</p>
      <button class="breit ok" onclick={bestaetigen} disabled={laeuft} data-testid="umfrage-bestaetigen-knopf">{laeuft ? T.umfrage.pruefe : T.umfrage.bestaetigenKnopf}</button>
    </section>
  {:else}
    {#if bestaetigt}<div class="meldung ok" role="status" data-testid="umfrage-bestaetigt">{T.umfrage.bestaetigt}</div>{/if}
    {#if fehler}<div class="meldung fehler" role="alert" data-testid="umfrage-link-fehler">{fehler}</div>{/if}
    {#if abmeldeKennung}
      <section class="karte">
        <p>{bestaetigt ? T.umfrage.widerrufHinweis : T.umfrage.widerrufenFrage}</p>
        <button class="breit gefahr" onclick={widerrufen} disabled={laeuft} data-testid="umfrage-widerrufen-knopf">{T.umfrage.widerrufen}</button>
      </section>
    {:else if fehler}
      <p><a class="knopf zweit" href={linkZu('umfrage/kontakt')}>{T.umfrage.kontaktTitel}</a></p>
    {/if}
  {/if}
  <p><a href={linkZu('')}>{T.app.zurStart}</a></p>
</div>

<style>
  .schmal { max-width: 36rem; margin: 0 auto; }
</style>
