<script lang="ts">
  import TtrGrenzenWahl from './TtrGrenzenWahl.svelte';
  import { vorlageErkennen } from '../../engine/stufen';
  import { onMount, untrack, type Snippet } from 'svelte';
  import { ART } from '@shared/protokoll';
  import { T } from '../../texte';
  import { kurzId } from '../../engine/ids';
  import { standardEinstellungen, ttrBereichName, type KonkurrenzEinstellungen } from '../../engine/modell';
  import { begonnen, teilnehmerVon, type TurnierZustand } from '../../engine/zustand';
  import { pool, poolLaden } from '../../pool.svelte';
  import { klassenLaden } from '../../klassen.svelte';
  import Hilfe from '../Hilfe.svelte';
  import KonkurrenzDetail from './KonkurrenzDetail.svelte';
  import KonkurrenzForm from './KonkurrenzForm.svelte';
  import KonkurrenzReiter, { gemerkterReiter, merkeReiter } from './KonkurrenzReiter.svelte';
  import { istRundenModus } from '../../engine/runden';
  import TurnierAngaben from './TurnierAngaben.svelte';
  import { alsEineAktion } from '../../aktion';
  import { linkZu } from '../../router.svelte';
  import { angeboten, auswahlErgaenzen, mitAllenModi } from '../../engine/auswahl';
  import { alsVorgabe, favoritenLaden, favoritenSetzen, type Favorit } from '../../favoriten.svelte';

  let { z, turnierId = '', eintragen, ziel = null, onlineFreigabe, ersatz = null }: { z: TurnierZustand; turnierId?: string; eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown>; ziel?: string | null; onlineFreigabe?: Snippet<[string]>; ersatz?: string | null } = $props();
  // svelte-ignore state_referenced_locally
  let neu = $state(z.konkurrenzReihe.length === 0);
  let assistent = $state(false);
  // Bei vorhandenen Konkurrenzen die Anlage standardmäßig einklappen.
  // Die Entscheidung bleibt danach während der Ansicht manuell änderbar.
  // svelte-ignore state_referenced_locally
  let formularOffen = $state(z.konkurrenzReihe.length === 0);
  // Vorgabe aus dem Startassistenten (Leistungsklassen des Turniers)
  // svelte-ignore state_referenced_locally
  let nach = $state<'klasse' | 'ttr'>(z.klassenVorgabe?.nach === 'ttr' ? 'ttr' : 'klasse');
  // svelte-ignore state_referenced_locally
  let grenzen = $state(z.klassenVorgabe?.nach === 'ttr' && z.klassenVorgabe.grenzen.length ? z.klassenVorgabe.grenzen.join(', ') : '1200, 1500');
  /** Ab 08.12.2026: Die erste Konkurrenz folgt der Auswahl des Startassistenten, jede weitere bietet alle Spielsysteme an */
  const auswahl = $derived(z.konkurrenzReihe.length ? mitAllenModi(angeboten(z)) : angeboten(z));
  /** Ab 09.12.2026: gewählter Karteireiter (Sprungziel aus der Adresse hat Vorrang, sonst zuletzt gewählter) */
  // svelte-ignore state_referenced_locally
  let gewaehltWahl = $state<string | null>(ziel && z.konkurrenzen[ziel] ? merkeReiter(turnierId, 'konkurrenzen', ziel) : gemerkterReiter(turnierId, 'konkurrenzen'));
  const gewaehlt = $derived(gewaehltWahl && z.konkurrenzen[gewaehltWahl] ? gewaehltWahl : (z.konkurrenzReihe[0] ?? null));
  let vorlage = $state<KonkurrenzEinstellungen>(standardEinstellungen());
  let vorlageOffen = $state(false);
  let laeuft = $state(false);

  onMount(() => {
    void poolLaden();
    void klassenLaden();
  });
  // Neu angelegte Konkurrenz gleich als Karteireiter wählen
  let bekannteAnzahl = untrack(() => z.konkurrenzReihe.length);
  $effect(() => {
    const n = z.konkurrenzReihe.length;
    if (n > bekannteAnzahl) gewaehltWahl = merkeReiter(turnierId, 'konkurrenzen', z.konkurrenzReihe[n - 1]!);
    bekannteAnzahl = n;
  });

  /* ---------- Konkurrenzen zusammenlegen (vor dem Start) ---------- */
  const zusammenlegbar = $derived(z.konkurrenzReihe.map((id) => z.konkurrenzen[id]!).filter((k) => !begonnen(k)));
  let zlOffen = $state(false);
  let zlVon = $state('');
  let zlNach = $state('');
  let zlName = $state('');
  let zlHinweis = $state('');
  const zlZiele = $derived(zusammenlegbar.filter((k) => k.id !== zlVon && k.einst.art === z.konkurrenzen[zlVon]?.einst.art));
  /** Liste vereinen; ist eine leer (= keine Einschränkung), bleibt es ohne Einschränkung */
  function liste<W>(x: W[], y: W[]): W[] {
    return x.length && y.length ? [...new Set([...x, ...y])] : [];
  }
  function zulassungVereinen(a: KonkurrenzEinstellungen['zulassung'], b: KonkurrenzEinstellungen['zulassung']): KonkurrenzEinstellungen['zulassung'] {
    const min = (x: number | null, y: number | null) => (x === null || y === null ? null : Math.min(x, y));
    const max = (x: number | null, y: number | null) => (x === null || y === null ? null : Math.max(x, y));
    return {
      ttrMin: min(a.ttrMin, b.ttrMin),
      ttrMax: max(a.ttrMax, b.ttrMax),
      jahrgangVon: min(a.jahrgangVon, b.jahrgangVon),
      jahrgangBis: max(a.jahrgangBis, b.jahrgangBis),
      klassen: liste(a.klassen, b.klassen),
      geschlecht: liste(a.geschlecht, b.geschlecht),
    };
  }
  async function zusammenlegen() {
    const von = z.konkurrenzen[zlVon];
    const nach = z.konkurrenzen[zlNach];
    if (!von || !nach || begonnen(von) || begonnen(nach)) return;
    if (!confirm(T.konk.zusammenlegenFrage(von.einst.name, nach.einst.name))) return;
    laeuft = true;
    try {
      const name = zlName.trim() || nach.einst.name;
      await alsEineAktion(async () => {
        for (const tid of von.meldungen) {
          const p = von.paare[tid];
          if (p) {
            if (p.spieler.some((sp) => teilnehmerVon(nach, sp))) continue;
            await eintragen(ART.paarGemeldet, { konkurrenz: nach.id, id: nach.paare[tid] ? 'p-' + kurzId() : tid, spieler: [...p.spieler] });
          } else if (!nach.meldungen.includes(tid)) await eintragen(ART.teilnehmerGemeldet, { konkurrenz: nach.id, id: tid });
        }
        await eintragen(ART.konkurrenzGeaendert, { id: nach.id, einst: { ...$state.snapshot(nach.einst), name, zulassung: zulassungVereinen(nach.einst.zulassung, von.einst.zulassung) } });
        await eintragen(ART.konkurrenzEntfernt, { id: von.id });
      });
      zlHinweis = T.konk.zusammenlegenFertig(name);
      zlVon = zlNach = zlName = '';
      zlOffen = false;
    } finally {
      laeuft = false;
    }
  }

  /* Favoriten (ab 0.18) */
  let favoriten = $state<Favorit[]>([]);
  let favSparte = $state(false);
  let favWahl = $state('');
  let favMeldung = $state('');
  const favStart = $derived.by(() => {
    const f = favoriten.find((x) => x.name === favWahl);
    return f ? alsVorgabe(f.einst) : undefined;
  });
  $effect(() => {
    if (neu) void favoritenLaden().then((r) => ((favoriten = r.liste), (favSparte = r.sparte)));
  });
  async function alsFavorit(e: KonkurrenzEinstellungen) {
    const name = prompt(T.favoriten.name, e.name)?.trim();
    if (!name) return;
    const liste = [{ name: name.slice(0, 80), einst: alsVorgabe(e) }, ...favoriten.filter((f) => f.name !== name)].slice(0, 50);
    try {
      await favoritenSetzen(liste);
      favoriten = liste;
      favWahl = name;
      favMeldung = T.favoriten.gespeichert(name);
    } catch (x) {
      favMeldung = x instanceof Error ? x.message : String(x);
    }
  }
  async function favoritLoeschen() {
    if (!favWahl || !confirm(T.favoriten.loeschenFrage(favWahl))) return;
    const liste = favoriten.filter((f) => f.name !== favWahl);
    await favoritenSetzen(liste);
    favoriten = liste;
    favWahl = '';
  }

  async function anlegen(e: KonkurrenzEinstellungen) {
    const erg = auswahlErgaenzen(z, e.art, e.modus);
    if (erg) await eintragen(ART.turnierDaten, { konkurrenzarten: erg });
    await eintragen(ART.konkurrenzAngelegt, { id: kurzId(), einst: e });
    neu = false;
    formularOffen = false;
  }

  /** Vorschau des Assistenten: je Klasse die Spieler */
  const grenzenListe = $derived([...new Set(grenzen.split(',').map((t) => parseInt(t.trim(), 10)).filter((n) => Number.isInteger(n) && n > 0 && n <= 4000))].sort((a, b) => a - b));
  const vorschau = $derived.by(() => {
    const gruppen = new Map<string, { name: string; zulassung: Partial<KonkurrenzEinstellungen['zulassung']>; spieler: string[] }>();
    for (const id of z.spielerReihe) {
      const s = z.spieler[id]!;
      let schluessel: string;
      let name: string;
      let zulassung: Partial<KonkurrenzEinstellungen['zulassung']> = {};
      if (nach === 'klasse') {
        const kl = (s.klasse ?? '').trim();
        schluessel = kl.toLowerCase();
        name = kl || T.konk.klassenOhne;
        if (kl) zulassung = { klassen: [kl] };
      } else {
        if (typeof s.ttr !== 'number') {
          schluessel = '';
          name = T.konk.klassenOhne;
        } else {
          let stufe = 0;
          for (const g of grenzenListe) if (s.ttr >= g) stufe++;
          schluessel = `ttr${stufe}`;
          name = vorlageErkennen(grenzenListe) ? ttrBereichName(stufe, grenzenListe) : `TTR ${ttrBereichName(stufe, grenzenListe)}`;
          // Nur Obergrenze (DTTB-Praxis): Schwächere dürfen auch in einer höheren Klasse starten
          zulassung = { ttrMax: stufe >= grenzenListe.length ? null : grenzenListe[stufe]! - 1 };
        }
      }
      const g = gruppen.get(schluessel) ?? { name, zulassung, spieler: [] };
      g.spieler.push(id);
      gruppen.set(schluessel, g);
    }
    return [...gruppen.entries()]
      .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : nach === 'ttr' ? Number(a.slice(3)) - Number(b.slice(3)) : a.localeCompare(b, 'de')))
      .map(([, g]) => g);
  });
  const angabeFehlt = $derived(vorschau.length === 1 && vorschau[0]!.name === T.konk.klassenOhne);

  async function klassenAnlegen() {
    laeuft = true;
    try {
      await alsEineAktion(async () => {
        for (const g of vorschau) {
          const id = kurzId();
          const einst: KonkurrenzEinstellungen = {
            ...JSON.parse(JSON.stringify($state.snapshot(vorlage))),
            name: g.name,
            zulassung: { ...standardEinstellungen().zulassung, ...g.zulassung },
          };
          await eintragen(ART.konkurrenzAngelegt, { id, einst });
          for (const sid of g.spieler) await eintragen(ART.teilnehmerGemeldet, { konkurrenz: id, id: sid });
        }
      });
      assistent = false;
      neu = false;
      formularOffen = false;
    } finally {
      laeuft = false;
    }
  }
