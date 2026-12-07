<script lang="ts">
  /**
   * Auswertung des Fragebogens (nur Administrator): Zählung je Frage als Balken, Freitexte, Filter nach einer
   * Antwort, CSV-Export, Kontaktwünsche verwalten. Die Antworten kommen anonym vom Server; gerechnet wird hier.
   */
  import { onMount } from 'svelte';
  import {
    UMFRAGE,
    alleFragen,
    auszaehlen,
    filtern,
    tabelle,
    type UmfrageAntwort,
    type UmfrageKontakt,
  } from '@shared/umfrage';
  import { T } from '../texte';
  import { gehe, linkZu } from '../router.svelte';
  import { api } from '../dienste';
  import { anmeldungAbgelaufen, app, fehlerText } from '../app.svelte';
  import { csv } from '../export';
  import Hilfe from './Hilfe.svelte';

  let antworten = $state<UmfrageAntwort[]>([]);
  let loeschenAm = $state('');
  let kontaktMoeglich = $state(true);
  let kontakte = $state<UmfrageKontakt[]>([]);
  let unbestaetigt = $state(0);
  let geladen = $state(false);
  let meldung = $state<{ ok: boolean; text: string } | null>(null);
  let filterFrage = $state('');
  let filterOption = $state('');

  const istAdmin = $derived(app.sitzung?.konto.rolle === 'admin');
  const auswahlFragen = alleFragen().filter((x) => x.frage.typ !== 'text');
  const filterDef = $derived(auswahlFragen.find((x) => x.frage.id === filterFrage)?.frage ?? null);
  const filter = $derived(filterFrage && filterOption ? { frage: filterFrage, option: filterOption } : null);
  const gefiltert = $derived(filtern(antworten, filter));
  const zaehlung = $derived(auszaehlen(gefiltert));
  const tage = $derived([...new Set(antworten.map((a) => a.tag))].sort());
  const kern = $derived(antworten.filter((a) => a.teil === 'kern').length);
  const fragebogenLink = $derived(new URL(linkZu('umfrage'), location.href.split('#')[0]).href);

  function datum(tag: string): string {
    const [j, m, t] = tag.split('-');
    return `${t}.${m}.${j}`;
  }

  async function laden() {
    const s = app.sitzung;
    if (!s || s.konto.rolle !== 'admin') return;
    try {
      const a = await api.umfrageAuswertung(s.token);
      antworten = a.antworten.filter((x) => x.fassung === UMFRAGE.fassung);
      loeschenAm = a.loeschenAm;
      kontaktMoeglich = a.kontakt;
      const k = await api.umfrageKontakte(s.token);
      kontakte = k.kontakte;
      unbestaetigt = k.unbestaetigt;
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) meldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    } finally {
      geladen = true;
    }
  }
  onMount(() => {
    if (!app.sitzung) gehe('anmelden');
    else void laden();
  });

  async function kopieren(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      meldung = { ok: true, text: T.auswertung.kopiert };
    } catch {
      meldung = { ok: false, text: text };
    }
  }

  function csvLaden() {
    const blob = new Blob([csv(tabelle(gefiltert))], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `fragebogen-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function aendern(k: UmfrageKontakt, a: { eingeladen?: boolean; test?: false; info?: false; loeschen?: true }) {
    const s = app.sitzung;
    if (!s) return;
    if (a.loeschen && !confirm(T.auswertung.loeschenFrage(k.email))) return;
    try {
      await api.umfrageKontaktAendern(s.token, { id: k.id, ...a });
      await laden();
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) meldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    }
  }

  const rolle = alleFragen().find((x) => x.frage.id === 'rolle')?.frage;
  /** Gefilterte Antworten, neueste Tage zuerst (innerhalb eines Tages bleibt die zufällige Reihenfolge) */
  const einzeln = $derived([...gefiltert].sort((x, y) => y.tag.localeCompare(x.tag)));

  function rolleText(a: UmfrageAntwort): string {
    const id = a.wahl['rolle']?.[0];
    return rolle?.optionen?.find((o) => o.id === id)?.text ?? T.auswertung.keineAngabe;
  }
  function anzahlFragen(a: UmfrageAntwort): number {
    return Object.keys(a.wahl).length + Object.keys(a.texte).filter((k) => !k.includes('.')).length;
  }
  function freitext(a: UmfrageAntwort): string {
    const t = Object.values(a.texte).join(' · ');
    return t.length > 200 ? `${t.slice(0, 200)} …` : t;
  }

  async function antwortLoeschen(a: { id: string } | { alle: true }) {
    const s = app.sitzung;
    if (!s) return;
    if (!confirm('alle' in a ? T.auswertung.alleLoeschenFrage(antworten.length) : T.auswertung.antwortLoeschenFrage)) return;
    try {
      const r = await api.umfrageAntwortLoeschen(s.token, a);
      meldung = { ok: true, text: T.auswertung.geloescht(r.geloescht) };
      await laden();
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) meldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    }
  }

  function monat(tag: string): string {
    const [j, m] = tag.split('-');
    return `${m}/${j}`;
  }

  function prozent(x: number): string {
    return `${Math.round(x * 100)} %`;
  }
</script>

<h1>{T.auswertung.titel}</h1>
{#if !istAdmin}
  <div class="meldung info">{T.auswertung.nurAdmin}</div>
{:else}
  {#if meldung}<div class="meldung" class:ok={meldung.ok} class:fehler={!meldung.ok} role="status">{meldung.text}</div>{/if}

  <section class="karte kopf" data-testid="auswertung-kopf">
    {#if !geladen}
      <p class="leise">{T.app.laden}</p>
    {:else if antworten.length === 0}
      <p data-testid="auswertung-keine">{T.auswertung.keine}</p>
    {:else}
      <p class="gross" data-testid="auswertung-anzahl">{T.auswertung.anzahl(antworten.length)}</p>
      <p class="leise">{T.auswertung.teile(kern, antworten.length - kern)} · {T.auswertung.zeitraum(datum(tage[0]!), datum(tage[tage.length - 1]!))}</p>
    {/if}
    {#if loeschenAm}<p class="leise">{T.auswertung.loeschen(datum(loeschenAm))}</p>{/if}
    {#if geladen && !kontaktMoeglich}<div class="meldung warn">{T.auswertung.keinMail}</div>{/if}
    <label for="aw-link">{T.auswertung.link}</label>
    <div class="reihe-link">
      <input id="aw-link" readonly value={fragebogenLink} onfocus={(e) => (e.currentTarget as HTMLInputElement).select()} />
      <button class="zweit neutral" onclick={() => kopieren(fragebogenLink)}>{T.auswertung.linkKopieren}</button>
    </div>
  </section>

  {#if antworten.length > 0}
    <section class="karte" data-testid="auswertung-filter">
      <div class="label-zeile"><span class="label">{T.auswertung.filter}</span><Hilfe text={T.auswertung.filterHilfe} /></div>
      <div class="filter">
        <select bind:value={filterFrage} onchange={() => (filterOption = '')} aria-label={T.auswertung.filterFrage} data-testid="auswertung-filter-frage">
          <option value="">{T.auswertung.filterAlle}</option>
          {#each auswahlFragen as x (x.frage.id)}<option value={x.frage.id}>{x.frage.text}</option>{/each}
        </select>
        {#if filterDef}
          <select bind:value={filterOption} aria-label={T.auswertung.filterOption} data-testid="auswertung-filter-option">
            <option value="">–</option>
            {#each filterDef.optionen ?? [] as o (o.id)}<option value={o.id}>{o.text}</option>{/each}
          </select>
        {/if}
      </div>
      {#if filter}<p class="leise" data-testid="auswertung-gefiltert">{T.auswertung.gefiltert(gefiltert.length, antworten.length)}</p>{/if}
      <button class="zweit neutral" onclick={csvLaden} data-testid="auswertung-csv">{T.auswertung.csv}</button>
    </section>

    {#each UMFRAGE.abschnitte as ab (ab.id)}
      {@const fragen = zaehlung.filter((z) => z.abschnitt.id === ab.id && z.beantwortet > 0)}
      {#if fragen.length}
        <h2 class="abschnitt">{ab.titel}</h2>
        <div class="raster">
          {#each fragen as z (z.frage.id)}
            <section class="karte frage" data-testid={`auswertung-${z.frage.id}`}>
              <h3>{z.frage.text}</h3>
              <p class="leise klein">{T.auswertung.beantwortet(z.beantwortet)} <Hilfe text={T.auswertung.anteilHilfe} /></p>
              {#if z.frage.typ === 'text'}
                <ul class="texte">{#each z.texte as t, i (i)}<li>{t}</li>{/each}</ul>
              {:else}
                <ul class="balken">
                  {#each z.optionen as o (o.id)}
                    <li title={`${o.text}: ${o.anzahl} (${prozent(o.anteil)})`}>
                      <div class="zeile"><span class="text">{o.text}</span><span class="wert">{o.anzahl} · {prozent(o.anteil)}</span></div>
                      <div class="spur"><span style:width={`${o.anteil * 100}%`}></span></div>
                      {#if o.freitexte.length}
                        <details><summary>{T.auswertung.freitexte(o.freitexte.length)}</summary>
                          <ul class="texte">{#each o.freitexte as t, i (i)}<li>{t}</li>{/each}</ul>
                        </details>
                      {/if}
                    </li>
                  {/each}
                </ul>
              {/if}
            </section>
          {/each}
        </div>
      {/if}
    {/each}
  {/if}

  {#if antworten.length > 0}
    <section class="karte" data-testid="auswertung-einzeln">
      <details>
        <summary data-testid="auswertung-einzeln-auf">{T.auswertung.einzeln(antworten.length)}</summary>
        <p class="leise klein">{T.auswertung.einzelnHilfe}</p>
        <ul class="einzeln">
          {#each einzeln as a (a.id)}
            <li data-testid="auswertung-antwort">
              <div class="wer">
                <strong>{datum(a.tag)}</strong>
                <span class="marke">{a.teil === 'kern' ? T.auswertung.kernteil : T.auswertung.ausfuehrlich}</span>
                <span>{rolleText(a)}</span>
                <span class="leise klein">{T.auswertung.fragenBeantwortet(anzahlFragen(a))}</span>
              </div>
              {#if freitext(a)}<p class="leise klein frei">{freitext(a)}</p>{/if}
              {#if a.id}<div class="knoepfe"><button class="klein gefahr" onclick={() => antwortLoeschen({ id: a.id! })}>{T.auswertung.loeschenKnopf}</button></div>{/if}
            </li>
          {/each}
        </ul>
        <button class="gefahr" onclick={() => antwortLoeschen({ alle: true })} data-testid="auswertung-alle-loeschen">{T.auswertung.alleLoeschen(antworten.length)}</button>
      </details>
    </section>
  {/if}

  <section class="karte" data-testid="auswertung-kontakte">
    <div class="label-zeile"><h2>{T.auswertung.kontakte} <span class="leise">({kontakte.length})</span></h2><Hilfe text={T.auswertung.kontakteHilfe} /></div>
    {#if unbestaetigt}<p class="leise">{T.auswertung.unbestaetigt(unbestaetigt)}</p>{/if}
    {#if kontakte.length === 0}
      <p class="leise">{T.auswertung.keineKontakte}</p>
    {:else}
      {#if kontakte.some((k) => k.info)}
        <div class="mit-hilfe">
          <button class="zweit neutral" onclick={() => kopieren(kontakte.filter((k) => k.info).map((k) => k.email).join(', '))}>{T.auswertung.infoAdressen}</button>
          <Hilfe text={T.auswertung.infoAdressenHilfe} />
        </div>
      {/if}
      <ul class="kontakte">
        {#each kontakte as k (k.id)}
          <li data-testid="auswertung-kontakt">
            <div class="wer">
              <a href={`mailto:${encodeURIComponent(k.email)}`}>{k.email}</a>
              {#if k.name || k.verein}<span class="leise">{[k.name, k.verein].filter(Boolean).join(' · ')}</span>{/if}
              <span class="leise klein">{monat(k.tag)}</span>
            </div>
            <div class="chips">
              {#if k.test}<span class="marke">{T.auswertung.test}{k.eingeladen ? ` · ${T.auswertung.eingeladen}` : ''}</span>{/if}
              {#if k.info}<span class="marke">{T.auswertung.info}</span>{/if}
              {#if k.rueckfragen}<span class="marke">{T.auswertung.rueckfragen}</span>{/if}
            </div>
            <div class="knoepfe">
              {#if k.test && !k.eingeladen}<button class="klein zweit ok" onclick={() => aendern(k, { eingeladen: true })}>{T.auswertung.alsEingeladen}</button>{/if}
              {#if k.test}<button class="klein zweit neutral" onclick={() => aendern(k, { test: false })}>{T.auswertung.testErledigt}</button>{/if}
              {#if k.info}<button class="klein zweit neutral" onclick={() => aendern(k, { info: false })}>{T.auswertung.infoBeenden}</button>{/if}
              <span class="mit-hilfe eng"><button class="klein zweit neutral" onclick={() => kopieren(k.abmelden)}>{T.auswertung.abmeldelink}</button><Hilfe text={T.auswertung.abmeldelinkHilfe} /></span>
              <button class="klein gefahr" onclick={() => aendern(k, { loeschen: true })}>{T.auswertung.loeschenKnopf}</button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
  <p><a href={linkZu('verwaltung')}>{T.auswertung.zurVerwaltung}</a></p>
{/if}

<style>
  .gross { font-size: 1.4rem; font-weight: 700; margin: 0 0 4px; }
  .kopf p { margin: 0 0 6px; }
  .klein { font-size: 0.9rem; }
  .reihe-link { display: flex; gap: 8px; flex-wrap: wrap; }
  .reihe-link input { flex: 1 1 16rem; min-width: 0; }
  .label-zeile { display: flex; align-items: center; gap: 6px; }
  .label-zeile h2 { margin: 0; }
  .label { font-weight: 600; }
  .filter { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
  .filter select { flex: 1 1 16rem; min-width: 0; }
  h2.abschnitt { margin: 24px 0 12px; }
  .raster { display: grid; gap: var(--abstand); }
  @media (min-width: 1100px) { .raster { grid-template-columns: 1fr 1fr; } }
  .frage { margin: 0; }
  .frage h3 { font-size: 1.02rem; margin: 0 0 4px; }
  .balken, .texte, .kontakte { list-style: none; padding: 0; margin: 8px 0 0; }
  .balken li { margin: 0 0 10px; }
  .zeile { display: flex; justify-content: space-between; gap: 12px; font-size: 0.95rem; }
  .wert { white-space: nowrap; font-variant-numeric: tabular-nums; font-weight: 600; }
  .spur { height: 10px; background: var(--grund); border-radius: 4px; margin-top: 3px; overflow: hidden; }
  .spur span { display: block; height: 100%; background: var(--k-primaer); border-radius: 0 4px 4px 0; min-width: 0; }
  details summary { cursor: pointer; color: var(--blau); min-height: 44px; display: flex; align-items: center; font-size: 0.92rem; }
  .texte li { padding: 8px 10px; border-left: 3px solid var(--linie); margin: 0 0 6px; background: var(--grund); border-radius: 0 6px 6px 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .einzeln { list-style: none; padding: 0; margin: 8px 0 16px; }
  .einzeln li { padding: 12px 0; border-top: 1px solid var(--linie); display: grid; gap: 6px; }
  .frei { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .kontakte li { padding: 12px 0; border-top: 1px solid var(--linie); display: grid; gap: 6px; }
  .wer { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; overflow-wrap: anywhere; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .marke { font-size: 0.85rem; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--linie); background: var(--grund); }
  .knoepfe { display: flex; gap: 8px; flex-wrap: wrap; }
  .mit-hilfe { display: flex; gap: 8px; align-items: center; margin: 8px 0; }
  .mit-hilfe.eng { margin: 0; }
</style>
