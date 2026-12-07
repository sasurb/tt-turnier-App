<script lang="ts">
  /**
   * Fragebogen für interessierte Turnierleitungen (öffentlich, ohne Anmeldung).
   *   #/umfrage            Fragebogen
   *   #/umfrage/kontakt    nur Kontaktformular (Testzugang / Infos)
   * Antworten und Kontaktwunsch gehen in getrennten Anfragen an den Server (nicht verknüpfbar).
   * Der Zwischenstand bleibt auf dem Gerät (GPT-Speicher), bis abgeschickt wird.
   */
  import { onMount, tick } from 'svelte';
  import {
    UMFRAGE,
    KERN,
    MAX_FREI,
    MAX_TEXT,
    abschnittSichtbar,
    aufbereiten,
    fragenSichtbar,
    waehlen,
    type UmfrageAbschnitt,
    type UmfrageFrage,
    type UmfrageInfo,
    type UmfrageTeil,
    type UmfrageTexte,
    type UmfrageWahl,
  } from '@shared/umfrage';
  import { T } from '../texte';
  import { linkZu } from '../router.svelte';
  import { api } from '../dienste';
  import { app, fehlerText } from '../app.svelte';
  import { BETREIBER } from '../rechtliches';
  import { gptLocalStorage } from '../gptSpeicher';
  import Hilfe from './Hilfe.svelte';

  let { nurKontakt = false }: { nurKontakt?: boolean } = $props();

  const ENTWURF = 'umfrage.entwurf';
  const GESENDET = 'umfrage.gesendet';
  /** Startzeitpunkt vom Server gilt 30 Tage; etwas vorher erneuern */
  const BEGINN_MAX_TAGE = 25;

  interface Entwurf {
    fassung: string;
    beginn: string;
    wahl: UmfrageWahl;
    texte: UmfrageTexte;
    schritt: number;
  }

  let info = $state<UmfrageInfo | null>(null);
  let ladeFehler = $state(false);
  let wahl = $state<UmfrageWahl>({});
  let texte = $state<UmfrageTexte>({});
  /** 0 = Einleitung, 1… = sichtbare Abschnitte, -1 = abgeschickt */
  let schritt = $state(0);
  let beginn = $state('');
  let entwurfDa = $state(false);
  let schonGesendet = $state(false);
  let website = $state('');
  let fehler = $state('');
  let laeuft = $state(false);
  let titel: HTMLHeadingElement | undefined = $state();

  const abschnitte = $derived(UMFRAGE.abschnitte.filter((a) => a.id === KERN || abschnittSichtbar(a, wahl)));
  const aktuell = $derived<UmfrageAbschnitt | null>(schritt >= 1 ? (abschnitte[schritt - 1] ?? null) : null);
  const istKern = $derived(aktuell?.id === KERN);
  const istLetzter = $derived(schritt === abschnitte.length);

  function lesen<W>(schluessel: string): W | null {
    try {
      const t = gptLocalStorage.getItem(schluessel);
      return t ? (JSON.parse(t) as W) : null;
    } catch {
      return null;
    }
  }
  function schreiben(schluessel: string, wert: unknown) {
    try {
      if (wert === null) gptLocalStorage.removeItem(schluessel);
      else gptLocalStorage.setItem(schluessel, JSON.stringify(wert));
    } catch {
      /* privater Modus: dann eben ohne Zwischenstand */
    }
  }

  function beginnAlter(b: string): number {
    const ts = Number(b.split('.')[0]);
    return Number.isFinite(ts) ? Date.now() / 1000 - ts : Infinity;
  }

  async function laden() {
    ladeFehler = false;
    try {
      info = await api.umfrageInfo();
    } catch {
      ladeFehler = true;
      return;
    }
    schonGesendet = lesen<string>(GESENDET) === info.fassung;
    const e = lesen<Entwurf>(ENTWURF);
    if (e && e.fassung === info.fassung && typeof e.wahl === 'object' && typeof e.texte === 'object') {
      entwurfDa = Object.keys(e.wahl).length > 0 || Object.keys(e.texte).length > 0;
      wahl = e.wahl;
      texte = e.texte;
      beginn = beginnAlter(e.beginn) < BEGINN_MAX_TAGE * 86400 ? e.beginn : info.beginn;
      schritt = 0;
    } else {
      beginn = info.beginn;
    }
  }
  onMount(laden);

  // Zwischenstand bei jeder Änderung sichern
  $effect(() => {
    if (!info || schritt < 0) return;
    const e: Entwurf = { fassung: info.fassung, beginn, wahl: $state.snapshot(wahl), texte: $state.snapshot(texte), schritt };
    schreiben(ENTWURF, e);
  });

  function neuBeginnen() {
    wahl = {};
    texte = {};
    entwurfDa = false;
    if (info) beginn = info.beginn;
    void gehe(1);
  }

  async function gehe(n: number) {
    fehler = '';
    schritt = Math.max(0, Math.min(n, abschnitte.length));
    await tick();
    titel?.focus();
    window.scrollTo({ top: 0 });
  }

  function antippen(f: UmfrageFrage, option: string) {
    wahl = { ...wahl, [f.id]: waehlen(f, wahl[f.id] ?? [], option) };
  }

  function gewaehlt(f: UmfrageFrage, option: string): boolean {
    return wahl[f.id]?.includes(option) ?? false;
  }

  function voll(f: UmfrageFrage): boolean {
    if (f.typ !== 'mehrere' || !f.max) return false;
    return (wahl[f.id] ?? []).filter((x) => !f.optionen?.find((o) => o.id === x)?.exklusiv).length >= f.max;
  }

  function art(f: UmfrageFrage): string {
    if (f.typ === 'eine') return T.umfrage.eine;
    if (f.max) return T.umfrage.bisZu(f.max);
    return T.umfrage.mehrere;
  }

  async function absenden(teil: UmfrageTeil) {
    if (!info) return;
    const daten = aufbereiten($state.snapshot(wahl), $state.snapshot(texte), teil);
    if (Object.keys(daten.wahl).length === 0 && Object.keys(daten.texte).length === 0) {
      fehler = T.umfrage.leer;
      return;
    }
    fehler = '';
    laeuft = true;
    try {
      await api.umfrageSenden({ beginn, fassung: info.fassung, teil, website, ...daten });
      schreiben(ENTWURF, null);
      schreiben(GESENDET, info.fassung);
      schritt = -1;
      await tick();
      titel?.focus();
      window.scrollTo({ top: 0 });
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laeuft = false;
    }
  }

  /* ---------- Kontaktformular (getrennt) ---------- */
  let kTest = $state(false);
  let kInfo = $state(false);
  let kRueck = $state(false);
  let kEmail = $state('');
  let kName = $state('');
  let kVerein = $state('');
  let kDatenschutz = $state(false);
  let kWebsite = $state('');
  let kFehler = $state('');
  let kLaeuft = $state(false);
  let kFertig = $state(false);
  const kWunsch = $derived(kTest || kInfo || kRueck);

  async function kontaktSenden(e: SubmitEvent) {
    e.preventDefault();
    kFehler = '';
    kLaeuft = true;
    try {
      await api.umfrageKontakt({ email: kEmail.trim(), name: kName.trim(), verein: kVerein.trim(), test: kTest, info: kInfo, rueckfragen: kRueck, datenschutz: kDatenschutz, alter: kDatenschutz, website: kWebsite });
      kFertig = true;
    } catch (x) {
      kFehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      kLaeuft = false;
    }
  }
