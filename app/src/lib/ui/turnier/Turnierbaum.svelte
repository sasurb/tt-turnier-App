<script lang="ts">
  import { T } from '../../texte';
  import { baumModell, type BaumModell, type BaumSeite, type BaumSpiel } from '../../engine/baumansicht';
  import { wertungVorlaeufig, type KonkurrenzZustand, type Spiel } from '../../engine/modell';
  import type { TurnierZustand } from '../../engine/zustand';
  import Hilfe from '../Hilfe.svelte';

  /**
   * Ab 0.28: Turnierbaum wie auf dem Papier – Kopf (Veranstaltung, Datum, Konkurrenz), Setzplätze 1…P,
   * Verbindungslinien, Sieger-Zeile. Mit `vorlage` als leere Vorlage vor der Auslosung (nichts anklickbar).
   * Namen kommen bereits in der Sicht des Betrachters an (Zuschauer: „Namen für Zuschauer“).
   */
  let { z, k, oeffnen, vorlage = null, druck = false, kompakt = false }: { z: TurnierZustand; k: KonkurrenzZustand; oeffnen?: (s: Spiel) => void; vorlage?: BaumModell | null; druck?: boolean; kompakt?: boolean } = $props();

  const m = $derived<BaumModell | null>(vorlage ?? baumModell(z, k));
  const letzte = $derived(m ? m.runden.length - 1 : 0);
  const GROESSEN = [80, 100, 125, 150];
  let groesse = $state(100);

  function datumText(d: string | null): string {
    return d ? new Date(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }
  const zeitraum = $derived(
    z.enddatum && z.enddatum !== z.datum ? [datumText(z.datum), datumText(z.enddatum)].filter(Boolean).join(' – ') : datumText(z.datum),
  );

  const konkurrenzDatum = $derived(
    z.enddatum && z.enddatum !== z.datum ? datumText(k.einst.tag ?? z.datum) : zeitraum,
  );
  const klickbar = (b: BaumSpiel) => !!oeffnen && !!b.spiel && b.spiel.status !== 'freilos' && b.spiel.status !== 'entfallen';
  function seiteText(s: BaumSeite): string {
    return s.frei ? T.baum.freilos : s.text;
  }
</script>

{#snippet seite(s: BaumSeite)}
  <span class="zeile" class:sieger={s.sieger} class:frei={s.frei}>
    {#if s.nr !== null}
      <span class="nr" class:gesetzt={s.gesetzt} title={T.baum.platzNr(s.nr) + (s.gesetzt ? ` · ${T.baum.gesetzt}` : '')}>{s.nr}</span>
    {/if}
    <span class="n" title={seiteText(s)}>{seiteText(s)}</span>
    <span class="s">{s.satz}</span>
  </span>
{/snippet}

{#snippet box(b: BaumSpiel)}
  {#if klickbar(b)}
    {@const sp = b.spiel!}
    <button
      class="box"
      class:offen={sp.status === 'offen'}
      class:strittig={sp.stand === 'angefochten' || sp.stand === 'konflikt'}
      aria-label={T.baum.spielAria(seiteText(b.a), seiteText(b.b))}
      onclick={() => oeffnen!(sp)}
      data-testid="tb-spiel"
    >
      {#if sp.tisch !== null && sp.status === 'offen'}<span class="tisch">{T.tische.tischKurz(sp.tisch)}</span>{/if}
      {@render seite(b.a)}
      {@render seite(b.b)}
    </button>
  {:else}
    <div class="box" class:still={b.spiel?.status === 'freilos' || b.spiel?.status === 'entfallen'} data-testid="tb-spiel">
      {@render seite(b.a)}
      {@render seite(b.b)}
    </div>
  {/if}
{/snippet}

{#if !m}
  <p class="leise" data-testid="tb-leer">{T.baum.leer}</p>
{:else}
  <div class="tb" class:druck data-testid="turnierbaum" data-plaetze={m.plaetze} data-druck-teil={m.druckTeil ?? null} style:--baum-faktor={groesse / 100}>
    {#if m.titel}<h3 class="zusatz-titel" data-testid="tb-titel">{m.titel}</h3>{/if}
    {#if !kompakt}
    <dl class="kopf">
      <div><dt>{T.baum.veranstaltung}</dt><dd>{z.name}</dd></div>
      <div><dt>{T.baum.datum}</dt><dd>{konkurrenzDatum}{k.einst.beginn ? ` · ${T.meldung.karten.ab(k.einst.beginn)}` : ''}</dd></div>
      <div><dt>{T.baum.konkurrenz}</dt><dd>{k.einst.name}</dd></div>
      <span class="baum-hilfe"><Hilfe text={T.baum.hilfe} /></span>
    </dl>
    {/if}
    {#if m.druckTeil}<p class="druck-teil"><strong>{m.druckTeil}</strong>{#if wertungVorlaeufig(k)} · {T.druck.vorlaeufig}{/if}</p>{/if}
    {#if m.vorlage}<p class="leise">{T.baum.vorlageHinweis}</p>{/if}
    {#if !kompakt}
    <div class="baum-werkzeuge">
      <label>{T.baum.groesse}
        <select bind:value={groesse} data-testid="baum-groesse">
          {#each GROESSEN as wert (wert)}<option value={wert}>{wert} %</option>{/each}
        </select>
      </label>
      {#if m.runden.length >= 3}<p class="leise wisch">{T.baum.wischen}</p>{/if}
    </div>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Der überbreite Turnierbaum muss per Tastatur scrollbar sein.) -->
    <div class="rahmen" role="region" aria-label={T.baum.region(k.einst.name)} tabindex="0">
      <div class="baum">
        {#each m.runden as r, ri (ri)}
          <div class="runde">
            <h3>{r.name}</h3>
            <div class="slots">
              {#each r.spiele as b, i (i)}
                <div class="slot" class:ein={ri > 0} class:oben={i % 2 === 0} class:unten={i % 2 === 1} class:letzte={ri === letzte}>
                  {@render box(b)}
                  <span class="verb" aria-hidden="true"></span>
                </div>
              {/each}
            </div>
          </div>
        {/each}
        <div class="runde sieger-spalte">
          <h3>{m.siegerTitel ?? T.baum.sieger}</h3>
          <div class="slots">
            <div class="slot ein">
              <div class="sieger-linie" data-testid="tb-sieger" aria-label={m.sieger ? `${m.siegerTitel ?? T.baum.sieger}: ${m.sieger}` : (m.siegerTitel ?? T.baum.sieger)}>{m.sieger}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    {#if m.platz3}
      <h3 class="p3">{m.nebenTitel ?? T.konk.platz3}</h3>
      <div class="p3-box">{@render box(m.platz3)}</div>
    {/if}
  </div>
{/if}

<style>
  .tb { --gap: calc(30px * var(--baum-faktor)); --box: calc(13.5rem * var(--baum-faktor)); --strich: var(--leise); min-width: 0; }
  .kopf { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 6px 22px; margin: 4px 0 12px; }
  .kopf > div { flex: 1 1 14rem; display: flex; align-items: baseline; gap: 8px; border-bottom: 2px solid var(--strich); min-height: 2rem; min-width: 0; }
  .kopf dt { font-size: 0.8rem; color: var(--leise); white-space: nowrap; }
  .kopf dd { margin: 0; font-weight: 700; overflow: hidden; text-overflow: ellipsis; }
  .baum-werkzeuge { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-bottom: 10px; }
  .baum-werkzeuge label { display: inline-flex; align-items: center; gap: 8px; margin: 0; }
  .baum-werkzeuge select { width: auto; min-height: 44px; padding: 6px 10px; }
  .wisch { display: none; margin: 0; font-size: 0.85rem; }
  @media (max-width: 760px) { .wisch { display: block; } }
  .rahmen { max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain; padding: 3px 4px 8px; -webkit-overflow-scrolling: touch; }
  .rahmen:focus-visible { outline: 3px solid var(--fokus); outline-offset: -3px; }
  .baum { display: flex; gap: var(--gap); min-width: max-content; align-items: stretch; padding-right: 4px; }
  .runde { display: flex; flex-direction: column; flex: 0 0 var(--box); width: var(--box); }
  .runde h3 { font-size: 0.85rem; color: var(--leise); margin: 0 0 6px; min-height: 1.4rem; white-space: nowrap; }
  .slots { display: flex; flex-direction: column; flex: 1; }
  .slot { position: relative; flex: 1 1 0; min-height: max(52px, calc(4.6rem * var(--baum-faktor))); display: flex; align-items: center; }
  /* Linie von links in das Spiel hinein (ab der zweiten Runde und zum Sieger) */
  .slot.ein::before { content: ''; position: absolute; left: calc(var(--gap) / -2); width: calc(var(--gap) / 2); top: 50%; border-top: 2px solid var(--strich); }
  /* Linie nach rechts und senkrecht zum Nachbarspiel (nicht in der letzten Runde: dort nur geradeaus zum Sieger) */
  .verb { position: absolute; left: 100%; width: calc(var(--gap) / 2); }
  .slot.oben .verb { top: 50%; bottom: 0; border-top: 2px solid var(--strich); border-right: 2px solid var(--strich); }
  .slot.unten .verb { top: 0; bottom: 50%; border-bottom: 2px solid var(--strich); border-right: 2px solid var(--strich); }
  .slot.letzte .verb { top: 50%; bottom: auto; height: 0; border-right: none; border-bottom: none; border-top: 2px solid var(--strich); }
  .box {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0;
    width: 100%;
    min-height: max(44px, calc(3rem * var(--baum-faktor)));
    padding: 0;
    text-align: left;
    background: var(--flaeche);
    color: var(--text);
    border: 2px solid var(--strich);
    border-radius: 6px;
    font-weight: 400;
    overflow: hidden;
  }
  button.box:hover { border-color: var(--blau); background: var(--flaeche); }
  .box.offen { border-color: var(--blau); }
  .box.strittig { border-color: var(--orange); }
  .box.still { opacity: 0.6; }
  .tisch { font-size: 0.75rem; color: var(--blau); padding: 2px 8px 0; font-weight: 600; }
  .zeile { display: flex; align-items: center; gap: 6px; min-height: calc(1.6rem * var(--baum-faktor)); padding: 3px 8px 3px 4px; font-size: max(.76rem, calc(.9rem * var(--baum-faktor))); }
  .zeile + .zeile { border-top: 1px solid var(--linie); }
  .zeile.sieger { font-weight: 700; color: var(--gruen); }
  .zeile.frei { color: var(--leise); font-style: italic; }
  .nr { flex: 0 0 1.5rem; text-align: center; font-size: 0.8rem; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--text); }
  .nr.gesetzt { color: var(--rot); }
  .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .s { font-variant-numeric: tabular-nums; }
  .p3 { font-size: 0.85rem; color: var(--leise); margin: 12px 0 6px; }
  .p3-box { max-width: var(--box); }
  .sieger-linie { width: 100%; min-height: 2.2rem; display: flex; align-items: flex-end; border-bottom: 2px solid var(--strich); font-weight: 700; color: var(--gruen); padding: 0 4px 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .druck-teil { margin: 0 0 6px; }
  .zusatz-titel { font-size: 1rem; margin: 18px 0 8px; }
  @media print {
    .druck { --gap: 2mm; --box: 30mm; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .druck .kopf { gap: 2mm 5mm; margin: 0 0 2mm; }
    .druck .kopf > div { min-height: 7mm; border-color: #000; }
    .druck .kopf dt, .druck .runde h3, .druck .p3 { color: #000; }
    .druck .zusatz-titel { font-size: 9pt; margin: 4mm 0 2mm; }
    /* In schmalen Druckvorschauen dürfen lange Runden Namen umbrechen statt Nachbarspalten zu überdecken. */
    .druck .runde h3 { white-space: normal; overflow-wrap: anywhere; font-size: 6.5pt; line-height: 1.15; min-height: 2.3em; }
    .druck .baum-werkzeuge, .druck .baum-hilfe { display: none; }
    .druck .rahmen { overflow: visible; padding: 0; max-width: none; }
    .druck .baum { width: 100%; min-width: 0; padding: 0; }
    .druck .runde { flex: 1 1 var(--box); width: var(--box); min-width: 0; }
    .druck .slot { min-height: 30px; }
    .druck .box { min-height: 25px; border-color: #000; border-radius: 0; background: #fff; color: #000; }
    .druck .zeile { min-height: 12px; padding: 1px 3px 1px 1px; font-size: 7pt; }
    .druck .nr { flex-basis: 4mm; font-size: 7pt; color: #000; }
    .druck .nr.gesetzt { color: #c00000; }
    .druck .zeile.sieger, .druck .sieger-linie { color: #000; }
    .druck .sieger-linie { border-color: #000; }
    .druck .slot.ein::before, .druck .slot.oben .verb, .druck .slot.unten .verb, .druck .slot.letzte .verb { border-color: #000; }
    .druck .tisch { font-size: 6pt; color: #000; }
  }
</style>
