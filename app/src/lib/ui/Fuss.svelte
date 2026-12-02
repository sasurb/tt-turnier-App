<script lang="ts">
  import { linkZu } from '../router.svelte';
  import { T } from '../texte';
  import { darstellung, darstellungSetzen, DICHTEN, FARBSCHEMATA } from '../darstellung.svelte';
  import { SPENDENWEGE } from '../rechtliches';
</script>

<footer>
  <a href={linkZu('hilfe')} data-testid="fuss-hilfe">{T.fuss.hilfe}</a>
  <a href={linkZu('impressum')}>{T.fuss.impressum}</a>
  <a href={linkZu('datenschutz')}>{T.fuss.datenschutz}</a>
  <a href={linkZu('kontakt')}>{T.fuss.kontakt}</a>
  <a href={linkZu('bedingungen')}>{T.fuss.bedingungen}</a>
  {#if SPENDENWEGE.length}<a href={linkZu('spenden')} data-testid="fuss-spenden">{T.spenden.fuss}</a>{/if}
  <details class="darstellung">
    <summary>{T.darstellung.titel}</summary>
    <div class="optionen">
      <div class="wahl">
        <label for="gpt-farbschema">{T.darstellung.farbschema}</label>
        <select id="gpt-farbschema" value={darstellung.farbschema} onchange={(e) => darstellungSetzen({ farbschema: e.currentTarget.value as (typeof FARBSCHEMATA)[number] })}>
          {#each FARBSCHEMATA as w (w)}<option value={w}>{T.darstellung.schemaWerte[w]}</option>{/each}
        </select>
      </div>
      <div class="wahl">
        <label for="gpt-dichte">{T.darstellung.dichte}</label>
        <select id="gpt-dichte" value={darstellung.dichte} onchange={(e) => darstellungSetzen({ dichte: e.currentTarget.value as (typeof DICHTEN)[number] })}>
          {#each DICHTEN as w (w)}<option value={w}>{T.darstellung.dichteWerte[w]}</option>{/each}
        </select>
      </div>
    </div>
  </details>
  <!-- Urheberhinweis: nach AGPL-3.0 § 7 b in veränderten Fassungen beizubehalten -->
  <a href={linkZu('ueber')} class="urheber" data-testid="fuss-ueber">{T.fuss.urheber}</a>
</footer>

<style>
  footer {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 4px 20px;
    padding: 8px 16px calc(env(safe-area-inset-bottom) + 20px);
    font-size: 0.9rem;
    background: var(--flaeche);
    border-top: 1px solid var(--linie);
  }
  footer a { color: var(--leise); min-height: 44px; display: inline-flex; align-items: center; }
  @media (max-width: 600px) { footer { gap: 2px 14px; padding-inline: 12px; } }
  .darstellung { color: var(--leise); }
  .darstellung[open] { flex-basis: 100%; text-align: center; }
  .darstellung summary { cursor: pointer; min-height: 44px; padding: 11px 3px; }
  .darstellung summary:focus-visible { outline: 3px solid var(--fokus); outline-offset: 2px; }
  .optionen { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 20px; }
  .wahl { display: grid; gap: 4px; text-align: left; }
  .wahl label { margin: 0; }
  .optionen select { min-height: 44px; width: auto; }
  footer .urheber { flex-basis: 100%; justify-content: center; font-size: 0.85rem; }
</style>
