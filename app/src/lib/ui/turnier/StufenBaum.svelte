<script lang="ts">
  import { T } from '../../texte';
  import { stufenModell } from '../../engine/baumansicht';
  import { tabelle } from '../../engine/abfragen';
  import { gruppenName, type KonkurrenzZustand } from '../../engine/modell';
  import type { TurnierZustand } from '../../engine/zustand';
  import Hilfe from '../Hilfe.svelte';

  /**
   * Ab 0.36: Ablaufbaum für „Gruppen + Platzierungsgruppen“ – links die Vorrundengruppen, rechts die
   * Platzierungsgruppen mit Herkunft (A1, B2 …) und, sobald fertig, den Endplätzen. Vor dem Start der
   * Platzierungsrunde zeigt er den Plan; Namen erscheinen, sobald die Vorrundentabelle fertig ist.
   */
  let { z, k, druck = false }: { z: TurnierZustand; k: KonkurrenzZustand; druck?: boolean } = $props();
  const m = $derived(stufenModell(z, k, (nr) => tabelle(k, nr), gruppenName));
</script>

{#if m}
  <div class="sb" class:druck data-testid="stufenbaum">
    {#if !druck}<p class="leise kopfzeile">{m.vorlage ? T.baum.stufenPlan : T.baum.stufenStand}<Hilfe text={T.baum.stufenHilfe} /></p>{/if}
    <div class="spalten">
      <div class="spalte">
        <h3>{T.konk.vorrunde}</h3>
        {#each m.vorrunde as b (b.titel)}
          <div class="block">
            <h4>{b.titel}</h4>
            <ol>
              {#each b.zeilen as zl, i (i)}<li><span class="h">{zl.herkunft}</span><span class="n">{zl.text}</span></li>{/each}
            </ol>
          </div>
        {/each}
      </div>
      <div class="pfeil" aria-hidden="true">→</div>
      <div class="spalte">
        <h3>{T.konk.platzRunde}</h3>
        {#each m.platzierung as b (b.titel)}
          <div class="block ziel" data-testid="stufenbaum-block">
            <h4>{b.titel}</h4>
            <ol>
              {#each b.zeilen as zl, i (i)}
                <li>
                  <span class="pl">{zl.platz !== null ? `${zl.platz}.` : ''}</span>
                  <span class="h">{zl.herkunft}</span>
                  <span class="n">{zl.text}</span>
                </li>
              {/each}
            </ol>
          </div>
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .sb { min-width: 0; }
  .kopfzeile { display: flex; align-items: center; gap: 6px; margin: 4px 0 10px; }
  .spalten { display: grid; grid-template-columns: 1fr; gap: 10px; }
  .pfeil { display: none; }
  @media (min-width: 760px) {
    .spalten { grid-template-columns: 1fr auto 1fr; align-items: start; gap: 14px; }
    .pfeil { display: block; align-self: center; font-size: 1.8rem; color: var(--leise); }
  }
  .spalte { min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .spalte h3 { margin: 0; font-size: 0.95rem; color: var(--leise); }
  .block { border: 2px solid var(--leise); border-radius: 8px; padding: 6px 10px; background: var(--flaeche); }
  .block.ziel { border-color: var(--blau); }
  h4 { margin: 0 0 4px; font-size: 0.95rem; }
  ol { list-style: none; margin: 0; padding: 0; }
  li { display: flex; gap: 8px; align-items: baseline; padding: 3px 0; border-top: 1px solid var(--linie); min-height: 1.6rem; }
  li:first-child { border-top: none; }
  .pl { flex: 0 0 2.2rem; font-weight: 700; font-variant-numeric: tabular-nums; }
  .h { flex: 0 0 2.4rem; color: var(--leise); font-weight: 600; font-variant-numeric: tabular-nums; }
  .n { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  @media print {
    .druck { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .druck .spalten { grid-template-columns: 1fr auto 1fr; gap: 4mm; }
    .druck .pfeil { display: block; align-self: center; color: #000; }
    .druck .block { border-color: #000; background: #fff; color: #000; padding: 1mm 2mm; }
    .druck .spalte h3, .druck .h { color: #000; }
    .druck li { font-size: 8pt; min-height: 0; padding: 0.5mm 0; }
  }
</style>
