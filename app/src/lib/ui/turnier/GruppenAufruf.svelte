<script lang="ts">
  import { ART } from '@shared/protokoll';
  import { gruppeBelegung, type TurnierZustand } from '../../engine/zustand';
  import { gruppeTitel, type KonkurrenzZustand } from '../../engine/modell';
  import { linkZu } from '../../router.svelte';
  import { T } from '../../texte';
  import Hilfe from '../Hilfe.svelte';

  let {
    z,
    turnierId,
    frei,
    senden,
  }: {
    z: TurnierZustand;
    turnierId: string;
    frei: number[];
    senden: (art: string, daten: Record<string, unknown>) => Promise<boolean>;
  } = $props();

  let offen = $state(false);
  let fehler = $state('');
  let beschaeftigt = $state('');

  const gruppen = $derived.by(() => {
    const aus: { k: KonkurrenzZustand; nr: number; offen: number; fehlt: number; belegt: boolean }[] = [];
    for (const kid of z.konkurrenzReihe) {
      const k = z.konkurrenzen[kid]!;
      for (const g of k.gruppen) {
        const spiele = k.reihenfolge.map((id) => k.spiele[id]!).filter((s) => s.phase === 'gruppen' && s.gruppe === g.nr && s.status !== 'entfallen' && !s.ausVorrunde);
        const belegt = !!gruppeBelegung(z, k.id, g.nr);
        const offen = spiele.filter((s) => s.status === 'offen' && !s.eintrag).length;
        const fehlt = spiele.filter((s) => !!s.ende && !s.eintrag).length;
        if (belegt || offen || fehlt) aus.push({ k, nr: g.nr, offen, fehlt, belegt });
      }
    }
    return aus;
  });

  function tische(kid: string, nr: number): number[] {
    return gruppeBelegung(z, kid, nr)?.tische ?? [];
  }

  async function zuweisen(kid: string, nr: number, anzahl: 1 | 2) {
    if (beschaeftigt || frei.length < anzahl) return;
    beschaeftigt = `${kid}/${nr}/${anzahl}`;
    fehler = '';
    const ok = await senden(ART.gruppeTisch, { konkurrenz: kid, gruppe: nr, tische: frei.slice(0, anzahl) });
    if (!ok) fehler = T.gruppenAufruf.fehler;
    beschaeftigt = '';
  }

  async function zurueck(kid: string, nr: number) {
    if (beschaeftigt) return;
    beschaeftigt = `${kid}/${nr}`;
    fehler = '';
    const ok = await senden(ART.gruppeZettelZurueck, { konkurrenz: kid, gruppe: nr });
    if (!ok) fehler = T.gruppenAufruf.fehler;
    beschaeftigt = '';
  }
</script>

{#if gruppen.length}
  <details class="gruppen-aufruf" open={offen} ontoggle={(e) => (offen = e.currentTarget.open)} data-testid="gruppen-aufruf">
    <summary>{T.gruppenAufruf.titel}<span class="leise">{T.gruppenAufruf.zahl(gruppen.length)}</span></summary>
    <div class="gruppen-hilfe"><span>{T.gruppenAufruf.text}</span><Hilfe text={T.gruppenAufruf.hilfe} /></div>
    {#if fehler}<p class="meldung fehler" role="alert">{fehler}</p>{/if}
    <ul>
      {#each gruppen as g (`${g.k.id}/${g.nr}`)}
        {@const belegung = gruppeBelegung(z, g.k.id, g.nr)}
        <li data-testid={`gruppen-aufruf-${g.k.id}-${g.nr}`}>
          <div class="gruppen-name">
            <strong>{g.k.einst.name} · {gruppeTitel(g.k, g.nr)}</strong>
            <span class="leise">{belegung ? T.gruppenAufruf.anTischen(belegung.tische) : T.gruppenAufruf.offeneSpiele(g.offen, g.fehlt)}</span>
          </div>
          <div class="gruppen-knoepfe">
            {#if belegung}
              <a class="knopf zweit" href={linkZu(`druck/${turnierId}/gruppen/${encodeURIComponent(`${g.k.id}~${g.nr}`)}`)} data-testid={`gruppen-zettel-${g.k.id}-${g.nr}`}>{T.gruppenAufruf.drucken}</a>
              <button class="zweit warn" disabled={!!beschaeftigt} onclick={() => zurueck(g.k.id, g.nr)} data-testid={`gruppen-zurueck-${g.k.id}-${g.nr}`}>{T.gruppenAufruf.zurueck}</button>
            {:else}
              <button class="zweit" disabled={!!beschaeftigt || !frei.length} onclick={() => zuweisen(g.k.id, g.nr, 1)} data-testid={`gruppe-ein-tisch-${g.k.id}-${g.nr}`}>{T.gruppenAufruf.einTisch}</button>
              <button disabled={!!beschaeftigt || frei.length < 2} onclick={() => zuweisen(g.k.id, g.nr, 2)} data-testid={`gruppe-zwei-tische-${g.k.id}-${g.nr}`}>{T.gruppenAufruf.zweiTische}</button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    {#if !frei.length}<p class="leise">{T.gruppenAufruf.keinTisch}</p>{:else}<p class="leise">{T.gruppenAufruf.freieTische(frei)}</p>{/if}
  </details>
{/if}

<style>
  .gruppen-aufruf { margin: .6rem 0; border: 1px solid var(--linie); border-radius: .6rem; background: var(--flaeche); }
  summary { min-height: 44px; display: flex; align-items: center; gap: .6rem; padding: .55rem .75rem; cursor: pointer; font-weight: 700; }
  .gruppen-hilfe { display: flex; align-items: flex-start; justify-content: space-between; gap: .5rem; padding: 0 .75rem .55rem; }
  ul { list-style: none; padding: 0 .75rem; margin: 0; display: grid; gap: .45rem; }
  li { display: flex; align-items: center; justify-content: space-between; gap: .6rem; border-top: 1px solid var(--linie); padding: .55rem 0; }
  .gruppen-name { display: grid; gap: .15rem; min-width: 0; overflow-wrap: anywhere; }
  .gruppen-knoepfe { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .4rem; flex: none; }
  .gruppen-knoepfe :global(button), .gruppen-knoepfe :global(a) { min-height: 44px; margin: 0; }
  p.leise { margin: .55rem .75rem; }
  .meldung { margin: .4rem .75rem; }
  @media (max-width: 600px) {
    li { align-items: stretch; flex-direction: column; }
    .gruppen-knoepfe { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .gruppen-knoepfe :global(button), .gruppen-knoepfe :global(a) { width: 100%; }
  }
</style>
