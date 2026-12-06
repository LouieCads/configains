<script lang="ts">
	// Steps, sleep and heart rate from the client's wearables, by day, week or month. Each view opens
	// with headline figures against the period before, then one chart per metric with its average
	// and trend. A metric no device reports gets one sentence saying why, never an empty chart.
	// Shown to the client on /app/wearables and, read only, to the coach.
	import { onMount } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { shiftDays } from '$lib/coaching/progress';
	import { card, help, tabIdle, tabSelected } from '$lib/features/cms/styles';
	import { formatNumber, longDate, shortDate, signed } from '$lib/features/progress/chart';
	import ChartCard from '$lib/features/progress/ChartCard.svelte';
	import ColumnChart from '$lib/features/progress/ColumnChart.svelte';
	import LineChart from '$lib/features/progress/LineChart.svelte';
	import StatGrid, { type Tile } from '$lib/features/progress/StatGrid.svelte';
	import { availabilityMessage, metricAvailability } from '$lib/wearables/availability';
	import { formatDuration, signedDuration, toHours, trendSentence } from '$lib/wearables/format';
	import {
		buckets,
		changes,
		dayDetail,
		emptyFigures,
		headlinePair,
		latestDate,
		overallAverage,
		trendDirection,
		type Bucket,
		type Figures,
		type Granularity
	} from '$lib/wearables/stats';
	import type { DailyMetrics, WearableConnection, WearableMetric } from '$lib/wearables/types';

	type Data = {
		days: DailyMetrics[];
		connections: WearableConnection[];
		stepTarget: number | null;
		today: string;
	};
	let {
		data,
		audience = 'client'
	}: {
		data: Data;
		audience?: 'client' | 'coach';
	} = $props();

	// The server's date is UTC. In the browser the viewer's own date takes over, so "today" is right
	// for someone whose evening is already tomorrow in UTC.
	// svelte-ignore state_referenced_locally
	let today = $state(data.today);
	onMount(() => {
		today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
			.toISOString()
			.slice(0, 10);
	});

	const views: { id: Granularity; label: string; count: number }[] = [
		{ id: 'day', label: 'Day', count: 14 },
		{ id: 'week', label: 'Week', count: 8 },
		{ id: 'month', label: 'Month', count: 6 }
	];
	let view = $state<Granularity>('day');
	let chosenDate = $state<string | null>(null);
	const count = $derived(views.find((item) => item.id === view)?.count ?? 14);

	const days = $derived(data.days);
	const series = $derived(buckets(days, view, today, count));
	const selectedDate = $derived(chosenDate ?? latestDate(days) ?? today);
	const earliest = $derived(days[0]?.date ?? selectedDate);

	const direction = (change: number) => (change > 0 ? 'up' : change < 0 ? 'down' : 'flat');
	const changeOf = (value: number | null, text: (value: number) => string) =>
		value === null
			? null
			: { text: text(value), direction: direction(value) as 'up' | 'down' | 'flat' };

	const monthShort = (iso: string) =>
		new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
	const monthLong = (iso: string) =>
		new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});

	/** The headline figures, as tiles. A figure with nothing behind it is left out. */
	function tilesFor(
		figures: Figures,
		diff: Figures,
		labels: { steps: string; sleep: string },
		against: string
	): Tile[] {
		const tiles: (Tile | false)[] = [
			figures.steps !== null && {
				label: labels.steps,
				value: formatNumber(figures.steps),
				unit: 'steps',
				change: changeOf(diff.steps, (value) => `${signed(value, 0)} steps`),
				changeLabel: against,
				tone: 'good'
			},
			figures.sleepMinutes !== null && {
				label: labels.sleep,
				value: formatDuration(figures.sleepMinutes),
				change: changeOf(diff.sleepMinutes, signedDuration),
				changeLabel: against
			},
			figures.sleepScore !== null && {
				label: 'Sleep score',
				value: String(figures.sleepScore),
				unit: '/ 100',
				change: changeOf(diff.sleepScore, (value) => `${signed(value, 0)} points`),
				changeLabel: against
			},
			figures.heartRate !== null && {
				label: 'Heart rate',
				value: String(figures.heartRate),
				unit: 'BPM average',
				change: changeOf(diff.heartRate, (value) => `${signed(value, 0)} BPM`),
				changeLabel: against
			}
		];
		return tiles.filter((tile): tile is Tile => tile !== false);
	}

	// Day view: one day against the seven before it. Week and month: this period against the last.
	const headline = $derived.by(() => {
		if (view === 'day') {
			const detail = dayDetail(days, selectedDate);
			const enough = detail.baselineDays >= 3;
			const diff = enough ? changes(detail.figures, detail.baseline) : emptyFigures;
			return {
				title: selectedDate === today ? `Today, ${longDate(selectedDate)}` : longDate(selectedDate),
				note: enough ? null : 'Not enough earlier days to compare.',
				tiles: tilesFor(
					detail.figures,
					// Today's steps are still growing, so they are not compared with whole days.
					selectedDate === today ? { ...diff, steps: null } : diff,
					{ steps: 'Steps', sleep: 'Sleep' },
					'vs your 7-day average'
				)
			};
		}
		const pair = headlinePair(series);
		if (!pair) return { title: '', note: null, tiles: [] as Tile[] };
		const { current, previous } = pair;
		const usable = previous !== null && previous.daysWithData > 0;
		const week = view === 'week';
		const title = current.current
			? week
				? 'This week so far'
				: 'This month so far'
			: week
				? `Week of ${shortDate(current.start)}`
				: monthLong(current.start);
		return {
			title,
			note: `Based on ${current.daysWithData} ${current.daysWithData === 1 ? 'day' : 'days'} of data.`,
			tiles: tilesFor(
				current,
				usable ? changes(current, previous) : emptyFigures,
				{ steps: 'Steps a day', sleep: 'Sleep a night' },
				week ? 'vs the week before' : 'vs the month before'
			)
		};
	});

	const tick = (bucket: Bucket) =>
		view === 'day'
			? String(Number(bucket.start.slice(8)))
			: view === 'week'
				? shortDate(bucket.start)
				: monthShort(bucket.start);
	const when = (bucket: Bucket) =>
		view === 'day'
			? longDate(bucket.start)
			: view === 'week'
				? `Week of ${shortDate(bucket.start)}`
				: monthLong(bucket.start);
	const rowLabel = (bucket: Bucket) =>
		view === 'day'
			? longDate(bucket.start)
			: view === 'week'
				? shortDate(bucket.start)
				: monthLong(bucket.start);
	const per = $derived(view === 'day' ? '' : ' a day');
	const spanName = $derived(
		view === 'day' ? `${count} days` : view === 'week' ? `${count} weeks` : `${count} months`
	);

	const overall = $derived(overallAverage(series));
	const stepPoints = $derived(series.filter((bucket) => bucket.steps !== null));
	const sleepPoints = $derived(series.filter((bucket) => bucket.sleepMinutes !== null));
	const scorePoints = $derived(
		series.flatMap((bucket) =>
			bucket.sleepScore === null ? [] : [{ date: bucket.start, value: bucket.sleepScore }]
		)
	);
	const heartPoints = $derived(
		series.flatMap((bucket) =>
			bucket.heartRate === null ? [] : [{ date: bucket.start, value: bucket.heartRate }]
		)
	);

	const trend = (values: (number | null)[]) =>
		trendSentence(trendDirection(values), view, count) ?? '';
	const stepTrend = $derived(trend(series.map((bucket) => bucket.steps)));
	const sleepTrend = $derived(trend(series.map((bucket) => bucket.sleepMinutes)));
	const scoreTrend = $derived(trend(series.map((bucket) => bucket.sleepScore)));
	const heartTrend = $derived(trend(series.map((bucket) => bucket.heartRate)));

	/** Why a metric has no chart, as one sentence. */
	function missing(metric: WearableMetric, label: string, hasPoints: boolean) {
		if (hasPoints) return null;
		const reason = availabilityMessage(
			metric,
			metricAvailability(metric, { connections: data.connections, days }),
			audience
		);
		// There is data in the past, just none in the window being shown.
		return reason ?? `No ${label} readings in the last ${spanName}.`;
	}
	const noSteps = $derived(missing('steps', 'step', stepPoints.length > 0));
	const noSleep = $derived(missing('sleep', 'sleep', sleepPoints.length > 0));
	const noHeart = $derived(missing('heart_rate', 'heart rate', heartPoints.length > 0));

	const cell = (value: number | null, format: (value: number) => string = String) =>
		value === null ? '–' : format(value);
	const hasAnything = $derived(days.length > 0);
	const sectionTitle = 'm-0 text-[1.5rem] font-bold';
