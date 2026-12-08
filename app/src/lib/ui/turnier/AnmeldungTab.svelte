<script lang="ts">
  import Textbaustein from './Textbaustein.svelte';
  import { onMount, untrack } from 'svelte';
  import { alleGesehen, appHinweisAn, neueAnmeldungen, setzeAppHinweis } from '../../anmeldeHinweis';
  import type { AnmeldeForm, AnmeldeStatus, AnmeldungEinstellungen, AnmeldungEintrag, AnmeldungKonkurrenz } from '@shared/protokoll';
  import { T } from '../../texte';
  import { api } from '../../dienste';
  import { app, fehlerText } from '../../app.svelte';
  import { anmeldungenAufteilen, bestaetigungsWeg, nachrichtText, standardText, TEXT_MAX, textHatLink, textLaden, textSpeichern, whatsappLink } from '../../anmeldungBestaetigung';
  import { appBasis } from '../../zentrale.svelte';
  import { alsEineAktion } from '../../aktion';
  import { anmeldeKonkurrenzen, standardForm, uebernahmePlanen } from '../../engine/anmeldung';
  import { startgeldKassiert } from '../../engine/kasse';
  import { startgeldText } from '../../engine/startgeld';
  import { euro } from '../../engine/modell';
  import type { TurnierZustand } from '../../engine/zustand';
  import Hilfe from '../Hilfe.svelte';
  import QrCode from './QrCode.svelte';

  /**
   * Online-Anmeldung (nur Leitung, nur online): Anmeldung öffnen, Liste mit Warteliste,
   * Anmeldungen ins Turnier übernehmen. Ab 07.12.2026 zwei Tabs („Anmeldungen“, „Einrichten“), Mannschaften als
   * eigener Block und eine Bestätigung nach der Übernahme (Mail bzw. Text für WhatsApp).
   */
  let {
    z,
    turnierId,
    token,
    eintragen,
    neuGesehen = () => undefined,
  }: {
    z: TurnierZustand;
    turnierId: string;
    token: string;
    eintragen: (art: string, d: Record<string, unknown>, opt?: { id?: string }) => Promise<unknown>;
    /** Die Leitung hat die neuen Anmeldungen gesehen (Hinweis im Reiter zurücksetzen) */
    neuGesehen?: () => void;
  } = $props();

  let laedt = $state(true);
  let fehler = $state('');
  let hinweis = $state('');
  let einst = $state<AnmeldungEinstellungen | null>(null);
  /** Tab: ohne Wahl der Leitung „Einrichten“, solange die Anmeldung geschlossen ist, sonst „Anmeldungen“ (bleibt beim Nachladen) */
  let tab = $state<'liste' | 'einrichten' | null>(null);
  const aktivTab = $derived(tab ?? (einst?.offen ? 'liste' : 'einrichten'));
  let liste = $state<AnmeldungEintrag[]>([]);
  let qr = $state(false);
  let sendet = $state(false);
  /** Ab Server 0.12: Online-Anmeldung für das Konto freigegeben? (null = ältere Server: immer) */
  let freigabe = $state<{ erlaubt: boolean; ab: string | null } | null>(null);

  // Formular
  let offen = $state(false);
  let schluss = $state('');
  let auswahl = $state<string[]>([]);
  let angaben = $state<string[]>([]);
  let hinweisText = $state('');
  let mitBank = $state(true);
  let hinweisMail = $state(true);
  /** ab 0.18: Anmeldeform je Konkurrenz (Doppel/Mixed/Mannschaft) und Gruppenanmeldung */
  let formen = $state<Record<string, AnmeldeForm>>({});
  let gruppen = $state(true);
  // svelte-ignore state_referenced_locally
  let appHinweis = $state(appHinweisAn(turnierId));
  let neuAnzahl = $state(0);
  function appHinweisSetzen(an: boolean) {
    appHinweis = an;
    setzeAppHinweis(turnierId, an);
  }
  // Wer den Tab „Anmeldungen“ sieht, hat die neuen Anmeldungen gesehen
  $effect(() => {
    if (aktivTab !== 'liste' || laedt) return;
    const l = liste;
    untrack(() => {
      alleGesehen(turnierId, l);
      neuGesehen();
    });
  });

  const link = $derived(`${appBasis()}#/meldung/${turnierId}`);
  const ids = $derived(new Set(liste.map((a) => a.id)));
  const gruppenIds = $derived(new Set(liste.filter((a) => a.typ === 'gruppe').map((a) => a.id)));
  /** Spieler aus einer Gruppenanmeldung (Anmelde-ID + „p…“) */
  const istGruppenSpieler = (m: string) => /^[a-z0-9]{10}p\d+$/.test(m) && gruppenIds.has(m.slice(0, 10));
  /** Konkurrenzen mit Belegung durch von Hand eingetragene Meldungen („vorab“) */
  function konkurrenzenFuer(wahl: string[]): (AnmeldungKonkurrenz & { vorab: number })[] {
    return anmeldeKonkurrenzen(z, wahl, formen).map((k) => {
      const kz = z.konkurrenzen[k.id]!;
      const vorab = kz.einst.art === 'einzel' ? kz.meldungen.filter((m) => !ids.has(m) && !istGruppenSpieler(m)).length : kz.meldungen.filter((m) => !/^[mp]-[a-z0-9]{10}\d+$/.test(m)).length;
      return { ...k, vorab };
    });
  }
  /** Ab 0.25: Bankverbindung für Überweisungen nur, wenn Startgeld kassiert wird (sonst ist das Startgeld nur ein Hinweis) */
  const bank = $derived(startgeldKassiert(z) && z.kasse?.iban ? { empfaenger: z.kasse.empfaenger || z.kasse.aussteller, iban: z.kasse.iban, bic: z.kasse.bic } : null);
  const plan = $derived(uebernahmePlanen(z, liste));
  const belegung = $derived.by(() => {
    const b: Record<string, { plaetze: number; warteliste: number }> = {};
    for (const a of liste) {
      if (!a.bestaetigt) continue;
      for (const k of a.konkurrenzen) {
        b[k.id] ??= { plaetze: 0, warteliste: 0 };
        if (k.status === 'platz') b[k.id]!.plaetze++;
        else if (k.status === 'warteliste') b[k.id]!.warteliste++;
      }
    }
    return b;
  });
  const sortiert = $derived(
    [...liste].sort((a, b) => Number(!a.bestaetigt) - Number(!b.bestaetigt) || `${a.nachname} ${a.vorname}`.localeCompare(`${b.nachname} ${b.vorname}`, 'de')),
  );
  const aufgeteilt = $derived(anmeldungenAufteilen(sortiert, z.konkurrenzReihe));

  /* ---------- Bestätigung nach der Übernahme (ab 07.12.2026) ---------- */
  const mailAktiv = $derived(app.server.art === 'bereit' && app.server.info.mail === true);
  // svelte-ignore state_referenced_locally
  let bestText = $state(textLaden(turnierId, z.name));
  const bestLink = $derived(textHatLink(bestText));
  let kopiertId = $state('');
  /** Ohne Mailversand auf dem Server bleibt das Teilen per WhatsApp */
  function weg(a: AnmeldungEintrag): 'mail' | 'teilen' | null {
    const w = bestaetigungsWeg(a);
    return w === 'mail' && !mailAktiv ? 'teilen' : w;
  }
  const offeneMails = $derived(liste.filter((a) => weg(a) === 'mail' && !a.uebernahmeMail).map((a) => a.id));
  const mitBestaetigung = $derived(liste.some((a) => weg(a) !== null));
  const kName = (id: string) => z.konkurrenzen[id]?.einst.name ?? id;
  const zeitText = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
  function bestTextMerken() {
    textSpeichern(turnierId, z.name, bestText);
  }
  async function bestaetigungSenden(ids: string[]) {
    if (!ids.length) return;
    if (bestLink) {
      fehler = T.anm.bestLink;
      return;
    }
    sendet = true;
    hinweis = '';
    try {
      const r = await api.anmeldungUebernahmeMail(token, turnierId, ids, bestText);
      einst = r.einstellungen;
      liste = r.anmeldungen;
      hinweis = T.anm.bestErgebnis(r.gesendet, r.uebersprungen.length);
      fehler = r.grenze ? T.anm.bestGrenze : '';
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }
  async function textKopieren(a: AnmeldungEintrag) {
    const text = nachrichtText(a, bestText, z.name, kName);
    try {
      await navigator.clipboard.writeText(text);
      kopiertId = a.id;
    } catch {
      prompt(T.anm.textKopieren, text);
    }
  }

  function formularAus(e: AnmeldungEinstellungen) {
    offen = e.offen;
    schluss = e.schluss ? lokaleZeit(e.schluss) : '';
    auswahl = e.konkurrenzen.length ? e.konkurrenzen.filter(k => k.freigegeben !== false).map(k => k.id) : [...z.konkurrenzReihe];
    formen = Object.fromEntries(e.konkurrenzen.filter((k) => k.form).map((k) => [k.id, k.form!]));
    gruppen = e.gruppen !== false;
    angaben = [...e.angaben];
    hinweisText = e.hinweis;
    mitBank = e.bank !== null || !e.konkurrenzen.length;
    hinweisMail = e.hinweisMail !== false;
  }
  function lokaleZeit(iso: string): string {
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function einstellungenNeu(o = offen): AnmeldungEinstellungen {
    return {
      offen: o,
      schluss: schluss ? new Date(schluss).toISOString() : null,
      konkurrenzen: konkurrenzenFuer(z.konkurrenzReihe.filter(id => auswahl.includes(id) || einst?.konkurrenzen.some(k => k.id === id))).map(k => auswahl.includes(k.id) ? k : { ...k, freigegeben: false }),
      hinweis: hinweisText.trim(),
      angaben: angaben.filter((a) => z.angaben.includes(a as never)) as AnmeldungEinstellungen['angaben'],
      bank: mitBank ? bank : null,
      ort: z.ort,
      hinweisMail,
      gruppen,
    };
  }

  async function laden() {
    try {
      const a = await api.anmeldungen(token, turnierId);
      einst = a.einstellungen;
      liste = a.anmeldungen;
      freigabe = a.freigabe ?? null;
      formularAus(a.einstellungen);
      const frisch = neueAnmeldungen(turnierId, a.anmeldungen, (x) => !!z.spieler[x]);
      neuAnzahl = frisch.length;
      // Zu den Anmeldungen wechseln, wenn es etwas zu tun gibt (neue Anmeldungen oder Übernahme ins Turnier)
      if (tab === null && (frisch.length || uebernahmePlanen(z, a.anmeldungen).schritte.length)) tab = 'liste';
      fehler = '';
      // Konkurrenzen (Namen, Höchstzahl, Startgeld, von Hand Gemeldete) still nachziehen
      const neu = konkurrenzenFuer(a.einstellungen.konkurrenzen.map(k => k.id)).map(k => a.einstellungen.konkurrenzen.find(alt => alt.id === k.id)?.freigegeben === false ? { ...k, freigegeben: false } : k);
      // Bei leerem oder noch unvollständigem Gerätespeicher darf die Serverbelegung nicht überschrieben werden.
      const vollstaendig = neu.length > 0 && neu.length === a.einstellungen.konkurrenzen.length;
      const konkAnders = vollstaendig && JSON.stringify(neu) !== JSON.stringify(a.einstellungen.konkurrenzen);
      // Ab 0.25: wird kein Startgeld (mehr) kassiert, verschwindet die Bankverbindung auch auf der Anmeldeseite
      const bankWeg = vollstaendig && a.einstellungen.bank !== null && !startgeldKassiert(z);
      if ((konkAnders || bankWeg) && (z.datum || !a.einstellungen.offen)) {
        void api
          .anmeldungEinstellungen(token, turnierId, { ...a.einstellungen, ...(konkAnders ? { konkurrenzen: neu } : {}), ...(bankWeg ? { bank: null } : {}) })
          .then((r) => ((einst = r.einstellungen), (liste = r.anmeldungen)))
          .catch(() => undefined);
      }
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      laedt = false;
    }
  }
  onMount(() => void laden());

  async function speichern(o = offen, still = false) {
    if (!auswahl.length) {
      fehler = T.anm.auswahlFehlt;
      return;
    }
    sendet = true;
    try {
      const a = await api.anmeldungEinstellungen(token, turnierId, einstellungenNeu(o));
      einst = a.einstellungen;
      liste = a.anmeldungen;
      offen = a.einstellungen.offen;
      fehler = '';
      if (!still) hinweis = T.anm.gespeichert;
    } catch (x) {
      if (!still) fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }

  async function status(a: AnmeldungEintrag, konkurrenz: string, s: AnmeldeStatus, eintrag?: number) {
    if (s === 'abgemeldet' && !confirm(T.anm.streichenFrage)) return;
    try {
      const r = await api.anmeldungAendern(token, turnierId, a.id, konkurrenz, s, a.typ === 'gruppe' ? eintrag : undefined);
      liste = r.anmeldungen;
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    }
  }
  async function emailLoeschen(a: AnmeldungEintrag) {
    if (!confirm(`Hast du den Löschantrag für ${a.vorname} ${a.nachname} geprüft? Die E-Mail-Adresse wird gelöscht. Die Meldung bleibt bestehen.`)) return;
    try {
      liste = (await api.anmeldungEmailLoeschenLeitung(token, turnierId, a.id)).anmeldungen;
      fehler = '';
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    }
  }

  async function loeschen(a: AnmeldungEintrag) {
    if (!confirm(T.anm.loeschenFrage)) return;
    try {
      liste = (await api.anmeldungLoeschen(token, turnierId, a.id)).anmeldungen;
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    }
  }
  async function uebernehmen() {
    const p = plan;
    sendet = true;
    try {
      await alsEineAktion(async () => {
        for (const s of p.schritte) await eintragen(s.art, s.daten, s.id ? { id: s.id } : {});
      });
      if (p.uebernommen.length) await api.anmeldungUebernommen(token, turnierId, p.uebernommen);
      hinweis = T.anm.uebernommen(p.schritte.length);
      await laden();
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }
  async function kopieren() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      prompt(T.anm.link, link);
    }
  }
  const angabenNamen: Record<string, string> = { ttr: T.meldung.ttr, klasse: T.meldung.klasse, geschlecht: T.meldung.geschlecht, jahrgang: T.meldung.jahrgang };
</script>

<section class="karte abschnitt" data-testid="abschnitt-anmeldungen" aria-label={T.anm.abschnitt}>
  <div class="kopf">
    <h2 class="titel">{T.anm.abschnitt} <span class="leise">({liste.length})</span></h2>
    {#if neuAnzahl}<span class="marke neu" data-testid="anmeldung-neu">{T.anm.neu(neuAnzahl)}</span>{/if}
  </div>
  {#if laedt}
    <p class="leise">{T.app.laden}</p>
  {:else}
    {#if !z.datum}<div class="meldung info">{T.anm.keinDatum}</div>{/if}
    <p class="reihe">
      <span class="marke" class:online={einst?.offen} data-testid="anmeldung-status">{einst?.offen ? T.anm.offen : T.anm.geschlossen}</span>
      <Hilfe text={T.anm.hilfe} />
    </p>
    {#if einst?.offen}
      <div class="reihe">
        <input class="wachsen" readonly value={link} aria-label={T.anm.link} onfocus={(e) => (e.currentTarget as HTMLInputElement).select()} data-testid="anmeldung-link" />
        <button class="zweit" onclick={kopieren}>{T.turnier.linkKopieren}</button>
        <button class="zweit" aria-expanded={qr} onclick={() => (qr = !qr)}>{T.turnier.qr}</button>
      </div>
      {#if qr}<div class="qr"><QrCode text={link} groesse={220} label={T.anm.link} /></div>{/if}
    {/if}
    {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
    {#if hinweis}<div class="meldung ok" role="status">{hinweis}</div>{/if}

    <div class="tabs" role="tablist" aria-label={T.anm.tabs}>
      <button type="button" role="tab" id="anm-tab-liste" aria-controls="anm-panel" aria-selected={aktivTab === 'liste'} class:aktiv={aktivTab === 'liste'} onclick={() => (tab = 'liste')} data-testid="anm-tab-liste">{T.anm.tabListe} <span class="zahl">({liste.length})</span></button>
      <button type="button" role="tab" id="anm-tab-einrichten" aria-controls="anm-panel" aria-selected={aktivTab === 'einrichten'} class:aktiv={aktivTab === 'einrichten'} onclick={() => (tab = 'einrichten')} data-testid="anm-tab-einrichten">{T.anm.tabEinrichten}</button>
    </div>

    <div id="anm-panel" role="tabpanel" aria-labelledby={aktivTab === 'liste' ? 'anm-tab-liste' : 'anm-tab-einrichten'}>
    {#if aktivTab === 'liste'}
      {#if plan.schritte.length}
        <div class="meldung info uebernahme">
          <button class="ok" disabled={sendet} onclick={uebernehmen} data-testid="anmeldung-uebernehmen">{T.anm.uebernehmen(plan.schritte.length)}</button>
          <Hilfe text={T.anm.uebernehmenHilfe} />
        </div>
      {:else if liste.some((a) => a.bestaetigt)}
        <p class="leise">{T.anm.nichtsZuUebernehmen}</p>
      {/if}
      {#if plan.hinweise.length}
        <details class="hinweise">
          <summary>{T.anm.hinweise} ({plan.hinweise.length})</summary>
          <ul>{#each plan.hinweise as h (h)}<li>{h}</li>{/each}</ul>
        </details>
      {/if}

      {#if mitBestaetigung}
        <details class="bestaetigung" data-testid="uebernahme-bestaetigung">
          <summary>{T.anm.bestTitel}{#if offeneMails.length}<span class="marke neu">{T.anm.bestOffen(offeneMails.length)}</span>{/if}</summary>
          <p class="leise">{T.anm.bestHilfe}</p>
          {#if !mailAktiv}<p class="leise" data-testid="uebernahme-ohne-mail">{T.anm.bestOhneServer}</p>{/if}
          <div class="label-zeile"><label for="anm-best-text">{T.anm.bestText}</label><Hilfe text={T.anm.bestTextHilfe} /></div>
          <textarea id="anm-best-text" rows="4" maxlength={TEXT_MAX} bind:value={bestText} onchange={bestTextMerken} data-testid="uebernahme-text"></textarea>
          {#if bestLink}<p class="meldung fehler" role="alert">{T.anm.bestLink}</p>{/if}
          <div class="reihe">
            {#if mailAktiv && offeneMails.length}
              <button class="ok" disabled={sendet || bestLink} onclick={() => bestaetigungSenden(offeneMails)} data-testid="uebernahme-alle">{T.anm.bestAlle(offeneMails.length)}</button>
              <Hilfe text={T.anm.bestAlleHilfe} />
            {/if}
            <button class="zweit" disabled={bestText === standardText(z.name)} onclick={() => { bestText = standardText(z.name); bestTextMerken(); }}>{T.anm.bestStandard}</button>
          </div>
        </details>
      {/if}

      {#snippet eintrag(a: AnmeldungEintrag)}
        {@const w = weg(a)}
        {@const teams = a.konkurrenzen.filter((k) => k.mannschaft && k.status !== 'abgemeldet')}
        <li class:unbestaetigt={!a.bestaetigt}>
          {#if teams.length}
            <div class="team-titel" data-testid="anmeldung-team">{teams.map((k) => `${k.mannschaft!.name} · ${kName(k.id)}`).join(' / ')}</div>
          {/if}
          <div class="kopfzeile">
            <strong class="wachsen">{teams.length ? T.anm.mannschaftsleitung(`${a.vorname} ${a.nachname}`) : `${a.vorname} ${a.nachname}`}</strong>
            {#if a.typ === 'gruppe'}<span class="marke" data-testid="gruppe-marke">{T.anm.gruppeMarke(a.personen?.length ?? 0)}</span>{/if}
            {#if !a.bestaetigt}<span class="marke">{T.anm.unbestaetigt}</span>{/if}
            {#if z.spieler[a.id] || (a.typ === 'gruppe' && a.spieler)}<span class="marke online">{T.anm.imTurnier}</span>{/if}
          </div>
          <div class="leise">
            {[a.verein, a.ttr !== null ? `TTR ${a.ttr}` : '', a.klasse ?? '', a.jahrgang ? String(a.jahrgang) : ''].filter(Boolean).join(' · ')}
            {#if a.email}{#if a.verein || a.ttr !== null} · {/if}<a href="mailto:{a.email}">{a.email}</a>{/if}
          </div>
          {#if a.typ === 'gruppe' && a.personen}
            <p class="leise personen">{a.personen.map((p) => [`${p.vorname} ${p.nachname}`, p.ttr !== null ? `TTR ${p.ttr}` : '', p.klasse ?? '', p.jahrgang ? String(p.jahrgang) : ''].filter(Boolean).join(' · ')).join('; ')}</p>
          {/if}
          {#if a.bestaetigt}
            <ul class="meldungen">
              {#each a.konkurrenzen as k, i (k.eintrag ?? `${k.id}-${i}`)}
                {@const pers = new Map((a.personen ?? []).map((p) => [p.pid, `${p.vorname} ${p.nachname}`]))}
                <li>
                  <span class="wachsen">
                    {kName(k.id)}{#if k.mannschaft}{' '}– {k.mannschaft.name}{/if}{#if k.wer}{' '}<span class="leise">({k.wer.map((x) => (k.mannschaft?.wechsler.includes(x) ? `${pers.get(x)} (${T.mannschaft.wechslerKurz})` : pers.get(x))).join(', ')}{#if k.mannschaft} · MF: {k.mannschaft.fuehrer === 'leitung' ? `${a.vorname} ${a.nachname} (${T.mannschaft.begleitung})` : pers.get(k.mannschaft.fuehrer)}{/if})</span>{/if}:
                    <strong class="st-{k.status}">{k.status === 'warteliste' ? T.anm.position(k.position) : T.anm.status[k.status]}</strong>
                    {#if k.partner}<span class="leise"> · {T.anm.partner(k.partner)}</span>{/if}
                    {#if k.partnerStatus}<span class="marke" class:offen={k.partnerStatus !== 'bestaetigt'} data-testid="partner-status">{T.meldung.partnerStatus[k.partnerStatus]}</span>{/if}
                  </span>
                  {#if k.status !== 'platz'}<button class="zweit klein ok" onclick={() => status(a, k.id, 'platz', k.eintrag)}>{T.anm.platzGeben}</button>{/if}
                  {#if k.status === 'platz'}<button class="zweit klein warn" onclick={() => status(a, k.id, 'warteliste', k.eintrag)}>{T.anm.aufWarteliste}</button>{/if}
                  {#if k.status !== 'abgemeldet'}<button class="gefahr klein" onclick={() => status(a, k.id, 'abgemeldet', k.eintrag)}>{T.anm.streichen}</button>{/if}
                </li>
              {/each}
            </ul>
          {/if}
          <div class="aktionen">
            {#if w === 'mail'}
              <button class="klein" class:ok={!a.uebernahmeMail} class:zweit={!!a.uebernahmeMail} disabled={sendet || bestLink} onclick={() => bestaetigungSenden([a.id])} data-testid="uebernahme-mail">{a.uebernahmeMail ? T.anm.bestErneut : T.anm.bestSenden}</button>
              {#if a.uebernahmeMail}<span class="leise" data-testid="uebernahme-gesendet">{T.anm.bestGesendet(zeitText(a.uebernahmeMail))}</span>{/if}
            {:else if w === 'teilen'}
              <a class="knopf klein zweit" href={whatsappLink(nachrichtText(a, bestText, z.name, kName))} target="_blank" rel="noopener noreferrer" title={T.anm.whatsappHilfe} data-testid="uebernahme-whatsapp">{T.anm.whatsapp}</a>
              <button class="klein zweit" onclick={() => textKopieren(a)} data-testid="uebernahme-kopieren">{kopiertId === a.id ? T.anm.kopiert : T.anm.textKopieren}</button>
            {/if}
            {#if a.bestaetigt && a.email && a.typ !== 'gruppe'}
              <button type="button" class="klein zweit" onclick={() => emailLoeschen(a)}>E-Mail auf Antrag löschen</button>
            {/if}
            <button class="klein gefahr" onclick={() => loeschen(a)}>{T.anm.loeschen}</button>
          </div>
        </li>
      {/snippet}

      {#if !liste.length}
        <p class="leise">{T.anm.leer}</p>
      {:else}
        {#if aufgeteilt.mannschaften.length}
          <h3>{T.anm.mannschaften} <span class="leise">({aufgeteilt.mannschaften.length})</span><Hilfe text={T.anm.mannschaftenHilfe} /></h3>
          <ul class="liste block-mannschaften" data-testid="anmeldung-mannschaften">
            {#each aufgeteilt.mannschaften as a (a.id)}{@render eintrag(a)}{/each}
          </ul>
        {/if}
        {#if aufgeteilt.uebrige.length}
          <h3>{aufgeteilt.mannschaften.length ? T.anm.weitere : T.anm.liste} <span class="leise">({aufgeteilt.uebrige.length})</span></h3>
          <ul class="liste" data-testid="anmeldung-liste">
            {#each aufgeteilt.uebrige as a (a.id)}{@render eintrag(a)}{/each}
          </ul>
        {/if}
      {/if}
    {:else}
      <Textbaustein />
      <fieldset>
        <legend>{T.anm.konkurrenzen}<Hilfe text={T.anm.konkurrenzenHilfe} /></legend>
        {#if !z.konkurrenzReihe.length}<p class="leise">{T.anm.keineKonkurrenzen}</p>{/if}
        {#each z.konkurrenzReihe as kid (kid)}
          {@const k = z.konkurrenzen[kid]!}
          <label class="haken">
            <input type="checkbox" value={kid} bind:group={auswahl} />
            <span>
              {k.einst.name}
              <span class="leise">
                {[
                  T.anm.platz((belegung[kid]?.plaetze ?? 0) + (konkurrenzenFuer([kid])[0]?.vorab ?? 0), k.einst.maxTeilnehmer),
                  belegung[kid]?.warteliste ? T.anm.warteliste(belegung[kid]!.warteliste) : '',
                  k.einst.startgeld ? startgeldText(k.einst) : '',
                ]
                  .filter(Boolean)
                  .map((x) => ` · ${x}`)
                  .join('')}
              </span>
            </span>
          </label>
          {#if k.einst.art !== 'einzel' && auswahl.includes(kid)}
            <div class="form-wahl">
              <select bind:value={() => formen[kid] ?? standardForm(k.einst.art), (v) => (formen = { ...formen, [kid]: v })} aria-label="{T.anm.form}: {k.einst.name}" data-testid="anmeldeform">
                {#each ['gruppe', 'einzel', 'beides'] as f (f)}<option value={f}>{T.anm.formen(k.einst.art === 'mannschaft')[f]}</option>{/each}
              </select>
              <Hilfe text={T.anm.formHilfe} />
            </div>
          {/if}
        {/each}
      </fieldset>
      <div class="label-zeile"><label class="haken"><input type="checkbox" bind:checked={gruppen} data-testid="gruppen-an" /> {T.anm.gruppen}</label><Hilfe text={T.anm.gruppenHilfe} /></div>
      {#if z.angaben.length}
        <fieldset>
          <legend>{T.anm.angaben}</legend>
          {#each z.angaben as a (a)}<label class="haken"><input type="checkbox" value={a} bind:group={angaben} /> {angabenNamen[a]}</label>{/each}
        </fieldset>
      {/if}
      <div class="label-zeile"><label for="an-schluss">{T.anm.schluss}</label><Hilfe text={T.anm.schlussHilfe} /></div>
      <input id="an-schluss" type="datetime-local" bind:value={schluss} />
      <label>{T.anm.hinweis}<textarea bind:value={hinweisText} maxlength="1000" rows="3"></textarea></label>
      {#if bank}
        <div class="haken"><input id="an-bank" type="checkbox" bind:checked={mitBank} /><label for="an-bank">{T.anm.bank}</label><Hilfe text={T.anm.bankHilfe} /></div>
      {:else if startgeldKassiert(z)}
        <p class="leise">{T.anm.ohneBank}</p>
      {:else}
        <p class="leise" data-testid="anm-ohne-kassieren">{T.anm.ohneKassieren}</p>
      {/if}
      <fieldset>
        <legend>{T.anm.hinweisTitel}<Hilfe text={T.anm.hinweisHilfe} /></legend>
        <label class="haken"><input type="checkbox" bind:checked={hinweisMail} data-testid="hinweis-mail" /> {T.anm.hinweisMail}</label>
        <label class="haken"><input type="checkbox" checked={appHinweis} onchange={(ev) => appHinweisSetzen((ev.currentTarget as HTMLInputElement).checked)} data-testid="hinweis-app" /> {T.anm.hinweisApp}</label>
      </fieldset>
      {#if freigabe && !freigabe.erlaubt}
        <div class="meldung info" role="status" data-testid="anmeldung-freigabe">{T.anm.nochNichtFrei(freigabe.ab)}</div>
      {/if}
      <div class="reihe">
        {#if einst?.offen}
          <button class="ok" disabled={sendet} onclick={() => speichern(true)}>{T.anm.speichern}</button>
          <button class="zweit warn" disabled={sendet} onclick={() => speichern(false)} data-testid="anmeldung-schliessen">{T.anm.schliessen}</button>
        {:else}
          <button class="ok" disabled={sendet || !z.datum || !z.konkurrenzReihe.length || (freigabe !== null && !freigabe.erlaubt)} onclick={() => speichern(true)} data-testid="anmeldung-oeffnen">{T.anm.oeffnen}</button>
        {/if}
      </div>
    {/if}
    </div>
  {/if}
</section>

<style>
  .form-wahl { display: flex; align-items: center; gap: 6px; margin: 0 0 8px 32px; }
  .form-wahl select { flex: 1; }
  .personen { margin: 4px 0; }
  h3 { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: 16px; }
  .abschnitt > .kopf { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 44px; }
  .abschnitt > .kopf .titel { font-size: 1.2rem; margin: 0; }
  /* Tabs „Anmeldungen“ / „Einrichten“ (ab 07.12.2026), gleiche Sprache wie die Karteireiter */
  .tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 12px; padding: 6px; border: 1px solid var(--linie); border-radius: var(--radius); background: var(--flaeche); }
  .tabs button { flex: 0 1 auto; min-height: 44px; padding: 0 16px; border: 1px solid transparent; border-radius: 8px; background: var(--grund); color: var(--text); font-weight: 700; }
  .tabs button.aktiv { background: var(--blau); border-color: var(--blau); color: #fff; }
  .tabs .zahl { font-weight: 600; }
  @media (max-width: 560px) { .tabs button { flex: 1 1 auto; } }
  .bestaetigung { margin: 10px 0 14px; padding: 8px 12px; border: 1px solid var(--linie); border-radius: var(--radius); }
  .bestaetigung > summary { min-height: 44px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-weight: 700; cursor: pointer; }
  .team-titel { font-weight: 800; font-size: 1.05rem; overflow-wrap: anywhere; }
  .block-mannschaften > li { border-left: 4px solid var(--blau); padding-left: 10px; }
  .aktionen { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 6px; }
  .marke.offen { color: var(--orange-text); }
  .marke.neu { background: var(--k-warn); color: var(--k-warn-text); }
  fieldset { border: 0; padding: 0; margin: 12px 0; }
  legend { font-weight: 700; display: flex; align-items: center; gap: 4px; margin-bottom: 4px; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  textarea { width: 100%; }
  .qr { margin: 8px 0; }
  .uebernahme { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .kopfzeile { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .meldungen { list-style: none; padding: 0; margin: 6px 0; display: flex; flex-direction: column; gap: 6px; }
  .meldungen li { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .unbestaetigt { opacity: 0.75; }
  .st-platz { color: var(--gruen); }
  .st-warteliste { color: var(--orange-text); }
  .st-abgemeldet { color: var(--leise); text-decoration: line-through; }
  .hinweise { margin: 8px 0; }
  a { overflow-wrap: anywhere; }
</style>
