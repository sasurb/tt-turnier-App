<script lang="ts">
  import { ART } from '@shared/protokoll';
  import { T } from '../../texte';
  import { name } from '../../engine/abfragen';
  import { datumAnzeige, uhrzeitText } from '../../engine/modell';
  import { gelernteSatzMinuten, zeitplanGedrosselt, zeitplanSofort } from '../../engine/zeitplan';
  import type { TurnierZustand } from '../../engine/zustand';
  import Hilfe from '../Hilfe.svelte';

  /**
   * Zeitplan (voraussichtliches Ende, Belegung je Tisch, Beginn und Minuten je Satz). Ab 08.12.2026 als eigene
   * Komponente, damit Reiter „Tische“ und Leitstand denselben Zeitplan zeigen.
   */
  let {
    z,
    leitung = false,
    eintragen,
    zielTisch = null,
    offen = true,
  }: {
    z: TurnierZustand;
    leitung?: boolean;
    eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown>;
    /** Tisch, über dem gerade ein Spiel gezogen wird (Hervorhebung) */
    zielTisch?: number | null;
    offen?: boolean;
  } = $props();

  let jetzt = $state(Date.now());
  $effect(() => {
    const t = setInterval(() => (jetzt = Date.now()), 15_000);
    return () => clearInterval(t);
  });
  // Gedrosselt: bei großen Turnieren nicht bei jedem Eintrag neu rechnen (siehe zeitplanGedrosselt)
  // svelte-ignore state_referenced_locally
  let plan = $state.raw(zeitplanSofort(z, jetzt));
  $effect(() => {
    const zz = z;
    const jj = jetzt;
    zeitplanGedrosselt(zz, jj, (p) => (plan = p));
  });
  const gelernt = $derived(gelernteSatzMinuten(z));
  const offeneKonkurrenzen = $derived(z.konkurrenzReihe.filter((id) => plan.konkurrenzEnde.get(id) !== null));
  function termin(kid: string): string {
    const e = z.konkurrenzen[kid]!.einst;
    return [datumAnzeige(e.tag ?? z.datum), e.beginn ? T.meldung.karten.ab(e.beginn) : ''].filter(Boolean).join(', ');
  }
  const SATZ_MINUTEN = [2, 3, 4, 5, 6, 7, 8, 10];
  function planName(e: { spiel: string | null; konkurrenz: string; titel: string }): string {
    const k = z.konkurrenzen[e.konkurrenz]!;
    const s = e.spiel ? k.spiele[e.spiel] : undefined;
    if (!s) return `${k.einst.name} · ${e.titel} (${T.tische.spaeter})`;
    return `${s.a ? name(z, s.a) : '?'} – ${s.b ? name(z, s.b) : '?'}`;
  }
  async function setzen(d: Record<string, unknown>) {
    await eintragen(ART.turnierDaten, d);
  }
</script>

<details class="karte zeitplan" data-testid="zeitplan" open={offen} ontoggle={(e) => (offen = e.currentTarget.open)}>
  <summary>{T.tische.zeitplan}<Hilfe text={T.tische.zeitplanHilfe} /></summary>
  {#if plan.ende === null}
    <p class="leise">{T.tische.zeitplanLeer}</p>
  {:else}
    <p class="ende" data-testid="zeitplan-ende"><strong>{T.tische.ende(uhrzeitText(plan.ende))}</strong></p>
    {#if offeneKonkurrenzen.length > 1 || (offeneKonkurrenzen.length === 1 && z.enddatum && z.enddatum !== z.datum)}
      <ul class="enden">
        {#each offeneKonkurrenzen as kid (kid)}<li><span>{termin(kid)} · </span>{T.tische.endeKonkurrenz(z.konkurrenzen[kid]!.einst.name, uhrzeitText(plan.konkurrenzEnde.get(kid)!))}</li>{/each}
      </ul>
    {/if}
    <p class="leise klein">{T.tische.satzMinuten(plan.satzMinuten, plan.gelernt)}</p>
    {#if plan.nichtPlanbar}<p class="meldung info">{T.tische.nichtPlanbar(plan.nichtPlanbar)}</p>{/if}
    <ol class="bahnen">
      {#each plan.tische as b (b.nr)}
        <li class="bahn" data-tisch={b.nr} class:ziel={zielTisch === b.nr}>
          <strong>{T.tische.zeitplanTisch(b.nr)}</strong>
          <ul>
            {#each b.eintraege.slice(0, 6) as e (e.schluessel)}
              <li class:laeuft={e.laeuft} class:spaeter={!e.spiel}><span class="uhr">{uhrzeitText(e.start)}</span> <span class="wer">{planName(e)}</span></li>
            {/each}
            {#if b.eintraege.length > 6}<li class="leise">{T.tische.zeitplanMehr(b.eintraege.length - 6)}</li>{/if}
          </ul>
        </li>
      {/each}
    </ol>
  {/if}
  {#if leitung}
    <details class="anpassen">
      <summary>{T.tische.anpassen}</summary>
      <div class="raster">
        <div>
          <div class="label-zeile"><label for="zb">{T.tische.beginn}</label><Hilfe text={T.tische.beginnHilfe} /></div>
          <input id="zb" type="time" value={z.beginn ?? ''} onchange={(e) => setzen({ beginn: e.currentTarget.value || null })} />
        </div>
        <div>
          <label for="zs">{T.tische.satzMin}</label>
          <select id="zs" value={z.satzMinuten === null ? '' : String(z.satzMinuten)} onchange={(e) => setzen({ satzMinuten: e.currentTarget.value ? Number(e.currentTarget.value) : null })} data-testid="satz-minuten">
            <option value="">{T.tische.satzMinAuto(gelernt)}</option>
            {#each SATZ_MINUTEN as m (m)}<option value={String(m)}>{T.tische.satzMinWahl(m)}</option>{/each}
          </select>
        </div>
      </div>
    </details>
  {/if}
</details>

<style>
  .zeitplan summary { display: flex; align-items: center; font-size: 1.1rem; font-weight: 700; }
  .ende { font-size: 1.1rem; margin: 8px 0 4px; }
  .enden { margin: 0 0 6px; padding-left: 1.2rem; }
  .klein { font-size: 0.9rem; }
  .bahnen { list-style: none; padding: 0; margin: 10px 0 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); gap: 10px; }
  .bahn { border: 1px solid var(--linie); border-radius: 10px; padding: 8px 10px; min-width: 0; }
  .bahn ul { list-style: none; margin: 4px 0 0; padding: 0; }
  .bahn li { display: flex; gap: 8px; padding: 3px 0; border-top: 1px solid var(--linie); font-size: 0.92rem; }
  .bahn li:first-child { border-top: 0; }
  .bahn .uhr { font-variant-numeric: tabular-nums; font-weight: 700; flex: none; }
  .bahn .wer { overflow-wrap: anywhere; min-width: 0; }
  .bahn .laeuft .uhr { color: var(--gruen); }
  .bahn .spaeter { color: var(--leise); font-style: italic; }
  .bahn.ziel { outline: 3px solid var(--orange); outline-offset: 2px; }
  .anpassen { margin-top: 12px; }
  .anpassen summary { font-size: 0.95rem; color: var(--blau); }
  .raster { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; align-items: end; }
  @media (max-width: 480px) {
    .raster { grid-template-columns: 1fr; }
  }
</style>
