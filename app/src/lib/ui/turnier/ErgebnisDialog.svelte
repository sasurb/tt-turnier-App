<script lang="ts">
  import { ergebnisHerkunft, spielNummer } from '../../engine/abfragen';
  import { seiteVon, fortsetzungFolgen, freieTischeFuerFortsetzung } from '../../engine/zustand';
  import { abhaengigeMitErgebnis } from '../../engine/ko';
  import { ART, type Aufgabe, type Rolle } from '@shared/protokoll';
  import { T } from '../../texte';
  import Hilfe from '../Hilfe.svelte';
  import { eingabeAntippen, eingabeAntippenLeitstand, setzeEingabeAntippen, setzeEingabeAntippenLeitstand } from '../../einstellungen';
  import { name, nameLang, vorgabeVon } from '../../engine/abfragen';
  import { istRundenModus } from '../../engine/runden';
  import { ergebnisText, ergebnisWerten, gewinnSaetze, satzAusVerliererpunkten } from '../../engine/ergebnis';
  import { einstFuer, festeSaetzeVon, type Ergebnis, type ErgebnisEingabe, type ErgebnisEintrag, type KonkurrenzZustand, type Seite, type Spiel } from '../../engine/modell';
  import type { TurnierZustand } from '../../engine/zustand';

  let {
    z,
    k,
    spiel,
    rolle,
    ich,
    helfer = false,
    aufgaben = [],
    eintragen,
    schliessen,
    namen = null,
    seite = undefined,
    untertitel = null,
    imLeitstand = false,
  }: {
    z: TurnierZustand;
    k: KonkurrenzZustand;
    spiel: Spiel;
    rolle: Rolle;
    ich: string | null;
    /** Spieler mit Helfer-Recht: fremde Spiele amtlich, eigene wie ein Spieler */
    helfer?: boolean;
    /** Aufgaben der Helferkennung (Ergebnisse, Oberschiedsrichter …); Leitung hat alle */
    aufgaben?: readonly Aufgabe[];
    eintragen: (art: string, daten: Record<string, unknown>) => Promise<unknown>;
    schliessen: () => void;
    /** Ab 08.12.2026: im Leitstand geöffnet – dort ist „Antippen“ Standard (eigene Geräte-Einstellung) */
    imLeitstand?: boolean;
    /** Teilspiel einer Mannschafts-Begegnung: Anzeigenamen der Seiten (Spieler) statt der Teilnehmer */
    namen?: [string, string] | null;
    /** Teilspiel: eigene Seite (null = nicht beteiligt); fehlt = aus der Meldung ermitteln */
    seite?: Seite | null;
    untertitel?: string | null;
  } = $props();

  const leitung = $derived(rolle === 'leitung' || rolle === 'admin' || rolle === 'veranstalter');
  const meineSeite = $derived<Seite | null>(seite !== undefined ? seite : rolle === 'spieler' ? seiteVon(k, spiel, ich) : null);
  /** Anfechtungen entscheiden und Ergebnisse löschen: Leitung und Oberschiedsrichter */
  const entscheidet = $derived(leitung || aufgaben.includes('oberschiri'));
  const amtlich = $derived(leitung || (rolle === 'helfer' && (aufgaben.includes('ergebnisse') || aufgaben.includes('oberschiri'))) || (helfer && meineSeite === null));
  const darf = $derived(amtlich || meineSeite !== null);
  const nurSaetze = $derived(k.einst.eingabe === 'saetze');
  /** Feste Satzzahl (Schweizer/Cup): alle Sätze werden gespielt, Unentschieden möglich */
  const feste = $derived(festeSaetzeVon(k.einst));
  /** Gewinnsätze dieses Spiels (zweite Stufe ggf. abweichend) */
  const bestOf = $derived(einstFuer(k, spiel).bestOf);
  const gewinn = $derived(gewinnSaetze(bestOf));
  const vorgabe = $derived(namen ? null : vorgabeVon(z, k, spiel));
  function formatiertesErgebnis(e: Ergebnis): string {
    const sieger = e.gewinner ? (namen?.[e.gewinner === 'a' ? 0 : 1] ?? nameLang(z, spiel[e.gewinner], k)) : undefined;
    return ergebnisText(e, 'a', sieger);
  }
  const nameA = $derived((namen ? namen[0] : nameLang(z, spiel.a)) + (meineSeite === 'a' ? ` (${T.erg.du})` : ''));
  const nameB = $derived((namen ? namen[1] : nameLang(z, spiel.b)) + (meineSeite === 'b' ? ` (${T.erg.du})` : ''));
  const kannEintragen = $derived(darf && (spiel.status === 'offen' || spiel.status === 'gespielt') && !spiel.gestrichen && !spiel.gesperrt && !(spiel.kampflosDurchRueckzug && !spiel.eintrag));

  // Formular
  type Zeile = { gewinner: Seite | null; verlierer: string; a?: string; b?: string };
  let manuell = $state(false);
  /** Ballpunkte antippen statt tippen (Geräte-Einstellung, 0.26) */
  // svelte-ignore state_referenced_locally
  let antippen = $state(imLeitstand ? eingabeAntippenLeitstand() : eingabeAntippen());
  /** Knöpfe für die Klick-Eingabe: 0–19; ab 07.12.2026 schaltet „>19“ auf 20–39 um („<19“ zurück), darüber „+1“ */
  const ZAHLEN = Array.from({ length: 20 }, (_, i) => i);
  /** Umschaltung je Zahlenreihe (Satz und Seite); ohne Wahl entscheidet der eingetragene Wert */
  let hoch = $state<Record<string, boolean>>({});
  const istHoch = (key: string, wert: string) => hoch[key] ?? (wert !== '' && Number(wert) >= 20);
  function antippenSetzen(an: boolean) {
    antippen = an;
    if (imLeitstand) setzeEingabeAntippenLeitstand(an);
    else setzeEingabeAntippen(an);
  }
  /** Ab 0.27: Beim Antippen werden fertige Sätze eingeklappt; hier stehen die Sätze, die gerade berichtigt werden */
  let berichtigen = $state<Record<number, boolean>>({});
  function zeileFertig(z: Zeile): boolean {
    return manuell ? !!z.a && !!z.b : !!z.gewinner && z.verlierer !== '';
  }
  function zeilenPunkte(z: Zeile): [number, number] {
    return manuell ? [Number(z.a), Number(z.b)] : satzAusVerliererpunkten(z.gewinner!, Number(z.verlierer));
  }
  // svelte-ignore state_referenced_locally
  const vorlage = spiel.eintrag?.eingabe ?? spiel.fortsetzung;
  // svelte-ignore state_referenced_locally
  const gespeichert = spiel.stationsSaetze ?? [];
  // svelte-ignore state_referenced_locally
  const gespielteBalle = vorlage?.saetze ?? (nurSaetze ? [] : gespeichert);
  const anfangsSiegeA = gespeichert.filter(([a, b]) => a > b).length;
  let art = $state<'normal' | 'kampflos' | 'aufgabe'>(vorlage?.kampflos ? 'kampflos' : vorlage?.aufgabe ? 'aufgabe' : 'normal');
  const leereZeile: Zeile = { gewinner: null, verlierer: '' };
  let zeilen = $state<Zeile[]>([
    ...gespielteBalle.map(([a, b]): Zeile => ({ gewinner: a > b ? 'a' : 'b', verlierer: String(Math.min(a, b)) })),
    ...(!vorlage || !gespielteBalle.length ? [leereZeile] : []),
  ]);
  let stand = $state<[number, number] | null>(vorlage?.stand ?? (gespeichert.length ? [anfangsSiegeA, gespeichert.length - anfangsSiegeA] : null));
  let wer = $state<Seite | null>(vorlage?.kampflos ?? vorlage?.aufgabe ?? null);
  let laufendA = $state(String(vorlage?.laufend?.[0] ?? ''));
  let laufendB = $state(String(vorlage?.laufend?.[1] ?? ''));
  // svelte-ignore state_referenced_locally
  let formOffen = $state(!spiel.eintrag);
  let fehler = $state('');
  let sendet = $state(false);

  function saetzeAusZeilen(): [number, number][] {
    const l: [number, number][] = [];
    for (const z of zeilen) {
      if (manuell) {
        if (!z.a || !z.b) break;
        l.push([Number(z.a), Number(z.b)]);
        continue;
      }
      if (!z.gewinner || z.verlierer === '') break;
      const v = Number(z.verlierer);
      if (!Number.isInteger(v) || v < 0) break;
      l.push(satzAusVerliererpunkten(z.gewinner, v));
    }
    return l;
  }

  function eingabeWechseln() {
    for (const z of zeilen) {
      if (manuell) {
        if (z.a && z.b && Number(z.a) !== Number(z.b)) {
          z.gewinner = Number(z.a) > Number(z.b) ? 'a' : 'b';
          z.verlierer = String(Math.min(Number(z.a), Number(z.b)));
        } else {
          z.gewinner = null;
          z.verlierer = '';
        }
      } else if (z.gewinner && z.verlierer !== '') {
        const [a, b] = satzAusVerliererpunkten(z.gewinner, Number(z.verlierer));
        z.a = String(a);
        z.b = String(b);
      }
    }
    manuell = !manuell;
  }

  const eingabe = $derived.by((): ErgebnisEingabe => {
    if (art === 'kampflos') return wer ? { kampflos: wer } : {};
    if (art === 'aufgabe') {
      if (!wer) return {};
      if (nurSaetze) return { aufgabe: wer, stand: stand ?? [0, 0] };
      return { aufgabe: wer, saetze: saetzeAusZeilen(), laufend: [Number(laufendA) || 0, Number(laufendB) || 0] };
    }
    return nurSaetze ? (stand ? { stand } : {}) : { saetze: saetzeAusZeilen() };
  });
  const wertung = $derived(ergebnisWerten(eingabe, bestOf, k.einst.eingabe, feste));

  /** Wie viele Satzzeilen zeigen: bis entschieden, höchstens Best of */
  const satzStand = $derived.by(() => {
    let a = 0;
    let b = 0;
    for (const s of saetzeAusZeilen()) s[0] > s[1] ? a++ : b++;
    return [a, b] as const;
  });
  $effect(() => {
    if (art !== 'normal' && art !== 'aufgabe') return;
    const voll = zeilen.every((z) => manuell ? !!z.a && !!z.b : z.gewinner && z.verlierer !== '');
    const entschieden = feste ? saetzeAusZeilen().length >= feste : satzStand[0] >= gewinn || satzStand[1] >= gewinn;
    if (voll && !entschieden && zeilen.length < (feste ?? bestOf)) zeilen.push({ gewinner: null, verlierer: '' });
    // überflüssige leere Zeilen nach der Entscheidung entfernen
    if (entschieden && zeilen.length > saetzeAusZeilen().length) zeilen = zeilen.slice(0, saetzeAusZeilen().length);
  });

  const standWahl = $derived.by(() => {
    const l: [number, number][] = [];
    if (feste) {
      for (let a = feste; a >= 0; a--) l.push([a, feste - a]);
      return l;
    }
    for (let v = 0; v < gewinn; v++) l.push([gewinn, v]);
    for (let v = gewinn - 1; v >= 0; v--) l.push([v, gewinn]);
    return l;
  });

  /** Satzstand im Moment der Aufgabe: beide noch unter der Gewinnzahl */
  const standAufgabe = $derived.by(() => {
    const l: [number, number][] = [];
    if (feste) {
      for (let a = 0; a < feste; a++) for (let b = 0; a + b < feste; b++) l.push([a, b]);
      return l;
    }
    for (let a = 0; a < gewinn; a++) for (let b = 0; b < gewinn; b++) l.push([a, b]);
    return l;
  });

  async function senden(art: string, daten: Record<string, unknown>) {
    fehler = '';
    sendet = true;
    try {
      await eintragen(art, { konkurrenz: k.id, spiel: spiel.id, ...daten });
      schliessen();
    } catch (x) {
      fehler = x instanceof Error ? x.message : String(x);
    } finally {
      sendet = false;
    }
  }

  function speichern(e: SubmitEvent) {
    e.preventDefault();
    if (!wertung.ok) {
      fehler = wertung.fehler;
      return;
    }
    void senden(ART.spielErgebnis, { a: spiel.a, b: spiel.b, ergebnis: $state.snapshot(eingabe) });
  }

  function zeit(iso: string) {
    return new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }
  function vonText(x: ErgebnisEintrag) {
    return T.erg.von(x.von?.name, zeit(x.zeit));
  }

  let dialog: HTMLDialogElement | undefined = $state();
  $effect(() => {
    dialog?.showModal();
  });

  /** Ab 07.12.2026: Teilspiel einer Mannschaftsbegegnung (eigene ID „<Begegnung>~<n>“, Namen kommen vom Begegnungsdialog) */
  const istTeil = $derived(!!namen && k.einst.art === 'mannschaft' && spiel.id.includes('~'));
  const einfachFortsetzen = $derived(!istTeil && !namen && k.einst.art !== 'mannschaft' && spiel.status === 'offen' && !!spiel.ende && !spiel.eintrag && !!spiel.gestartet);
  const darfEinfachFortsetzen = $derived(leitung || (rolle === 'helfer' && aufgaben.includes('aufruf')));
  const kannFortsetzen = $derived(!z.abgeschlossen && !z.tagEnde && !spiel.gestrichen && !spiel.gesperrt && (einfachFortsetzen
    ? darfEinfachFortsetzen
    : leitung && (istTeil
      ? spiel.status === 'gespielt' && !!spiel.eintrag && spiel.stand === 'bestaetigt' && !(spiel.phase === 'ko' && (abhaengigeMitErgebnis(k, spiel).length > 0 || fortsetzungFolgen(k, spiel).length > 0))
      : !namen && k.einst.art !== 'mannschaft' && (!!spiel.ende || (spiel.status === 'gespielt' && !!spiel.eintrag))
        && (!spiel.eintrag || spiel.stand === 'bestaetigt'))));
  const folgespiele = $derived(istTeil ? [] : fortsetzungFolgen(k, spiel));
  const freieTische = $derived(freieTischeFuerFortsetzung(z));
  let fortsetzenOffen = $state(false);
  let tischFortsetzen = $state<number | null>(null);
  function fortsetzenStarten() {
    if (einfachFortsetzen) {
      tischFortsetzen = spiel.ende!.tisch;
      void fortsetzen();
      return;
    }
    // Teilspiel einer Begegnung, die noch am Tisch steht: bleibt dort, kein Tisch zu wählen
    if (istTeil && !spiel.ende) {
      tischFortsetzen = null;
      void fortsetzen();
      return;
    }
    const bisher = spiel.ende?.tisch ?? spiel.tisch;
    tischFortsetzen = bisher !== null && freieTische.includes(bisher) ? bisher : null;
    if (tischFortsetzen !== null && !folgespiele.length) {
      void fortsetzen();
    } else {
      fortsetzenOffen = true;
    }
  }
  async function fortsetzen() {
    await senden(ART.spielFortgesetzt, { tisch: tischFortsetzen, folgen: folgespiele.map(f => f.id), ergebnisEintrag: spiel.eintrag?.ereignis ?? null });
  }

  const gegnerHatEingetragen = $derived(!!spiel.eintrag && !spiel.eintrag.amtlich && meineSeite !== null && spiel.eintrag.seite !== meineSeite);
