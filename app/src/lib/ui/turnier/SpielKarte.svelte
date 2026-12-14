<script lang="ts">
  import { T } from '../../texte';
  import { spielNummer, ergebnisHerkunft, spielErgebnisText, fehlendeCheckins, name, nameLang, rundeVon, vorgabeVon } from '../../engine/abfragen';
  import { spielerName, type KonkurrenzZustand, type Spiel } from '../../engine/modell';
  import { seiteVon, type TurnierZustand } from '../../engine/zustand';
  import { teileVon, zwischenstand } from '../../engine/mannschaft';

  let {
    z,
    k,
    spiel,
    ich = null,
    mitKonkurrenz = true,
    mitSchiri = false,
    checkinSichtbar = false,
    zeit = null,
    oeffnen,
  }: {
    z: TurnierZustand;
    k: KonkurrenzZustand;
    spiel: Spiel;
    ich?: string | null;
    mitKonkurrenz?: boolean;
    mitSchiri?: boolean;
    checkinSichtbar?: boolean;
    /** geschätzter Beginn „HH:MM“ (Zeitplan) */
    zeit?: string | null;
    oeffnen: () => void;
  } = $props();

  const ort = $derived(rundeVon(k, spiel));
  const vorgabe = $derived(spiel.status === 'offen' ? vorgabeVon(z, k, spiel) : null);
  const frei = $derived(k.einst.modus === 'kaiser' ? T.spiele.setztAus : T.konk.freilos);
  const amTisch = $derived(spiel.tisch !== null && spiel.status === 'offen');
  const statusText = $derived.by(() => {
    if (spiel.status === 'wartet') return spiel.gesperrt ? T.spiele.gesperrt : T.spiele.wartet;
    if (spiel.status === 'freilos') return T.spiele.freilos;
    if (spiel.status === 'entfallen') return T.spiele.entfallen;
    if (spiel.status === 'offen') return T.spiele.offen;
    return '';
  });
  const seiteIch = $derived(seiteVon(k, spiel, ich));
  const planText = $derived(
    spiel.plan && (spiel.status === 'offen' || spiel.status === 'wartet') && !amTisch
      ? [spiel.plan.tisch ? T.spiele.tisch(spiel.plan.tisch) : '', spiel.plan.zeit ? T.spiele.ab(spiel.plan.zeit) : ''].filter(Boolean).join(' · ')
      : '',
  );
  /** Mannschaften: Zwischenstand der laufenden Begegnung */
  const zwischen = $derived(k.einst.art === 'mannschaft' && !spiel.ergebnis && (spiel.status === 'offen') ? zwischenstand(teileVon(k, spiel)) : null);
  const stand = $derived(spiel.stand === 'konflikt' || spiel.stand === 'angefochten'
    ? null
    : spiel.ergebnis
      ? (spiel.ergebnis.spiele ?? [spiel.ergebnis.satzA, spiel.ergebnis.satzB])
      : zwischen && zwischen.gespielt > 0 ? [zwischen.siegeA, zwischen.siegeB] : null);
  const unentschieden = $derived(spiel.status === 'gespielt' && !!spiel.ergebnis && spiel.ergebnis.gewinner === null);
  /** Ab 0.21: nach einer Ersetzung, wer dieses Spiel gespielt hat */
  const vorherText = $derived(
    spiel.vorher ? (['a', 'b'] as const).filter((x) => spiel.vorher?.[x]).map((x) => spiel.vorher![x]!.map((id) => (z.spieler[id] ? spielerName(z.spieler[id]) : T.konk.entfernterSpieler)).join(' / ')).join(', ') : '',
  );
  const bitteBestaetigen = $derived(!!seiteIch && spiel.stand === 'eingetragen' && !!spiel.eintrag && !spiel.eintrag.amtlich && spiel.eintrag.seite !== seiteIch);
</script>

