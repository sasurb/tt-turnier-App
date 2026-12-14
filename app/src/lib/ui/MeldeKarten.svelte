<script lang="ts">
  /**
   * Ab 08.12.2026: Konkurrenzen der Online-Anmeldung als Karten (Termin, Spielsystem, Zulassung, Startgeld mit
   * Ermäßigung, freie Plätze) mit Knöpfen für die drei Meldewege. Keine Namen von Gemeldeten (nur Zahlen).
   */
  import type { AnmeldungInfo, AnmeldungKonkurrenz } from '@shared/protokoll';
  import { T } from '../texte';
  import { startgeldText } from '../engine/startgeld';
  import Symbol from './Symbol.svelte';
  import Hilfe from './Hilfe.svelte';
  import { meldewege, type Meldeweg } from './meldewege';

  let {
    info,
    waehlen,
    aktiv = null,
    knoepfe = true,
    ohneTitel = false,
  }: {
    info: AnmeldungInfo;
    waehlen: (weg: Meldeweg, konkurrenz: string) => void;
    /** Gerade gewählter Meldeweg (hebt die passenden Knöpfe hervor) */
    aktiv?: Meldeweg | null;
    /** Ab 09.12.2026: ohne Knöpfe (Übersicht über dem Formular der Sammelmeldung) */
    knoepfe?: boolean;
    ohneTitel?: boolean;
  } = $props();

  const datum = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const form = (k: AnmeldungKonkurrenz) => k.form ?? (k.art === 'einzel' ? 'einzel' : k.art === 'mannschaft' ? 'gruppe' : 'beides');

  function zulassung(k: AnmeldungKonkurrenz): string[] {
    const z = k.zulassung;
    if (!z) return [];
    const aus: string[] = [];
    if (z.ttrMin !== null || z.ttrMax !== null) aus.push(T.meldung.karten.ttr(z.ttrMin, z.ttrMax));
    if (z.jahrgangVon !== null || z.jahrgangBis !== null) aus.push(T.meldung.karten.jahrgang(z.jahrgangVon, z.jahrgangBis));
    if (z.geschlecht.length) aus.push(T.meldung.karten.nur(z.geschlecht.map((g) => T.meldung.karten.geschlecht[g] ?? g).join(', ')));
    if (z.nurHobby) aus.push(T.meldung.karten.hobby);
    return aus;
  }

  function plaetze(k: AnmeldungKonkurrenz): { text: string; voll: boolean; gemeldet: number } {
    const b = info.belegung[k.id] ?? { plaetze: 0, warteliste: 0 };
    if (k.max === null) return { text: T.meldung.karten.unbegrenzt, voll: false, gemeldet: b.plaetze };
    const frei = k.max - b.plaetze;
    return frei > 0 && b.warteliste === 0 ? { text: T.meldung.karten.frei(frei, k.max), voll: false, gemeldet: b.plaetze } : { text: T.meldung.karten.voll, voll: true, gemeldet: b.plaetze };
  }
  const SYMBOL = { einzel: 'person', doppel: 'paar', mixed: 'paar', mannschaft: 'mannschaft' } as const;
</script>

