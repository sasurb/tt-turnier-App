<script lang="ts">
  /**
   * Gruppenanmeldung (ab 0.18, Frage 8C): Eine volljährige Mannschaftsleitung meldet mehrere Personen – auch
   * Minderjährige, ohne deren E-Mail – für Einzel, Doppel/Mixed und Mannschaften. Alle Mails gehen an sie.
   */
  import type { AnmeldungInfo, AnmeldungKonkurrenz, AnmeldungStand, GruppenStand } from '@shared/protokoll';
  import { GRUPPE_MAX_PERSONEN } from '@shared/protokoll';
  import { T } from '../texte';
  import { api } from '../dienste';
  import { fehlerText } from '../app.svelte';
  import { gehe, linkZu } from '../router.svelte';
  import { euro } from '../engine/modell';
  import Hilfe from './Hilfe.svelte';
  import { vereinsVorschlaege } from '../vereine';
  import { mitErmaessigung, startgeldFuer, startgeldText } from '../engine/startgeld';

  let {
    info,
    turnier,
    gesendet,
    vorher = null,
    schluessel = null,
    leitungName = null,
    vorlage = null,
    vorwahl = null,
  }: {
    info: AnmeldungInfo;
    turnier: string;
    gesendet: (stand?: AnmeldungStand) => void;
    /** Ab 0.24: bestehende Gruppenanmeldung ändern (über den Link der Mannschaftsleitung) */
    vorher?: GruppenStand | null;
    schluessel?: string | null;
    leitungName?: { vorname: string; nachname: string } | null;
    /** Ab 08.12.2026: Doppel ohne Mailversand – zwei Spieler, Hinweis zum Partner */
    vorlage?: 'doppel' | null;
    /** Ab 08.12.2026: von dieser Konkurrenz-Karte geöffnet (beim ersten Spieler vorausgewählt, falls einzeln möglich) */
    vorwahl?: string | null;
  } = $props();

  interface Person { key: number; pid?: string; vorname: string; nachname: string; ttr: string; klasse: string; geschlecht: string; jahrgang: string }
  interface Team { key: number; nr?: number; name: string; spieler: number[]; fuehrer: number; wechsler: number[] }

  // svelte-ignore state_referenced_locally
  const aendern = !!vorher && !!schluessel;
  const form = (k: AnmeldungKonkurrenz) => k.form ?? (k.art === 'einzel' ? 'einzel' : k.art === 'mannschaft' ? 'gruppe' : 'beides');
  const neuePerson = (key: number): Person => ({ key, vorname: '', nachname: '', ttr: '', klasse: '', geschlecht: '', jahrgang: '' });
  /* Ab 0.24: Ausgangsstand beim Ändern – Personen behalten ihre Kennung, Meldungen ihre Nummer */
  function startwerte() {
    const pers: Person[] = [];
    const ein: Record<string, number[]> = Object.fromEntries(info.einstellungen.konkurrenzen.map((k) => [k.id, []]));
    const einNr: Record<string, number> = {};
    const pa: Record<string, [number | '', number | '', number?][]> = {};
    const te: Record<string, Team[]> = {};
    let n = 1;
    if (!vorher) {
      // Von einer Einzel-Karte geöffnet: beim ersten Spieler schon angehakt
      const k = info.einstellungen.konkurrenzen.find((x) => x.id === vorwahl);
      if (k && (k.art === 'einzel' || (k.art !== 'mannschaft' && form(k) === 'einzel'))) ein[k.id] = [1];
      return { pers: [neuePerson(1), neuePerson(2)], ein, einNr, pa, te, n: 3 };
    }
    const keyVon = new Map<string, number>();
    for (const p of vorher.personen) {
      keyVon.set(p.pid, n);
      pers.push({ key: n++, pid: p.pid, vorname: p.vorname, nachname: p.nachname, ttr: p.ttr === null ? '' : String(p.ttr), klasse: p.klasse ?? '', geschlecht: p.geschlecht ?? '', jahrgang: p.jahrgang === null ? '' : String(p.jahrgang) });
    }
    for (const m of vorher.meldungen) {
      if (m.status === 'abgemeldet' || !(m.konkurrenz in ein)) continue;
      const keys = m.wer.map((pid) => keyVon.get(pid)).filter((x): x is number => x !== undefined);
      if (m.mannschaft) {
        (te[m.konkurrenz] ??= []).push({ key: n++, nr: m.nr, name: m.mannschaft.name, spieler: keys, fuehrer: m.mannschaft.fuehrer === 'leitung' ? -1 : (keyVon.get(m.mannschaft.fuehrer) ?? -1), wechsler: m.mannschaft.wechsler.map((pid) => keyVon.get(pid)).filter((x): x is number => x !== undefined) });
      } else if (keys.length === 2) {
        (pa[m.konkurrenz] ??= []).push([keys[0]!, keys[1]!, m.nr]);
      } else if (keys.length === 1) {
        ein[m.konkurrenz]!.push(keys[0]!);
        einNr[`${m.konkurrenz}|${keys[0]}`] = m.nr;
      }
    }
    return { pers, ein, einNr, pa, te, n };
  }
  // svelte-ignore state_referenced_locally
  const st = startwerte();
  let naechster = st.n;
  const einzelNr = st.einNr;
  // svelte-ignore state_referenced_locally
  let leitung = $state({ vorname: leitungName?.vorname ?? '', nachname: leitungName?.nachname ?? '', verein: vorher?.verein ?? '', email: '' });
  let personen = $state<Person[]>(st.pers);
  /** Einzelmeldungen je Konkurrenz: Schlüssel der Personen */
  let einzeln = $state<Record<string, number[]>>(st.ein);
  /** Paare je Konkurrenz (dritter Wert: Nummer der bestehenden Meldung) */
  let paare = $state<Record<string, [number | '', number | '', number?][]>>(st.pa);
  /** Mannschaften je Konkurrenz */
  let teams = $state<Record<string, Team[]>>(st.te);
  let volljaehrig = $state(false);
  let eltern = $state(false);
  let datenschutz = $state(false);
  let verteiler = $state(false);
  let website = $state('');
  let fehler = $state('');
  let sendet = $state(false);

  const pflicht = $derived(new Set(info.einstellungen.angaben));
  const einzelnErlaubt = (k: AnmeldungKonkurrenz) => k.art === 'einzel' || form(k) !== 'gruppe';
  const gruppeErlaubt = (k: AnmeldungKonkurrenz) => k.art !== 'einzel' && form(k) !== 'einzel';
  const name = (key: number) => {
    const p = personen.find((x) => x.key === key);
    return p ? `${p.vorname} ${p.nachname}`.trim() || T.meldung.gruppe.person(personen.indexOf(p) + 1) : '';
  };
  const personOk = (p: Person) =>
    !!p.vorname.trim() &&
    !!p.nachname.trim() &&
    (!pflicht.has('ttr') || p.ttr.trim() !== '') &&
    (!pflicht.has('klasse') || !!p.klasse.trim()) &&
    (!pflicht.has('geschlecht') || !!p.geschlecht) &&
    (!pflicht.has('jahrgang') || /^\d{4}$/.test(p.jahrgang)) &&
    (!jahrgangFreiwillig || p.jahrgang.trim() === '' || /^\d{4}$/.test(p.jahrgang.trim()));

  /* Ab 08.12.2026: Auswahl je Spieler (statt je Konkurrenz) – gespeichert wird weiter je Konkurrenz */
  const jahrgangFreiwillig = $derived(!pflicht.has('jahrgang') && mitErmaessigung(info.einstellungen.konkurrenzen));
  const jgZahl = (p: Person) => (/^\d{4}$/.test(p.jahrgang.trim()) ? Number(p.jahrgang.trim()) : null);
  const istEinzeln = (kid: string, key: number) => (einzeln[kid] ?? []).includes(key);
  function einzelnSetzen(kid: string, key: number, an: boolean) {
    const ohne = (einzeln[kid] ?? []).filter((x) => x !== key);
    einzeln[kid] = an ? [...ohne, key] : ohne;
  }
  /** Doppel/Mixed: '' = nicht gemeldet, 'allein' = ohne Partner (Leitung lost zu), sonst Schlüssel der Partnerin/des Partners */
  function doppelWert(kid: string, key: number): string {
    if (istEinzeln(kid, key)) return 'allein';
    const pr = (paare[kid] ?? []).find(([a, b]) => a === key || b === key);
    if (!pr) return '';
    const q = pr[0] === key ? pr[1] : pr[0];
    return q === '' ? '' : String(q);
  }
  function doppelSetzen(kid: string, key: number, wert: string) {
    if (doppelWert(kid, key) === wert) return;
    einzelnSetzen(kid, key, false);
    paare[kid] = (paare[kid] ?? []).filter(([a, b]) => a !== key && b !== key);
    if (wert === 'allein') einzelnSetzen(kid, key, true);
    else if (wert !== '') {
      const q = Number(wert);
      einzelnSetzen(kid, q, false);
      paare[kid] = [...paare[kid]!.filter(([a, b]) => a !== q && b !== q), [key, q]];
    }
  }
  /** Mannschaft: '' = nicht gemeldet, 'einzeln', 't<Schlüssel>' = in dieser Mannschaft, 'neu' = neue Mannschaft */
  function mannWert(kid: string, key: number): string {
    if (istEinzeln(kid, key)) return 'einzeln';
    const t = (teams[kid] ?? []).find((x) => x.spieler.includes(key));
    return t ? `t${t.key}` : '';
  }
  function mannSetzen(kid: string, key: number, wert: string) {
    einzelnSetzen(kid, key, false);
    teams[kid] = (teams[kid] ?? []).map((t) => ({ ...t, spieler: t.spieler.filter((x) => x !== key), wechsler: t.wechsler.filter((x) => x !== key), fuehrer: t.fuehrer === key ? -1 : t.fuehrer }));
    if (wert === 'einzeln') einzelnSetzen(kid, key, true);
    else if (wert === 'neu') teams[kid] = [...teams[kid]!, { key: naechster++, name: '', spieler: [key], fuehrer: -1, wechsler: [] }];
    else if (wert.startsWith('t')) {
      const tk = Number(wert.slice(1));
      teams[kid] = teams[kid]!.map((t) => (t.key === tk ? { ...t, spieler: [...t.spieler, key] } : t));
    }
  }
  const teamName = (k: AnmeldungKonkurrenz, t: Team, i: number) => t.name.trim() || T.meldung.gruppe.mannschaftOhneName(i + 1);
  /** Startgeld der Sammelmeldung (je Spieler, mit Ermäßigung nach Jahrgang) */
  const vorschau = $derived.by(() => {
    let summe = 0;
    const jg = (key: number) => { const p = personen.find((x) => x.key === key); return p ? jgZahl(p) : null; };
    for (const k of info.einstellungen.konkurrenzen) {
      for (const key of einzeln[k.id] ?? []) summe += startgeldFuer(k, jg(key));
      for (const [a, b] of paare[k.id] ?? []) if (a !== '' && b !== '' && a !== b) summe += startgeldFuer(k, jg(a)) + startgeldFuer(k, jg(b));
      for (const t of teams[k.id] ?? []) for (const key of t.spieler) summe += startgeldFuer(k, jg(key));
    }
    return summe;
  });

  function personWeg(key: number) {
    personen = personen.filter((p) => p.key !== key);
    for (const kid of Object.keys(einzeln)) einzeln[kid] = einzeln[kid]!.filter((x) => x !== key);
    for (const kid of Object.keys(paare)) paare[kid] = paare[kid]!.filter(([a, b]) => a !== key && b !== key);
    for (const kid of Object.keys(teams))
      teams[kid] = teams[kid]!.map((t) => ({ ...t, spieler: t.spieler.filter((x) => x !== key), wechsler: t.wechsler.filter((x) => x !== key), fuehrer: t.fuehrer === key ? -1 : t.fuehrer }));
  }

  /** Meldungen für den Server (Indizes statt Schlüssel) */
  const meldungen = $derived.by(() => {
    const idx = (key: number) => personen.findIndex((p) => p.key === key);
    const aus: { konkurrenz: string; personen: number[]; name?: string; fuehrer?: number; wechsler?: number[]; nr?: number }[] = [];
    const mitNr = (nr: number | undefined) => (aendern && nr !== undefined ? { nr } : {});
    for (const k of info.einstellungen.konkurrenzen) {
      for (const key of einzeln[k.id] ?? []) if (idx(key) >= 0) aus.push({ konkurrenz: k.id, personen: [idx(key)], ...mitNr(einzelNr[`${k.id}|${key}`]) });
      for (const [a, b, nr] of paare[k.id] ?? []) if (a !== '' && b !== '' && a !== b) aus.push({ konkurrenz: k.id, personen: [idx(a), idx(b)], ...mitNr(nr) });
      for (const t of teams[k.id] ?? [])
        aus.push({ konkurrenz: k.id, personen: t.spieler.map(idx).filter((x) => x >= 0), name: t.name.trim(), fuehrer: t.fuehrer === -1 ? -1 : idx(t.fuehrer), wechsler: t.wechsler.map(idx).filter((x) => x >= 0), ...mitNr(t.nr) });
    }
    return aus;
  });
  const teamsOk = $derived(
    info.einstellungen.konkurrenzen.every((k) =>
      (teams[k.id] ?? []).every((t) => !!t.name.trim() && t.spieler.length >= (k.min ?? 1) && t.spieler.length <= (k.maxSpieler ?? 20) && (t.fuehrer === -1 || t.spieler.includes(t.fuehrer))),
    ),
  );
  const vollstaendig = $derived(
    aendern
      ? personen.length > 0 && personen.every(personOk) && meldungen.length > 0 && teamsOk
      : !!leitung.vorname.trim() &&
      !!leitung.nachname.trim() &&
      leitung.verein.trim().length >= 2 &&
      (info.mail === false ? !leitung.email.trim() || /.+@.+\..+/.test(leitung.email.trim()) : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(leitung.email.trim())) &&
      personen.length > 0 &&
      personen.every(personOk) &&
      meldungen.length > 0 &&
      teamsOk &&
      volljaehrig &&
      eltern &&
      datenschutz,
  );

  async function senden(e: SubmitEvent) {
    e.preventDefault();
    if (!vollstaendig) {
      fehler = T.meldung.gruppe.fehlt;
      return;
    }
    sendet = true;
    fehler = '';
    const zahl = (t: string) => (t.trim() === '' ? null : Number(t));
    const personenDaten = personen.map((p) => ({
      ...(aendern && p.pid ? { pid: p.pid } : {}),
      vorname: p.vorname.trim(),
      nachname: p.nachname.trim(),
      ttr: pflicht.has('ttr') ? zahl(p.ttr) : null,
      klasse: pflicht.has('klasse') ? p.klasse.trim() || null : null,
      geschlecht: pflicht.has('geschlecht') ? ((p.geschlecht || null) as 'm' | 'w' | 'd' | null) : null,
      jahrgang: pflicht.has('jahrgang') || jahrgangFreiwillig ? zahl(p.jahrgang) : null,
    }));
    if (aendern) {
      try {
        gesendet(await api.anmeldungGruppeAendern({ turnier, schluessel: schluessel!, personen: personenDaten, meldungen }));
      } catch (x) {
        fehler = fehlerText(x, T.app.fehlerAllgemein);
      } finally {
        sendet = false;
      }
      return;
    }
    try {
      const antwort = await api.anmeldungSenden({
        turnier,
        typ: 'gruppe',
        vorname: leitung.vorname.trim(),
        nachname: leitung.nachname.trim(),
        verein: leitung.verein.trim(),
        email: leitung.email.trim(),
        volljaehrig,
        erziehungsberechtigte: eltern,
        datenschutz,
        ...(leitung.email.trim() && verteiler ? { verteiler: true } : {}),
        personen: personen.map((p) => ({
          vorname: p.vorname.trim(),
          nachname: p.nachname.trim(),
          ttr: pflicht.has('ttr') ? zahl(p.ttr) : null,
          klasse: pflicht.has('klasse') ? p.klasse.trim() || null : null,
          geschlecht: pflicht.has('geschlecht') ? ((p.geschlecht || null) as 'm' | 'w' | 'd' | null) : null,
          jahrgang: pflicht.has('jahrgang') || jahrgangFreiwillig ? zahl(p.jahrgang) : null,
        })),
        meldungen,
        website,
      });
      if (antwort.schluessel) { gehe(`meldung/${turnier}/${antwort.schluessel}`); return; }
      gesendet();
    } catch (x) {
      fehler = fehlerText(x, T.app.fehlerAllgemein);
    } finally {
      sendet = false;
    }
  }
