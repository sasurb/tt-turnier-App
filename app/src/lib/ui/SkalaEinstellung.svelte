<script lang="ts">
  /**
   * Wertungsskala der Sparte (ab 0.23, Wunsch 30.11.): Namen und Obergrenzen der Hobby-Stufen H1–H4 und der
   * Vereinsklassen E–A sowie die Startwerte der Einstufung. Gilt für Vorschläge (Klassen-Assistent, TTR-Grenzen),
   * die Einstufung im Spielerformular und in der Online-Anmeldung. Bestehende Konkurrenzen behalten ihre Grenzen.
   * Ändern darf nur die Spartenleitung; alle anderen sehen die Werte.
   */
  import type { SkalaStufe } from '@shared/protokoll';
  import { T } from '../texte';
  import { fehlerText } from '../app.svelte';
  import { klassen, skalaSpeichern } from '../klassen.svelte';
  import { aktiveSkala, istStandardSkala, skalaPruefen, standardSkala } from '../engine/stufen';
  import Hilfe from './Hilfe.svelte';

  const darf = true; // Zugang zu dieser Seite ist auf die Turnierleitung beschränkt.

  /** Formularwerte als Text (Eingabefelder), gefüllt aus der aktiven Skala */
  type Zeile = { id: SkalaStufe['id']; name: string; bis: string; start: string };
  function zeilenAus(s: SkalaStufe[]): Zeile[] {
    return s.map((x) => ({ id: x.id, name: x.name, bis: x.bis === null ? '' : String(x.bis), start: x.start === undefined ? '' : String(x.start) }));
  }
  let zeilen = $state<Zeile[]>(zeilenAus(aktiveSkala()));
  let geaendert = $state(false);
  // Neu füllen, wenn die Skala vom Server kommt (solange nichts eingetippt ist)
  $effect(() => {
    void klassen.skala;
    if (!geaendert) zeilen = zeilenAus(aktiveSkala());
  });
  let meldung = $state<{ ok: boolean; text: string } | null>(null);
  let laeuft = $state(false);

  function alsSkala(): unknown {
    const zahl = (t: string) => (/^\s*\d{1,5}\s*$/.test(t) ? Number(t) : NaN);
    return zeilen.map((z) => ({
      id: z.id,
      name: z.name,
      bis: z.id === 'A' ? null : zahl(z.bis),
      ...(z.id.startsWith('H') ? { start: zahl(z.start) } : {}),
    }));
  }
  const pruefung = $derived(skalaPruefen(alsSkala()));

  async function speichern(skala: SkalaStufe[] | null) {
    laeuft = true;
    meldung = null;
    try {
      await skalaSpeichern(skala && istStandardSkala(skala) ? null : skala);
      geaendert = false;
      zeilen = zeilenAus(aktiveSkala());
      meldung = { ok: true, text: skala && !istStandardSkala(skala) ? T.skala.gespeichert : T.skala.standardGesetzt };
    } catch (x) {
      meldung = { ok: false, text: fehlerText(x, T.app.fehlerAllgemein) };
    } finally {
      laeuft = false;
    }
  }
  function absenden(e: SubmitEvent) {
    e.preventDefault();
    if (pruefung.ok) void speichern(pruefung.skala);
  }
</script>

<details class="karte" data-testid="skala">
  <summary>Einstufung der Leistungsklassen und Hobbystufen{#if klassen.skala}<span class="marke">{T.skala.eigen}</span>{/if}</summary>
  <p class="leise">{T.skala.text}<Hilfe text={T.skala.hilfe} /></p>
  {#if !darf}<p class="meldung info">{T.skala.nurLeitung}</p>{/if}
  <form onsubmit={absenden}>
    <div class="rollen">
      <table>
        <thead>
          <tr><th>{T.skala.stufe}</th><th>{T.skala.name}</th><th class="z">{T.skala.bis}</th><th class="z">{T.skala.start}</th></tr>
        </thead>
        <tbody>
          {#each zeilen as z, i (z.id)}
            {#if i === 0 || i === 4}
              <tr class="gruppe"><th colspan="4">{i === 0 ? T.skala.hobby : T.skala.verein}</th></tr>
            {/if}
            <tr>
              <td class="id">{z.id}</td>
              <td><input value={z.name} oninput={(e) => ((zeilen[i]!.name = e.currentTarget.value), (geaendert = true))} disabled={!darf} maxlength="40" aria-label={T.skala.nameVon(z.id)} autocomplete="off" /></td>
              <td class="z">
                {#if z.id === 'A'}<span class="leise">{T.skala.offen}</span>{:else}<input class="zahl" inputmode="numeric" value={z.bis} oninput={(e) => ((zeilen[i]!.bis = e.currentTarget.value), (geaendert = true))} disabled={!darf} maxlength="4" aria-label={T.skala.bisVon(z.id)} autocomplete="off" />{/if}
              </td>
              <td class="z">
                {#if z.id.startsWith('H')}<input class="zahl" inputmode="numeric" value={z.start} oninput={(e) => ((zeilen[i]!.start = e.currentTarget.value), (geaendert = true))} disabled={!darf} maxlength="4" aria-label={T.skala.startVon(z.id)} autocomplete="off" />{:else}<span class="leise">–</span>{/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if darf}
      {#if !pruefung.ok && geaendert}<p class="meldung fehler" role="alert" data-testid="skala-fehler">{pruefung.fehler}</p>{/if}
      <div class="reihe knoepfe">
        <button type="submit" class="ok" disabled={!pruefung.ok || !geaendert || laeuft} data-testid="skala-speichern">{T.skala.speichern}</button>
        <button type="button" class="zweit warn" disabled={laeuft || (!klassen.skala && !geaendert)} onclick={() => { if (confirm(T.skala.standardFrage)) void speichern(standardSkala()); }}>{T.skala.standard}</button>
      </div>
    {/if}
    {#if meldung}<p class="meldung" class:ok={meldung.ok} class:fehler={!meldung.ok} role="status">{meldung.text}</p>{/if}
  </form>
</details>

<style>
  summary .marke { margin-left: 8px; }
  .rollen { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 4px 6px; text-align: left; border-bottom: 1px solid var(--linie); vertical-align: middle; }
  th { font-size: 0.85rem; color: var(--leise); font-weight: 600; }
  tr.gruppe th { padding-top: 12px; font-size: 0.95rem; color: var(--text); }
  .z { text-align: right; }
  .id { font-weight: 800; width: 2.5rem; }
  td input { width: 100%; min-width: 8rem; }
  td input.zahl { width: 5.5rem; min-width: 0; text-align: right; font-variant-numeric: tabular-nums; }
  .knoepfe { margin-top: 10px; }
</style>