<button class="spiel" class:amtisch={amTisch} class:fertig={spiel.status === 'gespielt'} class:hinweis={bitteBestaetigen || spiel.stand === 'angefochten' || spiel.stand === 'konflikt'} onclick={oeffnen} data-testid="spiel" data-ergebnisstand={spiel.stand}>
  <span class="ort leise">
    {#if spielNummer(spiel)}<strong>Spiel {spielNummer(spiel)}</strong> · {/if}
    {#if amTisch}<strong class="tisch">{T.spiele.tisch(spiel.tisch!, spiel.tisch2)}</strong> ·{/if}
    {mitKonkurrenz ? `${k.einst.name} · ` : ''}{ort}{#if amTisch && mitSchiri && spiel.schiri} · {T.spiele.schiri(spiel.schiri.name)}{/if}{#if vorgabe}{' · '}<strong>{T.spiele.vorgabeKurz(nameLang(z, vorgabe.seite === 'a' ? spiel.a : spiel.b), vorgabe.punkte)}</strong>{/if}
  </span>
  <span class="namen">
    {#each (['a', 'b'] as const) as seite, i (seite)}
      <span class="spielseite" class:sieger={spiel.gewinner === seite && stand !== null}>
        <span class="spielername" class:ich={seiteIch === seite}>
          {spiel[seite === 'a' ? 'aFrei' : 'bFrei'] ? frei : nameLang(z, spiel[seite], k)}
        </span>
        {#if stand}<strong class="spielstand" aria-hidden="true">{stand[i]}</strong>{/if}
      </span>
    {/each}
  </span>
  {#if vorherText}<span class="ort leise vorher" data-testid="gespielt-von">{T.konk.gespieltVon(vorherText)}</span>{/if}
  <span class="erg">
    {#if spiel.ergebnis}
      <strong>{spielErgebnisText(z, spiel, spiel.ergebnis)}</strong>
    {:else if zwischen && zwischen.gespielt > 0}
      <strong data-testid="zwischenstand">{T.spiele.zwischenstand(zwischen.siegeA, zwischen.siegeB)}</strong>
    {:else}
      <span class="leise">{amTisch ? T.tische.laeuft : statusText}</span>
      {#if zeit && !amTisch}<span class="zeit" data-testid="geschaetzt">{T.spiele.ca(zeit)}</span>{/if}
    {/if}
    {#if unentschieden}<span class="marke">{T.spiele.unentschieden}</span>{/if}
    {#if spiel.ausVorrunde}<span class="marke" data-testid="aus-vorrunde">{T.spiele.ausVorrunde}</span>{/if}
    {#if planText}<span class="marke plan">{T.spiele.geplant(planText)}</span>{/if}
    {#if bitteBestaetigen}<span class="marke warn">{T.spiele.bestaetigenNoetig}</span>
    {:else if spiel.stand === 'angefochten' || spiel.stand === 'konflikt'}<span class="marke warn">{T.spiele[spiel.stand]}</span>
    {:else if ergebnisHerkunft(spiel)}<span class="leise">{ergebnisHerkunft(spiel)}</span>{/if}
    {#if checkinSichtbar && spiel.status === 'offen' && fehlendeCheckins(z, spiel).length}<span class="marke warn" data-testid="spiel-ohne-checkin">Ohne Check-in: {fehlendeCheckins(z, spiel).map(id => spielerName(z.spieler[id])).join(', ')}</span>{/if}
    {#if spiel.gestrichen}<span class="marke">{T.spiele.gestrichen}</span>{/if}
    {#if spiel.kampflosDurchRueckzug}<span class="marke">{T.spiele.kampflosRueckzug}</span>{/if}
  </span>
</button>

<style>
  .spiel {
    display: grid;
    gap: 8px;
    width: 100%;
    text-align: left;
    justify-content: stretch;
    grid-template-columns: minmax(0, 1fr);
    background: var(--flaeche);
    color: var(--text);
    border: 1px solid var(--linie);
    border-left: 4px solid var(--blau);
    border-radius: 10px;
    padding: 14px 16px;
    font-weight: 400;
    margin-bottom: 8px;
  }
  .spiel:hover { background: var(--grund); }
  .spiel.fertig { border-left-color: var(--linie); }
  .spiel.hinweis { border-left-color: var(--orange); }
  .spiel.amtisch { border-left-color: var(--gruen); background: color-mix(in srgb, var(--gruen) 6%, var(--flaeche)); }
  .tisch { color: var(--gruen); }
  .namen { display: grid; gap: 2px; font-size: 1.05rem; font-weight: 600; }
  .spielseite { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 34px; }
  .spielseite + .spielseite { border-top: 1px solid var(--linie); }
  .spielername { overflow-wrap: anywhere; }
  .spielstand { color: var(--text); font-size: 1.45rem; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .sieger .spielstand { color: var(--gruen); }
  .sieger { color: var(--gruen); font-weight: 750; }
  .ich { text-decoration: underline; text-underline-offset: 3px; }
  .erg { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; min-width: 0; font-variant-numeric: tabular-nums; }
  /* Check-in-Hinweise mit mehreren Namen dürfen auf schmalen Geräten umbrechen. */
  .erg .marke { min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
  .marke.warn { color: var(--orange-text); border-color: var(--orange); }
  .marke.plan { color: var(--blau); border-color: var(--blau); }
  .zeit { font-weight: 600; color: var(--blau); }
  .erg { border-top: 1px solid var(--linie); padding-top: 8px; }
  .erg strong { font-size: 1.12rem; font-weight: 750; }
  .ort { font-size: .8rem; }
</style>
