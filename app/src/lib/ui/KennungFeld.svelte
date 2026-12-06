<script lang="ts">
  import { codeEingabe } from '../code';

  /** Persönliche sechsstellige Kennung; führende Nullen bleiben erhalten. */
  let {
    wert = $bindable(''),
    id,
    label,
    autofocus = false,
    disabled = false,
  }: { wert?: string; id: string; label: string; autofocus?: boolean; disabled?: boolean } = $props();

  let feld: HTMLInputElement | undefined = $state();
  $effect(() => {
    if (autofocus) feld?.focus();
  });
  function eingabe(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    wert = codeEingabe(input.value);
    input.value = wert;
  }
</script>

<div class="pin">
  <input
    bind:this={feld}
    {id}
    value={wert}
    oninput={eingabe}
    type="password"
    inputmode="numeric"
    pattern="[0-9]{6}"
    autocomplete="one-time-code"
    placeholder="••• •••"
    aria-label={label}
    aria-describedby="{id}-hinweis"
    {disabled}
  />
  <span id="{id}-hinweis" class="sr-only">Sechs Ziffern</span>
</div>

<style>
  .pin { display: flex; justify-content: flex-start; }
  .pin input {
    width: 9rem;
    max-width: 100%;
    min-height: 48px;
    text-align: center;
    font-family: ui-monospace, monospace;
    font-size: 1.5rem;
    letter-spacing: 0.18em;
  }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>
