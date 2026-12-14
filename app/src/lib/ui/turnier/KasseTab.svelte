<script lang="ts">
  import { pinAnzeige } from '../../code';
  import { ART } from '@shared/protokoll';
  import { T } from '../../texte';
  import { api } from '../../dienste';
  import { linkZu } from '../../router.svelte';
  import { alsEineAktion } from '../../aktion';
  import { kurzId } from '../../engine/ids';
  import { centAus, euro, spielerName } from '../../engine/modell';
  import { kassenListeAlphabetisch, kassenSumme, kassenZeile, mannschaftAnwesend, ohneCheckin, quittungsNr, spaltenweise, startgeldKassiert, type KassenZeile } from '../../engine/kasse';
  import { giroCode } from '../../engine/girocode';
  import type { Buchung, TurnierZustand } from '../../engine/zustand';
  import Hilfe from '../Hilfe.svelte';
  import QrCode from './QrCode.svelte';
  import CheckinKonkurrenz from './CheckinKonkurrenz.svelte';
  import PraemieKarte from './PraemieKarte.svelte';
  import { begonnen } from '../../engine/zustand';

  /**
   * Empfang am Turniertag: Check-in und Startgeld (Leitung und Helfer mit Aufgabe „Kasse“).
   * Große Knöpfe für die Bedienung mit einer Hand am Tisch der Turnierleitung.
   */
  let {
    z,
    turnierId,
    leitung,
    pinToken = null,
    darfCheckin = true,
    darfZahlung = true,
    eintragen,
  }: { z: TurnierZustand; turnierId: string; leitung: boolean; pinToken?: string | null; darfCheckin?: boolean; darfZahlung?: boolean; eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown> } = $props();

  let suche = $state('');
  let filter = $state<'alle' | 'fehlt' | 'offen' | 'da'>('alle');
  let offen = $state<string | null>(null);
  let betrag = $state('');
  let art = $state<Buchung['art']>('bar');
  let giro = $state<string | null>(null);
  let fehler = $state('');
  let hinweis = $state('');
  let pin = $state<{ spieler: string; wert: string } | null>(null);
  let pinLaedt = $state(false);

  async function pinAusgeben(x: KassenZeile) {
    if (!leitung || !pinToken || pinLaedt) return;
    if (pin?.spieler === x.spieler) {
      pin = null;
      return;
    }
    pin = null;
    pinLaedt = true;
    fehler = '';
    try {
      const passt = (c: { rolle: string; bezug: string }) => c.rolle === 'spieler' && c.bezug === x.spieler;
      const vorhanden = (await api.codes(pinToken, turnierId)).codes.find(passt);
      const eintrag = vorhanden ?? (await api.codesAnlegen(pinToken, turnierId, [
        { rolle: 'spieler', bezug: x.spieler, name: x.name },
      ])).codes.find(passt);
      if (!eintrag || eintrag.gesperrt) throw new Error('Die Kennung ist nicht verfügbar. Prüfe den Zugang unter „Zugänge“.');
      pin = { spieler: x.spieler, wert: eintrag.code };
    } catch (e) {
      fehler = e instanceof Error ? e.message : String(e);
    } finally {
      pinLaedt = false;
    }
  }

  async function pinKopieren() {
    if (!pin) return;
    try {
      await navigator.clipboard.writeText(pinAnzeige(pin.wert));
      hinweis = 'Kennung kopiert.';
    } catch {
      fehler = 'Die Kennung konnte nicht kopiert werden. Du kannst sie markieren und selbst kopieren.';
    }
  }

  const liste = $derived(kassenListeAlphabetisch(z));
  const summe = $derived(kassenSumme(z));
  /** Ab 0.25: Kassieren, Beträge, Quittungen und Siegprämien nur, wenn „Startgeld kassieren“ an ist und es ein Startgeld gibt */
  const mitStartgeld = $derived(darfZahlung && startgeldKassiert(z));
  const gefiltert = $derived(
    liste.filter((x) => {
      const q = suche.trim().toLowerCase();
      if (q && !`${x.name} ${x.sortName} ${x.verein}`.toLowerCase().includes(q)) return false;
      if (filter === 'fehlt') return !x.da;
      if (filter === 'da') return x.da;
      if (filter === 'offen') return x.offen > 0;
      return true;
    }),
  );

  async function checkin(x: KassenZeile) {
    fehler = '';
    try {
      await eintragen(ART.teilnehmerEingecheckt, { spieler: x.spieler, da: !x.da });
    } catch (e) {
      fehler = e instanceof Error ? e.message : String(e);
    }
  }
  function aufklappen(x: KassenZeile) {
    if (offen === x.spieler) {
      offen = null;
      return;
    }
    offen = x.spieler;
    betrag = x.offen > 0 ? (x.offen / 100).toFixed(2).replace('.', ',') : '';
    art = 'bar';
    giro = null;
    fehler = '';
  }
  async function buchen(x: KassenZeile) {
    const cent = centAus(betrag);
    if (cent === undefined || cent === null || cent <= 0) {
      fehler = T.kasse.betrag;
      return;
    }
    fehler = '';
    try {
      await eintragen(ART.startgeldGebucht, { id: kurzId(), spieler: x.spieler, betrag: cent, art });
      hinweis = `${x.name}: ${euro(cent)} ${T.kasse.arten[art]}`;
      offen = null;
    } catch (e) {
      fehler = e instanceof Error ? e.message : String(e);
    }
  }
  /* Ab 0.18: Check-in vor der Auslosung, Mannschaft auf einmal einchecken */
  const offeneKonkurrenzen = $derived(z.konkurrenzReihe.map((id) => z.konkurrenzen[id]!).filter((k) => !begonnen(k) && k.meldungen.length > 0));
  const mannschaften = $derived(
    z.konkurrenzReihe
      .map((id) => z.konkurrenzen[id]!)
      .filter((k) => k.einst.art === 'mannschaft')
      .flatMap((k) => k.meldungen.map((mid) => ({ k, m: k.mannschaften[mid]! })).filter((x) => !!x.m)),
  );
  async function pflichtSetzen(an: boolean) {
    await eintragen(ART.turnierDaten, { checkinPflicht: an });
  }
  function offenFuer(spieler: string[]) {
    return spieler.reduce((s, sid) => s + Math.max(0, kassenZeile(z, sid).offen), 0);
  }
  let vorschlag = $state<{ name: string; spieler: string[] } | null>(null);
  let ausgewaehlt = $state<string[]>([]);
  let uebernimmt = $state(false);
  function mannschaftVorschlagen(spieler: string[], name: string, fuehrer?: string | null) {
    const mitglieder = fuehrer
      ? [...new Set(mannschaften.filter(({ m }) => m.fuehrer === fuehrer).flatMap(({ m }) => m.spieler))]
      : spieler;
    vorschlag = {
      name: fuehrer && z.spieler[fuehrer] ? spielerName(z.spieler[fuehrer]!) : name,
      spieler: mitglieder.filter(id => !!z.spieler[id] && !z.spieler[id]!.begleitung),
    };
    ausgewaehlt = [...vorschlag.spieler];
  }
  async function vorschlagUebernehmen() {
    if (!vorschlag || !ausgewaehlt.length || uebernimmt) return;
    uebernimmt = true;
    try {
      await mannschaftDa([...ausgewaehlt], vorschlag.name);
      if (!fehler) vorschlag = null;
    } finally {
      uebernimmt = false;
    }
  }
  async function mannschaftDa(spieler: string[], name: string) {
    fehler = '';
    try {
      await alsEineAktion(async () => {
        for (const sid of spieler) {
          if (z.checkin[sid] !== true) await eintragen(ART.teilnehmerEingecheckt, { spieler: sid, da: true });
          const offen = kassenZeile(z, sid).offen;
          if (mitStartgeld && offen > 0) await eintragen(ART.startgeldGebucht, { id: kurzId(), spieler: sid, betrag: offen, art: 'bar' });
        }
      });
      hinweis = T.checkin.gebucht(name);
    } catch (e) {
      fehler = e instanceof Error ? e.message : String(e);
    }
  }
  async function stornieren(b: Buchung) {
    if (!confirm(T.kasse.stornoFrage)) return;
    await eintragen(ART.startgeldStorniert, { buchung: b.id });
  }
  async function streichen() {
    const l = ohneCheckin(z);
    if (!l.length) {
      hinweis = T.kasse.nichtsZuStreichen;
      return;
    }
    if (!confirm(T.kasse.streichenFrage(l.length))) return;
    await alsEineAktion(async () => {
      for (const m of l) await eintragen(ART.teilnehmerAbgemeldet, { konkurrenz: m.konkurrenz, id: m.teilnehmer });
    });
    hinweis = T.kasse.gestrichen(l.length);
  }
  function giroFuer(x: KassenZeile): string | null {
    const k = z.kasse;
    if (!k?.iban) return null;
    const cent = centAus(betrag) ?? x.offen;
    return giroCode({ empfaenger: k.empfaenger || k.aussteller, iban: k.iban, bic: k.bic, betrag: cent && cent > 0 ? cent : 0, zweck: T.kasse.zweck(z.name, x.name) });
  }
  function zeit(iso: string) {
    return new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }
  /** Beträge und Siegprämien (ab 0.21 unten, aufklappbar) – Aufklapp-Zustand selbst gemerkt */
  let betraegeAuf = $state(false);
  /** Ab 0.23: alphabetisch von oben nach unten, dann links nach rechts (mind. 22rem je Spalte) */
  let listenBreite = $state(0);
  const spalten = $derived(spaltenweise(gefiltert, Math.max(1, Math.floor((listenBreite + 24) / (22 * 16 + 24)))));
  const fehlen = $derived(summe.gemeldet - summe.da);
  function jahrgaenge(x: KassenZeile): number[] {
    return [...new Set(x.posten.flatMap((p) => p.ermaessigtJahrgang === null ? [] : [p.ermaessigtJahrgang]))];
  }