</script>

<form class="karte" onsubmit={senden} novalidate data-testid="gruppen-meldung">
  {#if aendern}
  <p class="leise" data-testid="g-aendern-text">{T.meldung.gruppe.aendernText(`${leitung.vorname} ${leitung.nachname}`.trim(), leitung.verein)}</p>
  {:else}
  <h2>{T.meldung.gruppe.leitung}</h2>
  <div class="raster">
    <label>{T.meldung.vorname}<input bind:value={leitung.vorname} autocomplete="given-name" maxlength="80" /></label>
    <label>{T.meldung.nachname}<input bind:value={leitung.nachname} autocomplete="family-name" maxlength="80" /></label>
  </div>
  <label>{T.meldung.gruppe.verein}<input bind:value={leitung.verein} autocomplete="organization" maxlength="120" list="gruppe-vereine" /></label>
  <datalist id="gruppe-vereine">{#each vereinsVorschlaege() as v (v)}<option value={v}></option>{/each}</datalist>
  {#if info.mail !== false}
  <!-- Ab 09.12.2026: Pflicht für die Mannschaftsleitung (die Spieler brauchen keine eigene Adresse) -->
  <div class="label-zeile"><label for="g-email">{T.meldung.emailPflicht}</label><Hilfe text={T.meldung.gruppeEmailHilfe} /></div>
  <input id="g-email" type="email" bind:value={leitung.email} autocomplete="email" maxlength="190" aria-describedby="g-email-hinweis" required data-testid="g-email" />
  <p class="leise" id="g-email-hinweis">{T.meldung.gruppeEmailZweck}</p>
  {:else}<p class="leise">Du bestätigst die Gruppenanmeldung direkt im Browser.</p>{/if}
  {/if}

  <h2>{T.meldung.gruppe.personen} <span class="leise">({personen.length})</span><Hilfe text={T.meldung.gruppe.personenHilfe} /></h2>
  {#if !aendern}<p class="leise unter">{vorlage === 'doppel' ? T.meldung.gruppe.doppelVorlage : T.meldung.gruppe.mitspielen}</p>{/if}
  <ol class="personen">
    {#each personen as p, i (p.key)}
      <li class:unvollstaendig={!personOk(p) && (p.vorname !== '' || p.nachname !== '')} data-testid="g-person">
        <div class="reihe kopf"><strong class="wachsen">{p.vorname.trim() || p.nachname.trim() ? name(p.key) : T.meldung.gruppe.person(i + 1)}</strong>
          {#if personen.length > 1}<button type="button" class="klein gefahr" onclick={() => personWeg(p.key)} aria-label="{T.meldung.gruppe.personWeg} {i + 1}">✕</button>{/if}
        </div>
        <div class="raster">
          <label>{T.meldung.vorname}<input bind:value={p.vorname} maxlength="80" autocomplete="off" data-testid="g-vorname" /></label>
          <label>{T.meldung.nachname}<input bind:value={p.nachname} maxlength="80" autocomplete="off" data-testid="g-nachname" /></label>
          {#if pflicht.has('jahrgang')}<label>{T.meldung.jahrgang}<input bind:value={p.jahrgang} inputmode="numeric" maxlength="4" data-testid="g-jahrgang" /></label>
          {:else if jahrgangFreiwillig}<label>{T.meldung.jahrgang} <span class="leise">(freiwillig)</span><input bind:value={p.jahrgang} inputmode="numeric" maxlength="4" data-testid="g-jahrgang" /></label>{/if}
          {#if pflicht.has('ttr')}<label>{T.tspieler.ttr}<input bind:value={p.ttr} inputmode="numeric" maxlength="4" /></label>{/if}
          {#if pflicht.has('klasse')}<label>{T.meldung.klasse}<input bind:value={p.klasse} maxlength="40" /></label>{/if}
          {#if pflicht.has('geschlecht')}
            <label>{T.meldung.geschlecht}
              <select bind:value={p.geschlecht}>
                <option value=""></option><option value="w">{T.tspieler.geschlechter.w}</option><option value="m">{T.tspieler.geschlechter.m}</option><option value="d">{T.tspieler.geschlechter.d}</option>
              </select>
            </label>
          {/if}
        </div>
        <fieldset class="p-konk" data-testid="g-person-konkurrenzen">
          <legend>{T.meldung.gruppe.meldetFuer} {p.vorname.trim() || p.nachname.trim() ? name(p.key) : ''}{#if i === 0}<Hilfe text={T.meldung.gruppe.meldetFuerHilfe} />{/if}</legend>
          <div class="p-konk-raster">
            {#each info.einstellungen.konkurrenzen as k (k.id)}
              {#if k.art === 'einzel' || (k.art === 'mannschaft' && !gruppeErlaubt(k))}
                <label class="haken k-wahl" class:an={istEinzeln(k.id, p.key)}>
                  <input type="checkbox" checked={istEinzeln(k.id, p.key)} onchange={(ev) => einzelnSetzen(k.id, p.key, ev.currentTarget.checked)} data-testid="g-k-einzel" />
                  <span>{k.name}{k.startgeld ? ` · ${startgeldText(k)}` : ''}</span>
                </label>
              {:else if k.art === 'doppel' || k.art === 'mixed'}
                <label class="k-select" class:an={doppelWert(k.id, p.key) !== ''}>
                  <span>{k.name}</span>
                  <select value={doppelWert(k.id, p.key)} onchange={(ev) => doppelSetzen(k.id, p.key, ev.currentTarget.value)} aria-label="{k.name}: {name(p.key)}" data-testid="g-k-doppel">
                    <option value="">{T.meldung.gruppe.nicht}</option>
                    {#if einzelnErlaubt(k)}<option value="allein">{T.meldung.gruppe.ohnePartner}</option>{/if}
                    {#if gruppeErlaubt(k)}{#each personen.filter((q) => q.key !== p.key) as q (q.key)}<option value={String(q.key)}>{T.meldung.mit(name(q.key))}</option>{/each}{/if}
                  </select>
                </label>
              {:else}
                <label class="k-select" class:an={mannWert(k.id, p.key) !== ''}>
                  <span>{k.name}</span>
                  <select value={mannWert(k.id, p.key)} onchange={(ev) => mannSetzen(k.id, p.key, ev.currentTarget.value)} aria-label="{k.name}: {name(p.key)}" data-testid="g-k-mannschaft">
                    <option value="">{T.meldung.gruppe.nicht}</option>
                    {#if einzelnErlaubt(k)}<option value="einzeln">{T.meldung.gruppe.einzelnMann}</option>{/if}
                    {#each teams[k.id] ?? [] as t, ti (t.key)}<option value="t{t.key}">{teamName(k, t, ti)}</option>{/each}
                    <option value="neu">{T.meldung.gruppe.neueMannschaft}</option>
                  </select>
                </label>
              {/if}
            {/each}
          </div>
        </fieldset>
      </li>
    {/each}
  </ol>
  {#if personen.length < GRUPPE_MAX_PERSONEN}
    <button type="button" class="zweit ok" onclick={() => (personen = [...personen, neuePerson(naechster++)])} data-testid="g-person-neu">{T.meldung.gruppe.personNeu}</button>
  {/if}

  {#each info.einstellungen.konkurrenzen.filter((k) => k.art === 'mannschaft' && gruppeErlaubt(k)) as k (k.id)}
    <fieldset class="konkurrenz" data-testid="g-mannschaften">
      <legend>{T.meldung.gruppe.mannschaften(k.name)} <span class="leise">· {T.meldung.gruppe.staerke(k.min ?? 1, k.maxSpieler ?? 20)}</span></legend>
      {#each teams[k.id] ?? [] as t, i (t.key)}
        {@const ok = !!t.name.trim() && t.spieler.length >= (k.min ?? 1) && t.spieler.length <= (k.maxSpieler ?? 20)}
        <div class="team" class:unvollstaendig={!ok} data-testid="g-team">
          <div class="reihe"><input class="wachsen" bind:value={t.name} maxlength="60" placeholder={`${leitung.verein.trim() || T.meldung.gruppe.verein} ${'I'.repeat(i + 1)}`} aria-label={T.meldung.gruppe.mannschaftName} data-testid="g-team-name" />
            <button type="button" class="klein gefahr" aria-label={T.meldung.gruppe.entfernen} onclick={() => (teams[k.id] = teams[k.id]!.filter((x) => x.key !== t.key))}>✕</button>
          </div>
          <p class="unter" data-testid="g-team-spieler">
            <strong>{T.meldung.gruppe.spielerZahl(t.spieler.length)}:</strong>
            {t.spieler.length ? t.spieler.map(name).join(', ') : ''}{#if !t.spieler.length}<span class="leise">{T.meldung.gruppe.keineSpieler}</span>{/if}
          </p>
          <label>{T.meldung.gruppe.fuehrer}
            <select bind:value={t.fuehrer}>
              <option value={-1}>{T.meldung.gruppe.fuehrerIch}</option>
              {#each t.spieler as key (key)}<option value={key}>{name(key)}</option>{/each}
            </select>
          </label>
          {#if t.spieler.length > (k.min ?? 1)}
            <div class="label-zeile"><span class="fett">{T.meldung.gruppe.wechsler}</span><Hilfe text={T.mannschaft.wechslerHilfe} /></div>
            <div class="haken-liste">
              {#each t.spieler as key (key)}<label class="haken"><input type="checkbox" value={key} bind:group={t.wechsler} /> {name(key)}</label>{/each}
            </div>
          {/if}
        </div>
      {/each}
      <button type="button" class="zweit klein ok" onclick={() => (teams[k.id] = [...(teams[k.id] ?? []), { key: naechster++, name: '', spieler: [], fuehrer: -1, wechsler: [] }])} data-testid="g-team-neu">{T.meldung.gruppe.mannschaftNeu}</button>
    </fieldset>
  {/each}

  {#if vorschau > 0}<p class="vorschau" data-testid="g-startgeld-vorschau">{T.meldung.startgeldVorschau(euro(vorschau))}</p>{/if}
  <p class="leise" data-testid="g-zusammenfassung">{T.meldung.gruppe.zusammenfassung(personen.length, meldungen.length)}</p>
  {#if !aendern}
  <label class="haken"><input type="checkbox" bind:checked={volljaehrig} data-testid="g-volljaehrig" /> {T.meldung.gruppe.volljaehrig}</label>
  <label class="haken"><input type="checkbox" bind:checked={eltern} data-testid="g-eltern" /> {T.meldung.gruppe.eltern}</label>
  <p class="leise textbaustein">{T.textbaustein.text(info.turnier.veranstalter)}</p>
  <label class="haken"><input type="checkbox" bind:checked={datenschutz} data-testid="g-datenschutz" /> <span>{T.meldung.datenschutz} <a href={linkZu('datenschutz')} target="_blank" rel="noopener">{T.meldung.datenschutzLink}</a></span></label>
  {#if leitung.email.trim()}<label class="haken"><input type="checkbox" bind:checked={verteiler} /> {T.verteiler.ausAnmeldung}</label>{/if}
  <div class="fang" aria-hidden="true"><label for="gw">Website</label><input id="gw" bind:value={website} tabindex="-1" autocomplete="off" /></div>
  {/if}
  {#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
  <button type="submit" class="breit ok" disabled={sendet} data-testid="g-senden">{aendern ? T.meldung.gruppe.aendernSenden : T.meldung.gruppe.senden}</button>
</form>

<style>
  h2 { margin-top: 16px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .raster { display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: 0 12px; align-items: end; }
  .personen { padding-left: 0; list-style: none; margin: 0 0 8px; }
  .personen li { border: 1px solid var(--linie); border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; }
  .personen .kopf { margin-bottom: 4px; }
  .unvollstaendig { border-color: var(--orange) !important; }
  .konkurrenz { border: 1px solid var(--linie); border-radius: 10px; padding: 10px 12px; margin: 0 0 12px; }
  .konkurrenz legend { padding: 0 4px; font-weight: 700; }
  .unter { margin: 4px 0; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; min-height: 44px; margin: 0; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .haken-liste { display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); gap: 0 12px; }
  .team { border: 1px dashed var(--linie); border-radius: 10px; padding: 8px 10px; margin: 8px 0; }
  .fett { font-weight: 600; }
  .p-konk { border: 0; padding: 0; margin: 8px 0 0; }
  .p-konk legend { font-weight: 700; display: flex; align-items: center; gap: 6px; padding: 0; margin-bottom: 4px; }
  .p-konk-raster { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr)); gap: 6px 12px; align-items: end; }
  .k-wahl, .k-select { border-radius: 8px; padding: 2px 6px; }
  .k-wahl.an, .k-select.an { background: color-mix(in srgb, var(--t-ok) 9%, transparent); }
  .k-select { display: flex; flex-direction: column; gap: 2px; font-weight: 400; margin: 0; }
  .k-select span { font-size: 0.92rem; }
  .vorschau { font-weight: 700; margin: 12px 0 4px; }
  .fang { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
</style>