<section class="karten-bereich" aria-labelledby={ohneTitel ? undefined : 'mk-titel'} aria-label={ohneTitel ? T.meldung.karten.titel : undefined}>
  {#if !ohneTitel}<h2 id="mk-titel" class="mk-titel">{T.meldung.karten.titel} <span class="leise">({info.einstellungen.konkurrenzen.length})</span><Hilfe text={T.meldung.karten.hilfe} /></h2>{/if}
  <ul class="melde-karten">
    {#each info.einstellungen.konkurrenzen as k (k.id)}
      {@const p = plaetze(k)}
      {@const zu = zulassung(k)}
      {@const wege = meldewege(info, k)}
      <li class="mk art-{k.art}" data-testid="melde-karte" data-konkurrenz={k.id}>
        <div class="mk-kopf">
          <span class="mk-art"><Symbol name={SYMBOL[k.art]} groesse={18} />{T.meldung.karten.art[k.art]}</span>
          <h3>{k.name}</h3>
        </div>
        <dl class="mk-daten">
          <div>
            <dt><Symbol name="kalender" groesse={18} /><span class="sr">{T.meldung.karten.termin}</span></dt>
            <dd data-testid="mk-termin">{datum(k.tag ?? info.turnier.datum)}{k.beginn ? `, ${T.meldung.karten.ab(k.beginn)}` : ''}</dd>
          </div>
          {#if k.modus && Object.hasOwn(T.konk.modi, k.modus)}
            <div>
              <dt><Symbol name="tabellen" groesse={18} /><span class="sr">{T.meldung.karten.system}</span></dt>
              <dd>{T.konk.modi[k.modus]}{k.art === 'mannschaft' ? ` · ${T.meldung.karten.staerke(k.min ?? 1, k.maxSpieler ?? 20)}` : ''}</dd>
            </div>
          {/if}
          <div>
            <dt><Symbol name="zulassung" groesse={18} /><span class="sr">{T.meldung.karten.zulassung}</span></dt>
            <dd data-testid="mk-zulassung">{zu.length ? zu.join(' · ') : T.meldung.karten.offenFuerAlle}</dd>
          </div>
          <div>
            <dt><Symbol name="kasse" groesse={18} /><span class="sr">{T.meldung.karten.startgeld}</span></dt>
            <dd data-testid="mk-startgeld">{k.startgeld ? startgeldText(k) : T.meldung.karten.keinStartgeld}</dd>
          </div>
          <div>
            <dt><Symbol name="teilnehmer" groesse={18} /><span class="sr">{T.meldung.karten.plaetze}</span></dt>
            <dd class:voll={p.voll} data-testid="mk-plaetze">{p.text}{p.gemeldet ? ` · ${T.meldung.karten.gemeldet(p.gemeldet)}` : ''}</dd>
          </div>
        </dl>
        {#if !info.moeglich}
          <p class="mk-zu leise">{T.meldung.karten.geschlossen}</p>
        {:else if knoepfe}
          <div class="mk-knoepfe">
            {#if wege.allein}
              <button type="button" class:zweit={aktiv !== 'allein'} class="ok" onclick={() => waehlen('allein', k.id)} data-testid="mk-allein">
                {T.meldung.karten.knopfAllein}
              </button>
              {#if k.art !== 'einzel' && form(k) !== 'gruppe' && k.art !== 'mannschaft'}<span class="mk-hinweis leise">{T.meldung.karten.alleinDoppel}</span>{/if}
            {/if}
            {#if wege.doppel}
              <button type="button" class:zweit={aktiv !== 'doppel'} class="ok" onclick={() => waehlen('doppel', k.id)} data-testid="mk-doppel">{T.meldung.karten.knopfDoppel}</button>
            {/if}
            {#if wege.mannschaft}
              <button type="button" class:zweit={aktiv !== 'mannschaft'} class="ok" onclick={() => waehlen('mannschaft', k.id)} data-testid="mk-mannschaft">{T.meldung.karten.knopfMannschaft}</button>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .mk-titel { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 20px 0 8px; }
  .melde-karten { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 17.5rem), 1fr)); gap: 14px; }
  .mk {
    --mk-farbe: var(--b-teilnehmer);
    background: var(--flaeche);
    box-shadow: var(--schatten);
    border: 1px solid var(--linie);
    border-left: 6px solid var(--mk-farbe);
    border-radius: 12px;
    padding: 12px 14px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .mk.art-doppel, .mk.art-mixed { --mk-farbe: var(--b-tabellen); }
  .mk.art-mannschaft { --mk-farbe: var(--b-konkurrenzen); }
  .mk-kopf { display: flex; flex-direction: column; gap: 2px; }
  .mk-art { display: inline-flex; align-items: center; gap: 6px; font-size: 0.85rem; font-weight: 700; color: var(--mk-farbe); text-transform: uppercase; letter-spacing: 0.04em; }
  h3 { margin: 0; font-size: 1.2rem; overflow-wrap: anywhere; }
  .mk-daten { margin: 0; display: flex; flex-direction: column; gap: 6px; flex: 1; }
  .mk-daten > div { display: flex; gap: 10px; align-items: flex-start; }
  .mk-daten dt { margin: 0; color: var(--mk-farbe); padding-top: 2px; }
  .mk-daten dd { margin: 0; overflow-wrap: anywhere; }
  .mk-daten dd.voll { color: var(--orange-text); font-weight: 600; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .mk-knoepfe { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }
  .mk-knoepfe button { width: 100%; min-height: 44px; margin: 0; }
  .mk-hinweis { font-size: 0.85rem; margin-top: -4px; }
  .mk-zu { margin: 0; }
</style>
