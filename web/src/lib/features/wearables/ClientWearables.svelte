<script lang="ts">
	// The wearables page. For the client it also keeps itself up to date: on opening, and while it
	// stays open, it asks the server to pull new readings (the server decides if one is due), then
	// reloads. The coach's read-only copy has no sync and no links to change anything.
	import { onDestroy, onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Settings from '@lucide/svelte/icons/settings';
	import { card, clientPage, error, help, primary, secondary } from '$lib/features/cms/styles';
	import { formatAgo } from '$lib/wearables/format';
	import { findProvider } from '$lib/wearables/providers';
	import { autoSyncMinutes, syncDue } from '$lib/wearables/schedule';
	import type { loadWearableDashboard } from '$lib/server/wearables/dashboard';
	import WearableDashboard from './WearableDashboard.svelte';

	type Data = Awaited<ReturnType<typeof loadWearableDashboard>>;
	// `base` is where the client pages live: /app for the client, the coach's preview path otherwise.
	let {
		data,
		audience = 'client',
		base = '/app'
	}: { data: Data; audience?: 'client' | 'coach'; base?: string } = $props();

	let syncing = $state(false);
	let note = $state('');
	let now = $state(new Date());

	const nameOf = (provider: string) => findProvider(provider)?.name ?? provider;
	const deviceNames = $derived(data.connections.map((connection) => nameOf(connection.provider)));
	const lastSynced = $derived(
		data.connections
			.map((connection) => connection.last_synced_at)
			.filter((time): time is string => time !== null)
			.sort()
			.at(-1) ?? null
	);
	const failing = $derived(data.connections.filter((connection) => connection.status === 'error'));

	async function sync(manual: boolean) {
		if (audience !== 'client' || syncing || data.connections.length === 0) return;
		if (!manual && !data.connections.some((connection) => syncDue(connection, new Date(), false)))
			return;
		syncing = true;
		note = '';
		try {
			const response = await fetch('/api/wearables/sync', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ manual })
			});
			if (!response.ok) throw new Error('sync failed');
			const { outcomes } = (await response.json()) as { outcomes: { status: string }[] };
			// Anything that was tried changes what the page knows (new readings, or a new "last tried").
			if (outcomes.some((outcome) => outcome.status !== 'skipped')) await invalidateAll();
			if (manual)
				note = outcomes.some((outcome) => outcome.status === 'failed')
					? 'Some devices could not be synced.'
					: outcomes.some((outcome) => outcome.status === 'synced')
						? 'Up to date.'
						: 'Already up to date.';
		} catch {
			if (manual) note = 'Could not sync. Check your connection and try again.';
		} finally {
			syncing = false;
		}
	}

	let timer: ReturnType<typeof setInterval> | undefined;
	const onVisible = () => {
		if (document.visibilityState === 'visible') void sync(false);
	};
	onMount(() => {
		void sync(false);
		// Re-check now and then while the page stays open; the server still paces each device.
		timer = setInterval(() => {
			now = new Date();
			if (document.visibilityState === 'visible') void sync(false);
		}, 5 * 60_000);
		document.addEventListener('visibilitychange', onVisible);
	});
	onDestroy(() => {
		clearInterval(timer);
		if (typeof document !== 'undefined')
			document.removeEventListener('visibilitychange', onVisible);
	});
</script>

<svelte:head
	><title>Wearables | Configains</title><meta
		name="robots"
		content="noindex, nofollow"
	/></svelte:head
>
<main class="{clientPage} mx-auto grid max-w-[760px] gap-6 p-6">
	<p class="m-0"><a href={base}>Back to {audience === 'client' ? 'your plan' : 'the client'}</a></p>
	<h1 class="m-0">Steps, sleep and heart rate</h1>

	<section class={card} aria-labelledby="devices-heading">
		<h2 id="devices-heading" class="m-0 mb-2 text-[1.25rem] font-bold">
			{audience === 'client' ? 'Your devices' : 'Devices'}
		</h2>
		{#if data.connections.length === 0}
			<p class="m-0 text-muted">
				{audience === 'client' ? 'No device connected.' : 'This client has no device connected.'}
			</p>
		{:else}
			<p class="m-0">
				<strong>{deviceNames.join(', ')}</strong>
				<span class="text-muted">, synced {formatAgo(lastSynced, now)}</span>
			</p>
		{/if}

		{#if audience === 'client'}
			{#each failing as connection (connection.id)}
				<p class="{error} mt-3! mb-0! p-3!" role="status">
					<strong>{nameOf(connection.provider)}:</strong>
					{connection.last_error ?? 'The last sync did not work.'}
				</p>
			{/each}
			<div class="mt-4 flex flex-wrap items-center gap-3">
				{#if data.connections.length > 0}
					<button type="button" class={primary} disabled={syncing} onclick={() => sync(true)}>
						<RefreshCw size={18} class={syncing ? 'animate-spin' : ''} aria-hidden="true" />{syncing
							? 'Syncing…'
							: 'Sync now'}
					</button>
				{/if}
				<a class={secondary} href="{base}/wearables/connections"
					><Settings size={18} aria-hidden="true" />{data.connections.length === 0
						? 'Connect a device'
						: 'Manage devices'}</a
				>
			</div>
			<p class="sr-only" role="status" aria-live="polite">{syncing ? 'Syncing' : note}</p>
			{#if note}<p class="{help} mt-3! mb-0!" aria-hidden="true">{note}</p>{/if}
			{#if data.connections.length > 0}
				<p class="{help} mt-3! mb-0!">
					Syncs about every {autoSyncMinutes} minutes while this page is open.
				</p>
			{/if}
		{/if}
	</section>

	<WearableDashboard {data} {audience} />
</main>
