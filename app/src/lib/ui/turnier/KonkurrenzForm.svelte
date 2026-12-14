<script lang="ts">
  import TtrGrenzenWahl from './TtrGrenzenWahl.svelte';
  import { T } from '../../texte';
  import { MAX_MANNSCHAFT, SYSTEME, SYSTEM_REIHE, bisSiege, folgeLesen, folgeText, standardMannschaft, systemVon, type SystemId } from '../../engine/mannschaft';
  import { ALLES_AUSWAEHLBAR, ALLE_ARTEN, KUERZEL_MUSTER, MODI, centAus, datumAnzeige, kuerzelVorschlag, standardEinstellungen, type BestOf, type Geschlecht, type KonkurrenzAuswahl, type KonkurrenzEinstellungen } from '../../engine/modell';
  import { modiFuerArt } from '../../engine/auswahl';
  import { klassen as klassenStore } from '../../klassen.svelte';
  import Hilfe from '../Hilfe.svelte';
  import WertungInfo from './WertungInfo.svelte';
  import { jugendAbJahrgang } from '../../engine/startgeld';

  let {
    start = standardEinstellungen(),
    gestartet = false,
    endrundeGestartet = false,
    mitMeldungen = false,
    auswahl = ALLES_AUSWAEHLBAR,
    knopf,
    speichern,
    abbrechen,
    alsFavorit,
    datum = null,
    enddatum = null,
  }: {
    start?: KonkurrenzEinstellungen;
    gestartet?: boolean;
    /** Zweite Stufe (Endrunde/Platzierungsrunde) läuft schon: deren Einstellungen sind fest */
    endrundeGestartet?: boolean;
    /** Angebotene Arten und Spielsysteme des Turniers (ab 0.16); bei bestehenden Konkurrenzen bleibt die eigene immer wählbar */
    auswahl?: KonkurrenzAuswahl;
    /** Einzel/Doppel lässt sich nur ohne Meldungen umstellen */
    mitMeldungen?: boolean;
    knopf: string;
    speichern: (e: KonkurrenzEinstellungen) => Promise<void>;
    abbrechen: () => void;
    /** Ab 0.18: Vorgaben als Favorit speichern (statt anlegen) */
    alsFavorit?: (e: KonkurrenzEinstellungen) => Promise<void>;
    /** Turnierdatum (für den Vorschlag „Jugend ab Jahrgang“ und den ersten Turniertag) */
    datum?: string | null;
    /** Letzter Turniertag; nur bei einem mehrtägigen Turnier erscheint die Tagesauswahl */
    enddatum?: string | null;
  } = $props();

  const id = Math.random().toString(36).slice(2, 7);
  const mehrtaegig = $derived(!!datum && !!enddatum && enddatum > datum);
  const tage = $derived.by(() => {
    if (!mehrtaegig) return [] as string[];
    const aus: string[] = [];
    for (let t = Date.parse(`${datum}T12:00:00Z`); t <= Date.parse(`${enddatum}T12:00:00Z`); t += 86_400_000) {
      aus.push(new Date(t).toISOString().slice(0, 10));
    }
    return aus;
  });
  /** Arten zur Wahl: die angebotenen, bei bestehenden Konkurrenzen auch die eigene */
  // svelte-ignore state_referenced_locally
  const artenListe = ALLE_ARTEN.filter((a) => auswahl.arten.includes(a) || (mitMeldungen || gestartet ? a === start.art : false));
  // svelte-ignore state_referenced_locally
  let e = $state<KonkurrenzEinstellungen>(JSON.parse(JSON.stringify({ ...start, art: artenListe.includes(start.art) || !artenListe.length ? start.art : artenListe[0] })));
  // svelte-ignore state_referenced_locally
  let kuerzel = $state(start.kuerzel ?? '');
  const kuerzelGut = $derived(!kuerzel.trim() || KUERZEL_MUSTER.test(kuerzel.trim().toUpperCase()));
  // svelte-ignore state_referenced_locally
  let gesetzte = $state(start.gesetzte === null ? '' : String(start.gesetzte));
  // svelte-ignore state_referenced_locally
  let klassen = $state(start.zulassung.klassen.join(', '));
  // svelte-ignore state_referenced_locally
  let ttrGrenzen = $state(start.ttrGrenzen.join(', '));
  // svelte-ignore state_referenced_locally
  let veroeff = $state<'turnier' | 'offen' | 'verdeckt'>(start.veroeffentlichung === null ? 'turnier' : start.veroeffentlichung.tabellen && start.veroeffentlichung.ko ? 'offen' : 'verdeckt');
  const zahl = (t: string) => (t === '' ? null : Number.isFinite(parseInt(t, 10)) ? parseInt(t, 10) : null);
  // svelte-ignore state_referenced_locally
  let zl = $state({
    ttrMin: start.zulassung.ttrMin?.toString() ?? '',
    ttrMax: start.zulassung.ttrMax?.toString() ?? '',
    jahrgangVon: start.zulassung.jahrgangVon?.toString() ?? '',
    jahrgangBis: start.zulassung.jahrgangBis?.toString() ?? '',
  });
  // svelte-ignore state_referenced_locally
  let runden = $state(start.runden === null ? '' : String(start.runden));
  // svelte-ignore state_referenced_locally
  let mitVorgabe = $state(start.vorgabe !== null);
  // svelte-ignore state_referenced_locally
  let vorgabeJe = $state(start.vorgabe ?? 50);
  let fehler = $state('');
  let sendet = $state(false);
  const rundenModus = $derived(e.modus === 'schweizer' || e.modus === 'cup' || e.modus === 'kaiser');
  const schweizerArt = $derived(e.modus === 'schweizer' || e.modus === 'cup');
  // svelte-ignore state_referenced_locally
  let feste = $state<'normal' | '2' | '4'>(start.festeSaetze ? (String(start.festeSaetze) as '2' | '4') : 'normal');
  // svelte-ignore state_referenced_locally
  let beginn = $state(start.beginn ?? '');
  // svelte-ignore state_referenced_locally
  let startgeld = $state(start.startgeld ? (start.startgeld / 100).toFixed(2).replace('.', ',') : '');
  // svelte-ignore state_referenced_locally
  let maxTeilnehmer = $state(start.maxTeilnehmer === null ? '' : String(start.maxTeilnehmer));
  /* Ab 08.12.2026: ermäßigtes Startgeld nach Jahrgang (z. B. 5 € Erwachsene / Jugend frei) */
  // svelte-ignore state_referenced_locally
  let erm = $state({
    an: !!start.ermaessigung,
    betrag: start.ermaessigung ? (start.ermaessigung.betrag / 100).toFixed(2).replace('.', ',') : '0',
    ab: String(start.ermaessigung?.abJahrgang ?? jugendAbJahrgang(datum)),
    text: start.ermaessigung?.text ?? 'Jugend',
  });
  const mitGruppen = $derived(e.modus === 'jgj' || e.modus === 'gruppen_ko' || e.modus === 'gruppen_platz');
  const mitVorrunde = $derived(e.modus === 'gruppen_ko' || e.modus === 'gruppen_platz');
  const einfachesKo = $derived(e.modus === 'ko' || e.modus === 'gruppen_ko');
  // Zweite Stufe: eigene Gewinnsätze bzw. eigenes Mannschafts-Spielsystem ('' = wie Vorrunde)
  // svelte-ignore state_referenced_locally
  let erBestOf = $state<string>(start.endrunde?.bestOf ? String(start.endrunde.bestOf) : '');
  // svelte-ignore state_referenced_locally
  let erSystem = $state<string>(start.endrunde?.mannschaft?.system ?? '');
  // Mannschaften: Spielsystem, Durchspielen, eigene Spielfolge
  // svelte-ignore state_referenced_locally
  let system = $state<SystemId>(start.mannschaft?.system ?? 'bundes4');
  // svelte-ignore state_referenced_locally
  let durchspielen = $state(start.mannschaft?.durchspielen ?? false);
  /** Sollstärke, Ersatzregel, Wechsel (ab 0.18) */
  // svelte-ignore state_referenced_locally
  let mMin = $state(start.mannschaft?.min != null ? String(start.mannschaft.min) : '');
  // svelte-ignore state_referenced_locally
  let mMax = $state(start.mannschaft?.max != null ? String(start.mannschaft.max) : '');
  // svelte-ignore state_referenced_locally
  let mErsatz = $state(start.mannschaft?.ersatz ?? 0);
  // svelte-ignore state_referenced_locally
  let mWechsel = $state(start.mannschaft?.wechsel ?? false);
  // svelte-ignore state_referenced_locally
  let eigeneFolge = $state(start.mannschaft?.eigen ? folgeText(start.mannschaft.eigen.folge) : 'D1-D1, 1-2, 2-1, 1-1, 2-2');
  const eigenGelesen = $derived(folgeLesen(eigeneFolge));
  const sysVorschau = $derived(
    system === 'eigen'
      ? typeof eigenGelesen === 'string'
        ? null
        : systemVon({ mannschaft: { ...standardMannschaft(), system: 'eigen', durchspielen, eigen: eigenGelesen } })
      : SYSTEME[system],
  );
  /** Spielsysteme zur Wahl: die angebotenen, die zur Art passen; bei bestehenden Konkurrenzen auch das eigene */
  const modiListe = $derived(MODI.filter((m) => modiFuerArt(auswahl, e.art).includes(m) || ((mitMeldungen || gestartet) && m === start.modus && e.art === start.art)));
  $effect(() => {
    if (modiListe.length && !modiListe.includes(e.modus)) e.modus = modiListe[0]!;
  });
  $effect(() => {
    if (mehrtaegig && (!e.tag || !tage.includes(e.tag))) e.tag = datum;
  });

  async function absenden(ev: SubmitEvent) {
    ev.preventDefault();
    if (e.name.trim().length < 1) return;
    if (!kuerzelGut) {
      fehler = T.konk.kuerzelFalsch;
      return;
    }
    const geld = centAus(startgeld);
    if (geld === undefined) {
      fehler = T.konk.startgeldFalsch;
      return;
    }
    let ermaessigung: KonkurrenzEinstellungen['ermaessigung'] = null;
    if (geld && erm.an) {
      const b = centAus(erm.betrag.trim() === '' ? '0' : erm.betrag);
      const ab = Number(erm.ab);
      if (b === undefined || b === null || b >= geld) {
        fehler = T.konk.ermFalschBetrag;
        return;
      }
      if (!/^\d{4}$/.test(erm.ab.trim()) || ab < 1900 || ab > 2100) {
        fehler = T.konk.ermFalschJahrgang;
        return;
      }
      ermaessigung = { betrag: b, abJahrgang: ab, text: erm.text.trim().slice(0, 20) };
    }
    const max = zahl(maxTeilnehmer);
    let mannschaft = null as KonkurrenzEinstellungen['mannschaft'];
    if (e.art === 'mannschaft') {
      if (system === 'eigen' && typeof eigenGelesen === 'string') {
        fehler = eigenGelesen;
        return;
      }
      const lo = zahl(mMin);
      const hi = zahl(mMax);
      if (lo === undefined || hi === undefined || (lo !== null && (lo < 1 || lo > MAX_MANNSCHAFT)) || (hi !== null && (hi < 1 || hi > MAX_MANNSCHAFT)) || (lo !== null && hi !== null && hi < lo)) {
        fehler = T.mannschaft.staerkeFalsch(MAX_MANNSCHAFT);
        return;
      }
      mannschaft = { ...standardMannschaft(), system, durchspielen, eigen: system === 'eigen' && typeof eigenGelesen !== 'string' ? eigenGelesen : null, min: lo, max: hi, ersatz: mErsatz, wechsel: mWechsel };
    }
    const aus: KonkurrenzEinstellungen = {
      ...$state.snapshot(e),
      name: e.name.trim(),
      gesetzte: zahl(gesetzte),
      runden: rundenModus ? zahl(runden) : null,
      festeSaetze: schweizerArt && feste !== 'normal' ? (Number(feste) as 2 | 4) : null,
      beschleunigt: e.modus === 'schweizer' && e.beschleunigt,
      beginn: /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(beginn) ? beginn : null,
      tag: mehrtaegig && e.tag && tage.includes(e.tag) ? e.tag : null,
      vorgabe: mitVorgabe ? vorgabeJe : null,
      startgeld: geld,
      ermaessigung,
      mannschaft,
      zweiTische: e.art === 'mannschaft' && e.zweiTische,
      kuerzel: kuerzel.trim().toUpperCase(),
      endrunde:
        mitVorrunde && (erBestOf || (e.art === 'mannschaft' && erSystem))
          ? {
              bestOf: erBestOf ? (Number(erBestOf) as BestOf) : null,
              mannschaft: e.art === 'mannschaft' && erSystem ? { ...standardMannschaft(), system: erSystem as SystemId, durchspielen } : null,
            }
          : null,
      maxTeilnehmer: max !== null && max >= 2 && max <= 1000 ? max : null,
      ttrGrenzen: [...new Set(ttrGrenzen.split(',').map((t) => parseInt(t.trim(), 10)).filter((n) => Number.isInteger(n) && n > 0 && n <= 4000))].sort((a, b) => a - b),
      veroeffentlichung: veroeff === 'turnier' ? null : veroeff === 'offen' ? { tabellen: true, ko: true } : { tabellen: false, ko: false },
      zulassung: {
        ttrMin: zahl(zl.ttrMin),
        ttrMax: zahl(zl.ttrMax),
        jahrgangVon: zahl(zl.jahrgangVon),
        jahrgangBis: zahl(zl.jahrgangBis),
        klassen: klassen.split(',').map((k) => k.trim()).filter(Boolean),
        geschlecht: [...e.zulassung.geschlecht],
        nurHobby: !!e.zulassung.nurHobby,
      },
    };
    sendet = true;
    fehler = '';
    try {
      if (alsFavorit && (ev.submitter as HTMLElement | null)?.dataset.favorit) await alsFavorit(aus);
      else await speichern(aus);
    } catch (x) {
      fehler = x instanceof Error ? x.message : String(x);
    } finally {
      sendet = false;
    }
  }
