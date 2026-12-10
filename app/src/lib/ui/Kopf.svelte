<script lang="ts">
	import { seite } from '$lib/navigieren';
	import type { KopfAktion, KopfStatus } from '$lib/types';
	import { ausloggen, konto, laden } from '$lib/konto.svelte';
	import { kopfAblage } from '$lib/ui/kopf-ablage.svelte';
	import Hilfe from './Hilfe.svelte';
	import ThemeToggle from './ThemeToggle.svelte';

	let {
		titel,
		status,
		aktionen = [],
	}: { titel?: string; status?: KopfStatus; aktionen?: KopfAktion[] } = $props();
	let abmeldenOffen = $state(false);
	let kontoOffen = $state(false);
	let kontoForm = $state({ name: '', passwort: '' });
	let kontoFehler = $state('');
	let kontoLaeuft = $state(false);

	$effect(() => {
		if (!konto.token) kontoOffen = false;
	});

	async function absenden(e: SubmitEvent) {
		e.preventDefault();
		kontoFehler = '';
		kontoLaeuft = true;
		try {
			await laden(kontoForm.name.trim(), kontoForm.passwort);
			kontoForm = { name: '', passwort: '' };
		} catch (err) {
			kontoFehler = err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.';
		} finally {
			kontoLaeuft = false;
		}
	}
</script>

<header>
	<a class="marke" href={seite('#start')}>Tischtennis<br /><small>Turnierleitung</small></a>
	{#if titel}<h1>{titel}</h1>{/if}
	<div class="ablage" data-testid="kopf-ablage">{@render kopfAblage.snippet?.()}</div>
	<div class="konto">
		{#if status}
			<span class="status {status.art}">{status.text}</span>
		{/if}
		<nav>
			{#each aktionen as a}
				{#if a.art === 'hilfe'}
					<Hilfe thema={a.thema} label={a.text} />
				{:else}
					<button class="knopf-klein" onclick={a.tun}>{a.text}</button>
				{/if}
			{/each}
			<ThemeToggle />
			{#if konto.token}
				<button
					class="knopf-klein konto-knopf"
					title="Abmelden"
					onclick={() => (abmeldenOffen = true)}
				>
					<span class="name">{konto.name}</span><span aria-hidden="true"> ⏻</span>
				</button>
			{:else}
				<button class="knopf-klein" onclick={() => (kontoOffen = !kontoOffen)}>
					{kontoOffen ? 'Schließen' : 'Anmelden'}
				</button>
			{/if}
		</nav>
	</div>
</header>

{#if kontoOffen}
	<form class="konto-anmeldung karte" onsubmit={absenden}>
		<div class="zeile">
			<strong>Anmelden</strong>
			<span class="leise klein">Nur zum Erstellen und Bearbeiten nötig. Zuschauen geht ohne Konto.</span>
		</div>
		<div class="zeile">
			<label>Benutzername <input bind:value={kontoForm.name} required autocomplete="username" /></label>
			<label>Passwort <input type="password" bind:value={kontoForm.passwort} required autocomplete="current-password" /></label>
			<button class="knopf" type="submit" disabled={kontoLaeuft}>
				{kontoLaeuft ? 'Prüfe …' : 'Anmelden'}
			</button>
		</div>
		{#if kontoFehler}<p class="fehler" role="alert">{kontoFehler}</p>{/if}
	</form>
{/if}

{#if abmeldenOffen}
	<div class="dialog-hintergrund" role="presentation" onclick={() => (abmeldenOffen = false)}>
		<div
			class="dialog karte"
			role="dialog"
			aria-modal="true"
			aria-labelledby="abmelden-titel"
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.key === 'Escape' && (abmeldenOffen = false)}
			tabindex="-1"
		>
			<h2 id="abmelden-titel">Abmelden?</h2>
			<p class="leise">
				Offene Einträge dieses Geräts bleiben bestehen. Du kannst dich danach mit einem anderen Konto anmelden.
			</p>
			<div class="dialog-knoepfe">
				<button class="knopf-klein" onclick={() => (abmeldenOffen = false)}>Angemeldet bleiben</button>
				<button class="knopf" onclick={() => { ausloggen(); abmeldenOffen = false; }}>Abmelden</button>
			</div>
		</div>
	</div>
{/if}

<style>
	header {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 10px 20px;
		background: var(--kartenfarbe);
		border-bottom: 1px solid var(--rahmen);
		position: sticky;
		top: 0;
		z-index: 40;
	}
	.marke {
		font-weight: 800;
		line-height: 1.05;
		color: var(--akzent);
		letter-spacing: 0.01em;
		flex: none;
	}
	.marke small {
		font-weight: 500;
		color: var(--text-leise);
		font-size: 0.72rem;
	}
	header h1 {
		margin: 0;
		font-size: 1.1rem;
		font-weight: 600;
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ablage {
		flex: 1 1 auto;
		min-width: 0;
		max-width: 100%;
		display: flex;
		justify-content: flex-end;
		align-items: center;
		overflow: hidden;
	}
	.ablage:empty { display: none; }
	.ablage :global(.status) {
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		gap: 12px;
		flex-wrap: nowrap;
		white-space: nowrap;
		color: var(--text-leise);
		font-size: 0.88rem;
	}
	.ablage :global(.status) :global(a) { color: inherit; }
	.konto {
		display: flex;
		align-items: center;
		gap: 12px;
		flex: none;
	}
	.konto .status {
		font-size: 0.85rem;
		color: var(--text-leise);
		white-space: nowrap;
	}
	.konto .status.ok::before,
	.konto .status.fehler::before {
		content: '';
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--ok);
		margin-right: 5px;
	}
	.konto .status.fehler::before { background: var(--fehler); }
	nav {
		display: flex;
		gap: 6px;
		align-items: center;
	}
	.konto-knopf {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		max-width: 200px;
	}
	.konto-knopf .name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.konto-anmeldung { margin-bottom: 16px; }
	.konto-anmeldung .zeile { align-items: flex-end; }
	.konto-anmeldung label { flex: 1; }
	.dialog-hintergrund {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 45%);
		z-index: 70;
		display: grid;
		place-items: center;
		padding: 20px;
	}
	.dialog {
		width: min(440px, 100%);
		margin: 0;
	}
	.dialog h2 { margin-top: 0; }
	.dialog-knoepfe {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		flex-wrap: wrap;
		margin-top: 16px;
	}

	@media (max-width: 600px) {
		header { position: relative; flex-wrap: wrap; }
		.konto { min-width: 0; margin-left: auto; }
		.konto-knopf .name { display: none; }
		.ablage {
			order: 3;
			flex: 1 0 100%;
			margin-right: 0;
			overflow: visible;
		}
		.ablage :global(.status) {
			flex-wrap: wrap;
			white-space: normal;
		}
		.konto .status { display: none; }
	}
</style>
