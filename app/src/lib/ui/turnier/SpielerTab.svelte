<script lang="ts">
  import { jahrgangUebernehmen } from '../../engine/anmeldung';
  import { gptLocalStorage } from '../../gptSpeicher';
  import { alsEineAktion } from '../../aktion';
  import { onMount } from 'svelte';
  import { ART, type PoolSpieler } from '@shared/protokoll';
  import { T } from '../../texte';
  import { linkZu } from '../../router.svelte';
  import { kurzId } from '../../engine/ids';
  import { spielerName, type Angabe, type SpielerDaten } from '../../engine/modell';
  import { begonnen, teilnehmerVon, type TurnierZustand } from '../../engine/zustand';
  import { meldbareEinzel, teilnahmen } from '../../engine/abfragen';
  import { ohneKonkurrenz } from '../../engine/auswahl';
  import { hobbyStufe } from '../../engine/stufen';
  import { imPool, pool, poolLaden, poolSpeichern } from '../../pool.svelte';
  import { klassenLaden, vereinsVorgaben } from '../../klassen.svelte';
  import { vorgabeFuer, type VereinsVorgabe } from '../../engine/vereinsvorgabe';
  import { anzeigeName, filtern, kategorienVon, kontext, vereinVon, zeilenVon, type Sortierung } from '../../spielerliste';
  import Hilfe from '../Hilfe.svelte';
  import SpielerFilter from '../SpielerFilter.svelte';
  import SpielerForm from './SpielerForm.svelte';

  /**
   * Karteireiter „Alle Teilnehmer“ (ab 0.21): Teilnehmer anlegen, aus dem Spielerpool übernehmen, bearbeiten und
   * entfernen. Die Liste steht je nach Breite in mehreren Spalten und lässt sich wie die Spielerliste im Leitstand
   * sortieren und filtern (Gruppe, Klasse, Verein, A–Z; Farbfilter, Suche).
   */
  let { z, turnierId, eintragen }: { z: TurnierZustand; turnierId: string; eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown> } = $props();

  /* ---------- Sortierung und Filter (je Gerät gemerkt) ---------- */
  const LISTE_SCHLUESSEL = 'tt-teilnehmerliste';
  function listeLesen(): { sort: Sortierung; nachVorname: boolean } {
    try {
      const x = JSON.parse(gptLocalStorage.getItem(LISTE_SCHLUESSEL) ?? 'null') as { sort?: string; nachVorname?: boolean } | null;
      return { sort: (['gruppe', 'klasse', 'verein', 'name'] as const).includes(x?.sort as Sortierung) ? (x!.sort as Sortierung) : 'verein', nachVorname: x?.nachVorname !== false };
    } catch {
      return { sort: 'verein', nachVorname: true };
    }
  }
  let liste = $state(listeLesen());
  function listeSetzen(neu: Partial<{ sort: Sortierung; nachVorname: boolean }>) {
    liste = { ...liste, ...neu };
    filter = null;
    try {
      gptLocalStorage.setItem(LISTE_SCHLUESSEL, JSON.stringify(liste));
    } catch {
      /* ohne Speicher nur bis zum Neuladen */
    }
  }
  let listeSuche = $state('');
  let filter = $state<string | null>(null);
  const lk = $derived(kontext(z, liste.sort, liste.nachVorname));
  const kategorien = $derived(kategorienVon(lk, z.spielerReihe));
  const aktiverFilter = $derived(filter && kategorien.some((k) => k.schluessel === filter) ? filter : null);
  const zeilen = $derived(zeilenVon(lk, filtern(lk, z.spielerReihe, listeSuche, aktiverFilter)));

  let modus = $state<'' | 'pool' | 'neu'>('');
  let bearbeite = $state<string | null>(null);
  let suche = $state('');
  let gewaehlt = $state<string[]>([]);
  /** Einzel-Konkurrenzen, in die neue bzw. übernommene Spieler gleich gemeldet werden */
  let meldenIn = $state<string[]>([]);
  let meldung = $state('');

  onMount(() => {
    void poolLaden();
    void klassenLaden();
  });

  const angabenText: Record<Angabe, string> = { ttr: T.tspieler.ttr, klasse: T.tspieler.klasse, geschlecht: T.tspieler.geschlecht, jahrgang: T.tspieler.jahrgang };
  /** Vereine aus Turnier und Pool als Vorschläge beim Anlegen */
  const vereine = $derived([...z.spielerReihe.map((id) => z.spieler[id]!.verein), ...pool.liste.map((p) => p.verein)]);
  /** Paare und Mannschaften entstehen erst in der Konkurrenz – hier nur Einzel, die noch nicht begonnen haben */
  const offeneKonkurrenzen = $derived(meldbareEinzel(z));
  const mitKonkurrenzen = $derived(z.konkurrenzReihe.length > 0);
  const imTurnier = $derived(new Set(z.spielerReihe.map((id) => z.spieler[id]!.pool).filter(Boolean)));
  const treffer = $derived(
    pool.liste.filter((p) => {
      const q = suche.trim().toLowerCase();
      return !q || `${p.vorname} ${p.nachname} ${p.verein}`.toLowerCase().includes(q);
    }),
  );

  /** Nur die gewählten Angaben ins (öffentliche) Turnier übernehmen */
  function fuersTurnier(d: Partial<SpielerDaten>): Record<string, unknown> {
    const r: Record<string, unknown> = { vorname: d.vorname ?? '', nachname: d.nachname ?? '', verein: d.verein ?? '' };
    for (const a of z.angaben) r[a] = d[a] ?? null;
    if (z.angaben.includes('ttr') && d.ttrGeschaetzt && typeof d.ttr === 'number') r.ttrGeschaetzt = true;
    if (d.pool) r.pool = d.pool;
    if (d.lizenz) r.lizenz = d.lizenz;
    return r;
  }

  /** Teilnehmer ohne Konkurrenz (z. B. nach dem Löschen einer Konkurrenz) gesammelt in ein Einzel melden */
  const ohne = $derived(ohneKonkurrenz(z));
  let ohneZiel = $state('');
  let ohneHinweis = $state('');
  async function ohneMelden() {
    const ziel = ohneZiel || offeneKonkurrenzen[0];
    if (!ziel) return;
    const liste = [...ohne];
    await alsEineAktion(async () => {
      for (const id of liste) await eintragen(ART.teilnehmerGemeldet, { konkurrenz: ziel, id });
    });
    ohneHinweis = T.ohneKonk.fertig(liste.length, z.konkurrenzen[ziel]?.einst.name ?? '');
  }

  async function melden(id: string) {
    for (const k of meldenIn) if (offeneKonkurrenzen.includes(k)) await eintragen(ART.teilnehmerGemeldet, { konkurrenz: k, id });
  }

  async function ausPoolUebernehmen() {
    let n = 0;
    await alsEineAktion(async () => {
      for (const pid of gewaehlt) {
        const p = pool.liste.find((x) => x.id === pid);
        if (!p || imTurnier.has(p.id)) continue;
        const id = kurzId();
        const v = vorgabeFuer(vereinsVorgaben(), p.verein);
        if (!vorgabeFuer(z.vereinsvorgaben ?? [], p.verein) && v && !(z.vereinsvorgaben ?? []).some(x => x.kurz === v.kurz)) await vereinInsTurnier(v);
        await eintragen(ART.spielerAngelegt, { id, ...fuersTurnier({ ...p, pool: p.id }) });
        await melden(id);
        n++;
      }
    });
    meldung = T.tspieler.anzahl(n) + ' ✓';
    gewaehlt = [];
    modus = '';
  }

  async function vereinInsTurnier(v?: VereinsVorgabe) {
    if (!v) return;
    const alt = vorgabeFuer(z.vereinsvorgaben ?? [], v.verein);
    if (alt?.kurz === v.kurz && alt.farbe === v.farbe) return;
    await eintragen(ART.turnierDaten, { vereinsvorgabe: v });
  }

  async function neuAnlegen(d: SpielerDaten, inPool: boolean, _weiterer: boolean, v?: VereinsVorgabe) {
    if (z.spielerReihe.some((id) => {
      const s = z.spieler[id]!;
      return s.vorname.toLowerCase() === d.vorname.toLowerCase() && s.nachname.toLowerCase() === d.nachname.toLowerCase() && s.verein.toLowerCase() === d.verein.toLowerCase();
    })) throw new Error(T.tspieler.doppelt);
    let poolId: string | null = null;
    if (inPool) {
      const vorhanden = imPool(pool.liste, d.vorname, d.nachname, d.verein);
      const [p] = await poolSpeichern([{ ...(vorhanden ?? {}), ...(d as PoolSpieler), id: vorhanden?.id ?? '' }]);
      poolId = p!.id;
    }
    const id = kurzId();
    await alsEineAktion(async () => {
      await vereinInsTurnier(v);
      await eintragen(ART.spielerAngelegt, { id, ...fuersTurnier({ ...d, pool: poolId }) });
      await melden(id);
    });
    meldung = `${spielerName(d)} ✓`;
  }

  /** Nur geänderte Felder senden: so überschreibt eine Bearbeitung nie Angaben, die das Gerät gar nicht kennt */
  async function aendern(id: string, d: SpielerDaten, v?: VereinsVorgabe) {
    const alt = z.spieler[id]!;
    const neu = fuersTurnier({ ...d, pool: alt.pool });
    const geaendert: Record<string, unknown> = Object.fromEntries(Object.entries(neu).filter(([f, v]) => (alt as unknown as Record<string, unknown>)[f] !== v && !(v === null && (alt as unknown as Record<string, unknown>)[f] === undefined)));
    const geschaetzt = !!neu.ttrGeschaetzt;
    if (geschaetzt !== !!alt.ttrGeschaetzt) geaendert.ttrGeschaetzt = geschaetzt;
    else delete geaendert.ttrGeschaetzt;
    await alsEineAktion(async () => {
      await vereinInsTurnier(v);
      if (Object.keys(geaendert).length) await eintragen(ART.spielerGeaendert, { id, ...geaendert });
    });
    bearbeite = null;
  }

  /** Spielt schon in einer begonnenen Konkurrenz (dann nur Rückzug, kein Entfernen – wie die Engine) */
  function spieltSchon(id: string): string | null {
    const k = Object.values(z.konkurrenzen).find((x) => begonnen(x) && teilnehmerVon(x, id));
    return k ? k.einst.name : null;
  }

  async function entfernen(id: string) {
    const laeuft = spieltSchon(id);
    if (laeuft) {
      alert(T.tspieler.entfernenLaeuft(laeuft));
      return;
    }
    if (confirm(T.tspieler.entfernenFrage)) await eintragen(ART.spielerEntfernt, { id });
  }

  // ab 08.12.2026: Jahrgang auch abfragen, wenn ein Startgeld nach Jahrgang ermäßigt ist (z. B. Jugend frei)
  const spielerAngaben = $derived(jahrgangUebernehmen(z) && !z.angaben.includes('jahrgang') ? [...z.angaben, 'jahrgang' as const] : z.angaben);