</script>

{#if !hasAnything}
	<section class={card} aria-labelledby="wearables-empty">
		<h2 id="wearables-empty" class="m-0 mb-2 text-[1.25rem] font-bold">
			{data.connections.length === 0
				? 'No device connected yet'
				: 'Waiting for your first readings'}
		</h2>
		<p class="m-0 text-muted">
			{#if data.connections.length === 0}
				{audience === 'client'
					? 'Connect a tracker to chart your steps, sleep and heart rate.'
					: 'No device connected.'}
			{:else}
				{audience === 'client' ? 'Waiting for the first sync.' : 'Nothing synced yet.'}
			{/if}
		</p>
	</section>
{:else}
	<div class="grid gap-6">
		<div class="flex flex-wrap gap-2" role="tablist" aria-label="Time period">
			{#each views as item (item.id)}
				<button
					type="button"
					role="tab"
					id="wearable-tab-{item.id}"
					aria-selected={view === item.id}
					aria-controls="wearable-panel"
					class={view === item.id ? tabSelected : tabIdle}
					onclick={() => (view = item.id)}
				>
					{item.label}
				</button>
			{/each}
		</div>

		<div
			class="grid gap-6"
			role="tabpanel"
			id="wearable-panel"
			aria-labelledby="wearable-tab-{view}"
		>
			<section class={card} aria-labelledby="wearable-headline">
				<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
					<h2 id="wearable-headline" class="m-0 text-[1.25rem] font-bold">
						{headline.title || 'Nothing in this period yet'}
					</h2>
					{#if view === 'day'}
						<div class="flex items-center gap-1">
							<button
								type="button"
								class="inline-flex size-11 cursor-pointer items-center justify-center rounded-md border border-[#b7c6c7] not-disabled:hover:bg-floor"
								aria-label="Previous day"
								disabled={selectedDate <= earliest}
								onclick={() => (chosenDate = shiftDays(selectedDate, -1))}
								><ChevronLeft size={18} aria-hidden="true" /></button
							>
							<button
								type="button"
								class="inline-flex size-11 cursor-pointer items-center justify-center rounded-md border border-[#b7c6c7] not-disabled:hover:bg-floor"
								aria-label="Next day"
								disabled={selectedDate >= today}
								onclick={() => (chosenDate = shiftDays(selectedDate, 1))}
								><ChevronRight size={18} aria-hidden="true" /></button
							>
						</div>
					{/if}
				</div>
				{#if headline.tiles.length > 0}
					<StatGrid tiles={headline.tiles} perRow={2} />
				{:else}
					<p class="m-0 text-muted">
						{view === 'day'
							? 'Nothing was recorded on this day.'
							: 'Nothing was recorded in this period.'}
					</p>
				{/if}
				{#if headline.note}<p class="{help} mt-3! mb-0!">{headline.note}</p>{/if}
				{#if view === 'day'}
					<p class="{help} mt-3! mb-0!">
						{selectedDate === today ? 'Steps are still counting today. ' : ''}Sleep shows on the day
						you woke.
					</p>
				{/if}
			</section>

			<h2 class="{sectionTitle} mt-2">Over time</h2>

			{#if noSteps}
				<section class={card}>
					<h3 class="m-0 text-[1.25rem] font-bold">Steps</h3>
					<p class="m-0 mt-2 text-muted">{noSteps}</p>
				</section>
			{:else}
				<ChartCard
					title="Steps"
					description={view === 'day'
						? `The last ${count} days${data.stepTarget !== null ? ' against the daily target' : ''}.`
						: `Average steps a day for each ${view}${data.stepTarget !== null ? ', against the daily target' : ''}.`}
					columns={[view === 'day' ? 'Date' : view === 'week' ? 'Week of' : 'Month', `Steps${per}`]}
					rows={[...series]
						.reverse()
						.map((bucket) => [rowLabel(bucket), cell(bucket.steps, formatNumber)])}
				>
					<p class="m-0 mb-3 text-[0.9rem]">
						{#if overall.steps !== null}<strong>{formatNumber(overall.steps)}</strong> steps a day on
							average.{/if}
						{stepTrend}
					</p>
					<ColumnChart
						bars={series.map((bucket) => ({
							tick: tick(bucket),
							value: bucket.steps,
							met:
								data.stepTarget !== null && bucket.steps !== null
									? bucket.steps >= data.stepTarget
									: null,
							detail:
								bucket.steps === null
									? `${when(bucket)}: no steps recorded`
									: `${when(bucket)}: ${formatNumber(bucket.steps)} steps${per}${bucket.current && view !== 'day' ? ' so far' : ''}`
						}))}
						target={data.stepTarget}
						targetLabel={view === 'day' ? 'Target' : 'Daily target'}
						label="Steps for each of the last {spanName}"
					/>
				</ChartCard>
			{/if}

			{#if noSleep}
				<section class={card}>
					<h3 class="m-0 text-[1.25rem] font-bold">Sleep</h3>
					<p class="m-0 mt-2 text-muted">{noSleep}</p>
				</section>
			{:else}
				<ChartCard
					title="Sleep"
					description={view === 'day'
						? `Hours slept each night over the last ${count} days.`
						: `Average hours slept a night for each ${view}.`}
					columns={[
						view === 'day' ? 'Date' : view === 'week' ? 'Week of' : 'Month',
						'Sleep',
						'Sleep score'
					]}
					rows={[...series]
						.reverse()
						.map((bucket) => [
							rowLabel(bucket),
							cell(bucket.sleepMinutes, formatDuration),
							cell(bucket.sleepScore)
						])}
				>
					<p class="m-0 mb-3 text-[0.9rem]">
						{#if overall.sleepMinutes !== null}<strong
								>{formatDuration(overall.sleepMinutes)}</strong
							>
							a night on average.{/if}
						{sleepTrend}
					</p>
					<ColumnChart
						bars={series.map((bucket) => ({
							tick: tick(bucket),
							value: bucket.sleepMinutes === null ? null : toHours(bucket.sleepMinutes),
							met: null,
							detail:
								bucket.sleepMinutes === null
									? `${when(bucket)}: no sleep recorded`
									: `${when(bucket)}: ${formatDuration(bucket.sleepMinutes)}`
						}))}
						label="Hours slept for each of the last {spanName}"
						unit="h"
					/>
					{#if scorePoints.length > 0}
						<h4 class="mt-6 mb-1 text-[1rem] font-bold">Sleep score</h4>
						<p class="m-0 mb-3 text-[0.9rem]">
							{#if overall.sleepScore !== null}<strong>{overall.sleepScore}</strong> out of 100 on average.{/if}
							{scoreTrend}
						</p>
						<LineChart
							points={scorePoints}
							unit="/ 100"
							decimals={0}
							minRange={30}
							label="Sleep score over the last {spanName}"
						/>
					{/if}
				</ChartCard>
			{/if}

			{#if noHeart}
				<section class={card}>
					<h3 class="m-0 text-[1.25rem] font-bold">Heart rate</h3>
					<p class="m-0 mt-2 text-muted">{noHeart}</p>
				</section>
			{:else}
				<ChartCard
					title="Heart rate"
					description="Average beats per minute across the day."
					columns={[view === 'day' ? 'Date' : view === 'week' ? 'Week of' : 'Month', 'Average BPM']}
					rows={[...series].reverse().map((bucket) => [rowLabel(bucket), cell(bucket.heartRate)])}
				>
					<p class="m-0 mb-3 text-[0.9rem]">
						{#if overall.heartRate !== null}<strong>{overall.heartRate}</strong> BPM on average.{/if}
						{heartTrend}
					</p>
					<LineChart
						points={heartPoints}
						unit="BPM"
						decimals={0}
						minRange={20}
						label="Average heart rate over the last {spanName}"
					/>
				</ChartCard>
			{/if}

			{#if view !== 'day'}
				<p class="{help} m-0!">Daily averages. Today’s steps are excluded until the day ends.</p>
			{/if}
		</div>
	</div>
{/if}
