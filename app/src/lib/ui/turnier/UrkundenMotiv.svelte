<script lang="ts">
  import type { UrkundenVorlage } from '../../druck';
  let { vorlage }: { vorlage: UrkundenVorlage } = $props();
</script>

<div class="motiv {vorlage}" aria-hidden="true">
  {#if vorlage === 'klassisch'}
    <i class="medaille"></i>
  {:else if vorlage === 'schlaeger'}
    <i class="schlaeger-kopf"></i><i class="ball"></i>
  {:else if vorlage === 'tisch'}
    <i class="tischplatte"></i>
  {:else if vorlage === 'ballwechsel'}
    <i class="flugbahn"></i><i class="ball"></i><i class="netz"></i>
  {:else}
    <span class="stufe zwei">2</span><span class="stufe eins">1</span><span class="stufe drei">3</span>
  {/if}
</div>

<style>
  .motiv { width: min(48mm, 100%); height: 28mm; position: relative; display: grid; place-items: center; color: var(--urkunden-akzent); flex: none; }
  i { display: block; position: absolute; }
  .medaille { width: 16mm; aspect-ratio: 1; border: 4px double currentColor; border-radius: 50%; }
  .medaille::before, .medaille::after { content: ''; position: absolute; top: 50%; width: 13mm; border-top: 1px solid currentColor; }
  .medaille::before { right: calc(100% + 3mm); } .medaille::after { left: calc(100% + 3mm); }
  .schlaeger-kopf { width: 20mm; height: 17mm; border: 1.4mm solid currentColor; background: var(--urkunden-hell); border-radius: 52%; inset: 3mm auto auto 12mm; transform: rotate(-35deg); }
  .schlaeger-kopf::after { content: ''; position: absolute; inset: auto auto -6mm calc(50% - 2mm); width: 4mm; height: 8mm; border: 1mm solid currentColor; border-radius: 2mm; }
  .ball { width: 6mm; aspect-ratio: 1; border: 1mm solid currentColor; border-radius: 50%; }
  .schlaeger .ball { top: 4mm; right: 7mm; }
  .tischplatte { width: 39mm; height: 21mm; border: 1mm solid currentColor; border-radius: 1mm; background: var(--urkunden-hell); }
  .tischplatte::before, .tischplatte::after { content: ''; position: absolute; }
  .tischplatte::before { inset: -2mm auto -2mm 50%; border-left: 1mm solid currentColor; }
  .tischplatte::after { inset: 50% 0 auto; border-top: .35mm solid currentColor; }
  .flugbahn { width: 80%; height: 75%; top: 1mm; border: 1mm dashed currentColor; border-color: currentColor transparent transparent; border-radius: 60% 50% 0 0; transform: rotate(-9deg); }
  .ballwechsel .ball { top: 2mm; right: 5mm; background: var(--urkunden-hell); }
  .netz { width: 74%; height: 8mm; bottom: 1mm; border-block: 1mm solid currentColor; border-left: 1mm solid currentColor; border-right: 1mm solid currentColor; }
  .podium { grid-template-columns: repeat(3, 1fr); align-items: end; gap: 1mm; padding-inline: 3mm; }
  .stufe { display: grid; place-items: center; border: .65mm solid currentColor; border-bottom-width: 1mm; background: var(--urkunden-hell); font: bold 13pt Georgia, serif; }
  .eins { height: 21mm; }.zwei { height: 16mm; }.drei { height: 12mm; }
</style>
