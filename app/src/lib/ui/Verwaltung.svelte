<script lang="ts">
  import VereinslistePflege from './VereinslistePflege.svelte';
  import { onMount } from 'svelte';
  import type { Konto, Sparte, TurnierInfo } from '@shared/protokoll';
  import { T } from '../texte';
  import { gehe, linkZu } from '../router.svelte';
  import { api } from '../dienste';
  import { anmeldungAbgelaufen, app, fehlerText, kontoTurnierOeffnen } from '../app.svelte';
  import PasswortFeld from './PasswortFeld.svelte';
  import Hilfe from './Hilfe.svelte';

  const sitzung = $derived(app.sitzung);
  let konten = $state<Konto[]>([]);
  let sparten = $state<Sparte[]>([]);
  let turniere = $state<TurnierInfo[]>([]);
  let name = $state('');
  let email = $state('');
  let passwort = $state('');
  let meldung = $state<{ ok: boolean; text: string } | null>(null);
  let laeuft = $state(false);

  async function laden() {
    const s = app.sitzung;
    if (!s || s.konto.rolle !== 'admin') return;
    try {
      konten = (await api.konten(s.token)).konten;
      // Sparten gibt es nur auf dem Online-Server (ab 0.17); die Zentrale kennt die Route nicht
      sparten = await api.sparten(s.token).then((a) => a.sparten).catch(() => []);
      turniere = (await api.turniere(s.token, true)).turniere;
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) meldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    }
  }
  onMount(() => {
    if (!app.sitzung) gehe('anmelden');
    else void laden();
  });

  async function anlegen(e: SubmitEvent) {
    e.preventDefault();
    if (!sitzung) return;
    laeuft = true;
    meldung = null;
    try {
      await api.kontoAnlegen(sitzung.token, { name: name.trim(), email: email.trim(), passwort });
      meldung = { ok: true, text: T.admin.angelegt };
      name = email = passwort = '';
      await laden();
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) meldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    } finally {
      laeuft = false;
    }
  }

  async function umschalten(k: Konto) {
    if (!sitzung) return;
    try {
      await api.kontoSperren(sitzung.token, k.id, !k.gesperrt);
      await laden();
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) meldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    }
  }

  async function anmeldungSetzen(k: Sparte, wert: 'auto' | 'frei' | 'gesperrt') {
    if (!sitzung) return;
    try {
      await api.sparteAnmeldung(sitzung.token, k.id, wert);
      meldung = { ok: true, text: T.admin.anmeldungGespeichert(`${k.verein} – ${k.name}`) };
      await laden();
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) meldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    }
  }

  function wann(iso: string | null) {
    return iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : T.admin.nie;
  }
  function datumText(d: string | null) {
    return d ? new Date(d + 'T12:00:00').toLocaleDateString('de-DE') : '';
  }
</script>

