<script lang="ts">
  /**
   * Reiter „Teilnehmer“ → „Wertung prüfen“ (ab 0.22, ab 0.38 nur Handeingabe): Die Turnierleitung prüft die angegebenen
   * Werte gegen die offizielle Zahl (LivePZ bzw. Q-TTR) und trägt den geprüften Wert je Person von Hand ein.
   * Die App liest aus rechtlichen Gründen nichts aus fremden Portalen aus. Vereinsnummern auf TischtennisLive trägt die
   * Turnierleitung selbst ein (auf dem Gerät gemerkt); damit lässt sich die Vereins-Rangliste im Browser öffnen.
   */
  import { onMount, tick } from 'svelte';
  import { ART } from '@shared/protokoll';
  import { gptLocalStorage } from '../../gptSpeicher';
  import { T } from '../../texte';
  import { alsEineAktion } from '../../aktion';
  import { linkZu } from '../../router.svelte';
  import { nativ } from '../../nativ';
  import { istZentrale } from '../../zentrale.svelte';
  import { spielerName, type TurnierSpieler } from '../../engine/modell';
  import { teilnehmerVon, type TurnierZustand } from '../../engine/zustand';
  import { zulassungsHinweise } from '../../engine/abfragen';
  import { abgleichVermerk, abzugleichen, geprueft, LIVEPZ_SEITE, livePzFormular, livePzSpielerLink, standText, vereinsNrLesen, wertLesen } from '../../engine/livepz';
  import { vereinNormal } from '../../engine/vereinsliste';
  import { pool, poolLaden, poolSpeichern } from '../../pool.svelte';
  import Hilfe from '../Hilfe.svelte';

  let {
    z,
    turnierId,
    offen = false,
    eintragen,
  }: {
    z: TurnierZustand;
    turnierId: string;
    /** Über #/t/<id>/teilnehmer/abgleich geöffnet: hinscrollen */
    offen?: boolean;
    eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown>;
  } = $props();

  const W = $derived(z.wertung);
  const livepz = $derived(W.quelle === 'livepz');

  /* ---------- Vereinsnummern auf TischtennisLive (von Hand, auf dem Gerät gemerkt, nur Vereinsnamen) ---------- */
  const NR_SCHLUESSEL = 'tt-ttlive-vereinsnr';
  function nummernLesen(): Record<string, number> {
    try {
      const v = JSON.parse(gptLocalStorage.getItem(NR_SCHLUESSEL) ?? '{}') as unknown;
      if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
      const aus: Record<string, number> = Object.create(null) as Record<string, number>;
      for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isInteger(n) && n > 0 && n < 1e6) aus[k] = n;
      return aus;
    } catch {
      return {};
    }
  }
  let vereinsNummern = $state<Record<string, number>>(nummernLesen());
  function vereinsNrSetzen(schluessel: string, text: string) {
    const nr = vereinsNrLesen(text);
    const neu: Record<string, number> = Object.assign(Object.create(null) as Record<string, number>, vereinsNummern);
    if (nr) neu[schluessel] = nr;
    else delete neu[schluessel];
    vereinsNummern = neu;
    try {
      gptLocalStorage.setItem(NR_SCHLUESSEL, JSON.stringify(neu));
    } catch {
      /* Speicher gesperrt */
    }
  }

  /**
   * Vereins-Rangliste im Browser öffnen. Auf der Zentrale (Android-WebView oder kern.jar) nie per Formular senden:
   * Android meldet POST-Navigationen nicht an shouldOverrideUrlLoading. Dort gibt es nur einen Link (externer Browser);
   * die CSP der Zentrale bleibt bei form-action 'self'.
   */
  const amNativ = $derived(nativ() !== null || istZentrale());
  function vereinslisteOeffnen(nr: number) {
    const { action, felder } = livePzFormular(nr, W.stand);
    const f = document.createElement('form');
    f.method = 'post';
    f.action = action;
    f.target = '_blank';
    f.rel = 'noopener';
    for (const [k, v] of Object.entries(felder)) {
      const i = document.createElement('input');
      i.type = 'hidden';
      i.name = k;
      i.value = v;
      f.append(i);
    }
    document.body.append(f);
    f.submit();
    f.remove();
  }

  /* ---------- Personen und Vereine ---------- */
  /** Zu prüfen sind alle außer Begleitpersonen und Hobbyspielern mit geschätztem Wert */
  const personen = $derived(z.spielerReihe.map((id) => z.spieler[id]!).filter((s) => abzugleichen(s)));
  const offeneAnzahl = $derived(W.quelle === 'eigen' ? 0 : personen.filter((s) => !geprueft(s, W)).length);
  const mitVermerk = $derived(personen.filter((s) => !!s.abgleich));

  interface VereinsGruppe {
    schluessel: string;
    name: string;
    offen: number;
  }
  const gruppen = $derived.by<VereinsGruppe[]>(() => {
    const m = new Map<string, VereinsGruppe>();
    for (const s of personen) {
      const key = vereinNormal(s.verein) || '-';
      const offen = W.quelle !== 'eigen' && !geprueft(s, W) ? 1 : 0;
      const g = m.get(key);
      if (g) g.offen += offen;
      else m.set(key, { schluessel: key, name: s.verein || '–', offen });
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
  });
  let vereinGewaehlt = $state<string | null>(null);
  const aktiverVerein = $derived(gruppen.find((g) => g.schluessel === vereinGewaehlt) ?? gruppen.find((g) => g.offen > 0) ?? gruppen[0] ?? null);

  /* ---------- Eingaben ---------- */
  let hand = $state<Record<string, string>>({});
  /** Gültiger eingetippter Wert (undefined = leer oder ungültig) */
  function eingetragen(id: string): number | undefined {
    return wertLesen(hand[id] ?? '');
  }
  function ungueltig(id: string): boolean {
    return (hand[id] ?? '').trim() !== '' && eingetragen(id) === undefined;
  }
  /** Geprüft und kein abweichender neuer Wert eingetippt */
  function fertig(s: TurnierSpieler): boolean {
    const e = eingetragen(s.id);
    return geprueft(s, W) && (e === undefined || e === (s.ttr ?? null));
  }

  let fertigeZeigen = $state(false);
  const imVerein = $derived(personen.filter((s) => (vereinNormal(s.verein) || '-') === aktiverVerein?.schluessel));
  const zeigen = $derived(
    imVerein
      .filter((s) => fertigeZeigen || !fertig(s))
      .sort((a, b) => Number(geprueft(a, W)) - Number(geprueft(b, W)) || spielerName(a).localeCompare(spielerName(b), 'de')),
  );
  const fertigImVerein = $derived(imVerein.filter((s) => fertig(s)).length);
  const uebernehmbar = $derived(zeigen.filter((s) => eingetragen(s.id) !== undefined && !fertig(s)));

  function konkurrenzHinweise(s: TurnierSpieler, wert: number | null): string[] {
    const aus: string[] = [];
    for (const kid of z.konkurrenzReihe) {
      const k = z.konkurrenzen[kid]!;
      if (!teilnehmerVon(k, s.id)) continue;
      const vorher = zulassungsHinweise(s, k.einst.zulassung).length;
      const nachher = zulassungsHinweise({ ...s, ttr: wert, ttrGeschaetzt: false }, k.einst.zulassung);
      if (nachher.length > vorher) aus.push(T.livepz.passtNicht(k.einst.name, nachher.join(', ')));
    }
    return aus;
  }

  const poolNachId = $derived(new Map(pool.liste.map((p) => [p.id, p])));
  function spielerNr(s: TurnierSpieler): number | null {
    const nr = poolNachId.get(s.pool ?? '')?.ttlive;
    return typeof nr === 'number' && Number.isInteger(nr) && nr > 0 && nr < 1e9 ? nr : null;
  }

  let laeuft = $state(false);
  let meldung = $state<{ ok: boolean; text: string } | null>(null);

  async function neuStarten() {
    const ids = mitVermerk.map((s) => s.id);
    if (!ids.length || !confirm(T.livepz.neuStartenFrage(ids.length))) return;
    laeuft = true;
    meldung = null;
    try {
      await alsEineAktion(async () => {
        for (const id of ids) await eintragen(ART.spielerGeaendert, { id, abgleich: null });
      });
      meldung = { ok: true, text: T.livepz.neuGestartet(ids.length) };
    } catch (x) {
      meldung = { ok: false, text: x instanceof Error ? x.message : String(x) };
    } finally {
      laeuft = false;
    }
  }

  /**
   * Werte übernehmen: eingetippter Wert, bei „Wert stimmt“ (bestaetigen) der angegebene Wert.
   * Vermerkt Quelle, Stand und Prüftag; im Spielerpool wird der Wert nachgezogen.
   */
  async function uebernehmen(ids: string[], bestaetigen = false) {
    laeuft = true;
    meldung = null;
    const heute = new Date();
    const poolNeu: typeof pool.liste = [];
    let n = 0;
    try {
      await alsEineAktion(async () => {
        for (const id of ids) {
          const s = z.spieler[id];
          if (!s) continue;
          const e = eingetragen(id);
          const wert = e !== undefined ? e : bestaetigen && typeof s.ttr === 'number' ? s.ttr : undefined;
          if (wert === undefined) continue;
          await eintragen(ART.spielerGeaendert, { id, ttr: wert, abgleich: abgleichVermerk(W, heute, wert) });
          n++;
          const p = s.pool ? poolNachId.get(s.pool) : undefined;
          if (p && p.ttr !== wert) poolNeu.push({ ...p, ttr: wert, ttrGeschaetzt: false });
        }
      });
      meldung = { ok: true, text: T.livepz.uebernommen(n) };
      const rest = { ...hand };
      for (const id of ids) delete rest[id];
      hand = rest;
    } catch (x) {
      meldung = { ok: false, text: x instanceof Error ? x.message : String(x) };
      laeuft = false;
      return;
    }
    if (poolNeu.length) {
      try {
        await poolSpeichern(poolNeu);
      } catch (x) {
        if (pool.quelle === 'konto') meldung = { ok: false, text: `${T.livepz.uebernommen(n)} ${T.livepz.poolFehler} ${x instanceof Error ? x.message : String(x)}` };
      }
    }
    laeuft = false;
  }

  function tag(t: string) {
    return `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}`;
  }
  function wertText(w: number | null | undefined) {
    return w === null || w === undefined ? T.livepz.ohneWert : String(w);
  }

  let element = $state<HTMLElement | null>(null);
  onMount(() => {
    void poolLaden();
    if (offen) void tick().then(() => element?.scrollIntoView({ block: 'start' }));
  });
</script>

{#if z.angaben.includes('ttr')}
  <section class="karte abschnitt" id="abgleich" data-testid="abschnitt-abgleich" bind:this={element}>
    <div class="kopf-zeile">
      <span class="kopf"><h2 class="titel">{T.livepz.titel}</h2><Hilfe text={T.livepz.hilfe} /></span>
      {#if W.quelle !== 'eigen' && personen.length}
        <span class="tag" class:warn={offeneAnzahl > 0} class:ok={offeneAnzahl === 0} data-testid="abgleich-offen">{offeneAnzahl ? T.livepz.offen(offeneAnzahl) : T.livepz.alleGeprueft}</span>
      {/if}
      {#if W.quelle !== 'eigen' && mitVermerk.length}
        <span class="neustart"><button class="zweit warn" disabled={laeuft} onclick={neuStarten} data-testid="abgleich-neustart">{T.livepz.neuStarten}</button><Hilfe text={T.livepz.neuStartenHilfe} /></span>
      {/if}
    </div>
    <p class="leise">
      {T.livepz.quelle(T.livepz.quellen[W.quelle], standText(W.stand))}
      <a href={linkZu(`t/${turnierId}/einstellungen/wertung`)}>{T.livepz.quelleAendern}</a>
    </p>

    {#if W.quelle === 'eigen'}
      <p class="meldung info">{T.livepz.eigenText}</p>
    {:else}
      <p class="meldung info" data-testid="abgleich-rechtshinweis">{T.livepz.rechtHinweis}</p>
      {#if !personen.length}
        <p class="leise">{T.livepz.keineTeilnehmer}</p>
      {:else}
        <h3>{T.livepz.vereineOffen}</h3>
        <ul class="vereins-chips" data-testid="abgleich-vereine">
          {#each gruppen as g (g.schluessel)}
            <li>
              <button class="chip-verein" class:offen={g.offen > 0} aria-pressed={aktiverVerein?.schluessel === g.schluessel} onclick={() => (vereinGewaehlt = g.schluessel)} data-testid="abgleich-verein-chip">
                <span class="v-name">{g.name}</span>
                <span class="v-zahl" aria-label={g.offen ? T.livepz.offen(g.offen) : T.livepz.alleGeprueft}>{g.offen ? g.offen : '✓'}</span>
              </button>
            </li>
          {/each}
        </ul>

        {#if aktiverVerein}
          {@const g = aktiverVerein}
          {@const vnr = Object.hasOwn(vereinsNummern, g.schluessel) ? vereinsNummern[g.schluessel] : undefined}
          <div class="verein" data-testid="abgleich-verein">
            <div class="verein-wahl">
              <div class="label-zeile"><label for="vg-{turnierId}">{T.livepz.vereinAnzeigen}</label></div>
              <select id="vg-{turnierId}" value={g.schluessel} onchange={(e) => (vereinGewaehlt = e.currentTarget.value)} data-testid="abgleich-vereinsauswahl">
                {#each gruppen as x (x.schluessel)}<option value={x.schluessel}>{x.name} ({x.offen ? T.livepz.offen(x.offen) : T.livepz.alleGeprueft})</option>{/each}
              </select>
            </div>
            {#if livepz && g.schluessel !== '-'}
              <div class="reihe vereinsnr">
                <div class="verein-wahl">
                  <div class="label-zeile"><label for="vn-{g.schluessel}">{T.livepz.vereinsNr}</label><Hilfe text={T.livepz.vereinsNrHilfe} /></div>
                  {#key g.schluessel}
                    <input id="vn-{g.schluessel}" class="nr-feld" inputmode="numeric" maxlength="6" autocomplete="off" value={vnr ?? ''} onchange={(e) => vereinsNrSetzen(g.schluessel, e.currentTarget.value)} data-testid="abgleich-vereinsnr" />
                  {/key}
                </div>
                {#if vnr}
                  {#if amNativ}
                    <a class="knopf zweit" href={LIVEPZ_SEITE} target="_blank" rel="noopener">{T.livepz.oeffnenSeite} ↗</a>
                  {:else}
                    <button type="button" class="zweit" onclick={() => vereinslisteOeffnen(vnr)} data-testid="abgleich-oeffnen">{T.livepz.oeffnen} ↗</button>
                  {/if}
                {/if}
              </div>
            {/if}

            <div class="reihe kopfzeile">
              <h3 class="wachsen">{T.livepz.spielerVon(g.name)}</h3>
              {#if fertigImVerein}<label class="haken"><input type="checkbox" bind:checked={fertigeZeigen} data-testid="abgleich-fertige" /> {T.livepz.fertigeZeigen(fertigImVerein)}</label>{/if}
            </div>
            {#if meldung}<p class="meldung" class:ok={meldung.ok} class:fehler={!meldung.ok} role="status">{meldung.text}</p>{/if}
            {#if uebernehmbar.length > 1}
              <button class="ok" disabled={laeuft} onclick={() => uebernehmen(uebernehmbar.map((s) => s.id))} data-testid="abgleich-alle">{T.livepz.alleUebernehmen(uebernehmbar.length)}</button>
            {/if}
            {#if !zeigen.length}<p class="leise" data-testid="abgleich-verein-fertig">{T.livepz.vereinFertig}</p>{/if}
            <ul class="personen">
              {#each zeigen as s (s.id)}
                {@const ok = geprueft(s, W)}
                {@const e = eingetragen(s.id)}
                {@const nr = spielerNr(s)}
                <li class="person" class:geprueft={fertig(s)} data-testid="abgleich-person">
                  <div class="name-zeile"><strong>{spielerName(s)}</strong></div>
                  <div class="werte">
                    <span>{T.livepz.angegeben}: <strong>{wertText(s.ttr)}</strong></span>
                    {#if ok && s.abgleich}<span class="ok-text" data-testid="abgleich-geprueft">{T.livepz.geprueftAm(T.livepz.quellenKurz[s.abgleich.quelle], tag(s.abgleich.am))}</span>{/if}
                  </div>
                  <div class="hand">
                    <label class="sr" for="hw-{s.id}">{T.livepz.geprueftFeld}: {spielerName(s)}</label>
                    <input
                      id="hw-{s.id}"
                      class="hand-feld"
                      inputmode="numeric"
                      maxlength="4"
                      autocomplete="off"
                      placeholder={T.livepz.geprueftFeld}
                      value={hand[s.id] ?? ''}
                      aria-invalid={ungueltig(s.id) || undefined}
                      oninput={(ev) => (hand = { ...hand, [s.id]: ev.currentTarget.value })}
                      onkeydown={(ev) => { if (ev.key === 'Enter' && e !== undefined && !laeuft) { ev.preventDefault(); void uebernehmen([s.id]); } }}
                      data-testid="abgleich-hand"
                    />
                    {#if e !== undefined && typeof s.ttr === 'number'}<span class="tag" class:warn={e !== s.ttr} data-testid="abgleich-abweichung">{T.livepz.abweichung(e - s.ttr)}</span>{/if}
                  </div>
                  {#if ungueltig(s.id)}<p class="tag-warn klein-text" role="alert">{T.livepz.ungueltig}</p>{/if}
                  {#if e !== undefined}
                    {#each konkurrenzHinweise(s, e) as h (h)}<p class="tag-warn klein-text">{h}</p>{/each}
                  {/if}
                  <div class="reihe knoepfe">
                    {#if nr}<a class="knopf zweit klein" href={livePzSpielerLink(nr)} target="_blank" rel="noopener">{T.livepz.verlauf} ↗</a>{/if}
                    {#if e !== undefined && !fertig(s)}
                      <button class="ok klein" disabled={laeuft} onclick={() => uebernehmen([s.id])} data-testid="abgleich-uebernehmen">{T.livepz.uebernehmen}</button>
                    {:else if e === undefined && !ok && typeof s.ttr === 'number'}
                      <span class="bestaetigen"><button class="ok klein" disabled={laeuft} onclick={() => uebernehmen([s.id], true)} data-testid="abgleich-bestaetigen">{T.livepz.bestaetigen}</button><Hilfe text={T.livepz.bestaetigenHilfe} /></span>
                    {/if}
                  </div>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      {/if}
    {/if}
  </section>
{/if}

<style>
  .kopf { display: flex; align-items: center; gap: 6px; }
  .kopf-zeile { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; min-height: 44px; }
  .kopf-zeile .titel { font-size: 1.2rem; margin: 0; }
  .neustart { margin-left: auto; display: inline-flex; align-items: center; }
  .vereins-chips { list-style: none; padding: 0; margin: 6px 0 12px; display: flex; flex-wrap: wrap; gap: 8px; }
  .chip-verein { min-height: 44px; display: inline-flex; align-items: center; gap: 8px; padding: 0 6px 0 14px; border-radius: 999px; border: 1px solid var(--linie); background: var(--flaeche); color: var(--text); font-weight: 600; }
  .chip-verein .v-zahl { min-width: 28px; height: 28px; padding: 0 6px; border-radius: 14px; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--t-ok) 16%, var(--flaeche)); color: var(--t-ok); font-weight: 800; box-sizing: border-box; }
  .chip-verein.offen .v-zahl { background: var(--k-warn); color: var(--k-warn-text); }
  .chip-verein[aria-pressed='true'] { border-color: var(--k-primaer); box-shadow: inset 0 0 0 2px var(--k-primaer); }
  .verein-wahl { display: flex; flex-direction: column; gap: 2px; max-width: 32rem; min-width: 0; }
  .vereinsnr { align-items: flex-end; justify-content: flex-start; gap: 8px 12px; }
  .nr-feld { max-width: 10rem; }
  ul.personen { list-style: none; padding: 0; margin: 8px 0 12px; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); gap: 10px; align-items: start; }
  .verein { border: 2px solid var(--linie); border-radius: 12px; padding: 12px; margin-bottom: 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .person { border: 1px solid var(--linie); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .person.geprueft { border-color: var(--gruen); }
  .verein select { width: 100%; min-height: 44px; }
  .name-zeile { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
  .werte { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; }
  .hand { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
  .hand-feld { max-width: 12rem; }
  .knoepfe { gap: 8px; }
  .bestaetigen { display: inline-flex; align-items: center; }
  .kopfzeile { align-items: center; margin-top: 12px; }
  .kopfzeile h3 { margin: 0; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; }
  .haken input { width: 22px; height: 22px; min-height: 0; }
  .klein-text { font-size: 0.9rem; }
  .ok-text { color: var(--t-ok); font-weight: 600; }
  .label-zeile { display: flex; align-items: center; gap: 4px; }
  .tag { display: inline-flex; align-items: center; gap: 2px; padding: 2px 8px; border: 1px solid var(--linie); border-radius: 999px; font-size: 0.9rem; font-weight: 600; }
  .tag.warn { border-color: var(--k-warn); color: var(--t-warn); background: color-mix(in srgb, var(--k-warn) 14%, var(--flaeche)); }
  .tag.ok { border-color: var(--t-ok); color: var(--t-ok); }
  .tag-warn { margin: 0; color: var(--t-warn); }
</style>
