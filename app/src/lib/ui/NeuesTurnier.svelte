<script lang="ts">
  /**
   * Neues Turnier mit Startassistent (ab 0.16): führt in 8 Schritten durch alles Wesentliche (Angaben, Betriebsart,
   * Konkurrenzarten, Spielsysteme, Leistungsklassen, Anmeldung/Kasse, Sichtbarkeit, Zugänge). „Turnier anlegen“ im
   * ersten Schritt legt sofort mit allen Arten und Spielsystemen an (alles später in den Einstellungen änderbar).
   */
  import { onMount } from 'svelte';
  import { ART, type KasseEinstellungen } from '@shared/protokoll';
  import { T } from '../texte';
  import { gehe, linkZu } from '../router.svelte';
  import { api, speicher } from '../dienste';
  import { app, anmeldungAbgelaufen, fehlerText } from '../app.svelte';
  import { lokaleTurnierId } from '../engine/ids';
  import { TurnierSitzung } from '../engine/turnier';
  import { anzeigeName, geraetId, setzeAnzeigeName, turnierMerken } from '../einstellungen';
  import Hilfe from './Hilfe.svelte';
  import TtrGrenzenWahl from './turnier/TtrGrenzenWahl.svelte';
  import { amGeraetDerZentrale, istZentrale } from '../zentrale.svelte';
  import { ALLE_ARTEN, MODI, MODI_MANNSCHAFT, STANDARD_ANGABEN, type Angabe, type KonkurrenzArt, type Modus } from '../engine/modell';
  import { STANDARD_AUSWAHL, auswahlOrdnen, auswahlPruefen } from '../engine/auswahl';
  import { aktiveSparte, setzeAktiveSparte, spartenName, spartenZumAnlegen } from '../sparte.svelte';
  import { turnierKennungEingabe, wunschKennungGueltig } from '../code';

  let name = $state('');
  let enddatum = $state('');
  let datum = $state(new Date().toISOString().slice(0, 10));
  let leiter = $state(anzeigeName());
  let ort = $state('');
  let tische = $state('');
  let fehler = $state('');
  let laeuft = $state(false);
  /* Ab 0.17: Sparte, Turnierkennung, Jugendturnier, Löschfrist */
  const mitSparten = $derived(app.server.art === 'bereit' && !!app.server.info.sparten && !!app.sitzung);
  const anlegbar = $derived(spartenZumAnlegen());
  let sparteId = $state<number | null>(aktiveSparte()?.anlegen ? (aktiveSparte()?.id ?? null) : null);
  let kennungArt = $state<'zufall' | 'wunsch'>('zufall');
  let wunsch = $state('');
  let jugend = $state(false);
  let loeschenNach = $state<12 | 24>(12);

  const onlineMoeglich = $derived(app.server.art === 'bereit' && !app.server.offline && !!app.sitzung);
  /** Offline muss auf der installierten Web-App eine lokale Neuanlage möglich bleiben. */
  const lokalMoeglich = $derived(app.server.art === 'keiner' || amGeraetDerZentrale() || (app.server.art === 'bereit' && !!app.server.offline));
  const zentrale = $derived(istZentrale());
  let wahl = $state<'online' | 'lokal' | null>(null);
  const modus = $derived(wahl ?? (onlineMoeglich ? 'online' : 'lokal'));
  // Ein einmal gewählter Modus darf bei Verbindungswechsel nicht stillschweigend wechseln.
  $effect(() => {
    if (wahl === null && app.server.art !== 'pruefe') wahl = onlineMoeglich ? 'online' : 'lokal';
  });

  /* Assistent */
  const SCHRITTE = T.assistent.schritte.length;
  let schritt = $state(0);
  let arten = $state<KonkurrenzArt[]>([...STANDARD_AUSWAHL.arten]);
  let modi = $state<Modus[]>([...STANDARD_AUSWAHL.modi]);
  let klassen = $state<'keine' | 'klasse' | 'ttr'>('keine');
  let grenzen = $state('1200, 1500');
  let anmeldung = $state(false);
  let kasse = $state(false);
  let tabellen = $state(true);
  let ko = $state(true);
  let namen = $state<'voll' | 'kurz'>('voll');
  let danach = $state<'teilnehmer' | 'konkurrenzen' | 'zugaenge'>('teilnehmer');
  const auswahlFehler = $derived(auswahlPruefen(auswahlOrdnen({ arten, modi })));
  const grenzenListe = $derived([...new Set(grenzen.split(',').map((t) => parseInt(t.trim(), 10)).filter((n) => Number.isInteger(n) && n > 0 && n <= 4000))].sort((a, b) => a - b));

  // Fehlerhinweis verschwindet, sobald der Name passt
  $effect(() => {
    if (fehler === T.neu.nameZuKurz && name.trim().length >= 2) fehler = '';
    // Auswahl wieder in Ordnung: Hinweis weg
    if (fehler && (schritt === 1 || schritt === 2) && !auswahlFehler) fehler = '';
  });

  onMount(() => {
    // Turniere legt nur die angemeldete Turnierleitung an (bzw. die Demo ohne Server)
    if (app.server.art === 'bereit' && !app.sitzung && !amGeraetDerZentrale() && !app.server.offline) gehe('anmelden');
  });

  function nameOk(): boolean {
    if (enddatum && datum && enddatum < datum) {
      fehler = 'Das Enddatum liegt vor dem Startdatum.';
      schritt = 0;
      return false;
    }
    if (name.trim().length < 2) {
      fehler = T.neu.nameZuKurz;
      schritt = 0;
      return false;
    }
    if (modus === 'online' && mitSparten && kennungArt === 'wunsch' && !wunschKennungGueltig(wunsch)) {
      fehler = T.kennung.ungueltig;
      schritt = 0;
      return false;
    }
    return true;
  }
  // Jugendturnier: Zuschauer sehen standardmäßig nur die Kurzform
  $effect(() => {
    if (jugend) namen = 'kurz';
  });

  function weiter() {
    fehler = '';
    if (schritt === 0 && !nameOk()) return;
    if ((schritt === 1 || schritt === 2) && auswahlFehler) {
      fehler = auswahlFehler;
      return;
    }
    schritt = Math.min(SCHRITTE - 1, schritt + 1);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }
  function zurueck() {
    fehler = '';
    schritt = Math.max(0, schritt - 1);
  }

  /** Turnierdaten aus dem Assistenten (null = schnell angelegt: alles angeboten, Standard-Angaben) */
  function turnierDaten(): Record<string, unknown> {
    const t = parseInt(tische, 10);
    const angaben: Angabe[] = [...STANDARD_ANGABEN];
    if (klassen === 'klasse' && !angaben.includes('klasse')) angaben.push('klasse');
    if (klassen === 'ttr' && !angaben.includes('ttr')) angaben.push('ttr');
    if (arten.includes('mixed') && !angaben.includes('geschlecht')) angaben.push('geschlecht');
    return {
      ort: ort.trim(),
      tische: Number.isFinite(t) && t > 0 && t <= 200 ? t : null,
      angaben,
      konkurrenzarten: auswahlOrdnen({ arten, modi }),
      klassenVorgabe: { nach: klassen, grenzen: klassen === 'ttr' ? grenzenListe : [] },
      veroeffentlichung: { tabellen, ko },
    };
  }

  async function kasseVorgabe(): Promise<KasseEinstellungen> {
    const leer: KasseEinstellungen = { aussteller: '', anschrift: '', ust: 'keiner', ustSatz: 19, fusstext: '', empfaenger: '', iban: '', bic: '' };
    if (modus === 'online' && app.sitzung && !istZentrale()) {
      try {
        const k = (await api.kontoEinstellungen(app.sitzung.token, mitSparten ? (sparteId ?? anlegbar[0]?.id ?? null) : null)).kasse;
        if (k) return { ...leer, ...k };
      } catch {
        /* ohne Vorgabe weiter */
      }
    }
    return { ...leer, aussteller: app.sitzung?.konto.name ?? leiter.trim() };
  }

  /**
   * Anlegen. `mitAssistent` = Einstellungen aus den Schritten übernehmen; sonst schnell mit allem (Konkurrenzarten
   * und Spielsysteme bleiben offen, später unter „Einstellungen“ einschränkbar).
   */
  async function anlegen(mitAssistent: boolean) {
    fehler = '';
    if (modus === 'online' && !onlineMoeglich) {
      fehler = 'Für ein Online-Turnier ist eine Serververbindung erforderlich. Wähle ausdrücklich „Nur dieses Gerät“ oder stelle die Verbindung wieder her.';
      schritt = 0;
      return;
    }
    if (!nameOk()) return;
    if (mitAssistent && auswahlFehler) {
      fehler = auswahlFehler;
      return;
    }
    laeuft = true;
    try {
      let id: string;
      let sitzung: TurnierSitzung;
      if (modus === 'online' && app.sitzung) {
        const sp = mitSparten ? (sparteId ?? anlegbar[0]?.id ?? null) : null;
        const konto = app.sitzung;
        const a = await api.turnierAnlegen(konto.token, {
          name: name.trim(),
          datum: datum || null,
          ...(mitSparten ? { loeschenNach, ...(sp ? { sparte: sp } : {}), ...(kennungArt === 'wunsch' ? { kennung: turnierKennungEingabe(wunsch) } : {}) } : {}),
        });
        id = a.turnier.id;
        if (sp) setzeAktiveSparte(sp);
        // Rechte kommen vom Konto; das Konto-Token wird nicht am Turnier gespeichert
        turnierMerken({ id, name: a.turnier.name, datum: a.turnier.datum, modus: 'online', rolle: 'zuschauer', token: null, konto: true });
        const token = konto.token;
        // Einträge landen im Gerätespeicher und gehen mit dem Abgleich der Turnieransicht an den Server
        sitzung = new TurnierSitzung({ speicher, turnier: id, modus: 'online', geraet: geraetId(), api, token: () => token, autor: { rolle: 'leitung', name: konto.konto.name } });
      } else {
        id = lokaleTurnierId();
        setzeAnzeigeName(leiter);
        sitzung = new TurnierSitzung({ speicher, turnier: id, modus: 'lokal', geraet: geraetId(), autor: { rolle: 'leitung', name: leiter.trim() || 'Leitung' } });
        await sitzung.eintragen(ART.turnierAngelegt, { name: name.trim(), datum: datum || null });
        turnierMerken({ id, name: name.trim(), datum: datum || null, modus: 'lokal', rolle: 'leitung', token: null });
      }
      if (enddatum) await sitzung.eintragen(ART.turnierDaten, { enddatum });
      // Jugendturnier (Frage 7A, 16A): eigener Eintrag – die Server lesen „jugend“ und „namen“ aus turnier.daten
      if (jugend) await sitzung.eintragen(ART.turnierDaten, { jugend: true, namen: 'kurz' });
      if (mitAssistent) {
        const d = turnierDaten();
        // Ab 0.25: „Startgeld kassieren“ schaltet Kassieren, Kassenübersicht, Quittungen und Siegprämien ein
        if (kasse) {
          d.kasse = await kasseVorgabe();
          d.startgeldKassieren = true;
        }
        await sitzung.eintragen(ART.turnierDaten, d);
        // „Namen für Zuschauer“ werten auch die Server aus – eigener Eintrag (lässt sich nicht rückgängig machen)
        if (namen === 'kurz' && !jugend) await sitzung.eintragen(ART.turnierDaten, { namen });
        if (namen === 'voll' && jugend) await sitzung.eintragen(ART.turnierDaten, { namen });
        if (anmeldung && modus === 'online') app.hinweis = T.assistent.anmeldungHilfe;
      } else {
        const t = parseInt(tische, 10);
        if (ort.trim() || (Number.isFinite(t) && t > 0)) await sitzung.eintragen(ART.turnierDaten, { ort: ort.trim(), tische: Number.isFinite(t) && t > 0 && t <= 200 ? t : null });
      }
      if (modus === 'online') app.hinweis = [app.hinweis, `Turnierkennung: ${id}`].filter(Boolean).join(' · ');
      gehe(`t/${id}${mitAssistent ? `/${danach === 'zugaenge' && modus !== 'online' ? 'teilnehmer' : danach}` : ''}`);
    } catch (x) {
      if (!anmeldungAbgelaufen(x)) fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laeuft = false;
    }
  }

  const zfArten = $derived(arten.map((a) => T.konk.arten[a]).join(', ') || '–');
  const zfModi = $derived(MODI.filter((m) => modi.includes(m)).map((m) => T.konk.modi[m]).join(', ') || '–');