</script>

<div class="konk-raster">
<div class="verwaltung">
<TurnierAngaben {z} {eintragen} />

<section class="karte">
  <h2>{T.konk.titel}</h2>
  <button type="button" class="zweit klein" data-testid="konkurrenz-anlage-umschalten" aria-expanded={formularOffen} onclick={() => { if (!formularOffen) { neu = true; assistent = false; } formularOffen = !formularOffen; }}>{formularOffen ? '▾ Konkurrenzanlage einklappen' : '+ Neue Konkurrenz'}</button>
  {#if zusammenlegbar.length >= 2}
      <span class="mit-hilfe">
      <button class="zweit" onclick={() => (zlOffen = !zlOffen)} aria-expanded={zlOffen} data-testid="zusammenlegen">{T.konk.zusammenlegen}</button>
      <span data-testid="zusammenlegen-hilfe"><Hilfe text={T.konk.zusammenlegenHilfe} /></span>
      </span>
    {/if}
    {#if zlOffen}
      <div class="zusammen" data-testid="zusammenlegen-form">
        <h3>{T.konk.zusammenlegen}</h3>
        <div class="zl-raster">
          <div>
            <label for="zlv">{T.konk.zusammenlegenVon}</label>
            <select id="zlv" bind:value={zlVon} onchange={() => (zlNach = '')}>
              <option value="">–</option>
              {#each zusammenlegbar as k (k.id)}<option value={k.id}>{k.einst.name} ({k.meldungen.length})</option>{/each}
            </select>
          </div>
          <div>
            <label for="zln">{T.konk.zusammenlegenNach}</label>
            <select id="zln" bind:value={zlNach} disabled={!zlVon}>
              <option value="">–</option>
              {#each zlZiele as k (k.id)}<option value={k.id}>{k.einst.name} ({k.meldungen.length})</option>{/each}
            </select>
          </div>
        </div>
        <label for="zlname">{T.konk.zusammenlegenName}</label>
        <input id="zlname" bind:value={zlName} maxlength="80" placeholder={z.konkurrenzen[zlNach]?.einst.name ?? ''} />
        <div class="reihe" style="margin-top:12px">
          <button class="ok" disabled={!zlVon || !zlNach || laeuft} onclick={zusammenlegen} data-testid="zusammenlegen-knopf">{T.konk.zusammenlegenKnopf}</button>
          <button class="zweit neutral" onclick={() => (zlOffen = false)}>{T.app.abbrechen}</button>
        </div>
      </div>
    {/if}
    {#if zlHinweis}<p class="meldung ok" role="status">{zlHinweis}</p>{/if}
  {#if formularOffen}
  <p class="leise">{T.konk.text}</p>
  {#if neu}
    {#if favoriten.length}
      <div class="reihe favoriten">
        <select bind:value={favWahl} aria-label={T.favoriten.waehlen} data-testid="favorit-wahl" class="wachsen">
          <option value="">{T.favoriten.keiner}</option>
          {#each favoriten as f (f.name)}<option value={f.name}>☆ {f.name}</option>{/each}
        </select>
        {#if favWahl}<button class="klein gefahr" onclick={favoritLoeschen} aria-label={T.favoriten.loeschen}>✕</button>{/if}
        <Hilfe text={favSparte ? T.favoriten.hilfeSparte : T.favoriten.hilfeGeraet} />
      </div>
    {/if}
    {#if favMeldung}<p class="meldung ok" role="status">{favMeldung}</p>{/if}
    {#key favWahl}
      <KonkurrenzForm datum={z.datum} knopf={T.konk.anlegen} start={favStart} {auswahl} speichern={anlegen} abbrechen={() => (neu = false)} {alsFavorit} />
    {/key}
    <p class="leise klein-text">{T.auswahl.text} <a href={linkZu(`t/${turnierId}/einstellungen/auswahl`)} data-testid="auswahl-link">{T.auswahl.titel} →</a></p>
    {#if z.spielerReihe.length}
      <p class="oder"><span class="leise">{T.app.oder}</span> <button class="zweit klein" onclick={() => { neu = false; assistent = true; }} data-testid="klassen-assistent">{T.konk.klassenAssistent}</button></p>
    {/if}
  {:else if assistent}
    <h3>{T.konk.klassenAssistent}</h3>
    <p class="leise">{T.konk.klassenAssistentText}</p>
    <label for="kn">{T.konk.klassenNach}</label>
    <select id="kn" bind:value={nach}>
      {#each ['klasse', 'ttr'] as w (w)}<option value={w}>{T.konk.klassenNachWahl[w]}</option>{/each}
    </select>
    {#if nach === 'ttr'}
      <TtrGrenzenWahl bind:wert={grenzen} id="assistent" />
    {/if}
    {#if z.spielerReihe.length === 0}
      <p class="meldung info">{T.konk.keineSpieler}</p>
    {:else if angabeFehlt}
      <p class="meldung info">{nach === 'klasse' ? T.konk.klassenKeine : T.konk.klassenKeinTtr}</p>
    {:else}
      <h4>{T.konk.klassenVorschau}</h4>
      <ul class="liste" data-testid="klassen-vorschau">
        {#each vorschau as g (g.name)}
          <li><strong>{g.name}</strong> <span class="leise">· {T.konk.teilnehmer(g.spieler.length)}</span></li>
        {/each}
      </ul>
    {/if}
    <details class="vorlage" bind:open={vorlageOffen}>
      <summary>{T.konk.klassenVorlage}</summary>
      {#if vorlageOffen}
        <KonkurrenzForm datum={z.datum} start={vorlage} {auswahl} knopf={T.app.speichern} speichern={async (e) => { vorlage = e; vorlageOffen = false; }} abbrechen={() => (vorlageOffen = false)} />
      {/if}
    </details>
    <div class="reihe" style="margin-top:12px">
      <button class="ok" disabled={laeuft || angabeFehlt || !z.spielerReihe.length} onclick={klassenAnlegen} data-testid="klassen-anlegen">{T.konk.klassenAnlegen(vorschau.length)}</button>
      <button class="zweit neutral" onclick={() => (assistent = false)}>{T.app.abbrechen}</button>
    </div>
  {:else}
    <div class="reihe">
      <button class="ok" onclick={() => (neu = true)}>+ {T.konk.neu}</button>
      <button class="zweit" onclick={() => (assistent = true)} data-testid="klassen-assistent">{T.konk.klassenAssistent}</button>

    </div>

  {/if}
  {/if}
</section>
</div>

<div class="liste-konk" data-testid="konkurrenz-liste">
{#if z.konkurrenzReihe.length > 1}
  <!-- Ab 09.12.2026: bei mehreren Konkurrenzen je Konkurrenz ein Karteireiter mit Status darunter -->
  <KonkurrenzReiter {z} gewaehlt={gewaehlt} waehlen={(kid) => (gewaehltWahl = merkeReiter(turnierId, 'konkurrenzen', kid))} unterzeile={(k) => T.konk.status[istRundenModus(k.einst.modus) && k.status === 'gruppen' ? 'runden' : k.status] ?? ''} testid="konk-reiter" />
  {#key gewaehlt}
    {#if gewaehlt && z.konkurrenzen[gewaehlt]}
      <KonkurrenzDetail {z} k={z.konkurrenzen[gewaehlt]!} poolListe={pool.liste} {eintragen} ziel={ziel === gewaehlt} {onlineFreigabe} ersatz={ziel === gewaehlt ? ersatz : null} alsReiter />
    {/if}
  {/key}
{:else}
  {#each z.konkurrenzReihe as id (id)}
    <KonkurrenzDetail {z} k={z.konkurrenzen[id]!} poolListe={pool.liste} {eintragen} ziel={ziel === id} {onlineFreigabe} ersatz={ziel === id ? ersatz : null} />
  {/each}
{/if}
</div>
</div>

<style>
  h3 { display: flex; align-items: center; margin-top: 8px; }
  h4 { margin: 12px 0 4px; }
  .oder { margin-top: 14px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .vorlage { margin-top: 12px; }
  .mit-hilfe { display: inline-flex; align-items: center; }
  .zusammen { margin-top: 14px; border-top: 1px solid var(--linie); padding-top: 10px; }
  .zl-raster { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
  @media (max-width: 480px) {
    .zl-raster { grid-template-columns: 1fr; }
  }
  .vorlage summary { font-size: 0.95rem; color: var(--blau); }
  /* PC: Konkurrenzen links groß, Angaben und „Neue Konkurrenz“ rechts daneben (im Code zuerst, damit am Handy oben) */
  @media (min-width: 1100px) {
    .konk-raster { display: grid; grid-template-columns: minmax(0, 3fr) minmax(22rem, 2fr); gap: 0 var(--abstand); align-items: start; }
    .verwaltung { grid-column: 2; grid-row: 1; min-width: 0; }
    .liste-konk { grid-column: 1; grid-row: 1; min-width: 0; }
  }
</style>
