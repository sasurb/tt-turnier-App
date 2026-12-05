<script lang="ts">
  import { darfAnlegen as kannAnlegen } from '../sparte.svelte';
  import { SPENDENWEGE } from '../rechtliches';
  import type { TurnierInfo, ZentraleStatus } from '@shared/protokoll';
  import { T } from '../texte';
  import { linkZu } from '../router.svelte';
  import { api, speicher } from '../dienste';
  import { app, anmeldungAbgelaufen, kontoTurnierOeffnen } from '../app.svelte';
  import { gemerkteTurniere, turnierVergessen, type GemerktesTurnier } from '../einstellungen';
  import { amGeraetDerZentrale, istZentrale } from '../zentrale.svelte';
  import { codeAnzeige } from '../code';
  import Symbol from './Symbol.svelte';

  /**
   * Startseite. Drei Lagen:
   * - Online-Server: Turnierleitung meldet sich an; alle anderen treten mit einer Kennung bei.
   * - Gerät der Zentrale: wie angemeldete Leitung (Turniere anlegen), andere Geräte im WLAN treten bei.
   * - Demo ohne Server (GitHub Pages): Turniere nur auf diesem Gerät.
   */
  let geraet = $state<GemerktesTurnier[]>(gemerkteTurniere());
  let konto = $state<TurnierInfo[] | null>(null);
  let hinweis = $state(app.hinweis);
  app.hinweis = null;

  const angemeldet = $derived(app.sitzung);
  const bereit = $derived(app.server.art === 'bereit');
  const demo = $derived(app.server.art === 'keiner');
  const offline = $derived(app.server.art === 'bereit' && !!app.server.offline);
  const mailVerfuegbar = $derived(app.server.art === 'bereit' && app.server.info.mail !== false);
  const zentrale = $derived(istZentrale());
  const zentralGeraet = $derived(amGeraetDerZentrale());
  /** Auch auf der bekannten, gerade offline betriebenen Web-App sind rein lokale Turniere möglich. */
  // ab 0.17: angemeldet und in einer Sparte mit Recht „Turniere anlegen“ (Zentrale wie bisher)
  const darfAnlegen = $derived((bereit && !!angemeldet && kannAnlegen()) || demo || offline);
  const serverStatus = $derived.by(() => {
    switch (app.server.art) {
      case 'bereit': return offline ? 'Offline' : zentrale ? 'Zentrale im WLAN' : 'Online-Betrieb';
      case 'keiner': return 'Lokaler Betrieb';
      case 'nicht_eingerichtet': return 'Einrichtung erforderlich';
      case 'gestoert': return ''; // Die Anwendung zeigt den Fehler und die Wiederholaktion über der Startseite.
      case 'pruefe': return 'Serververbindung wird geprüft';
    }
  });
  let zStatus = $state<ZentraleStatus | null>(null);
  $effect(() => {
    if (!zentralGeraet) return;
    const holen = () => api.zentraleStatus().then((s) => (zStatus = s)).catch(() => undefined);
    void holen();
    const t = setInterval(holen, 10_000);
    return () => clearInterval(t);
  });
  /** Turniere auf diesem Gerät, die nicht ohnehin in der Konto-Liste stehen */
  const nurGeraet = $derived(konto ? geraet.filter((g) => !konto!.some((k) => k.id === g.id)) : geraet);

  $effect(() => {
    const s = app.sitzung;
    if (!s || app.server.art !== 'bereit') {
      konto = null;
      return;
    }
    api
      .turniere(s.token)
      .then((a) => (konto = a.turniere.slice(0, 8)))
      .catch((x) => {
        anmeldungAbgelaufen(x);
      });
  });

  async function entfernen(t: GemerktesTurnier) {
    const frage = t.modus === 'lokal' ? T.start.entfernenLokalFrage : T.start.entfernenFrage;
    if (!confirm(frage)) return;
    await speicher.loeschen(t.id);
    turnierVergessen(t.id);
    geraet = gemerkteTurniere();
  }

  function datum(d: string | null) {
    return d ? new Date(d + 'T12:00:00').toLocaleDateString('de-DE') : '';
  }
  function rolleText(t: GemerktesTurnier) {
    if (t.modus === 'lokal') return T.start.modusLokal;
    if (t.token) return t.helfer ? T.zugang.spielerHelfer : T.rollen[t.rolle];
    return T.start.rolleZuschauer;
  }
</script>

