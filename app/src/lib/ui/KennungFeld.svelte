<script lang="ts">
  /** Persönliche vierstellige PIN; führende Nullen bleiben erhalten. */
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
  function einfuegen(e: ClipboardEvent) {
    // Alte achtstellige Codes nicht stillschweigend auf eine fremde vierstellige PIN kürzen.
    if ((e.clipboardData?.getData('text') ?? '').replace(/\\D/g, '').length > 4) {
      e.preventDefault();
      wert = '';
      if (feld) feld.value = '';
    }
  }
  function eingabe(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    wert = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = wert;
  }
</script>

<div class="pin" role="group" aria-label={label}>
  <input
    bind:this={feld}
    {id}
    value={wert}
    oninput={eingabe}
    onpaste={einfuegen}
    type="password"
    inputmode="numeric"
    pattern="[0-9]{4}"
    maxlength="4"
    autocomplete="one-time-code"
    placeholder="••••"
    aria-label={label}
    aria-describedby="{id}-hinweis"
    {disabled}
  />
  <span id="{id}-hinweis" class="sr-only">Vier Ziffern</span>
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
