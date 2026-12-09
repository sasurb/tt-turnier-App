<script lang="ts" module>
  /** Gewählter Karteireiter je Turnier und Bereich – bleibt beim Wechsel zwischen Bereichen erhalten (nur im Speicher) */
  const gemerkt = new Map<string, string>();
  export function gemerkterReiter(turnier: string, bereich: string): string | null {
    return gemerkt.get(`${turnier}|${bereich}`) ?? null;
  }
  export function merkeReiter(turnier: string, bereich: string, kid: string): string {
    gemerkt.set(`${turnier}|${bereich}`, kid);
    return kid;
  }
</script>

<script lang="ts">
  /**
   * Ab 09.12.2026: Karteireiter je Konkurrenz (Bereiche „Konkurrenzen“ und „Teilnehmer“). Unter dem Namen steht eine
   * kleine Zeile – der Status („Meldung“, „Gruppenphase“ …) oder „x von y“ gemeldet. Am Handy laufen die Reiter
   * in mehreren Zeilen um (kein waagerechtes Scrollen).
   */
  import type { TurnierZustand } from '../../engine/zustand';
  import type { KonkurrenzZustand } from '../../engine/modell';
  import { T } from '../../texte';
  import { farbeVonKonkurrenz } from '../../engine/konkurrenzfarbe';

  let { z, gewaehlt, waehlen, unterzeile, testid }: {
    z: TurnierZustand;
    gewaehlt: string | null;
    waehlen: (kid: string) => void;
    unterzeile: (k: KonkurrenzZustand) => string;
    testid: string;
  } = $props();
</script>

<div class="konk-reiter" role="tablist" aria-label={T.konk.reiterLabel} data-testid={testid}>
  {#each z.konkurrenzReihe as kid (kid)}
    {@const k = z.konkurrenzen[kid]!}
    <button type="button" role="tab" class="reiter-knopf" aria-selected={gewaehlt === kid} onclick={() => waehlen(kid)} data-testid="{testid}-{kid}" style:--kfarbe={farbeVonKonkurrenz(z.konkurrenzReihe, kid)}>
      <span class="name">{k.einst.name}</span>
      <small class="unter">{unterzeile(k)}</small>
    </button>
  {/each}
</div>

<style>
  .konk-reiter { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; padding: 6px; border: 1px solid var(--linie); background: var(--flaeche); border-radius: var(--radius); }
  .reiter-knopf { display: grid; justify-items: start; gap: 0; min-height: 48px; min-width: 44px; padding: 4px 14px; border: 1px solid transparent; border-left: 5px solid var(--kfarbe, var(--linie)); border-radius: 8px; background: var(--grund); color: var(--text); text-align: left; font-weight: 700; flex: 0 1 auto; max-width: 100%; }
  .reiter-knopf[aria-selected='true'] { background: var(--bereich, var(--blau)); color: var(--auf-bereich, #fff); border-color: var(--bereich, var(--blau)); border-left-color: var(--kfarbe, var(--bereich)); }
  .name { overflow-wrap: anywhere; line-height: 1.2; }
  .unter { font-weight: 500; font-size: 0.78rem; line-height: 1.2; opacity: 0.9; }
  @media (max-width: 600px) { .reiter-knopf { flex: 1 1 40%; } }
</style>
