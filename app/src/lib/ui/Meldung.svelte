<script lang="ts">
  import Einstufung from './Einstufung.svelte';
  import { onMount } from 'svelte';
  import type { AnmeldungInfo, AnmeldungKonkurrenz, AnmeldungStand } from '@shared/protokoll';
  import { T } from '../texte';
  import { api, serverPruefen } from '../dienste';
  import { fehlerText } from '../app.svelte';
  import { gehe, linkZu, zurueck } from '../router.svelte';
  import { euro } from '../engine/modell';
  import { giroCode, ibanAnzeige } from '../engine/girocode';
  import Hilfe from './Hilfe.svelte';
  import QrCode from './turnier/QrCode.svelte';
  import GruppenMeldung from './GruppenMeldung.svelte';
  import { vereinsVorschlaege } from '../vereine';
  import { tick } from 'svelte';
  import MeldeKarten from './MeldeKarten.svelte';
  import Symbol from './Symbol.svelte';
  import { konkurrenzenFuerWeg, wegeDesTurniers, type Meldeweg } from './meldewege';
  import { mitErmaessigung, startgeldFuer, startgeldText } from '../engine/startgeld';

  /**
   * Öffentliche Online-Anmeldung zu einem Turnier (#/meldung/<turnier>) und – mit dem Schlüssel aus
   * der Mail (#/meldung/<turnier>/<schlüssel>) – Bestätigung, Stand, Startgeld mit GiroCode und Abmelden.
   */
  let { turnier, schluessel = null, modus = null }: { turnier: string; schluessel?: string | null; modus?: 'einzel' | 'gruppe' | null } = $props();

  let laedt = $state(true);
  let fehler = $state('');
  let info = $state<AnmeldungInfo | null>(null);
  let stand = $state<AnmeldungStand | null>(null);
  let gesendet = $state(false);
  let sendet = $state(false);
  let abgemeldet = $state(false);

  let f = $state({ vorname: '', nachname: '', verein: '', email: '', ttr: '', klasse: '', geschlecht: '', jahrgang: '' });
  let wahl = $state<Record<string, { an: boolean }>>({});
  /** Ab 08.12.2026: Doppel – eine Partnerin bzw. ein Partner für alle gewählten Doppel/Mixed */
  let partner = $state({ name: '', email: '' });
  /** Q-TTR vorhanden (ja) oder Einstufung mit 4 Fragen (nein) */
  let hatTtr = $state<'ja' | 'nein' | ''>('');
  /** Ab 0.17 (Frage 8C): online nur ab 18 */
  let volljaehrig = $state(false);
  let datenschutz = $state(false);
  /** Ab 0.18: Ankündigungen künftiger Turniere (Verteiler der Sparte) */
  /** Ab 09.12.2026: Aufnahme in den Spielerpool des Veranstalters (ersetzt „Verteiler“ und „E-Mail länger behalten“) */
  let pool = $state(false);
  let emailGeloescht = $state(false);
  let website = $state(''); // Fangfeld für Bots
  /** Ab 08.12.2026: Meldeweg – allein, als Doppel oder als Mannschaftsführer/in (Sammelmeldung) */
  let weg = $state<Meldeweg | null>(null);
  const wege = $derived(info ? wegeDesTurniers(info) : { allein: false, doppel: false, mannschaft: false });
  /** Doppel ohne Mailversand läuft über die Sammelmeldung (die Partnerin bzw. der Partner kann nicht per Mail bestätigen) */
  const sammel = $derived(weg === 'mannschaft' || (weg === 'doppel' && info?.mail === false));
  /** Konkurrenzen des gewählten Weges (allein bzw. als Doppel) */
  const angeboten = $derived(info && (weg === 'allein' || weg === 'doppel') ? konkurrenzenFuerWeg(info, weg) : []);

  const pflicht = $derived(new Set(info?.einstellungen.angaben ?? []));
  const datum = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const gewaehlt = $derived(Object.entries(wahl).filter(([id, w]) => w.an && angeboten.some((k) => k.id === id)));
  const gewaehlteK = $derived(angeboten.filter((k) => wahl[k.id]?.an));
  const emailGut = (t: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.trim());
  /** Jahrgang freiwillig fürs ermäßigte Startgeld (nur wenn eine angebotene Konkurrenz eins hat und er nicht Pflicht ist) */
  const jahrgangFreiwillig = $derived(!pflicht.has('jahrgang') && mitErmaessigung(gewaehlteK));
  const jahrgangZahl = $derived(/^\d{4}$/.test(f.jahrgang.trim()) ? Number(f.jahrgang.trim()) : null);
  const vorschau = $derived(gewaehlteK.reduce((s, k) => s + startgeldFuer(k, jahrgangZahl), 0));
  const vollstaendig = $derived(
    !!f.vorname.trim() &&
      !!f.nachname.trim() &&
      (info?.mail === false ? !f.email.trim() || emailGut(f.email) : emailGut(f.email)) &&
      gewaehlt.length > 0 &&
      datenschutz &&
      volljaehrig &&
      (weg !== 'doppel' || (partner.name.trim().length >= 3 && emailGut(partner.email) && partner.email.trim().toLowerCase() !== f.email.trim().toLowerCase())) &&
      (!jahrgangFreiwillig || f.jahrgang.trim() === '' || jahrgangZahl !== null) &&
      (!pflicht.has('ttr') || (hatTtr !== '' && f.ttr !== '')) &&
      (!pflicht.has('klasse') || !!f.klasse.trim()) &&
      (!pflicht.has('geschlecht') || !!f.geschlecht) &&
      (!pflicht.has('jahrgang') || f.jahrgang !== ''),
  );
  const giro = $derived(
    stand?.bank && stand.startgeld > 0 ? giroCode({ empfaenger: stand.bank.empfaenger, iban: stand.bank.iban, bic: stand.bank.bic, betrag: stand.startgeld, zweck: stand.zweck }) : null,
  );

  onMount(async () => {
    try {
      const s = await serverPruefen();
      if (s.art !== 'bereit') throw new Error(T.start.keinServer);
      // Nur ansehen – bestätigt wird per Knopf (Mail-Scanner öffnen Links, ohne dass jemand zustimmt)
      if (schluessel) stand = await api.anmeldungStand(turnier, schluessel);
      else {
        const a = await api.anmeldungInfo(turnier);
        info = { ...a, einstellungen: { ...a.einstellungen, konkurrenzen: a.einstellungen.konkurrenzen.filter(k => k.freigegeben !== false) } };
        wahl = Object.fromEntries(info.einstellungen.konkurrenzen.map((k) => [k.id, { an: info!.einstellungen.konkurrenzen.length === 1 }]));
        const w = wegeDesTurniers(info);
        const offen = (Object.keys(w) as Meldeweg[]).filter((x) => w[x]);
        if (modus === 'gruppe' && w.mannschaft) weg = 'mannschaft';
        else if (modus === 'einzel' && w.allein) weg = 'allein';
        else if (offen.length === 1) weg = offen[0]!;
      }
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laedt = false;
    }
  });

  /**
   * Meldeweg wählen (Kachel oben oder Knopf auf einer Karte). Ab 09.12.2026 ohne Sprung: Das Formular erscheint
   * direkt unter den Kacheln an der Stelle der Karten. Nur wenn es dabei oberhalb des sichtbaren Bereichs landet
   * (Knopf auf einer weiter unten liegenden Karte), rollt die Seite ohne Animation an seinen Anfang.
   */
  async function wegWaehlen(w: Meldeweg, konkurrenz: string | null = null) {
    weg = w;
    fehler = '';
    if (konkurrenz && w !== 'mannschaft' && wahl[konkurrenz]) wahl[konkurrenz]!.an = true;
    vorwahl = konkurrenz;
    await tick();
    const ziel = document.getElementById('meldeformular');
    if (konkurrenz && ziel && ziel.getBoundingClientRect().top < 0) ziel.scrollIntoView({ block: 'start' });
  }
  /** Ab 09.12.2026: Kurzbeschreibung einer Konkurrenz im Formular (Termin, Spielsystem, Zulassung) */
  function beschreibung(k: AnmeldungKonkurrenz): string {
    const teile: string[] = [];
    const tag = datum(k.tag ?? info?.turnier.datum ?? null);
    if (tag) teile.push(tag);
    if (k.beginn) teile.push(T.meldung.karten.ab(k.beginn));
    if (k.modus && Object.hasOwn(T.konk.modi, k.modus)) teile.push(T.konk.modi[k.modus]!);
    const z = k.zulassung;
    if (z) {
      if (z.ttrMin !== null || z.ttrMax !== null) teile.push(T.meldung.karten.ttr(z.ttrMin, z.ttrMax));
      if (z.jahrgangVon !== null || z.jahrgangBis !== null) teile.push(T.meldung.karten.jahrgang(z.jahrgangVon, z.jahrgangBis));
      if (z.geschlecht.length) teile.push(T.meldung.karten.nur(z.geschlecht.map((g: string) => T.meldung.karten.geschlecht[g] ?? g).join(', ')));
      if (z.nurHobby) teile.push(T.meldung.karten.hobby);
    }
    return teile.join(' · ');
  }
  /** Konkurrenz, von deren Karte aus die Sammelmeldung geöffnet wurde (dort vorausgewählt) */
  let vorwahl = $state<string | null>(null);

  function frei(id: string): string {
    const k = info!.einstellungen.konkurrenzen.find((x) => x.id === id)!;
    const b = info!.belegung[id] ?? { plaetze: 0, warteliste: 0 };
    if (k.max === null) return T.meldung.unbegrenzt;
    const n = k.max - b.plaetze;
    return n > 0 && b.warteliste === 0 ? T.meldung.frei(n) : T.meldung.voll;
  }

  async function senden(e: SubmitEvent) {
    e.preventDefault();
    if (!vollstaendig) {
      fehler = T.meldung.fehlt;
      return;
    }
    sendet = true;
    fehler = '';
    try {
      const zahl = (t: string) => (t.trim() === '' ? null : Number(t));
      const antwort = await api.anmeldungSenden({
        turnier,
        vorname: f.vorname.trim(),
        nachname: f.nachname.trim(),
        verein: f.verein.trim(),
        email: f.email.trim(),
        ttr: pflicht.has('ttr') ? zahl(f.ttr) : null,
        ...(pflicht.has('ttr') && hatTtr === 'nein' ? { ttrGeschaetzt: true } : {}),
        klasse: pflicht.has('klasse') ? f.klasse.trim() || null : null,
        geschlecht: pflicht.has('geschlecht') ? ((f.geschlecht || null) as 'm' | 'w' | 'd' | null) : null,
        jahrgang: pflicht.has('jahrgang') || jahrgangFreiwillig ? zahl(f.jahrgang) : null,
        konkurrenzen: gewaehlt.map(([id]) => ({ id, ...(weg === 'doppel' ? { partner: partner.name.trim(), partnerEmail: partner.email.trim() } : {}) })),
        volljaehrig,
        datenschutz,
        ...(f.email.trim() && pool ? { pool: true } : {}),
        website,
      });
      if (antwort.schluessel) { gehe(`meldung/${turnier}/${antwort.schluessel}`); return; }
      gesendet = true;
      scrollTo(0, 0);
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }

  async function emailLoeschen() {
    if (!schluessel || sendet || !confirm('Die E-Mail-Adresse für dieses Turnier löschen? Deine Anmeldung bleibt bestehen.')) return;
    sendet = true;
    fehler = '';
    try {
      stand = await api.anmeldungEmailLoeschen(turnier, schluessel);
      emailGeloescht = true;
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }

  async function bestaetigen() {
    if (!schluessel) return;
    sendet = true;
    fehler = '';
    try {
      stand = await api.anmeldungBestaetigen(turnier, schluessel);
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }
  // Jahrgang unter 18: Hinweis statt Absenden (Minderjährige meldet der Verein bzw. eine Mannschaftsleitung)
  const zuJung = $derived(f.jahrgang.length === 4 && Number.isInteger(Number(f.jahrgang)) && new Date().getFullYear() - Number(f.jahrgang) < 18);

  /* Ab 0.24: Gruppenanmeldung über den Link ändern */
  let aendernOffen = $state(false);
  let aendernInfo = $state<AnmeldungInfo | null>(null);
  let geaendert = $state(false);
  async function aendernStarten() {
    fehler = '';
    try {
      aendernInfo ??= await api.anmeldungInfo(turnier);
      aendernOffen = true;
      geaendert = false;
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    }
  }

  async function abmelden(konkurrenz?: string) {
    if (!schluessel || !confirm(T.meldung.abmeldenFrage)) return;
    sendet = true;
    try {
      stand = await api.anmeldungAbmelden(turnier, schluessel, konkurrenz);
      abgemeldet = true;
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }
</script>

<h1>{stand?.turnier.name ?? info?.turnier.name ?? T.meldung.titel}</h1>
{#if laedt}
  <p class="leise">{T.meldung.laden}</p>
{:else if stand}
  <div class="schmal">
  {#if stand.turnier.datum}<p class="leise">{datum(stand.turnier.datum)}</p>{/if}
  {#if !stand.bestaetigt}
    <div class="meldung info" role="status">{stand.hatMail === false ? T.meldung.eingegangenOhneMail : T.meldung.bitteBestaetigen}</div>
    {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
    <button class="breit ok" disabled={sendet} onclick={bestaetigen} data-testid="meldung-jetzt-bestaetigen">{T.meldung.jetztBestaetigen}</button>
  {:else}
    <div class="meldung ok" role="status" data-testid="meldung-bestaetigt">{abgemeldet ? T.meldung.abgemeldetText : T.meldung.bestaetigt}</div>
  {/if}
  {#if stand.bestaetigt && fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
  <section class="karte">
    <h2>{T.meldung.stand}</h2>
    <p><strong>{stand.vorname} {stand.nachname}</strong></p>
    <ul class="liste" data-testid="meldung-stand">
      {#each stand.konkurrenzen as k, i (`${k.id}-${i}`)}
        <li class="reihe zwischen">
          <span class="wachsen">{k.name}{#if k.partner} <span class="leise">({T.meldung.mit(k.partner)}{k.partnerStatus ? ` · ${T.meldung.partnerStatus[k.partnerStatus]}` : ''})</span>{/if}: <strong class="st-{k.status}">{k.status === null ? T.meldung.unbestaetigt : k.status === 'platz' ? T.meldung.platzSicher : k.status === 'warteliste' ? T.meldung.warteliste(k.position) : T.meldung.abgemeldet}</strong></span>
          {#if stand.bestaetigt && stand.abmeldbar && k.status !== 'abgemeldet' && stand.konkurrenzen.filter((x) => x.status !== 'abgemeldet').length > 1}
            <button class="klein gefahr" disabled={sendet} onclick={() => abmelden(k.id)}>{T.meldung.abmelden}</button>
          {/if}
        </li>
      {/each}
    </ul>
    {#if !stand.bestaetigt}
      <!-- erst bestätigen -->
    {:else if stand.abmeldbar && stand.konkurrenzen.some((x) => x.status !== 'abgemeldet')}
      <div class="reihe">
        {#if stand.aenderbar && stand.gruppeDaten && !aendernOffen}
          <button class="ok" onclick={aendernStarten} data-testid="meldung-aendern">{T.meldung.gruppe.aendern}</button>
        {/if}
        <button class="gefahr" disabled={sendet} onclick={() => abmelden()} data-testid="meldung-abmelden">{T.meldung.abmeldenAlle}</button>
      </div>
      {#if geaendert}<p class="meldung ok" role="status" data-testid="meldung-geaendert">{T.meldung.gruppe.geaendert}</p>{/if}
    {:else if !stand.abmeldbar}
      <p class="leise">{T.meldung.nichtAbmeldbar}</p>
    {/if}
  </section>
  {#if aendernOffen && aendernInfo && stand.gruppeDaten && schluessel}
    <h2>{T.meldung.gruppe.aendern}</h2>
    <GruppenMeldung info={aendernInfo} {turnier} vorher={stand.gruppeDaten} {schluessel} leitungName={{ vorname: stand.vorname, nachname: stand.nachname }}
      gesendet={(neu) => { if (neu) stand = neu; aendernOffen = false; geaendert = true; scrollTo(0, 0); }} />
    <button class="zweit neutral" onclick={() => (aendernOffen = false)}>{T.app.abbrechen}</button>
  {/if}
  {#if stand.startgeld > 0}
    <section class="karte">
      <h2>{T.meldung.startgeldSumme(euro(stand.startgeld))}</h2>
      {#if stand.bank}
        <p>{T.meldung.ueberweisung}: {stand.bank.empfaenger}<br />IBAN {ibanAnzeige(stand.bank.iban)}{#if stand.bank.bic}<br />BIC {stand.bank.bic}{/if}<br />{stand.zweck}</p>
        {#if giro}
          <p class="leise">{T.kasse.giroCodeText}</p>
          <QrCode text={giro} groesse={200} label={T.kasse.giroCode} />
        {/if}
      {:else}
        <p>{T.meldung.kasse}</p>
      {/if}
    </section>
  {/if}
  {#if stand.emailLoeschbar || emailGeloescht}
    <section class="karte">
      <h2>E-Mail für dieses Turnier</h2>
      {#if emailGeloescht}
        <p role="status">Die E-Mail-Adresse wurde entfernt. Deine Anmeldung bleibt bestehen.</p>
      {:else}
        <p>{stand.emailEinwilligung ? 'Deine Einwilligung für weitere Nachrichten zu diesem Turnier ist aktiv.' : 'Deine Adresse wird 30 Tage nach dem letzten Turniertag entfernt.'}</p>
        <button type="button" class="zweit" disabled={sendet} onclick={emailLoeschen}>{stand.emailEinwilligung ? 'Widerrufen und E-Mail löschen' : 'E-Mail löschen'}</button>
        <p class="leise">Alternativ erreichst du die Turnierleitung per Antwort auf die Bestätigungs-E-Mail. Den Betreiber erreichst du über <a href={linkZu('kontakt')}>Kontakt</a>.</p>
      {/if}
    </section>
  {/if}
  <p class="leise">{stand.hatMail === false ? 'Speichere die Adresse dieser Seite, um später den Stand zu prüfen oder die Anmeldung zu ändern. Gib den persönlichen Link nicht weiter.' : T.meldung.linkAufheben}</p>
  </div>
{:else if fehler && !info}
  <div class="meldung fehler" role="alert">{fehler}</div>
  <a class="knopf zweit" href={linkZu('')} onclick={(ev) => zurueck('', ev)}>{T.app.zurueck}</a>
{:else if info}
  <p class="leise">
    {[datum(info.turnier.datum), info.einstellungen.ort, info.turnier.veranstalter].filter(Boolean).join(' · ')}
  </p>
  {#if info.einstellungen.hinweis}<p class="hinweis">{info.einstellungen.hinweis}</p>{/if}
  {#if info.einstellungen.schluss}<p class="schluss" data-testid="meldeschluss">{T.meldung.schluss(new Date(info.einstellungen.schluss).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }))}</p>{/if}
  {#if gesendet}
    <div class="meldung ok" role="status" data-testid="meldung-gesendet">{T.meldung.gesendet}</div>
  {:else if info.jugend && !info.gruppe}
    <div class="meldung info" role="status" data-testid="meldung-jugend">{T.meldung.jugend}</div>
  {:else}
    {#if !info.moeglich}
      <div class="meldung info" role="status">{T.meldung.geschlossen}</div>
    {:else}
      {#if info.einzel === false}<div class="meldung info" role="status" data-testid="meldung-jugend">{T.meldung.jugendGruppe}</div>{/if}
      <fieldset class="wege" data-testid="meldewege">
        <legend>{T.meldung.wege.frage}<Hilfe text={T.meldung.wege.hilfe} /></legend>
        <div class="wege-raster">
          <label class="weg" class:aktiv={weg === 'allein'} class:aus={!wege.allein}>
            <input type="radio" name="m-weg" value="allein" bind:group={weg} disabled={!wege.allein} onchange={() => wegWaehlen('allein')} data-testid="meldung-art-einzel" />
            <Symbol name="person" groesse={26} />
            <span class="weg-text"><strong>{T.meldung.wege.allein}</strong><span>{wege.allein ? T.meldung.wege.alleinText : T.meldung.wege.nichtJugend}</span></span>
          </label>
          {#if wege.doppel || info.einstellungen.konkurrenzen.some((k) => k.art === 'doppel' || k.art === 'mixed')}
            <label class="weg" class:aktiv={weg === 'doppel'} class:aus={!wege.doppel}>
              <input type="radio" name="m-weg" value="doppel" bind:group={weg} disabled={!wege.doppel} onchange={() => wegWaehlen('doppel')} data-testid="meldung-art-doppel" />
              <Symbol name="paar" groesse={26} />
              <span class="weg-text"><strong>{T.meldung.wege.doppel}</strong><span>{wege.doppel ? T.meldung.wege.doppelText : info.einzel === false ? T.meldung.wege.nichtJugend : T.meldung.doppel.keine}</span></span>
            </label>
          {/if}
          <label class="weg" class:aktiv={weg === 'mannschaft'} class:aus={!wege.mannschaft}>
            <input type="radio" name="m-weg" value="mannschaft" bind:group={weg} disabled={!wege.mannschaft} onchange={() => wegWaehlen('mannschaft')} data-testid="meldung-art-gruppe" />
            <Symbol name="mannschaft" groesse={26} />
            <span class="weg-text"><strong>{T.meldung.wege.mannschaft}</strong><span>{wege.mannschaft ? T.meldung.wege.mannschaftText : T.meldung.wege.nichtGruppe}</span></span>
          </label>
        </div>
      </fieldset>
    {/if}

    {#if !info.moeglich || weg === null}
      {#if info.moeglich}<p class="leise waehlen">{T.meldung.wege.waehlen}</p>{/if}
      <MeldeKarten {info} aktiv={weg} waehlen={(w, k) => wegWaehlen(w, k)} />
    {/if}

    {#if info.moeglich}
    <div id="meldeformular" class="formular-anker">
    {#if weg === null}
      <!-- Formular erscheint nach der Wahl der Meldeart an dieser Stelle -->
    {:else if sammel}
      <h2>{weg === 'doppel' ? T.meldung.karten.knopfDoppel : T.meldung.karten.knopfMannschaft}</h2>
      {#if weg === 'doppel'}<p class="meldung info" data-testid="meldung-doppel-sammel">{T.meldung.doppel.ohneMail}</p>{/if}
      <!-- Ab 09.12.2026: Beschreibungen der Konkurrenzen auch bei der Mannschafts-/Sammelmeldung -->
      <details class="karte uebersicht" open data-testid="meldung-uebersicht">
        <summary>{T.meldung.karten.titel}</summary>
        <MeldeKarten {info} aktiv={weg} waehlen={(w, k) => wegWaehlen(w, k)} knoepfe={false} ohneTitel />
      </details>
      {#key `${weg}|${vorwahl ?? ''}`}
        <GruppenMeldung {info} {turnier} vorlage={weg === 'doppel' ? 'doppel' : null} {vorwahl} gesendet={() => { gesendet = true; scrollTo(0, 0); }} />
      {/key}
    {:else}
    <h2>{weg === 'doppel' ? T.meldung.karten.knopfDoppel : T.meldung.karten.knopfAllein}</h2>
    <form class="karte" onsubmit={senden} novalidate data-testid="meldung-formular">
      <div class="raster2">
        <label>{T.meldung.vorname}<input bind:value={f.vorname} autocomplete="given-name" maxlength="80" required /></label>
        <label>{T.meldung.nachname}<input bind:value={f.nachname} autocomplete="family-name" maxlength="80" required /></label>
      </div>
      <label>{T.meldung.verein}<input bind:value={f.verein} autocomplete="organization" maxlength="120" list="meldung-vereine" data-testid="meldung-verein" /></label>
      <datalist id="meldung-vereine">{#each vereinsVorschlaege() as v (v)}<option value={v}></option>{/each}</datalist>
      {#if info.mail !== false}
      <div class="label-zeile"><label for="m-email">{T.meldung.emailPflicht}</label><Hilfe text={T.meldung.emailHilfe} /></div>
      <input id="m-email" type="email" bind:value={f.email} autocomplete="email" maxlength="190" aria-describedby="m-email-hinweis" required data-testid="meldung-email" />
      <!-- Ab 09.12.2026: Pflichtangabe mit Datenschutzhinweis (Zweck, Löschfrist) -->
      <p class="leise" id="m-email-hinweis">{weg === 'doppel' ? T.meldung.doppel.emailPflicht + ' ' : ''}{T.meldung.emailZweck}</p>
      {:else}<p class="leise">Du bestätigst die Anmeldung direkt im Browser.</p>{/if}
      {#if pflicht.has('ttr')}
        <fieldset class="ttr-frage">
          <legend>{T.einstufung.hatTtr}</legend>
          <label class="wahl"><input type="radio" name="hat-ttr" value="ja" bind:group={hatTtr} onchange={() => (f.ttr = '')} />{T.einstufung.ja}</label>
          <label class="wahl"><input type="radio" name="hat-ttr" value="nein" bind:group={hatTtr} onchange={() => (f.ttr = '')} />{T.einstufung.nein}</label>
        </fieldset>
        {#if hatTtr === 'ja'}<label>{T.einstufung.qttr}<input bind:value={f.ttr} inputmode="numeric" maxlength="4" /></label>{/if}
        {#if hatTtr === 'nein'}<Einstufung sofort skala={info.skala ?? null} uebernehmen={(wert) => (f.ttr = String(wert))} />{/if}
      {/if}
      {#if pflicht.has('klasse')}<label>{T.meldung.klasse}<input bind:value={f.klasse} maxlength="40" /></label>{/if}
      {#if pflicht.has('geschlecht')}
        <label>{T.meldung.geschlecht}
          <select bind:value={f.geschlecht}>
            <option value=""></option><option value="w">{T.tspieler.geschlechter.w}</option><option value="m">{T.tspieler.geschlechter.m}</option><option value="d">{T.tspieler.geschlechter.d}</option>
          </select>
        </label>
      {/if}
      {#if pflicht.has('jahrgang')}
        <label>{T.meldung.jahrgang}<input bind:value={f.jahrgang} inputmode="numeric" maxlength="4" /></label>
      {:else if jahrgangFreiwillig}
        <div class="label-zeile"><label for="m-jg">{T.meldung.jahrgangErm}</label><Hilfe text={T.meldung.jahrgangErmHilfe} /></div>
        <input id="m-jg" bind:value={f.jahrgang} inputmode="numeric" maxlength="4" data-testid="meldung-jahrgang-erm" />
      {/if}

      {#if weg === 'doppel'}
        <fieldset class="partner" data-testid="meldung-partner-block">
          <legend>{T.meldung.doppel.partnerTitel}</legend>
          <label>{T.meldung.doppel.partnerName}<input bind:value={partner.name} maxlength="80" autocomplete="off" data-testid="meldung-partner" /></label>
          <div class="label-zeile"><label for="m-pe">{T.meldung.partnerEmail}</label><Hilfe text={T.meldung.partnerEmailHilfe} /></div>
          <input id="m-pe" type="email" bind:value={partner.email} maxlength="190" autocomplete="off" inputmode="email" data-testid="meldung-partner-email" />
        </fieldset>
      {/if}

      <fieldset>
        <legend>{weg === 'doppel' ? T.meldung.doppel.konkurrenzen : T.meldung.konkurrenzen}</legend>
        {#each angeboten as k (k.id)}
          <label class="haken">
            <input type="checkbox" bind:checked={wahl[k.id]!.an} data-testid="meldung-konkurrenz" />
            <span>{k.name} <span class="leise">· {frei(k.id)}{k.startgeld ? ` · ${T.meldung.startgeld(startgeldText(k))}` : ''}{weg === 'allein' && k.art !== 'einzel' && k.art !== 'mannschaft' ? ` · ${T.meldung.karten.alleinDoppel}` : ''}</span>{#if beschreibung(k)}<small class="beschreibung" data-testid="meldung-beschreibung">{beschreibung(k)}</small>{/if}</span>
          </label>
        {/each}
      </fieldset>
      {#if vorschau > 0}<p class="vorschau" data-testid="meldung-startgeld-vorschau">{T.meldung.startgeldVorschau(euro(vorschau))}</p>{/if}

      <div class="label-zeile">
        <label class="haken"><input type="checkbox" bind:checked={volljaehrig} data-testid="meldung-volljaehrig" /> {T.meldung.volljaehrig}</label>
        <Hilfe text={T.meldung.volljaehrigHilfe} />
      </div>
      {#if zuJung}<div class="meldung info">{T.meldung.zuJung}</div>{/if}
      <p class="leise textbaustein">{T.textbaustein.text(info.turnier.veranstalter)}</p>
      <label class="haken"><input type="checkbox" bind:checked={datenschutz} data-testid="meldung-datenschutz" /> <span>{T.meldung.datenschutz} <a href={linkZu('datenschutz')} target="_blank" rel="noopener">{T.meldung.datenschutzLink}</a></span></label>
      {#if info.mail !== false}<div class="label-zeile">
        <label class="haken"><input type="checkbox" bind:checked={pool} data-testid="meldung-pool" /> <span>{T.meldung.pool(info.turnier.veranstalter)}</span></label>
        <Hilfe text={T.meldung.poolHilfe} />
      </div>{/if}
      <div class="fang" aria-hidden="true"><label for="mw">Website</label><input id="mw" bind:value={website} tabindex="-1" autocomplete="off" /></div>
      {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
      <button type="submit" class="breit ok" disabled={sendet || !vollstaendig} data-testid="meldung-senden">{T.meldung.senden}</button>
    </form>
    {/if}
    </div>
    {/if}
  {/if}
{/if}

<style>
  h1 { overflow-wrap: anywhere; }
  .hinweis { white-space: pre-line; }
  fieldset { border: 0; padding: 0; margin: 12px 0; }
  legend { font-weight: 700; margin-bottom: 4px; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .einzug { margin-left: 32px; }
  .st-platz { color: var(--gruen); }
  .st-warteliste { color: var(--orange-text); }
  .st-abgemeldet { color: var(--leise); }
  .schluss { font-weight: 600; }
  .schmal, form[data-testid='meldung-formular'] { max-width: 48rem; }
  .formular-anker > :global([data-testid='gruppen-meldung']) { max-width: 72rem; }
  .wege-raster { max-width: 72rem; }
  .wege { margin: 16px 0 4px; }
  .wege legend { display: flex; align-items: center; gap: 6px; font-size: 1.1rem; }
  .wege-raster { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 10px; }
  .weg { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 10px 14px; border: 2px solid var(--linie); border-radius: 12px; background: var(--flaeche); cursor: pointer; font-weight: 400; margin: 0; color: var(--text); }
  .weg input { width: 22px; height: 22px; min-height: 0; flex: none; margin: 0; }
  .weg.aktiv { border-color: var(--k-ok); background: color-mix(in srgb, var(--t-ok) 8%, var(--flaeche)); }
  .weg.aus { opacity: 0.6; cursor: not-allowed; }
  .weg-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .weg-text span { color: var(--leise); font-size: 0.92rem; }
  .formular-anker { scroll-margin-top: 12px; margin-top: 20px; }
  .waehlen { padding: 12px 0 0; }
  .beschreibung { display: block; color: var(--leise); font-size: 0.88rem; }
  .uebersicht > summary { font-weight: 700; min-height: 44px; display: flex; align-items: center; cursor: pointer; }
  .raster2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: 0 12px; align-items: end; }
  .partner { border: 1px solid var(--linie); border-radius: 10px; padding: 8px 12px; }
  .partner legend { padding: 0 4px; }
  .vorschau { font-weight: 700; margin: 4px 0 12px; }
  .fang { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
  .ttr-frage { border: 0; padding: 0; margin: 12px 0 0; }
  .ttr-frage legend { font-weight: 700; padding: 0; }
  .ttr-frage .wahl { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; margin: 0; }
  .ttr-frage .wahl input { width: 22px; height: 22px; min-height: 0; flex: none; }
</style>
