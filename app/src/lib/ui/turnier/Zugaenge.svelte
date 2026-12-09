<script lang="ts">
  import { hatAufgabe, HELFER_AUFGABEN, HELFER_STANDARD, type Aufgabe, type CodeEintrag, type CodeRolle } from '@shared/protokoll';
  import { T } from '../../texte';
  import { api } from '../../dienste';
  import { app } from '../../app.svelte';
  import { codeAnzeige, pinAnzeige } from '../../code';
  import { kurzId } from '../../engine/ids';
  import { spielerName } from '../../engine/modell';
  import type { TurnierZustand } from '../../engine/zustand';
  import QrCode from './QrCode.svelte';
  import Hilfe from '../Hilfe.svelte';
  import { appBasis } from '../../zentrale.svelte';
  import KontoZugaenge from './KontoZugaenge.svelte';
  import { gptLocalStorage } from '../../gptSpeicher';

  /**
   * Zugänge eines Online-Turniers: je Person eine sechsstellige Kennung.
   * Drei aufklappbare Abschnitte: Turnierleitung, Helfer, Spieler. Ein Spieler kann zusätzlich
   * Helfer sein („Aus Spielern wählen“) – er behält seine eine Kennung.
   * Ab 0.23 steht neben jedem Namen ein E-Mail-Feld: „Zugang per Mail versenden“ schickt Link und Kennung. Bei
   * Jugendturnieren ist es die Adresse der Erziehungsberechtigten (2A). Ab 09.12.2026 (Wunsch Sascha, ersetzt 1A):
   * Die Adresse wird am Zugang gespeichert (Löschung 30 Tage nach dem letzten Turniertag), und jeder Abschnitt
   * beginnt mit „Zugänge an alle per Mail“ mit einem bearbeitbaren Text.
   */
  let { z, id, token, turnierName, onAenderung }: { z: TurnierZustand; id: string; token: string; turnierName: string; onAenderung: () => Promise<void> } = $props();

  let codes = $state<CodeEintrag[]>([]);
  let fehler = $state('');
  let laedt = $state(true);
  let qrOffen = $state<string | null>(null);
  let kopiert = $state<string | null>(null);
  let leitungName = $state('');
  let helferName = $state('');
  let vorlage = $state(0);
  let neueAufgaben = $state<Aufgabe[]>([...HELFER_AUFGABEN]);
  const bearbeitbareAufgaben = [...HELFER_AUFGABEN, 'oberschiri'] as const;
  let aufgabenHinweis = $state('');
  let aufgabenSpeichern = $state(false);
  let ausSpielern = $state(false);
  let spielerSuche = $state('');
  let spielerWahl = $state('');
  let offen = $state<{ leitung: boolean; helfer: boolean; spieler: boolean }>({ leitung: true, helfer: false, spieler: false });

  /* ---------- Zugang per Mail (ab 0.23) ---------- */
  const zentrale = $derived(app.server.art === 'bereit' && !!app.server.info.zentrale);
  const mailMoeglich = $derived(app.server.art === 'bereit' && !!app.server.info.mail && !!app.server.info.anmeldung && !zentrale);
  /** Eingetippte Adressen je Kennung (nur bis zum Versand im Speicher dieser Seite) */
  let adressen = $state<Record<string, string>>({});
  let leitungMail = $state('');
  let helferMail = $state('');
  let versand = $state<Record<string, { ok: boolean; text: string } | 'laeuft'>>({});
  /** Einfache Adressen wie beim Server (keine Anführungszeichen, Kommas, Leerraum) */
  const ADRESSE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
  const adresseOk = (x: string | undefined) => !!x && x.trim().length <= 254 && ADRESSE.test(x.trim());
  const schluessel = (c: { rolle: string; bezug: string }) => `${c.rolle}|${c.bezug}`;
  /* ---------- Zugänge an alle per Mail (ab 09.12.2026) ---------- */
  type AlleRolle = 'leitung' | 'helfer' | 'spieler';
  const TEXT_SCHLUESSEL = 'tt.zugang-text.';
  function textLesen(r: AlleRolle): string {
    try { return gptLocalStorage.getItem(TEXT_SCHLUESSEL + r) ?? T.codes.alleStandard(r); } catch { return T.codes.alleStandard(r); }
  }
  let alleText = $state<Record<AlleRolle, string>>({ leitung: textLesen('leitung'), helfer: textLesen('helfer'), spieler: textLesen('spieler') });
  let alleStand = $state<Record<string, { ok: boolean; text: string; ohne?: string[] } | 'laeuft'>>({});
  function textMerken(r: AlleRolle, wert: string) {
    alleText = { ...alleText, [r]: wert };
    try { gptLocalStorage.setItem(TEXT_SCHLUESSEL + r, wert); } catch { /* ohne Speicher nur für diese Seite */ }
  }
  async function anAlle(r: AlleRolle, anzahl: number) {
    if (!confirm(T.codes.alleFrage(T.codes[r], anzahl))) return;
    alleStand = { ...alleStand, [r]: 'laeuft' };
    try {
      const a = await api.codeMailAlle(token, id, r, alleText[r].trim());
      alleStand = { ...alleStand, [r]: { ok: a.gesendet > 0, text: T.codes.alleErgebnis(a.gesendet) + (a.grenze ? ' ' + a.grenze : ''), ohne: a.ohneAdresse } };
    } catch (x) {
      alleStand = { ...alleStand, [r]: { ok: false, text: x instanceof Error ? x.message : String(x) } };
    }
  }
  async function adresseLoeschen(c: CodeEintrag) {
    const k = schluessel(c);
    try {
      await ersetzen((await api.codeEmail(token, id, c.rolle, c.bezug, '')).code);
      adressen = { ...adressen, [k]: '' };
      versand = { ...versand, [k]: { ok: true, text: T.codes.adresseEntfernt } };
    } catch (x) {
      versand = { ...versand, [k]: { ok: false, text: x instanceof Error ? x.message : String(x) } };
    }
  }
  async function perMail(c: CodeEintrag, adresse: string) {
    const k = schluessel(c);
    const an = adresse.trim();
    if (!adresseOk(an)) {
      versand = { ...versand, [k]: { ok: false, text: T.codes.mailUngueltig } };
      return;
    }
    versand = { ...versand, [k]: 'laeuft' };
    try {
      const r = await api.codeMail(token, id, c.rolle, c.bezug, an);
      if (r.code) codes = codes.map((x) => (x.rolle === c.rolle && x.bezug === c.bezug ? r.code! : x));
      versand = { ...versand, [k]: { ok: true, text: T.codes.mailGesendet(an) } };
      const { [k]: _weg, ...rest } = adressen;
      adressen = rest;
    } catch (x) {
      versand = { ...versand, [k]: { ok: false, text: x instanceof Error ? x.message : String(x) } };
    }
  }

  const basis = appBasis();
  const link = (c: string) => `${basis}#/c/${id}/${c}`;
  const leitungen = $derived(codes.filter((c) => c.rolle === 'leitung'));
  const helfer = $derived(codes.filter((c) => c.rolle === 'helfer'));
  const spielerHelfer = $derived(codes.filter((c) => c.rolle === 'spieler' && c.helfer));
  const spielerCodes = $derived(z.spielerReihe.map((sid) => ({ sid, c: codes.find((c) => c.rolle === 'spieler' && c.bezug === sid) })));
  const spielerOhneHelfer = $derived(
    z.spielerReihe
      .filter((sid) => !codes.some((c) => c.rolle === 'spieler' && c.bezug === sid && c.helfer))
      .map((sid) => ({ sid, name: spielerName(z.spieler[sid]) }))
      .filter((x) => !spielerSuche.trim() || x.name.toLowerCase().includes(spielerSuche.trim().toLowerCase())),
  );
  const letzteLeitung = $derived(leitungen.filter((c) => !c.gesperrt).length <= 1);

  async function laden() {
    try {
      codes = (await api.codes(token, id)).codes;
      fehler = '';
    } catch (x) {
      fehler = x instanceof Error ? x.message : String(x);
    } finally {
      laedt = false;
    }
  }

  // Fehlende Spielerkennungen anlegen und geänderte Namen nachziehen
  let abgleich = '';
  $effect(() => {
    if (laedt) return;
    const soll = z.spielerReihe.map((sid) => ({ rolle: 'spieler' as const, bezug: sid, name: spielerName(z.spieler[sid]) }));
    const fehlt = soll.filter((s) => !codes.some((c) => c.rolle === 'spieler' && c.bezug === s.bezug && c.name === s.name));
    const schluessel = JSON.stringify(fehlt);
    if (!fehlt.length || schluessel === abgleich) return;
    abgleich = schluessel;
    api
      .codesAnlegen(token, id, fehlt)
      .then(async (a) => { codes = a.codes; await onAenderung(); })
      .catch((x) => (fehler = x instanceof Error ? x.message : String(x)));
  });

  $effect(() => {
    void laden();
  });

  async function ersetzen(c: CodeEintrag) {
    codes = codes.map((x) => (x.rolle === c.rolle && x.bezug === c.bezug ? c : x));
    await onAenderung();
  }
  function melden(x: unknown) {
    fehler = x instanceof Error ? x.message : String(x);
  }
  async function neu(rolle: CodeRolle, bezug: string) {
    if (!confirm(T.codes.neuFrage)) return;
    try {
      await ersetzen((await api.codeNeu(token, id, rolle, bezug)).code);
    } catch (x) {
      melden(x);
    }
  }
  async function sperren(c: CodeEintrag) {
    try {
      await ersetzen((await api.codeSperren(token, id, c.rolle, c.bezug, !c.gesperrt)).code);
    } catch (x) {
      melden(x);
    }
  }
  async function anlegen(rolle: 'leitung' | 'helfer', n: string) {
    if (!n.trim()) return;
    const adresse = (rolle === 'leitung' ? leitungMail : helferMail).trim();
    if (adresse && !adresseOk(adresse)) {
      fehler = T.codes.mailUngueltig;
      return;
    }
    try {
      const aufgaben = rolle === 'helfer' ? [...neueAufgaben] : undefined;
      const bezug = (rolle === 'leitung' ? 'l-' : 'h-') + kurzId();
      codes = (await api.codesAnlegen(token, id, [{ rolle, bezug, name: n.trim(), ...(aufgaben ? { aufgaben } : {}) }])).codes;
      await onAenderung();
      if (rolle === 'leitung') (leitungName = ''), (leitungMail = '');
      else (helferName = ''), (helferMail = '');
      fehler = '';
      const neu = codes.find((c) => c.rolle === rolle && c.bezug === bezug);
      if (neu && adresse && mailMoeglich) await perMail(neu, adresse);
    } catch (x) {
      melden(x);
    }
  }
  async function entfernen(c: CodeEintrag) {
    if (!confirm(T.codes.entfernenFrage)) return;
    try {
      await api.codeEntfernen(token, id, c.rolle, c.bezug);
      codes = codes.filter((x) => !(x.rolle === c.rolle && x.bezug === c.bezug));
      await onAenderung();
    } catch (x) {
      melden(x);
    }
  }
  async function helferRecht(bezug: string, an: boolean) {
    if (!an && !confirm(T.codes.helferRechtFrage)) return;
    try {
      await ersetzen((await api.codeHelfer(token, id, bezug, an)).code);
      spielerWahl = '';
      spielerSuche = '';
    } catch (x) {
      melden(x);
    }
  }
  /** Aufgabe einer Helferkennung an- oder abschalten (gilt sofort) */
  async function aufgabeUmschalten(c: CodeEintrag, a: (typeof bearbeitbareAufgaben)[number]) {
    if (aufgabenSpeichern) return;
    const alt = bearbeitbareAufgaben.filter(recht => hatAufgabe(c.aufgaben ?? HELFER_STANDARD, recht));
    const neu = alt.includes(a) ? alt.filter((x) => x !== a) : [...alt, a];
    if (!neu.length) {
      aufgabenHinweis = T.aufgaben.mindestensEine;
      return;
    }
    aufgabenSpeichern = true;
    try {
      await ersetzen((await api.codeAufgaben(token, id, c.bezug, neu)).code);
      aufgabenHinweis = T.aufgaben.geaendert;
    } catch (x) {
      melden(x);
    } finally {
      aufgabenSpeichern = false;
    }
  }
  async function kopieren(c: string) {
    try {
      await navigator.clipboard.writeText(link(c));
      kopiert = c;
      setTimeout(() => (kopiert = null), 2000);
    } catch {
      prompt(T.codes.kopieren, link(c));
    }
  }
  function drucken(was: 'leitung' | 'helfer' | 'spieler' | 'alle') {
    druckAuswahl = was;
    setTimeout(() => print(), 50);
  }
  let druckAuswahl = $state<'leitung' | 'helfer' | 'spieler' | 'alle'>('alle');
  const druckZettel = $derived(
    [
      ...(druckAuswahl === 'alle' || druckAuswahl === 'leitung' ? leitungen.map((c) => ({ titel: `${c.name} (${T.codes.leitung})`, c })) : []),
      ...(druckAuswahl === 'alle' || druckAuswahl === 'helfer'
        ? [
            ...helfer.map((c) => ({ titel: `${c.name} (${(c.aufgaben ?? HELFER_STANDARD).map((a) => T.aufgaben.namen[a]).join(', ')})`, c })),
            ...spielerHelfer.map((c) => ({ titel: `${c.name} (${T.zugang.spielerHelfer})`, c })),
          ]
        : []),
      ...(druckAuswahl === 'alle' || druckAuswahl === 'spieler'
        ? spielerCodes.filter((x) => x.c && !x.c.helfer).map((x) => ({ titel: spielerName(z.spieler[x.sid]), c: x.c! }))
        : []),
    ].filter((e) => !e.c.gesperrt),
  );
