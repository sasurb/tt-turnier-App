<script lang="ts">
  import { T } from '../../texte';
  import type { Angabe, Geschlecht, SpielerDaten } from '../../engine/modell';
  import { klassen, klassenMerken, vereinsVorgaben, vereinsVorgabeMerken } from '../../klassen.svelte';
  import { vereinMerken, vereinsVorschlaege, vereinsVorgaben as bisherigeGeraeteVorgaben } from '../../vereine';
  import { VEREINSFARBEN, freiesVereinskuerzel, vereinSchluessel, vereinsVorgabeLesen, vorgabeFuer, type VereinsVorgabe } from '../../engine/vereinsvorgabe';
  import { hobbyStufe, vereinsKlasse } from '../../engine/stufen';
  import Einstufung from '../Einstufung.svelte';
  import Hilfe from '../Hilfe.svelte';
  import { namensKonflikt, type NamensAngabe } from '../../engine/namen';
  import { spielerNrLesen } from '../../engine/livepz';

  let {
    angaben,
    start = {},
    mitPool = false,
    vereine = [],
    turnierVorgaben = [],
    knopf,
    speichern,
    abbrechen,
    andere = [],
    mitSpielerNr = false,
  }: {
    /** Ab 0.38 (Spielerpool): Feld „Spieler-Nr. auf TischtennisLive“, von der Turnierleitung von Hand eingetragen */
    mitSpielerNr?: boolean;
    /** Ab 0.24: übrige Spieler (Turnier bzw. Pool) für die Prüfung auf gleiche Namen im selben Verein */
    andere?: NamensAngabe[];
    angaben: Angabe[];
    start?: Partial<SpielerDaten>;
    mitPool?: boolean;
    /** Weitere Vereine für die Vorschläge (z. B. aus Pool und Turnier) */
    vereine?: (string | null | undefined)[];
    turnierVorgaben?: VereinsVorgabe[];
    knopf: string;
    speichern: (d: SpielerDaten, inPool: boolean, weitererSpieler: boolean, verein?: VereinsVorgabe) => Promise<void>;
    abbrechen: () => void;
  } = $props();

  const id = Math.random().toString(36).slice(2, 7);
  /** Neuer Spieler (kein Bearbeiten): nach dem Speichern leeren, damit gleich der nächste folgen kann */
  // svelte-ignore state_referenced_locally
  const neu = !start.vorname && !start.nachname;
  function leer(verein = start.verein ?? '') {
    return {
      vorname: start.vorname ?? '',
      nachname: start.nachname ?? '',
      verein: neu ? verein : (start.verein ?? verein),
      ttr: start.ttr != null ? String(start.ttr) : '',
      geschaetzt: !!start.ttrGeschaetzt,
      klasse: start.klasse ?? '',
      geschlecht: (start.geschlecht ?? '') as Geschlecht | '',
      jahrgang: start.jahrgang != null ? String(start.jahrgang) : '',
      begleitung: !!start.begleitung,
      ttlive: (start as { ttlive?: number | null }).ttlive != null ? String((start as { ttlive?: number | null }).ttlive) : '',
    };
  }
  let d = $state(leer());
  let eigeneVorgabe = $state<VereinsVorgabe | null>(null);
  const farbnamen = ['Blau', 'Violett', 'Türkis', 'Pink', 'Braun', 'Schiefer', 'Petrol', 'Magenta'];
  const standardVorgabe = $derived.by(() => {
    const verein = d.verein.trim();
    const gemerkt = vorgabeFuer(turnierVorgaben, verein) ?? vorgabeFuer(vereinsVorgaben(), verein) ?? vorgabeFuer(bisherigeGeraeteVorgaben(), verein);
    const andereKuerzel = new Set(turnierVorgaben.filter(v => vereinSchluessel(v.verein) !== vereinSchluessel(verein)).map(v => v.kurz));
    return gemerkt && !andereKuerzel.has(gemerkt.kurz) ? gemerkt : {
      verein, kurz: freiesVereinskuerzel(verein, andereKuerzel), farbe: gemerkt?.farbe ?? VEREINSFARBEN[0],
    };
  });
  const vereinswahl = $derived(eigeneVorgabe && vereinSchluessel(eigeneVorgabe.verein) === vereinSchluessel(d.verein) ? eigeneVorgabe : standardVorgabe);
  function vorgabeAendern(teil: Partial<VereinsVorgabe>) {
    eigeneVorgabe = { ...vereinswahl, ...teil, verein: d.verein.trim() };
  }
  let gleicherVerein = $state(false);
  let inPool = $state(true);
  let einstufen = $state(false);
  let erstesFeld = $state<HTMLInputElement | null>(null);
  const vorschlaege = $derived(vereinsVorschlaege([...vereine, ...vereinsVorgaben().map(v => v.verein)]));
  let fehler = $state('');
  let sendet = $state(false);

  async function absenden(e: SubmitEvent) {
    e.preventDefault();
    if (!d.vorname.trim() && !d.nachname.trim()) return;
    const konflikt = namensKonflikt({ vorname: d.vorname, nachname: d.nachname, verein: d.verein }, andere);
    if (konflikt) {
      fehler = T.tspieler.namensKonflikt[konflikt.art](`${konflikt.mit.vorname} ${konflikt.mit.nachname}`.trim(), d.verein.trim());
      return;
    }
    const zahl = (t: string) => (t.trim() === '' ? null : parseInt(t, 10));
    const ttr = zahl(d.ttr);
    const jg = zahl(d.jahrgang);
    const daten: SpielerDaten = { vorname: d.vorname.trim(), nachname: d.nachname.trim(), verein: d.verein.trim() };
    if (angaben.includes('ttr')) {
      daten.ttr = Number.isFinite(ttr) ? ttr : null;
      if (daten.ttr !== null && d.geschaetzt) daten.ttrGeschaetzt = true;
    }
    if (angaben.includes('klasse')) daten.klasse = d.klasse.trim() || null;
    if (angaben.includes('geschlecht')) daten.geschlecht = d.geschlecht || null;
    if (angaben.includes('jahrgang')) daten.jahrgang = Number.isFinite(jg) ? jg : null;
    if (d.begleitung || start.begleitung) daten.begleitung = d.begleitung;
    if (mitSpielerNr) {
      const nr = d.ttlive.trim() ? spielerNrLesen(d.ttlive) : null;
      if (d.ttlive.trim() && nr === null) { fehler = T.livepz.spielerNrUngueltig; return; }
      (daten as SpielerDaten & { ttlive?: number | null }).ttlive = nr;
    }
    const vorgabe = daten.verein ? vereinsVorgabeLesen({ ...vereinswahl, verein: daten.verein }) : null;
    if (daten.verein && !vorgabe) { fehler = 'Vereinskürzel: 1 bis 5 Buchstaben oder Ziffern eingeben.'; return; }
    if (vorgabe && turnierVorgaben.some(v => vereinSchluessel(v.verein) !== vereinSchluessel(vorgabe.verein) && v.kurz === vorgabe.kurz)) {
      fehler = 'Dieses Vereinskürzel ist im Turnier bereits vergeben.'; return;
    }
    // Während einer asynchronen Speicherung kann bereits die nächste Person eingetippt
    // werden. Deren Eingaben dürfen beim Abschluss des alten Vorgangs nicht verschwinden.
    const gespeicherteEingabe = JSON.stringify(d);
    const serienVerein = gleicherVerein;
    sendet = true;
    fehler = '';
    try {
      await speichern(daten, mitPool && inPool, neu && serienVerein, vorgabe ?? undefined);
      if (vorgabe) await vereinsVorgabeMerken(vorgabe);
      if (angaben.includes('klasse')) klassenMerken(daten.klasse);
      vereinMerken(daten.verein);
      if (neu && JSON.stringify(d) === gespeicherteEingabe) {
        // Nur den gerade gespeicherten Entwurf zurücksetzen. Bereits begonnene
        // Eingaben für die nächste Person bleiben unverändert.
        d = leer(serienVerein ? daten.verein : '');
        if (!serienVerein) eigeneVorgabe = null;
        else if (vorgabe) eigeneVorgabe = vorgabe;
        erstesFeld?.focus();
      }
    } catch (x) {
      fehler = x instanceof Error ? x.message : String(x);
    } finally {
      sendet = false;
    }
  }