<header class="verwaltungs-kopf" data-testid="verwaltung-kopf">
  <h1>{T.admin.titel}</h1>
  {#if sitzung?.konto.rolle === 'admin'}
    <p class="leise">{T.admin.hinweis}</p>
    <a class="knopf zweit neutral" href={linkZu('auswertung')} data-testid="admin-auswertung">{T.auswertung.zurAuswertung}</a>
  {/if}
</header>
{#if !sitzung || sitzung.konto.rolle !== 'admin'}
  <div class="meldung info">{T.admin.nurAdmin}</div>
{:else}
  {#if meldung}<div class="meldung" class:ok={meldung.ok} class:fehler={!meldung.ok}>{meldung.text}</div>{/if}

  <div class="verwaltungs-raster">
  <section class="karte voll" data-testid="admin-konten">
    <h2>{T.admin.konten} <span class="leise">({konten.length})</span></h2>
    <ul class="liste konto-liste">
      {#each konten as k (k.id)}
        <li class="reihe">
          <div class="wachsen">
            <strong>{k.name}</strong>
            <span class="marke">{k.rolle === 'admin' ? T.admin.rolleAdmin : T.admin.rolleVeranstalter}</span>
            {#if k.gesperrt}<span class="marke gesperrt">{T.admin.gesperrt}</span>{/if}
            <br /><span class="leise">{k.email}</span>
            <br /><span class="leise">{T.admin.zuletztAktiv}: {wann(k.zuletztAktiv ?? k.letzteAnmeldung)} · {T.admin.turniere}: {k.turniere ?? 0}</span>
          </div>
          {#if k.id !== sitzung.konto.id}
            <button class="klein warn" class:gefahr={!k.gesperrt} class:zweit={k.gesperrt} onclick={() => umschalten(k)}>
              {k.gesperrt ? T.admin.entsperren : T.admin.sperren}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  </section>

  {#if sparten.length}
    <section class="karte" data-testid="admin-sparten">
      <h2>{T.admin.sparten} <span class="leise">({sparten.length})</span></h2>
      <ul class="liste">
        {#each sparten as k (k.id)}
          <li class="reihe">
            <div class="wachsen">
              <strong>{k.verein} – {k.name}</strong>
              <br /><span class="leise">{T.admin.spartenleitung}: {(k.leitung ?? []).join(', ') || '–'}</span>
              <br /><span class="leise">{T.admin.mitglieder}: {k.mitglieder ?? 0} · {T.admin.turniere}: {k.turniere ?? 0} · AVV: {k.avv ? wann(k.avv) : T.admin.nie}</span>
              <div class="anmeldung">
                <label for="anm-{k.id}">{T.admin.anmeldung}</label>
                <Hilfe text={T.admin.anmeldungHilfe} />
                <select id="anm-{k.id}" value={k.anmeldung} onchange={(e) => anmeldungSetzen(k, (e.currentTarget as HTMLSelectElement).value as 'auto' | 'frei' | 'gesperrt')} data-testid="admin-anmeldung">
                  <option value="auto">{T.admin.anmeldungAuto}</option>
                  <option value="frei">{T.admin.anmeldungFrei}</option>
                  <option value="gesperrt">{T.admin.anmeldungGesperrt}</option>
                </select>
              </div>
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section class="karte">
    <h2>{T.admin.alleTurniere}</h2>
    {#if turniere.length === 0}
      <p class="leise">{T.admin.keineTurniere}</p>
    {:else}
      <ul class="liste">
        {#each turniere as t (t.id)}
          <li class="reihe">
            <div class="wachsen"><strong>{t.name}</strong><br /><span class="leise">{t.veranstalter} · {datumText(t.datum)}</span></div>
            <button class="zweit klein" onclick={() => kontoTurnierOeffnen(t)}>{T.admin.oeffnen}</button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <VereinslistePflege />

  <details class="karte">
    <summary>{T.admin.neuesKonto}</summary>
    <form onsubmit={anlegen}>
      <label for="kn">{T.admin.name}</label>
      <input id="kn" bind:value={name} required minlength="2" autocomplete="off" />
      <label for="ke">{T.admin.email}</label>
      <input id="ke" type="email" bind:value={email} required autocomplete="off" />
      <label for="kp">{T.admin.passwort}</label>
      <PasswortFeld id="kp" bind:wert={passwort} neu min={8} />
      <button class="ok" type="submit" style="margin-top:12px" disabled={laeuft}>{T.admin.anlegen}</button>
    </form>
  </details>
  </div>
{/if}

<style>
  .konto-liste { display: grid; gap: 10px; }
  .konto-liste > li, .konto-liste > li:first-child {
    border: 1px solid var(--linie); border-radius: var(--radius);
    background: var(--grund); padding: 12px; align-items: start;
  }
  .konto-liste .wachsen { min-width: 0; overflow-wrap: anywhere; }
  .konto-liste strong { font-size: 1.05rem; }
  @media (min-width: 760px) {
    .konto-liste { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (min-width: 1300px) {
    .konto-liste { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  .marke.gesperrt { color: var(--rot); border-color: var(--rot); }
  .anmeldung { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 6px; }
  .anmeldung label { font-size: 0.95rem; }
  .anmeldung select { min-height: 44px; max-width: 100%; }
</style>
