<script lang="ts">
	import { untrack } from 'svelte';
	import { api, meldung } from '$lib/api';
	import { findeTurnier } from '$lib/offline.svelte';
	import type { TurnierEintrag, TurnierZustand } from '$lib/types';
	import { zeitplanSpeichern, zeitplanVorschlag } from '$lib/ui/zeitplan';
	import Wartezimmer from './Wartezimmer.svelte';
	import TurnierKonkurrenzen from './TurnierKonkurrenzen.svelte';
	import VereineVerwalten from './VereineVerwalten.svelte';

	let {
		id,
		zustand,
		eintrag,
		lokal,
		kann = false,
		onfrisch,
	}: {
		id: string;
		zustand: TurnierZustand;
		eintrag?: TurnierEintrag;
		lokal: boolean;
		kann?: boolean;
		onfrisch: () => Promise<void>;
	} = $props();

	let angaben = $state(zustand.angaben);
	let fusszeile = $state(zustand.fusszeile ?? '');
	let speichernOffen = $state(false);
	let zeitplanOffen = $state(false);
	let planung = $state({
		start: zustand.startzeit?.slice(11, 16) ?? '09:00',
		spielminuten: zustand.spielminuten ?? 12,
		wechselminuten: zustand.wechselminuten ?? 3,
		pausen: (zustand.pausen ?? []).map((p) => ({
			von: p.von.slice(11, 16),
			bis: p.bis.slice(11, 16),
			grund: p.grund,
		})),
	});
	let angabenFehler = $state('');
	let zeitplanFehler = $state('');
	let angabenStatus = $state('');
	let zeitplanStatus = $state('');
	let angabenLaeuft = $state(false);
	let zeitplanLaeuft = $state(false);

	// Nach „Aktualisieren“ kommt derselbe Turnierzustand mit neuem Stand an:
	// nur dann Formulare neu befüllen, sonst würden Tipp-Eingaben überschrieben.
	let standZuletzt = $state(zustand.stand);
	$effect(() => {
		if (zustand.stand !== standZuletzt) {
			standZuletzt = zustand.stand;
			untrack(() => {
				angaben = [...zustand.angaben];
				fusszeile = zustand.fusszeile ?? '';
				planung = {
					start: zustand.startzeit?.slice(11, 16) ?? '09:00',
					spielminuten: zustand.spielminuten ?? 12,
					wechselminuten: zustand.wechselminuten ?? 3,
					pausen: (zustand.pausen ?? []).map((p) => ({
						von: p.von.slice(11, 16),
						bis: p.bis.slice(11, 16),
						grund: p.grund,
					})),
				};
			});
		}
	});

	function iso(zeit: string): string {
		return `${zustand.datum}T${zeit}:00`;
	}

	function zeitplanFehlerText(err: unknown): string {
		return err instanceof Error && err.message
			? err.message
			: 'Zeitplan konnte nicht gespeichert werden.';
	}

	async function angabenSpeichern() {
		angabenFehler = '';
		angabenStatus = '';
		angabenLaeuft = true;
		try {
			if (lokal && eintrag) {
				await meldung('angaben_setzen', eintrag.token, {
					angaben,
					fusszeile: fusszeile.trim(),
				});
				const lokalTurnier = findeTurnier(id);
				if (lokalTurnier) {
					lokalTurnier.zustand = { ...zustand, angaben, fusszeile: fusszeile.trim() };
				}
			} else {
				await api(`/turniere/${id}/angaben`, {
					method: 'PUT',
					body: JSON.stringify({ angaben, fusszeile: fusszeile.trim() }),
				});
			}
			await onfrisch();
			angabenStatus = 'Gespeichert.';
			speichernOffen = false;
		} catch (err) {
			angabenFehler = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
		} finally {
			angabenLaeuft = false;
		}
	}

	async function zeitplanAendern(vorschlag = false) {
		zeitplanFehler = '';
		zeitplanStatus = '';
		zeitplanLaeuft = true;
		try {
			if (vorschlag && !zeitplanOffen) zeitplanOffen = true;
			await zeitplanSpeichern({
				id,
				zustand,
				eintrag,
				lokal,
				kann,
				planung,
				vorschlag,
				onfrisch,
			});
			zeitplanStatus = vorschlag ? 'Vorschlag übernommen.' : 'Gespeichert.';
		} catch (err) {
			zeitplanFehler = zeitplanFehlerText(err);
			if (vorschlag) zeitplanStatus = '';
		} finally {
			zeitplanLaeuft = false;
		}
	}
</script>

