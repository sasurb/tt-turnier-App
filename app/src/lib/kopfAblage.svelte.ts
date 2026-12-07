import type { Snippet } from 'svelte';

/**
 * Ablage für Inhalte, die ein Bildschirm im oberen App-Balken (neben „tt-turnier-App“) zeigen möchte. Der Leitstand
 * legt hier Postfach und Verbindungsstand ab, damit sein eigener Balken Platz für Turniername und Spielerliste hat.
 * Der Inhalt bleibt ein Snippet seines Besitzers (Zustand und Ereignisse bleiben dort) und wird nur im Kopf gezeichnet.
 */
class KopfAblage {
  inhalt = $state.raw<Snippet | null>(null);
}

export const kopfAblage = new KopfAblage();