</script>

{#snippet zeile(c: CodeEintrag | undefined, titel: string, entfernbar: boolean, zusatz: string | null = null)}
  <li class="code-zeile" class:gesperrt={c?.gesperrt}>
    <div class="oben">
      <span class="wachsen"><strong>{titel}</strong>{#if zusatz}<span class="marke">{zusatz}</span>{/if}</span>
      {#if c}
        <strong class="code" data-testid="code">{pinAnzeige(c.code)}</strong>
        {#if c.gesperrt}<span class="marke">{T.codes.gesperrt}</span>{/if}
      {:else}
        <span class="leise">…</span>
      {/if}
      {#if c && mailMoeglich && !c.gesperrt}
        {@const k = schluessel(c)}
        {@const v = versand[k]}
        <form class="mail-zeile" onsubmit={(e) => (e.preventDefault(), perMail(c, adressen[k] ?? ''))} data-testid="zugang-mail">
          <input
            type="email"
            class="wachsen"
            value={adressen[k] ?? c.email ?? ''}
            oninput={(e) => (adressen = { ...adressen, [k]: e.currentTarget.value })}
            placeholder={z.jugend && c.rolle === 'spieler' ? T.codes.mailEltern : T.codes.mailPlatzhalter}
            aria-label="{z.jugend && c.rolle === 'spieler' ? T.codes.mailEltern : T.codes.mailFeld}: {titel}"
            autocomplete="off"
            maxlength="254"
          />
          <button type="submit" class="zweit klein" disabled={!adresseOk(adressen[k] ?? c.email) || v === 'laeuft'}>{v === 'laeuft' ? T.codes.mailLaeuft : T.codes.mailSenden}</button>
          {#if c.email}
            <span class="gespeichert leise" title={T.codes.adresseGespeichertHilfe} data-testid="zugang-mail-gespeichert">✓ {T.codes.adresseGespeichert}</span>
            <button type="button" class="zweit klein neutral" aria-label="{T.codes.adresseEntfernen}: {titel}" onclick={() => adresseLoeschen(c)}>✕</button>
          {/if}
        </form>
      {/if}
    </div>
    {#if c && mailMoeglich && versand[schluessel(c)] && versand[schluessel(c)] !== 'laeuft'}
      {@const v = versand[schluessel(c)] as { ok: boolean; text: string }}
      <p class="mail-stand" class:ok={v.ok} class:fehler={!v.ok} role="status" data-testid="zugang-mail-stand">{v.text}</p>
    {/if}
    {#if c}
      <div class="reihe knoepfe">
        <button class="zweit klein" aria-expanded={qrOffen === c.code} onclick={() => (qrOffen = qrOffen === c.code ? null : c.code)}>{T.codes.qr}</button>
        <button class="zweit klein" onclick={() => kopieren(c.code)}>{kopiert === c.code ? T.codes.kopiert : T.codes.kopieren}</button>
        <button class="zweit klein warn" onclick={() => neu(c.rolle, c.bezug)}>{T.codes.neu}</button>
        <button class="zweit klein warn" disabled={c.rolle === 'leitung' && !c.gesperrt && letzteLeitung} title={c.rolle === 'leitung' && letzteLeitung ? T.codes.leitungLetzte : undefined} onclick={() => sperren(c)}>{c.gesperrt ? T.codes.entsperren : T.codes.sperren}</button>
        {#if entfernbar}<button class="gefahr klein" disabled={c.rolle === 'leitung' && letzteLeitung} onclick={() => entfernen(c)}>{T.codes.entfernen}</button>{/if}
        {#if c.rolle === 'spieler' && c.helfer}<button class="gefahr klein" onclick={() => helferRecht(c.bezug, false)}>{T.codes.helferRechtEntfernen}</button>{/if}
      </div>
      {#if c.rolle === 'helfer'}
        <div class="aufgaben" role="group" aria-label={T.aufgaben.titel} data-testid="aufgaben">
          <span class="leise">{T.aufgaben.titel}:</span>
          {#each bearbeitbareAufgaben as a (a)}
            {@const an = hatAufgabe(c.aufgaben ?? HELFER_STANDARD, a)}
            <label class="haken"><input type="checkbox" checked={an} disabled={aufgabenSpeichern} onchange={(e) => {
              e.currentTarget.checked = an;
              void aufgabeUmschalten(c, a);
            }} />{T.aufgaben.namen[a]}</label>
          {/each}
        </div>
      {/if}
      {#if qrOffen === c.code}
        <div class="qr-gross"><QrCode text={link(c.code)} groesse={220} label="{titel}: {pinAnzeige(c.code)}" /></div>
      {/if}
    {/if}
  </li>
{/snippet}

{#snippet anAlleBlock(r: AlleRolle, anzahl: number)}
  {#if mailMoeglich && anzahl > 0}
    {@const st = alleStand[r]}
    <div class="an-alle" data-testid="zugaenge-an-alle-{r}">
      <div class="label-zeile"><label for="alle-text-{r}">{T.codes.alleTitel}</label><Hilfe text={T.codes.alleHilfe(r)} /></div>
      <textarea id="alle-text-{r}" rows="4" maxlength="1000" value={alleText[r]} oninput={(e) => textMerken(r, e.currentTarget.value)} data-testid="zugaenge-alle-text-{r}"></textarea>
      <div class="reihe">
        <button class="ok" disabled={st === 'laeuft'} onclick={() => anAlle(r, anzahl)} data-testid="zugaenge-alle-senden-{r}">{st === 'laeuft' ? T.codes.mailLaeuft : T.codes.alleSenden}</button>
        <button class="zweit klein neutral" onclick={() => textMerken(r, T.codes.alleStandard(r))}>{T.codes.alleTextZuruecksetzen}</button>
      </div>
      {#if st && st !== 'laeuft'}
        <p class="mail-stand" class:ok={st.ok} class:fehler={!st.ok} role="status" data-testid="zugaenge-alle-stand-{r}">{st.text}{#if st.ohne?.length} {T.codes.alleOhne(st.ohne)}{/if}</p>
      {/if}
    </div>
  {/if}
{/snippet}

{#if mailMoeglich && z.jugend}<p class="meldung info" data-testid="zugang-jugend">{T.codes.mailJugend}</p>{/if}
{#if fehler}<div class="meldung fehler" role="alert">{fehler}</div>{/if}
{#if laedt}
  <p class="leise">{T.app.laden}</p>
{:else}
  <details class="karte" bind:open={offen.leitung} data-testid="zugaenge-leitung">
    <summary>{T.codes.leitung} <span class="leise">({T.codes.anzahl(leitungen.length)})</span></summary>
    {@render anAlleBlock('leitung', leitungen.filter((c) => !c.gesperrt).length)}
    <p class="leise">{T.codes.leitungText}</p>
    {#if letzteLeitung}<p class="leise">{T.codes.leitungLetzte}</p>{/if}
    <ul class="liste">
      {#each leitungen as c (c.bezug)}
        {@render zeile(c, c.name, true)}
      {/each}
    </ul>
    <form class="reihe neu-form" onsubmit={(e) => (e.preventDefault(), anlegen('leitung', leitungName))}>
      <input class="wachsen" bind:value={leitungName} placeholder={T.codes.leitungName} aria-label={T.codes.leitungName} maxlength="120" autocomplete="off" />
      {#if mailMoeglich}<input class="wachsen" type="email" bind:value={leitungMail} placeholder={T.codes.mailOptional} aria-label={T.codes.mailOptionalLabel(T.codes.leitung)} maxlength="254" autocomplete="off" />{/if}
      <button type="submit" class="zweit ok" disabled={!leitungName.trim()}>{leitungMail.trim() && mailMoeglich ? T.codes.anlegenUndMail : T.codes.leitungAnlegen}</button>
    </form>
    {#if leitungen.length}<button class="zweit klein drucken" onclick={() => drucken('leitung')}>{T.codes.drucken}</button>{/if}
    <KontoZugaenge {id} />
  </details>

  <details class="karte" bind:open={offen.helfer} data-testid="zugaenge-helfer">
    <summary>{T.codes.helfer} <span class="leise">({T.codes.anzahl(helfer.length + spielerHelfer.length)})</span></summary>
    {@render anAlleBlock('helfer', helfer.filter((c) => !c.gesperrt).length)}
    <p class="leise">{T.codes.helferText} <Hilfe text={T.aufgaben.hilfe} /></p>
    {#if aufgabenHinweis}<p class="meldung ok" role="status">{aufgabenHinweis}</p>{/if}
    {#if helfer.length || spielerHelfer.length}
      <ul class="liste">
        {#each helfer as c (c.bezug)}
          {@render zeile(c, c.name, true)}
        {/each}
        {#each spielerHelfer as c (c.bezug)}
          {@render zeile(c, c.name, false, T.zugang.spielerHelfer)}
        {/each}
      </ul>
    {/if}
    <label class="haken"><input type="checkbox" bind:checked={ausSpielern} disabled={!z.spielerReihe.length} /> {T.codes.ausSpielern}</label>
    {#if ausSpielern}
      <div class="auswahl">
        <input class="wachsen" bind:value={spielerSuche} placeholder={T.codes.spielerSuchen} aria-label={T.codes.spielerSuchen} autocomplete="off" />
        <select bind:value={spielerWahl} aria-label={T.codes.spielerWahl} size={Math.min(6, Math.max(2, spielerOhneHelfer.length))}>
          {#each spielerOhneHelfer as s (s.sid)}<option value={s.sid}>{s.name}</option>{/each}
        </select>
        <button class="zweit ok" disabled={!spielerWahl || !codes.some((c) => c.rolle === 'spieler' && c.bezug === spielerWahl)} onclick={() => helferRecht(spielerWahl, true)}>{T.codes.helferAnlegen}</button>
      </div>
    {:else}
      <form class="reihe" onsubmit={(e) => (e.preventDefault(), anlegen('helfer', helferName))}>
        <input class="wachsen" bind:value={helferName} placeholder={T.codes.helferName} aria-label={T.codes.helferName} maxlength="120" autocomplete="off" />
        {#if mailMoeglich}<input class="wachsen" type="email" bind:value={helferMail} placeholder={T.codes.mailOptional} aria-label={T.codes.mailOptionalLabel(T.codes.helfer)} maxlength="254" autocomplete="off" />{/if}
        <select bind:value={vorlage} onchange={() => (neueAufgaben = bearbeitbareAufgaben.filter(recht => hatAufgabe(T.aufgaben.vorlagen[vorlage]!.aufgaben, recht)))} aria-label={T.aufgaben.vorlage} data-testid="helfer-vorlage">
          {#each T.aufgaben.vorlagen as v, i (v.name)}<option value={i}>{v.name}</option>{/each}
        </select>
        <fieldset class="aufgaben">
          <legend>{T.aufgaben.titel}</legend>
          {#each bearbeitbareAufgaben as a (a)}
            <label class="haken"><input type="checkbox" value={a} bind:group={neueAufgaben} />{T.aufgaben.namen[a]}</label>
          {/each}
        </fieldset>
        <button type="submit" class="zweit ok" disabled={!helferName.trim() || !neueAufgaben.length}>{helferMail.trim() && mailMoeglich ? T.codes.anlegenUndMail : T.codes.helferAnlegen}</button>
      </form>
    {/if}
    {#if helfer.length || spielerHelfer.length}<button class="zweit klein drucken" onclick={() => drucken('helfer')}>{T.codes.drucken}</button>{/if}
  </details>

  <details class="karte" bind:open={offen.spieler} data-testid="zugaenge-spieler">
    <summary>{T.codes.spieler} <span class="leise">({T.codes.anzahl(z.spielerReihe.length)})</span></summary>
    {@render anAlleBlock('spieler', spielerCodes.filter((x) => x.c && !x.c.gesperrt).length)}
    <p class="leise">{T.codes.spielerText}</p>
    {#if z.spielerReihe.length === 0}
      <p class="leise">{T.codes.leer}</p>
    {:else}
      <div class="reihe">
        <button onclick={() => drucken('spieler')} disabled={spielerCodes.some((x) => !x.c)}>{T.codes.drucken}</button>
        <button class="zweit" onclick={() => drucken('alle')} disabled={spielerCodes.some((x) => !x.c)}>{T.codes.druckenAlle}</button>
      </div>
      <ul class="liste">
        {#each spielerCodes as x (x.sid)}
          {@render zeile(x.c, spielerName(z.spieler[x.sid]), false, x.c?.helfer ? T.codes.helferRecht : null)}
        {/each}
      </ul>
    {/if}
  </details>
{/if}

<!-- Druckbogen: nur beim Drucken sichtbar -->
<div class="druckbogen" aria-hidden="true">
  {#each druckZettel as e (e.c.rolle + e.c.bezug)}
    <div class="zettel">
      <QrCode text={link(e.c.code)} groesse={120} />
      <div>
        <div class="zt">{turnierName}</div>
        <div class="zn">{e.titel}</div>
        <div class="zk">{T.codes.turnierKennung}: {codeAnzeige(id)}</div>
        <div class="zc">{T.codes.deineKennung}: <strong>{pinAnzeige(e.c.code)}</strong></div>
        <div class="zl">{link(e.c.code)}</div>
        <div class="zh">{T.codes.druckText}</div>
      </div>
    </div>
  {/each}
</div>

<style>
  details.karte > summary { font-size: 1.1rem; font-weight: 700; }
  .code-zeile .oben { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .code-zeile .oben .marke { margin-left: 8px; }
  .code-zeile .oben > .wachsen { flex: 0 1 auto; min-width: 8rem; }
  .code { font-family: ui-monospace, monospace; font-size: 1.3rem; letter-spacing: 0.1em; color: var(--blau); }
  .gesperrt .code { text-decoration: line-through; color: var(--leise); }
  .knoepfe { margin-top: 8px; }
  /* ab 0.23: E-Mail-Feld neben Name und Kennung (am Handy darunter) */
  .mail-zeile { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; flex: 1 1 22rem; min-width: 0; }
  .mail-zeile input { min-width: 10rem; flex: 1 1 12rem; }
  .mail-stand { margin: 4px 0 0; font-size: 0.9rem; font-weight: 600; }
  .gespeichert { font-size: 0.85rem; white-space: nowrap; }
  .an-alle { border: 1px solid var(--linie); border-radius: var(--radius); padding: 10px 12px; margin: 8px 0 12px; background: var(--grund); }
  .an-alle textarea { width: 100%; resize: vertical; }
  .mail-stand.ok { color: var(--t-ok); }
  .mail-stand.fehler { color: var(--rot); }
  .neu-form input[type='email'] { min-width: 12rem; }
  .aufgaben { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 8px; }
  .qr-gross { margin-top: 10px; }
  .drucken { margin-top: 10px; }
  .haken { display: flex; gap: 10px; align-items: center; font-weight: 400; margin: 12px 0 6px; }
  .haken input { width: 22px; height: 22px; min-height: 0; flex: none; }
  .auswahl { display: flex; flex-direction: column; gap: 8px; }
  .auswahl select { min-height: 0; }
  .druckbogen { display: none; }
  @media print {
    :global(body:has(.druckbogen) *) { visibility: hidden; }
    .druckbogen, .druckbogen :global(*) { visibility: visible; }
    .druckbogen { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; position: absolute; left: 0; top: 0; width: 100%; padding: 8mm; background: #fff; color: #000; }
    .zettel { display: flex; gap: 4mm; border: 1px dashed #999; padding: 4mm; break-inside: avoid; font-size: 10pt; }
    .zt { font-size: 9pt; color: #444; }
    .zn { font-weight: 700; font-size: 12pt; }
    .zk { font-family: ui-monospace, monospace; font-size: 10pt; margin-top: 2mm; }
    .zc { font-family: ui-monospace, monospace; font-size: 14pt; letter-spacing: 0.08em; margin: 1mm 0 2mm; }
    .zl { font-size: 7pt; word-break: break-all; color: #444; }
    .zh { font-size: 8pt; margin-top: 2mm; }
  }
</style>