<section class="gpt-hero" aria-label="tt-turnier-App Übersicht">
  <div class="hero-text">
    <h1>{T.app.titel}</h1>
    <p>{T.start.aufgaben}</p>
    {#if serverStatus}
      <span class="hero-status"><i aria-hidden="true" class:bereit={bereit && !offline}></i>{serverStatus}</span>
    {/if}
  </div>
  <div class="hero-grafik" aria-hidden="true">
    <svg viewBox="0 0 240 154" fill="none">
      <path d="M22 18H218V136H22z" fill="#146085" stroke="#bce6ff" stroke-width="2"/>
      <path d="M22 77H218M120 18V136" stroke="#bce6ff" stroke-width="1.5"/>
      <path d="M120 10V144" stroke="#e0f2fe" stroke-width="4" stroke-dasharray="3 4"/>
      <path d="M62 105C96 70 145 38 183 49" stroke="#f8fafc" stroke-opacity=".6" stroke-dasharray="5 6" stroke-width="2"/>
      <circle cx="183" cy="49" r="7" fill="#fbbf24"/>
    </svg>
  </div>
</section>

{#if hinweis}
  <div class="meldung ok" role="status">{hinweis}</div>
{/if}

{#if zentralGeraet}
  <a class="karte zentrale" href={linkZu('zentrale')} data-testid="zentrale-karte">
    <strong>{T.zentrale.startTitel}</strong>
    <span class="leise">{zStatus ? T.zentrale.startText(zStatus.geraete) : T.app.laden} · {T.zentrale.oeffnen} ›</span>
  </a>
{:else if angemeldet}
  <p class="gruss">{T.start.hallo(angemeldet.konto.name)}</p>
{/if}

{#if app.server.art === 'nicht_eingerichtet'}
  <div class="meldung info">
    {T.start.nichtEingerichtet}
    <a href={linkZu('einrichtung')}>{T.start.einrichten}</a>
  </div>
{:else if demo}
  <div class="meldung info">{T.start.demo}</div>
{/if}

{#if darfAnlegen}
  <a class="knopf gross ok" href={linkZu('neu')} data-testid="neues-turnier">
    <span aria-hidden="true" class="plus">+</span>
    {T.start.neuesTurnier}
  </a>
{/if}

<div class="einstiege">
<section class="karte einstieg">
  <div class="einstieg-icon"><Symbol name="spiele" groesse={25} /></div>
  <h2>{T.schnell.titel}</h2>
  <p class="leise">{T.schnell.startText}</p>
  <a class="knopf zweit" href={linkZu('schnell')} data-testid="schnelles-spiel">{T.schnell.knopf}</a>
</section>

{#if bereit && !angemeldet && !zentrale}
  <section class="karte einstieg">
    <div class="einstieg-icon"><Symbol name="leitstand" groesse={25} /></div>
    <h2>{T.start.leitungTitel}</h2>
    <p class="leise">{T.start.leitungText}</p>
    <div class="reihe">
      <a class="knopf" href={linkZu('anmelden')} data-testid="anmelden">{T.start.anmelden}</a>
      {#if mailVerfuegbar}
        <a class="knopf zweit" href={linkZu('registrieren')}>{T.start.kontoAnlegen}</a>
      {/if}
    </div>
  </section>
{/if}

{#if bereit}
  <section class="karte einstieg">
    <div class="einstieg-icon"><Symbol name="teilnehmer" groesse={25} /></div>
    <h2>{T.start.beitretenTitel}</h2>
    <p class="leise">{zentrale && !zentralGeraet ? T.start.zentraleBeitreten : T.start.beitretenHinweis}</p>
    <a class="knopf" class:zweit={angemeldet} href={linkZu('beitreten')} data-testid="beitreten">{T.start.beitreten}</a>
  </section>
{/if}
</div>
{#if bereit}
  <p class="hilfe-link">
    <a href={linkZu('hilfe')} data-testid="start-hilfe">{T.start.hilfe}</a>
    {#if SPENDENWEGE.length}<a href={linkZu('spenden')}>{T.spenden.fuss}</a>{/if}
  </p>
{/if}

{#if konto}
  <section class="karte">
    <h2>{T.start.meineTurniere}</h2>
    {#if konto.length === 0}
      <p class="leise">{T.start.keineTurniere}</p>
    {:else}
      <ul class="liste turnierliste">
        {#each konto as t (t.id)}
          <li>
            <button class="zeile" onclick={() => kontoTurnierOeffnen(t)}>
              <strong>{t.name}</strong>
              <span class="leise">{datum(t.datum)} · <span class="kennung">{codeAnzeige(t.id)}</span> <span class="marke online">{zentrale ? T.zentrale.modus : T.start.modusOnline}</span></span>
            </button>
          </li>
        {/each}
      </ul>
      {#if konto.length >= 8}<p><a href={linkZu('turniere')}>{T.kopf.turniere} ›</a></p>{/if}
    {/if}
  </section>
{/if}

{#if nurGeraet.length > 0}
  <section class="karte">
    <h2>{T.start.aufDiesemGeraet}</h2>
    <ul class="liste turnierliste">
      {#each nurGeraet as t (t.id)}
        <li class="reihe">
          <a class="wachsen zeile" href={linkZu('t/' + t.id)}>
            <strong>{t.name}</strong>
            <span class="leise">
              {datum(t.datum)}
              <span class="marke" class:online={t.modus === 'online'}>{rolleText(t)}</span>
            </span>
          </a>
          <button class="gefahr klein" onclick={() => entfernen(t)} aria-label={T.start.entfernen} title={T.start.entfernen}>✕</button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if angemeldet || demo}
  <p class="pool-link"><a href={linkZu('pool')}>{T.pool.titel}</a> <span class="leise">– {T.pool.text}</span></p>
{/if}

<style>
  /* PC: Einstiege nebeneinander, Turnierlisten in Spalten (ab 0.20) */
  @media (min-width: 1100px) {
    .einstiege { display: grid; grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr)); gap: 0 var(--abstand); align-items: stretch; }
    .einstiege .karte { display: flex; flex-direction: column; align-items: flex-start; }
    .einstiege .karte p { flex: 1; }
    .einstiege .karte .knopf, .einstiege .karte .reihe { margin-top: auto; }
    ul.turnierliste { display: grid; grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr)); gap: 0 24px; }
    ul.turnierliste > li, ul.turnierliste > li:first-child { border-top: 1px solid var(--linie); padding: 8px 0; }
  }
  .gruss { font-size: 1.15rem; font-weight: 600; margin-bottom: 14px; }
  .zentrale { display: flex; flex-direction: column; gap: 4px; text-decoration: none; color: var(--text); border-left: 4px solid var(--blau); }
  .zentrale:hover strong { color: var(--blau); }
  .knopf.gross {
    width: 100%;
    min-height: 64px;
    font-size: 1.2rem;
    margin-bottom: var(--abstand);
    border-radius: var(--radius);
    box-shadow: var(--schatten);
  }
  .plus { font-size: 1.6rem; line-height: 1; font-weight: 400; }
  .einstieg h2 { margin-bottom: 6px; }
  .einstieg .knopf { min-height: 52px; }
  .einstieg p { margin-bottom: 12px; }
  .kennung { font-family: ui-monospace, monospace; letter-spacing: 0.05em; }
  .zeile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    width: 100%;
    min-height: 52px;
    padding: 4px 0;
    color: var(--text);
    background: transparent;
    border: 0;
    text-align: left;
    text-decoration: none;
    font-weight: 400;
  }
  .zeile:hover { background: transparent; }
  .zeile:hover strong { color: var(--blau); }
  .pool-link { margin-top: 20px; text-align: center; }
  .hilfe-link { display: flex; justify-content: center; flex-wrap: wrap; gap: 0 24px; }
  .hilfe-link a { display: inline-flex; align-items: center; min-height: 44px; }
  .gpt-hero { position: relative; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) minmax(140px, .75fr); align-items: center; gap: 24px; padding: clamp(20px, 4vw, 44px); border-radius: 20px; margin-bottom: 22px; background: linear-gradient(120deg, #14243a, #174b73); color: #fff; }
  .hero-text { min-width: 0; }
  .gpt-hero h1 { font-size: clamp(2rem, 4.5vw, 3.4rem); line-height: 1.07; letter-spacing: -.05em; margin: 16px 0 12px; color: #fff; }
  .gpt-hero p { color: #dbeafe; max-width: 30rem; margin-bottom: 20px; }
  .hero-status { display: inline-flex; gap: 8px; align-items: center; color: #e2e8f0; font-size: .82rem; padding: 8px 12px; background: #ffffff16; border: 1px solid #ffffff38; border-radius: 99px; }
  .hero-status i { width: 9px; height: 9px; border-radius: 50%; background: #fbbf24; flex: none; }
  .hero-status i.bereit { background: #86efac; }
  .hero-grafik { text-align: center; color: #bfdbfe; font-size: .65rem; letter-spacing: .18em; font-weight: 700; }
  .hero-grafik svg { width: 100%; max-width: 320px; display: block; margin: auto auto 12px; }
  .einstieg { border-radius: 16px; }
  .einstieg-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 12px; margin-bottom: 14px; color: var(--blau); background: color-mix(in srgb, var(--blau) 12%, var(--flaeche)); }
  .einstieg h2 { font-size: 1.25rem; letter-spacing: -.015em; }
  @media (min-width: 650px) and (max-width: 1099.98px) { .einstiege { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 0 var(--abstand); } }
  @media (max-width: 600px) {
    .gpt-hero { grid-template-columns: minmax(0, 1fr); gap: 0; padding: 24px 20px; border-radius: 16px; }
    .hero-grafik { display: none; }
    .gpt-hero p { font-size: .95rem; }
    .einstieg .knopf { min-height: 52px; }
  }
</style>
