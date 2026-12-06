<script lang="ts">
	// Where a client connects and disconnects devices and chooses what each one may share. Plain
	// forms that work without JavaScript; `enhance` only keeps the page from reloading.
	import { enhance } from '$app/forms';
	import Plug from '@lucide/svelte/icons/plug';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Unplug from '@lucide/svelte/icons/unplug';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import {
		badgeNeutral,
		badgeOk,
		badgeWarn,
		card,
		clientPage,
		error,
		help,
		primary,
		secondary,
		secondaryDanger,
		success
	} from '$lib/features/cms/styles';
	import { formatAgo } from '$lib/wearables/format';
	import { describeMetric, findProvider, type ProviderListing } from '$lib/wearables/providers';
	import { metricLabels, type WearableConnection } from '$lib/wearables/types';

	type Data = { connections: WearableConnection[]; providers: ProviderListing[] };
	type Form = { ok?: boolean; message?: string } | null | undefined;
	let { data, form }: { data: Data; form?: Form } = $props();

	const connected = $derived(new Set(data.connections.map((connection) => connection.provider)));
	const listing = (id: string) => data.providers.find((provider) => provider.id === id);
	const nameOf = (id: string) => listing(id)?.name ?? findProvider(id)?.name ?? id;
	const available = $derived(
		data.providers.filter((provider) => provider.connectable && !connected.has(provider.id))
	);
	const unavailable = $derived(data.providers.filter((provider) => !provider.connectable));
</script>

<svelte:head
	><title>Your devices | Configains</title><meta
		name="robots"
		content="noindex, nofollow"
	/></svelte:head
