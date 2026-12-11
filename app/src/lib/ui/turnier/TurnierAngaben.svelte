<script lang="ts">
  import { ART } from '@shared/protokoll';
  import { T } from '../../texte';
  import { ALLE_ANGABEN, type Angabe } from '../../engine/modell';
  import type { TurnierZustand } from '../../engine/zustand';
  import Hilfe from '../Hilfe.svelte';

  /** Angaben im Turnier (welche Felder neben Name und Verein), Ort und Anzahl Tische – erster Punkt unter „Konkurrenzen“ */
  let { z, eintragen, eingebettet = false }: { z: TurnierZustand; eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown>; eingebettet?: boolean } = $props();

  const angabenText: Record<Angabe, string> = { ttr: T.tspieler.ttr, klasse: T.tspieler.klasse, geschlecht: T.tspieler.geschlecht, jahrgang: T.tspieler.jahrgang };
  // svelte-ignore state_referenced_locally
  let ort = $state(z.ort);
  // svelte-ignore state_referenced_locally
  let tische = $state(z.tische ? String(z.tische) : '');
  // svelte-ignore state_referenced_locally
  let angaben = $state<Angabe[]>([...z.angaben]);
  let gespeichert = $state(false);
  async function datenSpeichern(e: SubmitEvent) {
    e.preventDefault();
    const t = parseInt(tische, 10);
    await eintragen(ART.turnierDaten, { ort: ort.trim(), tische: Number.isFinite(t) && t > 0 ? t : null, angaben: [...angaben] });
    gespeichert = true;
    setTimeout(() => (gespeichert = false), 2000);
  }
</script>

<details class="abschnitt" class:karte={!eingebettet} data-testid="abschnitt-angaben">
  <summary>
    <span class="kopftext">
      <h2 class="titel">{T.tspieler.angabenTitel}</h2>
      <span class="leise">Name, Verein{#each z.angaben as a (a)}, {angabenText[a]}{/each} · <span data-testid="angaben-tische">{z.tische ? T.tspieler.tischeKurz(z.tische) : T.tspieler.tischeOffen}</span></span>
    </span>
  </summary>
  <form onsubmit={datenSpeichern}>
    <p class="leise">{T.tspieler.angabenText}<Hilfe text={T.tspieler.angabenOrt} /></p>
    <div class="angaben">
      {#each ALLE_ANGABEN as a (a)}
        <label class="haken"><input type="checkbox" value={a} bind:group={angaben} /> {angabenText[a]}</label>
      {/each}
    </div>
    <div class="raster feldraster">
      <div><label for="ort">{T.tspieler.ort}</label><input id="ort" bind:value={ort} /></div>
      <div><label for="tische">{T.tspieler.tische}</label><input id="tische" bind:value={tische} inputmode="numeric" maxlength="3" /></div>
    </div>
    <div class="reihe" style="margin-top:12px">
      <button class="ok" type="submit">{T.app.speichern}</button>
      {#if gespeichert}<span class="leise">{T.app.gespeichert}</span>{/if}
    </div>
  </form>
</details>

<style>
  .abschnitt { margin-bottom: 8px; }
  .abschnitt > summary { display: flex; align-items: center; gap: 10px; flex-wrap: nowrap; min-height: 44px; cursor: pointer; padding-top: 8px; }
  /* Pfeil bleibt in der Zeile; Überschrift und Zusatztext brechen innerhalb des eigenen Blocks um.
     Vorher lief der Zusatztext auf schmalen Handys (WebKit ab 390 px) waagerecht über. */
  .kopftext { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; flex: 1 1 auto; min-width: 0; }
  .kopftext .titel { font-size: 1.2rem; margin: 0; overflow-wrap: anywhere; }
  .kopftext .leise { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; }
  .angaben { display: flex; flex-wrap: wrap; gap: 4px 18px; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .raster { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; }
  @media (max-width: 420px) { .raster { grid-template-columns: 1fr; } }
</style>
