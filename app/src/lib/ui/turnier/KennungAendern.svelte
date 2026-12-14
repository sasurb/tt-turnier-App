<script lang="ts">
  import { ApiFehler } from '../../engine/api';
  import { fehlerText } from '../../app.svelte';
  import { pinAnzeige } from '../../code';
  import { T } from '../../texte';
  import Hilfe from '../Hilfe.svelte';
  import KennungFeld from '../KennungFeld.svelte';

  let { aendern }: { aendern: (alt: string, neu: string) => Promise<void> } = $props();
  let offen = $state(false);
  let alt = $state('');
  let neu = $state('');
  let sendet = $state(false);
  let fehler = $state('');
  let geaendert = $state('');

  async function absenden(e: SubmitEvent) {
    e.preventDefault();
    if (alt.length !== 6 || neu.length !== 6 || alt === neu || sendet) return;
    sendet = true;
    fehler = '';
    geaendert = '';
    const neueKennung = neu;
    try {
      await aendern(alt, neu);
      geaendert = neueKennung;
      alt = '';
      neu = '';
    } catch (x) {
      fehler = x instanceof ApiFehler && !x.istNetzwerk ? T.zugang.aendernFehler : fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }
</script>

<details class="karte kennung-aendern" open={offen} ontoggle={(e) => (offen = e.currentTarget.open)} data-testid="kennung-aendern">
  <summary>{T.zugang.aendern} <Hilfe text={T.zugang.aendernText} /></summary>
  <p class="leise">{T.zugang.aendernText}</p>
  <p class="meldung info">{T.zugang.keinGeburtsdatum}</p>
  {#if geaendert}
    <div class="meldung ok" role="status" data-testid="kennung-geaendert">
      {T.zugang.aendernErfolg}<br /><strong class="neue-kennung">{pinAnzeige(geaendert)}</strong>
    </div>
  {/if}
  {#if fehler}<div class="meldung fehler" role="alert" data-testid="kennung-aendern-fehler">{fehler}</div>{/if}
  <form onsubmit={absenden}>
    <div class="felder">
      <div><label for="kennung-alt">{T.zugang.aktuelleKennung}</label><KennungFeld id="kennung-alt" label={T.zugang.aktuelleKennung} bind:wert={alt} disabled={sendet} testid="kennung-alt" /></div>
      <div><label for="kennung-neu">{T.zugang.neueKennung}</label><KennungFeld id="kennung-neu" label={T.zugang.neueKennung} bind:wert={neu} disabled={sendet} testid="kennung-neu" sichtbar /></div>
    </div>
    <button type="submit" disabled={alt.length !== 6 || neu.length !== 6 || alt === neu || sendet} data-testid="kennung-aendern-senden">{T.zugang.aendernKnopf}</button>
  </form>
</details>

<style>
  .kennung-aendern { margin: 8px 0 14px; }
  summary { font-weight: 700; }
  summary :global(.hilfe) { display: inline-flex; margin-left: 6px; vertical-align: middle; }
  .felder { display: flex; flex-wrap: wrap; gap: 18px; margin-bottom: 14px; }
  .felder > div { min-width: 0; }
  label { display: block; margin-bottom: 6px; font-weight: 650; }
  .neue-kennung { display: inline-block; margin-top: 6px; font: 800 1.4rem/1.2 ui-monospace, monospace; letter-spacing: .12em; }
</style>