</script>

<form onsubmit={absenden} class="konk-form">
  <label for="kn-{id}">{T.konk.name}</label>
  <input id="kn-{id}" bind:value={e.name} placeholder={T.konk.namePlatzhalter} required maxlength="80" />
  <div class="label-zeile"><label for="kk-{id}">{T.konk.kuerzel}</label><Hilfe text={T.konk.kuerzelHilfe} /></div>
  <input id="kk-{id}" class="kuerzel" bind:value={kuerzel} placeholder={kuerzelVorschlag(e.name)} maxlength="5" autocomplete="off" aria-invalid={!kuerzelGut} data-testid="kuerzel" />
  {#if !kuerzelGut}<div class="meldung fehler" role="alert">{T.konk.kuerzelFalsch}</div>{/if}

  <fieldset disabled={gestartet || mitMeldungen}>
    <legend>{T.konk.art}<Hilfe text={T.konk.artHilfe} /></legend>
    <div class="reihe arten">
      {#each artenListe as a (a)}
        <label class="wahl klein" class:aktiv={e.art === a}>
          <input type="radio" name="art-{id}" value={a} bind:group={e.art} />
          <span><strong>{T.konk.arten[a]}</strong></span>
        </label>
      {/each}
    </div>
  </fieldset>

  {#if e.art === 'mannschaft'}
    <fieldset disabled={gestartet} class="mannschaft" data-testid="mannschaft-system">
      <legend>{T.mannschaft.system}<Hilfe text={T.mannschaft.systemHilfe} /></legend>
      <select bind:value={system} aria-label={T.mannschaft.system}>
        {#each SYSTEM_REIHE as sid (sid)}<option value={sid}>{sid === 'eigen' ? T.mannschaft.eigen : SYSTEME[sid].name}</option>{/each}
      </select>
      {#if system === 'eigen'}
        <div class="label-zeile"><label for="mf-{id}">{T.mannschaft.folge}</label><Hilfe text={T.mannschaft.folgeHilfe} /></div>
        <textarea id="mf-{id}" bind:value={eigeneFolge} rows="3"></textarea>
        {#if typeof eigenGelesen === 'string'}<div class="meldung fehler" role="alert">{eigenGelesen}</div>{/if}
      {/if}
      {#if sysVorschau}
        <p class="leise" data-testid="system-vorschau">{T.mannschaft.vorschau(sysVorschau.einzel, sysVorschau.doppel, sysVorschau.folge.length, bisSiege(sysVorschau))}</p>
      {/if}
      {#if system !== 'braunschweig'}<label class="haken"><input type="checkbox" bind:checked={durchspielen} /> {T.mannschaft.durchspielen}</label>{/if}
      <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={e.zweiTische} data-testid="zwei-tische" /> {T.konk.zweiTische}</label><Hilfe text={T.konk.zweiTischeHilfe} /></div>
      <div class="label-zeile"><span class="fett">{T.mannschaft.staerke}</span><Hilfe text={T.mannschaft.staerkeHilfe} /></div>
      <div class="reihe staerke">
        <label class="klein-feld">{T.mannschaft.min}<input bind:value={mMin} inputmode="numeric" placeholder={sysVorschau ? String(Math.max(1, sysVorschau.einzel)) : ''} data-testid="staerke-min" /></label>
        <label class="klein-feld">{T.mannschaft.max}<input bind:value={mMax} inputmode="numeric" placeholder={sysVorschau ? String(Math.max(1, sysVorschau.einzel) + 2) : ''} data-testid="staerke-max" /></label>
      </div>
      <div class="label-zeile"><label for="ersatz-{id}">{T.mannschaft.ersatz}</label><Hilfe text={T.mannschaft.ersatzHilfe} /></div>
      <select id="ersatz-{id}" bind:value={mErsatz} data-testid="ersatz">
        {#each [0, 1, 2, 3, 4] as n (n)}<option value={n}>{T.mannschaft.ersatzWahl(n)}</option>{/each}
      </select>
      <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={mWechsel} data-testid="wechsel" /> {T.mannschaft.wechsel}</label><Hilfe text={T.mannschaft.wechselHilfe} /></div>
    </fieldset>
  {/if}

  <fieldset disabled={gestartet}>
    <legend>{T.konk.modus}</legend>
    {#if !modiListe.length}<p class="meldung info">{T.auswahl.keineAuswahl}</p>{/if}
    {#each modiListe as m (m)}
      <label class="wahl" class:aktiv={e.modus === m}>
        <input type="radio" name="modus-{id}" value={m} bind:group={e.modus} />
        <span><strong>{T.konk.modi[m]}</strong><span class="leise">{T.konk.modiText[m]}</span></span>
      </label>
    {/each}
  </fieldset>

  <div class="raster feldraster">
    <div>
      <label for="bo-{id}">{T.konk.bestOf}</label>
      <select id="bo-{id}" bind:value={e.bestOf} disabled={gestartet}>
        {#each [1, 3, 5, 7] as b (b)}<option value={b as BestOf}>{T.konk.bestOfWahl[b]}</option>{/each}
      </select>
    </div>
    {#if rundenModus}
      <div>
        <div class="label-zeile"><label for="rn-{id}">{T.konk.runden}</label><Hilfe text={T.konk.rundenHilfe} /></div>
        <input id="rn-{id}" bind:value={runden} inputmode="numeric" placeholder={T.konk.rundenAuto(e.modus === 'kaiser' ? 7 : e.modus === 'cup' ? 6 : 4)} />
      </div>
    {/if}
    {#if schweizerArt}
      <div>
        <div class="label-zeile"><label for="fs-{id}">{T.konk.festeSaetze}</label><Hilfe text={T.konk.festeSaetzeHilfe} /></div>
        <select id="fs-{id}" bind:value={feste} disabled={gestartet} data-testid="feste-saetze">
          {#each ['normal', '2', '4'] as f (f)}<option value={f}>{T.konk.festeSaetzeWahl[f]}</option>{/each}
        </select>
      </div>
    {/if}
    <div>
      <div class="label-zeile"><label for="ei-{id}">{T.konk.eingabe}</label><Hilfe text={T.konk.eingabeHilfe} /></div>
      <select id="ei-{id}" bind:value={e.eingabe} disabled={gestartet}>
        {#each ['punkte', 'saetze'] as x (x)}<option value={x}>{T.konk.eingabeWahl[x]}</option>{/each}
      </select>
    </div>
    {#if mitVorrunde}
      <div>
        <label for="gg-{id}">{T.konk.gruppenGroesse}</label>
        <select id="gg-{id}" bind:value={e.gruppenGroesse} disabled={gestartet}>
          {#each [3, 4, 5, 6, 7, 8] as g (g)}<option value={g}>{g}</option>{/each}
        </select>
      </div>
      <div>
        {#if e.modus === 'gruppen_platz'}
          <div class="label-zeile"><label for="au-{id}">{T.konk.aufsteigerPlatz}</label><Hilfe text={T.konk.aufsteigerPlatzHilfe} /></div>
        {:else}
          <label for="au-{id}">{T.konk.aufsteiger}</label>
        {/if}
        <select id="au-{id}" bind:value={e.aufsteiger} disabled={endrundeGestartet} data-testid="aufsteiger">
          {#each [1, 2, 3, 4] as g (g)}<option value={g}>{g}</option>{/each}
        </select>
      </div>
    {/if}
  </div>

  {#if mitVorrunde}
    <fieldset class="endrunde" disabled={endrundeGestartet} data-testid="endrunde">
      <legend>{e.modus === 'gruppen_platz' ? T.konk.endrundeTitelPlatz : T.konk.endrundeTitel}<Hilfe text={T.konk.endrundeHilfe} /></legend>
      <div class="raster feldraster">
        <div>
          <label for="eb-{id}">{T.konk.endrundeBestOf}</label>
          <select id="eb-{id}" bind:value={erBestOf} data-testid="endrunde-bestof">
            <option value="">{T.konk.wieVorrunde}</option>
            {#each [1, 3, 5, 7] as b (b)}<option value={String(b)}>{T.konk.bestOfWahl[b]}</option>{/each}
          </select>
        </div>
        {#if e.art === 'mannschaft'}
          <div>
            <label for="es-{id}">{T.konk.endrundeSystem}</label>
            <select id="es-{id}" bind:value={erSystem} data-testid="endrunde-system">
              <option value="">{T.konk.wieVorrunde}</option>
              {#each SYSTEM_REIHE.filter((x) => x !== 'eigen') as sid (sid)}<option value={sid}>{SYSTEME[sid as Exclude<SystemId, 'eigen'>].name}</option>{/each}
            </select>
          </div>
        {/if}
      </div>
    </fieldset>
  {/if}

  {#if e.modus === 'gruppen_platz'}
    <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={e.vorrundeUebernehmen} disabled={endrundeGestartet} data-testid="vorrunde-uebernehmen" /> {T.konk.vorrundeUebernehmen}</label><Hilfe text={T.konk.vorrundeUebernehmenHilfe} /></div>
  {:else if e.modus === 'gruppen_ko'}
    <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={e.plaetze5bis8} disabled={endrundeGestartet} data-testid="plaetze-5-bis-8" /> {T.konk.plaetze5bis8}</label><Hilfe text={T.konk.plaetze5bis8Hilfe} /></div>
  {/if}

  {#if e.modus === 'schweizer'}
    <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={e.beschleunigt} disabled={gestartet} /> {T.konk.beschleunigt}</label><Hilfe text={T.konk.beschleunigtHilfe} /></div>
  {/if}
  {#if mitGruppen}
    <label for="we-{id}">{T.konk.wertung}</label>
    <select id="we-{id}" bind:value={e.wertung}>
      {#each ['dttb', 'ittf'] as w (w)}<option value={w}>{T.konk.wertungWahl[w]}</option>{/each}
    </select>
    <WertungInfo aktiv={e.wertung} />
    <div class="label-zeile"><label for="rz-{id}">{T.konk.rueckzug}</label><Hilfe text={T.konk.rueckzugHilfe} /></div>
    <select id="rz-{id}" bind:value={e.rueckzug}>
      {#each ['wo', 'hobby'] as w (w)}<option value={w}>{T.konk.rueckzugWahl[w]}</option>{/each}
    </select>
  {/if}
  <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={mitVorgabe} /> {T.konk.vorgabe}</label><Hilfe text={T.konk.vorgabeHilfe} /></div>
  {#if mitVorgabe}
    <div class="raster feldraster">
      <div>
        <label for="vj-{id}">{T.konk.vorgabeJe}</label>
        <select id="vj-{id}" bind:value={vorgabeJe}>
          {#each [25, 30, 40, 50, 75, 100] as w (w)}<option value={w}>{w}</option>{/each}
        </select>
      </div>
      <div>
        <label for="vm-{id}">{T.konk.vorgabeMax}</label>
        <select id="vm-{id}" bind:value={e.vorgabeMax}>
          {#each [3, 4, 5, 6, 7, 8, 9, 10] as w (w)}<option value={w}>{w}</option>{/each}
        </select>
      </div>
    </div>
    <p class="leise">{T.konk.vorgabeBeispiel(vorgabeJe, e.vorgabeMax)}</p>
  {/if}
  {#if einfachesKo}
    <label class="haken"><input type="checkbox" bind:checked={e.platz3} /> {T.konk.platz3}</label>
    <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={e.trostrunde} /> {T.konk.trostrunde}</label><Hilfe text={T.konk.trostrundeHilfe} /></div>
  {:else if e.modus === 'doppel_ko'}
    <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={e.finaleWiederholung} /> {T.konk.finaleWiederholung}</label><Hilfe text={T.konk.finaleWiederholungHilfe} /></div>
  {/if}

  {#if e.modus === 'gruppen_ko'}
    <h3>{T.konk.trennungTitel}<Hilfe text={T.konk.trennungHilfe} /></h3>
    <label for="kt-{id}">{T.konk.trennung}</label>
    <select id="kt-{id}" bind:value={e.klassenTrennung} disabled={gestartet}>
      {#each ['keine', 'klasse', 'ttr'] as w (w)}<option value={w}>{T.konk.trennungWahl[w]}</option>{/each}
    </select>
    {#if e.klassenTrennung === 'ttr'}
      <TtrGrenzenWahl bind:wert={ttrGrenzen} {id} disabled={gestartet} />
    {/if}
  {/if}

  <div class="raster feldraster">
    <div>
      <div class="label-zeile"><label for="sg-{id}">{T.konk.startgeld}</label><Hilfe text={T.konk.startgeldHilfe} /></div>
      <input id="sg-{id}" bind:value={startgeld} inputmode="decimal" placeholder="0,00" data-testid="startgeld" />
    </div>
    <div>
      <div class="label-zeile"><label for="mt-{id}">{T.konk.maxTeilnehmer}</label><Hilfe text={T.konk.maxTeilnehmerHilfe} /></div>
      <input id="mt-{id}" bind:value={maxTeilnehmer} inputmode="numeric" placeholder={T.konk.unbegrenzt} data-testid="max-teilnehmer" />
    </div>
  </div>
  {#if startgeld.trim() && centAus(startgeld)}
    <div class="label-zeile erm-schalter">
      <label class="haken-text"><input type="checkbox" bind:checked={erm.an} data-testid="erm-an" /> {T.konk.ermAn}</label>
      <Hilfe text={T.konk.ermHilfe} />
    </div>
    {#if erm.an}
      <div class="raster feldraster erm" data-testid="erm-felder">
        <div><label for="eb-{id}">{T.konk.ermBetrag}</label><input id="eb-{id}" bind:value={erm.betrag} inputmode="decimal" placeholder="0,00" data-testid="erm-betrag" /></div>
        <div><label for="ea-{id}">{T.konk.ermAb}</label><input id="ea-{id}" bind:value={erm.ab} inputmode="numeric" maxlength="4" data-testid="erm-ab" /></div>
        <div><label for="et-{id}">{T.konk.ermText}</label><input id="et-{id}" bind:value={erm.text} maxlength="20" placeholder="Jugend" data-testid="erm-text" /></div>
      </div>
    {/if}
  {/if}
  <details class="weitere">
    <summary>{T.konk.weitere}</summary>
    <div class="raster feldraster">
      <div>
        <label for="se-{id}">{T.konk.setzung}</label>
        <select id="se-{id}" bind:value={e.setzung} disabled={gestartet}>
          {#each ['ttr', 'manuell', 'keine'] as s (s)}<option value={s}>{T.konk.setzungWahl[s]}</option>{/each}
        </select>
      </div>
      <div>
        <div class="label-zeile"><label for="gs-{id}">{T.konk.gesetzte}</label><Hilfe text={T.konk.gesetzteHilfe} /></div>
        <input id="gs-{id}" bind:value={gesetzte} inputmode="numeric" placeholder={T.konk.gesetzteAuto} disabled={gestartet || e.setzung === 'keine'} />
      </div>
    </div>
    <label class="haken"><input type="checkbox" bind:checked={e.vereinstrennung} disabled={gestartet} /> {T.konk.vereine}</label>
    {#if mehrtaegig}
      <div class="label-zeile"><label for="tag-{id}">{T.konk.tag}</label><Hilfe text={T.konk.tagHilfe} /></div>
      <select id="tag-{id}" bind:value={e.tag} data-testid="konkurrenz-tag">
        {#each tage as tag (tag)}<option value={tag}>{datumAnzeige(tag)}</option>{/each}
      </select>
    {/if}
    <div class="label-zeile"><label for="bg-{id}">{T.konk.beginn}</label><Hilfe text={T.konk.beginnHilfe} /></div>
    <input id="bg-{id}" type="time" bind:value={beginn} class="zeit" />

    <h3>{T.konk.zulassung}</h3>
    <p class="leise">{T.konk.zulassungText}</p>
    <div class="raster feldraster">
      <div><label for="t1-{id}">{T.konk.ttrMin}</label><input id="t1-{id}" bind:value={zl.ttrMin} inputmode="numeric" /></div>
      <div><label for="t2-{id}">{T.konk.ttrMax}</label><input id="t2-{id}" bind:value={zl.ttrMax} inputmode="numeric" /></div>
      <div><label for="j1-{id}">{T.konk.jahrgangVon}</label><input id="j1-{id}" bind:value={zl.jahrgangVon} inputmode="numeric" /></div>
      <div><label for="j2-{id}">{T.konk.jahrgangBis}</label><input id="j2-{id}" bind:value={zl.jahrgangBis} inputmode="numeric" /></div>
    </div>
    <div class="haken-zeile"><label class="haken"><input type="checkbox" bind:checked={e.zulassung.nurHobby} /> {T.konk.nurHobby}</label><Hilfe text={T.konk.nurHobbyHilfe} /></div>
    <label for="kl-{id}">{T.konk.klassen}</label>
    <input id="kl-{id}" bind:value={klassen} placeholder={klassenStore.liste.length ? klassenStore.liste.slice(0, 3).join(', ') : 'Anfänger, Fortgeschritten'} list="klassen-vorschlag" />
    <datalist id="klassen-vorschlag">{#each klassenStore.liste as k (k)}<option value={k}></option>{/each}</datalist>
    <fieldset>
      <legend>{T.konk.geschlecht}</legend>
      <div class="reihe">
        {#each ['m', 'w', 'd'] as g (g)}
          <label class="haken"><input type="checkbox" value={g as Geschlecht} bind:group={e.zulassung.geschlecht} /> {T.tspieler.geschlechter[g]}</label>
        {/each}
      </div>
    </fieldset>

    <h3>{T.konk.veroeffTitel}<Hilfe text={T.einstellungen.veroeffText} /></h3>
    <select bind:value={veroeff} aria-label={T.konk.veroeffTitel}>
      {#each ['turnier', 'offen', 'verdeckt'] as w (w)}<option value={w}>{T.konk.veroeffWahl[w]}</option>{/each}
    </select>
  </details>

  {#if gestartet}<p class="leise">{T.konk.festNachStart}</p>{/if}
  {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
  <div class="reihe" style="margin-top:12px">
    <button class="ok" type="submit" disabled={sendet || !e.name.trim()}>{knopf}</button>
    <button type="button" class="zweit neutral" onclick={abbrechen}>{T.app.abbrechen}</button>
    {#if alsFavorit}<button type="submit" class="zweit ok" data-favorit="1" disabled={sendet || !e.name.trim()} data-testid="als-favorit">☆ {T.favoriten.speichern}</button>{/if}
  </div>
</form>

<style>
  .erm-schalter { margin-top: 8px; }
  .haken-text { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; margin: 0; }
  .haken-text input { width: 22px; height: 22px; min-height: 0; flex: none; }
  input.kuerzel { max-width: 9rem; text-transform: uppercase; }
  .raster { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; }
  @media (max-width: 480px) {
    .raster { grid-template-columns: 1fr; }
  }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; margin: 12px 0 6px; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .haken-zeile { display: flex; align-items: center; gap: 4px; }
  .haken-zeile .haken { margin: 6px 0; }
  .weitere { margin-top: 16px; }
  .arten { gap: 8px; }
  .arten .wahl { flex: 1 1 0; justify-content: center; padding: 10px 8px; margin: 0; }
  legend { display: flex; align-items: center; }
  .weitere summary { font-size: 1rem; }
  h3 { margin-top: 16px; }
  .zeit { max-width: 10rem; }
  .mannschaft textarea { width: 100%; }
  .staerke { align-items: flex-end; }
  .klein-feld { flex: 1 1 8rem; margin: 0; font-weight: 400; }
  .fett { font-weight: 600; }
</style>
