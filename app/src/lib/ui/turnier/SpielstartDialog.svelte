<script lang="ts">
  import { onMount } from 'svelte';
  import { ART } from '@shared/protokoll';
  import { fehlendeCheckins } from '../../engine/abfragen';
  import { kassenZeile, startgeldKassiert } from '../../engine/kasse';
  import { euro } from '../../engine/modell';
  import { kurzId } from '../../engine/ids';
  import type { Spiel } from '../../engine/modell';
  import type { TurnierZustand } from '../../engine/zustand';

  let { z, spiel, kassenRecht, eintragen, schliessen }: {
    z: TurnierZustand;
    spiel: Spiel;
    kassenRecht: boolean;
    eintragen: (art: string, d: Record<string, unknown>) => Promise<unknown>;
    schliessen: () => void;
  } = $props();

  // Nur bislang nicht eingecheckte Beteiligte mit tatsächlicher, offener Forderung.
  // Ohne aktive Kassenführung ist ein Startgeld lediglich ein Ausschreibungshinweis.
  const zahlungen = $derived(startgeldKassiert(z)
    ? fehlendeCheckins(z, spiel).map((id) => kassenZeile(z, id)).filter((x) => x.offen > 0)
    : []);
  let auswahl = $state<Record<string, boolean>>({});
  let senden = $state(false);
  let fehler = $state('');
  let dialog: HTMLDialogElement | undefined = $state();

  onMount(() => {
    dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  });

  function abbrechen() {
    // Bis zur abschließenden Bestätigung bleiben alle Zahlungen und Check-ins unverändert.
    dialog?.close();
    schliessen();
  }

  async function bestaetigen(e: SubmitEvent) {
    e.preventDefault();
    if (senden || zahlungen.some((x) => auswahl[x.spieler] === undefined)) return;
    if (!kassenRecht && zahlungen.some((x) => auswahl[x.spieler] === true)) {
      fehler = 'Für die Buchung ist eine Kassenberechtigung erforderlich.';
      return;
    }
    senden = true;
    fehler = '';
    try {
      // Erst alle Fragen beantworten; bei Abbruch wurde noch nichts geschrieben.
      for (const x of zahlungen) {
        if (!auswahl[x.spieler]) continue;
        const gebucht = await eintragen(ART.startgeldGebucht, {
          id: kurzId(), spieler: x.spieler, betrag: x.offen, art: 'bar', beimSpielstart: true,
        });
        if (gebucht === false) throw new Error('Zahlung konnte nicht gespeichert werden. Das Spiel wurde nicht gestartet.');
      }
      const gestartet = await eintragen(ART.spielGestartet, { konkurrenz: spiel.konkurrenz, spiel: spiel.id });
      if (gestartet === false) throw new Error('Der Spielstart konnte nicht gespeichert werden.');
      abbrechen();
    } catch (e) {
      fehler = e instanceof Error ? e.message : String(e);
    } finally {
      senden = false;
    }
  }
</script>

<dialog bind:this={dialog} oncancel={(e) => { e.preventDefault(); abbrechen(); }} aria-labelledby="spielstart-titel" data-testid="spielstart-checkin">
  <form onsubmit={bestaetigen}>
    <h2 id="spielstart-titel">Spielstart und Check-in</h2>
    <p>Mit dem tatsächlichen Spielstart werden bislang fehlende Spieler automatisch eingecheckt. Ein bloßer Aufruf oder eine Tischzuweisung löst keinen Check-in aus.</p>
    {#each zahlungen as x (x.spieler)}
      <fieldset>
        <legend><strong>{x.name}</strong>: Startgeld von {euro(x.offen)} bereits bezahlt?</legend>
        <label class="haken">
          <input type="radio" name={'zahlung-' + x.spieler} checked={auswahl[x.spieler] === true}
            disabled={!kassenRecht || senden} onchange={() => (auswahl = { ...auswahl, [x.spieler]: true })} />
          Ja – Zahlung als bar erhalten buchen
        </label>
        <label class="haken">
          <input type="radio" name={'zahlung-' + x.spieler} checked={auswahl[x.spieler] === false}
            disabled={senden} onchange={() => (auswahl = { ...auswahl, [x.spieler]: false })} />
          Nein – Forderung bleibt offen
        </label>
      </fieldset>
    {/each}
    {#if !kassenRecht}
      <p class="meldung info">Ohne Kassenberechtigung kannst du keine Zahlung bestätigen. Bitte den Zahlungseingang von der Kasse erfassen lassen.</p>
    {/if}
    {#if fehler}<p role="alert" class="meldung fehler">{fehler}</p>{/if}
    <div class="reihe">
      <button class="ok" type="submit" disabled={senden || zahlungen.some((x) => auswahl[x.spieler] === undefined)} data-testid="spielstart-bestaetigen">Spiel verbindlich starten</button>
      <button class="zweit neutral" type="button" disabled={senden} onclick={abbrechen}>Abbrechen</button>
    </div>
  </form>
</dialog>

<style>
  dialog { border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche); color: var(--text); width: min(94vw, 37rem); max-height: 85dvh; overflow-y: auto; padding: 22px; }
  dialog::backdrop { background: rgb(0 0 0 / 60%); }
  fieldset { border: 1px solid var(--linie); border-radius: 8px; margin: 12px 0; padding: 10px 12px; }
  .haken { display: flex; align-items: center; gap: 10px; min-height: 44px; }
  .reihe { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
</style>
