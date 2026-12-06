import { describe, expect, it } from 'vitest';
import { mergeManualSteps, mergeSources } from './merge';
import type { WearableDayRow } from './types';

const row = (over: Partial<WearableDayRow>): WearableDayRow => ({
	date: '2026-11-10',
	source: 'demo_watch',
	synced_at: '2026-11-10T20:00:00Z',
	steps: null,
	sleep_minutes: null,
	sleep_score: null,
	avg_heart_rate: null,
	...over
});

describe('mergeSources', () => {
	it('returns one entry per date, oldest first', () => {
		const merged = mergeSources([
			row({ date: '2026-11-12', steps: 3 }),
			row({ date: '2026-11-10', steps: 1 }),
			row({ date: '2026-11-11', steps: 2 })
		]);
		expect(merged.map((day) => day.date)).toEqual(['2026-11-10', '2026-11-11', '2026-11-12']);
	});

	it('lets the most recently synced device win and fills gaps from the other', () => {
		const merged = mergeSources([
			row({
				source: 'demo_watch',
				synced_at: '2026-11-10T08:00:00Z',
				steps: 4000,
				avg_heart_rate: 70
			}),
			row({ source: 'demo_band', synced_at: '2026-11-10T21:00:00Z', steps: 9500 })
		]);
		expect(merged).toEqual([
			{
				date: '2026-11-10',
				steps: 9500,
				sleep_minutes: null,
				sleep_score: null,
				avg_heart_rate: 70
			}
		]);
	});

	it('does not depend on row order when syncs tie', () => {
		const a = row({ source: 'a_device', steps: 1 });
		const b = row({ source: 'b_device', steps: 2 });
		expect(mergeSources([a, b])).toEqual(mergeSources([b, a]));
	});

	it('returns nothing for no rows', () => {
		expect(mergeSources([])).toEqual([]);
	});
});

describe('mergeManualSteps', () => {
	const manual = [
		{ id: 'm1', logged_on: '2026-11-10', steps: 7000, created_at: '2026-11-10T19:00:00Z' }
	];
	const days = [
		{
			date: '2026-11-10',
			steps: 9000,
			sleep_minutes: null,
			sleep_score: null,
			avg_heart_rate: null
		},
		{
			date: '2026-11-11',
			steps: 8000,
			sleep_minutes: null,
			sleep_score: null,
			avg_heart_rate: null
		},
		{ date: '2026-11-12', steps: null, sleep_minutes: 400, sleep_score: null, avg_heart_rate: null }
	];

	it('keeps a typed-in count for a day over the watch count', () => {
		const merged = mergeManualSteps(manual, days);
		expect(merged.filter((entry) => entry.logged_on === '2026-11-10')).toEqual(manual);
	});

	it('adds watch steps for days with no typed-in count, and skips days without steps', () => {
		const merged = mergeManualSteps(manual, days);
		expect(merged.map((entry) => [entry.logged_on, entry.steps])).toEqual([
			['2026-11-10', 7000],
			['2026-11-11', 8000]
		]);
	});

	it('gives each added entry a unique id', () => {
		const merged = mergeManualSteps([], days);
		expect(new Set(merged.map((entry) => entry.id)).size).toBe(merged.length);
	});
});
