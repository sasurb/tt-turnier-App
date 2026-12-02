<script lang="ts">
  /**
   * Spiel vorplanen (Tisch und/oder Uhrzeit) als Dialog – ab 0.21 im Leitstand, gleiche Bedeutung wie im Reiter
   * „Tische“ (Ereignis spiel.geplant, nur Leitung). Zeitplan und Automatik halten sich daran.
   */
  import { ART } from '@shared/protokoll';
  import { T } from '../../texte';
  import { name, rundeVon, type TischStand } from '../../engine/abfragen';
  import type { Spiel } from '../../engine/modell';
  import type { TurnierZustand } from '../../engine/zustand';

  let {
    z,
    spiel,
    tischListe,
    eintragen,
    schliessen,
  }: {
    z: TurnierZustand;
    spiel: Spiel;
    tischListe: TischStand[];
    eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown>;
    schliessen: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let tisch = $state(spiel.plan?.tisch ? String(spiel.plan.tisch) : '');
  // svelte-ignore state_referenced_locally
  let zeit = $state(spiel.plan?.zeit ?? '');
  let fehler = $state('');
  let dlg: HTMLDialogElement | undefined = $state();
  $effect(() => {
    if (dlg && !dlg.open) dlg.showModal();
  });
  const k = $derived(z.konkurrenzen[spiel.konkurrenz]!);

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    fehler = '';
    try {
      await eintragen(ART.spielGeplant, {
        konkurrenz: spiel.konkurrenz,
        spiel: spiel.id,
        tisch: tisch ? Number(tisch) : null,
        zeit: /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(zeit) ? zeit : null,
      });
      dlg?.close();
    } catch (x) {
      fehler = x instanceof Error ? x.message : String(x);
    }
  }
  async function aufheben() {
    try {
      await eintragen(ART.spielGeplant, { konkurrenz: spiel.konkurrenz, spiel: spiel.id, tisch: null, zeit: null });
      dlg?.close();
    } catch (x) {
      fehler = x instanceof Error ? x.message : String(x);
    }
  }
</script>

<dialog bind:this={dlg} onclose={schliessen} aria-labelledby="planen-titel" data-testid="ls-planen-dialog">
  <form onsubmit={speichern}>
    <h2 id="planen-titel">{T.tische.planenTitel}</h2>
    <p><strong>{name(z, spiel.a)} – {name(z, spiel.b)}</strong><br /><span class="leise">{k.einst.name} · {rundeVon(k, spiel)}</span></p>
    <p class="leise">{T.tische.planenText}</p>
    <div class="raster feldraster">
      <div>
        <label for="lp-tisch">{T.tische.planenTisch}</label>
        <select id="lp-tisch" bind:value={tisch}>
          <option value="">{T.tische.planenTischEgal}</option>
          {#each tischListe.filter((t) => !t.gesperrt && !t.entfaellt) as t (t.nr)}<option value={String(t.nr)}>{T.tische.tisch(t.nr)}</option>{/each}
        </select>
      </div>
      <div>
        <label for="lp-zeit">{T.tische.planenZeit}</label>
        <input id="lp-zeit" type="time" bind:value={zeit} />
      </div>
    </div>
    {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
    <div class="reihe knoepfe">
      <button class="ok" type="submit" data-testid="ls-planen-speichern">{T.tische.planenSpeichern}</button>
      {#if spiel.plan}<button type="button" class="zweit warn" onclick={aufheben}>{T.tische.planenAufheben}</button>{/if}
      <button type="button" class="zweit neutral" onclick={() => dlg?.close()}>{T.app.abbrechen}</button>
    </div>
  </form>
</dialog>

<style>
  dialog { width: min(30rem, calc(100vw - 24px)); max-height: 100dvh; border: 0; border-radius: var(--radius); padding: var(--abstand); background: var(--flaeche); color: var(--text); box-shadow: 0 10px 40px rgb(0 0 0 / 30%); }
  dialog::backdrop { background: rgb(0 0 0 / 45%); }
  h2 { margin-top: 0; }
  .raster { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; }
  .knoepfe { margin-top: 12px; }
  @media (max-width: 480px) {
    .raster { grid-template-columns: 1fr; }
  }
  @media (max-width: 600px) {
    dialog { margin: auto 0 0; width: 100vw; max-width: 100vw; border-radius: var(--radius) var(--radius) 0 0; padding-bottom: calc(var(--abstand) + env(safe-area-inset-bottom)); }
  }
</style>