{#if kann}
	<details class="abschnitt speichern-angaben" open={!zustand.abgeschlossen}>
		<summary>
			<h2 class="titel">Angaben im Turnier</h2>
			<span class="leise klein">{angaben.length ? angaben.join(', ') : 'Nur Name, Verein, Geburtsjahr und Geschlecht'}</span>
		</summary>
		<p class="leise">
			Welche Angaben Spieler bei der Anmeldung machen. Der Umfang gilt für alle Konkurrenzen.
			Nachträglich hinzugefügte Angaben bleiben bei bestehenden Spielern leer.
		</p>
		<div class="haken-gruppe">
			<label><input type="checkbox" value="ttr" bind:group={angaben} /> TTR</label>
			<label><input type="checkbox" value="qttr" bind:group={angaben} /> QTTR</label>
			<label><input type="checkbox" value="klasse" bind:group={angaben} /> Klasse</label>
			<label><input type="checkbox" value="email" bind:group={angaben} /> E-Mail</label>
			<label><input type="checkbox" value="telefon" bind:group={angaben} /> Telefon</label>
			<label><input type="checkbox" value="verband" bind:group={angaben} /> Verband</label>
			<label><input type="checkbox" value="bezirk" bind:group={angaben} /> Bezirk</label>
			<label><input type="checkbox" value="kreis" bind:group={angaben} /> Kreis</label>
		</div>
		<label class="feld">Fußzeile auf Berichten (optional)
			<textarea bind:value={fusszeile} rows="2" maxlength="500"
				placeholder="z. B. Ergebnisdienst: …"></textarea>
		</label>
		<div class="zeile">
			<button class="knopf" disabled={angabenLaeuft} onclick={angabenSpeichern}>
				{angabenLaeuft ? 'Speichere …' : 'Angaben speichern'}
			</button>
			{#if angabenStatus}<span class="ok">{angabenStatus}</span>{/if}
		</div>
		{#if angabenFehler}<p class="fehler" role="alert">{angabenFehler}</p>{/if}
	</details>
{/if}

<TurnierKonkurrenzen {id} {zustand} {eintrag} {lokal} {kann} {onfrisch} />

<details class="abschnitt zeitplan-angaben" open={!!zustand.startzeit && zeitplanOffen}>
	<summary>
		<h2 class="titel">Zeitplan</h2>
		<span class="leise klein">
			{zustand.startzeit
				? `${zustand.startzeit.slice(11, 16)} Uhr · ${zustand.spielminuten} Min. Spiel · ${zustand.wechselminuten} Min. Wechsel`
				: 'Noch nicht geplant'}
		</span>
	</summary>
	<p class="leise">
		Geplante Uhrzeiten gelten für alle Spiele. Nach gestarteten Runden werden nur
		künftige Spiele neu berechnet.
	</p>
	{#if kann}
		<div class="zeitplan-felder">
			<label>Beginn
				<input type="time" bind:value={planung.start} />
			</label>
			<label>Minuten pro Spiel
				<input type="number" min="5" max="60" bind:value={planung.spielminuten} />
			</label>
			<label>Minuten Wechsel
				<input type="number" min="0" max="30" bind:value={planung.wechselminuten} />
			</label>
		</div>
		<h3>Pausen</h3>
		{#if planung.pausen.length === 0}
			<p class="leise klein">Keine Pausen eingetragen.</p>
		{:else}
			{#each planung.pausen as pause, i}
				<div class="pause-zeile">
					<input type="time" bind:value={pause.von} aria-label={`Pause ${i + 1} von`} />
					<span>bis</span>
					<input type="time" bind:value={pause.bis} aria-label={`Pause ${i + 1} bis`} />
					<input bind:value={pause.grund} maxlength="80" aria-label={`Pause ${i + 1} Grund`} />
					<button class="knopf-klein" onclick={() => planung.pausen.splice(i, 1)}>Entfernen</button>
				</div>
			{/each}
		{/if}
		<div class="zeitplan-knoepfe">
			<button class="knopf-klein" onclick={() => planung.pausen.push({
				von: '12:00', bis: '12:30', grund: 'Pause',
			})}>Pause hinzufügen</button>
			<button class="knopf-klein" disabled={zeitplanLaeuft}
				onclick={() => zeitplanAendern(true)}>Vorschlag berechnen</button>
			<button class="knopf" disabled={zeitplanLaeuft}
				onclick={() => zeitplanAendern()}>
				{zeitplanLaeuft ? 'Speichere …' : 'Zeitplan speichern'}
			</button>
		</div>
		<p class="leise klein">
			Ein Vorschlag plant gemeinsame Mittags- und Nachmittagspausen. Konkurrenzpausen
			und bereits begonnene Runden bleiben erhalten.
		</p>
		{#if zeitplanStatus}<p class="ok">{zeitplanStatus}</p>{/if}
		{#if zeitplanFehler}<p class="fehler" role="alert">{zeitplanFehler}</p>{/if}
	{/if}
</details>

{#if zustand.wartezimmer.length > 0}
	<Wartezimmer {id} {zustand} {eintrag} {lokal} {kann} {onfrisch} />
{/if}

<VereineVerwalten {zustand} {kann} />

<style>
	.abschnitt { margin-bottom: 8px; }
	.abschnitt > summary {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: nowrap;
		min-height: 44px;
		cursor: pointer;
		padding-top: 8px;
	}
	.abschnitt > summary .titel {
		flex: none;
		font-size: 1.2rem;
		margin: 0;
	}
	.abschnitt > summary > .leise {
		flex: 1 1 auto;
		min-width: 0;
	}
	.haken-gruppe {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 18px;
		margin: 12px 0;
	}
	.haken-gruppe label {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
	}
	.feld { max-width: 700px; }
	.zeitplan-felder {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin: 12px 0;
	}
	.zeitplan-felder label { width: 160px; }
	.zeitplan-knoepfe, .pause-zeile {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		margin: 12px 0;
	}
	.pause-zeile input[type='time'] { width: auto; }
	.pause-zeile input:not([type]) { flex: 1; min-width: 140px; }
	.ok { color: var(--ok); }
</style>