</script>

{#snippet kontakt(mitTitel: boolean)}
  <section class="karte" data-testid="umfrage-kontakt">
    {#if mitTitel}<h2>{T.umfrage.kontaktTitel}</h2>{/if}
    {#if !info?.kontakt}
      <!-- Nur erreichbar über einen alten Link: Ersatzweg nennen, der wirklich funktioniert -->
      <p class="leise" data-testid="umfrage-kontakt-aus">
        {T.umfrage.kontaktAus}
        {#if app.server.art === 'bereit' && app.server.info.kontaktformular}
          {T.umfrage.kontaktAusFormular} <a href={linkZu('kontakt')}>{T.fuss.kontakt}</a>
        {:else if BETREIBER.mail}
          {T.umfrage.kontaktAusMail} <a href={'mailto:' + BETREIBER.mail}>{BETREIBER.mail}</a>
        {:else}
          {T.umfrage.kontaktAusImpressum} <a href={linkZu('impressum')}>{T.fuss.impressum}</a>
        {/if}
      </p>
    {:else if kFertig}
      <div class="meldung ok" role="status" data-testid="umfrage-kontakt-fertig">{T.umfrage.kontaktGesendet}</div>
    {:else}
      <p class="leise">{T.umfrage.kontaktText}</p>
      <form onsubmit={kontaktSenden}>
        <label class="haken"><input type="checkbox" bind:checked={kTest} data-testid="umfrage-wunsch-test" /> {T.umfrage.wunschTest}</label>
        <label class="haken"><input type="checkbox" bind:checked={kInfo} data-testid="umfrage-wunsch-info" /> {T.umfrage.wunschInfo}</label>
        <label class="haken"><input type="checkbox" bind:checked={kRueck} data-testid="umfrage-wunsch-rueckfragen" /> {T.umfrage.wunschRueckfragen}</label>
        {#if kWunsch}
          <label for="uk-mail">{T.umfrage.email}</label>
          <input id="uk-mail" type="email" bind:value={kEmail} autocomplete="email" maxlength="190" required data-testid="umfrage-email" />
          <label for="uk-name">{T.umfrage.name}</label>
          <input id="uk-name" bind:value={kName} autocomplete="name" maxlength="120" />
          <label for="uk-verein">{T.umfrage.verein}</label>
          <input id="uk-verein" bind:value={kVerein} autocomplete="organization" maxlength="160" />
          <label class="haken"><input type="checkbox" bind:checked={kDatenschutz} data-testid="umfrage-datenschutz" /> <span>{T.umfrage.datenschutz} <a href={linkZu('datenschutz')} target="_blank" rel="noopener">{T.umfrage.datenschutzLink}</a></span></label>
          <div class="fang" aria-hidden="true"><label for="uk-w">Website</label><input id="uk-w" bind:value={kWebsite} tabindex="-1" autocomplete="off" /></div>
          {#if kFehler}<div class="meldung fehler" role="alert">{kFehler}</div>{/if}
          <button type="submit" class="breit ok" disabled={kLaeuft || !kEmail.includes('@') || !kDatenschutz} data-testid="umfrage-kontakt-senden">
            {kLaeuft ? T.umfrage.sende : T.umfrage.kontaktSenden}
          </button>
        {/if}
      </form>
    {/if}
  </section>
{/snippet}

<div class="umfrage" data-testid="umfrage">
  {#if ladeFehler}
    <h1>{T.umfrage.titel}</h1>
    <div class="meldung fehler" role="alert" data-testid="umfrage-fehlt">{T.umfrage.nichtVerfuegbar}</div>
    <button class="zweit" onclick={laden}>{T.umfrage.erneut}</button>
  {:else if !info}
    <h1>{T.umfrage.titel}</h1>
    <p class="leise">{T.app.laden}</p>
  {:else if nurKontakt}
    <h1 tabindex="-1" bind:this={titel}>{T.umfrage.kontaktTitel}</h1>
    {@render kontakt(false)}
    <p><a href={linkZu('umfrage')}>{T.umfrage.titel}</a></p>
  {:else if schritt === -1}
    <h1 tabindex="-1" bind:this={titel} data-testid="umfrage-danke">{T.umfrage.danke}</h1>
    <div class="meldung ok" role="status">{T.umfrage.dankeText}</div>
    {#if info.kontakt}{@render kontakt(true)}{/if}
  {:else if schritt === 0}
    <h1 tabindex="-1" bind:this={titel}>{T.umfrage.titel}</h1>
    <section class="karte einleitung">
      <p>{T.umfrage.einleitung}</p>
      <p>{T.umfrage.dauer}</p>
      <p>{T.umfrage.anonym} <a href={linkZu('datenschutz')}>{T.umfrage.datenschutzLink}</a></p>
      {#if info.kontakt}<p class="leise">{T.umfrage.kontaktHinweis}</p>{/if}
      {#if schonGesendet}<div class="meldung ok" role="status" data-testid="umfrage-schon">{T.umfrage.schonGesendet}</div>{/if}
      {#if entwurfDa}
        <button class="breit ok" onclick={() => gehe(1)} data-testid="umfrage-fortsetzen">{T.umfrage.fortsetzen}</button>
        <button class="breit zweit neutral" onclick={neuBeginnen} data-testid="umfrage-neu">{T.umfrage.neuBeginnen}</button>
      {:else}
        <button class="breit ok" onclick={() => gehe(1)} data-testid="umfrage-start">{schonGesendet ? T.umfrage.nochmal : T.umfrage.los}</button>
      {/if}
      <p class="leise klein">{T.umfrage.gespeichert}</p>
    </section>
    {#if info.kontakt}
      <p class="leise">{T.umfrage.nurKontakt} <a href={linkZu('umfrage/kontakt')} data-testid="umfrage-nur-kontakt">{T.umfrage.nurKontaktLink}</a></p>
    {/if}
  {:else if aktuell}
    <div class="fortschritt" aria-hidden="true"><span style:width={`${(schritt / abschnitte.length) * 100}%`}></span></div>
    <p class="leise klein" data-testid="umfrage-schritt">{T.umfrage.abschnitt(schritt, abschnitte.length)}</p>
    <h1 tabindex="-1" bind:this={titel} data-testid="umfrage-titel">{aktuell.titel}</h1>
    {#if aktuell.hinweis}<p class="leise">{aktuell.hinweis}</p>{/if}

    {#each fragenSichtbar(aktuell, wahl) as f (f.id)}
      <fieldset class="karte frage" data-testid={`frage-${f.id}`}>
        <legend>
          <span class="frage-text">{f.text}</span>
          {#if f.typ !== 'text'}<span class="art">({art(f)})</span>{/if}
        </legend>
        {#if f.typ === 'text'}
          <textarea bind:value={texte[f.id]} maxlength={MAX_TEXT} placeholder={T.umfrage.textPlatzhalter} aria-label={f.text} data-testid={`text-${f.id}`}></textarea>
          <p class="leise klein">{T.umfrage.keineNamen} · {T.umfrage.zeichen(texte[f.id]?.length ?? 0, MAX_TEXT)}</p>
        {:else}
          <div class="optionen">
            {#each f.optionen ?? [] as o (o.id)}
              {@const an = gewaehlt(f, o.id)}
              <label class="option" class:an class:gesperrt={!an && voll(f)}>
                <input
                  type={f.typ === 'eine' ? 'radio' : 'checkbox'}
                  name={`f-${f.id}`}
                  checked={an}
                  disabled={!an && voll(f)}
                  onchange={(e) => { antippen(f, o.id); e.currentTarget.checked = gewaehlt(f, o.id); }}
                  data-testid={`opt-${f.id}-${o.id}`}
                />
                <span>{o.text}</span>
              </label>
              {#if o.frei && an}
                <input
                  class="frei"
                  bind:value={texte[`${f.id}.${o.id}`]}
                  maxlength={MAX_FREI}
                  placeholder={T.umfrage.freiText}
                  aria-label={`${f.text} – ${o.text}`}
                  data-testid={`frei-${f.id}-${o.id}`}
                />
              {/if}
            {/each}
          </div>
        {/if}
      </fieldset>
    {/each}

    <div class="fang" aria-hidden="true"><label for="uw">Website</label><input id="uw" bind:value={website} tabindex="-1" autocomplete="off" /></div>
    {#if fehler}<div class="meldung fehler" role="alert" data-testid="umfrage-fehler">{fehler}</div>{/if}

    <div class="leiste">
      {#if istKern}
        <button class="breit ok" onclick={() => gehe(schritt + 1)} disabled={laeuft} data-testid="umfrage-ausfuehrlich">{T.umfrage.ausfuehrlich}</button>
        <div class="mit-hilfe">
          <button class="breit zweit ok" onclick={() => absenden('kern')} disabled={laeuft} data-testid="umfrage-kern-absenden">
            {laeuft ? T.umfrage.sende : T.umfrage.kernAbsenden}
          </button>
          <Hilfe text={T.umfrage.kernAbsendenHilfe} />
        </div>
      {:else if istLetzter}
        <button class="breit ok" onclick={() => absenden('voll')} disabled={laeuft} data-testid="umfrage-absenden">
          {laeuft ? T.umfrage.sende : T.umfrage.absenden}
        </button>
      {:else}
        <button class="breit ok" onclick={() => gehe(schritt + 1)} data-testid="umfrage-weiter">{T.umfrage.weiter}</button>
      {/if}
      <button class="breit zweit neutral" onclick={() => gehe(schritt - 1)} disabled={laeuft} data-testid="umfrage-zurueck">{T.umfrage.zurueck}</button>
    </div>
  {/if}
</div>

<style>
  .umfrage { max-width: 44rem; margin: 0 auto; }
  h1:focus { outline: none; }
  .einleitung p { margin: 0 0 12px; }
  .einleitung button { margin-top: 8px; }
  .klein { font-size: 0.9rem; }
  .fortschritt { height: 8px; border-radius: 4px; background: var(--linie); overflow: hidden; margin: 4px 0 6px; }
  .fortschritt span { display: block; height: 100%; background: var(--k-ok); border-radius: 4px; transition: width 0.2s; }
  fieldset.frage { margin: 0 0 var(--abstand); padding: var(--abstand); }
  legend { float: left; width: 100%; padding: 0; margin: 0 0 10px; font-weight: 700; font-size: 1.05rem; line-height: 1.3; }
  legend + * { clear: both; }
  .art { font-weight: 400; color: var(--leise); font-size: 0.92rem; margin-left: 6px; white-space: nowrap; }
  .optionen { display: grid; gap: 8px; }
  @media (min-width: 700px) { .optionen { grid-template-columns: 1fr 1fr; } .optionen .frei { grid-column: 1 / -1; } }
  .option {
    display: flex; gap: 12px; align-items: center; margin: 0; min-height: 48px; padding: 8px 12px;
    border: 2px solid var(--linie); border-radius: 10px; background: var(--flaeche); font-weight: 500; cursor: pointer;
  }
  .option.an { border-color: var(--k-primaer); background: color-mix(in srgb, var(--k-primaer) 10%, var(--flaeche)); }
  .option.gesperrt { opacity: 0.55; cursor: not-allowed; }
  .option input { width: 22px; height: 22px; min-height: 0; flex: none; margin: 0; accent-color: var(--k-primaer); }
  .frei { margin: 0 0 4px; }
  textarea { width: 100%; }
  .leiste { display: grid; gap: 10px; margin: 8px 0 24px; }
  @media (min-width: 700px) { .leiste { grid-template-columns: 1fr 1fr; } .leiste > :last-child { order: -1; } }
  .mit-hilfe { display: flex; gap: 8px; align-items: center; }
  .fang { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
</style>