</script>

<form class="spielerform" onsubmit={absenden}>
  <div class="raster feldraster">
    <div><label for="vn-{id}">{T.tspieler.vorname}</label><input id="vn-{id}" bind:this={erstesFeld} bind:value={d.vorname} autocomplete="off" required={!d.nachname} /></div>
    <div><label for="nn-{id}">{T.tspieler.nachname}</label><input id="nn-{id}" bind:value={d.nachname} autocomplete="off" /></div>
    <div class="ganz"><label for="ve-{id}">{T.tspieler.verein}</label><input id="ve-{id}" bind:value={d.verein} autocomplete="off" list="vereine-{id}" /></div>
    {#if d.verein.trim()}
      <div><label for="vk-{id}">Vereinskürzel (max. 5 Zeichen)</label><input id="vk-{id}" value={vereinswahl.kurz} maxlength="5" autocomplete="off" oninput={(e) => vorgabeAendern({ kurz: e.currentTarget.value.toUpperCase() })} /></div>
      <div><label for="vf-{id}">Vereinsfarbe</label><select id="vf-{id}" value={vereinswahl.farbe} onchange={(e) => vorgabeAendern({ farbe: e.currentTarget.value })}>
        {#each VEREINSFARBEN as farbe,i}<option value={farbe}>{farbnamen[i]}</option>{/each}
      </select><span class="vereinsmuster" style:background={vereinswahl.farbe} aria-hidden="true">{vereinswahl.kurz}</span></div>
    {/if}
    {#if angaben.includes('ttr')}
      <div>
        <label for="tt-{id}">{T.tspieler.ttr}</label><input id="tt-{id}" bind:value={d.ttr} inputmode="numeric" maxlength="4" />
        {#if /^\d+$/.test(d.ttr.trim()) && Number(d.ttr) > 0}
          <span class="leise stufe" data-testid="ttr-einstufung">{d.geschaetzt ? T.einstufung.stufe(Number(d.ttr), hobbyStufe(Number(d.ttr))?.name ?? null) : vereinsKlasse(Number(d.ttr)).name}</span>
        {/if}
      </div>
    {/if}
    {#if angaben.includes('klasse')}
      <div><label for="kl-{id}">{T.tspieler.klasse} (optional)</label><input id="kl-{id}" bind:value={d.klasse} list="klassen-vorschlag" title={T.tspieler.klasseHilfe} /></div>
    {/if}
    {#if angaben.includes('ttr')}
      <div class="ganz ttr-zusatz">
        <label class="haken"><input type="checkbox" bind:checked={d.geschaetzt} /> {T.einstufung.geschaetzt}</label><Hilfe text={T.einstufung.geschaetztHilfe} />
        <button type="button" class="zweit klein" aria-expanded={einstufen} onclick={() => (einstufen = !einstufen)}>{T.einstufung.knopf}</button>
      </div>
      {#if einstufen}
        <div class="ganz">
          <Einstufung skala={klassen.skala} uebernehmen={(wert) => { d.ttr = String(wert); d.geschaetzt = true; einstufen = false; }} />
        </div>
      {/if}
    {/if}
    {#if angaben.includes('geschlecht')}
      <div>
        <label for="ge-{id}">{T.tspieler.geschlecht}</label>
        <select id="ge-{id}" bind:value={d.geschlecht}>
          <option value="">{T.tspieler.keineAngabe}</option>
          {#each ['m', 'w', 'd'] as g (g)}<option value={g}>{T.tspieler.geschlechter[g]}</option>{/each}
        </select>
      </div>
    {/if}
    {#if angaben.includes('jahrgang')}
      <div><label for="jg-{id}">{T.tspieler.jahrgang}</label><input id="jg-{id}" bind:value={d.jahrgang} inputmode="numeric" maxlength="4" /></div>
    {/if}
    {#if mitSpielerNr && angaben.includes('ttr')}
      <div class="ganz">
        <div class="label-hilfe"><label for="tl-{id}">{T.livepz.spielerNr}</label><Hilfe text={T.livepz.spielerNrHilfe} /></div>
        <input id="tl-{id}" class="nr-feld" bind:value={d.ttlive} inputmode="numeric" maxlength="200" autocomplete="off" data-testid="pool-ttlive" />
      </div>
    {/if}
  </div>
  <datalist id="klassen-vorschlag">
    {#each klassen.liste.length ? klassen.liste : ['Anfänger', 'Fortgeschritten', 'A', 'B', 'C'] as k (k)}<option value={k}></option>{/each}
  </datalist>
  <datalist id="vereine-{id}">
    {#each vorschlaege as v (v)}<option value={v}></option>{/each}
  </datalist>
  {#if neu}
    <label class="haken"><input type="checkbox" bind:checked={gleicherVerein} /> {T.tspieler.gleicherVerein}</label>
  {/if}
  {#if mitPool && !d.begleitung}
    <label class="haken"><input type="checkbox" bind:checked={inPool} /> {T.tspieler.auchInPool}</label>
  {/if}
  <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={d.begleitung} data-testid="begleitung" /> {T.tspieler.begleitung}</label><Hilfe text={T.tspieler.begleitungHilfe} /></div>
  {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
  <div class="reihe">
    <button class="ok" type="submit" disabled={sendet || (!d.vorname.trim() && !d.nachname.trim())}>{knopf}</button>
    <button type="button" class="zweit neutral" onclick={abbrechen}>{T.app.abbrechen}</button>
  </div>
</form>

<style>
  .spielerform { margin: 8px 0 12px; }
  .haken-zeile { display: flex; align-items: center; gap: 6px; }
  .raster { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; }
  .raster .ganz { grid-column: 1 / -1; }
  @media (max-width: 420px) {
    .raster { grid-template-columns: 1fr; }
  }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; }
  .haken input { width: 22px; height: 22px; min-height: 0; }
  .reihe { margin-top: 12px; }
  .ttr-zusatz { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .vereinsmuster { display: inline-block; color: white; border-radius: .25rem; padding: .2rem .5rem; margin-bottom: .35rem; }
  .label-hilfe { display: flex; align-items: center; gap: 4px; }
  .nr-feld { max-width: 12rem; }
  .stufe { display: block; font-size: 0.9rem; margin-top: -6px; }
</style>
