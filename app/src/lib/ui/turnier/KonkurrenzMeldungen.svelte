<script lang="ts">
	import { api, meldung } from '$lib/api';
	import { meldeSortieren, type MeldeSortierung } from '$lib/meldungen';
	import { findeTurnier } from '$lib/offline.svelte';
	import { gptLocalStorage } from '$lib/speicher';
	import type { Konkurrenz, KonkurrenzSpieler, Spieler } from '$lib/types';
	import Hilfe from '../Hilfe.svelte';
	import PersonForm from './PersonForm.svelte';
	import SpielerListe from './SpielerListe.svelte';
	import { wert } from './wert';

	let {
		id,
		z,
		eintragToken = '',
		kann = false,
		onfrisch,
		onlokal,
	}: {
		id: string;
		z: Konkurrenz;
		eintragToken?: string;
		kann?: boolean;
		onfrisch: () => Promise<void>;
		onlokal?: () => void;
	} = $props();

	let meldenOffen = $state(false);
	let paarOffen = $state(false);
	let fehler = $state('');
	let auswahl = $state<Record<number, boolean>>({});
	let spielerId1 = $state(0);
	let spielerId2 = $state(0);
	let paarPartnerOffen = $state(false);
	let sortierung = $state<MeldeSortierung>(
		(gptLocalStorage.getItem('tt-konkurrenz-meldungen-sortierung') as MeldeSortierung) || 'nachname',
	);
	let nurZugelassene = $state(false);
	let vereinFilter = $state('');
	let auswahlVorFilter: number[] = [];
	let offenSpielerId = $state<number | null>(null);
	let offenSpielerOffen = $state(false);

	$effect(() => {
		gptLocalStorage.setItem('tt-konkurrenz-meldungen-sortierung', sortierung);
	});

	// Werte im Formular beim Wechsel der Konkurrenz nicht mitnehmen.
	$effect(() => {
		z.id;
		auswahl = {};
		auswahlVorFilter = [];
		nurZugelassene = false;
		vereinFilter = '';
		paarOffen = false;
		meldenOffen = false;
		offenSpielerOffen = false;
		offenSpielerId = null;
	});

	const vereine = $derived(
		[...new Set(z.spieler.map((s) => s.verein).filter(Boolean))].sort((a, b) =>
			a.localeCompare(b, 'de'),
		),
	);
	const sortierungWirksam = $derived<MeldeSortierung>(
		((sortierung === 'ttr_ab' || sortierung === 'ttr_auf') && !z.angaben.includes('ttr')) ||
			(sortierung === 'klasse' && !z.angaben.includes('klasse'))
			? 'nachname'
			: sortierung,
	);
	const sortiert = $derived(meldeSortieren(z.spielerReihe, z.spieler, sortierungWirksam));
	const sichtbar = $derived(
		sortiert.filter(
			(s) => (!nurZugelassene || auswahl[s.id]) && (!vereinFilter || s.verein === vereinFilter),
		),
	);
	const gemeldet = $derived(z.spielerReihe.length);
	const ausgewaehlt = $derived(z.spielerReihe.filter((sid) => auswahl[sid]).length);
	const freieSpieler = $derived(
		z.spieler.filter(
			(s) =>
				!z.paarReihe.some(
					(p) => p.spieler1_id === s.id || p.spieler2_id === s.id,
				),
		),
	);
	const freieSpielerSortiert = $derived(meldeSortieren(freieSpieler, z.spieler, sortierungWirksam));
	const paare = $derived(
		z.paarReihe.map((p) => {
			const s1 = z.spieler.find((s) => s.id === p.spieler1_id);
			const s2 = z.spieler.find((s) => s.id === p.spieler2_id);
			return { id: p.id, name: paarName(s1, s2), key: `${s1?.name ?? ''} ${s2?.name ?? ''}` };
		}).sort((a, b) => a.key.localeCompare(b.key, 'de')),
	);
	const paareGewaehlt = $derived(z.paarReihe.filter((p) => auswahl[p.id]).length);
	const paarSpieler = $derived(z.spieler.find((s) => s.id === offenSpielerId));
	const filterAktiv = $derived(nurZugelassene || vereinFilter !== '');

	$effect(() => {
		if (!filterAktiv) return;
		// Ausgewählte Spieler bleiben trotz Filter sichtbar und abwählbar.
		const sichtbarIds = new Set(sortiert.filter((s) => !vereinFilter || s.verein === vereinFilter).map((s) => s.id));
		for (const s of sortiert) if (auswahl[s.id]) sichtbarIds.add(s.id);
		const verborgen = z.spielerReihe.filter((sid) => !sichtbarIds.has(sid));
		auswahlVorFilter = [...new Set([...auswahlVorFilter, ...verborgen])];
		for (const sid of verborgen) delete auswahl[sid];
	});

	function paarName(s1?: Spieler, s2?: Spieler): string {
		return s1 && s2 ? `${s1.name} / ${s2.name}` : 'Paar';
	}

	function sperren(): boolean {
		return z.status !== 'entwurf';
	}

	async function aktion(action: string, extra: Record<string, unknown> = {}) {
		fehler = '';
		try {
			const body = { konkurrenz: z.id, ...extra };
			if (kann) {
				await api(`/turniere/${id}/meldungen`, {
					method: 'POST',
					body: JSON.stringify({ action, ...body }),
				});
			} else {
				await meldung(action, eintragToken, body);
				onlokal?.();
			}
			await onfrisch();
		} catch (err) {
			fehler = err instanceof Error ? err.message : 'Aktion fehlgeschlagen.';
		}
	}

	function zulassen() {
		const ids = Object.entries(auswahl)
			.filter(([, ja]) => ja)
			.map(([sid]) => Number(sid));
		if (!ids.length) return;
		auswahl = {};
		auswahlVorFilter = [];
		return aktion('zulassen', { spieler: ids });
	}

	async function paarAnlegen(e: SubmitEvent) {
		e.preventDefault();
		fehler = '';
		if (!spielerId1 || !spielerId2 || spielerId1 === spielerId2) {
			fehler = 'Bitte zwei verschiedene Spieler auswählen.';
			return;
		}
		const s1 = z.spieler.find((s) => s.id === spielerId1);
		const s2 = z.spieler.find((s) => s.id === spielerId2);
		const name = `${s1?.name} / ${s2?.name}`;
		const herren = z.geschlecht !== 'w';
		const damen = z.geschlecht !== 'm';
		const s1Ok = (s1?.geschlecht === 'm' && herren) || (s1?.geschlecht === 'w' && damen);
		const s2Ok = (s2?.geschlecht === 'm' && herren) || (s2?.geschlecht === 'w' && damen);
		if (!s1Ok || !s2Ok) {
			fehler = 'Mindestens ein Spieler passt nicht zum Geschlecht dieser Konkurrenz.';
			return;
		}
		try {
			if (kann) {
				await api(`/turniere/${id}/meldungen`, {
					method: 'POST',
					body: JSON.stringify({
						action: 'anmelden', konkurrenz: z.id,
						spieler: [{ name, geschlecht: 'd', verein: '', geburtsjahr: 0 }],
						paare: [{ name, spieler1_id: spielerId1, spieler2_id: spielerId2 }],
					}),
				});
			} else {
				await meldung('anmelden', eintragToken, {
					konkurrenz: z.id,
					spieler: [{ name, geschlecht: 'd', verein: '', geburtsjahr: 0 }],
					paare: [{ name, spieler1_id: spielerId1, spieler2_id: spielerId2 }],
				});
				const t = findeTurnier(id);
				if (t && s1 && s2) {
					const p = { id: 0, name, spieler1_id: spielerId1, spieler2_id: spielerId2 };
					t.zustand.paarReihe.push(p);
					const k = t.zustand.konkurrenzen.find((x) => x.id === z.id);
					k?.paarReihe.push(p);
					onlokal?.();
				}
			}
			paarOffen = false;
			paarPartnerOffen = false;
			spielerId1 = 0;
			spielerId2 = 0;
			await onfrisch();
		} catch (err) {
			fehler = err instanceof Error ? err.message : 'Anlegen fehlgeschlagen.';
		}
	}

	function person(sid: number): KonkurrenzSpieler | undefined {
		return z.spieler.find((s) => s.id === sid);
	}

	async function personSpeichern(spielerId: number, form: Record<string, unknown>) {
		fehler = '';
		try {
			if (kann) {
				await api(`/turniere/${id}/meldungen`, {
					method: 'POST',
					body: JSON.stringify({ action: 'bearbeiten', konkurrenz: z.id, spieler_id: spielerId, spieler: [form] }),
				});
			} else {
				await meldung('bearbeiten', eintragToken, { konkurrenz: z.id, spieler_id: spielerId, spieler: [form] });
				const t = findeTurnier(id);
				const s = t?.zustand.spieler.find((x) => x.id === spielerId);
				if (s) {
					const { angaben: formAngaben, ...stamm } = form;
					Object.assign(s, stamm, (formAngaben ?? {}) as object);
				}
				onlokal?.();
			}
			offenSpielerId = null;
			await onfrisch();
		} catch (err) {
			fehler = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.';
		}
	}

	function personOeffnen(s: Spieler) {
		if (s.geschlecht === 'd') return;
		offenSpielerId = offenSpielerId === s.id ? null : s.id;
		offenSpielerOffen = true;
	}