>
<main class="{clientPage} mx-auto grid max-w-[760px] gap-6 p-6">
	<p class="m-0"><a href="/app/wearables">Back to steps, sleep and heart rate</a></p>
	<h1 class="m-0">Your devices</h1>

	{#if form?.message}
		<p class={form.ok ? success : error} role={form.ok ? 'status' : 'alert'}>{form.message}</p>
	{/if}

	<section class={card} aria-labelledby="privacy">
		<h2 id="privacy" class="m-0 mb-2 flex items-center gap-2 text-[1.25rem] font-bold">
			<ShieldCheck size={20} class="text-cyan-deep" aria-hidden="true" />What is shared
		</h2>
		<ul class="m-0 grid list-disc gap-1 pl-5">
			<li>Only what you tick is copied from a device.</li>
			<li>Your coach, Cash, can see it. You can disconnect or delete it any time.</li>
		</ul>
	</section>

	<section aria-labelledby="connected-heading" class="grid gap-4">
		<h2 id="connected-heading" class="m-0 text-[1.5rem] font-bold">Connected</h2>
		{#each data.connections as connection (connection.id)}
			{@const info = listing(connection.provider)}
			<article class={card}>
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h3 class="m-0 text-[1.25rem] font-bold">{nameOf(connection.provider)}</h3>
					{#if connection.status === 'error'}
						<span class={badgeWarn}>Needs attention</span>
					{:else}
						<span class={badgeOk}>Connected</span>
					{/if}
				</div>
				<p class="{help} mt-2! mb-0!">
					{connection.last_synced_at
						? `Last synced ${formatAgo(connection.last_synced_at)}.`
						: 'Not synced yet.'}
					{#if connection.status === 'error' && connection.last_error}
						{connection.last_error}
					{/if}
				</p>

				{#if info && info.metrics.length > 0}
					<form method="POST" action="?/permissions" class="mt-4 grid gap-3" use:enhance>
						<input type="hidden" name="connection" value={connection.id} />
						<fieldset class="m-0 grid gap-2 border-0 p-0">
							<legend class="mb-1 font-semibold">Share</legend>
							{#each info.metrics as metric (metric)}
								<label class="flex min-h-11 items-center gap-3">
									<input
										type="checkbox"
										name="permissions"
										value={metric}
										checked={connection.permissions.includes(metric)}
										class="size-5 accent-cyan-ink"
									/>
									<span
										><strong>{metricLabels[metric]}</strong>
										<span class="block text-[0.85rem] text-muted"
											>{describeMetric(metric, info.fields)}</span
										></span
									>
								</label>
							{/each}
						</fieldset>
						<button type="submit" class={secondary}>Save sharing</button>
					</form>
				{:else}
					<p class="mt-4 mb-0 text-muted">This device can't sync any more.</p>
				{/if}

				<form
					method="POST"
					action="?/disconnect"
					class="mt-5 grid gap-3 border-t border-line pt-4"
					use:enhance={({ formData, cancel }) => {
						if (
							formData.get('delete_data') === 'on' &&
							!confirm(
								`Delete everything ${nameOf(connection.provider)} has synced? This cannot be undone.`
							)
						)
							cancel();
					}}
				>
					<input type="hidden" name="connection" value={connection.id} />
					<label class="flex min-h-11 items-center gap-3">
						<input type="checkbox" name="delete_data" class="size-5 accent-cyan-ink" />
						<span>Also delete the data this device synced</span>
					</label>
					<button type="submit" class={secondaryDanger}
						><Unplug size={18} aria-hidden="true" />Disconnect</button
					>
				</form>
			</article>
		{:else}
			<p class="m-0 text-muted">No device connected.</p>
		{/each}
	</section>

	{#if available.length > 0}
		<section aria-labelledby="available-heading" class="grid gap-4">
			<h2 id="available-heading" class="m-0 text-[1.5rem] font-bold">Add a device</h2>
			{#each available as provider (provider.id)}
				<article class={card}>
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h3 class="m-0 text-[1.25rem] font-bold">{provider.name}</h3>
						{#if provider.sample}<span class={badgeNeutral}>Sample data</span>{/if}
					</div>
					{#if provider.sample}
						<p class="{help} mt-2! mb-0!">Sample data. Not from a real device.</p>
					{/if}
					<form method="POST" action="?/connect" class="mt-4 grid gap-3" use:enhance>
						<input type="hidden" name="provider" value={provider.id} />
						<fieldset class="m-0 grid gap-2 border-0 p-0">
							<legend class="mb-1 font-semibold">Share</legend>
							{#each provider.metrics as metric (metric)}
								<label class="flex min-h-11 items-center gap-3">
									<input
										type="checkbox"
										name="permissions"
										value={metric}
										checked
										class="size-5 accent-cyan-ink"
									/>
									<span
										><strong>{metricLabels[metric]}</strong>
										<span class="block text-[0.85rem] text-muted"
											>{describeMetric(metric, provider.fields)}</span
										></span
									>
								</label>
							{/each}
						</fieldset>
						<button type="submit" class={primary}
							><Plug size={18} aria-hidden="true" />Connect {provider.name}</button
						>
					</form>
				</article>
			{/each}
		</section>
	{/if}

	{#if unavailable.length > 0}
		<section aria-labelledby="soon-heading" class="grid gap-4">
			<h2 id="soon-heading" class="m-0 text-[1.5rem] font-bold">Other devices</h2>
			{#each unavailable as provider (provider.id)}
				<article class={card}>
					<h3 class="m-0 text-[1.25rem] font-bold">{provider.name}</h3>
					<p class="m-0 mt-2 text-muted">{provider.reason}</p>
				</article>
			{/each}
		</section>
	{/if}

	<section class={card} aria-labelledby="erase-heading">
		<h2 id="erase-heading" class="m-0 mb-2 text-[1.25rem] font-bold">Delete your data</h2>
		<p class="m-0 text-muted">
			Erase every reading synced from your devices. Devices stay connected and keep syncing.
		</p>
		<form
			method="POST"
			action="?/deleteData"
			class="mt-4"
			use:enhance={({ cancel }) => {
				if (!confirm('Delete all of your wearable data? This cannot be undone.')) cancel();
			}}
		>
			<button type="submit" class={secondaryDanger}
				><Trash2 size={18} aria-hidden="true" />Delete all wearable data</button
			>
		</form>
	</section>
</main>
