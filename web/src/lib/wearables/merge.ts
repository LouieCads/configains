// Combines the rows stored for a client into what the dashboard draws.
import type { StepRow } from '$lib/coaching/dashboard';
import { dayFields, type DailyMetrics, type DayField, type WearableDayRow } from './types';

/**
 * One entry per date. A client can connect more than one device, so a date can have several rows.
 * For each figure the most recently synced device that reports it wins, so a figure one device
 * lacks is filled from another. Oldest date first.
 */
export function mergeSources(rows: WearableDayRow[]): DailyMetrics[] {
	const byDate = new Map<string, WearableDayRow[]>();
	for (const row of rows) {
		const list = byDate.get(row.date);
		if (list) list.push(row);
		else byDate.set(row.date, [row]);
	}

	const merged: DailyMetrics[] = [];
	for (const [date, group] of byDate) {
		// Newest sync first; the source name breaks ties so the result never depends on row order.
		const ordered = [...group].sort(
			(a, b) =>
				(Date.parse(b.synced_at) || 0) - (Date.parse(a.synced_at) || 0) ||
				a.source.localeCompare(b.source)
		);
		const day: DailyMetrics = {
			date,
			steps: null,
			sleep_minutes: null,
			sleep_score: null,
			avg_heart_rate: null
		};
		for (const field of dayFields as readonly DayField[])
			day[field] = ordered.find((row) => row[field] !== null)?.[field] ?? null;
		merged.push(day);
	}
	return merged.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Adds wearable step counts to the client's own logged steps, so the weekly plan and the step
 * target see both. A count the client typed in for a day wins over the watch's for that day:
 * entering it was a deliberate correction.
 */
export function mergeManualSteps<Row extends StepRow>(
	manual: Row[],
	days: DailyMetrics[]
): (Row | (StepRow & { id: string }))[] {
	const logged = new Set(manual.map((row) => row.logged_on));
	const fromDevices = days
		.filter((day) => day.steps !== null && !logged.has(day.date))
		.map((day) => ({
			id: `wearable-${day.date}`,
			logged_on: day.date,
			steps: day.steps as number,
			created_at: `${day.date}T00:00:00Z`
		}));
	return [...manual, ...fromDevices];
}
