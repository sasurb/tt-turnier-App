<script lang="ts">
  /**
   * Verwaltung (Admin, ab 0.22): TTVSH-Vereinsliste aktualisieren. Der Seitenquelltext der LivePZ-Seite wird eingefügt,
   * die App liest die Vereinsauswahl, zeigt die Unterschiede und erzeugt die Datei app/src/lib/daten/ttvsh-vereine.json.
   * Die Datei kommt per GitHub ins Repo (docs/vereinsliste.md) und gilt mit dem nächsten Veröffentlichen überall.
   */
  import { T } from '../texte';
  import { LIVEPZ_SEITE } from '../engine/livepz';
  import { standAlterTage, TTVSH, VEREINSLISTE_ALT_TAGE, vereinslisteDatei, vereinslisteLesen, vereinslistenVergleich, type ListenVergleich, type TtvshVerein } from '../engine/vereinsliste';
  import Hilfe from './Hilfe.svelte';

  const ANLEITUNG = 'https://github.com/sasurb/tt-turnier-gpt/blob/main/docs/vereinsliste.md';
  const alter = standAlterTage(TTVSH.stand);
  const veraltet = alter >= VEREINSLISTE_ALT_TAGE;

  let quelltext = $state('');
  let neu = $state<TtvshVerein[] | null>(null);
  let vergleich = $state<ListenVergleich | null>(null);
  let fehler = $state('');
  /** Aufklapp-Zustand selbst merken (open={…} würde bei jeder Änderung neu gesetzt) */
  let auf = $state<boolean | null>(null);

  function tag(iso: string) {
    return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  }
  function heute() {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function pruefen() {
    fehler = '';
    const liste = vereinslisteLesen(quelltext);
    quelltext = '';
    if (liste.length < 20) {
      neu = null;
      vergleich = null;
      fehler = T.vereinsliste.keineGefunden;
      return;
    }
    neu = liste;
    vergleich = vereinslistenVergleich(TTVSH.vereine, liste);
  }

  function herunterladen() {
    if (!neu) return;
    const blob = new Blob([vereinslisteDatei(neu, heute())], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ttvsh-vereine.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
</script>

<details class="karte" data-testid="admin-vereinsliste" open={auf ?? veraltet} ontoggle={(e) => (auf = e.currentTarget.open)}>
  <summary><span class="kopf">{T.vereinsliste.titel}<Hilfe text={T.vereinsliste.hilfe} /></span></summary>
  <p class="leise" data-testid="vereinsliste-stand">{T.vereinsliste.stand(tag(TTVSH.stand), TTVSH.vereine.length)}</p>
  {#if veraltet}<p class="meldung fehler" role="status" data-testid="vereinsliste-alt">{T.vereinsliste.alt(alter)}</p>{/if}
  <ol class="schritte">
    {#each T.vereinsliste.schritte as s (s)}<li>{s}</li>{/each}
  </ol>
  <div class="reihe">
    <a class="knopf zweit" href={LIVEPZ_SEITE} target="_blank" rel="noopener">{T.vereinsliste.seite} ↗</a>
    <a class="knopf zweit neutral" href={ANLEITUNG} target="_blank" rel="noopener">{T.vereinsliste.anleitung} ↗</a>
  </div>
  <label for="vl-quelltext">{T.vereinsliste.feld}</label>
  <textarea id="vl-quelltext" rows="4" bind:value={quelltext} spellcheck="false" data-testid="vereinsliste-feld"></textarea>
  <button class="ok" onclick={pruefen} disabled={!quelltext.trim()} data-testid="vereinsliste-pruefen">{T.vereinsliste.pruefen}</button>
  {#if fehler}<p class="meldung fehler" role="alert">{fehler}</p>{/if}
  {#if vergleich && neu}
    <p class="meldung ok" role="status" data-testid="vereinsliste-vergleich">{T.vereinsliste.vergleich(vergleich.neu.length, vergleich.entfallen.length, vergleich.umbenannt.length, vergleich.gleich)}</p>
    {#if vergleich.entfallen.length > TTVSH.vereine.length * 0.2}<p class="meldung fehler" role="alert" data-testid="vereinsliste-vielesweg">{T.vereinsliste.vieleWeg}</p>{/if}
    {#if vergleich.neu.length}
      <details><summary>{T.vereinsliste.neu} ({vergleich.neu.length})</summary><ul>{#each vergleich.neu as v (v.nr)}<li>{v.name} ({v.nr})</li>{/each}</ul></details>
    {/if}
    {#if vergleich.entfallen.length}
      <details><summary>{T.vereinsliste.entfallen} ({vergleich.entfallen.length})</summary><ul>{#each vergleich.entfallen as v (v.nr)}<li>{v.name} ({v.nr})</li>{/each}</ul></details>
    {/if}
    {#if vergleich.umbenannt.length}
      <details><summary>{T.vereinsliste.umbenannt} ({vergleich.umbenannt.length})</summary><ul>{#each vergleich.umbenannt as v (v.nr)}<li>{v.alt} → {v.neu}</li>{/each}</ul></details>
    {/if}
    {#if !vergleich.neu.length && !vergleich.entfallen.length && !vergleich.umbenannt.length}<p class="leise">{T.vereinsliste.unveraendert}</p>{/if}
    <button class="ok" onclick={herunterladen} data-testid="vereinsliste-herunterladen">{T.vereinsliste.herunterladen}</button>
  {/if}
</details>

<style>
  .kopf { display: inline-flex; align-items: center; gap: 6px; }
  .schritte { padding-left: 1.4rem; margin: 8px 0 12px; }
  .schritte li { margin: 4px 0; }
  textarea { width: 100%; font-family: monospace; font-size: 0.85rem; }
  button { margin-top: 8px; }
</style>
