<script lang="ts">
  import { gptLocalStorage } from '../../gptSpeicher';
  import { gruppeVorlaeufig, vorlaeufigePlatzierungen, wertungVorlaeufig } from '../../engine/modell';
  import { alsEineAktion } from '../../aktion';
  import { ART } from '@shared/protokoll';
  import { T } from '../../texte';
  import { gruppenKlassen, name, platzierungen, sichtbar, tabelle, trostPlaetze } from '../../engine/abfragen';
  import { baumRunden } from '../../engine/ko';
  import { naechsteZweierpotenz } from '../../engine/auslosung';
  import { gruppeTitel, gruppenName, type Spiel } from '../../engine/modell';
  import { mischen, neuerZufallswert, zufallAus } from '../../engine/zufall';
  import type { TurnierZustand } from '../../engine/zustand';
  import Hilfe from '../Hilfe.svelte';
  import KoBaum from './KoBaum.svelte';
  import Turnierbaum from './Turnierbaum.svelte';
  import { baumVorlage, platzBaumModelle } from '../../engine/baumansicht';
  import StufenBaum from './StufenBaum.svelte';
  import RundenTabelle from './RundenTabelle.svelte';
  import { istRundenModus } from '../../engine/runden';
  import WertungInfo from './WertungInfo.svelte';

  let {
    z,
    leitung,
    eintragen,
    oeffnen,
  }: { z: TurnierZustand; leitung: boolean; eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown>; oeffnen: (s: Spiel) => void } = $props();

  const gestartete = $derived(z.konkurrenzReihe.filter((id) => z.konkurrenzen[id]!.gestartet.gruppen || z.konkurrenzen[id]!.gestartet.ko));
  let wahl = $state('');
  const kid = $derived(gestartete.includes(wahl) ? wahl : (gestartete[0] ?? ''));
  const k = $derived(kid ? z.konkurrenzen[kid] : undefined);
  /** Was Spieler und Zuschauer sehen; die Leitung sieht immer alles */
  const zeige = $derived(k ? (leitung ? { tabellen: true, ko: true } : sichtbar(z, k)) : { tabellen: true, ko: true });
  const klassen = $derived(k?.auslosungGruppen ? gruppenKlassen(z, k, k.auslosungGruppen.gruppen) : []);

  /* ---------- Ab 0.23: wahlweise Gruppentabellen, Turnierbaum oder beides, je Konkurrenz (ab 0.36 auch Platzierungsgruppen) ---------- */
  type BaumWahl = 'beides' | 'tabellen' | 'baum';
  const ANSICHT = 'tt-tabellen-ansicht';
  function ansichtLesen(): Record<string, BaumWahl> {
    try {
      const x = JSON.parse(gptLocalStorage.getItem(ANSICHT) ?? '{}') as unknown;
      return x && typeof x === 'object' ? (x as Record<string, BaumWahl>) : {};
    } catch {
      return {};
    }
  }
  let ansichten = $state<Record<string, BaumWahl>>(ansichtLesen());
  const mitBaumWahl = $derived(!!k && (k.einst.modus === 'gruppen_ko' || k.einst.modus === 'gruppen_platz'));
  /** Standard: Gruppen + K.-o. beides; Platzierungsgruppen nur Tabellen (Ablaufbaum zuschaltbar) */
  const ansicht = $derived<BaumWahl>(
    k && mitBaumWahl && ['beides', 'tabellen', 'baum'].includes(ansichten[k.id] ?? '')
      ? ansichten[k.id]!
      : k?.einst.modus === 'gruppen_platz' ? 'tabellen' : 'beides',
  );
  /** Ab 0.36: Zusatzbäume für die Spiele um die weiteren Plätze (Gruppen + K.-o.) */
  const platzBaeume = $derived(k && k.gestartet.ko && k.einst.modus === 'gruppen_ko' ? platzBaumModelle(z, k) : []);
  function ansichtSetzen(w: BaumWahl) {
    if (!k) return;
    ansichten = { ...ansichten, [k.id]: w };
    try {
      gptLocalStorage.setItem(ANSICHT, JSON.stringify(ansichten));
    } catch {
      /* ohne Speicher gilt die Wahl bis zum Neuladen */
    }
  }
  const zeigeTabellen = $derived(ansicht !== 'baum');
  const zeigeBaum = $derived(ansicht !== 'tabellen');
  /** Vorschau des K.-o.-Baums vor der Auslosung der Endrunde: Rundennamen, Spielzahl, Stand der Qualifizierten */
  const vorschau = $derived.by(() => {
    if (!k || k.einst.modus !== 'gruppen_ko' || k.gestartet.ko || !k.gruppen.length) return null;
    const q = k.gruppen.length * Math.max(1, k.einst.aufsteiger);
    if (q < 2) return null;
    const P = naechsteZweierpotenz(q);
    const plaetze = k.gruppen.flatMap((g) =>
      tabelle(k, g.nr)
        .zeilen.filter((x) => !x.zurueckgezogen)
        .slice(0, k.einst.aufsteiger)
        .map((x) => ({ text: T.tab.platzInGruppe(x.platz, gruppeTitel(k, g.nr)), id: x.id })),
    );
    return { P, freilose: P - q, plaetze };
  });

  async function los(nr: number, gruppen: string[][]) {
    if (!k || !confirm(T.tab.losFrage)) return;
    const zf = zufallAus(neuerZufallswert());
    await alsEineAktion(async () => {
      for (const g of gruppen) await eintragen(ART.gruppeLos, { konkurrenz: k.id, gruppe: nr, reihenfolge: mischen(g, zf) });
    });
  }
