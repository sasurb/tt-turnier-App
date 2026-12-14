<script lang="ts">
  import { codeEingabe, pinAnzeige } from '../code';
  import { T } from '../texte';

  /** Sechsstellige Kennung mit gemeinsamem Ziffernblock; PC-Tastatur bleibt direkt im Feld nutzbar.
   *  Standard verdeckt (Stationen und Kiosk stehen öffentlich); nur die neue Wunschkennung wird sichtbar eingegeben. */
  let {
    wert = $bindable(''),
    id,
    label,
    autofocus = false,
    disabled = false,
    testid,
    onEingabe,
    sichtbar = false,
  }: { wert?: string; id: string; label: string; autofocus?: boolean; disabled?: boolean; testid?: string; onEingabe?: () => void; sichtbar?: boolean } = $props();

  let feld: HTMLInputElement | undefined = $state();
  $effect(() => {
    if (autofocus) feld?.focus();
  });
  function eingabe(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    wert = codeEingabe(input.value);
    input.value = pinAnzeige(wert);
    onEingabe?.();
  }
  function ziffer(z: string) {
    if (disabled || wert.length >= 6) return;
    wert += z;
    onEingabe?.();
  }
  function loeschen() {
    if (!disabled) {
      wert = wert.slice(0, -1);
      onEingabe?.();
    }
  }
</script>

<div class="kennung-feld">
  <input
    bind:this={feld}
    {id}
    value={pinAnzeige(wert)}
    oninput={eingabe}
    type={sichtbar ? 'text' : 'password'}
    inputmode="numeric"
    pattern="[0-9][0-9][0-9] ?[0-9][0-9][0-9]"
    autocomplete={sichtbar ? 'off' : 'one-time-code'}
    placeholder={sichtbar ? '123 456' : '••• •••'}
    aria-label={label}
    aria-describedby="{id}-hinweis"
    data-testid={testid}
    maxlength="7"
    {disabled}
  />
  <span id="{id}-hinweis" class="sr-only">{T.zugang.sechsZiffern}</span>
  <div class="ziffernblock" role="group" aria-label={T.ziffernblock.titel} data-testid="{id}-ziffernblock">
    {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as z (z)}
      <button type="button" onpointerdown={(e) => e.preventDefault()} onclick={() => ziffer(z)} {disabled} aria-label="{T.ziffernblock.ziffer} {z}" data-testid="{id}-taste-{z}">{z}</button>
    {/each}
    <span class="tastenluecke" aria-hidden="true"></span>
    <button type="button" onpointerdown={(e) => e.preventDefault()} onclick={() => ziffer('0')} {disabled} aria-label="{T.ziffernblock.ziffer} 0" data-testid="{id}-taste-0">0</button>
    <button type="button" class="loeschen" onpointerdown={(e) => e.preventDefault()} onclick={loeschen} disabled={disabled || wert.length === 0} aria-label={T.ziffernblock.loeschen} title={T.ziffernblock.loeschen} data-testid="{id}-loeschen">⌫</button>
  </div>
</div>

<style>
  .kennung-feld { width: min(100%, 19rem); }
  input {
    box-sizing: border-box;
    width: 100%;
    min-height: 56px;
    text-align: center;
    font-family: ui-monospace, monospace;
    font-size: 1.65rem;
    font-weight: 750;
    letter-spacing: 0.12em;
    color: #10243c;
    background: #fff;
    border: 2px solid #52657a;
  }
  .ziffernblock { display: grid; grid-template-columns: repeat(3, minmax(56px, 1fr)); gap: 8px; margin-top: 10px; }
  .ziffernblock button {
    min-width: 56px;
    min-height: 56px;
    padding: 0;
    border: 2px solid #52657a;
    border-radius: 10px;
    background: #fff;
    color: #10243c;
    font: 750 1.55rem/1 ui-monospace, monospace;
    touch-action: manipulation;
  }
  .ziffernblock button:active:not(:disabled) { background: #dce9f5; transform: translateY(1px); }
  .ziffernblock .loeschen { background: #edf1f5; }
  .tastenluecke { min-width: 56px; min-height: 56px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
  @media (min-width: 800px) and (pointer: fine) {
    .kennung-feld { width: 16rem; }
    .ziffernblock { gap: 6px; }
  }
</style>