</script>

<section class="karte abschnitt" data-testid="abschnitt-spieler" aria-label={T.tspieler.titel}>
  <div class="reihe">
    <button class:zweit={modus !== 'pool'} onclick={() => (modus = modus === 'pool' ? '' : 'pool')} aria-expanded={modus === 'pool'}>{T.tspieler.ausPool}</button>
    <button class:zweit={modus !== 'neu'} onclick={() => (modus = modus === 'neu' ? '' : 'neu')} aria-expanded={modus === 'neu'}>+ {T.tspieler.neu}</button>
  </div>
  {#if meldung}<div class="meldung ok" role="status">{meldung}</div>{/if}
  {#if ohneHinweis}<div class="meldung ok" role="status">{ohneHinweis}</div>{/if}
  {#if ohne.length}
    <div class="meldung info ohne" data-testid="ohne-konkurrenz">
      <strong>{T.ohneKonk.titel(ohne.length)}</strong>
      <p>{T.ohneKonk.text}</p>
      <p>{ohne.map((id) => spielerName(z.spieler[id])).join(', ')}</p>
      {#if offeneKonkurrenzen.length}
        <div class="reihe">
          <label for="ohne-ziel">{T.ohneKonk.meldenIn}</label>
          <select id="ohne-ziel" bind:value={ohneZiel}>
            {#each offeneKonkurrenzen as kid (kid)}<option value={kid}>{z.konkurrenzen[kid]!.einst.name}</option>{/each}
          </select>
          <button class="ok" onclick={ohneMelden} data-testid="ohne-melden">{T.ohneKonk.melden}</button>
        </div>
      {:else}
        <p class="leise">{T.ohneKonk.keineEinzel}</p>
      {/if}
    </div>
  {/if}

  {#if modus && offeneKonkurrenzen.length}
    {#if modus === 'pool'}
      <details class="melden-dropdown" data-testid="pool-konkurrenz-auswahl">
        <summary>{T.tspieler.meldenIn} ({meldenIn.filter((id) => offeneKonkurrenzen.includes(id)).length} ausgewählt)</summary>
        <fieldset class="melden-in">
          <legend>Direkt in Konkurrenzen melden <Hilfe text={T.tspieler.meldenInHilfe} /></legend>
          {#each offeneKonkurrenzen as id (id)}
            <label class="haken"><input type="checkbox" value={id} bind:group={meldenIn} />{z.konkurrenzen[id]!.einst.name}</label>
          {/each}
        </fieldset>
      </details>
    {:else}
      <fieldset class="melden-in">
        <legend>{T.tspieler.meldenIn}<Hilfe text={T.tspieler.meldenInHilfe} /></legend>
        {#each offeneKonkurrenzen as id (id)}
          <label class="haken"><input type="checkbox" value={id} bind:group={meldenIn} />{z.konkurrenzen[id]!.einst.name}</label>
        {/each}
      </fieldset>
    {/if}
  {/if}

  {#if modus === 'pool'}
    <div class="pool">
      <input type="search" bind:value={suche} placeholder={T.tspieler.suchen} aria-label={T.tspieler.suchen} />
      {#if pool.fehler}<p class="leise">{T.pool.offline}</p>{/if}
      {#if pool.liste.length === 0}
        <p class="leise">{T.tspieler.poolLeer} <a href={linkZu(`t/${turnierId}/pool`)}>{T.tspieler.zumPool}</a></p>
      {:else}
        <ul class="auswahl">
          {#each treffer as p (p.id)}
            {@const drin = imTurnier.has(p.id)}
            <li>
              <label class="haken" class:aus={drin}>
                <input type="checkbox" value={p.id} bind:group={gewaehlt} disabled={drin} />
                <span><strong>{p.vorname} {p.nachname}</strong> <span class="leise">{p.verein}{p.ttr ? ` · ${p.ttrGeschaetzt ? T.einstufung.kurz : ''}${p.ttr}` : ''}{drin ? ` · ${T.tspieler.schonDrin}` : ''}</span></span>
              </label>
            </li>
          {/each}
        </ul>
        <div class="reihe">
          <button class="ok" disabled={!gewaehlt.length} onclick={ausPoolUebernehmen}>{T.tspieler.uebernehmen} ({gewaehlt.length})</button>
          <a href={linkZu(`t/${turnierId}/pool`)} class="leise">{T.tspieler.zumPool}</a>
        </div>
      {/if}
    </div>
  {:else if modus === 'neu'}
    <SpielerForm turnierVorgaben={z.vereinsvorgaben ?? []} angaben={spielerAngaben} mitPool {vereine} andere={z.spielerReihe.map((x) => z.spieler[x]!).filter((x) => !x.begleitung)} knopf={T.tspieler.hinzufuegen} speichern={neuAnlegen} abbrechen={() => (modus = '')} />
  {/if}

  {#if bearbeite && z.spieler[bearbeite]}
    {@const id = bearbeite}
    <div class="bearbeiten" data-testid="spieler-bearbeiten">
      <h3>{T.tspieler.bearbeitenTitel(spielerName(z.spieler[id]))}</h3>
      <SpielerForm turnierVorgaben={z.vereinsvorgaben ?? []} angaben={spielerAngaben} {vereine} andere={z.spielerReihe.filter((x) => x !== id).map((x) => z.spieler[x]!).filter((x) => !x.begleitung)} start={z.spieler[id]!} knopf={T.tspieler.speichern} speichern={(d, _pool, _weiterer, v) => aendern(id, d, v)} abbrechen={() => (bearbeite = null)} />
    </div>
  {/if}

  {#if z.spielerReihe.length === 0}
    <p class="leise">{T.tspieler.leer}</p>
  {:else}
    <div class="filter-ort">
      <SpielerFilter
        id="teilnehmer"
        sort={liste.sort}
        nachVorname={liste.nachVorname}
        bind:suche={listeSuche}
        filter={aktiverFilter}
        {kategorien}
        chips
        sortSetzen={(w) => listeSetzen({ sort: w })}
        nameSetzen={(v) => listeSetzen({ nachVorname: v })}
        filterSetzen={(f) => (filter = f)}
      />
    </div>
    <table class="spieler" aria-label={T.tspieler.titel} data-testid="teilnehmer-liste">
      <thead><tr>
        <th scope="col">{T.tspieler.spalteName}</th>
        <th scope="col">{T.tspieler.spalteVerein}</th>
        {#if mitKonkurrenzen}<th scope="col">{T.konk.titel}</th>{/if}
        <th scope="col" class="aktionen-kopf">{T.tspieler.spalteAktionen}</th>
      </tr></thead>
      {#each zeilen as zeile (zeile.k.schluessel)}
        <tbody>
          <tr class="kopfzeile"><th scope="rowgroup" colspan={mitKonkurrenzen ? 4 : 3}>
            <span class="gruppenkopf"><i style="background:{zeile.k.farbe}" aria-hidden="true"></i>{zeile.k.titel} <span class="leise">({zeile.ids.length})</span></span>
          </th></tr>
          {#each zeile.ids as id (id)}
            {@const s = z.spieler[id]!}
            {@const verein = vereinVon(lk, id)}
            <tr class="eintrag" class:aktiv={bearbeite === id} style="--gruppe:{zeile.k.farbe}" data-testid="teilnehmer-eintrag">
              <th class="name" scope="row">{anzeigeName(s, liste.nachVorname)}</th>
              <td class="leise meta">
                {#if verein.name}<span class="verein" style:--vereinsfarbe={verein.farbe}>{verein.name}<small>{verein.kurz}</small></span>{/if}{#each z.angaben as a (a)}{#if s[a] != null && s[a] !== ''}{' · '}{a === 'geschlecht' ? T.tspieler.geschlechter[String(s[a])] : a === 'ttr' && s.ttrGeschaetzt ? T.einstufung.stufe(s.ttr!, hobbyStufe(s.ttr!)?.id ?? null) : s[a]}{/if}{/each}
              </td>
              {#if mitKonkurrenzen}
                {@const t = teilnahmen(z, id)}
                <td class="leise teilnahmen" class:keine={!s.begleitung && !t.length} data-testid="teilnahmen">
                  {s.begleitung ? T.tspieler.begleitungMarke : t.length ? T.tspieler.spieltIn(t.map((k) => z.konkurrenzen[k]!.einst.name).join(', ')) : T.tspieler.spieltNirgends}
                </td>
              {/if}
              <td class="aktionen-zelle">
                <div class="aktionen">
                  <button class="zweit klein" onclick={() => (bearbeite = id)} aria-label="{T.tspieler.bearbeiten}: {spielerName(s)}">{T.tspieler.bearbeiten}</button>
                  {#if !spieltSchon(id)}
                    <button class="gefahr klein" aria-label="{T.tspieler.entfernen}: {spielerName(s)}" onclick={() => entfernen(id)}>✕</button>
                  {/if}
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      {:else}
        <tbody><tr><td class="leise leer" colspan={mitKonkurrenzen ? 4 : 3}>{T.leitstand.keineSpieler}</td></tr></tbody>
      {/each}
    </table>
  {/if}
  <p class="leise">{T.tspieler.angabenTitel}: Name, Verein{#each z.angaben as a (a)}, {angabenText[a]}{/each}<Hilfe text={T.tspieler.angabenOrt} /></p>
</section>

<style>
  .verein small { margin-inline-start: .4em; border-bottom: 2px solid var(--vereinsfarbe); }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; margin: 6px 0; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .haken.aus { opacity: 0.55; }
  .melden-dropdown { margin-top: 12px; padding: 8px 12px; border: 1px solid var(--linie); border-radius: 10px; }
  .melden-dropdown summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; font-weight: 700; }
  .melden-dropdown summary:focus-visible { outline: 3px solid var(--fokus); outline-offset: 2px; }
  .pool { margin-top: 12px; }
  .melden-in { border: 0; padding: 0; margin: 12px 0 0; }
  .melden-in legend { font-weight: 700; display: flex; align-items: center; gap: 6px; padding: 0; }
  .melden-in .haken { min-height: 44px; margin: 0; }
  .auswahl { list-style: none; padding: 0; margin: 8px 0; max-height: 22rem; overflow-y: auto; border: 1px solid var(--linie); border-radius: 10px; }
  .auswahl li { padding: 2px 12px; border-bottom: 1px solid var(--linie); }
  .filter-ort { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--linie); }
  .bearbeiten { margin-top: 14px; padding: 12px; border: 2px solid var(--blau); border-radius: 12px; }
  .bearbeiten h3 { margin: 0 0 6px; font-size: 1.05rem; }
  /*
   * Ab 07.12.2026: Teilnehmer als Karten in mehreren Spalten, sobald der Platz reicht (je Spalte mind. 22rem) –
   * wie die Spielerliste im Leitstand und die Kassenliste. Gruppenköpfe bleiben bei ihrer ersten Karte.
   */
  .spieler { display: block; width: 100%; margin: 10px 0 12px; text-align: left; column-width: 22rem; column-gap: 14px; }
  .spieler tbody, .spieler .kopfzeile, .spieler .kopfzeile th { display: block; }
  .spieler thead { display: none; }
  .spieler .kopfzeile { break-after: avoid; break-inside: avoid; }
  .spieler .kopfzeile th { padding: 6px 0 4px; }
  .gruppenkopf { display: flex; align-items: center; gap: 8px; font-size: .85rem; }
  .gruppenkopf i { width: 12px; height: 12px; border-radius: 3px; flex: none; }
  .eintrag { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 8px; padding: 8px; margin-bottom: 7px; border: 1px solid var(--linie); border-left: 4px solid var(--gruppe); border-radius: 9px; break-inside: avoid; }
  .spieler .eintrag > * { padding: 0; border: 0; }
  .eintrag.aktiv { outline: 2px solid var(--blau); background: color-mix(in srgb, var(--blau) 7%, var(--flaeche)); }
  .eintrag .name { overflow-wrap: anywhere; font-weight: 700; }
  .eintrag .name, .meta, .teilnahmen { grid-column: 1; }
  .aktionen-zelle { grid-column: 2; grid-row: 1 / span 3; align-self: center; }
  .meta, .teilnahmen { font-size: .9rem; overflow-wrap: anywhere; }
  .teilnahmen.keine { color: var(--orange-text); font-weight: 600; }
  .aktionen-kopf { text-align: right; }
  .aktionen { display: flex; justify-content: flex-end; gap: 4px; }
  .leer { display: block; padding: 8px 0; }
  @media (max-width: 380px) {
    .aktionen-zelle { grid-column: 1 / -1; grid-row: auto; }
    .aktionen { justify-content: flex-start; }
  }
  .ohne { margin-top: 12px; }
  .ohne p { margin: 4px 0; }
  .ohne .reihe { align-items: center; }
  .ohne select { flex: 1 1 12rem; }
</style>