</script>

<h1>{schritt === 0 ? T.neu.titel : T.assistent.titel}</h1>

<div class="karte assistent" data-testid="assistent">
  <header class="assistent-kopf">
  <div class="kopf">
    <span class="schritt" data-testid="assistent-schritt">{T.assistent.schritt(schritt + 1, SCHRITTE)} · <strong>{T.assistent.schritte[schritt]}</strong></span>
    <a href={linkZu('hilfe/turnier')} target="_blank" rel="noopener">{T.assistent.hilfeLink}</a>
  </div>
  <div class="etappen" aria-hidden="true">
    {#each T.assistent.schritte as _, i}
      <span class:erreicht={i <= schritt} class:aktuell={i === schritt}></span>
    {/each}
  </div>
  </header>

  {#if schritt === 0}
    <form onsubmit={(e) => { e.preventDefault(); weiter(); }} novalidate>
      <p class="leise">{T.assistent.angabenText}</p>
      <label for="n">{T.neu.name}</label>
      <input id="n" bind:value={name} placeholder={T.neu.namePlatzhalter} autocomplete="off" required />
      <div class="raster feldraster">
        <div><label for="d">{T.turnierDatum.start}</label><input id="d" type="date" bind:value={datum} /></div>
        <div><div class="label-zeile"><label for="ed">{T.turnierDatum.ende}</label><Hilfe text={T.turnierDatum.endeHilfe} /></div>
        <input id="ed" type="date" min={datum} bind:value={enddatum} /></div>
      </div>
      {#if !enddatum}<p class="leise">{T.turnierDatum.offen}</p>{/if}
      <div class="raster feldraster">
        <div><label for="ort">{T.assistent.ort}</label><input id="ort" bind:value={ort} maxlength="120" /></div>
        <div>
          <div class="label-zeile"><label for="ti">{T.assistent.tische}</label><Hilfe text={T.assistent.tischeHilfe} /></div>
          <input id="ti" bind:value={tische} inputmode="numeric" maxlength="3" />
        </div>
      </div>

      {#if (lokalMoeglich || wahl === 'lokal') && (onlineMoeglich || app.server.art !== 'keiner')}
        <fieldset>
          <legend>{T.neu.wo}</legend>
          <label class="wahl" class:aktiv={modus === 'online'} class:aus={!onlineMoeglich}>
            <input type="radio" name="modus" value="online" checked={modus === 'online'} disabled={!onlineMoeglich} onchange={() => (wahl = 'online')} />
            <span>
              <strong>{zentrale ? T.zentrale.neuTitel : T.neu.online}</strong>
              <span class="leise">{zentrale ? T.zentrale.neuText : T.neu.onlineText}</span>
              {#if app.server.art !== 'bereit'}
                <span class="leise hinweis">{T.neu.onlineKeinServer}</span>
              {:else if !app.sitzung}
                <span class="leise hinweis">{T.zentrale.nurZentraleGeraet}</span>
              {/if}
            </span>
          </label>
          <label class="wahl" class:aktiv={modus === 'lokal'}>
            <input type="radio" name="modus" value="lokal" checked={modus === 'lokal'} onchange={() => (wahl = 'lokal')} />
            <span>
              <strong>{T.neu.lokal}</strong>
              <span class="leise">{T.neu.lokalText}</span>
            </span>
          </label>
        </fieldset>
      {/if}
      {#if modus === 'lokal' && app.server.art === 'bereit'}
        <p class="meldung info" data-testid="lokal-offline-hinweis">Dieses Turnier bleibt nur auf diesem Gerät. Es wird nach Wiederherstellung der Internetverbindung nicht automatisch zum Online-Turnier. Erstelle regelmäßig eine lokale Sicherungsdatei.</p>
      {/if}

      <div class="haken-zeile">
        <label class="haken"><input type="checkbox" bind:checked={jugend} data-testid="jugendturnier" /> {T.jugend.schalter}</label>
        <Hilfe text={T.jugend.hilfe} />
      </div>

      {#if modus === 'online' && mitSparten}
        {#if anlegbar.length > 1}
          <label for="sp">{T.registrieren.sparte}</label>
          <select id="sp" value={sparteId ?? anlegbar[0]?.id} onchange={(e) => (sparteId = Number(e.currentTarget.value))}>
            {#each anlegbar as a (a.id)}<option value={a.id}>{spartenName(a)}</option>{/each}
          </select>
        {/if}
        <fieldset>
          <legend>{T.kennung.titel}<Hilfe text={T.kennung.hilfe} /></legend>
          <label class="wahl" class:aktiv={kennungArt === 'zufall'}>
            <input type="radio" name="kennung" value="zufall" bind:group={kennungArt} />
            <span><strong>{T.kennung.zufall}</strong></span>
          </label>
          <label class="wahl" class:aktiv={kennungArt === 'wunsch'}>
            <input type="radio" name="kennung" value="wunsch" bind:group={kennungArt} data-testid="kennung-wunsch" />
            <span><strong>{T.kennung.wunsch}</strong></span>
          </label>
          {#if kennungArt === 'wunsch'}
            <input
              class="wunsch"
              value={wunsch}
              oninput={(e) => {
                wunsch = turnierKennungEingabe(e.currentTarget.value);
                e.currentTarget.value = wunsch;
              }}
              aria-label={T.kennung.wunschFeld}
              placeholder="VM-2027"
              maxlength="12"
              autocapitalize="characters"
              autocomplete="off"
              spellcheck="false"
            />
            {#if jugend}<p class="leise hinweis">{T.jugend.wunschHinweis}</p>{/if}
          {/if}
        </fieldset>
        <div class="label-zeile"><label for="lf">{T.loeschfrist.titel}</label><Hilfe text={T.loeschfrist.hilfe} /></div>
        <select id="lf" bind:value={loeschenNach}>
          <option value={12}>{T.loeschfrist.monate(12)}</option>
          <option value={24}>{T.loeschfrist.monate(24)}</option>
        </select>
      {/if}

      {#if modus === 'online'}
        <p class="leise" id="k-info">{T.neu.kennungInfo}</p>
        {#if app.sitzung && app.sitzung.konto.email}<p class="leise">{T.neu.sicherungInfo(app.sitzung.konto.email)}</p>{/if}
      {:else}
        <div class="label-zeile"><label for="l">{T.neu.leiter}</label><Hilfe text={T.neu.leiterHilfe} /></div>
        <input id="l" bind:value={leiter} autocomplete="name" />
      {/if}

      {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
      <div class="reihe knoepfe">
        <button type="submit" disabled={laeuft} data-testid="assistent-weiter">{T.neu.weiter}</button>
        <button type="button" class="zweit ok" disabled={laeuft} onclick={() => anlegen(false)}>{T.neu.anlegen}</button>
      </div>
      <p class="leise klein">{T.neu.schnell}</p>
    </form>
  {:else}
    {#if schritt === 1}
      <p>{T.assistent.artenText}<Hilfe text={T.assistent.artenHilfe} /></p>
      <div class="auswahlraster">
      {#each ALLE_ARTEN as a (a)}
        <label class="wahl" class:aktiv={arten.includes(a)}>
          <input type="checkbox" value={a} bind:group={arten} data-testid="art-{a}" />
          <span><strong>{T.konk.arten[a]}</strong><span class="leise">{T.assistent.artenText2[a]}</span></span>
        </label>
      {/each}
      </div>
    {:else if schritt === 2}
      <p>{T.assistent.modiText}<Hilfe text={T.assistent.modiHilfe} /></p>
      <div class="auswahlraster">
      {#each MODI as m (m)}
        <label class="wahl" class:aktiv={modi.includes(m)}>
          <input type="checkbox" value={m} bind:group={modi} data-testid="modus-{m}" />
          <span>
            <strong>{T.konk.modi[m]}</strong>
            <span class="leise">{T.konk.modiText[m]}{#if arten.includes('mannschaft') && !MODI_MANNSCHAFT.includes(m)} ({T.assistent.modiNurEinzel}){/if}</span>
          </span>
        </label>
      {/each}
      </div>
    {:else if schritt === 3}
      <p>{T.assistent.klassenText}<Hilfe text={T.assistent.klassenHilfe} /></p>
      {#each ['keine', 'klasse', 'ttr'] as const as w (w)}
        <label class="wahl" class:aktiv={klassen === w}>
          <input type="radio" name="klassen" value={w} bind:group={klassen} data-testid="klassen-{w}" />
          <span><strong>{T.assistent.klassenWahl[w]}</strong></span>
        </label>
      {/each}
      {#if klassen === 'ttr'}<TtrGrenzenWahl bind:wert={grenzen} id="assistent-start" />{/if}
    {:else if schritt === 4}
      <p>{T.assistent.anmeldungText}</p>
      <div class="haken-zeile">
        <label class="haken"><input type="checkbox" bind:checked={anmeldung} disabled={modus !== 'online' || zentrale} /> {T.assistent.anmeldung}</label>
        <Hilfe text={T.assistent.anmeldungHilfe} />
      </div>
      {#if modus !== 'online' || zentrale}<p class="leise">{T.assistent.anmeldungNurOnline}</p>{/if}
      <div class="haken-zeile">
        <label class="haken"><input type="checkbox" bind:checked={kasse} data-testid="assistent-kasse" /> {T.assistent.kasse}</label>
        <Hilfe text={T.assistent.kasseHilfe} />
      </div>
    {:else if schritt === 5}
      <p>{T.assistent.sichtText}<Hilfe text={T.assistent.sichtHilfe} /></p>
      <label class="haken"><input type="checkbox" bind:checked={tabellen} /> {T.assistent.tabellen}</label>
      <label class="haken"><input type="checkbox" bind:checked={ko} /> {T.assistent.ko}</label>
      <fieldset>
        <legend>{T.assistent.namen}<Hilfe text={T.einstellungen.namenHilfe} /></legend>
        {#each ['voll', 'kurz'] as const as n (n)}
          <label class="wahl" class:aktiv={namen === n}>
            <input type="radio" name="namen" value={n} bind:group={namen} />
            <span><strong>{T.einstellungen.namenWahl[n]}</strong><span class="leise">{T.einstellungen.namenWahlText[n]}</span></span>
          </label>
        {/each}
      </fieldset>
      {#if jugend && namen === 'voll'}<div class="meldung info">{T.jugend.vollWarnung}</div>{/if}
    {:else if schritt === 6}
      <p>{modus === 'online' ? T.assistent.zugaengeText : T.assistent.zugaengeLokal}</p>
      {#if modus === 'online'}
        <ul class="punkte">{#each T.assistent.zugaengePunkte as p (p)}<li>{p}</li>{/each}</ul>
      {/if}
      <fieldset>
        <legend>{T.assistent.danach}</legend>
        {#each ['teilnehmer', 'konkurrenzen', 'zugaenge'] as const as w (w)}
          {#if w !== 'zugaenge' || modus === 'online'}
            <label class="wahl" class:aktiv={danach === w}>
              <input type="radio" name="danach" value={w} bind:group={danach} />
              <span><strong>{T.assistent.danachWahl[w]}</strong></span>
            </label>
          {/if}
        {/each}
      </fieldset>
    {:else}
      <p class="leise">{T.assistent.zusammenfassung}</p>
      <dl class="zf" data-testid="zusammenfassung">
        <dt>{T.assistent.zf.name}</dt><dd>{name.trim()}{datum ? ` · ${new Date(datum).toLocaleDateString('de-DE')}` : ''}{ort.trim() ? ` · ${ort.trim()}` : ''}</dd>
        <dt>{T.assistent.zf.wo}</dt><dd>{modus === 'online' ? (zentrale ? T.zentrale.neuTitel : T.neu.online) : T.neu.lokal}</dd>
        <dt>{T.assistent.zf.arten}</dt><dd>{zfArten}</dd>
        <dt>{T.assistent.zf.modi}</dt><dd>{zfModi}</dd>
        <dt>{T.assistent.zf.klassen}</dt><dd>{T.assistent.klassenWahl[klassen]}{klassen === 'ttr' && grenzenListe.length ? ` (${grenzenListe.join(', ')})` : ''}</dd>
        <dt>{T.assistent.zf.anmeldung}</dt><dd>{anmeldung && modus === 'online' ? T.assistent.zf.ja : T.assistent.zf.nein}</dd>
        <dt>{T.assistent.zf.kasse}</dt><dd>{kasse ? T.assistent.zf.ja : T.assistent.zf.nein}</dd>
        <dt>{T.assistent.zf.sicht}</dt><dd>{tabellen && ko ? T.assistent.zf.offen : T.assistent.zf.verdeckt} · {T.einstellungen.namenWahl[namen]}</dd>
      </dl>
    {/if}

    {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
    <div class="reihe knoepfe">
      <button type="button" class="zweit neutral" onclick={zurueck}>{T.assistent.zurueck}</button>
      {#if schritt < SCHRITTE - 1}
        <button type="button" onclick={weiter} data-testid="assistent-weiter">{T.assistent.weiter}</button>
        <button type="button" class="zweit ok" disabled={laeuft || !!auswahlFehler} onclick={() => anlegen(true)}>{T.assistent.ueberspringen}</button>
      {:else}
        <button type="button" class="start" disabled={laeuft} onclick={() => anlegen(true)} data-testid="assistent-anlegen">{T.neu.anlegen}</button>
      {/if}
    </div>
  {/if}
</div>

{#if schritt === 0}
  <p><a href={linkZu('')}>{T.app.abbrechen}</a> · <a href={linkZu('wiederherstellen')}>{T.neu.wiederherstellen}</a></p>
{/if}

<style>
  .hinweis { margin-top: 4px; font-size: 0.92rem; }
  .assistent-kopf { background: var(--gpt-nav); color: var(--gpt-nav-text); border-radius: var(--radius); padding: 12px 16px 16px; margin-bottom: var(--abstand); }
  .kopf { display: flex; justify-content: space-between; gap: 4px 16px; flex-wrap: wrap; align-items: center; }
  .schritt { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .schritt strong { color: white; }
  .kopf a { min-height: 44px; display: inline-flex; align-items: center; color: var(--gpt-nav-text); font-size: .92rem; }
  .etappen { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 5px; margin-top: 8px; }
  .etappen span { height: 6px; border-radius: 4px; background: var(--gpt-nav-border); }
  .etappen .erreicht { background: #7fb2f0; }
  .etappen .aktuell { background: #fff; }
  .auswahlraster { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr); margin-bottom: 10px; }
  .auswahlraster .wahl { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  @media (min-width: 760px) {
    .auswahlraster { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .raster { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; margin-top: 10px; }
  .raster > div { min-width: 0; }
  .raster input { min-width: 0; }
  @media (max-width: 420px) {
    .raster { grid-template-columns: 1fr; }
  }
  .knoepfe { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--linie); }
  @media (max-width: 600px) {
    .knoepfe { display: grid; grid-template-columns: minmax(0, 1fr); }
    .knoepfe button { width: 100%; overflow-wrap: anywhere; white-space: normal; }
    .assistent-kopf { padding-inline: 12px; }
  }
  .klein { font-size: 0.9rem; margin: 6px 0 0; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; margin: 4px 0; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .haken-zeile { display: flex; align-items: center; gap: 4px; }
  .wahl input[type='checkbox'] { width: 22px; height: 22px; min-height: 0; flex: none; }
  .punkte { padding-left: 1.2rem; }
  .punkte li { margin: 4px 0; }
  .zf { display: grid; grid-template-columns: max-content 1fr; gap: 6px 14px; margin: 0; }
  .zf dt { font-weight: 700; }
  .zf dd { margin: 0; overflow-wrap: anywhere; }
  @media (max-width: 420px) {
    .zf { grid-template-columns: 1fr; gap: 0; }
    .zf dd { margin-bottom: 8px; }
  }
  .start { background: var(--k-ok); color: var(--k-ok-text); }
  .wunsch { font-family: ui-monospace, monospace; font-size: 1.2rem; letter-spacing: 0.08em; text-transform: uppercase; max-width: 16ch; margin-top: 8px; }
  legend { display: flex; align-items: center; }
</style>