</script>

<!-- ab 0.21: oben Check-in, darunter die Meldungen (mehrspaltig), Beträge und Siegprämien aufklappbar am Ende -->
<div class="kasse-raster">
<section class="karte uebersicht">
  <!-- ab 0.23: Knöpfe neben der Überschrift, „streichen“ ganz rechts; groß, wie viele noch fehlen -->
  <div class="titel-zeile">
    <h2>{mitStartgeld ? T.kasse.titel : T.kasse.titelCheckin}<Hilfe text={mitStartgeld ? T.kasse.hilfe : T.kasse.hilfeCheckin} /></h2>
    <div class="titel-knoepfe">
      {#if darfZahlung}<a class="knopf zweit" href={linkZu(`druck/${turnierId}/kasse`)} data-testid="kasse-druck">{mitStartgeld ? T.kasse.kassenliste : T.kasse.checkinListe}</a>{/if}
      {#if leitung}
        <span class="streichen"><button class="gefahr" onclick={streichen} data-testid="kasse-streichen">{T.kasse.streichen}</button><Hilfe text={T.kasse.streichenHilfe} /></span>
      {/if}
    </div>
  </div>
  <p class="stand-zeile">
    {#if summe.gemeldet}<strong class="fehlen" class:keine={fehlen === 0} data-testid="kasse-fehlen">{fehlen === 0 ? T.kasse.alleDa : T.kasse.fehlen(fehlen)}</strong>{/if}
    <span class="leise" data-testid="kasse-checkin">{T.kasse.summeText(summe.da, summe.gemeldet)}{#if mitStartgeld && summe.offen > 0} · <span class="rot">{T.kasse.offen}: {euro(summe.offen)}</span>{/if}</span>
  </p>
  {#if leitung}
    <div class="label-zeile pflicht"><label class="haken"><input type="checkbox" checked={z.checkinPflicht} onchange={(e) => pflichtSetzen(e.currentTarget.checked)} data-testid="checkin-pflicht" /> {T.checkin.pflicht}</label><Hilfe text={T.checkin.pflichtHilfe} /></div>
  {/if}
</section>

{#if darfCheckin && ((z.checkinPflicht && offeneKonkurrenzen.length) || mannschaften.length)}
<div class="neben raster-pc">
{#if z.checkinPflicht && offeneKonkurrenzen.length}
  <section class="karte" data-testid="checkin-konkurrenzen">
    <h2>{T.checkin.konkurrenzen}</h2>
    {#each offeneKonkurrenzen as k (k.id)}
      <h3>{k.einst.name}</h3>
      <CheckinKonkurrenz {z} {k} {leitung} {eintragen} />
    {/each}
  </section>
{/if}

{#if mannschaften.length}
  <section class="karte" data-testid="kasse-mannschaften">
    <h2>{T.checkin.mannschaften}<Hilfe text={T.checkin.mannschaftHilfe} /></h2>
    <ul class="liste">
      {#each mannschaften as { k, m } (`${k.id}|${m.id}`)}
        {@const a = mannschaftAnwesend(z, k, m.id)}
        {@const offen = mitStartgeld ? offenFuer(m.spieler) : 0}
        <li class="reihe">
          <span class="wachsen"><strong>{m.name}</strong> <span class="leise">· {k.einst.name}</span><br /><span class="leise" class:warn={a.da < a.min}>{T.checkin.mannschaftStand(a.da, m.spieler.length)}{a.da < a.min ? ` – ${T.mannschaft.unterbesetzt(a.da, a.min)}` : ''}</span></span>
          {#if a.da < m.spieler.length || offen > 0}
            <button class="zweit klein ok" onclick={() => mannschaftVorschlagen(m.spieler, m.name, m.fuehrer)} data-testid="mannschaft-da">{T.checkin.mannschaftDa(mitStartgeld && offen > 0 ? euro(offen) : '')}</button>
          {:else}
            <span class="marke">✓ {T.kasse.da}</span>
          {/if}
        </li>
      {/each}
    </ul>
    {#if vorschlag}
      <fieldset data-testid="mannschaft-checkin-vorschlag">
        <legend>Anwesenheit für {vorschlag.name}</legend>
        {#each vorschlag.spieler as id (id)}
          <label class="haken">
            <input type="checkbox" value={id} bind:group={ausgewaehlt} disabled={uebernimmt} />
            {spielerName(z.spieler[id]!)}
          </label>
        {/each}
        <div class="reihe">
          <button type="button" class="ok" disabled={uebernimmt || !ausgewaehlt.length} onclick={vorschlagUebernehmen}>Check-in übernehmen</button>
          <button type="button" class="zweit" disabled={uebernimmt} onclick={() => (vorschlag = null)}>Abbrechen</button>
        </div>
      </fieldset>
    {/if}
  </section>
{/if}
</div>
{/if}

<div class="hinweise">
{#if hinweis}<div class="meldung ok" role="status">{hinweis}</div>{/if}
{#if fehler && !offen}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
</div>

<div class="haupt">
{#if !z.spielerReihe.length}
  <p class="leise">{T.kasse.keineSpieler}</p>
{:else}
  <div class="werkzeug">
    <input bind:value={suche} placeholder={T.kasse.suche} aria-label={T.kasse.suche} type="search" autocomplete="off" />
    <div class="chips" role="group" aria-label="Filter">
      {#each ['alle', 'fehlt', 'offen', 'da'] as f (f)}
        {#if f !== 'offen' || mitStartgeld}
          <button class="chip" class:aktiv={filter === f} aria-pressed={filter === f} onclick={() => (filter = f as typeof filter)}>{T.kasse.filter[f]}</button>
        {/if}
      {/each}
    </div>
  </div>
  <div class="kasse-spalten" bind:clientWidth={listenBreite} style="--spalten:{spalten.length}" data-testid="kasse-liste">
  {#each spalten as spalte, i (i)}
  <ul class="liste kasse-spalte">
    {#each spalte as x (x.spieler)}
      <li class="zeile" class:da={x.da}>
        <div class="oben">
          {#if darfCheckin}<button class="checkin" class:an={x.da} aria-pressed={x.da} onclick={() => checkin(x)} data-testid="checkin">{x.da ? `✓ ${T.kasse.da}` : T.kasse.nichtDa}</button>
          {:else}<span class="marke">{x.da ? T.kasse.da : T.kasse.nichtDa}</span>{/if}
          <div class="wachsen name">
            <strong>{x.sortName}</strong>
            {#if x.verein}<span class="leise"> · {x.verein}</span>{/if}
            {#if mitStartgeld}
              {#each jahrgaenge(x) as jahrgang (jahrgang)}
                <div class="ermaessigt" data-testid="kasse-ermaessigt">{T.kasse.ermaessigtSelbstauskunft(jahrgang)}</div>
              {/each}
              <div class="leise">
                {#if x.soll === 0 && x.bezahlt === 0}{T.kasse.nichts}
                {:else if x.offen > 0}<span class="rot">{T.kasse.offen}: {euro(x.offen)}</span> · {T.kasse.soll} {euro(x.soll)}
                {:else if x.offen < 0}{T.kasse.zuviel}: {euro(-x.offen)}
                {:else}✓ {T.kasse.bezahlt} {euro(x.bezahlt)}{x.erlassen ? ` · ${T.kasse.erlassen} ${euro(x.erlassen)}` : ''}{/if}
              </div>
            {/if}
          </div>
          {#if mitStartgeld}
            <!-- ab 0.25: feste Breite rechts, damit alle €-Knöpfe einer Spalte untereinander stehen -->
            <button class="zweit klein geld" aria-expanded={offen === x.spieler} aria-label={T.kasse.kassierenFuer(x.name)} title={T.kasse.kassierenFuer(x.name)} onclick={() => aufklappen(x)} data-testid="kassieren">€</button>
          {/if}
        </div>
        {#if leitung && pinToken && x.da}
          <div class="pin-ausgabe">
            <button type="button" class="zweit klein" aria-expanded={pin?.spieler === x.spieler} disabled={pinLaedt} onclick={() => pinAusgeben(x)}>
              {pin?.spieler === x.spieler ? 'Kennung ausblenden' : 'Kennung ausgeben'}
            </button>
            {#if pin?.spieler === x.spieler}
              <strong data-testid="checkin-pin">{pinAnzeige(pin.wert)}</strong>
              <button type="button" class="zweit klein" onclick={pinKopieren}>Kennung kopieren</button>
            {/if}
          </div>
        {/if}
        {#if offen === x.spieler}
          <div class="kassieren">
            {#if x.posten.length}<p class="leise">{x.posten.map((p) => `${p.name} ${euro(p.betrag)}${p.ermaessigtJahrgang !== null ? ` · ${T.kasse.ermaessigtSelbstauskunft(p.ermaessigtJahrgang)}` : ''}`).join(' · ')}</p>{/if}
            <div class="label-zeile"><label for="kb-{x.spieler}">{T.kasse.betrag}</label><Hilfe text={T.kasse.betragHilfe} /></div>
            <input id="kb-{x.spieler}" bind:value={betrag} inputmode="decimal" autocomplete="off" data-testid="kasse-betrag" />
            <div class="chips" role="radiogroup" aria-label={T.kasse.betrag}>
              {#each ['bar', 'ueberweisung', 'erlassen'] as a (a)}
                <button class="chip" class:aktiv={art === a} role="radio" aria-checked={art === a} onclick={() => (art = a as Buchung['art'])}>{T.kasse.arten[a]}</button>
              {/each}
            </div>
            {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
            <div class="reihe">
              <button class="ok" onclick={() => buchen(x)} data-testid="kasse-buchen">{T.kasse.buchen}</button>
              {#if z.kasse?.iban}<button class="zweit" onclick={() => (giro = giro ? null : giroFuer(x))}>{T.kasse.giroCode}</button>{/if}
            </div>
            {#if giro}
              <p class="leise">{T.kasse.giroCodeText}</p>
              <QrCode text={giro} groesse={200} label={T.kasse.giroCode} />
            {/if}
            {#if x.buchungen.length}
              <ul class="buchungen">
                {#each x.buchungen as b (b.id)}
                  <li class:storniert={!!b.storniert}>
                    <span class="wachsen">{quittungsNr(b)} · {euro(b.betrag)} {T.kasse.arten[b.art]} · {zeit(b.zeit)}{b.von ? ` · ${b.von}` : ''}{b.storniert ? ` · ${T.kasse.storniertAm(zeit(b.storniert.zeit), b.storniert.von)}` : ''}</span>
                    {#if b.art !== 'erlassen'}<a class="knopf zweit klein" href={linkZu(`druck/${turnierId}/quittungen/${b.id}`)}>{T.kasse.quittung}</a>{/if}
                    {#if !b.storniert}<button class="gefahr klein" onclick={() => stornieren(b)}>{T.kasse.stornieren}</button>{/if}
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
  {/each}
  </div>
  {#if !gefiltert.length}<p class="leise">{T.kasse.keineTreffer}</p>{/if}
{/if}
</div>

{#if mitStartgeld}
  <details class="karte betraege" bind:open={betraegeAuf} data-testid="kasse-betraege">
    <summary><h2>{T.kasse.betraegeTitel}</h2><span class="leise">{T.kasse.betraegeKurz(euro(summe.soll), euro(summe.offen))}</span></summary>
    <dl class="summe" data-testid="kasse-summe">
      <div><dt>{T.kasse.soll}</dt><dd>{euro(summe.soll)}</dd></div>
      <div><dt>{T.kasse.arten.bar}</dt><dd>{euro(summe.bar)}</dd></div>
      <div><dt>{T.kasse.arten.ueberweisung}</dt><dd>{euro(summe.ueberweisung)}</dd></div>
      <div><dt>{T.kasse.erlassen}</dt><dd>{euro(summe.erlassen)}</dd></div>
      <div><dt>{T.kasse.offen}</dt><dd class:rot={summe.offen > 0}>{euro(summe.offen)}</dd></div>
    </dl>
    {#if leitung && !z.kasse?.aussteller}<p class="leise">{T.kasse.einrichtenText}</p>{/if}
    <!-- ab 0.23: Siegprämien nur für die Turnierleitung (Helfer mit Aufgabe „Kasse“ sehen sie nicht) -->
    {#if leitung}
      <section class="praemien" data-testid="kasse-praemien">
        <h3>{T.praemie.titel}<Hilfe text={T.praemie.hilfe} /></h3>
        <p class="meldung info steuer">{T.praemie.steuer}</p>
        <div class="praemien-raster">
          {#each z.konkurrenzReihe.map((id) => z.konkurrenzen[id]!).filter((k) => k.einst.startgeld) as k (k.id)}
            <PraemieKarte {z} {k} {leitung} {turnierId} {eintragen} />
          {/each}
        </div>
      </section>
    {/if}
  </details>
{/if}
</div>

<style>
  .ermaessigt { color: var(--orange-text); font-weight: 700; margin-top: 3px; overflow-wrap: anywhere; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; margin: 0; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .pflicht { margin-top: 8px; }
  .warn { color: var(--orange-text); font-weight: 600; }
  h2 { display: flex; align-items: center; gap: 4px; }
  .summe { display: grid; grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr)); gap: 8px; margin: 8px 0 12px; }
  .summe div { background: var(--grund); border-radius: 8px; padding: 8px 10px; }
  .summe dt { font-size: 0.85rem; color: var(--leise); }
  .summe dd { margin: 0; font-weight: 700; font-size: 1.1rem; }
  .rot { color: var(--rot, #b00020); font-weight: 700; }
  .werkzeug { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { border-radius: 999px; padding: 0 14px; }
  .pin-ausgabe { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; margin-top: .5rem; }
  .pin-ausgabe strong { font-variant-numeric: tabular-nums; }
  .zeile .oben { display: flex; gap: 10px; align-items: center; }
  .name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
  .geld { flex: none; width: 48px; min-width: 48px; padding: 0; margin-left: auto; font-size: 1.15rem; font-weight: 700; }
  .checkin { flex: none; min-width: 6.5rem; min-height: 48px; font-weight: 700; background: var(--flaeche); color: var(--text); border: 2px solid var(--linie); }
  .checkin.an { background: var(--k-ok); color: var(--k-ok-text); border-color: var(--k-ok); }
  .kassieren { margin-top: 10px; padding: 10px; border-radius: 10px; background: var(--grund); display: flex; flex-direction: column; gap: 8px; }
  .buchungen { list-style: none; padding: 0; margin: 4px 0 0; display: flex; flex-direction: column; gap: 6px; }
  .buchungen li { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .buchungen li.storniert .wachsen { text-decoration: line-through; color: var(--leise); }
  /* Meldungen spaltenweise (ab 0.23): erst nach unten, dann nach rechts */
  .kasse-spalten { display: grid; grid-template-columns: repeat(var(--spalten), minmax(0, 1fr)); gap: 0 24px; align-items: start; }
  .titel-zeile { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
  .titel-zeile h2 { margin: 0; }
  .titel-knoepfe { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; flex: 1 1 auto; }
  .titel-knoepfe .streichen { margin-left: auto; display: inline-flex; align-items: center; }
  .stand-zeile { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; margin: 10px 0 0; }
  .fehlen { font-size: 1.6rem; line-height: 1.2; color: var(--t-warn, var(--orange-text)); }
  .fehlen.keine { color: var(--t-ok); }
  .neben { margin-bottom: var(--abstand); }
  .neben > .karte { margin-bottom: 0; }
  .betraege { margin-top: var(--abstand); }
  .betraege > summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; min-height: 44px; cursor: pointer; }
  .betraege > summary h2 { margin: 0; font-size: 1.15rem; }
  .praemien h3 { display: flex; align-items: center; gap: 4px; }
  .praemien-raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr)); gap: 12px; }
  @media (min-width: 1100px) {
    .werkzeug { flex-direction: row; align-items: center; flex-wrap: wrap; }
    .werkzeug input { flex: 1 1 18rem; width: auto; max-width: 28rem; }
  }
</style>