</script>

<dialog bind:this={dialog} onclose={schliessen} aria-labelledby="erg-titel">
  <div class="kopf">
    <div>
      <div class="leise">{#if spielNummer(spiel)}Spiel {spielNummer(spiel)} · {/if}{untertitel ?? k.einst.name}</div>
      <h2 id="erg-titel">{nameA} <span class="leise">–</span> {nameB}</h2>
      {#if vorgabe}<p class="vorgabe" data-testid="vorgabe">{T.spiele.vorgabe(nameLang(z, vorgabe.seite === 'a' ? spiel.a : spiel.b), vorgabe.punkte)}</p>{/if}
    </div>
    <button class="zweit klein neutral" onclick={() => dialog?.close()} aria-label={T.app.schliessen}>✕</button>
  </div>

  {#if kannFortsetzen}
    {#if fortsetzenOffen}
      <section class="karte" data-testid="spiel-fortsetzen-vorschau">
        <h3>Spiel fortsetzen</h3>
        {#if folgespiele.length}
          <p>Bei der Fortsetzung werden die Aufrufe und Ergebnisse der folgenden Spiele zurückgesetzt. Die Paarungen ergeben sich neu, sobald das Ergebnis feststeht.</p>
          <ul>
            {#each folgespiele as f (f.id)}
              <li>Spiel {spielNummer(f)} · {nameLang(z, f.a, k)} – {nameLang(z, f.b, k)}</li>
            {/each}
          </ul>
        {/if}
        <label for="fortsetzen-tisch">Tisch zuweisen</label>
        <select id="fortsetzen-tisch" bind:value={tischFortsetzen}>
          <option value={null}>Später zuweisen</option>
          {#each freieTische as tisch (tisch)}<option value={tisch}>Tisch {tisch}</option>{/each}
        </select>
        <div class="reihe">
          <button type="button" class="warn" onclick={fortsetzen} disabled={sendet}>Fortsetzung bestätigen</button>
          <button type="button" class="zweit" onclick={() => (fortsetzenOffen = false)}>Abbrechen</button>
        </div>
      </section>
    {:else}
      <button type="button" class="zweit" onclick={fortsetzenStarten} disabled={sendet} data-testid="spiel-fortsetzen">Spiel fortsetzen</button>
    {/if}
  {/if}

  {#if spiel.ergebnis}
    <div class="aktuell">
      <strong class="gross">{formatiertesErgebnis(spiel.ergebnis)}</strong>
      {#if spiel.stand === 'angefochten' || spiel.stand === 'konflikt'}<span class="marke stand-{spiel.stand}">{T.spiele[spiel.stand]}</span>{/if}
      {#if ergebnisHerkunft(spiel)}<span class="leise">{ergebnisHerkunft(spiel)}</span>{/if}
      {#if spiel.kampflosDurchRueckzug}<span class="marke">{T.spiele.kampflosRueckzug}</span>{/if}
      {#if spiel.gestrichen}<span class="marke">{T.spiele.gestrichen}</span>{/if}

      {#if spiel.angefochtenVon?.name}<div class="leise">{T.erg.angefochtenVon(spiel.angefochtenVon.name)}</div>{/if}
    </div>
  {/if}

  {#if entscheidet && spiel.alternativen.length}
    <p>{T.erg.entscheidenText}</p>
    <ul class="liste">
      {#each spiel.alternativen as alt (alt.ereignis)}
        <li class="reihe zwischen">
          <span><strong>{formatiertesErgebnis(alt.ergebnis)}</strong><br /><span class="leise">{vonText(alt)}</span></span>
          <button class="klein ok" disabled={sendet} onclick={() => senden(ART.spielEntschieden, { ereignis: alt.ereignis })}>{T.erg.entscheiden}</button>
        </li>
      {/each}
    </ul>
  {:else if entscheidet && spiel.stand === 'angefochten' && spiel.eintrag}
    <p>{T.erg.entscheidenText}</p>
    <button class="breit ok" disabled={sendet} onclick={() => senden(ART.spielEntschieden, { ereignis: spiel.eintrag!.ereignis })}>{T.erg.entscheiden}: {formatiertesErgebnis(spiel.eintrag.ergebnis)}</button>
  {/if}

  {#if gegnerHatEingetragen && spiel.stand === 'eingetragen' && !formOffen}
    <div class="stapel">
      <button class="breit ok" disabled={sendet} onclick={() => senden(ART.spielBestaetigt, { ereignis: spiel.eintrag!.ereignis })}>{T.erg.bestaetigen}</button>
      <p class="leise">{T.erg.anfechtenText}</p>
      <div class="reihe">
        <button class="zweit ok" onclick={() => (formOffen = true)}>{T.spiele.eintragen}</button>
        <button
          class="gefahr"
          disabled={sendet}
          onclick={() => confirm(T.erg.anfechtenFrage) && senden(ART.spielAngefochten, { ereignis: spiel.eintrag!.ereignis })}>{T.erg.anfechten}</button
        >
      </div>
    </div>
  {:else if meineSeite && spiel.eintrag?.amtlich && spiel.stand === 'bestaetigt'}
    <p class="meldung info">{T.erg.amtlicherEintrag(spiel.eintrag.von)} Stimmt etwas nicht, sprich bitte die Leitung an.</p>
  {:else if !darf && rolle === 'spieler'}
    <p class="meldung info">{T.erg.nurEigene}</p>
  {:else if !darf && rolle === 'helfer'}
    <p class="meldung info">{T.aufgaben.keineErgebnisse}</p>
  {:else if kannEintragen && !formOffen}
    <button class="zweit breit" onclick={() => (formOffen = true)}>{spiel.eintrag ? 'Ergebnis ändern' : T.spiele.eintragen}</button>
  {/if}

  {#if kannEintragen && formOffen}
    <form onsubmit={speichern}>
      <div class="arten" role="radiogroup" aria-label="Art">
        {#each ['normal', 'kampflos', 'aufgabe'] as const as a (a)}
          <button type="button" role="radio" aria-checked={art === a} class="chip" class:aktiv={art === a} onclick={() => (art = a)}>{T.erg.art[a]}</button>
        {/each}
      </div>

      {#if art !== 'normal'}
        <fieldset>
          <legend>{art === 'kampflos' ? T.erg.werKampflos : T.erg.werAufgabe}</legend>
          <div class="seiten">
            <button type="button" class="chip" class:aktiv={wer === 'a'} aria-pressed={wer === 'a'} onclick={() => (wer = 'a')}>{nameA}</button>
            <button type="button" class="chip" class:aktiv={wer === 'b'} aria-pressed={wer === 'b'} onclick={() => (wer = 'b')}>{nameB}</button>
          </div>
        </fieldset>
        {#if spiel.phase === 'gruppen' && k.einst.rueckzug === 'wo' && !istRundenModus(k.einst.modus)}<p class="leise">{T.erg.woHinweis}</p>{/if}
      {/if}

      {#if art !== 'kampflos'}
        {#if nurSaetze}
          <fieldset>
            <legend>{T.erg.stand}{art === 'aufgabe' ? ' bei Aufgabe' : ''}</legend>
            <div class="stand-wahl">
              {#each art === 'aufgabe' ? standAufgabe : standWahl as s (s.join(':'))}
                <button type="button" class="chip" class:aktiv={stand?.[0] === s[0] && stand?.[1] === s[1]} onclick={() => (stand = s)}>{s[0]}:{s[1]}</button>
              {/each}
            </div>
          </fieldset>
        {:else}
          <div class="reihe methoden">
            <button type="button" class="zweit" aria-pressed={manuell} onclick={eingabeWechseln}>{T.erg.beideBallpunkte}</button>
            <button type="button" class="zweit" data-testid="eingabe-methode" aria-label={T.erg.methodeUmstellen(antippen ? T.erg.methodeTippen : T.erg.methodeAntippen)} onclick={() => antippenSetzen(!antippen)}>{antippen ? T.erg.methodeTippen : T.erg.methodeAntippen}</button>
            <Hilfe text={T.erg.methodeHilfe} />
          </div>
          <p class="leise">{manuell ? T.erg.beideHilfe : T.erg.verliererHilfe}</p>
          {#if feste}<p class="leise" data-testid="feste-hinweis">{T.erg.festText(feste)}</p>{/if}

          {#snippet zahlwahl(wert: string, waehle: (n: number) => void, label: string, key: string)}
            {@const oben = istHoch(key, wert)}
            <div class="zahlwahl-block" role="group" aria-label={label}>
              <div class="zahlwahl">
                {#each ZAHLEN as z0 (z0)}
                  {@const n = z0 + (oben ? 20 : 0)}
                  <button type="button" class="zahl" class:aktiv={wert !== '' && Number(wert) === n} aria-pressed={wert !== '' && Number(wert) === n} aria-label="{label}: {n}" onclick={() => waehle(n)}>{n}</button>
                {/each}
              </div>
              <div class="zahl-schalter">
                {#if oben && wert !== '' && Number(wert) >= 39 && Number(wert) < 99}
                  <button type="button" class="zweit" aria-label="{label}: {Number(wert) + 1}" onclick={() => waehle(Number(wert) + 1)} data-testid="zahl-plus">+1</button>
                {/if}
                <button type="button" class="zweit" aria-label={oben ? T.erg.zahlenRunter(label) : T.erg.zahlenHoch(label)} onclick={() => (hoch[key] = !oben)} data-testid="zahl-umschalten">{oben ? '<19' : '>19'}</button>
              </div>
            </div>
          {/snippet}

          {#snippet satzgewinner(zeile: Zeile, i: number)}
            <div class="gewinnerwahl">
              <span class="gewinner-label">{T.erg.satzGewinner}</span>
              <div class="seiten" role="radiogroup" aria-label="{T.erg.satzGewinner} {i + 1}">
                {#each (['a', 'b'] as const) as seite (seite)}
                  <button type="button" role="radio" class="chip" class:aktiv={zeile.gewinner === seite} aria-checked={zeile.gewinner === seite} onclick={() => (zeile.gewinner = seite)}>
                    {#if zeile.gewinner === seite}<span class="gewinner-haken" aria-hidden="true">✓</span>{/if}
                    <span>{seite === 'a' ? nameA : nameB}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/snippet}

          {#each zeilen as zeile, i (i)}
            {#if antippen && zeileFertig(zeile) && !berichtigen[i]}
              {@const p = zeilenPunkte(zeile)}
              <div class="satz zu" data-testid="satz-{i + 1}">
                <span class="satz-nr">{T.erg.satz(i + 1)}</span>
                <span class="zu-text" data-testid="satz-kurz-{i + 1}" aria-label={T.erg.satzKurzAria(i + 1, nameA, p[0], p[1], nameB)}>
                  <span class:sieger={p[0] > p[1]}>{nameA}</span>
                  <strong class="zu-stand">{p[0]}:{p[1]}</strong>
                  <span class:sieger={p[1] > p[0]}>{nameB}</span>
                </span>
                <button type="button" class="zweit" aria-label={T.erg.berichtigenLabel(i + 1)} onclick={() => (berichtigen[i] = true)} data-testid="satz-berichtigen-{i + 1}">{T.erg.berichtigen}</button>
              </div>
            {:else if antippen}
              <div class="satz antippen" data-testid="satz-{i + 1}">
                <div class="satz-kopf">
                  <span class="satz-nr">{T.erg.satz(i + 1)}</span>
                  {#if !manuell && zeile.gewinner && zeile.verlierer !== ''}
                    {@const s = satzAusVerliererpunkten(zeile.gewinner, Number(zeile.verlierer))}
                    <span class="satz-erg">{s[0]}:{s[1]}</span>
                  {/if}
                  {#if berichtigen[i] && zeileFertig(zeile)}
                    <button type="button" class="ok" aria-label={T.erg.fertigLabel(i + 1)} onclick={() => (berichtigen[i] = false)} data-testid="satz-fertig-{i + 1}">{T.erg.fertig}</button>
                  {/if}
                </div>
                {#if manuell}
                  <div class="seite-wahl">
                    <span class="seite-name">{nameA}</span>
                    {@render zahlwahl(zeile.a ?? '', (n) => (zeile.a = String(n)), T.erg.punkteWaehlen(nameA), `${i}-a`)}
                  </div>
                  <div class="seite-wahl">
                    <span class="seite-name">{nameB}</span>
                    {@render zahlwahl(zeile.b ?? '', (n) => (zeile.b = String(n)), T.erg.punkteWaehlen(nameB), `${i}-b`)}
                  </div>
                {:else}
                  {@render satzgewinner(zeile, i)}
                  <div class="seite-wahl">
                    <span class="seite-name">{T.erg.verliererPunkte}</span>
                    {@render zahlwahl(zeile.verlierer, (n) => (zeile.verlierer = String(n)), T.erg.verliererPunkte, `${i}-v`)}
                  </div>
                {/if}
              </div>
            {:else}
              <div class="satz" data-testid="satz-{i + 1}">
                <span class="satz-nr">{T.erg.satz(i + 1)}</span>
                {#if manuell}
                  <label>{nameA}<input class="punkte" inputmode="numeric" pattern="[0-9]*" bind:value={zeile.a} /></label>
                  <label>{nameB}<input class="punkte" inputmode="numeric" pattern="[0-9]*" bind:value={zeile.b} /></label>
                {:else}
                {@render satzgewinner(zeile, i)}
                <input
                  class="punkte"
                  type="text"
                  inputmode="numeric"
                  pattern="[0-9]*"
                  aria-label="{T.erg.verliererPunkte} {T.erg.satz(i + 1)}"
                  placeholder={T.erg.verliererPunkte}
                  bind:value={zeile.verlierer}
                  oninput={(e) => (zeile.verlierer = e.currentTarget.value.replace(/\D/g, ''))}
                />
                {#if zeile.gewinner && zeile.verlierer !== ''}
                  {@const s = satzAusVerliererpunkten(zeile.gewinner, Number(zeile.verlierer))}
                  <span class="satz-erg">{s[0]}:{s[1]}</span>
                {/if}
                {/if}
              </div>
            {/if}
          {/each}
          {#if art === 'aufgabe'}
            <fieldset>
              <legend>{T.erg.laufend}</legend>
              <div class="reihe">
                <input class="punkte" inputmode="numeric" aria-label="{T.erg.laufend} {nameLang(z, spiel.a)}" bind:value={laufendA} placeholder={nameLang(z, spiel.a)} />
                <span>:</span>
                <input class="punkte" inputmode="numeric" aria-label="{T.erg.laufend} {nameLang(z, spiel.b)}" bind:value={laufendB} placeholder={nameLang(z, spiel.b)} />
              </div>
            </fieldset>
          {/if}
        {/if}
      {/if}

      <div class="vorschau" aria-live="polite">
        {#if wertung.ok}
          <strong>{formatiertesErgebnis(wertung.ergebnis)}</strong> – {wertung.ergebnis.gewinner === null ? T.erg.unentschieden : T.erg.gewinnt(wertung.ergebnis.gewinner === 'a' ? nameLang(z, spiel.a) : nameLang(z, spiel.b))}
        {:else}
          <span class="leise">{wertung.fehler}</span>
        {/if}
      </div>
      {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
      <button type="submit" class="breit ok" disabled={!wertung.ok || sendet}>{T.erg.speichern}</button>
    </form>
  {/if}

  {#if entscheidet && spiel.eintrag}
    <button class="gefahr breit unten" disabled={sendet} onclick={() => confirm(T.erg.zuruecksetzenFrage) && senden(ART.spielZurueckgesetzt, {})}>{T.erg.zuruecksetzen}</button>
  {/if}
  {#if fehler && !formOffen}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
</dialog>

<style>
  dialog {
    position: fixed;
    inset: 0;
    margin: auto;
    overflow-y: auto;
    overscroll-behavior: contain;
    width: min(34rem, 100vw);
    max-height: 100dvh;
    border: 0;
    border-radius: var(--radius);
    padding: var(--abstand);
    background: var(--flaeche);
    color: var(--text);
    box-shadow: 0 10px 40px rgb(0 0 0 / 30%);
  }
  dialog::backdrop { background: rgb(0 0 0 / 45%); }
  @media (max-width: 600px) {
    dialog { inset: 0 0 auto; margin: 0; width: 100vw; max-width: 100vw; border-radius: 0 0 var(--radius) var(--radius); padding-bottom: calc(var(--abstand) + env(safe-area-inset-bottom)); }
  }
  .kopf { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 8px; }
  .kopf h2 { margin: 0; overflow-wrap: anywhere; }
  .aktuell { padding: 10px 12px; border-radius: 10px; background: var(--grund); margin-bottom: 12px; }
  .gross { font-size: 1.15rem; margin-right: 8px; }
  .arten, .seiten, .stand-wahl { display: flex; gap: 8px; flex-wrap: wrap; }
  .arten { margin: 4px 0 8px; }
  .chip {
    min-height: 44px;
    background: var(--grund);
    color: var(--text);
    border: 2px solid var(--linie);
    font-weight: 600;
    padding: 6px 14px;
    flex: 1 1 auto;
  }
  .chip:hover { background: var(--grund); border-color: var(--blau); }
  .chip.aktiv { background: color-mix(in srgb, var(--blau) 14%, var(--flaeche)); border-color: var(--blau); color: var(--blau); }
  .satz { display: grid; grid-template-columns: 4.2rem 1fr 5.5rem auto auto; gap: 8px; align-items: center; margin-bottom: 10px; }
  .satz .seiten { flex-wrap: nowrap; }
  .satz .chip { padding: 6px 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  @media (max-width: 480px) {
    .satz { grid-template-columns: 1fr 4.5rem auto auto; }
    .satz-nr { grid-column: 1 / -1; font-weight: 600; }
    .satz .seiten { grid-column: 1 / 2; }
  }
  .gewinnerwahl { min-width: 0; }
  .gewinner-label { display: block; color: var(--leise); margin-bottom: 4px; font-size: .79rem; }
  .gewinnerwahl .chip { justify-content: flex-start; text-align: left; white-space: normal; }
  .gewinnerwahl .chip span { min-width: 0; overflow-wrap: anywhere; }
  .gewinnerwahl .chip.aktiv { color: var(--t-ok); border-color: var(--t-ok); background: color-mix(in srgb, var(--t-ok) 11%, var(--flaeche)); }
  .gewinner-haken { flex: none; font-weight: 800; }
  @media (max-width: 480px) {
    .satz:not(.antippen):not(.zu) { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    .satz .gewinnerwahl { grid-column: 1 / -1; }
  }
  .satz-erg { font-variant-numeric: tabular-nums; color: var(--leise); }
  input.punkte { text-align: center; font-size: 1.2rem; padding: 8px; max-width: 6rem; }
  .methoden { align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
  /* Antippen-Eingabe: Satzkarte mit Knopfreihen 0–20 je Seite */
  .satz.antippen { display: block; margin-bottom: 12px; padding: 8px 10px; border: 1px solid var(--linie); border-radius: 10px; }
  .satz.antippen .seiten { flex-wrap: wrap; margin-bottom: 4px; }
  .satz-kopf { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
  .satz-kopf .satz-nr { font-weight: 600; }
  .satz-kopf .satz-erg { margin-left: auto; font-size: 1.1rem; }
  .seite-wahl { margin: 6px 0; }
  .seite-name { display: block; font-weight: 600; margin-bottom: 4px; overflow-wrap: anywhere; }
  /* Ab 0.27: fertiger Satz eingeklappt – eine Zeile mit Namen, Satzstand und „Berichtigen“ */
  .satz.zu { display: flex; align-items: center; gap: 8px 10px; flex-wrap: wrap; margin-bottom: 8px; padding: 6px 10px; border: 1px solid var(--linie); border-radius: 10px; background: var(--grund); }
  .satz.zu .satz-nr { font-weight: 600; }
  .zu-text { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; }
  .zu-stand { font-variant-numeric: tabular-nums; font-size: 1.1rem; margin: 0 6px; }
  .zu-text .sieger { font-weight: 700; }
  .satz.zu button, .satz-kopf .ok { min-height: 44px; padding: 0 12px; }
  .zahlwahl { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: clamp(2px, .7vw, 6px); }
  .zahlwahl-block { display: grid; gap: 6px; }
  .zahl-schalter { display: flex; justify-content: flex-end; gap: 6px; }
  .zahl-schalter button { min-height: 44px; min-width: 56px; padding: 0 12px; font-variant-numeric: tabular-nums; }
  .zahl {
    min-width: 0;
    min-height: 44px;
    padding: 4px 0;
    font-size: clamp(.8rem, 3.2vw, 1rem);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    background: var(--grund);
    color: var(--text);
    border: 2px solid var(--linie);
    border-radius: 8px;
    flex: 0 0 auto;
  }
  .zahl:hover { border-color: var(--blau); }
  .zahl.aktiv { background: color-mix(in srgb, var(--blau) 16%, var(--flaeche)); border-color: var(--blau); color: var(--blau); }
  .vorschau { margin: 14px 0 10px; padding: 10px 12px; border-radius: 10px; border: 1px dashed var(--linie); }
  .zwischen { justify-content: space-between; }
  .unten { margin-top: 14px; }
  .marke.stand-angefochten, .marke.stand-konflikt { color: var(--rot); border-color: var(--rot); }
  .marke.stand-bestaetigt { color: var(--gruen); border-color: var(--gruen); }
  .vorgabe { margin: 4px 0 0; font-weight: 600; color: var(--blau); }
</style>