</script>

{#if !k}
  <p class="meldung info">{T.tab.keine}</p>
{:else}
  {#if gestartete.length > 1}
    <div class="wahl-konk" role="tablist" aria-label={T.konk.titel}>
      {#each gestartete as id (id)}
        <button role="tab" aria-selected={id === kid} class:aktiv={id === kid} onclick={() => (wahl = id)}>{z.konkurrenzen[id]!.einst.name}</button>
      {/each}
    </div>
  {/if}

  {@const vorlaeufig = vorlaeufigePlatzierungen(k)}
  <section class="karte">
    {#if mitBaumWahl}
      <div class="baum-wahl" role="group" aria-label={T.tab.ansicht} data-testid="tabellen-ansicht">
        <button class="seg" aria-pressed={ansicht === 'tabellen'} onclick={() => ansichtSetzen('tabellen')}>{T.tab.ansichtTabellen}</button>
        <button class="seg" aria-pressed={ansicht === 'baum'} onclick={() => ansichtSetzen('baum')} data-testid="ansicht-baum">{T.tab.ansichtBaum}</button>
        <button class="seg" aria-pressed={ansicht === 'beides'} onclick={() => ansichtSetzen('beides')}>{T.tab.ansichtBeides}</button>
        <Hilfe text={T.tab.ansichtHilfe} />
      </div>
    {/if}
    <h2>{k.einst.name}{#if istRundenModus(k.einst.modus) && wertungVorlaeufig(k)} <span class="marke">{T.druck.vorlaeufig}</span>{/if} <span class="marke">{T.konk.status[istRundenModus(k.einst.modus) && k.status === 'gruppen' ? 'runden' : k.status]}</span></h2>
    {#if !zeige.tabellen && k.gruppen.length && zeigeTabellen}
      <p class="meldung info" data-testid="verdeckt">{T.tab.verdeckt}</p>
    {/if}
    {#if istRundenModus(k.einst.modus) && zeige.tabellen}
      <RundenTabelle {z} {k} />
    {/if}
    <div class="gruppen-raster">
    {#each zeige.tabellen && zeigeTabellen && !istRundenModus(k.einst.modus) ? k.gruppen : [] as g (g.nr)}
      {@const t = tabelle(k, g.nr)}
      {@const ms = k.einst.art === 'mannschaft'}
      {@const platzGruppe = typeof g.platzAb === 'number'}
      {#if k.einst.modus === 'gruppen_platz' && (g.nr === 0 || (platzGruppe && typeof k.gruppen[g.nr - 1]?.platzAb !== 'number'))}
        <h3 class="stufe">{platzGruppe ? T.konk.platzRunde : T.konk.vorrunde}</h3>
      {/if}
      <div class="gruppe">
      {#if Object.values(k.spiele).some((s) => s.gruppe === g.nr && s.ausVorrunde)}<p class="leise" data-testid="vorrunde-uebernommen">{T.spiele.ausVorrundeHinweis}</p>{/if}
      <h3>{platzGruppe || k.gruppen.length > 1 ? gruppeTitel(k, g.nr) : T.konk.modi.jgj}{#if gruppeVorlaeufig(k, g.nr)} <span class="marke">{T.druck.vorlaeufig}</span>{/if}{#if klassen[g.nr]}<span class="marke klasse">{klassen[g.nr]}</span>{/if}<Hilfe text={ms ? T.mannschaft.systemHilfe : T.wertung.kurz[k.einst.wertung] + '. ' + T.wertung[k.einst.wertung]} /></h3>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Der horizontale Tabellenbereich muss per Tastatur scrollbar sein.) -->
      <div class="rollen" role="region" aria-label={gruppeTitel(k, g.nr)} tabindex="0">
        <table data-testid="tabelle-{gruppenName(g.nr)}">
          <thead>
            <tr>
              <th class="z">{T.tab.platz}</th>
              <th>{T.tab.spieler}</th>
              <th class="z">{ms ? T.mannschaft.tabelleKopf.begegnungen : T.tab.sp}</th>
              {#if ms}
                <th class="z">{T.mannschaft.tabelleKopf.punkte}</th>
                <th class="z">{T.mannschaft.tabelleKopf.spiele}</th>
              {:else}
                <th class="z">{T.tab.sn}</th>
              {/if}
              {#if k.einst.wertung === 'ittf' && !ms}<th class="z">{T.tab.punkte}</th>{/if}
              <th class="z">{T.tab.saetze}</th>
              {#if k.einst.eingabe === 'punkte'}<th class="z">{T.tab.baelle}</th>{/if}
            </tr>
          </thead>
          <tbody>
            {#each t.zeilen as r (r.id)}
              <tr class:raus={r.zurueckgezogen} class:weiter={k.einst.modus === 'gruppen_ko' && !r.zurueckgezogen && r.platz <= k.einst.aufsteiger}>
                <td class="z">{platzGruppe ? g.platzAb! + r.platz - 1 : r.platz}{r.losNoetig && t.fertig ? '*' : ''}</td>
                <td>
                  <span class="name">{name(z, r.id, k)}</span>
                  {#if z.spieler[r.id]?.verein}<span class="leise verein">{z.spieler[r.id]!.verein}</span>{:else if k.mannschaften[r.id]?.verein}<span class="leise verein">{k.mannschaften[r.id]!.verein}</span>{/if}
                  {#if r.zurueckgezogen}<span class="marke">{T.tab.zurueckgezogen}</span>{/if}
                </td>
                <td class="z">{r.spiele}</td>
                {#if ms}
                  <td class="z" data-testid="punkte">{r.punkte}:{r.minuspunkte ?? 0}</td>
                  <td class="z">{r.spieleG ?? 0}:{r.spieleV ?? 0}</td>
                {:else}
                  <td class="z">{r.siege}:{r.niederlagen}</td>
                {/if}
                {#if k.einst.wertung === 'ittf' && !ms}<td class="z">{r.punkte}</td>{/if}
                <td class="z">{r.saetzeG}:{r.saetzeV}</td>
                {#if k.einst.eingabe === 'punkte'}<td class="z">{r.baelleG}:{r.baelleV}</td>{/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if t.losGruppen.length && t.fertig}
        <div class="meldung info reihe">
          <span class="wachsen">* {T.tab.los}</span>
          {#if leitung}<button class="klein ok" onclick={() => los(g.nr, t.losGruppen)}>{T.tab.losZiehen}</button>{/if}
        </div>
      {/if}
      </div>
    {/each}
    </div>
    {#if k.gruppen.length && zeige.tabellen && zeigeTabellen && !istRundenModus(k.einst.modus) && k.einst.art !== 'mannschaft'}<WertungInfo aktiv={k.einst.wertung} />{/if}

    {#if k.einst.modus === 'gruppen_ko' && !k.gestartet.ko}
      <p class="meldung info">{T.tab.endrundeWartet}</p>
      {#if zeigeBaum && vorschau && zeige.ko}
        <h3>{T.konk.endrunde} <span class="marke">{T.tab.vorschau}</span></h3>
        <div data-testid="baum-vorschau" role="region" aria-label={T.tab.vorschauBaum}>
          <Turnierbaum {z} {k} vorlage={baumVorlage(vorschau.P, [], k.einst.setzung !== 'keine')} />
        </div>
        {#if zeige.tabellen && vorschau.plaetze.length}
          <h4 class="v-titel">{T.tab.qualifiziertStand}</h4>
          <ul class="v-plaetze" data-testid="baum-qualifiziert">
            {#each vorschau.plaetze as p (p.id)}<li><span class="leise">{p.text}</span> {name(z, p.id, k)}</li>{/each}
          </ul>
        {/if}
        {#if vorschau.freilose}<p class="leise">{T.tab.freiloseVorschau(vorschau.freilose)}</p>{/if}
      {/if}
    {/if}
    {#if k.einst.modus === 'gruppen_platz'}
      {@const gp = zeige.tabellen ? platzierungen(k) : []}
      {#if zeigeBaum && zeige.tabellen}
        <h3>{T.tab.ansichtBaum}</h3>
        <StufenBaum {z} {k} />
      {/if}
      {#if !k.gestartet.ko}
        <p class="meldung info">{T.konk.platzRundeText}</p>
      {:else if gp.length}
        <h3>{T.konk.gesamtPlatzierung}<Hilfe text={T.konk.gesamtPlatzierungText} /></h3>
        <ol class="plaetze" data-testid="gesamtplatzierung">
          {#each gp as x (x.id)}
            <li><span class="pl">{x.bezeichnung}</span> {name(z, x.id, k)}{#if vorlaeufig.has(x.id)} · {T.druck.vorlaeufig}{/if}</li>
          {/each}
        </ol>
      {/if}
    {:else if k.gestartet.ko && !zeige.ko}
      <p class="meldung info" data-testid="verdeckt-ko">{T.tab.verdecktKo}</p>
    {:else if k.gestartet.ko && zeigeBaum}
      <h3>{k.einst.modus === 'gruppen_ko' ? T.konk.endrunde : T.konk.modi.ko}</h3>
      <Turnierbaum {z} {k} {oeffnen} />
      {#each platzBaeume as pb (pb.titel)}
        <div data-testid="platzbaum"><Turnierbaum {z} {k} {oeffnen} vorlage={pb} kompakt /></div>
      {/each}
      {#if baumRunden(k, 'verlierer')}
        <h3>{T.konk.baeume.verlierer}</h3>
        <KoBaum {z} {k} baum="verlierer" {oeffnen} />
        <h3>{T.konk.baeume.finale}</h3>
        <KoBaum {z} {k} baum="finale" {oeffnen} />
      {/if}
      {@const p = zeige.tabellen ? platzierungen(k) : []}
      {#if p.length}
        <h3>{T.tab.platzierungen}</h3>
        <ol class="plaetze">
          {#each p as x (x.id)}
            <li><span class="pl">{x.bezeichnung}</span> {name(z, x.id, k)}{#if vorlaeufig.has(x.id)} · {T.druck.vorlaeufig}{/if}</li>
          {/each}
        </ol>
      {/if}
      {#if baumRunden(k, 'trost')}
        <h3>{T.konk.baeume.trost}</h3>
        <KoBaum {z} {k} baum="trost" {oeffnen} />
        {@const tp = zeige.tabellen ? trostPlaetze(k) : []}
        {#if tp.length}
          <h3>{T.konk.trostPlatzierungen}</h3>
          <ol class="plaetze">
            {#each tp as x (x.id)}
              <li><span class="pl">{x.bezeichnung}</span> {name(z, x.id, k)}{#if vorlaeufig.has(x.id)} · {T.druck.vorlaeufig}{/if}</li>
            {/each}
          </ol>
        {/if}
      {/if}
    {/if}
  </section>
{/if}

<style>
  .wahl-konk { display: flex; gap: 6px; overflow-x: auto; margin-bottom: 12px; }
  .baum-wahl { display: flex; flex-wrap: wrap; align-items: center; margin-bottom: 8px; padding-left: 2px; }
  .seg { min-height: 44px; min-width: 44px; padding: 0 14px; margin-left: -1px; border: 1px solid var(--linie); border-radius: 0; background: var(--flaeche); color: var(--text); font-weight: 600; }
  .seg:first-child { border-radius: 10px 0 0 10px; }
  .seg:nth-last-child(2) { border-radius: 0 10px 10px 0; }
  .seg[aria-pressed='true'] { background: var(--k-primaer); color: var(--k-primaer-text); border-color: var(--k-primaer); position: relative; }
  .v-titel { margin: 14px 0 4px; }
  .v-plaetze { list-style: none; padding: 0; margin: 0; columns: 16rem; }
  .v-plaetze li { break-inside: avoid; padding: 3px 0; }
  .wahl-konk button { min-height: 44px; background: var(--flaeche); color: var(--text); border: 1px solid var(--linie); white-space: nowrap; }
  .wahl-konk button.aktiv { background: var(--k-primaer); color: var(--k-primaer-text); border-color: var(--k-primaer); }
  h3 { margin-top: 16px; display: flex; align-items: center; gap: 8px; }
  @media (min-width: 1100px) {
    .gruppen-raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 30rem), 1fr)); gap: 0 28px; align-items: start; }
    .gruppen-raster > h3.stufe { grid-column: 1 / -1; }
    .wahl-konk { flex-wrap: wrap; overflow-x: visible; }
  }
  h3.stufe { font-size: 1.15rem; border-bottom: 2px solid var(--linie); padding-bottom: 4px; margin-top: 22px; }
  .klasse { font-weight: 500; }
  .gruppe { min-width: 0; }
  .rollen { max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain; }
  .rollen:focus-visible { outline: 3px solid var(--fokus); outline-offset: -3px; }
  table { width: 100%; border-collapse: collapse; font-size: 0.95rem; }
  th, td { padding: 8px 6px; border-bottom: 1px solid var(--linie); text-align: left; vertical-align: top; }
  th { font-size: 0.8rem; color: var(--leise); font-weight: 600; }
  .z { text-align: center; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .name { font-weight: 600; }
  .verein { display: block; font-size: 0.8rem; }
  tr.weiter { background: color-mix(in srgb, var(--gruen) 8%, var(--flaeche)); }
  tr.weiter td:first-child { box-shadow: inset 3px 0 0 var(--gruen); }
  tr.raus { opacity: 0.6; }
  .plaetze { list-style: none; padding: 0; margin: 0; }
  .plaetze li { padding: 6px 0; border-bottom: 1px solid var(--linie); }
  .pl { display: inline-block; min-width: 3.5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
</style>
