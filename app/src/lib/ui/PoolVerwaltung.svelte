<script lang="ts">
  import { onMount } from 'svelte';
  import type { PoolSpieler } from '@shared/protokoll';
  import { T } from '../texte';
  import { app } from '../app.svelte';
  import { ALLE_ANGABEN, type SpielerDaten } from '../engine/modell';
  import { csvAusgeben, csvLesen, geraetInsKonto, geraetePool, imPool, pool, poolLaden, poolLoeschen, poolSpeichern } from '../pool.svelte';
  import SpielerForm from './turnier/SpielerForm.svelte';
  import { hobbyStufe } from '../engine/stufen';
  import { klassenLaden } from '../klassen.svelte';
  import { livePzSpielerLink } from '../engine/livepz';

  let { imTurnier = null }: {
    /** Im Turnier-Reiter „Spielerpool“: Pool-IDs, die im Turnier schon mitspielen (werden markiert) */
    imTurnier?: Set<string> | null;
  } = $props();

  let neu = $state(false);
  let bearbeite = $state<string | null>(null);
  let suche = $state('');
  let meldung = $state<{ ok: boolean; text: string } | null>(null);
  let geraetAnzahl = $state(0);

  onMount(async () => {
    void klassenLaden();
    await poolLaden();
    geraetAnzahl = pool.quelle === 'konto' ? geraetePool().length : 0;
  });

  const treffer = $derived(
    pool.liste.filter((p) => {
      const q = suche.trim().toLowerCase();
      return !q || `${p.vorname} ${p.nachname} ${p.verein} ${p.klasse ?? ''}`.toLowerCase().includes(q);
    }),
  );

  async function schritt(f: () => Promise<string>) {
    meldung = null;
    try {
      meldung = { ok: true, text: await f() };
    } catch (x) {
      meldung = { ok: false, text: x instanceof Error ? x.message : String(x) };
    }
  }

  async function anlegen(d: SpielerDaten, _inPool: boolean, weitererSpieler = false) {
    await poolSpeichern([{ id: '', ...d } as PoolSpieler]);
    if (!weitererSpieler) neu = false;
    meldung = { ok: true, text: T.pool.gespeichert };
  }
  async function aendern(p: PoolSpieler, d: SpielerDaten) {
    await poolSpeichern([{ ...p, ...d, ttrGeschaetzt: !!d.ttrGeschaetzt }]);
    bearbeite = null;
  }
  function loeschen(p: PoolSpieler) {
    if (confirm(T.pool.loeschenFrage)) void schritt(async () => (await poolLoeschen([p.id]), T.pool.gespeichert));
  }

  async function einlesen(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    (e.currentTarget as HTMLInputElement).value = '';
    if (!f) return;
    await schritt(async () => {
      const { spieler, uebersprungen } = csvLesen(await f.text());
      const neue = spieler.filter((s) => !imPool(pool.liste, s.vorname, s.nachname, s.verein));
      await poolSpeichern(neue);
      return T.pool.eingelesen(neue.length, uebersprungen) + (neue.length < spieler.length ? ' ' + T.pool.doppelte(spieler.length - neue.length) : '');
    });
  }

  function exportieren() {
    const blob = new Blob(['﻿' + csvAusgeben(pool.liste)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'spielerpool.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function uebernehmen() {
    await schritt(async () => {
      const n = await geraetInsKonto();
      geraetAnzahl = 0;
      return T.pool.uebernommen(n);
    });
  }
</script>

<p class="meldung info">{pool.quelle === 'konto' && app.sitzung ? T.pool.quelleKonto : T.pool.quelleGeraet}</p>
{#if pool.fehler}<p class="meldung fehler">{T.pool.offline}</p>{/if}
{#if meldung}<div class="meldung" class:ok={meldung.ok} class:fehler={!meldung.ok} role="status">{meldung.text}</div>{/if}
{#if geraetAnzahl}
  <button class="zweit ok" onclick={uebernehmen}>{T.pool.geraetUebernehmen(geraetAnzahl)}</button>
{/if}

<section class="karte">
  <div class="reihe pool-aktionen">
    <button class="ok" onclick={() => (neu = !neu)} aria-expanded={neu}>+ {T.pool.neu}</button>
    <label class="knopf zweit datei">
      {T.pool.importieren}
      <input type="file" accept=".csv,text/csv,text/plain" onchange={einlesen} />
    </label>
    {#if pool.liste.length}<button class="zweit" onclick={exportieren}>{T.pool.exportieren}</button>{/if}
  </div>
  <p class="leise">{T.pool.importText}</p>
  {#if neu}
    <SpielerForm mitSpielerNr angaben={[...ALLE_ANGABEN]} vereine={pool.liste.map((x) => x.verein)} andere={pool.liste} knopf={T.tspieler.hinzufuegen} speichern={anlegen} abbrechen={() => (neu = false)} />
  {/if}
</section>

<section class="karte" data-testid="pool-liste">
  <h2>{T.pool.titel} <span class="leise">({pool.liste.length})</span></h2>
  {#if pool.liste.length === 0}
    <p class="leise">{pool.laedt ? T.app.laden : T.pool.leer}</p>
  {:else}
    <input type="search" bind:value={suche} placeholder={T.tspieler.suchen} aria-label={T.tspieler.suchen} />
    <ul class="liste liste-pc">
      {#each treffer as p (p.id)}
        <li>
          {#if bearbeite === p.id}
            <SpielerForm mitSpielerNr angaben={[...ALLE_ANGABEN]} vereine={pool.liste.map((x) => x.verein)} andere={pool.liste.filter((x) => x !== p)} start={p} knopf={T.tspieler.speichern} speichern={(d) => aendern(p, d)} abbrechen={() => (bearbeite = null)} />
          {:else}
            <div class="zeile">
              <span class="wachsen">
                <span><strong>{p.vorname} {p.nachname}</strong>{#if imTurnier?.has(p.id)} <span class="marke">{T.pool.imTurnier}</span>{/if}</span>
                <span class="leise">
                  {p.verein}{p.ttr ? (p.ttrGeschaetzt ? ` · ${T.einstufung.stufe(p.ttr, hobbyStufe(p.ttr)?.id ?? null)}` : ` · TTR ${p.ttr}`) : ''}{p.klasse ? ` · ${p.klasse}` : ''}{p.geschlecht ? ` · ${T.tspieler.geschlechter[p.geschlecht]}` : ''}{p.jahrgang ? ` · ${p.jahrgang}` : ''}
                </span>
              </span>
              {#if p.ttlive && livePzSpielerLink(p.ttlive)}<a class="knopf zweit klein" href={livePzSpielerLink(p.ttlive)} target="_blank" rel="noopener" aria-label="{T.livepz.verlauf}: {p.vorname} {p.nachname}">{T.livepz.verlauf} ↗</a>{/if}
              <button class="zweit klein" onclick={() => (bearbeite = p.id)}>{T.tspieler.bearbeiten}</button>
              <button class="gefahr klein" aria-label="{T.pool.loeschen}: {p.vorname} {p.nachname}" onclick={() => loeschen(p)}>✕</button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .datei { position: relative; overflow: hidden; }
  .datei input { position: absolute; inset: 0; opacity: 0; cursor: pointer; min-height: 0; }
  .datei:focus-within { outline: 3px solid var(--fokus); outline-offset: 2px; }
  .zeile { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .zeile .wachsen { flex: 1 1 12rem; display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  @media (max-width: 600px) {
    .pool-aktionen { display: grid; grid-template-columns: minmax(0, 1fr); }
    .pool-aktionen > * { width: 100%; }
    .zeile .wachsen { flex-basis: 100%; }
    .zeile .marke { white-space: normal; }
  }
  ul.liste { margin-top: 12px; }
</style>