</script>

<div class="meldeliste">
	<div class="kopfzeile">
		<strong>Meldeliste</strong>
		<span class="leise klein">{gemeldet} {z.art === 'einzel' ? 'Spieler' : 'Paare'}</span>
	</div>
	<div class="werkzeuge">
		{#if z.art === 'einzel'}
			<button class="knopf-klein" disabled={sperren() || !kann} title={sperren() ? 'Meldeliste ist geschlossen' : kann ? '' : 'Nur für Leitung und angemeldete Stationen'} onclick={() => (meldenOffen = !meldenOffen)}>
				{meldenOffen ? 'Schließen' : 'Spieler anmelden'}
			</button>
		{:else}
			<button class="knopf-klein" disabled={sperren()} onclick={() => (paarOffen = !paarOffen)}>
				{paarOffen ? 'Schließen' : 'Paar anmelden'}
			</button>
		{/if}
		{#if z.art === 'einzel'}
			<span class="mit-hilfe">
				<label class="klein-haken"><input type="checkbox" bind:checked={nurZugelassene} /> Nur zugelassene</label>
				<Hilfe thema="turnier" label="Hilfe zur Meldeliste" />
			</span>
		{/if}
		{#if vereine.length}
			<label class="auswahl klein">Verein
				<select bind:value={vereinFilter}>
					<option value="">Alle Vereine</option>
					{#each vereine as v}<option value={v}>{v}</option>{/each}
				</select>
			</label>
		{/if}
		<label class="auswahl klein">Sortierung
			<select
				value={sortierungWirksam}
				onchange={(e) => (sortierung = e.currentTarget.value as MeldeSortierung)}
				data-testid="meldeliste-sortierung"
			>
				<option value="nachname">Nachname A–Z</option>
				<option value="ttr_ab">TTR absteigend</option>
				<option value="ttr_auf">TTR aufsteigend</option>
				<option value="klasse">Klasse</option>
				<option value="verein">Verein</option>
				<option value="anmeldung">Anmeldung</option>
			</select>
		</label>
		<span class="leise klein">{z.art === 'einzel' ? `${ausgewaehlt} ausgewählt` : `${paareGewaehlt} ausgewählt`}</span>
		{#if z.art === 'einzel'}
			<button class="knopf-klein" disabled={sperren() || !ausgewaehlt} onclick={zulassen}>
				Ausgewählte zulassen
			</button>
		{:else}
			<button class="knopf-klein" disabled={sperren() || !paareGewaehlt} onclick={() => {
				const ids = z.paarReihe.filter((p) => auswahl[p.id]).map((p) => p.id);
				auswahl = {};
				auswahlVorFilter = [];
				return aktion('zulassen', { paare: ids });
			}}>Ausgewählte Paare zulassen</button>
		{/if}
	</div>
	{#if fehler}<p class="fehler" role="alert">{fehler}</p>{/if}
	{#if meldenOffen && !sperren()}
		<PersonForm angaben={z.angaben} onsenden={async (form) => {
			fehler = '';
			try {
				if (kann) {
					await api(`/turniere/${id}/meldungen`, {
						method: 'POST',
						body: JSON.stringify({ action: 'anmelden', konkurrenz: z.id, spieler: [form] }),
					});
				} else {
					await meldung('anmelden', eintragToken, { konkurrenz: z.id, spieler: [form] });
					const t = findeTurnier(id);
					if (t) {
						const s = { id: 0, status: 'vorgemeldet' as const, ...form };
						t.zustand.spieler.push(s as unknown as Spieler);
						z.spieler.push(s as unknown as Spieler);
						z.spielerReihe.push(0);
						onlokal?.();
					}
				}
				meldenOffen = false;
				await onfrisch();
			} catch (err) {
				fehler = err instanceof Error ? err.message : 'Anmelden fehlgeschlagen.';
			}
		}} onabbrechen={() => (meldenOffen = false)} />
	{/if}
	{#if paarOffen && z.art === 'doppel' && !sperren()}
		<form class="paar-anmelden" onsubmit={paarAnlegen}>
			<label>Spieler 1
				<select bind:value={spielerId1} required>
					<option value={0} disabled>Bitte wählen</option>
					{#each freieSpielerSortiert as s}
						<option value={s.id}>{s.name}{s.verein ? ` (${s.verein})` : ''}</option>
					{/each}
				</select>
			</label>
			{#if !paarPartnerOffen}
				<button class="knopf-klein" type="button" onclick={() => (paarPartnerOffen = true)}>Zweiten Spieler auswählen</button>
			{:else}
				<label>Spieler 2
					<select bind:value={spielerId2} required>
						<option value={0} disabled>Bitte wählen</option>
						{#each freieSpielerSortiert as s}
							<option value={s.id}>{s.name}{s.verein ? ` (${s.verein})` : ''}</option>
						{/each}
					</select>
				</label>
			{/if}
			<button class="knopf" type="submit">Paar anmelden</button>
		</form>
	{/if}

	{#if z.art === 'einzel'}
		<div class="spieler-tabelle" role="table" aria-label="Meldeliste">
			<div class="spieler-kopf" role="row">
				<span role="columnheader"></span>
				<span role="columnheader">Name</span>
				<span role="columnheader">Verein</span>
				<span role="columnheader">Angaben</span>
				<span role="columnheader">Status</span>
			</div>
			<SpielerListe
				spieler={sichtbar}
				auswahl={!sperren()}
				auswahlIds={auswahl}
				onzeile={personOeffnen}
				onsortieren={(ids) => { sortierung = 'anmeldung'; return aktion('sortieren', { reihenfolge: ids }); }}
			>
				{#snippet status(s)}
					<span class="status status-{s.status}">{s.status === 'vorgemeldet' ? 'Vorgemeldet' : s.status === 'ausgeschieden' ? 'Ausgeschieden' : 'Gemeldet'}</span>
				{/snippet}
			</SpielerListe>
		</div>
		{#if sichtbar.length === 0}
			<p class="leise klein">{gemeldet ? 'Keine Spieler im aktuellen Filter.' : 'Noch keine Spieler gemeldet.'}</p>
		{/if}
	{:else}
		<SpielerListe
			spieler={paare}
			auswahl={!sperren()}
			auswahlIds={auswahl}
			onsortieren={(ids) => aktion('sortieren', { reihenfolge: ids })}
		/>
		{#if paare.length === 0}<p class="leise klein">Noch keine Paare gemeldet.</p>{/if}
	{/if}
	{#if offenSpielerId !== null && offenSpielerOffen}
		<div class="dialog-hintergrund" role="presentation" onclick={() => (offenSpielerOffen = false)}>
			<div class="dialog karte" role="dialog" aria-modal="true" aria-labelledby="spieler-bearbeiten-titel" tabindex="-1"
				onclick={(e) => e.stopPropagation()}
				onkeydown={(e) => e.key === 'Escape' && (offenSpielerOffen = false)}>
				<h3 id="spieler-bearbeiten-titel">Spieler bearbeiten</h3>
				<PersonForm angaben={z.angaben} spieler={paarSpieler} kann={!sperren()}
					bearbeiten
					onsenden={(form) => personSpeichern(offenSpielerId!, form)}
					onabbrechen={() => (offenSpielerOffen = false)} />
			</div>
		</div>
	{/if}
</div>

<style>
	.meldeliste { display: flex; flex-direction: column; gap: 10px; }
	.kopfzeile, .werkzeuge { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
	.werkzeuge { font-size: 0.9rem; }
	.werkzeuge .auswahl { display: flex; align-items: center; gap: 6px; }
	.werkzeuge select { width: auto; min-width: 7rem; }
	.mit-hilfe { display: inline-flex; align-items: center; gap: 6px; }
	.mit-hilfe :global(.hilfe) { margin-left: 0; }
	.klein-haken { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
	.spieler-tabelle { min-width: 0; }
	.spieler-kopf {
		display: grid;
		grid-template-columns: 32px minmax(150px, 1.4fr) minmax(100px, 1fr) minmax(100px, 1fr) 110px;
		gap: 8px;
		padding: 6px 8px;
		font-size: 0.8rem;
		color: var(--text-leise);
	}
	.status { white-space: nowrap; font-size: 0.8rem; }
	.status-vorgemeldet { color: var(--warnung); }
	.status-ausgeschieden { color: var(--text-leise); }
	.paar-anmelden { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 8px; }
	.paar-anmelden label { flex: 1; min-width: 180px; }
	.dialog-hintergrund {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: grid;
		place-items: center;
		padding: 20px;
		background: rgb(0 0 0 / 45%);
	}
	.dialog { width: min(560px, 100%); max-height: 90dvh; overflow-y: auto; }
	.dialog h3 { margin-top: 0; }
	.fehler { margin: 0; }

	@media (min-width: 1100px) {
		.werkzeuge { flex-wrap: wrap; gap: 8px 12px; font-size: 0.9rem; }
		.werkzeuge > button { flex: 0 0 auto; white-space: nowrap; }
		.werkzeuge .auswahl { flex: 0 0 auto; }
		.werkzeuge select {
			flex: 0 0 auto;
			width: max-content;
			min-width: 9rem;
			max-width: none;
			padding-inline: 10px;
		}
		.werkzeuge .klein-haken { white-space: nowrap; }
	}
</style>
