<script lang="ts">
  import { linkZu } from '../router.svelte';
  import { T } from '../texte';
  import { SPENDENWEGE } from '../rechtliches';
</script>

<footer>
  <a href={linkZu('hilfe')} data-testid="fuss-hilfe">{T.fuss.hilfe}</a>
  <a href={linkZu('impressum')}>{T.fuss.impressum}</a>
  <a href={linkZu('datenschutz')}>{T.fuss.datenschutz}</a>
  <a href={linkZu('kontakt')}>{T.fuss.kontakt}</a>
  <a href={linkZu('bedingungen')}>{T.fuss.bedingungen}</a>
  <a href={linkZu('umfrage')} data-testid="fuss-umfrage">{T.umfrage.fussLink}</a>
  {#if SPENDENWEGE.length}<a href={linkZu('spenden')} data-testid="fuss-spenden">{T.spenden.fuss}</a>{/if}
  <!-- Urheberhinweis: nach AGPL-3.0 § 7 b in veränderten Fassungen beizubehalten -->
  <a href={linkZu('ueber')} class="urheber" data-testid="fuss-ueber">{T.fuss.urheber}</a>
  <!-- Ab 09.12.2026: Versionsangabe im Fuß (ohne Zusatz zur Entwicklungslinie) -->
  <span class="version" data-testid="fuss-version">{T.ueber.version(__APP_VERSION__)}</span>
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
  footer .urheber { flex-basis: 100%; justify-content: center; font-size: 0.85rem; }
  footer .version { flex-basis: 100%; text-align: center; font-size: 0.8rem; color: var(--leise); }
</style>
